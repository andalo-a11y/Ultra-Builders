-- 0029: Messages and plan markup (owner requests 2026-12-09; plan docs/plans/messaging-and-plan-markup.md).
-- APPROVED by the owner 2026-12-09 ("approve all"), with these answers to the plan's §13:
--   1. The client is in "Everyone on <project>" only when the office switches it on for that project; otherwise the
--      client has their own chat (with the office).
--   2. Owner, admin AND office may read every chat on their projects (for disputes). Each opening is logged
--      (message_access_log) and everyone is told the first time they open Messages (shown by the page).
--   3. Deleted messages: hidden in the chat; a copy stays that only owner/admin/office (in the chat, msg_open "earlier")
--      and the export can see. The office's "Remove" (msg_redact) truly erases.
--   4. Subs and architects may ask a markup as an RFI even if their portal hides the RFIs tab (it arrives as
--      "Submitted"; answers come back in Messages). Clients need RFIs in their portal (owner decision 2026-12-07 #4).
--   5. Lock-screen previews show the message text by default; each person can turn previews off (user_preferences
--      prefs.msgPreview = "off", read by msg_push_claim).
--   Earlier (2026-12-07): sub-to-sub chat off by default, on per project; edit/delete own message for 15 minutes; push
--   and in-app for everyone, email digest opt-in (not built yet).
--
-- 1. Messages, like WhatsApp, per project: "Everyone on <project>", group chats and 1:1 chats between the people on a
--    project (our staff on it, and its clients, architect and subs). Text, photos, files and voice notes, replies,
--    @mentions, read receipts, unread counts, mute, and a link from a message to an RFI, punch item or plan markup.
-- 2. Plan sheets: the pages of a plan set (a PDF on a Hub document) are indexed once (sheet number, title, size, a
--    thumbnail and a phone-size preview picture, made in the uploader's browser with pdf.js).
-- 3. Markups on a sheet (circle/cloud, arrow, pen, text, highlight), kept as shapes in page coordinates (0..1). A
--    markup can become an RFI in the Hub's RFIs tab (with the marked-up picture and the sheet/page) or be sent to chosen
--    people as a message.
--
-- Who sees what (the database is the wall; screens only hide):
--   * Everything is per project. Only people ON the project take part: owner/admin/office (all projects), field staff
--     assigned to it, and its guests (client, architect, subs: project_guests, filled by Portals 0024).
--   * A guest sees only conversations they are in. "Everyone" leaves clients out unless the office turns them in.
--   * Guest-to-guest chats (no staff member in it, people from two outside companies) need the project's switch, which
--     is off by default (owner decision 2026-12-07 #3).
--   * Owner/admin/office can open any conversation on their projects (oversight, for disputes); every time one opens a
--     conversation they are not in, it is logged. They can't post into someone else's 1:1.
--   * Other companies, signed-out visitors and people no longer on the project: nothing.
--   * No direct table access at all: every read and write goes through the functions below (security definer, pinned
--     search_path). Realtime carries only ids ("something new in conversation X"); the content is read through msg_open.
-- Records for claims: messages are never really deleted by their author. Edit/delete is allowed for 15 minutes
-- (owner decision 2026-12-07), the earlier text is kept in message_revisions (managers and the export only), and every
-- message carries a SHA-256 hash chained to the one before it, so an export can show nothing was changed afterwards.
-- The one true removal is a manager's "Remove" (redact) for things that must not be kept (bank or tax numbers, etc.).
-- C3 (bank, card, routing, SSN/EIN numbers) is refused in message text, markup notes and markup text (private.no_c3).

-- ======================================================================= helpers
-- Who someone is on a project: 'manager' (owner/admin/office of its company), 'field' (assigned), 'client',
-- 'architect', 'sub', or null (not on it). Works for any user, so it can check the people being added to a chat.
create or replace function private.msg_kind(pid uuid, uid uuid)
returns text language sql stable security definer set search_path = '' as $$
  select case
    when uid is null then null
    when exists (select 1 from public.projects p join public.company_members m on m.company_id = p.company_id
                  where p.id = pid and m.user_id = uid and m.role in ('owner', 'admin', 'office')) then 'manager'
    when exists (select 1 from public.projects p join public.company_members m on m.company_id = p.company_id and m.user_id = uid
                  join public.project_assignments a on a.project_id = p.id and a.user_id = uid
                  where p.id = pid and m.role = 'field') then 'field'
    else (select g.role::text from public.project_guests g join public.projects p on p.id = g.project_id and p.company_id = g.company_id
           where g.project_id = pid and g.user_id = uid) end
$$;

-- Which "side" someone is on: our staff, one sub company, or (client / architect) themselves.
create or replace function private.msg_side(pid uuid, uid uuid)
returns text language sql stable security definer set search_path = '' as $$
  select case when private.msg_kind(pid, uid) in ('manager', 'field') then 'staff'
              else (select case when g.role = 'sub' then 'sub:' || lower(btrim(coalesce(g.org_name, ''))) else 'u:' || uid::text end
                      from public.project_guests g where g.project_id = pid and g.user_id = uid) end
$$;

-- The name others see: their name, plus the sub's company ("Sam (Peak Plumbing)"). Never an email address.
create or replace function private.msg_name(pid uuid, uid uuid)
returns text language sql stable security definer set search_path = '' as $$
  select left(coalesce(nullif(btrim(pr.full_name), ''), 'Member')
              || coalesce(' (' || nullif(btrim(g.org_name), '') || ')', ''), 160)
    from public.profiles pr left join public.project_guests g on g.project_id = pid and g.user_id = pr.id
   where pr.id = uid
$$;

-- Allowed attachment types for messages: photos, PDFs, voice notes, short videos, Office and text files.
-- Never HTML, SVG or scripts.
create or replace function private.msg_type_ok(p_type text)
returns boolean language sql immutable set search_path = '' as $$
  select coalesce(p_type ~ '^(image/(jpeg|png|webp|gif|heic|heif)|application/(pdf|msword|vnd\.ms-excel|vnd\.openxmlformats-officedocument\.(wordprocessingml\.document|spreadsheetml\.sheet))|audio/(mp4|mpeg|aac|webm|ogg|x-m4a)|video/(mp4|quicktime)|text/(csv|plain))$', false)
$$;

-- A link from a message (or a conversation's topic) to something in the project: {"type":"rfi|punch|markup|sheet",
-- "ref":"<id>"}. Ids only (never a URL), so a link can't point anywhere else; the reader opens it with their own rights.
create or replace function private.msg_link_ok(j jsonb)
returns boolean language sql immutable set search_path = '' as $$
  select j is null or (jsonb_typeof(j) = 'object'
     and (select count(*) from jsonb_object_keys(j)) = 2
     and j->>'type' in ('rfi', 'punch', 'markup', 'sheet')
     and coalesce(j->>'ref', '') ~ '^[A-Za-z0-9_.~:@+-]{1,200}$')
$$;

-- ======================================================================= tables
-- Per-project switches (owner/admin/office).
create table public.message_settings (
  project_id          uuid primary key references public.projects (id) on delete cascade,
  company_id          uuid not null references public.companies (id) on delete cascade,
  guest_to_guest      boolean not null default false,   -- subs/clients/architect may chat without our staff in it
  clients_in_everyone boolean not null default false,   -- the client is in "Everyone on <project>"
  everyone_staff_only boolean not null default false,   -- "Everyone" is announcements: only our staff post
  updated_by          uuid references auth.users (id) on delete set null,
  updated_at          timestamptz not null default now()
);

create table public.conversations (
  id              uuid primary key default gen_random_uuid(),
  company_id      uuid not null references public.companies (id) on delete cascade,
  project_id      uuid not null references public.projects (id) on delete cascade,
  kind            text not null check (kind in ('everyone', 'group', 'direct')),
  title           text check (title is null or char_length(btrim(title)) between 1 and 80),
  dm_key          text check (dm_key is null or dm_key ~ '^[0-9a-f-]{36}:[0-9a-f-]{36}$'),
  topic           jsonb check (private.msg_link_ok(topic)),
  created_by      uuid references auth.users (id) on delete set null,
  created_at      timestamptz not null default now(),
  last_message_at timestamptz,
  check ((kind = 'direct') = (dm_key is not null)),
  check (kind <> 'group' or title is not null)
);
create unique index conversations_everyone on public.conversations (project_id) where kind = 'everyone';
create unique index conversations_direct on public.conversations (project_id, dm_key) where kind = 'direct';
create index conversations_project on public.conversations (project_id, last_message_at desc);
create index conversations_company on public.conversations (company_id);

-- Members of group and 1:1 chats ("Everyone" has no rows: it is whoever is on the project).
create table public.conversation_members (
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  user_id         uuid not null references auth.users (id) on delete cascade,
  company_id      uuid not null references public.companies (id) on delete cascade,
  added_by        uuid references auth.users (id) on delete set null,
  added_at        timestamptz not null default now(),
  primary key (conversation_id, user_id)
);
create index conversation_members_user on public.conversation_members (user_id);

-- Read receipts and mute, per person per conversation (any kind).
create table public.conversation_reads (
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  user_id         uuid not null references auth.users (id) on delete cascade,
  company_id      uuid not null references public.companies (id) on delete cascade,
  last_read_at    timestamptz not null default '-infinity',
  muted_until     timestamptz,
  primary key (conversation_id, user_id)
);

create table public.messages (
  id              uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  company_id      uuid not null references public.companies (id) on delete cascade,
  project_id      uuid not null references public.projects (id) on delete cascade,
  author_id       uuid references auth.users (id) on delete set null,
  author_name     text not null check (char_length(author_name) between 1 and 160),   -- as shown when sent
  kind            text not null default 'text' check (kind in ('text', 'system')),
  body            text not null default '' check (char_length(body) <= 4000),
  files           text[] not null default '{}' check (cardinality(files) <= 10),
  link            jsonb check (private.msg_link_ok(link)),
  mentions        uuid[] not null default '{}' check (cardinality(mentions) <= 20),
  reply_to        uuid references public.messages (id) on delete set null,
  client_key      text check (client_key is null or client_key ~ '^[A-Za-z0-9_-]{8,64}$'),   -- the phone's outbox id (retries never double-send)
  created_at      timestamptz not null default now(),
  edited_at       timestamptz,
  deleted_at      timestamptz,
  redacted_at     timestamptz,
  redacted_by     uuid references auth.users (id) on delete set null,
  redact_reason   text check (redact_reason is null or char_length(redact_reason) <= 200),
  prev_hash       text check (prev_hash is null or prev_hash ~ '^[0-9a-f]{64}$'),
  hash            text not null check (hash ~ '^[0-9a-f]{64}$'),
  unique (author_id, client_key)
);
create index messages_conversation on public.messages (conversation_id, created_at desc);
create index messages_project on public.messages (company_id, project_id, created_at);

-- Earlier text of an edited or deleted message (managers and the export only). Redact wipes these too.
create table public.message_revisions (
  id         bigint generated always as identity primary key,
  message_id uuid not null references public.messages (id) on delete cascade,
  company_id uuid not null references public.companies (id) on delete cascade,
  action     text not null check (action in ('edit', 'delete', 'redact')),
  body       text check (body is null or char_length(body) <= 4000),
  files      text[] not null default '{}',
  by_user    uuid references auth.users (id) on delete set null,
  at         timestamptz not null default now()
);
create index message_revisions_message on public.message_revisions (message_id);

-- Attachments: private bucket message-files, object "<company>/<conversation>/<id>".
create table public.message_files (
  id              text primary key check (id ~ '^[0-9a-f]{32}$'),
  company_id      uuid not null references public.companies (id) on delete cascade,
  project_id      uuid not null references public.projects (id) on delete cascade,
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  message_id      uuid references public.messages (id) on delete set null,
  name            text not null check (char_length(name) between 1 and 255),
  content_type    text not null check (private.msg_type_ok(content_type)),
  size_bytes      bigint not null check (size_bytes between 1 and 104857600),   -- 100 MB
  seconds         int check (seconds is null or seconds between 1 and 600),       -- voice notes: up to 10 minutes
  created_by      uuid references auth.users (id) on delete set null,
  created_at      timestamptz not null default now(),
  stored          boolean not null default false,
  redacted        boolean not null default false
);
create index message_files_conversation on public.message_files (conversation_id);
create index message_files_creator on public.message_files (created_by, created_at);

-- Push outbox: one row per person to tell. Written and read only by the database and the sender (service role).
create table public.message_notifications (
  id              bigint generated always as identity primary key,
  company_id      uuid not null references public.companies (id) on delete cascade,
  user_id         uuid not null references auth.users (id) on delete cascade,
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  message_id      uuid not null references public.messages (id) on delete cascade,
  reason          text not null check (reason in ('message', 'mention')),
  created_at      timestamptz not null default now(),
  sent_at         timestamptz
);
create index message_notifications_due on public.message_notifications (created_at) where sent_at is null;

-- "Report" on a message (anyone who can read it) and who handled it.
create table public.message_reports (
  id          uuid primary key default gen_random_uuid(),
  company_id  uuid not null references public.companies (id) on delete cascade,
  message_id  uuid not null references public.messages (id) on delete cascade,
  reported_by uuid references auth.users (id) on delete set null,
  reason      text not null check (char_length(reason) between 1 and 500),
  created_at  timestamptz not null default now(),
  handled_at  timestamptz,
  handled_by  uuid references auth.users (id) on delete set null
);

-- Manager looked at a conversation they are not in, or exported messages (append-only, written by the functions).
create table public.message_access_log (
  id              bigint generated always as identity primary key,
  company_id      uuid not null references public.companies (id) on delete cascade,
  project_id      uuid not null references public.projects (id) on delete cascade,
  conversation_id uuid references public.conversations (id) on delete set null,
  user_id         uuid references auth.users (id) on delete set null,
  action          text not null check (action in ('open', 'export', 'redact')),
  at              timestamptz not null default now()
);
create index message_access_log_company on public.message_access_log (company_id, at desc);

-- Plan sheets: one row per page of a plan-set PDF that sits on a Hub document (projects/<ref>/documents/<doc_id>).
create table public.plan_sheets (
  id         uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  project_id uuid not null references public.projects (id) on delete cascade,
  doc_id     text not null check (doc_id ~ '^[A-Za-z0-9_.~:@+-]{1,200}$'),
  file_id    text not null check (file_id ~ '^[0-9a-f]{32}$'),
  page       int not null check (page between 1 and 5000),
  sheet_no   text check (sheet_no is null or char_length(btrim(sheet_no)) between 1 and 24),
  title      text check (title is null or char_length(title) <= 160),
  width      real not null check (width between 1 and 100000),    -- PDF points
  height     real not null check (height between 1 and 100000),
  rotation   int not null default 0 check (rotation in (0, 90, 180, 270)),
  thumb_id   text check (thumb_id is null or thumb_id ~ '^[0-9a-f]{32}$'),     -- ~400 px picture (hub_files)
  preview_id text check (preview_id is null or preview_id ~ '^[0-9a-f]{32}$'), -- ~2400 px picture (hub_files)
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (company_id, file_id, page)
);
create index plan_sheets_doc on public.plan_sheets (project_id, doc_id);

-- Shapes on a markup: [{t, p:[[x,y],...], c:"#rrggbb", w, s:"text"}], x/y as a share of the page (0..1).
create or replace function private.markup_shapes_ok(j jsonb)
returns boolean language plpgsql immutable set search_path = '' as $$
declare sh jsonb; pt jsonb; k text;
begin
  if j is null or jsonb_typeof(j) <> 'array' or jsonb_array_length(j) not between 1 and 200 or pg_column_size(j) > 262144 then return false; end if;
  for sh in select value from jsonb_array_elements(j) loop
    if jsonb_typeof(sh) <> 'object' then return false; end if;
    for k in select jsonb_object_keys(sh) loop
      if k not in ('t', 'p', 'c', 'w', 's') then return false; end if;
    end loop;
    if coalesce(sh->>'t', '') not in ('pen', 'line', 'arrow', 'rect', 'ellipse', 'cloud', 'text', 'highlight') then return false; end if;
    if jsonb_typeof(sh->'p') <> 'array' or jsonb_array_length(sh->'p') not between 1 and 2000 then return false; end if;
    for pt in select value from jsonb_array_elements(sh->'p') loop
      if jsonb_typeof(pt) <> 'array' or jsonb_array_length(pt) <> 2
         or jsonb_typeof(pt->0) <> 'number' or jsonb_typeof(pt->1) <> 'number'
         or (pt->>0)::numeric not between -0.05 and 1.05 or (pt->>1)::numeric not between -0.05 and 1.05 then return false; end if;
    end loop;
    if sh ? 'c' and coalesce(sh->>'c', '') !~ '^#[0-9a-fA-F]{6}$' then return false; end if;
    if sh ? 'w' and (jsonb_typeof(sh->'w') <> 'number' or (sh->>'w')::numeric not between 0.5 and 40) then return false; end if;
    if sh ? 's' and (jsonb_typeof(sh->'s') <> 'string' or char_length(sh->>'s') > 500 or not private.no_c3(sh->>'s')) then return false; end if;
    if sh->>'t' = 'text' and coalesce(btrim(sh->>'s'), '') = '' then return false; end if;
  end loop;
  return true;
end $$;

create table public.plan_markups (
  id          uuid primary key default gen_random_uuid(),
  company_id  uuid not null references public.companies (id) on delete cascade,
  project_id  uuid not null references public.projects (id) on delete cascade,
  sheet_id    uuid not null references public.plan_sheets (id) on delete cascade,
  author_id   uuid references auth.users (id) on delete set null,
  author_name text not null check (char_length(author_name) between 1 and 160),
  shapes      jsonb not null check (private.markup_shapes_ok(shapes)),
  note        text not null default '' check (char_length(note) <= 2000),
  -- mine: only the author; team: + our staff on the project; published: + everyone who can see the sheet (staff only)
  scope       text not null default 'mine' check (scope in ('mine', 'team', 'published')),
  snapshot_id text check (snapshot_id is null or snapshot_id ~ '^[0-9a-f]{32}$'),   -- the marked-up picture (hub_files)
  rfi_doc     text check (rfi_doc is null or rfi_doc ~ '^[A-Za-z0-9_.~:@+-]{1,200}$'),  -- once it became an RFI
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index plan_markups_sheet on public.plan_markups (sheet_id);
create index plan_markups_author on public.plan_markups (project_id, author_id);

-- No direct access to any of these tables: reads and writes only through the functions below.
alter table public.message_settings      enable row level security;
alter table public.conversations         enable row level security;
alter table public.conversation_members  enable row level security;
alter table public.conversation_reads    enable row level security;
alter table public.messages              enable row level security;
alter table public.message_revisions     enable row level security;
alter table public.message_files         enable row level security;
alter table public.message_notifications enable row level security;
alter table public.message_reports       enable row level security;
alter table public.message_access_log    enable row level security;
alter table public.plan_sheets           enable row level security;
alter table public.plan_markups          enable row level security;
revoke all on public.message_settings, public.conversations, public.conversation_members, public.conversation_reads,
  public.messages, public.message_revisions, public.message_files, public.message_notifications, public.message_reports,
  public.message_access_log, public.plan_sheets, public.plan_markups from public, anon, authenticated;
-- an explicit "no" on each (the functions below are the only way in)
create policy "no direct access" on public.message_settings for select to authenticated using (false);
create policy "no direct access" on public.conversations for select to authenticated using (false);
create policy "no direct access" on public.conversation_members for select to authenticated using (false);
create policy "no direct access" on public.conversation_reads for select to authenticated using (false);
create policy "no direct access" on public.messages for select to authenticated using (false);
create policy "no direct access" on public.message_revisions for select to authenticated using (false);
create policy "no direct access" on public.message_files for select to authenticated using (false);
create policy "no direct access" on public.message_notifications for select to authenticated using (false);
create policy "no direct access" on public.message_reports for select to authenticated using (false);
create policy "no direct access" on public.message_access_log for select to authenticated using (false);
create policy "no direct access" on public.plan_sheets for select to authenticated using (false);
create policy "no direct access" on public.plan_markups for select to authenticated using (false);

-- ======================================================================= access checks
-- Is this person in this conversation (not counting oversight)? Off the project = out of every chat on it.
create or replace function private.msg_is_member(cid uuid, uid uuid)
returns boolean language plpgsql stable security definer set search_path = '' as $$
declare c public.conversations; k text;
begin
  select * into c from public.conversations where id = cid;
  if c.id is null or uid is null then return false; end if;
  k := private.msg_kind(c.project_id, uid);
  if k is null then return false; end if;
  if c.kind = 'everyone' then
    return k <> 'client' or coalesce((select s.clients_in_everyone from public.message_settings s where s.project_id = c.project_id), false);
  end if;
  return exists (select 1 from public.conversation_members m where m.conversation_id = cid and m.user_id = uid);
end $$;

-- The signed-in person's access: 'member', 'oversight' (owner/admin/office of that company, not in it), or null.
create or replace function private.msg_access(cid uuid)
returns text language plpgsql stable security definer set search_path = '' as $$
declare me uuid := (select auth.uid()); pid uuid;
begin
  if me is null then return null; end if;
  if private.msg_is_member(cid, me) then return 'member'; end if;
  select project_id into pid from public.conversations where id = cid;
  if pid is not null and private.msg_kind(pid, me) = 'manager' then return 'oversight'; end if;
  return null;
end $$;

-- May these people be in one chat? Yes if one of them is our staff, or they are all one side (one sub company, or one
-- person), or the project's guest-to-guest switch is on.
create or replace function private.msg_mix_ok(pid uuid, people uuid[])
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from unnest(people) u where private.msg_kind(pid, u) in ('manager', 'field'))
      or (select count(distinct private.msg_side(pid, u)) from unnest(people) u) <= 1
      or coalesce((select s.guest_to_guest from public.message_settings s where s.project_id = pid), false)
$$;

-- Everyone who reads a conversation as a member right now (for notifications and read receipts).
create or replace function private.msg_readers(cid uuid)
returns setof uuid language plpgsql stable security definer set search_path = '' as $$
declare c public.conversations;
begin
  select * into c from public.conversations where id = cid;
  if c.id is null then return; end if;
  if c.kind = 'everyone' then
    return query
      select u from (
        select m.user_id u from public.company_members m where m.company_id = c.company_id and m.role in ('owner', 'admin', 'office')
        union select a.user_id from public.project_assignments a join public.company_members m on m.company_id = a.company_id and m.user_id = a.user_id
                where a.project_id = c.project_id and m.role = 'field'
        union select g.user_id from public.project_guests g where g.project_id = c.project_id and g.company_id = c.company_id) x
      where private.msg_is_member(cid, u);
  else
    return query select m.user_id from public.conversation_members m where m.conversation_id = cid and private.msg_is_member(cid, m.user_id);
  end if;
end $$;

-- Plan sheets: our staff on the project, or a guest of the project who can open the plan PDF through their portal.
create or replace function private.plan_sheet_visible(s public.plan_sheets)
returns boolean language sql stable security definer set search_path = '' as $$
  select private.is_project_staff(s.company_id, s.project_id)
      or (exists (select 1 from public.project_guests g where g.project_id = s.project_id and g.user_id = (select auth.uid()))
          and private.hub_guest_file_ok(s.company_id, s.file_id))
$$;

-- Markups: the author; our staff on the project once shared with the team, published or turned into an RFI;
-- people who can see the sheet once published; members of a conversation it was sent into.
create or replace function private.markup_visible(m public.plan_markups)
returns boolean language sql stable security definer set search_path = '' as $$
  select m.author_id = (select auth.uid())
      or (private.is_project_staff(m.company_id, m.project_id) and (m.scope in ('team', 'published') or m.rfi_doc is not null))
      or (m.scope = 'published' and exists (select 1 from public.plan_sheets s where s.id = m.sheet_id and private.plan_sheet_visible(s)))
      or exists (select 1 from public.messages x where x.project_id = m.project_id and x.link->>'type' = 'markup' and x.link->>'ref' = m.id::text
                   and x.deleted_at is null and x.redacted_at is null and private.msg_access(x.conversation_id) is not null)
$$;

-- A sheet picture or markup picture in hub-files that this person may open (for /_blob and the storage read rule).
create or replace function private.plan_file_ok(p_company uuid, p_file text)
returns boolean language sql stable security definer set search_path = '' as $$
  select p_file ~ '^[0-9a-f]{32}$' and (
       exists (select 1 from public.plan_sheets s where s.company_id = p_company and (s.thumb_id = p_file or s.preview_id = p_file)
                 and private.plan_sheet_visible(s))
    or exists (select 1 from public.plan_markups m where m.company_id = p_company and m.snapshot_id = p_file and private.markup_visible(m)))
$$;
create or replace function private.plan_object_ok(p_name text)
returns boolean language sql stable security definer set search_path = '' as $$
  select case when p_name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{32}$'
              then private.plan_file_ok(split_part(p_name, '/', 1)::uuid, split_part(p_name, '/', 2)) else false end
$$;

-- message-files objects: "<company>/<conversation>/<file>". Upload: the file I registered, not stored yet.
create or replace function private.msg_upload_ok(p_name text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.message_files f
                  where p_name = f.company_id::text || '/' || f.conversation_id::text || '/' || f.id
                    and f.created_by = (select auth.uid()) and not f.stored)
$$;
-- Read: a sent, not removed file of a conversation I can read; or my own upload before it is sent.
create or replace function private.msg_object_ok(p_name text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.message_files f left join public.messages x on x.id = f.message_id
                  where p_name = f.company_id::text || '/' || f.conversation_id::text || '/' || f.id
                    and not f.redacted and f.stored
                    and ((f.message_id is null and f.created_by = (select auth.uid()))
                         or (x.id is not null and x.redacted_at is null
                             and (x.deleted_at is null or private.msg_kind(x.project_id, (select auth.uid())) = 'manager')
                             and private.msg_access(f.conversation_id) is not null)))
$$;
-- Delete: owner/admin/office remove the object of a file they redacted.
create or replace function private.msg_object_removable(p_name text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.message_files f
                  where p_name = f.company_id::text || '/' || f.conversation_id::text || '/' || f.id
                    and f.redacted and private.is_manager(f.company_id))
$$;

-- ======================================================================= messages: what people call
-- Who I can start a chat with on this project.
create or replace function public.msg_people(p_project uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare me uuid := (select auth.uid()); k text := private.msg_kind(p_project, me); cid uuid;
begin
  if k is null then raise exception 'Not allowed' using errcode = '42501'; end if;
  select company_id into cid from public.projects where id = p_project;
  return coalesce((select jsonb_agg(jsonb_build_object('id', u, 'name', private.msg_name(p_project, u), 'kind', private.msg_kind(p_project, u))
                                   order by private.msg_kind(p_project, u) in ('manager', 'field') desc, private.msg_name(p_project, u))
    from (select m.user_id u from public.company_members m where m.company_id = cid and m.role in ('owner', 'admin', 'office')
          union select a.user_id from public.project_assignments a join public.company_members m on m.company_id = a.company_id and m.user_id = a.user_id
                  where a.project_id = p_project and m.role = 'field'
          union select g.user_id from public.project_guests g where g.project_id = p_project and g.company_id = cid) x
   where u <> me and private.msg_kind(p_project, u) is not null and private.msg_mix_ok(p_project, array[me, u])), '[]'::jsonb);
end $$;

-- "Everyone on <project>": its id (made on first use).
create or replace function public.msg_everyone(p_project uuid)
returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare me uuid := (select auth.uid()); k text := private.msg_kind(p_project, me); v uuid; cid uuid;
begin
  if k is null then raise exception 'Not allowed' using errcode = '42501'; end if;
  select company_id into cid from public.projects where id = p_project;
  select id into v from public.conversations where project_id = p_project and kind = 'everyone';
  if v is null then
    insert into public.conversations (company_id, project_id, kind, created_by) values (cid, p_project, 'everyone', me)
    on conflict (project_id) where kind = 'everyone' do nothing returning id into v;
    if v is null then select id into v from public.conversations where project_id = p_project and kind = 'everyone'; end if;
  end if;
  if not private.msg_is_member(v, me) then raise exception 'Not allowed' using errcode = '42501'; end if;
  return v;
end $$;

-- Start a 1:1 (p_kind 'direct', one other person; the same pair always gets the same chat) or a group (title, 1-49
-- others). p_topic links the chat to an RFI, punch item or markup.
create or replace function public.msg_start(p_project uuid, p_kind text, p_people uuid[], p_title text default null, p_topic jsonb default null)
returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare me uuid := (select auth.uid()); cid uuid; v uuid; others uuid[]; everyone uuid[]; key text;
begin
  if private.msg_kind(p_project, me) is null then raise exception 'Not allowed' using errcode = '42501'; end if;
  select company_id into cid from public.projects where id = p_project;
  select coalesce(array_agg(distinct u), '{}') into others from unnest(coalesce(p_people, '{}')) u where u is not null and u <> me;
  if exists (select 1 from unnest(others) u where private.msg_kind(p_project, u) is null) then
    raise exception 'Everyone in a chat must be on this project' using errcode = '22023';
  end if;
  everyone := others || me;
  if not private.msg_mix_ok(p_project, everyone) then
    raise exception 'Chats between subcontractors or clients need someone from our office in them (the office can change this per project)' using errcode = '42501';
  end if;
  if p_topic is not null and not private.msg_link_ok(p_topic) then raise exception 'Bad link' using errcode = '22023'; end if;
  if p_kind = 'direct' then
    if cardinality(others) <> 1 then raise exception 'A 1:1 chat is with one other person' using errcode = '22023'; end if;
    key := least(me::text, others[1]::text) || ':' || greatest(me::text, others[1]::text);
    select id into v from public.conversations where project_id = p_project and kind = 'direct' and dm_key = key;
    if v is null then
      insert into public.conversations (company_id, project_id, kind, dm_key, created_by) values (cid, p_project, 'direct', key, me)
      on conflict (project_id, dm_key) where kind = 'direct' do nothing returning id into v;
      if v is null then select id into v from public.conversations where project_id = p_project and kind = 'direct' and dm_key = key; end if;
      insert into public.conversation_members (conversation_id, user_id, company_id, added_by)
      select v, u, cid, me from unnest(everyone) u on conflict do nothing;
    end if;
    return v;
  elsif p_kind = 'group' then
    p_title := btrim(coalesce(p_title, ''));
    if char_length(p_title) not between 1 and 80 then raise exception 'Give the group a name (up to 80 characters)' using errcode = '22023'; end if;
    if not private.no_c3(p_title) then raise exception 'Please don''t put bank or tax numbers in a chat name' using errcode = '22023'; end if;
    if cardinality(others) not between (case when p_topic is null then 1 else 0 end) and 49 then
      raise exception 'A group has 2 to 50 people' using errcode = '22023';
    end if;
    if (select count(*) from public.conversations where project_id = p_project and created_by = me and created_at > now() - interval '1 day') >= 30 then
      raise exception 'That''s a lot of new chats for one day' using errcode = '54000';
    end if;
    insert into public.conversations (company_id, project_id, kind, title, topic, created_by) values (cid, p_project, 'group', p_title, p_topic, me)
    returning id into v;
    insert into public.conversation_members (conversation_id, user_id, company_id, added_by) select v, u, cid, me from unnest(everyone) u;
    return v;
  end if;
  raise exception 'Choose 1:1 or group' using errcode = '22023';
end $$;

-- Send a message. Idempotent on p_client_key (the phone's outbox may retry after a dropped connection).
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
  k := private.msg_kind(c.project_id, me);
  if acc = 'oversight' then
    if c.kind = 'direct' then raise exception 'This is a private chat between two people. Start your own chat with them.' using errcode = '42501'; end if;
    insert into public.conversation_members (conversation_id, user_id, company_id, added_by) values (c.id, me, c.company_id, me) on conflict do nothing;
  end if;
  -- a guest-only chat stops when the office switches guest-to-guest off (it stays readable)
  if c.kind <> 'everyone' and not private.msg_mix_ok(c.project_id, array(select m.user_id from public.conversation_members m where m.conversation_id = c.id)) then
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

-- The messages of one conversation, newest page first (p_before for older pages), plus who has read up to when.
-- Deleted and removed messages show as such, without their text or files. Owner/admin/office also get "earlier":
-- the text before an edit or delete (owner answer 2026-12-09 #3: hidden in the chat, a copy only the office sees).
create or replace function public.msg_open(p_conversation uuid, p_before timestamptz default null, p_limit int default 50)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare me uuid := (select auth.uid()); acc text := private.msg_access(p_conversation); c public.conversations; mgr boolean;
begin
  if acc is null then raise exception 'Not allowed' using errcode = '42501'; end if;
  select * into c from public.conversations where id = p_conversation;
  mgr := private.msg_kind(c.project_id, me) = 'manager';
  if acc = 'oversight' and not exists (select 1 from public.message_access_log l where l.conversation_id = c.id and l.user_id = me
                                         and l.action = 'open' and l.at > now() - interval '1 day') then
    insert into public.message_access_log (company_id, project_id, conversation_id, user_id, action) values (c.company_id, c.project_id, c.id, me, 'open');
  end if;
  return jsonb_build_object(
    'conversation', jsonb_build_object('id', c.id, 'project', c.project_id, 'kind', c.kind, 'title', c.title, 'topic', c.topic, 'access', acc,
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

-- My conversations in one company (optionally one project), with unread counts. Owner/admin/office can ask for all
-- conversations on their projects (p_all; read-only oversight list).
create or replace function public.msg_conversations(p_company uuid, p_project uuid default null, p_all boolean default false)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', c.id, 'project', c.project_id, 'kind', c.kind, 'title', c.title, 'topic', c.topic, 'access', a.acc,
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

-- The unread badge: messages I haven't read, per project, in one company.
create or replace function public.msg_unread(p_company uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_object_agg(t.project_id, t.n), '{}'::jsonb) from (
    select c.project_id, count(*) n from public.conversations c join public.messages x on x.conversation_id = c.id
     where c.company_id = p_company and private.msg_is_member(c.id, (select auth.uid()))
       and x.author_id is distinct from (select auth.uid()) and x.deleted_at is null
       and x.created_at > coalesce((select cr.last_read_at from public.conversation_reads cr where cr.conversation_id = c.id and cr.user_id = (select auth.uid())), '-infinity')
       and not exists (select 1 from public.conversation_reads cr where cr.conversation_id = c.id and cr.user_id = (select auth.uid()) and cr.muted_until > now())
     group by c.project_id) t
$$;

create or replace function public.msg_mark_read(p_conversation uuid)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare me uuid := (select auth.uid()); cid uuid;
begin
  if not private.msg_is_member(p_conversation, me) then raise exception 'Not allowed' using errcode = '42501'; end if;
  select company_id into cid from public.conversations where id = p_conversation;
  insert into public.conversation_reads (conversation_id, user_id, company_id, last_read_at) values (p_conversation, me, cid, now())
  on conflict (conversation_id, user_id) do update set last_read_at = now();
  -- nothing left to push for what I just read
  update public.message_notifications set sent_at = now() where user_id = me and conversation_id = p_conversation and sent_at is null;
end $$;

-- Mute until a time (null = unmute). @mentions still come through.
create or replace function public.msg_mute(p_conversation uuid, p_until timestamptz)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare me uuid := (select auth.uid()); cid uuid;
begin
  if not private.msg_is_member(p_conversation, me) then raise exception 'Not allowed' using errcode = '42501'; end if;
  if p_until is not null and p_until > now() + interval '10 years' then p_until := now() + interval '10 years'; end if;
  select company_id into cid from public.conversations where id = p_conversation;
  insert into public.conversation_reads (conversation_id, user_id, company_id, muted_until) values (p_conversation, me, cid, p_until)
  on conflict (conversation_id, user_id) do update set muted_until = excluded.muted_until;
end $$;

-- Add people to a group (any member; the same mixing rule as starting one).
create or replace function public.msg_add_people(p_conversation uuid, p_people uuid[])
returns void language plpgsql volatile security definer set search_path = '' as $$
declare me uuid := (select auth.uid()); c public.conversations; v uuid[]; u uuid;
begin
  select * into c from public.conversations where id = p_conversation;
  if c.id is null or c.kind <> 'group' or not private.msg_is_member(c.id, me) then raise exception 'Not allowed' using errcode = '42501'; end if;
  select coalesce(array_agg(distinct x), '{}') into v from unnest(coalesce(p_people, '{}')) x where x is not null;
  if cardinality(v) = 0 or exists (select 1 from unnest(v) x where private.msg_kind(c.project_id, x) is null) then
    raise exception 'Everyone in a chat must be on this project' using errcode = '22023';
  end if;
  if (select count(*) from public.conversation_members where conversation_id = c.id) + cardinality(v) > 50 then
    raise exception 'A group has up to 50 people' using errcode = '22023';
  end if;
  if not private.msg_mix_ok(c.project_id, v || array(select m.user_id from public.conversation_members m where m.conversation_id = c.id)) then
    raise exception 'Chats between subcontractors or clients need someone from our office in them (the office can change this per project)' using errcode = '42501';
  end if;
  foreach u in array v loop
    insert into public.conversation_members (conversation_id, user_id, company_id, added_by) values (c.id, u, c.company_id, me) on conflict do nothing;
  end loop;
end $$;

create or replace function public.msg_leave(p_conversation uuid)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare me uuid := (select auth.uid());
begin
  if not exists (select 1 from public.conversations c where c.id = p_conversation and c.kind = 'group')
     or not exists (select 1 from public.conversation_members m where m.conversation_id = p_conversation and m.user_id = me) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  delete from public.conversation_members where conversation_id = p_conversation and user_id = me;
end $$;

-- Edit or delete my own message within 15 minutes (owner decision 2026-12-07). The earlier text is kept for the
-- project record (managers and the export see it; the chat shows "edited" / "deleted").
create or replace function public.msg_edit(p_message uuid, p_body text)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare me uuid := (select auth.uid()); x public.messages;
begin
  select * into x from public.messages where id = p_message;
  if x.id is null or x.author_id is distinct from me or x.kind <> 'text' or x.deleted_at is not null or x.redacted_at is not null
     or not private.msg_is_member(x.conversation_id, me) then raise exception 'Not allowed' using errcode = '42501'; end if;
  if x.created_at < now() - interval '15 minutes' then raise exception 'Messages can be changed for 15 minutes after sending' using errcode = '42501'; end if;
  p_body := btrim(coalesce(p_body, ''));
  if char_length(p_body) > 4000 or (p_body = '' and cardinality(x.files) = 0 and x.link is null) then raise exception 'Write a message' using errcode = '22023'; end if;
  if not private.no_c3(p_body) then
    raise exception 'This looks like a bank, card or tax number. Please don''t send those here; call the office instead.' using errcode = '22023';
  end if;
  if p_body = x.body then return; end if;
  insert into public.message_revisions (message_id, company_id, action, body, files, by_user) values (x.id, x.company_id, 'edit', x.body, x.files, me);
  update public.messages set body = p_body, edited_at = now() where id = x.id;
end $$;

create or replace function public.msg_delete(p_message uuid)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare me uuid := (select auth.uid()); x public.messages;
begin
  select * into x from public.messages where id = p_message;
  if x.id is null or x.author_id is distinct from me or x.kind <> 'text' or x.deleted_at is not null or x.redacted_at is not null
     or not private.msg_is_member(x.conversation_id, me) then raise exception 'Not allowed' using errcode = '42501'; end if;
  if x.created_at < now() - interval '15 minutes' then raise exception 'Messages can be deleted for 15 minutes after sending' using errcode = '42501'; end if;
  insert into public.message_revisions (message_id, company_id, action, body, files, by_user) values (x.id, x.company_id, 'delete', x.body, x.files, me);
  update public.messages set deleted_at = now() where id = x.id;
end $$;

-- Remove (owner/admin/office): for what must not be kept, like a bank number someone typed. The text is wiped for
-- good (earlier versions too), files are marked removed (the page then deletes the stored objects), and the record
-- keeps who removed it, when and why. Logged.
create or replace function public.msg_redact(p_message uuid, p_reason text)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare me uuid := (select auth.uid()); x public.messages;
begin
  select * into x from public.messages where id = p_message;
  if x.id is null or private.msg_kind(x.project_id, me) <> 'manager' then raise exception 'Not allowed' using errcode = '42501'; end if;
  p_reason := btrim(coalesce(p_reason, ''));
  if char_length(p_reason) not between 1 and 200 or not private.no_c3(p_reason) then raise exception 'Say briefly why (up to 200 characters)' using errcode = '22023'; end if;
  update public.message_revisions set body = null where message_id = x.id;
  insert into public.message_revisions (message_id, company_id, action, body, files, by_user) values (x.id, x.company_id, 'redact', null, x.files, me);
  update public.messages set body = '', redacted_at = now(), redacted_by = me, redact_reason = p_reason where id = x.id;
  update public.message_files set redacted = true where message_id = x.id;
  update public.message_reports set handled_at = now(), handled_by = me where message_id = x.id and handled_at is null;
  insert into public.message_access_log (company_id, project_id, conversation_id, user_id, action) values (x.company_id, x.project_id, x.conversation_id, me, 'redact');
end $$;

create or replace function public.msg_report(p_message uuid, p_reason text)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare me uuid := (select auth.uid()); x public.messages;
begin
  select * into x from public.messages where id = p_message;
  if x.id is null or private.msg_access(x.conversation_id) is null then raise exception 'Not allowed' using errcode = '42501'; end if;
  p_reason := btrim(coalesce(p_reason, ''));
  if char_length(p_reason) not between 1 and 500 then raise exception 'Say briefly what''s wrong (up to 500 characters)' using errcode = '22023'; end if;
  if (select count(*) from public.message_reports where reported_by = me and created_at > now() - interval '1 day') >= 20 then
    raise exception 'That''s a lot of reports for one day' using errcode = '54000';
  end if;
  insert into public.message_reports (company_id, message_id, reported_by, reason) values (x.company_id, x.id, me, p_reason);
end $$;

-- Per-project switches.
create or replace function public.msg_settings(p_project uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare s public.message_settings;
begin
  if private.msg_kind(p_project, (select auth.uid())) is null then raise exception 'Not allowed' using errcode = '42501'; end if;
  select * into s from public.message_settings where project_id = p_project;
  return jsonb_build_object('guestToGuest', coalesce(s.guest_to_guest, false), 'clientsInEveryone', coalesce(s.clients_in_everyone, false),
                            'everyoneStaffOnly', coalesce(s.everyone_staff_only, false));
end $$;

create or replace function public.msg_settings_save(p_project uuid, p_guest_to_guest boolean, p_clients_in_everyone boolean, p_everyone_staff_only boolean)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare cid uuid;
begin
  select company_id into cid from public.projects where id = p_project;
  if cid is null or not private.is_manager(cid) then raise exception 'Not allowed' using errcode = '42501'; end if;
  insert into public.message_settings (project_id, company_id, guest_to_guest, clients_in_everyone, everyone_staff_only, updated_by)
  values (p_project, cid, coalesce(p_guest_to_guest, false), coalesce(p_clients_in_everyone, false), coalesce(p_everyone_staff_only, false), (select auth.uid()))
  on conflict (project_id) do update set guest_to_guest = excluded.guest_to_guest, clients_in_everyone = excluded.clients_in_everyone,
    everyone_staff_only = excluded.everyone_staff_only, updated_by = excluded.updated_by, updated_at = now();
end $$;

-- Attachments: register one (returns where to store it), store it with the one-time upload, then confirm.
create or replace function public.msg_new_file(p_conversation uuid, p_name text, p_type text, p_size bigint, p_seconds int default null)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare me uuid := (select auth.uid()); c public.conversations; v text := encode(extensions.gen_random_bytes(16), 'hex');
begin
  select * into c from public.conversations where id = p_conversation;
  if c.id is null or not private.msg_is_member(c.id, me)
     or (c.kind <> 'everyone' and not private.msg_mix_ok(c.project_id, array(select m.user_id from public.conversation_members m where m.conversation_id = c.id))) then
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

create or replace function public.msg_file_done(p_file text)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare me uuid := (select auth.uid()); f public.message_files;
begin
  select * into f from public.message_files where id = p_file and created_by = me and not stored;
  if f.id is null or not exists (select 1 from storage.objects o where o.bucket_id = 'message-files'
                                   and o.name = f.company_id::text || '/' || f.conversation_id::text || '/' || f.id) then
    raise exception 'The upload didn''t arrive. Please try again.' using errcode = '22023';
  end if;
  update public.message_files set stored = true where id = f.id;
end $$;

-- For the file link (/_msg/<id>): the storage path, if I may open it.
create or replace function public.msg_file(p_file text)
returns text language sql stable security definer set search_path = '' as $$
  select f.company_id::text || '/' || f.conversation_id::text || '/' || f.id from public.message_files f
   where f.id = p_file and private.msg_object_ok(f.company_id::text || '/' || f.conversation_id::text || '/' || f.id)
$$;

-- The record for a dispute (owner/admin/office): every conversation of a project (or one), every message with its
-- earlier versions, removals, members, read times and the hash chain. Logged. The page turns it into PDF/CSV/ZIP.
create or replace function public.msg_export(p_project uuid, p_conversation uuid default null)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare me uuid := (select auth.uid()); p public.projects;
begin
  select * into p from public.projects where id = p_project;
  if p.id is null or not private.is_manager(p.company_id) then raise exception 'Not allowed' using errcode = '42501'; end if;
  insert into public.message_access_log (company_id, project_id, conversation_id, user_id, action) values (p.company_id, p.id, p_conversation, me, 'export');
  return jsonb_build_object('project', jsonb_build_object('id', p.id, 'name', p.name, 'address', p.address),
    'exportedAt', now(), 'exportedBy', private.msg_name(p.id, me),
    'conversations', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', c.id, 'kind', c.kind, 'title', c.title, 'topic', c.topic, 'createdAt', c.created_at,
        'members', (select coalesce(jsonb_agg(jsonb_build_object('name', private.msg_name(p.id, m.user_id), 'added', m.added_at)), '[]'::jsonb)
                      from public.conversation_members m where m.conversation_id = c.id),
        'reads', (select coalesce(jsonb_agg(jsonb_build_object('name', private.msg_name(p.id, cr.user_id), 'readUpTo', cr.last_read_at)), '[]'::jsonb)
                    from public.conversation_reads cr where cr.conversation_id = c.id and cr.last_read_at > '-infinity'),
        'messages', (select coalesce(jsonb_agg(jsonb_build_object(
            'id', x.id, 'at', x.created_at, 'by', x.author_name, 'kind', x.kind, 'text', x.body, 'link', x.link, 'replyTo', x.reply_to,
            'files', (select coalesce(jsonb_agg(jsonb_build_object('id', f.id, 'name', f.name, 'type', f.content_type, 'size', f.size_bytes, 'removed', f.redacted)), '[]'::jsonb)
                        from public.message_files f where f.id = any (x.files)),
            'editedAt', x.edited_at, 'deletedAt', x.deleted_at,
            'removedAt', x.redacted_at, 'removedBy', case when x.redacted_by is not null then private.msg_name(p.id, x.redacted_by) end, 'removedWhy', x.redact_reason,
            'earlier', (select coalesce(jsonb_agg(jsonb_build_object('action', r.action, 'text', r.body, 'at', r.at) order by r.at), '[]'::jsonb)
                          from public.message_revisions r where r.message_id = x.id),
            'prevHash', x.prev_hash, 'hash', x.hash) order by x.created_at, x.id), '[]'::jsonb)
          from public.messages x where x.conversation_id = c.id)) order by c.created_at), '[]'::jsonb)
      from public.conversations c where c.project_id = p.id and (p_conversation is null or c.id = p_conversation)));
end $$;

-- The oversight page (owner/admin/office): who opened, exported or removed what on a project (newest 500), and
-- the reports waiting for someone to look at them. Reading it is not logged (it shows no message text).
create or replace function public.msg_oversight(p_project uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare p public.projects;
begin
  select * into p from public.projects where id = p_project;
  if p.id is null or not private.is_manager(p.company_id) then raise exception 'Not allowed' using errcode = '42501'; end if;
  return jsonb_build_object(
    'log', (select coalesce(jsonb_agg(jsonb_build_object('at', l.at, 'action', l.action, 'by', coalesce(private.msg_name(p.id, l.user_id), 'Former member'),
                                                        'conversation', l.conversation_id,
                                                        'title', (select coalesce(c.title, case c.kind when 'everyone' then 'Everyone' end) from public.conversations c where c.id = l.conversation_id))
                                     order by l.at desc), '[]'::jsonb)
              from (select * from public.message_access_log x where x.project_id = p.id order by x.at desc limit 500) l),
    'reports', (select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'at', r.created_at, 'reason', r.reason, 'message', r.message_id,
                                                            'conversation', x.conversation_id, 'by', coalesce(private.msg_name(p.id, r.reported_by), 'Former member'),
                                                            'author', x.author_name) order by r.created_at desc), '[]'::jsonb)
                  from public.message_reports r join public.messages x on x.id = r.message_id
                 where x.project_id = p.id and r.handled_at is null));
end $$;

-- The office looked at a report and keeps the message (Remove closes reports by itself).
create or replace function public.msg_report_close(p_report uuid)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare r public.message_reports;
begin
  select * into r from public.message_reports where id = p_report;
  if r.id is null or not private.is_manager(r.company_id) then raise exception 'Not allowed' using errcode = '42501'; end if;
  update public.message_reports set handled_at = now(), handled_by = (select auth.uid()) where id = r.id and handled_at is null;
end $$;

-- ======================================================================= plan sheets and markups
-- Index a plan set's pages (staff on the project, after preparing the pictures in the browser).
-- p_sheets: [{page, sheetNo, title, width, height, rotation, thumb, preview}] (up to 2,000 pages).
create or replace function public.plan_sheets_save(p_project uuid, p_doc text, p_file text, p_sheets jsonb)
returns int language plpgsql volatile security definer set search_path = '' as $$
declare p public.projects; d jsonb; s jsonb; n int := 0; pic text;
begin
  select * into p from public.projects where id = p_project;
  if p.id is null or p.hub_ref is null or not private.is_project_staff(p.company_id, p.id) then raise exception 'Not allowed' using errcode = '42501'; end if;
  if p_doc is null or p_doc !~ '^[A-Za-z0-9_.~:@+-]{1,200}$' or p_file is null or p_file !~ '^[0-9a-f]{32}$' then raise exception 'Not allowed' using errcode = '42501'; end if;
  select data into d from public.hub_docs where company_id = p.company_id and path = 'projects/' || p.hub_ref || '/documents/' || p_doc and not money;
  -- the PDF must be a stored, non-money file on that very document
  if d is null or not (private.hub_att_files(d->'attachments') @> jsonb_build_array(jsonb_build_object('id', p_file)))
     or not exists (select 1 from public.hub_files f where f.company_id = p.company_id and f.id = p_file and f.stored and not f.money and f.content_type = 'application/pdf') then
    raise exception 'That plan set isn''t on this document' using errcode = '22023';
  end if;
  if p_sheets is null or jsonb_typeof(p_sheets) <> 'array' or jsonb_array_length(p_sheets) not between 1 and 2000 then
    raise exception 'No pages' using errcode = '22023';
  end if;
  for s in select value from jsonb_array_elements(p_sheets) loop
    for pic in select x from unnest(array[s->>'thumb', s->>'preview']) x where x is not null loop
      if pic !~ '^[0-9a-f]{32}$' or not exists (select 1 from public.hub_files f where f.company_id = p.company_id and f.id = pic and f.stored and not f.money
                                                   and f.content_type in ('image/webp', 'image/png', 'image/jpeg')) then
        raise exception 'A sheet picture is missing' using errcode = '22023';
      end if;
    end loop;
    insert into public.plan_sheets (company_id, project_id, doc_id, file_id, page, sheet_no, title, width, height, rotation, thumb_id, preview_id, created_by)
    values (p.company_id, p.id, p_doc, p_file, (s->>'page')::int, nullif(btrim(s->>'sheetNo'), ''), nullif(btrim(s->>'title'), ''),
            (s->>'width')::real, (s->>'height')::real, coalesce((s->>'rotation')::int, 0), s->>'thumb', s->>'preview', (select auth.uid()))
    on conflict (company_id, file_id, page) do update set sheet_no = excluded.sheet_no, title = excluded.title, width = excluded.width,
      height = excluded.height, rotation = excluded.rotation, thumb_id = excluded.thumb_id, preview_id = excluded.preview_id;
    n := n + 1;
  end loop;
  return n;
end $$;

-- The sheets of one plan set (or of the whole project) that I may see.
create or replace function public.plan_sheets(p_project uuid, p_doc text default null)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'doc', s.doc_id, 'file', s.file_id, 'page', s.page, 'sheetNo', s.sheet_no,
           'title', s.title, 'width', s.width, 'height', s.height, 'rotation', s.rotation, 'thumb', s.thumb_id, 'preview', s.preview_id)
           order by s.doc_id, s.page), '[]'::jsonb)
  from public.plan_sheets s where s.project_id = p_project and (p_doc is null or s.doc_id = p_doc) and private.plan_sheet_visible(s)
$$;

-- For /_blob: the company of a sheet picture or markup picture I may open (else nothing).
create or replace function public.plan_file(p_project uuid, p_file text)
returns uuid language sql stable security definer set search_path = '' as $$
  select p.company_id from public.projects p where p.id = p_project and private.plan_file_ok(p.company_id, p_file)
$$;

-- Save a markup (new: p_id null). Guests may keep it to themselves ('mine') or share it with our staff ('team');
-- only our staff may publish it on the sheet for everyone who sees the sheet. Locked once it became an RFI.
create or replace function public.plan_markup_save(p_project uuid, p_id uuid, p_sheet uuid, p_shapes jsonb, p_note text, p_scope text default 'mine')
returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare me uuid := (select auth.uid()); s public.plan_sheets; m public.plan_markups; k text; v uuid;
begin
  k := private.msg_kind(p_project, me);
  select * into s from public.plan_sheets where id = p_sheet and project_id = p_project;
  if k is null or s.id is null or not private.plan_sheet_visible(s) then raise exception 'Not allowed' using errcode = '42501'; end if;
  if p_scope is null or p_scope not in ('mine', 'team', 'published') or (p_scope = 'published' and k not in ('manager', 'field')) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  p_note := btrim(coalesce(p_note, ''));
  if char_length(p_note) > 2000 then raise exception 'Keep the note under 2,000 characters' using errcode = '22023'; end if;
  if not private.no_c3(p_note) then raise exception 'Please don''t put bank or tax numbers in a note' using errcode = '22023'; end if;
  if not private.markup_shapes_ok(p_shapes) then raise exception 'That drawing can''t be saved' using errcode = '22023'; end if;
  if p_id is null then
    if (select count(*) from public.plan_markups where project_id = p_project and author_id = me) >= 1000 then
      raise exception 'Too many markups on this project (1,000 each)' using errcode = '54000';
    end if;
    insert into public.plan_markups (company_id, project_id, sheet_id, author_id, author_name, shapes, note, scope)
    values (s.company_id, s.project_id, s.id, me, coalesce(private.msg_name(p_project, me), 'Member'), p_shapes, p_note, p_scope)
    returning id into v;
    return v;
  end if;
  select * into m from public.plan_markups where id = p_id and project_id = p_project and sheet_id = p_sheet;
  if m.id is null or m.author_id is distinct from me then raise exception 'Not allowed' using errcode = '42501'; end if;
  if m.rfi_doc is not null then raise exception 'This markup is on an RFI now and can''t be changed. Make a new one.' using errcode = '42501'; end if;
  update public.plan_markups set shapes = p_shapes, note = p_note, scope = p_scope, snapshot_id = null, updated_at = now() where id = m.id;
  return m.id;
end $$;

create or replace function public.plan_markup_delete(p_markup uuid)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare m public.plan_markups;
begin
  select * into m from public.plan_markups where id = p_markup;
  if m.id is null or m.author_id is distinct from (select auth.uid()) or m.rfi_doc is not null then raise exception 'Not allowed' using errcode = '42501'; end if;
  delete from public.plan_markups where id = m.id;
end $$;

-- The markups on one sheet that I may see.
create or replace function public.plan_markups(p_project uuid, p_sheet uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'by', m.author_name, 'mine', m.author_id = (select auth.uid()), 'shapes', m.shapes,
           'note', m.note, 'scope', m.scope, 'snapshot', m.snapshot_id, 'rfi', m.rfi_doc, 'at', m.updated_at) order by m.created_at), '[]'::jsonb)
  from public.plan_markups m where m.project_id = p_project and m.sheet_id = p_sheet and private.markup_visible(m)
$$;

-- Where a markup is (its sheet), for a link in a message: only when I may see that markup.
create or replace function public.plan_markup_where(p_markup uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('project', m.project_id, 'sheet', m.sheet_id)
    from public.plan_markups m where m.id = p_markup and private.markup_visible(m)
$$;

-- The marked-up picture (made in the browser: the sheet area with the drawing on it). Register, store, confirm.
create or replace function public.plan_markup_snapshot(p_markup uuid, p_type text, p_size bigint)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare m public.plan_markups; v text := encode(extensions.gen_random_bytes(16), 'hex');
begin
  select * into m from public.plan_markups where id = p_markup;
  if m.id is null or m.author_id is distinct from (select auth.uid()) or m.rfi_doc is not null then raise exception 'Not allowed' using errcode = '42501'; end if;
  if p_type is null or p_type not in ('image/png', 'image/webp', 'image/jpeg') then raise exception 'unsupported_type' using errcode = '22023'; end if;
  if p_size is null or p_size not between 1 and 15728640 then raise exception 'too_large' using errcode = '22023'; end if;
  insert into public.hub_files (company_id, id, name, content_type, size_bytes, money, stored, created_by)
  values (m.company_id, v, 'markup-' || left(m.id::text, 8) || case p_type when 'image/png' then '.png' when 'image/webp' then '.webp' else '.jpg' end,
          p_type, p_size, false, false, (select auth.uid()));
  return jsonb_build_object('company', m.company_id, 'id', v);
end $$;

create or replace function public.plan_markup_snapshot_done(p_markup uuid, p_file text)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare m public.plan_markups;
begin
  select * into m from public.plan_markups where id = p_markup;
  if m.id is null or m.author_id is distinct from (select auth.uid()) or m.rfi_doc is not null or p_file is null or p_file !~ '^[0-9a-f]{32}$'
     or not exists (select 1 from public.hub_files f where f.company_id = m.company_id and f.id = p_file and f.created_by = m.author_id and not f.stored) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if not exists (select 1 from storage.objects o where o.bucket_id = 'hub-files' and o.name = m.company_id::text || '/' || p_file) then
    raise exception 'The upload didn''t arrive. Please try again.' using errcode = '22023';
  end if;
  update public.hub_files set stored = true where company_id = m.company_id and id = p_file;
  update public.plan_markups set snapshot_id = p_file where id = m.id;
end $$;

-- May the signed-in client ask RFIs on this project? Only when their portal (or an older share) shows RFIs
-- (owner decision 2026-12-07 #4). Subs and architects don't need this (owner answer 2026-12-09 #4).
create or replace function private.msg_client_rfis(pid uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.project_guests g join public.portal_screens ps on ps.portal_id = g.portal_id and ps.screen = 'rfis'
                  where g.project_id = pid and g.user_id = (select auth.uid()))
      or exists (select 1 from public.view_shares v where v.project_id = pid and v.page = 'hub-rfis' and private.share_is_mine(v))
$$;

-- Turn a markup into an RFI in the Hub's RFIs tab: the marked-up picture attached, the sheet and page as the
-- reference, a link back to the markup. From a client/sub/architect it arrives as "Submitted" for the office to
-- review, number and send (owner decision 2026-12-07); from our staff, as a Draft. A chat "RFI: <subject>" is opened
-- with the person who asked, so the office can talk it through there. Returns the RFI's id.
create or replace function public.plan_markup_to_rfi(p_markup uuid, p_subject text, p_question text)
returns text language plpgsql volatile security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid()); m public.plan_markups; s public.plan_sheets; p public.projects; k text; who text; d jsonb; ref text; conv uuid;
  v_doc text := 'rfi_m' || replace(gen_random_uuid()::text, '-', ''); f public.hub_files;
  now_ text := to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
begin
  select * into m from public.plan_markups where id = p_markup;
  if m.id is null or not private.markup_visible(m) then raise exception 'Not allowed' using errcode = '42501'; end if;
  k := private.msg_kind(m.project_id, me);
  if k is null or (m.author_id is distinct from me and k not in ('manager', 'field')) then raise exception 'Not allowed' using errcode = '42501'; end if;
  if k = 'client' and not private.msg_client_rfis(m.project_id) then
    raise exception 'Questions to the office go through Messages for you: use Send to… instead' using errcode = '42501';
  end if;
  if m.rfi_doc is not null then raise exception 'This markup is already on an RFI' using errcode = '23505'; end if;
  if m.snapshot_id is null then raise exception 'Save the marked-up picture first' using errcode = '22023'; end if;
  select * into s from public.plan_sheets where id = m.sheet_id;
  select * into p from public.projects where id = m.project_id;
  p_subject := btrim(coalesce(p_subject, '')); p_question := btrim(coalesce(p_question, ''));
  if char_length(p_subject) not between 1 and 200 then raise exception 'Give your question a short subject (up to 200 characters)' using errcode = '22023'; end if;
  if char_length(p_question) not between 1 and 4000 then raise exception 'Write your question (up to 4,000 characters)' using errcode = '22023'; end if;
  if not private.no_c3(p_subject) or not private.no_c3(p_question) then raise exception 'Please don''t put bank or tax numbers in an RFI' using errcode = '22023'; end if;
  if (select count(*) from public.hub_docs x where x.company_id = p.company_id and x.parent = 'projects/' || p.hub_ref || '/rfis'
        and x.data->>'submittedBy' = me::text and x.synced_at > now() - interval '1 day') >= 20 then
    raise exception 'That''s a lot of questions for one day. Please wait until tomorrow or call the office.' using errcode = '54000';
  end if;
  select data into d from public.hub_docs where company_id = p.company_id and path = 'projects/' || p.hub_ref || '/documents/' || s.doc_id;
  ref := left(concat_ws(' · ', 'Sheet ' || coalesce(s.sheet_no, '?'), 'page ' || s.page,
                        nullif(btrim(coalesce(d->>'title', '')), ''), 'rev ' || nullif(btrim(coalesce(d->>'rev', '')), '')), 200);
  select * into f from public.hub_files where company_id = p.company_id and id = m.snapshot_id;
  who := coalesce(private.msg_name(p.id, me), 'Member');
  perform private.hub_apply(p.company_id, 'projects/' || p.hub_ref || '/rfis/' || v_doc, 'set',
    jsonb_build_object('number', 0, 'status', case when k in ('manager', 'field') then 'draft' else 'submitted' end,
      'subject', p_subject, 'question', p_question, 'reference', ref, 'costImpact', 'unknown', 'timeImpact', 'unknown',
      'submittedBy', me::text, 'submittedByName', who, 'createdAt', now_, 'createdBy', who, 'updatedAt', now_,
      'attachments', jsonb_build_array(jsonb_build_object('id', f.id, 'url', '/_blob/' || f.id, 'name', f.name, 'contentType', f.content_type)),
      'markup', jsonb_build_object('id', m.id, 'doc', s.doc_id, 'file', s.file_id, 'page', s.page, 'sheet', s.sheet_no),
      'activity', jsonb_build_array(jsonb_build_object('at', now_, 'who', who, 'what', 'Asked this question on sheet ' || coalesce(s.sheet_no, 'page ' || s.page)))),
    null, me, who, 'web');
  update public.plan_markups set rfi_doc = v_doc, scope = case when scope = 'mine' then 'team' else scope end, updated_at = now() where id = m.id;
  conv := public.msg_start(p.id, 'group', '{}', left('RFI: ' || p_subject, 80), jsonb_build_object('type', 'rfi', 'ref', v_doc));
  perform public.msg_send(conv, p_question, '{}', jsonb_build_object('type', 'markup', 'ref', m.id::text));
  return v_doc;
end $$;

-- Send a markup to chosen people on the project as a message (1:1 for one person, a group for several).
create or replace function public.plan_markup_send(p_markup uuid, p_people uuid[], p_text text default null)
returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare m public.plan_markups; s public.plan_sheets; conv uuid; v uuid[];
begin
  select * into m from public.plan_markups where id = p_markup;
  if m.id is null or not private.markup_visible(m) then raise exception 'Not allowed' using errcode = '42501'; end if;
  select * into s from public.plan_sheets where id = m.sheet_id;
  select coalesce(array_agg(distinct x), '{}') into v from unnest(coalesce(p_people, '{}')) x where x is not null and x <> (select auth.uid());
  if cardinality(v) = 0 then raise exception 'Choose who to send it to' using errcode = '22023'; end if;
  if cardinality(v) = 1 then
    conv := public.msg_start(m.project_id, 'direct', v);
  else
    conv := public.msg_start(m.project_id, 'group', v, left('Sheet ' || coalesce(s.sheet_no, 'page ' || s.page), 80), jsonb_build_object('type', 'markup', 'ref', m.id::text));
  end if;
  perform public.msg_send(conv, coalesce(nullif(btrim(coalesce(p_text, '')), ''), nullif(m.note, ''), 'Markup on sheet ' || coalesce(s.sheet_no, 'page ' || s.page)),
                          '{}', jsonb_build_object('type', 'markup', 'ref', m.id::text));
  return conv;
end $$;

-- ======================================================================= push for messages
-- Clients, subs and architects can now turn on notifications too (0010 allowed company staff only).
create or replace function public.push_subscribe(p_endpoint text, p_p256dh text, p_auth text, p_device text)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  if me is null or not (exists (select 1 from public.company_members where user_id = me)
                        or exists (select 1 from public.project_guests where user_id = me)) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  insert into public.push_subscriptions (user_id, endpoint, p256dh, auth, device)
  values (me, p_endpoint, p_p256dh, p_auth, coalesce(p_device, ''))
  on conflict (endpoint) do update set user_id = me, p256dh = excluded.p256dh, auth = excluded.auth,
    device = excluded.device, last_used_at = now();
  delete from public.push_subscriptions where id in (
    select id from public.push_subscriptions where user_id = me order by last_used_at desc offset 10);
end $$;

-- Same as 0010, except that a guest's devices are kept while they are on a project (0010 dropped everyone not on staff).
create or replace function private.push_claim(at timestamptz)
returns table (entry_id uuid, endpoint text, p256dh text, auth text, project_name text, lang text)
language plpgsql volatile security definer set search_path = '' as $$
begin
  delete from public.push_subscriptions s where s.last_used_at < at - interval '60 days'
     or (not exists (select 1 from public.company_members m where m.user_id = s.user_id)
         and not exists (select 1 from public.project_guests g where g.user_id = s.user_id));
  return query
  with due as (
    update public.time_entries t set reminded_at = at
     where t.clock_out is null and t.reminded_at is null
       and at >= private.cutoff_of(t.clock_in) - interval '30 minutes'
       and at <  private.cutoff_of(t.clock_in)
       and private.cutoff_of(t.clock_in) > t.clock_in
       and exists (select 1 from public.push_subscriptions s where s.user_id = t.user_id)
       and not exists (select 1 from public.time_entries o where o.user_id = t.user_id and o.id <> t.id
                        and o.reminded_at is not null and private.cutoff_of(o.clock_in) = private.cutoff_of(t.clock_in))
    returning t.id, t.user_id, t.project_name
  ), used as (
    update public.push_subscriptions s set last_used_at = at where s.user_id in (select d.user_id from due d) returning s.*
  )
  select d.id, u.endpoint, u.p256dh, u.auth, d.project_name, coalesce(p.lang, 'es')
    from due d join used u on u.user_id = d.user_id left join public.profiles p on p.id = d.user_id;
end $$;

-- The message sender (Edge Function "message-push", service role, every minute): what to send now. Waits 20 seconds
-- (someone reading the chat live gets no push), skips what was read meanwhile, and sends one push per person per
-- conversation ("3 new messages"). The preview text is left out for people who switched previews off.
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
         left(coalesce(c.title, pj.name), 80),
         left(case when coalesce(up.prefs->>'msgPreview', 'on') = 'off' or g.n > 1 then
                     g.n || case when coalesce(pr.lang, 'es') = 'es' then case when g.n = 1 then ' mensaje nuevo' else ' mensajes nuevos' end
                                 else case when g.n = 1 then ' new message' else ' new messages' end end
                   else x.author_name || ': ' || coalesce(nullif(x.body, ''), case when coalesce(pr.lang, 'es') = 'es' then '(archivo)' else '(file)' end) end, 200),
         coalesce(pr.lang, 'es')
    from grp g join used u on u.user_id = g.user_id
    join public.conversations c on c.id = g.conversation_id join public.projects pj on pj.id = c.project_id
    join public.messages x on x.id = g.last_msg
    left join public.profiles pr on pr.id = g.user_id left join public.user_preferences up on up.user_id = g.user_id;
end $$;
create or replace function public.msg_push_claim()
returns table (user_id uuid, endpoint text, p256dh text, auth text, conversation_id uuid, project_id uuid, title text, body text, lang text)
language sql volatile security definer set search_path = '' as $$ select * from private.msg_push_claim(now()) $$;

-- ======================================================================= realtime (ids only)
-- New message: a ping on the conversation's private channel ("conv:<id>") and each reader's own ("inbox:<user id>").
-- The page then reads through msg_open, so the content only ever leaves through the access check above.
create or replace function private.msg_ping()
returns trigger language plpgsql security definer set search_path = '' as $$
declare r uuid;
begin
  if to_regprocedure('realtime.send(jsonb,text,text,boolean)') is not null then
    perform realtime.send(jsonb_build_object('c', new.conversation_id, 'm', new.id), 'msg', 'conv:' || new.conversation_id::text, true);
    for r in select u from private.msg_readers(new.conversation_id) u loop
      perform realtime.send(jsonb_build_object('c', new.conversation_id), 'msg', 'inbox:' || r::text, true);
    end loop;
  end if;
  return null;
end $$;
create trigger messages_ping after insert on public.messages for each row execute function private.msg_ping();

do $$
begin
  if exists (select 1 from information_schema.tables where table_schema = 'realtime' and table_name = 'messages') then
    execute 'drop policy if exists "message pings" on realtime.messages';
    execute $p$create policy "message pings" on realtime.messages for select to authenticated
      using (realtime.messages.extension = 'broadcast' and (
               realtime.topic() = 'inbox:' || (select auth.uid())::text
               or (realtime.topic() ~ '^conv:[0-9a-f-]{36}$' and private.msg_access(substr(realtime.topic(), 6)::uuid) is not null)))$p$;
  end if;
end $$;

-- ======================================================================= storage
do $$
begin
  if exists (select 1 from information_schema.tables where table_schema = 'storage' and table_name = 'buckets') then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('message-files', 'message-files', false, 104857600,
            array['image/jpeg','image/png','image/webp','image/gif','image/heic','image/heif','application/pdf','application/msword',
                  'application/vnd.ms-excel','application/vnd.openxmlformats-officedocument.wordprocessingml.document',
                  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','audio/mp4','audio/mpeg','audio/aac','audio/webm',
                  'audio/ogg','audio/x-m4a','video/mp4','video/quicktime','text/csv','text/plain'])
    on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
    execute 'drop policy if exists "message file upload" on storage.objects';
    execute 'drop policy if exists "message file read" on storage.objects';
    execute 'drop policy if exists "message file remove" on storage.objects';
    execute 'drop policy if exists "plan pictures read" on storage.objects';
    execute $p$create policy "message file upload" on storage.objects for insert to authenticated
      with check (storage.objects.bucket_id = 'message-files' and private.msg_upload_ok(storage.objects.name))$p$;
    execute $p$create policy "message file read" on storage.objects for select to authenticated
      using (storage.objects.bucket_id = 'message-files' and private.msg_object_ok(storage.objects.name))$p$;
    execute 'drop policy if exists "message file remove read" on storage.objects';
    -- (a delete only reaches rows the person can also select)
    execute $p$create policy "message file remove read" on storage.objects for select to authenticated
      using (storage.objects.bucket_id = 'message-files' and private.msg_object_removable(storage.objects.name))$p$;
    execute $p$create policy "message file remove" on storage.objects for delete to authenticated
      using (storage.objects.bucket_id = 'message-files' and private.msg_object_removable(storage.objects.name))$p$;
    -- sheet pictures and markup pictures in hub-files, for guests who can see that sheet or markup
    execute $p$create policy "plan pictures read" on storage.objects for select to authenticated
      using (storage.objects.bucket_id = 'hub-files' and private.plan_object_ok(storage.objects.name))$p$;
  end if;
end $$;

-- ======================================================================= grants
revoke all on function private.msg_kind(uuid, uuid), private.msg_side(uuid, uuid), private.msg_name(uuid, uuid),
  private.msg_is_member(uuid, uuid), private.msg_access(uuid), private.msg_mix_ok(uuid, uuid[]), private.msg_readers(uuid),
  private.plan_sheet_visible(public.plan_sheets), private.markup_visible(public.plan_markups), private.plan_file_ok(uuid, text),
  private.msg_push_claim(timestamptz), private.msg_ping(), private.msg_client_rfis(uuid) from public, anon, authenticated;
-- used by CHECK constraints and storage / realtime rules, which run as the caller
revoke all on function private.msg_type_ok(text), private.msg_link_ok(jsonb), private.markup_shapes_ok(jsonb),
  private.plan_object_ok(text), private.msg_upload_ok(text), private.msg_object_ok(text), private.msg_object_removable(text) from public, anon;
grant execute on function private.msg_type_ok(text), private.msg_link_ok(jsonb), private.markup_shapes_ok(jsonb),
  private.plan_object_ok(text), private.msg_upload_ok(text), private.msg_object_ok(text), private.msg_object_removable(text) to authenticated;
grant execute on function private.msg_access(uuid) to authenticated;   -- the realtime channel rule

revoke all on function public.msg_people(uuid), public.msg_everyone(uuid), public.msg_start(uuid, text, uuid[], text, jsonb),
  public.msg_send(uuid, text, text[], jsonb, uuid[], uuid, text), public.msg_open(uuid, timestamptz, int),
  public.msg_conversations(uuid, uuid, boolean), public.msg_unread(uuid), public.msg_mark_read(uuid), public.msg_mute(uuid, timestamptz),
  public.msg_add_people(uuid, uuid[]), public.msg_leave(uuid), public.msg_edit(uuid, text), public.msg_delete(uuid),
  public.msg_redact(uuid, text), public.msg_report(uuid, text), public.msg_settings(uuid), public.msg_settings_save(uuid, boolean, boolean, boolean),
  public.msg_new_file(uuid, text, text, bigint, int), public.msg_file_done(text), public.msg_file(text), public.msg_export(uuid, uuid),
  public.msg_oversight(uuid), public.msg_report_close(uuid),
  public.plan_sheets_save(uuid, text, text, jsonb), public.plan_sheets(uuid, text), public.plan_file(uuid, text),
  public.plan_markup_save(uuid, uuid, uuid, jsonb, text, text), public.plan_markup_delete(uuid), public.plan_markups(uuid, uuid), public.plan_markup_where(uuid),
  public.plan_markup_snapshot(uuid, text, bigint), public.plan_markup_snapshot_done(uuid, text), public.plan_markup_to_rfi(uuid, text, text),
  public.plan_markup_send(uuid, uuid[], text), public.msg_push_claim(), public.push_subscribe(text, text, text, text)
  from public, anon, authenticated;
grant execute on function public.msg_people(uuid), public.msg_everyone(uuid), public.msg_start(uuid, text, uuid[], text, jsonb),
  public.msg_send(uuid, text, text[], jsonb, uuid[], uuid, text), public.msg_open(uuid, timestamptz, int),
  public.msg_conversations(uuid, uuid, boolean), public.msg_unread(uuid), public.msg_mark_read(uuid), public.msg_mute(uuid, timestamptz),
  public.msg_add_people(uuid, uuid[]), public.msg_leave(uuid), public.msg_edit(uuid, text), public.msg_delete(uuid),
  public.msg_redact(uuid, text), public.msg_report(uuid, text), public.msg_settings(uuid), public.msg_settings_save(uuid, boolean, boolean, boolean),
  public.msg_new_file(uuid, text, text, bigint, int), public.msg_file_done(text), public.msg_file(text), public.msg_export(uuid, uuid),
  public.msg_oversight(uuid), public.msg_report_close(uuid),
  public.plan_sheets_save(uuid, text, text, jsonb), public.plan_sheets(uuid, text), public.plan_file(uuid, text),
  public.plan_markup_save(uuid, uuid, uuid, jsonb, text, text), public.plan_markup_delete(uuid), public.plan_markups(uuid, uuid), public.plan_markup_where(uuid),
  public.plan_markup_snapshot(uuid, text, bigint), public.plan_markup_snapshot_done(uuid, text), public.plan_markup_to_rfi(uuid, text, text),
  public.plan_markup_send(uuid, uuid[], text), public.push_subscribe(text, text, text, text)
  to authenticated;
grant execute on function public.msg_push_claim() to service_role;
