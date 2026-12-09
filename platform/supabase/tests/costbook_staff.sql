-- The cost book for all staff (0036, owner decision 2026-12-09, DATA-MAP §8v). Attack cases first: field staff WITHOUT
-- the money switch can read the cost book (items, price history, unit aliases, the rates view) but still not estimates,
-- lines, notes or the estimator settings, and still can't change a price, accept one or add an item. A sub guest, a
-- client guest, a Portals user, another company's staff and signed-out people read nothing. Run by scripts/test-db.sh.
\set ON_ERROR_STOP 1
set client_min_messages = warning;
create temp table failures (why text);
grant insert on failures to anon, authenticated, service_role;
create function pg_temp.login(u uuid) returns void language sql as $$
  select set_config('request.jwt.claims', case when u is null then '' else json_build_object('sub', u, 'role', 'authenticated')::text end, false);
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
create function pg_temp.check(ok boolean, why text) returns void language plpgsql as $$
begin if not coalesce(ok, false) then insert into pg_temp.failures values (why); end if; end $$;
create function pg_temp.vis(t text, cid uuid) returns bigint language plpgsql as $$
declare r bigint;
begin execute format('select count(*) from public.%I where company_id = %L', t, cid) into r; return r;
exception when others then return -1; end $$;
grant execute on all functions in schema pg_temp to anon, authenticated, service_role;
create temp table tabs (t text primary key, grp text);   -- grp: book (all staff) | money (money switch only)
grant select on tabs to anon, authenticated, service_role;
insert into tabs values ('cost_items','book'), ('cost_observations','book'), ('cost_unit_aliases','book'), ('cost_item_rates','book'),
  ('estimator_settings','money'), ('takeoffs','money'), ('takeoff_lines','money'), ('takeoff_notes','money');
\o /dev/null

-- company C: owner c1, field c4 (no switch), sub guest c7, client guest c8; company D: owner d1, field d4 (no switch)
insert into auth.users (id, email) values
 ('f6a00000-0000-0000-0000-0000000000c1','c1@cbs.test'), ('f6a00000-0000-0000-0000-0000000000c4','c4@cbs.test'),
 ('f6a00000-0000-0000-0000-0000000000c7','c7@cbs.test'), ('f6a00000-0000-0000-0000-0000000000c8','c8@cbs.test'),
 ('f6b00000-0000-0000-0000-0000000000d1','d1@cbs.test'), ('f6b00000-0000-0000-0000-0000000000d4','d4@cbs.test');
insert into public.companies (id, name) values ('f6c00000-0000-0000-0000-00000000000c','CC'), ('f6c00000-0000-0000-0000-00000000000d','CD');
insert into public.company_members (company_id, user_id, role, money) values
 ('f6c00000-0000-0000-0000-00000000000c','f6a00000-0000-0000-0000-0000000000c1','owner', false),
 ('f6c00000-0000-0000-0000-00000000000c','f6a00000-0000-0000-0000-0000000000c4','field', false),
 ('f6c00000-0000-0000-0000-00000000000d','f6b00000-0000-0000-0000-0000000000d1','owner', false),
 ('f6c00000-0000-0000-0000-00000000000d','f6b00000-0000-0000-0000-0000000000d4','field', false);
insert into public.projects (id, company_id, name) values ('f6d00000-0000-0000-0000-00000000000c', 'f6c00000-0000-0000-0000-00000000000c', 'C job');
insert into public.project_guests (project_id, user_id, company_id, role, org_name) values
 ('f6d00000-0000-0000-0000-00000000000c','f6a00000-0000-0000-0000-0000000000c7','f6c00000-0000-0000-0000-00000000000c','sub','Sparky LLC'),
 ('f6d00000-0000-0000-0000-00000000000c','f6a00000-0000-0000-0000-0000000000c8','f6c00000-0000-0000-0000-00000000000c','client', null);

-- the worker fills both companies' cost books and an estimate
create function pg_temp.seed(cid uuid, tag text) returns void language plpgsql as $$
declare it uuid; tk uuid;
begin
  insert into public.estimator_settings (company_id, labor_rates) values (cid, '[{"r":"Framer","md":40}]');
  insert into public.cost_items (company_id, div, category, name, name_key, unit) values (cid, '06', 'Lumber', '2x6 ' || tag, '2x6 ' || tag, 'EA') returning id into it;
  insert into public.cost_observations (company_id, item_id, source_kind, source_ref, line_hash, vendor, vendor_key, observed_on, description, qty, unit, unit_cost, confidence, status, decided_at)
  values (cid, it, 'invoice', 'costbook:1', repeat(tag, 64), 'Yard', 'yard', current_date - 30, '2x6', 10, 'EA', 9.5, 'high', 'accepted', now()),
         (cid, it, 'invoice', 'costbook:2', repeat('7', 63) || tag, 'Yard', 'yard', current_date - 3, '2x6', 10, 'EA', 9.9, 'medium', 'pending', null);
  insert into public.cost_unit_aliases (company_id, raw_key, unit, factor) values (cid, 'bx/50', 'BOX', 1);
  insert into public.takeoffs (company_id, project_ref, name) values (cid, 'p1', 'Bid') returning id into tk;
  insert into public.takeoff_lines (company_id, takeoff_id, line_id, csi, description, qty, unit, rate_cents) values (cid, tk, 'P05-001', '06 11 00', 'Framing', 1, 'LS', 100);
  insert into public.takeoff_notes (company_id, takeoff_id, kind, body) values (cid, tk, 'rfi', 'Which beam?');
end $$;
set role service_role;
select pg_temp.seed('f6c00000-0000-0000-0000-00000000000c', 'c');
select pg_temp.seed('f6c00000-0000-0000-0000-00000000000d', 'd');
reset role;

-- ===== attacks =====
-- field WITHOUT the money switch: the book yes, estimates and settings no, other companies no
select pg_temp.login('f6a00000-0000-0000-0000-0000000000c4') \g /dev/null
set role authenticated;
select pg_temp.check(pg_temp.vis(t, 'f6c00000-0000-0000-0000-00000000000c') > 0, 'field without money cannot read the cost book: ' || t) from tabs where grp = 'book';
select pg_temp.check(pg_temp.vis(t, 'f6c00000-0000-0000-0000-00000000000c') <= 0, 'field without money reads ' || t) from tabs where grp = 'money';
select pg_temp.check(pg_temp.vis(t, 'f6c00000-0000-0000-0000-00000000000d') <= 0, 'field reads the other company''s ' || t) from tabs;
select pg_temp.check((select count(*) = 2 from public.cost_observations where company_id = 'f6c00000-0000-0000-0000-00000000000c'), 'field sees accepted + pending prices of its own company');
select pg_temp.check((select n = 1 and median = 9.5 from public.cost_item_rates where company_id = 'f6c00000-0000-0000-0000-00000000000c'), 'field: rates view wrong or empty');
-- …and still can't change anything
select pg_temp.denied($q$update public.cost_observations set unit_cost = 1 where company_id = 'f6c00000-0000-0000-0000-00000000000c'$q$, 'field edits a price');
select pg_temp.denied($q$delete from public.cost_observations where company_id = 'f6c00000-0000-0000-0000-00000000000c'$q$, 'field deletes price history');
select pg_temp.denied($q$update public.cost_items set name = 'x' where company_id = 'f6c00000-0000-0000-0000-00000000000c'$q$, 'field renames an item');
select pg_temp.blocked($q$insert into public.cost_items (company_id, name, name_key, unit) values ('f6c00000-0000-0000-0000-00000000000c', 'x', 'x', 'EA')$q$, 'field inserts an item');
select pg_temp.blocked($q$insert into public.cost_unit_aliases (company_id, raw_key, unit) values ('f6c00000-0000-0000-0000-00000000000c', 'zz', 'EA')$q$, 'field inserts a unit alias');
select pg_temp.blocked($q$select public.cost_observation_decide((select id from public.cost_observations where company_id = 'f6c00000-0000-0000-0000-00000000000c' and status = 'pending'), true, null, null, null)$q$, 'field accepts a price');
select pg_temp.blocked($q$select public.cost_price_add('f6c00000-0000-0000-0000-00000000000c', (select id from public.cost_items where company_id = 'f6c00000-0000-0000-0000-00000000000c'), current_date, 'Me', 1, 1, null, false)$q$, 'field types a price');
select pg_temp.blocked($q$select public.cost_item_save('f6c00000-0000-0000-0000-00000000000c', null, 'x', 'EA', '01', null, null, null, false)$q$, 'field adds an item');
select pg_temp.blocked($q$select public.cost_unit_alias_save('f6c00000-0000-0000-0000-00000000000c', 'lin ft', 'LF', 1)$q$, 'field adds a unit alias');
select pg_temp.blocked($q$select public.estimator_settings_save('f6c00000-0000-0000-0000-00000000000c', '{"fee_pct":1}')$q$, 'field changes the fee');
select pg_temp.blocked($q$insert into public.takeoffs (company_id, project_ref, name) values ('f6c00000-0000-0000-0000-00000000000c', 'p1', 'x')$q$, 'field starts an estimate');
reset role;
-- sub guest, client guest: nothing
select pg_temp.login('f6a00000-0000-0000-0000-0000000000c7') \g /dev/null
set role authenticated;
select pg_temp.check(pg_temp.vis(t, 'f6c00000-0000-0000-0000-00000000000c') <= 0, 'sub guest reads ' || t) from tabs;
reset role;
select pg_temp.login('f6a00000-0000-0000-0000-0000000000c8') \g /dev/null
set role authenticated;
select pg_temp.check(pg_temp.vis(t, 'f6c00000-0000-0000-0000-00000000000c') <= 0, 'client guest reads ' || t) from tabs;
reset role;
-- another company's owner and field staff: nothing of C
select pg_temp.login('f6b00000-0000-0000-0000-0000000000d1') \g /dev/null
set role authenticated;
select pg_temp.check(pg_temp.vis(t, 'f6c00000-0000-0000-0000-00000000000c') <= 0, 'other company owner reads ' || t) from tabs;
reset role;
select pg_temp.login('f6b00000-0000-0000-0000-0000000000d4') \g /dev/null
set role authenticated;
select pg_temp.check(pg_temp.vis(t, 'f6c00000-0000-0000-0000-00000000000c') <= 0, 'other company field reads ' || t) from tabs;
select pg_temp.check(pg_temp.vis('cost_items', 'f6c00000-0000-0000-0000-00000000000d') = 1, 'other company field cannot read its own cost book');
reset role;
-- a signed-in person with no company, and signed out
select pg_temp.login('f6c00000-0000-0000-0000-0000000000ff') \g /dev/null
set role authenticated;
select pg_temp.check(pg_temp.vis(t, 'f6c00000-0000-0000-0000-00000000000c') <= 0, 'stranger reads ' || t) from tabs;
reset role;
select pg_temp.login(null) \g /dev/null
set role anon;
select pg_temp.check(pg_temp.vis(t, 'f6c00000-0000-0000-0000-00000000000c') <= 0, 'anon reads ' || t) from tabs;
reset role;
-- the owner still reads everything
select pg_temp.login('f6a00000-0000-0000-0000-0000000000c1') \g /dev/null
set role authenticated;
select pg_temp.check(pg_temp.vis(t, 'f6c00000-0000-0000-0000-00000000000c') > 0, 'owner cannot read ' || t) from tabs;
reset role;
-- the money-only policies are untouched; no cost table is writable by people directly
select pg_temp.check((select count(*) = 0 from pg_policies where schemaname = 'public' and tablename in ('cost_items', 'cost_observations', 'cost_unit_aliases') and cmd <> 'SELECT'),
  'a write policy appeared on a cost book table');
select pg_temp.check((select count(*) = 0 from information_schema.role_table_grants where table_schema = 'public' and table_name in ('cost_items', 'cost_observations', 'cost_unit_aliases')
  and grantee in ('anon', 'authenticated') and privilege_type <> 'SELECT'), 'people got a write grant on a cost book table');
select pg_temp.check((select count(*) = 0 from information_schema.role_table_grants where table_schema = 'public' and table_name in ('cost_items', 'cost_observations', 'cost_unit_aliases', 'cost_item_rates')
  and grantee = 'anon'), 'anon got a grant on the cost book');

-- ---------------------------------------------------------------- report
select set_config('request.jwt.claims', '', false);
\o
\pset tuples_only on
select '  HOLE: ' || why from pg_temp.failures;
select case when count(*) = 0 then 'costbook_staff: all attack checks passed' else 'costbook_staff: ' || count(*) || ' HOLE(S)' end from pg_temp.failures;
do $$ begin if exists (select 1 from pg_temp.failures) then raise exception 'costbook_staff attack tests failed'; end if; end $$;
