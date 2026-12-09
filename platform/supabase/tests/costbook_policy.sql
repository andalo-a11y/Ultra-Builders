-- 0039: the cost book's read rule written set-wise must show every person EXACTLY the rows 0036's per-row rule
-- (private.is_staff(company_id)) showed. Checked for every person in this test database (all earlier suites' owners,
-- office, field with and without the money switch, subs, clients, Portals users, other companies) plus a stranger and
-- signed-out, on all three tables, with rows of several companies present. Also: the helper answers nothing signed out
-- and anon may not call it. Runs after costbook_staff.sql (its companies C and D have books). Read-only.
\set ON_ERROR_STOP 1
set client_min_messages = warning;
create temp table failures (why text);
grant insert on failures to anon, authenticated;
create temp table seen (u uuid, t text, n bigint);
grant insert, select on seen to anon, authenticated;
\o /dev/null

-- a third company's book, so every person has rows of other companies around them
insert into public.companies (id, name) values ('f6c00000-0000-0000-0000-0000000000e9', 'CE') on conflict do nothing;
insert into public.cost_items (company_id, div, category, name, name_key, unit)
  values ('f6c00000-0000-0000-0000-0000000000e9', '09', 'Paint', 'Primer CE', 'primer ce', 'GAL');
insert into public.cost_unit_aliases (company_id, raw_key, unit) values ('f6c00000-0000-0000-0000-0000000000e9', 'gallon-ce', 'GAL') on conflict do nothing;

do $$
declare u uuid; t text; want bigint; got bigint; people int := 0;
begin
  for u in select id from auth.users union all select 'e0000000-0000-0000-0000-00000000beef'::uuid loop
    people := people + 1;
    perform set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, false);
    foreach t in array array['cost_items', 'cost_observations', 'cost_unit_aliases'] loop
      -- what 0036's rule allowed: as the table owner (no row rules), is_staff for this person
      execute format('select count(*) from public.%I where private.is_staff(company_id)', t) into want;
      execute 'set role authenticated';
      execute format('select count(*) from public.%I', t) into got;
      execute 'reset role';
      if got <> want then insert into pg_temp.failures values (format('%s sees %s rows of %s, 0036 rule: %s', u, got, t, want)); end if;
    end loop;
  end loop;
  if people < 20 then insert into pg_temp.failures values ('too few people to compare: ' || people); end if;
  -- at least one person sees rows and one sees none (the comparison is not vacuous)
  perform set_config('request.jwt.claims', json_build_object('sub', 'f6a00000-0000-0000-0000-0000000000c4', 'role', 'authenticated')::text, false);
  execute 'set role authenticated';
  execute 'select count(*) from public.cost_items' into got;
  execute 'reset role';
  if got = 0 then insert into pg_temp.failures values ('field staff without the switch read no cost items (0036 lets them)'); end if;
  perform set_config('request.jwt.claims', json_build_object('sub', 'f6a00000-0000-0000-0000-0000000000c7', 'role', 'authenticated')::text, false);
  execute 'set role authenticated';
  execute 'select count(*) from public.cost_observations' into got;
  execute 'reset role';
  if got <> 0 then insert into pg_temp.failures values ('a sub guest reads prices: ' || got); end if;
  perform set_config('request.jwt.claims', '', false);
end $$;

-- signed out: no rows, and the helper can't be called
set role anon;
do $$ declare n bigint; begin
  begin select count(*) into n from public.cost_items; if n > 0 then insert into pg_temp.failures values ('anon reads cost items'); end if;
  exception when insufficient_privilege then null; end;
  begin perform private.my_staff_companies(); insert into pg_temp.failures values ('anon may call my_staff_companies');
  exception when insufficient_privilege then null; end;
end $$;
reset role;
-- signed in with no company: the helper answers nothing
select set_config('request.jwt.claims', json_build_object('sub', 'e0000000-0000-0000-0000-00000000beef', 'role', 'authenticated')::text, false);
set role authenticated;
do $$ begin if exists (select 1 from private.my_staff_companies()) then insert into pg_temp.failures values ('a stranger has staff companies'); end if; end $$;
reset role;
select set_config('request.jwt.claims', '', false);
delete from public.cost_unit_aliases where company_id = 'f6c00000-0000-0000-0000-0000000000e9';
delete from public.cost_items where company_id = 'f6c00000-0000-0000-0000-0000000000e9';
delete from public.companies where id = 'f6c00000-0000-0000-0000-0000000000e9';

\o
select case when count(*) = 0 then 'costbook_policy: all checks passed' else 'FAILED: ' || string_agg(why, '; ') end from pg_temp.failures;
do $$ begin if exists (select 1 from pg_temp.failures) then raise exception 'costbook_policy tests failed'; end if; end $$;
