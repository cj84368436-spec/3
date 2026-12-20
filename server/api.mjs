import express from "express";
import postgres from "postgres";
import sharp from "sharp";
import { createClient } from "@supabase/supabase-js";
import { GoogleAuth } from "google-auth-library";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { check, account, reserve, settle, verify, refund } from "./domain.mjs";
const env = process.env;
const prompt = readFileSync(
  new URL("../docs/IMAGE_PROMPT.md", import.meta.url),
  "utf8",
)
  .split("## 2.")[0]
  .split("v1.0)")[1]
  .trim();
const input = (j) => j.uid + "/" + j.id + ".jpg",
  output = (j) => j.uid + "/" + j.id + ".png";
const limits = {
  unit: +env.MAX_WON_PER_CALL,
  day: +env.DAY_WON,
  month: +env.MONTH_WON,
  perUser: +env.USER_DAILY,
};
const safe = (buffer) =>
  sharp(buffer, { limitInputPixels: 32000000, failOn: "error" });
async function unwrap(query) {
  const { data, error } = await query;
  if (error) throw Error("storage");
  return data;
}
export function api({ db, auth, bucket, pepper, play, ai, quota = limits }) {
  const app = express();
  app.disable("x-powered-by");
  app.use(async (req, res, next) => {
    res.set("Cache-Control", "no-store");
    const jwt = req.headers.authorization?.match(/^Bearer (.+)$/)?.[1];
    check(jwt, 401);
    const user = await auth(jwt);
    check(user, 401);
    req.uid = user.id;
    req.account = await account(db, user, pepper);
    next();
  });
  app.get("/me", async (req, res) => {
    const [job] =
      await db`select id,state from film.jobs where uid=${req.uid} and state in ('upload','queued','running','done')`;
    res.json({
      ...req.account,
      job,
      ai: !!ai,
      play: play ? (play.test ? "play-test" : "production") : null,
    });
  });
  app.post("/play", express.json({ limit: "4kb" }), async (req, res) => {
    check(play, 503);
    res.json({ status: await verify(db, play, req.uid, req.body?.token) });
  });
  app.post(
    "/jobs/:id",
    express.raw({ type: "image/jpeg", limit: "8mb" }),
    async (req, res) => {
      const { uid } = req,
        id = req.params.id,
        j = { uid, id };
      check(ai, 503);
      check(
        req.headers["x-consent"] === "v1" &&
          /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(id) &&
          req.body?.[0] === 255 &&
          req.body[1] === 216,
        400,
      );
      if (await reserve(db, uid, id, quota)) {
        try {
          const buf = await safe(req.body)
            .rotate()
            .resize(1536, 1536, { fit: "inside", withoutEnlargement: true })
            .jpeg({ quality: 90 })
            .toBuffer()
            .catch(() => check(false, 400));
          await unwrap(
            bucket.upload(input(j), buf, { contentType: "image/jpeg" }),
          );
          await db`update film.jobs set state='queued',changed=now() where id=${id} and state='upload'`;
        } catch (e) {
          await settle(db, id, false);
          throw e;
        }
      }
      res.status(202).json({ id });
    },
  );
  app.get("/jobs/:id", async (req, res) => {
    const [j] =
      await db`select uid,id,state from film.jobs where uid=${req.uid} and id=${req.params.id}`;
    check(j, 404);
    if (j.state !== "done") return res.json({ state: j.state });
    const file = await unwrap(bucket.download(output(j)));
    res.type("png").send(Buffer.from(await file.arrayBuffer()));
  });
  app.post("/jobs/:id/ack", async (req, res) => {
    const rows =
      await db`update film.jobs set state='ack' where uid=${req.uid} and id=${req.params.id} and state in ('done','ack') returning id`;
    check(rows.length, 404);
    res.sendStatus(204);
  });
  app.use((err, req, res, next) =>
    res.sendStatus(
      [400, 401, 402, 403, 404, 409, 413, 429, 503].includes(err.status)
        ? err.status
        : err.code === "23505"
          ? 409
          : 500,
    ),
  );
  return app;
}
export async function work(db, bucket, generate) {
  const [j] =
    await db`update film.jobs set state='running',changed=now() where id=(select id from film.jobs where state='queued' order by created for update skip locked limit 1) returning *`;
  if (!j) return;
  let usage;
  try {
    const image = await unwrap(bucket.download(input(j)));
    const result = await generate(image);
    usage = result.usage;
    const buf = Buffer.from(result.data[0].b64_json, "base64");
    check(
      buf.length &&
        buf.length <= 12582912 &&
        (await safe(buf).metadata()).format === "png",
    );
    await safe(buf).stats();
    await unwrap(bucket.upload(output(j), buf, { contentType: "image/png" }));
  } catch {
    await settle(db, j.id, false, usage);
    return;
  }
  await settle(db, j.id, true, usage);
}
export async function clean(db, bucket) {
  for (const j of await db`select id from film.jobs where (state in ('upload','running') and changed<now()-interval '10 minutes') or (state='queued' and created<now()-interval '1 hour')`)
    await settle(db, j.id, false);
  for (const j of await db`select * from film.jobs where (not original_removed and state in ('done','failed','ack')) or (not result_removed and state in ('ack','failed')) limit 100`) {
    const both = j.state !== "done";
    await unwrap(bucket.remove(both ? [input(j), output(j)] : [input(j)]));
    await db`update film.jobs set original_removed=true,result_removed=${both} where id=${j.id}`;
  }
}
async function generate(image) {
  const form = new FormData();
  form.append("image", image, "photo.jpg");
  for (const [k, v] of Object.entries({
    model: env.IMAGE_MODEL,
    store: "false",
    prompt,
    n: "1",
    quality: env.IMAGE_QUALITY || "low",
    size: "auto",
    output_format: "png",
  }))
    form.append(k, v);
  check(prompt.length > 100 && env.IMAGE_MODEL);
  const r = await fetch("https://api.openai.com/v1/images/edits", {
    method: "POST",
    headers: { Authorization: "Bearer " + env.OPENAI_API_KEY },
    body: form,
    signal: AbortSignal.timeout(240000),
  });
  check(r.ok);
  return r.json();
}
function publisher() {
  const google = new GoogleAuth({
    scopes: ["https://www.googleapis.com/auth/androidpublisher"],
  });
  const call = async (path, method = "GET") =>
    (
      await google.request({
        url:
          "https://androidpublisher.googleapis.com/androidpublisher/v3/applications/com.kkeujeok.diary/purchases/" +
          path,
        method,
        timeout: 15000,
        retry: false,
      })
    ).data;
  return {
    test: env.PLAY_MODE === "play-test",
    get: (t) => call("productsv2/tokens/" + encodeURIComponent(t)),
    consume: (sku, t) =>
      call(
        "products/" + sku + "/tokens/" + encodeURIComponent(t) + ":consume",
        "POST",
      ),
    voids: (q) => call("voidedpurchases?" + q),
  };
}
export async function reconcile(db, play) {
  const [row] = await db`select synced from film.sync`;
  const end = Date.now() - 60000;
  const start = Math.max(
    end - 29 * 86400000,
    Number(row?.synced || 0) - 3600000,
  );
  let token;
  do {
    const q = new URLSearchParams({
      startTime: String(start),
      endTime: String(end),
      type: "0",
    });
    if (token) q.set("token", token);
    const page = await play.voids(q);
    for (const v of page.voidedPurchases || [])
      await refund(db, v.purchaseToken);
    token = page.tokenPagination?.nextPageToken;
  } while (token);
  await db`insert into film.sync values(true,${end}) on conflict(singleton) do update set synced=greatest(film.sync.synced,excluded.synced)`;
}
function loop(task, ms) {
  async function tick() {
    try {
      await task();
    } catch {
      console.error("worker failed", task.name);
    } finally {
      setTimeout(tick, ms);
    }
  }
  tick();
}
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const {
    DATABASE_URL,
    SUPABASE_URL,
    SUPABASE_SECRET_KEY,
    CLAIM_PEPPER: pepper,
  } = env;
  check(DATABASE_URL && pepper?.length >= 32);
  const db = postgres(DATABASE_URL, {
    ssl: "verify-full",
    prepare: false,
    max: 5,
  });
  const supa = createClient(SUPABASE_URL, SUPABASE_SECRET_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const bucket = supa.storage.from("kkeujeok-private");
  const auth = async (jwt) => (await supa.auth.getUser(jwt)).data.user;
  const ai =
    env.ENABLE_IMAGE_API === "approved" &&
    env.OPENAI_API_KEY &&
    env.IMAGE_MODEL &&
    Object.values(limits).every((x) => Number.isSafeInteger(x) && x > 0);
  const play = ["production", "play-test"].includes(env.PLAY_MODE)
    ? publisher()
    : null;
  loop(() => clean(db, bucket), 30000);
  if (ai) loop(() => work(db, bucket, generate), 2000);
  if (play) {
    loop(() => reconcile(db, play), 300000);
    loop(async () => {
      for (const s of await db`select uid,token from film.sales where not refunded and not consumed limit 50`)
        await verify(db, play, s.uid, s.token).catch(() =>
          console.error("consume retry"),
        );
    }, 60000);
  }
  api({ db, auth, bucket, pepper, play, ai }).listen(Number(env.PORT || 3100));
}
