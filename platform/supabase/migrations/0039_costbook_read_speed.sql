-- 0039: the cost book's read rule checks access once per read, not once per row (speed step 1, owner OK 2026-12-09).
-- Same people, same rows as 0036; only how the rule is written changes. Changes no data, no grant.
--
-- Why: 0036's rule "private.is_staff(company_id)" is a function call the database makes for EVERY row it reads, each one a
-- lookup in company_members. The Cost Book page reads the whole book (~16,000 prices on the live site): measured on the
-- rehearsal copy with a production-size made-up book, 108–125 ms of the read was these checks, vs 4.9 ms when the
-- person's companies are looked up once and each row only compared with that list.
-- What: private.my_staff_companies() = the companies where the signed-in person has a company_members row (exactly what
-- is_staff checks, any role, with or without the money switch), and the three read rules become
-- "company_id in (select private.my_staff_companies())", which the database works out once per query.
-- Who reads what is unchanged: every staff member of the company; subs, clients, architects, Portals users, other
-- companies and signed-out people nothing. Attack tests: supabase/tests/costbook_policy.sql (same rows as is_staff for
-- every kind of person) and supabase/tests/costbook_staff.sql (unchanged, still passes).
-- Order: run after 0036. Safe before or after the website deploy (the website reads the tables the same way).

create or replace function private.my_staff_companies()
returns setof uuid language sql stable security definer set search_path = '' as $$
  select company_id from public.company_members where user_id = (select auth.uid())
$$;
revoke all on function private.my_staff_companies() from public, anon;
grant execute on function private.my_staff_companies() to authenticated;

drop policy if exists cost_items_staff_read on public.cost_items;
drop policy if exists cost_observations_staff_read on public.cost_observations;
drop policy if exists cost_unit_aliases_staff_read on public.cost_unit_aliases;
create policy cost_items_staff_read on public.cost_items for select to authenticated
  using (company_id in (select private.my_staff_companies()));
create policy cost_observations_staff_read on public.cost_observations for select to authenticated
  using (company_id in (select private.my_staff_companies()));
create policy cost_unit_aliases_staff_read on public.cost_unit_aliases for select to authenticated
  using (company_id in (select private.my_staff_companies()));
