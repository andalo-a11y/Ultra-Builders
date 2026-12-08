-- Estimator (0030 DRAFT, DATA-MAP §8s PROPOSED). Attack cases first: other company read/write, staff without the money
-- switch, anon, direct writes to worker-only tables, spoofed creator/company, generated totals, frozen final estimates,
-- C3 backstops, number bounds, the review queue and retention. Run by scripts/test-db.sh.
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
insert into tabs values ('cost_items','money'), ('cost_observations','money'), ('cost_unit_aliases','money'),
  ('takeoffs','money'), ('takeoff_lines','money'), ('takeoff_notes','money'), ('walkthrough_models','staff');
\o /dev/null

select pg_temp.check((select count(*) from pg_tables where schemaname = 'public' and tablename in (select t from tabs) and rowsecurity) = 7,
  'an estimator table is missing or has RLS off');

-- company A: owner a1, office a3, field a4 (no switch), field a5 (money switch). Company B: owner b1, field b5 (switch).
insert into auth.users (id, email) values
 ('f3a00000-0000-0000-0000-0000000000a1','a1@est.test'), ('f3a00000-0000-0000-0000-0000000000a3','a3@est.test'),
 ('f3a00000-0000-0000-0000-0000000000a4','a4@est.test'), ('f3a00000-0000-0000-0000-0000000000a5','a5@est.test'),
 ('f3b00000-0000-0000-0000-0000000000b1','b1@est.test'), ('f3b00000-0000-0000-0000-0000000000b5','b5@est.test');
insert into public.companies (id, name) values ('f3c00000-0000-0000-0000-00000000000a','EA'), ('f3c00000-0000-0000-0000-00000000000b','EB');
insert into public.company_members (company_id, user_id, role, money) values
 ('f3c00000-0000-0000-0000-00000000000a','f3a00000-0000-0000-0000-0000000000a1','owner', false),
 ('f3c00000-0000-0000-0000-00000000000a','f3a00000-0000-0000-0000-0000000000a3','office', false),
 ('f3c00000-0000-0000-0000-00000000000a','f3a00000-0000-0000-0000-0000000000a4','field', false),
 ('f3c00000-0000-0000-0000-00000000000a','f3a00000-0000-0000-0000-0000000000a5','field', true),
 ('f3c00000-0000-0000-0000-00000000000b','f3b00000-0000-0000-0000-0000000000b1','owner', false),
 ('f3c00000-0000-0000-0000-00000000000b','f3b00000-0000-0000-0000-0000000000b5','field', true);

-- ===== the worker (service role) fills every table for both companies; the CHECKs must let real data through =====
create function pg_temp.seed(cid uuid, tag text) returns void language plpgsql as $$
declare it uuid; tk uuid;
begin
  insert into public.cost_items (id, company_id, div, csi, category, name, name_key, unit)
  values (('f3e0000' || tag || '-0000-0000-0000-000000000001')::uuid, cid, '06', '06 11 00', 'Lumber', '2x6x16 SPF #2', '2x6x16 spf 2', 'EA')
  returning id into it;
  insert into public.cost_observations (id, company_id, item_id, source_kind, source_ref, doc_hash, line_no, line_hash, vendor,
    vendor_key, project_ref, project_label, observed_on, description, qty, unit_raw, unit, unit_cost_cents, line_total_cents,
    tax_rate, confidence, status)
  values (('f3d0000' || tag || '-0000-0000-0000-000000000001')::uuid, cid, it, 'invoice', 'projects/p1/invoices/i1',
    repeat('a', 64), 1, repeat(tag, 64), 'Lumber Yard', 'lumber yard', 'p1', 'Job 1', date '2026-11-02', '2x6x16 SPF #2 KD',
    120, 'PC', 'EA', 1489, 178680, 0.0840, 'high', 'pending');
  insert into public.cost_observations (company_id, source_kind, source_ref, line_hash, vendor, own_crew, observed_on,
    description, qty, unit, unit_cost_cents, confidence, status, decided_at)
  values (cid, 'legacy', 'legacy:row-12', repeat('c', 63) || tag, 'Own framing crew', true, date '2024-05-01',
    'Framing labor', 2400, 'SF', 1800, 'medium', 'pending', null);
  insert into public.cost_unit_aliases (company_id, raw_key, unit, factor) values (cid, 'bx/50', 'BOX', 1);
  insert into public.takeoffs (id, company_id, project_ref, name, plan_file_ids, tax_rate, fee_pct, contingency_pct, livable_sf, gross_sf)
  values (('f3f0000' || tag || '-0000-0000-0000-000000000001')::uuid, cid, 'p1', 'Test estimate', array['file1'], 0.0315, 15, 10, 3200, 3800)
  returning id into tk;
  insert into public.takeoff_lines (company_id, takeoff_id, line_id, csi, category, description, qty, unit, rate_cents, basis,
    cost_source, confidence, plan_ref, takeoff_math, source_note, ref_section)
  values (cid, tk, 'P05-001', '06 11 00', 'Framing', 'Wall framing 2x6', 3200, 'SF', 1800, 'labor', 'DB LEGACY', 'med', 'A2.1',
    'Main 3,200 SF x 1.0', 'LEGACY REV2 framing $/SF', 7);
  insert into public.takeoff_notes (company_id, takeoff_id, kind, pkg, label, body, low_cents, line_ids)
  values (cid, tk, 'alternate', 'P05', 'D-1', 'Delete hot tub', -1500000, array['P05-001']);
  insert into public.walkthrough_models (company_id, project_ref, title, sheets, model)
  values (cid, 'p1', 'Walkthrough', array['A2.1'], '{"levels":[]}');
end $$;
set role service_role;
select pg_temp.seed('f3c00000-0000-0000-0000-00000000000a', 'a');
select pg_temp.seed('f3c00000-0000-0000-0000-00000000000b', 'b');
reset role;

-- ===== 1. reads =====
-- money people of A see A's cost rows and none of B's
select pg_temp.login('f3a00000-0000-0000-0000-0000000000a5') \g /dev/null
set role authenticated;
select pg_temp.check(pg_temp.vis(t, 'f3c00000-0000-0000-0000-00000000000a') > 0, 'money-switch field cannot read own ' || t) from tabs;
select pg_temp.check(pg_temp.vis(t, 'f3c00000-0000-0000-0000-00000000000b') = 0, 'A reads B''s ' || t) from tabs;
reset role;
select pg_temp.login('f3a00000-0000-0000-0000-0000000000a3') \g /dev/null
set role authenticated;
select pg_temp.check(pg_temp.vis(t, 'f3c00000-0000-0000-0000-00000000000a') > 0, 'office cannot read ' || t) from tabs;
reset role;
-- field staff without the switch: no prices, but the walkthrough is visible
select pg_temp.login('f3a00000-0000-0000-0000-0000000000a4') \g /dev/null
set role authenticated;
select pg_temp.check(pg_temp.vis(t, 'f3c00000-0000-0000-0000-00000000000a') <= 0, 'field without money switch reads ' || t) from tabs where grp = 'money';
select pg_temp.check(pg_temp.vis('walkthrough_models', 'f3c00000-0000-0000-0000-00000000000a') = 1, 'field cannot see the walkthrough');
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
select pg_temp.denied($q$update public.cost_observations set unit_cost_cents = 1 where company_id = 'f3c00000-0000-0000-0000-00000000000a'$q$, '2 owner edits a price directly');
select pg_temp.denied($q$delete from public.cost_observations where company_id = 'f3c00000-0000-0000-0000-00000000000a'$q$, '2 owner deletes price history');
select pg_temp.blocked($q$insert into public.cost_items (company_id, name, name_key, unit) values ('f3c00000-0000-0000-0000-00000000000a', 'x', 'x', 'EA')$q$, '2 owner inserts a cost item directly');
select pg_temp.blocked($q$insert into public.cost_unit_aliases (company_id, raw_key, unit) values ('f3c00000-0000-0000-0000-00000000000a', 'zz', 'EA')$q$, '2 owner inserts a unit alias directly');
select pg_temp.blocked($q$insert into public.walkthrough_models (company_id, title, model) values ('f3c00000-0000-0000-0000-00000000000a', 'x', '{}')$q$, '2 owner writes a walkthrough directly');
reset role;

-- ===== 3. review queue and catalog functions =====
select pg_temp.login('f3a00000-0000-0000-0000-0000000000a4') \g /dev/null
set role authenticated;
select pg_temp.blocked($q$select public.cost_observation_decide('f3d0000a-0000-0000-0000-000000000001', true, null, null, null)$q$, '3 field without switch accepts a price');
select pg_temp.blocked($q$select public.cost_item_save('f3c00000-0000-0000-0000-00000000000a', null, 'x', 'EA', '01', null, null, null, false)$q$, '3 field without switch adds a cost item');
select pg_temp.blocked($q$select public.cost_unit_alias_save('f3c00000-0000-0000-0000-00000000000a', 'lin ft', 'LF', 1)$q$, '3 field without switch adds a unit alias');
reset role;
select pg_temp.login('f3b00000-0000-0000-0000-0000000000b1') \g /dev/null
set role authenticated;
select pg_temp.blocked($q$select public.cost_observation_decide('f3d0000a-0000-0000-0000-000000000001', false, null, null, null)$q$, '3 B owner rejects A''s price');
select pg_temp.blocked($q$select public.cost_item_save('f3c00000-0000-0000-0000-00000000000a', null, 'x', 'EA', '01', null, null, null, false)$q$, '3 B owner adds to A''s cost book');
select pg_temp.blocked($q$select public.cost_item_save('f3c00000-0000-0000-0000-00000000000b', 'f3e0000a-0000-0000-0000-000000000001', 'renamed', 'EA', '01', null, null, null, false)$q$, '3 B owner renames A''s item through its own company id');
select pg_temp.blocked($q$select public.cost_observation_decide('f3d0000b-0000-0000-0000-000000000001', true, 'f3e0000a-0000-0000-0000-000000000001', null, null)$q$, '3 B owner points its price at A''s item');
reset role;
select pg_temp.login('f3a00000-0000-0000-0000-0000000000a5') \g /dev/null
set role authenticated;
select pg_temp.blocked($q$select public.cost_observation_decide('f3d0000a-0000-0000-0000-000000000001', true, 'f3e0000b-0000-0000-0000-000000000001', null, null)$q$, '3 A points its price at B''s item');
select pg_temp.allowed($q$select public.cost_observation_decide('f3d0000a-0000-0000-0000-000000000001', true, null, null, 'ok')$q$, '3 money-switch field accepts a price');
select pg_temp.allowed($q$select public.cost_item_save('f3c00000-0000-0000-0000-00000000000a', null, 'Joist hanger LUS26', 'EA', '07', '06 05 23', 'Hardware', null, false)$q$, '3 money-switch field adds an item');
select pg_temp.blocked($q$select public.cost_item_save('f3c00000-0000-0000-0000-00000000000a', null, 'x', 'FURLONG', '07', null, null, null, false)$q$, '3 unknown unit accepted');
select pg_temp.blocked($q$select public.cost_item_save('f3c00000-0000-0000-0000-00000000000a', null, 'Paid to 123-45-6789', 'EA', '07', null, null, null, false)$q$, '3 SSN in an item name');
reset role;
select pg_temp.check((select status = 'accepted' and decided_by = 'f3a00000-0000-0000-0000-0000000000a5' and decided_at is not null
  from public.cost_observations where id = 'f3d0000a-0000-0000-0000-000000000001'), '3 decision not stamped with who/when');
-- an accepted price needs an item, a unit and a price
select pg_temp.login('f3a00000-0000-0000-0000-0000000000a1') \g /dev/null
set role authenticated;
select pg_temp.blocked($q$select public.cost_observation_decide(id, true, null, null, null) from public.cost_observations where company_id = 'f3c00000-0000-0000-0000-00000000000a' and item_id is null$q$, '3 accepted a price with no item');
reset role;

-- ===== 4. takeoffs =====
select pg_temp.login('f3a00000-0000-0000-0000-0000000000a4') \g /dev/null
set role authenticated;
select pg_temp.blocked($q$insert into public.takeoffs (company_id, name) values ('f3c00000-0000-0000-0000-00000000000a', 'x')$q$, '4 field without switch starts an estimate');
select pg_temp.denied($q$update public.takeoff_lines set rate_cents = 1 where company_id = 'f3c00000-0000-0000-0000-00000000000a'$q$, '4 field without switch edits a rate');
reset role;
select pg_temp.login('f3b00000-0000-0000-0000-0000000000b5') \g /dev/null
set role authenticated;
select pg_temp.blocked($q$insert into public.takeoffs (company_id, name) values ('f3c00000-0000-0000-0000-00000000000a', 'x')$q$, '4 B starts an estimate in A');
select pg_temp.blocked($q$insert into public.takeoff_lines (company_id, takeoff_id, line_id, csi, description) values ('f3c00000-0000-0000-0000-00000000000b', 'f3f0000a-0000-0000-0000-000000000001', 'P01-009', '01 31 13', 'x')$q$, '4 B adds a line to A''s estimate under its own company id');
select pg_temp.denied($q$update public.takeoff_lines set rate_cents = 1 where company_id = 'f3c00000-0000-0000-0000-00000000000a'$q$, '4 B edits A''s rates');
select pg_temp.denied($q$delete from public.takeoffs where company_id = 'f3c00000-0000-0000-0000-00000000000a'$q$, '4 B deletes A''s estimate');
select pg_temp.blocked($q$update public.takeoffs set company_id = 'f3c00000-0000-0000-0000-00000000000a' where id = 'f3f0000b-0000-0000-0000-000000000001'$q$, '4 B moves its estimate into A');
reset role;
select pg_temp.login('f3a00000-0000-0000-0000-0000000000a5') \g /dev/null
set role authenticated;
select pg_temp.blocked($q$insert into public.takeoffs (company_id, name, created_by) values ('f3c00000-0000-0000-0000-00000000000a', 'Spoof', 'f3b00000-0000-0000-0000-0000000000b1')$q$, '4 spoofed creator on insert');
select pg_temp.blocked($q$update public.takeoffs set created_by = 'f3b00000-0000-0000-0000-0000000000b1' where company_id = 'f3c00000-0000-0000-0000-00000000000a'$q$, '4 spoofed creator on update');
select pg_temp.blocked($q$update public.takeoff_lines set takeoff_id = 'f3f0000b-0000-0000-0000-000000000001' where company_id = 'f3c00000-0000-0000-0000-00000000000a'$q$, '4 moved a line to another estimate');
select pg_temp.allowed($q$insert into public.takeoffs (id, company_id, name) values ('f3f0000a-0000-0000-0000-000000000002', 'f3c00000-0000-0000-0000-00000000000a', 'Mine')$q$, '4 money-switch field starts an estimate');
select pg_temp.allowed($q$insert into public.takeoff_lines (company_id, takeoff_id, line_id, csi, description, qty, unit, rate_cents) values ('f3c00000-0000-0000-0000-00000000000a', 'f3f0000a-0000-0000-0000-000000000002', 'P03-001', '03 30 00', 'Footing concrete', 12.5, 'CY', 25000)$q$, '4 add a line');
select pg_temp.blocked($q$insert into public.takeoff_lines (company_id, takeoff_id, line_id, csi, description, qty, unit, rate_cents, total_cents) values ('f3c00000-0000-0000-0000-00000000000a', 'f3f0000a-0000-0000-0000-000000000002', 'P03-002', '03 30 00', 'x', 1, 'EA', 1, 999999)$q$, '4 typed a line total');
select pg_temp.blocked($q$insert into public.takeoff_lines (company_id, takeoff_id, line_id, csi, description, qty, unit, rate_cents) values ('f3c00000-0000-0000-0000-00000000000a', 'f3f0000a-0000-0000-0000-000000000002', 'P03-003', '03 30 00', 'x', 1, 'EA', -500)$q$, '4 negative rate');
select pg_temp.blocked($q$insert into public.takeoff_lines (company_id, takeoff_id, line_id, csi, description, qty, unit, rate_cents) values ('f3c00000-0000-0000-0000-00000000000a', 'f3f0000a-0000-0000-0000-000000000002', 'P03-004', '03 30 00', 'x', 'NaN', 'EA', 1)$q$, '4 NaN quantity');
select pg_temp.blocked($q$insert into public.takeoff_lines (company_id, takeoff_id, line_id, csi, description, qty, unit, rate_cents) values ('f3c00000-0000-0000-0000-00000000000a', 'f3f0000a-0000-0000-0000-000000000002', 'P03-005', '03 30 00', 'x', 1, 'EA', 1e15::bigint)$q$, '4 huge rate');
select pg_temp.blocked($q$insert into public.takeoff_lines (company_id, takeoff_id, line_id, csi, description) values ('f3c00000-0000-0000-0000-00000000000a', 'f3f0000a-0000-0000-0000-000000000002', 'P03-006', '3 30 00', 'x')$q$, '4 malformed CSI code');
select pg_temp.blocked($q$insert into public.takeoff_lines (company_id, takeoff_id, line_id, csi, description, ask_sub_question) values ('f3c00000-0000-0000-0000-00000000000a', 'f3f0000a-0000-0000-0000-000000000002', 'P03-007', '03 30 00', 'x', 'wire to routing 021000021')$q$, '4 routing number in an ask-a-sub question');
reset role;
select pg_temp.check((select created_by = 'f3a00000-0000-0000-0000-0000000000a5' and created_at > now() - interval '1 hour'
  from public.takeoffs where id = 'f3f0000a-0000-0000-0000-000000000002'), '4 creator/date not stamped by the database');
select pg_temp.check((select total_cents = 312500 from public.takeoff_lines where takeoff_id = 'f3f0000a-0000-0000-0000-000000000002' and line_id = 'P03-001'),
  '4 line total not qty x rate');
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
select pg_temp.check((select not show_markup from public.takeoffs where id = 'f3f0000a-0000-0000-0000-000000000002'), '4 new estimate shows markup to clients by default');
-- final estimates are frozen
update public.takeoffs set status = 'final' where id = 'f3f0000a-0000-0000-0000-000000000002';
select pg_temp.login('f3a00000-0000-0000-0000-0000000000a5') \g /dev/null
set role authenticated;
select pg_temp.blocked($q$update public.takeoff_lines set rate_cents = 1 where takeoff_id = 'f3f0000a-0000-0000-0000-000000000002'$q$, '4 edited a final estimate');
select pg_temp.blocked($q$insert into public.takeoff_lines (company_id, takeoff_id, line_id, csi, description) values ('f3c00000-0000-0000-0000-00000000000a', 'f3f0000a-0000-0000-0000-000000000002', 'P03-008', '03 30 00', 'x')$q$, '4 added to a final estimate');
select pg_temp.blocked($q$update public.takeoff_notes set body = 'changed' where takeoff_id = 'f3f0000a-0000-0000-0000-000000000002'$q$, '4 edited a note on a final estimate');
reset role;

-- ===== 5. C3 / bounds backstops on worker writes =====
set role service_role;
select pg_temp.blocked($q$insert into public.cost_observations (company_id, source_kind, source_ref, line_hash, observed_on, description, confidence) values ('f3c00000-0000-0000-0000-00000000000a', 'invoice', 'x', repeat('f', 64), current_date, 'Remit ACH to acct 123456789012', 'low')$q$, '5 bank account in a price description');
select pg_temp.blocked($q$insert into public.cost_observations (company_id, source_kind, source_ref, line_hash, observed_on, description, confidence, unit_cost_cents) values ('f3c00000-0000-0000-0000-00000000000a', 'invoice', 'x', repeat('f', 64), current_date, 'x', 'low', 1e14::bigint)$q$, '5 price over $1B');
select pg_temp.blocked($q$insert into public.cost_observations (company_id, source_kind, source_ref, line_hash, observed_on, description, confidence) values ('f3c00000-0000-0000-0000-00000000000a', 'invoice', 'x', repeat('a', 64), current_date, 'x', 'low')$q$, '5 same invoice line stored twice');
select pg_temp.blocked($q$insert into public.cost_observations (company_id, item_id, source_kind, source_ref, line_hash, observed_on, description, confidence) values ('f3c00000-0000-0000-0000-00000000000a', 'f3e0000b-0000-0000-0000-000000000001', 'invoice', 'x', repeat('9', 64), current_date, 'x', 'low')$q$, '5 A price tied to B''s item');
select pg_temp.blocked($q$insert into public.walkthrough_models (company_id, title, model) values ('f3c00000-0000-0000-0000-00000000000a', 'x', '[1]')$q$, '5 walkthrough model not an object');
reset role;

-- ===== 6. retention =====
select pg_temp.login('f3a00000-0000-0000-0000-0000000000a1') \g /dev/null
set role authenticated;
select pg_temp.blocked($q$select public.estimator_retention(now() + interval '50 years')$q$, '6 owner runs retention');
reset role;
set role service_role;
select pg_temp.allowed($q$select public.estimator_retention()$q$, '6 worker runs retention');
reset role;
select pg_temp.check((select count(*) from public.cost_observations where status = 'accepted') >= 1, '6 retention removed accepted prices');

-- ---------------------------------------------------------------- report
select set_config('request.jwt.claims', '', false);
\o
\pset tuples_only on
select '  HOLE: ' || why from pg_temp.failures;
select case when count(*) = 0 then 'estimator: all attack checks passed' else 'estimator: ' || count(*) || ' HOLE(S)' end from pg_temp.failures;
do $$ begin if exists (select 1 from pg_temp.failures) then raise exception 'estimator attack tests failed'; end if; end $$;
