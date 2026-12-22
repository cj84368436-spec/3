import postgres from "npm:postgres@4.3.0";
import { client, partner } from "./mtls.ts";
import { sync } from "./ledger.mjs";
import {readLoginRequest} from "./security.mjs";
const env = Deno.env.toObject();
const db = postgres(env.SUPABASE_DB_URL, {
  prepare: false,
  max: 2,
  idle_timeout: 10,
  connect_timeout: 8,
});
const skus = new Map([
  [env.TOSS_SKU_10, "kkeujeok.film.10"],
  [env.TOSS_SKU_25, "kkeujeok.film.25"],
]);
let http: Deno.HttpClient | undefined;
const origin = "https://kkeujeok.private-apps.tossmini.com";
const headers = {
  "Access-Control-Allow-Origin": origin,
  "Access-Control-Allow-Headers": "content-type",
  "Access-Control-Allow-Methods": "POST",
  "Cache-Control": "no-store",
};
Deno.serve(async (req) => {
  if (req.headers.get("origin") !== origin)
    return new Response(null, { status: 403 });
  if (req.method === "OPTIONS")
    return new Response(null, { headers, status: 204 });
  if (
    env.TOSS_ENV !== "sandbox" ||
    env.TOSS_TEST_ENABLED !== "approved" ||
    !env.TOSS_CERT || !env.TOSS_KEY || (env.TOSS_HMAC_SECRET?.length??0)<32 ||
    !["free","disabled"].includes(env.TOSS_WELCOME_MODE??"free") ||
    !env.TOSS_SKU_10 ||
    !env.TOSS_SKU_25 ||
    skus.size !== 2
  )
    return new Response(null, { headers, status: 503 });
  if (
    req.method !== "POST"
  )
    return new Response(null, { headers, status: 400 });
  try {
    const proof=await readLoginRequest(req);
    http ??= client(env.TOSS_CERT, env.TOSS_KEY);
    const result = await sync(
      db,
      partner(http),
      env.TOSS_HMAC_SECRET,
      skus,
      proof,
      {welcomeMode:env.TOSS_WELCOME_MODE??"free"},
    );
    return Response.json(result, { headers });
  } catch (error) {
    const status=(error as {status?:number})?.status;
    const code=[400,401,403,408,409,413,429,503].includes(status??0)?status!:503;
    return new Response(null, { headers, status: code });
  }
});
