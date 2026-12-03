-- 0003: Project Hub — a read-only copy of the "Ultra Builders Projects" artifact.
--
-- The artifact stays the master. Each night its records are copied here unchanged
-- (same document paths, same fields), and the website shows the artifact's own page
-- on top of this copy. Owner decision 2026-12-03 (ADR 0001, "Project Hub").
--
-- Who sees what
--   * Company staff (owner, admin, office, field) can open the hub.
--   * Money records (invoices, estimates, draws, change orders, review/“needs your call”,
--     run logs, ops) and their files: owner, admin and office only.
--   * Project records: field staff get name/address/team/contacts only (no budget,
--     loan or lender fields).
--   * Guests (subs, clients, architects) never see the hub.
--   * Nobody writes through the API. The only way in is the nightly copy, which must
--     present the company's sync key in the x-hub-sync-token header.

-- ---------- tables ----------
create table public.hub_docs (
  company_id uuid not null references public.companies (id) on delete cascade,
  path       text not null,   -- artifact document path, e.g. projects/ar54/invoices/inv_x
  parent     text not null,   -- its collection path, e.g. projects/ar54/invoices
  doc_id     text not null,
  data       jsonb not null,
  money      boolean not null,
  synced_at  timestamptz not null default now(),
  primary key (company_id, path),
  constraint hub_docs_path_shape check (path ~ '^[A-Za-z0-9_.~:@+-]{1,200}(/[A-Za-z0-9_.~:@+-]{1,200}){1,14}$'),
  constraint hub_docs_no_dot_segments check (path !~ '(^|/)\.\.?(/|$)'),
  constraint hub_docs_is_object check (jsonb_typeof(data) = 'object'),
  constraint hub_docs_size check (pg_column_size(data) <= 1048576)
);
create index hub_docs_parent on public.hub_docs (company_id, parent);

create table public.hub_files (
  company_id   uuid not null references public.companies (id) on delete cascade,
  id           text not null,   -- the artifact's asset id (32 hex)
  name         text not null,
  content_type text not null,
  size_bytes   bigint not null,
  money        boolean not null default true,
  stored       boolean not null default false,  -- the file itself is in storage
  synced_at    timestamptz not null default now(),
  primary key (company_id, id),
  constraint hub_files_id_shape check (id ~ '^[0-9a-f]{32}$'),
  constraint hub_files_name check (char_length(name) between 1 and 255),
  constraint hub_files_type check (char_length(content_type) between 1 and 100),
  constraint hub_files_size check (size_bytes between 0 and 52428800)
);

create table private.hub_sync_keys (
  company_id uuid primary key references public.companies (id) on delete cascade,
  key_hash   text not null unique,
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid()
);

alter table public.hub_docs  enable row level security;
alter table public.hub_files enable row level security;
alter table private.hub_sync_keys enable row level security;   -- no policies: only the hub_ functions read it
revoke all on public.hub_docs, public.hub_files from anon, authenticated;
revoke all on private.hub_sync_keys from public, anon, authenticated;
grant select on public.hub_files to authenticated;   -- rows filtered by the policy below
-- hub_docs: no direct access at all; reads go through hub_read().
create policy "no direct access" on public.hub_docs for select to authenticated using (false);

create policy "staff read hub files" on public.hub_files for select to authenticated
  using (private.is_staff(company_id) and (not money or private.is_manager(company_id)));

-- ---------- helpers ----------
-- Money collections (by artifact path).
create or replace function private.hub_is_money(p text)
returns boolean language sql immutable set search_path = '' as $$
  select coalesce((string_to_array(p, '/'))[1] in ('review', 'runs', 'ops'), false)
      or coalesce((string_to_array(p, '/'))[1] = 'projects'
          and (string_to_array(p, '/'))[3] in ('invoices', 'estimates', 'draws', 'changeOrders', 'review'), false)
$$;

-- The company whose sync key is in this request's x-hub-sync-token header (or null).
create or replace function private.hub_sync_company()
returns uuid language plpgsql stable security definer set search_path = '' as $$
declare tok text;
begin
  begin
    tok := (current_setting('request.headers', true)::json) ->> 'x-hub-sync-token';
  exception when others then
    return null;
  end;
  if tok is null or length(tok) < 32 or length(tok) > 200 then return null; end if;
  return (select company_id from private.hub_sync_keys
           where key_hash = encode(extensions.digest(tok, 'sha256'), 'hex'));
end $$;

-- Is this storage object name one of the sync company's known files? (used by the upload policy)
create or replace function private.hub_file_known(obj_name text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.hub_files f
                  where f.company_id = private.hub_sync_company()
                    and obj_name = f.company_id::text || '/' || f.id)
$$;

-- ---------- reading (website) ----------
-- One collection of the copy, as the signed-in person is allowed to see it.
create or replace function public.hub_read(p_company uuid, p_parent text)
returns table (doc_id text, data jsonb) language sql stable security definer set search_path = '' as $$
  select d.doc_id,
         case when private.is_manager(p_company) or d.parent <> 'projects' then d.data
              else (select coalesce(jsonb_object_agg(e.key, e.value), '{}'::jsonb)
                      from jsonb_each(d.data) e
                     where e.key in ('name', 'address', 'team', 'contacts', 'createdAt', 'updatedAt'))
         end
    from public.hub_docs d
   where d.company_id = p_company
     and d.parent = p_parent
     and private.is_staff(p_company)
     and (not d.money or private.is_manager(p_company))
   order by d.doc_id
$$;

-- When the copy was last refreshed (shown on the page).
create or replace function public.hub_last_sync(p_company uuid)
returns timestamptz language sql stable security definer set search_path = '' as $$
  select max(synced_at) from public.hub_docs where company_id = p_company and private.is_staff(p_company)
$$;

-- ---------- sync key (owner/admin create it on the website; shown once) ----------
create or replace function public.hub_new_sync_key(p_company uuid)
returns text language plpgsql volatile security definer set search_path = '' as $$
declare tok text := encode(extensions.gen_random_bytes(32), 'hex');
begin
  if not private.is_admin(p_company) then
    raise exception 'Only the owner or an admin can do that' using errcode = '42501';
  end if;
  insert into private.hub_sync_keys (company_id, key_hash)
  values (p_company, encode(extensions.digest(tok, 'sha256'), 'hex'))
  on conflict (company_id) do update
    set key_hash = excluded.key_hash, created_at = now(), created_by = auth.uid();
  return tok;
end $$;

create or replace function public.hub_has_sync_key(p_company uuid)
returns timestamptz language sql stable security definer set search_path = '' as $$
  select created_at from private.hub_sync_keys where company_id = p_company and private.is_admin(p_company)
$$;

-- ---------- writing (nightly copy only) ----------
-- Upsert up to 500 documents: [{path, data}, ...]
create or replace function public.hub_sync_docs(p_docs jsonb)
returns integer language plpgsql volatile security definer set search_path = '' as $$
declare
  cid uuid := private.hub_sync_company();
  d jsonb; p text; parts text[]; n int := 0; k int;
begin
  if cid is null then raise exception 'not allowed' using errcode = '42501'; end if;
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

-- Upsert file records: [{id, name, contentType, size}, ...]
create or replace function public.hub_sync_files(p_files jsonb)
returns integer language plpgsql volatile security definer set search_path = '' as $$
declare cid uuid := private.hub_sync_company(); f jsonb; n int := 0;
begin
  if cid is null then raise exception 'not allowed' using errcode = '42501'; end if;
  if jsonb_typeof(p_files) <> 'array' or jsonb_array_length(p_files) > 500 then
    raise exception 'send an array of at most 500 files';
  end if;
  for f in select value from jsonb_array_elements(p_files) loop
    insert into public.hub_files (company_id, id, name, content_type, size_bytes)
    values (cid, f ->> 'id', left(coalesce(nullif(f ->> 'name', ''), 'file'), 255),
            left(coalesce(nullif(f ->> 'contentType', ''), 'application/octet-stream'), 100),
            coalesce((f ->> 'size')::bigint, 0))
    on conflict (company_id, id) do update
      set name = excluded.name, content_type = excluded.content_type, size_bytes = excluded.size_bytes, synced_at = now();
    n := n + 1;
  end loop;
  return n;
end $$;

-- Which company this sync key belongs to (storage paths start with it).
create or replace function public.hub_sync_whoami()
returns uuid language sql stable security definer set search_path = '' as $$
  select private.hub_sync_company()
$$;

-- Which file ids still need uploading.
create or replace function public.hub_files_missing()
returns setof text language sql stable security definer set search_path = '' as $$
  select id from public.hub_files where company_id = private.hub_sync_company() and not stored order by id
$$;

-- Mark files as uploaded (after the upload to storage succeeded).
create or replace function public.hub_mark_stored(p_ids text[])
returns integer language plpgsql volatile security definer set search_path = '' as $$
declare cid uuid := private.hub_sync_company(); n int;
begin
  if cid is null then raise exception 'not allowed' using errcode = '42501'; end if;
  update public.hub_files set stored = true where company_id = cid and id = any (p_ids);
  get diagnostics n = row_count;
  return n;
end $$;

-- Finish a full copy: remove documents the master no longer has (the copy mirrors the
-- master; nothing is deleted from the master), then work out which files are money-only.
create or replace function public.hub_sync_finish(p_paths text[])
returns integer language plpgsql volatile security definer set search_path = '' as $$
declare cid uuid := private.hub_sync_company(); n int;
begin
  if cid is null then raise exception 'not allowed' using errcode = '42501'; end if;
  if p_paths is null or cardinality(p_paths) = 0 then raise exception 'empty list: refusing to clear the copy'; end if;
  delete from public.hub_docs where company_id = cid and not (path = any (p_paths));
  get diagnostics n = row_count;
  -- A file is visible to field staff only if some non-money record uses it. Project records
  -- count as money here: field staff only get their name/address, not their files (budgets).
  update public.hub_files f
     set money = not exists (select 1 from public.hub_docs d
                              where d.company_id = cid and not d.money and d.parent <> 'projects'
                                and strpos(d.data::text, f.id) > 0)
   where f.company_id = cid;
  return n;
end $$;

-- The storage upload policy runs as anon and calls private.hub_sync_company().
-- (The private schema is never exposed through the API; usage only allows that call.)
grant usage on schema private to anon;
revoke all on function private.hub_sync_company(), private.hub_is_money(text), private.hub_file_known(text) from public, anon;
grant execute on function private.hub_sync_company(), private.hub_file_known(text) to anon, authenticated;
grant execute on function private.hub_is_money(text) to authenticated;

revoke all on function public.hub_read(uuid, text), public.hub_last_sync(uuid), public.hub_new_sync_key(uuid),
  public.hub_has_sync_key(uuid), public.hub_sync_docs(jsonb), public.hub_sync_files(jsonb), public.hub_files_missing(),
  public.hub_mark_stored(text[]), public.hub_sync_finish(text[]), public.hub_sync_whoami() from public, anon, authenticated;
grant execute on function public.hub_read(uuid, text), public.hub_last_sync(uuid), public.hub_new_sync_key(uuid),
  public.hub_has_sync_key(uuid) to authenticated;
-- The nightly copy calls these with the publishable key (role anon) plus the sync-key header.
grant execute on function public.hub_sync_docs(jsonb), public.hub_sync_files(jsonb), public.hub_files_missing(),
  public.hub_mark_stored(text[]), public.hub_sync_finish(text[]), public.hub_sync_whoami() to anon, authenticated;

-- ---------- storage: private bucket hub-files, objects at <company_id>/<file id> ----------
do $$
begin
  if exists (select 1 from information_schema.tables where table_schema = 'storage' and table_name = 'buckets') then
    insert into storage.buckets (id, name, public, file_size_limit)
    values ('hub-files', 'hub-files', false, 52428800)
    on conflict (id) do update set public = false, file_size_limit = 52428800;

    execute 'drop policy if exists "hub staff read" on storage.objects';
    execute 'drop policy if exists "hub sync upload" on storage.objects';
    execute $p$create policy "hub staff read" on storage.objects for select to authenticated
      using (storage.objects.bucket_id = 'hub-files'
             and exists (select 1 from public.hub_files f
                          where f.company_id::text = (storage.foldername(storage.objects.name))[1]
                            and storage.objects.name = f.company_id::text || '/' || f.id
                            and private.is_staff(f.company_id)
                            and (not f.money or private.is_manager(f.company_id))))$p$;
    execute $p$create policy "hub sync upload" on storage.objects for insert to anon, authenticated
      with check (storage.objects.bucket_id = 'hub-files'
                  and private.hub_file_known(storage.objects.name))$p$;
  end if;
end $$;
