-- 0006: Timesheets with job-site checks.
--
-- Owner decisions 2026-12-03: built into the Hub; location recorded only at clock-in and
-- clock-out (never in between); owner + office approve each week.
--
-- Rules the database enforces (so nobody can work around them from the browser):
--   * Clock-in/out times come from the server clock, never the phone.
--   * People only clock themselves in/out. They can't edit or delete their own entries afterwards;
--     the owner/admin/office correct them, with a written reason, and every change is kept.
--   * A short note of the work done is required at clock-out.
--   * Each clock-in/out is checked against the job-site pin; far away or no location = flagged.
--   * Approved entries are locked; un-approving needs a reason and is recorded.
--   * Location points are erased after 1 year; hours are kept (payroll records: 3 years).
--   * Before the first clock-in, each person confirms the location notice (recorded).

-- ---------- job-site pins (one per Hub project) ----------
create table public.job_sites (
  company_id  uuid not null references public.companies (id) on delete cascade,
  project_ref text not null check (project_ref ~ '^[A-Za-z0-9_.~:@+-]{1,200}$'),   -- Hub project id
  lat         double precision not null check (lat between -90 and 90),
  lng         double precision not null check (lng between -180 and 180),
  radius_m    int not null default 300 check (radius_m between 50 and 5000),
  source      text not null check (source in ('address', 'here', 'manual')),
  set_by      uuid references auth.users (id) on delete set null,
  set_at      timestamptz not null default now(),
  primary key (company_id, project_ref)
);

-- ---------- time entries ----------
create table public.time_entries (
  id            uuid primary key default gen_random_uuid(),
  company_id    uuid not null references public.companies (id) on delete cascade,
  user_id       uuid not null references auth.users (id) on delete cascade,
  project_ref   text not null check (project_ref ~ '^[A-Za-z0-9_.~:@+-]{1,200}$'),
  project_name  text not null default '',
  clock_in      timestamptz not null,
  clock_out     timestamptz,
  break_min     int not null default 0 check (break_min between 0 and 600),
  notes         text not null default '' check (char_length(notes) <= 4000),
  in_lat double precision, in_lng double precision, in_acc_m real, in_dist_m real,
  out_lat double precision, out_lng double precision, out_acc_m real, out_dist_m real,
  in_flag       text not null default 'ok' check (in_flag in ('ok', 'off_site', 'no_location', 'no_pin', 'manual')),
  out_flag      text check (out_flag in ('ok', 'off_site', 'no_location', 'no_pin', 'manual')),
  source        text not null default 'clock' check (source in ('clock', 'manual')),
  approved_at   timestamptz,
  approved_by   uuid references auth.users (id) on delete set null,
  created_at    timestamptz not null default now(),
  check (clock_out is null or clock_out > clock_in)
);
create index on public.time_entries (company_id, clock_in);
create index on public.time_entries (user_id, clock_in);
create unique index time_one_open on public.time_entries (company_id, user_id) where clock_out is null;

create table public.time_entry_changes (
  id          bigserial primary key,
  company_id  uuid not null references public.companies (id) on delete cascade,
  entry_id    uuid not null,
  entry_user  uuid not null,
  action      text not null check (action in ('clock_in', 'clock_out', 'correct', 'add', 'delete', 'approve', 'unapprove')),
  before      jsonb,
  after       jsonb,
  reason      text,
  actor       uuid,
  actor_name  text,
  at          timestamptz not null default now()
);
create index on public.time_entry_changes (company_id, entry_id);

create table public.time_consents (
  company_id  uuid not null references public.companies (id) on delete cascade,
  user_id     uuid not null references auth.users (id) on delete cascade,
  notice      text not null,
  agreed_at   timestamptz not null default now(),
  primary key (company_id, user_id)
);

alter table public.job_sites enable row level security;
alter table public.time_entries enable row level security;
alter table public.time_entry_changes enable row level security;
alter table public.time_consents enable row level security;
revoke all on public.job_sites, public.time_entries, public.time_entry_changes, public.time_consents from anon, authenticated;
grant select on public.job_sites, public.time_entries, public.time_entry_changes, public.time_consents to authenticated;
revoke all on sequence public.time_entry_changes_id_seq from anon, authenticated;

-- Read: everyone sees their own; owner/admin/office see the company's. No direct writes at all.
create policy "staff see job sites" on public.job_sites for select to authenticated using (private.is_staff(company_id));
create policy "own or manager" on public.time_entries for select to authenticated
  using (private.is_staff(company_id) and (user_id = (select auth.uid()) or private.is_manager(company_id)));
create policy "own or manager" on public.time_entry_changes for select to authenticated
  using (private.is_staff(company_id) and (entry_user = (select auth.uid()) or private.is_manager(company_id)));
create policy "own or manager" on public.time_consents for select to authenticated
  using (private.is_staff(company_id) and (user_id = (select auth.uid()) or private.is_manager(company_id)));

-- ---------- helpers ----------
create or replace function private.meters(lat1 double precision, lng1 double precision, lat2 double precision, lng2 double precision)
returns double precision language sql immutable set search_path = '' as $$
  select 2 * 6371000 * asin(sqrt(power(sin(radians(lat2 - lat1) / 2), 2)
       + cos(radians(lat1)) * cos(radians(lat2)) * power(sin(radians(lng2 - lng1) / 2), 2)))
$$;
-- distance to the job pin and the flag for one location reading
create or replace function private.site_check(cid uuid, proj text, lat double precision, lng double precision, acc real,
  out dist real, out flag text)
language plpgsql stable security definer set search_path = '' as $$
declare s public.job_sites;
begin
  if lat is null or lng is null or lat not between -90 and 90 or lng not between -180 and 180 then dist := null; flag := 'no_location'; return; end if;
  select * into s from public.job_sites where company_id = cid and project_ref = proj;
  if not found then dist := null; flag := 'no_pin'; return; end if;
  dist := private.meters(lat, lng, s.lat, s.lng);
  -- a poor GPS fix gets the benefit of its own accuracy, up to 200 m
  flag := case when dist <= s.radius_m + least(coalesce(acc, 0), 200) then 'ok' else 'off_site' end;
end $$;
create or replace function private.my_name()
returns text language sql stable security definer set search_path = '' as $$
  select coalesce(nullif(full_name, ''), email) from public.profiles where id = (select auth.uid())
$$;
create or replace function private.time_log(e public.time_entries, act text, bef jsonb, why text)
returns void language sql volatile security definer set search_path = '' as $$
  insert into public.time_entry_changes (company_id, entry_id, entry_user, action, before, after, reason, actor, actor_name)
  values (e.company_id, e.id, e.user_id, act, bef, to_jsonb(e), why, (select auth.uid()), private.my_name())
$$;
create or replace function private.hub_project_name(cid uuid, proj text)
returns text language sql stable security definer set search_path = '' as $$
  select coalesce(nullif(data ->> 'name', ''), proj) from public.hub_docs where company_id = cid and path = 'projects/' || proj
$$;
-- erase location points older than a year (hours stay)
create or replace function private.time_forget_old_locations()
returns void language sql volatile security definer set search_path = '' as $$
  update public.time_entries set in_lat = null, in_lng = null, in_acc_m = null, out_lat = null, out_lng = null, out_acc_m = null
   where id in (select id from public.time_entries
                 where clock_in < now() - interval '1 year' and (in_lat is not null or out_lat is not null) limit 500);
  update public.time_entry_changes set before = before - array['in_lat','in_lng','in_acc_m','out_lat','out_lng','out_acc_m'],
                                       after  = after  - array['in_lat','in_lng','in_acc_m','out_lat','out_lng','out_acc_m']
   where id in (select id from public.time_entry_changes where at < now() - interval '1 year'
                  and ((before ? 'in_lat') or (after ? 'in_lat')) limit 500);
$$;

-- ---------- the notice ----------
create or replace function public.time_agree(p_company uuid, p_notice text)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  if not private.is_staff(p_company) then raise exception 'Not allowed' using errcode = '42501'; end if;
  if char_length(coalesce(p_notice, '')) not between 20 and 2000 then raise exception 'notice missing' using errcode = '22023'; end if;
  insert into public.time_consents (company_id, user_id, notice) values (p_company, (select auth.uid()), p_notice)
  on conflict (company_id, user_id) do update set notice = excluded.notice, agreed_at = now();
end $$;

-- ---------- clocking (people, for themselves) ----------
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

create or replace function public.time_clock_out(p_company uuid, p_lat double precision, p_lng double precision, p_acc real,
  p_notes text, p_break_min int default 0)
returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare e public.time_entries; b jsonb; c record;
begin
  if not private.is_staff(p_company) then raise exception 'Not allowed' using errcode = '42501'; end if;
  if char_length(btrim(coalesce(p_notes, ''))) < 10 then
    raise exception 'Write a short note of the work you did (at least a few words)' using errcode = '22023';
  end if;
  select * into e from public.time_entries where company_id = p_company and user_id = (select auth.uid()) and clock_out is null for update;
  if not found then raise exception 'You’re not clocked in' using errcode = '22023'; end if;
  if coalesce(p_break_min, 0) < 0 or coalesce(p_break_min, 0) * interval '1 minute' >= now() - e.clock_in then
    raise exception 'Break is longer than the time worked' using errcode = '22023';
  end if;
  b := to_jsonb(e);
  select * into c from private.site_check(p_company, e.project_ref, p_lat, p_lng, p_acc);
  update public.time_entries set clock_out = now(), notes = btrim(p_notes), break_min = coalesce(p_break_min, 0),
         out_lat = p_lat, out_lng = p_lng, out_acc_m = p_acc, out_dist_m = c.dist, out_flag = c.flag
   where id = e.id returning * into e;
  perform private.time_log(e, 'clock_out', b, null);
  return e.id;
end $$;

-- ---------- corrections and approval (owner/admin/office) ----------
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
  pname := private.hub_project_name(e.company_id, p_project);
  if pname is null then raise exception 'Unknown project' using errcode = '22023'; end if;
  b := to_jsonb(e);
  update public.time_entries set project_ref = p_project, project_name = pname, clock_in = p_in, clock_out = p_out,
         break_min = coalesce(p_break_min, 0), notes = coalesce(p_notes, notes),
         in_flag = case when p_in is distinct from e.clock_in then 'manual' else in_flag end,
         out_flag = case when p_out is distinct from e.clock_out then 'manual' else out_flag end
   where id = e.id returning * into e;
  perform private.time_log(e, 'correct', b, btrim(p_reason));
end $$;

create or replace function public.time_add(p_company uuid, p_user uuid, p_project text, p_in timestamptz, p_out timestamptz,
  p_break_min int, p_notes text, p_reason text)
returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare e public.time_entries; pname text;
begin
  if not private.is_manager(p_company) then raise exception 'Not allowed' using errcode = '42501'; end if;
  if not exists (select 1 from public.company_members where company_id = p_company and user_id = p_user) then raise exception 'Not on this team' using errcode = '22023'; end if;
  if char_length(btrim(coalesce(p_reason, ''))) < 5 then raise exception 'Give a reason for adding time' using errcode = '22023'; end if;
  if p_out is null or p_out <= p_in or p_out > now() + interval '5 minutes' then raise exception 'Check the times' using errcode = '22023'; end if;
  pname := private.hub_project_name(p_company, p_project);
  if pname is null then raise exception 'Unknown project' using errcode = '22023'; end if;
  insert into public.time_entries (company_id, user_id, project_ref, project_name, clock_in, clock_out, break_min, notes, in_flag, out_flag, source)
  values (p_company, p_user, p_project, pname, p_in, p_out, coalesce(p_break_min, 0), coalesce(btrim(p_notes), ''), 'manual', 'manual', 'manual')
  returning * into e;
  perform private.time_log(e, 'add', null, btrim(p_reason));
  return e.id;
end $$;

create or replace function public.time_delete(p_entry uuid, p_reason text)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare e public.time_entries;
begin
  select * into e from public.time_entries where id = p_entry for update;
  if not found or not private.is_manager(e.company_id) then raise exception 'Not allowed' using errcode = '42501'; end if;
  if e.approved_at is not null then raise exception 'This week is approved. Un-approve it first.' using errcode = '42501'; end if;
  if char_length(btrim(coalesce(p_reason, ''))) < 5 then raise exception 'Give a reason' using errcode = '22023'; end if;
  insert into public.time_entry_changes (company_id, entry_id, entry_user, action, before, after, reason, actor, actor_name)
  values (e.company_id, e.id, e.user_id, 'delete', to_jsonb(e), null, btrim(p_reason), (select auth.uid()), private.my_name());
  delete from public.time_entries where id = e.id;
end $$;

-- Approve (or un-approve) one person's finished entries between two times (a week).
create or replace function public.time_approve(p_company uuid, p_user uuid, p_from timestamptz, p_to timestamptz, p_on boolean, p_reason text default null)
returns int language plpgsql volatile security definer set search_path = '' as $$
declare e public.time_entries; n int := 0; b jsonb;
begin
  if not private.is_manager(p_company) then raise exception 'Not allowed' using errcode = '42501'; end if;
  if not p_on and char_length(btrim(coalesce(p_reason, ''))) < 5 then raise exception 'Give a reason to un-approve' using errcode = '22023'; end if;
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

-- ---------- job-site pins (owner/admin/office) ----------
create or replace function public.time_set_site(p_company uuid, p_project text, p_lat double precision, p_lng double precision, p_radius int, p_source text)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  if not private.is_manager(p_company) then raise exception 'Not allowed' using errcode = '42501'; end if;
  if private.hub_project_name(p_company, p_project) is null then raise exception 'Unknown project' using errcode = '22023'; end if;
  insert into public.job_sites (company_id, project_ref, lat, lng, radius_m, source, set_by)
  values (p_company, p_project, p_lat, p_lng, coalesce(p_radius, 300), p_source, (select auth.uid()))
  on conflict (company_id, project_ref) do update set lat = excluded.lat, lng = excluded.lng, radius_m = excluded.radius_m,
    source = excluded.source, set_by = excluded.set_by, set_at = now();
end $$;

revoke all on function private.meters(double precision, double precision, double precision, double precision),
  private.site_check(uuid, text, double precision, double precision, real), private.my_name(),
  private.time_log(public.time_entries, text, jsonb, text), private.hub_project_name(uuid, text),
  private.time_forget_old_locations() from public, anon, authenticated;
revoke all on function public.time_agree(uuid, text), public.time_clock_in(uuid, text, double precision, double precision, real),
  public.time_clock_out(uuid, double precision, double precision, real, text, int),
  public.time_correct(uuid, text, timestamptz, timestamptz, int, text, text),
  public.time_add(uuid, uuid, text, timestamptz, timestamptz, int, text, text), public.time_delete(uuid, text),
  public.time_approve(uuid, uuid, timestamptz, timestamptz, boolean, text),
  public.time_set_site(uuid, text, double precision, double precision, int, text) from public, anon;
grant execute on function public.time_agree(uuid, text), public.time_clock_in(uuid, text, double precision, double precision, real),
  public.time_clock_out(uuid, double precision, double precision, real, text, int),
  public.time_correct(uuid, text, timestamptz, timestamptz, int, text, text),
  public.time_add(uuid, uuid, text, timestamptz, timestamptz, int, text, text), public.time_delete(uuid, text),
  public.time_approve(uuid, uuid, timestamptz, timestamptz, boolean, text),
  public.time_set_site(uuid, text, double precision, double precision, int, text) to authenticated;
