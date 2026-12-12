-- 0054 A: clock in / out with no signal, recorded later with the tapped time (time_clock_offline). Attack cases first:
-- a time in the future, more than 12 hours old, before the last clock-out, before the shift's own clock-in; someone
-- else's shift; an approved entry; a guest (client), another company, anon; direct writes to the new columns; a
-- coworker reading them. Then the happy paths: in, out (lunch question), switch, a repeat of the same tap, a clock-out
-- that arrives after the sweep auto-closed the shift.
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

-- company C: owner O, office F, workers A and B, foreman K, client guest G; company Y: worker W
insert into auth.users (id, email) values
 ('54000000-0000-0000-0000-0000000000a1','o@c54.test'), ('54000000-0000-0000-0000-0000000000a2','f@c54.test'),
 ('54000000-0000-0000-0000-0000000000a3','a@c54.test'), ('54000000-0000-0000-0000-0000000000a4','b@c54.test'),
 ('54000000-0000-0000-0000-0000000000a5','k@c54.test'), ('54000000-0000-0000-0000-0000000000a6','g@client54.test'),
 ('54000000-0000-0000-0000-0000000000a7','w@y54.test'), ('54000000-0000-0000-0000-0000000000a8','z@y54.test');
insert into public.companies (id, name) values ('54c00000-0000-0000-0000-000000000001','C54'), ('54c00000-0000-0000-0000-000000000002','Y54');
insert into public.company_members (company_id, user_id, role) values
 ('54c00000-0000-0000-0000-000000000001','54000000-0000-0000-0000-0000000000a1','owner'),
 ('54c00000-0000-0000-0000-000000000001','54000000-0000-0000-0000-0000000000a2','office'),
 ('54c00000-0000-0000-0000-000000000001','54000000-0000-0000-0000-0000000000a3','field'),
 ('54c00000-0000-0000-0000-000000000001','54000000-0000-0000-0000-0000000000a4','field'),
 ('54c00000-0000-0000-0000-000000000001','54000000-0000-0000-0000-0000000000a5','field'),
 ('54c00000-0000-0000-0000-000000000002','54000000-0000-0000-0000-0000000000a8','owner'),
 ('54c00000-0000-0000-0000-000000000002','54000000-0000-0000-0000-0000000000a7','field');
update public.company_members set foreman = true where user_id = '54000000-0000-0000-0000-0000000000a5';
insert into public.projects (id, company_id, name) values ('54d00000-0000-0000-0000-000000000001','54c00000-0000-0000-0000-000000000001','Willow');
insert into public.project_guests (project_id, user_id, company_id, role) values
 ('54d00000-0000-0000-0000-000000000001','54000000-0000-0000-0000-0000000000a6','54c00000-0000-0000-0000-000000000001','client');
insert into public.hub_docs (company_id, path, parent, doc_id, data, money) values
 ('54c00000-0000-0000-0000-000000000001','projects/willow','projects','willow','{"name":"225 N Willow"}',false),
 ('54c00000-0000-0000-0000-000000000001','projects/fox','projects','fox','{"name":"Fox Farm"}',false);
insert into public.job_sites (company_id, project_ref, lat, lng, radius_m, source) values
 ('54c00000-0000-0000-0000-000000000001','willow',38.47,-107.87,300,'manual');
insert into public.time_consents (company_id, user_id, notice)
  select '54c00000-0000-0000-0000-000000000001', u, 'Location only at clock in and clock out.'
  from unnest(array['54000000-0000-0000-0000-0000000000a3','54000000-0000-0000-0000-0000000000a4','54000000-0000-0000-0000-0000000000a5','54000000-0000-0000-0000-0000000000a6']::uuid[]) u;
insert into public.time_consents (company_id, user_id, notice) values ('54c00000-0000-0000-0000-000000000002','54000000-0000-0000-0000-0000000000a7','Location only at clock in and clock out.');
-- fixed tap times for this file (now() moves between statements)
create temp table tt as select date_trunc('second', now()) - interval '7 hours' as t_in, date_trunc('second', now()) - interval '40 minutes' as t_out;
grant select on tt to authenticated, anon;
-- the 6 pm Denver cutoff would auto-close shifts mid-test after 6 pm; 12 h after clock-in here (as time_other.sql)
create or replace function private.cutoff_of(t timestamptz)
returns timestamptz language sql stable set search_path = '' as $$ select t + interval '12 hours' $$;

-- ===== the table: an offline mark always has its sent time =====
select pg_temp.blocked($q$insert into public.time_entries (company_id, user_id, project_ref, clock_in, clock_out, in_flag) values ('54c00000-0000-0000-0000-000000000001','54000000-0000-0000-0000-0000000000a3','fox',now() - interval '30 days',now() - interval '29 days','offline')$q$, 'table: offline in-flag without a sent time');
select pg_temp.blocked($q$insert into public.time_entries (company_id, user_id, project_ref, clock_in, clock_out, out_flag) values ('54c00000-0000-0000-0000-000000000001','54000000-0000-0000-0000-0000000000a3','fox',now() - interval '30 days',now() - interval '29 days','offline')$q$, 'table: offline out-flag without a sent time');
-- no way to name someone else: the function has no person argument
select pg_temp.check(not exists (select 1 from pg_proc where proname = 'time_clock_offline' and array_to_string(proargnames, ',') ~ 'user'), 'time_clock_offline takes a person (crew taps must stay live)');

set role authenticated;
-- ===== bad times and values (worker A) =====
select pg_temp.login('54000000-0000-0000-0000-0000000000a3');
select pg_temp.blocked($q$select public.time_clock_offline('54c00000-0000-0000-0000-000000000001','in',now() + interval '10 minutes','willow')$q$, 'tapped time in the future');
select pg_temp.blocked($q$select public.time_clock_offline('54c00000-0000-0000-0000-000000000001','in',now() - interval '12 hours 5 minutes','willow')$q$, 'tapped time more than 12 hours ago');
select pg_temp.blocked($q$select public.time_clock_offline('54c00000-0000-0000-0000-000000000001','in',null,'willow')$q$, 'no tapped time');
select pg_temp.blocked($q$select public.time_clock_offline('54c00000-0000-0000-0000-000000000001','crew_in',now() - interval '1 hour','willow')$q$, 'unknown action');
select pg_temp.blocked($q$select public.time_clock_offline('54c00000-0000-0000-0000-000000000001','in',now() - interval '1 hour','nope')$q$, 'unknown project');
select pg_temp.blocked($q$select public.time_clock_offline('54c00000-0000-0000-0000-000000000001','in',now() - interval '1 hour','_other',p_place => 'SSN 123-45-6789')$q$, 'C3 in an offline Other place');
select pg_temp.blocked($q$select public.time_clock_offline('54c00000-0000-0000-0000-000000000001','out',now() - interval '1 hour')$q$, 'clock out while not clocked in');
select pg_temp.check((select count(*) from public.time_entries) = 0, 'a refused offline tap left an entry');

-- ===== outsiders =====
select pg_temp.login('54000000-0000-0000-0000-0000000000a6');   -- client guest on a project of C (has even "accepted" a notice)
select pg_temp.blocked($q$select public.time_clock_offline('54c00000-0000-0000-0000-000000000001','in',now() - interval '1 hour','willow')$q$, 'client guest clocked in offline');
select pg_temp.login('54000000-0000-0000-0000-0000000000a7');   -- worker of company Y
select pg_temp.blocked($q$select public.time_clock_offline('54c00000-0000-0000-0000-000000000001','in',now() - interval '1 hour','willow')$q$, 'other company clocked into C offline');
reset role; set role anon;
select pg_temp.login(null);
select pg_temp.blocked($q$select public.time_clock_offline('54c00000-0000-0000-0000-000000000001','in',now() - interval '1 hour','willow')$q$, 'anon offline clock in');
reset role; set role authenticated;

-- ===== clock in offline: tapped time, flagged, history note =====
select pg_temp.login('54000000-0000-0000-0000-0000000000a3');
select pg_temp.allowed($q$select public.time_clock_offline('54c00000-0000-0000-0000-000000000001','in',(select t_in from tt),'willow')$q$, 'A offline clock in (7 h ago)');
select pg_temp.check((select clock_in = (select t_in from tt) and in_flag = 'offline' and in_sent_at > clock_in + interval '6 hours' and in_lat is null and in_dist_m is null
                        and project_name = '225 N Willow' from public.time_entries where clock_out is null), 'offline clock in stored wrong (time, flag, sent time or location)');
select pg_temp.check((select reason like 'Recorded offline: tapped %, sent %' from public.time_entry_changes where action = 'clock_in'
                        and entry_id = (select id from public.time_entries where clock_out is null)), 'history has no "Recorded offline" note');
-- the same tap again (lost answer): same entry, nothing doubled
select pg_temp.allowed($q$select public.time_clock_offline('54c00000-0000-0000-0000-000000000001','in',(select t_in from tt),'willow')$q$, 'repeat of the same offline tap');
select pg_temp.check((select count(*) from public.time_entries) = 1, 'a repeated offline tap made a second entry');
select pg_temp.blocked($q$select public.time_clock_offline('54c00000-0000-0000-0000-000000000001','in',now() - interval '2 hours','fox')$q$, 'second offline clock in while on the clock');
-- out before the shift's own clock-in
select pg_temp.blocked($q$select public.time_clock_offline('54c00000-0000-0000-0000-000000000001','out',(select t_in from tt) - interval '5 minutes')$q$, 'offline clock out before the clock-in');

-- ===== someone else's shift: B can't close A's =====
select pg_temp.login('54000000-0000-0000-0000-0000000000a4');
select pg_temp.blocked($q$select public.time_clock_offline('54c00000-0000-0000-0000-000000000001','out',now() - interval '1 hour',p_lunch => '30')$q$, 'B closed a shift that is not theirs');
select pg_temp.check((select count(*) from public.time_entries) = 0, 'coworker B sees A''s entry (or its offline times)');
select pg_temp.blocked($q$update public.time_entries set in_flag = 'ok', in_sent_at = null$q$, 'direct write of the offline columns');
select pg_temp.login('54000000-0000-0000-0000-0000000000a3');
select pg_temp.check((select clock_out is null from public.time_entries), 'A''s shift was closed by someone else');
select pg_temp.blocked($q$update public.time_entries set in_sent_at = null, in_flag = 'ok'$q$, 'A rewrote their own offline mark');

-- ===== clock out offline: a 7-hour day needs the lunch answer =====
select pg_temp.blocked($q$select public.time_clock_offline('54c00000-0000-0000-0000-000000000001','out',(select t_out from tt))$q$, 'offline clock out of a long day without the lunch answer');
select pg_temp.allowed($q$select public.time_clock_offline('54c00000-0000-0000-0000-000000000001','out',(select t_out from tt),p_lat => 38.47,p_lng => -107.87,p_acc => 10,p_work => '{framing}',p_lunch => '30')$q$, 'A offline clock out with lunch');
select pg_temp.check((select clock_out = (select t_out from tt) and out_flag = 'offline' and out_sent_at is not null and out_lat = 38.47 and out_dist_m < 50
                        and break_min = 30 and work = '{framing}' from public.time_entries), 'offline clock out stored wrong (time, flag, reading, lunch or work)');
select pg_temp.allowed($q$select public.time_clock_offline('54c00000-0000-0000-0000-000000000001','out',(select t_out from tt),p_lunch => '30')$q$, 'repeat of the same offline clock out');
select pg_temp.check((select count(*) from public.time_entries) = 1, 'repeated clock out changed the entries');
-- before the last clock-out
select pg_temp.blocked($q$select public.time_clock_offline('54c00000-0000-0000-0000-000000000001','in',(select t_out from tt) - interval '10 minutes','fox')$q$, 'offline clock in before the last clock-out');

-- ===== switch offline =====
select pg_temp.allowed($q$select public.time_clock_offline('54c00000-0000-0000-0000-000000000001','in',now() - interval '30 minutes','fox')$q$, 'A offline clock in after the last clock-out');
select pg_temp.blocked($q$select public.time_clock_offline('54c00000-0000-0000-0000-000000000001','switch',now() - interval '20 minutes','fox')$q$, 'offline switch to the job you are on');
select pg_temp.allowed($q$select public.time_clock_offline('54c00000-0000-0000-0000-000000000001','switch',now() - interval '20 minutes','_other',p_place => 'Home Depot',p_work => '{material}')$q$, 'A offline switch to Other');
select pg_temp.check((select count(*) from public.time_entries where project_ref = 'fox' and out_flag = 'offline' and in_flag = 'offline' and clock_out is not null) = 1
                 and (select count(*) from public.time_entries where other_place = 'Home Depot' and in_flag = 'offline' and clock_out is null) = 1, 'offline switch stored wrong');
select pg_temp.allowed($q$select public.time_clock_offline('54c00000-0000-0000-0000-000000000001','out',now() - interval '5 minutes')$q$, 'A offline clock out (day already has lunch)');

-- ===== a clock-out that arrives after the sweep auto-closed the shift =====
reset role;
insert into public.time_entries (company_id, user_id, project_ref, project_name, clock_in, clock_out, in_flag, out_flag, out_status, break_min)
values ('54c00000-0000-0000-0000-000000000001','54000000-0000-0000-0000-0000000000a4','willow','225 N Willow', now() - interval '11 hours', now() - interval '1 hour', 'ok', 'auto', 'auto_closed', 0);
-- and an approved auto-closed shift of the foreman: never reopened
insert into public.time_entries (company_id, user_id, project_ref, project_name, clock_in, clock_out, in_flag, out_flag, out_status, approved_at)
values ('54c00000-0000-0000-0000-000000000001','54000000-0000-0000-0000-0000000000a5','willow','225 N Willow', now() - interval '11 hours', now() - interval '1 hour', 'ok', 'auto', 'auto_closed', now());
set role authenticated;
select pg_temp.login('54000000-0000-0000-0000-0000000000a4');
select pg_temp.allowed($q$select public.time_clock_offline('54c00000-0000-0000-0000-000000000001','out',now() - interval '3 hours',p_lunch => '45')$q$, 'B offline clock out after the auto-close');
select pg_temp.check((select out_status is null and out_flag = 'offline' and clock_out < now() - interval '2 hours 59 minutes' and break_min = 45 from public.time_entries), 'auto-closed shift not closed at the tapped time');
select pg_temp.login('54000000-0000-0000-0000-0000000000a5');
select pg_temp.blocked($q$select public.time_clock_offline('54c00000-0000-0000-0000-000000000001','out',now() - interval '3 hours',p_lunch => '30')$q$, 'offline clock out changed an approved entry');
select pg_temp.blocked($q$select public.time_clock_offline('54c00000-0000-0000-0000-000000000001','in',now() - interval '3 hours','fox')$q$, 'offline clock in inside an approved shift (before the last clock-out)');
select pg_temp.check((select approved_at is not null and out_status = 'auto_closed' from public.time_entries), 'approved entry changed');

-- ===== the office sees the mark and the times =====
select pg_temp.login('54000000-0000-0000-0000-0000000000a2');
select pg_temp.check((select count(*) from public.time_entries where (in_flag = 'offline' and in_sent_at is not null) or (out_flag = 'offline' and out_sent_at is not null)) = 4, 'office does not see the offline marks');

reset role;
create or replace function private.cutoff_of(t timestamptz)
returns timestamptz language sql stable set search_path = '' as $$
  select ((t at time zone 'America/Denver')::date + time '18:00') at time zone 'America/Denver'
$$;
\o
select case when count(*) = 0 then 'ALL OFFLINE CLOCK TESTS PASSED' else 'FAILED: ' || string_agg(why, '; ') end from pg_temp.failures;
do $$ begin if exists (select 1 from pg_temp.failures) then raise exception 'offline clock tests failed'; end if; end $$;
