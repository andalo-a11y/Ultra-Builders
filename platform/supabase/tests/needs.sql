-- 0048 attack tests: Needs Your Call buttons (owner-approved 2026-12-10; src/hub/needs.ts).
--  1. Review items (review/<id>, projects/<id>/review/<id>) with the new button fields (status done/snoozed,
--     resolvedAt, resolvedBy, resolvedByName, resolution, snoozeUntil, answers[], links[], resolvedRecord, parent,
--     dismissKey): the office closes one (allowed, version-checked); field staff WITHOUT the money switch, a sub, a client
--     and another company can neither read nor write them (company and project level).
--  2. ops/needs-rules ("Ignore everything from this supplier/sender"): owners and admins only. Office, field with the
--     money switch, field without it, a sub and another company can't write it (hub_write and hub_write_checked);
--     field without money, a sub and another company can't read it.
-- Runs after file_link_hardening.sql (company H is live: owner …01, office …02, field …03 without the switch; X …d…).
-- Own fixtures (project p48, ids 48…), removed at the end.
\set ON_ERROR_STOP 1
set client_min_messages = warning;
create temp table failures (why text);
grant insert on failures to anon, authenticated;
create function pg_temp.login(u uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, false);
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
-- the stored record, read as the database (not as the caller)
create function pg_temp.doc(p text) returns jsonb language sql security definer as $$
  select data from public.hub_docs where company_id = 'c1000000-0000-0000-0000-000000000000' and path = p
$$;
create function pg_temp.ver(p text) returns bigint language sql security definer as $$
  select version from public.hub_docs where company_id = 'c1000000-0000-0000-0000-000000000000' and path = p
$$;
grant execute on all functions in schema pg_temp to anon, authenticated;
\o /dev/null
\set H 'c1000000-0000-0000-0000-000000000000'
\set OWNER 'c0000000-0000-0000-0000-000000000001'
\set OFFICE 'c0000000-0000-0000-0000-000000000002'
\set FIELD 'c0000000-0000-0000-0000-000000000003'
\set XOWNER 'd0000000-0000-0000-0000-000000000001'
\set ADMIN '48000000-0000-0000-0000-0000000000a1'
\set FIELDM '48000000-0000-0000-0000-0000000000f2'
\set SUB '48000000-0000-0000-0000-0000000000b1'
\set CLIENT '48000000-0000-0000-0000-0000000000c1'
\set PROJ 'c2000000-0000-0000-0000-000000000048'

-- ---------- fixtures ----------
insert into auth.users (id, email) values (:'ADMIN', 'admin48@h.test'), (:'FIELDM', 'fieldm48@h.test'), (:'SUB', 'sub48@s.test'), (:'CLIENT', 'client48@c.test') on conflict do nothing;
insert into public.company_members (company_id, user_id, role, money) values (:'H', :'ADMIN', 'admin', false), (:'H', :'FIELDM', 'field', true);
insert into public.projects (id, company_id, name, hub_ref) values (:'PROJ', :'H', 'Needs job', 'p48');
insert into public.project_assignments (project_id, user_id, company_id) values (:'PROJ', :'FIELD', :'H'), (:'PROJ', :'FIELDM', :'H') on conflict do nothing;
insert into public.project_guests (project_id, user_id, company_id, role, org_name) values
  (:'PROJ', :'SUB', :'H', 'sub', 'Needs Plumbing'), (:'PROJ', :'CLIENT', :'H', 'client', null);
insert into public.hub_docs (company_id, path, parent, doc_id, data, money) values
  (:'H', 'projects/p48', 'projects', 'p48', '{"name":"Needs job"}', false),
  (:'H', 'projects/p48/review/issue-bruin-48943', 'projects/p48/review', 'issue-bruin-48943',
   '{"kind":"issue","rank":2,"title":"Rehearsal Bruin 48943 second receipt","status":"open","amount":321}', true),
  (:'H', 'review/new-project-48', 'review', 'new-project-48', '{"kind":"new_project","rank":1,"title":"New job at 48 Main","status":"open"}', true);

-- ---------- 1. the office closes an item with the new fields (control) ----------
select pg_temp.login(:'OFFICE'); set role authenticated;
select pg_temp.allowed(format($q$select public.hub_write_checked('c1000000-0000-0000-0000-000000000000', 'projects/p48/review/issue-bruin-48943', 'merge',
  '{"status":"done","resolution":"done","resolvedAt":"2026-12-10T18:00:00Z","resolvedBy":"c0000000-0000-0000-0000-000000000002","resolvedByName":"Oscar Office","dismissKey":"issue|bruin|48943|321.00","links":[{"path":"projects/p48/invoices/i1","label":"invoice"}],"answers":[{"q":"New or double?","a":"Double, refunded"}]}', %s)$q$,
  pg_temp.ver('projects/p48/review/issue-bruin-48943')), 'office closes a review item (Done)');
select pg_temp.allowed($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'review/new-project-48', 'merge', '{"status":"snoozed","snoozeUntil":"2026-12-17","snoozedAt":"2026-12-10T18:00:00Z","snoozedByName":"Oscar Office"}')$q$, 'office snoozes a company item');
reset role;
select pg_temp.check(pg_temp.doc('projects/p48/review/issue-bruin-48943') ->> 'status' = 'done'
  and pg_temp.doc('projects/p48/review/issue-bruin-48943') ->> 'resolvedByName' = 'Oscar Office'
  and pg_temp.doc('projects/p48/review/issue-bruin-48943') ->> 'dismissKey' = 'issue|bruin|48943|321.00', '1: the office''s Done was not stored with who and the topic key');
select pg_temp.check(pg_temp.doc('review/new-project-48') ->> 'snoozeUntil' = '2026-12-17', '1: the office''s Snooze was not stored');
-- a stale version (someone else closed it meanwhile) is refused: the button never overwrites a newer answer
select pg_temp.login(:'OFFICE'); set role authenticated;
select pg_temp.blocked($q$select public.hub_write_checked('c1000000-0000-0000-0000-000000000000', 'projects/p48/review/issue-bruin-48943', 'merge', '{"status":"open"}', 0)$q$, '1: a save based on an old version of the item went through');
reset role;

-- field staff WITHOUT the money switch: read nothing, write nothing
select pg_temp.login(:'FIELD'); set role authenticated;
select pg_temp.check((select count(*) from public.hub_read(:'H', 'projects/p48/review')) = 0, '1: field without money reads a project''s Needs Your Call items');
select pg_temp.check((select count(*) from public.hub_read(:'H', 'review')) = 0, '1: field without money reads company Needs Your Call items');
select pg_temp.blocked($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'projects/p48/review/issue-bruin-48943', 'merge', '{"status":"open"}')$q$, '1: field without money reopens an item');
select pg_temp.blocked($q$select public.hub_write_checked('c1000000-0000-0000-0000-000000000000', 'review/new-project-48', 'merge', '{"status":"ignored","resolution":"ignored"}', 1)$q$, '1: field without money ignores a company item');
select pg_temp.blocked($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'projects/p48/review/new-one', 'set', '{"kind":"issue","title":"planted","status":"open"}')$q$, '1: field without money plants a review item');
reset role;
-- a sub and a client on the job, and another company: nothing
select pg_temp.login(:'SUB'); set role authenticated;
select pg_temp.check((select count(*) from public.hub_read(:'H', 'projects/p48/review')) = 0, '1: a sub reads Needs Your Call items');
select pg_temp.blocked($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'projects/p48/review/issue-bruin-48943', 'merge', '{"status":"open"}')$q$, '1: a sub reopens an item');
select pg_temp.blocked($q$select public.hub_write_checked('c1000000-0000-0000-0000-000000000000', 'review/new-project-48', 'merge', '{"status":"done"}', 1)$q$, '1: a sub closes a company item');
reset role;
select pg_temp.login(:'CLIENT'); set role authenticated;
select pg_temp.check((select count(*) from public.hub_read(:'H', 'review')) = 0, '1: a client reads company Needs Your Call items');
select pg_temp.blocked($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'review/new-project-48', 'merge', '{"status":"done"}')$q$, '1: a client closes a company item');
reset role;
select pg_temp.login(:'XOWNER'); set role authenticated;
select pg_temp.check((select count(*) from public.hub_read(:'H', 'projects/p48/review')) = 0, '1: another company reads our Needs Your Call items');
select pg_temp.blocked($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'projects/p48/review/issue-bruin-48943', 'merge', '{"status":"open"}')$q$, '1: another company reopens our item');
reset role;
select pg_temp.check(pg_temp.doc('projects/p48/review/issue-bruin-48943') ->> 'status' = 'done' and pg_temp.doc('review/new-project-48') ->> 'status' = 'snoozed', '1: a refused write changed an item');

-- ---------- 2. ops/needs-rules: owners and admins only ----------
select pg_temp.login(:'OFFICE'); set role authenticated;
select pg_temp.blocked($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'ops/needs-rules', 'set', '{"rules":[{"match":"bruin waste","label":"Bruin Waste"}]}')$q$, '2: the office adds an "ignore everything from" rule');
select pg_temp.blocked($q$select public.hub_write_checked('c1000000-0000-0000-0000-000000000000', 'ops/needs-rules', 'set', '{"rules":[{"match":"bruin waste"}]}', -1)$q$, '2: the office adds a rule (versioned save)');
reset role;
select pg_temp.login(:'FIELDM'); set role authenticated;
select pg_temp.blocked($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'ops/needs-rules', 'set', '{"rules":[{"match":"prospect steel"}]}')$q$, '2: field with the money switch adds a rule');
reset role;
select pg_temp.login(:'FIELD'); set role authenticated;
select pg_temp.blocked($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'ops/needs-rules', 'set', '{"rules":[]}')$q$, '2: field without money writes the rules');
reset role;
select pg_temp.login(:'SUB'); set role authenticated;
select pg_temp.blocked($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'ops/needs-rules', 'set', '{"rules":[]}')$q$, '2: a sub writes the rules');
reset role;
select pg_temp.login(:'XOWNER'); set role authenticated;
select pg_temp.blocked($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'ops/needs-rules', 'set', '{"rules":[]}')$q$, '2: another company writes our rules');
reset role;
select pg_temp.check(pg_temp.doc('ops/needs-rules') is null, '2: a refused rule write created ops/needs-rules');
-- owner and admin may
select pg_temp.login(:'OWNER'); set role authenticated;
select pg_temp.allowed($q$select public.hub_write_checked('c1000000-0000-0000-0000-000000000000', 'ops/needs-rules', 'set', '{"rules":[{"match":"bruin waste","label":"Bruin Waste","byName":"Olivia Owner"}]}', -1)$q$, '2: the owner adds a rule');
reset role;
select pg_temp.login(:'ADMIN'); set role authenticated;
select pg_temp.allowed(format($q$select public.hub_write_checked('c1000000-0000-0000-0000-000000000000', 'ops/needs-rules', 'merge', '{"rules":[{"match":"bruin waste"},{"match":"fuel express"}]}', %s)$q$, pg_temp.ver('ops/needs-rules')), '2: an admin adds a rule');
reset role;
select pg_temp.check(jsonb_array_length(pg_temp.doc('ops/needs-rules') -> 'rules') = 2, '2: the admin''s rule was not stored');
-- the office still reads it (to hide those items) but can't change or delete it
select pg_temp.login(:'OFFICE'); set role authenticated;
select pg_temp.check((select count(*) from public.hub_read(:'H', 'ops') where doc_id = 'needs-rules') = 1, '2: the office can''t read the rules (the page needs them to hide items)');
select pg_temp.blocked($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'ops/needs-rules', 'delete', null)$q$, '2: the office deletes the rules');
select pg_temp.blocked($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'ops/needs-rules', 'merge', '{"rules":[]}')$q$, '2: the office empties the rules');
reset role;
-- readers: field without money, a sub and another company see nothing
select pg_temp.login(:'FIELD'); set role authenticated;
select pg_temp.check((select count(*) from public.hub_read(:'H', 'ops')) = 0, '2: field without money reads ops/needs-rules');
reset role;
select pg_temp.login(:'SUB'); set role authenticated;
select pg_temp.check((select count(*) from public.hub_read(:'H', 'ops')) = 0, '2: a sub reads ops/needs-rules');
reset role;
select pg_temp.login(:'XOWNER'); set role authenticated;
select pg_temp.check((select count(*) from public.hub_read(:'H', 'ops')) = 0, '2: another company reads ops/needs-rules');
reset role;
select pg_temp.check(jsonb_array_length(pg_temp.doc('ops/needs-rules') -> 'rules') = 2, '2: a refused write changed the rules');
-- the office still writes the other ops/ records it wrote before 0048 (nothing else narrowed)
select pg_temp.login(:'OFFICE'); set role authenticated;
select pg_temp.allowed($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'ops/needs-test48', 'set', '{"x":1}')$q$, '2: 0048 narrowed the office''s other ops/ writes');
reset role;

-- ---------- clean up ----------
delete from public.hub_changes where company_id = :'H' and (path like 'projects/p48%' or path in ('review/new-project-48', 'ops/needs-rules', 'ops/needs-test48'));
delete from public.hub_docs where company_id = :'H' and (path like 'projects/p48%' or path in ('review/new-project-48', 'ops/needs-rules', 'ops/needs-test48'));
delete from public.project_guests where project_id = :'PROJ';
delete from public.project_assignments where project_id = :'PROJ';
delete from public.projects where id = :'PROJ';
delete from public.company_members where company_id = :'H' and user_id in (:'ADMIN', :'FIELDM');
delete from auth.users where id in (:'ADMIN', :'FIELDM', :'SUB', :'CLIENT');

\o
select case when count(*) = 0 then 'ALL NEEDS YOUR CALL TESTS PASSED' else 'FAILED: ' || string_agg(why, '; ') end from pg_temp.failures;
do $$ begin if exists (select 1 from pg_temp.failures) then raise exception 'needs your call tests failed'; end if; end $$;
