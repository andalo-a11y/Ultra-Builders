-- 0052 attack tests: project status (owner OK 2026-12-11; DATA-MAP §8am; src/hub/status.ts, scripts/hub-status.mjs).
--  1. Owner, admin and office set any of the four statuses (versioned and unversioned saves); the sync key too.
--  2. Field staff WITH the money switch can still save a project's other fields but can't change its status (set,
--     merge, versioned, clearing it); field without the switch, a sub, a client and another company can't write it.
--  3. Only bidding / active / on_hold / closed (or none) — anything else is refused, for every writer.
--  4. A whole-record save without `status` keeps the stored one (an older page never wipes it).
--  5. A new project may start as bidding or active by a money person; on hold / closed need the office.
--  6. Who reads it: field staff without money see it (whitelist), a sub / client / other company don't.
--  7. The linked website project follows (bidding → lead, closed → closed, on hold / active → active), and
--     project_for_hub creates a website side with the Hub's status.
-- Each check fails without 0052 (no trigger: field-with-money changes it, bad values are stored, a set wipes it, field
-- staff get no status, the website side never follows). Runs after takeoff_import.sql (company H is live: owner …01,
-- office …02, field …03 without the switch; X …d…). Own fixtures (projects p52*, ids 52…), removed at the end.
\set ON_ERROR_STOP 1
set client_min_messages = warning;
create temp table failures (why text);
grant insert on failures to anon, authenticated;
create function pg_temp.login(u uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, false);
$$;
create function pg_temp.key(tok text) returns void language sql as $$
  select set_config('request.headers', json_build_object('x-hub-sync-token', tok)::text, false);
$$;
create function pg_temp.allowed(sql text, why text) returns void language plpgsql as $$
begin
  execute sql;
exception when others then
  insert into pg_temp.failures values (why || ' — ' || sqlerrm);
end $$;
create function pg_temp.blocked(sql text, why text) returns void language plpgsql as $$
begin
  begin
    execute sql;
    raise exception 'ATTACK-SUCCEEDED';
  exception when others then
    if sqlerrm = 'ATTACK-SUCCEEDED' then insert into pg_temp.failures values (why); end if;
  end;
end $$;
create function pg_temp.check(ok boolean, why text) returns void language plpgsql as $$
begin if not coalesce(ok, false) then insert into pg_temp.failures values (why); end if; end $$;
create function pg_temp.st(p text) returns text language sql security definer as $$
  select data ->> 'status' from public.hub_docs where company_id = 'c1000000-0000-0000-0000-000000000000' and path = p
$$;
create function pg_temp.ver(p text) returns bigint language sql security definer as $$
  select version from public.hub_docs where company_id = 'c1000000-0000-0000-0000-000000000000' and path = p
$$;
create function pg_temp.site(ref text) returns text language sql security definer as $$
  select status::text from public.projects where company_id = 'c1000000-0000-0000-0000-000000000000' and hub_ref = ref
$$;
grant execute on all functions in schema pg_temp to anon, authenticated;
create temp table keys (tok text);
grant select, insert on keys to anon, authenticated;
\o /dev/null
\set H 'c1000000-0000-0000-0000-000000000000'
\set OWNER 'c0000000-0000-0000-0000-000000000001'
\set OFFICE 'c0000000-0000-0000-0000-000000000002'
\set FIELD 'c0000000-0000-0000-0000-000000000003'
\set XOWNER 'd0000000-0000-0000-0000-000000000001'
\set ADMIN '52000000-0000-0000-0000-0000000000a1'
\set FIELDM '52000000-0000-0000-0000-0000000000f2'
\set SUB '52000000-0000-0000-0000-0000000000b1'
\set CLIENT '52000000-0000-0000-0000-0000000000c1'
\set PROJ 'c2000000-0000-0000-0000-000000000052'

-- ---------- fixtures ----------
insert into auth.users (id, email) values (:'ADMIN', 'admin52@h.test'), (:'FIELDM', 'fieldm52@h.test'), (:'SUB', 'sub52@s.test'), (:'CLIENT', 'client52@c.test') on conflict do nothing;
insert into public.company_members (company_id, user_id, role, money) values (:'H', :'ADMIN', 'admin', false), (:'H', :'FIELDM', 'field', true);
insert into public.projects (id, company_id, name, hub_ref, status) values (:'PROJ', :'H', 'Status job', 'p52', 'active');
insert into public.project_assignments (project_id, user_id, company_id) values (:'PROJ', :'FIELD', :'H'), (:'PROJ', :'FIELDM', :'H') on conflict do nothing;
insert into public.project_guests (project_id, user_id, company_id, role, org_name) values
  (:'PROJ', :'SUB', :'H', 'sub', 'Status Plumbing'), (:'PROJ', :'CLIENT', :'H', 'client', null);
insert into public.hub_docs (company_id, path, parent, doc_id, data, money, version) values
  (:'H', 'projects/p52', 'projects', 'p52', '{"name":"Status job","address":"52 Main St"}', false, 0),
  (:'H', 'projects/p52b', 'projects', 'p52b', '{"name":"Second status job"}', false, 0);

-- ---------- 1. owner / admin / office set it; the sync key too ----------
select pg_temp.login(:'OFFICE'); set role authenticated;
select pg_temp.allowed(format($q$select public.hub_write_checked('c1000000-0000-0000-0000-000000000000', 'projects/p52', 'merge', '{"status":"on_hold"}', %s)$q$, pg_temp.ver('projects/p52')), 'office puts a project on hold');
reset role;
select pg_temp.check(pg_temp.st('projects/p52') = 'on_hold', '1: the office''s On hold was not stored');
select pg_temp.login(:'ADMIN'); set role authenticated;
select pg_temp.allowed($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'projects/p52', 'merge', '{"status":"closed"}')$q$, 'admin closes a project');
reset role;
select pg_temp.check(pg_temp.st('projects/p52') = 'closed', '1: the admin''s Closed was not stored');
select pg_temp.login(:'OWNER'); set role authenticated;
select pg_temp.allowed($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'projects/p52', 'merge', '{"status":"active"}')$q$, 'owner reopens a project');
insert into pg_temp.keys select public.hub_new_sync_key(:'H');
reset role;
select pg_temp.check(pg_temp.st('projects/p52') = 'active', '1: the owner''s Reopen was not stored');
select pg_temp.key((select tok from pg_temp.keys));
set role anon;
select pg_temp.allowed(format($q$select public.hub_sync_write('projects/p52b', 'merge', '{"status":"bidding"}', %s)$q$, pg_temp.ver('projects/p52b')), 'the sync key sets a status');
reset role;
select set_config('request.headers', '', false);
select pg_temp.check(pg_temp.st('projects/p52b') = 'bidding', '1: the sync key''s status was not stored');

-- ---------- 2. field staff with the money switch: other fields yes, status no ----------
select pg_temp.login(:'FIELDM'); set role authenticated;
select pg_temp.allowed($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'projects/p52', 'merge', '{"address":"52 Main Street"}')$q$, 'field with the money switch edits the address');
select pg_temp.blocked($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'projects/p52', 'merge', '{"status":"closed"}')$q$, '2: field with the money switch closes a project (merge)');
select pg_temp.blocked($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'projects/p52', 'set', '{"name":"Status job","status":"on_hold"}')$q$, '2: field with the money switch puts it on hold (set)');
select pg_temp.blocked(format($q$select public.hub_write_checked('c1000000-0000-0000-0000-000000000000', 'projects/p52', 'merge', '{"status":"bidding"}', %s)$q$, pg_temp.ver('projects/p52')), '2: field with the money switch changes it (versioned)');
select pg_temp.blocked($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'projects/p52', 'merge', '{"status":null}')$q$, '2: field with the money switch clears it');
-- the same status sent back with a whole-record save is not a change (their Settings save keeps working)
select pg_temp.allowed($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'projects/p52', 'set', '{"name":"Status job","address":"52 Main Street","status":"active"}')$q$, 'field with the money switch saves Settings with the status unchanged');
reset role;
select pg_temp.login(:'FIELD'); set role authenticated;
select pg_temp.blocked($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'projects/p52', 'merge', '{"status":"closed"}')$q$, '2: field without the money switch closes a project');
reset role;
select pg_temp.login(:'SUB'); set role authenticated;
select pg_temp.blocked($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'projects/p52', 'merge', '{"status":"closed"}')$q$, '2: a sub closes a project');
reset role;
select pg_temp.login(:'CLIENT'); set role authenticated;
select pg_temp.blocked($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'projects/p52', 'merge', '{"status":"closed"}')$q$, '2: a client closes a project');
reset role;
select pg_temp.login(:'XOWNER'); set role authenticated;
select pg_temp.blocked($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'projects/p52', 'merge', '{"status":"closed"}')$q$, '2: another company closes our project');
reset role;
select pg_temp.check(pg_temp.st('projects/p52') = 'active', '2: a refused write changed the status');

-- ---------- 3. only the four values ----------
select pg_temp.login(:'OWNER'); set role authenticated;
select pg_temp.blocked($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'projects/p52', 'merge', '{"status":"archived"}')$q$, '3: an unknown status was stored');
select pg_temp.blocked($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'projects/p52', 'merge', '{"status":"Closed"}')$q$, '3: a differently spelled status was stored');
select pg_temp.blocked($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'projects/p52', 'merge', '{"status":{"v":"closed"}}')$q$, '3: an object status was stored');
select pg_temp.blocked($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'projects/p52', 'merge', '{"status":3}')$q$, '3: a number status was stored');
reset role;
select pg_temp.key((select tok from pg_temp.keys));
set role anon;
select pg_temp.blocked(format($q$select public.hub_sync_write('projects/p52', 'merge', '{"status":"done"}', %s)$q$, pg_temp.ver('projects/p52')), '3: the sync key stored an unknown status');
reset role;
select set_config('request.headers', '', false);
-- other records may still use a field called status (an invoice, a review item): not checked here
select pg_temp.login(:'OFFICE'); set role authenticated;
select pg_temp.allowed($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'projects/p52/punch/p52x', 'set', '{"title":"x","status":"doing"}')$q$, 'a punch item keeps its own status values');
reset role;
-- the owner may clear it (reads as Active)
select pg_temp.login(:'OWNER'); set role authenticated;
select pg_temp.allowed($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'projects/p52b', 'merge', '{"status":null}')$q$, 'owner clears a status');
reset role;
select pg_temp.check(pg_temp.st('projects/p52b') is null, '3: clearing the status did not store');

-- ---------- 4. a whole-record save without the field keeps it ----------
select pg_temp.login(:'OWNER'); set role authenticated;
select pg_temp.allowed($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'projects/p52', 'merge', '{"status":"closed"}')$q$, 'owner closes p52');
reset role;
select pg_temp.login(:'FIELDM'); set role authenticated;
select pg_temp.allowed($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'projects/p52', 'set', '{"name":"Status job","address":"52 Main St"}')$q$, 'field with money saves the whole record from an older page (no status)');
reset role;
select pg_temp.check(pg_temp.st('projects/p52') = 'closed', '4: a whole-record save without status wiped the Closed status');
select pg_temp.key((select tok from pg_temp.keys));
set role anon;
select pg_temp.allowed(format($q$select public.hub_sync_write('projects/p52', 'set', '{"name":"Status job","address":"52 Main St"}', %s)$q$, pg_temp.ver('projects/p52')), 'the sync saves the whole record without status');
reset role;
select set_config('request.headers', '', false);
select pg_temp.check(pg_temp.st('projects/p52') = 'closed', '4: the sync''s whole-record save wiped the status');

-- ---------- 5. new projects ----------
select pg_temp.login(:'FIELDM'); set role authenticated;
select pg_temp.allowed($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'projects/p52new', 'set', '{"name":"New bid 52","status":"bidding"}')$q$, 'a money person creates a new bid');
select pg_temp.blocked($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'projects/p52new2', 'set', '{"name":"New 52","status":"closed"}')$q$, '5: field with money creates a project already closed');
reset role;
select pg_temp.check(pg_temp.st('projects/p52new') = 'bidding', '5: the new bid did not start as Bidding');
select pg_temp.login(:'OFFICE'); set role authenticated;
select pg_temp.allowed($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'projects/p52new3', 'set', '{"name":"Old job 52","status":"closed"}')$q$, 'the office adds an already-closed job');
reset role;

-- ---------- 6. who reads it ----------
select pg_temp.login(:'FIELD'); set role authenticated;
select pg_temp.check((select data ->> 'status' from public.hub_read(:'H', 'projects') where doc_id = 'p52') = 'closed', '6: field staff without money don''t see the status');
reset role;
select pg_temp.login(:'SUB'); set role authenticated;
select pg_temp.check(coalesce((select string_agg(data::text, ',') from public.hub_read(:'H', 'projects')), '') !~ '"status"', '6: a sub reads project status through hub_read');
reset role;
select pg_temp.login(:'XOWNER'); set role authenticated;
select pg_temp.check((select count(*) from public.hub_read(:'H', 'projects')) = 0, '6: another company reads our projects');
reset role;

-- ---------- 7. the website side follows ----------
select pg_temp.check(pg_temp.site('p52') = 'closed', '7: the website project did not follow Closed');
select pg_temp.login(:'OWNER'); set role authenticated;
select pg_temp.allowed($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'projects/p52', 'merge', '{"status":"bidding"}')$q$, 'owner marks p52 bidding');
reset role;
select pg_temp.check(pg_temp.site('p52') = 'lead', '7: Bidding did not make the website project a lead');
select pg_temp.login(:'OWNER'); set role authenticated;
select pg_temp.allowed($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'projects/p52', 'merge', '{"status":"on_hold"}')$q$, 'owner puts p52 on hold');
reset role;
select pg_temp.check(pg_temp.site('p52') = 'active', '7: On hold did not leave the website project active');
-- a website "closeout" is kept for active / on hold
update public.projects set status = 'closeout' where id = :'PROJ';
select pg_temp.login(:'OWNER'); set role authenticated;
select pg_temp.allowed($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'projects/p52', 'merge', '{"status":"active"}')$q$, 'owner reopens p52');
reset role;
select pg_temp.check(pg_temp.site('p52') = 'closeout', '7: Active overwrote the website''s closeout');
-- a website side created for a closed Hub project starts closed
select pg_temp.login(:'OWNER'); set role authenticated;
select pg_temp.allowed($q$select public.project_for_hub('c1000000-0000-0000-0000-000000000000', 'p52new3')$q$, 'owner opens the website side of a closed job');
reset role;
select pg_temp.check(pg_temp.site('p52new3') = 'closed', '7: project_for_hub created a closed job''s website side as active');

-- ---------- clean up ----------
delete from public.hub_changes where company_id = :'H' and path like 'projects/p52%';
delete from public.hub_docs where company_id = :'H' and path like 'projects/p52%';
delete from public.project_guests where project_id = :'PROJ';
delete from public.project_assignments where project_id = :'PROJ';
delete from public.projects where company_id = :'H' and (id = :'PROJ' or hub_ref like 'p52%');
delete from public.company_members where company_id = :'H' and user_id in (:'ADMIN', :'FIELDM');
delete from auth.users where id in (:'ADMIN', :'FIELDM', :'SUB', :'CLIENT');

\o
select case when count(*) = 0 then 'ALL PROJECT STATUS TESTS PASSED' else 'FAILED: ' || string_agg(why, '; ') end from pg_temp.failures;
do $$ begin if exists (select 1 from pg_temp.failures) then raise exception 'project status tests failed'; end if; end $$;
