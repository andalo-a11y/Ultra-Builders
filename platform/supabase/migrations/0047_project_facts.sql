-- 0047: Project facts — short, readable project records (owner request 2026-12-10: "We need to make these subnotes way
-- easier to read and understand"; plan docs/plans/project-notes-cleanup.md; owner OK 2026-12-10 "I approve project note
-- cleanup", DATA-MAP §8aj).
--
-- What changes (no new table, no new grant, no change to who may write):
--   1. Field staff (no money switch) now also receive a project record's `facts` key: owner / day-to-day contact, lot,
--      contract TYPE and signed date, open permits, up to 5 key dates, "needs input", each with its source. Before this
--      migration a non-money person got only name, address, team, contacts, createdAt, updatedAt of a project record.
--      private.hub_view (last re-created in 0023) and private.hub_view_as (0038) are re-created with 'facts' added to
--      that whitelist; nothing else in them changes. Every staff read path uses one of the two (hub_read, hub_read_many,
--      hub_changes_since, assistant_visible), so they all follow.
--      `factsMoney` (fee %, budget, labor rates, draw terms, contract clauses) and `notesArchive` (the old long text,
--      verbatim) stay money-only with no change: they are not on the whitelist.
--      Guests (Portals, shares) never get any of the three: their read paths only ever pass named keys (0022/0024 allow
--      lists, portal_project_docs: name + address); supabase/tests/portals.sql checks it.
--   2. Value checks on project records (projects/<id>), 0034-style: only the keys a save CHANGES are checked, so an old
--      long value that is merely kept never blocks a save (or the two-way sync):
--        address        text, at most 120 characters (the street address only);
--        facts          an object, at most 8,000 characters as JSON; contract.signed, permits[].date and dates[].date are
--                       real dates (private.hub_date_ok, 0034) or blank; at most 20 permits and 5 key dates;
--        factsMoney     an object, at most 8,000 characters; feePct blank or a number between 0 and 100;
--        notesArchive   an object, at most 40,000 characters.
--      Checked by a trigger on hub_docs (like 0041's hub_docs_co_affects), so it holds on every write path (website
--      saves, assistant approvals, the two-way sync, scripts) without re-creating private.hub_apply / hub_values_check.
--      Raises 22023 "That address …" / "That project fact …" (the website shows the message).
-- Not changed: hub_apply (0045), portal functions (0024 … 0049), write rules (project records: money people only).

-- ---------- 1. read rule: field staff also get `facts` ----------
create or replace function private.hub_view(cid uuid, p_parent text, d jsonb)
returns jsonb language sql stable security definer set search_path = '' as $$
  select case
    when d is null then null
    when private.can_money(cid) then d
    when p_parent = 'projects' then
      (select coalesce(jsonb_object_agg(e.key, e.value), '{}'::jsonb) from jsonb_each(d) e
        where e.key in ('name', 'address', 'team', 'contacts', 'facts', 'createdAt', 'updatedAt'))
    when jsonb_typeof(d) = 'object' and cardinality(private.hub_money_keys(p_parent)) > 0 then d - private.hub_money_keys(p_parent)
    else d
  end
$$;

create or replace function private.hub_view_as(p_money boolean, p_parent text, d jsonb)
returns jsonb language sql immutable set search_path = '' as $$
  select case
    when d is null then null
    when p_money then d
    when p_parent = 'projects' then
      (select coalesce(jsonb_object_agg(e.key, e.value), '{}'::jsonb) from jsonb_each(d) e
        where e.key in ('name', 'address', 'team', 'contacts', 'facts', 'createdAt', 'updatedAt'))
    when jsonb_typeof(d) = 'object' and cardinality(private.hub_money_keys(p_parent)) > 0 then d - private.hub_money_keys(p_parent)
    else d
  end
$$;

revoke all on function private.hub_view(uuid, text, jsonb), private.hub_view_as(boolean, text, jsonb) from public, anon;
grant execute on function private.hub_view(uuid, text, jsonb), private.hub_view_as(boolean, text, jsonb) to authenticated;

-- ---------- 2. value checks on project records ----------
-- Every date inside `facts` that the page shows as a date.
create or replace function private.project_facts_dates_ok(f jsonb)
returns boolean language sql immutable set search_path = '' as $$
  select private.hub_date_ok(f #> '{contract,signed}')
     and not exists (select 1 from jsonb_array_elements(case when jsonb_typeof(f -> 'permits') = 'array' then f -> 'permits' else '[]'::jsonb end) x
                      where jsonb_typeof(x) = 'object' and not private.hub_date_ok(x -> 'date'))
     and not exists (select 1 from jsonb_array_elements(case when jsonb_typeof(f -> 'dates') = 'array' then f -> 'dates' else '[]'::jsonb end) x
                      where jsonb_typeof(x) = 'object' and not private.hub_date_ok(x -> 'date'))
$$;

create or replace function private.project_facts_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
declare cur jsonb; v jsonb;
begin
  if new.parent is distinct from 'projects' or new.data is null or jsonb_typeof(new.data) <> 'object' then return new; end if;
  if tg_op = 'UPDATE' then cur := old.data;
  else select d.data into cur from public.hub_docs d where d.company_id = new.company_id and d.path = new.path; end if;
  cur := coalesce(cur, '{}'::jsonb);

  v := new.data -> 'address';
  if v is distinct from cur -> 'address' and v is not null and jsonb_typeof(v) <> 'null' then
    if jsonb_typeof(v) <> 'string' then
      raise exception 'That address isn''t text.' using errcode = '22023';
    end if;
    if char_length(v #>> '{}') > 120 then
      raise exception 'That address is too long (at most 120 characters). Put the street address only; owner, contract and permits go in Project facts.' using errcode = '22023';
    end if;
  end if;

  v := new.data -> 'facts';
  if v is distinct from cur -> 'facts' and v is not null and jsonb_typeof(v) <> 'null' then
    if jsonb_typeof(v) <> 'object' or char_length(v::text) > 8000 then
      raise exception 'That project fact list is too large or not a list (at most 8,000 characters).' using errcode = '22023';
    end if;
    if (jsonb_typeof(v -> 'permits') = 'array' and jsonb_array_length(v -> 'permits') > 20)
       or (jsonb_typeof(v -> 'dates') = 'array' and jsonb_array_length(v -> 'dates') > 5) then
      raise exception 'That project fact list has too many rows (at most 20 permits and 5 key dates).' using errcode = '22023';
    end if;
    if not private.project_facts_dates_ok(v) then
      raise exception 'That project fact has a date that isn''t a real date. Use YYYY-MM-DD.' using errcode = '22023';
    end if;
  end if;

  v := new.data -> 'factsMoney';
  if v is distinct from cur -> 'factsMoney' and v is not null and jsonb_typeof(v) <> 'null' then
    if jsonb_typeof(v) <> 'object' or char_length(v::text) > 8000 then
      raise exception 'That project fact list (money) is too large or not a list (at most 8,000 characters).' using errcode = '22023';
    end if;
    if (v ? 'feePct') and jsonb_typeof(v -> 'feePct') <> 'null'
       and not (jsonb_typeof(v -> 'feePct') = 'number' and (v ->> 'feePct')::numeric between 0 and 100) then
      raise exception 'That project fact (fee %%) must be a number between 0 and 100.' using errcode = '22023';
    end if;
  end if;

  v := new.data -> 'notesArchive';
  if v is distinct from cur -> 'notesArchive' and v is not null and jsonb_typeof(v) <> 'null' then
    if jsonb_typeof(v) <> 'object' or char_length(v::text) > 40000 then
      raise exception 'That project fact archive (older notes) is too large (at most 40,000 characters).' using errcode = '22023';
    end if;
  end if;
  return new;
end $$;
revoke all on function private.project_facts_dates_ok(jsonb), private.project_facts_guard() from public, anon, authenticated;

drop trigger if exists hub_docs_project_facts on public.hub_docs;
create trigger hub_docs_project_facts before insert or update on public.hub_docs
  for each row execute function private.project_facts_guard();
