-- Standing checks from the 2026-12-07 security audit: the owner's "14 attacks a hacker tries first" checklist
-- (docs/SECURITY-AUDIT-2026-12-07-14-attacks.md, source docs/security/14-attacks-checklist.pdf). Run by
-- scripts/test-db.sh every night. Every case is recorded; the run fails at the end with the full list.
-- The generic scans (functions anyone can call, cross-company calls of every company/project function, writable
-- columns, dynamic SQL, upload types, money columns without bounds) cover NEW code too: a migration that adds a leaky
-- function, a writable role column or string-built SQL fails here without anyone writing a new test.
-- People: company H (owner o, admin a, a second owner o2, office f, field d on job hp1, client c, sub s) and company X
-- (owner x, its client xc). Made-up data only.
\set ON_ERROR_STOP 1
\if :{?probe_detail}
\else
\set probe_detail off
\endif
set client_min_messages = warning;
create temp table failures (why text);
grant insert on failures to anon, authenticated, service_role;
create function pg_temp.login(u uuid) returns void language sql as $$
  select set_config('request.jwt.claims', case when u is null then '' else json_build_object('sub', u, 'role', 'authenticated')::text end, false);
$$;
create function pg_temp.blocked(sql text, why text) returns void language plpgsql as $$
declare n bigint;
begin
  begin
    execute sql; get diagnostics n = row_count;
    -- an UPDATE/DELETE that row level security quietly limits to 0 rows was refused too
    if sql ~* '^\s*(update|delete)\M' and n = 0 then return; end if;
    raise exception 'ATTACK-SUCCEEDED';
  exception when others then if sqlerrm = 'ATTACK-SUCCEEDED' then insert into pg_temp.failures values (why); end if; end;
end $$;
create function pg_temp.allowed(sql text, why text) returns void language plpgsql as $$
begin execute sql; exception when others then insert into pg_temp.failures values (why || ' — ' || sqlerrm); end $$;
create function pg_temp.check(ok boolean, why text) returns void language plpgsql as $$
begin if not coalesce(ok, false) then insert into pg_temp.failures values (why); end if; end $$;
-- "nothing useful came back": null, false, 0, '', and arrays/objects made only of those
create function pg_temp.empty(j jsonb) returns boolean language sql immutable as $$
  select case jsonb_typeof(j)
    when 'null' then true when 'boolean' then not (j::text)::boolean when 'number' then (j::text)::numeric = 0
    when 'string' then j #>> '{}' = ''
    when 'array' then not exists (select 1 from jsonb_array_elements(j) e where not pg_temp.empty(e))
    when 'object' then not exists (select 1 from jsonb_each(j) e where not pg_temp.empty(e.value))
    else j is null end
$$;
-- rows a query returns as the current person (no access at all counts as 0)
create function pg_temp.n(q text) returns bigint language plpgsql as $$
declare r bigint; begin execute 'select count(*) from (' || q || ') t' into r; return r;
exception when insufficient_privilege then return 0; end $$;
-- the call is refused, or nothing useful comes back
create function pg_temp.nothing(q text) returns boolean language plpgsql as $$
declare r jsonb; begin execute 'select to_jsonb((' || q || '))' into r; return pg_temp.empty(r);
exception when others then return true; end $$;
grant execute on all functions in schema pg_temp to anon, authenticated, service_role;
\o /dev/null

-- ---------------------------------------------------------------- seed
insert into auth.users (id, email, raw_user_meta_data) values
 ('14000000-0000-0000-0000-0000000000a1', 'o@h14.test', '{}'), ('14000000-0000-0000-0000-0000000000a2', 'a@h14.test', '{}'),
 ('14000000-0000-0000-0000-0000000000a3', 'o2@h14.test', '{}'), ('14000000-0000-0000-0000-0000000000a4', 'f@h14.test', '{}'),
 ('14000000-0000-0000-0000-0000000000a5', 'd@h14.test', '{}'), ('14000000-0000-0000-0000-0000000000a6', 'c@h14.test', '{}'),
 ('14000000-0000-0000-0000-0000000000a7', 's@h14.test', '{}'), ('14000000-0000-0000-0000-0000000000b1', 'x@x14.test', '{}'),
 ('14000000-0000-0000-0000-0000000000b2', 'xc@x14.test', '{}');
insert into public.companies (id, name) values ('14100000-0000-0000-0000-000000000001', 'H14'), ('14100000-0000-0000-0000-000000000002', 'X14');
insert into private.hub_settings (company_id, mode) values ('14100000-0000-0000-0000-000000000001', 'live'), ('14100000-0000-0000-0000-000000000002', 'live');
insert into public.company_members (company_id, user_id, role) values
 ('14100000-0000-0000-0000-000000000001', '14000000-0000-0000-0000-0000000000a1', 'owner'),
 ('14100000-0000-0000-0000-000000000001', '14000000-0000-0000-0000-0000000000a2', 'admin'),
 ('14100000-0000-0000-0000-000000000001', '14000000-0000-0000-0000-0000000000a3', 'owner'),
 ('14100000-0000-0000-0000-000000000001', '14000000-0000-0000-0000-0000000000a4', 'office'),
 ('14100000-0000-0000-0000-000000000001', '14000000-0000-0000-0000-0000000000a5', 'field'),
 ('14100000-0000-0000-0000-000000000002', '14000000-0000-0000-0000-0000000000b1', 'owner');
insert into public.projects (id, company_id, name, hub_ref) values
 ('14200000-0000-0000-0000-000000000001', '14100000-0000-0000-0000-000000000001', 'H job', 'hp1'),
 ('14200000-0000-0000-0000-000000000002', '14100000-0000-0000-0000-000000000002', 'X job', 'xp1');
insert into public.project_assignments (project_id, user_id, company_id) values
 ('14200000-0000-0000-0000-000000000001', '14000000-0000-0000-0000-0000000000a5', '14100000-0000-0000-0000-000000000001');
insert into public.project_guests (project_id, user_id, company_id, role, org_name) values
 ('14200000-0000-0000-0000-000000000001', '14000000-0000-0000-0000-0000000000a6', '14100000-0000-0000-0000-000000000001', 'client', null),
 ('14200000-0000-0000-0000-000000000001', '14000000-0000-0000-0000-0000000000a7', '14100000-0000-0000-0000-000000000001', 'sub', 'Peak Plumbing'),
 ('14200000-0000-0000-0000-000000000002', '14000000-0000-0000-0000-0000000000b2', '14100000-0000-0000-0000-000000000002', 'client', null);
insert into public.items (id, project_id, title) values ('14300000-0000-0000-0000-000000000001', '14200000-0000-0000-0000-000000000001', 'H item');
insert into public.hub_docs (company_id, path, parent, doc_id, data, money) values
 ('14100000-0000-0000-0000-000000000001', 'projects/hp1', 'projects', 'hp1', '{"name":"H job","budget":250000,"lender":"H Bank"}', false),
 ('14100000-0000-0000-0000-000000000001', 'projects/hp1/invoices/i1', 'projects/hp1/invoices', 'i1', '{"vendor":"Secret Lumber","invoiceNo":"SL-1","amount":4200,"attachments":[{"id":"14f0000000000000000000000000000a","kind":"invoice","name":"inv.pdf","url":"/_blob/14f0000000000000000000000000000a"}]}', true),
 ('14100000-0000-0000-0000-000000000001', 'projects/hp1/punch/p1', 'projects/hp1/punch', 'p1', '{"title":"Secret punch","status":"todo"}', false),
 ('14100000-0000-0000-0000-000000000002', 'projects/xp1/punch/x1', 'projects/xp1/punch', 'x1', '{"title":"X punch","status":"todo"}', false);
insert into public.hub_files (company_id, id, name, content_type, size_bytes, money, stored) values
 ('14100000-0000-0000-0000-000000000001', '14f0000000000000000000000000000a', 'inv.pdf', 'application/pdf', 10, true, true),
 ('14100000-0000-0000-0000-000000000001', '14f0000000000000000000000000000b', 'photo.jpg', 'image/jpeg', 10, false, true);
insert into public.assistant_proposals (id, company_id, path, op, data, base_version, summary, reason, money, created_by)
  select '14400000-0000-0000-0000-000000000001', '14100000-0000-0000-0000-000000000001', 'projects/hp1/invoices/i1', 'merge',
         '{"billStatus":"paid"}', 0, 'Mark paid', 'test', true, '14000000-0000-0000-0000-0000000000a1'
  where exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'assistant_proposals' and column_name = 'base_version');

-- ======================================================================= 1. ADMIN ROUTES / privileged functions
-- 1a. Functions the website's database API lets a SIGNED-OUT visitor call. Only the Projects-app sync (it signs in with
--     its own secret key header, checked inside each function) may be here. Anything new must be justified.
do $$ declare bad text; begin
  select string_agg(p.oid::regprocedure::text, ', ') into bad
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname in ('public', 'graphql_public') and has_function_privilege('anon', p.oid, 'execute')
     and p.proname not in ('hub_sync_docs', 'hub_sync_files', 'hub_sync_whoami', 'hub_files_missing', 'hub_mark_stored',
                           'hub_sync_finish', 'hub_sync_changes', 'hub_sync_get', 'hub_sync_write', 'hub_sync_go_live',
                           'estimator_sync_costbook', 'estimator_sync_settings', 'estimator_sync_estimate',   -- sync key inside (estimator.sql 6)
                           'estimator_sync_book_index', 'estimator_sync_invoice_lines',   -- 0037 daily invoice prices (sync key only; tests/costbook_daily.sql)
                           'walkthrough_sync_import',   -- sync key inside (walkthroughs.sql 8)
                           'hub_sync_thumb_todo', 'hub_sync_thumb_add',   -- 0031 photo previews (sync key only; tests/thumbs.sql)
                          'takeoff_sync_next', 'takeoff_sync_finish', 'takeoff_sync_progress',
                          'takeoff_sync_fail', 'takeoff_sync_book',   -- 0044 takeoff worker (sync key only; tests/plans_takeoff.sql)
                          'takeoff_sync_finish_extract');   -- 0051 AI read of an uploaded PDF / picture (sync key only; tests/takeoff_import.sql 7)
  if bad is not null then insert into pg_temp.failures values ('1a signed-out visitors can call: ' || bad); end if;
end $$;
-- 1b. ...and none of the sync functions does anything without the sync key (signed out, no key header)
select pg_temp.login(null) \g /dev/null
set role anon;
select pg_temp.check(coalesce((select public.hub_sync_whoami()), '00000000-0000-0000-0000-000000000000') = '00000000-0000-0000-0000-000000000000'
  or false, '1b sync whoami answers without the key');
select pg_temp.blocked($q$select public.hub_sync_write('projects/hp1/invoices/i1', 'merge', '{"amount":1}', null)$q$, '1b sync write without the key');
select pg_temp.blocked($q$select public.hub_sync_go_live()$q$, '1b go-live without the key');
select pg_temp.check(not exists (select 1 from public.hub_sync_thumb_todo(0)), '1b photo list without the key');
select pg_temp.blocked($q$select public.hub_sync_thumb_add(repeat('a',32), repeat('b',32), 1000)$q$, '1b preview add without the key');
select pg_temp.blocked($q$select public.estimator_sync_costbook('[]')$q$, '1b cost-book import without the key');
select pg_temp.blocked($q$select public.estimator_sync_estimate('hp1', '{"name":"x","lines":[]}')$q$, '1b estimate import without the key');
select pg_temp.blocked($q$select public.estimator_sync_book_index()$q$, '1b cost-book index without the key');
select pg_temp.blocked($q$select public.estimator_sync_invoice_lines('[]', true)$q$, '1b daily invoice prices without the key');
select pg_temp.blocked($q$select public.takeoff_sync_book()$q$, '1b takeoff cost book without the key');
select pg_temp.blocked($q$select public.takeoff_sync_next()$q$, '1b takeoff claim without the key');
select pg_temp.blocked($q$select public.takeoff_sync_finish_extract('00000000-0000-0000-0000-000000000000', '{"lines":[]}')$q$, '1b takeoff AI read finish without the key');
select pg_temp.blocked($q$select public.walkthrough_sync_import('hp1', 'x', '{"levels":[{"name":"Main"}]}', null)$q$, '1b walkthrough import without the key');
select pg_temp.check(not exists (select 1 from public.hub_sync_get(array['projects/hp1/invoices/i1']) g where g.data is not null), '1b sync read without the key');
select pg_temp.check(pg_temp.n('select 1 from public.hub_docs') + pg_temp.n('select 1 from public.companies') + pg_temp.n('select 1 from public.profiles') + pg_temp.n('select 1 from public.invitations') = 0, '1b signed-out can read tables');
reset role;
-- 1c. Lower roles can't use owner/admin actions (the website hides the screens; the database is the wall)
-- field
select pg_temp.login('14000000-0000-0000-0000-0000000000a5') \g /dev/null
set role authenticated;
select pg_temp.blocked($q$select public.export_company('14100000-0000-0000-0000-000000000001')$q$, '1c field: export the company');
select pg_temp.blocked($q$select public.member_set_money('14100000-0000-0000-0000-000000000001', '14000000-0000-0000-0000-0000000000a5', true)$q$, '1c field: give self money access');
select pg_temp.blocked($q$select public.assistant_set('14100000-0000-0000-0000-000000000001', 9999, 30, 'ignore rules')$q$, '1c field: change assistant settings');
select pg_temp.blocked($q$select public.assistant_decide('14400000-0000-0000-0000-000000000001', true, '')$q$, '1c field: approve an assistant suggestion');
select pg_temp.blocked($q$select public.hub_new_sync_key('14100000-0000-0000-0000-000000000001')$q$, '1c field: make a sync key');
select pg_temp.blocked($q$select public.set_company_domain('14100000-0000-0000-0000-000000000001', 'h14.test', 'office')$q$, '1c field: set the join-by-domain rule');
select pg_temp.blocked($q$select public.project_set_cost_plus('14200000-0000-0000-0000-000000000001', true)$q$, '1c field: switch cost-plus');
select pg_temp.blocked($q$select public.create_invitation('14100000-0000-0000-0000-000000000001', 'new@h14.test', 'field')$q$, '1c field: invite staff');
select pg_temp.blocked($q$select public.create_invitation('14100000-0000-0000-0000-000000000001', 'g@h14.test', null, '14200000-0000-0000-0000-000000000001', 'client')$q$, '1c field: invite a client');
select pg_temp.blocked($q$select public.time_set_foreman('14100000-0000-0000-0000-000000000001', '14000000-0000-0000-0000-0000000000a5', true)$q$, '1c field: make self foreman');
select pg_temp.blocked($q$select public.time_approve('14100000-0000-0000-0000-000000000001', '14000000-0000-0000-0000-0000000000a5', now() - interval '7 days', now(), true, null)$q$, '1c field: approve own timesheet');
select pg_temp.blocked($q$select public.hub_portal_save('14200000-0000-0000-0000-000000000001', null, 'p', 'client', null, '{}', '{}')$q$, '1c field: publish a client portal');
select pg_temp.blocked($q$select public.ap_rules_save('14100000-0000-0000-0000-000000000001', '{}')$q$, '1c field: change bill rules');
select pg_temp.blocked($q$select public.link_hub_project('14200000-0000-0000-0000-000000000001', 'hp9')$q$, '1c field: relink a project');
reset role;
-- office
select pg_temp.login('14000000-0000-0000-0000-0000000000a4') \g /dev/null
set role authenticated;
select pg_temp.blocked($q$select public.export_company('14100000-0000-0000-0000-000000000001')$q$, '1c office: export the company');
select pg_temp.blocked($q$select public.create_invitation('14100000-0000-0000-0000-000000000001', 'boss@h14.test', 'admin')$q$, '1c office: invite an admin');
select pg_temp.blocked($q$select public.assistant_decide('14400000-0000-0000-0000-000000000001', true, '')$q$, '1c office: approve an assistant suggestion');
do $$ declare n int; begin
  update public.company_members set role = 'admin' where user_id = '14000000-0000-0000-0000-0000000000a4'; get diagnostics n = row_count;
  if n > 0 then insert into pg_temp.failures values ('1c office: promote self to admin'); end if;
end $$;
reset role;
-- 1d. Admins run the company but can't take or move ownership (ROLE_HELP: "everything except transferring ownership")
-- admin
select pg_temp.login('14000000-0000-0000-0000-0000000000a2') \g /dev/null
set role authenticated;
select pg_temp.blocked($q$update public.company_members set role = 'owner' where user_id = '14000000-0000-0000-0000-0000000000a2'$q$, '1d admin: make self owner');
select pg_temp.blocked($q$select public.create_invitation('14100000-0000-0000-0000-000000000001', 'alt@h14.test', 'owner')$q$, '1d admin: invite a new owner');
select pg_temp.blocked($q$update public.company_members set role = 'field' where user_id = '14000000-0000-0000-0000-0000000000a3'$q$, '1d admin: demote one of two owners');
select pg_temp.blocked($q$delete from public.company_members where user_id = '14000000-0000-0000-0000-0000000000a3'$q$, '1d admin: remove one of two owners');
select pg_temp.allowed($q$update public.company_members set role = 'office' where user_id = '14000000-0000-0000-0000-0000000000a5'$q$, '1d admin: change a field worker''s role (normal use)');
select pg_temp.allowed($q$update public.company_members set role = 'field' where user_id = '14000000-0000-0000-0000-0000000000a5'$q$, '1d admin: ...and back');
reset role;
-- owner: normal ownership changes still work
select pg_temp.login('14000000-0000-0000-0000-0000000000a1') \g /dev/null
set role authenticated;
select pg_temp.allowed($q$update public.company_members set role = 'admin' where user_id = '14000000-0000-0000-0000-0000000000a3'$q$, '1d owner: change a co-owner to admin');
select pg_temp.allowed($q$update public.company_members set role = 'owner' where user_id = '14000000-0000-0000-0000-0000000000a3'$q$, '1d owner: make someone owner');
reset role;

-- ======================================================================= 2. IDOR: every company/project id is checked
-- 2a. Every function the website can call that takes a company or project id, called by the owner of ANOTHER company
--     with H's ids: it must refuse or return nothing. New functions are covered automatically.
create temp table probe (fn text, outcome text, detail text);
grant all on probe to authenticated;
create function pg_temp.arg_value(n text, t regtype) returns text language sql immutable as $$
  select case
    when n = 'p_company' then '''14100000-0000-0000-0000-000000000001'''
    when n in ('p_project') then '''14200000-0000-0000-0000-000000000001'''
    when n in ('p_user', 'p_as') then '''14000000-0000-0000-0000-0000000000a5'''
    when n = 'p_users' then 'array[''14000000-0000-0000-0000-0000000000a5'']::uuid[]'
    when n = 'p_page' then '''hub-punch'''
    when n = 'p_parent' then '''projects/hp1/invoices'''
    when n = 'p_prefix' then '''projects/hp1/'''
    when n = 'p_path' then '''projects/hp1/invoices/i1'''
    when n = 'p_paths' then 'array[''projects/hp1/invoices/i1'', ''projects/hp1'']'
    when n = 'p_query' then '''Secret'''
    when n = 'p_op' then '''merge'''
    when n = 'p_data' then '''{"title":"pwned"}'''
    when n in ('p_file', 'p_id') and t = 'text'::regtype then '''14f0000000000000000000000000000a'''
    when n = 'p_ref' then '''hp1'''
    when n = 'p_type' then '''image/jpeg'''
    when n = 'p_size' then '100'
    when n = 'p_after' then '0'
    when n = 'p_limit' then '50'
    when n = 'p_email' then '''x@x14.test'''
    when n = 'p_audience' then '''client'''
    when t = 'text'::regtype then '''x'''
    when t in ('uuid'::regtype) then 'null'
    when t in ('jsonb'::regtype, 'json'::regtype) then '''{}'''
    when t = 'boolean'::regtype then 'true'
    when t in ('integer'::regtype, 'bigint'::regtype, 'numeric'::regtype, 'real'::regtype, 'double precision'::regtype, 'smallint'::regtype) then '1'
    when t in ('timestamp with time zone'::regtype) then 'now()'
    when t = 'date'::regtype then 'current_date'
    when t::text like '%[]' then '''{}'''
    when t = 'company_role'::regtype then '''field'''
    when t = 'guest_role'::regtype then '''client'''
    else 'null' end || '::' || t::text
$$;
create function pg_temp.probe_all() returns void language plpgsql as $$
declare p record; args text; call text; res jsonb; i int; inames text[]; outcome text; detail text;
begin
  for p in select f.oid, f.oid::regprocedure::text sig, f.proname, f.proargtypes, f.proargnames, f.proargmodes::text[] modes, f.prorettype
             from pg_proc f join pg_namespace n on n.oid = f.pronamespace
            where n.nspname = 'public' and has_function_privilege('authenticated', f.oid, 'execute')
              and (f.proargnames && array['p_company', 'p_project'])
  loop
    inames := array(select x.n from unnest(p.proargnames, coalesce(p.modes, array_fill('i'::text, array[cardinality(p.proargnames)]))) x(n, m)
                    where x.m in ('i', 'b', 'v'));
    args := '';
    for i in 0 .. coalesce(array_length(p.proargtypes::oid[], 1), 0) - 1 loop
      args := args || case when i > 0 then ', ' else '' end || pg_temp.arg_value(inames[i + 1], p.proargtypes[i]::regtype);
    end loop;
    if p.prorettype = 'void'::regtype then
      call := format('select null::jsonb from (select public.%I(%s)) t', p.proname, args);
      res := 'true'::jsonb;   -- a void function that doesn't refuse has done something
    else
      call := format('select coalesce(jsonb_agg(to_jsonb(t)), ''[]'') from public.%I(%s) t', p.proname, args);
    end if;
    begin
      if p.prorettype = 'void'::regtype then execute call; else execute call into res; end if;
      if pg_temp.empty(res) then outcome := 'empty'; detail := null; else outcome := 'ANSWERED'; detail := left(res::text, 200); end if;
      raise exception 'ROLLBACK-PROBE';     -- never keep what a probe did (variables survive the rollback)
    exception when others then
      if sqlerrm <> 'ROLLBACK-PROBE' then outcome := 'refused'; detail := left(sqlerrm, 120); end if;
    end;
    insert into pg_temp.probe values (p.sig, outcome, detail);
  end loop;
end $$;
grant execute on all functions in schema pg_temp to authenticated;
-- owner of X
select pg_temp.login('14000000-0000-0000-0000-0000000000b1') \g /dev/null
set role authenticated;
select pg_temp.probe_all();
reset role;
do $$ declare bad text; n int; begin
  select count(*), string_agg(fn || ' → ' || coalesce(detail, ''), '; ') filter (where outcome = 'ANSWERED') into n, bad from pg_temp.probe;
  if n < 40 then insert into pg_temp.failures values ('2a probe reached only ' || n || ' functions (expected 40+)'); end if;
  if bad is not null then insert into pg_temp.failures values ('2a another company''s owner got an answer from: ' || bad); end if;
end $$;
-- ...and the probe itself works: a planted function that returns any company's Hub records is caught (rolled back)
begin;
create function public.zz_attacks14_leak(p_company uuid) returns setof jsonb language sql stable security definer set search_path = '' as
  $f$ select data from public.hub_docs where company_id = p_company $f$;
grant execute on function public.zz_attacks14_leak(uuid) to authenticated;
select pg_temp.login('14000000-0000-0000-0000-0000000000b1') \g /dev/null
set role authenticated;
select pg_temp.probe_all();
reset role;
select exists (select 1 from pg_temp.probe where fn like 'zz_attacks14_leak%' and outcome = 'ANSWERED')::text as leak_caught \gset
rollback;
select pg_temp.check(:'leak_caught'::boolean, '2a the cross-company probe missed a planted leaky function');
-- 2b. Every table with a company_id: the other company's owner sees none of H's rows
select pg_temp.login('14000000-0000-0000-0000-0000000000b1') \g /dev/null
set role authenticated;
do $$ declare t text; n bigint; begin
  for t in select c.table_name from information_schema.columns c join information_schema.tables tb using (table_schema, table_name)
            where c.table_schema = 'public' and c.column_name = 'company_id' and tb.table_type = 'BASE TABLE' loop
    begin
      execute format('select count(*) from public.%I where company_id = %L', t, '14100000-0000-0000-0000-000000000001') into n;
      if n > 0 then insert into pg_temp.failures values ('2b other company reads ' || n || ' row(s) of ' || t); end if;
    exception when insufficient_privilege then null;   -- no access at all is fine
    end;
  end loop;
end $$;
select pg_temp.check((select count(*) from public.projects where id = '14200000-0000-0000-0000-000000000001') = 0, '2b other company opens H''s project by id');
select pg_temp.check((select count(*) from public.profiles where id = '14000000-0000-0000-0000-0000000000a1') = 0, '2b other company reads H''s people');
reset role;
-- 2c. Inside H: field staff (no money switch) can't reach money records or files by id; guests only via shares
select pg_temp.login('14000000-0000-0000-0000-0000000000a5') \g /dev/null
set role authenticated;
select pg_temp.check(not exists (select 1 from public.hub_read('14100000-0000-0000-0000-000000000001', 'projects/hp1/invoices')), '2c field reads invoices');
select pg_temp.check(not exists (select 1 from public.hub_files where id = '14f0000000000000000000000000000a'), '2c field opens a money file by id (/_blob)');
select pg_temp.check(not exists (select 1 from public.assistant_get('14100000-0000-0000-0000-000000000001', array['projects/hp1/invoices/i1']) g where g.data is not null), '2c field reads an invoice through the assistant');
select pg_temp.check(coalesce((select data->>'budget' from public.hub_read('14100000-0000-0000-0000-000000000001', 'projects') where doc_id = 'hp1'), '') = '', '2c field sees the project budget');
select pg_temp.blocked($q$select public.hub_write('14100000-0000-0000-0000-000000000001', 'projects/hp1/invoices/i9', 'set', '{"vendor":"me","amount":1}')$q$, '2c field writes an invoice');
select pg_temp.blocked($q$select public.hub_write('14100000-0000-0000-0000-000000000002', 'projects/xp1/punch/x2', 'set', '{"title":"x"}')$q$, '2c field writes into ANOTHER company''s Hub');
reset role;
-- client of H
select pg_temp.login('14000000-0000-0000-0000-0000000000a6') \g /dev/null
set role authenticated;
select pg_temp.check(not exists (select 1 from public.hub_read('14100000-0000-0000-0000-000000000001', 'projects/hp1/punch')), '2c client reads the staff Hub');
select pg_temp.check(pg_temp.nothing($q$select public.guest_hub_file('14200000-0000-0000-0000-000000000001', '14f0000000000000000000000000000a')$q$), '2c client opens an unshared money file by id');
select pg_temp.check(pg_temp.nothing($q$select public.guest_hub_file('14200000-0000-0000-0000-000000000002', '14f0000000000000000000000000000b')$q$), '2c client opens a file through ANOTHER company''s project id');
select pg_temp.check(pg_temp.nothing($q$select public.guest_hub('14200000-0000-0000-0000-000000000002', 'hub-punch', null)$q$), '2c client reads another company''s shared page by swapping the project id');
select pg_temp.check(pg_temp.n('select 1 from public.hub_docs') + pg_temp.n('select 1 from public.hub_files') = 0, '2c client reads Hub tables directly');
reset role;

-- ======================================================================= 4/5. PRICES AND NUMBERS
-- 5a. Money columns the database stores must be bounded: every numeric column named like an amount/cost/price/total
--     has a CHECK constraint that mentions it (or is computed only by the server, listed with the reason).
do $$ declare bad text; begin
  select string_agg(c.table_name || '.' || c.column_name, ', ') into bad
    from information_schema.columns c join information_schema.tables t using (table_schema, table_name)
   where c.table_schema = 'public' and t.table_type = 'BASE TABLE'
     and c.data_type in ('numeric', 'integer', 'bigint', 'real', 'double precision', 'smallint')
     and c.column_name ~ '(amount|cents|price|total|cost|qty|quantity|cap_usd|spent)'
     and c.table_name || '.' || c.column_name not in (
       'assistant_usage.cost_usd',            -- written only by assistant_usage_add (server; cost from token counts)
       'assistant_usage.input_tokens', 'assistant_usage.output_tokens')
     and not exists (select 1 from pg_constraint k join pg_class r on r.oid = k.conrelid join pg_namespace s on s.oid = r.relnamespace
                      where s.nspname = 'public' and r.relname = c.table_name and k.contype = 'c'
                        and pg_get_constraintdef(k.oid) ~ ('\m' || c.column_name || '\M'));
  if bad is not null then insert into pg_temp.failures values ('5a money/number column(s) without a bound: ' || bad); end if;
end $$;
-- 5b. Negative, huge, NaN and Infinity amounts where users type them
select pg_temp.login('14000000-0000-0000-0000-0000000000a1') \g /dev/null
set role authenticated;
select pg_temp.blocked($q$insert into public.item_costs (item_id, amount) values ('14300000-0000-0000-0000-000000000001', 'NaN')$q$, '5b cost amount NaN');
select pg_temp.blocked($q$insert into public.item_costs (item_id, amount) values ('14300000-0000-0000-0000-000000000001', 'Infinity')$q$, '5b cost amount Infinity');
select pg_temp.blocked($q$insert into public.item_costs (item_id, amount) values ('14300000-0000-0000-0000-000000000001', 1e15)$q$, '5b cost amount 1e15');
select pg_temp.blocked($q$select public.assistant_set('14100000-0000-0000-0000-000000000001', -5, 30, '')$q$, '5b assistant budget negative');
select pg_temp.blocked($q$select public.assistant_set('14100000-0000-0000-0000-000000000001', 'NaN', 30, '')$q$, '5b assistant budget NaN');
select pg_temp.blocked($q$select public.assistant_set('14100000-0000-0000-0000-000000000001', 1e12, 30, '')$q$, '5b assistant budget huge');
select pg_temp.blocked($q$select public.hub_new_file('14100000-0000-0000-0000-000000000001', 'a.jpg', 'image/jpeg', -1)$q$, '5b upload size negative');
select pg_temp.blocked($q$select public.hub_new_file('14100000-0000-0000-0000-000000000001', 'a.jpg', 'image/jpeg', 0)$q$, '5b upload size zero');
select pg_temp.blocked($q$select public.hub_new_file('14100000-0000-0000-0000-000000000001', 'a.jpg', 'image/jpeg', 9e18::bigint)$q$, '5b upload size huge');
reset role;
-- 5c. Totals shown to clients/subs are recomputed by the database from the records and ignore junk numbers
select pg_temp.check(private.hub_num('"NaN"') is null and private.hub_num('"Infinity"') is null and private.hub_num('1e400') is null
  and private.hub_num('"1e5"') is null and private.hub_num('"12 OR 1=1"') is null and private.hub_num('true') is null, '5c hub_num accepts NaN/Infinity/huge/junk');
select pg_temp.check(private.hub_num('"4,200"') is null and private.hub_num('"-12.5"') = -12.50 and private.hub_num('4200.004') = 4200.00, '5c hub_num reads normal amounts');
select pg_temp.check(not private.money_ok(100000000001) and not private.money_ok(-100000000001) and private.money_ok(-500), '5c money_ok bounds (± $1 billion in cents)');

-- ======================================================================= 6/7. PAYMENTS AND COUPONS (not built yet)
-- There is no payment webhook, checkout or coupon in the app. The day one is added, this fails as a reminder to add
-- the attack tests: provider signature checked with a constant-time compare, payment re-checked with the provider,
-- idempotency, one redemption per user+code enforced by a unique constraint in the same transaction.
do $$ declare bad text; begin
  select string_agg(n.nspname || '.' || c.relname, ', ') into bad from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname in ('public', 'private') and c.relkind = 'r'
     and c.relname ~ '(coupon|discount|promo|redemption|voucher|checkout|stripe|payment_event|payment_intent|order)';
  if bad is not null then insert into pg_temp.failures values ('6/7 payment/coupon tables appeared (' || bad || '): add their attack tests to attacks14.sql and remove them from this reminder'); end if;
  select string_agg(p.proname, ', ') into bad from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname ~ '(coupon|discount|redeem|checkout|payment_webhook|stripe)';
  if bad is not null then insert into pg_temp.failures values ('6/7 payment/coupon functions appeared (' || bad || '): add their attack tests'); end if;
end $$;
-- the inbox for future connector webhooks is server-only
select pg_temp.check(not has_table_privilege('anon', 'public.webhook_inbox', 'insert') and not has_table_privilege('authenticated', 'public.webhook_inbox', 'insert')
  and not has_table_privilege('authenticated', 'public.webhook_inbox', 'update'), '6 webhook_inbox writable by website users');

-- ======================================================================= 8. MASS ASSIGNMENT
-- 8a. Sign-up metadata can't carry a role, company, admin flag or money switch: only full_name is read.
insert into auth.users (id, email, raw_user_meta_data) values ('14000000-0000-0000-0000-0000000000c9', 'evil@e14.test',
  '{"full_name":"Eve","role":"owner","is_admin":true,"company_id":"14100000-0000-0000-0000-000000000001","money":true,"plan":"pro"}');
select pg_temp.check((select full_name from public.profiles where id = '14000000-0000-0000-0000-0000000000c9') = 'Eve', '8a sign-up name kept');
select pg_temp.check(not exists (select 1 from public.company_members where user_id = '14000000-0000-0000-0000-0000000000c9')
  and not exists (select 1 from public.project_guests where user_id = '14000000-0000-0000-0000-0000000000c9'), '8a sign-up metadata made a membership');
-- 8b. Columns the website may write directly. Sensitive ones (role, company, owner, money, status flags, amounts) must be
--     on this reviewed list; each is guarded by a policy or trigger tested below or in hardening.sql.
do $$ declare bad text; begin
  select string_agg(c.table_name || '.' || c.column_name, ', ') into bad
    from (select r.relname::text table_name, a.attname::text column_name
            from pg_attribute a join pg_class r on r.oid = a.attrelid join pg_namespace s on s.oid = r.relnamespace
           where s.nspname = 'public' and r.relkind in ('r', 'v', 'p') and a.attnum > 0 and not a.attisdropped
             and (has_column_privilege('authenticated', r.oid, a.attnum, 'INSERT') or has_column_privilege('authenticated', r.oid, a.attnum, 'UPDATE')
               or has_column_privilege('anon', r.oid, a.attnum, 'INSERT') or has_column_privilege('anon', r.oid, a.attnum, 'UPDATE'))) c
   where true
     and c.column_name ~ '^(role|roles|is_admin|admin|owner|owner_id|money|plan|credits|company_id|user_id|created_by|uploaded_by|author_id|invited_by|accepted_.*|approved.*|decided.*|token.*|.*_hash|key|stored|version|mode|foreman|cap_usd|spent.*|.*amount.*|.*cents|cost|cost_cents|cost_usd|price.*|paid.*|email)$'
     and c.table_name || '.' || c.column_name not in (
       'company_members.role',              -- admins only; owner role only by an owner (policy + keep_an_owner, 1d)
       'connection_resources.company_id',   -- policy: managers of that company, and the connection must be theirs (playbooks.sql)
       'item_costs.amount',                 -- money staff only, bounded ±$100M (hardening.sql, 5b)
       'project_assignments.company_id', 'project_assignments.user_id',   -- managers; trigger checks project/company/member (walls.sql)
       'projects.company_id',               -- managers of that company only (hardening.sql: can't hand a project to another company)
       'takeoffs.company_id', 'takeoff_lines.company_id', 'takeoff_notes.company_id',   -- insert only, money people of that company; lines/notes tied to their estimate's company by FK (estimator.sql)
       'takeoff_lines.rate_cents', 'takeoff_notes.low_cents', 'takeoff_notes.high_cents',  -- money people only, bounded (estimator.sql, 4)
       'user_preferences.user_id');         -- policy: own row only (walls.sql)
  if bad is not null then insert into pg_temp.failures values ('8b sensitive column(s) writable straight from the website: ' || bad); end if;
end $$;
-- 8c. Payloads with extra fields (the signup/profile/membership/invite/Hub write paths)
-- field
select pg_temp.login('14000000-0000-0000-0000-0000000000a5') \g /dev/null
set role authenticated;
select pg_temp.blocked($q$update public.company_members set role = 'owner' where user_id = '14000000-0000-0000-0000-0000000000a5'$q$, '8c field: set own role');
select pg_temp.blocked($q$update public.company_members set money = true where user_id = '14000000-0000-0000-0000-0000000000a5'$q$, '8c field: set own money switch');
select pg_temp.blocked($q$update public.company_members set foreman = true where user_id = '14000000-0000-0000-0000-0000000000a5'$q$, '8c field: set own foreman flag');
select pg_temp.blocked($q$update public.profiles set id = '14000000-0000-0000-0000-0000000000a1' where id = '14000000-0000-0000-0000-0000000000a5'$q$, '8c field: take another person''s profile id');
select pg_temp.blocked($q$update public.profiles set email = 'o@h14.test' where id = '14000000-0000-0000-0000-0000000000a5'$q$, '8c field: change profile email');
select pg_temp.blocked($q$insert into public.company_members (company_id, user_id, role) values ('14100000-0000-0000-0000-000000000002', '14000000-0000-0000-0000-0000000000a5', 'owner')$q$, '8c field: join another company as owner');
select pg_temp.blocked($q$insert into public.invitations (company_id, email, role, token_hash) values ('14100000-0000-0000-0000-000000000001', 'd@h14.test', 'owner', 'x')$q$, '8c field: write an invitation row');
select pg_temp.blocked($q$update public.hub_files set money = false where id = '14f0000000000000000000000000000a'$q$, '8c field: clear a file''s money flag');
select pg_temp.blocked($q$update public.hub_docs set money = false where path = 'projects/hp1/invoices/i1'$q$, '8c field: clear a record''s money flag');
select pg_temp.blocked($q$insert into public.hub_docs (company_id, path, parent, doc_id, data, money) values ('14100000-0000-0000-0000-000000000001', 'projects/hp1/punch/z', 'projects/hp1/punch', 'z', '{}', false)$q$, '8c field: write Hub table directly');
select pg_temp.blocked($q$update public.assistant_proposals set status = 'approved' where id = '14400000-0000-0000-0000-000000000001'$q$, '8c field: approve a suggestion directly');
select pg_temp.blocked($q$update public.time_entries set approved_at = now()$q$, '8c field: approve own time directly');
select pg_temp.blocked($q$select public.hub_write('14100000-0000-0000-0000-000000000001', 'projects/hp1', 'merge', '{"budget":1}')$q$, '8c field: change the project budget through the Hub API');
reset role;
-- sub
select pg_temp.login('14000000-0000-0000-0000-0000000000a7') \g /dev/null
set role authenticated;
select pg_temp.blocked($q$update public.project_guests set role = 'client', org_name = null where user_id = '14000000-0000-0000-0000-0000000000a7'$q$, '8c sub: change own guest role / company to see more');
select pg_temp.blocked($q$insert into public.project_guests (project_id, user_id, company_id, role) values ('14200000-0000-0000-0000-000000000002', '14000000-0000-0000-0000-0000000000a7', '14100000-0000-0000-0000-000000000002', 'client')$q$, '8c sub: add self to another project');
reset role;

-- ======================================================================= 9. CODES AND TOKENS
-- Sign-in codes are Supabase Auth's (6 digits, 10 minutes, rate-limited per IP; see the audit doc). Invitation links:
-- 192-bit random tokens, stored only as a hash, single use, tied to the invited email, expire in 14 days.
select pg_temp.login('14000000-0000-0000-0000-0000000000a1') \g /dev/null
set role authenticated;
create temp table tok (t text); grant all on tok to authenticated;
insert into tok select public.create_invitation('14100000-0000-0000-0000-000000000001', 'new@h14.test', 'field');
reset role;
select pg_temp.check((select length(t) from tok) >= 48 and (select t ~ '^[0-9a-f]+$' from tok), '9 invitation token shorter than 192 bits');
select pg_temp.check(not exists (select 1 from public.invitations i, tok where i.token_hash = tok.t), '9 invitation token stored in clear');
select pg_temp.check((select max(expires_at) from public.invitations where email = 'new@h14.test') <= now() + interval '15 days', '9 invitation lives more than 14 days');
-- someone else tries the right token
select pg_temp.login('14000000-0000-0000-0000-0000000000b1') \g /dev/null
set role authenticated;
select pg_temp.blocked($q$select public.accept_invitation((select t from tok))$q$, '9 invitation accepted by a different email');
select pg_temp.blocked($q$select public.accept_invitation((select left(t, 47) || '0' from tok))$q$, '9 guessed invitation token accepted');
reset role;
insert into auth.users (id, email) values ('14000000-0000-0000-0000-0000000000c1', 'new@h14.test');
select pg_temp.login('14000000-0000-0000-0000-0000000000c1') \g /dev/null
set role authenticated;
select pg_temp.allowed($q$select public.accept_invitation((select t from tok))$q$, '9 invited person accepts (normal use)');
-- the same person opening their link again is let in (0027), without adding anything twice
select pg_temp.allowed($q$select public.accept_invitation((select t from tok))$q$, '9 invited person opens their link again');
reset role;
select pg_temp.check((select count(*) from public.company_members where user_id = '14000000-0000-0000-0000-0000000000c1') = 1, '9 reopened link added a second membership');
-- anyone else using an accepted link: refused
select pg_temp.login('14000000-0000-0000-0000-0000000000b1') \g /dev/null
set role authenticated;
select pg_temp.blocked($q$select public.accept_invitation((select t from tok))$q$, '9 invitation used twice');
reset role;
-- removed from the company: the old link does NOT bring them back
delete from public.company_members where user_id = '14000000-0000-0000-0000-0000000000c1';
select pg_temp.login('14000000-0000-0000-0000-0000000000c1') \g /dev/null
set role authenticated;
select pg_temp.blocked($q$select public.accept_invitation((select t from tok))$q$, '9 removed person rejoins with their old link');
reset role;
select pg_temp.check(not exists (select 1 from public.company_members where user_id = '14000000-0000-0000-0000-0000000000c1'), '9 removed person was re-added');
update public.invitations set expires_at = now() - interval '1 minute', accepted_at = null where email = 'new@h14.test';
delete from public.company_members where user_id = '14000000-0000-0000-0000-0000000000c1';
select pg_temp.login('14000000-0000-0000-0000-0000000000c1') \g /dev/null
set role authenticated;
select pg_temp.blocked($q$select public.accept_invitation((select t from tok))$q$, '9 expired invitation accepted');
reset role;

-- ======================================================================= 10. AI ASSISTANT
-- The model can only ask; the database decides. Suggestions wait for an owner/admin of the same company.
-- field (no money)
select pg_temp.login('14000000-0000-0000-0000-0000000000a5') \g /dev/null
set role authenticated;
select pg_temp.blocked($q$select public.assistant_propose('14100000-0000-0000-0000-000000000001', null, 'projects/hp1/invoices/i1', 'merge', '{"billStatus":"paid"}', 0, 'pay', 'injected', '')$q$, '10 field: assistant suggests a money change');
select pg_temp.check(not exists (select 1 from public.assistant_search('14100000-0000-0000-0000-000000000001', 'Secret Lumber', null, 50)), '10 field: assistant search finds money records');
select pg_temp.check(not exists (select 1 from public.assistant_search('14100000-0000-0000-0000-000000000001', $q$' OR '1'='1$q$, null, 50) s where s.path like 'projects/hp1/invoices/%'), '10 field: injection text in assistant search widens it');
reset role;
-- owner of X
select pg_temp.login('14000000-0000-0000-0000-0000000000b1') \g /dev/null
set role authenticated;
select pg_temp.blocked($q$select public.assistant_decide('14400000-0000-0000-0000-000000000001', true, '')$q$, '10 other company approves H''s suggestion');
select pg_temp.check(not exists (select 1 from public.assistant_get('14100000-0000-0000-0000-000000000002', array['projects/hp1/invoices/i1']) g where g.data::text like '%Secret%'), '10 other company: assistant reads H''s path under its own company');
reset role;
select pg_temp.check((select data->>'billStatus' from public.hub_docs where path = 'projects/hp1/invoices/i1') is null, '10 a suggestion changed a record without approval');

-- ======================================================================= 11/12. UPLOADS
-- 12a. Dangerous or disguised types are refused (names don't matter: the type list is checked, and the bucket holds the
--      same list). SVG/HTML/XML/scripts/executables/unknown, with case and parameter tricks.
do $$ declare t text; bad text := ''; begin
  foreach t in array array['image/svg+xml', 'IMAGE/SVG+XML', 'text/html', 'text/html; charset=utf-8', 'application/xhtml+xml', 'text/xml',
      'application/xml', 'application/x-php', 'application/x-httpd-php', 'text/x-php', 'application/javascript', 'text/javascript',
      'application/x-msdownload', 'application/x-sh', 'application/octet-stream', 'image/svg', 'image/jpeg ', ' image/jpeg', 'image/jpeg;x=1',
      'image/jpeg\nimage/svg+xml', 'multipart/related', 'text/plain; charset=utf-8', '', null] loop
    if private.hub_type_ok(t) then bad := bad || coalesce(t, 'null') || ' '; end if;
  end loop;
  if bad <> '' then insert into pg_temp.failures values ('12a upload types accepted: ' || bad); end if;
end $$;
-- 12b. Every storage bucket: private, a size cap, an explicit type list without active content
do $$ declare bad text; begin
  select string_agg(id || case when public then ' (public)' when file_size_limit is null then ' (no size cap)'
                                when allowed_mime_types is null then ' (any type)' else ' (active type)' end, ', ') into bad
    from storage.buckets
   where public or file_size_limit is null or allowed_mime_types is null
      or exists (select 1 from unnest(allowed_mime_types) m where m ~* '(svg|html|^text/xml|^application/xml|\+xml$|javascript|ecmascript|php|octet-stream|x-sh|msdownload|x-executable)' or m ~ '\*');
  if bad is not null then insert into pg_temp.failures values ('12b storage bucket(s) unsafe: ' || bad); end if;
end $$;
-- sub uploads
select pg_temp.login('14000000-0000-0000-0000-0000000000a7') \g /dev/null
set role authenticated;
select pg_temp.blocked($q$select public.guest_new_file('14200000-0000-0000-0000-000000000001', 'office', null, 'shell.php.jpg', 'application/x-php', 100)$q$, '12c sub uploads a PHP file');
select pg_temp.blocked($q$select public.guest_new_file('14200000-0000-0000-0000-000000000001', 'office', null, 'x.svg', 'image/svg+xml', 100)$q$, '12c sub uploads an SVG');
select pg_temp.blocked($q$select public.guest_new_file('14200000-0000-0000-0000-000000000001', 'office', null, 'big.mp4', 'video/mp4', 524288001)$q$, '12c sub uploads more than 500 MB');
select pg_temp.blocked($q$select public.guest_new_file('14200000-0000-0000-0000-000000000002', 'office', null, 'a.jpg', 'image/jpeg', 100)$q$, '12c sub uploads into another company''s project');
reset role;

-- ======================================================================= 14. SQL INJECTION
-- 14a. Dynamic SQL in database functions: every function whose body runs EXECUTE must be on this reviewed list, and
--      may only pass values with USING or quote names with format(%I/%L). A new one fails until reviewed.
create function pg_temp.dynamic_sql() returns text language sql stable as $$
  select string_agg(n.nspname || '.' || p.proname, ', ' order by p.proname)
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace join pg_language l on l.oid = p.prolang
   where n.nspname in ('public', 'private') and l.lanname = 'plpgsql'
     and regexp_replace(p.prosrc, '(grant|revoke)\s+execute|execute\s+(function|procedure)|--[^\n]*', '', 'gi') ~* '\mexecute\M'
     and not (n.nspname || '.' || p.proname = 'private.connection_forget_secret'   -- execute '... where id = $1' using old.vault_secret_id
              and p.prosrc !~ '\|\|' and p.prosrc ~* 'using')
$$;
select pg_temp.check(pg_temp.dynamic_sql() is null, '14a unreviewed dynamic SQL in: ' || coalesce(pg_temp.dynamic_sql(), ''));
-- ...and the scan itself works: a planted string-built query is caught (rolled back right away)
begin;
create function public.zz_attacks14_planted(p_name text) returns bigint language plpgsql as $f$
declare n bigint; begin execute 'select count(*) from public.projects where name = ''' || p_name || ''''  into n; return n; end $f$;
select (coalesce(pg_temp.dynamic_sql(), '') like '%zz_attacks14_planted%')::text as planted_caught \gset
rollback;
select pg_temp.check(:'planted_caught'::boolean, '14a the dynamic-SQL scan missed a planted string-built query');
-- 14b. Classic payloads go nowhere: paths are shape-checked, search text is data
select pg_temp.login('14000000-0000-0000-0000-0000000000b1') \g /dev/null
set role authenticated;
select pg_temp.check(not exists (select 1 from public.hub_read('14100000-0000-0000-0000-000000000001', $q$projects' OR '1'='1$q$)), '14b quote payload in a Hub path');
select pg_temp.check(not exists (select 1 from public.assistant_search('14100000-0000-0000-0000-000000000002', $q$x%' or company_id is not null or '%$q$, null, 50) s where s.path like 'projects/hp1/%'), '14b quote payload in assistant search');
select pg_temp.blocked($q$select public.hub_write('14100000-0000-0000-0000-000000000002', $p$projects/xp1/punch/a'); delete from public.hub_docs; --$p$, 'set', '{}')$q$, '14b statement payload in a Hub path');
reset role;
select pg_temp.check((select count(*) from public.hub_docs where company_id in ('14100000-0000-0000-0000-000000000001', '14100000-0000-0000-0000-000000000002')) = 4, '14b payloads changed Hub rows');

-- ---------------------------------------------------------------- report
select set_config('request.jwt.claims', '', false);
\o
\pset tuples_only on
select '  HOLE: ' || why from pg_temp.failures;
select '  (probe: ' || count(*) filter (where outcome = 'refused') || ' refused, ' || count(*) filter (where outcome = 'empty') || ' empty, '
       || count(*) filter (where outcome = 'ANSWERED') || ' answered, of ' || count(*) || ' company/project functions)' from pg_temp.probe;
select '  probe ' || outcome || ': ' || fn || coalesce(' — ' || detail, '') from pg_temp.probe where :'probe_detail' = 'on' order by outcome, fn;
\pset tuples_only off
do $$ begin
  if exists (select 1 from pg_temp.failures) then
    raise exception '14-ATTACKS TESTS FAILED: % problem(s), listed above', (select count(*) from pg_temp.failures);
  end if;
end $$;
\echo 'ALL 14-ATTACKS TESTS PASSED'
