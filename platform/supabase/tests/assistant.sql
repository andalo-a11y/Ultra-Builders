-- Assistant step 1 (0011): chats, suggestions (approval inbox), usage. Attack cases first.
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
create temp table ids (k text primary key, v uuid);
grant all on ids to authenticated;
\o /dev/null

-- company C: owner O (b1), office F (b2), field A (b3), field M with money switch (b4); company Y: owner Z (b5)
insert into auth.users (id, email) values
 ('91000000-0000-0000-0000-0000000000b1','o@as.test'), ('91000000-0000-0000-0000-0000000000b2','f@as.test'),
 ('91000000-0000-0000-0000-0000000000b3','a@as.test'), ('91000000-0000-0000-0000-0000000000b4','m@as.test'),
 ('91000000-0000-0000-0000-0000000000b5','z@as.test');
update public.profiles set full_name = 'Olivia Owner' where id = '91000000-0000-0000-0000-0000000000b1';
insert into public.companies (id, name) values ('9d000000-0000-0000-0000-000000000001','AC'), ('9d000000-0000-0000-0000-000000000002','AY');
insert into public.company_members (company_id, user_id, role, money) values
 ('9d000000-0000-0000-0000-000000000001','91000000-0000-0000-0000-0000000000b1','owner', false),
 ('9d000000-0000-0000-0000-000000000001','91000000-0000-0000-0000-0000000000b2','office', false),
 ('9d000000-0000-0000-0000-000000000001','91000000-0000-0000-0000-0000000000b3','field', false),
 ('9d000000-0000-0000-0000-000000000001','91000000-0000-0000-0000-0000000000b4','field', true),
 ('9d000000-0000-0000-0000-000000000002','91000000-0000-0000-0000-0000000000b5','owner', false);
insert into private.hub_settings (company_id, mode, live_since) values ('9d000000-0000-0000-0000-000000000001', 'live', now());
insert into public.hub_docs (company_id, path, parent, doc_id, data, money, version) values
 ('9d000000-0000-0000-0000-000000000001','projects/p1','projects','p1','{"name":"306 N Willow","budget":999999}', false, 1),
 ('9d000000-0000-0000-0000-000000000001','projects/p1/invoices/i1','projects/p1/invoices','i1','{"vendor":"Stone Ridge","amount":637.5,"billStatus":"unbilled"}', true, 3),
 ('9d000000-0000-0000-0000-000000000001','projects/p1/punch/k1','projects/p1/punch','k1','{"title":"Stone ridge cap flashing","status":"todo"}', false, 1),
 ('9d000000-0000-0000-0000-000000000002','projects/q1/invoices/j1','projects/q1/invoices','j1','{"vendor":"Stone Ridge","amount":1}', true, 1);

-- ===== search and read: walls and the money switch =====
set role authenticated; select pg_temp.login('91000000-0000-0000-0000-0000000000b3');   -- field, no money
select pg_temp.check((select count(*) from public.assistant_search('9d000000-0000-0000-0000-000000000001','stone ridge')) = 1, 'field: search should find only the punch item');
select pg_temp.check(not exists (select 1 from public.assistant_search('9d000000-0000-0000-0000-000000000001','999999')), 'field: hidden project budget found by search');
select pg_temp.check((select data from public.assistant_get('9d000000-0000-0000-0000-000000000001', array['projects/p1'])) ? 'budget' = false, 'field: project budget visible');
select pg_temp.check(not exists (select 1 from public.assistant_get('9d000000-0000-0000-0000-000000000001', array['projects/p1/invoices/i1'])), 'field: invoice readable by path');
select pg_temp.check(not exists (select 1 from public.assistant_history('9d000000-0000-0000-0000-000000000001', 'projects/p1/invoices/i1')), 'field: invoice history readable');
select pg_temp.blocked($q$select * from public.assistant_search('9d000000-0000-0000-0000-000000000002','stone')$q$, 'field: searched another company');
select pg_temp.blocked($q$select * from public.assistant_get('9d000000-0000-0000-0000-000000000002', array['projects/q1/invoices/j1'])$q$, 'field: read another company');
reset role;

set role authenticated; select pg_temp.login('91000000-0000-0000-0000-0000000000b4');   -- field WITH money switch
select pg_temp.check((select count(*) from public.assistant_search('9d000000-0000-0000-0000-000000000001','stone ridge')) = 2, 'money switch: should see the invoice too');
reset role;
set role authenticated; select pg_temp.login('91000000-0000-0000-0000-0000000000b5');   -- other company owner
select pg_temp.check((select count(*) from public.assistant_search('9d000000-0000-0000-0000-000000000002','stone ridge')) = 1, 'other company sees only its own');
select pg_temp.blocked($q$select * from public.assistant_search('9d000000-0000-0000-0000-000000000001','stone')$q$, 'other company searched C');
reset role;
set role anon;
select pg_temp.blocked($q$select * from public.assistant_search('9d000000-0000-0000-0000-000000000001','stone')$q$, 'signed-out search');
select pg_temp.blocked($q$select * from public.assistant_chats$q$, 'signed-out reads chats');
reset role;

-- ===== chats are private to the person =====
set role authenticated; select pg_temp.login('91000000-0000-0000-0000-0000000000b3');
insert into ids select 'chatA', public.assistant_chat_new('9d000000-0000-0000-0000-000000000001', 'What is left on 306?');
select pg_temp.allowed($q$select public.assistant_chat_add((select v from ids where k='chatA'), 'user', 'What is left on 306?', null)$q$, 'add own message');
select pg_temp.blocked($q$select public.assistant_chat_new('9d000000-0000-0000-0000-000000000002', 'x')$q$, 'chat in another company');
select pg_temp.blocked($q$insert into public.assistant_chats (company_id, user_id) values ('9d000000-0000-0000-0000-000000000001','91000000-0000-0000-0000-0000000000b3')$q$, 'direct chat insert');
select pg_temp.blocked($q$insert into public.assistant_messages (chat_id, role, text) values ((select v from ids where k='chatA'), 'assistant', 'x')$q$, 'direct message insert');
select pg_temp.blocked($q$select public.assistant_chat_add((select v from ids where k='chatA'), 'system', 'x', null)$q$, 'bad role');
select pg_temp.blocked($q$select public.assistant_chat_add((select v from ids where k='chatA'), 'user', repeat('x', 100001), null)$q$, 'oversized message');
reset role;
set role authenticated; select pg_temp.login('91000000-0000-0000-0000-0000000000b1');   -- the owner
select pg_temp.check((select count(*) from public.assistant_chats) = 0, 'owner can read a worker''s chat');
select pg_temp.check((select count(*) from public.assistant_messages) = 0, 'owner can read a worker''s messages');
select pg_temp.blocked($q$select public.assistant_chat_add((select v from ids where k='chatA'), 'user', 'injected', null)$q$, 'owner wrote into a worker''s chat');
select pg_temp.allowed($q$select public.assistant_chat_delete((select v from ids where k='chatA'))$q$, 'delete call');
reset role;
select pg_temp.check((select count(*) from public.assistant_chats where id = (select v from ids where k='chatA')) = 1, 'owner deleted a worker''s chat');
set role authenticated; select pg_temp.login('91000000-0000-0000-0000-0000000000b3');
select pg_temp.check((select count(*) from public.assistant_messages) = 1, 'worker can''t read own messages');
reset role;

-- ===== suggestions (0028): strictly per person; the person approves their own, with their own rights =====
update public.profiles set full_name = 'Mia Money' where id = '91000000-0000-0000-0000-0000000000b4';
update public.profiles set full_name = 'Al Field' where id = '91000000-0000-0000-0000-0000000000b3';
set role authenticated; select pg_temp.login('91000000-0000-0000-0000-0000000000b3');
select pg_temp.blocked($q$select public.assistant_propose('9d000000-0000-0000-0000-000000000001', null, 'projects/p1/invoices/i1', 'merge', '{"billStatus":"open"}', 3, 'x', '', '')$q$, 'field suggested a money change');
select pg_temp.blocked($q$select public.assistant_propose('9d000000-0000-0000-0000-000000000001', (select v from ids where k='chatA'), '../etc', 'set', '{}', null, 'x', '', '')$q$, 'bad path suggested');
insert into ids select 'pPunch', public.assistant_propose('9d000000-0000-0000-0000-000000000001', (select v from ids where k='chatA'), 'projects/p1/punch/k1', 'merge', '{"status":"done"}', 1, 'Mark flashing done', 'Foreman said so', '');
insert into ids select 'pNew', public.assistant_propose('9d000000-0000-0000-0000-000000000001', (select v from ids where k='chatA'), 'projects/p1/punch/k9', 'set', '{"title":"Patch drywall","status":"todo"}', -1, 'Add punch item', 'Walkthrough', '');
-- a non-money record field staff can't change by hand (not one of the field collections)
insert into ids select 'pOther', public.assistant_propose('9d000000-0000-0000-0000-000000000001', null, 'projects/p1/contacts/c1', 'set', '{"name":"X"}', -1, 'Add contact', '', '');
select pg_temp.blocked($q$update public.assistant_proposals set status = 'applied'$q$, 'direct status write');
select pg_temp.blocked($q$select public.assistant_decide((select v from ids where k='pOther'), true)$q$, 'field applied a change they can''t make by hand');
select pg_temp.blocked($q$select public.assistant_decide((select v from ids where k='pNew'), true, '', '{"title":"x","status":"todo","billStatus":"paid"}')$q$, 'edit added a field');
reset role;
select pg_temp.check((select status from public.assistant_proposals where id = (select v from ids where k='pOther')) = 'pending', 'refused approval changed the status');
select pg_temp.check(not exists (select 1 from public.hub_docs where path = 'projects/p1/contacts/c1'), 'refused approval wrote the record');
set role authenticated; select pg_temp.login('91000000-0000-0000-0000-0000000000b4');   -- money switch: suggests and approves own
insert into ids select 'pInv', public.assistant_propose('9d000000-0000-0000-0000-000000000001', null, 'projects/p1/invoices/i1', 'merge', '{"billStatus":"open"}', 3, 'Stone Ridge #7 → Billed and Not Funded', 'In Draw 25, not funded', 'https://mail.example/1');
select pg_temp.check((select count(*) from public.assistant_proposals) = 1, 'money-switch worker sees others'' suggestions (should see only own)');
select pg_temp.blocked($q$select public.assistant_decide((select v from ids where k='pPunch'), true)$q$, 'worker approved a coworker''s suggestion');
select pg_temp.blocked($q$select public.assistant_undo((select v from ids where k='pPunch'))$q$, 'worker undid a coworker''s suggestion');
reset role;
set role authenticated; select pg_temp.login('91000000-0000-0000-0000-0000000000b2');   -- office
select pg_temp.check((select count(*) from public.assistant_proposals) = 0, 'office sees others'' suggestions');
select pg_temp.blocked($q$select public.assistant_decide((select v from ids where k='pInv'), true)$q$, 'office approved someone else''s suggestion');
reset role;
set role authenticated; select pg_temp.login('91000000-0000-0000-0000-0000000000b5');   -- other company owner
select pg_temp.check((select count(*) from public.assistant_proposals) = 0, 'other company sees C suggestions');
select pg_temp.blocked($q$select public.assistant_decide((select v from ids where k='pInv'), true)$q$, 'other company approved');
select pg_temp.blocked($q$select public.assistant_undo((select v from ids where k='pInv'))$q$, 'other company undid');
reset role;
set role authenticated; select pg_temp.login('91000000-0000-0000-0000-0000000000b1');   -- the owner: not even the owner
select pg_temp.check((select count(*) from public.assistant_proposals) = 0, 'owner sees other people''s suggestions (per-person rule)');
select pg_temp.blocked($q$select public.assistant_decide((select v from ids where k='pInv'), true)$q$, 'owner approved someone else''s suggestion');
select pg_temp.blocked($q$select public.assistant_decide((select v from ids where k='pPunch'), false)$q$, 'owner rejected someone else''s suggestion');
reset role;
set role anon;
select pg_temp.blocked($q$select public.assistant_decide((select v from ids where k='pInv'), true)$q$, 'signed-out approved');
reset role;
-- the money-switch worker applies their own money suggestion
set role authenticated; select pg_temp.login('91000000-0000-0000-0000-0000000000b4');
select pg_temp.check(public.assistant_decide((select v from ids where k='pInv'), true, 'ok') = 'applied', 'approve did not apply');
select pg_temp.blocked($q$select public.assistant_decide((select v from ids where k='pInv'), true)$q$, 'approved twice');
reset role;
select pg_temp.check((select data->>'billStatus' from public.hub_docs where company_id = '9d000000-0000-0000-0000-000000000001' and path = 'projects/p1/invoices/i1') = 'open', 'approved change not in the Hub');
select pg_temp.check((select data->>'vendor' from public.hub_docs where company_id = '9d000000-0000-0000-0000-000000000001' and path = 'projects/p1/invoices/i1') = 'Stone Ridge', 'merge lost other fields');
select pg_temp.check((select actor_name || '|' || source from public.hub_changes where company_id = '9d000000-0000-0000-0000-000000000001' and path = 'projects/p1/invoices/i1' order by seq desc limit 1) = 'Mia Money (approved assistant suggestion)|assistant', 'history does not name the approver');
-- the money switch is turned off: their money suggestion disappears from view and can't be undone
update public.company_members set money = false where user_id = '91000000-0000-0000-0000-0000000000b4';
set role authenticated; select pg_temp.login('91000000-0000-0000-0000-0000000000b4');
select pg_temp.check((select count(*) from public.assistant_proposals where money) = 0, 'money suggestion visible after the switch went off');
select pg_temp.blocked($q$select public.assistant_undo((select v from ids where k='pInv'))$q$, 'undo of a money change without the switch');
reset role;
update public.company_members set money = true where user_id = '91000000-0000-0000-0000-0000000000b4';
-- field: edit before approve (a new punch item), then undo it
set role authenticated; select pg_temp.login('91000000-0000-0000-0000-0000000000b3');
select pg_temp.check(public.assistant_decide((select v from ids where k='pNew'), true, '', '{"title":"Patch drywall, hall","status":"todo"}') = 'applied', 'edited approve did not apply');
reset role;
select pg_temp.check((select data->>'title' from public.hub_docs where path = 'projects/p1/punch/k9') = 'Patch drywall, hall', 'edited value not saved');
select pg_temp.check((select edited and data->>'title' = 'Patch drywall, hall' from public.assistant_proposals where id = (select v from ids where k='pNew')), 'edit not recorded on the suggestion');
set role authenticated; select pg_temp.login('91000000-0000-0000-0000-0000000000b3');
select pg_temp.check(public.assistant_undo((select v from ids where k='pNew')) = 'undone', 'undo of a created record failed');
select pg_temp.blocked($q$select public.assistant_undo((select v from ids where k='pNew'))$q$, 'undone twice');
reset role;
select pg_temp.check(not exists (select 1 from public.hub_docs where path = 'projects/p1/punch/k9'), 'undo did not remove the created record');
select pg_temp.check((select actor_name from public.hub_changes where path = 'projects/p1/punch/k9' order by seq desc limit 1) = 'Al Field (undid assistant change)', 'undo not in the history');
-- field approves own punch change, someone edits the record, undo is refused (no overwrite of newer work)
set role authenticated; select pg_temp.login('91000000-0000-0000-0000-0000000000b3');
select pg_temp.check(public.assistant_decide((select v from ids where k='pPunch'), true) = 'applied', 'field could not apply own punch suggestion');
reset role;
select pg_temp.check((select data->>'status' from public.hub_docs where path = 'projects/p1/punch/k1') = 'done', 'punch change not applied');
select private.hub_apply('9d000000-0000-0000-0000-000000000001', 'projects/p1/punch/k1', 'merge', '{"location":"Roof"}', null, null, 'Office', 'web');
set role authenticated; select pg_temp.login('91000000-0000-0000-0000-0000000000b3');
select pg_temp.blocked($q$select public.assistant_undo((select v from ids where k='pPunch'))$q$, 'undo overwrote a newer edit');
reset role;
select pg_temp.check((select data->>'location' from public.hub_docs where path = 'projects/p1/punch/k1') = 'Roof', 'refused undo changed the record');
-- a field change (no newer edit) is undone back to what it was
set role authenticated; select pg_temp.login('91000000-0000-0000-0000-0000000000b3');
insert into ids select 'pLoc', public.assistant_propose('9d000000-0000-0000-0000-000000000001', null, 'projects/p1/punch/k1', 'merge', '{"location":"Attic"}', (select version from public.assistant_get('9d000000-0000-0000-0000-000000000001', array['projects/p1/punch/k1'])), 'Move', '', '');
select pg_temp.check(public.assistant_decide((select v from ids where k='pLoc'), true) = 'applied', 'location change not applied');
select pg_temp.check(public.assistant_undo((select v from ids where k='pLoc')) = 'undone', 'undo of a change failed');
reset role;
select pg_temp.check((select data->>'location' from public.hub_docs where path = 'projects/p1/punch/k1') = 'Roof', 'undo did not put the old value back');
-- stale: a suggestion made on an old version is not applied over newer work
set role authenticated; select pg_temp.login('91000000-0000-0000-0000-0000000000b3');
insert into ids select 'pStale', public.assistant_propose('9d000000-0000-0000-0000-000000000001', null, 'projects/p1/punch/k1', 'merge', '{"status":"todo"}', 1, 'Reopen', '', '');
select pg_temp.check(public.assistant_decide((select v from ids where k='pStale'), true) = 'stale', 'stale suggestion applied over a newer edit');
reset role;
select pg_temp.check((select data->>'status' from public.hub_docs where company_id = '9d000000-0000-0000-0000-000000000001' and path = 'projects/p1/punch/k1') = 'done', 'stale suggestion changed the record');

-- ===== usage and budget =====
set role authenticated; select pg_temp.login('91000000-0000-0000-0000-0000000000b3');
select pg_temp.allowed($q$select public.assistant_usage_add('9d000000-0000-0000-0000-000000000001', 'claude-opus-5-5', 1000, 100, 0.006)$q$, 'log usage');
select pg_temp.blocked($q$select public.assistant_usage_add('9d000000-0000-0000-0000-000000000001', 'm', -5, 0, -1)$q$, 'negative usage (lowers the bill)');
select pg_temp.check((select count(*) from public.assistant_usage) = 0, 'field reads usage');
select pg_temp.blocked($q$select public.assistant_set('9d000000-0000-0000-0000-000000000001', 100000, 90, '')$q$, 'field changed the cap');
select pg_temp.check((select spent_usd from public.assistant_budget('9d000000-0000-0000-0000-000000000001')) = 0.006, 'budget total wrong');
reset role;
set role authenticated; select pg_temp.login('91000000-0000-0000-0000-0000000000b1');
select pg_temp.allowed($q$select public.assistant_set('9d000000-0000-0000-0000-000000000001', 25, 30, 'EAS Framing is our crew')$q$, 'owner sets cap');
select pg_temp.check((select cap_usd from public.assistant_budget('9d000000-0000-0000-0000-000000000001')) = 25, 'cap not saved');
reset role;

-- ===== retention: chats untouched for chat_days (30 now) are erased when a new chat starts =====
update public.assistant_chats set updated_at = now() - interval '31 days' where id = (select v from ids where k='chatA');
create temp table old_prop as select id from public.assistant_proposals
  where company_id = '9d000000-0000-0000-0000-000000000001' and status <> 'pending' and id not in (select v from ids where k in ('pPunch', 'pOther')) limit 1;
update public.assistant_proposals set decided_at = now() - interval '13 months' where id in (select id from old_prop);
insert into public.assistant_usage (company_id, at, model, input_tokens, output_tokens, cost_usd)
  values ('9d000000-0000-0000-0000-000000000001', now() - interval '25 months', 'old', 1, 1, 0);
set role authenticated; select pg_temp.login('91000000-0000-0000-0000-0000000000b4');
select public.assistant_chat_new('9d000000-0000-0000-0000-000000000001', 'new');
reset role;
select pg_temp.check((select count(*) from public.assistant_chats where id = (select v from ids where k='chatA')) = 0, 'old chat kept past retention');
select pg_temp.check((select count(*) from public.assistant_proposals where id = (select v from ids where k='pOther')) = 1, 'retention removed a waiting suggestion');
select pg_temp.check((select count(*) from old_prop) = 1, 'no decided suggestion to age (test setup)');
select pg_temp.check((select count(*) from public.assistant_proposals where id in (select id from old_prop)) = 0, 'decided suggestion kept past 1 year');
select pg_temp.check((select count(*) from public.assistant_usage where model = 'old') = 0, 'usage kept past 2 years');
select pg_temp.check((select count(*) from public.assistant_usage where company_id = '9d000000-0000-0000-0000-000000000001') >= 1, 'retention removed recent usage');

\o
select case when count(*) = 0 then 'ALL ASSISTANT TESTS PASSED' else 'FAILED: ' || string_agg(why, '; ') end from pg_temp.failures;
do $$ begin if exists (select 1 from pg_temp.failures) then raise exception 'assistant tests failed'; end if; end $$;
