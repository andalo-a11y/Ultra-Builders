-- 0030: Estimator — cost book, invoice price feed, takeoffs, walkthrough models (DATA-MAP §8s, PROPOSED).
-- Plan: docs/plans/estimator.md. DRAFT: NOT APPROVED BY THE OWNER, NOT APPLIED ANYWHERE BUT THE LOCAL TEST DATABASE.
-- Nothing here reads mail, PDFs or the Claude cost-book artifact; the worker (Edge Function, service role) that fills
-- the cost book is a later step.
--
-- Who can do what (RLS, grants and security-definer functions below; attack tests in supabase/tests/estimator.sql):
--   * Cost book (cost_items, cost_observations, cost_unit_aliases) and takeoffs (takeoffs, takeoff_lines, takeoff_notes): money
--     people only = owner/admin/office or a member with the money switch (private.can_money, 0009). Everyone else
--     gets no rows, so field staff, clients and subs never see a unit price.
--   * cost_observations = every price seen (invoice line, quote line, legacy cost-book row). The worker (service role)
--     writes them as 'pending'; money people accept / reject / re-point them through cost_observation_decide (the
--     human review queue). Only 'accepted' rows price a takeoff. Nobody edits a price by hand: a correction is a new
--     observation.
--   * Takeoffs: money people write directly (RLS), but the company, creator and line totals are set by the database.
--   * walkthrough_models: any staff member of the company can view; only the worker writes. No money in them.
-- Every table: company_id, RLS on, anon gets nothing. Money is integer cents. Never stored: per-worker pay, SSNs/EINs,
-- bank/card numbers (private.no_c3 is the backstop on every free-text field), file contents (plans stay in hub_files).

-- ---------- units ----------
create or replace function private.cost_unit_ok(u text)
returns boolean language sql immutable set search_path = '' as $$
  select u is null or u in ('EA', 'LF', 'SF', 'SY', 'SQ', 'CY', 'CF', 'BF', 'MBF', 'MSF', 'TON', 'LB', 'GAL', 'HR', 'DAY',
    'WK', 'MO', 'LS', 'ALLOW', 'PR', 'SET', 'BAG', 'BOX', 'ROLL', 'SHEET', 'PULL', 'TRIP', 'LOAD', 'MI', 'PCT', 'PAGE')
$$;

-- ======================================================================================================
-- Cost book
-- ======================================================================================================
-- One row per thing we buy or do, in one unit ("2x6x16 SPF #2", LF). Prices live in cost_observations.
create table public.cost_items (
  id          uuid primary key default gen_random_uuid(),
  company_id  uuid not null references public.companies (id) on delete cascade,
  div         text check (div ~ '^[0-9]{2}$'),                                -- CSI division, e.g. 06 (cost book 'divs')
  csi         text check (csi ~ '^[0-9]{2}( [0-9]{2}){0,2}$'),               -- CSI MasterFormat, e.g. 06 or 06 11 00
  category    text check (char_length(category) <= 80 and private.no_c3(category)),
  name        text not null check (char_length(name) between 1 and 200 and private.no_c3(name)),
  name_key    text not null check (char_length(name_key) between 1 and 200),
  unit        text not null check (private.cost_unit_ok(unit)),
  notes       text check (char_length(notes) <= 1000 and private.no_c3(notes)),
  retired     boolean not null default false,
  created_by  uuid,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (company_id, name_key, unit),
  unique (id, company_id)
);
comment on table public.cost_items is 'DATA-MAP §8s. Cost book catalog (name, unit, division, CSI). Money people read; change through cost_item_save.';

-- Every price seen. source_ref points at where it came from (hub path of the invoice, ap_documents id, or
-- "legacy:<row>" for the imported Claude cost book). line_hash = sha256 of (doc hash, line number, description,
-- qty, unit, price) — the same line arriving twice (forwarded, re-sent, two mailboxes) is stored once.
create table public.cost_observations (
  id               uuid primary key default gen_random_uuid(),
  company_id       uuid not null references public.companies (id) on delete cascade,
  item_id          uuid,
  source_kind      text not null check (source_kind in ('invoice', 'credit', 'quote', 'pay_app', 'labor_sheet', 'budget',
                     'legacy', 'manual')),
  source_ref       text not null check (char_length(source_ref) between 1 and 300 and private.no_c3(source_ref)),
  doc_hash         text check (doc_hash ~ '^[0-9a-f]{64}$'),
  line_no          int check (line_no between 0 and 10000),
  line_hash        text not null check (line_hash ~ '^[0-9a-f]{64}$'),
  vendor           text check (char_length(vendor) <= 200 and private.no_c3(vendor)),
  vendor_key       text check (char_length(vendor_key) <= 200),
  own_crew         boolean not null default false,       -- our payroll crew (e.g. EAS Framing): never a sub, no waiver
  project_ref      text check (project_ref ~ '^[A-Za-z0-9_.~:@+-]{1,200}$'),  -- Hub project id
  project_label    text check (char_length(project_label) <= 160 and private.no_c3(project_label)),
  observed_on      date not null check (observed_on between date '2000-01-01' and date '2100-01-01'),
  description      text not null check (char_length(description) between 1 and 500 and private.no_c3(description)),
  qty              numeric(14, 4) check (qty is null or (qty > -1000000000 and qty < 1000000000)),
  unit_raw         text check (char_length(unit_raw) <= 40 and private.no_c3(unit_raw)),
  unit             text check (private.cost_unit_ok(unit)),
  unit_cost_cents  bigint check (private.money_ok(unit_cost_cents)),
  line_total_cents bigint check (private.money_ok(line_total_cents)),
  tax_rate         numeric(6, 4) check (tax_rate is null or tax_rate between 0 and 0.25),
  confidence       text not null check (confidence in ('high', 'medium', 'low')),
  match_note       text check (char_length(match_note) <= 300 and private.no_c3(match_note)),
  status           text not null default 'pending' check (status in ('pending', 'accepted', 'rejected')),
  decided_by       uuid,
  decided_at       timestamptz,
  created_at       timestamptz not null default now(),
  unique (company_id, line_hash),
  foreign key (item_id, company_id) references public.cost_items (id, company_id) on delete set null (item_id),
  check (status = 'pending' or decided_at is not null),
  check (status <> 'accepted' or (item_id is not null and unit is not null and unit_cost_cents is not null))
);
create index cost_observations_item on public.cost_observations (company_id, item_id, observed_on desc);
create index cost_observations_queue on public.cost_observations (company_id, created_at) where status = 'pending';
comment on table public.cost_observations is 'DATA-MAP §8s. Every unit price seen (vendor, date, project, source document, qty, unit, price). Worker writes pending rows; money people accept/reject (cost_observation_decide).';

-- Vendor spellings of units: "BX/50" → BOX, "LIN FT" → LF, "MBF" etc. factor converts the raw quantity.
create table public.cost_unit_aliases (
  id          uuid primary key default gen_random_uuid(),
  company_id  uuid not null references public.companies (id) on delete cascade,
  raw_key     text not null check (char_length(raw_key) between 1 and 40 and raw_key = lower(raw_key)),
  unit        text not null check (private.cost_unit_ok(unit)),
  factor      numeric(12, 4) not null default 1 check (factor > 0 and factor < 100000),
  created_by  uuid,
  created_at  timestamptz not null default now(),
  unique (company_id, raw_key)
);
comment on table public.cost_unit_aliases is 'DATA-MAP §8s. Unit spellings → standard unit. Money people read and change (cost_unit_alias_save).';

-- ======================================================================================================
-- Takeoffs = one estimate in the owner's reference format (docs/plans/estimator-sources/format.md, Appel workbook):
-- Estimate sheet "Line ID | CSI Code | Category | Description | Qty | Unit | Unit Cost | Extended | Basis | Cost Source |
-- Conf. | Plan Ref" + Cost Trace (takeoff math, source carried) + REV2 §; markups on the Summary sheet.
-- ======================================================================================================
create table public.takeoffs (
  id               uuid primary key default gen_random_uuid(),
  company_id       uuid not null references public.companies (id) on delete cascade,
  project_ref      text check (project_ref ~ '^[A-Za-z0-9_.~:@+-]{1,200}$'),
  name             text not null check (char_length(name) between 1 and 160 and private.no_c3(name)),
  status           text not null default 'draft' check (status in ('draft', 'review', 'final', 'archived')),
  plan_file_ids    text[] not null default '{}' check (private.text_list_ok(plan_file_ids, 50, 64)),  -- hub_files ids
  plan_set_label   text check (char_length(plan_set_label) <= 160 and private.no_c3(plan_set_label)),
  tax_rate         numeric(6, 4) check (tax_rate is null or tax_rate between 0 and 0.25),     -- on material lines only
  contingency_pct  numeric(5, 2) check (contingency_pct is null or contingency_pct between 0 and 50),  -- x hard cost
  fee_pct          numeric(5, 2) check (fee_pct is null or fee_pct between 0 and 50),               -- x hard cost
  show_markup      boolean not null default false,   -- client output shows fee/contingency only when true (cost-plus)
  livable_sf       numeric(10, 1) check (livable_sf is null or livable_sf between 0 and 1000000),
  gross_sf         numeric(10, 1) check (gross_sf is null or gross_sf between 0 and 1000000),
  pricing_basis    text check (char_length(pricing_basis) <= 200 and private.no_c3(pricing_basis)),  -- "Mid-2027, 4%/yr"
  notes            text check (char_length(notes) <= 4000 and private.no_c3(notes)),
  created_by       uuid,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (id, company_id)
);
comment on table public.takeoffs is 'DATA-MAP §8s. Estimates built in the Estimator (project, plan files, tax/contingency/fee, SF). Money people read and write.';

create table public.takeoff_lines (
  id              uuid primary key default gen_random_uuid(),
  company_id      uuid not null,
  takeoff_id      uuid not null,
  line_id         text not null check (line_id ~ '^(P[0-9]{2}|PM)-[0-9]{3}$'),          -- A: package + sequence
  csi             text not null check (csi ~ '^[0-9]{2} [0-9]{2} [0-9]{2}$'),            -- B: 01 31 13
  category        text check (char_length(category) <= 80 and private.no_c3(category)),  -- C
  description     text not null check (char_length(description) between 1 and 500 and private.no_c3(description)),  -- D
  qty             numeric(14, 4) check (qty is null or (qty >= 0 and qty < 1000000000)),  -- E
  unit            text check (private.cost_unit_ok(unit)),                                 -- F
  rate_cents      bigint check (private.money_ok(rate_cents) and coalesce(rate_cents, 0) >= 0),   -- G (our cost, pre-tax)
  total_cents     bigint generated always as (round(coalesce(qty, 0) * coalesce(rate_cents, 0))::bigint) stored
                  check (private.money_ok(total_cents)),                                   -- H
  basis           text not null default 'allowance' check (basis in ('material', 'sub', 'labor', 'equipment', 'allowance')),  -- I
  cost_source     text not null default 'ALLOWANCE' check (cost_source in ('DB INVOICE', 'DB LEGACY', 'BENCHMARK', 'MARKET', 'ALLOWANCE')),  -- J
  confidence      text not null default 'low' check (confidence in ('high', 'med', 'low')),   -- K
  plan_ref        text check (char_length(plan_ref) <= 200 and private.no_c3(plan_ref)),      -- L: "A2.4", "S-101, S-202"
  takeoff_math    text check (char_length(takeoff_math) <= 1000 and private.no_c3(takeoff_math)),  -- Cost Trace I
  source_note     text check (char_length(source_note) <= 500 and private.no_c3(source_note)),     -- Cost Trace J
  ref_section     smallint check (ref_section between 1 and 99),                                    -- REV2 section
  observation_ids uuid[] not null default '{}' check (cardinality(observation_ids) <= 20),
  removed_reason  text check (char_length(removed_reason) <= 300 and private.no_c3(removed_reason)),  -- PM Adjustments
  ask_sub         boolean not null default false,
  ask_sub_trade   text check (char_length(ask_sub_trade) <= 80 and private.no_c3(ask_sub_trade)),
  ask_sub_question text check (char_length(ask_sub_question) <= 500 and private.no_c3(ask_sub_question)),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (takeoff_id, line_id),
  foreign key (takeoff_id, company_id) references public.takeoffs (id, company_id) on delete cascade
);
comment on table public.takeoff_lines is 'DATA-MAP §8s. Estimate lines (CSI, qty, unit, our unit cost, basis, cost source, confidence, plan ref, takeoff math, ask-a-sub). Total computed by the database.';

-- Assumptions & RFIs, Exclusions, Alternates & Risk, PM notes, Plan Index rows (the other sheets of the format).
create table public.takeoff_notes (
  id           uuid primary key default gen_random_uuid(),
  company_id   uuid not null,
  takeoff_id   uuid not null,
  kind         text not null check (kind in ('assumption', 'rfi', 'pm_note', 'exclusion', 'alternate', 'risk', 'plan_sheet')),
  pkg          text check (pkg ~ '^(P[0-9]{2}|PM|ALL)$'),
  label        text check (char_length(label) <= 40 and private.no_c3(label)),          -- "D-1", risk #, sheet id
  body         text not null check (char_length(body) between 1 and 2000 and private.no_c3(body)),
  low_cents    bigint check (private.money_ok(low_cents)),     -- alternate direct cost (negative = deduct) / risk low
  high_cents   bigint check (private.money_ok(high_cents)),    -- risk high
  line_ids     text[] not null default '{}' check (private.text_list_ok(line_ids, 50, 10)),
  sort         int not null default 0 check (sort between 0 and 100000),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  foreign key (takeoff_id, company_id) references public.takeoffs (id, company_id) on delete cascade
);
comment on table public.takeoff_notes is 'DATA-MAP §8s. Assumptions, RFIs, exclusions, alternates, risks, PM notes and plan-sheet index of an estimate. Money people read and write.';

-- ======================================================================================================
-- Walkthrough models (JSON the viewer draws; no money, no client contact details)
-- ======================================================================================================
create table public.walkthrough_models (
  id              uuid primary key default gen_random_uuid(),
  company_id      uuid not null references public.companies (id) on delete cascade,
  project_ref     text check (project_ref ~ '^[A-Za-z0-9_.~:@+-]{1,200}$'),
  title           text not null check (char_length(title) between 1 and 160 and private.no_c3(title)),
  source_file_id  text check (char_length(source_file_id) <= 64),
  sheets          text[] not null default '{}' check (private.text_list_ok(sheets, 60, 40)),
  model           jsonb not null check (jsonb_typeof(model) = 'object' and octet_length(model::text) <= 4000000),
  warnings        text[] not null default '{}' check (private.text_list_ok(warnings, 100, 300)),
  created_at      timestamptz not null default now()
);
comment on table public.walkthrough_models is 'DATA-MAP §8s. 3D walkthrough geometry built from plan sheets (walls, floors, rooms). Staff read; worker writes.';

-- ---------- RLS and grants ----------
do $$
declare t text;
begin
  foreach t in array array['cost_items', 'cost_observations', 'cost_unit_aliases', 'takeoffs', 'takeoff_lines', 'takeoff_notes', 'walkthrough_models'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
  end loop;
  foreach t in array array['cost_items', 'cost_observations', 'cost_unit_aliases', 'takeoffs', 'takeoff_lines', 'takeoff_notes'] loop
    execute format('create policy %I on public.%I for select to authenticated using (private.can_money(company_id))', t || '_money_read', t);
  end loop;
end $$;
create policy walkthrough_models_staff_read on public.walkthrough_models for select to authenticated using (private.is_staff(company_id));

-- Takeoffs: money people write directly, column by column. Never writable: created_by/created_at/updated_at (stamped
-- below), total_cents (computed), and company_id / takeoff_id after insert (a row can't move to another company).
grant delete on public.takeoffs, public.takeoff_lines, public.takeoff_notes to authenticated;
grant insert (id, company_id, project_ref, name, status, plan_file_ids, plan_set_label, tax_rate, contingency_pct, fee_pct,
              show_markup, livable_sf, gross_sf, pricing_basis, notes) on public.takeoffs to authenticated;
grant update (project_ref, name, status, plan_file_ids, plan_set_label, tax_rate, contingency_pct, fee_pct, show_markup,
              livable_sf, gross_sf, pricing_basis, notes) on public.takeoffs to authenticated;
grant insert (id, company_id, takeoff_id, line_id, csi, category, description, qty, unit, rate_cents, basis, cost_source,
              confidence, plan_ref, takeoff_math, source_note, ref_section, observation_ids, removed_reason, ask_sub,
              ask_sub_trade, ask_sub_question) on public.takeoff_lines to authenticated;
grant update (line_id, csi, category, description, qty, unit, rate_cents, basis, cost_source, confidence, plan_ref, takeoff_math,
              source_note, ref_section, observation_ids, removed_reason, ask_sub, ask_sub_trade, ask_sub_question)
  on public.takeoff_lines to authenticated;
grant insert (id, company_id, takeoff_id, kind, pkg, label, body, low_cents, high_cents, line_ids, sort) on public.takeoff_notes to authenticated;
grant update (kind, pkg, label, body, low_cents, high_cents, line_ids, sort) on public.takeoff_notes to authenticated;
create policy takeoffs_money_insert on public.takeoffs for insert to authenticated with check (private.can_money(company_id));
create policy takeoffs_money_update on public.takeoffs for update to authenticated
  using (private.can_money(company_id)) with check (private.can_money(company_id));
create policy takeoffs_money_delete on public.takeoffs for delete to authenticated using (private.can_money(company_id));
create policy takeoff_lines_money_insert on public.takeoff_lines for insert to authenticated with check (private.can_money(company_id));
create policy takeoff_lines_money_update on public.takeoff_lines for update to authenticated
  using (private.can_money(company_id)) with check (private.can_money(company_id));
create policy takeoff_lines_money_delete on public.takeoff_lines for delete to authenticated using (private.can_money(company_id));
create policy takeoff_notes_money_insert on public.takeoff_notes for insert to authenticated with check (private.can_money(company_id));
create policy takeoff_notes_money_update on public.takeoff_notes for update to authenticated
  using (private.can_money(company_id)) with check (private.can_money(company_id));
create policy takeoff_notes_money_delete on public.takeoff_notes for delete to authenticated using (private.can_money(company_id));

-- The database stamps who/when and refuses moving a row to another company or a final estimate being edited.
create or replace function private.estimator_stamp()
returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    if tg_table_name = 'takeoffs' then new.created_by := (select auth.uid()); new.created_at := now(); end if;
  else
    if new.company_id <> old.company_id then raise exception 'Can''t move to another company' using errcode = '42501'; end if;
    if tg_table_name = 'takeoffs' then new.created_by := old.created_by; new.created_at := old.created_at; end if;
  end if;
  new.updated_at := now();
  return new;
end $$;
create trigger takeoffs_stamp before insert or update on public.takeoffs for each row execute function private.estimator_stamp();
create trigger takeoff_lines_stamp before insert or update on public.takeoff_lines for each row execute function private.estimator_stamp();
create trigger takeoff_notes_stamp before insert or update on public.takeoff_notes for each row execute function private.estimator_stamp();

-- Lines of a final or archived estimate are frozen (make a copy to revise).
create or replace function private.takeoff_line_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
declare s text;
begin
  select status into s from public.takeoffs where id = coalesce(new.takeoff_id, old.takeoff_id);
  if s in ('final', 'archived') then raise exception 'This estimate is final' using errcode = '42501'; end if;
  return coalesce(new, old);
end $$;
create trigger takeoff_lines_guard before insert or update or delete on public.takeoff_lines
  for each row execute function private.takeoff_line_guard();
create trigger takeoff_notes_guard before insert or update or delete on public.takeoff_notes
  for each row execute function private.takeoff_line_guard();

-- ---------- functions people use (money people only) ----------
create or replace function private.cost_deny()
returns void language plpgsql set search_path = '' as $$
begin raise exception 'Not allowed' using errcode = '42501'; end $$;

create or replace function public.cost_item_save(p_company uuid, p_id uuid, p_name text, p_unit text, p_div text,
  p_csi text, p_category text, p_notes text, p_retired boolean)
returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare rid uuid; k text := private.vendor_key(p_name);
begin
  if not private.can_money(p_company) then perform private.cost_deny(); end if;
  if k = '' then raise exception 'Name needed' using errcode = '22023'; end if;
  if p_id is null then
    insert into public.cost_items (company_id, name, name_key, unit, div, csi, category, notes, retired, created_by)
    values (p_company, trim(p_name), k, p_unit, p_div, p_csi, p_category, p_notes, coalesce(p_retired, false), (select auth.uid()))
    returning id into rid;
  else
    update public.cost_items set name = trim(p_name), name_key = k, unit = p_unit, div = p_div, csi = p_csi,
           category = p_category, notes = p_notes, retired = coalesce(p_retired, false), updated_at = now()
     where id = p_id and company_id = p_company
    returning id into rid;
    if rid is null then perform private.cost_deny(); end if;
  end if;
  return rid;
end $$;

-- The review queue: accept (optionally pointing it at an item / fixing the unit), or reject.
create or replace function public.cost_observation_decide(p_id uuid, p_accept boolean, p_item uuid, p_unit text, p_note text)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare o public.cost_observations;
begin
  select * into o from public.cost_observations where id = p_id for update;
  if not found or not private.can_money(o.company_id) then perform private.cost_deny(); end if;
  if p_item is not null and not exists (select 1 from public.cost_items where id = p_item and company_id = o.company_id) then
    perform private.cost_deny();
  end if;
  update public.cost_observations
     set status = case when p_accept then 'accepted' else 'rejected' end,
         item_id = coalesce(p_item, item_id), unit = coalesce(p_unit, unit),
         match_note = coalesce(p_note, match_note), decided_by = (select auth.uid()), decided_at = now()
   where id = o.id;
end $$;

create or replace function public.cost_unit_alias_save(p_company uuid, p_raw text, p_unit text, p_factor numeric)
returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare rid uuid;
begin
  if not private.can_money(p_company) then perform private.cost_deny(); end if;
  insert into public.cost_unit_aliases (company_id, raw_key, unit, factor, created_by)
  values (p_company, lower(trim(p_raw)), p_unit, coalesce(p_factor, 1), (select auth.uid()))
  on conflict (company_id, raw_key) do update set unit = excluded.unit, factor = excluded.factor
  returning id into rid;
  return rid;
end $$;

-- ---------- retention (worker, daily; service role only) ----------
-- Accepted prices are the point of the cost book and stay while the company does. Rejected rows go after 400 days.
-- Archived takeoffs go after 7 years. Walkthrough models go after 3 years (rebuild from the plans if needed).
create or replace function public.estimator_retention(p_at timestamptz default now())
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare r jsonb := '{}'::jsonb; n int;
begin
  delete from public.cost_observations where status = 'rejected' and decided_at < p_at - interval '400 days';
  get diagnostics n = row_count; r := r || jsonb_build_object('cost_observations', n);
  delete from public.takeoffs where status = 'archived' and updated_at < p_at - interval '7 years';
  get diagnostics n = row_count; r := r || jsonb_build_object('takeoffs', n);
  delete from public.walkthrough_models where created_at < p_at - interval '3 years';
  get diagnostics n = row_count; r := r || jsonb_build_object('walkthrough_models', n);
  return r;
end $$;

-- ---------- function grants ----------
revoke all on function private.cost_unit_ok(text), private.estimator_stamp(), private.takeoff_line_guard(), private.cost_deny()
  from public, anon;
grant execute on function private.cost_unit_ok(text) to authenticated, service_role;
revoke all on function public.estimator_retention(timestamptz) from public, anon, authenticated;
grant execute on function public.estimator_retention(timestamptz) to service_role;
revoke all on function public.cost_item_save(uuid, uuid, text, text, text, text, text, text, boolean),
  public.cost_observation_decide(uuid, boolean, uuid, text, text), public.cost_unit_alias_save(uuid, text, text, numeric)
  from public, anon;
grant execute on function public.cost_item_save(uuid, uuid, text, text, text, text, text, text, boolean),
  public.cost_observation_decide(uuid, boolean, uuid, text, text), public.cost_unit_alias_save(uuid, text, text, numeric)
  to authenticated;
