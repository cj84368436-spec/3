import {spawnSync} from 'node:child_process';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {checkPlayOrder,recoverPurchases} from './recovery.ts';
const id='kkeujeok.film.10', price='₩1,900', me={play_id:'test',balance:1,play:'play-test'};
const check=(orders=[],rows=[{id,displayPrice:price}],next=me)=>
 checkPlayOrder(id,price,me,async()=>orders,async()=>next,async()=>rows);
test('only the current Play account, balance and quoted item can continue',async()=>{
 assert.equal(await check(),'ready');
 for(const difference of [{balance:-1},{play_id:'new'},{play:null}])
  assert.equal(await check([],undefined,{...me,...difference}),'wallet');
 for(const rows of [[],null,[{id,displayPrice:'₩3,900'}],Array(2).fill({id,displayPrice:price})])
  assert.equal(await check([],rows),'price');
});
test('unresolved film orders stop a new checkout before price lookup',async()=>{
 for(const purchaseState of ['pending','purchased','unknown'])
  assert.equal(await check([{purchaseState,productId:'kkeujeok.film.25'}],[]),'restore');
 await assert.rejects(checkPlayOrder(id,price,me,async()=>{throw Error('offline')},async()=>me,async()=>[]));
});
test('recovery filters foreign SKUs, deduplicates a token and tracks pending orders',async()=>{
 const paid={productId:id,purchaseState:'purchased',purchaseToken:'test'};
 let calls=0;
 const result=await recoverPurchases(async()=>[paid,paid,{...paid,productId:'other',purchaseToken:'other'},
  {...paid,purchaseState:'pending'}],async()=>{calls++});
 assert.equal(calls,1);
 assert.deepEqual(result,{found:1,pending:true});
});
const sandbox='https://eifblvimushksrvfhhdi.supabase.co';
const live='https://aaaaaaaaaaaaaaaaaaaa.supabase.co';
const valid={EAS_BUILD_PLATFORM:'android',EXPO_PUBLIC_SUPABASE_KEY:'sb_publishable_exampleonly00000000',EXPO_PUBLIC_ENABLE_PLAY:'yes'};
for(const [name,env,ok] of [
 ['unknown build profile',{EAS_BUILD_PROFILE:'staging'},false],
 ['play test',{},true],['no URL',{EXPO_PUBLIC_SUPABASE_URL:''},false],
 ['production sandbox',{EAS_BUILD_PROFILE:'production',EXPO_PUBLIC_MODE:'production'},false],
 ['mixed profile',{EAS_BUILD_PROFILE:'production'},false],
 ['foreign test origin',{EXPO_PUBLIC_SUPABASE_URL:live},false],
 ['disabled store',{EXPO_PUBLIC_ENABLE_PLAY:'no'},false],
 ['incorrect key type',{EXPO_PUBLIC_SUPABASE_KEY:'invalid'},false],
 ['unexpected variable',{EXPO_PUBLIC_OTHER:'invalid'},false],
 ['missing project pin',{EAS_BUILD_PROFILE:'production',EXPO_PUBLIC_MODE:'production',EXPO_PUBLIC_SUPABASE_URL:live},false],
 ['wrong project pin',{DOODLET_PLAY_PROJECT_REF:'b'.repeat(20),EAS_BUILD_PROFILE:'production',EXPO_PUBLIC_MODE:'production',EXPO_PUBLIC_SUPABASE_URL:live},false],
 ['shared play release',{DOODLET_PLAY_PROJECT_REF:'eifblvimushksrvfhhdi',EAS_BUILD_PROFILE:'production',EXPO_PUBLIC_MODE:'production',EXPO_PUBLIC_DOODLET_SHARED:'live'},true],
 ['shared test conflict',{EXPO_PUBLIC_DOODLET_SHARED:'live'},false],
 ['shared live needs pin',{EAS_BUILD_PROFILE:'production',EXPO_PUBLIC_MODE:'production',EXPO_PUBLIC_DOODLET_SHARED:'live'},false],
 ['production shape',{DOODLET_PLAY_PROJECT_REF:'a'.repeat(20),EAS_BUILD_PROFILE:'production',EXPO_PUBLIC_MODE:'production',EXPO_PUBLIC_SUPABASE_URL:live},true]
])test(name,()=>{
 const result=spawnSync(process.execPath,['play-check.mjs'],{env:{...valid,EAS_BUILD_PROFILE:'playTest',EXPO_PUBLIC_MODE:'play-test',EXPO_PUBLIC_SUPABASE_URL:sandbox,...env}});
 assert.equal(result.status,ok?0:1);
});

import {authenticate} from './login.ts';
for (const [method,name,expected] of [
 ['request','signInWithOtp',{}],['verify','verifyOtp',{token:'123456',type:'email'}],

]) test('login method '+method,async()=>{
 let calls=0;
 const auth={[name]:async input=>{
   calls++;
   assert.deepEqual(input,{email:'test@example.invalid',...expected});
   return {data:{session:method==='request'?null:{}},error:null};
 }};
 await authenticate(auth,method,' test@example.invalid ',' 123456 ');
 assert.equal(calls,1);
});
test('missing session, rejected credentials and blank input cannot log in',async()=>{
 for(const result of [{error:null,data:{session:null}},{error:{message:'invalid'}}])
   await assert.rejects(authenticate({},'password','test@example.invalid','fixture',{signInWithPassword:async()=>result}),/Sign in failed/);
 await assert.rejects(authenticate({},'password','test@example.invalid','  '),/Incomplete/);
});
test('unapproved or expired password sessions never open the local diary',async()=>{
 let adopted=0, revoked=0
 const session={access_token:'test-only',refresh_token:'mock'}
 const now=Math.floor(Date.now()/1000)
 for(const until of [undefined,now-1,String(now+90),now+90]){
  const review={signInWithPassword:async input=>{
    assert.equal(input.password,' test ')
    return {data:{user:{app_metadata:{doodlet_review_until:until}},session}}
  },signOut:async options=>{assert.equal(options.scope,'local');revoked++}}
  const auth={setSession:async s=>{assert.deepEqual(s,session);adopted++;return {data:{session}}}}
  const action=authenticate(auth,'password','test@example.invalid',' test ',review)
  if(until===now+90)await action
  else await assert.rejects(action,/Sign in failed/)
 }
 assert.equal(adopted,1)
 assert.equal(revoked,3)
})
