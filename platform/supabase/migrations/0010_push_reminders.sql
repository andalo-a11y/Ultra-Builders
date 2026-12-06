-- 0010: Clock-out push reminders (owner OK 2026-12-06: "yes build it, opt-in at 5:30"; plan in docs/adr/plan-clock-out-reminders.md).
--
-- What it does:
--   * A person can turn on reminders on the Time page (opt-in, per device). Nothing is on by default.
--   * At 5:30 pm Denver, anyone still clocked in (and who turned reminders on) gets one push:
--     "Still clocked in at <job>. Tap to clock out." At most one per person per day, never after clock-out.
--   * Pushes are sent by the Supabase Edge Function `clock-out-reminders` (supabase/functions/), which runs inside
--     Supabase. The website never holds the service-role key.
--
-- Data stored (DATA-MAP section 10): where to deliver each person's notifications (push service URL + the two
-- encryption keys the browser gives us), a device label, and when it was added / last used. No message content.
-- Only the person themself can see or remove their rows; managers and other companies cannot (RLS + tests).
-- Kept until the person turns reminders off, signs out, isn't used for 60 days, or leaves every company.

-- ---------- table ----------
create table public.push_subscriptions (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references auth.users (id) on delete cascade,
  -- Only real browser push services, so the sender can't be pointed at any other address.
  endpoint     text not null unique check (char_length(endpoint) <= 1000 and endpoint ~
                 '^https://(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|web\.push\.apple\.com|[a-z0-9-]+\.notify\.windows\.com)/[A-Za-z0-9_./:%~+=-]+$'),
  p256dh       text not null check (p256dh ~ '^[A-Za-z0-9_-]{80,100}$'),
  auth         text not null check (auth ~ '^[A-Za-z0-9_-]{16,30}$'),
  device       text not null default '' check (char_length(device) <= 60),
  created_at   timestamptz not null default now(),
  last_used_at timestamptz not null default now()
);
create index on public.push_subscriptions (user_id);
alter table public.push_subscriptions enable row level security;
revoke all on public.push_subscriptions from anon, authenticated;
grant select (id, device, created_at, last_used_at) on public.push_subscriptions to authenticated;
-- a person sees only their own devices (managers included in the "no"); writes go through the functions below
create policy push_own_read on public.push_subscriptions for select to authenticated using (user_id = auth.uid());

-- one reminder per shift: when it was sent
alter table public.time_entries add column reminded_at timestamptz;
-- (time_entries has no direct write grants since 0006; only security-definer functions change it)

-- ---------- the person's own switches ----------
create or replace function public.push_subscribe(p_endpoint text, p_p256dh text, p_auth text, p_device text)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  if me is null or not exists (select 1 from public.company_members where user_id = me) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  -- same browser again (or a phone handed to someone else who turned it on): the row moves to the caller
  insert into public.push_subscriptions (user_id, endpoint, p256dh, auth, device)
  values (me, p_endpoint, p_p256dh, p_auth, coalesce(p_device, ''))
  on conflict (endpoint) do update set user_id = me, p256dh = excluded.p256dh, auth = excluded.auth,
    device = excluded.device, last_used_at = now();
  -- at most 10 devices per person: drop the oldest
  delete from public.push_subscriptions where id in (
    select id from public.push_subscriptions where user_id = me order by last_used_at desc offset 10);
end $$;

create or replace function public.push_unsubscribe(p_endpoint text)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Not allowed' using errcode = '42501'; end if;
  if p_endpoint is null then delete from public.push_subscriptions where user_id = auth.uid();   -- all my devices (sign-out)
  else delete from public.push_subscriptions where user_id = auth.uid() and endpoint = p_endpoint; end if;
end $$;

-- ---------- the sender's functions (Edge Function only, via the service role) ----------
-- Picks the shifts due a reminder, marks them so they never get a second one, and returns where to send.
-- (private.push_claim takes the time as an argument so the tests can rehearse 5:29 / 5:31 / 6:01 pm.)
create or replace function private.push_claim(at timestamptz)
returns table (entry_id uuid, endpoint text, p256dh text, auth text, project_name text, lang text)
language plpgsql volatile security definer set search_path = '' as $$
begin
  -- retention: 60 days unused, or the person is no longer in any company
  delete from public.push_subscriptions s where s.last_used_at < at - interval '60 days'
     or not exists (select 1 from public.company_members m where m.user_id = s.user_id);
  return query
  with due as (
    update public.time_entries t set reminded_at = at
     where t.clock_out is null and t.reminded_at is null
       and at >= private.cutoff_of(t.clock_in) - interval '30 minutes'
       and at <  private.cutoff_of(t.clock_in)
       and private.cutoff_of(t.clock_in) > t.clock_in
       and exists (select 1 from public.push_subscriptions s where s.user_id = t.user_id)
       -- one per person per day (switching jobs after 5:30 starts a new entry)
       and not exists (select 1 from public.time_entries o where o.user_id = t.user_id and o.id <> t.id
                        and o.reminded_at is not null and private.cutoff_of(o.clock_in) = private.cutoff_of(t.clock_in))
    returning t.id, t.user_id, t.project_name
  ), used as (
    update public.push_subscriptions s set last_used_at = at where s.user_id in (select d.user_id from due d) returning s.*
  )
  select d.id, u.endpoint, u.p256dh, u.auth, d.project_name, coalesce(p.lang, 'es')
    from due d join used u on u.user_id = d.user_id left join public.profiles p on p.id = d.user_id;
end $$;
create or replace function public.push_claim_due()
returns table (entry_id uuid, endpoint text, p256dh text, auth text, project_name text, lang text)
language sql volatile security definer set search_path = '' as $$ select * from private.push_claim(now()) $$;

-- Push services answer 404/410 when a device is gone (app removed, permission revoked): forget it.
create or replace function public.push_drop(p_endpoints text[])
returns int language plpgsql volatile security definer set search_path = '' as $$
declare n int;
begin
  delete from public.push_subscriptions where endpoint = any (p_endpoints);
  get diagnostics n = row_count;
  return n;
end $$;

-- ---------- grants ----------
revoke all on function private.push_claim(timestamptz) from public, anon, authenticated;
revoke all on function public.push_subscribe(text, text, text, text), public.push_unsubscribe(text),
  public.push_claim_due(), public.push_drop(text[]) from public, anon, authenticated;
grant execute on function public.push_subscribe(text, text, text, text), public.push_unsubscribe(text) to authenticated;
grant execute on function public.push_claim_due(), public.push_drop(text[]) to service_role;

-- ---------- 5:00–7:00 pm Denver (either side of daylight saving), every 5 minutes: ask the sender to run ----------
-- Needs pg_cron + pg_net (both on Supabase); skipped where they aren't available (local tests).
-- The sender is idempotent: calling it again sends nothing twice, so an open URL is harmless.
do $$
begin
  begin
    create extension if not exists pg_cron;
    create extension if not exists pg_net;
  exception when others then raise notice 'pg_cron/pg_net not available (%); reminders not scheduled', sqlerrm; return;
  end;
  perform cron.schedule('clock-out-reminders', '*/5 23,0 * * *', $c$
    select net.http_post(url := 'https://owxqtppmlwajfxphromd.supabase.co/functions/v1/clock-out-reminders',
                         body := '{}'::jsonb, headers := '{"Content-Type": "application/json"}'::jsonb)
  $c$);
exception when others then raise notice 'Could not schedule reminders: %', sqlerrm;
end $$;
