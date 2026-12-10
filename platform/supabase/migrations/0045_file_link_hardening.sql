-- 0045: money files can no longer be unlocked by putting their id in a field-visible record (reported by the automated
-- AI testers on 2026-12-10; tests in supabase/tests/file_link_hardening.sql). No new tables, fields or personal data.
--
-- The bug. private.hub_apply (the one write path every Hub change goes through; last re-created in 0034) turns a money
-- file (a bill, draw or estimate PDF, payment proof… hub_files.money) into an ordinary file the moment ANY non-money
-- record (punch item, schedule phase, event, photo, document, RFI…) contains its id. So a field worker WITHOUT the
-- "Can handle money" switch could paste a bill PDF's id into a punch item they may edit, and every field staff member
-- could then open that bill (and a sub or client the punch list is shared with, through private.hub_guest_file_ok).
-- A client's or sub's own RFI question (guest_rfi_submit) went through the same path. The 0020 and 0026 one-time
-- fixes already followed the intended rule ("a file also on a money record stays office-only"); the live write did not.
--
-- The fix: hub_apply makes a money file ordinary only when ALL of these hold:
--   1. the write ADDS the file id to the record (it was not in the stored record already), so a field worker who plants
--      an id can't get it unlocked later when the office edits that punch item for another reason;
--   2. the writer may already open the file: someone with money access (owner/admin/office, or the money switch:
--      private.can_money as the signed-in person), or the company's own two-way sync (source 'sync', no person). Field
--      staff without the switch, clients and subs (guests are never money people) can't unlock anything;
--   3. no money record (hub_docs.money: invoices, estimates, draws, changeOrders, review, jobcost, and review/runs/ops;
--      private.hub_is_money) contains the file id: a file on a bill, draw, estimate, change order… stays money-only
--      even when a field-visible record also shows it.
-- Everything else in hub_apply is 0034's body, unchanged. Files already made ordinary are not changed by this
-- migration (we can't tell an old legitimate unlock from an attack). To review them, run as the owner in the SQL
-- editor (read-only): ordinary files that a money record also uses —
--   select f.company_id, f.id, f.name, f.created_by from public.hub_files f
--    where not f.money and exists (select 1 from public.hub_docs m where m.company_id = f.company_id and m.money
--                                     and strpos(m.data::text, f.id) > 0);

create or replace function private.hub_apply(cid uuid, p text, p_op text, p_data jsonb, p_base bigint,
                                             p_actor uuid, p_actor_name text, p_source text)
returns bigint language plpgsql volatile security definer set search_path = '' as $$
declare
  cur public.hub_docs%rowtype;
  parts text[] := string_to_array(p, '/');
  k int := array_length(parts, 1);
  newdata jsonb;
  s bigint;
begin
  if not private.hub_is_live(cid) then
    raise exception 'The Project Hub is still a read-only copy. Make changes in the Projects app for now.' using errcode = '42501';
  end if;
  if p_op not in ('set', 'merge', 'delete') then raise exception 'unknown change type'; end if;
  if p_op <> 'delete' and (p_data is null or jsonb_typeof(p_data) <> 'object') then raise exception 'send the record as an object'; end if;
  select * into cur from public.hub_docs where company_id = cid and path = p for update;
  -- version check (the sync always sends one; -1 means "must not exist yet"). PT409, never 40001 (bug D).
  if p_base is not null and p_base <> coalesce(cur.version, -1) then
    raise exception 'changed by someone else since you read it (now version %)', coalesce(cur.version, -1) using errcode = 'PT409';
  end if;
  perform private.hub_values_check(p, p_op, p_data, cur.data);
  if p_op = 'delete' then
    if cur.path is null then return coalesce(p_base, 0); end if;
    insert into public.hub_changes (company_id, path, parent, doc_id, op, before, after, money, actor, actor_name, source)
    values (cid, p, cur.parent, cur.doc_id, 'delete', cur.data, null, cur.money, p_actor, p_actor_name, p_source)
    returning seq into s;
    delete from public.hub_docs where company_id = cid and path = p;
    return s;
  end if;
  newdata := case when p_op = 'merge' then coalesce(cur.data, '{}'::jsonb) || p_data else p_data end;
  if cur.path is not null and cur.data = newdata then return cur.version; end if;   -- nothing changed
  insert into public.hub_changes (company_id, path, parent, doc_id, op, before, after, money, actor, actor_name, source)
  values (cid, p, array_to_string(parts[1:k - 1], '/'), parts[k], 'set', cur.data, newdata, private.hub_is_money(p), p_actor, p_actor_name, p_source)
  returning seq into s;
  insert into public.hub_docs (company_id, path, parent, doc_id, data, money, version, updated_by, updated_by_name, synced_at)
  values (cid, p, array_to_string(parts[1:k - 1], '/'), parts[k], newdata, private.hub_is_money(p), s, p_actor, p_actor_name, now())
  on conflict (company_id, path) do update
    set data = excluded.data, money = excluded.money, version = excluded.version,
        updated_by = excluded.updated_by, updated_by_name = excluded.updated_by_name, synced_at = now();
  -- A money file this write ADDS to a record field staff can see becomes visible to field staff (project records
  -- excluded: field staff only get a project's name and address), but only when the writer may already open it (money
  -- access, or the company's own sync) and no money record uses it (0045).
  if not private.hub_is_money(p) and k > 2
     and ((p_source = 'sync' and p_actor is null) or private.can_money(cid)) then
    update public.hub_files f set money = false
     where f.company_id = cid and f.money and strpos(newdata::text, f.id) > 0
       and (cur.data is null or strpos(cur.data::text, f.id) = 0)
       and not exists (select 1 from public.hub_docs m
                        where m.company_id = cid and m.money and strpos(m.data::text, f.id) > 0);
  end if;
  return s;
end $$;
revoke all on function private.hub_apply(uuid, text, text, jsonb, bigint, uuid, text, text) from public, anon, authenticated;
