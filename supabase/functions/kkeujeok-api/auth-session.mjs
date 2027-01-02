const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// Unverified decoding only extracts lookup keys. Never authorize from claims
// unless getUser has authenticated the exact same token.
export function tokenClaims(jwt){
  try{
    if(typeof jwt!=="string" || jwt.length>16384 || jwt.split(".").length!==3)return null;
    const payload=jwt.split(".")[1].replace(/-/g,"+").replace(/_/g,"/");
    const claims=JSON.parse(atob(payload.padEnd(Math.ceil(payload.length/4)*4,"=")));
    if(!uuid.test(claims.session_id??"") || !uuid.test(claims.sub??""))return null;
    return claims;
  }catch{return null;}
}
export async function authenticatedUser(db,getUser,jwt,since=null){
  const claims=tokenClaims(jwt);
  if(!claims)return null;
  const user=await getUser(jwt);
  if(!user || user.id!==claims.sub)return null;
  if(since && !(Date.parse(user.created_at)>=Date.parse(since)))return null;
  // Supabase Auth verifies the token above. User-editable metadata cannot grant access.
  const methods=Array.isArray(claims.amr)?claims.amr.map(x=>x?.method):[];
  if(!methods.includes("otp")){
    const expires=user.app_metadata?.doodlet_review_until;
    if(!methods.includes("password") || !Number.isSafeInteger(expires) ||
      expires<=Math.floor(Date.now()/1000))return null;
  }
  const [live]=await db`select 1 from auth.sessions where id=${claims.session_id} and user_id=${user.id}`;
  return live?user:null;
}
export async function recentlyReauthenticated(db,jwt,uid){
  // Caller must already have authenticated this exact token via authenticatedUser.
  const claims=tokenClaims(jwt);
  if(!claims || claims.sub!==uid || !Array.isArray(claims.amr) ||
      !claims.amr.some(v=>v?.method==="otp"))return false;
  const [ok]=await db`select 1 from auth.sessions where id=${claims.session_id} and user_id=${uid}
    and created_at>now()-interval '10 minutes'`;
  return !!ok;
}
