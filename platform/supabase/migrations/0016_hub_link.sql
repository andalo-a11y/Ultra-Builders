-- 0016: one project list, the Hub's (owner OK 2026-12-07; plan docs/adr/plan-hub-main.md §1; DATA-MAP §8n).
-- The Hub's projects are the projects. A website project (punch & tasks, client & sub sharing, schedule notes) is
-- now the website side of one Hub project, linked by projects.hub_ref = the Hub project's id (e.g. "103-granite-ridge").
-- - project_for_hub: opens (or, for owner/admin/office, creates on first use) the website side of a Hub project.
-- - link_hub_project / unlink_hub_project: owner/admin match existing website projects to Hub projects (the owner
--   confirms each match on the Projects → Match page). Nothing is ever deleted here.
-- hub_ref can't be written directly (no column grant); only these functions set it.

alter table public.projects add column if not exists hub_ref text;
alter table public.projects drop constraint if exists projects_hub_ref_shape;
alter table public.projects add constraint projects_hub_ref_shape check (hub_ref is null or hub_ref ~ '^[A-Za-z0-9_.~:@+-]{1,200}$');
create unique index if not exists projects_hub_ref_once on public.projects (company_id, hub_ref) where hub_ref is not null;

create or replace function public.project_for_hub(p_company uuid, p_ref text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare pid uuid; d jsonb;
begin
  if p_ref is null or p_ref !~ '^[A-Za-z0-9_.~:@+-]{1,200}$' then raise exception 'Unknown project'; end if;
  if not private.is_staff(p_company) then raise exception 'Unknown project'; end if;
  select data into d from public.hub_docs where company_id = p_company and path = 'projects/' || p_ref;
  select id into pid from public.projects where company_id = p_company and hub_ref = p_ref;
  if pid is not null then
    if not private.can_view_project(p_company, pid) then
      raise exception 'You''re not on this project yet. Ask the office to add you.';
    end if;
    -- the Hub is the main place: keep the website side's name and address the same as the Hub's
    if d is not null then
      update public.projects set name = left(coalesce(nullif(d->>'name', ''), name), 160),
                                 address = coalesce(left(nullif(d->>'address', ''), 300), address)
       where id = pid and (name is distinct from left(coalesce(nullif(d->>'name', ''), name), 160)
                           or address is distinct from coalesce(left(nullif(d->>'address', ''), 300), address));
    end if;
    return pid;
  end if;
  if not private.is_manager(p_company) then
    raise exception 'This project hasn''t been set up on the website yet. Ask the office to open it once.';
  end if;
  if d is null then raise exception 'Unknown project'; end if;
  insert into public.projects (company_id, name, address, status, hub_ref)
    values (p_company, left(coalesce(nullif(d->>'name', ''), p_ref), 160), left(nullif(d->>'address', ''), 300), 'active', p_ref)
    returning id into pid;
  return pid;
end $$;

create or replace function public.link_hub_project(p_project uuid, p_ref text)
returns void language plpgsql security definer set search_path = '' as $$
declare cid uuid;
begin
  select company_id into cid from public.projects where id = p_project;
  if cid is null or not private.is_admin(cid) then raise exception 'Only owners and admins can match projects'; end if;
  if p_ref is null or p_ref !~ '^[A-Za-z0-9_.~:@+-]{1,200}$'
     or not exists (select 1 from public.hub_docs where company_id = cid and path = 'projects/' || p_ref) then
    raise exception 'That Hub project doesn''t exist';
  end if;
  if exists (select 1 from public.projects where company_id = cid and hub_ref = p_ref and id <> p_project) then
    raise exception 'That Hub project is already matched to another website project';
  end if;
  update public.projects set hub_ref = p_ref where id = p_project;
end $$;

create or replace function public.unlink_hub_project(p_project uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare cid uuid;
begin
  select company_id into cid from public.projects where id = p_project;
  if cid is null or not private.is_admin(cid) then raise exception 'Only owners and admins can match projects'; end if;
  update public.projects set hub_ref = null where id = p_project;
end $$;

revoke all on function public.project_for_hub(uuid, text), public.link_hub_project(uuid, text), public.unlink_hub_project(uuid) from public, anon;
grant execute on function public.project_for_hub(uuid, text), public.link_hub_project(uuid, text), public.unlink_hub_project(uuid) to authenticated;
