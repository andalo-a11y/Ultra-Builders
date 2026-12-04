-- Project Hub attack tests: who can read the copy, money stays with managers,
-- and only the nightly copy (with the company's sync key) can write.
-- Uses company H (owner/office/field) and X from hardening.sql.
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
\o /dev/null

-- ---------- owners create sync keys ----------
select pg_temp.login('c0000000-0000-0000-0000-000000000001');
set role authenticated;
insert into pg_temp.keys select 'H', public.hub_new_sync_key('c1000000-0000-0000-0000-000000000000');
reset role;
-- office (not admin) can't make one; nor can an outsider for H
select pg_temp.login('c0000000-0000-0000-0000-000000000002');
set role authenticated;
select pg_temp.blocked($q$select public.hub_new_sync_key('c1000000-0000-0000-0000-000000000000')$q$, 'office creates a sync key');
reset role;
select pg_temp.login('d0000000-0000-0000-0000-000000000001');
set role authenticated;
select pg_temp.blocked($q$select public.hub_new_sync_key('c1000000-0000-0000-0000-000000000000')$q$, 'X owner creates a sync key for H');
insert into pg_temp.keys select 'X', public.hub_new_sync_key('d1000000-0000-0000-0000-000000000000');
select pg_temp.check(public.hub_has_sync_key('c1000000-0000-0000-0000-000000000000') is null, 'X owner sees whether H has a key');
reset role;
-- the key is stored only as a hash
select pg_temp.check(not exists (select 1 from private.hub_sync_keys k join pg_temp.keys t on k.key_hash = t.tok), 'sync key stored in plain text');
select pg_temp.check(not has_table_privilege('anon','private.hub_sync_keys','select') and not has_table_privilege('authenticated','private.hub_sync_keys','select'), 'website roles can read the sync key table');
select pg_temp.check((select relrowsecurity from pg_class where oid = 'private.hub_sync_keys'::regclass), 'RLS off on the sync key table');

-- ---------- the nightly copy (anon + header) ----------
select set_config('request.jwt.claims', '', false);
set role anon;
select pg_temp.key('');
select pg_temp.blocked($q$select public.hub_sync_docs('[{"path":"projects/p1","data":{"name":"x"}}]')$q$, 'sync with no key');
select pg_temp.key(repeat('0', 64));
select pg_temp.blocked($q$select public.hub_sync_docs('[{"path":"projects/p1","data":{"name":"x"}}]')$q$, 'sync with a wrong key');
select pg_temp.blocked($q$select public.hub_sync_finish(array['projects/p1'])$q$, 'finish with a wrong key');
select pg_temp.blocked($q$select * from public.hub_read('c1000000-0000-0000-0000-000000000000', 'projects')$q$, 'anon reads the hub');
select pg_temp.check(public.hub_sync_whoami() is null, 'wrong key gets a company id');
select pg_temp.blocked($q$select * from public.hub_docs$q$, 'anon reads hub_docs directly');
select pg_temp.key((select tok from pg_temp.keys where company = 'H'));
select pg_temp.check(public.hub_sync_whoami() = 'c1000000-0000-0000-0000-000000000000', 'right key does not get its company id');
select pg_temp.allowed($q$select public.hub_sync_docs('[
  {"path":"projects/p1","data":{"name":"1 Main St","address":"Telluride","budgetDoc":{"id":"dddddddddddddddddddddddddddddddd"},"loanAmount":900000,"loanNumber":"LN-123","lender":"Bank","categories":[{"code":"01","budget":5}],"team":"Nick"}},
  {"path":"projects/p1/invoices/i1","data":{"vendor":"Acme","amount":"100","attachments":[{"id":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"}]}},
  {"path":"projects/p1/draws/d1","data":{"amount":"5000"}},
  {"path":"projects/p1/changeOrders/c1","data":{"amount":"10"}},
  {"path":"projects/p1/estimates/e1","data":{"amount":"20"}},
  {"path":"projects/p1/review/r1","data":{"title":"Draw check"}},
  {"path":"projects/p1/jobcost/audit","data":{"subsTotal":"5000"}},
  {"path":"projects/p1/punch/u1","data":{"title":"Fix door","attachments":[{"id":"bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"}]}},
  {"path":"projects/p1/events/v1","data":{"title":"Inspection"}},
  {"path":"review/q1","data":{"title":"Company call"}},
  {"path":"runs/r1","data":{"at":"2026-12-03"}},
  {"path":"ops/apsheet","data":{"total":1}},
  {"path":"projects/p1/old/o1","data":{"x":1}}
]')$q$, 'sync with the right key');
select pg_temp.allowed($q$select public.hub_sync_files('[{"id":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","name":"pay.png","contentType":"image/png","size":10},{"id":"bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb","name":"door.jpg","contentType":"image/jpeg","size":10},{"id":"dddddddddddddddddddddddddddddddd","name":"bank-budget.pdf","contentType":"application/pdf","size":10}]')$q$, 'sync files');
select pg_temp.blocked($q$select public.hub_sync_docs('[{"path":"projects","data":{}}]')$q$, 'sync a collection path as a document');
select pg_temp.blocked($q$select public.hub_sync_docs('[{"path":"projects/p1/../x","data":{}}]')$q$, 'sync a path with ..');
select pg_temp.blocked($q$select public.hub_sync_docs('[{"path":"projects/p2","data":[1,2]}]')$q$, 'sync a non-object document');
select pg_temp.blocked($q$select public.hub_sync_files('[{"id":"../../etc","name":"x","contentType":"x","size":1}]')$q$, 'sync a file id that is not an asset id');
select pg_temp.blocked($q$select public.hub_sync_finish(array[]::text[])$q$, 'finish with an empty list (would wipe the copy)');
select pg_temp.allowed($q$select public.hub_sync_finish(array['projects/p1','projects/p1/invoices/i1','projects/p1/draws/d1','projects/p1/changeOrders/c1','projects/p1/estimates/e1','projects/p1/review/r1','projects/p1/jobcost/audit','projects/p1/punch/u1','projects/p1/events/v1','review/q1','runs/r1','ops/apsheet'])$q$, 'finish the copy');
-- storage: the sync may upload only known files, only into its own company folder
select pg_temp.allowed($q$insert into storage.objects (bucket_id, name) values ('hub-files', 'c1000000-0000-0000-0000-000000000000/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa')$q$, 'sync uploads a known file');
select pg_temp.blocked($q$insert into storage.objects (bucket_id, name) values ('hub-files', 'c1000000-0000-0000-0000-000000000000/cccccccccccccccccccccccccccccccc')$q$, 'sync uploads an unknown file');
select pg_temp.blocked($q$insert into storage.objects (bucket_id, name) values ('hub-files', 'd1000000-0000-0000-0000-000000000000/bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb')$q$, 'sync uploads into another company folder');
select pg_temp.blocked($q$insert into storage.objects (bucket_id, name) values ('project-files', 'c1000000-0000-0000-0000-000000000000/x/y/z.pdf')$q$, 'sync uploads into the project-files bucket');
select pg_temp.allowed($q$select public.hub_mark_stored(array['aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa','bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb'])$q$, 'mark files stored');
-- X's key can't touch H
select pg_temp.key((select tok from pg_temp.keys where company = 'X'));
select pg_temp.allowed($q$select public.hub_sync_docs('[{"path":"projects/p1","data":{"name":"X job"}}]')$q$, 'X syncs its own copy');
select pg_temp.blocked($q$insert into storage.objects (bucket_id, name) values ('hub-files', 'c1000000-0000-0000-0000-000000000000/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa')$q$, 'X key uploads into H folder');
reset role;
select set_config('request.headers', '', false);
select pg_temp.check((select data->>'name' from public.hub_docs where company_id = 'c1000000-0000-0000-0000-000000000000' and path = 'projects/p1') = '1 Main St', 'X sync changed H copy');
select pg_temp.check(not exists (select 1 from public.hub_docs where path = 'projects/p1/old/o1'), 'finish did not remove a record the master no longer has');
select pg_temp.check((select money from public.hub_files where id = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'), 'payment image (on an invoice) not marked money');
select pg_temp.check(not (select money from public.hub_files where id = 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb'), 'punch photo marked money');
select pg_temp.check((select money from public.hub_files where id = 'dddddddddddddddddddddddddddddddd'), 'bank budget (on a project record) not marked money');

-- ---------- reading on the website ----------
-- owner and office: everything
select pg_temp.login('c0000000-0000-0000-0000-000000000002');
set role authenticated;
select pg_temp.check((select count(*) from public.hub_read('c1000000-0000-0000-0000-000000000000', 'projects/p1/invoices')) = 1, 'office cannot read invoices');
select pg_temp.check((select data ? 'loanNumber' from public.hub_read('c1000000-0000-0000-0000-000000000000', 'projects')), 'office cannot see loan fields');
select pg_temp.check((select count(*) from public.hub_read('c1000000-0000-0000-0000-000000000000', 'runs')) = 1, 'office cannot read run log');
select pg_temp.check((select count(*) from public.hub_read('c1000000-0000-0000-0000-000000000000', 'projects/p1/jobcost')) = 1, 'office cannot read job cost');
select pg_temp.check((select count(*) from public.hub_files) = 3, 'office cannot see all file records');
select pg_temp.check((select count(*) from storage.objects where bucket_id = 'hub-files') = 1, 'office cannot open the stored payment image');
reset role;
-- field: projects (no money fields), punch, events; nothing money
select pg_temp.login('c0000000-0000-0000-0000-000000000003');
set role authenticated;
select pg_temp.check((select count(*) from public.hub_read('c1000000-0000-0000-0000-000000000000', 'projects')) = 1, 'field cannot see the project list');
select pg_temp.check((select data = '{"name":"1 Main St","address":"Telluride","team":"Nick"}'::jsonb from public.hub_read('c1000000-0000-0000-0000-000000000000', 'projects')), 'field sees budget/loan fields on a project');
select pg_temp.check((select count(*) from public.hub_read('c1000000-0000-0000-0000-000000000000', 'projects/p1/punch')) = 1, 'field cannot see punch');
select pg_temp.check((select count(*) from public.hub_read('c1000000-0000-0000-0000-000000000000', 'projects/p1/events')) = 1, 'field cannot see calendar');
select pg_temp.check((select count(*) from public.hub_read('c1000000-0000-0000-0000-000000000000', 'projects/p1/invoices')) = 0, 'field reads invoices');
select pg_temp.check((select count(*) from public.hub_read('c1000000-0000-0000-0000-000000000000', 'projects/p1/draws')) = 0, 'field reads draws');
select pg_temp.check((select count(*) from public.hub_read('c1000000-0000-0000-0000-000000000000', 'projects/p1/changeOrders')) = 0, 'field reads change orders');
select pg_temp.check((select count(*) from public.hub_read('c1000000-0000-0000-0000-000000000000', 'projects/p1/estimates')) = 0, 'field reads estimates');
select pg_temp.check((select count(*) from public.hub_read('c1000000-0000-0000-0000-000000000000', 'projects/p1/review')) = 0, 'field reads review items');
select pg_temp.check((select count(*) from public.hub_read('c1000000-0000-0000-0000-000000000000', 'projects/p1/jobcost')) = 0, 'field reads job cost');
select pg_temp.check((select count(*) from public.hub_read('c1000000-0000-0000-0000-000000000000', 'review')) = 0, 'field reads company review');
select pg_temp.check((select count(*) from public.hub_read('c1000000-0000-0000-0000-000000000000', 'ops')) = 0, 'field reads ops');
select pg_temp.check((select count(*) from public.hub_files) = 1, 'field sees the payment image record');
select pg_temp.check((select count(*) from storage.objects where bucket_id = 'hub-files') = 0, 'field opens the stored payment image');
select pg_temp.blocked($q$select * from public.hub_docs$q$, 'field reads hub_docs directly');
select pg_temp.blocked($q$update public.hub_docs set data = '{}'$q$, 'field edits the copy');
select pg_temp.blocked($q$select public.hub_sync_docs('[{"path":"projects/p9","data":{}}]')$q$, 'signed-in user syncs without a key');
select pg_temp.blocked($q$insert into storage.objects (bucket_id, name) values ('hub-files', 'c1000000-0000-0000-0000-000000000000/bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb')$q$, 'field uploads into the hub bucket');
reset role;
-- outsider (X owner) sees nothing of H
select pg_temp.login('d0000000-0000-0000-0000-000000000001');
set role authenticated;
select pg_temp.check((select count(*) from public.hub_read('c1000000-0000-0000-0000-000000000000', 'projects')) = 0, 'X owner reads H projects');
select pg_temp.check((select count(*) from public.hub_read('c1000000-0000-0000-0000-000000000000', 'projects/p1/invoices')) = 0, 'X owner reads H invoices');
select pg_temp.check((select count(*) from public.hub_files where company_id = 'c1000000-0000-0000-0000-000000000000') = 0, 'X owner sees H file records');
select pg_temp.check((select count(*) from storage.objects where bucket_id = 'hub-files' and name like 'c1%') = 0, 'X owner opens H files');
select pg_temp.check(public.hub_last_sync('c1000000-0000-0000-0000-000000000000') is null, 'X owner sees H sync time');
select pg_temp.check((select count(*) from public.hub_read('d1000000-0000-0000-0000-000000000000', 'projects')) = 1, 'X owner cannot read own copy');
reset role;
select set_config('request.jwt.claims', '', false);

\o
do $$
declare r record; n int := 0;
begin
  for r in select why from pg_temp.failures loop
    raise warning 'HUB HOLE: %', r.why; n := n + 1;
  end loop;
  if n > 0 then raise exception '% hub test(s) failed', n; end if;
end $$;
select 'ALL HUB TESTS PASSED' as result;
