-- 0050: the Draw package builder (owner-approved design 2026-12-10; plan docs/plans/draw-package.md).
-- Nicole builds the two PDFs she sends with a draw (the draw sheet and "Supporting Invoices") in the browser, and the
-- app keeps them on the DRAFT draw so she can open them again. The supporting-invoices PDF carries the LABOR SUPPORT
-- page (each crew member's dated hours), which only owner, admin and office may see (owner 2026-12-09). So:
--
--   1. hub_files.office_only (default false): an office-only file. Only owner/admin/office can read its row, its stored
--      object, and so its /_blob link. A field worker WITH the "Can handle money" switch (who reads every other money
--      file) can't; clients, subs, portals and other companies never could read money files and still can't.
--      Enforced by RESTRICTIVE policies (they are ANDed with every existing read rule, whatever path grants the read:
--      staff, share links, Portals, plan pictures, selections) on public.hub_files and storage.objects.
--   2. public.hub_file_office_only(company, file): owner/admin/office mark a file they just registered (not stored yet)
--      as office-only; it is also made a money file. One way only: nothing in the app turns office_only off.
--   3. A guard on draw records (trigger on hub_docs, so it applies to every write path, hub_apply included, without
--      re-creating hub_apply — 0045's rules stay exactly as they are): when a draw's `packages` (the built PDFs) or
--      `pkgLoose` (loose supporting files) change,
--        - the writer must be owner/admin/office (or the company's own two-way sync, which has no person);
--        - the draw must be a draft before and after (a submitted or funded draw's package is never changed);
--        - every file must be a stored file of THIS company, used by no record of another project;
--        - a "package" or "combined" PDF (they carry LABOR SUPPORT) must be office-only;
--        - at most 10 package entries and 40 loose files, objects only.
--   4. hub_file_forget: field staff with the money switch can no longer forget an office-only file.
--   5. assistant_file: never describes an office-only file to someone who can't open it.
-- No new table, no new third party. Portals and share links never expose a draw's files: private.portal_native and
-- private.hub_guest_record (0049) build a draw from a fixed list of keys (number, status, amount, dates), unchanged.
-- Tests: supabase/tests/draw_package.sql (in scripts/test-db.sh).

alter table public.hub_files add column if not exists office_only boolean not null default false;
create index if not exists hub_files_office_only on public.hub_files (id) where office_only;

-- ---------- 1. who may read an office-only file ----------
drop policy if exists "office-only hub files" on public.hub_files;
create policy "office-only hub files" on public.hub_files as restrictive for select to authenticated
  using (not office_only or private.is_manager(company_id));

-- The storage check: false only for an office-only hub file of a company where the caller is not owner/admin/office.
create or replace function private.hub_object_office_ok(p_name text)
returns boolean language sql stable security definer set search_path = '' as $$
  select not exists (select 1 from public.hub_files f
                      where f.office_only and f.id = split_part(p_name, '/', 2)
                        and f.company_id::text = split_part(p_name, '/', 1)
                        and not private.is_manager(f.company_id))
$$;
revoke all on function private.hub_object_office_ok(text) from public, anon;
grant execute on function private.hub_object_office_ok(text) to authenticated;

do $$
begin
  if exists (select 1 from information_schema.tables where table_schema = 'storage' and table_name = 'buckets') then
    execute 'drop policy if exists "hub office-only objects" on storage.objects';
    execute $p$create policy "hub office-only objects" on storage.objects as restrictive for select to authenticated
      using (storage.objects.bucket_id <> 'hub-files' or private.hub_object_office_ok(storage.objects.name))$p$;
  end if;
end $$;

-- ---------- 2. marking a new upload office-only ----------
create or replace function public.hub_file_office_only(p_company uuid, p_id text)
returns boolean language plpgsql volatile security definer set search_path = '' as $$
begin
  if not private.is_manager(p_company) or not private.hub_is_live(p_company) then
    raise exception 'Only owner, admin or office can store an office-only file.' using errcode = '42501';
  end if;
  update public.hub_files set office_only = true, money = true
   where company_id = p_company and id = p_id and created_by = (select auth.uid()) and not stored;
  return found;
end $$;
revoke all on function public.hub_file_office_only(uuid, text) from public, anon;
grant execute on function public.hub_file_office_only(uuid, text) to authenticated;

-- ---------- 3. the draw package guard ----------
-- File ids a draw record's package fields name: packages[].fileId and pkgLoose[].id.
create or replace function private.draw_pkg_files(d jsonb)
returns text[] language sql immutable set search_path = '' as $$
  select coalesce(array_agg(distinct x order by x), '{}') from (
    select e->>'fileId' x from jsonb_array_elements(case when jsonb_typeof(d->'packages') = 'array' then d->'packages' else '[]'::jsonb end) e
    union all
    select e->>'id' from jsonb_array_elements(case when jsonb_typeof(d->'pkgLoose') = 'array' then d->'pkgLoose' else '[]'::jsonb end) e
  ) s where x is not null
$$;
revoke all on function private.draw_pkg_files(jsonb) from public, anon, authenticated;

create or replace function private.draw_pkg_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  pid text;
  newf text[]; oldf text[] := '{}';
  olddata jsonb := case when tg_op = 'UPDATE' then old.data else null end;
  e jsonb; fid text;
begin
  if new.path !~ '^projects/[^/]+/draws/[^/]+$' then return new; end if;
  if olddata is not null and (new.data -> 'packages') is not distinct from (olddata -> 'packages')
     and (new.data -> 'pkgLoose') is not distinct from (olddata -> 'pkgLoose') then return new; end if;
  if olddata is null and new.data -> 'packages' is null and new.data -> 'pkgLoose' is null then return new; end if;
  -- who: owner/admin/office, or the company's own two-way sync (no person signed in; it needs the sync key)
  if (select auth.uid()) is not null and not private.is_manager(new.company_id) then
    raise exception 'Only owner, admin or office can build or change a draw package.' using errcode = '42501';
  end if;
  -- a sent draw's package is never changed, and a package only goes on a draft
  if coalesce(new.data ->> 'status', 'draft') <> 'draft' or coalesce(olddata ->> 'status', 'draft') <> 'draft' then
    raise exception 'That draw package can only be attached to a draft draw (a sent draw is never changed).' using errcode = '22023';
  end if;
  if (new.data ? 'packages' and jsonb_typeof(new.data -> 'packages') not in ('array', 'null'))
     or (new.data ? 'pkgLoose' and jsonb_typeof(new.data -> 'pkgLoose') not in ('array', 'null'))
     or coalesce(jsonb_array_length(case when jsonb_typeof(new.data -> 'packages') = 'array' then new.data -> 'packages' end), 0) > 10
     or coalesce(jsonb_array_length(case when jsonb_typeof(new.data -> 'pkgLoose') = 'array' then new.data -> 'pkgLoose' end), 0) > 40 then
    raise exception 'That draw package isn''t in the right shape.' using errcode = '22023';
  end if;
  pid := split_part(new.path, '/', 2);
  newf := private.draw_pkg_files(new.data);
  if olddata is not null then oldf := private.draw_pkg_files(olddata); end if;
  foreach fid in array newf loop
    if fid !~ '^[0-9a-f]{32}$' then
      raise exception 'That draw package names a file that isn''t a Hub file.' using errcode = '22023';
    end if;
    if fid = any (oldf) then continue; end if;   -- already on this draw: checked when it was added
    if not exists (select 1 from public.hub_files f where f.company_id = new.company_id and f.id = fid and f.stored) then
      raise exception 'That draw package names a file that isn''t stored in this company.' using errcode = '22023';
    end if;
    if exists (select 1 from public.hub_docs x
                where x.company_id = new.company_id and x.path <> 'projects/' || pid and x.path not like 'projects/' || pid || '/%'
                  and strpos(x.data::text, fid) > 0) then
      raise exception 'That draw package names a file of another project.' using errcode = '22023';
    end if;
  end loop;
  if jsonb_typeof(new.data -> 'packages') = 'array' then
    for e in select value from jsonb_array_elements(new.data -> 'packages') loop
      if jsonb_typeof(e) <> 'object' or coalesce(e ->> 'kind', '') not in ('sheet', 'package', 'combined', 'materials') then
        raise exception 'That draw package isn''t in the right shape.' using errcode = '22023';
      end if;
      if e ->> 'kind' in ('package', 'combined')
         and not exists (select 1 from public.hub_files f where f.company_id = new.company_id and f.id = e ->> 'fileId' and f.office_only) then
        raise exception 'That draw package (it carries LABOR SUPPORT) must be stored office-only.' using errcode = '22023';
      end if;
    end loop;
  end if;
  if jsonb_typeof(new.data -> 'pkgLoose') = 'array' then
    for e in select value from jsonb_array_elements(new.data -> 'pkgLoose') loop
      if jsonb_typeof(e) <> 'object' then raise exception 'That draw package isn''t in the right shape.' using errcode = '22023'; end if;
    end loop;
  end if;
  return new;
end $$;
revoke all on function private.draw_pkg_guard() from public, anon, authenticated;
drop trigger if exists hub_docs_draw_pkg on public.hub_docs;
create trigger hub_docs_draw_pkg before insert or update on public.hub_docs
  for each row execute function private.draw_pkg_guard();

-- ---------- 4. forgetting a file: an office-only one only by owner/admin/office (else 0009's body, unchanged) ----------
create or replace function public.hub_file_forget(p_company uuid, p_id text)
returns boolean language plpgsql volatile security definer set search_path = '' as $$
begin
  if not private.hub_is_live(p_company) then return false; end if;
  delete from public.hub_files f
   where f.company_id = p_company and f.id = p_id
     and (private.can_money(p_company) or (private.is_staff(p_company) and f.created_by = (select auth.uid())))
     and (not f.office_only or private.is_manager(p_company))
     and not exists (select 1 from public.hub_docs d where d.company_id = p_company and strpos(d.data::text, p_id) > 0);
  return found;
end $$;

-- ---------- 5. the assistant's file details (0011's body plus the office-only rule) ----------
create or replace function public.assistant_file(p_company uuid, p_id text)
returns table (name text, content_type text, size_bytes bigint, money boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_staff(p_company) then raise exception 'Not allowed' using errcode = '42501'; end if;
  return query select f.name, f.content_type, f.size_bytes::bigint, f.money from public.hub_files f
   where f.company_id = p_company and f.id = p_id and f.stored and (not f.money or private.can_money(p_company))
     and (not f.office_only or private.is_manager(p_company));
end $$;
