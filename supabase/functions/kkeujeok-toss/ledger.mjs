import { check, packs } from "../kkeujeok-api/domain.mjs";
import { consumeLoginProof, fingerprint, limitVerifiedUser, loginLimits, welcomeEnabled } from "./security.mjs";

// Identity comes only from login-me, never from the WebView.
export async function sync(
  db,
  request,
  secret,
  skus,
  { authorizationCode, referrer, orderId },
  {limits=loginLimits,welcomeMode="free"}={},
) {
  check(
    secret?.length >= 32 &&
      referrer === "SANDBOX" &&
      typeof authorizationCode === "string" &&
      authorizationCode.length > 0 &&
      authorizationCode.length <= 2048,
    403,
  );
  const free = welcomeEnabled(welcomeMode);
  if(orderId!==undefined)check(typeof orderId==="string" && orderId.length>0 && orderId.length<=256,400);
  // Burn each code before exchanging it, even on ambiguous provider failure.
  // A legitimate retrial must obtain a new code. Origin is not authentication.
  await consumeLoginProof(db,secret,authorizationCode,limits);
  const { accessToken } = await request("user/oauth2/generate-token", {
    authorizationCode,
    referrer,
  });
  check(typeof accessToken === "string" && accessToken, 401);
  const { userKey } = await request("user/oauth2/login-me", undefined, {
    Authorization: "Bearer " + accessToken,
  });
  check(Number.isSafeInteger(userKey) && userKey > 0, 401);
  const digest = (value) => fingerprint(secret,value);
  const hash = digest("user:" + userKey);
  await limitVerifiedUser(db,hash,limits);
  const uid = hash
    .slice(0, 32)
    .replace(/(.{8})(.{4})(.{4})(.{4})(.{12})/, "$1-$2-$3-$4-$5");
  let order, amount, ref;
  if (orderId !== undefined) {
    check(
      typeof orderId === "string" &&
        orderId.length > 0 &&
        orderId.length <= 256,
      400,
    );
    order = await request(
      "order/get-order-status",
      { orderId },
      { "x-toss-user-key": String(userKey) },
    );
    check(order.orderId === orderId && order.purchaserMatched === true, 403);
    check(skus.size === 2 && skus.has(order.sku) && order.sku, 403);
    amount = packs.get(skus.get(order.sku));
    check(
      amount &&
        ["PAYMENT_COMPLETED", "PURCHASED", "REFUNDED"].includes(order.status),
    );
    ref = digest("order:" + orderId);
  }
  return db.begin(async (t) => {
    await t`insert into film.accounts(uid) values(${uid}) on conflict do nothing`;
    const [account] =
      await t`select uid from film.accounts where uid=${uid} and deletion_requested is null for update`;
    check(account, 403);
    async function post(event, reference, delta) {
      const rows =
        await t`insert into film.ledger(uid,event,ref,delta) values(${uid},${event},${reference},${delta}) on conflict do nothing returning id`;
      if (rows.length)
        await t`update film.accounts set balance=balance+${delta} where uid=${uid}`;
    }
    if(free){
      const claim =
        await t`insert into film.free_claims values(${hash},${uid}) on conflict do nothing returning uid`;
      if (claim.length) await post("welcome", uid, 1);
    }
    if (order) {
      await t`select pg_advisory_xact_lock(hashtextextended(${ref},0))`;
      const rows =
        await t`select uid,delta,event from film.ledger where ref=${ref} and event in ('toss-buy','toss-refund')`;
      check(
        rows.every((r) => r.uid === uid),
        403,
      );
      const sale = rows.find((r) => r.event === "toss-buy");
      // Both paid and refunded responses must agree with the immutable sold quantity.
      check(!sale || sale.delta===amount,403);
      if (order.status === "REFUNDED")
        await post("toss-refund", ref, -(sale?.delta ?? 0));
      else {
        check(
          !rows.some((r) => r.event === "toss-refund") &&
            (!sale || sale.delta === amount),
        );
        await post("toss-buy", ref, amount);
      }
    }
    const [result] =
      await t`select balance from film.accounts where uid=${uid}`;
    return {
      balance: result.balance,
      granted: !!order && order.status !== "REFUNDED",
    };
  });
}
