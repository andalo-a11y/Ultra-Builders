-- Portals (0024) attack tests: contact directory, one portal per contact across projects, the guest Hub read path,
-- "Open as them", and the one guest write (a sub marks its OWN punch item Done).
-- Cast on company P: owner o, office f, field d (on job J, no money switch); portal guests: client c (J + K),
-- architect a (J), sub A sa (Peak Plumbing, J), sub B sb (Volt Electric, J), another project's client k (K only);
-- outsider company Q: owner z and its client zc; and signed out (anon).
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
-- every row of one Hub collection as one json text (what the guest's browser would get)
create function pg_temp.coll(p text) returns text language sql as $$
  select coalesce(jsonb_object_agg(doc_id, data)::text, '{}') from public.portal_hub_read('e2000000-0000-0000-0000-000000000001', p)
$$;
create function pg_temp.ids(p text) returns text language sql as $$
  select coalesce(string_agg(doc_id, ',' order by doc_id), '') from public.portal_hub_read('e2000000-0000-0000-0000-000000000001', p)
$$;
create function pg_temp.as_ids(po uuid, p text) returns text language sql as $$
  select coalesce(string_agg(doc_id, ',' order by doc_id), '') from public.portal_hub_read_as(po, p)
$$;
-- rows a direct select returns (a refused select counts as none)
create function pg_temp.n(t text) returns bigint language plpgsql as $$
declare v bigint;
begin execute 'select count(*) from ' || t into v; return v;
exception when insufficient_privilege then return 0; end $$;
grant execute on all functions in schema pg_temp to anon, authenticated, service_role;
create temp table ids (k text, id uuid); grant all on ids to anon, authenticated;
create temp table toks (k text, t text); grant all on toks to anon, authenticated;
\o /dev/null

insert into auth.users (id, email) values
 ('e1000000-0000-0000-0000-0000000000a1','o@pt.test'), ('e1000000-0000-0000-0000-0000000000a2','f@pt.test'),
 ('e1000000-0000-0000-0000-0000000000a3','d@pt.test'), ('e1000000-0000-0000-0000-0000000000a4','c@pt.test'),
 ('e1000000-0000-0000-0000-0000000000a5','a@pt.test'), ('e1000000-0000-0000-0000-0000000000a6','sa@pt.test'),
 ('e1000000-0000-0000-0000-0000000000a7','sb@pt.test'), ('e1000000-0000-0000-0000-0000000000a8','k@pt.test'),
 ('e1000000-0000-0000-0000-0000000000a9','z@pt.test'), ('e1000000-0000-0000-0000-0000000000b1','zc@pt.test'),
 ('e1000000-0000-0000-0000-0000000000b2','intruder@pt.test');
update public.profiles set full_name = 'Sam Peak' where id = 'e1000000-0000-0000-0000-0000000000a6';
insert into public.companies (id, name) values ('e2000000-0000-0000-0000-000000000001','PortalCo'), ('e2000000-0000-0000-0000-000000000002','OtherCo');
insert into private.hub_settings (company_id, mode) values ('e2000000-0000-0000-0000-000000000001','live'), ('e2000000-0000-0000-0000-000000000002','live');
insert into public.company_members (company_id, user_id, role) values
 ('e2000000-0000-0000-0000-000000000001','e1000000-0000-0000-0000-0000000000a1','owner'),
 ('e2000000-0000-0000-0000-000000000001','e1000000-0000-0000-0000-0000000000a2','office'),
 ('e2000000-0000-0000-0000-000000000001','e1000000-0000-0000-0000-0000000000a3','field'),
 ('e2000000-0000-0000-0000-000000000002','e1000000-0000-0000-0000-0000000000a9','owner');
insert into public.projects (id, company_id, name, hub_ref) values
 ('e3000000-0000-0000-0000-000000000001','e2000000-0000-0000-0000-000000000001','J','j1'),
 ('e3000000-0000-0000-0000-000000000002','e2000000-0000-0000-0000-000000000001','K','k1'),
 ('e3000000-0000-0000-0000-000000000004','e2000000-0000-0000-0000-000000000001','NoHub',null),
 ('e3000000-0000-0000-0000-000000000003','e2000000-0000-0000-0000-000000000002','Z1','j1');
insert into public.project_assignments (project_id, user_id, company_id) values
 ('e3000000-0000-0000-0000-000000000001','e1000000-0000-0000-0000-0000000000a3','e2000000-0000-0000-0000-000000000001');
-- the outsider company's own guest (an old-style guest row on its own project)
insert into public.project_guests (project_id, user_id, company_id, role, org_name) values
 ('e3000000-0000-0000-0000-000000000003','e1000000-0000-0000-0000-0000000000b1','e2000000-0000-0000-0000-000000000002','client', null);

insert into public.hub_docs (company_id, path, parent, doc_id, data, money) values
 ('e2000000-0000-0000-0000-000000000001','projects/j1','projects','j1','{"name":"J","address":"1 Main St","loanNumber":"LN-555","lender":"Big Bank","status":"on_hold","team":[{"name":"Bob Crew"}],"facts":{"owner":{"name":"FACTOWNER"},"contract":{"type":"FACTTYPE"}},"factsMoney":{"feePct":19,"draws":{"text":"FACTMONEY"}},"notesArchive":{"text":"FACTARCHIVE"},"categories":[{"id":"plumb","name":"Plumbing","budget":20000},{"id":"gc","name":"General Conditions & GC Fee","budget":9000}]}', false),
 ('e2000000-0000-0000-0000-000000000001','projects/k1','projects','k1','{"name":"K","address":"2 Oak St"}', false),
 ('e2000000-0000-0000-0000-000000000001','projects/j1/punch/p1','projects/j1/punch','p1','{"title":"Client item","status":"todo","location":"Kitchen","assignees":["Bob Crew"],"comments":[{"who":"Bob Crew","text":"secret note"}],"createdBy":"Bob Crew","activity":[{"who":"Bob Crew","what":"made it"}],"attachments":[{"id":"aaaa0000aaaa0000aaaa0000aaaa0000","url":"/_blob/aaaa0000aaaa0000aaaa0000aaaa0000","name":"a.jpg","contentType":"image/jpeg"},{"url":"https://www.dropbox.com/s/xyz/secret.jpg","name":"dbx.jpg"}]}', false),
 ('e2000000-0000-0000-0000-000000000001','projects/j1/punch/p2','projects/j1/punch','p2','{"title":"Peak item","status":"todo","location":"Bath","assignees":["Bob Crew"],"priority":"high"}', false),
 ('e2000000-0000-0000-0000-000000000001','projects/j1/punch/p3','projects/j1/punch','p3','{"title":"Volt item","status":"todo","location":"Garage","attachments":[{"id":"bbbb0000bbbb0000bbbb0000bbbb0000","url":"/_blob/bbbb0000bbbb0000bbbb0000bbbb0000","name":"b.jpg"}]}', false),
 ('e2000000-0000-0000-0000-000000000001','projects/j1/punch/p4','projects/j1/punch','p4','{"title":"Untagged item","status":"todo","location":"Kitchen"}', false),
 ('e2000000-0000-0000-0000-000000000001','projects/j1/rfis/r1','projects/j1/rfis','r1','{"number":1,"subject":"Peak question","question":"Pipe size?","status":"sent","who":"Bob Crew"}', false),
 ('e2000000-0000-0000-0000-000000000001','projects/j1/rfis/r2','projects/j1/rfis','r2','{"number":2,"subject":"Draft question","question":"internal","status":"draft"}', false),
 ('e2000000-0000-0000-0000-000000000001','projects/j1/phases/h1','projects/j1/phases','h1','{"name":"Framing","who":"Bob Crew","status":"in_progress","start":"2026-11-01","finish":"2026-12-01","pct":40,"notes":"crew notes"}', false),
 ('e2000000-0000-0000-0000-000000000001','projects/j1/photos/ph1','projects/j1/photos','ph1','{"date":"2026-11-03","building":"A","jobUrl":"https://www.dropbox.com/sh/abc","thumbs":[{"f":"/_blob/cccc0000cccc0000cccc0000cccc0000","name":"t.jpg","dropbox":"https://dropbox.com/x"}]}', false),
 ('e2000000-0000-0000-0000-000000000001','projects/j1/events/ev1','projects/j1/events','ev1','{"title":"Inspection","type":"inspection","date":"2026-12-10","time":"09:00","status":"scheduled","who":"Bob Crew","source":"gcal:secret","location":"Site","notes":"bring permit"}', false),
 ('e2000000-0000-0000-0000-000000000001','projects/j1/events/ev2','projects/j1/events','ev2','{"title":"Cancelled walk","date":"2026-12-11","status":"cancelled"}', false),
 ('e2000000-0000-0000-0000-000000000001','projects/j1/changeOrders/co1','projects/j1/changeOrders','co1','{"number":"1","status":"approved","description":"Move door","amount":5000,"notes":"markup 20% inside","markup":20}', true),
 ('e2000000-0000-0000-0000-000000000001','projects/j1/changeOrders/co2','projects/j1/changeOrders','co2','{"number":"2","status":"identified","description":"Only noted","amount":777}', true),
 ('e2000000-0000-0000-0000-000000000001','projects/j1/changeOrders/co3','projects/j1/changeOrders','co3','{"number":"3","status":"submitted","description":"Peak extra valve","amount":640}', true),
 ('e2000000-0000-0000-0000-000000000001','projects/j1/changeOrders/co4','projects/j1/changeOrders','co4','{"number":"4","status":"submitted","description":"Volt extra circuit","amount":880}', true),
 ('e2000000-0000-0000-0000-000000000001','projects/j1/draws/d1','projects/j1/draws','d1','{"number":1,"status":"submitted","requestedDate":"2026-11-01","requestedAmount":12000,"notes":"loan LN-555"}', true),
 ('e2000000-0000-0000-0000-000000000001','projects/j1/draws/d2','projects/j1/draws','d2','{"number":2,"status":"draft","requestedAmount":999}', true),
 ('e2000000-0000-0000-0000-000000000001','projects/j1/invoices/i1','projects/j1/invoices','i1','{"vendor":"Peak Plumbing","invoiceNo":"P-100","invoiceDate":"2026-10-20","amount":"4200.00","paidAmount":4200,"paidDate":"2026-11-02","method":"Check","reference":"CHK-7788","notes":"bank acct 123","attachments":[{"id":"f1f1f1f1f1f1f1f1f1f1f1f1f1f1f1f1","kind":"invoice","name":"inv.pdf"},{"id":"f2f2f2f2f2f2f2f2f2f2f2f2f2f2f2f2","kind":"payment","name":"proof.png"}]}', true),
 ('e2000000-0000-0000-0000-000000000001','projects/j1/invoices/i2','projects/j1/invoices','i2','{"vendor":"Volt Electric","invoiceNo":"V-7","invoiceDate":"2026-10-25","amount":3100}', true),
 ('e2000000-0000-0000-0000-000000000001','projects/j1/invoices/i3','projects/j1/invoices','i3','{"vendor":"Ultra fee","invoiceNo":"FEE-1","amount":2500,"category":"gc"}', true),
 ('e2000000-0000-0000-0000-000000000001','projects/j1/estimates/e1','projects/j1/estimates','e1','{"vendor":"Peak Plumbing","amount":18000,"category":"plumb","status":"open","notes":"our cost 15000"}', true),
 ('e2000000-0000-0000-0000-000000000001','projects/j1/estimates/e3','projects/j1/estimates','e3','{"vendor":"Us","amount":7777,"category":"gc","status":"open"}', true),
 ('e2000000-0000-0000-0000-000000000001','projects/k1/punch/q1','projects/k1/punch','q1','{"title":"K item","status":"todo"}', false),
 ('e2000000-0000-0000-0000-000000000002','projects/j1/punch/p1','projects/j1/punch','p1','{"title":"Other company item","status":"todo"}', false);
insert into public.hub_files (company_id, id, name, content_type, size_bytes, money, stored) values
 ('e2000000-0000-0000-0000-000000000001','aaaa0000aaaa0000aaaa0000aaaa0000','a.jpg','image/jpeg',10,false,true),
 ('e2000000-0000-0000-0000-000000000001','bbbb0000bbbb0000bbbb0000bbbb0000','b.jpg','image/jpeg',10,false,true),
 ('e2000000-0000-0000-0000-000000000001','cccc0000cccc0000cccc0000cccc0000','t.jpg','image/jpeg',10,false,true),
 ('e2000000-0000-0000-0000-000000000001','f1f1f1f1f1f1f1f1f1f1f1f1f1f1f1f1','inv.pdf','application/pdf',10,true,true),
 ('e2000000-0000-0000-0000-000000000001','f2f2f2f2f2f2f2f2f2f2f2f2f2f2f2f2','proof.png','image/png',10,true,true);

-- ---------- who may manage the directory and portals ----------
set role anon; select set_config('request.jwt.claims', '', false);
select pg_temp.blocked($q$select public.contact_save('e2000000-0000-0000-0000-000000000001',null,'X',null,'client',null,'x@x.test',null)$q$, 'signed out saves a contact');
select pg_temp.blocked($q$select * from public.contacts$q$, 'signed out reads contacts');
select pg_temp.blocked($q$select * from public.portal_hub_read('e2000000-0000-0000-0000-000000000001','projects/j1/punch')$q$, 'signed out reads a portal');
select pg_temp.blocked($q$select public.portal_accept('pt_000000000000000000000000000000000000000000000000')$q$, 'signed out accepts a link');
reset role;
set role authenticated; select pg_temp.login('e1000000-0000-0000-0000-0000000000a3');   -- field
select pg_temp.blocked($q$select public.contact_save('e2000000-0000-0000-0000-000000000001',null,'X',null,'client',null,'x@x.test',null)$q$, 'field saves a contact');
select pg_temp.blocked($q$select public.company_set_contact_phone('e2000000-0000-0000-0000-000000000001','555 010 2000')$q$, 'field sets the office phone');
reset role;
set role authenticated; select pg_temp.login('e1000000-0000-0000-0000-0000000000a9');   -- other company's owner
select pg_temp.blocked($q$select public.contact_save('e2000000-0000-0000-0000-000000000001',null,'X',null,'client',null,'x@x.test',null)$q$, 'outsider saves a contact');
reset role;

-- EAS Framing is our payroll crew: never a contact, a sub or a portal
set role authenticated; select pg_temp.login('e1000000-0000-0000-0000-0000000000a2');   -- office
select pg_temp.blocked($q$select public.contact_save('e2000000-0000-0000-0000-000000000001',null,'Ed','EAS Framing','sub','Framing','ed@eas.test',null)$q$, 'EAS Framing added as a sub');
select pg_temp.blocked($q$select public.contact_save('e2000000-0000-0000-0000-000000000001',null,'E.A.S. framing llc',null,'other',null,'ed2@eas.test',null)$q$, 'E.A.S. Framing added as a contact');
select pg_temp.blocked($q$select public.contact_save('e2000000-0000-0000-0000-000000000001',null,'Sam',null,'sub','Plumbing','s@x.test',null)$q$, 'sub without a company');
select pg_temp.blocked($q$select public.contact_save('e2000000-0000-0000-0000-000000000001',null,'Sam','Peak','sub',null,'not-an-email',null)$q$, 'bad email');
select pg_temp.blocked($q$insert into public.contacts (company_id, name, kind, email) values ('e2000000-0000-0000-0000-000000000001','X','client','x@x.test')$q$, 'office inserts a contact directly');
-- office builds the directory
insert into ids select 'c', public.contact_save('e2000000-0000-0000-0000-000000000001',null,'Cora Client',null,'client',null,'C@PT.test','(555) 010-1111');
insert into ids select 'a', public.contact_save('e2000000-0000-0000-0000-000000000001',null,'Ari Arch','Lee Studio','architect',null,'a@pt.test',null);
insert into ids select 'sa', public.contact_save('e2000000-0000-0000-0000-000000000001',null,'Sam Peak','Peak Plumbing','sub','Plumbing','sa@pt.test',null);
insert into ids select 'sb', public.contact_save('e2000000-0000-0000-0000-000000000001',null,'Val Volt','Volt Electric','sub','Electrical','sb@pt.test',null);
insert into ids select 'k', public.contact_save('e2000000-0000-0000-0000-000000000001',null,'Kim K',null,'client',null,'k@pt.test',null);
select pg_temp.blocked($q$select public.contact_save('e2000000-0000-0000-0000-000000000001',null,'Dup',null,'client',null,'c@pt.test',null)$q$, 'two contacts with one email');
select pg_temp.check((select email from public.contacts where id = (select id from ids where k = 'c')) = 'c@pt.test', 'email not stored lower-case');
select public.company_set_contact_phone('e2000000-0000-0000-0000-000000000001','(555) 010-2000');
select pg_temp.blocked($q$select public.company_set_contact_phone('e2000000-0000-0000-0000-000000000001','call me maybe')$q$, 'bad office phone');
reset role;
select pg_temp.blocked($q$insert into public.contacts (company_id, name, org, kind, email) values ('e2000000-0000-0000-0000-000000000001','Ed','EAS Framing','sub','ed3@eas.test')$q$, 'EAS Framing inserted directly (CHECK)');

-- portals: who may create, what projects, starting screens
set role authenticated; select pg_temp.login('e1000000-0000-0000-0000-0000000000a3');   -- field
select pg_temp.blocked(format($q$select public.portal_create(%L, '{e3000000-0000-0000-0000-000000000001}')$q$, (select id from ids where k = 'c')), 'field creates a portal');
reset role;
set role authenticated; select pg_temp.login('e1000000-0000-0000-0000-0000000000a9');   -- outsider owner
select pg_temp.blocked(format($q$select public.portal_create(%L, '{e3000000-0000-0000-0000-000000000003}')$q$, (select id from ids where k = 'c')), 'outsider creates a portal for our contact');
reset role;
set role authenticated; select pg_temp.login('e1000000-0000-0000-0000-0000000000a2');   -- office
select pg_temp.blocked(format($q$select public.portal_create(%L, '{e3000000-0000-0000-0000-000000000003}')$q$, (select id from ids where k = 'c')), 'portal on another company''s project');
select pg_temp.blocked(format($q$select public.portal_create(%L, '{e3000000-0000-0000-0000-000000000004}')$q$, (select id from ids where k = 'c')), 'portal on a project not in the Hub');
select pg_temp.blocked(format($q$select public.portal_create(%L, '{}')$q$, (select id from ids where k = 'c')), 'portal with no projects');
insert into ids select 'pc', public.portal_create((select id from ids where k = 'c'), '{e3000000-0000-0000-0000-000000000001,e3000000-0000-0000-0000-000000000002}');
insert into ids select 'pa', public.portal_create((select id from ids where k = 'a'), '{e3000000-0000-0000-0000-000000000001}');
insert into ids select 'psa', public.portal_create((select id from ids where k = 'sa'), '{e3000000-0000-0000-0000-000000000001}');
insert into ids select 'psb', public.portal_create((select id from ids where k = 'sb'), '{e3000000-0000-0000-0000-000000000001}');
insert into ids select 'pk', public.portal_create((select id from ids where k = 'k'), '{e3000000-0000-0000-0000-000000000002}');
select pg_temp.blocked(format($q$select public.portal_create(%L, '{e3000000-0000-0000-0000-000000000001}')$q$, (select id from ids where k = 'c')), 'second portal for one contact');
select pg_temp.check((select string_agg(screen, ',' order by screen) from public.portal_screens where portal_id = (select id from ids where k = 'psa')) = 'overview,punch,rfis,schedule', 'new sub does not start with Overview, Schedule, Punch, RFIs');
select pg_temp.check((select string_agg(screen, ',' order by screen) from public.portal_screens where portal_id = (select id from ids where k = 'pc')) = 'overview,photos,schedule', 'new client does not start with Overview, Schedule, Photos');
select pg_temp.check(not exists (select 1 from public.portal_screens where portal_id = (select id from ids where k = 'pa') and screen in ('changes','draws','invoices','estimates','budget')), 'architect starts with money');
-- which items and which details
select pg_temp.blocked(format($q$select public.portal_save_screens(%L, '[{"screen":"draws","fields":["amount"]}]')$q$, (select id from ids where k = 'psa')), 'draws to a sub');
select pg_temp.blocked(format($q$select public.portal_save_screens(%L, '[{"screen":"estimates","fields":["total"]}]')$q$, (select id from ids where k = 'psa')), 'estimates to a sub');
select pg_temp.blocked(format($q$select public.portal_save_screens(%L, '[{"screen":"budget","fields":["budget"]}]')$q$, (select id from ids where k = 'psb')), 'budget to a sub');
select pg_temp.blocked(format($q$select public.portal_save_screens(%L, '[{"screen":"changes","fields":["markup"]}]')$q$, (select id from ids where k = 'pc')), 'markup shared');
select pg_temp.blocked(format($q$select public.portal_save_screens(%L, '[{"screen":"draws","fields":["loanNumber"]}]')$q$, (select id from ids where k = 'pc')), 'loan number shared');
select pg_temp.blocked(format($q$select public.portal_save_screens(%L, '[{"screen":"invoices","fields":["reference"]}]')$q$, (select id from ids where k = 'pc')), 'check number shared');
select pg_temp.blocked(format($q$select public.portal_save_screens(%L, '[{"screen":"punch","fields":["assignees"]}]')$q$, (select id from ids where k = 'pc')), 'crew names shared');
select pg_temp.blocked(format($q$select public.portal_save_screens(%L, '[{"screen":"punch","fields":["comments"]}]')$q$, (select id from ids where k = 'pc')), 'internal comments shared');
select pg_temp.blocked(format($q$select public.portal_save_screens(%L, '[{"screen":"photos","fields":["dropbox"]}]')$q$, (select id from ids where k = 'pc')), 'Dropbox links shared');
select pg_temp.blocked(format($q$select public.portal_save_screens(%L, '[{"screen":"calendar","fields":["who"]}]')$q$, (select id from ids where k = 'pc')), 'calendar crew names shared');
select pg_temp.blocked(format($q$select public.portal_save_screens(%L, '[{"screen":"overview","fields":["lender"]}]')$q$, (select id from ids where k = 'pc')), 'lender shared on Overview');
select pg_temp.blocked(format($q$select public.portal_save_screens(%L, '[{"screen":"secret","fields":[]}]')$q$, (select id from ids where k = 'pc')), 'unknown screen');
select pg_temp.blocked(format($q$select public.portal_save_screens(%L, '[{"screen":"punch","mode":"pick","pick":["../x"]}]')$q$, (select id from ids where k = 'pc')), 'bad picked id');
select pg_temp.blocked(format($q$select public.portal_save_screens(%L, '[{"screen":"schedule","mode":"mine"}]')$q$, (select id from ids where k = 'pc')), '"theirs" on the schedule');
-- tagging: field can't; items must be on the project
select pg_temp.blocked(format($q$select public.portal_tag_items(%L,'e3000000-0000-0000-0000-000000000001','punch','{q1}',true)$q$, (select id from ids where k = 'psa')), 'item of another project tagged');
select pg_temp.blocked(format($q$select public.portal_tag_items(%L,'e3000000-0000-0000-0000-000000000002','punch','{q1}',true)$q$, (select id from ids where k = 'psa')), 'tag on a project not on their portal');
select pg_temp.blocked(format($q$select public.portal_tag_items(%L,'e3000000-0000-0000-0000-000000000001','draws','{d1}',true)$q$, (select id from ids where k = 'pc')), 'draws tagged');
reset role;
set role authenticated; select pg_temp.login('e1000000-0000-0000-0000-0000000000a3');   -- field
select pg_temp.blocked(format($q$select public.portal_tag_items(%L,'e3000000-0000-0000-0000-000000000001','punch','{p2}',true)$q$, (select id from ids where k = 'psa')), 'field tags an item');
select pg_temp.blocked(format($q$select public.portal_save_screens(%L, '[{"screen":"punch"}]')$q$, (select id from ids where k = 'pc')), 'field changes a menu');
select pg_temp.blocked(format($q$select public.portal_invite(%L)$q$, (select id from ids where k = 'pc')), 'field copies a sign-in link');
select pg_temp.blocked(format($q$select public.portal_preview(%L, 'e3000000-0000-0000-0000-000000000001')$q$, (select id from ids where k = 'pc')), 'field previews a portal');
select pg_temp.blocked(format($q$select * from public.portal_hub_read_as(%L, 'projects/j1/punch')$q$, (select id from ids where k = 'pc')), 'field opens a portal as them');
select pg_temp.check(pg_temp.n('public.portals') = 0 and pg_temp.n('public.portal_screens') = 0, 'field reads portals');
select pg_temp.check(pg_temp.n('public.contacts') = 5, 'field (staff) cannot read the contact directory');
reset role;

-- office: menus and item links
set role authenticated; select pg_temp.login('e1000000-0000-0000-0000-0000000000a2');
select public.portal_save_screens((select id from ids where k = 'pc'), '[
  {"screen":"overview","fields":["address","progress","comingup","contact"]},
  {"screen":"calendar","fields":["time","location"]},
  {"screen":"schedule","fields":["status","dates"]},
  {"screen":"punch","mode":"mine","fields":["status","location","photos"]},
  {"screen":"photos","fields":["photos","building"]},
  {"screen":"changes","fields":["description","amount","status"]},
  {"screen":"draws","fields":["amount","sent","paid"]},
  {"screen":"invoices","fields":["vendor","amount","paid","file"]}]');
select public.portal_save_screens((select id from ids where k = 'psa'), '[
  {"screen":"overview","fields":["address"]},
  {"screen":"schedule","fields":["status","dates"]},
  {"screen":"punch","mode":"mine","fields":["status","location","priority","photos"]},
  {"screen":"rfis","mode":"mine","fields":["status","question"]},
  {"screen":"changes","mode":"mine","fields":["description","amount","status"]},
  {"screen":"invoices","mode":"mine","fields":["vendor","amount","paid"]}]');
select public.portal_save_screens((select id from ids where k = 'psb'), '[
  {"screen":"schedule","fields":["status"]},
  {"screen":"punch","mode":"mine","fields":["status","location","photos"]}]');
select public.portal_tag_items((select id from ids where k = 'pc'), 'e3000000-0000-0000-0000-000000000001', 'punch', '{p1}', true);
select public.portal_tag_items((select id from ids where k = 'psa'), 'e3000000-0000-0000-0000-000000000001', 'punch', '{p2}', true);
select public.portal_tag_items((select id from ids where k = 'psb'), 'e3000000-0000-0000-0000-000000000001', 'punch', '{p3}', true);
select public.portal_tag_items((select id from ids where k = 'psa'), 'e3000000-0000-0000-0000-000000000001', 'rfis', '{r1,r2}', true);
select public.portal_tag_items((select id from ids where k = 'psa'), 'e3000000-0000-0000-0000-000000000001', 'changes', '{co3}', true);
select public.portal_tag_items((select id from ids where k = 'psb'), 'e3000000-0000-0000-0000-000000000001', 'changes', '{co4}', true);
select public.portal_tag_items((select id from ids where k = 'psa'), 'e3000000-0000-0000-0000-000000000001', 'invoices', '{i1}', true);
select public.portal_tag_items((select id from ids where k = 'psb'), 'e3000000-0000-0000-0000-000000000001', 'invoices', '{i2}', true);
select pg_temp.check((select sub_org from public.hub_item_tags where doc_id = 'p2') = 'Peak Plumbing' and (select shared_with::text from public.hub_item_tags where doc_id = 'p2') = 'subs', 'sub link not stored');
select pg_temp.check((select shared_with::text from public.hub_item_tags where doc_id = 'p1') = 'client', 'client link not stored');
insert into toks select 'c', public.portal_invite((select id from ids where k = 'pc'));
insert into toks select 'a', public.portal_invite((select id from ids where k = 'pa'));
insert into toks select 'sa', public.portal_invite((select id from ids where k = 'psa'));
insert into toks select 'sb', public.portal_invite((select id from ids where k = 'psb'));
insert into toks select 'k', public.portal_invite((select id from ids where k = 'pk'));
select pg_temp.blocked($q$select invite_hash from public.portals$q$, 'sign-in link hash readable');
-- nobody signed in yet: no guest rows, a sign-in link alone shows nothing
select pg_temp.check(not exists (select 1 from public.project_guests where portal_id is not null), 'guest rows before anyone accepted');
reset role;

-- ---------- accepting the sign-in link ----------
set role authenticated; select pg_temp.login('e1000000-0000-0000-0000-0000000000b2');   -- someone else with the link
select pg_temp.blocked(format($q$select public.portal_accept(%L)$q$, (select t from toks where k = 'c')), 'link used by a different email');
select pg_temp.blocked($q$select public.portal_accept('pt_000000000000000000000000000000000000000000000000')$q$, 'made-up link');
select pg_temp.check(not exists (select 1 from public.project_guests where user_id = 'e1000000-0000-0000-0000-0000000000b2'), 'intruder got a guest row');
reset role;
set role authenticated; select pg_temp.login('e1000000-0000-0000-0000-0000000000a4'); select public.portal_accept((select t from toks where k = 'c')); reset role;
set role authenticated; select pg_temp.login('e1000000-0000-0000-0000-0000000000a5'); select public.portal_accept((select t from toks where k = 'a')); reset role;
set role authenticated; select pg_temp.login('e1000000-0000-0000-0000-0000000000a6'); select public.portal_accept((select t from toks where k = 'sa')); reset role;
set role authenticated; select pg_temp.login('e1000000-0000-0000-0000-0000000000a7'); select public.portal_accept((select t from toks where k = 'sb')); reset role;
set role authenticated; select pg_temp.login('e1000000-0000-0000-0000-0000000000a8'); select public.portal_accept((select t from toks where k = 'k')); reset role;
update public.portals set invite_at = now() - interval '31 days' where id = (select id from ids where k = 'pk');
set role authenticated; select pg_temp.login('e1000000-0000-0000-0000-0000000000a8');
select pg_temp.blocked(format($q$select public.portal_accept(%L)$q$, (select t from toks where k = 'k')), 'expired link accepted');
reset role;
select pg_temp.check((select count(*) from public.project_guests where portal_id = (select id from ids where k = 'pc')) = 2, 'client not a guest on both projects');
select pg_temp.check((select role::text || '/' || org_name from public.project_guests where user_id = 'e1000000-0000-0000-0000-0000000000a6') = 'sub/Peak Plumbing', 'sub guest row wrong');

-- ---------- client: only the switched-on screens, items and details ----------
set role authenticated; select pg_temp.login('e1000000-0000-0000-0000-0000000000a4');
select pg_temp.check(pg_temp.ids('projects') = 'j1,k1', 'client projects list wrong');
select pg_temp.check(pg_temp.coll('projects') like '%1 Main St%' and pg_temp.coll('projects') not like '%LN-555%' and pg_temp.coll('projects') not like '%Big Bank%' and pg_temp.coll('projects') not like '%Bob Crew%', 'project record leaked the lender / loan / crew');
select pg_temp.check(pg_temp.coll('projects') !~ 'FACT(OWNER|TYPE|MONEY|ARCHIVE)|factsMoney|notesArchive|"facts"', 'client portal gets project facts (0047)');
select pg_temp.check(pg_temp.coll('projects') !~ 'on_hold|"status"', 'client portal gets the project status (0052)');
select pg_temp.check(pg_temp.ids('projects/j1/punch') = 'p1', 'client punch: not just their item');
select pg_temp.check(pg_temp.coll('projects/j1/punch') not like '%Bob Crew%' and pg_temp.coll('projects/j1/punch') not like '%secret note%' and pg_temp.coll('projects/j1/punch') not like '%dropbox%', 'client punch leaked crew / comments / Dropbox');
select pg_temp.check(pg_temp.coll('projects/j1/punch') like '%/_blob/aaaa0000aaaa0000aaaa0000aaaa0000%', 'client punch photo missing');
select pg_temp.check(pg_temp.coll('projects/j1/punch') not like '%activity%' and pg_temp.coll('projects/j1/punch') not like '%createdBy%', 'punch history leaked');
select pg_temp.check(pg_temp.coll('projects/j1/phases') like '%Framing%' and pg_temp.coll('projects/j1/phases') not like '%crew notes%' and pg_temp.coll('projects/j1/phases') not like '%Bob Crew%' and pg_temp.coll('projects/j1/phases') not like '%"pct"%', 'schedule details beyond status/dates');
select pg_temp.check(pg_temp.ids('projects/j1/events') = 'ev1' and pg_temp.coll('projects/j1/events') not like '%Bob Crew%' and pg_temp.coll('projects/j1/events') not like '%gcal%' and pg_temp.coll('projects/j1/events') not like '%permit%', 'calendar leaked crew / source / unticked notes / cancelled');
select pg_temp.check(pg_temp.coll('projects/j1/photos') like '%cccc0000%' and pg_temp.coll('projects/j1/photos') not like '%dropbox%', 'photos leaked Dropbox');
select pg_temp.check(pg_temp.ids('projects/j1/rfis') = '', 'client sees RFIs (screen off)');
select pg_temp.check(pg_temp.ids('projects/j1/documents') = '' and pg_temp.ids('projects/j1/closeout') = '', 'client sees hidden screens');
-- money on a fixed-price job: change orders and sent draws only; no invoices
select pg_temp.check(pg_temp.ids('projects/j1/changeOrders') = 'co1', 'client change orders wrong (a sub''s own, or unsent)');
select pg_temp.check(pg_temp.coll('projects/j1/changeOrders') not like '%markup%' and pg_temp.coll('projects/j1/changeOrders') not like '%Only noted%', 'change orders leaked markup / unsent');
select pg_temp.check(pg_temp.ids('projects/j1/draws') = 'd1' and pg_temp.coll('projects/j1/draws') not like '%LN-555%', 'draws: unsent draw or loan number');
select pg_temp.check(pg_temp.ids('projects/j1/invoices') = '', 'client sees invoices on a fixed-price job');
select pg_temp.check(pg_temp.ids('projects/j1/summary-estimates') = '' and pg_temp.ids('projects/j1/summary-budget') = '', 'client sees estimates / budget (off)');
select pg_temp.check(pg_temp.ids('projects/k1/punch') = '', 'client K punch (no items shared)');
select pg_temp.check((select (public.portal_context('e2000000-0000-0000-0000-000000000001')->'company'->>'phone')) = '(555) 010-2000', 'office phone missing from context');
select pg_temp.blocked($q$select public.portal_context('e2000000-0000-0000-0000-000000000002')$q$, 'client reads another company''s portal context');
select pg_temp.check((select jsonb_path_query_array(public.portal_context('e2000000-0000-0000-0000-000000000001'), '$.projects[*].menu[*].screen')::text) not like '%invoices%', 'invoices on the client menu (fixed price)');
-- direct reads: nothing
select pg_temp.check(pg_temp.n('public.hub_docs') = 0, 'client reads hub_docs directly');
select pg_temp.check(pg_temp.n('public.hub_item_tags') = 0, 'client reads item links');
select pg_temp.check(pg_temp.n('public.view_shares') = 0 and pg_temp.n('public.hub_portals') = 0, 'client reads share rows');
select pg_temp.check(pg_temp.n('public.contacts') = 0 and pg_temp.n('public.portals') = 0 and pg_temp.n('public.portal_users') = 0, 'client reads the directory / portals');
select pg_temp.check((select count(*) from public.hub_read('e2000000-0000-0000-0000-000000000001','projects/j1/punch')) = 0, 'client reads through hub_read');
select pg_temp.check(coalesce((select count(*) from public.hub_changes_since('e2000000-0000-0000-0000-000000000001', 0)), 0) = 0, 'client got change-feed rows');
select pg_temp.check(pg_temp.n('public.hub_changes') = 0, 'client reads change history');
-- crafted paths
select pg_temp.check(pg_temp.ids('projects/j1/punch/p4') = '' and pg_temp.ids('projects') <> '' and pg_temp.ids('projects/j1') = '' and pg_temp.ids('projects/j1/punch/../rfis') = '' and pg_temp.ids('review') = '' and pg_temp.ids('ops/apsheet') = '', 'crafted parent returned rows');
select pg_temp.blocked($q$select public.portal_save_screens((select portal_id from public.project_guests limit 1), '[]')$q$, 'client changes their own menu');
select pg_temp.blocked($q$select public.portal_punch_done('e2000000-0000-0000-0000-000000000001','j1','p1')$q$, 'client marks a punch item done');
select pg_temp.blocked($q$select private.hub_apply('e2000000-0000-0000-0000-000000000001','projects/j1/punch/p1','merge','{"status":"done"}',null,null,'x','web')$q$, 'client calls hub_apply');
select pg_temp.blocked($q$select public.hub_write('e2000000-0000-0000-0000-000000000001','projects/j1/punch/p1','merge','{"status":"done"}',null)$q$, 'client writes through hub_write');
-- files: their visible item's photo yes; another sub's photo and payment proof no
select pg_temp.check(public.guest_hub_file('e3000000-0000-0000-0000-000000000001','aaaa0000aaaa0000aaaa0000aaaa0000') is not null, 'client cannot open their item photo');
select pg_temp.check(public.guest_hub_file('e3000000-0000-0000-0000-000000000001','bbbb0000bbbb0000bbbb0000bbbb0000') is null, 'client opens another sub''s item photo');
select pg_temp.check(public.guest_hub_file('e3000000-0000-0000-0000-000000000001','f2f2f2f2f2f2f2f2f2f2f2f2f2f2f2f2') is null, 'client opens a payment proof');
select pg_temp.check(public.guest_hub_file('e3000000-0000-0000-0000-000000000001','f1f1f1f1f1f1f1f1f1f1f1f1f1f1f1f1') is null, 'client opens an invoice PDF on a fixed-price job');
-- asking a question needs the RFI screen; adding photos needs the photos screen
select pg_temp.blocked($q$select public.guest_rfi_submit('e3000000-0000-0000-0000-000000000001','Q','Why?')$q$, 'client asks an RFI with the RFI screen off');
select pg_temp.allowed($q$select public.guest_new_file('e3000000-0000-0000-0000-000000000001','hub-photos',null,'x.jpg','image/jpeg',100)$q$, 'client cannot add photos');
select pg_temp.allowed($q$select public.guest_note_save('e3000000-0000-0000-0000-000000000001',null,'note','Away Monday','',null,null)$q$, 'client cannot leave a schedule note');
reset role;

-- cost-plus on: invoices appear for the client (no fee invoice, no check number, no payment proof)
set role authenticated; select pg_temp.login('e1000000-0000-0000-0000-0000000000a1');
select public.project_set_cost_plus('e3000000-0000-0000-0000-000000000001', true);
select public.portal_save_screens((select id from ids where k = 'pc'), '[
  {"screen":"overview","fields":["address","progress","comingup","contact"]},
  {"screen":"calendar","fields":["time","location"]},
  {"screen":"schedule","fields":["status","dates"]},
  {"screen":"punch","mode":"mine","fields":["status","location","photos"]},
  {"screen":"photos","fields":["photos","building"]},
  {"screen":"changes","fields":["description","amount","status"]},
  {"screen":"draws","fields":["amount","sent","paid"]},
  {"screen":"invoices","fields":["vendor","amount","paid","file"]},
  {"screen":"estimates","fields":["total","sections"]},
  {"screen":"budget","fields":["budget","spent","left"]}]');
reset role;
set role authenticated; select pg_temp.login('e1000000-0000-0000-0000-0000000000a4');
select pg_temp.check(pg_temp.ids('projects/j1/invoices') = 'i1,i2', 'cost-plus invoices wrong (fee invoice?)');
select pg_temp.check(pg_temp.coll('projects/j1/invoices') not like '%CHK-7788%' and pg_temp.coll('projects/j1/invoices') not like '%Check%' and pg_temp.coll('projects/j1/invoices') not like '%bank acct%' and pg_temp.coll('projects/j1/invoices') not like '%f2f2%', 'invoices leaked payment details / proof');
select pg_temp.check(public.guest_hub_file('e3000000-0000-0000-0000-000000000001','f1f1f1f1f1f1f1f1f1f1f1f1f1f1f1f1') is not null, 'client cannot open the invoice PDF on cost-plus');
select pg_temp.check(pg_temp.ids('projects/j1/estimates') = '', 'raw estimates list sent to a guest');
select pg_temp.check(pg_temp.coll('projects/j1/summary-estimates') like '%Plumbing%' and pg_temp.coll('projects/j1/summary-estimates') like '%18000%' and pg_temp.coll('projects/j1/summary-estimates') not like '%7777%' and pg_temp.coll('projects/j1/summary-estimates') not like '%Fee%' and pg_temp.coll('projects/j1/summary-estimates') not like '%our cost%', 'estimate summary wrong (fee or notes leaked)');
select pg_temp.check(pg_temp.coll('projects/j1/summary-budget') like '%20000%' and pg_temp.coll('projects/j1/summary-budget') not like '%9000%', 'budget summary wrong (fee category leaked)');
reset role;
set role authenticated; select pg_temp.login('e1000000-0000-0000-0000-0000000000a1');
select public.project_set_cost_plus('e3000000-0000-0000-0000-000000000001', false);
reset role;
set role authenticated; select pg_temp.login('e1000000-0000-0000-0000-0000000000a4');
select pg_temp.check(pg_temp.ids('projects/j1/invoices') = '', 'invoices stayed after cost-plus went off');
select pg_temp.check(pg_temp.ids('projects/j1/summary-estimates') = '' and pg_temp.ids('projects/j1/summary-budget') = '', 'estimates / budget stayed after cost-plus went off');
reset role;

-- ---------- subs: only their own items; no draws, estimates, budget ----------
set role authenticated; select pg_temp.login('e1000000-0000-0000-0000-0000000000a6');   -- Peak
select pg_temp.check(pg_temp.ids('projects') = 'j1', 'sub projects list wrong');
select pg_temp.check(pg_temp.coll('projects') !~ 'FACT(OWNER|TYPE|MONEY|ARCHIVE)', 'sub portal gets project facts (0047)');
select pg_temp.check(pg_temp.coll('projects') !~ 'on_hold|"status"', 'sub portal gets the project status (0052)');
select pg_temp.check(coalesce(public.portal_context('e2000000-0000-0000-0000-000000000001')::text, '') !~ 'FACT(OWNER|TYPE|MONEY|ARCHIVE)', 'sub portal context carries project facts (0047)');
select pg_temp.check(pg_temp.ids('projects/j1/punch') = 'p2', 'Peak punch: not only its item');
select pg_temp.check(pg_temp.coll('projects/j1/punch') not like '%Bob Crew%', 'Peak punch leaked crew names');
select pg_temp.check(pg_temp.ids('projects/j1/rfis') = 'r1', 'Peak RFIs wrong (draft or none)');
select pg_temp.check(pg_temp.ids('projects/j1/changeOrders') = 'co3', 'Peak change orders: not only its own');
select pg_temp.check(pg_temp.ids('projects/j1/invoices') = 'i1' and pg_temp.coll('projects/j1/invoices') not like '%Peak Plumbing%' and pg_temp.coll('projects/j1/invoices') not like '%f1f1%', 'Peak bills: not only its own / vendor or PDF leaked');
select pg_temp.check(pg_temp.ids('projects/j1/draws') = '' and pg_temp.ids('projects/j1/summary-estimates') = '' and pg_temp.ids('projects/j1/summary-budget') = '', 'sub sees draws / estimates / budget');
select pg_temp.check(pg_temp.ids('projects/j1/photos') = '' and pg_temp.ids('projects/j1/events') = '', 'sub sees hidden screens');
select pg_temp.check(pg_temp.ids('projects/k1/punch') = '', 'sub reads another project');
select pg_temp.check(public.guest_hub_file('e3000000-0000-0000-0000-000000000001','bbbb0000bbbb0000bbbb0000bbbb0000') is null, 'Peak opens Volt''s photo');
-- the one write: their own item only, status only
select pg_temp.blocked($q$select public.portal_punch_done('e2000000-0000-0000-0000-000000000001','j1','p3')$q$, 'Peak marks Volt''s item done');
select pg_temp.blocked($q$select public.portal_punch_done('e2000000-0000-0000-0000-000000000001','j1','p1')$q$, 'Peak marks the client''s item done');
select pg_temp.blocked($q$select public.portal_punch_done('e2000000-0000-0000-0000-000000000001','j1','p4')$q$, 'Peak marks an internal item done');
select pg_temp.blocked($q$select public.portal_punch_done('e2000000-0000-0000-0000-000000000001','k1','q1')$q$, 'Peak marks another project''s item done');
select pg_temp.blocked($q$select public.portal_punch_done('e2000000-0000-0000-0000-000000000002','j1','p1')$q$, 'Peak marks another company''s item done');
select pg_temp.blocked($q$select public.portal_punch_done('e2000000-0000-0000-0000-000000000001','j1','p2'' or true --')$q$, 'crafted punch id');
select pg_temp.allowed($q$select public.portal_punch_done('e2000000-0000-0000-0000-000000000001','j1','p2')$q$, 'Peak cannot mark its own item done');
select pg_temp.check(pg_temp.coll('projects/j1/punch') like '%"status": "done"%', 'Peak does not see its item done');
select pg_temp.blocked($q$select public.hub_write('e2000000-0000-0000-0000-000000000001','projects/j1/punch/p2','merge','{"title":"hacked"}',null)$q$, 'sub edits other fields');
select pg_temp.blocked($q$select public.hub_write('e2000000-0000-0000-0000-000000000001','projects/j1/punch/p2','delete',null,null)$q$, 'sub deletes its item');
reset role;
select pg_temp.check((select data->>'status' from public.hub_docs where company_id = 'e2000000-0000-0000-0000-000000000001' and path = 'projects/j1/punch/p2') = 'done', 'p2 not done');
select pg_temp.check((select data->>'title' || '|' || (data->>'location') || '|' || (data->>'priority') || '|' || (data->'assignees'->>0) from public.hub_docs where company_id = 'e2000000-0000-0000-0000-000000000001' and path = 'projects/j1/punch/p2') = 'Peak item|Bath|high|Bob Crew', 'marking done changed other fields');
select pg_temp.check((select data->'activity'->-1->>'who' from public.hub_docs where company_id = 'e2000000-0000-0000-0000-000000000001' and path = 'projects/j1/punch/p2') = 'Sam Peak (Peak Plumbing)', 'done not in the item history');
select pg_temp.check(exists (select 1 from public.hub_changes where path = 'projects/j1/punch/p2' and actor = 'e1000000-0000-0000-0000-0000000000a6' and source = 'web'), 'done not in the change log (two-way sync)');
select pg_temp.check((select data->>'status' from public.hub_docs where company_id = 'e2000000-0000-0000-0000-000000000001' and path = 'projects/j1/punch/p3') = 'todo'
                 and (select data->>'status' from public.hub_docs where company_id = 'e2000000-0000-0000-0000-000000000002' and path = 'projects/j1/punch/p1') = 'todo', 'another item changed');

set role authenticated; select pg_temp.login('e1000000-0000-0000-0000-0000000000a7');   -- Volt
select pg_temp.check(pg_temp.ids('projects/j1/punch') = 'p3', 'Volt punch: not only its item');
select pg_temp.check(pg_temp.ids('projects/j1/rfis') = '' and pg_temp.ids('projects/j1/changeOrders') = '' and pg_temp.ids('projects/j1/invoices') = '', 'Volt sees screens it does not have');
select pg_temp.blocked($q$select public.portal_punch_done('e2000000-0000-0000-0000-000000000001','j1','p2')$q$, 'Volt marks Peak''s item done');
reset role;
-- a sub whose punch screen is off can't mark even its own item
set role authenticated; select pg_temp.login('e1000000-0000-0000-0000-0000000000a2');
select public.portal_save_screens((select id from ids where k = 'psb'), '[{"screen":"schedule","fields":["status"]}]');
reset role;
set role authenticated; select pg_temp.login('e1000000-0000-0000-0000-0000000000a7');
select pg_temp.check(pg_temp.ids('projects/j1/punch') = '', 'punch still shown after the screen went off');
select pg_temp.blocked($q$select public.portal_punch_done('e2000000-0000-0000-0000-000000000001','j1','p3')$q$, 'sub marks done with its punch screen off');
reset role;

-- architect: default menu, no money
set role authenticated; select pg_temp.login('e1000000-0000-0000-0000-0000000000a5');
select pg_temp.check(pg_temp.ids('projects/j1/changeOrders') = '' and pg_temp.ids('projects/j1/draws') = '' and pg_temp.ids('projects/j1/invoices') = '', 'architect sees money by default');
select pg_temp.check(pg_temp.ids('projects/j1/rfis') = '', 'architect sees RFIs not linked to the client side');
select pg_temp.blocked($q$select public.portal_punch_done('e2000000-0000-0000-0000-000000000001','j1','p2')$q$, 'architect marks a punch item done');
reset role;

-- another project's client (portal on K only; a later, expired link was refused above) and the outsider company
set role authenticated; select pg_temp.login('e1000000-0000-0000-0000-0000000000a8');
select pg_temp.check(pg_temp.ids('projects') = 'k1' and pg_temp.ids('projects/j1/punch') = '' and pg_temp.ids('projects/j1/phases') = '' and pg_temp.ids('projects/k1/punch') = '', 'K client reads job J (or untagged K items)');
select pg_temp.check(public.guest_hub_file('e3000000-0000-0000-0000-000000000001','aaaa0000aaaa0000aaaa0000aaaa0000') is null, 'K client opens a J file');
select pg_temp.check((select count(*) from jsonb_array_elements(public.portal_context('e2000000-0000-0000-0000-000000000001')->'projects')) = 1, 'K client context lists other projects');
reset role;
set role authenticated; select pg_temp.login('e1000000-0000-0000-0000-0000000000b1');   -- outsider's client
select pg_temp.check(pg_temp.ids('projects') = '' and pg_temp.ids('projects/j1/punch') = '', 'outsider guest reads our portal');
select pg_temp.check(public.guest_hub_file('e3000000-0000-0000-0000-000000000001','aaaa0000aaaa0000aaaa0000aaaa0000') is null, 'outsider guest opens our file');
reset role;
set role authenticated; select pg_temp.login('e1000000-0000-0000-0000-0000000000a9');   -- outsider owner
select pg_temp.check(pg_temp.ids('projects/j1/punch') = '', 'outsider owner reads our portal');
select pg_temp.blocked(format($q$select * from public.portal_hub_read_as(%L, 'projects/j1/punch')$q$, (select id from ids where k = 'pc')), 'outsider owner opens our portal as them');
select pg_temp.blocked(format($q$select public.portal_context_as(%L)$q$, (select id from ids where k = 'pc')), 'outsider owner reads our portal context');
select pg_temp.blocked(format($q$select public.portal_delete(%L)$q$, (select id from ids where k = 'pc')), 'outsider owner deletes our portal');
select pg_temp.check(pg_temp.n('public.contacts') = 0, 'outsider owner reads our directory');
reset role;

-- ---------- "Open as them" (office, read only) matches what the guest gets ----------
set role authenticated; select pg_temp.login('e1000000-0000-0000-0000-0000000000a2');
select pg_temp.check(pg_temp.as_ids((select id from ids where k = 'psa'), 'projects/j1/punch') = 'p2', 'open as Peak: punch wrong');
select pg_temp.check(pg_temp.as_ids((select id from ids where k = 'psa'), 'projects/j1/draws') = '', 'open as Peak shows draws');
select pg_temp.check(pg_temp.as_ids((select id from ids where k = 'pc'), 'projects/j1/punch') = 'p1', 'open as client: punch wrong');
select pg_temp.check((select string_agg(doc_id, ',') from public.portal_hub_read_as((select id from ids where k = 'pc'), 'projects/j1/punch') where data::text like '%Bob Crew%') is null, 'open as them leaked crew names');
select pg_temp.check(coalesce((select string_agg(data::text, ',') from public.portal_hub_read_as((select id from ids where k = 'pc'), 'projects')), '') !~ 'FACT(OWNER|TYPE|MONEY|ARCHIVE)', 'open as them shows project facts (0047)');
select pg_temp.check(coalesce((select string_agg(data::text, ',') from public.portal_hub_read_as((select id from ids where k = 'pc'), 'projects')), '') !~ 'on_hold', 'open as them shows the project status (0052)');
select pg_temp.check(public.portal_preview((select id from ids where k = 'pc'), 'e3000000-0000-0000-0000-000000000001')->'rows'->'punch'->0->>'id' = 'p1', 'preview punch wrong');
select pg_temp.check((public.portal_preview((select id from ids where k = 'pc'), 'e3000000-0000-0000-0000-000000000001'))::text not like '%LN-555%', 'preview leaked the loan number');
-- changing the email removes whoever signed in with the old one
select public.contact_save('e2000000-0000-0000-0000-000000000001', (select id from ids where k = 'sb'), 'Val Volt','Volt Electric','sub','Electrical','val@volt.test',null);
select pg_temp.check(not exists (select 1 from public.project_guests where user_id = 'e1000000-0000-0000-0000-0000000000a7'), 'old email kept access');
-- 0023: a change-order document carries its cost (coAmount, staff with money only). Plans & documents in a portal,
-- every detail ticked, still never sends the cost, the CO number's money or a Dropbox link.
reset role;
insert into public.hub_docs (company_id, path, parent, doc_id, data, money) values
 ('e2000000-0000-0000-0000-000000000001','projects/j1/documents/dco','projects/j1/documents','dco','{"title":"CO 3 signed","type":"co","coNumber":"3","coAmount":1300,"status":"approved","rev":"B","dropbox":"https://dropbox.example/x"}', false),
 ('e2000000-0000-0000-0000-000000000001','projects/j1/documents/dpl','projects/j1/documents','dpl','{"title":"A-101 plan","type":"plan","discipline":"Architectural","coAmount":4321,"status":"current","rev":"C","dropbox":"https://dropbox.example/y"}', false);
set role authenticated; select pg_temp.login('e1000000-0000-0000-0000-0000000000a2');
select pg_temp.blocked(format($q$select public.portal_save_screens(%L, '[{"screen":"documents","fields":["coAmount"]}]')$q$, (select id from ids where k = 'pc')), 'CO cost shared on Plans & documents');
select public.portal_save_screens((select id from ids where k = 'pc'), '[{"screen":"documents","fields":["date","discipline","rev","status","from","notes","files"]}]');
reset role;
set role authenticated; select pg_temp.login('e1000000-0000-0000-0000-0000000000a4');
select pg_temp.check(pg_temp.coll('projects/j1/documents') like '%A-101 plan%', 'documents screen on but the plan is missing');
select pg_temp.check(pg_temp.coll('projects/j1/documents') not like '%CO 3 signed%', 'a change-order document went to a guest');
select pg_temp.check(pg_temp.coll('projects/j1/documents') not like '%coAmount%' and pg_temp.coll('projects/j1/documents') not like '%1300%' and pg_temp.coll('projects/j1/documents') not like '%4321%' and pg_temp.coll('projects/j1/documents') not like '%dropbox%', 'document leaked the CO cost or a Dropbox link');
reset role;
set role authenticated; select pg_temp.login('e1000000-0000-0000-0000-0000000000a1');
select pg_temp.check((select string_agg(doc_id, ',') from public.portal_hub_read_as((select id from ids where k = 'pc'), 'projects/j1/documents')) = 'dpl'
                 and (select jsonb_agg(data)::text from public.portal_hub_read_as((select id from ids where k = 'pc'), 'projects/j1/documents')) !~ '(1300|4321)', 'Open as them shows the CO cost');
reset role;
set role authenticated; select pg_temp.login('e1000000-0000-0000-0000-0000000000a2');
-- removing a project from a portal removes the guest's access there
select public.portal_set_projects((select id from ids where k = 'pc'), '{e3000000-0000-0000-0000-000000000002}');
reset role;
set role authenticated; select pg_temp.login('e1000000-0000-0000-0000-0000000000a4');
select pg_temp.check(pg_temp.ids('projects') = 'k1' and pg_temp.ids('projects/j1/punch') = '', 'removed project still readable');
select pg_temp.check(public.guest_hub_file('e3000000-0000-0000-0000-000000000001','aaaa0000aaaa0000aaaa0000aaaa0000') is null, 'removed project file still readable');
reset role;
set role authenticated; select pg_temp.login('e1000000-0000-0000-0000-0000000000a2');
select public.portal_delete((select id from ids where k = 'psa'));
reset role;
select pg_temp.check(not exists (select 1 from public.project_guests where user_id = 'e1000000-0000-0000-0000-0000000000a6')
                 and not exists (select 1 from public.hub_portals h where h.portal_id = (select id from ids where k = 'psa')), 'deleted portal left access');
set role authenticated; select pg_temp.login('e1000000-0000-0000-0000-0000000000a6');
select pg_temp.check(pg_temp.ids('projects/j1/punch') = '', 'deleted portal still readable');
reset role;

-- ---------- second wall: the materialized rows can't carry a locked detail even if written by hand ----------
select pg_temp.blocked($q$insert into public.portal_screens (portal_id, company_id, screen, fields) values ((select id from ids where k = 'pc'),'e2000000-0000-0000-0000-000000000001','invoices','{reference}')$q$, 'crafted screen row with a check number accepted');
select pg_temp.blocked($q$insert into public.portal_screens (portal_id, company_id, screen, fields) values ((select id from ids where k = 'pc'),'e2000000-0000-0000-0000-000000000001','punch','{assignees}')$q$, 'crafted screen row with crew names accepted');
select pg_temp.blocked($q$insert into public.portal_screens (portal_id, company_id, screen, fields) values ((select id from ids where k = 'pc'),'e2000000-0000-0000-0000-000000000001','overview','{lender}')$q$, 'crafted screen row with the lender accepted');
\o

select case when count(*) = 0 then 'ALL PORTAL TESTS PASSED' else 'FAILED: ' || string_agg(why, '; ') end from pg_temp.failures;
do $$ begin if exists (select 1 from pg_temp.failures) then raise exception 'portal tests failed'; end if; end $$;
