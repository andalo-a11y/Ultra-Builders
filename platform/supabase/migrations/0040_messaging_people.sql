-- 0040: Message anyone who accepted an invite, shown by the name entered when inviting (owner request 2026-12-08;
-- plan docs/plans/messaging-people.md; DATA-MAP §2, §8w "Messages: people").
-- APPROVED by the owner 2026-12-09 ("I okay that plan") for exactly these three parts:
--   A. A "Name" box on the staff invite (Team page) and the project guest invite (Project → People). Stored on the
--      invitation; when the person accepts, it becomes their profile name ONLY if their name is empty or is just the
--      start of their email (what the sign-up trigger fills in). A name they typed is never overwritten, and opening the
--      link again changes nothing. Portals do the same with the portal contact's name.
--   B. Company chats (team chats not about a job): our staff (owner/admin/office/field of the company) can 1:1 or
--      group-chat each other without a project. Clients, subs and architects are NEVER in a company chat. Office
--      oversight as for job chats (owner/admin/office may read, every opening logged, never post into someone else's
--      1:1). Push title = the company name. Export per company ("Company chats").
--   3. All subcontractors preloaded in New chat for owner/admin/office: the Hub "subs" list (group "sub" only; EAS
--      Framing never: it is our payroll crew), each marked "Not invited yet" / "Invite sent" unless someone of that sub
--      already accepted. Inviting uses the existing guest invite (create_invitation, role sub, per project): nothing is
--      sent automatically. Plus the list of pending staff invites for managers.
-- NOT approved, NOT built: plan part C (unsent upload clean-up) and the one-time name fill for people already in.
--
-- Run it in the Supabase SQL editor (it applies on top of 0001–0037; safe to run twice). Until it runs, the website
-- hides company chats, the Name boxes are ignored and the subs list is not shown (it checks for these functions).
-- Every function below: security definer, search_path '', auth.uid() via (select auth.uid()), revoked from
-- public/anon, granted to authenticated only where the website calls it. No new tables; RLS stays on everything.
-- Attack tests: supabase/tests/messaging_people.sql (+ the standing sweeps attacks14.sql, security.sql, walls.sql).

-- ======================================================================= A. name on invites
-- A person's name as typed by the office: 1-120 characters, no HTML brackets or control characters, no bank/tax numbers.
create or replace function private.person_name_ok(t text)
returns boolean language sql immutable set search_path = '' as $$
  select t is not null and t = btrim(t) and char_length(t) between 1 and 120 and t !~ '[<>[:cntrl:]]' and private.no_c3(t)
$$;
revoke all on function private.person_name_ok(text) from public, anon;
grant execute on function private.person_name_ok(text) to authenticated;   -- used by a CHECK constraint

alter table public.invitations add column if not exists full_name text;
alter table public.invitations drop constraint if exists invitations_full_name_check;
alter table public.invitations add constraint invitations_full_name_check check (full_name is null or private.person_name_ok(full_name));

-- Fill a profile name from an invite or portal contact, only if the person has none or only the start of their email.
create or replace function private.fill_profile_name(uid uuid, p_name text)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  if uid is null or not coalesce(private.person_name_ok(p_name), false) then return; end if;
  update public.profiles pr set full_name = p_name
   where pr.id = uid
     and (nullif(btrim(coalesce(pr.full_name, '')), '') is null
          or lower(btrim(pr.full_name)) = lower(split_part(coalesce((select u.email from auth.users u where u.id = uid), pr.email, ''), '@', 1)));
end $$;
revoke all on function private.fill_profile_name(uuid, text) from public, anon, authenticated;

-- create_invitation (0001) + p_name. Same permission checks: owner/admin for staff, owner/admin/office for guests.
-- A sub named EAS Framing is refused (our payroll crew, owner rule; as 0024 does for contacts and portals).
drop function if exists public.create_invitation(uuid, text, public.company_role, uuid, public.guest_role, text);
create or replace function public.create_invitation(
  p_company uuid, p_email text, p_role public.company_role default null,
  p_project uuid default null, p_guest_role public.guest_role default null, p_org text default null, p_name text default null)
returns text language plpgsql security definer set search_path = '' as $$
declare tok text := encode(extensions.gen_random_bytes(24), 'hex'); v_name text := nullif(btrim(coalesce(p_name, '')), '');
begin
  if p_role is not null and not private.is_admin(p_company) then
    raise exception 'Only owners and admins can invite staff';
  end if;
  if p_guest_role is not null and not private.is_manager(p_company) then
    raise exception 'Only owners, admins and office staff can invite guests';
  end if;
  if p_role is null and p_guest_role is null then raise exception 'Not allowed' using errcode = '42501'; end if;
  if p_guest_role = 'sub' and nullif(trim(p_org), '') is null then
    raise exception 'Enter the sub''s company name so they only see their own items';
  end if;
  if p_guest_role = 'sub' and private.is_payroll_crew(p_org) then
    raise exception 'EAS Framing is our own crew, not a subcontractor' using errcode = '22023';
  end if;
  if p_project is not null and not exists (select 1 from public.projects where id = p_project and company_id = p_company) then
    raise exception 'Project not found';
  end if;
  if v_name is not null and not private.person_name_ok(v_name) then
    raise exception 'Names can be up to 120 characters, without bank or tax numbers' using errcode = '22023';
  end if;
  insert into public.invitations (company_id, email, role, project_id, guest_role, org_name, token_hash, full_name)
  values (p_company, lower(trim(p_email)), p_role, p_project, p_guest_role, nullif(trim(p_org), ''),
          encode(extensions.digest(tok, 'sha256'), 'hex'), v_name);
  return tok;
end $$;
revoke all on function public.create_invitation(uuid, text, public.company_role, uuid, public.guest_role, text, text) from public, anon;
grant execute on function public.create_invitation(uuid, text, public.company_role, uuid, public.guest_role, text, text) to authenticated;

-- accept_invitation (0027 body) + the name step on the FIRST acceptance only (re-opening the link returns before it).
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
  if inv.full_name is not null then perform private.fill_profile_name((select auth.uid()), inv.full_name); end if;
  return jsonb_build_object('company_id', inv.company_id, 'project_id', inv.project_id);
end $$;
revoke all on function public.accept_invitation(text) from public, anon;
grant execute on function public.accept_invitation(text) to authenticated;

-- portal_accept (0024 body) + the contact's name, the first time this person joins this portal.
create or replace function public.portal_accept(p_token text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare po public.portals; v_email text; v_name text; me_email text; n int;
begin
  if (select auth.uid()) is null then raise exception 'Sign in first' using errcode = '42501'; end if;
  if p_token is null or p_token !~ '^pt_[0-9a-f]{48}$' then raise exception 'This sign-in link is not valid' using errcode = '22023'; end if;
  select * into po from public.portals where invite_hash = encode(extensions.digest(p_token, 'sha256'), 'hex');
  if po.id is null then raise exception 'This sign-in link is not valid any more. Ask the office for a new one.' using errcode = '22023'; end if;
  if po.invite_at < now() - interval '30 days' then raise exception 'This sign-in link has expired. Ask the office for a new one.' using errcode = '22023'; end if;
  select email, btrim(name) into v_email, v_name from public.contacts where id = po.contact_id;
  select lower(email) into me_email from auth.users where id = (select auth.uid());
  if me_email is distinct from v_email then raise exception 'This sign-in link was sent to a different email address' using errcode = '42501'; end if;
  insert into public.portal_users (portal_id, user_id, company_id) values (po.id, (select auth.uid()), po.company_id) on conflict do nothing;
  get diagnostics n = row_count;
  perform private.portal_sync(po.id);
  if n > 0 then perform private.fill_profile_name((select auth.uid()), v_name); end if;
  return jsonb_build_object('company_id', po.company_id);
end $$;
revoke all on function public.portal_accept(text) from public, anon;
grant execute on function public.portal_accept(text) to authenticated;

-- ======================================================================= B. company chats (no project)
alter table public.conversations alter column project_id drop not null;
alter table public.messages alter column project_id drop not null;
alter table public.message_files alter column project_id drop not null;
alter table public.message_access_log alter column project_id drop not null;
-- a chat without a project is a company chat: 1:1 or group only, never "Everyone", never about a job item
alter table public.conversations drop constraint if exists conversations_company_chat;
alter table public.conversations add constraint conversations_company_chat
  check (project_id is not null or (kind in ('group', 'direct') and topic is null));
create unique index if not exists conversations_company_direct on public.conversations (company_id, dm_key) where kind = 'direct' and project_id is null;
create index if not exists conversations_company_only on public.conversations (company_id, last_message_at desc) where project_id is null;

-- Who someone is in a company, for company chats: 'manager' (owner/admin/office), 'field', or null (not our staff).
create or replace function private.msg_ckind(cid uuid, uid uuid)
returns text language sql stable security definer set search_path = '' as $$
  select case when cid is null or uid is null then null else
    (select case when m.role in ('owner', 'admin', 'office') then 'manager' when m.role = 'field' then 'field' end
       from public.company_members m where m.company_id = cid and m.user_id = uid) end
$$;
-- Who someone is for one conversation: project chats as 0029 (msg_kind), company chats by company role.
create or replace function private.msg_conv_kind(cv uuid, uid uuid)
returns text language sql stable security definer set search_path = '' as $$
  select case when c.project_id is null then private.msg_ckind(c.company_id, uid) else private.msg_kind(c.project_id, uid) end
    from public.conversations c where c.id = cv
$$;

-- 0029 + company chats: a member of a company chat must still be our staff (removed from the company = out at once).
create or replace function private.msg_is_member(cid uuid, uid uuid)
returns boolean language plpgsql stable security definer set search_path = '' as $$
declare c public.conversations; k text;
begin
  select * into c from public.conversations where id = cid;
  if c.id is null or uid is null then return false; end if;
  k := case when c.project_id is null then private.msg_ckind(c.company_id, uid) else private.msg_kind(c.project_id, uid) end;
  if k is null then return false; end if;
  if c.kind = 'everyone' then
    return k <> 'client' or coalesce((select s.clients_in_everyone from public.message_settings s where s.project_id = c.project_id), false);
  end if;
  return exists (select 1 from public.conversation_members m where m.conversation_id = cid and m.user_id = uid);
end $$;

-- 0029 + company chats: oversight for owner/admin/office of the company.
create or replace function private.msg_access(cid uuid)
returns text language plpgsql stable security definer set search_path = '' as $$
declare me uuid := (select auth.uid());
begin
  if me is null then return null; end if;
  if private.msg_is_member(cid, me) then return 'member'; end if;
  if private.msg_conv_kind(cid, me) = 'manager' then return 'oversight'; end if;
  return null;
end $$;

-- 0029 + company chats: the office may see a deleted message's file in a company chat too.
create or replace function private.msg_object_ok(p_name text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.message_files f left join public.messages x on x.id = f.message_id
                  where p_name = f.company_id::text || '/' || f.conversation_id::text || '/' || f.id
                    and not f.redacted and f.stored
                    and ((f.message_id is null and f.created_by = (select auth.uid()))
                         or (x.id is not null and x.redacted_at is null
                             and (x.deleted_at is null or private.msg_conv_kind(f.conversation_id, (select auth.uid())) = 'manager')
                             and private.msg_access(f.conversation_id) is not null)))
$$;

-- Everyone on our team I can start a company chat with (staff only; guests get "Not allowed").
create or replace function public.msg_people_company(p_company uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare me uuid := (select auth.uid());
begin
  if private.msg_ckind(p_company, me) is null then raise exception 'Not allowed' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', m.user_id, 'name', coalesce(private.msg_name(null, m.user_id), 'Member'),
                                                       'kind', private.msg_ckind(p_company, m.user_id))
                                    order by coalesce(private.msg_name(null, m.user_id), 'Member'))
                     from public.company_members m where m.company_id = p_company and m.user_id <> me), '[]'::jsonb);
end $$;

-- 0029 msg_start + p_company. p_project null = a company chat of p_company (our staff only, no topic). With a project,
-- p_company (if given) must be that project's company.
drop function if exists public.msg_start(uuid, text, uuid[], text, jsonb);
create or replace function public.msg_start(p_project uuid, p_kind text, p_people uuid[], p_title text default null,
                                            p_topic jsonb default null, p_company uuid default null)
returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare me uuid := (select auth.uid()); cid uuid; v uuid; others uuid[]; everyone uuid[]; key text; co boolean := p_project is null;
begin
  if co then
    if p_company is null or private.msg_ckind(p_company, me) is null then raise exception 'Not allowed' using errcode = '42501'; end if;
    cid := p_company;
  else
    if private.msg_kind(p_project, me) is null then raise exception 'Not allowed' using errcode = '42501'; end if;
    select company_id into cid from public.projects where id = p_project;
    if p_company is not null and p_company is distinct from cid then raise exception 'Not allowed' using errcode = '42501'; end if;
  end if;
  select coalesce(array_agg(distinct u), '{}') into others from unnest(coalesce(p_people, '{}')) u where u is not null and u <> me;
  if co then
    if exists (select 1 from unnest(others) u where private.msg_ckind(cid, u) is null) then
      raise exception 'Company chats are for our team only. Reach clients and subs through their job.' using errcode = '42501';
    end if;
    if p_topic is not null then raise exception 'Bad link' using errcode = '22023'; end if;
  else
    if exists (select 1 from unnest(others) u where private.msg_kind(p_project, u) is null) then
      raise exception 'Everyone in a chat must be on this project' using errcode = '22023';
    end if;
  end if;
  everyone := others || me;
  if not co and not private.msg_mix_ok(p_project, everyone) then
    raise exception 'Chats between subcontractors or clients need someone from our office in them (the office can change this per project)' using errcode = '42501';
  end if;
  if p_topic is not null and not private.msg_link_ok(p_topic) then raise exception 'Bad link' using errcode = '22023'; end if;
  if p_kind = 'direct' then
    if cardinality(others) <> 1 then raise exception 'A 1:1 chat is with one other person' using errcode = '22023'; end if;
    key := least(me::text, others[1]::text) || ':' || greatest(me::text, others[1]::text);
    if co then
      select id into v from public.conversations where company_id = cid and project_id is null and kind = 'direct' and dm_key = key;
      if v is null then
        insert into public.conversations (company_id, project_id, kind, dm_key, created_by) values (cid, null, 'direct', key, me)
        on conflict (company_id, dm_key) where kind = 'direct' and project_id is null do nothing returning id into v;
        if v is null then select id into v from public.conversations where company_id = cid and project_id is null and kind = 'direct' and dm_key = key; end if;
        insert into public.conversation_members (conversation_id, user_id, company_id, added_by)
        select v, u, cid, me from unnest(everyone) u on conflict do nothing;
      end if;
    else
      select id into v from public.conversations where project_id = p_project and kind = 'direct' and dm_key = key;
      if v is null then
        insert into public.conversations (company_id, project_id, kind, dm_key, created_by) values (cid, p_project, 'direct', key, me)
        on conflict (project_id, dm_key) where kind = 'direct' do nothing returning id into v;
        if v is null then select id into v from public.conversations where project_id = p_project and kind = 'direct' and dm_key = key; end if;
        insert into public.conversation_members (conversation_id, user_id, company_id, added_by)
        select v, u, cid, me from unnest(everyone) u on conflict do nothing;
      end if;
    end if;
    return v;
  elsif p_kind = 'group' then
    p_title := btrim(coalesce(p_title, ''));
    if char_length(p_title) not between 1 and 80 then raise exception 'Give the group a name (up to 80 characters)' using errcode = '22023'; end if;
    if not private.no_c3(p_title) then raise exception 'Please don''t put bank or tax numbers in a chat name' using errcode = '22023'; end if;
    if cardinality(others) not between (case when p_topic is null then 1 else 0 end) and 49 then
      raise exception 'A group has 2 to 50 people' using errcode = '22023';
    end if;
    if (select count(*) from public.conversations where company_id = cid and project_id is not distinct from p_project
          and created_by = me and created_at > now() - interval '1 day') >= 30 then
      raise exception 'That''s a lot of new chats for one day' using errcode = '54000';
    end if;
    insert into public.conversations (company_id, project_id, kind, title, topic, created_by) values (cid, p_project, 'group', p_title, p_topic, me)
    returning id into v;
    insert into public.conversation_members (conversation_id, user_id, company_id, added_by) select v, u, cid, me from unnest(everyone) u;
    return v;
  end if;
  raise exception 'Choose 1:1 or group' using errcode = '22023';
end $$;

-- 0029 msg_send; company chats: role from the company, no project mixing rule (everyone in it is our staff).
create or replace function public.msg_send(p_conversation uuid, p_body text, p_files text[] default '{}', p_link jsonb default null,
                                           p_mentions uuid[] default '{}', p_reply_to uuid default null, p_client_key text default null)
returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid()); acc text := private.msg_access(p_conversation); c public.conversations; k text;
  v_id uuid; v_prev text; v_hash text; v_at timestamptz := now(); r uuid; f text;
begin
  if acc is null then raise exception 'Not allowed' using errcode = '42501'; end if;
  if p_client_key is not null then
    if p_client_key !~ '^[A-Za-z0-9_-]{8,64}$' then raise exception 'Bad message id' using errcode = '22023'; end if;
    select id into v_id from public.messages where author_id = me and client_key = p_client_key;
    if v_id is not null then return v_id; end if;
  end if;
  -- one message at a time per conversation keeps the hash chain in order
  select * into c from public.conversations where id = p_conversation for update;
  k := private.msg_conv_kind(c.id, me);
  if acc = 'oversight' then
    if c.kind = 'direct' then raise exception 'This is a private chat between two people. Start your own chat with them.' using errcode = '42501'; end if;
    insert into public.conversation_members (conversation_id, user_id, company_id, added_by) values (c.id, me, c.company_id, me) on conflict do nothing;
  end if;
  -- a guest-only chat stops when the office switches guest-to-guest off (it stays readable)
  if c.kind <> 'everyone' and c.project_id is not null
     and not private.msg_mix_ok(c.project_id, array(select m.user_id from public.conversation_members m where m.conversation_id = c.id)) then
    raise exception 'Chats between subcontractors or clients need someone from our office in them (the office can change this per project)' using errcode = '42501';
  end if;
  if c.kind = 'everyone' and k not in ('manager', 'field')
     and coalesce((select s.everyone_staff_only from public.message_settings s where s.project_id = c.project_id), false) then
    raise exception 'Only our office posts in this chat. Send them a message instead.' using errcode = '42501';
  end if;
  p_body := btrim(coalesce(p_body, '')); p_files := coalesce(p_files, '{}'); p_mentions := coalesce(p_mentions, '{}');
  if char_length(p_body) > 4000 then raise exception 'Messages can be up to 4,000 characters' using errcode = '22023'; end if;
  if p_body = '' and cardinality(p_files) = 0 and p_link is null then raise exception 'Write a message' using errcode = '22023'; end if;
  if not private.no_c3(p_body) then
    raise exception 'This looks like a bank, card or tax number. Please don''t send those here; call the office instead.' using errcode = '22023';
  end if;
  if cardinality(p_files) > 10 or cardinality(p_files) <> (select count(distinct x) from unnest(p_files) x) then
    raise exception 'Up to 10 files per message' using errcode = '22023';
  end if;
  foreach f in array p_files loop
    if not exists (select 1 from public.message_files mf where mf.id = f and mf.conversation_id = c.id and mf.created_by = me
                     and mf.stored and mf.message_id is null and not mf.redacted) then
      raise exception 'Not allowed' using errcode = '42501';
    end if;
  end loop;
  if p_link is not null then
    if not private.msg_link_ok(p_link) then raise exception 'Bad link' using errcode = '22023'; end if;
    if p_link->>'type' = 'markup' and not exists (select 1 from public.plan_markups m where m.id::text = p_link->>'ref'
                                                    and m.project_id = c.project_id and private.markup_visible(m)) then
      raise exception 'Not allowed' using errcode = '42501';
    end if;
  end if;
  if cardinality(p_mentions) > 20 or exists (select 1 from unnest(p_mentions) u where not private.msg_is_member(c.id, u)) then
    raise exception 'You can only @mention people in this chat' using errcode = '22023';
  end if;
  if p_reply_to is not null and not exists (select 1 from public.messages x where x.id = p_reply_to and x.conversation_id = c.id) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if (select count(*) from public.messages x where x.author_id = me and x.created_at > now() - interval '1 minute') >= 30 then
    raise exception 'You''re sending messages very fast. Wait a moment.' using errcode = '54000';
  end if;
  select x.hash into v_prev from public.messages x where x.conversation_id = c.id order by x.created_at desc, x.id desc limit 1;
  v_id := gen_random_uuid();
  v_hash := encode(extensions.digest(concat_ws('|', coalesce(v_prev, ''), v_id::text, me::text, to_char(v_at at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
                                               p_body, array_to_string(p_files, ','), coalesce(p_link::text, '')), 'sha256'), 'hex');
  insert into public.messages (id, conversation_id, company_id, project_id, author_id, author_name, body, files, link, mentions, reply_to,
                               client_key, created_at, prev_hash, hash)
  values (v_id, c.id, c.company_id, c.project_id, me, coalesce(private.msg_name(c.project_id, me), 'Member'), p_body, p_files, p_link,
          array(select distinct u from unnest(p_mentions) u), p_reply_to, p_client_key, v_at, v_prev, v_hash);
  update public.message_files set message_id = v_id where id = any (p_files);
  update public.conversations set last_message_at = v_at where id = c.id;
  insert into public.conversation_reads (conversation_id, user_id, company_id, last_read_at) values (c.id, me, c.company_id, v_at)
  on conflict (conversation_id, user_id) do update set last_read_at = greatest(public.conversation_reads.last_read_at, excluded.last_read_at);
  -- tell everyone else in it (not muted; @mentions get through mute)
  for r in select u from private.msg_readers(c.id) u where u <> me loop
    if r = any (p_mentions) or not exists (select 1 from public.conversation_reads cr where cr.conversation_id = c.id and cr.user_id = r and cr.muted_until > now()) then
      insert into public.message_notifications (company_id, user_id, conversation_id, message_id, reason)
      values (c.company_id, r, c.id, v_id, case when r = any (p_mentions) then 'mention' else 'message' end);
    end if;
  end loop;
  return v_id;
end $$;

-- 0029 msg_open + the conversation's company (company chats have no project). Office copy of earlier text as before.
create or replace function public.msg_open(p_conversation uuid, p_before timestamptz default null, p_limit int default 50)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare me uuid := (select auth.uid()); acc text := private.msg_access(p_conversation); c public.conversations; mgr boolean;
begin
  if acc is null then raise exception 'Not allowed' using errcode = '42501'; end if;
  select * into c from public.conversations where id = p_conversation;
  mgr := private.msg_conv_kind(c.id, me) = 'manager';
  if acc = 'oversight' and not exists (select 1 from public.message_access_log l where l.conversation_id = c.id and l.user_id = me
                                         and l.action = 'open' and l.at > now() - interval '1 day') then
    insert into public.message_access_log (company_id, project_id, conversation_id, user_id, action) values (c.company_id, c.project_id, c.id, me, 'open');
  end if;
  return jsonb_build_object(
    'conversation', jsonb_build_object('id', c.id, 'project', c.project_id, 'company', c.company_id, 'kind', c.kind, 'title', c.title, 'topic', c.topic, 'access', acc,
       'members', (select coalesce(jsonb_agg(jsonb_build_object('id', u, 'name', private.msg_name(c.project_id, u))), '[]'::jsonb) from private.msg_readers(c.id) u)),
    'messages', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', x.id, 'author', x.author_id, 'name', x.author_name, 'kind', x.kind, 'at', x.created_at, 'mine', x.author_id = me,
        'body', case when x.deleted_at is null and x.redacted_at is null then x.body else '' end,
        'files', case when x.deleted_at is null and x.redacted_at is null then
                   (select coalesce(jsonb_agg(jsonb_build_object('id', f.id, 'name', f.name, 'type', f.content_type, 'size', f.size_bytes, 'seconds', f.seconds)
                                              order by array_position(x.files, f.id)), '[]'::jsonb)
                      from public.message_files f where f.id = any (x.files) and not f.redacted) else '[]'::jsonb end,
        'link', case when x.deleted_at is null and x.redacted_at is null then x.link end,
        'mentions', to_jsonb(x.mentions), 'replyTo', x.reply_to,
        'edited', x.edited_at is not null, 'deleted', x.deleted_at is not null, 'removed', x.redacted_at is not null,
        'earlier', case when mgr and x.redacted_at is null then
                     (select jsonb_agg(jsonb_build_object('action', r.action, 'text', r.body, 'at', r.at) order by r.at)
                        from public.message_revisions r where r.message_id = x.id and r.body is not null) end)
        order by x.created_at, x.id), '[]'::jsonb)
      from (select * from public.messages y where y.conversation_id = c.id and (p_before is null or y.created_at < p_before)
             order by y.created_at desc, y.id desc limit least(greatest(coalesce(p_limit, 50), 1), 200)) x),
    'reads', (select coalesce(jsonb_agg(jsonb_build_object('user', cr.user_id, 'at', cr.last_read_at)), '[]'::jsonb)
                from public.conversation_reads cr where cr.conversation_id = c.id and cr.user_id <> me and cr.last_read_at > '-infinity'
                 and private.msg_is_member(c.id, cr.user_id)));
end $$;

-- 0029 msg_conversations + 'company' (company chats come back with project null).
create or replace function public.msg_conversations(p_company uuid, p_project uuid default null, p_all boolean default false)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', c.id, 'project', c.project_id, 'company', c.company_id, 'kind', c.kind, 'title', c.title, 'topic', c.topic, 'access', a.acc,
      'others', case when c.kind = 'everyone' then null else
                 (select jsonb_agg(private.msg_name(c.project_id, u)) from private.msg_readers(c.id) u where u <> (select auth.uid())) end,
      'last', (select jsonb_build_object('name', x.author_name, 'at', x.created_at,
                                         'text', case when x.deleted_at is null and x.redacted_at is null then left(x.body, 120) else '' end,
                                         'files', cardinality(x.files))
                 from public.messages x where x.conversation_id = c.id order by x.created_at desc, x.id desc limit 1),
      'unread', case when a.acc = 'member' then
                  (select count(*) from public.messages x where x.conversation_id = c.id and x.author_id is distinct from (select auth.uid())
                     and x.created_at > coalesce((select cr.last_read_at from public.conversation_reads cr where cr.conversation_id = c.id and cr.user_id = (select auth.uid())), '-infinity'))
                else 0 end,
      'muted', exists (select 1 from public.conversation_reads cr where cr.conversation_id = c.id and cr.user_id = (select auth.uid()) and cr.muted_until > now()))
      order by coalesce(c.last_message_at, c.created_at) desc), '[]'::jsonb)
  from public.conversations c cross join lateral (select private.msg_access(c.id) acc) a
  where c.company_id = p_company and (p_project is null or c.project_id = p_project)
    and (a.acc = 'member' or (a.acc = 'oversight' and coalesce(p_all, false)))
$$;

-- 0029 msg_unread; company chats are counted under the key "company" (a project id otherwise).
create or replace function public.msg_unread(p_company uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_object_agg(t.k, t.n), '{}'::jsonb) from (
    select coalesce(c.project_id::text, 'company') k, count(*) n from public.conversations c join public.messages x on x.conversation_id = c.id
     where c.company_id = p_company and private.msg_is_member(c.id, (select auth.uid()))
       and x.author_id is distinct from (select auth.uid()) and x.deleted_at is null
       and x.created_at > coalesce((select cr.last_read_at from public.conversation_reads cr where cr.conversation_id = c.id and cr.user_id = (select auth.uid())), '-infinity')
       and not exists (select 1 from public.conversation_reads cr where cr.conversation_id = c.id and cr.user_id = (select auth.uid()) and cr.muted_until > now())
     group by 1) t
$$;

-- 0029 msg_add_people; in a company chat only our staff can be added.
create or replace function public.msg_add_people(p_conversation uuid, p_people uuid[])
returns void language plpgsql volatile security definer set search_path = '' as $$
declare me uuid := (select auth.uid()); c public.conversations; v uuid[]; u uuid;
begin
  select * into c from public.conversations where id = p_conversation;
  if c.id is null or c.kind <> 'group' or not private.msg_is_member(c.id, me) then raise exception 'Not allowed' using errcode = '42501'; end if;
  select coalesce(array_agg(distinct x), '{}') into v from unnest(coalesce(p_people, '{}')) x where x is not null;
  if cardinality(v) = 0 or exists (select 1 from unnest(v) x where private.msg_conv_kind(c.id, x) is null) then
    raise exception 'Everyone in a chat must be on this project' using errcode = '22023';
  end if;
  if (select count(*) from public.conversation_members where conversation_id = c.id) + cardinality(v) > 50 then
    raise exception 'A group has up to 50 people' using errcode = '22023';
  end if;
  if c.project_id is not null
     and not private.msg_mix_ok(c.project_id, v || array(select m.user_id from public.conversation_members m where m.conversation_id = c.id)) then
    raise exception 'Chats between subcontractors or clients need someone from our office in them (the office can change this per project)' using errcode = '42501';
  end if;
  foreach u in array v loop
    insert into public.conversation_members (conversation_id, user_id, company_id, added_by) values (c.id, u, c.company_id, me) on conflict do nothing;
  end loop;
end $$;

-- 0029 msg_redact; the office of the company for company chats (null-safe check: anyone else is refused).
create or replace function public.msg_redact(p_message uuid, p_reason text)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare me uuid := (select auth.uid()); x public.messages;
begin
  select * into x from public.messages where id = p_message;
  if x.id is null or private.msg_conv_kind(x.conversation_id, me) is distinct from 'manager' then raise exception 'Not allowed' using errcode = '42501'; end if;
  p_reason := btrim(coalesce(p_reason, ''));
  if char_length(p_reason) not between 1 and 200 or not private.no_c3(p_reason) then raise exception 'Say briefly why (up to 200 characters)' using errcode = '22023'; end if;
  update public.message_revisions set body = null where message_id = x.id;
  insert into public.message_revisions (message_id, company_id, action, body, files, by_user) values (x.id, x.company_id, 'redact', null, x.files, me);
  update public.messages set body = '', redacted_at = now(), redacted_by = me, redact_reason = p_reason where id = x.id;
  update public.message_files set redacted = true where message_id = x.id;
  update public.message_reports set handled_at = now(), handled_by = me where message_id = x.id and handled_at is null;
  insert into public.message_access_log (company_id, project_id, conversation_id, user_id, action) values (x.company_id, x.project_id, x.conversation_id, me, 'redact');
end $$;

-- 0029 msg_new_file; company chats have no mixing rule.
create or replace function public.msg_new_file(p_conversation uuid, p_name text, p_type text, p_size bigint, p_seconds int default null)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare me uuid := (select auth.uid()); c public.conversations; v text := encode(extensions.gen_random_bytes(16), 'hex');
begin
  select * into c from public.conversations where id = p_conversation;
  if c.id is null or not private.msg_is_member(c.id, me)
     or (c.kind <> 'everyone' and c.project_id is not null
         and not private.msg_mix_ok(c.project_id, array(select m.user_id from public.conversation_members m where m.conversation_id = c.id))) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if not private.msg_type_ok(p_type) then
    raise exception 'That kind of file can''t be sent. Use photos, PDFs, voice notes, videos, Office or text files.' using errcode = '22023';
  end if;
  if p_size is null or p_size not between 1 and 104857600 then raise exception 'Files can be up to 100 MB' using errcode = '22023'; end if;
  if p_seconds is not null and p_seconds not between 1 and 600 then raise exception 'Voice notes can be up to 10 minutes' using errcode = '22023'; end if;
  if (select count(*) from public.message_files where created_by = me and created_at > now() - interval '1 day') >= 200 then
    raise exception 'That''s a lot of files for one day' using errcode = '54000';
  end if;
  if (select count(*) from public.message_files where created_by = me and not stored) >= 20 then
    raise exception 'Some of your earlier uploads didn''t finish. Wait a minute and try again.' using errcode = '54000';
  end if;
  insert into public.message_files (id, company_id, project_id, conversation_id, name, content_type, size_bytes, seconds, created_by)
  values (v, c.company_id, c.project_id, c.id, left(coalesce(nullif(btrim(p_name), ''), 'file'), 255), p_type, p_size, p_seconds, me);
  return jsonb_build_object('id', v, 'path', c.company_id::text || '/' || c.id::text || '/' || v);
end $$;

-- The record of a company's company chats (owner/admin/office), same shape as msg_export (0029). Logged.
create or replace function public.msg_export_company(p_company uuid, p_conversation uuid default null)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare me uuid := (select auth.uid()); co public.companies;
begin
  select * into co from public.companies where id = p_company;
  if co.id is null or not private.is_manager(co.id) then raise exception 'Not allowed' using errcode = '42501'; end if;
  if p_conversation is not null and not exists (select 1 from public.conversations c where c.id = p_conversation and c.company_id = co.id and c.project_id is null) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  insert into public.message_access_log (company_id, project_id, conversation_id, user_id, action) values (co.id, null, p_conversation, me, 'export');
  return jsonb_build_object('project', jsonb_build_object('id', null, 'name', co.name, 'address', null), 'company', true,
    'exportedAt', now(), 'exportedBy', coalesce(private.msg_name(null, me), 'Member'),
    'conversations', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', c.id, 'kind', c.kind, 'title', c.title, 'topic', c.topic, 'createdAt', c.created_at,
        'members', (select coalesce(jsonb_agg(jsonb_build_object('name', private.msg_name(null, m.user_id), 'added', m.added_at)), '[]'::jsonb)
                      from public.conversation_members m where m.conversation_id = c.id),
        'reads', (select coalesce(jsonb_agg(jsonb_build_object('name', private.msg_name(null, cr.user_id), 'readUpTo', cr.last_read_at)), '[]'::jsonb)
                    from public.conversation_reads cr where cr.conversation_id = c.id and cr.last_read_at > '-infinity'),
        'messages', (select coalesce(jsonb_agg(jsonb_build_object(
            'id', x.id, 'at', x.created_at, 'by', x.author_name, 'kind', x.kind, 'text', x.body, 'link', x.link, 'replyTo', x.reply_to,
            'files', (select coalesce(jsonb_agg(jsonb_build_object('id', f.id, 'name', f.name, 'type', f.content_type, 'size', f.size_bytes, 'removed', f.redacted)), '[]'::jsonb)
                        from public.message_files f where f.id = any (x.files)),
            'editedAt', x.edited_at, 'deletedAt', x.deleted_at,
            'removedAt', x.redacted_at, 'removedBy', case when x.redacted_by is not null then private.msg_name(null, x.redacted_by) end, 'removedWhy', x.redact_reason,
            'earlier', (select coalesce(jsonb_agg(jsonb_build_object('action', r.action, 'text', r.body, 'at', r.at) order by r.at), '[]'::jsonb)
                          from public.message_revisions r where r.message_id = x.id),
            'prevHash', x.prev_hash, 'hash', x.hash) order by x.created_at, x.id), '[]'::jsonb)
          from public.messages x where x.conversation_id = c.id)) order by c.created_at), '[]'::jsonb)
      from public.conversations c where c.company_id = co.id and c.project_id is null and (p_conversation is null or c.id = p_conversation)));
end $$;

-- The oversight page for company chats (owner/admin/office): access log and open reports, as msg_oversight (0029).
create or replace function public.msg_oversight_company(p_company uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if p_company is null or not private.is_manager(p_company) then raise exception 'Not allowed' using errcode = '42501'; end if;
  return jsonb_build_object(
    'log', (select coalesce(jsonb_agg(jsonb_build_object('at', l.at, 'action', l.action, 'by', coalesce(private.msg_name(null, l.user_id), 'Former member'),
                                                        'conversation', l.conversation_id,
                                                        'title', (select c.title from public.conversations c where c.id = l.conversation_id))
                                     order by l.at desc), '[]'::jsonb)
              from (select * from public.message_access_log x where x.company_id = p_company and x.project_id is null order by x.at desc limit 500) l),
    'reports', (select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'at', r.created_at, 'reason', r.reason, 'message', r.message_id,
                                                            'conversation', x.conversation_id, 'by', coalesce(private.msg_name(null, r.reported_by), 'Former member'),
                                                            'author', x.author_name) order by r.created_at desc), '[]'::jsonb)
                  from public.message_reports r join public.messages x on x.id = r.message_id
                 where x.company_id = p_company and x.project_id is null and r.handled_at is null));
end $$;

-- 0029 private.msg_push_claim; a company chat's push is titled with the company name (a job chat's with the project's).
create or replace function private.msg_push_claim(at timestamptz)
returns table (user_id uuid, endpoint text, p256dh text, auth text, conversation_id uuid, project_id uuid, title text, body text, lang text)
language plpgsql volatile security definer set search_path = '' as $$
begin
  -- retention: sent notices are kept 30 days; unfinished uploads 1 day
  delete from public.message_notifications n where n.sent_at < at - interval '30 days';
  delete from public.message_files f where not f.stored and f.created_at < at - interval '1 day';
  -- read meanwhile, or no longer in the chat: nothing to send
  update public.message_notifications n set sent_at = at
   where n.sent_at is null and n.created_at <= at - interval '20 seconds'
     and (exists (select 1 from public.conversation_reads cr join public.messages x on x.id = n.message_id
                   where cr.conversation_id = n.conversation_id and cr.user_id = n.user_id and cr.last_read_at >= x.created_at)
          or not private.msg_is_member(n.conversation_id, n.user_id)
          or exists (select 1 from public.messages x where x.id = n.message_id and (x.deleted_at is not null or x.redacted_at is not null)));
  return query
  with due as (
    update public.message_notifications n set sent_at = at
     where n.sent_at is null and n.created_at <= at - interval '20 seconds'
    returning n.user_id, n.conversation_id, n.message_id, n.reason
  ), grp as (
    select d.user_id, d.conversation_id, count(*) n, (array_agg(d.message_id order by x.created_at desc))[1] last_msg
      from due d join public.messages x on x.id = d.message_id group by d.user_id, d.conversation_id
  ), used as (
    update public.push_subscriptions s set last_used_at = at where s.user_id in (select g.user_id from grp g) returning s.*
  )
  select g.user_id, u.endpoint, u.p256dh, u.auth, c.id, c.project_id,
         left(coalesce(c.title, pj.name, co.name), 80),
         left(case when coalesce(up.prefs->>'msgPreview', 'on') = 'off' or g.n > 1 then
                     g.n || case when coalesce(pr.lang, 'es') = 'es' then case when g.n = 1 then ' mensaje nuevo' else ' mensajes nuevos' end
                                 else case when g.n = 1 then ' new message' else ' new messages' end end
                   else x.author_name || ': ' || coalesce(nullif(x.body, ''), case when coalesce(pr.lang, 'es') = 'es' then '(archivo)' else '(file)' end) end, 200),
         coalesce(pr.lang, 'es')
    from grp g join used u on u.user_id = g.user_id
    join public.conversations c on c.id = g.conversation_id
    join public.companies co on co.id = c.company_id
    left join public.projects pj on pj.id = c.project_id
    join public.messages x on x.id = g.last_msg
    left join public.profiles pr on pr.id = g.user_id left join public.user_preferences up on up.user_id = g.user_id;
end $$;

-- ======================================================================= 3. subcontractors in New chat (managers)
-- EAS Framing is our payroll crew (owner rule): never listed as a sub, by its name or any other name it has.
create or replace function private.msg_sub_is_eas(d jsonb)
returns boolean language sql immutable set search_path = '' as $$
  select private.is_payroll_crew(d->>'name') or lower(btrim(coalesce(d->>'name', ''))) ~ '^eas($|[^a-z])'
      or exists (select 1 from jsonb_array_elements_text(case when jsonb_typeof(d->'aliases') = 'array' then d->'aliases' else '[]'::jsonb end) a
                  where private.is_payroll_crew(a) or lower(btrim(a)) ~ '^eas($|[^a-z])')
$$;
revoke all on function private.msg_sub_is_eas(jsonb) from public, anon, authenticated;

-- Every subcontractor in the company's Hub list (subs/*, group "sub"), with what the invite form needs (name, trade,
-- business emails, the contact person, the open projects it is linked to) and where it stands: 'active' (someone of
-- that sub already accepted: they are in the normal people list), 'pending' (an invite not accepted yet, with its
-- expiry) or 'none'. Owner/admin/office only: field staff, guests and other companies get "Not allowed".
create or replace function public.msg_subs(p_company uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if p_company is null or not private.is_manager(p_company) then raise exception 'Not allowed' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(s.j order by lower(s.j->>'name')) from (
    select jsonb_build_object(
      'id', d.doc_id, 'name', left(btrim(d.data->>'name'), 120), 'trade', nullif(left(btrim(coalesce(d.data->>'trade', '')), 80), ''),
      'emails', to_jsonb(e.emails), 'contact', nullif(left(btrim(coalesce(d.data#>>'{contacts,0,name}', '')), 120), ''),
      'projects', (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name) order by p.name), '[]'::jsonb)
                     from public.projects p where p.company_id = p_company and p.status <> 'closed' and p.hub_ref is not null
                      and jsonb_typeof(d.data->'projects') = 'array' and d.data->'projects' ? p.hub_ref),
      'status', case when st.active then 'active' when st.expires is not null then 'pending' else 'none' end,
      'expires', case when not st.active then st.expires end) j
    from public.hub_docs d
    cross join lateral (
      select array(select distinct lower(btrim(x->>'address')) from jsonb_array_elements(case when jsonb_typeof(d.data->'emails') = 'array' then d.data->'emails' else '[]'::jsonb end) x
                    where jsonb_typeof(x) = 'object' and char_length(btrim(coalesce(x->>'address', ''))) <= 254
                      and lower(btrim(x->>'address')) ~ '^[a-z0-9._%+-]{1,64}@[a-z0-9-]{1,63}(\.[a-z0-9-]{1,63})*\.[a-z]{2,24}$'
                    limit 6) emails,
             array(select lower(btrim(n)) from (select d.data->>'name' n union all
                     select jsonb_array_elements_text(case when jsonb_typeof(d.data->'aliases') = 'array' then d.data->'aliases' else '[]'::jsonb end)) y
                    where btrim(coalesce(n, '')) <> '') names) e
    cross join lateral (
      select exists (select 1 from public.project_guests g join public.profiles pr on pr.id = g.user_id
                      where g.company_id = p_company and g.role = 'sub'
                        and (lower(btrim(coalesce(g.org_name, ''))) = any (e.names) or lower(pr.email) = any (e.emails))) active,
             (select max(i.expires_at) from public.invitations i
               where i.company_id = p_company and i.guest_role = 'sub' and i.accepted_at is null and i.expires_at > now()
                 and (lower(btrim(coalesce(i.org_name, ''))) = any (e.names) or i.email = any (e.emails))) expires) st
    where d.company_id = p_company and d.parent = 'subs' and d.data->>'group' = 'sub'
      and btrim(coalesce(d.data->>'name', '')) <> '' and not private.msg_sub_is_eas(d.data)) s), '[]'::jsonb);
end $$;

-- Staff invites not accepted yet (owner/admin/office), so New chat can say why someone isn't there yet.
create or replace function public.msg_pending_invites(p_company uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if p_company is null or not private.is_manager(p_company) then raise exception 'Not allowed' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'name', i.full_name, 'email', i.email, 'role', i.role, 'expires', i.expires_at)
                                    order by lower(coalesce(i.full_name, i.email)))
                     from public.invitations i
                    where i.company_id = p_company and i.role is not null and i.accepted_at is null and i.expires_at > now()), '[]'::jsonb);
end $$;

-- ======================================================================= grants
revoke all on function private.msg_ckind(uuid, uuid), private.msg_conv_kind(uuid, uuid), private.msg_is_member(uuid, uuid),
  private.msg_push_claim(timestamptz) from public, anon, authenticated;
revoke all on function private.msg_access(uuid), private.msg_object_ok(text) from public, anon;
grant execute on function private.msg_access(uuid), private.msg_object_ok(text) to authenticated;   -- realtime and storage rules

revoke all on function public.msg_people_company(uuid), public.msg_start(uuid, text, uuid[], text, jsonb, uuid),
  public.msg_send(uuid, text, text[], jsonb, uuid[], uuid, text), public.msg_open(uuid, timestamptz, int),
  public.msg_conversations(uuid, uuid, boolean), public.msg_unread(uuid), public.msg_add_people(uuid, uuid[]),
  public.msg_redact(uuid, text), public.msg_new_file(uuid, text, text, bigint, int), public.msg_export_company(uuid, uuid),
  public.msg_oversight_company(uuid), public.msg_subs(uuid), public.msg_pending_invites(uuid)
  from public, anon, authenticated;
grant execute on function public.msg_people_company(uuid), public.msg_start(uuid, text, uuid[], text, jsonb, uuid),
  public.msg_send(uuid, text, text[], jsonb, uuid[], uuid, text), public.msg_open(uuid, timestamptz, int),
  public.msg_conversations(uuid, uuid, boolean), public.msg_unread(uuid), public.msg_add_people(uuid, uuid[]),
  public.msg_redact(uuid, text), public.msg_new_file(uuid, text, text, bigint, int), public.msg_export_company(uuid, uuid),
  public.msg_oversight_company(uuid), public.msg_subs(uuid), public.msg_pending_invites(uuid)
  to authenticated;
