-- Time clock v2 (0008): lunch, switching jobs, lunch question, auto-close + next-morning answer,
-- forgotten job split, foremen, disputes, office accept, language. Attack cases first.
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

-- company C: owner O, office F, workers A and B, worker K (will be foreman); company Y: owner Z
insert into auth.users (id, email) values
 ('80000000-0000-0000-0000-0000000000a1','o@c.test'), ('80000000-0000-0000-0000-0000000000a2','f@c.test'),
 ('80000000-0000-0000-0000-0000000000a3','a@c.test'), ('80000000-0000-0000-0000-0000000000a4','b@c.test'),
 ('80000000-0000-0000-0000-0000000000a5','k@c.test'), ('80000000-0000-0000-0000-0000000000a6','z@y2.test');
insert into public.profiles (id, full_name, email) values
 ('80000000-0000-0000-0000-0000000000a3','Ana Worker','a@c.test'), ('80000000-0000-0000-0000-0000000000a4','Beto Worker','b@c.test'),
 ('80000000-0000-0000-0000-0000000000a5','Kiko Foreman','k@c.test'), ('80000000-0000-0000-0000-0000000000a2','Fran Office','f@c.test')
  on conflict (id) do update set full_name = excluded.full_name;
insert into public.companies (id, name) values ('8c000000-0000-0000-0000-000000000001','C'), ('8c000000-0000-0000-0000-000000000002','Y2');
insert into public.company_members (company_id, user_id, role) values
 ('8c000000-0000-0000-0000-000000000001','80000000-0000-0000-0000-0000000000a1','owner'),
 ('8c000000-0000-0000-0000-000000000001','80000000-0000-0000-0000-0000000000a2','office'),
 ('8c000000-0000-0000-0000-000000000001','80000000-0000-0000-0000-0000000000a3','field'),
 ('8c000000-0000-0000-0000-000000000001','80000000-0000-0000-0000-0000000000a4','field'),
 ('8c000000-0000-0000-0000-000000000001','80000000-0000-0000-0000-0000000000a5','field'),
 ('8c000000-0000-0000-0000-000000000002','80000000-0000-0000-0000-0000000000a6','owner');
insert into public.hub_docs (company_id, path, parent, doc_id, data, money) values
 ('8c000000-0000-0000-0000-000000000001','projects/willow','projects','willow','{"name":"225 N Willow"}',false),
 ('8c000000-0000-0000-0000-000000000001','projects/columbia','projects','columbia','{"name":"545 W Columbia"}',false),
 ('8c000000-0000-0000-0000-000000000001','projects/fox','projects','fox','{"name":"Fox Farm"}',false);
insert into public.time_consents (company_id, user_id, notice) select '8c000000-0000-0000-0000-000000000001', u, 'Location only at clock in and clock out.'
  from unnest(array['80000000-0000-0000-0000-0000000000a3','80000000-0000-0000-0000-0000000000a4','80000000-0000-0000-0000-0000000000a5']::uuid[]) u;
create function pg_temp.back(uid uuid, i interval) returns void language sql as $$   -- pretend the open shift started earlier
  update public.time_entries set clock_in = clock_in - i where user_id = uid and clock_out is null;
$$;

set role authenticated;
-- ===== language =====
select pg_temp.login('80000000-0000-0000-0000-0000000000a3');
select pg_temp.allowed($q$select public.set_my_lang('es')$q$, 'set language');
select pg_temp.blocked($q$select public.set_my_lang('fr')$q$, 'unknown language');
select pg_temp.blocked($q$update public.profiles set lang = 'en' where id = '80000000-0000-0000-0000-0000000000a3'$q$, 'direct write of language');
select pg_temp.check((select lang from public.profiles where id = '80000000-0000-0000-0000-0000000000a3') = 'es', 'language not saved');

-- ===== lunch taps + switch =====
select pg_temp.allowed($q$select public.time_clock_in('8c000000-0000-0000-0000-000000000001','willow',null,null,null)$q$, 'A clock in');
select pg_temp.blocked($q$select public.time_lunch('8c000000-0000-0000-0000-000000000001',false)$q$, 'end lunch that never started');
select pg_temp.allowed($q$select public.time_lunch('8c000000-0000-0000-0000-000000000001',true)$q$, 'start lunch');
select pg_temp.blocked($q$select public.time_lunch('8c000000-0000-0000-0000-000000000001',true)$q$, 'second lunch on one shift');
reset role; update public.time_entries set clock_in = clock_in - interval '4 hours', lunch_start = now() - interval '33 minutes' where user_id = '80000000-0000-0000-0000-0000000000a3'; set role authenticated;
select pg_temp.login('80000000-0000-0000-0000-0000000000a3');
select pg_temp.allowed($q$select public.time_lunch('8c000000-0000-0000-0000-000000000001',false)$q$, 'end lunch');
select pg_temp.check((select break_min = 33 and lunch_answer = 'tapped' from public.time_entries where user_id = '80000000-0000-0000-0000-0000000000a3'), '33-min lunch not deducted');
select pg_temp.blocked($q$select public.time_switch('8c000000-0000-0000-0000-000000000001','willow',null,null,null,'{}','')$q$, 'switch to the same job');
select pg_temp.blocked($q$select public.time_switch('8c000000-0000-0000-0000-000000000001','fox',null,null,null,array['hacking'],'')$q$, 'unknown work type');
select pg_temp.blocked($q$select public.time_switch('8c000000-0000-0000-0000-000000000001','nowhere',null,null,null,'{}','')$q$, 'switch to unknown job');
select pg_temp.allowed($q$select public.time_switch('8c000000-0000-0000-0000-000000000001','fox',null,null,null,array['drywall','cleanup'],'north wall')$q$, 'switch job');
select pg_temp.check((select count(*) from public.time_entries where user_id = '80000000-0000-0000-0000-0000000000a3') = 2, 'switch did not make two entries');
select pg_temp.check((select work = array['drywall','cleanup'] and clock_out is not null from public.time_entries where user_id = '80000000-0000-0000-0000-0000000000a3' and project_ref = 'willow'), 'work not saved on first job');
select pg_temp.check((select a.clock_out = b.clock_in from public.time_entries a, public.time_entries b where a.project_ref = 'willow' and b.project_ref = 'fox' and a.user_id = b.user_id and a.user_id = '80000000-0000-0000-0000-0000000000a3'), 'gap between switched jobs');
-- ===== forgotten job: split the open shift =====
reset role; select pg_temp.back('80000000-0000-0000-0000-0000000000a3', interval '3 hours'); set role authenticated;
select pg_temp.login('80000000-0000-0000-0000-0000000000a3');
select pg_temp.blocked($q$select public.time_add_stop('8c000000-0000-0000-0000-000000000001','columbia',now()-interval '1 hour',now()+interval '1 hour','{}')$q$, 'added job ending in the future');
select pg_temp.blocked($q$select public.time_add_stop('8c000000-0000-0000-0000-000000000001','columbia',now()-interval '9 hours',now()-interval '2 hours','{}')$q$, 'added job before the shift started');
select pg_temp.allowed($q$select public.time_add_stop('8c000000-0000-0000-0000-000000000001','columbia',now()-interval '2 hours',now()-interval '1 hour',array['material'])$q$, 'add forgotten job');
select pg_temp.check((select count(*) from public.time_entries where user_id = '80000000-0000-0000-0000-0000000000a3') = 4, 'split did not make 4 entries');
select pg_temp.check((select out_status = 'reported' and source = 'worker' from public.time_entries where project_ref = 'columbia'), 'added job not marked for the office');
select pg_temp.check((select count(*) from public.time_entries where user_id = '80000000-0000-0000-0000-0000000000a3' and clock_out is null and project_ref = 'fox') = 1, 'not back on the current job');
-- clock out: lunch already taps → no question needed
select pg_temp.allowed($q$select public.time_out('8c000000-0000-0000-0000-000000000001',null,null,null,array['paint'],'',null,null)$q$, 'A clock out');
select pg_temp.blocked($q$select public.time_set_work((select id from public.time_entries where user_id = '80000000-0000-0000-0000-0000000000a4' limit 1),array['paint'],'')$q$, 'set work on someone else');

-- ===== lunch question =====
select pg_temp.login('80000000-0000-0000-0000-0000000000a4');
select pg_temp.allowed($q$select public.time_clock_in('8c000000-0000-0000-0000-000000000001','willow',null,null,null)$q$, 'B clock in');
reset role; select pg_temp.back('80000000-0000-0000-0000-0000000000a4', interval '8 hours'); set role authenticated;
select pg_temp.login('80000000-0000-0000-0000-0000000000a4');
select pg_temp.blocked($q$select public.time_out('8c000000-0000-0000-0000-000000000001',null,null,null,'{}','',null,null)$q$, 'skipped lunch question on 8h day');
select pg_temp.blocked($q$select public.time_out('8c000000-0000-0000-0000-000000000001',null,null,null,'{}','','90',null)$q$, 'made-up lunch answer');
select pg_temp.allowed($q$select public.time_out('8c000000-0000-0000-0000-000000000001',null,null,null,'{}','','30',null)$q$, 'B clock out with lunch 30');
select pg_temp.check((select break_min = 30 and lunch_answer = '30' from public.time_entries where user_id = '80000000-0000-0000-0000-0000000000a4'), 'lunch answer not applied');
select pg_temp.blocked($q$select public.time_dispute((select id from public.time_entries where user_id = '80000000-0000-0000-0000-0000000000a3' limit 1),'not mine')$q$, 'disputed someone else');
select pg_temp.allowed($q$select public.time_dispute((select id from public.time_entries where user_id = '80000000-0000-0000-0000-0000000000a4' limit 1),'I got there 8:15')$q$, 'dispute own time');

-- ===== auto-close + next-morning answer =====
reset role;
update public.time_entries set approved_at = null;
insert into public.time_entries (company_id, user_id, project_ref, project_name, clock_in, in_flag)
values ('8c000000-0000-0000-0000-000000000001','80000000-0000-0000-0000-0000000000a5','willow','225 N Willow',
        (((now() at time zone 'America/Denver')::date - 2) + time '08:30') at time zone 'America/Denver', 'ok');
set role authenticated;
select pg_temp.login('80000000-0000-0000-0000-0000000000a6');
select pg_temp.blocked($q$select public.time_sweep('8c000000-0000-0000-0000-000000000001')$q$, 'other company ran our sweep');
select pg_temp.login('80000000-0000-0000-0000-0000000000a5');
select pg_temp.allowed($q$select public.time_clock_in('8c000000-0000-0000-0000-000000000001','fox',null,null,null)$q$, 'clock in closes the forgotten shift first');
select pg_temp.check((select out_status = 'auto_closed' and out_flag = 'auto'
                        and (clock_out at time zone 'America/Denver')::time = time '18:00' from public.time_entries
                       where user_id = '80000000-0000-0000-0000-0000000000a5' and project_ref = 'willow'), 'forgotten shift not closed at 6 pm');
select pg_temp.blocked($q$select public.time_report_out((select id from public.time_entries where user_id = '80000000-0000-0000-0000-0000000000a5' and project_ref = 'willow'), now(), null, null)$q$, 'reported leaving after the cutoff');
select pg_temp.login('80000000-0000-0000-0000-0000000000a4');
select pg_temp.blocked($q$select public.time_report_out((select id from public.time_entries where user_id = '80000000-0000-0000-0000-0000000000a5' and project_ref = 'willow' limit 1), now() - interval '2 days', null, null)$q$, 'answered for someone else');
-- office can't approve that week yet, nor accept the auto-closed shift
select pg_temp.login('80000000-0000-0000-0000-0000000000a2');
select pg_temp.blocked($q$select public.time_approve('8c000000-0000-0000-0000-000000000001','80000000-0000-0000-0000-0000000000a5',now()-interval '7 days',now()+interval '1 day',true)$q$, 'approved a week with an auto-closed shift');
select pg_temp.blocked($q$select public.time_accept((select id from public.time_entries where out_status = 'auto_closed'))$q$, 'accepted an auto-closed shift without a time');
select pg_temp.login('80000000-0000-0000-0000-0000000000a5');
select pg_temp.allowed($q$select public.time_report_out((select id from public.time_entries where user_id = '80000000-0000-0000-0000-0000000000a5' and project_ref = 'willow'),
   (((now() at time zone 'America/Denver')::date - 2) + time '16:00') at time zone 'America/Denver', '30', null)$q$, 'say when you left');
select pg_temp.check((select out_status = 'reported' and break_min = 30 and (clock_out at time zone 'America/Denver')::time = time '16:00'
                        from public.time_entries where user_id = '80000000-0000-0000-0000-0000000000a5' and project_ref = 'willow'), 'reported time not saved');

-- ===== foremen =====
select pg_temp.blocked($q$select * from public.time_crew('8c000000-0000-0000-0000-000000000001')$q$, 'non-foreman read the crew board');
select pg_temp.blocked($q$select public.time_set_foreman('8c000000-0000-0000-0000-000000000001','80000000-0000-0000-0000-0000000000a5',true)$q$, 'worker made self foreman');
select pg_temp.blocked($q$update public.company_members set foreman = true where user_id = '80000000-0000-0000-0000-0000000000a5'$q$, 'direct write of foreman');
select pg_temp.login('80000000-0000-0000-0000-0000000000a1');
select pg_temp.blocked($q$update public.company_members set foreman = true where user_id = '80000000-0000-0000-0000-0000000000a5'$q$, 'owner wrote foreman column directly');
select pg_temp.login('80000000-0000-0000-0000-0000000000a6');
select pg_temp.blocked($q$select public.time_set_foreman('8c000000-0000-0000-0000-000000000001','80000000-0000-0000-0000-0000000000a5',true)$q$, 'other company set our foreman');
select pg_temp.login('80000000-0000-0000-0000-0000000000a2');
select pg_temp.allowed($q$select public.time_set_foreman('8c000000-0000-0000-0000-000000000001','80000000-0000-0000-0000-0000000000a5',true)$q$, 'office sets foreman');
select pg_temp.login('80000000-0000-0000-0000-0000000000a5');
select pg_temp.check((select count(*) from public.time_crew('8c000000-0000-0000-0000-000000000001')) = 5, 'crew board should list all 5 people on the team (0056: office and owner too)');
select pg_temp.check((select count(*) from public.time_crew('8c000000-0000-0000-0000-000000000001') where user_id in ('80000000-0000-0000-0000-0000000000a1','80000000-0000-0000-0000-0000000000a2')) = 2, 'crew board is missing the owner or the office');
select pg_temp.check((select count(*) from public.time_entries where user_id <> '80000000-0000-0000-0000-0000000000a5') = 0, 'foreman can read others'' entries');
select pg_temp.blocked($q$select public.time_crew_in('8c000000-0000-0000-0000-000000000001','willow',array['80000000-0000-0000-0000-0000000000a6']::uuid[],null,null,null)$q$, 'foreman clocked in another company');
select pg_temp.check(public.time_crew_in('8c000000-0000-0000-0000-000000000001','willow',array['80000000-0000-0000-0000-0000000000a3','80000000-0000-0000-0000-0000000000a4']::uuid[],37.93,-107.81,8) = 2, 'crew clock in');
select pg_temp.check((select count(*) from public.time_crew('8c000000-0000-0000-0000-000000000001') where entry_id is not null) = 3, 'crew board status wrong');
reset role;
select pg_temp.check((select count(*) = 2 and bool_and(source = 'foreman' and clocked_by = '80000000-0000-0000-0000-0000000000a5' and in_lat = 37.93)
                        from public.time_entries where clock_out is null and user_id in ('80000000-0000-0000-0000-0000000000a3','80000000-0000-0000-0000-0000000000a4')), 'foreman entries not recorded');
-- 7 hours back, on the same Denver day as their earlier lunch; between 7 and 8 am Denver that earlier lunch (8 h back)
-- falls on yesterday, so then 4 hours (under the 5-hour question threshold) keeps this test independent of the clock
update public.time_entries set clock_in = now() - case when private.day_has_lunch(company_id, user_id, now() - interval '7 hours')
                                                     then interval '7 hours' else interval '4 hours' end
 where clock_out is null and source = 'foreman';
-- they already had a lunch earlier today, so no question for them; a fresh day would need it
set role authenticated; select pg_temp.login('80000000-0000-0000-0000-0000000000a5');
select pg_temp.check(public.time_crew_out('8c000000-0000-0000-0000-000000000001',array['80000000-0000-0000-0000-0000000000a3','80000000-0000-0000-0000-0000000000a4']::uuid[],37.93,-107.81,8,null) = 2, 'crew clock out');
-- 0056: a PM or office person on site can be clocked in and out by the foreman like anyone on the crew
select pg_temp.check(public.time_crew_in('8c000000-0000-0000-0000-000000000001','willow',array['80000000-0000-0000-0000-0000000000a2']::uuid[],null,null,null) = 1, 'foreman could not clock in the office person');
select pg_temp.check(public.time_crew_out('8c000000-0000-0000-0000-000000000001',array['80000000-0000-0000-0000-0000000000a2']::uuid[],null,null,null,null) = 1, 'foreman could not clock out the office person');
select pg_temp.login('80000000-0000-0000-0000-0000000000a3');
select pg_temp.blocked($q$select public.time_crew_in('8c000000-0000-0000-0000-000000000001','willow',array['80000000-0000-0000-0000-0000000000a4']::uuid[],null,null,null)$q$, 'worker clocked in a coworker');

-- ===== office accept =====
select pg_temp.blocked($q$select public.time_accept((select id from public.time_entries where user_id = '80000000-0000-0000-0000-0000000000a3' limit 1))$q$, 'worker accepted own entry');
select pg_temp.login('80000000-0000-0000-0000-0000000000a2');
select pg_temp.allowed($q$select public.time_accept((select id from public.time_entries where project_ref = 'columbia'))$q$, 'office accepts added job');
select pg_temp.check((select checked_at is not null from public.time_entries where project_ref = 'columbia'), 'accept not saved');
select pg_temp.check((select actor_name from public.time_entry_changes where action = 'accept') = 'Fran Office', 'accept not attributed');
select pg_temp.allowed($q$select public.time_approve('8c000000-0000-0000-0000-000000000001','80000000-0000-0000-0000-0000000000a5',now()-interval '7 days',now()+interval '1 day',true)$q$, 'approve after the worker answered');
-- other company sees nothing new
select pg_temp.login('80000000-0000-0000-0000-0000000000a6');
select pg_temp.check((select count(*) from public.time_entries) = 0, 'other company sees our hours');
select pg_temp.blocked($q$select * from public.time_crew('8c000000-0000-0000-0000-000000000001')$q$, 'other company read our crew');
reset role; set role anon;
select pg_temp.blocked($q$select public.time_sweep('8c000000-0000-0000-0000-000000000001')$q$, 'anon ran the sweep');
select pg_temp.blocked($q$select public.time_out('8c000000-0000-0000-0000-000000000001',null,null,null,'{}','','30',null)$q$, 'anon clocked out');
reset role;

-- a lunch under 30 minutes is paid (not deducted); 30+ is deducted
select pg_temp.check(private.lunch_deduct(now() - interval '18 minutes', now()) = 0, 'short lunch was deducted');
select pg_temp.check(private.lunch_deduct(now() - interval '45 minutes', now()) = 45, '45-min lunch not deducted');

\o
select case when count(*) = 0 then 'ALL TIME v2 TESTS PASSED' else 'FAILED: ' || string_agg(why, '; ') end from pg_temp.failures;
do $$ begin if exists (select 1 from pg_temp.failures) then raise exception 'time v2 tests failed'; end if; end $$;
