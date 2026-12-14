-- 0055 attack tests: Leads are for managers only (owner OK 2026-12-14, docs/plans/leads.md §9 / §13 Q4; DATA-MAP §8ar).
-- The five lead collections (leads/, lead_contacts/, lead_campaigns/, lead_optouts/, lead_inbox/) live in hub_docs.
-- Before 0055 every staff login could read any Hub record (hub_read → private.is_staff), so field crew could read
-- leads, and field crew with the "Can handle money" switch could also change them. Cast on company A (live Hub):
-- owner o, admin n, office f, field d (no money switch), field m (money switch on), client c and sub s (guests on pj1).
-- Company B: owner z. Made-up data only. Checks:
--   1. owner / admin / office read and write every lead collection (hub_read, hub_read_many, hub_write, versioned);
--   2. field (with and without the money switch): nothing through hub_read, hub_read_many, hub_changes_since,
--      assistant_get / assistant_search / assistant_history; no write (hub_write, hub_write_checked, assistant_propose);
--      their other records (projects, subs, punch) are unchanged;
--   3. guests (client, sub), another company, a stranger and signed-out callers: nothing, no write;
--   4. a stale version is refused with PT409 (the page answers 409), nothing overwritten;
--   5. C3 is refused in every lead collection (SSN / EIN shapes, tax / bank / policy words), from the page's write and
--      from the sync door the import uses; ordinary phones, dates and lot numbers still save.
-- Run by scripts/test-db.sh. Sections 2 and 5 fail before 0055 exists.
\set ON_ERROR_STOP 1
set client_min_messages = warning;
create temp table failures (why text);
grant insert on failures to anon, authenticated, service_role;
create function pg_temp.login(u uuid) returns void language sql as $$
  select set_config('request.jwt.claims', case when u is null then '' else json_build_object('sub', u, 'role', 'authenticated')::text end, false);
$$;
create function pg_temp.key(tok text) returns void language sql as $$
  select set_config('request.headers', case when tok is null then '' else json_build_object('x-hub-sync-token', tok)::text end, false);
$$;
create function pg_temp.blocked(sql text, why text) returns void language plpgsql as $$
begin
  begin execute sql; raise exception 'ATTACK-SUCCEEDED';
  exception when others then if sqlerrm = 'ATTACK-SUCCEEDED' then insert into pg_temp.failures values (why); end if; end;
end $$;
create function pg_temp.allowed(sql text, why text) returns void language plpgsql as $$
begin execute sql; exception when others then insert into pg_temp.failures values (why || ' — ' || sqlerrm); end $$;
create function pg_temp.code(sql text) returns text language plpgsql as $$
begin execute sql; return 'ok'; exception when others then return sqlstate; end $$;
create function pg_temp.check(ok boolean, why text) returns void language plpgsql as $$
begin if not coalesce(ok, false) then insert into pg_temp.failures values (why); end if; end $$;
-- rows of hub_read(parent) for the signed-in person (a refusal counts as none)
create function pg_temp.rows(parent text) returns bigint language plpgsql as $$
declare v bigint;
begin select count(*) into v from public.hub_read('a5510000-0000-0000-0000-00000000000a', parent); return v;
exception when others then return 0; end $$;
-- lead lists in hub_read_many for the signed-in person
create function pg_temp.many() returns bigint language plpgsql as $$
declare v bigint;
begin select count(*) into v from jsonb_each(public.hub_read_many('a5510000-0000-0000-0000-00000000000a',
  array['leads', 'lead_contacts', 'lead_campaigns', 'lead_optouts', 'lead_inbox'])); return v;
exception when others then return 0; end $$;
-- lead paths in the change feed for the signed-in person
create function pg_temp.feed() returns bigint language plpgsql as $$
declare v bigint;
begin select count(*) into v from public.hub_changes_since('a5510000-0000-0000-0000-00000000000a', 0) c
  where split_part(c.path, '/', 1) in ('leads', 'lead_contacts', 'lead_campaigns', 'lead_optouts', 'lead_inbox'); return v;
exception when others then return 0; end $$;
-- the assistant's reads (records with data, search hits, history lines) for a lead, as the signed-in person
create function pg_temp.ai() returns bigint language plpgsql as $$
declare a bigint := 0; b bigint := 0; c bigint := 0;
begin
  begin select count(*) into a from public.assistant_get('a5510000-0000-0000-0000-00000000000a', array['leads/l55a', 'lead_contacts/c55a']) g where g.data is not null;
  exception when others then a := 0; end;
  begin select count(*) into b from public.assistant_search('a5510000-0000-0000-0000-00000000000a', 'zanzibar', null, 50);
  exception when others then b := 0; end;
  begin select count(*) into c from public.assistant_history('a5510000-0000-0000-0000-00000000000a', 'leads/l55a');
  exception when others then c := 0; end;
  return a + b + c;
end $$;
create function pg_temp.ver(p text) returns bigint language sql security definer as $$
  select version from public.hub_docs where company_id = 'a5510000-0000-0000-0000-00000000000a' and path = p
$$;
create function pg_temp.dat(p text) returns jsonb language sql security definer as $$
  select data from public.hub_docs where company_id = 'a5510000-0000-0000-0000-00000000000a' and path = p
$$;
grant execute on all functions in schema pg_temp to anon, authenticated, service_role;
create temp table keys (tok text);
grant select, insert on keys to anon, authenticated;
\o /dev/null
\set A 'a5510000-0000-0000-0000-00000000000a'
\set B 'a5510000-0000-0000-0000-00000000000b'
\set O 'a5500000-0000-0000-0000-0000000000a1'
\set F 'a5500000-0000-0000-0000-0000000000a2'
\set D 'a5500000-0000-0000-0000-0000000000a3'
\set M 'a5500000-0000-0000-0000-0000000000a4'
\set N 'a5500000-0000-0000-0000-0000000000a5'
\set S 'a5500000-0000-0000-0000-0000000000a7'
\set C 'a5500000-0000-0000-0000-0000000000a8'
\set Z 'a5500000-0000-0000-0000-0000000000b1'

-- ---------- fixture ----------
insert into auth.users (id, email) values (:'O','o@ld55.test'), (:'F','f@ld55.test'), (:'D','d@ld55.test'), (:'M','m@ld55.test'),
  (:'N','n@ld55.test'), (:'S','s@ld55.test'), (:'C','c@ld55.test'), (:'Z','z@ld55.test');
insert into public.companies (id, name) values (:'A','LeadCo'), (:'B','OtherCo');
insert into private.hub_settings (company_id, mode) values (:'A','live'), (:'B','live');
insert into public.company_members (company_id, user_id, role, money) values
  (:'A', :'O', 'owner', false), (:'A', :'F', 'office', false), (:'A', :'D', 'field', false), (:'A', :'M', 'field', true),
  (:'A', :'N', 'admin', false), (:'B', :'Z', 'owner', false);
insert into public.projects (id, company_id, name, hub_ref) values ('a5520000-0000-0000-0000-000000000001', :'A', 'J', 'pj1');
insert into public.project_assignments (project_id, user_id, company_id) values
  ('a5520000-0000-0000-0000-000000000001', :'D', :'A'), ('a5520000-0000-0000-0000-000000000001', :'M', :'A');
insert into public.project_guests (project_id, user_id, company_id, role, org_name) values
  ('a5520000-0000-0000-0000-000000000001', :'C', :'A', 'client', null), ('a5520000-0000-0000-0000-000000000001', :'S', :'A', 'sub', 'Made-Up Electric');
insert into public.hub_docs (company_id, path, parent, doc_id, data, money, version) values
  (:'A', 'projects/pj1', 'projects', 'pj1', '{"name":"J","address":"1 Made Up St"}', false, 0),
  (:'A', 'projects/pj1/punch/k1', 'projects/pj1/punch', 'k1', '{"title":"Made-up punch"}', false, 0),
  (:'A', 'subs/made-up-tile', 'subs', 'made-up-tile', '{"name":"Made-Up Tile"}', false, 0);

-- ---------- 1. managers write and read every lead collection ----------
select pg_temp.login(:'O'); set role authenticated;
select pg_temp.allowed($q$select public.hub_write('a5510000-0000-0000-0000-00000000000a', 'leads/l55a', 'set', '{"title":"Zanzibar LLC: Lot 999-X","stage":"new","people":[{"name":"Jane Example","phone":"970-555-0100","email":"jane@example.com"}],"nextDate":"2027-01-07"}')$q$, '1: owner adds a lead');
select pg_temp.allowed($q$select public.hub_write('a5510000-0000-0000-0000-00000000000a', 'lead_contacts/c55a', 'set', '{"name":"Studio Zanzibar","kind":"architect","emails":[{"address":"hi@studio.example"}]}')$q$, '1: owner adds a contact');
select pg_temp.allowed($q$select public.hub_write('a5510000-0000-0000-0000-00000000000a', 'lead_campaigns/k55a', 'set', '{"subject":"Zanzibar check-in"}')$q$, '1: owner adds a campaign');
select pg_temp.allowed($q$select public.hub_write('a5510000-0000-0000-0000-00000000000a', 'lead_optouts/o55a', 'set', '{"address":"x@example.com","date":"2026-11-20"}')$q$, '1: owner adds an opt-out');
select pg_temp.allowed($q$select public.hub_write('a5510000-0000-0000-0000-00000000000a', 'lead_inbox/i55a', 'set', '{"why":"Zanzibar email"}')$q$, '1: owner adds an inbox proposal');
reset role;
select pg_temp.login(:'F'); set role authenticated;
select pg_temp.allowed(format($q$select public.hub_write_checked('a5510000-0000-0000-0000-00000000000a', 'leads/l55a', 'merge', '{"stage":"meeting"}', %s)$q$, pg_temp.ver('leads/l55a')), '1: office moves the lead to Meeting (versioned)');
select pg_temp.check(pg_temp.rows('leads') = 1 and pg_temp.rows('lead_contacts') = 1 and pg_temp.rows('lead_campaigns') = 1
  and pg_temp.rows('lead_optouts') = 1 and pg_temp.rows('lead_inbox') = 1, '1: office does not read every lead collection');
select pg_temp.check(pg_temp.many() = 5, '1: office does not get the lead lists through hub_read_many');
select pg_temp.check(pg_temp.feed() >= 5, '1: office does not see lead changes in the change feed');
reset role;
select pg_temp.check(pg_temp.dat('leads/l55a') ->> 'stage' = 'meeting', '1: the office''s stage change was not stored');
select pg_temp.login(:'N'); set role authenticated;
select pg_temp.check(pg_temp.rows('leads') = 1 and pg_temp.many() = 5, '1: admin does not read leads');
select pg_temp.allowed($q$select public.hub_write('a5510000-0000-0000-0000-00000000000a', 'leads/l55b', 'set', '{"title":"Second made-up lead","stage":"new"}')$q$, '1: admin adds a lead');
reset role;
select pg_temp.login(:'O'); set role authenticated;
select pg_temp.check(pg_temp.rows('leads') = 2 and pg_temp.ai() >= 3, '1: owner does not read leads (page or assistant)');
reset role;

-- ---------- 2. field crew: nothing, with or without the money switch ----------
select pg_temp.login(:'D'); set role authenticated;
select pg_temp.check(pg_temp.rows('leads') + pg_temp.rows('lead_contacts') + pg_temp.rows('lead_campaigns') + pg_temp.rows('lead_optouts') + pg_temp.rows('lead_inbox') = 0,
  '2: field (no money switch) reads lead records through hub_read');
select pg_temp.check(pg_temp.many() = 0, '2: field (no money switch) reads leads through hub_read_many');
select pg_temp.check(pg_temp.feed() = 0, '2: field (no money switch) sees lead changes in hub_changes_since');
select pg_temp.check(pg_temp.ai() = 0, '2: field (no money switch) reads leads through the assistant');
select pg_temp.blocked($q$select public.hub_write('a5510000-0000-0000-0000-00000000000a', 'leads/l55x', 'set', '{"title":"field"}')$q$, '2: field (no money switch) adds a lead');
-- their own work is untouched
select pg_temp.check(pg_temp.rows('projects') = 1 and pg_temp.rows('subs') = 1 and pg_temp.rows('projects/pj1/punch') = 1, '2: field lost their projects / subs / punch');
reset role;
select pg_temp.login(:'M'); set role authenticated;
select pg_temp.check(pg_temp.rows('leads') + pg_temp.rows('lead_contacts') + pg_temp.rows('lead_campaigns') + pg_temp.rows('lead_optouts') + pg_temp.rows('lead_inbox') = 0,
  '2: field WITH the money switch reads lead records through hub_read');
select pg_temp.check(pg_temp.many() = 0, '2: field WITH the money switch reads leads through hub_read_many');
select pg_temp.check(pg_temp.feed() = 0, '2: field WITH the money switch sees lead changes in hub_changes_since');
select pg_temp.check(pg_temp.ai() = 0, '2: field WITH the money switch reads leads through the assistant');
select pg_temp.blocked($q$select public.hub_write('a5510000-0000-0000-0000-00000000000a', 'leads/l55a', 'merge', '{"stage":"won"}')$q$, '2: field WITH the money switch changes a lead');
select pg_temp.blocked($q$select public.hub_write('a5510000-0000-0000-0000-00000000000a', 'leads/l55y', 'set', '{"title":"field money"}')$q$, '2: field WITH the money switch adds a lead');
select pg_temp.blocked($q$select public.hub_write('a5510000-0000-0000-0000-00000000000a', 'lead_contacts/c55a', 'delete', null)$q$, '2: field WITH the money switch deletes a contact');
select pg_temp.blocked($q$select public.hub_write('a5510000-0000-0000-0000-00000000000a', 'lead_optouts/o55a', 'delete', null)$q$, '2: field WITH the money switch removes an opt-out');
select pg_temp.blocked(format($q$select public.hub_write_checked('a5510000-0000-0000-0000-00000000000a', 'leads/l55a', 'merge', '{"stage":"lost"}', %s)$q$, pg_temp.ver('leads/l55a')), '2: field WITH the money switch changes a lead (versioned)');
select pg_temp.blocked($q$select public.assistant_propose('a5510000-0000-0000-0000-00000000000a', null, 'leads/l55a', 'merge', '{"stage":"won"}', null, 'x', '', '')$q$, '2: field WITH the money switch suggests a lead change to the assistant');
select pg_temp.check(pg_temp.rows('projects') = 1 and pg_temp.rows('subs') = 1, '2: field with money lost their projects / subs');
reset role;
select pg_temp.check(pg_temp.dat('leads/l55a') ->> 'stage' = 'meeting' and pg_temp.dat('lead_contacts/c55a') is not null
  and pg_temp.dat('lead_optouts/o55a') is not null and pg_temp.dat('leads/l55y') is null, '2: a refused field write changed lead records');

-- ---------- 3. guests, another company, strangers, signed out ----------
select pg_temp.login(:'C'); set role authenticated;
select pg_temp.check(pg_temp.rows('leads') + pg_temp.rows('lead_contacts') + pg_temp.many() + pg_temp.feed() + pg_temp.ai() = 0, '3: a client reads leads');
select pg_temp.blocked($q$select public.hub_write('a5510000-0000-0000-0000-00000000000a', 'leads/l55c', 'set', '{"title":"client"}')$q$, '3: a client adds a lead');
reset role;
select pg_temp.login(:'S'); set role authenticated;
select pg_temp.check(pg_temp.rows('leads') + pg_temp.rows('lead_contacts') + pg_temp.many() + pg_temp.feed() + pg_temp.ai() = 0, '3: a sub reads leads');
select pg_temp.blocked($q$select public.hub_write('a5510000-0000-0000-0000-00000000000a', 'leads/l55a', 'delete', null)$q$, '3: a sub deletes a lead');
reset role;
select pg_temp.login(:'Z'); set role authenticated;
select pg_temp.check(pg_temp.rows('leads') + pg_temp.rows('lead_contacts') + pg_temp.many() + pg_temp.feed() + pg_temp.ai() = 0, '3: another company reads our leads');
select pg_temp.blocked($q$select public.hub_write('a5510000-0000-0000-0000-00000000000a', 'leads/l55a', 'merge', '{"stage":"lost"}')$q$, '3: another company changes our lead');
reset role;
select pg_temp.login('a5500000-0000-0000-0000-00000000dead'); set role authenticated;
select pg_temp.check(pg_temp.rows('leads') + pg_temp.many() = 0, '3: a stranger reads leads');
reset role;
select pg_temp.login(null); set role anon;
select pg_temp.blocked($q$select * from public.hub_read('a5510000-0000-0000-0000-00000000000a', 'leads')$q$, '3: signed-out caller may call hub_read');
select pg_temp.blocked($q$select * from public.hub_docs where parent = 'leads'$q$, '3: signed-out caller reads hub_docs directly');
reset role;
select pg_temp.login(:'D'); set role authenticated;
select pg_temp.blocked($q$select * from public.hub_docs where parent = 'leads'$q$, '3: field reads hub_docs directly');
reset role;
select pg_temp.check(pg_temp.dat('leads/l55a') ->> 'stage' = 'meeting', '3: a refused write changed the lead');

-- ---------- 4. a stale version is refused (PT409) ----------
select pg_temp.login(:'O'); set role authenticated;
select pg_temp.check(pg_temp.code(format($q$select public.hub_write_checked('a5510000-0000-0000-0000-00000000000a', 'leads/l55a', 'merge', '{"stage":"proposal"}', %s)$q$, pg_temp.ver('leads/l55a') - 1)) = 'PT409',
  '4: a save on an old version was not refused with PT409');
select pg_temp.check(pg_temp.code($q$select public.hub_write_checked('a5510000-0000-0000-0000-00000000000a', 'leads/l55a', 'set', '{"title":"over"}', -1)$q$) = 'PT409',
  '4: "must not exist yet" overwrote an existing lead');
reset role;
select pg_temp.check(pg_temp.dat('leads/l55a') ->> 'stage' = 'meeting' and pg_temp.dat('leads/l55a') ->> 'title' like 'Zanzibar%', '4: a stale save changed the lead');

-- ---------- 5. C3 refused in every lead collection, from the page and from the sync door ----------
select pg_temp.login(:'O'); set role authenticated;
select pg_temp.blocked($q$select public.hub_write('a5510000-0000-0000-0000-00000000000a', 'leads/l55c3a', 'set', '{"title":"x","notes":"SSN 123-45-6789"}')$q$, '5: an SSN was stored on a lead');
select pg_temp.blocked($q$select public.hub_write('a5510000-0000-0000-0000-00000000000a', 'leads/l55a', 'merge', '{"timeline":[{"date":"2026-12-14","text":"their EIN is 84-1234567"}]}')$q$, '5: an EIN was stored in a lead timeline');
select pg_temp.blocked($q$select public.hub_write('a5510000-0000-0000-0000-00000000000a', 'lead_contacts/c55c3', 'set', '{"name":"x","notes":"routing number 102000021"}')$q$, '5: a bank routing number was stored on a contact');
select pg_temp.blocked($q$select public.hub_write('a5510000-0000-0000-0000-00000000000a', 'lead_contacts/c55a', 'merge', '{"notes":"Bank account 12345678"}')$q$, '5: a bank account was stored on a contact');
select pg_temp.blocked($q$select public.hub_write('a5510000-0000-0000-0000-00000000000a', 'lead_campaigns/k55c3', 'set', '{"subject":"Our tax ID: 841234567"}')$q$, '5: a tax ID was stored on a campaign');
select pg_temp.blocked($q$select public.hub_write('a5510000-0000-0000-0000-00000000000a', 'lead_inbox/i55c3', 'set', '{"why":"policy number GL-778899"}')$q$, '5: an insurance policy number was stored in the inbox');
select pg_temp.blocked($q$select public.hub_write('a5510000-0000-0000-0000-00000000000a', 'lead_optouts/o55c3', 'set', '{"address":"y@example.com","note":"social security 123456789"}')$q$, '5: a social security number was stored on an opt-out');
-- ordinary lead details still save: phones, dates, lot numbers, permit numbers, Notion ids, addresses
select pg_temp.allowed($q$select public.hub_write('a5510000-0000-0000-0000-00000000000a', 'leads/l55ok', 'set', '{"title":"Lot 640A, 306 Made Up Rd","notes":"Call 970-555-0100 or (970) 555 0101 x12. DEV-2026-099, Lot 151R-1, filed 2026-12-04. Tin roof, steel railings.","notion":{"leadId":12,"pageId":"2c1a5923-0c4a-80d1-8169-8744b611c34a"}}')$q$, '5: an ordinary lead (phones, dates, lot and permit numbers) was refused');
insert into pg_temp.keys select public.hub_new_sync_key('a5510000-0000-0000-0000-00000000000a');
reset role;
select pg_temp.key((select tok from pg_temp.keys limit 1));
set role anon;
select pg_temp.blocked($q$select public.hub_sync_write('leads/l55c3s', 'set', '{"title":"x","notes":"ssn 123-45-6789"}', -1)$q$, '5: the sync door (import) stored an SSN on a lead');
select pg_temp.allowed($q$select public.hub_sync_write('leads/l55imp', 'set', '{"title":"Imported made-up lead","origin":"import"}', -1)$q$, '5: the sync door (import) can not add an ordinary lead');
reset role;
select pg_temp.key(null);
select pg_temp.check(pg_temp.dat('leads/l55c3a') is null and pg_temp.dat('lead_contacts/c55c3') is null and pg_temp.dat('lead_campaigns/k55c3') is null
  and pg_temp.dat('lead_inbox/i55c3') is null and pg_temp.dat('lead_optouts/o55c3') is null and pg_temp.dat('leads/l55c3s') is null
  and coalesce(pg_temp.dat('lead_contacts/c55a') ->> 'notes', '') = '' and pg_temp.dat('leads/l55a') -> 'timeline' is null, '5: C3 text was stored');
-- other records are not checked by the lead rule (a sub's invoice number is not a lead)
select pg_temp.login(:'O'); set role authenticated;
select pg_temp.allowed($q$select public.hub_write('a5510000-0000-0000-0000-00000000000a', 'projects/pj1/punch/k2', 'set', '{"title":"Made-up 123-45-6789 shaped label"}')$q$, '5: the lead C3 rule blocks other Hub records');
reset role;

-- ---------- clean up (made-up companies; nothing else touched) ----------
delete from public.hub_changes where company_id in (:'A', :'B');
delete from public.hub_docs where company_id in (:'A', :'B');
delete from public.assistant_proposals where company_id in (:'A', :'B');

\o
select case when count(*) = 0 then 'ALL LEADS TESTS PASSED' else 'FAILED: ' || string_agg(why, '; ') end from pg_temp.failures;
do $$ begin if exists (select 1 from pg_temp.failures) then raise exception 'leads tests failed'; end if; end $$;
