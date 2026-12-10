-- 0051: "Upload a completed takeoff" on Estimate / Takeoff (owner approval 2026-12-10, "yes to all and build";
-- DATA-MAP §8aj; plan docs/plans/estimator.md "Upload a completed takeoff"; runbook docs/runbooks/takeoff-worker.md).
-- NOT APPLIED to production by Claude: the owner runs this file in the Supabase SQL editor after 0044 and 0045 (it needs
-- the 0030 estimates, the 0044 takeoff queue and the 0045 file rule). It changes no existing data. Until it runs, the
-- website answers {off: true} and hides the upload (src/app/api/estimator/import/route.ts).
--
-- In plain words: an owner, admin or office person can drop a finished takeoff or quote (Excel, CSV, or a PDF) on a job;
-- the website reads the stored file itself (never rows the browser sends), shows the columns it found, and makes a NEW
-- estimate (status PM review, source 'upload') whose every line says which file, sheet and row (or page) it came from.
-- Nothing is invented: a line with a price must say where the price came from; a line without a quantity or a price is
-- low confidence ("Needs input"); a cost-book price must name the cost-book item. The cost book itself is never changed:
-- the supplier's prices go to the cost book's Review queue as PENDING quote prices (office/admin accept or reject).
--
-- 1. takeoffs.source accepts 'upload'. The 0030 stamp trigger keeps forcing 'app' on anything a signed-in person
--    inserts, except inside takeoff_import (a security-definer function; the setting it uses is transaction-local and a
--    person can't set it through the API: the trigger also checks it is not running as the 'authenticated' role).
-- 2. takeoff_import(company, project, record path, file, name, payload) → the new estimate. Owner/admin/office only
--    (private.is_manager). The file must be this company's stored file on that project's record:
--      * estimates/<id> (a money record, Estimates & Proposals) for priced takeoffs, quotes and PDFs kept as reference;
--      * documents/<id> (Plans & Documents, not money) only when NO line has a price (a quantity-only takeoff).
--    At most 3,000 lines; every line names the file (trace.src.file) and its sheet row or PDF page; the 0044 rules
--    (priced line → source_note; DB INVOICE / DB LEGACY → a cost-book item of this company; no qty or price → low);
--    lines, notes, pending quote prices and the link on the record (takeoffId) in one transaction.
-- 3. takeoff_import_maps: the column mapping remembered per source (header signature + label), so the second upload of
--    the same supplier's quote skips the mapping step. Money people read; owner/admin/office save and delete through
--    takeoff_import_map_save / takeoff_import_map_delete (no direct writes).
-- Attack tests: supabase/tests/takeoff_import.sql (and the browser probe in scripts/rehearsal/attacks14.cjs, section 11c).

-- ======================================================================= 1. source 'upload'
alter table public.takeoffs drop constraint if exists takeoffs_source_check;
alter table public.takeoffs add constraint takeoffs_source_check check (source in ('app', 'import', 'takeoff', 'upload'));

create or replace function private.estimator_stamp()
returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    if tg_table_name = 'takeoffs' then
      new.created_by := (select auth.uid()); new.created_at := now();
      -- 'import' / 'takeoff' only through the sync functions (no person); 'upload' only inside takeoff_import (0051)
      if (select auth.uid()) is not null
         and not (new.source = 'upload' and current_setting('estimator.upload', true) = 'on'
                  and current_user not in ('authenticated', 'anon')) then
        new.source := 'app';
      end if;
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
revoke all on function private.estimator_stamp() from public, anon;

-- ======================================================================= 2. remembered column mappings
create table public.takeoff_import_maps (
  id          uuid primary key default gen_random_uuid(),
  company_id  uuid not null references public.companies (id) on delete cascade,
  signature   text not null check (signature ~ '^[0-9a-f]{16,64}$'),          -- hash of the header row's column names
  label       text not null default '' check (char_length(label) <= 120 and private.no_c3(label)),   -- "BFS framing package"
  mapping     jsonb not null check (jsonb_typeof(mapping) = 'object' and octet_length(mapping::text) <= 4000 and private.no_c3(mapping::text)),
  created_by  uuid references auth.users (id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  used_at     timestamptz,
  unique (company_id, signature, label)
);
comment on table public.takeoff_import_maps is 'DATA-MAP §8aj. Column mappings for uploaded takeoffs / quotes, remembered per source (header signature + label). Money people read; owner/admin/office save and delete through functions.';
alter table public.takeoff_import_maps enable row level security;
revoke all on public.takeoff_import_maps from public, anon, authenticated;
grant select on public.takeoff_import_maps to authenticated;
create policy takeoff_import_maps_money_read on public.takeoff_import_maps for select to authenticated using (private.can_money(company_id));

-- A mapping as the website sends it: {header_row, cols {field: column}, default_div, basis, vendor, label, sheet}.
create or replace function private.takeoff_map_ok(m jsonb)
returns boolean language plpgsql immutable set search_path = '' as $$
declare k text; v jsonb;
begin
  if m is null or jsonb_typeof(m) <> 'object' or octet_length(m::text) > 4000 then return false; end if;
  for k in select jsonb_object_keys(m) loop
    if k not in ('header_row', 'cols', 'default_div', 'basis', 'vendor', 'label', 'sheet') then return false; end if;
  end loop;
  if jsonb_typeof(m -> 'header_row') <> 'number' or (m ->> 'header_row')::numeric not between 1 and 20000 then return false; end if;
  if jsonb_typeof(m -> 'cols') <> 'object' then return false; end if;
  for k, v in select * from jsonb_each(m -> 'cols') loop
    if k not in ('description', 'code', 'qty', 'unit', 'price', 'price_uom', 'total', 'section', 'plan_ref', 'list_price', 'net_price')
       or jsonb_typeof(v) <> 'number' or v::text::numeric not between 1 and 200 then return false; end if;
  end loop;
  if coalesce(m ->> 'default_div', '01') !~ '^[0-9]{2}$' then return false; end if;
  if coalesce(m ->> 'basis', 'material') not in ('material', 'sub', 'labor', 'equipment', 'allowance') then return false; end if;
  if char_length(coalesce(m ->> 'vendor', '')) > 120 or char_length(coalesce(m ->> 'label', '')) > 120 or char_length(coalesce(m ->> 'sheet', '')) > 120 then return false; end if;
  return private.no_c3(m::text);
end $$;

create or replace function public.takeoff_import_map_save(p_company uuid, p_signature text, p_label text, p_mapping jsonb)
returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare v uuid;
begin
  if (select auth.uid()) is null or p_company is null or not private.is_manager(p_company) then
    raise exception 'Only owner, admin or office can save a column mapping' using errcode = '42501';
  end if;
  if p_signature is null or p_signature !~ '^[0-9a-f]{16,64}$' or not private.takeoff_map_ok(p_mapping) then
    raise exception 'That mapping isn''t valid' using errcode = '22023';
  end if;
  p_label := left(btrim(coalesce(p_label, '')), 120);
  if not private.no_c3(p_label) then raise exception 'That label isn''t allowed' using errcode = '22023'; end if;
  if (select count(*) from public.takeoff_import_maps where company_id = p_company) >= 500
     and not exists (select 1 from public.takeoff_import_maps where company_id = p_company and signature = p_signature and label = p_label) then
    raise exception 'Up to 500 saved mappings per company; delete one first' using errcode = '54000';
  end if;
  insert into public.takeoff_import_maps (company_id, signature, label, mapping, created_by)
  values (p_company, p_signature, p_label, p_mapping, (select auth.uid()))
  on conflict (company_id, signature, label) do update set mapping = excluded.mapping, updated_at = now()
  returning id into v;
  return v;
end $$;

create or replace function public.takeoff_import_map_delete(p_id uuid)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare cid uuid;
begin
  select company_id into cid from public.takeoff_import_maps where id = p_id;
  if cid is null or (select auth.uid()) is null or not private.is_manager(cid) then raise exception 'Not allowed' using errcode = '42501'; end if;
  delete from public.takeoff_import_maps where id = p_id;
end $$;

-- ======================================================================= 3. the import
-- Lines of an uploaded or extracted takeoff, with the owner's never-invent checks (shared by takeoff_import and the
-- 0051 PDF extract finish). p_mode 'sheet' (a sheet row or a PDF page) or 'extract' (a PDF page + the text it was read from).
create or replace function private.takeoff_put_lines(cid uuid, tid uuid, p_file text, p_lines jsonb, p_mode text)
returns int language plpgsql volatile security definer set search_path = '' as $$
declare l jsonb; i int := 0; src jsonb;
begin
  for l in select * from jsonb_array_elements(coalesce(p_lines, '[]')) loop
    i := i + 1;
    if jsonb_typeof(l) <> 'object' then raise exception 'line % is not an object', i using errcode = '22023'; end if;
    src := l -> 'trace' -> 'src';
    -- every line says where it came from: this file, and its sheet row or its PDF page
    if coalesce(jsonb_typeof(src), '') <> 'object' or src ->> 'file' is distinct from p_file
       or not coalesce((jsonb_typeof(src -> 'row') = 'number' and (src ->> 'row')::numeric between 1 and 1000000)
                       or (jsonb_typeof(src -> 'page') = 'number' and (src ->> 'page')::numeric between 1 and 10000), false) then
      raise exception 'line % (%): every line must name the uploaded file and its row or page', i, l ->> 'line_id' using errcode = '23514';
    end if;
    if p_mode = 'extract' and (coalesce(jsonb_typeof(src -> 'page'), '') <> 'number' or char_length(btrim(coalesce(src ->> 'text', ''))) not between 3 and 500
                               or coalesce(src ->> 'checked', '') not in ('text', 'scan')) then
      raise exception 'line % (%): a line read from a PDF needs its page, the text it was read from and how it was checked', i, l ->> 'line_id' using errcode = '23514';
    end if;
    if p_mode = 'extract' and src ->> 'checked' = 'scan' and coalesce(l ->> 'confidence', 'low') <> 'low' then
      raise exception 'line % (%): a line read from a scan or a photo is low confidence', i, l ->> 'line_id' using errcode = '23514';
    end if;
    if l ->> 'rate_cents' is not null and char_length(btrim(coalesce(l ->> 'source_note', ''))) < 8 then
      raise exception 'line % (%): a priced line must say where the price came from', i, l ->> 'line_id' using errcode = '23514';
    end if;
    if coalesce(l ->> 'cost_source', 'ALLOWANCE') in ('DB INVOICE', 'DB LEGACY')
       and not (coalesce(l -> 'trace' ->> 'item_id', '') ~ '^[0-9a-f-]{36}$'
                and exists (select 1 from public.cost_items ci where ci.company_id = cid and ci.id = (l -> 'trace' ->> 'item_id')::uuid))
       and not coalesce(p_mode = 'sheet' and src ->> 'sheet' = 'Estimate' and position('|' in coalesce(l ->> 'source_note', '')) > 0, false) then
      -- (our own workbook keeps its DB INVOICE lines: their source string was checked when the estimate was made)
      raise exception 'line % (%): a cost-book price must name its cost-book item', i, l ->> 'line_id' using errcode = '23514';
    end if;
    if (l ->> 'qty' is null or l ->> 'rate_cents' is null) and coalesce(l ->> 'confidence', 'low') <> 'low' then
      raise exception 'line % (%): a line without a quantity or price must be low confidence (Needs input)', i, l ->> 'line_id' using errcode = '23514';
    end if;
    insert into public.takeoff_lines (company_id, takeoff_id, line_id, csi, category, description, qty, unit, rate_cents, basis, cost_source,
      confidence, plan_ref, takeoff_math, source_note, note, ref_section, trace, removed_reason, sort)
    values (cid, tid, l ->> 'line_id', l ->> 'csi', l ->> 'category', l ->> 'description', (l ->> 'qty')::numeric, l ->> 'unit',
      (l ->> 'rate_cents')::bigint, coalesce(l ->> 'basis', 'allowance'), coalesce(l ->> 'cost_source', 'ALLOWANCE'), coalesce(l ->> 'confidence', 'low'),
      l ->> 'plan_ref', l ->> 'takeoff_math', l ->> 'source_note', l ->> 'note', (l ->> 'ref_section')::smallint, coalesce(l -> 'trace', '{}'),
      l ->> 'removed_reason', least(greatest(coalesce((l ->> 'sort')::int, i * 10), 0), 1000000));
  end loop;
  return i;
end $$;

create or replace function private.takeoff_put_notes(cid uuid, tid uuid, p_notes jsonb)
returns int language plpgsql volatile security definer set search_path = '' as $$
declare n jsonb; i int := 0;
begin
  for n in select * from jsonb_array_elements(coalesce(p_notes, '[]')) loop
    i := i + 1;
    if jsonb_typeof(n) <> 'object' then raise exception 'note % is not an object', i using errcode = '22023'; end if;
    insert into public.takeoff_notes (company_id, takeoff_id, kind, pkg, label, body, detail, low_cents, high_cents, line_ids, extra, sort)
    values (cid, tid, n ->> 'kind', n ->> 'pkg', n ->> 'label', n ->> 'body', n ->> 'detail', (n ->> 'low_cents')::bigint, (n ->> 'high_cents')::bigint,
      coalesce((select array_agg(x) from jsonb_array_elements_text(n -> 'line_ids') x), '{}'), coalesce(n -> 'extra', '{}'), i);
  end loop;
  return i;
end $$;

-- The supplier's prices → the cost book's Review queue (pending 'quote' prices; office/admin accept). Never accepted
-- here, never an item created. Our own crew (EAS Framing is on Ultra payroll) is not a supplier: skipped.
create or replace function private.takeoff_put_quotes(cid uuid, p_ref text, p_obs jsonb)
returns int language plpgsql volatile security definer set search_path = '' as $$
declare o jsonb; k int := 0; item uuid;
begin
  for o in select * from jsonb_array_elements(coalesce(p_obs, '[]')) loop
    if jsonb_typeof(o) <> 'object' or coalesce(o ->> 'vendor', '') ~* 'eas\s*framing' then continue; end if;
    item := case when coalesce(o ->> 'item_id', '') ~ '^[0-9a-f-]{36}$' then (o ->> 'item_id')::uuid end;
    if item is not null and not exists (select 1 from public.cost_items ci where ci.company_id = cid and ci.id = item) then item := null; end if;
    insert into public.cost_observations (company_id, item_id, source_kind, source_ref, line_no, line_hash, vendor, project_ref, observed_on,
      description, qty, unit_raw, unit, unit_cost, line_total, confidence, match_note, status)
    values (cid, item, 'quote', o ->> 'source_ref', (o ->> 'line_no')::int, o ->> 'line_hash', o ->> 'vendor', p_ref, (o ->> 'observed_on')::date,
      o ->> 'description', (o ->> 'qty')::numeric, o ->> 'unit_raw', o ->> 'unit', (o ->> 'unit_cost')::numeric, (o ->> 'line_total')::numeric,
      case when o ->> 'confidence' in ('high', 'medium', 'low') then o ->> 'confidence' else 'low' end, o ->> 'match_note', 'pending')
    on conflict (company_id, line_hash) do nothing;
    if found then k := k + 1; end if;
  end loop;
  return k;
end $$;

-- p = {format, reference, lines [...], notes [...], observations [...], facts {...}, markups {tax_rate, contingency_pct,
--      fee_pct, livable_sf, gross_sf}, mapping_id, plan_set_label}
create or replace function public.takeoff_import(p_company uuid, p_ref text, p_record text, p_file text, p_name text, p jsonb)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid()); who text; d public.hub_docs; f public.hub_files; st public.estimator_settings;
  tid uuid; nl int; nn int; nq int; s jsonb; reference boolean; m jsonb; v_path text;
begin
  if me is null or p_company is null or not private.is_manager(p_company) then
    raise exception 'Only owner, admin or office can import a takeoff' using errcode = '42501';
  end if;
  if p_ref is null or p_ref !~ '^[A-Za-z0-9_.~:@+-]{1,200}$' or p_record is null or p_record !~ '^(estimates|documents)/[A-Za-z0-9_.~:@+-]{1,200}$'
     or p_file is null or p_file !~ '^[0-9a-f]{32}$' then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if not exists (select 1 from public.hub_docs where company_id = p_company and path = 'projects/' || p_ref) then
    raise exception 'That project isn''t in this company''s Project Hub' using errcode = '22023';
  end if;
  v_path := 'projects/' || p_ref || '/' || p_record;
  select * into d from public.hub_docs where company_id = p_company and hub_docs.path = v_path for update;
  select * into f from public.hub_files where company_id = p_company and id = p_file;
  if d.path is null or f.id is null or not f.stored
     or not (private.hub_att_files(d.data -> 'attachments') @> jsonb_build_array(jsonb_build_object('id', p_file))) then
    raise exception 'That file isn''t a stored file on this project''s record' using errcode = '22023';
  end if;
  if p is null or jsonb_typeof(p) <> 'object' or jsonb_typeof(coalesce(p -> 'lines', '[]')) <> 'array'
     or jsonb_typeof(coalesce(p -> 'notes', '[]')) <> 'array' or jsonb_typeof(coalesce(p -> 'observations', '[]')) <> 'array'
     or jsonb_typeof(coalesce(p -> 'facts', '{}')) <> 'object' or jsonb_typeof(coalesce(p -> 'markups', '{}')) <> 'object' then
    raise exception 'The import needs lines, notes and facts' using errcode = '22023';
  end if;
  reference := coalesce((p ->> 'reference')::boolean, false);
  if jsonb_array_length(coalesce(p -> 'lines', '[]')) > 3000 or jsonb_array_length(coalesce(p -> 'notes', '[]')) > 2000
     or jsonb_array_length(coalesce(p -> 'observations', '[]')) > 3000 then
    raise exception 'At most 3,000 lines and 2,000 notes per import' using errcode = '22023';
  end if;
  if reference <> (jsonb_array_length(coalesce(p -> 'lines', '[]')) = 0) then
    raise exception 'An import has 1–3,000 lines (a file kept only as a reference has none)' using errcode = '22023';
  end if;
  if p_record like 'estimates/%' then
    -- priced takeoffs, quotes and reference PDFs: a money file on an Estimates & Proposals record
    if not d.money or not f.money then raise exception 'That file isn''t on an Estimates & Proposals record' using errcode = '22023'; end if;
  else
    -- a quantity-only takeoff: Plans & Documents, and no prices at all
    if d.money or f.money or reference
       or exists (select 1 from jsonb_array_elements(p -> 'lines') l where l ->> 'rate_cents' is not null)
       or jsonb_array_length(coalesce(p -> 'observations', '[]')) > 0 then
      raise exception 'A takeoff with prices belongs on an Estimates & Proposals record' using errcode = '22023';
    end if;
  end if;
  p_name := btrim(coalesce(p_name, ''));
  if char_length(p_name) not between 1 and 160 or not private.no_c3(p_name) then raise exception 'Give the estimate a name (up to 160 characters)' using errcode = '22023'; end if;
  select coalesce(nullif(btrim(full_name), ''), 'Staff') into who from public.profiles where id = me;
  select * into st from public.estimator_settings where company_id = p_company;
  m := coalesce(p -> 'markups', '{}');
  perform set_config('estimator.upload', 'on', true);
  insert into public.takeoffs (company_id, project_ref, name, status, plan_file_ids, plan_set_label, tax_rate, contingency_pct, fee_pct, escalation_pct,
    livable_sf, gross_sf, pricing_basis, facts, source, notes)
  values (p_company, p_ref, p_name, 'pm_review', case when reference or p_record like 'documents/%' then array[p_file] else '{}' end,
    left(p ->> 'plan_set_label', 160), coalesce((m ->> 'tax_rate')::numeric, 0),
    coalesce((m ->> 'contingency_pct')::numeric, st.contingency_pct, 12), coalesce((m ->> 'fee_pct')::numeric, st.fee_pct, 15), coalesce(st.escalation_pct, 4),
    (m ->> 'livable_sf')::numeric, (m ->> 'gross_sf')::numeric, 'Uploaded takeoff: check the flagged lines before it goes to a client',
    jsonb_set(coalesce(p -> 'facts', '{}'), '{import}', coalesce(p -> 'facts' -> 'import', '{}') || jsonb_build_object(
      'file', p_file, 'file_name', left(f.name, 200), 'record', p_record, 'format', left(coalesce(p ->> 'format', 'sheet'), 20),
      'reference', reference, 'mapping_id', case when coalesce(p ->> 'mapping_id', '') ~ '^[0-9a-f-]{36}$' then p ->> 'mapping_id' end,
      'by', left(coalesce(who, 'Staff'), 160), 'at', now())),
    'upload', 'Uploaded by ' || left(coalesce(who, 'Staff'), 160) || ' (' || to_char(now() at time zone 'America/Denver', 'YYYY-MM-DD') || ') from ' || left(f.name, 200))
  returning id into tid;
  perform set_config('estimator.upload', 'off', true);
  nl := private.takeoff_put_lines(p_company, tid, p_file, p -> 'lines', 'sheet');
  nn := private.takeoff_put_notes(p_company, tid, p -> 'notes');
  nq := private.takeoff_put_quotes(p_company, p_ref, p -> 'observations');
  if coalesce(p ->> 'mapping_id', '') ~ '^[0-9a-f-]{36}$' then
    update public.takeoff_import_maps set used_at = now() where company_id = p_company and id = (p ->> 'mapping_id')::uuid;
  end if;
  -- the record shows the estimate it became (Estimates & Proposals → "Open estimate")
  perform private.hub_apply(p_company, v_path, 'merge', jsonb_build_object('takeoffId', tid::text), null, me, coalesce(who, 'Staff'), 'web');
  select jsonb_build_object('lines', count(*), 'low', count(*) filter (where confidence = 'low'),
           'needs_input', count(*) filter (where qty is null or rate_cents is null), 'priced', count(*) filter (where rate_cents is not null),
           'flagged', count(*) filter (where jsonb_typeof(trace -> 'flags') = 'array'), 'total_cents', coalesce(sum(total_cents), 0),
           'notes', nn, 'quotes', nq)
    into s from public.takeoff_lines where takeoff_id = tid;
  return jsonb_build_object('takeoff', tid, 'summary', s);
end $$;

-- ======================================================================= grants
revoke all on function private.takeoff_map_ok(jsonb), private.takeoff_put_lines(uuid, uuid, text, jsonb, text), private.takeoff_put_notes(uuid, uuid, jsonb),
  private.takeoff_put_quotes(uuid, text, jsonb), public.takeoff_import_map_save(uuid, text, text, jsonb), public.takeoff_import_map_delete(uuid),
  public.takeoff_import(uuid, text, text, text, text, jsonb) from public, anon, authenticated;
grant execute on function public.takeoff_import_map_save(uuid, text, text, jsonb), public.takeoff_import_map_delete(uuid),
  public.takeoff_import(uuid, text, text, text, text, jsonb) to authenticated;
