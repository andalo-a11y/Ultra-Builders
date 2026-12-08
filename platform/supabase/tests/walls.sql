-- Company-wall tests. Run with scripts/test-db.sh. Any failed assert stops the run.
\set ON_ERROR_STOP 1
set client_min_messages = warning;

-- ---------- seed (as the database owner) ----------
insert into auth.users (id, email) values
  ('a0000000-0000-0000-0000-000000000001', 'owner@ultra.test'),
  ('a0000000-0000-0000-0000-000000000002', 'office@ultra.test'),
  ('a0000000-0000-0000-0000-000000000003', 'field@ultra.test'),
  ('a0000000-0000-0000-0000-000000000004', 'client@home.test'),
  ('a0000000-0000-0000-0000-000000000005', 'sub@aplin.test'),
  ('a0000000-0000-0000-0000-000000000006', 'sub@othertile.test'),
  ('a0000000-0000-0000-0000-000000000007', 'newhire@ultra.test'),
  ('b0000000-0000-0000-0000-000000000001', 'owner@rival.test');

create function pg_temp.login(u uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, false);
$$;

-- Company A (Ultra) created by its owner through the API function
select pg_temp.login('a0000000-0000-0000-0000-000000000001') \g /dev/null
set role authenticated;
select public.create_company('Ultra Builders') as company_a \gset
reset role;
select pg_temp.login('b0000000-0000-0000-0000-000000000001') \g /dev/null
set role authenticated;
select public.create_company('Rival Construction') as company_b \gset
reset role;
select set_config('request.jwt.claims', '', false) \g /dev/null

insert into public.company_members (company_id, user_id, role) values
  (:'company_a', 'a0000000-0000-0000-0000-000000000002', 'office'),
  (:'company_a', 'a0000000-0000-0000-0000-000000000003', 'field');

insert into public.projects (id, company_id, name) values
  ('a1000000-0000-0000-0000-000000000001', :'company_a', '225 N Willow'),
  ('a2000000-0000-0000-0000-000000000002', :'company_a', 'Peaks 617'),
  ('b1000000-0000-0000-0000-000000000001', :'company_b', 'Rival Job');

insert into public.project_assignments (project_id, user_id, company_id) values
  ('a1000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000003', :'company_a');
insert into public.project_guests (project_id, user_id, company_id, role, org_name) values
  ('a1000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000004', :'company_a', 'client', null),
  ('a1000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000005', :'company_a', 'sub', 'Aplin Masonry'),
  ('a1000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000006', :'company_a', 'sub', 'Other Tile');

insert into public.items (id, project_id, company_id, title, visibility, assigned_org) values
  ('11000000-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000001', :'company_a', 'Internal note item', 'internal', null),
  ('11000000-0000-0000-0000-000000000002', 'a1000000-0000-0000-0000-000000000001', :'company_a', 'Client item', 'client', null),
  ('11000000-0000-0000-0000-000000000003', 'a1000000-0000-0000-0000-000000000001', :'company_a', 'Aplin item', 'subs', 'Aplin Masonry'),
  ('11000000-0000-0000-0000-000000000004', 'a1000000-0000-0000-0000-000000000001', :'company_a', 'Other Tile item', 'subs', 'Other Tile'),
  ('11000000-0000-0000-0000-000000000005', 'a1000000-0000-0000-0000-000000000001', :'company_a', 'Everyone item', 'everyone', null),
  ('12000000-0000-0000-0000-000000000001', 'a2000000-0000-0000-0000-000000000002', :'company_a', 'Peaks item', 'internal', null),
  ('b1100000-0000-0000-0000-000000000001', 'b1000000-0000-0000-0000-000000000001', :'company_b', 'Rival item', 'everyone', null);
insert into public.item_costs (item_id, amount) values ('11000000-0000-0000-0000-000000000002', 6850.00);
insert into public.comments (item_id, author_id, body, shared) values
  ('11000000-0000-0000-0000-000000000002', 'a0000000-0000-0000-0000-000000000001', 'Staff-only: margin is thin', false),
  ('11000000-0000-0000-0000-000000000002', 'a0000000-0000-0000-0000-000000000001', 'We will start Monday', true);

-- helper: expect a statement to fail
create function pg_temp.expect_error(sql text, why text) returns void language plpgsql as $$
begin
  begin
    execute sql;
  exception when others then
    return;
  end;
  raise exception 'WALL BROKEN: % (statement succeeded: %)', why, sql;
end $$;
create function pg_temp.rows_changed(sql text) returns bigint language plpgsql as $$
declare n bigint;
begin execute sql; get diagnostics n = row_count; return n; end $$;
grant execute on all functions in schema pg_temp to authenticated, anon;

-- ---------- structural checks ----------
do $$ begin
  assert (select count(*) from pg_tables where schemaname = 'public' and not rowsecurity) = 0,
    'every public table must have row-level security enabled';
  assert (select count(*) from pg_tables t where schemaname = 'public'
          and not exists (select 1 from pg_policies p where p.schemaname = 'public' and p.tablename = t.tablename)) = 0,
    'every public table must have at least one policy';
end $$;

-- ---------- Company B owner tries to reach Company A ----------
select pg_temp.login('b0000000-0000-0000-0000-000000000001') \g /dev/null
set role authenticated;
do $$ begin
  assert (select count(*) from public.companies) = 1, 'B sees only its own company';
  assert (select count(*) from public.projects) = 1, 'B sees only its own project';
  assert (select count(*) from public.items) = 1, 'B sees only its own item';
  assert (select count(*) from public.item_costs) = 0, 'B sees no A costs';
  assert (select count(*) from public.comments) = 0, 'B sees no A comments';
  assert (select count(*) from public.company_members) = 1, 'B sees only its own staff';
  assert (select count(*) from public.project_guests) = 0, 'B sees no A guests';
  assert (select count(*) from public.activity_log where company_id <> (select id from public.companies)) = 0, 'B sees no A activity';
  assert (select count(*) from public.profiles where email like '%ultra.test') = 0, 'B sees no A people';
end $$;
select pg_temp.expect_error($q$insert into public.items (project_id, title) values ('a1000000-0000-0000-0000-000000000001', 'sneak')$q$, 'B adds item to A project') \g /dev/null
do $$ begin
  assert pg_temp.rows_changed($q$update public.items set title = 'hacked' where id = '11000000-0000-0000-0000-000000000001'$q$) = 0, 'B edits A item';
  assert pg_temp.rows_changed($q$delete from public.items where id = '11000000-0000-0000-0000-000000000005'$q$) = 0, 'B deletes A item';
  assert pg_temp.rows_changed($q$update public.projects set name = 'hacked' where id = 'a1000000-0000-0000-0000-000000000001'$q$) = 0, 'B edits A project';
end $$;
select pg_temp.expect_error($q$select public.create_invitation('$q$ || :'company_a' || $q$', 'spy@rival.test', 'admin')$q$, 'B invites itself into A') \g /dev/null
select pg_temp.expect_error($q$select public.export_company('$q$ || :'company_a' || $q$')$q$, 'B exports A') \g /dev/null
select pg_temp.expect_error($q$insert into public.company_members (company_id, user_id, role) values ('$q$ || :'company_a' || $q$', 'b0000000-0000-0000-0000-000000000001', 'admin')$q$, 'B adds itself to A staff') \g /dev/null
select pg_temp.expect_error($q$insert into public.project_guests (project_id, user_id, role) values ('a1000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-000000000001', 'client')$q$, 'B adds itself as A guest') \g /dev/null
-- B files a record under its own project but claims A's company_id: refused outright
-- (company_id is not a writable column since 0002; the trigger also overwrites it as a second guard)
select pg_temp.expect_error($q$insert into public.items (project_id, company_id, title) values ('b1000000-0000-0000-0000-000000000001', '$q$ || :'company_a' || $q$', 'spoofed company')$q$, 'B claims A company_id') \g /dev/null
select pg_temp.expect_error($q$insert into public.comments (item_id, body, shared) values ('11000000-0000-0000-0000-000000000005', 'hi', true)$q$, 'B comments on A item') \g /dev/null
select pg_temp.expect_error($q$insert into public.activity_log (company_id, entity, action) values ('$q$ || :'company_a' || $q$', 'x', 'fake')$q$, 'anyone writes the audit log') \g /dev/null
reset role;

-- ---------- Company A owner ----------
select pg_temp.login('a0000000-0000-0000-0000-000000000001') \g /dev/null
set role authenticated;
do $$ begin
  assert (select count(*) from public.projects) = 2, 'A owner sees both A projects';
  assert (select count(*) from public.items) = 6, 'A owner sees all 6 A items';
  assert (select count(*) from public.item_costs) = 1, 'A owner sees costs';
  assert (select count(*) from public.comments) = 2, 'A owner sees staff and shared comments';
  assert (select count(*) from public.activity_log) > 0, 'A owner sees activity';
end $$;
select pg_temp.expect_error($q$update public.activity_log set action = 'x'$q$, 'audit log edited') \g /dev/null
select pg_temp.expect_error($q$delete from public.activity_log$q$, 'audit log deleted') \g /dev/null
select pg_temp.expect_error($q$update public.company_members set role = 'admin' where user_id = 'a0000000-0000-0000-0000-000000000001'$q$, 'sole owner demotes self') \g /dev/null
select public.export_company(:'company_a') is not null as export_ok \gset
select public.create_invitation(:'company_a', 'NewHire@Ultra.test', 'field') as staff_token \gset
select public.create_invitation(:'company_a', 'sub@aplin.test', null, 'a2000000-0000-0000-0000-000000000002', 'sub', 'Aplin Masonry') as guest_token \gset
select pg_temp.expect_error($q$select public.create_invitation('$q$ || :'company_a' || $q$', 'x@y.test', 'owner')$q$, 'invite someone as owner') \g /dev/null
select pg_temp.expect_error($q$select public.create_invitation('$q$ || :'company_a' || $q$', 'x@y.test', null, 'a1000000-0000-0000-0000-000000000001', 'sub', '')$q$, 'sub invite without company name') \g /dev/null
reset role;

-- ---------- Office staff ----------
select pg_temp.login('a0000000-0000-0000-0000-000000000002') \g /dev/null
set role authenticated;
do $$ begin
  assert (select count(*) from public.items) = 6, 'office sees all A items';
  assert (select count(*) from public.item_costs) = 1, 'office sees costs';
end $$;
select pg_temp.expect_error($q$select public.create_invitation('$q$ || :'company_a' || $q$', 'x@y.test', 'admin')$q$, 'office invites staff') \g /dev/null
select pg_temp.expect_error($q$select public.export_company('$q$ || :'company_a' || $q$')$q$, 'office exports') \g /dev/null
update public.items set visibility = 'client' where id = '11000000-0000-0000-0000-000000000005';
update public.items set visibility = 'everyone' where id = '11000000-0000-0000-0000-000000000005';
reset role;

-- ---------- Field staff (assigned to 225 N Willow only) ----------
select pg_temp.login('a0000000-0000-0000-0000-000000000003') \g /dev/null
set role authenticated;
do $$ begin
  assert (select count(*) from public.projects) = 1, 'field sees only assigned project';
  assert (select count(*) from public.items) = 5, 'field sees only assigned project items';
  assert (select count(*) from public.item_costs) = 0, 'field never sees money';
  assert (select count(*) from public.activity_log) = 0, 'field does not read the audit log';
  assert pg_temp.rows_changed($q$update public.items set status = 'doing' where id = '11000000-0000-0000-0000-000000000001'$q$) = 1, 'field updates status on assigned job';
  assert pg_temp.rows_changed($q$update public.items set status = 'doing' where id = '12000000-0000-0000-0000-000000000001'$q$) = 0, 'field cannot touch unassigned job';
end $$;
insert into public.items (project_id, title) values ('a1000000-0000-0000-0000-000000000001', 'Field-created punch item');
select pg_temp.expect_error($q$insert into public.items (project_id, title) values ('a2000000-0000-0000-0000-000000000002', 'x')$q$, 'field adds item to unassigned job') \g /dev/null
select pg_temp.expect_error($q$insert into public.items (project_id, title, visibility) values ('a1000000-0000-0000-0000-000000000001', 'x', 'client')$q$, 'field shares item with client') \g /dev/null
select pg_temp.expect_error($q$update public.items set visibility = 'client' where id = '11000000-0000-0000-0000-000000000001'$q$, 'field changes visibility') \g /dev/null
select pg_temp.expect_error($q$select public.export_company('$q$ || :'company_a' || $q$')$q$, 'field exports') \g /dev/null
reset role;

-- ---------- Client on 225 N Willow ----------
create temp table wall_hidden as select id from public.items where visibility in ('internal', 'subs');
grant select on pg_temp.wall_hidden to authenticated;
select pg_temp.login('a0000000-0000-0000-0000-000000000004') \g /dev/null
set role authenticated;
do $$ begin
  assert (select count(*) from public.projects) = 1, 'client sees only their project';
  assert (select count(*) from public.items) = 0, 'client reads the items table directly (0014: only through guest_items)';
  assert (select jsonb_array_length(public.guest_items('a1000000-0000-0000-0000-000000000001', 'items')->'items')) = 2, 'client sees only client/everyone items';
  assert not exists (select 1 from jsonb_array_elements(public.guest_items('a1000000-0000-0000-0000-000000000001', 'items')->'items') x
                     where x->>'id' in (select id::text from pg_temp.wall_hidden)), 'client never sees internal or sub items';
  assert (select count(*) from public.item_costs) = 0, 'client never sees money';
  assert (select count(*) from public.comments) = 1, 'client sees only the shared comment';
  assert (select count(*) from public.company_members) = 0, 'client does not see staff list';
  assert pg_temp.rows_changed($q$update public.items set status = 'done' where id = '11000000-0000-0000-0000-000000000002'$q$) = 0, 'client cannot edit items';
end $$;
insert into public.comments (item_id, body, shared) values ('11000000-0000-0000-0000-000000000002', 'Looks good, thanks', true);
select pg_temp.expect_error($q$insert into public.comments (item_id, body, shared) values ('11000000-0000-0000-0000-000000000002', 'x', false)$q$, 'client posts a staff-only note') \g /dev/null
select pg_temp.expect_error($q$insert into public.comments (item_id, body, shared) values ('11000000-0000-0000-0000-000000000001', 'x', true)$q$, 'client comments on internal item') \g /dev/null
select pg_temp.expect_error($q$insert into public.items (project_id, title) values ('a1000000-0000-0000-0000-000000000001', 'x')$q$, 'client creates items') \g /dev/null
reset role;

-- ---------- Subs on 225 N Willow ----------
select pg_temp.login('a0000000-0000-0000-0000-000000000005') \g /dev/null
set role authenticated;
do $$ begin
  assert (select count(*) from public.items) = 0, 'sub reads the items table directly (0014)';
  assert (select jsonb_array_length(public.guest_items('a1000000-0000-0000-0000-000000000001', 'items')->'items')) = 1, 'Aplin sees only its own assigned item';
  assert (select public.guest_items('a1000000-0000-0000-0000-000000000001', 'items')->'items'->0->>'title') = 'Aplin item', 'Aplin sees the Aplin item';
  assert (select count(*) from public.item_costs) = 0, 'sub never sees money';
end $$;
reset role;
select pg_temp.login('a0000000-0000-0000-0000-000000000006') \g /dev/null
set role authenticated;
do $$ begin
  assert (select jsonb_array_length(public.guest_items('a1000000-0000-0000-0000-000000000001', 'items')->'items')) = 1
     and (select public.guest_items('a1000000-0000-0000-0000-000000000001', 'items')->'items'->0->>'title') = 'Other Tile item', 'Other Tile sees only its own item';
end $$;
reset role;

-- ---------- Invitations ----------
select pg_temp.login('a0000000-0000-0000-0000-000000000006') \g /dev/null
set role authenticated;
select pg_temp.expect_error($q$select public.accept_invitation('$q$ || :'staff_token' || $q$')$q$, 'invite used by wrong email') \g /dev/null
reset role;
select pg_temp.login('a0000000-0000-0000-0000-000000000007') \g /dev/null
set role authenticated;
select public.accept_invitation(:'staff_token') \g /dev/null
select public.accept_invitation(:'staff_token') \g /dev/null   -- same person opening their link again: let in (0027)
reset role;
select pg_temp.login('a0000000-0000-0000-0000-000000000006') \g /dev/null
set role authenticated;
select pg_temp.expect_error($q$select public.accept_invitation('$q$ || :'staff_token' || $q$')$q$, 'invite reused by someone else') \g /dev/null
reset role;
select pg_temp.login('a0000000-0000-0000-0000-000000000007') \g /dev/null
set role authenticated;
do $$ begin
  assert (select role from public.company_members where user_id = 'a0000000-0000-0000-0000-000000000007') = 'field', 'new hire joined as field';
  assert (select count(*) from public.projects) = 0, 'unassigned new field hire sees no projects yet';
end $$;
reset role;
select pg_temp.login('a0000000-0000-0000-0000-000000000005') \g /dev/null
set role authenticated;
select public.accept_invitation(:'guest_token') \g /dev/null
do $$ begin
  assert (select count(*) from public.projects) = 2, 'Aplin now a guest on two projects';
end $$;
reset role;

-- ---------- Anonymous visitors ----------
select set_config('request.jwt.claims', '', false);
set role anon;
select pg_temp.expect_error($q$select count(*) from public.items$q$, 'anonymous reads items') \g /dev/null
select pg_temp.expect_error($q$select public.create_company('x')$q$, 'anonymous creates company') \g /dev/null
reset role;

-- ---------- Company deletion cleans up without errors ----------
delete from public.companies where id = :'company_b';
do $$ begin assert (select count(*) from public.items where title = 'Rival item') = 0, 'company delete cascades'; end $$;

\echo 'ALL WALL TESTS PASSED'
