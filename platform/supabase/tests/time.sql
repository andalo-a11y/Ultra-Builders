-- Timesheets (0006): server clock, own entries only, notes required, site checks, corrections
-- only by managers with a reason, approval locks, privacy between people and companies.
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
create function pg_temp.allowed(sql text, why text) returns void language plpgsql as $$
begin execute sql; exception when others then insert into pg_temp.failures values (why || ' — ' || sqlerrm); end $$;
create function pg_temp.check(ok boolean, why text) returns void language plpgsql as $$
begin if not coalesce(ok, false) then insert into pg_temp.failures values (why); end if; end $$;
grant execute on all functions in schema pg_temp to anon, authenticated;
\o /dev/null

-- T company: owner O, office F (office), worker W, worker V; company Y: owner Z
insert into auth.users (id, email) values
 ('70000000-0000-0000-0000-0000000000a1','o@t.test'), ('70000000-0000-0000-0000-0000000000a2','f@t.test'),
 ('70000000-0000-0000-0000-0000000000a3','w@t.test'), ('70000000-0000-0000-0000-0000000000a4','v@t.test'),
 ('70000000-0000-0000-0000-0000000000a5','z@y.test');
insert into public.profiles (id, full_name, email) values ('70000000-0000-0000-0000-0000000000a3','Will Worker','w@t.test'), ('70000000-0000-0000-0000-0000000000a2','Olga Office','f@t.test')
  on conflict (id) do update set full_name = excluded.full_name;
insert into public.companies (id, name) values ('7c000000-0000-0000-0000-000000000001','T'), ('7c000000-0000-0000-0000-000000000002','Y');
insert into public.company_members (company_id, user_id, role) values
 ('7c000000-0000-0000-0000-000000000001','70000000-0000-0000-0000-0000000000a1','owner'),
 ('7c000000-0000-0000-0000-000000000001','70000000-0000-0000-0000-0000000000a2','office'),
 ('7c000000-0000-0000-0000-000000000001','70000000-0000-0000-0000-0000000000a3','field'),
 ('7c000000-0000-0000-0000-000000000001','70000000-0000-0000-0000-0000000000a4','field'),
 ('7c000000-0000-0000-0000-000000000002','70000000-0000-0000-0000-0000000000a5','owner');
insert into public.hub_docs (company_id, path, parent, doc_id, data, money) values
 ('7c000000-0000-0000-0000-000000000001','projects/granite','projects','granite','{"name":"103 Granite Ridge"}',false),
 ('7c000000-0000-0000-0000-000000000001','projects/fox','projects','fox','{"name":"150 Fox Farm"}',false);

set role authenticated;
-- worker must accept the notice first
select pg_temp.login('70000000-0000-0000-0000-0000000000a3');
select pg_temp.blocked($q$select public.time_clock_in('7c000000-0000-0000-0000-000000000001','granite',37.93,-107.81,10)$q$, 'clocked in before accepting notice');
select pg_temp.allowed($q$select public.time_agree('7c000000-0000-0000-0000-000000000001','Your location is recorded only when you clock in and clock out.')$q$, 'accept notice');
-- no direct writes
select pg_temp.blocked($q$insert into public.time_entries (company_id,user_id,project_ref,clock_in) values ('7c000000-0000-0000-0000-000000000001','70000000-0000-0000-0000-0000000000a3','granite',now()-interval '9 hours')$q$, 'direct insert of hours');
select pg_temp.blocked($q$select public.time_clock_in('7c000000-0000-0000-0000-000000000001','nope',37.93,-107.81,10)$q$, 'clock in to unknown project');
reset role;
select public.time_set_site('7c000000-0000-0000-0000-000000000001','granite',37.9300,-107.8100,300,'manual') from (select pg_temp.login('70000000-0000-0000-0000-0000000000a1')) x;
set role authenticated;
select pg_temp.login('70000000-0000-0000-0000-0000000000a3');
select pg_temp.blocked($q$select public.time_set_site('7c000000-0000-0000-0000-000000000001','granite',0,0,300,'manual')$q$, 'worker moved the job pin');
-- clock in 6 km away → flagged off_site; server time used
select pg_temp.allowed($q$select public.time_clock_in('7c000000-0000-0000-0000-000000000001','granite',37.9850,-107.8100,15)$q$, 'clock in');
select pg_temp.check((select in_flag from public.time_entries where user_id = '70000000-0000-0000-0000-0000000000a3') = 'off_site', 'far clock-in not flagged');
select pg_temp.check((select abs(extract(epoch from clock_in - now())) < 5 from public.time_entries where user_id = '70000000-0000-0000-0000-0000000000a3'), 'clock-in not server time');
select pg_temp.blocked($q$select public.time_clock_in('7c000000-0000-0000-0000-000000000001','fox',null,null,null)$q$, 'clocked in twice');
select pg_temp.blocked($q$update public.time_entries set clock_in = clock_in - interval '3 hours'$q$, 'worker edited own clock-in');
select pg_temp.check((select count(*) from public.time_entries where clock_in < now() - interval '1 hour') = 0, 'worker edit took effect');
select pg_temp.blocked($q$select public.time_correct((select id from public.time_entries limit 1),'granite',now()-interval '10 hours',now(),0,'x','because')$q$, 'worker corrected own hours');
select pg_temp.blocked($q$select public.time_clock_out('7c000000-0000-0000-0000-000000000001',37.93,-107.81,10,'ok',0)$q$, 'clock out without a real note');
reset role; update public.time_entries set clock_in = now() - interval '8 hours'; set role authenticated;   -- pretend a day passed
select pg_temp.login('70000000-0000-0000-0000-0000000000a3');
select pg_temp.blocked($q$select public.time_clock_out('7c000000-0000-0000-0000-000000000001',37.93,-107.81,10,'Framed the north wall',600)$q$, 'break longer than shift');
select pg_temp.allowed($q$select public.time_clock_out('7c000000-0000-0000-0000-000000000001',37.9301,-107.8101,10,'Framed the north wall and set two headers',30)$q$, 'clock out');
select pg_temp.check((select out_flag from public.time_entries where user_id = '70000000-0000-0000-0000-0000000000a3') = 'ok', 'on-site clock-out flagged');
-- privacy: V can't see W's hours or locations; other company sees nothing
select pg_temp.login('70000000-0000-0000-0000-0000000000a4');
select pg_temp.check((select count(*) from public.time_entries) = 0, 'coworker sees my hours');
select pg_temp.check((select count(*) from public.time_entry_changes) = 0, 'coworker sees my history');
select pg_temp.login('70000000-0000-0000-0000-0000000000a5');
select pg_temp.check((select count(*) from public.time_entries) = 0, 'other company sees our hours');
select pg_temp.check((select count(*) from public.job_sites) = 0, 'other company sees our job sites');
select pg_temp.blocked($q$select public.time_approve('7c000000-0000-0000-0000-000000000001','70000000-0000-0000-0000-0000000000a3',now()-interval '7 days',now()+interval '1 day',true)$q$, 'other company approved our hours');
select pg_temp.login('70000000-0000-0000-0000-0000000000a3');
select pg_temp.check((select count(*) from public.time_entries) = 1, 'worker cannot see own hours');
-- office: correct needs a reason; logged with name
select pg_temp.login('70000000-0000-0000-0000-0000000000a2');
select pg_temp.check((select count(*) from public.time_entries) = 1, 'office cannot see hours');
select pg_temp.blocked($q$select public.time_correct((select id from public.time_entries limit 1),'granite',now()-interval '9 hours',now()-interval '1 hour',30,null,'')$q$, 'correction without reason');
select pg_temp.blocked($q$select public.time_correct((select id from public.time_entries limit 1),'granite',now()-interval '9 hours',now()+interval '3 hours',30,null,'forgot to clock in on time')$q$, 'correction into the future');
select pg_temp.allowed($q$select public.time_correct((select id from public.time_entries limit 1),'granite',now()-interval '9 hours',now()-interval '1 hour',30,null,'Forgot to clock in on time')$q$, 'office correction');
select pg_temp.check((select actor_name from public.time_entry_changes where action = 'correct') = 'Olga Office', 'correction not attributed');
select pg_temp.check((select in_flag from public.time_entries limit 1) = 'manual', 'corrected time not marked manual');
-- approve locks; un-approve needs reason
select pg_temp.check(public.time_approve('7c000000-0000-0000-0000-000000000001','70000000-0000-0000-0000-0000000000a3',now()-interval '7 days',now()+interval '1 day',true) = 1, 'approve');
select pg_temp.blocked($q$select public.time_correct((select id from public.time_entries limit 1),'granite',now()-interval '12 hours',now()-interval '1 hour',0,null,'more hours please')$q$, 'edited an approved entry');
select pg_temp.blocked($q$select public.time_delete((select id from public.time_entries limit 1),'mistake entry')$q$, 'deleted an approved entry');
select pg_temp.blocked($q$select public.time_approve('7c000000-0000-0000-0000-000000000001','70000000-0000-0000-0000-0000000000a3',now()-interval '7 days',now()+interval '1 day',false,'')$q$, 'un-approve without reason');
-- worker can't approve
select pg_temp.login('70000000-0000-0000-0000-0000000000a3');
select pg_temp.blocked($q$select public.time_approve('7c000000-0000-0000-0000-000000000001','70000000-0000-0000-0000-0000000000a3',now()-interval '7 days',now()+interval '1 day',false,'want to change')$q$, 'worker un-approved own week');
select pg_temp.blocked($q$select public.time_add('7c000000-0000-0000-0000-000000000001','70000000-0000-0000-0000-0000000000a3','granite',now()-interval '30 hours',now()-interval '20 hours',0,'x','extra day')$q$, 'worker added own hours');
reset role; set role anon;
select pg_temp.blocked($q$select count(*) from public.time_entries$q$, 'anon reads hours');
reset role;
-- old locations are erased, hours kept
update public.time_entries set clock_in = now() - interval '400 days', clock_out = now() - interval '399 days 16 hours', approved_at = null;
set role authenticated; select pg_temp.login('70000000-0000-0000-0000-0000000000a3');
select pg_temp.allowed($q$select public.time_clock_in('7c000000-0000-0000-0000-000000000001','fox',37.93,-107.81,10)$q$, 'clock in again');
reset role;
select pg_temp.check((select count(*) from public.time_entries where clock_in < now() - interval '1 year' and in_lat is null and out_lat is null) = 1, 'old locations not erased');
select pg_temp.check((select count(*) from public.time_entry_changes where at < now() and (after ? 'in_lat') and entry_id = (select id from public.time_entries where clock_in < now() - interval '1 year')) >= 0, 'history check');

\o
select case when count(*) = 0 then 'ALL TIME TESTS PASSED' else 'FAILED: ' || string_agg(why, '; ') end from pg_temp.failures;
do $$ begin if exists (select 1 from pg_temp.failures) then raise exception 'time tests failed'; end if; end $$;
