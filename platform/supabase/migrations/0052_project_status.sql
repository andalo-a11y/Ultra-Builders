-- 0052: Project status (owner OK 2026-12-11: "Yes every project is going to need a status."). DATA-MAP §8am.
-- Tests: supabase/tests/project_status.sql (in scripts/test-db.sh); portals.sql checks guests never receive it.
--
-- What it does, in plain words:
--   Every Hub project record (projects/<id>) can carry one `status`: bidding, active, on_hold or closed. A record without
--   one reads as Active, so nothing changes for the projects that exist today until someone sets a status. Closing a
--   project only hides it from the default lists on the website (project picker, All Projects, Company View); its
--   records, files, money and history are not touched.
--   1. Who sees it: every staff member (field staff without the money switch too: they see the read-only chip). It is
--      added to the short list of project fields field staff receive (private.hub_view / hub_view_as, last re-created in
--      0047, re-created here from 0047's bodies with 'status' added; nothing else changes). Guests (Portals, shares)
--      never receive it: their read paths only pass named keys (0022/0024 lists, portal_project_docs: name + address).
--   2. Who changes it (trigger hub_docs_project_status, every write path: website, assistant, two-way sync, scripts):
--        - owner / admin / office, and the company's own sync key (the Projects app and scripts/hub-status.mjs);
--        - nobody else: field staff WITH the money switch can still edit a project's other fields but not its status
--          (42501, "Only the owner, an admin or the office can change a project's status.");
--        - one exception: a NEW project record may start as bidding or active by anyone who may already create it;
--          on hold / closed always need the owner, an admin or the office.
--      Only the four values (or none) are allowed (22023). A save that leaves `status` out (a whole-record save from a
--      page that doesn't know the field yet) keeps the stored status instead of wiping it, like 0041's "affects".
--   3. The website side follows: when a Hub project's status changes, its linked website project (projects.hub_ref,
--      0016) gets bidding → lead, closed → closed, active / on hold → active (a website "closeout" is kept for active /
--      on hold). A closed website project drops out of the website's own menus, as before. project_for_hub (0016,
--      the only definition) is re-created so a website side opened for the first time starts with that same status.
-- Not changed: hub_apply (0045), hub_can_write (0048), hub_values_check (0046), the portal functions, any stored record.
-- Safe to run before or after the website deploy, and twice (create or replace / drop trigger if exists).

-- ---------- 1. read rule: staff without money also get `status` (0047's bodies + 'status') ----------
create or replace function private.hub_view(cid uuid, p_parent text, d jsonb)
returns jsonb language sql stable security definer set search_path = '' as $$
  select case
    when d is null then null
    when private.can_money(cid) then d
    when p_parent = 'projects' then
      (select coalesce(jsonb_object_agg(e.key, e.value), '{}'::jsonb) from jsonb_each(d) e
        where e.key in ('name', 'address', 'team', 'contacts', 'facts', 'status', 'createdAt', 'updatedAt'))
    when jsonb_typeof(d) = 'object' and cardinality(private.hub_money_keys(p_parent)) > 0 then d - private.hub_money_keys(p_parent)
    else d
  end
$$;

create or replace function private.hub_view_as(p_money boolean, p_parent text, d jsonb)
returns jsonb language sql immutable set search_path = '' as $$
  select case
    when d is null then null
    when p_money then d
    when p_parent = 'projects' then
      (select coalesce(jsonb_object_agg(e.key, e.value), '{}'::jsonb) from jsonb_each(d) e
        where e.key in ('name', 'address', 'team', 'contacts', 'facts', 'status', 'createdAt', 'updatedAt'))
    when jsonb_typeof(d) = 'object' and cardinality(private.hub_money_keys(p_parent)) > 0 then d - private.hub_money_keys(p_parent)
    else d
  end
$$;

revoke all on function private.hub_view(uuid, text, jsonb), private.hub_view_as(boolean, text, jsonb) from public, anon;
grant execute on function private.hub_view(uuid, text, jsonb), private.hub_view_as(boolean, text, jsonb) to authenticated;

-- ---------- 2. who may change it, and to what ----------
-- blank (no status = Active) or one of the four
create or replace function private.project_status_ok(v jsonb)
returns boolean language sql immutable set search_path = '' as $$
  select v is null or jsonb_typeof(v) = 'null'
      or (jsonb_typeof(v) = 'string' and (v #>> '{}') in ('bidding', 'active', 'on_hold', 'closed'))
$$;

create or replace function private.project_status_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
declare cur jsonb; existed boolean := false; v jsonb;
begin
  if new.parent is distinct from 'projects' or new.data is null or jsonb_typeof(new.data) <> 'object' then return new; end if;
  if tg_op = 'UPDATE' then cur := old.data; existed := true;
  else
    select d.data, true into cur, existed from public.hub_docs d where d.company_id = new.company_id and d.path = new.path;
    existed := coalesce(existed, false);
  end if;
  cur := coalesce(cur, '{}'::jsonb);
  -- a whole-record save without the field keeps the stored status
  if not (new.data ? 'status') then
    if cur ? 'status' then new.data := new.data || jsonb_build_object('status', cur -> 'status'); end if;
    return new;
  end if;
  v := new.data -> 'status';
  if v is not distinct from (cur -> 'status') then return new; end if;
  if not private.project_status_ok(v) then
    raise exception 'A project''s status is bidding, active, on_hold or closed (status).' using errcode = '22023';
  end if;
  -- signed-in people: owner / admin / office (the sync key signs in with no person). A brand-new project may start as
  -- bidding or active by anyone who may create it (the database's write rules decide that).
  if (select auth.uid()) is not null and not private.is_manager(new.company_id)
     and not (not existed and (jsonb_typeof(v) = 'null' or (v #>> '{}') in ('bidding', 'active'))) then
    raise exception 'Only the owner, an admin or the office can change a project''s status.' using errcode = '42501';
  end if;
  return new;
end $$;

drop trigger if exists hub_docs_project_status on public.hub_docs;
create trigger hub_docs_project_status before insert or update on public.hub_docs
  for each row execute function private.project_status_guard();

-- ---------- 3. the website side follows ----------
-- the website status for a Hub status (null hub status: keep the website's own)
create or replace function private.hub_site_status(p_hub text, p_cur public.project_status)
returns public.project_status language sql immutable set search_path = '' as $$
  select case p_hub
    when 'bidding' then 'lead'::public.project_status
    when 'closed' then 'closed'::public.project_status
    when 'active' then case when p_cur in ('lead', 'closed') or p_cur is null then 'active'::public.project_status else p_cur end
    when 'on_hold' then case when p_cur in ('lead', 'closed') or p_cur is null then 'active'::public.project_status else p_cur end
    else coalesce(p_cur, 'active'::public.project_status)
  end
$$;

create or replace function private.project_status_site()
returns trigger language plpgsql security definer set search_path = '' as $$
declare s text := new.data ->> 'status';
begin
  if new.parent is distinct from 'projects' or new.data is null or jsonb_typeof(new.data) <> 'object' then return null; end if;
  if tg_op = 'UPDATE' and (old.data ->> 'status') is not distinct from s then return null; end if;
  if tg_op = 'INSERT' and s is null then return null; end if;
  update public.projects p set status = private.hub_site_status(coalesce(s, 'active'), p.status)
   where p.company_id = new.company_id and p.hub_ref = new.doc_id
     and p.status is distinct from private.hub_site_status(coalesce(s, 'active'), p.status);
  return null;
end $$;

drop trigger if exists hub_docs_project_status_site on public.hub_docs;
create trigger hub_docs_project_status_site after insert or update on public.hub_docs
  for each row execute function private.project_status_site();

-- 0016's body; the one change: a website side created here starts with the Hub status (was always 'active').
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
    values (p_company, left(coalesce(nullif(d->>'name', ''), p_ref), 160), left(nullif(d->>'address', ''), 300),
            private.hub_site_status(d->>'status', null), p_ref)
    returning id into pid;
  return pid;
end $$;

revoke all on function private.project_status_ok(jsonb), private.project_status_guard(), private.project_status_site(),
  private.hub_site_status(text, public.project_status) from public, anon, authenticated;
revoke all on function public.project_for_hub(uuid, text) from public, anon;
grant execute on function public.project_for_hub(uuid, text) to authenticated;
