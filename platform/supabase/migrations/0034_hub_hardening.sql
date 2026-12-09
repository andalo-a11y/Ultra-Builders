-- 0034: Hub hardening after the stress test of 2026-12-09 (owner: "yes to all", 2026-12-09). Plan in plain words:
-- docs/plans/hub-hardening.md. DATA-MAP §8ad (awaiting owner OK on its rows). No new personal data, tables or fields:
-- only checks, one extra answer column and one storage read rule.
--
-- 1. Conflicts answer at once (bug D, scripts/rehearsal/COVERAGE.md). private.hub_apply refuses a write whose version
--    is stale with SQLSTATE PT409 (HTTP 409 from the database API at once), never 40001 (which the API retries by
--    itself, forever). 0026 made that change; it is repeated here because hub_apply is re-created below, so running
--    0034 alone on a database that never got 0026 still fixes it. assistant_decide (0028) already treats PT409 as stale.
-- 2. Same field, same time. Website saves can now say which version they were based on (hub_write_checked); a save
--    based on an old version is refused with PT409 and the page shows the other person's version. hub_read also returns
--    each record's version so the page knows it. hub_write (no version) stays for the scripts and older pages.
-- 3. Amounts and dates are checked inside the one write path every Hub change goes through (website, assistant,
--    client/sub uploads and the two-way sync): money fields must be a number (or a number written as text, or blank)
--    between -$50,000,000 and $50,000,000; date fields must be a real date written YYYY-MM-DD (also allowed: blank, a
--    month YYYY-MM, a date with a time after it). Only fields being written are checked, so records already holding a
--    bad value stay readable and can still be saved as long as that field isn't changed. Refusals are SQLSTATE 22023
--    (HTTP 400) with a plain message naming the field.
-- 4. Uploaded file contents. The website checks the first bytes of every upload against its type and name before the
--    upload counts (src/lib/file-sniff.mjs in /api/hub/upload and /api/guest/upload). For a client's or sub's upload
--    the website reads the file as that person, which needs: a read rule for their own upload while it is not yet
--    finished, and guest_upload_pending (which company, name and type the upload was registered with). The bucket's
--    list of allowed types (0020) is repeated so it is certain to be in place.

-- ---------- 3. amounts and dates ----------
-- Fields of Hub records that hold money (the Hub's money boxes; src/hub/guards.ts covers the same ones in the browser)
-- and dates (the Hub's date boxes, plus apDue from the supplier import).
create or replace function private.hub_amount_keys()
returns text[] language sql immutable set search_path = '' as $$
  select array['amount', 'paidAmount', 'apAmount', 'coAmount', 'requestedAmount', 'fundedAmount']
$$;
create or replace function private.hub_date_keys()
returns text[] language sql immutable set search_path = '' as $$
  select array['date', 'endDate', 'start', 'finish', 'expires', 'invoiceDate', 'dueDate', 'due', 'paidDate',
               'requestedDate', 'fundedDate', 'identified', 'noticeDue', 'apDue']
$$;

-- A money value is fine when it is blank (null or empty text), a JSON number, or text that is a plain number
-- ("4200.00", "$4,200.00", "-12.5"), and lies between -50,000,000 and 50,000,000.
create or replace function private.hub_amount_ok(v jsonb)
returns boolean language plpgsql immutable set search_path = '' as $$
declare s text;
begin
  if v is null or jsonb_typeof(v) = 'null' then return true; end if;
  if jsonb_typeof(v) = 'number' then return abs(v::text::numeric) <= 50000000; end if;
  if jsonb_typeof(v) <> 'string' then return false; end if;
  s := regexp_replace(v #>> '{}', '[$,[:space:]]', '', 'g');
  if s = '' then return true; end if;
  if length(s) > 40 or s !~ '^[-+]?([0-9]+\.?[0-9]*|\.[0-9]+)$' then return false; end if;
  return abs(s::numeric) <= 50000000;
end $$;

-- A date value is fine when it is blank (null or empty text) or text that starts with a real calendar date YYYY-MM-DD
-- (year 1000-9999), optionally followed by a time ("2026-12-01T16:00:00Z"); a month alone ("2026-11") is also allowed
-- (not seen in records today; allowed so nothing legitimate is refused).
create or replace function private.hub_date_ok(v jsonb)
returns boolean language plpgsql immutable set search_path = '' as $$
declare s text; y int; m int; d int;
begin
  if v is null or jsonb_typeof(v) = 'null' then return true; end if;
  if jsonb_typeof(v) <> 'string' then return false; end if;
  s := v #>> '{}';
  if s = '' then return true; end if;
  if s ~ '^[0-9]{4}-[0-9]{2}$' then
    return substr(s, 1, 4)::int >= 1000 and substr(s, 6, 2)::int between 1 and 12;
  end if;
  if s !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}(T[0-9]{2}:[0-9]{2}(:[0-9]{2}(\.[0-9]{1,9})?)?(Z|[+-][0-9]{2}:?[0-9]{2})?)?$' then
    return false;
  end if;
  y := substr(s, 1, 4)::int; m := substr(s, 6, 2)::int; d := substr(s, 9, 2)::int;
  if y < 1000 or m not between 1 and 12 or d < 1 then return false; end if;
  return d <= extract(day from (make_date(y, m, 1) + interval '1 month - 1 day'))::int;
end $$;

-- Checks the fields this write changes (merge: the fields sent; set: the fields whose value differs from the stored
-- record) of a project record (projects/<id>/<list>/<id>). Raises 22023 with the field's name.
create or replace function private.hub_values_check(p text, p_op text, p_data jsonb, cur jsonb)
returns void language plpgsql immutable set search_path = '' as $$
declare e record;
begin
  if p_op = 'delete' or p_data is null or jsonb_typeof(p_data) <> 'object' or p !~ '^projects/[^/]+/[^/]+/[^/]+' then return; end if;
  for e in select key, value from jsonb_each(p_data)
            where (key = any (private.hub_amount_keys()) or key = any (private.hub_date_keys()))
              and (p_op = 'merge' or cur is null or (cur -> key) is distinct from value) loop
    if e.key = any (private.hub_amount_keys()) and not private.hub_amount_ok(e.value) then
      raise exception 'That amount isn''t a number or is too large (%). The most is $50,000,000.', e.key using errcode = '22023';
    end if;
    if e.key = any (private.hub_date_keys()) and not private.hub_date_ok(e.value) then
      raise exception 'That date isn''t a real date (%). Use YYYY-MM-DD.', e.key using errcode = '22023';
    end if;
  end loop;
end $$;
revoke all on function private.hub_amount_keys(), private.hub_date_keys(), private.hub_amount_ok(jsonb), private.hub_date_ok(jsonb),
  private.hub_values_check(text, text, jsonb, jsonb) from public, anon, authenticated;

-- ---------- 1 + 3. the one write path (same body as 0026, plus the value check) ----------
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
  -- version check (the sync always sends one; -1 means "must not exist yet"). PT409, never 40001 (bug D).
  if p_base is not null and p_base <> coalesce(cur.version, -1) then
    raise exception 'changed by someone else since you read it (now version %)', coalesce(cur.version, -1) using errcode = 'PT409';
  end if;
  perform private.hub_values_check(p, p_op, p_data, cur.data);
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
revoke all on function private.hub_apply(uuid, text, text, jsonb, bigint, uuid, text, text) from public, anon, authenticated;

-- ---------- 2. versioned website saves ----------
-- Same as hub_write (0023), plus the version the page read: p_base = that version, or -1 for "must not exist yet".
-- A save based on an older version is refused with PT409 (HTTP 409). hub_write stays as it was for scripts and pages
-- that don't send a version.
create or replace function public.hub_write_checked(p_company uuid, p_path text, p_op text, p_data jsonb, p_base bigint)
returns bigint language plpgsql volatile security definer set search_path = '' as $$
declare who text; d jsonb := p_data;
begin
  if not private.hub_can_write(p_company, p_path) then
    raise exception 'You don’t have permission to change that.' using errcode = '42501';
  end if;
  if p_base is null or p_base < -1 then raise exception 'send the version you read' using errcode = '22023'; end if;
  if not private.can_money(p_company) then
    d := private.hub_keep_money(p_company, p_path, p_op, p_data);
  end if;
  select coalesce(nullif(trim(full_name), ''), 'Staff') into who from public.profiles where id = (select auth.uid());
  return private.hub_apply(p_company, p_path, p_op, d, p_base, (select auth.uid()), coalesce(who, 'Staff'), 'web');
end $$;
revoke all on function public.hub_write_checked(uuid, text, text, jsonb, bigint) from public, anon, authenticated;
grant execute on function public.hub_write_checked(uuid, text, text, jsonb, bigint) to authenticated;

-- hub_read (0023) also returns each record's version (the page sends it back with its next save). Same rows and
-- the same filtering as before; callers that only take doc_id and data are unaffected.
drop function if exists public.hub_read(uuid, text);
create function public.hub_read(p_company uuid, p_parent text)
returns table (doc_id text, data jsonb, version bigint) language sql stable security definer set search_path = '' as $$
  select d.doc_id, private.hub_view(p_company, d.parent, d.data), d.version
    from public.hub_docs d
   where d.company_id = p_company
     and d.parent = p_parent
     and private.is_staff(p_company)
     and (not d.money or private.can_money(p_company))
   order by d.doc_id
$$;
revoke all on function public.hub_read(uuid, text) from public, anon, authenticated;
grant execute on function public.hub_read(uuid, text) to authenticated;

-- ---------- 4. uploaded file contents ----------
-- For /api/guest/upload: the company, name and type a client's or sub's own unfinished upload was registered with
-- (nothing for anyone else, or once it is finished), so the website can read its first bytes as that person.
create or replace function public.guest_upload_pending(p_project uuid, p_id text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('company', f.company_id, 'name', f.name, 'type', f.content_type)
    from public.projects p
    join public.project_guests g on g.project_id = p.id and g.user_id = (select auth.uid())
    join public.hub_files f on f.company_id = p.company_id and f.id = p_id and f.created_by = g.user_id and not f.stored
   where p.id = p_project and p_id ~ '^[0-9a-f]{32}$'
   limit 1
$$;
revoke all on function public.guest_upload_pending(uuid, text) from public, anon, authenticated;
grant execute on function public.guest_upload_pending(uuid, text) to authenticated;

-- A hub-files object "<company>/<file id>" that no file record points to any more, in a company where the caller is
-- staff and the Hub is live (0004's test), checked against ALL records (security definer), not just those the caller
-- may see.
create or replace function private.hub_object_forgotten(p_name text)
returns boolean language sql stable security definer set search_path = '' as $$
  select case when p_name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{32}$'
    then private.is_staff(split_part(p_name, '/', 1)::uuid)
     and private.hub_is_live(split_part(p_name, '/', 1)::uuid)
     and not exists (select 1 from public.hub_files f
                      where f.company_id = split_part(p_name, '/', 1)::uuid and f.id = split_part(p_name, '/', 2))
    else false end
$$;
revoke all on function private.hub_object_forgotten(text) from public, anon;
grant execute on function private.hub_object_forgotten(text) to authenticated;

do $$
begin
  if exists (select 1 from information_schema.tables where table_schema = 'storage' and table_name = 'buckets') then
    -- the same list as 0020 / private.hub_type_ok (never HTML, SVG or scripts)
    update storage.buckets set allowed_mime_types = array['image/jpeg','image/png','image/webp','image/gif','image/heic','image/heif','image/vnd.dwg','image/vnd.dxf',
        'application/pdf','application/msword','application/vnd.ms-excel','application/vnd.ms-powerpoint',
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'application/vnd.openxmlformats-officedocument.presentationml.presentation','video/mp4','video/quicktime','text/csv','text/plain']
     where id = 'hub-files';
    -- a client or sub may read back their OWN upload while it is unfinished (the same test as their upload rule, 0020),
    -- so the website can check its first bytes as them before it counts; finished files keep the share rules (0019)
    execute 'drop policy if exists "hub guest read own pending upload" on storage.objects';
    execute $p$create policy "hub guest read own pending upload" on storage.objects for select to authenticated
      using (storage.objects.bucket_id = 'hub-files' and private.hub_guest_upload_ok(storage.objects.name))$p$;
    -- Removing a forgotten object (a refused upload, a removed attachment). A delete only reaches rows the person can
    -- also select (as 0029's "message file remove read"), and once a file's record is forgotten no read rule matched its
    -- object, so the 0004 "hub staff delete forgotten" rule never removed anything (found by the rehearsal: a refused
    -- fake photo stayed in storage). Both rules now use private.hub_object_forgotten, which looks for the record
    -- WITHOUT the person's row rules: 0004's own "no record" test ran under them, so a money file's object looked
    -- forgotten to field staff (who can't see money records) and they could have removed it.
    execute 'drop policy if exists "hub staff remove forgotten read" on storage.objects';
    execute $p$create policy "hub staff remove forgotten read" on storage.objects for select to authenticated
      using (storage.objects.bucket_id = 'hub-files' and private.hub_object_forgotten(storage.objects.name))$p$;
    execute 'drop policy if exists "hub staff delete forgotten" on storage.objects';
    execute $p$create policy "hub staff delete forgotten" on storage.objects for delete to authenticated
      using (storage.objects.bucket_id = 'hub-files' and private.hub_object_forgotten(storage.objects.name))$p$;
  end if;
end $$;
