-- Event invites, Codex review round 7 (0058): a retry is rebuilt from what is true now (address, time, place) and is closed
-- when the person opted out, was taken off, the event was cancelled, moved past the reminder, or a newer invite exists
-- (R7-05); an unchanged retry hands out exactly the same content, so the sender's key matches; one-at-a-time claims skip
-- closed rows (R7-06); a refused email is closed with its reason (R7-04). Made-up data; runs after event_notices_r6.sql.
\set ON_ERROR_STOP 1
set client_min_messages = warning;
create temp table failures (why text);
create function pg_temp.check(ok boolean, why text) returns void language plpgsql as $$
begin if not coalesce(ok, false) then insert into pg_temp.failures values (why); end if; end $$;
\o /dev/null
\set c '''59c00000-0000-0000-0000-000000000001'''
\set y '''59c00000-0000-0000-0000-000000000002'''
insert into public.companies (id, name) values (:c, 'C59'), (:y, 'Y59');
-- nothing left over from the other suites is due while this one runs
update public.event_notices set send_at = now() + interval '30 days' where status = 'queued';
create function pg_temp.put(co uuid, p text, j jsonb) returns void language sql as $$
  insert into public.hub_docs (company_id, path, parent, doc_id, data, money) values (co, p, regexp_replace(p, '/[^/]+$', ''), regexp_replace(p, '^.*/', ''), j, false)
  on conflict (company_id, path) do update set data = excluded.data $$;
create function pg_temp.sub(co uuid, r text, addr text, off boolean default false) returns void language sql as $$
  select pg_temp.put(co, 'subs/' || r, jsonb_build_object('name', r, 'noEventEmails', off, 'emails', jsonb_build_array(jsonb_build_object('address', addr)))) $$;
create function pg_temp.day(n int) returns text language sql as $$ select ((now() at time zone 'America/Denver')::date + n)::text $$;
create function pg_temp.ev(co uuid, id text, refs text[], x jsonb default '{}') returns void language sql as $$
  select pg_temp.put(co, 'projects/p59/events/' || id, jsonb_build_object('title', id, 'date', pg_temp.day(5), 'time', '09:00', 'status', 'scheduled',
    'attendees', (select coalesce(jsonb_agg(jsonb_build_object('kind', 'sub', 'ref', r)), '[]') from unnest(refs) r)) || x) $$;
create function pg_temp.due(i text, k text) returns void language sql as $$
  update public.event_notices set send_at = now() - interval '1 second' where event_path = 'projects/p59/events/' || i and kind = k and status = 'queued' $$;
create function pg_temp.claim(n int default 1) returns jsonb language plpgsql as $$
declare j jsonb; begin set local role service_role; j := public.event_notices_claim(n); reset role; return j; end $$;
create function pg_temp.done(id bigint, x jsonb) returns void language plpgsql as $$
begin set local role service_role; perform public.event_notices_done(jsonb_build_array(jsonb_build_object('id', id) || x)); reset role; end $$;
create function pg_temp.fail_due(id bigint) returns void language plpgsql as $$   -- the try failed; 10 minutes later
begin perform pg_temp.done(id, '{"ok": false, "error": "network: lost"}'); update public.event_notices n set send_at = now() - interval '1 second' where n.id = fail_due.id; end $$;
create function pg_temp.st(i text, k text) returns text language sql as $$ select status || ': ' || coalesce(error, '') from public.event_notices where event_path = 'projects/p59/events/' || i and kind = k order by id limit 1 $$;
select pg_temp.put(c, 'projects/p59', '{"name":"59 Example Rd","address":"59 Example Rd"}') from (values (:c::uuid), (:y::uuid)) v(c);
select pg_temp.sub(:c, 'a59', 'a@old.test'); select pg_temp.sub(:y, 'a59', 'other@company.test');
create temp table got (step text, j jsonb);

-- ---------- R7-06: one at a time, and a closed row on the way doesn't hide the next one ----------
select pg_temp.put(:c, 'subs/none', '{"name":"No Email"}'); select pg_temp.ev(:c, 'one', array['none', 'a59']);
select pg_temp.due('one', 'added'); update public.event_notices set send_at = now() - interval '1 minute' where event_path = 'projects/p59/events/one' and kind = 'added' and recipient_ref = 'none';
insert into got select 'one', pg_temp.claim(1);
select pg_temp.check((select jsonb_array_length(j) = 1 and j->0->>'to' = 'a@old.test' from got where step = 'one'), 'R7-06: claim(1) closes the row with no email and hands out the next: ' || (select j::text from got where step = 'one'));
select pg_temp.done((select (j->0->>'id')::bigint from got where step = 'one'), '{"ok": true}');

-- ---------- R7-05: unchanged → exactly the same content on the retry; changed → what is true now, to the current address ----------
select pg_temp.ev(:c, 'same', array['a59']); select pg_temp.due('same', 'added'); insert into got select 's1', pg_temp.claim();
select pg_temp.fail_due((select (j->0->>'id')::bigint from got where step = 's1')); insert into got select 's2', pg_temp.claim();
select pg_temp.check((select jsonb_array_length(a.j) = 1 and a.j = b.j from got a, got b where a.step = 's1' and b.step = 's2'), 'R7-05: an unchanged retry hands out the same content (same key)');
-- its result never came back: 16 minutes later it is handed out again, still the same content
update public.event_notices set sent_at = now() - interval '16 minutes' where event_path = 'projects/p59/events/same' and kind = 'added'; insert into got select 's3', pg_temp.claim();
select pg_temp.check((select a.j = b.j from got a, got b where a.step = 's1' and b.step = 's3'), 'R7-06: a lost result: handed out again with the same content');
select pg_temp.done((select (j->0->>'id')::bigint from got where step = 's1'), '{"ok": true}');

select pg_temp.ev(:c, 'chg', array['a59']); select pg_temp.due('chg', 'added'); insert into got select 'c1', pg_temp.claim();
select pg_temp.sub(:c, 'a59', 'a@new.test'); select pg_temp.ev(:c, 'chg', array['a59'], '{"title":"New title","location":"New place"}'); select pg_temp.put(:c, 'projects/p59', '{"name":"59 Example Rd","address":"60 New Rd"}');
select pg_temp.fail_due((select (j->0->>'id')::bigint from got where step = 'c1')); insert into got select 'c2', pg_temp.claim();
select pg_temp.check((select j->0->>'to' = 'a@new.test' and j->0->>'title' = 'New title' and j->0->>'location' = 'New place' and j->0->>'address' = '60 New Rd' and not j::text ~ 'a@old|other@company' from got where step = 'c2'),
  'R7-05: a retry carries the current address, title and place, from its own company: ' || (select j::text from got where step = 'c2'));
select pg_temp.check((select a.j->0->>'stamp' ~ '^\d{8}T\d{6}Z$' and a.j->0->>'stamp' = b.j->0->>'stamp' from got a, got b where a.step = 'c1' and b.step = 'c2'), 'R7-05: the calendar stamp stays the notice''s own');
select pg_temp.done((select (j->0->>'id')::bigint from got where step = 'c1'), '{"ok": true}');

-- ---------- R7-05: checked again before every retry ----------
create function pg_temp.first_try(i text) returns void language plpgsql as $$
declare x bigint; begin perform pg_temp.ev('59c00000-0000-0000-0000-000000000001', i, array['a59']); perform pg_temp.due(i, 'added'); x := (pg_temp.claim()->0->>'id')::bigint;
  if x is null then insert into pg_temp.failures values ('setup: ' || i || ' was not claimed'); end if; perform pg_temp.fail_due(x); end $$;
create function pg_temp.closed(i text, k text, want text) returns void language plpgsql as $$
declare j jsonb := pg_temp.claim(200); begin
  perform pg_temp.check(not exists (select 1 from jsonb_array_elements(j) e where e->>'kind' = k and (e->>'id')::bigint in (select id from public.event_notices where event_path = 'projects/p59/events/' || i and kind = k order by id limit 1)), 'R7-05 ' || i || ': not handed out');
  perform pg_temp.check(pg_temp.st(i, k) ~ want, 'R7-05 ' || i || ': ' || coalesce(pg_temp.st(i, k), 'no row')); end $$;
select pg_temp.first_try('optout'); select pg_temp.sub(:c, 'a59', 'a@new.test', true); select pg_temp.closed('optout', 'added', '^skipped: .*opted out'); select pg_temp.sub(:c, 'a59', 'a@new.test');
select pg_temp.first_try('noaddr'); select pg_temp.put(:c, 'subs/a59', '{"name":"a59"}'); select pg_temp.closed('noaddr', 'added', '^skipped: no email'); select pg_temp.sub(:c, 'a59', 'a@new.test');
select pg_temp.first_try('gone'); select pg_temp.ev(:c, 'gone', array[]::text[]);
select pg_temp.check(pg_temp.st('gone', 'added') is null or pg_temp.st('gone', 'added') !~ '^queued', 'R7-05 gone: taken off while waiting, nothing left to send');
-- cancelled / taken off while the try was still running (the row is "sending", so the trigger leaves it)
do $$ declare x bigint; i text; begin foreach i in array array['cancel', 'offlist'] loop
  perform pg_temp.ev('59c00000-0000-0000-0000-000000000001', i, array['a59']); perform pg_temp.due(i, 'added'); x := (pg_temp.claim()->0->>'id')::bigint;
  perform pg_temp.ev('59c00000-0000-0000-0000-000000000001', i, case when i = 'offlist' then array[]::text[] else array['a59'] end, case when i = 'cancel' then '{"status":"cancelled"}' else '{}' end::jsonb);
  perform pg_temp.fail_due(x); end loop; end $$;
select pg_temp.closed('cancel', 'added', '^skipped: event no longer ahead'); select pg_temp.check(pg_temp.st('offlist', 'added') ~ '^skipped: no longer on the event', 'R7-05 offlist: ' || pg_temp.st('offlist', 'added'));
-- the event moved while "added" was being sent: one email ("changed"), not two
do $$ declare x bigint; begin perform pg_temp.ev('59c00000-0000-0000-0000-000000000001', 'moved', array['a59']); perform pg_temp.due('moved', 'added'); x := (pg_temp.claim()->0->>'id')::bigint;
  perform pg_temp.ev('59c00000-0000-0000-0000-000000000001', 'moved', array['a59'], '{"time":"11:00"}'); perform pg_temp.fail_due(x); perform pg_temp.due('moved', 'changed'); end $$;
insert into got select 'moved', pg_temp.claim(200);
select pg_temp.check((select count(*) = 1 and min(e->>'kind') = 'changed' and min(e->>'time') = '11:00' from got, jsonb_array_elements(j) e where step = 'moved' and e->>'title' = 'moved'), 'R7-05 moved: only the newer invite goes: ' || (select j::text from got where step = 'moved'));
select pg_temp.check(pg_temp.st('moved', 'added') ~ '^skipped: superseded', 'R7-05 moved: ' || pg_temp.st('moved', 'added'));

-- ---------- R7-05: a reminder that the event's current date no longer fits ----------
create function pg_temp.remind(i text, k text, x0 jsonb, x1 jsonb) returns jsonb language plpgsql as $$   -- due, first try running, the event changes to x1, the try fails, claimed again
declare x bigint; j jsonb; c uuid := '59c00000-0000-0000-0000-000000000001'; begin
  perform pg_temp.ev(c, i, array['a59'], x0); update public.event_notices set status = 'sent', sent_at = now() - interval '2 days' where event_path = 'projects/p59/events/' || i and kind = 'added';
  delete from public.event_notices where event_path = 'projects/p59/events/' || i and status = 'queued';
  insert into public.event_notices (company_id, event_path, recipient_kind, recipient_ref, kind, send_at) values (c, 'projects/p59/events/' || i, 'sub', 'a59', k, now() - interval '1 minute');
  j := pg_temp.claim(); x := (j->0->>'id')::bigint; if x is null then insert into pg_temp.failures values ('setup: ' || i || ' reminder not claimed: ' || pg_temp.st(i, k)); return '[]'; end if;
  if x1 is not null then perform pg_temp.ev(c, i, array['a59'], x1); end if; perform pg_temp.fail_due(x); return pg_temp.claim(); end $$;
create temp table soon as select to_char(t, 'YYYY-MM-DD') d, to_char(t, 'HH24:MI') h from (select (now() + interval '55 minutes') at time zone 'America/Denver' t) q;
select pg_temp.check(jsonb_array_length(pg_temp.remind('d0', 'day_before', jsonb_build_object('date', pg_temp.day(1)), null)) = 1, 'control: an unchanged "tomorrow" reminder is retried');
select pg_temp.check(jsonb_array_length(pg_temp.remind('m0', 'morning', jsonb_build_object('date', pg_temp.day(0), 'time', ''), null)) = 1, 'control: an unchanged "today" reminder is retried');
select pg_temp.check(jsonb_array_length(pg_temp.remind('h0', 'hour_before', jsonb_build_object('date', d, 'time', h), null)) = 1, 'control: an unchanged "in 1 hour" reminder is retried') from soon;
update public.event_notices set status = 'sent', sent_at = now() where status = 'sending' and company_id = :c;
select pg_temp.check(jsonb_array_length(pg_temp.remind('d1', 'day_before', jsonb_build_object('date', pg_temp.day(1)), jsonb_build_object('date', pg_temp.day(8)))) = 0, 'R7-05: "tomorrow" is not sent for an event moved a week');
select pg_temp.check(jsonb_array_length(pg_temp.remind('m1', 'morning', jsonb_build_object('date', pg_temp.day(0), 'time', ''), jsonb_build_object('date', pg_temp.day(3), 'time', ''))) = 0, 'R7-05: "today" is not sent for an event moved 3 days');
select pg_temp.check(jsonb_array_length(pg_temp.remind('h1', 'hour_before', jsonb_build_object('date', d, 'time', h), jsonb_build_object('date', pg_temp.day(2), 'time', h))) = 0, 'R7-05: "in 1 hour" is not sent for an event moved 2 days') from soon;
select pg_temp.check((select count(*) from public.event_notices where event_path ~ '/(d1|m1|h1)$' and status = 'skipped' and error ~ 'the event moved') = 3, 'R7-05: the moved reminders are closed with the reason');

-- ---------- R7-04: refused for good; our account's limit; an unconfirmed try that got too old ----------
do $$ declare x bigint; begin perform pg_temp.ev('59c00000-0000-0000-0000-000000000001', 'final', array['a59']); perform pg_temp.due('final', 'added'); x := (pg_temp.claim()->0->>'id')::bigint;
  perform pg_temp.done(x, '{"ok": false, "final": true, "error": "resend 422 validation_error: bad"}'); end $$;
select pg_temp.check(pg_temp.st('final', 'added') = 'failed: resend 422 validation_error: bad', 'R7-04: refused for good: closed at the first try, with the reason: ' || pg_temp.st('final', 'added'));
do $$ declare x bigint; begin perform pg_temp.ev('59c00000-0000-0000-0000-000000000001', 'quota', array['a59']); perform pg_temp.due('quota', 'added');
  for i in 1..6 loop x := (pg_temp.claim()->0->>'id')::bigint; perform pg_temp.done(x, '{"ok": false, "requeue": true, "error": "resend 429 daily_quota_exceeded"}'); perform pg_temp.due('quota', 'added'); end loop; end $$;
select pg_temp.check(pg_temp.st('quota', 'added') ~ '^queued: resend 429', 'R7-04: our quota does not use up the notice''s tries: ' || pg_temp.st('quota', 'added'));
update public.event_notices set created_at = now() - interval '73 hours' where event_path = 'projects/p59/events/quota' and kind = 'added';
select pg_temp.closed('quota', 'added', '^failed: gave up after 3 days: resend 429');
select pg_temp.first_try('old'); update public.event_notices set send_at = now() - interval '24 hours' where event_path = 'projects/p59/events/old' and kind = 'added';
select pg_temp.closed('old', 'added', '^failed: last try too long ago');
do $$ begin perform pg_temp.ev('59c00000-0000-0000-0000-000000000001', 'stuck', array['a59']); perform pg_temp.due('stuck', 'added'); perform pg_temp.claim();
  update public.event_notices set sent_at = now() - interval '30 hours' where event_path = 'projects/p59/events/stuck' and kind = 'added'; end $$;
select pg_temp.closed('stuck', 'added', '^failed: last try too long ago');

-- ---------- an invite or cancel note is never lost ----------
-- both sends fail, "added" is closed for the newer "changed", then the event moves again: still one invite, with the last time
do $$ declare x bigint; y bigint; c uuid := '59c00000-0000-0000-0000-000000000001'; begin
  perform pg_temp.ev(c, 'twice', array['a59']); perform pg_temp.due('twice', 'added'); x := (pg_temp.claim()->0->>'id')::bigint;
  perform pg_temp.ev(c, 'twice', array['a59'], '{"time":"11:00"}'); perform pg_temp.fail_due(x); perform pg_temp.claim(200);
  perform pg_temp.ev(c, 'twice', array['a59'], '{"time":"13:00"}'); perform pg_temp.due('twice', 'changed'); end $$;
select pg_temp.check((select count(*) from public.event_notices where event_path like '%/twice' and kind in ('added', 'changed') and status = 'queued') = 1, 'moved twice while sending failed: one invite is still waiting');
-- the same when the first try was handed back untried (our quota)
do $$ declare x bigint; c uuid := '59c00000-0000-0000-0000-000000000001'; begin
  perform pg_temp.ev(c, 'twiceq', array['a59']); perform pg_temp.due('twiceq', 'added'); x := (select (e->>'id')::bigint from jsonb_array_elements(pg_temp.claim(200)) e where e->>'title' = 'twiceq');
  perform pg_temp.ev(c, 'twiceq', array['a59'], '{"time":"11:00"}'); perform pg_temp.done(x, '{"ok": false, "requeue": true, "error": "resend 429 daily_quota_exceeded"}'); perform pg_temp.claim(200);
  perform pg_temp.ev(c, 'twiceq', array['a59'], '{"time":"13:00"}'); end $$;
select pg_temp.check((select count(*) from public.event_notices where event_path like '%/twiceq' and kind in ('added', 'changed') and status = 'queued') = 1, 'moved twice around a quota stop: one invite is still waiting');
-- accepted but the answer was lost, then cancelled / taken off: the person is told
do $$ declare i text; begin foreach i in array array['lostc', 'lostr', 'untried'] loop
  perform pg_temp.ev('59c00000-0000-0000-0000-000000000001', i, array['a59']);
  if i <> 'untried' then perform pg_temp.first_try(i); end if;
  perform pg_temp.ev('59c00000-0000-0000-0000-000000000001', i, case when i = 'lostr' then array[]::text[] else array['a59'] end, case when i = 'lostr' then '{}' else '{"status":"cancelled"}' end::jsonb); end loop; end $$;
select pg_temp.check((select string_agg(regexp_replace(event_path, '.*/', '') || ':' || kind, ',' order by event_path) from public.event_notices where event_path ~ '/(lostc|lostr|untried)$' and status = 'queued') = 'lostc:cancelled,lostr:removed', 'a maybe-delivered invite gets its cancel note; one never tried does not');
-- an unknown try followed by a quota stop, or by the company's daily limit, doesn't restart the 11-hour clock
select pg_temp.first_try('clock'); update public.event_notices set send_at = now() - interval '10 hours' where event_path like '%/clock' and kind = 'added';
do $$ declare j jsonb := pg_temp.claim(200); begin perform pg_temp.done((select (e->>'id')::bigint from jsonb_array_elements(j) e where e->>'title' = 'clock' and e->>'kind' = 'added'), '{"ok": false, "requeue": true, "error": "resend 429 daily_quota_exceeded"}'); end $$;
select pg_temp.check((select status = 'queued' and attempts = 1 and send_at < now() - interval '9 hours' from public.event_notices where event_path like '%/clock' and kind = 'added'), 'a quota stop keeps the time of the last real try');

-- ---------- nothing about the email or the address is kept, and only the sender can claim or report ----------
select pg_temp.check(not exists (select 1 from public.event_notices n where n.company_id in (:c, :y) and to_jsonb(n)::text like '%@%'), 'no email address in the queue');
select pg_temp.check(not has_function_privilege('authenticated', 'public.event_notices_claim(int)', 'execute') and not has_function_privilege('anon', 'public.event_notices_claim(int)', 'execute')
  and not has_function_privilege('authenticated', 'public.event_notices_done(jsonb)', 'execute') and not has_function_privilege('anon', 'public.event_notices_done(jsonb)', 'execute'), 'signed-in and signed-out visitors can not claim or report');

\o
select case when count(*) = 0 then 'ALL EVENT NOTICE R7 TESTS PASSED' else 'FAILED: ' || string_agg(why, E'\n  ') end from pg_temp.failures;
do $$ begin if exists (select 1 from pg_temp.failures) then raise exception 'event notice R7 tests failed'; end if; end $$;
