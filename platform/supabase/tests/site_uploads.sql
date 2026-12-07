-- Site uploads (0020) attack tests: clients and subs add files only on items a published share gives them, or
-- "send to the office"; only allowed file types and sizes; a guest's upload is seen by them and our staff, and by
-- other guests only after the office adds it to a shared item; staff upload the new types up to 500 MB.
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
-- company S (live): owner a1, office a2, field a3; client a4 and sub a5 on J ("j1"); client a6 on K ("k1");
-- company Z (live): client a8 on its project.
insert into auth.users (id, email) values ('b3000000-0000-0000-0000-0000000000a1','o@up.test'), ('b3000000-0000-0000-0000-0000000000a2','f@up.test'), ('b3000000-0000-0000-0000-0000000000a3','d@up.test'),
 ('b3000000-0000-0000-0000-0000000000a4','c@up.test'), ('b3000000-0000-0000-0000-0000000000a5','s@up.test'), ('b3000000-0000-0000-0000-0000000000a6','k@up.test'), ('b3000000-0000-0000-0000-0000000000a8','zc@up.test');
insert into public.companies (id, name) values ('b4000000-0000-0000-0000-000000000001','UP'), ('b4000000-0000-0000-0000-000000000002','UPZ');
insert into private.hub_settings (company_id, mode) values ('b4000000-0000-0000-0000-000000000001','live'), ('b4000000-0000-0000-0000-000000000002','live');
insert into public.company_members (company_id, user_id, role) values ('b4000000-0000-0000-0000-000000000001','b3000000-0000-0000-0000-0000000000a1','owner'), ('b4000000-0000-0000-0000-000000000001','b3000000-0000-0000-0000-0000000000a2','office'), ('b4000000-0000-0000-0000-000000000001','b3000000-0000-0000-0000-0000000000a3','field');
insert into public.projects (id, company_id, name, hub_ref) values ('c6000000-0000-0000-0000-000000000001','b4000000-0000-0000-0000-000000000001','J','j1'), ('c6000000-0000-0000-0000-000000000002','b4000000-0000-0000-0000-000000000001','K','k1'), ('c6000000-0000-0000-0000-000000000003','b4000000-0000-0000-0000-000000000002','Z1','j1');
insert into public.project_guests (project_id, user_id, company_id, role, org_name) values
 ('c6000000-0000-0000-0000-000000000001','b3000000-0000-0000-0000-0000000000a4','b4000000-0000-0000-0000-000000000001','client', null), ('c6000000-0000-0000-0000-000000000001','b3000000-0000-0000-0000-0000000000a5','b4000000-0000-0000-0000-000000000001','sub', 'Sparks'), ('c6000000-0000-0000-0000-000000000002','b3000000-0000-0000-0000-0000000000a6','b4000000-0000-0000-0000-000000000001','client', null), ('c6000000-0000-0000-0000-000000000003','b3000000-0000-0000-0000-0000000000a8','b4000000-0000-0000-0000-000000000002','client', null);
insert into public.hub_docs (company_id, path, parent, doc_id, data, money) values
 ('b4000000-0000-0000-0000-000000000001','projects/j1/punch/p1','projects/j1/punch','p1','{"title":"Outlet cover","status":"todo"}', false),
 ('b4000000-0000-0000-0000-000000000001','projects/j1/punch/p2','projects/j1/punch','p2','{"title":"Hidden item","status":"todo"}', false),
 ('b4000000-0000-0000-0000-000000000001','projects/k1/punch/q1','projects/k1/punch','q1','{"title":"K item","status":"todo"}', false);
create temp table ids (k text, v text); grant all on ids to authenticated;
create function pg_temp.put(c uuid, f text) returns void language sql as $$ insert into storage.objects (bucket_id, name) values ('hub-files', c || '/' || f) $$;
create function pg_temp.sees(f text) returns boolean language sql as $$ select exists (select 1 from storage.objects where bucket_id = 'hub-files' and name like '%/' || f) $$;
grant execute on all functions in schema pg_temp to authenticated;

-- ---------- before anything is shared: only "send to the office" ----------
set role authenticated; select pg_temp.login('b3000000-0000-0000-0000-0000000000a4');
select pg_temp.blocked($q$select public.guest_new_file('c6000000-0000-0000-0000-000000000001','hub-punch','p1','a.jpg','image/jpeg',1000)$q$, 'client uploads to a punch item before it is shared');
select pg_temp.allowed($q$insert into ids select 'office', public.guest_new_file('c6000000-0000-0000-0000-000000000001','office',null,'invoice.pdf','application/pdf',1000)->>'id'$q$, 'client cannot send a file to the office');
select pg_temp.blocked($q$select public.guest_new_file('c6000000-0000-0000-0000-000000000001','office','p1','x.pdf','application/pdf',1000)$q$, 'office upload pinned to an item');
select pg_temp.blocked($q$select public.guest_new_file('c6000000-0000-0000-0000-000000000002','office',null,'x.pdf','application/pdf',1000)$q$, 'client sends files to someone else''s project');
select pg_temp.blocked($q$select public.guest_new_file('c6000000-0000-0000-0000-000000000003','office',null,'x.pdf','application/pdf',1000)$q$, 'client sends files to another company''s project');
select pg_temp.blocked($q$select public.hub_new_file('b4000000-0000-0000-0000-000000000001','x.jpg','image/jpeg',1000)$q$, 'client uses the staff upload');
-- types and sizes
select pg_temp.blocked($q$select public.guest_new_file('c6000000-0000-0000-0000-000000000001','office',null,'x.html','text/html',1000)$q$, 'HTML file accepted');
select pg_temp.blocked($q$select public.guest_new_file('c6000000-0000-0000-0000-000000000001','office',null,'x.svg','image/svg+xml',1000)$q$, 'SVG accepted');
select pg_temp.blocked($q$select public.guest_new_file('c6000000-0000-0000-0000-000000000001','office',null,'x.exe','application/octet-stream',1000)$q$, 'program file accepted');
select pg_temp.blocked($q$select public.guest_new_file('c6000000-0000-0000-0000-000000000001','office',null,'big.mp4','video/mp4',600000000)$q$, 'file over 500 MB accepted');
select pg_temp.allowed($q$select public.guest_new_file('c6000000-0000-0000-0000-000000000001','office',null,'plans.dwg','image/vnd.dwg',400000000)$q$, 'CAD file under 500 MB refused');
select pg_temp.allowed($q$select public.guest_new_file('c6000000-0000-0000-0000-000000000001','office',null,'sched.xlsx','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',1000)$q$, 'Excel file refused');
reset role;

-- ---------- storing: only your own registered file, once ----------
set role authenticated; select pg_temp.login('b3000000-0000-0000-0000-0000000000a5');   -- sub tries to store the client's file
select pg_temp.blocked(format($q$select pg_temp.put('b4000000-0000-0000-0000-000000000001', %L)$q$, (select v from ids where k = 'office')), 'sub stores into the client''s upload slot');
select pg_temp.blocked($q$select pg_temp.put('b4000000-0000-0000-0000-000000000001', 'ffffffffffffffffffffffffffffffff')$q$, 'sub stores an unregistered file');
reset role;
set role authenticated; select pg_temp.login('b3000000-0000-0000-0000-0000000000a4');
select pg_temp.blocked(format($q$select public.guest_file_done('c6000000-0000-0000-0000-000000000001','office',null,%L)$q$, (select v from ids where k = 'office')), 'upload marked done before the file arrived');
select pg_temp.allowed(format($q$select pg_temp.put('b4000000-0000-0000-0000-000000000001', %L)$q$, (select v from ids where k = 'office')), 'client cannot store their own registered file');
select pg_temp.allowed(format($q$select public.guest_file_done('c6000000-0000-0000-0000-000000000001','office',null,%L,'Invoice for December')$q$, (select v from ids where k = 'office')), 'client cannot finish their upload');
select pg_temp.blocked(format($q$select public.guest_file_done('c6000000-0000-0000-0000-000000000001','office',null,%L)$q$, (select v from ids where k = 'office')), 'the same upload recorded twice');
select pg_temp.check(pg_temp.sees((select v from ids where k = 'office')), 'client cannot open their own upload');
select pg_temp.check(public.guest_hub_file('c6000000-0000-0000-0000-000000000001', (select v from ids where k = 'office')) is not null, 'client cannot open their own upload through the website');
select pg_temp.check(public.guest_office_uploads('c6000000-0000-0000-0000-000000000001')->0->>'note' = 'Invoice for December', 'client does not see what they sent to the office');
select pg_temp.blocked($q$select count(*) from public.hub_docs$q$, 'client reads Hub records directly');
reset role;
-- the record the office sees
select pg_temp.check((select data->>'section' = 'office' and data->>'byName' like '%(Client)' and data->>'status' = 'new'
                      from public.hub_docs where path = 'projects/j1/guestphotos/g_' || (select v from ids where k = 'office')), 'office record missing or wrong');
set role authenticated; select pg_temp.login('b3000000-0000-0000-0000-0000000000a5');   -- sub doesn't see the client's file
select pg_temp.check(not pg_temp.sees((select v from ids where k = 'office')), 'sub opens the client''s upload');
select pg_temp.check(public.guest_office_uploads('c6000000-0000-0000-0000-000000000001') = '[]'::jsonb, 'sub sees the client''s office uploads');
reset role;
set role authenticated; select pg_temp.login('b3000000-0000-0000-0000-0000000000a3');   -- field staff see it and can mark it handled
select pg_temp.check(pg_temp.sees((select v from ids where k = 'office')), 'field staff cannot open a client upload');
select pg_temp.allowed(format($q$select public.hub_write('b4000000-0000-0000-0000-000000000001', 'projects/j1/guestphotos/g_' || %L, 'merge', '{"status":"done"}')$q$, (select v from ids where k = 'office')), 'field staff cannot mark a client upload handled');
reset role;

-- ---------- uploads on a shared punch item ----------
set role authenticated; select pg_temp.login('b3000000-0000-0000-0000-0000000000a2');
select public.hub_share_save('c6000000-0000-0000-0000-000000000001','hub-punch',null,'Punch','clients','{}','{status,photos}','[]','{p1}');
select public.hub_share_save('c6000000-0000-0000-0000-000000000001','hub-punch',null,'Punch subs','subs','{}','{status,photos}','[]','{p1}');
-- 0022: p1 belongs to Sparks (subs get only their own company's items)
select public.hub_item_tags_save('c6000000-0000-0000-0000-000000000001','hub-punch','{p1}','client','Sparks');
reset role;
set role authenticated; select pg_temp.login('b3000000-0000-0000-0000-0000000000a4');
select pg_temp.blocked($q$select public.guest_new_file('c6000000-0000-0000-0000-000000000001','hub-punch','p2','a.jpg','image/jpeg',1000)$q$, 'client uploads to an unshared punch item');
select pg_temp.blocked($q$select public.guest_new_file('c6000000-0000-0000-0000-000000000001','hub-punch','q1','a.jpg','image/jpeg',1000)$q$, 'client uploads to another project''s item');
select pg_temp.blocked($q$select public.guest_new_file('c6000000-0000-0000-0000-000000000001','hub-photos',null,'a.jpg','image/jpeg',1000)$q$, 'client uploads site photos without a photos share');
insert into ids select 'p1', public.guest_new_file('c6000000-0000-0000-0000-000000000001','hub-punch','p1','done.jpg','image/jpeg',1000)->>'id';
select pg_temp.put('b4000000-0000-0000-0000-000000000001', (select v from ids where k = 'p1'));
select public.guest_file_done('c6000000-0000-0000-0000-000000000001','hub-punch','p1',(select v from ids where k = 'p1'),'Fixed');
select pg_temp.check(public.guest_hub('c6000000-0000-0000-0000-000000000001','hub-punch')->'mine'->0->>'item' = 'p1', 'client does not see their photo on the item');
reset role;
set role authenticated; select pg_temp.login('b3000000-0000-0000-0000-0000000000a5');   -- sub sees p1 with photos, but not the client's photo yet
select pg_temp.check(not pg_temp.sees((select v from ids where k = 'p1')) and public.guest_hub('c6000000-0000-0000-0000-000000000001','hub-punch')::text not like '%' || (select v from ids where k = 'p1') || '%', 'sub sees the client''s photo before the office shares it');
reset role;
set role authenticated; select pg_temp.login('b3000000-0000-0000-0000-0000000000a2');   -- office adds it to the item
select public.hub_write('b4000000-0000-0000-0000-000000000001','projects/j1/punch/p1','merge', jsonb_build_object('attachments', jsonb_build_array(jsonb_build_object('id', (select v from ids where k = 'p1'), 'name', 'done.jpg', 'contentType', 'image/jpeg'))));
reset role;
set role authenticated; select pg_temp.login('b3000000-0000-0000-0000-0000000000a5');
select pg_temp.check(pg_temp.sees((select v from ids where k = 'p1')), 'sub cannot see the photo after the office added it to the shared item');
reset role;

-- ---------- limits ----------
insert into public.hub_files (company_id, id, name, content_type, size_bytes, money, stored, created_by)
select 'b4000000-0000-0000-0000-000000000001', md5('lim' || g), 'x.jpg', 'image/jpeg', 10, false, true, 'b3000000-0000-0000-0000-0000000000a6' from generate_series(1, 60) g;
set role authenticated; select pg_temp.login('b3000000-0000-0000-0000-0000000000a6');
select pg_temp.blocked($q$select public.guest_new_file('c6000000-0000-0000-0000-000000000002','office',null,'x.jpg','image/jpeg',1000)$q$, 'more than 60 uploads a day');
reset role;

-- ---------- staff: new types and size ----------
set role authenticated; select pg_temp.login('b3000000-0000-0000-0000-0000000000a3');
select pg_temp.allowed($q$select public.hub_new_file('b4000000-0000-0000-0000-000000000001','set.pdf','application/pdf',300000000)$q$, 'staff cannot upload a 300 MB plan set');
select pg_temp.allowed($q$select public.hub_new_file('b4000000-0000-0000-0000-000000000001','spec.docx','application/vnd.openxmlformats-officedocument.wordprocessingml.document',1000)$q$, 'staff cannot upload a Word file');
select pg_temp.blocked($q$select public.hub_new_file('b4000000-0000-0000-0000-000000000001','x.html','text/html',1000)$q$, 'staff upload HTML');
select pg_temp.blocked($q$select public.hub_new_file('b4000000-0000-0000-0000-000000000001','x.mp4','video/mp4',600000000)$q$, 'staff upload over 500 MB');
reset role;

-- money flag: office files on non-money records open for field staff; on money records they don't
set role authenticated; select pg_temp.login('b3000000-0000-0000-0000-0000000000a2');
insert into ids select 'om', public.hub_new_file('b4000000-0000-0000-0000-000000000001','inv.pdf','application/pdf',1000);
insert into ids select 'on', public.hub_new_file('b4000000-0000-0000-0000-000000000001','rfi.pdf','application/pdf',1000, false);
reset role;
select pg_temp.check((select money from public.hub_files where id = (select v from ids where k = 'om')), 'office invoice file is not a money file');
select pg_temp.check(not (select money from public.hub_files where id = (select v from ids where k = 'on')), 'office RFI file is a money file');
set role authenticated; select pg_temp.login('b3000000-0000-0000-0000-0000000000a3');
insert into ids select 'fm', public.hub_new_file('b4000000-0000-0000-0000-000000000001','x.jpg','image/jpeg',1000, true);
reset role;
select pg_temp.check(not (select money from public.hub_files where id = (select v from ids where k = 'fm')), 'field staff create a money file');
set role authenticated; select pg_temp.login('b3000000-0000-0000-0000-0000000000a3');
select pg_temp.check(exists (select 1 from public.hub_files where id = (select v from ids where k = 'on')), 'field staff cannot see the office RFI file');
select pg_temp.check(not exists (select 1 from public.hub_files where id = (select v from ids where k = 'om')), 'field staff see the office invoice file');
reset role;

\o
select case when count(*) = 0 then 'ALL SITE UPLOAD TESTS PASSED' else 'FAILED: ' || string_agg(why, '; ') end from pg_temp.failures;
do $$ begin if exists (select 1 from pg_temp.failures) then raise exception 'site upload tests failed'; end if; end $$;
