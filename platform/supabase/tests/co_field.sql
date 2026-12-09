-- Change orders for the field crew and subs, without prices (0041; plan docs/plans/change-orders-field.md).
-- Cast on company P: owner o, admin ad, office f, field d (no money switch), field m (money switch on); portal guests:
-- sub A sa (Peak Plumbing), sub B sb (Volt Electric), client c; another company Q: owner z, its sub portal zs; signed out.
-- What must hold:
--   * field without the switch and subs never get an amount (or notes / markup) through ANY read path: the new lists,
--     hub_read, the live feed, the assistant's search / get / history, the portal reads (old Change Orders screen too);
--   * field (and all staff) see approved change orders only; a sub only those whose Affects lists its portal;
--     another sub, a client, another company and signed-out people get nothing;
--   * only owner / admin / office set Affects (not field with or without the money switch, not a sub), on every write
--     function; bad lists refused; a save that leaves Affects out keeps it.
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
-- no amount, cost, note or markup anywhere in a response (the seeded amounts are all distinctive numbers)
create function pg_temp.priceless(t text) returns boolean language sql immutable as $$
  select t is not null and t !~* '(amount|coamount|markup|notes|"budget|category|5000|7777|6400|8800|1234|SECRET)'
$$;
create function pg_temp.ids(j jsonb) returns text language sql immutable as $$
  select coalesce(string_agg(e->>'id', ',' order by e->>'id'), '') from jsonb_array_elements(coalesce(j, '[]'::jsonb)) e
$$;
create function pg_temp.co() returns uuid language sql immutable as $$ select 'c2000000-0000-0000-0000-000000000001'::uuid $$;
-- everything a person reads about project j1 through every staff read path, as one text
create function pg_temp.staff_reads() returns text language sql as $$
  select concat_ws(' | ',
    (select jsonb_agg(data)::text from public.hub_read(pg_temp.co(), 'projects/j1/changeOrders')),
    (select jsonb_agg(data)::text from public.hub_read(pg_temp.co(), 'projects/j1/documents')),
    (select jsonb_agg(jsonb_build_object('p', path, 'd', data))::text from public.hub_changes_since(pg_temp.co(), 0)),
    (select jsonb_agg(data)::text from public.assistant_search(pg_temp.co(), 'door', null, 50)),
    (select jsonb_agg(data)::text from public.assistant_search(pg_temp.co(), 'co', 'projects/j1/', 50)),
    (select jsonb_agg(data)::text from public.assistant_get(pg_temp.co(), array['projects/j1/changeOrders/co1', 'projects/j1/documents/doc1'])),
    (select jsonb_agg(jsonb_build_object('b', before, 'a', after))::text from public.assistant_history(pg_temp.co(), 'projects/j1/changeOrders/co1')),
    (select jsonb_agg(jsonb_build_object('b', before, 'a', after))::text from public.assistant_history(pg_temp.co(), 'projects/j1/documents/doc1')),
    public.co_field_list(pg_temp.co(), 'j1')::text)
$$;
-- everything a guest reads about project j1 (portal Hub reads of every collection + the new list)
create function pg_temp.guest_reads() returns text language sql as $$
  select concat_ws(' | ',
    (select jsonb_agg(data)::text from public.portal_hub_read(pg_temp.co(), 'projects/j1/changeOrders')),
    (select jsonb_agg(data)::text from public.portal_hub_read(pg_temp.co(), 'projects/j1/documents')),
    (select jsonb_agg(data)::text from public.portal_hub_read(pg_temp.co(), 'projects/j1/punch')),
    public.co_portal_list(pg_temp.co(), 'j1')::text)
$$;
grant execute on all functions in schema pg_temp to anon, authenticated, service_role;
create temp table ids (k text, id uuid); grant all on ids to anon, authenticated;
create temp table toks (k text, t text); grant all on toks to anon, authenticated;
create temp table seen (k text, v text); grant all on seen to anon, authenticated;
\o /dev/null

insert into auth.users (id, email) values
 ('c1000000-0000-0000-0000-0000000000a1','o@cf.test'), ('c1000000-0000-0000-0000-0000000000a2','f@cf.test'),
 ('c1000000-0000-0000-0000-0000000000a3','d@cf.test'), ('c1000000-0000-0000-0000-0000000000a4','m@cf.test'),
 ('c1000000-0000-0000-0000-0000000000a5','sa@cf.test'), ('c1000000-0000-0000-0000-0000000000a6','sb@cf.test'),
 ('c1000000-0000-0000-0000-0000000000a7','c@cf.test'), ('c1000000-0000-0000-0000-0000000000a8','z@cf.test'),
 ('c1000000-0000-0000-0000-0000000000a9','zs@cf.test'), ('c1000000-0000-0000-0000-0000000000b1','ad@cf.test');
insert into public.companies (id, name) values ('c2000000-0000-0000-0000-000000000001','CoField'), ('c2000000-0000-0000-0000-000000000002','OtherCo');
insert into private.hub_settings (company_id, mode) values ('c2000000-0000-0000-0000-000000000001','live'), ('c2000000-0000-0000-0000-000000000002','live');
insert into public.company_members (company_id, user_id, role, money) values
 ('c2000000-0000-0000-0000-000000000001','c1000000-0000-0000-0000-0000000000a1','owner', false),
 ('c2000000-0000-0000-0000-000000000001','c1000000-0000-0000-0000-0000000000b1','admin', false),
 ('c2000000-0000-0000-0000-000000000001','c1000000-0000-0000-0000-0000000000a2','office', false),
 ('c2000000-0000-0000-0000-000000000001','c1000000-0000-0000-0000-0000000000a3','field', false),
 ('c2000000-0000-0000-0000-000000000001','c1000000-0000-0000-0000-0000000000a4','field', true),
 ('c2000000-0000-0000-0000-000000000002','c1000000-0000-0000-0000-0000000000a8','owner', false);
insert into public.projects (id, company_id, name, hub_ref) values
 ('c3000000-0000-0000-0000-000000000001','c2000000-0000-0000-0000-000000000001','J','j1'),
 ('c3000000-0000-0000-0000-000000000002','c2000000-0000-0000-0000-000000000001','K','k1'),
 ('c3000000-0000-0000-0000-000000000003','c2000000-0000-0000-0000-000000000002','Z1','j1');
insert into public.hub_docs (company_id, path, parent, doc_id, data, money) values
 ('c2000000-0000-0000-0000-000000000001','projects/j1','projects','j1','{"name":"J","address":"1 Main St"}', false),
 ('c2000000-0000-0000-0000-000000000001','projects/k1','projects','k1','{"name":"K"}', false),
 ('c2000000-0000-0000-0000-000000000001','projects/j1/changeOrders/co1','projects/j1/changeOrders','co1','{"number":"1","status":"approved","description":"Move door","amount":5000,"notes":"SECRET markup 20%","markup":20,"signedOn":"2026-12-02","identified":"2026-11-20","category":"gc","attachments":[{"id":"ccff0000ccff0000ccff0000ccff0001","url":"/_blob/ccff0000ccff0000ccff0000ccff0001","name":"priced-co.pdf"}]}', true),
 ('c2000000-0000-0000-0000-000000000001','projects/j1/changeOrders/co2','projects/j1/changeOrders','co2','{"number":"2","status":"submitted","description":"Proposed beam","amount":7777}', true),
 ('c2000000-0000-0000-0000-000000000001','projects/j1/changeOrders/co3','projects/j1/changeOrders','co3','{"number":"3","status":"approved","description":"Extra valve","amount":"6400.00","workDone":true}', true),
 ('c2000000-0000-0000-0000-000000000001','projects/j1/changeOrders/co4','projects/j1/changeOrders','co4','{"number":"4","status":"approved","description":"Extra circuit","amount":8800}', true),
 ('c2000000-0000-0000-0000-000000000001','projects/j1/documents/doc1','projects/j1/documents','doc1','{"title":"CO 1 drawing","type":"co","coNumber":"CO-01","coAmount":1234,"rev":"B","date":"2026-12-01","attachments":[{"id":"ddff0000ddff0000ddff0000ddff0001","url":"/_blob/ddff0000ddff0000ddff0000ddff0001","name":"door.pdf","contentType":"application/pdf"}]}', false),
 ('c2000000-0000-0000-0000-000000000001','projects/j1/documents/doc2','projects/j1/documents','doc2','{"title":"Floor plan","type":"plans","coNumber":"1"}', false),
 ('c2000000-0000-0000-0000-000000000001','projects/k1/changeOrders/kc1','projects/k1/changeOrders','kc1','{"number":"1","status":"approved","description":"K change","amount":5000}', true),
 ('c2000000-0000-0000-0000-000000000002','projects/j1/changeOrders/co1','projects/j1/changeOrders','co1','{"number":"1","status":"approved","description":"Other company change","amount":5000}', true);
insert into public.hub_files (company_id, id, name, content_type, size_bytes, money, stored) values
 ('c2000000-0000-0000-0000-000000000001','ccff0000ccff0000ccff0000ccff0001','priced-co.pdf','application/pdf',10,true,true),
 ('c2000000-0000-0000-0000-000000000001','ddff0000ddff0000ddff0000ddff0001','door.pdf','application/pdf',10,false,true);

-- ---------- portals: two subs and a client on J; the other company's own sub ----------
set role authenticated; select pg_temp.login('c1000000-0000-0000-0000-0000000000a2');   -- office
insert into ids select 'sa', public.contact_save(pg_temp.co(),null,'Sam Peak','Peak Plumbing','sub','Plumbing','sa@cf.test',null);
insert into ids select 'sb', public.contact_save(pg_temp.co(),null,'Val Volt','Volt Electric','sub','Electrical','sb@cf.test',null);
insert into ids select 'c',  public.contact_save(pg_temp.co(),null,'Cora Client',null,'client',null,'c@cf.test',null);
insert into ids select 'psa', public.portal_create((select id from ids where k = 'sa'), '{c3000000-0000-0000-0000-000000000001}');
insert into ids select 'psb', public.portal_create((select id from ids where k = 'sb'), '{c3000000-0000-0000-0000-000000000001}');
insert into ids select 'pc',  public.portal_create((select id from ids where k = 'c'),  '{c3000000-0000-0000-0000-000000000001}');
-- Peak also gets the older "Change Orders" screen WITH the amount ticked, and Documents with files
select public.portal_save_screens((select id from ids where k = 'psa'), '[
  {"screen":"overview","fields":["address"]}, {"screen":"punch","fields":["status"]},
  {"screen":"changes","mode":"mine","fields":["description","amount","status"]},
  {"screen":"documents","fields":["files","date","rev"]}]');
select public.portal_save_screens((select id from ids where k = 'pc'), '[
  {"screen":"overview","fields":["address"]}, {"screen":"changes","fields":["description","amount","status"]}]');
select public.portal_tag_items((select id from ids where k = 'psa'), 'c3000000-0000-0000-0000-000000000001', 'changes', '{co3}', true);
select public.portal_tag_items((select id from ids where k = 'pc'), 'c3000000-0000-0000-0000-000000000001', 'changes', '{co1}', true);
insert into toks select 'sa', public.portal_invite((select id from ids where k = 'psa'));
insert into toks select 'sb', public.portal_invite((select id from ids where k = 'psb'));
insert into toks select 'c',  public.portal_invite((select id from ids where k = 'pc'));
reset role;
set role authenticated; select pg_temp.login('c1000000-0000-0000-0000-0000000000a8');   -- other company's owner
insert into ids select 'zsc', public.contact_save('c2000000-0000-0000-0000-000000000002',null,'Zed Sub','Zed Drywall','sub','Drywall','zs@cf.test',null);
insert into ids select 'pzs', public.portal_create((select id from ids where k = 'zsc'), '{c3000000-0000-0000-0000-000000000003}');
reset role;
set role authenticated; select pg_temp.login('c1000000-0000-0000-0000-0000000000a5'); select public.portal_accept((select t from toks where k = 'sa')); reset role;
set role authenticated; select pg_temp.login('c1000000-0000-0000-0000-0000000000a6'); select public.portal_accept((select t from toks where k = 'sb')); reset role;
set role authenticated; select pg_temp.login('c1000000-0000-0000-0000-0000000000a7'); select public.portal_accept((select t from toks where k = 'c')); reset role;

-- ---------- 1. who may set "Affects:" ----------
insert into seen select 'v-' || doc_id, version::text from public.hub_docs where company_id = pg_temp.co() and parent = 'projects/j1/changeOrders';
-- field without the money switch, field WITH it, a sub, another company, signed out: refused on every write function
set role authenticated; select pg_temp.login('c1000000-0000-0000-0000-0000000000a3');   -- field, no money
select pg_temp.blocked(format($q$select public.hub_write(pg_temp.co(), 'projects/j1/changeOrders/co1', 'merge', jsonb_build_object('affects', jsonb_build_array(%L)))$q$, (select id from ids where k = 'psa')), '1 field (no money) sets Affects');
reset role;
set role authenticated; select pg_temp.login('c1000000-0000-0000-0000-0000000000a4');   -- field WITH money
select pg_temp.blocked(format($q$select public.hub_write(pg_temp.co(), 'projects/j1/changeOrders/co1', 'merge', jsonb_build_object('affects', jsonb_build_array(%L)))$q$, (select id from ids where k = 'psa')), '1 field (money switch) sets Affects with hub_write');
select pg_temp.blocked(format($q$select public.hub_write_checked(pg_temp.co(), 'projects/j1/changeOrders/co1', 'merge', jsonb_build_object('affects', jsonb_build_array(%L)), (select v::bigint from seen where k = 'v-co1'))$q$, (select id from ids where k = 'psa')), '1 field (money switch) sets Affects with hub_write_checked');
select pg_temp.blocked(format($q$select public.hub_write(pg_temp.co(), 'projects/j1/changeOrders/co9', 'set', jsonb_build_object('number','9','status','approved','description','new','affects', jsonb_build_array(%L)))$q$, (select id from ids where k = 'psa')), '1 field (money switch) creates a change order with Affects');
reset role;
set role authenticated; select pg_temp.login('c1000000-0000-0000-0000-0000000000a5');   -- sub Peak
select pg_temp.blocked(format($q$select public.hub_write(pg_temp.co(), 'projects/j1/changeOrders/co4', 'merge', jsonb_build_object('affects', jsonb_build_array(%L)))$q$, (select id from ids where k = 'psa')), '1 sub sets Affects');
select pg_temp.blocked($q$select public.co_affects_options(pg_temp.co(), 'j1')$q$, '1 sub lists the Affects choices');
reset role;
set role authenticated; select pg_temp.login('c1000000-0000-0000-0000-0000000000a8');   -- other company
select pg_temp.blocked(format($q$select public.hub_write(pg_temp.co(), 'projects/j1/changeOrders/co1', 'merge', jsonb_build_object('affects', jsonb_build_array(%L)))$q$, (select id from ids where k = 'psa')), '1 other company sets Affects');
select pg_temp.blocked($q$select public.co_affects_options(pg_temp.co(), 'j1')$q$, '1 other company lists the Affects choices');
reset role;
set role anon; select set_config('request.jwt.claims', '', false);
select pg_temp.blocked($q$select public.co_affects_options(pg_temp.co(), 'j1')$q$, '1 signed out lists the Affects choices');
select pg_temp.blocked($q$select public.co_field_list(pg_temp.co(), 'j1')$q$, '1 signed out reads the field list');
select pg_temp.blocked($q$select public.co_portal_list(pg_temp.co(), 'j1')$q$, '1 signed out reads the sub list');
reset role;
select pg_temp.check(not exists (select 1 from public.hub_docs where company_id = pg_temp.co() and data ? 'affects'), '1 a refused Affects write was stored');
set role authenticated; select pg_temp.login('c1000000-0000-0000-0000-0000000000a3');
select pg_temp.blocked($q$select public.co_affects_options(pg_temp.co(), 'j1')$q$, '1 field lists the Affects choices');
reset role;

-- office: the picker lists the project's subs only; bad lists refused; good ones saved
set role authenticated; select pg_temp.login('c1000000-0000-0000-0000-0000000000a2');
select pg_temp.check(pg_temp.ids(public.co_affects_options(pg_temp.co(), 'j1')) = (select string_agg(id::text, ',' order by id::text) from ids where k in ('psa','psb')), '1 picker does not list exactly the subs on J');
select pg_temp.check(public.co_affects_options(pg_temp.co(), 'k1') = '[]'::jsonb, '1 picker lists subs of another project');
select pg_temp.blocked(format($q$select public.hub_write(pg_temp.co(), 'projects/j1/changeOrders/co1', 'merge', jsonb_build_object('affects', jsonb_build_array(%L)))$q$, (select id from ids where k = 'pc')), '1 a client portal as Affects');
select pg_temp.blocked(format($q$select public.hub_write(pg_temp.co(), 'projects/j1/changeOrders/co1', 'merge', jsonb_build_object('affects', jsonb_build_array(%L)))$q$, (select id from ids where k = 'pzs')), '1 another company''s sub as Affects');
select pg_temp.blocked($q$select public.hub_write(pg_temp.co(), 'projects/j1/changeOrders/co1', 'merge', '{"affects":["c9999999-0000-0000-0000-000000000000"]}')$q$, '1 a made-up portal id as Affects');
select pg_temp.blocked($q$select public.hub_write(pg_temp.co(), 'projects/j1/changeOrders/co1', 'merge', '{"affects":"everyone"}')$q$, '1 Affects that is not a list');
select pg_temp.blocked($q$select public.hub_write(pg_temp.co(), 'projects/j1/changeOrders/co1', 'merge', '{"affects":[{"id":1}]}')$q$, '1 Affects with an object in it');
select pg_temp.blocked(format($q$select public.hub_write(pg_temp.co(), 'projects/j1/changeOrders/co1', 'merge', jsonb_build_object('affects', jsonb_build_array(%L, %L)))$q$, (select id from ids where k = 'psa'), (select id from ids where k = 'psa')), '1 the same sub twice');
-- co1 and co3 affect Peak, co4 Volt, co2 (only proposed) both
select pg_temp.allowed(format($q$select public.hub_write(pg_temp.co(), 'projects/j1/changeOrders/co1', 'merge', jsonb_build_object('affects', jsonb_build_array(%L)))$q$, (select id from ids where k = 'psa')), '1 office sets Affects');
select pg_temp.allowed(format($q$select public.hub_write_checked(pg_temp.co(), 'projects/j1/changeOrders/co3', 'merge', jsonb_build_object('affects', jsonb_build_array(%L)), (select v::bigint from seen where k = 'v-co3'))$q$, (select id from ids where k = 'psa')), '1 office sets Affects with a versioned save');
select pg_temp.allowed(format($q$select public.hub_write(pg_temp.co(), 'projects/j1/changeOrders/co2', 'merge', jsonb_build_object('affects', jsonb_build_array(%L, %L)))$q$, (select id from ids where k = 'psa'), (select id from ids where k = 'psb')), '1 office sets two subs');
reset role;
set role authenticated; select pg_temp.login('c1000000-0000-0000-0000-0000000000b1');   -- admin
select pg_temp.allowed(format($q$select public.hub_write(pg_temp.co(), 'projects/j1/changeOrders/co4', 'merge', jsonb_build_object('affects', jsonb_build_array(%L)))$q$, (select id from ids where k = 'psb')), '1 admin sets Affects');
reset role;
set role authenticated; select pg_temp.login('c1000000-0000-0000-0000-0000000000a1');   -- owner
select pg_temp.allowed($q$select public.hub_write(pg_temp.co(), 'projects/j1/changeOrders/co5', 'set', '{"number":"5","status":"approved","description":"Owner clears","affects":[]}')$q$, '1 owner saves an empty Affects');
select pg_temp.allowed($q$select public.hub_write(pg_temp.co(), 'projects/j1/changeOrders/co5', 'delete', null)$q$, '1 owner deletes');
reset role;

-- a full save that leaves Affects out keeps it (the Hub's own form); field with money may save the rest
set role authenticated; select pg_temp.login('c1000000-0000-0000-0000-0000000000a4');
select pg_temp.allowed($q$select public.hub_write(pg_temp.co(), 'projects/j1/changeOrders/co1', 'set', '{"number":"1","status":"approved","description":"Move door","amount":5000,"notes":"SECRET markup 20%","markup":20,"signedOn":"2026-12-02","identified":"2026-11-20","category":"gc"}')$q$, '1 field (money) full save without Affects');
select pg_temp.allowed(format($q$select public.hub_write(pg_temp.co(), 'projects/j1/changeOrders/co3', 'merge', jsonb_build_object('workDone', true, 'affects', jsonb_build_array(%L)))$q$, (select id from ids where k = 'psa')), '1 field (money) saves the same Affects back');
reset role;
select pg_temp.check((select data->'affects' from public.hub_docs where company_id = pg_temp.co() and path = 'projects/j1/changeOrders/co1') = jsonb_build_array((select id from ids where k = 'psa')), '1 a save without Affects dropped it');
select pg_temp.check((select data->>'description' from public.hub_docs where company_id = pg_temp.co() and path = 'projects/j1/changeOrders/co1') = 'Move door', '1 field (money) save lost');
select pg_temp.check(not exists (select 1 from public.hub_docs where path = 'projects/j1/changeOrders/co9'), '1 refused new change order stored');

-- ---------- 2. field crew without the money switch: approved only, no price on any read path ----------
set role authenticated; select pg_temp.login('c1000000-0000-0000-0000-0000000000a3');
insert into seen select 'field', public.co_field_list(pg_temp.co(), 'j1')::text;
select pg_temp.check(pg_temp.ids((select v::jsonb from seen where k = 'field')) = 'co1,co3,co4', '2 field list is not exactly the approved change orders');
select pg_temp.check(pg_temp.priceless((select v from seen where k = 'field')), '2 field list carries an amount / notes / markup: ' || (select v from seen where k = 'field'));
select pg_temp.check((select v from seen where k = 'field') not like '%affects%' and (select v from seen where k = 'field') not like '%priced-co%'
                     and (select v from seen where k = 'field') not like '%ccff0000%', '2 field list carries Affects or the change order''s own (priced) file');
select pg_temp.check((select v::jsonb from seen where k = 'field') @> '[{"id":"co1","number":"1","description":"Move door","status":"approved","approvedOn":"2026-12-02","identified":"2026-11-20"}]', '2 field list misses number / what changed / dates');
select pg_temp.check((select v::jsonb from seen where k = 'field') @> '[{"id":"co1","docs":[{"id":"doc1","title":"CO 1 drawing","rev":"B","files":[{"id":"ddff0000ddff0000ddff0000ddff0001"}]}]}]', '2 field list misses the linked change-order drawing');
select pg_temp.check((select v from seen where k = 'field') not like '%doc2%', '2 a plan that is not a change-order document is linked');
select pg_temp.check((select v::jsonb from seen where k = 'field') @> '[{"id":"co3","workDone":true}]', '2 work started missing');
select pg_temp.check(pg_temp.priceless(pg_temp.staff_reads()), '2 field without money gets an amount through hub_read / live feed / assistant: ' || left(pg_temp.staff_reads(), 400));
select pg_temp.check(not exists (select 1 from public.hub_read(pg_temp.co(), 'projects/j1/changeOrders')), '2 field reads the change order records themselves');
select pg_temp.check(public.co_field_list(pg_temp.co(), 'k1') @> '[{"id":"kc1"}]' and public.co_field_list(pg_temp.co(), 'k1')::text not like '%5000%', '2 field list for another project');
select pg_temp.check(public.co_field_list(pg_temp.co(), 'nope') = '[]'::jsonb, '2 unknown project not empty');
select pg_temp.blocked($q$select public.co_field_list(pg_temp.co(), '../x')$q$, '2 bad project ref accepted');
select pg_temp.blocked($q$select public.co_portal_list_as((select id from ids where k = 'psa'), 'j1')$q$, '2 field opens a sub''s Changes as them');
reset role;
-- field WITH the switch sees money in the Hub as before, but the Changes list stays priceless too
set role authenticated; select pg_temp.login('c1000000-0000-0000-0000-0000000000a4');
select pg_temp.check(pg_temp.priceless(public.co_field_list(pg_temp.co(), 'j1')::text), '2 field (money) Changes list carries an amount');
select pg_temp.check((select count(*) from public.hub_read(pg_temp.co(), 'projects/j1/changeOrders')) = 4, '2 field (money) lost the Hub change orders');
reset role;
-- owner: the same priceless list
set role authenticated; select pg_temp.login('c1000000-0000-0000-0000-0000000000a1');
select pg_temp.check(pg_temp.ids(public.co_field_list(pg_temp.co(), 'j1')) = 'co1,co3,co4' and pg_temp.priceless(public.co_field_list(pg_temp.co(), 'j1')::text), '2 owner list wrong or priced');
reset role;
-- another company: nothing (refused), and its own list never shows ours
set role authenticated; select pg_temp.login('c1000000-0000-0000-0000-0000000000a8');
select pg_temp.blocked($q$select public.co_field_list(pg_temp.co(), 'j1')$q$, '2 other company reads our list');
select pg_temp.check(public.co_field_list('c2000000-0000-0000-0000-000000000002', 'j1')::text not like '%Move door%', '2 other company''s list shows ours');
select pg_temp.check(public.co_portal_list(pg_temp.co(), 'j1') = '[]'::jsonb, '2 other company reads a sub list');
reset role;

-- ---------- 3. subs: only change orders listing their portal; no price; another sub, client: nothing ----------
set role authenticated; select pg_temp.login('c1000000-0000-0000-0000-0000000000a5');   -- Peak
insert into seen select 'peak', public.co_portal_list(pg_temp.co(), 'j1')::text;
select pg_temp.check(pg_temp.ids((select v::jsonb from seen where k = 'peak')) = 'co1,co3', '3 Peak list is not exactly its approved change orders: ' || pg_temp.ids((select v::jsonb from seen where k = 'peak')));
select pg_temp.check(pg_temp.priceless(pg_temp.guest_reads()), '3 Peak gets an amount somewhere: ' || left(pg_temp.guest_reads(), 500));
select pg_temp.check((select v from seen where k = 'peak') not like '%affects%' and (select v from seen where k = 'peak') not like '%Volt%', '3 Peak sees Affects or the other sub');
-- change-order documents never go out to guests (0019/0022/0023), so a sub's list links no drawing even with Documents on
select pg_temp.check((select v from seen where k = 'peak') not like '%ddff0000%' and (select v from seen where k = 'peak') not like '%doc1%', '3 Peak gets the change-order drawing (never shared with guests)');
select pg_temp.check(public.co_portal_list(pg_temp.co(), 'k1') = '[]'::jsonb, '3 Peak reads a project not on its portal');
select pg_temp.check(public.co_portal_list('c2000000-0000-0000-0000-000000000002', 'j1') = '[]'::jsonb, '3 Peak reads another company');
select pg_temp.check(pg_temp.ids((select jsonb_agg(jsonb_build_object('id', doc_id)) from public.portal_hub_read(pg_temp.co(), 'projects/j1/changeOrders'))) = 'co3', '3 old Change Orders screen lost the tagged item');
select pg_temp.check((select bool_and(not (data ? 'amount')) from public.portal_hub_read(pg_temp.co(), 'projects/j1/changeOrders')), '3 old Change Orders screen still gives a sub the amount');
select pg_temp.check(public.portal_context(pg_temp.co())::text like '%"cofield"%', '3 Peak''s menu has no Changes screen');
select pg_temp.blocked(format($q$select public.co_portal_list_as(%L, 'j1')$q$, (select id from ids where k = 'psb')), '3 a sub opens another sub''s list as them');
select pg_temp.blocked($q$select public.co_field_list(pg_temp.co(), 'j1')$q$, '3 a sub reads the staff list');
select pg_temp.check(not exists (select 1 from public.hub_changes_since(pg_temp.co(), 0)), '3 a sub reads the live feed');
select pg_temp.blocked($q$select * from public.assistant_search(pg_temp.co(), 'door', null, 50)$q$, '3 a sub searches with the assistant');
reset role;
-- documents screen off: the drawing is no longer linked for the sub (only what the portal shares)
set role authenticated; select pg_temp.login('c1000000-0000-0000-0000-0000000000a2');
select public.portal_save_screens((select id from ids where k = 'psa'), '[{"screen":"overview","fields":["address"]},{"screen":"punch","fields":["status"]}]');
reset role;
set role authenticated; select pg_temp.login('c1000000-0000-0000-0000-0000000000a5');
select pg_temp.check(pg_temp.ids(public.co_portal_list(pg_temp.co(), 'j1')) = 'co1,co3' and public.co_portal_list(pg_temp.co(), 'j1')::text not like '%ddff0000%', '3 Peak gets a drawing its portal does not share');
reset role;
set role authenticated; select pg_temp.login('c1000000-0000-0000-0000-0000000000a6');   -- Volt
select pg_temp.check(pg_temp.ids(public.co_portal_list(pg_temp.co(), 'j1')) = 'co4', '3 Volt list wrong (another sub''s, or a proposed one)');
select pg_temp.check(pg_temp.priceless(pg_temp.guest_reads()) and pg_temp.guest_reads() not like '%Move door%' and pg_temp.guest_reads() not like '%Extra valve%', '3 Volt sees Peak''s change orders or an amount');
reset role;
set role authenticated; select pg_temp.login('c1000000-0000-0000-0000-0000000000a7');   -- client
select pg_temp.check(public.co_portal_list(pg_temp.co(), 'j1') = '[]'::jsonb, '3 a client gets the sub list');
select pg_temp.check(public.portal_context(pg_temp.co())::text not like '%cofield%', '3 a client''s menu got Changes');
-- clients: no change (the money screen they were given keeps its amount)
select pg_temp.check((select (data->>'amount')::numeric from public.portal_hub_read(pg_temp.co(), 'projects/j1/changeOrders') where doc_id = 'co1') = 5000, '3 client''s Change Orders screen changed');
select pg_temp.check((select bool_and(not (data ? 'affects')) from public.portal_hub_read(pg_temp.co(), 'projects/j1/changeOrders')), '3 Affects reaches a client');
reset role;
set role authenticated; select pg_temp.login('c1000000-0000-0000-0000-0000000000a9');   -- the other company's sub (no account on its portal yet)
select pg_temp.check(public.co_portal_list(pg_temp.co(), 'j1') = '[]'::jsonb and public.co_portal_list('c2000000-0000-0000-0000-000000000002', 'j1') = '[]'::jsonb, '3 an outsider gets a sub list');
reset role;
-- "Open as them": office yes (same rows), field no (above), other company no
set role authenticated; select pg_temp.login('c1000000-0000-0000-0000-0000000000a2');
select pg_temp.check(pg_temp.ids(public.co_portal_list_as((select id from ids where k = 'psb'), 'j1')) = 'co4' and pg_temp.priceless(public.co_portal_list_as((select id from ids where k = 'psb'), 'j1')::text), '3 Open as them differs from the sub''s own list');
reset role;
set role authenticated; select pg_temp.login('c1000000-0000-0000-0000-0000000000a8');
select pg_temp.blocked(format($q$select public.co_portal_list_as(%L, 'j1')$q$, (select id from ids where k = 'psa')), '3 other company opens our sub as them');
reset role;
-- a removed sub loses its list at once
set role authenticated; select pg_temp.login('c1000000-0000-0000-0000-0000000000a2');
select public.portal_delete((select id from ids where k = 'psb'));
reset role;
set role authenticated; select pg_temp.login('c1000000-0000-0000-0000-0000000000a6');
select pg_temp.check(public.co_portal_list(pg_temp.co(), 'j1') = '[]'::jsonb, '3 deleted portal still reads its changes');
reset role;
\o

select case when count(*) = 0 then 'ALL CHANGE-ORDERS-FIELD TESTS PASSED' else 'FAILED: ' || string_agg(why, '; ') end from pg_temp.failures;
do $$ begin if exists (select 1 from pg_temp.failures) then raise exception 'change-orders-field tests failed'; end if; end $$;
