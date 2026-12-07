-- 0019: Share builder part 2: Site Photos and Plans & Documents (owner OK 2026-12-07; plan docs/adr/plan-hub-main.md §2b;
-- DATA-MAP §8n "Share builder part 2").
-- - Two more sections: hub-photos (site visit days: date, building, the thumbnails stored on our site; never the
--   Dropbox links) and hub-documents (chosen details and files; change orders never; contracts and Loan / Legal
--   documents only when hand-picked).
-- - Punch list shares get a "photos" detail (the item's photos and files).
-- - Files: a guest may open a Hub file only while it is attached to a record a published share gives them, and only
--   if it is not a money file. private.hub_guest_file_ok is the one check; the hub-files storage read rule and
--   public.guest_hub_file (used by /_blob) both call it. Guests still can't read hub_files or list the bucket.

alter table public.view_shares drop constraint if exists view_shares_page_check;
alter table public.view_shares add constraint view_shares_page_check
  check (page in ('items', 'change-orders', 'hub-punch', 'hub-phases', 'hub-rfis', 'hub-photos', 'hub-documents'));

create or replace function private.hub_section_coll(p_page text)
returns text language sql immutable set search_path = '' as $$
  select case p_page when 'hub-punch' then 'punch' when 'hub-phases' then 'phases' when 'hub-rfis' then 'rfis'
                     when 'hub-photos' then 'photos' when 'hub-documents' then 'documents' end
$$;

create or replace function private.hub_guest_field_ok(p_page text, k text)
returns boolean language sql immutable set search_path = '' as $$
  select case p_page
    when 'hub-punch'     then k in ('status', 'location', 'priority', 'due', 'description', 'checklist', 'photos')
    when 'hub-phases'    then k in ('status', 'dates', 'progress', 'notes')
    when 'hub-rfis'      then k in ('status', 'question', 'reference', 'dates', 'answer', 'impact')
    when 'hub-photos'    then k in ('building', 'photos')
    when 'hub-documents' then k in ('date', 'discipline', 'rev', 'status', 'from', 'notes', 'files')
    else false end
$$;

create or replace function private.hub_filter_key_ok(p_page text, k text)
returns boolean language sql immutable set search_path = '' as $$
  select case p_page
    when 'hub-punch'     then k in ('status', 'location', 'priority', 'due')
    when 'hub-phases'    then k in ('status', 'start', 'finish')
    when 'hub-rfis'      then k in ('status')
    when 'hub-photos'    then k in ('date', 'building')
    when 'hub-documents' then k in ('type', 'discipline', 'status', 'date')
    else false end
$$;

-- Hub files attached to a record, as [{id, name, type}]: only files stored on our site (/_blob/<id>), never outside links.
create or replace function private.hub_att_files(a jsonb)
returns jsonb language sql immutable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', x.fid, 'name', left(coalesce(x.e->>'name', ''), 255),
                                               'type', left(coalesce(x.e->>'contentType', ''), 100)) order by x.n), '[]'::jsonb)
  from (select e, n, coalesce(substring(e->>'url' from '^/_blob/([0-9a-f]{32})$'),
                              case when e->>'id' ~ '^[0-9a-f]{32}$' then e->>'id' end) fid
          from jsonb_array_elements(case when jsonb_typeof(a) = 'array' then a else '[]'::jsonb end) with ordinality t(e, n)
         where jsonb_typeof(e) = 'object') x
  where x.fid is not null
$$;

-- Site photo thumbnails stored on our site, as [{id, name}] (the Dropbox links in the record are left out).
create or replace function private.hub_thumb_files(a jsonb)
returns jsonb language sql immutable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', substring(e->>'f' from 8), 'name', left(coalesce(e->>'name', ''), 255), 'type', 'image/jpeg') order by n), '[]'::jsonb)
  from jsonb_array_elements(case when jsonb_typeof(a) = 'array' then a else '[]'::jsonb end) with ordinality t(e, n)
  where jsonb_typeof(e) = 'object' and e->>'f' ~ '^/_blob/[0-9a-f]{32}$'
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
      'timeImpact', case when 'impact' = any (f) then d->>'timeImpact' end)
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

-- The rows one share gives (plus, for RFIs, the guest's own submissions).
create or replace function private.hub_share_rows(s public.view_shares, p_me uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(private.hub_guest_record(s.page, d.doc_id, d.data, s.fields)
                            order by case when s.page = 'hub-photos' then '' else coalesce(d.data->>'order', d.data->>'start', d.data->>'number', '') end,
                                     case when s.page = 'hub-photos' then coalesce(d.data->>'date', '') end desc, d.doc_id), '[]'::jsonb)
  from public.projects p
  join public.hub_docs d on d.company_id = p.company_id
                        and d.parent = 'projects/' || p.hub_ref || '/' || private.hub_section_coll(s.page)
  where p.id = s.project_id and p.hub_ref is not null and not d.money
    -- change orders never go out; contracts and Loan / Legal documents only when hand-picked
    and (s.page <> 'hub-documents' or (coalesce(d.data->>'type', '') <> 'co'
         and (cardinality(s.pick) > 0 or (coalesce(d.data->>'type', '') <> 'contract' and coalesce(d.data->>'discipline', '') <> 'Loan / Legal'))))
    and (
      (case when cardinality(s.pick) > 0 then d.doc_id = any (s.pick)
            else not exists (select 1 from jsonb_array_elements(s.filters) f where not private.hub_filter_match(d.data, f)) end
       and (s.page <> 'hub-rfis' or coalesce(d.data->>'status', '') in ('sent', 'answered', 'closed')))
      or (s.page = 'hub-rfis' and p_me is not null and d.data->>'submittedBy' = p_me::text)
    )
$$;

-- May the signed-in guest open this Hub file? Only while a published share gives them a record it is attached to,
-- and only if it is stored and not a money file.
create or replace function private.hub_guest_file_ok(p_company uuid, p_file text)
returns boolean language sql stable security definer set search_path = '' as $$
  select p_file ~ '^[0-9a-f]{32}$'
     and exists (select 1 from public.hub_files hf where hf.company_id = p_company and hf.id = p_file and hf.stored and not hf.money)
     and exists (select 1 from public.view_shares s
                  where s.company_id = p_company and s.page in ('hub-punch', 'hub-photos', 'hub-documents')
                    and ('photos' = any (s.fields) or 'files' = any (s.fields))
                    and private.share_is_mine(s)
                    and exists (select 1 from jsonb_array_elements(private.hub_share_rows(s, (select auth.uid()))) r,
                                              jsonb_array_elements(coalesce(r->'files', '[]'::jsonb)) x
                                 where x->>'id' = p_file))
$$;

revoke all on function private.hub_att_files(jsonb), private.hub_thumb_files(jsonb), private.hub_guest_file_ok(uuid, text)
  from public, anon, authenticated;
-- the storage read rule runs as the signed-in user; the check only answers yes/no for that user's own access
grant execute on function private.hub_guest_file_ok(uuid, text) to authenticated;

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
    'rows', private.hub_share_rows(s, (select auth.uid())), 'canSubmit', p_page = 'hub-rfis');
end $$;

create or replace function public.hub_share_save(p_project uuid, p_page text, p_id uuid, p_name text, p_audience text,
                                                 p_people uuid[], p_fields text[], p_filters jsonb, p_pick text[])
returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare
  v_company uuid; v_ref text; v_id uuid; v_fields text[];
  v_people uuid[] := coalesce(p_people, '{}');
  v_pick text[];
begin
  select company_id, hub_ref into v_company, v_ref from public.projects where id = p_project;
  if v_company is null or not private.is_manager(v_company) then raise exception 'Not allowed' using errcode = '42501'; end if;
  if v_ref is null then raise exception 'Open this project from the Project Hub first' using errcode = '22023'; end if;
  if private.hub_section_coll(p_page) is null then raise exception 'Choose what to share' using errcode = '22023'; end if;
  if p_audience not in ('clients', 'subs', 'people') then raise exception 'Choose who sees it' using errcode = '22023'; end if;
  if p_audience <> 'people' then v_people := '{}'; end if;
  if p_audience = 'people' and (cardinality(v_people) = 0 or exists (
       select 1 from unnest(v_people) u where not exists (
         select 1 from public.project_guests g where g.project_id = p_project and g.user_id = u))) then
    raise exception 'Choose people who are on this project' using errcode = '22023';
  end if;
  select coalesce(array_agg(distinct k), '{}') into v_fields from unnest(coalesce(p_fields, '{}')) k;
  if exists (select 1 from unnest(v_fields) k where not private.hub_guest_field_ok(p_page, k)) then
    raise exception 'That detail can''t be shared' using errcode = '22023';
  end if;
  if p_filters is null or jsonb_typeof(p_filters) <> 'array' or jsonb_array_length(p_filters) > 10 or exists (
       select 1 from jsonb_array_elements(p_filters) f
       where jsonb_typeof(f) <> 'object' or not private.hub_filter_key_ok(p_page, f->>'key')
          or coalesce(f->>'op', '') not in ('is', 'is_not', 'contains', 'empty', 'not_empty', 'before', 'after')
          or char_length(coalesce(f->>'value', '')) > 200) then
    raise exception 'That condition can''t be shared' using errcode = '22023';
  end if;
  select coalesce(array_agg(distinct x), '{}') into v_pick from unnest(coalesce(p_pick, '{}')) x;
  if cardinality(v_pick) > 500 or exists (select 1 from unnest(v_pick) x where x !~ '^[A-Za-z0-9_.~:@+-]{1,200}$') then
    raise exception 'Those items can''t be shared' using errcode = '22023';
  end if;
  if cardinality(v_pick) > 0 and jsonb_array_length(p_filters) > 0 then
    raise exception 'Pick items or set a condition, not both' using errcode = '22023';
  end if;
  if p_id is null then
    if (select count(*) from public.view_shares where project_id = p_project and page like 'hub-%') >= 30 then
      raise exception 'Too many shares on this project (30 max)' using errcode = '54000';
    end if;
    insert into public.view_shares (company_id, project_id, page, name, audience, people, fields, filters, pick, created_by, updated_by)
    values (v_company, p_project, p_page, btrim(p_name), p_audience, v_people, v_fields, p_filters, v_pick, (select auth.uid()), (select auth.uid()))
    returning id into v_id;
  else
    update public.view_shares set page = p_page, name = btrim(p_name), audience = p_audience, people = v_people, fields = v_fields,
      filters = p_filters, pick = v_pick, updated_by = (select auth.uid()), updated_at = now()
    where id = p_id and project_id = p_project and page like 'hub-%'
    returning id into v_id;
    if v_id is null then raise exception 'Share not found' using errcode = 'P0002'; end if;
  end if;
  return v_id;
end $$;

create or replace function public.hub_share_preview(p_project uuid, p_page text, p_fields text[], p_filters jsonb, p_pick text[])
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_company uuid; s public.view_shares;
begin
  select company_id into v_company from public.projects where id = p_project;
  if v_company is null or not private.is_manager(v_company) then raise exception 'Not allowed' using errcode = '42501'; end if;
  if private.hub_section_coll(p_page) is null then raise exception 'Choose what to share' using errcode = '22023'; end if;
  if exists (select 1 from unnest(coalesce(p_fields, '{}')) k where not private.hub_guest_field_ok(p_page, k))
     or p_filters is null or jsonb_typeof(p_filters) <> 'array' or jsonb_array_length(p_filters) > 10
     or exists (select 1 from jsonb_array_elements(p_filters) f where jsonb_typeof(f) <> 'object' or not private.hub_filter_key_ok(p_page, f->>'key')) then
    raise exception 'That can''t be shared' using errcode = '22023';
  end if;
  s.project_id := p_project; s.page := p_page; s.fields := coalesce(p_fields, '{}'); s.filters := p_filters; s.pick := coalesce(p_pick, '{}');
  return jsonb_build_object('fields', to_jsonb(s.fields), 'rows', private.hub_share_rows(s, null));
end $$;

-- The storage rule's form of the check: object names are "<company id>/<file id>" (guests can't read hub_files,
-- so the lookup happens in here).
create or replace function private.hub_guest_object_ok(p_name text)
returns boolean language sql stable security definer set search_path = '' as $$
  select case when p_name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{32}$'
              then private.hub_guest_file_ok(split_part(p_name, '/', 1)::uuid, split_part(p_name, '/', 2)) else false end
$$;
revoke all on function private.hub_guest_object_ok(text) from public, anon;
grant execute on function private.hub_guest_object_ok(text) to authenticated;

-- /_blob for guests: the company whose file this is, if the guest may open it (else nothing).
create or replace function public.guest_hub_file(p_project uuid, p_file text)
returns uuid language sql stable security definer set search_path = '' as $$
  select p.company_id from public.projects p
  where p.id = p_project and exists (select 1 from public.project_guests g where g.project_id = p.id and g.user_id = (select auth.uid()))
    and private.hub_guest_file_ok(p.company_id, p_file)
$$;
revoke all on function public.guest_hub_file(uuid, text) from public, anon;
grant execute on function public.guest_hub_file(uuid, text) to authenticated;

-- The hub-files storage read rule, for guests: the same check (staff keep their own rule from 0009).
do $$
begin
  if exists (select 1 from information_schema.tables where table_schema = 'storage' and table_name = 'buckets') then
    execute 'drop policy if exists "hub guest read" on storage.objects';
    execute $p$create policy "hub guest read" on storage.objects for select to authenticated
      using (storage.objects.bucket_id = 'hub-files' and private.hub_guest_object_ok(storage.objects.name))$p$;
  end if;
end $$;
