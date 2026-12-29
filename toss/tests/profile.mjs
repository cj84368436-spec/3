export function validateProfile(env) {
 const release=env.VITE_DOODLET_MODE==="release";
 const endpoint=env.VITE_DOODLET_ENDPOINT;
 const test=Object.keys(env).some(k=>k.startsWith("VITE_TOSS_")&&env[k]);
 if(release){
  if(test||!/^https:\/\/[a-z]{20}\.supabase\.co\/functions\/v1\/kkeujeok-toss$/.test(endpoint||"")||
   endpoint.includes("eifblvimushksrvfhhdi"))throw Error("Separate production endpoint required");
 } else if(env.VITE_DOODLET_MODE||endpoint)throw Error("Unexpected release environment");
 return release;
}
