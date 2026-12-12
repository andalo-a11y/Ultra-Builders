-- 0054: two owner-approved features (owner "yes" 2026-12-12).
--
-- A. Clock in / out with no signal, keeping the time the person tapped (docs/plans/offline-and-local-copy.md,
--    decision 1 of "Needs the owner"; DATA-MAP §8ap).
--    The Hub keeps a clock tap made with no signal in its outbox on the phone (same scope, 14-day expiry and sign-out
--    wipe as speed step 2, §8ao) and sends it when signal returns through ONE new function, time_clock_offline, which
--    records it with the tapped time instead of the server's clock. Limits (the database is the judge, not the phone):
--      * only the person themself (no crew taps: there is no user argument), staff of that company only;
--      * the tapped time is at most 12 hours before now and not in the future (2 minutes' clock-skew allowed; a time
--        up to 2 minutes ahead is recorded as now);
--      * not before the person's last clock-out; a clock-out not before its own clock-in or lunch start;
--      * unapproved entries only;
--      * the same rules as the live clock otherwise: location notice accepted, a real Hub project or "Other location"
--        with a typed place (private.time_where), one open shift, the lunch question on a day over 5 hours.
--    The entry is marked so the office sees it: in_flag / out_flag = 'offline' (the check constraints are widened)
--    and in_sent_at / out_sent_at = when the server received the tap. The change history gets the note
--    "Recorded offline: tapped 7:02 AM, sent 9:15 AM" (Denver time). 'offline' also means "location not checked":
--    a reading the phone had anyway is stored (and its distance to the job pin), but there is no on-site verdict.
--    A repeat of a tap the server already recorded (the answer was lost on a weak connection) returns the same entry
--    instead of an error, so a retry never doubles a shift.
--    A clock-out that arrives after the 6 pm / 12-hour sweep auto-closed the shift closes that shift at the tapped
--    time (it was a real tap, not a missed clock-out).
--
-- B. Real-phone Hub speed timer (docs/runbooks/hub-speed.md "Step 3"; DATA-MAP §8aq).
--    The Hub page reports its own load timing once per page load: time to first content, time until the first list is
--    on screen, full load, data transferred, connection type, phone or desktop, Today or a project, whether the lists
--    came from the device copy first, and a random id made on the device (to count devices; wiped on sign-out). No
--    user id, name, URL, project, record id or location is stored with it.
--      * public.hub_speed: company-scoped; RLS: read only by the company's owner/admin; no direct writes (insert only
--        through hub_speed_add, which checks the caller is staff of that company);
--      * at most 200 reports per person per day (counter in private.hub_speed_quota: person + day + count only, kept
--        2 days, never joined to the timings);
--      * rows older than 60 days are deleted on every insert for that company;
--      * hub_speed_summary: median and 90th percentile per day (phone / desktop) or per connection type, owner/admin.

-- =====================================================================================================================
-- A. Offline clock taps
-- =====================================================================================================================
alter table public.time_entries drop constraint time_entries_in_flag_check;
alter table public.time_entries add constraint time_entries_in_flag_check
  check (in_flag in ('ok', 'off_site', 'no_location', 'no_pin', 'manual', 'offline'));
alter table public.time_entries drop constraint time_entries_out_flag_check;
alter table public.time_entries add constraint time_entries_out_flag_check
  check (out_flag in ('ok', 'off_site', 'no_location', 'no_pin', 'manual', 'auto', 'offline'));
alter table public.time_entries add column in_sent_at timestamptz, add column out_sent_at timestamptz;
-- an offline mark always says when it was sent; a sent time never comes without having been offline once
-- (an office correction later turns the flag into 'manual' and keeps the sent time as history)
alter table public.time_entries add constraint time_offline_sent check (
  (in_flag <> 'offline' or in_sent_at is not null) and (out_flag is distinct from 'offline' or out_sent_at is not null));
-- (no column grants: 0006 gave authenticated SELECT only; writes go through the functions.)

-- "7:02 AM" in the company's time zone, for the change-history note
create or replace function private.denver_hm(t timestamptz)
returns text language sql stable set search_path = '' as $$
  select to_char(t at time zone 'America/Denver', 'FMHH12:MI AM')
$$;

create or replace function public.time_clock_offline(p_company uuid, p_action text, p_at timestamptz,
  p_project text default null, p_place text default null,
  p_lat double precision default null, p_lng double precision default null, p_acc real default null,
  p_work text[] default null, p_notes text default null, p_lunch text default null, p_no_lunch_reason text default null)
returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  t timestamptz; e public.time_entries; n public.time_entries; b jsonb; w record; c record;
  note text; le timestamptz; dm int; rid uuid;
begin
  if me is null or not private.is_staff(p_company) then raise exception 'Not allowed' using errcode = '42501'; end if;
  if p_action is null or p_action not in ('in', 'out', 'switch') then raise exception 'Unknown clock action' using errcode = '22023'; end if;
  if p_at is null then raise exception 'The tap has no time' using errcode = '22023'; end if;
  if p_at > now() + interval '2 minutes' then
    raise exception 'That time is in the future. Check the time on your phone.' using errcode = '22023';
  end if;
  if p_at < now() - interval '12 hours' then
    raise exception 'That tap is more than 12 hours old, so it can’t be recorded. Ask the office to add the time.' using errcode = '22023';
  end if;
  if p_lunch is not null and p_lunch not in ('30', '45', '60', 'none') then raise exception 'Unknown lunch answer' using errcode = '22023'; end if;
  if p_no_lunch_reason is not null and p_no_lunch_reason not in ('busy', 'ate_working', 'other') then raise exception 'Unknown reason' using errcode = '22023'; end if;
  t := date_trunc('second', least(p_at, now()));
  note := 'Recorded offline: tapped ' || private.denver_hm(t) || ', sent ' || private.denver_hm(now());

  if p_action in ('in', 'switch') then
    if not exists (select 1 from public.time_consents where company_id = p_company and user_id = me) then
      raise exception 'Please read and accept the location notice first' using errcode = '42501';
    end if;
    select * into w from private.time_where(p_company, p_project, p_place, null);
  end if;

  -- the same tap again (the first answer was lost): the entry it already made
  if p_action in ('in', 'switch') then
    select id into rid from public.time_entries
     where company_id = p_company and user_id = me and clock_in = t and in_flag = 'offline'
       and project_ref = p_project and other_place is not distinct from w.oplace limit 1;
  else
    select id into rid from public.time_entries
     where company_id = p_company and user_id = me and clock_out = t and out_flag = 'offline' limit 1;
  end if;
  if rid is not null then return rid; end if;

  perform private.time_sweep(p_company);

  -- never before the person's last clock-out (a shift the sweep closed is left out for a clock-out: see below)
  if exists (select 1 from public.time_entries where company_id = p_company and user_id = me and clock_out > t
               and not (p_action = 'out' and out_status = 'auto_closed' and approved_at is null and clock_in < t)) then
    raise exception 'That time is before your last clock-out, so it can’t be recorded. Ask the office.' using errcode = '22023';
  end if;

  if p_action = 'in' then
    if exists (select 1 from public.time_entries where company_id = p_company and user_id = me and clock_out is null) then
      raise exception 'You’re already clocked in. Clock out (or switch jobs) first.' using errcode = '23505';
    end if;
    perform private.time_forget_old_locations();
    select * into c from private.site_check(p_company, p_project, p_lat, p_lng, p_acc);
    insert into public.time_entries (company_id, user_id, project_ref, project_name, other_place, clock_in,
                                     in_lat, in_lng, in_acc_m, in_dist_m, in_flag, in_sent_at)
    values (p_company, me, p_project, w.pname, w.oplace, t, p_lat, p_lng, p_acc, c.dist, 'offline', now())
    returning * into e;
    perform private.time_log(e, 'clock_in', null, note);
    return e.id;
  end if;

  -- out / switch: the open shift; a clock-out may also close a shift the sweep auto-closed after the tap
  select * into e from public.time_entries where company_id = p_company and user_id = me and clock_out is null for update;
  if not found and p_action = 'out' then
    select * into e from public.time_entries
     where company_id = p_company and user_id = me and out_status = 'auto_closed' and approved_at is null
       and clock_in < t and clock_out >= t
     order by clock_in desc limit 1 for update;
  end if;
  if e.id is null then raise exception 'You’re not clocked in' using errcode = '22023'; end if;
  if e.approved_at is not null then raise exception 'This week is approved. Ask the office.' using errcode = '42501'; end if;
  if t <= e.clock_in then raise exception 'That time is before you clocked in, so it can’t be recorded.' using errcode = '22023'; end if;
  if e.lunch_start is not null and t < e.lunch_start then raise exception 'That time is before your lunch started.' using errcode = '22023'; end if;
  perform private.check_work(p_work, p_notes);

  if p_action = 'switch' then
    if e.out_status = 'auto_closed' then raise exception 'You’re not clocked in' using errcode = '22023'; end if;
    if e.project_ref = p_project and e.other_place is not distinct from w.oplace then raise exception 'You’re already on that job' using errcode = '22023'; end if;
    if t - e.clock_in < interval '1 minute' then raise exception 'You just clocked in here. Try again in a minute.' using errcode = '22023'; end if;
  else
    -- the lunch question: minutes of this day's other shifts plus this one up to the tap
    select coalesce(sum(extract(epoch from x.clock_out - x.clock_in) / 60), 0)::int into dm from public.time_entries x
     where x.company_id = p_company and x.user_id = me and x.id <> e.id and x.clock_out is not null
       and coalesce(x.out_status, '') <> 'auto_closed'
       and (x.clock_in at time zone 'America/Denver')::date = (e.clock_in at time zone 'America/Denver')::date;
    dm := dm + (extract(epoch from t - e.clock_in) / 60)::int;
    if e.lunch_start is null and p_lunch is null and not private.day_has_lunch(p_company, me, e.clock_in) and dm > 300 then
      raise exception 'Answer the lunch question' using errcode = '22023';
    end if;
  end if;

  b := to_jsonb(e);
  le := case when e.lunch_start is not null and (e.lunch_end is null or e.lunch_end > t) then t else e.lunch_end end;
  select * into c from private.site_check(p_company, e.project_ref, p_lat, p_lng, p_acc);
  update public.time_entries set clock_out = t, work = coalesce(p_work, '{}'), notes = btrim(coalesce(p_notes, '')),
         lunch_end = le,
         lunch_answer = case when e.lunch_start is not null then 'tapped' else lunch_answer end,
         break_min = case when e.lunch_start is not null then private.lunch_deduct(e.lunch_start, le) else 0 end,
         out_lat = p_lat, out_lng = p_lng, out_acc_m = p_acc, out_dist_m = c.dist, out_flag = 'offline', out_sent_at = now(),
         out_status = null, checked_at = null
   where id = e.id returning * into e;
  perform private.time_log(e, case when p_action = 'switch' then 'switch' else 'clock_out' end, b, note);

  if p_action = 'switch' then
    select * into c from private.site_check(p_company, p_project, p_lat, p_lng, p_acc);
    insert into public.time_entries (company_id, user_id, project_ref, project_name, other_place, clock_in,
                                     in_lat, in_lng, in_acc_m, in_dist_m, in_flag, in_sent_at)
    values (p_company, me, p_project, w.pname, w.oplace, t, p_lat, p_lng, p_acc, c.dist, 'offline', now())
    returning * into n;
    perform private.time_log(n, 'clock_in', null, note);
    return n.id;
  end if;

  if e.lunch_start is null and p_lunch is not null and not private.day_has_lunch(p_company, me, e.clock_in) then
    perform private.apply_lunch(p_company, me, e.clock_in, p_lunch, p_no_lunch_reason);
  end if;
  return e.id;
end $$;

revoke all on function private.denver_hm(timestamptz) from public, anon, authenticated;
revoke all on function public.time_clock_offline(uuid, text, timestamptz, text, text, double precision, double precision, real, text[], text, text, text) from public, anon;
grant execute on function public.time_clock_offline(uuid, text, timestamptz, text, text, double precision, double precision, real, text[], text, text, text) to authenticated;

-- =====================================================================================================================
-- B. Real-phone Hub speed timer
-- =====================================================================================================================
create table public.hub_speed (
  id         bigint generated always as identity primary key,
  company_id uuid not null references public.companies (id) on delete cascade,
  at         timestamptz not null default now(),
  device     text not null check (device ~ '^[A-Za-z0-9_-]{16,40}$'),                -- random, made on the device
  view       text not null check (view in ('today', 'project')),
  form       text not null check (form in ('phone', 'desktop')),
  net        text not null check (net in ('slow-2g', '2g', '3g', '4g', 'unknown')),
  first_ms   int check (first_ms between 0 and 120000),                                 -- first content on screen
  usable_ms  int check (usable_ms between 0 and 120000),                                -- first list on screen
  load_ms    int check (load_ms between 0 and 120000),                                  -- page fully loaded
  kb         int check (kb between 0 and 200000),                                       -- data transferred
  copy       boolean not null default false                                             -- lists shown from the device copy first
);
create index hub_speed_company_at on public.hub_speed (company_id, at);
alter table public.hub_speed enable row level security;
revoke all on public.hub_speed from anon, authenticated;
grant select on public.hub_speed to authenticated;
create policy "owner and admin read" on public.hub_speed for select to authenticated using (private.is_admin(company_id));
-- no insert/update/delete policy or grant: reports arrive only through hub_speed_add (staff of that company)

-- rate limit: reports per person per (UTC) day; nothing else, kept 2 days
create table private.hub_speed_quota (
  user_id uuid not null,
  day     date not null,
  n       int not null default 0,
  primary key (user_id, day)
);
alter table private.hub_speed_quota enable row level security;
revoke all on private.hub_speed_quota from public, anon, authenticated;

create or replace function public.hub_speed_add(p_company uuid, p_device text, p_view text, p_form text, p_net text,
  p_first int, p_usable int, p_load int, p_kb int, p_copy boolean)
returns boolean language plpgsql volatile security definer set search_path = '' as $$
declare me uuid := (select auth.uid()); k int;
begin
  if me is null or not private.is_staff(p_company) then raise exception 'Not allowed' using errcode = '42501'; end if;
  insert into private.hub_speed_quota as q (user_id, day, n) values (me, (now() at time zone 'UTC')::date, 1)
    on conflict (user_id, day) do update set n = q.n + 1 returning n into k;
  if k = 1 then delete from private.hub_speed_quota where day < (now() at time zone 'UTC')::date - 1; end if;
  if k > 200 then return false; end if;
  delete from public.hub_speed where company_id = p_company and at < now() - interval '60 days';
  insert into public.hub_speed (company_id, device, view, form, net, first_ms, usable_ms, load_ms, kb, copy)
  values (p_company, p_device, p_view, p_form, coalesce(p_net, 'unknown'), p_first, p_usable, p_load, p_kb, coalesce(p_copy, false));
  return true;
end $$;

-- Median and 90th percentile, owner/admin only. p_by 'day': one row per day (Denver) and phone/desktop;
-- 'net': one row per phone/desktop and connection type over the whole period. Reads through RLS (security invoker).
create or replace function public.hub_speed_summary(p_company uuid, p_days int, p_by text)
returns table (day date, form text, net text, loads int, devices int, first_p50 int, first_p90 int,
               usable_p50 int, usable_p90 int, load_p50 int, kb_p50 int, from_copy int)
language plpgsql stable security invoker set search_path = '' as $$
begin
  if not private.is_admin(p_company) then raise exception 'Not allowed' using errcode = '42501'; end if;
  if p_days is null or p_days not between 1 and 60 or p_by is null or p_by not in ('day', 'net') then
    raise exception 'Bad request' using errcode = '22023';
  end if;
  return query
  select case when p_by = 'day' then (s.at at time zone 'America/Denver')::date end,
         s.form, case when p_by = 'net' then s.net end,
         count(*)::int, count(distinct s.device)::int,
         (percentile_cont(0.5) within group (order by s.first_ms))::int, (percentile_cont(0.9) within group (order by s.first_ms))::int,
         (percentile_cont(0.5) within group (order by s.usable_ms))::int, (percentile_cont(0.9) within group (order by s.usable_ms))::int,
         (percentile_cont(0.5) within group (order by s.load_ms))::int, (percentile_cont(0.5) within group (order by s.kb))::int,
         count(*) filter (where s.copy)::int
    from public.hub_speed s
   where s.company_id = p_company and s.at >= now() - make_interval(days => p_days)
   group by 1, 2, 3
   order by 1 desc nulls last, 2, 3;
end $$;

revoke all on function public.hub_speed_add(uuid, text, text, text, text, int, int, int, int, boolean),
  public.hub_speed_summary(uuid, int, text) from public, anon;
grant execute on function public.hub_speed_add(uuid, text, text, text, text, int, int, int, int, boolean),
  public.hub_speed_summary(uuid, int, text) to authenticated;
