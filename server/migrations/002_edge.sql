begin;
-- Private configuration. Secrets are generated in the DB, never returned to clients.
create table film.edge_config (
  singleton boolean primary key check (singleton),
  claim_pepper text not null,
  cron_secret text not null,
  maintenance_url text
);
alter table film.edge_config enable row level security;
revoke all on film.edge_config from public, anon, authenticated;
insert into film.edge_config(singleton,claim_pepper,cron_secret)
values(true,replace(gen_random_uuid()::text||gen_random_uuid()::text,'-',''),
replace(gen_random_uuid()::text||gen_random_uuid()::text,'-',''));

-- Independent DB watchdog: an Edge worker can be killed without running catch/finally.
-- State transition, immutable release event and balance restoration are atomic.
create function film.recover_stale_jobs() returns integer
language sql security invoker set search_path = pg_catalog, film as $$
  with stale as (
    update film.jobs set state='failed',changed=now()
    where state in ('upload','queued','running') and changed < now()-interval '3 minutes'
    returning id,uid
  ), releases as (
    insert into film.ledger(uid,event,ref,delta)
    select uid,'release',id::text,1 from stale
    on conflict(event,ref) do nothing returning uid,delta
  ), credited as (
    update film.accounts a set balance=a.balance+d.total
    from (select uid,sum(delta)::integer as total from releases group by uid) d
    where a.uid=d.uid returning a.uid
  )
  select count(*)::integer from releases;
$$;
revoke all on function film.recover_stale_jobs() from public, anon, authenticated;
commit;
