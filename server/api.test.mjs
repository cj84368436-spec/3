import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import PG from "embedded-postgres";
import postgres from "postgres";
import { readFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { randomUUID as uuid } from "node:crypto";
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
        productId: "kkeujeok.film.12",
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
  assert.equal((await init(a)).balance, 13);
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
test("30 credits before consume, recover after lost consume response", async () => {
  const a = u(),
    token = uuid(),
    play = fixture((await init(a)).play_id);
  play.p.productLineItem[0].productId = "kkeujeok.film.30";
  play.consume = async () => {
    throw Error("network");
  };
  await assert.rejects(verify(db, play, a.id, token));
  assert.equal((await init(a)).balance, 31);
  play.p.productLineItem[0].productOfferDetails.consumptionState =
    "CONSUMPTION_STATE_CONSUMED";
  await verify(db, play, a.id, token);
  assert.equal((await init(a)).balance, 31);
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
  const generate=imageProvider({IMAGE_MODEL:"mock",OPENAI_API_KEY:"test"},async()=>{calls++;throw new DOMException("timeout","TimeoutError");});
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
