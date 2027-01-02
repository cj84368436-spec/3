import {retireOrders} from './retention.mjs'
import {verify} from './domain.mjs'

// Deletion is durable before returning 202. A concurrent reservation takes the same account lock.
export async function requestDeletion(db,uid,toss=false) {
 await db.begin(async t=>{
   const [owner]=await t`insert into film.accounts(uid,deletion_requested,toss_epoch) values(${uid},now(),case when ${toss} then clock_timestamp() end)
     on conflict(uid) do update set deletion_requested=coalesce(film.accounts.deletion_requested,now())
     where (film.accounts.toss_epoch is not null)=${toss} returning uid`
   if(!owner)throw Object.assign(Error("account provider mismatch"),{status:403})
   if(toss)await t`update film.accounts set toss_epoch=clock_timestamp() where uid=${uid}`
   await t`delete from film.toss_sessions where uid=${uid}`
   await t`delete from film.reports where uid=${uid}`
   await t`update film.jobs set state='expired' where uid=${uid} and state='done'`
 })
}

export async function erasePending(db,removeUser) {
 if(!removeUser)return 0
 let failures=0
 const users=await db`update film.accounts set delete_attempt=now() where uid in (
  select uid from film.accounts a where deletion_requested is not null and erased_at is null
  and (delete_attempt is null or delete_attempt<now()-interval '2 minutes')
  and not exists (select from film.jobs j where j.uid=a.uid
    and (j.state in ('upload','running','queued') or not j.original_removed or not j.result_removed))
  order by delete_attempt nulls first limit 5 for update skip locked) returning uid,toss_epoch`
 for(const {uid,toss_epoch} of users){
  try{
   if(!toss_epoch)await removeUser(uid) // missing Auth user is success on retry
   await db.begin(async t=>{
     await t`select uid from film.accounts where uid=${uid} for update`
     await t`insert into film.erased_costs(created,ceiling,uid) select created,ceiling,uid from film.jobs
       where uid=${uid} and created>now()-interval '31 days'`
     await t`delete from film.jobs where uid=${uid}`
     await t`delete from film.ledger where uid=${uid} and event not in ('play','refund','toss-buy','toss-refund','toss-partial')`
     await t`insert into film.ledger(uid,event,ref,delta)
       select uid,'closed',uid::text,-sum(delta) from film.ledger where uid=${uid}
       group by uid having sum(delta)<>0 on conflict do nothing`
     await t`update film.accounts set erased_at=now(),play_id=case when exists
       (select from film.sales where uid=${uid} and not consumed and not refunded) then play_id else null end,
       toss_debt=least(balance,0),balance=0 where uid=${uid}`
   })
  }catch{failures++;console.error('account cleanup deferred')}
 }
 return failures
}

export async function expireData(db) {
 await db`update film.jobs set state='expired' where state='done' and
 (changed<=now()-interval '7 days' or uid in (select uid from film.accounts where deletion_requested is not null))`
 await db`delete from film.erased_costs where created<=now()-interval '31 days'`
 await db`update film.reports set detail=null,preview_jpeg=null
   where (detail is not null or preview_jpeg is not null) and created<=now()-interval '7 days'`
 await db`delete from film.reports where created < now()-interval '90 days'`
 await db`delete from film.free_claims c using film.accounts a where c.uid=a.uid and a.erased_at < now()-interval '90 days'`
 // Only resolved complaints without a settlement or withdrawal record.
 await db`delete from film.refund_cases where id in (
   select id from film.refund_cases where status='closed' and reason in ('defect','other')
   and evidence is null and units is null and paid_won is null
   and resolved<now()-interval '3 years' and resolved>=created
   order by resolved limit 50 for update skip locked)`
 await retireOrders(db)
 await db`delete from film.voids where received<now()-interval '5 years'`
 await db`delete from film.toss_sessions where expires<=now()`
 await db`delete from film.toss_login_proofs where expires_at<=now()`
 await db`delete from film.toss_rate where expires_at<=now()`
 await db.begin(async t=>{
   const ids=await t`select uid from film.accounts a where erased_at<now()-interval '90 days'
     and not exists(select from film.sales s where s.uid=a.uid)
     and not exists(select from film.ledger l where l.uid=a.uid
       and l.event in ('toss-buy','toss-refund','toss-partial') and l.created>now()-interval '5 years')
     and not exists(select from film.refund_cases c join film.toss_lots b on b.id=c.lot where b.uid=a.uid and
       (c.status='review' or c.resolved is null or c.resolved>now()-interval '5 years'))
     and not exists(select from film.toss_pending p where p.uid=a.uid)
     and not exists(select from film.toss_lots b where b.uid=a.uid)
     limit 50 for update skip locked`
   for(const {uid} of ids){
    await t`delete from film.sales where uid=${uid}`
    await t`delete from film.ledger where uid=${uid}`
    await t`delete from film.accounts where uid=${uid}`
   }
 })
}

export async function retrySales(db,play) {
 let failures=0
 // Claim a bounded batch so a broken token cannot starve later purchases.
 const sales=await db`update film.sales set attempts=attempts+1,
   next_retry=now()+least(60,5*(1<<least(attempts,4)))*interval '1 minute'
   where token in (select token from film.sales where not refunded and not consumed and next_retry<=now()
   order by next_retry limit 3 for update skip locked) returning token,uid`
 for(const s of sales)await verify(db,play,s.uid,s.token).catch(()=>{failures++;console.error('consume deferred')})
 return failures
}

