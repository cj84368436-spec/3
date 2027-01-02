import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
if(process.env.EAS_BUILD_PLATFORM==='ios'||process.env.EAS_BUILD_PROFILE==='internal')process.exit(0);
const app=JSON.parse(readFileSync('app.json')).expo;
const env=process.env;
assert.equal(app.android.package,'com.kkeujeok.diary');
assert.equal(app.name,'끄적끄적');
assert.equal(app.android.allowBackup,false);
const profile = env.EAS_BUILD_PROFILE;
if (profile) {
 assert.ok(['playTest','production'].includes(profile),'Unknown Play build profile');
 const build = JSON.parse(readFileSync('eas.json')).build[profile];
 assert.equal(build.android.buildType,'app-bundle');
 assert.equal(build.environment,profile==='production'?'production':'preview');
 assert.equal(build.env.EXPO_PUBLIC_MODE,env.EXPO_PUBLIC_MODE);
}
const mode=env.EXPO_PUBLIC_MODE;
if(env.EAS_BUILD_PROFILE==="production") assert.equal(mode,"production");
if(env.EAS_BUILD_PROFILE==="playTest") assert.equal(mode,"play-test");
assert.ok(['play-test','production'].includes(mode),'Select play-test or production');
const url=env.EXPO_PUBLIC_SUPABASE_URL || '';
assert.ok(/^https:\/\/[a-z0-9]{20}\.supabase\.co$/.test(url),'Missing or invalid Supabase origin');
const shared=env.EXPO_PUBLIC_DOODLET_SHARED;
assert.ok(!shared || (shared==='live' && mode==='production'),'Unexpected shared profile');
assert.equal(url==='https://eifblvimushksrvfhhdi.supabase.co',mode==='play-test'||shared==='live','Wrong project for build profile');
if(mode==='production'){
 const project=env.DOODLET_PLAY_PROJECT_REF || '';
 assert.ok(/^[a-z0-9]{20}$/.test(project) && url==='https://'+project+'.supabase.co','Verify approved Play project');
}
assert.ok(/^sb_publishable_[a-zA-Z0-9_-]{12,}$/.test(env.EXPO_PUBLIC_SUPABASE_KEY||''),'Use a publishable key');
for(const name of Object.keys(env)) if(name.startsWith('EXPO_PUBLIC_')) {
 assert.ok(['EXPO_PUBLIC_MODE','EXPO_PUBLIC_SUPABASE_URL','EXPO_PUBLIC_SUPABASE_KEY','EXPO_PUBLIC_ENABLE_PLAY','EXPO_PUBLIC_DOODLET_SHARED'].includes(name),'Unexpected public build variable');
}
assert.equal(env.EXPO_PUBLIC_ENABLE_PLAY,'yes','Play Billing disabled');
console.log('Android build environment validated. Signing and server verification are separate.');
