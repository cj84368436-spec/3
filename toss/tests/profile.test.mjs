import {validateProfile} from "./profile.mjs";
import test from "node:test";
import assert from "node:assert/strict";
const live={VITE_DOODLET_MODE:"release",VITE_DOODLET_ENDPOINT:"https://aaaaaaaaaaaaaaaaaaaa.supabase.co/functions/v1/kkeujeok-toss"};
test("default stays offline, release rejects test endpoints, flags and malformed URLs",()=>{
 assert.equal(validateProfile({}),false);
 assert.equal(validateProfile(live),true);
 assert.throws(()=>validateProfile({...live,VITE_TOSS_QR_LOGIN:"approved"}));
 for(const endpoint of ["",live.VITE_DOODLET_ENDPOINT+"?debug",live.VITE_DOODLET_ENDPOINT.replace("a".repeat(20),"eifblvimushksrvfhhdi")])
  assert.throws(()=>validateProfile({...live,VITE_DOODLET_ENDPOINT:endpoint}));
});
