-- Plans tab + AI takeoff queue (0044, owner approvals 2026-12-09; DATA-MAP §8ai). Attack cases first.
-- Cast on company A, project J (hub ref pj1): owner o, office f, field d (on J, no money switch), field m (on J, money
-- switch on), field e (not on J). Guests on J: architect a and sub s (each a portal with Plans & Documents → the plan
-- PDF is shared with them), client c (guest, no portal: nothing shared). Company B: owner z, its own project and sync key.
-- Run by scripts/test-db.sh (fails before 0044 exists).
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
grant execute on all functions in schema pg_temp to anon, authenticated, service_role;
\o /dev/null

-- ---------- fixture ----------
insert into auth.users (id, email) values
 ('44000000-0000-0000-0000-0000000000a1','o@p44.test'), ('44000000-0000-0000-0000-0000000000a2','f@p44.test'),
 ('44000000-0000-0000-0000-0000000000a3','d@p44.test'), ('44000000-0000-0000-0000-0000000000a4','m@p44.test'),
 ('44000000-0000-0000-0000-0000000000a5','e@p44.test'), ('44000000-0000-0000-0000-0000000000a6','a@p44.test'),
 ('44000000-0000-0000-0000-0000000000a7','s@p44.test'), ('44000000-0000-0000-0000-0000000000a8','c@p44.test'),
 ('44000000-0000-0000-0000-0000000000b1','z@p44.test');
update public.profiles set full_name = 'Nicole Office' where id = '44000000-0000-0000-0000-0000000000a2';
insert into public.companies (id, name) values ('44100000-0000-0000-0000-00000000000a','PlanCo'), ('44100000-0000-0000-0000-00000000000b','OtherCo');
insert into private.hub_settings (company_id, mode) values ('44100000-0000-0000-0000-00000000000a','live'), ('44100000-0000-0000-0000-00000000000b','live');
insert into public.company_members (company_id, user_id, role, money) values
 ('44100000-0000-0000-0000-00000000000a','44000000-0000-0000-0000-0000000000a1','owner', false),
 ('44100000-0000-0000-0000-00000000000a','44000000-0000-0000-0000-0000000000a2','office', false),
 ('44100000-0000-0000-0000-00000000000a','44000000-0000-0000-0000-0000000000a3','field', false),
 ('44100000-0000-0000-0000-00000000000a','44000000-0000-0000-0000-0000000000a4','field', true),
 ('44100000-0000-0000-0000-00000000000a','44000000-0000-0000-0000-0000000000a5','field', false),
 ('44100000-0000-0000-0000-00000000000b','44000000-0000-0000-0000-0000000000b1','owner', false);
insert into public.projects (id, company_id, name, hub_ref) values
 ('44200000-0000-0000-0000-000000000001','44100000-0000-0000-0000-00000000000a','J','pj1'),
 ('44200000-0000-0000-0000-000000000002','44100000-0000-0000-0000-00000000000b','Z','pz1');
insert into public.project_assignments (project_id, user_id, company_id) values
 ('44200000-0000-0000-0000-000000000001','44000000-0000-0000-0000-0000000000a3','44100000-0000-0000-0000-00000000000a'),
 ('44200000-0000-0000-0000-000000000001','44000000-0000-0000-0000-0000000000a4','44100000-0000-0000-0000-00000000000a');
insert into public.project_guests (project_id, user_id, company_id, role, org_name) values
 ('44200000-0000-0000-0000-000000000001','44000000-0000-0000-0000-0000000000a8','44100000-0000-0000-0000-00000000000a','client', null);
insert into private.hub_sync_keys (company_id, key_hash) values
 ('44100000-0000-0000-0000-00000000000a', encode(extensions.digest('p44-sync-key-a-' || repeat('a', 40), 'sha256'), 'hex')),
 ('44100000-0000-0000-0000-00000000000b', encode(extensions.digest('p44-sync-key-b-' || repeat('b', 40), 'sha256'), 'hex'));
-- documents: current plan set (rev B), old plan set (rev A, superseded), a spec book, a money document with a PDF,
-- an unshared plan set nobody prepared, and company B's plan set
insert into public.hub_docs (company_id, path, parent, doc_id, data, money) values
 ('44100000-0000-0000-0000-00000000000a','projects/pj1','projects','pj1','{"name":"Job One"}', false),
 ('44100000-0000-0000-0000-00000000000a','projects/pj1/documents/setB','projects/pj1/documents','setB',
  '{"title":"Permit set","type":"plans","rev":"B","status":"current","date":"2026-12-01","notes":"internal note","from":"Lee Studio","attachments":[{"id":"cd000000000000000000000000000001","name":"permit-b.pdf","contentType":"application/pdf"}]}', false),
 ('44100000-0000-0000-0000-00000000000a','projects/pj1/documents/setA','projects/pj1/documents','setA',
  '{"title":"Permit set","type":"plans","rev":"A","status":"superseded","date":"2026-10-01","attachments":[{"id":"cd000000000000000000000000000002","name":"permit-a.pdf","contentType":"application/pdf"}]}', false),
 ('44100000-0000-0000-0000-00000000000a','projects/pj1/documents/spec','projects/pj1/documents','spec',
  '{"title":"Spec book","type":"spec","attachments":[{"id":"cd000000000000000000000000000003","name":"spec.pdf","contentType":"application/pdf"}]}', false),
 ('44100000-0000-0000-0000-00000000000a','projects/pj1/documents/mon','projects/pj1/documents','mon',
  '{"title":"Contract","type":"plans","attachments":[{"id":"cd000000000000000000000000000009","name":"contract.pdf","contentType":"application/pdf"}]}', true),
 ('44100000-0000-0000-0000-00000000000b','projects/pz1','projects','pz1','{"name":"Z"}', false),
 ('44100000-0000-0000-0000-00000000000b','projects/pz1/documents/zset','projects/pz1/documents','zset',
  '{"title":"Z set","type":"plans","attachments":[{"id":"cd0000000000000000000000000000b1","name":"z.pdf","contentType":"application/pdf"}]}', false);
insert into public.hub_files (company_id, id, name, content_type, size_bytes, money, stored) values
 ('44100000-0000-0000-0000-00000000000a','cd000000000000000000000000000001','permit-b.pdf','application/pdf',1000,false,true),
 ('44100000-0000-0000-0000-00000000000a','cd000000000000000000000000000002','permit-a.pdf','application/pdf',1000,false,true),
 ('44100000-0000-0000-0000-00000000000a','cd000000000000000000000000000003','spec.pdf','application/pdf',1000,false,true),
 ('44100000-0000-0000-0000-00000000000a','cd000000000000000000000000000004','t.webp','image/webp',10,false,true),
 ('44100000-0000-0000-0000-00000000000a','cd000000000000000000000000000005','p.webp','image/webp',10,false,true),
 ('44100000-0000-0000-0000-00000000000a','cd000000000000000000000000000009','contract.pdf','application/pdf',10,true,true),
 ('44100000-0000-0000-0000-00000000000b','cd0000000000000000000000000000b1','z.pdf','application/pdf',10,false,true);
-- the architect and the sub each get a Portal with Plans & Documents (files), through the normal portal functions
set role authenticated; select pg_temp.login('44000000-0000-0000-0000-0000000000a2');
insert into ids select 'ca', public.contact_save('44100000-0000-0000-0000-00000000000a', null, 'Ari Arch', 'Lee Studio', 'architect', null, 'a@p44.test', null);
insert into ids select 'pa', public.portal_create(pg_temp.id('ca'), '{44200000-0000-0000-0000-000000000001}');
insert into ids select 'cs', public.contact_save('44100000-0000-0000-0000-00000000000a', null, 'Sam Sub', 'Peak Plumbing', 'sub', 'Plumbing', 's@p44.test', null);
insert into ids select 'ps', public.portal_create(pg_temp.id('cs'), '{44200000-0000-0000-0000-000000000001}');
reset role;
insert into public.portal_users (portal_id, user_id, company_id) values
 (pg_temp.id('pa'), '44000000-0000-0000-0000-0000000000a6', '44100000-0000-0000-0000-00000000000a'),
 (pg_temp.id('ps'), '44000000-0000-0000-0000-0000000000a7', '44100000-0000-0000-0000-00000000000a');
delete from public.portal_screens where portal_id in (pg_temp.id('pa'), pg_temp.id('ps')) and screen = 'documents';
insert into public.portal_screens (portal_id, company_id, screen, fields) values
 (pg_temp.id('pa'), '44100000-0000-0000-0000-00000000000a', 'documents', '{files}'),
 (pg_temp.id('ps'), '44100000-0000-0000-0000-00000000000a', 'documents', '{files}');
select private.portal_sync(pg_temp.id('pa'));
select private.portal_sync(pg_temp.id('ps'));
-- sheets of the current set (2 pages) and of the old set (1 page), indexed by the office
set role authenticated; select pg_temp.login('44000000-0000-0000-0000-0000000000a2');
select public.plan_sheets_save('44200000-0000-0000-0000-000000000001', 'setB', 'cd000000000000000000000000000001',
  '[{"page":1,"sheetNo":"A2.1","title":"Floor plan","width":2592,"height":1728,"thumb":"cd000000000000000000000000000004","preview":"cd000000000000000000000000000005"},{"page":2,"sheetNo":"A2.2","width":2592,"height":1728}]');
select public.plan_sheets_save('44200000-0000-0000-0000-000000000001', 'setA', 'cd000000000000000000000000000002', '[{"page":1,"sheetNo":"A2.1","width":2592,"height":1728}]');
reset role;
insert into ids select 's1', id from public.plan_sheets where file_id = 'cd000000000000000000000000000001' and page = 1;
-- the architect's private markup, and a "team" one
set role authenticated; select pg_temp.login('44000000-0000-0000-0000-0000000000a6');
insert into ids select 'mk_a', public.plan_markup_save('44200000-0000-0000-0000-000000000001', null, pg_temp.id('s1'), '[{"t":"cloud","p":[[0.1,0.1],[0.2,0.2]]}]', 'Beam size?', 'mine');
reset role;

-- ===================================================================== 1. plan_hub
-- signed out / outsider / unassigned field / client without the plans shared
set role anon; select pg_temp.login(null);
select pg_temp.blocked($q$select public.plan_hub('44100000-0000-0000-0000-00000000000a', 'pj1')$q$, '1 signed out reads the Plans tab');
reset role;
set role authenticated; select pg_temp.login('44000000-0000-0000-0000-0000000000b1');
select pg_temp.blocked($q$select public.plan_hub('44100000-0000-0000-0000-00000000000a', 'pj1')$q$, '1 other company reads our Plans tab');
select pg_temp.blocked($q$select public.plan_hub('44100000-0000-0000-0000-00000000000a', 'nope')$q$, '1 other company learns which Hub refs we have');
reset role;
set role authenticated; select pg_temp.login('44000000-0000-0000-0000-0000000000a5');
select pg_temp.blocked($q$select public.plan_hub('44100000-0000-0000-0000-00000000000a', 'pj1')$q$, '1 field not on the project reads its Plans tab');
reset role;
set role authenticated; select pg_temp.login('44000000-0000-0000-0000-0000000000a8');
select pg_temp.check((select (j->'sets') = '[]'::jsonb and (j->'sheets') = '[]'::jsonb from (select public.plan_hub('44100000-0000-0000-0000-00000000000a', 'pj1') j) x),
  '1 client without the plans shared sees plan sets or sheets');
select pg_temp.blocked($q$select public.plan_hub('44100000-0000-0000-0000-00000000000a', 'pj1/documents')$q$, '1 bad ref shape accepted');
reset role;
-- staff: field on J sees every set (with the PDFs), current first; money document never listed
set role authenticated; select pg_temp.login('44000000-0000-0000-0000-0000000000a3');
select pg_temp.check((select jsonb_array_length(j->'sheets') = 3 and (j->>'staff')::boolean and (j->>'canUpload')::boolean and not (j->>'canTakeoff')::boolean
                        and j->'sets'->0->>'doc' = 'setB' and (j->'sets'->0->>'current')::boolean and j->'sets'->0->'pdfs'->0->>'id' = 'cd000000000000000000000000000001'
                        and not (j->'sets')::text ~ 'contract' and (j->'sets')::text ~ '"spec"'
                        and not (select bool_or((e->>'current')::boolean) from jsonb_array_elements(j->'sets') e where e->>'doc' = 'setA')
                      from (select public.plan_hub('44100000-0000-0000-0000-00000000000a', 'pj1') j) x), '1 field on the project: wrong Plans tab');
reset role;
set role authenticated; select pg_temp.login('44000000-0000-0000-0000-0000000000a2');
select pg_temp.check((select (j->>'canTakeoff')::boolean from (select public.plan_hub('44100000-0000-0000-0000-00000000000a', 'pj1') j) x), '1 office cannot start a takeoff');
reset role;
-- guests with the plans shared: the shared sets only, title + current, never PDFs, rev, notes or "from"
set role authenticated; select pg_temp.login('44000000-0000-0000-0000-0000000000a7');
select pg_temp.check((select jsonb_array_length(j->'sheets') = 3 and not (j->>'staff')::boolean and not (j->>'canUpload')::boolean
                        and not (j->>'canTakeoff')::boolean and jsonb_array_length(j->'sets') = 2
                        and not (j->'sets')::text ~ 'pdfs|internal note|Lee Studio|"rev"|spec|permit-b'
                      from (select public.plan_hub('44100000-0000-0000-0000-00000000000a', 'pj1') j) x), '1 sub: wrong shared sets (or sees PDFs / notes / unshared sets)');
-- no guest sees another guest's private markup (the architect's)
select pg_temp.check(public.plan_markups('44200000-0000-0000-0000-000000000001', pg_temp.id('s1')) = '[]'::jsonb, '1 sub sees the architect''s private markup');
select pg_temp.check(public.plan_markup_where(pg_temp.id('mk_a')) is null, '1 sub locates the architect''s private markup');
select pg_temp.blocked(format($q$select public.plan_markup_save('44200000-0000-0000-0000-000000000001', %L, %L, '[{"t":"pen","p":[[0.3,0.3],[0.4,0.4]]}]', 'mine now', 'mine')$q$,
  pg_temp.id('mk_a'), pg_temp.id('s1')), '1 sub edits the architect''s markup');
-- the sub can mark up a shared sheet and keep it private
select pg_temp.allowed(format($q$insert into pg_temp.ids select 'mk_s', public.plan_markup_save('44200000-0000-0000-0000-000000000001', null, %L, '[{"t":"arrow","p":[[0.5,0.5],[0.6,0.6]]}]', 'Pipe here?', 'mine')$q$, pg_temp.id('s1')), '1 sub cannot mark up a shared sheet');
reset role;
set role authenticated; select pg_temp.login('44000000-0000-0000-0000-0000000000a6');
select pg_temp.check(not (public.plan_markups('44200000-0000-0000-0000-000000000001', pg_temp.id('s1'))::text ~ 'Pipe here'), '1 architect sees the sub''s private markup');
select pg_temp.check(public.plan_markups('44200000-0000-0000-0000-000000000001', pg_temp.id('s1'))::text ~ 'Beam size', '1 architect loses her own markup');
reset role;
-- the office does not see a guest's private markup either (until shared, published or an RFI)
set role authenticated; select pg_temp.login('44000000-0000-0000-0000-0000000000a2');
select pg_temp.check(not (public.plan_markups('44200000-0000-0000-0000-000000000001', pg_temp.id('s1'))::text ~ 'Beam size|Pipe here'), '1 staff sees guests'' private markups');
reset role;
-- a guest's portal stops sharing documents: the sets go away
delete from public.portal_screens where portal_id = pg_temp.id('ps') and screen = 'documents';
select private.portal_sync(pg_temp.id('ps'));
set role authenticated; select pg_temp.login('44000000-0000-0000-0000-0000000000a7');
select pg_temp.check((select (j->'sets') = '[]'::jsonb and (j->'sheets') = '[]'::jsonb from (select public.plan_hub('44100000-0000-0000-0000-00000000000a', 'pj1') j) x), '1 sub keeps plans after the share was removed');
reset role;

-- ===================================================================== 2. starting takeoffs
-- signed out, other company, field (with or without the money switch), guests: refused
set role anon; select pg_temp.login(null);
select pg_temp.blocked($q$select public.takeoff_job_start('44100000-0000-0000-0000-00000000000a', 'pj1', 'setB', 'cd000000000000000000000000000001', null, null, 'X')$q$, '2 signed out queues a takeoff');
reset role;
do $$ declare u uuid; begin
  foreach u in array array['44000000-0000-0000-0000-0000000000b1', '44000000-0000-0000-0000-0000000000a3', '44000000-0000-0000-0000-0000000000a4',
                           '44000000-0000-0000-0000-0000000000a6', '44000000-0000-0000-0000-0000000000a7', '44000000-0000-0000-0000-0000000000a8']::uuid[] loop
    perform pg_temp.login(u);
    set local role authenticated;
    perform pg_temp.blocked($q$select public.takeoff_job_start('44100000-0000-0000-0000-00000000000a', 'pj1', 'setB', 'cd000000000000000000000000000001', null, null, 'X')$q$,
      '2 queues a takeoff without being owner/admin/office: ' || u);
    reset role;
  end loop;
end $$;
-- office: bad inputs refused (another company's PDF, a money PDF, a PDF on another document, a spec without its PDF, no name, C3)
set role authenticated; select pg_temp.login('44000000-0000-0000-0000-0000000000a2');
select pg_temp.blocked($q$select public.takeoff_job_start('44100000-0000-0000-0000-00000000000b', 'pz1', 'zset', 'cd0000000000000000000000000000b1', null, null, 'X')$q$, '2 office queues in another company');
select pg_temp.blocked($q$select public.takeoff_job_start('44100000-0000-0000-0000-00000000000a', 'pj1', 'zset', 'cd0000000000000000000000000000b1', null, null, 'X')$q$, '2 another company''s plan set');
select pg_temp.blocked($q$select public.takeoff_job_start('44100000-0000-0000-0000-00000000000a', 'pj1', 'mon', 'cd000000000000000000000000000009', null, null, 'X')$q$, '2 a money document as the plan set');
select pg_temp.blocked($q$select public.takeoff_job_start('44100000-0000-0000-0000-00000000000a', 'pj1', 'setA', 'cd000000000000000000000000000001', null, null, 'X')$q$, '2 a PDF from another document');
select pg_temp.blocked($q$select public.takeoff_job_start('44100000-0000-0000-0000-00000000000a', 'pj1', 'setB', 'cd000000000000000000000000000001', 'spec', null, 'X')$q$, '2 a spec book without its PDF');
select pg_temp.blocked($q$select public.takeoff_job_start('44100000-0000-0000-0000-00000000000a', 'pj1', 'setB', 'cd000000000000000000000000000001', null, null, '  ')$q$, '2 no estimate name');
select pg_temp.blocked($q$select public.takeoff_job_start('44100000-0000-0000-0000-00000000000a', 'pj1', 'setB', 'cd000000000000000000000000000001', null, null, 'Acct 123-45-6789')$q$, '2 C3 in the name');
-- a good one, then the same plan set again (refused), then the caps
select pg_temp.allowed($q$insert into pg_temp.ids select 'j1', public.takeoff_job_start('44100000-0000-0000-0000-00000000000a', 'pj1', 'setB', 'cd000000000000000000000000000001', 'spec', 'cd000000000000000000000000000003', 'Job One AI takeoff')$q$, '2 office cannot queue a takeoff');
select pg_temp.blocked($q$select public.takeoff_job_start('44100000-0000-0000-0000-00000000000a', 'pj1', 'setB', 'cd000000000000000000000000000001', null, null, 'Again')$q$, '2 the same plan set queued twice');
select pg_temp.check((select started_by_name = 'Nicole Office' and status = 'queued' from public.takeoff_jobs where id = pg_temp.id('j1')), '2 job not queued with who started it');
select pg_temp.allowed($q$insert into pg_temp.ids select 'j2', public.takeoff_job_start('44100000-0000-0000-0000-00000000000a', 'pj1', 'setA', 'cd000000000000000000000000000002', null, null, 'Old set')$q$, '2 second job refused');
select pg_temp.allowed($q$insert into pg_temp.ids select 'j3', public.takeoff_job_start('44100000-0000-0000-0000-00000000000a', 'pj1', 'spec', 'cd000000000000000000000000000003', null, null, 'Spec only')$q$, '2 third job refused');
reset role;
-- a fourth active job is over the cap (needs another PDF on the project)
insert into public.hub_docs (company_id, path, parent, doc_id, data, money) values ('44100000-0000-0000-0000-00000000000a','projects/pj1/documents/set4','projects/pj1/documents','set4',
  '{"title":"Site","type":"plans","attachments":[{"id":"cd000000000000000000000000000006","name":"site.pdf","contentType":"application/pdf"}]}', false);
insert into public.hub_files (company_id, id, name, content_type, size_bytes, money, stored) values ('44100000-0000-0000-0000-00000000000a','cd000000000000000000000000000006','site.pdf','application/pdf',10,false,true);
set role authenticated; select pg_temp.login('44000000-0000-0000-0000-0000000000a1');
select pg_temp.blocked($q$select public.takeoff_job_start('44100000-0000-0000-0000-00000000000a', 'pj1', 'set4', 'cd000000000000000000000000000006', null, null, 'Four')$q$, '2 more than 3 waiting takeoffs');
-- cancel: only managers, only a waiting job
select pg_temp.allowed(format($q$select public.takeoff_job_cancel(%L)$q$, pg_temp.id('j3')), '2 owner cannot cancel a waiting takeoff');
reset role;
set role authenticated; select pg_temp.login('44000000-0000-0000-0000-0000000000a4');
select pg_temp.blocked(format($q$select public.takeoff_job_cancel(%L)$q$, pg_temp.id('j2')), '2 field (money) cancels a takeoff');
reset role;
set role authenticated; select pg_temp.login('44000000-0000-0000-0000-0000000000b1');
select pg_temp.blocked(format($q$select public.takeoff_job_cancel(%L)$q$, pg_temp.id('j2')), '2 other company cancels our takeoff');
reset role;
-- nobody writes the table directly
set role authenticated; select pg_temp.login('44000000-0000-0000-0000-0000000000a1');
select pg_temp.blocked($q$insert into public.takeoff_jobs (company_id, project_id, project_ref, name, plan_doc, plan_file) values ('44100000-0000-0000-0000-00000000000a','44200000-0000-0000-0000-000000000001','pj1','X','setB','cd000000000000000000000000000001')$q$, '2 owner inserts a job directly');
do $$ declare n int; begin
  update public.takeoff_jobs set status = 'done' where company_id = '44100000-0000-0000-0000-00000000000a'; get diagnostics n = row_count;
  if n > 0 then insert into pg_temp.failures values ('2 owner marks a job done directly'); end if;
exception when others then null; end $$;
reset role;

-- ===================================================================== 3. who reads the jobs
set role authenticated; select pg_temp.login('44000000-0000-0000-0000-0000000000a4');   -- field with the money switch: reads
select pg_temp.check(pg_temp.n('public.takeoff_jobs') = 3, '3 money field cannot read the jobs');
reset role;
do $$ declare u uuid; begin
  foreach u in array array['44000000-0000-0000-0000-0000000000a3', '44000000-0000-0000-0000-0000000000a6', '44000000-0000-0000-0000-0000000000a7',
                           '44000000-0000-0000-0000-0000000000a8', '44000000-0000-0000-0000-0000000000b1']::uuid[] loop
    perform pg_temp.login(u);
    set local role authenticated;
    if pg_temp.n('public.takeoff_jobs') > 0 then insert into pg_temp.failures values ('3 reads takeoff jobs without the money switch: ' || u); end if;
    reset role;
  end loop;
end $$;
set role anon; select pg_temp.login(null);
select pg_temp.check(pg_temp.n('public.takeoff_jobs') <= 0, '3 signed out reads takeoff jobs');
reset role;

-- ===================================================================== 4. the worker (sync key)
set role anon; select pg_temp.login(null);
select pg_temp.key(null) \g /dev/null
select pg_temp.blocked($q$select public.takeoff_sync_next()$q$, '4 next job without the sync key');
select pg_temp.blocked($q$select public.takeoff_sync_book()$q$, '4 cost book without the sync key');
select pg_temp.key('p44-sync-key-a-' || repeat('x', 40)) \g /dev/null
select pg_temp.blocked($q$select public.takeoff_sync_next()$q$, '4 next job with a wrong key');
-- company B's key: nothing of ours
select pg_temp.key('p44-sync-key-b-' || repeat('b', 40)) \g /dev/null
select pg_temp.check(public.takeoff_sync_next() is null, '4 company B''s key claims our job');
select pg_temp.blocked(format($q$select public.takeoff_sync_finish(%L, '{"lines":[{"line_id":"P05-001","csi":"06 11 00","description":"x","qty":1,"unit":"LS","confidence":"low","ask_sub":true,"ask_sub_trade":"Framing","ask_sub_question":"?"}]}')$q$, pg_temp.id('j1')), '4 company B finishes our job');
select pg_temp.blocked(format($q$select public.takeoff_sync_fail(%L, 'x')$q$, pg_temp.id('j1')), '4 company B fails our job');
reset role;
-- signed-in staff can't act as the worker
select pg_temp.key(null) \g /dev/null
set role authenticated; select pg_temp.login('44000000-0000-0000-0000-0000000000a1');
select pg_temp.blocked($q$select public.takeoff_sync_next()$q$, '4 owner claims a job without the sync key');
select pg_temp.blocked($q$select public.takeoff_push_claim()$q$, '4 owner reads push notices');
reset role;
set role anon;
select pg_temp.blocked($q$select public.takeoff_push_claim()$q$, '4 anon reads push notices');
-- our key: claims the oldest waiting job (j1), with the plan set and spec
select pg_temp.key('p44-sync-key-a-' || repeat('a', 40)) \g /dev/null
create temp table nx as select public.takeoff_sync_next() j;
reset role;
select pg_temp.check((select j->>'id' = pg_temp.id('j1')::text and j->'plan'->>'file' = 'cd000000000000000000000000000001' and j->'spec'->>'file' = 'cd000000000000000000000000000003'
                       and j->>'project_name' = 'Job One' from nx), '4 next job is not j1 with its files');
select pg_temp.check((select status = 'running' and attempts = 1 from public.takeoff_jobs where id = pg_temp.id('j1')), '4 j1 not running');
set role anon;
select pg_temp.allowed(format($q$select public.takeoff_sync_progress(%L, 'P05 framing')$q$, pg_temp.id('j1')), '4 progress refused');
-- the "never invent" rules
select pg_temp.blocked(format($q$select public.takeoff_sync_finish(%L, '{"lines":[{"line_id":"P05-001","csi":"06 11 00","description":"Studs","qty":100,"unit":"EA","rate_cents":985,"cost_source":"DB INVOICE","confidence":"high","basis":"material"}]}')$q$, pg_temp.id('j1')), '4 priced line without a source');
select pg_temp.blocked(format($q$select public.takeoff_sync_finish(%L, '{"lines":[{"line_id":"P05-001","csi":"06 11 00","description":"Studs","qty":100,"unit":"EA","rate_cents":985,"cost_source":"DB INVOICE","confidence":"high","basis":"material","source_note":"Cost book median $9.85"}]}')$q$, pg_temp.id('j1')), '4 DB INVOICE line without a cost-book item');
select pg_temp.blocked(format($q$select public.takeoff_sync_finish(%L, '{"lines":[{"line_id":"P05-001","csi":"06 11 00","description":"Studs","qty":100,"unit":"EA","rate_cents":985,"cost_source":"DB INVOICE","confidence":"high","basis":"material","source_note":"Cost book median $9.85","trace":{"item_id":"44e00000-0000-0000-0000-00000000000b"}}]}')$q$, pg_temp.id('j1')), '4 DB INVOICE line citing another company''s item');
select pg_temp.blocked(format($q$select public.takeoff_sync_finish(%L, '{"lines":[{"line_id":"P03-001","csi":"03 30 00","description":"Footings","unit":"CY","confidence":"med","cost_source":"ALLOWANCE"}]}')$q$, pg_temp.id('j1')), '4 Needs-input line not low confidence');
select pg_temp.blocked(format($q$select public.takeoff_sync_finish(%L, '{"lines":[{"line_id":"P03-001","csi":"03 30 00","description":"Footings","unit":"CY","confidence":"low","cost_source":"ALLOWANCE"}]}')$q$, pg_temp.id('j1')), '4 low-confidence line without an RFI or Ask subs');
select pg_temp.blocked(format($q$select public.takeoff_sync_finish(%L, '{"lines":[{"line_id":"P03-001","csi":"03 30 00","description":"Footings","unit":"CY","confidence":"low","ask_sub":true}]}')$q$, pg_temp.id('j1')), '4 Ask-subs line without trade or question');
select pg_temp.blocked(format($q$select public.takeoff_sync_finish(%L, '{"lines":[{"line_id":"P05-001","csi":"06 11 00","description":"Account 4111 1111 1111 1111","qty":1,"unit":"LS","confidence":"low","ask_sub":true,"ask_sub_trade":"x","ask_sub_question":"y"}]}')$q$, pg_temp.id('j1')), '4 C3 text in a line');
select pg_temp.blocked(format($q$select public.takeoff_sync_finish(%L, '{"lines":[]}')$q$, pg_temp.id('j1')), '4 empty result');
reset role;
select pg_temp.check((select status = 'running' from public.takeoff_jobs where id = pg_temp.id('j1')) and pg_temp.n($q$public.takeoffs where source = 'takeoff'$q$) = 0, '4 a refused result left an estimate behind');
-- a good result: a cost-book line, a Needs-input line with an RFI note, an Ask-subs allowance
insert into public.cost_items (id, company_id, div, category, name, name_key, unit) values
 ('44e00000-0000-0000-0000-00000000000a', '44100000-0000-0000-0000-00000000000a', '06', 'Lumber', '2x6x16 SPF #2', '2x6x16 spf #2', 'EA'),
 ('44e00000-0000-0000-0000-00000000000b', '44100000-0000-0000-0000-00000000000b', '06', 'Lumber', '2x6x16 SPF #2', '2x6x16 spf #2', 'EA');
set role anon;
select pg_temp.check((select jsonb_array_length(public.takeoff_sync_book()) = 1 and public.takeoff_sync_book()::text ~ '44e00000-0000-0000-0000-00000000000a'), '4 cost book is not just ours');
select pg_temp.allowed(format($q$select public.takeoff_sync_finish(%L, '{"plan_set_label":"Permit set rev B","summary":{"drafts":2,"sheets":2},
  "lines":[{"line_id":"P05-001","csi":"06 11 00","category":"Framing","description":"2x6 studs","qty":100,"unit":"EA","rate_cents":985,"cost_source":"DB INVOICE","confidence":"high","basis":"material","plan_ref":"A2.1 p.1","takeoff_math":"40 LF wall / 16in oc","source_note":"Cost book 2x6x16 SPF #2 median $9.85 (5 prices, 2026-11)","trace":{"item_id":"44e00000-0000-0000-0000-00000000000a"}},
           {"line_id":"P03-001","csi":"03 30 00","category":"Concrete","description":"Footings (Needs input: footing schedule unreadable)","unit":"CY","confidence":"low","cost_source":"ALLOWANCE","plan_ref":"S1.1 p.4"},
           {"line_id":"P09-001","csi":"22 00 00","category":"Plumbing","description":"Plumbing rough-in allowance","qty":1,"unit":"LS","rate_cents":1500000,"cost_source":"ALLOWANCE","confidence":"low","basis":"allowance","source_note":"ALLOWANCE | Appel plumbing rough-in scaled by fixture count","ask_sub":true,"ask_sub_trade":"Plumbing","ask_sub_question":"Price rough-in for 3 baths per P1.1?"}],
  "notes":[{"kind":"rfi","pkg":"P03","label":"RFI-1","body":"Footing schedule on S1.1 is unreadable; send a clean copy.","line_ids":["P03-001"]}]}')$q$, pg_temp.id('j1')), '4 a good result is refused');
reset role;
select pg_temp.check((select j.status = 'done' and j.takeoff_id is not null and (j.summary->>'lines')::int = 3 and (j.summary->>'low')::int = 2
                        and (j.summary->>'needs_input')::int = 1 and (j.summary->>'ask_subs')::int = 1 and (j.summary->>'rfis')::int = 1 and (j.summary->>'drafts')::int = 2
                        and t.source = 'takeoff' and t.status = 'pm_review' and t.company_id = j.company_id and t.project_ref = 'pj1'
                        and t.plan_file_ids = array['cd000000000000000000000000000001', 'cd000000000000000000000000000003']
                      from public.takeoff_jobs j join public.takeoffs t on t.id = j.takeoff_id where j.id = pg_temp.id('j1')), '4 finished job / estimate is wrong');
select pg_temp.check((select total_cents = 98500 from public.takeoff_lines where line_id = 'P05-001' and takeoff_id = (select takeoff_id from public.takeoff_jobs where id = pg_temp.id('j1'))), '4 line total not computed by the database');
-- a finished job can't be finished, failed or moved again
set role anon;
select pg_temp.blocked(format($q$select public.takeoff_sync_fail(%L, 'x')$q$, pg_temp.id('j1')), '4 a done job failed again');
select pg_temp.blocked(format($q$select public.takeoff_sync_progress(%L, 'x')$q$, pg_temp.id('j1')), '4 progress on a done job');
-- next: j2 (the cancelled j3 is never claimed); fail it
create temp table nx2 as select public.takeoff_sync_next() j;
select pg_temp.allowed(format($q$select public.takeoff_sync_fail(%L, 'Plan set has 400 pages (limit 120)')$q$, pg_temp.id('j2')), '4 fail refused');
select pg_temp.check(public.takeoff_sync_next() is null, '4 a cancelled job was claimed');
reset role;
select pg_temp.check((select j->>'id' = pg_temp.id('j2')::text from nx2), '4 second claim is not j2');
-- results: only money people read the estimate the worker made
set role authenticated; select pg_temp.login('44000000-0000-0000-0000-0000000000a3');
select pg_temp.check(pg_temp.n($q$public.takeoff_lines$q$) <= 0 and pg_temp.n($q$public.takeoffs$q$) <= 0, '4 field without money reads the AI takeoff');
reset role;
set role authenticated; select pg_temp.login('44000000-0000-0000-0000-0000000000a7');
select pg_temp.check(pg_temp.n($q$public.takeoff_lines$q$) <= 0 and pg_temp.n($q$public.takeoff_notes$q$) <= 0, '4 sub reads the AI takeoff');
reset role;
set role authenticated; select pg_temp.login('44000000-0000-0000-0000-0000000000b1');
select pg_temp.check(pg_temp.n($q$public.takeoff_lines$q$) <= 0, '4 other company reads the AI takeoff');
reset role;
set role authenticated; select pg_temp.login('44000000-0000-0000-0000-0000000000a4');
select pg_temp.check(pg_temp.n($q$public.takeoff_lines$q$) = 3, '4 money field cannot read the AI takeoff lines');
reset role;
-- a job left running for over 4 hours is failed on the next call
update public.takeoff_jobs set status = 'running', claimed_at = now() - interval '5 hours', finished_at = null, notified_at = null where id = pg_temp.id('j2');
set role anon;
select public.takeoff_sync_next() \g /dev/null
reset role;
select pg_temp.check((select status = 'failed' and error ~ '4 hours' from public.takeoff_jobs where id = pg_temp.id('j2')), '4 stuck job not failed');

-- ===================================================================== 5. push notice (service role only), once
insert into public.push_subscriptions (user_id, endpoint, p256dh, auth) values
 ('44000000-0000-0000-0000-0000000000a2', 'https://fcm.googleapis.com/fcm/send/p44office', repeat('B', 87), repeat('a', 22));
set role service_role;
create temp table pc as select * from public.takeoff_push_claim();
select pg_temp.check((select count(*) = 2 and bool_and(user_id = '44000000-0000-0000-0000-0000000000a2') from pc), '5 push notices wrong (one per ended job, to who started it)');
select pg_temp.check((select count(*) = 0 from public.takeoff_push_claim()), '5 push notice sent twice');
reset role;
select pg_temp.key(null) \g /dev/null

-- ===================================================================== 6. the "Upload plans" drop zone (owner OK 2026-12-10)
-- The page's own steps, as the office: a new-bid Hub project (hub_write projects/<id>, the "New project" record), the PDF
-- (hub_new_file money:false + hub_file_stored), a Plans & Documents record (hub_write), project_for_hub, takeoff_job_start.
-- No migration: these are the existing functions; the cases below pin the rules the drop zone depends on.
set role authenticated; select pg_temp.login('44000000-0000-0000-0000-0000000000a2');
select pg_temp.allowed($q$select public.hub_write('44100000-0000-0000-0000-00000000000a', 'projects/bid-elm', 'set', '{"name":"Elm St bid","address":"12 Elm St","type":"","lender":"","loanNumber":"","loanAmount":0,"categories":[]}')$q$, '6 office cannot create a new-bid Hub project');
select pg_temp.allowed($q$insert into pg_temp.ids select 'f_ok_' || public.hub_new_file('44100000-0000-0000-0000-00000000000a', 'Elm plans.pdf', 'application/pdf', 1000, false), null$q$, '6 office cannot register a plan PDF');
select pg_temp.allowed($q$insert into pg_temp.ids select 'f_money_' || public.hub_new_file('44100000-0000-0000-0000-00000000000a', 'Elm plans (money).pdf', 'application/pdf', 1000), null$q$, '6 office cannot register a PDF without money:false');
select pg_temp.allowed($q$insert into pg_temp.ids select 'f_unst_' || public.hub_new_file('44100000-0000-0000-0000-00000000000a', 'Elm unsent.pdf', 'application/pdf', 1000, false), null$q$, '6 office cannot register a second PDF');
reset role;
create temp table f6 as select substr(k, 1, strpos(k, '_' || right(k, 32)) - 1) as kind, right(k, 32) as id from pg_temp.ids where k ~ '^f_(ok|money|unst)_[0-9a-f]{32}$';
grant select on f6 to authenticated, anon;
create function pg_temp.f(want text) returns text language sql as $$ select id from pg_temp.f6 where f6.kind = want $$;
grant execute on function pg_temp.f(text) to authenticated, anon;
select pg_temp.check((select count(*) = 3 from f6), '6 setup: the three uploads were not registered');
select pg_temp.check((select not money from public.hub_files where id = pg_temp.f('f_ok')), '6 money:false upload stored as a money file');
select pg_temp.check((select money from public.hub_files where id = pg_temp.f('f_money')), '6 an office upload WITHOUT money:false is not a money file (the page must send money:false)');
-- the bytes "arrived" for two of them (the API's {done} → hub_file_stored, as the uploader)
set role authenticated; select pg_temp.login('44000000-0000-0000-0000-0000000000a2');
select pg_temp.check(public.hub_file_stored('44100000-0000-0000-0000-00000000000a', pg_temp.f('f_ok')), '6 office cannot mark its upload stored');
select pg_temp.check(public.hub_file_stored('44100000-0000-0000-0000-00000000000a', pg_temp.f('f_money')), '6 office cannot mark the money upload stored');
reset role;
set role authenticated; select pg_temp.login('44000000-0000-0000-0000-0000000000a3');
select pg_temp.check(not public.hub_file_stored('44100000-0000-0000-0000-00000000000a', pg_temp.f('f_unst')), '6 field marks the office''s upload stored');
reset role;
-- the Plans & Documents record, exactly what the drop zone writes
set role authenticated; select pg_temp.login('44000000-0000-0000-0000-0000000000a2');
select pg_temp.allowed(format($q$select public.hub_write('44100000-0000-0000-0000-00000000000a', 'projects/bid-elm/documents/dz1', 'set', %L::jsonb)$q$,
  json_build_object('title', 'Elm plans', 'type', 'plans', 'discipline', 'Architectural', 'status', 'current', 'date', '2026-12-10', 'rev', '', 'notes', '',
    'attachments', json_build_array(json_build_object('id', pg_temp.f('f_ok'), 'url', '/_blob/' || pg_temp.f('f_ok'), 'name', 'Elm plans.pdf', 'contentType', 'application/pdf', 'sizeBytes', 1000)))::text),
  '6 office cannot save the plans record');
reset role;
select pg_temp.check((select not money and data->>'type' = 'plans' and data->>'status' = 'current' from public.hub_docs where company_id = '44100000-0000-0000-0000-00000000000a' and path = 'projects/bid-elm/documents/dz1'),
  '6 the drop zone''s plans record is a money record or has the wrong shape');
-- records a page could never make through hub_write (0045 would make an office's money file ordinary once attached), written
-- straight in so the job start itself is pinned: a still-money PDF, a never-stored PDF, another company's PDF
insert into public.hub_docs (company_id, path, parent, doc_id, data, money) values
 ('44100000-0000-0000-0000-00000000000a','projects/bid-elm/documents/dzm','projects/bid-elm/documents','dzm', json_build_object('title','m','type','plans','attachments',json_build_array(json_build_object('id',pg_temp.f('f_money'))))::jsonb, false),
 ('44100000-0000-0000-0000-00000000000a','projects/bid-elm/documents/dzu','projects/bid-elm/documents','dzu', json_build_object('title','u','type','plans','attachments',json_build_array(json_build_object('id',pg_temp.f('f_unst'))))::jsonb, false),
 ('44100000-0000-0000-0000-00000000000a','projects/bid-elm/documents/dzb','projects/bid-elm/documents','dzb', '{"title":"b","type":"plans","attachments":[{"id":"cd0000000000000000000000000000b1"}]}', false);
-- before the website project exists the job is refused (the page then runs project_for_hub and retries the same document)
set role authenticated; select pg_temp.login('44000000-0000-0000-0000-0000000000a2');
select pg_temp.blocked(format($q$select public.takeoff_job_start('44100000-0000-0000-0000-00000000000a', 'bid-elm', 'dz1', %L, null, null, 'Elm AI takeoff')$q$, pg_temp.f('f_ok')), '6 a brand-new Hub project with no website project queued a takeoff');
reset role;
-- field staff (with or without the money switch), guests and another company can't create its website project
do $$ declare u uuid; begin
  foreach u in array array['44000000-0000-0000-0000-0000000000a3', '44000000-0000-0000-0000-0000000000a4', '44000000-0000-0000-0000-0000000000a5',
                           '44000000-0000-0000-0000-0000000000a7', '44000000-0000-0000-0000-0000000000b1']::uuid[] loop
    perform pg_temp.login(u);
    set local role authenticated;
    perform pg_temp.blocked($q$select public.project_for_hub('44100000-0000-0000-0000-00000000000a', 'bid-elm')$q$, '6 project_for_hub run by a non-manager: ' || u);
    reset role;
  end loop;
end $$;
set role anon; select pg_temp.login(null);
select pg_temp.blocked($q$select public.project_for_hub('44100000-0000-0000-0000-00000000000a', 'bid-elm')$q$, '6 signed out runs project_for_hub');
reset role;
select pg_temp.check(not exists (select 1 from public.projects where hub_ref = 'bid-elm'), '6 a refused project_for_hub left a website project behind');
set role authenticated; select pg_temp.login('44000000-0000-0000-0000-0000000000b1');
select pg_temp.blocked($q$select public.project_for_hub('44100000-0000-0000-0000-00000000000b', 'bid-elm')$q$, '6 other company opens our Hub ref under its own company');
reset role;
-- the office: the website project is made (active, named from the Hub), then the same document starts
set role authenticated; select pg_temp.login('44000000-0000-0000-0000-0000000000a2');
select pg_temp.allowed($q$insert into pg_temp.ids select 'pbid', public.project_for_hub('44100000-0000-0000-0000-00000000000a', 'bid-elm')$q$, '6 office cannot set up the new bid''s website project');
reset role;
select pg_temp.check((select status = 'active' and name = 'Elm St bid' and address = '12 Elm St' and company_id = '44100000-0000-0000-0000-00000000000a' from public.projects where id = pg_temp.id('pbid')),
  '6 new bid''s website project is not active with the Hub name and address');
set role authenticated; select pg_temp.login('44000000-0000-0000-0000-0000000000a2');
select pg_temp.blocked(format($q$select public.takeoff_job_start('44100000-0000-0000-0000-00000000000a', 'bid-elm', 'dzm', %L, null, null, 'X')$q$, pg_temp.f('f_money')), '6 a money PDF (uploaded without money:false) started a takeoff');
select pg_temp.blocked(format($q$select public.takeoff_job_start('44100000-0000-0000-0000-00000000000a', 'bid-elm', 'dzu', %L, null, null, 'X')$q$, pg_temp.f('f_unst')), '6 a PDF that never arrived (stored=false) started a takeoff');
select pg_temp.blocked($q$select public.takeoff_job_start('44100000-0000-0000-0000-00000000000a', 'bid-elm', 'dzb', 'cd0000000000000000000000000000b1', null, null, 'X')$q$, '6 another company''s PDF started a takeoff');
select pg_temp.blocked($q$select public.takeoff_job_start('44100000-0000-0000-0000-00000000000a', 'bid-elm', 'setB', 'cd000000000000000000000000000001', null, null, 'X')$q$, '6 another project''s document started a takeoff on the new bid');
select pg_temp.blocked(format($q$select public.takeoff_job_start('44100000-0000-0000-0000-00000000000a', 'pj1', 'dz1', %L, null, null, 'X')$q$, pg_temp.f('f_ok')), '6 the new bid''s document started a takeoff on another project');
select pg_temp.blocked(format($q$select public.takeoff_job_start('44100000-0000-0000-0000-00000000000b', 'bid-elm', 'dz1', %L, null, null, 'X')$q$, pg_temp.f('f_ok')), '6 office started a takeoff in another company');
select pg_temp.allowed(format($q$insert into pg_temp.ids select 'jdz', public.takeoff_job_start('44100000-0000-0000-0000-00000000000a', 'bid-elm', 'dz1', %L, null, null, 'Elm St bid AI takeoff')$q$, pg_temp.f('f_ok')), '6 retry from the same document refused after project_for_hub');
reset role;
select pg_temp.check((select status = 'queued' and project_id = pg_temp.id('pbid') and plan_doc = 'dz1' from public.takeoff_jobs where id = pg_temp.id('jdz')), '6 drop-zone job not queued on the new bid');
-- field crew on the bid can't start one either, even once the website project exists
set role authenticated; select pg_temp.login('44000000-0000-0000-0000-0000000000a4');
select pg_temp.blocked(format($q$select public.takeoff_job_start('44100000-0000-0000-0000-00000000000a', 'bid-elm', 'dz1', %L, null, null, 'X')$q$, pg_temp.f('f_ok')), '6 field (money switch) started a drop-zone takeoff');
reset role;

-- ---------------------------------------------------------------- report
\o
\pset tuples_only on
select '  HOLE: ' || why from pg_temp.failures;
select case when count(*) = 0 then 'plans_takeoff: all attack checks passed' else 'plans_takeoff: ' || count(*) || ' HOLE(S)' end from pg_temp.failures;
do $$ begin if exists (select 1 from pg_temp.failures) then raise exception 'plans_takeoff attack tests failed'; end if; end $$;
