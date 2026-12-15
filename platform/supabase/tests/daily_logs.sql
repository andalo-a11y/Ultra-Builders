-- Daily logs and client updates (0042; plan docs/plans/daily-logs.md, DATA-MAP §8ag).
-- Cast on company P: owner o, office f, foreman d (assigned to J on the website), field e (not assigned, clocked in on J
-- yesterday), field n (nothing to do with J); portal guests on J: client c (Updates switched on), client c2 (Updates
-- off), architect ar (off, then switched on), sub s; another company Q: owner z; signed-out people.
-- What must hold (plan §2 and §6):
--   * per-person hours are office-only: field staff get names and the crew TOTAL, never minutes per person, on every path;
--   * only people on the job (managers, field assigned or clocked in there) read or write a log; nobody else at all;
--   * only owner / admin / office sign off; a signed-off log is locked on every write path (owner and the database owner
--     included); later changes are dated notes, append-only;
--   * EAS Framing is our payroll crew: never listed as a sub (typed or picked) and never offered in the sub list;
--   * clients see only PUBLISHED updates of THEIR project, only with the Updates screen on; architects only if switched
--     on; subs never (the screen can't even be switched on for them); drafts and withdrawn updates are never shown;
--     the photos of a published update open for exactly those people;
--   * the weather store and the 4:30 pm reminder are the server's only.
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
create function pg_temp.co() returns uuid language sql immutable as $$ select 'd2000000-0000-0000-0000-000000000001'::uuid $$;
create function pg_temp.qco() returns uuid language sql immutable as $$ select 'd2000000-0000-0000-0000-000000000002'::uuid $$;
create function pg_temp.d1() returns date language sql stable as $$ select (now() at time zone 'America/Denver')::date - 1 $$;
create function pg_temp.d2() returns date language sql stable as $$ select (now() at time zone 'America/Denver')::date - 2 $$;
create function pg_temp.ver(d date) returns int language sql stable security definer as $$
  select version from public.daily_logs where company_id = pg_temp.co() and project_ref = 'j1' and log_date = d
$$;
grant execute on all functions in schema pg_temp to anon, authenticated, service_role;
create temp table ids (k text, id uuid); grant all on ids to anon, authenticated, service_role;
create temp table toks (k text, t text); grant all on toks to anon, authenticated;
create temp table seen (k text, v text); grant all on seen to anon, authenticated, service_role;
\o /dev/null

insert into auth.users (id, email) values
 ('d1000000-0000-0000-0000-0000000000a1','o@dl.test'), ('d1000000-0000-0000-0000-0000000000a2','f@dl.test'),
 ('d1000000-0000-0000-0000-0000000000a3','d@dl.test'), ('d1000000-0000-0000-0000-0000000000a4','e@dl.test'),
 ('d1000000-0000-0000-0000-0000000000a5','n@dl.test'), ('d1000000-0000-0000-0000-0000000000a6','c@dl.test'),
 ('d1000000-0000-0000-0000-0000000000a7','c2@dl.test'), ('d1000000-0000-0000-0000-0000000000a8','s@dl.test'),
 ('d1000000-0000-0000-0000-0000000000a9','ar@dl.test'), ('d1000000-0000-0000-0000-0000000000b1','z@dl.test');
update public.profiles set full_name = 'Dana Foreman' where id = 'd1000000-0000-0000-0000-0000000000a3';
update public.profiles set full_name = 'Eli Worker' where id = 'd1000000-0000-0000-0000-0000000000a4';
update public.profiles set full_name = 'Fran Office' where id = 'd1000000-0000-0000-0000-0000000000a2';
insert into public.companies (id, name) values (pg_temp.co(), 'DailyCo'), (pg_temp.qco(), 'OtherCo');
insert into private.hub_settings (company_id, mode) values (pg_temp.co(), 'live'), (pg_temp.qco(), 'live');
insert into public.company_members (company_id, user_id, role, foreman) values
 (pg_temp.co(),'d1000000-0000-0000-0000-0000000000a1','owner', false),
 (pg_temp.co(),'d1000000-0000-0000-0000-0000000000a2','office', false),
 (pg_temp.co(),'d1000000-0000-0000-0000-0000000000a3','field', true),
 (pg_temp.co(),'d1000000-0000-0000-0000-0000000000a4','field', false),
 (pg_temp.co(),'d1000000-0000-0000-0000-0000000000a5','field', false),
 (pg_temp.qco(),'d1000000-0000-0000-0000-0000000000b1','owner', false);
insert into public.projects (id, company_id, name, hub_ref) values
 ('d3000000-0000-0000-0000-000000000001', pg_temp.co(), 'J', 'j1'),
 ('d3000000-0000-0000-0000-000000000002', pg_temp.co(), 'K', 'k1'),
 ('d3000000-0000-0000-0000-000000000003', pg_temp.qco(), 'Z', 'j1');
insert into public.project_assignments (project_id, user_id, company_id) values
 ('d3000000-0000-0000-0000-000000000001','d1000000-0000-0000-0000-0000000000a3', pg_temp.co());
insert into public.hub_docs (company_id, path, parent, doc_id, data, money) values
 (pg_temp.co(),'projects/j1','projects','j1','{"name":"J job","address":"1 Main St"}', false),
 (pg_temp.co(),'projects/k1','projects','k1','{"name":"K job"}', false),
 (pg_temp.qco(),'projects/j1','projects','j1','{"name":"Other company job"}', false),
 (pg_temp.co(),'subs/peak','subs','peak','{"name":"Peak Plumbing","group":"sub","trade":"Plumbing","projects":["j1"]}', false),
 (pg_temp.co(),'subs/eas','subs','eas','{"name":"EAS Framing LLC","group":"sub","trade":"Framing","projects":["j1"]}', false),
 (pg_temp.co(),'subs/eas2','subs','eas2','{"name":"Framers Co","aliases":["EAS"],"group":"sub","projects":["j1"]}', false),
 (pg_temp.co(),'projects/j1/events/ev1','projects/j1/events','ev1',
   jsonb_build_object('title','Framing inspection','type','inspection','status','scheduled','date',(now() at time zone 'America/Denver')::date - 1), false),
 (pg_temp.co(),'projects/j1/photos/web_1','projects/j1/photos','web_1',
   jsonb_build_object('date',((now() at time zone 'America/Denver')::date - 1)::text,'count',2,'thumbs',
     jsonb_build_array(jsonb_build_object('f','/_blob/aa110000aa110000aa110000aa110001','name','wall.jpg','by','Dana'),
                       jsonb_build_object('f','/_blob/aa110000aa110000aa110000aa110002','name','roof.jpg','by','Dana'))), false),
 (pg_temp.co(),'projects/k1/photos/web_1','projects/k1/photos','web_1',
   '{"date":"2026-01-01","thumbs":[{"f":"/_blob/bb110000bb110000bb110000bb110001","name":"k.jpg"}]}', false),
 (pg_temp.co(),'projects/j1/invoices/i1','projects/j1/invoices','i1','{"file":"/_blob/cc110000cc110000cc110000cc110001"}', true);
insert into public.hub_files (company_id, id, name, content_type, size_bytes, money, stored) values
 (pg_temp.co(),'aa110000aa110000aa110000aa110001','wall.jpg','image/jpeg',10,false,true),
 (pg_temp.co(),'aa110000aa110000aa110000aa110002','roof.jpg','image/jpeg',10,false,true),
 (pg_temp.co(),'bb110000bb110000bb110000bb110001','k.jpg','image/jpeg',10,false,true),
 (pg_temp.co(),'cc110000cc110000cc110000cc110001','invoice.pdf','application/pdf',10,true,true);
-- the time clock: foreman d 8 h and field e 7.5 h on J yesterday; e also on K two days ago; nobody wrote K's log
insert into public.time_entries (company_id, user_id, project_ref, project_name, clock_in, clock_out, break_min, work, notes) values
 (pg_temp.co(),'d1000000-0000-0000-0000-0000000000a3','j1','J job', ((now() at time zone 'America/Denver')::date - 1 + time '07:00') at time zone 'America/Denver',
   ((now() at time zone 'America/Denver')::date - 1 + time '15:30') at time zone 'America/Denver', 30, '{framing}', 'walls up'),
 (pg_temp.co(),'d1000000-0000-0000-0000-0000000000a4','j1','J job', ((now() at time zone 'America/Denver')::date - 1 + time '07:00') at time zone 'America/Denver',
   ((now() at time zone 'America/Denver')::date - 1 + time '14:30') at time zone 'America/Denver', 0, '{framing,cleanup}', ''),
 (pg_temp.co(),'d1000000-0000-0000-0000-0000000000a4','k1','K job', ((now() at time zone 'America/Denver')::date - 2 + time '07:00') at time zone 'America/Denver',
   ((now() at time zone 'America/Denver')::date - 2 + time '12:00') at time zone 'America/Denver', 0, '{demo}', '');
insert into public.job_sites (company_id, project_ref, lat, lng, source) values (pg_temp.co(), 'j1', 39.739236, -104.990251, 'manual');

-- portals on J: client c (Updates on), client c2 (no Updates), architect ar (no Updates yet), sub s
set role authenticated; select pg_temp.login('d1000000-0000-0000-0000-0000000000a2');   -- office
insert into ids select 'c',  public.contact_save(pg_temp.co(),null,'Cora Client',null,'client',null,'c@dl.test',null);
insert into ids select 'c2', public.contact_save(pg_temp.co(),null,'Carl Client',null,'client',null,'c2@dl.test',null);
insert into ids select 'ar', public.contact_save(pg_temp.co(),null,'Ari Tect','Tect Studio','architect',null,'ar@dl.test',null);
insert into ids select 's',  public.contact_save(pg_temp.co(),null,'Sam Peak','Peak Plumbing','sub','Plumbing','s@dl.test',null);
insert into ids select 'pc',  public.portal_create((select id from ids where k = 'c'),  '{d3000000-0000-0000-0000-000000000001}');
insert into ids select 'pc2', public.portal_create((select id from ids where k = 'c2'), '{d3000000-0000-0000-0000-000000000001}');
insert into ids select 'par', public.portal_create((select id from ids where k = 'ar'), '{d3000000-0000-0000-0000-000000000001}');
insert into ids select 'ps',  public.portal_create((select id from ids where k = 's'),  '{d3000000-0000-0000-0000-000000000001}');
select public.portal_save_screens((select id from ids where k = 'pc'),  '[{"screen":"overview","fields":["address"]}, {"screen":"updates"}]');
select public.portal_save_screens((select id from ids where k = 'pc2'), '[{"screen":"overview","fields":["address"]}]');
select public.portal_save_screens((select id from ids where k = 'par'), '[{"screen":"overview","fields":["address"]}]');
select public.portal_save_screens((select id from ids where k = 'ps'),  '[{"screen":"overview","fields":["address"]}]');
insert into toks select 'c',  public.portal_invite((select id from ids where k = 'pc'));
insert into toks select 'c2', public.portal_invite((select id from ids where k = 'pc2'));
insert into toks select 'ar', public.portal_invite((select id from ids where k = 'par'));
insert into toks select 's',  public.portal_invite((select id from ids where k = 'ps'));
reset role;
set role authenticated; select pg_temp.login('d1000000-0000-0000-0000-0000000000a6'); select public.portal_accept((select t from toks where k = 'c')); reset role;
set role authenticated; select pg_temp.login('d1000000-0000-0000-0000-0000000000a7'); select public.portal_accept((select t from toks where k = 'c2')); reset role;
set role authenticated; select pg_temp.login('d1000000-0000-0000-0000-0000000000a9'); select public.portal_accept((select t from toks where k = 'ar')); reset role;
set role authenticated; select pg_temp.login('d1000000-0000-0000-0000-0000000000a8'); select public.portal_accept((select t from toks where k = 's')); reset role;

-- ======================================================================= 1. who reads and writes a log
-- the foreman (assigned) writes yesterday's log
set role authenticated; select pg_temp.login('d1000000-0000-0000-0000-0000000000a3');
select pg_temp.allowed($q$select public.daily_log_save(pg_temp.co(), 'j1', pg_temp.d1(), '{"work":"Framed the north wall","phase":"Framing"}', 0)$q$, '1 foreman saves a new log');
select pg_temp.check(pg_temp.ver(pg_temp.d1()) = 2, '1 the new log is at version 2');
select pg_temp.blocked($q$select public.daily_log_save(pg_temp.co(), 'j1', pg_temp.d1(), '{"work":"x"}', 1)$q$, '1 a stale save went through');
select pg_temp.blocked($q$select public.daily_log_save(pg_temp.co(), 'j1', pg_temp.d1(), '{"work":"x"}', 0)$q$, '1 a second "new" save overwrote the log');
select pg_temp.blocked($q$select public.daily_log_save(pg_temp.co(), 'j1', (now() at time zone 'America/Denver')::date + 1, '{"work":"x"}', 0)$q$, '1 a log for tomorrow');
select pg_temp.blocked($q$select public.daily_log_save(pg_temp.co(), '_other', pg_temp.d1(), '{"work":"x"}', 0)$q$, '1 a log for "Other location"');
select pg_temp.blocked($q$select public.daily_log_save(pg_temp.co(), 'nope', pg_temp.d1(), '{"work":"x"}', 0)$q$, '1 a log for a project that does not exist');
select pg_temp.blocked(format($q$select public.daily_log_save(pg_temp.co(), 'j1', pg_temp.d1(), '{"work":"x","amount":5}', %s)$q$, pg_temp.ver(pg_temp.d1())), '1 an unknown part (amount) was accepted');
select pg_temp.blocked(format($q$select public.daily_log_save(pg_temp.co(), 'j1', pg_temp.d1(), '{"work":"SSN 123-45-6789"}', %s)$q$, pg_temp.ver(pg_temp.d1())), '1 a C3 number in the work text');
select pg_temp.blocked(format($q$select public.daily_log_save(pg_temp.co(), 'j1', pg_temp.d1(), '{"crewTyped":[{"name":"Al","minutes":600}]}', %s)$q$, pg_temp.ver(pg_temp.d1())), '1 hours typed by hand');
-- photos: this project's site photos only, never another project's or a money file
select pg_temp.allowed(format($q$select public.daily_log_save(pg_temp.co(), 'j1', pg_temp.d1(), '{"photos":["aa110000aa110000aa110000aa110001","aa110000aa110000aa110000aa110002"],"starred":["aa110000aa110000aa110000aa110001"]}', %s)$q$, pg_temp.ver(pg_temp.d1())), '1 foreman attaches this day''s photos');
select pg_temp.blocked(format($q$select public.daily_log_save(pg_temp.co(), 'j1', pg_temp.d1(), '{"photos":["bb110000bb110000bb110000bb110001"]}', %s)$q$, pg_temp.ver(pg_temp.d1())), '1 another project''s photo on the log');
select pg_temp.blocked(format($q$select public.daily_log_save(pg_temp.co(), 'j1', pg_temp.d1(), '{"photos":["cc110000cc110000cc110000cc110001"]}', %s)$q$, pg_temp.ver(pg_temp.d1())), '1 a money file on the log');
-- field e: not assigned but clocked in on J yesterday: on the job
reset role; set role authenticated; select pg_temp.login('d1000000-0000-0000-0000-0000000000a4');
select pg_temp.allowed($q$select public.daily_log_get(pg_temp.co(), 'j1', pg_temp.d1())$q$, '1 field who clocked in on the job reads the log');
select pg_temp.check((select count(*) from public.daily_logs) = 1, '1 field on the job does not see the log row');
-- field n, another company, clients, subs: nothing
reset role; set role authenticated; select pg_temp.login('d1000000-0000-0000-0000-0000000000a5');
select pg_temp.blocked($q$select public.daily_log_get(pg_temp.co(), 'j1', pg_temp.d1())$q$, '1 field not on the job reads the log');
select pg_temp.blocked($q$select public.daily_log_save(pg_temp.co(), 'j1', pg_temp.d2(), '{"work":"x"}', 0)$q$, '1 field not on the job writes a log');
select pg_temp.blocked($q$select public.daily_log_list(pg_temp.co(), 'j1', pg_temp.d2(), pg_temp.d1())$q$, '1 field not on the job lists logs');
select pg_temp.check((select count(*) from public.daily_logs) = 0, '1 field not on the job sees log rows');
select pg_temp.check((select count(*) from public.daily_log_notes) = 0 and (select count(*) from public.daily_log_crew) = 0, '1 field not on the job sees crew or notes');
reset role; set role authenticated; select pg_temp.login('d1000000-0000-0000-0000-0000000000b1');   -- other company's owner
select pg_temp.blocked($q$select public.daily_log_get(pg_temp.co(), 'j1', pg_temp.d1())$q$, '1 another company reads the log');
select pg_temp.blocked($q$select public.daily_log_save(pg_temp.co(), 'j1', pg_temp.d1(), '{"work":"x"}', 3)$q$, '1 another company writes the log');
select pg_temp.blocked($q$select public.daily_log_list(pg_temp.co(), null, pg_temp.d2(), pg_temp.d1())$q$, '1 another company lists all jobs');
select pg_temp.blocked($q$select public.daily_log_export(pg_temp.co(), 'j1', pg_temp.d2(), pg_temp.d1())$q$, '1 another company exports');
select pg_temp.check((select count(*) from public.daily_logs) + (select count(*) from public.daily_log_crew) + (select count(*) from public.client_updates) = 0, '1 another company sees rows');
-- its own company has a project with the same id: the log there has nothing of P's
select pg_temp.allowed($q$select public.daily_log_get(pg_temp.qco(), 'j1', pg_temp.d1())$q$, '1 the other company reads its own job');
select pg_temp.check(public.daily_log_get(pg_temp.qco(), 'j1', pg_temp.d1())::text !~ '(Dana|Eli|Framed|Peak|wall\.jpg)', '1 the other company''s job shows our crew, subs or photos');
reset role;
do $$ declare u text; begin
  foreach u in array array['d1000000-0000-0000-0000-0000000000a6','d1000000-0000-0000-0000-0000000000a7','d1000000-0000-0000-0000-0000000000a8','d1000000-0000-0000-0000-0000000000a9'] loop
    execute 'set role authenticated'; perform pg_temp.login(u::uuid);
    perform pg_temp.blocked($q$select public.daily_log_get(pg_temp.co(), 'j1', pg_temp.d1())$q$, '1 portal guest ' || u || ' reads the log');
    perform pg_temp.blocked($q$select public.daily_log_save(pg_temp.co(), 'j1', pg_temp.d2(), '{"work":"x"}', 0)$q$, '1 portal guest ' || u || ' writes a log');
    perform pg_temp.blocked($q$select public.client_update_list(pg_temp.co(), 'j1')$q$, '1 portal guest ' || u || ' lists staff updates');
    perform pg_temp.check((select count(*) from public.daily_logs) + (select count(*) from public.daily_log_crew) + (select count(*) from public.daily_log_notes)
                          + (select count(*) from public.client_updates) = 0, '1 portal guest ' || u || ' sees rows');
    execute 'reset role';
  end loop;
end $$;
set role anon;
select pg_temp.blocked($q$select public.daily_log_get(pg_temp.co(), 'j1', pg_temp.d1())$q$, '1 signed out reads a log');
select pg_temp.blocked($q$select count(*) from public.daily_logs$q$, '1 signed out reads the table');
select pg_temp.blocked($q$select public.client_updates_portal(pg_temp.co(), 'j1')$q$, '1 signed out reads updates');
reset role;
-- nobody writes the tables directly (functions only), not even the owner
set role authenticated; select pg_temp.login('d1000000-0000-0000-0000-0000000000a1');
select pg_temp.blocked($q$insert into public.daily_logs (company_id, project_ref, log_date) values (pg_temp.co(), 'k1', pg_temp.d2())$q$, '1 owner inserts a log directly');
select pg_temp.blocked($q$update public.daily_logs set work_text = 'x'$q$, '1 owner updates a log directly');
select pg_temp.blocked($q$insert into public.daily_log_crew (log_id, company_id, name, minutes) select id, company_id, 'X', 600 from public.daily_logs limit 1$q$, '1 owner types crew hours');
select pg_temp.blocked($q$insert into public.client_updates (company_id, project_ref, date_from, date_to, title, body, state, published_at) values (pg_temp.co(), 'j1', pg_temp.d1(), pg_temp.d1(), 't', 'b', 'published', now())$q$, '1 owner publishes directly');
reset role;

-- ======================================================================= 2. EAS Framing is never a sub
set role authenticated; select pg_temp.login('d1000000-0000-0000-0000-0000000000a3');
select pg_temp.blocked(format($q$select public.daily_log_save(pg_temp.co(), 'j1', pg_temp.d1(), '{"subs":[{"name":"EAS Framing","count":4}]}', %s)$q$, pg_temp.ver(pg_temp.d1())), '2 EAS Framing typed as a sub');
select pg_temp.blocked(format($q$select public.daily_log_save(pg_temp.co(), 'j1', pg_temp.d1(), '{"subs":[{"name":"eas framing, llc","count":4}]}', %s)$q$, pg_temp.ver(pg_temp.d1())), '2 "eas framing, llc" typed as a sub');
select pg_temp.blocked(format($q$select public.daily_log_save(pg_temp.co(), 'j1', pg_temp.d1(), '{"subs":[{"name":"EAS","count":4}]}', %s)$q$, pg_temp.ver(pg_temp.d1())), '2 "EAS" typed as a sub');
select pg_temp.blocked(format($q$select public.daily_log_save(pg_temp.co(), 'j1', pg_temp.d1(), '{"subs":[{"name":"Framers Co","ref":"eas2","count":4}]}', %s)$q$, pg_temp.ver(pg_temp.d1())), '2 the EAS directory entry (by alias) picked as a sub');
select pg_temp.check(public.daily_log_get(pg_temp.co(), 'j1', pg_temp.d1())->'subOptions' @> '[{"name":"Peak Plumbing","here":true}]', '2 Peak Plumbing missing from the sub list');
select pg_temp.check(public.daily_log_get(pg_temp.co(), 'j1', pg_temp.d1())->>'subOptions' !~* '(eas|framers)', '2 EAS Framing offered as a sub');
select pg_temp.allowed(format($q$select public.daily_log_save(pg_temp.co(), 'j1', pg_temp.d1(), '{"subs":[{"name":"Peak Plumbing","ref":"peak","count":2,"note":"rough-in"}],
  "events":[{"id":"ev1","kind":"inspection","title":"Framing inspection","result":"passed"}],
  "issue":{"any":true,"reason":"weather","note":"Wind stopped the roof crew at 2","costs":true},
  "visitors":[{"name":"Ivy Inspector","company":"City","reason":"Framing"}]}', %s)$q$, pg_temp.ver(pg_temp.d1())), '2 foreman lists a real sub, the inspection and a delay');
select pg_temp.blocked(format($q$select public.daily_log_save(pg_temp.co(), 'j1', pg_temp.d1(), '{"events":[{"id":"zz","kind":"inspection","title":"x"}]}', %s)$q$, pg_temp.ver(pg_temp.d1())), '2 an event of another project');
reset role;

-- ======================================================================= 3. per-person hours are office-only
set role authenticated; select pg_temp.login('d1000000-0000-0000-0000-0000000000a3');   -- foreman, before submit (live from the clock)
insert into seen select 'field-live', public.daily_log_get(pg_temp.co(), 'j1', pg_temp.d1())::text;
select pg_temp.allowed(format($q$select public.daily_log_submit(pg_temp.co(), 'j1', pg_temp.d1(), %s)$q$, pg_temp.ver(pg_temp.d1())), '3 foreman submits');
insert into seen select 'field-snap', public.daily_log_get(pg_temp.co(), 'j1', pg_temp.d1())::text;
select pg_temp.check((select count(*) from public.daily_log_crew) = 0, '3 field reads the crew table (per-person hours)');
insert into seen select 'field-list', public.daily_log_list(pg_temp.co(), 'j1', pg_temp.d2(), pg_temp.d1())::text;
select pg_temp.blocked($q$select public.daily_log_list(pg_temp.co(), null, pg_temp.d2(), pg_temp.d1())$q$, '3 field lists every job');
select pg_temp.blocked($q$select public.daily_log_export(pg_temp.co(), 'j1', pg_temp.d2(), pg_temp.d1())$q$, '3 field exports (hours per person)');
reset role;
select pg_temp.check(v !~ '"minutes"' and v !~ '"approved"' and v ~ 'Dana Foreman' and v ~ 'Eli Worker', '3 field got hours per person: ' || k) from seen where k like 'field-%' and k <> 'field-list';
-- 8.5 h − 30 min break + 7.5 h = 930 minutes in total
select pg_temp.check((v::jsonb->>'crewTotal')::int = 930, '3 crew total is wrong for field: ' || k || ' ' || (v::jsonb->>'crewTotal')) from seen where k in ('field-live', 'field-snap');
select pg_temp.check((select v::jsonb->>'crewFrom' from seen where k = 'field-snap') = 'snapshot', '3 submit did not snapshot the crew');
select pg_temp.check((select status from (select data->>'status' status from public.hub_docs where company_id = pg_temp.co() and path = 'projects/j1/events/ev1') x) = 'done', '3 inspection result did not reach the calendar');
set role authenticated; select pg_temp.login('d1000000-0000-0000-0000-0000000000a2');   -- office
select pg_temp.check(public.daily_log_get(pg_temp.co(), 'j1', pg_temp.d1())->'crew' @> '[{"name":"Dana Foreman","minutes":480},{"name":"Eli Worker","minutes":450}]', '3 office does not get hours per person');
select pg_temp.check((select count(*) from public.daily_log_crew) = 2, '3 office does not read the crew table');
reset role;

-- ======================================================================= 4. sign-off locks the log
set role authenticated; select pg_temp.login('d1000000-0000-0000-0000-0000000000a3');
select pg_temp.blocked(format($q$select public.daily_log_sign_off(pg_temp.co(), 'j1', pg_temp.d1(), %s)$q$, pg_temp.ver(pg_temp.d1())), '4 foreman signs off');
select pg_temp.blocked($q$select public.daily_log_note_add(pg_temp.co(), 'j1', pg_temp.d1(), 'note', null)$q$, '4 a note before sign-off');
reset role; set role authenticated; select pg_temp.login('d1000000-0000-0000-0000-0000000000a4');
select pg_temp.blocked(format($q$select public.daily_log_sign_off(pg_temp.co(), 'j1', pg_temp.d1(), %s)$q$, pg_temp.ver(pg_temp.d1())), '4 field signs off');
reset role; set role authenticated; select pg_temp.login('d1000000-0000-0000-0000-0000000000a2');
select pg_temp.blocked(format($q$select public.daily_log_start_co(pg_temp.co(), 'j1', pg_temp.d1())$q$), '4 change order before sign-off');
select pg_temp.allowed(format($q$select public.daily_log_sign_off(pg_temp.co(), 'j1', pg_temp.d1(), %s)$q$, pg_temp.ver(pg_temp.d1())), '4 office signs off');
reset role;
select pg_temp.check((select state = 'signed_off' and signed_name = 'Fran Office' from public.daily_logs where log_date = pg_temp.d1()), '4 the log is not signed off');
do $$ declare u text; begin
  foreach u in array array['d1000000-0000-0000-0000-0000000000a3','d1000000-0000-0000-0000-0000000000a2','d1000000-0000-0000-0000-0000000000a1'] loop
    execute 'set role authenticated'; perform pg_temp.login(u::uuid);
    perform pg_temp.blocked(format($q$select public.daily_log_save(pg_temp.co(), 'j1', pg_temp.d1(), '{"work":"changed later"}', %s)$q$, pg_temp.ver(pg_temp.d1())), '4 ' || u || ' edits a signed-off log');
    perform pg_temp.blocked(format($q$select public.daily_log_submit(pg_temp.co(), 'j1', pg_temp.d1(), %s)$q$, pg_temp.ver(pg_temp.d1())), '4 ' || u || ' re-submits a signed-off log');
    perform pg_temp.blocked(format($q$select public.daily_log_sign_off(pg_temp.co(), 'j1', pg_temp.d1(), %s)$q$, pg_temp.ver(pg_temp.d1())), '4 ' || u || ' signs off twice');
    execute 'reset role';
  end loop;
end $$;
-- even the database owner (every write path): the trigger refuses
select pg_temp.blocked($q$update public.daily_logs set work_text = 'rewritten' where log_date = pg_temp.d1()$q$, '4 the database owner rewrites a signed-off log');
select pg_temp.blocked($q$update public.daily_logs set state = 'draft', signed_at = null where log_date = pg_temp.d1()$q$, '4 a signed-off log un-signed');
select pg_temp.blocked($q$delete from public.daily_logs where log_date = pg_temp.d1()$q$, '4 a signed-off log deleted');
-- notes: append-only
set role authenticated; select pg_temp.login('d1000000-0000-0000-0000-0000000000a3');
select pg_temp.allowed($q$select public.daily_log_note_add(pg_temp.co(), 'j1', pg_temp.d1(), 'Two more sheets of OSB came at 4 pm', 'late delivery')$q$, '4 foreman adds a note after sign-off');
select pg_temp.blocked($q$select public.daily_log_note_add(pg_temp.co(), 'j1', pg_temp.d1(), 'card 4111 1111 1111 1111', null)$q$, '4 a card number in a note');
select pg_temp.blocked($q$update public.daily_log_notes set body = 'x'$q$, '4 a note edited by its author');
select pg_temp.blocked($q$select public.daily_log_start_co(pg_temp.co(), 'j1', pg_temp.d1())$q$, '4 field starts a change order');
reset role; set role authenticated; select pg_temp.login('d1000000-0000-0000-0000-0000000000a5');
select pg_temp.blocked($q$select public.daily_log_note_add(pg_temp.co(), 'j1', pg_temp.d1(), 'not my job', null)$q$, '4 field not on the job adds a note');
reset role;
select pg_temp.blocked($q$update public.daily_log_notes set body = 'rewritten'$q$, '4 the database owner edits a note');
select pg_temp.blocked($q$delete from public.daily_log_notes$q$, '4 the database owner deletes a note');
select pg_temp.check((select count(*) from public.daily_log_notes) = 1, '4 the note is missing');
-- "start a change-order record": office only, once, no amount, status identified
set role authenticated; select pg_temp.login('d1000000-0000-0000-0000-0000000000a2');
select pg_temp.allowed($q$select public.daily_log_start_co(pg_temp.co(), 'j1', pg_temp.d1())$q$, '4 office starts the change order');
select pg_temp.check((public.daily_log_start_co(pg_temp.co(), 'j1', pg_temp.d1())->>'existing')::boolean, '4 a second change order was started');
reset role;
select pg_temp.check((select count(*) = 1 and bool_and(data->>'status' = 'identified' and not (data ? 'amount') and data->>'notes' ~ 'Daily log')
                        from public.hub_docs where company_id = pg_temp.co() and parent = 'projects/j1/changeOrders'), '4 the change order is not Identified, sourced and without an amount');
select pg_temp.check((select co_ref is not null from public.daily_logs where log_date = pg_temp.d1()), '4 the log does not point at its change order');
select pg_temp.blocked($q$update public.daily_logs set co_ref = 'other' where log_date = pg_temp.d1()$q$, '4 the change-order link changed after it was set');

-- ======================================================================= 5. lists and Missing days
set role authenticated; select pg_temp.login('d1000000-0000-0000-0000-0000000000a2');
select pg_temp.check(public.daily_log_list(pg_temp.co(), null, pg_temp.d2(), pg_temp.d1()) @> jsonb_build_array(
  jsonb_build_object('project','k1','state','missing','people',1), jsonb_build_object('project','j1','state','signed_off','people',2)), '5 the all-jobs list is wrong');
select pg_temp.blocked($q$select public.daily_log_list(pg_temp.co(), null, pg_temp.d1() - 200, pg_temp.d1())$q$, '5 a list over 3 months');
select pg_temp.check(jsonb_array_length(public.daily_log_export(pg_temp.co(), 'j1', pg_temp.d2(), pg_temp.d1())->'logs') = 1, '5 the export is missing the log');
select pg_temp.check(public.daily_log_export(pg_temp.co(), 'j1', pg_temp.d2(), pg_temp.d1())::text ~ 'Two more sheets', '5 the export is missing the note');
reset role;

-- ======================================================================= 6. client updates
set role authenticated; select pg_temp.login('d1000000-0000-0000-0000-0000000000a3');   -- foreman
select pg_temp.blocked($q$select public.client_update_save(pg_temp.co(), 'j1', null, jsonb_build_object('title','t','body','b','from',pg_temp.d1(),'to',pg_temp.d1()), 0)$q$, '6 field writes a client update');
select pg_temp.blocked($q$select public.client_update_source(pg_temp.co(), 'j1', pg_temp.d2(), pg_temp.d1())$q$, '6 field reads the AI source');
reset role; set role authenticated; select pg_temp.login('d1000000-0000-0000-0000-0000000000a2');   -- office
select pg_temp.check(public.client_update_source(pg_temp.co(), 'j1', pg_temp.d2(), pg_temp.d1())::text !~ '(Dana|Eli|Peak|Ivy|Wind stopped|minutes|OSB)', '6 the AI source has crew, subs, visitors, delay notes or notes');
select pg_temp.check(public.client_update_source(pg_temp.co(), 'j1', pg_temp.d2(), pg_temp.d1())::text ~ 'Framed the north wall', '6 the AI source is missing the work');
select pg_temp.blocked($q$select public.client_update_save(pg_temp.co(), 'j1', null, jsonb_build_object('title','t','body','b','from',pg_temp.d1(),'to',pg_temp.d1(),'photos',jsonb_build_array('cc110000cc110000cc110000cc110001')), 0)$q$, '6 a money file on a client update');
select pg_temp.blocked($q$select public.client_update_save(pg_temp.co(), 'j1', null, jsonb_build_object('title','t','body','b','from',pg_temp.d1(),'to',pg_temp.d1(),'photos',jsonb_build_array('bb110000bb110000bb110000bb110001')), 0)$q$, '6 another project''s photo on a client update');
select pg_temp.blocked($q$select public.client_update_save(pg_temp.co(), 'j1', null, jsonb_build_object('title','t','body','b','from',pg_temp.d1() - 40,'to',pg_temp.d1()), 0)$q$, '6 an update over more than a month');
insert into ids select 'u1', (public.client_update_save(pg_temp.co(), 'j1', null, jsonb_build_object('title','Week of framing','body','North wall framed; inspection passed.',
  'from',pg_temp.d2(),'to',pg_temp.d1(),'photos',jsonb_build_array('aa110000aa110000aa110000aa110001'),'ai',true), 0)->>'id')::uuid;
insert into ids select 'u2', (public.client_update_save(pg_temp.co(), 'j1', null, jsonb_build_object('title','Draft only','body','Not ready',
  'from',pg_temp.d1(),'to',pg_temp.d1(),'photos',jsonb_build_array('aa110000aa110000aa110000aa110002')), 0)->>'id')::uuid;
-- editing the AI text clears "AI draft"
select pg_temp.check((select ai_draft from public.client_updates where id = (select id from ids where k = 'u1')), '6 AI draft not marked');
reset role;
-- nobody sees a draft outside the office
set role authenticated; select pg_temp.login('d1000000-0000-0000-0000-0000000000a6');   -- client c (Updates on)
select pg_temp.check(public.client_updates_portal(pg_temp.co(), 'j1') = '[]'::jsonb, '6 the client sees a draft');
select pg_temp.check(not private.hub_guest_file_ok(pg_temp.co(), 'aa110000aa110000aa110000aa110001'), '6 the client opens a draft''s photo');
reset role; set role authenticated; select pg_temp.login('d1000000-0000-0000-0000-0000000000a3');
select pg_temp.check(public.client_update_list(pg_temp.co(), 'j1') = '[]'::jsonb and (select count(*) from public.client_updates) = 0, '6 field sees a draft');
reset role;
-- only the office publishes
set role authenticated; select pg_temp.login('d1000000-0000-0000-0000-0000000000a3');
select pg_temp.blocked(format($q$select public.client_update_publish(pg_temp.co(), %L, 2)$q$, (select id from ids where k = 'u1')), '6 field publishes');
reset role; set role authenticated; select pg_temp.login('d1000000-0000-0000-0000-0000000000b1');
select pg_temp.blocked(format($q$select public.client_update_publish(pg_temp.co(), %L, 1)$q$, (select id from ids where k = 'u1')), '6 another company publishes');
select pg_temp.blocked(format($q$select public.client_update_publish(pg_temp.qco(), %L, 1)$q$, (select id from ids where k = 'u1')), '6 another company publishes through its own company');
reset role; set role authenticated; select pg_temp.login('d1000000-0000-0000-0000-0000000000a2');
select pg_temp.blocked(format($q$select public.client_update_publish(pg_temp.co(), %L, 99)$q$, (select id from ids where k = 'u1')), '6 a stale publish');
select pg_temp.allowed(format($q$select public.client_update_publish(pg_temp.co(), %L, 1)$q$, (select id from ids where k = 'u1')), '6 office publishes');
select pg_temp.blocked(format($q$select public.client_update_save(pg_temp.co(), 'j1', %L, jsonb_build_object('title','Changed','body','Changed','from',pg_temp.d1(),'to',pg_temp.d1()), 2)$q$, (select id from ids where k = 'u1')), '6 a published update edited');
select pg_temp.blocked(format($q$select public.client_update_delete(pg_temp.co(), %L)$q$, (select id from ids where k = 'u1')), '6 a published update deleted');
-- the Updates screen can't be switched on for a sub
select pg_temp.blocked(format($q$select public.portal_save_screens(%L, '[{"screen":"updates"}]')$q$, (select id from ids where k = 'ps')), '6 Updates switched on for a sub');
reset role;
select pg_temp.check((select not ai_draft and published_name = 'Fran Office' from public.client_updates where id = (select id from ids where k = 'u1')), '6 published text still marked AI draft');
select pg_temp.blocked(format($q$update public.client_updates set body = 'rewritten' where id = %L$q$, (select id from ids where k = 'u1')), '6 the database owner rewrites a published update');
select pg_temp.blocked(format($q$delete from public.client_updates where id = %L$q$, (select id from ids where k = 'u1')), '6 the database owner deletes a published update');
-- who sees the published update
create function pg_temp.sees(u uuid) returns boolean language plpgsql as $$
declare r boolean;
begin
  execute 'set role authenticated'; perform pg_temp.login(u);
  r := public.client_updates_portal(pg_temp.co(), 'j1')::text ~ 'Week of framing';
  execute 'reset role'; return r;
end $$;
create function pg_temp.opens(u uuid, f text) returns boolean language plpgsql as $$
declare r boolean;
begin
  execute 'set role authenticated'; perform pg_temp.login(u);
  r := private.hub_guest_file_ok(pg_temp.co(), f);
  execute 'reset role'; return r;
end $$;
grant execute on all functions in schema pg_temp to authenticated;
select pg_temp.check(pg_temp.sees('d1000000-0000-0000-0000-0000000000a6'), '6 the client with Updates on does not see the published update');
select pg_temp.check(pg_temp.opens('d1000000-0000-0000-0000-0000000000a6', 'aa110000aa110000aa110000aa110001'), '6 the client can''t open the update''s photo');
select pg_temp.check(not pg_temp.opens('d1000000-0000-0000-0000-0000000000a6', 'aa110000aa110000aa110000aa110002'), '6 the client opens a photo of a draft');
select pg_temp.check(not pg_temp.opens('d1000000-0000-0000-0000-0000000000a6', 'cc110000cc110000cc110000cc110001'), '6 the client opens a money file');
select pg_temp.check(not pg_temp.sees('d1000000-0000-0000-0000-0000000000a7'), '6 a client without the Updates screen sees updates');
select pg_temp.check(not pg_temp.opens('d1000000-0000-0000-0000-0000000000a7', 'aa110000aa110000aa110000aa110001'), '6 a client without Updates opens the photo');
select pg_temp.check(not pg_temp.sees('d1000000-0000-0000-0000-0000000000a8'), '6 a sub sees updates');
select pg_temp.check(not pg_temp.opens('d1000000-0000-0000-0000-0000000000a8', 'aa110000aa110000aa110000aa110001'), '6 a sub opens the update photo');
select pg_temp.check(not pg_temp.sees('d1000000-0000-0000-0000-0000000000a9'), '6 an architect sees updates before they are switched on');
select pg_temp.check(not pg_temp.sees('d1000000-0000-0000-0000-0000000000b1'), '6 another company sees updates');
select pg_temp.check(not pg_temp.opens('d1000000-0000-0000-0000-0000000000b1', 'aa110000aa110000aa110000aa110001'), '6 another company opens the update photo');
select pg_temp.check(not pg_temp.opens('d1000000-0000-0000-0000-0000000000a5', 'aa110000aa110000aa110000aa110001'), '6 staff are not guests: the guest rule says yes');
set role authenticated; select pg_temp.login('d1000000-0000-0000-0000-0000000000a6');
select pg_temp.check(public.client_updates_portal(pg_temp.co(), 'j1')::text !~ '(Fran|writtenBy|publishedBy|"state"|"ai"|version)', '6 the client sees who wrote it or office details');
select pg_temp.check(public.client_updates_portal(pg_temp.co(), 'k1') = '[]'::jsonb, '6 the client sees another project''s updates');
select pg_temp.check(public.client_updates_portal(pg_temp.qco(), 'j1') = '[]'::jsonb, '6 the client reaches another company''s job');
select pg_temp.blocked(format($q$select public.client_updates_portal_as(%L, 'j1')$q$, (select id from ids where k = 'pc')), '6 a guest uses "open as them"');
reset role;
-- architect: switched on by the office
set role authenticated; select pg_temp.login('d1000000-0000-0000-0000-0000000000a2');
select public.portal_save_screens((select id from ids where k = 'par'), '[{"screen":"overview","fields":["address"]}, {"screen":"updates"}]');
select pg_temp.check(public.client_updates_portal_as((select id from ids where k = 'par'), 'j1')::text ~ 'Week of framing', '6 office "open as them" does not show the architect''s updates');
reset role;
select pg_temp.check(pg_temp.sees('d1000000-0000-0000-0000-0000000000a9'), '6 the architect does not see updates once switched on');
-- field on the job: published only, read only
set role authenticated; select pg_temp.login('d1000000-0000-0000-0000-0000000000a3');
select pg_temp.check(public.client_update_list(pg_temp.co(), 'j1')::text ~ 'Week of framing' and public.client_update_list(pg_temp.co(), 'j1')::text !~ 'Draft only', '6 field on the job: wrong updates');
select pg_temp.check((select count(*) from public.client_updates) = 1, '6 field reads draft rows');
reset role; set role authenticated; select pg_temp.login('d1000000-0000-0000-0000-0000000000a5');
select pg_temp.blocked($q$select public.client_update_list(pg_temp.co(), 'j1')$q$, '6 field not on the job lists updates');
select pg_temp.check((select count(*) from public.client_updates) = 0, '6 field not on the job reads update rows');
reset role;
-- withdraw: gone from the portal and the photo closes, the record stays
set role authenticated; select pg_temp.login('d1000000-0000-0000-0000-0000000000a3');
select pg_temp.blocked(format($q$select public.client_update_withdraw(pg_temp.co(), %L)$q$, (select id from ids where k = 'u1')), '6 field withdraws');
reset role; set role authenticated; select pg_temp.login('d1000000-0000-0000-0000-0000000000a2');
select pg_temp.allowed(format($q$select public.client_update_withdraw(pg_temp.co(), %L)$q$, (select id from ids where k = 'u1')), '6 office withdraws');
reset role;
select pg_temp.check(not pg_temp.sees('d1000000-0000-0000-0000-0000000000a6'), '6 the client still sees a withdrawn update');
select pg_temp.check(not pg_temp.opens('d1000000-0000-0000-0000-0000000000a6', 'aa110000aa110000aa110000aa110001'), '6 the client still opens a withdrawn update''s photo');
select pg_temp.check((select state = 'withdrawn' and withdrawn_name = 'Fran Office' and body ~ 'North wall' from public.client_updates where id = (select id from ids where k = 'u1')), '6 the withdrawn record changed or is gone');
select pg_temp.blocked(format($q$update public.client_updates set state = 'published' where id = %L$q$, (select id from ids where k = 'u1')), '6 a withdrawn update re-published');

-- ======================================================================= 7. the server's jobs
set role authenticated; select pg_temp.login('d1000000-0000-0000-0000-0000000000a1');
select pg_temp.blocked($q$select * from public.daily_log_weather_todo(pg_temp.d1())$q$, '7 owner lists the weather jobs (pins)');
select pg_temp.blocked($q$select public.daily_log_weather_put(pg_temp.co(), 'j1', pg_temp.d1(), '{"cond":"Sunny"}')$q$, '7 owner writes the weather');
select pg_temp.blocked($q$select * from public.push_claim_daily_log()$q$, '7 owner claims the reminders');
select pg_temp.blocked($q$select count(*) from public.daily_log_weather$q$, '7 owner reads the weather table');
select pg_temp.blocked($q$select count(*) from public.daily_log_reminders$q$, '7 owner reads the reminder table');
reset role;
set role service_role;
select pg_temp.check((select count(*) = 1 and bool_and(lat = 39.74 and lng = -104.99) from public.daily_log_weather_todo(pg_temp.d1()) where company_id = pg_temp.co()), '7 the weather job does not get the pin rounded to 2 decimals');
select pg_temp.check(public.daily_log_weather_put(pg_temp.co(), 'j1', pg_temp.d2(), null) = 'retry', '7 a first miss is not "retry"');
select pg_temp.check(public.daily_log_weather_put(pg_temp.co(), 'j1', pg_temp.d2(), null) = 'unavailable', '7 a second miss is not "unavailable"');
select pg_temp.check(public.daily_log_weather_put(pg_temp.co(), 'j1', pg_temp.d1(), '{"cond":"Sunny","hi":71,"lo":44,"precip":0,"wind":12,"station":"KDEN","stationName":"Denver Intl"}') = 'ok', '7 the weather was not stored');
select pg_temp.blocked($q$select public.daily_log_weather_put(pg_temp.co(), 'j1', pg_temp.d1(), '{"cond":"Sunny","name":"Dana"}')$q$, '7 extra data in the weather summary');
select pg_temp.check((select count(*) from public.daily_log_weather_todo(pg_temp.d1()) where company_id = pg_temp.co()) = 0, '7 the weather job asks again for a day it has');
reset role;
set role authenticated; select pg_temp.login('d1000000-0000-0000-0000-0000000000a3');
select pg_temp.check(public.daily_log_get(pg_temp.co(), 'j1', pg_temp.d2())->'weather'->>'status' = 'unavailable', '7 the log does not say weather not available');
reset role;
-- 4:30 pm reminder: Monday 2026-11-16; the foreman clocked in on J that day; field e too (not a foreman)
insert into public.push_subscriptions (user_id, endpoint, p256dh, auth) values
 ('d1000000-0000-0000-0000-0000000000a3', 'https://fcm.googleapis.com/fcm/send/dl-d', repeat('B', 87), repeat('a', 22)),
 ('d1000000-0000-0000-0000-0000000000a4', 'https://fcm.googleapis.com/fcm/send/dl-e', repeat('B', 87), repeat('a', 22));
insert into public.time_entries (company_id, user_id, project_ref, project_name, clock_in, clock_out) values
 (pg_temp.co(),'d1000000-0000-0000-0000-0000000000a3','j1','J job','2026-11-16 07:00 America/Denver','2026-11-16 15:00 America/Denver'),
 (pg_temp.co(),'d1000000-0000-0000-0000-0000000000a4','j1','J job','2026-11-16 07:00 America/Denver','2026-11-16 15:00 America/Denver');
select pg_temp.check((select count(*) from private.push_claim_dl('2026-11-16 16:00 America/Denver')) = 0, '7 reminder before 4:30');
select pg_temp.check((select count(*) from private.push_claim_dl('2026-11-14 16:45 America/Denver')) = 0, '7 reminder on a Saturday');
select pg_temp.check((select count(*) = 1 and bool_and(endpoint ~ 'dl-d' and project_name = 'J job') from private.push_claim_dl('2026-11-16 16:45 America/Denver') where endpoint ~ '/dl-'), '7 the foreman did not get one reminder');  -- other suites' people can share that fixed date
select pg_temp.check((select count(*) from private.push_claim_dl('2026-11-16 17:00 America/Denver')) = 0, '7 a second reminder the same day');

-- ======================================================================= 8. deleting the company takes everything
delete from public.companies where id = pg_temp.co();
select pg_temp.check((select count(*) from public.daily_logs) + (select count(*) from public.daily_log_crew) + (select count(*) from public.daily_log_notes)
                     + (select count(*) from public.client_updates) + (select count(*) from public.daily_log_weather) + (select count(*) from public.daily_log_reminders) = 0,
                     '8 rows left after the company was deleted');

\o
select case when count(*) = 0 then 'ALL DAILY LOG TESTS PASSED' else 'FAILURES: ' || string_agg(why, E'\n') end from failures;
do $$ begin if exists (select 1 from failures) then raise exception 'daily log tests failed'; end if; end $$;
