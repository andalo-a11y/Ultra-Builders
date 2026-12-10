-- 0049 tests: a draw named with words ("Retainer", owner 2026-12-10) saves through the one write path, and a client
-- who is shown a sent draw (share link 0022 / Portal 0024) sees its name; numbered draws read exactly as before, and a
-- name with markup or too long still shows only "Draw". Field staff still can't save a draw.
-- Runs after file_link_hardening.sql (company H is live: owner …01, office …02, field …03). Own fixtures (project p46).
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
create function pg_temp.refused(sql text, why text) returns void language plpgsql as $$
begin
  execute sql;
  insert into pg_temp.failures values (why || ' — was allowed');
exception when others then null;
end $$;
create function pg_temp.check(ok boolean, why text) returns void language plpgsql as $$
begin if not coalesce(ok, false) then insert into pg_temp.failures values (why); end if; end $$;
grant execute on all functions in schema pg_temp to anon, authenticated;
\o /dev/null
\set H 'c1000000-0000-0000-0000-000000000000'
\set OFFICE 'c0000000-0000-0000-0000-000000000002'
\set FIELD 'c0000000-0000-0000-0000-000000000003'
\set PROJ 'c2000000-0000-0000-0000-000000000046'
insert into public.projects (id, company_id, name, hub_ref) values (:'PROJ', :'H', 'Draw names job', 'p46');

-- ---------- saving ----------
select pg_temp.login(:'OFFICE'); set role authenticated;
select pg_temp.allowed($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'projects/p46/draws/ret', 'set', '{"number":"Retainer","status":"submitted","requestedDate":"2026-01-05","requestedAmount":"5000"}')$q$, 'office saves a draw named Retainer');
select pg_temp.allowed($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'projects/p46/draws/d1', 'set', '{"number":1,"status":"funded","requestedDate":"2026-02-01","requestedAmount":"9000"}')$q$, 'office saves Draw 1');
select pg_temp.allowed($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'projects/p46/draws/d3a', 'merge', '{"number":"3A","status":"draft"}')$q$, 'office saves Draw 3A');
reset role;
select pg_temp.check((select data->>'number' from public.hub_docs where company_id = :'H' and path = 'projects/p46/draws/ret') = 'Retainer', 'the Retainer name is stored as typed');
select pg_temp.check((select jsonb_typeof(data->'number') from public.hub_docs where company_id = :'H' and path = 'projects/p46/draws/d1') = 'number', 'a numbered draw is still stored as a number');
select pg_temp.login(:'FIELD'); set role authenticated;
select pg_temp.refused($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'projects/p46/draws/f1', 'set', '{"number":"Retainer 2","status":"draft"}')$q$, 'field staff can''t save a named draw');
reset role;
select pg_temp.check(not exists (select 1 from public.hub_docs where company_id = :'H' and path = 'projects/p46/draws/f1'), 'the field worker''s draw was not stored');

-- ---------- what a client sees: share links (hub_guest_record) ----------
select pg_temp.check(private.hub_guest_record('hub-draws', 'x', '{"number":3}', '{}') ->> 'title' = 'Draw 3', 'share: number 3 reads "Draw 3" as before');
select pg_temp.check(private.hub_guest_record('hub-draws', 'x', '{"number":"12"}', '{}') ->> 'title' = 'Draw 12', 'share: "12" reads "Draw 12" as before');
select pg_temp.check(private.hub_guest_record('hub-draws', 'x', '{"number":"Retainer"}', '{}') ->> 'title' = 'Retainer', 'share: a Retainer draw reads "Retainer"');
select pg_temp.check(private.hub_guest_record('hub-draws', 'x', '{"number":" Retainer invoice "}', '{}') ->> 'title' = 'Retainer invoice', 'share: "Retainer invoice" (trimmed)');
select pg_temp.check(private.hub_guest_record('hub-draws', 'x', '{"number":"3A"}', '{}') ->> 'title' = 'Draw 3A', 'share: "3A" reads "Draw 3A"');
select pg_temp.check(private.hub_guest_record('hub-draws', 'x', '{"number":"<img src=x>"}', '{}') ->> 'title' = 'Draw', 'share: markup in a name shows only "Draw"');
select pg_temp.check(private.hub_guest_record('hub-draws', 'x', jsonb_build_object('number', repeat('a', 41)), '{}') ->> 'title' = 'Draw', 'share: a name over 40 characters shows only "Draw"');
select pg_temp.check(private.hub_guest_record('hub-draws', 'x', '{}', '{}') ->> 'title' = 'Draw', 'share: no number reads "Draw" as before');
select pg_temp.check(private.hub_guest_record('hub-draws', 'x', '{"number":"Retainer","requestedAmount":"5000","notes":"secret"}', '{amount}') = '{"id":"x","title":"Retainer","amount":5000}'::jsonb, 'share: only the allowed keys go out with a named draw');

-- ---------- what a client sees: Portals (portal_native) ----------
select pg_temp.check(private.portal_native('hub-draws', '{"number":3}', '{}') -> 'number' = '3'::jsonb, 'portal: number 3 stays the number 3');
select pg_temp.check(private.portal_native('hub-draws', '{"number":"Retainer"}', '{}') -> 'number' = '"Retainer"'::jsonb, 'portal: a Retainer draw is named');
select pg_temp.check(private.portal_native('hub-draws', '{"number":"Final"}', '{}') -> 'number' = '"Final"'::jsonb, 'portal: a Final draw is named');
select pg_temp.check(not (private.portal_native('hub-draws', '{"number":"a\"><script>"}', '{}') ? 'number'), 'portal: markup in a name is left out');
select pg_temp.check(private.portal_native('hub-draws', '{"number":"Retainer","notes":"secret","fundedAmount":1}', '{}') = '{"number":"Retainer"}'::jsonb, 'portal: only the allowed keys go out with a named draw');

-- ---------- the helpers stay private ----------
select pg_temp.login(:'OFFICE'); set role authenticated;
select pg_temp.refused($q$select private.hub_draw_title('Retainer')$q$, 'a signed-in person can''t call the private helper');
reset role;

-- ---------- clean up ----------
delete from public.hub_changes where company_id = :'H' and path like 'projects/p46/%';
delete from public.hub_docs where company_id = :'H' and path like 'projects/p46/%';
delete from public.projects where id = :'PROJ';

\o
select case when count(*) = 0 then 'ALL DRAW NAME TESTS PASSED' else 'FAILED: ' || string_agg(why, '; ') end from pg_temp.failures;
do $$ begin if exists (select 1 from pg_temp.failures) then raise exception 'draw name tests failed'; end if; end $$;
