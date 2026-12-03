-- Ultra Builders platform — foundation schema
-- Every business table carries company_id and is protected by Row-Level Security (RLS).
-- The database itself refuses to return another company's rows, even if app code has a bug.
--
-- Roles
--   company roles (staff):  owner, admin, office, field
--   project guest roles:    client, architect, sub
-- Visibility on every shareable record (default internal):
--   internal  -> company staff only
--   client    -> + clients and architects on that project
--   subs      -> + the sub company the item is assigned to
--   everyone  -> all guests on that project (subs still only see items assigned to their company)

create extension if not exists pgcrypto with schema extensions;

create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated;

-- ---------- types ----------
create type public.company_role as enum ('owner', 'admin', 'office', 'field');
create type public.guest_role   as enum ('client', 'architect', 'sub');
create type public.visibility   as enum ('internal', 'client', 'subs', 'everyone');
create type public.item_kind    as enum ('punch', 'task', 'change_order', 'rfi');
create type public.project_status as enum ('lead', 'active', 'closeout', 'closed');

-- ---------- tables ----------
create table public.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  full_name   text,
  email       text,
  created_at  timestamptz not null default now()
);

create table public.companies (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (char_length(name) between 1 and 120),
  created_by  uuid references auth.users (id) default auth.uid(),
  created_at  timestamptz not null default now()
);

create table public.company_members (
  company_id  uuid not null references public.companies (id) on delete cascade,
  user_id     uuid not null references auth.users (id) on delete cascade,
  role        public.company_role not null,
  title       text,
  created_at  timestamptz not null default now(),
  primary key (company_id, user_id)
);
create index on public.company_members (user_id);

create table public.projects (
  id          uuid primary key default gen_random_uuid(),
  company_id  uuid not null references public.companies (id) on delete cascade,
  name        text not null check (char_length(name) between 1 and 160),
  address     text,
  client_name text,
  status      public.project_status not null default 'active',
  start_date  date,
  end_date    date,
  created_by  uuid references auth.users (id) default auth.uid(),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index on public.projects (company_id);

-- Field staff see only the projects they are assigned to.
create table public.project_assignments (
  project_id  uuid not null references public.projects (id) on delete cascade,
  user_id     uuid not null references auth.users (id) on delete cascade,
  company_id  uuid not null references public.companies (id) on delete cascade,
  created_at  timestamptz not null default now(),
  primary key (project_id, user_id)
);
create index on public.project_assignments (user_id);

-- Outside people (clients, architects, subs) are guests on individual projects.
create table public.project_guests (
  project_id  uuid not null references public.projects (id) on delete cascade,
  user_id     uuid not null references auth.users (id) on delete cascade,
  company_id  uuid not null references public.companies (id) on delete cascade,
  role        public.guest_role not null,
  org_name    text,           -- the sub's company name; subs see only items assigned to this org
  invited_by  uuid references auth.users (id),
  created_at  timestamptz not null default now(),
  primary key (project_id, user_id),
  check (role <> 'sub' or org_name is not null)
);
create index on public.project_guests (user_id);

create table public.invitations (
  id          uuid primary key default gen_random_uuid(),
  company_id  uuid not null references public.companies (id) on delete cascade,
  email       text not null,
  role        public.company_role,     -- staff invite
  project_id  uuid references public.projects (id) on delete cascade,
  guest_role  public.guest_role,       -- guest invite (needs project_id)
  org_name    text,
  token_hash  text not null unique,
  expires_at  timestamptz not null default now() + interval '14 days',
  accepted_at timestamptz,
  accepted_by uuid references auth.users (id),
  invited_by  uuid references auth.users (id) default auth.uid(),
  created_at  timestamptz not null default now(),
  check ((role is not null and guest_role is null and project_id is null)
      or (role is null and guest_role is not null and project_id is not null)),
  check (role is distinct from 'owner')
);

-- One item model: punch items, tasks, change orders and RFIs share the same card.
create table public.items (
  id            uuid primary key default gen_random_uuid(),
  company_id    uuid not null references public.companies (id) on delete cascade,
  project_id    uuid not null references public.projects (id) on delete cascade,
  kind          public.item_kind not null default 'punch',
  title         text not null check (char_length(title) between 1 and 500),
  status        text not null default 'todo',
  location      text,
  priority      text check (priority in ('high', 'med', 'low')),
  due_date      date,
  end_date      date,
  description   text,
  checklist     jsonb not null default '[]'::jsonb check (jsonb_typeof(checklist) = 'array'),
  assignee_ids  uuid[] not null default '{}',
  assigned_org  text,                -- sub company this item is assigned to
  ball_in_court uuid references auth.users (id),
  visibility    public.visibility not null default 'internal',
  position      double precision not null default 0,
  source_url    text,
  created_by    uuid references auth.users (id) default auth.uid(),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  closed_at     timestamptz,
  check (
    (kind = 'change_order' and status in ('draft', 'sent', 'approved', 'rejected', 'invoiced'))
    or (kind <> 'change_order' and status in ('todo', 'doing', 'done'))
  )
);
create index on public.items (company_id);
create index on public.items (project_id, status);
create index on public.items using gin (assignee_ids);

-- Money lives in its own table so client/sub queries can never read it (RLS is per row, not per column).
create table public.item_costs (
  item_id     uuid primary key references public.items (id) on delete cascade,
  company_id  uuid not null references public.companies (id) on delete cascade,
  amount      numeric(12, 2),
  cost_code   text,
  notes       text,
  updated_at  timestamptz not null default now()
);
create index on public.item_costs (company_id);

create table public.comments (
  id          uuid primary key default gen_random_uuid(),
  company_id  uuid not null references public.companies (id) on delete cascade,
  project_id  uuid not null references public.projects (id) on delete cascade,
  item_id     uuid not null references public.items (id) on delete cascade,
  author_id   uuid not null references auth.users (id) default auth.uid(),
  body        text not null check (char_length(body) between 1 and 5000),
  shared      boolean not null default false,  -- false = staff-only note
  created_at  timestamptz not null default now()
);
create index on public.comments (item_id);

create table public.files (
  id           uuid primary key default gen_random_uuid(),
  company_id   uuid not null references public.companies (id) on delete cascade,
  project_id   uuid not null references public.projects (id) on delete cascade,
  item_id      uuid references public.items (id) on delete cascade,
  storage_path text not null unique,
  name         text not null,
  content_type text,
  size_bytes   bigint,
  visibility   public.visibility not null default 'internal',
  uploaded_by  uuid references auth.users (id) default auth.uid(),
  created_at   timestamptz not null default now()
);
create index on public.files (project_id);
create index on public.files (item_id);

-- Append-only audit trail. Written only by triggers; nobody can edit or delete it.
create table public.activity_log (
  id          bigint generated always as identity primary key,
  company_id  uuid not null references public.companies (id) on delete cascade,
  project_id  uuid,
  entity      text not null,
  entity_id   uuid,
  action      text not null,
  actor_id    uuid,
  before      jsonb,
  after       jsonb,
  at          timestamptz not null default now()
);
create index on public.activity_log (company_id, at desc);
create index on public.activity_log (entity_id);

create table public.user_preferences (
  user_id     uuid primary key references auth.users (id) on delete cascade,
  prefs       jsonb not null default '{}'::jsonb,
  updated_at  timestamptz not null default now()
);

-- ---------- helper functions (private schema: not callable through the API) ----------
create or replace function private.company_role(cid uuid)
returns public.company_role language sql stable security definer set search_path = '' as $$
  select role from public.company_members where company_id = cid and user_id = (select auth.uid())
$$;

create or replace function private.is_staff(cid uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.company_members where company_id = cid and user_id = (select auth.uid()))
$$;

create or replace function private.is_manager(cid uuid)  -- owner, admin, office: all projects, money
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.company_members
                 where company_id = cid and user_id = (select auth.uid()) and role in ('owner', 'admin', 'office'))
$$;

create or replace function private.is_admin(cid uuid)    -- owner, admin: people, settings, export
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.company_members
                 where company_id = cid and user_id = (select auth.uid()) and role in ('owner', 'admin'))
$$;

create or replace function private.is_assigned(pid uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.project_assignments a
                 join public.company_members m on m.company_id = a.company_id and m.user_id = a.user_id
                 where a.project_id = pid and a.user_id = (select auth.uid()))
$$;

-- Staff who may work on a project: managers (all projects) or assigned field staff.
create or replace function private.is_project_staff(cid uuid, pid uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select private.is_manager(cid) or (private.is_staff(cid) and private.is_assigned(pid))
$$;

create or replace function private.guest_role(pid uuid)
returns public.guest_role language sql stable security definer set search_path = '' as $$
  select role from public.project_guests where project_id = pid and user_id = (select auth.uid())
$$;

create or replace function private.guest_org(pid uuid)
returns text language sql stable security definer set search_path = '' as $$
  select org_name from public.project_guests where project_id = pid and user_id = (select auth.uid())
$$;

create or replace function private.can_view_project(cid uuid, pid uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select private.is_project_staff(cid, pid)
      or exists (select 1 from public.project_guests g
                 where g.project_id = pid and g.company_id = cid and g.user_id = (select auth.uid()))
$$;

-- The single visibility rule used by items, files and comments.
create or replace function private.can_see(cid uuid, pid uuid, vis public.visibility, org text)
returns boolean language plpgsql stable security definer set search_path = '' as $$
declare
  g public.guest_role;
  gorg text;
begin
  if private.is_project_staff(cid, pid) then
    return true;
  end if;
  select role, org_name into g, gorg from public.project_guests
   where project_id = pid and company_id = cid and user_id = (select auth.uid());
  if g is null then
    return false;
  end if;
  if g in ('client', 'architect') then
    return vis in ('client', 'everyone');
  end if;
  -- subs: only items shared with subs AND assigned to their own company
  return vis in ('subs', 'everyone') and org is not null and lower(org) = lower(gorg);
end $$;

create or replace function private.can_see_item(iid uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.items i
                 where i.id = iid and private.can_see(i.company_id, i.project_id, i.visibility, i.assigned_org))
$$;

create or replace function private.shares_context(other uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select other = (select auth.uid())
    or exists (select 1 from public.company_members a join public.company_members b using (company_id)
               where a.user_id = (select auth.uid()) and b.user_id = other)
    or exists (select 1 from public.project_guests g join public.company_members m on m.company_id = g.company_id
               where (g.user_id = (select auth.uid()) and m.user_id = other)
                  or (g.user_id = other and m.user_id = (select auth.uid())))
$$;

grant execute on all functions in schema private to authenticated;

-- ---------- integrity triggers ----------
-- company_id is always copied from the parent row, so nobody can file a record under another company.
create or replace function private.set_company_from_project()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  select company_id into new.company_id from public.projects where id = new.project_id;
  if new.company_id is null then raise exception 'project not found'; end if;
  return new;
end $$;

create or replace function private.set_company_from_item()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  select company_id, project_id into new.company_id, new.project_id from public.items where id = new.item_id;
  if new.company_id is null then raise exception 'item not found'; end if;
  return new;
end $$;

create trigger t_company before insert or update of project_id, company_id on public.items
  for each row execute function private.set_company_from_project();
create trigger t_company before insert or update of project_id, company_id on public.project_assignments
  for each row execute function private.set_company_from_project();
create trigger t_company before insert or update of project_id, company_id on public.project_guests
  for each row execute function private.set_company_from_project();
create trigger t_company before insert or update of project_id, company_id on public.files
  for each row execute function private.set_company_from_project();
create trigger t_company before insert or update of item_id, company_id, project_id on public.comments
  for each row execute function private.set_company_from_item();

create or replace function private.set_cost_company()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  select company_id into new.company_id from public.items where id = new.item_id;
  new.updated_at := now();
  return new;
end $$;
create trigger t_company before insert or update on public.item_costs
  for each row execute function private.set_cost_company();

create or replace function private.touch()
returns trigger language plpgsql as $$
begin new.updated_at := now(); return new; end $$;
create trigger t_touch before update on public.items for each row execute function private.touch();
create trigger t_touch before update on public.projects for each row execute function private.touch();

-- Items: stamp closed_at; only managers may change who can see an item.
create or replace function private.item_rules()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and new.visibility is distinct from old.visibility
     and not private.is_manager(new.company_id) and (select auth.uid()) is not null then
    raise exception 'Only owners, admins and office staff can change who sees an item';
  end if;
  if tg_op = 'INSERT' and new.visibility <> 'internal'
     and not private.is_manager(new.company_id) and (select auth.uid()) is not null then
    raise exception 'Only owners, admins and office staff can share an item';
  end if;
  if new.status in ('done', 'approved', 'invoiced', 'rejected') then
    new.closed_at := coalesce(old.closed_at, now());
  else
    new.closed_at := null;
  end if;
  return new;
end $$;
create trigger t_rules before insert or update on public.items
  for each row execute function private.item_rules();

-- Company must always keep at least one owner.
create or replace function private.keep_an_owner()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.companies where id = old.company_id) then
    return coalesce(new, old);  -- the company itself is being deleted
  end if;
  if (tg_op = 'DELETE' and old.role = 'owner') or (tg_op = 'UPDATE' and old.role = 'owner' and new.role <> 'owner') then
    if not exists (select 1 from public.company_members
                   where company_id = old.company_id and role = 'owner' and user_id <> old.user_id) then
      raise exception 'A company must keep at least one owner';
    end if;
  end if;
  if tg_op = 'UPDATE' and new.role = 'owner' and old.role <> 'owner'
     and private.company_role(new.company_id) is distinct from 'owner' and (select auth.uid()) is not null then
    raise exception 'Only an owner can make someone an owner';
  end if;
  return coalesce(new, old);
end $$;
create trigger t_owner before update or delete on public.company_members
  for each row execute function private.keep_an_owner();

-- ---------- activity log ----------
create or replace function private.log_change()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  rec jsonb := to_jsonb(coalesce(new, old));
  cid uuid := (rec ->> 'company_id')::uuid;
begin
  if tg_table_name = 'companies' then cid := (rec ->> 'id')::uuid; end if;
  -- a whole company being deleted: nothing to log against
  if not exists (select 1 from public.companies where id = cid) then return coalesce(new, old); end if;
  insert into public.activity_log (company_id, project_id, entity, entity_id, action, actor_id, before, after)
  values (
    cid,
    case when tg_table_name = 'projects' then (rec ->> 'id')::uuid else (rec ->> 'project_id')::uuid end,
    tg_table_name,
    coalesce((rec ->> 'id')::uuid, (rec ->> 'item_id')::uuid, (rec ->> 'user_id')::uuid),
    lower(tg_op),
    (select auth.uid()),
    case when tg_op <> 'INSERT' then to_jsonb(old) end,
    case when tg_op <> 'DELETE' then to_jsonb(new) end
  );
  return coalesce(new, old);
end $$;

create trigger t_log after insert or update or delete on public.projects for each row execute function private.log_change();
create trigger t_log after insert or update or delete on public.items for each row execute function private.log_change();
create trigger t_log after insert or update or delete on public.item_costs for each row execute function private.log_change();
create trigger t_log after insert or update or delete on public.company_members for each row execute function private.log_change();
create trigger t_log after insert or update or delete on public.project_guests for each row execute function private.log_change();
create trigger t_log after insert or update or delete on public.project_assignments for each row execute function private.log_change();
create trigger t_log after insert or delete on public.files for each row execute function private.log_change();
create trigger t_log after insert or delete on public.comments for each row execute function private.log_change();

-- Profiles are created automatically when someone signs up.
create or replace function private.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, email, full_name)
  values (new.id, new.email, coalesce(new.raw_user_meta_data ->> 'full_name', split_part(new.email, '@', 1)))
  on conflict (id) do nothing;
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function private.handle_new_user();

-- ---------- Row-Level Security ----------
alter table public.profiles            enable row level security;
alter table public.companies           enable row level security;
alter table public.company_members     enable row level security;
alter table public.projects            enable row level security;
alter table public.project_assignments enable row level security;
alter table public.project_guests      enable row level security;
alter table public.invitations         enable row level security;
alter table public.items               enable row level security;
alter table public.item_costs          enable row level security;
alter table public.comments            enable row level security;
alter table public.files               enable row level security;
alter table public.activity_log        enable row level security;
alter table public.user_preferences    enable row level security;

-- profiles
create policy "see people you work with" on public.profiles for select to authenticated
  using (private.shares_context(id));
create policy "edit own profile" on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- companies (created only through create_company())
create policy "staff and guests see their companies" on public.companies for select to authenticated
  using (private.is_staff(id)
         or exists (select 1 from public.project_guests g where g.company_id = id and g.user_id = (select auth.uid())));
create policy "admins rename company" on public.companies for update to authenticated
  using (private.is_admin(id)) with check (private.is_admin(id));

-- company_members
create policy "staff see coworkers" on public.company_members for select to authenticated
  using (private.is_staff(company_id));
create policy "admins add staff" on public.company_members for insert to authenticated
  with check (private.is_admin(company_id) and (role <> 'owner' or private.company_role(company_id) = 'owner'));
create policy "admins change staff" on public.company_members for update to authenticated
  using (private.is_admin(company_id)) with check (private.is_admin(company_id));
create policy "admins remove staff or leave" on public.company_members for delete to authenticated
  using (private.is_admin(company_id) or user_id = (select auth.uid()));

-- projects
create policy "see own projects" on public.projects for select to authenticated
  using (private.can_view_project(company_id, id));
create policy "managers create projects" on public.projects for insert to authenticated
  with check (private.is_manager(company_id));
create policy "managers edit projects" on public.projects for update to authenticated
  using (private.is_manager(company_id)) with check (private.is_manager(company_id));
create policy "admins delete projects" on public.projects for delete to authenticated
  using (private.is_admin(company_id));

-- project_assignments
create policy "staff see assignments" on public.project_assignments for select to authenticated
  using (private.is_staff(company_id));
create policy "managers assign" on public.project_assignments for all to authenticated
  using (private.is_manager(company_id))
  with check (private.is_manager(company_id)
              and exists (select 1 from public.company_members m where m.company_id = project_assignments.company_id
                          and m.user_id = project_assignments.user_id));

-- project_guests
create policy "see guests on your projects" on public.project_guests for select to authenticated
  using (private.is_project_staff(company_id, project_id) or user_id = (select auth.uid()));
create policy "managers manage guests" on public.project_guests for all to authenticated
  using (private.is_manager(company_id)) with check (private.is_manager(company_id));

-- invitations (accepted through accept_invitation())
create policy "managers see invites" on public.invitations for select to authenticated
  using (private.is_manager(company_id));
create policy "managers revoke invites" on public.invitations for delete to authenticated
  using (private.is_manager(company_id));

-- items
create policy "see items you are allowed to see" on public.items for select to authenticated
  using (private.can_see(company_id, project_id, visibility, assigned_org));
create policy "project staff add items" on public.items for insert to authenticated
  with check (private.is_project_staff(company_id, project_id));
create policy "project staff edit items" on public.items for update to authenticated
  using (private.is_project_staff(company_id, project_id))
  with check (private.is_project_staff(company_id, project_id));
create policy "managers delete items" on public.items for delete to authenticated
  using (private.is_manager(company_id));

-- item_costs: managers only. Field staff, clients and subs never see money.
create policy "managers see costs" on public.item_costs for select to authenticated
  using (private.is_manager(company_id));
create policy "managers write costs" on public.item_costs for all to authenticated
  using (private.is_manager(company_id)) with check (private.is_manager(company_id));

-- comments
create policy "see comments on visible items" on public.comments for select to authenticated
  using (private.can_see_item(item_id) and (shared or private.is_project_staff(company_id, project_id)));
create policy "comment on visible items" on public.comments for insert to authenticated
  with check (author_id = (select auth.uid())
              and private.can_see_item(item_id)
              and (shared or private.is_project_staff(company_id, project_id)));
create policy "delete own comment" on public.comments for delete to authenticated
  using (author_id = (select auth.uid()) or private.is_manager(company_id));

-- files
create policy "see files you are allowed to see" on public.files for select to authenticated
  using (private.can_see(company_id, project_id, visibility,
                         (select i.assigned_org from public.items i where i.id = files.item_id)));
create policy "project staff upload" on public.files for insert to authenticated
  with check (private.is_project_staff(company_id, project_id)
              and (visibility = 'internal' or private.is_manager(company_id)));
create policy "managers edit files" on public.files for update to authenticated
  using (private.is_manager(company_id)) with check (private.is_manager(company_id));
create policy "managers or uploader delete files" on public.files for delete to authenticated
  using (private.is_manager(company_id) or uploaded_by = (select auth.uid()));

-- activity_log: read-only for managers; no insert/update/delete policies at all.
create policy "managers read activity" on public.activity_log for select to authenticated
  using (private.is_manager(company_id));
revoke insert, update, delete, truncate on public.activity_log from authenticated, anon;

-- user_preferences
create policy "own preferences" on public.user_preferences for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- Anonymous visitors get nothing.
revoke all on all tables in schema public from anon;

-- ---------- RPCs ----------
create or replace function public.create_company(company_name text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare cid uuid;
begin
  if (select auth.uid()) is null then raise exception 'Sign in first'; end if;
  insert into public.companies (name, created_by) values (trim(company_name), (select auth.uid())) returning id into cid;
  insert into public.company_members (company_id, user_id, role) values (cid, (select auth.uid()), 'owner');
  return cid;
end $$;

-- Returns the raw token once; only its hash is stored.
create or replace function public.create_invitation(
  p_company uuid, p_email text, p_role public.company_role default null,
  p_project uuid default null, p_guest_role public.guest_role default null, p_org text default null)
returns text language plpgsql security definer set search_path = '' as $$
declare tok text := encode(extensions.gen_random_bytes(24), 'hex');
begin
  if p_role is not null and not private.is_admin(p_company) then
    raise exception 'Only owners and admins can invite staff';
  end if;
  if p_guest_role is not null and not private.is_manager(p_company) then
    raise exception 'Only owners, admins and office staff can invite guests';
  end if;
  if p_guest_role = 'sub' and nullif(trim(p_org), '') is null then
    raise exception 'Enter the sub''s company name so they only see their own items';
  end if;
  if p_project is not null and not exists (select 1 from public.projects where id = p_project and company_id = p_company) then
    raise exception 'Project not found';
  end if;
  insert into public.invitations (company_id, email, role, project_id, guest_role, org_name, token_hash)
  values (p_company, lower(trim(p_email)), p_role, p_project, p_guest_role, nullif(trim(p_org), ''),
          encode(extensions.digest(tok, 'sha256'), 'hex'));
  return tok;
end $$;

create or replace function public.accept_invitation(p_token text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  inv public.invitations;
  me_email text;
begin
  if (select auth.uid()) is null then raise exception 'Sign in first'; end if;
  select * into inv from public.invitations
   where token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex');
  if inv.id is null then raise exception 'This invitation link is not valid'; end if;
  if inv.accepted_at is not null then raise exception 'This invitation was already used'; end if;
  if inv.expires_at < now() then raise exception 'This invitation has expired'; end if;
  select lower(email) into me_email from auth.users where id = (select auth.uid());
  if me_email is distinct from inv.email then
    raise exception 'This invitation was sent to a different email address';
  end if;
  if inv.role is not null then
    insert into public.company_members (company_id, user_id, role) values (inv.company_id, (select auth.uid()), inv.role)
    on conflict (company_id, user_id) do nothing;
  else
    insert into public.project_guests (project_id, company_id, user_id, role, org_name, invited_by)
    values (inv.project_id, inv.company_id, (select auth.uid()), inv.guest_role, inv.org_name, inv.invited_by)
    on conflict (project_id, user_id) do update set role = excluded.role, org_name = excluded.org_name;
  end if;
  update public.invitations set accepted_at = now(), accepted_by = (select auth.uid()) where id = inv.id;
  return jsonb_build_object('company_id', inv.company_id, 'project_id', inv.project_id);
end $$;

-- Full export of one company's records (files are exported separately from storage).
create or replace function public.export_company(p_company uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_admin(p_company) then raise exception 'Only owners and admins can export'; end if;
  return jsonb_build_object(
    'exported_at', now(),
    'company', (select to_jsonb(c) from public.companies c where c.id = p_company),
    'members', (select coalesce(jsonb_agg(m), '[]') from public.company_members m where m.company_id = p_company),
    'projects', (select coalesce(jsonb_agg(p), '[]') from public.projects p where p.company_id = p_company),
    'assignments', (select coalesce(jsonb_agg(a), '[]') from public.project_assignments a where a.company_id = p_company),
    'guests', (select coalesce(jsonb_agg(g), '[]') from public.project_guests g where g.company_id = p_company),
    'items', (select coalesce(jsonb_agg(i), '[]') from public.items i where i.company_id = p_company),
    'item_costs', (select coalesce(jsonb_agg(x), '[]') from public.item_costs x where x.company_id = p_company),
    'comments', (select coalesce(jsonb_agg(x), '[]') from public.comments x where x.company_id = p_company),
    'files', (select coalesce(jsonb_agg(x), '[]') from public.files x where x.company_id = p_company),
    'activity', (select coalesce(jsonb_agg(x order by x.at), '[]') from public.activity_log x where x.company_id = p_company)
  );
end $$;

revoke execute on function public.create_company(text) from anon, public;
revoke execute on function public.create_invitation(uuid, text, public.company_role, uuid, public.guest_role, text) from anon, public;
revoke execute on function public.accept_invitation(text) from anon, public;
revoke execute on function public.export_company(uuid) from anon, public;
grant execute on function public.create_company(text) to authenticated;
grant execute on function public.create_invitation(uuid, text, public.company_role, uuid, public.guest_role, text) to authenticated;
grant execute on function public.accept_invitation(text) to authenticated;
grant execute on function public.export_company(uuid) to authenticated;

-- ---------- file storage (Supabase Storage) ----------
-- Path convention: <company_id>/<project_id>/<file_id>/<name>. Reads go through the files table rules.
do $$
begin
  if exists (select 1 from information_schema.schemata where schema_name = 'storage') then
    insert into storage.buckets (id, name, public) values ('project-files', 'project-files', false)
      on conflict (id) do nothing;
    execute $p$create policy "read files you can see" on storage.objects for select to authenticated
      using (bucket_id = 'project-files' and exists (select 1 from public.files f where f.storage_path = name))$p$;
    execute $p$create policy "staff upload to own company" on storage.objects for insert to authenticated
      with check (bucket_id = 'project-files'
                  and private.is_project_staff((storage.foldername(name))[1]::uuid, (storage.foldername(name))[2]::uuid))$p$;
    execute $p$create policy "managers delete files" on storage.objects for delete to authenticated
      using (bucket_id = 'project-files' and private.is_manager((storage.foldername(name))[1]::uuid))$p$;
  end if;
end $$;
