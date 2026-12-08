-- 0032 photo previews (speed, 2026-12-09): only the company's own sync key can list photos or register previews;
-- a preview keeps its photo's money setting (field staff never get a preview of a money photo, in the table or in
-- storage); previews never take over another file's id; the website roles can't write hub_files rows themselves, so
-- an empty created_by (the trusted "made by the Hub's sync" marker the /_blob preview rule relies on) can't be forged.
-- Uses company H (owner/office/field) and X from hardening.sql. Runs last: it replaces H's sync key.
\set ON_ERROR_STOP 1
set client_min_messages = warning;

create temp table failures (why text);
grant insert on failures to anon, authenticated;
create function pg_temp.login(u uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, false);
$$;
create function pg_temp.key(tok text) returns void language sql as $$
  select set_config('request.headers', json_build_object('x-hub-sync-token', tok)::text, false);
$$;
create function pg_temp.blocked(sql text, why text) returns void language plpgsql as $$
begin
  begin
    execute sql;
    raise exception 'ATTACK-SUCCEEDED';
  exception when others then
    if sqlerrm = 'ATTACK-SUCCEEDED' then insert into pg_temp.failures values (why); end if;
  end;
end $$;
create function pg_temp.allowed(sql text, why text) returns void language plpgsql as $$
begin
  execute sql;
exception when others then
  insert into pg_temp.failures values (why || ' — ' || sqlerrm);
end $$;
create function pg_temp.check(ok boolean, why text) returns void language plpgsql as $$
begin if not coalesce(ok, false) then insert into pg_temp.failures values (why); end if; end $$;
grant execute on all functions in schema pg_temp to anon, authenticated;
create temp table keys (company text, tok text);
grant select, insert on keys to anon, authenticated;
\o /dev/null

-- fixtures (as the database owner): H photos — a big field photo, a big money photo (payment proof), a small photo,
-- a PDF — and one X photo
insert into public.hub_files (company_id, id, name, content_type, size_bytes, money, stored, created_by) values
  ('c1000000-0000-0000-0000-000000000000', repeat('a1', 16), 'site.jpg',  'image/jpeg', 2600000, false, true, 'c0000000-0000-0000-0000-000000000003'),
  ('c1000000-0000-0000-0000-000000000000', repeat('b1', 16), 'proof.png', 'image/png',  900000,  true,  true, 'c0000000-0000-0000-0000-000000000002'),
  ('c1000000-0000-0000-0000-000000000000', repeat('c1', 16), 'tiny.jpg',  'image/jpeg', 40000,   false, true, null),
  ('c1000000-0000-0000-0000-000000000000', repeat('d1', 16), 'plan.pdf',  'application/pdf', 4000000, false, true, null),
  ('c1000000-0000-0000-0000-000000000000', repeat('e1', 16), 'other.jpg', 'image/jpeg', 100, false, true, null),
  ('d1000000-0000-0000-0000-000000000000', repeat('f1', 16), 'x.jpg',     'image/jpeg', 3000000, false, true, null)
on conflict do nothing;

select pg_temp.login('c0000000-0000-0000-0000-000000000001');
set role authenticated;
insert into pg_temp.keys select 'H', public.hub_new_sync_key('c1000000-0000-0000-0000-000000000000');
reset role;
select pg_temp.login('d0000000-0000-0000-0000-000000000001');
set role authenticated;
insert into pg_temp.keys select 'X', public.hub_new_sync_key('d1000000-0000-0000-0000-000000000000');
reset role;
select set_config('request.jwt.claims', '', false);

-- ---------- no key / wrong key / the website roles ----------
set role anon;
select pg_temp.key('');
select pg_temp.check((select count(*) from public.hub_sync_thumb_todo(0)) = 0, 'no key lists photos');
select pg_temp.blocked($q$select public.hub_sync_thumb_add(repeat('a1', 16), repeat('17', 16), 1000)$q$, 'no key registers a preview');
select pg_temp.key(repeat('0', 64));
select pg_temp.blocked($q$select public.hub_sync_thumb_add(repeat('a1', 16), repeat('17', 16), 1000)$q$, 'wrong key registers a preview');
reset role;
select set_config('request.headers', '', false);
select pg_temp.login('c0000000-0000-0000-0000-000000000001');
set role authenticated;
select pg_temp.check((select count(*) from public.hub_sync_thumb_todo(0)) = 0, 'owner (no key) lists photos through the sync function');
select pg_temp.blocked($q$select public.hub_sync_thumb_add(repeat('a1', 16), repeat('17', 16), 1000)$q$, 'owner (no key) registers a preview through the sync function');
reset role;
select pg_temp.check(not has_table_privilege('authenticated', 'public.hub_files', 'insert') and not has_table_privilege('authenticated', 'public.hub_files', 'update')
                     and not has_table_privilege('anon', 'public.hub_files', 'insert'), 'website roles can write hub_files rows (created_by could be forged empty)');

-- ---------- X's key sees and touches only X ----------
select set_config('request.jwt.claims', '', false);
set role anon;
select pg_temp.key((select tok from pg_temp.keys where company = 'X'));
select pg_temp.check(not exists (select 1 from public.hub_sync_thumb_todo(0) where id <> repeat('f1', 16)), 'X key lists another company''s photos');
select pg_temp.blocked($q$select public.hub_sync_thumb_add(repeat('a1', 16), repeat('27', 16), 1000)$q$, 'X key adds a preview to H''s photo');

-- ---------- H's key ----------
select pg_temp.key((select tok from pg_temp.keys where company = 'H'));
select pg_temp.check((select array_agg(id order by id) from public.hub_sync_thumb_todo(300000)) = array[repeat('a1', 16), repeat('b1', 16)], 'todo is not exactly the two big photos (small photo, PDF or other company listed?)');
select pg_temp.allowed($q$select public.hub_sync_thumb_add(repeat('a1', 16), repeat('17', 16), 30000)$q$, 'H key registers a preview of a field photo');
select pg_temp.allowed($q$select public.hub_sync_thumb_add(repeat('b1', 16), repeat('27', 16), 30000)$q$, 'H key registers a preview of a money photo');
select pg_temp.blocked($q$select public.hub_sync_thumb_add(repeat('a1', 16), repeat('c1', 16), 30000)$q$, 'a preview takes over another file''s id');
select pg_temp.blocked($q$select public.hub_sync_thumb_add(repeat('d1', 16), repeat('37', 16), 30000)$q$, 'a preview of a PDF');
select pg_temp.blocked($q$select public.hub_sync_thumb_add(repeat('97', 16), repeat('37', 16), 30000)$q$, 'a preview of a file that does not exist');
select pg_temp.blocked($q$select public.hub_sync_thumb_add(repeat('a1', 16), repeat('37', 16), 99999999)$q$, 'a 99 MB preview');
select pg_temp.blocked($q$select public.hub_sync_thumb_add(repeat('a1', 16), 'not-an-id', 1000)$q$, 'a preview with a bad id');
-- not stored yet: still to do; once stored: done
select pg_temp.check((select count(*) from public.hub_sync_thumb_todo(300000)) = 2, 'a photo whose preview is not stored yet is no longer listed');
select public.hub_mark_stored(array[repeat('17', 16), repeat('27', 16)]);
select pg_temp.check((select count(*) from public.hub_sync_thumb_todo(300000)) = 0, 'photos with a stored preview still listed');
reset role;
select set_config('request.headers', '', false);
select pg_temp.check((select money from public.hub_files where id = repeat('17', 16)) = false and (select money from public.hub_files where id = repeat('27', 16)) = true,
                     'a preview does not keep its photo''s money setting');
select pg_temp.check((select created_by is null and name = repeat('a1', 16) || '.thumb.jpg' from public.hub_files where id = repeat('17', 16)), 'a sync preview is not marked as the sync''s (empty created_by, <photo>.thumb.jpg)');

-- ---------- who sees the previews (table and storage) ----------
insert into storage.buckets (id, name) values ('hub-files', 'hub-files') on conflict do nothing;
insert into storage.objects (bucket_id, name) values
  ('hub-files', 'c1000000-0000-0000-0000-000000000000/' || repeat('17', 16)),
  ('hub-files', 'c1000000-0000-0000-0000-000000000000/' || repeat('27', 16));
select pg_temp.login('c0000000-0000-0000-0000-000000000003');   -- field, no money switch
set role authenticated;
select pg_temp.check(exists (select 1 from public.hub_files where id = repeat('17', 16)), 'field staff can''t see the preview of a field photo');
select pg_temp.check(not exists (select 1 from public.hub_files where id = repeat('27', 16)), 'field staff see the preview of a money photo');
select pg_temp.check(exists (select 1 from storage.objects where name like '%/' || repeat('17', 16)), 'field staff can''t open the preview of a field photo');
select pg_temp.check(not exists (select 1 from storage.objects where name like '%/' || repeat('27', 16)), 'field staff open the preview of a money photo');
reset role;
select pg_temp.login('c0000000-0000-0000-0000-000000000002');   -- office
set role authenticated;
select pg_temp.check(exists (select 1 from storage.objects where name like '%/' || repeat('27', 16)), 'office can''t open the preview of a money photo');
reset role;
select pg_temp.login('d0000000-0000-0000-0000-000000000001');   -- X owner
set role authenticated;
select pg_temp.check(not exists (select 1 from public.hub_files where id in (repeat('17', 16), repeat('27', 16))), 'another company sees H previews');
select pg_temp.check(not exists (select 1 from storage.objects where name like 'c1000000-%'), 'another company opens H previews');
reset role;
select set_config('request.jwt.claims', '', false);

\o
do $$
declare r record; n int := 0;
begin
  for r in select why from pg_temp.failures loop
    raise warning 'PREVIEW HOLE: %', r.why; n := n + 1;
  end loop;
  if n > 0 then raise exception '% preview test(s) failed', n; end if;
end $$;
select 'ALL PREVIEW TESTS PASSED' as result;
