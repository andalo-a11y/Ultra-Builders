-- 3D walkthroughs (0035, owner decisions 2026-12-09, DATA-MAP §8v-w) attack tests. Run by scripts/test-db.sh.
-- Cast on company W: owner o, office f, field d (assigned to J only), field e (no projects); portal guests: client c
-- (J), sub s (J), architect a (J), client k (K only); outsider company X: owner z; and signed out.
\set ON_ERROR_STOP 1
set client_min_messages = warning;
create temp table failures (why text);
grant insert on failures to anon, authenticated, service_role;
create function pg_temp.login(u uuid) returns void language sql as $$
  select set_config('request.jwt.claims', case when u is null then '' else json_build_object('sub', u, 'role', 'authenticated')::text end, false);
$$;
create function pg_temp.key(tok text) returns void language sql as $$
  select set_config('request.headers', case when tok is null then '' else json_build_object('x-hub-sync-token', tok)::text end, false);
$$;
create function pg_temp.blocked(sql text, why text) returns void language plpgsql as $$
begin
  begin execute sql; raise exception 'ATTACK-SUCCEEDED';
  exception when others then if sqlerrm = 'ATTACK-SUCCEEDED' then insert into pg_temp.failures values (why); end if; end;
end $$;
create function pg_temp.denied(sql text, why text) returns void language plpgsql as $$
declare n bigint;
begin
  begin execute sql; get diagnostics n = row_count;
  exception when others then return; end;
  if n > 0 then insert into pg_temp.failures values (why || ' (' || n || ' rows)'); end if;
end $$;
create function pg_temp.allowed(sql text, why text) returns void language plpgsql as $$
begin execute sql; exception when others then insert into pg_temp.failures values (why || ' — ' || sqlerrm); end $$;
create function pg_temp.check(ok boolean, why text) returns void language plpgsql as $$
begin if not coalesce(ok, false) then insert into pg_temp.failures values (why); end if; end $$;
create function pg_temp.n() returns bigint language plpgsql as $$
declare v bigint;
begin select count(*) into v from public.walkthrough_models; return v;
exception when others then return -1; end $$;
create function pg_temp.seen(t text) returns boolean language plpgsql as $$
declare v bigint;
begin select count(*) into v from public.walkthrough_models where title = t; return v > 0;
exception when others then return false; end $$;
grant execute on all functions in schema pg_temp to anon, authenticated, service_role;
create temp table ids (k text primary key, id uuid); grant all on ids to anon, authenticated, service_role;
\o /dev/null

-- ---------------------------------------------------------------- the cast
insert into auth.users (id, email) values
 ('a7000000-0000-0000-0000-0000000000a1','o@wt.test'), ('a7000000-0000-0000-0000-0000000000a2','f@wt.test'),
 ('a7000000-0000-0000-0000-0000000000a3','d@wt.test'), ('a7000000-0000-0000-0000-0000000000a4','e@wt.test'),
 ('a7000000-0000-0000-0000-0000000000b1','c@wt.test'), ('a7000000-0000-0000-0000-0000000000b2','s@wt.test'),
 ('a7000000-0000-0000-0000-0000000000b3','a@wt.test'), ('a7000000-0000-0000-0000-0000000000b4','k@wt.test'),
 ('a7000000-0000-0000-0000-0000000000c1','z@wt.test');
insert into public.companies (id, name) values ('a7100000-0000-0000-0000-000000000001','WalkCo'), ('a7100000-0000-0000-0000-000000000002','OtherCo');
insert into public.company_members (company_id, user_id, role) values
 ('a7100000-0000-0000-0000-000000000001','a7000000-0000-0000-0000-0000000000a1','owner'),
 ('a7100000-0000-0000-0000-000000000001','a7000000-0000-0000-0000-0000000000a2','office'),
 ('a7100000-0000-0000-0000-000000000001','a7000000-0000-0000-0000-0000000000a3','field'),
 ('a7100000-0000-0000-0000-000000000001','a7000000-0000-0000-0000-0000000000a4','field'),
 ('a7100000-0000-0000-0000-000000000002','a7000000-0000-0000-0000-0000000000c1','owner');
insert into public.projects (id, company_id, name, hub_ref) values
 ('a7200000-0000-0000-0000-000000000001','a7100000-0000-0000-0000-000000000001','J','j1'),
 ('a7200000-0000-0000-0000-000000000002','a7100000-0000-0000-0000-000000000001','K','k1'),
 ('a7200000-0000-0000-0000-000000000003','a7100000-0000-0000-0000-000000000002','XJ','j1');
insert into public.project_assignments (project_id, user_id, company_id) values
 ('a7200000-0000-0000-0000-000000000001','a7000000-0000-0000-0000-0000000000a3','a7100000-0000-0000-0000-000000000001');
insert into public.hub_docs (company_id, path, parent, doc_id, data, money) values
 ('a7100000-0000-0000-0000-000000000001','projects/j1','projects','j1','{"name":"J","address":"1 Made Up Rd"}', false),
 ('a7100000-0000-0000-0000-000000000001','projects/k1','projects','k1','{"name":"K"}', false),
 ('a7100000-0000-0000-0000-000000000001','projects/m1','projects','m1','{"name":"M (no website side yet)"}', false),
 ('a7100000-0000-0000-0000-000000000001','projects/j1/documents/plans','projects/j1/documents','plans','{"title":"Plan set","attachments":[{"id":"d1d1d1d1d1d1d1d1d1d1d1d1d1d1d1d1","url":"/_blob/d1d1d1d1d1d1d1d1d1d1d1d1d1d1d1d1","name":"plans.pdf","contentType":"application/pdf"}]}', false),
 ('a7100000-0000-0000-0000-000000000001','projects/j1/documents/spec','projects/j1/documents','spec','{"title":"Spec book","attachments":[{"id":"d2d2d2d2d2d2d2d2d2d2d2d2d2d2d2d2","name":"spec.pdf","contentType":"application/pdf"}]}', false),
 ('a7100000-0000-0000-0000-000000000001','projects/j1/documents/co','projects/j1/documents','co','{"title":"Change order","attachments":[{"id":"d3d3d3d3d3d3d3d3d3d3d3d3d3d3d3d3","name":"co.pdf","contentType":"application/pdf"}]}', true),
 ('a7100000-0000-0000-0000-000000000001','projects/k1/documents/kplans','projects/k1/documents','kplans','{"title":"K plans","attachments":[{"id":"d4d4d4d4d4d4d4d4d4d4d4d4d4d4d4d4","name":"k.pdf","contentType":"application/pdf"}]}', false),
 ('a7100000-0000-0000-0000-000000000002','projects/j1','projects','j1','{"name":"XJ"}', false),
 ('a7100000-0000-0000-0000-000000000002','projects/j1/documents/plans','projects/j1/documents','plans','{"title":"X plans","attachments":[{"id":"d9d9d9d9d9d9d9d9d9d9d9d9d9d9d9d9","name":"x.pdf","contentType":"application/pdf"}]}', false);
insert into public.hub_files (company_id, id, name, content_type, size_bytes, money, stored) values
 ('a7100000-0000-0000-0000-000000000001','d1d1d1d1d1d1d1d1d1d1d1d1d1d1d1d1','plans.pdf','application/pdf',10,false,true),
 ('a7100000-0000-0000-0000-000000000001','d2d2d2d2d2d2d2d2d2d2d2d2d2d2d2d2','spec.pdf','application/pdf',10,false,true),
 ('a7100000-0000-0000-0000-000000000001','d3d3d3d3d3d3d3d3d3d3d3d3d3d3d3d3','co.pdf','application/pdf',10,true,true),
 ('a7100000-0000-0000-0000-000000000001','d4d4d4d4d4d4d4d4d4d4d4d4d4d4d4d4','k.pdf','application/pdf',10,false,true),
 ('a7100000-0000-0000-0000-000000000002','d9d9d9d9d9d9d9d9d9d9d9d9d9d9d9d9','x.pdf','application/pdf',10,false,true);
-- portals: client c on J, sub s on J, architect a on J, client k on K
insert into public.contacts (id, company_id, name, org, kind, email) values
 ('a7300000-0000-0000-0000-000000000001','a7100000-0000-0000-0000-000000000001','Cal Client',null,'client','c@wt.test'),
 ('a7300000-0000-0000-0000-000000000002','a7100000-0000-0000-0000-000000000001','Sue Sub','Made Up Plumbing','sub','s@wt.test'),
 ('a7300000-0000-0000-0000-000000000003','a7100000-0000-0000-0000-000000000001','Ann Arch',null,'architect','a@wt.test'),
 ('a7300000-0000-0000-0000-000000000004','a7100000-0000-0000-0000-000000000001','Kim Client',null,'client','k@wt.test');
insert into public.portals (id, company_id, contact_id) values
 ('a7400000-0000-0000-0000-000000000001','a7100000-0000-0000-0000-000000000001','a7300000-0000-0000-0000-000000000001'),
 ('a7400000-0000-0000-0000-000000000002','a7100000-0000-0000-0000-000000000001','a7300000-0000-0000-0000-000000000002'),
 ('a7400000-0000-0000-0000-000000000003','a7100000-0000-0000-0000-000000000001','a7300000-0000-0000-0000-000000000003'),
 ('a7400000-0000-0000-0000-000000000004','a7100000-0000-0000-0000-000000000001','a7300000-0000-0000-0000-000000000004');
insert into public.portal_projects (portal_id, project_id, company_id) values
 ('a7400000-0000-0000-0000-000000000001','a7200000-0000-0000-0000-000000000001','a7100000-0000-0000-0000-000000000001'),
 ('a7400000-0000-0000-0000-000000000002','a7200000-0000-0000-0000-000000000001','a7100000-0000-0000-0000-000000000001'),
 ('a7400000-0000-0000-0000-000000000003','a7200000-0000-0000-0000-000000000001','a7100000-0000-0000-0000-000000000001'),
 ('a7400000-0000-0000-0000-000000000004','a7200000-0000-0000-0000-000000000002','a7100000-0000-0000-0000-000000000001');
insert into public.portal_users (portal_id, user_id, company_id) values
 ('a7400000-0000-0000-0000-000000000001','a7000000-0000-0000-0000-0000000000b1','a7100000-0000-0000-0000-000000000001'),
 ('a7400000-0000-0000-0000-000000000002','a7000000-0000-0000-0000-0000000000b2','a7100000-0000-0000-0000-000000000001'),
 ('a7400000-0000-0000-0000-000000000003','a7000000-0000-0000-0000-0000000000b3','a7100000-0000-0000-0000-000000000001'),
 ('a7400000-0000-0000-0000-000000000004','a7000000-0000-0000-0000-0000000000b4','a7100000-0000-0000-0000-000000000001');
insert into public.project_guests (project_id, user_id, company_id, role, org_name, portal_id) values
 ('a7200000-0000-0000-0000-000000000001','a7000000-0000-0000-0000-0000000000b1','a7100000-0000-0000-0000-000000000001','client',null,'a7400000-0000-0000-0000-000000000001'),
 ('a7200000-0000-0000-0000-000000000001','a7000000-0000-0000-0000-0000000000b2','a7100000-0000-0000-0000-000000000001','sub','Made Up Plumbing','a7400000-0000-0000-0000-000000000002'),
 ('a7200000-0000-0000-0000-000000000001','a7000000-0000-0000-0000-0000000000b3','a7100000-0000-0000-0000-000000000001','architect',null,'a7400000-0000-0000-0000-000000000003'),
 ('a7200000-0000-0000-0000-000000000002','a7000000-0000-0000-0000-0000000000b4','a7100000-0000-0000-0000-000000000001','client',null,'a7400000-0000-0000-0000-000000000004');

-- a small made-up model
create temp table m (j jsonb); grant select on m to anon, authenticated, service_role;
insert into m values ('{"v":2,"levels":[{"name":"Main","y":0,"h":9,"walls":[[[0,0],[20,0],[20,0.5],[0,0.5]]],"glass":[],"solid":[],"rail":[],"floors":[[[[0,0],[20,0],[20,15],[0,15]],"oak"]],"labels":[["Kitchen",5,5]],"boxes":[],"pieces":[],"items":[]}],"roofs":[],"stairs":[],"starts":{"Main":[5,5]}}');

-- ---------------------------------------------------------------- 1. structure
select pg_temp.check((select relrowsecurity from pg_class where oid = 'public.walkthrough_models'::regclass), '1 RLS is off');
select pg_temp.check(not has_table_privilege('authenticated', 'public.walkthrough_models', 'insert') and not has_table_privilege('authenticated', 'public.walkthrough_models', 'update')
  and not has_table_privilege('authenticated', 'public.walkthrough_models', 'delete') and not has_table_privilege('anon', 'public.walkthrough_models', 'select'), '1 direct write grant or anon read');

-- ---------------------------------------------------------------- 2. who may build / save
set role anon; select pg_temp.login(null);
select pg_temp.blocked($q$select public.walkthrough_save('a7100000-0000-0000-0000-000000000001', null, 'j1', 'X', null, null, null, null, null, (select j from m), null, null)$q$, '2 signed out saves');
reset role;
set role authenticated;
select pg_temp.login('a7000000-0000-0000-0000-0000000000a3');   -- field, assigned
select pg_temp.blocked($q$select public.walkthrough_save('a7100000-0000-0000-0000-000000000001', null, 'j1', 'X', null, null, null, null, null, (select j from m), null, null)$q$, '2 field (assigned) builds');
select pg_temp.login('a7000000-0000-0000-0000-0000000000b1');   -- client
select pg_temp.blocked($q$select public.walkthrough_save('a7100000-0000-0000-0000-000000000001', null, 'j1', 'X', null, null, null, null, null, (select j from m), null, null)$q$, '2 client builds');
select pg_temp.login('a7000000-0000-0000-0000-0000000000c1');   -- other company owner
select pg_temp.blocked($q$select public.walkthrough_save('a7100000-0000-0000-0000-000000000001', null, 'j1', 'X', null, null, null, null, null, (select j from m), null, null)$q$, '2 outsider builds in W');
select pg_temp.login('a7000000-0000-0000-0000-0000000000a2');   -- office
select pg_temp.blocked($q$insert into public.walkthrough_models (company_id, title, model) values ('a7100000-0000-0000-0000-000000000001', 'x', (select j from m))$q$, '2 office writes the table directly');
-- office builds on J from the plan set + spec book
insert into ids select 'w1', public.walkthrough_save('a7100000-0000-0000-0000-000000000001', null, 'j1', 'J study', 'plans', 'd1d1d1d1d1d1d1d1d1d1d1d1d1d1d1d1',
  'spec', 'd2d2d2d2d2d2d2d2d2d2d2d2d2d2d2d2', array['A2.1'], (select j from m), '{"guesses":["Kitchen island placed by eye"]}', array['Scale read from note']);
insert into ids select 'w2', public.walkthrough_save('a7100000-0000-0000-0000-000000000001', null, 'k1', 'K study', 'kplans', 'd4d4d4d4d4d4d4d4d4d4d4d4d4d4d4d4', null, null, null, (select j from m), null, null);
-- a Hub project with no website side yet gets one (office may open it)
select pg_temp.allowed($q$insert into ids select 'w3', public.walkthrough_save('a7100000-0000-0000-0000-000000000001', null, 'm1', 'M draft', null, null, null, null, null, (select j from m), null, null)$q$, '2 office builds on a new Hub project');
select pg_temp.blocked($q$select public.walkthrough_save('a7100000-0000-0000-0000-000000000001', null, 'nope', 'X', null, null, null, null, null, (select j from m), null, null)$q$, '2 unknown project accepted');
select pg_temp.blocked($q$select public.walkthrough_save('a7100000-0000-0000-0000-000000000001', null, 'j1', 'X', 'kplans', 'd4d4d4d4d4d4d4d4d4d4d4d4d4d4d4d4', null, null, null, (select j from m), null, null)$q$, '2 plan set from another project');
select pg_temp.blocked($q$select public.walkthrough_save('a7100000-0000-0000-0000-000000000001', null, 'j1', 'X', 'co', 'd3d3d3d3d3d3d3d3d3d3d3d3d3d3d3d3', null, null, null, (select j from m), null, null)$q$, '2 money document as a plan set');
select pg_temp.blocked($q$select public.walkthrough_save('a7100000-0000-0000-0000-000000000001', null, 'j1', 'X', 'plans', 'd9d9d9d9d9d9d9d9d9d9d9d9d9d9d9d9', null, null, null, (select j from m), null, null)$q$, '2 other company''s PDF');
select pg_temp.blocked($q$select public.walkthrough_save('a7100000-0000-0000-0000-000000000001', null, 'j1', 'X', null, null, 'plans', 'd2d2d2d2d2d2d2d2d2d2d2d2d2d2d2d2', null, (select j from m), null, null)$q$, '2 spec book not on its document');
select pg_temp.blocked($q$select public.walkthrough_save('a7100000-0000-0000-0000-000000000001', null, 'j1', 'X', null, null, null, null, null, '[1]', null, null)$q$, '2 model not an object');
select pg_temp.blocked($q$select public.walkthrough_save('a7100000-0000-0000-0000-000000000001', null, 'j1', 'X', null, null, null, null, null, '{"levels":[]}', null, null)$q$, '2 model with no levels');
select pg_temp.blocked($q$select public.walkthrough_save('a7100000-0000-0000-0000-000000000001', null, 'j1', 'X', null, null, null, null, null, jsonb_build_object('levels', jsonb_build_array(jsonb_build_object('name','Main','pad',repeat('x', 4100000)))), null, null)$q$, '2 model over 4 MB');
select pg_temp.blocked($q$select public.walkthrough_save('a7100000-0000-0000-0000-000000000001', null, 'j1', 'X', null, null, null, null, null, '{"levels":[{"name":"Main","labels":[["Acct 123456789012345",1,1]]}]}', null, null)$q$, '2 bank number in a room name');
select pg_temp.blocked($q$select public.walkthrough_save('a7100000-0000-0000-0000-000000000001', null, 'j1', 'SSN 123-45-6789', null, null, null, null, null, (select j from m), null, null)$q$, '2 SSN in the title');
select pg_temp.blocked($q$select public.walkthrough_save('a7100000-0000-0000-0000-000000000001', null, 'j1', 'X', null, null, null, null, null, (select j from m), '{"note":"routing 123456789012345"}', null)$q$, '2 bank number in the build notes');
-- spoofed company: W's office naming X's company, and saving W's walkthrough under X
select pg_temp.blocked($q$select public.walkthrough_save('a7100000-0000-0000-0000-000000000002', null, 'j1', 'X', null, null, null, null, null, (select j from m), null, null)$q$, '2 W office builds in X');
select pg_temp.login('a7000000-0000-0000-0000-0000000000c1');
select pg_temp.blocked($q$select public.walkthrough_save('a7100000-0000-0000-0000-000000000002', (select id from ids where k='w1'), 'j1', 'X', null, null, null, null, null, (select j from m), null, null)$q$, '2 X owner overwrites W''s walkthrough');
reset role;
select pg_temp.check((select count(*) = 3 from public.walkthrough_models where company_id = 'a7100000-0000-0000-0000-000000000001'), '2 expected 3 builds');
select pg_temp.check((select status = 'draft' and not client_shared and project_id = 'a7200000-0000-0000-0000-000000000001' and created_by = 'a7000000-0000-0000-0000-0000000000a2'
  and spec_file_id = 'd2d2d2d2d2d2d2d2d2d2d2d2d2d2d2d2' from public.walkthrough_models where id = (select id from ids where k='w1')), '2 new build not a draft on J by office');

-- ---------------------------------------------------------------- 3. who may see (owner decision 4)
set role authenticated;
select pg_temp.login('a7000000-0000-0000-0000-0000000000a1');
select pg_temp.check(pg_temp.n() = 3, '3 owner does not see every walkthrough');
select pg_temp.login('a7000000-0000-0000-0000-0000000000a3');
select pg_temp.check(pg_temp.seen('J study') and not pg_temp.seen('K study') and not pg_temp.seen('M draft'), '3 field sees a project they are not on (or not their own)');
select pg_temp.login('a7000000-0000-0000-0000-0000000000a4');
select pg_temp.check(pg_temp.n() = 0, '3 field with no projects sees walkthroughs');
select pg_temp.login('a7000000-0000-0000-0000-0000000000b1');
select pg_temp.check(pg_temp.n() <= 0, '3 client reads the table');
select pg_temp.login('a7000000-0000-0000-0000-0000000000b2');
select pg_temp.check(pg_temp.n() <= 0, '3 sub reads the table');
select pg_temp.login('a7000000-0000-0000-0000-0000000000c1');
select pg_temp.check(pg_temp.n() = 0, '3 other company reads W''s walkthroughs');
reset role;
set role anon; select pg_temp.login(null);
select pg_temp.check(pg_temp.n() <= 0, '3 signed out reads walkthroughs');
reset role;

-- ---------------------------------------------------------------- 4. status, sharing, archive, delete
set role authenticated;
select pg_temp.login('a7000000-0000-0000-0000-0000000000a3');   -- field
select pg_temp.blocked($q$select public.walkthrough_set_status((select id from ids where k='w1'), 'reviewed')$q$, '4 field marks reviewed');
select pg_temp.blocked($q$select public.walkthrough_share((select id from ids where k='w1'), true)$q$, '4 field shares');
select pg_temp.blocked($q$select public.walkthrough_archive((select id from ids where k='w1'), true)$q$, '4 field archives');
select pg_temp.blocked($q$select public.walkthrough_delete((select id from ids where k='w1'))$q$, '4 field deletes');
select pg_temp.denied($q$update public.walkthrough_models set status = 'reviewed'$q$, '4 field updates the table directly');
select pg_temp.denied($q$delete from public.walkthrough_models$q$, '4 field deletes rows directly');
select pg_temp.login('a7000000-0000-0000-0000-0000000000c1');   -- outsider
select pg_temp.blocked($q$select public.walkthrough_set_status((select id from ids where k='w1'), 'reviewed')$q$, '4 outsider marks reviewed');
select pg_temp.blocked($q$select public.walkthrough_share((select id from ids where k='w1'), true)$q$, '4 outsider shares');
select pg_temp.blocked($q$select public.walkthrough_delete((select id from ids where k='w2'))$q$, '4 outsider deletes');
select pg_temp.login('a7000000-0000-0000-0000-0000000000b1');   -- client
select pg_temp.blocked($q$select public.walkthrough_share((select id from ids where k='w1'), true)$q$, '4 client shares to themselves');
select pg_temp.login('a7000000-0000-0000-0000-0000000000a2');   -- office
select pg_temp.blocked($q$select public.walkthrough_share((select id from ids where k='w1'), true)$q$, '4 a Draft is shared with the client');
select pg_temp.allowed($q$select public.walkthrough_set_status((select id from ids where k='w1'), 'reviewed')$q$, '4 office marks reviewed');
select pg_temp.allowed($q$select public.walkthrough_share((select id from ids where k='w1'), true)$q$, '4 office shares a Reviewed walkthrough');
select pg_temp.allowed($q$select public.walkthrough_set_status((select id from ids where k='w2'), 'reviewed')$q$, '4 office reviews K');
select pg_temp.allowed($q$select public.walkthrough_share((select id from ids where k='w2'), true)$q$, '4 office shares K');
select pg_temp.blocked($q$select public.walkthrough_delete((select id from ids where k='w1'))$q$, '4 a Reviewed walkthrough is deleted');
select pg_temp.blocked($q$select public.walkthrough_set_status((select id from ids where k='w1'), 'published')$q$, '4 unknown status');
reset role;
select pg_temp.check((select status = 'reviewed' and client_shared and reviewed_by = 'a7000000-0000-0000-0000-0000000000a2' and shared_by is not null
  from public.walkthrough_models where id = (select id from ids where k='w1')), '4 review / share not recorded');

-- ---------------------------------------------------------------- 5. the client's portal (owner decision 5)
set role authenticated;
select pg_temp.login('a7000000-0000-0000-0000-0000000000b1');   -- client of J
select pg_temp.check(jsonb_array_length(public.walkthrough_portal_list('a7100000-0000-0000-0000-000000000001')) = 1, '5 client does not see the shared J walkthrough');
select pg_temp.check((public.walkthrough_portal_get('a7100000-0000-0000-0000-000000000001', (select id from ids where k='w1')) ->> 'title') = 'J study', '5 client cannot open it');
select pg_temp.check(not (public.walkthrough_portal_get('a7100000-0000-0000-0000-000000000001', (select id from ids where k='w1')) ?| array['meta','warnings','sheets','ai_cost_usd','created_by']),
  '5 the client gets build notes / warnings / spend');
select pg_temp.check(public.walkthrough_portal_get('a7100000-0000-0000-0000-000000000001', (select id from ids where k='w2')) is null, '5 client of J opens K''s walkthrough');
select pg_temp.check(public.walkthrough_portal_list('a7100000-0000-0000-0000-000000000002') = '[]', '5 client lists another company');
select pg_temp.login('a7000000-0000-0000-0000-0000000000b2');   -- sub on J
select pg_temp.check(public.walkthrough_portal_list('a7100000-0000-0000-0000-000000000001') = '[]'
  and public.walkthrough_portal_get('a7100000-0000-0000-0000-000000000001', (select id from ids where k='w1')) is null, '5 a sub sees the client walkthrough');
select pg_temp.login('a7000000-0000-0000-0000-0000000000b3');   -- architect on J
select pg_temp.check(public.walkthrough_portal_list('a7100000-0000-0000-0000-000000000001') = '[]', '5 the architect sees the client walkthrough');
select pg_temp.login('a7000000-0000-0000-0000-0000000000b4');   -- client of K
select pg_temp.check(jsonb_array_length(public.walkthrough_portal_list('a7100000-0000-0000-0000-000000000001')) = 1
  and public.walkthrough_portal_get('a7100000-0000-0000-0000-000000000001', (select id from ids where k='w1')) is null, '5 client of K sees J''s');
select pg_temp.login('a7000000-0000-0000-0000-0000000000c1');   -- outsider
select pg_temp.check(public.walkthrough_portal_list('a7100000-0000-0000-0000-000000000001') = '[]', '5 outsider lists W''s client walkthroughs');
select pg_temp.login('a7000000-0000-0000-0000-0000000000a3');   -- our own field staff use the staff path, not the portal
select pg_temp.check(public.walkthrough_portal_list('a7100000-0000-0000-0000-000000000001') = '[]', '5 staff get the portal list');
reset role;
set role anon; select pg_temp.login(null);
select pg_temp.blocked($q$select public.walkthrough_portal_list('a7100000-0000-0000-0000-000000000001')$q$, '5 signed out lists client walkthroughs');
select pg_temp.blocked($q$select public.walkthrough_portal_get('a7100000-0000-0000-0000-000000000001', (select id from ids where k='w1'))$q$, '5 signed out opens a client walkthrough');
reset role;
-- an edit puts it back to Draft and stops the sharing at once
set role authenticated; select pg_temp.login('a7000000-0000-0000-0000-0000000000a2');
select pg_temp.allowed($q$select public.walkthrough_save('a7100000-0000-0000-0000-000000000001', (select id from ids where k='w2'), 'k1', 'K study v2', 'kplans', 'd4d4d4d4d4d4d4d4d4d4d4d4d4d4d4d4', null, null, null, (select j from m), null, null)$q$, '5 office edits K');
select pg_temp.login('a7000000-0000-0000-0000-0000000000b4');
select pg_temp.check(public.walkthrough_portal_list('a7100000-0000-0000-0000-000000000001') = '[]', '5 an edited (Draft) walkthrough is still shown to the client');
select pg_temp.login('a7000000-0000-0000-0000-0000000000a2');
select pg_temp.allowed($q$select public.walkthrough_set_status((select id from ids where k='w1'), 'draft')$q$, '5 office sets back to draft');
select pg_temp.login('a7000000-0000-0000-0000-0000000000b1');
select pg_temp.check(public.walkthrough_portal_list('a7100000-0000-0000-0000-000000000001') = '[]', '5 a walkthrough back in Draft is still shown');
select pg_temp.login('a7000000-0000-0000-0000-0000000000a2');
select pg_temp.allowed($q$select public.walkthrough_set_status((select id from ids where k='w1'), 'reviewed')$q$, '5 review again');
select pg_temp.allowed($q$select public.walkthrough_share((select id from ids where k='w1'), true)$q$, '5 share again');
-- archive hides it from the client too; restore brings it back unshared
select pg_temp.allowed($q$select public.walkthrough_archive((select id from ids where k='w1'), true)$q$, '5 office archives');
select pg_temp.blocked($q$select public.walkthrough_share((select id from ids where k='w1'), true)$q$, '5 an archived walkthrough is shared');
select pg_temp.login('a7000000-0000-0000-0000-0000000000b1');
select pg_temp.check(public.walkthrough_portal_list('a7100000-0000-0000-0000-000000000001') = '[]', '5 an archived walkthrough is shown to the client');
select pg_temp.login('a7000000-0000-0000-0000-0000000000a3');
select pg_temp.check(pg_temp.seen('J study'), '5 archived walkthrough not kept for staff');
select pg_temp.login('a7000000-0000-0000-0000-0000000000a2');
select pg_temp.allowed($q$select public.walkthrough_archive((select id from ids where k='w1'), false)$q$, '5 office restores');
reset role;
select pg_temp.check((select archived_at is null and not client_shared and status = 'reviewed' from public.walkthrough_models where id = (select id from ids where k='w1')), '5 restore state wrong');

-- ---------------------------------------------------------------- 6. AI spend: $10 per build, real usage logged
set role authenticated;
select pg_temp.login('a7000000-0000-0000-0000-0000000000a3');
select pg_temp.blocked($q$select public.walkthrough_ai_spend((select id from ids where k='w3'), 'claude-opus-5-5', 1, 1, 0)$q$, '6 field logs AI spend');
select pg_temp.blocked($q$select public.walkthrough_ai_check((select id from ids where k='w3'))$q$, '6 field checks AI budget');
select pg_temp.login('a7000000-0000-0000-0000-0000000000c1');
select pg_temp.blocked($q$select public.walkthrough_ai_spend((select id from ids where k='w3'), 'claude-opus-5-5', 1, 1, 0)$q$, '6 outsider logs AI spend on W');
select pg_temp.login('a7000000-0000-0000-0000-0000000000a2');
select pg_temp.check((public.walkthrough_ai_check((select id from ids where k='w3')) ->> 'ok')::boolean, '6 new build may not call the AI');
select pg_temp.blocked($q$select public.walkthrough_ai_spend((select id from ids where k='w3'), 'claude-opus-5-5', -5, 1, 0)$q$, '6 negative tokens');
select pg_temp.blocked($q$select public.walkthrough_ai_spend((select id from ids where k='w3'), 'claude-opus-5-5', 1, 1, -1)$q$, '6 negative cost (refund)');
select pg_temp.blocked($q$select public.walkthrough_ai_spend((select id from ids where k='w3'), 'bad model!', 1, 1, 0)$q$, '6 bad model name');
select pg_temp.allowed($q$select public.walkthrough_ai_spend((select id from ids where k='w3'), 'claude-opus-5-5', 600000, 200000, 6.4)$q$, '6 first spend');
select pg_temp.check(not (public.walkthrough_ai_spend((select id from ids where k='w3'), 'claude-opus-5-5', 300000, 100000, 3.2) ->> 'stop')::boolean, '6 stop before the cap');
select pg_temp.check((public.walkthrough_ai_spend((select id from ids where k='w3'), 'claude-opus-5-5', 100000, 30000, 1.0) ->> 'stop')::boolean, '6 no stop at $10.60');
select pg_temp.check(not (public.walkthrough_ai_check((select id from ids where k='w3')) ->> 'ok')::boolean, '6 build over $10 may still call the AI');
reset role;
select pg_temp.check((select ai_calls = 3 and ai_in_tokens = 1000000 and ai_out_tokens = 330000 and ai_cost_usd = 10.6 from public.walkthrough_models where id = (select id from ids where k='w3')),
  '6 build usage not logged');
select pg_temp.check((select count(*) = 3 from public.assistant_usage where company_id = 'a7100000-0000-0000-0000-000000000001'), '6 usage missing from the company budget log');

-- ---------------------------------------------------------------- 7. delete a draft; retention archives, never deletes
set role authenticated; select pg_temp.login('a7000000-0000-0000-0000-0000000000a2');
select pg_temp.allowed($q$select public.walkthrough_delete((select id from ids where k='w2'))$q$, '7 office deletes a draft');
reset role;
select pg_temp.check(not exists (select 1 from public.walkthrough_models where id = (select id from ids where k='w2')), '7 draft not deleted');
update public.walkthrough_models set updated_at = now() - interval '91 days' where id = (select id from ids where k='w3');
update public.walkthrough_models set updated_at = now() - interval '5 years', created_at = now() - interval '5 years' where id = (select id from ids where k='w1');
set role authenticated; select pg_temp.login('a7000000-0000-0000-0000-0000000000a1');
select pg_temp.blocked($q$select public.walkthrough_retention(now() + interval '50 years')$q$, '7 owner runs retention');
select pg_temp.blocked($q$select public.estimator_retention(now() + interval '50 years')$q$, '7 owner runs estimator retention');
reset role;
set role service_role;
select pg_temp.allowed($q$select public.estimator_retention()$q$, '7 worker runs retention');
reset role;
select pg_temp.check((select archived_at is not null from public.walkthrough_models where id = (select id from ids where k='w3')), '7 unused draft not archived after 90 days');
select pg_temp.check((select archived_at is null from public.walkthrough_models where id = (select id from ids where k='w1')), '7 a 5-year-old Reviewed walkthrough was archived');
select pg_temp.check((select count(*) = 2 from public.walkthrough_models where company_id = 'a7100000-0000-0000-0000-000000000001'), '7 retention deleted a walkthrough');
-- walkthroughs go with their project
delete from public.projects where id = 'a7200000-0000-0000-0000-000000000001';
select pg_temp.check(not exists (select 1 from public.walkthrough_models where id = (select id from ids where k='w1')), '7 walkthrough outlived its project');
-- a project from another company can't be attached, even by a direct (worker) write
select pg_temp.blocked($q$insert into public.walkthrough_models (company_id, project_id, title, model) values ('a7100000-0000-0000-0000-000000000001', 'a7200000-0000-0000-0000-000000000003', 'x', (select j from m))$q$, '7 project of another company attached');

-- ---------------------------------------------------------------- 8. the import through the sync key
insert into private.hub_sync_keys (company_id, key_hash) values ('a7100000-0000-0000-0000-000000000001', encode(extensions.digest('walkthrough-test-key-0123456789abcdef', 'sha256'), 'hex'));
set role anon; select pg_temp.login(null);
select pg_temp.key('wrong');
select pg_temp.blocked($q$select public.walkthrough_sync_import('k1', 'Imported', (select j from m), null)$q$, '8 import with a wrong key');
select pg_temp.key(null);
select pg_temp.blocked($q$select public.walkthrough_sync_import('k1', 'Imported', (select j from m), null)$q$, '8 import with no key');
select pg_temp.key('walkthrough-test-key-0123456789abcdef');
select pg_temp.allowed($q$select public.walkthrough_sync_import('k1', 'Imported', (select j from m) || '{"site":{"preset":"appel"}}', null)$q$, '8 import');
select pg_temp.allowed($q$select public.walkthrough_sync_import('k1', 'Imported', (select j from m) || '{"site":{"preset":"appel"}}', null)$q$, '8 re-import');
select pg_temp.blocked($q$select public.walkthrough_sync_import('nope', 'Imported', (select j from m), null)$q$, '8 import to an unknown project');
select pg_temp.blocked($q$select public.walkthrough_sync_import('k1', 'Bad', '{"levels":"x"}', null)$q$, '8 import a bad model');
select pg_temp.key(null);
reset role;
select pg_temp.check((select count(*) = 1 and min(status) = 'reviewed' and bool_and(not client_shared) and min(look) = 'appel' from public.walkthrough_models
  where company_id = 'a7100000-0000-0000-0000-000000000001' and title = 'Imported'), '8 import not one Reviewed, unshared, Appel-look copy');

-- ---------------------------------------------------------------- report
select set_config('request.jwt.claims', '', false);
select set_config('request.headers', '', false);
\o
\pset tuples_only on
select '  HOLE: ' || why from pg_temp.failures;
select case when count(*) = 0 then 'walkthroughs: all attack checks passed' else 'walkthroughs: ' || count(*) || ' HOLE(S)' end from pg_temp.failures;
do $$ begin if exists (select 1 from pg_temp.failures) then raise exception 'walkthrough attack tests failed'; end if; end $$;
