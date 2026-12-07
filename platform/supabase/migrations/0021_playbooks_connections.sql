-- 0021: Built-in playbooks and tool connections (DATA-MAP §8o, APPROVED by owner 2026-12-07).
-- Plans: docs/adr/plan-playbooks.md, spec-connectors.md §3, spec-playbook-unpaid-bills.md §9.
-- NOT DEPLOYED. Nothing here talks to Gmail, QuickBooks or any other tool; the worker (Edge Function, service role)
-- that fills these tables is a later step.
--
-- Who can do what (enforced below with RLS, grants and security-definer functions; attack tests in
-- supabase/tests/playbooks.sql):
--   * Tool connections (connections, connection_resources, connector_events): owner/admin only. The token is NEVER in
--     a table: connections.vault_secret_id points at a Supabase Vault secret, and nobody can read even that id
--     through the API (column grant). Written by the server worker / OAuth callback; owner/admin pick resources.
--   * Server-only (sync_cursors, sync_jobs, webhook_inbox): no grants and no policies for any user. Service role only.
--   * Anything with amounts or vendor money detail (ap_*, company_rules, vendor_rules, vendor_aliases): people who can
--     handle money = owner/admin/office or a team member with the money switch (private.can_money, 0009). Staff
--     without it get no rows at all, so they never see amounts. People change things only through the ap_* functions
--     below, and every change is logged in ap_decisions (who/when, immutable). The worker writes the rest.
--   * Run log (playbook_runs): owner/admin read; worker writes; one live run per company + playbook.
-- Every table: company_id, RLS on, anon gets nothing. Money is integer cents.
-- Never stored: tokens, mail bodies, file contents, signed PDFs, bank/routing/card numbers, SSNs/EINs.
--   The worker masks text with maskC3 (functions/assistant/mask.ts) before writing; the CHECKs below (private.no_c3,
--   private.no_secret) are the backstop and refuse the row if something slipped through.

-- ---------- helpers ----------
-- US routing number: valid prefix and ABA checksum (same rule as mask.ts isRouting).
create or replace function private.is_routing(d text)
returns boolean language plpgsql immutable set search_path = '' as $$
declare p int; n int[];
begin
  if d is null or d !~ '^[0-9]{9}$' then return false; end if;
  p := substr(d, 1, 2)::int;
  if not ((p between 0 and 12) or (p between 21 and 32) or (p between 61 and 72) or p = 80) then return false; end if;
  n := array(select substr(d, i, 1)::int from generate_series(1, 9) i);
  return (3 * (n[1] + n[4] + n[7]) + 7 * (n[2] + n[5] + n[8]) + (n[3] + n[6] + n[9])) % 10 = 0;
end $$;

-- True when text carries no C3 number: SSN / EIN shapes, 13–19 digit runs (cards, long account numbers), a number
-- after a banking or tax word, an IBAN, or a 9-digit routing number. Same shapes maskC3 hides, so masked text passes.
create or replace function private.no_c3(t text)
returns boolean language plpgsql immutable set search_path = '' as $$
declare m text;
begin
  if t is null then return true; end if;
  if t ~ '\m[0-9]{3}-[0-9]{2}-[0-9]{4}\M' or t ~ '\m[0-9]{2}-[0-9]{7}\M' then return false; end if;
  if t ~ '\m[0-9](?:[ -]?[0-9]){12,18}\M' then return false; end if;
  if t ~* '\m(?:routing|rtn|aba|transit|account(?:\s*(?:no|num|number|#))?|acct|a/c|dda|iban|swift|bic|beneficiary|ssn|social security|ein|tin|tax ?id|taxpayer|federal tax|fein|wire to|ach to|ach)(?![a-z])(?:(?!\m(?:invoice|inv|po|ref|order|job|check|ck)\M)[^0-9]){0,60}[0-9][0-9 .-]{3,34}[0-9]' then
    return false;
  end if;
  if t ~ '\m[A-Z]{2}[0-9]{2}(?: ?[A-Z0-9]{4}){3,7}' then return false; end if;
  for m in select (regexp_matches(t, '\m([0-9]{9})\M', 'g'))[1] loop
    if private.is_routing(m) then return false; end if;
  end loop;
  return true;
end $$;

-- Invoice / check numbers: vendors' own spelling is kept (9-digit invoice numbers are normal), but never a card-length
-- run or an SSN shape.
create or replace function private.ref_ok(t text)
returns boolean language sql immutable set search_path = '' as $$
  select t is null or (char_length(t) <= 60 and t !~ '[0-9](?:[ -]?[0-9]){12,18}' and t !~ '\m[0-9]{3}-[0-9]{2}-[0-9]{4}\M')
$$;

-- True when text doesn't look like a credential (OAuth access/refresh tokens, JWTs, API keys, long opaque strings).
create or replace function private.no_secret(t text)
returns boolean language sql immutable set search_path = '' as $$
  select t is null or (t !~ '(ya29\.|1//0|eyJ[A-Za-z0-9_-]{10,}|xox[abprs]-|sk-[A-Za-z0-9]|ghp_|gho_|EwB[A-Za-z0-9]|Bearer\s+[A-Za-z0-9])'
                       and t !~ '[A-Za-z0-9_+/=-]{64,}')
$$;

create or replace function private.text_list_ok(a text[], maxn int, maxlen int)
returns boolean language sql immutable set search_path = '' as $$
  select a is null or (cardinality(a) <= maxn
                       and not exists (select 1 from unnest(a) x where x is null or char_length(x) > maxlen or not private.no_c3(x)))
$$;

-- Pay links: https only, a plain host name (no user@host, no IP address), no spaces. links.ts decides trust first.
create or replace function private.safe_link(t text)
returns boolean language sql immutable set search_path = '' as $$
  select t is null or (char_length(t) <= 2000
                       and t ~ '^https://[A-Za-z0-9.-]+\.[A-Za-z]{2,}(:[0-9]{1,5})?([/?#]|$)'
                       and t !~ '[[:space:][:cntrl:]]'
                       and t !~ '^https://[0-9.]+([/?#:]|$)')
$$;

create or replace function private.money_ok(c bigint)
returns boolean language sql immutable set search_path = '' as $$
  select c is null or c between -100000000000 and 100000000000   -- ± $1 billion
$$;

-- Same as text.ts vendorKey, minus accent folding: "Peak Plumbing, LLC" = "PEAK PLUMBING".
create or replace function private.vendor_key(t text)
returns text language sql immutable set search_path = '' as $$
  select trim(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(
           lower(coalesce(t, '')), '&', ' and ', 'g'),
           '\mcompany\M', 'co', 'g'),
           '\m(llc|l\.l\.c|inc|incorporated|corp|corporation|ltd|pllc|lp|llp)\M\.?', ' ', 'g'),
           '[^a-z0-9]+', ' ', 'g'),
           '\mthe\M', ' ', 'g'))
$$;

create or replace function private.refuse_change()
returns trigger language plpgsql set search_path = '' as $$
begin raise exception 'This record can''t be changed' using errcode = '42501'; end $$;

-- ======================================================================================================
-- Tool connections (spec-connectors §3)
-- ======================================================================================================
create table public.connections (
  id                      uuid primary key default gen_random_uuid(),
  company_id              uuid not null references public.companies (id) on delete cascade,
  provider                text not null check (provider in ('gmail', 'outlook', 'forwarding', 'qbo', 'xero', 'dropbox', 'gdrive',
                            'onedrive', 'gcal', 'outlook_cal', 'notion', 'slack', 'teams', 'docusign', 'dropbox_sign', 'acrobat_sign',
                            'twilio', 'companycam', 'airtable', 'box')),
  account_label           text not null check (char_length(account_label) between 1 and 200 and private.no_secret(account_label)),  -- "ricky@…" (C2)
  scopes                  text[] not null default '{}' check (private.text_list_ok(scopes, 50, 200)),
  capabilities            text[] not null default '{}' check (capabilities <@ array['mail.read', 'mail.draft', 'accounting.read',
                            'files.read', 'files.write', 'files.watch', 'calendar.read', 'calendar.write', 'notes.read', 'sign.status',
                            'notify.post', 'sms.send', 'photos.read', 'records.read']),
  status                  text not null default 'ok' check (status in ('ok', 'needs_reauth', 'revoked', 'error', 'paused')),
  is_default              boolean not null default false,
  last_success_at         timestamptz,
  last_error_at           timestamptz,
  last_error              text check (char_length(last_error) <= 500 and private.no_c3(last_error) and private.no_secret(last_error)),
  last_used_at            timestamptz,
  subscription_expires_at timestamptz,
  -- The token lives ONLY in Supabase Vault (vault.secrets). This is that secret's id, never the token. Not readable
  -- through the API by anyone (no column grant); the worker reads the secret with the service role.
  vault_secret_id         uuid,
  connected_by            uuid references auth.users (id) on delete set null,
  connected_at            timestamptz not null default now(),
  unique (company_id, id)
);
comment on table public.connections is 'DATA-MAP §8o. Owner/admin read; server worker + OAuth callback write. Token only as vault_secret_id. Kept until disconnected (row deleted: Vault secret deleted by trigger; resources, cursors, jobs, inbox cascade; connector_events kept).';
create unique index connections_one_account on public.connections (company_id, provider, lower(account_label));
alter table public.connections enable row level security;
revoke all on public.connections from anon, authenticated;
grant select (id, company_id, provider, account_label, scopes, capabilities, status, is_default, last_success_at, last_error_at,
              last_error, last_used_at, subscription_expires_at, connected_by, connected_at) on public.connections to authenticated;
create policy connections_admin_read on public.connections for select to authenticated using (private.is_admin(company_id));

-- Disconnect = delete the row: the Vault secret goes with it (the worker also revokes at the tool first).
create or replace function private.connection_forget_secret()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if old.vault_secret_id is not null and to_regclass('vault.secrets') is not null then
    execute 'delete from vault.secrets where id = $1' using old.vault_secret_id;
  end if;
  return old;
end $$;
create trigger connections_forget_secret after delete on public.connections
  for each row execute function private.connection_forget_secret();

create table public.connection_resources (
  id             uuid primary key default gen_random_uuid(),
  company_id     uuid not null references public.companies (id) on delete cascade,
  connection_id  uuid not null,
  kind           text not null check (kind in ('mailbox', 'folder', 'calendar', 'notion_page', 'base', 'drive', 'channel', 'ledger')),
  external_id    text not null check (char_length(external_id) between 1 and 500 and private.no_secret(external_id)),
  label          text not null default '' check (char_length(label) <= 300),
  project_ref    text check (project_ref ~ '^[A-Za-z0-9_.~:@+-]{1,200}$'),      -- optional Hub project id
  mapping        jsonb check (mapping is null or (jsonb_typeof(mapping) = 'object' and pg_column_size(mapping) <= 16384)),
  created_by     uuid references auth.users (id) on delete set null default auth.uid(),
  created_at     timestamptz not null default now(),
  foreign key (company_id, connection_id) references public.connections (company_id, id) on delete cascade,
  unique (company_id, id),
  unique (connection_id, kind, external_id)
);
comment on table public.connection_resources is 'DATA-MAP §8o. What was linked (mailbox, folder, calendar, Notion page, base). Owner/admin read and write. Deleted with the connection.';
alter table public.connection_resources enable row level security;
revoke all on public.connection_resources from anon, authenticated;
grant select on public.connection_resources to authenticated;
grant insert (company_id, connection_id, kind, external_id, label, project_ref, mapping) on public.connection_resources to authenticated;
grant update (label, project_ref, mapping) on public.connection_resources to authenticated;
grant delete on public.connection_resources to authenticated;
create policy resources_admin_read on public.connection_resources for select to authenticated using (private.is_admin(company_id));
create policy resources_admin_add on public.connection_resources for insert to authenticated with check (private.is_admin(company_id));
create policy resources_admin_change on public.connection_resources for update to authenticated
  using (private.is_admin(company_id)) with check (private.is_admin(company_id));
create policy resources_admin_remove on public.connection_resources for delete to authenticated using (private.is_admin(company_id));

-- ---------- server only: no grants; the only policy is a deny-all (using false) ----------
create table public.sync_cursors (
  id               uuid primary key default gen_random_uuid(),
  company_id       uuid not null references public.companies (id) on delete cascade,
  connection_id    uuid not null,
  resource_id      uuid,
  kind             text not null check (kind in ('history_id', 'delta_link', 'files_cursor', 'sync_token', 'change_feed', 'webhook')),
  -- A provider's sync position (Gmail historyId, Graph deltaLink, Dropbox cursor). Not a credential.
  cursor           text check (char_length(cursor) <= 8000),
  subscription_id  text check (char_length(subscription_id) <= 500),
  expires_at       timestamptz,
  updated_at       timestamptz not null default now(),
  foreign key (company_id, connection_id) references public.connections (company_id, id) on delete cascade,
  foreign key (company_id, resource_id) references public.connection_resources (company_id, id) on delete cascade,
  unique (connection_id, resource_id, kind)
);
comment on table public.sync_cursors is 'DATA-MAP §8o. Server only (no user grants or policies). Deleted with the connection.';
alter table public.sync_cursors enable row level security;
revoke all on public.sync_cursors from anon, authenticated;
-- grants nothing (repo convention: every public table carries a policy; walls.sql checks it)
create policy "no direct access" on public.sync_cursors for select to authenticated using (false);

create table public.sync_jobs (
  id             bigint generated always as identity primary key,
  company_id     uuid not null references public.companies (id) on delete cascade,
  connection_id  uuid not null,
  kind           text not null check (kind in ('initial', 'incremental', 'renew', 'refresh', 'sweep')),
  status         text not null default 'queued' check (status in ('queued', 'running', 'done', 'failed', 'dead')),
  attempts       int not null default 0 check (attempts between 0 and 100),
  run_after      timestamptz not null default now(),
  locked_until   timestamptz,
  last_error     text check (char_length(last_error) <= 500 and private.no_c3(last_error) and private.no_secret(last_error)),
  created_at     timestamptz not null default now(),
  finished_at    timestamptz,
  foreign key (company_id, connection_id) references public.connections (company_id, id) on delete cascade
);
create index on public.sync_jobs (status, run_after);
comment on table public.sync_jobs is 'DATA-MAP §8o. Server only. Deleted with the connection; finished jobs purged after 14 days (playbooks_retention).';
alter table public.sync_jobs enable row level security;
revoke all on public.sync_jobs from anon, authenticated;
-- grants nothing (repo convention: every public table carries a policy; walls.sql checks it)
create policy "no direct access" on public.sync_jobs for select to authenticated using (false);

-- Verified provider notifications: ids and types only. There is deliberately no payload/body column.
create table public.webhook_inbox (
  id             bigint generated always as identity primary key,
  company_id     uuid not null references public.companies (id) on delete cascade,
  connection_id  uuid not null,
  provider       text not null check (provider ~ '^[a-z_]{2,20}$'),
  event_id       text not null check (char_length(event_id) between 1 and 300),
  event_type     text not null check (char_length(event_type) between 1 and 100),
  resource_id    text check (char_length(resource_id) <= 500),
  received_at    timestamptz not null default now(),
  processed_at   timestamptz,
  foreign key (company_id, connection_id) references public.connections (company_id, id) on delete cascade,
  unique (provider, event_id)
);
comment on table public.webhook_inbox is 'DATA-MAP §8o. Server only. Ids and types only (no payloads). Kept 14 days.';
alter table public.webhook_inbox enable row level security;
revoke all on public.webhook_inbox from anon, authenticated;
-- grants nothing (repo convention: every public table carries a policy; walls.sql checks it)
create policy "no direct access" on public.webhook_inbox for select to authenticated using (false);

-- Connector audit: kept 7 years like the change history, and kept after a disconnect (no foreign key to the connection).
create table public.connector_events (
  id             bigint generated always as identity primary key,
  company_id     uuid not null references public.companies (id) on delete cascade,
  connection_id  uuid,
  provider       text not null check (provider ~ '^[a-z_]{2,20}$'),
  event          text not null check (event in ('connected', 'reconnected', 'scopes_changed', 'refreshed', 'failed', 'paused',
                                                'resource_linked', 'resource_unlinked', 'disconnected')),
  detail         text not null default '' check (char_length(detail) <= 500 and private.no_c3(detail) and private.no_secret(detail)),
  actor          uuid,          -- who did it (null = the worker); kept if the person's account is deleted
  at             timestamptz not null default now()
);
create index on public.connector_events (company_id, at desc);
comment on table public.connector_events is 'DATA-MAP §8o. Owner/admin read; worker writes; append-only; 7 years.';
alter table public.connector_events enable row level security;
revoke all on public.connector_events from anon, authenticated;
grant select on public.connector_events to authenticated;
create policy connector_events_admin_read on public.connector_events for select to authenticated using (private.is_admin(company_id));
create trigger connector_events_append_only before update on public.connector_events
  for each row execute function private.refuse_change();

-- ======================================================================================================
-- Accounting mirror (worker writes; money people read). Rolling 400 days + anything still open.
-- ======================================================================================================
create table public.ap_acct_bills (
  id               uuid primary key default gen_random_uuid(),
  company_id       uuid not null references public.companies (id) on delete cascade,
  provider         text not null check (provider in ('qbo', 'xero', 'qbd')),
  ext_id           text not null check (char_length(ext_id) between 1 and 100),
  vendor           text not null check (char_length(vendor) between 1 and 200),
  ref              text check (private.ref_ok(ref)),
  txn_date         date not null,
  due_date         date,
  total_cents      bigint not null check (private.money_ok(total_cents)),
  balance_cents    bigint not null check (private.money_ok(balance_cents)),
  status           text not null check (status in ('open', 'partial', 'paid', 'void')),
  memo             text check (char_length(memo) <= 4000 and private.no_c3(memo)),
  acct_created_at  timestamptz not null,
  acct_updated_at  timestamptz not null,
  deleted_at       timestamptz,          -- the provider's change feed said it was deleted (last known copy kept)
  synced_at        timestamptz not null default now(),
  unique (company_id, provider, ext_id)
);
comment on table public.ap_acct_bills is 'DATA-MAP §8o. Mirror of accounting bills. Money people read; worker writes. Rolling 400 days + open bills.';
create index on public.ap_acct_bills (company_id, status, txn_date);

create table public.ap_acct_payments (
  id                   uuid primary key default gen_random_uuid(),
  company_id           uuid not null references public.companies (id) on delete cascade,
  provider             text not null check (provider in ('qbo', 'xero', 'qbd')),
  ext_id               text not null check (char_length(ext_id) between 1 and 100),
  vendor               text not null check (char_length(vendor) between 1 and 200),
  ref                  text check (private.ref_ok(ref)),     -- check number, "Online", "To print", blank
  pay_date             date not null,
  amount_cents         bigint not null check (private.money_ok(amount_cents)),
  status               text not null check (status in ('applied', 'unapplied', 'voided')),
  memo                 text check (char_length(memo) <= 4000 and private.no_c3(memo)),
  applied_bill_ext_ids text[] not null default '{}' check (private.text_list_ok(applied_bill_ext_ids, 500, 100)),
  method               text check (method in ('check', 'card', 'ach', 'online', 'credit', 'other')),
  -- The accounting system's own id for the paying account (QuickBooks "35", Xero GUID), so check numbers that repeat
  -- across accounts don't collide. NEVER the bank account number: only short ids or GUIDs are accepted.
  bank_account_ext_id  text check (bank_account_ext_id ~ '^([0-9]{1,8}|[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})$'),
  acct_updated_at      timestamptz,
  synced_at            timestamptz not null default now(),
  unique (company_id, provider, ext_id)
);
comment on table public.ap_acct_payments is 'DATA-MAP §8o. Mirror of accounting bill payments. Money people read; worker writes. Rolling 400 days.';
create index on public.ap_acct_payments (company_id, pay_date);

-- ======================================================================================================
-- Unpaid bills playbook (spec-playbook-unpaid-bills). 7 years (accounting records).
-- ======================================================================================================
-- The list rows. Added only by a person's Add on a card (ap_card_answer); removed only by Paid/Voided.
create table public.ap_bills (
  id               uuid primary key default gen_random_uuid(),
  company_id       uuid not null references public.companies (id) on delete cascade,
  vendor           text not null check (char_length(vendor) between 1 and 200),
  ref              text check (private.ref_ok(ref)),
  invoiced         date,
  received_on      date,                -- the day the bill reached us (net days count from here by default)
  due              date,
  due_override     date,                -- owner changed this bill's due date
  amount_cents     bigint not null check (private.money_ok(amount_cents)),
  billing_status   text not null check (char_length(billing_status) between 1 and 60),
  project          text not null check (char_length(project) between 1 and 200),
  note             text not null default '' check (char_length(note) <= 2000 and private.no_c3(note)),
  acct_bill_ext_id text check (char_length(acct_bill_ext_id) <= 100),
  pay_link         text check (private.safe_link(pay_link)),
  statement_line   boolean not null default false,
  draw_label       text check (char_length(draw_label) <= 60),
  source_doc_ids   text[] not null default '{}' check (private.text_list_ok(source_doc_ids, 50, 120)),
  added_by         uuid,
  added_at         timestamptz not null default now(),
  removed_at       timestamptz,
  removed_by       uuid,
  removed_reason   text check (removed_reason in ('paid', 'voided')),
  updated_at       timestamptz not null default now(),
  check ((removed_at is null) = (removed_reason is null))
);
comment on table public.ap_bills is 'DATA-MAP §8o. Unpaid bills list. Money people read; changed only through ap_card_answer / ap_bill_edit (logged). Kept 7 years after removal.';
create index on public.ap_bills (company_id) where removed_at is null;

create table public.ap_cards (
  id                  uuid primary key default gen_random_uuid(),
  company_id          uuid not null references public.companies (id) on delete cascade,
  key                 text not null check (char_length(key) between 1 and 300),   -- stable: vendorKey + refKey + cents
  kind                text not null check (kind in ('new_bill', 'looks_paid', 'couldnt_read', 'draw_funded', 'not_in_acct')),
  vendor              text not null default '' check (char_length(vendor) <= 200),
  ref                 text check (private.ref_ok(ref)),
  amount_cents        bigint check (private.money_ok(amount_cents)),
  invoiced            date,
  due                 date,
  project_hint        text check (char_length(project_hint) <= 200),
  pay_link            text check (private.safe_link(pay_link)),
  pay_link_unverified text check (private.safe_link(pay_link_unverified)),
  why                 text not null default '' check (char_length(why) <= 1000 and private.no_c3(why)),
  evidence            text[] not null default '{}' check (private.text_list_ok(evidence, 20, 500)),
  evidence_sig        text check (char_length(evidence_sig) <= 200),
  source_doc_ids      text[] not null default '{}' check (private.text_list_ok(source_doc_ids, 50, 120)),
  acct_bill_ext_id    text check (char_length(acct_bill_ext_id) <= 100),
  row_id              uuid,             -- looks_paid: the list row
  row_ids             uuid[] not null default '{}' check (cardinality(row_ids) <= 500),   -- draw_funded: exactly these rows
  -- open → answered, or suppressed ("Keep and stop asking": quiet until the evidence signature changes)
  status              text not null default 'open' check (status in ('open', 'answered', 'suppressed')),
  suppressed_sig      text check (char_length(suppressed_sig) <= 200),
  answer              text check (char_length(answer) <= 40),
  answered_by         uuid,
  answered_at         timestamptz,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  unique (company_id, key)
);
comment on table public.ap_cards is 'DATA-MAP §8o. Cards (new bill, looks paid, couldn''t read, draw funded, not in accounting). Suppressions are status=suppressed + suppressed_sig. Money people read and answer (ap_card_answer); worker writes. Kept 7 years after answered.';
create index on public.ap_cards (company_id, status);

-- Every tap: who, when, what. Immutable (no update by anyone; deleted only by retention after 7 years).
create table public.ap_decisions (
  id              bigint generated always as identity primary key,
  company_id      uuid not null references public.companies (id) on delete cascade,
  target          text not null check (target in ('card', 'bill', 'ignore', 'chore', 'rules', 'vendor_rule', 'vendor_alias')),
  target_id       text not null check (char_length(target_id) <= 300),
  card_key        text check (char_length(card_key) <= 300),
  action          text not null check (action ~ '^[a-z_]{1,40}$'),
  detail          jsonb not null default '{}'::jsonb check (jsonb_typeof(detail) = 'object' and pg_column_size(detail) <= 16384),
  decided_by      uuid not null,         -- kept (no foreign key) so the money audit survives an account deletion
  decided_by_name text not null default '' check (char_length(decided_by_name) <= 320),
  decided_at      timestamptz not null default now()
);
comment on table public.ap_decisions is 'DATA-MAP §8o. Money audit of every tap. Money people read; written only by the ap_* functions; append-only; 7 years.';
create index on public.ap_decisions (company_id, decided_at desc);
create trigger ap_decisions_append_only before update on public.ap_decisions
  for each row execute function private.refuse_change();

create table public.ap_ignores (
  id           uuid primary key default gen_random_uuid(),
  company_id   uuid not null references public.companies (id) on delete cascade,
  scope        text not null check (scope in ('bill', 'vendor')),
  vendor       text not null check (char_length(vendor) between 1 and 200),
  ref          text check (private.ref_ok(ref)),
  amount_cents bigint check (private.money_ok(amount_cents)),
  doc_id       text check (char_length(doc_id) <= 120),
  reason       text not null default '' check (char_length(reason) <= 500 and private.no_c3(reason)),
  created_by   uuid,
  created_at   timestamptz not null default now(),
  undone_by    uuid,
  undone_at    timestamptz
);
comment on table public.ap_ignores is 'DATA-MAP §8o. Bill- or vendor-level ignores. Money people read; set by ap_card_answer, undone by ap_unignore. Kept 7 years after undone.';
create index on public.ap_ignores (company_id) where undone_at is null;

create table public.ap_chores (
  id           uuid primary key default gen_random_uuid(),
  company_id   uuid not null references public.companies (id) on delete cascade,
  key          text not null check (char_length(key) between 1 and 300),
  kind         text not null check (kind in ('enter_by_hand', 'amount_differs', 'bid_in_accounting', 'sales_order_in_accounting',
                 'no_invoice_found', 'to_print', 'no_check_number', 'unapplied_payment', 'reused_check_number',
                 'possible_double_payment', 'paid_no_payment', 'open_but_paid_online', 'duplicate_bill', 'possible_duplicate',
                 'future_date', 'zero_bill', 'vanished_bill', 'credit_memo')),
  vendor       text not null default '' check (char_length(vendor) <= 200),
  ref          text check (private.ref_ok(ref)),
  amount_cents bigint check (private.money_ok(amount_cents)),
  text         text not null check (char_length(text) between 1 and 1000 and private.no_c3(text)),
  status       text not null default 'open' check (status in ('open', 'fixed', 'ignored', 'auto_closed')),
  dismissed_text text check (char_length(dismissed_text) <= 1000),   -- quiet until the chore's text changes
  opened_at    timestamptz not null default now(),
  closed_at    timestamptz,
  closed_by    uuid,
  unique (company_id, key)
);
comment on table public.ap_chores is 'DATA-MAP §8o. "Fix in QuickBooks" list. Money people read and mark (ap_chore_mark); worker writes. Kept 7 years after closed.';

create table public.ap_follow_ups (
  id           uuid primary key default gen_random_uuid(),
  company_id   uuid not null references public.companies (id) on delete cascade,
  kind         text not null check (kind in ('intake_check', 'looks_paid_recheck', 'note_check', 'chore_verify', 'entered_check')),
  vendor       text not null default '' check (char_length(vendor) <= 200),
  ref          text check (private.ref_ok(ref)),
  amount_cents bigint check (private.money_ok(amount_cents)),
  card_key     text check (char_length(card_key) <= 300),
  doc_id       text check (char_length(doc_id) <= 120),
  due_on       date not null,
  done_at      timestamptz,
  created_at   timestamptz not null default now()
);
comment on table public.ap_follow_ups is 'DATA-MAP §8o. Dated re-checks. Money people read; worker writes. Kept 7 years after done.';

-- §5 company answers (one row per company). Vendor lists (payroll, statement, excluded) live in vendor_rules.
create table public.company_rules (
  company_id               uuid primary key references public.companies (id) on delete cascade,
  net_days                 int not null default 30 check (net_days between 0 and 365),
  -- Owner 2026-12-07: net 30 counted from the day the bill REACHED US ('received': email date, or the day it was
  -- entered in accounting when no email). 'invoice' = from the date printed on the invoice.
  due_from                 text not null default 'received' check (due_from in ('received', 'invoice')),
  own_company_names        text[] not null default '{}' check (private.text_list_ok(own_company_names, 20, 200)),
  uses_intake              boolean not null default false,
  intake_grace_days        int not null default 2 check (intake_grace_days between 0 and 60),
  to_print_grace_days      int not null default 2 check (to_print_grace_days between 0 and 60),
  payment_checks_from      date,
  backfill_from            date,
  funded_status            text not null default 'Funded' check (char_length(funded_status) between 1 and 60),
  new_draw_only_after_paid boolean not null default false,
  aging_as_of              date,          -- null = age from today
  billing_statuses         text[] not null default array['Funded', 'Billed, not funded', 'Draw for review', 'Not billed',
                             'On hold', 'Personal', 'Paid by someone else', 'Paid'] check (private.text_list_ok(billing_statuses, 30, 60)),
  run_at                   time not null default '09:30',
  time_zone                text not null default 'America/Denver' check (char_length(time_zone) <= 60),
  updated_by               uuid,
  updated_at               timestamptz not null default now()
);
comment on table public.company_rules is 'DATA-MAP §8o. Company answers for the Unpaid bills playbook. Money people read and change (ap_rules_save, logged). While the company exists.';

create table public.vendor_rules (
  id              uuid primary key default gen_random_uuid(),
  company_id      uuid not null references public.companies (id) on delete cascade,
  vendor          text not null check (char_length(vendor) between 1 and 200),
  vendor_key      text not null check (char_length(vendor_key) between 1 and 200),
  -- payroll: our own crew paid through payroll (Ultra: EAS Framing) — never a bill, never a sub.
  kind            text not null check (kind in ('payroll', 'statement', 'excluded', 'not_invoice_sender')),
  statement_basis text check (statement_basis in ('none', 'whole', 'current', 'bucket')),
  note            text not null default '' check (char_length(note) <= 500 and private.no_c3(note)),
  created_by      uuid,
  created_at      timestamptz not null default now(),
  unique (company_id, vendor_key, kind)
);
comment on table public.vendor_rules is 'DATA-MAP §8o. Payroll / statement / excluded vendors. Money people read and change (ap_vendor_rule_save/delete, logged).';

create table public.vendor_aliases (
  id          uuid primary key default gen_random_uuid(),
  company_id  uuid not null references public.companies (id) on delete cascade,
  alias       text not null check (char_length(alias) between 1 and 200),
  alias_key   text not null check (char_length(alias_key) between 1 and 200),
  vendor      text not null check (char_length(vendor) between 1 and 200),
  created_by  uuid,
  created_at  timestamptz not null default now(),
  unique (company_id, alias_key)
);
comment on table public.vendor_aliases is 'DATA-MAP §8o. "Rocky Mountain Finishes" = "Rocky Mountain Building Solutions". Money people read and change (logged).';

-- Every attachment seen. No file body; the PDF stays in the mailbox unless a person attaches it to a bill
-- (attached_file_id = a hub_files id). Email bodies are read in memory and never stored.
create table public.ap_documents (
  id                     uuid primary key default gen_random_uuid(),
  company_id             uuid not null references public.companies (id) on delete cascade,
  doc_hash               text not null check (doc_hash ~ '^[0-9a-f]{64}([#:][A-Za-z0-9,_-]{1,40})?$'),  -- sha256 (+ page range)
  message_id             text not null check (char_length(message_id) between 1 and 998),
  connection_id          uuid,          -- mailbox it came from (no foreign key: the record outlives a disconnect)
  received_at            timestamptz not null,
  folder                 text not null check (folder in ('inbox', 'sent', 'junk', 'trash', 'recoverable', 'archive', 'other')),
  file_name              text not null check (char_length(file_name) between 1 and 255 and private.no_c3(file_name)),
  sender                 text check (char_length(sender) <= 320),                          -- C2
  subject                text check (char_length(subject) <= 300 and private.no_c3(subject)),
  kind                   text not null check (kind in ('invoice', 'pay_app', 'statement', 'bid', 'receipt', 'change_order',
                           'lien_waiver', 'sales_order', 'photo', 'other', 'unreadable')),
  vendor                 text check (char_length(vendor) <= 200),
  ref                    text check (private.ref_ok(ref)),
  invoice_date           date,
  amount_cents           bigint check (private.money_ok(amount_cents)),
  retainage              boolean not null default false,
  project_hint           text check (char_length(project_hint) <= 200),
  pay_link               text check (private.safe_link(pay_link)),             -- trusted payment sites only (links.ts)
  pay_link_unverified    text check (private.safe_link(pay_link_unverified)),  -- unknown site: shown with a warning
  unreadable_reason      text check (char_length(unreadable_reason) <= 300),
  forwarded_to_intake_at timestamptz,
  draw_label             text check (char_length(draw_label) <= 60),
  outcome                text check (outcome in ('on_list', 'acct_open', 'acct_paid', 'paid_no_bill', 'paid_online', 'not_in_acct',
                           'waiting_on_intake', 'ignored', 'rule_skip', 'not_invoice', 'unreadable', 'duplicate_doc', 'credit', 'maybe_paid')),
  attached_file_id       text check (char_length(attached_file_id) <= 64),
  created_at             timestamptz not null default now(),
  unique (company_id, doc_hash, message_id)
);
comment on table public.ap_documents is 'DATA-MAP §8o. Documents found in email (hash, sender, subject, extracted fields, outcome). No file or mail body. Money people read; worker writes. 7 years.';

create table public.ap_confirmations (
  id            uuid primary key default gen_random_uuid(),
  company_id    uuid not null references public.companies (id) on delete cascade,
  vendor        text not null check (char_length(vendor) between 1 and 200),
  invoice_ref   text check (private.ref_ok(invoice_ref)),
  amount_cents  bigint check (private.money_ok(amount_cents)),
  conf_date     date not null,
  message_id    text not null check (char_length(message_id) between 1 and 998),
  folder        text not null check (folder in ('inbox', 'sent', 'junk', 'trash', 'recoverable', 'archive', 'other')),
  created_at    timestamptz not null default now(),
  unique nulls not distinct (company_id, message_id, invoice_ref)
);
comment on table public.ap_confirmations is 'DATA-MAP §8o. Payment-confirmation emails (vendor, invoice #, amount, date, message id). Money people read; worker writes. 7 years.';

-- Money people read; nobody writes directly (worker = service role; people = the ap_* functions).
do $$
declare t text;
begin
  foreach t in array array['ap_acct_bills', 'ap_acct_payments', 'ap_bills', 'ap_cards', 'ap_decisions', 'ap_ignores', 'ap_chores',
                           'ap_follow_ups', 'company_rules', 'vendor_rules', 'vendor_aliases', 'ap_documents', 'ap_confirmations'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('create policy %I on public.%I for select to authenticated using (private.can_money(company_id))', t || '_money_read', t);
  end loop;
end $$;

-- ======================================================================================================
-- Run log + one-run-at-a-time lock (run.ts canStart / finishRun). 400 days.
-- ======================================================================================================
create table public.playbook_runs (
  id               uuid primary key default gen_random_uuid(),
  company_id       uuid not null references public.companies (id) on delete cascade,
  playbook         text not null check (playbook ~ '^[a-z_]{1,40}$'),
  idempotency_key  text check (char_length(idempotency_key) <= 100),      -- scheduled runs: the run date
  trigger          text not null check (trigger in ('schedule', 'run_now', 'retry')),
  started_by       uuid,
  status           text not null default 'running' check (status in ('running', 'ok', 'partial', 'failed', 'timed_out')),
  started_at       timestamptz not null default now(),
  lock_expires_at  timestamptz not null,
  finished_at      timestamptz,
  window_from      timestamptz,
  window_to        timestamptz,
  counts           jsonb not null default '{}'::jsonb check (jsonb_typeof(counts) = 'object' and pg_column_size(counts) <= 8192),
  gaps             text[] not null default '{}' check (private.text_list_ok(gaps, 200, 500)),
  cost_cents       int not null default 0 check (cost_cents between 0 and 10000000),
  summary          text not null default '' check (char_length(summary) <= 1000 and private.no_c3(summary) and private.no_secret(summary))
);
comment on table public.playbook_runs is 'DATA-MAP §8o. Run log. Owner/admin read; worker writes through playbook_run_start/finish. One running run per company + playbook. 400 days.';
-- the lock: at most one live run per company + playbook
create unique index playbook_runs_one_live on public.playbook_runs (company_id, playbook) where status = 'running';
-- a double fire of the same scheduled run is a no-op; a failed or timed-out run may be retried with the same key
create unique index playbook_runs_once on public.playbook_runs (company_id, playbook, idempotency_key)
  where idempotency_key is not null and status in ('running', 'ok', 'partial');
create index on public.playbook_runs (company_id, playbook, started_at desc);
alter table public.playbook_runs enable row level security;
revoke all on public.playbook_runs from anon, authenticated;
grant select on public.playbook_runs to authenticated;
create policy playbook_runs_admin_read on public.playbook_runs for select to authenticated using (private.is_admin(company_id));

-- Worker only. Returns the new run id, or null when another run is live or this scheduled run already happened.
-- A run whose lock expired (crashed) is marked timed_out and taken over.
create or replace function public.playbook_run_start(p_company uuid, p_playbook text, p_key text, p_trigger text,
                                                     p_ttl_minutes int default 60, p_by uuid default null)
returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare rid uuid;
begin
  if p_ttl_minutes is null or p_ttl_minutes not between 1 and 720 then raise exception 'bad_ttl' using errcode = '22023'; end if;
  perform pg_advisory_xact_lock(hashtextextended('playbook:' || p_company::text || ':' || coalesce(p_playbook, ''), 0));
  update public.playbook_runs set status = 'timed_out', finished_at = now(),
         summary = 'Stopped without finishing; the next run covers this window again.'
   where company_id = p_company and playbook = p_playbook and status = 'running' and lock_expires_at <= now();
  if exists (select 1 from public.playbook_runs where company_id = p_company and playbook = p_playbook and status = 'running') then
    return null;
  end if;
  if p_key is not null and exists (select 1 from public.playbook_runs where company_id = p_company and playbook = p_playbook
                                      and idempotency_key = p_key and status in ('ok', 'partial')) then
    return null;
  end if;
  insert into public.playbook_runs (company_id, playbook, idempotency_key, trigger, started_by, lock_expires_at)
  values (p_company, p_playbook, p_key, p_trigger, p_by, now() + make_interval(mins => p_ttl_minutes))
  returning id into rid;
  return rid;
end $$;

-- Worker only. Only a run that still holds the lock can finish (a timed-out run can't overwrite its successor).
create or replace function public.playbook_run_finish(p_run uuid, p_status text, p_window_from timestamptz, p_window_to timestamptz,
                                                      p_counts jsonb, p_gaps text[], p_cost_cents int, p_summary text)
returns boolean language plpgsql volatile security definer set search_path = '' as $$
begin
  if p_status is null or p_status not in ('ok', 'partial', 'failed') then raise exception 'bad_status' using errcode = '22023'; end if;
  update public.playbook_runs set status = p_status, finished_at = now(), window_from = p_window_from, window_to = p_window_to,
         counts = coalesce(p_counts, '{}'::jsonb), gaps = coalesce(p_gaps, '{}'), cost_cents = coalesce(p_cost_cents, 0),
         summary = coalesce(p_summary, '')
   where id = p_run and status = 'running';
  return found;
end $$;

-- ======================================================================================================
-- What people do (money switch). Each checks the record's own company, then logs to ap_decisions.
-- ======================================================================================================
create or replace function private.ap_log(cid uuid, p_target text, p_target_id text, p_action text, p_detail jsonb, p_card_key text)
returns void language sql volatile security definer set search_path = '' as $$
  insert into public.ap_decisions (company_id, target, target_id, card_key, action, detail, decided_by, decided_by_name)
  values (cid, p_target, p_target_id, p_card_key, p_action, coalesce(p_detail, '{}'::jsonb), (select auth.uid()),
          left(coalesce(private.my_name(), ''), 320))
$$;

create or replace function private.ap_status_ok(cid uuid, s text)
returns boolean language sql stable security definer set search_path = '' as $$
  select s is not null and char_length(s) between 1 and 60
     and coalesce((select cardinality(r.billing_statuses) = 0 or s = any (r.billing_statuses)
                     from public.company_rules r where r.company_id = cid), true)
$$;

create or replace function private.ap_deny()
returns void language plpgsql set search_path = '' as $$
begin raise exception 'Not allowed' using errcode = '42501'; end $$;

-- One tap on a card. Saves at once; a second tap on an answered card is refused (double-click safe).
create or replace function public.ap_card_answer(p_card uuid, p_action text, p_project text default null,
                                                 p_status text default null, p_note text default null)
returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare c public.ap_cards; bid uuid; n int; fs text;
begin
  select * into c from public.ap_cards where id = p_card for update;
  if not found or not private.can_money(c.company_id) then perform private.ap_deny(); end if;
  if c.status <> 'open' then raise exception 'This card was already answered' using errcode = '22023'; end if;
  if p_note is not null and (char_length(p_note) > 2000 or not private.no_c3(p_note)) then
    raise exception 'Note too long or contains a bank, card or tax number' using errcode = '22023';
  end if;
  if p_action is null or not ((c.kind = 'new_bill' and p_action in ('add', 'ignore_bill', 'ignore_vendor'))
       or (c.kind = 'looks_paid' and p_action in ('paid_remove', 'voided_remove', 'keep', 'keep_quiet'))
       or (c.kind = 'couldnt_read' and p_action in ('not_a_bill', 'its_a_bill'))
       or (c.kind = 'draw_funded' and p_action in ('mark_funded', 'not_yet'))
       or (c.kind = 'not_in_acct' and p_action in ('entered', 'not_a_bill', 'ignore_bill'))) then
    raise exception 'That answer doesn''t fit this card' using errcode = '22023';
  end if;

  if p_action = 'add' then
    if p_project is null or char_length(trim(p_project)) not between 1 and 200 then raise exception 'Pick a project' using errcode = '22023'; end if;
    if not private.ap_status_ok(c.company_id, p_status) then raise exception 'Pick a billing status' using errcode = '22023'; end if;
    if c.amount_cents is null then raise exception 'This bill has no amount yet' using errcode = '22023'; end if;
    insert into public.ap_bills (company_id, vendor, ref, invoiced, due, amount_cents, billing_status, project, note,
                                 acct_bill_ext_id, pay_link, source_doc_ids, added_by)
    values (c.company_id, c.vendor, c.ref, c.invoiced, c.due, c.amount_cents, p_status, trim(p_project), coalesce(p_note, ''),
            c.acct_bill_ext_id, c.pay_link, c.source_doc_ids, (select auth.uid()))
    returning id into bid;
  elsif p_action in ('ignore_bill', 'ignore_vendor') then
    insert into public.ap_ignores (company_id, scope, vendor, ref, amount_cents, doc_id, reason, created_by)
    values (c.company_id, case when p_action = 'ignore_vendor' then 'vendor' else 'bill' end, nullif(c.vendor, ''),
            case when p_action = 'ignore_bill' then c.ref end, case when p_action = 'ignore_bill' then c.amount_cents end,
            c.source_doc_ids[1], coalesce(p_note, ''), (select auth.uid()));
  elsif p_action in ('paid_remove', 'voided_remove') then
    update public.ap_bills set removed_at = now(), removed_by = (select auth.uid()), updated_at = now(),
           removed_reason = case when p_action = 'paid_remove' then 'paid' else 'voided' end
     where id = c.row_id and company_id = c.company_id and removed_at is null
    returning id into bid;
  elsif p_action = 'mark_funded' then
    select coalesce((select funded_status from public.company_rules where company_id = c.company_id), 'Funded') into fs;
    update public.ap_bills set billing_status = fs, updated_at = now()
     where id = any (c.row_ids) and company_id = c.company_id and removed_at is null;
    get diagnostics n = row_count;
  elsif p_action = 'its_a_bill' then
    insert into public.ap_cards (company_id, key, kind, vendor, why, evidence, source_doc_ids)
    values (c.company_id, left(c.key || '/bill', 300), 'new_bill', c.vendor, 'Entered by hand from a file we couldn''t read.',
            c.evidence, c.source_doc_ids)
    on conflict (company_id, key) do nothing;
  end if;

  update public.ap_cards set status = case when p_action = 'keep_quiet' then 'suppressed' else 'answered' end,
         suppressed_sig = case when p_action = 'keep_quiet' then c.evidence_sig end,
         answer = p_action, answered_by = (select auth.uid()), answered_at = now(), updated_at = now()
   where id = c.id;
  perform private.ap_log(c.company_id, 'card', c.id::text, p_action,
    jsonb_strip_nulls(jsonb_build_object('kind', c.kind, 'vendor', c.vendor, 'ref', c.ref, 'amount_cents', c.amount_cents,
                                         'project', p_project, 'status', p_status, 'note', p_note, 'bill', bid, 'rows', n)), c.key);
  return bid;
end $$;

-- Change a list row's project, billing status, note or due date (null = leave as is).
create or replace function public.ap_bill_edit(p_bill uuid, p_project text default null, p_status text default null,
                                               p_note text default null, p_due date default null)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare b public.ap_bills; a public.ap_bills;
begin
  select * into b from public.ap_bills where id = p_bill for update;
  if not found or not private.can_money(b.company_id) then perform private.ap_deny(); end if;
  if b.removed_at is not null then raise exception 'This bill is no longer on the list' using errcode = '22023'; end if;
  if p_status is not null and not private.ap_status_ok(b.company_id, p_status) then raise exception 'Unknown billing status' using errcode = '22023'; end if;
  if p_project is not null and char_length(trim(p_project)) not between 1 and 200 then raise exception 'Pick a project' using errcode = '22023'; end if;
  if p_note is not null and (char_length(p_note) > 2000 or not private.no_c3(p_note)) then
    raise exception 'Note too long or contains a bank, card or tax number' using errcode = '22023';
  end if;
  update public.ap_bills set project = coalesce(trim(p_project), project), billing_status = coalesce(p_status, billing_status),
         note = coalesce(p_note, note), due_override = coalesce(p_due, due_override), updated_at = now()
   where id = b.id returning * into a;
  perform private.ap_log(b.company_id, 'bill', b.id::text, 'edit',
    jsonb_build_object('before', jsonb_build_object('project', b.project, 'status', b.billing_status, 'note', b.note, 'due_override', b.due_override),
                       'after', jsonb_build_object('project', a.project, 'status', a.billing_status, 'note', a.note, 'due_override', a.due_override)), null);
end $$;

create or replace function public.ap_unignore(p_ignore uuid)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare i public.ap_ignores;
begin
  select * into i from public.ap_ignores where id = p_ignore for update;
  if not found or not private.can_money(i.company_id) then perform private.ap_deny(); end if;
  if i.undone_at is not null then return; end if;
  update public.ap_ignores set undone_at = now(), undone_by = (select auth.uid()) where id = i.id;
  perform private.ap_log(i.company_id, 'ignore', i.id::text, 'unignore', jsonb_build_object('scope', i.scope, 'vendor', i.vendor, 'ref', i.ref), null);
end $$;

create or replace function public.ap_chore_mark(p_chore uuid, p_status text)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare h public.ap_chores;
begin
  select * into h from public.ap_chores where id = p_chore for update;
  if not found or not private.can_money(h.company_id) then perform private.ap_deny(); end if;
  if p_status is null or p_status not in ('fixed', 'ignored', 'open') then raise exception 'bad_status' using errcode = '22023'; end if;
  update public.ap_chores set status = p_status,
         closed_at = case when p_status = 'open' then null else now() end,
         closed_by = case when p_status = 'open' then null else (select auth.uid()) end,
         dismissed_text = case when p_status = 'open' then null else h.text end
   where id = h.id;
  perform private.ap_log(h.company_id, 'chore', h.id::text, p_status, jsonb_build_object('kind', h.kind, 'from', h.status), null);
end $$;

-- Company answers. Only the listed keys; anything else is refused.
create or replace function public.ap_rules_save(p_company uuid, p_rules jsonb)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare b public.company_rules; a public.company_rules; k text;
begin
  if not private.can_money(p_company) then perform private.ap_deny(); end if;
  if p_rules is null or jsonb_typeof(p_rules) <> 'object' then raise exception 'bad_rules' using errcode = '22023'; end if;
  for k in select jsonb_object_keys(p_rules) loop
    if k not in ('net_days', 'due_from', 'own_company_names', 'uses_intake', 'intake_grace_days', 'to_print_grace_days',
                 'payment_checks_from', 'backfill_from', 'funded_status', 'new_draw_only_after_paid', 'aging_as_of',
                 'billing_statuses', 'run_at', 'time_zone') then
      raise exception 'Unknown rule: %', left(k, 40) using errcode = '22023';
    end if;
  end loop;
  if p_rules ? 'time_zone' and not exists (select 1 from pg_catalog.pg_timezone_names where name = p_rules->>'time_zone') then
    raise exception 'Unknown time zone' using errcode = '22023';
  end if;
  insert into public.company_rules (company_id) values (p_company) on conflict (company_id) do nothing;
  select * into b from public.company_rules where company_id = p_company for update;
  update public.company_rules r set
    net_days = case when p_rules ? 'net_days' then (p_rules->>'net_days')::int else r.net_days end,
    due_from = case when p_rules ? 'due_from' then p_rules->>'due_from' else r.due_from end,
    own_company_names = case when p_rules ? 'own_company_names' then array(select jsonb_array_elements_text(p_rules->'own_company_names')) else r.own_company_names end,
    uses_intake = case when p_rules ? 'uses_intake' then (p_rules->>'uses_intake')::boolean else r.uses_intake end,
    intake_grace_days = case when p_rules ? 'intake_grace_days' then (p_rules->>'intake_grace_days')::int else r.intake_grace_days end,
    to_print_grace_days = case when p_rules ? 'to_print_grace_days' then (p_rules->>'to_print_grace_days')::int else r.to_print_grace_days end,
    payment_checks_from = case when p_rules ? 'payment_checks_from' then (p_rules->>'payment_checks_from')::date else r.payment_checks_from end,
    backfill_from = case when p_rules ? 'backfill_from' then (p_rules->>'backfill_from')::date else r.backfill_from end,
    funded_status = case when p_rules ? 'funded_status' then p_rules->>'funded_status' else r.funded_status end,
    new_draw_only_after_paid = case when p_rules ? 'new_draw_only_after_paid' then (p_rules->>'new_draw_only_after_paid')::boolean else r.new_draw_only_after_paid end,
    aging_as_of = case when p_rules ? 'aging_as_of' then (p_rules->>'aging_as_of')::date else r.aging_as_of end,
    billing_statuses = case when p_rules ? 'billing_statuses' then array(select jsonb_array_elements_text(p_rules->'billing_statuses')) else r.billing_statuses end,
    run_at = case when p_rules ? 'run_at' then (p_rules->>'run_at')::time else r.run_at end,
    time_zone = case when p_rules ? 'time_zone' then p_rules->>'time_zone' else r.time_zone end,
    updated_by = (select auth.uid()), updated_at = now()
   where r.company_id = p_company returning * into a;
  perform private.ap_log(p_company, 'rules', p_company::text, 'save',
    jsonb_build_object('before', to_jsonb(b) - 'updated_by' - 'updated_at', 'after', to_jsonb(a) - 'updated_by' - 'updated_at'), null);
end $$;

create or replace function public.ap_vendor_rule_save(p_company uuid, p_vendor text, p_kind text,
                                                      p_statement_basis text default null, p_note text default '')
returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare rid uuid; k text := private.vendor_key(p_vendor);
begin
  if not private.can_money(p_company) then perform private.ap_deny(); end if;
  if k = '' then raise exception 'Vendor name needed' using errcode = '22023'; end if;
  insert into public.vendor_rules (company_id, vendor, vendor_key, kind, statement_basis, note, created_by)
  values (p_company, trim(p_vendor), k, p_kind, p_statement_basis, coalesce(p_note, ''), (select auth.uid()))
  on conflict (company_id, vendor_key, kind) do update set vendor = excluded.vendor, statement_basis = excluded.statement_basis, note = excluded.note
  returning id into rid;
  perform private.ap_log(p_company, 'vendor_rule', rid::text, 'save',
    jsonb_build_object('vendor', trim(p_vendor), 'kind', p_kind, 'statement_basis', p_statement_basis), null);
  return rid;
end $$;

create or replace function public.ap_vendor_rule_delete(p_id uuid)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare v public.vendor_rules;
begin
  select * into v from public.vendor_rules where id = p_id for update;
  if not found or not private.can_money(v.company_id) then perform private.ap_deny(); end if;
  delete from public.vendor_rules where id = v.id;
  perform private.ap_log(v.company_id, 'vendor_rule', v.id::text, 'delete', jsonb_build_object('vendor', v.vendor, 'kind', v.kind), null);
end $$;

create or replace function public.ap_vendor_alias_save(p_company uuid, p_alias text, p_vendor text)
returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare rid uuid; k text := private.vendor_key(p_alias);
begin
  if not private.can_money(p_company) then perform private.ap_deny(); end if;
  if k = '' or private.vendor_key(p_vendor) = '' then raise exception 'Both names needed' using errcode = '22023'; end if;
  if k = private.vendor_key(p_vendor) then raise exception 'Already the same vendor' using errcode = '22023'; end if;
  insert into public.vendor_aliases (company_id, alias, alias_key, vendor, created_by)
  values (p_company, trim(p_alias), k, trim(p_vendor), (select auth.uid()))
  on conflict (company_id, alias_key) do update set alias = excluded.alias, vendor = excluded.vendor
  returning id into rid;
  perform private.ap_log(p_company, 'vendor_alias', rid::text, 'save', jsonb_build_object('alias', trim(p_alias), 'vendor', trim(p_vendor)), null);
  return rid;
end $$;

create or replace function public.ap_vendor_alias_delete(p_id uuid)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare v public.vendor_aliases;
begin
  select * into v from public.vendor_aliases where id = p_id for update;
  if not found or not private.can_money(v.company_id) then perform private.ap_deny(); end if;
  delete from public.vendor_aliases where id = v.id;
  perform private.ap_log(v.company_id, 'vendor_alias', v.id::text, 'delete', jsonb_build_object('alias', v.alias, 'vendor', v.vendor), null);
end $$;

-- ======================================================================================================
-- Retention (worker calls it daily; service role only). Returns how many rows each rule removed (counts only).
-- ======================================================================================================
create or replace function public.playbooks_retention(p_at timestamptz default now())
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare r jsonb := '{}'::jsonb; n int; y7 timestamptz := p_at - interval '7 years'; d400 timestamptz := p_at - interval '400 days';
begin
  delete from public.webhook_inbox where received_at < p_at - interval '14 days'; get diagnostics n = row_count; r := r || jsonb_build_object('webhook_inbox', n);
  delete from public.sync_jobs where status in ('done', 'dead') and finished_at < p_at - interval '14 days'; get diagnostics n = row_count; r := r || jsonb_build_object('sync_jobs', n);
  -- accounting mirror: rolling 400 days + anything still open
  delete from public.ap_acct_bills where txn_date < d400::date and (status in ('paid', 'void') or deleted_at is not null); get diagnostics n = row_count; r := r || jsonb_build_object('ap_acct_bills', n);
  delete from public.ap_acct_payments where pay_date < d400::date; get diagnostics n = row_count; r := r || jsonb_build_object('ap_acct_payments', n);
  delete from public.playbook_runs where started_at < d400 and status <> 'running'; get diagnostics n = row_count; r := r || jsonb_build_object('playbook_runs', n);
  -- 7 years (accounting records; decisions kept with who/when for the whole period)
  delete from public.connector_events where at < y7; get diagnostics n = row_count; r := r || jsonb_build_object('connector_events', n);
  delete from public.ap_bills where removed_at < y7; get diagnostics n = row_count; r := r || jsonb_build_object('ap_bills', n);
  delete from public.ap_cards where status <> 'open' and answered_at < y7; get diagnostics n = row_count; r := r || jsonb_build_object('ap_cards', n);
  delete from public.ap_decisions where decided_at < y7; get diagnostics n = row_count; r := r || jsonb_build_object('ap_decisions', n);
  delete from public.ap_ignores where undone_at < y7; get diagnostics n = row_count; r := r || jsonb_build_object('ap_ignores', n);
  delete from public.ap_chores where status <> 'open' and closed_at < y7; get diagnostics n = row_count; r := r || jsonb_build_object('ap_chores', n);
  delete from public.ap_follow_ups where done_at < y7; get diagnostics n = row_count; r := r || jsonb_build_object('ap_follow_ups', n);
  delete from public.ap_documents where created_at < y7; get diagnostics n = row_count; r := r || jsonb_build_object('ap_documents', n);
  delete from public.ap_confirmations where created_at < y7; get diagnostics n = row_count; r := r || jsonb_build_object('ap_confirmations', n);
  return r;
end $$;

-- ---------- function grants ----------
revoke all on function private.is_routing(text), private.no_c3(text), private.ref_ok(text), private.no_secret(text),
  private.text_list_ok(text[], int, int), private.safe_link(text), private.money_ok(bigint), private.vendor_key(text),
  private.refuse_change(), private.connection_forget_secret(), private.ap_log(uuid, text, text, text, jsonb, text),
  private.ap_status_ok(uuid, text), private.ap_deny() from public, anon;
-- CHECK constraints call these as the writing role (worker = service role; owner/admin on connection_resources)
-- (the service role already bypasses RLS and owns every table; it only needs to reach these pure helpers)
grant usage on schema private to service_role;
grant execute on function private.is_routing(text), private.no_c3(text), private.ref_ok(text), private.no_secret(text),
  private.text_list_ok(text[], int, int), private.safe_link(text), private.money_ok(bigint) to authenticated, service_role;
revoke all on function public.playbook_run_start(uuid, text, text, text, int, uuid),
  public.playbook_run_finish(uuid, text, timestamptz, timestamptz, jsonb, text[], int, text),
  public.playbooks_retention(timestamptz) from public, anon, authenticated;
grant execute on function public.playbook_run_start(uuid, text, text, text, int, uuid),
  public.playbook_run_finish(uuid, text, timestamptz, timestamptz, jsonb, text[], int, text),
  public.playbooks_retention(timestamptz) to service_role;
revoke all on function public.ap_card_answer(uuid, text, text, text, text), public.ap_bill_edit(uuid, text, text, text, date),
  public.ap_unignore(uuid), public.ap_chore_mark(uuid, text), public.ap_rules_save(uuid, jsonb),
  public.ap_vendor_rule_save(uuid, text, text, text, text), public.ap_vendor_rule_delete(uuid),
  public.ap_vendor_alias_save(uuid, text, text), public.ap_vendor_alias_delete(uuid) from public, anon;
grant execute on function public.ap_card_answer(uuid, text, text, text, text), public.ap_bill_edit(uuid, text, text, text, date),
  public.ap_unignore(uuid), public.ap_chore_mark(uuid, text), public.ap_rules_save(uuid, jsonb),
  public.ap_vendor_rule_save(uuid, text, text, text, text), public.ap_vendor_rule_delete(uuid),
  public.ap_vendor_alias_save(uuid, text, text), public.ap_vendor_alias_delete(uuid) to authenticated;
