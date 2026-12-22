begin;
alter table film.accounts add column deletion_requested timestamptz,
  add column erased_at timestamptz, add column delete_attempt timestamptz;
alter table film.jobs drop constraint jobs_state_check;
alter table film.jobs add constraint jobs_state_check
 check(state in ('upload','queued','running','done','failed','ack','expired'));
create index pending_results on film.jobs(changed) where state='done';
alter table film.sales add column next_retry timestamptz not null default now(),
  add column attempts integer not null default 0, add column refunded_at timestamptz;
create index retry_play on film.sales(next_retry) where not refunded and not consumed;
alter table film.voids add column received timestamptz not null default now();
create table film.reports(
 id uuid primary key default gen_random_uuid(), uid uuid not null references film.accounts,
 job uuid not null references film.jobs on delete cascade,
 reason text not null check(reason in ('harm','sexual','privacy','hate','other')),
 status text not null default 'open' check(status in ('open','reviewed','closed')),
 created timestamptz not null default now(), unique(uid,job,reason)
);
alter table film.reports enable row level security;
revoke all on film.reports from public,anon,authenticated;
-- Only timestamps and reserved costs survive account deletion for the rolling budget.
create table film.erased_costs(created timestamptz not null, ceiling int not null);
alter table film.erased_costs enable row level security;
revoke all on film.erased_costs from public,anon,authenticated;
commit;
