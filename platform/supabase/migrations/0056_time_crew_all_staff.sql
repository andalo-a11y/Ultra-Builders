-- 0056 — Everyone on the team can be on the crew (owner, 2026-12-15: "we need to make Office and admin part of the
-- crew as well ... any employee that has been invited needs to also be on the foreman list ... I need Office/PM to be
-- on the crew list so I can clock them in"). Example: a PM who works in the field every day.
--
-- Before: the crew board (time_crew) and who a foreman may clock in or out (private.crewable) were field workers and
-- foremen only. Now they are every member of the company (owner, admin, office, field). Guests and clients are not
-- company members, so they are still never on a crew. Nothing else changes:
--   - only a foreman or a manager can read the crew board or clock people in/out (same guards as before);
--   - only a manager can tick someone as foreman (time_set_foreman, unchanged; it already took any member);
--   - the board still shows no history, pay or locations; another company's people are still refused.
-- No new table or field; no new personal data (DATA-MAP §time clock note updated).

create or replace function private.crewable(cid uuid, uid uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.company_members where company_id = cid and user_id = uid)
$$;

create or replace function public.time_crew(p_company uuid)
returns table (user_id uuid, name text, foreman boolean, entry_id uuid, project_ref text, project_name text, clock_in timestamptz,
               on_lunch boolean, source text, today_min int)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not (private.is_foreman(p_company) or private.is_manager(p_company)) then raise exception 'Not allowed' using errcode = '42501'; end if;
  return query
  select m.user_id, coalesce(nullif(p.full_name, ''), split_part(p.email, '@', 1), 'Someone'), m.foreman,
         e.id, e.project_ref, e.project_name, e.clock_in, (e.lunch_start is not null and e.lunch_end is null), e.source,
         private.day_min(p_company, m.user_id, now())
    from public.company_members m
    left join public.profiles p on p.id = m.user_id
    left join public.time_entries e on e.company_id = m.company_id and e.user_id = m.user_id and e.clock_out is null
   where m.company_id = p_company
   order by 2;
end $$;
