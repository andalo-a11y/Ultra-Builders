-- 0030: Estimator — cost book with price history, invoice-price review queue, per-project estimates, walkthrough models.
-- Plan: docs/plans/estimator.md (owner decisions 2026-12-09, §0). DATA-MAP §8s. Rules: the owner's Estimating System
-- Playbook (estimator-sources/private/ESTIMATING_PLAYBOOK.md, git-ignored) wins over anything else.
-- NOT APPLIED to production by Claude: the owner runs this file (docs/runbooks/estimator.md).
--
-- Who can do what (RLS, grants and security-definer functions; attack tests in supabase/tests/estimator.sql):
--   * Everything with a price in it (cost book, settings, estimates) is readable only by money people:
--     owner/admin/office, or field staff with the money switch (private.can_money, 0009). Field staff without the switch,
--     clients, subs (Portals) and other companies get no rows.
--   * NEW PRICES are approved by office and admin only (owner decision 2026-12-09; the owner role has every admin right,
--     so it counts as admin). That is private.is_manager. A field person with the money switch can read prices and edit
--     estimates, but cannot accept, reject or add a price, change the catalog, units or company defaults.
--   * cost_observations = price history: every priced line seen (invoice, quote, credit, pay app, labor sheet, legacy book,
--     manual). Nobody edits a price; a correction is a new observation. Worker/import rows from invoices arrive 'pending'.
--   * Estimates (takeoffs + lines + notes) belong to one Hub project (project_ref) and are written by money people
--     directly (RLS + column grants); totals, creator and timestamps are set by the database. Delivered or archived
--     estimates are frozen.
--   * Imports (the Master Cost Book artifact and the Appel estimate) come in through the Projects-app sync key, like
--     hub_sync_write: estimator_sync_costbook / estimator_sync_settings / estimator_sync_estimate.
--   * walkthrough_models: staff can view; only the worker writes (later phase). No money in them.
-- Every table: company_id, RLS on, anon gets nothing. Money: estimate rates/totals in integer cents; cost-book unit
-- prices in dollars with 4 decimals (nails and screws cost fractions of a cent). Never stored: worker names with hours,
-- SSNs/EINs, bank/card numbers (private.no_c3 on every free-text field), file contents (plans stay in hub_files).

-- ---------- units ("EA", "LF", "MBF", "4WK", "LS-equiv"; "BX/50" is an alias → BOX) ----------
-- Letters, digits and / . % $ - only (no spaces or punctuation that could carry anything else), at most 12 characters.
create or replace function private.cost_unit_ok(u text)
returns boolean language sql immutable set search_path = '' as $$
  select u is null or u ~ '^[A-Za-z0-9$][A-Za-z0-9/.%$-]{0,11}$'
$$;

-- ======================================================================================================
-- Company defaults and the cost book's reference tables (one row per company)
-- ======================================================================================================
create table public.estimator_settings (
  company_id       uuid primary key references public.companies (id) on delete cascade,
  fee_pct          numeric(5, 2) not null default 15 check (fee_pct between 0 and 50),          -- × hard cost
  contingency_pct  numeric(5, 2) not null default 12 check (contingency_pct between 0 and 50),  -- × hard cost
  escalation_pct   numeric(5, 2) not null default 4 check (escalation_pct between 0 and 25),    -- per year, to midpoint
  benchmark_names  text not null default 'anonymous' check (benchmark_names in ('anonymous', 'address')),
  brand            jsonb not null default '{}' check (jsonb_typeof(brand) = 'object' and octet_length(brand::text) <= 20000
                     and private.no_c3(brand::text)),     -- company facts for the cover/footer (playbook §1)
  tax_rates        jsonb not null default '[]' check (jsonb_typeof(tax_rates) = 'array' and octet_length(tax_rates::text) <= 200000),
  labor_rates      jsonb not null default '[]' check (jsonb_typeof(labor_rates) = 'array' and octet_length(labor_rates::text) <= 400000
                     and private.no_c3(labor_rates::text)),  -- by role and rate only, never a worker's name
  sources          jsonb not null default '[]' check (jsonb_typeof(sources) = 'array' and octet_length(sources::text) <= 400000
                     and private.no_c3(sources::text)),
  updated_by       uuid,
  updated_at       timestamptz not null default now()
);
comment on table public.estimator_settings is 'DATA-MAP §8s. Estimator defaults (fee 15%, contingency 12%, escalation 4%/yr), company facts for exports, observed tax and labor rates. Money people read; office/admin change.';

-- ======================================================================================================
-- Cost book
-- ======================================================================================================
-- One row per thing we buy or do, in one unit ("2x6x16 SPF #2", LF). Prices live in cost_observations.
create table public.cost_items (
  id          uuid primary key default gen_random_uuid(),
  company_id  uuid not null references public.companies (id) on delete cascade,
  div         text check (div ~ '^[0-9]{2}$'),                                -- CSI division, e.g. 06
  csi         text check (csi ~ '^[0-9]{2}( [0-9]{2}){0,2}$'),               -- CSI MasterFormat, e.g. 06 11 00
  category    text check (char_length(category) <= 80 and private.no_c3(category)),
  name        text not null check (char_length(name) between 1 and 300 and private.no_c3(name)),
  name_key    text not null check (char_length(name_key) between 1 and 300),
  unit        text not null check (private.cost_unit_ok(unit)),
  quote_only  boolean not null default false,                                 -- only quotes/bids, no invoice yet
  notes       text check (char_length(notes) <= 1000 and private.no_c3(notes)),
  retired     boolean not null default false,
  created_by  uuid,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (company_id, name_key, unit),
  unique (id, company_id)
);
create index cost_items_div on public.cost_items (company_id, div, category);
comment on table public.cost_items is 'DATA-MAP §8s. Cost book catalog (name, unit, CSI division, category). Money people read; office/admin change (cost_item_save).';

-- Price history. source_ref = where it came from (hub path of the invoice, "costbook:<row>" for the imported Master Cost
-- Book). line_hash = sha256 of the line; the same line arriving twice (forwarded, re-sent, re-imported) is stored once.
create table public.cost_observations (
  id               uuid primary key default gen_random_uuid(),
  company_id       uuid not null references public.companies (id) on delete cascade,
  item_id          uuid,
  source_kind      text not null check (source_kind in ('invoice', 'credit', 'quote', 'pay_app', 'labor_sheet', 'budget',
                     'legacy', 'manual')),
  source_ref       text not null check (char_length(source_ref) between 1 and 300 and private.no_c3(source_ref)),
  doc_hash         text check (doc_hash ~ '^[0-9a-f]{64}$'),
  line_no          int check (line_no between 0 and 100000),
  line_hash        text not null check (line_hash ~ '^[0-9a-f]{64}$'),
  vendor           text check (char_length(vendor) <= 200 and private.no_c3(vendor)),
  vendor_key       text check (char_length(vendor_key) <= 200),
  own_crew         boolean not null default false,       -- our payroll crew (EAS Framing, UB labor): never a sub, no waiver
  project_ref      text check (project_ref ~ '^[A-Za-z0-9_.~:@+-]{1,200}$'),  -- Hub project id, when known
  project_label    text check (char_length(project_label) <= 160 and private.no_c3(project_label)),
  observed_on      date not null check (observed_on between date '2000-01-01' and date '2100-01-01'),
  description      text not null check (char_length(description) between 1 and 500 and private.no_c3(description)),
  qty              numeric(16, 4) check (qty is null or (qty > -1000000000 and qty < 1000000000)),
  unit_raw         text check (char_length(unit_raw) <= 40 and private.no_c3(unit_raw)),
  unit             text check (private.cost_unit_ok(unit)),
  unit_cost        numeric(16, 4) check (unit_cost is null or (unit_cost > -1000000000 and unit_cost < 1000000000)),  -- dollars
  line_total       numeric(16, 2) check (line_total is null or (line_total > -1000000000 and line_total < 1000000000)),
  tax_rate         numeric(6, 4) check (tax_rate is null or tax_rate between 0 and 0.25),
  confidence       text not null check (confidence in ('high', 'medium', 'low')),
  match_note       text check (char_length(match_note) <= 500 and private.no_c3(match_note)),
  status           text not null default 'pending' check (status in ('pending', 'accepted', 'rejected')),
  decided_by       uuid,
  decided_at       timestamptz,
  created_at       timestamptz not null default now(),
  unique (company_id, line_hash),
  foreign key (item_id, company_id) references public.cost_items (id, company_id) on delete set null (item_id),
  check (status = 'pending' or decided_at is not null),
  check (status <> 'accepted' or (item_id is not null and unit is not null and unit_cost is not null))
);
create index cost_observations_item on public.cost_observations (company_id, item_id, observed_on desc);
create index cost_observations_queue on public.cost_observations (company_id, created_at) where status = 'pending';
comment on table public.cost_observations is 'DATA-MAP §8s. Price history: every unit price seen (vendor, date, project, source document, qty, unit, price). Invoice prices arrive pending; office/admin accept or reject (cost_observation_decide).';

-- Vendor spellings of units: "bx/50" → BOX ×50, "lin ft" → LF.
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
comment on table public.cost_unit_aliases is 'DATA-MAP §8s. Unit spellings → standard unit. Money people read; office/admin change (cost_unit_alias_save).';

-- ======================================================================================================
-- Estimates: one per plan set of a Hub project, in the playbook's format (§7 line schema, §10 markups, §13 workbook).
-- ======================================================================================================
create table public.takeoffs (
  id               uuid primary key default gen_random_uuid(),
  company_id       uuid not null references public.companies (id) on delete cascade,
  project_ref      text not null check (project_ref ~ '^[A-Za-z0-9_.~:@+-]{1,200}$'),   -- the Hub project it belongs to
  name             text not null check (char_length(name) between 1 and 160 and private.no_c3(name)),
  status           text not null default 'intake' check (status in ('intake', 'plans_read', 'pricing', 'pm_review',
                     'build_qa', 'delivered', 'archived')),                                    -- playbook §22 statuses
  plan_file_ids    text[] not null default '{}' check (private.text_list_ok(plan_file_ids, 50, 64)),  -- hub_files ids
  plan_set_label   text check (char_length(plan_set_label) <= 160 and private.no_c3(plan_set_label)),
  tax_rate         numeric(6, 4) not null default 0 check (tax_rate between 0 and 0.25),       -- on material lines only
  contingency_pct  numeric(5, 2) not null default 12 check (contingency_pct between 0 and 50), -- × hard cost
  fee_pct          numeric(5, 2) not null default 15 check (fee_pct between 0 and 50),         -- × hard cost
  escalation_pct   numeric(5, 2) not null default 4 check (escalation_pct between 0 and 25),
  show_markup      boolean not null default true,   -- owner 2026-12-09: clients see fee and contingency %
  livable_sf       numeric(10, 1) check (livable_sf is null or livable_sf between 0 and 1000000),
  gross_sf         numeric(10, 1) check (gross_sf is null or gross_sf between 0 and 1000000),
  pricing_basis    text check (char_length(pricing_basis) <= 200 and private.no_c3(pricing_basis)),
  facts            jsonb not null default '{}' check (jsonb_typeof(facts) = 'object' and octet_length(facts::text) <= 200000
                     and private.no_c3(facts::text)),  -- project.json: address, owner, architect, tagline, sheet map, prior estimate, benchmarks
  source           text not null default 'app' check (source in ('app', 'import')),
  notes            text check (char_length(notes) <= 4000 and private.no_c3(notes)),
  created_by       uuid,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (id, company_id)
);
create index takeoffs_project on public.takeoffs (company_id, project_ref);
comment on table public.takeoffs is 'DATA-MAP §8s. Estimates per Hub project (plan set, status, tax/contingency/fee, SF, project facts). Money people read and write.';

create table public.takeoff_lines (
  id              uuid primary key default gen_random_uuid(),
  company_id      uuid not null,
  takeoff_id      uuid not null,
  line_id         text not null check (line_id ~ '^(P[0-9]{2}|PM)-[0-9]{3,4}$'),          -- Line ID: package + sequence
  csi             text not null check (csi ~ '^[0-9]{2} [0-9]{2} [0-9]{2}$'),               -- CSI Code
  category        text check (char_length(category) <= 80 and private.no_c3(category)),
  description     text not null check (char_length(description) between 1 and 600 and private.no_c3(description)),
  qty             numeric(14, 4) check (qty is null or (qty >= 0 and qty < 1000000000)),
  unit            text check (private.cost_unit_ok(unit)),
  rate_cents      bigint check (private.money_ok(rate_cents) and coalesce(rate_cents, 0) >= 0),   -- Unit Cost (pre-tax, no markup)
  total_cents     bigint generated always as (round(coalesce(qty, 0) * coalesce(rate_cents, 0))::bigint) stored
                  check (private.money_ok(total_cents)),                                      -- Extended
  basis           text not null default 'allowance' check (basis in ('material', 'sub', 'labor', 'equipment', 'allowance')),
  cost_source     text not null default 'ALLOWANCE' check (cost_source in ('DB INVOICE', 'DB LEGACY', 'BENCHMARK', 'MARKET', 'ALLOWANCE')),
  confidence      text not null default 'low' check (confidence in ('high', 'med', 'low')),
  plan_ref        text check (char_length(plan_ref) <= 200 and private.no_c3(plan_ref)),
  takeoff_math    text check (char_length(takeoff_math) <= 2000 and private.no_c3(takeoff_math) and takeoff_math !~ '^\s*='),
  source_note     text check (char_length(source_note) <= 600 and private.no_c3(source_note)),  -- "Vendor | Project | item | $x (YYYY-MM) ×esc"
  note            text check (char_length(note) <= 1000 and private.no_c3(note)),
  ref_section     smallint check (ref_section between 1 and 99),                                 -- REV2 §
  observation_ids uuid[] not null default '{}' check (cardinality(observation_ids) <= 20),
  trace           jsonb not null default '{}' check (jsonb_typeof(trace) = 'object' and octet_length(trace::text) <= 6000
                    and private.no_c3(trace::text)),                                             -- Cost Trace K–X
  removed_reason  text check (char_length(removed_reason) <= 500 and private.no_c3(removed_reason)),  -- PM removal
  ask_sub         boolean not null default false,
  ask_sub_trade   text check (char_length(ask_sub_trade) <= 80 and private.no_c3(ask_sub_trade)),
  ask_sub_question text check (char_length(ask_sub_question) <= 500 and private.no_c3(ask_sub_question)),
  sort            int not null default 0 check (sort between 0 and 1000000),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (takeoff_id, line_id),
  foreign key (takeoff_id, company_id) references public.takeoffs (id, company_id) on delete cascade
);
comment on table public.takeoff_lines is 'DATA-MAP §8s. Estimate lines (CSI, qty, unit, our unit cost, basis, cost source, confidence, plan ref, takeoff math, source, ask-a-sub). Extended computed by the database.';

-- The other tabs: Assumptions & RFIs, Exclusions, Alternates & Risk, PM notes, Plan Index, REV2 sections.
create table public.takeoff_notes (
  id           uuid primary key default gen_random_uuid(),
  company_id   uuid not null,
  takeoff_id   uuid not null,
  kind         text not null check (kind in ('assumption', 'rfi', 'pm_note', 'exclusion', 'alternate', 'risk', 'plan_sheet', 'rev2')),
  pkg          text check (pkg ~ '^(P[0-9]{2}|PM|ALL)$'),
  label        text check (char_length(label) <= 40 and private.no_c3(label)),          -- "D-1", risk #, sheet id, REV2 §
  body         text not null check (char_length(body) between 1 and 2000 and private.no_c3(body)),
  detail       text check (char_length(detail) <= 2000 and private.no_c3(detail)),       -- notes / comment / why
  low_cents    bigint check (private.money_ok(low_cents)),     -- alternate direct cost (negative = deduct) / risk low / REV2 value
  high_cents   bigint check (private.money_ok(high_cents)),    -- risk high
  line_ids     text[] not null default '{}' check (private.text_list_ok(line_ids, 60, 10)),
  extra        jsonb not null default '{}' check (jsonb_typeof(extra) = 'object' and octet_length(extra::text) <= 4000
                 and private.no_c3(extra::text)),               -- alternate fractions, risk carried/owner, sheet page/scope
  sort         int not null default 0 check (sort between 0 and 1000000),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  foreign key (takeoff_id, company_id) references public.takeoffs (id, company_id) on delete cascade
);
create index takeoff_notes_takeoff on public.takeoff_notes (takeoff_id, kind, sort);
comment on table public.takeoff_notes is 'DATA-MAP §8s. Assumptions, RFIs, exclusions, alternates, risks, PM notes, plan index and prior-estimate sections of an estimate. Money people read and write.';

-- ======================================================================================================
-- Walkthrough models (JSON the viewer draws; no money). Written by the worker in a later phase.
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
  foreach t in array array['estimator_settings', 'cost_items', 'cost_observations', 'cost_unit_aliases', 'takeoffs', 'takeoff_lines',
                           'takeoff_notes', 'walkthrough_models'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
  end loop;
  foreach t in array array['estimator_settings', 'cost_items', 'cost_observations', 'cost_unit_aliases', 'takeoffs', 'takeoff_lines', 'takeoff_notes'] loop
    execute format('create policy %I on public.%I for select to authenticated using (private.can_money(company_id))', t || '_money_read', t);
  end loop;
end $$;
create policy walkthrough_models_staff_read on public.walkthrough_models for select to authenticated using (private.is_staff(company_id));

-- Unit rates per item from ACCEPTED prices (what estimates price from): count, low / median / high, latest and its date,
-- vendors, projects, and the trend: median of the last 12 months vs. the 12 before (prices move both ways; website
-- "How we price"). security_invoker: the reader's own RLS applies, so only money people get rows.
create view public.cost_item_rates with (security_invoker = true) as
  select i.company_id, i.id as item_id, i.div, i.csi, i.category, i.name, i.unit, i.quote_only, i.retired,
         count(o.id)::int as n,
         min(o.unit_cost) as lo,
         (percentile_cont(0.5) within group (order by o.unit_cost))::numeric(16, 4) as median,
         max(o.unit_cost) as hi,
         (array_agg(o.unit_cost order by o.observed_on desc, o.created_at desc))[1] as latest,
         max(o.observed_on) as last_on,
         min(o.observed_on) as first_on,
         count(distinct o.vendor_key)::int as vendors,
         (array_agg(distinct o.vendor) filter (where o.vendor is not null))[1:6] as vendor_names,
         (array_agg(distinct o.project_label) filter (where o.project_label is not null))[1:6] as projects,
         (percentile_cont(0.5) within group (order by o.unit_cost) filter (where o.observed_on > current_date - 365))::numeric(16, 4) as median_12m,
         (percentile_cont(0.5) within group (order by o.unit_cost) filter (where o.observed_on <= current_date - 365
            and o.observed_on > current_date - 730))::numeric(16, 4) as median_prev_12m
    from public.cost_items i
    join public.cost_observations o on o.item_id = i.id and o.company_id = i.company_id and o.status = 'accepted'
   group by i.company_id, i.id;
revoke all on public.cost_item_rates from anon, authenticated;
grant select on public.cost_item_rates to authenticated;

-- Estimates: money people write directly, column by column. Never writable: created_by/created_at/updated_at (stamped
-- below), total_cents (computed), source, and company_id / takeoff_id after insert (a row can't move to another company).
grant delete on public.takeoffs, public.takeoff_lines, public.takeoff_notes to authenticated;
grant insert (id, company_id, project_ref, name, status, plan_file_ids, plan_set_label, tax_rate, contingency_pct, fee_pct,
              escalation_pct, show_markup, livable_sf, gross_sf, pricing_basis, facts, notes) on public.takeoffs to authenticated;
grant update (name, status, plan_file_ids, plan_set_label, tax_rate, contingency_pct, fee_pct, escalation_pct, show_markup,
              livable_sf, gross_sf, pricing_basis, facts, notes) on public.takeoffs to authenticated;
grant insert (id, company_id, takeoff_id, line_id, csi, category, description, qty, unit, rate_cents, basis, cost_source,
              confidence, plan_ref, takeoff_math, source_note, note, ref_section, observation_ids, trace, removed_reason, ask_sub,
              ask_sub_trade, ask_sub_question, sort) on public.takeoff_lines to authenticated;
grant update (line_id, csi, category, description, qty, unit, rate_cents, basis, cost_source, confidence, plan_ref, takeoff_math,
              source_note, note, ref_section, observation_ids, trace, removed_reason, ask_sub, ask_sub_trade, ask_sub_question, sort)
  on public.takeoff_lines to authenticated;
grant insert (id, company_id, takeoff_id, kind, pkg, label, body, detail, low_cents, high_cents, line_ids, extra, sort)
  on public.takeoff_notes to authenticated;
grant update (kind, pkg, label, body, detail, low_cents, high_cents, line_ids, extra, sort) on public.takeoff_notes to authenticated;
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

-- The database stamps who/when and refuses moving a row to another company.
create or replace function private.estimator_stamp()
returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    if tg_table_name = 'takeoffs' then
      new.created_by := (select auth.uid()); new.created_at := now();
      if (select auth.uid()) is not null then new.source := 'app'; end if;   -- 'import' only through the sync function
    end if;
  else
    if new.company_id <> old.company_id then raise exception 'Can''t move to another company' using errcode = '42501'; end if;
    if tg_table_name = 'takeoffs' then
      new.created_by := old.created_by; new.created_at := old.created_at; new.source := old.source;
      if new.project_ref <> old.project_ref then raise exception 'Can''t move an estimate to another project' using errcode = '42501'; end if;
    end if;
  end if;
  new.updated_at := now();
  return new;
end $$;
create trigger takeoffs_stamp before insert or update on public.takeoffs for each row execute function private.estimator_stamp();
create trigger takeoff_lines_stamp before insert or update on public.takeoff_lines for each row execute function private.estimator_stamp();
create trigger takeoff_notes_stamp before insert or update on public.takeoff_notes for each row execute function private.estimator_stamp();

-- Lines and notes of a delivered or archived estimate are frozen (move it back to PM review, or copy it, to revise).
create or replace function private.takeoff_line_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
declare s text;
begin
  -- the sync import replacing its own copy, or retention (never a signed-in person, whatever they set)
  if current_setting('estimator.sync', true) = 'on' and (select auth.uid()) is null then return coalesce(new, old); end if;
  select status into s from public.takeoffs where id = coalesce(new.takeoff_id, old.takeoff_id);
  if s in ('delivered', 'archived') then raise exception 'This estimate is delivered; move it back to PM review to change it' using errcode = '42501'; end if;
  return coalesce(new, old);
end $$;
create trigger takeoff_lines_guard before insert or update or delete on public.takeoff_lines
  for each row execute function private.takeoff_line_guard();
create trigger takeoff_notes_guard before insert or update or delete on public.takeoff_notes
  for each row execute function private.takeoff_line_guard();

-- ---------- functions people use: office/admin (private.is_manager) only ----------
create or replace function private.cost_deny()
returns void language plpgsql set search_path = '' as $$
begin raise exception 'Only office or admin can change prices' using errcode = '42501'; end $$;

create or replace function private.cost_name_key(p text)
returns text language sql immutable set search_path = '' as $$
  select left(trim(regexp_replace(lower(coalesce(p, '')), '[^a-z0-9/."'' -]+', ' ', 'g')), 300)
$$;

create or replace function public.cost_item_save(p_company uuid, p_id uuid, p_name text, p_unit text, p_div text,
  p_csi text, p_category text, p_notes text, p_retired boolean)
returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare rid uuid; k text := private.cost_name_key(p_name);
begin
  if not private.is_manager(p_company) then perform private.cost_deny(); end if;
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

-- The review queue: accept (optionally pointing it at an item / fixing the unit), or reject. Office and admin only.
create or replace function public.cost_observation_decide(p_id uuid, p_accept boolean, p_item uuid, p_unit text, p_note text)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare o public.cost_observations;
begin
  select * into o from public.cost_observations where id = p_id for update;
  if not found or not private.is_manager(o.company_id) then perform private.cost_deny(); end if;
  if p_item is not null and not exists (select 1 from public.cost_items where id = p_item and company_id = o.company_id) then
    perform private.cost_deny();
  end if;
  update public.cost_observations
     set status = case when p_accept then 'accepted' else 'rejected' end,
         item_id = coalesce(p_item, item_id), unit = coalesce(p_unit, unit),
         match_note = coalesce(p_note, match_note), decided_by = (select auth.uid()), decided_at = now()
   where id = o.id;
end $$;

-- A price typed by office/admin (a phone quote, the owner's labor rates). Goes straight in as accepted, stamped.
create or replace function public.cost_price_add(p_company uuid, p_item uuid, p_on date, p_vendor text, p_unit_cost numeric,
  p_qty numeric, p_note text, p_own_crew boolean)
returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare it public.cost_items; rid uuid;
begin
  if not private.is_manager(p_company) then perform private.cost_deny(); end if;
  select * into it from public.cost_items where id = p_item and company_id = p_company;
  if not found then perform private.cost_deny(); end if;
  if p_unit_cost is null or p_unit_cost < 0 or p_unit_cost = 'NaN'::numeric then raise exception 'Price needed' using errcode = '22023'; end if;
  insert into public.cost_observations (company_id, item_id, source_kind, source_ref, line_hash, vendor, vendor_key, own_crew,
    observed_on, description, qty, unit, unit_cost, line_total, confidence, match_note, status, decided_by, decided_at)
  values (p_company, it.id, 'manual', 'manual:' || (select auth.uid()),
    encode(extensions.digest(p_company::text || '|' || it.id::text || '|' || gen_random_uuid()::text, 'sha256'), 'hex'),
    nullif(trim(p_vendor), ''), private.vendor_key(p_vendor), coalesce(p_own_crew, false), coalesce(p_on, current_date),
    it.name, p_qty, it.unit, p_unit_cost, case when p_qty is null then null else round(p_qty * p_unit_cost, 2) end,
    'medium', p_note, 'accepted', (select auth.uid()), now())
  returning id into rid;
  return rid;
end $$;

create or replace function public.cost_unit_alias_save(p_company uuid, p_raw text, p_unit text, p_factor numeric)
returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare rid uuid;
begin
  if not private.is_manager(p_company) then perform private.cost_deny(); end if;
  insert into public.cost_unit_aliases (company_id, raw_key, unit, factor, created_by)
  values (p_company, lower(trim(p_raw)), p_unit, coalesce(p_factor, 1), (select auth.uid()))
  on conflict (company_id, raw_key) do update set unit = excluded.unit, factor = excluded.factor
  returning id into rid;
  return rid;
end $$;

-- Company defaults (markups, company facts for the cover). Office/admin. Only the listed keys are taken.
create or replace function public.estimator_settings_save(p_company uuid, p jsonb)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  if not private.is_manager(p_company) then perform private.cost_deny(); end if;
  if jsonb_typeof(p) <> 'object' then raise exception 'bad settings' using errcode = '22023'; end if;
  insert into public.estimator_settings (company_id, fee_pct, contingency_pct, escalation_pct, benchmark_names, brand, updated_by)
  values (p_company, coalesce((p ->> 'fee_pct')::numeric, 15), coalesce((p ->> 'contingency_pct')::numeric, 12),
          coalesce((p ->> 'escalation_pct')::numeric, 4), coalesce(p ->> 'benchmark_names', 'anonymous'),
          coalesce(p -> 'brand', '{}'::jsonb), (select auth.uid()))
  on conflict (company_id) do update set
    fee_pct = coalesce((p ->> 'fee_pct')::numeric, public.estimator_settings.fee_pct),
    contingency_pct = coalesce((p ->> 'contingency_pct')::numeric, public.estimator_settings.contingency_pct),
    escalation_pct = coalesce((p ->> 'escalation_pct')::numeric, public.estimator_settings.escalation_pct),
    benchmark_names = coalesce(p ->> 'benchmark_names', public.estimator_settings.benchmark_names),
    brand = coalesce(p -> 'brand', public.estimator_settings.brand),
    updated_by = (select auth.uid()), updated_at = now();
end $$;

-- ---------- imports through the Projects-app sync key (scripts/costbook-import.mjs, scripts/estimate-import.mjs) ----------
-- Up to 2,000 cost-book rows per call: each row names its item (div, category, name, unit) and one priced line. Items are
-- found or created; the line is skipped if its hash is already there. Rows from the curated Master Cost Book come in
-- 'accepted' (status in the row); new invoice prices come in 'pending' for office/admin.
-- A row the table's checks refuse (bank or tax-ID text, a bad unit or date) is skipped, never stored, and reported back
-- by its position (skipped / skipped_rows) so one bad line doesn't stop the rest of the batch.
create or replace function public.estimator_sync_costbook(p_rows jsonb)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare cid uuid := private.hub_sync_company(); r jsonb; it uuid; k text; u text; n_new int := 0; n_seen int := 0; n_items int := 0;
  n_skip int := 0; skipped jsonb := '[]'; i int := -1; made boolean;
begin
  if cid is null then raise exception 'not allowed' using errcode = '42501'; end if;
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 2000 then raise exception 'send at most 2000 rows' using errcode = '22023'; end if;
  for r in select * from jsonb_array_elements(p_rows) loop
   i := i + 1; it := null; made := false;
   begin
    k := private.cost_name_key(r ->> 'name'); u := r ->> 'unit';
    if k = '' or u is null then raise exception 'row without item name or unit' using errcode = '23514'; end if;
    select id into it from public.cost_items where company_id = cid and name_key = k and unit = u;
    if it is null then
      insert into public.cost_items (company_id, div, csi, category, name, name_key, unit, quote_only)
      values (cid, r ->> 'div', r ->> 'csi', left(r ->> 'category', 80), left(trim(r ->> 'name'), 300), k, u,
              coalesce((r ->> 'quote_only')::boolean, false))
      returning id into it;
      made := true;
    end if;
    insert into public.cost_observations (company_id, item_id, source_kind, source_ref, line_no, line_hash, vendor, vendor_key,
      own_crew, project_label, observed_on, description, qty, unit_raw, unit, unit_cost, line_total, tax_rate, confidence,
      match_note, status, decided_at)
    values (cid, it, r ->> 'kind', r ->> 'ref', (r ->> 'line_no')::int, r ->> 'hash', left(r ->> 'vendor', 200),
      private.vendor_key(r ->> 'vendor'), coalesce((r ->> 'own_crew')::boolean, false), left(r ->> 'project', 160),
      (r ->> 'on')::date, left(coalesce(nullif(r ->> 'description', ''), r ->> 'name'), 500), (r ->> 'qty')::numeric,
      left(r ->> 'unit_raw', 40), u, (r ->> 'unit_cost')::numeric, (r ->> 'line_total')::numeric, (r ->> 'tax')::numeric,
      coalesce(r ->> 'confidence', 'medium'), left(r ->> 'note', 500), coalesce(r ->> 'status', 'pending'),
      case when coalesce(r ->> 'status', 'pending') = 'pending' then null else now() end)
    on conflict (company_id, line_hash) do nothing;
    if found then n_new := n_new + 1; else n_seen := n_seen + 1; end if;
    if made then n_items := n_items + 1; end if;
   exception when check_violation or invalid_text_representation or invalid_datetime_format or datetime_field_overflow
                  or numeric_value_out_of_range or string_data_right_truncation or not_null_violation or foreign_key_violation then
    n_skip := n_skip + 1;
    if jsonb_array_length(skipped) < 50 then skipped := skipped || jsonb_build_array(jsonb_build_object('row', i, 'why', left(sqlerrm, 120))); end if;
   end;
  end loop;
  return jsonb_build_object('items_created', n_items, 'prices_added', n_new, 'already_there', n_seen, 'skipped', n_skip,
                            'skipped_rows', skipped);
end $$;

-- The reference tables of the cost book (observed tax rates, labor rates by role, source documents). Replaces them.
create or replace function public.estimator_sync_settings(p jsonb)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare cid uuid := private.hub_sync_company();
begin
  if cid is null then raise exception 'not allowed' using errcode = '42501'; end if;
  if jsonb_typeof(p) <> 'object' then raise exception 'bad settings' using errcode = '22023'; end if;
  insert into public.estimator_settings (company_id, tax_rates, labor_rates, sources, brand)
  values (cid, coalesce(p -> 'tax_rates', '[]'), coalesce(p -> 'labor_rates', '[]'), coalesce(p -> 'sources', '[]'),
          coalesce(p -> 'brand', '{}'))
  on conflict (company_id) do update set
    tax_rates = coalesce(p -> 'tax_rates', public.estimator_settings.tax_rates),
    labor_rates = coalesce(p -> 'labor_rates', public.estimator_settings.labor_rates),
    sources = coalesce(p -> 'sources', public.estimator_settings.sources),
    brand = case when p ? 'brand' and public.estimator_settings.brand = '{}'::jsonb then p -> 'brand' else public.estimator_settings.brand end,
    updated_at = now();
end $$;

-- One finished estimate (the Appel import): replaces the earlier import of the same project + name, never an estimate
-- made in the app. p = {name, status, plan_set_label, tax_rate, contingency_pct, fee_pct, escalation_pct, show_markup,
-- livable_sf, gross_sf, pricing_basis, facts, lines: [...], notes: [...]}.
create or replace function public.estimator_sync_estimate(p_project text, p jsonb)
returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare cid uuid := private.hub_sync_company(); tid uuid; l jsonb; n jsonb;
begin
  if cid is null then raise exception 'not allowed' using errcode = '42501'; end if;
  if jsonb_typeof(p) <> 'object' or jsonb_typeof(p -> 'lines') <> 'array' or jsonb_array_length(p -> 'lines') > 5000
     or jsonb_typeof(coalesce(p -> 'notes', '[]')) <> 'array' or jsonb_array_length(coalesce(p -> 'notes', '[]')) > 3000 then
    raise exception 'bad estimate' using errcode = '22023';
  end if;
  if not exists (select 1 from public.hub_docs where company_id = cid and path = 'projects/' || p_project) then
    raise exception 'no such Hub project: %', p_project using errcode = '22023';
  end if;
  perform set_config('estimator.sync', 'on', true);
  delete from public.takeoffs where company_id = cid and project_ref = p_project and name = p ->> 'name' and source = 'import';
  insert into public.takeoffs (company_id, project_ref, name, status, plan_set_label, tax_rate, contingency_pct, fee_pct,
    escalation_pct, show_markup, livable_sf, gross_sf, pricing_basis, facts, source)
  values (cid, p_project, p ->> 'name', coalesce(p ->> 'status', 'delivered'), p ->> 'plan_set_label',
    coalesce((p ->> 'tax_rate')::numeric, 0), coalesce((p ->> 'contingency_pct')::numeric, 12), coalesce((p ->> 'fee_pct')::numeric, 15),
    coalesce((p ->> 'escalation_pct')::numeric, 4), coalesce((p ->> 'show_markup')::boolean, true),
    (p ->> 'livable_sf')::numeric, (p ->> 'gross_sf')::numeric, p ->> 'pricing_basis', coalesce(p -> 'facts', '{}'), 'import')
  returning id into tid;
  for l in select * from jsonb_array_elements(p -> 'lines') loop
    insert into public.takeoff_lines (company_id, takeoff_id, line_id, csi, category, description, qty, unit, rate_cents, basis,
      cost_source, confidence, plan_ref, takeoff_math, source_note, note, ref_section, trace, removed_reason, sort)
    values (cid, tid, l ->> 'line_id', l ->> 'csi', l ->> 'category', l ->> 'description', (l ->> 'qty')::numeric, l ->> 'unit',
      (l ->> 'rate_cents')::bigint, coalesce(l ->> 'basis', 'allowance'), coalesce(l ->> 'cost_source', 'ALLOWANCE'),
      coalesce(l ->> 'confidence', 'low'), l ->> 'plan_ref', l ->> 'takeoff_math', l ->> 'source_note', l ->> 'note',
      (l ->> 'ref_section')::smallint, coalesce(l -> 'trace', '{}'), l ->> 'removed_reason', coalesce((l ->> 'sort')::int, 0));
  end loop;
  for n in select * from jsonb_array_elements(coalesce(p -> 'notes', '[]')) loop
    insert into public.takeoff_notes (company_id, takeoff_id, kind, pkg, label, body, detail, low_cents, high_cents, line_ids, extra, sort)
    values (cid, tid, n ->> 'kind', n ->> 'pkg', n ->> 'label', n ->> 'body', n ->> 'detail', (n ->> 'low_cents')::bigint,
      (n ->> 'high_cents')::bigint, coalesce((select array_agg(x) from jsonb_array_elements_text(n -> 'line_ids') x), '{}'),
      coalesce(n -> 'extra', '{}'), coalesce((n ->> 'sort')::int, 0));
  end loop;
  perform set_config('estimator.sync', 'off', true);
  return tid;
end $$;

-- ---------- retention (worker, daily; service role only) ----------
-- Accepted prices are the cost book and stay while the company does. Rejected rows go after 400 days.
-- Archived estimates go after 7 years. Walkthrough models go after 3 years (rebuild from the plans if needed).
create or replace function public.estimator_retention(p_at timestamptz default now())
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare r jsonb := '{}'::jsonb; n int;
begin
  delete from public.cost_observations where status = 'rejected' and decided_at < p_at - interval '400 days';
  get diagnostics n = row_count; r := r || jsonb_build_object('cost_observations', n);
  perform set_config('estimator.sync', 'on', true);
  delete from public.takeoffs where status = 'archived' and updated_at < p_at - interval '7 years';
  get diagnostics n = row_count; r := r || jsonb_build_object('takeoffs', n);
  perform set_config('estimator.sync', 'off', true);
  delete from public.walkthrough_models where created_at < p_at - interval '3 years';
  get diagnostics n = row_count; r := r || jsonb_build_object('walkthrough_models', n);
  return r;
end $$;

-- ---------- function grants ----------
revoke all on function private.cost_unit_ok(text), private.estimator_stamp(), private.takeoff_line_guard(), private.cost_deny(),
  private.cost_name_key(text) from public, anon;
grant execute on function private.cost_unit_ok(text), private.cost_name_key(text) to authenticated, service_role;
revoke all on function public.estimator_retention(timestamptz) from public, anon, authenticated;
grant execute on function public.estimator_retention(timestamptz) to service_role;
revoke all on function public.cost_item_save(uuid, uuid, text, text, text, text, text, text, boolean),
  public.cost_observation_decide(uuid, boolean, uuid, text, text), public.cost_unit_alias_save(uuid, text, text, numeric),
  public.cost_price_add(uuid, uuid, date, text, numeric, numeric, text, boolean), public.estimator_settings_save(uuid, jsonb)
  from public, anon;
grant execute on function public.cost_item_save(uuid, uuid, text, text, text, text, text, text, boolean),
  public.cost_observation_decide(uuid, boolean, uuid, text, text), public.cost_unit_alias_save(uuid, text, text, numeric),
  public.cost_price_add(uuid, uuid, date, text, numeric, numeric, text, boolean), public.estimator_settings_save(uuid, jsonb)
  to authenticated;
-- The sync-key imports are called by the import scripts with the publishable key + the sync key header (like hub_sync_write).
revoke all on function public.estimator_sync_costbook(jsonb), public.estimator_sync_settings(jsonb),
  public.estimator_sync_estimate(text, jsonb) from public;
grant execute on function public.estimator_sync_costbook(jsonb), public.estimator_sync_settings(jsonb),
  public.estimator_sync_estimate(text, jsonb) to anon, authenticated, service_role;
