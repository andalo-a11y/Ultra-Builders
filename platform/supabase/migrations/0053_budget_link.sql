-- 0053 — Estimate / Takeoff ↔ Budget vs. Actual link (owner-approved plan 2026-12-11). DATA-MAP §8an.
--
-- 1. budget_line_rules: the company's own trade map additions (takeoff category / CSI section / CSI division / markup
--    → budget line). The approved starting map lives in src/hub/budgetlink-core.ts; these rows come first.
--    Money people read them (RLS: private.can_money); owner/admin/office save and delete through functions.
-- 2. budget_apply: "Set up budget" on the Hub's Budget tab. The browser sends only PICKS (which takeoffs, where each
--    takeoff line goes, which line each proposal is on, new lines' names); every amount is added up again here from
--    takeoff_lines and the Estimates & Proposals records, at OUR COST (owner decision 1: fee, contingency, escalation
--    and sales tax on materials each get their own line). The write goes through private.hub_apply (history, the
--    two-way sync, the version check), source 'web', as the signed-in person.
--    Bank-budget projects (ar54, 122-adams-way, bankBudget = true, or a budget source that says "bank"): the lines
--    and their amounts never change; only proposals are linked to existing lines (owner decision 7).
-- 3. takeoff_sync_finish_extract (0051) also fills the quote's amount (the lines read, added up) when the record has none.
-- Attack tests: supabase/tests/budget_link.sql.

-- ======================================================================= 1. the company's trade map rules
create table public.budget_line_rules (
  id           uuid primary key default gen_random_uuid(),
  company_id   uuid not null references public.companies (id) on delete cascade,
  kind         text not null check (kind in ('takeoff_category', 'csi_section', 'csi_division', 'markup')),
  pattern      text not null check (char_length(btrim(pattern)) between 1 and 80 and private.no_c3(pattern)),
  target_code  text not null default '' check (char_length(target_code) <= 80 and private.no_c3(target_code)),    -- line id or code ('' + '' = Not placed)
  target_name  text not null default '' check (char_length(target_name) <= 160 and private.no_c3(target_name)),
  created_by   uuid references auth.users (id) on delete set null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (company_id, kind, pattern),
  check (kind <> 'markup' or pattern in ('fee', 'contingency', 'escalation', 'tax')),
  check (kind <> 'csi_division' or pattern ~ '^[0-9]{2}$'),
  check (kind <> 'csi_section' or pattern ~ '^[0-9]{2}( [0-9]{0,2}( [0-9]{0,2})?)?$')
);
comment on table public.budget_line_rules is 'DATA-MAP §8an. The company''s own mapping of takeoff trades / CSI codes / markups to budget lines (no amounts). Money people read; owner/admin/office save and delete through budget_rule_save / budget_rule_delete.';
alter table public.budget_line_rules enable row level security;
revoke all on public.budget_line_rules from public, anon, authenticated;
grant select on public.budget_line_rules to authenticated;
create policy budget_line_rules_money_read on public.budget_line_rules for select to authenticated using (private.can_money(company_id));

create or replace function public.budget_rule_save(p_company uuid, p_kind text, p_pattern text, p_code text, p_name text)
returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare v uuid;
begin
  if (select auth.uid()) is null or p_company is null or not private.is_manager(p_company) then
    raise exception 'Only owner, admin or office can change the trade map' using errcode = '42501';
  end if;
  if (select count(*) from public.budget_line_rules where company_id = p_company) >= 1000
     and not exists (select 1 from public.budget_line_rules where company_id = p_company and kind = p_kind and pattern = btrim(coalesce(p_pattern, ''))) then
    raise exception 'The trade map can hold 1,000 rules' using errcode = '22023';
  end if;
  insert into public.budget_line_rules (company_id, kind, pattern, target_code, target_name, created_by)
  values (p_company, p_kind, btrim(coalesce(p_pattern, '')), btrim(coalesce(p_code, '')), btrim(coalesce(p_name, '')), (select auth.uid()))
  on conflict (company_id, kind, pattern) do update
    set target_code = excluded.target_code, target_name = excluded.target_name, updated_at = now()
  returning id into v;
  return v;
end $$;

create or replace function public.budget_rule_delete(p_company uuid, p_id uuid)
returns boolean language plpgsql volatile security definer set search_path = '' as $$
begin
  if (select auth.uid()) is null or p_company is null or not private.is_manager(p_company) then
    raise exception 'Only owner, admin or office can change the trade map' using errcode = '42501';
  end if;
  delete from public.budget_line_rules where company_id = p_company and id = p_id;
  return found;
end $$;

-- ======================================================================= 2. Set up budget
-- The Hub's default lines (openAddProject in the generated page; scripts/budgetlink.test.mjs checks they match).
create or replace function private.budget_default_lines()
returns jsonb language sql immutable set search_path = '' as $$
  select '[{"id":"land","name":"Land & Acquisition","budget":0},{"id":"arch","name":"Architecture","budget":0},
    {"id":"eng","name":"Engineering & Consultants","budget":0},{"id":"survey","name":"Survey","budget":0},
    {"id":"interior","name":"Interior Design","budget":0},{"id":"permits","name":"Permits, DRB & Fees","budget":0},
    {"id":"site","name":"Site Work & Utilities","budget":0},{"id":"found","name":"Foundation & Concrete","budget":0},
    {"id":"frame","name":"Framing & Structural","budget":0},{"id":"roof","name":"Roofing","budget":0},
    {"id":"windows","name":"Windows & Doors","budget":0},{"id":"mech","name":"HVAC / Mechanical","budget":0},
    {"id":"plumb","name":"Plumbing","budget":0},{"id":"elec","name":"Electrical","budget":0},
    {"id":"insul","name":"Insulation & Drywall","budget":0},{"id":"intfin","name":"Interior Finishes","budget":0},
    {"id":"extfin","name":"Exterior Finishes & Landscaping","budget":0},{"id":"gc","name":"General Conditions & GC Fee","budget":0},
    {"id":"fin","name":"Loan Fees, Interest & Insurance","budget":0},{"id":"cont","name":"Contingency","budget":0}]'::jsonb
$$;

-- A bank budget: its lines and amounts stay as the bank has them (owner decision 7).
create or replace function private.budget_is_bank(p_ref text, d jsonb)
returns boolean language sql immutable set search_path = '' as $$
  select coalesce(p_ref in ('ar54', '122-adams-way') or (d -> 'bankBudget') = 'true'::jsonb
                  or coalesce(d ->> 'budgetSource', '') ~* '\mbank\M', false)
$$;

-- p: {takeoffs: [takeoff id, ≤10], place: {takeoff id: {line_id | "~fee" | "~contingency" | "~escalation" | "~tax": line id | ""}},
--     new_lines: [{id, name, code, group}, ≤20], links: {proposal id: line id | "", ≤300}}
-- p_version: the project record's version the page read (PT409 when someone saved since).
-- → {version, bank, lines: [{id, budget}], placed_cents, not_placed_cents, proposals: n}
create or replace function public.budget_apply(p_company uuid, p_ref text, p_version bigint, p jsonb)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid()); who text; doc public.hub_docs; bank boolean; cats jsonb; ids text[]; nl jsonb; e jsonb;
  tks uuid[] := '{}'; tid uuid; tk public.takeoffs; pl jsonb; k text; v jsonb; tgt text;
  by_line jsonb := '{}'; acc jsonb := '{}'; placed bigint := 0; not_placed bigint := 0;
  direct bigint; material bigint; esc bigint; tax bigint; hard bigint; mk jsonb; r record;
  out_cats jsonb := '[]'; c jsonb; b bigint; was bigint; t_from jsonb := '[]'; ver bigint; n_props int := 0; cat text;
begin
  if me is null or p_company is null or not private.is_manager(p_company) then
    raise exception 'Only owner, admin or office can set up a budget' using errcode = '42501';
  end if;
  if p_ref is null or p_ref !~ '^[A-Za-z0-9_.~:@+-]{1,200}$' or p_version is null then raise exception 'Not allowed' using errcode = '42501'; end if;
  if p is null or jsonb_typeof(p) <> 'object' or octet_length(p::text) > 200000
     or jsonb_typeof(coalesce(p -> 'takeoffs', '[]')) <> 'array' or jsonb_array_length(coalesce(p -> 'takeoffs', '[]')) > 10
     or jsonb_typeof(coalesce(p -> 'place', '{}')) <> 'object'
     or jsonb_typeof(coalesce(p -> 'new_lines', '[]')) <> 'array' or jsonb_array_length(coalesce(p -> 'new_lines', '[]')) > 20
     or jsonb_typeof(coalesce(p -> 'links', '{}')) <> 'object' then
    raise exception 'Send up to 10 takeoffs, 20 new lines and the proposal links' using errcode = '22023';
  end if;
  if (select count(*) from jsonb_object_keys(coalesce(p -> 'links', '{}'))) > 300 then
    raise exception 'Send up to 300 proposal links' using errcode = '22023';
  end if;
  select * into doc from public.hub_docs where company_id = p_company and path = 'projects/' || p_ref;
  if doc.path is null then raise exception 'No such project' using errcode = '22023'; end if;
  if doc.version <> p_version then
    raise exception 'changed by someone else since you read it (now version %)', doc.version using errcode = 'PT409';
  end if;
  bank := private.budget_is_bank(p_ref, doc.data);
  cats := case when jsonb_typeof(doc.data -> 'categories') = 'array' then doc.data -> 'categories' else private.budget_default_lines() end;
  select coalesce(array_agg(x ->> 'id'), '{}') into ids from jsonb_array_elements(cats) x where jsonb_typeof(x) = 'object';

  -- new lines (fee / escalation / tax, or a person's own): never on a bank budget
  nl := coalesce(p -> 'new_lines', '[]');
  if bank and jsonb_array_length(nl) > 0 then
    raise exception 'This is the bank''s budget: its lines stay as they are. Link estimates to the existing lines.' using errcode = '22023';
  end if;
  for e in select x from jsonb_array_elements(nl) x loop
    if jsonb_typeof(e) <> 'object' or coalesce(e ->> 'id', '') !~ '^[A-Za-z0-9_.~:@+-]{1,80}$' or e ->> 'id' = any (ids)
       or char_length(btrim(coalesce(e ->> 'name', ''))) not between 1 and 120 or char_length(coalesce(e ->> 'code', '')) > 40
       or char_length(coalesce(e ->> 'group', '')) > 80
       or not private.no_c3(coalesce(e ->> 'name', '') || ' ' || coalesce(e ->> 'code', '') || ' ' || coalesce(e ->> 'group', '')) then
      raise exception 'A new line needs a new id and a name (at most 120 characters)' using errcode = '22023';
    end if;
    cats := cats || jsonb_build_array(jsonb_build_object('id', e ->> 'id', 'name', btrim(e ->> 'name'), 'code', coalesce(e ->> 'code', ''),
                                                         'group', coalesce(e ->> 'group', ''), 'note', '', 'budget', 0));
    ids := ids || (e ->> 'id');
  end loop;

  -- the takeoffs: this company's, on this project
  for e in select x from jsonb_array_elements(coalesce(p -> 'takeoffs', '[]')) x loop
    if jsonb_typeof(e) <> 'string' or (e #>> '{}') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      raise exception 'Not allowed' using errcode = '42501';
    end if;
    select * into tk from public.takeoffs where company_id = p_company and id = (e #>> '{}')::uuid and project_ref = p_ref;
    if tk.id is null then raise exception 'That takeoff isn''t on this project' using errcode = '42501'; end if;
    if not tk.id = any (tks) then tks := tks || tk.id; end if;
  end loop;
  for k in select jsonb_object_keys(coalesce(p -> 'place', '{}')) loop
    if not k = any (select x::text from unnest(tks) x) or jsonb_typeof(p -> 'place' -> k) <> 'object' then
      raise exception 'Not allowed' using errcode = '42501';
    end if;
    for tgt in select value #>> '{}' from jsonb_each(p -> 'place' -> k) loop
      if tgt is null or (tgt <> '' and not tgt = any (ids)) then raise exception 'That budget line isn''t on this project' using errcode = '22023'; end if;
    end loop;
  end loop;

  -- every takeoff's amounts, added up here (our cost; escalation built into unit prices goes to its own line)
  foreach tid in array tks loop
    select * into tk from public.takeoffs where company_id = p_company and id = tid;
    pl := coalesce(p -> 'place' -> (tk.id::text), '{}');
    direct := 0; material := 0; esc := 0;
    for r in
      select l.line_id, l.basis, l.total_cents::bigint as ext,
             coalesce((substring(l.source_note from '×\s*([0-9]+(?:\.[0-9]+)?)\s*esc'))::numeric, 1) as f
        from public.takeoff_lines l
       where l.company_id = p_company and l.takeoff_id = tk.id and l.removed_reason is null
    loop
      direct := direct + r.ext; if r.basis = 'material' then material := material + r.ext; end if;
      b := case when r.f > 1 then r.ext - round(r.ext / r.f)::bigint else 0 end;   -- the escalation part
      esc := esc + b;
      if r.ext = 0 then continue; end if;
      tgt := coalesce(pl ->> r.line_id, '');
      if tgt <> '' then by_line := jsonb_set(by_line, array[tgt], to_jsonb(coalesce((by_line ->> tgt)::bigint, 0) + r.ext - b)); placed := placed + r.ext - b;
      else not_placed := not_placed + r.ext - b; end if;
    end loop;
    tax := round(material * coalesce(tk.tax_rate, 0))::bigint; hard := direct + tax;
    mk := jsonb_build_object('fee', round(hard * coalesce(tk.fee_pct, 0) / 100)::bigint, 'contingency', round(hard * coalesce(tk.contingency_pct, 0) / 100)::bigint,
                             'escalation', esc, 'tax', tax);
    for k, v in select key, value from jsonb_each(mk) loop
      if (v #>> '{}')::bigint = 0 then continue; end if;
      tgt := coalesce(pl ->> ('~' || k), '');
      if tgt <> '' then by_line := jsonb_set(by_line, array[tgt], to_jsonb(coalesce((by_line ->> tgt)::bigint, 0) + (v #>> '{}')::bigint)); placed := placed + (v #>> '{}')::bigint;
      else not_placed := not_placed + (v #>> '{}')::bigint; end if;
    end loop;
    t_from := t_from || jsonb_build_array(jsonb_build_object('id', tk.id, 'name', left(tk.name, 160)));
  end loop;

  -- proposal links: Estimates & Proposals records of THIS project, onto one of its lines (or "" = not on a line yet)
  for k, v in select key, value from jsonb_each(coalesce(p -> 'links', '{}')) loop
    if k !~ '^[A-Za-z0-9_.~:@+-]{1,200}$' or jsonb_typeof(v) <> 'string' or ((v #>> '{}') <> '' and not (v #>> '{}') = any (ids))
       or not exists (select 1 from public.hub_docs d where d.company_id = p_company and d.path = 'projects/' || p_ref || '/estimates/' || k) then
      raise exception 'That proposal or line isn''t on this project' using errcode = '22023';
    end if;
  end loop;
  -- accepted proposals by line, with the links applied (they set a line's budget when no takeoff covers it)
  for r in select d.doc_id, d.data from public.hub_docs d where d.company_id = p_company and d.parent = 'projects/' || p_ref || '/estimates' loop
    cat := coalesce(p -> 'links' ->> r.doc_id, r.data ->> 'category', '');
    if cat <> '' and cat = any (ids) and coalesce(r.data ->> 'status', 'open') = 'accepted' then
      acc := jsonb_set(acc, array[cat], to_jsonb(coalesce((acc ->> cat)::bigint, 0) + round(coalesce(private.hub_num(r.data -> 'amount'), 0) * 100)::bigint));
    end if;
  end loop;

  -- the lines: each kept whole (every field it has), only its budget set (never on a bank budget)
  for c in select x from jsonb_array_elements(cats) x loop
    if jsonb_typeof(c) <> 'object' then out_cats := out_cats || jsonb_build_array(c); continue; end if;
    was := round(coalesce(private.hub_num(c -> 'budget'), 0) * 100)::bigint;
    b := case when bank then was when coalesce((by_line ->> (c ->> 'id'))::bigint, 0) <> 0 then (by_line ->> (c ->> 'id'))::bigint
              when coalesce((acc ->> (c ->> 'id'))::bigint, 0) <> 0 then (acc ->> (c ->> 'id'))::bigint else was end;
    if b < 0 or b > 5000000000 then raise exception 'That amount isn''t a number or is too large (budget). The most is $50,000,000.' using errcode = '22023'; end if;
    out_cats := out_cats || jsonb_build_array(case when b = was then c else jsonb_set(c, '{budget}', to_jsonb(round(b / 100.0, 2))) end);
  end loop;

  select coalesce(nullif(trim(full_name), ''), 'Staff') into who from public.profiles where id = me;
  who := coalesce(who, 'Staff');
  ver := doc.version;
  if not bank then
    ver := private.hub_apply(p_company, 'projects/' || p_ref, 'merge',
      jsonb_build_object('categories', out_cats, 'updatedAt', to_char(now() at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
        'budgetFrom', jsonb_build_object('takeoffs', t_from, 'basis', 'cost', 'at', to_char(now() at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'), 'by', left(who, 160))),
      p_version, me, who, 'web');
  end if;
  for k, v in select key, value from jsonb_each(coalesce(p -> 'links', '{}')) loop
    select * into doc from public.hub_docs d where d.company_id = p_company and d.path = 'projects/' || p_ref || '/estimates/' || k;
    if coalesce(doc.data ->> 'category', '') is distinct from (v #>> '{}') then
      perform private.hub_apply(p_company, doc.path, 'merge', jsonb_build_object('category', v #>> '{}', 'lineAuto', false,
        'updatedAt', to_char(now() at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')), doc.version, me, who, 'web');
      n_props := n_props + 1;
    end if;
  end loop;
  return jsonb_build_object('version', ver, 'bank', bank, 'placed_cents', placed, 'not_placed_cents', not_placed, 'proposals', n_props,
    'lines', (select coalesce(jsonb_agg(jsonb_build_object('id', x ->> 'id', 'budget', x -> 'budget')), '[]') from jsonb_array_elements(out_cats) x));
end $$;

revoke all on function public.budget_rule_save(uuid, text, text, text, text), public.budget_rule_delete(uuid, uuid),
  public.budget_apply(uuid, text, bigint, jsonb), private.budget_default_lines(), private.budget_is_bank(text, jsonb) from public, anon, authenticated;
grant execute on function public.budget_rule_save(uuid, text, text, text, text), public.budget_rule_delete(uuid, uuid),
  public.budget_apply(uuid, text, bigint, jsonb) to authenticated;


-- ======================================================================= 3. an AI-read quote gets its amount
-- Same as 0051, plus: when the Estimates & Proposals record has no amount, it gets the total of the lines read.
create or replace function public.takeoff_sync_finish_extract(p_job uuid, p jsonb)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare cid uuid := private.hub_sync_company(); j public.takeoff_jobs; f public.hub_files; st public.estimator_settings; tid uuid; nn int; nq int; s jsonb; v_path text; amt numeric; cur jsonb;
begin
  if cid is null then raise exception 'not allowed' using errcode = '42501'; end if;
  select * into j from public.takeoff_jobs where id = p_job and company_id = cid for update;
  if j.id is null or j.status <> 'running' then raise exception 'No running takeoff with that id' using errcode = '22023'; end if;
  if j.kind <> 'extract' then raise exception 'That job is a plan-set takeoff: finish it with takeoff_sync_finish' using errcode = '22023'; end if;
  if not private.takeoff_src_ok(cid, j.project_ref, j.plan_doc, j.plan_file) then
    raise exception 'The file is no longer on its Estimates & Proposals record' using errcode = '22023';
  end if;
  select * into f from public.hub_files where company_id = cid and id = j.plan_file;
  if p is null or jsonb_typeof(p) <> 'object' or jsonb_typeof(p -> 'lines') <> 'array' or jsonb_array_length(p -> 'lines') not between 1 and 3000
     or jsonb_typeof(coalesce(p -> 'notes', '[]')) <> 'array' or jsonb_array_length(coalesce(p -> 'notes', '[]')) > 2000
     or jsonb_typeof(coalesce(p -> 'observations', '[]')) <> 'array' or jsonb_array_length(coalesce(p -> 'observations', '[]')) > 3000
     or jsonb_typeof(coalesce(p -> 'facts', '{}')) <> 'object' then
    raise exception 'The result needs 1–3,000 lines and at most 2,000 notes' using errcode = '22023';
  end if;
  -- a picture has no text to check against: every line read from it is a scan (low confidence)
  if f.content_type <> 'application/pdf' and exists (select 1 from jsonb_array_elements(p -> 'lines') l
                                                     where coalesce(l -> 'trace' -> 'src' ->> 'checked', '') <> 'scan') then
    raise exception 'Lines read from a picture are scans (trace.src.checked = scan, low confidence)' using errcode = '23514';
  end if;
  select * into st from public.estimator_settings where company_id = cid;
  insert into public.takeoffs (company_id, project_ref, name, status, plan_file_ids, plan_set_label, contingency_pct, fee_pct, escalation_pct,
    pricing_basis, facts, source, notes)
  values (cid, j.project_ref, j.name, 'pm_review', '{}', left(p ->> 'plan_set_label', 160),
    coalesce(st.contingency_pct, 12), coalesce(st.fee_pct, 15), coalesce(st.escalation_pct, 4),
    'Read from an uploaded file by the AI takeoff: check every line before it goes to a client',
    jsonb_set(coalesce(p -> 'facts', '{}'), '{import}', coalesce(p -> 'facts' -> 'import', '{}') || jsonb_build_object(
      'file', j.plan_file, 'file_name', left(f.name, 200), 'record', 'estimates/' || j.plan_doc,
      'format', case when f.content_type = 'application/pdf' then 'pdf' else 'image' end, 'reference', false, 'ai', true,
      'by', left(j.started_by_name, 160), 'at', now())),
    'upload', 'Read by the AI takeoff (' || to_char(now() at time zone 'America/Denver', 'YYYY-MM-DD') || ') from ' || left(f.name, 200) || ', started by ' || j.started_by_name)
  returning id into tid;
  perform private.takeoff_put_lines(cid, tid, j.plan_file, p -> 'lines', 'extract');
  nn := private.takeoff_put_notes(cid, tid, p -> 'notes');
  nq := private.takeoff_put_quotes(cid, j.project_ref, p -> 'observations');
  v_path := 'projects/' || j.project_ref || '/estimates/' || j.plan_doc;
  -- 0053: the quote's amount = the lines read, added up (only when the record has no amount yet; amountAuto marks it)
  select data into cur from public.hub_docs where company_id = cid and path = v_path;
  select round(coalesce(sum(total_cents), 0) / 100.0, 2) into amt from public.takeoff_lines where takeoff_id = tid and company_id = cid and removed_reason is null;
  perform private.hub_apply(cid, v_path, 'merge', jsonb_build_object('takeoffId', tid::text)
    || case when coalesce(private.hub_num(cur -> 'amount'), 0) = 0 and amt > 0 and amt <= 50000000 then jsonb_build_object('amount', amt, 'amountAuto', true) else '{}'::jsonb end,
    null, null, 'AI takeoff', 'sync');
  select jsonb_build_object('lines', count(*), 'low', count(*) filter (where confidence = 'low'),
           'needs_input', count(*) filter (where qty is null or rate_cents is null), 'priced', count(*) filter (where rate_cents is not null),
           'flagged', count(*) filter (where jsonb_typeof(trace -> 'flags') = 'array'), 'total_cents', coalesce(sum(total_cents), 0),
           'notes', nn, 'quotes', nq)
    into s from public.takeoff_lines where takeoff_id = tid;
  update public.takeoff_jobs set status = 'done', finished_at = now(), takeoff_id = tid, progress = 'Done', summary = s where id = j.id;
  return jsonb_build_object('takeoff', tid, 'summary', s);
end $$;
revoke all on function public.takeoff_sync_finish_extract(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.takeoff_sync_finish_extract(uuid, jsonb) to anon, authenticated, service_role;
