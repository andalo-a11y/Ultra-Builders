-- Event invites (0057): who can see the notice queue (attack cases first), what the trigger queues when people are
-- added, the event moves, someone is taken off or the event is cancelled / deleted, and what the sender may claim
-- (addresses looked up at send time, opted-out people and limits skipped, service role only).
\set ON_ERROR_STOP 1
set client_min_messages = warning;
create temp table failures (why text);
grant insert on failures to anon, authenticated;
create function pg_temp.login(u uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, false);
$$;
create function pg_temp.blocked(sql text, why text) returns void language plpgsql as $$
begin
  begin execute sql; raise exception 'ATTACK-SUCCEEDED';
  exception when others then if sqlerrm = 'ATTACK-SUCCEEDED' then insert into pg_temp.failures values (why); end if; end;
end $$;
create function pg_temp.check(ok boolean, why text) returns void language plpgsql as $$
begin if not coalesce(ok, false) then insert into pg_temp.failures values (why); end if; end $$;
grant execute on all functions in schema pg_temp to anon, authenticated;
\o /dev/null

-- company C: owner O, office F, field A, worker B (opted out); company Y: owner Z
insert into auth.users (id, email) values
 ('57000000-0000-0000-0000-0000000000a1','o@c57.test'), ('57000000-0000-0000-0000-0000000000a2','f@c57.test'),
 ('57000000-0000-0000-0000-0000000000a3','a@c57.test'), ('57000000-0000-0000-0000-0000000000a4','b@c57.test'),
 ('57000000-0000-0000-0000-0000000000a6','z@y57.test');
insert into public.profiles (id, full_name, email) values
 ('57000000-0000-0000-0000-0000000000a1','Owen Owner','o@c57.test'), ('57000000-0000-0000-0000-0000000000a2','Fay Office','f@c57.test'),
 ('57000000-0000-0000-0000-0000000000a3','Al Field','a@c57.test'), ('57000000-0000-0000-0000-0000000000a4','Bo Worker','b@c57.test'),
 ('57000000-0000-0000-0000-0000000000a6','Zed Other','z@y57.test')
 on conflict (id) do update set full_name = excluded.full_name, email = excluded.email;
insert into public.companies (id, name) values ('57c00000-0000-0000-0000-000000000001','C57'), ('57c00000-0000-0000-0000-000000000002','Y57');
insert into public.company_members (company_id, user_id, role) values
 ('57c00000-0000-0000-0000-000000000001','57000000-0000-0000-0000-0000000000a1','owner'),
 ('57c00000-0000-0000-0000-000000000001','57000000-0000-0000-0000-0000000000a2','office'),
 ('57c00000-0000-0000-0000-000000000001','57000000-0000-0000-0000-0000000000a3','field'),
 ('57c00000-0000-0000-0000-000000000001','57000000-0000-0000-0000-0000000000a4','field'),
 ('57c00000-0000-0000-0000-000000000002','57000000-0000-0000-0000-0000000000a6','owner');
update public.company_members set no_event_emails = true where user_id = '57000000-0000-0000-0000-0000000000a4';
create temp table ids as select '57c00000-0000-0000-0000-000000000001'::uuid c, '57c00000-0000-0000-0000-000000000002'::uuid y,
  ((now() at time zone 'America/Denver')::date + 5)::text d5, ((now() at time zone 'America/Denver')::date + 9)::text d9,
  ((now() at time zone 'America/Denver')::date - 2)::text past;
grant select on ids to authenticated, service_role;
insert into public.hub_docs (company_id, path, parent, doc_id, data, money)
select c, 'projects/p57', 'projects', 'p57', '{"name":"57 Example Rd","address":"57 Example Rd, Telluride"}'::jsonb, false from ids union all
select c, 'subs/plumbco', 'subs', 'plumbco', '{"name":"Example Plumbing","emails":[{"address":"office@plumb.test","source":"x"}]}'::jsonb, false from ids union all
select c, 'subs/quietco', 'subs', 'quietco', '{"name":"Quiet Co","noEventEmails":true,"emails":[{"address":"q@quiet.test","source":"x"}]}'::jsonb, false from ids union all
select c, 'subs/nomail', 'subs', 'nomail', '{"name":"No Mail LLC","emails":[]}'::jsonb, false from ids;

create function pg_temp.ev(id text, j jsonb) returns void language sql as $$
  insert into public.hub_docs (company_id, path, parent, doc_id, data, money)
  values ('57c00000-0000-0000-0000-000000000001', 'projects/p57/events/' || id, 'projects/p57/events', id, j, false)
  on conflict (company_id, path) do update set data = excluded.data
$$;
create function pg_temp.q(p_ev text, p_who text, p_k text) returns int language sql as $$
  select count(*)::int from public.event_notices n where n.event_path = 'projects/p57/events/' || p_ev and n.recipient_ref = p_who and n.kind = p_k and n.status = 'queued'
$$;
create function pg_temp.due_all() returns void language sql as $$ update public.event_notices set send_at = now() - interval '1 second' where status = 'queued' and kind in ('added', 'changed', 'removed', 'cancelled') $$;
grant execute on all functions in schema pg_temp to anon, authenticated, service_role;

-- ---------- the trigger ----------
-- e1: a timed event in 5 days with the office person and a sub → "added" + day-before + hour-before for each
select pg_temp.ev('e1', jsonb_build_object('title','Plumbing rough-in','date',d5,'time','09:00','status','scheduled','notes','gate code 1234, $5,000 left',
  'attendees', jsonb_build_array(jsonb_build_object('kind','staff','ref','57000000-0000-0000-0000-0000000000a2','name','Fay Office'),
                                 jsonb_build_object('kind','sub','ref','plumbco','name','Example Plumbing')))) from ids;
select pg_temp.check(pg_temp.q('e1','plumbco','added') = 1 and pg_temp.q('e1','plumbco','day_before') = 1 and pg_temp.q('e1','plumbco','hour_before') = 1
  and pg_temp.q('e1','plumbco','morning') = 0, 'added: one added + day-before + hour-before for a timed event');
select pg_temp.check((select send_at from public.event_notices where event_path = 'projects/p57/events/e1' and recipient_ref = 'plumbco' and kind = 'day_before')
  = ((d5::date - 1) + time '17:00') at time zone 'America/Denver', 'day-before reminder is 5 pm Denver the day before') from ids;
select pg_temp.check((select send_at from public.event_notices where event_path = 'projects/p57/events/e1' and recipient_ref = 'plumbco' and kind = 'hour_before')
  = (d5::date + time '08:00') at time zone 'America/Denver', 'hour-before reminder is 1 hour before the start') from ids;
-- an untimed event gets the 7 am reminder
select pg_temp.ev('e2', jsonb_build_object('title','Walkthrough','date',d5,'status','scheduled',
  'attendees', jsonb_build_array(jsonb_build_object('kind','sub','ref','plumbco','name','Example Plumbing')))) from ids;
select pg_temp.check(pg_temp.q('e2','plumbco','morning') = 1 and pg_temp.q('e2','plumbco','hour_before') = 0
  and (select send_at from public.event_notices where event_path = 'projects/p57/events/e2' and kind = 'morning') = (d5::date + time '07:00') at time zone 'America/Denver',
  'untimed event: 7 am reminder on the day') from ids;
-- saving again with nothing changed queues nothing new
select pg_temp.ev('e1', data || '{"notes":"edited"}') from public.hub_docs where path = 'projects/p57/events/e1';
select pg_temp.check((select count(*) from public.event_notices where event_path = 'projects/p57/events/e1') = 6, 'an edit that changes neither people nor time queues nothing');
-- a past event and junk attendees queue nothing
select pg_temp.ev('e3', jsonb_build_object('title','Old','date',past,'status','scheduled',
  'attendees', jsonb_build_array(jsonb_build_object('kind','sub','ref','plumbco'), jsonb_build_object('kind','admin','ref','x'), jsonb_build_object('kind','sub','ref','../etc')))) from ids;
select pg_temp.check((select count(*) from public.event_notices where event_path = 'projects/p57/events/e3') = 0, 'a past event or a bad attendee queues nothing');

-- sending: "added" goes out; then the event moves → "changed" to people already told + new reminders
select pg_temp.due_all();
set role service_role;
create temp table c1 as select public.event_notices_claim(50) j;
reset role;
select pg_temp.check(jsonb_array_length(j) = 3, 'claim: the three due "added" notices (' || j::text || ')') from c1;
select pg_temp.check(not (j::text ~ 'gate code|1234|5,000|notes'), 'claim: no event notes or money in what is sent') from c1;
select pg_temp.check(exists (select 1 from jsonb_array_elements(j) x where x->>'to' = 'office@plumb.test' and x->>'recipient' = 'sub' and x->>'link' = ''),
  'claim: the sub address comes from the Subcontractors card; subs get no Hub link') from c1;
select pg_temp.check(exists (select 1 from jsonb_array_elements(j) x where x->>'to' = 'f@c57.test' and x->>'link' = '/hub#calendar' and x->>'address' = '57 Example Rd, Telluride'),
  'claim: staff address from their profile, with the Hub link and the project address') from c1;
set role service_role;
select public.event_notices_done((select jsonb_agg(jsonb_build_object('id', x->>'id', 'ok', true)) from c1, jsonb_array_elements(j) x));
select pg_temp.check(jsonb_array_length(public.event_notices_claim(50)) = 0, 'claim again: nothing is sent twice');
reset role;
select pg_temp.ev('e1', data || jsonb_build_object('date', d9)) from public.hub_docs, ids where path = 'projects/p57/events/e1';
select pg_temp.check(pg_temp.q('e1','plumbco','changed') = 1 and pg_temp.q('e1','plumbco','day_before') = 1
  and (select send_at from public.event_notices where event_path = 'projects/p57/events/e1' and recipient_ref = 'plumbco' and kind = 'day_before' and status = 'queued')
      = ((d9::date - 1) + time '17:00') at time zone 'America/Denver', 'moved: "changed" + reminders re-planned for the new day') from ids;
-- the sub is taken off → "removed", their reminders dropped; the office person stays
select pg_temp.ev('e1', jsonb_set(data, '{attendees}', jsonb_build_array(data->'attendees'->0))) from public.hub_docs where path = 'projects/p57/events/e1';
select pg_temp.check(pg_temp.q('e1','plumbco','removed') = 1 and pg_temp.q('e1','plumbco','day_before') = 0 and pg_temp.q('e1','plumbco','changed') = 0,
  'taken off: "removed", nothing else pending for them');
-- cancelled → "cancelled" to the office person (told before), reminders dropped
select pg_temp.ev('e1', data || '{"status":"cancelled"}') from public.hub_docs where path = 'projects/p57/events/e1';
select pg_temp.check(pg_temp.q('e1','57000000-0000-0000-0000-0000000000a2','cancelled') = 1 and pg_temp.q('e1','57000000-0000-0000-0000-0000000000a2','day_before') = 0,
  'cancelled: a note to who was told, no more reminders');
-- someone added then removed before the "added" email went: nothing is sent at all
select pg_temp.ev('e4', jsonb_build_object('title','Quick','date',d5,'status','scheduled','attendees', jsonb_build_array(jsonb_build_object('kind','sub','ref','plumbco')))) from ids;
select pg_temp.ev('e4', data || '{"attendees":[]}') from public.hub_docs where path = 'projects/p57/events/e4';
select pg_temp.check((select count(*) from public.event_notices where event_path = 'projects/p57/events/e4' and status = 'queued') = 0, 'added then removed before sending: nothing sent');
-- a deleted event: "cancelled" keeps its title (the record is gone)
select pg_temp.ev('e5', jsonb_build_object('title','Tile delivery','date',d5,'status','scheduled','attendees', jsonb_build_array(jsonb_build_object('kind','sub','ref','plumbco')))) from ids;
select pg_temp.due_all(); set role service_role; select public.event_notices_done((select jsonb_agg(jsonb_build_object('id', x->>'id', 'ok', true)) from jsonb_array_elements(public.event_notices_claim(50)) x)); reset role;
delete from public.hub_docs where path = 'projects/p57/events/e5';
select pg_temp.due_all();
set role service_role;
create temp table c2 as select public.event_notices_claim(50) j;
reset role;
select pg_temp.check(exists (select 1 from c2, jsonb_array_elements(j) x where x->>'kind' = 'cancelled' and x->>'title' = 'Tile delivery'), 'deleted event: "cancelled" with its title ' || (select j::text from c2));

-- opted out / no email: closed as skipped, never sent
select pg_temp.ev('e6', jsonb_build_object('title','Skips','date',d5,'status','scheduled','attendees', jsonb_build_array(
  jsonb_build_object('kind','staff','ref','57000000-0000-0000-0000-0000000000a4'), jsonb_build_object('kind','sub','ref','quietco'),
  jsonb_build_object('kind','sub','ref','nomail'), jsonb_build_object('kind','staff','ref','57000000-0000-0000-0000-0000000000a6')))) from ids;
select pg_temp.due_all();
set role service_role;
create temp table c3 as select public.event_notices_claim(50) j;
reset role;
select pg_temp.check(not exists (select 1 from c3, jsonb_array_elements(j) x where x->>'title' = 'Skips'), 'opted out, no email, or not our staff: nothing sent');
select pg_temp.check((select count(*) from public.event_notices where event_path = 'projects/p57/events/e6' and kind = 'added' and status = 'skipped') = 4, 'they are closed as skipped with a reason');
-- limit: 5 a day per person per event
select pg_temp.ev('e7', jsonb_build_object('title','Busy','date',d5,'status','scheduled','attendees', jsonb_build_array(jsonb_build_object('kind','sub','ref','plumbco')))) from ids;
insert into public.event_notices (company_id, event_path, recipient_kind, recipient_ref, kind, send_at, status, sent_at)
  select c, 'projects/p57/events/e7', 'sub', 'plumbco', 'changed', now(), 'sent', now() from ids, generate_series(1, 5);
select pg_temp.due_all();
set role service_role; select public.event_notices_claim(50); reset role;
select pg_temp.check((select status from public.event_notices where event_path = 'projects/p57/events/e7' and kind = 'added') = 'skipped', 'limit: a 6th email in a day to one person for one event is skipped');

-- ---------- review fixes (independent reviewer, not Codex, 2026-12-17) ----------
-- a row claimed 15+ minutes ago and still "sending" goes back to the queue; one claimed just now is never handed out twice
select pg_temp.ev('e8', jsonb_build_object('title','Backlog','date',d5,'status','scheduled','attendees', jsonb_build_array(jsonb_build_object('kind','sub','ref','plumbco')))) from ids;
update public.event_notices set send_at = now() - interval '30 minutes' where event_path = 'projects/p57/events/e8' and kind = 'added';
set role service_role;
create temp table c8a as select public.event_notices_claim(50) j;
create temp table c8b as select public.event_notices_claim(50) j;
reset role;
select pg_temp.check((select count(*) from c8a, jsonb_array_elements(j) x where x->>'title' = 'Backlog') = 1
  and (select count(*) from c8b, jsonb_array_elements(j) x where x->>'title' = 'Backlog') = 0, 'an overdue row claimed once is not claimed again by an overlapping run');
update public.event_notices set sent_at = now() - interval '20 minutes' where event_path = 'projects/p57/events/e8' and kind = 'added';
set role service_role; create temp table c8c as select public.event_notices_claim(50) j; reset role;
select pg_temp.check((select count(*) from c8c, jsonb_array_elements(j) x where x->>'title' = 'Backlog') = 1, 'a row stuck sending for 15+ minutes is tried again');
-- a date typed into the past: no "Cancelled" email; put back in the future: "changed", not a second "added"
update public.event_notices set status = 'sent' where event_path = 'projects/p57/events/e8';
select pg_temp.ev('e8', jsonb_build_object('title','Backlog','date',(current_date - 1)::text,'status','scheduled','attendees', jsonb_build_array(jsonb_build_object('kind','sub','ref','plumbco')))) from ids;
select pg_temp.check(not exists (select 1 from public.event_notices where event_path = 'projects/p57/events/e8' and kind in ('cancelled', 'removed')), 'a date moved into the past is not emailed as cancelled');
select pg_temp.ev('e8', jsonb_build_object('title','Backlog','date',d5,'status','scheduled','attendees', jsonb_build_array(jsonb_build_object('kind','sub','ref','plumbco')))) from ids;
select pg_temp.check((select string_agg(kind, ',' order by kind) from public.event_notices where event_path = 'projects/p57/events/e8' and status = 'queued' and kind in ('added', 'changed')) = 'changed', 'back in the future: the person already told gets "changed", not "added" again');

-- ---------- attacks ----------
set role authenticated;
select pg_temp.login('57000000-0000-0000-0000-0000000000a1');
select pg_temp.check((select count(*) from public.event_notices) > 0, 'owner reads the queue');
select pg_temp.blocked($$insert into public.event_notices (company_id, event_path, recipient_kind, recipient_ref, kind, send_at) values ('57c00000-0000-0000-0000-000000000001','projects/p57/events/x','sub','plumbco','added',now())$$, 'owner: no direct insert');
select pg_temp.blocked($$update public.event_notices set status = 'queued' where true$$, 'owner: no direct update');
select pg_temp.blocked($$select public.event_notices_claim(50)$$, 'owner: cannot claim (service role only)');
select pg_temp.blocked($$select public.event_notices_done('[]')$$, 'owner: cannot report sends');
select pg_temp.login('57000000-0000-0000-0000-0000000000a3');
select pg_temp.check((select count(*) from public.event_notices) = 0, 'field staff read none of the queue');
select pg_temp.blocked($$select private.event_notices_sync()$$, 'field: no private functions');
select pg_temp.login('57000000-0000-0000-0000-0000000000a6');
select pg_temp.check((select count(*) from public.event_notices) = 0, 'another company reads none of ours');
set role anon;
select pg_temp.blocked($$select count(*) from public.event_notices$$, 'anon: no access');
select pg_temp.blocked($$select public.event_notices_claim(50)$$, 'anon: cannot claim');
reset role;

\o
select case when count(*) = 0 then 'ALL EVENT NOTICE TESTS PASSED' else 'FAILED: ' || string_agg(why, '; ') end from pg_temp.failures;
do $$ begin if exists (select 1 from pg_temp.failures) then raise exception 'event notice tests failed'; end if; end $$;
