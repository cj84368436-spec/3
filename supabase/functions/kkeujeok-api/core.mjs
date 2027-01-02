import {purchases,applyRefund} from "../kkeujeok-toss/refunds.mjs";
import {monitor} from "./monitor.mjs";
import {requestDeletion,expireData,erasePending,retrySales} from "./lifecycle.mjs";
import { check, account, reserve, settle, verify, refund } from "./domain.mjs";
export const MAX_INPUT = 8 * 1024 * 1024;
export const MAX_OUTPUT = 12 * 1024 * 1024;
export const IMAGE_TIMEOUT = 95000;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const original = (j) => j.uid + "/" + j.id + ".jpg";
const result = (j) => j.uid + "/" + j.id + ".png";
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization,apikey,content-type,x-consent,x-doodlet-build",
  "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
  "Cache-Control": "no-store"
};
const json = (body, status = 200) => Response.json(body, { status, headers: cors });
async function unwrap(promise) {
  const { data, error } = await promise;
  if (error) throw Error("storage");
  return data;
}
// Read bounded input without allocating an arbitrary request body.
async function readBounded(req, limit) {
  const len = Number(req.headers.get("content-length") || 0);
  check(Number.isFinite(len) && len >= 0 && len <= limit, 413);
  check(req.body, 400);
  const r = req.body.getReader(), chunks = [];
  let size = 0;
  try {
    for (;;) {
      const {done,value} = await r.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) { await r.cancel(); check(false, 413); }
      chunks.push(value);
    }
  } finally { r.releaseLock(); }
  const bytes = new Uint8Array(size);
  let off = 0;
  for (const c of chunks) { bytes.set(c, off); off += c.length; }
  return bytes;
}
import {validJpeg} from "./jpeg.mjs";
export {validJpeg};
export function validPng(b) {
  if (!(b instanceof Uint8Array) || b.length<33 || b.length>MAX_OUTPUT) return false;
  if (![137,80,78,71,13,10,26,10].every((x,i)=>b[i]===x) ||
      String.fromCharCode(...b.subarray(12,16))!=="IHDR") return false;
  const v=new DataView(b.buffer,b.byteOffset,b.byteLength);
  const w=v.getUint32(16), h=v.getUint32(20);
  return w>0 && h>0 && w*h<=32000000;
}
export async function clean(db, bucket) {
  let failures=0;
  await db`select film.recover_stale_jobs()`;
  await expireData(db);
  const rows=await db`select * from film.jobs where
    (not original_removed and state in ('done','failed','ack','expired')) or
    (not result_removed and state in ('ack','failed','expired')) order by cleanup_attempt nulls first,changed limit 25`;
  for (const j of rows) {
    const both=j.state!=="done";
    await db`update film.jobs set cleanup_attempt=now() where id=${j.id}`;
    try{await unwrap(bucket.remove(both?[original(j),result(j)]:[original(j)]));
    await db`update film.jobs set original_removed=true,
      result_removed=case when ${both} then true else result_removed end
      where id=${j.id}`;}catch{failures++;console.error("storage cleanup deferred")}
  }
  // Storage metadata is read-only. Delete bytes through the Storage API, even
  // when the watchdog already marked the row clean or erasure removed it.
  const orphans=await db`select name from film.orphan_paths()`;
  if(orphans.length)try{await unwrap(bucket.remove(orphans.map(o=>o.name)))}catch{failures++}
  await db`update film.maintenance_health set storage_failures=${failures} where singleton`;
  return failures;
}
// Each job may start the billed provider call only once. A killed worker is never retried.
export async function runJob(db,bucket,j,generate) {
  const [claimed]=await db`update film.jobs set state='running',changed=now()
    where id=${j.id} and uid=${j.uid} and state='queued' returning id`;
  if (!claimed) return;
  let usage=null;
  try {
    const image=await unwrap(bucket.download(original(j)));
    const [active]=await db`select 1 from film.accounts where uid=${j.uid} and deletion_requested is null`;
    check(active,403);
    const generated=await generate(image);
    usage=generated.usage ?? null;
    check(validPng(generated.png));
    // A watchdog or deletion may have won while the provider was running.
    const [live]=await db`select 1 from film.jobs j join film.accounts a using(uid)
       where j.id=${j.id} and j.uid=${j.uid} and j.state='running' and a.deletion_requested is null`;
    check(live);
    await unwrap(bucket.upload(result(j),generated.png,{contentType:"image/png"}));
    if (!(await settle(db,j.id,true,usage))) {
      // Watchdog already refunded this job. Discard late output instead of recharging.
      await db`update film.jobs set result_removed=false where id=${j.id}`;
      await unwrap(bucket.remove([result(j)]));
      await db`update film.jobs set result_removed=true where id=${j.id}`;
      await settle(db,j.id,false,usage);
    }
  } catch {
    // If database is unavailable here, independent SQL watchdog restores once it recovers.
    await settle(db,j.id,false,usage).catch(()=>{});
    await db`update film.jobs set result_removed=false where id=${j.id} and state in ('expired','failed','ack')`.catch(()=>{});
  } finally {
    try {
      await unwrap(bucket.remove([original(j)]));
      await db`update film.jobs set original_removed=true where id=${j.id}
        and state in ('done','failed','ack','expired')`;
    } catch { /* periodic cleanup retries */ }
  }
}
export async function reconcile(db,play) {
  const [row]=await db`select synced from film.sync`;
  const end=Date.now()-60000;
  const start=Math.max(end-29*86400000, Number(row?.synced||0)-3600000);
  if(start>=end)return;
  let token;
  // Bound each maintenance invocation; a failed/incomplete page never advances cursor.
  for(let pageNo=0;pageNo<8;pageNo++) {
    const q=new URLSearchParams({startTime:String(start),endTime:String(end),type:"0"});
    if(token)q.set("token",token);
    const page=await play.voids(q);
    for(const v of (page.voidedPurchases||[]))await refund(db,v.purchaseToken);
    token=page.tokenPagination?.nextPageToken;
    if(!token) {
      await db`insert into film.sync values(true,${end}) on conflict(singleton)
        do update set synced=greatest(film.sync.synced,excluded.synced)`;
      return;
    }
  }
}
export function createHandler({db,auth,bucket,config,quota,generate,play,defer,recent,removeUser,monitorKey="",tossTester="",tossPublic=false,playImages=true}) {
  return async (req)=>{
    try {
      if(req.method==="OPTIONS")return new Response(null,{status:204,headers:cors});
      // Hosted gateway preserves /kkeujeok-api; local tests may use bare paths.
      const path=new URL(req.url).pathname.replace(/^\/(?:functions\/v1\/)?kkeujeok-api(?=\/|$)/,"") || "/";
      if(path==="/monitor"&&req.method==="GET")return await monitor(db,req,monitorKey,quota)
      if(path==="/maintenance"&&req.method==="POST"){
        const secret=req.headers.get("x-kkeujeok-maintenance");
        check(secret && /^[a-f0-9]{64}$/.test(secret),401);
        const tickets=await db`update film.edge_config set cron_secret='', cron_expires=null
          where singleton and cron_secret=${secret} and cron_expires>clock_timestamp()
          returning singleton`;
        check(tickets.length===1,401);
        await db`update film.maintenance_health set last_attempt=now() where singleton`;
        let failures=0;
        try {
          failures+=await clean(db,bucket);
          failures+=await erasePending(db,removeUser);
          if(play) {
            failures+=await retrySales(db,play);
            await reconcile(db,play);
          }
        } catch {
          failures++;
        }
        await db`update film.maintenance_health set
          last_success=case when ${failures}=0 then now() else last_success end,
          last_failures=${failures},
          consecutive_failures=case when ${failures}=0 then 0 else consecutive_failures+1 end
          where singleton`;
        return json({ok:failures===0},failures===0?200:503);
      }
      const jwt=req.headers.get("authorization")?.match(/^Bearer (.+)$/i)?.[1];
      check(jwt,401);
      const user=await auth(jwt);
      check(user,401);
      if(path==="/refunds"){
        check(user.toss,403)
        if(req.method==="GET")return json({orders:await purchases(db,user.id)})
        check(req.method==="POST"&&req.headers.get("content-type")?.split(";")[0]==="application/json",400)
        const body=JSON.parse(new TextDecoder().decode(await readBounded(req,512)))
        const receipt=await applyRefund(db,user.id,body)
        return json(receipt,receipt.status==="review"?202:200)
      }
      const conf=await config();
      const uid=user.id;
      const canGenerate=!!generate && (user.toss ? tossPublic || (!!tossTester && uid===tossTester) : playImages);
      if(path==="/account/delete"&&req.method==="POST"){
        const body=JSON.parse(new TextDecoder().decode(await readBounded(req,512)));
        check(body.confirm==="DELETE"&&body.uid===uid,400);
        check(!user.toss&&removeUser&&recent&&await recent(jwt,uid),403);
        await requestDeletion(db,uid);
        return json({status:"requested"},202);
      }
      const a=user.toss?{balance:user.balance}:await account(db,user,conf.claim_pepper);
      if(user.toss)check(!path.startsWith("/play"),403);
      if(path==="/me"&&req.method==="GET"){
        await db`update film.jobs set state='expired' where uid=${uid} and state='done' and changed<=now()-interval '7 days'`
        const [job]=await db`select id,state from film.jobs where uid=${uid} and state in ('upload','queued','running','done')`;
        return json({...a,job,ai:canGenerate,play:play&&!user.toss?(play.test?"play-test":"production"):null});
      }
      if(path==="/reports"&&req.method==="POST"){
        const {job,reason,detail="",thumbnail,sharePreview}=JSON.parse(new TextDecoder().decode(await readBounded(req,90000)));
        check(typeof detail==="string"&&detail.length<=200&&!/[\u0000-\u0008\u000b-\u001f\u007f]/.test(detail),400);
        let preview=null;
        if(thumbnail!==undefined){
          check(sharePreview===true&&typeof thumbnail==="string"&&thumbnail.length<=87384,400);
          try{preview=Uint8Array.from(atob(thumbnail),c=>c.charCodeAt(0))}catch{check(false,400)}
          check(preview.length<=65536&&validJpeg(preview,true),400);
        }
        check(uuid.test(job)&&["harm","sexual","privacy","hate","other"].includes(reason),400);
        const [r]=await db`insert into film.reports(uid,job,reason,detail,preview_jpeg)
          select uid,id,${reason},${detail.trim()||null},${preview} from film.jobs where id=${job} and uid=${uid} and state in ('done','ack','expired')
          and exists(select 1 from film.accounts where uid=${uid} and deletion_requested is null for share)
          on conflict(uid,job,reason) do update set reason=excluded.reason returning id`;
        check(r,404);
        return json({receipt:r.id},201);
      }
      if(path==="/play"&&req.method==="POST"){
        check(play,503);
        const body=JSON.parse(new TextDecoder().decode(await readBounded(req,4096)));
        return json({status:await verify(db,play,uid,body?.token)});
      }
      const m=path.match(/^\/jobs\/([^/]+)(\/ack)?$/);
      if(!m || !uuid.test(m[1]))return json({error:"not found"},404);
      const id=m[1].toLowerCase(), j={uid,id};
      if(m[2]&&req.method==="POST"){
        const rows=await db`update film.jobs set state='ack',changed=case when state='done' then now() else changed end where uid=${uid} and id=${id}
          and state in ('done','ack') returning id`;
        if(!rows.length){
          const [expired]=await db`select 1 from film.jobs where uid=${uid} and id=${id} and state='expired'`;
          check(expired,404);
        }
        return new Response(null,{status:204,headers:cors});
      }
      if(!m[2]&&req.method==="GET"){
        const [row]=await db`select uid,id,case when state='done' and changed<=now()-interval '7 days' then 'expired' else state end as state from film.jobs where uid=${uid} and id=${id}`;
        check(row,404);
        if(row.state!=="done")return json({state:row.state});
        const png=await unwrap(bucket.download(result(row)));
        return new Response(png,{headers:{...cors,"Content-Type":"image/png"}});
      }
      if(!m[2]&&req.method==="POST"){
        check(canGenerate,503);
        check(req.headers.get("x-consent")===(user.toss && tossPublic ? "transfer-v3" : "transfer-v2")&&req.headers.get("content-type")?.split(";")[0]==="image/jpeg",400);
        const bytes=await readBounded(req,MAX_INPUT);
        check(validJpeg(bytes),400);
        if(await reserve(db,uid,id,quota)){
          try {
            await unwrap(bucket.upload(original(j),bytes,{contentType:"image/jpeg"}));
            const rows=await db`update film.jobs set state='queued',changed=now() where id=${id} and state='upload' returning id`;
            if(rows.length)defer(runJob(db,bucket,j,generate));
            else {
              await db`update film.jobs set original_removed=false where id=${id}`;
              await unwrap(bucket.remove([original(j)]));
            }
          } catch(e) {
            await settle(db,id,false).catch(()=>{});
            throw e;
          }
        }
        return json({id},202);
      }
      return json({error:"not found"},404);
    } catch(e) {
      const code=[400,401,402,403,404,409,413,429,503].includes(e?.status)?e.status:
        e?.code==="23505"?409:e instanceof SyntaxError?400:500;
      return json({error:"request failed"},code);
    }
  };
}
