import {createHmac} from "node:crypto";
import {check} from "../kkeujeok-api/domain.mjs";

const MAX_BODY = 4096;
export const loginLimits = Object.freeze({minute:30,hour:300,userMinute:10});
export function fingerprint(secret, value) {
  check(typeof secret==="string" && secret.length>=32,503);
  return createHmac("sha256",secret).update("toss-sandbox:"+value).digest("hex");
}
// Do not trust content-length alone; bound streaming bodies and slow clients.
export async function readLoginRequest(req) {
  check(req.headers.get("content-type")?.split(";")[0].trim().toLowerCase()==="application/json",400);
  const len=req.headers.get("content-length");
  check(len===null || (/^\d{1,4}$/.test(len)&&Number(len)<=MAX_BODY),413);
  check(req.body,400);
  const reader=req.body.getReader();
  const chunks=[];let size=0,timer;
  const deadline=new Promise((_,reject)=>{
    timer=setTimeout(()=>reject(Object.assign(Error("request timeout"),{status:408})),5000);
  });
  try {
    for(;;) {
      const {done,value}=await Promise.race([reader.read(),deadline]);
      if(done)break;
      size+=value.byteLength;
      check(size<=MAX_BODY,413);
      chunks.push(value);
    }
    const bytes=new Uint8Array(size);
    let pos=0;for(const chunk of chunks){bytes.set(chunk,pos);pos+=chunk.length;}
    let body;
    try {body=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes));}
    catch {check(false,400);}
    check(body && typeof body==="object" && !Array.isArray(body),400);
    check(Object.keys(body).every(k=>["authorizationCode","referrer","orderId"].includes(k)),400);
    check(body.referrer==="SANDBOX" && typeof body.authorizationCode==="string" &&
      body.authorizationCode.length>0 && body.authorizationCode.length<=2048,403);
    check(body.orderId===undefined || (typeof body.orderId==="string" &&
      body.orderId.length>0 && body.orderId.length<=256),400);
    return body;
  } finally {
    clearTimeout(timer);
    // Initiate cancellation without allowing a hostile stream to block termination.
    void reader.cancel().catch(()=>{});
    reader.releaseLock();
  }
}
async function take(db,scope,seconds,max){
  check(Number.isSafeInteger(max)&&max>0,503);
  // Database time and atomic conditional UPSERT: all Edge workers share the cap.
  const rows=await db`insert into film.toss_rate(scope,bucket,hits,expires_at)
    select ${scope},floor(extract(epoch from now())/${seconds})::bigint,1,now()+interval '2 hours'
    on conflict(scope,bucket) do update set hits=film.toss_rate.hits+1
      where film.toss_rate.hits<${max} returning hits`;
  check(rows.length===1,429);
}
export async function consumeLoginProof(db,secret,code,limits=loginLimits){
  const digest=fingerprint(secret,"proof:"+code);
  await db.begin(async t=>{
    // Only count accepted attempts; exhausted caps fail closed before provider calls.
    await take(t,"global:minute",60,limits.minute);
    await take(t,"global:hour",3600,limits.hour);
    const rows=await t`insert into film.toss_login_proofs(digest) values(${digest})
      on conflict do nothing returning digest`;
    check(rows.length===1,409);
  });
}
export async function limitVerifiedUser(db,hash,limits=loginLimits){
  await take(db,"user:"+hash,60,limits.userMinute);
}
export function welcomeEnabled(mode){
  // "rewarded" is intentionally unsupported until independently verified
  // provider reward evidence is available. A client SDK event is not proof.
  check(mode==="free" || mode==="disabled",503);
  return mode==="free";
}
