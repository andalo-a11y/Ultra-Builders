-- 0020: photos uploaded on the site by staff, subcontractors and clients (owner OK 2026-12-07; plan
-- docs/adr/plan-photos-copy.md "Uploading photos on the site"; DATA-MAP §8n "Photos and PDFs uploaded on the site").
-- Staff already upload into the Hub (hub_new_file, 0004); field staff may now also mark client/sub photos as handled
-- (projects/<id>/guestphotos/<id>).
-- Clients, architects and subs (guests) upload files onto items a published share gives them (punch items,
-- RFIs) or into the shared Site Photos. Each upload becomes a "guestphotos" record the office sees under
-- "From clients & subs". Owner decision: the uploader and our staff see it; other guests only once the office adds it
-- to an item or day that is shared with them. They can also "Send files to the office" (section 'office', no item),
-- e.g. a sub's invoice or lien waiver; the office files it on the right record. Limits: the types below, 500 MB
-- each, 60 a day, 20 waiting at once. Photos are re-encoded on the device first (GPS and camera data stripped, src/lib/upload.ts).
-- RFI shares get a "Photos & files" detail.


-- ---------- file types and size (owner decisions 2026-12-07) ----------
-- Attachments on every kind of record: photos and screenshots, PDFs, videos (MP4/MOV), Office files (Word, Excel,
-- PowerPoint, CSV, text) and CAD drawings (DWG/DXF); up to 500 MB a file. Office, text and CAD files are always
-- downloaded, never shown inside the site (/_blob asks storage for a download link). Never HTML or SVG.
create or replace function private.hub_type_ok(p_type text)
returns boolean language sql immutable set search_path = '' as $$
  select coalesce(p_type ~ '^(image/(jpeg|png|webp|gif|heic|heif|vnd\.dwg|vnd\.dxf)|application/(pdf|msword|vnd\.ms-excel|vnd\.ms-powerpoint|vnd\.openxmlformats-officedocument\.(wordprocessingml\.document|spreadsheetml\.sheet|presentationml\.presentation))|video/(mp4|quicktime)|text/(csv|plain))$', false)
$$;
grant execute on function private.hub_type_ok(text) to authenticated;

alter table public.hub_files drop constraint if exists hub_files_size;
alter table public.hub_files add constraint hub_files_size check (size_bytes between 0 and 524288000);
do $$
begin
  if exists (select 1 from information_schema.tables where table_schema = 'storage' and table_name = 'buckets') then
    update storage.buckets set file_size_limit = 524288000,
      allowed_mime_types = array['image/jpeg','image/png','image/webp','image/gif','image/heic','image/heif','image/vnd.dwg','image/vnd.dxf',
        'application/pdf','application/msword','application/vnd.ms-excel','application/vnd.ms-powerpoint',
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'application/vnd.openxmlformats-officedocument.presentationml.presentation','video/mp4','video/quicktime','text/csv','text/plain']
     where id = 'hub-files';
  end if;
end $$;

-- staff uploads: the same types and size (was photos/PDF/video up to 50 MB).
-- p_money (new): is the file going on a money record (invoice, estimate, change order, draw)? Until now every file the
-- owner or office uploaded was a money file, so field staff (and clients/subs through a share) couldn't open the photos
-- and plans the office put on punch items, RFIs or the schedule. Now a file is a money file only when the uploader can
-- see money AND says it is for a money record; left out, it stays a money file (the old, safe behaviour).
drop function if exists public.hub_new_file(uuid, text, text, bigint);
create function public.hub_new_file(p_company uuid, p_name text, p_type text, p_size bigint, p_money boolean default true)
returns text language plpgsql volatile security definer set search_path = '' as $$
declare fid text := encode(extensions.gen_random_bytes(16), 'hex');
begin
  if not private.is_staff(p_company) or not private.hub_is_live(p_company) then
    raise exception 'You don’t have permission to upload here.' using errcode = '42501';
  end if;
  if not private.hub_type_ok(p_type) then raise exception 'unsupported_type'; end if;
  if p_size is null or p_size <= 0 or p_size > 524288000 then raise exception 'too_large'; end if;
  insert into public.hub_files (company_id, id, name, content_type, size_bytes, money, stored, created_by)
  values (p_company, fid, left(coalesce(nullif(trim(p_name), ''), 'file'), 255), p_type, p_size,
          private.can_money(p_company) and coalesce(p_money, true), false, (select auth.uid()));
  return fid;
end $$;
revoke all on function public.hub_new_file(uuid, text, text, bigint, boolean) from public, anon;
grant execute on function public.hub_new_file(uuid, text, text, bigint, boolean) to authenticated;

create or replace function private.hub_can_write(cid uuid, p text)
returns boolean language sql stable security definer set search_path = '' as $$
  select private.hub_path_ok(p) and (
    private.can_money(cid)
    or (private.is_staff(cid) and p ~ '^projects/[A-Za-z0-9_.~:@+-]{1,200}/(punch|events|photos|documents|phases|rfis|guestphotos)/[A-Za-z0-9_.~:@+-]{1,200}$')
  )
$$;

create or replace function private.hub_guest_field_ok(p_page text, k text)
returns boolean language sql immutable set search_path = '' as $$
  select case p_page
    when 'hub-punch'     then k in ('status', 'location', 'priority', 'due', 'description', 'checklist', 'photos')
    when 'hub-phases'    then k in ('status', 'dates', 'progress', 'notes')
    when 'hub-rfis'      then k in ('status', 'question', 'reference', 'dates', 'answer', 'impact', 'photos')
    when 'hub-photos'    then k in ('building', 'photos')
    when 'hub-documents' then k in ('date', 'discipline', 'rev', 'status', 'from', 'notes', 'files')
    else false end
$$;

create or replace function private.hub_guest_record(p_page text, p_id text, d jsonb, f text[])
returns jsonb language sql immutable set search_path = '' as $$
  select jsonb_strip_nulls(case p_page
    when 'hub-punch' then jsonb_build_object('id', p_id, 'title', coalesce(d->>'title', ''),
      'status',      case when 'status' = any (f) then d->>'status' end,
      'location',    case when 'location' = any (f) then d->>'location' end,
      'priority',    case when 'priority' = any (f) then d->>'priority' end,
      'due',         case when 'due' = any (f) then d->>'due' end,
      'endDate',     case when 'due' = any (f) then d->>'endDate' end,
      'description', case when 'description' = any (f) then d->>'description' end,
      'checklist',   case when 'checklist' = any (f) and jsonb_typeof(d->'checklist') = 'array'
                       then (select coalesce(jsonb_agg(jsonb_build_object('t', c->>'t', 'done', coalesce((c->>'done')::boolean, false))), '[]'::jsonb)
                             from jsonb_array_elements(d->'checklist') c where jsonb_typeof(c) = 'object') end,
      'files',       case when 'photos' = any (f) then private.hub_att_files(d->'attachments') end)
    when 'hub-phases' then jsonb_build_object('id', p_id, 'title', coalesce(d->>'name', ''),
      'status',   case when 'status' = any (f) then d->>'status' end,
      'start',    case when 'dates' = any (f) then d->>'start' end,
      'finish',   case when 'dates' = any (f) then d->>'finish' end,
      'progress', case when 'progress' = any (f) and jsonb_typeof(d->'pct') = 'number' then d->'pct' end,
      'notes',    case when 'notes' = any (f) then d->>'notes' end)
    when 'hub-rfis' then jsonb_build_object('id', p_id,
      'title', case when coalesce((d->>'number')::text, '0') ~ '^[1-9][0-9]{0,5}$' then 'RFI-' || lpad(d->>'number', 3, '0') || ' · ' else '' end || coalesce(d->>'subject', ''),
      'status',     case when 'status' = any (f) then d->>'status' end,
      'question',   case when 'question' = any (f) then d->>'question' end,
      'reference',  case when 'reference' = any (f) then d->>'reference' end,
      'sentOn',     case when 'dates' = any (f) then d->>'sentOn' end,
      'needBy',     case when 'dates' = any (f) then d->>'needBy' end,
      'answeredOn', case when 'dates' = any (f) then d->>'answeredOn' end,
      'answer',     case when 'answer' = any (f) then d->>'answer' end,
      'costImpact', case when 'impact' = any (f) then d->>'costImpact' end,
      'timeImpact', case when 'impact' = any (f) then d->>'timeImpact' end,
      'files',      case when 'photos' = any (f) then private.hub_att_files(d->'attachments') end)
    when 'hub-photos' then jsonb_build_object('id', p_id, 'title', coalesce(d->>'date', ''), 'date', d->>'date',
      'building', case when 'building' = any (f) then d->>'building' end,
      'files',    case when 'photos' = any (f) then private.hub_thumb_files(d->'thumbs') end)
    when 'hub-documents' then jsonb_build_object('id', p_id, 'title', coalesce(d->>'title', ''), 'type', d->>'type',
      'date',       case when 'date' = any (f) then d->>'date' end,
      'discipline', case when 'discipline' = any (f) then d->>'discipline' end,
      'rev',        case when 'rev' = any (f) then d->>'rev' end,
      'status',     case when 'status' = any (f) then d->>'status' end,
      'from',       case when 'from' = any (f) then d->>'from' end,
      'notes',      case when 'notes' = any (f) then d->>'notes' end,
      'files',      case when 'files' = any (f) then private.hub_att_files(d->'attachments') end)
    end)
$$;

-- May this guest add a photo here? p_page hub-punch / hub-rfis need an item the guest is shown right now through a
-- published share (their own RFI questions included); hub-photos (the project's site photos) needs a published
-- Site Photos share and no item.
create or replace function private.guest_target_ok(p_project uuid, p_page text, p_item text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.projects p where p.id = p_project and p.hub_ref is not null)
     and (
       -- "Send files to the office" (owner decision 2026-12-07): any client/sub of the project, no item
       (p_page = 'office' and p_item is null
        and exists (select 1 from public.project_guests g where g.project_id = p_project and g.user_id = (select auth.uid())))
       or (p_page in ('hub-punch', 'hub-rfis', 'hub-photos')
     and exists (select 1 from public.view_shares s
                  where s.project_id = p_project and s.page = p_page and private.share_is_mine(s)
                    and case when p_page = 'hub-photos' then p_item is null
                             else p_item is not null and exists (
                               select 1 from jsonb_array_elements(private.hub_share_rows(s, (select auth.uid()))) r where r->>'id' = p_item) end)))
$$;

-- My own uploads in one section of a project: [{item, file:{id,name,type}, note, at}].
create or replace function private.guest_my_uploads(p_project uuid, p_page text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('item', d.data->>'item', 'note', d.data->>'note', 'at', d.data->>'at',
           'file', jsonb_build_object('id', d.data->'file'->>'id', 'name', d.data->'file'->>'name', 'type', d.data->'file'->>'contentType'))
           order by d.data->>'at'), '[]'::jsonb)
  from public.projects p
  join public.hub_docs d on d.company_id = p.company_id and d.parent = 'projects/' || p.hub_ref || '/guestphotos'
  where p.id = p_project and p.hub_ref is not null
    and d.data->>'by' = (select auth.uid())::text and d.data->>'section' = p_page
$$;

create or replace function private.hub_guest_file_ok(p_company uuid, p_file text)
returns boolean language sql stable security definer set search_path = '' as $$
  select p_file ~ '^[0-9a-f]{32}$'
     and exists (select 1 from public.hub_files hf where hf.company_id = p_company and hf.id = p_file and hf.stored and not hf.money)
     and (
       -- a file this guest uploaded themselves (0020)
       exists (select 1 from public.hub_files mf join public.project_guests g on g.company_id = mf.company_id and g.user_id = mf.created_by
                where mf.company_id = p_company and mf.id = p_file and mf.created_by = (select auth.uid()))
       or exists (select 1 from public.view_shares s
                  where s.company_id = p_company and s.page in ('hub-punch', 'hub-photos', 'hub-documents', 'hub-rfis')
                    and ('photos' = any (s.fields) or 'files' = any (s.fields))
                    and private.share_is_mine(s)
                    and exists (select 1 from jsonb_array_elements(private.hub_share_rows(s, (select auth.uid()))) r,
                                              jsonb_array_elements(coalesce(r->'files', '[]'::jsonb)) x
                                 where x->>'id' = p_file)))
$$;

-- The storage rule's check for a guest's own upload: the file was registered by them, is not stored yet, and they
-- are a client/sub of that company.
create or replace function private.hub_guest_upload_ok(p_name text)
returns boolean language sql stable security definer set search_path = '' as $$
  select p_name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{32}$'
     and exists (select 1 from public.hub_files f
                  join public.project_guests g on g.company_id = f.company_id and g.user_id = f.created_by
                  where f.company_id::text = split_part(p_name, '/', 1) and f.id = split_part(p_name, '/', 2)
                    and f.created_by = (select auth.uid()) and not f.stored)
$$;

revoke all on function private.guest_target_ok(uuid, text, text), private.guest_my_uploads(uuid, text) from public, anon, authenticated;
revoke all on function private.hub_guest_upload_ok(text) from public, anon;
grant execute on function private.hub_guest_upload_ok(text), private.hub_guest_file_ok(uuid, text) to authenticated;

create or replace function public.guest_hub(p_project uuid, p_page text, p_share uuid default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare s public.view_shares;
begin
  if private.hub_section_coll(p_page) is null then raise exception 'Unknown section' using errcode = '22023'; end if;
  select * into s from public.view_shares v
   where v.project_id = p_project and v.page = p_page and (p_share is null or v.id = p_share) and private.share_is_mine(v)
   order by v.created_at limit 1;
  if s.id is null then raise exception 'Not allowed' using errcode = '42501'; end if;
  return jsonb_build_object('share', s.id, 'name', s.name, 'fields', to_jsonb(s.fields),
    'rows', private.hub_share_rows(s, (select auth.uid())), 'canSubmit', p_page = 'hub-rfis',
    'canUpload', p_page in ('hub-punch', 'hub-rfis', 'hub-photos'),
    'mine', private.guest_my_uploads(p_project, p_page));
end $$;

-- A guest registers one upload: returns {company, id}; the website then gets a one-time upload link for
-- "<company>/<id>" (the storage rule below allows exactly that file, once).
create or replace function public.guest_new_file(p_project uuid, p_page text, p_item text, p_name text, p_type text, p_size bigint)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare v_company uuid; v_id text := encode(extensions.gen_random_bytes(16), 'hex');
begin
  select company_id into v_company from public.projects where id = p_project;
  if v_company is null or not exists (select 1 from public.project_guests where project_id = p_project and user_id = (select auth.uid()))
     or not private.hub_is_live(v_company) or not private.guest_target_ok(p_project, p_page, p_item) then
    raise exception 'You can''t add photos here.' using errcode = '42501';
  end if;
  if not private.hub_type_ok(p_type) then
    raise exception 'That kind of file can''t be added. Use photos, PDFs, videos, Office or CAD files.' using errcode = '22023';
  end if;
  if p_size is null or p_size <= 0 or p_size > 524288000 then raise exception 'That file is larger than 500 MB.' using errcode = '22023'; end if;
  if (select count(*) from public.hub_files where company_id = v_company and created_by = (select auth.uid()) and synced_at > now() - interval '1 day') >= 60 then
    raise exception 'That''s a lot of photos for one day. Please send the rest tomorrow or call the office.' using errcode = '54000';
  end if;
  if (select count(*) from public.hub_files where company_id = v_company and created_by = (select auth.uid()) and not stored) >= 20 then
    raise exception 'Some of your earlier uploads didn''t finish. Wait a minute and try again.' using errcode = '54000';
  end if;
  insert into public.hub_files (company_id, id, name, content_type, size_bytes, money, stored, created_by)
  values (v_company, v_id, left(coalesce(nullif(btrim(p_name), ''), 'photo'), 255), p_type, p_size, false, false, (select auth.uid()));
  return jsonb_build_object('company', v_company, 'id', v_id);
end $$;

-- After the browser stored the file: record it for the office ("From clients & subs").
create or replace function public.guest_file_done(p_project uuid, p_page text, p_item text, p_id text, p_note text default null)
returns text language plpgsql volatile security definer set search_path = '' as $$
declare
  g public.project_guests; p public.projects; f public.hub_files; who text; title text;
  now_ text := to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
begin
  select * into g from public.project_guests where project_id = p_project and user_id = (select auth.uid());
  select * into p from public.projects where id = p_project;
  if g.user_id is null or p.hub_ref is null or p_id is null or p_id !~ '^[0-9a-f]{32}$' then raise exception 'Not allowed' using errcode = '42501'; end if;
  select * into f from public.hub_files where company_id = p.company_id and id = p_id and created_by = g.user_id and not stored;
  if f.id is null or not exists (select 1 from storage.objects o where o.bucket_id = 'hub-files' and o.name = p.company_id::text || '/' || p_id) then
    raise exception 'The upload didn''t arrive. Please try again.' using errcode = '22023';
  end if;
  if not private.guest_target_ok(p_project, p_page, p_item) then raise exception 'You can''t add photos here.' using errcode = '42501'; end if;
  p_note := btrim(coalesce(p_note, ''));
  if char_length(p_note) > 500 then raise exception 'Keep the note under 500 characters.' using errcode = '22023'; end if;
  update public.hub_files set stored = true where company_id = p.company_id and id = p_id;
  select coalesce(nullif(btrim(full_name), ''), split_part(email, '@', 1), 'Guest') into who from public.profiles where id = g.user_id;
  who := coalesce(who, 'Guest') || ' (' || coalesce(nullif(btrim(g.org_name), ''), initcap(g.role::text)) || ')';
  if p_item is not null then
    select coalesce(d.data->>'title', d.data->>'subject', '') into title from public.hub_docs d
     where d.company_id = p.company_id and d.path = 'projects/' || p.hub_ref || '/' || private.hub_section_coll(p_page) || '/' || p_item;
  end if;
  perform private.hub_apply(p.company_id, 'projects/' || p.hub_ref || '/guestphotos/g_' || p_id, 'set',
    jsonb_build_object('section', p_page, 'item', p_item, 'itemTitle', left(coalesce(title, ''), 200),
      'file', jsonb_build_object('id', p_id, 'name', f.name, 'contentType', f.content_type, 'size', f.size_bytes),
      'by', g.user_id::text, 'byName', who, 'role', g.role::text, 'note', p_note, 'at', now_, 'status', 'new'),
    null, g.user_id, who, 'web');
  return 'g_' || p_id;
end $$;

revoke all on function public.guest_new_file(uuid, text, text, text, text, bigint), public.guest_file_done(uuid, text, text, text, text) from public, anon;
grant execute on function public.guest_new_file(uuid, text, text, text, text, bigint), public.guest_file_done(uuid, text, text, text, text) to authenticated;

-- storage: a guest stores exactly the file they registered (once; files can't be overwritten)
do $$
begin
  if exists (select 1 from information_schema.tables where table_schema = 'storage' and table_name = 'buckets') then
    execute 'drop policy if exists "hub guest upload" on storage.objects';
    execute $p$create policy "hub guest upload" on storage.objects for insert to authenticated
      with check (storage.objects.bucket_id = 'hub-files' and private.hub_guest_upload_ok(storage.objects.name))$p$;
  end if;
end $$;

-- What I've sent to the office on this project (the guest's own list on the "Send files to the office" page).
create or replace function public.guest_office_uploads(p_project uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select case when exists (select 1 from public.project_guests g where g.project_id = p_project and g.user_id = (select auth.uid()))
              then private.guest_my_uploads(p_project, 'office') else '[]'::jsonb end
$$;
revoke all on function public.guest_office_uploads(uuid) from public, anon;
grant execute on function public.guest_office_uploads(uuid) to authenticated;

-- One-time fix for files already uploaded: a file the owner or office put on a punch item, RFI, schedule phase,
-- calendar event, closeout item or document (plans, permits, specs… not change orders or contracts) was marked as a money file, so field staff couldn't open it. Such files become
-- ordinary files, unless the same file is also on a money record (invoice, estimate, change order, draw…), where it
-- stays office-only.
update public.hub_files f set money = false
 where f.money
   and exists (select 1 from public.hub_docs d
                where d.company_id = f.company_id and not d.money
                  and (d.path ~ '^projects/[^/]+/(punch|rfis|phases|events|closeout)/'
                       or (d.path ~ '^projects/[^/]+/documents/' and coalesce(d.data->>'type', '') not in ('co', 'contract')
                           and coalesce(d.data->>'discipline', '') <> 'Loan / Legal'))
                  and private.hub_att_files(d.data->'attachments') @> jsonb_build_array(jsonb_build_object('id', f.id)))
   and not exists (select 1 from public.hub_docs m
                    where m.company_id = f.company_id and m.money and strpos(m.data::text, f.id) > 0);
