-- 0043: Client selections (finishes and fixtures the client chooses, against contract allowances).
-- Plan docs/plans/client-selections.md, approved by the owner 2026-12-09 ("yes, build all of it") with every question
-- answered by its Suggested answer; DATA-MAP §8ah (owner OK 2026-12-09). Applies on 0001–0041 (0042 and 0044 are other
-- work and are not needed).
--
-- What it adds
--   * Tables (RLS on, no direct writes from the website: every change goes through a function below):
--       selection_terms          per project: allowance basis (cost only / cost plus fee) and overage markup, with the
--                                contract document + page they come from. Missing = "Needs input".
--       selection_allowances     contract allowances. An amount needs a source document AND page (CHECK); without an
--                                amount the allowance is "Needs input" and clients never see it.
--       selections               one decision (room, category, allowance, needed-by fixed or linked to a schedule phase,
--                                installed by our crew or a sub portal, install notes, shared yes/no, status).
--       selection_options        2–4 choices (name, maker, model/SKU, finish, qty/unit, CLIENT price, lead time, supplier,
--                                https supplier link, photo and spec sheet file ids, notes, withdrawn).
--       selection_option_costs   OUR cost and markup per option: a separate table only owner / admin / office can read
--                                (answer 7: not field, not even with the money switch; never clients or subs).
--       selection_approvals      append-only approval record: who (person id + name copy), when (server time), how
--                                (client in portal / office on the client's behalf with a required note / office reopen
--                                with a reason), the exact review text, price, qty, total, allowance and over/under at that
--                                moment. No update, no delete (trigger), except when its project/company is deleted.
--       selection_co_drafts      which change-order draft an approval made (one per approval: retry-safe).
--       selection_purchasing     the order list: to order / ordered (date, by, order number) / delivered.
--       selection_reminders      append-only log of "Send reminder" presses (the office's button; nothing automatic).
--   * Over allowance → a change order DRAFT in the Hub (projects/<id>/changeOrders, status "identified") for the office:
--     amount = the overage at client prices; markup "Needs input" until the contract terms are set; "Check contract for
--     deadline"; never sent. A pick with no allowance (an upgrade) makes a draft for its full client price.
--   * Reads built here from whitelists: staff (full with prices for money people; our cost for owner/admin/office only;
--     the no-price view for field without the money switch), client portal (their project's SHARED selections and
--     their prices only), sub portal (approved items it installs, no prices), architect / other portal (approved items,
--     no prices, only when the office switched the "Selections" screen on for that portal).
--   * Files: a client / sub / architect may open a photo or spec sheet only on an option they may see (selection_file for
--     /_blob, and a storage read rule with the same check).
--   * Portal menus gain "Selections" (private.portal_menu re-created from 0041 plus these rows).
-- No signatures are stored (C3, DATA-MAP decision 7): an approval is a signed-in click with a dated record.

-- ======================================================================================================
-- helpers
-- ======================================================================================================
-- Short text typed by the office: trimmed length, no < or >, no tax/bank numbers.
create or replace function private.sel_txt_ok(t text, mx int)
returns boolean language sql immutable set search_path = '' as $$
  select t is null or (char_length(btrim(t)) between 1 and mx and t !~ '[<>]' and private.no_c3(t))
$$;
-- Supplier link: https only, a plain host name (letters, digits, dots, dashes; no user@host), no spaces or quotes.
create or replace function private.sel_url_ok(t text)
returns boolean language sql immutable set search_path = '' as $$
  select t is null or (char_length(t) <= 500
    and t ~ '^https://[A-Za-z0-9]([A-Za-z0-9-]*[A-Za-z0-9])?(\.[A-Za-z0-9]([A-Za-z0-9-]*[A-Za-z0-9])?)+(:[0-9]{2,5})?([/?#][^[:space:]<>"''`\\]*)?$')
$$;
create or replace function private.sel_ids_ok(a text[], mx int)
returns boolean language sql immutable set search_path = '' as $$
  select a is not null and cardinality(a) <= mx and not exists (select 1 from unnest(a) x where x is null or x !~ '^[0-9a-f]{32}$')
$$;
create or replace function private.sel_date(v text)
returns date language plpgsql immutable set search_path = '' as $$
begin
  if v is null or v !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}' then return null; end if;
  return left(v, 10)::date;
exception when others then return null;
end $$;
create or replace function private.sel_money(n numeric)
returns text language sql immutable set search_path = '' as $$
  select case when n is null then '' when n < 0 then '-$' || to_char(abs(n), 'FM999,999,999,990.00') else '$' || to_char(n, 'FM999,999,999,990.00') end
$$;
create or replace function private.sel_qty(n numeric)
returns text language sql immutable set search_path = '' as $$
  select case when n = trunc(n) then to_char(n, 'FM999,999,990') else to_char(n, 'FM999,999,990.99') end
$$;
create or replace function private.sel_category_ok(c text)
returns boolean language sql immutable set search_path = '' as $$
  select c in ('tile', 'plumbing', 'appliances', 'paint', 'cabinets', 'lighting', 'hardware', 'flooring', 'countertops', 'other')
$$;

-- ======================================================================================================
-- tables
-- ======================================================================================================
create table if not exists public.selection_terms (
  project_id      uuid primary key references public.projects (id) on delete cascade,
  company_id      uuid not null references public.companies (id) on delete cascade,
  allowance_basis text check (allowance_basis in ('cost', 'cost_fee')),
  markup_pct      numeric(6, 2) check (markup_pct is null or (markup_pct >= 0 and markup_pct <= 100)),
  source_doc      text check (private.sel_txt_ok(source_doc, 200)),
  source_page     text check (private.sel_txt_ok(source_page, 80)),
  updated_by      uuid references auth.users (id) on delete set null,
  updated_at      timestamptz not null default now(),
  check ((allowance_basis is null and markup_pct is null) or (source_doc is not null and source_page is not null))
);
comment on table public.selection_terms is 'DATA-MAP §8ah. Contract allowance basis and overage markup per project, with source. Managers read/write (functions).';

create table if not exists public.selection_allowances (
  id           uuid primary key default gen_random_uuid(),
  company_id   uuid not null references public.companies (id) on delete cascade,
  project_id   uuid not null references public.projects (id) on delete cascade,
  name         text not null check (private.sel_txt_ok(name, 120) and name is not null),
  amount       numeric(12, 2) check (amount is null or (amount >= 0 and amount <= 50000000)),
  source_doc   text check (private.sel_txt_ok(source_doc, 200)),
  source_page  text check (private.sel_txt_ok(source_page, 80)),
  from_note    text check (private.sel_txt_ok(from_note, 200)),   -- "From estimate: <name>, line P05-010" (reference only)
  sort         int not null default 0 check (sort between 0 and 100000),
  created_by   uuid references auth.users (id) on delete set null,
  updated_by   uuid references auth.users (id) on delete set null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  -- Root CLAUDE.md: never invent numbers. An amount must say where it comes from (document + page/section).
  check (amount is null or (source_doc is not null and source_page is not null))
);
create index if not exists selection_allowances_project on public.selection_allowances (project_id);
comment on table public.selection_allowances is 'DATA-MAP §8ah. Contract allowances (amount + source document/page; Needs input without). Money staff read; managers write (functions); clients through selection_portal_list only.';

create table if not exists public.selections (
  id              uuid primary key default gen_random_uuid(),
  company_id      uuid not null references public.companies (id) on delete cascade,
  project_id      uuid not null references public.projects (id) on delete cascade,
  room            text not null check (private.sel_txt_ok(room, 80) and room is not null),
  category        text not null check (private.sel_category_ok(category)),
  title           text not null check (private.sel_txt_ok(title, 120) and title is not null),
  allowance_id    uuid references public.selection_allowances (id),
  needed_by       date check (needed_by is null or needed_by between date '2000-01-01' and date '2100-12-31'),
  phase_id        text check (phase_id is null or phase_id ~ '^[A-Za-z0-9_.~:@+-]{1,200}$'),
  phase_lead_days int check (phase_lead_days is null or phase_lead_days between 0 and 365),
  phase_seen      date,   -- the phase start the office last saw (a moved phase shows "Needed-by changed")
  installed_by    uuid references public.portals (id) on delete set null,   -- a sub portal; null = our crew
  notes           text check (private.sel_txt_ok(notes, 1000)),   -- install notes (field and the installing sub see them)
  shared          boolean not null default false,
  shared_at       timestamptz,
  shared_by       uuid references auth.users (id) on delete set null,
  status          text not null default 'open' check (status in ('open', 'approved')),
  approved_option uuid,
  approved_at     timestamptz,
  sort            int not null default 0 check (sort between 0 and 100000),
  created_by      uuid references auth.users (id) on delete set null,
  updated_by      uuid references auth.users (id) on delete set null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  check ((status = 'approved') = (approved_option is not null)),
  check (status = 'open' or shared)
);
create index if not exists selections_project on public.selections (project_id);
create index if not exists selections_allowance on public.selections (allowance_id);
comment on table public.selections is 'DATA-MAP §8ah. One client decision (room, category, allowance, needed-by, installed by, shared, status). Money staff read; managers write (functions).';

create table if not exists public.selection_options (
  id            uuid primary key default gen_random_uuid(),
  company_id    uuid not null references public.companies (id) on delete cascade,
  selection_id  uuid not null references public.selections (id) on delete cascade,
  name          text not null check (private.sel_txt_ok(name, 160) and name is not null),
  maker         text check (private.sel_txt_ok(maker, 80)),
  model         text check (private.sel_txt_ok(model, 80)),
  finish        text check (private.sel_txt_ok(finish, 80)),
  qty           numeric(10, 2) not null default 1 check (qty > 0 and qty <= 100000),
  unit          text not null default 'ea' check (private.sel_txt_ok(unit, 20) and unit is not null),
  client_price  numeric(12, 2) check (client_price is null or (client_price >= 0 and client_price <= 50000000)),   -- per unit; null = Needs input
  lead_days     int check (lead_days is null or lead_days between 0 and 730),
  supplier      text check (private.sel_txt_ok(supplier, 120)),
  supplier_url  text check (private.sel_url_ok(supplier_url)),
  photo_ids     text[] not null default '{}' check (private.sel_ids_ok(photo_ids, 8)),
  spec_ids      text[] not null default '{}' check (private.sel_ids_ok(spec_ids, 4)),
  notes         text check (private.sel_txt_ok(notes, 1000)),
  withdrawn     boolean not null default false,
  sort          int not null default 0 check (sort between 0 and 100000),
  created_by    uuid references auth.users (id) on delete set null,
  updated_by    uuid references auth.users (id) on delete set null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  check (client_price is null or client_price * qty <= 50000000)
);
create index if not exists selection_options_selection on public.selection_options (selection_id);
alter table public.selections drop constraint if exists selections_approved_option_fkey;
alter table public.selections add constraint selections_approved_option_fkey foreign key (approved_option) references public.selection_options (id);
comment on table public.selection_options is 'DATA-MAP §8ah. Options of a selection with the CLIENT price. Money staff read; managers write (functions). No-price views are built by functions.';

create table if not exists public.selection_option_costs (
  option_id   uuid primary key references public.selection_options (id) on delete cascade,
  company_id  uuid not null references public.companies (id) on delete cascade,
  unit_cost   numeric(12, 2) check (unit_cost is null or (unit_cost >= 0 and unit_cost <= 50000000)),
  markup_pct  numeric(6, 2) check (markup_pct is null or (markup_pct >= 0 and markup_pct <= 500)),
  notes       text check (private.sel_txt_ok(notes, 500)),
  updated_by  uuid references auth.users (id) on delete set null,
  updated_at  timestamptz not null default now()
);
comment on table public.selection_option_costs is 'DATA-MAP §8ah. OUR cost and markup per option. Owner/admin/office only (never field, clients, subs).';

create table if not exists public.selection_approvals (
  id               uuid primary key default gen_random_uuid(),
  seq              bigint generated always as identity,
  company_id       uuid not null references public.companies (id) on delete cascade,
  project_id       uuid not null references public.projects (id) on delete cascade,
  selection_id     uuid not null references public.selections (id),
  option_id        uuid references public.selection_options (id),
  kind             text not null check (kind in ('approve', 'reopen')),
  how              text not null check (how in ('portal', 'office_on_behalf', 'office_reopen')),
  person_id        uuid references auth.users (id) on delete set null,
  person_name      text not null check (char_length(person_name) between 1 and 160),
  at               timestamptz not null default now(),
  note             text check (note is null or char_length(note) between 1 and 500),
  review_text      text not null check (char_length(review_text) between 1 and 2000),
  lang             text not null default 'en' check (lang in ('en', 'es')),
  unit_price       numeric(12, 2) check (unit_price is null or (unit_price >= 0 and unit_price <= 50000000)),
  qty              numeric(10, 2) check (qty is null or (qty > 0 and qty <= 100000)),
  line_total       numeric(14, 2) check (line_total is null or (line_total >= 0 and line_total <= 50000000)),
  allowance_id     uuid,
  allowance_name   text check (allowance_name is null or char_length(allowance_name) <= 120),
  allowance_amount numeric(12, 2) check (allowance_amount is null or (allowance_amount >= 0 and allowance_amount <= 50000000)),
  allowance_used   numeric(16, 2) check (allowance_used is null or (allowance_used >= 0 and allowance_used <= 10000000000)),
  over_under       numeric(16, 2) check (over_under is null or abs(over_under) <= 10000000000),   -- + over, − under, after this approval
  overage          numeric(14, 2) check (overage is null or (overage >= 0 and overage <= 50000000)),  -- new overage this approval caused
  idem_key         text check (idem_key is null or idem_key ~ '^[A-Za-z0-9_-]{8,64}$'),
  check ((kind = 'approve') = (option_id is not null)),
  check (how <> 'office_on_behalf' or note is not null),
  check (how <> 'office_reopen' or note is not null),
  check ((kind = 'approve') = (how in ('portal', 'office_on_behalf')))
);
create unique index if not exists selection_approvals_idem on public.selection_approvals (selection_id, idem_key) where idem_key is not null;
create index if not exists selection_approvals_selection on public.selection_approvals (selection_id, seq);
create index if not exists selection_approvals_project on public.selection_approvals (project_id);
comment on table public.selection_approvals is 'DATA-MAP §8ah. Append-only approval record (who, server time, how, exact text, price, over/under). Written only by selection_approve / selection_reopen.';

create table if not exists public.selection_co_drafts (
  approval_id  uuid primary key references public.selection_approvals (id) on delete cascade,
  company_id   uuid not null references public.companies (id) on delete cascade,
  project_id   uuid not null references public.projects (id) on delete cascade,
  co_doc_id    text check (co_doc_id is null or co_doc_id ~ '^[A-Za-z0-9_.~:@+-]{1,200}$'),
  amount       numeric(14, 2) not null check (amount > 0 and amount <= 50000000),
  made         boolean not null,   -- false: the Hub was still read-only, the office makes the change order by hand
  created_at   timestamptz not null default now()
);
comment on table public.selection_co_drafts is 'DATA-MAP §8ah. The change-order draft an approval made (one per approval). Server-written; managers read.';

create table if not exists public.selection_purchasing (
  selection_id    uuid primary key references public.selections (id) on delete cascade,
  company_id      uuid not null references public.companies (id) on delete cascade,
  status          text not null default 'to_order' check (status in ('to_order', 'ordered', 'delivered')),
  ordered_on      date check (ordered_on is null or ordered_on between date '2000-01-01' and date '2100-12-31'),
  ordered_by      uuid references auth.users (id) on delete set null,
  ordered_by_name text check (ordered_by_name is null or char_length(ordered_by_name) <= 160),
  order_no        text check (private.sel_txt_ok(order_no, 60)),
  delivered_on    date check (delivered_on is null or delivered_on between date '2000-01-01' and date '2100-12-31'),
  updated_by      uuid references auth.users (id) on delete set null,
  updated_at      timestamptz not null default now()
);
comment on table public.selection_purchasing is 'DATA-MAP §8ah. Order list status per approved selection. Money staff read; managers and field+money write (function).';

create table if not exists public.selection_reminders (
  id             uuid primary key default gen_random_uuid(),
  company_id     uuid not null references public.companies (id) on delete cascade,
  project_id     uuid not null references public.projects (id) on delete cascade,
  portal_id      uuid references public.portals (id) on delete set null,
  selection_ids  uuid[] not null check (cardinality(selection_ids) between 1 and 200),
  due_count      int not null check (due_count between 1 and 200),
  sent_by        uuid references auth.users (id) on delete set null,
  sent_by_name   text not null check (char_length(sent_by_name) between 1 and 160),
  sent_at        timestamptz not null default now(),
  note           text check (private.sel_txt_ok(note, 300))
);
create index if not exists selection_reminders_project on public.selection_reminders (project_id, sent_at);
comment on table public.selection_reminders is 'DATA-MAP §8ah. Append-only log of the office''s "Send reminder" (an in-portal notice; nothing automatic). Managers read; the client sees its own latest notice.';

-- ---------- RLS: reads only, by role; no direct writes for anyone ----------
alter table public.selection_terms enable row level security;
alter table public.selection_allowances enable row level security;
alter table public.selections enable row level security;
alter table public.selection_options enable row level security;
alter table public.selection_option_costs enable row level security;
alter table public.selection_approvals enable row level security;
alter table public.selection_co_drafts enable row level security;
alter table public.selection_purchasing enable row level security;
alter table public.selection_reminders enable row level security;
revoke all on public.selection_terms, public.selection_allowances, public.selections, public.selection_options,
  public.selection_option_costs, public.selection_approvals, public.selection_co_drafts, public.selection_purchasing,
  public.selection_reminders from public, anon, authenticated;
grant select on public.selection_terms, public.selection_allowances, public.selections, public.selection_options,
  public.selection_option_costs, public.selection_approvals, public.selection_co_drafts, public.selection_purchasing,
  public.selection_reminders to authenticated;
drop policy if exists selection_terms_read on public.selection_terms;
create policy selection_terms_read on public.selection_terms for select to authenticated using (private.can_money(company_id));
drop policy if exists selection_allowances_read on public.selection_allowances;
create policy selection_allowances_read on public.selection_allowances for select to authenticated using (private.can_money(company_id));
drop policy if exists selections_read on public.selections;
create policy selections_read on public.selections for select to authenticated using (private.can_money(company_id));
drop policy if exists selection_options_read on public.selection_options;
create policy selection_options_read on public.selection_options for select to authenticated using (private.can_money(company_id));
-- answer 7: our cost and markup are owner / admin / office only (not field with the money switch)
drop policy if exists selection_option_costs_read on public.selection_option_costs;
create policy selection_option_costs_read on public.selection_option_costs for select to authenticated using (private.is_manager(company_id));
drop policy if exists selection_approvals_read on public.selection_approvals;
create policy selection_approvals_read on public.selection_approvals for select to authenticated using (private.can_money(company_id));
drop policy if exists selection_co_drafts_read on public.selection_co_drafts;
create policy selection_co_drafts_read on public.selection_co_drafts for select to authenticated using (private.is_manager(company_id));
drop policy if exists selection_purchasing_read on public.selection_purchasing;
create policy selection_purchasing_read on public.selection_purchasing for select to authenticated using (private.can_money(company_id));
drop policy if exists selection_reminders_read on public.selection_reminders;
create policy selection_reminders_read on public.selection_reminders for select to authenticated using (private.is_manager(company_id));

-- ---------- append-only records: no update ever; delete only when their project (or company) is being deleted ----------
create or replace function private.sel_append_only()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then
    raise exception 'This record can''t be changed (it is the dated record of what happened).' using errcode = '42501';
  end if;
  if exists (select 1 from public.projects p where p.id = old.project_id) then
    raise exception 'This record can''t be deleted (it is the dated record of what happened).' using errcode = '42501';
  end if;
  return old;
end $$;
drop trigger if exists selection_approvals_append_only on public.selection_approvals;
create trigger selection_approvals_append_only before update or delete on public.selection_approvals
  for each row execute function private.sel_append_only();
drop trigger if exists selection_reminders_append_only on public.selection_reminders;
create trigger selection_reminders_append_only before update or delete on public.selection_reminders
  for each row execute function private.sel_append_only();

-- ======================================================================================================
-- shared pieces
-- ======================================================================================================
-- A staff member's project by its Hub reference (managers and money people; field for the no-price view).
create or replace function private.sel_project(p_company uuid, p_ref text)
returns public.projects language plpgsql stable security definer set search_path = '' as $$
declare p public.projects;
begin
  if p_ref is null or p_ref !~ '^[A-Za-z0-9_.~:@+-]{1,200}$' then raise exception 'Choose a project' using errcode = '22023'; end if;
  select * into p from public.projects where company_id = p_company and hub_ref = p_ref;
  if p.id is null then raise exception 'Choose a project' using errcode = '22023'; end if;
  return p;
end $$;

create or replace function private.sel_me_name()
returns text language sql stable security definer set search_path = '' as $$
  select coalesce((select coalesce(nullif(btrim(full_name), ''), split_part(email, '@', 1)) from public.profiles where id = (select auth.uid())), 'Someone')
$$;

-- The phase start a selection is linked to (Hub record projects/<ref>/phases/<id>, field "start").
create or replace function private.sel_phase_start(s public.selections)
returns date language sql stable security definer set search_path = '' as $$
  select private.sel_date(d.data->>'start') from public.hub_docs d join public.projects p on p.id = s.project_id
   where s.phase_id is not null and d.company_id = s.company_id and d.path = 'projects/' || p.hub_ref || '/phases/' || s.phase_id
$$;
create or replace function private.sel_needed(s public.selections)
returns date language sql stable security definer set search_path = '' as $$
  select coalesce(case when s.phase_id is not null then private.sel_phase_start(s) - coalesce(s.phase_lead_days, 0) end, s.needed_by)
$$;

-- The line total of a selection's current approval (the latest approval row while it is approved).
create or replace function private.sel_line(p_sel uuid)
returns numeric language sql stable security definer set search_path = '' as $$
  select a.line_total from public.selection_approvals a join public.selections s on s.id = a.selection_id
   where a.selection_id = p_sel and s.status = 'approved' and a.kind = 'approve'
   order by a.seq desc limit 1
$$;
-- Used so far of an allowance (approved selections), optionally leaving one selection out.
create or replace function private.sel_used(p_allowance uuid, p_except uuid)
returns numeric language sql stable security definer set search_path = '' as $$
  select coalesce(sum(private.sel_line(s.id)), 0) from public.selections s
   where s.allowance_id = p_allowance and s.status = 'approved' and s.id is distinct from p_except
$$;
-- "Needs input": no amount (and so no source) yet.
create or replace function private.sel_alloc_set(a public.selection_allowances)
returns boolean language sql immutable set search_path = '' as $$
  select a.amount is not null and a.source_doc is not null and a.source_page is not null
$$;

-- Option letters A, B, C, D… in the office's order.
create or replace function private.sel_letter(p_opt uuid)
returns text language sql stable security definer set search_path = '' as $$
  select chr(64 + least(26, x.n::int)) from (
    select o.id, row_number() over (order by o.sort, o.created_at, o.id) n from public.selection_options o
     where o.selection_id = (select selection_id from public.selection_options where id = p_opt)) x where x.id = p_opt
$$;

-- The exact words of the review screen (the client sees these before pressing Approve; the record keeps them).
create or replace function private.sel_review_text(p_sel uuid, p_opt uuid, p_lang text)
returns text language plpgsql stable security definer set search_path = '' as $$
declare s public.selections; o public.selection_options; a public.selection_allowances; co text; line numeric; used numeric; after_ numeric;
        what text; es boolean := p_lang = 'es'; t text;
begin
  select * into s from public.selections where id = p_sel;
  select * into o from public.selection_options where id = p_opt and selection_id = p_sel;
  if s.id is null or o.id is null or o.client_price is null then return null; end if;
  select name into co from public.companies where id = s.company_id;
  line := round(o.qty * o.client_price, 2);
  what := concat_ws(', ', o.name, nullif(concat_ws(' ', o.maker, o.model), ''), o.finish);
  t := case when es then 'Apruebo la Opción ' else 'I approve Option ' end || private.sel_letter(o.id) || ': ' || what || ', '
       || private.sel_qty(o.qty) || ' ' || o.unit || ' × ' || private.sel_money(o.client_price) || ' = ' || private.sel_money(line) || '.';
  if s.allowance_id is null then
    t := t || case when es then ' Esta selección no tiene asignación (es una mejora): el precio completo se agregará con una orden de cambio que '
                                || co || ' le enviará para firmar.'
                   else ' This choice has no allowance (it is an upgrade): the full price will be added by change order, which '
                                || co || ' will send you to sign.' end;
    return t;
  end if;
  select * into a from public.selection_allowances where id = s.allowance_id;
  if not private.sel_alloc_set(a) then return null; end if;
  used := private.sel_used(a.id, s.id);
  after_ := used + line;
  if after_ > a.amount then
    t := t || case when es then ' Esto es ' || private.sel_money(after_ - greatest(a.amount, used)) || ' más que la asignación "' || a.name || '" ('
                                || private.sel_money(a.amount) || '). El excedente se agregará con una orden de cambio que ' || co || ' le enviará para firmar.'
                   else ' This is ' || private.sel_money(after_ - greatest(a.amount, used)) || ' over the "' || a.name || '" allowance ('
                                || private.sel_money(a.amount) || '). The overage will be added by change order, which ' || co || ' will send you to sign.' end;
  else
    t := t || case when es then ' Quedan ' || private.sel_money(a.amount - after_) || ' de la asignación "' || a.name || '" (' || private.sel_money(a.amount) || ').'
                   else ' This leaves ' || private.sel_money(a.amount - after_) || ' of the "' || a.name || '" allowance (' || private.sel_money(a.amount) || ').' end;
  end if;
  return t;
end $$;

-- ---------- one option as JSON ----------
-- price: client price and totals; cost: our cost and markup (owner / admin / office only)
create or replace function private.sel_opt_json(o public.selection_options, p_price boolean, p_cost boolean)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_strip_nulls(jsonb_build_object(
    'id', o.id, 'letter', private.sel_letter(o.id), 'name', o.name, 'maker', o.maker, 'model', o.model, 'finish', o.finish,
    'qty', o.qty, 'unit', o.unit, 'leadDays', o.lead_days, 'supplier', o.supplier, 'supplierUrl', o.supplier_url,
    'photos', to_jsonb(o.photo_ids), 'specs', to_jsonb(o.spec_ids), 'notes', o.notes, 'withdrawn', o.withdrawn,
    'price', case when p_price then o.client_price end,
    'total', case when p_price and o.client_price is not null then round(o.qty * o.client_price, 2) end,
    'needsPrice', case when p_price and o.client_price is null then true end,
    'cost', case when p_cost then (select jsonb_strip_nulls(jsonb_build_object('unitCost', c.unit_cost, 'markupPct', c.markup_pct, 'notes', c.notes))
                                      from public.selection_option_costs c where c.option_id = o.id) end))
$$;
-- The no-price whitelist (field without the money switch, the installing sub, an architect): what was chosen and how
-- to install it. Never a price, cost, allowance, over/under, supplier or option notes.
create or replace function private.sel_noprice_json(s public.selections)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_strip_nulls(jsonb_build_object(
    'id', s.id, 'room', s.room, 'category', s.category, 'title', s.title, 'neededBy', private.sel_needed(s), 'notes', s.notes,
    'state', coalesce((select pu.status from public.selection_purchasing pu where pu.selection_id = s.id), 'to_order'),
    'deliveredOn', (select pu.delivered_on from public.selection_purchasing pu where pu.selection_id = s.id),
    'installedBy', case when s.installed_by is null then null else (select coalesce(nullif(btrim(coalesce(c.org, '')), ''), c.name)
                     from public.portals po join public.contacts c on c.id = po.contact_id where po.id = s.installed_by) end,
    'option', (select jsonb_strip_nulls(jsonb_build_object('name', o.name, 'maker', o.maker, 'model', o.model, 'finish', o.finish,
                        'qty', o.qty, 'unit', o.unit, 'photos', to_jsonb(o.photo_ids), 'specs', to_jsonb(o.spec_ids)))
                 from public.selection_options o where o.id = s.approved_option)))
$$;

-- Allowances with used / over-under (staff: with source and Needs input; clients: set ones only, no source).
create or replace function private.sel_allowances_json(p_project uuid, p_staff boolean)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
           'id', a.id, 'name', a.name, 'amount', a.amount, 'used', private.sel_used(a.id, null),
           'over', case when a.amount is not null then private.sel_used(a.id, null) - a.amount end,
           'needsInput', case when p_staff and not private.sel_alloc_set(a) then true end,
           'sourceDoc', case when p_staff then a.source_doc end, 'sourcePage', case when p_staff then a.source_page end,
           'fromNote', case when p_staff then a.from_note end,
           'count', (select count(*) from public.selections s where s.allowance_id = a.id and (p_staff or s.shared))))
           order by a.sort, a.name, a.id), '[]'::jsonb)
    from public.selection_allowances a
   where a.project_id = p_project and (p_staff or private.sel_alloc_set(a))
$$;

-- ======================================================================================================
-- staff reads
-- ======================================================================================================
-- Everything for the Hub's Selections tab. Money people (owner / admin / office, field with the money switch): the
-- full view with client prices; our cost and markup only for owner / admin / office. Field without the switch: the
-- no-price view of approved selections. Anyone else: refused.
create or replace function public.selection_hub_list(p_company uuid, p_ref text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare p public.projects; mgr boolean; money boolean;
begin
  if p_company is null or not private.is_staff(p_company) then raise exception 'Not allowed' using errcode = '42501'; end if;
  p := private.sel_project(p_company, p_ref);
  mgr := private.is_manager(p_company); money := private.can_money(p_company);
  if not money then
    return jsonb_build_object('mode', 'field', 'selections', coalesce((select jsonb_agg(private.sel_noprice_json(s) order by s.room, s.sort, s.title, s.id)
      from public.selections s where s.project_id = p.id and s.status = 'approved'), '[]'::jsonb));
  end if;
  return jsonb_build_object(
    'mode', 'full', 'manager', mgr, 'today', (now() at time zone 'America/Denver')::date,
    'terms', (select jsonb_strip_nulls(jsonb_build_object('basis', t.allowance_basis, 'markupPct', t.markup_pct, 'sourceDoc', t.source_doc, 'sourcePage', t.source_page))
                from public.selection_terms t where t.project_id = p.id),
    'allowances', private.sel_allowances_json(p.id, true),
    'selections', coalesce((select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
        'id', s.id, 'room', s.room, 'category', s.category, 'title', s.title, 'allowanceId', s.allowance_id,
        'neededBy', private.sel_needed(s), 'neededFixed', s.needed_by, 'phaseId', s.phase_id, 'leadDays', s.phase_lead_days,
        'neededChanged', case when s.phase_id is not null and s.phase_seen is distinct from private.sel_phase_start(s) then true end,
        'installedBy', s.installed_by, 'notes', s.notes, 'shared', s.shared, 'sharedAt', s.shared_at, 'status', s.status,
        'approvedOption', s.approved_option, 'approvedAt', s.approved_at,
        'usedOther', case when s.allowance_id is not null then private.sel_used(s.allowance_id, s.id) end,
        'options', coalesce((select jsonb_agg(private.sel_opt_json(o, true, mgr) order by o.sort, o.created_at, o.id)
                               from public.selection_options o where o.selection_id = s.id), '[]'::jsonb),
        'record', coalesce((select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
                     'id', a.id, 'kind', a.kind, 'how', a.how, 'by', a.person_name, 'at', a.at, 'note', a.note, 'text', a.review_text,
                     'total', a.line_total, 'overUnder', a.over_under, 'overage', a.overage,
                     'co', case when mgr then (select jsonb_build_object('doc', d.co_doc_id, 'amount', d.amount, 'made', d.made)
                                                 from public.selection_co_drafts d where d.approval_id = a.id) end)) order by a.seq)
                     from public.selection_approvals a where a.selection_id = s.id), '[]'::jsonb),
        'purchase', (select jsonb_strip_nulls(jsonb_build_object('status', pu.status, 'orderedOn', pu.ordered_on, 'orderedBy', pu.ordered_by_name,
                       'orderNo', pu.order_no, 'deliveredOn', pu.delivered_on,
                       'orderBy', private.sel_needed(s) - coalesce((select o.lead_days from public.selection_options o where o.id = s.approved_option), 0)))
                       from public.selection_purchasing pu where pu.selection_id = s.id)))
        order by s.room, s.sort, s.title, s.id) from public.selections s where s.project_id = p.id), '[]'::jsonb),
    -- "Installed by": the subs with a portal on this project (EAS Framing can't be a portal: it is our crew, 0024)
    'subs', coalesce((select jsonb_agg(jsonb_build_object('id', po.id, 'name', coalesce(nullif(btrim(coalesce(c.org, '')), ''), c.name)) order by lower(coalesce(c.org, c.name)))
               from public.portals po join public.contacts c on c.id = po.contact_id and c.kind = 'sub'
               join public.portal_projects pp on pp.portal_id = po.id and pp.project_id = p.id), '[]'::jsonb),
    -- clients on this project's portals (for "Send reminder"), with how many shared, open selections are due within 14 days
    'clients', case when mgr then coalesce((select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id', po.id, 'name', c.name,
                 'people', (select count(*) from public.portal_users u where u.portal_id = po.id),
                 'lastReminder', (select max(r.sent_at) from public.selection_reminders r where r.portal_id = po.id and r.project_id = p.id))) order by lower(c.name))
               from public.portals po join public.contacts c on c.id = po.contact_id and c.kind = 'client'
               join public.portal_projects pp on pp.portal_id = po.id and pp.project_id = p.id), '[]'::jsonb) end,
    'phases', coalesce((select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id', d.doc_id, 'name', left(coalesce(d.data->>'name', ''), 120),
                 'start', private.sel_date(d.data->>'start'))) order by private.sel_date(d.data->>'start') nulls last, d.doc_id)
               from public.hub_docs d where d.company_id = p_company and d.parent = 'projects/' || p.hub_ref || '/phases'), '[]'::jsonb),
    'reminders', case when mgr then coalesce((select jsonb_agg(jsonb_build_object('at', r.sent_at, 'by', r.sent_by_name, 'count', r.due_count,
                 'to', (select c.name from public.portals po join public.contacts c on c.id = po.contact_id where po.id = r.portal_id)) order by r.sent_at desc)
               from (select * from public.selection_reminders r0 where r0.project_id = p.id order by r0.sent_at desc limit 20) r), '[]'::jsonb) end);
end $$;

-- Due soon across every job (office dashboard): shared, open selections due within 14 days or overdue.
create or replace function public.selection_due(p_company uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare today date := (now() at time zone 'America/Denver')::date;
begin
  if p_company is null or not private.can_money(p_company) then raise exception 'Not allowed' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(x.j order by x.d, x.t) from (
    select private.sel_needed(s) d, s.title t, jsonb_build_object('id', s.id, 'project', p.hub_ref, 'projectName', p.name, 'room', s.room,
             'title', s.title, 'neededBy', private.sel_needed(s), 'overdue', private.sel_needed(s) < today) j
      from public.selections s join public.projects p on p.id = s.project_id
     where s.company_id = p_company and s.shared and s.status = 'open'
       and private.sel_needed(s) is not null and private.sel_needed(s) <= today + 14) x), '[]'::jsonb);
end $$;

-- The estimate's ALLOWANCE lines of this project (a starting list for the office; answer 1: the contract sets the amount).
create or replace function public.selection_estimate_lines(p_company uuid, p_ref text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if p_company is null or not private.is_manager(p_company) then raise exception 'Not allowed' using errcode = '42501'; end if;
  perform private.sel_project(p_company, p_ref);
  return coalesce((select jsonb_agg(jsonb_build_object('estimate', t.name, 'line', l.line_id, 'description', left(l.description, 120),
             'estimateAmount', round(l.total_cents / 100.0, 2)) order by t.name, l.sort, l.line_id)
      from public.takeoffs t join public.takeoff_lines l on l.takeoff_id = t.id and l.company_id = t.company_id
     where t.company_id = p_company and t.project_ref = p_ref and t.status <> 'archived' and l.basis = 'allowance' and l.removed_reason is null), '[]'::jsonb);
end $$;

-- ======================================================================================================
-- office writes (owner / admin / office; answer 3)
-- ======================================================================================================
create or replace function private.sel_mgr_project(p_company uuid, p_ref text)
returns public.projects language plpgsql stable security definer set search_path = '' as $$
begin
  if p_company is null or not private.is_manager(p_company) then raise exception 'Not allowed' using errcode = '42501'; end if;
  return private.sel_project(p_company, p_ref);
end $$;
create or replace function private.sel_mgr_selection(p_id uuid)
returns public.selections language plpgsql volatile security definer set search_path = '' as $$
declare s public.selections;
begin
  select * into s from public.selections where id = p_id for update;
  if s.id is null or not private.is_manager(s.company_id) then raise exception 'Not allowed' using errcode = '42501'; end if;
  return s;
end $$;

-- Contract terms for allowances and overage markup (answer 2): with the document + page, or cleared (Needs input).
create or replace function public.selection_terms_save(p_company uuid, p_ref text, p_basis text, p_markup numeric, p_doc text, p_page text)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare p public.projects := private.sel_mgr_project(p_company, p_ref);
begin
  p_doc := nullif(btrim(coalesce(p_doc, '')), ''); p_page := nullif(btrim(coalesce(p_page, '')), ''); p_basis := nullif(p_basis, '');
  if (p_basis is not null or p_markup is not null) and (p_doc is null or p_page is null) then
    raise exception 'Say where the terms come from: the contract document and page.' using errcode = '22023';
  end if;
  insert into public.selection_terms (project_id, company_id, allowance_basis, markup_pct, source_doc, source_page, updated_by, updated_at)
  values (p.id, p_company, p_basis, p_markup, p_doc, p_page, (select auth.uid()), now())
  on conflict (project_id) do update set allowance_basis = excluded.allowance_basis, markup_pct = excluded.markup_pct,
    source_doc = excluded.source_doc, source_page = excluded.source_page, updated_by = excluded.updated_by, updated_at = now();
end $$;

-- An allowance (new: p_id null). An amount needs the document and page it comes from; no amount = Needs input.
create or replace function public.selection_allowance_save(p_company uuid, p_ref text, p_id uuid, p_name text, p_amount numeric,
                                                           p_doc text, p_page text, p_from text default null)
returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare p public.projects := private.sel_mgr_project(p_company, p_ref); v uuid;
begin
  p_name := btrim(coalesce(p_name, '')); p_doc := nullif(btrim(coalesce(p_doc, '')), ''); p_page := nullif(btrim(coalesce(p_page, '')), '');
  if p_name = '' then raise exception 'Give the allowance a name' using errcode = '22023'; end if;
  if p_amount is not null and (p_doc is null or p_page is null) then
    raise exception 'Say where the amount comes from: the contract (or accepted estimate) and the page or section.' using errcode = '22023';
  end if;
  if p_id is null then
    if (select count(*) from public.selection_allowances where project_id = p.id) >= 100 then raise exception 'Too many allowances (100 per project)' using errcode = '54000'; end if;
    insert into public.selection_allowances (company_id, project_id, name, amount, source_doc, source_page, from_note, sort, created_by, updated_by)
    values (p_company, p.id, p_name, p_amount, p_doc, p_page, nullif(btrim(coalesce(p_from, '')), ''),
            (select count(*) from public.selection_allowances where project_id = p.id), (select auth.uid()), (select auth.uid()))
    returning id into v;
    return v;
  end if;
  update public.selection_allowances set name = p_name, amount = p_amount, source_doc = p_doc, source_page = p_page,
         updated_by = (select auth.uid()), updated_at = now()
   where id = p_id and project_id = p.id returning id into v;
  if v is null then raise exception 'That allowance isn''t on this project' using errcode = '22023'; end if;
  return v;
end $$;

create or replace function public.selection_allowance_delete(p_company uuid, p_ref text, p_id uuid)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare p public.projects := private.sel_mgr_project(p_company, p_ref);
begin
  if exists (select 1 from public.selections where allowance_id = p_id) then
    raise exception 'Selections still count against this allowance: move them first.' using errcode = '22023';
  end if;
  delete from public.selection_allowances where id = p_id and project_id = p.id;
end $$;

-- A selection (new: p_id null). p_data: {room, category, title, allowanceId, neededBy, phaseId, leadDays, installedBy, notes}.
create or replace function public.selection_save(p_company uuid, p_ref text, p_id uuid, p_data jsonb)
returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare p public.projects := private.sel_mgr_project(p_company, p_ref); s public.selections; v uuid;
        v_alloc uuid; v_inst uuid; v_phase text; v_need date; v_lead int; k text;
begin
  if p_data is null or jsonb_typeof(p_data) <> 'object' then raise exception 'Send the selection' using errcode = '22023'; end if;
  for k in select jsonb_object_keys(p_data) loop
    if k not in ('room', 'category', 'title', 'allowanceId', 'neededBy', 'phaseId', 'leadDays', 'installedBy', 'notes') then
      raise exception 'Unknown field: %', left(k, 40) using errcode = '22023';
    end if;
  end loop;
  begin
    v_alloc := nullif(p_data->>'allowanceId', '')::uuid; v_inst := nullif(p_data->>'installedBy', '')::uuid;
    v_need := nullif(p_data->>'neededBy', '')::date; v_lead := nullif(p_data->>'leadDays', '')::int;
  exception when others then raise exception 'Check the allowance, date, lead time and installer' using errcode = '22023';
  end;
  v_phase := nullif(p_data->>'phaseId', '');
  if v_alloc is not null and not exists (select 1 from public.selection_allowances where id = v_alloc and project_id = p.id) then
    raise exception 'Choose an allowance of this project' using errcode = '22023';
  end if;
  -- installed by: our crew (empty) or a SUB portal on this project (never a client or another company's portal)
  if v_inst is not null and not exists (select 1 from public.portals po join public.contacts c on c.id = po.contact_id and c.kind = 'sub'
                                          join public.portal_projects pp on pp.portal_id = po.id and pp.project_id = p.id
                                         where po.id = v_inst and po.company_id = p_company) then
    raise exception 'Choose a sub with a portal on this project (or our crew)' using errcode = '22023';
  end if;
  if v_phase is not null and not exists (select 1 from public.hub_docs d where d.company_id = p_company and d.path = 'projects/' || p.hub_ref || '/phases/' || v_phase) then
    raise exception 'Choose a phase of this project''s schedule' using errcode = '22023';
  end if;
  if p_id is not null then
    s := private.sel_mgr_selection(p_id);
    if s.project_id <> p.id then raise exception 'That selection isn''t on this project' using errcode = '22023'; end if;
    if s.status = 'approved' and s.allowance_id is distinct from v_alloc then
      raise exception 'This selection is approved: reopen it before moving it to another allowance.' using errcode = '22023';
    end if;
    update public.selections set room = btrim(coalesce(p_data->>'room', '')), category = p_data->>'category', title = btrim(coalesce(p_data->>'title', '')),
           allowance_id = v_alloc, needed_by = v_need, phase_id = v_phase, phase_lead_days = v_lead, installed_by = v_inst,
           notes = nullif(btrim(coalesce(p_data->>'notes', '')), ''), updated_by = (select auth.uid()), updated_at = now()
     where id = p_id returning * into s;
    update public.selections set phase_seen = private.sel_phase_start(s) where id = p_id;
    return p_id;
  end if;
  if (select count(*) from public.selections where project_id = p.id) >= 500 then raise exception 'Too many selections (500 per project)' using errcode = '54000'; end if;
  insert into public.selections (company_id, project_id, room, category, title, allowance_id, needed_by, phase_id, phase_lead_days,
                                 installed_by, notes, sort, created_by, updated_by)
  values (p_company, p.id, btrim(coalesce(p_data->>'room', '')), p_data->>'category', btrim(coalesce(p_data->>'title', '')), v_alloc, v_need, v_phase, v_lead,
          v_inst, nullif(btrim(coalesce(p_data->>'notes', '')), ''), (select count(*) from public.selections where project_id = p.id), (select auth.uid()), (select auth.uid()))
  returning * into s;
  update public.selections set phase_seen = private.sel_phase_start(s) where id = s.id;
  return s.id;
end $$;

-- "Needed-by changed" seen: the office acknowledges the moved phase.
create or replace function public.selection_needed_ok(p_id uuid)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare s public.selections := private.sel_mgr_selection(p_id);
begin
  update public.selections set phase_seen = private.sel_phase_start(s) where id = p_id;
end $$;

create or replace function public.selection_delete(p_id uuid)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare s public.selections := private.sel_mgr_selection(p_id);
begin
  if exists (select 1 from public.selection_approvals where selection_id = p_id) then
    raise exception 'This selection has an approval record, which is kept: it can''t be deleted.' using errcode = '22023';
  end if;
  delete from public.selections where id = p_id;
end $$;

-- An option (new: p_id null). p_data: {name, maker, model, finish, qty, unit, price, leadDays, supplier, supplierUrl,
-- photos: [file ids], specs: [file ids], notes, withdrawn}. The approved option's name, qty and price are locked.
create or replace function public.selection_option_save(p_selection uuid, p_id uuid, p_data jsonb)
returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare s public.selections := private.sel_mgr_selection(p_selection); o public.selection_options; v uuid; k text;
        v_qty numeric; v_price numeric; v_lead int; v_ph text[]; v_sp text[]; v_url text;
begin
  if p_data is null or jsonb_typeof(p_data) <> 'object' then raise exception 'Send the option' using errcode = '22023'; end if;
  for k in select jsonb_object_keys(p_data) loop
    if k not in ('name', 'maker', 'model', 'finish', 'qty', 'unit', 'price', 'leadDays', 'supplier', 'supplierUrl', 'photos', 'specs', 'notes', 'withdrawn') then
      raise exception 'Unknown field: %', left(k, 40) using errcode = '22023';
    end if;
  end loop;
  begin
    v_qty := coalesce(nullif(p_data->>'qty', '')::numeric, 1);
    v_price := nullif(p_data->>'price', '')::numeric;
    v_lead := nullif(p_data->>'leadDays', '')::int;
  exception when others then raise exception 'Quantity, price and lead time must be numbers' using errcode = '22023';
  end;
  if v_price is not null and (v_price <> v_price or v_price < 0 or v_price > 50000000) then
    raise exception 'Price must be between $0 and $50,000,000' using errcode = '22023';
  end if;
  if v_qty <> v_qty or v_qty <= 0 or v_qty > 100000 then raise exception 'Quantity must be more than 0' using errcode = '22023'; end if;
  v_ph := case when jsonb_typeof(p_data->'photos') = 'array' then array(select jsonb_array_elements_text(p_data->'photos')) else '{}' end;
  v_sp := case when jsonb_typeof(p_data->'specs') = 'array' then array(select jsonb_array_elements_text(p_data->'specs')) else '{}' end;
  if not private.sel_ids_ok(v_ph, 8) or not private.sel_ids_ok(v_sp, 4) then raise exception 'Up to 8 photos and 4 spec sheets' using errcode = '22023'; end if;
  -- files: stored Hub files of this company, photos are pictures, spec sheets are PDFs or pictures
  if exists (select 1 from unnest(v_ph) x where not exists (select 1 from public.hub_files f where f.company_id = s.company_id and f.id = x and f.stored
                                                             and f.content_type like 'image/%' and f.content_type <> 'image/svg+xml'))
     or exists (select 1 from unnest(v_sp) x where not exists (select 1 from public.hub_files f where f.company_id = s.company_id and f.id = x and f.stored
                                                             and (f.content_type = 'application/pdf' or (f.content_type like 'image/%' and f.content_type <> 'image/svg+xml')))) then
    raise exception 'Add photos (pictures) and spec sheets (PDF or picture) uploaded to this company' using errcode = '22023';
  end if;
  v_url := nullif(btrim(coalesce(p_data->>'supplierUrl', '')), '');
  if not private.sel_url_ok(v_url) then raise exception 'The supplier link must start with https:// (500 characters at most)' using errcode = '22023'; end if;
  if p_id is not null then
    select * into o from public.selection_options where id = p_id and selection_id = p_selection;
    if o.id is null then raise exception 'That option isn''t on this selection' using errcode = '22023'; end if;
    if s.approved_option = p_id and (o.name is distinct from btrim(coalesce(p_data->>'name', '')) or o.qty <> v_qty
                                     or o.client_price is distinct from v_price or coalesce((p_data->>'withdrawn')::boolean, false)) then
      raise exception 'This option is approved: its name, quantity and price are part of the record. Reopen it first.' using errcode = '22023';
    end if;
    update public.selection_options set name = btrim(coalesce(p_data->>'name', '')), maker = nullif(btrim(coalesce(p_data->>'maker', '')), ''),
           model = nullif(btrim(coalesce(p_data->>'model', '')), ''), finish = nullif(btrim(coalesce(p_data->>'finish', '')), ''),
           qty = v_qty, unit = coalesce(nullif(btrim(coalesce(p_data->>'unit', '')), ''), 'ea'), client_price = v_price, lead_days = v_lead,
           supplier = nullif(btrim(coalesce(p_data->>'supplier', '')), ''), supplier_url = v_url, photo_ids = v_ph, spec_ids = v_sp,
           notes = nullif(btrim(coalesce(p_data->>'notes', '')), ''), withdrawn = coalesce((p_data->>'withdrawn')::boolean, false),
           updated_by = (select auth.uid()), updated_at = now()
     where id = p_id;
    return p_id;
  end if;
  if (select count(*) from public.selection_options where selection_id = p_selection) >= 8 then raise exception 'Up to 8 options per selection' using errcode = '54000'; end if;
  insert into public.selection_options (company_id, selection_id, name, maker, model, finish, qty, unit, client_price, lead_days, supplier, supplier_url,
                                        photo_ids, spec_ids, notes, withdrawn, sort, created_by, updated_by)
  values (s.company_id, p_selection, btrim(coalesce(p_data->>'name', '')), nullif(btrim(coalesce(p_data->>'maker', '')), ''),
          nullif(btrim(coalesce(p_data->>'model', '')), ''), nullif(btrim(coalesce(p_data->>'finish', '')), ''), v_qty,
          coalesce(nullif(btrim(coalesce(p_data->>'unit', '')), ''), 'ea'), v_price, v_lead, nullif(btrim(coalesce(p_data->>'supplier', '')), ''), v_url,
          v_ph, v_sp, nullif(btrim(coalesce(p_data->>'notes', '')), ''), coalesce((p_data->>'withdrawn')::boolean, false),
          (select count(*) from public.selection_options where selection_id = p_selection), (select auth.uid()), (select auth.uid()))
  returning id into v;
  return v;
end $$;

create or replace function public.selection_option_delete(p_id uuid)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare v_sel uuid;
begin
  select selection_id into v_sel from public.selection_options where id = p_id;
  if v_sel is null then raise exception 'Not allowed' using errcode = '42501'; end if;
  perform private.sel_mgr_selection(v_sel);
  if exists (select 1 from public.selection_approvals where option_id = p_id) then
    raise exception 'This option is in an approval record, which is kept: withdraw it instead.' using errcode = '22023';
  end if;
  delete from public.selection_options where id = p_id;
end $$;

-- Our cost and markup for one option (owner / admin / office; a separate table nobody else can read).
create or replace function public.selection_option_cost_save(p_option uuid, p_unit_cost numeric, p_markup numeric, p_notes text)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare o public.selection_options;
begin
  select * into o from public.selection_options where id = p_option;
  if o.id is null or not private.is_manager(o.company_id) then raise exception 'Not allowed' using errcode = '42501'; end if;
  if (p_unit_cost is not null and (p_unit_cost <> p_unit_cost or p_unit_cost < 0 or p_unit_cost > 50000000))
     or (p_markup is not null and (p_markup <> p_markup or p_markup < 0 or p_markup > 500)) then
    raise exception 'Cost must be $0 to $50,000,000 and markup 0 to 500 %%' using errcode = '22023';
  end if;
  insert into public.selection_option_costs (option_id, company_id, unit_cost, markup_pct, notes, updated_by, updated_at)
  values (p_option, o.company_id, p_unit_cost, p_markup, nullif(btrim(coalesce(p_notes, '')), ''), (select auth.uid()), now())
  on conflict (option_id) do update set unit_cost = excluded.unit_cost, markup_pct = excluded.markup_pct, notes = excluded.notes,
    updated_by = excluded.updated_by, updated_at = now();
end $$;

-- Share with the client (or recall: only while nothing is approved). Only owner / admin / office (answer 3).
create or replace function public.selection_share(p_id uuid, p_on boolean)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare s public.selections := private.sel_mgr_selection(p_id); a public.selection_allowances;
begin
  if coalesce(p_on, false) then
    if s.allowance_id is not null then
      select * into a from public.selection_allowances where id = s.allowance_id;
      if not private.sel_alloc_set(a) then
        raise exception 'Its allowance still needs input (amount and where it comes from): fill it in before sharing.' using errcode = '22023';
      end if;
    end if;
    if not exists (select 1 from public.selection_options o where o.selection_id = p_id and not o.withdrawn and o.client_price is not null) then
      raise exception 'Add at least one option with a price before sharing.' using errcode = '22023';
    end if;
    update public.selections set shared = true, shared_at = coalesce(shared_at, now()), shared_by = (select auth.uid()), updated_at = now() where id = p_id;
  else
    if s.status = 'approved' then raise exception 'It is approved: reopen it first.' using errcode = '22023'; end if;
    update public.selections set shared = false, shared_at = null, updated_at = now() where id = p_id;
  end if;
end $$;

-- "Copy from another project": rooms, categories, names and options WITHOUT prices or allowances, not shared.
create or replace function public.selection_copy_from(p_company uuid, p_from_ref text, p_to_ref text)
returns integer language plpgsql volatile security definer set search_path = '' as $$
declare src public.projects := private.sel_mgr_project(p_company, p_from_ref); dst public.projects := private.sel_mgr_project(p_company, p_to_ref);
        s record; v uuid; n int := 0; base int;
begin
  if src.id = dst.id then raise exception 'Choose another project to copy from' using errcode = '22023'; end if;
  base := (select count(*) from public.selections where project_id = dst.id);
  if base + (select count(*) from public.selections where project_id = src.id) > 500 then raise exception 'Too many selections (500 per project)' using errcode = '54000'; end if;
  for s in select * from public.selections where project_id = src.id order by sort, created_at, id loop
    insert into public.selections (company_id, project_id, room, category, title, notes, sort, created_by, updated_by)
    values (p_company, dst.id, s.room, s.category, s.title, s.notes, base + n, (select auth.uid()), (select auth.uid())) returning id into v;
    insert into public.selection_options (company_id, selection_id, name, maker, model, finish, qty, unit, lead_days, supplier, supplier_url,
                                          photo_ids, spec_ids, notes, sort, created_by, updated_by)
    select p_company, v, o.name, o.maker, o.model, o.finish, o.qty, o.unit, o.lead_days, o.supplier, o.supplier_url, o.photo_ids, o.spec_ids, o.notes,
           o.sort, (select auth.uid()), (select auth.uid())
      from public.selection_options o where o.selection_id = s.id and not o.withdrawn;
    n := n + 1;
  end loop;
  return n;
end $$;

-- ======================================================================================================
-- approval, reopen, change-order draft, order list, reminders
-- ======================================================================================================
-- The signed-in guest's portal on one project (their own portal with that company, the project on it, their guest row).
create or replace function private.sel_my_portal_on(p_project uuid)
returns table (portal uuid, kind text) language sql stable security definer set search_path = '' as $$
  select po.id, c.kind from public.projects p
    join public.portals po on po.company_id = p.company_id and po.id = private.my_portal(p.company_id)
    join public.contacts c on c.id = po.contact_id
    join public.portal_projects pp on pp.portal_id = po.id and pp.project_id = p.id
    join public.project_guests g on g.project_id = p.id and g.user_id = (select auth.uid()) and g.portal_id = po.id
   where p.id = p_project
$$;

-- The words the review screen shows, so the client reads exactly what will be recorded. The client of that project
-- (shared, open selections) or owner / admin / office.
create or replace function public.selection_review(p_selection uuid, p_option uuid, p_lang text)
returns text language plpgsql stable security definer set search_path = '' as $$
declare s public.selections;
begin
  select * into s from public.selections where id = p_selection;
  if s.id is null then raise exception 'Not allowed' using errcode = '42501'; end if;
  if not private.is_manager(s.company_id)
     and not (s.shared and exists (select 1 from private.sel_my_portal_on(s.project_id) m where m.kind = 'client')) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  return private.sel_review_text(p_selection, p_option, case when p_lang = 'es' then 'es' else 'en' end);
end $$;

-- A change-order draft for the office (never sent): one per approval that went over its allowance.
create or replace function private.sel_co_draft(p_approval uuid)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare a public.selection_approvals; s public.selections; p public.projects; t public.selection_terms; v_doc text; v_amt numeric;
        markup text; descr text; who text; now_ text := to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
begin
  select * into a from public.selection_approvals where id = p_approval;
  if a.id is null or a.kind <> 'approve' or exists (select 1 from public.selection_co_drafts where approval_id = p_approval) then return; end if;
  v_amt := case when a.allowance_id is null then a.line_total else a.overage end;
  if v_amt is null or v_amt <= 0 then return; end if;
  select * into s from public.selections where id = a.selection_id;
  select * into p from public.projects where id = a.project_id;
  select * into t from public.selection_terms where project_id = p.id;
  descr := case when a.allowance_id is null then 'Selections upgrade (no allowance): ' || s.title
                else 'Selections over allowance: ' || coalesce(a.allowance_name, s.title) end;
  markup := case when t.markup_pct is null or t.allowance_basis is null then 'Markup: Needs input (contract allowance and markup terms not set for this project).'
                 else 'Markup per contract terms: ' || to_char(t.markup_pct, 'FM990.##') || '% on overages; allowance is '
                      || case t.allowance_basis when 'cost' then 'cost only' else 'cost plus fee' end
                      || ' (source: ' || t.source_doc || ', ' || t.source_page || '). Not added to the amount: price it before sending.' end;
  who := a.person_name || case when a.how = 'office_on_behalf' then ' (office, on the client''s behalf: ' || a.note || ')' else '' end;
  if private.hub_is_live(a.company_id) then
    v_doc := 'sel-' || replace(a.id::text, '-', '');
    perform private.hub_apply(a.company_id, 'projects/' || p.hub_ref || '/changeOrders/' || v_doc, 'set', jsonb_build_object(
      'number', '', 'status', 'identified', 'description', left(descr, 500),
      'identified', to_char((a.at at time zone 'America/Denver')::date, 'YYYY-MM-DD'), 'noticeDue', '',
      'amount', v_amt, 'workDone', false,
      'notes', left('DRAFT made by the app from a client selection; nothing was sent. Amount = '
               || case when a.allowance_id is null then 'the full client price (no allowance).' else 'the overage at client prices.' end
               || ' Source: selection approval by ' || who || ', ' || to_char(a.at at time zone 'America/Denver', 'YYYY-MM-DD HH24:MI') || ' MT ('
               || s.room || ' · ' || s.title || '). ' || markup || ' Check contract for deadline (notice / allowance reconciliation).', 2000),
      'createdAt', now_, 'updatedAt', now_), null, a.person_id, 'Selections', 'web');
  end if;
  insert into public.selection_co_drafts (approval_id, company_id, project_id, co_doc_id, amount, made)
  values (a.id, a.company_id, a.project_id, v_doc, v_amt, v_doc is not null);
end $$;

-- Approve one option. The client of that project in their portal (how = portal), or owner / admin / office on the
-- client's behalf with a required note (answer 9). Everything recorded is filled in here: name, server time, text,
-- price, allowance and over/under. Retry-safe with p_idem (same key → same record, no second change order).
create or replace function public.selection_approve(p_selection uuid, p_option uuid, p_lang text, p_idem text, p_note text default null)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare s public.selections; o public.selection_options; al public.selection_allowances; v_how text; v_name text; v_text text; v_lang text;
        line numeric; used numeric; after_ numeric; over_before numeric; over_after numeric; v_id uuid; prev public.selection_approvals;
begin
  if p_idem is null or p_idem !~ '^[A-Za-z0-9_-]{8,64}$' then raise exception 'Try again' using errcode = '22023'; end if;
  select * into s from public.selections where id = p_selection for update;
  if s.id is null then raise exception 'Not allowed' using errcode = '42501'; end if;
  p_note := nullif(btrim(coalesce(p_note, '')), '');
  if p_note is null and exists (select 1 from private.sel_my_portal_on(s.project_id) m where m.kind = 'client') then
    v_how := 'portal';
    select coalesce(nullif(btrim(pr.full_name), ''), c.name) into v_name
      from private.sel_my_portal_on(s.project_id) m join public.portals po on po.id = m.portal join public.contacts c on c.id = po.contact_id
      left join public.profiles pr on pr.id = (select auth.uid());
  elsif p_note is not null and private.is_manager(s.company_id) then
    if char_length(p_note) > 500 or not private.no_c3(p_note) or p_note ~ '[<>]' then raise exception 'Keep the note short (500 characters), no account numbers' using errcode = '22023'; end if;
    v_how := 'office_on_behalf'; v_name := private.sel_me_name();
  elsif private.is_manager(s.company_id) then
    raise exception 'Approving for the client needs a note (how they told you, e.g. "Phone call 3/14, talked to Jane").' using errcode = '22023';
  else
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  -- the same click again: the record already made
  select * into prev from public.selection_approvals where selection_id = p_selection and idem_key = p_idem;
  if prev.id is not null then
    return jsonb_build_object('approval', prev.id, 'again', true, 'overage', prev.overage);
  end if;
  if not s.shared then raise exception 'This selection isn''t shared with the client' using errcode = '42501'; end if;
  if s.status <> 'open' then raise exception 'This selection is already approved. Ask the office to reopen it.' using errcode = '22023'; end if;
  select * into o from public.selection_options where id = p_option and selection_id = p_selection;
  if o.id is null or o.withdrawn or o.client_price is null then raise exception 'That option can''t be approved' using errcode = '22023'; end if;
  line := round(o.qty * o.client_price, 2);
  if line > 50000000 then raise exception 'That total is too large' using errcode = '22023'; end if;
  if s.allowance_id is not null then
    select * into al from public.selection_allowances where id = s.allowance_id;
    if not private.sel_alloc_set(al) then raise exception 'Its allowance still needs input from the office' using errcode = '22023'; end if;
    used := private.sel_used(al.id, s.id); after_ := used + line;
    over_before := greatest(0, used - al.amount); over_after := greatest(0, after_ - al.amount);
  end if;
  v_lang := case when p_lang = 'es' then 'es' else 'en' end;
  v_text := private.sel_review_text(p_selection, p_option, v_lang);
  if v_text is null then raise exception 'That option can''t be approved' using errcode = '22023'; end if;
  insert into public.selection_approvals (company_id, project_id, selection_id, option_id, kind, how, person_id, person_name, note, review_text, lang,
                                          unit_price, qty, line_total, allowance_id, allowance_name, allowance_amount, allowance_used, over_under, overage, idem_key)
  values (s.company_id, s.project_id, s.id, o.id, 'approve', v_how, (select auth.uid()), left(v_name, 160), p_note, v_text, v_lang,
          o.client_price, o.qty, line, al.id, al.name, al.amount, after_, case when al.id is not null then after_ - al.amount end,
          case when al.id is not null then over_after - over_before end, p_idem)
  returning id into v_id;
  update public.selections set status = 'approved', approved_option = o.id, approved_at = now(), updated_at = now() where id = s.id;
  insert into public.selection_purchasing (selection_id, company_id, status, updated_by) values (s.id, s.company_id, 'to_order', (select auth.uid()))
  on conflict (selection_id) do update set status = 'to_order', ordered_on = null, ordered_by = null, ordered_by_name = null, order_no = null,
    delivered_on = null, updated_by = excluded.updated_by, updated_at = now();
  perform private.sel_co_draft(v_id);
  return jsonb_build_object('approval', v_id, 'overage', case when al.id is not null then over_after - over_before end,
                            'co', (select co_doc_id from public.selection_co_drafts where approval_id = v_id));
end $$;

-- Reopen (answer 8): owner / admin / office, with a reason, only while nothing has been ordered. A new record row.
create or replace function public.selection_reopen(p_selection uuid, p_reason text)
returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare s public.selections := private.sel_mgr_selection(p_selection); v uuid; v_name text := private.sel_me_name();
begin
  p_reason := nullif(btrim(coalesce(p_reason, '')), '');
  if p_reason is null or char_length(p_reason) > 500 or not private.no_c3(p_reason) or p_reason ~ '[<>]' then
    raise exception 'Say why it is reopened (500 characters at most)' using errcode = '22023';
  end if;
  if s.status <> 'approved' then raise exception 'It isn''t approved' using errcode = '22023'; end if;
  if exists (select 1 from public.selection_purchasing where selection_id = p_selection and status <> 'to_order') then
    raise exception 'It has been ordered already: it can''t be reopened here.' using errcode = '22023';
  end if;
  insert into public.selection_approvals (company_id, project_id, selection_id, kind, how, person_id, person_name, note, review_text)
  values (s.company_id, s.project_id, s.id, 'reopen', 'office_reopen', (select auth.uid()), left(v_name, 160), p_reason,
          'Reopened by ' || v_name || ': ' || p_reason || ' (any change-order draft from the earlier approval stays for the office to update or void).')
  returning id into v;
  update public.selections set status = 'open', approved_option = null, approved_at = null, updated_at = now() where id = s.id;
  delete from public.selection_purchasing where selection_id = s.id;
  return v;
end $$;

-- Order list status: owner / admin / office and field with the money switch.
create or replace function public.selection_purchase_set(p_selection uuid, p_status text, p_date date, p_order_no text)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare s public.selections;
begin
  select * into s from public.selections where id = p_selection;
  if s.id is null or not private.can_money(s.company_id) then raise exception 'Not allowed' using errcode = '42501'; end if;
  if s.status <> 'approved' then raise exception 'Only approved selections are on the order list' using errcode = '22023'; end if;
  if p_status is null or p_status not in ('to_order', 'ordered', 'delivered') then raise exception 'Choose a status' using errcode = '22023'; end if;
  p_order_no := nullif(btrim(coalesce(p_order_no, '')), '');
  if not private.sel_txt_ok(p_order_no, 60) then raise exception 'Order number: 60 characters at most' using errcode = '22023'; end if;
  if p_date is not null and p_date not between date '2000-01-01' and date '2100-12-31' then raise exception 'Check the date' using errcode = '22023'; end if;
  update public.selection_purchasing set status = p_status,
         ordered_on = case when p_status = 'to_order' then null when p_status = 'ordered' then coalesce(p_date, ordered_on, (now() at time zone 'America/Denver')::date) else ordered_on end,
         ordered_by = case when p_status = 'ordered' then (select auth.uid()) when p_status = 'to_order' then null else ordered_by end,
         ordered_by_name = case when p_status = 'ordered' then left(private.sel_me_name(), 160) when p_status = 'to_order' then null else ordered_by_name end,
         order_no = case when p_status = 'to_order' then null else coalesce(p_order_no, order_no) end,
         delivered_on = case when p_status = 'delivered' then coalesce(p_date, (now() at time zone 'America/Denver')::date) else null end,
         updated_by = (select auth.uid()), updated_at = now()
   where selection_id = p_selection;
end $$;

-- "Send reminder" (answer 5: the office presses it; nothing automatic). Logs it and shows the client a notice in their
-- portal's Selections screen. No email or push is sent from here.
create or replace function public.selection_remind(p_company uuid, p_ref text, p_portal uuid, p_note text)
returns integer language plpgsql volatile security definer set search_path = '' as $$
declare p public.projects := private.sel_mgr_project(p_company, p_ref); v_ids uuid[]; today date := (now() at time zone 'America/Denver')::date;
begin
  if not exists (select 1 from public.portals po join public.contacts c on c.id = po.contact_id and c.kind = 'client'
                   join public.portal_projects pp on pp.portal_id = po.id and pp.project_id = p.id where po.id = p_portal and po.company_id = p_company) then
    raise exception 'Choose a client with a portal on this project' using errcode = '22023';
  end if;
  p_note := nullif(btrim(coalesce(p_note, '')), '');
  if not private.sel_txt_ok(p_note, 300) then raise exception 'Keep the note under 300 characters, no account numbers' using errcode = '22023'; end if;
  if exists (select 1 from public.selection_reminders where portal_id = p_portal and project_id = p.id and sent_at > now() - interval '1 minute') then
    raise exception 'A reminder was just sent' using errcode = '54000';
  end if;
  select array_agg(s.id order by private.sel_needed(s), s.id) into v_ids from public.selections s
   where s.project_id = p.id and s.shared and s.status = 'open' and private.sel_needed(s) is not null and private.sel_needed(s) <= today + 14;
  if v_ids is null then raise exception 'Nothing is due in the next 14 days' using errcode = '22023'; end if;
  insert into public.selection_reminders (company_id, project_id, portal_id, selection_ids, due_count, sent_by, sent_by_name, note)
  values (p_company, p.id, p_portal, v_ids, cardinality(v_ids), (select auth.uid()), left(private.sel_me_name(), 160), p_note);
  return cardinality(v_ids);
end $$;

-- ======================================================================================================
-- portal reads (clients, subs, architects) and their files
-- ======================================================================================================
create or replace function private.sel_portal_rows(p_portal uuid, p_project uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_kind text; v_cid uuid; today date := (now() at time zone 'America/Denver')::date;
begin
  select c.kind, po.company_id into v_kind, v_cid from public.portals po join public.contacts c on c.id = po.contact_id
    join public.portal_projects pp on pp.portal_id = po.id and pp.project_id = p_project where po.id = p_portal;
  if v_kind is null then return jsonb_build_object('selections', '[]'::jsonb); end if;
  if v_kind = 'client' then
    return jsonb_build_object('kind', 'client', 'today', today,
      'allowances', private.sel_allowances_json(p_project, false),
      'selections', coalesce((select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
          'id', s.id, 'room', s.room, 'category', s.category, 'title', s.title, 'neededBy', private.sel_needed(s), 'status', s.status,
          'allowance', (select jsonb_build_object('id', a.id, 'name', a.name, 'amount', a.amount) from public.selection_allowances a
                         where a.id = s.allowance_id and private.sel_alloc_set(a)),
          'allowancePending', case when s.allowance_id is not null and not exists (select 1 from public.selection_allowances a where a.id = s.allowance_id and private.sel_alloc_set(a)) then true end,
          'usedOther', case when s.allowance_id is not null then private.sel_used(s.allowance_id, s.id) end,
          'options', coalesce((select jsonb_agg(private.sel_opt_json(o, true, false) - 'notes' - 'withdrawn' - 'needsPrice' order by o.sort, o.created_at, o.id)
                                 from public.selection_options o where o.selection_id = s.id and not o.withdrawn and o.client_price is not null), '[]'::jsonb),
          'approval', (select jsonb_strip_nulls(jsonb_build_object('optionId', a.option_id, 'at', a.at, 'by', a.person_name, 'how', a.how,
                                 'note', case when a.how = 'office_on_behalf' then a.note end, 'text', a.review_text))
                         from public.selection_approvals a where a.selection_id = s.id and s.status = 'approved' and a.kind = 'approve' order by a.seq desc limit 1)))
          order by private.sel_needed(s) nulls last, s.room, s.sort, s.id)
        from public.selections s where s.project_id = p_project and s.shared), '[]'::jsonb),
      'reminder', (select jsonb_build_object('at', r.sent_at, 'by', r.sent_by_name, 'count', r.due_count, 'note', r.note)
                     from public.selection_reminders r where r.portal_id = p_portal and r.project_id = p_project order by r.sent_at desc limit 1));
  end if;
  -- subs: approved items they install; architects / other: approved items, only with the screen switched on (answer 6)
  if v_kind <> 'sub' and not exists (select 1 from public.portal_screens ps where ps.portal_id = p_portal and ps.screen = 'selections') then
    return jsonb_build_object('selections', '[]'::jsonb);
  end if;
  return jsonb_build_object('kind', 'noprice', 'selections', coalesce((select jsonb_agg(private.sel_noprice_json(s) - case when v_kind = 'sub' then 'installedBy' else '' end
                                                                       order by s.room, s.sort, s.title, s.id)
    from public.selections s where s.project_id = p_project and s.status = 'approved' and (v_kind <> 'sub' or s.installed_by = p_portal)), '[]'::jsonb));
end $$;

-- What a signed-in client / sub / architect calls (their own portal with that company; same checks as portal_hub_read).
create or replace function public.selection_portal_list(p_company uuid, p_ref text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v uuid := private.my_portal(p_company); v_project uuid; v_out jsonb;
begin
  if v is null or p_ref is null then return jsonb_build_object('selections', '[]'::jsonb); end if;
  select p.id into v_project from public.projects p
    join public.portal_projects pp on pp.project_id = p.id and pp.portal_id = v
    join public.project_guests g on g.project_id = p.id and g.user_id = (select auth.uid()) and g.portal_id = v
   where p.company_id = p_company and p.hub_ref = p_ref;
  if v_project is null then return jsonb_build_object('selections', '[]'::jsonb); end if;
  v_out := private.sel_portal_rows(v, v_project);
  return case when v_out ? 'kind' then v_out || jsonb_build_object('project', v_project) else v_out end;
end $$;

-- "Open as them" (owner / admin / office, read only).
create or replace function public.selection_portal_list_as(p_portal uuid, p_ref text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_company uuid := private.portal_manage(p_portal); v_project uuid; v_out jsonb;
begin
  select p.id into v_project from public.projects p join public.portal_projects pp on pp.project_id = p.id and pp.portal_id = p_portal
   where p.company_id = v_company and p.hub_ref = p_ref;
  if v_project is null then return jsonb_build_object('selections', '[]'::jsonb); end if;
  v_out := private.sel_portal_rows(p_portal, v_project);
  return case when v_out ? 'kind' then v_out || jsonb_build_object('project', v_project) else v_out end;
end $$;

-- May the signed-in guest open this photo / spec sheet? Only on an option their portal shows them right now.
create or replace function private.sel_guest_file_ok(p_company uuid, p_file text)
returns boolean language sql stable security definer set search_path = '' as $$
  select p_file ~ '^[0-9a-f]{32}$' and exists (
    select 1 from public.portal_users u join public.portals po on po.id = u.portal_id and po.company_id = p_company
      join public.contacts c on c.id = po.contact_id
      join public.portal_projects pp on pp.portal_id = po.id
      join public.project_guests g on g.project_id = pp.project_id and g.user_id = u.user_id and g.portal_id = po.id
      join public.selections s on s.project_id = pp.project_id
      join public.selection_options o on o.selection_id = s.id
     where u.user_id = (select auth.uid()) and not private.is_staff(p_company)
       and (p_file = any (o.photo_ids) or p_file = any (o.spec_ids))
       and exists (select 1 from public.hub_files f where f.company_id = p_company and f.id = p_file and f.stored)
       and case c.kind
             when 'client' then s.shared and not o.withdrawn and o.client_price is not null
             when 'sub' then s.status = 'approved' and o.id = s.approved_option and s.installed_by = po.id
             else s.status = 'approved' and o.id = s.approved_option
                  and exists (select 1 from public.portal_screens ps where ps.portal_id = po.id and ps.screen = 'selections') end)
$$;
create or replace function private.sel_object_ok(p_name text)
returns boolean language sql stable security definer set search_path = '' as $$
  select case when p_name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{32}$'
              then private.sel_guest_file_ok(split_part(p_name, '/', 1)::uuid, split_part(p_name, '/', 2)) else false end
$$;
-- For /_blob: the company of a selection file I may open on this project (else nothing).
create or replace function public.selection_file(p_project uuid, p_file text)
returns uuid language sql stable security definer set search_path = '' as $$
  select p.company_id from public.projects p
   where p.id = p_project and exists (select 1 from public.project_guests g where g.project_id = p.id and g.user_id = (select auth.uid()))
     and private.sel_guest_file_ok(p.company_id, p_file)
$$;
do $$
begin
  if exists (select 1 from information_schema.tables where table_schema = 'storage' and table_name = 'buckets') then
    execute 'drop policy if exists "selection file read" on storage.objects';
    execute $p$create policy "selection file read" on storage.objects for select to authenticated
      using (storage.objects.bucket_id = 'hub-files' and private.sel_object_ok(storage.objects.name))$p$;
  end if;
end $$;

-- ======================================================================================================
-- portal menus: "Selections"
-- ======================================================================================================
-- The screen an architect's (or "other") portal can have switched on (answer 6). Clients and subs get it by themselves:
-- a client when the project has a shared selection, a sub when it installs an approved one.
-- Keeps every earlier screen: 0042's 'updates' (client updates, after Site Photos) stays where 0042 put it.
create or replace function private.portal_screen_list()
returns text[] language sql immutable set search_path = '' as $$
  select array['overview', 'calendar', 'schedule', 'punch', 'rfis', 'photos', 'updates', 'documents', 'closeout',
               'changes', 'draws', 'invoices', 'estimates', 'budget', 'selections']
$$;

-- Same rows as 0041, plus "Selections" right after Schedule (position 3.5).
create or replace function private.portal_menu(p_portal uuid, p_project uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(m.j order by m.k), '[]'::jsonb) from (
    select jsonb_build_object('screen', s.screen, 'mode', s.mode, 'fields', to_jsonb(s.fields)) j,
           case when s.screen = 'selections' then 3.5 else array_position(private.portal_screen_list(), s.screen)::numeric end k
      from public.portal_screens s join public.portals po on po.id = s.portal_id join public.contacts c on c.id = po.contact_id
      join public.projects p on p.id = p_project
     where s.portal_id = p_portal and private.portal_kind_ok(c.kind, s.screen)
       and (s.screen <> 'selections' or c.kind in ('architect', 'other'))
       and (private.portal_page(s.screen) is null
            or private.hub_page_role_ok(private.portal_page(s.screen), private.portal_role(c.kind), 'people', coalesce(p.cost_plus, false)))
    union all
    -- right after Punch List (position 4 in portal_screen_list)
    select jsonb_build_object('screen', 'cofield', 'mode', 'all', 'fields', '[]'::jsonb), 4.5
      from public.portals po join public.contacts c on c.id = po.contact_id
     where po.id = p_portal and c.kind = 'sub'
       and exists (select 1 from public.portal_projects pp where pp.portal_id = p_portal and pp.project_id = p_project)
    union all
    -- Selections: a client once something is shared with them; a sub once it installs an approved selection
    select jsonb_build_object('screen', 'selections', 'mode', 'all', 'fields', '[]'::jsonb), 3.5
      from public.portals po join public.contacts c on c.id = po.contact_id
     where po.id = p_portal
       and exists (select 1 from public.portal_projects pp where pp.portal_id = p_portal and pp.project_id = p_project)
       and ((c.kind = 'client' and exists (select 1 from public.selections s where s.project_id = p_project and s.shared))
         or (c.kind = 'sub' and exists (select 1 from public.selections s where s.project_id = p_project and s.status = 'approved' and s.installed_by = p_portal)))
  ) m
$$;

-- portal_save_screens (0024) took at most 13 screens; 0042 made it 14 (client updates); there are 15 now. 0042's body
-- (its 'updates' rules kept: whole screen, never subs via portal_kind_ok), limit 15.
create or replace function public.portal_save_screens(p_portal uuid, p_screens jsonb)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  v_company uuid := private.portal_manage(p_portal); v_kind text; sc jsonb; v_screen text; v_mode text; v_fields text[]; v_pick text[];
  v_done text[] := '{}';
begin
  select c.kind into v_kind from public.portals p join public.contacts c on c.id = p.contact_id where p.id = p_portal;
  if p_screens is null or jsonb_typeof(p_screens) <> 'array' or jsonb_array_length(p_screens) > 15 then raise exception 'Choose their screens' using errcode = '22023'; end if;
  for sc in select value from jsonb_array_elements(p_screens) loop
    if jsonb_typeof(sc) <> 'object' then raise exception 'Choose their screens' using errcode = '22023'; end if;
    v_screen := sc->>'screen'; v_mode := coalesce(sc->>'mode', 'all');
    if v_screen is null or not (v_screen = any (private.portal_screen_list())) then raise exception 'Unknown screen' using errcode = '22023'; end if;
    if v_screen = any (v_done) then raise exception 'A screen is listed twice' using errcode = '22023'; end if;
    if not private.portal_kind_ok(v_kind, v_screen) then raise exception 'Subs never see draws, estimates, the budget or client updates' using errcode = '22023'; end if;
    if v_mode not in ('all', 'open', 'mine', 'pick') then raise exception 'Choose which items' using errcode = '22023'; end if;
    if v_mode = 'mine' and not private.hub_tag_page(coalesce(private.portal_page(v_screen), '')) then raise exception 'That choice doesn''t apply to this screen' using errcode = '22023'; end if;
    if v_mode <> 'all' and v_screen in ('overview', 'estimates', 'budget', 'updates', 'selections') then raise exception 'This screen is shared as a whole' using errcode = '22023'; end if;
    select coalesce(array_agg(distinct x), '{}') into v_fields
      from jsonb_array_elements_text(case when jsonb_typeof(sc->'fields') = 'array' then sc->'fields' else '[]'::jsonb end) x;
    if cardinality(v_fields) > 10 or not private.portal_fields_ok(v_screen, v_fields) then raise exception 'That detail can''t be shared' using errcode = '22023'; end if;
    select coalesce(array_agg(distinct x), '{}') into v_pick
      from jsonb_array_elements_text(case when v_mode = 'pick' and jsonb_typeof(sc->'pick') = 'array' then sc->'pick' else '[]'::jsonb end) x;
    if cardinality(v_pick) > 500 or exists (select 1 from unnest(v_pick) x where x !~ '^[A-Za-z0-9_.~:@+-]{1,200}$') then
      raise exception 'Those items can''t be shared' using errcode = '22023';
    end if;
    insert into public.portal_screens (portal_id, company_id, screen, mode, fields, pick, updated_by, updated_at)
    values (p_portal, v_company, v_screen, v_mode, v_fields, v_pick, (select auth.uid()), now())
    on conflict (portal_id, screen) do update set mode = excluded.mode, fields = excluded.fields, pick = excluded.pick,
      updated_by = excluded.updated_by, updated_at = now();
    v_done := v_done || v_screen;
  end loop;
  delete from public.portal_screens where portal_id = p_portal and not (screen = any (v_done));
  update public.portals set updated_by = (select auth.uid()), updated_at = now() where id = p_portal;
  perform private.portal_sync(p_portal);
end $$;

-- ======================================================================================================
-- grants
-- ======================================================================================================
revoke all on function private.sel_txt_ok(text, int), private.sel_url_ok(text), private.sel_ids_ok(text[], int), private.sel_date(text),
  private.sel_money(numeric), private.sel_qty(numeric), private.sel_category_ok(text), private.sel_append_only(),
  private.sel_project(uuid, text), private.sel_me_name(), private.sel_phase_start(public.selections), private.sel_needed(public.selections),
  private.sel_line(uuid), private.sel_used(uuid, uuid), private.sel_alloc_set(public.selection_allowances), private.sel_letter(uuid),
  private.sel_review_text(uuid, uuid, text), private.sel_opt_json(public.selection_options, boolean, boolean),
  private.sel_noprice_json(public.selections), private.sel_allowances_json(uuid, boolean), private.sel_mgr_project(uuid, text),
  private.sel_mgr_selection(uuid), private.sel_my_portal_on(uuid), private.sel_co_draft(uuid), private.sel_portal_rows(uuid, uuid),
  private.sel_guest_file_ok(uuid, text), private.sel_object_ok(text), private.portal_menu(uuid, uuid), private.portal_screen_list()
  from public, anon, authenticated;
-- used by CHECK constraints (run as the writer) and by the storage read rule (runs as the signed-in user; yes/no only)
grant execute on function private.sel_txt_ok(text, int), private.sel_url_ok(text), private.sel_ids_ok(text[], int), private.sel_category_ok(text),
  private.portal_screen_list(), private.sel_object_ok(text) to authenticated;
revoke all on function public.selection_hub_list(uuid, text), public.selection_due(uuid), public.selection_estimate_lines(uuid, text),
  public.selection_terms_save(uuid, text, text, numeric, text, text), public.selection_allowance_save(uuid, text, uuid, text, numeric, text, text, text),
  public.selection_allowance_delete(uuid, text, uuid), public.selection_save(uuid, text, uuid, jsonb), public.selection_needed_ok(uuid),
  public.selection_delete(uuid), public.selection_option_save(uuid, uuid, jsonb), public.selection_option_delete(uuid),
  public.selection_option_cost_save(uuid, numeric, numeric, text), public.selection_share(uuid, boolean), public.selection_copy_from(uuid, text, text),
  public.selection_review(uuid, uuid, text), public.selection_approve(uuid, uuid, text, text, text), public.selection_reopen(uuid, text),
  public.selection_purchase_set(uuid, text, date, text), public.selection_remind(uuid, text, uuid, text),
  public.selection_portal_list(uuid, text), public.selection_portal_list_as(uuid, text), public.selection_file(uuid, text),
  public.portal_save_screens(uuid, jsonb)
  from public, anon;
grant execute on function public.selection_hub_list(uuid, text), public.selection_due(uuid), public.selection_estimate_lines(uuid, text),
  public.selection_terms_save(uuid, text, text, numeric, text, text), public.selection_allowance_save(uuid, text, uuid, text, numeric, text, text, text),
  public.selection_allowance_delete(uuid, text, uuid), public.selection_save(uuid, text, uuid, jsonb), public.selection_needed_ok(uuid),
  public.selection_delete(uuid), public.selection_option_save(uuid, uuid, jsonb), public.selection_option_delete(uuid),
  public.selection_option_cost_save(uuid, numeric, numeric, text), public.selection_share(uuid, boolean), public.selection_copy_from(uuid, text, text),
  public.selection_review(uuid, uuid, text), public.selection_approve(uuid, uuid, text, text, text), public.selection_reopen(uuid, text),
  public.selection_purchase_set(uuid, text, date, text), public.selection_remind(uuid, text, uuid, text),
  public.selection_portal_list(uuid, text), public.selection_portal_list_as(uuid, text), public.selection_file(uuid, text),
  public.portal_save_screens(uuid, jsonb)
  to authenticated;
