-- 0032: Time clock "Other location" (owner request 2026-12-09).
--
-- Owner: "when they choose location, sometimes they might be somewhere that is not a project … add a line … that
-- allows them to customize a field and type in the location they're at."
--
-- Design (the smallest change that fits the existing functions):
--   * A reserved project_ref '_other' (it already passes the 0006 pattern check, so the column and every index stay as
--     they are). private.hub_project_name() now answers NULL for '_other', so every function that only takes a Hub
--     project (job pins, …) keeps refusing it with "Unknown project", and nothing can pin a job site to it.
--   * A new column other_place: the place the person typed (2–120 characters, one line, no C3 numbers). It is required
--     when project_ref = '_other' and must be NULL otherwise (table constraint, not only the functions).
--   * project_name is set to the same text. Every screen, export and the Hub already show project_name, and the app
--     reads only columns that existed before this migration, so the website keeps working whether or not 0032 has been
--     run yet; the app adds an "Other location" tag where project_ref = '_other'.
--   * One helper, private.time_where(), validates "which job or which place" for the six functions that take a job:
--     time_clock_in, time_switch, time_add_stop (worker), time_crew_in (foreman, owner answer 2026-12-09: a foreman
--     may clock the crew in at "Other location" too) and time_correct, time_add (office). Each gets one new last
--     argument p_place text default null; the old signatures are dropped first so calls without p_place still resolve
--     to exactly one function (the app sends p_place only when "Other location" is chosen). The crew gets the same
--     place on every entry.
--   * GPS: there is no job-site pin for '_other', so the existing site_check answers 'no_pin' (or 'no_location' without
--     a reading). Never 'off_site'.
--   * Who sees it: other_place lives on the entry, so the 0006 policy applies unchanged (the person and owner/admin/
--     office). Foremen see a crew member's current place on the crew board exactly as they see the current job today.
--   * Draw labor bills per project (project_ref = the Hub project), so '_other' hours are never billed to a project;
--     /api/hub/draw-labor lists them separately for the office as "Not on a project".

-- ---------- column ----------
alter table public.time_entries add column other_place text;
alter table public.time_entries add constraint time_other_place_shape check (
  (project_ref = '_other') = (other_place is not null)
  and (other_place is null or (char_length(other_place) between 2 and 120 and other_place !~ '[[:cntrl:]]'
                               and other_place = btrim(other_place) and private.no_c3(other_place))));
-- (no column grants: 0006 gave authenticated SELECT only; writes go through the functions below.)

-- ---------- helpers ----------
-- '_other' is never a Hub project (even if a record with that id ever appeared)
create or replace function private.hub_project_name(cid uuid, proj text)
returns text language sql stable security definer set search_path = '' as $$
  select coalesce(nullif(data ->> 'name', ''), proj) from public.hub_docs
   where company_id = cid and path = 'projects/' || proj and proj <> '_other'
$$;

-- Which job or which place: returns the name to show and the place to store (NULL for a Hub project).
-- keep: the entry's current place, used by an office correction that leaves the place as it was.
create or replace function private.time_where(cid uuid, proj text, place text, keep text, out pname text, out oplace text)
language plpgsql stable security definer set search_path = '' as $$
declare p text := regexp_replace(btrim(coalesce(place, '')), '\s+', ' ', 'g');
begin
  if proj = '_other' then
    if p = '' then p := coalesce(keep, ''); end if;
    if char_length(p) not between 2 and 120 or p ~ '[[:cntrl:]]' then
      raise exception 'Type where you are (2 to 120 characters)' using errcode = '22023';
    end if;
    if not private.no_c3(p) then raise exception 'Please don''t put bank or tax numbers in the place' using errcode = '22023'; end if;
    pname := p; oplace := p;
  else
    if p <> '' then raise exception 'A typed place is only for “Other location”' using errcode = '22023'; end if;
    pname := private.hub_project_name(cid, proj);
    if pname is null then raise exception 'Unknown project' using errcode = '22023'; end if;
    oplace := null;
  end if;
end $$;

-- ---------- clock in (self) ----------
drop function public.time_clock_in(uuid, text, double precision, double precision, real);
create function public.time_clock_in(p_company uuid, p_project text, p_lat double precision, p_lng double precision, p_acc real,
  p_place text default null)
returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare e public.time_entries; w record; c record;
begin
  if not private.is_staff(p_company) then raise exception 'Not allowed' using errcode = '42501'; end if;
  if not exists (select 1 from public.time_consents where company_id = p_company and user_id = (select auth.uid())) then
    raise exception 'Please read and accept the location notice first' using errcode = '42501';
  end if;
  select * into w from private.time_where(p_company, p_project, p_place, null);
  perform private.time_sweep(p_company);
  if exists (select 1 from public.time_entries where company_id = p_company and user_id = (select auth.uid()) and clock_out is null) then
    raise exception 'You’re already clocked in. Clock out (or switch jobs) first.' using errcode = '23505';
  end if;
  perform private.time_forget_old_locations();
  select * into c from private.site_check(p_company, p_project, p_lat, p_lng, p_acc);
  insert into public.time_entries (company_id, user_id, project_ref, project_name, other_place, clock_in, in_lat, in_lng, in_acc_m, in_dist_m, in_flag)
  values (p_company, (select auth.uid()), p_project, w.pname, w.oplace, now(), p_lat, p_lng, p_acc, c.dist, c.flag)
  returning * into e;
  perform private.time_log(e, 'clock_in', null, null);
  return e.id;
end $$;

-- ---------- switch jobs (self) ----------
drop function public.time_switch(uuid, text, double precision, double precision, real, text[], text);
create function public.time_switch(p_company uuid, p_project text, p_lat double precision, p_lng double precision, p_acc real,
  p_work text[], p_notes text, p_place text default null)
returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare e public.time_entries; n public.time_entries; w record; c record;
begin
  if not private.is_staff(p_company) then raise exception 'Not allowed' using errcode = '42501'; end if;
  select * into w from private.time_where(p_company, p_project, p_place, null);
  e := private.my_open(p_company);
  if e.project_ref = p_project and e.other_place is not distinct from w.oplace then raise exception 'You’re already on that job' using errcode = '22023'; end if;
  if now() - e.clock_in < interval '1 minute' then raise exception 'You just clocked in here. Try again in a minute.' using errcode = '22023'; end if;
  e := private.close_entry(e, p_lat, p_lng, p_acc, p_work, p_notes, 'switch');
  select * into c from private.site_check(p_company, p_project, p_lat, p_lng, p_acc);
  insert into public.time_entries (company_id, user_id, project_ref, project_name, other_place, clock_in, in_lat, in_lng, in_acc_m, in_dist_m, in_flag)
  values (p_company, e.user_id, p_project, w.pname, w.oplace, e.clock_out, p_lat, p_lng, p_acc, c.dist, c.flag) returning * into n;
  perform private.time_log(n, 'clock_in', null, null);
  return n.id;
end $$;

-- ---------- "went somewhere and didn't switch" (self): split the open shift ----------
drop function public.time_add_stop(uuid, text, timestamptz, timestamptz, text[]);
create function public.time_add_stop(p_company uuid, p_project text, p_from timestamptz, p_to timestamptz, p_work text[],
  p_place text default null)
returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare e public.time_entries; f public.time_entries; g public.time_entries; b jsonb; w record; lunch_later boolean;
begin
  if not private.is_staff(p_company) then raise exception 'Not allowed' using errcode = '42501'; end if;
  select * into w from private.time_where(p_company, p_project, p_place, null);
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
  insert into public.time_entries (company_id, user_id, project_ref, project_name, other_place, clock_in, clock_out, work, in_flag, out_flag, source, out_status)
  values (p_company, e.user_id, p_project, w.pname, w.oplace, p_from, p_to, coalesce(p_work, '{}'), 'manual', 'manual', 'worker', 'reported') returning * into f;
  perform private.time_log(f, 'add', null, 'Worker added a job they forgot to switch to');
  insert into public.time_entries (company_id, user_id, project_ref, project_name, other_place, clock_in, in_flag, source,
                                   lunch_start, lunch_end, lunch_answer, break_min)
  values (p_company, e.user_id, e.project_ref, e.project_name, e.other_place, p_to, 'manual', 'worker',
          case when lunch_later then (b ->> 'lunch_start')::timestamptz end, case when lunch_later then (b ->> 'lunch_end')::timestamptz end,
          case when lunch_later then b ->> 'lunch_answer' end, case when lunch_later then (b ->> 'break_min')::int else 0 end) returning * into g;
  perform private.time_log(g, 'add', null, 'Back at this job after the added one');
  return f.id;
end $$;

-- ---------- office: correct an entry (now also "Other location" and its place) ----------
drop function public.time_correct(uuid, text, timestamptz, timestamptz, int, text, text);
create function public.time_correct(p_entry uuid, p_project text, p_in timestamptz, p_out timestamptz,
  p_break_min int, p_notes text, p_reason text, p_place text default null)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare e public.time_entries; b jsonb; w record;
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
  select * into w from private.time_where(e.company_id, p_project, p_place, case when e.project_ref = '_other' then e.other_place end);
  b := to_jsonb(e);
  update public.time_entries set project_ref = p_project, project_name = w.pname, other_place = w.oplace, clock_in = p_in, clock_out = p_out,
         break_min = coalesce(p_break_min, 0), notes = coalesce(p_notes, notes),
         in_flag = case when p_in is distinct from e.clock_in then 'manual' else in_flag end,
         out_flag = case when p_out is distinct from e.clock_out then 'manual' else out_flag end,
         out_status = case when p_out is not null then null else out_status end,
         checked_at = now(), checked_by = (select auth.uid())
   where id = e.id returning * into e;
  perform private.time_log(e, 'correct', b, btrim(p_reason));
end $$;

-- ---------- office: add time for someone ----------
drop function public.time_add(uuid, uuid, text, timestamptz, timestamptz, int, text, text);
create function public.time_add(p_company uuid, p_user uuid, p_project text, p_in timestamptz, p_out timestamptz,
  p_break_min int, p_notes text, p_reason text, p_place text default null)
returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare e public.time_entries; w record;
begin
  if not private.is_manager(p_company) then raise exception 'Not allowed' using errcode = '42501'; end if;
  if not exists (select 1 from public.company_members where company_id = p_company and user_id = p_user) then raise exception 'Not on this team' using errcode = '22023'; end if;
  if char_length(btrim(coalesce(p_reason, ''))) < 5 then raise exception 'Give a reason for adding time' using errcode = '22023'; end if;
  if p_out is null or p_out <= p_in or p_out > now() + interval '5 minutes' then raise exception 'Check the times' using errcode = '22023'; end if;
  select * into w from private.time_where(p_company, p_project, p_place, null);
  insert into public.time_entries (company_id, user_id, project_ref, project_name, other_place, clock_in, clock_out, break_min, notes, in_flag, out_flag, source)
  values (p_company, p_user, p_project, w.pname, w.oplace, p_in, p_out, coalesce(p_break_min, 0), coalesce(btrim(p_notes), ''), 'manual', 'manual', 'manual')
  returning * into e;
  perform private.time_log(e, 'add', null, btrim(p_reason));
  return e.id;
end $$;

-- ---------- foreman clocks the crew in (job or "Other location") ----------
drop function public.time_crew_in(uuid, text, uuid[], double precision, double precision, real);
create function public.time_crew_in(p_company uuid, p_project text, p_users uuid[], p_lat double precision, p_lng double precision, p_acc real,
  p_place text default null)
returns int language plpgsql volatile security definer set search_path = '' as $$
declare u uuid; e public.time_entries; w record; c record; n int := 0;
begin
  if not (private.is_foreman(p_company) or private.is_manager(p_company)) then raise exception 'Not allowed' using errcode = '42501'; end if;
  if cardinality(p_users) not between 1 and 60 then raise exception 'Pick the crew' using errcode = '22023'; end if;
  select * into w from private.time_where(p_company, p_project, p_place, null);
  perform private.time_sweep(p_company);
  select * into c from private.site_check(p_company, p_project, p_lat, p_lng, p_acc);
  foreach u in array p_users loop
    if not private.crewable(p_company, u) then raise exception 'Not on your crew' using errcode = '42501'; end if;
    continue when exists (select 1 from public.time_entries where company_id = p_company and user_id = u and clock_out is null);
    insert into public.time_entries (company_id, user_id, project_ref, project_name, other_place, clock_in, in_lat, in_lng, in_acc_m, in_dist_m, in_flag, source, clocked_by)
    values (p_company, u, p_project, w.pname, w.oplace, now(), p_lat, p_lng, p_acc, c.dist, c.flag, 'foreman', (select auth.uid())) returning * into e;
    perform private.time_log(e, 'foreman_in', null, null);
    n := n + 1;
  end loop;
  return n;
end $$;

-- ---------- grants ----------
revoke all on function private.hub_project_name(uuid, text), private.time_where(uuid, text, text, text) from public, anon, authenticated;
revoke all on function public.time_clock_in(uuid, text, double precision, double precision, real, text),
  public.time_switch(uuid, text, double precision, double precision, real, text[], text, text),
  public.time_add_stop(uuid, text, timestamptz, timestamptz, text[], text),
  public.time_correct(uuid, text, timestamptz, timestamptz, int, text, text, text),
  public.time_add(uuid, uuid, text, timestamptz, timestamptz, int, text, text, text),
  public.time_crew_in(uuid, text, uuid[], double precision, double precision, real, text) from public, anon;
grant execute on function public.time_clock_in(uuid, text, double precision, double precision, real, text),
  public.time_switch(uuid, text, double precision, double precision, real, text[], text, text),
  public.time_add_stop(uuid, text, timestamptz, timestamptz, text[], text),
  public.time_correct(uuid, text, timestamptz, timestamptz, int, text, text, text),
  public.time_add(uuid, uuid, text, timestamptz, timestamptz, int, text, text, text),
  public.time_crew_in(uuid, text, uuid[], double precision, double precision, real, text) to authenticated;
