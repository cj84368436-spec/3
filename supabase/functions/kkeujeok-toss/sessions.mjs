import { randomBytes, timingSafeEqual } from "node:crypto";
import { Buffer } from "node:buffer";
import { check } from "../kkeujeok-api/domain.mjs";
import { requestDeletion } from "../kkeujeok-api/lifecycle.mjs";
import { fingerprint, readJson } from "./security.mjs";

export function identity(secret, key) {
  check(Number.isSafeInteger(key) && key > 0, 401);
  const hash = fingerprint(secret, "user:" + key);
  return {
    hash,
    uid: hash
      .slice(0, 32)
      .replace(/(.{8})(.{4})(.{4})(.{4})(.{12})/, "$1-$2-$3-$4-$5"),
  };
}
export async function issue(t, secret, uid) {
  const token = "ts1_" + randomBytes(32).toString("hex");
  await t`insert into film.toss_sessions(digest,uid) values(${fingerprint(secret, "session:" + token)},${uid})`;
  return token;
}
export async function session(db, secret, token, recent = false, since = null) {
  if (!/^ts1_[a-f0-9]{64}$/.test(token ?? "") || !secret) return null;
  const [s] =
    await db`select s.uid as id,film.spendable(a.uid,a.balance) as balance from film.toss_sessions s join film.accounts a using(uid)
 where s.digest=${fingerprint(secret, "session:" + token)} and s.expires>clock_timestamp()
 and (not ${recent} or s.created>clock_timestamp()-interval '5 minutes')
 and a.deletion_requested is null and s.created>=a.toss_epoch
 and (${since}::timestamptz is null or (a.created>=${since}::timestamptz and s.created>=${since}::timestamptz))`;
  return s ? { ...s, toss: true } : null;
}
export function authorized(header, expected) {
  if (!expected || expected.length < 32 || !header) return false;
  const a = Buffer.from(header),
    b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}
export async function unlink(db, req, secret, basic) {
  check(
    req.method === "POST" &&
      basic?.length >= 32 &&
      authorized(
        req.headers.get("authorization"),
        "Basic " + Buffer.from(basic).toString("base64"),
      ),
    401,
  );
  const { userKey, referrer } = await readJson(req);
  check(
    ["UNLINK", "WITHDRAWAL_TERMS", "WITHDRAWAL_TOSS"].includes(referrer),
    400,
  );
  const { uid } = identity(secret, userKey);
  await requestDeletion(db, uid, true);
}

