-- RFIs (0017) attack tests. Runs after hub_edit.sql and money.sql (H is live, has project p1).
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
create function pg_temp.blocked(sql text, why text) returns void language plpgsql as $$
begin
  begin
    execute sql;
    raise exception 'ATTACK-SUCCEEDED';
  exception when others then
    if sqlerrm = 'ATTACK-SUCCEEDED' then insert into pg_temp.failures values (why); end if;
  end;
end $$;
create function pg_temp.allowed(sql text, why text) returns void language plpgsql as $$
begin
  execute sql;
exception when others then
  insert into pg_temp.failures values (why || ' — ' || sqlerrm);
end $$;
create function pg_temp.check(ok boolean, why text) returns void language plpgsql as $$
begin if not coalesce(ok, false) then insert into pg_temp.failures values (why); end if; end $$;
grant execute on all functions in schema pg_temp to anon, authenticated;
create temp table keys (company text, tok text);
grant select, insert on keys to anon, authenticated;
create temp table v (k text primary key, n bigint);
grant select, insert, update on v to anon, authenticated;
\o /dev/null
-- "Can handle money" switch + staff Schedule editing (0009). Runs after hub_edit.sql (H is live, has invoice i1).
\set H '''c1000000-0000-0000-0000-000000000000'''
\set OFFICE 'c0000000-0000-0000-0000-000000000002'
\set FIELD 'c0000000-0000-0000-0000-000000000003'
\set XOWNER 'd0000000-0000-0000-0000-000000000001'
-- a client of H's website project (guests never read the Hub tables)
insert into auth.users (id, email) values ('bc000000-0000-0000-0000-0000000000e1', 'client@rfi.test');
insert into public.projects (id, company_id, name) values ('bd000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000000', 'RFI guest job');
insert into public.project_guests (project_id, user_id, company_id, role, org_name)
  values ('bd000000-0000-0000-0000-000000000001', 'bc000000-0000-0000-0000-0000000000e1', 'c1000000-0000-0000-0000-000000000000', 'client', null);

-- field (no money switch) adds and changes an RFI, and reads it
select pg_temp.login(:'FIELD');
set role authenticated;
select pg_temp.allowed($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'projects/p1/rfis/rfi_1', 'set', '{"number":1,"subject":"Beam pocket size","status":"draft","costImpact":"unknown"}')$q$, 'field adds an RFI');
select pg_temp.allowed($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'projects/p1/rfis/rfi_1', 'merge', '{"status":"sent","sentTo":"Architect"}')$q$, 'field sends an RFI');
select pg_temp.check((select count(*) from public.hub_read(:H, 'projects/p1/rfis')) = 1, 'field can''t read RFIs');
-- the rule is exactly "rfis": no look-alike collections, no deeper paths
select pg_temp.blocked($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'projects/p1/rfisx/a', 'set', '{"x":1}')$q$, 'field writes a look-alike collection');
select pg_temp.blocked($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'projects/p1/rfis/rfi_1/files/a', 'set', '{"x":1}')$q$, 'field writes under an RFI');
select pg_temp.blocked($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'projects/p1/invoices/rfi_1', 'set', '{"x":1}')$q$, 'field writes a bill through the RFI rule');
reset role;
select pg_temp.check(not (select money from public.hub_docs where company_id = :H and path = 'projects/p1/rfis/rfi_1'), 'RFIs marked as money (field couldn''t see them)');

-- another company's owner: no read, no write
select pg_temp.login(:'XOWNER');
set role authenticated;
select pg_temp.blocked($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'projects/p1/rfis/rfi_2', 'set', '{"subject":"x"}')$q$, 'other company adds an RFI to ours');
select pg_temp.check((select count(*) from public.hub_read(:H, 'projects/p1/rfis')) = 0, 'other company reads our RFIs');
reset role;
-- our client: no read, no write (RFI submissions come with the share builder)
select pg_temp.login('bc000000-0000-0000-0000-0000000000e1');
set role authenticated;
select pg_temp.blocked($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'projects/p1/rfis/rfi_3', 'set', '{"subject":"x"}')$q$, 'client adds an RFI');
select pg_temp.check(coalesce((select count(*) from public.hub_read(:H, 'projects/p1/rfis')), 0) = 0, 'client reads our RFIs');
select pg_temp.blocked($q$select * from public.hub_docs$q$, 'client reads hub_docs directly');
reset role;
set role anon;
select pg_temp.blocked($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'projects/p1/rfis/rfi_4', 'set', '{"subject":"x"}')$q$, 'anon adds an RFI');
reset role;
select pg_temp.check((select count(*) from public.hub_docs where path like 'projects/p1/rfis/%') = 1, 'an attack added an RFI');

\o
select case when count(*) = 0 then 'ALL RFI TESTS PASSED' else 'FAILED: ' || string_agg(why, '; ') end from pg_temp.failures;
do $$ begin if exists (select 1 from pg_temp.failures) then raise exception 'rfi tests failed'; end if; end $$;
