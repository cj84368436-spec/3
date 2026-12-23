begin;
alter table film.accounts add column toss_epoch timestamptz,
 add column toss_debt int not null default 0 check(toss_debt<=0);
create table film.toss_sessions(
 digest text primary key check(digest ~ '^[a-f0-9]{64}$'),
 uid uuid not null references film.accounts on delete cascade,
 created timestamptz not null default clock_timestamp(),
 expires timestamptz not null default clock_timestamp()+interval '30 minutes');
create index toss_session_uid on film.toss_sessions(uid);
create index toss_session_expiry on film.toss_sessions(expires);
create table film.toss_pending(ref text primary key, uid uuid not null references film.accounts on delete cascade,
 created timestamptz not null default now());
alter table film.toss_sessions enable row level security;
alter table film.toss_pending enable row level security;
revoke all on film.toss_sessions,film.toss_pending from public,anon,authenticated;
-- Retain a pseudonymous budget attribution only for the same 31-day cost window.
alter table film.erased_costs add column uid uuid;
alter table film.jobs add column cleanup_attempt timestamptz;
alter table film.maintenance_health add column storage_failures int not null default 0;
create function film.orphan_paths() returns table(name text)
language sql security invoker set search_path=pg_catalog,film as $$
 select o.name from storage.objects o
 left join film.jobs j on j.id=case when o.name ~ '^[a-f0-9-]{36}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}[.](jpg|png)$'
 then substring(o.name,38,36)::uuid end and j.uid::text=left(o.name,36)
 where o.bucket_id='kkeujeok-private' and o.created_at<now()-interval '10 minutes'
 and o.name ~ '^[a-f0-9-]{36}/[a-f0-9-]{36}[.](jpg|png)$'
 and (j.id is null or j.state in ('ack','expired','failed') or
      (j.state='done' and right(o.name,4)='.jpg'))
 order by o.created_at limit 25
$$;
revoke all on function film.orphan_paths() from public,anon,authenticated;
commit;
