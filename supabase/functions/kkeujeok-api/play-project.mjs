// A Play build and its Edge Function must independently pin the same project.
export function playProjectAllowed(env) {
  const test = 'https://eifblvimushksrvfhhdi.supabase.co';
  if (env.TOSS_ENV === 'production') return false;
  if (env.PLAY_MODE === 'play-test') return env.SUPABASE_URL === test;
  const ref = env.DOODLET_PLAY_PROJECT_REF;
  return env.PLAY_MODE === 'production' && !env.TOSS_ENV && !env.TOSS_PRODUCTION_REF &&
    typeof ref === 'string' && /^[a-z0-9]{20}$/.test(ref) &&
    env.SUPABASE_URL !== test && env.SUPABASE_URL === 'https://' + ref + '.supabase.co';
}
