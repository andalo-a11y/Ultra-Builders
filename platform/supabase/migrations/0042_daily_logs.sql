-- 0042: Daily logs (what happened on each job each day) and client updates the office approves.
-- Plan: docs/plans/daily-logs.md, approved by the owner 2026-12-09 ("yes, build all of it"; every question answered with
-- its suggested answer). DATA-MAP §8ag (owner OK 2026-12-09).
--
-- What it adds:
--   * public.daily_logs: one log per company + Hub project + day. Field staff on the job (and managers) write it while it
--     is a draft or submitted; the office (owner / admin / office) signs it off. A signed-off log is LOCKED (trigger): later
--     changes are only dated notes (public.daily_log_notes, append-only: no update or delete, owner included).
--   * public.daily_log_crew: the crew snapshot taken from the time clock at submit and again at sign-off (never typed):
--     person, name copy, work chips, minutes, approved or not. **Per-person hours are office-only**: this table's read rule
--     is owner / admin / office, and the functions give field staff names and the crew TOTAL only (same rule as draws, §8t).
--   * public.daily_log_weather: the automatic weather summary per job per day, written only by the weather job (service
--     key; supabase/functions/daily-log-weather), never by a person. Nobody reads the table directly.
--   * public.client_updates: a short update for the client (title, text, starred photos), written by managers only;
--     published only by owner / admin / office; withdrawn keeps the record of what was shown and when.
--   * Portals: a new "updates" screen (clients, architects and "other" portals; never subs). A portal person sees only
--     PUBLISHED updates of THEIR projects, and only if the office switched Updates on for their portal. Their photos open
--     through the guest file rule (private.hub_guest_file_ok, re-created: 0022's body plus that one case).
--   * The 4:30 pm "today's log isn't in yet" push to foremen, weekdays (plan §6 q9, a later step; the push machinery of
--     0010/0028 made it small): public.push_claim_daily_log() for the existing clock-out-reminders function.
--
-- Who is "on the job" (private.dl_on_project): owner / admin / office for every project; field staff (foremen included)
-- assigned to the project on the website (project_assignments through projects.hub_ref) or who clocked in on it in the
-- last 30 days. Everyone else gets nothing, including other companies, clients, architects, subs and signed-out people.
-- EAS Framing is our payroll crew (owner rule): it can never be listed as a "sub on site".
-- No money anywhere on a log or an update; no C3 (private.no_c3 on every typed text).

-- ======================================================================= helpers
create or replace function private.dl_day_start(d date)
returns timestamptz language sql immutable set search_path = '' as $$
  select (d::timestamp) at time zone 'America/Denver'
$$;
create or replace function private.dl_today()
returns date language sql stable set search_path = '' as $$
  select (now() at time zone 'America/Denver')::date
$$;
create or replace function private.dl_ref_ok(ref text)
returns boolean language sql immutable set search_path = '' as $$
  select coalesce(ref ~ '^[A-Za-z0-9_.~:@+-]{1,200}$' and ref <> '_other' and ref <> '.' and ref <> '..', false)
$$;
-- the Hub project exists in this company
create or replace function private.dl_project(cid uuid, ref text)
returns boolean language sql stable security definer set search_path = '' as $$
  select private.dl_ref_ok(ref) and exists (select 1 from public.hub_docs d where d.company_id = cid and d.path = 'projects/' || ref)
$$;
-- On the job: managers (every project), or field staff assigned on the website or clocked in on it in the last 30 days.
create or replace function private.dl_on_project(cid uuid, ref text)
returns boolean language sql stable security definer set search_path = '' as $$
  select private.dl_ref_ok(ref) and (
    private.is_manager(cid)
    or (private.is_staff(cid) and (
          exists (select 1 from public.project_assignments a join public.projects p on p.id = a.project_id
                   where p.company_id = cid and p.hub_ref = ref and a.user_id = (select auth.uid()))
       or exists (select 1 from public.time_entries e
                   where e.company_id = cid and e.user_id = (select auth.uid()) and e.project_ref = ref
                     and e.clock_in >= now() - interval '30 days'))))
$$;
create or replace function private.dl_me()
returns text language sql stable security definer set search_path = '' as $$
  select left(coalesce(nullif(btrim((select full_name from public.profiles where id = (select auth.uid()))), ''), 'Staff'), 120)
$$;
-- one line of typed text (or several when multi): a string, at most max characters, no control characters, no C3
create or replace function private.dl_txt(v jsonb, max int, multi boolean, what text)
returns text language plpgsql immutable set search_path = '' as $$
declare t text;
begin
  if v is null or jsonb_typeof(v) = 'null' then return null; end if;
  if jsonb_typeof(v) <> 'string' then raise exception '% must be text', what using errcode = '22023'; end if;
  t := btrim(v #>> '{}');
  if char_length(t) > max then raise exception '% is too long (% characters at most)', what, max using errcode = '22023'; end if;
  if (multi and t ~ '[\x01-\x08\x0b\x0c\x0e-\x1f\x7f]') or (not multi and t ~ '[[:cntrl:]]') then
    raise exception '% has characters that aren''t allowed', what using errcode = '22023';
  end if;
  if not private.no_c3(t) then
    raise exception '% looks like it has a bank, card or tax ID number. Keep those out of the app.', what using errcode = '22023';
  end if;
  return nullif(t, '');
end $$;
create or replace function private.dl_is_eas(name text)
returns boolean language sql immutable set search_path = '' as $$
  select private.is_payroll_crew(name) or lower(btrim(coalesce(name, ''))) ~ '^eas($|[^a-z])'
$$;
-- A photo a log or update may point at: a stored Hub file on a Site Photos day or a client/sub upload of THIS project
-- (never another project's photo), and not a money file unless the person handles money.
create or replace function private.dl_photo_ok(cid uuid, ref text, id text, guest_safe boolean)
returns boolean language sql stable security definer set search_path = '' as $$
  select id ~ '^[0-9a-f]{32}$'
     and exists (select 1 from public.hub_files f where f.company_id = cid and f.id = dl_photo_ok.id and f.stored
                  and (not f.money or (not guest_safe and private.can_money(cid))))
     and exists (select 1 from public.hub_docs d
                  where d.company_id = cid and d.parent in ('projects/' || ref || '/photos', 'projects/' || ref || '/guestphotos')
                    and not d.money and strpos(d.data::text, dl_photo_ok.id) > 0)
$$;
create or replace function private.dl_fdate(d date)
returns text language sql immutable set search_path = '' as $$
  select to_char(d, 'FMMM/FMDD/YYYY')
$$;

-- ======================================================================= tables
create table public.daily_logs (
  id               uuid primary key default gen_random_uuid(),
  company_id       uuid not null references public.companies (id) on delete cascade,
  project_ref      text not null check (private.dl_ref_ok(project_ref)),
  log_date         date not null check (log_date between '2024-01-01' and '2100-01-01'),
  state            text not null default 'draft' check (state in ('draft', 'submitted', 'signed_off')),
  version          int not null default 1 check (version between 1 and 1000000),
  work_text        text not null default '' check (char_length(work_text) <= 4000),
  phase            text check (char_length(phase) <= 120),
  subs             jsonb not null default '[]' check (jsonb_typeof(subs) = 'array' and jsonb_array_length(subs) <= 30),
  events           jsonb not null default '[]' check (jsonb_typeof(events) = 'array' and jsonb_array_length(events) <= 30),
  visitors         jsonb not null default '[]' check (jsonb_typeof(visitors) = 'array' and jsonb_array_length(visitors) <= 20),
  issue            jsonb not null default '{"any":false}' check (jsonb_typeof(issue) = 'object' and pg_column_size(issue) <= 4000),
  weather          jsonb check (weather is null or (jsonb_typeof(weather) = 'object' and pg_column_size(weather) <= 2000)),
  weather_note     text check (char_length(weather_note) <= 300),
  weather_affected boolean not null default false,
  crew_off         uuid[] not null default '{}' check (cardinality(crew_off) <= 60),
  crew_typed       jsonb not null default '[]' check (jsonb_typeof(crew_typed) = 'array' and jsonb_array_length(crew_typed) <= 30),
  photo_ids        text[] not null default '{}' check (cardinality(photo_ids) <= 60),
  starred          text[] not null default '{}' check (cardinality(starred) <= 6 and starred <@ photo_ids),
  co_ref           text check (co_ref ~ '^[A-Za-z0-9_.~:@+-]{1,200}$'),
  started_by       uuid references auth.users (id) on delete set null,
  started_name     text check (char_length(started_name) <= 120),
  submitted_by     uuid references auth.users (id) on delete set null,
  submitted_name   text check (char_length(submitted_name) <= 120),
  submitted_at     timestamptz,
  signed_by        uuid references auth.users (id) on delete set null,
  signed_name      text check (char_length(signed_name) <= 120),
  signed_at        timestamptz,
  updated_by       uuid references auth.users (id) on delete set null,
  updated_at       timestamptz not null default now(),
  created_at       timestamptz not null default now(),
  unique (company_id, project_ref, log_date),
  check ((state = 'signed_off') = (signed_at is not null))
);
create index daily_logs_day on public.daily_logs (company_id, log_date);

-- crew snapshot (from the time clock, never typed). Per-person minutes: owner / admin / office only.
create table public.daily_log_crew (
  id          bigserial primary key,
  log_id      uuid not null references public.daily_logs (id) on delete cascade,
  company_id  uuid not null references public.companies (id) on delete cascade,
  user_id     uuid references auth.users (id) on delete set null,
  name        text not null check (char_length(name) between 1 and 120),
  work        text[] not null default '{}' check (cardinality(work) <= 11),
  minutes     int not null check (minutes between 0 and 1440),
  approved    boolean not null default false,
  shifts      int not null default 1 check (shifts between 1 and 50),
  unique (log_id, user_id)
);
create index daily_log_crew_company on public.daily_log_crew (company_id);

-- notes added after sign-off: append-only
create table public.daily_log_notes (
  id           bigserial primary key,
  log_id       uuid not null references public.daily_logs (id) on delete cascade,
  company_id   uuid not null references public.companies (id) on delete cascade,
  body         text not null check (char_length(body) between 1 and 2000),
  why          text check (char_length(why) <= 300),
  author       uuid references auth.users (id) on delete set null,
  author_name  text not null check (char_length(author_name) between 1 and 120),
  created_at   timestamptz not null default now()
);
create index daily_log_notes_log on public.daily_log_notes (log_id);

-- weather per job per day (the weather job only)
create table public.daily_log_weather (
  company_id   uuid not null references public.companies (id) on delete cascade,
  project_ref  text not null check (private.dl_ref_ok(project_ref)),
  day          date not null,
  status       text not null check (status in ('ok', 'retry', 'unavailable')),
  summary      jsonb check (summary is null or (jsonb_typeof(summary) = 'object' and pg_column_size(summary) <= 2000)),
  tries        int not null default 0 check (tries between 0 and 10),
  fetched_at   timestamptz not null default now(),
  primary key (company_id, project_ref, day)
);

-- client updates
create table public.client_updates (
  id              uuid primary key default gen_random_uuid(),
  company_id      uuid not null references public.companies (id) on delete cascade,
  project_ref     text not null check (private.dl_ref_ok(project_ref)),
  date_from       date not null,
  date_to         date not null,
  title           text not null check (char_length(btrim(title)) between 1 and 120),
  body            text not null check (char_length(btrim(body)) between 1 and 4000),
  photo_ids       text[] not null default '{}' check (cardinality(photo_ids) <= 12),
  state           text not null default 'draft' check (state in ('draft', 'published', 'withdrawn')),
  ai_draft        boolean not null default false,
  version         int not null default 1 check (version between 1 and 1000000),
  written_by      uuid references auth.users (id) on delete set null,
  written_name    text check (char_length(written_name) <= 120),
  updated_by      uuid references auth.users (id) on delete set null,
  updated_at      timestamptz not null default now(),
  published_by    uuid references auth.users (id) on delete set null,
  published_name  text check (char_length(published_name) <= 120),
  published_at    timestamptz,
  withdrawn_by    uuid references auth.users (id) on delete set null,
  withdrawn_name  text check (char_length(withdrawn_name) <= 120),
  withdrawn_at    timestamptz,
  created_at      timestamptz not null default now(),
  check (date_to >= date_from and date_to - date_from <= 31),
  check ((state = 'draft') = (published_at is null)),
  check ((state = 'withdrawn') = (withdrawn_at is not null))
);
create index client_updates_project on public.client_updates (company_id, project_ref);

-- one 4:30 pm reminder per foreman per day (sender only)
create table public.daily_log_reminders (
  user_id     uuid not null references auth.users (id) on delete cascade,
  day         date not null,
  company_id  uuid not null references public.companies (id) on delete cascade,
  project_ref text not null,
  sent_at     timestamptz not null default now(),
  primary key (user_id, day)
);

-- ======================================================================= locks (every write path, owner included)
create or replace function private.dl_lock()
returns trigger language plpgsql security definer set search_path = '' as $$
declare keep text[] := array['co_ref', 'version', 'updated_at', 'updated_by'];
begin
  if tg_op = 'DELETE' then
    if old.state = 'signed_off' and exists (select 1 from public.companies c where c.id = old.company_id) then
      raise exception 'A signed-off daily log can''t be deleted.' using errcode = '42501';
    end if;
    return old;
  end if;
  if old.state = 'signed_off' then
    if (to_jsonb(new) - keep) is distinct from (to_jsonb(old) - keep)
       or (old.co_ref is not null and new.co_ref is distinct from old.co_ref) then
      raise exception 'This log is signed off and locked. Add a note instead.' using errcode = '42501';
    end if;
  end if;
  return new;
end $$;
create trigger daily_logs_lock before update or delete on public.daily_logs for each row execute function private.dl_lock();

create or replace function private.dl_notes_lock()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' and (not exists (select 1 from public.daily_logs l where l.id = old.log_id)
                           or not exists (select 1 from public.companies c where c.id = old.company_id)) then
    return old;   -- the log or the whole company is being deleted
  end if;
  raise exception 'Notes on a daily log can''t be changed or deleted.' using errcode = '42501';
end $$;
create trigger daily_log_notes_lock before update or delete on public.daily_log_notes for each row execute function private.dl_notes_lock();

create or replace function private.cu_lock()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    if old.state <> 'draft' and exists (select 1 from public.companies c where c.id = old.company_id) then
      raise exception 'A published update stays on record. Withdraw it instead.' using errcode = '42501';
    end if;
    return old;
  end if;
  if old.state = 'withdrawn'
     or (old.state = 'published' and ((to_jsonb(new) - array['state', 'withdrawn_by', 'withdrawn_name', 'withdrawn_at', 'version', 'updated_at', 'updated_by'])
                                        is distinct from (to_jsonb(old) - array['state', 'withdrawn_by', 'withdrawn_name', 'withdrawn_at', 'version', 'updated_at', 'updated_by'])
                                      or new.state <> 'withdrawn')) then
    raise exception 'A published update can''t be changed. Withdraw it and write a new one.' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger client_updates_lock before update or delete on public.client_updates for each row execute function private.cu_lock();

-- ======================================================================= access
alter table public.daily_logs enable row level security;
alter table public.daily_log_crew enable row level security;
alter table public.daily_log_notes enable row level security;
alter table public.daily_log_weather enable row level security;
alter table public.client_updates enable row level security;
alter table public.daily_log_reminders enable row level security;
revoke all on public.daily_logs, public.daily_log_crew, public.daily_log_notes, public.daily_log_weather, public.client_updates,
  public.daily_log_reminders from public, anon, authenticated;
revoke all on sequence public.daily_log_crew_id_seq, public.daily_log_notes_id_seq from public, anon, authenticated;
-- reads only; every write goes through the functions below
grant select on public.daily_logs, public.daily_log_crew, public.daily_log_notes, public.client_updates to authenticated;
create policy daily_logs_read on public.daily_logs for select to authenticated
  using (private.dl_on_project(company_id, project_ref));
create policy daily_log_crew_read on public.daily_log_crew for select to authenticated
  using (private.is_manager(company_id));
create policy daily_log_notes_read on public.daily_log_notes for select to authenticated
  using (exists (select 1 from public.daily_logs l where l.id = log_id and private.dl_on_project(l.company_id, l.project_ref)));
create policy client_updates_read on public.client_updates for select to authenticated
  using (private.is_manager(company_id) or (state = 'published' and private.dl_on_project(company_id, project_ref)));
create policy "no direct access" on public.daily_log_weather for select to authenticated using (false);
create policy "no direct access" on public.daily_log_reminders for select to authenticated using (false);

-- ======================================================================= reading a log
-- The crew of one job on one day, live from the time clock (minutes always computed; callers decide who gets them).
create or replace function private.dl_crew_live(cid uuid, ref text, d date)
returns table (user_id uuid, name text, work text[], notes text, minutes int, approved boolean, shifts int)
language sql stable security definer set search_path = '' as $$
  select e.user_id,
         left(coalesce(nullif(btrim(p.full_name), ''), 'Former member'), 120),
         coalesce((select array_agg(distinct w order by w) from public.time_entries x, unnest(x.work) w
                    where x.company_id = cid and x.user_id = e.user_id and x.project_ref = ref
                      and x.clock_in >= private.dl_day_start(d) and x.clock_in < private.dl_day_start(d + 1)), '{}'),
         left(string_agg(nullif(btrim(e.notes), ''), ' · ' order by e.clock_in), 1000),
         least(1440, sum(case when e.out_status = 'auto_closed' then 0
                              else greatest(0, floor(extract(epoch from coalesce(e.clock_out, now()) - e.clock_in) / 60) - e.break_min) end))::int,
         bool_and(e.approved_at is not null),
         count(*)::int
    from public.time_entries e left join public.profiles p on p.id = e.user_id
   where e.company_id = cid and e.project_ref = ref
     and e.clock_in >= private.dl_day_start(d) and e.clock_in < private.dl_day_start(d + 1)
   group by e.user_id, p.full_name
$$;

-- What the people on the job see for one log (and what the form starts from).
create or replace function private.dl_view(cid uuid, ref text, d date, l public.daily_logs)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare mgr boolean := private.is_manager(cid); crew jsonb; total int; snap boolean; w public.daily_log_weather; pin boolean;
begin
  snap := l.id is not null and l.state <> 'draft' and exists (select 1 from public.daily_log_crew c where c.log_id = l.id);
  if snap then
    select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('user', c.user_id, 'name', c.name, 'work', to_jsonb(c.work),
             'minutes', case when mgr then c.minutes end, 'approved', case when mgr then c.approved end)) order by lower(c.name)), '[]'::jsonb),
           coalesce(sum(c.minutes), 0)
      into crew, total from public.daily_log_crew c where c.log_id = l.id;
  else
    select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('user', x.user_id, 'name', x.name, 'work', to_jsonb(x.work), 'notes', x.notes,
             'minutes', case when mgr then x.minutes end, 'approved', case when mgr then x.approved end,
             'off', case when x.user_id = any (coalesce(l.crew_off, '{}')) then true end)) order by lower(x.name)), '[]'::jsonb),
           coalesce(sum(x.minutes) filter (where not (x.user_id = any (coalesce(l.crew_off, '{}')))), 0)
      into crew, total from private.dl_crew_live(cid, ref, d) x;
  end if;
  select * into w from public.daily_log_weather x where x.company_id = cid and x.project_ref = ref and x.day = d;
  pin := exists (select 1 from public.job_sites s where s.company_id = cid and s.project_ref = ref);
  return jsonb_build_object(
    'project', ref, 'name', private.hub_project_name(cid, ref), 'date', d, 'today', private.dl_today(),
    'manager', mgr,
    'log', case when l.id is null then null else jsonb_strip_nulls(jsonb_build_object(
        'id', l.id, 'state', l.state, 'version', l.version, 'work', l.work_text, 'phase', l.phase, 'subs', l.subs, 'events', l.events,
        'visitors', l.visitors, 'issue', l.issue, 'weatherNote', l.weather_note, 'weatherAffected', l.weather_affected,
        'crewOff', to_jsonb(l.crew_off), 'crewTyped', l.crew_typed, 'photos', to_jsonb(l.photo_ids), 'starred', to_jsonb(l.starred),
        'co', l.co_ref, 'startedBy', l.started_name, 'submittedBy', l.submitted_name, 'submittedAt', l.submitted_at,
        'signedBy', l.signed_name, 'signedAt', l.signed_at, 'updatedAt', l.updated_at)) end,
    'crew', crew, 'crewTotal', total, 'crewFrom', case when snap then 'snapshot' else 'clock' end,
    'weather', coalesce(l.weather, case when w.status = 'ok' then w.summary || jsonb_build_object('status', 'ok')
                                        when w.status is not null then jsonb_build_object('status', w.status) end),
    'pin', pin,
    -- that day's calendar inspections and deliveries
    'calendar', (select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id', e.doc_id, 'kind', e.data->>'type',
                    'title', left(coalesce(e.data->>'title', ''), 120), 'status', e.data->>'status', 'time', left(e.data->>'time', 10)))
                    order by e.data->>'time', e.doc_id), '[]'::jsonb)
                   from public.hub_docs e
                  where e.company_id = cid and e.parent = 'projects/' || ref || '/events' and not e.money
                    and e.data->>'type' in ('inspection', 'delivery')
                    and coalesce(e.data->>'date', '') <= d::text and coalesce(nullif(e.data->>'endDate', ''), e.data->>'date', '') >= d::text),
    -- that day's site photos (and client / sub uploads of that day)
    'dayPhotos', (select coalesce(jsonb_agg(distinct jsonb_build_object('id', substr(t->>'f', 8), 'name', left(coalesce(t->>'name', ''), 120),
                    'by', left(coalesce(t->>'by', ''), 120))), '[]'::jsonb)
                   from public.hub_docs p, jsonb_array_elements(case when jsonb_typeof(p.data->'thumbs') = 'array' then p.data->'thumbs' else '[]'::jsonb end) t
                  where p.company_id = cid and p.parent = 'projects/' || ref || '/photos' and not p.money and p.data->>'date' = d::text
                    and coalesce(t->>'f', '') ~ '^/_blob/[0-9a-f]{32}$'
                    and exists (select 1 from public.hub_files f where f.company_id = cid and f.id = substr(t->>'f', 8) and f.stored
                                 and (not f.money or private.can_money(cid)))),
    -- subs to pick from: the Hub's sub directory (this job's first), never EAS Framing
    'subOptions', (select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('ref', s.doc_id, 'name', left(btrim(s.data->>'name'), 120),
                     'trade', nullif(left(btrim(coalesce(s.data->>'trade', '')), 60), ''),
                     'here', case when jsonb_typeof(s.data->'projects') = 'array' and s.data->'projects' ? ref then true end))
                     order by (jsonb_typeof(s.data->'projects') = 'array' and s.data->'projects' ? ref) desc, lower(s.data->>'name')), '[]'::jsonb)
                    from public.hub_docs s
                   where s.company_id = cid and s.parent = 'subs' and s.data->>'group' = 'sub'
                     and btrim(coalesce(s.data->>'name', '')) <> '' and not private.msg_sub_is_eas(s.data)),
    'phases', (select coalesce(jsonb_agg(left(p.data->>'name', 120) order by p.data->>'start', p.doc_id), '[]'::jsonb)
                 from public.hub_docs p where p.company_id = cid and p.parent = 'projects/' || ref || '/phases' and btrim(coalesce(p.data->>'name', '')) <> ''),
    'notes', (select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('body', n.body, 'why', n.why, 'by', n.author_name, 'at', n.created_at)) order by n.id), '[]'::jsonb)
                from public.daily_log_notes n where n.log_id = l.id),
    'can', jsonb_build_object('write', coalesce(l.state, 'draft') <> 'signed_off', 'signOff', mgr and coalesce(l.state, 'draft') <> 'signed_off' and l.id is not null,
                              'note', l.state = 'signed_off', 'startCo', mgr and l.state = 'signed_off' and coalesce((l.issue->>'costs')::boolean, false) and l.co_ref is null,
                              'export', mgr, 'updates', mgr));
end $$;

create or replace function private.dl_check(cid uuid, ref text, d date)
returns void language plpgsql stable security definer set search_path = '' as $$
begin
  if cid is null or not private.dl_on_project(cid, ref) or not private.dl_project(cid, ref) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if d is null or d > private.dl_today() or d < private.dl_today() - 400 then raise exception 'Pick a day that has happened' using errcode = '22023'; end if;
end $$;

create or replace function public.daily_log_get(p_company uuid, p_ref text, p_date date)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare l public.daily_logs;
begin
  perform private.dl_check(p_company, p_ref, p_date);
  select * into l from public.daily_logs where company_id = p_company and project_ref = p_ref and log_date = p_date;
  return private.dl_view(p_company, p_ref, p_date, l);
end $$;

-- ======================================================================= writing a log
-- Clean the form's parts (whitelist; unknown parts refused).
create or replace function private.dl_clean(cid uuid, ref text, p jsonb)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare out jsonb := '{}'::jsonb; x jsonb; arr jsonb; k text; t text; n int; ids text[]; st text[];
begin
  if p is null or jsonb_typeof(p) <> 'object' then raise exception 'Send the log as an object' using errcode = '22023'; end if;
  for k in select jsonb_object_keys(p) loop
    if k not in ('work', 'phase', 'subs', 'events', 'visitors', 'issue', 'weatherNote', 'weatherAffected', 'crewOff', 'crewTyped', 'photos', 'starred') then
      raise exception 'Unknown part of a log: %', left(k, 40) using errcode = '22023';
    end if;
  end loop;
  if p ? 'work' then out := out || jsonb_build_object('work', coalesce(private.dl_txt(p->'work', 4000, true, 'Work done'), '')); end if;
  if p ? 'phase' then out := out || jsonb_build_object('phase', private.dl_txt(p->'phase', 120, false, 'Phase')); end if;
  if p ? 'weatherNote' then out := out || jsonb_build_object('weatherNote', private.dl_txt(p->'weatherNote', 300, false, 'Weather note')); end if;
  if p ? 'weatherAffected' then
    if jsonb_typeof(p->'weatherAffected') <> 'boolean' then raise exception 'Weather stopped work: yes or no' using errcode = '22023'; end if;
    out := out || jsonb_build_object('weatherAffected', p->'weatherAffected');
  end if;
  if p ? 'subs' then
    arr := '[]'::jsonb;
    if jsonb_typeof(p->'subs') <> 'array' or jsonb_array_length(p->'subs') > 30 then raise exception 'Up to 30 subs on site' using errcode = '22023'; end if;
    for x in select value from jsonb_array_elements(p->'subs') loop
      if jsonb_typeof(x) <> 'object' or exists (select 1 from jsonb_object_keys(x) q where q not in ('name', 'count', 'note', 'ref')) then
        raise exception 'A sub on site needs a name and a head count' using errcode = '22023';
      end if;
      t := private.dl_txt(x->'name', 120, false, 'Sub name');
      if t is null then raise exception 'A sub on site needs a name' using errcode = '22023'; end if;
      if private.dl_is_eas(t) then raise exception 'EAS Framing is our own crew (on payroll), not a sub. Their people show under Crew when they are on the clock.' using errcode = '22023'; end if;
      if (x ? 'ref') and (jsonb_typeof(x->'ref') <> 'string' or (x->>'ref') !~ '^[A-Za-z0-9_.~:@+-]{1,200}$'
          or exists (select 1 from public.hub_docs s where s.company_id = cid and s.path = 'subs/' || (x->>'ref') and private.msg_sub_is_eas(s.data))) then
        raise exception 'Pick the sub from the list' using errcode = '22023';
      end if;
      if (x ? 'count') and (jsonb_typeof(x->'count') <> 'number' or (x->>'count')::numeric <> floor((x->>'count')::numeric) or (x->>'count')::numeric not between 0 and 200) then
        raise exception 'Head count: a whole number from 0 to 200' using errcode = '22023';
      end if;
      arr := arr || jsonb_build_array(jsonb_strip_nulls(jsonb_build_object('name', t, 'count', coalesce((x->>'count')::int, 0),
               'note', private.dl_txt(x->'note', 200, false, 'Sub note'), 'ref', x->>'ref')));
    end loop;
    out := out || jsonb_build_object('subs', arr);
  end if;
  if p ? 'events' then
    arr := '[]'::jsonb;
    if jsonb_typeof(p->'events') <> 'array' or jsonb_array_length(p->'events') > 30 then raise exception 'Up to 30 inspections and deliveries' using errcode = '22023'; end if;
    for x in select value from jsonb_array_elements(p->'events') loop
      if jsonb_typeof(x) <> 'object' or exists (select 1 from jsonb_object_keys(x) q where q not in ('id', 'kind', 'title', 'result', 'note'))
         or coalesce(x->>'kind', '') not in ('inspection', 'delivery') then
        raise exception 'An inspection or delivery needs its kind and title' using errcode = '22023';
      end if;
      if coalesce(x->>'result', '') not in ('', 'passed', 'failed', 'noshow', 'arrived', 'short')
         or (x->>'kind' = 'inspection' and coalesce(x->>'result', '') in ('arrived', 'short'))
         or (x->>'kind' = 'delivery' and coalesce(x->>'result', '') in ('passed', 'failed')) then
        raise exception 'Pick what happened' using errcode = '22023';
      end if;
      if (x ? 'id') and not exists (select 1 from public.hub_docs e where e.company_id = cid and e.path = 'projects/' || ref || '/events/' || (x->>'id')
                                     and not e.money and coalesce(x->>'id', '') ~ '^[A-Za-z0-9_.~:@+-]{1,200}$') then
        raise exception 'That calendar event isn''t on this project' using errcode = '22023';
      end if;
      t := private.dl_txt(x->'title', 120, false, 'Title');
      if t is null then raise exception 'An inspection or delivery needs a title' using errcode = '22023'; end if;
      arr := arr || jsonb_build_array(jsonb_strip_nulls(jsonb_build_object('id', x->>'id', 'kind', x->>'kind', 'title', t,
               'result', nullif(x->>'result', ''), 'note', private.dl_txt(x->'note', 200, false, 'Note'))));
    end loop;
    out := out || jsonb_build_object('events', arr);
  end if;
  if p ? 'visitors' then
    arr := '[]'::jsonb;
    if jsonb_typeof(p->'visitors') <> 'array' or jsonb_array_length(p->'visitors') > 20 then raise exception 'Up to 20 visitors a day' using errcode = '22023'; end if;
    for x in select value from jsonb_array_elements(p->'visitors') loop
      if jsonb_typeof(x) <> 'object' or exists (select 1 from jsonb_object_keys(x) q where q not in ('name', 'company', 'reason')) then
        raise exception 'A visitor needs a name' using errcode = '22023';
      end if;
      t := private.dl_txt(x->'name', 120, false, 'Visitor name');
      if t is null then raise exception 'A visitor needs a name' using errcode = '22023'; end if;
      arr := arr || jsonb_build_array(jsonb_strip_nulls(jsonb_build_object('name', t, 'company', private.dl_txt(x->'company', 120, false, 'Company'),
               'reason', private.dl_txt(x->'reason', 120, false, 'Reason'))));
    end loop;
    out := out || jsonb_build_object('visitors', arr);
  end if;
  if p ? 'issue' then
    x := p->'issue';
    if jsonb_typeof(x) <> 'object' or exists (select 1 from jsonb_object_keys(x) q where q not in ('any', 'reason', 'note', 'costs'))
       or jsonb_typeof(coalesce(x->'any', 'false')) <> 'boolean' or jsonb_typeof(coalesce(x->'costs', 'false')) <> 'boolean' then
      raise exception 'Delays or problems: yes or no' using errcode = '22023';
    end if;
    if coalesce((x->>'any')::boolean, false) then
      if coalesce(x->>'reason', '') not in ('weather', 'decision', 'inspection', 'material', 'sub', 'access', 'other') then
        raise exception 'Pick the reason for the delay' using errcode = '22023';
      end if;
      out := out || jsonb_build_object('issue', jsonb_strip_nulls(jsonb_build_object('any', true, 'reason', x->>'reason',
               'note', private.dl_txt(x->'note', 500, true, 'Delay note'), 'costs', coalesce((x->>'costs')::boolean, false))));
    else
      out := out || jsonb_build_object('issue', jsonb_build_object('any', false));
    end if;
  end if;
  if p ? 'crewOff' then
    if jsonb_typeof(p->'crewOff') <> 'array' or jsonb_array_length(p->'crewOff') > 60
       or exists (select 1 from jsonb_array_elements(p->'crewOff') u where jsonb_typeof(u) <> 'string'
                  or (u #>> '{}') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$') then
      raise exception 'Untick people from the crew list' using errcode = '22023';
    end if;
    out := out || jsonb_build_object('crewOff', (select coalesce(jsonb_agg(distinct u), '[]'::jsonb) from jsonb_array_elements(p->'crewOff') u));
  end if;
  if p ? 'crewTyped' then
    arr := '[]'::jsonb;
    if jsonb_typeof(p->'crewTyped') <> 'array' or jsonb_array_length(p->'crewTyped') > 30 then raise exception 'Up to 30 names typed by hand' using errcode = '22023'; end if;
    for x in select value from jsonb_array_elements(p->'crewTyped') loop
      if jsonb_typeof(x) <> 'object' or exists (select 1 from jsonb_object_keys(x) q where q <> 'name') then
        raise exception 'Type a name (hours come from the time clock only)' using errcode = '22023';
      end if;
      t := private.dl_txt(x->'name', 120, false, 'Name');
      if t is null then raise exception 'Type a name' using errcode = '22023'; end if;
      arr := arr || jsonb_build_array(jsonb_build_object('name', t));
    end loop;
    out := out || jsonb_build_object('crewTyped', arr);
  end if;
  if p ? 'photos' or p ? 'starred' then
    if jsonb_typeof(coalesce(p->'photos', '[]')) <> 'array' or jsonb_typeof(coalesce(p->'starred', '[]')) <> 'array' then
      raise exception 'Pick photos of this project' using errcode = '22023';
    end if;
    select coalesce(array_agg(distinct v), '{}') into ids from jsonb_array_elements_text(coalesce(p->'photos', '[]')) v;
    select coalesce(array_agg(distinct v), '{}') into st from jsonb_array_elements_text(coalesce(p->'starred', '[]')) v;
    if cardinality(ids) > 60 then raise exception 'Up to 60 photos on a log' using errcode = '22023'; end if;
    if cardinality(st) > 6 then raise exception 'Star up to 6 photos for the client' using errcode = '22023'; end if;
    if exists (select 1 from unnest(ids) i where not private.dl_photo_ok(cid, ref, i, false)) then
      raise exception 'Pick photos of this project' using errcode = '22023';
    end if;
    out := out || jsonb_build_object('photos', to_jsonb(ids), 'starred', to_jsonb(array(select s from unnest(st) s where s = any (ids))));
  end if;
  return out;
end $$;

-- Save the log (create it on the first save). p_version: 0 = "new", otherwise the version the page read.
create or replace function public.daily_log_save(p_company uuid, p_ref text, p_date date, p_data jsonb, p_version int)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare l public.daily_logs; c jsonb; me uuid := (select auth.uid()); who text := private.dl_me();
begin
  perform private.dl_check(p_company, p_ref, p_date);
  c := private.dl_clean(p_company, p_ref, p_data);
  select * into l from public.daily_logs where company_id = p_company and project_ref = p_ref and log_date = p_date for update;
  if l.id is null then
    if coalesce(p_version, 0) <> 0 then raise exception 'changed by someone else since you read it' using errcode = 'PT409'; end if;
    insert into public.daily_logs (company_id, project_ref, log_date, started_by, started_name, updated_by)
    values (p_company, p_ref, p_date, me, who, me) returning * into l;
  else
    if l.state = 'signed_off' then raise exception 'This log is signed off and locked. Add a note instead.' using errcode = '42501'; end if;
    if p_version is null or p_version <> l.version then raise exception 'changed by someone else since you read it (now version %)', l.version using errcode = 'PT409'; end if;
  end if;
  update public.daily_logs set
    work_text = coalesce(c->>'work', work_text),
    phase = case when c ? 'phase' then c->>'phase' else phase end,
    subs = coalesce(c->'subs', subs), events = coalesce(c->'events', events), visitors = coalesce(c->'visitors', visitors),
    issue = coalesce(c->'issue', issue),
    weather_note = case when c ? 'weatherNote' then c->>'weatherNote' else weather_note end,
    weather_affected = coalesce((c->>'weatherAffected')::boolean, weather_affected),
    crew_off = case when c ? 'crewOff' then array(select (jsonb_array_elements_text(c->'crewOff'))::uuid) else crew_off end,
    crew_typed = coalesce(c->'crewTyped', crew_typed),
    photo_ids = case when c ? 'photos' then array(select jsonb_array_elements_text(c->'photos')) else photo_ids end,
    starred = case when c ? 'starred' then array(select jsonb_array_elements_text(c->'starred')) else starred end,
    version = version + 1, updated_by = me, updated_at = now()
  where id = l.id returning * into l;
  return jsonb_build_object('id', l.id, 'version', l.version, 'state', l.state);
end $$;

-- Crew snapshot from the time clock (replaces the previous one); people the foreman unticked are left out.
create or replace function private.dl_snapshot(l public.daily_logs)
returns void language sql volatile security definer set search_path = '' as $$
  delete from public.daily_log_crew where log_id = l.id;
  insert into public.daily_log_crew (log_id, company_id, user_id, name, work, minutes, approved, shifts)
  select l.id, l.company_id, x.user_id, x.name, x.work, x.minutes, x.approved, least(x.shifts, 50)
    from private.dl_crew_live(l.company_id, l.project_ref, l.log_date) x
   where not (x.user_id = any (l.crew_off));
$$;

-- Inspection results on the log also go on the calendar event (owner answer 7): passed → done, failed → failed.
create or replace function private.dl_events_back(l public.daily_logs)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare x jsonb; p text; want text;
begin
  for x in select value from jsonb_array_elements(l.events) where value->>'kind' = 'inspection' and value->>'result' in ('passed', 'failed') and value ? 'id' loop
    p := 'projects/' || l.project_ref || '/events/' || (x->>'id');
    want := case x->>'result' when 'passed' then 'done' else 'failed' end;
    if exists (select 1 from public.hub_docs e where e.company_id = l.company_id and e.path = p and coalesce(e.data->>'status', '') <> want)
       and private.hub_can_write(l.company_id, p) then
      begin
        perform private.hub_apply(l.company_id, p, 'merge', jsonb_build_object('status', want, 'updatedAt', to_char(now() at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')),
                                  null, (select auth.uid()), private.dl_me(), 'web');
      exception when others then null;   -- a read-only Hub copy: the log still saves
      end;
    end if;
  end loop;
end $$;

create or replace function public.daily_log_submit(p_company uuid, p_ref text, p_date date, p_version int)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare l public.daily_logs;
begin
  perform private.dl_check(p_company, p_ref, p_date);
  select * into l from public.daily_logs where company_id = p_company and project_ref = p_ref and log_date = p_date for update;
  if l.id is null then raise exception 'Save the log first' using errcode = '22023'; end if;
  if l.state = 'signed_off' then raise exception 'This log is already signed off.' using errcode = '42501'; end if;
  if p_version is null or p_version <> l.version then raise exception 'changed by someone else since you read it (now version %)', l.version using errcode = 'PT409'; end if;
  update public.daily_logs set state = 'submitted', submitted_by = (select auth.uid()), submitted_name = private.dl_me(), submitted_at = now(),
         version = version + 1, updated_by = (select auth.uid()), updated_at = now()
   where id = l.id returning * into l;
  perform private.dl_snapshot(l);
  perform private.dl_events_back(l);
  return jsonb_build_object('id', l.id, 'version', l.version, 'state', l.state);
end $$;

-- Office sign-off: owner / admin / office only. Locks the log.
create or replace function public.daily_log_sign_off(p_company uuid, p_ref text, p_date date, p_version int)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare l public.daily_logs; w public.daily_log_weather;
begin
  perform private.dl_check(p_company, p_ref, p_date);
  if not private.is_manager(p_company) then raise exception 'Only the office or the owner can sign off a log.' using errcode = '42501'; end if;
  select * into l from public.daily_logs where company_id = p_company and project_ref = p_ref and log_date = p_date for update;
  if l.id is null then raise exception 'There is no log for that day yet' using errcode = '22023'; end if;
  if l.state = 'signed_off' then raise exception 'This log is already signed off.' using errcode = '42501'; end if;
  if p_version is null or p_version <> l.version then raise exception 'changed by someone else since you read it (now version %)', l.version using errcode = 'PT409'; end if;
  perform private.dl_snapshot(l);   -- the final crew list, with any hours the office fixed in Time Review
  perform private.dl_events_back(l);
  select * into w from public.daily_log_weather x where x.company_id = p_company and x.project_ref = p_ref and x.day = p_date and x.status = 'ok';
  update public.daily_logs set state = 'signed_off', signed_by = (select auth.uid()), signed_name = private.dl_me(), signed_at = now(),
         submitted_at = coalesce(submitted_at, now()), submitted_by = coalesce(submitted_by, (select auth.uid())), submitted_name = coalesce(submitted_name, private.dl_me()),
         weather = case when w.summary is not null then w.summary || jsonb_build_object('status', 'ok') else weather end,
         version = version + 1, updated_by = (select auth.uid()), updated_at = now()
   where id = l.id returning * into l;
  return jsonb_build_object('id', l.id, 'version', l.version, 'state', l.state,
                            'costs', coalesce((l.issue->>'costs')::boolean, false) and l.co_ref is null);
end $$;

-- A dated note on a signed-off log (field on the job or the office). Append-only.
create or replace function public.daily_log_note_add(p_company uuid, p_ref text, p_date date, p_body text, p_why text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare l public.daily_logs; b text; w text;
begin
  perform private.dl_check(p_company, p_ref, p_date);
  select * into l from public.daily_logs where company_id = p_company and project_ref = p_ref and log_date = p_date;
  if l.id is null or l.state <> 'signed_off' then raise exception 'Notes are for signed-off logs. Edit the log itself until then.' using errcode = '22023'; end if;
  b := private.dl_txt(to_jsonb(p_body), 2000, true, 'Note');
  w := private.dl_txt(to_jsonb(p_why), 300, false, 'Why');
  if b is null then raise exception 'Write the note' using errcode = '22023'; end if;
  if (select count(*) from public.daily_log_notes n where n.log_id = l.id) >= 200 then raise exception 'Too many notes on this log' using errcode = '54000'; end if;
  insert into public.daily_log_notes (log_id, company_id, body, why, author, author_name) values (l.id, p_company, b, w, (select auth.uid()), private.dl_me());
  return jsonb_build_object('ok', true);
end $$;

-- "Start a change-order record?" after sign-off (owner / admin / office): a change order with status Identified, the date,
-- the source and the delay note. No amount. Nothing is sent to anyone.
create or replace function public.daily_log_start_co(p_company uuid, p_ref text, p_date date)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare l public.daily_logs; nxt int; doc text; reason text; note text;
begin
  perform private.dl_check(p_company, p_ref, p_date);
  if not private.is_manager(p_company) then raise exception 'Only the office or the owner can start a change order.' using errcode = '42501'; end if;
  select * into l from public.daily_logs where company_id = p_company and project_ref = p_ref and log_date = p_date for update;
  if l.id is null or l.state <> 'signed_off' then raise exception 'Sign off the log first' using errcode = '22023'; end if;
  if not coalesce((l.issue->>'costs')::boolean, false) then raise exception 'This log has no delay marked "could cost time or money"' using errcode = '22023'; end if;
  if l.co_ref is not null then return jsonb_build_object('co', l.co_ref, 'existing', true); end if;
  select coalesce(max(floor(private.co_sort(d.data->>'number'))), 0)::int + 1 into nxt
    from public.hub_docs d where d.company_id = p_company and d.parent = 'projects/' || p_ref || '/changeOrders';
  doc := 'dl_' || to_char(p_date, 'YYYYMMDD');
  reason := case l.issue->>'reason' when 'weather' then 'Weather' when 'decision' then 'Waiting on owner/architect decision'
                 when 'inspection' then 'Waiting on inspection' when 'material' then 'Material late or wrong' when 'sub' then 'Sub no-show'
                 when 'access' then 'Access' else 'Other' end;
  note := 'Source: Daily log ' || private.dl_fdate(p_date) || '. ' || coalesce(l.issue->>'note', '')
          || E'\nCheck the contract for a notice deadline. Needs input: contract notice clause.';
  perform private.hub_apply(p_company, 'projects/' || p_ref || '/changeOrders/' || doc, 'set',
    jsonb_build_object('number', nxt::text, 'status', 'identified', 'description', left('Delay: ' || reason || coalesce(' — ' || nullif(l.issue->>'note', ''), ''), 200),
                       'identified', p_date::text, 'noticeDue', '', 'workDone', false, 'notes', left(note, 2000), 'source', 'Daily log ' || private.dl_fdate(p_date),
                       'createdAt', to_char(now() at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'), 'updatedAt', to_char(now() at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')),
    -1, (select auth.uid()), private.dl_me(), 'web');
  update public.daily_logs set co_ref = doc, version = version + 1, updated_at = now(), updated_by = (select auth.uid()) where id = l.id;
  return jsonb_build_object('co', doc, 'number', nxt::text);
end $$;

-- ======================================================================= lists and export
-- One row per job per day: Not started / Missing (crew on the clock, no log) / Draft / Submitted / Signed off.
-- p_ref null = all jobs (owner / admin / office only). At most 93 days.
create or replace function public.daily_log_list(p_company uuid, p_ref text, p_from date, p_to date)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if p_company is null or (p_ref is null and not private.is_manager(p_company)) or (p_ref is not null and not private.dl_on_project(p_company, p_ref)) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 93 then raise exception 'Pick up to 3 months' using errcode = '22023'; end if;
  return coalesce((
    with ent as (
      select e.project_ref ref, (e.clock_in at time zone 'America/Denver')::date d, count(distinct e.user_id)::int n
        from public.time_entries e
       where e.company_id = p_company and e.project_ref <> '_other' and (p_ref is null or e.project_ref = p_ref)
         and e.clock_in >= private.dl_day_start(p_from) and e.clock_in < private.dl_day_start(least(p_to, private.dl_today()) + 1)
       group by 1, 2
    ), lg as (
      select l.* from public.daily_logs l
       where l.company_id = p_company and (p_ref is null or l.project_ref = p_ref) and l.log_date between p_from and p_to
    ), k as (
      select ref, d from ent union select project_ref, log_date from lg
    )
    select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
             'project', k.ref, 'name', private.hub_project_name(p_company, k.ref), 'date', k.d,
             'state', coalesce(lg.state, 'missing'), 'version', lg.version,
             'people', coalesce(case when lg.state in ('submitted', 'signed_off') then (select count(*)::int from public.daily_log_crew c where c.log_id = lg.id) end, ent.n, 0),
             'issue', case when coalesce((lg.issue->>'any')::boolean, false) then true end,
             'costs', case when coalesce((lg.issue->>'costs')::boolean, false) then true end,
             'photos', cardinality(lg.photo_ids), 'by', coalesce(lg.signed_name, lg.submitted_name, lg.started_name),
             'co', lg.co_ref))
           order by k.d desc, private.hub_project_name(p_company, k.ref))
      from k left join lg on lg.project_ref = k.ref and lg.log_date = k.d left join ent on ent.ref = k.ref and ent.d = k.d
     where private.dl_project(p_company, k.ref)), '[]'::jsonb);
end $$;

-- Everything for the PDF of a date range (owner / admin / office): one log per day, with crew, weather and the notes.
create or replace function public.daily_log_export(p_company uuid, p_ref text, p_from date, p_to date)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if p_company is null or not private.is_manager(p_company) or not private.dl_project(p_company, p_ref) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 93 then raise exception 'Pick up to 3 months' using errcode = '22023'; end if;
  return jsonb_build_object('project', p_ref, 'name', private.hub_project_name(p_company, p_ref), 'from', p_from, 'to', p_to,
    'logs', coalesce((select jsonb_agg(private.dl_view(p_company, p_ref, l.log_date, l) order by l.log_date)
                        from public.daily_logs l where l.company_id = p_company and l.project_ref = p_ref and l.log_date between p_from and p_to), '[]'::jsonb));
end $$;

-- ======================================================================= client updates
create or replace function private.cu_row(u public.client_updates, staff boolean)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_strip_nulls(jsonb_build_object('id', u.id, 'project', u.project_ref, 'from', u.date_from, 'to', u.date_to, 'title', u.title, 'body', u.body,
    'photos', (select coalesce(jsonb_agg(i order by o), '[]'::jsonb) from unnest(u.photo_ids) with ordinality x(i, o)
                where exists (select 1 from public.hub_files f where f.company_id = u.company_id and f.id = i and f.stored and not f.money)),
    'state', case when staff then u.state end, 'ai', case when staff and u.ai_draft then true end, 'version', case when staff then u.version end,
    'writtenBy', case when staff then u.written_name end, 'publishedBy', case when staff then u.published_name end,
    'publishedAt', u.published_at, 'withdrawnBy', case when staff then u.withdrawn_name end, 'withdrawnAt', case when staff then u.withdrawn_at end,
    'updatedAt', case when staff then u.updated_at end))
$$;

-- Staff: managers see every update of the project; field staff on the job see published ones (read only).
create or replace function public.client_update_list(p_company uuid, p_ref text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare mgr boolean;
begin
  if p_company is null or not private.dl_on_project(p_company, p_ref) then raise exception 'Not allowed' using errcode = '42501'; end if;
  mgr := private.is_manager(p_company);
  return coalesce((select jsonb_agg(private.cu_row(u, true) order by coalesce(u.published_at, u.updated_at) desc)
                     from public.client_updates u
                    where u.company_id = p_company and u.project_ref = p_ref and (mgr or u.state = 'published')), '[]'::jsonb);
end $$;

-- Write or edit a draft (owner / admin / office). p_id null = new. p_ai: the text came straight from "Draft it for me".
create or replace function public.client_update_save(p_company uuid, p_ref text, p_id uuid, p_data jsonb, p_version int)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare u public.client_updates; t text; b text; f date; z date; ids text[]; ai boolean; k text;
begin
  if p_company is null or not private.is_manager(p_company) or not private.dl_project(p_company, p_ref) then
    raise exception 'Only the office or the owner can write client updates.' using errcode = '42501';
  end if;
  if p_data is null or jsonb_typeof(p_data) <> 'object' then raise exception 'Send the update as an object' using errcode = '22023'; end if;
  for k in select jsonb_object_keys(p_data) loop
    if k not in ('title', 'body', 'from', 'to', 'photos', 'ai') then raise exception 'Unknown part of an update: %', left(k, 40) using errcode = '22023'; end if;
  end loop;
  t := private.dl_txt(p_data->'title', 120, false, 'Title');
  b := private.dl_txt(p_data->'body', 4000, true, 'Update');
  if t is null or b is null then raise exception 'Write a title and the update' using errcode = '22023'; end if;
  begin f := (p_data->>'from')::date; z := (p_data->>'to')::date;
  exception when others then raise exception 'Pick the days this update covers' using errcode = '22023'; end;
  if f is null or z is null or z < f or z - f > 31 or z > private.dl_today() then raise exception 'Pick the days this update covers (up to a month, not in the future)' using errcode = '22023'; end if;
  if jsonb_typeof(coalesce(p_data->'photos', '[]')) <> 'array' then raise exception 'Pick photos of this project' using errcode = '22023'; end if;
  select coalesce(array_agg(v order by o), '{}') into ids from (select distinct on (v) v, o from jsonb_array_elements_text(coalesce(p_data->'photos', '[]')) with ordinality x(v, o) order by v, o) y;
  if cardinality(ids) > 12 then raise exception 'Up to 12 photos on an update' using errcode = '22023'; end if;
  if exists (select 1 from unnest(ids) i where not private.dl_photo_ok(p_company, p_ref, i, true)) then
    raise exception 'Pick photos of this project (not office-only files)' using errcode = '22023';
  end if;
  if jsonb_typeof(coalesce(p_data->'ai', 'false')) <> 'boolean' then raise exception 'bad AI flag' using errcode = '22023'; end if;
  ai := coalesce((p_data->>'ai')::boolean, false);
  if p_id is null then
    if (select count(*) from public.client_updates x where x.company_id = p_company and x.project_ref = p_ref) >= 2000 then
      raise exception 'Too many updates on this project' using errcode = '54000';
    end if;
    insert into public.client_updates (company_id, project_ref, date_from, date_to, title, body, photo_ids, ai_draft, written_by, written_name, updated_by)
    values (p_company, p_ref, f, z, t, b, ids, ai, (select auth.uid()), private.dl_me(), (select auth.uid())) returning * into u;
  else
    select * into u from public.client_updates x where x.id = p_id and x.company_id = p_company and x.project_ref = p_ref for update;
    if u.id is null then raise exception 'Not allowed' using errcode = '42501'; end if;
    if u.state <> 'draft' then raise exception 'A published update can''t be changed. Withdraw it and write a new one.' using errcode = '42501'; end if;
    if p_version is null or p_version <> u.version then raise exception 'changed by someone else since you read it (now version %)', u.version using errcode = 'PT409'; end if;
    -- "AI draft" stays only while the text is exactly what the assistant wrote
    update public.client_updates set title = t, body = b, date_from = f, date_to = z, photo_ids = ids,
           ai_draft = ai or (ai_draft and body = b and title = t), version = version + 1, updated_by = (select auth.uid()), updated_at = now()
     where id = u.id returning * into u;
  end if;
  return private.cu_row(u, true);
end $$;

create or replace function public.client_update_delete(p_company uuid, p_id uuid)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  if p_company is null or not private.is_manager(p_company) then raise exception 'Not allowed' using errcode = '42501'; end if;
  delete from public.client_updates where id = p_id and company_id = p_company and state = 'draft';
  if not found then raise exception 'Only drafts can be deleted' using errcode = '22023'; end if;
end $$;

-- Publish (owner / admin / office): the update shows in the client's portal (if their Updates screen is on). Publishing
-- approves the text, so the "AI draft" mark goes.
create or replace function public.client_update_publish(p_company uuid, p_id uuid, p_version int)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare u public.client_updates;
begin
  if p_company is null or not private.is_manager(p_company) then raise exception 'Only the office or the owner can publish to a client.' using errcode = '42501'; end if;
  select * into u from public.client_updates where id = p_id and company_id = p_company for update;
  if u.id is null then raise exception 'Not allowed' using errcode = '42501'; end if;
  if u.state <> 'draft' then raise exception 'Already published' using errcode = '22023'; end if;
  if p_version is null or p_version <> u.version then raise exception 'changed by someone else since you read it (now version %)', u.version using errcode = 'PT409'; end if;
  update public.client_updates set state = 'published', ai_draft = false, published_by = (select auth.uid()), published_name = private.dl_me(),
         published_at = now(), version = version + 1, updated_by = (select auth.uid()), updated_at = now()
   where id = u.id returning * into u;
  return private.cu_row(u, true);
end $$;

create or replace function public.client_update_withdraw(p_company uuid, p_id uuid)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare u public.client_updates;
begin
  if p_company is null or not private.is_manager(p_company) then raise exception 'Only the office or the owner can withdraw an update.' using errcode = '42501'; end if;
  select * into u from public.client_updates where id = p_id and company_id = p_company for update;
  if u.id is null then raise exception 'Not allowed' using errcode = '42501'; end if;
  if u.state <> 'published' then raise exception 'Only a published update can be withdrawn' using errcode = '22023'; end if;
  update public.client_updates set state = 'withdrawn', withdrawn_by = (select auth.uid()), withdrawn_name = private.dl_me(), withdrawn_at = now(),
         version = version + 1, updated_by = (select auth.uid()), updated_at = now()
   where id = u.id returning * into u;
  return private.cu_row(u, true);
end $$;

-- What "Draft it for me" may send to the assistant (owner / admin / office): per submitted or signed-off day, the work
-- text, the weather in words, inspection and delivery results. Never crew names or hours, subs, visitors, delay notes,
-- anything about money, or photos. (The assistant function masks C3 numbers again before anything leaves.)
create or replace function public.client_update_source(p_company uuid, p_ref text, p_from date, p_to date)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if p_company is null or not private.is_manager(p_company) or not private.dl_project(p_company, p_ref) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 31 then raise exception 'Pick up to a month' using errcode = '22023'; end if;
  return jsonb_build_object('project', private.hub_project_name(p_company, p_ref),
    'days', coalesce((select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('date', l.log_date, 'work', nullif(l.work_text, ''), 'phase', l.phase,
              'weather', coalesce(l.weather->>'cond', w.summary->>'cond'),
              'events', (select jsonb_agg(jsonb_build_object('kind', e->>'kind', 'title', e->>'title', 'result', e->>'result'))
                           from jsonb_array_elements(l.events) e where e->>'result' in ('passed', 'arrived'))))
              order by l.log_date)
         from public.daily_logs l left join public.daily_log_weather w on w.company_id = l.company_id and w.project_ref = l.project_ref and w.day = l.log_date and w.status = 'ok'
        where l.company_id = p_company and l.project_ref = p_ref and l.log_date between p_from and p_to and l.state <> 'draft'), '[]'::jsonb));
end $$;

-- ---------- portals: the "Updates" screen ----------
-- A portal person on a project with the Updates screen switched on (client / architect / other portals; never a sub).
create or replace function private.cu_portal_rows(p_portal uuid, p_project uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_ref text; v_cid uuid; v_kind text;
begin
  select p.hub_ref, p.company_id into v_ref, v_cid from public.projects p
    join public.portal_projects pp on pp.project_id = p.id and pp.portal_id = p_portal where p.id = p_project;
  if v_ref is null then return '[]'::jsonb; end if;
  select c.kind into v_kind from public.portals po join public.contacts c on c.id = po.contact_id where po.id = p_portal and po.company_id = v_cid;
  if v_kind is null or v_kind = 'sub' then return '[]'::jsonb; end if;
  if not exists (select 1 from public.portal_screens s where s.portal_id = p_portal and s.screen = 'updates') then return '[]'::jsonb; end if;
  return coalesce((select jsonb_agg(private.cu_row(u, false) order by u.published_at desc)
                     from public.client_updates u where u.company_id = v_cid and u.project_ref = v_ref and u.state = 'published'), '[]'::jsonb);
end $$;

create or replace function public.client_updates_portal(p_company uuid, p_ref text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v uuid := private.my_portal(p_company); v_project uuid;
begin
  if v is null or p_ref is null then return '[]'::jsonb; end if;
  select p.id into v_project from public.projects p
    join public.portal_projects pp on pp.project_id = p.id and pp.portal_id = v
    join public.project_guests g on g.project_id = p.id and g.user_id = (select auth.uid()) and g.portal_id = v
   where p.company_id = p_company and p.hub_ref = p_ref;
  if v_project is null then return '[]'::jsonb; end if;
  return private.cu_portal_rows(v, v_project);
end $$;

-- "Open as them" (owner / admin / office, read only): exactly what that person gets.
create or replace function public.client_updates_portal_as(p_portal uuid, p_ref text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_company uuid := private.portal_manage(p_portal); v_project uuid;
begin
  select p.id into v_project from public.projects p join public.portal_projects pp on pp.project_id = p.id and pp.portal_id = p_portal
   where p.company_id = v_company and p.hub_ref = p_ref;
  if v_project is null then return '[]'::jsonb; end if;
  return private.cu_portal_rows(p_portal, v_project);
end $$;

-- The screen list gains "updates" (after Site Photos); subs never get it.
create or replace function private.portal_screen_list()
returns text[] language sql immutable set search_path = '' as $$
  select array['overview', 'calendar', 'schedule', 'punch', 'rfis', 'photos', 'updates', 'documents', 'closeout',
               'changes', 'draws', 'invoices', 'estimates', 'budget']
$$;
create or replace function private.portal_kind_ok(p_kind text, p_screen text)
returns boolean language sql immutable set search_path = '' as $$
  select not (p_kind = 'sub' and p_screen in ('draws', 'estimates', 'budget', 'updates'))
$$;
-- (0024's body; one more screen means up to 14)
create or replace function public.portal_save_screens(p_portal uuid, p_screens jsonb)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  v_company uuid := private.portal_manage(p_portal); v_kind text; sc jsonb; v_screen text; v_mode text; v_fields text[]; v_pick text[];
  v_done text[] := '{}';
begin
  select c.kind into v_kind from public.portals p join public.contacts c on c.id = p.contact_id where p.id = p_portal;
  if p_screens is null or jsonb_typeof(p_screens) <> 'array' or jsonb_array_length(p_screens) > 14 then raise exception 'Choose their screens' using errcode = '22023'; end if;
  for sc in select value from jsonb_array_elements(p_screens) loop
    if jsonb_typeof(sc) <> 'object' then raise exception 'Choose their screens' using errcode = '22023'; end if;
    v_screen := sc->>'screen'; v_mode := coalesce(sc->>'mode', 'all');
    if v_screen is null or not (v_screen = any (private.portal_screen_list())) then raise exception 'Unknown screen' using errcode = '22023'; end if;
    if v_screen = any (v_done) then raise exception 'A screen is listed twice' using errcode = '22023'; end if;
    if not private.portal_kind_ok(v_kind, v_screen) then raise exception 'Subs never see draws, estimates, the budget or client updates' using errcode = '22023'; end if;
    if v_mode not in ('all', 'open', 'mine', 'pick') then raise exception 'Choose which items' using errcode = '22023'; end if;
    if v_mode = 'mine' and not private.hub_tag_page(coalesce(private.portal_page(v_screen), '')) then raise exception 'That choice doesn''t apply to this screen' using errcode = '22023'; end if;
    if v_mode <> 'all' and v_screen in ('overview', 'estimates', 'budget', 'updates') then raise exception 'This screen is shared as a whole' using errcode = '22023'; end if;
    select coalesce(array_agg(distinct x), '{}') into v_fields
      from jsonb_array_elements_text(case when jsonb_typeof(sc->'fields') = 'array' then sc->'fields' else '[]'::jsonb end) x;
    if cardinality(v_fields) > 10 or not private.portal_fields_ok(v_screen, v_fields) then raise exception 'That detail can''t be shared' using errcode = '22023'; end if;
    select coalesce(array_agg(distinct x), '{}') into v_pick
      from jsonb_array_elements_text(case when v_mode = 'pick' and jsonb_typeof(sc->'pick') = 'array' then sc->'pick' else '[]'::jsonb end) x;
    if cardinality(v_pick) > 500 or exists (select 1 from unnest(v_pick) x where x !~ '^[A-Za-z0-9_.~:@+-]{1,200}$') then
      raise exception 'Those items can''t be shared' using errcode = '22023';
    end if;
    insert into public.portal_screens (portal_id, company_id, screen, mode, fields, pick, updated_by, updated_at)
    values (p_portal, v_company, v_screen, v_mode, v_fields, v_pick, (select auth.uid()), now())
    on conflict (portal_id, screen) do update set mode = excluded.mode, fields = excluded.fields, pick = excluded.pick,
      updated_by = excluded.updated_by, updated_at = now();
    v_done := v_done || v_screen;
  end loop;
  delete from public.portal_screens where portal_id = p_portal and not (screen = any (v_done));
  update public.portals set updated_by = (select auth.uid()), updated_at = now() where id = p_portal;
  perform private.portal_sync(p_portal);
end $$;

-- Guests' file rule (0022's body) plus: a photo on a PUBLISHED update of a project the person's portal has, with the
-- Updates screen on (never a sub portal, never a money file).
create or replace function private.hub_guest_file_ok(p_company uuid, p_file text)
returns boolean language sql stable security definer set search_path = '' as $$
  select p_file ~ '^[0-9a-f]{32}$'
     and exists (select 1 from public.hub_files hf where hf.company_id = p_company and hf.id = p_file and hf.stored)
     and (
       (not exists (select 1 from public.hub_files hf where hf.company_id = p_company and hf.id = p_file and hf.money)
        and (exists (select 1 from public.hub_files mf join public.project_guests g on g.company_id = mf.company_id and g.user_id = mf.created_by
                      where mf.company_id = p_company and mf.id = p_file and mf.created_by = (select auth.uid()))
             or exists (select 1 from public.view_shares s
                         where s.company_id = p_company and s.page in ('hub-punch', 'hub-photos', 'hub-documents', 'hub-rfis', 'hub-closeout')
                           and ('photos' = any (s.fields) or 'files' = any (s.fields))
                           and private.share_is_mine(s)
                           and exists (select 1 from jsonb_array_elements(private.hub_share_rows(s, (select auth.uid()))) r,
                                                     jsonb_array_elements(coalesce(r->'files', '[]'::jsonb)) x
                                        where x->>'id' = p_file))
             or exists (select 1 from public.client_updates u
                          join public.projects p on p.company_id = u.company_id and p.hub_ref = u.project_ref
                          join public.project_guests g on g.project_id = p.id and g.user_id = (select auth.uid()) and g.portal_id is not null
                          join public.portal_projects pp on pp.portal_id = g.portal_id and pp.project_id = p.id
                          join public.portal_screens sc on sc.portal_id = g.portal_id and sc.screen = 'updates'
                          join public.portals po on po.id = g.portal_id and po.company_id = u.company_id
                          join public.contacts c on c.id = po.contact_id and c.kind <> 'sub'
                         where u.company_id = p_company and u.state = 'published' and p_file = any (u.photo_ids))))
       or exists (select 1 from public.view_shares s
                   where s.company_id = p_company and s.page = 'hub-invoices' and 'file' = any (s.fields)
                     and private.share_is_mine(s)
                     and exists (select 1 from jsonb_array_elements(private.hub_share_rows(s, (select auth.uid()))) r,
                                               jsonb_array_elements(coalesce(r->'files', '[]'::jsonb)) x
                                  where x->>'id' = p_file))
     )
$$;

-- ======================================================================= weather (the server job only)
-- Jobs to look up for one day: a log or crew on the clock that day, a job-site pin, and no final answer yet. The pin goes
-- out rounded to 2 decimals (about 1 km). Nothing else about the job (no name, address or people).
create or replace function public.daily_log_weather_todo(p_day date)
returns table (company_id uuid, project_ref text, day date, lat numeric, lng numeric)
language sql stable security definer set search_path = '' as $$
  with j as (
    select l.company_id, l.project_ref from public.daily_logs l where l.log_date = p_day
    union
    select e.company_id, e.project_ref from public.time_entries e
     where e.project_ref <> '_other' and e.clock_in >= private.dl_day_start(p_day) and e.clock_in < private.dl_day_start(p_day + 1)
  )
  select j.company_id, j.project_ref, p_day, round(s.lat::numeric, 2), round(s.lng::numeric, 2)
    from j join public.job_sites s on s.company_id = j.company_id and s.project_ref = j.project_ref
   where private.dl_ref_ok(j.project_ref)
     and not exists (select 1 from public.daily_log_weather w where w.company_id = j.company_id and w.project_ref = j.project_ref
                      and w.day = p_day and w.status in ('ok', 'unavailable'))
   order by 1, 2
   limit 500
$$;

-- Store the summary (or a miss: retried once the next evening, then "Weather not available").
create or replace function public.daily_log_weather_put(p_company uuid, p_ref text, p_day date, p_summary jsonb)
returns text language plpgsql volatile security definer set search_path = '' as $$
declare s jsonb; k text; n int; st text;
begin
  if not private.dl_ref_ok(p_ref) or p_day is null then raise exception 'bad job or day' using errcode = '22023'; end if;
  if p_summary is not null then
    if jsonb_typeof(p_summary) <> 'object' then raise exception 'bad summary' using errcode = '22023'; end if;
    for k in select jsonb_object_keys(p_summary) loop
      if k not in ('cond', 'hi', 'lo', 'precip', 'wind', 'station', 'stationName', 'obs') then raise exception 'bad summary key %', left(k, 20) using errcode = '22023'; end if;
    end loop;
    if jsonb_typeof(coalesce(p_summary->'cond', '""')) <> 'string' or char_length(coalesce(p_summary->>'cond', '')) > 80
       or char_length(coalesce(p_summary->>'stationName', '')) > 120 or coalesce(p_summary->>'station', '') !~ '^[A-Z0-9]{0,12}$'
       or exists (select 1 from unnest(array['hi', 'lo', 'precip', 'wind', 'obs']) q
                   where p_summary ? q and jsonb_typeof(p_summary->q) <> 'null'
                     and (jsonb_typeof(p_summary->q) <> 'number' or (p_summary->>q)::numeric not between -100 and 1000)) then
      raise exception 'bad summary values' using errcode = '22023';
    end if;
    s := jsonb_strip_nulls(p_summary) || jsonb_build_object('fetchedAt', to_char(now() at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'));
    insert into public.daily_log_weather (company_id, project_ref, day, status, summary, tries, fetched_at)
    values (p_company, p_ref, p_day, 'ok', s, 1, now())
    on conflict (company_id, project_ref, day) do update set status = 'ok', summary = excluded.summary, tries = public.daily_log_weather.tries + 1, fetched_at = now()
      where public.daily_log_weather.status <> 'ok';
    return 'ok';
  end if;
  insert into public.daily_log_weather (company_id, project_ref, day, status, tries, fetched_at)
  values (p_company, p_ref, p_day, 'retry', 1, now())
  on conflict (company_id, project_ref, day) do update set tries = least(public.daily_log_weather.tries + 1, 10),
    status = case when public.daily_log_weather.tries + 1 >= 2 then 'unavailable' else 'retry' end, fetched_at = now()
    where public.daily_log_weather.status = 'retry'
  returning status into st;
  return coalesce(st, 'unchanged');
end $$;

-- ======================================================================= 4:30 pm reminder to the foreman
-- Weekdays (Denver), 4:30–6:00 pm: foremen with a phone set up for reminders who clocked in today on a job whose log for
-- today isn't submitted yet. One per foreman per day (the job named is the last one they clocked in on).
create or replace function private.push_claim_dl(at timestamptz)
returns table (endpoint text, p256dh text, auth text, lang text, project_name text, day date)
language plpgsql volatile security definer set search_path = '' as $$
declare loc timestamp := at at time zone 'America/Denver'; today date := (at at time zone 'America/Denver')::date;
begin
  if extract(dow from loc) not between 1 and 5 or loc::time < '16:30' or loc::time >= '18:00' then return; end if;
  delete from public.daily_log_reminders r where r.day < today - 30;
  return query
  with cand as (
    select distinct on (m.user_id) m.user_id, m.company_id, e.project_ref, e.project_name
      from public.company_members m
      join public.time_entries e on e.company_id = m.company_id and e.user_id = m.user_id
     where m.foreman
       and e.project_ref <> '_other' and e.clock_in >= private.dl_day_start(today) and e.clock_in < private.dl_day_start(today + 1)
       and exists (select 1 from public.push_subscriptions s where s.user_id = m.user_id)
       and not exists (select 1 from public.daily_logs l where l.company_id = m.company_id and l.project_ref = e.project_ref
                        and l.log_date = today and l.state in ('submitted', 'signed_off'))
       and not exists (select 1 from public.daily_log_reminders r where r.user_id = m.user_id and r.day = today)
     order by m.user_id, e.clock_in desc
  ), ins as (
    insert into public.daily_log_reminders (user_id, day, company_id, project_ref, sent_at)
    select cand.user_id, today, cand.company_id, cand.project_ref, at from cand
    on conflict do nothing
    returning daily_log_reminders.user_id
  ), used as (
    update public.push_subscriptions s set last_used_at = at where s.user_id in (select ins.user_id from ins) returning s.*
  )
  select u.endpoint, u.p256dh, u.auth, coalesce(p.lang, 'es'), left(coalesce(c.project_name, ''), 80), today
    from used u join cand c on c.user_id = u.user_id left join public.profiles p on p.id = u.user_id;
end $$;
create or replace function public.push_claim_daily_log()
returns table (endpoint text, p256dh text, auth text, lang text, project_name text, day date)
language sql volatile security definer set search_path = '' as $$ select * from private.push_claim_dl(now()) $$;

-- Is this database ready for daily logs (0042)? The website hides every daily-log screen until it answers.
create or replace function public.daily_logs_ready()
returns boolean language sql stable set search_path = '' as $$ select true $$;

-- ======================================================================= grants
revoke all on function private.dl_day_start(date), private.dl_today(), private.dl_ref_ok(text), private.dl_project(uuid, text),
  private.dl_on_project(uuid, text), private.dl_me(), private.dl_txt(jsonb, int, boolean, text), private.dl_is_eas(text),
  private.dl_photo_ok(uuid, text, text, boolean), private.dl_fdate(date), private.dl_lock(), private.dl_notes_lock(), private.cu_lock(),
  private.dl_crew_live(uuid, text, date), private.dl_view(uuid, text, date, public.daily_logs), private.dl_check(uuid, text, date),
  private.dl_clean(uuid, text, jsonb), private.dl_snapshot(public.daily_logs), private.dl_events_back(public.daily_logs),
  private.cu_row(public.client_updates, boolean), private.cu_portal_rows(uuid, uuid), private.push_claim_dl(timestamptz),
  private.portal_kind_ok(text, text)
  from public, anon, authenticated;
-- used by CHECK constraints (they run as the writer) and the read policies
grant execute on function private.dl_ref_ok(text), private.dl_on_project(uuid, text), private.portal_screen_list() to authenticated;
grant execute on function private.hub_guest_file_ok(uuid, text) to authenticated;
revoke all on function public.daily_log_get(uuid, text, date), public.daily_log_save(uuid, text, date, jsonb, int),
  public.daily_log_submit(uuid, text, date, int), public.daily_log_sign_off(uuid, text, date, int),
  public.daily_log_note_add(uuid, text, date, text, text), public.daily_log_start_co(uuid, text, date),
  public.daily_log_list(uuid, text, date, date), public.daily_log_export(uuid, text, date, date),
  public.client_update_list(uuid, text), public.client_update_save(uuid, text, uuid, jsonb, int), public.client_update_delete(uuid, uuid),
  public.client_update_publish(uuid, uuid, int), public.client_update_withdraw(uuid, uuid), public.client_update_source(uuid, text, date, date),
  public.client_updates_portal(uuid, text), public.client_updates_portal_as(uuid, text), public.portal_save_screens(uuid, jsonb),
  public.daily_logs_ready(), public.daily_log_weather_todo(date), public.daily_log_weather_put(uuid, text, date, jsonb),
  public.push_claim_daily_log()
  from public, anon, authenticated;
grant execute on function public.daily_log_get(uuid, text, date), public.daily_log_save(uuid, text, date, jsonb, int),
  public.daily_log_submit(uuid, text, date, int), public.daily_log_sign_off(uuid, text, date, int),
  public.daily_log_note_add(uuid, text, date, text, text), public.daily_log_start_co(uuid, text, date),
  public.daily_log_list(uuid, text, date, date), public.daily_log_export(uuid, text, date, date),
  public.client_update_list(uuid, text), public.client_update_save(uuid, text, uuid, jsonb, int), public.client_update_delete(uuid, uuid),
  public.client_update_publish(uuid, uuid, int), public.client_update_withdraw(uuid, uuid), public.client_update_source(uuid, text, date, date),
  public.client_updates_portal(uuid, text), public.client_updates_portal_as(uuid, text), public.portal_save_screens(uuid, jsonb),
  public.daily_logs_ready()
  to authenticated;
-- the weather job and the reminder sender (service key, inside Supabase only)
grant execute on function public.daily_log_weather_todo(date), public.daily_log_weather_put(uuid, text, date, jsonb),
  public.push_claim_daily_log() to service_role;
