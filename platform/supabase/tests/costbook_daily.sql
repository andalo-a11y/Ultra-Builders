-- The daily invoices → cost book job (0037, DATA-MAP §8v). Attack cases first: no sync key / another company's key /
-- signed-in people can't use the sync functions; another company's item can't be priced; C3 text, our own crew (EAS
-- Framing) and statement-type rows are refused; the database holds back "accepted" rows that are not clear (credit,
-- price more than 30 % from the median, other unit, low confidence, no item); repeats (same hash, or same invoice +
-- line) add nothing; a dry run writes nothing; money tables still have no direct write for anyone.
-- Run by scripts/test-db.sh (fails before 0037 exists).
\set ON_ERROR_STOP 1
set client_min_messages = warning;
create temp table failures (why text);
grant insert on failures to anon, authenticated, service_role;
create function pg_temp.login(u uuid) returns void language sql as $$
  select set_config('request.jwt.claims', case when u is null then '' else json_build_object('sub', u, 'role', 'authenticated')::text end, false);
$$;
create function pg_temp.key(tok text) returns void language sql as $$
  select set_config('request.headers', case when tok is null then '' else json_build_object('x-hub-sync-token', tok)::text end, false);
$$;
create function pg_temp.blocked(sql text, why text) returns void language plpgsql as $$
begin
  begin execute sql; raise exception 'ATTACK-SUCCEEDED';
  exception when others then if sqlerrm = 'ATTACK-SUCCEEDED' then insert into pg_temp.failures values (why); end if; end;
end $$;
create function pg_temp.check(ok boolean, why text) returns void language plpgsql as $$
begin if not coalesce(ok, false) then insert into pg_temp.failures values (why); end if; end $$;
create function pg_temp.h(s text) returns text language sql immutable security definer as $$ select encode(extensions.digest(s, 'sha256'), 'hex') $$;
-- one row: name, unit, price, status, extra fields
create function pg_temp.row(tag text, item uuid, name text, unit text, cost numeric, st text, extra jsonb default '{}') returns jsonb language sql as $$
  select jsonb_build_object('kind', 'invoice', 'ref', 'Invoice 5001 · gmail:abc', 'doc_hash', pg_temp.h('doc|' || tag), 'line_no', 1,
    'hash', pg_temp.h('line|' || tag), 'vendor', 'Lumber Yard', 'project', 'Job 1', 'project_ref', 'p1', 'on', '2026-12-09',
    'name', name, 'description', name, 'qty', 10, 'unit', unit, 'unit_raw', unit, 'unit_cost', cost, 'line_total', cost * 10,
    'confidence', 'high', 'status', st) || case when item is null then '{}'::jsonb else jsonb_build_object('item_id', item) end || extra
$$;
create function pg_temp.call(rows jsonb, dry boolean default false) returns jsonb language sql as $$
  select public.estimator_sync_invoice_lines(rows, dry) $$;
create function pg_temp.res(j jsonb, n int) returns jsonb language sql immutable as $$ select j -> 'rows' -> n $$;
create function pg_temp.obs(tag text) returns public.cost_observations language sql as $$
  select * from public.cost_observations where line_hash = pg_temp.h('line|' || tag) $$;
grant execute on all functions in schema pg_temp to anon, authenticated, service_role;
\o /dev/null

-- company A (owner a1, office a3, field a4) and company B, each with a sync key and one item priced at $10
insert into auth.users (id, email) values ('f7a00000-0000-0000-0000-0000000000a1','a1@cbd.test'),
 ('f7a00000-0000-0000-0000-0000000000a3','a3@cbd.test'), ('f7a00000-0000-0000-0000-0000000000a4','a4@cbd.test');
insert into public.companies (id, name) values ('f7c00000-0000-0000-0000-00000000000a','DA'), ('f7c00000-0000-0000-0000-00000000000b','DB');
insert into public.company_members (company_id, user_id, role, money) values
 ('f7c00000-0000-0000-0000-00000000000a','f7a00000-0000-0000-0000-0000000000a1','owner', false),
 ('f7c00000-0000-0000-0000-00000000000a','f7a00000-0000-0000-0000-0000000000a3','office', false),
 ('f7c00000-0000-0000-0000-00000000000a','f7a00000-0000-0000-0000-0000000000a4','field', true);
insert into private.hub_sync_keys (company_id, key_hash) values
 ('f7c00000-0000-0000-0000-00000000000a', encode(extensions.digest('cbd-sync-key-a-' || repeat('a', 40), 'sha256'), 'hex')),
 ('f7c00000-0000-0000-0000-00000000000b', encode(extensions.digest('cbd-sync-key-b-' || repeat('b', 40), 'sha256'), 'hex'));
insert into public.cost_items (id, company_id, div, category, name, name_key, unit) values
 ('f7e00000-0000-0000-0000-00000000000a', 'f7c00000-0000-0000-0000-00000000000a', '06', 'Lumber', '2x6x16 SPF #2', '2x6x16 spf #2', 'EA'),
 ('f7e00000-0000-0000-0000-00000000000b', 'f7c00000-0000-0000-0000-00000000000b', '06', 'Lumber', '2x6x16 SPF #2', '2x6x16 spf #2', 'EA');
insert into public.cost_observations (company_id, item_id, source_kind, source_ref, line_hash, vendor, observed_on, description, qty, unit, unit_cost, confidence, status, decided_at)
values ('f7c00000-0000-0000-0000-00000000000a', 'f7e00000-0000-0000-0000-00000000000a', 'invoice', 'costbook:1', pg_temp.h('seed a'), 'Lumber Yard', '2026-06-01', '2x6', 10, 'EA', 10, 'high', 'accepted', now()),
       ('f7c00000-0000-0000-0000-00000000000b', 'f7e00000-0000-0000-0000-00000000000b', 'invoice', 'costbook:1', pg_temp.h('seed b'), 'Lumber Yard', '2026-06-01', '2x6', 10, 'EA', 10, 'high', 'accepted', now());

-- ===== 1. who can call =====
select pg_temp.login(null) \g /dev/null
select pg_temp.key(null) \g /dev/null
set role anon;
select pg_temp.blocked($q$select public.estimator_sync_book_index()$q$, '1 book index without the sync key');
select pg_temp.blocked($q$select pg_temp.call(jsonb_build_array(pg_temp.row('n1', null, 'x', 'EA', 1, 'pending')))$q$, '1 invoice lines without the sync key');
select pg_temp.key('cbd-sync-key-a-' || repeat('x', 40)) \g /dev/null;
select pg_temp.blocked($q$select public.estimator_sync_book_index()$q$, '1 book index with a wrong key');
select pg_temp.blocked($q$select pg_temp.call('[]')$q$, '1 invoice lines with a wrong key');
reset role;
-- signed-in staff (office, field with the money switch) without the key: refused
select pg_temp.key(null) \g /dev/null
select pg_temp.login('f7a00000-0000-0000-0000-0000000000a3') \g /dev/null
set role authenticated;
select pg_temp.blocked($q$select pg_temp.call(jsonb_build_array(pg_temp.row('n2', 'f7e00000-0000-0000-0000-00000000000a', 'x', 'EA', 10, 'accepted')))$q$, '1 office writes invoice prices without the sync key');
select pg_temp.blocked($q$select public.estimator_sync_book_index()$q$, '1 office reads the index without the sync key');
-- money fields only through the functions: no direct insert / update for staff
select pg_temp.blocked($q$insert into public.cost_observations (company_id, item_id, source_kind, source_ref, line_hash, observed_on, description, unit, unit_cost, confidence, status, decided_at)
  values ('f7c00000-0000-0000-0000-00000000000a', 'f7e00000-0000-0000-0000-00000000000a', 'invoice', 'x', repeat('c', 64), '2026-12-09', 'x', 'EA', 1, 'high', 'accepted', now())$q$, '1 office inserts a price directly');
do $$ declare n int; begin
  update public.cost_observations set unit_cost = 1 where company_id = 'f7c00000-0000-0000-0000-00000000000a'; get diagnostics n = row_count;
  if n > 0 then insert into pg_temp.failures values ('1 office updates a price directly'); end if;
exception when others then null; end $$;
reset role;
select pg_temp.login('f7a00000-0000-0000-0000-0000000000a4') \g /dev/null
set role authenticated;
select pg_temp.blocked($q$select pg_temp.call(jsonb_build_array(pg_temp.row('n3', 'f7e00000-0000-0000-0000-00000000000a', 'x', 'EA', 10, 'accepted')))$q$, '1 field writes invoice prices without the sync key');
reset role;
select pg_temp.check((select count(*) = 0 from information_schema.role_table_grants where table_schema = 'public' and table_name in ('cost_items', 'cost_observations')
  and grantee in ('anon', 'authenticated') and privilege_type <> 'SELECT'), '1 people got a write grant on the cost book');
select pg_temp.check((select count(*) = 0 from pg_policies where schemaname = 'public' and tablename in ('cost_items', 'cost_observations') and cmd <> 'SELECT'),
  '1 a write policy appeared on the cost book');
select pg_temp.login(null) \g /dev/null

-- ===== 2. company A's key =====
select pg_temp.key('cbd-sync-key-a-' || repeat('a', 40)) \g /dev/null
set role anon;
-- the index: A's item only, with its median; no vendor or line text
select pg_temp.check((select jsonb_array_length(j -> 'items') = 1 and j -> 'items' -> 0 ->> 0 = 'f7e00000-0000-0000-0000-00000000000a'
  and (j -> 'items' -> 0 ->> 6)::numeric = 10 and position('Lumber Yard' in j::text) = 0 from (select public.estimator_sync_book_index() j) x), '2 index wrong (other company, median or vendor leaked)');
-- other company's item: refused
select pg_temp.check((select pg_temp.res(pg_temp.call(jsonb_build_array(pg_temp.row('x1', 'f7e00000-0000-0000-0000-00000000000b', '2x6x16 SPF #2', 'EA', 10, 'accepted'))), 0) ->> 'result' = 'skipped'),
  '2 company A priced company B''s item');
-- C3 text, own crew, a statement summary kind: refused
select pg_temp.check((select pg_temp.res(pg_temp.call(jsonb_build_array(pg_temp.row('c3', null, 'Wire to acct 123456789012', 'EA', 10, 'pending'))), 0) ->> 'result' = 'skipped'), '2 C3 text written');
select pg_temp.check((select pg_temp.res(pg_temp.call(jsonb_build_array(pg_temp.row('c3b', null, 'Lumber', 'EA', 10, 'pending', '{"note":"routing 021000021"}'))), 0) ->> 'result' = 'skipped'), '2 C3 note written');
select pg_temp.check((select pg_temp.res(pg_temp.call(jsonb_build_array(pg_temp.row('eas', null, 'Framing labor', 'HR', 40, 'pending', '{"vendor":"EAS Framing LLC"}'))), 0) ->> 'result' = 'skipped'), '2 EAS Framing written as a vendor price');
select pg_temp.check((select pg_temp.res(pg_temp.call(jsonb_build_array(pg_temp.row('own', null, 'Framing labor', 'HR', 40, 'pending', '{"own_crew":true}'))), 0) ->> 'result' = 'skipped'), '2 own-crew row written');
select pg_temp.check((select pg_temp.res(pg_temp.call(jsonb_build_array(pg_temp.row('st', null, 'Balance forward', 'EA', 10, 'pending', '{"kind":"legacy"}'))), 0) ->> 'result' = 'skipped'), '2 non-invoice kind written');
select pg_temp.check((select pg_temp.res(pg_temp.call(jsonb_build_array(pg_temp.row('np', null, 'No price', 'EA', null, 'pending'))), 0) ->> 'result' = 'skipped'), '2 line without a price written');
select pg_temp.check((select pg_temp.res(pg_temp.call(jsonb_build_array(pg_temp.row('bu', null, 'Bad unit', 'ea; drop', 1, 'pending'))), 0) ->> 'result' = 'skipped'), '2 bad unit written');
-- a dry run writes nothing (not even a new item)
select pg_temp.check((select pg_temp.res(pg_temp.call(jsonb_build_array(pg_temp.row('dry', null, 'Brand new widget', 'EA', 5, 'pending')), true), 0) ->> 'result' = 'added'), '2 dry run does not report the line');
reset role;
select pg_temp.check((select count(*) = 0 from public.cost_observations where line_hash = pg_temp.h('line|dry')) and (select count(*) = 0 from public.cost_items where name = 'Brand new widget'), '2 dry run wrote');
set role anon;
-- a clear match goes in accepted (automatic: no person named)
select pg_temp.check((select pg_temp.res(pg_temp.call(jsonb_build_array(pg_temp.row('ok', 'f7e00000-0000-0000-0000-00000000000a', '2x6x16 SPF #2 KD', 'EA', 11, 'accepted'))), 0) ->> 'status' = 'accepted'), '2 clear match not accepted');
reset role;
select pg_temp.check((select status = 'accepted' and decided_at is not null and decided_by is null and company_id = 'f7c00000-0000-0000-0000-00000000000a' and project_ref = 'p1'
  and doc_hash = pg_temp.h('doc|ok') from pg_temp.obs('ok')), '2 accepted row stored wrong');
set role anon;
-- the database holds back what is not clear, whatever the script says
select pg_temp.check((select pg_temp.res(pg_temp.call(jsonb_build_array(pg_temp.row('hi', 'f7e00000-0000-0000-0000-00000000000a', '2x6', 'EA', 14, 'accepted'))), 0) ->> 'status' = 'pending'), '2 price 40% over the median accepted');
select pg_temp.check((select pg_temp.res(pg_temp.call(jsonb_build_array(pg_temp.row('lo', 'f7e00000-0000-0000-0000-00000000000a', '2x6', 'EA', 6, 'accepted'))), 0) ->> 'status' = 'pending'), '2 price 40% under the median accepted');
select pg_temp.check((select pg_temp.res(pg_temp.call(jsonb_build_array(pg_temp.row('cr', 'f7e00000-0000-0000-0000-00000000000a', 'Return 2x6', 'EA', 10, 'accepted', '{"kind":"credit","qty":-2}'))), 0) ->> 'status' = 'pending'), '2 credit accepted');
select pg_temp.check((select pg_temp.res(pg_temp.call(jsonb_build_array(pg_temp.row('un', 'f7e00000-0000-0000-0000-00000000000a', '2x6', 'LF', 10, 'accepted'))), 0) ->> 'status' = 'pending'), '2 other unit accepted');
select pg_temp.check((select pg_temp.res(pg_temp.call(jsonb_build_array(pg_temp.row('lc', 'f7e00000-0000-0000-0000-00000000000a', '2x6', 'EA', 10, 'accepted', '{"confidence":"low"}'))), 0) ->> 'status' = 'pending'), '2 low confidence accepted');
select pg_temp.check((select pg_temp.res(pg_temp.call(jsonb_build_array(pg_temp.row('ni', null, 'Mystery item', 'EA', 10, 'accepted'))), 0) ->> 'status' = 'pending'), '2 no item accepted');
reset role;
select pg_temp.check((select status = 'pending' and decided_at is null and match_note like 'Held for review by the database: price more than 30%%' from pg_temp.obs('hi')), '2 held row has no reason');
select pg_temp.check((select count(*) = 1 from public.cost_items where company_id = 'f7c00000-0000-0000-0000-00000000000a' and name = 'Mystery item'), '2 pending line without an item not filed under a new item');
set role anon;
-- repeats: the same hash, or the same invoice + line number with different text
select pg_temp.check((select pg_temp.res(pg_temp.call(jsonb_build_array(pg_temp.row('ok', 'f7e00000-0000-0000-0000-00000000000a', '2x6x16 SPF #2 KD', 'EA', 11, 'accepted'))), 0) ->> 'result' = 'repeat'), '2 same line twice');
select pg_temp.check((select pg_temp.res(pg_temp.call(jsonb_build_array(pg_temp.row('ok2', 'f7e00000-0000-0000-0000-00000000000a', 'resent text', 'EA', 11, 'accepted', jsonb_build_object('doc_hash', pg_temp.h('doc|ok'))))), 0) ->> 'result' = 'repeat'), '2 re-sent invoice line added again');
-- too many rows in one call
select pg_temp.blocked($q$select pg_temp.call((select jsonb_agg(pg_temp.row('m' || g, null, 'x', 'EA', 1, 'pending')) from generate_series(1, 501) g))$q$, '2 more than 500 rows in one call');
reset role;
select pg_temp.check((select count(*) = 1 from public.cost_observations where company_id = 'f7c00000-0000-0000-0000-00000000000b'), '2 company A''s key wrote into company B');

-- ===== 3. company B's key sees and writes only B =====
select pg_temp.key('cbd-sync-key-b-' || repeat('b', 40)) \g /dev/null
set role anon;
select pg_temp.check((select position('Mystery item' in public.estimator_sync_book_index()::text) = 0), '3 company B reads company A''s items');
select pg_temp.check((select pg_temp.res(pg_temp.call(jsonb_build_array(pg_temp.row('ok', 'f7e00000-0000-0000-0000-00000000000b', '2x6x16 SPF #2 KD', 'EA', 11, 'accepted'))), 0) ->> 'status' = 'accepted'), '3 B''s own clear line refused (hashes are per company)');
reset role;
select pg_temp.key(null) \g /dev/null

-- ---------------------------------------------------------------- report
\o
\pset tuples_only on
select '  HOLE: ' || why from pg_temp.failures;
select case when count(*) = 0 then 'costbook_daily: all attack checks passed' else 'costbook_daily: ' || count(*) || ' HOLE(S)' end from pg_temp.failures;
do $$ begin if exists (select 1 from pg_temp.failures) then raise exception 'costbook_daily attack tests failed'; end if; end $$;
