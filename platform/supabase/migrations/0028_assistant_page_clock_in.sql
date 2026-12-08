-- 0028: Assistant page with approvals in the chat, strictly per person; clock-in push reminder (owner requests 2026-12-09).
-- NEEDS THE OWNER'S OK BEFORE IT RUNS ON THE LIVE DATABASE (DATA-MAP §8i and §8s show the rows this adds or changes).
--
-- A. Assistant ("Put the approvals in the chat … specific to each personal account — I don't want to see changes
--    someone else made with the assistant").
--    * A suggestion is approved, edited-then-approved, rejected or undone by THE PERSON WHOSE CHAT MADE IT, in the chat.
--      It is applied with that person's own rights, exactly as if they had made the change by hand on the Hub
--      (private.hub_can_write + the money switch rule of hub_write). Nobody can do through the assistant what they
--      couldn't do by hand (owner decision 2026-12-07, docs/adr/plan-assistant-v2.md phase B).
--    * CHANGED RULE (flagged for the owner): owner/admin no longer read or decide other people's suggestions. Until now
--      (0011) owner/admin saw every suggestion in the company and were the only approvers. Now each person sees and
--      decides only their own. Chats were already private to the person (0011) and stay so.
--    * Edit before approve: the person may change the VALUES of the suggested fields (not add fields, not for deletes).
--    * Undo: an applied change can be undone by the same person while the record hasn't changed since; the record is put
--      back to what it was (a created record is removed, a deleted one restored). Recorded in the Hub history.
--    New columns: when it was applied (the Hub history entry), whether it was edited, when it was undone. No new
--    personal data.
--
-- B. Clock-in reminder ("remind these guys to clock in at 8 o'clock with a push notification to their phone").
--    * Company setting: on/off, time (default 8:00 am Denver), work days (default Mon–Fri). Managers change it.
--    * Sent only to people who turned reminders on on their phone (same opt-in as the 5:30 pm clock-out reminder),
--      who use the time clock (agreed to the location notice and clocked in within the last 14 days), and who haven't
--      clocked in yet today. One per person per day. Days off aren't tracked in the app yet (see the runbook).
--    * Sent by the same Edge Function as the clock-out reminder (`clock-out-reminders`, POST {"kind":"clock-in"}).
--      NOT scheduled by this migration: the owner switches it on (docs/runbooks/clock-in-reminder.md).

-- =============================================================== A. assistant
alter table public.assistant_proposals drop constraint assistant_proposals_status_check;
alter table public.assistant_proposals add constraint assistant_proposals_status_check
  check (status in ('pending', 'applied', 'rejected', 'stale', 'failed', 'undone'));
alter table public.assistant_proposals
  add column applied_seq bigint,                       -- the Hub history entry the approval made (for undo)
  add column edited boolean not null default false,    -- the person changed the values before approving
  add column undone_at timestamptz;
create index on public.assistant_proposals (created_by, created_at desc);

-- Strictly per person: only the person whose chat made a suggestion sees it (money ones only with the money switch).
drop policy assistant_proposals_read on public.assistant_proposals;
create policy assistant_proposals_own on public.assistant_proposals for select to authenticated
  using (created_by = (select auth.uid()) and private.is_staff(company_id)
         and (not money or private.can_money(company_id)));

-- The person approves (optionally with edited values) or rejects their own suggestion.
drop function public.assistant_decide(uuid, boolean, text);
create or replace function public.assistant_decide(p_id uuid, p_approve boolean, p_note text default '', p_data jsonb default null)
returns text language plpgsql volatile security definer set search_path = '' as $$
declare pr public.assistant_proposals; who text; st text; d jsonb; s bigint; ed boolean := false; m boolean;
        par text;
begin
  select * into pr from public.assistant_proposals where id = p_id for update;
  if pr.id is null or pr.created_by is distinct from (select auth.uid()) or not private.is_staff(pr.company_id)
     or (pr.money and not private.can_money(pr.company_id)) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if pr.status <> 'pending' then raise exception 'Already decided (%)', pr.status; end if;
  par := array_to_string((string_to_array(pr.path, '/'))[1:greatest(coalesce(array_length(string_to_array(pr.path, '/'), 1), 1) - 1, 0)], '/');
  d := pr.data; m := pr.money;
  if coalesce(p_approve, false) and p_data is not null then
    -- edit before approve: same fields, new values (a delete has nothing to edit)
    if pr.op = 'delete' then raise exception 'A delete can''t be edited' using errcode = '22023'; end if;
    if jsonb_typeof(p_data) <> 'object' or pg_column_size(p_data) > 262144 then
      raise exception 'send the record as an object' using errcode = '22023';
    end if;
    if exists (select 1 from jsonb_object_keys(p_data) k where not (pr.data ? k)) then
      raise exception 'Only the suggested fields can be edited' using errcode = '22023';
    end if;
    if p_data <> pr.data then ed := true; end if;
    d := p_data;
    if private.hub_has_money_field(par, d) then m := true; end if;
  end if;
  if not coalesce(p_approve, false) then
    st := 'rejected';
  else
    -- the person's own rights, as on the Hub page (hub_write)
    if not private.hub_can_write(pr.company_id, pr.path) or (m and not private.can_money(pr.company_id)) then
      raise exception 'You don’t have permission to make this change yourself.' using errcode = '42501';
    end if;
    select coalesce(nullif(trim(full_name), ''), 'Staff') into who from public.profiles where id = (select auth.uid());
    begin
      if not private.can_money(pr.company_id) or (not m and pr.op <> 'delete') then
        d := private.hub_keep_money(pr.company_id, pr.path, pr.op, d);
      end if;
      s := private.hub_apply(pr.company_id, pr.path, pr.op, d, pr.base_version, (select auth.uid()),
                             left(coalesce(who, 'Staff'), 80) || ' (approved assistant suggestion)', 'assistant');
      st := 'applied';
    exception
      when sqlstate '40001' or sqlstate 'PT409' then st := 'stale';     -- the record changed since the suggestion was made
      when sqlstate '42501' then raise;                                 -- not allowed: nothing decided
      when others then st := 'failed'; p_note := left(coalesce(p_note, '') || ' [' || sqlerrm || ']', 2000);
    end;
  end if;
  update public.assistant_proposals set status = st, decided_by = (select auth.uid()), decided_at = now(),
         note = left(coalesce(p_note, ''), 2000), applied_seq = case when st = 'applied' then s end,
         data = case when ed then d else data end, edited = ed, money = m
   where id = p_id;
  return st;
end $$;

-- Undo an applied suggestion (the person's own), if nobody changed the record since.
create or replace function public.assistant_undo(p_id uuid)
returns text language plpgsql volatile security definer set search_path = '' as $$
declare pr public.assistant_proposals; ch public.hub_changes; cur public.hub_docs; who text; d jsonb; par text;
begin
  select * into pr from public.assistant_proposals where id = p_id for update;
  if pr.id is null or pr.created_by is distinct from (select auth.uid()) or not private.is_staff(pr.company_id)
     or (pr.money and not private.can_money(pr.company_id)) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if pr.status <> 'applied' then raise exception 'Only applied changes can be undone (%)', pr.status using errcode = '22023'; end if;
  if not private.hub_can_write(pr.company_id, pr.path) then
    raise exception 'You don’t have permission to change that.' using errcode = '42501';
  end if;
  select * into ch from public.hub_changes c
   where c.company_id = pr.company_id and c.seq = pr.applied_seq and c.path = pr.path;
  if ch.seq is not null then
    select * into cur from public.hub_docs where company_id = pr.company_id and path = pr.path for update;
    select coalesce(nullif(trim(full_name), ''), 'Staff') into who from public.profiles where id = (select auth.uid());
    who := left(coalesce(who, 'Staff'), 80) || ' (undid assistant change)';
    par := array_to_string((string_to_array(pr.path, '/'))[1:greatest(coalesce(array_length(string_to_array(pr.path, '/'), 1), 1) - 1, 0)], '/');
    if ch.op = 'delete' then
      if cur.path is not null then raise exception 'changed by someone else since' using errcode = 'PT409'; end if;
      d := ch.before;
      if not private.can_money(pr.company_id) then d := private.hub_keep_money(pr.company_id, pr.path, 'set', d - private.hub_money_keys(par)); end if;
      perform private.hub_apply(pr.company_id, pr.path, 'set', d, -1, (select auth.uid()), who, 'assistant');
    else
      if coalesce(cur.version, -1) <> pr.applied_seq then
        raise exception 'changed by someone else since' using errcode = 'PT409';
      end if;
      if ch.before is null then
        if not private.can_money(pr.company_id) then perform private.hub_keep_money(pr.company_id, pr.path, 'delete', null); end if;
        perform private.hub_apply(pr.company_id, pr.path, 'delete', null, pr.applied_seq, (select auth.uid()), who, 'assistant');
      else
        d := ch.before;
        if not private.can_money(pr.company_id) then d := private.hub_keep_money(pr.company_id, pr.path, 'set', d - private.hub_money_keys(par)); end if;
        perform private.hub_apply(pr.company_id, pr.path, 'set', d, pr.applied_seq, (select auth.uid()), who, 'assistant');
      end if;
    end if;
  end if;
  update public.assistant_proposals set status = 'undone', undone_at = now() where id = p_id;
  return 'undone';
end $$;

revoke all on function public.assistant_decide(uuid, boolean, text, jsonb), public.assistant_undo(uuid) from public, anon;
grant execute on function public.assistant_decide(uuid, boolean, text, jsonb), public.assistant_undo(uuid) to authenticated;

-- =============================================================== B. clock-in reminder
create table public.time_reminder_settings (
  company_id   uuid primary key references public.companies (id) on delete cascade,
  clock_in_on  boolean not null default true,
  clock_in_at  time not null default '08:00' check (clock_in_at between '04:00' and '12:00'),
  -- days of the week (0 = Sunday … 6 = Saturday, America/Denver)
  work_days    smallint[] not null default '{1,2,3,4,5}' check (work_days <@ '{0,1,2,3,4,5,6}'::smallint[] and cardinality(work_days) <= 7),
  updated_by   uuid references auth.users (id) on delete set null,
  updated_at   timestamptz not null default now()
);
alter table public.time_reminder_settings enable row level security;
revoke all on public.time_reminder_settings from anon, authenticated;
grant select on public.time_reminder_settings to authenticated;
-- staff read it (the Time page says "at 8:00 am on work days"); managers change it through the function below
create policy time_reminder_settings_read on public.time_reminder_settings for select to authenticated
  using (private.is_staff(company_id));

-- one clock-in reminder per person per day (sender only; nobody reads it through the app)
create table public.time_clock_in_reminders (
  user_id     uuid not null references auth.users (id) on delete cascade,
  day         date not null,
  company_id  uuid not null references public.companies (id) on delete cascade,
  sent_at     timestamptz not null default now(),
  primary key (user_id, day)
);
alter table public.time_clock_in_reminders enable row level security;
revoke all on public.time_clock_in_reminders from anon, authenticated;
create policy "no direct access" on public.time_clock_in_reminders for select to authenticated using (false);

create or replace function public.time_reminders_set(p_company uuid, p_on boolean, p_at time, p_days smallint[])
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  if not private.is_manager(p_company) then raise exception 'Not allowed' using errcode = '42501'; end if;
  if p_at is null or p_at < '04:00' or p_at > '12:00' then raise exception 'Pick a time between 4:00 am and 12:00 pm' using errcode = '22023'; end if;
  if p_days is null or not (p_days <@ '{0,1,2,3,4,5,6}'::smallint[]) then raise exception 'bad work days' using errcode = '22023'; end if;
  insert into public.time_reminder_settings (company_id, clock_in_on, clock_in_at, work_days, updated_by)
  values (p_company, coalesce(p_on, true), p_at, (select coalesce(array_agg(distinct x order by x), '{}') from unnest(p_days) x), (select auth.uid()))
  on conflict (company_id) do update set clock_in_on = excluded.clock_in_on, clock_in_at = excluded.clock_in_at,
    work_days = excluded.work_days, updated_by = excluded.updated_by, updated_at = now();
end $$;

-- Who is due a clock-in reminder at `at`, marked so nobody gets a second one that day.
-- (Takes the time as an argument so the tests can rehearse 7:59 / 8:00 / 9:31 am, weekends and settings.)
create or replace function private.push_claim_in(at timestamptz)
returns table (endpoint text, p256dh text, auth text, lang text, day date)
language plpgsql volatile security definer set search_path = '' as $$
declare loc timestamp := at at time zone 'America/Denver'; today date := (at at time zone 'America/Denver')::date;
        day_start timestamptz := ((at at time zone 'America/Denver')::date)::timestamp at time zone 'America/Denver';
begin
  delete from public.time_clock_in_reminders r where r.day < today - 30;   -- the log keeps 30 days
  return query
  with cfg as (
    select c.id company_id from public.companies c left join public.time_reminder_settings s on s.company_id = c.id
     where coalesce(s.clock_in_on, true)
       and extract(dow from loc)::smallint = any (coalesce(s.work_days, '{1,2,3,4,5}'::smallint[]))
       and loc::time >= coalesce(s.clock_in_at, '08:00')
       and loc::time <  coalesce(s.clock_in_at, '08:00') + interval '90 minutes'    -- a late run still sends; not at noon
  ), cand as (
    select distinct on (m.user_id) m.user_id, m.company_id
      from public.company_members m join cfg on cfg.company_id = m.company_id
     where exists (select 1 from public.push_subscriptions s where s.user_id = m.user_id)
       -- uses the time clock: agreed to the location notice and clocked in here within the last 14 days
       and exists (select 1 from public.time_consents tc where tc.company_id = m.company_id and tc.user_id = m.user_id)
       and exists (select 1 from public.time_entries e where e.company_id = m.company_id and e.user_id = m.user_id
                    and e.clock_in >= at - interval '14 days' and e.clock_in < day_start)
       -- hasn't clocked in yet today (in any company), and isn't on a shift
       and not exists (select 1 from public.time_entries e where e.user_id = m.user_id and (e.clock_in >= day_start or e.clock_out is null))
       and not exists (select 1 from public.time_clock_in_reminders r where r.user_id = m.user_id and r.day = today)
     order by m.user_id, m.company_id
  ), ins as (
    insert into public.time_clock_in_reminders (user_id, day, company_id, sent_at)
    select cand.user_id, today, cand.company_id, at from cand
    on conflict do nothing
    returning time_clock_in_reminders.user_id
  ), used as (
    update public.push_subscriptions s set last_used_at = at where s.user_id in (select ins.user_id from ins) returning s.*
  )
  select u.endpoint, u.p256dh, u.auth, coalesce(p.lang, 'es'), today
    from used u left join public.profiles p on p.id = u.user_id;
end $$;
create or replace function public.push_claim_clock_in()
returns table (endpoint text, p256dh text, auth text, lang text, day date)
language sql volatile security definer set search_path = '' as $$ select * from private.push_claim_in(now()) $$;

revoke all on function private.push_claim_in(timestamptz) from public, anon, authenticated;
revoke all on function public.time_reminders_set(uuid, boolean, time, smallint[]), public.push_claim_clock_in() from public, anon, authenticated;
grant execute on function public.time_reminders_set(uuid, boolean, time, smallint[]) to authenticated;
grant execute on function public.push_claim_clock_in() to service_role;
