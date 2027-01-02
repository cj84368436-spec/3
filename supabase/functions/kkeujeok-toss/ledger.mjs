import {retired} from "../kkeujeok-api/retention.mjs";
import { requestDeletion } from "../kkeujeok-api/lifecycle.mjs";
import { identity, issue, session } from "./sessions.mjs";
import { check, packs } from "../kkeujeok-api/domain.mjs";
import {
  consumeLoginProof,
  fingerprint,
  limitVerifiedUser,
  loginLimits,
  welcomeEnabled,
} from "./security.mjs";

// Identity comes only from login-me, never from the WebView.
export async function sync(
  db,
  request,
  secret,
  skus,
  { authorizationCode, referrer, orderId },
  {
    limits = loginLimits,
    welcomeMode = "free",
    source = "",
    token = "",
    action = "login",
    qr = false,
    since = null,
  } = {},
) {
  check(
    secret?.length >= 32 &&
      referrer === (qr ? "DEFAULT" : "SANDBOX") &&
      typeof authorizationCode === "string" &&
      authorizationCode.length > 0 &&
      authorizationCode.length <= 2048,
    403,
  );
  const free = welcomeEnabled(welcomeMode);
  if (orderId !== undefined)
    check(
      typeof orderId === "string" &&
        orderId.length > 0 &&
        orderId.length <= 256,
      400,
    );
  // Burn each code before exchanging it, even on ambiguous provider failure.
  // A legitimate retrial must obtain a new code. Origin is not authentication.
  if (token) check(await session(db, secret, token,false,since), 401);
  const [{ started }] = await db`select clock_timestamp()::text as started`;
  await consumeLoginProof(
    db,
    secret,
    authorizationCode,
    limits,
    source,
    !!token,
  );
  const { accessToken } = await request("user/oauth2/generate-token", {
    authorizationCode,
    referrer,
  });
  check(typeof accessToken === "string" && accessToken, 401);
  const { userKey } = await request("user/oauth2/login-me", undefined, {
    Authorization: "Bearer " + accessToken,
  });
  check(Number.isSafeInteger(userKey) && userKey > 0, 401);
  const digest = (value) => fingerprint(secret, value);
  const { hash, uid } = identity(secret, userKey);
  await limitVerifiedUser(db, hash, limits);
  if (token) check((await session(db, secret, token,false,since))?.id === uid, 403);
  if (action === "delete") {
    check(token && !orderId, 403);
    await request(
      "user/oauth2/access/remove-by-access-token",
      {},
      { Authorization: "Bearer " + accessToken },
    );
    await requestDeletion(db, uid, true);
    return { deleted: true };
  }
  let order, amount, ref;
  if (orderId !== undefined) {
    check(
      typeof orderId === "string" &&
        orderId.length > 0 &&
        orderId.length <= 256,
      400,
    );
    ref = digest("order:" + orderId);
    check(!await retired(db,"toss",ref));
    if (token)
      await db`insert into film.toss_pending(ref,uid) values(${ref},${uid}) on conflict do nothing`;
    order = await request(
      "order/get-order-status",
      { orderId },
      { "x-toss-user-key": String(userKey) },
    );
    if (
      token &&
      (order.purchaserMatched !== true || order.status === "FAILED") &&
      !["ERROR", "ORDER_IN_PROGRESS"].includes(order.status)
    )
      await db`delete from film.toss_pending where ref=${ref} and uid=${uid}`;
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
    await t`insert into film.accounts(uid,toss_epoch) values(${uid},${started}) on conflict do nothing`;
    const [state] =
      await t`select erased_at, toss_epoch<=${started} as fresh,toss_debt from film.accounts where uid=${uid} and toss_epoch is not null
        and (${since}::timestamptz is null or created>=${since}::timestamptz) for update`;
    check(state?.fresh, 403);
    if (token) check((await session(t, secret, token,false,since))?.id === uid, 401);
    if (state.erased_at && !order && !token) {
      await t`update film.accounts set erased_at=null,deletion_requested=null,delete_attempt=null,
         balance=toss_debt,toss_epoch=clock_timestamp() where uid=${uid}`;
      if (state.toss_debt < 0)
        await t`insert into film.ledger(uid,event,ref,delta)
        values(${uid},'rejoin-debt',gen_random_uuid()::text,${state.toss_debt})`;
    }
    const [account] =
      await t`select uid from film.accounts where uid=${uid} and deletion_requested is null for update`;
    check(account, 403);
    async function post(event, reference, delta) {
      const rows =
        await t`insert into film.ledger(uid,event,ref,delta) values(${uid},${event},${reference},${delta}) on conflict do nothing returning id`;
      if (rows.length)
        await t`update film.accounts set balance=balance+${delta} where uid=${uid}`;
    }
    if (free) {
      const claim =
        await t`insert into film.free_claims values(${hash},${uid}) on conflict do nothing returning uid`;
      if (claim.length) await post("welcome", uid, 1);
    }
    if (order) {
      await t`select pg_advisory_xact_lock(hashtextextended(${ref},0))`;
      check(!await retired(t,"toss",ref));
      const rows =
        await t`select uid,delta,event from film.ledger where ref=${ref} and event in ('toss-buy','toss-refund')`;
      check(
        rows.every((r) => r.uid === uid),
        403,
      );
      const sale = rows.find((r) => r.event === "toss-buy");
      // Both paid and refunded responses must agree with the immutable sold quantity.
      check(!sale || sale.delta === amount, 403);
      if (order.status === "REFUNDED") {
        // The provider exposes full-order status only. Deduct the difference
        // if a separately verified partial adjustment was already posted.
        const [lot] =
          await t`select id,recovered from film.toss_lots where ref=${ref} and uid=${uid} for update`;
        check(!sale || lot);
        const remaining = lot ? amount - lot.recovered : 0;
        await post("toss-refund", ref, -remaining);
        if (lot) {
          await t`update film.toss_lots set recovered=units where id=${lot.id}`;
          await t`update film.refund_cases set status='confirmed',resolved=now(),units=${remaining}
            where lot=${lot.id} and status='review' and ${remaining}>0`;
        }
      } else {
        check(
          !rows.some((r) => r.event === "toss-refund") &&
            (!sale || sale.delta === amount),
        );
        await post("toss-buy", ref, amount);
        if (!sale)
          await t`insert into film.toss_lots(uid,ref,units) values(${uid},${ref},${amount})`;
      }
    }
    if (order)
      await t`delete from film.toss_pending where ref=${ref} and uid=${uid}`;
    const [result] =
      await t`select film.spendable(uid,balance) as balance from film.accounts where uid=${uid}`;
    return {
      ...(!order ? { session: await issue(t, secret, uid) } : {}),
      ...(order && qr ? { verifiedSku: order.sku } : {}),
      balance: result.balance,
      granted: !!order && order.status !== "REFUNDED",
    };
  });
}

