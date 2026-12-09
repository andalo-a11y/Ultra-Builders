-- Estimator (0030, DATA-MAP §8v). Attack cases first: other company read/write, staff without the money switch, money
-- switch without office/admin (may not approve prices), anon, direct writes to worker-only tables, spoofed creator /
-- company / source, generated totals, frozen delivered estimates, the sync-key imports, C3 backstops, number bounds,
-- the review queue, price history view and retention. Run by scripts/test-db.sh.
\set ON_ERROR_STOP 1
set client_min_messages = warning;
create temp table failures (why text);
grant insert on failures to anon, authenticated, service_role;
create function pg_temp.login(u uuid) returns void language sql as $$
  select set_config('request.jwt.claims', case when u is null then '' else json_build_object('sub', u, 'role', 'authenticated')::text end, false);
$$;
create function pg_temp.key(tok text) returns void language sql as $$
  select set_config('request.headers', case when tok is null then '' else json_build_object('x-hub-sync-token', tok)::text end, false);
$$;
create function pg_temp.blocked(sql text, why text) returns void language plpgsql as $$
begin
  begin execute sql; raise exception 'ATTACK-SUCCEEDED';
  exception when others then if sqlerrm = 'ATTACK-SUCCEEDED' then insert into pg_temp.failures values (why); end if; end;
end $$;
create function pg_temp.denied(sql text, why text) returns void language plpgsql as $$
declare n bigint;
begin
  begin execute sql; get diagnostics n = row_count;
  exception when others then return; end;
  if n > 0 then insert into pg_temp.failures values (why || ' (' || n || ' rows)'); end if;
end $$;
create function pg_temp.allowed(sql text, why text) returns void language plpgsql as $$
begin execute sql; exception when others then insert into pg_temp.failures values (why || ' — ' || sqlerrm); end $$;
create function pg_temp.valid(sql text, why text) returns void language plpgsql as $$
begin
  begin execute sql; raise exception 'VALID-OK';
  exception when others then if sqlerrm <> 'VALID-OK' then insert into pg_temp.failures values ('bad test statement: ' || why || ' — ' || sqlerrm); end if; end;
end $$;
create function pg_temp.check(ok boolean, why text) returns void language plpgsql as $$
begin if not coalesce(ok, false) then insert into pg_temp.failures values (why); end if; end $$;
create function pg_temp.vis(t text, cid uuid) returns bigint language plpgsql as $$
declare r bigint;
begin execute format('select count(*) from public.%I where company_id = %L', t, cid) into r; return r;
exception when others then return -1; end $$;
grant execute on all functions in schema pg_temp to anon, authenticated, service_role;
create temp table tabs (t text primary key, grp text);   -- grp: money | staff
grant select on tabs to anon, authenticated, service_role;
-- the cost book (items, prices, unit aliases, the rates view) is for all staff since 0036 (owner 2026-12-09)
insert into tabs values ('estimator_settings','money'), ('cost_items','staff'), ('cost_observations','staff'), ('cost_unit_aliases','staff'),
  ('takeoffs','money'), ('takeoff_lines','money'), ('takeoff_notes','money'), ('walkthrough_models','wt'), ('cost_item_rates','staff');
\o /dev/null

select pg_temp.check((select count(*) from pg_tables where schemaname = 'public' and tablename in (select t from tabs) and rowsecurity) = 8,
  'an estimator table is missing or has RLS off');
select pg_temp.check((select coalesce(reloptions::text, '') like '%security_invoker=true%' from pg_class where oid = 'public.cost_item_rates'::regclass),
  'cost_item_rates does not use the reader''s own permissions');

-- company A: owner a1, office a3, field a4 (no switch), field a5 (money switch), admin a6. Company B: owner b1, field b5 (switch).
insert into auth.users (id, email) values
 ('f3a00000-0000-0000-0000-0000000000a1','a1@est.test'), ('f3a00000-0000-0000-0000-0000000000a3','a3@est.test'),
 ('f3a00000-0000-0000-0000-0000000000a4','a4@est.test'), ('f3a00000-0000-0000-0000-0000000000a5','a5@est.test'),
 ('f3a00000-0000-0000-0000-0000000000a6','a6@est.test'),
 ('f3b00000-0000-0000-0000-0000000000b1','b1@est.test'), ('f3b00000-0000-0000-0000-0000000000b5','b5@est.test');
insert into public.companies (id, name) values ('f3c00000-0000-0000-0000-00000000000a','EA'), ('f3c00000-0000-0000-0000-00000000000b','EB');
insert into public.company_members (company_id, user_id, role, money) values
 ('f3c00000-0000-0000-0000-00000000000a','f3a00000-0000-0000-0000-0000000000a1','owner', false),
 ('f3c00000-0000-0000-0000-00000000000a','f3a00000-0000-0000-0000-0000000000a3','office', false),
 ('f3c00000-0000-0000-0000-00000000000a','f3a00000-0000-0000-0000-0000000000a4','field', false),
 ('f3c00000-0000-0000-0000-00000000000a','f3a00000-0000-0000-0000-0000000000a5','field', true),
 ('f3c00000-0000-0000-0000-00000000000a','f3a00000-0000-0000-0000-0000000000a6','admin', false),
 ('f3c00000-0000-0000-0000-00000000000b','f3b00000-0000-0000-0000-0000000000b1','owner', false),
 ('f3c00000-0000-0000-0000-00000000000b','f3b00000-0000-0000-0000-0000000000b5','field', true);
-- each company's Projects-app sync key (the import scripts use it) and one Hub project
insert into private.hub_sync_keys (company_id, key_hash) values
 ('f3c00000-0000-0000-0000-00000000000a', encode(extensions.digest('est-sync-key-a-' || repeat('a', 40), 'sha256'), 'hex')),
 ('f3c00000-0000-0000-0000-00000000000b', encode(extensions.digest('est-sync-key-b-' || repeat('b', 40), 'sha256'), 'hex'));
insert into public.hub_docs (company_id, path, parent, doc_id, data, money) values
 ('f3c00000-0000-0000-0000-00000000000a', 'projects/p1', 'projects', 'p1', '{"name":"Job 1"}', false),
 ('f3c00000-0000-0000-0000-00000000000b', 'projects/p1', 'projects', 'p1', '{"name":"B job"}', false);

-- ===== the worker (service role) fills every table for both companies; the CHECKs must let real data through =====
create function pg_temp.seed(cid uuid, tag text) returns void language plpgsql as $$
declare it uuid; tk uuid;
begin
  insert into public.estimator_settings (company_id) values (cid);
  insert into public.cost_items (id, company_id, div, csi, category, name, name_key, unit)
  values (('f3e0000' || tag || '-0000-0000-0000-000000000001')::uuid, cid, '06', '06 11 00', 'Lumber', '2x6x16 SPF #2', '2x6x16 spf 2', 'EA')
  returning id into it;
  insert into public.cost_observations (id, company_id, item_id, source_kind, source_ref, doc_hash, line_no, line_hash, vendor,
    vendor_key, project_ref, project_label, observed_on, description, qty, unit_raw, unit, unit_cost, line_total,
    tax_rate, confidence, status)
  values (('f3d0000' || tag || '-0000-0000-0000-000000000001')::uuid, cid, it, 'invoice', 'projects/p1/invoices/i1',
    repeat('a', 64), 1, repeat(tag, 64), 'Lumber Yard', 'lumber yard', 'p1', 'Job 1', date '2026-11-02', '2x6x16 SPF #2 KD',
    120, 'PC', 'EA', 14.89, 1786.80, 0.0840, 'high', 'pending');
  -- accepted history: one price last year, one this year (the trend view)
  insert into public.cost_observations (company_id, item_id, source_kind, source_ref, line_hash, vendor, vendor_key, observed_on,
    description, qty, unit, unit_cost, confidence, status, decided_at)
  values (cid, it, 'invoice', 'costbook:1', repeat('1', 63) || tag, 'Lumber Yard', 'lumber yard', current_date - 500, '2x6x16', 10, 'EA', 10.00, 'high', 'accepted', now()),
         (cid, it, 'invoice', 'costbook:2', repeat('2', 63) || tag, 'Lumber Yard', 'lumber yard', current_date - 30, '2x6x16', 10, 'EA', 12.50, 'high', 'accepted', now());
  insert into public.cost_observations (company_id, source_kind, source_ref, line_hash, vendor, own_crew, observed_on,
    description, qty, unit, unit_cost, confidence, status, decided_at)
  values (cid, 'legacy', 'legacy:row-12', repeat('c', 63) || tag, 'Own framing crew', true, date '2024-05-01',
    'Framing labor', 2400, 'SF', 18.00, 'medium', 'pending', null);
  insert into public.cost_unit_aliases (company_id, raw_key, unit, factor) values (cid, 'bx/50', 'BOX', 1);
  insert into public.takeoffs (id, company_id, project_ref, name, plan_file_ids, tax_rate, fee_pct, contingency_pct, livable_sf, gross_sf)
  values (('f3f0000' || tag || '-0000-0000-0000-000000000001')::uuid, cid, 'p1', 'Test estimate', array['file1'], 0.0315, 15, 12, 3200, 3800)
  returning id into tk;
  insert into public.takeoff_lines (company_id, takeoff_id, line_id, csi, category, description, qty, unit, rate_cents, basis,
    cost_source, confidence, plan_ref, takeoff_math, source_note, ref_section, trace)
  values (cid, tk, 'P05-001', '06 11 00', 'Framing', 'Wall framing 2x6', 3200, 'SF', 1800, 'labor', 'DB LEGACY', 'med', 'A2.1',
    'Main 3,200 SF x 1.0', 'LEGACY REV2 framing $/SF', 7, '{"match":"VENDOR"}');
  insert into public.takeoff_notes (company_id, takeoff_id, kind, pkg, label, body, low_cents, line_ids, extra)
  values (cid, tk, 'alternate', 'P05', 'D-1', 'Delete hot tub', -1500000, array['P05-001'], '{"fractions":[1]}');
  insert into public.walkthrough_models (company_id, project_ref, title, sheets, model)
  values (cid, 'p1', 'Walkthrough', array['A2.1'], '{"levels":[]}');
end $$;
set role service_role;
select pg_temp.seed('f3c00000-0000-0000-0000-00000000000a', 'a');
select pg_temp.seed('f3c00000-0000-0000-0000-00000000000b', 'b');
reset role;

-- ===== 1. reads =====
select pg_temp.login('f3a00000-0000-0000-0000-0000000000a5') \g /dev/null
set role authenticated;
select pg_temp.check(pg_temp.vis(t, 'f3c00000-0000-0000-0000-00000000000a') > 0, 'money-switch field cannot read own ' || t) from tabs where grp <> 'wt';
-- 0035: a walkthrough with no project is managers only; field staff see only their assigned projects' (walkthroughs.sql)
select pg_temp.check(pg_temp.vis('walkthrough_models', 'f3c00000-0000-0000-0000-00000000000a') = 0, 'unassigned field reads a walkthrough');
select pg_temp.check(pg_temp.vis(t, 'f3c00000-0000-0000-0000-00000000000b') = 0, 'A reads B''s ' || t) from tabs;
select pg_temp.check((select n = 2 and lo = 10 and hi = 12.5 and latest = 12.5 and median_12m = 12.5 and median_prev_12m = 10
  from public.cost_item_rates where item_id = 'f3e0000a-0000-0000-0000-000000000001'), '1 rate/trend view wrong (pending prices must not count)');
reset role;
select pg_temp.login('f3a00000-0000-0000-0000-0000000000a3') \g /dev/null
set role authenticated;
select pg_temp.check(pg_temp.vis(t, 'f3c00000-0000-0000-0000-00000000000a') > 0, 'office cannot read ' || t) from tabs;
reset role;
-- field staff without the switch: no estimates or settings, but the cost book is visible (0036); 0035: not assigned to the walkthrough's project, so no walkthrough
select pg_temp.login('f3a00000-0000-0000-0000-0000000000a4') \g /dev/null
set role authenticated;
select pg_temp.check(pg_temp.vis(t, 'f3c00000-0000-0000-0000-00000000000a') <= 0, 'field without money switch reads ' || t) from tabs where grp = 'money';
select pg_temp.check(pg_temp.vis('walkthrough_models', 'f3c00000-0000-0000-0000-00000000000a') = 0, 'unassigned field sees the walkthrough (0035 rule)');
select pg_temp.check(pg_temp.vis(t, 'f3c00000-0000-0000-0000-00000000000a') > 0, 'field without money switch cannot read the cost book: ' || t) from tabs where grp = 'staff';
reset role;
-- another company's owner
select pg_temp.login('f3b00000-0000-0000-0000-0000000000b1') \g /dev/null
set role authenticated;
select pg_temp.check(pg_temp.vis(t, 'f3c00000-0000-0000-0000-00000000000a') <= 0, 'B owner reads A''s ' || t) from tabs;
reset role;
-- signed out
select pg_temp.login(null) \g /dev/null
set role anon;
select pg_temp.check(pg_temp.vis(t, 'f3c00000-0000-0000-0000-00000000000a') <= 0, 'anon reads ' || t) from tabs;
select pg_temp.blocked($q$select public.cost_item_save('f3c00000-0000-0000-0000-00000000000a', null, 'x', 'EA', '01', null, null, null, false)$q$, 'anon saves a cost item');
reset role;

-- ===== 2. worker-only tables: even the owner can't write prices directly =====
select pg_temp.valid($q$insert into public.cost_observations (company_id, source_kind, source_ref, line_hash, observed_on, description, confidence) values ('f3c00000-0000-0000-0000-00000000000a', 'manual', 'm', repeat('e', 64), current_date, 'x', 'low')$q$, '2 direct observation insert');
select pg_temp.login('f3a00000-0000-0000-0000-0000000000a1') \g /dev/null
set role authenticated;
select pg_temp.blocked($q$insert into public.cost_observations (company_id, source_kind, source_ref, line_hash, observed_on, description, confidence) values ('f3c00000-0000-0000-0000-00000000000a', 'manual', 'm', repeat('e', 64), current_date, 'x', 'low')$q$, '2 owner inserts a price directly');
select pg_temp.denied($q$update public.cost_observations set unit_cost = 1 where company_id = 'f3c00000-0000-0000-0000-00000000000a'$q$, '2 owner edits a price directly');
select pg_temp.denied($q$delete from public.cost_observations where company_id = 'f3c00000-0000-0000-0000-00000000000a'$q$, '2 owner deletes price history');
select pg_temp.blocked($q$insert into public.cost_items (company_id, name, name_key, unit) values ('f3c00000-0000-0000-0000-00000000000a', 'x', 'x', 'EA')$q$, '2 owner inserts a cost item directly');
select pg_temp.blocked($q$insert into public.cost_unit_aliases (company_id, raw_key, unit) values ('f3c00000-0000-0000-0000-00000000000a', 'zz', 'EA')$q$, '2 owner inserts a unit alias directly');
select pg_temp.blocked($q$insert into public.walkthrough_models (company_id, title, model) values ('f3c00000-0000-0000-0000-00000000000a', 'x', '{}')$q$, '2 owner writes a walkthrough directly');
select pg_temp.denied($q$update public.estimator_settings set fee_pct = 1 where company_id = 'f3c00000-0000-0000-0000-00000000000a'$q$, '2 owner edits settings directly');
reset role;

-- ===== 3. review queue, catalog, manual prices, settings: office/admin only =====
select pg_temp.login('f3a00000-0000-0000-0000-0000000000a4') \g /dev/null
set role authenticated;
select pg_temp.blocked($q$select public.cost_observation_decide('f3d0000a-0000-0000-0000-000000000001', true, null, null, null)$q$, '3 field without switch accepts a price');
select pg_temp.blocked($q$select public.cost_item_save('f3c00000-0000-0000-0000-00000000000a', null, 'x', 'EA', '01', null, null, null, false)$q$, '3 field without switch adds a cost item');
select pg_temp.blocked($q$select public.cost_unit_alias_save('f3c00000-0000-0000-0000-00000000000a', 'lin ft', 'LF', 1)$q$, '3 field without switch adds a unit alias');
reset role;
-- money switch is NOT enough to approve prices (owner decision 2026-12-09: office and admin only)
select pg_temp.login('f3a00000-0000-0000-0000-0000000000a5') \g /dev/null
set role authenticated;
select pg_temp.blocked($q$select public.cost_observation_decide('f3d0000a-0000-0000-0000-000000000001', true, null, null, null)$q$, '3 money-switch field accepts a price');
select pg_temp.blocked($q$select public.cost_observation_decide('f3d0000a-0000-0000-0000-000000000001', false, null, null, null)$q$, '3 money-switch field rejects a price');
select pg_temp.blocked($q$select public.cost_price_add('f3c00000-0000-0000-0000-00000000000a', 'f3e0000a-0000-0000-0000-000000000001', current_date, 'Me', 1, 1, null, false)$q$, '3 money-switch field types a price');
select pg_temp.blocked($q$select public.cost_item_save('f3c00000-0000-0000-0000-00000000000a', null, 'x', 'EA', '01', null, null, null, false)$q$, '3 money-switch field changes the catalog');
select pg_temp.blocked($q$select public.estimator_settings_save('f3c00000-0000-0000-0000-00000000000a', '{"fee_pct":1}')$q$, '3 money-switch field changes the default fee');
reset role;
select pg_temp.login('f3b00000-0000-0000-0000-0000000000b1') \g /dev/null
set role authenticated;
select pg_temp.blocked($q$select public.cost_observation_decide('f3d0000a-0000-0000-0000-000000000001', false, null, null, null)$q$, '3 B owner rejects A''s price');
select pg_temp.blocked($q$select public.cost_item_save('f3c00000-0000-0000-0000-00000000000a', null, 'x', 'EA', '01', null, null, null, false)$q$, '3 B owner adds to A''s cost book');
select pg_temp.blocked($q$select public.cost_item_save('f3c00000-0000-0000-0000-00000000000b', 'f3e0000a-0000-0000-0000-000000000001', 'renamed', 'EA', '01', null, null, null, false)$q$, '3 B owner renames A''s item through its own company id');
select pg_temp.blocked($q$select public.cost_observation_decide('f3d0000b-0000-0000-0000-000000000001', true, 'f3e0000a-0000-0000-0000-000000000001', null, null)$q$, '3 B owner points its price at A''s item');
select pg_temp.blocked($q$select public.cost_price_add('f3c00000-0000-0000-0000-00000000000b', 'f3e0000a-0000-0000-0000-000000000001', current_date, 'x', 1, 1, null, false)$q$, '3 B owner prices A''s item through its own company id');
select pg_temp.blocked($q$select public.estimator_settings_save('f3c00000-0000-0000-0000-00000000000a', '{"fee_pct":1}')$q$, '3 B owner changes A''s defaults');
reset role;
select pg_temp.login('f3a00000-0000-0000-0000-0000000000a3') \g /dev/null
set role authenticated;
select pg_temp.blocked($q$select public.cost_observation_decide('f3d0000a-0000-0000-0000-000000000001', true, 'f3e0000b-0000-0000-0000-000000000001', null, null)$q$, '3 A points its price at B''s item');
select pg_temp.allowed($q$select public.cost_observation_decide('f3d0000a-0000-0000-0000-000000000001', true, null, null, 'ok')$q$, '3 office accepts a price');
select pg_temp.allowed($q$select public.cost_item_save('f3c00000-0000-0000-0000-00000000000a', null, 'Joist hanger LUS26', 'EA', '06', '06 05 23', 'Hardware', null, false)$q$, '3 office adds an item');
select pg_temp.allowed($q$select public.cost_price_add('f3c00000-0000-0000-0000-00000000000a', 'f3e0000a-0000-0000-0000-000000000001', current_date, 'Phone quote', 13.25, 40, 'called 12/9', false)$q$, '3 office types a price');
select pg_temp.blocked($q$select public.cost_price_add('f3c00000-0000-0000-0000-00000000000a', 'f3e0000a-0000-0000-0000-000000000001', current_date, 'x', 'NaN', 1, null, false)$q$, '3 NaN price');
select pg_temp.blocked($q$select public.cost_price_add('f3c00000-0000-0000-0000-00000000000a', 'f3e0000a-0000-0000-0000-000000000001', current_date, 'x', -5, 1, null, false)$q$, '3 negative typed price');
select pg_temp.blocked($q$select public.cost_item_save('f3c00000-0000-0000-0000-00000000000a', null, 'x', 'lf; drop', '06', null, null, null, false)$q$, '3 malformed unit accepted');
select pg_temp.blocked($q$select public.cost_item_save('f3c00000-0000-0000-0000-00000000000a', null, 'Paid to 123-45-6789', 'EA', '06', null, null, null, false)$q$, '3 SSN in an item name');
select pg_temp.allowed($q$select public.estimator_settings_save('f3c00000-0000-0000-0000-00000000000a', '{"fee_pct":15,"contingency_pct":12,"brand":{"mailing":"P.O. Box 1084"}}')$q$, '3 office saves defaults');
select pg_temp.blocked($q$select public.estimator_settings_save('f3c00000-0000-0000-0000-00000000000a', '{"fee_pct":80}')$q$, '3 fee over 50%');
select pg_temp.blocked($q$select public.estimator_settings_save('f3c00000-0000-0000-0000-00000000000a', '{"brand":{"bank":"routing 021000021 acct 123456789"}}')$q$, '3 bank details in company facts');
reset role;
select pg_temp.login('f3a00000-0000-0000-0000-0000000000a6') \g /dev/null
set role authenticated;
select pg_temp.allowed($q$select public.cost_observation_decide(id, false, null, null, 'dup') from public.cost_observations where company_id = 'f3c00000-0000-0000-0000-00000000000a' and source_kind = 'legacy'$q$, '3 admin rejects a price');
reset role;
select pg_temp.check((select status = 'accepted' and decided_by = 'f3a00000-0000-0000-0000-0000000000a3' and decided_at is not null
  from public.cost_observations where id = 'f3d0000a-0000-0000-0000-000000000001'), '3 decision not stamped with who/when');
select pg_temp.check((select count(*) = 1 from public.cost_observations where company_id = 'f3c00000-0000-0000-0000-00000000000a' and source_kind = 'manual'
  and status = 'accepted' and decided_by = 'f3a00000-0000-0000-0000-0000000000a3' and unit_cost = 13.25), '3 typed price not stored as accepted, stamped');
select pg_temp.check((select fee_pct = 15 and contingency_pct = 12 from public.estimator_settings where company_id = 'f3c00000-0000-0000-0000-00000000000b'),
  '3 default markups are not 15% fee + 12% contingency');
-- an accepted price needs an item, a unit and a price
select pg_temp.login('f3a00000-0000-0000-0000-0000000000a1') \g /dev/null
set role authenticated;
select pg_temp.blocked($q$select public.cost_observation_decide(id, true, null, null, null) from public.cost_observations where company_id = 'f3c00000-0000-0000-0000-00000000000a' and item_id is null$q$, '3 accepted a price with no item');
reset role;

-- ===== 4. estimates (per project) =====
select pg_temp.login('f3a00000-0000-0000-0000-0000000000a4') \g /dev/null
set role authenticated;
select pg_temp.blocked($q$insert into public.takeoffs (company_id, project_ref, name) values ('f3c00000-0000-0000-0000-00000000000a', 'p1', 'x')$q$, '4 field without switch starts an estimate');
select pg_temp.denied($q$update public.takeoff_lines set rate_cents = 1 where company_id = 'f3c00000-0000-0000-0000-00000000000a'$q$, '4 field without switch edits a rate');
reset role;
select pg_temp.login('f3b00000-0000-0000-0000-0000000000b5') \g /dev/null
set role authenticated;
select pg_temp.blocked($q$insert into public.takeoffs (company_id, project_ref, name) values ('f3c00000-0000-0000-0000-00000000000a', 'p1', 'x')$q$, '4 B starts an estimate in A');
select pg_temp.blocked($q$insert into public.takeoff_lines (company_id, takeoff_id, line_id, csi, description) values ('f3c00000-0000-0000-0000-00000000000b', 'f3f0000a-0000-0000-0000-000000000001', 'P01-009', '01 31 13', 'x')$q$, '4 B adds a line to A''s estimate under its own company id');
select pg_temp.denied($q$update public.takeoff_lines set rate_cents = 1 where company_id = 'f3c00000-0000-0000-0000-00000000000a'$q$, '4 B edits A''s rates');
select pg_temp.denied($q$delete from public.takeoffs where company_id = 'f3c00000-0000-0000-0000-00000000000a'$q$, '4 B deletes A''s estimate');
select pg_temp.blocked($q$update public.takeoffs set company_id = 'f3c00000-0000-0000-0000-00000000000a' where id = 'f3f0000b-0000-0000-0000-000000000001'$q$, '4 B moves its estimate into A');
reset role;
select pg_temp.login('f3a00000-0000-0000-0000-0000000000a5') \g /dev/null
set role authenticated;
select pg_temp.blocked($q$insert into public.takeoffs (company_id, name) values ('f3c00000-0000-0000-0000-00000000000a', 'No project')$q$, '4 estimate without a project');
select pg_temp.blocked($q$insert into public.takeoffs (company_id, project_ref, name, created_by) values ('f3c00000-0000-0000-0000-00000000000a', 'p1', 'Spoof', 'f3b00000-0000-0000-0000-0000000000b1')$q$, '4 spoofed creator on insert');
select pg_temp.blocked($q$insert into public.takeoffs (company_id, project_ref, name, source) values ('f3c00000-0000-0000-0000-00000000000a', 'p1', 'Spoof', 'import')$q$, '4 spoofed import source');
select pg_temp.blocked($q$update public.takeoffs set created_by = 'f3b00000-0000-0000-0000-0000000000b1' where company_id = 'f3c00000-0000-0000-0000-00000000000a'$q$, '4 spoofed creator on update');
select pg_temp.blocked($q$update public.takeoffs set project_ref = 'p2' where company_id = 'f3c00000-0000-0000-0000-00000000000a'$q$, '4 estimate moved to another project');
select pg_temp.blocked($q$update public.takeoff_lines set takeoff_id = 'f3f0000b-0000-0000-0000-000000000001' where company_id = 'f3c00000-0000-0000-0000-00000000000a'$q$, '4 moved a line to another estimate');
select pg_temp.allowed($q$insert into public.takeoffs (id, company_id, project_ref, name) values ('f3f0000a-0000-0000-0000-000000000002', 'f3c00000-0000-0000-0000-00000000000a', 'p1', 'Mine')$q$, '4 money-switch field starts an estimate');
select pg_temp.allowed($q$insert into public.takeoff_lines (company_id, takeoff_id, line_id, csi, description, qty, unit, rate_cents) values ('f3c00000-0000-0000-0000-00000000000a', 'f3f0000a-0000-0000-0000-000000000002', 'P03-001', '03 30 00', 'Footing concrete', 12.5, 'CY', 25000)$q$, '4 add a line');
select pg_temp.blocked($q$insert into public.takeoff_lines (company_id, takeoff_id, line_id, csi, description, qty, unit, rate_cents, total_cents) values ('f3c00000-0000-0000-0000-00000000000a', 'f3f0000a-0000-0000-0000-000000000002', 'P03-002', '03 30 00', 'x', 1, 'EA', 1, 999999)$q$, '4 typed a line total');
select pg_temp.blocked($q$insert into public.takeoff_lines (company_id, takeoff_id, line_id, csi, description, qty, unit, rate_cents) values ('f3c00000-0000-0000-0000-00000000000a', 'f3f0000a-0000-0000-0000-000000000002', 'P03-003', '03 30 00', 'x', 1, 'EA', -500)$q$, '4 negative rate');
select pg_temp.blocked($q$insert into public.takeoff_lines (company_id, takeoff_id, line_id, csi, description, qty, unit, rate_cents) values ('f3c00000-0000-0000-0000-00000000000a', 'f3f0000a-0000-0000-0000-000000000002', 'P03-004', '03 30 00', 'x', 'NaN', 'EA', 1)$q$, '4 NaN quantity');
select pg_temp.blocked($q$insert into public.takeoff_lines (company_id, takeoff_id, line_id, csi, description, qty, unit, rate_cents) values ('f3c00000-0000-0000-0000-00000000000a', 'f3f0000a-0000-0000-0000-000000000002', 'P03-005', '03 30 00', 'x', 1, 'EA', 1e15::bigint)$q$, '4 huge rate');
select pg_temp.blocked($q$insert into public.takeoff_lines (company_id, takeoff_id, line_id, csi, description) values ('f3c00000-0000-0000-0000-00000000000a', 'f3f0000a-0000-0000-0000-000000000002', 'P03-006', '3 30 00', 'x')$q$, '4 malformed CSI code');
select pg_temp.blocked($q$insert into public.takeoff_lines (company_id, takeoff_id, line_id, csi, description, takeoff_math) values ('f3c00000-0000-0000-0000-00000000000a', 'f3f0000a-0000-0000-0000-000000000002', 'P03-009', '03 30 00', 'x', '=HYPERLINK("http://x")')$q$, '4 takeoff text that starts with = (would become a formula)');
select pg_temp.blocked($q$insert into public.takeoff_lines (company_id, takeoff_id, line_id, csi, description, ask_sub_question) values ('f3c00000-0000-0000-0000-00000000000a', 'f3f0000a-0000-0000-0000-000000000002', 'P03-007', '03 30 00', 'x', 'wire to routing 021000021')$q$, '4 routing number in an ask-a-sub question');
select pg_temp.blocked($q$update public.takeoffs set facts = '{"owner":"SSN 123-45-6789"}' where id = 'f3f0000a-0000-0000-0000-000000000002'$q$, '4 SSN in project facts');
reset role;
select pg_temp.check((select created_by = 'f3a00000-0000-0000-0000-0000000000a5' and created_at > now() - interval '1 hour' and source = 'app'
  from public.takeoffs where id = 'f3f0000a-0000-0000-0000-000000000002'), '4 creator/date/source not stamped by the database');
select pg_temp.check((select total_cents = 312500 from public.takeoff_lines where takeoff_id = 'f3f0000a-0000-0000-0000-000000000002' and line_id = 'P03-001'),
  '4 line total not qty x rate');
select pg_temp.check((select show_markup and fee_pct = 15 and contingency_pct = 12 and status = 'intake' from public.takeoffs where id = 'f3f0000a-0000-0000-0000-000000000002'),
  '4 new estimate defaults are not: markups shown to the client, 15% fee, 12% contingency, status intake');
-- notes (assumptions, RFIs, exclusions, alternates, risks)
select pg_temp.login('f3a00000-0000-0000-0000-0000000000a4') \g /dev/null
set role authenticated;
select pg_temp.blocked($q$insert into public.takeoff_notes (company_id, takeoff_id, kind, body) values ('f3c00000-0000-0000-0000-00000000000a', 'f3f0000a-0000-0000-0000-000000000001', 'rfi', 'x')$q$, '4 field without switch adds an RFI');
reset role;
select pg_temp.login('f3b00000-0000-0000-0000-0000000000b5') \g /dev/null
set role authenticated;
select pg_temp.blocked($q$insert into public.takeoff_notes (company_id, takeoff_id, kind, body) values ('f3c00000-0000-0000-0000-00000000000b', 'f3f0000a-0000-0000-0000-000000000001', 'exclusion', 'x')$q$, '4 B adds a note to A''s estimate under its own company id');
select pg_temp.denied($q$update public.takeoff_notes set low_cents = 1 where company_id = 'f3c00000-0000-0000-0000-00000000000a'$q$, '4 B edits A''s alternate price');
reset role;
select pg_temp.login('f3a00000-0000-0000-0000-0000000000a5') \g /dev/null
set role authenticated;
select pg_temp.allowed($q$insert into public.takeoff_notes (company_id, takeoff_id, kind, pkg, body) values ('f3c00000-0000-0000-0000-00000000000a', 'f3f0000a-0000-0000-0000-000000000002', 'assumption', 'P03', 'Footings per S-101')$q$, '4 add an assumption');
select pg_temp.blocked($q$insert into public.takeoff_notes (company_id, takeoff_id, kind, body) values ('f3c00000-0000-0000-0000-00000000000a', 'f3f0000a-0000-0000-0000-000000000002', 'gossip', 'x')$q$, '4 unknown note kind');
reset role;
-- delivered estimates are frozen, also for someone who sets the import's switch themselves
update public.takeoffs set status = 'delivered' where id = 'f3f0000a-0000-0000-0000-000000000002';
select pg_temp.login('f3a00000-0000-0000-0000-0000000000a5') \g /dev/null
set role authenticated;
select pg_temp.blocked($q$update public.takeoff_lines set rate_cents = 1 where takeoff_id = 'f3f0000a-0000-0000-0000-000000000002'$q$, '4 edited a delivered estimate');
select pg_temp.blocked($q$insert into public.takeoff_lines (company_id, takeoff_id, line_id, csi, description) values ('f3c00000-0000-0000-0000-00000000000a', 'f3f0000a-0000-0000-0000-000000000002', 'P03-008', '03 30 00', 'x')$q$, '4 added to a delivered estimate');
select pg_temp.blocked($q$update public.takeoff_notes set body = 'changed' where takeoff_id = 'f3f0000a-0000-0000-0000-000000000002'$q$, '4 edited a note on a delivered estimate');
select set_config('estimator.sync', 'on', false);
select pg_temp.blocked($q$update public.takeoff_lines set rate_cents = 1 where takeoff_id = 'f3f0000a-0000-0000-0000-000000000002'$q$, '4 import switch lets a person edit a delivered estimate');
select set_config('estimator.sync', 'off', false);
select pg_temp.allowed($q$update public.takeoffs set status = 'pm_review' where id = 'f3f0000a-0000-0000-0000-000000000002'$q$, '4 move back to PM review');
select pg_temp.allowed($q$update public.takeoff_lines set rate_cents = 26000 where takeoff_id = 'f3f0000a-0000-0000-0000-000000000002' and line_id = 'P03-001'$q$, '4 edit after moving back');
reset role;

-- ===== 5. C3 / bounds backstops on worker writes =====
set role service_role;
select pg_temp.blocked($q$insert into public.cost_observations (company_id, source_kind, source_ref, line_hash, observed_on, description, confidence) values ('f3c00000-0000-0000-0000-00000000000a', 'invoice', 'x', repeat('f', 64), current_date, 'Remit ACH to acct 123456789012', 'low')$q$, '5 bank account in a price description');
select pg_temp.blocked($q$insert into public.cost_observations (company_id, source_kind, source_ref, line_hash, observed_on, description, confidence, unit_cost) values ('f3c00000-0000-0000-0000-00000000000a', 'invoice', 'x', repeat('f', 64), current_date, 'x', 'low', 1e12)$q$, '5 price over $1B');
select pg_temp.blocked($q$insert into public.cost_observations (company_id, source_kind, source_ref, line_hash, observed_on, description, confidence) values ('f3c00000-0000-0000-0000-00000000000a', 'invoice', 'x', repeat('a', 64), current_date, 'x', 'low')$q$, '5 same invoice line stored twice');
select pg_temp.blocked($q$insert into public.cost_observations (company_id, item_id, source_kind, source_ref, line_hash, observed_on, description, confidence) values ('f3c00000-0000-0000-0000-00000000000a', 'f3e0000b-0000-0000-0000-000000000001', 'invoice', 'x', repeat('9', 64), current_date, 'x', 'low')$q$, '5 A price tied to B''s item');
select pg_temp.blocked($q$insert into public.walkthrough_models (company_id, title, model) values ('f3c00000-0000-0000-0000-00000000000a', 'x', '[1]')$q$, '5 walkthrough model not an object');
select pg_temp.blocked($q$update public.estimator_settings set labor_rates = '[{"role":"Framer","name":"Joe Smith SSN 123-45-6789"}]' where company_id = 'f3c00000-0000-0000-0000-00000000000a'$q$, '5 SSN in labor rates');
reset role;

-- ===== 6. imports through the Projects-app sync key =====
select pg_temp.login(null) \g /dev/null
set role anon;
select pg_temp.key(null);
select pg_temp.blocked($q$select public.estimator_sync_costbook('[]')$q$, '6 cost-book import without the sync key');
select pg_temp.blocked($q$select public.estimator_sync_settings('{}')$q$, '6 settings import without the sync key');
select pg_temp.blocked($q$select public.estimator_sync_estimate('p1', '{"name":"x","lines":[]}')$q$, '6 estimate import without the sync key');
select pg_temp.key('wrong-key-' || repeat('z', 40));
select pg_temp.blocked($q$select public.estimator_sync_costbook('[]')$q$, '6 cost-book import with a wrong key');
select pg_temp.key('est-sync-key-a-' || repeat('a', 40));
select pg_temp.allowed($q$select public.estimator_sync_costbook('[{"div":"06","category":"Lumber","name":"LVL 1-3/4 x 9-1/2","unit":"LF","kind":"invoice","ref":"costbook:items:7","hash":"7777777777777777777777777777777777777777777777777777777777777777","vendor":"Lumber Yard","project":"Job 1","on":"2025-06-01","qty":24,"unit_cost":7.25,"line_total":174,"status":"accepted","confidence":"high"},{"div":"06","category":"Lumber","name":"LVL 1-3/4 x 9-1/2","unit":"LF","kind":"invoice","ref":"inv:1","hash":"8888888888888888888888888888888888888888888888888888888888888888","vendor":"Lumber Yard","project":"Job 1","on":"2026-11-01","qty":24,"unit_cost":7.95}]')$q$, '6 cost-book import with the key');
select pg_temp.allowed($q$select public.estimator_sync_costbook('[{"div":"06","category":"Lumber","name":"LVL 1-3/4 x 9-1/2","unit":"LF","kind":"invoice","ref":"costbook:items:7","hash":"7777777777777777777777777777777777777777777777777777777777777777","vendor":"Lumber Yard","on":"2025-06-01","unit_cost":7.25,"status":"accepted"}]')$q$, '6 the same import again');
select pg_temp.check((select (public.estimator_sync_costbook('[{"name":"bank row","unit":"EA","kind":"invoice","ref":"r","hash":"9999999999999999999999999999999999999999999999999999999999999999","on":"2026-01-01","unit_cost":1,"description":"ACH acct 123456789012"},{"name":"bad unit row","unit":"ea; drop","kind":"invoice","ref":"r","hash":"9999999999999999999999999999999999999999999999999999999999999998","on":"2026-01-01","unit_cost":1}]') ->> 'skipped')::int = 2),
  '6 import with a bank account / bad unit in a line not skipped');
select pg_temp.allowed($q$select public.estimator_sync_settings('{"tax_rates":[{"v":"Lumber Yard","t":0.0315,"n":3}],"labor_rates":[{"role":"Framing","md":40}],"brand":{"mailing":"P.O. Box 1084"}}')$q$, '6 settings import');
select pg_temp.blocked($q$select public.estimator_sync_estimate('nope', '{"name":"x","lines":[]}')$q$, '6 estimate for a project that is not in the Hub');
select pg_temp.allowed($q$select public.estimator_sync_estimate('p1', '{"name":"Imported","status":"delivered","tax_rate":0.0315,"fee_pct":15,"contingency_pct":10,"lines":[{"line_id":"P01-001","csi":"01 31 13","description":"Supervision","qty":24,"unit":"MO","rate_cents":1420000,"basis":"labor","cost_source":"DB INVOICE","confidence":"med"}],"notes":[{"kind":"exclusion","pkg":"ALL","body":"Pool"}]}')$q$, '6 estimate import');
select pg_temp.allowed($q$select public.estimator_sync_estimate('p1', '{"name":"Imported","status":"delivered","lines":[{"line_id":"P01-001","csi":"01 31 13","description":"Supervision","qty":24,"unit":"MO","rate_cents":1420000}]}')$q$, '6 estimate import again (replaces its own copy, even delivered)');
select pg_temp.key(null);
reset role;
select pg_temp.check((select count(*) = 2 from public.cost_observations where company_id = 'f3c00000-0000-0000-0000-00000000000a' and source_ref in ('costbook:items:7', 'inv:1')),
  '6 import not stored once per line');
select pg_temp.check((select status from public.cost_observations where source_ref = 'inv:1') = 'pending', '6 an invoice price without a status is not waiting for review');
select pg_temp.check((select count(*) = 1 from public.cost_items where company_id = 'f3c00000-0000-0000-0000-00000000000a' and name = 'LVL 1-3/4 x 9-1/2'), '6 import made duplicate items');
select pg_temp.check(not exists (select 1 from public.cost_observations where line_hash like '999999999999999999999999999999999999999999999999999999999999999%')
  and not exists (select 1 from public.cost_items where name in ('bank row', 'bad unit row')), '6 a skipped import row was stored');
select pg_temp.check(not exists (select 1 from public.cost_observations where company_id = 'f3c00000-0000-0000-0000-00000000000b' and source_ref in ('costbook:items:7', 'inv:1')), '6 A''s key wrote into B');
select pg_temp.check((select count(*) = 1 and min(source) = 'import' from public.takeoffs where company_id = 'f3c00000-0000-0000-0000-00000000000a' and name = 'Imported'),
  '6 re-import did not replace its own copy');
select pg_temp.check((select count(*) = 1 from public.takeoffs where id = 'f3f0000a-0000-0000-0000-000000000001'), '6 import removed an estimate made in the app');
select pg_temp.check((select (brand ->> 'mailing') = 'P.O. Box 1084' and jsonb_array_length(tax_rates) = 1 from public.estimator_settings where company_id = 'f3c00000-0000-0000-0000-00000000000a'),
  '6 settings import not stored');

-- ===== 7. retention =====
select pg_temp.login('f3a00000-0000-0000-0000-0000000000a1') \g /dev/null
set role authenticated;
select pg_temp.blocked($q$select public.estimator_retention(now() + interval '50 years')$q$, '7 owner runs retention');
reset role;
set role service_role;
select pg_temp.allowed($q$select public.estimator_retention()$q$, '7 worker runs retention');
reset role;
select pg_temp.check((select count(*) from public.cost_observations where status = 'accepted') >= 1, '7 retention removed accepted prices');

-- ---------------------------------------------------------------- report
select set_config('request.jwt.claims', '', false);
select set_config('request.headers', '', false);
\o
\pset tuples_only on
select '  HOLE: ' || why from pg_temp.failures;
select case when count(*) = 0 then 'estimator: all attack checks passed' else 'estimator: ' || count(*) || ' HOLE(S)' end from pg_temp.failures;
do $$ begin if exists (select 1 from pg_temp.failures) then raise exception 'estimator attack tests failed'; end if; end $$;
