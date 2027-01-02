import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import PG from "embedded-postgres";
import postgres from "postgres";
import { readFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { createHash, randomUUID as uuid } from "node:crypto";
import sharp from "sharp";
import request from "supertest";
import { api, work, clean, reconcile } from "./api.mjs";
import { account, reserve, settle, verify, refund } from "./domain.mjs";
import { createHandler, runJob, validJpeg, validPng } from "../supabase/functions/kkeujeok-api/core.mjs";
import { imageProvider } from "../supabase/functions/kkeujeok-api/providers.mjs";
const dir = mkdtempSync(tmpdir() + "/kkeujeok-"),
  password = uuid(),
  port = 35000 + Math.floor(Math.random() * 10000);
const pg = new PG({
  databaseDir: dir + "/data",
  port,
  user: "postgres",
  password,
  persistent: false,
  autoRehydrateSymlinks: true,
  postgresFlags: ["-c", "unix_socket_directories="],
  onLog: () => {},
  onError: () => {},
});
const db = postgres({
  host: "127.0.0.1",
  port,
  username: "postgres",
  password,
  database: "postgres",
  onnotice: () => {},
});
before(async () => {
  await pg.initialise();
  await pg.start();
  await db.unsafe(
    "create role anon; create role authenticated; create schema storage;create table storage.buckets(id text,name text,public boolean,file_size_limit bigint,allowed_mime_types text[])",
  );
  await db.unsafe(readFileSync("migrations/001.sql", "utf8"));
  await db.unsafe(readFileSync("migrations/002_edge.sql", "utf8"));
  await db.unsafe(readFileSync("migrations/005_single_use_maintenance.sql", "utf8"));
  await db.unsafe(readFileSync("migrations/006_account_and_recovery.sql", "utf8"));
  await db.unsafe(readFileSync("migrations/007_report_review.sql", "utf8"));
  await db.unsafe(readFileSync("migrations/008_film_products.sql", "utf8"));
  await db.unsafe(readFileSync("migrations/009_toss_security.sql", "utf8"));
  await db.unsafe("create table storage.objects(bucket_id text,name text,created_at timestamptz default now())");
  await db.unsafe(readFileSync("migrations/010_toss_release.sql", "utf8"));
  await db.unsafe(readFileSync("migrations/011_toss_refunds.sql", "utf8"));
  await db.unsafe(readFileSync("migrations/012_refund_hold.sql", "utf8"));
  await db.unsafe(readFileSync("migrations/013_retired_orders.sql", "utf8"));
  await db.unsafe("create schema auth; create table auth.sessions(id uuid primary key,user_id uuid not null,created_at timestamptz default now())");
});
after(async () => {
  await db.end();
  await pg.stop();
  rmSync(dir, { recursive: true, force: true });
});
const u = () => ({
  id: uuid(),
  email: uuid() + "@example.org",
  email_confirmed_at: "now",
});
const pepper = uuid(),
  init = (user) => account(db, user, pepper);
const quota = { unit: 10, day: 1000, month: 3000, perUser: 10 };
const data = new Map();
const bucket = {
  upload: (k, v) => {
    data.set(k, v);
    return {};
  },
  download: (k) => ({ data: new Blob([data.get(k)]) }),
  remove: (ks) => {
    ks.forEach((k) => data.delete(k));
    return {};
  },
};
const app = api({
  db,
  bucket,
  pepper,
  quota,
  ai: true,
  auth: (id) => ({ id, email: id + "@example.org", email_confirmed_at: true }),
});
const call = (a, path, method = "get") =>
  request(app)
    [method](path)
    .set("Authorization", "Bearer " + a.id);
test("anon and authenticated cannot access ledger or change balance", async () => {
  for (const role of ["anon", "authenticated"])
    for (const query of [
      "select * from film.ledger",
      "update film.accounts set balance=999",
    ]) {
      await assert.rejects(
        db.begin(async (t) => {
          await t.unsafe("set local role " + role);
          await t.unsafe(query);
        }),
        { code: "42501" },
      );
    }
  assert.equal((await db`select public from storage.buckets`)[0].public, false);
  await request(app).get("/me").expect(401);
});
test("welcome concurrent/reinstall/alias", async () => {
  const a = u();
  a.email = "test.a+1@gmail.com";
  await Promise.all(Array.from({ length: 8 }, () => init(a)));
  assert.equal((await init(a)).balance, 1);
  assert.equal((await init({ ...u(), email: "testa@gmail.com" })).balance, 0);
});
test("concurrent job, duplicate request, stale release once", async () => {
  const a = u();
  await init(a);
  const id = uuid();
  const rs = await Promise.all(
    Array.from({ length: 6 }, () => reserve(db, a.id, id, quota)),
  );
  assert.equal(rs.filter(Boolean).length, 1);
  await assert.rejects(reserve(db, a.id, uuid(), quota), { status: 402 });
  await db`update film.jobs set changed=now()-interval '11 minutes' where id=${id}`;
  await clean(db, bucket);
  await settle(db, id, false);
  assert.equal((await init(a)).balance, 1);
});
test("budget cap and user limit fail closed", async () => {
  const a = u();
  await init(a);
  for (const k of ["day", "month", "perUser", "unit"])
    await assert.rejects(
      reserve(db, a.id, uuid(), { ...quota, [k]: k === "unit" ? NaN : 0 }),
      { status: 429 },
    );
  assert.equal((await init(a)).balance, 1);
});
test("authenticated upload, EXIF removal, worker restart, ownership, result and ACK cleanup", async () => {
  const a = u(),
    b = u(),
    id = uuid(),
    path = "/jobs/" + id;
  const pic = sharp({
    create: { width: 40, height: 60, channels: 3, background: "blue" },
  });
  const jpg = await pic.clone().withMetadata().jpeg().toBuffer();
  const png = await pic.png().toBuffer();
  const post = () => call(a, path, "post").type("image/jpeg").send(jpg);
  await post().expect(400);
  await post().set("X-Consent", "v1").expect(202);
  assert.equal(
    (await sharp(data.get(a.id + "/" + id + ".jpg")).metadata()).exif,
    undefined,
  );
  await call(b, path).expect(404);
  let n = 0;
  const run = () =>
    work(db, bucket, async () => {
      n++;
      return {
        data: [{ b64_json: png.toString("base64") }],
        usage: { tokens: 1 },
      };
    });
  await Promise.all([run(), run()]);
  assert.equal(n, 1);
  await clean(db, bucket);
  assert.equal(data.size, 1);
  assert.equal((await call(a, "/me")).body.job.state, "done");
  assert.deepEqual((await call(a, path)).body, png);
  await call(b, path + "/ack", "post").expect(404);
  await call(a, path + "/ack", "post").expect(204);
  await clean(db, bucket);
  assert.equal(data.size, 0);
  assert.equal((await call(a, "/me")).body.balance, 0);
});
test("provider failure returns film", async () => {
  const a = u(),
    id = uuid();
  await init(a);
  await reserve(db, a.id, id, quota);
  await db`update film.jobs set state='queued' where id=${id}`;
  await work(db, bucket, async () => {
    throw Error();
  });
  assert.equal((await init(a)).balance, 1);
});
function fixture(id) {
  const p = {
    testPurchaseContext: {},
    obfuscatedExternalAccountId: id,
    purchaseStateContext: { purchaseState: "PURCHASED" },
    productLineItem: [
      {
        productId: "kkeujeok.film.10",
        productOfferDetails: {
          quantity: 1,
          consumptionState: "CONSUMPTION_STATE_YET_TO_BE_CONSUMED",
        },
      },
    ],
  };
  return { test: true, p, get: async () => p, consume: async () => {} };
}
test("Play duplicate credit, cross account replay, void replay and debt prevention", async () => {
  const a = u(),
    b = u(),
    token = uuid(),
    play = fixture((await init(a)).play_id);
  await init(b);
  let consumeCount = 0;
  play.consume = async () => {
    consumeCount++;
  };
  await Promise.all([
    verify(db, play, a.id, token),
    verify(db, play, a.id, token),
  ]);
  assert.equal(consumeCount, 1);
  assert.equal((await init(a)).balance, 11);
  await assert.rejects(verify(db, play, b.id, token), { status: 403 });
  await reconcile(db, {
    voids: async () => ({ voidedPurchases: [{ purchaseToken: token }] }),
  });
  await refund(db, token);
  await assert.rejects(verify(db, play, a.id, token));
  assert.equal((await init(a)).balance, 1);
});
test("pending, cancelled, wrong environment, invalid SKU and preexisting refund", async () => {
  const a = u(),
    token = uuid(),
    play = fixture((await init(a)).play_id);
  const verifyNow = () => verify(db, play, a.id, token);
  play.test = false;
  await assert.rejects(verifyNow());
  play.test = true;
  play.p.purchaseStateContext.purchaseState = "PENDING";
  assert.equal(await verifyNow(), "pending");
  play.p.purchaseStateContext.purchaseState = "CANCELLED";
  assert.equal(await verifyNow(), "cancelled");
  play.p.purchaseStateContext.purchaseState = "PURCHASED";
  await assert.rejects(verifyNow());
  play.p.productLineItem[0].productId = "unknown";
  await assert.rejects(verify(db, play, a.id, uuid()));
  assert.equal((await init(a)).balance, 1);
});
test("25 credits before consume, recover after lost consume response", async () => {
  const a = u(),
    token = uuid(),
    play = fixture((await init(a)).play_id);
  play.p.productLineItem[0].productId = "kkeujeok.film.25";
  play.consume = async () => {
    throw Error("network");
  };
  await assert.rejects(verify(db, play, a.id, token));
  assert.equal((await init(a)).balance, 26);
  play.p.productLineItem[0].productOfferDetails.consumptionState =
    "CONSUMPTION_STATE_CONSUMED";
  await verify(db, play, a.id, token);
  assert.equal((await init(a)).balance, 26);
  assert.equal(
    (
      await db`select count(*) n from film.accounts a where balance<>(select coalesce(sum(delta),0) from film.ledger where uid=a.uid)`
    )[0].n,
    "0",
  );
});
test("corrupt jpeg is rejected, no active reservation survives", async () => {
  const a = u();
  await call(a, "/jobs/" + uuid(), "post")
    .type("image/jpeg")
    .set("X-Consent", "v1")
    .send(Buffer.from([255, 216, 1]))
    .expect(400);
  const result = await call(a, "/me");
  assert.equal(result.body.balance, 1);
  assert.equal(result.body.job, undefined);
});
test("server restart with unknown running outcome does not repeat paid work", async () => {
  const a = u(),
    id = uuid();
  await init(a);
  await reserve(db, a.id, id, quota);
  await db`update film.jobs set state='running',changed=now()-interval '15 minutes' where id=${id}`;
  await clean(db, bucket);
  assert.equal(await settle(db, id, true), false);
  assert.equal((await init(a)).balance, 1);
});
test("storage failure after generation is compensated", async () => {
  const a = u(),
    id = uuid();
  await init(a);
  await reserve(db, a.id, id, quota);
  await db`update film.jobs set state='queued' where id=${id}`;
  const png = await sharp({
    create: { width: 10, height: 10, channels: 3, background: "blue" },
  })
    .png()
    .toBuffer();
  await work(db, { ...bucket, upload: () => ({ error: true }) }, async () => ({
    data: [{ b64_json: png.toString("base64") }],
  }));
  assert.equal((await init(a)).balance, 1);
});

test("edge: DB watchdog restores a worker killed before catch exactly once", async () => {
  const a=u(), id=uuid();
  await init(a);
  await reserve(db,a.id,id,quota);
  await db`update film.jobs set state='running',changed=now()-interval '4 minutes' where id=${id}`;
  assert.equal((await init(a)).balance,0);
  await Promise.all(Array.from({length:5},()=>db`select film.recover_stale_jobs()`));
  assert.equal((await init(a)).balance,1);
  assert.equal((await db`select count(*)::int as n from film.ledger where event='release' and ref=${id}`)[0].n,1);
  assert.equal(await settle(db,id,true),false);
});
test("edge: provider failure and timeout refund with no paid retry", async () => {
  for(const error of [new Error("provider failed"),new DOMException("timeout","TimeoutError")]){
    const a=u(),id=uuid();
    await init(a); await reserve(db,a.id,id,quota);
    await db`update film.jobs set state='queued' where id=${id}`;
    data.set(a.id+"/"+id+".jpg",Buffer.from("input"));
    let calls=0;
    await runJob(db,bucket,{id,uid:a.id},async()=>{calls++;throw error;});
    await runJob(db,bucket,{id,uid:a.id},async()=>{calls++;throw error;});
    assert.equal((await init(a)).balance,1);
    assert.equal(calls,1);
    assert.equal((await db`select count(*)::int as n from film.ledger where event='release' and ref=${id}`)[0].n,1);
    assert.equal(data.has(a.id+"/"+id+".jpg"),false);
  }
});
test("edge: successful job is charged once, output kept until acknowledgement", async () => {
  const a=u(), id=uuid();
  await init(a); await reserve(db,a.id,id,quota);
  await db`update film.jobs set state='queued' where id=${id}`;
  data.set(a.id+"/"+id+".jpg",Buffer.from("input"));
  const png=await sharp({create:{width:12,height:16,channels:3,background:"white"}}).png().toBuffer();
  let calls=0;
  await Promise.all([1,2,3].map(()=>runJob(db,bucket,{id,uid:a.id},async()=>{calls++;return {png,usage:null};})));
  assert.equal(calls,1);
  assert.equal((await init(a)).balance,0);
  assert.equal((await db`select state from film.jobs where id=${id}`)[0].state,"done");
  assert.equal(data.has(a.id+"/"+id+".png"),true);
});
test("edge: bounded JPEG header and generated PNG size validation",async()=>{
  const jpeg=await sharp({create:{width:120,height:160,channels:3,background:"white"}}).jpeg().toBuffer();
  const huge=await sharp({create:{width:1537,height:40,channels:3,background:"white"}}).jpeg().toBuffer();
  assert.equal(validJpeg(jpeg),true); assert.equal(validJpeg(huge),false);
  assert.equal(validJpeg(new Uint8Array([255,216,255,217])),false);
  assert.equal(validPng(jpeg),false);
});
test("edge: reject unauthenticated, disabled AI and payment, cross-user read",async()=>{
  const a=u(),b=u(),id=uuid();
  await init(a);await reserve(db,a.id,id,quota);
  const config=async()=>({claim_pepper:pepper});
  const handler=createHandler({db,bucket,config,quota,generate:null,play:null,defer:()=>{},
    auth:(token)=>token===a.id?a:token===b.id?b:null});
  const req=(path,token,method="GET",body)=>new Request("https://example.test/functions/v1/kkeujeok-api"+path,
    {method,headers:token?{Authorization:"Bearer "+token}:undefined,body});
  assert.equal((await handler(req("/me"))).status,401);
  assert.equal((await handler(req("/me",a.id))).status,200);
  assert.equal((await handler(req("/jobs/"+id,b.id))).status,404);
  assert.equal((await handler(req("/jobs/"+uuid(),b.id,"POST","image"))).status,503);
  assert.equal((await handler(req("/play",b.id,"POST","{}"))).status,503);
  assert.equal((await handler(req("/maintenance",a.id,"POST","{}"))).status,401);
  assert.equal((await init(b)).balance,1);
});
test("edge: image provider never retries a rejected or timed-out request",async()=>{
  let calls=0;
  const generate=imageProvider({IMAGE_MODEL:"gpt-image-2.6-sunburst",OPENAI_API_KEY:"test"},async()=>{calls++;throw new DOMException("timeout","TimeoutError");});
  await assert.rejects(generate(new Blob(["image"],{type:"image/jpeg"})));
  assert.equal(calls,1);
});
test("edge: maintenance rejects stale tickets and atomically consumes one ticket",async()=>{
  const handler=createHandler({db,bucket})
  const ticket=(uuid()+uuid()).replaceAll('-','')
  const attempt=()=>handler(new Request("https://example.test/maintenance",{
    method:"POST",headers:{"x-kkeujeok-maintenance":ticket}}))
  await db`update film.edge_config set cron_secret=${ticket}, cron_expires=now()-interval '1 second'`
  assert.equal((await attempt()).status,401)
  await db`update film.edge_config set cron_expires=now()+interval '90 seconds'`
  const results=await Promise.all([attempt(),attempt()])
  assert.deepEqual(results.map(r=>r.status).sort(),[200,401])
  assert.equal((await attempt()).status,401)
})

import { clean as edgeClean } from "../supabase/functions/kkeujeok-api/core.mjs";
import { erasePending, retrySales } from "../supabase/functions/kkeujeok-api/lifecycle.mjs";
import { filmLabel, filmProducts, recoverPurchases, sendReceipt } from "../recovery.ts";

function postAs(user,fresh=true){
 const handler=createHandler({db,bucket,auth:()=>user,config:()=>({claim_pepper:pepper}),
   recent:()=>fresh,removeUser:async()=>{}})
 return (path,body={})=>handler(new Request("https://test.invalid"+path,{
   method:"POST",headers:{Authorization:"Bearer mock"},body:JSON.stringify(body)}))
}
async function done(user){
 const id=uuid()
 await init(user);await reserve(db,user.id,id,quota)
 await db`update film.jobs set state='running' where id=${id}`
 await settle(db,id,true)
 data.set(user.id+"/"+id+".png",Buffer.from("mock"))
 return id
}
test("report deduplicates receipts, rejects other users, invalid reasons and direct SQL",async()=>{
 const a=u(),job=await done(a),body={job,reason:"privacy"}
 assert.equal((await postAs(u())("/reports",body)).status,404)
 assert.equal((await postAs(a)("/reports",{job,reason:"arbitrary"})).status,400)
 const reports=await Promise.all([1,2].map(async()=>{const r=await postAs(a)("/reports",body);assert.equal(r.status,201);return r.json()}))
 assert.ok(reports[0].receipt);assert.deepEqual(...reports)
 for(const role of ["anon","authenticated"])
   await assert.rejects(db.begin(async t=>{await t.unsafe("set local role "+role);await t`select * from film.reports`}),{code:"42501"})
})
test("re-authentication, deletion queue, Storage before Auth, financial retention and duplicate free claim",async()=>{
 const a=u(),uid=a.id,job=await done(a),token=uuid()
 await verify(db,fixture((await init(a)).play_id),uid,token)
 await postAs(a)("/reports",{job,reason:"hate"})
 const path="/account/delete",body={uid,confirm:"DELETE"}
 assert.equal((await postAs(a,false)(path,body)).status,403)
 assert.equal((await postAs(u())(path,body)).status,400)
 for(let i=0;i<2;i++)assert.equal((await postAs(a)(path,body)).status,202)
 await assert.rejects(init(a),{status:403})
 const removed=[]
 await erasePending(db,id=>removed.push(id));assert.equal(removed.length,0)
 await edgeClean(db,bucket);await erasePending(db,id=>removed.push(id))
 assert.deepEqual(removed,[uid]);assert.equal(data.has(uid+"/"+job+".png"),false)
 assert.equal((await db`select * from film.reports where job=${job}`).length,0)
 assert.equal((await db`select * from film.jobs where uid=${uid}`).length,0)
 assert.equal(+(await db`select sum(delta) as n from film.ledger where uid=${uid}`)[0].n,0)
 assert.equal((await init({...u(),email:a.email})).balance,0)
 await refund(db,token)
 assert.equal((await db`select * from film.sales where token=${token} and refunded`).length,1)
})
test("lost ack response and restart replay safely, confirmed receipt skips network",async()=>{
 const a=u(),id=await done(a),path="/jobs/"+id+"/ack"
 assert.equal((await postAs(u())(path)).status,404)
 let calls=0,saved=null
 const retry=()=>sendReceipt(id,saved,async()=>{
   assert.equal((await postAs(a)(path)).status,204)
   if(++calls===1)throw Error("lost")
 },async j=>{saved=j})
 await assert.rejects(retry(),/lost/);assert.equal(saved,null)
 await retry();await retry();assert.equal(calls,2)
 await edgeClean(db,bucket);assert.equal(data.has(a.id+"/"+id+".png"),false)
 assert.equal((await init(a)).balance,0)
})
test("unreceived result retained for six days, expired after seven and accepts late receipt",async()=>{
 const a=u(),id=await done(a),key=a.id+"/"+id+".png"
 await db`update film.jobs set changed=now()-interval '6 days' where id=${id}`
 await edgeClean(db,bucket);assert.ok(data.has(key))
 await db`update film.jobs set changed=now()-interval '7 days' where id=${id}`
 await edgeClean(db,bucket);assert.equal(data.has(key),false)
 assert.equal((await postAs(a)("/jobs/"+id+"/ack")).status,204)
 assert.equal((await db`select state from film.jobs where id=${id}`)[0].state,"expired")
})
test("lost Play callback recovered from inventory, duplicate token and pending do not double grant",async()=>{
 const a=u(),play=fixture((await init(a)).play_id)
 const p={productId:"kkeujeok.film.10",purchaseToken:uuid(),purchaseState:"purchased"}
 const restore=()=>recoverPurchases(async()=>[p,p,{...p,purchaseState:"pending"},{...p,productId:"unknown"}],async item=>{await verify(db,play,a.id,item.purchaseToken)})
 assert.deepEqual(await restore(),{found:1,pending:true});await restore()
 assert.equal((await init(a)).balance,11)
})
test("failed consumption retries under concurrent maintenance, then concurrent refunds post once",async()=>{
 const a=u(),play=fixture((await init(a)).play_id),token=uuid()
 let calls=0
 play.consume=async()=>{if(++calls===1)throw Error("offline")}
 await assert.rejects(verify(db,play,a.id,token),/offline/)
 await db`update film.sales set consume_started=now()-interval '1 minute',next_retry=now()-interval '1 day' where token=${token}`
 await Promise.all([retrySales(db,play),retrySales(db,play)])
 assert.equal(calls,2);assert.equal((await init(a)).balance,11)
 assert.equal((await db`select consumed from film.sales where token=${token}`)[0].consumed,true)
 play.p.productLineItem[0].productOfferDetails.refundableQuantity=0
 await Promise.all([verify(db,play,a.id,token),refund(db,token),refund(db,token)])
 assert.equal((await init(a)).balance,1)
 assert.equal((await db`select * from film.ledger where ref=${token} and event='refund'`).length,1)
 assert.ok((await db`select refunded_at from film.sales where token=${token}`)[0].refunded_at)
})
test("release profile rejects other models and qualities before fetch, Sunburst edit uses pinned prompt",async()=>{
 let calls=0
 const mock=async(url,{body})=>{
   calls++;assert.equal(url,"https://api.openai.com/v1/images/edits")
   const edit=JSON.parse(body)
   assert.equal(edit.model,"gpt-image-2.6-sunburst")
   assert.equal(edit.quality,"low")
   assert.equal(createHash("sha256").update(edit.prompt).digest("hex"),"53e3257055831c1e219b03d53265ddd9ba6db01566f2163e9c3cba5c290fe169")
   for(const phrase of ["모찌처럼 통통하고 둥근 볼","작은 검은 점 눈을 정확히 두 개","가느다란 무심한 일자 입","얼굴 너비의 약 25~32%","피부는 채색하지 않고","불규칙한 윤곽선","지그재그 선","흰 종이가 불규칙하게 드러나도록"])
     assert.ok(edit.prompt.includes(phrase),phrase)
   assert.ok(!edit.prompt.includes("원본 피부색"))
   assert.equal(edit.store,false);assert.equal(edit.images[0].image_url,"data:image/jpeg;base64,ZmlsZQ==")
   assert.equal(edit.output_format,"png");assert.equal(edit.n,1)
   return Response.json({data:[{b64_json:"YWJj"}]})
 }
 const run=(IMAGE_MODEL,IMAGE_QUALITY)=>imageProvider({IMAGE_MODEL,IMAGE_QUALITY},mock)(new Blob(["file"],{type:"image/jpeg"}))
 for(const id of ["dall-e-3","gpt-image-1","gpt-image-1-mini","gpt-image-1.5","gpt-image-2","unknown","gpt-image-2.6-flare",undefined])
   await assert.rejects(run(id),{status:503})
 const model="gpt-image-2.6-sunburst"
 for(const quality of ["medium","high","auto","",null])await assert.rejects(run(model,quality),{status:503})
 assert.equal(calls,0)
 for(const quality of ["low",undefined])assert.equal((await run(model,quality)).png.length,3)
 assert.equal(calls,2)
})
test("deletion blocks queued generation and cleanup retries after Auth failure",async()=>{
 const a=u(),id=uuid(),uid=a.id
 await init(a);await reserve(db,uid,id,quota)
 await db`update film.jobs set state='queued' where id=${id}`
 assert.equal((await postAs(a)("/account/delete",{uid,confirm:"DELETE"})).status,202)
 let calls=0
 await runJob(db,bucket,{uid,id},async()=>{calls++})
 assert.equal(calls,0)
 await edgeClean(db,bucket)
 await erasePending(db,async()=>{throw Error("temporary")})
 assert.equal((await db`select erased_at from film.accounts where uid=${uid}`)[0].erased_at,null)
 await db`update film.accounts set delete_attempt=null where uid=${uid}`
 await erasePending(db,async()=>{})
 assert.ok((await db`select erased_at from film.accounts where uid=${uid}`)[0].erased_at)
})

test("private review requires opt-in for thumbnail, exposes no account, scrubs evidence on decision",async()=>{
 const user=u(),job=await done(user)
 const jpeg=await sharp({create:{width:256,height:300,channels:3,background:'white'}}).jpeg().toBuffer()
 const report={job,reason:"harm",detail:"그림 왼쪽 확인",thumbnail:jpeg.toString('base64')}
 const send=payload=>postAs(user)("/reports",payload)
 assert.equal((await send(report)).status,400)
 report.sharePreview=true
 for(const changed of [{thumbnail:"bad"},{detail:"x".repeat(201)},{thumbnail:"x".repeat(96000)}]){
   assert.ok([400,413].includes((await send({...report,...changed})).status))
 }
 assert.equal((await postAs(u())("/reports",report)).status,404)
 const res=await send(report)
 assert.equal(res.status,201)
 const {receipt}=await res.json()
 const review=fn=>db.begin(async t=>{await t`set local role kkeujeok_reviewer`;return fn(t)})
 await assert.rejects(review(t=>t`select uid from film.reports`),{code:"42501"})
 await review(async t=>{
    const [row]=await t`select detail,preview_jpeg from film.reports where id=${receipt}`
    assert.equal(row.detail,report.detail)
    assert.ok(jpeg.equals(row.preview_jpeg))
    await t`update film.reports set status='reviewed',decision='unsafe' where id=${receipt}`
 })
 assert.equal((await send(report)).status,201)
 const [closed]=await db`select * from film.reports where id=${receipt}`
 assert.equal(closed.preview_jpeg,null);assert.equal(closed.detail,null);assert.equal(closed.decision,"unsafe")
 assert.ok(closed.reviewed_at)
})
test("review cutoff at seven days even before cleanup, evidence purged, receipt retained",async()=>{
 const a=u(),job=await done(a)
 const {receipt}=await (await postAs(a)("/reports",{job,reason:"other",detail:"오른쪽 위"})).json()
 await db`update film.reports set created=now()-interval '7 days' where id=${receipt}`
 await db.begin(async t=>{
  await t`set local role kkeujeok_reviewer`
  assert.equal((await t`select id from film.reports where id=${receipt}`).length,0)
 })
 await edgeClean(db,bucket)
 assert.equal((await db`select detail from film.reports where id=${receipt}`)[0].detail,null)
})

import {nextReport,decide,reviewPage} from "./review.mjs"
test("operator queue escapes text and rejects a second decision",async()=>{
 const a=u(),job=await done(a)
 const {receipt}=await (await postAs(a)("/reports",{job,reason:"other",detail:"<script>bad</script>"})).json()
 await db`update film.reports set created=now()-interval '5 days' where id=${receipt}`
 const row=await nextReport(db)
 assert.equal(row.id,receipt)
 assert.equal(row.uid,undefined)
 assert.ok(reviewPage(row).includes("&lt;script&gt;"))
 assert.ok(!reviewPage(row).includes("<script>"))
 assert.equal(await decide(db,receipt,"unsafe"),true)
 assert.equal(await decide(db,receipt,"no_violation"),false)
})

test("fresh Edge handler restores completed PNG or one refund after the original client disappears",async()=>{
 const input=sharp({create:{width:64,height:64,channels:3,background:"white"}})
 const jpeg=await input.clone().jpeg().toBuffer(),png=await input.clone().png().toBuffer()
 for(const outcome of ["done","failed","timeout","watchdog"]){
   const user=u(),id=uuid(),path="/jobs/"+id
   let worker,calls=0,release
   const gate=new Promise(resolve=>{release=resolve})
   const create=()=>createHandler({db,bucket,quota,auth:async()=>user,config:async()=>({claim_pepper:pepper}),
     defer:promise=>{worker=promise},
     generate:async()=>{
       calls++
       await gate
       if(outcome==="timeout")throw new DOMException("timeout","TimeoutError")
       if(outcome==="failed")throw Error("provider unavailable")
       return {png,usage:null}
     }})
   const request=(route,body)=>new Request("https://test.invalid"+route,{
      method:body?"POST":"GET",body,headers:{Authorization:"Bearer mock","Content-Type":"image/jpeg","x-consent":"transfer-v2"}})
   assert.equal((await create()(request(path,jpeg))).status,202)
   for(let i=0;i<100&&!calls;i++)await new Promise(r=>setTimeout(r,10))
   assert.equal(calls,1)
   assert.equal((await init(user)).balance,0)
   if(outcome==="watchdog"){
     await db`update film.jobs set changed=now()-interval '4 minutes' where id=${id}`
     await Promise.all([1,2].map(()=>db`select film.recover_stale_jobs()`))
   }
   release()
   await worker
   const resumed=create()
   const me=await (await resumed(request("/me"))).json()
   assert.equal(me.balance,outcome==="done"?0:1)
   const result=await resumed(request(path))
   assert.equal(result.status,200)
   if(outcome==="done"){
     assert.equal(me.job.id,id)
     assert.deepEqual(Buffer.from(await result.arrayBuffer()),png)
     for(let i=0;i<2;i++)assert.equal((await resumed(request(path+"/ack","{}"))).status,204)
   }else{
     assert.equal(me.job,undefined)
     assert.equal((await result.json()).state,"failed")
   }
   await edgeClean(db,bucket)
   assert.equal(data.has(user.id+"/"+id+".png"),false)
   assert.equal((await db`select count(*)::int as n from film.ledger where event='release' and ref=${id}`)[0].n,outcome==="done"?0:1)
   assert.equal(calls,1)
 }
})

import { packs } from "./domain.mjs";
test("shop labels, Play inventory and server catalog agree on the two active packs",async()=>{
  assert.deepEqual(filmProducts.map(p=>[p.id,p.n,filmLabel(p)]),[
    ["kkeujeok.film.10",10,"필름 10장 · 예정가 1,900원"],
    ["kkeujeok.film.25",25,"필름 25장 · 예정가 3,900원"],
  ])
  assert.equal(filmLabel(filmProducts[1],"₩3,900"),"필름 25장 · ₩3,900")
  assert.deepEqual([...packs],filmProducts.map(p=>[p.id,p.n]))
  const restored=[]
  const inventory=[10,12,25,30].map(n=>({purchaseState:"purchased",purchaseToken:uuid(),productId:"kkeujeok.film."+n}))
  await recoverPurchases(async()=>inventory,async p=>restored.push(p.productId))
  assert.deepEqual(restored,["kkeujeok.film.10","kkeujeok.film.25"])
})
for(const units of [10,25]){
  test("Play film "+units+": verify, consume and reverse only the original credit",async()=>{
    const user=u(),uid=user.id,token=uuid(),sku="kkeujeok.film."+units
    const play=fixture((await init(user)).play_id)
    const line=play.p.productLineItem[0]
    line.productId=sku
    line.productOfferDetails.quantity=2
    await assert.rejects(verify(db,play,uid,token))
    line.productOfferDetails.quantity=1
    const consumed=[]
    play.consume=async(id,t)=>{consumed.push([id,t])}
    await Promise.all([1,2].map(()=>verify(db,play,uid,token)))
    assert.deepEqual(consumed,[[sku,token]])
    assert.equal((await init(user)).balance,1+units)
    assert.equal((await db`select units from film.sales where token=${token}`)[0].units,units)
    line.productId="kkeujeok.film."+(units===10?25:10)
    await assert.rejects(verify(db,play,uid,token),{status:403})
    line.productId=sku
    const job=uuid()
    await reserve(db,uid,job,quota)
    await db`update film.jobs set state='running' where id=${job}`
    await settle(db,job,true)
    line.productOfferDetails.refundableQuantity=0
    await Promise.all([verify(db,play,uid,token),refund(db,token),refund(db,token)])
    assert.deepEqual((await db`select delta from film.ledger where ref=${token} order by id`).map(r=>r.delta),[units,-units])
    assert.equal((await init(user)).balance,0)
    await assert.rejects(db`insert into film.sales(token,uid,sku,units) values(${uuid()},${uid},${sku},${units===10?25:10})`,{code:"23514"})
  })
}
test("retired SKUs cannot mint new film but existing purchases can finish and refund",async()=>{
  for(const units of [12,30]){
    const user=u(),uid=user.id,sku="kkeujeok.film."+units,token=uuid()
    const play=fixture((await init(user)).play_id)
    play.p.productLineItem[0].productId=sku
    await assert.rejects(verify(db,play,uid,uuid()),{status:403})
    assert.equal((await init(user)).balance,1)
    await db`insert into film.sales(token,uid,sku,units) values(${token},${uid},${sku},${units})`
    await db`insert into film.ledger(uid,event,ref,delta) values(${uid},'play',${token},${units})`
    await db`update film.accounts set balance=balance+${units} where uid=${uid}`
    await verify(db,play,uid,token)
    assert.equal((await db`select consumed from film.sales where token=${token}`)[0].consumed,true)
    assert.equal((await init(user)).balance,1+units)
    await refund(db,token);await refund(db,token)
    assert.equal((await init(user)).balance,1)
  }
})

test('Toss sandbox binds the user and order, grants once and refunds once',async()=>{
 const {sync}=await import('../supabase/functions/kkeujeok-toss/ledger.mjs')
 const skus=new Map([['a','kkeujeok.film.10'],['b','kkeujeok.film.25']])
 let userKey=22,status='PAYMENT_COMPLETED',sku='a',purchaserMatched=true
 const request=async(path,body,headers)=>{
   if(path.endsWith('generate-token'))return {accessToken:'mock'}
   if(path.endsWith('login-me'))return {userKey}
   assert.equal(headers['x-toss-user-key'],String(userKey))
   return {orderId:body.orderId,status,sku,purchaserMatched}
 }
 const run=(orderId,referrer='SANDBOX')=>sync(db,request,pepper,skus,{authorizationCode:uuid(),referrer,orderId},
   {limits:{minute:100,hour:1000,userMinute:50}})
 await assert.rejects(run(undefined,'DEFAULT'))
 assert.equal((await run()).balance,1)
 assert.equal((await run()).balance,1)
 purchaserMatched=false
 await assert.rejects(run('one'))
 purchaserMatched=true
 const grants=await Promise.all([run('one'),run('one')])
 assert.deepEqual(grants.map(g=>g.balance),[11,11])
 userKey++
 await assert.rejects(run('one'))
 userKey--
 sku='b'
 status='ORDER_IN_PROGRESS'
 await assert.rejects(run('two'))
 status='PURCHASED'
 assert.equal((await run('two')).balance,36)
 status='REFUNDED'
 assert.equal((await run('two')).balance,11)
 assert.equal((await run('two')).balance,11)
 await run('void')
 status='PURCHASED'
 await assert.rejects(run('void'))
})

test("Toss rejects replay before provider, untrusted reward fields, oversized bodies and production proof",async()=>{
 const {sync}=await import("../supabase/functions/kkeujeok-toss/ledger.mjs")
 const {readLoginRequest}=await import("../supabase/functions/kkeujeok-toss/security.mjs")
 const skus=new Map([["a","kkeujeok.film.10"],["b","kkeujeok.film.25"]])
 let calls=0
 const provider=async path=>{calls++;return path.endsWith("generate-token")?{accessToken:"mock"}:{userKey:555}}
 const body={authorizationCode:uuid(),referrer:"SANDBOX"}
 const run=()=>sync(db,provider,pepper,skus,body,{limits:{minute:100,hour:1000,userMinute:50}})
 const results=await Promise.allSettled([run(),run(),run()])
 assert.equal(results.filter(r=>r.status==="fulfilled").length,1)
 assert.equal(results.filter(r=>r.status==="rejected"&&r.reason.status===409).length,2)
 assert.equal(calls,2)
 const req=body=>new Request("https://test.invalid",{method:"POST",headers:{"Content-Type":"application/json"},body})
 assert.deepEqual(await readLoginRequest(req(JSON.stringify(body))),body)
 await assert.rejects(readLoginRequest(req(JSON.stringify({...body,advertisementComplete:true}))),{status:400})
 await assert.rejects(readLoginRequest(req(JSON.stringify({...body,referrer:"DEFAULT"}))),{status:403})
 await assert.rejects(readLoginRequest(req("x".repeat(4097))),{status:413})
 await assert.rejects(readLoginRequest(req("not json")),{status:400})
 const code=uuid()
 const fail=()=>sync(db,async()=>{throw Error("provider unavailable")},pepper,skus,{authorizationCode:code,referrer:"SANDBOX"},{limits:{minute:100,hour:1000,userMinute:50}})
 await assert.rejects(fail(),/provider unavailable/)
 await assert.rejects(fail(),{status:409})
})

test("Toss global rate cap stops provider requests and reward mode is fail closed",async()=>{
 const {sync}=await import("../supabase/functions/kkeujeok-toss/ledger.mjs")
 await db`delete from film.toss_rate`
 const skus=new Map([["a","kkeujeok.film.10"],["b","kkeujeok.film.25"]])
 let calls=0
 const provider=async path=>{calls++;return path.endsWith("generate-token")?{accessToken:"mock"}:{userKey:777}}
 const run=(mode,limit=1)=>sync(db,provider,pepper,skus,{authorizationCode:uuid(),referrer:"SANDBOX"},{welcomeMode:mode,limits:{minute:limit,hour:100,userMinute:10}})
 assert.equal((await run("disabled")).balance,0)
 await assert.rejects(run("disabled"),{status:429})
 await assert.rejects(run("rewarded",100),{status:503})
 assert.equal(calls,2)
 assert.equal((await run("free",100)).balance,1)
 assert.equal((await run("free",100)).balance,1)
})

test("Toss verified user limit stops order lookup and financial ledger survives deletion",async()=>{
 const {sync}=await import("../supabase/functions/kkeujeok-toss/ledger.mjs")
 const {fingerprint}=await import("../supabase/functions/kkeujeok-toss/security.mjs")
 const skus=new Map([["a","kkeujeok.film.10"],["b","kkeujeok.film.25"]]),userKey=988
 let lookups=0
 const provider=async(path,body)=>{
   if(path.endsWith("generate-token"))return {accessToken:"mock"}
   if(path.endsWith("login-me"))return {userKey}
   lookups++;return {orderId:body.orderId,sku:"a",status:"PURCHASED",purchaserMatched:true}
 }
 const run=orderId=>sync(db,provider,pepper,skus,{authorizationCode:uuid(),referrer:"SANDBOX",orderId},{limits:{minute:100,hour:1000,userMinute:1}})
 const order=uuid()
 assert.equal((await run(order)).balance,11)
 await assert.rejects(run(uuid()),{status:429})
 assert.equal(lookups,1)
 const ref=fingerprint(pepper,"order:"+order)
 const [{uid}]=await db`select uid from film.ledger where ref=${ref} and event='toss-buy'`
 const {requestDeletion,expireData}=await import("../supabase/functions/kkeujeok-api/lifecycle.mjs")
 await assert.rejects(requestDeletion(db,uid),{status:403})
 await requestDeletion(db,uid,true)
 await erasePending(db,async()=>{})
 assert.equal((await db`select count(*)::int as n from film.ledger where ref=${ref} and event='toss-buy'`)[0].n,1)
 await db`update film.accounts set erased_at=now()-interval '100 days' where uid=${uid}`
 await expireData(db)
 assert.equal((await db`select count(*)::int as n from film.accounts where uid=${uid}`)[0].n,1)
})

test("security monitor counters are private, report a stale heartbeat and update on actual maintenance",async()=>{
 await db`update film.maintenance_health set last_success=now()-interval '16 minutes' where singleton`
 const health=async()=>(await db`select film.security_health() as value`)[0].value
 assert.equal((await health()).heartbeat_stale,true)
 for(const role of ["anon","authenticated"]){
   await assert.rejects(db.begin(async t=>{await t.unsafe("set local role "+role);await t`select film.security_health()`}),{code:"42501"})
   for(const table of ["toss_login_proofs","toss_rate","maintenance_health"])
     await assert.rejects(db.begin(async t=>{await t.unsafe("set local role "+role);await t.unsafe("select * from film."+table)}),{code:"42501"})
 }
 const ticket=(uuid()+uuid()).replaceAll("-","")
 await db`update film.edge_config set cron_secret=${ticket},cron_expires=now()+interval '90 seconds'`
 const res=await createHandler({db,bucket})(new Request("https://test.invalid/maintenance",{method:"POST",headers:{"x-kkeujeok-maintenance":ticket}}))
 assert.equal(res.status,200)
 assert.equal((await health()).heartbeat_stale,false)
 assert.equal((await health()).consecutive_failures,0)
})

test("a previously valid JWT cannot access a deleted session or another user's session",async()=>{
 const {authenticatedUser,recentlyReauthenticated}=await import("../supabase/functions/kkeujeok-api/auth-session.mjs")
 const a=u(),b=u(),sid=uuid()
 const token=claims=>["mock",Buffer.from(JSON.stringify(claims)).toString("base64url"),"mock"].join(".")
 const good=token({sub:a.id,session_id:sid,amr:[{method:"otp"}]})
 const wrong=token({sub:b.id,session_id:sid,amr:[{method:"otp"}]})
 await db`insert into auth.sessions(id,user_id) values(${sid},${a.id})`
 assert.deepEqual(await authenticatedUser(db,async()=>a,good),a)
 assert.equal(await authenticatedUser(db,async()=>b,wrong),null)
 assert.equal(await authenticatedUser(db,async()=>null,good),null)
 assert.equal(await authenticatedUser(db,async()=>a,"not a JWT"),null)
 assert.equal(await recentlyReauthenticated(db,good,a.id),true)
 await db`update auth.sessions set created_at=now()-interval '11 minutes' where id=${sid}`
 assert.equal(await recentlyReauthenticated(db,good,a.id),false)
 await db`delete from auth.sessions where id=${sid}`
 assert.equal(await authenticatedUser(db,async()=>a,good),null)
 assert.equal(await recentlyReauthenticated(db,good,a.id),false)
})

test("maintenance reflects processing failure rather than falsely recording success",async()=>{
 const a=u(),id=await done(a)
 await db`update film.accounts set deletion_requested=now() where uid=${a.id}`
 await db`update film.jobs set original_removed=true,result_removed=true,state='expired' where id=${id}`
 const [{last_success:before}]=await db`select last_success from film.maintenance_health`
 const ticket=(uuid()+uuid()).replaceAll("-","")
 await db`update film.edge_config set cron_secret=${ticket},cron_expires=now()+interval '90 seconds'`
 const handler=createHandler({db,bucket,removeUser:async()=>{throw Error("simulated cleanup outage")}})
 const res=await handler(new Request("https://test.invalid/maintenance",{method:"POST",headers:{"x-kkeujeok-maintenance":ticket}}))
 assert.equal(res.status,503)
 const [row]=await db`select last_success,consecutive_failures,last_failures from film.maintenance_health`
 assert.equal(+row.last_success,+before)
 assert.ok(row.consecutive_failures>=1&&row.last_failures>=1)
})

import {sync as tossSync} from "../supabase/functions/kkeujeok-toss/ledger.mjs"
import {session,unlink} from "../supabase/functions/kkeujeok-toss/sessions.mjs"
import {sourceKey} from "../supabase/functions/kkeujeok-toss/security.mjs"
const catalog=new Map([["small","kkeujeok.film.10"],["large","kkeujeok.film.25"]])
function tossClient(userKey){
 const state={userKey,orders:0,sku:"small",status:"PAYMENT_COMPLETED",matched:true}
 const provider=async(path,body)=>{
   if(path.endsWith("generate-token"))return {accessToken:"test"}
   if(path.endsWith("login-me"))return {userKey:state.userKey}
   if(path.endsWith("remove-by-access-token"))return {}
   state.orders++
   if(state.offline)throw Error("offline")
   return {orderId:state.wrong?"mismatch":body.orderId,sku:state.sku,status:state.status,purchaserMatched:state.matched}
 }
 return {state,run:(options={},orderId)=>tossSync(db,provider,pepper,catalog,{authorizationCode:uuid(),referrer:"SANDBOX",orderId},{limits:{minute:500,hour:500,userMinute:50},...options})}
}
test("preauth isolates bad proofs by trusted hop and retains service and verified caps",async()=>{
 await db`delete from film.toss_rate`
 const source=ip=>sourceKey(new Request("https://test.invalid",{headers:{"x-forwarded-for":uuid()+", "+ip}}),pepper,1)
 assert.throws(()=>sourceKey(new Request("https://test.invalid"),pepper,0))
 let count=0
 const fail=()=>tossSync(db,async()=>{count++;throw Error("invalid")},pepper,catalog,
 {authorizationCode:uuid(),referrer:"SANDBOX"},{source:source("192.0.2.1")})
 const attempts=await Promise.allSettled(Array.from({length:40},fail))
 assert.equal(count,5)
 assert.equal(attempts.filter(a=>a.reason.status===429).length,35)
 assert.equal((await db`select * from film.toss_rate where scope like 'verified:%'`).length,0)
 assert.equal((await tossClient(991).run({source:source("192.0.2.2")})).balance,1)
})
test("rejected uploads never reserve a film or reach provider, including metadata after SOF",async()=>{
 const a=u()
 const src=sharp({create:{width:256,height:256,channels:3,background:"white"}})
 const jpeg=await src.clone().jpeg().toBuffer()
 const metadata=await src.clone().withMetadata().jpeg().toBuffer()
 const sos=jpeg.indexOf(Buffer.from([255,218]))
 const tagged=Buffer.concat([jpeg.subarray(0,sos),Buffer.from([255,225,0,6,69,120,105,102]),jpeg.subarray(sos)])
 assert.ok(validJpeg(jpeg,true))
 let calls=0
 const handler=createHandler({db,auth:async()=>a,config:async()=>({claim_pepper:pepper}),bucket,quota,generate:async()=>{calls++},defer:()=>{}})
 for(const body of [metadata,tagged,Buffer.concat([jpeg.subarray(0,sos),jpeg.subarray(-2)]),Buffer.concat([jpeg.subarray(0,-12),jpeg.subarray(-2)]),Buffer.concat([jpeg,jpeg])]){
   assert.equal(validJpeg(body,true),false)
   const r=await handler(new Request("https://test.invalid/jobs/"+uuid(),{method:"POST",body,headers:{authorization:"Bearer local","content-type":"image/jpeg","x-consent":"transfer-v2"}}))
   assert.equal(r.status,400)
 }
 assert.equal(calls,0)
 assert.equal((await init(a)).balance,1)
})
test("late write after timeout, failed delete, account erasure and metadata sweep",async()=>{
 const {requestDeletion}=await import("../supabase/functions/kkeujeok-api/lifecycle.mjs")
 const png=await sharp({create:{width:16,height:16,channels:3,background:"white"}}).png().toBuffer()
 for(const erase of [false,true]){
   const a=u(),uid=a.id,id=uuid(),key=uid+"/"+id+".png"
   await init(a);await reserve(db,uid,id,quota)
   await db`update film.jobs set state='queued' where id=${id}`
   const delayed={...bucket,upload:async(k,v)=>{
     await db`update film.jobs set changed=now()-interval '4 minutes' where id=${id}`
     await edgeClean(db,bucket)
     if(erase){
       await requestDeletion(db,uid)
       await erasePending(db,async()=>{})
       assert.equal((await db`select from film.jobs where id=${id}`).length,0)
     }
     await db`insert into storage.objects values('kkeujeok-private',${k},now()-interval '11 minutes')`
     return bucket.upload(k,v)
   },remove:async keys=>keys.includes(key)?{error:true}:bucket.remove(keys)}
   await runJob(db,delayed,{uid,id},async()=>({png}))
   assert.ok(data.has(key))
   if(!erase){
     assert.equal((await db`select result_removed from film.jobs where id=${id}`)[0].result_removed,false)
     assert.equal((await init(a)).balance,1)
   }
   assert.ok(await edgeClean(db,delayed)>0)
   assert.equal(await edgeClean(db,bucket),0)
   assert.ok(!data.has(key))
   await db`delete from storage.objects where name=${key}`
 }
})
test("Toss session and callback authentication, account isolation, deletion and rejoin",async()=>{
 const client=tossClient(992),basic=uuid(),login=await client.run(),token=login.session
 const verified=await session(db,pepper,token)
 assert.ok(verified.toss)
 assert.equal(await session(db,pepper,token+'x'),null)
 const api=createHandler({db,auth:t=>session(db,pepper,t),config:async()=>({}),bucket,quota})
 const get=(path,t)=>api(new Request("https://test.invalid"+path,{headers:{Authorization:"Bearer "+t}}))
 assert.equal((await get("/me",token)).status,200)
 assert.equal((await get("/jobs/"+await done(u()),token)).status,404)
 await assert.rejects(tossClient(993).run({token},uuid()),{status:403})
 const callback=password=>unlink(db,new Request("https://test.invalid/unlink",{method:"POST",headers:{"content-type":"application/json",authorization:"Basic "+Buffer.from(password).toString("base64")},body:JSON.stringify({userKey:992,referrer:"UNLINK"})}),pepper,basic)
 await assert.rejects(callback(uuid()),{status:401})
 assert.ok(await session(db,pepper,token))
 await callback(basic)
 assert.equal((await get("/me",token)).status,401)
 await assert.rejects(client.run(),{status:403})
 await erasePending(db,async()=>{})
 const next=await client.run()
 assert.equal(next.balance,0)
 await client.run({token:next.session,action:"delete"})
 assert.equal(await session(db,pepper,next.session),null)
 await erasePending(db,async()=>{})
 assert.equal((await client.run()).balance,0)
})
test("Toss order recovery after disconnect checks actual status, SKU, purchaser and refund debt",async()=>{
 const {run,state}=tossClient(994),token=(await run()).session,order=uuid()
 const sale=()=>run({token},order)
 for(const field of ["wrong","offline","matched","sku","status"]){
  const old=state[field]
  state[field]=field==="matched"?undefined:field==="sku"?"unknown":field==="status"?"ORDER_IN_PROGRESS":true
  await assert.rejects(sale())
  state[field]=old
 }
 assert.equal((await session(db,pepper,token)).balance,1)
 await Promise.all([sale(),sale()])
 const {id}=await session(db,pepper,token)
 await db`update film.accounts set balance=2 where uid=${id}`
 state.status="REFUNDED"
 await Promise.all([sale(),sale()])
 assert.equal((await session(db,pepper,token)).balance,-8)
 state.status="PURCHASED"
 await assert.rejects(sale())
 assert.equal((await session(db,pepper,token)).balance,-8)
})
test("failed jobs count toward rolling user and global budgets and private monitor redacts identity",async()=>{
 const a=u(),id=uuid()
 await init(a)
 const limits={unit:1,perUser:50,day:99999,month:99999,userDay:1,userMonth:1}
 await reserve(db,a.id,id,limits)
 await Promise.all([settle(db,id,false),settle(db,id,false)])
 await assert.rejects(reserve(db,a.id,uuid(),limits),{status:429})
 await db`update film.jobs set created=now()-interval '2 days' where id=${id}`
 await assert.rejects(reserve(db,a.id,uuid(),limits),{status:429})
 await assert.rejects(reserve(db,a.id,uuid(),{...limits,userMonth:500,month:1}),{status:429})
 const key=uuid(),handler=createHandler({db,monitorKey:key,quota:{unit:1,month:1,day:1}})
 const poll=k=>handler(new Request("https://test.invalid/monitor",{headers:{"x-monitor-key":k}}))
 assert.equal((await poll(uuid())).status,401)
 await db`update film.maintenance_health set last_success=now()-interval '20 minutes',storage_failures=1`
 await db`insert into film.toss_pending(ref,uid,created) values(${uuid()},${a.id},now()-interval '20 minutes')`
 const flags=await (await poll(key)).json()
 assert.deepEqual(Object.keys(flags).sort(),["budget","heartbeat","jobs","payment","storage"])
 assert.ok(flags.budget&&flags.heartbeat&&flags.storage&&flags.payment)
 assert.ok(Object.values(flags).every(v=>typeof v==="boolean"))
 for(const role of ["anon","authenticated"])for(const table of ["toss_sessions","toss_pending"]){
  await assert.rejects(db.begin(async t=>{await t.unsafe("set local role "+role);await t.unsafe("select * from film."+table)}),{code:"42501"})
 }
})
test("public proof exhaustion preserves a bounded authenticated recovery reserve",async()=>{
 await db`delete from film.toss_rate`
 const c=tossClient(995),opts={source:uuid(),limits:{minute:2,hour:10,userMinute:5,verifiedMinute:5}}
 const token=(await c.run(opts)).session
 await assert.rejects(tossSync(db,async()=>{throw Error("offline")},pepper,catalog,{referrer:"SANDBOX",authorizationCode:uuid()},opts),/offline/)
 await assert.rejects(c.run(opts),{status:429})
 await assert.rejects(c.run({...opts,token:token+"x"},uuid()),{status:401})
 assert.equal((await c.run({...opts,token},uuid())).balance,11)
})
test("deleting during a running generation cancels output and returns exactly one film",async()=>{
 const a=u(),uid=a.id,id=uuid()
 await init(a);await reserve(db,uid,id,quota)
 await db`update film.jobs set state='queued' where id=${id}`
 const png=await sharp({create:{width:16,height:16,channels:3,background:"white"}}).png().toBuffer()
 const {requestDeletion}=await import("../supabase/functions/kkeujeok-api/lifecycle.mjs")
 await runJob(db,bucket,{uid,id},async()=>{await requestDeletion(db,uid);return {png}})
 assert.equal(data.has(uid+"/"+id+".png"),false)
 assert.equal((await db`select count(*)::int n from film.ledger where event='release' and ref=${id}`)[0].n,1)
 await edgeClean(db,bucket);await erasePending(db,async()=>{})
 assert.ok((await db`select erased_at from film.accounts where uid=${uid}`)[0].erased_at)
})

import {purchases,applyRefund} from "../supabase/functions/kkeujeok-toss/refunds.mjs"
const refundLimits={unit:1,perUser:100,day:1000000,month:1000000}
async function useFilm(uid,outcome=true){
 const id=uuid()
 await reserve(db,uid,id,refundLimits)
 await db`update film.jobs set state='running' where id=${id}`
 if(outcome==="timeout"){
  await db`update film.jobs set changed=now()-interval '5 minutes' where id=${id}`
  await db`select film.recover_stale_jobs()`
  assert.equal(await settle(db,id,true),false)
 }else{
  assert.equal(await settle(db,id,outcome),true)
  await db`update film.jobs set state='ack' where id=${id} and state='done'`
 }
}
test("Toss lot allocation: free first, FIFO, failures and SQL watchdog release the exact lot",async()=>{
 const {run,state}=tossClient(2001)
 const {session:token}=await run()
 const {id}=await session(db,pepper,token)
 assert.deepEqual([...(await purchases(db,id))],[])
 await run({token},uuid())
 state.sku="large";await run({token},uuid())
 const amounts=async()=>[...(await purchases(db,id))].map(x=>[x.units,x.used,x.remaining,x.reserved])
 await useFilm(id)
 assert.deepEqual(await amounts(),[[25,0,25,0],[10,0,10,0]])
 await useFilm(id,false);await useFilm(id,'timeout')
 assert.deepEqual(await amounts(),[[25,0,25,0],[10,0,10,0]])
 for(let i=0;i<11;i++)await useFilm(id)
 assert.deepEqual(await amounts(),[[25,1,24,0],[10,10,0,0]])
 const [,old]=await purchases(db,id)
 assert.equal((await applyRefund(db,id,{lot:old.id,reason:'defect'})).status,'review')
})
test("Toss review: IDOR, forged cash amounts, concurrent requests, partial reconciliation then full refund",async()=>{
 const {run,state}=tossClient(2002),order=uuid()
 const {session:token}=await run()
 const {id}=await session(db,pepper,token)
 await run({token},order)
 await useFilm(id);await useFilm(id);await useFilm(id)
 const [lot]=await purchases(db,id)
 assert.equal(lot.remaining,8)
 const api=createHandler({db,auth:t=>session(db,pepper,t)})
 const post=(token,body)=>api(new Request("https://test.invalid/refunds",{method:"POST",headers:{authorization:"Bearer "+token,"content-type":"application/json"},body:JSON.stringify(body)}))
 const body={lot:lot.id,reason:"partial"}
 assert.equal((await post("bad",body)).status,401)
 assert.equal((await post((await tossClient(2003).run()).session,body)).status,404)
 assert.equal((await post(token,{...body,paid_won:1900})).status,400)
 assert.equal((await post(token,{...body,lot:[lot.id]})).status,400)
 const [a,b]=await Promise.all([post(token,body),post(token,body)])
 assert.equal(a.status,202)
 const receipt=(await a.json()).id
 assert.equal((await b.json()).id,receipt)
 assert.equal((await session(db,pepper,token)).balance,0)
 assert.equal((await db`select balance from film.accounts where uid=${id}`)[0].balance,8)
 await assert.rejects(useFilm(id),{status:402})
 const evidence='a'.repeat(64)
 const record=async n=>(await db`select film.record_partial(${receipt},${n},1520,${evidence}) ok`)[0].ok
 await assert.rejects(record(9))
 assert.equal(await record(8),true)
 assert.equal(await record(8),false)
 assert.equal((await session(db,pepper,token)).balance,0)
 state.status='REFUNDED'
 await Promise.all([run({token},order),run({token},order)])
 assert.equal((await session(db,pepper,token)).balance,-2)
 assert.equal((await purchases(db,id))[0].recovered,10)
 assert.equal((await applyRefund(db,id,body)).status,'refunded')
})
test("closure review includes unused paid units, excludes reward-only accounts and prevents replay",async()=>{
 const c=tossClient(2004),order=uuid(),token=(await c.run()).session
 const {id}=await session(db,pepper,token)
 await c.run({token},order)
 await db`select film.queue_closure()`
 assert.equal(+(await db`select film.queue_closure() n`)[0].n,0)
 assert.equal((await purchases(db,id))[0].reason,'closure')
 assert.equal((await session(db,pepper,token)).balance,1)
 assert.equal((await db`select balance from film.accounts where uid=${id}`)[0].balance,11)
 c.state.status="REFUNDED";await c.run({token},order)
 assert.equal((await session(db,pepper,token)).balance,1)
 assert.equal((await purchases(db,id))[0].status,'confirmed')
 for(const role of ['anon','authenticated'])for(const query of ['select * from film.toss_lots','select * from film.refund_cases','select film.queue_closure()','select film.spendable(null,1)','select film.record_partial(null,1,1,null)']){
  await assert.rejects(db.begin(async t=>{await t.unsafe('set local role '+role);await t.unsafe(query)}),{code:'42501'})
 }
})

test("Doodlet sandbox requires tester and consent; deliver, ACK and compensate",async()=>{
 const client=tossClient(3019),token=(await client.run()).session
 const {id}=await session(db,pepper,token)
 await client.run({token},uuid())
 const image=sharp({create:{width:100,height:100,channels:3,background:"blue"}})
 const jpg=await image.clone().jpeg().toBuffer(),png=await image.png().toBuffer()
 let task,calls=0,fail=false
 const handler=(tossTester,tossPublic=false)=>createHandler({db,bucket,quota:refundLimits,tossTester,tossPublic,
  auth:t=>session(db,pepper,t),config:async()=>({}),defer:p=>{task=p},
  generate:async()=>{calls++;if(fail)throw Error("timeout");return {png}}})
 const call=(api,path,method="GET",body,consent=true)=>api(new Request("https://test.invalid/kkeujeok-api"+path,
 {method,body,headers:{Authorization:"Bearer "+token,"content-type":"image/jpeg",...(consent?{"x-consent":consent===true?"transfer-v2":consent}:{})}}))
 const api=handler(id),path="/jobs/"+uuid(),me=async()=> (await call(api,"/me")).json()
 const before=await me()
 assert.equal(before.ai,true)
 for(const tester of ["",uuid()])assert.equal((await call(handler(tester),path,"POST",jpg)).status,503)
 assert.equal((await call(api,path,"POST",jpg,false)).status,400)
 assert.equal((await call(handler("",true),path,"POST",jpg)).status,400)
 assert.equal((await call(api,path,"POST",jpg)).status,202)
 await task
 assert.equal((await me()).job.state,"done")
 assert.deepEqual(Buffer.from(await (await call(api,path)).arrayBuffer()),png)
 for(let n=0;n<2;n++)assert.equal((await call(api,path+"/ack","POST")).status,204)
 fail=true
 assert.equal((await call(handler("",true),"/jobs/"+uuid(),"POST",jpg,"transfer-v3")).status,202)
 await task
 assert.equal((await me()).balance,before.balance-1)
 assert.equal(calls,2)
})


test("QR login is opt-in; only authenticated matching paid orders grant once",async()=>{
 const {sync}=await import('../supabase/functions/kkeujeok-toss/ledger.mjs')
 const {readLoginRequest}=await import('../supabase/functions/kkeujeok-toss/security.mjs')
 const req=()=>new Request("https://test.invalid",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({authorizationCode:uuid(),referrer:"DEFAULT"})})
 await assert.rejects(readLoginRequest(req()))
 const proof=await readLoginRequest(req(),true)
 const skus=new Map([["small","kkeujeok.film.10"],["large","kkeujeok.film.25"]])
 let status="PAYMENT_COMPLETED",purchaserMatched=true
 const partner=async(path,body)=>path.endsWith("generate-token")?{accessToken:"mock"}:
   path.endsWith("login-me")?{userKey:990001}:{orderId:body.orderId,status,purchaserMatched,sku:"large"}
 const opts={qr:true,welcomeMode:"disabled",limits:{minute:200,hour:1000,userMinute:100}}
 const {session:token}=await sync(db,partner,pepper,skus,proof,opts)
 const orderId=uuid()
 const order=()=>sync(db,partner,pepper,skus,{...proof,authorizationCode:uuid(),orderId},{...opts,token,action:"order"})
 purchaserMatched=false
 await assert.rejects(order())
 purchaserMatched=true
 status="ORDER_IN_PROGRESS"
 await assert.rejects(order())
 status="PAYMENT_COMPLETED"
 for(const r of await Promise.all([order(),order()]))assert.deepEqual(r,{balance:25,verifiedSku:"large",granted:true})
 status="REFUNDED"
 for(const r of [await order(),await order()])assert.deepEqual(r,{balance:0,verifiedSku:"large",granted:false})
})

test("Review freezes one lot, leaves free and other paid film usable, releases on closure",async()=>{
 const {run}=tossClient(4311),token=(await run()).session
 const {id}=await session(db,pepper,token)
 await run({token},uuid())
 const [lot]=await purchases(db,id)
 const review=await applyRefund(db,id,{lot:lot.id,reason:"withdraw"})
 assert.equal(review.balance,1)
 await useFilm(id)
 await assert.rejects(useFilm(id),{status:402})
 assert.equal((await run({token},uuid())).balance,10)
 await useFilm(id)
 assert.equal((await purchases(db,id)).find(x=>x.id===lot.id).used,0)
 assert.equal((await session(db,pepper,token)).balance,9)
 await db`update film.refund_cases set status='closed',resolved=now() where id=${review.id}`
 assert.equal((await session(db,pepper,token)).balance,19)
 await useFilm(id)
 assert.equal((await purchases(db,id)).find(x=>x.id===lot.id).used,1)
})

test("Retention removes only expired closed complaints and protects order evidence and open reviews",async()=>{
 const {expireData}=await import("../supabase/functions/kkeujeok-api/lifecycle.mjs")
 const {run}=tossClient(4312),token=(await run()).session
 const {id}=await session(db,pepper,token)
 await run({token},uuid())
 const [lot]=await purchases(db,id)
 await db`insert into film.refund_cases(lot,reason,status,created,resolved) values
 (${lot.id},'defect','closed',now()-interval '5 years',now()-interval '4 years'),
 (${lot.id},'withdraw','closed',now()-interval '5 years',now()-interval '4 years'),
 (${lot.id},'other','closed',now()-interval '2 years',now()-interval '1 year'),
 (${lot.id},'partial','review',now()-interval '5 years',null)`
 await expireData(db)
 assert.deepEqual((await db`select reason from film.refund_cases where lot=${lot.id} order by reason`).map(x=>x.reason),['other','partial','withdraw'])
 assert.equal((await session(db,pepper,token)).balance,1)
})

test("Reservation already in progress is released into the review hold on failure",async()=>{
 const {run}=tossClient(4313),token=(await run()).session
 const {id}=await session(db,pepper,token)
 await run({token},uuid())
 await useFilm(id)
 const job=uuid()
 await reserve(db,id,job,refundLimits)
 const [lot]=await purchases(db,id)
 assert.equal(lot.reserved,1)
 assert.equal((await applyRefund(db,id,{lot:lot.id,reason:"defect"})).balance,0)
 await db`update film.jobs set state='running' where id=${job}`
 await settle(db,job,false)
 assert.equal((await purchases(db,id))[0].remaining,10)
 await assert.rejects(useFilm(id),{status:402})
})

test("Rejoining cannot attach a new debit or a new balance to a prior lifetime's order",async()=>{
 const {run}=tossClient(4314),token=(await run()).session
 const {id}=await session(db,pepper,token)
 await run({token},uuid())
 const [old]=await purchases(db,id)
 await applyRefund(db,id,{lot:old.id,reason:'defect'})
 await run({token,action:'delete'})
 await erasePending(db,async()=>{})
 const back=await run()
 assert.equal(back.balance,0)
 assert.equal((await run({token:back.session},uuid())).balance,10)
 await useFilm(id)
 assert.equal((await purchases(db,id)).find(x=>x.id!==old.id).used,1)
})

test("ordinary accounts require OTP, only server-issued unexpired review access permits password",async()=>{
 const {authenticatedUser,recentlyReauthenticated}=await import("../supabase/functions/kkeujeok-api/auth-session.mjs")
 const a=u(),sid=uuid(), now=Math.floor(Date.now()/1000)
 const jwt=(...methods)=>["mock",Buffer.from(JSON.stringify({sub:a.id,session_id:sid,amr:methods.map(method=>({method}))})).toString("base64url"),"mock"].join(".")
 await db`insert into auth.sessions(id,user_id) values(${sid},${a.id})`
 const checkLogin=(user,...methods)=>authenticatedUser(db,async()=>user,jwt(...methods))
 assert.equal(await checkLogin(a,"password"),null)
 assert.equal(await checkLogin(a,"token_refresh"),null)
 assert.equal(await checkLogin({...a,user_metadata:{doodlet_review_until:now+60}},"password"),null)
 assert.equal(await checkLogin({...a,app_metadata:{doodlet_review_until:now-1}},"password"),null)
 assert.equal((await checkLogin(a,"otp","token_refresh")).id,a.id)
 assert.equal((await checkLogin({...a,app_metadata:{doodlet_review_until:now+60}},"password")).id,a.id)
 assert.equal(await recentlyReauthenticated(db,jwt("password"),a.id),false)
})

test("active Play account retires only settled, old orders without changing balance or regranting",async()=>{
 const {expireData}=await import("../supabase/functions/kkeujeok-api/lifecycle.mjs")
 const a=u(),play=fixture((await init(a)).play_id),old=uuid(),fresh=uuid(),pending=uuid()
 for(const tok of [old,fresh,pending]) await verify(db,play,a.id,tok)
 await db`update film.sales set created=now()-interval '6 years',consumed=(token<>${pending}) where token in (${old},${pending})`
 await db`update film.ledger set created=now()-interval '6 years' where ref in (${old},${pending})`
 await Promise.all([expireData(db),expireData(db)])
 assert.equal((await db`select token from film.sales where uid=${a.id}`).length,2)
 assert.equal((await db`select id from film.ledger where ref=${old}`).length,0)
 await assert.rejects(verify(db,play,a.id,old))
 await refund(db,old)
 assert.equal((await db`select token from film.voids where token=${old}`).length,0)
 assert.equal((await init(a)).balance,31)
 assert.equal((await db`select sum(delta)::int as n from film.ledger where uid=${a.id}`)[0].n,31)
})

test("Toss retirement preserves unused credit and open disputes, blocks old order replay",async()=>{
 const {expireData}=await import("../supabase/functions/kkeujeok-api/lifecycle.mjs")
 const {run}=tossClient(6401),token=(await run()).session,order=uuid()
 const {id}=await session(db,pepper,token)
 await run({token},order)
 const [lot]=await purchases(db,id)
 for(let n=0;n<11;n++)await useFilm(id)
 await run({token},uuid())
 await db`update film.accounts set toss_epoch=now()-interval '7 years' where uid=${id}`
 await db`update film.toss_lots set credited=now()-interval '6 years' where uid=${id}`
 await db`update film.ledger set created=now()-interval '6 years' where uid=${id} and event='toss-buy'`
 await db`update film.jobs set changed=now()-interval '6 years',state='ack' where paid_lot=${lot.id}`
 await db`insert into film.refund_cases(lot,reason,created) values(${lot.id},'other',now()-interval '6 years')`
 await expireData(db)
 assert.equal((await purchases(db,id)).length,2)
 await db`update film.refund_cases set status='closed',resolved=now()-interval '5 years 1 day' where lot=${lot.id}`
 await expireData(db)
 assert.equal((await purchases(db,id)).length,1)
 await assert.rejects(run({token},order))
 assert.equal((await db`select balance from film.accounts where uid=${id}`)[0].balance,10)
 assert.equal((await db`select sum(delta)::int as n from film.ledger where uid=${id}`)[0].n,10)
 assert.equal((await db`select ref from film.toss_pending where uid=${id}`).length,0)
})

test("partial refund settlement evidence cannot be reused after old records are removed",async()=>{
 const {expireData}=await import("../supabase/functions/kkeujeok-api/lifecycle.mjs")
 const {run}=tossClient(6402),token=(await run()).session
 const {id}=await session(db,pepper,token)
 await run({token},uuid())
 const [lot]=await purchases(db,id),ev="e".repeat(64)
 await db`update film.toss_lots set used=9, recovered=1,credited=now()-interval '6 years' where id=${lot.id}`
 await db`insert into film.refund_cases(lot,reason,status,created,resolved,evidence,units,paid_won) values
   (${lot.id},'partial','confirmed',now()-interval '6 years',now()-interval '6 years',${ev},1,190)`
 await db`insert into film.ledger(uid,event,ref,delta) values(${id},'toss-partial',${ev},-1)`
 await db`update film.ledger set created=now()-interval '6 years' where uid=${id}`
 await expireData(db)
 assert.equal((await purchases(db,id)).length,0)
 assert.equal((await db`select id from film.ledger where ref=${ev}`).length,0)
 await assert.rejects(db`insert into film.ledger(uid,event,ref,delta) values(${id},'toss-partial',${ev},-1)`,/retired transaction/)
 for (const role of ['anon','authenticated']) assert.equal((await db`select has_table_privilege(${role},'film.retired_orders','select,insert,update,delete') ok`)[0].ok,false)
})

test("shared service refuses cross-platform balances and deletion even for identical account IDs",async()=>{
 const {requestDeletion}=await import("../supabase/functions/kkeujeok-api/lifecycle.mjs")
 const {run}=tossClient(80401),token=(await run()).session
 const {id}=await session(db,pepper,token)
 await run({token},uuid())
 await assert.rejects(init({...u(),id}),{status:403})
 await assert.rejects(requestDeletion(db,id),{status:403})
 assert.equal((await session(db,pepper,token)).balance,11)
 const play=u()
 await init(play)
 await assert.rejects(requestDeletion(db,play.id,true),{status:403})
 assert.equal((await init(play)).balance,1)
 const cutoff=new Date(Date.now()+60000).toISOString()
 assert.equal(await session(db,pepper,token,false,cutoff),null)
 await assert.rejects(run({since:cutoff}),{status:403})
})
test("cutover rejects pre-release Play accounts even when the OTP session is fresh",async()=>{
 const {authenticatedUser}=await import("../supabase/functions/kkeujeok-api/auth-session.mjs")
 const a=u(), sid=uuid(),cutoff="2027-01-02T00:00:00.000Z"
 const jwt=["mock",Buffer.from(JSON.stringify({sub:a.id,session_id:sid,amr:[{method:"otp"}]})).toString("base64url"),"mock"].join(".")
 await db`insert into auth.sessions(id,user_id) values(${sid},${a.id})`
 const check=created_at=>authenticatedUser(db,async()=>({...a,created_at}),jwt,cutoff)
 assert.equal(await check("2026-12-31T00:00:00Z"),null)
 assert.equal(await check(undefined),null)
 assert.equal((await check("2027-01-03T00:00:00Z")).id,a.id)
})
