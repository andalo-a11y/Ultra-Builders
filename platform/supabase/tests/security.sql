-- Standing checks from the 2026-12-06 security audit (20 pen-test attacks). Run by scripts/test-db.sh.
-- Check 12: a view in a schema the website can reach runs with its creator's rights and skips row level security,
-- unless it is created with security_invoker. Any such view fails the tests.
do $$
declare bad text;
begin
  select string_agg(n.nspname || '.' || c.relname, ', ') into bad
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where c.relkind in ('v', 'm') and n.nspname in ('public', 'storage', 'graphql_public')
     and not coalesce('security_invoker=true' = any (c.reloptions), false);
  if bad is not null then raise exception 'SECURITY: view(s) without security_invoker in an exposed schema: %', bad; end if;
end $$;

-- Every security-definer function the website can call must pin its search_path (otherwise a lookalike table or
-- function could be slipped in front of the real one).
do $$
declare bad text;
begin
  select string_agg(p.proname, ', ') into bad
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname in ('public', 'private') and p.prosecdef
     and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) s where s like 'search_path=%');
  if bad is not null then raise exception 'SECURITY: security-definer function(s) without a fixed search_path: %', bad; end if;
end $$;

-- Every table in public has row level security on.
do $$
declare bad text;
begin
  select string_agg(c.relname, ', ') into bad
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity;
  if bad is not null then raise exception 'SECURITY: table(s) in public without row level security: %', bad; end if;
end $$;

select 'ALL SECURITY AUDIT CHECKS PASSED' as result;
