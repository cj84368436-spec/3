begin;
alter table film.reports
 add column detail text check(char_length(detail)<=200),
 add column preview_jpeg bytea check(octet_length(preview_jpeg)<=65536),
 add column reviewed_at timestamptz,
 add column decision text check(decision in ('unsafe','no_violation','insufficient'));
-- Close and dispose in the same write. Never return a preview to the app.
create function film.finish_review() returns trigger language plpgsql
 set search_path=pg_catalog as $$
begin
 if new.status <> 'open' then
   new.preview_jpeg=null;
   new.detail=null;
   new.reviewed_at=coalesce(old.reviewed_at,now());
 end if;
 return new;
end $$;
revoke all on function film.finish_review() from public,anon,authenticated;
create trigger finish_review before update on film.reports for each row execute function film.finish_review();
create index report_review_queue on film.reports(created) where status='open';
-- No members or credentials by default. Grant only to an approved internal DB login.
create role kkeujeok_reviewer nologin;
grant usage on schema film to kkeujeok_reviewer;
grant select(id,reason,status,detail,preview_jpeg,created,decision),update(status,decision)
 on film.reports to kkeujeok_reviewer;
create policy review_queue on film.reports for select to kkeujeok_reviewer
 using(status in ('open','reviewed') and created>now()-interval '7 days');
create policy review_decision on film.reports for update to kkeujeok_reviewer
 using(status='open' and created>now()-interval '7 days')
 with check(status='reviewed' and decision is not null);
commit;
