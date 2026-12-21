begin;
-- Hosted pg_net ACLs may be reset by the extension owner. Never enqueue a reusable credential.
alter table film.edge_config add column cron_expires timestamptz;
update film.edge_config set cron_secret='', cron_expires=null;
create or replace function film.edge_maintenance() returns void
language plpgsql security invoker set search_path=pg_catalog,film,net as $$
declare endpoint text; ticket text;
begin
  ticket := replace(gen_random_uuid()::text || gen_random_uuid()::text,'-','');
  update film.edge_config
     set cron_secret=ticket, cron_expires=clock_timestamp()+interval '90 seconds'
   where singleton and maintenance_url is not null
   returning maintenance_url into endpoint;
  if endpoint is not null then
    perform net.http_post(url:=endpoint,
      headers:=jsonb_build_object('Content-Type','application/json','x-kkeujeok-maintenance',ticket),
      body:='{}'::jsonb,timeout_milliseconds:=120000);
  end if;
end $$;
revoke all on function film.edge_maintenance() from public,anon,authenticated;
commit;
