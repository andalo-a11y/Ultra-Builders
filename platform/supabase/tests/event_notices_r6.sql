-- Event invites, Codex review round 6 (0058): queued reminders survive the 90-day clean-up (R6-06), a malformed opt-out
-- on one sub's card can't stop the queue for anyone else (R6-07), a retried removal / cancel note that the current event
-- contradicts is not sent (R6-09), the sender can hand back rows it never tried (R6-08), and the claim gives a stable
-- stamp for the calendar file. Made-up data; runs after event_notices.sql.
\set ON_ERROR_STOP 1
set client_min_messages = warning;
create temp table failures (why text);
create function pg_temp.check(ok boolean, why text) returns void language plpgsql as $$
begin if not coalesce(ok, false) then insert into pg_temp.failures values (why); end if; end $$;
grant execute on all functions in schema pg_temp to service_role;
grant insert on failures to service_role;
\o /dev/null

insert into public.companies (id, name) values ('58c00000-0000-0000-0000-000000000001','C58'), ('58c00000-0000-0000-0000-000000000002','Y58');
create temp table d as select ((now() at time zone 'America/Denver')::date + 5)::text d5, ((now() at time zone 'America/Denver')::date + 200)::text d200,
  ((now() at time zone 'America/Denver')::date - 120)::text old;
grant select on d to service_role;
insert into public.hub_docs (company_id, path, parent, doc_id, data, money) values
 ('58c00000-0000-0000-0000-000000000001', 'projects/p58', 'projects', 'p58', '{"name":"58 Example Rd"}', false),
 ('58c00000-0000-0000-0000-000000000001', 'subs/badpref', 'subs', 'badpref', '{"name":"Bad Pref","noEventEmails":"yes please","emails":[{"address":"bad@pref.test"}]}', false),
 ('58c00000-0000-0000-0000-000000000001', 'subs/goodco', 'subs', 'goodco', '{"name":"Good Co","emails":[{"address":"good@co.test"}]}', false),
 ('58c00000-0000-0000-0000-000000000002', 'projects/q58', 'projects', 'q58', '{"name":"Other company job"}', false),
 ('58c00000-0000-0000-0000-000000000002', 'subs/ysub', 'subs', 'ysub', '{"name":"Y Sub","emails":[{"address":"y@sub.test"}]}', false);
create function pg_temp.ev(c uuid, proj text, id text, j jsonb) returns void language sql as $$
  insert into public.hub_docs (company_id, path, parent, doc_id, data, money)
  values (c, 'projects/' || proj || '/events/' || id, 'projects/' || proj || '/events', id, j, false)
  on conflict (company_id, path) do update set data = excluded.data
$$;
create function pg_temp.att(refs text[]) returns jsonb language sql as $$
  select coalesce(jsonb_agg(jsonb_build_object('kind','sub','ref',r)), '[]') from unnest(refs) r $$;

-- ---------- R6-07: a malformed opt-out on one card; a good notice in this company and in another company ----------
select pg_temp.ev('58c00000-0000-0000-0000-000000000001', 'p58', 'm1', jsonb_build_object('title','Bad pref','date',d5,'status','scheduled','attendees',pg_temp.att(array['badpref','goodco']))) from d;
select pg_temp.ev('58c00000-0000-0000-0000-000000000002', 'q58', 'y1', jsonb_build_object('title','Other co','date',d5,'status','scheduled','attendees',pg_temp.att(array['ysub']))) from d;
update public.event_notices set send_at = now() - interval '1 second' where company_id in ('58c00000-0000-0000-0000-000000000001','58c00000-0000-0000-0000-000000000002') and kind = 'added';
create temp table c1 (j jsonb, err text); grant all on c1 to service_role;
set role service_role;
do $$ begin insert into c1 (j) select public.event_notices_claim(200);
exception when others then insert into c1 (err) values (sqlerrm); end $$;
reset role;
select pg_temp.check((select err from c1) is null, 'R6-07: a malformed opt-out does not abort the claim: ' || coalesce((select err from c1), ''));
select pg_temp.check((select count(*) from c1, jsonb_array_elements(j) x where x->>'to' = 'y@sub.test') = 1, 'R6-07: another company''s notice is still sent');
select pg_temp.check((select count(*) from c1, jsonb_array_elements(j) x where x->>'to' = 'good@co.test') = 1, 'R6-07: a good card on the same event is still sent');
select pg_temp.check((select count(*) from c1, jsonb_array_elements(j) x where x->>'to' = 'bad@pref.test') = 0, 'R6-07: an unreadable opt-out is not emailed (fail safe)');
select pg_temp.check((select status from public.event_notices where recipient_ref = 'badpref' and kind = 'added') = 'skipped', 'R6-07: the unreadable one is closed with a reason');
select pg_temp.check((select count(*) from c1, jsonb_array_elements(j) x where x ? 'stamp' and (x->>'stamp') ~ '^\d{8}T\d{6}Z$') >= 1, 'R6-08: the claim gives a stable stamp for the calendar file');

-- ---------- R6-08: a row handed back untried keeps its attempts and is due again now ----------
create temp table one as select id, attempts from public.event_notices where recipient_ref = 'goodco' and kind = 'added';
grant select on one to service_role;
set role service_role; select public.event_notices_done((select jsonb_build_array(jsonb_build_object('id', id, 'ok', false, 'requeue', true, 'error', 'not tried: time budget')) from one)); reset role;
select pg_temp.check((select status = 'queued' and n.attempts = one.attempts - 1 and n.send_at <= now() + interval '5 seconds' from public.event_notices n join one using (id)),
  'R6-08: an untried row goes back to the queue without using up an attempt');

-- ---------- R6-09: a removal note claimed, the person put back on, the removal send fails, retried ----------
select pg_temp.ev('58c00000-0000-0000-0000-000000000001', 'p58', 'r1', jsonb_build_object('title','Reinvite','date',d5,'status','scheduled','attendees',pg_temp.att(array['goodco']))) from d;
update public.event_notices set status = 'sent', sent_at = now() where event_path = 'projects/p58/events/r1' and kind = 'added';
select pg_temp.ev('58c00000-0000-0000-0000-000000000001', 'p58', 'r1', jsonb_build_object('title','Reinvite','date',d5,'status','scheduled','attendees','[]'::jsonb)) from d;
update public.event_notices set send_at = now() - interval '1 second' where event_path = 'projects/p58/events/r1' and kind = 'removed';
set role service_role; create temp table c2 as select public.event_notices_claim(200) j; reset role;
select pg_temp.check((select count(*) from c2, jsonb_array_elements(j) x where x->>'kind' = 'removed') = 1, 'R6-09 setup: the removal note is claimed');
select pg_temp.ev('58c00000-0000-0000-0000-000000000001', 'p58', 'r1', jsonb_build_object('title','Reinvite','date',d5,'status','scheduled','attendees',pg_temp.att(array['goodco']))) from d;
set role service_role; select public.event_notices_done((select jsonb_agg(jsonb_build_object('id', id, 'ok', false, 'error', 'resend 500')) from public.event_notices where event_path = 'projects/p58/events/r1' and kind = 'removed')); reset role;
update public.event_notices set send_at = now() - interval '1 second' where event_path = 'projects/p58/events/r1' and status = 'queued';
set role service_role; create temp table c3 as select public.event_notices_claim(200) j; reset role;
select pg_temp.check((select count(*) from c3, jsonb_array_elements(j) x where x->>'kind' = 'removed' and x->>'to' = 'good@co.test') = 0, 'R6-09: the old removal is not sent after the person was put back on');
select pg_temp.check((select status from public.event_notices where event_path = 'projects/p58/events/r1' and kind = 'removed') = 'skipped', 'R6-09: the old removal is closed (superseded)');
select pg_temp.check((select count(*) from c3, jsonb_array_elements(j) x where x->>'kind' in ('added', 'changed') and x->>'to' = 'good@co.test') = 1, 'R6-09: the new invite still goes');
-- cancelled, then reopened before the cancel note went out
select pg_temp.ev('58c00000-0000-0000-0000-000000000001', 'p58', 'x1', jsonb_build_object('title','Reopen','date',d5,'status','scheduled','attendees',pg_temp.att(array['goodco']))) from d;
update public.event_notices set status = 'sent', sent_at = now() where event_path = 'projects/p58/events/x1' and kind = 'added';
select pg_temp.ev('58c00000-0000-0000-0000-000000000001', 'p58', 'x1', jsonb_build_object('title','Reopen','date',d5,'status','cancelled','attendees',pg_temp.att(array['goodco']))) from d;
update public.event_notices set status = 'sending', attempts = 1, sent_at = now() where event_path = 'projects/p58/events/x1' and kind = 'cancelled';
select pg_temp.ev('58c00000-0000-0000-0000-000000000001', 'p58', 'x1', jsonb_build_object('title','Reopen','date',d5,'status','scheduled','attendees',pg_temp.att(array['goodco']))) from d;
set role service_role; select public.event_notices_done((select jsonb_agg(jsonb_build_object('id', id, 'ok', false, 'error', 'network')) from public.event_notices where event_path = 'projects/p58/events/x1' and kind = 'cancelled')); reset role;
update public.event_notices set send_at = now() - interval '1 second' where event_path = 'projects/p58/events/x1' and status = 'queued';
set role service_role; create temp table c4 as select public.event_notices_claim(200) j; reset role;
select pg_temp.check((select count(*) from c4, jsonb_array_elements(j) x where x->>'kind' = 'cancelled') = 0, 'R6-09: a cancel note is not sent once the event is back on');

-- ---------- R6-06: a reminder queued long ago for an event far ahead survives the clean-up ----------
select pg_temp.ev('58c00000-0000-0000-0000-000000000001', 'p58', 'far', jsonb_build_object('title','Far ahead','date',d200,'status','scheduled','attendees',pg_temp.att(array['goodco']))) from d;
update public.event_notices set status = 'sent', sent_at = now() - interval '100 days' where event_path = 'projects/p58/events/far' and kind = 'added';
update public.event_notices set created_at = now() - interval '100 days' where event_path = 'projects/p58/events/far';
-- an old finished row of an event long gone: cleaned up
insert into public.event_notices (company_id, event_path, recipient_kind, recipient_ref, kind, send_at, status, created_at, sent_at)
values ('58c00000-0000-0000-0000-000000000001', 'projects/p58/events/gone', 'sub', 'goodco', 'morning', now() - interval '100 days', 'sent', now() - interval '100 days', now() - interval '100 days');
set role service_role; select public.event_notices_claim(1); reset role;
select pg_temp.check((select count(*) from public.event_notices where event_path = 'projects/p58/events/far' and kind in ('day_before', 'morning', 'hour_before') and status = 'queued') = 2,
  'R6-06: queued reminders for an event 200 days out are kept past 90 days');
select pg_temp.check(exists (select 1 from public.event_notices where event_path = 'projects/p58/events/far' and kind = 'added' and status = 'sent'),
  'R6-06: the "already told" record of a live event is kept, so a later change is a "changed" email');
select pg_temp.check(not exists (select 1 from public.event_notices where event_path = 'projects/p58/events/gone'), 'R6-06: old finished rows of past events are cleaned up');
-- a date that looks right but isn't (Feb 30) can't break the queue either
select pg_temp.ev('58c00000-0000-0000-0000-000000000001', 'p58', 'feb', jsonb_build_object('title','Feb 30','date','2027-02-30','status','scheduled','attendees',pg_temp.att(array['goodco']))) from d;
create temp table c5 (err text); grant all on c5 to service_role;
set role service_role; do $$ begin perform public.event_notices_claim(200); exception when others then insert into c5 values (sqlerrm); end $$; reset role;
select pg_temp.check(not exists (select 1 from c5), 'an impossible date does not abort the claim: ' || coalesce((select err from c5), ''));

\o
select case when count(*) = 0 then 'ALL EVENT NOTICE R6 TESTS PASSED' else 'FAILED: ' || string_agg(why, '; ') end from pg_temp.failures;
do $$ begin if exists (select 1 from pg_temp.failures) then raise exception 'event notice R6 tests failed'; end if; end $$;
