-- Job Cost tab: each project's audit (subs paid, overpayments, open bills, change orders,
-- lien waivers) lives at projects/<id>/jobcost/<doc>. It is money: owner, admin and office only.
-- Run this BEFORE any jobcost record is added to the master, so the nightly copy marks it money.

create or replace function private.hub_is_money(p text)
returns boolean language sql immutable set search_path = '' as $$
  select coalesce((string_to_array(p, '/'))[1] in ('review', 'runs', 'ops'), false)
      or coalesce((string_to_array(p, '/'))[1] = 'projects'
          and (string_to_array(p, '/'))[3] in ('invoices', 'estimates', 'draws', 'changeOrders', 'review', 'jobcost'), false)
$$;

-- Re-mark anything already copied under jobcost (normally nothing yet).
update public.hub_docs set money = true
 where not money and private.hub_is_money(path);
