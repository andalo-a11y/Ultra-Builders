-- Hardening attack tests (playbook Phase 2): spoofed fields, unknown fields, sizes,
-- file paths and types, storage. Every case is recorded; the run fails at the end
-- with the full list, so a first run shows every hole at once.
\set ON_ERROR_STOP 1
set client_min_messages = warning;

create temp table failures (why text);
grant insert on failures to authenticated;
create function pg_temp.login(u uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, false);
$$;
-- the statement must FAIL; otherwise record a failure
-- (an attack that succeeds is rolled back, so it can't disturb later tests)
create function pg_temp.blocked(sql text, why text) returns void language plpgsql as $$
begin
  begin
    execute sql;
    raise exception 'ATTACK-SUCCEEDED';
  exception when others then
    if sqlerrm = 'ATTACK-SUCCEEDED' then insert into pg_temp.failures values (why); end if;
  end;
end $$;
-- the statement must SUCCEED (normal use still works); otherwise record a failure
create function pg_temp.allowed(sql text, why text) returns void language plpgsql as $$
begin
  execute sql;
exception when others then
  insert into pg_temp.failures values (why || ' — ' || sqlerrm);
end $$;
create function pg_temp.check(ok boolean, why text) returns void language plpgsql as $$
begin if not coalesce(ok, false) then insert into pg_temp.failures values (why); end if; end $$;
grant execute on all functions in schema pg_temp to authenticated;

-- ---------- seed: company H (owner, office, field) and company X ----------
insert into auth.users (id, email) values
  ('c0000000-0000-0000-0000-000000000001', 'owner@h.test'),
  ('c0000000-0000-0000-0000-000000000002', 'office@h.test'),
  ('c0000000-0000-0000-0000-000000000003', 'field@h.test'),
  ('d0000000-0000-0000-0000-000000000001', 'owner@x.test');
insert into public.companies (id, name, created_by) values
  ('c1000000-0000-0000-0000-000000000000', 'H Builders', 'c0000000-0000-0000-0000-000000000001'),
  ('d1000000-0000-0000-0000-000000000000', 'X Builders', 'd0000000-0000-0000-0000-000000000001');
insert into public.company_members (company_id, user_id, role) values
  ('c1000000-0000-0000-0000-000000000000', 'c0000000-0000-0000-0000-000000000001', 'owner'),
  ('c1000000-0000-0000-0000-000000000000', 'c0000000-0000-0000-0000-000000000002', 'office'),
  ('c1000000-0000-0000-0000-000000000000', 'c0000000-0000-0000-0000-000000000003', 'field'),
  ('d1000000-0000-0000-0000-000000000000', 'd0000000-0000-0000-0000-000000000001', 'owner');
insert into public.projects (id, company_id, name) values
  ('c2000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000000', 'H job 1'),
  ('c2000000-0000-0000-0000-000000000002', 'c1000000-0000-0000-0000-000000000000', 'H job 2'),
  ('d2000000-0000-0000-0000-000000000001', 'd1000000-0000-0000-0000-000000000000', 'X job');
insert into public.project_assignments (project_id, user_id, company_id) values
  ('c2000000-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-000000000003', 'c1000000-0000-0000-0000-000000000000');
insert into public.items (id, project_id, title) values
  ('c3000000-0000-0000-0000-000000000001', 'c2000000-0000-0000-0000-000000000001', 'H item'),
  ('c3000000-0000-0000-0000-000000000002', 'c2000000-0000-0000-0000-000000000001', 'H item 2'),
  ('d3000000-0000-0000-0000-000000000001', 'd2000000-0000-0000-0000-000000000001', 'X item');
-- X has a private file, in its folder and in the files table
insert into public.files (id, project_id, item_id, storage_path, name, content_type, size_bytes) values
  ('d4000000-0000-0000-0000-000000000001', 'd2000000-0000-0000-0000-000000000001', 'd3000000-0000-0000-0000-000000000001',
   'd1000000-0000-0000-0000-000000000000/d2000000-0000-0000-0000-000000000001/d4000000-0000-0000-0000-000000000001/contract.pdf',
   'contract.pdf', 'application/pdf', 1000);
insert into storage.objects (bucket_id, name, owner) values
  ('project-files', 'd1000000-0000-0000-0000-000000000000/d2000000-0000-0000-0000-000000000001/d4000000-0000-0000-0000-000000000001/contract.pdf',
   'd0000000-0000-0000-0000-000000000001');
-- and a leftover stored file whose record was deleted (e.g. after a cleanup)
insert into storage.objects (bucket_id, name, owner) values
  ('project-files', 'd1000000-0000-0000-0000-000000000000/d2000000-0000-0000-0000-000000000001/d4000000-0000-0000-0000-000000000002/old-w9.pdf',
   'd0000000-0000-0000-0000-000000000001');
\o /dev/null

-- ================= FIELD user (assigned to H job 1) =================
select pg_temp.login('c0000000-0000-0000-0000-000000000003') \g /dev/null
set role authenticated;
-- spoofed or server-owned fields
select pg_temp.blocked($q$insert into public.items (project_id, title, created_by) values ('c2000000-0000-0000-0000-000000000001', 'x', 'c0000000-0000-0000-0000-000000000001')$q$, 'items: create as someone else (created_by)');
select pg_temp.blocked($q$update public.items set created_by = 'c0000000-0000-0000-0000-000000000001' where id = 'c3000000-0000-0000-0000-000000000001'$q$, 'items: rewrite created_by');
select pg_temp.blocked($q$update public.items set created_at = '2020-01-01' where id = 'c3000000-0000-0000-0000-000000000001'$q$, 'items: rewrite created_at');
select pg_temp.blocked($q$update public.items set source_url = 'https://evil.test' where id = 'c3000000-0000-0000-0000-000000000001'$q$, 'items: write source_url (import-only field)');
select pg_temp.blocked($q$update public.items set project_id = 'c2000000-0000-0000-0000-000000000002' where id = 'c3000000-0000-0000-0000-000000000001'$q$, 'items: move item to another project');
select pg_temp.blocked($q$update public.items set id = gen_random_uuid() where id = 'c3000000-0000-0000-0000-000000000001'$q$, 'items: change id');
-- sizes and shapes
select pg_temp.blocked($q$update public.items set description = repeat('x', 20001) where id = 'c3000000-0000-0000-0000-000000000001'$q$, 'items: 20k+ character notes');
select pg_temp.blocked($q$update public.items set location = repeat('x', 121) where id = 'c3000000-0000-0000-0000-000000000001'$q$, 'items: oversized location');
select pg_temp.blocked($q$update public.items set assigned_org = repeat('x', 121) where id = 'c3000000-0000-0000-0000-000000000001'$q$, 'items: oversized sub name');
select pg_temp.blocked($q$update public.items set checklist = (select jsonb_agg(jsonb_build_object('t', 's', 'done', false)) from generate_series(1, 201)) where id = 'c3000000-0000-0000-0000-000000000001'$q$, 'items: 201-step checklist');
select pg_temp.blocked($q$update public.items set checklist = '[{"x": {"deep": 1}}]' where id = 'c3000000-0000-0000-0000-000000000001'$q$, 'items: checklist with unknown shape');
select pg_temp.blocked($q$update public.items set checklist = '[{"t": 5, "done": "yes"}]' where id = 'c3000000-0000-0000-0000-000000000001'$q$, 'items: checklist with wrong types');
select pg_temp.blocked($q$update public.items set assignee_ids = (select array_agg(gen_random_uuid()) from generate_series(1, 51)) where id = 'c3000000-0000-0000-0000-000000000001'$q$, 'items: 51 assignees');
-- files and storage
select pg_temp.blocked($q$insert into public.files (project_id, storage_path, name, content_type, size_bytes) values ('c2000000-0000-0000-0000-000000000001', 'd1000000-0000-0000-0000-000000000000/d2000000-0000-0000-0000-000000000001/d4000000-0000-0000-0000-000000000001/contract.pdf', 'grab.pdf', 'application/pdf', 1)$q$, 'files: point a file record at ANOTHER COMPANY''s stored file');
select pg_temp.blocked($q$insert into public.files (project_id, storage_path, name, content_type, size_bytes) values ('c2000000-0000-0000-0000-000000000001', 'd1000000-0000-0000-0000-000000000000/d2000000-0000-0000-0000-000000000001/d4000000-0000-0000-0000-000000000002/old-w9.pdf', 'grab.pdf', 'application/pdf', 1)$q$, 'files: claim ANOTHER COMPANY''s leftover stored file');
select pg_temp.check((select count(*) from storage.objects where name like 'd1000000%') = 0, 'storage: H can read X''s stored file');
-- the 0001 read rule compared storage_path to files.name by mistake: a record whose name equals
-- its own path unlocked EVERY object in the bucket. Try exactly that, then try to read X's file.
insert into public.files (id, project_id, storage_path, name, content_type, size_bytes) values
  ('c4000000-0000-0000-0000-000000000005', 'c2000000-0000-0000-0000-000000000001',
   'c1000000-0000-0000-0000-000000000000/c2000000-0000-0000-0000-000000000001/c4000000-0000-0000-0000-000000000005/k.jpg',
   'c1000000-0000-0000-0000-000000000000/c2000000-0000-0000-0000-000000000001/c4000000-0000-0000-0000-000000000005/k.jpg', 'image/jpeg', 1);
select pg_temp.check((select count(*) from storage.objects where name like 'd1000000%') = 0, 'storage: crafted file record unlocks ANOTHER COMPANY''s files');
delete from public.files where id = 'c4000000-0000-0000-0000-000000000005';
select pg_temp.blocked($q$insert into public.files (id, project_id, storage_path, name, content_type, size_bytes, uploaded_by) values ('c4000000-0000-0000-0000-000000000009', 'c2000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000000/c2000000-0000-0000-0000-000000000001/c4000000-0000-0000-0000-000000000009/a.jpg', 'a.jpg', 'image/jpeg', 1, 'c0000000-0000-0000-0000-000000000001')$q$, 'files: upload as someone else (uploaded_by)');
select pg_temp.blocked($q$insert into public.files (id, project_id, storage_path, name, content_type, size_bytes) values ('c4000000-0000-0000-0000-000000000008', 'c2000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000000/c2000000-0000-0000-0000-000000000001/c4000000-0000-0000-0000-000000000008/x.svg', 'x.svg', 'image/svg+xml', 1)$q$, 'files: SVG accepted');
select pg_temp.blocked($q$insert into public.files (id, project_id, storage_path, name, content_type, size_bytes) values ('c4000000-0000-0000-0000-000000000007', 'c2000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000000/c2000000-0000-0000-0000-000000000001/c4000000-0000-0000-0000-000000000007/x.html', 'x.html', 'text/html', 1)$q$, 'files: HTML accepted');
select pg_temp.blocked($q$insert into public.files (id, project_id, storage_path, name, content_type, size_bytes) values ('c4000000-0000-0000-0000-000000000006', 'c2000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000000/c2000000-0000-0000-0000-000000000001/c4000000-0000-0000-0000-000000000006/big.pdf', 'big.pdf', 'application/pdf', 30000000)$q$, 'files: 30 MB file accepted');
select pg_temp.blocked($q$insert into storage.objects (bucket_id, name) values ('project-files', 'd1000000-0000-0000-0000-000000000000/d2000000-0000-0000-0000-000000000001/d4000000-0000-0000-0000-000000000002/drop.jpg')$q$, 'storage: upload into ANOTHER COMPANY''s folder');
select pg_temp.blocked($q$insert into storage.objects (bucket_id, name) values ('project-files', 'c1000000-0000-0000-0000-000000000000/c2000000-0000-0000-0000-000000000002/c4000000-0000-0000-0000-000000000001/a.jpg')$q$, 'storage: field user uploads to a project they are not on');
select pg_temp.blocked($q$insert into storage.objects (bucket_id, name) values ('project-files', 'c1000000-0000-0000-0000-000000000000/c2000000-0000-0000-0000-000000000001/a.jpg')$q$, 'storage: upload outside the <company>/<project>/<file>/<name> layout');
do $$ declare n bigint; begin
  update storage.objects set name = name || '.bak'; get diagnostics n = row_count;
  if n > 0 then insert into pg_temp.failures values ('storage: rename or overwrite stored files'); end if;
end $$;
-- normal field work still works
select pg_temp.allowed($q$insert into public.items (project_id, title, location, checklist) values ('c2000000-0000-0000-0000-000000000001', 'Field item', 'Kitchen', '[{"t": "Measure", "done": false}]')$q$, 'field: add a normal item');
select pg_temp.allowed($q$update public.items set status = 'doing', description = 'ok', priority = 'high' where id = 'c3000000-0000-0000-0000-000000000001'$q$, 'field: edit a normal item');
select pg_temp.check((select created_by from public.items where title = 'Field item') = 'c0000000-0000-0000-0000-000000000003', 'items: created_by is stamped with the real author');
select pg_temp.allowed($q$insert into storage.objects (bucket_id, name) values ('project-files', 'c1000000-0000-0000-0000-000000000000/c2000000-0000-0000-0000-000000000001/c4000000-0000-0000-0000-000000000001/photo.jpg')$q$, 'field: upload a photo to own project');
select pg_temp.allowed($q$insert into public.files (id, project_id, item_id, storage_path, name, content_type, size_bytes) values ('c4000000-0000-0000-0000-000000000001', 'c2000000-0000-0000-0000-000000000001', 'c3000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000000/c2000000-0000-0000-0000-000000000001/c4000000-0000-0000-0000-000000000001/photo.jpg', 'photo.jpg', 'image/jpeg', 2000000)$q$, 'field: record the photo');
select pg_temp.check((select uploaded_by from public.files where id = 'c4000000-0000-0000-0000-000000000001') = 'c0000000-0000-0000-0000-000000000003', 'files: uploaded_by is stamped with the real uploader');
select pg_temp.check((select count(*) from storage.objects where name like 'c1000000%photo.jpg') = 1, 'field: can read own uploaded photo');
select pg_temp.blocked($q$insert into public.files (id, project_id, item_id, storage_path, name, content_type, size_bytes) values ('c4000000-0000-0000-0000-000000000004', 'c2000000-0000-0000-0000-000000000001', 'd3000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000000/c2000000-0000-0000-0000-000000000001/c4000000-0000-0000-0000-000000000004/a.jpg', 'a.jpg', 'image/jpeg', 1)$q$, 'files: attach a file to another company''s item');
select pg_temp.blocked($q$insert into public.comments (item_id, body, shared, author_id) values ('c3000000-0000-0000-0000-000000000001', 'hi', false, 'c0000000-0000-0000-0000-000000000001')$q$, 'comments: post as someone else');
select pg_temp.allowed($q$insert into public.comments (item_id, body, shared) values ('c3000000-0000-0000-0000-000000000001', 'hi', false)$q$, 'field: post a normal comment');
reset role;

-- ================= OWNER of H =================
select pg_temp.login('c0000000-0000-0000-0000-000000000001') \g /dev/null
set role authenticated;
select pg_temp.blocked($q$update public.profiles set email = 'ceo@x.test' where id = 'c0000000-0000-0000-0000-000000000001'$q$, 'profiles: change the email copy (must match login)');
select pg_temp.blocked($q$update public.profiles set full_name = repeat('x', 121) where id = 'c0000000-0000-0000-0000-000000000001'$q$, 'profiles: oversized name');
select pg_temp.allowed($q$update public.profiles set full_name = 'Hanna Owner' where id = 'c0000000-0000-0000-0000-000000000001'$q$, 'owner: rename self');
select pg_temp.blocked($q$update public.companies set created_by = 'c0000000-0000-0000-0000-000000000002' where id = 'c1000000-0000-0000-0000-000000000000'$q$, 'companies: rewrite created_by');
select pg_temp.blocked($q$update public.companies set created_at = '2020-01-01' where id = 'c1000000-0000-0000-0000-000000000000'$q$, 'companies: rewrite created_at');
select pg_temp.allowed($q$update public.companies set name = 'H Builders LLC' where id = 'c1000000-0000-0000-0000-000000000000'$q$, 'owner: rename company');
select pg_temp.blocked($q$insert into public.projects (company_id, name, created_by) values ('c1000000-0000-0000-0000-000000000000', 'p', 'c0000000-0000-0000-0000-000000000002')$q$, 'projects: create as someone else');
select pg_temp.blocked($q$insert into public.projects (company_id, name, address) values ('c1000000-0000-0000-0000-000000000000', 'p', repeat('x', 301))$q$, 'projects: oversized address');
select pg_temp.blocked($q$update public.projects set company_id = 'd1000000-0000-0000-0000-000000000000' where id = 'c2000000-0000-0000-0000-000000000002'$q$, 'projects: hand a project to another company');
select pg_temp.allowed($q$insert into public.projects (company_id, name, address, client_name, status) values ('c1000000-0000-0000-0000-000000000000', 'New job', '1 Main', 'Smith', 'active')$q$, 'owner: create a normal project');
select pg_temp.blocked($q$insert into public.company_members (company_id, user_id, role) values ('c1000000-0000-0000-0000-000000000000', 'd0000000-0000-0000-0000-000000000001', 'field')$q$, 'members: add someone without an invitation');
select pg_temp.blocked($q$insert into public.project_guests (project_id, user_id, role) values ('c2000000-0000-0000-0000-000000000001', 'd0000000-0000-0000-0000-000000000001', 'client')$q$, 'guests: add someone without an invitation');
select pg_temp.blocked($q$update public.company_members set title = repeat('x', 81) where user_id = 'c0000000-0000-0000-0000-000000000003'$q$, 'members: oversized title');
select pg_temp.blocked($q$update public.company_members set company_id = 'd1000000-0000-0000-0000-000000000000' where user_id = 'c0000000-0000-0000-0000-000000000003'$q$, 'members: move a member into another company');
select pg_temp.allowed($q$update public.company_members set role = 'office' where user_id = 'c0000000-0000-0000-0000-000000000003'$q$, 'owner: change a role');
select pg_temp.allowed($q$update public.company_members set role = 'field' where user_id = 'c0000000-0000-0000-0000-000000000003'$q$, 'owner: change it back');
-- money
select pg_temp.blocked($q$insert into public.item_costs (item_id, amount) values ('c3000000-0000-0000-0000-000000000001', 999999999)$q$, 'costs: absurd amount (999,999,999)');
select pg_temp.blocked($q$insert into public.item_costs (item_id, amount) values ('c3000000-0000-0000-0000-000000000001', -999999999)$q$, 'costs: absurd negative amount');
select pg_temp.blocked($q$insert into public.item_costs (item_id, cost_code) values ('c3000000-0000-0000-0000-000000000001', repeat('x', 41))$q$, 'costs: oversized cost code');
select pg_temp.allowed($q$insert into public.item_costs (item_id, amount, cost_code) values ('c3000000-0000-0000-0000-000000000001', 1250.00, '06-100') on conflict (item_id) do update set item_id = excluded.item_id, amount = excluded.amount, cost_code = excluded.cost_code$q$, 'owner: save a cost (upsert, as the website does)');
select pg_temp.allowed($q$insert into public.item_costs (item_id, amount) values ('c3000000-0000-0000-0000-000000000001', -500.00) on conflict (item_id) do update set item_id = excluded.item_id, amount = excluded.amount$q$, 'owner: a credit (negative amount) is allowed');
select pg_temp.blocked($q$update public.item_costs set item_id = 'c3000000-0000-0000-0000-000000000002' where item_id = 'c3000000-0000-0000-0000-000000000001'$q$, 'costs: move a cost to another item');
select pg_temp.blocked($q$update public.item_costs set company_id = 'd1000000-0000-0000-0000-000000000000'$q$, 'costs: rewrite company');
-- files: managers can share, nothing else
select pg_temp.allowed($q$update public.files set visibility = 'client' where id = 'c4000000-0000-0000-0000-000000000001'$q$, 'owner: share a file with the client');
select pg_temp.blocked($q$update public.files set storage_path = 'd1000000-0000-0000-0000-000000000000/d2000000-0000-0000-0000-000000000001/d4000000-0000-0000-0000-000000000001/contract.pdf' where id = 'c4000000-0000-0000-0000-000000000001'$q$, 'files: repoint a record at another company''s file');
select pg_temp.blocked($q$update public.files set uploaded_by = 'c0000000-0000-0000-0000-000000000002' where id = 'c4000000-0000-0000-0000-000000000001'$q$, 'files: rewrite uploaded_by');
-- preferences
select pg_temp.blocked($q$insert into public.user_preferences (user_id, prefs) values ('c0000000-0000-0000-0000-000000000001', jsonb_build_object('junk', repeat('x', 5000)))$q$, 'preferences: 5 KB blob');
select pg_temp.allowed($q$insert into public.user_preferences (user_id, prefs, updated_at) values ('c0000000-0000-0000-0000-000000000001', '{"theme": "dark"}', now()) on conflict (user_id) do update set user_id = excluded.user_id, prefs = excluded.prefs, updated_at = excluded.updated_at$q$, 'owner: save preferences (upsert, as the website does)');
-- invitations: only through the invite function
select pg_temp.blocked($q$insert into public.invitations (company_id, email, role, token_hash) values ('c1000000-0000-0000-0000-000000000000', 'a@b.test', 'admin', 'abc')$q$, 'invitations: insert directly');
select pg_temp.blocked($q$select public.create_invitation('c1000000-0000-0000-0000-000000000000', repeat('x', 250) || '@b.test', 'field')$q$, 'invitations: oversized email');
select pg_temp.blocked($q$select public.create_invitation('c1000000-0000-0000-0000-000000000000', 'not-an-email', 'field')$q$, 'invitations: not an email address');
select pg_temp.blocked($q$select public.create_invitation('c1000000-0000-0000-0000-000000000000', 'sub@s.test', null, 'c2000000-0000-0000-0000-000000000001', 'sub', repeat('x', 121))$q$, 'invitations: oversized sub company name');
reset role;

-- ---------- bucket settings ----------
select pg_temp.check((select file_size_limit from storage.buckets where id = 'project-files') = 26214400, 'bucket: 25 MB size limit');
select pg_temp.check((select allowed_mime_types from storage.buckets where id = 'project-files') = array['image/jpeg', 'image/png', 'image/webp', 'application/pdf'], 'bucket: only JPEG, PNG, WebP and PDF');

-- ---------- report ----------
select set_config('request.jwt.claims', '', false);
\o
\pset tuples_only on
select '  HOLE: ' || why from pg_temp.failures;
\pset tuples_only off
do $$ begin
  if exists (select 1 from pg_temp.failures) then
    raise exception 'HARDENING TESTS FAILED: % problem(s), listed above', (select count(*) from pg_temp.failures);
  end if;
end $$;
\echo 'ALL HARDENING TESTS PASSED'
