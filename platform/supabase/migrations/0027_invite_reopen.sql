-- 0027: an invitation link opened again by the person who already accepted it lets them in (2026-12-08)
--
-- Owner report 2026-12-08: a field worker (Gmail address) signed in from his invite link and got "This invitation was
-- already used". The link is single-use, so once he had accepted it, every later visit to the same link failed, and
-- people naturally keep using the link they were sent. Now: if the signed-in person IS the one who accepted it and
-- still has the access it gave (still a company member / still a guest on that project), the link just takes them in.
-- Anyone else still gets "already used". Someone who was removed is NOT let back in (no access is re-created here).
-- Same body as 0001 otherwise. No new data, tables or fields.

create or replace function public.accept_invitation(p_token text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  inv public.invitations;
  me_email text;
begin
  if (select auth.uid()) is null then raise exception 'Sign in first'; end if;
  select * into inv from public.invitations
   where token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex');
  if inv.id is null then raise exception 'This invitation link is not valid'; end if;
  if inv.accepted_at is not null then
    -- the same person opening their link again: carry on if they still have what it gave them
    if inv.accepted_by = (select auth.uid())
       and ((inv.role is not null and exists (select 1 from public.company_members m
                                               where m.company_id = inv.company_id and m.user_id = inv.accepted_by))
         or (inv.role is null and exists (select 1 from public.project_guests g
                                           where g.project_id = inv.project_id and g.user_id = inv.accepted_by))) then
      return jsonb_build_object('company_id', inv.company_id, 'project_id', inv.project_id);
    end if;
    raise exception 'This invitation was already used';
  end if;
  if inv.expires_at < now() then raise exception 'This invitation has expired'; end if;
  select lower(email) into me_email from auth.users where id = (select auth.uid());
  if me_email is distinct from inv.email then
    raise exception 'This invitation was sent to a different email address';
  end if;
  if inv.role is not null then
    insert into public.company_members (company_id, user_id, role) values (inv.company_id, (select auth.uid()), inv.role)
    on conflict (company_id, user_id) do nothing;
  else
    insert into public.project_guests (project_id, company_id, user_id, role, org_name, invited_by)
    values (inv.project_id, inv.company_id, (select auth.uid()), inv.guest_role, inv.org_name, inv.invited_by)
    on conflict (project_id, user_id) do update set role = excluded.role, org_name = excluded.org_name;
  end if;
  update public.invitations set accepted_at = now(), accepted_by = (select auth.uid()) where id = inv.id;
  return jsonb_build_object('company_id', inv.company_id, 'project_id', inv.project_id);
end $$;
