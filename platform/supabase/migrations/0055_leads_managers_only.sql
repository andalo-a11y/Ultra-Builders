-- 0055 — Leads are for managers only (owner OK 2026-12-14: "Leads plan: build it? - yes"; plan docs/plans/leads.md
-- §9 and §13 question 4: "managers only (owner, admin, office)"; DATA-MAP §8ar).
--
-- Leads live in the Project Hub's records (hub_docs), website only, in five collections:
--   leads/<id>           one record per project or opportunity (Leads page, /hub/leads)
--   lead_contacts/<id>   architects, planners, agents, lenders and other people linked to many leads
--   lead_campaigns/<id>  email blasts (phase 2; nothing writes them yet)
--   lead_optouts/<id>    the do-not-email list (phase 2)
--   lead_inbox/<id>      proposals waiting for a person (phase 2)
-- Before this migration any staff login could read any Hub record (hub_read → private.is_staff), and field crew with
-- the "Can handle money" switch could also write them (private.hub_can_write → private.can_money). Now:
--   1. private.hub_lead_path(path or parent) says whether a record is in one of the five collections;
--   2. every staff read of Hub records leaves them out unless the caller is owner / admin / office
--      (private.is_manager): hub_read, hub_read_many, hub_changes_since (the change feed), and the assistant's reads
--      (private.assistant_visible → assistant_get / assistant_search; assistant_history);
--   3. only owner / admin / office may write them (private.hub_can_write, used by hub_write and hub_write_checked and
--      by the assistant's approve / undo), and nobody else may file an assistant suggestion for one;
--   4. C3 is refused in every lead record, whoever writes it (the page, the assistant, the sync door the Notion import
--      uses): private.no_c3 (0021: SSN / EIN shapes, long account-number runs, a number after a bank or tax word,
--      IBAN, a 9-digit routing number) plus insurance policy numbers. The page's own save is stricter (it also refuses
--      the words alone, src/lib/subs-core.ts c3Reason, the same check as the Subcontractors page).
-- Guests (clients, subs, architects) and other companies already got nothing (not staff of this company); signed-out
-- callers can't call the functions. The two-way sync to the Projects app skips these collections
-- (scripts/hub-twoway.mjs WEB_ONLY). No table, column or grant changes; nothing is copied or deleted.
-- Attack tests: supabase/tests/leads.sql (written first; failed before this file).

-- ---------- 1. which records ----------
create or replace function private.hub_lead_path(p text)
returns boolean language sql immutable set search_path = '' as $$
  select coalesce(split_part(p, '/', 1) in ('leads', 'lead_contacts', 'lead_campaigns', 'lead_optouts', 'lead_inbox'), false)
$$;
revoke all on function private.hub_lead_path(text) from public, anon;
grant execute on function private.hub_lead_path(text) to authenticated;

-- ---------- 2. reads ----------
-- hub_read (0034) + the managers-only rule
create or replace function public.hub_read(p_company uuid, p_parent text)
returns table (doc_id text, data jsonb, version bigint) language sql stable security definer set search_path = '' as $$
  select d.doc_id, private.hub_view(p_company, d.parent, d.data), d.version
    from public.hub_docs d
   where d.company_id = p_company
     and d.parent = p_parent
     and private.is_staff(p_company)
     and (not d.money or private.can_money(p_company))
     and (not private.hub_lead_path(p_parent) or private.is_manager(p_company))
   order by d.doc_id
$$;
revoke all on function public.hub_read(uuid, text) from public, anon, authenticated;
grant execute on function public.hub_read(uuid, text) to authenticated;

-- hub_read_many (0038) + the managers-only rule (checked once per call, like the money switch)
create or replace function public.hub_read_many(p_company uuid, p_parents text[])
returns jsonb language sql stable security definer set search_path = '' as $$
  with me as materialized (select private.is_staff(p_company) as staff, private.can_money(p_company) as money,
                                  private.is_manager(p_company) as mgr),
  rows as (
    select d.parent, jsonb_agg(jsonb_build_object('id', d.doc_id, 'data', private.hub_view_as(me.money, d.parent, d.data), 'v', d.version) order by d.doc_id) as list
      from me cross join public.hub_docs d
     where me.staff
       and d.company_id = p_company
       and d.parent = any(p_parents[1:500])
       and (not d.money or me.money)
       and (me.mgr or not private.hub_lead_path(d.parent))
     group by d.parent
  )
  select coalesce(jsonb_object_agg(parent, list), '{}'::jsonb) from rows
$$;
revoke all on function public.hub_read_many(uuid, text[]) from public, anon;
grant execute on function public.hub_read_many(uuid, text[]) to authenticated;

-- hub_changes_since (0023) + the managers-only rule (field crew don't even see a lead's path change)
create or replace function public.hub_changes_since(p_company uuid, p_after bigint)
returns table (seq bigint, path text, parent text, doc_id text, op text, data jsonb)
language sql stable security definer set search_path = '' as $$
  with latest as (
    select distinct on (c.path) c.seq, c.path, c.parent, c.doc_id, c.money
      from public.hub_changes c
     where c.company_id = p_company and c.seq > p_after and private.is_staff(p_company)
     order by c.path, c.seq desc
  )
  select l.seq, l.path, l.parent, l.doc_id,
         case when d.path is null then 'delete' else 'set' end,
         case when d.path is null then null else private.hub_view(p_company, d.parent, d.data) end
    from latest l
    left join public.hub_docs d on d.company_id = p_company and d.path = l.path
   where (not l.money or private.can_money(p_company))
     and (not private.hub_lead_path(l.path) or private.is_manager(p_company))
   order by l.seq
   limit 1000
$$;

-- the assistant's reads (0023) + the managers-only rule
create or replace function private.assistant_visible(cid uuid, d public.hub_docs)
returns jsonb language sql stable security definer set search_path = '' as $$
  select case
    when d.path is null or not private.is_staff(cid) or (d.money and not private.can_money(cid)) then null
    when private.hub_lead_path(d.path) and not private.is_manager(cid) then null
    else private.hub_view(cid, d.parent, d.data)
  end
$$;

create or replace function public.assistant_history(p_company uuid, p_path text)
returns table (at timestamptz, op text, actor_name text, source text, before jsonb, after jsonb)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_staff(p_company) then raise exception 'Not allowed' using errcode = '42501'; end if;
  if private.hub_is_money(p_path) and not private.can_money(p_company) then return; end if;
  if split_part(p_path, '/', 1) = 'projects' and array_length(string_to_array(p_path, '/'), 1) = 2
     and not private.can_money(p_company) then return; end if;
  if private.hub_lead_path(p_path) and not private.is_manager(p_company) then return; end if;
  return query
    select c.at, c.op, c.actor_name, c.source,
           private.hub_view(p_company, c.parent, c.before), private.hub_view(p_company, c.parent, c.after)
      from public.hub_changes c
     where c.company_id = p_company and c.path = p_path
     order by c.seq desc limit 50;
end $$;

-- ---------- 3. writes ----------
-- hub_can_write (0048) + the managers-only rule
create or replace function private.hub_can_write(cid uuid, p text)
returns boolean language sql stable security definer set search_path = '' as $$
  select private.hub_path_ok(p) and (
    private.can_money(cid)
    or (private.is_staff(cid) and p ~ '^projects/[A-Za-z0-9_.~:@+-]{1,200}/(punch|events|photos|documents|phases|rfis|guestphotos|closeout)/[A-Za-z0-9_.~:@+-]{1,200}$')
  ) and (p <> 'ops/needs-rules' or private.is_admin(cid))
    and (not private.hub_lead_path(p) or private.is_manager(cid))
$$;
revoke all on function private.hub_can_write(uuid, text) from public, anon, authenticated;

-- an assistant suggestion for a lead record only from owner / admin / office (approve and undo check hub_can_write)
create or replace function private.assistant_lead_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if private.hub_lead_path(new.path) and not private.is_manager(new.company_id) and (select auth.uid()) is not null then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  return new;
end $$;
revoke all on function private.assistant_lead_guard() from public, anon, authenticated;
drop trigger if exists assistant_proposals_lead_guard on public.assistant_proposals;
create trigger assistant_proposals_lead_guard before insert or update on public.assistant_proposals
  for each row execute function private.assistant_lead_guard();

-- ---------- 4. no C3 in lead records, from any writer ----------
create or replace function private.lead_no_c3(d jsonb)
returns boolean language sql immutable set search_path = '' as $$
  select d is null or (private.no_c3(d::text)
    and d::text !~* '\mpolic(y|ies)\s*(no\.?|num\.?|number|#)?\s*[:#]?\s*[A-Z]{0,6}[- ]?[0-9][A-Z0-9-]{2,}')
$$;
revoke all on function private.lead_no_c3(jsonb) from public, anon, authenticated;

create or replace function private.lead_c3_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if private.hub_lead_path(new.path) and not private.lead_no_c3(new.data) then
    raise exception 'That lead has something that looks like a tax ID, SSN, or a bank, card or insurance policy number. It wasn''t saved.'
      using errcode = '22023';
  end if;
  return new;
end $$;
revoke all on function private.lead_c3_guard() from public, anon, authenticated;
drop trigger if exists hub_docs_lead_c3 on public.hub_docs;
create trigger hub_docs_lead_c3 before insert or update on public.hub_docs
  for each row execute function private.lead_c3_guard();
