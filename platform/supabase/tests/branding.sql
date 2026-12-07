-- Company logo and background (0015). Attack cases first: only owners/admins change branding, only to files in
-- their own folder; staff and the company's guests can read its files, no one else can.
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


-- company C: owner (e1), admin (e2), office (e3), field (e4); client on C's project (e5); company Y owner (e6); stranger (e7)
insert into auth.users (id, email) values
 ('b6000000-0000-0000-0000-0000000000e1','o@br.test'), ('b6000000-0000-0000-0000-0000000000e2','a@br.test'),
 ('b6000000-0000-0000-0000-0000000000e3','f@br.test'), ('b6000000-0000-0000-0000-0000000000e4','d@br.test'),
 ('b6000000-0000-0000-0000-0000000000e5','c@br.test'), ('b6000000-0000-0000-0000-0000000000e6','y@br.test'),
 ('b6000000-0000-0000-0000-0000000000e7','s@br.test');
insert into public.companies (id, name) values ('b7000000-0000-0000-0000-000000000001','BC'), ('b7000000-0000-0000-0000-000000000002','BY');
insert into public.company_members (company_id, user_id, role) values
 ('b7000000-0000-0000-0000-000000000001','b6000000-0000-0000-0000-0000000000e1','owner'),
 ('b7000000-0000-0000-0000-000000000001','b6000000-0000-0000-0000-0000000000e2','admin'),
 ('b7000000-0000-0000-0000-000000000001','b6000000-0000-0000-0000-0000000000e3','office'),
 ('b7000000-0000-0000-0000-000000000001','b6000000-0000-0000-0000-0000000000e4','field'),
 ('b7000000-0000-0000-0000-000000000002','b6000000-0000-0000-0000-0000000000e6','owner');
insert into public.projects (id, company_id, name) values ('b8000000-0000-0000-0000-000000000001','b7000000-0000-0000-0000-000000000001','BR job');
insert into public.project_guests (project_id, user_id, company_id, role, org_name) values
 ('b8000000-0000-0000-0000-000000000001','b6000000-0000-0000-0000-0000000000e5','b7000000-0000-0000-0000-000000000001','client', null);

-- new companies start with no background chosen (plain + "Choose your background")
select pg_temp.check((select branding from public.companies where id = 'b7000000-0000-0000-0000-000000000001') = '{}'::jsonb, 'new company should start with empty branding');

-- ---------- attacks ----------
set role authenticated; select pg_temp.login('b6000000-0000-0000-0000-0000000000e3');   -- office
select pg_temp.blocked($q$do $d$ begin update public.companies set branding = '{"bg":"plain"}' where id = 'b7000000-0000-0000-0000-000000000001'; if not found then raise exception 'no row'; end if; end $d$$q$, 'office changed company background');
reset role;
set role authenticated; select pg_temp.login('b6000000-0000-0000-0000-0000000000e4');   -- field
select pg_temp.blocked($q$do $d$ begin update public.companies set branding = '{"bg":"plain"}' where id = 'b7000000-0000-0000-0000-000000000001'; if not found then raise exception 'no row'; end if; end $d$$q$, 'field changed company background');
select pg_temp.check(not private.can_write_branding('b7000000-0000-0000-0000-000000000001/logo-abcdefgh12.png'), 'field could upload a logo');
reset role;
set role authenticated; select pg_temp.login('b6000000-0000-0000-0000-0000000000e6');   -- other company's owner
select pg_temp.blocked($q$do $d$ begin update public.companies set branding = '{"bg":"plain"}' where id = 'b7000000-0000-0000-0000-000000000001'; if not found then raise exception 'no row'; end if; end $d$$q$, 'other company changed our background');
select pg_temp.check(not private.can_write_branding('b7000000-0000-0000-0000-000000000001/logo-abcdefgh12.png'), 'other company could upload into our folder');
select pg_temp.check(not private.can_read_branding('b7000000-0000-0000-0000-000000000001/logo-abcdefgh12.png'), 'other company could read our logo');
reset role;
set role authenticated; select pg_temp.login('b6000000-0000-0000-0000-0000000000e7');   -- stranger
select pg_temp.check(not private.can_read_branding('b7000000-0000-0000-0000-000000000001/logo-abcdefgh12.png'), 'stranger could read our logo');
reset role;
set role authenticated; select pg_temp.login('b6000000-0000-0000-0000-0000000000e5');   -- client
select pg_temp.check(not private.can_write_branding('b7000000-0000-0000-0000-000000000001/logo-abcdefgh12.png'), 'client could upload a logo');
select pg_temp.blocked($q$do $d$ begin update public.companies set branding = '{"bg":"plain"}' where id = 'b7000000-0000-0000-0000-000000000001'; if not found then raise exception 'no row'; end if; end $d$$q$, 'client changed company background');
reset role;

set role authenticated; select pg_temp.login('b6000000-0000-0000-0000-0000000000e1');   -- owner: bad values are refused
select pg_temp.blocked($q$update public.companies set branding = '{"logo":"b7000000-0000-0000-0000-000000000002/logo-abcdefgh12.png"}' where id = 'b7000000-0000-0000-0000-000000000001'$q$, 'logo pointing at another company''s folder');
select pg_temp.blocked($q$update public.companies set branding = '{"logo":"b7000000-0000-0000-0000-000000000001/logo-abcdefgh12.svg"}' where id = 'b7000000-0000-0000-0000-000000000001'$q$, 'SVG logo');
select pg_temp.blocked($q$update public.companies set branding = '{"logo":"https://evil.test/x.png"}' where id = 'b7000000-0000-0000-0000-000000000001'$q$, 'outside URL as logo');
select pg_temp.blocked($q$update public.companies set branding = '{"bg":"url(javascript:alert(1))"}' where id = 'b7000000-0000-0000-0000-000000000001'$q$, 'script in background');
select pg_temp.blocked($q$update public.companies set branding = '{"bg":"upload"}' where id = 'b7000000-0000-0000-0000-000000000001'$q$, 'upload background without a file');
select pg_temp.blocked($q$update public.companies set branding = '{"bg":"plain","css":"x"}' where id = 'b7000000-0000-0000-0000-000000000001'$q$, 'unknown branding key');
select pg_temp.blocked($q$update public.companies set branding = '"plain"' where id = 'b7000000-0000-0000-0000-000000000001'$q$, 'branding not an object');
select pg_temp.check(not private.can_write_branding('b7000000-0000-0000-0000-000000000001/../b7000000-0000-0000-0000-000000000002/logo-abcdefgh12.png'), 'path escape allowed');
select pg_temp.check(not private.can_write_branding('b7000000-0000-0000-0000-000000000001/logo-abcdefgh12.html'), 'HTML file name allowed');
select pg_temp.check(not private.can_write_branding('b7000000-0000-0000-0000-000000000001/other/logo-abcdefgh12.png'), 'sub-folder allowed');
select pg_temp.blocked($q$do $d$ begin update public.companies set branding = '{}' where id = 'b7000000-0000-0000-0000-000000000002'; if not found then raise exception 'no row'; end if; end $d$$q$, 'owner reached another company');
reset role;

-- ---------- allowed ----------
set role authenticated; select pg_temp.login('b6000000-0000-0000-0000-0000000000e1');   -- owner
select pg_temp.allowed($q$update public.companies set branding = '{"logo":"b7000000-0000-0000-0000-000000000001/logo-abcdefgh12.webp","bg":"grad-dusk","chosen":true}' where id = 'b7000000-0000-0000-0000-000000000001'$q$, 'owner sets logo and background');
select pg_temp.check(private.can_write_branding('b7000000-0000-0000-0000-000000000001/bg-abcdefgh12.jpg'), 'owner can upload a background');
select pg_temp.check(private.can_read_branding('b7000000-0000-0000-0000-000000000001/logo-abcdefgh12.webp'), 'owner can read the logo');
reset role;
set role authenticated; select pg_temp.login('b6000000-0000-0000-0000-0000000000e2');   -- admin
select pg_temp.allowed($q$update public.companies set branding = branding || '{"bgFile":"b7000000-0000-0000-0000-000000000001/bg-abcdefgh12.jpg","bg":"upload"}' where id = 'b7000000-0000-0000-0000-000000000001'$q$, 'admin sets an uploaded background');
reset role;
set role authenticated; select pg_temp.login('b6000000-0000-0000-0000-0000000000e4');   -- field reads
select pg_temp.check(private.can_read_branding('b7000000-0000-0000-0000-000000000001/logo-abcdefgh12.webp'), 'field can''t see the logo');
select pg_temp.check((select branding->>'bg' from public.companies where id = 'b7000000-0000-0000-0000-000000000001') = 'upload', 'field can''t read branding');
reset role;
set role authenticated; select pg_temp.login('b6000000-0000-0000-0000-0000000000e5');   -- client reads
select pg_temp.check(private.can_read_branding('b7000000-0000-0000-0000-000000000001/logo-abcdefgh12.webp'), 'client can''t see the company logo');
reset role;

\o
select case when count(*) = 0 then 'ALL BRANDING TESTS PASSED' else 'FAILED: ' || string_agg(why, '; ') end from pg_temp.failures;
do $$ begin if exists (select 1 from pg_temp.failures) then raise exception 'branding tests failed'; end if; end $$;
