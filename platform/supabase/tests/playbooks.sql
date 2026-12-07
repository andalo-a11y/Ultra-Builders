-- Playbooks + tool connections (0021, DATA-MAP §8o). Attack cases first; every new table is checked for:
-- other company read / insert / update / delete, staff without the money switch, non-admins on connections,
-- server-only tables for every signed-in role, anon, spoofed or direct writes, C3/token backstops, the run lock and
-- retention. Run by scripts/test-db.sh.
\set ON_ERROR_STOP 1
set client_min_messages = warning;
create temp table failures (why text);
grant insert on failures to anon, authenticated, service_role;
create function pg_temp.login(u uuid) returns void language sql as $$
  select set_config('request.jwt.claims', case when u is null then '' else json_build_object('sub', u, 'role', 'authenticated')::text end, false);
$$;
create function pg_temp.blocked(sql text, why text) returns void language plpgsql as $$
begin
  begin execute sql; raise exception 'ATTACK-SUCCEEDED';
  exception when others then if sqlerrm = 'ATTACK-SUCCEEDED' then insert into pg_temp.failures values (why); end if; end;
end $$;
-- a write that must change nothing: an error, or zero rows touched
create function pg_temp.denied(sql text, why text) returns void language plpgsql as $$
declare n bigint;
begin
  begin execute sql; get diagnostics n = row_count;
  exception when others then return; end;
  if n > 0 then insert into pg_temp.failures values (why || ' (' || n || ' rows)'); end if;
end $$;
create function pg_temp.allowed(sql text, why text) returns void language plpgsql as $$
begin execute sql; exception when others then insert into pg_temp.failures values (why || ' — ' || sqlerrm); end $$;
-- positive control: the statement itself is valid (run as the superuser and rolled back), so a later "blocked" is the wall
create function pg_temp.valid(sql text, why text) returns void language plpgsql as $$
begin
  begin execute sql; raise exception 'VALID-OK';
  exception when others then if sqlerrm <> 'VALID-OK' then insert into pg_temp.failures values ('bad test statement: ' || why || ' — ' || sqlerrm); end if; end;
end $$;
create function pg_temp.check(ok boolean, why text) returns void language plpgsql as $$
begin if not coalesce(ok, false) then insert into pg_temp.failures values (why); end if; end $$;
-- how many rows of a company the current role can see in a table; -1 = refused outright
create function pg_temp.vis(t text, cid uuid) returns bigint language plpgsql as $$
declare r bigint;
begin execute format('select count(*) from public.%I where company_id = %L', t, cid) into r; return r;
exception when others then return -1; end $$;
grant execute on all functions in schema pg_temp to anon, authenticated, service_role;
create temp table ids (k text primary key, v uuid);
grant all on ids to anon, authenticated, service_role;
create temp table tabs (t text primary key, grp text);   -- grp: admin | money | server
grant select on tabs to anon, authenticated, service_role;
insert into tabs values
 ('connections','admin'), ('connection_resources','admin'), ('connector_events','admin'), ('playbook_runs','admin'),
 ('ap_acct_bills','money'), ('ap_acct_payments','money'), ('ap_bills','money'), ('ap_cards','money'), ('ap_decisions','money'),
 ('ap_ignores','money'), ('ap_chores','money'), ('ap_follow_ups','money'), ('company_rules','money'), ('vendor_rules','money'),
 ('vendor_aliases','money'), ('ap_documents','money'), ('ap_confirmations','money'),
 ('sync_cursors','server'), ('sync_jobs','server'), ('webhook_inbox','server');
\o /dev/null

-- every table the migration added is in this test
select pg_temp.check((select count(*) from tabs) = (select count(*) from pg_tables where schemaname = 'public' and tablename in
  (select t from tabs)), 'a listed table does not exist');

-- company A: owner a1, admin a2, office a3, field a4 (no switch), field a5 (money switch). Company B: owner b1, field b5 (switch).
-- Company C: nobody (target for the company_rules insert attack, since A and B already have rules rows).
insert into auth.users (id, email) values
 ('f8a00000-0000-0000-0000-0000000000a1','a1@pb.test'), ('f8a00000-0000-0000-0000-0000000000a2','a2@pb.test'),
 ('f8a00000-0000-0000-0000-0000000000a3','a3@pb.test'), ('f8a00000-0000-0000-0000-0000000000a4','a4@pb.test'),
 ('f8a00000-0000-0000-0000-0000000000a5','a5@pb.test'), ('f8b00000-0000-0000-0000-0000000000b1','b1@pb.test'),
 ('f8b00000-0000-0000-0000-0000000000b5','b5@pb.test');
update public.profiles set full_name = 'Mia Money' where id = 'f8a00000-0000-0000-0000-0000000000a5';
insert into public.companies (id, name) values ('f8c00000-0000-0000-0000-00000000000a','PA'), ('f8c00000-0000-0000-0000-00000000000b','PB'),
  ('f8c00000-0000-0000-0000-00000000000c','PC');
insert into public.company_members (company_id, user_id, role, money) values
 ('f8c00000-0000-0000-0000-00000000000a','f8a00000-0000-0000-0000-0000000000a1','owner', false),
 ('f8c00000-0000-0000-0000-00000000000a','f8a00000-0000-0000-0000-0000000000a2','admin', false),
 ('f8c00000-0000-0000-0000-00000000000a','f8a00000-0000-0000-0000-0000000000a3','office', false),
 ('f8c00000-0000-0000-0000-00000000000a','f8a00000-0000-0000-0000-0000000000a4','field', false),
 ('f8c00000-0000-0000-0000-00000000000a','f8a00000-0000-0000-0000-0000000000a5','field', true),
 ('f8c00000-0000-0000-0000-00000000000b','f8b00000-0000-0000-0000-0000000000b1','owner', false),
 ('f8c00000-0000-0000-0000-00000000000b','f8b00000-0000-0000-0000-0000000000b5','field', true);

-- ===== the worker (service role) fills every table for both companies; the CHECKs must let real data through =====
create function pg_temp.seed(cid uuid, tag text) returns void language plpgsql as $$
declare conn uuid; res uuid; bill uuid;
begin
  insert into public.connections (company_id, provider, account_label, scopes, capabilities, vault_secret_id, last_success_at)
  values (cid, 'gmail', 'ricky@' || tag || '.test', array['https://www.googleapis.com/auth/gmail.readonly'], array['mail.read'], gen_random_uuid(), now())
  returning id into conn;
  insert into public.connections (company_id, provider, account_label, capabilities) values (cid, 'qbo', 'Books ' || tag, array['accounting.read']);
  insert into public.connection_resources (company_id, connection_id, kind, external_id, label) values (cid, conn, 'mailbox', 'INBOX', 'Inbox') returning id into res;
  insert into public.sync_cursors (company_id, connection_id, resource_id, kind, cursor) values (cid, conn, res, 'history_id', '918273');
  insert into public.sync_jobs (company_id, connection_id, kind) values (cid, conn, 'incremental');
  insert into public.webhook_inbox (company_id, connection_id, provider, event_id, event_type) values (cid, conn, 'gmail', 'evt-' || tag, 'history');
  insert into public.connector_events (company_id, connection_id, provider, event, detail) values (cid, conn, 'gmail', 'connected', 'Gmail connected');
  insert into public.ap_acct_bills (company_id, provider, ext_id, vendor, ref, txn_date, total_cents, balance_cents, status, memo, acct_created_at, acct_updated_at)
  values (cid, 'qbo', '101', 'Stone Ridge LLC', 'INV-0015', '2026-11-20', 63750, 63750, 'open', 'Invoice #10023 total $1,250.00, PO 4471, check 1656', now(), now());
  insert into public.ap_acct_payments (company_id, provider, ext_id, vendor, ref, pay_date, amount_cents, status, memo, applied_bill_ext_ids, method, bank_account_ext_id)
  values (cid, 'qbo', '201', 'Peak Plumbing', '1656', '2026-11-25', 125000, 'applied', 'Paid from Account ****5678', array['99'], 'check', '35');
  insert into public.ap_bills (company_id, vendor, ref, invoiced, received_on, due, amount_cents, billing_status, project, pay_link, added_by)
  values (cid, 'Peak Plumbing', '15', '2026-11-01', '2026-12-05', '2027-01-04', 125000, 'Not billed', '306 N Willow', 'https://pay.intuit.com/abc?x=1', null)
  returning id into bill;
  insert into ids values ('bill_' || tag, bill), ('conn_' || tag, conn), ('res_' || tag, res);
  insert into public.ap_cards (company_id, key, kind, vendor, ref, amount_cents, invoiced, due, why, evidence, source_doc_ids)
  values (cid, 'k1', 'new_bill', 'Stone Ridge', 'INV-0015', 63750, '2026-11-20', '2026-12-20', 'In QuickBooks since 11/20, not on your list yet.',
          array['QuickBooks bill INV-0015'], array[repeat('a', 64)]),
         (cid, 'k4', 'new_bill', 'Alpine Glass', '77', 1000, '2026-11-20', null, 'NOT in QuickBooks.', '{}', '{}');
  insert into public.ap_cards (company_id, key, kind, vendor, ref, amount_cents, why, evidence_sig, row_id)
  values (cid, 'k2', 'looks_paid', 'Peak Plumbing', '15', 125000, 'Check #1656 on 11/25', 'sig-1656', bill);
  insert into public.ap_cards (company_id, key, kind, vendor, why, row_ids)
  values (cid, 'k3', 'draw_funded', '', 'Draw 22 funded (wire email 12/04)', array[bill]);
  insert into public.ap_decisions (company_id, target, target_id, action, decided_by, decided_by_name)
  values (cid, 'card', 'seed', 'add', '00000000-0000-0000-0000-000000000000', 'seed');
  insert into public.ap_ignores (company_id, scope, vendor, reason) values (cid, 'vendor', 'Office Rent Co', 'overhead');
  insert into public.ap_chores (company_id, key, kind, vendor, ref, amount_cents, text)
  values (cid, 'c1', 'to_print', 'Peak Plumbing', '15', 125000, 'Check for Peak Plumbing is still "To print" after 2 days.');
  insert into public.ap_follow_ups (company_id, kind, vendor, due_on) values (cid, 'intake_check', 'Alpine Glass', '2026-12-09');
  insert into public.company_rules (company_id) values (cid);
  insert into public.vendor_rules (company_id, vendor, vendor_key, kind) values (cid, 'EAS Framing', 'eas framing', 'payroll');
  insert into public.vendor_aliases (company_id, alias, alias_key, vendor) values (cid, 'Rocky Mountain Finishes', 'rocky mountain finishes', 'Rocky Mountain Building Solutions');
  insert into public.ap_documents (company_id, doc_hash, message_id, connection_id, received_at, folder, file_name, sender, subject, kind, vendor, ref,
                                   invoice_date, amount_cents, pay_link, outcome)
  values (cid, repeat('a', 64), '<inv15@peak.test>', conn, '2026-12-05T18:00:00Z', 'inbox', 'INV-15.pdf', 'billing@peak.test', 'Invoice 15 from Peak Plumbing',
          'invoice', 'Peak Plumbing', '15', '2026-11-01', 125000, 'https://pay.intuit.com/abc', 'on_list');
  insert into public.ap_confirmations (company_id, vendor, invoice_ref, amount_cents, conf_date, message_id, folder)
  values (cid, 'Stone Ridge', 'INV-0015', 63750, '2026-12-01', '<conf@sr.test>', 'trash');
  insert into public.playbook_runs (company_id, playbook, idempotency_key, trigger, status, lock_expires_at, finished_at, counts, gaps, cost_cents, summary)
  values (cid, 'unpaid_bills', '2026-12-06', 'schedule', 'ok', now(), now(), '{"docs": 4}', array['Spam not checked'], 12, 'Done. Read 4 items.');
end $$;
grant execute on all functions in schema pg_temp to anon, authenticated, service_role;
set role service_role;
select pg_temp.allowed($q$select pg_temp.seed('f8c00000-0000-0000-0000-00000000000a', 'a')$q$, 'worker seeds company A');
select pg_temp.allowed($q$select pg_temp.seed('f8c00000-0000-0000-0000-00000000000b', 'b')$q$, 'worker seeds company B');
reset role;
-- a worker bug puts one of B's rows on A's draw card: answering it must still never touch B
update public.ap_cards set row_ids = row_ids || (select v from ids where k = 'bill_b')
 where company_id = 'f8c00000-0000-0000-0000-00000000000a' and key = 'k3';

-- snapshot of B's rows, compared at the end
create temp table b_before as
  select t, (xpath('/row/c/text()', query_to_xml(format('select count(*) as c from public.%I where company_id = %L', t, 'f8c00000-0000-0000-0000-00000000000b'), false, true, '')))[1]::text::bigint as n
    from tabs;

-- ===== who sees what (A's rows) =====
create function pg_temp.expect(who text, cid uuid, admin_e text, money_e text, server_e text) returns void language plpgsql as $$
declare r record; n bigint; e text;
begin
  for r in select * from pg_temp.tabs loop
    n := pg_temp.vis(r.t, cid);
    e := case r.grp when 'admin' then admin_e when 'money' then money_e else server_e end;
    if (e = 'some' and n <= 0) or (e = 'none' and n > 0) or (e = 'error' and n <> -1) then
      insert into pg_temp.failures values (format('%s on %s: expected %s, got %s', who, r.t, e, n));
    end if;
  end loop;
end $$;
grant execute on function pg_temp.expect(text, uuid, text, text, text) to anon, authenticated;
\set A '''f8c00000-0000-0000-0000-00000000000a'''
\set B '''f8c00000-0000-0000-0000-00000000000b'''
set role authenticated;
select pg_temp.login('f8a00000-0000-0000-0000-0000000000a1'); select pg_temp.expect('A owner', :A, 'some', 'some', 'error');
select pg_temp.login('f8a00000-0000-0000-0000-0000000000a2'); select pg_temp.expect('A admin', :A, 'some', 'some', 'error');
select pg_temp.login('f8a00000-0000-0000-0000-0000000000a3'); select pg_temp.expect('A office (no admin)', :A, 'none', 'some', 'error');
select pg_temp.login('f8a00000-0000-0000-0000-0000000000a4'); select pg_temp.expect('A field without money switch', :A, 'none', 'none', 'error');
select pg_temp.login('f8a00000-0000-0000-0000-0000000000a5'); select pg_temp.expect('A field with money switch', :A, 'none', 'some', 'error');
select pg_temp.login('f8b00000-0000-0000-0000-0000000000b1'); select pg_temp.expect('B owner reading A', :A, 'none', 'none', 'error');
select pg_temp.login('f8b00000-0000-0000-0000-0000000000b5'); select pg_temp.expect('B money field reading A', :A, 'none', 'none', 'error');
select pg_temp.login('f8a00000-0000-0000-0000-0000000000a1'); select pg_temp.expect('A owner reading B', :B, 'none', 'none', 'error');
select pg_temp.login('f8b00000-0000-0000-0000-0000000000b1'); select pg_temp.expect('B owner own rows', :B, 'some', 'some', 'error');
-- the token's Vault id is not readable by anyone, owners included
select pg_temp.login('f8a00000-0000-0000-0000-0000000000a1');
select pg_temp.blocked($q$select vault_secret_id from public.connections$q$, 'owner reads the vault secret id');
select pg_temp.blocked($q$select * from public.connections$q$, 'select * on connections includes the vault secret id');
-- no amounts reach staff without the switch: not even through a money table's aggregate
select pg_temp.login('f8a00000-0000-0000-0000-0000000000a4');
select pg_temp.check(coalesce((select sum(amount_cents) from public.ap_bills), 0) = 0, 'field without switch sums bill amounts');
select pg_temp.check(not exists (select 1 from public.company_rules), 'field without switch reads company rules');
reset role;
set role anon; select pg_temp.login(null); select pg_temp.expect('anon', :A, 'error', 'error', 'error'); reset role;

-- ===== cross-company writes: A's owner (admin + money) against B; B's own owner can't write directly either =====
create temp table attacks (t text primary key, ins text, upd text);
grant select on attacks to anon, authenticated;
insert into attacks
select t, format(ins, 'f8c00000-0000-0000-0000-00000000000b', (select v from ids where k = 'conn_b')), format(upd, 'f8c00000-0000-0000-0000-00000000000b')
  from (values
  ('connections', $$insert into public.connections (company_id, provider, account_label) values (%L, 'dropbox', 'x@x.test')$$, $$update public.connections set status = 'paused' where company_id = %L$$),
  ('connection_resources', $$insert into public.connection_resources (company_id, connection_id, kind, external_id) values (%L, %L, 'folder', '/attack')$$, $$update public.connection_resources set label = 'x' where company_id = %L$$),
  ('sync_cursors', $$insert into public.sync_cursors (company_id, connection_id, kind, cursor) values (%L, %L, 'files_cursor', 'c')$$, $$update public.sync_cursors set cursor = '1' where company_id = %L$$),
  ('sync_jobs', $$insert into public.sync_jobs (company_id, connection_id, kind) values (%L, %L, 'sweep')$$, $$update public.sync_jobs set status = 'dead' where company_id = %L$$),
  ('webhook_inbox', $$insert into public.webhook_inbox (company_id, connection_id, provider, event_id, event_type) values (%L, %L, 'gmail', 'attack-1', 'x')$$, $$update public.webhook_inbox set processed_at = now() where company_id = %L$$),
  ('connector_events', $$insert into public.connector_events (company_id, provider, event) values (%L, 'gmail', 'connected') -- %L$$, $$update public.connector_events set detail = 'x' where company_id = %L$$),
  ('ap_acct_bills', $$insert into public.ap_acct_bills (company_id, provider, ext_id, vendor, txn_date, total_cents, balance_cents, status, acct_created_at, acct_updated_at) values (%L, 'qbo', 'atk', 'V', '2026-12-01', 100, 100, 'open', now(), now()) -- %L$$, $$update public.ap_acct_bills set balance_cents = 0 where company_id = %L$$),
  ('ap_acct_payments', $$insert into public.ap_acct_payments (company_id, provider, ext_id, vendor, pay_date, amount_cents, status) values (%L, 'qbo', 'atk', 'V', '2026-12-01', 100, 'applied') -- %L$$, $$update public.ap_acct_payments set amount_cents = 1 where company_id = %L$$),
  ('ap_bills', $$insert into public.ap_bills (company_id, vendor, amount_cents, billing_status, project) values (%L, 'V', 100, 'Not billed', 'p') -- %L$$, $$update public.ap_bills set amount_cents = 1 where company_id = %L$$),
  ('ap_cards', $$insert into public.ap_cards (company_id, key, kind) values (%L, 'atk', 'new_bill') -- %L$$, $$update public.ap_cards set status = 'answered' where company_id = %L$$),
  ('ap_decisions', $$insert into public.ap_decisions (company_id, target, target_id, action, decided_by) values (%L, 'card', 'x', 'add', 'f8a00000-0000-0000-0000-0000000000a1') -- %L$$, $$update public.ap_decisions set action = 'x' where company_id = %L$$),
  ('ap_ignores', $$insert into public.ap_ignores (company_id, scope, vendor) values (%L, 'vendor', 'V') -- %L$$, $$update public.ap_ignores set undone_at = now() where company_id = %L$$),
  ('ap_chores', $$insert into public.ap_chores (company_id, key, kind, text) values (%L, 'atk', 'to_print', 't') -- %L$$, $$update public.ap_chores set status = 'fixed' where company_id = %L$$),
  ('ap_follow_ups', $$insert into public.ap_follow_ups (company_id, kind, due_on) values (%L, 'intake_check', '2026-12-10') -- %L$$, $$update public.ap_follow_ups set done_at = now() where company_id = %L$$),
  ('company_rules', $$insert into public.company_rules (company_id) values ('f8c00000-0000-0000-0000-00000000000c') -- %L %L$$, $$update public.company_rules set net_days = 1 where company_id = %L$$),
  ('vendor_rules', $$insert into public.vendor_rules (company_id, vendor, vendor_key, kind) values (%L, 'Atk', 'atk', 'excluded') -- %L$$, $$update public.vendor_rules set kind = 'excluded' where company_id = %L$$),
  ('vendor_aliases', $$insert into public.vendor_aliases (company_id, alias, alias_key, vendor) values (%L, 'Atk', 'atk', 'V') -- %L$$, $$update public.vendor_aliases set vendor = 'x' where company_id = %L$$),
  ('ap_documents', $$insert into public.ap_documents (company_id, doc_hash, message_id, received_at, folder, file_name, kind) values (%L, repeat('b', 64), '<atk@x>', now(), 'inbox', 'a.pdf', 'invoice') -- %L$$, $$update public.ap_documents set outcome = 'ignored' where company_id = %L$$),
  ('ap_confirmations', $$insert into public.ap_confirmations (company_id, vendor, conf_date, message_id, folder) values (%L, 'V', '2026-12-01', '<atk@x>', 'inbox') -- %L$$, $$update public.ap_confirmations set amount_cents = 1 where company_id = %L$$),
  ('playbook_runs', $$insert into public.playbook_runs (company_id, playbook, trigger, lock_expires_at, status) values (%L, 'atk', 'run_now', now(), 'ok') -- %L$$, $$update public.playbook_runs set status = 'failed' where company_id = %L$$)
  ) x (t, ins, upd);
select pg_temp.check((select count(*) from attacks) = (select count(*) from tabs), 'an attack is missing for a table');
-- positive controls: every attack statement works for the superuser (so a refusal below is the wall, not a typo)
select pg_temp.valid(ins, 'insert ' || t) from attacks;
-- (ap_decisions and connector_events refuse every update, the superuser's too: their update attacks need no control)
select pg_temp.valid(upd, 'update ' || t) from attacks where t not in ('ap_decisions', 'connector_events');
select pg_temp.valid(format('delete from public.%I where company_id = %L', t, 'f8c00000-0000-0000-0000-00000000000b'), 'delete ' || t) from attacks;

create function pg_temp.attack_all(who text) returns void language plpgsql as $$
declare r record;
begin
  for r in select * from pg_temp.attacks loop
    perform pg_temp.denied(r.ins, who || ' inserts into B: ' || r.t);
    perform pg_temp.denied(r.upd, who || ' updates B: ' || r.t);
    perform pg_temp.denied(format('delete from public.%I where company_id = %L', r.t, 'f8c00000-0000-0000-0000-00000000000b'), who || ' deletes B: ' || r.t);
  end loop;
end $$;
grant execute on function pg_temp.attack_all(text) to anon, authenticated;
set role authenticated;
select pg_temp.login('f8a00000-0000-0000-0000-0000000000a1'); select pg_temp.attack_all('A owner');
select pg_temp.login('f8a00000-0000-0000-0000-0000000000a5'); select pg_temp.attack_all('A money field');
reset role;
set role anon; select pg_temp.login(null); select pg_temp.attack_all('anon'); reset role;
-- B's own owner: only connection_resources may be written directly; everything else goes through the worker/functions
create function pg_temp.direct_writes(who text) returns void language plpgsql as $$
declare r record;
begin
  for r in select * from pg_temp.attacks where t not in ('connection_resources', 'company_rules') loop
    perform pg_temp.denied(r.ins, who || ' writes directly: insert ' || r.t);
    perform pg_temp.denied(r.upd, who || ' writes directly: update ' || r.t);
    perform pg_temp.denied(format('delete from public.%I where company_id = %L', r.t, 'f8c00000-0000-0000-0000-00000000000b'), who || ' writes directly: delete ' || r.t);
  end loop;
end $$;
grant execute on function pg_temp.direct_writes(text) to authenticated;
set role authenticated;
select pg_temp.login('f8b00000-0000-0000-0000-0000000000b1'); select pg_temp.direct_writes('B owner');
select pg_temp.denied($q$insert into public.company_rules (company_id) values ('f8c00000-0000-0000-0000-00000000000b') on conflict do nothing$q$, 'B owner inserts rules directly');
select pg_temp.denied($q$update public.company_rules set net_days = 1$q$, 'B owner updates rules directly');
reset role;

-- connection resources: owner/admin of the same company only; can't point at another company's connection or move a row
set role authenticated;
select pg_temp.login('f8a00000-0000-0000-0000-0000000000a2');
select pg_temp.allowed(format($q$insert into public.connection_resources (company_id, connection_id, kind, external_id, label) values ('f8c00000-0000-0000-0000-00000000000a', %L, 'folder', '/Jobs/306', 'Jobs')$q$, (select v from ids where k = 'conn_a')), 'A admin links a folder');
select pg_temp.check((select created_by from public.connection_resources where external_id = '/Jobs/306') = 'f8a00000-0000-0000-0000-0000000000a2', 'created_by not set to the admin');
select pg_temp.blocked(format($q$insert into public.connection_resources (company_id, connection_id, kind, external_id, created_by) values ('f8c00000-0000-0000-0000-00000000000a', %L, 'folder', '/spoof', 'f8a00000-0000-0000-0000-0000000000a1')$q$, (select v from ids where k = 'conn_a')), 'A admin spoofs created_by');
select pg_temp.blocked(format($q$insert into public.connection_resources (company_id, connection_id, kind, external_id) values ('f8c00000-0000-0000-0000-00000000000a', %L, 'folder', '/steal')$q$, (select v from ids where k = 'conn_b')), 'A admin links B''s connection');
select pg_temp.blocked($q$update public.connection_resources set company_id = 'f8c00000-0000-0000-0000-00000000000b' where external_id = '/Jobs/306'$q$, 'A admin moves a resource to B');
select pg_temp.allowed($q$update public.connection_resources set label = 'Job folders' where external_id = '/Jobs/306'$q$, 'A admin renames a resource');
select pg_temp.login('f8a00000-0000-0000-0000-0000000000a3');
select pg_temp.denied(format($q$insert into public.connection_resources (company_id, connection_id, kind, external_id) values ('f8c00000-0000-0000-0000-00000000000a', %L, 'folder', '/office')$q$, (select v from ids where k = 'conn_a')), 'A office (not admin) links a folder');
select pg_temp.denied($q$delete from public.connection_resources where external_id = '/Jobs/306'$q$, 'A office removes a resource');
select pg_temp.login('f8a00000-0000-0000-0000-0000000000a2');
select pg_temp.allowed($q$delete from public.connection_resources where external_id = '/Jobs/306'$q$, 'A admin removes a resource');
reset role;

-- ===== card answers and other people's writes (functions) =====
create function pg_temp.card(cid uuid, k text) returns uuid language sql as $$ select id from public.ap_cards where company_id = cid and key = k $$;
grant execute on function pg_temp.card(uuid, text) to anon, authenticated;
reset role;
insert into ids select 'k1', pg_temp.card(:A, 'k1');
insert into ids select 'k2', pg_temp.card(:A, 'k2');
insert into ids select 'k3', pg_temp.card(:A, 'k3');
insert into ids select 'k4', pg_temp.card(:A, 'k4');
insert into ids select 'ignore_a', id from public.ap_ignores where company_id = :A;
insert into ids select 'chore_a', id from public.ap_chores where company_id = :A;
insert into ids select 'vrule_a', id from public.vendor_rules where company_id = :A;
insert into ids select 'alias_a', id from public.vendor_aliases where company_id = :A;

create function pg_temp.fn_attacks(who text) returns void language plpgsql as $$
begin
  perform pg_temp.blocked(format($q$select public.ap_card_answer(%L, 'add', '306 N Willow', 'Not billed')$q$, (select v from pg_temp.ids where k = 'k1')), who || ': answers A card');
  perform pg_temp.blocked(format($q$select public.ap_bill_edit(%L, null, 'Funded')$q$, (select v from pg_temp.ids where k = 'bill_a')), who || ': edits A bill');
  perform pg_temp.blocked(format($q$select public.ap_unignore(%L)$q$, (select v from pg_temp.ids where k = 'ignore_a')), who || ': un-ignores in A');
  perform pg_temp.blocked(format($q$select public.ap_chore_mark(%L, 'fixed')$q$, (select v from pg_temp.ids where k = 'chore_a')), who || ': marks A chore');
  perform pg_temp.blocked($q$select public.ap_rules_save('f8c00000-0000-0000-0000-00000000000a', '{"net_days": 1}')$q$, who || ': saves A rules');
  perform pg_temp.blocked($q$select public.ap_vendor_rule_save('f8c00000-0000-0000-0000-00000000000a', 'Peak Plumbing', 'excluded')$q$, who || ': adds A vendor rule');
  perform pg_temp.blocked(format($q$select public.ap_vendor_rule_delete(%L)$q$, (select v from pg_temp.ids where k = 'vrule_a')), who || ': deletes A vendor rule');
  perform pg_temp.blocked($q$select public.ap_vendor_alias_save('f8c00000-0000-0000-0000-00000000000a', 'Peak', 'Peak Plumbing')$q$, who || ': adds A alias');
  perform pg_temp.blocked(format($q$select public.ap_vendor_alias_delete(%L)$q$, (select v from pg_temp.ids where k = 'alias_a')), who || ': deletes A alias');
  perform pg_temp.blocked($q$select public.playbook_run_start('f8c00000-0000-0000-0000-00000000000a', 'unpaid_bills', null, 'run_now')$q$, who || ': starts a run');
  perform pg_temp.blocked($q$select public.playbooks_retention()$q$, who || ': runs retention');
end $$;
grant execute on function pg_temp.fn_attacks(text) to anon, authenticated;
set role authenticated;
select pg_temp.login('f8a00000-0000-0000-0000-0000000000a4'); select pg_temp.fn_attacks('A field without money switch');
select pg_temp.login('f8b00000-0000-0000-0000-0000000000b1'); select pg_temp.fn_attacks('B owner');
select pg_temp.login('f8b00000-0000-0000-0000-0000000000b5'); select pg_temp.fn_attacks('B money field');
reset role;
set role anon; select pg_temp.login(null); select pg_temp.fn_attacks('anon'); reset role;
-- owners with the money rights still can't run the worker's functions
set role authenticated; select pg_temp.login('f8a00000-0000-0000-0000-0000000000a1');
select pg_temp.blocked($q$select public.playbook_run_start('f8c00000-0000-0000-0000-00000000000a', 'unpaid_bills', null, 'run_now')$q$, 'A owner starts a run directly');
select pg_temp.blocked($q$select public.playbooks_retention()$q$, 'A owner runs retention');
reset role;

-- A field with the money switch decides
set role authenticated; select pg_temp.login('f8a00000-0000-0000-0000-0000000000a5');
select pg_temp.blocked(format($q$select public.ap_card_answer(%L, 'add', '306 N Willow', 'Bogus status')$q$, (select v from ids where k = 'k1')), 'add with an unknown billing status');
select pg_temp.blocked(format($q$select public.ap_card_answer(%L, 'add', '', 'Not billed')$q$, (select v from ids where k = 'k1')), 'add without a project');
select pg_temp.blocked(format($q$select public.ap_card_answer(%L, 'add', '306 N Willow', 'Not billed', 'pay to card 4111 1111 1111 1111')$q$, (select v from ids where k = 'k1')), 'note with a card number');
select pg_temp.blocked(format($q$select public.ap_card_answer(%L, 'paid_remove')$q$, (select v from ids where k = 'k1')), 'wrong answer for the card kind');
select pg_temp.blocked(format($q$select public.ap_card_answer(%L, null)$q$, (select v from ids where k = 'k1')), 'empty answer');
select pg_temp.allowed(format($q$select public.ap_card_answer(%L, 'add', '306 N Willow', 'Not billed', 'checked')$q$, (select v from ids where k = 'k1')), 'money field adds a bill');
select pg_temp.blocked(format($q$select public.ap_card_answer(%L, 'add', '306 N Willow', 'Not billed')$q$, (select v from ids where k = 'k1')), 'double tap adds twice');
select pg_temp.allowed(format($q$select public.ap_card_answer(%L, 'keep_quiet')$q$, (select v from ids where k = 'k2')), 'keep and stop asking');
select pg_temp.allowed(format($q$select public.ap_card_answer(%L, 'mark_funded')$q$, (select v from ids where k = 'k3')), 'mark draw funded');
select pg_temp.allowed(format($q$select public.ap_card_answer(%L, 'ignore_vendor')$q$, (select v from ids where k = 'k4')), 'always ignore vendor');
select pg_temp.allowed(format($q$select public.ap_chore_mark(%L, 'fixed')$q$, (select v from ids where k = 'chore_a')), 'mark chore fixed');
select pg_temp.allowed(format($q$select public.ap_unignore(%L)$q$, (select v from ids where k = 'ignore_a')), 'un-ignore');
select pg_temp.allowed($q$select public.ap_vendor_alias_save('f8c00000-0000-0000-0000-00000000000a', 'Alpine Lumber', 'Builders First Source')$q$, 'add alias');
select pg_temp.blocked($q$select public.ap_vendor_alias_save('f8c00000-0000-0000-0000-00000000000a', 'Peak Plumbing, LLC', 'PEAK PLUMBING')$q$, 'alias to itself');
select pg_temp.allowed($q$select public.ap_vendor_rule_save('f8c00000-0000-0000-0000-00000000000a', 'Builders First Source', 'statement', 'current')$q$, 'statement vendor rule');
select pg_temp.blocked($q$select public.ap_vendor_rule_save('f8c00000-0000-0000-0000-00000000000a', 'X', 'sub')$q$, 'unknown vendor rule kind');
select pg_temp.blocked(format($q$update public.ap_bills set amount_cents = 1 where id = %L$q$, (select v from ids where k = 'bill_a')), 'money field changes an amount directly');
reset role;
select pg_temp.check((select count(*) from public.ap_bills where company_id = :A and vendor = 'Stone Ridge' and project = '306 N Willow'
                        and added_by = 'f8a00000-0000-0000-0000-0000000000a5' and amount_cents = 63750) = 1, 'added bill missing or wrong');
select pg_temp.check((select status from public.ap_cards where id = (select v from ids where k = 'k1')) = 'answered', 'card not answered');
select pg_temp.check((select status = 'suppressed' and suppressed_sig = 'sig-1656' from public.ap_cards where id = (select v from ids where k = 'k2')), 'keep quiet not stored');
select pg_temp.check((select billing_status from public.ap_bills where id = (select v from ids where k = 'bill_a')) = 'Funded', 'draw funded did not restatus A''s row');
select pg_temp.check((select billing_status from public.ap_bills where id = (select v from ids where k = 'bill_b')) = 'Not billed', 'draw card changed company B''s row');
select pg_temp.check(exists (select 1 from public.ap_ignores where company_id = :A and scope = 'vendor' and vendor = 'Alpine Glass' and created_by = 'f8a00000-0000-0000-0000-0000000000a5'), 'vendor ignore missing');
select pg_temp.check((select count(*) from public.ap_decisions where company_id = :A and decided_by = 'f8a00000-0000-0000-0000-0000000000a5' and decided_by_name = 'Mia Money') = 8, 'every tap logged with who');
select pg_temp.check(not exists (select 1 from public.ap_decisions where company_id = :B and decided_by <> '00000000-0000-0000-0000-000000000000'), 'B got a decision row');
-- decisions and connector events are append-only, even for the worker
set role service_role;
select pg_temp.blocked($q$update public.ap_decisions set action = 'edit'$q$, 'worker rewrites a decision');
select pg_temp.blocked($q$update public.connector_events set detail = 'x'$q$, 'worker rewrites the connector audit');
reset role;

-- company rules: due_from defaults to 'received' (owner 2026-12-07), only listed keys and values
select pg_temp.check((select due_from = 'received' and net_days = 30 from public.company_rules where company_id = :B), 'default rules are not net 30 from received');
set role authenticated; select pg_temp.login('f8a00000-0000-0000-0000-0000000000a3');
select pg_temp.allowed($q$select public.ap_rules_save('f8c00000-0000-0000-0000-00000000000a', '{"due_from": "invoice", "aging_as_of": "2026-10-16"}')$q$, 'office saves rules');
select pg_temp.blocked($q$select public.ap_rules_save('f8c00000-0000-0000-0000-00000000000a', '{"due_from": "printed"}')$q$, 'due_from outside the list');
select pg_temp.blocked($q$select public.ap_rules_save('f8c00000-0000-0000-0000-00000000000a', '{"updated_by": "f8a00000-0000-0000-0000-0000000000a1"}')$q$, 'unknown rule key');
select pg_temp.blocked($q$select public.ap_rules_save('f8c00000-0000-0000-0000-00000000000a', '{"net_days": 9999}')$q$, 'absurd net days');
select pg_temp.blocked($q$select public.ap_rules_save('f8c00000-0000-0000-0000-00000000000a', '{"time_zone": "Mars/Olympus"}')$q$, 'unknown time zone');
reset role;
select pg_temp.check((select due_from = 'invoice' and aging_as_of = '2026-10-16' and updated_by = 'f8a00000-0000-0000-0000-0000000000a3' from public.company_rules where company_id = :A), 'rules not saved');

-- ===== run lock: one live run per company + playbook; double fire is a no-op; stale lock taken over =====
set role service_role;
insert into ids select 'r1', public.playbook_run_start(:A, 'unpaid_bills', '2026-12-07', 'schedule');
select pg_temp.check((select v from ids where k = 'r1') is not null, 'first run did not start');
select pg_temp.check(public.playbook_run_start(:A, 'unpaid_bills', '2026-12-07', 'schedule') is null, 'double fire started a second run');
select pg_temp.check(public.playbook_run_start(:A, 'unpaid_bills', null, 'run_now') is null, 'Run now started while a run is live');
select pg_temp.check(public.playbook_run_start(:B, 'unpaid_bills', '2026-12-07', 'schedule') is not null, 'B blocked by A''s lock');
select pg_temp.check(public.playbook_run_start(:A, 'plans', null, 'run_now') is not null, 'another playbook blocked by the lock');
select pg_temp.blocked($q$insert into public.playbook_runs (company_id, playbook, trigger, lock_expires_at) values ('f8c00000-0000-0000-0000-00000000000a', 'unpaid_bills', 'run_now', now() + interval '1 hour')$q$, 'second live run inserted directly');
select pg_temp.check(public.playbook_run_finish((select v from ids where k = 'r1'), 'ok', now() - interval '1 day', now(), '{"docs": 3}', '{}', 40, 'Done. Read 3 items.'), 'finish failed');
select pg_temp.check(public.playbook_run_start(:A, 'unpaid_bills', '2026-12-07', 'retry') is null, 'same scheduled run ran twice after finishing');
insert into ids select 'r4', public.playbook_run_start(:A, 'unpaid_bills', null, 'run_now');
select pg_temp.check((select v from ids where k = 'r4') is not null, 'Run now after finish did not start');
reset role;
update public.playbook_runs set lock_expires_at = now() - interval '1 minute' where id = (select v from ids where k = 'r4');   -- crashed
set role service_role;
insert into ids select 'r5', public.playbook_run_start(:A, 'unpaid_bills', '2026-12-08', 'schedule');
select pg_temp.check((select v from ids where k = 'r5') is not null, 'stale lock not taken over');
select pg_temp.check((select status from public.playbook_runs where id = (select v from ids where k = 'r4')) = 'timed_out', 'stale run not marked timed out');
select pg_temp.check(not public.playbook_run_finish((select v from ids where k = 'r4'), 'ok', null, null, null, null, 0, ''), 'timed-out run overwrote its result');
select pg_temp.blocked($q$select public.playbook_run_finish(gen_random_uuid(), 'running', null, null, null, null, 0, '')$q$, 'finish with a bad status');
reset role;

-- ===== never stored: C3 numbers, tokens, unsafe links, bodies (backstop CHECKs; the worker masks first) =====
create function pg_temp.pay(memo text) returns text language sql as $$
  select format($q$insert into public.ap_acct_payments (company_id, provider, ext_id, vendor, pay_date, amount_cents, status, memo) values ('f8c00000-0000-0000-0000-00000000000a', 'qbo', %L, 'V', '2026-12-01', 1, 'applied', %L)$q$, md5(memo), memo) $$;
create function pg_temp.bill_link(l text) returns text language sql as $$
  select format($q$insert into public.ap_bills (company_id, vendor, amount_cents, billing_status, project, pay_link) values ('f8c00000-0000-0000-0000-00000000000a', 'V', 1, 'Not billed', 'p', %L)$q$, l) $$;
set role service_role;
select pg_temp.blocked(pg_temp.pay('card 4111 1111 1111 1111'), 'card number in a memo');
select pg_temp.blocked(pg_temp.pay('4111-1111-1111-1111'), 'bare card number in a memo');
select pg_temp.blocked(pg_temp.pay('Routing: 102000021 Account: 12345678'), 'routing + account in a memo');
select pg_temp.blocked(pg_temp.pay('wire 026009593'), 'stand-alone routing number in a memo');
select pg_temp.blocked(pg_temp.pay('Acct No. 000123456789'), 'account number after a label');
select pg_temp.blocked(pg_temp.pay('SSN 123-45-6789'), 'SSN in a memo');
select pg_temp.blocked(pg_temp.pay('EIN 12-3456789'), 'EIN in a memo');
select pg_temp.blocked(pg_temp.pay('IBAN GB82 WEST 1234 5698 7654 32'), 'IBAN in a memo');
select pg_temp.allowed(pg_temp.pay('Invoice #10023 total $1,250.00, PO 4471, check 1656'), 'ordinary memo refused');
select pg_temp.allowed(pg_temp.pay('Account: Ultra Builders' || chr(10) || 'Invoice 10023'), 'account word then invoice number refused');
select pg_temp.allowed(pg_temp.pay('ACH to ****0021, account ****5678'), 'masked memo refused');
select pg_temp.blocked(format($q$insert into public.ap_acct_payments (company_id, provider, ext_id, vendor, pay_date, amount_cents, status, bank_account_ext_id) values ('f8c00000-0000-0000-0000-00000000000a', 'qbo', 'ba1', 'V', '2026-12-01', 1, 'applied', '000123456789')$q$), 'bank account number as account id');
select pg_temp.allowed(format($q$insert into public.ap_acct_payments (company_id, provider, ext_id, vendor, pay_date, amount_cents, status, bank_account_ext_id) values ('f8c00000-0000-0000-0000-00000000000a', 'xero', 'ba2', 'V', '2026-12-01', 1, 'applied', '0f8b6a2e-1c3d-4e5f-9a8b-7c6d5e4f3a2b')$q$), 'Xero account GUID refused');
select pg_temp.blocked(pg_temp.bill_link('javascript:alert(1)'), 'javascript: pay link');
select pg_temp.blocked(pg_temp.bill_link('http://pay.example.com/x'), 'http pay link');
select pg_temp.blocked(pg_temp.bill_link('https://bank.com@evil.com/x'), 'user@host pay link');
select pg_temp.blocked(pg_temp.bill_link('https://203.0.113.7/pay'), 'IP address pay link');
select pg_temp.blocked(pg_temp.bill_link('https://pay.example.com/a b'), 'pay link with a space');
select pg_temp.allowed(pg_temp.bill_link('https://connect.intuit.com/pay/abc?x=1'), 'real pay link refused');
select pg_temp.blocked(format($q$insert into public.ap_bills (company_id, vendor, amount_cents, billing_status, project) values ('f8c00000-0000-0000-0000-00000000000a', 'V', 999999999999999, 'Not billed', 'p')$q$), 'absurd amount');
select pg_temp.blocked($q$insert into public.connections (company_id, provider, account_label) values ('f8c00000-0000-0000-0000-00000000000a', 'gdrive', 'ya29.a0AfH6SMBx-token')$q$, 'access token as account label');
select pg_temp.blocked($q$insert into public.connections (company_id, provider, account_label, last_error) values ('f8c00000-0000-0000-0000-00000000000a', 'gdrive', 'x@x.test', 'refresh failed: 1//0gAbCdEfGhIjKlMnOp')$q$, 'refresh token in an error');
select pg_temp.blocked(format($q$insert into public.connections (company_id, provider, account_label, last_error) values ('f8c00000-0000-0000-0000-00000000000a', 'gdrive', 'y@x.test', %L)$q$, 'bad: ' || repeat('Ab9_', 20)), 'long opaque secret in an error');
select pg_temp.blocked($q$insert into public.connections (company_id, provider, account_label) values ('f8c00000-0000-0000-0000-00000000000a', 'smtp', 'x@x.test')$q$, 'unknown provider');
select pg_temp.blocked($q$insert into public.connections (company_id, provider, account_label, capabilities) values ('f8c00000-0000-0000-0000-00000000000a', 'gdrive', 'z@x.test', array['mail.send'])$q$, 'unknown capability');
select pg_temp.blocked(format($q$insert into public.ap_documents (company_id, doc_hash, message_id, received_at, folder, file_name, kind, subject) values ('f8c00000-0000-0000-0000-00000000000a', %L, '<s@x>', now(), 'inbox', 'w9.pdf', 'other', 'W-9 SSN 123-45-6789')$q$, repeat('c', 64)), 'SSN in an email subject');
select pg_temp.blocked(format($q$insert into public.ap_documents (company_id, doc_hash, message_id, received_at, folder, file_name, kind) values ('f8c00000-0000-0000-0000-00000000000a', 'not-a-hash', '<s@x>', now(), 'inbox', 'a.pdf', 'other')$q$), 'document id that is not a file hash');
reset role;
-- no column can hold a token, a mail/file body, a password or a bank number
select pg_temp.check(not exists (
  select 1 from information_schema.columns c join tabs on tabs.t = c.table_name
   where c.table_schema = 'public'
     and c.column_name ~ '(^|_)(token|secret|password|body|payload|content|routing|account_number|card_number|ssn|tin|pdf|html)(_|$)'
     and c.column_name <> 'vault_secret_id'), 'a new table has a column for tokens, bodies or bank numbers');

-- ===== B untouched by every attack =====
select pg_temp.check(b.n + case when b.t = 'playbook_runs' then 1 else 0 end   -- B's own scheduled run started in the lock test
                       = (xpath('/row/c/text()', query_to_xml(format('select count(*) as c from public.%I where company_id = %L', b.t, 'f8c00000-0000-0000-0000-00000000000b'), false, true, '')))[1]::text::bigint,
                     'B row count changed: ' || b.t) from b_before b;

-- ===== retention (worker, daily) =====
set role service_role;
insert into public.webhook_inbox (company_id, connection_id, provider, event_id, event_type, received_at)
  values (:A, (select v from ids where k = 'conn_a'), 'gmail', 'old-evt', 'history', now() - interval '15 days');
insert into public.ap_acct_bills (company_id, provider, ext_id, vendor, txn_date, total_cents, balance_cents, status, acct_created_at, acct_updated_at) values
  (:A, 'qbo', 'old-paid', 'V', current_date - 401, 100, 0, 'paid', now(), now()),
  (:A, 'qbo', 'old-open', 'V', current_date - 401, 100, 100, 'open', now(), now());
insert into public.playbook_runs (company_id, playbook, trigger, status, started_at, lock_expires_at) values (:A, 'old', 'schedule', 'ok', now() - interval '401 days', now());
insert into public.ap_decisions (company_id, target, target_id, action, decided_by, decided_at) values
  (:A, 'card', 'old', 'add', 'f8a00000-0000-0000-0000-0000000000a1', now() - interval '7 years 1 day'),
  (:A, 'card', 'recent', 'add', 'f8a00000-0000-0000-0000-0000000000a1', now() - interval '6 years');
insert into public.connector_events (company_id, provider, event, at) values (:A, 'gmail', 'refreshed', now() - interval '7 years 1 day');
insert into public.ap_bills (company_id, vendor, amount_cents, billing_status, project, removed_at, removed_reason) values
  (:A, 'Old Paid', 1, 'Paid', 'p', now() - interval '7 years 1 day', 'paid'), (:A, 'Recent Paid', 1, 'Paid', 'p', now() - interval '1 year', 'paid');
select pg_temp.allowed($q$select public.playbooks_retention()$q$, 'retention run');
reset role;
select pg_temp.check(not exists (select 1 from public.webhook_inbox where event_id = 'old-evt'), 'webhook inbox kept past 14 days');
select pg_temp.check(not exists (select 1 from public.ap_acct_bills where ext_id = 'old-paid'), 'paid mirror bill kept past 400 days');
select pg_temp.check(exists (select 1 from public.ap_acct_bills where ext_id = 'old-open'), 'open mirror bill deleted');
select pg_temp.check(not exists (select 1 from public.playbook_runs where playbook = 'old'), 'run log kept past 400 days');
select pg_temp.check(not exists (select 1 from public.ap_decisions where target_id = 'old') and exists (select 1 from public.ap_decisions where target_id = 'recent'), 'decisions retention wrong');
select pg_temp.check(not exists (select 1 from public.connector_events where at < now() - interval '7 years'), 'connector audit kept past 7 years');
select pg_temp.check(not exists (select 1 from public.ap_bills where vendor = 'Old Paid') and exists (select 1 from public.ap_bills where vendor = 'Recent Paid'), 'list rows retention wrong');
select pg_temp.check(exists (select 1 from public.ap_bills where id = (select v from ids where k = 'bill_b')), 'retention removed an open list row');

-- ===== disconnect: Vault secret deleted, linked rows gone, audit kept =====
create schema if not exists vault;
create table if not exists vault.secrets (id uuid primary key, secret text);
insert into vault.secrets (id, secret) select vault_secret_id, 'stand-in' from public.connections where id = (select v from ids where k = 'conn_a');
set role service_role;
select pg_temp.allowed(format('delete from public.connections where id = %L', (select v from ids where k = 'conn_a')), 'worker disconnects');
reset role;
select pg_temp.check(not exists (select 1 from vault.secrets), 'Vault secret kept after disconnect');
select pg_temp.check(not exists (select 1 from public.sync_cursors where company_id = :A) and not exists (select 1 from public.sync_jobs where company_id = :A)
                     and not exists (select 1 from public.webhook_inbox where company_id = :A) and not exists (select 1 from public.connection_resources where connection_id = (select v from ids where k = 'conn_a')),
                     'linked rows kept after disconnect');
select pg_temp.check(exists (select 1 from public.connector_events where company_id = :A and event = 'connected'), 'audit deleted with the connection');
select pg_temp.check(exists (select 1 from public.sync_cursors where company_id = :B), 'disconnect in A touched B');
drop table vault.secrets; drop schema vault;

\o
select case when count(*) = 0 then 'ALL PLAYBOOK + CONNECTION TESTS PASSED' else 'FAILED: ' || string_agg(why, '; ') end from pg_temp.failures;
do $$ begin if exists (select 1 from pg_temp.failures) then raise exception 'playbook + connection tests failed'; end if; end $$;
