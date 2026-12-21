-- 0058 Event notices: reliability fixes from Codex review round 6 (2026-12-21). Replaces three functions of 0057; no new
-- table, no new column, no new personal data, same access (service role only for claim / done). NEEDS THE OWNER TO RUN IT.
--
-- R6-06  The clean-up deleted every row older than 90 days by created_at, including reminders still queued for an event
--        far ahead, and the "already told" rows that decide "added" vs "changed" and whether a cancel note is sent.
--        Now only finished rows (sent / skipped / failed) older than 90 days are deleted, and never the sent
--        "added"/"changed" rows of an event that is still ahead.
-- R6-07  A sub card's noEventEmails was cast straight to boolean: one unreadable value ("yes please") raised an error that
--        rolled back the whole claim, every 5 minutes, for every company. The value is now read safely (true / false /
--        "true" / "false"); anything else is treated as "don't email" (fail safe) and that row is closed with a reason.
--        Each row is also handled in its own sub-transaction, so any other bad data closes only that row.
-- R6-08  The claim hands the sender a stable "stamp" (the time the notice was made) for the calendar file's DTSTAMP and
--        SEQUENCE, so a retry of the same notice sends the same email (Resend's idempotency key then matches) and a later
--        notice always has a higher SEQUENCE. event_notices_done accepts {requeue: true} for rows the sender never tried
--        (out of time): back to the queue at once, without using up an attempt.
-- R6-09  A removal / cancel note that failed and was retried after the person was put back on (or the event reopened)
--        could arrive after the new invite. A removal or cancel note is now checked again on every claim: if the person
--        is on the event and it is live, or a newer "added" / "changed" was queued for them, it is closed ("superseded").
-- Also: ev_live no longer casts the date a second time (an impossible date such as 2027-02-30 made the claim fail).

create or replace function private.ev_live(j jsonb)
returns boolean language plpgsql stable set search_path = '' as $$
declare s timestamptz;
begin
  if j is null or coalesce(j->>'status', 'scheduled') in ('cancelled', 'done', 'failed') then return false; end if;
  s := private.ev_start(j);   -- null for a missing or impossible date
  return s is not null and (s at time zone 'America/Denver')::date >= (now() at time zone 'America/Denver')::date;
end $$;

-- a sub card's "No event emails": true / false (or the words); anything else is unknown → null
create or replace function private.ev_pref(v jsonb)
returns boolean language sql immutable set search_path = '' as $$
  select case when v is null or jsonb_typeof(v) = 'null' then false
              when jsonb_typeof(v) = 'boolean' then (v #>> '{}') = 'true'
              when jsonb_typeof(v) = 'string' and lower(v #>> '{}') in ('true', 'false') then lower(v #>> '{}') = 'true'
              else null end
$$;

create or replace function public.event_notices_claim(p_limit int default 50)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare r record; ev jsonb; pr jsonb; addr text; why text; pref boolean; out jsonb := '[]'::jsonb; today date := (now() at time zone 'America/Denver')::date;
begin
  -- R6-06: only finished rows, and never the "already told" rows of an event that is still ahead
  delete from public.event_notices z where z.status in ('sent', 'skipped', 'failed') and z.created_at < now() - interval '90 days'
    and not (z.status = 'sent' and z.kind in ('added', 'changed')
             and private.ev_live((select d.data from public.hub_docs d where d.company_id = z.company_id and d.path = z.event_path)));
  update public.event_notices set status = case when attempts >= 3 then 'failed' else 'queued' end, error = coalesce(error, 'timed out')
    where status = 'sending' and coalesce(sent_at, send_at) < now() - interval '15 minutes';   -- claimed 15+ min ago (sent_at = claim time)
  for r in
    select n.*, c.name company_name from public.event_notices n join public.companies c on c.id = n.company_id
    where n.status = 'queued' and n.send_at <= now() order by n.send_at limit greatest(1, least(coalesce(p_limit, 50), 200))
    for update of n skip locked
  loop
    begin   -- R6-07: one row's bad data closes that row only; the rest of the queue goes on
      why := null; addr := null; ev := null; pr := null;
      select d.data into ev from public.hub_docs d where d.company_id = r.company_id and d.path = r.event_path;
      if r.kind in ('cancelled', 'removed') then
        -- R6-09: checked again on every claim (a retry included) against the event as it is now
        if private.ev_live(ev) and exists (select 1 from private.ev_people(ev) a where a.kind = r.recipient_kind and a.ref = r.recipient_ref) then
          why := 'superseded: back on the event';
        elsif exists (select 1 from public.event_notices z where z.company_id = r.company_id and z.event_path = r.event_path and z.recipient_kind = r.recipient_kind
                        and z.recipient_ref = r.recipient_ref and z.kind in ('added', 'changed') and z.id > r.id) then
          why := 'superseded: a newer invite';
        end if;
        ev := coalesce(r.snap, ev);
      elsif not private.ev_live(ev) then why := 'event no longer ahead';
      elsif r.kind in ('day_before', 'morning', 'hour_before') and r.send_at < now() - interval '3 hours' then why := 'too late';
      elsif not exists (select 1 from private.ev_people(ev) a where a.kind = r.recipient_kind and a.ref = r.recipient_ref) then why := 'no longer on the event';
      end if;
      if why is null then
        if r.recipient_kind = 'staff' then
          select pf.email into addr from public.company_members m join public.profiles pf on pf.id = m.user_id
            where m.company_id = r.company_id and m.user_id::text = r.recipient_ref and not m.no_event_emails;
        else
          select private.ev_pref(s.data->'noEventEmails'), case when jsonb_typeof(s.data->'emails') = 'array' then s.data->'emails'->0->>'address' end
            into pref, addr from public.hub_docs s where s.company_id = r.company_id and s.path = 'subs/' || r.recipient_ref;
          if pref is null and addr is not null then why := 'email preference unreadable on the sub card'; addr := null;
          elsif pref then addr := null; end if;
        end if;
        if why is null and (addr is null or addr !~ '^[^@\s<>",;]{1,64}@[A-Za-z0-9.-]{1,190}\.[A-Za-z]{2,24}$') then why := 'no email on file or opted out'; end if;
      end if;
      if why is null and (select count(*) from public.event_notices z where z.company_id = r.company_id and z.event_path = r.event_path
            and z.recipient_kind = r.recipient_kind and z.recipient_ref = r.recipient_ref and z.status in ('sent', 'sending')
            and (z.sent_at at time zone 'America/Denver')::date = today) >= 5 then why := 'limit: 5 a day for this person and event'; end if;
      if why is null and (select count(*) from public.event_notices z where z.company_id = r.company_id and z.status in ('sent', 'sending')
            and z.sent_at >= now() - interval '1 day') >= 300 then
        update public.event_notices set send_at = now() + interval '1 hour' where id = r.id; continue;   -- company limit: try in an hour
      end if;
      if why is not null then
        update public.event_notices set status = 'skipped', error = left(why, 300) where id = r.id;
        continue;
      end if;
      select d.data into pr from public.hub_docs d where d.company_id = r.company_id and d.path = regexp_replace(r.event_path, '/events/[^/]+$', '');
      update public.event_notices set status = 'sending', attempts = attempts + 1, sent_at = now() where id = r.id;
      out := out || jsonb_build_object('id', r.id, 'uid', md5(r.company_id::text || r.event_path), 'kind', r.kind, 'to', addr, 'name', r.recipient_name, 'recipient', r.recipient_kind,
        'company', r.company_name, 'title', coalesce(ev->>'title', 'Event'), 'date', ev->>'date', 'time', coalesce(ev->>'time', ''),
        'endDate', coalesce(ev->>'endDate', ''), 'location', coalesce(ev->>'location', ''),
        'project', coalesce(pr->>'name', ''), 'address', coalesce(pr->>'address', ''),
        'link', case when r.recipient_kind = 'staff' then '/hub#calendar' else '' end,
        -- R6-08: the notice's own time, the same on every retry; later notices for the event are always later
        'stamp', to_char(r.created_at at time zone 'UTC', 'YYYYMMDD"T"HH24MISS"Z"'),
        'seq', floor(extract(epoch from r.created_at))::bigint);
    exception when others then
      update public.event_notices set status = 'skipped', error = left('bad data: ' || sqlerrm, 300) where id = r.id;
    end;
  end loop;
  return out;
end $$;

-- p_results: [{id, ok, error, requeue}]. A failure is tried again in 10 minutes, at most 3 times in all; a row the sender
-- never tried (requeue) goes straight back to the queue and gets its attempt back.
create or replace function public.event_notices_done(p_results jsonb)
returns int language plpgsql security definer set search_path = '' as $$
declare x jsonb; n int := 0; ok boolean; rq boolean;
begin
  for x in select * from jsonb_array_elements(case when jsonb_typeof(p_results) = 'array' then p_results else '[]'::jsonb end) loop
    if jsonb_typeof(x) <> 'object' or coalesce(x->>'id', '') !~ '^\d{1,18}$' then continue; end if;
    ok := jsonb_typeof(x->'ok') = 'boolean' and (x->>'ok')::boolean;
    rq := not ok and jsonb_typeof(x->'requeue') = 'boolean' and (x->>'requeue')::boolean;
    update public.event_notices set
      status = case when ok then 'sent' when rq then 'queued' when attempts >= 3 then 'failed' else 'queued' end,
      attempts = case when rq then greatest(0, attempts - 1) else attempts end,
      sent_at = case when ok then now() else null end,
      send_at = case when ok then send_at when rq then now() else now() + interval '10 minutes' end,
      error = case when ok then null else left(coalesce(x->>'error', 'send failed'), 300) end
    where id = (x->>'id')::bigint and status = 'sending';
    if found then n := n + 1; end if;
  end loop;
  return n;
end $$;

revoke all on function private.ev_live(jsonb), private.ev_pref(jsonb) from public, anon, authenticated;
revoke all on function public.event_notices_claim(int), public.event_notices_done(jsonb) from public, anon, authenticated;
grant execute on function public.event_notices_claim(int), public.event_notices_done(jsonb) to service_role;
