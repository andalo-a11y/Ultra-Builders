-- 0050 tests: the Draw package builder. A draw's built PDFs (`packages`) and loose supporting files (`pkgLoose`) are
-- attached only by owner/admin/office, only to a draft, only with stored files of this company that no other project
-- uses; the supporting-invoices PDF (it carries LABOR SUPPORT, each crew member's dated hours) is office-only: a field
-- worker WITH the money switch can't read its file row, its stored object or get a link to it; clients, subs, Portals
-- and other companies never see a draw's files.
-- Runs after draw_names.sql (company H is live: owner …01, office …02, field …03; X d1… is another company).
-- Own fixtures (project p50 / p51, ids 50…), removed at the end.
\set ON_ERROR_STOP 1
set client_min_messages = warning;
create temp table failures (why text);
grant insert on failures to anon, authenticated;
create function pg_temp.login(u uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, false);
$$;
create function pg_temp.allowed(sql text, why text) returns void language plpgsql as $$
begin
  execute sql;
exception when others then
  insert into pg_temp.failures values (why || ' — ' || sqlerrm);
end $$;
create function pg_temp.refused(sql text, why text) returns void language plpgsql as $$
begin
  execute sql;
  insert into pg_temp.failures values (why || ' — was allowed');
exception when others then null;
end $$;
create function pg_temp.check(ok boolean, why text) returns void language plpgsql as $$
begin if not coalesce(ok, false) then insert into pg_temp.failures values (why); end if; end $$;
-- the draw as stored (read as the database)
create function pg_temp.draw(p text) returns jsonb language sql security definer as $$
  select data from public.hub_docs where company_id = 'c1000000-0000-0000-0000-000000000000' and path = p
$$;
grant execute on all functions in schema pg_temp to anon, authenticated;
\o /dev/null
\set H 'c1000000-0000-0000-0000-000000000000'
\set X 'd1000000-0000-0000-0000-000000000000'
\set OWNER 'c0000000-0000-0000-0000-000000000001'
\set OFFICE 'c0000000-0000-0000-0000-000000000002'
\set FIELD 'c0000000-0000-0000-0000-000000000003'
\set XOWNER 'd0000000-0000-0000-0000-000000000001'
\set CLIENT '50000000-0000-0000-0000-0000000000c1'
\set SUB '50000000-0000-0000-0000-0000000000c2'
\set PROJ 'c2000000-0000-0000-0000-000000000050'
-- file ids: P the supporting-invoices PDF (office-only), S the draw sheet PDF (money), L a loose receipt (money),
-- O another project's bill PDF, XF another company's file, U an unstored office-only upload
\set P '50a0000000000000000000000000000a'
\set S '50b0000000000000000000000000000b'
\set L '50c0000000000000000000000000000c'
\set O '50d0000000000000000000000000000d'
\set XF '50e0000000000000000000000000000e'
\set U '50f0000000000000000000000000000f'
\set N '5090000000000000000000000000009f'

-- ---------- fixtures ----------
insert into public.projects (id, company_id, name, hub_ref) values (:'PROJ', :'H', 'Draw package job', 'p50');
insert into auth.users (id, email) values (:'CLIENT', 'client50@h.test'), (:'SUB', 'sub50@h.test') on conflict do nothing;
insert into public.project_guests (project_id, user_id, company_id, role, org_name) values (:'PROJ', :'CLIENT', :'H', 'client', null), (:'PROJ', :'SUB', :'H', 'sub', 'Sub Fifty Electric');
-- the client is shown the project's draws (amount, sent, paid) and its invoices with files, the widest a share goes
insert into public.view_shares (company_id, project_id, page, name, audience, fields, item_mode, pick) values
  (:'H', :'PROJ', 'hub-draws', 'Draws', 'clients', '{amount,sent,paid}', 'all', '{}'),
  (:'H', :'PROJ', 'hub-invoices', 'Bills', 'clients', '{vendor,date,amount,paid,file}', 'all', '{}');
insert into public.hub_files (company_id, id, name, content_type, size_bytes, money, stored, created_by) values
  (:'H', :'S', 'sheet.pdf',   'application/pdf', 1000, true, true, :'OFFICE'),
  (:'H', :'L', 'receipt.pdf', 'application/pdf', 1000, true, true, :'OFFICE'),
  (:'H', :'O', 'other.pdf',   'application/pdf', 1000, true, true, :'OFFICE'),
  (:'X', :'XF', 'x.pdf',      'application/pdf', 1000, true, true, :'XOWNER');
insert into storage.objects (bucket_id, name) values ('hub-files', :'H' || '/' || :'P'), ('hub-files', :'H' || '/' || :'S'), ('hub-files', :'H' || '/' || :'L');
-- another project's bill uses O
select pg_temp.login(:'OFFICE'); set role authenticated;
select pg_temp.allowed(format($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'projects/p51/invoices/b51', 'set', '{"vendor":"Other Job Lumber","amount":"10","attachments":[{"id":"%s","url":"/_blob/%s","kind":"invoice"}]}')$q$, '50d0000000000000000000000000000d', '50d0000000000000000000000000000d'), 'office saves another project''s bill');
-- the draft draw
select pg_temp.allowed($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'projects/p50/draws/dft', 'set', '{"number":7,"status":"draft","prepared":{"by":"app"},"lines":[]}')$q$, 'office creates a draft draw');
select pg_temp.allowed($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'projects/p50/draws/sent6', 'set', '{"number":6,"status":"submitted","requestedDate":"2026-11-01","requestedAmount":"1000"}')$q$, 'office records a sent draw');
reset role;

-- ---------- registering an office-only upload ----------
-- the office registers the supporting-invoices PDF and marks it office-only before it is stored
select pg_temp.login(:'OFFICE'); set role authenticated;
create temp table ids (k text, id text); grant select, insert on ids to authenticated;
insert into ids select 'p', public.hub_new_file(:'H', 'Supporting Invoices.pdf', 'application/pdf', 5000, true);
select pg_temp.allowed(format('select public.hub_file_office_only(%L, %L)', :'H', (select id from ids where k = 'p')), 'office marks its new upload office-only');
reset role;
select pg_temp.check((select office_only and money from public.hub_files where company_id = :'H' and id = (select id from ids where k = 'p')), 'the new upload is office-only and money');
-- use the fixed id P from here on (stored), so storage rows line up
update public.hub_files set id = :'P', stored = true where company_id = :'H' and id = (select id from ids where k = 'p');
-- field with the money switch can't mark files office-only (nor anyone else's)
update public.company_members set money = true where user_id = :'FIELD' and company_id = :'H';
select pg_temp.login(:'FIELD'); set role authenticated;
insert into ids select 'f', public.hub_new_file(:'H', 'mine.pdf', 'application/pdf', 5000, true);
select pg_temp.refused(format('select public.hub_file_office_only(%L, %L)', :'H', (select id from ids where k = 'f')), 'field with the money switch marks a file office-only');
reset role;
select pg_temp.login(:'XOWNER'); set role authenticated;
select pg_temp.refused(format('select public.hub_file_office_only(%L, %L)', :'H', :'S'), 'another company marks our file office-only');
reset role;

-- ---------- attaching the package to the draft ----------
select pg_temp.login(:'OFFICE'); set role authenticated;
select pg_temp.allowed(format($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'projects/p50/draws/dft', 'merge', '{"packages":[{"kind":"sheet","fileId":"%s","pages":2,"bytes":1000,"items":["i1"]},{"kind":"package","fileId":"%s","pages":40,"bytes":5000,"items":["i1"]}],"pkgLoose":[{"id":"%s","name":"receipt.pdf","at":"end"}]}')$q$, :'S', :'P', :'L'), 'office attaches the sheet, the package and a loose file to the draft');
reset role;
select pg_temp.check(jsonb_array_length(pg_temp.draw('projects/p50/draws/dft') -> 'packages') = 2, 'the package is on the draft');
select pg_temp.check(pg_temp.draw('projects/p50/draws/dft') ->> 'status' = 'draft', 'the draft stays a draft');
-- refused attachments
select pg_temp.login(:'OFFICE'); set role authenticated;
select pg_temp.refused(format($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'projects/p50/draws/dft', 'merge', '{"pkgLoose":[{"id":"%s"}]}')$q$, :'O'), 'office attaches another project''s file');
select pg_temp.refused(format($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'projects/p50/draws/dft', 'merge', '{"packages":[{"kind":"sheet","fileId":"%s"}]}')$q$, :'XF'), 'office attaches another company''s file');
select pg_temp.refused(format($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'projects/p50/draws/dft', 'merge', '{"packages":[{"kind":"sheet","fileId":"%s"}]}')$q$, :'N'), 'office attaches a file id that doesn''t exist');
select pg_temp.refused(format($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'projects/p50/draws/dft', 'merge', '{"packages":[{"kind":"package","fileId":"%s"}]}')$q$, :'S'), 'a supporting-invoices package stored as an ordinary money file');
select pg_temp.refused($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'projects/p50/draws/dft', 'merge', '{"packages":[{"kind":"evil","fileId":"50b0000000000000000000000000000b"}]}')$q$, 'unknown package kind');
select pg_temp.refused($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'projects/p50/draws/dft', 'merge', '{"packages":"x"}')$q$, 'packages not a list');
select pg_temp.refused(format($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'projects/p50/draws/sent6', 'merge', '{"packages":[{"kind":"sheet","fileId":"%s"}]}')$q$, :'S'), 'a package put on a sent draw');
select pg_temp.refused(format($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'projects/p50/draws/dft', 'merge', '{"status":"submitted","packages":[{"kind":"sheet","fileId":"%s"}]}')$q$, :'S'), 'a package change that also marks the draw submitted');
reset role;
select pg_temp.check(pg_temp.draw('projects/p50/draws/sent6') -> 'packages' is null, 'the sent draw got a package');
select pg_temp.check(jsonb_array_length(pg_temp.draw('projects/p50/draws/dft') -> 'packages') = 2 and pg_temp.draw('projects/p50/draws/dft') ->> 'status' = 'draft', 'a refused write changed the draft');
-- field WITH the money switch can read the draft (as today) but can't build or change its package
select pg_temp.login(:'FIELD'); set role authenticated;
select pg_temp.check((select count(*) from public.hub_read(:'H', 'projects/p50/draws')) = 2, 'field with the money switch can no longer read the draws');
select pg_temp.refused(format($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'projects/p50/draws/dft', 'merge', '{"packages":[{"kind":"sheet","fileId":"%s"}]}')$q$, :'S'), 'field with the money switch changes the package');
select pg_temp.refused($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'projects/p50/draws/dft', 'merge', '{"packages":[],"pkgLoose":[]}')$q$, 'field with the money switch removes the package');
select pg_temp.refused($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'projects/p50/draws/f2', 'set', '{"number":9,"status":"draft","packages":[{"kind":"sheet","fileId":"50b0000000000000000000000000000b"}]}')$q$, 'field with the money switch creates a draw with a package');
-- ...nor read the office-only file: row, object, link
select pg_temp.check(not exists (select 1 from public.hub_files where id = :'P'), 'field with the money switch reads the office-only file row');
select pg_temp.check(exists (select 1 from public.hub_files where id = :'S'), 'field with the money switch no longer reads the (ordinary money) sheet file row');
select pg_temp.check(not exists (select 1 from storage.objects where name = 'c1000000-0000-0000-0000-000000000000/' || '50a0000000000000000000000000000a'), 'field with the money switch reads the office-only stored object');
select pg_temp.check(exists (select 1 from storage.objects where name = 'c1000000-0000-0000-0000-000000000000/' || '50b0000000000000000000000000000b'), 'field with the money switch no longer reads the sheet object');
select pg_temp.check(jsonb_array_length(public.hub_file_links(:'H', array[:'P'], false)) = 0, 'field with the money switch gets a /_blob link to the office-only file');
select pg_temp.check(not exists (select 1 from public.assistant_file(:'H', :'P')), 'the assistant describes the office-only file to field');
select pg_temp.check(not public.hub_file_forget(:'H', :'P'), 'field with the money switch forgets the office-only file');
reset role;
update public.company_members set money = false where user_id = :'FIELD' and company_id = :'H';
-- field WITHOUT the switch: no draws, no files
select pg_temp.login(:'FIELD'); set role authenticated;
select pg_temp.check((select count(*) from public.hub_read(:'H', 'projects/p50/draws')) = 0, 'field without money reads the draws');
select pg_temp.refused($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'projects/p50/draws/f3', 'set', '{"number":9,"status":"draft"}')$q$, 'field without money creates a draw');
select pg_temp.check(not exists (select 1 from public.hub_files where id in (:'P', :'S', :'L')), 'field without money reads a package file row');
select pg_temp.check(not exists (select 1 from storage.objects where name like 'c1000000-0000-0000-0000-000000000000/50%'), 'field without money reads a package object');
reset role;
-- the owner and the office can
select pg_temp.login(:'OWNER'); set role authenticated;
select pg_temp.check(exists (select 1 from public.hub_files where id = :'P'), 'owner can''t read the office-only file row');
select pg_temp.check(exists (select 1 from storage.objects where name = 'c1000000-0000-0000-0000-000000000000/' || '50a0000000000000000000000000000a'), 'owner can''t read the office-only object');
select pg_temp.check(jsonb_array_length(public.hub_file_links(:'H', array[:'P'], false)) = 1, 'owner gets no link to the office-only file');
reset role;
-- clients, subs (and so their Portals), other companies
select pg_temp.login(:'CLIENT'); set role authenticated;
select pg_temp.check(public.guest_hub_file(:'PROJ', :'P') is null, 'client gets a /_blob answer for the package');
select pg_temp.check(public.guest_hub_file(:'PROJ', :'S') is null, 'client gets a /_blob answer for the draw sheet');
select pg_temp.check(not exists (select 1 from storage.objects where name like 'c1000000-0000-0000-0000-000000000000/50%'), 'client reads a package object');
select pg_temp.check(not exists (select 1 from public.hub_files where id in (:'P', :'S', :'L')), 'client reads a package file row');
select pg_temp.refused($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'projects/p50/draws/dft', 'merge', '{"packages":[]}')$q$, 'client changes the package');
reset role;
select pg_temp.login(:'SUB'); set role authenticated;
select pg_temp.check(public.guest_hub_file(:'PROJ', :'P') is null, 'sub gets a /_blob answer for the package');
select pg_temp.check(not exists (select 1 from storage.objects where name like 'c1000000-0000-0000-0000-000000000000/50%'), 'sub reads a package object');
reset role;
select pg_temp.login(:'XOWNER'); set role authenticated;
select pg_temp.check(not exists (select 1 from public.hub_files where id in (:'P', :'S', :'L')), 'another company reads our package file rows');
select pg_temp.check(not exists (select 1 from storage.objects where name like 'c1000000-0000-0000-0000-000000000000/50%'), 'another company reads our package objects');
select pg_temp.check((select count(*) from public.hub_read(:'H', 'projects/p50/draws')) = 0, 'another company reads our draws');
select pg_temp.refused($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'projects/p50/draws/dft', 'merge', '{"packages":[]}')$q$, 'another company changes our package');
reset role;
-- signed out
reset role; select set_config('request.jwt.claims', '', false); set role anon;
select pg_temp.refused($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'projects/p50/draws/dft', 'merge', '{"packages":[]}')$q$, 'signed out changes the package');
select pg_temp.refused('select 1 from public.hub_files limit 1', 'signed out reads hub files');
reset role;
-- what a share link or a Portal builds from a draw: never its files
select pg_temp.check(not (private.portal_native('hub-draws', pg_temp.draw('projects/p50/draws/dft'), '{amount,sent,paid}')::text ~ '50[a-f0-9]{30}'), 'a Portal draw carries a package file id');
select pg_temp.check(not (private.portal_native('hub-draws', pg_temp.draw('projects/p50/draws/dft'), '{amount,sent,paid}') ?| array['packages', 'pkgLoose']), 'a Portal draw carries the package');
select pg_temp.check(not (private.hub_guest_record('hub-draws', 'dft', pg_temp.draw('projects/p50/draws/dft'), '{amount,sent,paid}')::text ~ '50[a-f0-9]{30}'), 'a share-link draw carries a package file id');

-- ---------- rebuild: the office replaces the package; the old file can then be forgotten ----------
select pg_temp.login(:'OFFICE'); set role authenticated;
select pg_temp.allowed(format($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'projects/p50/draws/dft', 'merge', '{"packages":[{"kind":"sheet","fileId":"%s","pages":2,"bytes":1000,"items":[]}],"pkgLoose":[{"id":"%s"}]}')$q$, :'S', :'L'), 'office replaces the package (rebuild)');
select pg_temp.check(public.hub_file_forget(:'H', :'P'), 'office can''t forget the replaced office-only file');
reset role;
select pg_temp.check(not exists (select 1 from public.hub_files where company_id = :'H' and id = :'P'), 'the replaced office-only file is still recorded');
-- the two-way sync (no person) may carry a package through unchanged or changed
select set_config('request.jwt.claims', '', false);
select pg_temp.allowed(format($q$select private.hub_apply('c1000000-0000-0000-0000-000000000000', 'projects/p50/draws/dft', 'merge', '{"note":"synced"}', null, null, 'Hub sync', 'sync')$q$), 'the sync saves the draft with its package');
select pg_temp.refused(format($q$select private.hub_apply('c1000000-0000-0000-0000-000000000000', 'projects/p50/draws/dft', 'merge', '{"pkgLoose":[{"id":"%s"}]}', null, null, 'Hub sync', 'sync')$q$, '50d0000000000000000000000000000d'), 'the sync attaches another project''s file');

-- ---------- the helpers stay private ----------
select pg_temp.login(:'OFFICE'); set role authenticated;
select pg_temp.refused($q$select private.draw_pkg_files('{}')$q$, 'a signed-in person calls the private helper');
reset role;

-- ---------- clean up ----------
delete from public.hub_changes where company_id = :'H' and (path like 'projects/p50/%' or path like 'projects/p51/%');
delete from public.hub_docs where company_id = :'H' and (path like 'projects/p50/%' or path like 'projects/p51/%');
delete from storage.objects where name like 'c1000000-0000-0000-0000-000000000000/50%';
delete from public.hub_files where (company_id = :'H' and id in (:'P', :'S', :'L', :'O')) or (company_id = :'X' and id = :'XF')
  or (company_id = :'H' and id in (select id from ids));
delete from public.view_shares where project_id = :'PROJ';
delete from public.project_guests where project_id = :'PROJ';
delete from public.projects where id = :'PROJ';

\o
select case when count(*) = 0 then 'ALL DRAW PACKAGE TESTS PASSED' else 'FAILED: ' || string_agg(why, '; ') end from pg_temp.failures;
do $$ begin if exists (select 1 from pg_temp.failures) then raise exception 'draw package tests failed'; end if; end $$;
