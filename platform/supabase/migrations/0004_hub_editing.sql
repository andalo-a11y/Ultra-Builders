-- 0004: Project Hub editing — the website becomes the main record.
--
-- Owner decision 2026-12-03 (ADR 0001, "Project Hub: website is the main record"):
--   * Staff edit the Hub on the website; everyone sees changes within seconds.
--   * Owner, admin, office: change anything. Field: punch items, calendar events, photos and
--     documents only (no money records, no project records).
--   * Every change keeps the previous version, who made it and when (public.hub_changes,
--     kept 1 year). Reads of that history only through functions, with the same money rule.
--   * The Projects app (artifact) stays the owner's Claude workspace. A scheduled two-way sync
--     uses the company's sync key: it reads the change log and writes with a version check,
--     so it never overwrites an edit it hasn't seen (conflicts go to the owner as a
--     "Needs your call" item; nothing is picked automatically).
--   * Until the company is switched to 'live', the Hub stays a read-only copy (0003). Once
--     live, the full-copy functions (hub_sync_docs / hub_sync_finish) refuse, so a copy can
--     never wipe out website edits.

-- ---------- mode ----------
create table private.hub_settings (
  company_id uuid primary key references public.companies (id) on delete cascade,
  mode       text not null default 'copy' check (mode in ('copy', 'live')),
  live_since timestamptz
);
alter table private.hub_settings enable row level security;
revoke all on private.hub_settings from public, anon, authenticated;

create or replace function private.hub_is_live(cid uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select mode = 'live' from private.hub_settings where company_id = cid), false)
$$;

-- ---------- versions and history ----------
alter table public.hub_docs add column version bigint not null default 0;
alter table public.hub_docs add column updated_by uuid;
alter table public.hub_docs add column updated_by_name text;

create table public.hub_changes (
  seq        bigserial primary key,
  company_id uuid not null references public.companies (id) on delete cascade,
  path       text not null,
  parent     text not null,
  doc_id     text not null,
  op         text not null check (op in ('set', 'delete')),
  before     jsonb,                 -- the previous version (null if it didn't exist)
  after      jsonb,                 -- the new version (null for a delete)
  money      boolean not null,
  actor      uuid,                  -- the signed-in person (null for the sync)
  actor_name text not null,
  source     text not null check (source in ('web', 'sync')),
  at         timestamptz not null default now()
);
create index hub_changes_company_seq on public.hub_changes (company_id, seq);
create index hub_changes_company_at on public.hub_changes (company_id, at);
alter table public.hub_changes enable row level security;
revoke all on public.hub_changes from public, anon, authenticated;
create policy "no direct access" on public.hub_changes for select to authenticated using (false);

-- ---------- who may write what ----------
create or replace function private.hub_path_ok(p text)
returns boolean language sql immutable set search_path = '' as $$
  select p ~ '^[A-Za-z0-9_.~:@+-]{1,200}(/[A-Za-z0-9_.~:@+-]{1,200}){1,14}$'
     and p !~ '(^|/)\.\.?(/|$)'
     and coalesce(array_length(string_to_array(p, '/'), 1), 0) % 2 = 0
$$;

create or replace function private.hub_can_write(cid uuid, p text)
returns boolean language sql stable security definer set search_path = '' as $$
  select private.hub_path_ok(p) and (
    private.is_manager(cid)
    or (private.is_staff(cid) and p ~ '^projects/[A-Za-z0-9_.~:@+-]{1,200}/(punch|events|photos|documents)/[A-Za-z0-9_.~:@+-]{1,200}$')
  )
$$;

-- Applies one change and records it. Caller has already checked permission.
create or replace function private.hub_apply(cid uuid, p text, p_op text, p_data jsonb, p_base bigint,
                                             p_actor uuid, p_actor_name text, p_source text)
returns bigint language plpgsql volatile security definer set search_path = '' as $$
declare
  cur public.hub_docs%rowtype;
  parts text[] := string_to_array(p, '/');
  k int := array_length(parts, 1);
  newdata jsonb;
  s bigint;
begin
  if not private.hub_is_live(cid) then
    raise exception 'The Project Hub is still a read-only copy. Make changes in the Projects app for now.' using errcode = '42501';
  end if;
  if p_op not in ('set', 'merge', 'delete') then raise exception 'unknown change type'; end if;
  if p_op <> 'delete' and (p_data is null or jsonb_typeof(p_data) <> 'object') then raise exception 'send the record as an object'; end if;
  select * into cur from public.hub_docs where company_id = cid and path = p for update;
  -- version check (the sync always sends one; -1 means "must not exist yet")
  if p_base is not null and p_base <> coalesce(cur.version, -1) then
    raise exception 'changed by someone else since you read it (now version %)', coalesce(cur.version, -1) using errcode = '40001';
  end if;
  if p_op = 'delete' then
    if cur.path is null then return coalesce(p_base, 0); end if;
    insert into public.hub_changes (company_id, path, parent, doc_id, op, before, after, money, actor, actor_name, source)
    values (cid, p, cur.parent, cur.doc_id, 'delete', cur.data, null, cur.money, p_actor, p_actor_name, p_source)
    returning seq into s;
    delete from public.hub_docs where company_id = cid and path = p;
    return s;
  end if;
  newdata := case when p_op = 'merge' then coalesce(cur.data, '{}'::jsonb) || p_data else p_data end;
  if cur.path is not null and cur.data = newdata then return cur.version; end if;   -- nothing changed
  insert into public.hub_changes (company_id, path, parent, doc_id, op, before, after, money, actor, actor_name, source)
  values (cid, p, array_to_string(parts[1:k - 1], '/'), parts[k], 'set', cur.data, newdata, private.hub_is_money(p), p_actor, p_actor_name, p_source)
  returning seq into s;
  insert into public.hub_docs (company_id, path, parent, doc_id, data, money, version, updated_by, updated_by_name, synced_at)
  values (cid, p, array_to_string(parts[1:k - 1], '/'), parts[k], newdata, private.hub_is_money(p), s, p_actor, p_actor_name, now())
  on conflict (company_id, path) do update
    set data = excluded.data, money = excluded.money, version = excluded.version,
        updated_by = excluded.updated_by, updated_by_name = excluded.updated_by_name, synced_at = now();
  -- files used by a record field staff can see become visible to field staff (project records excluded:
  -- field staff only get a project's name and address)
  if not private.hub_is_money(p) and k > 2 then
    update public.hub_files f set money = false
     where f.company_id = cid and f.money and strpos(newdata::text, f.id) > 0;
  end if;
  return s;
end $$;

-- ---------- website: write ----------
-- p_op: 'set' (replace the record), 'merge' (change the given fields), 'delete'.
create or replace function public.hub_write(p_company uuid, p_path text, p_op text, p_data jsonb default null)
returns bigint language plpgsql volatile security definer set search_path = '' as $$
declare who text;
begin
  if not private.hub_can_write(p_company, p_path) then
    raise exception 'You don’t have permission to change that.' using errcode = '42501';
  end if;
  select coalesce(nullif(trim(full_name), ''), 'Staff') into who from public.profiles where id = (select auth.uid());
  return private.hub_apply(p_company, p_path, p_op, p_data, null, (select auth.uid()), coalesce(who, 'Staff'), 'web');
end $$;

-- ---------- website: live updates ----------
-- The newest change number (the page starts listening from here).
create or replace function public.hub_head(p_company uuid)
returns bigint language sql stable security definer set search_path = '' as $$
  select case when private.is_staff(p_company)
              then coalesce((select max(seq) from public.hub_changes where company_id = p_company), 0) end
$$;

-- Records changed after change number p_after, as this person may see them now
-- (op 'delete' = gone). Field staff get project records cut down as in hub_read.
create or replace function public.hub_changes_since(p_company uuid, p_after bigint)
returns table (seq bigint, path text, parent text, doc_id text, op text, data jsonb)
language sql stable security definer set search_path = '' as $$
  with latest as (
    select distinct on (c.path) c.seq, c.path, c.parent, c.doc_id, c.money
      from public.hub_changes c
     where c.company_id = p_company and c.seq > p_after and private.is_staff(p_company)
     order by c.path, c.seq desc
  )
  select l.seq, l.path, l.parent, l.doc_id,
         case when d.path is null then 'delete' else 'set' end,
         case when d.path is null then null
              when private.is_manager(p_company) or d.parent <> 'projects' then d.data
              else (select coalesce(jsonb_object_agg(e.key, e.value), '{}'::jsonb) from jsonb_each(d.data) e
                     where e.key in ('name', 'address', 'team', 'contacts', 'createdAt', 'updatedAt')) end
    from latest l
    left join public.hub_docs d on d.company_id = p_company and d.path = l.path
   where not l.money or private.is_manager(p_company)
   order by l.seq
   limit 1000
$$;

-- When the Hub last changed (copy or edit).
create or replace function public.hub_last_sync(p_company uuid)
returns timestamptz language sql stable security definer set search_path = '' as $$
  select greatest((select max(synced_at) from public.hub_docs where company_id = p_company),
                  (select max(at) from public.hub_changes where company_id = p_company))
   where private.is_staff(p_company)
$$;

-- Is this company's Hub editable on the website yet?
create or replace function public.hub_is_live(p_company uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select private.is_staff(p_company) and private.hub_is_live(p_company)
$$;

-- ---------- website: files ----------
alter table public.hub_files add column created_by uuid;

-- Register a new upload; returns its id. The browser then stores the file at <company>/<id>.
create or replace function public.hub_new_file(p_company uuid, p_name text, p_type text, p_size bigint)
returns text language plpgsql volatile security definer set search_path = '' as $$
declare fid text := encode(extensions.gen_random_bytes(16), 'hex');
begin
  if not private.is_staff(p_company) or not private.hub_is_live(p_company) then
    raise exception 'You don’t have permission to upload here.' using errcode = '42501';
  end if;
  if p_type !~ '^(image/(jpeg|png|webp|gif|heic|heif)|application/pdf|video/(mp4|quicktime))$' then
    raise exception 'unsupported_type';
  end if;
  if p_size is null or p_size <= 0 or p_size > 52428800 then raise exception 'too_large'; end if;
  insert into public.hub_files (company_id, id, name, content_type, size_bytes, money, stored, created_by)
  values (p_company, fid, left(coalesce(nullif(trim(p_name), ''), 'file'), 255), p_type, p_size,
          private.is_manager(p_company), false, (select auth.uid()));
  return fid;
end $$;

create or replace function public.hub_file_stored(p_company uuid, p_id text)
returns boolean language plpgsql volatile security definer set search_path = '' as $$
begin
  update public.hub_files set stored = true
   where company_id = p_company and id = p_id and created_by = (select auth.uid()) and private.is_staff(p_company);
  return found;
end $$;

-- Forget a file nobody uses any more (the page removed the attachment). Managers, or whoever
-- uploaded it. The storage object is then removed by the same person (policy below).
create or replace function public.hub_file_forget(p_company uuid, p_id text)
returns boolean language plpgsql volatile security definer set search_path = '' as $$
begin
  if not private.hub_is_live(p_company) then return false; end if;
  delete from public.hub_files f
   where f.company_id = p_company and f.id = p_id
     and (private.is_manager(p_company) or (private.is_staff(p_company) and f.created_by = (select auth.uid())))
     and not exists (select 1 from public.hub_docs d where d.company_id = p_company and strpos(d.data::text, p_id) > 0);
  return found;
end $$;

-- ---------- the two-way sync (sync key in x-hub-sync-token) ----------
-- The change log after p_after (oldest first), with before/after, who and where from.
create or replace function public.hub_sync_changes(p_after bigint, p_limit int default 500)
returns table (seq bigint, path text, op text, before jsonb, after jsonb, actor_name text, source text, at timestamptz)
language plpgsql volatile security definer set search_path = '' as $$
declare cid uuid := private.hub_sync_company();
begin
  if cid is null then raise exception 'not allowed' using errcode = '42501'; end if;
  delete from public.hub_changes where company_id = cid and hub_changes.at < now() - interval '1 year';   -- retention
  return query
    select c.seq, c.path, c.op, c.before, c.after, c.actor_name, c.source, c.at
      from public.hub_changes c
     where c.company_id = cid and c.seq > p_after
     order by c.seq
     limit least(greatest(coalesce(p_limit, 500), 1), 1000);
end $$;

-- Current version and contents of some records (version -1 = doesn't exist).
create or replace function public.hub_sync_get(p_paths text[])
returns table (path text, version bigint, data jsonb)
language sql stable security definer set search_path = '' as $$
  select p, coalesce(d.version, -1), d.data
    from unnest(p_paths) p
    left join public.hub_docs d on d.company_id = private.hub_sync_company() and d.path = p
   where private.hub_sync_company() is not null and cardinality(p_paths) <= 500
$$;

-- Write one record from the Projects app, only if it is still at version p_base
-- (-1 = must not exist yet). Raises 40001 on a conflict; the sync then asks the owner.
create or replace function public.hub_sync_write(p_path text, p_op text, p_data jsonb, p_base bigint)
returns bigint language plpgsql volatile security definer set search_path = '' as $$
declare cid uuid := private.hub_sync_company();
begin
  if cid is null then raise exception 'not allowed' using errcode = '42501'; end if;
  if p_base is null then raise exception 'send the version you read (p_base)'; end if;
  if not private.hub_path_ok(p_path) then raise exception 'bad document path'; end if;
  return private.hub_apply(cid, p_path, p_op, p_data, p_base, null, 'Projects app (Claude)', 'sync');
end $$;

-- Switch the company to live editing (one-way; done once, after the final copy).
create or replace function public.hub_sync_go_live()
returns timestamptz language plpgsql volatile security definer set search_path = '' as $$
declare cid uuid := private.hub_sync_company(); t timestamptz := now();
begin
  if cid is null then raise exception 'not allowed' using errcode = '42501'; end if;
  insert into private.hub_settings (company_id, mode, live_since) values (cid, 'live', t)
  on conflict (company_id) do update set mode = 'live', live_since = coalesce(private.hub_settings.live_since, t);
  update public.hub_docs set version = 0 where company_id = cid and version is null;
  return (select live_since from private.hub_settings where company_id = cid);
end $$;

-- Once live, the full copy (0003) must never run again: it would wipe out website edits.
create or replace function private.hub_copy_allowed()
returns void language plpgsql stable security definer set search_path = '' as $$
begin
  if private.hub_is_live(private.hub_sync_company()) then
    raise exception 'This Hub is live: the website is the main record, so a full copy is not allowed. Use the two-way sync.' using errcode = '42501';
  end if;
end $$;

create or replace function public.hub_sync_docs(p_docs jsonb)
returns integer language plpgsql volatile security definer set search_path = '' as $$
declare
  cid uuid := private.hub_sync_company();
  d jsonb; p text; parts text[]; n int := 0; k int;
begin
  if cid is null then raise exception 'not allowed' using errcode = '42501'; end if;
  perform private.hub_copy_allowed();
  if jsonb_typeof(p_docs) <> 'array' or jsonb_array_length(p_docs) > 500 then
    raise exception 'send an array of at most 500 documents';
  end if;
  for d in select value from jsonb_array_elements(p_docs) loop
    p := d ->> 'path';
    parts := string_to_array(p, '/');
    k := coalesce(array_length(parts, 1), 0);
    if k < 2 or k % 2 <> 0 or p ~ '(^|/)\.\.?(/|$)' then raise exception 'bad document path: %', left(coalesce(p, ''), 80); end if;
    insert into public.hub_docs (company_id, path, parent, doc_id, data, money)
    values (cid, p, array_to_string(parts[1:k - 1], '/'), parts[k], d -> 'data', private.hub_is_money(p))
    on conflict (company_id, path) do update
      set data = excluded.data, money = excluded.money, synced_at = now()
      where public.hub_docs.data is distinct from excluded.data or public.hub_docs.money <> excluded.money;
    n := n + 1;
  end loop;
  return n;
end $$;

create or replace function public.hub_sync_finish(p_paths text[])
returns integer language plpgsql volatile security definer set search_path = '' as $$
declare cid uuid := private.hub_sync_company(); n int;
begin
  if cid is null then raise exception 'not allowed' using errcode = '42501'; end if;
  perform private.hub_copy_allowed();
  if p_paths is null or cardinality(p_paths) = 0 then raise exception 'empty list: refusing to clear the copy'; end if;
  delete from public.hub_docs where company_id = cid and not (path = any (p_paths));
  get diagnostics n = row_count;
  update public.hub_files f
     set money = not exists (select 1 from public.hub_docs d
                              where d.company_id = cid and not d.money and d.parent <> 'projects'
                                and strpos(d.data::text, f.id) > 0)
   where f.company_id = cid;
  return n;
end $$;

-- ---------- grants ----------
revoke all on function private.hub_is_live(uuid), private.hub_path_ok(text), private.hub_can_write(uuid, text),
  private.hub_apply(uuid, text, text, jsonb, bigint, uuid, text, text), private.hub_copy_allowed() from public, anon, authenticated;
revoke all on function public.hub_write(uuid, text, text, jsonb), public.hub_head(uuid), public.hub_changes_since(uuid, bigint),
  public.hub_is_live(uuid), public.hub_new_file(uuid, text, text, bigint), public.hub_file_stored(uuid, text),
  public.hub_file_forget(uuid, text), public.hub_sync_changes(bigint, int), public.hub_sync_get(text[]),
  public.hub_sync_write(text, text, jsonb, bigint), public.hub_sync_go_live() from public, anon, authenticated;
grant execute on function private.hub_is_live(uuid) to authenticated;   -- used by the storage policies below
grant execute on function public.hub_write(uuid, text, text, jsonb), public.hub_head(uuid), public.hub_changes_since(uuid, bigint),
  public.hub_is_live(uuid), public.hub_new_file(uuid, text, text, bigint), public.hub_file_stored(uuid, text),
  public.hub_file_forget(uuid, text) to authenticated;
grant execute on function public.hub_sync_changes(bigint, int), public.hub_sync_get(text[]),
  public.hub_sync_write(text, text, jsonb, bigint), public.hub_sync_go_live() to anon, authenticated;
-- re-created above; keep the 0003 grants
revoke all on function public.hub_sync_docs(jsonb), public.hub_sync_finish(text[]), public.hub_last_sync(uuid) from public, anon, authenticated;
grant execute on function public.hub_sync_docs(jsonb), public.hub_sync_finish(text[]) to anon, authenticated;
grant execute on function public.hub_last_sync(uuid) to authenticated;

-- ---------- storage ----------
do $$
begin
  if exists (select 1 from information_schema.tables where table_schema = 'storage' and table_name = 'buckets') then
    execute 'drop policy if exists "hub staff upload" on storage.objects';
    execute 'drop policy if exists "hub staff delete forgotten" on storage.objects';
    execute 'drop policy if exists "hub sync read" on storage.objects';
    -- staff store a file they registered with hub_new_file (not yet stored)
    execute $p$create policy "hub staff upload" on storage.objects for insert to authenticated
      with check (storage.objects.bucket_id = 'hub-files'
                  and exists (select 1 from public.hub_files f
                               where storage.objects.name = f.company_id::text || '/' || f.id
                                 and f.created_by = (select auth.uid()) and not f.stored
                                 and private.is_staff(f.company_id)))$p$;
    -- after hub_file_forget, staff remove the leftover object
    execute $p$create policy "hub staff delete forgotten" on storage.objects for delete to authenticated
      using (storage.objects.bucket_id = 'hub-files'
             and private.is_staff(((storage.foldername(storage.objects.name))[1])::uuid)
             and private.hub_is_live(((storage.foldername(storage.objects.name))[1])::uuid)
             and not exists (select 1 from public.hub_files f
                              where storage.objects.name = f.company_id::text || '/' || f.id))$p$;
    -- the sync reads its own company's files (to copy website uploads into the Projects app)
    execute $p$create policy "hub sync read" on storage.objects for select to anon
      using (storage.objects.bucket_id = 'hub-files'
             and private.hub_sync_company() is not null
             and (storage.foldername(storage.objects.name))[1] = private.hub_sync_company()::text)$p$;
  end if;
end $$;
