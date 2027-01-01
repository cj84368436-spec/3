// Caller serializes on the order lock shared with settlement.
// The marker intentionally has no owner or transaction details.
export async function retired(t, channel, ref) {
  const [row] = await t`select 1 from film.retired_orders
    where fingerprint=sha256(convert_to(${channel+':'+ref},'UTF8'))`;
  return !!row;
}

async function rollForward(t, uid, channel, ref, events, evidence) {
  await t`insert into film.retired_orders(fingerprint)
    values(sha256(convert_to(${channel+':'+ref},'UTF8'))) on conflict do nothing`;
  if(evidence.length) await t`insert into film.retired_orders(fingerprint)
    select sha256(convert_to('evidence:'||v,'UTF8')) from unnest(${evidence}::text[]) as x(v)
    on conflict do nothing`;
  // Preserve the account total, never post a new credit to film.accounts.
  await t`with removed as (
    delete from film.ledger where uid=${uid} and
      ((ref=${ref} and event in ${t(events)}) or
       (event='toss-partial' and ref=any(${evidence}::text[])))
    returning delta
  ) insert into film.ledger(uid,event,ref,delta)
    select ${uid},'carry',${uid},sum(delta)::int from removed having sum(delta)<>0
    on conflict(event,ref) do update set delta=film.ledger.delta+excluded.delta`;
}

export async function retireOrders(db) {
  // Lock accounts first. Never wait on a competing order lock (Play locks it first).
  await db.begin(async t=>{
    const sales=await t`select s.uid,s.token from film.sales s join film.accounts a using(uid)
      where s.created < now()-interval '5 years'
      and (s.consumed or s.refunded) and (not s.refunded or s.refunded_at is not null)
      and greatest(s.created,s.refunded_at)<now()-interval '5 years'
      and not exists(select from film.ledger l where l.ref=s.token and l.event in ('play','refund')
        and (l.uid<>s.uid or l.created is null or l.created>=now()-interval '5 years'))
      order by s.created limit 25 for update of a,s skip locked`;
    for(const {uid,token} of sales){
      const [lock]=await t`select pg_try_advisory_xact_lock(hashtextextended(${token},0)) as ok`;
      if(!lock.ok)continue;
      await rollForward(t,uid,'play',token,['play','refund'],[]);
      await t`delete from film.sales where uid=${uid} and token=${token}`;
    }
    const orphanRefunds=await t`select l.uid,l.ref from film.ledger l join film.accounts a using(uid)
      where l.event='toss-refund' and l.delta=0 and l.created<now()-interval '5 years'
      and not exists(select from film.toss_lots b where b.ref=l.ref)
      and not exists(select from film.toss_pending p where p.ref=l.ref)
      and not exists(select from film.ledger b where b.event='toss-buy' and b.ref=l.ref)
      order by l.created limit 25 for update of a,l skip locked`;
    for(const {uid,ref} of orphanRefunds){
      const [lock]=await t`select pg_try_advisory_xact_lock(hashtextextended(${ref},0)) as ok`;
      if(lock.ok)await rollForward(t,uid,'toss',ref,['toss-refund'],[]);
    }
    const lots=await t`select b.uid,b.id,b.ref from film.toss_lots b join film.accounts a using(uid)
      where b.credited<now()-interval '5 years' and b.reserved=0
      and (b.used+b.recovered>=b.units or a.erased_at is not null)
      and not exists(select from film.toss_pending p where p.ref=b.ref)
      and not exists(select from film.jobs j where j.paid_lot=b.id and
        (j.changed is null or j.changed>=now()-interval '5 years' or j.state in ('upload','running','queued','done')))
      and not exists(select from film.refund_cases r where r.lot=b.id and
        (r.status='review' or r.resolved is null or greatest(r.created,r.resolved)>=now()-interval '5 years'))
      and not exists(select from film.ledger l where (l.created is null or l.created>=now()-interval '5 years')
        and ((l.ref=b.ref and l.event in ('toss-buy','toss-refund')) or
        (l.event='toss-partial' and l.ref in (select evidence from film.refund_cases where lot=b.id))))
      order by b.credited limit 25 for update of a,b skip locked`;
    for(const {uid,id,ref} of lots){
      const [lock]=await t`select pg_try_advisory_xact_lock(hashtextextended(${ref},0)) as ok`;
      if(!lock.ok)continue;
      // Recheck after obtaining the row locks in case a review was opened concurrently.
      if ((await t`select 1 from film.refund_cases where lot=${id} and
        (status='review' or resolved is null or greatest(created,resolved)>=now()-interval '5 years')
        union all select 1 from film.toss_pending where ref=${ref}`).length) continue;
      const rows=await t`select evidence from film.refund_cases where lot=${id} and evidence is not null`;
      await rollForward(t,uid,'toss',ref,['toss-buy','toss-refund'],rows.map(r=>r.evidence));
      await t`update film.jobs set paid_lot=null where paid_lot=${id}`;
      await t`delete from film.toss_lots where id=${id}`;
    }
  });
}
