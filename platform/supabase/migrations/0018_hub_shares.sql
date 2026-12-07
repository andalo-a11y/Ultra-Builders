-- 0018: Share builder for Hub projects, part 1 (owner OK 2026-12-07; plan docs/adr/plan-hub-main.md §2, §3;
-- DATA-MAP §8n "Share builder settings" and "RFI records").
-- Owner, admin and office share chosen parts of a Hub project with its clients and subs:
--   who (clients & architect / all subs / chosen people) → section (Punch list, Schedule, RFIs) → which items
--   (all, matching a condition, or hand-picked) → which details → preview → publish. Unpublish removes it.
-- Part 1 covers Punch list, Schedule and RFIs; Photos and Documents (files) come next, with their own file rules.
-- Money sections are never on the list. Our crew's names never go out (punch "assignees", phase "who", RFI
-- "createdBy", history and comments are not shareable fields).
-- Guests still never read the Hub tables: they get rows only from guest_hub(), which returns exactly the published
-- items and fields. Clients and subs with RFIs shared can also submit an RFI (status "submitted"), which the office
-- reviews, numbers and sends on; they see their own submissions.
-- A Hub project's guests are the guests of its website side (projects.hub_ref, 0016).

-- ---------- settings: view_shares, extended ----------
alter table public.view_shares drop constraint if exists view_shares_page_check;
alter table public.view_shares add constraint view_shares_page_check
  check (page in ('items', 'change-orders', 'hub-punch', 'hub-phases', 'hub-rfis'));
-- hand-picked Hub records (ids); empty = all items, or those matching the filters
alter table public.view_shares add column if not exists pick text[] not null default '{}';
alter table public.view_shares drop constraint if exists view_shares_pick_check;
alter table public.view_shares add constraint view_shares_pick_check
  check (cardinality(pick) <= 500 and (page like 'hub-%' or cardinality(pick) = 0));

-- the old guest functions only ever deal with website items
create or replace function public.guest_views(p_project uuid)
returns table (id uuid, page text, name text, fields text[], filters jsonb, settings jsonb)
language sql stable security definer set search_path = '' as $$
  select s.id, s.page, s.name, s.fields, s.filters, s.settings
  from public.view_shares s
  where s.project_id = p_project and s.page in ('items', 'change-orders') and private.share_is_mine(s)
  order by s.page, s.created_at
$$;

-- ---------- what may go out, per section ----------
-- The Hub collection behind each shareable section.
create or replace function private.hub_section_coll(p_page text)
returns text language sql immutable set search_path = '' as $$
  select case p_page when 'hub-punch' then 'punch' when 'hub-phases' then 'phases' when 'hub-rfis' then 'rfis' end
$$;

-- Fields a guest may ever be given, per section (website field keys).
create or replace function private.hub_guest_field_ok(p_page text, k text)
returns boolean language sql immutable set search_path = '' as $$
  select case p_page
    when 'hub-punch'  then k in ('status', 'location', 'priority', 'due', 'description', 'checklist')
    when 'hub-phases' then k in ('status', 'dates', 'progress', 'notes')
    when 'hub-rfis'   then k in ('status', 'question', 'reference', 'dates', 'answer', 'impact')
    else false end
$$;

-- Fields a condition may test (plain text values only).
create or replace function private.hub_filter_key_ok(p_page text, k text)
returns boolean language sql immutable set search_path = '' as $$
  select case p_page
    when 'hub-punch'  then k in ('status', 'location', 'priority', 'due')
    when 'hub-phases' then k in ('status', 'start', 'finish')
    when 'hub-rfis'   then k in ('status')
    else false end
$$;

-- One condition against one Hub record (same operators as website views).
create or replace function private.hub_filter_match(d jsonb, f jsonb)
returns boolean language sql immutable set search_path = '' as $$
  select case f->>'op'
    when 'is' then lower(coalesce(d->>(f->>'key'), '')) = lower(coalesce(f->>'value', ''))
    when 'is_not' then lower(coalesce(d->>(f->>'key'), '')) <> lower(coalesce(f->>'value', ''))
    when 'contains' then position(lower(coalesce(f->>'value', '')) in lower(coalesce(d->>(f->>'key'), ''))) > 0
    when 'empty' then coalesce(d->>(f->>'key'), '') = ''
    when 'not_empty' then coalesce(d->>(f->>'key'), '') <> ''
    when 'before' then coalesce(d->>(f->>'key'), '') <> '' and d->>(f->>'key') < coalesce(f->>'value', '')
    when 'after' then coalesce(d->>(f->>'key'), '') <> '' and d->>(f->>'key') > coalesce(f->>'value', '')
    else false end
$$;

-- Only the chosen fields of one record, never anything else. Titles always come back.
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
                             from jsonb_array_elements(d->'checklist') c where jsonb_typeof(c) = 'object') end)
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
    end)
$$;

-- The rows one share gives (plus, for RFIs, the guest's own submissions). Called only from the functions below.
create or replace function private.hub_share_rows(s public.view_shares, p_me uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(private.hub_guest_record(s.page, d.doc_id, d.data, s.fields)
                            order by coalesce(d.data->>'order', d.data->>'start', d.data->>'number', ''), d.doc_id), '[]'::jsonb)
  from public.projects p
  join public.hub_docs d on d.company_id = p.company_id
                        and d.parent = 'projects/' || p.hub_ref || '/' || private.hub_section_coll(s.page)
  where p.id = s.project_id and p.hub_ref is not null and not d.money
    and (
      (case when cardinality(s.pick) > 0 then d.doc_id = any (s.pick)
            else not exists (select 1 from jsonb_array_elements(s.filters) f where not private.hub_filter_match(d.data, f)) end
       -- guests never see RFIs that are still our drafts or still waiting for the office
       and (s.page <> 'hub-rfis' or coalesce(d.data->>'status', '') in ('sent', 'answered', 'closed')))
      or (s.page = 'hub-rfis' and p_me is not null and d.data->>'submittedBy' = p_me::text)
    )
$$;

revoke all on function private.hub_section_coll(text), private.hub_guest_field_ok(text, text), private.hub_filter_key_ok(text, text),
  private.hub_filter_match(jsonb, jsonb), private.hub_guest_record(text, text, jsonb, text[]),
  private.hub_share_rows(public.view_shares, uuid) from public, anon, authenticated;

-- ---------- what guests call ----------
-- The Hub sections published to me on this project: [{page, shares: [{id, name}]}].
create or replace function public.guest_hub_sections(p_project uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('page', x.page, 'shares', x.shares) order by x.page), '[]'::jsonb)
  from (select s.page, jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name) order by s.created_at) shares
          from public.view_shares s
         where s.project_id = p_project and s.page like 'hub-%' and private.share_is_mine(s)
         group by s.page) x
$$;

-- One published Hub section: {share, name, fields, rows, canSubmit}. p_share null = the first one published to me.
create or replace function public.guest_hub(p_project uuid, p_page text, p_share uuid default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare s public.view_shares;
begin
  if p_page not in ('hub-punch', 'hub-phases', 'hub-rfis') then raise exception 'Unknown section' using errcode = '22023'; end if;
  select * into s from public.view_shares v
   where v.project_id = p_project and v.page = p_page and (p_share is null or v.id = p_share) and private.share_is_mine(v)
   order by v.created_at limit 1;
  if s.id is null then raise exception 'Not allowed' using errcode = '42501'; end if;
  return jsonb_build_object('share', s.id, 'name', s.name, 'fields', to_jsonb(s.fields),
    'rows', private.hub_share_rows(s, (select auth.uid())), 'canSubmit', p_page = 'hub-rfis');
end $$;

-- A client or sub with RFIs shared asks a question. It arrives in the Hub's RFIs tab as "Submitted" for the office.
create or replace function public.guest_rfi_submit(p_project uuid, p_subject text, p_question text, p_reference text default null)
returns text language plpgsql volatile security definer set search_path = '' as $$
declare
  g public.project_guests;
  p public.projects;
  who text;
  v_doc text := 'rfi_g' || replace(gen_random_uuid()::text, '-', '');
  now_ text := to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
begin
  select * into g from public.project_guests where project_id = p_project and user_id = (select auth.uid());
  select * into p from public.projects where id = p_project;
  if g.user_id is null or p.hub_ref is null or not exists (
       select 1 from public.view_shares v where v.project_id = p_project and v.page = 'hub-rfis' and private.share_is_mine(v)) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  p_subject := btrim(coalesce(p_subject, '')); p_question := btrim(coalesce(p_question, '')); p_reference := btrim(coalesce(p_reference, ''));
  if char_length(p_subject) not between 1 and 200 then raise exception 'Give your question a short subject (up to 200 characters)' using errcode = '22023'; end if;
  if char_length(p_question) not between 1 and 4000 then raise exception 'Write your question (up to 4,000 characters)' using errcode = '22023'; end if;
  if char_length(p_reference) > 200 then raise exception 'The drawing reference is too long' using errcode = '22023'; end if;
  if (select count(*) from public.hub_docs d
       where d.company_id = p.company_id and d.parent = 'projects/' || p.hub_ref || '/rfis'
         and d.data->>'submittedBy' = g.user_id::text and d.synced_at > now() - interval '1 day') >= 20 then
    raise exception 'That''s a lot of questions for one day. Please wait until tomorrow or call the office.' using errcode = '54000';
  end if;
  select coalesce(nullif(btrim(full_name), ''), split_part(email, '@', 1), 'Guest') into who from public.profiles where id = g.user_id;
  who := coalesce(who, 'Guest') || ' (' || coalesce(nullif(btrim(g.org_name), ''), initcap(g.role::text)) || ')';
  perform private.hub_apply(p.company_id, 'projects/' || p.hub_ref || '/rfis/' || v_doc, 'set',
    jsonb_build_object('number', 0, 'status', 'submitted', 'subject', p_subject, 'question', p_question, 'reference', p_reference,
      'costImpact', 'unknown', 'timeImpact', 'unknown', 'submittedBy', g.user_id::text, 'submittedByName', who,
      'createdAt', now_, 'createdBy', who, 'updatedAt', now_,
      'activity', jsonb_build_array(jsonb_build_object('at', now_, 'who', who, 'what', 'Submitted this question'))),
    null, g.user_id, who, 'web');   -- 'web': the two-way sync copies it to the Projects artifact like any website change
  return v_doc;
end $$;

-- ---------- what staff call ----------
-- Publish (p_id null) or change a Hub share. Owner/admin/office only.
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
  if p_page not in ('hub-punch', 'hub-phases', 'hub-rfis') then raise exception 'Choose what to share' using errcode = '22023'; end if;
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

-- Staff preview of exactly what a share gives, before or after publishing. Nothing is saved.
create or replace function public.hub_share_preview(p_project uuid, p_page text, p_fields text[], p_filters jsonb, p_pick text[])
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_company uuid; s public.view_shares;
begin
  select company_id into v_company from public.projects where id = p_project;
  if v_company is null or not private.is_manager(v_company) then raise exception 'Not allowed' using errcode = '42501'; end if;
  if p_page not in ('hub-punch', 'hub-phases', 'hub-rfis') then raise exception 'Choose what to share' using errcode = '22023'; end if;
  if exists (select 1 from unnest(coalesce(p_fields, '{}')) k where not private.hub_guest_field_ok(p_page, k))
     or p_filters is null or jsonb_typeof(p_filters) <> 'array' or jsonb_array_length(p_filters) > 10
     or exists (select 1 from jsonb_array_elements(p_filters) f where jsonb_typeof(f) <> 'object' or not private.hub_filter_key_ok(p_page, f->>'key')) then
    raise exception 'That can''t be shared' using errcode = '22023';
  end if;
  s.project_id := p_project; s.page := p_page; s.fields := coalesce(p_fields, '{}'); s.filters := p_filters; s.pick := coalesce(p_pick, '{}');
  return jsonb_build_object('fields', to_jsonb(s.fields), 'rows', private.hub_share_rows(s, null));
end $$;

revoke all on function public.guest_hub_sections(uuid), public.guest_hub(uuid, text, uuid), public.guest_rfi_submit(uuid, text, text, text),
  public.hub_share_save(uuid, text, uuid, text, text, uuid[], text[], jsonb, text[]), public.hub_share_preview(uuid, text, text[], jsonb, text[])
  from public, anon;
grant execute on function public.guest_hub_sections(uuid), public.guest_hub(uuid, text, uuid), public.guest_rfi_submit(uuid, text, text, text),
  public.hub_share_save(uuid, text, uuid, text, text, uuid[], text[], jsonb, text[]), public.hub_share_preview(uuid, text, text[], jsonb, text[])
  to authenticated;
-- Unpublishing uses view_share_delete (0014), which already allows only owner/admin/office.
