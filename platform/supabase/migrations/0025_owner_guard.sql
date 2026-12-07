-- Security audit 2026-12-07 (14 attacks; checks 1 "privileged actions" and 8 "mass assignment"):
-- an admin could demote or remove an OWNER whenever the company had two owners (the rule only kept the last owner),
-- although admins may do "everything except transferring ownership" (ROLE_HELP) and the Team screen never offers it.
-- Now only an owner can change an owner's role or remove an owner; an owner may still leave or step down themselves,
-- the last owner is still kept, and the server (no signed-in person, e.g. company deletion) is unaffected.
-- No new data (no DATA-MAP change). Standing test: supabase/tests/attacks14.sql, section 1d.
create or replace function private.keep_an_owner()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.companies where id = old.company_id) then
    return coalesce(new, old);  -- the company itself is being deleted
  end if;
  if (tg_op = 'DELETE' and old.role = 'owner') or (tg_op = 'UPDATE' and old.role = 'owner' and new.role <> 'owner') then
    if (select auth.uid()) is not null and old.user_id is distinct from (select auth.uid())
       and private.company_role(old.company_id) is distinct from 'owner' then
      raise exception 'Only an owner can change or remove an owner' using errcode = '42501';
    end if;
    if not exists (select 1 from public.company_members
                   where company_id = old.company_id and role = 'owner' and user_id <> old.user_id) then
      raise exception 'A company must keep at least one owner';
    end if;
  end if;
  if tg_op = 'UPDATE' and new.role = 'owner' and old.role <> 'owner'
     and private.company_role(new.company_id) is distinct from 'owner' and (select auth.uid()) is not null then
    raise exception 'Only an owner can make someone an owner';
  end if;
  return coalesce(new, old);
end $$;
