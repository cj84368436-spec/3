begin;
-- A review is a hold, never a debit. Preserve genuine negative balances.
create function film.spendable(p_uid uuid,p_balance int) returns int
 language sql stable strict security invoker set search_path=pg_catalog,film as $$
 select case when p_balance<=0 then p_balance else
  greatest(0,p_balance-coalesce(sum(greatest(0,b.units-b.used-b.reserved-b.recovered)),0))::int end
 from film.toss_lots b join film.refund_cases c on c.lot=b.id and c.status='review'
 where b.uid=p_uid and b.credited>=(select toss_epoch from film.accounts where uid=p_uid)
$$;
revoke all on function film.spendable(uuid,int) from public,anon,authenticated;
create or replace function film.track_lot() returns trigger language plpgsql
 set search_path=pg_catalog,film as $$
declare available int; paid int; epoch_start timestamptz;
begin
 if tg_op='INSERT' then
  select balance,toss_epoch into available,epoch_start from film.accounts where uid=new.uid and toss_epoch is not null;
  if not found then return new; end if;
  if film.spendable(new.uid,available)<=0 then raise exception 'no available film'; end if;
  select coalesce(sum(units-used-reserved-recovered),0) into paid
   from film.toss_lots where uid=new.uid and credited>=epoch_start and recovered<units;
  if available<=paid then
   select id into new.paid_lot from film.toss_lots where uid=new.uid and credited>=epoch_start and used+reserved+recovered<units
    and not exists(select from film.refund_cases c where c.lot=toss_lots.id and c.status='review')
    order by credited,id limit 1 for update;
   if new.paid_lot is null then raise exception 'missing purchase'; end if;
   update film.toss_lots set reserved=reserved+1 where id=new.paid_lot;
  end if;
 elsif old.paid_lot is not null and old.state in ('upload','queued','running') and new.state in ('done','failed','expired') then
  update film.toss_lots set reserved=reserved-1,used=used+case when new.state='done' then 1 else 0 end
   where id=old.paid_lot and uid=old.uid;
 end if;
 return new;
end $$;
commit;
