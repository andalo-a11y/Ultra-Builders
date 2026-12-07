-- Share builder part 1 (0018) attack tests: guests get only the published sections, items and fields of their own
-- projects; crew names, drafts and money never go out; only owner/admin/office publish; RFI submissions.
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

-- company S (live Hub): owner f1, office f2, field f3; client f4 and sub f5 on job J (Hub ref "j1"); client f6 on job K;
-- company Z owner f7 with its own job Z1 and a client f8 there.
insert into auth.users (id, email) values
 ('be000000-0000-0000-0000-0000000000f1','o@sh.test'), ('be000000-0000-0000-0000-0000000000f2','f@sh.test'),
 ('be000000-0000-0000-0000-0000000000f3','d@sh.test'), ('be000000-0000-0000-0000-0000000000f4','c@sh.test'),
 ('be000000-0000-0000-0000-0000000000f5','s@sh.test'), ('be000000-0000-0000-0000-0000000000f6','k@sh.test'),
 ('be000000-0000-0000-0000-0000000000f7','z@sh.test'), ('be000000-0000-0000-0000-0000000000f8','zc@sh.test');
insert into public.companies (id, name) values ('bf000000-0000-0000-0000-000000000001','SC'), ('bf000000-0000-0000-0000-000000000002','SZ');
insert into private.hub_settings (company_id, mode) values ('bf000000-0000-0000-0000-000000000001','live');
insert into public.company_members (company_id, user_id, role) values
 ('bf000000-0000-0000-0000-000000000001','be000000-0000-0000-0000-0000000000f1','owner'),
 ('bf000000-0000-0000-0000-000000000001','be000000-0000-0000-0000-0000000000f2','office'),
 ('bf000000-0000-0000-0000-000000000001','be000000-0000-0000-0000-0000000000f3','field'),
 ('bf000000-0000-0000-0000-000000000002','be000000-0000-0000-0000-0000000000f7','owner');
insert into public.projects (id, company_id, name, hub_ref) values
 ('c3000000-0000-0000-0000-000000000001','bf000000-0000-0000-0000-000000000001','J','j1'),
 ('c3000000-0000-0000-0000-000000000002','bf000000-0000-0000-0000-000000000001','K','k1'),
 ('c3000000-0000-0000-0000-000000000003','bf000000-0000-0000-0000-000000000002','Z1','j1');
insert into public.project_guests (project_id, user_id, company_id, role, org_name) values
 ('c3000000-0000-0000-0000-000000000001','be000000-0000-0000-0000-0000000000f4','bf000000-0000-0000-0000-000000000001','client', null),
 ('c3000000-0000-0000-0000-000000000001','be000000-0000-0000-0000-0000000000f5','bf000000-0000-0000-0000-000000000001','sub', 'Sparks Electric'),
 ('c3000000-0000-0000-0000-000000000002','be000000-0000-0000-0000-0000000000f6','bf000000-0000-0000-0000-000000000001','client', null),
 ('c3000000-0000-0000-0000-000000000003','be000000-0000-0000-0000-0000000000f8','bf000000-0000-0000-0000-000000000002','client', null);
insert into public.hub_docs (company_id, path, parent, doc_id, data, money) values
 ('bf000000-0000-0000-0000-000000000001','projects/j1/punch/p1','projects/j1/punch','p1','{"title":"Paint touch-up","status":"todo","location":"Kitchen","assignees":["Bob Crew"],"description":"Scuff by door","activity":[{"who":"Bob Crew","what":"x"}],"comments":[{"who":"Bob Crew","text":"secret"}],"createdBy":"Bob Crew"}', false),
 ('bf000000-0000-0000-0000-000000000001','projects/j1/punch/p2','projects/j1/punch','p2','{"title":"Outlet cover","status":"done","location":"Bath","assignees":["Sparks Electric"]}', false),
 ('bf000000-0000-0000-0000-000000000001','projects/j1/phases/h1','projects/j1/phases','h1','{"name":"Framing","who":"Bob Crew","start":"2026-12-01","finish":"2026-12-20","status":"in_progress","pct":40,"notes":"On track"}', false),
 ('bf000000-0000-0000-0000-000000000001','projects/j1/rfis/r1','projects/j1/rfis','r1','{"number":1,"subject":"Beam size","question":"What size?","status":"sent","sentTo":"Arch","createdBy":"Bob Crew","activity":[{"who":"Bob Crew"}]}', false),
 ('bf000000-0000-0000-0000-000000000001','projects/j1/rfis/r2','projects/j1/rfis','r2','{"number":2,"subject":"Our draft","question":"internal","status":"draft"}', false),
 ('bf000000-0000-0000-0000-000000000001','projects/j1/invoices/i1','projects/j1/invoices','i1','{"vendor":"X","amount":999}', true),
 ('bf000000-0000-0000-0000-000000000001','projects/k1/punch/q1','projects/k1/punch','q1','{"title":"K item","status":"todo"}', false),
 ('bf000000-0000-0000-0000-000000000002','projects/j1/punch/z1','projects/j1/punch','z1','{"title":"Z company item","status":"todo"}', false);

-- 0022: Hub items are Internal until staff share them; subs get only items linked to their company
insert into public.hub_item_tags (project_id, page, doc_id, shared_with, sub_org) values
 ('c3000000-0000-0000-0000-000000000001','hub-punch','p1','client',null),
 ('c3000000-0000-0000-0000-000000000001','hub-punch','p2','everyone','Sparks Electric'),
 ('c3000000-0000-0000-0000-000000000001','hub-rfis','r1','everyone','Sparks Electric');

-- ---------- nothing is shared yet ----------
set role authenticated; select pg_temp.login('be000000-0000-0000-0000-0000000000f4');   -- client
select pg_temp.check(public.guest_hub_sections('c3000000-0000-0000-0000-000000000001') = '[]'::jsonb, 'client sees a section before anything is shared');
select pg_temp.blocked($q$select public.guest_hub('c3000000-0000-0000-0000-000000000001','hub-punch')$q$, 'client reads punch before it is shared');
select pg_temp.blocked($q$select public.guest_rfi_submit('c3000000-0000-0000-0000-000000000001','x','y')$q$, 'client submits an RFI before RFIs are shared');
select pg_temp.blocked($q$select * from public.hub_docs$q$, 'client reads hub_docs directly');
reset role;

-- ---------- who may publish ----------
set role authenticated; select pg_temp.login('be000000-0000-0000-0000-0000000000f3');   -- field
select pg_temp.blocked($q$select public.hub_share_save('c3000000-0000-0000-0000-000000000001','hub-punch',null,'x','clients','{}','{status}','[]','{}')$q$, 'field publishes a share');
select pg_temp.blocked($q$select public.hub_share_preview('c3000000-0000-0000-0000-000000000001','hub-punch','{status}','[]','{}')$q$, 'field previews a share');
reset role;
set role authenticated; select pg_temp.login('be000000-0000-0000-0000-0000000000f4');   -- client
select pg_temp.blocked($q$select public.hub_share_save('c3000000-0000-0000-0000-000000000001','hub-punch',null,'x','clients','{}','{status}','[]','{}')$q$, 'client publishes to themselves');
select pg_temp.blocked($q$insert into public.view_shares (company_id, project_id, page, name, audience) values ('bf000000-0000-0000-0000-000000000001','c3000000-0000-0000-0000-000000000001','hub-punch','x','clients')$q$, 'client inserts a share directly');
reset role;
set role authenticated; select pg_temp.login('be000000-0000-0000-0000-0000000000f7');   -- other company's owner
select pg_temp.blocked($q$select public.hub_share_save('c3000000-0000-0000-0000-000000000001','hub-punch',null,'x','clients','{}','{status}','[]','{}')$q$, 'other company publishes our project');
select pg_temp.blocked($q$select public.hub_share_preview('c3000000-0000-0000-0000-000000000001','hub-punch','{status,description}','[]','{}')$q$, 'other company previews our punch');
reset role;
set role authenticated; select pg_temp.login('be000000-0000-0000-0000-0000000000f2');   -- office: bad shares refused
select pg_temp.blocked($q$select public.hub_share_save('c3000000-0000-0000-0000-000000000001','hub-punch',null,'x','clients','{}','{assignees}','[]','{}')$q$, 'crew names shared');
select pg_temp.blocked($q$select public.hub_share_save('c3000000-0000-0000-0000-000000000001','hub-punch',null,'x','clients','{}','{comments}','[]','{}')$q$, 'comments shared');
select pg_temp.blocked($q$select public.hub_share_save('c3000000-0000-0000-0000-000000000001','hub-invoices',null,'x','clients','{}','{}','[]','{}')$q$, 'money section shared');
select pg_temp.blocked($q$select public.hub_share_save('c3000000-0000-0000-0000-000000000001','hub-phases',null,'x','clients','{}','{who}','[]','{}')$q$, 'phase crew shared');
select pg_temp.blocked($q$select public.hub_share_save('c3000000-0000-0000-0000-000000000001','hub-rfis',null,'x','clients','{}','{createdBy}','[]','{}')$q$, 'RFI author shared');
select pg_temp.blocked($q$select public.hub_share_save('c3000000-0000-0000-0000-000000000001','hub-punch',null,'x','clients','{}','{status}','[{"key":"assignees","op":"contains","value":"Bob"}]','{}')$q$, 'condition on crew names (leaks by testing)');
select pg_temp.blocked($q$select public.hub_share_save('c3000000-0000-0000-0000-000000000001','hub-punch',null,'x','people','{be000000-0000-0000-0000-0000000000f8}','{status}','[]','{}')$q$, 'shared with a person not on the project');
select pg_temp.blocked($q$select public.hub_share_save('c3000000-0000-0000-0000-000000000001','hub-punch',null,'x','clients','{}','{status}','[]','{../x}')$q$, 'bad picked id');
reset role;

-- ---------- office publishes: punch (all, status+location) to clients; RFIs (sent only) to everyone via people ----------
set role authenticated; select pg_temp.login('be000000-0000-0000-0000-0000000000f2');
create temp table ids (k text, id uuid); grant all on ids to authenticated;
insert into ids select 'punch', public.hub_share_save('c3000000-0000-0000-0000-000000000001','hub-punch',null,'Punch for client','clients','{}','{status,location}','[]','{}');
insert into ids select 'rfis', public.hub_share_save('c3000000-0000-0000-0000-000000000001','hub-rfis',null,'RFIs','people','{be000000-0000-0000-0000-0000000000f4,be000000-0000-0000-0000-0000000000f5}','{status,question}','[]','{}');
insert into ids select 'subpunch', public.hub_share_save('c3000000-0000-0000-0000-000000000001','hub-punch',null,'Sub punch','subs','{}','{status}','[]','{p2}');
select pg_temp.check((public.hub_share_preview('c3000000-0000-0000-0000-000000000001','hub-rfis','{status}','[]','{}')->'rows')::text not like '%Our draft%', 'preview shows our draft RFI');
reset role;

-- client: punch rows with only status + location; no crew names, comments, history; nothing from other projects
set role authenticated; select pg_temp.login('be000000-0000-0000-0000-0000000000f4');
create temp table got (j jsonb); grant all on got to authenticated;
insert into got select public.guest_hub('c3000000-0000-0000-0000-000000000001','hub-punch');
select pg_temp.check((select jsonb_array_length(j->'rows') from got) = 2, 'client punch: wrong row count');
select pg_temp.check((select j::text from got) like '%Kitchen%', 'client punch: location missing');
select pg_temp.check((select j::text from got) not like '%Bob Crew%', 'client punch: crew name leaked');
select pg_temp.check((select j::text from got) not like '%secret%' and (select j::text from got) not like '%Scuff%', 'client punch: comments or unshared description leaked');
select pg_temp.check((select j::text from got) not like '%K item%' and (select j::text from got) not like '%Z company%', 'client punch: another project leaked');
select pg_temp.check((select j::text from got) not like '%999%', 'client punch: money leaked');
select pg_temp.blocked($q$select public.guest_hub('c3000000-0000-0000-0000-000000000001','hub-punch',(select id from ids where k = 'subpunch'))$q$, 'client opens the subs'' share');
select pg_temp.blocked($q$select public.guest_hub('c3000000-0000-0000-0000-000000000001','hub-phases')$q$, 'client reads an unshared section');
select pg_temp.blocked($q$select public.guest_hub('c3000000-0000-0000-0000-000000000002','hub-punch')$q$, 'client reads another project');
select pg_temp.check((select jsonb_array_length(x) from (select public.guest_hub_sections('c3000000-0000-0000-0000-000000000001') x) y) = 2, 'client should see punch + RFIs sections');
-- RFIs: the sent one, not our draft; then they submit one and see it, but not its author's uuid
delete from got; insert into got select public.guest_hub('c3000000-0000-0000-0000-000000000001','hub-rfis');
select pg_temp.check((select j::text from got) like '%RFI-001%' and (select j::text from got) not like '%Our draft%', 'client RFIs: draft shown or sent missing');
select pg_temp.check((select j::text from got) not like '%Bob Crew%', 'client RFIs: author leaked');
select pg_temp.allowed($q$select public.guest_rfi_submit('c3000000-0000-0000-0000-000000000001','Tile layout','Which way does the tile run?','A5.2')$q$, 'client could not submit an RFI');
select pg_temp.blocked($q$select public.guest_rfi_submit('c3000000-0000-0000-0000-000000000001','','x')$q$, 'empty subject accepted');
select pg_temp.blocked($q$select public.guest_rfi_submit('c3000000-0000-0000-0000-000000000001','x', repeat('y', 4001))$q$, 'huge question accepted');
select pg_temp.blocked($q$select public.guest_rfi_submit('c3000000-0000-0000-0000-000000000002','x','y')$q$, 'submitted to another project');
delete from got; insert into got select public.guest_hub('c3000000-0000-0000-0000-000000000001','hub-rfis');
select pg_temp.check((select j::text from got) like '%Tile layout%', 'client can''t see own submission');
select pg_temp.check((select j::text from got) not like '%submittedBy%', 'submitter id leaked');
reset role;
select pg_temp.check((select data->>'status' from public.hub_docs where data->>'subject' = 'Tile layout') = 'submitted', 'submission not marked submitted');
select pg_temp.check((select count(*) from public.hub_changes where path like 'projects/j1/rfis/rfi_g%' and source = 'web' and actor = 'be000000-0000-0000-0000-0000000000f4') = 1, 'submission not in the Hub history (no live update / sync)');

-- sub: their share has only the picked item; can't see the client's punch share; doesn't see the client's submission
set role authenticated; select pg_temp.login('be000000-0000-0000-0000-0000000000f5');
delete from got; insert into got select public.guest_hub('c3000000-0000-0000-0000-000000000001','hub-punch');
select pg_temp.check((select j::text from got) like '%Outlet cover%' and (select j::text from got) not like '%Paint%', 'sub punch: not limited to the picked item');
select pg_temp.blocked($q$select public.guest_hub('c3000000-0000-0000-0000-000000000001','hub-punch',(select id from ids where k = 'punch'))$q$, 'sub opens the clients'' share');
delete from got; insert into got select public.guest_hub('c3000000-0000-0000-0000-000000000001','hub-rfis');
select pg_temp.check((select j::text from got) not like '%Tile layout%', 'sub sees the client''s submission');
reset role;

-- client of K and the other company's client: nothing from J
set role authenticated; select pg_temp.login('be000000-0000-0000-0000-0000000000f6');
select pg_temp.blocked($q$select public.guest_hub('c3000000-0000-0000-0000-000000000001','hub-punch')$q$, 'client of another job reads J');
reset role;
set role authenticated; select pg_temp.login('be000000-0000-0000-0000-0000000000f8');
select pg_temp.blocked($q$select public.guest_hub('c3000000-0000-0000-0000-000000000003','hub-punch')$q$, 'other company''s client reads a share that was never made');
reset role;

-- unpublish: gone right away; field can't unpublish
set role authenticated; select pg_temp.login('be000000-0000-0000-0000-0000000000f3');
select pg_temp.blocked($q$do $d$ begin perform public.view_share_delete((select id from ids where k = 'punch')); if exists (select 1 from ids) then null; end if; end $d$$q$, 'field unpublished');
reset role;
set role authenticated; select pg_temp.login('be000000-0000-0000-0000-0000000000f2');
select public.view_share_delete((select id from ids where k = 'punch'));
reset role;
set role authenticated; select pg_temp.login('be000000-0000-0000-0000-0000000000f4');
select pg_temp.blocked($q$select public.guest_hub('c3000000-0000-0000-0000-000000000001','hub-punch')$q$, 'unpublished punch still readable');
select pg_temp.check(not exists (select 1 from public.guest_views('c3000000-0000-0000-0000-000000000001')), 'Hub shares show up as website item views');
reset role;

\o
select case when count(*) = 0 then 'ALL HUB SHARE TESTS PASSED' else 'FAILED: ' || string_agg(why, '; ') end from pg_temp.failures;
do $$ begin if exists (select 1 from pg_temp.failures) then raise exception 'hub share tests failed'; end if; end $$;
