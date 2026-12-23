-- The project journal (0059; plan docs/plans/project-journal.md, DATA-MAP §8ag). Same cast as daily_logs.sql: company P
-- (owner o, office f, foreman d, field e who clocked in on J, field n who has nothing to do with J), portal guests on J
-- (client c with Updates on, client c2 without, architect ar without, sub s), another company's owner z, signed-out people.
-- What must hold:
--   * days work themselves out, for people on the job only; no hours or money in them;
--   * only owner / admin / office approve, hold or take back; two approvers never overwrite each other;
--   * clients see approved days only, with exactly the approved text and photos: never names, notes, hours, punch titles,
--     who approved, unshared days, or photos that came later or were left out; subs never see anything;
--   * a photo opens for a client only while a shared day holds it; only that day's own non-money photos can be shared;
--   * the record of what a client was shown can't be edited or deleted, by anyone, except with the whole company.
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
create function pg_temp.co() returns uuid language sql immutable as $$ select 'e9200000-0000-0000-0000-000000000001'::uuid $$;
create function pg_temp.qco() returns uuid language sql immutable as $$ select 'e9200000-0000-0000-0000-000000000002'::uuid $$;
create function pg_temp.d1() returns date language sql stable as $$ select (now() at time zone 'America/Denver')::date - 1 $$;
create function pg_temp.d2() returns date language sql stable as $$ select (now() at time zone 'America/Denver')::date - 2 $$;
grant execute on all functions in schema pg_temp to anon, authenticated, service_role;
create temp table ids (k text, id uuid); grant all on ids to anon, authenticated, service_role;
create temp table toks (k text, t text); grant all on toks to anon, authenticated;
create temp table seen (k text, v text); grant all on seen to anon, authenticated, service_role;
\o /dev/null

insert into auth.users (id, email) values
 ('e9100000-0000-0000-0000-0000000000a1','o@jn.test'), ('e9100000-0000-0000-0000-0000000000a2','f@jn.test'),
 ('e9100000-0000-0000-0000-0000000000a3','d@jn.test'), ('e9100000-0000-0000-0000-0000000000a4','e@jn.test'),
 ('e9100000-0000-0000-0000-0000000000a5','n@jn.test'), ('e9100000-0000-0000-0000-0000000000a6','c@jn.test'),
 ('e9100000-0000-0000-0000-0000000000a7','c2@jn.test'), ('e9100000-0000-0000-0000-0000000000a8','s@jn.test'),
 ('e9100000-0000-0000-0000-0000000000a9','ar@jn.test'), ('e9100000-0000-0000-0000-0000000000b1','z@jn.test');
update public.profiles set full_name = 'Dana Foreman' where id = 'e9100000-0000-0000-0000-0000000000a3';
update public.profiles set full_name = 'Eli Worker' where id = 'e9100000-0000-0000-0000-0000000000a4';
update public.profiles set full_name = 'Fran Office' where id = 'e9100000-0000-0000-0000-0000000000a2';
insert into public.companies (id, name) values (pg_temp.co(), 'JournalCo'), (pg_temp.qco(), 'OtherJn');
insert into private.hub_settings (company_id, mode) values (pg_temp.co(), 'live'), (pg_temp.qco(), 'live');
insert into public.company_members (company_id, user_id, role, foreman) values
 (pg_temp.co(),'e9100000-0000-0000-0000-0000000000a1','owner', false),
 (pg_temp.co(),'e9100000-0000-0000-0000-0000000000a2','office', false),
 (pg_temp.co(),'e9100000-0000-0000-0000-0000000000a3','field', true),
 (pg_temp.co(),'e9100000-0000-0000-0000-0000000000a4','field', false),
 (pg_temp.co(),'e9100000-0000-0000-0000-0000000000a5','field', false),
 (pg_temp.qco(),'e9100000-0000-0000-0000-0000000000b1','owner', false);
insert into public.projects (id, company_id, name, hub_ref) values
 ('e9300000-0000-0000-0000-000000000001', pg_temp.co(), 'J', 'j1'),
 ('e9300000-0000-0000-0000-000000000002', pg_temp.co(), 'K', 'k1'),
 ('e9300000-0000-0000-0000-000000000003', pg_temp.qco(), 'Z', 'j1');
insert into public.project_assignments (project_id, user_id, company_id) values
 ('e9300000-0000-0000-0000-000000000001','e9100000-0000-0000-0000-0000000000a3', pg_temp.co());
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
 (pg_temp.co(),'e9100000-0000-0000-0000-0000000000a3','j1','J job', ((now() at time zone 'America/Denver')::date - 1 + time '07:00') at time zone 'America/Denver',
   ((now() at time zone 'America/Denver')::date - 1 + time '15:30') at time zone 'America/Denver', 30, '{framing}', 'walls up'),
 (pg_temp.co(),'e9100000-0000-0000-0000-0000000000a4','j1','J job', ((now() at time zone 'America/Denver')::date - 1 + time '07:00') at time zone 'America/Denver',
   ((now() at time zone 'America/Denver')::date - 1 + time '14:30') at time zone 'America/Denver', 0, '{framing,cleanup}', ''),
 (pg_temp.co(),'e9100000-0000-0000-0000-0000000000a4','k1','K job', ((now() at time zone 'America/Denver')::date - 2 + time '07:00') at time zone 'America/Denver',
   ((now() at time zone 'America/Denver')::date - 2 + time '12:00') at time zone 'America/Denver', 0, '{demo}', '');
insert into public.job_sites (company_id, project_ref, lat, lng, source) values (pg_temp.co(), 'j1', 39.739236, -104.990251, 'manual');

-- portals on J: client c (Updates on), client c2 (no Updates), architect ar (no Updates yet), sub s
set role authenticated; select pg_temp.login('e9100000-0000-0000-0000-0000000000a2');   -- office
insert into ids select 'c',  public.contact_save(pg_temp.co(),null,'Cora Client',null,'client',null,'c@jn.test',null);
insert into ids select 'c2', public.contact_save(pg_temp.co(),null,'Carl Client',null,'client',null,'c2@jn.test',null);
insert into ids select 'ar', public.contact_save(pg_temp.co(),null,'Ari Tect','Tect Studio','architect',null,'ar@jn.test',null);
insert into ids select 's',  public.contact_save(pg_temp.co(),null,'Sam Peak','Peak Plumbing','sub','Plumbing','s@jn.test',null);
insert into ids select 'pc',  public.portal_create((select id from ids where k = 'c'),  '{e9300000-0000-0000-0000-000000000001}');
insert into ids select 'pc2', public.portal_create((select id from ids where k = 'c2'), '{e9300000-0000-0000-0000-000000000001}');
insert into ids select 'par', public.portal_create((select id from ids where k = 'ar'), '{e9300000-0000-0000-0000-000000000001}');
insert into ids select 'ps',  public.portal_create((select id from ids where k = 's'),  '{e9300000-0000-0000-0000-000000000001}');
select public.portal_save_screens((select id from ids where k = 'pc'),  '[{"screen":"overview","fields":["address"]}, {"screen":"updates"}]');
select public.portal_save_screens((select id from ids where k = 'pc2'), '[{"screen":"overview","fields":["address"]}]');
select public.portal_save_screens((select id from ids where k = 'par'), '[{"screen":"overview","fields":["address"]}]');
select public.portal_save_screens((select id from ids where k = 'ps'),  '[{"screen":"overview","fields":["address"]}]');
insert into toks select 'c',  public.portal_invite((select id from ids where k = 'pc'));
insert into toks select 'c2', public.portal_invite((select id from ids where k = 'pc2'));
insert into toks select 'ar', public.portal_invite((select id from ids where k = 'par'));
insert into toks select 's',  public.portal_invite((select id from ids where k = 'ps'));
reset role;
set role authenticated; select pg_temp.login('e9100000-0000-0000-0000-0000000000a6'); select public.portal_accept((select t from toks where k = 'c')); reset role;
set role authenticated; select pg_temp.login('e9100000-0000-0000-0000-0000000000a7'); select public.portal_accept((select t from toks where k = 'c2')); reset role;
set role authenticated; select pg_temp.login('e9100000-0000-0000-0000-0000000000a9'); select public.portal_accept((select t from toks where k = 'ar')); reset role;
set role authenticated; select pg_temp.login('e9100000-0000-0000-0000-0000000000a8'); select public.portal_accept((select t from toks where k = 's')); reset role;

-- more of the day: a passed inspection, an arrived delivery, finished punch items, a late record for the same date, a
-- money photo, a photo that never finished uploading, a broken date, blunt notes, weather; and two days ago only a photo
create function pg_temp.live(d date) returns text language sql stable security definer as $$
  select id::text from public.project_journal where company_id = pg_temp.co() and project_ref = 'j1' and day = d and state <> 'withdrawn' $$;
create function pg_temp.cnt(d text) returns int language sql stable security definer as $$
  select coalesce((select cardinality(f.photos) from private.jn_facts(pg_temp.co(), 'j1', d::date, d::date) f), 0) $$;
create function pg_temp.cnt(d date) returns int language sql stable security definer as $$ select pg_temp.cnt(d::text) $$;
grant execute on function pg_temp.live(date), pg_temp.cnt(text), pg_temp.cnt(date) to authenticated, anon;
update public.time_entries set notes = 'Idiot sub broke the window again' where company_id = pg_temp.co() and project_ref = 'j1';
update public.hub_docs set data = data || '{"status":"done"}' where company_id = pg_temp.co() and path = 'projects/j1/events/ev1';
insert into public.hub_docs (company_id, path, parent, doc_id, data, money) values
 (pg_temp.co(),'projects/j1/events/ev2','projects/j1/events','ev2', jsonb_build_object('title','Windows','type','delivery','status','done','date',pg_temp.d1()), false),
 (pg_temp.co(),'projects/j1/events/ev3','projects/j1/events','ev3', jsonb_build_object('title','Plumbing inspection','type','inspection','status','failed','date',pg_temp.d1()), false),
 (pg_temp.co(),'projects/j1/events/ev4','projects/j1/events','ev4', jsonb_build_object('title','Partial inspection','type','inspection','status','done','stage','partial','date',pg_temp.d1()), false),
 (pg_temp.co(),'projects/j1/events/ev5','projects/j1/events','ev5', jsonb_build_object('title','Secret deposit','type','delivery','status','done','date',pg_temp.d1()), true),
 (pg_temp.co(),'projects/j1/punch/p1','projects/j1/punch','p1', jsonb_build_object('title','Fix what Eli messed up','status','done','doneAt',pg_temp.d1()), false),
 (pg_temp.co(),'projects/j1/punch/p2','projects/j1/punch','p2', jsonb_build_object('title','Reopened','status','todo','doneAt',pg_temp.d1()), false),
 (pg_temp.co(),'projects/j1/photos/web_2','projects/j1/photos','web_2', jsonb_build_object('date',pg_temp.d1(),'thumbs', jsonb_build_array(
     jsonb_build_object('f','/_blob/aa110000aa110000aa110000aa110001'), jsonb_build_object('f','/_blob/cc110000cc110000cc110000cc110001'), jsonb_build_object('f','/_blob/aa110000aa110000aa110000aa110004'), jsonb_build_object('f','https://evil.test/x.jpg'))), false),
 (pg_temp.co(),'projects/j1/photos/bad','projects/j1/photos','bad', '{"date":"2026-02-31","thumbs":[{"f":"/_blob/aa110000aa110000aa110000aa110001"}]}', false),
 (pg_temp.co(),'projects/j1/photos/bad2','projects/j1/photos','bad2', '{"date":"soon","thumbs":"none"}', false),
 (pg_temp.co(),'projects/j1/photos/old','projects/j1/photos','old', jsonb_build_object('date',pg_temp.d2(),'thumbs', jsonb_build_array(jsonb_build_object('f','/_blob/aa110000aa110000aa110000aa110003'))), false);
insert into public.hub_files (company_id, id, name, content_type, size_bytes, money, stored) values
 (pg_temp.co(),'aa110000aa110000aa110000aa110003','old.jpg','image/jpeg',10,false,true), (pg_temp.co(),'aa110000aa110000aa110000aa110004','half.jpg','image/jpeg',10,false,false);
insert into public.daily_log_weather (company_id, project_ref, day, status, summary) values (pg_temp.co(), 'j1', pg_temp.d1(), 'ok', '{"cond":"Sunny","hi":41,"lo":20,"station":"KTEX"}');

-- ======================================================================= 1. the days fill themselves in
reset role; set role authenticated; select pg_temp.login('e9100000-0000-0000-0000-0000000000a2');
select pg_temp.check((select x->>'text' from jsonb_array_elements(public.journal_days(pg_temp.co(), 'j1', pg_temp.d2(), pg_temp.d1())->'days') x where x->>'day' = pg_temp.d1()::text) = 'Framing and cleanup work. Framing inspection passed. Windows arrived. 1 punch item finished.', '1 the wording of a full day');
select pg_temp.check((select x->>'text' from jsonb_array_elements(public.journal_days(pg_temp.co(), 'j1', pg_temp.d2(), pg_temp.d1())->'days') x where x->>'day' = pg_temp.d2()::text) = 'Site photos from this day.', '1 the wording of a photo-only day');
select pg_temp.check((select x->'photos' from jsonb_array_elements(public.journal_days(pg_temp.co(), 'j1', pg_temp.d2(), pg_temp.d1())->'days') x where x->>'day' = pg_temp.d1()::text) @> '["aa110000aa110000aa110000aa110001","aa110000aa110000aa110000aa110002"]' and (select (x->>'count')::int from jsonb_array_elements(public.journal_days(pg_temp.co(), 'j1', pg_temp.d2(), pg_temp.d1())->'days') x where x->>'day' = pg_temp.d1()::text) = 2, '1 photos: each once; no money, unfinished or outside ones');
select pg_temp.check((select x->'weather' from jsonb_array_elements(public.journal_days(pg_temp.co(), 'j1', pg_temp.d2(), pg_temp.d1())->'days') x where x->>'day' = pg_temp.d1()::text) = '{"cond":"Sunny","hi":41}', '1 the weather');
select pg_temp.check(public.journal_days(pg_temp.co(), 'j1', pg_temp.d2(), pg_temp.d1())->'waiting' = jsonb_build_array(pg_temp.d2(), pg_temp.d1()), '1 both days wait for approval');
select pg_temp.check(public.journal_days(pg_temp.co(), 'j1', pg_temp.d1(), pg_temp.d1())->>'prev' = pg_temp.d2()::text and public.journal_days(pg_temp.co(), 'j1', pg_temp.d2(), pg_temp.d2())->>'next' = pg_temp.d1()::text and public.journal_days(pg_temp.co(), 'j1', pg_temp.d1(), pg_temp.d1())->>'next' is null, '1 previous and next day with something');
select pg_temp.check(public.journal_days(pg_temp.co(), 'j1', pg_temp.d2(), pg_temp.d1())::text !~ '(Dana|Eli|Idiot|minutes|Secret|evil|Reopened)', '1 the day list carries names, notes, hours or money');
select pg_temp.blocked($q$select public.journal_days(pg_temp.co(), 'j1', pg_temp.d1(), pg_temp.d2())$q$, '1 a backwards range');
select pg_temp.blocked($q$select public.journal_days(pg_temp.co(), 'j1', pg_temp.d1() - 60, pg_temp.d1())$q$, '1 more than six weeks at once');
select pg_temp.blocked($q$select public.journal_days(pg_temp.co(), '_other', pg_temp.d2(), pg_temp.d1())$q$, '1 Other location');
select pg_temp.blocked($q$select public.journal_days(pg_temp.co(), 'nope', pg_temp.d2(), pg_temp.d1())$q$, '1 a project that does not exist');
select pg_temp.blocked($q$select public.journal_days(null, 'j1', pg_temp.d2(), pg_temp.d1())$q$, '1 no company');
reset role; set role authenticated; select pg_temp.login('e9100000-0000-0000-0000-0000000000a4');
select pg_temp.allowed($q$select public.journal_days(pg_temp.co(), 'j1', pg_temp.d2(), pg_temp.d1())$q$, '1 field on the job reads the journal');
select pg_temp.check(not (public.journal_days(pg_temp.co(), 'j1', pg_temp.d2(), pg_temp.d1())->>'share')::boolean and not (public.journal_days(pg_temp.co(), 'j1', pg_temp.d2(), pg_temp.d1()) ? 'waiting' and public.journal_days(pg_temp.co(), 'j1', pg_temp.d2(), pg_temp.d1())->'waiting' <> 'null'::jsonb), '1 field gets the approval list');

-- ======================================================================= 2. who approves
reset role; set role authenticated; select pg_temp.login('e9100000-0000-0000-0000-0000000000a3');
select pg_temp.blocked($q$select public.journal_share(pg_temp.co(), 'j1', jsonb_build_array(jsonb_build_object('day', pg_temp.d1(), 'body', 'x', 'photos', jsonb_build_array(), 'count', pg_temp.cnt(pg_temp.d1()), 'replaces', null)))$q$, '2 the foreman approves a day');
select pg_temp.blocked($q$select public.journal_unshare(pg_temp.co(), 'j1', pg_temp.d1(), null, true)$q$, '2 the foreman holds a day');
select pg_temp.blocked($q$select 1; insert into public.project_journal (company_id, project_ref, day, state, body) values (pg_temp.co(), 'j1', pg_temp.d1(), 'shared', 'x') returning 1$q$, '2 the foreman writes the table');
reset role; set role authenticated; select pg_temp.login('e9100000-0000-0000-0000-0000000000a4');
select pg_temp.blocked($q$select public.journal_share(pg_temp.co(), 'j1', jsonb_build_array(jsonb_build_object('day', pg_temp.d1(), 'body', 'x', 'photos', jsonb_build_array(), 'count', pg_temp.cnt(pg_temp.d1()), 'replaces', null)))$q$, '2 field approves a day');
select pg_temp.blocked($q$select public.journal_unshare(pg_temp.co(), 'j1', pg_temp.d1(), null, true)$q$, '2 field holds a day');
select pg_temp.blocked($q$select 1; insert into public.project_journal (company_id, project_ref, day, state, body) values (pg_temp.co(), 'j1', pg_temp.d1(), 'shared', 'x') returning 1$q$, '2 field writes the table');
reset role; set role authenticated; select pg_temp.login('e9100000-0000-0000-0000-0000000000a5');
select pg_temp.blocked($q$select public.journal_share(pg_temp.co(), 'j1', jsonb_build_array(jsonb_build_object('day', pg_temp.d1(), 'body', 'x', 'photos', jsonb_build_array(), 'count', pg_temp.cnt(pg_temp.d1()), 'replaces', null)))$q$, '2 field not on the job approves a day');
select pg_temp.blocked($q$select public.journal_unshare(pg_temp.co(), 'j1', pg_temp.d1(), null, true)$q$, '2 field not on the job holds a day');
select pg_temp.blocked($q$select 1; insert into public.project_journal (company_id, project_ref, day, state, body) values (pg_temp.co(), 'j1', pg_temp.d1(), 'shared', 'x') returning 1$q$, '2 field not on the job writes the table');
select pg_temp.blocked($q$select public.journal_days(pg_temp.co(), 'j1', pg_temp.d2(), pg_temp.d1())$q$, '2 field not on the job reads the staff journal');
reset role; set role authenticated; select pg_temp.login('e9100000-0000-0000-0000-0000000000b1');
select pg_temp.blocked($q$select public.journal_share(pg_temp.co(), 'j1', jsonb_build_array(jsonb_build_object('day', pg_temp.d1(), 'body', 'x', 'photos', jsonb_build_array(), 'count', pg_temp.cnt(pg_temp.d1()), 'replaces', null)))$q$, '2 another company approves a day');
select pg_temp.blocked($q$select public.journal_unshare(pg_temp.co(), 'j1', pg_temp.d1(), null, true)$q$, '2 another company holds a day');
select pg_temp.blocked($q$select 1; insert into public.project_journal (company_id, project_ref, day, state, body) values (pg_temp.co(), 'j1', pg_temp.d1(), 'shared', 'x') returning 1$q$, '2 another company writes the table');
select pg_temp.blocked($q$select public.journal_days(pg_temp.co(), 'j1', pg_temp.d2(), pg_temp.d1())$q$, '2 another company reads the staff journal');
reset role; set role authenticated; select pg_temp.login('e9100000-0000-0000-0000-0000000000a6');
select pg_temp.blocked($q$select public.journal_share(pg_temp.co(), 'j1', jsonb_build_array(jsonb_build_object('day', pg_temp.d1(), 'body', 'x', 'photos', jsonb_build_array(), 'count', pg_temp.cnt(pg_temp.d1()), 'replaces', null)))$q$, '2 the client approves a day');
select pg_temp.blocked($q$select public.journal_unshare(pg_temp.co(), 'j1', pg_temp.d1(), null, true)$q$, '2 the client holds a day');
select pg_temp.blocked($q$select 1; insert into public.project_journal (company_id, project_ref, day, state, body) values (pg_temp.co(), 'j1', pg_temp.d1(), 'shared', 'x') returning 1$q$, '2 the client writes the table');
select pg_temp.blocked($q$select public.journal_days(pg_temp.co(), 'j1', pg_temp.d2(), pg_temp.d1())$q$, '2 the client reads the staff journal');
reset role; set role authenticated; select pg_temp.login('e9100000-0000-0000-0000-0000000000a7');
select pg_temp.blocked($q$select public.journal_share(pg_temp.co(), 'j1', jsonb_build_array(jsonb_build_object('day', pg_temp.d1(), 'body', 'x', 'photos', jsonb_build_array(), 'count', pg_temp.cnt(pg_temp.d1()), 'replaces', null)))$q$, '2 a client without Updates approves a day');
select pg_temp.blocked($q$select public.journal_unshare(pg_temp.co(), 'j1', pg_temp.d1(), null, true)$q$, '2 a client without Updates holds a day');
select pg_temp.blocked($q$select 1; insert into public.project_journal (company_id, project_ref, day, state, body) values (pg_temp.co(), 'j1', pg_temp.d1(), 'shared', 'x') returning 1$q$, '2 a client without Updates writes the table');
select pg_temp.blocked($q$select public.journal_days(pg_temp.co(), 'j1', pg_temp.d2(), pg_temp.d1())$q$, '2 a client without Updates reads the staff journal');
reset role; set role authenticated; select pg_temp.login('e9100000-0000-0000-0000-0000000000a8');
select pg_temp.blocked($q$select public.journal_share(pg_temp.co(), 'j1', jsonb_build_array(jsonb_build_object('day', pg_temp.d1(), 'body', 'x', 'photos', jsonb_build_array(), 'count', pg_temp.cnt(pg_temp.d1()), 'replaces', null)))$q$, '2 the sub approves a day');
select pg_temp.blocked($q$select public.journal_unshare(pg_temp.co(), 'j1', pg_temp.d1(), null, true)$q$, '2 the sub holds a day');
select pg_temp.blocked($q$select 1; insert into public.project_journal (company_id, project_ref, day, state, body) values (pg_temp.co(), 'j1', pg_temp.d1(), 'shared', 'x') returning 1$q$, '2 the sub writes the table');
select pg_temp.blocked($q$select public.journal_days(pg_temp.co(), 'j1', pg_temp.d2(), pg_temp.d1())$q$, '2 the sub reads the staff journal');
reset role; set role authenticated; select pg_temp.login('e9100000-0000-0000-0000-0000000000a9');
select pg_temp.blocked($q$select public.journal_share(pg_temp.co(), 'j1', jsonb_build_array(jsonb_build_object('day', pg_temp.d1(), 'body', 'x', 'photos', jsonb_build_array(), 'count', pg_temp.cnt(pg_temp.d1()), 'replaces', null)))$q$, '2 the architect approves a day');
select pg_temp.blocked($q$select public.journal_unshare(pg_temp.co(), 'j1', pg_temp.d1(), null, true)$q$, '2 the architect holds a day');
select pg_temp.blocked($q$select 1; insert into public.project_journal (company_id, project_ref, day, state, body) values (pg_temp.co(), 'j1', pg_temp.d1(), 'shared', 'x') returning 1$q$, '2 the architect writes the table');
select pg_temp.blocked($q$select public.journal_days(pg_temp.co(), 'j1', pg_temp.d2(), pg_temp.d1())$q$, '2 the architect reads the staff journal');
reset role; set role anon; select set_config('request.jwt.claims', '{"role":"anon"}', false);
select pg_temp.blocked($q$select public.journal_days(pg_temp.co(), 'j1', pg_temp.d2(), pg_temp.d1())$q$, '2 signed out reads the journal');
select pg_temp.blocked($q$select public.journal_share(pg_temp.co(), 'j1', jsonb_build_array(jsonb_build_object('day', pg_temp.d1(), 'body', 'x', 'photos', jsonb_build_array(), 'count', pg_temp.cnt(pg_temp.d1()), 'replaces', null)))$q$, '2 signed out approves');
select pg_temp.blocked($q$select public.journal_portal(pg_temp.co(), 'j1')$q$, '2 signed out reads the client journal');
reset role; set role authenticated; select pg_temp.login('e9100000-0000-0000-0000-0000000000a2');

-- ======================================================================= 3. what can be shared
select pg_temp.blocked($q$select public.journal_share(pg_temp.co(), 'j1', jsonb_build_array(jsonb_build_object('day', pg_temp.d1(), 'body', 'x', 'photos', jsonb_build_array('bb110000bb110000bb110000bb110001'), 'count', pg_temp.cnt(pg_temp.d1()), 'replaces', null)))$q$, '3 another project''s photo');
select pg_temp.blocked($q$select public.journal_share(pg_temp.co(), 'j1', jsonb_build_array(jsonb_build_object('day', pg_temp.d1(), 'body', 'x', 'photos', jsonb_build_array('cc110000cc110000cc110000cc110001'), 'count', pg_temp.cnt(pg_temp.d1()), 'replaces', null)))$q$, '3 a money file');
select pg_temp.blocked($q$select public.journal_share(pg_temp.co(), 'j1', jsonb_build_array(jsonb_build_object('day', pg_temp.d1(), 'body', 'x', 'photos', jsonb_build_array('aa110000aa110000aa110000aa110003'), 'count', pg_temp.cnt(pg_temp.d1()), 'replaces', null)))$q$, '3 another day''s photo');
select pg_temp.blocked($q$select public.journal_share(pg_temp.co(), 'j1', jsonb_build_array(jsonb_build_object('day', pg_temp.d1(), 'body', 'x', 'photos', jsonb_build_array('aa110000aa110000aa110000aa110004'), 'count', pg_temp.cnt(pg_temp.d1()), 'replaces', null)))$q$, '3 a photo that never finished uploading');
select pg_temp.blocked($q$select public.journal_share(pg_temp.co(), 'j1', jsonb_build_array(jsonb_build_object('day', pg_temp.d1(), 'body', 'x', 'photos', jsonb_build_array('../x'), 'count', pg_temp.cnt(pg_temp.d1()), 'replaces', null)))$q$, '3 a made-up photo id');
select pg_temp.blocked($q$select public.journal_share(pg_temp.co(), 'j1', jsonb_build_array(jsonb_build_object('day', pg_temp.d1(), 'body', ' ', 'photos', jsonb_build_array('aa110000aa110000aa110000aa110001'), 'count', pg_temp.cnt(pg_temp.d1()), 'replaces', null)))$q$, '3 an empty text');
select pg_temp.blocked($q$select public.journal_share(pg_temp.co(), 'j1', jsonb_build_array(jsonb_build_object('day', pg_temp.d1(), 'body', 'SSN 123-45-6789', 'photos', jsonb_build_array(), 'count', pg_temp.cnt(pg_temp.d1()), 'replaces', null)))$q$, '3 a C3 number');
select pg_temp.blocked($q$select public.journal_share(pg_temp.co(), 'j1', jsonb_build_array(jsonb_build_object('day', pg_temp.d1() + 2, 'body', 'x', 'photos', jsonb_build_array(), 'count', pg_temp.cnt(pg_temp.d1() + 2), 'replaces', null)))$q$, '3 a day in the future');
select pg_temp.blocked($q$select public.journal_share(pg_temp.co(), 'j1', jsonb_build_array(jsonb_build_object('day', 'soon', 'body', 'x', 'photos', jsonb_build_array(), 'count', pg_temp.cnt('soon'), 'replaces', null)))$q$, '3 a day that is not a date');
select pg_temp.blocked($q$select public.journal_share(pg_temp.co(), 'j1', '[]')$q$, '3 no days');
select pg_temp.blocked($q$select public.journal_share(pg_temp.co(), 'j1', null)$q$, '3 null days');
select pg_temp.blocked($q$select public.journal_share(pg_temp.co(), 'j1', jsonb_build_array(jsonb_build_object('day', pg_temp.d1(), 'body', 'x', 'state', 'x')))$q$, '3 an unknown part');
select pg_temp.blocked($q$select public.journal_share(pg_temp.co(), 'j1', (select jsonb_agg(jsonb_build_object('day', pg_temp.d1() - g, 'body', 'x')) from generate_series(1, 8) g))$q$, '3 more than a week at once');
select pg_temp.blocked($q$select public.journal_share(pg_temp.co(), 'j1', jsonb_build_array(jsonb_build_object('day', pg_temp.d1(), 'body', 'x', 'photos', jsonb_build_array(), 'count', pg_temp.cnt(pg_temp.d1()), 'replaces', gen_random_uuid())))$q$, '3 replaces a row that is not there');
select pg_temp.blocked($q$select public.journal_share(pg_temp.co(), 'j1', jsonb_build_array(jsonb_build_object('day', pg_temp.d2(), 'body', 'ok', 'count', 1), jsonb_build_object('day', pg_temp.d1(), 'body', 'x', 'photos', jsonb_build_array('bb110000bb110000bb110000bb110001'))))$q$, '3 half a week');
select pg_temp.check((select count(*) from public.project_journal where company_id = pg_temp.co()) = 0, '3 half a week was saved');
reset role; set role authenticated; select pg_temp.login('e9100000-0000-0000-0000-0000000000a6');
select pg_temp.check(public.journal_portal(pg_temp.co(), 'j1') = '[]'::jsonb, '3 the client sees days before approval');
select pg_temp.check(not private.hub_guest_file_ok(pg_temp.co(), 'aa110000aa110000aa110000aa110001'), '3 the client opens a photo before approval');

-- ======================================================================= 4. approved: exactly that, for exactly them
reset role; set role authenticated; select pg_temp.login('e9100000-0000-0000-0000-0000000000a2');
select pg_temp.allowed($q$select public.journal_share(pg_temp.co(), 'j1', jsonb_build_array(jsonb_build_object('day', pg_temp.d1(), 'body', 'Framed the north wall.', 'photos', jsonb_build_array('aa110000aa110000aa110000aa110002','aa110000aa110000aa110000aa110001','aa110000aa110000aa110000aa110002'), 'count', pg_temp.cnt(pg_temp.d1()), 'replaces', null)))$q$, '4 the office approves');
select pg_temp.blocked($q$select public.journal_share(pg_temp.co(), 'j1', jsonb_build_array(jsonb_build_object('day', pg_temp.d1(), 'body', 'Second approver', 'photos', jsonb_build_array(), 'count', pg_temp.cnt(pg_temp.d1()), 'replaces', null)))$q$, '4 a second approver who had not seen the first');
select pg_temp.check(public.journal_days(pg_temp.co(), 'j1', pg_temp.d2(), pg_temp.d1())->'waiting' = jsonb_build_array(pg_temp.d2()), '4 an approved day still waits');
reset role; set role authenticated; select pg_temp.login('e9100000-0000-0000-0000-0000000000a6');
select pg_temp.check(public.journal_portal(pg_temp.co(), 'j1') = jsonb_build_array(jsonb_build_object('day', pg_temp.d1(), 'text', 'Framed the north wall.', 'weather', '{"cond":"Sunny","hi":41}'::jsonb, 'photos', jsonb_build_array('aa110000aa110000aa110000aa110002', 'aa110000aa110000aa110000aa110001'))), '4 the client gets exactly the approved day, nothing else');
select pg_temp.check(private.hub_guest_file_ok(pg_temp.co(), 'aa110000aa110000aa110000aa110001') and private.hub_guest_file_ok(pg_temp.co(), 'aa110000aa110000aa110000aa110002') and not private.hub_guest_file_ok(pg_temp.co(), 'aa110000aa110000aa110000aa110003') and not private.hub_guest_file_ok(pg_temp.co(), 'cc110000cc110000cc110000cc110001'), '4 the client opens the approved photos and no others');
select pg_temp.check((select count(*) from public.project_journal) = 0, '4 the client reads the table');
select pg_temp.blocked($q$select public.journal_portal_as((select id from ids where k = 'pc'), 'j1')$q$, '4 a guest uses open as them');
select pg_temp.check(public.journal_portal(pg_temp.co(), 'k1') = '[]'::jsonb and public.journal_portal(pg_temp.qco(), 'j1') = '[]'::jsonb, '4 the client reaches another job or company');
reset role; set role authenticated; select pg_temp.login('e9100000-0000-0000-0000-0000000000a7');
select pg_temp.check(public.journal_portal(pg_temp.co(), 'j1') = '[]'::jsonb and (select count(*) from public.project_journal) = 0, '4 a client without Updates sees shared days');
select pg_temp.check(not private.hub_guest_file_ok(pg_temp.co(), 'aa110000aa110000aa110000aa110001'), '4 a client without Updates opens a shared photo');
reset role; set role authenticated; select pg_temp.login('e9100000-0000-0000-0000-0000000000a8');
select pg_temp.check(public.journal_portal(pg_temp.co(), 'j1') = '[]'::jsonb and (select count(*) from public.project_journal) = 0, '4 the sub sees shared days');
select pg_temp.check(not private.hub_guest_file_ok(pg_temp.co(), 'aa110000aa110000aa110000aa110001'), '4 the sub opens a shared photo');
reset role; set role authenticated; select pg_temp.login('e9100000-0000-0000-0000-0000000000a9');
select pg_temp.check(public.journal_portal(pg_temp.co(), 'j1') = '[]'::jsonb and (select count(*) from public.project_journal) = 0, '4 the architect without Updates sees shared days');
select pg_temp.check(not private.hub_guest_file_ok(pg_temp.co(), 'aa110000aa110000aa110000aa110001'), '4 the architect without Updates opens a shared photo');
reset role; set role authenticated; select pg_temp.login('e9100000-0000-0000-0000-0000000000b1');
select pg_temp.check(public.journal_portal(pg_temp.co(), 'j1') = '[]'::jsonb and (select count(*) from public.project_journal) = 0, '4 another company sees shared days');
reset role; set role authenticated; select pg_temp.login('e9100000-0000-0000-0000-0000000000a4');
select pg_temp.check(public.journal_portal(pg_temp.co(), 'j1') = '[]'::jsonb and (select count(*) from public.project_journal) = 0, '4 field sees shared days');
reset role; set role authenticated; select pg_temp.login('e9100000-0000-0000-0000-0000000000a2');
select pg_temp.check(public.journal_portal_as((select id from ids where k = 'pc'), 'j1') #>> '{0,text}' = 'Framed the north wall.', '4 open as them shows what they see');
select pg_temp.check(public.journal_portal_as((select id from ids where k = 'ps'), 'j1') = '[]'::jsonb, '4 open as the sub shows days');

-- ======================================================================= 5. late photos, sharing again, taking back
reset role;
insert into public.hub_files (company_id, id, name, content_type, size_bytes, money, stored) values (pg_temp.co(),'aa110000aa110000aa110000aa110005','late.jpg','image/jpeg',10,false,true);
insert into public.hub_docs (company_id, path, parent, doc_id, data, money) values (pg_temp.co(),'projects/j1/photos/late','projects/j1/photos','late', jsonb_build_object('date',pg_temp.d1(),'thumbs', jsonb_build_array(jsonb_build_object('f','/_blob/aa110000aa110000aa110000aa110005'))), false);
reset role; set role authenticated; select pg_temp.login('e9100000-0000-0000-0000-0000000000a6');
select pg_temp.check(public.journal_portal(pg_temp.co(), 'j1')::text !~ 'aa110000aa110000aa110000aa110005' and not private.hub_guest_file_ok(pg_temp.co(), 'aa110000aa110000aa110000aa110005'), '5 a late photo reached the client');
reset role; set role authenticated; select pg_temp.login('e9100000-0000-0000-0000-0000000000a2');
select pg_temp.check(((select x->'shared' from jsonb_array_elements(public.journal_days(pg_temp.co(), 'j1', pg_temp.d2(), pg_temp.d1())->'days') x where x->>'day' = pg_temp.d1()::text)->>'more')::int = 1, '5 the office is told about the late photo');
select pg_temp.allowed($q$select public.journal_share(pg_temp.co(), 'j1', jsonb_build_array(jsonb_build_object('day', pg_temp.d1(), 'body', 'Framed two walls.', 'photos', jsonb_build_array('aa110000aa110000aa110000aa110001','aa110000aa110000aa110000aa110005'), 'count', pg_temp.cnt(pg_temp.d1()), 'replaces', pg_temp.live(pg_temp.d1()))))$q$, '5 sharing again');
select pg_temp.check(((select x->'shared' from jsonb_array_elements(public.journal_days(pg_temp.co(), 'j1', pg_temp.d2(), pg_temp.d1())->'days') x where x->>'day' = pg_temp.d1()::text)->>'more')::int <= 1 and (select count(*) from public.project_journal where company_id = pg_temp.co() and state = 'withdrawn') = 1, '5 the first copy stays on record');
reset role; set role authenticated; select pg_temp.login('e9100000-0000-0000-0000-0000000000a6');
select pg_temp.check(jsonb_array_length(public.journal_portal(pg_temp.co(), 'j1')) = 1 and public.journal_portal(pg_temp.co(), 'j1') #>> '{0,text}' = 'Framed two walls.' and private.hub_guest_file_ok(pg_temp.co(), 'aa110000aa110000aa110000aa110005') and not private.hub_guest_file_ok(pg_temp.co(), 'aa110000aa110000aa110000aa110002'), '5 the client sees the new copy and only its photos');
reset role; set role authenticated; select pg_temp.login('e9100000-0000-0000-0000-0000000000a2');
select pg_temp.blocked($q$select public.journal_share(pg_temp.co(), 'j1', jsonb_build_array(jsonb_build_object('day', pg_temp.d1(), 'body', 'x', 'count', 1, 'replaces', pg_temp.live(pg_temp.d1()))))$q$, '5 approved although a photo arrived meanwhile');
select pg_temp.check((select (x->'shared'->>'more')::int from jsonb_array_elements(public.journal_days(pg_temp.co(), 'j1', pg_temp.d2(), pg_temp.d1())->'days') x where x->>'day' = pg_temp.d1()::text) = 0, '5 photos left out on purpose keep being announced');
select pg_temp.blocked($q$select public.journal_unshare(pg_temp.co(), 'j1', pg_temp.d1(), null, false)$q$, '5 taking back without having seen it');
select pg_temp.allowed($q$select public.journal_unshare(pg_temp.co(), 'j1', pg_temp.d1(), pg_temp.live(pg_temp.d1())::uuid, false)$q$, '5 taking a day back');
reset role; set role authenticated; select pg_temp.login('e9100000-0000-0000-0000-0000000000a6');
select pg_temp.check(public.journal_portal(pg_temp.co(), 'j1') = '[]'::jsonb and not private.hub_guest_file_ok(pg_temp.co(), 'aa110000aa110000aa110000aa110001') and not private.hub_guest_file_ok(pg_temp.co(), 'aa110000aa110000aa110000aa110005'), '5 a taken-back day or its photo still shows');
reset role; set role authenticated; select pg_temp.login('e9100000-0000-0000-0000-0000000000a2');
select pg_temp.check(public.journal_days(pg_temp.co(), 'j1', pg_temp.d2(), pg_temp.d1())->'waiting' = jsonb_build_array(pg_temp.d2(), pg_temp.d1()), '5 a taken-back day waits again');
select pg_temp.allowed($q$select public.journal_unshare(pg_temp.co(), 'j1', pg_temp.d2(), null, true)$q$, '5 dont share');
select pg_temp.check(public.journal_days(pg_temp.co(), 'j1', pg_temp.d2(), pg_temp.d1())->'waiting' = jsonb_build_array(pg_temp.d1()), '5 a held day still asks');
reset role; set role authenticated; select pg_temp.login('e9100000-0000-0000-0000-0000000000a6');
select pg_temp.check(public.journal_portal(pg_temp.co(), 'j1') = '[]'::jsonb and not private.hub_guest_file_ok(pg_temp.co(), 'aa110000aa110000aa110000aa110003'), '5 a held day shows');
reset role; set role authenticated; select pg_temp.login('e9100000-0000-0000-0000-0000000000a2');
select pg_temp.allowed($q$select public.journal_share(pg_temp.co(), 'j1', jsonb_build_array(jsonb_build_object('day', pg_temp.d2(), 'body', 'Old photo.', 'photos', jsonb_build_array('aa110000aa110000aa110000aa110003'), 'count', pg_temp.cnt(pg_temp.d2()), 'replaces', pg_temp.live(pg_temp.d2()))))$q$, '5 a held day can still be shared');
select pg_temp.allowed($q$select public.journal_unshare(pg_temp.co(), 'j1', pg_temp.d2(), pg_temp.live(pg_temp.d2())::uuid, true)$q$, '5 a shared day can be held');
select pg_temp.check((select count(*) from public.project_journal where company_id = pg_temp.co() and project_ref = 'j1' and day = pg_temp.d2() and state <> 'withdrawn') = 1, '5 one live row a day');
select pg_temp.allowed($q$select public.journal_share(pg_temp.co(), 'j1', jsonb_build_array(jsonb_build_object('day', pg_temp.d1(), 'body', 'Again.', 'photos', jsonb_build_array('aa110000aa110000aa110000aa110001'), 'count', pg_temp.cnt(pg_temp.d1()), 'replaces', null)))$q$, '5 share once more');
select public.portal_save_screens((select id from ids where k = 'pc'), '[{"screen":"overview","fields":["address"]}]');
reset role; set role authenticated; select pg_temp.login('e9100000-0000-0000-0000-0000000000a6');
select pg_temp.check(public.journal_portal(pg_temp.co(), 'j1') = '[]'::jsonb and not private.hub_guest_file_ok(pg_temp.co(), 'aa110000aa110000aa110000aa110001'), '5 Updates switched off but the journal stays');

-- ======================================================================= 6. the record stands, even for the database owner
reset role;
select pg_temp.blocked($q$update public.project_journal set body = 'rewritten' where company_id = pg_temp.co()$q$, '6 a shared text was rewritten');
select pg_temp.blocked($q$update public.project_journal set state = 'shared', withdrawn_at = null where company_id = pg_temp.co() and state = 'withdrawn'$q$, '6 a taken-back copy was revived');
select pg_temp.blocked($q$delete from public.project_journal where company_id = pg_temp.co() and state = 'withdrawn'$q$, '6 the record was deleted');
select pg_temp.blocked($q$insert into public.project_journal (company_id, project_ref, day, state, body) values (pg_temp.co(), 'j1', pg_temp.d1(), 'shared', 'two at once')$q$, '6 two live rows for one day');
select pg_temp.allowed($q$update public.project_journal set set_by = null, withdrawn_by = null where company_id = pg_temp.co()$q$, '6 a person who is deleted (their id goes blank) is blocked by the journal');
-- what an independent review found (2026-12-23)
insert into public.daily_logs (company_id, project_ref, log_date, state, work_text) values (pg_temp.co(), 'j1', pg_temp.d2() - 5, 'submitted', 'Sub poured slab, sloppy'), (pg_temp.co(), 'j1', pg_temp.d2() - 6, 'draft', 'not sent');
insert into public.hub_docs (company_id, path, parent, doc_id, data, money) values
 (pg_temp.co(),'projects/j1/photos/half','projects/j1/photos','half', jsonb_build_object('date',(pg_temp.d2() - 7)::text,'thumbs', jsonb_build_array(jsonb_build_object('f','/_blob/aa110000aa110000aa110000aa110004'))), false);
create temp table jd as select null::jsonb j; grant all on jd to authenticated;
set role authenticated; select pg_temp.login('e9100000-0000-0000-0000-0000000000a1');
update jd set j = public.journal_days(pg_temp.co(), 'j1', pg_temp.d2() - 8, pg_temp.d1());
reset role;
select pg_temp.check((select x->>'text' from jd, jsonb_array_elements(j->'days') x where x->>'day' = (pg_temp.d2() - 5)::text) = 'Work on site.', '6 a day with only a sent daily log is missing, or its words went into the client text');
select pg_temp.check((select not (j->'waiting' @> to_jsonb((pg_temp.d2() - 6)::text)) and not (j->'waiting' @> to_jsonb((pg_temp.d2() - 7)::text)) and j->'waiting' @> to_jsonb((pg_temp.d2() - 5)::text) from jd), '6 a day that shows nothing waits for approval');
select pg_temp.check((select count(*) from private.jn_keys(pg_temp.co(), 'j1') k where k like '%-02-31') = 0, '6 a day that does not exist is offered');
-- midnight: 11:30 pm Denver belongs to that day, not the next one in UTC
insert into public.time_entries (company_id, user_id, project_ref, project_name, clock_in, clock_out, break_min, work, notes) values
 (pg_temp.co(),'e9100000-0000-0000-0000-0000000000a3','k1','K job', (pg_temp.d2() + time '23:30') at time zone 'America/Denver', (pg_temp.d2() + time '23:50') at time zone 'America/Denver', 0, '{paint}', '');
select pg_temp.check((select array_agg(f.day) from private.jn_facts(pg_temp.co(), 'k1', pg_temp.d2() - 1, pg_temp.d1()) f) = array[pg_temp.d2()], '6 late-evening work landed on the wrong day');
delete from public.companies where id = pg_temp.co();
select pg_temp.check((select count(*) from public.project_journal) = 0, '6 rows left after the company was deleted');

\o
select case when count(*) = 0 then 'ALL JOURNAL TESTS PASSED' else 'FAILURES: ' || string_agg(why, E'\n') end from failures;
do $$ begin if exists (select 1 from failures) then raise exception 'journal tests failed'; end if; end $$;
