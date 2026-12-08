-- Project Hub editing attack tests (0004): read-only until live; who may change what;
-- history; live-update feed respects money and field rules; the sync's version check;
-- the full copy can't run once live; uploads.
-- Runs after hub.sql (company H has records p1…; X is another company).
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
create function pg_temp.blocked(sql text, why text) returns void language plpgsql as $$
begin
  begin
    execute sql;
    raise exception 'ATTACK-SUCCEEDED';
  exception when others then
    if sqlerrm = 'ATTACK-SUCCEEDED' then insert into pg_temp.failures values (why); end if;
  end;
end $$;
create function pg_temp.allowed(sql text, why text) returns void language plpgsql as $$
begin
  execute sql;
exception when others then
  insert into pg_temp.failures values (why || ' — ' || sqlerrm);
end $$;
create function pg_temp.check(ok boolean, why text) returns void language plpgsql as $$
begin if not coalesce(ok, false) then insert into pg_temp.failures values (why); end if; end $$;
grant execute on all functions in schema pg_temp to anon, authenticated;
create temp table keys (company text, tok text);
grant select, insert on keys to anon, authenticated;
create temp table v (k text primary key, n bigint);
grant select, insert, update on v to anon, authenticated;
\o /dev/null

\set H '''c1000000-0000-0000-0000-000000000000'''
\set OWNER 'c0000000-0000-0000-0000-000000000001'
\set OFFICE 'c0000000-0000-0000-0000-000000000002'
\set FIELD 'c0000000-0000-0000-0000-000000000003'
\set XOWNER 'd0000000-0000-0000-0000-000000000001'

update public.profiles set full_name = 'Fiona Field' where id = :'FIELD';

select pg_temp.login(:'OWNER');
set role authenticated;
insert into pg_temp.keys select 'H', public.hub_new_sync_key(:H);
reset role;
select pg_temp.login(:'XOWNER');
set role authenticated;
insert into pg_temp.keys select 'X', public.hub_new_sync_key('d1000000-0000-0000-0000-000000000000');
reset role;

-- ---------- before switching to live: still a read-only copy ----------
select pg_temp.login(:'OWNER');
set role authenticated;
select pg_temp.blocked($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'projects/p1/punch/n1', 'set', '{"title":"x"}')$q$, 'owner writes before live');
select pg_temp.check(not public.hub_is_live(:H), 'hub reports live before switching');
reset role;
select set_config('request.jwt.claims', '', false);
set role anon;
select pg_temp.key((select tok from pg_temp.keys where company = 'H'));
select pg_temp.blocked($q$select public.hub_sync_write('projects/p1/punch/n1', 'set', '{"title":"x"}', -1)$q$, 'sync writes before live');
select pg_temp.key(repeat('0', 64));
select pg_temp.blocked($q$select public.hub_sync_go_live()$q$, 'wrong key switches to live');
select pg_temp.key((select tok from pg_temp.keys where company = 'H'));
select pg_temp.allowed($q$select public.hub_sync_go_live()$q$, 'sync key switches to live');
-- once live, a full copy can never run again
select pg_temp.blocked($q$select public.hub_sync_docs('[{"path":"projects/p9","data":{"name":"x"}}]')$q$, 'full copy runs after live');
select pg_temp.blocked($q$select public.hub_sync_finish(array['projects/p1'])$q$, 'full-copy cleanup runs after live');
reset role;

-- ---------- website writes ----------
select pg_temp.login(:'OWNER');
set role authenticated;
select pg_temp.check(public.hub_is_live(:H), 'hub not live after switching');
insert into pg_temp.v select 'head0', public.hub_head(:H);
select pg_temp.allowed($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'projects/p1/invoices/i2', 'set', '{"vendor":"Beta","amount":"50"}')$q$, 'owner adds an invoice');
select pg_temp.allowed($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'projects/p2', 'set', '{"name":"2 Oak St","loanNumber":"LN-9"}')$q$, 'owner adds a project');
reset role;

select pg_temp.login(:'OFFICE');
set role authenticated;
select pg_temp.allowed($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'projects/p1/draws/d1', 'merge', '{"status":"sent"}')$q$, 'office changes a draw');
reset role;

select pg_temp.login(:'FIELD');
set role authenticated;
select pg_temp.allowed($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'projects/p1/punch/n1', 'set', '{"title":"Patch drywall","status":"todo"}')$q$, 'field adds a punch item');
select pg_temp.allowed($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'projects/p1/punch/n1', 'merge', '{"status":"doing"}')$q$, 'field updates a punch item');
select pg_temp.allowed($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'projects/p1/events/e9', 'set', '{"title":"Framing inspection","date":"2026-12-10","type":"inspection"}')$q$, 'field adds a calendar event');
select pg_temp.allowed($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'projects/p1/photos/ph9', 'set', '{"date":"2026-12-03"}')$q$, 'field adds a photo record');
select pg_temp.blocked($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'projects/p1/invoices/i1', 'merge', '{"amount":"1"}')$q$, 'field changes an invoice');
select pg_temp.blocked($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'projects/p1/invoices/i9', 'set', '{"amount":"1"}')$q$, 'field adds an invoice');
select pg_temp.blocked($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'projects/p1/draws/d1', 'delete')$q$, 'field deletes a draw');
select pg_temp.blocked($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'projects/p1', 'merge', '{"name":"hacked"}')$q$, 'field changes a project record');
select pg_temp.blocked($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'projects/p3', 'set', '{"name":"new"}')$q$, 'field creates a project');
select pg_temp.blocked($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'review/q1', 'merge', '{"status":"yes"}')$q$, 'field answers a needs-your-call item');
select pg_temp.blocked($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'ops/state', 'set', '{"x":1}')$q$, 'field writes ops');
select pg_temp.blocked($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'projects/p1/punch/../../ops/state', 'set', '{"x":1}')$q$, 'field writes with .. in the path');
select pg_temp.blocked($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'projects/p1/punch', 'set', '{"x":1}')$q$, 'write to a collection path');
select pg_temp.blocked($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'projects/p1/punch/n2', 'set', '[1,2]')$q$, 'write a non-object');
select pg_temp.blocked($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'projects/p1/punch/n1', 'drop', '{}')$q$, 'unknown change type');
-- field reads: the feed shows their changes and others' non-money changes, never money; project records cut down
select pg_temp.check(not exists (select 1 from public.hub_changes_since(:H, (select n from pg_temp.v where k = 'head0')) where parent in ('projects/p1/invoices', 'projects/p1/draws')), 'field feed shows money changes');
select pg_temp.check((select data ? 'loanNumber' from public.hub_changes_since(:H, (select n from pg_temp.v where k = 'head0')) where path = 'projects/p2') = false, 'field feed shows a project loan number');
select pg_temp.check(exists (select 1 from public.hub_changes_since(:H, (select n from pg_temp.v where k = 'head0')) where path = 'projects/p1/punch/n1' and data ->> 'status' = 'doing'), 'field feed missing a punch change');
select pg_temp.blocked($q$select * from public.hub_changes$q$, 'field reads the change history directly');
reset role;

-- managers see money in the feed; history keeps before/after and who
select pg_temp.login(:'OFFICE');
set role authenticated;
select pg_temp.check(exists (select 1 from public.hub_changes_since(:H, (select n from pg_temp.v where k = 'head0')) where path = 'projects/p1/invoices/i2'), 'office feed missing an invoice change');
select pg_temp.check((select data ->> 'loanNumber' from public.hub_changes_since(:H, (select n from pg_temp.v where k = 'head0')) where path = 'projects/p2') = 'LN-9', 'office feed missing the project loan number');
reset role;
select pg_temp.check((select count(*) from public.hub_changes where path = 'projects/p1/punch/n1') = 2, 'history missing a punch change');
select pg_temp.check((select before ->> 'status' from public.hub_changes where path = 'projects/p1/punch/n1' order by seq desc limit 1) = 'todo', 'history lost the previous version');
select pg_temp.check((select actor_name from public.hub_changes where path = 'projects/p1/punch/n1' order by seq desc limit 1) = 'Fiona Field', 'history lost who made the change');
select pg_temp.check((select updated_by_name from public.hub_docs where path = 'projects/p1/punch/n1') = 'Fiona Field', 'record lost who changed it last');

-- outsiders
select pg_temp.login(:'XOWNER');
set role authenticated;
select pg_temp.blocked($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'projects/p1/punch/n1', 'merge', '{"status":"done"}')$q$, 'X owner writes into H');
select pg_temp.check(not exists (select 1 from public.hub_changes_since(:H, 0)), 'X owner reads H changes');
select pg_temp.check(public.hub_head(:H) is null, 'X owner reads H head');
reset role;
select set_config('request.jwt.claims', '', false);
set role anon;
select pg_temp.key('');
select pg_temp.blocked($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'projects/p1/punch/n1', 'merge', '{"status":"done"}')$q$, 'anon writes');
select pg_temp.blocked($q$select * from public.hub_changes_since('c1000000-0000-0000-0000-000000000000', 0)$q$, 'anon reads the feed');
reset role;

-- ---------- the two-way sync ----------
select set_config('request.jwt.claims', '', false);
set role anon;
select pg_temp.key((select tok from pg_temp.keys where company = 'H'));
select pg_temp.check((select count(*) from public.hub_sync_changes(0, 1000)) >= 7, 'sync does not see the change log');
select pg_temp.check(exists (select 1 from public.hub_sync_changes(0, 1000) where path = 'projects/p1/invoices/i2'), 'sync does not see money changes');
insert into pg_temp.v select 'n1', version from public.hub_sync_get(array['projects/p1/punch/n1']);
-- stale version: refused (a person changed it since)
select pg_temp.blocked($q$select public.hub_sync_write('projects/p1/punch/n1', 'merge', '{"status":"done"}', 1)$q$, 'sync overwrites with a stale version');
-- …and refused with PT409 (HTTP 409 at once), not 40001, which the database API retries forever (0026, bug D)
do $$ begin
  perform public.hub_sync_write('projects/p1/punch/n1', 'merge', '{"status":"done"}', 1);
  insert into pg_temp.failures values ('stale write was not refused');
exception when sqlstate 'PT409' then null;
  when others then insert into pg_temp.failures values ('stale write refused with ' || sqlstate || ', expected PT409');
end $$;
select pg_temp.blocked($q$select public.hub_sync_write('projects/p1/punch/n1', 'set', '{"title":"x"}', -1)$q$, 'sync creates over an existing record');
select pg_temp.blocked($q$select public.hub_sync_write('projects/p1/punch/n1', 'merge', '{"status":"done"}', null)$q$, 'sync writes without a version');
select pg_temp.allowed($q$select public.hub_sync_write('projects/p1/punch/n1', 'merge', '{"status":"done"}', (select n from pg_temp.v where k = 'n1'))$q$, 'sync writes with the current version');
select pg_temp.allowed($q$select public.hub_sync_write('projects/p1/punch/n7', 'set', '{"title":"From the app"}', -1)$q$, 'sync creates a new record');
select pg_temp.check((select source from public.hub_sync_changes(0, 1000) where path = 'projects/p1/punch/n7') = 'sync', 'sync change not marked as sync');
select pg_temp.key((select tok from pg_temp.keys where company = 'X'));
select pg_temp.check(not exists (select 1 from public.hub_sync_changes(0, 1000) where path like 'projects/p1/%' and after ->> 'title' = 'Patch drywall'), 'another key reads H changes');
reset role;
select pg_temp.check((select data ->> 'status' from public.hub_docs where path = 'projects/p1/punch/n1') = 'done', 'sync write did not apply');

-- ---------- uploads ----------
select pg_temp.login(:'FIELD');
set role authenticated;
insert into pg_temp.v select 'f', null;
select pg_temp.blocked($q$select public.hub_new_file('c1000000-0000-0000-0000-000000000000', 'x.exe', 'application/x-msdownload', 100)$q$, 'field registers an .exe');
select pg_temp.blocked($q$select public.hub_new_file('c1000000-0000-0000-0000-000000000000', 'big.jpg', 'image/jpeg', 600000000)$q$, 'field registers a file over 500 MB');
reset role;
select pg_temp.login(:'FIELD');
set role authenticated;
create temp table fid as select public.hub_new_file(:H, 'crack.jpg', 'image/jpeg', 1000) as id;
reset role;
grant select on fid to authenticated;
select pg_temp.check((select not money from public.hub_files where id = (select id from fid)), 'field upload hidden from field staff');
select pg_temp.login(:'FIELD');
set role authenticated;
select pg_temp.allowed(format($q$insert into storage.objects (bucket_id, name) values ('hub-files', 'c1000000-0000-0000-0000-000000000000/%s')$q$, (select id from fid)), 'field stores their registered upload');
select pg_temp.blocked($q$insert into storage.objects (bucket_id, name) values ('hub-files', 'c1000000-0000-0000-0000-000000000000/eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee')$q$, 'field stores an unregistered file');
select pg_temp.check(public.hub_file_stored(:H, (select id from fid)), 'field cannot mark their upload stored');
reset role;
select pg_temp.login(:'XOWNER');
set role authenticated;
select pg_temp.blocked($q$select public.hub_new_file('c1000000-0000-0000-0000-000000000000', 'a.jpg', 'image/jpeg', 10)$q$, 'X owner uploads into H');
select pg_temp.check(not public.hub_file_forget(:H, (select id from fid)), 'X owner deletes an H file');
reset role;
-- a manager's upload is money until a field-visible record uses it
select pg_temp.login(:'OFFICE');
set role authenticated;
create temp table oid as select public.hub_new_file(:H, 'receipt.pdf', 'application/pdf', 1000) as id;
reset role;
grant select on oid to authenticated;
select pg_temp.check((select money from public.hub_files where id = (select id from oid)), 'office upload visible to field before use');
select pg_temp.login(:'OFFICE');
set role authenticated;
select pg_temp.allowed(format($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'projects/p1/punch/n1', 'merge', '{"attachments":[{"id":"%s"}]}')$q$, (select id from oid)), 'office attaches a file to a punch item');
reset role;
select pg_temp.check((select not money from public.hub_files where id = (select id from oid)), 'file on a punch item still hidden from field');

\o
select case when count(*) = 0 then 'ALL HUB EDIT TESTS PASSED' else 'FAILED: ' || string_agg(why, '; ') end from pg_temp.failures;
do $$ begin if exists (select 1 from pg_temp.failures) then raise exception 'hub edit tests failed'; end if; end $$;
