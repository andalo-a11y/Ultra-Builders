-- 0045 attack tests: a money file (bill / draw / estimate PDF, payment proof…) must not become readable to field staff
-- without the money switch, or to a client or sub, because someone put its id into a field-visible record (punch item,
-- RFI…). Reported by the automated AI testers 2026-12-10. Before 0045 private.hub_apply made ANY money file whose id a
-- non-money record contained an ordinary file, whoever wrote it. Still allowed (checked here too): the office (or the
-- two-way sync) attaching its own upload to a punch item makes it visible to field staff (hub_edit.sql, 0004).
-- Runs last (company H is live: owner …01, office …02, field …03 without the switch; X is another company).
-- Own fixtures (project p45, ids 45…), removed at the end.
\set ON_ERROR_STOP 1
set client_min_messages = warning;
create temp table failures (why text);
grant insert on failures to anon, authenticated;
create function pg_temp.login(u uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, false);
$$;
create function pg_temp.key(tok text) returns void language sql as $$
  select set_config('request.headers', json_build_object('x-hub-sync-token', tok)::text, false);
$$;
create function pg_temp.allowed(sql text, why text) returns void language plpgsql as $$
begin
  execute sql;
exception when others then
  insert into pg_temp.failures values (why || ' — ' || sqlerrm);
end $$;
create function pg_temp.check(ok boolean, why text) returns void language plpgsql as $$
begin if not coalesce(ok, false) then insert into pg_temp.failures values (why); end if; end $$;
-- is this H file still a money file? (read as the database, not as the caller)
create function pg_temp.money(fid text) returns boolean language sql security definer as $$
  select money from public.hub_files where company_id = 'c1000000-0000-0000-0000-000000000000' and id = fid
$$;
grant execute on all functions in schema pg_temp to anon, authenticated;
create temp table keys (tok text);
grant select, insert on keys to anon, authenticated;
\o /dev/null
\set H 'c1000000-0000-0000-0000-000000000000'
\set OWNER 'c0000000-0000-0000-0000-000000000001'
\set OFFICE 'c0000000-0000-0000-0000-000000000002'
\set FIELD 'c0000000-0000-0000-0000-000000000003'
\set CLIENT '45000000-0000-0000-0000-0000000000c1'
\set PROJ 'c2000000-0000-0000-0000-000000000045'
-- file ids: B a bill PDF (on an invoice), K a contract PDF (money, on no money record yet), R a receipt photo
-- (money, on no record), Q a draw PDF (money, on no record; for the client's attempt), O an office photo, S a photo registered by the sync, M a photo for the money-switch control
\set B '45b0000000000000000000000000000b'
\set K '45c0000000000000000000000000000c'
\set R '45d0000000000000000000000000000d'
\set O '45e0000000000000000000000000000e'
\set S '45f0000000000000000000000000000f'
\set M '45a0000000000000000000000000000a'
\set Q '4590000000000000000000000000009f'

-- ---------- fixtures ----------
insert into public.projects (id, company_id, name, hub_ref) values (:'PROJ', :'H', 'File link job', 'p45');
insert into auth.users (id, email) values (:'CLIENT', 'client45@h.test') on conflict do nothing;
insert into public.project_guests (project_id, user_id, company_id, role) values (:'PROJ', :'CLIENT', :'H', 'client');
-- the client sees hand-picked punch items with their photos, and may ask RFIs
insert into public.view_shares (company_id, project_id, page, name, audience, fields, item_mode, pick) values
  (:'H', :'PROJ', 'hub-punch', 'Punch', 'clients', '{photos}', 'pick', '{atk1,atk2,atk3}'),
  (:'H', :'PROJ', 'hub-rfis', 'RFIs', 'clients', '{}', 'all', '{}');
insert into public.hub_files (company_id, id, name, content_type, size_bytes, money, stored, created_by) values
  (:'H', :'B', 'bill.pdf',     'application/pdf', 1000, true, true, :'OFFICE'),
  (:'H', :'K', 'contract.pdf', 'application/pdf', 1000, true, true, :'OFFICE'),
  (:'H', :'R', 'receipt.jpg',  'image/jpeg',      1000, true, true, :'OFFICE'),
  (:'H', :'Q', 'draw.pdf',     'application/pdf', 1000, true, true, :'OFFICE'),
  (:'H', :'O', 'site.jpg',     'image/jpeg',      1000, true, true, :'OFFICE'),
  (:'H', :'S', 'synced.jpg',   'image/jpeg',      1000, true, true, null),
  (:'H', :'M', 'money-sw.jpg', 'image/jpeg',      1000, true, true, :'OFFICE');
-- the office puts the bill PDF on a bill (a money record)
select pg_temp.login(:'OFFICE'); set role authenticated;
select pg_temp.allowed(format($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'projects/p45/invoices/inv45', 'set', '{"vendor":"Lumber Co","amount":"4200","attachments":[{"id":"%s","url":"/_blob/%s","name":"bill.pdf"}]}')$q$, '45b0000000000000000000000000000b', '45b0000000000000000000000000000b'), 'office saves a bill with its PDF');
reset role;
select pg_temp.check(pg_temp.money(:'B'), 'bill PDF is not a money file after the office put it on a bill');

-- ---------- 1. field worker (no money switch) puts the bill PDF's id on a punch item ----------
select pg_temp.login(:'FIELD'); set role authenticated;
select pg_temp.allowed(format($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'projects/p45/punch/atk1', 'set', '{"title":"Touch up","attachments":[{"id":"%s","url":"/_blob/%s","name":"x.pdf","contentType":"application/pdf"}]}')$q$, '45b0000000000000000000000000000b', '45b0000000000000000000000000000b'), 'field saves a punch item');
reset role;
select pg_temp.check(pg_temp.money(:'B'), '1: a field worker without the money switch unlocked a bill PDF by putting its id on a punch item');
select pg_temp.login(:'FIELD'); set role authenticated;
select pg_temp.check(not exists (select 1 from public.hub_files where id = :'B'), '1: field staff can read the bill PDF''s file record');
select pg_temp.check(jsonb_array_length(public.hub_file_links(:'H', array[:'B'], false)) = 0, '1: field staff get a link to the bill PDF');
reset role;
select pg_temp.login(:'CLIENT'); set role authenticated;
select pg_temp.check(not private.hub_guest_file_ok(:'H', :'B'), '1: the client the punch item is shared with can open the bill PDF');
reset role;

-- ---------- 2. same with a money file that is on no money record (versioned save), and a later office edit ----------
select pg_temp.login(:'FIELD'); set role authenticated;
select pg_temp.allowed(format($q$select public.hub_write_checked('c1000000-0000-0000-0000-000000000000', 'projects/p45/punch/atk2', 'set', '{"title":"Gap","attachments":[{"id":"%s"}],"note":"see %s"}', -1)$q$, '45c0000000000000000000000000000c', '45d0000000000000000000000000000d'), 'field saves a punch item (versioned)');
reset role;
select pg_temp.check(pg_temp.money(:'K'), '2: field worker unlocked a contract PDF through a punch item attachment');
select pg_temp.check(pg_temp.money(:'R'), '2: field worker unlocked a receipt by writing its id in a punch item note');
-- the office later edits that punch item for another reason: the planted ids must not unlock now
select pg_temp.login(:'OFFICE'); set role authenticated;
select pg_temp.allowed($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'projects/p45/punch/atk2', 'merge', '{"status":"done"}')$q$, 'office closes the punch item');
reset role;
select pg_temp.check(pg_temp.money(:'K') and pg_temp.money(:'R'), '2: an office edit of the planted punch item unlocked the planted money files');
select pg_temp.login(:'CLIENT'); set role authenticated;
select pg_temp.check(not private.hub_guest_file_ok(:'H', :'K'), '2: the client can open the planted contract PDF');
reset role;

-- ---------- 3. the office itself shows the bill PDF on a punch item: still money (it is on a bill) ----------
select pg_temp.login(:'OFFICE'); set role authenticated;
select pg_temp.allowed(format($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'projects/p45/punch/atk3', 'set', '{"title":"Delivery","attachments":[{"id":"%s"}]}')$q$, '45b0000000000000000000000000000b'), 'office saves a punch item');
reset role;
select pg_temp.check(pg_temp.money(:'B'), '3: a file on a bill became visible to field staff because a punch item also shows it');
select pg_temp.login(:'CLIENT'); set role authenticated;
select pg_temp.check(not private.hub_guest_file_ok(:'H', :'B'), '3: the client can open a bill PDF shown on a shared punch item');
reset role;

-- ---------- 4. a client puts a money file id in an RFI question ----------
select pg_temp.login(:'CLIENT'); set role authenticated;
select pg_temp.allowed(format($q$select public.guest_rfi_submit('c2000000-0000-0000-0000-000000000045', 'Which?', 'About file /_blob/%s', null)$q$, '4590000000000000000000000000009f'), 'client asks an RFI');
reset role;
select pg_temp.check(pg_temp.money(:'Q'), '4: a client unlocked a money file by writing its id in an RFI question');

-- ---------- 5. still allowed: the office, the sync and a field worker WITH the switch attach their files ----------
select pg_temp.login(:'OFFICE'); set role authenticated;
select pg_temp.allowed(format($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'projects/p45/punch/ok1', 'set', '{"title":"Crack","attachments":[{"id":"%s"}]}')$q$, '45e0000000000000000000000000000e'), 'office attaches a photo');
reset role;
select pg_temp.login(:'OWNER'); set role authenticated;
insert into pg_temp.keys select public.hub_new_sync_key(:'H');
reset role;
select pg_temp.check(not pg_temp.money(:'O'), '5: an office photo on a punch item stays hidden from field staff');
select pg_temp.key((select tok from pg_temp.keys));
set role anon;
select pg_temp.allowed(format($q$select public.hub_sync_write('projects/p45/punch/ok2', 'set', '{"title":"Synced","attachments":[{"id":"%s"}]}', -1)$q$, '45f0000000000000000000000000000f'), 'the sync writes a punch item');
reset role;
select set_config('request.headers', '', false);
select pg_temp.check(not pg_temp.money(:'S'), '5: a photo the sync puts on a punch item stays hidden from field staff');
update public.company_members set money = true where user_id = :'FIELD' and company_id = :'H';
select pg_temp.login(:'FIELD'); set role authenticated;
select pg_temp.allowed(format($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'projects/p45/punch/ok3', 'set', '{"title":"Receipt","attachments":[{"id":"%s"}]}')$q$, '45a0000000000000000000000000000a'), 'field with the switch attaches a photo');
reset role;
update public.company_members set money = false where user_id = :'FIELD' and company_id = :'H';
select pg_temp.check(not pg_temp.money(:'M'), '5: a field worker with the money switch can''t share a file on a punch item');

-- ---------- clean up ----------
delete from public.hub_changes where company_id = :'H' and path like 'projects/p45/%';
delete from public.hub_docs where company_id = :'H' and path like 'projects/p45/%';
delete from public.hub_files where company_id = :'H' and id in (:'B', :'K', :'R', :'Q', :'O', :'S', :'M');
delete from public.projects where id = :'PROJ';
delete from auth.users where id = :'CLIENT';

\o
select case when count(*) = 0 then 'ALL FILE LINK HARDENING TESTS PASSED' else 'FAILED: ' || string_agg(why, '; ') end from pg_temp.failures;
do $$ begin if exists (select 1 from pg_temp.failures) then raise exception 'file link hardening tests failed'; end if; end $$;
