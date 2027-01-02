import {retired} from "./retention.mjs";
import { createHmac } from "node:crypto";
export const packs = new Map([
  ["kkeujeok.film.10", 10],
  ["kkeujeok.film.25", 25],
]);
// Only already credited legacy tokens can resume consumption.
const historical = new Map([
  ["kkeujeok.film.12", 12],
  ["kkeujeok.film.30", 30],
]);
export function check(ok, status = 409) {
  if (!ok) throw Object.assign(new Error("rejected"), { status });
}
async function post(t, uid, event, ref, delta) {
  const rows =
    await t`insert into film.ledger(uid,event,ref,delta) values(${uid},${event},${ref},${delta}) on conflict do nothing returning id`;
  if (rows.length)
    await t`update film.accounts set balance=balance+${delta} where uid=${uid}`;
}
export function account(db, user, pepper) {
  check(user.email_confirmed_at && user.email && !user.is_anonymous, 403);
  let email = user.email
    .toLowerCase()
    .trim()
    .replace(/\+[^@]*@/, "@")
    .replace(/@googlemail.com$/, "@gmail.com");
  if (email.endsWith("@gmail.com"))
    email = email.split("@")[0].replaceAll(".", "") + "@gmail.com";
  const hash = createHmac("sha256", pepper).update(email).digest("hex");
  const uid = user.id;
  return db.begin(async (t) => {
    const a =
      await t`insert into film.accounts(uid) values(${uid}) on conflict do nothing returning uid`;
    if (a.length) {
      const claim =
        await t`insert into film.free_claims values(${hash},${uid}) on conflict do nothing returning uid`;
      if (claim.length) await post(t, uid, "welcome", uid, 1);
    }
    const [current]=await t`select balance,play_id from film.accounts where uid=${uid} and toss_epoch is null and deletion_requested is null`;
    check(current,403);
    return current;
  });
}
export function reserve(db, uid, id, limits) {
  return db.begin(async (t) => {
    await t`select pg_advisory_xact_lock(368910)`;
    const [old] = await t`select uid,state from film.jobs where id=${id}`;
    if (old) {
      check(old.uid === uid, 403);
      return false;
    }
    const [a] =
      await t`select balance,toss_epoch from film.accounts where uid=${uid} and deletion_requested is null for update`;
    check(a?.balance > 0, 402);
    if (a.toss_epoch) {
      const [funds] = await t`select film.spendable(${uid},${a.balance}) as available`;
      check(funds.available > 0, 402);
    }
    const [q] =
      await t`select count(*) filter(where uid=${uid} and created>now()-interval '24 hours') as n,
 coalesce(sum(ceiling) filter(where uid=${uid} and created>now()-interval '24 hours'),0) as uday,
 coalesce(sum(ceiling) filter(where uid=${uid}),0) as umonth,
 coalesce(sum(ceiling) filter(where created>now()-interval '24 hours'),0) as day,coalesce(sum(ceiling),0) as month from (
   select uid,created,ceiling from film.jobs union all
   select uid,created,ceiling from film.erased_costs
 ) costs where created>now()-interval '31 days'`;
    const { unit, day, month, perUser, userDay=unit*perUser, userMonth=unit*perUser*31 } = limits;
    check(
      [unit, day, month, perUser,userDay,userMonth].every(
        (x) => Number.isSafeInteger(x) && x > 0,
      ) &&
        +q.n < perUser && +q.uday+unit<=userDay && +q.umonth+unit<=userMonth &&
        +q.day + unit <= day &&
        +q.month + unit <= month,
      429,
    );
    await t`insert into film.jobs(id,uid,state,ceiling) values(${id},${uid},'upload',${unit})`;
    await post(t, uid, "reserve", id, -1);
    return true;
  });
}
export function settle(db, id, success, usage = null) {
  return db.begin(async (t) => {
    const [j] =
      await t`update film.jobs set state=${success ? "done" : "failed"},changed=now(),usage=${usage} where id=${id} and (not ${success} or exists(select from film.accounts a where a.uid=film.jobs.uid and deletion_requested is null)) and (state='running' or (not ${success} and state in ('upload','queued'))) returning uid`;
    if (j)
      await post(
        t,
        j.uid,
        success ? "complete" : "release",
        id,
        success ? 0 : 1,
      );
    return !!j;
  });
}
export async function verify(db, play, uid, token) {
  check(
    typeof token === "string" && /^[A-Za-z0-9._~-]{10,2048}$/.test(token),
    400,
  );
  const p = await play.get(token);
  const [a] = await db`select play_id from film.accounts where uid=${uid} and toss_epoch is null`;
  check(
    !!a?.play_id && a.play_id === p.obfuscatedExternalAccountId &&
      !!p.testPurchaseContext === play.test,
    403,
  );
  const state = p.purchaseStateContext?.purchaseState;
  if (state === "PENDING") return "pending";
  if (state === "CANCELLED") {
    await refund(db, token);
    return "cancelled";
  }
  const line = p.productLineItem?.[0],
    sku = line?.productId,
    units = packs.get(sku) ?? historical.get(sku),
    offer = line?.productOfferDetails;
  check(state === "PURCHASED" && p.productLineItem?.length === 1 &&
    units && offer?.quantity === 1);
  if(offer.refundableQuantity===0){
    await refund(db,token);
    return "cancelled";
  }
  const consumed = offer.consumptionState === "CONSUMPTION_STATE_CONSUMED";
  const needed = await db.begin(async (t) => {
    await t`select pg_advisory_xact_lock(hashtextextended(${token},0))`;
    check(!await retired(t,"play",token));
    const [old] =
      await t`select * from film.sales where token=${token} for update`;
    check(!(await t`select 1 from film.voids where token=${token}`).length);
    if (old) {
      check(old.uid === uid && old.sku === sku && old.units === units && !old.refunded, 403);
      return !old.consumed;
    }
    check(packs.has(sku), 403);
    const [active]=await t`select 1 from film.accounts where uid=${uid} and deletion_requested is null for update`;
    check(active,403);
    check(offer.consumptionState === "CONSUMPTION_STATE_YET_TO_BE_CONSUMED");
    await t`insert into film.sales(token,uid,sku,units) values(${token},${uid},${sku},${units})`;
    await post(t, uid, "play", token, units);
    return true;
  });
  if (needed) {
    if (!consumed) {
      // A retry may race Play restore or the background worker. Grant one short lease.
      const lease =
        await db`update film.sales set consume_started=now() where token=${token} and not refunded and not consumed and (consume_started is null or consume_started<now()-interval '45 seconds') returning sku`;
      if (!lease.length) return "credited";
      await play.consume(sku, token);
    }
    await db`update film.sales set consumed=true where token=${token}`;
  }
  return "credited";
}
export function refund(db, token) {
  return db.begin(async (t) => {
    await t`select pg_advisory_xact_lock(hashtextextended(${token},0))`;
    if(await retired(t,"play",token)) return;
    await t`insert into film.voids values(${token}) on conflict do nothing`;
    const [s] =
      await t`update film.sales set refunded=true,refunded_at=now() where token=${token} and not refunded returning *`;
    if (s) await post(t, s.uid, "refund", token, -s.units);
  });
}

