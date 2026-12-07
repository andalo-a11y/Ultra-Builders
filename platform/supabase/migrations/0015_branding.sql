-- 0015: company logo and background (owner OK 2026-12-07; plan docs/adr/plan-hub-main.md §5–6; DATA-MAP §8n).
-- companies.branding holds only choices and file names, never the files themselves:
--   { "logo": "<company id>/logo-<random>.webp", "bg": "plain" | "grad-<name>" | "photo:<name>" | "upload",
--     "bgFile": "<company id>/bg-<random>.jpg", "chosen": true }
-- Files live in the private Storage bucket "branding", one folder per company. Staff and the company's guests can
-- read them; only owners and admins can add or remove them. No overwrite: a new logo is a new file name.

alter table public.companies add column if not exists branding jsonb not null default '{}'::jsonb;
grant update (branding) on public.companies to authenticated;   -- the existing "admins rename company" policy limits it to owner/admin

-- Existing companies keep today's look (the mountain-house photo); new ones start plain and are asked to choose.
update public.companies set branding = '{"bg": "photo:classic", "chosen": true}'::jsonb where branding = '{}'::jsonb;

create or replace function private.branding_rules()
returns trigger language plpgsql set search_path = '' as $$
declare b jsonb := new.branding; k text; folder text := new.id::text || '/';
begin
  if jsonb_typeof(b) <> 'object' or length(b::text) > 1000 then raise exception 'Bad branding settings'; end if;
  for k in select jsonb_object_keys(b) loop
    if k not in ('logo', 'bg', 'bgFile', 'chosen') then raise exception 'Unknown branding setting %', k; end if;
  end loop;
  if b ? 'logo' and jsonb_typeof(b->'logo') <> 'null'
     and not (jsonb_typeof(b->'logo') = 'string' and b->>'logo' ~ ('^' || folder || 'logo-[a-z0-9]{8,40}\.(png|jpg|webp)$')) then
    raise exception 'Logo must be a file in this company''s folder';
  end if;
  if b ? 'bgFile' and jsonb_typeof(b->'bgFile') <> 'null'
     and not (jsonb_typeof(b->'bgFile') = 'string' and b->>'bgFile' ~ ('^' || folder || 'bg-[a-z0-9]{8,40}\.(png|jpg|webp)$')) then
    raise exception 'Background must be a file in this company''s folder';
  end if;
  if b ? 'bg' and not (jsonb_typeof(b->'bg') = 'string' and b->>'bg' ~ '^(plain|grad-[a-z]{2,20}|photo:[a-z0-9-]{2,40}|upload)$') then
    raise exception 'Unknown background';
  end if;
  if b->>'bg' = 'upload' and coalesce(b->>'bgFile', '') = '' then raise exception 'Upload a background first'; end if;
  if b ? 'chosen' and jsonb_typeof(b->'chosen') <> 'boolean' then raise exception 'Bad branding settings'; end if;
  return new;
end $$;
drop trigger if exists t_branding on public.companies;
create trigger t_branding before insert or update of branding on public.companies
  for each row execute function private.branding_rules();

-- Who can read a company's branding files: its staff, and its clients/subs (guests on any of its projects).
create or replace function private.can_read_branding(obj text)
returns boolean language plpgsql stable security definer set search_path = '' as $$
declare cid uuid;
begin
  if obj !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/' then return false; end if;
  cid := split_part(obj, '/', 1)::uuid;
  return private.is_staff(cid)
      or exists (select 1 from public.project_guests g where g.company_id = cid and g.user_id = (select auth.uid()));
end $$;
create or replace function private.can_write_branding(obj text)
returns boolean language plpgsql stable security definer set search_path = '' as $$
begin
  if obj !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/(logo|bg)-[a-z0-9]{8,40}\.(png|jpg|webp)$' then return false; end if;
  return private.is_admin(split_part(obj, '/', 1)::uuid);
end $$;
revoke all on function private.can_read_branding(text), private.can_write_branding(text) from public;
grant execute on function private.can_read_branding(text), private.can_write_branding(text) to authenticated;

do $$
begin
  if exists (select 1 from information_schema.schemata where schema_name = 'storage') then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
      values ('branding', 'branding', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
      on conflict (id) do update set public = false, file_size_limit = 5242880, allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp'];
    execute 'drop policy if exists "branding read" on storage.objects';
    execute 'drop policy if exists "branding add" on storage.objects';
    execute 'drop policy if exists "branding remove" on storage.objects';
    execute $p$create policy "branding read" on storage.objects for select to authenticated
      using (bucket_id = 'branding' and private.can_read_branding(name))$p$;
    execute $p$create policy "branding add" on storage.objects for insert to authenticated
      with check (bucket_id = 'branding' and private.can_write_branding(name))$p$;
    execute $p$create policy "branding remove" on storage.objects for delete to authenticated
      using (bucket_id = 'branding' and private.can_write_branding(name))$p$;
    -- no update policy: files can't be overwritten or renamed
  end if;
end $$;
