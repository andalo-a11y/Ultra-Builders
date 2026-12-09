-- 0038: read many Project Hub lists in one call (speed, owner 2026-12-09 "it is all so slow"). owner OK 2026-12-09
-- (speed step 1); measured in the speed report (perf measure report, 2026-12-09).
--
-- Why: the Hub asks for ~130 lists when it opens (12 projects x 11 lists). /api/hub/read called hub_read() once per
-- list, so one page load made ~130 database calls, each checking staff and money access again for every record
-- (private.can_money() ran twice per row: once in the WHERE, once in hub_view()). Measured on the rehearsal copy with
-- live-size made-up data (1,685 records): 325-408 ms of database time per Hub load for the owner, 334 ms for field
-- staff, vs 5-7 ms (owner) / 24 ms (field) for the same rows read with one call that checks access once.
--
-- What: public.hub_read_many(company, parents[]) returns one JSON object {parent: [{id, data, v}, ...], ...} holding
-- exactly what hub_read(company, parent) returns (v: the record's version, 0034) for each asked-for parent that has rows (same rows, same money cut,
-- ordered by id). One value, not a set of rows: PostgREST cuts sets at 1,000 rows (max_rows), and a Hub load is ~1,700.
-- Access is checked once per call with the same helpers (private.is_staff, private.can_money). private.hub_view_as()
-- is hub_view() with the money switch passed in instead of looked up per row; supabase/tests/hub_read_many.sql checks
-- both give identical results for owner, office, field with and without the switch, another company, a stranger and
-- signed-out callers. At most 500 lists per call. No table, policy or grant on data changes. Nothing is stored.

create or replace function private.hub_view_as(p_money boolean, p_parent text, d jsonb)
returns jsonb language sql immutable set search_path = '' as $$
  select case
    when d is null then null
    when p_money then d
    when p_parent = 'projects' then
      (select coalesce(jsonb_object_agg(e.key, e.value), '{}'::jsonb) from jsonb_each(d) e
        where e.key in ('name', 'address', 'team', 'contacts', 'createdAt', 'updatedAt'))
    when jsonb_typeof(d) = 'object' and cardinality(private.hub_money_keys(p_parent)) > 0 then d - private.hub_money_keys(p_parent)
    else d
  end
$$;

create or replace function public.hub_read_many(p_company uuid, p_parents text[])
returns jsonb language sql stable security definer set search_path = '' as $$
  with me as materialized (select private.is_staff(p_company) as staff, private.can_money(p_company) as money),
  rows as (
    select d.parent, jsonb_agg(jsonb_build_object('id', d.doc_id, 'data', private.hub_view_as(me.money, d.parent, d.data), 'v', d.version) order by d.doc_id) as list
      from me cross join public.hub_docs d
     where me.staff
       and d.company_id = p_company
       and d.parent = any(p_parents[1:500])
       and (not d.money or me.money)
     group by d.parent
  )
  select coalesce(jsonb_object_agg(parent, list), '{}'::jsonb) from rows
$$;

revoke all on function private.hub_view_as(boolean, text, jsonb), public.hub_read_many(uuid, text[]) from public, anon;
grant execute on function private.hub_view_as(boolean, text, jsonb), public.hub_read_many(uuid, text[]) to authenticated;

-- ---------- photo links for a whole screen in one call (speed step 1, owner OK 2026-12-09) ----------
-- The Photos tab and the project covers asked /_blob/<id>?s=t once per picture (one server request each; on the live
-- site requests at the same moment can each start a new server copy, ~6 s). public.hub_file_links(company, ids, thumb)
-- answers, for each asked file id the person may open, which stored object to sign: the preview "<id>.thumb.jpg" when
-- thumb is asked and one was stored by the photo's own uploader or by the sync (created_by empty), else the file itself.
-- The website then signs them all in one storage call (src/lib/blob-links.ts). The same rules as /_blob: SECURITY
-- INVOKER, so hub_files' own read rule decides every row (company staff; money files only for money people, so field
-- staff without the switch never; another company, guests, portals and signed-out people get nothing; guests keep
-- /_blob ?p=). At most 1,000 ids per call. Nothing is stored; no table, policy or grant on data changes.
create or replace function public.hub_file_links(p_company uuid, p_ids text[], p_thumb boolean default true)
returns jsonb language sql stable security invoker set search_path = '' as $$
  with ids as (select distinct x from unnest(p_ids[1:1000]) x where x ~ '^[0-9a-f]{32}$'),
  f as (select h.id, h.content_type, h.created_by from public.hub_files h join ids on ids.x = h.id
         where h.company_id = p_company and h.stored),
  t as (select h.id, h.name, h.created_by from public.hub_files h
         where p_thumb and h.company_id = p_company and h.stored and h.content_type = 'image/jpeg'
           and h.name in (select f.id || '.thumb.jpg' from f))
  select coalesce(jsonb_agg(jsonb_build_object('id', f.id, 'type', f.content_type, 'object', coalesce(
           (select t.id from t where t.name = f.id || '.thumb.jpg' and t.id <> f.id and (t.created_by is null or t.created_by = f.created_by)
             order by t.id limit 1), f.id)) order by f.id), '[]'::jsonb)
    from f
$$;
revoke all on function public.hub_file_links(uuid, text[], boolean) from public, anon;
grant execute on function public.hub_file_links(uuid, text[], boolean) to authenticated;
