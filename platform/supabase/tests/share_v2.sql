-- Share builder v2 (0022) attack tests: per-person pages, money sections, sub-company links, cost-plus, locked fields.
-- People: owner o, office f, field d (on the job, no money switch), client c, architect a, sub A (Peak Plumbing),
-- sub B (Volt Electric) on job J; client k on job K; other company Z: owner z and its client zc.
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
create temp table got (k text, j jsonb); grant all on got to anon, authenticated;
create temp table ids (k text, id uuid); grant all on ids to anon, authenticated;
\o /dev/null

insert into auth.users (id, email) values
 ('d1000000-0000-0000-0000-0000000000a1','o@v2.test'), ('d1000000-0000-0000-0000-0000000000a2','f@v2.test'),
 ('d1000000-0000-0000-0000-0000000000a3','d@v2.test'), ('d1000000-0000-0000-0000-0000000000a4','c@v2.test'),
 ('d1000000-0000-0000-0000-0000000000a5','a@v2.test'), ('d1000000-0000-0000-0000-0000000000a6','sa@v2.test'),
 ('d1000000-0000-0000-0000-0000000000a7','sb@v2.test'), ('d1000000-0000-0000-0000-0000000000a8','k@v2.test'),
 ('d1000000-0000-0000-0000-0000000000a9','z@v2.test'), ('d1000000-0000-0000-0000-0000000000b1','zc@v2.test');
insert into public.companies (id, name) values ('d2000000-0000-0000-0000-000000000001','V2'), ('d2000000-0000-0000-0000-000000000002','VZ');
insert into private.hub_settings (company_id, mode) values ('d2000000-0000-0000-0000-000000000001','live');
insert into public.company_members (company_id, user_id, role) values
 ('d2000000-0000-0000-0000-000000000001','d1000000-0000-0000-0000-0000000000a1','owner'),
 ('d2000000-0000-0000-0000-000000000001','d1000000-0000-0000-0000-0000000000a2','office'),
 ('d2000000-0000-0000-0000-000000000001','d1000000-0000-0000-0000-0000000000a3','field'),
 ('d2000000-0000-0000-0000-000000000002','d1000000-0000-0000-0000-0000000000a9','owner');
insert into public.projects (id, company_id, name, hub_ref) values
 ('d3000000-0000-0000-0000-000000000001','d2000000-0000-0000-0000-000000000001','J','j1'),
 ('d3000000-0000-0000-0000-000000000002','d2000000-0000-0000-0000-000000000001','K','k1'),
 ('d3000000-0000-0000-0000-000000000003','d2000000-0000-0000-0000-000000000002','Z1','j1');
insert into public.project_assignments (project_id, user_id, company_id) values
 ('d3000000-0000-0000-0000-000000000001','d1000000-0000-0000-0000-0000000000a3','d2000000-0000-0000-0000-000000000001');
insert into public.project_guests (project_id, user_id, company_id, role, org_name) values
 ('d3000000-0000-0000-0000-000000000001','d1000000-0000-0000-0000-0000000000a4','d2000000-0000-0000-0000-000000000001','client', null),
 ('d3000000-0000-0000-0000-000000000001','d1000000-0000-0000-0000-0000000000a5','d2000000-0000-0000-0000-000000000001','architect', 'Lee Studio'),
 ('d3000000-0000-0000-0000-000000000001','d1000000-0000-0000-0000-0000000000a6','d2000000-0000-0000-0000-000000000001','sub', 'Peak Plumbing'),
 ('d3000000-0000-0000-0000-000000000001','d1000000-0000-0000-0000-0000000000a7','d2000000-0000-0000-0000-000000000001','sub', 'Volt Electric'),
 ('d3000000-0000-0000-0000-000000000002','d1000000-0000-0000-0000-0000000000a8','d2000000-0000-0000-0000-000000000001','client', null),
 ('d3000000-0000-0000-0000-000000000003','d1000000-0000-0000-0000-0000000000b1','d2000000-0000-0000-0000-000000000002','client', null);

insert into public.hub_docs (company_id, path, parent, doc_id, data, money) values
 ('d2000000-0000-0000-0000-000000000001','projects/j1','projects','j1','{"name":"J","loanNumber":"LN-555","lender":"Bank","categories":[{"id":"plumb","name":"Plumbing","budget":20000},{"id":"elec","name":"Electrical","budget":15000},{"id":"gc","name":"General Conditions & GC Fee","budget":9000}]}', false),
 ('d2000000-0000-0000-0000-000000000001','projects/j1/punch/p1','projects/j1/punch','p1','{"title":"Client item","status":"todo","location":"Kitchen","assignees":["Bob Crew"],"comments":[{"who":"Bob Crew","text":"secret note"}],"createdBy":"Bob Crew"}', false),
 ('d2000000-0000-0000-0000-000000000001','projects/j1/punch/p2','projects/j1/punch','p2','{"title":"Peak item","status":"todo","location":"Bath"}', false),
 ('d2000000-0000-0000-0000-000000000001','projects/j1/punch/p3','projects/j1/punch','p3','{"title":"Volt item","status":"todo","location":"Garage"}', false),
 ('d2000000-0000-0000-0000-000000000001','projects/j1/punch/p4','projects/j1/punch','p4','{"title":"Untagged item","status":"todo","location":"Kitchen"}', false),
 ('d2000000-0000-0000-0000-000000000001','projects/j1/rfis/r1','projects/j1/rfis','r1','{"number":1,"subject":"Peak question","question":"Pipe size?","status":"sent"}', false),
 ('d2000000-0000-0000-0000-000000000001','projects/j1/rfis/r2','projects/j1/rfis','r2','{"number":2,"subject":"Draft question","question":"internal","status":"draft"}', false),
 ('d2000000-0000-0000-0000-000000000001','projects/j1/closeout/c1','projects/j1/closeout','c1','{"item":"Roofing warranty","type":"doc","due":"2027-01-10","done":false,"responsible":"Bob Crew"}', false),
 ('d2000000-0000-0000-0000-000000000001','projects/j1/phases/h1','projects/j1/phases','h1','{"name":"Framing","who":"Bob Crew","status":"in_progress"}', false),
 ('d2000000-0000-0000-0000-000000000001','projects/j1/changeOrders/co1','projects/j1/changeOrders','co1','{"number":"1","status":"approved","description":"Move door","amount":5000,"notes":"markup 20% inside"}', true),
 ('d2000000-0000-0000-0000-000000000001','projects/j1/changeOrders/co2','projects/j1/changeOrders','co2','{"number":"2","status":"identified","description":"Only noted","amount":777}', true),
 ('d2000000-0000-0000-0000-000000000001','projects/j1/changeOrders/co3','projects/j1/changeOrders','co3','{"number":"3","status":"submitted","description":"Peak extra valve","amount":640}', true),
 ('d2000000-0000-0000-0000-000000000001','projects/j1/changeOrders/co4','projects/j1/changeOrders','co4','{"number":"4","status":"submitted","description":"Volt extra circuit","amount":880}', true),
 ('d2000000-0000-0000-0000-000000000001','projects/j1/draws/d1','projects/j1/draws','d1','{"number":1,"status":"submitted","requestedDate":"2026-11-01","requestedAmount":12000,"notes":"loan LN-555"}', true),
 ('d2000000-0000-0000-0000-000000000001','projects/j1/draws/d2','projects/j1/draws','d2','{"number":2,"status":"draft","requestedAmount":999}', true),
 ('d2000000-0000-0000-0000-000000000001','projects/j1/draws/d3','projects/j1/draws','d3','{"number":3,"status":"funded","requestedDate":"2026-10-01","requestedAmount":8000}', true),
 ('d2000000-0000-0000-0000-000000000001','projects/j1/invoices/i1','projects/j1/invoices','i1','{"vendor":"Peak Plumbing","invoiceNo":"P-100","invoiceDate":"2026-10-20","amount":"4200.00","paidAmount":4200,"paidDate":"2026-11-02","method":"Check","reference":"CHK-7788","category":"plumb","drawId":"d1","notes":"bank acct 123","attachments":[{"id":"f1f1f1f1f1f1f1f1f1f1f1f1f1f1f1f1","kind":"invoice","name":"inv.pdf"},{"id":"f2f2f2f2f2f2f2f2f2f2f2f2f2f2f2f2","kind":"payment","name":"proof.png"}]}', true),
 ('d2000000-0000-0000-0000-000000000001','projects/j1/invoices/i2','projects/j1/invoices','i2','{"vendor":"Volt Electric","invoiceNo":"V-7","invoiceDate":"2026-10-25","amount":3100,"category":"elec","attachments":[{"id":"f3f3f3f3f3f3f3f3f3f3f3f3f3f3f3f3","kind":"invoice","name":"v.pdf"}]}', true),
 ('d2000000-0000-0000-0000-000000000001','projects/j1/invoices/i3','projects/j1/invoices','i3','{"vendor":"Ultra fee","invoiceNo":"FEE-1","amount":2500,"category":"gc","drawId":"d1"}', true),
 ('d2000000-0000-0000-0000-000000000001','projects/j1/estimates/e1','projects/j1/estimates','e1','{"vendor":"Peak Plumbing","amount":18000,"category":"plumb","status":"open"}', true),
 ('d2000000-0000-0000-0000-000000000001','projects/j1/estimates/e2','projects/j1/estimates','e2','{"vendor":"Volt Electric","amount":14000,"category":"elec","status":"declined"}', true),
 ('d2000000-0000-0000-0000-000000000001','projects/j1/estimates/e3','projects/j1/estimates','e3','{"vendor":"Us","amount":7777,"category":"gc","status":"open"}', true),
 ('d2000000-0000-0000-0000-000000000001','projects/k1/punch/q1','projects/k1/punch','q1','{"title":"K item","status":"todo"}', false),
 ('d2000000-0000-0000-0000-000000000002','projects/j1/punch/z1','projects/j1/punch','z1','{"title":"Z company item","status":"todo"}', false);
insert into public.hub_files (company_id, id, name, content_type, size_bytes, money, stored) values
 ('d2000000-0000-0000-0000-000000000001','f1f1f1f1f1f1f1f1f1f1f1f1f1f1f1f1','inv.pdf','application/pdf',10,true,true),
 ('d2000000-0000-0000-0000-000000000001','f2f2f2f2f2f2f2f2f2f2f2f2f2f2f2f2','proof.png','image/png',10,true,true),
 ('d2000000-0000-0000-0000-000000000001','f3f3f3f3f3f3f3f3f3f3f3f3f3f3f3f3','v.pdf','application/pdf',10,true,true);

-- ---------- who may set things ----------
set role authenticated; select pg_temp.login('d1000000-0000-0000-0000-0000000000a3');   -- field, no money switch
select pg_temp.blocked($q$select public.hub_portal_save('d3000000-0000-0000-0000-000000000001',null,'x','clients',null,'{}','[{"page":"hub-punch","mode":"all","fields":["status"]}]')$q$, 'field saves a page');
select pg_temp.blocked($q$select public.hub_portal_preview('d3000000-0000-0000-0000-000000000001','clients',null,'{}','[{"page":"hub-invoices","mode":"all","fields":["amount"]}]')$q$, 'field previews money');
select pg_temp.blocked($q$select public.hub_item_tags_save('d3000000-0000-0000-0000-000000000001','hub-punch','{p1}','everyone',null)$q$, 'field shares an item');
select pg_temp.blocked($q$select public.project_set_cost_plus('d3000000-0000-0000-0000-000000000001', true)$q$, 'field turns on cost-plus');
select pg_temp.blocked($q$select public.guest_hub('d3000000-0000-0000-0000-000000000001','hub-punch')$q$, 'field reads a guest section');
select pg_temp.blocked($q$insert into public.hub_item_tags (project_id, page, doc_id, shared_with) values ('d3000000-0000-0000-0000-000000000001','hub-punch','p4','everyone')$q$, 'field inserts a tag directly');
reset role;
set role authenticated; select pg_temp.login('d1000000-0000-0000-0000-0000000000a2');   -- office
select pg_temp.blocked($q$select public.project_set_cost_plus('d3000000-0000-0000-0000-000000000001', true)$q$, 'office turns on cost-plus (owner/admin only)');
select pg_temp.blocked($q$select public.hub_item_tags_save('d3000000-0000-0000-0000-000000000001','hub-punch','{p2}','subs','Nobody Inc')$q$, 'item linked to a company not on the project');
select pg_temp.blocked($q$select public.hub_item_tags_save('d3000000-0000-0000-0000-000000000001','hub-punch','{q1}','everyone',null)$q$, 'item of another project tagged');
select pg_temp.blocked($q$select public.hub_item_tags_save('d3000000-0000-0000-0000-000000000001','hub-draws','{d1}','everyone',null)$q$, 'draws tagged');
-- staff tag the items (p4 stays untagged = Internal)
select public.hub_item_tags_save('d3000000-0000-0000-0000-000000000001','hub-punch','{p1}','client',null);
select public.hub_item_tags_save('d3000000-0000-0000-0000-000000000001','hub-punch','{p2}','internal','peak plumbing');   -- link → shared with that company
select public.hub_item_tags_save('d3000000-0000-0000-0000-000000000001','hub-punch','{p3}','internal','Volt Electric');
select public.hub_item_tags_save('d3000000-0000-0000-0000-000000000001','hub-rfis','{r1,r2}','internal','Peak Plumbing');
select public.hub_item_tags_save('d3000000-0000-0000-0000-000000000001','hub-closeout','{c1}','client',null);
select public.hub_item_tags_save('d3000000-0000-0000-0000-000000000001','hub-changeorders','{co3}','internal','Peak Plumbing');
select public.hub_item_tags_save('d3000000-0000-0000-0000-000000000001','hub-changeorders','{co4}','internal','Volt Electric');
select public.hub_item_tags_save('d3000000-0000-0000-0000-000000000001','hub-invoices','{i1}','internal','Peak Plumbing');
select public.hub_item_tags_save('d3000000-0000-0000-0000-000000000001','hub-invoices','{i2}','internal','Volt Electric');
select pg_temp.check((select shared_with::text from public.hub_item_tags where doc_id = 'p2') = 'subs' and (select sub_org from public.hub_item_tags where doc_id = 'p2') = 'Peak Plumbing', 'company link did not share with that company / keep its exact name');

-- locked details and money rules refused on save
select pg_temp.blocked($q$select public.hub_portal_save('d3000000-0000-0000-0000-000000000001',null,'x','people',null,'{d1000000-0000-0000-0000-0000000000a4}','[{"page":"hub-invoices","mode":"all","fields":["amount"]}]')$q$, 'invoices to a client with cost-plus off');
select pg_temp.blocked($q$select public.hub_portal_save('d3000000-0000-0000-0000-000000000001',null,'x','clients',null,'{}','[{"page":"hub-budget","mode":"all","fields":["budget"]}]')$q$, 'budget with cost-plus off');
select pg_temp.blocked($q$select public.hub_portal_save('d3000000-0000-0000-0000-000000000001',null,'x','org','Peak Plumbing','{}','[{"page":"hub-draws","mode":"all","fields":["amount"]}]')$q$, 'draws to a sub');
select pg_temp.blocked($q$select public.hub_portal_save('d3000000-0000-0000-0000-000000000001',null,'x','subs',null,'{}','[{"page":"hub-estimates","mode":"all","fields":["total"]}]')$q$, 'estimates to subs');
select pg_temp.blocked($q$select public.hub_portal_save('d3000000-0000-0000-0000-000000000001',null,'x','clients',null,'{}','[{"page":"hub-changeorders","mode":"all","fields":["markup"]}]')$q$, 'markup shared');
select pg_temp.blocked($q$select public.hub_portal_save('d3000000-0000-0000-0000-000000000001',null,'x','clients',null,'{}','[{"page":"hub-draws","mode":"all","fields":["loanNumber"]}]')$q$, 'loan number shared');
select pg_temp.blocked($q$select public.hub_portal_save('d3000000-0000-0000-0000-000000000001',null,'x','org','Peak Plumbing','{}','[{"page":"hub-invoices","mode":"all","fields":["reference"]}]')$q$, 'check number shared');
select pg_temp.blocked($q$select public.hub_portal_save('d3000000-0000-0000-0000-000000000001',null,'x','org','Peak Plumbing','{}','[{"page":"hub-invoices","mode":"all","fields":["method"]}]')$q$, 'payment method shared');
select pg_temp.blocked($q$select public.hub_portal_save('d3000000-0000-0000-0000-000000000001',null,'x','clients',null,'{}','[{"page":"hub-punch","mode":"all","fields":["assignees"]}]')$q$, 'crew names shared');
select pg_temp.blocked($q$select public.hub_portal_save('d3000000-0000-0000-0000-000000000001',null,'x','clients',null,'{}','[{"page":"hub-punch","mode":"all","fields":["comments"]}]')$q$, 'internal comments shared');
select pg_temp.blocked($q$select public.hub_portal_save('d3000000-0000-0000-0000-000000000001',null,'x','clients',null,'{}','[{"page":"hub-photos","mode":"all","fields":["dropbox"]}]')$q$, 'Dropbox links shared');
select pg_temp.blocked($q$select public.hub_portal_save('d3000000-0000-0000-0000-000000000001',null,'x','clients',null,'{}','[{"page":"hub-phases","mode":"mine","fields":[]}]')$q$, '"mine" on the schedule');
select pg_temp.blocked($q$select public.hub_portal_save('d3000000-0000-0000-0000-000000000001',null,'x','clients',null,'{}','[{"page":"hub-secret","mode":"all","fields":[]}]')$q$, 'unknown section');
select pg_temp.blocked($q$select public.hub_portal_save('d3000000-0000-0000-0000-000000000001',null,'x','org','Nobody Inc','{}','[]')$q$, 'page for a company not on the project');
select pg_temp.blocked($q$select public.hub_portal_save('d3000000-0000-0000-0000-000000000001',null,'x','people',null,'{d1000000-0000-0000-0000-0000000000b1}','[]')$q$, 'page for a person not on the project');
select pg_temp.blocked($q$select public.hub_portal_save('d3000000-0000-0000-0000-000000000001',null,'x','clients',null,'{}','[{"page":"hub-punch","mode":"pick","fields":[],"pick":["../x"]}]')$q$, 'bad picked id');
reset role;
-- direct writes: no grants, and the database refuses a locked detail even from a superuser
set role authenticated; select pg_temp.login('d1000000-0000-0000-0000-0000000000a2');
select pg_temp.blocked($q$insert into public.view_shares (company_id, project_id, page, name, audience, fields) values ('d2000000-0000-0000-0000-000000000001','d3000000-0000-0000-0000-000000000001','hub-invoices','x','clients','{vendor}')$q$, 'office inserts a share directly');
select pg_temp.blocked($q$insert into public.hub_portals (project_id, name, audience) values ('d3000000-0000-0000-0000-000000000001','x','clients')$q$, 'office inserts a page directly');
reset role;
select pg_temp.blocked($q$insert into public.view_shares (company_id, project_id, page, name, audience, people, fields) values ('d2000000-0000-0000-0000-000000000001','d3000000-0000-0000-0000-000000000001','hub-invoices','x','people','{d1000000-0000-0000-0000-0000000000a4}','{vendor,method,reference}')$q$, 'crafted row with payment method / check number accepted');
select pg_temp.blocked($q$insert into public.view_shares (company_id, project_id, page, name, audience, fields) values ('d2000000-0000-0000-0000-000000000001','d3000000-0000-0000-0000-000000000001','hub-punch','x','clients','{status,assignees}')$q$, 'crafted row with crew names accepted');
select pg_temp.blocked($q$insert into public.view_shares (company_id, project_id, page, name, audience, fields) values ('d2000000-0000-0000-0000-000000000001','d3000000-0000-0000-0000-000000000001','hub-budget','x','clients','{budget,markup}')$q$, 'crafted row with markup accepted');

-- ---------- owner turns on cost-plus; office publishes the pages ----------
set role authenticated; select pg_temp.login('d1000000-0000-0000-0000-0000000000a1');
select public.project_set_cost_plus('d3000000-0000-0000-0000-000000000001', true);
reset role;
set role authenticated; select pg_temp.login('d1000000-0000-0000-0000-0000000000a2');
insert into ids select 'client', public.hub_portal_save('d3000000-0000-0000-0000-000000000001',null,'The Smiths','people',null,'{d1000000-0000-0000-0000-0000000000a4}',
  '[{"page":"hub-punch","mode":"all","fields":["status","location"]},{"page":"hub-closeout","mode":"open","fields":["status","due"]},
    {"page":"hub-changeorders","mode":"all","fields":["description","amount","status","signed"]},{"page":"hub-draws","mode":"all","fields":["amount","sent","paid","lines"]},
    {"page":"hub-invoices","mode":"all","fields":["vendor","date","amount","file"]},{"page":"hub-estimates","mode":"all","fields":["total","sections"]},
    {"page":"hub-budget","mode":"all","fields":["budget","spent","left"]}]');
insert into ids select 'clientside', public.hub_portal_save('d3000000-0000-0000-0000-000000000001',null,'Client side','clients',null,'{}',
  '[{"page":"hub-punch","mode":"all","fields":["status"]},{"page":"hub-changeorders","mode":"all","fields":["amount"]},{"page":"hub-draws","mode":"all","fields":["amount"]}]');
insert into ids select 'peak', public.hub_portal_save('d3000000-0000-0000-0000-000000000001',null,'Peak Plumbing','org','peak plumbing','{}',
  '[{"page":"hub-punch","mode":"all","fields":["status"]},{"page":"hub-rfis","mode":"all","fields":["status","question"]},{"page":"hub-phases","mode":"all","fields":["status"]},
    {"page":"hub-invoices","mode":"all","fields":["amount","paid","vendor","file"]},{"page":"hub-changeorders","mode":"all","fields":["description","amount"]}]');
insert into ids select 'subs', public.hub_portal_save('d3000000-0000-0000-0000-000000000001',null,'All subs','subs',null,'{}','[{"page":"hub-punch","mode":"all","fields":["status","location"]}]');
-- an old-style condition still works (kept as "custom")
insert into ids select 'old', public.hub_share_save('d3000000-0000-0000-0000-000000000001','hub-punch',null,'Old kitchen share','clients','{}','{location}','[{"key":"location","op":"is","value":"Kitchen"}]','{}');
-- old-style function can't open a money section
select pg_temp.blocked($q$select public.hub_share_save('d3000000-0000-0000-0000-000000000001','hub-invoices',null,'x','clients','{}','{vendor}','[]','{}')$q$, 'old share function publishes invoices');
-- preview is exactly what they get: as Peak → only Peak's punch
insert into got select 'prev', public.hub_portal_preview('d3000000-0000-0000-0000-000000000001','org','Peak Plumbing','{}','[{"page":"hub-punch","mode":"all","fields":["status"]}]');
reset role;
select pg_temp.check((select j::text from got where k = 'prev') like '%Peak item%' and (select j::text from got where k = 'prev') not like '%Volt item%' and (select j::text from got where k = 'prev') not like '%Client item%', 'preview as Peak is not only Peak''s items');
set role authenticated; select pg_temp.login('d1000000-0000-0000-0000-0000000000a2');
select pg_temp.blocked($q$select public.hub_portal_preview('d3000000-0000-0000-0000-000000000001','org','Peak Plumbing','{}','[{"page":"hub-draws","mode":"all","fields":["amount"]}]')$q$, 'preview as a sub shows draws');
reset role;
insert into ids select (select k from ids i where i.id = v.portal_id) || ':' || v.page, v.id from public.view_shares v where v.portal_id in (select id from ids);
select pg_temp.check((select count(*) from public.view_shares where portal_id = (select id from ids where k = 'client')) = 7, 'client page did not save 7 sections');

-- ---------- client ----------
set role authenticated; select pg_temp.login('d1000000-0000-0000-0000-0000000000a4');
delete from got;
insert into got select 'secs', public.guest_hub_sections('d3000000-0000-0000-0000-000000000001');
insert into got select 'punch', public.guest_hub('d3000000-0000-0000-0000-000000000001','hub-punch',(select id from ids where k = 'client:hub-punch'));
insert into got select 'co', public.guest_hub('d3000000-0000-0000-0000-000000000001','hub-changeorders',(select id from ids where k = 'client:hub-changeorders'));
insert into got select 'draws', public.guest_hub('d3000000-0000-0000-0000-000000000001','hub-draws',(select id from ids where k = 'client:hub-draws'));
insert into got select 'inv', public.guest_hub('d3000000-0000-0000-0000-000000000001','hub-invoices');
insert into got select 'est', public.guest_hub('d3000000-0000-0000-0000-000000000001','hub-estimates');
insert into got select 'bud', public.guest_hub('d3000000-0000-0000-0000-000000000001','hub-budget');
insert into got select 'close', public.guest_hub('d3000000-0000-0000-0000-000000000001','hub-closeout');
insert into got select 'old', public.guest_hub('d3000000-0000-0000-0000-000000000001','hub-punch',(select id from ids where k = 'old'));
select pg_temp.check((select jsonb_array_length(j) from got where k = 'secs') = 7, 'client: wrong number of sections');
select pg_temp.check((select jsonb_array_length(j->'rows') from got where k = 'punch') = 1 and (select j::text from got where k = 'punch') like '%Client item%', 'client punch: not exactly the item shared with clients');
select pg_temp.check((select j::text from got where k = 'punch') not like '%Untagged%', 'client punch: an Internal (untagged) item went out');
select pg_temp.check((select j::text from got where k = 'punch') not like '%Peak item%' and (select j::text from got where k = 'punch') not like '%Volt item%', 'client punch: a sub-only item went out');
select pg_temp.check((select string_agg(j::text, '') from got) not like '%Bob Crew%' and (select string_agg(j::text, '') from got) not like '%secret note%', 'client: crew names or internal comments leaked');
select pg_temp.check((select j->'rows' from got where k = 'co') @> '[{"title":"CO 1","amount":5000,"status":"approved","description":"Move door"}]' and (select jsonb_array_length(j->'rows') from got where k = 'co') = 1, 'client COs: not exactly the approved client CO');
select pg_temp.check((select j::text from got where k = 'co') not like '%markup%' and (select j::text from got where k = 'co') not like '%Only noted%' and (select j::text from got where k = 'co') not like '%Peak extra%', 'client COs: notes, noted-only or a sub''s CO leaked');
select pg_temp.check((select jsonb_array_length(j->'rows') from got where k = 'draws') = 2 and (select j::text from got where k = 'draws') not like '%999%', 'client draws: a draft draw went out');
select pg_temp.check((select j->'rows'->0 from got where k = 'draws') @> '{"title":"Draw 1","amount":12000,"sentOn":"2026-11-01","paid":"unpaid","lines":[{"t":"Plumbing","amount":4200}]}', 'client draws: draw 1 wrong');
select pg_temp.check((select j::text from got where k = 'draws') not like '%2500%' and (select j::text from got where k = 'draws') not like '%Fee%' and (select j::text from got where k = 'draws') not like '%LN-555%', 'client draws: fee line or loan number leaked');
select pg_temp.check((select j->'rows' from got where k = 'inv') @> '[{"vendor":"Peak Plumbing","amount":4200,"date":"2026-10-20"},{"vendor":"Volt Electric","amount":3100}]', 'client invoices: vendor/amount/date missing');
select pg_temp.check((select j::text from got where k = 'inv') not like '%FEE-1%' and (select j::text from got where k = 'inv') not like '%Ultra fee%', 'client invoices: an invoice in the fee category was shown');
select pg_temp.check((select j::text from got where k = 'inv') not like '%CHK-7788%' and (select j::text from got where k = 'inv') not like '%Check%' and (select j::text from got where k = 'inv') not like '%bank acct%' and (select j::text from got where k = 'inv') not like '%paid%', 'client invoices: check number, method, notes or paid status leaked');
select pg_temp.check((select j::text from got where k = 'inv') like '%f1f1f1f1%' and (select j::text from got where k = 'inv') not like '%f2f2f2f2%', 'client invoices: invoice PDF missing or payment proof listed');
select pg_temp.check(private.hub_guest_file_ok('d2000000-0000-0000-0000-000000000001','f1f1f1f1f1f1f1f1f1f1f1f1f1f1f1f1'), 'client can''t open the invoice PDF');
select pg_temp.check(not private.hub_guest_file_ok('d2000000-0000-0000-0000-000000000001','f2f2f2f2f2f2f2f2f2f2f2f2f2f2f2f2'), 'client opens a payment-proof image');
select pg_temp.check((select j->'rows' from got where k = 'est') = '[{"id":"cat_plumb","title":"Plumbing","amount":18000},{"id":"total","title":"Total","amount":18000,"total":true}]'::jsonb, 'client estimates: not plumbing subtotal + total (declined / fee left in?)');
select pg_temp.check((select j->'rows' from got where k = 'bud') @> '[{"title":"Plumbing","budget":20000,"spent":4200,"left":15800}]' and (select j::text from got where k = 'bud') not like '%Fee%' and (select j::text from got where k = 'bud') not like '%9000%', 'client budget: wrong or fee shown');
select pg_temp.check((select j::text from got where k = 'close') like '%Roofing warranty%' and (select j::text from got where k = 'close') not like '%Bob Crew%', 'client closeout wrong');
select pg_temp.check((select j::text from got where k = 'old') like '%Client item%' and (select j::text from got where k = 'old') not like '%Untagged%', 'old condition share broke or skipped the item gate');
select pg_temp.blocked($q$select public.guest_hub('d3000000-0000-0000-0000-000000000001','hub-punch',(select id from ids where k = 'peak:hub-punch'))$q$, 'client opens Peak''s page');
select pg_temp.blocked($q$select public.guest_hub('d3000000-0000-0000-0000-000000000002','hub-punch')$q$, 'client reads another project');
select pg_temp.blocked($q$select public.guest_hub('d3000000-0000-0000-0000-000000000003','hub-punch')$q$, 'client reads another company''s project');
select pg_temp.blocked($q$select public.hub_portal_preview('d3000000-0000-0000-0000-000000000001','clients',null,'{}','[{"page":"hub-invoices","mode":"all","fields":["vendor"]}]')$q$, 'client calls the staff preview');
select pg_temp.blocked($q$select public.hub_portal_save('d3000000-0000-0000-0000-000000000001',(select id from ids where k = 'client'),'x','clients',null,'{}','[]')$q$, 'client edits their own page');
select pg_temp.check(not exists (select 1 from public.hub_portals) and not exists (select 1 from public.view_shares) and not exists (select 1 from public.hub_item_tags), 'client reads settings or tags directly');
reset role;

-- ---------- architect: client-side page, but money only on their own page ----------
set role authenticated; select pg_temp.login('d1000000-0000-0000-0000-0000000000a5');
delete from got; insert into got select 'punch', public.guest_hub('d3000000-0000-0000-0000-000000000001','hub-punch');
select pg_temp.check((select j::text from got) like '%Client item%', 'architect: client-side punch missing');
select pg_temp.blocked($q$select public.guest_hub('d3000000-0000-0000-0000-000000000001','hub-changeorders')$q$, 'architect gets change orders from the client-side page');
select pg_temp.blocked($q$select public.guest_hub('d3000000-0000-0000-0000-000000000001','hub-draws')$q$, 'architect gets draws from the client-side page');
select pg_temp.check((select string_agg(x->>'page', ',') from jsonb_array_elements(public.guest_hub_sections('d3000000-0000-0000-0000-000000000001')) x) = 'hub-punch', 'architect: money tabs listed');
reset role;

-- ---------- sub A (Peak Plumbing) ----------
set role authenticated; select pg_temp.login('d1000000-0000-0000-0000-0000000000a6');
delete from got;
insert into got select 'all', jsonb_agg(public.guest_hub('d3000000-0000-0000-0000-000000000001','hub-punch', (sh->>'id')::uuid)) from jsonb_array_elements(public.guest_hub_sections('d3000000-0000-0000-0000-000000000001')) x, jsonb_array_elements(x->'shares') sh where x->>'page' = 'hub-punch';
select pg_temp.check((select jsonb_array_length(j) from got where k = 'all') = 2, 'sub A should have 2 punch pages (own company + all subs)');
insert into got select 'rfis', public.guest_hub('d3000000-0000-0000-0000-000000000001','hub-rfis');
insert into got select 'inv', public.guest_hub('d3000000-0000-0000-0000-000000000001','hub-invoices');
insert into got select 'co', public.guest_hub('d3000000-0000-0000-0000-000000000001','hub-changeorders');
insert into got select 'ph', public.guest_hub('d3000000-0000-0000-0000-000000000001','hub-phases');
select pg_temp.check((select j::text from got where k = 'all') like '%Peak item%' and (select j::text from got where k = 'all') not like '%Volt item%' and (select j::text from got where k = 'all') not like '%Client item%' and (select j::text from got where k = 'all') not like '%Untagged%', 'sub A punch: not only Peak''s items (all-subs page included)');
select pg_temp.check((select j::text from got where k = 'rfis') like '%Peak question%' and (select j::text from got where k = 'rfis') not like '%Draft question%', 'sub A RFIs: missing or a draft shown');
select pg_temp.check((select j->'rows' from got where k = 'inv') = '[{"id":"i1","title":"Invoice #P-100","amount":4200,"paid":"paid","paidOn":"2026-11-02"}]'::jsonb, 'sub A bills: not exactly their own bill with amount and paid');
select pg_temp.check((select j::text from got where k = 'inv') not like '%Volt%' and (select j::text from got where k = 'inv') not like '%CHK%' and (select j::text from got where k = 'inv') not like '%f1f1%', 'sub A bills: other sub, check number or file leaked');
select pg_temp.check((select jsonb_array_length(j->'rows') from got where k = 'co') = 1 and (select j::text from got where k = 'co') like '%Peak extra valve%', 'sub A COs: not only their own');
select pg_temp.check((select j::text from got where k = 'ph') like '%Framing%' and (select j::text from got where k = 'ph') not like '%Bob Crew%', 'sub A schedule: missing or crew name');
select pg_temp.blocked($q$select public.guest_hub('d3000000-0000-0000-0000-000000000001','hub-draws')$q$, 'sub A reads draws');
select pg_temp.blocked($q$select public.guest_hub('d3000000-0000-0000-0000-000000000001','hub-budget')$q$, 'sub A reads the budget');
select pg_temp.blocked($q$select public.guest_hub('d3000000-0000-0000-0000-000000000001','hub-estimates')$q$, 'sub A reads estimates');
select pg_temp.blocked($q$select public.guest_hub('d3000000-0000-0000-0000-000000000001','hub-invoices',(select id from ids where k = 'client:hub-invoices'))$q$, 'sub A opens the client''s invoices');
select pg_temp.check(not private.hub_guest_file_ok('d2000000-0000-0000-0000-000000000001','f3f3f3f3f3f3f3f3f3f3f3f3f3f3f3f3'), 'sub A opens sub B''s invoice');
reset role;
-- a share crafted to pick sub B's item for Peak still gives Peak nothing of B's
insert into public.view_shares (company_id, project_id, page, name, audience, org, fields, pick, item_mode)
values ('d2000000-0000-0000-0000-000000000001','d3000000-0000-0000-0000-000000000001','hub-punch','crafted','org','Peak Plumbing','{status}','{p3,p4,p1}','pick');
insert into public.view_shares (company_id, project_id, page, name, audience, org, fields, item_mode)
values ('d2000000-0000-0000-0000-000000000001','d3000000-0000-0000-0000-000000000001','hub-draws','crafted','org','Peak Plumbing','{amount}','all');
insert into ids select 'crafted', id from public.view_shares where name = 'crafted' and page = 'hub-punch';
set role authenticated; select pg_temp.login('d1000000-0000-0000-0000-0000000000a6');
select pg_temp.check(public.guest_hub('d3000000-0000-0000-0000-000000000001','hub-punch',(select id from ids where k = 'crafted'))->'rows' = '[]'::jsonb, 'sub A gets B''s / internal / client items by a crafted pick');
select pg_temp.blocked($q$select public.guest_hub('d3000000-0000-0000-0000-000000000001','hub-draws')$q$, 'sub A reads draws through a crafted share');
reset role;
delete from public.view_shares where name = 'crafted';

-- ---------- sub B (Volt Electric): only the all-subs page ----------
set role authenticated; select pg_temp.login('d1000000-0000-0000-0000-0000000000a7');
delete from got; insert into got select 'punch', public.guest_hub('d3000000-0000-0000-0000-000000000001','hub-punch');
select pg_temp.check((select j::text from got) like '%Volt item%' and (select j::text from got) not like '%Peak item%' and (select j::text from got) not like '%Client item%', 'sub B: "all subs" gave another company''s items');
select pg_temp.blocked($q$select public.guest_hub('d3000000-0000-0000-0000-000000000001','hub-invoices')$q$, 'sub B reads bills (none shared)');
select pg_temp.blocked($q$select public.guest_hub('d3000000-0000-0000-0000-000000000001','hub-rfis')$q$, 'sub B reads Peak''s RFIs page');
select pg_temp.check(not private.hub_guest_file_ok('d2000000-0000-0000-0000-000000000001','f1f1f1f1f1f1f1f1f1f1f1f1f1f1f1f1'), 'sub B opens sub A''s invoice');
reset role;

-- ---------- outsiders, other jobs, signed out ----------
set role authenticated; select pg_temp.login('d1000000-0000-0000-0000-0000000000a9');   -- other company's owner
select pg_temp.blocked($q$select public.guest_hub('d3000000-0000-0000-0000-000000000001','hub-punch')$q$, 'outsider reads J');
select pg_temp.blocked($q$select public.hub_portal_preview('d3000000-0000-0000-0000-000000000001','clients',null,'{}','[{"page":"hub-punch","mode":"all","fields":["status"]}]')$q$, 'outsider previews J');
select pg_temp.blocked($q$select public.hub_portal_save('d3000000-0000-0000-0000-000000000001',null,'x','clients',null,'{}','[]')$q$, 'outsider saves on J');
select pg_temp.blocked($q$select public.hub_portal_delete((select id from ids where k = 'client'))$q$, 'outsider deletes our page');
select pg_temp.blocked($q$select public.hub_item_tags_save('d3000000-0000-0000-0000-000000000001','hub-punch','{p4}','everyone',null)$q$, 'outsider shares our item');
select pg_temp.check(not exists (select 1 from public.hub_portals) and not exists (select 1 from public.hub_item_tags), 'outsider reads our pages or tags');
select pg_temp.check(not private.hub_guest_file_ok('d2000000-0000-0000-0000-000000000001','f1f1f1f1f1f1f1f1f1f1f1f1f1f1f1f1'), 'outsider opens our invoice');
reset role;
set role authenticated; select pg_temp.login('d1000000-0000-0000-0000-0000000000b1');   -- other company's client
select pg_temp.blocked($q$select public.guest_hub('d3000000-0000-0000-0000-000000000001','hub-invoices')$q$, 'other company''s client reads our invoices');
select pg_temp.check(public.guest_hub_sections('d3000000-0000-0000-0000-000000000003') = '[]'::jsonb, 'other company''s client gets sections');
reset role;
set role authenticated; select pg_temp.login('d1000000-0000-0000-0000-0000000000a8');   -- client of job K
select pg_temp.blocked($q$select public.guest_hub('d3000000-0000-0000-0000-000000000001','hub-draws')$q$, 'client of K reads J''s draws');
reset role;
set role authenticated; select pg_temp.login('d1000000-0000-0000-0000-0000000000a3');   -- field without money
select pg_temp.check(not exists (select 1 from public.hub_item_tags where page in ('hub-invoices', 'hub-changeorders')), 'field without money reads money tags');
select pg_temp.blocked($q$select public.guest_hub('d3000000-0000-0000-0000-000000000001','hub-invoices')$q$, 'field reads the client''s invoices');
reset role;
set role anon; select set_config('request.jwt.claims', '', false);
select pg_temp.blocked($q$select public.guest_hub('d3000000-0000-0000-0000-000000000001','hub-punch')$q$, 'signed out reads a section');
select pg_temp.blocked($q$select public.guest_hub_sections('d3000000-0000-0000-0000-000000000001')$q$, 'signed out lists sections');
select pg_temp.blocked($q$select public.hub_portal_preview('d3000000-0000-0000-0000-000000000001','clients',null,'{}','[]')$q$, 'signed out previews');
select pg_temp.blocked($q$select * from public.hub_portals$q$, 'signed out reads pages');
select pg_temp.blocked($q$select * from public.hub_item_tags$q$, 'signed out reads tags');
reset role;

-- ---------- cost-plus off again: invoices, estimates and budget stop at once ----------
set role authenticated; select pg_temp.login('d1000000-0000-0000-0000-0000000000a1');
select public.project_set_cost_plus('d3000000-0000-0000-0000-000000000001', false);
reset role;
set role authenticated; select pg_temp.login('d1000000-0000-0000-0000-0000000000a4');
select pg_temp.blocked($q$select public.guest_hub('d3000000-0000-0000-0000-000000000001','hub-invoices')$q$, 'client reads invoices with cost-plus off');
select pg_temp.blocked($q$select public.guest_hub('d3000000-0000-0000-0000-000000000001','hub-estimates')$q$, 'client reads estimates with cost-plus off');
select pg_temp.blocked($q$select public.guest_hub('d3000000-0000-0000-0000-000000000001','hub-budget')$q$, 'client reads budget with cost-plus off');
select pg_temp.check(not private.hub_guest_file_ok('d2000000-0000-0000-0000-000000000001','f1f1f1f1f1f1f1f1f1f1f1f1f1f1f1f1'), 'client opens an invoice PDF with cost-plus off');
select pg_temp.check(public.guest_hub('d3000000-0000-0000-0000-000000000001','hub-draws',(select id from ids where k = 'client:hub-draws'))->'rows'->0->'lines' is null, 'draw line items (our costs) shown with cost-plus off');
reset role;
set role authenticated; select pg_temp.login('d1000000-0000-0000-0000-0000000000a6');
select pg_temp.allowed($q$select public.guest_hub('d3000000-0000-0000-0000-000000000001','hub-invoices')$q$, 'sub''s own bills should not depend on cost-plus');
reset role;
\o

-- ---------- second wall: even with the CHECK removed, a crafted row never returns locked fields ----------
begin;
alter table public.view_shares drop constraint view_shares_hub_fields_ok;
update public.projects set cost_plus = true where id = 'd3000000-0000-0000-0000-000000000001';
insert into public.view_shares (company_id, project_id, page, name, audience, people, fields, item_mode)
values ('d2000000-0000-0000-0000-000000000001','d3000000-0000-0000-0000-000000000001','hub-invoices','crafted2','people','{d1000000-0000-0000-0000-0000000000a4}',
        '{vendor,method,reference,notes,paidAmount,attachments,source}','all'),
       ('d2000000-0000-0000-0000-000000000001','d3000000-0000-0000-0000-000000000001','hub-punch','crafted2','people','{d1000000-0000-0000-0000-0000000000a4}',
        '{assignees,comments,activity,createdBy}','all');
insert into ids select 'crafted2:' || case page when 'hub-invoices' then 'inv' else 'punch' end, id from public.view_shares where name = 'crafted2';
set role authenticated; select pg_temp.login('d1000000-0000-0000-0000-0000000000a4');
select public.guest_hub('d3000000-0000-0000-0000-000000000001','hub-invoices',(select id from ids where k = 'crafted2:inv'))::text
    || public.guest_hub('d3000000-0000-0000-0000-000000000001','hub-punch',(select id from ids where k = 'crafted2:punch'))::text as crafted \gset
reset role;
rollback;
\o /dev/null
select pg_temp.check(:'crafted' like '%Peak Plumbing%', 'crafted share returned nothing (test not exercising the builder)');
select pg_temp.check(:'crafted' not like '%CHK-7788%' and :'crafted' not like '%Check%' and :'crafted' not like '%bank acct%' and :'crafted' not like '%f2f2%' and :'crafted' not like '%Bob Crew%' and :'crafted' not like '%secret note%', 'crafted share returned a locked field');
\o

select case when count(*) = 0 then 'ALL SHARE V2 TESTS PASSED' else 'FAILED: ' || string_agg(why, '; ') end from pg_temp.failures;
do $$ begin if exists (select 1 from pg_temp.failures) then raise exception 'share v2 tests failed'; end if; end $$;
