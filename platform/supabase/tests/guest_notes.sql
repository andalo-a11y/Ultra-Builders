-- Schedule notes from clients and subs (0013). Attack cases first.
\set ON_ERROR_STOP 1
set client_min_messages = warning;
create temp table failures (why text);
grant insert on failures to anon, authenticated, service_role;
create function pg_temp.login(u uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, false);
$$;
create function pg_temp.blocked(sql text, why text) returns void language plpgsql as $$
begin
  begin execute sql; raise exception 'ATTACK-SUCCEEDED';
  exception when others then if sqlerrm = 'ATTACK-SUCCEEDED' then insert into pg_temp.failures values (why); end if; end;
end $$;
create function pg_temp.allowed(sql text, why text) returns void language plpgsql as $$
begin execute sql; exception when others then insert into pg_temp.failures values (why || ' — ' || sqlerrm); end $$;
create function pg_temp.check(ok boolean, why text) returns void language plpgsql as $$
begin if not coalesce(ok, false) then insert into pg_temp.failures values (why); end if; end $$;
grant execute on all functions in schema pg_temp to anon, authenticated, service_role;
\o /dev/null

-- company C: owner (d1), office (d2), field assigned to P (d3), field NOT assigned (d4);
-- guests on P: client (d5), sub (d6), second sub (d7), architect (d8); client on other project Q (d9); company Y owner (da)
insert into auth.users (id, email) values
 ('93000000-0000-0000-0000-0000000000d1','o@gn.test'), ('93000000-0000-0000-0000-0000000000d2','f@gn.test'),
 ('93000000-0000-0000-0000-0000000000d3','a@gn.test'), ('93000000-0000-0000-0000-0000000000d4','u@gn.test'),
 ('93000000-0000-0000-0000-0000000000d5','c@gn.test'), ('93000000-0000-0000-0000-0000000000d6','s@gn.test'),
 ('93000000-0000-0000-0000-0000000000d7','t@gn.test'), ('93000000-0000-0000-0000-0000000000d8','r@gn.test'),
 ('93000000-0000-0000-0000-0000000000d9','q@gn.test'), ('93000000-0000-0000-0000-0000000000da','z@gn.test');
insert into public.companies (id, name) values ('9b000000-0000-0000-0000-000000000001','GC'), ('9b000000-0000-0000-0000-000000000002','GY');
insert into public.company_members (company_id, user_id, role) values
 ('9b000000-0000-0000-0000-000000000001','93000000-0000-0000-0000-0000000000d1','owner'),
 ('9b000000-0000-0000-0000-000000000001','93000000-0000-0000-0000-0000000000d2','office'),
 ('9b000000-0000-0000-0000-000000000001','93000000-0000-0000-0000-0000000000d3','field'),
 ('9b000000-0000-0000-0000-000000000001','93000000-0000-0000-0000-0000000000d4','field'),
 ('9b000000-0000-0000-0000-000000000002','93000000-0000-0000-0000-0000000000da','owner');
insert into public.projects (id, company_id, name) values
 ('9c000000-0000-0000-0000-000000000001','9b000000-0000-0000-0000-000000000001','GN job P'),
 ('9c000000-0000-0000-0000-000000000002','9b000000-0000-0000-0000-000000000001','GN job Q');
insert into public.project_assignments (project_id, user_id, company_id) values
 ('9c000000-0000-0000-0000-000000000001','93000000-0000-0000-0000-0000000000d3','9b000000-0000-0000-0000-000000000001');
insert into public.project_guests (project_id, user_id, company_id, role, org_name) values
 ('9c000000-0000-0000-0000-000000000001','93000000-0000-0000-0000-0000000000d5','9b000000-0000-0000-0000-000000000001','client', null),
 ('9c000000-0000-0000-0000-000000000001','93000000-0000-0000-0000-0000000000d6','9b000000-0000-0000-0000-000000000001','sub', 'Sparks Electric'),
 ('9c000000-0000-0000-0000-000000000001','93000000-0000-0000-0000-0000000000d7','9b000000-0000-0000-0000-000000000001','sub', 'Pipe Co'),
 ('9c000000-0000-0000-0000-000000000001','93000000-0000-0000-0000-0000000000d8','9b000000-0000-0000-0000-000000000001','architect', null),
 ('9c000000-0000-0000-0000-000000000002','93000000-0000-0000-0000-0000000000d9','9b000000-0000-0000-0000-000000000001','client', null);
create temp table ids (k text primary key, v uuid);
grant all on ids to authenticated;

-- ===== the client adds a visit; the sub adds an on-site day =====
set role authenticated; select pg_temp.login('93000000-0000-0000-0000-0000000000d5');
select pg_temp.allowed($q$insert into ids select 'visit', public.guest_note_save('9c000000-0000-0000-0000-000000000001', null, 'visit', ' In town ', 'Staying at the house', '2026-12-18', '2026-12-20')$q$, 'client: add visit');
reset role;
set role authenticated; select pg_temp.login('93000000-0000-0000-0000-0000000000d6');
select pg_temp.allowed($q$insert into ids select 'onsite', public.guest_note_save('9c000000-0000-0000-0000-000000000001', null, 'on_site', 'Rough-in', '', '2026-12-15', null)$q$, 'sub: add on-site day');
-- the sub can't see the client's travel dates
select pg_temp.check((select count(*) from public.guest_notes) = 1, 'sub sees notes other than its own (client travel dates?)');
select pg_temp.blocked($q$select public.guest_note_save('9c000000-0000-0000-0000-000000000001', (select v from ids where k='visit'), 'visit', 'moved', '', '2026-12-01', null)$q$, 'sub edited the client note');
select pg_temp.blocked($q$select public.guest_note_delete((select v from ids where k='visit'))$q$, 'sub deleted the client note');
select pg_temp.blocked($q$select public.guest_note_mark((select v from ids where k='visit'), 'dismissed')$q$, 'sub marked a note');
select pg_temp.blocked($q$insert into public.guest_notes (company_id, project_id, author_id, author_role, kind, title) values ('9b000000-0000-0000-0000-000000000001','9c000000-0000-0000-0000-000000000001','93000000-0000-0000-0000-0000000000d5','client','note','spoofed as client')$q$, 'sub inserted directly, posing as the client');
select pg_temp.blocked($q$update public.guest_notes set status = 'scheduled' where true returning 1/0$q$, 'sub updated directly');
reset role;

-- ===== other guests =====
set role authenticated; select pg_temp.login('93000000-0000-0000-0000-0000000000d7');   -- second sub
select pg_temp.check((select count(*) from public.guest_notes) = 0, 'second sub sees other people''s notes');
reset role;
set role authenticated; select pg_temp.login('93000000-0000-0000-0000-0000000000d8');   -- architect
select pg_temp.check((select count(*) from public.guest_notes) = 0, 'architect sees notes');
select pg_temp.blocked($q$select public.guest_note_save('9c000000-0000-0000-0000-000000000001', null, 'note', 'x', '', null, null)$q$, 'architect added a note');
reset role;
set role authenticated; select pg_temp.login('93000000-0000-0000-0000-0000000000d9');   -- client on project Q only
select pg_temp.check((select count(*) from public.guest_notes) = 0, 'client of another project sees notes');
select pg_temp.blocked($q$select public.guest_note_save('9c000000-0000-0000-0000-000000000001', null, 'note', 'x', '', null, null)$q$, 'client of Q added a note to P');
reset role;

-- ===== staff =====
set role authenticated; select pg_temp.login('93000000-0000-0000-0000-0000000000d4');   -- field, not on P
select pg_temp.check((select count(*) from public.guest_notes) = 0, 'unassigned field crew sees P notes');
select pg_temp.blocked($q$select public.guest_note_mark((select v from ids where k='visit'), 'seen')$q$, 'unassigned field marked a note');
select pg_temp.blocked($q$select public.guest_note_save('9c000000-0000-0000-0000-000000000001', null, 'note', 'staff pretending', '', null, null)$q$, 'staff added a guest note');
reset role;
set role authenticated; select pg_temp.login('93000000-0000-0000-0000-0000000000da');   -- other company owner
select pg_temp.check((select count(*) from public.guest_notes) = 0, 'other company sees notes');
select pg_temp.blocked($q$select public.guest_note_mark((select v from ids where k='visit'), 'seen')$q$, 'other company marked a note');
reset role;
set role anon;
select pg_temp.blocked($q$select 1/count(*) from public.guest_notes$q$, 'anon read notes');
select pg_temp.blocked($q$select public.guest_note_save('9c000000-0000-0000-0000-000000000001', null, 'note', 'x', '', null, null)$q$, 'anon added a note');
reset role;
set role authenticated; select pg_temp.login('93000000-0000-0000-0000-0000000000d3');   -- field assigned to P
select pg_temp.check((select count(*) from public.guest_notes) = 2, 'assigned field should see both notes');
select pg_temp.allowed($q$select public.guest_note_mark((select v from ids where k='onsite'), 'seen')$q$, 'assigned field: mark seen');
reset role;
set role authenticated; select pg_temp.login('93000000-0000-0000-0000-0000000000d2');   -- office
select pg_temp.check((select count(*) from public.guest_notes) = 2, 'office should see both notes');
select pg_temp.check((select author_role::text || '/' || coalesce(author_org, '') from public.guest_notes where id = (select v from ids where k='onsite')) = 'sub/Sparks Electric', 'author role/org not taken from the guest row');
select pg_temp.allowed($q$select public.guest_note_mark((select v from ids where k='visit'), 'scheduled')$q$, 'office: mark scheduled');
select pg_temp.blocked($q$select public.guest_note_mark((select v from ids where k='visit'), 'approved')$q$, 'office: unknown status accepted');
reset role;

-- ===== the authors =====
set role authenticated; select pg_temp.login('93000000-0000-0000-0000-0000000000d5');   -- client
select pg_temp.check((select count(*) from public.guest_notes) = 1, 'client should see only its own note');
select pg_temp.check((select string_agg(title || '|' || status, ',') from public.guest_notes) = 'In town|scheduled', 'client should see its note, trimmed, with its status');
select pg_temp.blocked($q$select public.guest_note_save('9c000000-0000-0000-0000-000000000001', (select v from ids where k='visit'), 'visit', 'changed after scheduling', '', '2026-12-18', null)$q$, 'client edited a note already added to the schedule');
select pg_temp.blocked($q$select public.guest_note_save('9c000000-0000-0000-0000-000000000001', null, 'visit', 'no date', '', null, null)$q$, 'visit without a date accepted');
select pg_temp.blocked($q$select public.guest_note_save('9c000000-0000-0000-0000-000000000001', null, 'visit', 'backwards', '', '2026-12-20', '2026-12-18')$q$, 'end before start accepted');
select pg_temp.blocked($q$select public.guest_note_save('9c000000-0000-0000-0000-000000000001', null, 'visit', 'two years', '', '2026-01-01', '2027-12-31')$q$, 'over a year long accepted');
select pg_temp.blocked($q$select public.guest_note_save('9c000000-0000-0000-0000-000000000001', null, 'note', '', '', null, null)$q$, 'empty title accepted');
select pg_temp.blocked($q$select public.guest_note_save('9c000000-0000-0000-0000-000000000001', null, 'note', repeat('t', 121), '', null, null)$q$, '121-char title accepted');
select pg_temp.blocked($q$select public.guest_note_save('9c000000-0000-0000-0000-000000000001', null, 'note', 'long', repeat('d', 1001), null, null)$q$, '1001-char details accepted');
select pg_temp.blocked($q$select public.guest_note_save('9c000000-0000-0000-0000-000000000001', null, 'party', 'x', '', null, null)$q$, 'unknown kind accepted');
select pg_temp.allowed($q$insert into ids select 'note', public.guest_note_save('9c000000-0000-0000-0000-000000000001', null, 'note', 'Gate code changed', 'Ask me for the new one', null, null)$q$, 'client: add undated note');
select pg_temp.allowed($q$select public.guest_note_save('9c000000-0000-0000-0000-000000000001', (select v from ids where k='note'), 'note', 'Gate code changed again', '', null, null)$q$, 'client: edit own open note');
select pg_temp.allowed($q$select public.guest_note_save('9c000000-0000-0000-0000-000000000001', null, 'note', 'n'||g, '', null, null) from generate_series(1, 99) g$q$, 'client: fill to 100 open notes (the visit is already handled)');
select pg_temp.blocked($q$select public.guest_note_save('9c000000-0000-0000-0000-000000000001', null, 'note', 'one too many', '', null, null)$q$, 'client: 101st open note accepted');
select pg_temp.allowed($q$select public.guest_note_delete((select v from ids where k='note'))$q$, 'client: delete own note');
reset role;
set role authenticated; select pg_temp.login('93000000-0000-0000-0000-0000000000d6');   -- sub edits its own seen note
select pg_temp.allowed($q$select public.guest_note_save('9c000000-0000-0000-0000-000000000001', (select v from ids where k='onsite'), 'on_site', 'Rough-in moved', '', '2026-12-16', null)$q$, 'sub: edit own seen note');
reset role;
select pg_temp.check((select status from public.guest_notes where id = (select v from ids where k='onsite')) = 'new', 'an edited note should go back to new so staff see the change');
select pg_temp.check(not exists (select 1 from public.guest_notes where id = (select v from ids where k='note')), 'client delete did not stick');
select pg_temp.check((select handled_by from public.guest_notes where id = (select v from ids where k='visit')) = '93000000-0000-0000-0000-0000000000d2', 'handled_by should be the office user');

-- ===== retention: notes dated more than a year ago are removed when the next note is added =====
insert into public.guest_notes (company_id, project_id, author_id, author_role, kind, title, starts_on)
values ('9b000000-0000-0000-0000-000000000001','9c000000-0000-0000-0000-000000000001','93000000-0000-0000-0000-0000000000d6','sub','on_site','old', current_date - 400);
set role authenticated; select pg_temp.login('93000000-0000-0000-0000-0000000000d6');
select pg_temp.allowed($q$select public.guest_note_save('9c000000-0000-0000-0000-000000000001', null, 'note', 'trigger cleanup', '', null, null)$q$, 'sub: add note');
reset role;
select pg_temp.check(not exists (select 1 from public.guest_notes where title = 'old'), 'note from over a year ago kept');
select pg_temp.check(exists (select 1 from public.guest_notes where title = 'In town'), 'clean-up removed a current note');

\o
select case when count(*) = 0 then 'ALL GUEST NOTE TESTS PASSED' else 'FAILED: ' || string_agg(why, '; ') end from pg_temp.failures;
do $$ begin if exists (select 1 from pg_temp.failures) then raise exception 'guest note tests failed'; end if; end $$;
