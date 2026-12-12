-- 0054 B: real-phone Hub speed timer (public.hub_speed, hub_speed_add, hub_speed_summary). Attack cases first:
-- another company, a guest (client), anon, direct writes, a worker / office reading the timings, bad values, more
-- than 200 reports a day, the 60-day retention, the rate-limit counter kept private.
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

-- company C: owner O, admin D, office F, worker A, client guest G; company Y: owner Z
insert into auth.users (id, email) values
 ('55000000-0000-0000-0000-0000000000a1','o@c55.test'), ('55000000-0000-0000-0000-0000000000a2','d@c55.test'),
 ('55000000-0000-0000-0000-0000000000a3','f@c55.test'), ('55000000-0000-0000-0000-0000000000a4','a@c55.test'),
 ('55000000-0000-0000-0000-0000000000a5','g@client55.test'), ('55000000-0000-0000-0000-0000000000a6','z@y55.test');
insert into public.companies (id, name) values ('55c00000-0000-0000-0000-000000000001','C55'), ('55c00000-0000-0000-0000-000000000002','Y55');
insert into public.company_members (company_id, user_id, role) values
 ('55c00000-0000-0000-0000-000000000001','55000000-0000-0000-0000-0000000000a1','owner'),
 ('55c00000-0000-0000-0000-000000000001','55000000-0000-0000-0000-0000000000a2','admin'),
 ('55c00000-0000-0000-0000-000000000001','55000000-0000-0000-0000-0000000000a3','office'),
 ('55c00000-0000-0000-0000-000000000001','55000000-0000-0000-0000-0000000000a4','field'),
 ('55c00000-0000-0000-0000-000000000002','55000000-0000-0000-0000-0000000000a6','owner');
insert into public.projects (id, company_id, name) values ('55d00000-0000-0000-0000-000000000001','55c00000-0000-0000-0000-000000000001','Willow');
insert into public.project_guests (project_id, user_id, company_id, role) values
 ('55d00000-0000-0000-0000-000000000001','55000000-0000-0000-0000-0000000000a5','55c00000-0000-0000-0000-000000000001','client');
-- a report older than 60 days (removed by the next report)
insert into public.hub_speed (company_id, at, device, view, form, net, first_ms, usable_ms, load_ms, kb)
values ('55c00000-0000-0000-0000-000000000001', now() - interval '61 days', 'olddeviceolddevice', 'project', 'phone', '3g', 900, 2000, 3000, 400);
-- company Y's own report
insert into public.hub_speed (company_id, device, view, form, net, first_ms, usable_ms, load_ms, kb)
values ('55c00000-0000-0000-0000-000000000002', 'ydeviceydeviceyde', 'today', 'desktop', '4g', 500, 900, 1200, 300);

-- the table shape refuses bad values even for the database owner
select pg_temp.blocked($q$insert into public.hub_speed (company_id, device, view, form, net) values ('55c00000-0000-0000-0000-000000000001','https://x/hub?project=1','project','phone','4g')$q$, 'table: a URL as the device id');

set role authenticated;
-- ===== a worker reports; bad values refused =====
select pg_temp.login('55000000-0000-0000-0000-0000000000a4');
select pg_temp.allowed($q$select public.hub_speed_add('55c00000-0000-0000-0000-000000000001','devAdevAdevAdevA1','project','phone','3g',800,1900,2600,350,true)$q$, 'worker reports a page load');
select pg_temp.blocked($q$select public.hub_speed_add('55c00000-0000-0000-0000-000000000001','devAdevAdevAdevA1','today','phone','weird',600,1200,2000,300,false)$q$, 'unknown connection type');
select pg_temp.blocked($q$select public.hub_speed_add('55c00000-0000-0000-0000-000000000001','short','project','phone','4g',1,1,1,1,false)$q$, 'device id too short');
select pg_temp.blocked($q$select public.hub_speed_add('55c00000-0000-0000-0000-000000000001','devAdevAdevAdevA1','projects/123/punch','phone','4g',1,1,1,1,false)$q$, 'a path as the view');
select pg_temp.blocked($q$select public.hub_speed_add('55c00000-0000-0000-0000-000000000001','devAdevAdevAdevA1','project','tablet','4g',1,1,1,1,false)$q$, 'unknown form');
select pg_temp.blocked($q$select public.hub_speed_add('55c00000-0000-0000-0000-000000000001','devAdevAdevAdevA1','project','phone','4g',-1,1,1,1,false)$q$, 'negative time');
select pg_temp.blocked($q$select public.hub_speed_add('55c00000-0000-0000-0000-000000000001','devAdevAdevAdevA1','project','phone','4g',1,999999,1,1,false)$q$, 'absurd time');
select pg_temp.blocked($q$select public.hub_speed_add('55c00000-0000-0000-0000-000000000001','devAdevAdevAdevA1','project','phone','4g',1,1,1,9999999,false)$q$, 'absurd size');
-- the worker can't read the timings, the counter, or write the table directly
select pg_temp.check((select count(*) from public.hub_speed) = 0, 'worker reads speed reports');
select pg_temp.blocked($q$select count(*) from private.hub_speed_quota$q$, 'worker reads the rate-limit counter');
select pg_temp.blocked($q$insert into public.hub_speed (company_id, device, view, form, net) values ('55c00000-0000-0000-0000-000000000001','devAdevAdevAdevA1','project','phone','4g')$q$, 'worker inserts directly');
select pg_temp.blocked($q$select * from public.hub_speed_summary('55c00000-0000-0000-0000-000000000001',7,'day')$q$, 'worker reads the summary');

-- ===== office: staff, may report, may not read =====
select pg_temp.login('55000000-0000-0000-0000-0000000000a3');
select pg_temp.allowed($q$select public.hub_speed_add('55c00000-0000-0000-0000-000000000001','devFdevFdevFdevF1','today','desktop','4g',400,700,900,250,false)$q$, 'office reports a page load');
select pg_temp.check((select count(*) from public.hub_speed) = 0, 'office reads speed reports');
select pg_temp.blocked($q$select * from public.hub_speed_summary('55c00000-0000-0000-0000-000000000001',7,'day')$q$, 'office reads the summary');

-- ===== outsiders =====
select pg_temp.login('55000000-0000-0000-0000-0000000000a5');
select pg_temp.blocked($q$select public.hub_speed_add('55c00000-0000-0000-0000-000000000001','devGdevGdevGdevG1','project','phone','4g',1,1,1,1,false)$q$, 'client guest reports into C');
select pg_temp.check((select count(*) from public.hub_speed) = 0, 'client guest reads speed reports');
select pg_temp.login('55000000-0000-0000-0000-0000000000a6');
select pg_temp.blocked($q$select public.hub_speed_add('55c00000-0000-0000-0000-000000000001','devZdevZdevZdevZ1','project','phone','4g',1,1,1,1,false)$q$, 'other company reports into C');
select pg_temp.check((select count(*) from public.hub_speed where company_id = '55c00000-0000-0000-0000-000000000001') = 0, 'other company owner reads C''s reports');
select pg_temp.blocked($q$select * from public.hub_speed_summary('55c00000-0000-0000-0000-000000000001',7,'day')$q$, 'other company owner reads C''s summary');
select pg_temp.check((select count(*) from public.hub_speed) = 1, 'owner Z does not see Y''s own report');
reset role; set role anon;
select pg_temp.login(null);
select pg_temp.blocked($q$select public.hub_speed_add('55c00000-0000-0000-0000-000000000001','devNdevNdevNdevN1','project','phone','4g',1,1,1,1,false)$q$, 'anon reports');
select pg_temp.blocked($q$select count(*) from public.hub_speed$q$, 'anon reads');
reset role; set role authenticated;

-- ===== owner / admin read; no updates or deletes =====
select pg_temp.login('55000000-0000-0000-0000-0000000000a1');
select pg_temp.check((select count(*) from public.hub_speed where company_id = '55c00000-0000-0000-0000-000000000001') = 2, 'owner does not see the reports (or the 61-day-old one is still there)');
select pg_temp.check((select count(*) from public.hub_speed where device = 'ydeviceydeviceyde') = 0, 'owner of C sees company Y''s report');
select pg_temp.check((select loads = 1 and usable_p50 = 1900 and from_copy = 1 from public.hub_speed_summary('55c00000-0000-0000-0000-000000000001',7,'day') where form = 'phone'), 'summary per day wrong');
select pg_temp.check((select count(*) from public.hub_speed_summary('55c00000-0000-0000-0000-000000000001',30,'net')) = 2, 'summary per connection wrong');
select pg_temp.blocked($q$select * from public.hub_speed_summary('55c00000-0000-0000-0000-000000000001',365,'day')$q$, 'summary over more than 60 days');
select pg_temp.blocked($q$update public.hub_speed set usable_ms = 1$q$, 'owner rewrites timings');
select pg_temp.blocked($q$delete from public.hub_speed$q$, 'owner deletes timings directly');
select pg_temp.login('55000000-0000-0000-0000-0000000000a2');
select pg_temp.check((select count(*) from public.hub_speed) = 2, 'admin does not see the reports');

-- ===== rate limit: 200 a person a day =====
reset role;
update private.hub_speed_quota set n = 200 where user_id = '55000000-0000-0000-0000-0000000000a4';
set role authenticated;
select pg_temp.login('55000000-0000-0000-0000-0000000000a4');
select pg_temp.check(public.hub_speed_add('55c00000-0000-0000-0000-000000000001','devAdevAdevAdevA1','project','phone','4g',1,1,1,1,false) = false, 'report 201 of the day was accepted');
reset role;
select pg_temp.check((select count(*) from public.hub_speed where company_id = '55c00000-0000-0000-0000-000000000001') = 2, 'report over the daily limit was stored');
select pg_temp.check((select count(*) from public.hub_speed where device = 'olddeviceolddevice') = 0, 'report older than 60 days kept');
select pg_temp.check(not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'hub_speed' and column_name ~ 'user|name|url|path|project|lat|lng'), 'hub_speed has a personal or record column');

\o
select case when count(*) = 0 then 'ALL HUB SPEED TESTS PASSED' else 'FAILED: ' || string_agg(why, '; ') end from pg_temp.failures;
do $$ begin if exists (select 1 from pg_temp.failures) then raise exception 'hub speed tests failed'; end if; end $$;
