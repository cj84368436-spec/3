import {Buffer} from "node:buffer";
import { check } from "./domain.mjs";
import { prompt, releaseModel, releaseQuality } from "./prompt.mjs";
import { IMAGE_TIMEOUT, MAX_OUTPUT } from "./core.mjs";
function decode(s) {
  check(typeof s==="string"&&s.length<=Math.ceil(MAX_OUTPUT*4/3)+8);
  return Uint8Array.from(atob(s),c=>c.charCodeAt(0));
}
export function compatibleImage(env){
  // Keep explicit model opt-in. Stale experiment settings must not silently change output.
  return env.IMAGE_MODEL === releaseModel &&
    (env.IMAGE_QUALITY === undefined || env.IMAGE_QUALITY === releaseQuality);
}
export function imageProvider(env, fetcher=fetch) {
  return async(image)=>{
    check(compatibleImage(env),503);
    // Stored-edit opt-out is explicitly documented for JSON edits.
    const photo=Buffer.from(await image.arrayBuffer()).toString("base64");
    const body=JSON.stringify({
      images:[{image_url:"data:image/jpeg;base64,"+photo}],
      model:releaseModel,prompt,n:1,quality:releaseQuality,
      size:"auto",output_format:"png",store:false
    });
    // No provider retry, including ambiguous timeout. Persisted watchdog refunds.
    const response=await fetcher("https://api.openai.com/v1/images/edits",{
      method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+env.OPENAI_API_KEY},
      body,signal:AbortSignal.timeout(IMAGE_TIMEOUT)
    });
    check(response.ok);
    const payload=await response.json();
    return {png:decode(payload.data?.[0]?.b64_json),usage:payload.usage};
  };
}
const b64url=(bytes)=>btoa(String.fromCharCode(...bytes)).replaceAll("+","-").replaceAll("/","_").replace(/=+$/,"");
const enc=new TextEncoder();
export function playProvider(env,fetcher=fetch) {
  if(!["play-test","production"].includes(env.PLAY_MODE)||!env.GOOGLE_SERVICE_ACCOUNT_JSON)return null;
  const sa=JSON.parse(env.GOOGLE_SERVICE_ACCOUNT_JSON);
  check(typeof sa.client_email==="string"&&typeof sa.private_key==="string");
  let access,expiry=0;
  async function token(){
    if(access&&expiry>Date.now()+60000)return access;
    const now=Math.floor(Date.now()/1000);
    const body=b64url(enc.encode(JSON.stringify({alg:"RS256",typ:"JWT"})))+"."+
      b64url(enc.encode(JSON.stringify({iss:sa.client_email,scope:"https://www.googleapis.com/auth/androidpublisher",
        aud:"https://oauth2.googleapis.com/token",iat:now,exp:now+3600})));
    const key=await crypto.subtle.importKey("pkcs8",
      Uint8Array.from(atob(sa.private_key.replace(/-----[^-]+-----|\s/g,"")),c=>c.charCodeAt(0)),
      {name:"RSASSA-PKCS1-v1_5",hash:"SHA-256"},false,["sign"]);
    const signature=await crypto.subtle.sign("RSASSA-PKCS1-v1_5",key,enc.encode(body));
    const r=await fetcher("https://oauth2.googleapis.com/token",{
      method:"POST",body:new URLSearchParams({grant_type:"urn:ietf:params:oauth:grant-type:jwt-bearer",
        assertion:body+"."+b64url(new Uint8Array(signature))}),signal:AbortSignal.timeout(12000)
    });
    check(r.ok);
    const data=await r.json();
    check(data.access_token&&Number.isFinite(data.expires_in));
    access=data.access_token;expiry=Date.now()+data.expires_in*1000;
    return access;
  }
  async function call(path,method="GET"){
    const r=await fetcher("https://androidpublisher.googleapis.com/androidpublisher/v3/applications/com.kkeujeok.diary/purchases/"+path,
      {method,headers:{Authorization:"Bearer "+await token()},signal:AbortSignal.timeout(12000)});
    check(r.ok);
    return r.status===204||method==="POST"?null:r.json();
  }
  return {test:env.PLAY_MODE==="play-test",
    get:t=>call("productsv2/tokens/"+encodeURIComponent(t)),
    consume:(sku,t)=>call("products/"+sku+"/tokens/"+encodeURIComponent(t)+":consume","POST"),
    voids:q=>call("voidedpurchases?"+q)};
}
