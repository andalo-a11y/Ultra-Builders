-- Money switch attack tests (0009).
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
\set OWNER 'c0000000-0000-0000-0000-000000000001'
\set OFFICE 'c0000000-0000-0000-0000-000000000002'
\set FIELD 'c0000000-0000-0000-0000-000000000003'
\set XOWNER 'd0000000-0000-0000-0000-000000000001'

-- switch off (default): field sees and changes no money; schedule phases are allowed now
select pg_temp.login(:'FIELD');
set role authenticated;
select pg_temp.check(not public.my_money(:H), 'field has money by default');
select pg_temp.check((select count(*) from public.hub_read(:H, 'projects/p1/invoices')) = 0, 'field reads invoices without the switch');
select pg_temp.blocked($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'projects/p1/invoices/i1', 'merge', '{"amount":"1"}')$q$, 'field changes a bill without the switch');
select pg_temp.allowed($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'projects/p1/phases/ph1', 'set', '{"name":"Excavation","start":"2026-12-07"}')$q$, 'field adds a schedule phase');
select pg_temp.allowed($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'projects/p1/phases/ph1', 'merge', '{"status":"in_progress"}')$q$, 'field changes a schedule phase');
select pg_temp.blocked($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'projects/p1', 'merge', '{"name":"x"}')$q$, 'field changes the project record');
-- nobody gives themselves the switch
select pg_temp.blocked($q$select public.member_set_money('c1000000-0000-0000-0000-000000000000', 'c0000000-0000-0000-0000-000000000003', true)$q$, 'field turns on own money switch');
select pg_temp.blocked($q$update public.company_members set money = true where user_id = 'c0000000-0000-0000-0000-000000000003'$q$, 'field sets money column directly');
reset role;
select pg_temp.check(not (select money from public.company_members where user_id = :'FIELD' and company_id = :H), 'field switch turned on by an attack');
-- another company's owner can't flip it either
select pg_temp.login(:'XOWNER');
set role authenticated;
select pg_temp.blocked($q$select public.member_set_money('c1000000-0000-0000-0000-000000000000', 'c0000000-0000-0000-0000-000000000003', true)$q$, 'other company owner turns on the switch');
reset role;
select pg_temp.check(not (select money from public.company_members where user_id = :'FIELD' and company_id = :H), 'other company turned on the switch');

-- owner turns it on: field now works with money like the office
select pg_temp.login(:'OWNER');
set role authenticated;
select pg_temp.allowed($q$select public.member_set_money('c1000000-0000-0000-0000-000000000000', 'c0000000-0000-0000-0000-000000000003', true)$q$, 'owner turns on the money switch');
reset role;
select pg_temp.login(:'FIELD');
set role authenticated;
select pg_temp.check(public.my_money(:H), 'switch on but my_money false');
select pg_temp.check((select count(*) from public.hub_read(:H, 'projects/p1/invoices')) >= 1, 'field with switch cannot read bills');
select pg_temp.allowed($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'projects/p1/invoices/i1', 'merge', '{"note":"checked"}')$q$, 'field with switch changes a bill');
select pg_temp.check(exists (select 1 from public.hub_changes_since(:H, 0) where parent = 'projects/p1/invoices'), 'field with switch: feed hides bills');
-- the switch does not open other people's timesheets or the team settings
select pg_temp.blocked($q$select public.member_set_money('c1000000-0000-0000-0000-000000000000', 'c0000000-0000-0000-0000-000000000003', false)$q$, 'field with switch manages switches');
select pg_temp.check((select count(*) from public.hub_read('d1000000-0000-0000-0000-000000000000', 'projects/p1/invoices')) = 0, 'switch leaks another company');
reset role;

-- office turns it off again: back to no money
select pg_temp.login(:'OFFICE');
set role authenticated;
select pg_temp.allowed($q$select public.member_set_money('c1000000-0000-0000-0000-000000000000', 'c0000000-0000-0000-0000-000000000003', false)$q$, 'office turns off the money switch');
reset role;
select pg_temp.login(:'FIELD');
set role authenticated;
select pg_temp.check((select count(*) from public.hub_read(:H, 'projects/p1/invoices')) = 0, 'field still reads bills after switch off');
select pg_temp.blocked($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'projects/p1/invoices/i1', 'merge', '{"amount":"2"}')$q$, 'field changes a bill after switch off');
reset role;

-- Project facts (0047, owner OK 2026-12-10): field staff get `facts` of a project record, never `factsMoney` or
-- `notesArchive` (money-only by the hub_view whitelist); the same on every read path; other companies nothing.
select pg_temp.login(:'OWNER');
set role authenticated;
select pg_temp.allowed($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'projects/p1', 'merge', '{"address":"1 Test Way, Telluride, CO 81435","facts":{"owner":{"name":"Pat Owner","src":"GCA 1/2/2026"},"contract":{"type":"T&M","signed":"2026-01-02","src":"GCA"},"permits":[{"no":"BLD-1","status":"issued","date":"2026-02-03"}]},"factsMoney":{"feePct":20,"rates":{"text":"Carpenter $75/hr"}},"notesArchive":{"text":"old long paragraph $1,000","from":"address"}}')$q$, 'owner saves project facts');
reset role;
select pg_temp.login(:'FIELD');
set role authenticated;
select pg_temp.check((select data ? 'facts' from public.hub_read(:H, 'projects') where doc_id = 'p1'), 'field without the switch does not get project facts (0047)');
select pg_temp.check((select data #>> '{facts,owner,name}' from public.hub_read(:H, 'projects') where doc_id = 'p1') = 'Pat Owner', 'field reads the wrong project facts');
select pg_temp.check((select not (data ? 'factsMoney') and not (data ? 'notesArchive') from public.hub_read(:H, 'projects') where doc_id = 'p1'), 'field without the switch reads money facts or older notes');
select pg_temp.check(not exists (select 1 from jsonb_array_elements(public.hub_read_many(:H, array['projects']) -> 'projects') e
                                  where (e.value -> 'data') ? 'factsMoney' or (e.value -> 'data') ? 'notesArchive'), 'hub_read_many gives field money facts');
select pg_temp.check(not exists (select 1 from public.hub_changes_since(:H, 0) c where c.parent = 'projects'
                                  and (coalesce(c.data, '{}') ? 'factsMoney' or coalesce(c.data, '{}') ? 'notesArchive')), 'feed gives field money facts');
select pg_temp.check(exists (select 1 from public.hub_changes_since(:H, 0) c where c.parent = 'projects' and coalesce(c.data, '{}') ? 'facts'), 'feed hides project facts from field');
select pg_temp.blocked($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'projects/p1', 'merge', '{"facts":{"owner":{"name":"x"}}}')$q$, 'field changes project facts');
reset role;
-- (still signed in as field; read as the database owner, the function checks the person in the token)
-- the assistant's read path (assistant_visible → hub_view) follows the same rule
select pg_temp.check((select (private.assistant_visible(:H, d) ? 'facts') and not (private.assistant_visible(:H, d) ? 'factsMoney') and not (private.assistant_visible(:H, d) ? 'notesArchive')
                        from public.hub_docs d where d.company_id = :H and d.path = 'projects/p1'), 'assistant read path gives field money facts or hides facts');
update public.company_members set money = true where user_id = :'FIELD' and company_id = :H;
select pg_temp.login(:'FIELD');
set role authenticated;
select pg_temp.check((select data ? 'factsMoney' and data ? 'notesArchive' from public.hub_read(:H, 'projects') where doc_id = 'p1'), 'field WITH the switch misses money facts');
reset role;
update public.company_members set money = false where user_id = :'FIELD' and company_id = :H;
select pg_temp.login(:'XOWNER');
set role authenticated;
select pg_temp.check((select count(*) from public.hub_read(:H, 'projects')) = 0, 'other company reads project facts');
reset role;

\o
select case when count(*) = 0 then 'ALL MONEY SWITCH TESTS PASSED' else 'FAILED: ' || string_agg(why, '; ') end from pg_temp.failures;
do $$ begin if exists (select 1 from pg_temp.failures) then raise exception 'money switch tests failed'; end if; end $$;
