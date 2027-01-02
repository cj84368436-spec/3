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

import {sharedMode,sharedURL,sharedRef,route,imageAccess} from "../supabase/functions/kkeujeok-api/shared.mjs";
import {playProjectAllowed} from "../supabase/functions/kkeujeok-api/play-project.mjs";
const dual={...prod,SUPABASE_URL:sharedURL,DOODLET_SHARED_MODE:"production",
 DOODLET_LIVE_SINCE:"2027-01-02T00:00:00.000Z",TOSS_PRODUCTION_REF:sharedRef,
 DOODLET_PLAY_PROJECT_REF:sharedRef,PLAY_MODE:"production",PLAY_DELETE_ORIGIN:"https://delete.example.org"};
test("one pinned project supports both channels only after explicit cutover",()=>{
 assert.ok(sharedMode(dual).live && playProjectAllowed(dual) && mode(dual).enabled);
 for(const patch of [{TOSS_ENV:"sandbox"},{PLAY_MODE:"play-test"},{TOSS_QR_LOGIN:"approved"},{TOSS_TEST_ENABLED:"approved"},
 {DOODLET_LIVE_SINCE:"invalid"},{DOODLET_LIVE_SINCE:"2099-01-01T00:00:00.000Z"},{DOODLET_SHARED_MODE:""},
 {DOODLET_PLAY_PROJECT_REF:ref},{TOSS_PRODUCTION_REF:ref},{SUPABASE_URL:prod.SUPABASE_URL}]){
   const env={...dual,...patch}
   assert.equal(sharedMode(env).live,false)
   assert.equal(mode(env).enabled,false)
   assert.equal(playProjectAllowed(env),false)
 }
})
test("Play and Toss approve billing and image transfer independently",()=>{
 const policy=env=>imageAccess(env,mode(env))
 assert.deepEqual(policy(dual),{play:false,toss:false})
 assert.deepEqual(policy({...dual,PLAY_TRANSFER_NOTICE_APPROVED:"v2"}),{play:true,toss:false})
 const toss={...dual,TOSS_PUBLIC_IMAGE:"approved",TRANSFER_NOTICE_APPROVED:"v3",TOSS_PUBLIC_IAP:"approved",PLAY_MODE:""}
 assert.deepEqual(policy(toss),{play:false,toss:true})
 assert.deepEqual(policy({...toss,PLAY_TRANSFER_NOTICE_APPROVED:"v2"}),{play:true,toss:true})
 assert.equal(playProjectAllowed(toss),false)
 assert.ok(mode(toss).canBuy("user"))
 assert.equal(mode(dual).canBuy("user"),false)
})
test("native traffic, public Toss and web deletion use distinct channels",()=>{
 const gate=(headers,path="/me",method="GET",env=dual)=>route(env,mode(env),new Request(sharedURL+"/functions/v1/kkeujeok-api"+path,{headers,method}))
 const origin=mode(dual).origin,play={"x-doodlet-build":"shared-live",authorization:"Bearer google"}
 const toss={origin,authorization:"Bearer ts1_test"}
 assert.equal(gate(play),"")
 assert.equal(gate(toss),origin)
 assert.equal(gate({...play,origin}),false)
 assert.equal(gate({authorization:toss.authorization}),false)
 assert.equal(gate({authorization:play.authorization}),false)
 assert.equal(gate({...toss,origin:"https://doodlet.private-apps.tossmini.com"}),false)
 assert.equal(gate({...play,origin:dual.PLAY_DELETE_ORIGIN}),false)
 assert.equal(gate({...play,origin:dual.PLAY_DELETE_ORIGIN},"/account/delete","POST"),dual.PLAY_DELETE_ORIGIN)
 assert.equal(gate({origin:dual.PLAY_DELETE_ORIGIN},"/account/delete","OPTIONS"),dual.PLAY_DELETE_ORIGIN)
 assert.equal(gate(play,"/me","GET",{}),false)
 assert.equal(gate({},"/maintenance","POST"),"")
})
