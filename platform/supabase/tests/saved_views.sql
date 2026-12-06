-- Shared company views (0012): staff read, managers write, nobody crosses companies. Attack cases first.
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

-- company C: owner (c1), office (c2), field (c3); guest client G on a C project (c4); company Y: owner (c5)
insert into auth.users (id, email) values
 ('92000000-0000-0000-0000-0000000000c1','o@sv.test'), ('92000000-0000-0000-0000-0000000000c2','f@sv.test'),
 ('92000000-0000-0000-0000-0000000000c3','a@sv.test'), ('92000000-0000-0000-0000-0000000000c4','g@sv.test'),
 ('92000000-0000-0000-0000-0000000000c5','z@sv.test');
insert into public.companies (id, name) values ('9e000000-0000-0000-0000-000000000001','SC'), ('9e000000-0000-0000-0000-000000000002','SY');
insert into public.company_members (company_id, user_id, role) values
 ('9e000000-0000-0000-0000-000000000001','92000000-0000-0000-0000-0000000000c1','owner'),
 ('9e000000-0000-0000-0000-000000000001','92000000-0000-0000-0000-0000000000c2','office'),
 ('9e000000-0000-0000-0000-000000000001','92000000-0000-0000-0000-0000000000c3','field'),
 ('9e000000-0000-0000-0000-000000000002','92000000-0000-0000-0000-0000000000c5','owner');
insert into public.projects (id, company_id, name) values ('9f000000-0000-0000-0000-000000000001','9e000000-0000-0000-0000-000000000001','SV job');
insert into public.project_guests (project_id, user_id, company_id, role) values
 ('9f000000-0000-0000-0000-000000000001','92000000-0000-0000-0000-0000000000c4','9e000000-0000-0000-0000-000000000001','client');
insert into public.saved_views (id, company_id, page, name, settings) values
 ('9a000000-0000-0000-0000-000000000001','9e000000-0000-0000-0000-000000000001','items','Walkthrough','{"hidden":["sub"]}'),
 ('9a000000-0000-0000-0000-000000000002','9e000000-0000-0000-0000-000000000002','items','Y view','{}');

-- ===== signed out =====
set role anon;
select pg_temp.blocked($q$select 1/count(*) from public.saved_views$q$, 'anon read views');
select pg_temp.blocked($q$select public.saved_view_save('9e000000-0000-0000-0000-000000000001','items',null,'x','{}')$q$, 'anon created a view');
reset role;

-- ===== field: reads own company only, can't write =====
set role authenticated; select pg_temp.login('92000000-0000-0000-0000-0000000000c3');
select pg_temp.check((select count(*) from public.saved_views) = 1, 'field: should see exactly its company view');
select pg_temp.blocked($q$select public.saved_view_save('9e000000-0000-0000-0000-000000000001','items',null,'Mine','{}')$q$, 'field created a company view');
select pg_temp.blocked($q$select public.saved_view_save('9e000000-0000-0000-0000-000000000001','items','9a000000-0000-0000-0000-000000000001','Hacked','{}')$q$, 'field changed a company view');
select pg_temp.blocked($q$select public.saved_view_delete('9a000000-0000-0000-0000-000000000001')$q$, 'field deleted a company view');
select pg_temp.blocked($q$insert into public.saved_views (company_id, page, name) values ('9e000000-0000-0000-0000-000000000001','items','direct')$q$, 'field inserted directly');
select pg_temp.blocked($q$update public.saved_views set name = 'x' where true returning 1/0$q$, 'field updated directly');
reset role;
select pg_temp.check((select name from public.saved_views where id = '9a000000-0000-0000-0000-000000000001') = 'Walkthrough', 'field changed the view name');

-- ===== project guest (client): no company views at all =====
set role authenticated; select pg_temp.login('92000000-0000-0000-0000-0000000000c4');
select pg_temp.check((select count(*) from public.saved_views) = 0, 'guest can read company views');
select pg_temp.blocked($q$select public.saved_view_save('9e000000-0000-0000-0000-000000000001','items',null,'G','{}')$q$, 'guest created a view');
reset role;

-- ===== other company owner =====
set role authenticated; select pg_temp.login('92000000-0000-0000-0000-0000000000c5');
select pg_temp.check((select count(*) from public.saved_views) = 1 and (select name from public.saved_views) = 'Y view', 'other company: should see only its own');
select pg_temp.blocked($q$select public.saved_view_save('9e000000-0000-0000-0000-000000000001','items',null,'Z','{}')$q$, 'other company created a view in C');
select pg_temp.blocked($q$select public.saved_view_save('9e000000-0000-0000-0000-000000000002','items','9a000000-0000-0000-0000-000000000001','moved','{}')$q$, 'other company changed a C view through its own company');
select pg_temp.blocked($q$select public.saved_view_delete('9a000000-0000-0000-0000-000000000001')$q$, 'other company deleted a C view');
reset role;

-- ===== office (manager): create, change, delete; limits =====
set role authenticated; select pg_temp.login('92000000-0000-0000-0000-0000000000c2');
select pg_temp.allowed($q$select public.saved_view_save('9e000000-0000-0000-0000-000000000001','items',null,'  Kitchen  ','{"filters":[]}')$q$, 'office: create');
select pg_temp.check((select created_by from public.saved_views where name = 'Kitchen') = '92000000-0000-0000-0000-0000000000c2', 'office: created_by should be the office user, name trimmed');
select pg_temp.allowed($q$select public.saved_view_save('9e000000-0000-0000-0000-000000000001','items','9a000000-0000-0000-0000-000000000001','Walkthrough 2','{"hidden":[]}')$q$, 'office: change');
select pg_temp.blocked($q$select public.saved_view_save('9e000000-0000-0000-0000-000000000001','items',null,'','{}')$q$, 'office: empty name accepted');
select pg_temp.blocked($q$select public.saved_view_save('9e000000-0000-0000-0000-000000000001','items',null,repeat('n',41),'{}')$q$, 'office: 41-char name accepted');
select pg_temp.blocked($q$select public.saved_view_save('9e000000-0000-0000-0000-000000000001','Items; drop',null,'x','{}')$q$, 'office: bad page name accepted');
select pg_temp.blocked($q$select public.saved_view_save('9e000000-0000-0000-0000-000000000001','items',null,'x','[1,2]')$q$, 'office: non-object settings accepted');
select pg_temp.blocked($q$select public.saved_view_save('9e000000-0000-0000-0000-000000000001','items',null,'x',jsonb_build_object('pad', repeat('a', 17000)))$q$, 'office: 17 KB settings accepted');
select pg_temp.allowed($q$select public.saved_view_save('9e000000-0000-0000-0000-000000000001','items',null,'v'||g,'{}') from generate_series(1,28) g$q$, 'office: fill to 30');
select pg_temp.blocked($q$select public.saved_view_save('9e000000-0000-0000-0000-000000000001','items',null,'one too many','{}')$q$, 'office: 31st view on one page accepted');
select pg_temp.allowed($q$select public.saved_view_delete((select id from public.saved_views where name = 'Kitchen'))$q$, 'office: delete');
reset role;
select pg_temp.check((select name from public.saved_views where id = '9a000000-0000-0000-0000-000000000001') = 'Walkthrough 2', 'office change did not stick');
select pg_temp.check(not exists (select 1 from public.saved_views where name = 'Kitchen'), 'office delete did not stick');
select pg_temp.check((select name from public.saved_views where id = '9a000000-0000-0000-0000-000000000002') = 'Y view', 'company Y view was touched');

\o
select coalesce(string_agg(why, E'\n'), 'ALL SAVED VIEW CHECKS PASSED') as result from failures;
do $$ begin if exists (select 1 from pg_temp.failures) then raise exception 'saved views tests failed'; end if; end $$;
