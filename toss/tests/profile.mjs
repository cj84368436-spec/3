export const qrTarget="https://eifblvimushksrvfhhdi.supabase.co/functions/v1/kkeujeok-toss";
export function qrProfile(env) {
 const keys=Object.keys(env).filter(k=>k.startsWith("VITE_TOSS_")&&env[k]);
 if(!keys.length)return null;
 const {VITE_TOSS_TEST_ENDPOINT:url,VITE_TOSS_QR_LOGIN:login,VITE_TOSS_IAP_QR:iap,VITE_TOSS_IMAGE_TEST:ai}=env;
 if(keys.length!==4 || url!==qrTarget || login!=="approved" || env.VITE_DOODLET_MODE || env.VITE_DOODLET_ENDPOINT)
   throw Error("Incomplete or mixed QR profile");
 if(iap==="off" && ai==="off")return "login";
 if(iap==="approved" && ai==="off")return "iap";
 if(iap==="off" && ai==="sandbox")return "image";
 throw Error("Choose a single QR test");
}
export function validateProfile(env) {
 qrProfile(env);
 const shared=env.VITE_DOODLET_SHARED;
 const release=env.VITE_DOODLET_MODE==="release";
 const endpoint=env.VITE_DOODLET_ENDPOINT;
 const test=Object.keys(env).some(k=>k.startsWith("VITE_TOSS_")&&env[k]);
 if(shared && (!release||shared!=="live"||endpoint!==qrTarget)) throw Error("Unexpected shared profile");
 if(release){
  if(test||!/^https:\/\/[a-z]{20}\.supabase\.co\/functions\/v1\/kkeujeok-toss$/.test(endpoint||"")||
   (endpoint===qrTarget && shared!=="live"))throw Error("Explicit release endpoint required");
 } else if(env.VITE_DOODLET_MODE||endpoint)throw Error("Unexpected release environment");
 return release;
}
