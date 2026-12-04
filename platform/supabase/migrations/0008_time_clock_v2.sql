-- 0008: Time clock v2 (owner OK 2026-12-04, "ship" after reviewing the /time/preview screens).
--
-- What changes:
--   * Several jobs in one day: switch jobs in one step; say what was done at each job (work buttons, optional note);
--     add a job you forgot to switch to (splits the current shift; the office checks it).
--   * Lunch: tap ALMUERZO / VOLVER (real minutes) or answer "Did you take lunch?" at clock-out.
--     A lunch under 30 minutes is not deducted (paid) and is flagged for the office. Nothing is pre-selected.
--   * Forgotten clock-outs: any shift still open at 6:00 pm (Denver) on its day, or after 12 hours, is closed and
--     marked "auto-closed". It counts as 0 paid hours until the worker says when they left (next morning)
--     or the office fixes it. A week with an unresolved auto-closed shift can't be approved.
--   * Foremen: a "foreman" switch per team member. A foreman can clock field workers in and out; the entry records
--     who did it and the FOREMAN's location at the tap. Foremen see only today's crew status (no history, no pay,
--     no locations). Workers can dispute a time; the office sees it.
--   * Office "Needs a look": accept checked entries.
--   * Language (English / Spanish) saved on the person's profile.
-- Location is still taken only at taps (clock in, clock out, switch). Nothing in between.

-- ---------- columns ----------
alter table public.time_entries
  add column work            text[] not null default '{}',
  add column lunch_start     timestamptz,
  add column lunch_end       timestamptz,
  add column lunch_answer    text check (lunch_answer in ('tapped', '30', '45', '60', 'none')),
  add column no_lunch_reason text check (no_lunch_reason in ('busy', 'ate_working', 'other')),
  add column out_status      text check (out_status in ('auto_closed', 'reported')),
  add column clocked_by      uuid references auth.users (id) on delete set null,
  add column dispute         text check (char_length(dispute) <= 500),
  add column checked_at      timestamptz,
  add column checked_by      uuid references auth.users (id) on delete set null;
alter table public.time_entries add constraint time_work_keys check (
  work <@ array['framing','concrete','drywall','paint','plumbing','electrical','carpentry','demo','material','cleanup','other']::text[]);
alter table public.time_entries add constraint time_lunch_order check (lunch_end is null or (lunch_start is not null and lunch_end >= lunch_start));
alter table public.time_entries drop constraint time_entries_source_check;
alter table public.time_entries add constraint time_entries_source_check check (source in ('clock', 'manual', 'foreman', 'worker'));
alter table public.time_entries drop constraint time_entries_out_flag_check;
alter table public.time_entries add constraint time_entries_out_flag_check check (out_flag in ('ok', 'off_site', 'no_location', 'no_pin', 'manual', 'auto'));
alter table public.time_entry_changes drop constraint time_entry_changes_action_check;
alter table public.time_entry_changes add constraint time_entry_changes_action_check check (action in (
  'clock_in', 'clock_out', 'correct', 'add', 'delete', 'approve', 'unapprove',
  'lunch', 'switch', 'auto_close', 'report', 'work', 'split', 'dispute', 'accept', 'foreman_in', 'foreman_out'));

alter table public.company_members add column foreman boolean not null default false;
alter table public.profiles add column lang text check (lang in ('en', 'es'));
-- (column grants from 0002 stay: people can't write these columns directly; only the functions below can.)

-- ---------- helpers ----------
create or replace function private.is_foreman(cid uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.company_members where company_id = cid and user_id = (select auth.uid()) and foreman)
$$;
-- minutes of a tapped lunch that are deducted: a break under 30 minutes is paid (not deducted)
create or replace function private.lunch_deduct(s timestamptz, e timestamptz)
returns int language sql immutable set search_path = '' as $$
  select case when s is null or e is null then 0
              when extract(epoch from e - s) / 60 >= 30 then floor(extract(epoch from e - s) / 60)::int else 0 end
$$;
create or replace function private.answer_min(a text)
returns int language sql immutable set search_path = '' as $$
  select case a when '30' then 30 when '45' then 45 when '60' then 60 else 0 end
$$;
create or replace function private.check_work(w text[], n text)
returns void language plpgsql immutable set search_path = '' as $$
begin
  if w is not null and (cardinality(w) > 11 or not (w <@ array['framing','concrete','drywall','paint','plumbing','electrical','carpentry','demo','material','cleanup','other']::text[])) then
    raise exception 'Unknown work type' using errcode = '22023';
  end if;
  if char_length(coalesce(n, '')) > 2000 then raise exception 'Note is too long' using errcode = '22023'; end if;
end $$;
-- 6:00 pm Denver on the day a shift started
create or replace function private.cutoff_of(t timestamptz)
returns timestamptz language sql stable set search_path = '' as $$
  select ((t at time zone 'America/Denver')::date + time '18:00') at time zone 'America/Denver'
$$;

-- Close shifts left open: at 6:00 pm on their day, or 12 hours after start (whichever comes first, never before start).
create or replace function private.time_sweep(cid uuid)
returns int language plpgsql volatile security definer set search_path = '' as $$
declare e public.time_entries; b jsonb; stop timestamptz; n int := 0;
begin
  for e in select * from public.time_entries
            where company_id = cid and clock_out is null
              and (now() >= private.cutoff_of(clock_in) or now() >= clock_in + interval '12 hours') for update loop
    stop := least(case when private.cutoff_of(e.clock_in) > e.clock_in then private.cutoff_of(e.clock_in) else e.clock_in + interval '12 hours' end,
                  e.clock_in + interval '12 hours');
    b := to_jsonb(e);
    update public.time_entries set clock_out = stop, out_flag = 'auto', out_status = 'auto_closed', break_min = 0,
           lunch_end = case when lunch_start is not null and lunch_end is null then greatest(lunch_start, least(stop, now())) else lunch_end end,
           checked_at = null
     where id = e.id returning * into e;
    perform private.time_log(e, 'auto_close', b, 'Still clocked in at the cutoff');
    n := n + 1;
  end loop;
  return n;
end $$;
create or replace function private.time_sweep_all()
returns void language plpgsql volatile security definer set search_path = '' as $$
declare c uuid;
begin for c in select distinct company_id from public.time_entries where clock_out is null loop perform private.time_sweep(c); end loop; end $$;
-- anyone on the team may trigger the sweep (the page does on open); it only closes overdue shifts
create or replace function public.time_sweep(p_company uuid)
returns int language plpgsql volatile security definer set search_path = '' as $$
begin
  if not private.is_staff(p_company) then raise exception 'Not allowed' using errcode = '42501'; end if;
  return private.time_sweep(p_company);
end $$;

-- open entry of the caller, locked
create or replace function private.my_open(cid uuid)
returns public.time_entries language plpgsql volatile security definer set search_path = '' as $$
declare e public.time_entries;
begin
  select * into e from public.time_entries where company_id = cid and user_id = (select auth.uid()) and clock_out is null for update;
  if not found then raise exception 'You’re not clocked in' using errcode = '22023'; end if;
  return e;
end $$;

-- Put the day's lunch on the longest unapproved entry of that person's day that the minutes fit in.
create or replace function private.apply_lunch(cid uuid, uid uuid, day_of timestamptz, ans text, why text)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare t public.time_entries; b jsonb; m int := private.answer_min(ans);
begin
  select * into t from public.time_entries
   where company_id = cid and user_id = uid and clock_out is not null and approved_at is null
     and (clock_in at time zone 'America/Denver')::date = (day_of at time zone 'America/Denver')::date
     and lunch_start is null and coalesce(out_status, '') <> 'auto_closed'
   order by clock_out - clock_in desc limit 1 for update;
  if not found then return; end if;
  if m * interval '1 minute' >= t.clock_out - t.clock_in then m := 0; end if;
  b := to_jsonb(t);
  update public.time_entries set lunch_answer = ans, no_lunch_reason = case when ans = 'none' then why end, break_min = m
   where id = t.id returning * into t;
  perform private.time_log(t, 'lunch', b, null);
end $$;

-- minutes worked today (Denver) by a person, counting open shifts up to now
create or replace function private.day_min(cid uuid, uid uuid, day_of timestamptz)
returns int language sql stable security definer set search_path = '' as $$
  select coalesce(sum(extract(epoch from coalesce(clock_out, now()) - clock_in) / 60), 0)::int from public.time_entries
   where company_id = cid and user_id = uid and coalesce(out_status, '') <> 'auto_closed'
     and (clock_in at time zone 'America/Denver')::date = (day_of at time zone 'America/Denver')::date
$$;
create or replace function private.day_has_lunch(cid uuid, uid uuid, day_of timestamptz)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.time_entries where company_id = cid and user_id = uid
                   and (lunch_start is not null or lunch_answer is not null)
                   and (clock_in at time zone 'America/Denver')::date = (day_of at time zone 'America/Denver')::date)
$$;

-- ---------- language ----------
create or replace function public.set_my_lang(p_lang text)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  if p_lang not in ('en', 'es') then raise exception 'Unknown language' using errcode = '22023'; end if;
  update public.profiles set lang = p_lang where id = (select auth.uid());
end $$;

-- ---------- clocking in (self) now closes overdue shifts first ----------
create or replace function public.time_clock_in(p_company uuid, p_project text, p_lat double precision, p_lng double precision, p_acc real)
returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare e public.time_entries; pname text; c record;
begin
  if not private.is_staff(p_company) then raise exception 'Not allowed' using errcode = '42501'; end if;
  if not exists (select 1 from public.time_consents where company_id = p_company and user_id = (select auth.uid())) then
    raise exception 'Please read and accept the location notice first' using errcode = '42501';
  end if;
  pname := private.hub_project_name(p_company, p_project);
  if pname is null then raise exception 'Unknown project' using errcode = '22023'; end if;
  perform private.time_sweep(p_company);
  if exists (select 1 from public.time_entries where company_id = p_company and user_id = (select auth.uid()) and clock_out is null) then
    raise exception 'You’re already clocked in. Clock out (or switch jobs) first.' using errcode = '23505';
  end if;
  perform private.time_forget_old_locations();
  select * into c from private.site_check(p_company, p_project, p_lat, p_lng, p_acc);
  insert into public.time_entries (company_id, user_id, project_ref, project_name, clock_in, in_lat, in_lng, in_acc_m, in_dist_m, in_flag)
  values (p_company, (select auth.uid()), p_project, pname, now(), p_lat, p_lng, p_acc, c.dist, c.flag)
  returning * into e;
  perform private.time_log(e, 'clock_in', null, null);
  return e.id;
end $$;

-- ---------- lunch (tap to start / tap to end) ----------
create or replace function public.time_lunch(p_company uuid, p_on boolean)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare e public.time_entries; b jsonb;
begin
  if not private.is_staff(p_company) then raise exception 'Not allowed' using errcode = '42501'; end if;
  e := private.my_open(p_company);
  b := to_jsonb(e);
  if p_on then
    if e.lunch_start is not null then raise exception 'Lunch is already recorded on this shift' using errcode = '22023'; end if;
    update public.time_entries set lunch_start = now() where id = e.id returning * into e;
  else
    if e.lunch_start is null or e.lunch_end is not null then raise exception 'You’re not on lunch' using errcode = '22023'; end if;
    update public.time_entries set lunch_end = now(), lunch_answer = 'tapped',
           break_min = private.lunch_deduct(lunch_start, now()) where id = e.id returning * into e;
  end if;
  perform private.time_log(e, 'lunch', b, null);
end $$;

-- close one open entry (shared by clock-out and switch)
create or replace function private.close_entry(e public.time_entries, p_lat double precision, p_lng double precision, p_acc real,
  p_work text[], p_notes text, act text)
returns public.time_entries language plpgsql volatile security definer set search_path = '' as $$
declare b jsonb := to_jsonb(e); c record; le timestamptz;
begin
  perform private.check_work(p_work, p_notes);
  le := case when e.lunch_start is not null and e.lunch_end is null then now() else e.lunch_end end;
  select * into c from private.site_check(e.company_id, e.project_ref, p_lat, p_lng, p_acc);
  update public.time_entries set clock_out = now(), work = coalesce(p_work, '{}'), notes = btrim(coalesce(p_notes, '')),
         lunch_end = le,
         lunch_answer = case when e.lunch_start is not null then 'tapped' else lunch_answer end,
         break_min = case when e.lunch_start is not null then private.lunch_deduct(e.lunch_start, le) else break_min end,
         out_lat = p_lat, out_lng = p_lng, out_acc_m = p_acc, out_dist_m = c.dist, out_flag = c.flag
   where id = e.id returning * into e;
  perform private.time_log(e, act, b, null);
  return e;
end $$;

-- ---------- switch jobs (close this one with what was done, open the next) ----------
create or replace function public.time_switch(p_company uuid, p_project text, p_lat double precision, p_lng double precision, p_acc real,
  p_work text[], p_notes text)
returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare e public.time_entries; n public.time_entries; pname text; c record;
begin
  if not private.is_staff(p_company) then raise exception 'Not allowed' using errcode = '42501'; end if;
  pname := private.hub_project_name(p_company, p_project);
  if pname is null then raise exception 'Unknown project' using errcode = '22023'; end if;
  e := private.my_open(p_company);
  if e.project_ref = p_project then raise exception 'You’re already on that job' using errcode = '22023'; end if;
  if now() - e.clock_in < interval '1 minute' then raise exception 'You just clocked in here. Try again in a minute.' using errcode = '22023'; end if;
  e := private.close_entry(e, p_lat, p_lng, p_acc, p_work, p_notes, 'switch');
  select * into c from private.site_check(p_company, p_project, p_lat, p_lng, p_acc);
  insert into public.time_entries (company_id, user_id, project_ref, project_name, clock_in, in_lat, in_lng, in_acc_m, in_dist_m, in_flag)
  values (p_company, e.user_id, p_project, pname, e.clock_out, p_lat, p_lng, p_acc, c.dist, c.flag) returning * into n;
  perform private.time_log(n, 'clock_in', null, null);
  return n.id;
end $$;

-- ---------- clock out (v2: work buttons, optional note, lunch question) ----------
create or replace function public.time_out(p_company uuid, p_lat double precision, p_lng double precision, p_acc real,
  p_work text[], p_notes text, p_lunch text, p_no_lunch_reason text)
returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare e public.time_entries;
begin
  if not private.is_staff(p_company) then raise exception 'Not allowed' using errcode = '42501'; end if;
  if p_lunch is not null and p_lunch not in ('30', '45', '60', 'none') then raise exception 'Unknown lunch answer' using errcode = '22023'; end if;
  if p_no_lunch_reason is not null and p_no_lunch_reason not in ('busy', 'ate_working', 'other') then raise exception 'Unknown reason' using errcode = '22023'; end if;
  e := private.my_open(p_company);
  if e.lunch_start is null and p_lunch is null and not private.day_has_lunch(p_company, e.user_id, e.clock_in)
     and private.day_min(p_company, e.user_id, e.clock_in) > 300 then
    raise exception 'Answer the lunch question' using errcode = '22023';
  end if;
  e := private.close_entry(e, p_lat, p_lng, p_acc, p_work, p_notes, 'clock_out');
  if e.lunch_start is null and p_lunch is not null and not private.day_has_lunch(p_company, e.user_id, e.clock_in) then
    perform private.apply_lunch(p_company, e.user_id, e.clock_in, p_lunch, p_no_lunch_reason);
  end if;
  return e.id;
end $$;

-- ---------- after the fact (worker, own entries) ----------
-- what was done at a job, for an own entry from the last 2 days that isn't approved
create or replace function public.time_set_work(p_entry uuid, p_work text[], p_notes text)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare e public.time_entries; b jsonb;
begin
  select * into e from public.time_entries where id = p_entry and user_id = (select auth.uid()) for update;
  if not found or not private.is_staff(e.company_id) then raise exception 'Not allowed' using errcode = '42501'; end if;
  if e.approved_at is not null or e.clock_in < now() - interval '2 days' then raise exception 'This entry can’t be changed anymore' using errcode = '42501'; end if;
  perform private.check_work(p_work, p_notes);
  b := to_jsonb(e);
  update public.time_entries set work = coalesce(p_work, '{}'), notes = btrim(coalesce(p_notes, notes)) where id = e.id returning * into e;
  perform private.time_log(e, 'work', b, null);
end $$;

-- "You didn't clock out yesterday. What time did you leave?" (own auto-closed entry; office reviews)
create or replace function public.time_report_out(p_entry uuid, p_out timestamptz, p_lunch text, p_no_lunch_reason text)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare e public.time_entries; b jsonb;
begin
  select * into e from public.time_entries where id = p_entry and user_id = (select auth.uid()) for update;
  if not found or not private.is_staff(e.company_id) then raise exception 'Not allowed' using errcode = '42501'; end if;
  if e.out_status is distinct from 'auto_closed' or e.approved_at is not null then raise exception 'This entry doesn’t need a time' using errcode = '22023'; end if;
  if p_out is null or p_out <= e.clock_in or p_out > e.clock_out then raise exception 'Pick a time between when you started and the cutoff' using errcode = '22023'; end if;
  if p_lunch is not null and p_lunch not in ('30', '45', '60', 'none') then raise exception 'Unknown lunch answer' using errcode = '22023'; end if;
  b := to_jsonb(e);
  update public.time_entries set clock_out = p_out, out_status = 'reported', checked_at = null,
         lunch_end = case when lunch_end > p_out then p_out else lunch_end end
   where id = e.id returning * into e;
  update public.time_entries set break_min = case when lunch_start is not null then private.lunch_deduct(lunch_start, lunch_end) else 0 end
   where id = e.id returning * into e;
  perform private.time_log(e, 'report', b, 'Worker said when they left');
  if e.lunch_start is null and p_lunch is not null and not private.day_has_lunch(e.company_id, e.user_id, e.clock_in) then
    perform private.apply_lunch(e.company_id, e.user_id, e.clock_in, p_lunch, p_no_lunch_reason);
  end if;
end $$;

-- "Went to another job and didn't switch?": split the open shift around the job they forgot.
create or replace function public.time_add_stop(p_company uuid, p_project text, p_from timestamptz, p_to timestamptz, p_work text[])
returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare e public.time_entries; f public.time_entries; g public.time_entries; b jsonb; pname text; lunch_later boolean;
begin
  if not private.is_staff(p_company) then raise exception 'Not allowed' using errcode = '42501'; end if;
  pname := private.hub_project_name(p_company, p_project);
  if pname is null then raise exception 'Unknown project' using errcode = '22023'; end if;
  perform private.check_work(p_work, null);
  e := private.my_open(p_company);
  if p_from is null or p_to is null or p_from <= e.clock_in or p_to <= p_from or p_to > now() then
    raise exception 'Pick times between when you clocked in here and now' using errcode = '22023';
  end if;
  if e.lunch_start is not null and e.lunch_end is null then raise exception 'End your lunch first' using errcode = '22023'; end if;
  if e.lunch_start is not null and e.lunch_start < p_to and e.lunch_end > p_from then raise exception 'Those times overlap your lunch' using errcode = '22023'; end if;
  lunch_later := e.lunch_start is not null and e.lunch_start >= p_to;
  b := to_jsonb(e);
  update public.time_entries set clock_out = p_from, out_flag = 'manual',
         lunch_start = case when lunch_later then null else lunch_start end, lunch_end = case when lunch_later then null else lunch_end end,
         lunch_answer = case when lunch_later then null else lunch_answer end, break_min = case when lunch_later then 0 else break_min end
   where id = e.id returning * into e;
  perform private.time_log(e, 'split', b, 'Worker added a job they forgot to switch to');
  insert into public.time_entries (company_id, user_id, project_ref, project_name, clock_in, clock_out, work, in_flag, out_flag, source, out_status)
  values (p_company, e.user_id, p_project, pname, p_from, p_to, coalesce(p_work, '{}'), 'manual', 'manual', 'worker', 'reported') returning * into f;
  perform private.time_log(f, 'add', null, 'Worker added a job they forgot to switch to');
  insert into public.time_entries (company_id, user_id, project_ref, project_name, clock_in, in_flag, source,
                                   lunch_start, lunch_end, lunch_answer, break_min)
  values (p_company, e.user_id, e.project_ref, e.project_name, p_to, 'manual', 'worker',
          case when lunch_later then (b ->> 'lunch_start')::timestamptz end, case when lunch_later then (b ->> 'lunch_end')::timestamptz end,
          case when lunch_later then b ->> 'lunch_answer' end, case when lunch_later then (b ->> 'break_min')::int else 0 end) returning * into g;
  perform private.time_log(g, 'add', null, 'Back at this job after the added one');
  return f.id;
end $$;

create or replace function public.time_dispute(p_entry uuid, p_text text)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare e public.time_entries; b jsonb;
begin
  select * into e from public.time_entries where id = p_entry and user_id = (select auth.uid()) for update;
  if not found or not private.is_staff(e.company_id) then raise exception 'Not allowed' using errcode = '42501'; end if;
  if e.approved_at is not null then raise exception 'This week is approved. Ask the office.' using errcode = '42501'; end if;
  if char_length(btrim(coalesce(p_text, ''))) not between 3 and 500 then raise exception 'Say what’s wrong (a few words)' using errcode = '22023'; end if;
  b := to_jsonb(e);
  update public.time_entries set dispute = btrim(p_text), checked_at = null where id = e.id returning * into e;
  perform private.time_log(e, 'dispute', b, btrim(p_text));
end $$;

-- ---------- foreman ----------
create or replace function public.time_set_foreman(p_company uuid, p_user uuid, p_on boolean)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  if not private.is_manager(p_company) then raise exception 'Not allowed' using errcode = '42501'; end if;
  update public.company_members set foreman = coalesce(p_on, false) where company_id = p_company and user_id = p_user;
  if not found then raise exception 'Not on this team' using errcode = '22023'; end if;
end $$;

-- today's crew board: field workers (and foremen) with what they're clocked into right now. No history, pay or locations.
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
   where m.company_id = p_company and (m.role = 'field' or m.foreman)
   order by 2;
end $$;

-- who a foreman may clock: field workers and foremen of the company (not office/owner)
create or replace function private.crewable(cid uuid, uid uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.company_members where company_id = cid and user_id = uid and (role = 'field' or foreman))
$$;

create or replace function public.time_crew_in(p_company uuid, p_project text, p_users uuid[], p_lat double precision, p_lng double precision, p_acc real)
returns int language plpgsql volatile security definer set search_path = '' as $$
declare u uuid; e public.time_entries; pname text; c record; n int := 0;
begin
  if not (private.is_foreman(p_company) or private.is_manager(p_company)) then raise exception 'Not allowed' using errcode = '42501'; end if;
  if cardinality(p_users) not between 1 and 60 then raise exception 'Pick the crew' using errcode = '22023'; end if;
  pname := private.hub_project_name(p_company, p_project);
  if pname is null then raise exception 'Unknown project' using errcode = '22023'; end if;
  perform private.time_sweep(p_company);
  select * into c from private.site_check(p_company, p_project, p_lat, p_lng, p_acc);
  foreach u in array p_users loop
    if not private.crewable(p_company, u) then raise exception 'Not on your crew' using errcode = '42501'; end if;
    continue when exists (select 1 from public.time_entries where company_id = p_company and user_id = u and clock_out is null);
    insert into public.time_entries (company_id, user_id, project_ref, project_name, clock_in, in_lat, in_lng, in_acc_m, in_dist_m, in_flag, source, clocked_by)
    values (p_company, u, p_project, pname, now(), p_lat, p_lng, p_acc, c.dist, c.flag, 'foreman', (select auth.uid())) returning * into e;
    perform private.time_log(e, 'foreman_in', null, null);
    n := n + 1;
  end loop;
  return n;
end $$;

create or replace function public.time_crew_out(p_company uuid, p_users uuid[], p_lat double precision, p_lng double precision, p_acc real, p_lunch text)
returns int language plpgsql volatile security definer set search_path = '' as $$
declare u uuid; e public.time_entries; n int := 0;
begin
  if not (private.is_foreman(p_company) or private.is_manager(p_company)) then raise exception 'Not allowed' using errcode = '42501'; end if;
  if cardinality(p_users) not between 1 and 60 then raise exception 'Pick the crew' using errcode = '22023'; end if;
  if p_lunch is not null and p_lunch not in ('30', '45', '60', 'none') then raise exception 'Unknown lunch answer' using errcode = '22023'; end if;
  foreach u in array p_users loop
    if not private.crewable(p_company, u) then raise exception 'Not on your crew' using errcode = '42501'; end if;
    select * into e from public.time_entries where company_id = p_company and user_id = u and clock_out is null for update;
    continue when not found;
    if e.lunch_start is null and p_lunch is null and not private.day_has_lunch(p_company, u, e.clock_in) and private.day_min(p_company, u, e.clock_in) > 300 then
      raise exception 'Answer the lunch question for the crew' using errcode = '22023';
    end if;
    e := private.close_entry(e, p_lat, p_lng, p_acc, e.work, e.notes, 'foreman_out');
    if e.lunch_start is null and p_lunch is not null and not private.day_has_lunch(p_company, u, e.clock_in) then
      perform private.apply_lunch(p_company, u, e.clock_in, p_lunch, null);
    end if;
    n := n + 1;
  end loop;
  return n;
end $$;

-- ---------- office ----------
create or replace function public.time_accept(p_entry uuid)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare e public.time_entries; b jsonb;
begin
  select * into e from public.time_entries where id = p_entry for update;
  if not found or not private.is_manager(e.company_id) then raise exception 'Not allowed' using errcode = '42501'; end if;
  if e.out_status = 'auto_closed' then raise exception 'Enter the real end time first (Edit)' using errcode = '22023'; end if;
  b := to_jsonb(e);
  update public.time_entries set checked_at = now(), checked_by = (select auth.uid()) where id = e.id returning * into e;
  perform private.time_log(e, 'accept', b, null);
end $$;

-- corrections now also resolve an auto-closed shift (office entered the real time)
create or replace function public.time_correct(p_entry uuid, p_project text, p_in timestamptz, p_out timestamptz,
  p_break_min int, p_notes text, p_reason text)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare e public.time_entries; b jsonb; pname text;
begin
  select * into e from public.time_entries where id = p_entry for update;
  if not found or not private.is_manager(e.company_id) then raise exception 'Not allowed' using errcode = '42501'; end if;
  if e.approved_at is not null then raise exception 'This week is approved. Un-approve it first.' using errcode = '42501'; end if;
  if char_length(btrim(coalesce(p_reason, ''))) < 5 then raise exception 'Give a reason for the change' using errcode = '22023'; end if;
  if p_out is not null and p_out <= p_in then raise exception 'Clock-out must be after clock-in' using errcode = '22023'; end if;
  if p_in > now() + interval '5 minutes' or p_out > now() + interval '5 minutes' then raise exception 'Times can’t be in the future' using errcode = '22023'; end if;
  if coalesce(p_break_min, 0) < 0 or (p_out is not null and coalesce(p_break_min, 0) * interval '1 minute' >= p_out - p_in) then
    raise exception 'Break is longer than the time worked' using errcode = '22023';
  end if;
  pname := private.hub_project_name(e.company_id, p_project);
  if pname is null then raise exception 'Unknown project' using errcode = '22023'; end if;
  b := to_jsonb(e);
  update public.time_entries set project_ref = p_project, project_name = pname, clock_in = p_in, clock_out = p_out,
         break_min = coalesce(p_break_min, 0), notes = coalesce(p_notes, notes),
         in_flag = case when p_in is distinct from e.clock_in then 'manual' else in_flag end,
         out_flag = case when p_out is distinct from e.clock_out then 'manual' else out_flag end,
         out_status = case when p_out is not null then null else out_status end,
         checked_at = now(), checked_by = (select auth.uid())
   where id = e.id returning * into e;
  perform private.time_log(e, 'correct', b, btrim(p_reason));
end $$;

-- approval refuses weeks that still have an auto-closed shift with no real end time
create or replace function public.time_approve(p_company uuid, p_user uuid, p_from timestamptz, p_to timestamptz, p_on boolean, p_reason text default null)
returns int language plpgsql volatile security definer set search_path = '' as $$
declare e public.time_entries; n int := 0; b jsonb;
begin
  if not private.is_manager(p_company) then raise exception 'Not allowed' using errcode = '42501'; end if;
  if not p_on and char_length(btrim(coalesce(p_reason, ''))) < 5 then raise exception 'Give a reason to un-approve' using errcode = '22023'; end if;
  if p_on and exists (select 1 from public.time_entries where company_id = p_company and user_id = p_user and clock_in >= p_from and clock_in < p_to
                        and out_status = 'auto_closed') then
    raise exception 'A shift this week was closed automatically. Enter the real end time first.' using errcode = '22023';
  end if;
  for e in select * from public.time_entries where company_id = p_company and user_id = p_user and clock_in >= p_from and clock_in < p_to
             and clock_out is not null and (approved_at is null) = p_on for update loop
    b := to_jsonb(e);
    update public.time_entries set approved_at = case when p_on then now() end, approved_by = case when p_on then (select auth.uid()) end
     where id = e.id returning * into e;
    perform private.time_log(e, case when p_on then 'approve' else 'unapprove' end, b, nullif(btrim(coalesce(p_reason, '')), ''));
    n := n + 1;
  end loop;
  return n;
end $$;

-- ---------- grants ----------
revoke all on function private.is_foreman(uuid), private.lunch_deduct(timestamptz, timestamptz), private.answer_min(text),
  private.check_work(text[], text), private.cutoff_of(timestamptz), private.time_sweep(uuid), private.time_sweep_all(),
  private.my_open(uuid), private.apply_lunch(uuid, uuid, timestamptz, text, text), private.day_min(uuid, uuid, timestamptz),
  private.day_has_lunch(uuid, uuid, timestamptz), private.crewable(uuid, uuid),
  private.close_entry(public.time_entries, double precision, double precision, real, text[], text, text) from public, anon, authenticated;
revoke all on function public.time_sweep(uuid), public.set_my_lang(text), public.time_lunch(uuid, boolean),
  public.time_switch(uuid, text, double precision, double precision, real, text[], text),
  public.time_out(uuid, double precision, double precision, real, text[], text, text, text),
  public.time_set_work(uuid, text[], text), public.time_report_out(uuid, timestamptz, text, text),
  public.time_add_stop(uuid, text, timestamptz, timestamptz, text[]), public.time_dispute(uuid, text),
  public.time_set_foreman(uuid, uuid, boolean), public.time_crew(uuid),
  public.time_crew_in(uuid, text, uuid[], double precision, double precision, real),
  public.time_crew_out(uuid, uuid[], double precision, double precision, real, text), public.time_accept(uuid) from public, anon;
grant execute on function public.time_sweep(uuid), public.set_my_lang(text), public.time_lunch(uuid, boolean),
  public.time_switch(uuid, text, double precision, double precision, real, text[], text),
  public.time_out(uuid, double precision, double precision, real, text[], text, text, text),
  public.time_set_work(uuid, text[], text), public.time_report_out(uuid, timestamptz, text, text),
  public.time_add_stop(uuid, text, timestamptz, timestamptz, text[]), public.time_dispute(uuid, text),
  public.time_set_foreman(uuid, uuid, boolean), public.time_crew(uuid),
  public.time_crew_in(uuid, text, uuid[], double precision, double precision, real),
  public.time_crew_out(uuid, uuid[], double precision, double precision, real, text), public.time_accept(uuid) to authenticated;

-- ---------- every 15 minutes: close overdue shifts (needs pg_cron; skipped where it isn't available) ----------
do $$
begin
  begin
    create extension if not exists pg_cron;
  exception when others then raise notice 'pg_cron not available (%); shifts close when someone opens Time instead', sqlerrm; return;
  end;
  perform cron.schedule('time-auto-close', '*/15 * * * *', 'select private.time_sweep_all()');
exception when others then raise notice 'Could not schedule auto-close: %', sqlerrm;
end $$;
