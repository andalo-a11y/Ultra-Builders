-- 0024: Portals (owner decisions 2026-12-07, all approved; design docs/design/portals.html; DATA-MAP §8r "Portals").
-- - One portal per person or company (a contact in the new contact directory: client, sub, architect or other),
--   across their projects. Staff (owner / admin / office) pick which Hub screens they get ("Their menu"), which items
--   and which details. Guests open the SAME Project Hub page; every row and field they get is built here.
-- - Reuses 0022 for every rule about what may go out: the per-screen allow-lists (private.hub_guest_field_ok), locked
--   keys (private.hub_locked_key), money rules and cost-plus (private.hub_page_role_ok), the per-item gate
--   (private.hub_gate_ok, hub_item_tags) and the row builder (private.hub_rows). None of those functions is changed.
-- - Each portal project is written into 0022's tables (one hub_portals row per portal × project, one view_shares row per
--   switched-on screen, audience 'people' = the portal's signed-in people) by private.portal_sync, so files
--   (hub_guest_file_ok / /_blob), guest uploads, RFI questions and the storage rules keep working unchanged.
-- - New: Overview and Calendar screens (their own allow-lists here), the guest Hub reads in the Hub's own record shape
--   (portal_hub_read: only allowed records, only allowed keys), "Open as them" for staff (read only), and one narrow
--   guest write: a sub marks its OWN punch item Done (portal_punch_done).
-- - EAS Framing is our payroll crew: never a contact, a sub or a portal (refused here and by a CHECK).
-- - Old share-v2 pages (0022, never live) are replaced: removed here, and the old staff save functions are retired.
-- Guests never read contacts, portals, hub_docs, hub_item_tags, hub_portals or view_shares directly.

-- ---------- EAS Framing guard ----------
create or replace function private.is_payroll_crew(t text)
returns boolean language sql immutable set search_path = '' as $$
  select coalesce(lower(regexp_replace(coalesce(t, ''), '[^A-Za-z]', '', 'g')) like 'easframing%', false)
$$;

-- ---------- the office phone guests see ("Your contact: <company> office") ----------
alter table public.companies add column if not exists contact_phone text;
alter table public.companies drop constraint if exists companies_contact_phone_check;
alter table public.companies add constraint companies_contact_phone_check
  check (contact_phone is null or contact_phone ~ '^[0-9+(). -]{7,30}$');

-- ---------- contact directory (C2 contact data only; never tax IDs, bank or insurance numbers) ----------
create table if not exists public.contacts (
  id          uuid primary key default gen_random_uuid(),
  company_id  uuid not null references public.companies (id) on delete cascade,
  name        text not null check (char_length(btrim(name)) between 1 and 120),
  org         text check (org is null or char_length(btrim(org)) between 1 and 120),
  kind        text not null check (kind in ('client', 'sub', 'architect', 'other')),
  trade       text check (trade is null or char_length(btrim(trade)) between 1 and 60),
  email       text not null check (char_length(email) <= 254 and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' and email = lower(btrim(email))),
  phone       text check (phone is null or phone ~ '^[0-9+(). -]{7,30}$'),
  created_by  uuid references auth.users (id) on delete set null,
  updated_by  uuid references auth.users (id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  check (kind <> 'sub' or org is not null),
  check (not private.is_payroll_crew(name) and not private.is_payroll_crew(org))
);
create unique index if not exists contacts_email on public.contacts (company_id, email);
alter table public.contacts enable row level security;
revoke all on public.contacts from public, anon, authenticated;
grant select on public.contacts to authenticated;
drop policy if exists contacts_read on public.contacts;
create policy contacts_read on public.contacts for select to authenticated using (private.is_staff(company_id));

-- ---------- portals ----------
create table if not exists public.portals (
  id          uuid primary key default gen_random_uuid(),
  company_id  uuid not null references public.companies (id) on delete cascade,
  contact_id  uuid not null unique references public.contacts (id) on delete cascade,
  invite_hash text unique,
  invite_at   timestamptz,
  created_by  uuid references auth.users (id) on delete set null,
  updated_by  uuid references auth.users (id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create table if not exists public.portal_projects (
  portal_id   uuid not null references public.portals (id) on delete cascade,
  project_id  uuid not null references public.projects (id) on delete cascade,
  company_id  uuid not null references public.companies (id) on delete cascade,
  added_by    uuid references auth.users (id) on delete set null,
  added_at    timestamptz not null default now(),
  primary key (portal_id, project_id)
);
create index if not exists portal_projects_project on public.portal_projects (project_id);

-- Screens of "Their menu": the Hub's own tab names.
create or replace function private.portal_screen_list()
returns text[] language sql immutable set search_path = '' as $$
  select array['overview', 'calendar', 'schedule', 'punch', 'rfis', 'photos', 'documents', 'closeout',
               'changes', 'draws', 'invoices', 'estimates', 'budget']
$$;
-- The 0022 section behind each screen (overview and calendar have their own rules here).
create or replace function private.portal_page(p_screen text)
returns text language sql immutable set search_path = '' as $$
  select case p_screen when 'schedule' then 'hub-phases' when 'punch' then 'hub-punch' when 'rfis' then 'hub-rfis'
                       when 'photos' then 'hub-photos' when 'documents' then 'hub-documents' when 'closeout' then 'hub-closeout'
                       when 'changes' then 'hub-changeorders' when 'draws' then 'hub-draws' when 'invoices' then 'hub-invoices'
                       when 'estimates' then 'hub-estimates' when 'budget' then 'hub-budget' end
$$;
-- The Hub collection a screen reads (and the two summaries a guest page reads for estimates and the budget).
create or replace function private.portal_coll_screen(p_coll text)
returns text language sql immutable set search_path = '' as $$
  select case p_coll when 'phases' then 'schedule' when 'punch' then 'punch' when 'rfis' then 'rfis' when 'photos' then 'photos'
                     when 'documents' then 'documents' when 'closeout' then 'closeout' when 'changeOrders' then 'changes'
                     when 'draws' then 'draws' when 'invoices' then 'invoices' when 'events' then 'calendar'
                     -- estimates and the budget go out as category subtotals only, under their own names (the Hub's
                     -- own estimates list is never sent to guests)
                     when 'summary-estimates' then 'estimates' when 'summary-budget' then 'budget' end
$$;
-- Details a guest may be given per screen: 0022's lists, plus Overview and Calendar. Locked keys never.
create or replace function private.portal_field_ok(p_screen text, k text)
returns boolean language sql immutable set search_path = '' as $$
  select coalesce(case p_screen
           when 'overview' then k in ('address', 'progress', 'comingup', 'contact')
           when 'calendar' then k in ('time', 'status', 'location', 'notes')
           else private.portal_page(p_screen) is not null and private.hub_guest_field_ok(private.portal_page(p_screen), k) end, false)
     and not private.hub_locked_key(coalesce(private.portal_page(p_screen), 'hub-' || coalesce(p_screen, '')), k)
$$;
create or replace function private.portal_fields_ok(p_screen text, f text[])
returns boolean language sql immutable set search_path = '' as $$
  select not exists (select 1 from unnest(coalesce(f, '{}')) k where not private.portal_field_ok(p_screen, k))
$$;
-- Subs never get draws, estimates or the budget.
create or replace function private.portal_kind_ok(p_kind text, p_screen text)
returns boolean language sql immutable set search_path = '' as $$
  select not (p_kind = 'sub' and p_screen in ('draws', 'estimates', 'budget'))
$$;
create or replace function private.portal_role(p_kind text)
returns public.guest_role language sql immutable set search_path = '' as $$
  select case p_kind when 'client' then 'client' when 'sub' then 'sub' else 'architect' end::public.guest_role
$$;

create table if not exists public.portal_screens (
  portal_id   uuid not null references public.portals (id) on delete cascade,
  company_id  uuid not null references public.companies (id) on delete cascade,
  screen      text not null check (screen = any (private.portal_screen_list())),
  mode        text not null default 'all' check (mode in ('all', 'open', 'mine', 'pick')),
  fields      text[] not null default '{}' check (cardinality(fields) <= 10),
  pick        text[] not null default '{}' check (cardinality(pick) <= 500),
  updated_by  uuid references auth.users (id) on delete set null,
  updated_at  timestamptz not null default now(),
  primary key (portal_id, screen),
  check (private.portal_fields_ok(screen, fields))
);
-- People who accepted their sign-in link (their verified email matched the contact's).
create table if not exists public.portal_users (
  portal_id   uuid not null references public.portals (id) on delete cascade,
  user_id     uuid not null references auth.users (id) on delete cascade,
  company_id  uuid not null references public.companies (id) on delete cascade,
  accepted_at timestamptz not null default now(),
  primary key (portal_id, user_id)
);
create index if not exists portal_users_user on public.portal_users (user_id);

alter table public.portals enable row level security;
alter table public.portal_projects enable row level security;
alter table public.portal_screens enable row level security;
alter table public.portal_users enable row level security;
revoke all on public.portals, public.portal_projects, public.portal_screens, public.portal_users from public, anon, authenticated;
-- the sign-in link's hash is never readable
grant select (id, company_id, contact_id, invite_at, created_by, updated_by, created_at, updated_at) on public.portals to authenticated;
grant select on public.portal_projects, public.portal_screens, public.portal_users to authenticated;
drop policy if exists portals_read on public.portals;
create policy portals_read on public.portals for select to authenticated using (private.is_manager(company_id));
drop policy if exists portal_projects_read on public.portal_projects;
create policy portal_projects_read on public.portal_projects for select to authenticated using (private.is_manager(company_id));
drop policy if exists portal_screens_read on public.portal_screens;
create policy portal_screens_read on public.portal_screens for select to authenticated using (private.is_manager(company_id));
drop policy if exists portal_users_read on public.portal_users;
create policy portal_users_read on public.portal_users for select to authenticated using (private.is_manager(company_id));

-- Guest rows and 0022 pages created for a portal go with it.
alter table public.project_guests add column if not exists portal_id uuid references public.portals (id) on delete cascade;
alter table public.hub_portals add column if not exists portal_id uuid references public.portals (id) on delete cascade;
alter table public.hub_portals drop constraint if exists hub_portals_portal_project;
alter table public.hub_portals add constraint hub_portals_portal_project unique (portal_id, project_id);

-- ---------- the old share-v2 pages (0022, never live) are replaced by portals ----------
delete from public.view_shares where page like 'hub-%' and portal_id is null;
delete from public.hub_portals where portal_id is null;
revoke execute on function public.hub_share_save(uuid, text, uuid, text, text, uuid[], text[], jsonb, text[]),
  public.hub_share_preview(uuid, text, text[], jsonb, text[]),
  public.hub_portal_save(uuid, uuid, text, text, text, uuid[], jsonb), public.hub_portal_delete(uuid),
  public.hub_portal_preview(uuid, text, text, uuid[], jsonb, uuid) from authenticated;

-- ---------- starting screens ----------
create or replace function private.portal_defaults(p_kind text)
returns jsonb language sql immutable set search_path = '' as $$
  select case p_kind
    when 'sub' then '[{"screen":"overview","fields":["address","progress","comingup","contact"]},
                      {"screen":"schedule","fields":["status","dates","progress"]},
                      {"screen":"punch","fields":["status","location","due","priority","description","checklist","photos"]},
                      {"screen":"rfis","fields":["status","question","reference","dates","answer","photos"]}]'
    when 'client' then '[{"screen":"overview","fields":["address","progress","comingup","contact"]},
                         {"screen":"schedule","fields":["status","dates","progress"]},
                         {"screen":"photos","fields":["photos","building"]}]'
    when 'architect' then '[{"screen":"overview","fields":["address","progress","comingup","contact"]},
                            {"screen":"schedule","fields":["status","dates","progress"]},
                            {"screen":"rfis","fields":["status","question","reference","dates","answer","photos"]},
                            {"screen":"documents","fields":["files","date","discipline","rev","status"]}]'
    else '[{"screen":"overview","fields":["address","progress","comingup","contact"]},
           {"screen":"schedule","fields":["status","dates","progress"]}]' end::jsonb
$$;

-- ---------- write a portal into 0022's tables (pages, sections, guest rows) ----------
create or replace function private.portal_sync(p_portal uuid)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  po public.portals; c public.contacts; v_role public.guest_role; v_org text; v_name text; v_users uuid[];
  pr record; v_hp uuid; sc record;
begin
  select * into po from public.portals where id = p_portal;
  if po.id is null then return; end if;
  select * into c from public.contacts where id = po.contact_id;
  if private.is_payroll_crew(c.name) or private.is_payroll_crew(c.org) then raise exception 'EAS Framing is our own crew' using errcode = '22023'; end if;
  v_role := private.portal_role(c.kind);
  v_org := case when c.kind = 'sub' then btrim(c.org) else nullif(btrim(coalesce(c.org, '')), '') end;
  v_name := left(btrim(coalesce(nullif(btrim(coalesce(c.org, '')), ''), c.name)), 40);
  select coalesce(array_agg(u.user_id order by u.user_id), '{}') into v_users from public.portal_users u where u.portal_id = p_portal;
  -- projects no longer on the portal, and people no longer on it
  delete from public.hub_portals h where h.portal_id = p_portal
     and not exists (select 1 from public.portal_projects pp where pp.portal_id = p_portal and pp.project_id = h.project_id);
  delete from public.project_guests g where g.portal_id = p_portal
     and (not (g.user_id = any (v_users))
          or not exists (select 1 from public.portal_projects pp where pp.portal_id = p_portal and pp.project_id = g.project_id));
  for pr in select p.id, p.company_id from public.portal_projects pp join public.projects p on p.id = pp.project_id
             where pp.portal_id = p_portal and p.company_id = po.company_id loop
    insert into public.project_guests (project_id, company_id, user_id, role, org_name, invited_by, portal_id)
    select pr.id, pr.company_id, u, v_role, v_org, po.created_by, p_portal from unnest(v_users) u
    on conflict (project_id, user_id) do update set role = excluded.role, org_name = excluded.org_name, portal_id = excluded.portal_id;
    insert into public.hub_portals (company_id, project_id, name, audience, people, created_by, updated_by, portal_id)
    values (pr.company_id, pr.id, v_name, 'people', v_users, po.created_by, po.updated_by, p_portal)
    on conflict on constraint hub_portals_portal_project do update set name = excluded.name, people = excluded.people,
      updated_by = excluded.updated_by, updated_at = now()
    returning id into v_hp;
    delete from public.view_shares s where s.portal_id = v_hp and not exists (
      select 1 from public.portal_screens x where x.portal_id = p_portal and private.portal_page(x.screen) = s.page and private.portal_kind_ok(c.kind, x.screen));
    for sc in select x.* from public.portal_screens x
               where x.portal_id = p_portal and private.portal_page(x.screen) is not null and private.portal_kind_ok(c.kind, x.screen) loop
      insert into public.view_shares (company_id, project_id, portal_id, page, name, audience, org, people, fields, filters, pick, item_mode, created_by, updated_by)
      values (pr.company_id, pr.id, v_hp, private.portal_page(sc.screen), v_name, 'people', null, v_users, sc.fields, '[]'::jsonb, sc.pick, sc.mode,
              po.created_by, po.updated_by)
      on conflict (portal_id, page) where portal_id is not null do update
        set name = excluded.name, audience = 'people', org = null, people = excluded.people, fields = excluded.fields, filters = '[]'::jsonb,
            pick = excluded.pick, item_mode = excluded.item_mode, updated_by = excluded.updated_by, updated_at = now();
    end loop;
  end loop;
end $$;

-- ---------- staff: contacts ----------
create or replace function public.contact_save(p_company uuid, p_id uuid, p_name text, p_org text, p_kind text, p_trade text, p_email text, p_phone text)
returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare v_id uuid; v_old text; v_email text := lower(btrim(coalesce(p_email, ''))); po record;
begin
  if p_company is null or not private.is_manager(p_company) then raise exception 'Not allowed' using errcode = '42501'; end if;
  p_name := btrim(coalesce(p_name, '')); p_org := nullif(btrim(coalesce(p_org, '')), ''); p_trade := nullif(btrim(coalesce(p_trade, '')), '');
  p_phone := nullif(btrim(coalesce(p_phone, '')), '');
  if private.is_payroll_crew(p_name) or private.is_payroll_crew(p_org) then
    raise exception 'EAS Framing is our own crew (on payroll), not a sub or a contact.' using errcode = '22023';
  end if;
  if char_length(p_name) not between 1 and 120 then raise exception 'Enter their name' using errcode = '22023'; end if;
  if p_kind is null or p_kind not in ('client', 'sub', 'architect', 'other') then raise exception 'Choose a type' using errcode = '22023'; end if;
  if p_kind = 'sub' and p_org is null then raise exception 'Enter the sub''s company name' using errcode = '22023'; end if;
  if char_length(v_email) > 254 or v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'Enter a valid email address' using errcode = '22023'; end if;
  if p_phone is not null and p_phone !~ '^[0-9+(). -]{7,30}$' then raise exception 'Enter a valid phone number' using errcode = '22023'; end if;
  if exists (select 1 from public.contacts where company_id = p_company and email = v_email and id is distinct from p_id) then
    raise exception 'Someone with that email is already in your contacts' using errcode = '23505';
  end if;
  if p_id is null then
    if (select count(*) from public.contacts where company_id = p_company) >= 2000 then raise exception 'Too many contacts (2,000 max)' using errcode = '54000'; end if;
    insert into public.contacts (company_id, name, org, kind, trade, email, phone, created_by, updated_by)
    values (p_company, p_name, p_org, p_kind, p_trade, v_email, p_phone, (select auth.uid()), (select auth.uid()))
    returning id into v_id;
  else
    select email into v_old from public.contacts where id = p_id and company_id = p_company;
    if v_old is null then raise exception 'Not found' using errcode = 'P0002'; end if;
    update public.contacts set name = p_name, org = p_org, kind = p_kind, trade = p_trade, email = v_email, phone = p_phone,
      updated_by = (select auth.uid()), updated_at = now() where id = p_id returning id into v_id;
    for po in select id from public.portals where contact_id = v_id loop
      -- a new email: whoever signed in with the old one loses access
      if v_old <> v_email then delete from public.portal_users where portal_id = po.id; update public.portals set invite_hash = null where id = po.id; end if;
      perform private.portal_sync(po.id);
    end loop;
  end if;
  return v_id;
end $$;

create or replace function public.company_set_contact_phone(p_company uuid, p_phone text)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  if p_company is null or not private.is_manager(p_company) then raise exception 'Not allowed' using errcode = '42501'; end if;
  p_phone := nullif(btrim(coalesce(p_phone, '')), '');
  if p_phone is not null and p_phone !~ '^[0-9+(). -]{7,30}$' then raise exception 'Enter a valid phone number' using errcode = '22023'; end if;
  update public.companies set contact_phone = p_phone where id = p_company;
end $$;

-- ---------- staff: portals ----------
create or replace function private.portal_manage(p_portal uuid)
returns uuid language plpgsql stable security definer set search_path = '' as $$
declare v_company uuid;
begin
  select company_id into v_company from public.portals where id = p_portal;
  if v_company is null or not private.is_manager(v_company) then raise exception 'Not allowed' using errcode = '42501'; end if;
  return v_company;
end $$;

create or replace function private.portal_projects_check(p_company uuid, p_projects uuid[])
returns uuid[] language plpgsql stable security definer set search_path = '' as $$
declare v uuid[];
begin
  select coalesce(array_agg(distinct x), '{}') into v from unnest(coalesce(p_projects, '{}')) x;
  if cardinality(v) not between 1 and 50 then raise exception 'Choose their projects' using errcode = '22023'; end if;
  if exists (select 1 from unnest(v) x where not exists (
       select 1 from public.projects p where p.id = x and p.company_id = p_company and p.hub_ref is not null)) then
    raise exception 'Choose projects from your Project Hub' using errcode = '22023';
  end if;
  return v;
end $$;

create or replace function public.portal_create(p_contact uuid, p_projects uuid[])
returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare c public.contacts; v_id uuid; v_projects uuid[]; d jsonb;
begin
  select * into c from public.contacts where id = p_contact;
  if c.id is null or not private.is_manager(c.company_id) then raise exception 'Not allowed' using errcode = '42501'; end if;
  if private.is_payroll_crew(c.name) or private.is_payroll_crew(c.org) then raise exception 'EAS Framing is our own crew (on payroll): no portal.' using errcode = '22023'; end if;
  if exists (select 1 from public.portals where contact_id = p_contact) then raise exception 'They already have a portal' using errcode = '23505'; end if;
  if (select count(*) from public.portals where company_id = c.company_id) >= 500 then raise exception 'Too many portals (500 max)' using errcode = '54000'; end if;
  v_projects := private.portal_projects_check(c.company_id, p_projects);
  insert into public.portals (company_id, contact_id, created_by, updated_by) values (c.company_id, p_contact, (select auth.uid()), (select auth.uid()))
  returning id into v_id;
  insert into public.portal_projects (portal_id, project_id, company_id, added_by) select v_id, x, c.company_id, (select auth.uid()) from unnest(v_projects) x;
  for d in select value from jsonb_array_elements(private.portal_defaults(c.kind)) loop
    insert into public.portal_screens (portal_id, company_id, screen, mode, fields, updated_by)
    values (v_id, c.company_id, d->>'screen', 'all', array(select jsonb_array_elements_text(d->'fields')), (select auth.uid()));
  end loop;
  perform private.portal_sync(v_id);
  return v_id;
end $$;

create or replace function public.portal_set_projects(p_portal uuid, p_projects uuid[])
returns void language plpgsql volatile security definer set search_path = '' as $$
declare v_company uuid := private.portal_manage(p_portal); v uuid[];
begin
  v := private.portal_projects_check(v_company, p_projects);
  delete from public.portal_projects where portal_id = p_portal and not (project_id = any (v));
  insert into public.portal_projects (portal_id, project_id, company_id, added_by)
  select p_portal, x, v_company, (select auth.uid()) from unnest(v) x on conflict do nothing;
  update public.portals set updated_by = (select auth.uid()), updated_at = now() where id = p_portal;
  perform private.portal_sync(p_portal);
end $$;

-- Their whole menu in one go: [{screen, mode, fields:[…], pick:[…]}] for the screens switched on; the rest go off.
create or replace function public.portal_save_screens(p_portal uuid, p_screens jsonb)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  v_company uuid := private.portal_manage(p_portal); v_kind text; sc jsonb; v_screen text; v_mode text; v_fields text[]; v_pick text[];
  v_done text[] := '{}';
begin
  select c.kind into v_kind from public.portals p join public.contacts c on c.id = p.contact_id where p.id = p_portal;
  if p_screens is null or jsonb_typeof(p_screens) <> 'array' or jsonb_array_length(p_screens) > 13 then raise exception 'Choose their screens' using errcode = '22023'; end if;
  for sc in select value from jsonb_array_elements(p_screens) loop
    if jsonb_typeof(sc) <> 'object' then raise exception 'Choose their screens' using errcode = '22023'; end if;
    v_screen := sc->>'screen'; v_mode := coalesce(sc->>'mode', 'all');
    if v_screen is null or not (v_screen = any (private.portal_screen_list())) then raise exception 'Unknown screen' using errcode = '22023'; end if;
    if v_screen = any (v_done) then raise exception 'A screen is listed twice' using errcode = '22023'; end if;
    if not private.portal_kind_ok(v_kind, v_screen) then raise exception 'Subs never see draws, estimates or the budget' using errcode = '22023'; end if;
    if v_mode not in ('all', 'open', 'mine', 'pick') then raise exception 'Choose which items' using errcode = '22023'; end if;
    if v_mode = 'mine' and not private.hub_tag_page(coalesce(private.portal_page(v_screen), '')) then raise exception 'That choice doesn''t apply to this screen' using errcode = '22023'; end if;
    if v_mode <> 'all' and v_screen in ('overview', 'estimates', 'budget') then raise exception 'This screen is shared as a whole' using errcode = '22023'; end if;
    if v_mode = 'pick' and v_screen = 'calendar' then null; end if;
    select coalesce(array_agg(distinct x), '{}') into v_fields
      from jsonb_array_elements_text(case when jsonb_typeof(sc->'fields') = 'array' then sc->'fields' else '[]'::jsonb end) x;
    if cardinality(v_fields) > 10 or not private.portal_fields_ok(v_screen, v_fields) then raise exception 'That detail can''t be shared' using errcode = '22023'; end if;
    select coalesce(array_agg(distinct x), '{}') into v_pick
      from jsonb_array_elements_text(case when v_mode = 'pick' and jsonb_typeof(sc->'pick') = 'array' then sc->'pick' else '[]'::jsonb end) x;
    if cardinality(v_pick) > 500 or exists (select 1 from unnest(v_pick) x where x !~ '^[A-Za-z0-9_.~:@+-]{1,200}$') then
      raise exception 'Those items can''t be shared' using errcode = '22023';
    end if;
    insert into public.portal_screens (portal_id, company_id, screen, mode, fields, pick, updated_by, updated_at)
    values (p_portal, v_company, v_screen, v_mode, v_fields, v_pick, (select auth.uid()), now())
    on conflict (portal_id, screen) do update set mode = excluded.mode, fields = excluded.fields, pick = excluded.pick,
      updated_by = excluded.updated_by, updated_at = now();
    v_done := v_done || v_screen;
  end loop;
  delete from public.portal_screens where portal_id = p_portal and not (screen = any (v_done));
  update public.portals set updated_by = (select auth.uid()), updated_at = now() where id = p_portal;
  perform private.portal_sync(p_portal);
end $$;

create or replace function public.portal_delete(p_portal uuid)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  perform private.portal_manage(p_portal);
  delete from public.portals where id = p_portal;   -- its projects, screens, people, guest rows and 0022 pages go with it
end $$;

-- Which items are theirs (punch, RFIs, closeout, change orders, invoices on one project): a sub's company link, or
-- "shared with the client side". Owner/admin/office; money items need the money right.
create or replace function public.portal_tag_items(p_portal uuid, p_project uuid, p_screen text, p_ids text[], p_on boolean)
returns integer language plpgsql volatile security definer set search_path = '' as $$
declare v_company uuid := private.portal_manage(p_portal); c public.contacts; v_ref text; v_page text := private.portal_page(p_screen); n int;
begin
  select ct.* into c from public.portals p join public.contacts ct on ct.id = p.contact_id where p.id = p_portal;
  if v_page is null or not private.hub_tag_page(v_page) then raise exception 'Choose a screen' using errcode = '22023'; end if;
  if private.hub_money_page(v_page) and not private.can_money(v_company) then raise exception 'Not allowed' using errcode = '42501'; end if;
  select p.hub_ref into v_ref from public.projects p join public.portal_projects pp on pp.project_id = p.id and pp.portal_id = p_portal where p.id = p_project;
  if v_ref is null then raise exception 'That project isn''t on their portal' using errcode = '22023'; end if;
  if p_ids is null or cardinality(p_ids) not between 1 and 500 or exists (select 1 from unnest(p_ids) x where not exists (
       select 1 from public.hub_docs d where d.company_id = v_company and d.path = 'projects/' || v_ref || '/' || private.hub_section_coll(v_page) || '/' || x)) then
    raise exception 'Those items aren''t on this project' using errcode = '22023';
  end if;
  if c.kind = 'sub' then
    insert into public.hub_item_tags as t (company_id, project_id, page, doc_id, shared_with, sub_org, updated_by, updated_at)
    select v_company, p_project, v_page, x, case when p_on then 'subs' else 'internal' end::public.visibility,
           case when p_on then btrim(c.org) end, (select auth.uid()), now() from unnest(p_ids) x
    on conflict (project_id, page, doc_id) do update
      set sub_org = case when p_on then excluded.sub_org
                         when lower(btrim(coalesce(t.sub_org, ''))) = lower(btrim(c.org)) then null else t.sub_org end,
          shared_with = case when p_on then case when t.shared_with in ('client', 'everyone') then 'everyone' else 'subs' end
                             when lower(btrim(coalesce(t.sub_org, ''))) <> lower(btrim(c.org)) then t.shared_with::text
                             else case when t.shared_with in ('client', 'everyone') then 'client' else 'internal' end end::public.visibility,
          updated_by = excluded.updated_by, updated_at = now();
  else
    insert into public.hub_item_tags as t (company_id, project_id, page, doc_id, shared_with, sub_org, updated_by, updated_at)
    select v_company, p_project, v_page, x, case when p_on then 'client' else 'internal' end::public.visibility, null, (select auth.uid()), now() from unnest(p_ids) x
    on conflict (project_id, page, doc_id) do update
      set shared_with = case when p_on then case when t.shared_with in ('subs', 'everyone') then 'everyone' else 'client' end
                             else case when t.shared_with in ('subs', 'everyone') then 'subs' else 'internal' end end::public.visibility,
          updated_by = excluded.updated_by, updated_at = now();
  end if;
  get diagnostics n = row_count;
  return n;
end $$;

-- "Copy their sign-in link": a new link each time (the last one copied works; it only works for their email).
create or replace function public.portal_invite(p_portal uuid)
returns text language plpgsql volatile security definer set search_path = '' as $$
declare tok text := 'pt_' || encode(extensions.gen_random_bytes(24), 'hex');
begin
  perform private.portal_manage(p_portal);
  update public.portals set invite_hash = encode(extensions.digest(tok, 'sha256'), 'hex'), invite_at = now() where id = p_portal;
  return tok;
end $$;

-- The guest follows the link, signs in with the emailed code, and accepts: their email must be the contact's.
create or replace function public.portal_accept(p_token text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare po public.portals; v_email text; me_email text;
begin
  if (select auth.uid()) is null then raise exception 'Sign in first' using errcode = '42501'; end if;
  if p_token is null or p_token !~ '^pt_[0-9a-f]{48}$' then raise exception 'This sign-in link is not valid' using errcode = '22023'; end if;
  select * into po from public.portals where invite_hash = encode(extensions.digest(p_token, 'sha256'), 'hex');
  if po.id is null then raise exception 'This sign-in link is not valid any more. Ask the office for a new one.' using errcode = '22023'; end if;
  if po.invite_at < now() - interval '30 days' then raise exception 'This sign-in link has expired. Ask the office for a new one.' using errcode = '22023'; end if;
  select email into v_email from public.contacts where id = po.contact_id;
  select lower(email) into me_email from auth.users where id = (select auth.uid());
  if me_email is distinct from v_email then raise exception 'This sign-in link was sent to a different email address' using errcode = '42501'; end if;
  insert into public.portal_users (portal_id, user_id, company_id) values (po.id, (select auth.uid()), po.company_id) on conflict do nothing;
  perform private.portal_sync(po.id);
  return jsonb_build_object('company_id', po.company_id);
end $$;

-- ---------- what a guest gets, in the Hub's own record shape ----------
-- Only the keys each screen allows (the same allow-lists as 0022), and only stored files (/_blob/<id>): never
-- Dropbox links, crew names, comments, history, payment details or anything else in the record.
create or replace function private.portal_files(a jsonb)
returns jsonb language sql immutable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', f->>'id', 'url', '/_blob/' || (f->>'id'), 'name', f->>'name', 'contentType', f->>'type')), '[]'::jsonb)
  from jsonb_array_elements(private.hub_att_files(a)) f
$$;
create or replace function private.portal_native(p_page text, d jsonb, f text[])
returns jsonb language sql immutable set search_path = '' as $$
  select jsonb_strip_nulls(case p_page
    when 'hub-punch' then jsonb_build_object('title', coalesce(d->>'title', ''), 'order', case when jsonb_typeof(d->'order') = 'number' then d->'order' end,
      'status',      case when 'status' = any (f) then d->>'status' end,
      'location',    case when 'location' = any (f) then d->>'location' end,
      'priority',    case when 'priority' = any (f) then d->>'priority' end,
      'due',         case when 'due' = any (f) then d->>'due' end,
      'endDate',     case when 'due' = any (f) then d->>'endDate' end,
      'description', case when 'description' = any (f) then d->>'description' end,
      'checklist',   case when 'checklist' = any (f) and jsonb_typeof(d->'checklist') = 'array'
                       then (select coalesce(jsonb_agg(jsonb_build_object('t', c->>'t', 'done', coalesce((c->>'done')::boolean, false))), '[]'::jsonb)
                             from jsonb_array_elements(d->'checklist') c where jsonb_typeof(c) = 'object') end,
      'attachments', case when 'photos' = any (f) then private.portal_files(d->'attachments') end)
    when 'hub-phases' then jsonb_build_object('name', coalesce(d->>'name', ''), 'order', case when jsonb_typeof(d->'order') = 'number' then d->'order' end,
      'status', case when 'status' = any (f) then d->>'status' end,
      'start',  case when 'dates' = any (f) then d->>'start' end,
      'finish', case when 'dates' = any (f) then d->>'finish' end,
      'pct',    case when 'progress' = any (f) and jsonb_typeof(d->'pct') = 'number' then d->'pct' end,
      'notes',  case when 'notes' = any (f) then d->>'notes' end)
    when 'hub-rfis' then jsonb_build_object('number', case when jsonb_typeof(d->'number') = 'number' then d->'number' end, 'subject', coalesce(d->>'subject', ''),
      'status',     case when 'status' = any (f) then d->>'status' end,
      'question',   case when 'question' = any (f) then d->>'question' end,
      'reference',  case when 'reference' = any (f) then d->>'reference' end,
      'sentOn',     case when 'dates' = any (f) then d->>'sentOn' end,
      'needBy',     case when 'dates' = any (f) then d->>'needBy' end,
      'answeredOn', case when 'dates' = any (f) then d->>'answeredOn' end,
      'answer',     case when 'answer' = any (f) then d->>'answer' end,
      'costImpact', case when 'impact' = any (f) then d->>'costImpact' end,
      'timeImpact', case when 'impact' = any (f) then d->>'timeImpact' end,
      'attachments', case when 'photos' = any (f) then private.portal_files(d->'attachments') end)
    when 'hub-photos' then jsonb_build_object('date', d->>'date',
      'building', case when 'building' = any (f) then d->>'building' end,
      'thumbs',   case when 'photos' = any (f) then (select coalesce(jsonb_agg(jsonb_build_object('f', '/_blob/' || (t->>'id'), 'name', t->>'name')), '[]'::jsonb)
                                                     from jsonb_array_elements(private.hub_thumb_files(d->'thumbs')) t) end,
      'count',    case when 'photos' = any (f) then jsonb_array_length(private.hub_thumb_files(d->'thumbs')) end)
    when 'hub-documents' then jsonb_build_object('title', coalesce(d->>'title', ''), 'type', d->>'type',
      'date',       case when 'date' = any (f) then d->>'date' end,
      'discipline', case when 'discipline' = any (f) then d->>'discipline' end,
      'rev',        case when 'rev' = any (f) then d->>'rev' end,
      'status',     case when 'status' = any (f) then d->>'status' end,
      'from',       case when 'from' = any (f) then d->>'from' end,
      'notes',      case when 'notes' = any (f) then d->>'notes' end,
      'attachments', case when 'files' = any (f) then private.portal_files(d->'attachments') end)
    when 'hub-closeout' then jsonb_build_object('item', coalesce(d->>'item', ''),
      'type',  case when 'type' = any (f) then d->>'type' end,
      'done',  case when 'status' = any (f) then to_jsonb(coalesce((d->>'done')::boolean, false)) end,
      'due',   case when 'due' = any (f) then d->>'due' end,
      'notes', case when 'notes' = any (f) then d->>'notes' end,
      'attachments', case when 'files' = any (f) then private.portal_files(d->'attachments') end)
    when 'hub-changeorders' then jsonb_build_object(
      'number', case when coalesce(d->>'number', '') ~ '^[A-Za-z0-9.-]{1,12}$' then d->>'number' end,
      'description', case when 'description' = any (f) then d->>'description' end,
      'amount',      case when 'amount' = any (f) then to_jsonb(private.hub_num(d->'amount')) end,
      'status',      case when 'status' = any (f) then case d->>'status' when 'approved' then 'approved' when 'rejected' then 'rejected' else 'submitted' end end,
      'signedOn',    case when 'signed' = any (f) and d->>'status' = 'approved' then coalesce(d->>'signedOn', d->>'signedDate') end)
    when 'hub-draws' then jsonb_build_object(
      'number', case when coalesce(d->>'number', '') ~ '^[0-9]{1,6}$' then to_jsonb((d->>'number')::int) end,
      'status', case when 'paid' = any (f) then case when d->>'status' = 'funded' then 'funded' else 'submitted' end end,
      'requestedAmount', case when 'amount' = any (f) then to_jsonb(private.hub_num(d->'requestedAmount')) end,
      'requestedDate',   case when 'sent' = any (f) then d->>'requestedDate' end)
    when 'hub-invoices' then jsonb_build_object(
      'invoiceNo',   case when coalesce(d->>'invoiceNo', '') ~ '^[A-Za-z0-9 ._/#-]{1,40}$' then d->>'invoiceNo' end,
      'vendor',      case when 'vendor' = any (f) then d->>'vendor' end,
      'invoiceDate', case when 'date' = any (f) then d->>'invoiceDate' end,
      'amount',      case when 'amount' = any (f) then to_jsonb(private.hub_num(d->'amount')) end,
      'paidAmount',  case when 'paid' = any (f) then to_jsonb(coalesce(private.hub_num(d->'paidAmount'), 0)) end,
      'paidDate',    case when 'paid' = any (f) and coalesce(private.hub_num(d->'paidAmount'), 0) > 0 then d->>'paidDate' end,
      'attachments', case when 'file' = any (f) then private.portal_files(private.hub_att_kind(d->'attachments', 'invoice')) end)
    when 'hub-calendar' then jsonb_build_object('title', coalesce(d->>'title', ''), 'type', d->>'type', 'date', d->>'date', 'endDate', d->>'endDate',
      'time',     case when 'time' = any (f) then d->>'time' end,
      'status',   case when 'status' = any (f) then d->>'status' end,
      'location', case when 'location' = any (f) then d->>'location' end,
      'notes',    case when 'notes' = any (f) then d->>'notes' end)
    end)
$$;

-- The rows of one screen of one portal project, for the signed-in guest (p_me) or a staff preview (p_me null).
create or replace function private.portal_rows(p_portal uuid, p_project uuid, p_me uuid, p_coll text)
returns table (doc_id text, data jsonb) language plpgsql stable security definer set search_path = '' as $$
declare
  v_ref text; v_cid uuid; c public.contacts; v_role public.guest_role; v_org text; v_screen text; v_page text;
  s public.view_shares; sc public.portal_screens; f text[]; rws jsonb;
begin
  select p.hub_ref, p.company_id into v_ref, v_cid from public.projects p
    join public.portal_projects pp on pp.project_id = p.id and pp.portal_id = p_portal where p.id = p_project;
  if v_ref is null then return; end if;
  select ct.* into c from public.portals po join public.contacts ct on ct.id = po.contact_id where po.id = p_portal and po.company_id = v_cid;
  if c.id is null then return; end if;
  v_role := private.portal_role(c.kind); v_org := case when c.kind = 'sub' then c.org end;
  v_screen := private.portal_coll_screen(p_coll);
  if v_screen is null or not private.portal_kind_ok(c.kind, v_screen) then return; end if;
  select * into sc from public.portal_screens x where x.portal_id = p_portal and x.screen = v_screen;
  if sc.portal_id is null then return; end if;
  if v_screen = 'calendar' then
    f := array(select k from unnest(sc.fields) k where private.portal_field_ok('calendar', k));
    return query
      select d.doc_id, private.portal_native('hub-calendar', d.data, f) from public.hub_docs d
       where d.company_id = v_cid and d.parent = 'projects/' || v_ref || '/events' and not d.money
         and coalesce(d.data->>'status', '') <> 'cancelled'
         and case sc.mode when 'open' then coalesce(d.data->>'status', '') not in ('done', 'failed')
                          when 'pick' then d.doc_id = any (sc.pick) else true end
       order by d.doc_id;
    return;
  end if;
  v_page := private.portal_page(v_screen);
  select v.* into s from public.view_shares v join public.hub_portals h on h.id = v.portal_id
   where h.portal_id = p_portal and v.project_id = p_project and v.page = v_page;
  if s.id is null then return; end if;
  if p_me is not null and not private.share_is_mine(s) then return; end if;
  rws := private.hub_rows(s, p_me, v_role, v_org);
  if v_page in ('hub-estimates', 'hub-budget') then   -- shared as a whole: category subtotals only (built by 0022)
    return query select r->>'id', r - 'id' from jsonb_array_elements(rws) r;
    return;
  end if;
  f := array(select k from unnest(s.fields) k
              where private.hub_guest_field_ok(v_page, k) and not private.hub_locked_key(v_page, k) and private.hub_role_field_ok(v_page, v_role, k));
  return query
    select d.doc_id, private.portal_native(v_page, d.data, f) from public.hub_docs d
     where d.company_id = v_cid and d.parent = 'projects/' || v_ref || '/' || private.hub_section_coll(v_page)
       and d.doc_id in (select r->>'id' from jsonb_array_elements(rws) r)
     order by d.doc_id;
end $$;

-- The projects of a portal as the Hub's "projects" list: name, plus the address if Overview shows it.
create or replace function private.portal_project_docs(p_portal uuid)
returns table (doc_id text, data jsonb) language sql stable security definer set search_path = '' as $$
  select p.hub_ref,
         jsonb_strip_nulls(jsonb_build_object('name', coalesce(nullif(btrim(d.data->>'name'), ''), p.name),
           'address', case when exists (select 1 from public.portal_screens s where s.portal_id = p_portal and s.screen = 'overview' and 'address' = any (s.fields))
                           then coalesce(d.data->>'address', p.address) end))
    from public.portal_projects pp join public.projects p on p.id = pp.project_id and p.company_id = pp.company_id
    left join public.hub_docs d on d.company_id = p.company_id and d.path = 'projects/' || p.hub_ref
   where pp.portal_id = p_portal and p.hub_ref is not null
   order by p.hub_ref
$$;

-- Screens a portal shows on one project (money screens only where the money rules allow them there).
create or replace function private.portal_menu(p_portal uuid, p_project uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('screen', s.screen, 'mode', s.mode, 'fields', to_jsonb(s.fields))
           order by array_position(private.portal_screen_list(), s.screen)), '[]'::jsonb)
    from public.portal_screens s join public.portals po on po.id = s.portal_id join public.contacts c on c.id = po.contact_id
    join public.projects p on p.id = p_project
   where s.portal_id = p_portal and private.portal_kind_ok(c.kind, s.screen)
     and (private.portal_page(s.screen) is null
          or private.hub_page_role_ok(private.portal_page(s.screen), private.portal_role(c.kind), 'people', coalesce(p.cost_plus, false)))
$$;

create or replace function private.portal_ctx(p_portal uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'portal', po.id, 'kind', c.kind, 'name', c.name, 'org', c.org,
    'company', jsonb_strip_nulls(jsonb_build_object('id', co.id, 'name', co.name,
       'phone', case when exists (select 1 from public.portal_screens s where s.portal_id = po.id and s.screen = 'overview' and 'contact' = any (s.fields))
                     then co.contact_phone end)),
    'projects', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'ref', p.hub_ref, 'menu', private.portal_menu(po.id, p.id)) order by p.name)
                            from public.portal_projects pp join public.projects p on p.id = pp.project_id
                           where pp.portal_id = po.id and p.hub_ref is not null), '[]'::jsonb))
  from public.portals po join public.contacts c on c.id = po.contact_id join public.companies co on co.id = po.company_id
  where po.id = p_portal
$$;

-- The signed-in guest's portal with this company (one contact per email per company, so at most one).
create or replace function private.my_portal(p_company uuid)
returns uuid language sql stable security definer set search_path = '' as $$
  select u.portal_id from public.portal_users u join public.portals po on po.id = u.portal_id
   where u.user_id = (select auth.uid()) and po.company_id = p_company
     and not private.is_staff(p_company)   -- staff use the Hub as staff
   limit 1
$$;

-- What guests call.
create or replace function public.portal_context(p_company uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v uuid := private.my_portal(p_company);
begin
  if v is null then raise exception 'Not allowed' using errcode = '42501'; end if;
  return private.portal_ctx(v);
end $$;

create or replace function public.portal_hub_read(p_company uuid, p_parent text)
returns table (doc_id text, data jsonb) language plpgsql stable security definer set search_path = '' as $$
declare v uuid := private.my_portal(p_company); parts text[] := string_to_array(coalesce(p_parent, ''), '/'); v_project uuid;
begin
  if v is null then return; end if;
  if p_parent = 'projects' then return query select * from private.portal_project_docs(v); return; end if;
  if cardinality(parts) <> 3 or parts[1] <> 'projects' then return; end if;
  select p.id into v_project from public.projects p join public.portal_projects pp on pp.project_id = p.id and pp.portal_id = v
   join public.project_guests g on g.project_id = p.id and g.user_id = (select auth.uid()) and g.portal_id = v
   where p.company_id = p_company and p.hub_ref = parts[2];
  if v_project is null then return; end if;
  return query select * from private.portal_rows(v, v_project, (select auth.uid()), parts[3]);
end $$;

-- "Open as them" (staff, read only): exactly what the portal's person gets.
create or replace function public.portal_context_as(p_portal uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.portal_manage(p_portal);
  return private.portal_ctx(p_portal);
end $$;

create or replace function public.portal_hub_read_as(p_portal uuid, p_parent text)
returns table (doc_id text, data jsonb) language plpgsql stable security definer set search_path = '' as $$
declare v_company uuid := private.portal_manage(p_portal); parts text[] := string_to_array(coalesce(p_parent, ''), '/'); v_project uuid;
begin
  if p_parent = 'projects' then return query select * from private.portal_project_docs(p_portal); return; end if;
  if cardinality(parts) <> 3 or parts[1] <> 'projects' then return; end if;
  select p.id into v_project from public.projects p join public.portal_projects pp on pp.project_id = p.id and pp.portal_id = p_portal
   where p.company_id = v_company and p.hub_ref = parts[2];
  if v_project is null then return; end if;
  return query select * from private.portal_rows(p_portal, v_project, null, parts[3]);
end $$;

-- Live preview for the Portals page: every switched-on screen of one project, as rows (titles + allowed details).
create or replace function public.portal_preview(p_portal uuid, p_project uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_company uuid := private.portal_manage(p_portal); sc record; out jsonb := '{}'::jsonb; v_coll text;
begin
  if not exists (select 1 from public.portal_projects where portal_id = p_portal and project_id = p_project) then
    raise exception 'That project isn''t on their portal' using errcode = '22023';
  end if;
  for sc in select screen from public.portal_screens where portal_id = p_portal and screen <> 'overview' loop
    v_coll := case sc.screen when 'calendar' then 'events' when 'budget' then 'summary-budget' when 'estimates' then 'summary-estimates'
                             else private.hub_section_coll(private.portal_page(sc.screen)) end;
    out := out || jsonb_build_object(sc.screen, coalesce((select jsonb_agg(jsonb_build_object('id', r.doc_id) || r.data) from private.portal_rows(p_portal, p_project, null, v_coll) r), '[]'::jsonb));
  end loop;
  return jsonb_build_object('menu', private.portal_menu(p_portal, p_project), 'rows', out);
end $$;

-- ---------- the one guest write: a sub marks its OWN punch item Done ----------
create or replace function public.portal_punch_done(p_company uuid, p_ref text, p_doc text)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  v uuid := private.my_portal(p_company); g public.project_guests; v_path text; cur jsonb; who text;
  now_ text := to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
begin
  if v is null or p_ref is null or p_doc is null or p_doc !~ '^[A-Za-z0-9_.~:@+-]{1,200}$' then raise exception 'Not allowed' using errcode = '42501'; end if;
  select g0.* into g from public.project_guests g0 join public.projects p on p.id = g0.project_id
   where g0.user_id = (select auth.uid()) and g0.portal_id = v and p.company_id = p_company and p.hub_ref = p_ref;
  if g.user_id is null or g.role <> 'sub' or nullif(btrim(coalesce(g.org_name, '')), '') is null then raise exception 'Not allowed' using errcode = '42501'; end if;
  -- the item must be on their punch list right now, and linked to their own company
  if not exists (select 1 from private.portal_rows(v, g.project_id, g.user_id, 'punch') r where r.doc_id = p_doc)
     or not exists (select 1 from public.hub_item_tags t where t.project_id = g.project_id and t.page = 'hub-punch' and t.doc_id = p_doc
                      and lower(btrim(coalesce(t.sub_org, ''))) = lower(btrim(g.org_name)) and t.shared_with in ('subs', 'everyone')) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  v_path := 'projects/' || p_ref || '/punch/' || p_doc;
  select d.data into cur from public.hub_docs d where d.company_id = p_company and d.path = v_path;
  if cur is null then raise exception 'Not allowed' using errcode = '42501'; end if;
  if cur->>'status' = 'done' then return; end if;
  select coalesce(nullif(btrim(full_name), ''), split_part(email, '@', 1), 'Guest') into who from public.profiles where id = g.user_id;
  who := coalesce(who, 'Guest') || ' (' || btrim(g.org_name) || ')';
  perform private.hub_apply(p_company, v_path, 'merge',
    jsonb_build_object('status', 'done', 'updatedAt', now_,
      'activity', (select coalesce(jsonb_agg(e), '[]'::jsonb) from (
                     select e from jsonb_array_elements(case when jsonb_typeof(cur->'activity') = 'array' then cur->'activity' else '[]'::jsonb end) with ordinality t(e, n)
                     order by n desc limit 80) x) || jsonb_build_array(jsonb_build_object('at', now_, 'who', who, 'what', 'Marked Done'))),
    null, g.user_id, who, 'web');
end $$;

-- ---------- grants ----------
revoke all on function private.is_payroll_crew(text), private.portal_screen_list(), private.portal_page(text), private.portal_coll_screen(text),
  private.portal_field_ok(text, text), private.portal_fields_ok(text, text[]), private.portal_kind_ok(text, text), private.portal_role(text),
  private.portal_defaults(text), private.portal_sync(uuid), private.portal_manage(uuid), private.portal_projects_check(uuid, uuid[]),
  private.portal_files(jsonb), private.portal_native(text, jsonb, text[]), private.portal_rows(uuid, uuid, uuid, text),
  private.portal_project_docs(uuid), private.portal_menu(uuid, uuid), private.portal_ctx(uuid), private.my_portal(uuid)
  from public, anon, authenticated;
-- used by CHECK constraints, which run as the writer
grant execute on function private.is_payroll_crew(text), private.portal_screen_list(), private.portal_page(text),
  private.portal_field_ok(text, text), private.portal_fields_ok(text, text[]) to authenticated;
revoke all on function public.contact_save(uuid, uuid, text, text, text, text, text, text), public.company_set_contact_phone(uuid, text),
  public.portal_create(uuid, uuid[]), public.portal_set_projects(uuid, uuid[]), public.portal_save_screens(uuid, jsonb), public.portal_delete(uuid),
  public.portal_tag_items(uuid, uuid, text, text[], boolean), public.portal_invite(uuid), public.portal_accept(text),
  public.portal_context(uuid), public.portal_hub_read(uuid, text), public.portal_context_as(uuid), public.portal_hub_read_as(uuid, text),
  public.portal_preview(uuid, uuid), public.portal_punch_done(uuid, text, text)
  from public, anon;
grant execute on function public.contact_save(uuid, uuid, text, text, text, text, text, text), public.company_set_contact_phone(uuid, text),
  public.portal_create(uuid, uuid[]), public.portal_set_projects(uuid, uuid[]), public.portal_save_screens(uuid, jsonb), public.portal_delete(uuid),
  public.portal_tag_items(uuid, uuid, text, text[], boolean), public.portal_invite(uuid), public.portal_accept(text),
  public.portal_context(uuid), public.portal_hub_read(uuid, text), public.portal_context_as(uuid), public.portal_hub_read_as(uuid, text),
  public.portal_preview(uuid, uuid), public.portal_punch_done(uuid, text, text)
  to authenticated;
