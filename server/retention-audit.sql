-- Read-only counts for review. No IDs, receipts, keys or personal data.
select
 (select count(*) from film.sales where greatest(created,refunded_at)<now()-interval '5 years'
   and (consumed or refunded)) as play_review,
 (select count(*) from film.toss_lots b where credited<now()-interval '5 years'
   and used+recovered>=units and reserved=0
   and not exists(select from film.refund_cases r where r.lot=b.id and
     (r.resolved is null or r.resolved>=now()-interval '5 years'))
   and not exists(select from film.jobs j where j.paid_lot=b.id and j.changed>=now()-interval '5 years')
   and not exists(select from film.ledger l where l.ref=b.ref and l.created>=now()-interval '5 years')
 ) as toss_review,
 (select count(*) from film.refund_cases where status='review' and created<now()-interval '3 days') as review_backlog;
