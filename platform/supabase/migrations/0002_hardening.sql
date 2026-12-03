-- 0002 — Hardening (playbook Phase 2): field whitelists, server-owned fields, size and type
-- limits, and file storage fixes. Every rule here has an attack test in supabase/tests/hardening.sql.

-- ---------- 1. Field whitelists ("keysOnly") ----------
-- The API may write only the columns listed here. Everything else (ids, created_by, created_at,
-- company_id, uploaded_by, author_id, source_url, profile email…) is set by the database itself.
revoke insert, update on public.profiles, public.companies, public.company_members, public.projects,
  public.project_assignments, public.project_guests, public.invitations, public.items, public.item_costs,
  public.comments, public.files, public.user_preferences
  from authenticated, anon;

grant update (full_name) on public.profiles to authenticated;
grant update (name) on public.companies to authenticated;                       -- created only via create_company()
grant update (role, title) on public.company_members to authenticated;          -- added only via invitations
grant insert (company_id, name, address, client_name, status, start_date, end_date) on public.projects to authenticated;
grant update (name, address, client_name, status, start_date, end_date) on public.projects to authenticated;
grant insert (project_id, user_id, company_id) on public.project_assignments to authenticated;
-- project_guests and invitations: no direct writes; only create_invitation() / accept_invitation()
grant insert (project_id, kind, title, status, location, priority, due_date, end_date, description, checklist,
  assignee_ids, assigned_org, ball_in_court, visibility, position) on public.items to authenticated;
grant update (kind, title, status, location, priority, due_date, end_date, description, checklist,
  assignee_ids, assigned_org, ball_in_court, visibility, position) on public.items to authenticated;
-- item_id is in the update list only because the website saves costs with an upsert; a trigger forbids changing it
grant insert (item_id, amount, cost_code, notes) on public.item_costs to authenticated;
grant update (item_id, amount, cost_code, notes) on public.item_costs to authenticated;
grant insert (item_id, body, shared) on public.comments to authenticated;
grant insert (id, project_id, item_id, storage_path, name, content_type, size_bytes, visibility) on public.files to authenticated;
grant update (visibility) on public.files to authenticated;
grant insert (user_id, prefs, updated_at) on public.user_preferences to authenticated;
grant update (user_id, prefs, updated_at) on public.user_preferences to authenticated;

-- ---------- 2. Sizes, shapes and bounds ----------
create or replace function private.valid_checklist(j jsonb)
returns boolean language sql immutable set search_path = '' as $$
  select jsonb_typeof(j) = 'array'
     and jsonb_array_length(j) <= 200
     and not exists (
       select 1 from jsonb_array_elements(j) e
       where jsonb_typeof(e) <> 'object'
          or jsonb_typeof(e -> 't') is distinct from 'string'
          or jsonb_typeof(e -> 'done') is distinct from 'boolean'
          or char_length(e ->> 't') > 500
          or (select count(*) from jsonb_object_keys(e)) <> 2)
$$;

alter table public.items
  add constraint items_description_len check (char_length(description) <= 20000),
  add constraint items_location_len check (char_length(location) <= 120),
  add constraint items_assigned_org_len check (char_length(assigned_org) <= 120),
  add constraint items_source_url_len check (char_length(source_url) <= 2000),
  add constraint items_assignees_max check (cardinality(assignee_ids) <= 50),
  add constraint items_checklist_shape check (private.valid_checklist(checklist));
alter table public.projects
  add constraint projects_address_len check (char_length(address) <= 300),
  add constraint projects_client_len check (char_length(client_name) <= 160);
alter table public.profiles
  add constraint profiles_name_len check (char_length(full_name) <= 120);
alter table public.company_members
  add constraint members_title_len check (char_length(title) <= 80);
alter table public.project_guests
  add constraint guests_org_len check (char_length(org_name) <= 120);
alter table public.invitations
  add constraint invitations_email_valid check (char_length(email) <= 254 and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  add constraint invitations_org_len check (char_length(org_name) <= 120);
-- Credits (negative) are allowed for deductive change orders. The bounds are only a sanity limit
-- against typos and abuse, not a business rule.
alter table public.item_costs
  add constraint costs_amount_bounds check (amount between -10000000 and 50000000),
  add constraint costs_code_len check (char_length(cost_code) <= 40),
  add constraint costs_notes_len check (char_length(notes) <= 5000);
alter table public.user_preferences
  add constraint prefs_size check (octet_length(prefs::text) <= 4000);

-- ---------- 3. Files: own folder only, safe types, size cap ----------
alter table public.files
  add constraint files_name_len check (char_length(name) between 1 and 255),
  add constraint files_type_allowed check (content_type in ('image/jpeg', 'image/png', 'image/webp', 'application/pdf')),
  add constraint files_size_cap check (size_bytes between 0 and 26214400),
  -- the stored object must live in this record's own <company>/<project>/<file id>/ folder
  add constraint files_path_is_own_folder check (
    storage_path ~ ('^' || company_id::text || '/' || project_id::text || '/' || id::text || '/[^/]{1,255}$'));

-- A file can only be attached to an item on the same project; a cost can't be moved to another item.
create or replace function private.file_rules()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.item_id is not null and not exists
     (select 1 from public.items where id = new.item_id and project_id = new.project_id) then
    raise exception 'That item is not on this project';
  end if;
  return new;
end $$;
create trigger t_rules before insert or update on public.files
  for each row execute function private.file_rules();

create or replace function private.cost_rules()
returns trigger language plpgsql as $$
begin
  if new.item_id is distinct from old.item_id then raise exception 'A cost cannot be moved to another item'; end if;
  return new;
end $$;
create trigger t_rules before update on public.item_costs
  for each row execute function private.cost_rules();

-- ---------- 4. Storage ----------
-- Fixes a bug in 0001: the read rule's unqualified "name" referred to files.name, not the stored
-- object's name, so one crafted file record could unlock every object in the bucket.
do $$
begin
  if exists (select 1 from information_schema.schemata where schema_name = 'storage') then
    update storage.buckets
       set file_size_limit = 26214400,
           allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'application/pdf']
     where id = 'project-files';
    execute 'drop policy if exists "read files you can see" on storage.objects';
    execute 'drop policy if exists "staff upload to own company" on storage.objects';
    execute $p$create policy "read files you can see" on storage.objects for select to authenticated
      using (bucket_id = 'project-files'
             and exists (select 1 from public.files f
                         where f.storage_path = storage.objects.name
                           and f.company_id::text = (storage.foldername(storage.objects.name))[1]))$p$;
    execute $p$create policy "staff upload to own company" on storage.objects for insert to authenticated
      with check (bucket_id = 'project-files'
                  and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}/[^/]{1,255}$'
                  and private.is_project_staff((storage.foldername(name))[1]::uuid, (storage.foldername(name))[2]::uuid))$p$;
    -- no update policy: stored files can't be renamed or overwritten
  end if;
end $$;
