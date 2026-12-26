declare const EdgeRuntime: {waitUntil(promise:Promise<unknown>):void};
import {session} from "../kkeujeok-toss/sessions.mjs";
import postgres from "npm:postgres@4.3.0";
import { createClient } from "npm:@supabase/supabase-js@2.120.1";
import { createHandler } from "./core.mjs";
import { imageProvider, playProvider, compatibleImage } from "./providers.mjs";
import { authenticatedUser, recentlyReauthenticated } from "./auth-session.mjs";

const env = Deno.env.toObject();
const secret = env.SUPABASE_SECRET_KEYS
  ? JSON.parse(env.SUPABASE_SECRET_KEYS).default
  : env.SUPABASE_SERVICE_ROLE_KEY;
const supabase = createClient(env.SUPABASE_URL, secret, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const db = postgres(env.SUPABASE_DB_URL, { prepare: false, max: 2, connect_timeout: 8, idle_timeout: 10 });
const quota = {unit:+env.MAX_WON_PER_CALL,day:+env.DAY_WON,month:+env.MONTH_WON,perUser:+env.USER_DAILY,userDay:+env.USER_DAY_WON,userMonth:+env.USER_MONTH_WON};
const generate = env.ENABLE_IMAGE_API === "approved" && env.TRANSFER_NOTICE_APPROVED === "v2" && env.OPENAI_API_KEY && compatibleImage(env) &&
  Object.values(quota).every(x=>Number.isSafeInteger(x)&&x>0)
  ? imageProvider(env) : null;
const play = playProvider(env);
const handler = createHandler({
  db, bucket: supabase.storage.from("kkeujeok-private"),
  monitorKey:env.MONITOR_READ_KEY??"",
  auth: (jwt:string)=>jwt.startsWith("ts1_")?
   (env.TOSS_ENV==="sandbox" && env.TOSS_TEST_ENABLED==="approved"?session(db,env.TOSS_HMAC_SECRET,jwt):null)
   :authenticatedUser(db,async (token:string)=>(await supabase.auth.getUser(token)).data.user,jwt),
  // getUser(jwt) has already authenticated this exact token. Require a live, recent session.
  recent: (jwt:string,uid:string)=>recentlyReauthenticated(db,jwt,uid),
  removeUser: async (uid:string)=>{
    const {error}=await supabase.auth.admin.deleteUser(uid);
    if(error && error.code!=="user_not_found")throw error;
  },
  config: async () => (await db`select claim_pepper from film.edge_config where singleton=true`)[0],
  tossTester: env.TOSS_ENV==="sandbox" && env.TOSS_TEST_ENABLED==="approved"
    && env.TOSS_IMAGE_TEST==="approved" ? env.TOSS_IMAGE_TEST_UID : "",
  quota,generate,play,
  defer: (promise: Promise<unknown>) => EdgeRuntime.waitUntil(promise),
});
Deno.serve(handler);
