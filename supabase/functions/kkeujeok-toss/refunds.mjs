import { check } from "../kkeujeok-api/domain.mjs";

// Receipt time is not the legal withdrawal clock. Never reject a claim
// solely on age, prior use or a missing historical allocation.
export async function purchases(db, uid) {
  return db`select b.id,b.credited,b.units,b.legacy,b.used,b.reserved,b.recovered,
    greatest(0,b.units-b.used-b.reserved-b.recovered) as remaining,
    c.id as receipt,c.status,c.reason,c.created as requested
   from film.toss_lots b join film.accounts a using(uid)
   left join lateral (select id,status,reason,created from film.refund_cases
      where lot=b.id order by created desc limit 1) c on true
   where b.uid=${uid} and a.deletion_requested is null
   order by b.credited desc,b.id`;
}

export async function applyRefund(db, uid, payload) {
  check(
    payload &&
      Object.keys(payload).length === 2 &&
      typeof payload.lot === "string" &&
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(
        payload.lot,
      ) &&
      ["withdraw", "partial", "defect", "closure", "other"].includes(
        payload.reason,
      ),
    400,
  );
  return db.begin(async (t) => {
    const [lot] =
      await t`select b.* from film.accounts a join film.toss_lots b using(uid)
     where b.uid=${uid} and b.id=${payload.lot} and a.deletion_requested is null for update of a,b`;
    check(lot, 404);
    const available = async () => (await t`select film.spendable(uid,balance) as n from film.accounts where uid=${uid}`)[0].n;
    if (lot.recovered === lot.units) return { status: "refunded", balance: await available() };
    const [receipt] = await t`insert into film.refund_cases(lot,reason)
      values(${lot.id},${payload.reason}) on conflict(lot) where status='review'
      do update set reason=film.refund_cases.reason returning id,status,created`;
    return { ...receipt, balance: await available() };
  });
}

