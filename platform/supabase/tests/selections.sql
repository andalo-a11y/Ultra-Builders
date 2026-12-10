-- Client selections (0043; plan docs/plans/client-selections.md, DATA-MAP §8ah). Attack tests for every rule.
-- Cast on company P: owner o, admin ad, office f, field d (no money switch), field m (money switch on); portal guests on
-- project J: client c (Cora), sub A sa (Peak Plumbing), sub B sb (Volt Electric), architect ar; client c2 on project K
-- only. Another company Q: owner z, its client zc. Signed out: anon.
-- What must hold:
--   * clients see only their project's SHARED selections and their own (client) prices; never our cost, internal or
--     withdrawn or unpriced options, "Needs input" allowances or allowance sources;
--   * field without the switch and subs never see a price (installing sub: only items it installs, approved only);
--     field with the switch: client prices, never our cost (answer 7);
--   * architects only when the office switched the screen on (answer 6); other companies and signed-out people nothing;
--   * only owner / admin / office build and share; approvals can't be edited or deleted (owner included); a client can't
--     approve on another project; office approves on the client's behalf only with a note; approve is retry-safe and
--     an overage makes exactly one change-order draft (status identified, amount = the overage at client prices);
--   * allowance amounts need a source document + page; "Needs input" ones are hidden from the client;
--   * bad input refused (links, HTML, C3 numbers, absurd numbers); photos / spec sheets open only on options you may see.
\set ON_ERROR_STOP 1
set client_min_messages = warning;
create temp table failures (why text);
create temp table ids (k text, id uuid); grant all on ids to anon, authenticated;
create temp table toks (k text, t text); grant all on toks to anon, authenticated;
create temp table seen (k text, v text); grant all on seen to anon, authenticated;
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
-- every seeded amount is distinctive (decimals, so no id can contain one by chance)
create function pg_temp.priceless(t text) returns boolean language sql immutable as $$
  select t is not null and t !~* '(517\.83|451\.37|612\.41|777\.19|1543\.29|333\.33|94\.58|COSTNOTE|"price"|"total"|"cost"|usedOther|"allowance|"supplier|overage|overUnder|Kitchen fixtures)'
$$;
create function pg_temp.costless(t text) returns boolean language sql immutable as $$
  select t is not null and t !~* '(333\.33|COSTNOTE|"cost"|unitCost|markupPct)'
$$;
create function pg_temp.co() returns uuid language sql immutable as $$ select 'b5e20000-0000-0000-0000-000000000001'::uuid $$;
create function pg_temp.sel(k text) returns uuid language sql stable as $$ select id from pg_temp.ids where ids.k = $1 $$;
create function pg_temp.n(sql text) returns bigint language plpgsql as $$
declare v bigint; begin begin execute 'select count(*) from (' || sql || ') x' into v; exception when others then v := 0; end; return v; end $$;
create function pg_temp.sel_ids(j jsonb) returns text language sql immutable as $$
  select coalesce(string_agg(e->>'id', ',' order by e->>'id'), '') from jsonb_array_elements(coalesce(j->'selections', '[]'::jsonb)) e
$$;
grant execute on all functions in schema pg_temp to anon, authenticated, service_role;
\o /dev/null

insert into auth.users (id, email) values
 ('b5e10000-0000-0000-0000-0000000000a1','o@sel.test'), ('b5e10000-0000-0000-0000-0000000000a2','f@sel.test'),
 ('b5e10000-0000-0000-0000-0000000000a3','d@sel.test'), ('b5e10000-0000-0000-0000-0000000000a4','m@sel.test'),
 ('b5e10000-0000-0000-0000-0000000000a5','sa@sel.test'), ('b5e10000-0000-0000-0000-0000000000a6','sb@sel.test'),
 ('b5e10000-0000-0000-0000-0000000000a7','c@sel.test'), ('b5e10000-0000-0000-0000-0000000000a8','z@sel.test'),
 ('b5e10000-0000-0000-0000-0000000000a9','zc@sel.test'), ('b5e10000-0000-0000-0000-0000000000b1','ad@sel.test'),
 ('b5e10000-0000-0000-0000-0000000000b2','ar@sel.test'), ('b5e10000-0000-0000-0000-0000000000b3','c2@sel.test');
update public.profiles set full_name = 'Nicole Office' where id = 'b5e10000-0000-0000-0000-0000000000a2';
insert into public.companies (id, name) values ('b5e20000-0000-0000-0000-000000000001','SelCo'), ('b5e20000-0000-0000-0000-000000000002','OtherSel');
insert into private.hub_settings (company_id, mode) values ('b5e20000-0000-0000-0000-000000000001','live'), ('b5e20000-0000-0000-0000-000000000002','live');
insert into public.company_members (company_id, user_id, role, money) values
 ('b5e20000-0000-0000-0000-000000000001','b5e10000-0000-0000-0000-0000000000a1','owner', false),
 ('b5e20000-0000-0000-0000-000000000001','b5e10000-0000-0000-0000-0000000000b1','admin', false),
 ('b5e20000-0000-0000-0000-000000000001','b5e10000-0000-0000-0000-0000000000a2','office', false),
 ('b5e20000-0000-0000-0000-000000000001','b5e10000-0000-0000-0000-0000000000a3','field', false),
 ('b5e20000-0000-0000-0000-000000000001','b5e10000-0000-0000-0000-0000000000a4','field', true),
 ('b5e20000-0000-0000-0000-000000000002','b5e10000-0000-0000-0000-0000000000a8','owner', false);
insert into public.projects (id, company_id, name, hub_ref) values
 ('b5e30000-0000-0000-0000-000000000001','b5e20000-0000-0000-0000-000000000001','J','j1'),
 ('b5e30000-0000-0000-0000-000000000002','b5e20000-0000-0000-0000-000000000001','K','k1'),
 ('b5e30000-0000-0000-0000-000000000003','b5e20000-0000-0000-0000-000000000002','Z1','j1');
insert into public.hub_docs (company_id, path, parent, doc_id, data, money) values
 ('b5e20000-0000-0000-0000-000000000001','projects/j1','projects','j1','{"name":"J"}', false),
 ('b5e20000-0000-0000-0000-000000000001','projects/k1','projects','k1','{"name":"K"}', false),
 ('b5e20000-0000-0000-0000-000000000001','projects/j1/phases/ph1','projects/j1/phases','ph1','{"name":"Tile","start":"2027-03-20","finish":"2027-03-30"}', false),
 ('b5e20000-0000-0000-0000-000000000001','projects/k1/phases/kph','projects/k1/phases','kph','{"name":"K phase","start":"2027-04-01"}', false);
insert into public.hub_files (company_id, id, name, content_type, size_bytes, money, stored) values
 ('b5e20000-0000-0000-0000-000000000001','5e100000000000000000000000000001','faucet-a.jpg','image/jpeg',10,false,true),
 ('b5e20000-0000-0000-0000-000000000001','5e100000000000000000000000000002','faucet-a-spec.pdf','application/pdf',10,false,true),
 ('b5e20000-0000-0000-0000-000000000001','5e100000000000000000000000000003','faucet-b.jpg','image/jpeg',10,false,true),
 ('b5e20000-0000-0000-0000-000000000001','5e100000000000000000000000000004','faucet-b-spec.pdf','application/pdf',10,false,true),
 ('b5e20000-0000-0000-0000-000000000001','5e100000000000000000000000000005','internal.jpg','image/jpeg',10,false,true),
 ('b5e20000-0000-0000-0000-000000000001','5e100000000000000000000000000006','page.html','text/html',10,false,true),
 ('b5e20000-0000-0000-0000-000000000002','5e100000000000000000000000000009','theirs.jpg','image/jpeg',10,false,true);

-- ---------- portals ----------
set role authenticated; select pg_temp.login('b5e10000-0000-0000-0000-0000000000a2');   -- office
insert into ids select 'sa', public.contact_save(pg_temp.co(),null,'Sam Peak','Peak Plumbing','sub','Plumbing','sa@sel.test',null);
insert into ids select 'sb', public.contact_save(pg_temp.co(),null,'Val Volt','Volt Electric','sub','Electrical','sb@sel.test',null);
insert into ids select 'c',  public.contact_save(pg_temp.co(),null,'Cora Client',null,'client',null,'c@sel.test',null);
insert into ids select 'ar', public.contact_save(pg_temp.co(),null,'Ari Architect','Ari Design','architect',null,'ar@sel.test',null);
insert into ids select 'c2', public.contact_save(pg_temp.co(),null,'Kay Client',null,'client',null,'c2@sel.test',null);
insert into ids select 'psa', public.portal_create(pg_temp.sel('sa'), '{b5e30000-0000-0000-0000-000000000001}');
insert into ids select 'psb', public.portal_create(pg_temp.sel('sb'), '{b5e30000-0000-0000-0000-000000000001}');
insert into ids select 'pc',  public.portal_create(pg_temp.sel('c'),  '{b5e30000-0000-0000-0000-000000000001}');
insert into ids select 'par', public.portal_create(pg_temp.sel('ar'), '{b5e30000-0000-0000-0000-000000000001}');
insert into ids select 'pc2', public.portal_create(pg_temp.sel('c2'), '{b5e30000-0000-0000-0000-000000000002}');
insert into toks select 'sa', public.portal_invite(pg_temp.sel('psa'));
insert into toks select 'sb', public.portal_invite(pg_temp.sel('psb'));
insert into toks select 'c',  public.portal_invite(pg_temp.sel('pc'));
insert into toks select 'ar', public.portal_invite(pg_temp.sel('par'));
insert into toks select 'c2', public.portal_invite(pg_temp.sel('pc2'));
-- EAS Framing is our crew: never a contact, so never "installed by"
select pg_temp.blocked($q$select public.contact_save(pg_temp.co(),null,'Eli','EAS Framing LLC','sub','Framing','eas@sel.test',null)$q$, '0 EAS Framing became a sub contact');
reset role;
set role authenticated; select pg_temp.login('b5e10000-0000-0000-0000-0000000000a8');   -- other company's owner
insert into ids select 'zcc', public.contact_save('b5e20000-0000-0000-0000-000000000002',null,'Zed Client',null,'client',null,'zc@sel.test',null);
insert into ids select 'pzc', public.portal_create(pg_temp.sel('zcc'), '{b5e30000-0000-0000-0000-000000000003}');
insert into toks select 'zc', public.portal_invite(pg_temp.sel('pzc'));
reset role;
set role authenticated; select pg_temp.login('b5e10000-0000-0000-0000-0000000000a5'); select public.portal_accept((select t from toks where k = 'sa')); reset role;
set role authenticated; select pg_temp.login('b5e10000-0000-0000-0000-0000000000a6'); select public.portal_accept((select t from toks where k = 'sb')); reset role;
set role authenticated; select pg_temp.login('b5e10000-0000-0000-0000-0000000000a7'); select public.portal_accept((select t from toks where k = 'c')); reset role;
set role authenticated; select pg_temp.login('b5e10000-0000-0000-0000-0000000000b2'); select public.portal_accept((select t from toks where k = 'ar')); reset role;
set role authenticated; select pg_temp.login('b5e10000-0000-0000-0000-0000000000b3'); select public.portal_accept((select t from toks where k = 'c2')); reset role;
set role authenticated; select pg_temp.login('b5e10000-0000-0000-0000-0000000000a9'); select public.portal_accept((select t from toks where k = 'zc')); reset role;

-- ======================================================================= 1. allowances need a source; Needs input
set role authenticated; select pg_temp.login('b5e10000-0000-0000-0000-0000000000a2');   -- office
select pg_temp.blocked($q$select public.selection_allowance_save(pg_temp.co(), 'j1', null, 'Kitchen fixtures', 517.83, null, null)$q$, '1 amount without a source');
select pg_temp.blocked($q$select public.selection_allowance_save(pg_temp.co(), 'j1', null, 'Kitchen fixtures', 517.83, 'Contract Exhibit B', null)$q$, '1 amount without a page');
select pg_temp.blocked($q$select public.selection_allowance_save(pg_temp.co(), 'j1', null, 'Kitchen fixtures', 517.83, 'Contract Exhibit B', '   ')$q$, '1 amount with a blank page');
select pg_temp.blocked($q$select public.selection_allowance_save(pg_temp.co(), 'j1', null, 'X', 50000001, 'Contract', 'p.1')$q$, '1 absurd allowance amount');
select pg_temp.blocked($q$select public.selection_allowance_save(pg_temp.co(), 'j1', null, 'X', -1, 'Contract', 'p.1')$q$, '1 negative allowance');
select pg_temp.blocked($q$select public.selection_allowance_save(pg_temp.co(), 'j1', null, 'X', 'NaN', 'Contract', 'p.1')$q$, '1 NaN allowance');
select pg_temp.blocked($q$select public.selection_allowance_save(pg_temp.co(), 'j1', null, '<img src=x onerror=alert(1)>', null, null, null)$q$, '1 HTML in an allowance name');
select pg_temp.blocked($q$select public.selection_allowance_save(pg_temp.co(), 'j1', null, 'Fixtures', 10, 'Contract SSN 123-45-6789', 'p.1')$q$, '1 C3 number in a source');
insert into ids select 'a1', public.selection_allowance_save(pg_temp.co(), 'j1', null, 'Kitchen fixtures', 517.83, 'Contract Exhibit B', 'p.3, Kitchen fixtures');
insert into ids select 'a2', public.selection_allowance_save(pg_temp.co(), 'j1', null, 'Tile', null, null, null);   -- Needs input
reset role;
-- not the field (with or without the switch), a sub, a client, another company, signed out
set role authenticated; select pg_temp.login('b5e10000-0000-0000-0000-0000000000a4');
select pg_temp.blocked($q$select public.selection_allowance_save(pg_temp.co(), 'j1', null, 'Field try', 1.00, 'Contract', 'p.1')$q$, '1 field (money) writes an allowance');
select pg_temp.blocked($q$select public.selection_terms_save(pg_temp.co(), 'j1', 'cost', 10, 'Contract', 'p.4')$q$, '1 field (money) sets contract terms');
reset role;
set role authenticated; select pg_temp.login('b5e10000-0000-0000-0000-0000000000a3');
select pg_temp.blocked($q$select public.selection_allowance_save(pg_temp.co(), 'j1', null, 'Field try', 1.00, 'Contract', 'p.1')$q$, '1 field writes an allowance');
reset role;
set role authenticated; select pg_temp.login('b5e10000-0000-0000-0000-0000000000a7');
select pg_temp.blocked($q$select public.selection_allowance_save(pg_temp.co(), 'j1', null, 'Client try', 99999.00, 'Contract', 'p.1')$q$, '1 client writes an allowance');
select pg_temp.blocked($q$select public.selection_allowance_save(pg_temp.co(), 'j1', pg_temp.sel('a1'), 'Kitchen fixtures', 99999.00, 'Contract', 'p.1')$q$, '1 client raises their allowance');
reset role;
set role authenticated; select pg_temp.login('b5e10000-0000-0000-0000-0000000000a8');
select pg_temp.blocked($q$select public.selection_allowance_save(pg_temp.co(), 'j1', null, 'Outsider', 1.00, 'Contract', 'p.1')$q$, '1 other company writes an allowance');
reset role;
set role anon;
select pg_temp.blocked($q$select public.selection_allowance_save(pg_temp.co(), 'j1', null, 'Anon', 1.00, 'Contract', 'p.1')$q$, '1 signed out writes an allowance');
select pg_temp.blocked($q$select public.selection_hub_list(pg_temp.co(), 'j1')$q$, '1 signed out reads the list');
select pg_temp.blocked($q$select public.selection_portal_list(pg_temp.co(), 'j1')$q$, '1 signed out reads a portal list');
select pg_temp.blocked($q$select * from public.selections$q$, '1 signed out reads the table');
reset role;
-- terms: markup without where it comes from is refused
set role authenticated; select pg_temp.login('b5e10000-0000-0000-0000-0000000000a2');
select pg_temp.blocked($q$select public.selection_terms_save(pg_temp.co(), 'j1', 'cost', 15, null, null)$q$, '1 terms without a source');
reset role;

-- ======================================================================= 2. no direct writes for anyone (owner included)
set role authenticated; select pg_temp.login('b5e10000-0000-0000-0000-0000000000a1');   -- owner
select pg_temp.blocked($q$insert into public.selections (company_id, project_id, room, category, title) values (pg_temp.co(), 'b5e30000-0000-0000-0000-000000000001', 'R', 'other', 'T')$q$, '2 owner inserts a selection directly');
select pg_temp.blocked($q$update public.selection_allowances set amount = 1 where id = pg_temp.sel('a1')$q$, '2 owner updates an allowance directly');
select pg_temp.blocked($q$insert into public.selection_approvals (company_id, project_id, selection_id, kind, how, person_name, review_text) values (pg_temp.co(), 'b5e30000-0000-0000-0000-000000000001', gen_random_uuid(), 'reopen', 'office_reopen', 'x', 'x')$q$, '2 owner writes an approval directly');
reset role;

-- ======================================================================= 3. selection sheets: building and input checks
set role authenticated; select pg_temp.login('b5e10000-0000-0000-0000-0000000000a2');   -- office
insert into ids select 's1', public.selection_save(pg_temp.co(), 'j1', null, jsonb_build_object('room','Kitchen','category','plumbing','title','Kitchen faucet',
  'allowanceId', pg_temp.sel('a1'), 'phaseId','ph1','leadDays',10,'installedBy', pg_temp.sel('psa'),'notes','Rough-in at 36 in'));
insert into ids select 's2', public.selection_save(pg_temp.co(), 'j1', null, jsonb_build_object('room','Baths','category','tile','title','Bath tile','allowanceId', pg_temp.sel('a2')));
insert into ids select 's3', public.selection_save(pg_temp.co(), 'j1', null, jsonb_build_object('room','Kitchen','category','appliances','title','Range hood','neededBy','2027-02-01'));
insert into ids select 's4', public.selection_save(pg_temp.co(), 'j1', null, jsonb_build_object('room','Office','category','lighting','title','Internal only'));
insert into ids select 's1a', public.selection_option_save(pg_temp.sel('s1'), null, jsonb_build_object('name','Moen Align','maker','Moen','model','7565','finish','Chrome','qty',1,'unit','ea','price',451.37,'leadDays',5,'supplier','Ferguson','supplierUrl','https://www.ferguson.com/product/moen-7565','photos',jsonb_build_array('5e100000000000000000000000000001'),'specs',jsonb_build_array('5e100000000000000000000000000002')));
insert into ids select 's1b', public.selection_option_save(pg_temp.sel('s1'), null, jsonb_build_object('name','Delta Trinsic','maker','Delta','model','9159-BL-DST','finish','Matte Black','qty',1,'price',612.41,'leadDays',14,'photos',jsonb_build_array('5e100000000000000000000000000003'),'specs',jsonb_build_array('5e100000000000000000000000000004')));
insert into ids select 's1c', public.selection_option_save(pg_temp.sel('s1'), null, jsonb_build_object('name','Kohler (price coming)','maker','Kohler'));
insert into ids select 's1d', public.selection_option_save(pg_temp.sel('s1'), null, jsonb_build_object('name','Old pick','price',777.19,'withdrawn',true));
insert into ids select 's2a', public.selection_option_save(pg_temp.sel('s2'), null, jsonb_build_object('name','Porcelain 12x24','qty',120,'unit','sf','price',8.50));
insert into ids select 's3a', public.selection_option_save(pg_temp.sel('s3'), null, jsonb_build_object('name','Zephyr hood','price',1543.29));
insert into ids select 's4a', public.selection_option_save(pg_temp.sel('s4'), null, jsonb_build_object('name','SECRET INTERNAL fixture','price',99.99,'photos',jsonb_build_array('5e100000000000000000000000000005')));
select public.selection_option_cost_save(pg_temp.sel('s1b'), 333.33, 20, 'COSTNOTE supplier quote');
-- bad input
select pg_temp.blocked($q$select public.selection_option_save(pg_temp.sel('s1'), null, '{"name":"x","supplierUrl":"javascript:alert(1)"}')$q$, '3 javascript: supplier link');
select pg_temp.blocked($q$select public.selection_option_save(pg_temp.sel('s1'), null, '{"name":"x","supplierUrl":"http://example.com/x"}')$q$, '3 http: supplier link');
select pg_temp.blocked($q$select public.selection_option_save(pg_temp.sel('s1'), null, '{"name":"x","supplierUrl":"https://example.com/\" onmouseover=\"alert(1)"}')$q$, '3 quote in a supplier link');
select pg_temp.blocked($q$select public.selection_option_save(pg_temp.sel('s1'), null, '{"name":"x","supplierUrl":"https://user@evil.com/"}')$q$, '3 user@host supplier link');
select pg_temp.blocked($q$select public.selection_option_save(pg_temp.sel('s1'), null, '{"name":"<script>alert(1)</script>"}')$q$, '3 HTML in an option name');
select pg_temp.blocked($q$select public.selection_option_save(pg_temp.sel('s1'), null, '{"name":"x","notes":"Pay to routing 123456789 account 987654321"}')$q$, '3 bank numbers in option notes');
select pg_temp.blocked($q$select public.selection_option_save(pg_temp.sel('s1'), null, '{"name":"x","qty":0}')$q$, '3 quantity 0');
select pg_temp.blocked($q$select public.selection_option_save(pg_temp.sel('s1'), null, '{"name":"x","price":-5}')$q$, '3 negative price');
select pg_temp.blocked($q$select public.selection_option_save(pg_temp.sel('s1'), null, '{"name":"x","price":50000001}')$q$, '3 price over $50M');
select pg_temp.blocked($q$select public.selection_option_save(pg_temp.sel('s1'), null, '{"name":"x","price":"NaN"}')$q$, '3 NaN price');
select pg_temp.blocked($q$select public.selection_option_save(pg_temp.sel('s1'), null, '{"name":"x","qty":100000,"price":50000000}')$q$, '3 total over $50M');
select pg_temp.blocked($q$select public.selection_option_save(pg_temp.sel('s1'), null, '{"name":"x","photos":["5e100000000000000000000000000009"]}')$q$, '3 another company''s photo');
select pg_temp.blocked($q$select public.selection_option_save(pg_temp.sel('s1'), null, '{"name":"x","specs":["5e100000000000000000000000000006"]}')$q$, '3 an HTML file as a spec sheet');
select pg_temp.blocked($q$select public.selection_option_save(pg_temp.sel('s1'), null, '{"name":"x","costPrice":1}')$q$, '3 unknown option field');
select pg_temp.blocked($q$select public.selection_save(pg_temp.co(), 'j1', null, '{"room":"R","category":"other","title":"T","status":"approved"}')$q$, '3 server-only status through save');
select pg_temp.blocked($q$select public.selection_save(pg_temp.co(), 'j1', null, '{"room":"R","category":"weapons","title":"T"}')$q$, '3 unknown category');
select pg_temp.blocked(format($q$select public.selection_save(pg_temp.co(), 'j1', null, '{"room":"R","category":"other","title":"T","installedBy":"%s"}')$q$, pg_temp.sel('pc')), '3 installed by a client portal');
select pg_temp.blocked(format($q$select public.selection_save(pg_temp.co(), 'j1', null, '{"room":"R","category":"other","title":"T","installedBy":"%s"}')$q$, pg_temp.sel('pzc')), '3 installed by another company''s portal');
select pg_temp.blocked(format($q$select public.selection_save(pg_temp.co(), 'j1', null, '{"room":"R","category":"other","title":"T","allowanceId":"%s"}')$q$, gen_random_uuid()), '3 allowance of nowhere');
select pg_temp.blocked($q$select public.selection_save(pg_temp.co(), 'j1', null, '{"room":"R","category":"other","title":"T","phaseId":"kph"}')$q$, '3 phase of another project');
-- sharing: a Needs-input allowance or no priced option can't be shared
select pg_temp.blocked($q$select public.selection_share(pg_temp.sel('s2'), true)$q$, '3 shared with a Needs-input allowance');
reset role;
set role authenticated; select pg_temp.login('b5e10000-0000-0000-0000-0000000000a4');   -- field with money
select pg_temp.blocked($q$select public.selection_share(pg_temp.sel('s1'), true)$q$, '3 field (money) shares a sheet');
select pg_temp.blocked($q$select public.selection_save(pg_temp.co(), 'j1', null, '{"room":"R","category":"other","title":"T"}')$q$, '3 field (money) builds a selection');
select pg_temp.blocked($q$select public.selection_option_save(pg_temp.sel('s1'), pg_temp.sel('s1b'), '{"name":"Delta Trinsic","price":1}')$q$, '3 field (money) changes a price');
select pg_temp.blocked($q$select public.selection_option_cost_save(pg_temp.sel('s1b'), 1, 1, null)$q$, '3 field (money) writes our cost');
reset role;
set role authenticated; select pg_temp.login('b5e10000-0000-0000-0000-0000000000a3');   -- field
select pg_temp.blocked($q$select public.selection_share(pg_temp.sel('s1'), true)$q$, '3 field shares a sheet');
reset role;
set role authenticated; select pg_temp.login('b5e10000-0000-0000-0000-0000000000a7');   -- client
select pg_temp.blocked($q$select public.selection_share(pg_temp.sel('s4'), true)$q$, '3 client shares an internal sheet');
select pg_temp.blocked($q$select public.selection_option_save(pg_temp.sel('s1'), pg_temp.sel('s1b'), '{"name":"Delta Trinsic","price":1}')$q$, '3 client changes their price');
reset role;
set role authenticated; select pg_temp.login('b5e10000-0000-0000-0000-0000000000a8');   -- other company
select pg_temp.blocked($q$select public.selection_share(pg_temp.sel('s1'), true)$q$, '3 other company shares our sheet');
select pg_temp.blocked($q$select public.selection_delete(pg_temp.sel('s4'))$q$, '3 other company deletes our selection');
reset role;
-- admin and office share
set role authenticated; select pg_temp.login('b5e10000-0000-0000-0000-0000000000b1');   -- admin
select pg_temp.allowed($q$select public.selection_share(pg_temp.sel('s1'), true)$q$, '3 admin can''t share');
reset role;
set role authenticated; select pg_temp.login('b5e10000-0000-0000-0000-0000000000a2');   -- office
select pg_temp.allowed($q$select public.selection_share(pg_temp.sel('s3'), true)$q$, '3 office can''t share');
select pg_temp.check((public.selection_hub_list(pg_temp.co(), 'j1')->'selections') @> jsonb_build_array(jsonb_build_object('id', pg_temp.sel('s1'), 'neededBy', '2027-03-10')),
  '3 needed-by not linked to the phase (start − lead days)');
select pg_temp.check((select bool_or((a->>'needsInput')::boolean) from jsonb_array_elements(public.selection_hub_list(pg_temp.co(), 'j1')->'allowances') a where a->>'id' = pg_temp.sel('a2')::text),
  '3 a Needs-input allowance isn''t marked for the office');
reset role;

-- ======================================================================= 4. who reads what, before any approval
-- field without the switch: no prices anywhere, approved items only (none yet), no table rows
set role authenticated; select pg_temp.login('b5e10000-0000-0000-0000-0000000000a3');
select pg_temp.check(public.selection_hub_list(pg_temp.co(), 'j1') = '{"mode":"field","selections":[]}'::jsonb, '4 field (no money) list is not the empty no-price view');
select pg_temp.check(pg_temp.n('select 1 from public.selections') + pg_temp.n('select 1 from public.selection_options') + pg_temp.n('select 1 from public.selection_allowances')
  + pg_temp.n('select 1 from public.selection_option_costs') = 0, '4 field (no money) reads selection tables');
select pg_temp.blocked($q$select public.selection_due(pg_temp.co())$q$, '4 field (no money) reads the due list');
select pg_temp.blocked($q$select public.selection_estimate_lines(pg_temp.co(), 'j1')$q$, '4 field reads estimate lines');
reset role;
-- field with the switch: client prices yes, our cost never (answer 7)
set role authenticated; select pg_temp.login('b5e10000-0000-0000-0000-0000000000a4');
select pg_temp.check(public.selection_hub_list(pg_temp.co(), 'j1')::text like '%612.41%', '4 field (money) doesn''t see client prices');
select pg_temp.check(pg_temp.costless(public.selection_hub_list(pg_temp.co(), 'j1')::text), '4 field (money) sees our cost or markup');
select pg_temp.check(pg_temp.n('select 1 from public.selection_option_costs') = 0, '4 field (money) reads the cost table');
select pg_temp.blocked($q$select public.selection_estimate_lines(pg_temp.co(), 'j1')$q$, '4 field (money) reads estimate lines');
reset role;
-- office sees our cost
set role authenticated; select pg_temp.login('b5e10000-0000-0000-0000-0000000000a2');
select pg_temp.check(public.selection_hub_list(pg_temp.co(), 'j1')::text like '%333.33%', '4 office doesn''t see our cost');
reset role;
-- client: shared selections only, their prices only; no internal, withdrawn or unpriced options; no Needs-input allowance or sources
set role authenticated; select pg_temp.login('b5e10000-0000-0000-0000-0000000000a7');
select pg_temp.check(pg_temp.sel_ids(public.selection_portal_list(pg_temp.co(), 'j1')) = (select string_agg(id::text, ',' order by id::text) from pg_temp.ids where k in ('s1', 's3')), '4 client sees unshared selections or misses shared ones');
select pg_temp.check(public.selection_portal_list(pg_temp.co(), 'j1')::text like '%612.41%' and public.selection_portal_list(pg_temp.co(), 'j1')::text like '%517.83%', '4 client doesn''t see their prices / allowance');
select pg_temp.check(pg_temp.costless(public.selection_portal_list(pg_temp.co(), 'j1')::text), '4 client sees our cost or markup');
select pg_temp.check(public.selection_portal_list(pg_temp.co(), 'j1')::text !~ '(SECRET INTERNAL|777\.19|Old pick|price coming|Exhibit B|sourceDoc|"Tile"|needsInput|Bath tile)', '4 client sees internal / withdrawn / unpriced options, a source, or a Needs-input allowance');
select pg_temp.check(public.portal_context(pg_temp.co())::text like '%"selections"%', '4 client menu has no Selections');
select pg_temp.check(pg_temp.n('select 1 from public.selections') + pg_temp.n('select 1 from public.selection_options') + pg_temp.n('select 1 from public.selection_option_costs') = 0, '4 client reads selection tables');
select pg_temp.blocked($q$select public.selection_hub_list(pg_temp.co(), 'j1')$q$, '4 client reads the staff list');
select pg_temp.check(public.selection_review(pg_temp.sel('s1'), pg_temp.sel('s1b'), 'en') like 'I approve Option B: Delta Trinsic, Delta 9159-BL-DST, Matte Black, 1 ea × $612.41 = $612.41. This is $94.58 over the "Kitchen fixtures" allowance%', '4 review text wrong: ' || coalesce(public.selection_review(pg_temp.sel('s1'), pg_temp.sel('s1b'), 'en'), 'null'));
select pg_temp.check(public.selection_review(pg_temp.sel('s1'), pg_temp.sel('s1b'), 'es') like 'Apruebo la Opción B:%', '4 Spanish review text');
select pg_temp.blocked($q$select public.selection_review(pg_temp.sel('s4'), pg_temp.sel('s4a'), 'en')$q$, '4 client reads the review of an internal selection');
reset role;
-- client of ANOTHER project of the same company, subs (nothing approved yet), architect (screen off), other company
set role authenticated; select pg_temp.login('b5e10000-0000-0000-0000-0000000000b3');
select pg_temp.check(public.selection_portal_list(pg_temp.co(), 'j1') = '{"selections":[]}'::jsonb and public.selection_portal_list(pg_temp.co(), 'k1')::text not like '%Kitchen%', '4 client of project K reads project J');
reset role;
set role authenticated; select pg_temp.login('b5e10000-0000-0000-0000-0000000000a5');
select pg_temp.check(public.selection_portal_list(pg_temp.co(), 'j1')->'selections' = '[]'::jsonb, '4 sub sees an unapproved selection');
select pg_temp.check(public.portal_context(pg_temp.co())::text not like '%"selections"%', '4 sub menu has Selections before anything is approved');
reset role;
set role authenticated; select pg_temp.login('b5e10000-0000-0000-0000-0000000000b2');
select pg_temp.check(public.selection_portal_list(pg_temp.co(), 'j1') = '{"selections":[]}'::jsonb, '4 architect sees selections with the screen off');
reset role;
set role authenticated; select pg_temp.login('b5e10000-0000-0000-0000-0000000000a8');
select pg_temp.blocked($q$select public.selection_hub_list(pg_temp.co(), 'j1')$q$, '4 other company reads our list');
select pg_temp.blocked($q$select public.selection_due(pg_temp.co())$q$, '4 other company reads our due list');
select pg_temp.check(public.selection_portal_list(pg_temp.co(), 'j1') = '{"selections":[]}'::jsonb, '4 other company reads a portal list');
select pg_temp.check(pg_temp.n('select 1 from public.selections') + pg_temp.n('select 1 from public.selection_allowances') = 0, '4 other company reads selection tables');
select pg_temp.blocked(format($q$select public.selection_portal_list_as(%L, 'j1')$q$, pg_temp.sel('pc')), '4 other company opens our client as them');
reset role;
set role authenticated; select pg_temp.login('b5e10000-0000-0000-0000-0000000000a9');   -- other company's client
select pg_temp.check(public.selection_portal_list(pg_temp.co(), 'j1') = '{"selections":[]}'::jsonb, '4 another company''s client reads our list');
reset role;
-- "Open as them": office yes (exactly the client's list), field no
set role authenticated; select pg_temp.login('b5e10000-0000-0000-0000-0000000000a2');
select pg_temp.check(pg_temp.sel_ids(public.selection_portal_list_as(pg_temp.sel('pc'), 'j1')) = (select string_agg(id::text, ',' order by id::text) from pg_temp.ids where k in ('s1', 's3')), '4 Open as them differs');
reset role;
set role authenticated; select pg_temp.login('b5e10000-0000-0000-0000-0000000000a4');
select pg_temp.blocked(format($q$select public.selection_portal_list_as(%L, 'j1')$q$, pg_temp.sel('pc')), '4 field opens a client as them');
reset role;

-- ======================================================================= 5. approving
-- not field, subs, architects, a client of another project, another company's client
set role authenticated; select pg_temp.login('b5e10000-0000-0000-0000-0000000000a4');
select pg_temp.blocked($q$select public.selection_approve(pg_temp.sel('s1'), pg_temp.sel('s1b'), 'en', 'idem-field-0001')$q$, '5 field (money) approves');
select pg_temp.blocked($q$select public.selection_approve(pg_temp.sel('s1'), pg_temp.sel('s1b'), 'en', 'idem-field-0002', 'phone call')$q$, '5 field (money) approves on behalf');
reset role;
set role authenticated; select pg_temp.login('b5e10000-0000-0000-0000-0000000000a3');
select pg_temp.blocked($q$select public.selection_approve(pg_temp.sel('s1'), pg_temp.sel('s1b'), 'en', 'idem-field-0003', 'phone call')$q$, '5 field approves on behalf');
reset role;
set role authenticated; select pg_temp.login('b5e10000-0000-0000-0000-0000000000a5');
select pg_temp.blocked($q$select public.selection_approve(pg_temp.sel('s1'), pg_temp.sel('s1b'), 'en', 'idem-sub-00001')$q$, '5 sub approves');
reset role;
set role authenticated; select pg_temp.login('b5e10000-0000-0000-0000-0000000000b2');
select pg_temp.blocked($q$select public.selection_approve(pg_temp.sel('s1'), pg_temp.sel('s1b'), 'en', 'idem-arch-0001')$q$, '5 architect approves');
reset role;
set role authenticated; select pg_temp.login('b5e10000-0000-0000-0000-0000000000b3');
select pg_temp.blocked($q$select public.selection_approve(pg_temp.sel('s1'), pg_temp.sel('s1b'), 'en', 'idem-otherp-01')$q$, '5 a client approves on another project');
reset role;
set role authenticated; select pg_temp.login('b5e10000-0000-0000-0000-0000000000a9');
select pg_temp.blocked($q$select public.selection_approve(pg_temp.sel('s1'), pg_temp.sel('s1b'), 'en', 'idem-otherco-1')$q$, '5 another company''s client approves');
reset role;
set role authenticated; select pg_temp.login('b5e10000-0000-0000-0000-0000000000a2');
select pg_temp.blocked($q$select public.selection_approve(pg_temp.sel('s1'), pg_temp.sel('s1b'), 'en', 'idem-office-01')$q$, '5 office approves without a note');
reset role;
-- the client: not unpriced, withdrawn, another selection's or an internal selection's option; no bad key
set role authenticated; select pg_temp.login('b5e10000-0000-0000-0000-0000000000a7');
select pg_temp.blocked($q$select public.selection_approve(pg_temp.sel('s1'), pg_temp.sel('s1c'), 'en', 'idem-c-000001')$q$, '5 client approves an unpriced option');
select pg_temp.blocked($q$select public.selection_approve(pg_temp.sel('s1'), pg_temp.sel('s1d'), 'en', 'idem-c-000002')$q$, '5 client approves a withdrawn option');
select pg_temp.blocked($q$select public.selection_approve(pg_temp.sel('s1'), pg_temp.sel('s3a'), 'en', 'idem-c-000003')$q$, '5 client approves another selection''s option');
select pg_temp.blocked($q$select public.selection_approve(pg_temp.sel('s4'), pg_temp.sel('s4a'), 'en', 'idem-c-000004')$q$, '5 client approves an internal (unshared) selection');
select pg_temp.blocked($q$select public.selection_approve(pg_temp.sel('s1'), pg_temp.sel('s1b'), 'en', 'x')$q$, '5 approve without a proper retry key');
select pg_temp.blocked($q$select public.selection_approve(pg_temp.sel('s1'), pg_temp.sel('s1b'), 'en', 'idem-c-000005', 'I am the office')$q$, '5 client approves "on behalf" with a note');
-- approve Option B: $94.58 over → one change-order draft
insert into seen select 'ap1', (public.selection_approve(pg_temp.sel('s1'), pg_temp.sel('s1b'), 'en', 'idem-cora-0001'))->>'approval';
-- double click / retry: same record, no second draft
insert into seen select 'ap1b', (public.selection_approve(pg_temp.sel('s1'), pg_temp.sel('s1b'), 'en', 'idem-cora-0001'))->>'approval';
select pg_temp.blocked($q$select public.selection_approve(pg_temp.sel('s1'), pg_temp.sel('s1a'), 'en', 'idem-cora-0002')$q$, '5 client approves twice (a different option)');
reset role;
select pg_temp.check((select v from seen where k = 'ap1') = (select v from seen where k = 'ap1b'), '5 a retry made a second approval');
select pg_temp.check((select count(*) from public.selection_approvals where selection_id = pg_temp.sel('s1')) = 1, '5 approvals for s1 not exactly one');
select pg_temp.check((select person_name = 'Cora Client' and how = 'portal' and person_id = 'b5e10000-0000-0000-0000-0000000000a7' and unit_price = 612.41
                             and line_total = 612.41 and allowance_amount = 517.83 and over_under = 94.58 and overage = 94.58 and at > now() - interval '1 minute'
                             and review_text like 'I approve Option B:%$94.58 over%'
                        from public.selection_approvals where id = (select v::uuid from seen where k = 'ap1')), '5 approval record wrong (name, how, price, over/under, server time, text)');
select pg_temp.check((select count(*) from public.hub_docs where company_id = pg_temp.co() and parent = 'projects/j1/changeOrders') = 1, '5 not exactly one change-order draft');
select pg_temp.check((select data->>'status' = 'identified' and (data->>'amount')::numeric = 94.58 and money
                             and data->>'description' = 'Selections over allowance: Kitchen fixtures'
                             and data->>'notes' like '%Markup: Needs input%' and data->>'notes' like '%Check contract for deadline%'
                             and data->>'notes' like '%Cora Client%'
                        from public.hub_docs where company_id = pg_temp.co() and parent = 'projects/j1/changeOrders'), '5 change-order draft wrong (status, amount, markup Needs input, deadline flag, source)');
select pg_temp.check((select status from public.selection_purchasing where selection_id = pg_temp.sel('s1')) = 'to_order', '5 approved pick not on the order list');
-- office on the client's behalf (an upgrade with no allowance: full price on a draft)
set role authenticated; select pg_temp.login('b5e10000-0000-0000-0000-0000000000a2');
select pg_temp.blocked($q$select public.selection_approve(pg_temp.sel('s3'), pg_temp.sel('s3a'), 'en', 'idem-off-00001', '   ')$q$, '5 office on behalf with a blank note');
insert into seen select 'ap3', (public.selection_approve(pg_temp.sel('s3'), pg_temp.sel('s3a'), 'en', 'idem-off-00002', 'Phone call 12/9 10:20, talked to Cora'))->>'approval';
reset role;
select pg_temp.check((select how = 'office_on_behalf' and person_name = 'Nicole Office' and note like 'Phone call%' from public.selection_approvals where id = (select v::uuid from seen where k = 'ap3')), '5 on-behalf record wrong');
select pg_temp.check((select count(*) from public.hub_docs where company_id = pg_temp.co() and parent = 'projects/j1/changeOrders' and (data->>'amount')::numeric = 1543.29
                        and data->>'description' like 'Selections upgrade (no allowance)%') = 1, '5 upgrade without allowance: no full-price draft');
set role authenticated; select pg_temp.login('b5e10000-0000-0000-0000-0000000000a7');   -- the client sees how it was approved
select pg_temp.check((select e->'approval'->>'how' = 'office_on_behalf' and e->'approval'->>'note' like 'Phone call%' and e->'approval'->>'by' = 'Nicole Office'
                        from jsonb_array_elements(public.selection_portal_list(pg_temp.co(), 'j1')->'selections') e where e->>'id' = pg_temp.sel('s3')::text), '5 client doesn''t see "approved on your behalf"');
select pg_temp.check((select (a->>'over')::numeric = 94.58 and (a->>'used')::numeric = 612.41 from jsonb_array_elements(public.selection_portal_list(pg_temp.co(), 'j1')->'allowances') a), '5 client running total wrong');
reset role;

-- ======================================================================= 6. approval records can't be changed or deleted
set role authenticated; select pg_temp.login('b5e10000-0000-0000-0000-0000000000a1');   -- owner
select pg_temp.blocked($q$update public.selection_approvals set unit_price = 1$q$, '6 owner edits an approval');
select pg_temp.blocked($q$delete from public.selection_approvals$q$, '6 owner deletes an approval');
select pg_temp.blocked($q$select public.selection_delete(pg_temp.sel('s1'))$q$, '6 owner deletes an approved selection (and its record)');
select pg_temp.blocked($q$select public.selection_option_delete(pg_temp.sel('s1b'))$q$, '6 owner deletes the approved option');
select pg_temp.blocked($q$select public.selection_option_save(pg_temp.sel('s1'), pg_temp.sel('s1b'), '{"name":"Delta Trinsic","maker":"Delta","model":"9159-BL-DST","finish":"Matte Black","qty":1,"price":1.00}')$q$, '6 owner rewrites the approved price');
select pg_temp.blocked($q$select public.selection_share(pg_temp.sel('s1'), false)$q$, '6 owner recalls an approved selection');
reset role;
-- not even the database owner, outside of deleting the project
select pg_temp.blocked($q$update public.selection_approvals set review_text = 'changed'$q$, '6 database owner edits an approval');
select pg_temp.blocked($q$delete from public.selection_approvals where selection_id = pg_temp.sel('s1')$q$, '6 database owner deletes an approval');

-- ======================================================================= 7. no-price views after approval; files
set role authenticated; select pg_temp.login('b5e10000-0000-0000-0000-0000000000a5');   -- Peak installs s1
select pg_temp.check(pg_temp.sel_ids(public.selection_portal_list(pg_temp.co(), 'j1')) = pg_temp.sel('s1')::text, '7 Peak doesn''t get exactly the item it installs');
select pg_temp.check(pg_temp.priceless(public.selection_portal_list(pg_temp.co(), 'j1')::text) and public.selection_portal_list(pg_temp.co(), 'j1')::text like '%9159-BL-DST%'
                     and public.selection_portal_list(pg_temp.co(), 'j1')::text !~ '(Moen|Kohler|Old pick)', '7 Peak sees a price, an allowance, or options that weren''t chosen');
select pg_temp.check(public.portal_context(pg_temp.co())::text like '%"selections"%', '7 Peak''s menu has no Selections');
select pg_temp.check(public.selection_file('b5e30000-0000-0000-0000-000000000001', '5e100000000000000000000000000004') = pg_temp.co(), '7 Peak can''t open the chosen spec sheet');
select pg_temp.check(public.selection_file('b5e30000-0000-0000-0000-000000000001', '5e100000000000000000000000000002') is null, '7 Peak opens an unchosen option''s spec sheet');
select pg_temp.check(not private.sel_object_ok(pg_temp.co()::text || '/5e100000000000000000000000000002') and private.sel_object_ok(pg_temp.co()::text || '/5e100000000000000000000000000004'), '7 storage rule differs for Peak');
select pg_temp.blocked($q$select public.selection_purchase_set(pg_temp.sel('s1'), 'delivered', null, null)$q$, '7 sub sets the order status');
reset role;
set role authenticated; select pg_temp.login('b5e10000-0000-0000-0000-0000000000a6');   -- Volt installs nothing
select pg_temp.check(public.selection_portal_list(pg_temp.co(), 'j1')->'selections' = '[]'::jsonb, '7 Volt sees another sub''s item');
select pg_temp.check(public.selection_file('b5e30000-0000-0000-0000-000000000001', '5e100000000000000000000000000004') is null, '7 Volt opens Peak''s spec sheet');
select pg_temp.check(public.portal_context(pg_temp.co())::text not like '%"selections"%', '7 Volt''s menu has Selections');
reset role;
set role authenticated; select pg_temp.login('b5e10000-0000-0000-0000-0000000000a3');   -- field without the switch
select pg_temp.check(pg_temp.sel_ids(public.selection_hub_list(pg_temp.co(), 'j1')) = (select string_agg(id::text, ',' order by id::text) from pg_temp.ids where k in ('s1', 's3')), '7 field no-price list wrong');
select pg_temp.check(pg_temp.priceless(public.selection_hub_list(pg_temp.co(), 'j1')::text), '7 field (no money) sees a price');
reset role;
set role authenticated; select pg_temp.login('b5e10000-0000-0000-0000-0000000000a7');   -- client files
select pg_temp.check(public.selection_file('b5e30000-0000-0000-0000-000000000001', '5e100000000000000000000000000001') = pg_temp.co(), '7 client can''t open an option photo');
select pg_temp.check(public.selection_file('b5e30000-0000-0000-0000-000000000001', '5e100000000000000000000000000005') is null, '7 client opens an internal option''s photo');
reset role;
set role authenticated; select pg_temp.login('b5e10000-0000-0000-0000-0000000000b2');   -- architect: off
select pg_temp.check(public.selection_portal_list(pg_temp.co(), 'j1') = '{"selections":[]}'::jsonb and public.selection_file('b5e30000-0000-0000-0000-000000000001', '5e100000000000000000000000000004') is null, '7 architect sees selections with the screen off');
reset role;
set role authenticated; select pg_temp.login('b5e10000-0000-0000-0000-0000000000a2');   -- office switches it on (answer 6)
select public.portal_save_screens(pg_temp.sel('par'), '[{"screen":"overview","fields":["address"]},{"screen":"selections","fields":[]}]');
select pg_temp.blocked(format($q$select public.portal_save_screens(%L, '[{"screen":"selections","mode":"pick","pick":["x"]}]')$q$, pg_temp.sel('par')), '7 selections screen in pick mode');
-- the Portals page preview still works with the screen on, and shows no selection rows through the old screen reader
select pg_temp.check((public.portal_preview(pg_temp.sel('par'), 'b5e30000-0000-0000-0000-000000000001')->'rows'->'selections') = '[]'::jsonb
                     and (public.portal_preview(pg_temp.sel('par'), 'b5e30000-0000-0000-0000-000000000001')->'menu')::text like '%"selections"%', '7 Portals preview with the selections screen on');
reset role;
set role authenticated; select pg_temp.login('b5e10000-0000-0000-0000-0000000000b2');
select pg_temp.check(pg_temp.sel_ids(public.selection_portal_list(pg_temp.co(), 'j1')) = (select string_agg(id::text, ',' order by id::text) from pg_temp.ids where k in ('s1', 's3'))
                     and pg_temp.priceless(public.selection_portal_list(pg_temp.co(), 'j1')::text), '7 architect (on) list wrong or priced');
select pg_temp.check(public.selection_file('b5e30000-0000-0000-0000-000000000001', '5e100000000000000000000000000004') = pg_temp.co()
                     and public.selection_file('b5e30000-0000-0000-0000-000000000001', '5e100000000000000000000000000001') is null, '7 architect files wrong');
select pg_temp.check(public.portal_context(pg_temp.co())::text like '%"selections"%', '7 architect menu has no Selections when on');
reset role;
set role authenticated; select pg_temp.login('b5e10000-0000-0000-0000-0000000000a8');   -- other company: no file
select pg_temp.check(public.selection_file('b5e30000-0000-0000-0000-000000000001', '5e100000000000000000000000000004') is null
                     and not private.sel_object_ok(pg_temp.co()::text || '/5e100000000000000000000000000004'), '7 other company opens our spec sheet');
reset role;

-- ======================================================================= 8. reopen, order list
set role authenticated; select pg_temp.login('b5e10000-0000-0000-0000-0000000000a4');   -- field with money
select pg_temp.blocked($q$select public.selection_reopen(pg_temp.sel('s1'), 'client changed mind')$q$, '8 field (money) reopens');
reset role;
set role authenticated; select pg_temp.login('b5e10000-0000-0000-0000-0000000000a7');   -- client
select pg_temp.blocked($q$select public.selection_reopen(pg_temp.sel('s1'), 'I changed my mind')$q$, '8 client reopens by themselves');
reset role;
set role authenticated; select pg_temp.login('b5e10000-0000-0000-0000-0000000000a2');   -- office
select pg_temp.blocked($q$select public.selection_reopen(pg_temp.sel('s1'), '  ')$q$, '8 reopen without a reason');
select pg_temp.allowed($q$select public.selection_reopen(pg_temp.sel('s1'), 'Client asked for the chrome one (call 12/10)')$q$, '8 office can''t reopen');
reset role;
select pg_temp.check((select status = 'open' and approved_option is null from public.selections where id = pg_temp.sel('s1'))
                     and (select count(*) from public.selection_approvals where selection_id = pg_temp.sel('s1')) = 2
                     and (select kind = 'reopen' and how = 'office_reopen' and person_name = 'Nicole Office' from public.selection_approvals where selection_id = pg_temp.sel('s1') order by seq desc limit 1)
                     and not exists (select 1 from public.selection_purchasing where selection_id = pg_temp.sel('s1')), '8 reopen didn''t add a record row / reopen');
set role authenticated; select pg_temp.login('b5e10000-0000-0000-0000-0000000000a7');   -- client picks A: under, no new draft
select public.selection_approve(pg_temp.sel('s1'), pg_temp.sel('s1a'), 'en', 'idem-cora-0003');
reset role;
select pg_temp.check((select count(*) from public.hub_docs where company_id = pg_temp.co() and parent = 'projects/j1/changeOrders') = 2, '8 an under-allowance pick made a change-order draft');
select pg_temp.check((select over_under = -66.46 and overage = 0 from public.selection_approvals where selection_id = pg_temp.sel('s1') order by seq desc limit 1), '8 under-allowance numbers wrong');
set role authenticated; select pg_temp.login('b5e10000-0000-0000-0000-0000000000a3');   -- field without the switch
select pg_temp.blocked($q$select public.selection_purchase_set(pg_temp.sel('s1'), 'ordered', null, 'SO-1')$q$, '8 field (no money) sets the order status');
reset role;
set role authenticated; select pg_temp.login('b5e10000-0000-0000-0000-0000000000a4');   -- field with the switch orders it
select pg_temp.allowed($q$select public.selection_purchase_set(pg_temp.sel('s1'), 'ordered', '2026-12-10', 'SO-4471')$q$, '8 field (money) can''t mark ordered');
select pg_temp.blocked($q$select public.selection_purchase_set(pg_temp.sel('s1'), 'ordered', null, '<b>x</b>')$q$, '8 HTML order number');
select pg_temp.blocked($q$select public.selection_purchase_set(pg_temp.sel('s4'), 'ordered', null, null)$q$, '8 an unapproved selection ordered');
reset role;
set role authenticated; select pg_temp.login('b5e10000-0000-0000-0000-0000000000a2');
select pg_temp.blocked($q$select public.selection_reopen(pg_temp.sel('s1'), 'too late')$q$, '8 reopened after it was ordered');
reset role;
set role authenticated; select pg_temp.login('b5e10000-0000-0000-0000-0000000000a5');   -- Peak sees "ordered", no price
select pg_temp.check((public.selection_portal_list(pg_temp.co(), 'j1')->'selections'->0->>'state') = 'ordered' and pg_temp.priceless(public.selection_portal_list(pg_temp.co(), 'j1')::text)
                     and public.selection_portal_list(pg_temp.co(), 'j1')::text not like '%SO-4471%', '8 Peak doesn''t see "ordered" (or sees the order number / price)');
reset role;

-- ======================================================================= 9. reminders (office presses it; nothing automatic)
set role authenticated; select pg_temp.login('b5e10000-0000-0000-0000-0000000000a2');
insert into ids select 's5', public.selection_save(pg_temp.co(), 'j1', null, jsonb_build_object('room','Living','category','paint','title','Wall paint','neededBy', to_char(current_date + 3, 'YYYY-MM-DD')));
select public.selection_option_save(pg_temp.sel('s5'), null, '{"name":"SW Alabaster","price":61.25}');
select public.selection_share(pg_temp.sel('s5'), true);
select pg_temp.check(public.selection_due(pg_temp.co())::text like '%Wall paint%', '9 due list misses a selection due in 3 days');
select pg_temp.blocked(format($q$select public.selection_remind(pg_temp.co(), 'j1', %L, null)$q$, pg_temp.sel('psa')), '9 reminder to a sub portal');
select pg_temp.blocked(format($q$select public.selection_remind(pg_temp.co(), 'j1', %L, null)$q$, pg_temp.sel('pc2')), '9 reminder to a client of another project');
select pg_temp.check(public.selection_remind(pg_temp.co(), 'j1', pg_temp.sel('pc'), 'Paint colour needed this week') = 1, '9 reminder count wrong');
select pg_temp.blocked(format($q$select public.selection_remind(pg_temp.co(), 'j1', %L, null)$q$, pg_temp.sel('pc')), '9 two reminders in a minute');
reset role;
set role authenticated; select pg_temp.login('b5e10000-0000-0000-0000-0000000000a4');
select pg_temp.blocked(format($q$select public.selection_remind(pg_temp.co(), 'j1', %L, null)$q$, pg_temp.sel('pc')), '9 field (money) sends a reminder');
reset role;
set role authenticated; select pg_temp.login('b5e10000-0000-0000-0000-0000000000a7');
select pg_temp.check((public.selection_portal_list(pg_temp.co(), 'j1')->'reminder'->>'count')::int = 1, '9 client doesn''t see the reminder notice');
select pg_temp.check(pg_temp.n('select 1 from public.selection_reminders') = 0, '9 client reads the reminder log table');
reset role;
select pg_temp.blocked($q$update public.selection_reminders set due_count = 9$q$, '9 reminder log edited');

-- ======================================================================= 10. copy, delete, needed-by moves
set role authenticated; select pg_temp.login('b5e10000-0000-0000-0000-0000000000a2');
select pg_temp.check(public.selection_copy_from(pg_temp.co(), 'j1', 'k1') = 5, '10 copy count wrong');
reset role;
select pg_temp.check(not exists (select 1 from public.selection_options o join public.selections s on s.id = o.selection_id
                                  where s.project_id = 'b5e30000-0000-0000-0000-000000000002' and (o.client_price is not null or o.withdrawn or s.shared or s.allowance_id is not null)), '10 copy carried prices, sharing or allowances');
set role authenticated; select pg_temp.login('b5e10000-0000-0000-0000-0000000000a8');
select pg_temp.blocked($q$select public.selection_copy_from(pg_temp.co(), 'j1', 'k1')$q$, '10 other company copies our sheets');
reset role;
-- a moved phase: needed-by follows and the office sees "Needed-by changed"
update public.hub_docs set data = data || '{"start":"2027-03-27"}' where company_id = pg_temp.co() and path = 'projects/j1/phases/ph1';
set role authenticated; select pg_temp.login('b5e10000-0000-0000-0000-0000000000a2');
select pg_temp.check((select e->>'neededBy' = '2027-03-17' and (e->>'neededChanged')::boolean from jsonb_array_elements(public.selection_hub_list(pg_temp.co(), 'j1')->'selections') e where e->>'id' = pg_temp.sel('s1')::text), '10 moved phase not followed / not flagged');
select public.selection_needed_ok(pg_temp.sel('s1'));
select pg_temp.check((select not (e ? 'neededChanged') from jsonb_array_elements(public.selection_hub_list(pg_temp.co(), 'j1')->'selections') e where e->>'id' = pg_temp.sel('s1')::text), '10 "Needed-by changed" not cleared');
select pg_temp.allowed($q$select public.selection_delete(pg_temp.sel('s4'))$q$, '10 office can''t delete an unapproved selection');
reset role;

-- ======================================================================= 11. a deleted project takes its records with it
delete from public.projects where id = 'b5e30000-0000-0000-0000-000000000001';
select pg_temp.check(not exists (select 1 from public.selection_approvals where company_id = pg_temp.co())
                     and not exists (select 1 from public.selections where project_id = 'b5e30000-0000-0000-0000-000000000001'), '11 project delete left selection records');
-- ======================================================================= 12. earlier migrations' portal screens survive 0043
-- 0043 re-creates portal_screen_list / portal_save_screens after 0042 did (integration 2026-12-10): 0042's client
-- "updates" screen must still be there, still whole-screen only, and still refused for subs.
select pg_temp.check('updates' = any (private.portal_screen_list()) and 'selections' = any (private.portal_screen_list())
                     and 'changes' = any (private.portal_screen_list()), '12 a portal screen from an earlier migration was dropped');
select pg_temp.check(not private.portal_kind_ok('sub', 'updates') and private.portal_kind_ok('client', 'updates'), '12 client updates allowed for subs / refused for clients');
select pg_temp.check(position('''updates''' in pg_get_functiondef('public.portal_save_screens(uuid, jsonb)'::regprocedure)) > 0
                     and position('> 15' in pg_get_functiondef('public.portal_save_screens(uuid, jsonb)'::regprocedure)) > 0, '12 portal_save_screens lost 0042''s updates rules or the 15-screen limit');
\o

select case when count(*) = 0 then 'ALL CLIENT-SELECTIONS TESTS PASSED' else 'FAILED: ' || string_agg(why, '; ') end from pg_temp.failures;
do $$ begin if exists (select 1 from pg_temp.failures) then raise exception 'client-selections tests failed'; end if; end $$;
