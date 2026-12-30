import {spawnSync} from 'node:child_process';
import {test} from 'node:test';
import assert from 'node:assert/strict';
const sandbox='https://eifblvimushksrvfhhdi.supabase.co';
const live='https://aaaaaaaaaaaaaaaaaaaa.supabase.co';
const valid={EAS_BUILD_PLATFORM:'android',EXPO_PUBLIC_SUPABASE_KEY:'sb_publishable_exampleonly00000000',EXPO_PUBLIC_ENABLE_PLAY:'yes'};
for(const [name,env,ok] of [
 ['play test',{},true],['no URL',{EXPO_PUBLIC_SUPABASE_URL:''},false],
 ['production sandbox',{EAS_BUILD_PROFILE:'production',EXPO_PUBLIC_MODE:'production'},false],
 ['mixed profile',{EAS_BUILD_PROFILE:'production'},false],
 ['foreign test origin',{EXPO_PUBLIC_SUPABASE_URL:live},false],
 ['disabled store',{EXPO_PUBLIC_ENABLE_PLAY:'no'},false],
 ['incorrect key type',{EXPO_PUBLIC_SUPABASE_KEY:'invalid'},false],
 ['unexpected variable',{EXPO_PUBLIC_OTHER:'invalid'},false],
 ['missing project pin',{EAS_BUILD_PROFILE:'production',EXPO_PUBLIC_MODE:'production',EXPO_PUBLIC_SUPABASE_URL:live},false],
 ['wrong project pin',{DOODLET_PLAY_PROJECT_REF:'b'.repeat(20),EAS_BUILD_PROFILE:'production',EXPO_PUBLIC_MODE:'production',EXPO_PUBLIC_SUPABASE_URL:live},false],
 ['production shape',{DOODLET_PLAY_PROJECT_REF:'a'.repeat(20),EAS_BUILD_PROFILE:'production',EXPO_PUBLIC_MODE:'production',EXPO_PUBLIC_SUPABASE_URL:live},true]
])test(name,()=>{
 const result=spawnSync(process.execPath,['play-check.mjs'],{env:{...valid,EAS_BUILD_PROFILE:'playTest',EXPO_PUBLIC_MODE:'play-test',EXPO_PUBLIC_SUPABASE_URL:sandbox,...env}});
 assert.equal(result.status,ok?0:1);
});
