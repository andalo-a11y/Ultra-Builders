-- Schedule notes from clients and subs (owner decisions 2026-12-06; DATA-MAP §8k; docs/adr/plan-views-and-motion.md).
-- A client or sub on a project adds a dated note ("In town Dec 18–20", "Electric on site Tuesday") or something we
-- should know. Kept apart from our own schedule. Only our staff on that project (and the person who wrote it) can
-- read it: a client's travel dates say when the house is empty, so other guests never see them.
-- Staff mark a note seen / added to the schedule / dismissed. Writes go through the functions below only.

create table public.guest_notes (
  id          uuid primary key default gen_random_uuid(),
  company_id  uuid not null references public.companies (id) on delete cascade,
  project_id  uuid not null references public.projects (id) on delete cascade,
  author_id   uuid not null references auth.users (id) on delete cascade,
  author_role public.guest_role not null,
  author_org  text,
  kind        text not null check (kind in ('visit', 'on_site', 'note')),
  title       text not null check (char_length(btrim(title)) between 1 and 120),
  details     text not null default '' check (char_length(details) <= 1000),
  starts_on   date check (starts_on between date '2020-01-01' and date '2100-01-01'),
  ends_on     date check (ends_on between date '2020-01-01' and date '2100-01-01'),
  status      text not null default 'new' check (status in ('new', 'seen', 'scheduled', 'dismissed')),
  handled_by  uuid references auth.users (id) on delete set null,
  handled_at  timestamptz,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  check (ends_on is null or (starts_on is not null and ends_on >= starts_on and ends_on - starts_on <= 366)),
  check (kind = 'note' or starts_on is not null)
);
create index guest_notes_project on public.guest_notes (project_id, starts_on);
create index guest_notes_company_new on public.guest_notes (company_id) where status = 'new';

alter table public.guest_notes enable row level security;
revoke all on public.guest_notes from public, anon, authenticated;
grant select on public.guest_notes to authenticated;
create policy guest_notes_read on public.guest_notes for select to authenticated
  using (author_id = (select auth.uid()) or private.is_project_staff(company_id, project_id));
-- no insert/update/delete policies: writes only through the functions below

-- add (p_id null) or change your own note; clients and subs on the project only
create or replace function public.guest_note_save(p_project uuid, p_id uuid, p_kind text, p_title text, p_details text,
  p_starts date, p_ends date)
returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare g public.project_guests; v_id uuid;
begin
  select * into g from public.project_guests where project_id = p_project and user_id = (select auth.uid());
  if g.user_id is null or g.role not in ('client', 'sub') then raise exception 'Not allowed' using errcode = '42501'; end if;
  if p_id is null then
    if (select count(*) from public.guest_notes where project_id = p_project and author_id = g.user_id and status in ('new', 'seen')) >= 100 then
      raise exception 'Too many open notes on this project (100 max)' using errcode = '54000';
    end if;
    -- clean-up: notes past their date (or undated) more than a year ago
    delete from public.guest_notes where company_id = g.company_id
      and coalesce(ends_on, starts_on, created_at::date) < current_date - 365;
    insert into public.guest_notes (company_id, project_id, author_id, author_role, author_org, kind, title, details, starts_on, ends_on)
    values (g.company_id, p_project, g.user_id, g.role, g.org_name, p_kind, btrim(p_title), coalesce(btrim(p_details), ''), p_starts, p_ends)
    returning id into v_id;
  else
    update public.guest_notes set kind = p_kind, title = btrim(p_title), details = coalesce(btrim(p_details), ''),
      starts_on = p_starts, ends_on = p_ends, status = 'new', handled_by = null, handled_at = null, updated_at = now()
    where id = p_id and project_id = p_project and author_id = g.user_id and status in ('new', 'seen')
    returning id into v_id;
    if v_id is null then raise exception 'Note not found or already handled' using errcode = 'P0002'; end if;
  end if;
  return v_id;
end $$;

-- delete your own note
create or replace function public.guest_note_delete(p_id uuid)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  delete from public.guest_notes where id = p_id and author_id = (select auth.uid());
  if not found then raise exception 'Not allowed' using errcode = '42501'; end if;
end $$;

-- staff on the project: mark seen / added to the schedule / dismissed (or back to new)
create or replace function public.guest_note_mark(p_id uuid, p_status text)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare n public.guest_notes;
begin
  select * into n from public.guest_notes where id = p_id;
  if n.id is null or not private.is_project_staff(n.company_id, n.project_id) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  update public.guest_notes set status = p_status,
    handled_by = case when p_status = 'new' then null else (select auth.uid()) end,
    handled_at = case when p_status = 'new' then null else now() end
  where id = p_id;
end $$;

revoke all on function public.guest_note_save(uuid, uuid, text, text, text, date, date), public.guest_note_delete(uuid),
  public.guest_note_mark(uuid, text) from public, anon;
grant execute on function public.guest_note_save(uuid, uuid, text, text, text, date, date), public.guest_note_delete(uuid),
  public.guest_note_mark(uuid, text) to authenticated;
