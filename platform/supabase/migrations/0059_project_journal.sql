-- 0059: the project journal (owner OK 2026-12-23; plan docs/plans/project-journal.md; DATA-MAP §8ag).
--
-- Each day of a job fills itself in from what is already recorded: site photos, the time clock, passed inspections,
-- arrived deliveries, finished punch items and the weather. Nothing is copied or stored for that: public.journal_days
-- works the days out when the page opens. A client sees a day only after owner / admin / office approve it, and then sees
-- a frozen copy (public.project_journal): the exact text and photos the approver had on the screen.
--
--   * public.project_journal: approved ("shared"), "Don't share" ("held") and taken-back ("withdrawn") days. At most one
--     live row per job and day. A shared day can't be edited, only withdrawn; approving again withdraws the old copy and
--     adds a new one, so the record of what a client was shown stays.
--   * reads: staff on the job (private.dl_on_project, 0042). Approving, holding and taking back: managers only.
--   * clients and architects: approved days of their portal's projects, with the Updates screen on; never a sub.
--     They get the day, text, photos and weather. Never names, hours, notes, who approved, or that other days exist.
--   * photos: only that day's site photos, never a money or office-only file.
--   * private.hub_guest_file_ok: 0042's body plus one branch for photos of a shared day.
-- Safe to run once on a database with 0058. It adds one table and new functions and replaces that one function; no
-- existing row changes. The website hides the Journal until this has run (public.journal_ready).

create table public.project_journal (
  id              uuid primary key default gen_random_uuid(),
  company_id      uuid not null references public.companies (id) on delete cascade,
  project_ref     text not null check (private.dl_ref_ok(project_ref)),
  day             date not null check (day between '2020-01-01' and '2100-01-01'),
  state           text not null check (state in ('shared', 'held', 'withdrawn')),
  body            text not null default '' check (char_length(body) <= 1000),
  photo_ids       text[] not null default '{}' check (cardinality(photo_ids) <= 12),
  known_ids       text[] not null default '{}' check (cardinality(known_ids) <= 5000),   -- that day's photos when it was approved
  weather         jsonb check (weather is null or (jsonb_typeof(weather) = 'object' and pg_column_size(weather) <= 500)),
  set_by          uuid references auth.users (id) on delete set null,
  set_name        text check (char_length(set_name) <= 120),
  set_at          timestamptz not null default now(),
  withdrawn_by    uuid references auth.users (id) on delete set null,
  withdrawn_name  text check (char_length(withdrawn_name) <= 120),
  withdrawn_at    timestamptz,
  check (state = 'held' or char_length(btrim(body)) > 0),
  check ((state = 'withdrawn') = (withdrawn_at is not null))
);
create unique index project_journal_one_live on public.project_journal (company_id, project_ref, day) where state <> 'withdrawn';

create or replace function private.jn_lock()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    if old.state <> 'held' and exists (select 1 from public.companies c where c.id = old.company_id) then
      raise exception 'A day a client was shown stays on record. Take it back instead.' using errcode = '42501';
    end if;
    return old;
  end if;
  -- the only change a row ever gets: shared → withdrawn (and a deleted person's id going blank)
  if (to_jsonb(new) - array['state', 'withdrawn_by', 'withdrawn_name', 'withdrawn_at', 'set_by'])
       is distinct from (to_jsonb(old) - array['state', 'withdrawn_by', 'withdrawn_name', 'withdrawn_at', 'set_by'])
     or (new.set_by is distinct from old.set_by and new.set_by is not null)
     or (new.state is distinct from old.state and not (old.state = 'shared' and new.state = 'withdrawn'))
     or (old.state = 'withdrawn' and (new.withdrawn_name is distinct from old.withdrawn_name or new.withdrawn_at is distinct from old.withdrawn_at
                                      or (new.withdrawn_by is distinct from old.withdrawn_by and new.withdrawn_by is not null))) then
    raise exception 'A shared day can''t be changed. Take it back and share it again.' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger project_journal_lock before update or delete on public.project_journal for each row execute function private.jn_lock();

-- finding a day's photo record without opening every photo record of the job
create index hub_docs_photo_day on public.hub_docs (company_id, parent, (data->>'date')) where parent like 'projects/%/photos';

alter table public.project_journal enable row level security;
revoke all on public.project_journal from public, anon, authenticated;
grant select on public.project_journal to authenticated;
create policy project_journal_read on public.project_journal for select to authenticated using (private.is_manager(company_id));

-- ======================================================================= what happened on each day (worked out live)
create or replace function private.jn_facts(cid uuid, ref text, p_from date, p_to date)
returns table (day date, photos text[], work text[], crew int, passed text[], arrived text[], punch text[])
language sql stable security definer set search_path = '' as $$
  with days as (select g::date d, g::date::text t from generate_series(p_from::timestamp, p_to::timestamp, interval '1 day') g),
  ph as (
    select x.d, array_agg(x.id order by x.doc_id, x.o) ids from (
      select distinct on (y.d, y.id) y.d, y.id, y.doc_id, y.o from (
        select days.d, substr(t.v->>'f', 8) id, p.doc_id, t.o
          from days cross join lateral (   -- day by day through the index (offset 0), so other days' photos stay closed
                 select q.doc_id, case when jsonb_typeof(q.data->'thumbs') = 'array' then q.data->'thumbs' else '[]'::jsonb end thumbs from public.hub_docs q
                  where q.company_id = cid and q.parent = 'projects/' || ref || '/photos' and q.parent like 'projects/%/photos' and q.data->>'date' = days.t and not q.money offset 0) p,
               jsonb_array_elements(p.thumbs) with ordinality t(v, o)
         where coalesce(t.v->>'f', '') ~ '^/_blob/[0-9a-f]{32}$') y
      order by y.d, y.id, y.doc_id, y.o) x
      join public.hub_files f on f.company_id = cid and f.id = x.id and f.stored and not f.money and not f.office_only
     group by x.d),
  tm as (
    select (e.clock_in at time zone 'America/Denver')::date d, count(distinct e.user_id)::int crew,
           (select array_agg(distinct w) from unnest(array_agg(array_to_string(e.work, ','))) s, unnest(string_to_array(s, ',')) w where w <> '') work
      from public.time_entries e
     where e.company_id = cid and e.project_ref = ref and e.clock_in >= private.dl_day_start(p_from) and e.clock_in < private.dl_day_start(p_to + 1)
     group by 1),
  ev as (
    select days.d, e.data->>'type' kind, left(btrim(regexp_replace(coalesce(e.data->>'title', ''), '[[:cntrl:]]+', ' ', 'g')), 80) title, e.doc_id
      from public.hub_docs e join days on days.t = (case when e.data->>'type' = 'inspection' then coalesce(nullif(e.data->>'resultDate', ''), e.data->>'date') else e.data->>'date' end)
     where e.company_id = cid and e.parent = 'projects/' || ref || '/events' and not e.money
       and e.data->>'type' in ('inspection', 'delivery') and e.data->>'status' = 'done' and coalesce(e.data->>'stage', '') in ('', 'passed')),
  pu as (
    select days.d, array_agg(left(coalesce(nullif(btrim(x.data->>'title'), ''), '?'), 120) order by x.doc_id) titles
      from public.hub_docs x join days on days.t = left(coalesce(x.data->>'doneAt', ''), 10)
     where x.company_id = cid and x.parent = 'projects/' || ref || '/punch' and not x.money and x.data->>'status' = 'done'
     group by days.d)
  -- a foreman's daily log that was sent: the day shows, its words never go into the client's text
  select days.d, coalesce(ph.ids, '{}'), coalesce(tm.work, '{}'), coalesce(tm.crew, 0),
         coalesce((select array_agg(ev.title order by ev.doc_id) from ev where ev.d = days.d and ev.kind = 'inspection' and ev.title <> ''), '{}'),
         coalesce((select array_agg(ev.title order by ev.doc_id) from ev where ev.d = days.d and ev.kind = 'delivery' and ev.title <> ''), '{}'),
         coalesce(pu.titles, '{}')
    from days left join ph on ph.d = days.d left join tm on tm.d = days.d left join pu on pu.d = days.d
   where ph.ids is not null or tm.crew is not null or pu.titles is not null or exists (select 1 from ev where ev.d = days.d)
      or exists (select 1 from public.daily_logs l where l.company_id = cid and l.project_ref = ref and l.log_date = days.d and l.state <> 'draft')
$$;

create or replace function private.jn_and(a text[])
returns text language sql immutable set search_path = '' as $$
  select case cardinality(a) when 0 then '' when 1 then a[1]
              else array_to_string(a[1:cardinality(a) - 1], ', ') || ' and ' || a[cardinality(a)] end
$$;
-- "Framing and electrical work. Framing inspection passed. 2 punch items finished." Fixed wording only: never a crew
-- note, a name, a head count or a punch title. The approver reads it, and can change it, before a client does.
create or replace function private.jn_text(work text[], passed text[], arrived text[], punch int, photos int)
returns text language plpgsql immutable set search_path = '' as $$
declare w text[]; out text := ''; t text;
begin
  select coalesce(array_agg(l order by o), '{}') into w
    from unnest(array['framing', 'concrete', 'drywall', 'paint', 'plumbing', 'electrical', 'carpentry', 'demo', 'cleanup'],
                array['framing', 'concrete', 'drywall', 'painting', 'plumbing', 'electrical', 'carpentry', 'demolition', 'cleanup']) with ordinality x(k, l, o)
   where k = any (work);
  if cardinality(w) > 0 then t := private.jn_and(w); out := upper(left(t, 1)) || substr(t, 2) || ' work.'; end if;
  foreach t in array passed[1:4] loop
    if private.no_c3(t) then out := out || ' ' || rtrim(t, '. ') || case when t ~* 'inspection' then ' passed.' else ' inspection passed.' end; end if;
  end loop;
  foreach t in array arrived[1:4] loop
    if private.no_c3(t) then out := out || ' ' || rtrim(t, '. ') || ' arrived.'; end if;
  end loop;
  if punch > 0 then out := out || ' ' || punch || case when punch = 1 then ' punch item finished.' else ' punch items finished.' end; end if;
  out := btrim(out);
  if out = '' then out := case when photos > 0 then 'Site photos from this day.' else 'Work on site.' end; end if;
  return left(out, 1000);
end $$;

-- Which days have anything (as text, so a broken date in a record can never break the page). For "previous", "next" and
-- the waiting list; cheaper than jn_facts because it doesn't look at each photo.
create or replace function private.jn_keys(cid uuid, ref text)
returns setof text language sql stable security definer set search_path = '' as $$
  select k from (
    select p.data->>'date' k from public.hub_docs p
     where p.company_id = cid and p.parent = 'projects/' || ref || '/photos' and p.parent like 'projects/%/photos' and not p.money
       and case when jsonb_typeof(p.data->'thumbs') = 'array' then jsonb_array_length(p.data->'thumbs') else 0 end > 0
    union select (e.clock_in at time zone 'America/Denver')::date::text from public.time_entries e where e.company_id = cid and e.project_ref = ref
    union select left(x.data->>'doneAt', 10) from public.hub_docs x
     where x.company_id = cid and x.parent = 'projects/' || ref || '/punch' and not x.money and x.data->>'status' = 'done'
    union select case when v.data->>'type' = 'inspection' then coalesce(nullif(v.data->>'resultDate', ''), v.data->>'date') else v.data->>'date' end from public.hub_docs v
     where v.company_id = cid and v.parent = 'projects/' || ref || '/events' and not v.money and v.data->>'type' in ('inspection', 'delivery')
       and v.data->>'status' = 'done' and coalesce(v.data->>'stage', '') in ('', 'passed')
    union select l.log_date::text from public.daily_logs l where l.company_id = cid and l.project_ref = ref and l.state <> 'draft'
    union select j.day::text from public.project_journal j where j.company_id = cid and j.project_ref = ref and j.state <> 'withdrawn') q
  -- only real days (a record can say "2026-02-31")
  where k in (select g::date::text from generate_series('2020-01-01'::timestamp, private.dl_today()::timestamp, interval '1 day') g)
$$;

create or replace function private.jn_weather(cid uuid, ref text, d date)
returns jsonb language sql stable security definer set search_path = '' as $$
  select nullif(jsonb_strip_nulls(jsonb_build_object('cond', w.summary->'cond', 'hi', w.summary->'hi')), '{}'::jsonb)
    from public.daily_log_weather w where w.company_id = cid and w.project_ref = ref and w.day = d and w.status = 'ok'
$$;

-- Staff: the days of a range (a month's calendar at most), for anyone on the job. One day asked for = every photo and the
-- punch titles too. Managers also get which recent finished days wait for approval.
create or replace function public.journal_days(p_company uuid, p_ref text, p_from date, p_to date)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare mgr boolean; one boolean; t date := private.dl_today(); ks text[];
begin
  if p_company is null or not private.dl_on_project(p_company, p_ref) or not private.dl_project(p_company, p_ref) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 41 or p_from < '2020-01-01' or p_from > t + 41 then
    raise exception 'Pick up to six weeks' using errcode = '22023';
  end if;
  mgr := private.is_manager(p_company); one := p_from = p_to;
  select coalesce(array_agg(k), '{}') into ks from private.jn_keys(p_company, p_ref) k;
  return jsonb_build_object('project', p_ref, 'today', t, 'from', p_from, 'to', p_to, 'share', mgr,
    'days', coalesce((
      select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
          'day', q.d, 'count', cardinality(q.photos), 'photos', to_jsonb(case when one then q.photos[1:300] else q.photos[1:12] end),
          'text', private.jn_text(q.work, q.passed, q.arrived, cardinality(q.punch), cardinality(q.photos)),
          'weather', private.jn_weather(p_company, p_ref, q.d), 'punch', case when one and cardinality(q.punch) > 0 then to_jsonb(q.punch) end,
          'state', coalesce(j.state, 'waiting'), 'id', j.id,
          'shared', case when j.state = 'shared' then jsonb_build_object('body', j.body, 'photos', to_jsonb(j.photo_ids), 'by', j.set_name, 'at', j.set_at,
             -- photos that arrived after it was approved (not the ones the approver left out)
             'more', (select count(*) from unnest(q.photos) i where not (i = any (j.known_ids)))) end)) order by q.d)
        from (select coalesce(f.day, l.day) d, coalesce(f.photos, '{}') photos, coalesce(f.work, '{}') work, coalesce(f.passed, '{}') passed,
                     coalesce(f.arrived, '{}') arrived, coalesce(f.punch, '{}') punch
                from private.jn_facts(p_company, p_ref, p_from, least(p_to, t)) f
                full join (select j2.day from public.project_journal j2 where j2.company_id = p_company and j2.project_ref = p_ref
                             and j2.state <> 'withdrawn' and j2.day between p_from and p_to) l on l.day = f.day) q
        left join public.project_journal j on j.company_id = p_company and j.project_ref = p_ref and j.day = q.d and j.state <> 'withdrawn'), '[]'::jsonb),
    'prev', (select max(k) from unnest(ks) k where k < p_from::text),
    'next', (select min(k) from unnest(ks) k where k > p_to::text),
    'last', (select max(k) from unnest(ks) k),
    'waiting', case when mgr then (select coalesce(jsonb_agg(f.day order by f.day), '[]'::jsonb) from private.jn_facts(p_company, p_ref, t - 30, t - 1) f
        where not exists (select 1 from public.project_journal j where j.company_id = p_company and j.project_ref = p_ref and j.day = f.day and j.state <> 'withdrawn')) end);
end $$;

-- ======================================================================= approving (owner / admin / office)
create or replace function private.jn_begin(p_company uuid, p_ref text)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  if p_company is null or not private.is_manager(p_company) or not private.dl_project(p_company, p_ref) then
    raise exception 'Only the office or the owner can choose what a client sees.' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('journal:' || p_company::text || ':' || p_ref, 0));   -- one approval at a time per job
end $$;

-- p_days: [{day, body, photos, count, replaces}], 1 to 7 of them, all or nothing. body and photos are exactly what the approver
-- had on the screen; count is how many photos the day had there; replaces is the live row they saw for that day (null =
-- none). Another live row, or another number of photos, by now = conflict: they look again.
create or replace function public.journal_share(p_company uuid, p_ref text, p_days jsonb)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare x jsonb; d date; b text; ids text[]; live public.project_journal; k text; ok text[]; done jsonb := '[]'::jsonb; nid uuid;
begin
  perform private.jn_begin(p_company, p_ref);
  if p_days is null or jsonb_typeof(p_days) <> 'array' or jsonb_array_length(p_days) not between 1 and 7 then
    raise exception 'Pick 1 to 7 days' using errcode = '22023';
  end if;
  if (select count(*) from public.project_journal j where j.company_id = p_company and j.project_ref = p_ref) > 5000 then
    raise exception 'Too many journal days on this project' using errcode = '54000';
  end if;
  for x in select value from jsonb_array_elements(p_days) loop
    if jsonb_typeof(x) <> 'object' then raise exception 'Send each day as an object' using errcode = '22023'; end if;
    for k in select jsonb_object_keys(x) loop
      if k not in ('day', 'body', 'photos', 'count', 'replaces') then raise exception 'Unknown part of a day: %', left(k, 40) using errcode = '22023'; end if;
    end loop;
    begin d := (x->>'day')::date; exception when others then raise exception 'Pick a day' using errcode = '22023'; end;
    if d is null or d > private.dl_today() or d < '2020-01-01' then raise exception 'Pick a day that has happened' using errcode = '22023'; end if;
    b := private.dl_txt(x->'body', 1000, true, 'What was done');
    if b is null then raise exception 'Write what was done' using errcode = '22023'; end if;
    if jsonb_typeof(coalesce(x->'photos', '[]')) <> 'array' then raise exception 'Pick photos of that day' using errcode = '22023'; end if;
    select coalesce(array_agg(v order by o), '{}') into ids
      from (select distinct on (v) v, o from jsonb_array_elements_text(coalesce(x->'photos', '[]')) with ordinality z(v, o) order by v, o) y;
    if cardinality(ids) > 12 then raise exception 'Up to 12 photos a day' using errcode = '22023'; end if;
    select f.photos into ok from private.jn_facts(p_company, p_ref, d, d) f;
    ok := coalesce(ok, '{}');
    if not (ids <@ ok) then raise exception 'Pick photos of that day' using errcode = '22023'; end if;
    select * into live from public.project_journal j where j.company_id = p_company and j.project_ref = p_ref and j.day = d and j.state <> 'withdrawn' for update;
    if live.id::text is distinct from nullif(x->>'replaces', '') then
      raise exception 'Someone else changed % since you opened it. Look again.', to_char(d, 'FMMonth FMDD') using errcode = 'PT409';
    end if;
    if jsonb_typeof(x->'count') is distinct from 'number' or (x->>'count')::numeric <> cardinality(ok) then
      raise exception 'The photos of % changed since you opened it. Look again.', to_char(d, 'FMMonth FMDD') using errcode = 'PT409';
    end if;
    if live.state = 'held' then delete from public.project_journal where id = live.id;
    elsif live.state = 'shared' then
      update public.project_journal set state = 'withdrawn', withdrawn_by = (select auth.uid()), withdrawn_name = private.dl_me(), withdrawn_at = now() where id = live.id;
    end if;
    insert into public.project_journal (company_id, project_ref, day, state, body, photo_ids, known_ids, weather, set_by, set_name)
    values (p_company, p_ref, d, 'shared', b, ids, ok[1:5000], private.jn_weather(p_company, p_ref, d), (select auth.uid()), private.dl_me()) returning id into nid;
    done := done || jsonb_build_array(jsonb_build_object('day', d, 'id', nid));
  end loop;
  return done;
end $$;

-- Hide a day from the client: p_hold true = "Don't share" (stops asking), false = back to waiting (Undo, Take back).
create or replace function public.journal_unshare(p_company uuid, p_ref text, p_day date, p_replaces uuid, p_hold boolean)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare live public.project_journal; nid uuid;
begin
  perform private.jn_begin(p_company, p_ref);
  if p_day is null or p_day > private.dl_today() or p_day < '2020-01-01' then raise exception 'Pick a day that has happened' using errcode = '22023'; end if;
  select * into live from public.project_journal j where j.company_id = p_company and j.project_ref = p_ref and j.day = p_day and j.state <> 'withdrawn' for update;
  if live.id is distinct from p_replaces then
    raise exception 'Someone else changed % since you opened it. Look again.', to_char(p_day, 'FMMonth FMDD') using errcode = 'PT409';
  end if;
  if live.state = 'shared' then
    update public.project_journal set state = 'withdrawn', withdrawn_by = (select auth.uid()), withdrawn_name = private.dl_me(), withdrawn_at = now() where id = live.id;
  elsif live.state = 'held' then delete from public.project_journal where id = live.id;
  end if;
  if coalesce(p_hold, false) then
    insert into public.project_journal (company_id, project_ref, day, state, set_by, set_name)
    values (p_company, p_ref, p_day, 'held', (select auth.uid()), private.dl_me()) returning id into nid;
  end if;
  return jsonb_build_object('day', p_day, 'id', nid);
end $$;

-- ======================================================================= portals (the Updates screen; 0042's rules)
create or replace function private.jn_portal_rows(p_portal uuid, p_project uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_ref text; v_cid uuid; v_kind text;
begin
  select p.hub_ref, p.company_id into v_ref, v_cid from public.projects p
    join public.portal_projects pp on pp.project_id = p.id and pp.portal_id = p_portal where p.id = p_project;
  if v_ref is null then return '[]'::jsonb; end if;
  select c.kind into v_kind from public.portals po join public.contacts c on c.id = po.contact_id where po.id = p_portal and po.company_id = v_cid;
  if v_kind is null or v_kind = 'sub' then return '[]'::jsonb; end if;
  if not exists (select 1 from public.portal_screens s where s.portal_id = p_portal and s.screen = 'updates') then return '[]'::jsonb; end if;
  return coalesce((select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('day', j.day, 'text', j.body, 'weather', j.weather,
             'photos', (select coalesce(jsonb_agg(i order by o), '[]'::jsonb) from unnest(j.photo_ids) with ordinality z(i, o)
                         where exists (select 1 from public.hub_files f where f.company_id = v_cid and f.id = i and f.stored and not f.money and not f.office_only)))) order by j.day)
      from (select * from public.project_journal k where k.company_id = v_cid and k.project_ref = v_ref and k.state = 'shared' order by k.day desc limit 1500) j), '[]'::jsonb);
end $$;

create or replace function public.journal_portal(p_company uuid, p_ref text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v uuid := private.my_portal(p_company); v_project uuid;
begin
  if v is null or p_ref is null then return '[]'::jsonb; end if;
  select p.id into v_project from public.projects p
    join public.portal_projects pp on pp.project_id = p.id and pp.portal_id = v
    join public.project_guests g on g.project_id = p.id and g.user_id = (select auth.uid()) and g.portal_id = v
   where p.company_id = p_company and p.hub_ref = p_ref;
  if v_project is null then return '[]'::jsonb; end if;
  return private.jn_portal_rows(v, v_project);
end $$;

-- "Open as them" (owner / admin / office, read only): exactly what that person gets.
create or replace function public.journal_portal_as(p_portal uuid, p_ref text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_company uuid := private.portal_manage(p_portal); v_project uuid;
begin
  select p.id into v_project from public.projects p join public.portal_projects pp on pp.project_id = p.id and pp.portal_id = p_portal
   where p.company_id = v_company and p.hub_ref = p_ref;
  if v_project is null then return '[]'::jsonb; end if;
  return private.jn_portal_rows(p_portal, v_project);
end $$;

-- Guests' file rule: 0042's body plus the photos of a SHARED journal day (the same people, the same Updates screen).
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
                         where u.company_id = p_company and u.state = 'published' and p_file = any (u.photo_ids))
             or exists (select 1 from public.project_journal u
                          join public.projects p on p.company_id = u.company_id and p.hub_ref = u.project_ref
                          join public.project_guests g on g.project_id = p.id and g.user_id = (select auth.uid()) and g.portal_id is not null
                          join public.portal_projects pp on pp.portal_id = g.portal_id and pp.project_id = p.id
                          join public.portal_screens sc on sc.portal_id = g.portal_id and sc.screen = 'updates'
                          join public.portals po on po.id = g.portal_id and po.company_id = u.company_id
                          join public.contacts c on c.id = po.contact_id and c.kind <> 'sub'
                         where u.company_id = p_company and u.state = 'shared' and p_file = any (u.photo_ids))))
       or exists (select 1 from public.view_shares s
                   where s.company_id = p_company and s.page = 'hub-invoices' and 'file' = any (s.fields)
                     and private.share_is_mine(s)
                     and exists (select 1 from jsonb_array_elements(private.hub_share_rows(s, (select auth.uid()))) r,
                                               jsonb_array_elements(coalesce(r->'files', '[]'::jsonb)) x
                                  where x->>'id' = p_file))
     )
$$;

create or replace function public.journal_ready()
returns boolean language sql stable set search_path = '' as $$ select true $$;

-- ======================================================================= grants
revoke all on function private.jn_lock(), private.jn_facts(uuid, text, date, date), private.jn_and(text[]), private.jn_text(text[], text[], text[], int, int),
  private.jn_keys(uuid, text), private.jn_weather(uuid, text, date), private.jn_begin(uuid, text), private.jn_portal_rows(uuid, uuid)
  from public, anon, authenticated;
revoke all on function public.journal_days(uuid, text, date, date), public.journal_share(uuid, text, jsonb),
  public.journal_unshare(uuid, text, date, uuid, boolean), public.journal_portal(uuid, text), public.journal_portal_as(uuid, text), public.journal_ready()
  from public, anon, authenticated;
grant execute on function public.journal_days(uuid, text, date, date), public.journal_share(uuid, text, jsonb),
  public.journal_unshare(uuid, text, date, uuid, boolean), public.journal_portal(uuid, text), public.journal_portal_as(uuid, text), public.journal_ready()
  to authenticated;
