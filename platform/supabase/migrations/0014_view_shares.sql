-- Sharing a chosen view with clients and subs (views plan step 5, docs/adr/plan-client-views.md; DATA-MAP §8l).
-- Owner decisions 2026-12-06:
--   1. The per-item "Shared with" switch stays the gate. A published view can only narrow rows and pick fields.
--   2. Default when nothing is published: title, status, location, due date (+ description for clients/architects).
--   3. Guests never see which of our crew is assigned (the website shows the company name instead).
-- From this migration on, guests no longer read public.items directly: they read through guest_items(), which
-- returns only the fields allowed to them. Staff are unchanged.

-- ---------- fields a guest may ever receive (keys match the website's view fields) ----------
-- title, id, project_id and kind always come back. Never: assignee_ids, ball_in_court, created_by, source_url,
-- position, assigned_org, visibility, checklist step authors.
create or replace function private.guest_field_ok(k text)
returns boolean language sql immutable set search_path = '' as $$
  select k in ('status', 'location', 'due', 'description', 'priority', 'checklist', 'updated')
$$;

create table public.view_shares (
  id          uuid primary key default gen_random_uuid(),
  company_id  uuid not null references public.companies (id) on delete cascade,
  project_id  uuid not null references public.projects (id) on delete cascade,
  page        text not null check (page in ('items', 'change-orders')),
  name        text not null check (char_length(btrim(name)) between 1 and 40),
  audience    text not null check (audience in ('clients', 'subs', 'people')),
  people      uuid[] not null default '{}' check (cardinality(people) <= 50),
  fields      text[] not null default '{}' check (cardinality(fields) <= 10),
  filters     jsonb not null default '[]'::jsonb
              check (jsonb_typeof(filters) = 'array' and jsonb_array_length(filters) <= 10 and octet_length(filters::text) <= 4096),
  settings    jsonb not null default '{}'::jsonb      -- display only: field order, sort, grouping
              check (jsonb_typeof(settings) = 'object' and octet_length(settings::text) <= 4096),
  created_by  uuid references auth.users (id) on delete set null,
  updated_by  uuid references auth.users (id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  check (audience = 'people' or cardinality(people) = 0)
);
create index view_shares_project_page on public.view_shares (project_id, page);
create trigger t_company before insert or update of project_id, company_id on public.view_shares
  for each row execute function private.set_company_from_project();

alter table public.view_shares enable row level security;
revoke all on public.view_shares from public, anon, authenticated;
grant select on public.view_shares to authenticated;
-- staff on the project read the settings; guests only through guest_views() (never other audiences' settings)
create policy view_shares_read on public.view_shares for select to authenticated
  using (private.is_project_staff(company_id, project_id));

-- Is this share published to the signed-in guest?
create or replace function private.share_is_mine(s public.view_shares)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.project_guests g
                 where g.project_id = s.project_id and g.company_id = s.company_id and g.user_id = (select auth.uid())
                   and case s.audience
                         when 'clients' then g.role in ('client', 'architect')
                         when 'subs' then g.role = 'sub'
                         else g.user_id = any (s.people) end)
$$;

-- One filter against one item, same meaning as the website's views engine (src/lib/views.ts matches()).
create or replace function private.guest_filter_ok(i public.items, f jsonb)
returns boolean language plpgsql immutable set search_path = '' as $$
declare
  k text := f->>'key';
  want text := lower(coalesce(f->>'value', ''));
  s text;
begin
  s := lower(coalesce(case k
    when 'status' then i.status
    when 'location' then i.location
    when 'due' then i.due_date::text
    when 'priority' then i.priority
    when 'description' then i.description
    when 'updated' then left(i.updated_at::text, 10)
    else null end, ''));
  return case f->>'op'
    when 'is' then s = want
    when 'is_not' then s <> want
    when 'contains' then position(want in s) > 0
    when 'empty' then s = ''
    when 'not_empty' then s <> ''
    when 'before' then s <> '' and s < want
    when 'after' then s <> '' and s > want
    else true end;
end $$;

-- The rows and fields one guest audience gets. Called only from the security-definer functions below.
-- p_org: the sub's company (null for clients; for a staff preview of "all subs", any assigned sub company).
create or replace function private.guest_rows(p_project uuid, p_page text, p_role public.guest_role, p_org text,
                                              p_fields text[], p_filters jsonb)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(
           jsonb_strip_nulls(jsonb_build_object(
             'id', i.id, 'project_id', i.project_id, 'kind', i.kind, 'title', i.title,
             'status',      case when 'status' = any (p_fields) then i.status end,
             'location',    case when 'location' = any (p_fields) then i.location end,
             'due_date',    case when 'due' = any (p_fields) then i.due_date end,
             'end_date',    case when 'due' = any (p_fields) then i.end_date end,
             'description', case when 'description' = any (p_fields) then i.description end,
             'priority',    case when 'priority' = any (p_fields) then i.priority end,
             'checklist',   case when 'checklist' = any (p_fields)
                              then (select coalesce(jsonb_agg(jsonb_build_object('text', c->>'text', 'done', coalesce((c->>'done')::boolean, false))), '[]'::jsonb)
                                    from jsonb_array_elements(i.checklist) c) end,
             'updated_at',  case when 'updated' = any (p_fields) then i.updated_at end,
             'closed_at',   case when 'status' = any (p_fields) then i.closed_at end))
           order by i.position, i.created_at), '[]'::jsonb)
  from public.items i
  where i.project_id = p_project
    and (case p_page when 'change-orders' then i.kind = 'change_order' when 'items' then i.kind <> 'change_order' else true end)
    and (case when p_role in ('client', 'architect') then i.visibility in ('client', 'everyone')
              else i.visibility in ('subs', 'everyone') and i.assigned_org is not null
                   and (p_org is null or lower(i.assigned_org) = lower(p_org)) end)
    and not exists (select 1 from jsonb_array_elements(coalesce(p_filters, '[]'::jsonb)) f
                    where not private.guest_filter_ok(i, f))
$$;

create or replace function private.default_guest_fields(r public.guest_role)
returns text[] language sql immutable set search_path = '' as $$
  select case when r in ('client', 'architect') then array['status', 'location', 'due', 'description']
              else array['status', 'location', 'due'] end
$$;

revoke all on function private.guest_field_ok(text), private.share_is_mine(public.view_shares),
  private.guest_filter_ok(public.items, jsonb), private.guest_rows(uuid, text, public.guest_role, text, text[], jsonb),
  private.default_guest_fields(public.guest_role) from public, anon, authenticated;

-- ---------- what guests call ----------
-- Views published to me on this project (settings of other audiences never come back).
create or replace function public.guest_views(p_project uuid)
returns table (id uuid, page text, name text, fields text[], filters jsonb, settings jsonb)
language sql stable security definer set search_path = '' as $$
  select s.id, s.page, s.name, s.fields, s.filters, s.settings
  from public.view_shares s
  where s.project_id = p_project and private.share_is_mine(s)
  order by s.page, s.created_at
$$;

-- The items I may see on one page of a project, with only the fields I may see.
-- p_share null: the first view published to me on that page, or the default fields if none is.
-- Returns {share: uuid|null, fields: [...], items: [...]}.
create or replace function public.guest_items(p_project uuid, p_page text, p_share uuid default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  g public.project_guests;
  s public.view_shares;
  f text[];
begin
  select * into g from public.project_guests where project_id = p_project and user_id = (select auth.uid());
  if g.user_id is null then raise exception 'Not allowed' using errcode = '42501'; end if;
  if p_page not in ('items', 'change-orders') then raise exception 'Unknown page' using errcode = '22023'; end if;
  if p_share is not null then
    select * into s from public.view_shares where id = p_share and project_id = p_project and page = p_page;
    if s.id is null or not private.share_is_mine(s) then raise exception 'Not allowed' using errcode = '42501'; end if;
  else
    select * into s from public.view_shares v
     where v.project_id = p_project and v.page = p_page and private.share_is_mine(v)
     order by v.created_at limit 1;
  end if;
  f := case when s.id is null then private.default_guest_fields(g.role) else s.fields end;
  return jsonb_build_object('share', s.id, 'fields', to_jsonb(f),
    'items', private.guest_rows(p_project, p_page, g.role, g.org_name, f, case when s.id is null then '[]'::jsonb else s.filters end));
end $$;

-- Open/total counts per project for my guest projects (the projects list), using the same rows as my first view.
create or replace function public.guest_item_counts()
returns table (project_id uuid, open int, total int)
language sql stable security definer set search_path = '' as $$
  select g.project_id,
         count(*) filter (where (x->>'status') is null or (x->>'status') not in ('done', 'approved', 'rejected', 'invoiced'))::int,
         count(x)::int
  from public.project_guests g
  cross join lateral jsonb_array_elements(public.guest_items(g.project_id, 'items')->'items') x
  where g.user_id = (select auth.uid())
  group by g.project_id
$$;

-- ---------- what staff call ----------
-- Publish (p_id null) or change a view for the guests of one project. Owner/admin/office only.
create or replace function public.view_share_save(p_project uuid, p_page text, p_id uuid, p_name text, p_audience text,
                                                  p_people uuid[], p_fields text[], p_filters jsonb, p_settings jsonb)
returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare
  v_company uuid;
  v_id uuid;
  v_fields text[];
  v_people uuid[] := coalesce(p_people, '{}');
begin
  select company_id into v_company from public.projects where id = p_project;
  if v_company is null or not private.is_manager(v_company) then raise exception 'Not allowed' using errcode = '42501'; end if;
  if p_page not in ('items', 'change-orders') then raise exception 'Unknown page' using errcode = '22023'; end if;
  if p_audience not in ('clients', 'subs', 'people') then raise exception 'Choose who sees it' using errcode = '22023'; end if;
  if p_audience <> 'people' then v_people := '{}'; end if;
  if p_audience = 'people' and (cardinality(v_people) = 0 or exists (
       select 1 from unnest(v_people) u where not exists (
         select 1 from public.project_guests g where g.project_id = p_project and g.user_id = u))) then
    raise exception 'Choose people who are on this project' using errcode = '22023';
  end if;
  -- fields: only guest-safe ones, no repeats
  select coalesce(array_agg(distinct k), '{}') into v_fields from unnest(coalesce(p_fields, '{}')) k;
  if exists (select 1 from unnest(v_fields) k where not private.guest_field_ok(k)) then
    raise exception 'That field can''t be shared' using errcode = '22023';
  end if;
  if p_filters is null or jsonb_typeof(p_filters) <> 'array' or jsonb_array_length(p_filters) > 10 or exists (
       select 1 from jsonb_array_elements(p_filters) f
       where jsonb_typeof(f) <> 'object' or not private.guest_field_ok(f->>'key') or f->>'key' = 'checklist'
          or coalesce(f->>'op', '') not in ('is', 'is_not', 'contains', 'empty', 'not_empty', 'before', 'after')
          or char_length(coalesce(f->>'value', '')) > 200) then
    raise exception 'Those filters can''t be shared' using errcode = '22023';
  end if;
  if p_id is null then
    if (select count(*) from public.view_shares where project_id = p_project and page = p_page) >= 20 then
      raise exception 'Too many shared views on this page (20 max)' using errcode = '54000';
    end if;
    insert into public.view_shares (company_id, project_id, page, name, audience, people, fields, filters, settings, created_by, updated_by)
    values (v_company, p_project, p_page, btrim(p_name), p_audience, v_people, v_fields, p_filters,
            coalesce(p_settings, '{}'::jsonb), (select auth.uid()), (select auth.uid()))
    returning id into v_id;
  else
    update public.view_shares set name = btrim(p_name), audience = p_audience, people = v_people, fields = v_fields,
      filters = p_filters, settings = coalesce(p_settings, '{}'::jsonb), updated_by = (select auth.uid()), updated_at = now()
    where id = p_id and project_id = p_project and page = p_page
    returning id into v_id;
    if v_id is null then raise exception 'View not found' using errcode = 'P0002'; end if;
  end if;
  return v_id;
end $$;

create or replace function public.view_share_delete(p_id uuid)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare v_company uuid;
begin
  select company_id into v_company from public.view_shares where id = p_id;
  if v_company is null or not private.is_manager(v_company) then raise exception 'Not allowed' using errcode = '42501'; end if;
  delete from public.view_shares where id = p_id;
end $$;

-- Staff preview: exactly what a guest audience gets from a published view (or the default, p_share null).
-- p_as: a guest on the project to preview as; null previews the share's audience (all subs when it's for subs).
create or replace function public.view_share_preview(p_project uuid, p_page text, p_share uuid, p_as uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_company uuid;
  s public.view_shares;
  g public.project_guests;
  r public.guest_role;
  f text[];
begin
  select company_id into v_company from public.projects where id = p_project;
  if v_company is null or not private.is_manager(v_company) then raise exception 'Not allowed' using errcode = '42501'; end if;
  if p_share is not null then
    select * into s from public.view_shares where id = p_share and project_id = p_project and page = p_page;
    if s.id is null then raise exception 'View not found' using errcode = 'P0002'; end if;
  end if;
  if p_as is not null then
    select * into g from public.project_guests where project_id = p_project and user_id = p_as;
    if g.user_id is null then raise exception 'Not on this project' using errcode = '22023'; end if;
    r := g.role;
  else
    r := case when s.audience = 'subs' then 'sub'::public.guest_role else 'client'::public.guest_role end;
  end if;
  f := case when s.id is null then private.default_guest_fields(r) else s.fields end;
  return jsonb_build_object('share', s.id, 'fields', to_jsonb(f),
    'items', private.guest_rows(p_project, p_page, r, g.org_name, f, case when s.id is null then '[]'::jsonb else s.filters end));
end $$;

revoke all on function public.guest_views(uuid), public.guest_items(uuid, text, uuid), public.guest_item_counts(),
  public.view_share_save(uuid, text, uuid, text, text, uuid[], text[], jsonb, jsonb), public.view_share_delete(uuid),
  public.view_share_preview(uuid, text, uuid, uuid) from public, anon;
grant execute on function public.guest_views(uuid), public.guest_items(uuid, text, uuid), public.guest_item_counts(),
  public.view_share_save(uuid, text, uuid, text, text, uuid[], text[], jsonb, jsonb), public.view_share_delete(uuid),
  public.view_share_preview(uuid, text, uuid, uuid) to authenticated;

-- ---------- guests stop reading the items table directly ----------
drop policy "see items you are allowed to see" on public.items;
create policy "project staff see items" on public.items for select to authenticated
  using (private.is_project_staff(company_id, project_id));

-- The files policy looked up an item's sub company as the signed-in user; guests can no longer read items,
-- so it goes through a definer helper (same rule as before).
create or replace function private.item_org(iid uuid)
returns text language sql stable security definer set search_path = '' as $$
  select assigned_org from public.items where id = iid
$$;
grant execute on function private.item_org(uuid) to authenticated;
drop policy "see files you are allowed to see" on public.files;
create policy "see files you are allowed to see" on public.files for select to authenticated
  using (private.can_see(company_id, project_id, visibility, private.item_org(item_id)));
