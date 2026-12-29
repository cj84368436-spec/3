import test from "node:test";
import assert from "node:assert/strict";
import {mode} from "../supabase/functions/kkeujeok-toss/mode.mjs";
const ref = "a".repeat(20);
const prod={TOSS_ENV:"production",TOSS_PRODUCTION_REF:ref,SUPABASE_URL:"https://"+ref+".supabase.co",
 TOSS_RELEASE:"approved",TOSS_POLICY_VERSION:"transfer-v3",TOSS_HMAC_SECRET:"x".repeat(32),
 TOSS_UNLINK_BASIC:"y".repeat(32),TOSS_TRUSTED_XFF_HOPS:"1",TOSS_WELCOME_MODE:"free"};
test("reject incomplete and mixed deployment modes",()=>{
 for(const k of Object.keys(prod))assert.equal(mode({...prod,[k]:undefined}).enabled,false,k);
 for(const k of ["TOSS_QR_LOGIN","TOSS_IMAGE_TEST_UID","TOSS_TEST_ENABLED","TOSS_IAP_TEST_UID"])
  assert.equal(mode({...prod,[k]:"approved"}).enabled,false);
 const id="eifblvimushksrvfhhdi";
 assert.equal(mode({...prod,TOSS_PRODUCTION_REF:id,SUPABASE_URL:"https://"+id+".supabase.co"}).enabled,false);
});
test("production login independent of new sales and image switches",()=>{
 assert.equal(mode(prod).enabled,true);
 assert.equal(mode(prod).publicImages,false);
 assert.equal(mode(prod).canBuy("a"),false);
 const live=mode({...prod,TOSS_PUBLIC_IMAGE:"approved",TRANSFER_NOTICE_APPROVED:"v3",TOSS_PUBLIC_IAP:"approved"});
 assert.equal(live.publicImages,true);
 assert.equal(live.canBuy("a")&&live.canBuy("b"),true);
 assert.equal(live.canBuy(""),false);
});
test("QR catalog remains restricted",()=>{
 const qr=mode({TOSS_ENV:"sandbox",TOSS_TEST_ENABLED:"approved",TOSS_HMAC_SECRET:prod.TOSS_HMAC_SECRET,
 TOSS_QR_LOGIN:"approved",TOSS_IAP_QR:"approved",TOSS_IAP_TEST_UID:"a"});
 assert.equal(qr.canBuy("a"),true);
 assert.equal(qr.canBuy("b"),false);
 assert.equal(qr.publicImages,false);
});
