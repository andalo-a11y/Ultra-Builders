-- Change-order costs on Plans & Documents records are money (0023, DATA-MAP §8g). Attack tests first.
-- A field worker without the money switch must not read a document's coAmount through any path (Hub read, live
-- feed, direct table select, history, assistant read tools, guest shares) and must not set, change, wipe or delete
-- it; their other edits to the same document still work. Also: field staff write closeout items (owner decision
-- 2026-12-07) but still no money records; subs, clients and other companies can't write closeout.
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
create temp table ids (k text primary key, v uuid);
grant all on ids to authenticated;
\o /dev/null

-- company E (live): owner o (f1), office (f2), field w/o money (f3), field WITH money (f4); client (f5) on project P (Hub "p1")
-- company X: owner (f6)
insert into auth.users (id, email) values
 ('e7000000-0000-0000-0000-0000000000f1','o@dm.test'), ('e7000000-0000-0000-0000-0000000000f2','of@dm.test'),
 ('e7000000-0000-0000-0000-0000000000f3','fi@dm.test'), ('e7000000-0000-0000-0000-0000000000f4','fm@dm.test'),
 ('e7000000-0000-0000-0000-0000000000f5','cl@dm.test'), ('e7000000-0000-0000-0000-0000000000f6','x@dm.test'),
 ('e7000000-0000-0000-0000-0000000000f7','sub@dm.test');
update public.profiles set full_name = 'Olivia Owner' where id = 'e7000000-0000-0000-0000-0000000000f1';
insert into public.companies (id, name) values ('e8000000-0000-0000-0000-000000000001','DM'), ('e8000000-0000-0000-0000-000000000002','DMX');
insert into public.company_members (company_id, user_id, role, money) values
 ('e8000000-0000-0000-0000-000000000001','e7000000-0000-0000-0000-0000000000f1','owner', false),
 ('e8000000-0000-0000-0000-000000000001','e7000000-0000-0000-0000-0000000000f2','office', false),
 ('e8000000-0000-0000-0000-000000000001','e7000000-0000-0000-0000-0000000000f3','field', false),
 ('e8000000-0000-0000-0000-000000000001','e7000000-0000-0000-0000-0000000000f4','field', true),
 ('e8000000-0000-0000-0000-000000000002','e7000000-0000-0000-0000-0000000000f6','owner', false);
insert into private.hub_settings (company_id, mode, live_since) values ('e8000000-0000-0000-0000-000000000001', 'live', now());
insert into public.projects (id, company_id, name, hub_ref) values ('e9000000-0000-0000-0000-000000000001','e8000000-0000-0000-0000-000000000001','P','p1');
insert into public.project_guests (project_id, user_id, company_id, role, org_name) values
 ('e9000000-0000-0000-0000-000000000001','e7000000-0000-0000-0000-0000000000f5','e8000000-0000-0000-0000-000000000001','client', null),
 ('e9000000-0000-0000-0000-000000000001','e7000000-0000-0000-0000-0000000000f7','e8000000-0000-0000-0000-000000000001','sub', 'Sparks');
-- a plan set that once was a change order still carries a cost (type changed, cost left behind)
insert into public.hub_docs (company_id, path, parent, doc_id, data, money, version) values
 ('e8000000-0000-0000-0000-000000000001','projects/p1/documents/old','projects/p1/documents','old','{"title":"Old plan set","type":"plans","discipline":"General","status":"current","coAmount":4321}', false, 1);

-- owner adds a change-order document with its cost (the way the page does: a full 'set')
set role authenticated; select pg_temp.login('e7000000-0000-0000-0000-0000000000f1');
select pg_temp.allowed($q$select public.hub_write('e8000000-0000-0000-0000-000000000001', 'projects/p1/documents/co3', 'set',
  '{"title":"CO 3 signed","type":"co","discipline":"General","status":"current","date":"2026-12-05","coNumber":"3","coAmount":1250,"notes":"Extra footing"}')$q$, 'owner adds a CO document with its cost');
select pg_temp.check((select data->>'coAmount' from public.hub_read('e8000000-0000-0000-0000-000000000001', 'projects/p1/documents') where doc_id = 'co3') = '1250', 'owner cannot read the CO cost');
reset role;

-- ===== field without the money switch: reads =====
set role authenticated; select pg_temp.login('e7000000-0000-0000-0000-0000000000f3');
select pg_temp.check((select count(*) from public.hub_read('e8000000-0000-0000-0000-000000000001', 'projects/p1/documents')) = 2, 'field: documents themselves should stay visible');
select pg_temp.check((select data->>'title' from public.hub_read('e8000000-0000-0000-0000-000000000001', 'projects/p1/documents') where doc_id = 'co3') = 'CO 3 signed', 'field: CO document title should stay visible');
select pg_temp.check((select data->>'coNumber' from public.hub_read('e8000000-0000-0000-0000-000000000001', 'projects/p1/documents') where doc_id = 'co3') = '3', 'field: CO number should stay visible');
select pg_temp.check(not exists (select 1 from public.hub_read('e8000000-0000-0000-0000-000000000001', 'projects/p1/documents') where data ? 'coAmount'), 'field: hub_read returns a CO cost');
select pg_temp.check(not exists (select 1 from public.hub_changes_since('e8000000-0000-0000-0000-000000000001', 0) where data ? 'coAmount'), 'field: live feed returns a CO cost');
select pg_temp.check(exists (select 1 from public.hub_changes_since('e8000000-0000-0000-0000-000000000001', 0) where doc_id = 'co3'), 'field: live feed should still carry the CO document');
select pg_temp.check(not exists (select 1 from public.assistant_get('e8000000-0000-0000-0000-000000000001', array['projects/p1/documents/co3','projects/p1/documents/old']) where data ? 'coAmount'), 'field: assistant_get returns a CO cost');
select pg_temp.check(not exists (select 1 from public.assistant_search('e8000000-0000-0000-0000-000000000001', '1250')), 'field: assistant search finds a document by its CO cost');
select pg_temp.check(not exists (select 1 from public.assistant_search('e8000000-0000-0000-0000-000000000001', '4321')), 'field: assistant search finds a left-behind cost');
select pg_temp.check(exists (select 1 from public.assistant_search('e8000000-0000-0000-0000-000000000001', 'footing')), 'field: assistant search should still find the CO document by its notes');
select pg_temp.check(exists (select 1 from public.assistant_history('e8000000-0000-0000-0000-000000000001', 'projects/p1/documents/co3')), 'field: document history should stay readable');
select pg_temp.check(not exists (select 1 from public.assistant_history('e8000000-0000-0000-0000-000000000001', 'projects/p1/documents/co3') where before ? 'coAmount' or after ? 'coAmount'), 'field: history returns a CO cost');
-- direct table reads (the Supabase client in the browser)
select pg_temp.blocked($q$select count(*) from public.hub_docs$q$, 'field: selects hub_docs directly');
select pg_temp.blocked($q$select count(*) from public.hub_changes$q$, 'field: selects hub_changes directly');
reset role;

-- ===== field without the money switch: writes =====
set role authenticated; select pg_temp.login('e7000000-0000-0000-0000-0000000000f3');
select pg_temp.blocked($q$select public.hub_write('e8000000-0000-0000-0000-000000000001', 'projects/p1/documents/co3', 'merge', '{"coAmount":99999}')$q$, 'field: changes a CO cost (merge)');
select pg_temp.blocked($q$select public.hub_write('e8000000-0000-0000-0000-000000000001', 'projects/p1/documents/co3', 'merge', '{"coAmount":"12.50"}')$q$, 'field: changes a CO cost (text)');
select pg_temp.blocked($q$select public.hub_write('e8000000-0000-0000-0000-000000000001', 'projects/p1/documents/co3', 'set', '{"title":"CO 3 signed","type":"co","coAmount":-500}')$q$, 'field: changes a CO cost (set)');
select pg_temp.blocked($q$select public.hub_write('e8000000-0000-0000-0000-000000000001', 'projects/p1/documents/new1', 'set', '{"title":"My CO","type":"co","coAmount":800}')$q$, 'field: adds a CO document with a cost');
select pg_temp.blocked($q$select public.hub_write('e8000000-0000-0000-0000-000000000001', 'projects/p1/documents/co3', 'delete', null)$q$, 'field: deletes a document that carries a CO cost');
select pg_temp.blocked($q$select public.assistant_propose('e8000000-0000-0000-0000-000000000001', null, 'projects/p1/documents/co3', 'merge', '{"coAmount":2}', null, 'x', '', '')$q$, 'field: suggests a CO cost through the assistant');
-- other edits still work, and the page's full save (cost blank/0 because it can't see it) keeps the cost
select pg_temp.allowed($q$select public.hub_write('e8000000-0000-0000-0000-000000000001', 'projects/p1/documents/co3', 'merge', '{"notes":"Footing poured"}')$q$, 'field: edits a CO document''s notes');
select pg_temp.allowed($q$select public.hub_write('e8000000-0000-0000-0000-000000000001', 'projects/p1/documents/co3', 'set',
  '{"title":"CO 3 signed (rev)","type":"co","discipline":"General","status":"current","date":"2026-12-05","coNumber":"3","coAmount":0,"notes":"Footing poured"}')$q$, 'field: saves the CO document from the page (cost 0)');
select pg_temp.allowed($q$select public.hub_write('e8000000-0000-0000-0000-000000000001', 'projects/p1/documents/old', 'set',
  '{"title":"Old plan set","type":"plans","discipline":"General","status":"superseded"}')$q$, 'field: saves a plan set without its left-behind cost');
select pg_temp.allowed($q$select public.hub_write('e8000000-0000-0000-0000-000000000001', 'projects/p1/documents/sk1', 'set', '{"title":"Field sketch","type":"other","discipline":"General","coAmount":""}')$q$, 'field: adds a plain document');
select pg_temp.allowed($q$select public.hub_write('e8000000-0000-0000-0000-000000000001', 'projects/p1/documents/sk1', 'delete', null)$q$, 'field: deletes a plain document');
reset role;
select pg_temp.check((select data->>'coAmount' from public.hub_docs where company_id = 'e8000000-0000-0000-0000-000000000001' and path = 'projects/p1/documents/co3') = '1250', 'field edits changed or wiped the CO cost');
select pg_temp.check((select data->>'title' from public.hub_docs where company_id = 'e8000000-0000-0000-0000-000000000001' and path = 'projects/p1/documents/co3') = 'CO 3 signed (rev)', 'field page save did not apply');
select pg_temp.check((select data->>'coAmount' from public.hub_docs where company_id = 'e8000000-0000-0000-0000-000000000001' and path = 'projects/p1/documents/old') = '4321', 'field save wiped a left-behind cost');
select pg_temp.check((select data->>'status' from public.hub_docs where company_id = 'e8000000-0000-0000-0000-000000000001' and path = 'projects/p1/documents/old') = 'superseded', 'field status change on the plan set did not apply');
select pg_temp.check(not exists (select 1 from public.hub_docs where company_id = 'e8000000-0000-0000-0000-000000000001' and path = 'projects/p1/documents/new1'), 'field CO document with a cost was stored');
-- after the field edits the history still hides the cost from field
set role authenticated; select pg_temp.login('e7000000-0000-0000-0000-0000000000f3');
select pg_temp.check(not exists (select 1 from public.assistant_history('e8000000-0000-0000-0000-000000000001', 'projects/p1/documents/co3') where before ? 'coAmount' or after ? 'coAmount'), 'field: history after edits returns a CO cost');
select pg_temp.check(not exists (select 1 from public.hub_changes_since('e8000000-0000-0000-0000-000000000001', 0) where data ? 'coAmount'), 'field: live feed after edits returns a CO cost');
reset role;

-- ===== field WITH the money switch, office and owner: full access =====
set role authenticated; select pg_temp.login('e7000000-0000-0000-0000-0000000000f4');
select pg_temp.check((select data->>'coAmount' from public.hub_read('e8000000-0000-0000-0000-000000000001', 'projects/p1/documents') where doc_id = 'co3') = '1250', 'money switch: cannot read the CO cost');
select pg_temp.check(exists (select 1 from public.hub_changes_since('e8000000-0000-0000-0000-000000000001', 0) where data ? 'coAmount'), 'money switch: feed hides the CO cost');
select pg_temp.check(exists (select 1 from public.assistant_history('e8000000-0000-0000-0000-000000000001', 'projects/p1/documents/co3') where after ? 'coAmount'), 'money switch: history hides the CO cost');
select pg_temp.allowed($q$select public.hub_write('e8000000-0000-0000-0000-000000000001', 'projects/p1/documents/co3', 'merge', '{"coAmount":1300}')$q$, 'money switch: changes the CO cost');
insert into ids select 'pm', public.assistant_propose('e8000000-0000-0000-0000-000000000001', null, 'projects/p1/documents/co3', 'merge', '{"coAmount":1400}', null, 'CO 3 cost', '', '');
reset role;
select pg_temp.check((select data->>'coAmount' from public.hub_docs where company_id = 'e8000000-0000-0000-0000-000000000001' and path = 'projects/p1/documents/co3') = '1300', 'money switch: cost change not stored');
select pg_temp.check((select money from public.assistant_proposals where id = (select v from ids where k = 'pm')), 'a suggestion that changes a CO cost is not marked money');
set role authenticated; select pg_temp.login('e7000000-0000-0000-0000-0000000000f2');
select pg_temp.check((select data->>'coAmount' from public.hub_read('e8000000-0000-0000-0000-000000000001', 'projects/p1/documents') where doc_id = 'co3') = '1300', 'office: cannot read the CO cost');
reset role;

-- a field worker's assistant suggestion to re-save the document (no cost) must not wipe the cost when the owner approves
set role authenticated; select pg_temp.login('e7000000-0000-0000-0000-0000000000f3');
insert into ids select 'pf', public.assistant_propose('e8000000-0000-0000-0000-000000000001', null, 'projects/p1/documents/co3', 'set',
  '{"title":"CO 3 signed (rev)","type":"co","discipline":"General","status":"approved","coNumber":"3","notes":"Footing poured"}', null, 'Mark CO 3 approved', '', '');
reset role;
set role authenticated; select pg_temp.login('e7000000-0000-0000-0000-0000000000f1');
select pg_temp.check(public.assistant_decide((select v from ids where k = 'pf'), true, 'ok') = 'applied', 'owner approving a field suggestion did not apply');
reset role;
select pg_temp.check((select data->>'status' from public.hub_docs where company_id = 'e8000000-0000-0000-0000-000000000001' and path = 'projects/p1/documents/co3') = 'approved', 'approved field suggestion not in the Hub');
select pg_temp.check((select data->>'coAmount' from public.hub_docs where company_id = 'e8000000-0000-0000-0000-000000000001' and path = 'projects/p1/documents/co3') = '1300', 'approved field suggestion wiped the CO cost');

-- ===== another company and guests =====
set role authenticated; select pg_temp.login('e7000000-0000-0000-0000-0000000000f6');
select pg_temp.check((select count(*) from public.hub_read('e8000000-0000-0000-0000-000000000001', 'projects/p1/documents')) = 0, 'other company reads our documents');
select pg_temp.blocked($q$select public.hub_write('e8000000-0000-0000-0000-000000000001', 'projects/p1/documents/co3', 'merge', '{"coAmount":1}')$q$, 'other company changes our CO cost');
reset role;
-- the office shares every document (hand-picked, including the change order) with the client: no cost goes out
set role authenticated; select pg_temp.login('e7000000-0000-0000-0000-0000000000f2');
insert into ids select 'share', public.hub_share_save('e9000000-0000-0000-0000-000000000001','hub-documents',null,'Docs','clients','{}','{status,rev,notes,files}','[]','{co3,old}');
reset role;
set role authenticated; select pg_temp.login('e7000000-0000-0000-0000-0000000000f5');
select pg_temp.check(public.guest_hub('e9000000-0000-0000-0000-000000000001','hub-documents')::text not like '%coAmount%', 'guest share carries a coAmount field');
select pg_temp.check(public.guest_hub('e9000000-0000-0000-0000-000000000001','hub-documents')::text !~ '(1300|4321)', 'guest share carries a CO cost');
select pg_temp.check((select count(*) from public.hub_read('e8000000-0000-0000-0000-000000000001', 'projects/p1/documents')) = 0, 'guest reads Hub documents directly');
reset role;
set role anon;
select pg_temp.blocked($q$select count(*) from public.hub_read('e8000000-0000-0000-0000-000000000001', 'projects/p1/documents')$q$, 'signed-out reads Hub documents');
reset role;

-- ===== closeout (owner decision 2026-12-07): field staff add, change and delete closeout items; still no money =====
insert into public.hub_docs (company_id, path, parent, doc_id, data, money, version) values
 ('e8000000-0000-0000-0000-000000000001','projects/p1/invoices/i1','projects/p1/invoices','i1','{"vendor":"Stone Ridge","amount":500}', true, 1),
 ('e8000000-0000-0000-0000-000000000001','projects/p1/closeout/w1','projects/p1/closeout','w1','{"item":"Roof warranty","type":"doc","done":false}', false, 1);
set role authenticated; select pg_temp.login('e7000000-0000-0000-0000-0000000000f3');   -- field, no money switch
select pg_temp.allowed($q$select public.hub_write('e8000000-0000-0000-0000-000000000001', 'projects/p1/closeout/c1', 'set', '{"item":"Door closer","type":"punch","done":false}')$q$, 'field: adds a closeout item');
select pg_temp.allowed($q$select public.hub_write('e8000000-0000-0000-0000-000000000001', 'projects/p1/closeout/c1', 'merge', '{"done":true,"notes":"Adjusted"}')$q$, 'field: edits a closeout item');
select pg_temp.allowed($q$select public.hub_write('e8000000-0000-0000-0000-000000000001', 'projects/p1/closeout/w1', 'merge', '{"done":true}')$q$, 'field: marks an office closeout item done');
select pg_temp.allowed($q$select public.hub_write('e8000000-0000-0000-0000-000000000001', 'projects/p1/closeout/c2', 'set', '{"item":"Temp","type":"punch"}')$q$, 'field: adds a second closeout item');
select pg_temp.allowed($q$select public.hub_write('e8000000-0000-0000-0000-000000000001', 'projects/p1/closeout/c2', 'delete', null)$q$, 'field: deletes a closeout item');
select pg_temp.check((select count(*) from public.hub_read('e8000000-0000-0000-0000-000000000001', 'projects/p1/closeout')) = 2, 'field: closeout list after own edits is wrong');
-- still no money
select pg_temp.blocked($q$select public.hub_write('e8000000-0000-0000-0000-000000000001', 'projects/p1/invoices/i1', 'merge', '{"amount":1}')$q$, 'field: changes an invoice');
select pg_temp.blocked($q$select public.hub_write('e8000000-0000-0000-0000-000000000001', 'projects/p1/invoices/i2', 'set', '{"vendor":"X","amount":1}')$q$, 'field: adds an invoice');
select pg_temp.blocked($q$select public.hub_write('e8000000-0000-0000-0000-000000000001', 'projects/p1/estimates/e1', 'set', '{"vendor":"X","amount":1}')$q$, 'field: adds an estimate');
select pg_temp.blocked($q$select public.hub_write('e8000000-0000-0000-0000-000000000001', 'projects/p1/draws/d1', 'set', '{"number":1,"amount":1}')$q$, 'field: adds a draw');
select pg_temp.blocked($q$select public.hub_write('e8000000-0000-0000-0000-000000000001', 'projects/p1/changeOrders/k1', 'set', '{"number":1,"amount":1}')$q$, 'field: adds a change order');
select pg_temp.blocked($q$select public.hub_write('e8000000-0000-0000-0000-000000000001', 'projects/p1/jobcost/j1', 'set', '{"x":1}')$q$, 'field: writes job cost');
select pg_temp.blocked($q$select public.hub_write('e8000000-0000-0000-0000-000000000001', 'projects/p1', 'merge', '{"categories":[{"id":"c1","budget":1}]}')$q$, 'field: changes the budget (project record)');
select pg_temp.blocked($q$select public.hub_write('e8000000-0000-0000-0000-000000000001', 'projects/p1/budget/b1', 'set', '{"budget":1}')$q$, 'field: writes a budget record');
select pg_temp.blocked($q$select public.hub_write('e8000000-0000-0000-0000-000000000001', 'projects/p1/closeout/c1/x/y', 'set', '{"item":"x"}')$q$, 'field: writes below a closeout item');
reset role;
select pg_temp.check((select data->>'amount' from public.hub_docs where company_id = 'e8000000-0000-0000-0000-000000000001' and path = 'projects/p1/invoices/i1') = '500', 'field changed an invoice amount');
select pg_temp.check((select data->>'notes' from public.hub_docs where company_id = 'e8000000-0000-0000-0000-000000000001' and path = 'projects/p1/closeout/c1') = 'Adjusted', 'field closeout edit not stored');
-- the office sees the field worker's closeout item
set role authenticated; select pg_temp.login('e7000000-0000-0000-0000-0000000000f2');
select pg_temp.check(exists (select 1 from public.hub_read('e8000000-0000-0000-0000-000000000001', 'projects/p1/closeout') where doc_id = 'c1' and data->>'item' = 'Door closer'), 'office does not see the field closeout item');
reset role;
-- sub, client and another company still can't write closeout
set role authenticated; select pg_temp.login('e7000000-0000-0000-0000-0000000000f7');
select pg_temp.blocked($q$select public.hub_write('e8000000-0000-0000-0000-000000000001', 'projects/p1/closeout/w1', 'merge', '{"done":false}')$q$, 'sub: changes a closeout item');
select pg_temp.blocked($q$select public.hub_write('e8000000-0000-0000-0000-000000000001', 'projects/p1/closeout/s1', 'set', '{"item":"x"}')$q$, 'sub: adds a closeout item');
select pg_temp.check((select count(*) from public.hub_read('e8000000-0000-0000-0000-000000000001', 'projects/p1/closeout')) = 0, 'sub: reads closeout items');
reset role;
set role authenticated; select pg_temp.login('e7000000-0000-0000-0000-0000000000f5');
select pg_temp.blocked($q$select public.hub_write('e8000000-0000-0000-0000-000000000001', 'projects/p1/closeout/s2', 'set', '{"item":"x"}')$q$, 'client: adds a closeout item');
reset role;
set role authenticated; select pg_temp.login('e7000000-0000-0000-0000-0000000000f6');
select pg_temp.blocked($q$select public.hub_write('e8000000-0000-0000-0000-000000000001', 'projects/p1/closeout/w1', 'delete', null)$q$, 'other company: deletes our closeout item');
select pg_temp.blocked($q$select public.hub_write('e8000000-0000-0000-0000-000000000001', 'projects/p1/closeout/x1', 'set', '{"item":"x"}')$q$, 'other company: adds a closeout item');
reset role;
set role anon;
select pg_temp.blocked($q$select public.hub_write('e8000000-0000-0000-0000-000000000001', 'projects/p1/closeout/a1', 'set', '{"item":"x"}')$q$, 'signed-out: adds a closeout item');
reset role;
select pg_temp.check((select count(*) from public.hub_docs where company_id = 'e8000000-0000-0000-0000-000000000001' and path in ('projects/p1/closeout/s1','projects/p1/closeout/s2','projects/p1/closeout/x1','projects/p1/closeout/a1')) = 0, 'a refused closeout item was stored');
select pg_temp.check((select (data->>'done')::boolean from public.hub_docs where company_id = 'e8000000-0000-0000-0000-000000000001' and path = 'projects/p1/closeout/w1'), 'a refused closeout change was stored');

-- Project facts (0047): the money keys of a project record (factsMoney, notesArchive) never reach field staff on the
-- read paths here (this suite runs on the migrations before 0024, so it guards the default: an unknown key on a
-- project record is money-only; supabase/tests/money.sql checks `facts` itself reaching field after 0047)
set role authenticated; select pg_temp.login('e7000000-0000-0000-0000-0000000000f1');
select pg_temp.allowed($q$select public.hub_write('e8000000-0000-0000-0000-000000000001', 'projects/p1', 'merge', '{"name":"P1","factsMoney":{"feePct":25},"notesArchive":{"text":"old paragraph with $40,570.00"}}')$q$, 'owner saves money facts');
reset role;
set role authenticated; select pg_temp.login('e7000000-0000-0000-0000-0000000000f3');
select pg_temp.check(not exists (select 1 from public.hub_read('e8000000-0000-0000-0000-000000000001', 'projects') where data ? 'factsMoney' or data ? 'notesArchive'), 'field: hub_read returns money facts / older notes');
select pg_temp.check(not exists (select 1 from public.assistant_get('e8000000-0000-0000-0000-000000000001', array['projects/p1']) where data ? 'factsMoney' or data ? 'notesArchive'), 'field: assistant_get returns money facts / older notes');
select pg_temp.check(not exists (select 1 from public.assistant_history('e8000000-0000-0000-0000-000000000001', 'projects/p1') where before ? 'notesArchive' or after ? 'notesArchive' or after ? 'factsMoney'), 'field: history returns money facts / older notes');
reset role;

\o
select case when count(*) = 0 then 'ALL DOCUMENT MONEY + CLOSEOUT TESTS PASSED' else 'FAILED: ' || string_agg(why, '; ') end from pg_temp.failures;
do $$ begin if exists (select 1 from pg_temp.failures) then raise exception 'document money tests failed'; end if; end $$;
