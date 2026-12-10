-- Time clock "Other location" (0032): a typed place instead of a Hub project. Attack cases first:
-- other company, anon, bad values (empty, too short/long, control characters, C3 numbers), a place on a real project,
-- '_other' through job pins, direct writes, coworkers reading the place. A foreman may clock the crew in at Other
-- (owner answer 2026-12-09) with the same rules.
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

-- company C: owner O, office F, workers A and B, foreman K; company Y: owner Z, worker W
insert into auth.users (id, email) values
 ('32000000-0000-0000-0000-0000000000a1','o@c32.test'), ('32000000-0000-0000-0000-0000000000a2','f@c32.test'),
 ('32000000-0000-0000-0000-0000000000a3','a@c32.test'), ('32000000-0000-0000-0000-0000000000a4','b@c32.test'),
 ('32000000-0000-0000-0000-0000000000a5','k@c32.test'), ('32000000-0000-0000-0000-0000000000a6','z@y32.test'),
 ('32000000-0000-0000-0000-0000000000a7','w@y32.test');
insert into public.companies (id, name) values ('32c00000-0000-0000-0000-000000000001','C32'), ('32c00000-0000-0000-0000-000000000002','Y32');
insert into public.company_members (company_id, user_id, role) values
 ('32c00000-0000-0000-0000-000000000001','32000000-0000-0000-0000-0000000000a1','owner'),
 ('32c00000-0000-0000-0000-000000000001','32000000-0000-0000-0000-0000000000a2','office'),
 ('32c00000-0000-0000-0000-000000000001','32000000-0000-0000-0000-0000000000a3','field'),
 ('32c00000-0000-0000-0000-000000000001','32000000-0000-0000-0000-0000000000a4','field'),
 ('32c00000-0000-0000-0000-000000000001','32000000-0000-0000-0000-0000000000a5','field'),
 ('32c00000-0000-0000-0000-000000000002','32000000-0000-0000-0000-0000000000a6','owner'),
 ('32c00000-0000-0000-0000-000000000002','32000000-0000-0000-0000-0000000000a7','field');
update public.company_members set foreman = true where user_id = '32000000-0000-0000-0000-0000000000a5';
insert into public.hub_docs (company_id, path, parent, doc_id, data, money) values
 ('32c00000-0000-0000-0000-000000000001','projects/willow','projects','willow','{"name":"225 N Willow"}',false),
 ('32c00000-0000-0000-0000-000000000001','projects/fox','projects','fox','{"name":"Fox Farm"}',false),
 -- a Hub record that happens to use the reserved id must never become a clock-in job
 ('32c00000-0000-0000-0000-000000000001','projects/_other','projects','_other','{"name":"Sneaky"}',false);
insert into public.job_sites (company_id, project_ref, lat, lng, radius_m, source) values
 ('32c00000-0000-0000-0000-000000000001','willow',38.47,-107.87,300,'manual');
insert into public.time_consents (company_id, user_id, notice)
  select '32c00000-0000-0000-0000-000000000001', u, 'Location only at clock in and clock out.'
  from unnest(array['32000000-0000-0000-0000-0000000000a3','32000000-0000-0000-0000-0000000000a4','32000000-0000-0000-0000-0000000000a5']::uuid[]) u;
insert into public.time_consents (company_id, user_id, notice) values ('32c00000-0000-0000-0000-000000000002','32000000-0000-0000-0000-0000000000a7','Location only at clock in and clock out.');
create function pg_temp.back(uid uuid, i interval) returns void language sql as $$
  update public.time_entries set clock_in = clock_in - i where user_id = uid and clock_out is null;
$$;

-- This file moves entries back by hours from now(); run after 6 pm Denver, the daily 6 pm cutoff would auto-close
-- the open entry mid-test ("You're not clocked in"). The cutoff itself is tested in time.sql: here it is 12 h after
-- clock-in for the whole file, and the real definition is put back at the end.
create or replace function private.cutoff_of(t timestamptz)
returns timestamptz language sql stable set search_path = '' as $$ select t + interval '12 hours' $$;

-- ===== the table itself refuses bad shapes (even for the database owner) =====
select pg_temp.blocked($q$insert into public.time_entries (company_id, user_id, project_ref, clock_in) values ('32c00000-0000-0000-0000-000000000001','32000000-0000-0000-0000-0000000000a3','_other',now() - interval '30 days')$q$, 'table: _other without a place');
select pg_temp.blocked($q$insert into public.time_entries (company_id, user_id, project_ref, other_place, clock_in, clock_out) values ('32c00000-0000-0000-0000-000000000001','32000000-0000-0000-0000-0000000000a3','willow','Shop',now() - interval '30 days',now() - interval '29 days')$q$, 'table: place on a real project');
select pg_temp.blocked($q$insert into public.time_entries (company_id, user_id, project_ref, other_place, clock_in, clock_out) values ('32c00000-0000-0000-0000-000000000001','32000000-0000-0000-0000-0000000000a3','_other','SSN 123-45-6789',now() - interval '30 days',now() - interval '29 days')$q$, 'table: C3 in the place');

set role authenticated;
-- ===== bad values (worker A) =====
select pg_temp.login('32000000-0000-0000-0000-0000000000a3');
select pg_temp.blocked($q$select public.time_clock_in('32c00000-0000-0000-0000-000000000001','_other',null,null,null)$q$, 'Other without a place');
select pg_temp.blocked($q$select public.time_clock_in('32c00000-0000-0000-0000-000000000001','_other',null,null,null,'   ')$q$, 'Other with a blank place');
select pg_temp.blocked($q$select public.time_clock_in('32c00000-0000-0000-0000-000000000001','_other',null,null,null,'x')$q$, 'Other with 1 character');
select pg_temp.blocked($q$select public.time_clock_in('32c00000-0000-0000-0000-000000000001','_other',null,null,null,repeat('a',121))$q$, 'Other with 121 characters');
select pg_temp.blocked($q$select public.time_clock_in('32c00000-0000-0000-0000-000000000001','_other',null,null,null,'Shop' || chr(7))$q$, 'Other with a control character');
select pg_temp.blocked($q$select public.time_clock_in('32c00000-0000-0000-0000-000000000001','_other',null,null,null,'Bank, routing 102000021')$q$, 'C3: routing number in the place');
select pg_temp.blocked($q$select public.time_clock_in('32c00000-0000-0000-0000-000000000001','_other',null,null,null,'4111 1111 1111 1111')$q$, 'C3: card number in the place');
select pg_temp.blocked($q$select public.time_clock_in('32c00000-0000-0000-0000-000000000001','_other',null,null,null,'my ssn 123-45-6789')$q$, 'C3: SSN in the place');
select pg_temp.blocked($q$select public.time_clock_in('32c00000-0000-0000-0000-000000000001','willow',null,null,null,'Home Depot')$q$, 'a place on a real project');
select pg_temp.blocked($q$select public.time_clock_in('32c00000-0000-0000-0000-000000000001','nope',null,null,null)$q$, 'unknown project');
select pg_temp.check((select count(*) from public.time_entries) = 0, 'a refused clock-in left an entry');

-- ===== other company / anon =====
select pg_temp.login('32000000-0000-0000-0000-0000000000a7');
select pg_temp.blocked($q$select public.time_clock_in('32c00000-0000-0000-0000-000000000001','_other',null,null,null,'Home Depot')$q$, 'other company clocked into our Other');
select pg_temp.login('32000000-0000-0000-0000-0000000000a3');

-- ===== clock in at Other: stored, shown as the place, flagged no_pin (never off_site) =====
select pg_temp.allowed($q$select public.time_clock_in('32c00000-0000-0000-0000-000000000001','_other',39.0,-105.0,10,'  Home   Depot Montrose ')$q$, 'A clock in at Other');
select pg_temp.check((select project_ref = '_other' and other_place = 'Home Depot Montrose' and project_name = 'Home Depot Montrose' and in_flag = 'no_pin'
                        from public.time_entries where clock_out is null), 'Other entry stored wrong (place, name or flag)');
-- the same place again: already there
reset role; select pg_temp.back('32000000-0000-0000-0000-0000000000a3', interval '2 hours'); set role authenticated;
select pg_temp.blocked($q$select public.time_switch('32c00000-0000-0000-0000-000000000001','_other',null,null,null,'{}','','Home Depot Montrose')$q$, 'switch to the place you are at');
select pg_temp.allowed($q$select public.time_switch('32c00000-0000-0000-0000-000000000001','_other',null,null,null,'{material}','','Shop')$q$, 'switch from one place to another');
select pg_temp.check((select out_flag = 'no_location' from public.time_entries where other_place = 'Home Depot Montrose'), 'switch without a reading: Other not no_location');
select pg_temp.check((select in_flag = 'no_location' and other_place = 'Shop' from public.time_entries where clock_out is null), 'new Other entry wrong');
reset role; select pg_temp.back('32000000-0000-0000-0000-0000000000a3', interval '1 hour'); set role authenticated;
-- far from every pin: still not off_site; then to a pinned job far away: off_site as before
select pg_temp.allowed($q$select public.time_switch('32c00000-0000-0000-0000-000000000001','willow',10,10,5,'{}','')$q$, 'switch from Other to a job');
select pg_temp.check((select out_flag = 'no_pin' from public.time_entries where other_place = 'Shop'), 'Other clock-out far away was not no_pin');
select pg_temp.check((select in_flag = 'off_site' and other_place is null and project_name = '225 N Willow' from public.time_entries where clock_out is null), 'job after Other wrong');
-- forgot to switch: a Home Depot run in the middle of the job
reset role; select pg_temp.back('32000000-0000-0000-0000-0000000000a3', interval '3 hours'); set role authenticated;
select pg_temp.blocked($q$select public.time_add_stop('32c00000-0000-0000-0000-000000000001','_other',now() - interval '2 hours',now() - interval '1 hour','{material}')$q$, 'add stop at Other without a place');
select pg_temp.allowed($q$select public.time_add_stop('32c00000-0000-0000-0000-000000000001','_other',now() - interval '2 hours',now() - interval '1 hour','{material}','Ace Hardware')$q$, 'add stop at Other');
select pg_temp.check((select count(*) from public.time_entries where other_place = 'Ace Hardware' and clock_out is not null) = 1, 'added Other stop missing');
select pg_temp.check((select project_ref = 'willow' and other_place is null from public.time_entries where clock_out is null), 'back-to-job entry lost its job');

-- ===== foreman clocks the crew in at Other: same rules as clocking yourself in =====
select pg_temp.login('32000000-0000-0000-0000-0000000000a5');
select pg_temp.blocked($q$select public.time_crew_in('32c00000-0000-0000-0000-000000000001','_other',array['32000000-0000-0000-0000-0000000000a4']::uuid[],null,null,null)$q$, 'foreman crew-in to Other (no place)');
select pg_temp.blocked($q$select public.time_crew_in('32c00000-0000-0000-0000-000000000001','_other',array['32000000-0000-0000-0000-0000000000a4']::uuid[],null,null,null,'  ')$q$, 'foreman crew-in to Other (blank place)');
select pg_temp.blocked($q$select public.time_crew_in('32c00000-0000-0000-0000-000000000001','_other',array['32000000-0000-0000-0000-0000000000a4']::uuid[],null,null,null,'y')$q$, 'foreman crew-in to Other (1 character)');
select pg_temp.blocked($q$select public.time_crew_in('32c00000-0000-0000-0000-000000000001','_other',array['32000000-0000-0000-0000-0000000000a4']::uuid[],null,null,null,repeat('b',121))$q$, 'foreman crew-in to Other (121 characters)');
select pg_temp.blocked($q$select public.time_crew_in('32c00000-0000-0000-0000-000000000001','_other',array['32000000-0000-0000-0000-0000000000a4']::uuid[],null,null,null,'Yard' || chr(7))$q$, 'foreman crew-in to Other (control character)');
select pg_temp.blocked($q$select public.time_crew_in('32c00000-0000-0000-0000-000000000001','_other',array['32000000-0000-0000-0000-0000000000a4']::uuid[],null,null,null,'acct 102000021 routing')$q$, 'C3: foreman crew-in with a routing number');
select pg_temp.blocked($q$select public.time_crew_in('32c00000-0000-0000-0000-000000000001','fox',array['32000000-0000-0000-0000-0000000000a4']::uuid[],null,null,null,'Home Depot')$q$, 'foreman crew-in: a place on a real project');
select pg_temp.blocked($q$select public.time_crew_in('32c00000-0000-0000-0000-000000000001','_other',array['32000000-0000-0000-0000-0000000000a7']::uuid[],null,null,null,'Shop')$q$, 'foreman crew-in of another company''s worker at Other');
select pg_temp.blocked($q$select public.time_crew_in('32c00000-0000-0000-0000-000000000001','_other',array['32000000-0000-0000-0000-0000000000a2']::uuid[],null,null,null,'Shop')$q$, 'foreman crew-in of the office at Other');
select pg_temp.check((select count(*) from public.time_crew('32c00000-0000-0000-0000-000000000001') where project_ref = '_other') = 0, 'a refused crew-in left an entry');
select pg_temp.login('32000000-0000-0000-0000-0000000000a4');
select pg_temp.blocked($q$select public.time_crew_in('32c00000-0000-0000-0000-000000000001','_other',array['32000000-0000-0000-0000-0000000000a4']::uuid[],null,null,null,'Shop')$q$, 'worker (not foreman) crew-in at Other');
select pg_temp.login('32000000-0000-0000-0000-0000000000a6');
select pg_temp.blocked($q$select public.time_crew_in('32c00000-0000-0000-0000-000000000001','_other',array['32000000-0000-0000-0000-0000000000a4']::uuid[],null,null,null,'Shop')$q$, 'other company owner crew-in at Other');
select pg_temp.login('32000000-0000-0000-0000-0000000000a5');
-- far from every pin, with a reading: no_pin, never off_site
select pg_temp.allowed($q$select public.time_crew_in('32c00000-0000-0000-0000-000000000001','_other',array['32000000-0000-0000-0000-0000000000a4']::uuid[],10,10,5,'  Shop   yard ')$q$, 'foreman crew-in at Other');
reset role;
select pg_temp.check((select project_ref = '_other' and other_place = 'Shop yard' and project_name = 'Shop yard' and in_flag = 'no_pin'
                        and source = 'foreman' and clocked_by = '32000000-0000-0000-0000-0000000000a5'
                        from public.time_entries where user_id = '32000000-0000-0000-0000-0000000000a4' and clock_out is null), 'crew-in at Other stored wrong');
select pg_temp.check((select count(*) from public.time_entry_changes where action = 'foreman_in' and entry_user = '32000000-0000-0000-0000-0000000000a4') = 1, 'crew-in at Other not logged');
set role authenticated;
select pg_temp.allowed($q$select public.time_crew_out('32c00000-0000-0000-0000-000000000001',array['32000000-0000-0000-0000-0000000000a4']::uuid[],null,null,null,'none')$q$, 'foreman clocks the crew out of Other');

-- ===== '_other' through job pins =====
select pg_temp.login('32000000-0000-0000-0000-0000000000a1');
select pg_temp.blocked($q$select public.time_set_site('32c00000-0000-0000-0000-000000000001','_other',38.0,-107.0,300,'manual')$q$, 'job pin on Other');

-- ===== who can read the place =====
select pg_temp.login('32000000-0000-0000-0000-0000000000a4');
select pg_temp.check((select count(*) from public.time_entries where user_id = '32000000-0000-0000-0000-0000000000a3') = 0, 'coworker read A''s entries');
select pg_temp.check((select count(*) from public.time_entry_changes where entry_user <> '32000000-0000-0000-0000-0000000000a4') = 0, 'coworker read A''s history (places)');
select pg_temp.blocked($q$update public.time_entries set other_place = 'Hacked' where project_ref = '_other'$q$, 'direct write of the place');
select pg_temp.login('32000000-0000-0000-0000-0000000000a3');
select pg_temp.blocked($q$update public.time_entries set other_place = 'Moved' where other_place = 'Shop'$q$, 'worker rewrote own place directly');
select pg_temp.check((select count(*) from public.time_entries where project_ref = '_other') = 3, 'worker cannot read own Other entries');
select pg_temp.login('32000000-0000-0000-0000-0000000000a6');
select pg_temp.check((select count(*) from public.time_entries) = 0, 'other company read our places');
select pg_temp.blocked($q$select public.time_correct((select id from public.time_entries limit 1),'_other',now()-interval '1 hour',now(),0,null,'stealing','X1')$q$, 'other company corrected');
-- foreman crew board shows the current place like a job (no history)
select pg_temp.login('32000000-0000-0000-0000-0000000000a3');
select pg_temp.allowed($q$select public.time_out('32c00000-0000-0000-0000-000000000001',null,null,null,'{}','','30',null)$q$, 'A clocks out');
select pg_temp.allowed($q$select public.time_clock_in('32c00000-0000-0000-0000-000000000001','_other',null,null,null,'Office')$q$, 'A clocks in at the office');
select pg_temp.login('32000000-0000-0000-0000-0000000000a5');
select pg_temp.check((select project_name = 'Office' and project_ref = '_other' from public.time_crew('32c00000-0000-0000-0000-000000000001') where user_id = '32000000-0000-0000-0000-0000000000a3'), 'crew board does not show the place');
select pg_temp.check((select count(*) from public.time_entries where user_id = '32000000-0000-0000-0000-0000000000a3') = 0, 'foreman read A''s entries directly');

-- ===== office: correct and add =====
select pg_temp.login('32000000-0000-0000-0000-0000000000a2');
select pg_temp.allowed($q$select public.time_correct((select id from public.time_entries where other_place = 'Shop'),'_other',
  (select clock_in from public.time_entries where other_place = 'Shop'),(select clock_out from public.time_entries where other_place = 'Shop'),0,null,'checked receipt')$q$, 'office correction keeps the place');
select pg_temp.check((select count(*) from public.time_entries where other_place = 'Shop') = 1, 'correction lost the place');
select pg_temp.allowed($q$select public.time_correct((select id from public.time_entries where other_place = 'Shop'),'_other',
  (select clock_in from public.time_entries where other_place = 'Shop'),(select clock_out from public.time_entries where other_place = 'Shop'),0,null,'it was the yard','Yard')$q$, 'office renames the place');
select pg_temp.blocked($q$select public.time_correct((select id from public.time_entries where other_place = 'Yard'),'fox',now()-interval '30 hours',now()-interval '29 hours',0,null,'it was Fox','Yard')$q$, 'office: job plus a place');
select pg_temp.allowed($q$select public.time_correct((select id from public.time_entries where other_place = 'Yard'),'fox',
  (select clock_in from public.time_entries where other_place = 'Yard'),(select clock_out from public.time_entries where other_place = 'Yard'),0,null,'it was Fox Farm')$q$, 'office moves Other to a job');
select pg_temp.check((select count(*) from public.time_entries where project_ref = 'fox' and other_place is null and project_name = 'Fox Farm') = 1, 'moved entry still has a place');
select pg_temp.blocked($q$select public.time_add('32c00000-0000-0000-0000-000000000001','32000000-0000-0000-0000-0000000000a4','_other',now()-interval '5 hours',now()-interval '4 hours',0,'picked up lumber','forgot to clock')$q$, 'office add Other without a place');
select pg_temp.blocked($q$select public.time_add('32c00000-0000-0000-0000-000000000001','32000000-0000-0000-0000-0000000000a4','_other',now()-interval '5 hours',now()-interval '4 hours',0,'picked up lumber','forgot to clock','EIN 12-3456789')$q$, 'office add Other with C3');
select pg_temp.allowed($q$select public.time_add('32c00000-0000-0000-0000-000000000001','32000000-0000-0000-0000-0000000000a4','_other',now()-interval '5 hours',now()-interval '4 hours',0,'picked up lumber','forgot to clock','84 Lumber')$q$, 'office add Other');
select pg_temp.blocked($q$select public.time_add('32c00000-0000-0000-0000-000000000006','32000000-0000-0000-0000-0000000000a4','_other',now()-interval '5 hours',now()-interval '4 hours',0,'picked up lumber','forgot to clock','84 Lumber')$q$, 'office add into a company that is not theirs');
select pg_temp.login('32000000-0000-0000-0000-0000000000a4');
select pg_temp.blocked($q$select public.time_add('32c00000-0000-0000-0000-000000000001','32000000-0000-0000-0000-0000000000a4','_other',now()-interval '5 hours',now()-interval '4 hours',0,'picked up lumber','I did it','84 Lumber')$q$, 'worker added own Other time');

reset role; set role anon;
select pg_temp.blocked($q$select public.time_clock_in('32c00000-0000-0000-0000-000000000001','_other',null,null,null,'Home Depot')$q$, 'anon clock in at Other');
select pg_temp.blocked($q$select other_place from public.time_entries$q$, 'anon read places');
reset role;
-- '_other' is never a Hub project name, even with a record using that id
select pg_temp.check(private.hub_project_name('32c00000-0000-0000-0000-000000000001', '_other') is null, '_other resolved to a Hub project');

reset role;
create or replace function private.cutoff_of(t timestamptz)
returns timestamptz language sql stable set search_path = '' as $$
  select ((t at time zone 'America/Denver')::date + time '18:00') at time zone 'America/Denver'
$$;
\o
select case when count(*) = 0 then 'ALL TIME OTHER-LOCATION TESTS PASSED' else 'FAILED: ' || string_agg(why, '; ') end from pg_temp.failures;
do $$ begin if exists (select 1 from pg_temp.failures) then raise exception 'time other-location tests failed'; end if; end $$;
