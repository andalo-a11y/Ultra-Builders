-- hub_read_many (0038) must return exactly what hub_read returns, per parent, for every kind of person. Runs after
-- money.sql (company H with owner, office, field; field's money switch has been on and off). Read-only.
\set ON_ERROR_STOP 1
set client_min_messages = warning;
create temp table failures (why text);
grant insert on failures to anon, authenticated;
create function pg_temp.login(u uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, false);
$$;
create function pg_temp.check(ok boolean, why text) returns void language plpgsql as $$
begin if not coalesce(ok, false) then insert into pg_temp.failures values (why); end if; end $$;
grant execute on all functions in schema pg_temp to anon, authenticated;
-- every list of every company, so a person also asks for lists that aren't theirs
create temp table parents as select array_agg(distinct parent) as a from public.hub_docs;
grant select on parents to anon, authenticated;
create function pg_temp.same(cid uuid, who text) returns void language plpgsql as $$
declare one text; many text; n int;
begin
  select md5(coalesce(string_agg(p || '|' || r.doc_id || '|' || coalesce(r.data::text, 'null') || '|' || coalesce(r.version::text, '-'), ',' order by p, r.doc_id), '')), count(*)
    into one, n from unnest((select a from pg_temp.parents)) p, lateral public.hub_read(cid, p) r;
  select md5(coalesce(string_agg(l.key || '|' || (e.value ->> 'id') || '|' || coalesce((e.value -> 'data')::text, 'null') || '|' || coalesce(e.value ->> 'v', '-'), ',' order by l.key, e.value ->> 'id'), ''))
    into many from jsonb_each(public.hub_read_many(cid, (select a from pg_temp.parents))) l, jsonb_array_elements(l.value) e;
  perform pg_temp.check(one = many, who || ': hub_read_many differs from hub_read (' || n || ' rows)');
end $$;
grant execute on function pg_temp.same(uuid, text) to authenticated;
\o /dev/null
\set H 'c1000000-0000-0000-0000-000000000000'
\set X 'd1000000-0000-0000-0000-000000000000'

-- staff of H: owner, office, field without the switch, field with the switch
select pg_temp.login('c0000000-0000-0000-0000-000000000001'); set role authenticated;
select pg_temp.same(:'H', 'owner'); select pg_temp.check((select count(*) from jsonb_each(public.hub_read_many(:'H', (select a from pg_temp.parents)))) > 0, 'owner reads nothing');
reset role;
select pg_temp.login('c0000000-0000-0000-0000-000000000002'); set role authenticated; select pg_temp.same(:'H', 'office'); reset role;
select pg_temp.login('c0000000-0000-0000-0000-000000000003'); set role authenticated;
select pg_temp.same(:'H', 'field, no money');
select pg_temp.check((select count(*) from jsonb_each(public.hub_read_many(:'H', array['projects/p1/invoices']))) = 0, 'field without the switch reads bills through hub_read_many');
-- project facts (0047; money.sql stored them on p1): hub_view_as gives field `facts` but not the money keys
select pg_temp.check(exists (select 1 from jsonb_array_elements(public.hub_read_many(:'H', array['projects']) -> 'projects') e where (e.value -> 'data') ? 'facts'), 'field gets no project facts through hub_read_many');
select pg_temp.check(not exists (select 1 from jsonb_array_elements(public.hub_read_many(:'H', array['projects']) -> 'projects') e
                                  where (e.value -> 'data') ?| array['factsMoney', 'notesArchive', 'drawNotes', 'sources', 'lender']), 'field gets money keys of a project through hub_read_many');
reset role;
update public.company_members set money = true where user_id = 'c0000000-0000-0000-0000-000000000003' and company_id = :'H';
select pg_temp.login('c0000000-0000-0000-0000-000000000003'); set role authenticated; select pg_temp.same(:'H', 'field with money'); reset role;
update public.company_members set money = false where user_id = 'c0000000-0000-0000-0000-000000000003' and company_id = :'H';

-- another company's owner, someone with no company, signed out: nothing at all
select pg_temp.login('d0000000-0000-0000-0000-000000000001'); set role authenticated;
select pg_temp.check((select count(*) from jsonb_each(public.hub_read_many(:'H', (select a from pg_temp.parents)))) = 0, 'other company reads H through hub_read_many');
select pg_temp.same(:'X', 'other company owner, own company');
reset role;
select pg_temp.login('e0000000-0000-0000-0000-00000000dead'); set role authenticated;
select pg_temp.check((select count(*) from jsonb_each(public.hub_read_many(:'H', (select a from pg_temp.parents)))) = 0, 'stranger reads H through hub_read_many');
reset role;
set role anon;
do $$ begin perform public.hub_read_many('c1000000-0000-0000-0000-000000000000', array['projects']); insert into pg_temp.failures values ('anon may call hub_read_many');
  exception when insufficient_privilege then null; end $$;
reset role;

\o
select case when count(*) = 0 then 'ALL HUB_READ_MANY TESTS PASSED' else 'FAILED: ' || string_agg(why, '; ') end from pg_temp.failures;
do $$ begin if exists (select 1 from pg_temp.failures) then raise exception 'hub_read_many tests failed'; end if; end $$;
