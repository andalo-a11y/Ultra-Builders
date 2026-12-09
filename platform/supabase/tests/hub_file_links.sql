-- hub_file_links (0038, speed step 1): one call names the objects to sign for a whole screen of photos. It must give
-- exactly what /_blob/<id>?s=t gives, one by one: a money photo (and its preview) never to field staff without the money
-- switch, nothing to another company, a stranger, a guest or a portal person, nothing signed out; a preview only when
-- stored by the photo's own uploader or by the sync, never one made by someone else; files not stored are left out.
-- Runs after hub_read_many.sql (company H: owner, office, field without the switch; company X). Own fixtures (ids 7x…).
\set ON_ERROR_STOP 1
set client_min_messages = warning;
create temp table failures (why text);
grant insert on failures to anon, authenticated;
create function pg_temp.login(u uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, false);
$$;
create function pg_temp.check(ok boolean, why text) returns void language plpgsql as $$
begin if not coalesce(ok, false) then insert into pg_temp.failures values (why); end if; end $$;
-- "<id>><object>" pairs the call answers, sorted, as one text
create function pg_temp.got(cid uuid, ids text[], thumb boolean default true) returns text language sql as $$
  select coalesce(string_agg(left(e ->> 'id', 4) || '>' || left(e ->> 'object', 4), ',' order by e ->> 'id'), '')
    from jsonb_array_elements(public.hub_file_links(cid, ids, thumb)) e
$$;
grant execute on all functions in schema pg_temp to anon, authenticated;
\o /dev/null
\set H 'c1000000-0000-0000-0000-000000000000'
\set X 'd1000000-0000-0000-0000-000000000000'
-- a guest of H's job 1 (a client), with no staff role anywhere
insert into auth.users (id, email) values ('c0000000-0000-0000-0000-00000000aaaa', 'client-links@h.test') on conflict do nothing;
insert into public.project_guests (project_id, user_id, company_id, role, org_name)
  values ('c2000000-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-00000000aaaa', :'H', 'client', 'Client') on conflict do nothing;
-- H: a field photo by field (7a) with its preview by field (7b); a money photo by office (7c) with its preview (7d, money
-- like its photo); a photo by the sync (7e) with a preview someone ELSE made (7f, not trusted) ; a PDF (70); a photo not
-- stored yet (71); a photo by owner (72) with a preview by the sync (73, trusted). X: a photo (7x) with preview (79).
insert into public.hub_files (company_id, id, name, content_type, size_bytes, money, stored, created_by) values
  (:'H', repeat('7a', 16), 'site.jpg',                        'image/jpeg', 2000000, false, true, 'c0000000-0000-0000-0000-000000000003'),
  (:'H', repeat('7b', 16), repeat('7a', 16) || '.thumb.jpg',  'image/jpeg', 30000,   false, true, 'c0000000-0000-0000-0000-000000000003'),
  (:'H', repeat('7c', 16), 'proof.jpg',                       'image/jpeg', 900000,  true,  true, 'c0000000-0000-0000-0000-000000000002'),
  (:'H', repeat('7d', 16), repeat('7c', 16) || '.thumb.jpg',  'image/jpeg', 20000,   true,  true, 'c0000000-0000-0000-0000-000000000002'),
  (:'H', repeat('7e', 16), 'synced.jpg',                      'image/jpeg', 2000000, false, true, null),
  (:'H', repeat('7f', 16), repeat('7e', 16) || '.thumb.jpg',  'image/jpeg', 20000,   false, true, 'c0000000-0000-0000-0000-000000000003'),
  (:'H', repeat('70', 16), 'plan.pdf',                        'application/pdf', 4000000, false, true, null),
  (:'H', repeat('71', 16), 'later.jpg',                       'image/jpeg', 100,     false, false, null),
  (:'H', repeat('72', 16), 'owner.jpg',                       'image/jpeg', 2000000, false, true, 'c0000000-0000-0000-0000-000000000001'),
  (:'H', repeat('73', 16), repeat('72', 16) || '.thumb.jpg',  'image/jpeg', 20000,   false, true, null),
  (:'X', repeat('78', 16), 'x.jpg',                           'image/jpeg', 2000000, false, true, null),
  (:'X', repeat('79', 16), repeat('78', 16) || '.thumb.jpg',  'image/jpeg', 20000,   false, true, null)
on conflict do nothing;
create temp table asks as select array[repeat('7a', 16), repeat('7c', 16), repeat('7e', 16), repeat('70', 16), repeat('71', 16), repeat('72', 16),
  repeat('78', 16), 'not-an-id', repeat('00', 16)] as a;
grant select on asks to anon, authenticated;

-- owner and office: every stored H file; trusted previews only (7a→7b, 7c→7d, 72→73; 7e keeps itself: 7f is someone else's)
select pg_temp.login('c0000000-0000-0000-0000-000000000001'); set role authenticated;
select pg_temp.check(pg_temp.got(:'H', (select a from asks)) = '7070>7070,7272>7373,7a7a>7b7b,7c7c>7d7d,7e7e>7e7e', 'owner: ' || pg_temp.got(:'H', (select a from asks)));
select pg_temp.check(pg_temp.got(:'H', (select a from asks), false) = '7070>7070,7272>7272,7a7a>7a7a,7c7c>7c7c,7e7e>7e7e', 'owner, full files: ' || pg_temp.got(:'H', (select a from asks), false));
select pg_temp.check(pg_temp.got(:'X', (select a from asks)) = '', 'H owner gets X files');
reset role;
select pg_temp.login('c0000000-0000-0000-0000-000000000002'); set role authenticated;
select pg_temp.check(pg_temp.got(:'H', (select a from asks)) = '7070>7070,7272>7373,7a7a>7b7b,7c7c>7d7d,7e7e>7e7e', 'office: ' || pg_temp.got(:'H', (select a from asks)));
reset role;
-- field without the money switch: never the money photo, never its preview
select pg_temp.login('c0000000-0000-0000-0000-000000000003'); set role authenticated;
select pg_temp.check(pg_temp.got(:'H', (select a from asks)) = '7070>7070,7272>7373,7a7a>7b7b,7e7e>7e7e', 'field without money: ' || pg_temp.got(:'H', (select a from asks)));
select pg_temp.check(pg_temp.got(:'H', array[repeat('7d', 16)]) = '', 'field without money gets the money preview by its own id');
reset role;
-- … with the switch: the money photo too
update public.company_members set money = true where user_id = 'c0000000-0000-0000-0000-000000000003' and company_id = :'H';
select pg_temp.login('c0000000-0000-0000-0000-000000000003'); set role authenticated;
select pg_temp.check(pg_temp.got(:'H', (select a from asks)) = '7070>7070,7272>7373,7a7a>7b7b,7c7c>7d7d,7e7e>7e7e', 'field with money: ' || pg_temp.got(:'H', (select a from asks)));
reset role;
update public.company_members set money = false where user_id = 'c0000000-0000-0000-0000-000000000003' and company_id = :'H';
-- another company's owner: nothing of H, its own X file
select pg_temp.login('d0000000-0000-0000-0000-000000000001'); set role authenticated;
select pg_temp.check(pg_temp.got(:'H', (select a from asks)) = '', 'other company gets H files');
select pg_temp.check(pg_temp.got(:'X', (select a from asks)) = '7878>7979', 'X owner, own file: ' || pg_temp.got(:'X', (select a from asks)));
reset role;
-- a guest of H's job, and a stranger: nothing (guests keep /_blob ?p=, which checks their share)
select pg_temp.login('c0000000-0000-0000-0000-00000000aaaa'); set role authenticated;
select pg_temp.check(pg_temp.got(:'H', (select a from asks)) = '', 'a guest gets H files');
reset role;
select pg_temp.login('e0000000-0000-0000-0000-00000000dead'); set role authenticated;
select pg_temp.check(pg_temp.got(:'H', (select a from asks)) = '', 'a stranger gets H files');
reset role;
-- signed out: may not even call it
set role anon;
do $$ begin perform public.hub_file_links('c1000000-0000-0000-0000-000000000000', array[repeat('7a', 16)]); insert into pg_temp.failures values ('anon may call hub_file_links');
  exception when insufficient_privilege then null; end $$;
reset role;
-- at most 1,000 ids are looked at
select pg_temp.login('c0000000-0000-0000-0000-000000000001'); set role authenticated;
select pg_temp.check(jsonb_array_length(public.hub_file_links(:'H', array_fill('x'::text, array[5000]) || array[repeat('7a', 16)])) = 0, 'more than 1,000 ids are read');
reset role;
-- clean up (later suites count H's files)
delete from public.hub_files where id ~ '^7[0-9a-f]{31}$' and id in (repeat('7a', 16), repeat('7b', 16), repeat('7c', 16), repeat('7d', 16), repeat('7e', 16), repeat('7f', 16),
  repeat('70', 16), repeat('71', 16), repeat('72', 16), repeat('73', 16), repeat('78', 16), repeat('79', 16));
delete from public.project_guests where user_id = 'c0000000-0000-0000-0000-00000000aaaa';

\o
select case when count(*) = 0 then 'ALL HUB_FILE_LINKS TESTS PASSED' else 'FAILED: ' || string_agg(why, '; ') end from pg_temp.failures;
do $$ begin if exists (select 1 from pg_temp.failures) then raise exception 'hub_file_links tests failed'; end if; end $$;
