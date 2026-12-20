begin;
create schema film;
revoke all on schema film from public, anon, authenticated;
create table film.accounts(uid uuid primary key, balance int not null default 0, play_id uuid unique default gen_random_uuid(), created timestamptz default now());
create table film.free_claims(identity_hash text primary key, uid uuid unique not null references film.accounts);
create table film.ledger(id bigint generated always as identity primary key, uid uuid not null references film.accounts, event text not null, ref text not null, delta int not null, created timestamptz default now(), unique(event,ref));
create table film.jobs(id uuid primary key, uid uuid not null references film.accounts, state text not null check(state in ('upload','queued','running','done','failed','ack')), created timestamptz not null default now(), changed timestamptz default now(), ceiling int not null check(ceiling>0), usage jsonb, original_removed boolean default false, result_removed boolean default false);
create index on film.jobs(created);
create unique index active on film.jobs(uid) where state in ('upload','queued','running','done');
create table film.sales(token text primary key, uid uuid not null references film.accounts, sku text not null, units int not null check(units in(12,30)), consumed boolean default false, consume_started timestamptz, refunded boolean default false, created timestamptz default now());
create table film.voids(token text primary key);
create table film.sync(singleton boolean primary key check(singleton), synced bigint not null);
do $$ declare n text; begin
 for n in select tablename from pg_tables where schemaname='film' loop
 execute format('alter table film.%I enable row level security',n);
 execute format('revoke all on film.%I from public, anon, authenticated',n);
 end loop;
end $$;
-- No direct client access. Only the trusted server uses Storage.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('kkeujeok-private','kkeujeok-private',false,12582912,array['image/jpeg','image/png']);
commit;
