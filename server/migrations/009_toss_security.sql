begin;
-- Server-only, short-lived replay and quota records. No raw provider codes/IPs.
create table film.toss_login_proofs (
  digest text primary key check(digest ~ '^[0-9a-f]{64}$'),
  expires_at timestamptz not null default now()+interval '24 hours'
);
create index toss_login_proof_expiry on film.toss_login_proofs(expires_at);
create table film.toss_rate (
  scope text not null check(length(scope)<=100),
  bucket bigint not null,
  hits int not null check(hits>0),
  expires_at timestamptz not null,
  primary key(scope,bucket)
);
create index toss_rate_expiry on film.toss_rate(expires_at);
create table film.maintenance_health (
  singleton boolean primary key check(singleton),
  last_attempt timestamptz,
  last_success timestamptz,
  consecutive_failures int not null default 0,
  last_failures int not null default 0
);
insert into film.maintenance_health(singleton) values(true);
alter table film.toss_login_proofs enable row level security;
alter table film.toss_rate enable row level security;
alter table film.maintenance_health enable row level security;
revoke all on film.toss_login_proofs,film.toss_rate,film.maintenance_health from public,anon,authenticated;
create index toss_financial_retention on film.ledger(uid,created)
 where event in ('toss-buy','toss-refund');
-- An independent observer must read this periodically; the same cron cannot
-- reliably alert on its own absence. Exposes counters only, never customer details.
create function film.security_health() returns jsonb
language sql security invoker set search_path=pg_catalog,film as $$
 select jsonb_build_object(
   'heartbeat_stale',last_success is null or last_success < now()-interval '15 minutes',
   'last_attempt',last_attempt,'last_success',last_success,
   'consecutive_failures',consecutive_failures,'last_failures',last_failures,
   'stale_jobs',(select count(*) from film.jobs where state in ('upload','queued','running') and changed<now()-interval '3 minutes'),
   'cleanup_overdue',(select count(*) from film.jobs where changed<now()-interval '15 minutes' and
     ((state in ('done','ack','failed','expired') and not original_removed) or
      (state in ('ack','failed','expired') and not result_removed))),
   'deletions_overdue',(select count(*) from film.accounts where deletion_requested<now()-interval '1 hour' and erased_at is null),
   'play_pending',(select count(*) from film.sales where not consumed and not refunded),
   'play_overdue',(select count(*) from film.sales where not consumed and not refunded and created<now()-interval '1 hour'),
   'recent_generation_failures',(select count(*) from film.jobs where state='failed' and changed>now()-interval '1 hour')
 ) from film.maintenance_health where singleton;
$$;
revoke all on function film.security_health() from public,anon,authenticated;
commit;
