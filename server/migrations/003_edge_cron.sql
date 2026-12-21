begin;
-- No public endpoint authorization bypass: a dedicated random secret is passed only
-- by the database scheduler; the function checks it before any maintenance work.
create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net with schema extensions;
create function film.edge_maintenance() returns void
language plpgsql security invoker set search_path=pg_catalog,film,net as $$
declare conf film.edge_config%rowtype;
begin
  select * into conf from film.edge_config where singleton=true;
  if conf.maintenance_url is not null then
    perform net.http_post(
      url := conf.maintenance_url,
      headers := jsonb_build_object('Content-Type','application/json',
        'x-kkeujeok-maintenance',conf.cron_secret),
      body := '{}'::jsonb,timeout_milliseconds := 120000
    );
  end if;
end;
$$;
revoke all on function film.edge_maintenance() from public,anon,authenticated;
-- Independent of HTTP, auth, storage and OpenAI outages.
select cron.schedule('kkeujeok-credit-recovery','* * * * *','select film.recover_stale_jobs()');
select cron.schedule('kkeujeok-edge-maintenance','*/5 * * * *','select film.edge_maintenance()');
commit;
