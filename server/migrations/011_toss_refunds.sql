begin;
-- No raw order identifiers or payment credentials. Historical attribution
-- cannot be inferred from a single account balance, so flag it for review.
create table film.toss_lots(
 id uuid primary key default gen_random_uuid(),
 uid uuid not null references film.accounts on delete cascade,
 ref text not null unique,
 units int not null check(units in (10,25)),
 used int not null default 0 check(used>=0),
 reserved int not null default 0 check(reserved between 0 and 1),
 recovered int not null default 0 check(recovered>=0 and recovered<=units),
 legacy boolean not null default false,
 credited timestamptz not null default clock_timestamp(),
 check(used+reserved<=units),
 check(recovered=units or used+reserved+recovered<=units)
);
create index toss_lots_owner on film.toss_lots(uid,credited,id);
insert into film.toss_lots(uid,ref,units,credited,legacy,recovered)
 select b.uid,b.ref,b.delta,b.created,true,case when r.id is null then 0 else b.delta end
 from film.ledger b left join film.ledger r on r.event='toss-refund' and r.ref=b.ref
 where b.event='toss-buy';
alter table film.jobs add column paid_lot uuid references film.toss_lots;
create table film.refund_cases(
 id uuid primary key default gen_random_uuid(),
 lot uuid not null references film.toss_lots on delete cascade,
 reason text not null check(reason in ('withdraw','partial','defect','closure','other')),
 status text not null default 'review' check(status in ('review','confirmed','closed')),
 created timestamptz not null default clock_timestamp(),
 resolved timestamptz, evidence text unique,
 units int check(units>0), paid_won int check(paid_won>0)
);
create unique index one_refund_review on film.refund_cases(lot) where status='review';
alter table film.toss_lots enable row level security;
alter table film.refund_cases enable row level security;
revoke all on film.toss_lots,film.refund_cases from public,anon,authenticated;

-- The existing reserve transaction holds the account lock. Complimentary
-- balance is spent first, followed by the oldest outstanding purchase.
create function film.track_lot() returns trigger language plpgsql
 set search_path=pg_catalog,film as $$
declare available int; paid int;
begin
 if tg_op='INSERT' then
  select balance into available from film.accounts where uid=new.uid and toss_epoch is not null;
  if not found then return new; end if;
  select coalesce(sum(units-used-reserved-recovered),0) into paid
   from film.toss_lots where uid=new.uid and recovered<units;
  if available<=paid then
   select id into new.paid_lot from film.toss_lots where uid=new.uid and used+reserved+recovered<units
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
create trigger film_lot_usage before insert or update of state on film.jobs
 for each row execute function film.track_lot();

-- Private reconciliation only, AFTER independently confirmed settlement.
-- No external payment is issued. Amount must come from the actual receipt.
create function film.record_partial(p_case uuid,p_units int,p_won int,p_evidence text)
 returns boolean language plpgsql security invoker set search_path=pg_catalog,film as $$
declare l film.toss_lots; c film.refund_cases;
begin
 select b.* into strict l from film.toss_lots b join film.refund_cases r on r.lot=b.id where r.id=p_case;
 perform 1 from film.accounts where uid=l.uid and deletion_requested is null for update;
 if not found then raise exception 'review required'; end if;
 select * into strict l from film.toss_lots where id=l.id for update;
 select * into strict c from film.refund_cases where id=p_case for update;
 if c.status='confirmed' and c.evidence=p_evidence and c.units=p_units and c.paid_won=p_won then return false; end if;
 if c.status<>'review' or l.legacy or p_units is null or p_units<=0 or p_units>l.units-l.used-l.reserved-l.recovered
  or (select balance from film.accounts where uid=l.uid)<p_units
  or p_won is null or p_won<=0 or p_evidence is null or p_evidence !~ '^[0-9a-f]{64}$'
  then raise exception 'review required'; end if;
 update film.refund_cases set status='confirmed',resolved=now(),units=p_units,paid_won=p_won,evidence=p_evidence where id=p_case;
 update film.toss_lots set recovered=recovered+p_units where id=l.id;
 insert into film.ledger(uid,event,ref,delta) values(l.uid,'toss-partial',p_evidence,-p_units);
 update film.accounts set balance=balance-p_units where uid=l.uid;
 return true;
end $$;

-- Run only on an approved shutdown. Queue a review, never trigger money movement.
create function film.queue_closure() returns bigint language sql security invoker
 set search_path=pg_catalog,film as $$
 with created as (
 insert into film.refund_cases(lot,reason)
 select id,'closure' from film.toss_lots where recovered<units and (legacy or used+recovered<units)
 on conflict do nothing returning id)
 select count(*) from created
$$;
revoke all on function film.track_lot(),film.record_partial(uuid,int,int,text),film.queue_closure() from public,anon,authenticated;
commit;
