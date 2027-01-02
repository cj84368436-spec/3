import {validateProfile,qrProfile,qrTarget} from "./profile.mjs";
import test from "node:test";
import assert from "node:assert/strict";
const live={VITE_DOODLET_MODE:"release",VITE_DOODLET_ENDPOINT:"https://aaaaaaaaaaaaaaaaaaaa.supabase.co/functions/v1/kkeujeok-toss"};
const login={VITE_TOSS_TEST_ENDPOINT:qrTarget,VITE_TOSS_QR_LOGIN:"approved",VITE_TOSS_IAP_QR:"off",VITE_TOSS_IMAGE_TEST:"off"};
test("private QR capabilities are mutually exclusive",()=>{
 assert.equal(qrProfile(login),"login");
 assert.equal(qrProfile({...login,VITE_TOSS_IAP_QR:"approved"}),"iap");
 assert.equal(qrProfile({...login,VITE_TOSS_IMAGE_TEST:"sandbox"}),"image");
 for(const override of [{VITE_TOSS_QR_LOGIN:""},{VITE_TOSS_TEST_ENDPOINT:live.VITE_DOODLET_ENDPOINT},
  {VITE_TOSS_IAP_QR:"approved",VITE_TOSS_IMAGE_TEST:"sandbox"},{VITE_TOSS_IMAGE_TEST:"yes"},live])
   assert.throws(()=>validateProfile({...login,...override}));
});
test("default stays offline, release rejects test endpoints, flags and malformed URLs",()=>{
 assert.equal(validateProfile({}),false);
 assert.equal(validateProfile(live),true);
 assert.throws(()=>validateProfile({...live,VITE_TOSS_QR_LOGIN:"approved"}));
 for(const endpoint of ["",live.VITE_DOODLET_ENDPOINT+"?debug",live.VITE_DOODLET_ENDPOINT.replace("a".repeat(20),"eifblvimushksrvfhhdi")])
  assert.throws(()=>validateProfile({...live,VITE_DOODLET_ENDPOINT:endpoint}));
});
test("shared release requires both the exact endpoint and an explicit flag",()=>{
 const shared={...live,VITE_DOODLET_ENDPOINT:qrTarget,VITE_DOODLET_SHARED:"live"};
 assert.equal(validateProfile(shared),true);
 for(const invalid of [{...shared,VITE_TOSS_IMAGE_TEST:"sandbox"},{...login,VITE_DOODLET_SHARED:"live"},{...live,VITE_DOODLET_SHARED:"live"}])
  assert.throws(()=>validateProfile(invalid));
});
