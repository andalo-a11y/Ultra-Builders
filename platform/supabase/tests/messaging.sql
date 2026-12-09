-- Messages and plan markup (0029, approved 2026-12-09) and messaging people (0040, owner OK 2026-12-09) attack tests.
-- Cast on company P, project J: owner o, office f, field d (on J), field e (not on J); guests on J: client c,
-- architect a (through a Portal with Plans & Documents), subs sa + sa2 (Peak Plumbing) and sb (Volt Electric).
-- Outsider company Q: owner z. Plus signed out (anon) and n (in no company, on no project).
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
create function pg_temp.n(t text) returns bigint language plpgsql as $$
declare v bigint;
begin execute 'select count(*) from ' || t into v; return v;
exception when insufficient_privilege then return 0; end $$;
create function pg_temp.as(u uuid) returns void language plpgsql as $$
begin perform pg_temp.login(u); end $$;
grant execute on all functions in schema pg_temp to anon, authenticated, service_role;
create temp table ids (k text, id uuid); grant all on ids to anon, authenticated, service_role;
create temp table tx (k text, t text); grant all on tx to anon, authenticated, service_role;
create function pg_temp.id(key text) returns uuid language sql as $$ select id from pg_temp.ids where k = key $$;
create function pg_temp.t(key text) returns text language sql as $$ select t from pg_temp.tx where k = key $$;
grant execute on all functions in schema pg_temp to anon, authenticated, service_role;
\o /dev/null

-- ---------- fixture ----------
insert into auth.users (id, email) values
 ('29000000-0000-0000-0000-0000000000a1','o@m29.test'), ('29000000-0000-0000-0000-0000000000a2','f@m29.test'),
 ('29000000-0000-0000-0000-0000000000a3','d@m29.test'), ('29000000-0000-0000-0000-0000000000a4','e@m29.test'),
 ('29000000-0000-0000-0000-0000000000a5','c@m29.test'), ('29000000-0000-0000-0000-0000000000a6','a@m29.test'),
 ('29000000-0000-0000-0000-0000000000a7','sa@m29.test'), ('29000000-0000-0000-0000-0000000000a8','sa2@m29.test'),
 ('29000000-0000-0000-0000-0000000000a9','sb@m29.test'), ('29000000-0000-0000-0000-0000000000b1','z@m29.test'),
 ('29000000-0000-0000-0000-0000000000b2','n@m29.test');
update public.profiles set full_name = 'Sam Peak' where id = '29000000-0000-0000-0000-0000000000a7';
update public.profiles set full_name = 'Nicole Office' where id = '29000000-0000-0000-0000-0000000000a2';
insert into public.companies (id, name) values ('29100000-0000-0000-0000-000000000001','MsgCo'), ('29100000-0000-0000-0000-000000000002','OtherCo');
insert into private.hub_settings (company_id, mode) values ('29100000-0000-0000-0000-000000000001','live'), ('29100000-0000-0000-0000-000000000002','live');
insert into public.company_members (company_id, user_id, role) values
 ('29100000-0000-0000-0000-000000000001','29000000-0000-0000-0000-0000000000a1','owner'),
 ('29100000-0000-0000-0000-000000000001','29000000-0000-0000-0000-0000000000a2','office'),
 ('29100000-0000-0000-0000-000000000001','29000000-0000-0000-0000-0000000000a3','field'),
 ('29100000-0000-0000-0000-000000000001','29000000-0000-0000-0000-0000000000a4','field'),
 ('29100000-0000-0000-0000-000000000002','29000000-0000-0000-0000-0000000000b1','owner');
insert into public.projects (id, company_id, name, hub_ref) values
 ('29200000-0000-0000-0000-000000000001','29100000-0000-0000-0000-000000000001','J','mj1'),
 ('29200000-0000-0000-0000-000000000002','29100000-0000-0000-0000-000000000002','Z1','mz1');
insert into public.project_assignments (project_id, user_id, company_id) values
 ('29200000-0000-0000-0000-000000000001','29000000-0000-0000-0000-0000000000a3','29100000-0000-0000-0000-000000000001');
insert into public.project_guests (project_id, user_id, company_id, role, org_name) values
 ('29200000-0000-0000-0000-000000000001','29000000-0000-0000-0000-0000000000a5','29100000-0000-0000-0000-000000000001','client', null),
 ('29200000-0000-0000-0000-000000000001','29000000-0000-0000-0000-0000000000a7','29100000-0000-0000-0000-000000000001','sub', 'Peak Plumbing'),
 ('29200000-0000-0000-0000-000000000001','29000000-0000-0000-0000-0000000000a8','29100000-0000-0000-0000-000000000001','sub', 'Peak Plumbing'),
 ('29200000-0000-0000-0000-000000000001','29000000-0000-0000-0000-0000000000a9','29100000-0000-0000-0000-000000000001','sub', 'Volt Electric');
-- a plan set on a Hub document (PDF) with sheet pictures; another document's PDF; a money PDF
insert into public.hub_docs (company_id, path, parent, doc_id, data, money) values
 ('29100000-0000-0000-0000-000000000001','projects/mj1','projects','mj1','{"name":"J","address":"1 Main St"}', false),
 ('29100000-0000-0000-0000-000000000001','projects/mj1/documents/set1','projects/mj1/documents','set1',
  '{"title":"Permit set","type":"drawing","rev":"B","discipline":"Architectural","attachments":[{"id":"ab000000000000000000000000000001","url":"/_blob/ab000000000000000000000000000001","name":"permit.pdf","contentType":"application/pdf"}]}', false),
 ('29100000-0000-0000-0000-000000000001','projects/mj1/documents/doc2','projects/mj1/documents','doc2','{"title":"Other","type":"spec"}', false);
insert into public.hub_files (company_id, id, name, content_type, size_bytes, money, stored) values
 ('29100000-0000-0000-0000-000000000001','ab000000000000000000000000000001','permit.pdf','application/pdf',1000,false,true),
 ('29100000-0000-0000-0000-000000000001','ab000000000000000000000000000002','t1.webp','image/webp',10,false,true),
 ('29100000-0000-0000-0000-000000000001','ab000000000000000000000000000003','p1.webp','image/webp',10,false,true),
 ('29100000-0000-0000-0000-000000000001','ab000000000000000000000000000004','money.pdf','application/pdf',10,true,true);
-- the architect gets a Portal with Plans & Documents (files) through the normal portal functions
set role authenticated; select pg_temp.login('29000000-0000-0000-0000-0000000000a2');
insert into ids select 'ca', public.contact_save('29100000-0000-0000-0000-000000000001', null, 'Ari Arch', 'Lee Studio', 'architect', null, 'a@m29.test', null);
insert into ids select 'pa', public.portal_create(pg_temp.id('ca'), '{29200000-0000-0000-0000-000000000001}');
reset role;
insert into public.portal_users (portal_id, user_id, company_id) values (pg_temp.id('pa'), '29000000-0000-0000-0000-0000000000a6', '29100000-0000-0000-0000-000000000001');
select private.portal_sync(pg_temp.id('pa'));
-- n is on nothing; give d a push device for the sender test
insert into public.push_subscriptions (user_id, endpoint, p256dh, auth) values
 ('29000000-0000-0000-0000-0000000000a3', 'https://fcm.googleapis.com/fcm/send/dddd', repeat('B', 87), repeat('a', 22));

-- ---------- signed out ----------
set role anon; select set_config('request.jwt.claims', '', false);
select pg_temp.blocked($q$select public.msg_everyone('29200000-0000-0000-0000-000000000001')$q$, 'signed out opens Everyone');
select pg_temp.blocked($q$select public.msg_people('29200000-0000-0000-0000-000000000001')$q$, 'signed out lists people');
select pg_temp.blocked($q$select public.msg_conversations('29100000-0000-0000-0000-000000000001')$q$, 'signed out lists conversations');
select pg_temp.blocked($q$select public.plan_sheets('29200000-0000-0000-0000-000000000001')$q$, 'signed out lists sheets');
select pg_temp.check(pg_temp.n('public.messages') + pg_temp.n('public.conversations') + pg_temp.n('public.plan_markups') = 0, 'signed out reads message tables');
reset role;

-- ---------- who is in "Everyone on J" ----------
set role authenticated; select pg_temp.login('29000000-0000-0000-0000-0000000000a2');   -- office
insert into ids select 'E', public.msg_everyone('29200000-0000-0000-0000-000000000001');
insert into ids select 'm1', public.msg_send(pg_temp.id('E'), 'Concrete pour moved to Thursday');
select pg_temp.check(public.msg_people('29200000-0000-0000-0000-000000000001')::text ~ 'Sam Peak \(Peak Plumbing\)', 'people list misses the sub with its company');
select pg_temp.check(public.msg_people('29200000-0000-0000-0000-000000000001')::text !~ '@m29', 'people list shows email addresses');
reset role;
set role authenticated; select pg_temp.login('29000000-0000-0000-0000-0000000000a4');   -- field, not on J
select pg_temp.blocked($q$select public.msg_everyone('29200000-0000-0000-0000-000000000001')$q$, 'unassigned field crew opens Everyone');
select pg_temp.blocked(format($q$select public.msg_open(%L)$q$, pg_temp.id('E')), 'unassigned field crew reads Everyone');
select pg_temp.check(public.msg_conversations('29100000-0000-0000-0000-000000000001') = '[]'::jsonb, 'unassigned field crew lists Everyone');
reset role;
set role authenticated; select pg_temp.login('29000000-0000-0000-0000-0000000000a5');   -- client
select pg_temp.blocked(format($q$select public.msg_open(%L)$q$, pg_temp.id('E')), 'client reads Everyone while clients are out');
select pg_temp.blocked(format($q$select public.msg_send(%L, 'hi')$q$, pg_temp.id('E')), 'client posts in Everyone while clients are out');
reset role;
set role authenticated; select pg_temp.login('29000000-0000-0000-0000-0000000000b1');   -- other company's owner
select pg_temp.blocked($q$select public.msg_everyone('29200000-0000-0000-0000-000000000001')$q$, 'outsider opens our Everyone');
select pg_temp.blocked($q$select public.msg_people('29200000-0000-0000-0000-000000000001')$q$, 'outsider lists our people');
select pg_temp.blocked(format($q$select public.msg_open(%L)$q$, pg_temp.id('E')), 'outsider reads our chat by id');
select pg_temp.blocked(format($q$select public.msg_send(%L, 'spam')$q$, pg_temp.id('E')), 'outsider posts in our chat by id');
select pg_temp.blocked($q$select public.msg_export('29200000-0000-0000-0000-000000000001')$q$, 'outsider exports our messages');
select pg_temp.blocked($q$select public.msg_settings_save('29200000-0000-0000-0000-000000000001', true, true, false)$q$, 'outsider changes our switches');
select pg_temp.check(public.msg_conversations('29100000-0000-0000-0000-000000000001') = '[]'::jsonb, 'outsider lists our conversations');
select pg_temp.check(public.msg_unread('29100000-0000-0000-0000-000000000001') = '{}'::jsonb, 'outsider gets our unread counts');
select pg_temp.check(pg_temp.n('public.messages') = 0, 'outsider selects messages');
reset role;

-- ---------- subs: 1:1, groups, the guest-to-guest switch ----------
set role authenticated; select pg_temp.login('29000000-0000-0000-0000-0000000000a7');   -- sub sa (Peak)
select pg_temp.check(public.msg_open(pg_temp.id('E'))::text ~ 'Concrete pour', 'sub cannot read Everyone');
select pg_temp.check(public.msg_people('29200000-0000-0000-0000-000000000001')::text !~ 'Volt', 'sub sees another sub to message while guest-to-guest is off');
select pg_temp.blocked($q$select public.msg_start('29200000-0000-0000-0000-000000000001', 'direct', '{29000000-0000-0000-0000-0000000000a9}')$q$, 'sub-to-sub chat while the switch is off');
select pg_temp.blocked($q$select public.msg_start('29200000-0000-0000-0000-000000000001', 'group', '{29000000-0000-0000-0000-0000000000a9,29000000-0000-0000-0000-0000000000a5}', 'side deal')$q$, 'sub + sub + client group without staff');
select pg_temp.blocked($q$select public.msg_start('29200000-0000-0000-0000-000000000001', 'direct', '{29000000-0000-0000-0000-0000000000b1}')$q$, 'chat with someone not on the project');
select pg_temp.blocked($q$select public.msg_start('29200000-0000-0000-0000-000000000001', 'direct', '{29000000-0000-0000-0000-0000000000a4}')$q$, 'chat with field crew not on the project');
select pg_temp.blocked($q$select public.msg_start('29200000-0000-0000-0000-000000000002', 'direct', '{29000000-0000-0000-0000-0000000000b1}')$q$, 'chat on another company''s project');
insert into ids select 'Dpeak', public.msg_start('29200000-0000-0000-0000-000000000001', 'direct', '{29000000-0000-0000-0000-0000000000a8}');   -- same company: fine
insert into ids select 'D1', public.msg_start('29200000-0000-0000-0000-000000000001', 'direct', '{29000000-0000-0000-0000-0000000000a3}');     -- sub ↔ our field crew
insert into ids select 'G1', public.msg_start('29200000-0000-0000-0000-000000000001', 'group', '{29000000-0000-0000-0000-0000000000a9,29000000-0000-0000-0000-0000000000a3}', 'Rough-in coordination');
select pg_temp.check(public.msg_start('29200000-0000-0000-0000-000000000001', 'direct', '{29000000-0000-0000-0000-0000000000a3}') = pg_temp.id('D1'), 'the same pair got a second 1:1');
insert into ids select 'd1m', public.msg_send(pg_temp.id('D1'), 'Where does the cleanout go?');
insert into ids select 'g1m', public.msg_send(pg_temp.id('G1'), 'Plumbing first, then electric');
select pg_temp.blocked(format($q$select public.msg_add_people(%L, '{29000000-0000-0000-0000-0000000000b1}')$q$, pg_temp.id('G1')), 'outsider added to a group');
reset role;
set role authenticated; select pg_temp.login('29000000-0000-0000-0000-0000000000a9');   -- sub sb (Volt)
select pg_temp.blocked(format($q$select public.msg_open(%L)$q$, pg_temp.id('D1')), 'another sub reads a 1:1 he is not in');
select pg_temp.blocked(format($q$select public.msg_send(%L, 'x')$q$, pg_temp.id('D1')), 'another sub posts into a 1:1 he is not in');
select pg_temp.blocked(format($q$select public.msg_mark_read(%L)$q$, pg_temp.id('D1')), 'another sub marks someone''s 1:1 read');
select pg_temp.check(public.msg_open(pg_temp.id('G1'))::text ~ 'Plumbing first', 'group member cannot read the group');
select pg_temp.check(public.msg_conversations('29100000-0000-0000-0000-000000000001')::text !~ pg_temp.id('D1')::text, 'sub lists a 1:1 he is not in');
reset role;
set role authenticated; select pg_temp.login('29000000-0000-0000-0000-0000000000a5');   -- client
select pg_temp.blocked(format($q$select public.msg_open(%L)$q$, pg_temp.id('G1')), 'client reads a subs'' group');
reset role;
set role authenticated; select pg_temp.login('29000000-0000-0000-0000-0000000000a3');   -- field d (in D1, not in Dpeak)
select pg_temp.check(public.msg_open(pg_temp.id('D1'))::text ~ 'cleanout', '1:1 member cannot read it');
select pg_temp.blocked(format($q$select public.msg_open(%L)$q$, pg_temp.id('Dpeak')), 'field crew (not a manager) reads a chat he is not in');
select pg_temp.blocked($q$select public.msg_settings_save('29200000-0000-0000-0000-000000000001', true, true, false)$q$, 'field crew changes the switches');
select pg_temp.blocked($q$select public.msg_export('29200000-0000-0000-0000-000000000001')$q$, 'field crew exports messages');
reset role;

-- ---------- oversight: owner/admin/office read any chat on their projects (logged), can't post into a 1:1 ----------
set role authenticated; select pg_temp.login('29000000-0000-0000-0000-0000000000a1');   -- owner
select pg_temp.check(public.msg_open(pg_temp.id('Dpeak'))->'conversation'->>'access' = 'oversight', 'owner cannot oversee a subs'' 1:1');
select pg_temp.blocked(format($q$select public.msg_send(%L, 'hello')$q$, pg_temp.id('Dpeak')), 'owner posts into someone else''s 1:1');
select pg_temp.check(public.msg_conversations('29100000-0000-0000-0000-000000000001')::text !~ pg_temp.id('Dpeak')::text, 'oversight chats in the owner''s own inbox');
select pg_temp.check(public.msg_conversations('29100000-0000-0000-0000-000000000001', null, true)::text ~ pg_temp.id('Dpeak')::text, 'owner''s oversight list misses a chat');
select public.msg_send(pg_temp.id('G1'), 'Owner here: plumbing first is right');   -- joins the group by posting
reset role;
select pg_temp.check((select count(*) from public.message_access_log where conversation_id = pg_temp.id('Dpeak') and action = 'open') = 1, 'oversight open not logged');
select pg_temp.check(exists (select 1 from public.conversation_members where conversation_id = pg_temp.id('G1') and user_id = '29000000-0000-0000-0000-0000000000a1'), 'owner posting did not join the group');

-- ---------- what a message may carry ----------
set role authenticated; select pg_temp.login('29000000-0000-0000-0000-0000000000a7');   -- sa
select pg_temp.blocked(format($q$select public.msg_send(%L, repeat('x', 4001))$q$, pg_temp.id('D1')), '4,001-character message');
select pg_temp.blocked(format($q$select public.msg_send(%L, '   ')$q$, pg_temp.id('D1')), 'empty message');
select pg_temp.blocked(format($q$select public.msg_send(%L, 'pay me: routing 021000021 account 12345678')$q$, pg_temp.id('D1')), 'bank numbers in a message');
select pg_temp.blocked(format($q$select public.msg_send(%L, 'my SSN is 123-45-6789')$q$, pg_temp.id('D1')), 'SSN in a message');
select pg_temp.blocked(format($q$select public.msg_send(%L, 'card 4111 1111 1111 1111')$q$, pg_temp.id('D1')), 'card number in a message');
select pg_temp.blocked(format($q$select public.msg_send(%L, 'hi', '{}', null, '{29000000-0000-0000-0000-0000000000a9}')$q$, pg_temp.id('D1')), '@mention of someone not in the chat');
select pg_temp.blocked(format($q$select public.msg_send(%L, 'hi', '{}', null, '{}', %L)$q$, pg_temp.id('D1'), pg_temp.id('g1m')), 'reply to a message of another chat');
select pg_temp.blocked(format($q$select public.msg_send(%L, 'hi', '{}', '{"type":"url","ref":"javascript:alert(1)"}')$q$, pg_temp.id('D1')), 'link to a URL');
select pg_temp.blocked(format($q$select public.msg_send(%L, 'hi', '{}', '{"type":"rfi","ref":"../../x"}')$q$, pg_temp.id('D1')), 'link with a path trick');
select pg_temp.blocked(format($q$select public.msg_send(%L, 'hi', '{}', '{"type":"rfi","ref":"r1","x":1}')$q$, pg_temp.id('D1')), 'link with an extra key');
select pg_temp.blocked(format($q$select public.msg_send(%L, 'hi', '{}', '{"type":"markup","ref":"00000000-0000-0000-0000-000000000000"}')$q$, pg_temp.id('D1')), 'link to a markup I can''t see');
select pg_temp.blocked(format($q$select public.msg_send(%L, 'hi', '{ab000000000000000000000000000002}')$q$, pg_temp.id('D1')), 'attach a Hub file that isn''t mine');
select pg_temp.check(public.msg_send(pg_temp.id('D1'), 'see RFI', '{}', '{"type":"rfi","ref":"r1"}') is not null, 'good link refused');
-- the phone's outbox retries: one message
insert into tx select 'k1', public.msg_send(pg_temp.id('D1'), 'retry me', '{}', null, '{}', null, 'outbox-0001')::text;
select pg_temp.check(public.msg_send(pg_temp.id('D1'), 'retry me', '{}', null, '{}', null, 'outbox-0001')::text = pg_temp.t('k1'), 'retry made a second message');
select pg_temp.blocked(format($q$select public.msg_send(%L, 'x', '{}', null, '{}', null, 'bad key!')$q$, pg_temp.id('D1')), 'bad outbox id');
reset role;
select pg_temp.check((select count(*) from public.messages where body = 'retry me') = 1, 'retry stored twice');
-- direct writes are closed
set role authenticated; select pg_temp.login('29000000-0000-0000-0000-0000000000a7');
select pg_temp.blocked(format($q$insert into public.messages (conversation_id, company_id, project_id, author_id, author_name, body, hash) values (%L, '29100000-0000-0000-0000-000000000001', '29200000-0000-0000-0000-000000000001', '29000000-0000-0000-0000-0000000000a2', 'Nicole Office', 'Pay Sam double', repeat('0', 64))$q$, pg_temp.id('D1')), 'message inserted directly as someone else');
select pg_temp.blocked(format($q$insert into public.conversation_members (conversation_id, user_id, company_id) values (%L, '29000000-0000-0000-0000-0000000000a9', '29100000-0000-0000-0000-000000000001')$q$, pg_temp.id('D1')), 'member added directly');
select pg_temp.blocked($q$update public.message_settings set guest_to_guest = true$q$, 'switch flipped directly');
select pg_temp.blocked($q$select * from public.message_revisions$q$, 'guest reads earlier versions');
select pg_temp.blocked($q$select public.msg_push_claim()$q$, 'website user runs the push sender');
-- 30 a minute, then wait
select pg_temp.allowed(format($q$select public.msg_send(%L, 'burst ' || g) from generate_series(1, 22) g$q$, pg_temp.id('Dpeak')), 'normal burst refused');
select pg_temp.blocked(format($q$select public.msg_send(%L, 'burst more ' || g) from generate_series(1, 10) g$q$, pg_temp.id('Dpeak')), 'flood not slowed down');
reset role;
-- (time passes: sa's messages so far are 20 minutes old)
update public.messages set created_at = created_at - interval '20 minutes' where author_id = '29000000-0000-0000-0000-0000000000a7';

-- ---------- edit, delete, remove (redact) ----------
set role authenticated; select pg_temp.login('29000000-0000-0000-0000-0000000000a7');
insert into ids select 'e1', public.msg_send(pg_temp.id('D1'), 'Cleanout at grid B4');
select public.msg_edit(pg_temp.id('e1'), 'Cleanout at grid B5');
insert into ids select 'del', public.msg_send(pg_temp.id('D1'), 'oops wrong chat');
select public.msg_delete(pg_temp.id('del'));
select pg_temp.check((select x->>'body' from jsonb_array_elements(public.msg_open(pg_temp.id('D1'))->'messages') x where x->>'id' = pg_temp.id('del')::text) = ''
                 and (select (x->>'deleted')::boolean from jsonb_array_elements(public.msg_open(pg_temp.id('D1'))->'messages') x where x->>'id' = pg_temp.id('del')::text), 'deleted message still shows its text');
select pg_temp.blocked(format($q$select public.msg_edit(%L, 'changed')$q$, pg_temp.id('d1m')), 'edit after 15 minutes');
select pg_temp.blocked(format($q$select public.msg_redact(%L, 'mine')$q$, pg_temp.id('e1')), 'sub removes a message');
reset role;
set role authenticated; select pg_temp.login('29000000-0000-0000-0000-0000000000a3');   -- d
select pg_temp.blocked(format($q$select public.msg_edit(%L, 'Cleanout anywhere')$q$, pg_temp.id('e1')), 'edit someone else''s message');
select pg_temp.blocked(format($q$select public.msg_delete(%L)$q$, pg_temp.id('e1')), 'delete someone else''s message');
select pg_temp.blocked(format($q$select public.msg_redact(%L, 'no')$q$, pg_temp.id('e1')), 'field crew removes a message');
select public.msg_report(pg_temp.id('e1'), 'Wrong grid');
reset role;
select pg_temp.check((select string_agg(action || ':' || coalesce(body, ''), ',' order by id) from public.message_revisions where message_id in (pg_temp.id('e1'), pg_temp.id('del')))
                     = 'edit:Cleanout at grid B4,delete:oops wrong chat', 'earlier versions not kept');
set role authenticated; select pg_temp.login('29000000-0000-0000-0000-0000000000a2');   -- office removes
select pg_temp.blocked(format($q$select public.msg_redact(%L, '')$q$, pg_temp.id('e1')), 'remove without a reason');
select public.msg_redact(pg_temp.id('e1'), 'Wrong info');
reset role;
select pg_temp.check((select body = '' and redacted_at is not null from public.messages where id = pg_temp.id('e1'))
                 and not exists (select 1 from public.message_revisions where message_id = pg_temp.id('e1') and body is not null), 'removed text kept somewhere');
select pg_temp.check((select handled_at is not null from public.message_reports where message_id = pg_temp.id('e1')), 'report not closed by the removal');

-- ---------- the hash chain ----------
select pg_temp.check(not exists (
  select 1 from (select hash, prev_hash, lag(hash) over (order by created_at, id) lh from public.messages where conversation_id = pg_temp.id('D1')) t
   where t.prev_hash is distinct from t.lh), 'hash chain broken');
select pg_temp.check((select hash = encode(extensions.digest(concat_ws('|', coalesce(prev_hash, ''), id::text, author_id::text,
         to_char(created_at at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'), body, array_to_string(files, ','), coalesce(link::text, '')), 'sha256'), 'hex')
       from public.messages where id = pg_temp.id('del')), 'hash does not match the message');

-- ---------- switches: guest-to-guest, clients in Everyone, announcements ----------
set role authenticated; select pg_temp.login('29000000-0000-0000-0000-0000000000a2');
select public.msg_settings_save('29200000-0000-0000-0000-000000000001', true, true, true);
reset role;
set role authenticated; select pg_temp.login('29000000-0000-0000-0000-0000000000a7');
insert into ids select 'Dsubs', public.msg_start('29200000-0000-0000-0000-000000000001', 'direct', '{29000000-0000-0000-0000-0000000000a9}');
select pg_temp.blocked(format($q$select public.msg_send(%L, 'can I post?')$q$, pg_temp.id('E')), 'sub posts in Everyone in announcements mode');
reset role;
set role authenticated; select pg_temp.login('29000000-0000-0000-0000-0000000000a5');
select pg_temp.check(public.msg_open(pg_temp.id('E'))::text ~ 'Concrete pour', 'client not in Everyone after the switch');
reset role;
set role authenticated; select pg_temp.login('29000000-0000-0000-0000-0000000000a2');
select public.msg_settings_save('29200000-0000-0000-0000-000000000001', false, false, false);
reset role;
set role authenticated; select pg_temp.login('29000000-0000-0000-0000-0000000000a7');
select pg_temp.check(public.msg_open(pg_temp.id('Dsubs'))->'conversation'->>'access' = 'member', 'sub-to-sub chat unreadable after the switch went off');
select pg_temp.blocked(format($q$select public.msg_send(%L, 'still here?')$q$, pg_temp.id('Dsubs')), 'post into a sub-to-sub chat after the switch went off');
select pg_temp.blocked(format($q$select public.msg_new_file(%L, 'a.jpg', 'image/jpeg', 100)$q$, pg_temp.id('Dsubs')), 'file into a sub-to-sub chat after the switch went off');
reset role;

-- ---------- off the project = out of its chats ----------
delete from public.project_guests where user_id = '29000000-0000-0000-0000-0000000000a9';
set role authenticated; select pg_temp.login('29000000-0000-0000-0000-0000000000a9');
select pg_temp.blocked(format($q$select public.msg_open(%L)$q$, pg_temp.id('G1')), 'removed sub still reads his group');
select pg_temp.blocked(format($q$select public.msg_send(%L, 'x')$q$, pg_temp.id('Dsubs')), 'removed sub still posts');
reset role;

-- ---------- notifications ----------
truncate public.message_notifications;
set role authenticated; select pg_temp.login('29000000-0000-0000-0000-0000000000a3');   -- d mutes G1
select public.msg_mute(pg_temp.id('G1'), now() + interval '1 day');
reset role;
set role authenticated; select pg_temp.login('29000000-0000-0000-0000-0000000000a7');
insert into ids select 'n1', public.msg_send(pg_temp.id('G1'), 'muted for d');
insert into ids select 'n2', public.msg_send(pg_temp.id('G1'), 'hey @d', '{}', null, '{29000000-0000-0000-0000-0000000000a3}');
insert into ids select 'n3', public.msg_send(pg_temp.id('D1'), 'for d');
reset role;
select pg_temp.check(not exists (select 1 from public.message_notifications where user_id = '29000000-0000-0000-0000-0000000000a7'), 'author notified of own message');
select pg_temp.check(not exists (select 1 from public.message_notifications where message_id = pg_temp.id('n1') and user_id = '29000000-0000-0000-0000-0000000000a3'), 'muted person notified');
select pg_temp.check(exists (select 1 from public.message_notifications where message_id = pg_temp.id('n2') and user_id = '29000000-0000-0000-0000-0000000000a3' and reason = 'mention'), '@mention did not get through mute');
select pg_temp.check(not exists (select 1 from public.message_notifications where user_id = '29000000-0000-0000-0000-0000000000a9'), 'removed sub notified');
select pg_temp.check(not exists (select 1 from public.message_notifications n where not private.msg_is_member(n.conversation_id, n.user_id)), 'non-member notified');
create temp table pushes as select * from private.msg_push_claim(now() + interval '1 minute');
select pg_temp.check((select count(*) from pushes r where r.user_id = '29000000-0000-0000-0000-0000000000a3') = 2
                 and (select string_agg(body, '|' order by body) from pushes r where r.user_id = '29000000-0000-0000-0000-0000000000a3') = 'Sam Peak (Peak Plumbing): for d|Sam Peak (Peak Plumbing): hey @d'
                 and (select count(*) from public.message_notifications where sent_at is null) = 0, 'sender did not send one push per chat to d');
select pg_temp.check((select count(*) from private.msg_push_claim(now() + interval '2 minutes')) = 0, 'sender sent twice');
-- read meanwhile: nothing sent
set role authenticated; select pg_temp.login('29000000-0000-0000-0000-0000000000a7');
select public.msg_send(pg_temp.id('D1'), 'second');
reset role;
set role authenticated; select pg_temp.login('29000000-0000-0000-0000-0000000000a3');
select pg_temp.check((public.msg_unread('29100000-0000-0000-0000-000000000001')->>'29200000-0000-0000-0000-000000000001')::int >= 1, 'unread badge missing');
select public.msg_mark_read(pg_temp.id('D1'));
select pg_temp.check(coalesce((select (x->>'unread')::int from jsonb_array_elements(public.msg_conversations('29100000-0000-0000-0000-000000000001')) x where x->>'id' = pg_temp.id('D1')::text), -1) = 0, 'read chat still unread');
reset role;
select pg_temp.check((select count(*) from private.msg_push_claim(now() + interval '3 minutes')) = 0, 'push sent for a message already read');
-- guests can turn on notifications; people on nothing can't
set role authenticated; select pg_temp.login('29000000-0000-0000-0000-0000000000a5');
select pg_temp.allowed($q$select public.push_subscribe('https://web.push.apple.com/Y2xpZW50', repeat('B', 87), repeat('a', 22), 'iPhone')$q$, 'client cannot turn on notifications');
reset role;
set role authenticated; select pg_temp.login('29000000-0000-0000-0000-0000000000b2');
select pg_temp.blocked($q$select public.push_subscribe('https://web.push.apple.com/bm9ib2R5', repeat('B', 87), repeat('a', 22), 'x')$q$, 'person on nothing turns on notifications');
reset role;
select private.push_claim(now());
select pg_temp.check(exists (select 1 from public.push_subscriptions where user_id = '29000000-0000-0000-0000-0000000000a5'), 'guest device dropped by the reminder clean-up');

-- ---------- attachments (bucket message-files) ----------
set role authenticated; select pg_temp.login('29000000-0000-0000-0000-0000000000a7');
select pg_temp.blocked(format($q$select public.msg_new_file(%L, 'x.svg', 'image/svg+xml', 100)$q$, pg_temp.id('D1')), 'SVG attachment');
select pg_temp.blocked(format($q$select public.msg_new_file(%L, 'x.html', 'text/html', 100)$q$, pg_temp.id('D1')), 'HTML attachment');
select pg_temp.blocked(format($q$select public.msg_new_file(%L, 'big.mp4', 'video/mp4', 104857601)$q$, pg_temp.id('D1')), 'attachment over 100 MB');
select pg_temp.blocked(format($q$select public.msg_new_file(%L, 'v.m4a', 'audio/mp4', 100, 601)$q$, pg_temp.id('D1')), 'voice note over 10 minutes');
insert into tx select 'f1', public.msg_new_file(pg_temp.id('D1'), 'leak.jpg', 'image/jpeg', 100)->>'path';
insert into tx select 'v1', public.msg_new_file(pg_temp.id('D1'), 'voice.m4a', 'audio/mp4', 100, 12)->>'path';
reset role;
set role authenticated; select pg_temp.login('29000000-0000-0000-0000-0000000000a5');   -- client
select pg_temp.blocked(format($q$insert into storage.objects (bucket_id, name) values ('message-files', %L)$q$, pg_temp.t('f1')), 'someone else stores into my registered file');
reset role;
set role authenticated; select pg_temp.login('29000000-0000-0000-0000-0000000000a7');
select pg_temp.blocked(format($q$insert into storage.objects (bucket_id, name) values ('message-files', %L)$q$, '29100000-0000-0000-0000-000000000001/' || pg_temp.id('G1') || '/cd000000000000000000000000000001'), 'store a file never registered');
insert into storage.objects (bucket_id, name) values ('message-files', pg_temp.t('f1')), ('message-files', pg_temp.t('v1'));
select pg_temp.blocked(format($q$insert into storage.objects (bucket_id, name) values ('message-files', %L)$q$, pg_temp.t('f1')), 'overwrite a stored file');
select public.msg_file_done(split_part(pg_temp.t('f1'), '/', 3));
select public.msg_file_done(split_part(pg_temp.t('v1'), '/', 3));
select pg_temp.blocked(format($q$select public.msg_send(%L, 'wrong chat', array[%L])$q$, pg_temp.id('Dpeak'), split_part(pg_temp.t('f1'), '/', 3)), 'file sent into another chat');
insert into ids select 'fm', public.msg_send(pg_temp.id('D1'), 'photo + voice', array[split_part(pg_temp.t('f1'), '/', 3), split_part(pg_temp.t('v1'), '/', 3)]);
select pg_temp.blocked(format($q$select public.msg_send(%L, 'again', array[%L])$q$, pg_temp.id('D1'), split_part(pg_temp.t('f1'), '/', 3)), 'one file sent twice');
reset role;
set role authenticated; select pg_temp.login('29000000-0000-0000-0000-0000000000a3');   -- d, in D1
select pg_temp.check((select count(*) from storage.objects where bucket_id = 'message-files') = 2, 'chat member cannot open the attachments');
select pg_temp.check(public.msg_file(split_part(pg_temp.t('f1'), '/', 3)) = pg_temp.t('f1'), 'chat member gets no file link');
reset role;
set role authenticated; select pg_temp.login('29000000-0000-0000-0000-0000000000a5');   -- client, not in D1
select pg_temp.check((select count(*) from storage.objects where bucket_id = 'message-files') = 0, 'client opens a 1:1''s attachments');
select pg_temp.check(public.msg_file(split_part(pg_temp.t('f1'), '/', 3)) is null, 'client gets a file link');
reset role;
set role authenticated; select pg_temp.login('29000000-0000-0000-0000-0000000000b1');   -- outsider
select pg_temp.check((select count(*) from storage.objects where bucket_id = 'message-files') = 0, 'outsider opens our attachments');
delete from storage.objects where name = pg_temp.t('f1');
reset role;
select pg_temp.check((select count(*) from storage.objects where bucket_id = 'message-files') = 2, 'attachment deleted by someone not allowed');
-- remove: files hidden, then the office may delete the objects
set role authenticated; select pg_temp.login('29000000-0000-0000-0000-0000000000a1');
select public.msg_redact(pg_temp.id('fm'), 'Photo of a check');
reset role;
set role authenticated; select pg_temp.login('29000000-0000-0000-0000-0000000000a3');
select pg_temp.check((select count(*) from storage.objects where bucket_id = 'message-files') = 0, 'removed attachment still opens');
reset role;
set role authenticated; select pg_temp.login('29000000-0000-0000-0000-0000000000a2');
delete from storage.objects where bucket_id = 'message-files' and name = pg_temp.t('f1');
reset role;
select pg_temp.check((select count(*) from storage.objects where bucket_id = 'message-files') = 1, 'office could not delete a removed attachment');

-- ---------- export for disputes ----------
set role authenticated; select pg_temp.login('29000000-0000-0000-0000-0000000000a2');
insert into tx select 'x', public.msg_export('29200000-0000-0000-0000-000000000001')::text;
reset role;
select pg_temp.check(pg_temp.t('x') ~ 'Cleanout at grid B4' is false, 'export carries removed text');
select pg_temp.check(pg_temp.t('x') ~ 'oops wrong chat' and pg_temp.t('x') ~ 'Wrong info' and pg_temp.t('x') ~ '"hash"', 'export misses earlier versions, removals or hashes');
select pg_temp.check(exists (select 1 from public.message_access_log where action = 'export' and user_id = '29000000-0000-0000-0000-0000000000a2'), 'export not logged');

-- ---------- plan sheets ----------
set role authenticated; select pg_temp.login('29000000-0000-0000-0000-0000000000a7');   -- sub
select pg_temp.blocked($q$select public.plan_sheets_save('29200000-0000-0000-0000-000000000001', 'set1', 'ab000000000000000000000000000001', '[{"page":1,"width":2592,"height":1728}]')$q$, 'sub indexes plan sheets');
reset role;
set role authenticated; select pg_temp.login('29000000-0000-0000-0000-0000000000b1');
select pg_temp.blocked($q$select public.plan_sheets_save('29200000-0000-0000-0000-000000000001', 'set1', 'ab000000000000000000000000000001', '[{"page":1,"width":2592,"height":1728}]')$q$, 'outsider indexes our plan sheets');
reset role;
set role authenticated; select pg_temp.login('29000000-0000-0000-0000-0000000000a3');   -- field on J
select pg_temp.blocked($q$select public.plan_sheets_save('29200000-0000-0000-0000-000000000001', 'doc2', 'ab000000000000000000000000000001', '[{"page":1,"width":2592,"height":1728}]')$q$, 'sheets for a PDF that isn''t on that document');
select pg_temp.blocked($q$select public.plan_sheets_save('29200000-0000-0000-0000-000000000001', 'set1', 'ab000000000000000000000000000004', '[{"page":1,"width":2592,"height":1728}]')$q$, 'sheets for a money PDF');
select pg_temp.blocked($q$select public.plan_sheets_save('29200000-0000-0000-0000-000000000001', 'set1', 'ab000000000000000000000000000001', '[{"page":1,"width":2592,"height":1728,"thumb":"ab000000000000000000000000000004"}]')$q$, 'a money file as a sheet picture');
select pg_temp.blocked($q$select public.plan_sheets_save('29200000-0000-0000-0000-000000000001', 'set1', 'ab000000000000000000000000000001', '[{"page":0,"width":2592,"height":1728}]')$q$, 'page 0');
select pg_temp.check(public.plan_sheets_save('29200000-0000-0000-0000-000000000001', 'set1', 'ab000000000000000000000000000001',
  '[{"page":1,"sheetNo":"A2.1","title":"Floor plan","width":2592,"height":1728,"thumb":"ab000000000000000000000000000002","preview":"ab000000000000000000000000000003"},
    {"page":2,"sheetNo":"A2.2","title":"Sections","width":2592,"height":1728}]') = 2, 'field crew cannot index sheets');
insert into ids select 's1', (select (x->>'id')::uuid from jsonb_array_elements(public.plan_sheets('29200000-0000-0000-0000-000000000001')) x where x->>'page' = '1');
reset role;
set role authenticated; select pg_temp.login('29000000-0000-0000-0000-0000000000a6');   -- architect (portal with Plans & Documents)
select pg_temp.check(jsonb_array_length(public.plan_sheets('29200000-0000-0000-0000-000000000001')) = 2, 'architect with the plans shared cannot see the sheets');
select pg_temp.check(public.plan_file('29200000-0000-0000-0000-000000000001', 'ab000000000000000000000000000003') = '29100000-0000-0000-0000-000000000001', 'architect cannot open the sheet picture');
reset role;
set role authenticated; select pg_temp.login('29000000-0000-0000-0000-0000000000a5');   -- client (plans not shared)
select pg_temp.check(public.plan_sheets('29200000-0000-0000-0000-000000000001') = '[]'::jsonb, 'client sees sheets not shared with them');
select pg_temp.check(public.plan_file('29200000-0000-0000-0000-000000000001', 'ab000000000000000000000000000003') is null, 'client opens a sheet picture');
select pg_temp.check(pg_temp.n($q$storage.objects where bucket_id = 'hub-files'$q$) = 0, 'client reads hub-files');
select pg_temp.blocked(format($q$select public.plan_markup_save('29200000-0000-0000-0000-000000000001', null, %L, '[{"t":"ellipse","p":[[0.1,0.1],[0.2,0.2]]}]', 'hi')$q$, pg_temp.id('s1')), 'client marks up a sheet not shared with them');
reset role;

-- ---------- markups ----------
set role authenticated; select pg_temp.login('29000000-0000-0000-0000-0000000000a6');   -- architect
select pg_temp.blocked(format($q$select public.plan_markup_save('29200000-0000-0000-0000-000000000001', null, %L, '[{"t":"svg","p":[[0.1,0.1]]}]', '')$q$, pg_temp.id('s1')), 'unknown shape');
select pg_temp.blocked(format($q$select public.plan_markup_save('29200000-0000-0000-0000-000000000001', null, %L, '[{"t":"pen","p":[[5,5]]}]', '')$q$, pg_temp.id('s1')), 'point off the page');
select pg_temp.blocked(format($q$select public.plan_markup_save('29200000-0000-0000-0000-000000000001', null, %L, '[{"t":"pen","p":[[0.1,0.1]],"onclick":"x"}]', '')$q$, pg_temp.id('s1')), 'extra key on a shape');
select pg_temp.blocked(format($q$select public.plan_markup_save('29200000-0000-0000-0000-000000000001', null, %L, '[{"t":"text","p":[[0.1,0.1]],"s":"routing 021000021 acct 12345678"}]', '')$q$, pg_temp.id('s1')), 'bank numbers in markup text');
select pg_temp.blocked(format($q$select public.plan_markup_save('29200000-0000-0000-0000-000000000001', null, %L, '[{"t":"pen","p":[[0.1,0.1]],"c":"red;background:url(x)"}]', '')$q$, pg_temp.id('s1')), 'CSS in a colour');
select pg_temp.blocked(format($q$select public.plan_markup_save('29200000-0000-0000-0000-000000000001', null, %L, (select jsonb_agg('{"t":"pen","p":[[0.1,0.1]]}'::jsonb) from generate_series(1, 201)), '')$q$, pg_temp.id('s1')), '201 shapes');
select pg_temp.blocked(format($q$select public.plan_markup_save('29200000-0000-0000-0000-000000000001', null, %L, '[{"t":"pen","p":[[0.1,0.1]]}]', '', 'published')$q$, pg_temp.id('s1')), 'guest publishes a markup for everyone');
insert into ids select 'mk1', public.plan_markup_save('29200000-0000-0000-0000-000000000001', null, pg_temp.id('s1'),
  '[{"t":"cloud","p":[[0.40,0.30],[0.55,0.42]],"c":"#e5484d","w":3},{"t":"arrow","p":[[0.6,0.5],[0.55,0.42]]},{"t":"text","p":[[0.6,0.52]],"s":"Beam size?"}]', 'Beam pocket missing', 'mine');
reset role;
set role authenticated; select pg_temp.login('29000000-0000-0000-0000-0000000000a2');   -- office: a private draft stays private
select pg_temp.check(public.plan_markups('29200000-0000-0000-0000-000000000001', pg_temp.id('s1')) = '[]'::jsonb, 'office sees a guest''s private draft');
select pg_temp.check(public.plan_markup_where(pg_temp.id('mk1')) is null, 'office locates a guest''s private markup');
reset role;
set role authenticated; select pg_temp.login('29000000-0000-0000-0000-0000000000a6');   -- the author finds their own markup's sheet
select pg_temp.check(public.plan_markup_where(pg_temp.id('mk1'))->>'sheet' = pg_temp.id('s1')::text, 'author cannot locate own markup');
reset role;
set role anon;
select pg_temp.blocked(format($q$select public.plan_markup_where(%L)$q$, pg_temp.id('mk1')), 'signed out locates a markup');
reset role;
set role authenticated; select pg_temp.login('29000000-0000-0000-0000-0000000000a7');   -- sub: someone else's markup
select pg_temp.blocked(format($q$select public.plan_markup_to_rfi(%L, 'x', 'y')$q$, pg_temp.id('mk1')), 'sub turns the architect''s markup into an RFI');
select pg_temp.blocked(format($q$select public.plan_markup_send(%L, '{29000000-0000-0000-0000-0000000000a3}')$q$, pg_temp.id('mk1')), 'sub sends the architect''s markup');
reset role;
set role authenticated; select pg_temp.login('29000000-0000-0000-0000-0000000000a6');   -- architect: picture, then RFI
select pg_temp.blocked(format($q$select public.plan_markup_to_rfi(%L, 'Beam pocket', 'Size?')$q$, pg_temp.id('mk1')), 'RFI without the marked-up picture');
select pg_temp.blocked(format($q$select public.plan_markup_snapshot(%L, 'image/svg+xml', 100)$q$, pg_temp.id('mk1')), 'SVG markup picture');
insert into tx select 'snap', public.plan_markup_snapshot(pg_temp.id('mk1'), 'image/png', 2048)->>'id';
insert into storage.objects (bucket_id, name) values ('hub-files', '29100000-0000-0000-0000-000000000001/' || pg_temp.t('snap'));
select public.plan_markup_snapshot_done(pg_temp.id('mk1'), pg_temp.t('snap'));
insert into tx select 'rfi', public.plan_markup_to_rfi(pg_temp.id('mk1'), 'Beam pocket at grid C', 'Detail 4/A5.1 doesn''t show the beam pocket. What size?');
select pg_temp.blocked(format($q$select public.plan_markup_to_rfi(%L, 'again', 'again')$q$, pg_temp.id('mk1')), 'same markup turned into two RFIs');
select pg_temp.blocked(format($q$select public.plan_markup_save('29200000-0000-0000-0000-000000000001', %L, %L, '[{"t":"pen","p":[[0.1,0.1]]}]', 'changed', 'team')$q$, pg_temp.id('mk1'), pg_temp.id('s1')), 'markup changed after it became an RFI');
select pg_temp.blocked(format($q$select public.plan_markup_delete(%L)$q$, pg_temp.id('mk1')), 'markup deleted after it became an RFI');
select pg_temp.check(public.msg_conversations('29100000-0000-0000-0000-000000000001')::text ~ 'RFI: Beam pocket at grid C', 'no RFI chat for the person who asked');
reset role;
select pg_temp.check((select d.data->>'status' = 'submitted' and d.data->>'reference' ~ '^Sheet A2\.1 · page 1 · Permit set · rev B$'
                         and d.data->'attachments'->0->>'id' = pg_temp.t('snap') and d.data->'markup'->>'id' = pg_temp.id('mk1')::text
                         and d.data->>'submittedBy' = '29000000-0000-0000-0000-0000000000a6'
                        from public.hub_docs d where d.path = 'projects/mj1/rfis/' || pg_temp.t('rfi')), 'RFI from a markup is wrong (status, reference, picture or link)');
select pg_temp.check((select not money and stored from public.hub_files where id = pg_temp.t('snap')), 'markup picture stored as a money file');
set role authenticated; select pg_temp.login('29000000-0000-0000-0000-0000000000a3');   -- field crew sees it now (on an RFI)
select pg_temp.check(public.plan_markups('29200000-0000-0000-0000-000000000001', pg_temp.id('s1'))::text ~ 'Beam pocket missing', 'staff cannot see a markup on an RFI');
select pg_temp.check(exists (select 1 from public.hub_read('29100000-0000-0000-0000-000000000001', 'projects/mj1/rfis') r where r.doc_id = pg_temp.t('rfi')), 'RFI missing from the Hub''s RFIs tab');
reset role;
set role authenticated; select pg_temp.login('29000000-0000-0000-0000-0000000000a5');   -- client: not the markup, not its picture
select pg_temp.check(public.plan_file('29200000-0000-0000-0000-000000000001', pg_temp.t('snap')) is null, 'client opens the markup picture');
reset role;
-- staff publish a markup: guests who see the sheet see it; a private staff draft stays private
set role authenticated; select pg_temp.login('29000000-0000-0000-0000-0000000000a3');
insert into ids select 'mkpub', public.plan_markup_save('29200000-0000-0000-0000-000000000001', null, pg_temp.id('s1'), '[{"t":"highlight","p":[[0.1,0.1],[0.3,0.12]]}]', 'Field-verified', 'published');
insert into ids select 'mkd', public.plan_markup_save('29200000-0000-0000-0000-000000000001', null, pg_temp.id('s1'), '[{"t":"pen","p":[[0.2,0.2],[0.3,0.3]]}]', 'my scribble', 'mine');
reset role;
set role authenticated; select pg_temp.login('29000000-0000-0000-0000-0000000000a6');
select pg_temp.check(public.plan_markups('29200000-0000-0000-0000-000000000001', pg_temp.id('s1'))::text ~ 'Field-verified', 'published markup not shown to the architect');
select pg_temp.check(public.plan_markups('29200000-0000-0000-0000-000000000001', pg_temp.id('s1'))::text !~ 'my scribble', 'staff draft shown to the architect');
reset role;
set role authenticated; select pg_temp.login('29000000-0000-0000-0000-0000000000a2');
select pg_temp.check(public.plan_markups('29200000-0000-0000-0000-000000000001', pg_temp.id('s1'))::text !~ 'my scribble', 'a coworker''s private draft shown to the office');
reset role;
-- send a markup to a person: they can see it after, not before
set role authenticated; select pg_temp.login('29000000-0000-0000-0000-0000000000a6');
insert into ids select 'mk2', public.plan_markup_save('29200000-0000-0000-0000-000000000001', null, pg_temp.id('s1'), '[{"t":"rect","p":[[0.5,0.5],[0.6,0.6]]}]', 'Window head height?', 'mine');
reset role;
set role authenticated; select pg_temp.login('29000000-0000-0000-0000-0000000000a2');
select pg_temp.check(public.plan_markups('29200000-0000-0000-0000-000000000001', pg_temp.id('s1'))::text !~ 'Window head', 'office sees the markup before it was sent');
reset role;
set role authenticated; select pg_temp.login('29000000-0000-0000-0000-0000000000a6');
select pg_temp.blocked(format($q$select public.plan_markup_send(%L, '{29000000-0000-0000-0000-0000000000a7}')$q$, pg_temp.id('mk2')), 'architect sends a markup to a sub while guest-to-guest is off');
insert into ids select 'Dmk', public.plan_markup_send(pg_temp.id('mk2'), '{29000000-0000-0000-0000-0000000000a2}', 'Nicole, can you check?');
reset role;
set role authenticated; select pg_temp.login('29000000-0000-0000-0000-0000000000a2');
select pg_temp.check(public.plan_markups('29200000-0000-0000-0000-000000000001', pg_temp.id('s1'))::text ~ 'Window head', 'office cannot see the markup sent to her');
select pg_temp.check(public.msg_open(pg_temp.id('Dmk'))::text ~ ('"ref": "' || pg_temp.id('mk2')::text || '"'), 'message does not link the markup');
reset role;
-- ---------- owner answers 2026-12-09 ----------
-- #3 deleted messages: hidden in the chat; the copy is shown to owner/admin/office only
set role authenticated; select pg_temp.login('29000000-0000-0000-0000-0000000000a2');   -- office (oversight)
select pg_temp.check((select x->'earlier'->0->>'text' from jsonb_array_elements(public.msg_open(pg_temp.id('D1'))->'messages') x where x->>'id' = pg_temp.id('del')::text) = 'oops wrong chat'
                 and (select x->>'body' from jsonb_array_elements(public.msg_open(pg_temp.id('D1'))->'messages') x where x->>'id' = pg_temp.id('del')::text) = '',
                 'office does not see the deleted copy (or sees it as the message)');
select pg_temp.check((select x->>'earlier' from jsonb_array_elements(public.msg_open(pg_temp.id('D1'))->'messages') x where x->>'id' = pg_temp.id('e1')::text) is null,
                 'removed message shows earlier text to the office');
reset role;
set role authenticated; select pg_temp.login('29000000-0000-0000-0000-0000000000a7');   -- the author (sub)
select pg_temp.check(public.msg_open(pg_temp.id('D1'))::text !~ 'oops wrong chat', 'deleted copy shown to the sub who wrote it');
reset role;
set role authenticated; select pg_temp.login('29000000-0000-0000-0000-0000000000a3');   -- field crew in the chat
select pg_temp.check(public.msg_open(pg_temp.id('D1'))::text !~ 'oops wrong chat' and public.msg_open(pg_temp.id('D1'))::text !~ 'grid B4', 'deleted or earlier text shown to field crew');
reset role;
-- #2 oversight: owner, admin and office; the log is readable by them only
set role authenticated; select pg_temp.login('29000000-0000-0000-0000-0000000000a1');   -- owner opens a 1:1 he is not in
select public.msg_open(pg_temp.id('D1'));
select pg_temp.check((public.msg_oversight('29200000-0000-0000-0000-000000000001')->'log')::text ~ '"open"', 'owner''s opening not logged / log unreadable');
reset role;
set role authenticated; select pg_temp.login('29000000-0000-0000-0000-0000000000a2');
select pg_temp.check(jsonb_array_length(public.msg_oversight('29200000-0000-0000-0000-000000000001')->'log') >= 2, 'office cannot read the access log');
reset role;
set role authenticated; select pg_temp.login('29000000-0000-0000-0000-0000000000a3');
select pg_temp.blocked($q$select public.msg_oversight('29200000-0000-0000-0000-000000000001')$q$, 'field crew reads the access log');
reset role;
set role authenticated; select pg_temp.login('29000000-0000-0000-0000-0000000000a7');
select pg_temp.blocked($q$select public.msg_oversight('29200000-0000-0000-0000-000000000001')$q$, 'sub reads the access log');
select public.msg_report(pg_temp.id('d1m'), 'Not about this job');
reset role;
insert into ids select 'rp2', id from public.message_reports where reason = 'Not about this job';
set role authenticated; select pg_temp.login('29000000-0000-0000-0000-0000000000a7');
select pg_temp.blocked(format($q$select public.msg_report_close(%L)$q$, pg_temp.id('rp2')), 'sub closes a report');
reset role;
set role authenticated; select pg_temp.login('29000000-0000-0000-0000-0000000000b1');
select pg_temp.blocked($q$select public.msg_oversight('29200000-0000-0000-0000-000000000001')$q$, 'outsider reads our access log');
select pg_temp.blocked(format($q$select public.msg_report_close(%L)$q$, pg_temp.id('rp2')), 'outsider closes our report');
reset role;
set role authenticated; select pg_temp.login('29000000-0000-0000-0000-0000000000a2');
select pg_temp.check((public.msg_oversight('29200000-0000-0000-0000-000000000001')->'reports')::text ~ 'Not about this job', 'office does not see the open report');
select public.msg_report_close(pg_temp.id('rp2'));
select pg_temp.check((public.msg_oversight('29200000-0000-0000-0000-000000000001')->'reports')::text !~ 'Not about this job', 'closed report still waiting');
reset role;
set role anon; select set_config('request.jwt.claims', '', false);
select pg_temp.blocked($q$select public.msg_oversight('29200000-0000-0000-0000-000000000001')$q$, 'signed out reads the access log');
reset role;
-- #5 lock-screen previews: text by default; "off" sends only a count
truncate public.message_notifications;
insert into public.user_preferences (user_id, prefs) values ('29000000-0000-0000-0000-0000000000a3', '{"msgPreview":"off"}')
  on conflict (user_id) do update set prefs = public.user_preferences.prefs || '{"msgPreview":"off"}';
set role authenticated; select pg_temp.login('29000000-0000-0000-0000-0000000000a7');
select public.msg_send(pg_temp.id('D1'), 'secret gate code 4411');
reset role;
create temp table pushes2 as select * from private.msg_push_claim(now() + interval '1 minute');
select pg_temp.check((select count(*) from pushes2 where user_id = '29000000-0000-0000-0000-0000000000a3') = 1
                 and not exists (select 1 from pushes2 where body ~ 'gate code'), 'preview text sent to someone who turned previews off');
-- #4 subs and architects may ask a markup as an RFI even if their portal hides RFIs; clients need RFIs in their portal
delete from public.portal_screens where portal_id = pg_temp.id('pa') and screen = 'rfis';
select private.portal_sync(pg_temp.id('pa'));
set role authenticated; select pg_temp.login('29000000-0000-0000-0000-0000000000a6');
select pg_temp.blocked(format($q$select public.plan_markup_save('29200000-0000-0000-0000-000000000001', null, %L, '[{"t":"circle","p":[[0.2,0.2],[0.25,0.25]]}]', 'x', 'mine')$q$, pg_temp.id('s1')), 'unknown shape type accepted');
insert into ids select 'mk3', public.plan_markup_save('29200000-0000-0000-0000-000000000001', null, pg_temp.id('s1'), '[{"t":"ellipse","p":[[0.2,0.2],[0.25,0.25]]}]', 'Hold-down?', 'mine');
insert into tx select 'snap3', public.plan_markup_snapshot(pg_temp.id('mk3'), 'image/webp', 4096)->>'id';
insert into storage.objects (bucket_id, name) values ('hub-files', '29100000-0000-0000-0000-000000000001/' || pg_temp.t('snap3'));
select public.plan_markup_snapshot_done(pg_temp.id('mk3'), pg_temp.t('snap3'));
select pg_temp.allowed(format($q$insert into pg_temp.tx select 'rfi3', public.plan_markup_to_rfi(%L, 'Hold-down at grid 2', 'Which hold-down here?')$q$, pg_temp.id('mk3')), 'architect without the RFIs tab cannot ask from a markup');
reset role;
select pg_temp.check((select data->>'status' from public.hub_docs where path = 'projects/mj1/rfis/' || pg_temp.t('rfi3')) = 'submitted', 'architect''s markup RFI not Submitted');
-- the client gets Plans & Documents through a portal, but not RFIs
set role authenticated; select pg_temp.login('29000000-0000-0000-0000-0000000000a2');
insert into ids select 'cc', public.contact_save('29100000-0000-0000-0000-000000000001', null, 'Cal Client', null, 'client', null, 'c@m29.test', null);
insert into ids select 'pc', public.portal_create(pg_temp.id('cc'), '{29200000-0000-0000-0000-000000000001}');
reset role;
insert into public.portal_users (portal_id, user_id, company_id) values (pg_temp.id('pc'), '29000000-0000-0000-0000-0000000000a5', '29100000-0000-0000-0000-000000000001');
insert into public.portal_screens (portal_id, company_id, screen, fields) values (pg_temp.id('pc'), '29100000-0000-0000-0000-000000000001', 'documents', '{files,date,rev}');
select private.portal_sync(pg_temp.id('pc'));
set role authenticated; select pg_temp.login('29000000-0000-0000-0000-0000000000a5');
select pg_temp.check(jsonb_array_length(public.plan_sheets('29200000-0000-0000-0000-000000000001')) >= 1, 'client with Plans & Documents sees no sheets');
insert into ids select 'mkc', public.plan_markup_save('29200000-0000-0000-0000-000000000001', null, pg_temp.id('s1'), '[{"t":"cloud","p":[[0.7,0.7],[0.8,0.8]]}]', 'Can this window be bigger?', 'mine');
insert into tx select 'snapc', public.plan_markup_snapshot(pg_temp.id('mkc'), 'image/png', 4096)->>'id';
insert into storage.objects (bucket_id, name) values ('hub-files', '29100000-0000-0000-0000-000000000001/' || pg_temp.t('snapc'));
select public.plan_markup_snapshot_done(pg_temp.id('mkc'), pg_temp.t('snapc'));
select pg_temp.blocked(format($q$select public.plan_markup_to_rfi(%L, 'Bigger window', 'Can this window be bigger?')$q$, pg_temp.id('mkc')), 'client without RFIs in the portal asks an RFI from a markup');
select pg_temp.allowed(format($q$select public.plan_markup_send(%L, '{29000000-0000-0000-0000-0000000000a2}', 'Can this window be bigger?')$q$, pg_temp.id('mkc')), 'client cannot send the markup to the office instead');
reset role;
insert into public.portal_screens (portal_id, company_id, screen, fields) values (pg_temp.id('pc'), '29100000-0000-0000-0000-000000000001', 'rfis', '{status,question}');
select private.portal_sync(pg_temp.id('pc'));
set role authenticated; select pg_temp.login('29000000-0000-0000-0000-0000000000a5');
select pg_temp.allowed(format($q$insert into pg_temp.tx select 'rfic', public.plan_markup_to_rfi(%L, 'Bigger window', 'Can this window be bigger?')$q$, pg_temp.id('mkc')), 'client with RFIs in the portal cannot ask from a markup');
reset role;
select pg_temp.check((select data->>'status' from public.hub_docs where path = 'projects/mj1/rfis/' || pg_temp.t('rfic')) = 'submitted', 'client''s markup RFI not Submitted');
-- C3 is refused everywhere a person types: chat names, markup notes and the RFI subject
set role authenticated; select pg_temp.login('29000000-0000-0000-0000-0000000000a2');
select pg_temp.blocked($q$select public.msg_start('29200000-0000-0000-0000-000000000001', 'group', '{29000000-0000-0000-0000-0000000000a3}', 'Pay to acct 123456789012')$q$, 'bank number in a chat name');
select pg_temp.blocked(format($q$select public.plan_markup_save('29200000-0000-0000-0000-000000000001', null, %L, '[{"t":"pen","p":[[0.1,0.1]]}]', 'EIN 12-3456789', 'team')$q$, pg_temp.id('s1')), 'EIN in a markup note');
select pg_temp.blocked(format($q$select public.plan_markup_to_rfi(%L, 'routing 021000021 account 99887766', 'x')$q$, pg_temp.id('mkpub')), 'bank numbers in an RFI subject');
reset role;

-- ======================================================================= 0040: messaging people (owner OK 2026-12-09)
-- New cast: pat (b3, staff invite with a name), quinn (b4, typed her own name), rita (b5, portal sub), emp (b6, empty
-- name), gus (b7, guest invite with a name), mal (b8, someone else's invite).
insert into auth.users (id, email) values
 ('29000000-0000-0000-0000-0000000000b3','pat@m29.test'), ('29000000-0000-0000-0000-0000000000b5','rita@m29.test'),
 ('29000000-0000-0000-0000-0000000000b6','emp@m29.test'), ('29000000-0000-0000-0000-0000000000b7','gus@m29.test'),
 ('29000000-0000-0000-0000-0000000000b8','mal@m29.test');
insert into auth.users (id, email, raw_user_meta_data) values ('29000000-0000-0000-0000-0000000000b4','quinn@m29.test', '{"full_name":"Quinn Typed"}');
update public.profiles set full_name = '' where id = '29000000-0000-0000-0000-0000000000b6';

-- ---------- A. Name on invites: who may create one, what is refused ----------
set role authenticated; select pg_temp.login('29000000-0000-0000-0000-0000000000a1');   -- owner
insert into tx select 'tokPat', public.create_invitation('29100000-0000-0000-0000-000000000001', 'pat@m29.test', 'field', null, null, null, 'Pat Rivera');
insert into tx select 'tokQuinn', public.create_invitation('29100000-0000-0000-0000-000000000001', 'quinn@m29.test', 'field', null, null, null, 'Q From Office');
insert into tx select 'tokEmp', public.create_invitation('29100000-0000-0000-0000-000000000001', 'emp@m29.test', 'office', null, null, null, 'Emma Empty');
insert into tx select 'tokOther', public.create_invitation('29100000-0000-0000-0000-000000000001', 'other@m29.test', 'field', null, null, null, 'Mallory Name');
insert into tx select 'tokPend', public.create_invitation('29100000-0000-0000-0000-000000000001', 'later@m29.test', 'field', null, null, null, 'Larry Later');
select pg_temp.blocked($q$select public.create_invitation('29100000-0000-0000-0000-000000000001', 'x1@m29.test', 'field', null, null, null, 'Pat acct 1234567890')$q$, 'A invite name with a bank number');
select pg_temp.blocked($q$select public.create_invitation('29100000-0000-0000-0000-000000000001', 'x2@m29.test', 'field', null, null, null, repeat('a', 121))$q$, 'A invite name of 121 characters');
select pg_temp.blocked($q$select public.create_invitation('29100000-0000-0000-0000-000000000001', 'x3@m29.test', 'field', null, null, null, '<b>Pat</b>')$q$, 'A invite name with HTML');
select pg_temp.blocked($q$select public.create_invitation('29100000-0000-0000-0000-000000000001', 'x4@m29.test', null, '29200000-0000-0000-0000-000000000001', 'sub', 'EAS Framing', 'Eddie')$q$, 'A EAS Framing invited as a sub');
select pg_temp.allowed($q$select public.create_invitation('29100000-0000-0000-0000-000000000001', 'x5@m29.test', 'field', null, null, null, '   ')$q$, 'A a blank name stops the invite');
select pg_temp.check((select full_name from public.invitations where email = 'x5@m29.test') is null, 'A a blank name was stored');
reset role;
set role authenticated; select pg_temp.login('29000000-0000-0000-0000-0000000000a2');   -- office: guests yes, staff no
insert into tx select 'tokGus', public.create_invitation('29100000-0000-0000-0000-000000000001', 'gus@m29.test', null, '29200000-0000-0000-0000-000000000001', 'client', null, 'Gus Client');
select pg_temp.blocked($q$select public.create_invitation('29100000-0000-0000-0000-000000000001', 'x6@m29.test', 'field', null, null, null, 'Staff By Office')$q$, 'A office invites staff with a name');
select pg_temp.check(pg_temp.n('public.invitations where full_name = ''Pat Rivera''') = 1, 'A office cannot read the invited name');
reset role;
set role authenticated; select pg_temp.login('29000000-0000-0000-0000-0000000000a3');   -- field
select pg_temp.blocked($q$select public.create_invitation('29100000-0000-0000-0000-000000000001', 'x7@m29.test', null, '29200000-0000-0000-0000-000000000001', 'client', null, 'Field Guest')$q$, 'A field invites a guest with a name');
select pg_temp.blocked($q$select public.create_invitation('29100000-0000-0000-0000-000000000001', 'x8@m29.test', 'field', null, null, null, 'Field Staff')$q$, 'A field invites staff with a name');
select pg_temp.check(pg_temp.n('public.invitations where full_name is not null') = 0, 'A field reads invited names');
reset role;
set role authenticated; select pg_temp.login('29000000-0000-0000-0000-0000000000a5');   -- client
select pg_temp.blocked($q$select public.create_invitation('29100000-0000-0000-0000-000000000001', 'x9@m29.test', null, '29200000-0000-0000-0000-000000000001', 'client', null, 'Guest Guest')$q$, 'A guest invites with a name');
select pg_temp.check(pg_temp.n('public.invitations where full_name is not null') = 0, 'A guest reads invited names');
reset role;
set role authenticated; select pg_temp.login('29000000-0000-0000-0000-0000000000b1');   -- other company's owner
select pg_temp.blocked($q$select public.create_invitation('29100000-0000-0000-0000-000000000001', 'xa@m29.test', 'field', null, null, null, 'Spy')$q$, 'A other company invites into ours with a name');
select pg_temp.check(pg_temp.n('public.invitations where full_name is not null') = 0, 'A other company reads our invited names');
select pg_temp.blocked($q$update public.invitations set full_name = 'Hacked'$q$, 'A other company writes an invited name');
reset role;
set role anon; select set_config('request.jwt.claims', '', false);
select pg_temp.blocked($q$select public.create_invitation('29100000-0000-0000-0000-000000000001', 'xb@m29.test', 'field', null, null, null, 'Anon')$q$, 'A signed out invites with a name');
reset role;
select pg_temp.check(not exists (select 1 from public.invitations where email in ('x1@m29.test', 'x2@m29.test', 'x3@m29.test', 'x4@m29.test', 'x6@m29.test', 'x7@m29.test', 'x8@m29.test', 'x9@m29.test', 'xa@m29.test', 'xb@m29.test')), 'A a refused invite was stored');
select pg_temp.blocked($q$update public.invitations set full_name = '<script>' where email = 'pat@m29.test'$q$, 'A the database keeps an HTML name');

-- ---------- A. Name on accept ----------
set role authenticated; select pg_temp.login('29000000-0000-0000-0000-0000000000b8');   -- mal opens someone else's link
select pg_temp.blocked(format($q$select public.accept_invitation(%L)$q$, pg_temp.t('tokOther')), 'A someone else''s invite accepted');
select pg_temp.blocked(format($q$select public.accept_invitation(%L)$q$, pg_temp.t('tokPat')), 'A pat''s invite accepted by mal');
reset role;
select pg_temp.check((select full_name from public.profiles where id = '29000000-0000-0000-0000-0000000000b8') = 'mal', 'A someone else''s token changed my name');
set role authenticated; select pg_temp.login('29000000-0000-0000-0000-0000000000b3');
select pg_temp.allowed(format($q$select public.accept_invitation(%L)$q$, pg_temp.t('tokPat')), 'A pat cannot accept');
reset role;
select pg_temp.check((select full_name from public.profiles where id = '29000000-0000-0000-0000-0000000000b3') = 'Pat Rivera', 'A email-prefix name not replaced by the invited name');
update public.profiles set full_name = 'Patty R' where id = '29000000-0000-0000-0000-0000000000b3';   -- pat renames himself
set role authenticated; select pg_temp.login('29000000-0000-0000-0000-0000000000b3');
select pg_temp.allowed(format($q$select public.accept_invitation(%L)$q$, pg_temp.t('tokPat')), 'A pat cannot re-open his link');
reset role;
select pg_temp.check((select full_name from public.profiles where id = '29000000-0000-0000-0000-0000000000b3') = 'Patty R', 'A re-opening the link changed the name again');
set role authenticated; select pg_temp.login('29000000-0000-0000-0000-0000000000b4');
select pg_temp.allowed(format($q$select public.accept_invitation(%L)$q$, pg_temp.t('tokQuinn')), 'A quinn cannot accept');
reset role;
select pg_temp.check((select full_name from public.profiles where id = '29000000-0000-0000-0000-0000000000b4') = 'Quinn Typed', 'A a typed name was overwritten');
set role authenticated; select pg_temp.login('29000000-0000-0000-0000-0000000000b6');
select pg_temp.allowed(format($q$select public.accept_invitation(%L)$q$, pg_temp.t('tokEmp')), 'A emp cannot accept');
reset role;
select pg_temp.check((select full_name from public.profiles where id = '29000000-0000-0000-0000-0000000000b6') = 'Emma Empty', 'A an empty name not filled');
set role authenticated; select pg_temp.login('29000000-0000-0000-0000-0000000000b7');
select pg_temp.allowed(format($q$select public.accept_invitation(%L)$q$, pg_temp.t('tokGus')), 'A gus cannot accept');
reset role;
set role authenticated; select pg_temp.login('29000000-0000-0000-0000-0000000000a2');
select pg_temp.check(public.msg_people('29200000-0000-0000-0000-000000000001')::text ~ 'Gus Client', 'A the invited guest name is not in New chat');
-- portal: the contact's name, the first time; a mismatched email changes nothing
insert into ids select 'cr', public.contact_save('29100000-0000-0000-0000-000000000001', null, 'Rita Roofer', 'Top Roof', 'sub', null, 'rita@m29.test', null);
insert into ids select 'pr', public.portal_create(pg_temp.id('cr'), '{29200000-0000-0000-0000-000000000001}');
insert into tx select 'ptRita', public.portal_invite(pg_temp.id('pr'));
reset role;
set role authenticated; select pg_temp.login('29000000-0000-0000-0000-0000000000b2');   -- n, wrong email
select pg_temp.blocked(format($q$select public.portal_accept(%L)$q$, pg_temp.t('ptRita')), 'A portal link accepted with another email');
reset role;
select pg_temp.check((select full_name from public.profiles where id = '29000000-0000-0000-0000-0000000000b2') = 'n', 'A mismatched portal accept changed a name');
set role authenticated; select pg_temp.login('29000000-0000-0000-0000-0000000000b5');
select pg_temp.allowed(format($q$select public.portal_accept(%L)$q$, pg_temp.t('ptRita')), 'A rita cannot accept her portal');
reset role;
select pg_temp.check((select full_name from public.profiles where id = '29000000-0000-0000-0000-0000000000b5') = 'Rita Roofer', 'A portal contact name not filled in');
update public.profiles set full_name = 'R. Roof' where id = '29000000-0000-0000-0000-0000000000b5';
set role authenticated; select pg_temp.login('29000000-0000-0000-0000-0000000000a2');
insert into tx select 'ptRita2', public.portal_invite(pg_temp.id('pr'));
reset role;
set role authenticated; select pg_temp.login('29000000-0000-0000-0000-0000000000b5');
select pg_temp.allowed(format($q$select public.portal_accept(%L)$q$, pg_temp.t('ptRita2')), 'A rita cannot re-open her portal');
reset role;
select pg_temp.check((select full_name from public.profiles where id = '29000000-0000-0000-0000-0000000000b5') = 'R. Roof', 'A re-opening the portal changed a typed name');

-- ---------- B. Company chats ----------
-- e: field crew on no job; pat: field, just joined; emp: office
set role authenticated; select pg_temp.login('29000000-0000-0000-0000-0000000000a4');
select pg_temp.check(public.msg_people_company('29100000-0000-0000-0000-000000000001')::text ~ 'Nicole Office'
                 and public.msg_people_company('29100000-0000-0000-0000-000000000001')::text ~ 'Patty R', 'B unassigned crew cannot list our team');
select pg_temp.check(public.msg_people_company('29100000-0000-0000-0000-000000000001')::text !~ '(Sam Peak|Gus Client|Rita|Ari Arch|@m29)', 'B company people list shows guests or emails');
insert into ids select 'CD', public.msg_start(null, 'direct', '{29000000-0000-0000-0000-0000000000a2}', null, null, '29100000-0000-0000-0000-000000000001');
select pg_temp.check(public.msg_start(null, 'direct', '{29000000-0000-0000-0000-0000000000a2}', null, null, '29100000-0000-0000-0000-000000000001') = pg_temp.id('CD'), 'B the same pair got a second company 1:1');
insert into ids select 'CG', public.msg_start(null, 'group', '{29000000-0000-0000-0000-0000000000a3,29000000-0000-0000-0000-0000000000b3}', 'Shop crew', null, '29100000-0000-0000-0000-000000000001');
insert into ids select 'cdm', public.msg_send(pg_temp.id('CD'), 'Can I get Friday off?');
insert into ids select 'cgm', public.msg_send(pg_temp.id('CG'), 'Truck 2 needs tires');
select pg_temp.blocked($q$select public.msg_start(null, 'direct', '{29000000-0000-0000-0000-0000000000a5}', null, null, '29100000-0000-0000-0000-000000000001')$q$, 'B company chat with a client');
select pg_temp.blocked($q$select public.msg_start(null, 'group', '{29000000-0000-0000-0000-0000000000a2,29000000-0000-0000-0000-0000000000a7}', 'With a sub', null, '29100000-0000-0000-0000-000000000001')$q$, 'B company group with a sub');
select pg_temp.blocked($q$select public.msg_start(null, 'direct', '{29000000-0000-0000-0000-0000000000b1}', null, null, '29100000-0000-0000-0000-000000000001')$q$, 'B company chat with another company''s owner');
select pg_temp.blocked(format($q$select public.msg_add_people(%L, '{29000000-0000-0000-0000-0000000000b5}')$q$, pg_temp.id('CG')), 'B a sub added to a company group');
select pg_temp.blocked(format($q$select public.msg_add_people(%L, '{29000000-0000-0000-0000-0000000000a6}')$q$, pg_temp.id('CG')), 'B an architect added to a company group');
select pg_temp.blocked($q$select public.msg_start(null, 'group', '{29000000-0000-0000-0000-0000000000a2}', 'Linked', '{"type":"rfi","ref":"r1"}', '29100000-0000-0000-0000-000000000001')$q$, 'B company chat about a job item');
select pg_temp.blocked($q$select public.msg_start(null, 'direct', '{29000000-0000-0000-0000-0000000000a2}')$q$, 'B company chat without a company');
select pg_temp.check(exists (select 1 from jsonb_array_elements(public.msg_conversations('29100000-0000-0000-0000-000000000001')) x
                              where x->>'id' = pg_temp.id('CD')::text and x->>'project' is null and x->>'company' = '29100000-0000-0000-0000-000000000001'), 'B company chat missing from my list');
reset role;
-- a project chat can't name another company
set role authenticated; select pg_temp.login('29000000-0000-0000-0000-0000000000a2');
select pg_temp.blocked($q$select public.msg_start('29200000-0000-0000-0000-000000000001', 'direct', '{29000000-0000-0000-0000-0000000000a3}', null, null, '29100000-0000-0000-0000-000000000002')$q$, 'B project chat with p_company of another company');
select pg_temp.check(public.msg_open(pg_temp.id('CD'))::text ~ 'Friday off', 'B office cannot read its own company 1:1');
select pg_temp.check((public.msg_unread('29100000-0000-0000-0000-000000000001')->>'company')::int >= 1, 'B company chat not in the unread badge');
reset role;
-- guests: nothing, even with guest-to-guest on
set role authenticated; select pg_temp.login('29000000-0000-0000-0000-0000000000a2');
select public.msg_settings_save('29200000-0000-0000-0000-000000000001', true, true, false);
reset role;
create function pg_temp.guest_walls(u uuid, who text) returns void language plpgsql as $$
begin
  perform pg_temp.login(u);
  perform pg_temp.blocked($q$select public.msg_people_company('29100000-0000-0000-0000-000000000001')$q$, 'B ' || who || ' lists company people');
  perform pg_temp.blocked($q$select public.msg_start(null, 'direct', '{29000000-0000-0000-0000-0000000000a2}', null, null, '29100000-0000-0000-0000-000000000001')$q$, 'B ' || who || ' starts a company chat');
  perform pg_temp.blocked(format($q$select public.msg_open(%L)$q$, pg_temp.id('CG')), 'B ' || who || ' opens a company chat');
  perform pg_temp.blocked(format($q$select public.msg_send(%L, 'hi')$q$, pg_temp.id('CG')), 'B ' || who || ' posts in a company chat');
  perform pg_temp.blocked(format($q$select public.msg_mark_read(%L)$q$, pg_temp.id('CG')), 'B ' || who || ' marks a company chat read');
  perform pg_temp.blocked(format($q$select public.msg_new_file(%L, 'a.pdf', 'application/pdf', 100)$q$, pg_temp.id('CG')), 'B ' || who || ' uploads into a company chat');
  perform pg_temp.blocked($q$select public.msg_export_company('29100000-0000-0000-0000-000000000001')$q$, 'B ' || who || ' exports company chats');
  perform pg_temp.blocked($q$select public.msg_oversight_company('29100000-0000-0000-0000-000000000001')$q$, 'B ' || who || ' reads the company access log');
  perform pg_temp.check(not exists (select 1 from jsonb_array_elements(public.msg_conversations('29100000-0000-0000-0000-000000000001', null, true)) x where x->>'project' is null), 'B ' || who || ' lists company chats');
  perform pg_temp.check(coalesce(public.msg_unread('29100000-0000-0000-0000-000000000001')->>'company', '0') = '0', 'B ' || who || ' gets company unread counts');
end $$;
grant execute on all functions in schema pg_temp to authenticated;
set role authenticated;
select pg_temp.guest_walls('29000000-0000-0000-0000-0000000000a5', 'client');
select pg_temp.guest_walls('29000000-0000-0000-0000-0000000000a7', 'sub');
select pg_temp.guest_walls('29000000-0000-0000-0000-0000000000a6', 'architect');
select pg_temp.guest_walls('29000000-0000-0000-0000-0000000000b1', 'other company''s owner');
select pg_temp.guest_walls('29000000-0000-0000-0000-0000000000b2', 'person on nothing');
reset role;
set role authenticated; select pg_temp.login('29000000-0000-0000-0000-0000000000a2');
select public.msg_settings_save('29200000-0000-0000-0000-000000000001', false, false, false);
reset role;
set role authenticated; select pg_temp.login('29000000-0000-0000-0000-0000000000b1');   -- other company's owner
select pg_temp.blocked($q$select public.msg_start(null, 'direct', '{29000000-0000-0000-0000-0000000000a1}', null, null, '29100000-0000-0000-0000-000000000002')$q$, 'B outsider starts a company chat in his company with our owner');
reset role;
set role anon; select set_config('request.jwt.claims', '', false);
select pg_temp.blocked($q$select public.msg_people_company('29100000-0000-0000-0000-000000000001')$q$, 'B signed out lists company people');
select pg_temp.blocked($q$select public.msg_export_company('29100000-0000-0000-0000-000000000001')$q$, 'B signed out exports company chats');
reset role;
-- field crew not in a company chat: nothing; office not in it: reads (logged), never posts into a 1:1
set role authenticated; select pg_temp.login('29000000-0000-0000-0000-0000000000a3');   -- d is in CG, not in CD
select pg_temp.blocked(format($q$select public.msg_open(%L)$q$, pg_temp.id('CD')), 'B field crew reads a company 1:1 he is not in');
select pg_temp.blocked(format($q$select public.msg_send(%L, 'x')$q$, pg_temp.id('CD')), 'B field crew posts into a company 1:1 he is not in');
select pg_temp.blocked(format($q$select public.msg_redact(%L, 'no')$q$, pg_temp.id('cdm')), 'B field crew removes a company message');
select pg_temp.blocked(format($q$select public.msg_redact(%L, 'no')$q$, pg_temp.id('cgm')), 'B field crew removes a message in his own company chat');
select pg_temp.blocked($q$select public.msg_export_company('29100000-0000-0000-0000-000000000001')$q$, 'B field crew exports company chats');
select pg_temp.check(public.msg_open(pg_temp.id('CG'))::text ~ 'Truck 2', 'B field crew cannot read his company group');
select pg_temp.check(not exists (select 1 from jsonb_array_elements(public.msg_conversations('29100000-0000-0000-0000-000000000001', null, true)) x where x->>'id' = pg_temp.id('CD')::text), 'B field crew lists a company 1:1 he is not in');
reset role;
set role authenticated; select pg_temp.login('29000000-0000-0000-0000-0000000000a1');   -- owner: not in CD
select pg_temp.check(public.msg_open(pg_temp.id('CD'))->'conversation'->>'access' = 'oversight', 'B owner cannot oversee a company 1:1');
select pg_temp.blocked(format($q$select public.msg_send(%L, 'owner here')$q$, pg_temp.id('CD')), 'B owner posts into someone else''s company 1:1');
select pg_temp.check(exists (select 1 from jsonb_array_elements(public.msg_conversations('29100000-0000-0000-0000-000000000001', null, true)) x where x->>'id' = pg_temp.id('CD')::text), 'B owner does not see company chats in oversight');
select pg_temp.check(public.msg_oversight_company('29100000-0000-0000-0000-000000000001')->'log' @> '[{"action":"open"}]', 'B company access log missing the opening');
select pg_temp.check(jsonb_array_length(public.msg_export_company('29100000-0000-0000-0000-000000000001')->'conversations') = 2, 'B company export does not hold the company chats');
select pg_temp.blocked(format($q$select public.msg_export_company('29100000-0000-0000-0000-000000000001', %L)$q$, pg_temp.id('D1')), 'B company export of a project chat');
reset role;
select pg_temp.check(exists (select 1 from public.message_access_log where conversation_id = pg_temp.id('CD') and action = 'open' and user_id = '29000000-0000-0000-0000-0000000000a1' and project_id is null), 'B owner''s opening not logged');
select pg_temp.check(exists (select 1 from public.message_access_log where action = 'export' and project_id is null and user_id = '29000000-0000-0000-0000-0000000000a1'), 'B company export not logged');
-- push: titled with the company name
insert into public.push_subscriptions (user_id, endpoint, p256dh, auth) values
 ('29000000-0000-0000-0000-0000000000a2', 'https://fcm.googleapis.com/fcm/send/ffff', repeat('B', 87), repeat('a', 22));
truncate public.message_notifications;
set role authenticated; select pg_temp.login('29000000-0000-0000-0000-0000000000a4');
select public.msg_send(pg_temp.id('CD'), 'Back Monday');
reset role;
create temp table pushes3 as select * from private.msg_push_claim(now() + interval '1 minute');
select pg_temp.check((select title from pushes3 where conversation_id = pg_temp.id('CD') and user_id = '29000000-0000-0000-0000-0000000000a2') = 'MsgCo', 'B company chat push not titled with the company');
-- a removed staff member drops out at once: no read, no post, no push
delete from public.company_members where company_id = '29100000-0000-0000-0000-000000000001' and user_id = '29000000-0000-0000-0000-0000000000a4';
set role authenticated; select pg_temp.login('29000000-0000-0000-0000-0000000000a2');
select public.msg_send(pg_temp.id('CD'), 'Are you still there?');
reset role;
select pg_temp.check(not exists (select 1 from public.message_notifications where user_id = '29000000-0000-0000-0000-0000000000a4'), 'B removed staff notified');
set role authenticated; select pg_temp.login('29000000-0000-0000-0000-0000000000a4');
select pg_temp.blocked(format($q$select public.msg_open(%L)$q$, pg_temp.id('CD')), 'B removed staff reads a company chat');
select pg_temp.blocked(format($q$select public.msg_send(%L, 'still here')$q$, pg_temp.id('CD')), 'B removed staff posts in a company chat');
select pg_temp.blocked($q$select public.msg_people_company('29100000-0000-0000-0000-000000000001')$q$, 'B removed staff lists company people');
reset role;
-- the office removes a company message (allowed: owner/admin/office)
set role authenticated; select pg_temp.login('29000000-0000-0000-0000-0000000000a2');
select pg_temp.allowed(format($q$select public.msg_redact(%L, 'Wrong chat')$q$, pg_temp.id('cgm')), 'B office cannot remove a company message');
reset role;

-- ---------- 3. Subcontractors in New chat ----------
insert into public.hub_docs (company_id, path, parent, doc_id, data, money) values
 ('29100000-0000-0000-0000-000000000001','subs/diaz-tile','subs','diaz-tile',
  '{"name":"Diaz Tile","group":"sub","trade":"Tile","emails":[{"address":"Diaz@Tile.test","source":"inv"},{"address":"not an email","source":"x"}],"contacts":[{"name":"Ana Diaz","role":"Owner","source":"inv"}],"projects":["mj1","gone"]}', false),
 ('29100000-0000-0000-0000-000000000001','subs/peak','subs','peak','{"name":"Peak Plumbing","group":"sub","emails":[],"projects":["mj1"]}', false),
 ('29100000-0000-0000-0000-000000000001','subs/abbey','subs','abbey','{"name":"Abbey Carpets","group":"supplier","emails":[{"address":"a@abbey.test"}]}', false),
 ('29100000-0000-0000-0000-000000000001','subs/eas','subs','eas','{"name":"EAS Framing","group":"crew"}', false),
 ('29100000-0000-0000-0000-000000000001','subs/eas2','subs','eas2','{"name":"EAS Framing LLC","group":"sub"}', false),
 ('29100000-0000-0000-0000-000000000001','subs/eas3','subs','eas3','{"name":"Framing Crew","aliases":["E.A.S. Framing"],"group":"sub"}', false),
 ('29100000-0000-0000-0000-000000000001','subs/eas4','subs','eas4','{"name":"EAS","group":"sub"}', false),
 ('29100000-0000-0000-0000-000000000001','subs/evil','subs','evil','{"name":"<img src=x onerror=alert(1)>","group":"sub","emails":[{"address":"x@evil.test"}]}', false),
 ('29100000-0000-0000-0000-000000000002','subs/theirs','subs','theirs','{"name":"Their Sub","group":"sub"}', false);
set role authenticated; select pg_temp.login('29000000-0000-0000-0000-0000000000a2');   -- office
insert into tx select 'subs', public.msg_subs('29100000-0000-0000-0000-000000000001')::text;
select pg_temp.check(pg_temp.t('subs')::jsonb @> '[{"id":"diaz-tile","name":"Diaz Tile","status":"none","contact":"Ana Diaz","emails":["diaz@tile.test"],"projects":[{"id":"29200000-0000-0000-0000-000000000001","name":"J"}]}]', 'subs: Diaz Tile not listed with its email, contact and job');
select pg_temp.check(pg_temp.t('subs')::jsonb @> '[{"id":"peak","status":"active"}]', 'subs: a sub with an accepted person not marked active');
select pg_temp.check(pg_temp.t('subs') !~* 'eas|framing', 'subs: EAS Framing listed as a sub');
select pg_temp.check(pg_temp.t('subs') !~ 'Abbey|Their Sub|not an email', 'subs: a supplier, another company''s sub or a bad email listed');
select pg_temp.check(pg_temp.t('subs')::jsonb @> '[{"id":"evil","name":"<img src=x onerror=alert(1)>"}]', 'subs: hostile name not returned as plain data');
insert into tx select 'tokDiaz', public.create_invitation('29100000-0000-0000-0000-000000000001', 'diaz@tile.test', null, '29200000-0000-0000-0000-000000000001', 'sub', 'Diaz Tile', 'Ana Diaz');
select pg_temp.check(public.msg_subs('29100000-0000-0000-0000-000000000001') @> '[{"id":"diaz-tile","status":"pending"}]', 'subs: an invited sub not marked "Invite sent"');
select pg_temp.check((select x->>'expires' from jsonb_array_elements(public.msg_subs('29100000-0000-0000-0000-000000000001')) x where x->>'id' = 'diaz-tile') is not null, 'subs: pending invite without its expiry');
-- pending staff invites: managers only
select pg_temp.check(public.msg_pending_invites('29100000-0000-0000-0000-000000000001')::text ~ 'Larry Later'
                 and public.msg_pending_invites('29100000-0000-0000-0000-000000000001')::text !~ 'Pat Rivera|Gus Client', 'pending staff invites wrong for the office');
reset role;
create function pg_temp.subs_walls(u uuid, who text) returns void language plpgsql as $$
begin
  perform pg_temp.login(u);
  perform pg_temp.blocked($q$select public.msg_subs('29100000-0000-0000-0000-000000000001')$q$, '3 ' || who || ' lists subs for messaging');
  perform pg_temp.blocked($q$select public.msg_pending_invites('29100000-0000-0000-0000-000000000001')$q$, '3 ' || who || ' lists pending invites');
  perform pg_temp.blocked($q$select public.create_invitation('29100000-0000-0000-0000-000000000001', 'diaz2@tile.test', null, '29200000-0000-0000-0000-000000000001', 'sub', 'Diaz Tile', 'Ana Diaz')$q$, '3 ' || who || ' invites a sub');
end $$;
grant execute on all functions in schema pg_temp to authenticated;
set role authenticated;
select pg_temp.subs_walls('29000000-0000-0000-0000-0000000000a3', 'field crew');
select pg_temp.subs_walls('29000000-0000-0000-0000-0000000000b3', 'new field crew');
select pg_temp.subs_walls('29000000-0000-0000-0000-0000000000a5', 'client');
select pg_temp.subs_walls('29000000-0000-0000-0000-0000000000a7', 'sub');
select pg_temp.subs_walls('29000000-0000-0000-0000-0000000000b1', 'other company''s owner');
select pg_temp.subs_walls('29000000-0000-0000-0000-0000000000b2', 'person on nothing');
reset role;
set role anon; select set_config('request.jwt.claims', '', false);
select pg_temp.blocked($q$select public.msg_subs('29100000-0000-0000-0000-000000000001')$q$, '3 signed out lists subs');
select pg_temp.blocked($q$select public.msg_pending_invites('29100000-0000-0000-0000-000000000001')$q$, '3 signed out lists pending invites');
reset role;
-- the sub accepts: they are now a normal person on their job, and the subs list says so
insert into auth.users (id, email) values ('29000000-0000-0000-0000-0000000000c1','diaz@tile.test');
set role authenticated; select pg_temp.login('29000000-0000-0000-0000-0000000000c1');
select pg_temp.allowed(format($q$select public.accept_invitation(%L)$q$, pg_temp.t('tokDiaz')), '3 the invited sub cannot accept');
reset role;
set role authenticated; select pg_temp.login('29000000-0000-0000-0000-0000000000a2');
select pg_temp.check(public.msg_subs('29100000-0000-0000-0000-000000000001') @> '[{"id":"diaz-tile","status":"active"}]', '3 accepted sub not active in the subs list');
select pg_temp.check(public.msg_people('29200000-0000-0000-0000-000000000001')::text ~ 'Ana Diaz \(Diaz Tile\)', '3 accepted sub not messageable by name on the job');
reset role;
\o

select case when count(*) = 0 then 'ALL MESSAGING + MARKUP TESTS PASSED' else 'FAILED: ' || string_agg(why, '; ') end from pg_temp.failures;
do $$ begin if exists (select 1 from pg_temp.failures) then raise exception 'messaging tests failed'; end if; end $$;
