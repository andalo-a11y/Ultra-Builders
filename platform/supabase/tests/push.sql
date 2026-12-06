-- Clock-out push reminders (0010): who can see or change a person's push subscription, and the 5:30 pm rehearsal.
-- Attack cases first.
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
\o /dev/null

-- company C: owner O (a1), office F (a2), workers A (a3) and B (a4), worker W (a5, will leave); company Y: owner Z (a6); N (a7) in no company
insert into auth.users (id, email) values
 ('90000000-0000-0000-0000-0000000000a1','o@p.test'), ('90000000-0000-0000-0000-0000000000a2','f@p.test'), ('90000000-0000-0000-0000-0000000000a3','a@p.test'), ('90000000-0000-0000-0000-0000000000a4','b@p.test'),
 ('90000000-0000-0000-0000-0000000000a5','w@p.test'), ('90000000-0000-0000-0000-0000000000a6','z@p.test'), ('90000000-0000-0000-0000-0000000000a7','n@p.test');
insert into public.companies (id, name) values ('9c000000-0000-0000-0000-000000000001','PC'), ('9c000000-0000-0000-0000-000000000002','PY');
insert into public.company_members (company_id, user_id, role) values
 ('9c000000-0000-0000-0000-000000000001','90000000-0000-0000-0000-0000000000a1','owner'), ('9c000000-0000-0000-0000-000000000001','90000000-0000-0000-0000-0000000000a2','office'), ('9c000000-0000-0000-0000-000000000001','90000000-0000-0000-0000-0000000000a3','field'), ('9c000000-0000-0000-0000-000000000001','90000000-0000-0000-0000-0000000000a4','field'), ('9c000000-0000-0000-0000-000000000001','90000000-0000-0000-0000-0000000000a5','field'), ('9c000000-0000-0000-0000-000000000002','90000000-0000-0000-0000-0000000000a6','owner');
update public.profiles set lang = 'en' where id = '90000000-0000-0000-0000-0000000000a3';

-- ===== signed out =====
set role anon;
select pg_temp.blocked($q$select public.push_subscribe('https://fcm.googleapis.com/fcm/send/aaa111','Bxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx','aaaaaaaaaaaaaaaaaaaaaa','Test phone')$q$, 'anon subscribed');
select pg_temp.blocked($q$select count(*) from public.push_subscriptions$q$, 'anon read subscriptions');
select pg_temp.blocked($q$select * from public.push_claim_due()$q$, 'anon ran the sender');
reset role;

-- ===== worker A turns reminders on =====
set role authenticated; select pg_temp.login('90000000-0000-0000-0000-0000000000a3');
select pg_temp.allowed($q$select public.push_subscribe('https://fcm.googleapis.com/fcm/send/aaa111','Bxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx','aaaaaaaaaaaaaaaaaaaaaa','Test phone')$q$, 'worker could not turn reminders on');
select pg_temp.allowed($q$select public.push_subscribe('https://fcm.googleapis.com/fcm/send/aaa111','Bxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx','aaaaaaaaaaaaaaaaaaaaaa','Test phone')$q$, 'same device twice failed');
select pg_temp.check((select count(*) from public.push_subscriptions) = 1, 'worker does not see exactly own one device');
select pg_temp.check((select device from public.push_subscriptions) = 'Test phone', 'device label not saved');
-- bad input
select pg_temp.blocked($q$select public.push_subscribe('https://evil.example.com/x','Bxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx','aaaaaaaaaaaaaaaaaaaaaa','x')$q$, 'non-push-service endpoint accepted');
select pg_temp.blocked($q$select public.push_subscribe('http://fcm.googleapis.com/fcm/send/x','Bxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx','aaaaaaaaaaaaaaaaaaaaaa','x')$q$, 'plain http endpoint accepted');
select pg_temp.blocked($q$select public.push_subscribe('https://fcm.googleapis.com.evil.com/x','Bxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx','aaaaaaaaaaaaaaaaaaaaaa','x')$q$, 'look-alike push host accepted');
select pg_temp.blocked($q$select public.push_subscribe('https://web.push.apple.com/QWxpY2U','short','aaaaaaaaaaaaaaaaaaaaaa','x')$q$, 'bad key accepted');
select pg_temp.blocked($q$select public.push_subscribe('https://web.push.apple.com/QWxpY2U','Bxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx','aaaaaaaaaaaaaaaaaaaaaa',repeat('x',61))$q$, 'device label over 60 accepted');
-- the secret parts can't be read back, even by their owner, and nothing can be written directly
select pg_temp.blocked($q$select endpoint from public.push_subscriptions$q$, 'endpoint readable through the API');
select pg_temp.blocked($q$select auth from public.push_subscriptions$q$, 'auth secret readable through the API');
select pg_temp.blocked($q$insert into public.push_subscriptions (user_id, endpoint, p256dh, auth) values ('90000000-0000-0000-0000-0000000000a4','https://web.push.apple.com/QWxpY2U','Bxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx','aaaaaaaaaaaaaaaaaaaaaa')$q$, 'direct insert (spoofed owner)');
select pg_temp.blocked($q$update public.push_subscriptions set device = 'x'$q$, 'direct update');
select pg_temp.blocked($q$delete from public.push_subscriptions$q$, 'direct delete');
select pg_temp.blocked($q$select * from public.push_claim_due()$q$, 'worker ran the sender');
select pg_temp.blocked($q$select public.push_drop(array['https://fcm.googleapis.com/fcm/send/aaa111'])$q$, 'worker ran push_drop');
select pg_temp.blocked($q$select * from private.push_claim(now())$q$, 'worker ran the private claim');
select pg_temp.blocked($q$update public.time_entries set reminded_at = now()$q$, 'worker wrote reminded_at');

-- ===== coworker, managers, other company: see nothing, remove nothing =====
select pg_temp.login('90000000-0000-0000-0000-0000000000a4');
select pg_temp.check((select count(*) from public.push_subscriptions) = 0, 'coworker sees someone else''s device');
select pg_temp.allowed($q$select public.push_unsubscribe('https://fcm.googleapis.com/fcm/send/aaa111')$q$, 'unsubscribe call failed');
select pg_temp.login('90000000-0000-0000-0000-0000000000a1');
select pg_temp.check((select count(*) from public.push_subscriptions) = 0, 'owner sees a worker''s device');
select pg_temp.allowed($q$select public.push_unsubscribe(null)$q$, 'owner unsubscribe-all failed');
select pg_temp.login('90000000-0000-0000-0000-0000000000a2');
select pg_temp.check((select count(*) from public.push_subscriptions) = 0, 'office sees a worker''s device');
select pg_temp.login('90000000-0000-0000-0000-0000000000a6');
select pg_temp.check((select count(*) from public.push_subscriptions) = 0, 'other company sees our device');
select pg_temp.login('90000000-0000-0000-0000-0000000000a7');
select pg_temp.blocked($q$select public.push_subscribe('https://web.push.apple.com/QWxpY2U','Bxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx','aaaaaaaaaaaaaaaaaaaaaa','x')$q$, 'person in no company subscribed');
reset role;
select pg_temp.check((select count(*) from public.push_subscriptions where user_id = '90000000-0000-0000-0000-0000000000a3') = 1, 'someone else removed worker A''s device');

-- ===== at most 10 devices per person =====
set role authenticated; select pg_temp.login('90000000-0000-0000-0000-0000000000a5');
select pg_temp.allowed($q$select public.push_subscribe('https://fcm.googleapis.com/fcm/send/w' || g, 'Bxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx', 'aaaaaaaaaaaaaaaaaaaaaa', 'w') from generate_series(1, 12) g$q$, 'many devices');
select pg_temp.check((select count(*) from public.push_subscriptions) = 10, 'more than 10 devices kept');
reset role;

-- ===== rehearsal: the 5:30 pm reminder =====
-- today in Denver: A at willow since 7 am (reminders on); B since 7 am (reminders off); W since 7 am (reminders on, will leave)
create temp table t0 as select ((now() at time zone 'America/Denver')::date + time '07:00') at time zone 'America/Denver' as d7;
insert into public.time_entries (company_id, user_id, project_ref, project_name, clock_in)
select '9c000000-0000-0000-0000-000000000001', u, 'willow', '225 N Willow', d7 from t0, unnest(array['90000000-0000-0000-0000-0000000000a3', '90000000-0000-0000-0000-0000000000a4']::uuid[]) u;
create function pg_temp.at(hm text) returns timestamptz language sql as $$
  select ((now() at time zone 'America/Denver')::date + hm::time) at time zone 'America/Denver' $$;
grant execute on function pg_temp.at(text) to service_role;
select pg_temp.check((select count(*) from private.push_claim(pg_temp.at('17:29'))) = 0, 'reminder before 5:30');
create temp table r1 as select * from private.push_claim(pg_temp.at('17:31'));
select pg_temp.check((select count(*) from r1) = 1, 'not exactly one reminder at 5:31 (A only)');
select pg_temp.check((select endpoint from r1) = 'https://fcm.googleapis.com/fcm/send/aaa111', 'reminder went to the wrong device');
select pg_temp.check((select project_name || '/' || lang from r1) = '225 N Willow/en', 'reminder job or language wrong');
select pg_temp.check((select reminded_at is null from public.time_entries where user_id = '90000000-0000-0000-0000-0000000000a4'), 'B marked reminded without reminders on');
select pg_temp.check((select count(*) from private.push_claim(pg_temp.at('17:36'))) = 0, 'second reminder for the same shift');
-- A switches jobs at 5:40 (new open entry): still no second reminder today
update public.time_entries set clock_out = pg_temp.at('17:40') where user_id = '90000000-0000-0000-0000-0000000000a3';
insert into public.time_entries (company_id, user_id, project_ref, project_name, clock_in) values ('9c000000-0000-0000-0000-000000000001', '90000000-0000-0000-0000-0000000000a3', 'fox', '150 Fox Farm', pg_temp.at('17:40'));
select pg_temp.check((select count(*) from private.push_claim(pg_temp.at('17:45'))) = 0, 'second reminder after switching jobs');
-- after clocking out: nothing
update public.time_entries set clock_out = pg_temp.at('17:50') where clock_out is null and user_id = '90000000-0000-0000-0000-0000000000a3';
select pg_temp.check((select count(*) from private.push_claim(pg_temp.at('17:55'))) = 0, 'reminder after clock-out');
-- B turns reminders on at 6:01, past the cutoff: nothing (the auto-close handles it)
insert into public.push_subscriptions (user_id, endpoint, p256dh, auth) values ('90000000-0000-0000-0000-0000000000a4', 'https://web.push.apple.com/QWxpY2U', 'Bxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx', 'aaaaaaaaaaaaaaaaaaaaaa');
select pg_temp.check((select count(*) from private.push_claim(pg_temp.at('18:01'))) = 0, 'reminder after 6 pm cutoff');
-- B turned on before 6 pm instead: gets one (turning on mid-shift works)
select pg_temp.check((select count(*) from private.push_claim(pg_temp.at('17:31'))) = 1, 'B not reminded after turning on');

-- ===== the sender itself (service role only) =====
set role service_role;
select pg_temp.allowed($q$select * from public.push_claim_due()$q$, 'service role could not run the sender');
select pg_temp.check(public.push_drop(array['https://web.push.apple.com/QWxpY2U']) = 1, 'dead device not removed');
reset role;

-- ===== retention =====
update public.push_subscriptions set last_used_at = now() - interval '61 days' where user_id = '90000000-0000-0000-0000-0000000000a3';
delete from public.company_members where user_id = '90000000-0000-0000-0000-0000000000a5';
select count(*) from private.push_claim(now());
select pg_temp.check((select count(*) from public.push_subscriptions where user_id = '90000000-0000-0000-0000-0000000000a3') = 0, 'device unused 60 days kept');
select pg_temp.check((select count(*) from public.push_subscriptions where user_id = '90000000-0000-0000-0000-0000000000a5') = 0, 'device of someone who left kept');

-- ===== sign-out removes all my devices =====
set role authenticated; select pg_temp.login('90000000-0000-0000-0000-0000000000a4');
select pg_temp.allowed($q$select public.push_subscribe('https://web.push.apple.com/QWxpY2U','Bxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx','aaaaaaaaaaaaaaaaaaaaaa','Test phone')$q$, 're-subscribe');
select pg_temp.allowed($q$select public.push_unsubscribe(null)$q$, 'unsubscribe all');
reset role;
select pg_temp.check((select count(*) from public.push_subscriptions where user_id = '90000000-0000-0000-0000-0000000000a4') = 0, 'sign-out left a device');

\o
select case when count(*) = 0 then 'ALL PUSH REMINDER TESTS PASSED' else 'FAILED: ' || string_agg(why, '; ') end from pg_temp.failures;
do $$ begin if exists (select 1 from pg_temp.failures) then raise exception 'push reminder tests failed'; end if; end $$;
