import postgres from "npm:postgres@4.3.0";
import { client, partner } from "./mtls.ts";
import { sync } from "./ledger.mjs";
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
    !env.TOSS_SKU_10 ||
    !env.TOSS_SKU_25 ||
    skus.size !== 2
  )
    return new Response(null, { headers, status: 503 });
  if (
    req.method !== "POST" ||
    req.headers.get("content-type") !== "application/json" ||
    !/^\d{1,4}$/.test(req.headers.get("content-length") ?? "")
  )
    return new Response(null, { headers, status: 400 });
  try {
    http ??= client(env.TOSS_CERT, env.TOSS_KEY);
    const result = await sync(
      db,
      partner(http),
      env.TOSS_HMAC_SECRET,
      skus,
      await req.json(),
    );
    return Response.json(result, { headers });
  } catch {
    return new Response(null, { headers, status: 403 });
  }
});
