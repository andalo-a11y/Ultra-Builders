-- 0026: answer edit conflicts at once, and fix files left office-only by the two-way sync (2026-12-08)
--
-- 1. Conflicts (bug D in scripts/rehearsal/COVERAGE.md). When a record changed since it was read, private.hub_apply
--    raised SQLSTATE 40001. The database API (PostgREST) treats 40001 as "retry the transaction" and retries it by
--    itself, forever: the person (website) or script waited 60 s for a gateway timeout while the database kept failing
--    the same write. Now it raises PT409, which the API answers at once as HTTP 409 ("someone else just changed this").
--    Same body as 0004 otherwise. assistant_decide (same body as 0023) catches both codes.
-- 2. One-time fix (bug C). The two-way sync registered a record's files only AFTER writing the record, so the rule in
--    hub_apply that makes files on non-money records visible to field staff never saw them: synced photos and files
--    stayed money-only (office only), so field staff and shared client/sub pages could not open them. The sync now
--    registers files first; this clears the flag on files already affected, with the same rule as 0020: only files used
--    by a non-money project record and by no money record (invoices, draws, estimates, change orders… keep theirs).
-- No new data, tables or fields.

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
  -- version check (the sync always sends one; -1 means "must not exist yet")
  if p_base is not null and p_base <> coalesce(cur.version, -1) then
    raise exception 'changed by someone else since you read it (now version %)', coalesce(cur.version, -1) using errcode = 'PT409';
  end if;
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
  -- files used by a record field staff can see become visible to field staff (project records excluded:
  -- field staff only get a project's name and address)
  if not private.hub_is_money(p) and k > 2 then
    update public.hub_files f set money = false
     where f.company_id = cid and f.money and strpos(newdata::text, f.id) > 0;
  end if;
  return s;
end $$;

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
      when sqlstate '40001' or sqlstate 'PT409' then st := 'stale';     -- the record changed since the suggestion was made
      when others then st := 'failed'; p_note := left(coalesce(p_note, '') || ' [' || sqlerrm || ']', 2000);
    end;
  end if;
  update public.assistant_proposals set status = st, decided_by = (select auth.uid()), decided_at = now(),
         note = left(coalesce(p_note, ''), 2000) where id = p_id;
  return st;
end $$;

-- ---------- one-time fix: files used only by non-money records ----------
update public.hub_files f set money = false
 where f.money
   and exists (select 1 from public.hub_docs d
                where d.company_id = f.company_id and not d.money
                  and d.path ~ '^projects/[^/]+/[^/]+/[^/]+$'
                  and strpos(d.data::text, f.id) > 0)
   and not exists (select 1 from public.hub_docs m
                    where m.company_id = f.company_id and m.money and strpos(m.data::text, f.id) > 0);
