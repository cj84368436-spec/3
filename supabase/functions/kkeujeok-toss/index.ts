import postgres from "npm:postgres@4.3.0";
import { client, partner } from "./mtls.ts";
import { sync } from "./ledger.mjs";
import { session, unlink } from "./sessions.mjs";
import { readLoginRequest, sourceKey } from "./security.mjs";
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
const qr = env.TOSS_QR_LOGIN === "approved";
const origin = "https://doodlet.private-apps.tossmini.com";
const headers = {
  "Access-Control-Allow-Origin": origin,
  "Access-Control-Allow-Headers": "content-type,authorization",
  "Access-Control-Allow-Methods": "POST",
  "Cache-Control": "no-store",
};
Deno.serve(async (req) => {
  const path = new URL(req.url).pathname.split("/").pop();
  const callback = path === "unlink";
  if (!callback && req.headers.get("origin") !== origin)
    return new Response(null, { status: 403 });
  if (req.method === "OPTIONS")
    return new Response(null, { headers, status: 204 });
  if (
    env.TOSS_ENV !== "sandbox" ||
    env.TOSS_TEST_ENABLED !== "approved" ||
    !env.TOSS_CERT ||
    !env.TOSS_KEY ||
    (env.TOSS_HMAC_SECRET?.length ?? 0) < 32 ||
    !["free", "disabled"].includes(env.TOSS_WELCOME_MODE ?? "disabled") ||
    !env.TOSS_SKU_10 ||
    !env.TOSS_SKU_25 ||
    skus.size !== 2
  )
    return new Response(null, { headers, status: 503 });
  if (req.method !== "POST")
    return new Response(null, { headers, status: 400 });
  try {
    if (callback) {
      await unlink(db, req, env.TOSS_HMAC_SECRET, env.TOSS_UNLINK_BASIC);
      return new Response(null, { status: 200 });
    }
    if (!["kkeujeok-toss", "delete", "order", "catalog"].includes(path ?? ""))
      return new Response(null, { status: 404 });

    const token = req.headers
      .get("authorization")
      ?.match(/^Bearer (ts1_[a-f0-9]{64})$/)?.[1];
    // Disable new purchases independently of recovery of already paid orders.
    if (path === "catalog") {
      if (!qr || !token || env.TOSS_IAP_QR !== "approved" || !env.TOSS_IAP_TEST_UID)
        return new Response(null, {status: 403, headers});
      const owner = await session(db, env.TOSS_HMAC_SECRET, token);
      if (!owner) return new Response(null, {status: 401, headers});
      if (owner.id !== env.TOSS_IAP_TEST_UID)
        return new Response(null, {status: 403, headers});
      return Response.json({products: [
        {n: 10, sku: env.TOSS_SKU_10}, {n: 25, sku: env.TOSS_SKU_25}
      ], balance: owner.balance}, {headers});
    }
    const proof = await readLoginRequest(req, qr);
    const action =
      path === "delete" ? "delete" : path === "order" ? "order" : "login";
    if (
      (action === "order") !== (proof.orderId !== undefined) ||
      (action !== "login" && !token)
    )
      return new Response(null, { status: 401, headers });
    const source = sourceKey(
      req,
      env.TOSS_HMAC_SECRET,
      Number(env.TOSS_TRUSTED_XFF_HOPS),
    );
    http ??= client(env.TOSS_CERT, env.TOSS_KEY);
    const result = await sync(
      db,
      partner(http),
      env.TOSS_HMAC_SECRET,
      skus,
      proof,
      {
        welcomeMode: env.TOSS_WELCOME_MODE ?? "disabled",
        source,
        qr,
        action,
        token: action === "login" ? undefined : token,
      },
    );
    return Response.json(result, { headers });
  } catch (error) {
    const status = (error as { status?: number })?.status;
    const code = [400, 401, 403, 408, 409, 413, 429, 503].includes(status ?? 0)
      ? status!
      : 503;
    return new Response(null, { headers, status: code });
  }
});

