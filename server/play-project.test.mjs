import test from 'node:test';
import assert from 'node:assert/strict';
import {playProjectAllowed} from '../supabase/functions/kkeujeok-api/play-project.mjs';
const ref = 'a'.repeat(20);
const sandbox = 'eifblvimushksrvfhhdi';
const url = id => 'https://' + id + '.supabase.co';
const live = {PLAY_MODE:'production', DOODLET_PLAY_PROJECT_REF:ref, SUPABASE_URL:url(ref)};
for (const [name, patch, expected] of [
  ['pinned Play production', {}, true],
  ['missing approval', {DOODLET_PLAY_PROJECT_REF:undefined}, false],
  ['different project', {SUPABASE_URL:url('b'.repeat(20))}, false],
  ['sandbox with live credentials', {SUPABASE_URL:url(sandbox), DOODLET_PLAY_PROJECT_REF:sandbox}, false],
  ['Toss production', {TOSS_ENV:'production'}, false],
  ['Toss configuration', {TOSS_PRODUCTION_REF:ref}, false],
  ['test credentials on live server', {PLAY_MODE:'play-test'}, false],
  ['shared sandbox', {PLAY_MODE:'play-test',SUPABASE_URL:url(sandbox),TOSS_ENV:'sandbox'}, true],
  ['off', {PLAY_MODE:undefined}, false]
]) test(name, () => assert.equal(playProjectAllowed({...live,...patch}),expected));
