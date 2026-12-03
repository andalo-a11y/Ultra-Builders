-- 0005: Automatic access for a company's own Google Workspace accounts.
--
-- Owner decision 2026-12-03: anyone who signs in with an @ultrabuildersllc.com Google account gets
-- into the company (and the Project Hub) without a separate invite.
--
-- Safety rules:
--   * Only a Google sign-in counts. Google has proven the person controls that Workspace account
--     (verified email, and the account belongs to the Workspace: Google's "hd" claim). An email +
--     password account with the same address does NOT count: email sign-ups are not proof.
--   * New people join with the company's chosen starting role (Field or Office; never admin/owner).
--   * Someone removed from the company (or who leaves) is not let back in automatically. Inviting
--     them again clears that.
--   * Only the owner turns this on/off and picks the starting role, and only for the domain of the
--     Google Workspace account they themselves signed in with.

create table private.company_domains (
  company_id  uuid primary key references public.companies (id) on delete cascade,
  domain      text not null unique check (domain ~ '^[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$'),
  role        public.company_role not null default 'field' check (role in ('field', 'office')),
  created_by  uuid references auth.users (id) on delete set null,
  created_at  timestamptz not null default now()
);
create table private.company_domain_blocks (
  company_id  uuid not null references public.companies (id) on delete cascade,
  user_id     uuid not null references auth.users (id) on delete cascade,
  created_at  timestamptz not null default now(),
  primary key (company_id, user_id)
);
alter table private.company_domains enable row level security;
alter table private.company_domain_blocks enable row level security;
revoke all on private.company_domains, private.company_domain_blocks from public, anon, authenticated;

-- Removed/left → no automatic re-entry. Added again (invite, owner) → allowed again.
create or replace function private.domain_block_on_leave()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.companies where id = old.company_id) then return old; end if;
  insert into private.company_domain_blocks (company_id, user_id) values (old.company_id, old.user_id)
  on conflict do nothing;
  return old;
end $$;
create or replace function private.domain_unblock_on_join()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  delete from private.company_domain_blocks where company_id = new.company_id and user_id = new.user_id;
  return new;
end $$;
create trigger t_domain_block after delete on public.company_members
  for each row execute function private.domain_block_on_leave();
create trigger t_domain_unblock after insert on public.company_members
  for each row execute function private.domain_unblock_on_join();

-- The verified Google Workspace domain of the signed-in person, or null.
create or replace function private.google_workspace_domain()
returns text language sql stable security definer set search_path = '' as $$
  select lower(split_part(i.identity_data ->> 'email', '@', 2))
    from auth.identities i
   where i.user_id = (select auth.uid())
     and i.provider = 'google'
     and coalesce((i.identity_data ->> 'email_verified')::boolean, false)
     and lower(coalesce(i.identity_data ->> 'hd', i.identity_data -> 'custom_claims' ->> 'hd', ''))
         = lower(split_part(i.identity_data ->> 'email', '@', 2))
   order by i.created_at
   limit 1
$$;

-- Called right after sign-in. Joins the signed-in person to the company that owns their verified
-- Google Workspace domain. Returns that company's id (also if they were already a member), or null.
create or replace function public.join_company_by_domain()
returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  dom text := private.google_workspace_domain();
  cd  private.company_domains;
begin
  if uid is null or dom is null or dom = '' then return null; end if;
  select * into cd from private.company_domains where domain = dom;
  if not found then return null; end if;
  if exists (select 1 from public.company_members where company_id = cd.company_id and user_id = uid) then
    return cd.company_id;
  end if;
  if exists (select 1 from private.company_domain_blocks where company_id = cd.company_id and user_id = uid) then
    return null;
  end if;
  insert into public.company_members (company_id, user_id, role) values (cd.company_id, uid, cd.role);
  return cd.company_id;
end $$;

-- Owner only: turn automatic access on (domain + starting role) or off (p_domain null).
create or replace function public.set_company_domain(p_company uuid, p_domain text, p_role public.company_role default 'field')
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  if private.company_role(p_company) is distinct from 'owner' then
    raise exception 'Only the owner can change automatic access' using errcode = '42501';
  end if;
  if p_domain is null or btrim(p_domain) = '' then
    delete from private.company_domains where company_id = p_company;
    return;
  end if;
  -- A company can only claim the domain its owner proves with their own Google Workspace sign-in,
  -- so no other company can claim ours and catch our employees.
  if private.google_workspace_domain() is distinct from lower(btrim(p_domain)) then
    raise exception 'Sign in with a Google Workspace account on % to turn this on', lower(btrim(p_domain)) using errcode = '42501';
  end if;
  if p_role not in ('field', 'office') then
    raise exception 'Starting role must be Field or Office' using errcode = '22023';
  end if;
  insert into private.company_domains (company_id, domain, role, created_by)
  values (p_company, lower(btrim(p_domain)), p_role, (select auth.uid()))
  on conflict (company_id) do update set domain = excluded.domain, role = excluded.role, created_by = excluded.created_by, created_at = now();
end $$;

-- Owner/admin can see the setting.
create or replace function public.get_company_domain(p_company uuid)
returns table (domain text, role public.company_role)
language sql stable security definer set search_path = '' as $$
  select d.domain, d.role from private.company_domains d
   where d.company_id = p_company and private.is_admin(p_company)
$$;

revoke all on function public.join_company_by_domain(), public.set_company_domain(uuid, text, public.company_role),
  public.get_company_domain(uuid) from public, anon;
grant execute on function public.join_company_by_domain(), public.set_company_domain(uuid, text, public.company_role),
  public.get_company_domain(uuid) to authenticated;
revoke all on function private.google_workspace_domain(), private.domain_block_on_leave(), private.domain_unblock_on_join()
  from public, anon, authenticated;
