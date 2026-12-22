import postgres from "npm:postgres@4.3.0";
import { createClient } from "npm:@supabase/supabase-js@2.120.1";
import { createHandler } from "./core.mjs";
import { imageProvider, playProvider, compatibleImage } from "./providers.mjs";

const env = Deno.env.toObject();
const secret = env.SUPABASE_SECRET_KEYS
  ? JSON.parse(env.SUPABASE_SECRET_KEYS).default
  : env.SUPABASE_SERVICE_ROLE_KEY;
const supabase = createClient(env.SUPABASE_URL, secret, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const db = postgres(env.SUPABASE_DB_URL, { prepare: false, max: 2, connect_timeout: 8, idle_timeout: 10 });
const quota = {unit:+env.MAX_WON_PER_CALL,day:+env.DAY_WON,month:+env.MONTH_WON,perUser:+env.USER_DAILY};
const generate = env.ENABLE_IMAGE_API === "approved" && env.TRANSFER_NOTICE_APPROVED === "v2" && env.OPENAI_API_KEY && compatibleImage(env) &&
  Object.values(quota).every(x=>Number.isSafeInteger(x)&&x>0)
  ? imageProvider(env) : null;
const play = playProvider(env);
const handler = createHandler({
  db, bucket: supabase.storage.from("kkeujeok-private"),
  auth: async (jwt: string) => (await supabase.auth.getUser(jwt)).data.user,
  // getUser(jwt) has already authenticated this exact token. Require a live, recent session.
  recent: async (jwt:string,uid:string)=>{
    const claims=JSON.parse(atob(jwt.split(".")[1].replace(/-/g,"+").replace(/_/g,"/")));
    if(!claims.session_id || !claims.amr?.some((v:{method:string})=>v.method==="otp"))return false;
    const [ok]=await db`select 1 from auth.sessions where id=${claims.session_id} and user_id=${uid}
      and created_at>now()-interval '10 minutes'`;
    return !!ok;
  },
  removeUser: async (uid:string)=>{
    const {error}=await supabase.auth.admin.deleteUser(uid);
    if(error && error.code!=="user_not_found")throw error;
  },
  config: async () => (await db`select claim_pepper from film.edge_config where singleton=true`)[0],
  quota,generate,play,
  defer: (promise: Promise<unknown>) => EdgeRuntime.waitUntil(promise),
});
Deno.serve(handler);
