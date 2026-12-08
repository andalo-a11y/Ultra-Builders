-- 0032: small previews of existing Hub photos (speed, owner complaint 2026-12-09: "the website's still way too slow
-- … reconsider … the photos"). NEEDS THE OWNER'S OK BEFORE IT RUNS ON THE LIVE DATABASE (functions only: no new
-- table, column or policy; no new kind of data — a preview is a smaller copy of a photo already stored).
--
-- Photos uploaded on the site are up to 4000 px (2–3 MB); lists and grids showed them full size. New uploads now
-- also store a ≤ 512 px preview from the browser (src/hub/shim.ts) as "<photo id>.thumb.jpg"; /_blob/<id>?s=t sends
-- it to anyone who may open the photo itself (src/app/_blob/[id]/route.ts). For the photos already stored, the
-- owner runs scripts/hub-thumbs.mjs with the Hub sync key; it needs these two functions:
--   hub_sync_thumb_todo(min bytes)  → stored photos (JPEG/PNG/WebP) of at least that size that have no stored preview
--   hub_sync_thumb_add(photo, preview id, size) → registers the preview with the photo's own money setting (so field
--                                     staff get previews of the photos they may open, and never of money photos),
--                                     created_by empty (the website's preview rule trusts only empty = the Hub's own
--                                     sync, or the photo's own uploader). The script then uploads it and marks it
--                                     stored with hub_mark_stored, as scripts/hub-sync.mjs does for every file.
-- Both answer only to the company's sync key (hub_sync_company), like every hub_sync_* function.

create or replace function public.hub_sync_thumb_todo(p_min_bytes bigint default 300000)
returns table (id text, content_type text, size_bytes bigint)
language sql stable security definer set search_path = '' as $$
  select f.id, f.content_type, f.size_bytes
    from public.hub_files f
   where f.company_id = private.hub_sync_company()
     and f.stored
     and f.content_type in ('image/jpeg', 'image/png', 'image/webp')
     and f.size_bytes >= greatest(coalesce(p_min_bytes, 300000), 0)
     and f.name !~ '^[0-9a-f]{32}\.thumb\.jpg$'
     and not exists (select 1 from public.hub_files t
                      where t.company_id = f.company_id and t.name = f.id || '.thumb.jpg' and t.stored)
   order by f.id
   limit 2000
$$;

create or replace function public.hub_sync_thumb_add(p_photo text, p_thumb text, p_size bigint)
returns boolean language plpgsql volatile security definer set search_path = '' as $$
declare cid uuid := private.hub_sync_company(); ph public.hub_files;
begin
  if cid is null then raise exception 'not allowed' using errcode = '42501'; end if;
  if p_photo !~ '^[0-9a-f]{32}$' or p_thumb !~ '^[0-9a-f]{32}$' or p_photo = p_thumb then raise exception 'bad id' using errcode = '22023'; end if;
  if p_size is null or p_size < 1 or p_size > 5242880 then raise exception 'a preview is at most 5 MB' using errcode = '22023'; end if;
  select * into ph from public.hub_files where company_id = cid and id = p_photo and stored
     and content_type in ('image/jpeg', 'image/png', 'image/webp');
  if not found then raise exception 'no such photo' using errcode = '22023'; end if;
  -- an id already used by another file is never taken over
  if exists (select 1 from public.hub_files where company_id = cid and id = p_thumb and name <> p_photo || '.thumb.jpg') then
    raise exception 'id in use' using errcode = '22023';
  end if;
  insert into public.hub_files (company_id, id, name, content_type, size_bytes, money, stored, created_by)
  values (cid, p_thumb, p_photo || '.thumb.jpg', 'image/jpeg', p_size, ph.money, false, null)
  on conflict (company_id, id) do update set size_bytes = excluded.size_bytes, money = excluded.money, synced_at = now()
    where public.hub_files.stored = false;
  return true;
end $$;

revoke all on function public.hub_sync_thumb_todo(bigint), public.hub_sync_thumb_add(text, text, bigint) from public, anon, authenticated;
grant execute on function public.hub_sync_thumb_todo(bigint), public.hub_sync_thumb_add(text, text, bigint) to anon, authenticated;
