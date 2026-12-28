-- Already applied to kkeujeok-test. Run once as postgres on Supabase only.
create schema doodlet_ops;
revoke all on schema doodlet_ops from public, anon, authenticated, service_role;
create table doodlet_ops.snapshots (
 captured timestamptz primary key default now(), payload jsonb not null
);
alter table doodlet_ops.snapshots enable row level security;
revoke all on doodlet_ops.snapshots from public, anon, authenticated, service_role;
create function doodlet_ops.snapshot() returns void language plpgsql security invoker set search_path='' as $$
begin
 perform pg_advisory_xact_lock(368911);
 insert into doodlet_ops.snapshots(payload)
 select jsonb_build_object(
 'balances',coalesce((select jsonb_agg(to_jsonb(a)) from (select uid,balance,toss_debt from film.accounts) a),'[]'),
 'ledger',coalesce((select jsonb_agg(to_jsonb(l)) from film.ledger l),'[]'),
 'lots',coalesce((select jsonb_agg(to_jsonb(t)) from film.toss_lots t),'[]'),
 'refunds',coalesce((select jsonb_agg(to_jsonb(r)) from (select id,lot,status,created,resolved,units,paid_won from film.refund_cases) r),'[]'));
 delete from doodlet_ops.snapshots where captured < now()-interval '7 days';
end $$;
revoke all on function doodlet_ops.snapshot() from public, anon, authenticated, service_role;
select doodlet_ops.snapshot();
select cron.schedule('doodlet-financial-daily','17 18 * * *','select doodlet_ops.snapshot()');
create view doodlet_ops.health with (security_invoker=true) as
select coalesce((h->>'heartbeat_stale')::boolean,true) or coalesce((h->>'consecutive_failures')::int,1)>0 as heartbeat,
 (h->>'cleanup_overdue')::int>0 or (h->>'deletions_overdue')::int>0 or exists(select from film.maintenance_health where storage_failures>0) as cleanup,
 (h->>'recent_generation_failures')::int>=5 or (h->>'stale_jobs')::int>0 as generation,
 exists(select from film.toss_pending where created<now()-interval '15 minutes') as payment,
 exists(select from film.toss_rate where scope='public:minute' and hits>=30 and expires_at>now()) as login_limit,
 not exists(select from doodlet_ops.snapshots where captured>now()-interval '26 hours') as backup,
 exists(select from cron.job_run_details where status='failed' and start_time>now()-interval '1 hour') as cron_error
from (select film.security_health() h) q;
revoke all on doodlet_ops.health from public,anon,authenticated,service_role;
-- Verify immediately on an idle database without overwriting live rows.
with b as (select payload from doodlet_ops.snapshots order by captured desc limit 1), restored as(select l.* from b cross join lateral jsonb_populate_recordset(null::film.ledger,payload->'ledger') l)
select h.*, (select count(*) from restored) recovered,not exists((table restored except all table film.ledger) union all (table film.ledger except all table restored)) as identical, (select count(*) from cron.job where jobname='doodlet-financial-daily' and active) as scheduled,not has_schema_privilege('authenticated','doodlet_ops','usage') and not has_schema_privilege('anon','doodlet_ops','usage') as private from doodlet_ops.health h;
