-- 0037: the daily "invoices → cost book" update (owner approval 2026-12-09; DATA-MAP §8v, rows "awaiting owner OK").
-- NOT APPLIED to production by Claude: the owner runs this file in the Supabase SQL editor after OKing the DATA-MAP rows
-- (docs/runbooks/costbook-daily.md). Changes no data. Until it runs, scripts/costbook-daily.mjs still works: it writes
-- only clear matches (accepted, through estimator_sync_costbook) and lists the unsure lines in its summary.
--
-- Why it is needed: the sync key could already write pending prices (estimator_sync_costbook takes a status), but it could
-- not READ the cost book, so the nightly job could not match an invoice line to an item or compare it with the item's
-- median, and it could not tell "this invoice line is already in" apart from a new price except by the exact hash.
--
-- What it adds (sync key only, like estimator_sync_costbook; nothing for signed-in people, nothing new for anon):
--   * estimator_sync_book_index(): the sync key's company's items (id, name, unit, division, category, number of
--     accepted prices, median, latest, last date) and unit aliases. Read-only. No vendor, project or line text.
--   * estimator_sync_invoice_lines(p_rows, p_dry): writes invoice / credit lines as prices, accepted or pending, with the
--     import's table checks (no_c3, units, dates, bounds) plus its own, checked here whatever the script says:
--       - repeats: the same line hash, OR the same invoice (doc_hash = vendor + invoice no) and line number → "repeat";
--       - EAS Framing / Ultra Builders (our payroll crew) → refused, never a vendor price;
--       - accepted only for an invoice line that names an existing item of this company (item_id), in that item's unit,
--         with a positive qty and price, extraction confidence high/medium, and a price within 30 % of the item's
--         median of accepted prices. Anything else is written PENDING with the reason (credits and returns always);
--       - a pending line with no item_id is filed under the item with that name and unit (created if new), as the
--         import does, so office/admin can accept it with one click or reject it;
--       - p_dry = true checks everything and writes nothing.
--   * an index for the (doc_hash, line_no) repeat check.
-- Money fields (cost_observations, cost_items) still have no write grant or write policy for anyone: these functions,
-- the import's and the office/admin functions are the only way in. Attack tests: supabase/tests/costbook_daily.sql.

create index if not exists cost_observations_doc_line on public.cost_observations (company_id, doc_hash, line_no) where doc_hash is not null;

-- ---------- read: the catalog with medians (for matching), sync key only ----------
create or replace function public.estimator_sync_book_index()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare cid uuid := private.hub_sync_company();
begin
  if cid is null then raise exception 'not allowed' using errcode = '42501'; end if;
  return jsonb_build_object(
    'items', coalesce((
      select jsonb_agg(jsonb_build_array(i.id, i.name, i.unit, i.div, i.category, coalesce(s.n, 0), s.md, s.la, s.dt) order by i.name, i.unit)
        from public.cost_items i
        left join (select o.item_id, count(*)::int as n,
                          round((percentile_cont(0.5) within group (order by o.unit_cost))::numeric, 4) as md,
                          (array_agg(o.unit_cost order by o.observed_on desc, o.created_at desc))[1] as la,
                          max(o.observed_on) as dt
                     from public.cost_observations o
                    where o.company_id = cid and o.status = 'accepted' and o.item_id is not null and o.unit_cost is not null
                    group by o.item_id) s on s.item_id = i.id
       where i.company_id = cid and not i.retired), '[]'::jsonb),
    'aliases', coalesce((select jsonb_agg(jsonb_build_array(a.raw_key, a.unit, a.factor) order by a.raw_key)
                           from public.cost_unit_aliases a where a.company_id = cid), '[]'::jsonb));
end $$;

-- ---------- write: invoice lines, accepted or pending, sync key only ----------
create or replace function public.estimator_sync_invoice_lines(p_rows jsonb, p_dry boolean default false)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare cid uuid := private.hub_sync_company(); r jsonb; i int := -1; res jsonb := '[]'; it public.cost_items; md numeric;
  k text; u text; st text; why text; held text; cost numeric; q numeric; kind text; conf text; item_made boolean;
  n_acc int := 0; n_pen int := 0; n_rep int := 0; n_skip int := 0; n_items int := 0; pref text; dh text; ln int;
begin
  if cid is null then raise exception 'not allowed' using errcode = '42501'; end if;
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 500 then raise exception 'send at most 500 rows' using errcode = '22023'; end if;
  for r in select * from jsonb_array_elements(p_rows) loop
   i := i + 1; it := null; md := null; held := null; why := null; item_made := false;
   begin
    if jsonb_typeof(r) <> 'object' then raise exception 'row is not an object' using errcode = '22023'; end if;
    kind := r ->> 'kind'; st := coalesce(r ->> 'status', 'pending'); conf := coalesce(r ->> 'confidence', 'low');
    cost := (r ->> 'unit_cost')::numeric; q := (r ->> 'qty')::numeric; dh := r ->> 'doc_hash'; ln := (r ->> 'line_no')::int;
    if kind is null or kind not in ('invoice', 'credit') then raise exception 'only invoice or credit lines' using errcode = '23514'; end if;
    if st not in ('accepted', 'pending') then raise exception 'status must be accepted or pending' using errcode = '23514'; end if;
    if conf not in ('high', 'medium', 'low') then raise exception 'bad confidence' using errcode = '23514'; end if;
    if coalesce(r ->> 'hash', '') !~ '^[0-9a-f]{64}$' or coalesce(dh, '') !~ '^[0-9a-f]{64}$' or ln is null then
      raise exception 'row needs hash, doc_hash and line_no' using errcode = '23514'; end if;
    if cost is null or cost = 'NaN'::numeric then raise exception 'no price' using errcode = '23514'; end if;
    -- our payroll crew is never a vendor price (owner rule: EAS Framing is on Ultra payroll)
    if private.vendor_key(r ->> 'vendor') ~ '^(eas|ultra builders)( |$)' or coalesce((r ->> 'own_crew')::boolean, false) then
      raise exception 'own crew (payroll), not a vendor price' using errcode = '23514'; end if;
    -- C3 checked here too, so a dry run reports what the table would refuse
    if not (private.no_c3(r ->> 'name') and private.no_c3(r ->> 'description') and private.no_c3(r ->> 'vendor')
            and private.no_c3(r ->> 'ref') and private.no_c3(r ->> 'project') and private.no_c3(r ->> 'unit_raw')
            and private.no_c3(r ->> 'note') and private.no_c3(r ->> 'category')) then
      raise exception 'bank, card or tax-ID shaped text' using errcode = '23514'; end if;
    -- repeats: the same line, or the same invoice line number already in
    if exists (select 1 from public.cost_observations o where o.company_id = cid and o.line_hash = r ->> 'hash')
       or exists (select 1 from public.cost_observations o where o.company_id = cid and o.doc_hash = dh and o.line_no = ln) then
      n_rep := n_rep + 1;
      res := res || jsonb_build_array(jsonb_build_object('row', i, 'result', 'repeat'));
      continue;
    end if;
    -- the item
    if r ? 'item_id' and r ->> 'item_id' is not null then
      select * into it from public.cost_items c where c.id = (r ->> 'item_id')::uuid and c.company_id = cid and not c.retired;
      if it.id is null then raise exception 'unknown item' using errcode = '23514'; end if;
      u := coalesce(r ->> 'unit', it.unit);
    else
      if st = 'accepted' then st := 'pending'; held := 'no item chosen'; end if;
      k := private.cost_name_key(r ->> 'name'); u := r ->> 'unit';
      if k = '' or u is null then raise exception 'row without item name or unit' using errcode = '23514'; end if;
      if not private.cost_unit_ok(u) then raise exception 'bad unit' using errcode = '23514'; end if;
      select * into it from public.cost_items c where c.company_id = cid and c.name_key = k and c.unit = u and not c.retired;
      if it.id is null and not p_dry then
        insert into public.cost_items (company_id, div, category, name, name_key, unit)
        values (cid, r ->> 'div', left(r ->> 'category', 80), left(trim(r ->> 'name'), 300), k, u) returning * into it;
        item_made := true; n_items := n_items + 1;
      end if;
    end if;
    -- the database's own clear-versus-unsure check (the script decides first; this only ever makes a line MORE careful)
    if st = 'accepted' then
      select round((percentile_cont(0.5) within group (order by o.unit_cost))::numeric, 4) into md
        from public.cost_observations o where o.company_id = cid and o.item_id = it.id and o.status = 'accepted' and o.unit_cost is not null;
      held := case
        when kind <> 'invoice' then 'a credit or return'
        when u is distinct from it.unit then 'unit differs from the item''s unit'
        when cost <= 0 or (q is not null and q <= 0) then 'not a positive quantity and price'
        when conf = 'low' then 'low extraction confidence'
        when md is null or md <= 0 then 'the item has no accepted price to compare with'
        when abs(cost - md) > 0.30 * md then 'price more than 30% from the item''s median'
        else null end;
      if held is not null then st := 'pending'; end if;
    end if;
    if not p_dry then
      insert into public.cost_observations (company_id, item_id, source_kind, source_ref, doc_hash, line_no, line_hash, vendor, vendor_key,
        own_crew, project_ref, project_label, observed_on, description, qty, unit_raw, unit, unit_cost, line_total, tax_rate, confidence,
        match_note, status, decided_at)
      values (cid, it.id, kind, r ->> 'ref', dh, ln, r ->> 'hash', left(r ->> 'vendor', 200), private.vendor_key(r ->> 'vendor'),
        false, case when coalesce(r ->> 'project_ref', '') ~ '^[A-Za-z0-9_.~:@+-]{1,200}$' then r ->> 'project_ref' end,
        left(r ->> 'project', 160), (r ->> 'on')::date, left(coalesce(nullif(r ->> 'description', ''), r ->> 'name'), 500), q,
        left(r ->> 'unit_raw', 40), u, cost, (r ->> 'line_total')::numeric, (r ->> 'tax')::numeric, conf,
        left(case when held is null then r ->> 'note' else concat_ws(' ', 'Held for review by the database: ' || held || '.', r ->> 'note') end, 500),
        st, case when st = 'accepted' then now() end);
    end if;
    if st = 'accepted' then n_acc := n_acc + 1; else n_pen := n_pen + 1; end if;
    res := res || jsonb_build_array(jsonb_build_object('row', i, 'result', 'added', 'status', st, 'held', held, 'item_id', it.id, 'item_created', item_made));
   exception when check_violation or invalid_text_representation or invalid_datetime_format or datetime_field_overflow
                  or numeric_value_out_of_range or string_data_right_truncation or not_null_violation or foreign_key_violation
                  or unique_violation or invalid_parameter_value then
    n_skip := n_skip + 1;
    res := res || jsonb_build_array(jsonb_build_object('row', i, 'result', 'skipped', 'why', left(sqlerrm, 120)));
   end;
  end loop;
  return jsonb_build_object('accepted', n_acc, 'pending', n_pen, 'repeat', n_rep, 'skipped', n_skip, 'items_created', n_items,
                            'dry', coalesce(p_dry, false), 'rows', res);
end $$;

revoke all on function public.estimator_sync_book_index(), public.estimator_sync_invoice_lines(jsonb, boolean) from public;
-- Called by scripts/costbook-daily.mjs with the publishable key + the sync key header (like estimator_sync_costbook).
grant execute on function public.estimator_sync_book_index(), public.estimator_sync_invoice_lines(jsonb, boolean)
  to anon, authenticated, service_role;
comment on function public.estimator_sync_invoice_lines(jsonb, boolean) is 'DATA-MAP §8v. Daily invoice prices into the cost book (sync key only): accepted only for clear matches within 30% of the median, else pending for office/admin; repeats, own crew and C3 refused.';
comment on function public.estimator_sync_book_index() is 'DATA-MAP §8v. The cost-book catalog with medians for the daily invoice job (sync key only, read-only).';
