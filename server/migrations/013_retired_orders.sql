-- Private replay filter. No raw token, user ID, amount or purchase date.
create table film.retired_orders (
  fingerprint bytea primary key check (octet_length(fingerprint)=32)
);
alter table film.retired_orders enable row level security;
revoke all on film.retired_orders from public, anon, authenticated;
create policy deny_client_access on film.retired_orders as restrictive for all
  to anon, authenticated using(false) with check(false);

-- Also guard settlement RPCs and older clients during version transitions.
create function film.guard_retired_order() returns trigger language plpgsql
  set search_path=pg_catalog,film as $$
declare prefix text;
begin
 prefix := case when new.event in ('play','refund') then 'play:'
                when new.event in ('toss-buy','toss-refund') then 'toss:'
                when new.event='toss-partial' then 'evidence:' end;
 if prefix is not null and exists (
   select 1 from film.retired_orders where fingerprint=sha256(convert_to(prefix||new.ref,'UTF8'))
 ) then raise exception 'retired transaction'; end if;
 return new;
end $$;
revoke all on function film.guard_retired_order() from public,anon,authenticated;
create trigger retired_order_guard before insert on film.ledger
  for each row when (new.event in ('play','refund','toss-buy','toss-refund','toss-partial'))
  execute function film.guard_retired_order();
