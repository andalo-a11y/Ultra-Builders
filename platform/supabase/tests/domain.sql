-- Automatic access by Google Workspace domain (0005): who gets in, who doesn't.
\set ON_ERROR_STOP 1
set client_min_messages = warning;
create temp table failures (why text);
grant insert on failures to anon, authenticated;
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
grant execute on all functions in schema pg_temp to anon, authenticated;
create temp table r (k text primary key, v text);
grant select, insert, update on r to authenticated;
\o /dev/null

-- people: D owner (Google Workspace ub.test), E employee (Google ub.test), P same address by password,
-- G personal Google (no hd), Q owner of company Q (Google on q.test), R removed later
insert into auth.users (id, email) values
 ('dd000000-0000-0000-0000-00000000000d','owner@ub.test'), ('ee000000-0000-0000-0000-00000000000e','emp@ub.test'),
 ('ff000000-0000-0000-0000-00000000000f','fake@ub.test'), ('a0000000-0000-0000-0000-0000000000a6','gmail@ub.test'),
 ('b0000000-0000-0000-0000-0000000000b9','qowner@q.test'), ('c0000000-0000-0000-0000-0000000000cc','rem@ub.test'),
 ('c0000000-0000-0000-0000-0000000000cd','unverified@ub.test');
insert into auth.identities (user_id, provider, identity_data) values
 ('dd000000-0000-0000-0000-00000000000d','google','{"email":"owner@ub.test","email_verified":true,"custom_claims":{"hd":"ub.test"}}'),
 ('ee000000-0000-0000-0000-00000000000e','google','{"email":"emp@ub.test","email_verified":true,"custom_claims":{"hd":"ub.test"}}'),
 ('ff000000-0000-0000-0000-00000000000f','email','{"email":"fake@ub.test","email_verified":true}'),
 ('a0000000-0000-0000-0000-0000000000a6','google','{"email":"gmail@ub.test","email_verified":true}'),
 ('b0000000-0000-0000-0000-0000000000b9','google','{"email":"qowner@q.test","email_verified":true,"hd":"q.test"}'),
 ('c0000000-0000-0000-0000-0000000000cc','google','{"email":"rem@ub.test","email_verified":true,"custom_claims":{"hd":"ub.test"}}'),
 ('c0000000-0000-0000-0000-0000000000cd','google','{"email":"unverified@ub.test","email_verified":false,"custom_claims":{"hd":"ub.test"}}');
insert into public.companies (id, name) values ('dd100000-0000-0000-0000-0000000000d1','UB'), ('bb100000-0000-0000-0000-0000000000b1','Q Co');
insert into public.company_members (company_id, user_id, role) values
 ('dd100000-0000-0000-0000-0000000000d1','dd000000-0000-0000-0000-00000000000d','owner'),
 ('bb100000-0000-0000-0000-0000000000b1','b0000000-0000-0000-0000-0000000000b9','owner');

-- before it's turned on: nobody joins
set role authenticated; select pg_temp.login('ee000000-0000-0000-0000-00000000000e');
select pg_temp.check(public.join_company_by_domain() is null, 'joined before automatic access was on');
-- another company's owner can't claim our domain
select pg_temp.login('b0000000-0000-0000-0000-0000000000b9');
select pg_temp.blocked($q$select public.set_company_domain('bb100000-0000-0000-0000-0000000000b1','ub.test','field')$q$, 'other company claimed our domain');
-- our owner can't hand out admin/owner as the starting role
select pg_temp.login('dd000000-0000-0000-0000-00000000000d');
select pg_temp.blocked($q$select public.set_company_domain('dd100000-0000-0000-0000-0000000000d1','ub.test','admin')$q$, 'starting role admin allowed');
select pg_temp.blocked($q$select public.set_company_domain('dd100000-0000-0000-0000-0000000000d1','q.test','field')$q$, 'owner claimed a domain they did not sign in with');
select pg_temp.allowed($q$select public.set_company_domain('dd100000-0000-0000-0000-0000000000d1','UB.test','field')$q$, 'owner turns on automatic access');
reset role;
-- an employee (field) can't change it
insert into public.company_members (company_id, user_id, role) values ('dd100000-0000-0000-0000-0000000000d1','c0000000-0000-0000-0000-0000000000cc','field');
set role authenticated; select pg_temp.login('c0000000-0000-0000-0000-0000000000cc');
select pg_temp.blocked($q$select public.set_company_domain('dd100000-0000-0000-0000-0000000000d1',null)$q$, 'field turned off automatic access');
select pg_temp.check(not exists (select 1 from public.get_company_domain('dd100000-0000-0000-0000-0000000000d1')), 'field can read the setting');
select pg_temp.blocked($q$select * from private.company_domains$q$, 'direct read of domains table');
-- the Google Workspace employee joins as field
select pg_temp.login('ee000000-0000-0000-0000-00000000000e');
select pg_temp.check(public.join_company_by_domain() = 'dd100000-0000-0000-0000-0000000000d1', 'workspace employee did not join');
select pg_temp.check(public.join_company_by_domain() = 'dd100000-0000-0000-0000-0000000000d1', 'second call not idempotent');
reset role;
select pg_temp.check((select role from public.company_members where user_id = 'ee000000-0000-0000-0000-00000000000e') = 'field', 'joined with wrong role');
set role authenticated;
-- these must NOT get in
select pg_temp.login('ff000000-0000-0000-0000-00000000000f');
select pg_temp.check(public.join_company_by_domain() is null, 'email+password account with our domain got in');
select pg_temp.login('a0000000-0000-0000-0000-0000000000a6');
select pg_temp.check(public.join_company_by_domain() is null, 'Google account without Workspace (no hd) got in');
select pg_temp.login('c0000000-0000-0000-0000-0000000000cd');
select pg_temp.check(public.join_company_by_domain() is null, 'unverified Google email got in');
select pg_temp.login('b0000000-0000-0000-0000-0000000000b9');
select pg_temp.check(public.join_company_by_domain() is null, 'other-domain owner joined us');
reset role; set role anon;
select pg_temp.blocked($q$select public.join_company_by_domain()$q$, 'anon can call join');
reset role;
-- removed people stay out; re-adding lets them back
set role authenticated; select pg_temp.login('dd000000-0000-0000-0000-00000000000d');
select pg_temp.allowed($q$delete from public.company_members where company_id = 'dd100000-0000-0000-0000-0000000000d1' and user_id = 'c0000000-0000-0000-0000-0000000000cc'$q$, 'owner removes R');
select pg_temp.login('c0000000-0000-0000-0000-0000000000cc');
select pg_temp.check(public.join_company_by_domain() is null, 'removed person rejoined automatically');
reset role;
insert into public.company_members (company_id, user_id, role) values ('dd100000-0000-0000-0000-0000000000d1','c0000000-0000-0000-0000-0000000000cc','field');
delete from public.company_members where company_id = 'dd100000-0000-0000-0000-0000000000d1' and user_id = 'c0000000-0000-0000-0000-0000000000cc';
delete from private.company_domain_blocks where user_id = 'c0000000-0000-0000-0000-0000000000cc';  -- as if re-invited and accepted
set role authenticated; select pg_temp.login('c0000000-0000-0000-0000-0000000000cc');
select pg_temp.check(public.join_company_by_domain() is not null, 'unblocked person could not rejoin');
-- turning it off stops new joins
select pg_temp.login('dd000000-0000-0000-0000-00000000000d');
select pg_temp.allowed($q$select public.set_company_domain('dd100000-0000-0000-0000-0000000000d1',null)$q$, 'owner turns it off');
reset role;
insert into auth.users (id, email) values ('e1000000-0000-0000-0000-00000000000e','new@ub.test');
insert into auth.identities (user_id, provider, identity_data) values ('e1000000-0000-0000-0000-00000000000e','google','{"email":"new@ub.test","email_verified":true,"custom_claims":{"hd":"ub.test"}}');
set role authenticated; select pg_temp.login('e1000000-0000-0000-0000-00000000000e');
select pg_temp.check(public.join_company_by_domain() is null, 'joined after it was turned off');
reset role;

\o
select case when count(*) = 0 then 'ALL DOMAIN TESTS PASSED' else 'FAILED: ' || string_agg(why, '; ') end from pg_temp.failures;
do $$ begin if exists (select 1 from pg_temp.failures) then raise exception 'domain tests failed'; end if; end $$;
