-- Hub hardening attack tests (0034, docs/plans/hub-hardening.md): a stale write gets PT409 (HTTP 409 at once, never
-- the 40001 the database API retries forever); versioned website saves; amounts and dates checked on every Hub write
-- path without breaking records that already hold a bad value; a client's/sub's unfinished upload readable only by
-- them; the other company still refused everywhere.
-- Runs after hub_edit.sql (company H is live and has records; X is another company).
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
create function pg_temp.check(ok boolean, why text) returns void language plpgsql as $$
begin if not coalesce(ok, false) then insert into pg_temp.failures values (why); end if; end $$;
create function pg_temp.allowed(sql text, why text) returns void language plpgsql as $$
begin
  execute sql;
exception when others then
  insert into pg_temp.failures values (why || ' — ' || sqlstate || ' ' || sqlerrm);
end $$;
-- the statement must fail with exactly this SQLSTATE (PT409 → HTTP 409, 22023 → 400, 42501 → 403)
create function pg_temp.code(sql text, want text, why text) returns void language plpgsql as $$
begin
  begin
    execute sql;
    raise exception 'ATTACK-SUCCEEDED';
  exception when others then
    if sqlerrm = 'ATTACK-SUCCEEDED' then insert into pg_temp.failures values (why || ' (was allowed)');
    elsif sqlstate <> want then insert into pg_temp.failures values (why || ' (refused with ' || sqlstate || ' ' || sqlerrm || ', expected ' || want || ')');
    end if;
  end;
end $$;
grant execute on all functions in schema pg_temp to anon, authenticated;
create temp table v (k text primary key, n bigint);
grant select, insert, update, delete on v to anon, authenticated;
create temp table keys (company text, tok text);
grant select, insert on keys to anon, authenticated;
\o /dev/null

\set H '''c1000000-0000-0000-0000-000000000000'''
\set OWNER 'c0000000-0000-0000-0000-000000000001'
\set FIELD 'c0000000-0000-0000-0000-000000000003'
\set XOWNER 'd0000000-0000-0000-0000-000000000001'

-- ---------- versioned website saves ----------
select pg_temp.login(:'OWNER');
set role authenticated;
select pg_temp.allowed($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'projects/p1/punch/hh1', 'set', '{"title":"Hardening","notes":"first"}')$q$, 'owner adds a punch item');
insert into pg_temp.v select 'hh1', version from public.hub_read(:H, 'projects/p1/punch') where doc_id = 'hh1';
select pg_temp.check((select n from pg_temp.v where k = 'hh1') > 0, 'hub_read gives no version');
-- a save based on the version read: accepted; it returns the new version, which hub_read then shows
insert into pg_temp.v select 'hh1b', public.hub_write_checked(:H, 'projects/p1/punch/hh1', 'merge', '{"notes":"second"}', (select n from pg_temp.v where k = 'hh1'));
select pg_temp.check((select version from public.hub_read(:H, 'projects/p1/punch') where doc_id = 'hh1') = (select n from pg_temp.v where k = 'hh1b'), 'hub_read version differs from the version the save returned');
-- someone else saved in between: a save based on the old version is refused with PT409, nothing changes
select pg_temp.code($q$select public.hub_write_checked('c1000000-0000-0000-0000-000000000000', 'projects/p1/punch/hh1', 'merge', '{"notes":"stale"}', (select n from pg_temp.v where k = 'hh1'))$q$, 'PT409', 'stale versioned merge');
select pg_temp.code($q$select public.hub_write_checked('c1000000-0000-0000-0000-000000000000', 'projects/p1/punch/hh1', 'set', '{"title":"x","notes":"stale"}', (select n from pg_temp.v where k = 'hh1'))$q$, 'PT409', 'stale versioned set');
select pg_temp.code($q$select public.hub_write_checked('c1000000-0000-0000-0000-000000000000', 'projects/p1/punch/hh1', 'set', '{"title":"x"}', -1)$q$, 'PT409', '"must not exist yet" over an existing record');
select pg_temp.check((select data->>'notes' from public.hub_read(:H, 'projects/p1/punch') where doc_id = 'hh1') = 'second', 'a refused stale save changed the record');
select pg_temp.allowed($q$select public.hub_write_checked('c1000000-0000-0000-0000-000000000000', 'projects/p1/punch/hh2', 'set', '{"title":"new"}', -1)$q$, 'versioned save of a new record');
select pg_temp.code($q$select public.hub_write_checked('c1000000-0000-0000-0000-000000000000', 'projects/p1/punch/hh1', 'merge', '{"notes":"x"}', null)$q$, '22023', 'versioned save without a version');
-- the old unversioned save still works (scripts, older pages)
select pg_temp.allowed($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'projects/p1/punch/hh1', 'merge', '{"notes":"third"}')$q$, 'unversioned hub_write stopped working');
reset role;

-- the same rules for field staff: their own lists with a version; money still refused
select pg_temp.login(:'FIELD');
set role authenticated;
select pg_temp.allowed($q$select public.hub_write_checked('c1000000-0000-0000-0000-000000000000', 'projects/p1/punch/hh1', 'merge', '{"status":"done"}', (select version from public.hub_read('c1000000-0000-0000-0000-000000000000', 'projects/p1/punch') where doc_id = 'hh1'))$q$, 'field versioned save of a punch item');
select pg_temp.code($q$select public.hub_write_checked('c1000000-0000-0000-0000-000000000000', 'projects/p1/invoices/hh9', 'set', '{"vendor":"x","amount":1}', -1)$q$, '42501', 'field versioned save of an invoice');
select pg_temp.check(not exists (select 1 from public.hub_read(:H, 'projects/p1/invoices')), 'field reads invoices (with versions)');
reset role;

-- ---------- the other company and signed-out people ----------
select pg_temp.login(:'XOWNER');
set role authenticated;
select pg_temp.code($q$select public.hub_write_checked('c1000000-0000-0000-0000-000000000000', 'projects/p1/punch/hh1', 'merge', '{"notes":"x"}', 0)$q$, '42501', 'other company versioned save into our Hub');
select pg_temp.code($q$select public.hub_write_checked('c1000000-0000-0000-0000-000000000000', 'projects/p1/punch/hh8', 'set', '{"title":"x"}', -1)$q$, '42501', 'other company adds a record to our Hub');
select pg_temp.check(not exists (select 1 from public.hub_read(:H, 'projects/p1/punch')), 'other company reads our Hub (with versions)');
select pg_temp.check(public.guest_upload_pending('00000000-0000-0000-0000-000000000000', '0123456789abcdef0123456789abcdef') is null, 'guest_upload_pending answers for a project that isn''t theirs');
reset role;
select set_config('request.jwt.claims', '', false);
set role anon;
select pg_temp.code($q$select public.hub_write_checked('c1000000-0000-0000-0000-000000000000', 'projects/p1/punch/hh1', 'merge', '{"notes":"x"}', 0)$q$, '42501', 'signed-out versioned save');
select pg_temp.code($q$select public.hub_read('c1000000-0000-0000-0000-000000000000', 'projects/p1/punch')$q$, '42501', 'signed-out hub_read');
select pg_temp.code($q$select public.guest_upload_pending('00000000-0000-0000-0000-000000000000', '0123456789abcdef0123456789abcdef')$q$, '42501', 'signed-out guest_upload_pending');
reset role;

-- ---------- amounts ----------
select pg_temp.login(:'OWNER');
set role authenticated;
select pg_temp.code($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'projects/p1/invoices/hha', 'set', '{"vendor":"x","amount":"abc"}')$q$, '22023', 'amount "abc"');
select pg_temp.code($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'projects/p1/invoices/hha', 'set', '{"vendor":"x","amount":999999999999999}')$q$, '22023', 'amount 999,999,999,999,999');
select pg_temp.code($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'projects/p1/invoices/hha', 'set', '{"vendor":"x","amount":1e309}')$q$, '22023', 'amount 1e309');
select pg_temp.code($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'projects/p1/invoices/hha', 'set', '{"vendor":"x","amount":"1e9"}')$q$, '22023', 'amount "1e9" (text with an exponent)');
select pg_temp.code($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'projects/p1/invoices/hha', 'set', '{"vendor":"x","amount":-50000000.01}')$q$, '22023', 'amount below -$50,000,000');
select pg_temp.code($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'projects/p1/invoices/hha', 'set', '{"vendor":"x","amount":true}')$q$, '22023', 'amount true');
select pg_temp.code($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'projects/p1/invoices/hha', 'set', '{"vendor":"x","amount":{"v":1}}')$q$, '22023', 'amount as an object');
select pg_temp.code($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'projects/p1/invoices/hha', 'set', '{"vendor":"x","amount":[1]}')$q$, '22023', 'amount as a list');
select pg_temp.code($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'projects/p1/invoices/hha', 'set', '{"vendor":"x","amount":10,"paidAmount":"lots"}')$q$, '22023', 'paidAmount "lots"');
select pg_temp.code($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'projects/p1/invoices/hha', 'set', '{"vendor":"x","amount":10,"apAmount":60000000}')$q$, '22023', 'apAmount over the limit');
select pg_temp.code($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'projects/p1/changeOrders/hha', 'set', '{"title":"x","amount":"NaN"}')$q$, '22023', 'change order amount NaN');
select pg_temp.code($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'projects/p1/estimates/hha', 'set', '{"title":"x","amount":"Infinity"}')$q$, '22023', 'estimate amount Infinity');
select pg_temp.code($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'projects/p1/documents/hha', 'set', '{"title":"x","coAmount":"12,5,6.7.8"}')$q$, '22023', 'document coAmount garbage');
select pg_temp.code($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'projects/p1/draws/hha', 'set', '{"number":1,"requestedAmount":75000000}')$q$, '22023', 'draw requestedAmount over the limit');
select pg_temp.code($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'projects/p1/draws/hha', 'set', '{"number":1,"fundedAmount":"ten"}')$q$, '22023', 'draw fundedAmount "ten"');
select pg_temp.check(not exists (select 1 from public.hub_read(:H, 'projects/p1/invoices') where doc_id = 'hha'), 'a refused amount left a record behind');
-- what real records hold: numbers, numbers as text (fake-export "4200.00"), money text, blank, credits, the limit itself
select pg_temp.allowed($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'projects/p1/invoices/hhb', 'set', '{"vendor":"x","amount":1850,"paidAmount":null,"apAmount":""}')$q$, 'number, null and blank amounts');
select pg_temp.allowed($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'projects/p1/invoices/hhc', 'set', '{"vendor":"x","amount":"4200.00","paidAmount":"$4,200.00"}')$q$, 'amounts written as text');
select pg_temp.allowed($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'projects/p1/invoices/hhd', 'set', '{"vendor":"x","amount":-500.25}')$q$, 'a credit (negative amount)');
select pg_temp.allowed($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'projects/p1/invoices/hhe', 'set', '{"vendor":"x","amount":50000000}')$q$, 'exactly $50,000,000');
select pg_temp.allowed($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'projects/p1/draws/hhf', 'set', '{"number":2,"requestedAmount":"","fundedAmount":0}')$q$, 'draw with blank / zero amounts');

-- ---------- dates ----------
select pg_temp.code($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'projects/p1/invoices/hhg', 'set', '{"vendor":"x","invoiceDate":"2026-13-45"}')$q$, '22023', 'invoiceDate 2026-13-45');
select pg_temp.code($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'projects/p1/invoices/hhg', 'set', '{"vendor":"x","dueDate":"yesterday"}')$q$, '22023', 'dueDate "yesterday"');
select pg_temp.code($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'projects/p1/invoices/hhg', 'set', '{"vendor":"x","paidDate":"2026-02-30"}')$q$, '22023', 'paidDate 30 February');
select pg_temp.code($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'projects/p1/invoices/hhg', 'set', '{"vendor":"x","paidDate":"2026-02-29"}')$q$, '22023', 'paidDate 29 February in a non-leap year');
select pg_temp.code($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'projects/p1/invoices/hhg', 'set', '{"vendor":"x","invoiceDate":20261201}')$q$, '22023', 'invoiceDate as a number');
select pg_temp.code($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'projects/p1/invoices/hhg', 'set', '{"vendor":"x","invoiceDate":"+275760-09-13"}')$q$, '22023', 'invoiceDate +275760-09-13');
select pg_temp.code($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'projects/p1/events/hhg', 'set', '{"title":"x","date":"12/01/2026"}')$q$, '22023', 'event date 12/01/2026');
select pg_temp.code($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'projects/p1/phases/hhg', 'merge', '{"finish":"2026-12-01<script>"}')$q$, '22023', 'phase finish with markup after the date');
select pg_temp.code($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'projects/p1/closeout/hhg', 'set', '{"item":"x","due":"0000-01-01"}')$q$, '22023', 'closeout due 0000-01-01');
select pg_temp.allowed($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'projects/p1/invoices/hhh', 'set', '{"vendor":"x","invoiceDate":"2028-02-29","dueDate":"","paidDate":null}')$q$, 'real, blank and null dates');
select pg_temp.allowed($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'projects/p1/events/hhh', 'set', '{"title":"x","date":"2026-12-01T16:00:00Z","endDate":"2026-12-02T08:30"}')$q$, 'dates with a time');
select pg_temp.allowed($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'projects/p1/documents/hhh', 'set', '{"title":"x","date":"2026-11"}')$q$, 'a month alone');
-- other fields are not dates or amounts: free text stays free
select pg_temp.allowed($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'projects/p1/punch/hhh', 'set', '{"title":"x","notes":"amount: lots, date: yesterday","createdAt":"whenever"}')$q$, 'free text in other fields');
reset role;

-- the two-way sync goes through the same check
select pg_temp.login(:'OWNER');
set role authenticated;
insert into pg_temp.keys select 'H', public.hub_new_sync_key(:H);
reset role;
select set_config('request.jwt.claims', '', false);
set role anon;
select pg_temp.key((select tok from pg_temp.keys where company = 'H'));
select pg_temp.code($q$select public.hub_sync_write('projects/p1/invoices/hhs', 'set', '{"vendor":"x","amount":"lots"}', -1)$q$, '22023', 'sync writes a bad amount');
select pg_temp.code($q$select public.hub_sync_write('projects/p1/invoices/hhs', 'set', '{"vendor":"x","invoiceDate":"2026-99-99"}', -1)$q$, '22023', 'sync writes a bad date');
select pg_temp.allowed($q$select public.hub_sync_write('projects/p1/invoices/hhs', 'set', '{"vendor":"x","amount":"4200.00","invoiceDate":"2026-11-25"}', -1)$q$, 'sync writes a normal invoice');
-- bug D: the sync's stale write gets PT409
select pg_temp.code($q$select public.hub_sync_write('projects/p1/invoices/hhs', 'merge', '{"vendor":"y"}', 1)$q$, 'PT409', 'sync stale write');
select set_config('request.headers', '', false);
reset role;

-- ---------- a record that already holds bad values stays readable and editable ----------
update public.hub_docs set data = data || '{"amount":"lots","invoiceDate":"someday"}'::jsonb
 where company_id = :H and path = 'projects/p1/invoices/hhb';
select pg_temp.login(:'OWNER');
set role authenticated;
select pg_temp.check((select data->>'amount' from public.hub_read(:H, 'projects/p1/invoices') where doc_id = 'hhb') = 'lots', 'a stored bad value is no longer readable');
select pg_temp.allowed($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'projects/p1/invoices/hhb', 'merge', '{"vendor":"changed"}')$q$, 'other field of a record with a stored bad amount');
select pg_temp.allowed($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'projects/p1/invoices/hhb', 'set', '{"vendor":"again","amount":"lots","invoiceDate":"someday"}')$q$, 'whole-record save that keeps the stored bad values');
select pg_temp.code($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'projects/p1/invoices/hhb', 'set', '{"vendor":"again","amount":"more","invoiceDate":"someday"}')$q$, '22023', 'changing a stored bad amount to another bad amount');
select pg_temp.code($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'projects/p1/invoices/hhb', 'merge', '{"amount":"lots"}')$q$, '22023', 'sending a bad amount as a merge (always checked)');
select pg_temp.allowed($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'projects/p1/invoices/hhb', 'merge', '{"amount":12,"invoiceDate":"2026-12-01"}')$q$, 'fixing the stored bad values');
reset role;

-- ---------- uploads: the guest read rule and the bucket list ----------
select pg_temp.check(exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'hub guest read own pending upload'), 'guest read-own-upload rule missing');
select pg_temp.check(not exists (select 1 from storage.buckets where id = 'hub-files' and ('text/html' = any (allowed_mime_types) or 'image/svg+xml' = any (allowed_mime_types))), 'hub-files bucket takes HTML or SVG');
select pg_temp.check((select allowed_mime_types is not null and 'image/jpeg' = any (allowed_mime_types) from storage.buckets where id = 'hub-files'), 'hub-files bucket has no type list');
select pg_temp.login(:'OWNER');
set role authenticated;
-- staff (not a guest) gets nothing back for their own upload: it is for clients and subs only
create temp table hf as select public.hub_new_file(:H, 'x.jpg', 'image/jpeg', 100) as id;
select pg_temp.check(public.guest_upload_pending((select id from projects where company_id = :H limit 1), (select id from hf)) is null, 'guest_upload_pending answers for staff');
reset role;
-- the other company's staff can't read our unfinished uploads
insert into storage.objects (bucket_id, name) select 'hub-files', :H || '/' || id from hf;
select pg_temp.login(:'XOWNER');
set role authenticated;
select pg_temp.check(not exists (select 1 from storage.objects where bucket_id = 'hub-files' and name like 'c1000000-%'), 'other company reads our uploads');
reset role;
-- a refused or removed upload: its record is forgotten, then the object must really go (0034 "hub staff remove
-- forgotten read" lets the 0004 delete rule reach it); while a record still points to it, it stays
select pg_temp.login(:'OWNER');
set role authenticated;
delete from storage.objects where bucket_id = 'hub-files' and name = :H || '/' || (select id from hf);
reset role;
select pg_temp.check(exists (select 1 from storage.objects where bucket_id = 'hub-files' and name = :H || '/' || (select id from hf)), 'staff deleted an object a file record still points to');
-- field staff can't see a money file's record; its object must not look "forgotten" to them
update public.hub_files set money = true where id = (select id from hf);
select pg_temp.login(:'FIELD');
set role authenticated;
select pg_temp.check(not exists (select 1 from storage.objects where bucket_id = 'hub-files' and name = :H || '/' || (select id from hf)), 'field staff see a money file''s object');
delete from storage.objects where bucket_id = 'hub-files' and name = :H || '/' || (select id from hf);
reset role;
select pg_temp.check(exists (select 1 from storage.objects where bucket_id = 'hub-files' and name = :H || '/' || (select id from hf)), 'field staff removed a money file''s object');
insert into storage.objects (bucket_id, name) values ('hub-files', :H || '/0000000000000000000000000000dead');
select pg_temp.login(:'XOWNER');
set role authenticated;
select pg_temp.check(not exists (select 1 from storage.objects where bucket_id = 'hub-files' and name like 'c1000000-%dead'), 'other company sees our forgotten object');
delete from storage.objects where bucket_id = 'hub-files' and name like 'c1000000-%dead';
reset role;
select pg_temp.check(exists (select 1 from storage.objects where bucket_id = 'hub-files' and name = :H || '/0000000000000000000000000000dead'), 'other company removed our forgotten object');
select pg_temp.login(:'OWNER');
set role authenticated;
delete from storage.objects where bucket_id = 'hub-files' and name = :H || '/0000000000000000000000000000dead';
reset role;
select pg_temp.check(not exists (select 1 from storage.objects where bucket_id = 'hub-files' and name = :H || '/0000000000000000000000000000dead'), 'staff could not remove a forgotten object (a refused upload stays in storage)');
delete from storage.objects where bucket_id = 'hub-files' and name like :H || '/%dead';
delete from storage.objects where bucket_id = 'hub-files' and name = :H || '/' || (select id from hf);
delete from public.hub_files where id = (select id from hf);

-- ---------- project records: street address and Project facts (0047) ----------
-- an old long address (written before 0047) stays readable and never blocks a save that keeps it
set session_replication_role = replica;
insert into public.hub_docs (company_id, path, parent, doc_id, data, money, version)
values (:H, 'projects/hhp', 'projects', 'hhp', jsonb_build_object('name', 'HH Long', 'address', '1 Long Rd, Telluride · owner Somebody · ' || repeat('contract terms and permit history ', 20)), false, 1);
set session_replication_role = origin;
select pg_temp.login(:'OWNER');
set role authenticated;
select pg_temp.check((select char_length(data->>'address') from public.hub_read(:H, 'projects') where doc_id = 'hhp') > 120, 'old long address not readable');
select pg_temp.allowed($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'projects/hhp', 'merge', '{"lender":"None"}')$q$, 'save that keeps an old long address');
select pg_temp.allowed($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'projects/hhp', 'set', (select data from public.hub_read('c1000000-0000-0000-0000-000000000000', 'projects') where doc_id = 'hhp') || '{"type":"Remodel"}')$q$, 'whole-record save that keeps an old long address');
-- a NEW long address, a paragraph, is refused (400 with the message); a street address is fine
select pg_temp.code($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'projects/hhp', 'merge', jsonb_build_object('address', repeat('x', 121)))$q$, '22023', 'address over 120 characters');
select pg_temp.code($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'projects/hhp', 'merge', '{"address":{"street":"1 Long Rd"}}')$q$, '22023', 'address that is not text');
select pg_temp.allowed($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'projects/hhp', 'merge', '{"address":"1 Long Rd, Telluride, CO 81435"}')$q$, 'short street address');
-- facts: object, real dates, at most 5 key dates and 20 permits, size caps; fee % a number 0-100
select pg_temp.code($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'projects/hhp', 'merge', '{"facts":"Owner: x"}')$q$, '22023', 'facts as text');
select pg_temp.code($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'projects/hhp', 'merge', '{"facts":{"contract":{"signed":"2026-02-30"}}}')$q$, '22023', 'facts contract date not real');
select pg_temp.code($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'projects/hhp', 'merge', '{"facts":{"permits":[{"no":"B-1","date":"soon"}]}}')$q$, '22023', 'facts permit date not real');
select pg_temp.code($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'projects/hhp', 'merge', '{"facts":{"dates":[{"label":"a"},{"label":"b"},{"label":"c"},{"label":"d"},{"label":"e"},{"label":"f"}]}}')$q$, '22023', 'six key dates');
select pg_temp.code($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'projects/hhp', 'merge', jsonb_build_object('facts', jsonb_build_object('needs', jsonb_build_array(repeat('x', 8100)))))$q$, '22023', 'facts over 8,000 characters');
select pg_temp.code($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'projects/hhp', 'merge', '{"factsMoney":{"feePct":"25%"}}')$q$, '22023', 'fee % as text');
select pg_temp.code($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'projects/hhp', 'merge', '{"factsMoney":{"feePct":250}}')$q$, '22023', 'fee % over 100');
select pg_temp.code($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'projects/hhp', 'merge', jsonb_build_object('notesArchive', jsonb_build_object('text', repeat('x', 40100))))$q$, '22023', 'older notes over 40,000 characters');
select pg_temp.allowed($q$select public.hub_write('c1000000-0000-0000-0000-000000000000', 'projects/hhp', 'merge', '{"facts":{"owner":{"name":"Pat"},"contract":{"type":"T&M","signed":"2026-01-02"},"permits":[{"no":"B-1","date":"2026-02-03"}],"dates":[{"label":"Final","date":""}]},"factsMoney":{"feePct":12.5},"notesArchive":{"text":"old"}}')$q$, 'normal project facts');
reset role;
-- the same checks on the sync path (the two-way sync with the Projects app)
insert into pg_temp.v select 'hhp', version from public.hub_docs where company_id = :H and path = 'projects/hhp';
select set_config('request.jwt.claims', '', false);
set role anon;
select pg_temp.key((select tok from pg_temp.keys where company = 'H'));
select pg_temp.code($q$select public.hub_sync_write('projects/hhp', 'merge', jsonb_build_object('address', repeat('y', 200)), (select n from pg_temp.v where k = 'hhp'))$q$, '22023', 'sync writes a paragraph into address');
select pg_temp.code($q$select public.hub_sync_write('projects/hhp', 'merge', '{"facts":{"dates":[{"date":"2026-13-01"}]}}', (select n from pg_temp.v where k = 'hhp'))$q$, '22023', 'sync writes a bad fact date');
select set_config('request.headers', '', false);
reset role;
delete from public.hub_docs where company_id = :H and doc_id like 'hh%';

\o
select case when count(*) = 0 then 'ALL HUB HARDENING TESTS PASSED' else 'FAILED: ' || string_agg(why, '; ') end from pg_temp.failures;
do $$ begin if exists (select 1 from pg_temp.failures) then raise exception 'hub hardening tests failed'; end if; end $$;
