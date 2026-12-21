import postgres from "npm:postgres@4.3.0";
import { createClient } from "npm:@supabase/supabase-js@2.120.1";
import { createHandler } from "./core.mjs";
import { imageProvider, playProvider } from "./providers.mjs";

const env = Deno.env.toObject();
const secret = env.SUPABASE_SECRET_KEYS
  ? JSON.parse(env.SUPABASE_SECRET_KEYS).default
  : env.SUPABASE_SERVICE_ROLE_KEY;
const supabase = createClient(env.SUPABASE_URL, secret, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const db = postgres(env.SUPABASE_DB_URL, { prepare: false, max: 2, connect_timeout: 8, idle_timeout: 10 });
const quota = {unit:+env.MAX_WON_PER_CALL,day:+env.DAY_WON,month:+env.MONTH_WON,perUser:+env.USER_DAILY};
const generate = env.ENABLE_IMAGE_API === "approved" && env.OPENAI_API_KEY && env.IMAGE_MODEL &&
  Object.values(quota).every(x=>Number.isSafeInteger(x)&&x>0)
  ? imageProvider(env) : null;
const play = playProvider(env);
const handler = createHandler({
  db, bucket: supabase.storage.from("kkeujeok-private"),
  auth: async (jwt: string) => (await supabase.auth.getUser(jwt)).data.user,
  config: async () => (await db`select claim_pepper,cron_secret from film.edge_config where singleton=true`)[0],
  quota,generate,play,
  defer: (promise: Promise<unknown>) => EdgeRuntime.waitUntil(promise),
});
Deno.serve(handler);
