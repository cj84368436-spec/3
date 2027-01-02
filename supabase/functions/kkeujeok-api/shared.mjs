// Only a server-side switch may promote the existing project. A client build
// label prevents mistakes, never grants a session or selects a payment mode.
export const sharedRef="eifblvimushksrvfhhdi";
export const sharedURL="https://"+sharedRef+".supabase.co";
export function sharedMode(env){
  const requested=!!(env.DOODLET_SHARED_MODE || env.DOODLET_LIVE_SINCE);
  const since=env.DOODLET_LIVE_SINCE;
  const epoch=Date.parse(since);
  const valid=requested && env.DOODLET_SHARED_MODE==="production" &&
    env.SUPABASE_URL===sharedURL && env.DOODLET_PLAY_PROJECT_REF===sharedRef &&
    env.TOSS_PRODUCTION_REF===sharedRef && env.TOSS_ENV==="production" &&
    (!env.PLAY_MODE || env.PLAY_MODE==="production") &&
    !Object.keys(env).some(k=>/^TOSS_(TEST_|QR_|IAP_QR|IAP_TEST|IMAGE_TEST)/.test(k)&&env[k]) &&
    Number.isFinite(epoch) && new Date(epoch).toISOString()===since && epoch<=Date.now() &&
    epoch>=Date.UTC(2027,0,2);
  return {requested,live:!!valid,since:valid?since:null};
}

export function imageAccess(env,runtime){
  const shared=sharedMode(env);
  return {
    play:shared.requested ? shared.live && env.PLAY_TRANSFER_NOTICE_APPROVED==="v2"
      : env.TOSS_ENV!=="production" && env.TRANSFER_NOTICE_APPROVED==="v2",
    toss:runtime.publicImages || (!shared.requested && runtime.enabled &&
      env.TOSS_ENV==="sandbox" && env.TOSS_IMAGE_TEST==="approved" &&
      env.TRANSFER_NOTICE_APPROVED==="v2" && !!env.TOSS_IMAGE_TEST_UID)
  };
}

// Return the allowed CORS origin or false. Native Android has no Origin.
// Only the configured HTTPS deletion site can issue browser requests for Play.
export function route(env,runtime,req){
  const shared=sharedMode(env);
  const origin=req.headers.get("origin");
  const build=req.headers.get("x-doodlet-build");
  const path=new URL(req.url).pathname;
  const preflight=req.method==="OPTIONS";
  const toss=/^Bearer ts1_/.test(req.headers.get("authorization")||"");
  if(!origin && /^(?:\/(?:functions\/v1\/)?kkeujeok-api)?\/(maintenance|monitor)$/.test(path))return "";
  if(shared.requested && !shared.live)return false;
  if(!shared.live && env.TOSS_ENV!=="production")
    return build==="shared-live" ? false : "*";
  if(toss || origin===runtime.origin)
    return runtime.production && origin===runtime.origin && (preflight || toss) && !build ? origin : false;
  if(!shared.live || (!preflight && build!=="shared-live"))return false;
  if(!origin)return "";
  if(!path.endsWith("/account/delete") || !/^https:\/\/[a-z0-9.-]+$/.test(origin) ||
     origin!==env.PLAY_DELETE_ORIGIN || origin.endsWith(".private-apps.tossmini.com"))return false;
  return origin;
}
