-- Share builder part 2 (0019) attack tests: Site Photos and Plans & Documents shares, photos on punch shares, and
-- the file rule. A guest opens a Hub file only while a published share gives them a record it is attached to; never
-- money files, change orders, unpicked contracts, other projects' or other companies' files, or after unpublish.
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
\o /dev/null

-- company S (live): owner e1, office e2, field e3; client e4 and sub e5 on J (Hub "j1"); client e6 on K ("k1");
-- company Z: owner e7, client e8 on its project (also Hub "j1").
insert into auth.users (id, email) values ('bd000000-0000-0000-0000-0000000000e1','o@sf.test'), ('bd000000-0000-0000-0000-0000000000e2','f@sf.test'), ('bd000000-0000-0000-0000-0000000000e3','d@sf.test'),
 ('bd000000-0000-0000-0000-0000000000e4','c@sf.test'), ('bd000000-0000-0000-0000-0000000000e5','s@sf.test'), ('bd000000-0000-0000-0000-0000000000e6','k@sf.test'), ('bd000000-0000-0000-0000-0000000000e7','z@sf.test'), ('bd000000-0000-0000-0000-0000000000e8','zc@sf.test');
insert into public.companies (id, name) values ('bc000000-0000-0000-0000-000000000001','SF'), ('bc000000-0000-0000-0000-000000000002','SFZ');
insert into private.hub_settings (company_id, mode) values ('bc000000-0000-0000-0000-000000000001','live');
insert into public.company_members (company_id, user_id, role) values ('bc000000-0000-0000-0000-000000000001','bd000000-0000-0000-0000-0000000000e1','owner'), ('bc000000-0000-0000-0000-000000000001','bd000000-0000-0000-0000-0000000000e2','office'),
 ('bc000000-0000-0000-0000-000000000001','bd000000-0000-0000-0000-0000000000e3','field'), ('bc000000-0000-0000-0000-000000000002','bd000000-0000-0000-0000-0000000000e7','owner');
insert into public.projects (id, company_id, name, hub_ref) values ('c4000000-0000-0000-0000-000000000001','bc000000-0000-0000-0000-000000000001','J','j1'), ('c4000000-0000-0000-0000-000000000002','bc000000-0000-0000-0000-000000000001','K','k1'), ('c4000000-0000-0000-0000-000000000003','bc000000-0000-0000-0000-000000000002','Z1','j1');
insert into public.project_guests (project_id, user_id, company_id, role, org_name) values
 ('c4000000-0000-0000-0000-000000000001','bd000000-0000-0000-0000-0000000000e4','bc000000-0000-0000-0000-000000000001','client', null), ('c4000000-0000-0000-0000-000000000001','bd000000-0000-0000-0000-0000000000e5','bc000000-0000-0000-0000-000000000001','sub', 'Sparks'), ('c4000000-0000-0000-0000-000000000002','bd000000-0000-0000-0000-0000000000e6','bc000000-0000-0000-0000-000000000001','client', null), ('c4000000-0000-0000-0000-000000000003','bd000000-0000-0000-0000-0000000000e8','bc000000-0000-0000-0000-000000000002','client', null);
insert into public.hub_files (company_id, id, name, content_type, size_bytes, money, stored) values
 ('bc000000-0000-0000-0000-000000000001','a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1','punch.jpg','image/jpeg',10,false,true), ('bc000000-0000-0000-0000-000000000001','a2a2a2a2a2a2a2a2a2a2a2a2a2a2a2a2','thumb.jpg','image/jpeg',10,false,true),
 ('bc000000-0000-0000-0000-000000000001','a3a3a3a3a3a3a3a3a3a3a3a3a3a3a3a3','plans.pdf','application/pdf',10,false,true), ('bc000000-0000-0000-0000-000000000001','a4a4a4a4a4a4a4a4a4a4a4a4a4a4a4a4','co.pdf','application/pdf',10,false,true),
 ('bc000000-0000-0000-0000-000000000001','a5a5a5a5a5a5a5a5a5a5a5a5a5a5a5a5','contract.pdf','application/pdf',10,false,true), ('bc000000-0000-0000-0000-000000000001','a6a6a6a6a6a6a6a6a6a6a6a6a6a6a6a6','other.jpg','image/jpeg',10,false,true),
 ('bc000000-0000-0000-0000-000000000001','a7a7a7a7a7a7a7a7a7a7a7a7a7a7a7a7','invoice.pdf','application/pdf',10,true,true), ('bc000000-0000-0000-0000-000000000001','a8a8a8a8a8a8a8a8a8a8a8a8a8a8a8a8','notyet.jpg','image/jpeg',10,false,false),
 ('bc000000-0000-0000-0000-000000000001','a9a9a9a9a9a9a9a9a9a9a9a9a9a9a9a9','k.jpg','image/jpeg',10,false,true), ('bc000000-0000-0000-0000-000000000002','aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa','z.jpg','image/jpeg',10,false,true);
insert into storage.objects (bucket_id, name) select 'hub-files', company_id || '/' || id from public.hub_files where company_id in ('bc000000-0000-0000-0000-000000000001','bc000000-0000-0000-0000-000000000002');
insert into public.hub_docs (company_id, path, parent, doc_id, data, money) values
 ('bc000000-0000-0000-0000-000000000001','projects/j1/punch/p1','projects/j1/punch','p1','{"title":"Scuff","status":"todo","attachments":[{"id":"a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1","name":"punch.jpg","contentType":"image/jpeg"},{"url":"https://www.dropbox.com/x","name":"outside"}]}', false),
 ('bc000000-0000-0000-0000-000000000001','projects/j1/punch/p2','projects/j1/punch','p2','{"title":"Hidden","status":"todo","attachments":[{"id":"a6a6a6a6a6a6a6a6a6a6a6a6a6a6a6a6","name":"other.jpg"}]}', false),
 ('bc000000-0000-0000-0000-000000000001','projects/j1/photos/ph1','projects/j1/photos','ph1','{"date":"2026-12-01","building":"Main","count":40,"folderUrl":"https://www.dropbox.com/home/secret","thumbs":[{"f":"/_blob/a2a2a2a2a2a2a2a2a2a2a2a2a2a2a2a2","name":"IMG1.jpg","url":"https://www.dropbox.com/home/secret/IMG1.jpg"}]}', false),
 ('bc000000-0000-0000-0000-000000000001','projects/j1/documents/d1','projects/j1/documents','d1','{"title":"Plan set","type":"plans","discipline":"Architectural","status":"current","rev":"B","attachments":[{"id":"a3a3a3a3a3a3a3a3a3a3a3a3a3a3a3a3","name":"plans.pdf","url":"/_blob/a3a3a3a3a3a3a3a3a3a3a3a3a3a3a3a3"},{"id":"a7a7a7a7a7a7a7a7a7a7a7a7a7a7a7a7","name":"invoice.pdf"},{"id":"a8a8a8a8a8a8a8a8a8a8a8a8a8a8a8a8","name":"notyet.jpg"}]}', false),
 ('bc000000-0000-0000-0000-000000000001','projects/j1/documents/d2','projects/j1/documents','d2','{"title":"CO 3","type":"co","coAmount":5000,"category":"c1","attachments":[{"id":"a4a4a4a4a4a4a4a4a4a4a4a4a4a4a4a4","name":"co.pdf"}]}', false),
 ('bc000000-0000-0000-0000-000000000001','projects/j1/documents/d3','projects/j1/documents','d3','{"title":"Contract","type":"contract","attachments":[{"id":"a5a5a5a5a5a5a5a5a5a5a5a5a5a5a5a5","name":"contract.pdf"}]}', false),
 ('bc000000-0000-0000-0000-000000000001','projects/j1/documents/d4','projects/j1/documents','d4','{"title":"Loan docs","type":"report","discipline":"Loan / Legal"}', false),
 ('bc000000-0000-0000-0000-000000000001','projects/j1/invoices/i1','projects/j1/invoices','i1','{"vendor":"X","attachments":[{"id":"a7a7a7a7a7a7a7a7a7a7a7a7a7a7a7a7"}]}', true),
 ('bc000000-0000-0000-0000-000000000001','projects/k1/punch/q1','projects/k1/punch','q1','{"title":"K","attachments":[{"id":"a9a9a9a9a9a9a9a9a9a9a9a9a9a9a9a9"}]}', false),
 ('bc000000-0000-0000-0000-000000000002','projects/j1/punch/z1','projects/j1/punch','z1','{"title":"Z","attachments":[{"id":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"}]}', false);
create temp table ids (k text, id uuid); grant all on ids to authenticated;
-- can the signed-in user open file f of project p? (both the /_blob check and the storage read rule)
create function pg_temp.opens(p uuid, f text) returns boolean language sql as $$
  select public.guest_hub_file(p, f) is not null
     and exists (select 1 from storage.objects o where o.bucket_id = 'hub-files' and o.name like '%/' || f)
$$;
create function pg_temp.sees(f text) returns boolean language sql as $$
  select exists (select 1 from storage.objects o where o.bucket_id = 'hub-files' and o.name like '%/' || f)
$$;
grant execute on all functions in schema pg_temp to authenticated;

-- ---------- nothing shared yet ----------
set role authenticated; select pg_temp.login('bd000000-0000-0000-0000-0000000000e4');
select pg_temp.check(not pg_temp.sees('a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1'), 'client reads a punch photo from storage before anything is shared');
select pg_temp.check(public.guest_hub_file('c4000000-0000-0000-0000-000000000001','a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1') is null, 'client opens a punch photo before anything is shared');
select pg_temp.check((select count(*) from public.hub_files) = 0, 'client reads hub_files directly');
reset role;

-- ---------- bad shares refused ----------
set role authenticated; select pg_temp.login('bd000000-0000-0000-0000-0000000000e2');
select pg_temp.blocked($q$select public.hub_share_save('c4000000-0000-0000-0000-000000000001','hub-documents',null,'x','clients','{}','{coAmount}','[]','{}')$q$, 'change-order amount shared');
select pg_temp.blocked($q$select public.hub_share_save('c4000000-0000-0000-0000-000000000001','hub-documents',null,'x','clients','{}','{category}','[]','{}')$q$, 'budget line shared');
select pg_temp.blocked($q$select public.hub_share_save('c4000000-0000-0000-0000-000000000001','hub-photos',null,'x','clients','{}','{folderUrl}','[]','{}')$q$, 'Dropbox folder link shared');
select pg_temp.blocked($q$select public.hub_share_save('c4000000-0000-0000-0000-000000000001','hub-photos',null,'x','clients','{}','{photos}','[{"key":"folderUrl","op":"contains","value":"x"}]','{}')$q$, 'condition on a Dropbox link');
select pg_temp.blocked($q$select public.hub_share_save('c4000000-0000-0000-0000-000000000001','hub-documents',null,'x','clients','{}','{files}','[{"key":"coAmount","op":"is","value":"5000"}]','{}')$q$, 'condition on a change-order amount');
reset role;
set role authenticated; select pg_temp.login('bd000000-0000-0000-0000-0000000000e3');
select pg_temp.blocked($q$select public.hub_share_save('c4000000-0000-0000-0000-000000000001','hub-photos',null,'x','clients','{}','{photos}','[]','{}')$q$, 'field publishes photos');
reset role;

-- ---------- punch list with photos, picked p1, for clients ----------
set role authenticated; select pg_temp.login('bd000000-0000-0000-0000-0000000000e2');
insert into ids select 'punch', public.hub_share_save('c4000000-0000-0000-0000-000000000001','hub-punch',null,'Punch','clients','{}','{status,photos}','[]','{p1}');
insert into ids select 'punchsub', public.hub_share_save('c4000000-0000-0000-0000-000000000001','hub-punch',null,'Punch subs','subs','{}','{status}','[]','{p1,p2}');
reset role;
set role authenticated; select pg_temp.login('bd000000-0000-0000-0000-0000000000e4');
select pg_temp.check(public.guest_hub('c4000000-0000-0000-0000-000000000001','hub-punch',(select id from ids where k='punch'))->'rows'->0->'files'->0->>'id' = 'a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1', 'client does not get the punch photo');
select pg_temp.check(public.guest_hub('c4000000-0000-0000-0000-000000000001','hub-punch',(select id from ids where k='punch'))::text not like '%dropbox%', 'an outside link on a punch item went out');
select pg_temp.check(pg_temp.opens('c4000000-0000-0000-0000-000000000001','a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1'), 'client cannot open the shared punch photo');
select pg_temp.check(not pg_temp.sees('a6a6a6a6a6a6a6a6a6a6a6a6a6a6a6a6') and public.guest_hub_file('c4000000-0000-0000-0000-000000000001','a6a6a6a6a6a6a6a6a6a6a6a6a6a6a6a6') is null, 'client opens a photo on an unpicked punch item');
select pg_temp.check(public.guest_hub_file('c4000000-0000-0000-0000-000000000002','a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1') is null, 'client opens the photo through another project');
reset role;
set role authenticated; select pg_temp.login('bd000000-0000-0000-0000-0000000000e5');   -- sub: sees p1 and p2 but without photos
select pg_temp.check(public.guest_hub('c4000000-0000-0000-0000-000000000001','hub-punch')::text not like '%a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1%', 'sub gets photo ids without the photos detail');
select pg_temp.check(not pg_temp.sees('a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1') and not pg_temp.sees('a6a6a6a6a6a6a6a6a6a6a6a6a6a6a6a6'), 'sub opens photos without the photos detail');
reset role;
set role authenticated; select pg_temp.login('bd000000-0000-0000-0000-0000000000e6');   -- client of another project
select pg_temp.check(not pg_temp.sees('a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1') and not pg_temp.sees('a9a9a9a9a9a9a9a9a9a9a9a9a9a9a9a9'), 'other project''s client opens files');
reset role;
set role authenticated; select pg_temp.login('bd000000-0000-0000-0000-0000000000e8');   -- other company's client (their project has the same Hub ref)
select pg_temp.check(not pg_temp.sees('a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1') and not pg_temp.sees('aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa') and public.guest_hub_file('c4000000-0000-0000-0000-000000000003','a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1') is null, 'other company''s client opens files');
reset role;

-- ---------- site photos ----------
set role authenticated; select pg_temp.login('bd000000-0000-0000-0000-0000000000e1');
insert into ids select 'photos', public.hub_share_save('c4000000-0000-0000-0000-000000000001','hub-photos',null,'Photos','clients','{}','{building,photos}','[]','{}');
reset role;
set role authenticated; select pg_temp.login('bd000000-0000-0000-0000-0000000000e4');
select pg_temp.check(public.guest_hub('c4000000-0000-0000-0000-000000000001','hub-photos')->'rows'->0->>'building' = 'Main', 'client does not get the photo day');
select pg_temp.check(public.guest_hub('c4000000-0000-0000-0000-000000000001','hub-photos')::text not like '%dropbox%', 'a Dropbox link went out with the photos');
select pg_temp.check(pg_temp.opens('c4000000-0000-0000-0000-000000000001','a2a2a2a2a2a2a2a2a2a2a2a2a2a2a2a2'), 'client cannot open a shared site photo');
reset role;

-- ---------- documents ----------
set role authenticated; select pg_temp.login('bd000000-0000-0000-0000-0000000000e2');
insert into ids select 'docs', public.hub_share_save('c4000000-0000-0000-0000-000000000001','hub-documents',null,'Docs','clients','{}','{status,rev,files}','[]','{}');
reset role;
set role authenticated; select pg_temp.login('bd000000-0000-0000-0000-0000000000e4');
select pg_temp.check((select array_agg(r->>'id' order by r->>'id') from jsonb_array_elements(public.guest_hub('c4000000-0000-0000-0000-000000000001','hub-documents')->'rows') r) = '{d1}', 'documents share is not plans only (change order, contract or loan papers went out)');
select pg_temp.check(public.guest_hub('c4000000-0000-0000-0000-000000000001','hub-documents')::text not like '%5000%', 'a change-order amount went out');
select pg_temp.check(pg_temp.opens('c4000000-0000-0000-0000-000000000001','a3a3a3a3a3a3a3a3a3a3a3a3a3a3a3a3'), 'client cannot open the shared plan set');
select pg_temp.check(not pg_temp.sees('a4a4a4a4a4a4a4a4a4a4a4a4a4a4a4a4'), 'client opens a change-order file');
select pg_temp.check(not pg_temp.sees('a5a5a5a5a5a5a5a5a5a5a5a5a5a5a5a5'), 'client opens an unpicked contract');
select pg_temp.check(not pg_temp.sees('a7a7a7a7a7a7a7a7a7a7a7a7a7a7a7a7') and public.guest_hub_file('c4000000-0000-0000-0000-000000000001','a7a7a7a7a7a7a7a7a7a7a7a7a7a7a7a7') is null, 'client opens a money file attached to a shared document');
select pg_temp.check(public.guest_hub_file('c4000000-0000-0000-0000-000000000001','a8a8a8a8a8a8a8a8a8a8a8a8a8a8a8a8') is null, 'client opens a file that is not stored yet');
reset role;
set role authenticated; select pg_temp.login('bd000000-0000-0000-0000-0000000000e2');   -- hand-pick the contract (and try the change order)
select public.hub_share_save('c4000000-0000-0000-0000-000000000001','hub-documents',(select id from ids where k='docs'),'Docs','clients','{}','{files}','[]','{d2,d3}');
reset role;
set role authenticated; select pg_temp.login('bd000000-0000-0000-0000-0000000000e4');
select pg_temp.check((select array_agg(r->>'id') from jsonb_array_elements(public.guest_hub('c4000000-0000-0000-0000-000000000001','hub-documents')->'rows') r) = '{d3}', 'hand-picked documents are not the contract only');
select pg_temp.check(pg_temp.opens('c4000000-0000-0000-0000-000000000001','a5a5a5a5a5a5a5a5a5a5a5a5a5a5a5a5'), 'client cannot open the hand-picked contract');
select pg_temp.check(not pg_temp.sees('a4a4a4a4a4a4a4a4a4a4a4a4a4a4a4a4'), 'client opens a hand-picked change order');
select pg_temp.check(not pg_temp.sees('a3a3a3a3a3a3a3a3a3a3a3a3a3a3a3a3'), 'client still opens the plan set after it was unpicked');
reset role;

-- ---------- unpublish ----------
set role authenticated; select pg_temp.login('bd000000-0000-0000-0000-0000000000e2');
select public.view_share_delete((select id from ids where k='punch'));
select public.view_share_delete((select id from ids where k='photos'));
reset role;
set role authenticated; select pg_temp.login('bd000000-0000-0000-0000-0000000000e4');
select pg_temp.check(not pg_temp.sees('a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1') and public.guest_hub_file('c4000000-0000-0000-0000-000000000001','a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1') is null, 'punch photo opens after unpublish');
select pg_temp.check(not pg_temp.sees('a2a2a2a2a2a2a2a2a2a2a2a2a2a2a2a2'), 'site photo opens after unpublish');
reset role;

-- staff still read their files as before
set role authenticated; select pg_temp.login('bd000000-0000-0000-0000-0000000000e3');
select pg_temp.check(pg_temp.sees('a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1') and not pg_temp.sees('a7a7a7a7a7a7a7a7a7a7a7a7a7a7a7a7'), 'field staff file access changed');
reset role;

\o
select case when count(*) = 0 then 'ALL HUB SHARE FILE TESTS PASSED' else 'FAILED: ' || string_agg(why, '; ') end from pg_temp.failures;
do $$ begin if exists (select 1 from pg_temp.failures) then raise exception 'hub share file tests failed'; end if; end $$;
