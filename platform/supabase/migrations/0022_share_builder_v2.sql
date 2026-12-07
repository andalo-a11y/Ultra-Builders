-- 0022: Share builder v2 (owner OK 2026-12-07, "yes to all"; plan docs/adr/plan-share-builder-v2.md;
-- DATA-MAP §8p "Share builder v2").
-- - One page per person or group ("portal"): each client, architect, each sub company, "everyone on the client side"
--   or "all subs". Each switched-on section is one view_shares row pointing at the portal (portal_id).
-- - Item choice is only all / open ("hide finished") / mine ("only items marked for them") / pick. Old saved
--   conditions (filters) keep working as "custom" so nothing breaks; the new screen no longer writes them.
-- - New sections: closeout, and money: change orders, draws, invoices, estimates, budget vs spent. Every section has its
--   own allow-list of details (private.hub_guest_field_ok); a CHECK on view_shares and the record builders refuse and
--   never return anything else. Locked forever: markup / fee, our costs on fixed-price jobs, crew names, internal
--   comments and history, loan numbers, bank / payment details and check numbers, payment-proof images, Dropbox links.
-- - Money for clients: change orders (not drafts), draws already sent (submitted / funded, never drafts), invoices only
--   with the project's "client reimburses costs (cost-plus)" switch on (vendor, date, amount, invoice PDF), estimates
--   (category subtotals + total) and budget vs spent (per category) also only with cost-plus on (on fixed-price jobs
--   they are our costs). Fee / markup categories never go out. Architects get money only on their own page.
-- - Subs: only their own company's records on company sections (punch, RFIs, closeout, change orders, bills), through
--   an explicit staff-set company link (hub_item_tags.sub_org). Never draws, estimates or budget.
-- - Per-item "Shared with" (hub_item_tags.shared_with) on punch, RFIs and closeout; everything that exists today starts
--   Internal. A missing tag also means Internal.
-- Guests still never read hub_docs, hub_item_tags, hub_portals or view_shares directly.

-- ---------- per-project cost-plus switch ----------
alter table public.projects add column if not exists cost_plus boolean not null default false;
-- no column grant: changed only through project_set_cost_plus (owner / admin)

create or replace function public.project_set_cost_plus(p_project uuid, p_on boolean)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare v_company uuid;
begin
  select company_id into v_company from public.projects where id = p_project;
  if v_company is null or not private.is_admin(v_company) then raise exception 'Only the owner or an admin can change this' using errcode = '42501'; end if;
  update public.projects set cost_plus = coalesce(p_on, false) where id = p_project;
end $$;
revoke all on function public.project_set_cost_plus(uuid, boolean) from public, anon;
grant execute on function public.project_set_cost_plus(uuid, boolean) to authenticated;

-- ---------- sections ----------
create or replace function private.hub_v2_pages()
returns text[] language sql immutable set search_path = '' as $$
  select array['hub-phases', 'hub-punch', 'hub-rfis', 'hub-photos', 'hub-documents', 'hub-closeout',
               'hub-changeorders', 'hub-draws', 'hub-invoices', 'hub-estimates', 'hub-budget']
$$;
create or replace function private.hub_money_page(p_page text)
returns boolean language sql immutable set search_path = '' as $$
  select p_page in ('hub-changeorders', 'hub-draws', 'hub-invoices', 'hub-estimates', 'hub-budget')
$$;
-- sections whose items belong to one sub company (and carry the per-item tag)
create or replace function private.hub_tag_page(p_page text)
returns boolean language sql immutable set search_path = '' as $$
  select p_page in ('hub-punch', 'hub-rfis', 'hub-closeout', 'hub-changeorders', 'hub-invoices')
$$;

create or replace function private.hub_section_coll(p_page text)
returns text language sql immutable set search_path = '' as $$
  select case p_page when 'hub-punch' then 'punch' when 'hub-phases' then 'phases' when 'hub-rfis' then 'rfis'
                     when 'hub-photos' then 'photos' when 'hub-documents' then 'documents' when 'hub-closeout' then 'closeout'
                     when 'hub-changeorders' then 'changeOrders' when 'hub-draws' then 'draws' when 'hub-invoices' then 'invoices'
                     when 'hub-estimates' then 'estimates' when 'hub-budget' then 'budget' end
$$;

-- Details a guest may ever be given, per section.
create or replace function private.hub_guest_field_ok(p_page text, k text)
returns boolean language sql immutable set search_path = '' as $$
  select coalesce(case p_page
    when 'hub-punch'        then k in ('status', 'location', 'priority', 'due', 'description', 'checklist', 'photos')
    when 'hub-phases'       then k in ('status', 'dates', 'progress', 'notes')
    when 'hub-rfis'         then k in ('status', 'question', 'reference', 'dates', 'answer', 'impact', 'photos')
    when 'hub-photos'       then k in ('building', 'photos')
    when 'hub-documents'    then k in ('date', 'discipline', 'rev', 'status', 'from', 'notes', 'files')
    when 'hub-closeout'     then k in ('type', 'status', 'due', 'notes', 'files')
    when 'hub-changeorders' then k in ('description', 'amount', 'status', 'signed')
    when 'hub-draws'        then k in ('amount', 'sent', 'paid', 'lines')
    when 'hub-invoices'     then k in ('vendor', 'date', 'amount', 'file', 'paid')
    when 'hub-estimates'    then k in ('total', 'sections')
    when 'hub-budget'       then k in ('budget', 'spent', 'left')
    else false end, false)
$$;

-- Locked forever, on every section (a second wall next to the allow-list; shown on the screen as locked rows).
create or replace function private.hub_locked_key(p_page text, k text)
returns boolean language sql immutable set search_path = '' as $$
  select k is null
      or lower(k) in ('markup', 'fee', 'feepct', 'margin', 'cost', 'ourcost', 'costs', 'assignees', 'who', 'createdby', 'crew',
                      'comments', 'activity', 'history', 'loannumber', 'lender', 'method', 'checkno', 'check', 'bank', 'bankaccount',
                      'routing', 'payment', 'paymentproof', 'proof', 'dropbox', 'link', 'paylink', 'photolinks', 'submittedby')
      or (private.hub_money_page(p_page) and lower(k) in ('reference', 'notes', 'paidamount', 'source'))
$$;

create or replace function private.hub_fields_ok(p_page text, f text[])
returns boolean language sql immutable set search_path = '' as $$
  select not exists (select 1 from unnest(coalesce(f, '{}')) k where not private.hub_guest_field_ok(p_page, k) or private.hub_locked_key(p_page, k))
$$;

-- What each kind of guest may get of a section's details (invoices: clients see vendor/date/amount/PDF, a sub sees
-- only amount and paid / unpaid of their own bills).
create or replace function private.hub_role_field_ok(p_page text, p_role public.guest_role, k text)
returns boolean language sql immutable set search_path = '' as $$
  select case when p_page = 'hub-invoices' then case when p_role = 'sub' then k in ('amount', 'paid') else k in ('vendor', 'date', 'amount', 'file') end
              else true end
$$;

-- May this kind of guest get this section at all? (money rules; cost-plus for our costs)
create or replace function private.hub_page_role_ok(p_page text, p_role public.guest_role, p_audience text, p_cost_plus boolean)
returns boolean language sql immutable set search_path = '' as $$
  select coalesce(case
    when p_page = 'hub-draws' then p_role = 'client' or (p_role = 'architect' and p_audience = 'people')
    when p_page in ('hub-estimates', 'hub-budget') then p_cost_plus and (p_role = 'client' or (p_role = 'architect' and p_audience = 'people'))
    when p_page = 'hub-invoices' then p_role = 'sub' or (p_cost_plus and (p_role = 'client' or (p_role = 'architect' and p_audience = 'people')))
    when p_page = 'hub-changeorders' then p_role in ('client', 'sub') or (p_role = 'architect' and p_audience = 'people')
    else true end, false)
$$;

-- ---------- settings: portals and view_shares ----------
create table if not exists public.hub_portals (
  id          uuid primary key default gen_random_uuid(),
  company_id  uuid not null references public.companies (id) on delete cascade,
  project_id  uuid not null references public.projects (id) on delete cascade,
  name        text not null check (char_length(btrim(name)) between 1 and 40),
  audience    text not null check (audience in ('clients', 'subs', 'org', 'people')),
  org         text check (org is null or char_length(btrim(org)) between 1 and 120),
  people      uuid[] not null default '{}' check (cardinality(people) <= 50),
  created_by  uuid references auth.users (id) on delete set null,
  updated_by  uuid references auth.users (id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  check ((audience = 'org') = (org is not null)),
  check (audience = 'people' or cardinality(people) = 0)
);
create index if not exists hub_portals_project on public.hub_portals (project_id);
drop trigger if exists t_company on public.hub_portals;
create trigger t_company before insert or update of project_id, company_id on public.hub_portals
  for each row execute function private.set_company_from_project();
alter table public.hub_portals enable row level security;
revoke all on public.hub_portals from public, anon, authenticated;
grant select on public.hub_portals to authenticated;
drop policy if exists hub_portals_read on public.hub_portals;
create policy hub_portals_read on public.hub_portals for select to authenticated
  using (private.is_project_staff(company_id, project_id));

alter table public.view_shares add column if not exists portal_id uuid references public.hub_portals (id) on delete cascade;
alter table public.view_shares add column if not exists item_mode text;
alter table public.view_shares add column if not exists org text;
alter table public.view_shares drop constraint if exists view_shares_item_mode_check;
alter table public.view_shares add constraint view_shares_item_mode_check
  check (item_mode is null or item_mode in ('all', 'open', 'mine', 'pick', 'custom'));
alter table public.view_shares drop constraint if exists view_shares_org_check;
alter table public.view_shares add constraint view_shares_org_check check (org is null or char_length(btrim(org)) between 1 and 120);
alter table public.view_shares drop constraint if exists view_shares_audience_check;
alter table public.view_shares add constraint view_shares_audience_check check (audience in ('clients', 'subs', 'org', 'people'));
alter table public.view_shares drop constraint if exists view_shares_audience_org;
alter table public.view_shares add constraint view_shares_audience_org check ((audience = 'org') = (org is not null));
alter table public.view_shares drop constraint if exists view_shares_page_check;
alter table public.view_shares add constraint view_shares_page_check
  check (page in ('items', 'change-orders', 'hub-punch', 'hub-phases', 'hub-rfis', 'hub-photos', 'hub-documents', 'hub-closeout',
                  'hub-changeorders', 'hub-draws', 'hub-invoices', 'hub-estimates', 'hub-budget'));
-- the database refuses any detail that isn't on the section's list, or is locked, even in a hand-made row
alter table public.view_shares drop constraint if exists view_shares_hub_fields_ok;
alter table public.view_shares add constraint view_shares_hub_fields_ok check (page not like 'hub-%' or private.hub_fields_ok(page, fields));
create unique index if not exists view_shares_portal_page on public.view_shares (portal_id, page) where portal_id is not null;

-- Is this share published to the signed-in guest (and may their kind of guest get this section)?
create or replace function private.share_is_mine(s public.view_shares)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.project_guests g
                 where g.project_id = s.project_id and g.company_id = s.company_id and g.user_id = (select auth.uid())
                   and case s.audience
                         when 'clients' then g.role in ('client', 'architect')
                         when 'subs' then g.role = 'sub'
                         when 'org' then g.role = 'sub' and lower(btrim(coalesce(g.org_name, ''))) = lower(btrim(coalesce(s.org, '-')))
                         else g.user_id = any (s.people) end
                   and private.hub_page_role_ok(s.page, g.role, s.audience,
                         coalesce((select p.cost_plus from public.projects p where p.id = s.project_id), false)))
$$;

-- ---------- per-item "Shared with" and sub company ----------
create table if not exists public.hub_item_tags (
  company_id  uuid not null references public.companies (id) on delete cascade,
  project_id  uuid not null references public.projects (id) on delete cascade,
  page        text not null check (page in ('hub-punch', 'hub-rfis', 'hub-closeout', 'hub-changeorders', 'hub-invoices')),
  doc_id      text not null check (doc_id ~ '^[A-Za-z0-9_.~:@+-]{1,200}$'),
  shared_with public.visibility not null default 'internal',
  sub_org     text check (sub_org is null or char_length(btrim(sub_org)) between 1 and 120),
  updated_by  uuid references auth.users (id) on delete set null,
  updated_at  timestamptz not null default now(),
  primary key (project_id, page, doc_id)
);
drop trigger if exists t_company on public.hub_item_tags;
create trigger t_company before insert or update of project_id, company_id on public.hub_item_tags
  for each row execute function private.set_company_from_project();
alter table public.hub_item_tags enable row level security;
revoke all on public.hub_item_tags from public, anon, authenticated;
grant select on public.hub_item_tags to authenticated;
drop policy if exists hub_item_tags_read on public.hub_item_tags;
create policy hub_item_tags_read on public.hub_item_tags for select to authenticated
  using (private.is_project_staff(company_id, project_id) and (not private.hub_money_page(page) or private.can_money(company_id)));

-- Existing items start Internal (owner decision 2026-12-07): punch list, RFIs and closeout of every matched project.
insert into public.hub_item_tags (company_id, project_id, page, doc_id, shared_with)
select p.company_id, p.id, 'hub-' || split_part(d.parent, '/', 3), d.doc_id, 'internal'
  from public.projects p
  join public.hub_docs d on d.company_id = p.company_id and d.parent in ('projects/' || p.hub_ref || '/punch', 'projects/' || p.hub_ref || '/rfis', 'projects/' || p.hub_ref || '/closeout')
 where p.hub_ref is not null and d.doc_id ~ '^[A-Za-z0-9_.~:@+-]{1,200}$'
on conflict do nothing;

-- ---------- record builders ----------
create or replace function private.hub_num(v jsonb)
returns numeric language sql immutable set search_path = '' as $$
  select case when jsonb_typeof(v) = 'number' and abs((v #>> '{}')::numeric) < 1e12 then round((v #>> '{}')::numeric, 2)
              when jsonb_typeof(v) = 'string' and btrim(v #>> '{}') ~ '^-?[0-9]{1,12}(\.[0-9]{1,6})?$' then round(btrim(v #>> '{}')::numeric, 2) end
$$;

-- Attachments of one kind only (invoices: the invoice itself; never payment proof or lien waivers).
create or replace function private.hub_att_kind(a jsonb, p_kind text)
returns jsonb language sql immutable set search_path = '' as $$
  select coalesce(jsonb_agg(e), '[]'::jsonb)
  from jsonb_array_elements(case when jsonb_typeof(a) = 'array' then a else '[]'::jsonb end) e
  where jsonb_typeof(e) = 'object' and e->>'kind' = p_kind
$$;

-- Budget categories that are our fee / markup: never shared.
create or replace function private.hub_fee_cat(p_id text, p_name text)
returns boolean language sql immutable set search_path = '' as $$
  select coalesce(p_id, '') = 'gc' or coalesce(p_name, '') ~* '(fee|markup|mark-up|overhead|profit|margin)'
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
    -- 0022
    when 'hub-closeout' then jsonb_build_object('id', p_id, 'title', coalesce(d->>'item', ''),
      'type',   case when 'type' = any (f) then d->>'type' end,
      'status', case when 'status' = any (f) then case when coalesce((d->>'done')::boolean, false) then 'done' else 'open' end end,
      'due',    case when 'due' = any (f) then d->>'due' end,
      'notes',  case when 'notes' = any (f) then d->>'notes' end,
      'files',  case when 'files' = any (f) then private.hub_att_files(d->'attachments') end)
    when 'hub-changeorders' then jsonb_build_object('id', p_id,
      'title', 'CO' || case when coalesce(d->>'number', '') ~ '^[A-Za-z0-9.-]{1,12}$' then ' ' || (d->>'number') else '' end,
      'description', case when 'description' = any (f) then d->>'description' end,
      'amount',      case when 'amount' = any (f) then to_jsonb(private.hub_num(d->'amount')) end,
      'status',      case when 'status' = any (f) then case d->>'status' when 'approved' then 'approved' when 'rejected' then 'rejected' else 'pending' end end,
      'signedOn',    case when 'signed' = any (f) and d->>'status' = 'approved' then coalesce(d->>'signedOn', d->>'signedDate') end)
    when 'hub-draws' then jsonb_build_object('id', p_id,
      'title', 'Draw' || case when coalesce(d->>'number', '') ~ '^[0-9]{1,6}$' then ' ' || (d->>'number') else '' end,
      'amount', case when 'amount' = any (f) then to_jsonb(private.hub_num(d->'requestedAmount')) end,
      'sentOn', case when 'sent' = any (f) then d->>'requestedDate' end,
      'paid',   case when 'paid' = any (f) then case when d->>'status' = 'funded' then 'paid' else 'unpaid' end end)
    when 'hub-invoices' then jsonb_build_object('id', p_id,
      'title', 'Invoice' || case when coalesce(d->>'invoiceNo', '') ~ '^[A-Za-z0-9 ._/#-]{1,40}$' then ' #' || (d->>'invoiceNo') else '' end,
      'vendor', case when 'vendor' = any (f) then d->>'vendor' end,
      'date',   case when 'date' = any (f) then d->>'invoiceDate' end,
      'amount', case when 'amount' = any (f) then to_jsonb(private.hub_num(d->'amount')) end,
      'paid',   case when 'paid' = any (f) then
                  case when coalesce(private.hub_num(d->'amount'), 0) > 0 and coalesce(private.hub_num(d->'paidAmount'), 0) >= private.hub_num(d->'amount') - 0.005 then 'paid'
                       when coalesce(private.hub_num(d->'paidAmount'), 0) > 0 then 'partial' else 'unpaid' end end,
      'paidOn', case when 'paid' = any (f) and coalesce(private.hub_num(d->'paidAmount'), 0) > 0 then d->>'paidDate' end,
      'files',  case when 'file' = any (f) then private.hub_att_files(private.hub_att_kind(d->'attachments', 'invoice')) end)
    end)
$$;

-- Section-wide rules that no setting can loosen.
create or replace function private.hub_base_ok(p_page text, d jsonb, p_pick boolean)
returns boolean language sql immutable set search_path = '' as $$
  select case p_page
    -- change orders never go out as documents; contracts and Loan / Legal documents only when hand-picked
    when 'hub-documents' then coalesce(d->>'type', '') <> 'co'
                              and (p_pick or (coalesce(d->>'type', '') <> 'contract' and coalesce(d->>'discipline', '') <> 'Loan / Legal'))
    when 'hub-rfis' then coalesce(d->>'status', '') in ('sent', 'answered', 'closed')          -- never our drafts
    when 'hub-draws' then coalesce(d->>'status', '') in ('submitted', 'funded')                -- only draws already sent
    when 'hub-changeorders' then coalesce(d->>'status', '') in ('notice', 'submitted', 'approved', 'rejected')   -- not ones we only noted
    else true end
$$;

-- "Hide finished ones", per section.
create or replace function private.hub_is_open(p_page text, d jsonb)
returns boolean language sql immutable set search_path = '' as $$
  select case p_page
    when 'hub-punch' then coalesce(d->>'status', '') <> 'done'
    when 'hub-phases' then coalesce(d->>'status', '') <> 'done'
    when 'hub-rfis' then coalesce(d->>'status', '') <> 'closed'
    when 'hub-documents' then coalesce(d->>'status', '') <> 'superseded'
    when 'hub-closeout' then not coalesce((d->>'done')::boolean, false)
    when 'hub-changeorders' then coalesce(d->>'status', '') not in ('approved', 'rejected')
    when 'hub-draws' then coalesce(d->>'status', '') <> 'funded'
    when 'hub-invoices' then coalesce(private.hub_num(d->'paidAmount'), 0) < coalesce(private.hub_num(d->'amount'), 0) - 0.005
    else true end
$$;

-- The per-item gate: client side only gets items shared with it; a sub only ever gets its own company's items.
create or replace function private.hub_gate_ok(p_page text, p_role public.guest_role, p_org text, p_sw public.visibility, p_so text, p_pick boolean)
returns boolean language sql immutable set search_path = '' as $$
  select coalesce(case
    when p_page in ('hub-punch', 'hub-rfis', 'hub-closeout') then
      case when p_role = 'sub' then p_so is not null and lower(btrim(p_so)) = lower(btrim(coalesce(p_org, '')))
                                    and coalesce(p_sw::text, 'internal') in ('subs', 'everyone')
           else p_pick or coalesce(p_sw::text, 'internal') in ('client', 'everyone') end
    when p_page in ('hub-changeorders', 'hub-invoices') then
      case when p_role = 'sub' then p_so is not null and lower(btrim(p_so)) = lower(btrim(coalesce(p_org, '')))
           else p_page = 'hub-invoices' or p_so is null end   -- a sub's own change orders are not the client's
    else true end, false)
$$;

-- Budget categories of a Hub project: [{id, name, budget, ord}] (fee / markup categories left out).
create or replace function private.hub_cats(p_company uuid, p_ref text)
returns table (id text, name text, budget numeric, ord bigint) language sql stable security definer set search_path = '' as $$
  select e->>'id', coalesce(e->>'name', ''), coalesce(private.hub_num(e->'budget'), 0), n
  from public.hub_docs p,
       jsonb_array_elements(case when jsonb_typeof(p.data->'categories') = 'array' then p.data->'categories' else '[]'::jsonb end) with ordinality t(e, n)
  where p.company_id = p_company and p.path = 'projects/' || p_ref and jsonb_typeof(e) = 'object'
    and not private.hub_fee_cat(e->>'id', e->>'name')
$$;

-- A draw's line items: the invoices on it, as subtotals per budget category (no vendors; fee never).
create or replace function private.hub_draw_lines(p_company uuid, p_ref text, p_draw text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('t', x.name, 'amount', x.amt) order by x.ord, x.name), '[]'::jsonb)
  from (select coalesce(c.name, 'Other') name, min(coalesce(c.ord, 9999)) ord, sum(coalesce(private.hub_num(i.data->'amount'), 0)) amt
          from public.hub_docs i
          left join private.hub_cats(p_company, p_ref) c on c.id = i.data->>'category'
         where i.company_id = p_company and i.parent = 'projects/' || p_ref || '/invoices' and i.data->>'drawId' = p_draw
           and (c.id is not null or not private.hub_fee_cat(i.data->>'category', ''))
           and not exists (select 1 from public.hub_docs p, jsonb_array_elements(case when jsonb_typeof(p.data->'categories') = 'array' then p.data->'categories' else '[]'::jsonb end) e
                            where p.company_id = p_company and p.path = 'projects/' || p_ref and jsonb_typeof(e) = 'object'
                              and e->>'id' = i.data->>'category' and private.hub_fee_cat(e->>'id', e->>'name'))
         group by coalesce(c.name, 'Other')) x
$$;

-- Estimates (category subtotals + total) and budget vs spent (per category). Our cost data: cost-plus only (checked by
-- the caller through hub_page_role_ok). Fee / markup categories never appear.
create or replace function private.hub_money_summary(p_page text, p_company uuid, p_ref text, f text[])
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare out jsonb;
begin
  if p_page = 'hub-estimates' then
    with est as (
      select coalesce(c.id, '') cid, coalesce(c.name, 'Other') name, min(coalesce(c.ord, 9999)) ord, sum(coalesce(private.hub_num(e.data->'amount'), 0)) amt
        from public.hub_docs e
        left join private.hub_cats(p_company, p_ref) c on c.id = e.data->>'category'
       where e.company_id = p_company and e.parent = 'projects/' || p_ref || '/estimates'
         and coalesce(e.data->>'status', 'open') not in ('declined', 'superseded')
         and (c.id is not null or not exists (select 1 from public.hub_docs p, jsonb_array_elements(case when jsonb_typeof(p.data->'categories') = 'array' then p.data->'categories' else '[]'::jsonb end) x
                                               where p.company_id = p_company and p.path = 'projects/' || p_ref and jsonb_typeof(x) = 'object'
                                                 and x->>'id' = e.data->>'category' and private.hub_fee_cat(x->>'id', x->>'name')))
         and not private.hub_fee_cat(case when c.id is null then e.data->>'category' end, '')
       group by coalesce(c.id, ''), coalesce(c.name, 'Other'))
    select coalesce((select jsonb_agg(jsonb_build_object('id', 'cat_' || coalesce(nullif(cid, ''), 'other'), 'title', name, 'amount', amt) order by ord, name)
                       from est where 'sections' = any (f) and amt <> 0), '[]'::jsonb)
        || case when 'total' = any (f) then jsonb_build_array(jsonb_build_object('id', 'total', 'title', 'Total', 'amount', (select coalesce(sum(amt), 0) from est), 'total', true))
                else '[]'::jsonb end
      into out;
    return out;
  end if;
  -- budget vs spent
  with spent as (
    select coalesce(i.data->>'category', '') cat, sum(coalesce(private.hub_num(i.data->'amount'), 0)) amt
      from public.hub_docs i where i.company_id = p_company and i.parent = 'projects/' || p_ref || '/invoices'
     group by 1)
  select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id', 'cat_' || c.id, 'title', c.name,
           'budget', case when 'budget' = any (f) then c.budget end,
           'spent',  case when 'spent' = any (f) then coalesce(s.amt, 0) end,
           'left',   case when 'left' = any (f) then c.budget - coalesce(s.amt, 0) end)) order by c.ord), '[]'::jsonb)
    into out
    from private.hub_cats(p_company, p_ref) c left join spent s on s.cat = c.id
   where c.budget <> 0 or coalesce(s.amt, 0) <> 0;
  return out;
end $$;

-- The rows one share gives one kind of guest. Every share read (guests, previews, files, uploads) comes through here.
create or replace function private.hub_rows(s public.view_shares, p_me uuid, p_role public.guest_role, p_org text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_ref text; v_cid uuid; v_cp boolean; f text[]; v_mode text; out jsonb;
begin
  select p.hub_ref, p.company_id, p.cost_plus into v_ref, v_cid, v_cp from public.projects p where p.id = s.project_id;
  if v_ref is null or p_role is null or private.hub_section_coll(s.page) is null
     or not private.hub_page_role_ok(s.page, p_role, s.audience, v_cp) then
    return '[]'::jsonb;
  end if;
  select coalesce(array_agg(k), '{}') into f from unnest(coalesce(s.fields, '{}')) k
   where private.hub_guest_field_ok(s.page, k) and not private.hub_locked_key(s.page, k) and private.hub_role_field_ok(s.page, p_role, k);
  if s.page in ('hub-estimates', 'hub-budget') then return private.hub_money_summary(s.page, v_cid, v_ref, f); end if;
  v_mode := coalesce(s.item_mode, case when cardinality(s.pick) > 0 then 'pick' else 'custom' end);
  select coalesce(jsonb_agg(x.rec order by x.k1, x.k2 desc, x.doc_id), '[]'::jsonb) into out from (
    select d.doc_id,
           case when s.page = 'hub-photos' then ''
                when s.page in ('hub-draws', 'hub-changeorders') then lpad(left(coalesce(d.data->>'number', ''), 12), 12, '0')
                when s.page = 'hub-invoices' then coalesce(d.data->>'invoiceDate', '')
                when s.page = 'hub-closeout' then coalesce(d.data->>'due', '9999')
                else coalesce(d.data->>'order', d.data->>'start', d.data->>'number', '') end k1,
           case when s.page = 'hub-photos' then coalesce(d.data->>'date', '') else '' end k2,
           private.hub_guest_record(s.page, d.doc_id, d.data, f)
             || case when s.page = 'hub-draws' and 'lines' = any (f) and v_cp
                     then jsonb_build_object('lines', private.hub_draw_lines(v_cid, v_ref, d.doc_id)) else '{}'::jsonb end rec
      from public.hub_docs d
      left join public.hub_item_tags t on t.project_id = s.project_id and t.page = s.page and t.doc_id = d.doc_id
     where d.company_id = v_cid and d.parent = 'projects/' || v_ref || '/' || private.hub_section_coll(s.page)
       and d.money = (s.page in ('hub-changeorders', 'hub-draws', 'hub-invoices'))
       -- an invoice in a fee / markup category would show our fee: never
       and not (s.page = 'hub-invoices'
                and (private.hub_fee_cat(d.data->>'category', '')
                     or exists (select 1 from public.hub_docs p, jsonb_array_elements(case when jsonb_typeof(p.data->'categories') = 'array' then p.data->'categories' else '[]'::jsonb end) e
                                 where p.company_id = v_cid and p.path = 'projects/' || v_ref and jsonb_typeof(e) = 'object'
                                   and e->>'id' = d.data->>'category' and private.hub_fee_cat(e->>'id', e->>'name'))))
       and (
         (private.hub_base_ok(s.page, d.data, v_mode = 'pick')
          and private.hub_gate_ok(s.page, p_role, p_org, t.shared_with, t.sub_org, v_mode = 'pick')
          and case v_mode
                when 'all' then true
                when 'open' then private.hub_is_open(s.page, d.data)
                when 'mine' then private.hub_tag_page(s.page) and (p_role = 'sub' or coalesce(t.shared_with::text, 'internal') in ('client', 'everyone'))
                when 'pick' then d.doc_id = any (s.pick)
                else not exists (select 1 from jsonb_array_elements(s.filters) fl where not private.hub_filter_match(d.data, fl)) end)
         -- a guest always sees the questions they asked themselves
         or (s.page = 'hub-rfis' and p_me is not null and d.data->>'submittedBy' = p_me::text))
  ) x;
  return out;
end $$;

-- Old entry point (0018–0020 callers): the guest's own kind and company decide; a staff preview (p_me null) is
-- shown as the share's audience.
create or replace function private.hub_share_rows(s public.view_shares, p_me uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare r public.guest_role; o text;
begin
  if p_me is not null then
    select g.role, g.org_name into r, o from public.project_guests g where g.project_id = s.project_id and g.user_id = p_me;
    if r is null then return '[]'::jsonb; end if;
  else
    r := case when s.audience in ('subs', 'org') then 'sub'::public.guest_role else 'client'::public.guest_role end; o := s.org;
  end if;
  return private.hub_rows(s, p_me, r, o);
end $$;

-- May the signed-in guest open this Hub file? Ordinary files: as before (0019/0020). Money files: only an invoice's own
-- invoice document, through a published Invoices section with "Invoice PDF" ticked (never payment proof).
create or replace function private.hub_guest_file_ok(p_company uuid, p_file text)
returns boolean language sql stable security definer set search_path = '' as $$
  select p_file ~ '^[0-9a-f]{32}$'
     and exists (select 1 from public.hub_files hf where hf.company_id = p_company and hf.id = p_file and hf.stored)
     and (
       (not exists (select 1 from public.hub_files hf where hf.company_id = p_company and hf.id = p_file and hf.money)
        and (exists (select 1 from public.hub_files mf join public.project_guests g on g.company_id = mf.company_id and g.user_id = mf.created_by
                      where mf.company_id = p_company and mf.id = p_file and mf.created_by = (select auth.uid()))
             or exists (select 1 from public.view_shares s
                         where s.company_id = p_company and s.page in ('hub-punch', 'hub-photos', 'hub-documents', 'hub-rfis', 'hub-closeout')
                           and ('photos' = any (s.fields) or 'files' = any (s.fields))
                           and private.share_is_mine(s)
                           and exists (select 1 from jsonb_array_elements(private.hub_share_rows(s, (select auth.uid()))) r,
                                                     jsonb_array_elements(coalesce(r->'files', '[]'::jsonb)) x
                                        where x->>'id' = p_file))))
       or exists (select 1 from public.view_shares s
                   where s.company_id = p_company and s.page = 'hub-invoices' and 'file' = any (s.fields)
                     and private.share_is_mine(s)
                     and exists (select 1 from jsonb_array_elements(private.hub_share_rows(s, (select auth.uid()))) r,
                                               jsonb_array_elements(coalesce(r->'files', '[]'::jsonb)) x
                                  where x->>'id' = p_file))
     )
$$;

revoke all on function private.hub_v2_pages(), private.hub_money_page(text), private.hub_tag_page(text), private.hub_locked_key(text, text),
  private.hub_fields_ok(text, text[]), private.hub_role_field_ok(text, public.guest_role, text),
  private.hub_page_role_ok(text, public.guest_role, text, boolean), private.hub_num(jsonb), private.hub_att_kind(jsonb, text),
  private.hub_fee_cat(text, text), private.hub_base_ok(text, jsonb, boolean), private.hub_is_open(text, jsonb),
  private.hub_gate_ok(text, public.guest_role, text, public.visibility, text, boolean), private.hub_cats(uuid, text),
  private.hub_draw_lines(uuid, text, text), private.hub_money_summary(text, uuid, text, text[]),
  private.hub_rows(public.view_shares, uuid, public.guest_role, text), private.hub_share_rows(public.view_shares, uuid)
  from public, anon, authenticated;
-- used by the hub_item_tags read policy
grant execute on function private.hub_money_page(text) to authenticated;
-- the storage read rule runs as the signed-in user; the check only answers yes/no for that user's own access
grant execute on function private.hub_guest_file_ok(uuid, text) to authenticated;

-- ---------- old staff functions: job sections only (money sections go through hub_portal_save) ----------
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
  if p_page is null or p_page not in ('hub-punch', 'hub-phases', 'hub-rfis', 'hub-photos', 'hub-documents', 'hub-closeout') then
    raise exception 'Choose what to share' using errcode = '22023';
  end if;
  if p_audience not in ('clients', 'subs', 'people') then raise exception 'Choose who sees it' using errcode = '22023'; end if;
  if p_audience <> 'people' then v_people := '{}'; end if;
  if p_audience = 'people' and (cardinality(v_people) = 0 or exists (
       select 1 from unnest(v_people) u where not exists (
         select 1 from public.project_guests g where g.project_id = p_project and g.user_id = u))) then
    raise exception 'Choose people who are on this project' using errcode = '22023';
  end if;
  select coalesce(array_agg(distinct k), '{}') into v_fields from unnest(coalesce(p_fields, '{}')) k;
  if not private.hub_fields_ok(p_page, v_fields) then raise exception 'That detail can''t be shared' using errcode = '22023'; end if;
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
    if (select count(*) from public.view_shares where project_id = p_project and page like 'hub-%') >= 120 then
      raise exception 'Too many shares on this project (120 max)' using errcode = '54000';
    end if;
    insert into public.view_shares (company_id, project_id, page, name, audience, people, fields, filters, pick, created_by, updated_by)
    values (v_company, p_project, p_page, btrim(p_name), p_audience, v_people, v_fields, p_filters, v_pick, (select auth.uid()), (select auth.uid()))
    returning id into v_id;
  else
    update public.view_shares set page = p_page, name = btrim(p_name), audience = p_audience, people = v_people, org = null, fields = v_fields,
      filters = p_filters, pick = v_pick, item_mode = null, updated_by = (select auth.uid()), updated_at = now()
    where id = p_id and project_id = p_project and page like 'hub-%' and portal_id is null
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
  if p_page is null or p_page not in ('hub-punch', 'hub-phases', 'hub-rfis', 'hub-photos', 'hub-documents', 'hub-closeout') then
    raise exception 'Choose what to share' using errcode = '22023';
  end if;
  if not private.hub_fields_ok(p_page, p_fields)
     or p_filters is null or jsonb_typeof(p_filters) <> 'array' or jsonb_array_length(p_filters) > 10
     or exists (select 1 from jsonb_array_elements(p_filters) f where jsonb_typeof(f) <> 'object' or not private.hub_filter_key_ok(p_page, f->>'key')) then
    raise exception 'That can''t be shared' using errcode = '22023';
  end if;
  s.project_id := p_project; s.page := p_page; s.audience := 'clients'; s.fields := coalesce(p_fields, '{}'); s.filters := p_filters; s.pick := coalesce(p_pick, '{}');
  return jsonb_build_object('fields', to_jsonb(s.fields), 'rows', private.hub_share_rows(s, null));
end $$;

create or replace function private.hub_filter_key_ok(p_page text, k text)
returns boolean language sql immutable set search_path = '' as $$
  select case p_page
    when 'hub-punch'     then k in ('status', 'location', 'priority', 'due')
    when 'hub-phases'    then k in ('status', 'start', 'finish')
    when 'hub-rfis'      then k in ('status')
    when 'hub-photos'    then k in ('date', 'building')
    when 'hub-documents' then k in ('type', 'discipline', 'status', 'date')
    when 'hub-closeout'  then k in ('type', 'due')
    else false end
$$;

-- ---------- what staff call (v2) ----------
-- One section's settings, checked the same way for save and preview. Returns the cleaned {fields, pick, filters}.
create or replace function private.hub_section_check(p_project uuid, p_page text, p_audience text, p_people uuid[], p_mode text,
                                                     p_fields jsonb, p_pick jsonb, p_filters jsonb)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_cp boolean; v_fields text[]; v_pick text[]; v_filters jsonb := '[]'::jsonb; v_clientside boolean;
begin
  select cost_plus into v_cp from public.projects where id = p_project;
  if p_page is null or not (p_page = any (private.hub_v2_pages())) then raise exception 'Choose what to share' using errcode = '22023'; end if;
  if p_mode is null or p_mode not in ('all', 'open', 'mine', 'pick', 'custom') then raise exception 'Choose which items' using errcode = '22023'; end if;
  if p_mode = 'mine' and not private.hub_tag_page(p_page) then raise exception '“Only items marked for them” doesn''t apply to this section' using errcode = '22023'; end if;
  if p_mode in ('pick', 'custom', 'open') and p_page in ('hub-estimates', 'hub-budget') then raise exception 'This section is shared as a whole' using errcode = '22023'; end if;
  -- subs never see draws, estimates or the budget
  if p_audience in ('subs', 'org') and p_page in ('hub-draws', 'hub-estimates', 'hub-budget') then
    raise exception 'Subs never see draws, estimates or the budget' using errcode = '22023';
  end if;
  v_clientside := p_audience = 'clients' or (p_audience = 'people' and exists (
    select 1 from public.project_guests g where g.project_id = p_project and g.user_id = any (coalesce(p_people, '{}')) and g.role <> 'sub'));
  if not coalesce(v_cp, false) and v_clientside and p_page in ('hub-invoices', 'hub-estimates', 'hub-budget') then
    raise exception 'Turn on “Client reimburses costs (cost-plus)” for this project first. On fixed-price jobs our costs are never shared.' using errcode = '22023';
  end if;
  select coalesce(array_agg(distinct x), '{}') into v_fields
    from jsonb_array_elements_text(case when jsonb_typeof(p_fields) = 'array' then p_fields else '[]'::jsonb end) x;
  if cardinality(v_fields) > 10 or not private.hub_fields_ok(p_page, v_fields) then raise exception 'That detail can''t be shared' using errcode = '22023'; end if;
  select coalesce(array_agg(distinct x), '{}') into v_pick
    from jsonb_array_elements_text(case when p_mode = 'pick' and jsonb_typeof(p_pick) = 'array' then p_pick else '[]'::jsonb end) x;
  if cardinality(v_pick) > 500 or exists (select 1 from unnest(v_pick) x where x !~ '^[A-Za-z0-9_.~:@+-]{1,200}$') then
    raise exception 'Those items can''t be shared' using errcode = '22023';
  end if;
  if p_mode = 'pick' and cardinality(v_pick) = 0 then raise exception 'Tick the items to share, or choose “All items”' using errcode = '22023'; end if;
  if p_mode = 'custom' then   -- old conditions, kept as they were; never new ones from the screen
    v_filters := coalesce(p_filters, '[]'::jsonb);
    if jsonb_typeof(v_filters) <> 'array' or jsonb_array_length(v_filters) not between 1 and 10 or exists (
         select 1 from jsonb_array_elements(v_filters) f
         where jsonb_typeof(f) <> 'object' or not private.hub_filter_key_ok(p_page, f->>'key')
            or coalesce(f->>'op', '') not in ('is', 'is_not', 'contains', 'empty', 'not_empty', 'before', 'after')
            or char_length(coalesce(f->>'value', '')) > 200) then
      raise exception 'That condition can''t be shared' using errcode = '22023';
    end if;
  end if;
  return jsonb_build_object('fields', to_jsonb(v_fields), 'pick', to_jsonb(v_pick), 'filters', v_filters);
end $$;

-- Save one person's / group's whole page in one go. p_sections: [{page, mode, fields:[...], pick:[...], filters:[...]}]
-- (sections switched on; any other section of this page is switched off). Owner/admin/office only.
create or replace function public.hub_portal_save(p_project uuid, p_portal uuid, p_name text, p_audience text, p_org text,
                                                  p_people uuid[], p_sections jsonb)
returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare
  v_company uuid; v_ref text; v_id uuid; v_org text; v_name text := btrim(coalesce(p_name, ''));
  v_people uuid[] := coalesce(p_people, '{}'); sec jsonb; v_page text; v_mode text; c jsonb; v_pages text[] := '{}'; v_old uuid;
begin
  select company_id, hub_ref into v_company, v_ref from public.projects where id = p_project;
  if v_company is null or not private.is_manager(v_company) then raise exception 'Not allowed' using errcode = '42501'; end if;
  if v_ref is null then raise exception 'Open this project from the Project Hub first' using errcode = '22023'; end if;
  if char_length(v_name) not between 1 and 40 then raise exception 'Give this page a name (up to 40 characters)' using errcode = '22023'; end if;
  if p_audience is null or p_audience not in ('clients', 'subs', 'org', 'people') then raise exception 'Choose who sees it' using errcode = '22023'; end if;
  if p_audience = 'org' then
    select g.org_name into v_org from public.project_guests g
     where g.project_id = p_project and g.role = 'sub' and nullif(btrim(g.org_name), '') is not null
       and lower(btrim(g.org_name)) = lower(btrim(coalesce(p_org, ''))) order by g.created_at limit 1;
    if v_org is null then raise exception 'Choose a sub company on this project' using errcode = '22023'; end if;
  end if;
  if p_audience <> 'people' then v_people := '{}'; end if;
  if p_audience = 'people' and (cardinality(v_people) = 0 or cardinality(v_people) > 50 or exists (
       select 1 from unnest(v_people) u where not exists (
         select 1 from public.project_guests g where g.project_id = p_project and g.user_id = u))) then
    raise exception 'Choose people who are on this project' using errcode = '22023';
  end if;
  if p_sections is null or jsonb_typeof(p_sections) <> 'array' or jsonb_array_length(p_sections) > 12 then
    raise exception 'Choose what to share' using errcode = '22023';
  end if;
  if p_portal is null then
    if (select count(*) from public.hub_portals where project_id = p_project) >= 30 then
      raise exception 'Too many people and groups on this project (30 max)' using errcode = '54000';
    end if;
    insert into public.hub_portals (company_id, project_id, name, audience, org, people, created_by, updated_by)
    values (v_company, p_project, v_name, p_audience, v_org, v_people, (select auth.uid()), (select auth.uid()))
    returning id into v_id;
  else
    update public.hub_portals set name = v_name, audience = p_audience, org = v_org, people = v_people,
      updated_by = (select auth.uid()), updated_at = now()
     where id = p_portal and project_id = p_project
    returning id into v_id;
    if v_id is null then raise exception 'Not found' using errcode = 'P0002'; end if;
  end if;
  for sec in select value from jsonb_array_elements(p_sections) loop
    if jsonb_typeof(sec) <> 'object' then raise exception 'Choose what to share' using errcode = '22023'; end if;
    v_page := sec->>'page'; v_mode := coalesce(sec->>'mode', 'all');
    if v_page = any (v_pages) then raise exception 'A section is listed twice' using errcode = '22023'; end if;
    c := private.hub_section_check(p_project, v_page, p_audience, v_people, v_mode, sec->'fields', sec->'pick', sec->'filters');
    v_pages := v_pages || v_page;
    select id into v_old from public.view_shares where portal_id = v_id and page = v_page;
    if v_old is null then
      if (select count(*) from public.view_shares where project_id = p_project and page like 'hub-%') >= 120 then
        raise exception 'Too many shares on this project (120 max)' using errcode = '54000';
      end if;
      insert into public.view_shares (company_id, project_id, portal_id, page, name, audience, org, people, fields, filters, pick, item_mode, created_by, updated_by)
      values (v_company, p_project, v_id, v_page, v_name, p_audience, v_org, v_people,
              array(select jsonb_array_elements_text(c->'fields')), c->'filters', array(select jsonb_array_elements_text(c->'pick')), v_mode,
              (select auth.uid()), (select auth.uid()));
    else
      update public.view_shares set fields = array(select jsonb_array_elements_text(c->'fields')), filters = c->'filters',
        pick = array(select jsonb_array_elements_text(c->'pick')), item_mode = v_mode, updated_by = (select auth.uid()), updated_at = now()
       where id = v_old;
    end if;
  end loop;
  delete from public.view_shares where portal_id = v_id and not (page = any (v_pages));
  update public.view_shares set name = v_name, audience = p_audience, org = v_org, people = v_people where portal_id = v_id;
  return v_id;
end $$;

create or replace function public.hub_portal_delete(p_portal uuid)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare v_company uuid;
begin
  select company_id into v_company from public.hub_portals where id = p_portal;
  if v_company is null or not private.is_manager(v_company) then raise exception 'Not allowed' using errcode = '42501'; end if;
  delete from public.hub_portals where id = p_portal;   -- its sections go with it
end $$;

-- Live preview: exactly what this page would give, as the audience (or as one guest, p_as). Nothing is saved.
-- Returns {as: {role, org}, sections: [{page, rows, hidden}]}.
create or replace function public.hub_portal_preview(p_project uuid, p_audience text, p_org text, p_people uuid[], p_sections jsonb, p_as uuid default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_company uuid; v_ref text; v_cp boolean; r public.guest_role; o text; sec jsonb; c jsonb; s public.view_shares; out jsonb := '[]'::jsonb;
begin
  select company_id, hub_ref, cost_plus into v_company, v_ref, v_cp from public.projects where id = p_project;
  if v_company is null or not private.is_manager(v_company) then raise exception 'Not allowed' using errcode = '42501'; end if;
  if v_ref is null then raise exception 'Open this project from the Project Hub first' using errcode = '22023'; end if;
  if p_audience is null or p_audience not in ('clients', 'subs', 'org', 'people') then raise exception 'Choose who sees it' using errcode = '22023'; end if;
  if p_sections is null or jsonb_typeof(p_sections) <> 'array' or jsonb_array_length(p_sections) > 12 then raise exception 'Choose what to share' using errcode = '22023'; end if;
  if p_as is not null then
    select g.role, g.org_name into r, o from public.project_guests g where g.project_id = p_project and g.user_id = p_as;
    if r is null then raise exception 'Choose someone on this project' using errcode = '22023'; end if;
  elsif p_audience = 'clients' then r := 'client';
  elsif p_audience = 'org' then r := 'sub'; o := p_org;
  elsif p_audience = 'subs' then
    r := 'sub';
    select g.org_name into o from public.project_guests g where g.project_id = p_project and g.role = 'sub' order by lower(coalesce(g.org_name, '')) limit 1;
  else
    select g.role, g.org_name into r, o from public.project_guests g where g.project_id = p_project and g.user_id = any (coalesce(p_people, '{}'))
     order by g.created_at limit 1;
    r := coalesce(r, 'client');
  end if;
  for sec in select value from jsonb_array_elements(p_sections) loop
    if jsonb_typeof(sec) <> 'object' then raise exception 'Choose what to share' using errcode = '22023'; end if;
    c := private.hub_section_check(p_project, sec->>'page', p_audience, p_people, coalesce(sec->>'mode', 'all'), sec->'fields', sec->'pick', sec->'filters');
    s := null;
    s.project_id := p_project; s.company_id := v_company; s.page := sec->>'page'; s.audience := p_audience; s.org := o;
    s.people := coalesce(p_people, '{}');
    s.fields := array(select jsonb_array_elements_text(c->'fields')); s.pick := array(select jsonb_array_elements_text(c->'pick'));
    s.filters := c->'filters'; s.item_mode := coalesce(sec->>'mode', 'all');
    out := out || jsonb_build_array(jsonb_build_object('page', s.page,
      'hidden', not private.hub_page_role_ok(s.page, r, p_audience, coalesce(v_cp, false)),
      'rows', private.hub_rows(s, null, r, o)));
  end loop;
  return jsonb_build_object('as', jsonb_build_object('role', r, 'org', o), 'sections', out);
end $$;

-- Staff mark items: who they're shared with, and which sub company they belong to. Linking a company shares the item
-- with that company (and only that company). Owner/admin/office only; money sections need the money right.
create or replace function public.hub_item_tags_save(p_project uuid, p_page text, p_ids text[], p_shared_with text, p_sub_org text)
returns integer language plpgsql volatile security definer set search_path = '' as $$
declare v_company uuid; v_ref text; v_org text; v_sw public.visibility; n int;
begin
  select company_id, hub_ref into v_company, v_ref from public.projects where id = p_project;
  if v_company is null or not private.is_manager(v_company) then raise exception 'Not allowed' using errcode = '42501'; end if;
  if v_ref is null then raise exception 'Open this project from the Project Hub first' using errcode = '22023'; end if;
  if p_page is null or not private.hub_tag_page(p_page) then raise exception 'Choose a section' using errcode = '22023'; end if;
  if p_shared_with is null or p_shared_with not in ('internal', 'client', 'subs', 'everyone') then raise exception 'Choose who it''s shared with' using errcode = '22023'; end if;
  if p_ids is null or cardinality(p_ids) not between 1 and 500 then raise exception 'Choose items' using errcode = '22023'; end if;
  if exists (select 1 from unnest(p_ids) x where not exists (
       select 1 from public.hub_docs d where d.company_id = v_company and d.path = 'projects/' || v_ref || '/' || private.hub_section_coll(p_page) || '/' || x)) then
    raise exception 'Those items aren''t on this project' using errcode = '22023';
  end if;
  if nullif(btrim(coalesce(p_sub_org, '')), '') is not null then
    select g.org_name into v_org from public.project_guests g
     where g.project_id = p_project and g.role = 'sub' and lower(btrim(g.org_name)) = lower(btrim(p_sub_org)) order by g.created_at limit 1;
    if v_org is null then raise exception 'Choose a sub company on this project' using errcode = '22023'; end if;
  end if;
  v_sw := p_shared_with::public.visibility;
  if v_org is not null then v_sw := case v_sw when 'internal' then 'subs' when 'client' then 'everyone' else v_sw end; end if;
  insert into public.hub_item_tags (company_id, project_id, page, doc_id, shared_with, sub_org, updated_by, updated_at)
  select v_company, p_project, p_page, x, v_sw, v_org, (select auth.uid()), now() from unnest(p_ids) x
  on conflict (project_id, page, doc_id) do update
    set shared_with = excluded.shared_with, sub_org = excluded.sub_org, updated_by = excluded.updated_by, updated_at = now();
  get diagnostics n = row_count;
  return n;
end $$;

revoke all on function private.hub_section_check(uuid, text, text, uuid[], text, jsonb, jsonb, jsonb) from public, anon, authenticated;
revoke all on function public.hub_portal_save(uuid, uuid, text, text, text, uuid[], jsonb), public.hub_portal_delete(uuid),
  public.hub_portal_preview(uuid, text, text, uuid[], jsonb, uuid), public.hub_item_tags_save(uuid, text, text[], text, text)
  from public, anon;
grant execute on function public.hub_portal_save(uuid, uuid, text, text, text, uuid[], jsonb), public.hub_portal_delete(uuid),
  public.hub_portal_preview(uuid, text, text, uuid[], jsonb, uuid), public.hub_item_tags_save(uuid, text, text[], text, text)
  to authenticated;

-- ---------- old Hub shares become pages (one per share), so the new screen shows them ----------
do $$
declare s record; v_id uuid;
begin
  for s in select * from public.view_shares where page like 'hub-%' and portal_id is null order by created_at loop
    insert into public.hub_portals (company_id, project_id, name, audience, people, created_by, updated_by, created_at)
    values (s.company_id, s.project_id, s.name, s.audience, s.people, s.created_by, s.updated_by, s.created_at)
    returning id into v_id;
    update public.view_shares set portal_id = v_id,
      item_mode = case when cardinality(pick) > 0 then 'pick'
                       when jsonb_array_length(filters) = 0 then 'all'
                       when page in ('hub-punch', 'hub-phases') and filters = '[{"key":"status","op":"is_not","value":"done"}]'::jsonb then 'open'
                       else 'custom' end
     where id = s.id;
  end loop;
end $$;
