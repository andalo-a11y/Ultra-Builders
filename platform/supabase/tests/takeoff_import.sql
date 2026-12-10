-- "Upload a completed takeoff" (0051, owner approval 2026-12-10; DATA-MAP §8aj). Attack cases first.
-- Cast on company A, project J (hub ref pj1): owner o, admin n, office f, field d (no money switch), field m (money
-- switch on), client c and sub s (project guests). Company B: owner z with its own project, record and file.
-- Records on J: est1 (Estimates & Proposals, money) with the uploaded sheet; est2 (money) with a quote PDF; est3 (money)
-- with a file that was never stored; doc1 (Plans & Documents) with a quantity-only takeoff. Made-up data only.
-- Run by scripts/test-db.sh (fails before 0051 exists).
\set ON_ERROR_STOP 1
set client_min_messages = warning;
create temp table failures (why text);
grant insert on failures to anon, authenticated, service_role;
create function pg_temp.login(u uuid) returns void language sql as $$
  select set_config('request.jwt.claims', case when u is null then '' else json_build_object('sub', u, 'role', 'authenticated')::text end, false);
$$;
create function pg_temp.key(tok text) returns void language sql as $$
  select set_config('request.jwt.claims', '', false), set_config('request.jwt.claim.sub', '', false),
         set_config('request.headers', case when tok is null then '' else json_build_object('x-hub-sync-token', tok)::text end, false);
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
create function pg_temp.n(t text) returns bigint language plpgsql as $$
declare v bigint;
begin execute 'select count(*) from ' || t into v; return v;
exception when insufficient_privilege then return -1; end $$;
create temp table ids (k text, id uuid); grant all on ids to anon, authenticated, service_role;
create function pg_temp.id(key text) returns uuid language sql as $$ select id from pg_temp.ids where k = key $$;
-- a priced line from the uploaded sheet (file ...01, row r), and the payload around lines
create function pg_temp.line(id text, r int, extra jsonb default '{}') returns jsonb language sql as $$
  select jsonb_build_object('line_id', id, 'csi', '06 11 00', 'category', 'Framing', 'description', 'Made-up 2x4x16 stud', 'qty', 120, 'unit', 'EA',
    'rate_cents', 950, 'basis', 'material', 'cost_source', 'MARKET', 'confidence', 'med', 'plan_ref', 'Quote Q-1 · Sheet1 row ' || r,
    'source_note', 'MARKET | Made-Up Lumber | Quote Q-1 | price $9.50/EA (2026-11)',
    'trace', jsonb_build_object('src', jsonb_build_object('file', 'cd510000000000000000000000000001', 'sheet', 'Sheet1', 'row', r))) || extra
$$;
create function pg_temp.pl(lines jsonb, extra jsonb default '{}') returns jsonb language sql as $$
  select jsonb_build_object('format', 'sheet', 'lines', lines, 'notes', '[]'::jsonb, 'facts', '{"import":{"rows":3}}'::jsonb) || extra
$$;
grant execute on all functions in schema pg_temp to anon, authenticated, service_role;
\o /dev/null

-- ---------- fixture ----------
insert into auth.users (id, email) values
 ('51000000-0000-0000-0000-0000000000a1','o@ti51.test'), ('51000000-0000-0000-0000-0000000000a2','f@ti51.test'),
 ('51000000-0000-0000-0000-0000000000a3','d@ti51.test'), ('51000000-0000-0000-0000-0000000000a4','m@ti51.test'),
 ('51000000-0000-0000-0000-0000000000a5','n@ti51.test'), ('51000000-0000-0000-0000-0000000000a7','s@ti51.test'),
 ('51000000-0000-0000-0000-0000000000a8','c@ti51.test'), ('51000000-0000-0000-0000-0000000000b1','z@ti51.test');
update public.profiles set full_name = 'Nicole Office' where id = '51000000-0000-0000-0000-0000000000a2';
insert into public.companies (id, name) values ('51100000-0000-0000-0000-00000000000a','UploadCo'), ('51100000-0000-0000-0000-00000000000b','OtherCo');
insert into private.hub_settings (company_id, mode) values ('51100000-0000-0000-0000-00000000000a','live'), ('51100000-0000-0000-0000-00000000000b','live');
insert into public.company_members (company_id, user_id, role, money) values
 ('51100000-0000-0000-0000-00000000000a','51000000-0000-0000-0000-0000000000a1','owner', false),
 ('51100000-0000-0000-0000-00000000000a','51000000-0000-0000-0000-0000000000a2','office', false),
 ('51100000-0000-0000-0000-00000000000a','51000000-0000-0000-0000-0000000000a3','field', false),
 ('51100000-0000-0000-0000-00000000000a','51000000-0000-0000-0000-0000000000a4','field', true),
 ('51100000-0000-0000-0000-00000000000a','51000000-0000-0000-0000-0000000000a5','admin', false),
 ('51100000-0000-0000-0000-00000000000b','51000000-0000-0000-0000-0000000000b1','owner', false);
insert into public.projects (id, company_id, name, hub_ref) values
 ('51200000-0000-0000-0000-000000000001','51100000-0000-0000-0000-00000000000a','J','pj1'),
 ('51200000-0000-0000-0000-000000000002','51100000-0000-0000-0000-00000000000b','Z','pz1');
insert into public.project_assignments (project_id, user_id, company_id) values
 ('51200000-0000-0000-0000-000000000001','51000000-0000-0000-0000-0000000000a3','51100000-0000-0000-0000-00000000000a'),
 ('51200000-0000-0000-0000-000000000001','51000000-0000-0000-0000-0000000000a4','51100000-0000-0000-0000-00000000000a');
insert into public.project_guests (project_id, user_id, company_id, role, org_name) values
 ('51200000-0000-0000-0000-000000000001','51000000-0000-0000-0000-0000000000a8','51100000-0000-0000-0000-00000000000a','client', null),
 ('51200000-0000-0000-0000-000000000001','51000000-0000-0000-0000-0000000000a7','51100000-0000-0000-0000-00000000000a','sub', 'Made-Up Framing');
insert into private.hub_sync_keys (company_id, key_hash) values
 ('51100000-0000-0000-0000-00000000000a', encode(extensions.digest('ti51-sync-key-a-' || repeat('a', 40), 'sha256'), 'hex')),
 ('51100000-0000-0000-0000-00000000000b', encode(extensions.digest('ti51-sync-key-b-' || repeat('b', 40), 'sha256'), 'hex'));
insert into public.hub_docs (company_id, path, parent, doc_id, data, money) values
 ('51100000-0000-0000-0000-00000000000a','projects/pj1','projects','pj1','{"name":"Job One"}', false),
 ('51100000-0000-0000-0000-00000000000a','projects/pj1/estimates/est1','projects/pj1/estimates','est1',
  '{"vendor":"Made-Up Lumber","type":"Proposal","amount":1140,"attachments":[{"id":"cd510000000000000000000000000001","name":"quote.xlsx","kind":"estimate"}]}', true),
 ('51100000-0000-0000-0000-00000000000a','projects/pj1/estimates/est2','projects/pj1/estimates','est2',
  '{"vendor":"Made-Up Windows","type":"Proposal","attachments":[{"id":"cd510000000000000000000000000002","name":"windows.pdf","kind":"estimate"}]}', true),
 ('51100000-0000-0000-0000-00000000000a','projects/pj1/estimates/est3','projects/pj1/estimates','est3',
  '{"vendor":"X","type":"Proposal","attachments":[{"id":"cd510000000000000000000000000004","name":"never.xlsx","kind":"estimate"}]}', true),
 ('51100000-0000-0000-0000-00000000000a','projects/pj1/documents/doc1','projects/pj1/documents','doc1',
  '{"title":"Framing takeoff","type":"other","attachments":[{"id":"cd510000000000000000000000000003","name":"takeoff.csv"}]}', false),
 ('51100000-0000-0000-0000-00000000000b','projects/pz1','projects','pz1','{"name":"Z"}', false),
 ('51100000-0000-0000-0000-00000000000b','projects/pz1/estimates/zest','projects/pz1/estimates','zest',
  '{"vendor":"Z","attachments":[{"id":"cd5100000000000000000000000000b1","name":"z.xlsx","kind":"estimate"}]}', true);
insert into public.hub_files (company_id, id, name, content_type, size_bytes, money, stored) values
 ('51100000-0000-0000-0000-00000000000a','cd510000000000000000000000000001','quote.xlsx','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',1000,true,true),
 ('51100000-0000-0000-0000-00000000000a','cd510000000000000000000000000002','windows.pdf','application/pdf',1000,true,true),
 ('51100000-0000-0000-0000-00000000000a','cd510000000000000000000000000003','takeoff.csv','text/csv',1000,false,true),
 ('51100000-0000-0000-0000-00000000000a','cd510000000000000000000000000004','never.xlsx','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',1000,true,false),
 ('51100000-0000-0000-0000-00000000000a','cd510000000000000000000000000005','loose.xlsx','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',1000,true,true),
 ('51100000-0000-0000-0000-00000000000b','cd5100000000000000000000000000b1','z.xlsx','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',1000,true,true);
insert into public.cost_items (id, company_id, div, category, name, name_key, unit) values
 ('51e00000-0000-0000-0000-00000000000a', '51100000-0000-0000-0000-00000000000a', '06', 'Lumber', 'OSB 7/16 sheathing', 'osb 7/16 sheathing', 'EA'),
 ('51e00000-0000-0000-0000-00000000000b', '51100000-0000-0000-0000-00000000000b', '06', 'Lumber', 'OSB 7/16 sheathing', 'osb 7/16 sheathing', 'EA');

-- ===================================================================== 1. who can import
set role anon; select pg_temp.login(null);
select pg_temp.blocked(format($q$select public.takeoff_import('51100000-0000-0000-0000-00000000000a', 'pj1', 'estimates/est1', 'cd510000000000000000000000000001', 'X', %L)$q$,
  pg_temp.pl(jsonb_build_array(pg_temp.line('P05-001', 8)))), '1 signed out imports a takeoff');
reset role;
do $$ declare u uuid; begin
  foreach u in array array['51000000-0000-0000-0000-0000000000a3', '51000000-0000-0000-0000-0000000000a4', '51000000-0000-0000-0000-0000000000a7',
                           '51000000-0000-0000-0000-0000000000a8', '51000000-0000-0000-0000-0000000000b1']::uuid[] loop
    perform pg_temp.login(u);
    set local role authenticated;
    perform pg_temp.blocked(format($q$select public.takeoff_import('51100000-0000-0000-0000-00000000000a', 'pj1', 'estimates/est1', 'cd510000000000000000000000000001', 'X', %L)$q$,
      pg_temp.pl(jsonb_build_array(pg_temp.line('P05-001', 8)))), '1 imports without being owner/admin/office: ' || u);
    reset role;
  end loop;
end $$;
select pg_temp.check(pg_temp.n($q$public.takeoffs where company_id = '51100000-0000-0000-0000-00000000000a'$q$) = 0, '1 a refused import left an estimate behind');

-- ===================================================================== 2. the file must be this company's stored file on that project's record
set role authenticated; select pg_temp.login('51000000-0000-0000-0000-0000000000a2');
select pg_temp.blocked(format($q$select public.takeoff_import('51100000-0000-0000-0000-00000000000a', 'pj1', 'estimates/est1', 'cd510000000000000000000000000005', 'X', %L)$q$,
  pg_temp.pl(jsonb_build_array(pg_temp.line('P05-001', 8, '{"trace":{"src":{"file":"cd510000000000000000000000000005","row":8}}}')))), '2 a file that isn''t on the record');
select pg_temp.blocked(format($q$select public.takeoff_import('51100000-0000-0000-0000-00000000000a', 'pj1', 'estimates/est2', 'cd510000000000000000000000000001', 'X', %L)$q$,
  pg_temp.pl(jsonb_build_array(pg_temp.line('P05-001', 8)))), '2 a file from another record');
select pg_temp.blocked(format($q$select public.takeoff_import('51100000-0000-0000-0000-00000000000a', 'pj1', 'estimates/est3', 'cd510000000000000000000000000004', 'X', %L)$q$,
  pg_temp.pl(jsonb_build_array(pg_temp.line('P05-001', 8, '{"trace":{"src":{"file":"cd510000000000000000000000000004","row":8}}}')))), '2 a file that was never stored');
select pg_temp.blocked(format($q$select public.takeoff_import('51100000-0000-0000-0000-00000000000b', 'pz1', 'estimates/zest', 'cd5100000000000000000000000000b1', 'X', %L)$q$,
  pg_temp.pl(jsonb_build_array(pg_temp.line('P05-001', 8, '{"trace":{"src":{"file":"cd5100000000000000000000000000b1","row":8}}}')))), '2 office imports into another company');
select pg_temp.blocked(format($q$select public.takeoff_import('51100000-0000-0000-0000-00000000000a', 'pz1', 'estimates/zest', 'cd5100000000000000000000000000b1', 'X', %L)$q$,
  pg_temp.pl(jsonb_build_array(pg_temp.line('P05-001', 8, '{"trace":{"src":{"file":"cd5100000000000000000000000000b1","row":8}}}')))), '2 another company''s project, record and file');
select pg_temp.blocked(format($q$select public.takeoff_import('51100000-0000-0000-0000-00000000000a', 'pj1', 'estimates/../documents/doc1', 'cd510000000000000000000000000003', 'X', %L)$q$,
  pg_temp.pl(jsonb_build_array(pg_temp.line('P05-001', 8)))), '2 a record path that climbs out');
select pg_temp.blocked(format($q$select public.takeoff_import('51100000-0000-0000-0000-00000000000a', 'pj1', 'invoices/inv1', 'cd510000000000000000000000000001', 'X', %L)$q$,
  pg_temp.pl(jsonb_build_array(pg_temp.line('P05-001', 8)))), '2 a record outside Estimates & Proposals / Plans & Documents');
-- a priced takeoff on the non-money Plans & Documents record (would show prices to field staff)
select pg_temp.blocked(format($q$select public.takeoff_import('51100000-0000-0000-0000-00000000000a', 'pj1', 'documents/doc1', 'cd510000000000000000000000000003', 'X', %L)$q$,
  pg_temp.pl(jsonb_build_array(pg_temp.line('P05-001', 2, '{"trace":{"src":{"file":"cd510000000000000000000000000003","row":2}}}')))), '2 prices on a Plans & Documents record');
select pg_temp.blocked(format($q$select public.takeoff_import('51100000-0000-0000-0000-00000000000a', 'pj1', 'documents/doc1', 'cd510000000000000000000000000003', 'X', %L)$q$,
  pg_temp.pl(jsonb_build_array(pg_temp.line('P05-001', 2, '{"rate_cents":null,"confidence":"low","source_note":null,"trace":{"src":{"file":"cd510000000000000000000000000003","row":2}}}')),
    '{"observations":[{"line_hash":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","source_ref":"x","observed_on":"2026-11-02","description":"x","unit_cost":1,"confidence":"low"}]}')), '2 supplier prices from a Plans & Documents record');
-- ===================================================================== 3. never invent; every line has a source
select pg_temp.blocked(format($q$select public.takeoff_import('51100000-0000-0000-0000-00000000000a', 'pj1', 'estimates/est1', 'cd510000000000000000000000000001', 'X', %L)$q$,
  pg_temp.pl(jsonb_build_array(pg_temp.line('P05-001', 8, '{"source_note":null}')))), '3 priced line without a source');
select pg_temp.blocked(format($q$select public.takeoff_import('51100000-0000-0000-0000-00000000000a', 'pj1', 'estimates/est1', 'cd510000000000000000000000000001', 'X', %L)$q$,
  pg_temp.pl(jsonb_build_array(pg_temp.line('P05-001', 8, '{"cost_source":"DB INVOICE"}')))), '3 DB INVOICE without a cost-book item');
select pg_temp.blocked(format($q$select public.takeoff_import('51100000-0000-0000-0000-00000000000a', 'pj1', 'estimates/est1', 'cd510000000000000000000000000001', 'X', %L)$q$,
  pg_temp.pl(jsonb_build_array(pg_temp.line('P05-001', 8, '{"cost_source":"DB INVOICE","trace":{"item_id":"51e00000-0000-0000-0000-00000000000b","src":{"file":"cd510000000000000000000000000001","sheet":"Sheet1","row":8}}}')))), '3 DB INVOICE citing another company''s item');
select pg_temp.blocked(format($q$select public.takeoff_import('51100000-0000-0000-0000-00000000000a', 'pj1', 'estimates/est1', 'cd510000000000000000000000000001', 'X', %L)$q$,
  pg_temp.pl(jsonb_build_array(pg_temp.line('P05-001', 8, '{"qty":null}')))), '3 no quantity but not low confidence');
select pg_temp.blocked(format($q$select public.takeoff_import('51100000-0000-0000-0000-00000000000a', 'pj1', 'estimates/est1', 'cd510000000000000000000000000001', 'X', %L)$q$,
  pg_temp.pl(jsonb_build_array(pg_temp.line('P05-001', 8, '{"trace":{}}')))), '3 a line without a source row');
select pg_temp.blocked(format($q$select public.takeoff_import('51100000-0000-0000-0000-00000000000a', 'pj1', 'estimates/est1', 'cd510000000000000000000000000001', 'X', %L)$q$,
  pg_temp.pl(jsonb_build_array(pg_temp.line('P05-001', 8, '{"trace":{"src":{"file":"cd510000000000000000000000000002","row":8}}}')))), '3 a line citing another file');
select pg_temp.blocked(format($q$select public.takeoff_import('51100000-0000-0000-0000-00000000000a', 'pj1', 'estimates/est1', 'cd510000000000000000000000000001', 'X', %L)$q$,
  pg_temp.pl(jsonb_build_array(pg_temp.line('P05-001', 8, '{"trace":{"src":{"file":"cd510000000000000000000000000001","sheet":"Sheet1"}}}')))), '3 a line without its row or page');
select pg_temp.blocked(format($q$select public.takeoff_import('51100000-0000-0000-0000-00000000000a', 'pj1', 'estimates/est1', 'cd510000000000000000000000000001', 'X', %L)$q$,
  pg_temp.pl(jsonb_build_array(pg_temp.line('P05-001', 8, '{"description":"Account 4111 1111 1111 1111"}')))), '3 C3 text in a line');
select pg_temp.blocked(format($q$select public.takeoff_import('51100000-0000-0000-0000-00000000000a', 'pj1', 'estimates/est1', 'cd510000000000000000000000000001', 'X', %L)$q$,
  pg_temp.pl('[]')), '3 an import with no lines that isn''t a reference');
select pg_temp.blocked(format($q$select public.takeoff_import('51100000-0000-0000-0000-00000000000a', 'pj1', 'estimates/est2', 'cd510000000000000000000000000002', 'X', %L)$q$,
  pg_temp.pl(jsonb_build_array(pg_temp.line('P05-001', 8, '{"trace":{"src":{"file":"cd510000000000000000000000000002","page":1}}}')), '{"reference":true}')), '3 a reference import with lines');
select pg_temp.blocked(format($q$select public.takeoff_import('51100000-0000-0000-0000-00000000000a', 'pj1', 'estimates/est1', 'cd510000000000000000000000000001', 'X', %L)$q$,
  pg_temp.pl((select jsonb_agg(pg_temp.line('P05-' || lpad(g::text, 4, '0'), g + 1)) from generate_series(1, 3001) g))), '3 more than 3,000 lines');
select pg_temp.blocked(format($q$select public.takeoff_import('51100000-0000-0000-0000-00000000000a', 'pj1', 'estimates/est1', 'cd510000000000000000000000000001', '  ', %L)$q$,
  pg_temp.pl(jsonb_build_array(pg_temp.line('P05-001', 8)))), '3 no estimate name');
reset role;
select pg_temp.check(pg_temp.n($q$public.takeoffs where company_id = '51100000-0000-0000-0000-00000000000a'$q$) = 0 and pg_temp.n($q$public.cost_observations where company_id = '51100000-0000-0000-0000-00000000000a'$q$) = 0, '3 a refused import left rows behind');
select pg_temp.check((select not (data ? 'takeoffId') from public.hub_docs where path = 'projects/pj1/estimates/est1'), '3 a refused import linked the record');

-- the source can't be faked by a signed-in person writing the table directly
set role authenticated; select pg_temp.login('51000000-0000-0000-0000-0000000000a2');
select pg_temp.blocked($q$insert into public.takeoffs (company_id, project_ref, name, source) values ('51100000-0000-0000-0000-00000000000a', 'pj1', 'Fake', 'upload')$q$, '3 source column written directly');
select pg_temp.allowed($q$select set_config('estimator.upload', 'on', false); insert into public.takeoffs (company_id, project_ref, name) values ('51100000-0000-0000-0000-00000000000a', 'pj1', 'Fake')$q$, '3 money person cannot make an ordinary estimate');
select set_config('estimator.upload', '', false);
reset role;
select pg_temp.check((select bool_and(source = 'app') from public.takeoffs where name = 'Fake'), '3 a person''s own estimate got a source other than app');
delete from public.takeoffs where name = 'Fake';

-- ===================================================================== 4. good imports (office, owner, admin)
set role authenticated; select pg_temp.login('51000000-0000-0000-0000-0000000000a2');
select pg_temp.allowed(format($q$insert into pg_temp.ids select 't1', (public.takeoff_import('51100000-0000-0000-0000-00000000000a', 'pj1', 'estimates/est1', 'cd510000000000000000000000000001', 'Made-up lumber quote', %L)->>'takeoff')::uuid$q$,
  pg_temp.pl(jsonb_build_array(
    pg_temp.line('P05-001', 8),
    pg_temp.line('P05-002', 9, '{"description":"OSB 7/16 sheathing","qty":60,"rate_cents":2000,"cost_source":"DB INVOICE","confidence":"low","trace":{"item_id":"51e00000-0000-0000-0000-00000000000a","flags":["total_mismatch"],"src":{"file":"cd510000000000000000000000000001","sheet":"Sheet1","row":9}}}'),
    pg_temp.line('P05-003', 10, '{"description":"Made-up hanger","qty":40,"rate_cents":null,"source_note":null,"confidence":"low","note":"Needs input: no price in the file"}')),
    '{"notes":[{"kind":"exclusion","pkg":"ALL","body":"Delivery — Paid by Owner (Sheet1 row 14)"}],
      "markups":{"tax_rate":0.0625},
      "observations":[
        {"item_id":null,"description":"Made-up 2x4x16 stud","qty":120,"unit":"EA","unit_cost":9.5,"line_total":1140,"observed_on":"2026-11-02","vendor":"Made-Up Lumber","source_ref":"upload:cd510000000000000000000000000001 Sheet1 row 8","line_no":8,"line_hash":"1111111111111111111111111111111111111111111111111111111111111111","confidence":"medium","match_note":"From an uploaded quote"},
        {"item_id":"51e00000-0000-0000-0000-00000000000b","description":"OSB 7/16 sheathing","qty":60,"unit":"EA","unit_cost":20,"observed_on":"2026-11-02","vendor":"Made-Up Lumber","source_ref":"upload:cd510000000000000000000000000001 Sheet1 row 9","line_no":9,"line_hash":"2222222222222222222222222222222222222222222222222222222222222222","confidence":"low","match_note":"From an uploaded quote"},
        {"description":"Framing labor","qty":1,"unit":"LS","unit_cost":5000,"observed_on":"2026-11-02","vendor":"EAS Framing","source_ref":"upload:x","line_no":11,"line_hash":"3333333333333333333333333333333333333333333333333333333333333333","confidence":"low"}]}')), '4 office cannot import a priced quote');
reset role;
select pg_temp.check((select t.source = 'upload' and t.status = 'pm_review' and t.name = 'Made-up lumber quote' and t.tax_rate = 0.0625
                        and t.facts->'import'->>'file' = 'cd510000000000000000000000000001' and t.facts->'import'->>'record' = 'estimates/est1'
                        and t.facts->'import'->>'by' = 'Nicole Office' and (t.facts->'import'->>'rows')::int = 3 and t.plan_file_ids = '{}'
                        and t.created_by = '51000000-0000-0000-0000-0000000000a2'
                      from public.takeoffs t where t.id = pg_temp.id('t1')), '4 the imported estimate is wrong');
select pg_temp.check((select count(*) = 3 and sum(total_cents) = 114000 + 120000 from public.takeoff_lines where takeoff_id = pg_temp.id('t1')), '4 lines or totals wrong');
select pg_temp.check((select count(*) = 1 from public.takeoff_notes where takeoff_id = pg_temp.id('t1') and kind = 'exclusion'), '4 exclusion note missing');
select pg_temp.check((select data->>'takeoffId' = pg_temp.id('t1')::text from public.hub_docs where path = 'projects/pj1/estimates/est1'), '4 the record does not link the estimate');
-- supplier prices: pending quotes (never accepted), another company's item dropped, our own crew skipped
select pg_temp.check((select count(*) = 2 and bool_and(status = 'pending' and source_kind = 'quote' and project_ref = 'pj1') and bool_and(item_id is null)
                      from public.cost_observations where company_id = '51100000-0000-0000-0000-00000000000a'), '4 quote prices wrong (pending, no foreign item, no EAS Framing)');
select pg_temp.check(not exists (select 1 from public.cost_observations where vendor ~* 'eas'), '4 EAS Framing (our payroll crew) went in as a supplier price');
-- the same file again: a NEW estimate (the first is untouched); the same quote lines aren't queued twice
set role authenticated; select pg_temp.login('51000000-0000-0000-0000-0000000000a1');
select pg_temp.allowed(format($q$insert into pg_temp.ids select 't2', (public.takeoff_import('51100000-0000-0000-0000-00000000000a', 'pj1', 'estimates/est1', 'cd510000000000000000000000000001', 'Again', %L)->>'takeoff')::uuid$q$,
  pg_temp.pl(jsonb_build_array(pg_temp.line('P05-001', 8)), '{"observations":[{"description":"Made-up 2x4x16 stud","unit":"EA","unit_cost":9.5,"observed_on":"2026-11-02","source_ref":"x","line_hash":"1111111111111111111111111111111111111111111111111111111111111111","confidence":"medium"}]}')), '4 owner cannot import');
reset role;
select pg_temp.check(pg_temp.id('t2') <> pg_temp.id('t1') and (select count(*) = 2 from public.cost_observations where company_id = '51100000-0000-0000-0000-00000000000a'), '4 second import not new, or a quote price queued twice');
-- a delivered estimate stays frozen (its lines can't be changed by anyone)
update public.takeoffs set status = 'delivered' where id = pg_temp.id('t1');
set role authenticated; select pg_temp.login('51000000-0000-0000-0000-0000000000a2');
select pg_temp.blocked(format($q$update public.takeoff_lines set rate_cents = 1 where takeoff_id = %L$q$, pg_temp.id('t1')), '4 lines of a delivered import changed');
reset role;
-- admin: a quantity-only takeoff on Plans & Documents; a PDF kept as a reference on Estimates & Proposals
set role authenticated; select pg_temp.login('51000000-0000-0000-0000-0000000000a5');
select pg_temp.allowed(format($q$insert into pg_temp.ids select 't3', (public.takeoff_import('51100000-0000-0000-0000-00000000000a', 'pj1', 'documents/doc1', 'cd510000000000000000000000000003', 'Quantities', %L)->>'takeoff')::uuid$q$,
  pg_temp.pl(jsonb_build_array(pg_temp.line('P05-001', 2, '{"unit":"LF","qty":420,"rate_cents":null,"source_note":null,"confidence":"low","trace":{"src":{"file":"cd510000000000000000000000000003","sheet":"Takeoff","row":2}}}')))), '4 admin cannot import a quantity-only takeoff');
select pg_temp.allowed($q$insert into pg_temp.ids select 't4', (public.takeoff_import('51100000-0000-0000-0000-00000000000a', 'pj1', 'estimates/est2', 'cd510000000000000000000000000002', 'Window quote (reference)', '{"format":"pdf","reference":true,"lines":[],"notes":[{"kind":"pm_note","pkg":"ALL","body":"Quote kept as a reference: windows.pdf"}]}')->>'takeoff')::uuid$q$, '4 admin cannot keep a PDF as a reference');
reset role;
select pg_temp.check((select plan_file_ids = array['cd510000000000000000000000000003'] and source = 'upload' from public.takeoffs where id = pg_temp.id('t3')), '4 quantity-only estimate wrong');
select pg_temp.check((select plan_file_ids = array['cd510000000000000000000000000002'] and (facts->'import'->>'reference')::boolean from public.takeoffs where id = pg_temp.id('t4')), '4 reference estimate wrong');
select pg_temp.check((select money from public.hub_files where id = 'cd510000000000000000000000000002'), '4 the quote PDF stopped being a money file');

-- ===================================================================== 5. who reads the imported estimates
set role authenticated; select pg_temp.login('51000000-0000-0000-0000-0000000000a4');
select pg_temp.check(pg_temp.n('public.takeoffs') = 4, '5 money field cannot read the imported estimates');
reset role;
do $$ declare u uuid; begin
  foreach u in array array['51000000-0000-0000-0000-0000000000a3', '51000000-0000-0000-0000-0000000000a7', '51000000-0000-0000-0000-0000000000a8', '51000000-0000-0000-0000-0000000000b1']::uuid[] loop
    perform pg_temp.login(u);
    set local role authenticated;
    if pg_temp.n('public.takeoffs') > 0 or pg_temp.n('public.takeoff_lines') > 0 then insert into pg_temp.failures values ('5 reads imported estimates without the money switch: ' || u); end if;
    reset role;
  end loop;
end $$;

-- ===================================================================== 6. remembered mappings
set role authenticated; select pg_temp.login('51000000-0000-0000-0000-0000000000a2');
select pg_temp.allowed($q$insert into pg_temp.ids select 'm1', public.takeoff_import_map_save('51100000-0000-0000-0000-00000000000a', '0123456789abcdef', 'Made-Up Lumber quotes',
  '{"header_row":6,"cols":{"code":1,"description":2,"qty":3,"unit":4,"price":5,"price_uom":6,"total":7},"default_div":"06","basis":"material","vendor":"Made-Up Lumber","label":"Made-Up Lumber quotes","sheet":"Sheet1"}')$q$, '6 office cannot save a mapping');
select pg_temp.check(public.takeoff_import_map_save('51100000-0000-0000-0000-00000000000a', '0123456789abcdef', 'Made-Up Lumber quotes',
  '{"header_row":7,"cols":{"description":2,"qty":3}}') = pg_temp.id('m1'), '6 saving the same source again made a second mapping');
select pg_temp.blocked($q$select public.takeoff_import_map_save('51100000-0000-0000-0000-00000000000a', '0123456789abcdef', 'x', '{"header_row":1,"cols":{"description":999}}')$q$, '6 a column past 200');
select pg_temp.blocked($q$select public.takeoff_import_map_save('51100000-0000-0000-0000-00000000000a', '0123456789abcdef', 'x', '{"header_row":1,"cols":{"description":1},"evil":true}')$q$, '6 an unknown mapping key');
select pg_temp.blocked($q$select public.takeoff_import_map_save('51100000-0000-0000-0000-00000000000a', 'not-a-signature', 'x', '{"header_row":1,"cols":{"description":1}}')$q$, '6 a bad signature');
select pg_temp.blocked($q$select public.takeoff_import_map_save('51100000-0000-0000-0000-00000000000a', '0123456789abcdef', 'Acct 123-45-6789', '{"header_row":1,"cols":{"description":1}}')$q$, '6 C3 in the label');
select pg_temp.blocked($q$select public.takeoff_import_map_save('51100000-0000-0000-0000-00000000000b', '0123456789abcdef', 'x', '{"header_row":1,"cols":{"description":1}}')$q$, '6 saves a mapping for another company');
select pg_temp.blocked($q$insert into public.takeoff_import_maps (company_id, signature, mapping) values ('51100000-0000-0000-0000-00000000000a', '0123456789abcdee', '{}')$q$, '6 writes the mappings table directly');
reset role;
do $$ declare u uuid; begin
  foreach u in array array['51000000-0000-0000-0000-0000000000a3', '51000000-0000-0000-0000-0000000000a4', '51000000-0000-0000-0000-0000000000a7',
                           '51000000-0000-0000-0000-0000000000a8', '51000000-0000-0000-0000-0000000000b1']::uuid[] loop
    perform pg_temp.login(u);
    set local role authenticated;
    perform pg_temp.blocked($q$select public.takeoff_import_map_save('51100000-0000-0000-0000-00000000000a', 'fedcba9876543210', 'x', '{"header_row":1,"cols":{"description":1}}')$q$, '6 saves a mapping without being owner/admin/office: ' || u);
    perform pg_temp.blocked(format($q$select public.takeoff_import_map_delete(%L)$q$, pg_temp.id('m1')), '6 deletes a mapping without being owner/admin/office: ' || u);
    reset role;
  end loop;
end $$;
set role authenticated; select pg_temp.login('51000000-0000-0000-0000-0000000000a4');
select pg_temp.check(pg_temp.n('public.takeoff_import_maps') = 1, '6 money field cannot read the mappings');
reset role;
do $$ declare u uuid; begin
  foreach u in array array['51000000-0000-0000-0000-0000000000a3', '51000000-0000-0000-0000-0000000000a7', '51000000-0000-0000-0000-0000000000a8', '51000000-0000-0000-0000-0000000000b1']::uuid[] loop
    perform pg_temp.login(u);
    set local role authenticated;
    if pg_temp.n('public.takeoff_import_maps') > 0 then insert into pg_temp.failures values ('6 reads mappings without the money switch: ' || u); end if;
    reset role;
  end loop;
end $$;
set role anon; select pg_temp.login(null);
select pg_temp.check(pg_temp.n('public.takeoff_import_maps') <= 0, '6 signed out reads mappings');
select pg_temp.blocked(format($q$select public.takeoff_import_map_delete(%L)$q$, pg_temp.id('m1')), '6 signed out deletes a mapping');
reset role;
-- an import that used the mapping marks it used; admin deletes it
set role authenticated; select pg_temp.login('51000000-0000-0000-0000-0000000000a1');
select pg_temp.allowed(format($q$select public.takeoff_import('51100000-0000-0000-0000-00000000000a', 'pj1', 'estimates/est1', 'cd510000000000000000000000000001', 'With mapping', %L)$q$,
  pg_temp.pl(jsonb_build_array(pg_temp.line('P05-001', 8)), jsonb_build_object('mapping_id', pg_temp.id('m1')))), '6 import with a mapping refused');
reset role;
select pg_temp.check((select used_at is not null from public.takeoff_import_maps where id = pg_temp.id('m1')), '6 mapping not marked used');
set role authenticated; select pg_temp.login('51000000-0000-0000-0000-0000000000a5');
select pg_temp.allowed(format($q$select public.takeoff_import_map_delete(%L)$q$, pg_temp.id('m1')), '6 admin cannot delete a mapping');
reset role;
select pg_temp.check(pg_temp.n('public.takeoff_import_maps') = 0, '6 mapping not deleted');

-- ---------------------------------------------------------------- report
\o
\pset tuples_only on
select '  HOLE: ' || why from pg_temp.failures;
select case when count(*) = 0 then 'takeoff_import: all attack checks passed' else 'takeoff_import: ' || count(*) || ' HOLE(S)' end from pg_temp.failures;
do $$ begin if exists (select 1 from pg_temp.failures) then raise exception 'takeoff_import attack tests failed'; end if; end $$;
