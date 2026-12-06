-- Client/sub view sharing (0014): guests read items only through guest_items(), with only the fields allowed. Attack cases first.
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

-- company C: owner e1, office e2, field assigned to P e3, field NOT assigned e4;
-- guests on P: client e5, sub Sparks e6, sub Pipe e7, architect e8; client on other project Q e9; company Y owner ea
insert into auth.users (id, email) values
 ('54000000-0000-0000-0000-0000000000e1','o@vs.test'), ('54000000-0000-0000-0000-0000000000e2','f@vs.test'),
 ('54000000-0000-0000-0000-0000000000e3','a@vs.test'), ('54000000-0000-0000-0000-0000000000e4','u@vs.test'),
 ('54000000-0000-0000-0000-0000000000e5','c@vs.test'), ('54000000-0000-0000-0000-0000000000e6','s@vs.test'),
 ('54000000-0000-0000-0000-0000000000e7','t@vs.test'), ('54000000-0000-0000-0000-0000000000e8','r@vs.test'),
 ('54000000-0000-0000-0000-0000000000e9','q@vs.test'), ('54000000-0000-0000-0000-0000000000ea','z@vs.test');
insert into public.companies (id, name) values ('5d000000-0000-0000-0000-000000000001','VC'), ('5d000000-0000-0000-0000-000000000002','VY');
insert into public.company_members (company_id, user_id, role) values
 ('5d000000-0000-0000-0000-000000000001','54000000-0000-0000-0000-0000000000e1','owner'),
 ('5d000000-0000-0000-0000-000000000001','54000000-0000-0000-0000-0000000000e2','office'),
 ('5d000000-0000-0000-0000-000000000001','54000000-0000-0000-0000-0000000000e3','field'),
 ('5d000000-0000-0000-0000-000000000001','54000000-0000-0000-0000-0000000000e4','field'),
 ('5d000000-0000-0000-0000-000000000002','54000000-0000-0000-0000-0000000000ea','owner');
insert into public.projects (id, company_id, name) values
 ('5e000000-0000-0000-0000-000000000001','5d000000-0000-0000-0000-000000000001','VS job P'),
 ('5e000000-0000-0000-0000-000000000002','5d000000-0000-0000-0000-000000000001','VS job Q');
insert into public.project_assignments (project_id, user_id, company_id) values
 ('5e000000-0000-0000-0000-000000000001','54000000-0000-0000-0000-0000000000e3','5d000000-0000-0000-0000-000000000001');
insert into public.project_guests (project_id, user_id, company_id, role, org_name) values
 ('5e000000-0000-0000-0000-000000000001','54000000-0000-0000-0000-0000000000e5','5d000000-0000-0000-0000-000000000001','client', null),
 ('5e000000-0000-0000-0000-000000000001','54000000-0000-0000-0000-0000000000e6','5d000000-0000-0000-0000-000000000001','sub', 'Sparks Electric'),
 ('5e000000-0000-0000-0000-000000000001','54000000-0000-0000-0000-0000000000e7','5d000000-0000-0000-0000-000000000001','sub', 'Pipe Co'),
 ('5e000000-0000-0000-0000-000000000001','54000000-0000-0000-0000-0000000000e8','5d000000-0000-0000-0000-000000000001','architect', null),
 ('5e000000-0000-0000-0000-000000000002','54000000-0000-0000-0000-0000000000e9','5d000000-0000-0000-0000-000000000001','client', null);
insert into public.items (id, project_id, kind, title, status, location, priority, description, visibility, assigned_org, assignee_ids, ball_in_court, position) values
 ('5f000000-0000-0000-0000-000000000001','5e000000-0000-0000-0000-000000000001','punch','Internal margin note','todo','Office',null,'SECRET internal','internal',null,'{}',null,1),
 ('5f000000-0000-0000-0000-000000000002','5e000000-0000-0000-0000-000000000001','punch','Kitchen tile','todo','Kitchen','high','Grout color TBD','client',null,'{54000000-0000-0000-0000-0000000000e3}','54000000-0000-0000-0000-0000000000e3',2),
 ('5f000000-0000-0000-0000-000000000003','5e000000-0000-0000-0000-000000000001','punch','Bath fan','done','Bath',null,'Replace fan','everyone','Sparks Electric','{54000000-0000-0000-0000-0000000000e3}',null,3),
 ('5f000000-0000-0000-0000-000000000004','5e000000-0000-0000-0000-000000000001','punch','Rough-in','todo','Garage',null,'Panel B','subs','Sparks Electric','{}',null,4),
 ('5f000000-0000-0000-0000-000000000005','5e000000-0000-0000-0000-000000000001','punch','Water line','todo','Yard',null,'Main','subs','Pipe Co','{}',null,5),
 ('5f000000-0000-0000-0000-000000000006','5e000000-0000-0000-0000-000000000001','change_order','CO 1 windows','sent',null,null,'Upgrade','client',null,'{}',null,6),
 ('5f000000-0000-0000-0000-000000000007','5e000000-0000-0000-0000-000000000002','punch','Q item','todo','Den',null,'Q','client',null,'{}',null,1);
insert into public.files (id, company_id, project_id, item_id, storage_path, name, visibility) values
 ('5a000000-0000-0000-0000-000000000001','5d000000-0000-0000-0000-000000000001','5e000000-0000-0000-0000-000000000001','5f000000-0000-0000-0000-000000000004',
  '5d000000-0000-0000-0000-000000000001/5e000000-0000-0000-0000-000000000001/5a000000-0000-0000-0000-000000000001/panel.pdf','panel.pdf','subs');
create temp table ids (k text primary key, v uuid);
grant all on ids to authenticated;
-- every key a guest may ever get back on an item
create function pg_temp.safe_keys(j jsonb) returns boolean language sql as $$
  select not exists (select 1 from jsonb_array_elements(j->'items') x, jsonb_object_keys(x) k
                     where k not in ('id','project_id','kind','title','status','location','due_date','end_date','description','priority','checklist','updated_at','closed_at'))
$$;
create function pg_temp.titles(j jsonb) returns text language sql as $$
  select coalesce(string_agg(x->>'title', ',' order by x->>'title'), '') from jsonb_array_elements(j->'items') x
$$;
grant execute on all functions in schema pg_temp to authenticated;

-- ===== signed out =====
set role anon;
select pg_temp.blocked($q$select public.guest_items('5e000000-0000-0000-0000-000000000001', 'items')$q$, 'anon: guest_items');
select pg_temp.blocked($q$select * from public.view_shares$q$, 'anon: read view_shares');
select pg_temp.blocked($q$select public.view_share_save('5e000000-0000-0000-0000-000000000001', 'items', null, 'x', 'clients', null, '{}', '[]', '{}')$q$, 'anon: publish');
reset role;

-- ===== defaults, before anything is published =====
set role authenticated; select pg_temp.login('54000000-0000-0000-0000-0000000000e5');   -- client
select pg_temp.check((select count(*) from public.items) = 0, 'client: reads the items table directly (whole rows)');
select pg_temp.check(pg_temp.titles(public.guest_items('5e000000-0000-0000-0000-000000000001', 'items')) = 'Bath fan,Kitchen tile', 'client: default rows should be client/everyone items only');
select pg_temp.check(pg_temp.safe_keys(public.guest_items('5e000000-0000-0000-0000-000000000001', 'items')), 'client: got a field guests must never get (crew, ball in court, source, position...)');
select pg_temp.check((public.guest_items('5e000000-0000-0000-0000-000000000001', 'items')->'items'->0) ? 'description', 'client: default should include description (owner decision)');
select pg_temp.check(not ((public.guest_items('5e000000-0000-0000-0000-000000000001', 'items')->'items'->0) ? 'priority'), 'client: default should not include priority');
select pg_temp.check(pg_temp.titles(public.guest_items('5e000000-0000-0000-0000-000000000001', 'change-orders')) = 'CO 1 windows', 'client: change-orders page');
select pg_temp.blocked($q$select public.guest_items('5e000000-0000-0000-0000-000000000002', 'items')$q$, 'client: reads a project they are not on');
select pg_temp.blocked($q$select public.guest_items('5e000000-0000-0000-0000-000000000001', 'secret')$q$, 'client: unknown page');
select pg_temp.check((select count(*) from public.view_shares) = 0, 'client: reads view_shares settings directly');
select pg_temp.blocked($q$select public.view_share_save('5e000000-0000-0000-0000-000000000001', 'items', null, 'x', 'clients', null, '{}', '[]', '{}')$q$, 'client: publishes a view');
select pg_temp.blocked($q$select public.view_share_preview('5e000000-0000-0000-0000-000000000001', 'items', null, null)$q$, 'client: uses staff preview');
reset role;
set role authenticated; select pg_temp.login('54000000-0000-0000-0000-0000000000e6');   -- sub Sparks
select pg_temp.check((select count(*) from public.items) = 0, 'sub: reads the items table directly');
select pg_temp.check(pg_temp.titles(public.guest_items('5e000000-0000-0000-0000-000000000001', 'items')) = 'Bath fan,Rough-in', 'sub: should see only its own company''s shared items');
select pg_temp.check(not ((public.guest_items('5e000000-0000-0000-0000-000000000001', 'items')->'items'->0) ? 'description'), 'sub: default should not include description');
select pg_temp.check(pg_temp.safe_keys(public.guest_items('5e000000-0000-0000-0000-000000000001', 'items')), 'sub: got a forbidden field');
select pg_temp.check((select count(*) from public.files) = 1, 'sub: lost its own shared file (files policy needs item_org)');
reset role;
set role authenticated; select pg_temp.login('54000000-0000-0000-0000-0000000000e7');   -- sub Pipe
select pg_temp.check(pg_temp.titles(public.guest_items('5e000000-0000-0000-0000-000000000001', 'items')) = 'Water line', 'sub Pipe: sees another sub''s items');
select pg_temp.check((select count(*) from public.files) = 0, 'sub Pipe: sees another sub''s file');
reset role;
set role authenticated; select pg_temp.login('54000000-0000-0000-0000-0000000000ea');   -- other company
select pg_temp.blocked($q$select public.guest_items('5e000000-0000-0000-0000-000000000001', 'items')$q$, 'other company: guest_items');
select pg_temp.blocked($q$select public.view_share_save('5e000000-0000-0000-0000-000000000001', 'items', null, 'x', 'clients', null, '{}', '[]', '{}')$q$, 'other company: publishes');
select pg_temp.blocked($q$select public.view_share_preview('5e000000-0000-0000-0000-000000000001', 'items', null, null)$q$, 'other company: preview');
reset role;
set role authenticated; select pg_temp.login('54000000-0000-0000-0000-0000000000e3');   -- field, assigned
select pg_temp.check((select count(*) from public.items where project_id = '5e000000-0000-0000-0000-000000000001') = 6, 'field: lost direct item access on an assigned project');
select pg_temp.blocked($q$select public.view_share_save('5e000000-0000-0000-0000-000000000001', 'items', null, 'x', 'clients', null, '{}', '[]', '{}')$q$, 'field: publishes');
reset role;

-- ===== office publishes =====
set role authenticated; select pg_temp.login('54000000-0000-0000-0000-0000000000e2');
select pg_temp.blocked($q$select public.view_share_save('5e000000-0000-0000-0000-000000000001', 'items', null, 'x', 'clients', null, '{assigned}', '[]', '{}')$q$, 'office: shares the crew field');
select pg_temp.blocked($q$select public.view_share_save('5e000000-0000-0000-0000-000000000001', 'items', null, 'x', 'clients', null, '{sharing}', '[]', '{}')$q$, 'office: shares the visibility field');
select pg_temp.blocked($q$select public.view_share_save('5e000000-0000-0000-0000-000000000001', 'items', null, 'x', 'clients', null, '{}', '[{"key":"assigned","op":"is","value":"x"}]', '{}')$q$, 'office: filter on crew');
select pg_temp.blocked($q$select public.view_share_save('5e000000-0000-0000-0000-000000000001', 'items', null, 'x', 'clients', null, '{}', '[{"key":"status","op":"drop table","value":"x"}]', '{}')$q$, 'office: unknown filter op');
select pg_temp.blocked($q$select public.view_share_save('5e000000-0000-0000-0000-000000000001', 'items', null, 'x', 'clients', null, '{}', '{"key":"status"}', '{}')$q$, 'office: filters not a list');
select pg_temp.blocked($q$select public.view_share_save('5e000000-0000-0000-0000-000000000001', 'items', null, 'x', 'everyone', null, '{}', '[]', '{}')$q$, 'office: unknown audience');
select pg_temp.blocked($q$select public.view_share_save('5e000000-0000-0000-0000-000000000001', 'items', null, 'x', 'people', '{54000000-0000-0000-0000-0000000000e9}', '{}', '[]', '{}')$q$, 'office: shares with someone not on the project');
select pg_temp.blocked($q$select public.view_share_save('5e000000-0000-0000-0000-000000000001', 'items', null, 'x', 'people', '{}', '{}', '[]', '{}')$q$, 'office: people view with nobody');
select pg_temp.blocked($q$select public.view_share_save('5e000000-0000-0000-0000-000000000001', 'items', null, repeat('n', 41), 'clients', null, '{}', '[]', '{}')$q$, 'office: 41-char name');
select pg_temp.blocked($q$select public.view_share_save('5e000000-0000-0000-0000-000000000001', 'items', null, 'x', 'clients', null, '{}', '[]', jsonb_build_object('pad', repeat('x', 5000)))$q$, 'office: oversized settings');
select pg_temp.blocked($q$select public.view_share_save('5e000000-0000-0000-0000-000000000001', 'reports', null, 'x', 'clients', null, '{}', '[]', '{}')$q$, 'office: unknown page');
select pg_temp.allowed($q$insert into ids select 'kitchen', public.view_share_save('5e000000-0000-0000-0000-000000000001', 'items', null, ' Kitchen only ', 'clients', null, '{status,location}', '[{"key":"location","op":"is","value":"kitchen"}]', '{"sort":{"key":"due","dir":"asc"}}')$q$, 'office: publish a clients view');
select pg_temp.allowed($q$insert into ids select 'subs', public.view_share_save('5e000000-0000-0000-0000-000000000001', 'items', null, 'For subs', 'subs', null, '{status,description}', '[]', '{}')$q$, 'office: publish a subs view');
select pg_temp.allowed($q$insert into ids select 'arch', public.view_share_save('5e000000-0000-0000-0000-000000000001', 'items', null, 'Architect', 'people', '{54000000-0000-0000-0000-0000000000e8}', '{priority}', '[]', '{}')$q$, 'office: publish to one person');
select pg_temp.allowed($q$select public.view_share_save('5e000000-0000-0000-0000-000000000001', 'items', null, 'v'||g, 'clients', null, '{}', '[]', '{}') from generate_series(1, 17) g$q$, 'office: fill to 20 views');
select pg_temp.blocked($q$select public.view_share_save('5e000000-0000-0000-0000-000000000001', 'items', null, 'one too many', 'clients', null, '{}', '[]', '{}')$q$, 'office: 21st view on a page');
reset role;
delete from public.view_shares where name ~ '^v[0-9]+$';
select pg_temp.check((select name from public.view_shares where id = (select v from ids where k='kitchen')) = 'Kitchen only', 'name not trimmed');

-- ===== guests with published views =====
set role authenticated; select pg_temp.login('54000000-0000-0000-0000-0000000000e5');   -- client
select pg_temp.check((select count(*) from public.guest_views('5e000000-0000-0000-0000-000000000001')) = 1, 'client: should see exactly the one clients view (not subs or architect views)');
select pg_temp.check(pg_temp.titles(public.guest_items('5e000000-0000-0000-0000-000000000001', 'items')) = 'Kitchen tile', 'client: published filter did not narrow rows');
select pg_temp.check(not ((public.guest_items('5e000000-0000-0000-0000-000000000001', 'items')->'items'->0) ? 'description'), 'client: default fields leaked past the published view (description)');
select pg_temp.check(pg_temp.safe_keys(public.guest_items('5e000000-0000-0000-0000-000000000001', 'items')), 'client: forbidden field through a view');
select pg_temp.blocked($q$select public.guest_items('5e000000-0000-0000-0000-000000000001', 'items', (select v from ids where k='subs'))$q$, 'client: uses the subs view');
select pg_temp.blocked($q$select public.guest_items('5e000000-0000-0000-0000-000000000001', 'items', (select v from ids where k='arch'))$q$, 'client: uses a view for someone else');
select pg_temp.check((select open from public.guest_item_counts() where project_id = '5e000000-0000-0000-0000-000000000001') = 1, 'client: counts should follow the published view');
reset role;
set role authenticated; select pg_temp.login('54000000-0000-0000-0000-0000000000e8');   -- architect: clients view + own view
select pg_temp.check((select count(*) from public.guest_views('5e000000-0000-0000-0000-000000000001')) = 2, 'architect: should see the clients view and the one for them');
select pg_temp.check(pg_temp.titles(public.guest_items('5e000000-0000-0000-0000-000000000001', 'items', (select v from ids where k='arch'))) = 'Bath fan,Kitchen tile', 'architect: own view rows');
select pg_temp.check((public.guest_items('5e000000-0000-0000-0000-000000000001', 'items', (select v from ids where k='arch'))->'items'->0) ? 'priority'
                  or (public.guest_items('5e000000-0000-0000-0000-000000000001', 'items', (select v from ids where k='arch'))->'items'->1) ? 'priority', 'architect: shared field missing');
reset role;
set role authenticated; select pg_temp.login('54000000-0000-0000-0000-0000000000e6');   -- sub Sparks
select pg_temp.check(pg_temp.titles(public.guest_items('5e000000-0000-0000-0000-000000000001', 'items')) = 'Bath fan,Rough-in', 'sub: subs view rows wrong');
select pg_temp.check((public.guest_items('5e000000-0000-0000-0000-000000000001', 'items')->'items'->0) ? 'description', 'sub: published description missing');
select pg_temp.check(not exists (select 1 from jsonb_array_elements(public.guest_items('5e000000-0000-0000-0000-000000000001', 'items')->'items') x where x->>'title' in ('Internal margin note', 'Water line')), 'sub: a view showed an Internal or other-sub item');
select pg_temp.blocked($q$select public.guest_items('5e000000-0000-0000-0000-000000000001', 'items', (select v from ids where k='kitchen'))$q$, 'sub: uses the clients view');
reset role;

-- ===== staff: preview, read, change, delete =====
set role authenticated; select pg_temp.login('54000000-0000-0000-0000-0000000000e1');   -- owner
select pg_temp.check(pg_temp.titles(public.view_share_preview('5e000000-0000-0000-0000-000000000001', 'items', (select v from ids where k='kitchen'), null)) = 'Kitchen tile', 'owner: preview differs from what the client gets');
select pg_temp.check(pg_temp.titles(public.view_share_preview('5e000000-0000-0000-0000-000000000001', 'items', (select v from ids where k='subs'), '54000000-0000-0000-0000-0000000000e7')) = 'Water line', 'owner: preview as Pipe Co wrong');
select pg_temp.blocked($q$select public.view_share_preview('5e000000-0000-0000-0000-000000000001', 'items', null, '54000000-0000-0000-0000-0000000000e9')$q$, 'owner: preview as someone not on the project');
select pg_temp.allowed($q$select public.view_share_save('5e000000-0000-0000-0000-000000000001', 'items', (select v from ids where k='kitchen'), 'Kitchen only', 'clients', null, '{status,location,description}', '[]', '{}')$q$, 'owner: change a view');
reset role;
set role authenticated; select pg_temp.login('54000000-0000-0000-0000-0000000000e3');   -- field assigned
select pg_temp.check((select count(*) from public.view_shares) = 3, 'field on the project: should read the shared views');
select pg_temp.blocked($q$select public.view_share_delete((select v from ids where k='kitchen'))$q$, 'field: deletes a view');
select pg_temp.blocked($q$select public.view_share_preview('5e000000-0000-0000-0000-000000000001', 'items', null, null)$q$, 'field: preview (managers only)');
reset role;
set role authenticated; select pg_temp.login('54000000-0000-0000-0000-0000000000e4');   -- field NOT assigned
select pg_temp.check((select count(*) from public.view_shares) = 0, 'unassigned field: reads shared views');
reset role;
set role authenticated; select pg_temp.login('54000000-0000-0000-0000-0000000000ea');   -- other company
select pg_temp.check((select count(*) from public.view_shares) = 0, 'other company: reads shared views');
select pg_temp.blocked($q$select public.view_share_delete((select v from ids where k='kitchen'))$q$, 'other company: deletes a view');
reset role;
set role authenticated; select pg_temp.login('54000000-0000-0000-0000-0000000000e5');   -- the change applies at once
select pg_temp.check(pg_temp.titles(public.guest_items('5e000000-0000-0000-0000-000000000001', 'items')) = 'Bath fan,Kitchen tile', 'client: changed view not applied');
reset role;
set role authenticated; select pg_temp.login('54000000-0000-0000-0000-0000000000e2');
select pg_temp.allowed($q$select public.view_share_delete((select v from ids where k='kitchen'))$q$, 'office: unpublish');
reset role;
set role authenticated; select pg_temp.login('54000000-0000-0000-0000-0000000000e5');
select pg_temp.check((public.guest_items('5e000000-0000-0000-0000-000000000001', 'items')->>'share') is null, 'client: still on a deleted view');
reset role;
-- a guest removed from the project loses access straight away
delete from public.project_guests where user_id = '54000000-0000-0000-0000-0000000000e6';
set role authenticated; select pg_temp.login('54000000-0000-0000-0000-0000000000e6');
select pg_temp.blocked($q$select public.guest_items('5e000000-0000-0000-0000-000000000001', 'items')$q$, 'removed sub: still reads items');
reset role;

\o
select case when count(*) = 0 then 'ALL VIEW SHARE TESTS PASSED' else 'FAILED: ' || string_agg(why, '; ') end from pg_temp.failures;
do $$ begin if exists (select 1 from pg_temp.failures) then raise exception 'view share tests failed'; end if; end $$;
