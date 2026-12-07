-- 0023: change-order costs on Plans & Documents records are money (bug B in scripts/rehearsal/COVERAGE.md, found by
-- scripts/rehearsal/documents.cjs on 2026-12-07; DATA-MAP §8g).
--
-- A Plans & Documents record (projects/<id>/documents/<id>) of type "Change Orders" carries its cost in `coAmount`.
-- Documents are not a money collection (field staff add plans and need the change-order drawing / PDF), so until now
-- field staff without the "Can handle money" switch (0009) read that cost through the Hub read, the live feed, the
-- assistant's read tools and the change history, and could change it.
--
-- Approach (owner rule: field staff without the switch never see money): the document stays visible; its money
-- fields are cut out by the database for anyone without can_money(), on every read path, and are kept as they are on
-- their writes.
--   * private.hub_money_keys(parent): the money fields of a collection that is not itself money. Today only
--     documents → {coAmount}. A cost left behind on a document whose type was later changed is covered too.
--   * private.hub_view(cid, parent, data): the one rule every staff read path now uses (hub_read, hub_changes_since,
--     assistant_get / assistant_search via assistant_visible, assistant_history before/after). It also keeps the
--     existing cut of project records (name/address/team/contacts only).
--   * Writes without the switch (hub_write): a real value in a money field is refused (the page rolls back); a blank
--     or 0 (what the page sends when it can't see the cost) is ignored; a full save keeps the stored cost; deleting a
--     document that carries a cost is refused. Assistant suggestions follow the same rule, are marked money when they
--     change a cost, and a no-money person's approved suggestion keeps the stored cost.
--   * Direct selects on hub_docs / hub_changes stay closed (0003/0004: no grants, "no direct access" policies);
--     there is no realtime publication on them. Guest shares never carried coAmount (0019/0020 build each guest record
--     from a field whitelist, and change-order documents never go out) — tested again in tests/documents_money.sql.
-- Also (owner decision 2026-12-07): field staff may add, change and delete closeout items (private.hub_can_write).
-- Backfill: no stored record changes (the rule is applied when reading). Existing assistant suggestions that set a
-- change-order cost are marked money, so only the money people and owner/admin see them.

-- ---------- helpers ----------
create or replace function private.hub_money_keys(p_parent text)
returns text[] language sql immutable set search_path = '' as $$
  select case when coalesce(p_parent, '') ~ '^projects/[^/]+/documents$' then array['coAmount'] else '{}'::text[] end
$$;

-- Is this value "no amount" (missing, null, 0 or an empty / zero string)?
create or replace function private.hub_money_blank(v jsonb)
returns boolean language sql immutable set search_path = '' as $$
  select v is null or jsonb_typeof(v) = 'null'
      or (jsonb_typeof(v) = 'number' and (v #>> '{}')::numeric = 0)
      or (jsonb_typeof(v) = 'string' and coalesce(v #>> '{}', '') ~ '^\s*\$?\s*0*(\.0*)?\s*$')
$$;

-- Does this record (or change) carry a real amount in one of the money fields of its collection?
create or replace function private.hub_has_money_field(p_parent text, d jsonb)
returns boolean language sql immutable set search_path = '' as $$
  select coalesce(jsonb_typeof(d) = 'object'
     and exists (select 1 from unnest(private.hub_money_keys(p_parent)) k where not private.hub_money_blank(d -> k)), false)
$$;

-- A record's contents as the signed-in person may see them (callers have already checked staff and the money rows).
create or replace function private.hub_view(cid uuid, p_parent text, d jsonb)
returns jsonb language sql stable security definer set search_path = '' as $$
  select case
    when d is null then null
    when private.can_money(cid) then d
    when p_parent = 'projects' then
      (select coalesce(jsonb_object_agg(e.key, e.value), '{}'::jsonb) from jsonb_each(d) e
        where e.key in ('name', 'address', 'team', 'contacts', 'createdAt', 'updatedAt'))
    when jsonb_typeof(d) = 'object' and cardinality(private.hub_money_keys(p_parent)) > 0 then d - private.hub_money_keys(p_parent)
    else d
  end
$$;

revoke all on function private.hub_money_keys(text), private.hub_money_blank(jsonb), private.hub_has_money_field(text, jsonb),
  private.hub_view(uuid, text, jsonb) from public, anon;
grant execute on function private.hub_money_keys(text), private.hub_money_blank(jsonb), private.hub_has_money_field(text, jsonb),
  private.hub_view(uuid, text, jsonb) to authenticated;

-- ---------- reads ----------
create or replace function public.hub_read(p_company uuid, p_parent text)
returns table (doc_id text, data jsonb) language sql stable security definer set search_path = '' as $$
  select d.doc_id, private.hub_view(p_company, d.parent, d.data)
    from public.hub_docs d
   where d.company_id = p_company
     and d.parent = p_parent
     and private.is_staff(p_company)
     and (not d.money or private.can_money(p_company))
   order by d.doc_id
$$;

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
   where not l.money or private.can_money(p_company)
   order by l.seq
   limit 1000
$$;

create or replace function private.assistant_visible(cid uuid, d public.hub_docs)
returns jsonb language sql stable security definer set search_path = '' as $$
  select case
    when d.path is null or not private.is_staff(cid) or (d.money and not private.can_money(cid)) then null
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
  return query
    select c.at, c.op, c.actor_name, c.source,
           private.hub_view(p_company, c.parent, c.before), private.hub_view(p_company, c.parent, c.after)
      from public.hub_changes c
     where c.company_id = p_company and c.path = p_path
     order by c.seq desc limit 50;
end $$;

-- ---------- writes ----------
-- What a person without the money switch may send for this record: refuses a real amount in a money field or the
-- delete of a record that carries one; drops blank money fields; on a full save puts the stored ones back.
-- Locks the record so the kept cost can't be overwritten by a save made in between.
create or replace function private.hub_keep_money(cid uuid, p text, p_op text, p_data jsonb)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  parts text[] := string_to_array(p, '/');
  par text := array_to_string(parts[1:coalesce(array_length(parts, 1), 1) - 1], '/');
  keys text[] := private.hub_money_keys(par);
  cur jsonb;
begin
  if cardinality(keys) = 0 then return p_data; end if;
  if private.hub_has_money_field(par, p_data) then
    raise exception 'Only people who handle money can change a change order’s cost.' using errcode = '42501';
  end if;
  select data into cur from public.hub_docs where company_id = cid and path = p for update;
  if p_op = 'delete' then
    if private.hub_has_money_field(par, cur) then
      raise exception 'This document has a change-order cost. Only people who handle money can delete it.' using errcode = '42501';
    end if;
    return p_data;
  end if;
  if p_data is null or jsonb_typeof(p_data) <> 'object' then return p_data; end if;
  if p_op = 'set' and cur is not null then
    return (p_data - keys) || coalesce((select jsonb_object_agg(e.key, e.value) from jsonb_each(cur) e where e.key = any (keys)), '{}'::jsonb);
  end if;
  return p_data - keys;
end $$;
revoke all on function private.hub_keep_money(uuid, text, text, jsonb) from public, anon, authenticated;

create or replace function public.hub_write(p_company uuid, p_path text, p_op text, p_data jsonb default null)
returns bigint language plpgsql volatile security definer set search_path = '' as $$
declare who text; d jsonb := p_data;
begin
  if not private.hub_can_write(p_company, p_path) then
    raise exception 'You don’t have permission to change that.' using errcode = '42501';
  end if;
  if not private.can_money(p_company) then
    d := private.hub_keep_money(p_company, p_path, p_op, p_data);
  end if;
  select coalesce(nullif(trim(full_name), ''), 'Staff') into who from public.profiles where id = (select auth.uid());
  return private.hub_apply(p_company, p_path, p_op, d, null, (select auth.uid()), coalesce(who, 'Staff'), 'web');
end $$;

-- ---------- field staff may write closeout items (owner decision 2026-12-07) ----------
-- "Field staff should be able to add closeout items, as well as punch list items, RFIs… they just can't do anything
-- with invoices / money." Closeout items (projects/<id>/closeout/<id>: item, type, responsible, due date, done, notes,
-- files) carry no money. Same body as 0020, only `closeout` added (fixes bug A in scripts/rehearsal/COVERAGE.md).
create or replace function private.hub_can_write(cid uuid, p text)
returns boolean language sql stable security definer set search_path = '' as $$
  select private.hub_path_ok(p) and (
    private.can_money(cid)
    or (private.is_staff(cid) and p ~ '^projects/[A-Za-z0-9_.~:@+-]{1,200}/(punch|events|photos|documents|phases|rfis|guestphotos|closeout)/[A-Za-z0-9_.~:@+-]{1,200}$')
  )
$$;

-- ---------- assistant suggestions ----------
create or replace function public.assistant_propose(p_company uuid, p_chat uuid, p_path text, p_op text, p_data jsonb,
                                                    p_base bigint, p_summary text, p_reason text, p_source text)
returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare id uuid;
        par text := array_to_string((string_to_array(p_path, '/'))[1:greatest(coalesce(array_length(string_to_array(p_path, '/'), 1), 1) - 1, 0)], '/');
        is_money boolean := private.hub_is_money(p_path) or split_part(p_path, '/', 1) <> 'projects'
                            or array_length(string_to_array(p_path, '/'), 1) = 2
                            or private.hub_has_money_field(par, p_data);
begin
  if not private.is_staff(p_company) then raise exception 'Not allowed' using errcode = '42501'; end if;
  if not private.hub_path_ok(p_path) then raise exception 'bad record path'; end if;
  -- a person can't suggest changes to records (or money fields) they aren't allowed to see
  if is_money and not private.can_money(p_company) then raise exception 'Not allowed' using errcode = '42501'; end if;
  if p_op = 'delete' and not private.can_money(p_company)
     and private.hub_has_money_field(par, (select d.data from public.hub_docs d where d.company_id = p_company and d.path = p_path)) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if p_chat is not null and not exists (select 1 from public.assistant_chats c where c.id = p_chat
                                         and c.user_id = (select auth.uid()) and c.company_id = p_company) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if (select count(*) from public.assistant_proposals where company_id = p_company and status = 'pending'
        and created_by = (select auth.uid())) >= 100 then
    raise exception 'Too many suggestions waiting; approve or reject some first';
  end if;
  insert into public.assistant_proposals (company_id, created_by, chat_id, path, op, data, base_version, summary, reason, source, money)
  values (p_company, (select auth.uid()), p_chat, p_path, p_op, p_data, p_base, trim(p_summary), coalesce(p_reason, ''),
          coalesce(p_source, ''), is_money)
  returning assistant_proposals.id into id;
  return id;
end $$;

-- Owner/admin approve (applies it, with their name in the Hub history) or reject. A suggestion that isn't marked money
-- (e.g. one a field worker's assistant wrote from a record it saw without the cost) keeps the stored cost.
create or replace function public.assistant_decide(p_id uuid, p_approve boolean, p_note text default '')
returns text language plpgsql volatile security definer set search_path = '' as $$
declare pr public.assistant_proposals; who text; st text; d jsonb;
begin
  select * into pr from public.assistant_proposals where id = p_id for update;
  if pr.id is null or not private.is_admin(pr.company_id) then raise exception 'Not allowed' using errcode = '42501'; end if;
  if pr.status <> 'pending' then raise exception 'Already decided (%)', pr.status; end if;
  if not coalesce(p_approve, false) then
    st := 'rejected';
  else
    select coalesce(nullif(trim(full_name), ''), 'Staff') into who from public.profiles where id = (select auth.uid());
    begin
      d := case when pr.money or pr.op = 'delete' then pr.data
                else private.hub_keep_money(pr.company_id, pr.path, pr.op, pr.data) end;
      perform private.hub_apply(pr.company_id, pr.path, pr.op, d, pr.base_version, (select auth.uid()),
                                left(who, 80) || ' (approved assistant suggestion)', 'assistant');
      st := 'applied';
    exception
      when sqlstate '40001' then st := 'stale';     -- the record changed since the suggestion was made
      when others then st := 'failed'; p_note := left(coalesce(p_note, '') || ' [' || sqlerrm || ']', 2000);
    end;
  end if;
  update public.assistant_proposals set status = st, decided_by = (select auth.uid()), decided_at = now(),
         note = left(coalesce(p_note, ''), 2000) where id = p_id;
  return st;
end $$;

-- ---------- backfill ----------
-- Suggestions already waiting (or decided) that set a change-order cost: money, so only money people and owner/admin see them.
update public.assistant_proposals
   set money = true
 where not money
   and private.hub_has_money_field(array_to_string((string_to_array(path, '/'))[1:greatest(coalesce(array_length(string_to_array(path, '/'), 1), 1) - 1, 0)], '/'), data);
