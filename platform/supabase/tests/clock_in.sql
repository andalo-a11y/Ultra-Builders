-- Clock-in push reminder (0028): who gets the 8:00 am reminder (the selection logic, rehearsed at fixed times), the
-- company setting, and who can call what. Attack cases first.
\set ON_ERROR_STOP 1
set client_min_messages = warning;
create temp table failures (why text);
grant insert on failures to anon, authenticated, service_role;
create function pg_temp.login(u uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, false);
$$;
create function pg_temp.blocked(sql text, why text) returns void language plpgsql as $$
begin
  begin execute sql; raise exception 'ATTACK-SUCCEEDED';
  exception when others then if sqlerrm = 'ATTACK-SUCCEEDED' then insert into pg_temp.failures values (why); end if; end;
end $$;
create function pg_temp.allowed(sql text, why text) returns void language plpgsql as $$
begin execute sql; exception when others then insert into pg_temp.failures values (why || ' — ' || sqlerrm); end $$;
create function pg_temp.check(ok boolean, why text) returns void language plpgsql as $$
begin if not coalesce(ok, false) then insert into pg_temp.failures values (why); end if; end $$;
grant execute on all functions in schema pg_temp to anon, authenticated, service_role;
-- run the claim at a Denver wall-clock time; returns how many reminders and which languages (sorted)
create function pg_temp.claim(local timestamp) returns text language sql as $$
  select count(*) || ':' || coalesce(string_agg(lang, ',' order by lang), '') from private.push_claim_in(local at time zone 'America/Denver')
$$;
\o /dev/null

-- company C (Mon–Fri, default 8:00): owner O (c1), office F (c2), field A (c3, English), field B (c4, no language →
-- Spanish), field W (c5, clocks in early), field S (c8, stopped using the clock), field N (c9, never agreed to the notice).
-- company Y (Saturdays at 7:30): owner Z (c6), field Y1 (c7).
insert into auth.users (id, email) values
 ('93000000-0000-0000-0000-0000000000c1','o@ci.test'), ('93000000-0000-0000-0000-0000000000c2','f@ci.test'),
 ('93000000-0000-0000-0000-0000000000c3','a@ci.test'), ('93000000-0000-0000-0000-0000000000c4','b@ci.test'),
 ('93000000-0000-0000-0000-0000000000c5','w@ci.test'), ('93000000-0000-0000-0000-0000000000c6','z@ci.test'),
 ('93000000-0000-0000-0000-0000000000c7','y@ci.test'), ('93000000-0000-0000-0000-0000000000c8','s@ci.test'),
 ('93000000-0000-0000-0000-0000000000c9','n@ci.test');
insert into public.companies (id, name) values ('c1a00000-0000-0000-0000-000000000001','CI'), ('c1a00000-0000-0000-0000-000000000002','CY');
insert into public.company_members (company_id, user_id, role) values
 ('c1a00000-0000-0000-0000-000000000001','93000000-0000-0000-0000-0000000000c1','owner'),
 ('c1a00000-0000-0000-0000-000000000001','93000000-0000-0000-0000-0000000000c2','office'),
 ('c1a00000-0000-0000-0000-000000000001','93000000-0000-0000-0000-0000000000c3','field'),
 ('c1a00000-0000-0000-0000-000000000001','93000000-0000-0000-0000-0000000000c4','field'),
 ('c1a00000-0000-0000-0000-000000000001','93000000-0000-0000-0000-0000000000c5','field'),
 ('c1a00000-0000-0000-0000-000000000001','93000000-0000-0000-0000-0000000000c8','field'),
 ('c1a00000-0000-0000-0000-000000000001','93000000-0000-0000-0000-0000000000c9','field'),
 ('c1a00000-0000-0000-0000-000000000002','93000000-0000-0000-0000-0000000000c6','owner'),
 ('c1a00000-0000-0000-0000-000000000002','93000000-0000-0000-0000-0000000000c7','field');
update public.profiles set lang = 'en' where id = '93000000-0000-0000-0000-0000000000c3';
update public.profiles set lang = null where id = '93000000-0000-0000-0000-0000000000c4';
-- everyone turned reminders on (one device each; A has two phones)
insert into public.push_subscriptions (user_id, endpoint, p256dh, auth)
select u, 'https://fcm.googleapis.com/fcm/send/ci' || right(u::text, 2), repeat('B', 87), repeat('a', 22)
  from unnest(array['93000000-0000-0000-0000-0000000000c1','93000000-0000-0000-0000-0000000000c3','93000000-0000-0000-0000-0000000000c4',
                    '93000000-0000-0000-0000-0000000000c5','93000000-0000-0000-0000-0000000000c7','93000000-0000-0000-0000-0000000000c8',
                    '93000000-0000-0000-0000-0000000000c9']::uuid[]) u;
insert into public.push_subscriptions (user_id, endpoint, p256dh, auth)
  values ('93000000-0000-0000-0000-0000000000c3', 'https://web.push.apple.com/ciA2', repeat('B', 87), repeat('a', 22));
-- time-clock use: agreed to the notice and clocked in on Fri 2026-12-11 (S last clocked in 20 days before)
insert into public.time_consents (company_id, user_id, notice)
select 'c1a00000-0000-0000-0000-000000000001', u, 'notice' from unnest(array['93000000-0000-0000-0000-0000000000c3','93000000-0000-0000-0000-0000000000c4',
  '93000000-0000-0000-0000-0000000000c5','93000000-0000-0000-0000-0000000000c8']::uuid[]) u;
insert into public.time_consents (company_id, user_id, notice) values ('c1a00000-0000-0000-0000-000000000002','93000000-0000-0000-0000-0000000000c7','notice');
insert into public.time_entries (company_id, user_id, project_ref, clock_in, clock_out)
select 'c1a00000-0000-0000-0000-000000000001', u, 'p1', '2026-12-11 08:00 America/Denver', '2026-12-11 16:00 America/Denver'
  from unnest(array['93000000-0000-0000-0000-0000000000c3','93000000-0000-0000-0000-0000000000c4','93000000-0000-0000-0000-0000000000c5',
                    '93000000-0000-0000-0000-0000000000c9']::uuid[]) u;
insert into public.time_entries (company_id, user_id, project_ref, clock_in, clock_out) values
 ('c1a00000-0000-0000-0000-000000000001','93000000-0000-0000-0000-0000000000c8','p1','2026-11-24 08:00 America/Denver','2026-11-24 16:00 America/Denver'),
 ('c1a00000-0000-0000-0000-000000000002','93000000-0000-0000-0000-0000000000c7','q1','2026-12-11 08:00 America/Denver','2026-12-11 16:00 America/Denver'),
 -- W clocked in at 7:45 on Monday 2026-12-14 and is still on shift
 ('c1a00000-0000-0000-0000-000000000001','93000000-0000-0000-0000-0000000000c5','p1','2026-12-14 07:45 America/Denver', null);
insert into public.time_reminder_settings (company_id, clock_in_at, work_days) values ('c1a00000-0000-0000-0000-000000000002', '07:30', '{6}');

-- ===== who can call what =====
set role anon;
select pg_temp.blocked($q$select * from public.push_claim_clock_in()$q$, 'anon ran the clock-in sender');
select pg_temp.blocked($q$select public.time_reminders_set('c1a00000-0000-0000-0000-000000000001', false, '08:00', '{1}')$q$, 'anon changed the setting');
select pg_temp.blocked($q$select count(*) from public.time_reminder_settings$q$, 'anon read the setting');
reset role;
set role authenticated; select pg_temp.login('93000000-0000-0000-0000-0000000000c3');   -- field
select pg_temp.blocked($q$select * from public.push_claim_clock_in()$q$, 'worker ran the clock-in sender');
select pg_temp.blocked($q$select * from private.push_claim_in(now())$q$, 'worker ran the private claim');
select pg_temp.blocked($q$select public.time_reminders_set('c1a00000-0000-0000-0000-000000000001', false, '08:00', '{1}')$q$, 'field changed the setting');
select pg_temp.blocked($q$select count(*) from public.time_clock_in_reminders$q$, 'worker read the reminder log');
select pg_temp.blocked($q$insert into public.time_reminder_settings (company_id) values ('c1a00000-0000-0000-0000-000000000001')$q$, 'direct settings insert');
select pg_temp.check((select count(*) from public.time_reminder_settings) = 0, 'field sees another company''s setting');
reset role;
set role authenticated; select pg_temp.login('93000000-0000-0000-0000-0000000000c6');   -- owner of Y
select pg_temp.blocked($q$select public.time_reminders_set('c1a00000-0000-0000-0000-000000000001', false, '08:00', '{1}')$q$, 'other company changed C''s setting');
select pg_temp.check((select count(*) from public.time_reminder_settings) = 1, 'Y owner does not see exactly its own setting');
select pg_temp.blocked($q$select public.time_reminders_set('c1a00000-0000-0000-0000-000000000002', true, '23:00', '{1}')$q$, 'reminder at 11 pm accepted');
select pg_temp.blocked($q$select public.time_reminders_set('c1a00000-0000-0000-0000-000000000002', true, '08:00', '{7}')$q$, 'day 7 accepted');
select pg_temp.blocked($q$select public.time_reminders_set('c1a00000-0000-0000-0000-000000000002', true, null, '{1}')$q$, 'no time accepted');
reset role;
set role service_role;
select pg_temp.allowed($q$select * from public.push_claim_clock_in()$q$, 'the sender (service role) could not run the claim');
reset role;
delete from public.time_clock_in_reminders;

-- ===== selection, Monday 2026-12-14 (C: Mon–Fri at 8:00) =====
select pg_temp.check(pg_temp.claim('2026-12-14 07:59') = '0:', '7:59 am: sent before the time');
-- 8:00: A (English, both phones) and B (Spanish). Not the owner (doesn't use the clock), not W (already clocked in),
-- not S (no clock-in in 14 days), not N (never agreed to the location notice), not Y1 (Y works Saturdays only).
select pg_temp.check(pg_temp.claim('2026-12-14 08:00') = '3:en,en,es', '8:00 am: wrong people or languages — ' || coalesce((select string_agg(user_id::text, ',') from public.time_clock_in_reminders), 'none'));
select pg_temp.check((select count(*) from public.time_clock_in_reminders where day = '2026-12-14') = 2, '8:00 am: log does not hold A and B');
select pg_temp.check(pg_temp.claim('2026-12-14 08:05') = '0:', '8:05 am: a second reminder the same day');
-- a run that comes late still sends, but not past 9:30
delete from public.time_clock_in_reminders;
select pg_temp.check(pg_temp.claim('2026-12-14 09:29') = '3:en,en,es', '9:29 am: a late run sent nothing');
delete from public.time_clock_in_reminders;
select pg_temp.check(pg_temp.claim('2026-12-14 09:31') = '0:', '9:31 am: sent long after the time');
-- B clocks in at 8:10: only A is reminded after that
insert into public.time_entries (company_id, user_id, project_ref, clock_in, clock_out)
  values ('c1a00000-0000-0000-0000-000000000001','93000000-0000-0000-0000-0000000000c4','p1','2026-12-14 07:50 America/Denver','2026-12-14 07:55 America/Denver');
select pg_temp.check(pg_temp.claim('2026-12-14 08:15') = '2:en,en', 'someone who clocked in (and out) today was reminded');

-- ===== weekends and the company setting =====
select pg_temp.check(pg_temp.claim('2026-12-12 08:00') = '1:es' and not exists (select 1 from public.time_clock_in_reminders where day = '2026-12-12' and company_id = 'c1a00000-0000-0000-0000-000000000001'), 'Saturday 8:00: C reminded on a day off (only Y''s worker is due)');
select pg_temp.check(pg_temp.claim('2026-12-19 07:35') = '1:es', 'Saturday 7:35: Y''s worker not reminded at Y''s time');
set role authenticated; select pg_temp.login('93000000-0000-0000-0000-0000000000c2');   -- office (a manager) changes C to 7:00, Mon–Sat
select pg_temp.allowed($q$select public.time_reminders_set('c1a00000-0000-0000-0000-000000000001', true, '07:00', '{1,2,3,4,5,6,6}')$q$, 'office could not change the setting');
select pg_temp.check((select work_days from public.time_reminder_settings where company_id = 'c1a00000-0000-0000-0000-000000000001') = '{1,2,3,4,5,6}', 'work days not cleaned up');
reset role;
select pg_temp.check(pg_temp.claim('2026-12-19 07:00') = '3:en,en,es', 'Saturday 7:00 after the change: not sent');
set role authenticated; select pg_temp.login('93000000-0000-0000-0000-0000000000c1');   -- owner turns it off
select pg_temp.allowed($q$select public.time_reminders_set('c1a00000-0000-0000-0000-000000000001', false, '07:00', '{1,2,3,4,5}')$q$, 'owner could not turn it off');
reset role;
select pg_temp.check(pg_temp.claim('2026-12-15 07:05') = '0:', 'sent while the company turned it off');

-- ===== retention: the log keeps 30 days =====
insert into public.time_clock_in_reminders (user_id, day, company_id) values ('93000000-0000-0000-0000-0000000000c3', '2026-10-01', 'c1a00000-0000-0000-0000-000000000001');
select pg_temp.claim('2026-12-15 07:05');
select pg_temp.check(not exists (select 1 from public.time_clock_in_reminders where day = '2026-10-01'), 'reminder log kept past 30 days');

\o
select case when count(*) = 0 then 'ALL CLOCK-IN REMINDER TESTS PASSED' else 'FAILED: ' || string_agg(why, '; ') end from pg_temp.failures;
do $$ begin if exists (select 1 from pg_temp.failures) then raise exception 'clock-in reminder tests failed'; end if; end $$;
