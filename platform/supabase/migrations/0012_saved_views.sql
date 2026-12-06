-- Shared company views (views plan step 4, docs/adr/plan-views-and-motion.md; DATA-MAP §8j).
-- A saved view is only display settings for a list (which fields show, filters, sort, grouping): never the rows.
-- A view changes what you see, never what you may see: rows still come through each person's own RLS.
-- Everyone in the company can use company views; owner/admin/office create, change and delete them.

create table public.saved_views (
  id          uuid primary key default gen_random_uuid(),
  company_id  uuid not null references public.companies (id) on delete cascade,
  page        text not null check (page ~ '^[a-z0-9:_-]{1,60}$'),
  name        text not null check (char_length(btrim(name)) between 1 and 40),
  settings    jsonb not null default '{}'::jsonb
              check (jsonb_typeof(settings) = 'object' and octet_length(settings::text) <= 16384),
  created_by  uuid references auth.users (id) on delete set null,
  updated_by  uuid references auth.users (id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index saved_views_company_page on public.saved_views (company_id, page);

alter table public.saved_views enable row level security;
revoke all on public.saved_views from public, anon, authenticated;
grant select on public.saved_views to authenticated;
create policy saved_views_read on public.saved_views for select to authenticated
  using (private.is_staff(company_id));
-- no insert/update/delete policies: writes only through the functions below

-- create (p_id null) or change a company view; returns its id
create or replace function public.saved_view_save(p_company uuid, p_page text, p_id uuid, p_name text, p_settings jsonb)
returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare v_id uuid;
begin
  if not private.is_manager(p_company) then raise exception 'Not allowed' using errcode = '42501'; end if;
  if p_id is null then
    if (select count(*) from public.saved_views where company_id = p_company and page = p_page) >= 30 then
      raise exception 'Too many company views on this page (30 max)' using errcode = '54000';
    end if;
    insert into public.saved_views (company_id, page, name, settings, created_by, updated_by)
    values (p_company, p_page, btrim(p_name), coalesce(p_settings, '{}'::jsonb), (select auth.uid()), (select auth.uid()))
    returning id into v_id;
  else
    update public.saved_views set name = btrim(p_name), settings = coalesce(p_settings, '{}'::jsonb),
      updated_by = (select auth.uid()), updated_at = now()
    where id = p_id and company_id = p_company and page = p_page
    returning id into v_id;
    if v_id is null then raise exception 'View not found' using errcode = 'P0002'; end if;
  end if;
  return v_id;
end $$;

create or replace function public.saved_view_delete(p_id uuid)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare v_company uuid;
begin
  select company_id into v_company from public.saved_views where id = p_id;
  if v_company is null or not private.is_manager(v_company) then raise exception 'Not allowed' using errcode = '42501'; end if;
  delete from public.saved_views where id = p_id;
end $$;

revoke all on function public.saved_view_save(uuid, text, uuid, text, jsonb), public.saved_view_delete(uuid) from public, anon;
grant execute on function public.saved_view_save(uuid, text, uuid, text, jsonb), public.saved_view_delete(uuid) to authenticated;
