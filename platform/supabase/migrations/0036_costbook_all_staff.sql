-- 0036: the cost book is readable by ALL staff (owner decision 2026-12-09: "everyone should be able to see the cost
-- book"). DATA-MAP §8v. NOT APPLIED to production by Claude: awaiting the owner's OK on the DATA-MAP rows; the owner runs
-- this file in the Supabase SQL editor (docs/runbooks/estimator.md). Changes no data.
--
-- What changes (read only):
--   * cost_items, cost_observations (price history: vendor, project, date, qty, unit cost) and cost_unit_aliases:
--     readable by every staff member of the company (private.is_staff = a company_members row: owner, admin, office,
--     field — with or without the money switch). The cost_item_rates view follows (security_invoker).
-- What does NOT change:
--   * Subs, clients and architects (project_guests), Portals users (portal_users), other companies and signed-out
--     people: still nothing (they are not company_members).
--   * Writes and decisions: office/admin only, as before (cost_item_save, cost_observation_decide, cost_price_add,
--     cost_unit_alias_save check private.is_manager; tables have no write grants).
--   * Estimates (takeoffs, takeoff_lines, takeoff_notes) and estimator_settings (fee, contingency, company facts, the
--     observed tax and labor rate tables, the source-document list): still money people only (private.can_money).
-- Attack tests: supabase/tests/costbook_staff.sql (and the staff groups in supabase/tests/estimator.sql).
-- Before this runs, the website still works: field staff without the money switch read no rows and the Cost Book page
-- tells them they have no access (src/app/hub/costbook/route.ts).

drop policy if exists cost_items_money_read on public.cost_items;
drop policy if exists cost_observations_money_read on public.cost_observations;
drop policy if exists cost_unit_aliases_money_read on public.cost_unit_aliases;
drop policy if exists cost_items_staff_read on public.cost_items;
drop policy if exists cost_observations_staff_read on public.cost_observations;
drop policy if exists cost_unit_aliases_staff_read on public.cost_unit_aliases;
create policy cost_items_staff_read on public.cost_items for select to authenticated using (private.is_staff(company_id));
create policy cost_observations_staff_read on public.cost_observations for select to authenticated using (private.is_staff(company_id));
create policy cost_unit_aliases_staff_read on public.cost_unit_aliases for select to authenticated using (private.is_staff(company_id));

comment on table public.cost_items is 'DATA-MAP §8v. Cost book catalog (name, unit, CSI division, category). All staff read (owner 2026-12-09, 0036); office/admin change (cost_item_save).';
comment on table public.cost_observations is 'DATA-MAP §8v. Price history: every unit price seen (vendor, date, project, source document, qty, unit, price). All staff read (owner 2026-12-09, 0036). Invoice prices arrive pending; office/admin accept or reject (cost_observation_decide).';
comment on table public.cost_unit_aliases is 'DATA-MAP §8v. Unit spellings → standard unit. All staff read (0036); office/admin change (cost_unit_alias_save).';
