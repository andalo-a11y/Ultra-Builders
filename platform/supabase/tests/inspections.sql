-- 0046 Inspections tab attack tests (docs/plans/inspections.md, DATA-MAP §8aj). Inspections stay calendar events
-- (projects/<ref>/events/<id>, type inspection) with extra details: stage, inspType, permitNo, agency, inspector{name,
-- phone,email}, requestedDate, date, window, resultDate, result, corrections[], prevId/nextId, steps[], sources[].
-- Checks: signed out and another company refused; field crew (foreman) create and update; clients, subs and
-- architects can't write; staff read every detail; a portal with EVERY calendar detail on never gets the private
-- inspection details; a money file id in steps[].fileIds by a person without money access doesn't unlock it (0045);
-- bad stage / result date / oversized lists / non-https sources refused on the website, the assistant-free sync door
-- and versioned saves; existing events, the sync and the daily log's "passed" still work.
-- Own company (ids 46…), removed at the end. Runs after every other suite in scripts/test-db.sh.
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
create function pg_temp.check(ok boolean, why text) returns void language plpgsql as $$
begin if not coalesce(ok, false) then insert into pg_temp.failures values (why); end if; end $$;
create function pg_temp.allowed(sql text, why text) returns void language plpgsql as $$
begin execute sql; exception when others then insert into pg_temp.failures values (why || ' — ' || sqlstate || ' ' || sqlerrm); end $$;
-- must fail with exactly this SQLSTATE (22023 → HTTP 400, 42501 → 403)
create function pg_temp.code(sql text, want text, why text) returns void language plpgsql as $$
begin
  begin
    execute sql;
    raise exception 'ATTACK-SUCCEEDED';
  exception when others then
    if sqlerrm = 'ATTACK-SUCCEEDED' then insert into pg_temp.failures values (why || ' (was allowed)');
    elsif sqlstate <> want then insert into pg_temp.failures values (why || ' (refused with ' || sqlstate || ' ' || sqlerrm || ', expected ' || want || ')');
    end if;
  end;
end $$;
create function pg_temp.blocked(sql text, why text) returns void language plpgsql as $$
begin
  begin execute sql; raise exception 'ATTACK-SUCCEEDED';
  exception when others then if sqlerrm = 'ATTACK-SUCCEEDED' then insert into pg_temp.failures values (why); end if; end;
end $$;
-- the stored record, read as the database
create function pg_temp.doc(p text) returns jsonb language sql security definer as $$
  select data from public.hub_docs where company_id = '46000000-0000-0000-0000-0000000000c1' and path = p
$$;
create function pg_temp.money(fid text) returns boolean language sql security definer as $$
  select money from public.hub_files where company_id = '46000000-0000-0000-0000-0000000000c1' and id = fid
$$;
-- what a portal guest's browser gets for one collection, as one text
create function pg_temp.portal(p text) returns text language sql as $$
  select coalesce(jsonb_object_agg(doc_id, data)::text, '{}') from public.portal_hub_read('46000000-0000-0000-0000-0000000000c1', p)
$$;
grant execute on all functions in schema pg_temp to anon, authenticated;
create temp table keys (tok text);
grant select, insert on keys to anon, authenticated;
\o /dev/null
\set C '46000000-0000-0000-0000-0000000000c1'
\set X '46000000-0000-0000-0000-0000000000c2'
\set OWNER '46000000-0000-0000-0000-0000000000a1'
\set OFFICE '46000000-0000-0000-0000-0000000000a2'
\set FOREMAN '46000000-0000-0000-0000-0000000000a3'
\set FIELD2 '46000000-0000-0000-0000-0000000000a4'
\set CLIENT '46000000-0000-0000-0000-0000000000b1'
\set SUB '46000000-0000-0000-0000-0000000000b2'
\set ARCH '46000000-0000-0000-0000-0000000000b3'
\set XOWNER '46000000-0000-0000-0000-0000000000b9'
\set PROJ '46000000-0000-0000-0000-0000000000d1'
\set BILL '46b0000000000000000000000000000b'
\set CARD '46c0000000000000000000000000000c'

-- ---------- fixtures: company C (live Hub) with owner, office, a foreman and a second field worker; a client, a sub and
-- an architect with portals on job i46; another company X ----------
insert into auth.users (id, email) values
  (:'OWNER', 'o@insp46.test'), (:'OFFICE', 'f@insp46.test'), (:'FOREMAN', 'fm@insp46.test'), (:'FIELD2', 'f2@insp46.test'),
  (:'CLIENT', 'c@insp46.test'), (:'SUB', 's@insp46.test'), (:'ARCH', 'a@insp46.test'), (:'XOWNER', 'x@insp46.test');
update public.profiles set full_name = 'Fern Foreman' where id = :'FOREMAN';
insert into public.companies (id, name) values (:'C', 'Insp Co'), (:'X', 'Other Co');
insert into private.hub_settings (company_id, mode) values (:'C', 'live'), (:'X', 'live');
insert into public.company_members (company_id, user_id, role) values
  (:'C', :'OWNER', 'owner'), (:'C', :'OFFICE', 'office'), (:'C', :'FOREMAN', 'field'), (:'C', :'FIELD2', 'field'), (:'X', :'XOWNER', 'owner');
update public.company_members set foreman = true where company_id = :'C' and user_id = :'FOREMAN';
insert into public.projects (id, company_id, name, hub_ref) values (:'PROJ', :'C', 'Inspection job', 'i46');
insert into public.project_assignments (project_id, user_id, company_id) values (:'PROJ', :'FOREMAN', :'C');
insert into public.hub_docs (company_id, path, parent, doc_id, data, money) values
  (:'C', 'projects/i46', 'projects', 'i46', '{"name":"Inspection job"}', false),
  -- an old calendar inspection, written before the tab existed (no stage)
  (:'C', 'projects/i46/events/old1', 'projects/i46/events', 'old1', '{"type":"inspection","title":"Footing Inspection","date":"2026-11-02","status":"done","who":"County"}', false);
insert into public.hub_files (company_id, id, name, content_type, size_bytes, money, stored, created_by) values
  (:'C', :'BILL', 'bill.pdf', 'application/pdf', 1000, true, true, :'OFFICE'),
  (:'C', :'CARD', 'card.jpg', 'image/jpeg', 1000, false, true, :'FOREMAN');
-- portals: client and architect with the Calendar screen and EVERY calendar detail on; the sub with it on too
do $$
declare k text; c uuid; po uuid; em text;
begin
  for k, em in select * from (values ('client', 'c@insp46.test'), ('sub', 's@insp46.test'), ('architect', 'a@insp46.test')) v loop
    insert into public.contacts (company_id, name, org, kind, trade, email)
    values ('46000000-0000-0000-0000-0000000000c1', initcap(k) || ' Person', case when k = 'sub' then 'Sub Electric' when k = 'architect' then 'Studio' end,
            k, case when k = 'sub' then 'Electrical' end, em) returning id into c;
    insert into public.portals (company_id, contact_id) values ('46000000-0000-0000-0000-0000000000c1', c) returning id into po;
    insert into public.portal_projects (portal_id, project_id, company_id) values (po, '46000000-0000-0000-0000-0000000000d1', '46000000-0000-0000-0000-0000000000c1');
    insert into public.portal_screens (portal_id, company_id, screen, mode, fields) values
      (po, '46000000-0000-0000-0000-0000000000c1', 'calendar', 'all', '{time,status,location,notes}'),
      (po, '46000000-0000-0000-0000-0000000000c1', 'overview', 'all', '{address,progress,comingup}');
    insert into public.portal_users (portal_id, user_id, company_id) select po, u.id, '46000000-0000-0000-0000-0000000000c1' from auth.users u where u.email = em;
    perform private.portal_sync(po);
  end loop;
end $$;
select pg_temp.check((select count(*) from public.project_guests where company_id = :'C') = 3, 'fixture: the three guests are not on the job');

-- a full inspection, as the tab writes it
create temp table insp (k text, v jsonb);
grant select on insp to anon, authenticated;
insert into insp values ('full', '{"type":"inspection","title":"Framing Inspection","date":"2026-12-14","time":"09:00","status":"failed","location":"Site",
  "notes":"Proof: Result failed · 2026-12-14 · inspection card","stage":"failed","inspType":"Framing","permitNo":"BLD-2026-0142",
  "agency":"Town of Telluride","inspector":{"name":"Ray Inspector","phone":"970-555-0101","email":"ray@town.test"},"requestedDate":"2026-12-10",
  "window":"8 am - noon","resultDate":"2026-12-14","result":"Missing hold-downs at grid B; blocking at stair",
  "corrections":[{"t":"Install hold-downs at grid B","done":false},{"t":"Add stair blocking","done":false,"punchId":"pi_46a"}],
  "steps":[{"kind":"request","date":"2026-12-10","by":"Fern Foreman","fileIds":[],"source":"https://mail.google.com/mail/u/0/?authuser=ricky@ultra.test#inbox/abc"},
           {"kind":"result","date":"2026-12-14","by":"Fern Foreman","fileIds":["46c0000000000000000000000000000c"]}],
  "sources":["https://mail.google.com/mail/u/0/?authuser=ricky@ultra.test#inbox/abc"],
  "attachments":[{"id":"46c0000000000000000000000000000c","url":"/_blob/46c0000000000000000000000000000c","name":"card.jpg","contentType":"image/jpeg"}]}');

-- ---------- 1. signed out and the other company ----------
set role anon; select set_config('request.jwt.claims', '', false);
select pg_temp.blocked(format($q$select public.hub_write('46000000-0000-0000-0000-0000000000c1', 'projects/i46/events/an1', 'set', %L)$q$, (select v from insp where k = 'full')), '1: signed out wrote an inspection');
select pg_temp.blocked($q$select * from public.hub_read('46000000-0000-0000-0000-0000000000c1', 'projects/i46/events')$q$, '1: signed out read inspections');
reset role;
select pg_temp.login(:'XOWNER'); set role authenticated;
select pg_temp.code(format($q$select public.hub_write('46000000-0000-0000-0000-0000000000c1', 'projects/i46/events/x1', 'set', %L)$q$, (select v from insp where k = 'full')), '42501', '1: other company wrote an inspection into our Hub');
select pg_temp.code($q$select public.hub_write_checked('46000000-0000-0000-0000-0000000000c1', 'projects/i46/events/old1', 'merge', '{"stage":"passed"}', 0)$q$, '42501', '1: other company changed our inspection');
select pg_temp.check(not exists (select 1 from public.hub_read('46000000-0000-0000-0000-0000000000c1', 'projects/i46/events')), '1: other company read our inspections');
reset role;
select pg_temp.check(pg_temp.doc('projects/i46/events/x1') is null and pg_temp.doc('projects/i46/events/old1') ->> 'stage' is null, '1: an outsider write landed');

-- ---------- 2. the foreman (field crew) creates and updates; a second field worker too ----------
select pg_temp.login(:'FOREMAN'); set role authenticated;
select pg_temp.allowed(format($q$select public.hub_write_checked('46000000-0000-0000-0000-0000000000c1', 'projects/i46/events/in1', 'set', %L, -1)$q$, (select v from insp where k = 'full')), '2: the foreman creates an inspection with every detail');
select pg_temp.allowed($q$select public.hub_write('46000000-0000-0000-0000-0000000000c1', 'projects/i46/events/in2', 'set', '{"type":"inspection","title":"Framing Re-Inspection","date":"2026-12-10","status":"tentative","stage":"requested","inspType":"Framing","requestedDate":"2026-12-10","prevId":"in1","steps":[{"kind":"request","date":"2026-12-10","by":"Fern Foreman"}]}')$q$, '2: the foreman requests a re-inspection');
select pg_temp.allowed($q$select public.hub_write('46000000-0000-0000-0000-0000000000c1', 'projects/i46/events/in1', 'merge', '{"nextId":"in2"}')$q$, '2: the foreman links the re-inspection');
select pg_temp.allowed($q$select public.hub_write('46000000-0000-0000-0000-0000000000c1', 'projects/i46/punch/pi_46a', 'set', '{"title":"Add stair blocking","status":"todo","links":{"estimates":[],"documents":[],"invoices":[],"changeOrders":[],"events":["in1"]}}')$q$, '2: the foreman makes a punch item from a correction');
-- staff read every detail
select pg_temp.check((select data -> 'inspector' ->> 'phone' from public.hub_read('46000000-0000-0000-0000-0000000000c1', 'projects/i46/events') where doc_id = 'in1') = '970-555-0101', '2: the foreman can''t read the inspector''s phone');
reset role;
select pg_temp.login(:'FIELD2'); set role authenticated;
select pg_temp.allowed($q$select public.hub_write('46000000-0000-0000-0000-0000000000c1', 'projects/i46/events/in2', 'merge', '{"stage":"scheduled","status":"scheduled","date":"2026-12-17","window":"1-3 pm","steps":[{"kind":"request","date":"2026-12-10","by":"Fern Foreman"},{"kind":"schedule","date":"2026-12-11","by":"Frank Field"}]}')$q$, '2: a field worker schedules the re-inspection');
select pg_temp.check((select data ->> 'permitNo' from public.hub_read('46000000-0000-0000-0000-0000000000c1', 'projects/i46/events') where doc_id = 'in1') = 'BLD-2026-0142', '2: field staff can''t read the permit number');
reset role;
select pg_temp.check(pg_temp.doc('projects/i46/events/in2') ->> 'stage' = 'scheduled' and pg_temp.doc('projects/i46/events/in1') ->> 'nextId' = 'in2', '2: field saves did not land');
select pg_temp.check(pg_temp.doc('projects/i46/punch/pi_46a') -> 'links' -> 'events' = '["in1"]', '2: the punch item lost its inspection link');
-- an old event without the new details still saves as before (calendar edit)
select pg_temp.login(:'OFFICE'); set role authenticated;
select pg_temp.allowed($q$select public.hub_write('46000000-0000-0000-0000-0000000000c1', 'projects/i46/events/old1', 'set', '{"type":"inspection","title":"Footing Inspection","date":"2026-11-03","status":"done","who":"County","notes":"moved"}')$q$, '2: an existing calendar event without inspection details no longer saves');
select pg_temp.allowed($q$select public.hub_write('46000000-0000-0000-0000-0000000000c1', 'projects/i46/events/mt1', 'set', '{"type":"meeting","title":"Owner Walkthrough","date":"2026-12-20","status":"scheduled"}')$q$, '2: a plain meeting no longer saves');
reset role;

-- ---------- 3. clients, subs and architects can't write (and their portal never gets the private details) ----------
select pg_temp.login(:'CLIENT'); set role authenticated;
select pg_temp.code($q$select public.hub_write('46000000-0000-0000-0000-0000000000c1', 'projects/i46/events/in1', 'merge', '{"stage":"passed","status":"done"}')$q$, '42501', '3: the client marked an inspection passed');
select pg_temp.check(pg_temp.portal('projects/i46/events') like '%Framing Inspection%', '3: the client''s calendar (every detail on) lost the inspection');
select pg_temp.check(pg_temp.portal('projects/i46/events') not similar to '%(Ray Inspector|970-555|ray@town|BLD-2026|hold-downs|stair blocking|authuser|mail.google|46c0000000|Fern Foreman|"stage"|inspector|corrections|steps|sources|permitNo|"result"|resultDate|requestedDate|agency|Town of Telluride|prevId|nextId)%', '3: the client''s portal got private inspection details: ' || left(pg_temp.portal('projects/i46/events'), 300));
reset role;
select pg_temp.login(:'SUB'); set role authenticated;
select pg_temp.code($q$select public.hub_write('46000000-0000-0000-0000-0000000000c1', 'projects/i46/events/in1', 'merge', '{"corrections":[]}')$q$, '42501', '3: the sub cleared the corrections');
select pg_temp.code($q$select public.hub_write_checked('46000000-0000-0000-0000-0000000000c1', 'projects/i46/events/sb1', 'set', '{"type":"inspection","title":"Electrical Rough","date":"2026-12-20","stage":"scheduled"}', -1)$q$, '42501', '3: the sub added an inspection');
select pg_temp.check(pg_temp.portal('projects/i46/events') not similar to '%(Ray Inspector|970-555|BLD-2026|hold-downs|authuser|"stage"|inspector|corrections|steps|sources|permitNo|"result"|agency)%', '3: the sub''s portal got private inspection details');
reset role;
select pg_temp.login(:'ARCH'); set role authenticated;
select pg_temp.code($q$select public.hub_write('46000000-0000-0000-0000-0000000000c1', 'projects/i46/events/in2', 'merge', '{"date":"2027-01-05"}')$q$, '42501', '3: the architect moved a re-inspection');
select pg_temp.check(pg_temp.portal('projects/i46/events') not similar to '%(Ray Inspector|970-555|BLD-2026|hold-downs|authuser|"stage"|inspector|corrections|steps|sources|permitNo|"result"|agency)%', '3: the architect''s portal got private inspection details');
select pg_temp.check(not private.hub_guest_file_ok(:'C', :'CARD'), '3: the architect can open the inspection card photo');
select pg_temp.check(not exists (select 1 from public.hub_read('46000000-0000-0000-0000-0000000000c1', 'projects/i46/events')), '3: a guest read the staff calendar');
reset role;
select pg_temp.check(pg_temp.doc('projects/i46/events/in1') ->> 'stage' = 'failed' and pg_temp.doc('projects/i46/events/in2') ->> 'date' = '2026-12-17', '3: a guest write landed');
-- the staff "Open as them" preview gives the same allow-listed rows
select pg_temp.login(:'OWNER'); set role authenticated;
select pg_temp.check((select coalesce(jsonb_agg(r.data)::text, '') from public.portal_hub_read_as((select id from public.portals where company_id = '46000000-0000-0000-0000-0000000000c1' limit 1), 'projects/i46/events') r) not similar to '%(Ray Inspector|BLD-2026|hold-downs|"stage"|corrections|steps)%', '3: "Open as them" shows private inspection details');
reset role;

-- ---------- 4. a money file id in steps[].fileIds by someone without money access doesn't unlock it (0045) ----------
select pg_temp.login(:'FOREMAN'); set role authenticated;
select pg_temp.allowed(format($q$select public.hub_write('46000000-0000-0000-0000-0000000000c1', 'projects/i46/events/in3', 'set', '{"type":"inspection","title":"Plumbing Rough","date":"2026-12-18","stage":"scheduled","status":"scheduled","steps":[{"kind":"result","date":"2026-12-18","by":"x","fileIds":["%s"]}],"notes":"see /_blob/%s"}')$q$, '46b0000000000000000000000000000b', '46b0000000000000000000000000000b'), '4: the foreman saves an inspection');
select pg_temp.check(not exists (select 1 from public.hub_files where id = '46b0000000000000000000000000000b'), '4: the foreman can see the bill''s file record');
reset role;
select pg_temp.check(pg_temp.money(:'BILL'), '4: a field worker unlocked a bill PDF by putting its id in an inspection step');
select pg_temp.login(:'CLIENT'); set role authenticated;
select pg_temp.check(not private.hub_guest_file_ok(:'C', :'BILL'), '4: the client can open the planted bill PDF');
reset role;

-- ---------- 5. bad values refused on every write path ----------
select pg_temp.login(:'FOREMAN'); set role authenticated;
select pg_temp.code($q$select public.hub_write('46000000-0000-0000-0000-0000000000c1', 'projects/i46/events/in1', 'merge', '{"stage":"approved"}')$q$, '22023', '5: stage "approved"');
select pg_temp.code($q$select public.hub_write('46000000-0000-0000-0000-0000000000c1', 'projects/i46/events/in1', 'merge', '{"stage":{"x":1}}')$q$, '22023', '5: stage as an object');
select pg_temp.code($q$select public.hub_write('46000000-0000-0000-0000-0000000000c1', 'projects/i46/events/in1', 'merge', '{"resultDate":"2026-02-30"}')$q$, '22023', '5: result date Feb 30');
select pg_temp.code($q$select public.hub_write('46000000-0000-0000-0000-0000000000c1', 'projects/i46/events/in1', 'merge', '{"resultDate":"next tuesday"}')$q$, '22023', '5: result date in words');
select pg_temp.code($q$select public.hub_write('46000000-0000-0000-0000-0000000000c1', 'projects/i46/events/in1', 'merge', '{"requestedDate":"12/10/2026"}')$q$, '22023', '5: requested date MM/DD/YYYY');
select pg_temp.code(format($q$select public.hub_write('46000000-0000-0000-0000-0000000000c1', 'projects/i46/events/in1', 'merge', '{"corrections":%s}')$q$, (select jsonb_agg(jsonb_build_object('t', 'line ' || g, 'done', false)) from generate_series(1, 51) g)), '22023', '5: 51 correction lines');
select pg_temp.code(format($q$select public.hub_write('46000000-0000-0000-0000-0000000000c1', 'projects/i46/events/in1', 'merge', '{"corrections":[{"t":"%s"}]}')$q$, repeat('x', 501)), '22023', '5: a 501-character correction');
select pg_temp.code($q$select public.hub_write('46000000-0000-0000-0000-0000000000c1', 'projects/i46/events/in1', 'merge', '{"corrections":[{"t":"ok","done":"yes"}]}')$q$, '22023', '5: correction done as text');
select pg_temp.code($q$select public.hub_write('46000000-0000-0000-0000-0000000000c1', 'projects/i46/events/in1', 'merge', '{"corrections":[{"t":"ok","punchId":"../../invoices/x"}]}')$q$, '22023', '5: correction punch id as a path');
select pg_temp.code($q$select public.hub_write('46000000-0000-0000-0000-0000000000c1', 'projects/i46/events/in1', 'merge', '{"corrections":[{"t":"ok","html":"<b>x</b>"}]}')$q$, '22023', '5: correction with an unknown key');
select pg_temp.code(format($q$select public.hub_write('46000000-0000-0000-0000-0000000000c1', 'projects/i46/events/in1', 'merge', '{"steps":%s}')$q$, (select jsonb_agg(jsonb_build_object('kind', 'photo', 'date', '2026-12-14')) from generate_series(1, 31) g)), '22023', '5: 31 steps');
select pg_temp.code($q$select public.hub_write('46000000-0000-0000-0000-0000000000c1', 'projects/i46/events/in1', 'merge', '{"steps":[{"kind":"payment","date":"2026-12-14"}]}')$q$, '22023', '5: step kind "payment"');
select pg_temp.code($q$select public.hub_write('46000000-0000-0000-0000-0000000000c1', 'projects/i46/events/in1', 'merge', '{"steps":[{"kind":"result","date":"2026-13-01"}]}')$q$, '22023', '5: step date month 13');
select pg_temp.code($q$select public.hub_write('46000000-0000-0000-0000-0000000000c1', 'projects/i46/events/in1', 'merge', '{"steps":[{"kind":"result","date":"2026-12-14","fileIds":["../x"]}]}')$q$, '22023', '5: step file id that isn''t a file id');
select pg_temp.code(format($q$select public.hub_write('46000000-0000-0000-0000-0000000000c1', 'projects/i46/events/in1', 'merge', '{"steps":[{"kind":"photo","date":"2026-12-14","fileIds":%s}]}')$q$, (select jsonb_agg(md5(g::text)) from generate_series(1, 21) g)), '22023', '5: 21 files on one step');
select pg_temp.code($q$select public.hub_write('46000000-0000-0000-0000-0000000000c1', 'projects/i46/events/in1', 'merge', '{"steps":[{"kind":"result","date":"2026-12-14","source":"javascript:alert(1)"}]}')$q$, '22023', '5: step source javascript:');
select pg_temp.code($q$select public.hub_write('46000000-0000-0000-0000-0000000000c1', 'projects/i46/events/in1', 'merge', '{"sources":["http://mail.google.com/x"]}')$q$, '22023', '5: http source link');
select pg_temp.code($q$select public.hub_write('46000000-0000-0000-0000-0000000000c1', 'projects/i46/events/in1', 'merge', '{"sources":["data:text/html,<script>alert(1)</script>"]}')$q$, '22023', '5: data: source link');
select pg_temp.code(format($q$select public.hub_write('46000000-0000-0000-0000-0000000000c1', 'projects/i46/events/in1', 'merge', '{"sources":%s}')$q$, (select jsonb_agg('https://x.test/' || g) from generate_series(1, 21) g)), '22023', '5: 21 source links');
select pg_temp.code(format($q$select public.hub_write('46000000-0000-0000-0000-0000000000c1', 'projects/i46/events/in1', 'merge', '{"result":"%s"}')$q$, repeat('x', 501)), '22023', '5: a 501-character result');
select pg_temp.code($q$select public.hub_write('46000000-0000-0000-0000-0000000000c1', 'projects/i46/events/in1', 'merge', '{"inspector":{"name":"Ray","ssn":"123-45-6789"}}')$q$, '22023', '5: inspector with an extra key');
select pg_temp.code(format($q$select public.hub_write('46000000-0000-0000-0000-0000000000c1', 'projects/i46/events/in1', 'merge', '{"permitNo":"%s"}')$q$, repeat('9', 61)), '22023', '5: a 61-character permit number');
select pg_temp.code($q$select public.hub_write('46000000-0000-0000-0000-0000000000c1', 'projects/i46/events/in1', 'merge', '{"prevId":"x/../../y"}')$q$, '22023', '5: re-inspection link that isn''t an id');
-- versioned website save and a whole-record set too
select pg_temp.code($q$select public.hub_write_checked('46000000-0000-0000-0000-0000000000c1', 'projects/i46/events/in9', 'set', '{"type":"inspection","title":"x","date":"2026-12-20","stage":"maybe"}', -1)$q$, '22023', '5: versioned save of a new inspection with a bad stage');
reset role;
select pg_temp.check(pg_temp.doc('projects/i46/events/in1') ->> 'stage' = 'failed' and jsonb_array_length(pg_temp.doc('projects/i46/events/in1') -> 'corrections') = 2 and pg_temp.doc('projects/i46/events/in9') is null, '5: a refused value landed');
-- the sync door (the Projects artifact copy) refuses the same and still writes good records
select pg_temp.login(:'OWNER'); set role authenticated;
insert into pg_temp.keys select public.hub_new_sync_key(:'C');
reset role;
select pg_temp.key((select tok from pg_temp.keys));
set role anon;
select pg_temp.code($q$select public.hub_sync_write('projects/i46/events/sy1', 'set', '{"type":"inspection","title":"Synced","date":"2026-12-21","stage":"done"}', -1)$q$, '22023', '5: the sync wrote a bad stage');
select pg_temp.allowed(format($q$select public.hub_sync_write('projects/i46/events/sy2', 'set', %L, -1)$q$, (select v from insp where k = 'full')), '5: the sync no longer writes a full inspection');
select pg_temp.allowed($q$select public.hub_sync_write('projects/i46/events/sy3', 'set', '{"type":"inspection","title":"County Final","date":"2026-12-22","status":"scheduled","who":"County","source":"https://mail.google.com/x"}', -1)$q$, '5: the sync no longer writes a plain calendar event');
reset role;
select set_config('request.headers', '', false);
select pg_temp.check(pg_temp.doc('projects/i46/events/sy1') is null and pg_temp.doc('projects/i46/events/sy2') ->> 'stage' = 'failed', '5: sync results wrong');
-- a record that already holds a bad value (stored before 0046) can still be saved when that value isn't changed
update public.hub_docs set data = data || '{"stage":"legacy"}' where company_id = :'C' and path = 'projects/i46/events/old1';
select pg_temp.login(:'OFFICE'); set role authenticated;
select pg_temp.allowed($q$select public.hub_write('46000000-0000-0000-0000-0000000000c1', 'projects/i46/events/old1', 'set', '{"type":"inspection","title":"Footing Inspection","date":"2026-11-04","status":"done","stage":"legacy"}')$q$, '5: an old record with an odd stored stage can''t be saved any more');
reset role;

-- ---------- 6. the daily log's "passed" still reaches the calendar and keeps the inspection details (0042) ----------
insert into public.daily_logs (company_id, project_ref, log_date, state, events)
values (:'C', 'i46', '2026-12-17', 'submitted', '[{"id":"in2","kind":"inspection","title":"Framing Re-Inspection","result":"passed"}]');
select pg_temp.login(:'FOREMAN');
select private.dl_events_back(l) from public.daily_logs l where l.company_id = :'C' and l.project_ref = 'i46' and l.log_date = '2026-12-17';
select set_config('request.jwt.claims', '', false);
select pg_temp.check(pg_temp.doc('projects/i46/events/in2') ->> 'status' = 'done', '6: the daily log''s "passed" no longer marks the calendar event done');
select pg_temp.check(pg_temp.doc('projects/i46/events/in2') ->> 'prevId' = 'in1' and pg_temp.doc('projects/i46/events/in2') ->> 'window' = '1-3 pm', '6: the daily log''s update dropped the inspection details');

-- ---------- clean up (triggers off: a company must keep an owner, which is right outside a test) ----------
set session_replication_role = replica;
delete from public.daily_logs where company_id = :'C';
delete from public.portal_users where company_id = :'C';
delete from public.project_guests where company_id = :'C';
delete from public.portals where company_id = :'C';
delete from public.contacts where company_id = :'C';
delete from public.hub_changes where company_id in (:'C', :'X');
delete from public.hub_docs where company_id in (:'C', :'X');
delete from public.hub_files where company_id = :'C';
delete from private.hub_sync_keys where company_id = :'C';
delete from public.project_assignments where company_id = :'C';
delete from public.projects where company_id in (:'C', :'X');
delete from public.company_members where company_id in (:'C', :'X');
delete from private.hub_settings where company_id in (:'C', :'X');
delete from public.companies where id in (:'C', :'X');
delete from auth.users where email like '%@insp46.test';
set session_replication_role = origin;

\o
select case when count(*) = 0 then 'ALL INSPECTIONS TESTS PASSED' else 'FAILED: ' || string_agg(why, '; ') end from pg_temp.failures;
do $$ begin if exists (select 1 from pg_temp.failures) then raise exception 'inspections tests failed'; end if; end $$;
