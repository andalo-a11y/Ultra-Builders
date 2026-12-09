-- 0041: Change orders for the field crew and subs, without prices (owner request 2026-12-08; plan and the owner's
-- answers approved 2026-12-09: docs/plans/change-orders-field.md; DATA-MAP §8af, owner OK 2026-12-09).
--
-- What it adds (no new table, no new personal data):
--   * "affects" on a change order record (projects/<id>/changeOrders/<id>): the ids of the sub portals (0024) the
--     change order affects. Only owner / admin / office may change it (answer 2), checked by a trigger on hub_docs so it
--     holds on every write path (website saves, assistant approvals, the two-way sync). A save that leaves the field out
--     keeps the stored list (the Hub's own form rebuilds the whole record on every save).
--   * A no-price view of APPROVED change orders only (answer 1), built here from a whitelist: number, what changed,
--     status, date approved (signed), date identified, "work started", and the Plans & Documents records of type
--     "Change Orders" with the same number. Never the amount, notes, markup, budget line, attachments of the change
--     order itself (money files: often the priced copy) or anything else in the record.
--       - public.co_field_list(company, project ref): every staff member of the company (as the Hub's Punch List).
--       - public.co_portal_list(company, project ref): a sub's own portal, only change orders whose "affects" lists
--         that portal, and only linked documents the portal already shares with them (so their files open).
--       - public.co_portal_list_as(portal, project ref): "Open as them" for owner / admin / office.
--       - public.co_affects_options(company, project ref): the subs on that project's portals, for the "Affects:"
--         picker (owner / admin / office).
--   * Sub portals get a "Changes" screen in their menu (private.portal_menu re-created: same rows as 0024, plus
--     {screen: "cofield"} after Punch List for a sub's projects). Before this migration the website shows nothing new.
--   * Subs never get a change order amount any more (plan: "a sub never sees ... any amount"): private.hub_role_field_ok
--     (0022) re-created with one more rule; the older "Change Orders" portal screen (0024) still shows a sub its own
--     tagged change orders, without the amount.
-- Unchanged: clients (answer: "Clients: no change"), the Hub's change-order tab and money rules (0009/0023/0034), the
-- live feed and the assistant (change orders stay money records there).
-- The "new" number on the menu entry is kept on the person's device only (answer 3; no phone notification).

-- ---------- helpers ----------
create or replace function private.co_date(v text)
returns text language sql immutable set search_path = '' as $$
  select case when v ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}' then left(v, 10) end
$$;

-- "CO-03", "co 3", "#3" and "3" are the same change order number
create or replace function private.co_num_key(v text)
returns text language sql immutable set search_path = '' as $$
  select nullif(ltrim(regexp_replace(lower(btrim(coalesce(v, ''))), '^(change\s*order|co)?[\s#:.-]*', ''), '0'), '')
$$;

create or replace function private.co_affects_empty(v jsonb)
returns boolean language sql immutable set search_path = '' as $$
  select v is null or jsonb_typeof(v) = 'null' or (jsonb_typeof(v) = 'array' and jsonb_array_length(v) = 0)
$$;

-- A list of up to 50 different portal ids of this company's subs (blank or [] clears it).
create or replace function private.co_affects_ok(cid uuid, v jsonb)
returns boolean language plpgsql stable security definer set search_path = '' as $$
declare x jsonb;
begin
  if private.co_affects_empty(v) then return true; end if;
  if jsonb_typeof(v) <> 'array' or jsonb_array_length(v) > 50 then return false; end if;
  if (select count(distinct e) from jsonb_array_elements(v) e) <> jsonb_array_length(v) then return false; end if;
  for x in select e from jsonb_array_elements(v) e loop
    if jsonb_typeof(x) <> 'string' or (x #>> '{}') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then return false; end if;
    if not exists (select 1 from public.portals po join public.contacts c on c.id = po.contact_id
                    where po.id = (x #>> '{}')::uuid and po.company_id = cid and c.kind = 'sub') then
      return false;
    end if;
  end loop;
  return true;
end $$;

-- ---------- "affects": only owner / admin / office change it, on every write path ----------
create or replace function private.co_affects_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
declare cur jsonb;
begin
  if new.parent is null or new.parent !~ '^projects/[^/]+/changeOrders$' or new.data is null or jsonb_typeof(new.data) <> 'object' then
    return new;
  end if;
  select d.data -> 'affects' into cur from public.hub_docs d where d.company_id = new.company_id and d.path = new.path;
  -- a save without the field keeps the stored list
  if not (new.data ? 'affects') then
    if cur is not null then new.data := new.data || jsonb_build_object('affects', cur); end if;
    return new;
  end if;
  if (new.data -> 'affects') is not distinct from cur
     or (private.co_affects_empty(new.data -> 'affects') and private.co_affects_empty(cur)) then
    return new;
  end if;
  -- signed-in people: owner / admin / office only (the Projects-app sync signs in with its own key, no person)
  if (select auth.uid()) is not null and not private.is_manager(new.company_id) then
    raise exception 'Only the owner, an admin or the office can choose which subs a change order affects.' using errcode = '42501';
  end if;
  if not private.co_affects_ok(new.company_id, new.data -> 'affects') then
    raise exception 'Choose the subs from this project''s portals (up to 50).' using errcode = '22023';
  end if;
  return new;
end $$;
drop trigger if exists hub_docs_co_affects on public.hub_docs;
create trigger hub_docs_co_affects before insert or update on public.hub_docs
  for each row execute function private.co_affects_guard();

-- ---------- the no-price view ----------
-- One change order without any money: an explicit whitelist (never amount, notes, markup, category, attachments).
create or replace function private.co_field_row(d public.hub_docs, docs jsonb)
returns jsonb language sql immutable set search_path = '' as $$
  select jsonb_build_object('id', d.doc_id) || jsonb_strip_nulls(jsonb_build_object(
    'number',      case when coalesce(d.data->>'number', '') ~ '^[A-Za-z0-9.-]{1,12}$' then d.data->>'number' end,
    'description', left(nullif(btrim(coalesce(d.data->>'description', '')), ''), 500),
    'status',      'approved',
    'approvedOn',  private.co_date(coalesce(d.data->>'signedOn', d.data->>'signedDate', d.data->>'approvedOn')),
    'identified',  private.co_date(d.data->>'identified'),
    'workDone',    case when jsonb_typeof(d.data->'workDone') = 'boolean' then d.data->'workDone' end,
    'docs',        coalesce(docs, '[]'::jsonb)))
$$;

create or replace function private.co_sort(v text)
returns numeric language sql immutable set search_path = '' as $$
  select case when v ~ '^[0-9]{1,9}(\.[0-9]{1,6})?$' then v::numeric end
$$;

-- Plans & Documents records of type "Change Orders" with this change order's number, as staff see them (documents are
-- not money; their cost is never part of this view). Files only when the person may open them.
create or replace function private.co_staff_docs(cid uuid, p_ref text, p_num text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
           'id', d.doc_id, 'title', left(coalesce(d.data->>'title', ''), 200), 'rev', left(d.data->>'rev', 20),
           'date', private.co_date(d.data->>'date'),
           'files', (select coalesce(jsonb_agg(jsonb_build_object('id', f->>'id', 'name', f->>'name', 'type', f->>'type')), '[]'::jsonb)
                       from jsonb_array_elements(private.hub_att_files(d.data->'attachments')) f
                      where exists (select 1 from public.hub_files hf where hf.company_id = cid and hf.id = f->>'id' and hf.stored
                                      and (not hf.money or private.can_money(cid))))))
           order by d.data->>'date', d.doc_id), '[]'::jsonb)
    from public.hub_docs d
   where d.company_id = cid and d.parent = 'projects/' || p_ref || '/documents' and not d.money
     and d.data->>'type' = 'co' and private.co_num_key(p_num) is not null
     and private.co_num_key(d.data->>'coNumber') = private.co_num_key(p_num)
$$;

-- Staff (field crew included): every approved change order of one project, no prices.
create or replace function public.co_field_list(p_company uuid, p_ref text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if p_company is null or not private.is_staff(p_company) then raise exception 'Not allowed' using errcode = '42501'; end if;
  if p_ref is null or p_ref !~ '^[A-Za-z0-9_.~:@+-]{1,200}$' then raise exception 'Choose a project' using errcode = '22023'; end if;
  return coalesce((
    select jsonb_agg(private.co_field_row(d, private.co_staff_docs(p_company, p_ref, d.data->>'number'))
                     order by private.co_sort(d.data->>'number') nulls last, d.data->>'number', d.doc_id)
      from public.hub_docs d
     where d.company_id = p_company and d.parent = 'projects/' || p_ref || '/changeOrders'
       and d.data->>'status' = 'approved'), '[]'::jsonb);
end $$;

-- A sub portal on one of its projects: approved change orders whose "affects" lists the portal; linked documents only
-- when the portal already shares them on its Documents screen (with the files that screen shows).
create or replace function private.co_portal_rows(p_portal uuid, p_project uuid, p_me uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_ref text; v_cid uuid; v_kind text; shared jsonb;
begin
  select p.hub_ref, p.company_id into v_ref, v_cid from public.projects p
    join public.portal_projects pp on pp.project_id = p.id and pp.portal_id = p_portal where p.id = p_project;
  if v_ref is null then return '[]'::jsonb; end if;
  select c.kind into v_kind from public.portals po join public.contacts c on c.id = po.contact_id
   where po.id = p_portal and po.company_id = v_cid;
  if v_kind is distinct from 'sub' then return '[]'::jsonb; end if;
  select coalesce(jsonb_object_agg(r.doc_id, r.data), '{}'::jsonb) into shared
    from private.portal_rows(p_portal, p_project, p_me, 'documents') r;
  return coalesce((
    select jsonb_agg(private.co_field_row(d, (
             select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
                      'id', x.doc_id, 'title', left(coalesce(shared->x.doc_id->>'title', ''), 200), 'rev', left(shared->x.doc_id->>'rev', 20),
                      'date', private.co_date(shared->x.doc_id->>'date'),
                      'files', (select coalesce(jsonb_agg(jsonb_build_object('id', a->>'id', 'name', a->>'name', 'type', a->>'contentType')), '[]'::jsonb)
                                  from jsonb_array_elements(case when jsonb_typeof(shared->x.doc_id->'attachments') = 'array'
                                                                 then shared->x.doc_id->'attachments' else '[]'::jsonb end) a)))
                      order by x.doc_id), '[]'::jsonb)
               from public.hub_docs x
              where x.company_id = v_cid and x.parent = 'projects/' || v_ref || '/documents' and shared ? x.doc_id
                and x.data->>'type' = 'co' and private.co_num_key(d.data->>'number') is not null
                and private.co_num_key(x.data->>'coNumber') = private.co_num_key(d.data->>'number')))
           order by private.co_sort(d.data->>'number') nulls last, d.data->>'number', d.doc_id)
      from public.hub_docs d
     where d.company_id = v_cid and d.parent = 'projects/' || v_ref || '/changeOrders'
       and d.data->>'status' = 'approved'
       and jsonb_typeof(d.data->'affects') = 'array' and d.data->'affects' ? p_portal::text), '[]'::jsonb);
end $$;

-- What a signed-in sub calls (their own portal with that company; the same project checks as portal_hub_read).
create or replace function public.co_portal_list(p_company uuid, p_ref text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v uuid := private.my_portal(p_company); v_project uuid;
begin
  if v is null or p_ref is null then return '[]'::jsonb; end if;
  select p.id into v_project from public.projects p
    join public.portal_projects pp on pp.project_id = p.id and pp.portal_id = v
    join public.project_guests g on g.project_id = p.id and g.user_id = (select auth.uid()) and g.portal_id = v
   where p.company_id = p_company and p.hub_ref = p_ref;
  if v_project is null then return '[]'::jsonb; end if;
  return private.co_portal_rows(v, v_project, (select auth.uid()));
end $$;

-- "Open as them" (owner / admin / office, read only): exactly what that sub gets.
create or replace function public.co_portal_list_as(p_portal uuid, p_ref text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_company uuid := private.portal_manage(p_portal); v_project uuid;
begin
  select p.id into v_project from public.projects p join public.portal_projects pp on pp.project_id = p.id and pp.portal_id = p_portal
   where p.company_id = v_company and p.hub_ref = p_ref;
  if v_project is null then return '[]'::jsonb; end if;
  return private.co_portal_rows(p_portal, v_project, null);
end $$;

-- The "Affects:" picker: the subs on this project's portals (owner / admin / office).
create or replace function public.co_affects_options(p_company uuid, p_ref text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if p_company is null or not private.is_manager(p_company) then raise exception 'Not allowed' using errcode = '42501'; end if;
  return coalesce((
    select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id', po.id, 'name', coalesce(nullif(btrim(coalesce(c.org, '')), ''), c.name),
                                                          'trade', c.trade, 'people', (select count(*) from public.portal_users u where u.portal_id = po.id)))
                     order by lower(coalesce(nullif(btrim(coalesce(c.org, '')), ''), c.name)), po.id)
      from public.portals po
      join public.contacts c on c.id = po.contact_id and c.kind = 'sub'
      join public.portal_projects pp on pp.portal_id = po.id
      join public.projects p on p.id = pp.project_id and p.company_id = p_company
     where po.company_id = p_company and p.hub_ref = p_ref), '[]'::jsonb);
end $$;

-- ---------- a sub's portal menu gets "Changes" (same rows as 0024 otherwise) ----------
create or replace function private.portal_menu(p_portal uuid, p_project uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(m.j order by m.k), '[]'::jsonb) from (
    select jsonb_build_object('screen', s.screen, 'mode', s.mode, 'fields', to_jsonb(s.fields)) j,
           array_position(private.portal_screen_list(), s.screen)::numeric k
      from public.portal_screens s join public.portals po on po.id = s.portal_id join public.contacts c on c.id = po.contact_id
      join public.projects p on p.id = p_project
     where s.portal_id = p_portal and private.portal_kind_ok(c.kind, s.screen)
       and (private.portal_page(s.screen) is null
            or private.hub_page_role_ok(private.portal_page(s.screen), private.portal_role(c.kind), 'people', coalesce(p.cost_plus, false)))
    union all
    -- right after Punch List (position 4 in portal_screen_list)
    select jsonb_build_object('screen', 'cofield', 'mode', 'all', 'fields', '[]'::jsonb), 4.5
      from public.portals po join public.contacts c on c.id = po.contact_id
     where po.id = p_portal and c.kind = 'sub'
       and exists (select 1 from public.portal_projects pp where pp.portal_id = p_portal and pp.project_id = p_project)
  ) m
$$;

-- ---------- subs never get a change order's amount (the 0024 "Change Orders" screen keeps the rest) ----------
create or replace function private.hub_role_field_ok(p_page text, p_role public.guest_role, k text)
returns boolean language sql immutable set search_path = '' as $$
  select case when p_page = 'hub-invoices' then case when p_role = 'sub' then k in ('amount', 'paid') else k in ('vendor', 'date', 'amount', 'file') end
              when p_page = 'hub-changeorders' then not (p_role = 'sub' and k = 'amount')
              else true end
$$;

-- ---------- grants ----------
revoke all on function private.co_date(text), private.co_num_key(text), private.co_affects_empty(jsonb), private.co_affects_ok(uuid, jsonb),
  private.co_affects_guard(), private.co_field_row(public.hub_docs, jsonb), private.co_sort(text), private.co_staff_docs(uuid, text, text),
  private.co_portal_rows(uuid, uuid, uuid), private.portal_menu(uuid, uuid), private.hub_role_field_ok(text, public.guest_role, text)
  from public, anon, authenticated;
revoke all on function public.co_field_list(uuid, text), public.co_portal_list(uuid, text), public.co_portal_list_as(uuid, text),
  public.co_affects_options(uuid, text) from public, anon;
grant execute on function public.co_field_list(uuid, text), public.co_portal_list(uuid, text), public.co_portal_list_as(uuid, text),
  public.co_affects_options(uuid, text) to authenticated;
