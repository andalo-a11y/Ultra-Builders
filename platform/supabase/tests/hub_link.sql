-- One project list (0016): website projects linked to Hub projects. Attack cases: only staff open a Hub project's
-- website side, only managers create it, only owners/admins match or unmatch, never across companies, and hub_ref
-- can't be written directly.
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

-- company C: owner e1, admin e2, office e3, field e4 (not on any project); client e5 on C's old job; company Y owner e6
insert into auth.users (id, email) values
 ('b9000000-0000-0000-0000-0000000000e1','o@hl.test'), ('b9000000-0000-0000-0000-0000000000e2','a@hl.test'),
 ('b9000000-0000-0000-0000-0000000000e3','f@hl.test'), ('b9000000-0000-0000-0000-0000000000e4','d@hl.test'),
 ('b9000000-0000-0000-0000-0000000000e5','c@hl.test'), ('b9000000-0000-0000-0000-0000000000e6','y@hl.test');
insert into public.companies (id, name) values ('ba000000-0000-0000-0000-000000000001','HC'), ('ba000000-0000-0000-0000-000000000002','HY');
insert into public.company_members (company_id, user_id, role) values
 ('ba000000-0000-0000-0000-000000000001','b9000000-0000-0000-0000-0000000000e1','owner'),
 ('ba000000-0000-0000-0000-000000000001','b9000000-0000-0000-0000-0000000000e2','admin'),
 ('ba000000-0000-0000-0000-000000000001','b9000000-0000-0000-0000-0000000000e3','office'),
 ('ba000000-0000-0000-0000-000000000001','b9000000-0000-0000-0000-0000000000e4','field'),
 ('ba000000-0000-0000-0000-000000000002','b9000000-0000-0000-0000-0000000000e6','owner');
insert into public.projects (id, company_id, name) values
 ('bb000000-0000-0000-0000-000000000001','ba000000-0000-0000-0000-000000000001','Old website job'),
 ('bb000000-0000-0000-0000-000000000002','ba000000-0000-0000-0000-000000000002','Y job');
insert into public.project_guests (project_id, user_id, company_id, role, org_name) values
 ('bb000000-0000-0000-0000-000000000001','b9000000-0000-0000-0000-0000000000e5','ba000000-0000-0000-0000-000000000001','client', null);
insert into public.hub_docs (company_id, path, parent, doc_id, data, money) values
 ('ba000000-0000-0000-0000-000000000001','projects/10-elm','projects','10-elm','{"name":"10 Elm","address":"10 Elm St"}', false),
 ('ba000000-0000-0000-0000-000000000001','projects/20-oak','projects','20-oak','{"name":"20 Oak","address":"20 Oak St"}', false),
 ('ba000000-0000-0000-0000-000000000002','projects/99-y','projects','99-y','{"name":"Y Hub job"}', false);

-- ---------- attacks ----------
set role anon;
select pg_temp.blocked($q$select public.project_for_hub('ba000000-0000-0000-0000-000000000001','10-elm')$q$, 'anon opened a Hub project');
reset role;
set role authenticated; select pg_temp.login('b9000000-0000-0000-0000-0000000000e4');   -- field
select pg_temp.blocked($q$select public.project_for_hub('ba000000-0000-0000-0000-000000000001','10-elm')$q$, 'field created a website project');
select pg_temp.blocked($q$select public.link_hub_project('bb000000-0000-0000-0000-000000000001','10-elm')$q$, 'field matched a project');
reset role;
set role authenticated; select pg_temp.login('b9000000-0000-0000-0000-0000000000e3');   -- office
select pg_temp.blocked($q$select public.link_hub_project('bb000000-0000-0000-0000-000000000001','10-elm')$q$, 'office matched a project');
select pg_temp.blocked($q$do $d$ begin update public.projects set hub_ref = '10-elm' where id = 'bb000000-0000-0000-0000-000000000001'; if not found then raise exception 'no row'; end if; end $d$$q$, 'office wrote hub_ref directly');
select pg_temp.blocked($q$insert into public.projects (company_id, name, hub_ref) values ('ba000000-0000-0000-0000-000000000001','x','20-oak')$q$, 'office inserted a hub_ref directly');
reset role;
set role authenticated; select pg_temp.login('b9000000-0000-0000-0000-0000000000e5');   -- client
select pg_temp.blocked($q$select public.project_for_hub('ba000000-0000-0000-0000-000000000001','10-elm')$q$, 'client opened a Hub project');
select pg_temp.blocked($q$select public.unlink_hub_project('bb000000-0000-0000-0000-000000000001')$q$, 'client unmatched a project');
reset role;
set role authenticated; select pg_temp.login('b9000000-0000-0000-0000-0000000000e6');   -- other company's owner
select pg_temp.blocked($q$select public.project_for_hub('ba000000-0000-0000-0000-000000000001','10-elm')$q$, 'other company opened our Hub project');
select pg_temp.blocked($q$select public.link_hub_project('bb000000-0000-0000-0000-000000000001','10-elm')$q$, 'other company matched our project');
select pg_temp.blocked($q$select public.link_hub_project('bb000000-0000-0000-0000-000000000002','10-elm')$q$, 'other company linked to our Hub project');
reset role;
set role authenticated; select pg_temp.login('b9000000-0000-0000-0000-0000000000e1');   -- owner
select pg_temp.blocked($q$select public.link_hub_project('bb000000-0000-0000-0000-000000000001','99-y')$q$, 'owner linked to another company''s Hub project');
select pg_temp.blocked($q$select public.link_hub_project('bb000000-0000-0000-0000-000000000001','nope')$q$, 'owner linked to a missing Hub project');
select pg_temp.blocked($q$select public.link_hub_project('bb000000-0000-0000-0000-000000000001','../x')$q$, 'bad ref accepted');
select pg_temp.blocked($q$select public.project_for_hub('ba000000-0000-0000-0000-000000000001','missing')$q$, 'opened a Hub project that does not exist');
reset role;

-- ---------- what should work ----------
set role authenticated; select pg_temp.login('b9000000-0000-0000-0000-0000000000e3');   -- office opens 20 Oak: created once
select pg_temp.allowed($q$select public.project_for_hub('ba000000-0000-0000-0000-000000000001','20-oak')$q$, 'office could not open 20 Oak');
reset role;
select pg_temp.check((select count(*) from public.projects where hub_ref = '20-oak') = 1, '20 Oak website side not created once');
select pg_temp.check((select name from public.projects where hub_ref = '20-oak') = '20 Oak', 'name not taken from the Hub');
set role authenticated; select pg_temp.login('b9000000-0000-0000-0000-0000000000e2');   -- admin opens it again: same row
select pg_temp.allowed($q$select public.project_for_hub('ba000000-0000-0000-0000-000000000001','20-oak')$q$, 'admin could not open 20 Oak');
reset role;
select pg_temp.check((select count(*) from public.projects where hub_ref = '20-oak') = 1, 'second open made a duplicate');
set role authenticated; select pg_temp.login('b9000000-0000-0000-0000-0000000000e1');   -- owner matches the old job to 10 Elm
select pg_temp.allowed($q$select public.link_hub_project('bb000000-0000-0000-0000-000000000001','10-elm')$q$, 'owner could not match');
select pg_temp.blocked($q$select public.link_hub_project((select id from public.projects where hub_ref = '20-oak'),'10-elm')$q$, 'one Hub project matched twice');
reset role;
-- the client still sees the old job (nothing deleted); field still can't open it (not assigned)
set role authenticated; select pg_temp.login('b9000000-0000-0000-0000-0000000000e4');
select pg_temp.blocked($q$select public.project_for_hub('ba000000-0000-0000-0000-000000000001','10-elm')$q$, 'unassigned field opened 10 Elm');
reset role;
-- after opening, the website side takes the Hub's name
set role authenticated; select pg_temp.login('b9000000-0000-0000-0000-0000000000e1');
select pg_temp.check(public.project_for_hub('ba000000-0000-0000-0000-000000000001','10-elm') = 'bb000000-0000-0000-0000-000000000001', 'matched project not returned');
reset role;
select pg_temp.check((select name from public.projects where id = 'bb000000-0000-0000-0000-000000000001') = '10 Elm', 'matched project did not take the Hub name');
set role authenticated; select pg_temp.login('b9000000-0000-0000-0000-0000000000e1');
select pg_temp.allowed($q$select public.unlink_hub_project('bb000000-0000-0000-0000-000000000001')$q$, 'owner could not unmatch');
reset role;
select pg_temp.check(exists (select 1 from public.projects where id = 'bb000000-0000-0000-0000-000000000001' and hub_ref is null), 'unmatch deleted or kept the link');

-- Project facts (0047): the website project copies the short street address only, never the facts
update public.hub_docs set data = data || '{"address":"20 Oak St, Telluride, CO 81435","facts":{"owner":{"name":"Olive Owner"},"contract":{"type":"T&M"}},"factsMoney":{"feePct":18},"notesArchive":{"text":"20 Oak St · owner Olive Owner · T&M 18% · old paragraph"}}'::jsonb
 where company_id = 'ba000000-0000-0000-0000-000000000001' and path = 'projects/20-oak';
set role authenticated; select pg_temp.login('b9000000-0000-0000-0000-0000000000e1');
select pg_temp.allowed($q$select public.project_for_hub('ba000000-0000-0000-0000-000000000001','20-oak')$q$, 'owner could not open 20 Oak after the cleanup');
reset role;
select pg_temp.check((select address from public.projects where hub_ref = '20-oak') = '20 Oak St, Telluride, CO 81435', 'website project did not take the short street address');
select pg_temp.check(not exists (select 1 from public.projects where hub_ref = '20-oak' and (address ~* 'owner|olive|18%|T&M')), 'website project address holds facts');

\o
select case when count(*) = 0 then 'ALL HUB LINK TESTS PASSED' else 'FAILED: ' || string_agg(why, '; ') end from pg_temp.failures;
do $$ begin if exists (select 1 from pg_temp.failures) then raise exception 'hub link tests failed'; end if; end $$;
