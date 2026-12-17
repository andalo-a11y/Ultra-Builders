-- 0057 Event invites: people on a calendar event get an email when they are added, when the event moves, is cancelled or
-- they are taken off, and reminders (5 pm the day before; 7 am on the day, or 1 hour before when the event has a start
-- time). Owner request and answers 2026-12-17; plan docs/plans/event-invites.md; data rows approved 2026-12-17.
--
-- * The event record (hub_docs projects/<p>/events/<e>) carries attendees[] = {kind: staff|sub, ref, name}. No email or
--   phone is stored on the event: the address is looked up when the email is sent (staff: profiles.email of a member of
--   the company; sub: the first email on the Subcontractors card subs/<ref>).
-- * A trigger on hub_docs compares the event before and after each save and queues rows in public.event_notices.
-- * The server function `event-notices` (supabase/functions/event-notices) runs every 5 minutes: it claims due rows with
--   public.event_notices_claim (service role only), sends them through Resend, and reports back with
--   public.event_notices_done. Nobody writes event_notices from the browser; owner / admin / office can read it.
-- * Limits: 5 emails per person per event per day, 300 per company per day; rows are kept 90 days.
-- * "No event emails": company_members.no_event_emails for staff, noEventEmails on a sub's card.

alter table public.company_members add column if not exists no_event_emails boolean not null default false;

create table if not exists public.event_notices (
  id             bigint generated always as identity primary key,
  company_id     uuid not null references public.companies (id) on delete cascade,
  event_path     text not null,
  recipient_kind text not null check (recipient_kind in ('staff', 'sub')),
  recipient_ref  text not null check (recipient_ref ~ '^[A-Za-z0-9_.~:@+-]{1,200}$'),
  recipient_name text not null default '' check (char_length(recipient_name) <= 200),
  kind           text not null check (kind in ('added', 'changed', 'removed', 'cancelled', 'day_before', 'morning', 'hour_before')),
  send_at        timestamptz not null,
  status         text not null default 'queued' check (status in ('queued', 'sending', 'sent', 'skipped', 'failed')),
  attempts       int not null default 0,
  sent_at        timestamptz,
  error          text check (char_length(error) <= 300),
  snap           jsonb,   -- cancelled / removed: the event's title, date and time when it went (the event may be deleted)
  created_at     timestamptz not null default now()
);
create index if not exists event_notices_due on public.event_notices (send_at) where status = 'queued';
create index if not exists event_notices_person on public.event_notices (company_id, event_path, recipient_kind, recipient_ref);
alter table public.event_notices enable row level security;
revoke all on public.event_notices from anon, authenticated;
grant select on public.event_notices to authenticated;
drop policy if exists event_notices_read on public.event_notices;
create policy event_notices_read on public.event_notices for select to authenticated using (private.is_manager(company_id));

-- ---------- helpers ----------
-- the people on an event (at most 30, known kinds, safe refs), one row each
create or replace function private.ev_people(j jsonb)
returns table (kind text, ref text, name text) language sql immutable set search_path = '' as $$
  select distinct on (a->>'kind', a->>'ref') a->>'kind', a->>'ref', left(coalesce(a->>'name', ''), 200)
  from jsonb_array_elements(case when jsonb_typeof(j->'attendees') = 'array' then j->'attendees' else '[]'::jsonb end) with ordinality x(a, i)
  where jsonb_typeof(a) = 'object' and a->>'kind' in ('staff', 'sub') and coalesce(a->>'ref', '') ~ '^[A-Za-z0-9_.~:@+-]{1,200}$' and i <= 30
$$;

-- when the event starts (Denver time); null when the date isn't a real date
create or replace function private.ev_start(j jsonb)
returns timestamptz language plpgsql stable set search_path = '' as $$
declare d date; t time;
begin
  if j is null or coalesce(j->>'date', '') !~ '^\d{4}-\d{2}-\d{2}$' then return null; end if;
  begin d := (j->>'date')::date; exception when others then return null; end;
  if coalesce(j->>'time', '') ~ '^\d{2}:\d{2}$' then begin t := (j->>'time')::time; exception when others then t := null; end; end if;
  return (d + coalesce(t, time '00:00')) at time zone 'America/Denver';
end $$;

-- an event that still happens (not cancelled, done or failed) on a real date, today or later in Denver
create or replace function private.ev_live(j jsonb)
returns boolean language sql stable set search_path = '' as $$
  select j is not null and coalesce(j->>'status', 'scheduled') not in ('cancelled', 'done', 'failed')
    and private.ev_start(j) is not null and (j->>'date')::date >= (now() at time zone 'America/Denver')::date
$$;

-- the reminders for one person (only those still in the future)
create or replace function private.ev_plan(cid uuid, p text, k text, r text, nm text, j jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare d date := (j->>'date')::date; timed boolean := coalesce(j->>'time', '') ~ '^\d{2}:\d{2}$'; s timestamptz := private.ev_start(j);
begin
  insert into public.event_notices (company_id, event_path, recipient_kind, recipient_ref, recipient_name, kind, send_at)
  select cid, p, k, r, nm, x.kind, x.at from (values
    ('day_before', ((d - 1) + time '17:00') at time zone 'America/Denver'),
    (case when timed then 'hour_before' else 'morning' end, case when timed then s - interval '1 hour' else (d + time '07:00') at time zone 'America/Denver' end)
  ) x(kind, at) where x.at > now() + interval '5 minutes';
end $$;

-- the unsent rows of one person on one event (all, or only reminders and "changed")
create or replace function private.ev_drop(cid uuid, p text, k text, r text, only_later boolean)
returns void language sql security definer set search_path = '' as $$
  delete from public.event_notices where company_id = cid and event_path = p and recipient_kind = k and recipient_ref = r
    and status = 'queued' and (not only_later or kind in ('changed', 'day_before', 'morning', 'hour_before'))
$$;

create or replace function private.ev_told(cid uuid, p text, k text, r text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.event_notices where company_id = cid and event_path = p and recipient_kind = k
                   and recipient_ref = r and status in ('sent', 'sending') and kind in ('added', 'changed'))
$$;

-- ---------- the trigger: what changed for whom ----------
create or replace function private.event_notices_sync()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  o jsonb := case when tg_op = 'INSERT' then null else old.data end;
  n jsonb := case when tg_op = 'DELETE' then null else new.data end;
  p text := case when tg_op = 'DELETE' then old.path else new.path end;
  cid uuid := case when tg_op = 'DELETE' then old.company_id else new.company_id end;
  par text := case when tg_op = 'DELETE' then old.parent else new.parent end;
  was boolean; now_live boolean; moved boolean; x record;
begin
  if par !~ '^projects/[A-Za-z0-9_.~:@+-]{1,200}/events$' then return null; end if;
  was := private.ev_live(o); now_live := private.ev_live(n);
  moved := coalesce(o->>'date', '') <> coalesce(n->>'date', '') or coalesce(o->>'time', '') <> coalesce(n->>'time', '');
  for x in
    select coalesce(a.kind, b.kind) kind, coalesce(a.ref, b.ref) ref, coalesce(b.name, a.name) nm, a.ref is not null in_old, b.ref is not null in_new
    from private.ev_people(o) a full join private.ev_people(n) b on a.kind = b.kind and a.ref = b.ref
  loop
    if x.in_new and now_live and (not x.in_old or not was) then
      -- added (or the event came back from cancelled): "you've been added" in a minute (quick edits fold into it)
      perform private.ev_drop(cid, p, x.kind, x.ref, false);
      insert into public.event_notices (company_id, event_path, recipient_kind, recipient_ref, recipient_name, kind, send_at)
        values (cid, p, x.kind, x.ref, x.nm, case when private.ev_told(cid, p, x.kind, x.ref) then 'changed' else 'added' end, now() + interval '1 minute');
      perform private.ev_plan(cid, p, x.kind, x.ref, x.nm, n);
    elsif x.in_new and now_live and moved then
      -- the date or time moved: new reminders; "changed" only to someone who was already told (else the pending
      -- "added" carries the new time, since the email reads the event when it is sent)
      perform private.ev_drop(cid, p, x.kind, x.ref, true);
      if private.ev_told(cid, p, x.kind, x.ref) then
        insert into public.event_notices (company_id, event_path, recipient_kind, recipient_ref, recipient_name, kind, send_at)
          values (cid, p, x.kind, x.ref, x.nm, 'changed', now() + interval '2 minutes');
      end if;
      perform private.ev_plan(cid, p, x.kind, x.ref, x.nm, n);
    elsif x.in_old and was and (not x.in_new or not now_live) then
      -- taken off, or the event was cancelled / deleted / marked done: nothing more is sent, except a short note to
      -- someone who had been told about it (and only while the event is still ahead)
      perform private.ev_drop(cid, p, x.kind, x.ref, false);
      -- (an event whose date was only moved into the past is not cancelled: its reminders stop, nobody is emailed)
      if private.ev_told(cid, p, x.kind, x.ref) and coalesce(n->>'status', '') not in ('done', 'failed')
         and (not x.in_new or n is null or n->>'status' = 'cancelled') then
        insert into public.event_notices (company_id, event_path, recipient_kind, recipient_ref, recipient_name, kind, send_at, snap)
          values (cid, p, x.kind, x.ref, x.nm, case when x.in_new or n is null or n->>'status' = 'cancelled' then 'cancelled' else 'removed' end,
                  now() + interval '1 minute', jsonb_build_object('title', left(o->>'title', 200), 'date', o->>'date', 'time', o->>'time', 'location', left(o->>'location', 200)));
      end if;
    end if;
  end loop;
  return null;
end $$;

drop trigger if exists hub_docs_event_notices on public.hub_docs;
create trigger hub_docs_event_notices after insert or update or delete on public.hub_docs
  for each row execute function private.event_notices_sync();

-- ---------- the sender's side (service role only) ----------
-- Claims up to p_limit due rows and returns what each email needs. Rows that can't be sent are closed here with a
-- reason (no email on file, opted out, the event is gone or over, a reminder more than 3 hours late, a limit reached).
create or replace function public.event_notices_claim(p_limit int default 50)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare r record; ev jsonb; pr jsonb; addr text; why text; out jsonb := '[]'::jsonb; today date := (now() at time zone 'America/Denver')::date;
begin
  delete from public.event_notices where created_at < now() - interval '90 days';
  update public.event_notices set status = case when attempts >= 3 then 'failed' else 'queued' end, error = coalesce(error, 'timed out')
    where status = 'sending' and coalesce(sent_at, send_at) < now() - interval '15 minutes';   -- claimed 15+ min ago (sent_at = claim time)
  for r in
    select n.*, c.name company_name from public.event_notices n join public.companies c on c.id = n.company_id
    where n.status = 'queued' and n.send_at <= now() order by n.send_at limit greatest(1, least(coalesce(p_limit, 50), 200))
    for update of n skip locked
  loop
    why := null; addr := null;
    select d.data into ev from public.hub_docs d where d.company_id = r.company_id and d.path = r.event_path;
    if r.kind in ('cancelled', 'removed') then ev := coalesce(r.snap, ev); end if;
    if r.kind not in ('cancelled', 'removed') and not private.ev_live(ev) then why := 'event no longer ahead';
    elsif r.kind in ('day_before', 'morning', 'hour_before') and r.send_at < now() - interval '3 hours' then why := 'too late';
    elsif r.kind not in ('cancelled', 'removed') and not exists (select 1 from private.ev_people(ev) a where a.kind = r.recipient_kind and a.ref = r.recipient_ref) then why := 'no longer on the event';
    end if;
    if why is null then
      if r.recipient_kind = 'staff' then
        select pf.email into addr from public.company_members m join public.profiles pf on pf.id = m.user_id
          where m.company_id = r.company_id and m.user_id::text = r.recipient_ref and not m.no_event_emails;
      else
        select case when coalesce((s.data->>'noEventEmails')::boolean, false) then null else s.data->'emails'->0->>'address' end into addr
          from public.hub_docs s where s.company_id = r.company_id and s.path = 'subs/' || r.recipient_ref;
      end if;
      if addr is null or addr !~ '^[^@\s<>",;]{1,64}@[A-Za-z0-9.-]{1,190}\.[A-Za-z]{2,24}$' then why := 'no email on file or opted out'; end if;
    end if;
    if why is null and (select count(*) from public.event_notices z where z.company_id = r.company_id and z.event_path = r.event_path
          and z.recipient_kind = r.recipient_kind and z.recipient_ref = r.recipient_ref and z.status in ('sent', 'sending')
          and (z.sent_at at time zone 'America/Denver')::date = today) >= 5 then why := 'limit: 5 a day for this person and event'; end if;
    if why is null and (select count(*) from public.event_notices z where z.company_id = r.company_id and z.status in ('sent', 'sending')
          and z.sent_at >= now() - interval '1 day') >= 300 then
      update public.event_notices set send_at = now() + interval '1 hour' where id = r.id; continue;   -- company limit: try in an hour
    end if;
    if why is not null then
      update public.event_notices set status = 'skipped', error = why where id = r.id;
      continue;
    end if;
    select d.data into pr from public.hub_docs d where d.company_id = r.company_id and d.path = regexp_replace(r.event_path, '/events/[^/]+$', '');
    update public.event_notices set status = 'sending', attempts = attempts + 1, sent_at = now() where id = r.id;
    out := out || jsonb_build_object('id', r.id, 'uid', md5(r.company_id::text || r.event_path), 'kind', r.kind, 'to', addr, 'name', r.recipient_name, 'recipient', r.recipient_kind,
      'company', r.company_name, 'title', coalesce(ev->>'title', 'Event'), 'date', ev->>'date', 'time', coalesce(ev->>'time', ''),
      'endDate', coalesce(ev->>'endDate', ''), 'location', coalesce(ev->>'location', ''),
      'project', coalesce(pr->>'name', ''), 'address', coalesce(pr->>'address', ''),
      'link', case when r.recipient_kind = 'staff' then '/hub#calendar' else '' end);
  end loop;
  return out;
end $$;

-- p_results: [{id, ok, error}]. A failure is tried again in 10 minutes, at most 3 times in all.
create or replace function public.event_notices_done(p_results jsonb)
returns int language plpgsql security definer set search_path = '' as $$
declare x jsonb; n int := 0;
begin
  for x in select * from jsonb_array_elements(case when jsonb_typeof(p_results) = 'array' then p_results else '[]'::jsonb end) loop
    update public.event_notices set
      status = case when (x->>'ok')::boolean then 'sent' when attempts >= 3 then 'failed' else 'queued' end,
      sent_at = case when (x->>'ok')::boolean then now() else null end,
      send_at = case when (x->>'ok')::boolean then send_at else now() + interval '10 minutes' end,
      error = case when (x->>'ok')::boolean then null else left(coalesce(x->>'error', 'send failed'), 300) end
    where id = (x->>'id')::bigint and status = 'sending';
    if found then n := n + 1; end if;
  end loop;
  return n;
end $$;

revoke all on function private.ev_people(jsonb), private.ev_start(jsonb), private.ev_live(jsonb),
  private.ev_plan(uuid, text, text, text, text, jsonb), private.ev_drop(uuid, text, text, text, boolean),
  private.ev_told(uuid, text, text, text), private.event_notices_sync() from public, anon, authenticated;
revoke all on function public.event_notices_claim(int), public.event_notices_done(jsonb) from public, anon, authenticated;
grant execute on function public.event_notices_claim(int), public.event_notices_done(jsonb) to service_role;

-- ---------- every 5 minutes: ask the sender to run (idempotent: claimed rows are never sent twice) ----------
do $$
begin
  begin
    create extension if not exists pg_cron;
    create extension if not exists pg_net;
  exception when others then raise notice 'pg_cron/pg_net not available (%); event notices not scheduled', sqlerrm; return;
  end;
  perform cron.schedule('event-notices', '*/5 * * * *', $c$
    select net.http_post(url := 'https://owxqtppmlwajfxphromd.supabase.co/functions/v1/event-notices',
                         body := '{}'::jsonb, headers := '{"Content-Type": "application/json"}'::jsonb)
  $c$);
exception when others then raise notice 'Could not schedule event notices: %', sqlerrm;
end $$;
