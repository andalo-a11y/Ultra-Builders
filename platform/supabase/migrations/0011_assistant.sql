-- 0011: Built-in assistant, step 1 — chat + approval inbox (owner OK 2026-12-06: "Yes, you're okay to build it";
-- plan docs/adr/plan-assistant-phase1.md §2a, §3, §7). DATA-MAP section 8i.
--
-- What it stores:
--   * Chats: a person's questions and the assistant's answers. Private to that person (managers can't read them).
--     Erased 90 days after the last message (company setting).
--   * Suggestions ("proposals"): a change the assistant wants to make to the Project Hub. Nothing changes until an
--     owner/admin approves; approval applies it through the normal Hub write path with the approver's name.
--   * Usage: model, token counts and cost per answer (no text), for the monthly spending cap.
--   * Settings per company: model, monthly cap, chat retention.
-- The assistant itself runs in the Supabase Edge Function `assistant` and calls these functions AS THE SIGNED-IN
-- PERSON, so it sees exactly what that person may see (company walls, money switch from 0009).

-- Hub history can now say a change came from an approved assistant suggestion.
alter table public.hub_changes drop constraint hub_changes_source_check;
alter table public.hub_changes add constraint hub_changes_source_check check (source in ('web', 'sync', 'assistant'));

-- ---------- settings ----------
create table public.assistant_settings (
  company_id       uuid primary key references public.companies (id) on delete cascade,
  model            text not null default 'claude-opus-5-5' check (model ~ '^[a-z0-9.-]{3,60}$'),
  monthly_cap_usd  numeric(10,2) not null default 50 check (monthly_cap_usd between 0 and 100000),
  chat_days        int not null default 90 check (chat_days between 1 and 3650),
  -- the company's own standing rules for the assistant (e.g. "EAS Framing is our crew, never a sub")
  instructions     text not null default '' check (char_length(instructions) <= 8000),
  updated_at       timestamptz not null default now()
);
alter table public.assistant_settings enable row level security;
revoke all on public.assistant_settings from anon, authenticated;
grant select on public.assistant_settings to authenticated;
create policy assistant_settings_read on public.assistant_settings for select to authenticated
  using (private.is_staff(company_id));

-- ---------- chats ----------
create table public.assistant_chats (
  id          uuid primary key default gen_random_uuid(),
  company_id  uuid not null references public.companies (id) on delete cascade,
  user_id     uuid not null references auth.users (id) on delete cascade,
  title       text not null default '' check (char_length(title) <= 120),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index on public.assistant_chats (user_id, updated_at desc);
create index on public.assistant_chats (company_id, updated_at);
alter table public.assistant_chats enable row level security;
revoke all on public.assistant_chats from anon, authenticated;
grant select on public.assistant_chats to authenticated;
create policy assistant_chats_own on public.assistant_chats for select to authenticated
  using (user_id = (select auth.uid()) and private.is_staff(company_id));

create table public.assistant_messages (
  id          bigint generated always as identity primary key,
  chat_id     uuid not null references public.assistant_chats (id) on delete cascade,
  role        text not null check (role in ('user', 'assistant')),
  text        text not null default '' check (char_length(text) <= 100000),
  -- the full exchange for this turn (tool calls and results), so the conversation can continue; capped at 2 MB
  blocks      jsonb check (blocks is null or (jsonb_typeof(blocks) = 'array' and pg_column_size(blocks) <= 2097152)),
  sources     jsonb not null default '[]'::jsonb check (jsonb_typeof(sources) = 'array'),
  created_at  timestamptz not null default now()
);
create index on public.assistant_messages (chat_id, id);
alter table public.assistant_messages enable row level security;
revoke all on public.assistant_messages from anon, authenticated;
grant select on public.assistant_messages to authenticated;
create policy assistant_messages_own on public.assistant_messages for select to authenticated
  using (exists (select 1 from public.assistant_chats c
                  where c.id = chat_id and c.user_id = (select auth.uid()) and private.is_staff(c.company_id)));

-- ---------- suggestions (approval inbox) ----------
create table public.assistant_proposals (
  id            uuid primary key default gen_random_uuid(),
  company_id    uuid not null references public.companies (id) on delete cascade,
  created_by    uuid references auth.users (id) on delete set null,
  chat_id       uuid references public.assistant_chats (id) on delete set null,
  path          text not null check (char_length(path) <= 3000),
  op            text not null check (op in ('set', 'merge', 'delete')),
  data          jsonb check (data is null or (jsonb_typeof(data) = 'object' and pg_column_size(data) <= 262144)),
  base_version  bigint,
  summary       text not null check (char_length(summary) between 1 and 300),
  reason        text not null default '' check (char_length(reason) <= 4000),
  source        text not null default '' check (char_length(source) <= 2000),
  money         boolean not null,
  status        text not null default 'pending' check (status in ('pending', 'applied', 'rejected', 'stale', 'failed')),
  decided_by    uuid references auth.users (id) on delete set null,
  decided_at    timestamptz,
  note          text not null default '' check (char_length(note) <= 2000),
  created_at    timestamptz not null default now()
);
create index on public.assistant_proposals (company_id, status, created_at desc);
alter table public.assistant_proposals enable row level security;
revoke all on public.assistant_proposals from anon, authenticated;
grant select on public.assistant_proposals to authenticated;
-- owner/admin see every suggestion; the person whose chat made it sees their own (money ones only with the switch)
create policy assistant_proposals_read on public.assistant_proposals for select to authenticated
  using (private.is_admin(company_id)
         or (created_by = (select auth.uid()) and private.is_staff(company_id) and (not money or private.can_money(company_id))));

-- ---------- usage ----------
create table public.assistant_usage (
  id             bigint generated always as identity primary key,
  company_id     uuid not null references public.companies (id) on delete cascade,
  user_id        uuid references auth.users (id) on delete set null,
  at             timestamptz not null default now(),
  model          text not null check (char_length(model) <= 60),
  input_tokens   bigint not null check (input_tokens between 0 and 100000000),
  output_tokens  bigint not null check (output_tokens between 0 and 100000000),
  cost_usd       numeric(12,6) not null check (cost_usd between 0 and 10000)
);
create index on public.assistant_usage (company_id, at);
alter table public.assistant_usage enable row level security;
revoke all on public.assistant_usage from anon, authenticated;
grant select on public.assistant_usage to authenticated;
create policy assistant_usage_admin on public.assistant_usage for select to authenticated
  using (private.is_admin(company_id));

-- ---------- helpers ----------
-- One Hub record's contents as this person may see it (same rule as hub_read): null = can't see / doesn't exist.
create or replace function private.assistant_visible(cid uuid, d public.hub_docs)
returns jsonb language sql stable security definer set search_path = '' as $$
  select case
    when d.path is null or not private.is_staff(cid) or (d.money and not private.can_money(cid)) then null
    when private.can_money(cid) or d.parent <> 'projects' then d.data
    else (select coalesce(jsonb_object_agg(e.key, e.value), '{}'::jsonb) from jsonb_each(d.data) e
           where e.key in ('name', 'address', 'team', 'contacts', 'createdAt', 'updatedAt'))
  end
$$;
revoke all on function private.assistant_visible(uuid, public.hub_docs) from public, anon;
grant execute on function private.assistant_visible(uuid, public.hub_docs) to authenticated;

-- ---------- the assistant's read tools (run as the person) ----------
-- Search every Hub record this person can see for all the given words (case-insensitive). At most 50 results.
create or replace function public.assistant_search(p_company uuid, p_query text, p_prefix text default null, p_limit int default 25)
returns table (path text, version bigint, data jsonb)
language plpgsql stable security definer set search_path = '' as $$
declare words text[];
begin
  if not private.is_staff(p_company) then raise exception 'Not allowed' using errcode = '42501'; end if;
  words := (select array_agg(w) from (
              select left(w, 60) w from unnest(regexp_split_to_array(lower(left(coalesce(p_query, ''), 300)), '\s+')) w
               where w <> '' limit 8) x);
  if words is null then return; end if;
  return query
    select d.path, d.version, private.assistant_visible(p_company, d)
      from public.hub_docs d
     where d.company_id = p_company
       and (p_prefix is null or d.path like replace(replace(left(p_prefix, 400), '%', ''), '_', '\_') || '%')
       and (not d.money or private.can_money(p_company))
       and (select bool_and(strpos(lower(private.assistant_visible(p_company, d)::text), w) > 0) from unnest(words) w)
     order by d.path
     limit least(greatest(coalesce(p_limit, 25), 1), 50);
end $$;

-- Exact records by path (up to 100), with their versions (needed to suggest a change safely).
create or replace function public.assistant_get(p_company uuid, p_paths text[])
returns table (path text, version bigint, data jsonb)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_staff(p_company) then raise exception 'Not allowed' using errcode = '42501'; end if;
  if cardinality(p_paths) > 100 then raise exception 'Too many records at once (max 100)'; end if;
  return query
    select p, coalesce(d.version, -1), private.assistant_visible(p_company, d)
      from unnest(p_paths) p
      left join public.hub_docs d on d.company_id = p_company and d.path = p
     where d.path is null or private.assistant_visible(p_company, d) is not null;
end $$;

-- What changed on one record (newest first, up to 50), with the same visibility rule.
create or replace function public.assistant_history(p_company uuid, p_path text)
returns table (at timestamptz, op text, actor_name text, source text, before jsonb, after jsonb)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_staff(p_company) then raise exception 'Not allowed' using errcode = '42501'; end if;
  if private.hub_is_money(p_path) and not private.can_money(p_company) then return; end if;
  if split_part(p_path, '/', 1) = 'projects' and array_length(string_to_array(p_path, '/'), 1) = 2
     and not private.can_money(p_company) then return; end if;
  return query
    select c.at, c.op, c.actor_name, c.source, c.before, c.after
      from public.hub_changes c
     where c.company_id = p_company and c.path = p_path
     order by c.seq desc limit 50;
end $$;

-- One uploaded Hub file's details, if this person may open it (money files need the money switch).
create or replace function public.assistant_file(p_company uuid, p_id text)
returns table (name text, content_type text, size_bytes bigint, money boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_staff(p_company) then raise exception 'Not allowed' using errcode = '42501'; end if;
  return query select f.name, f.content_type, f.size_bytes::bigint, f.money from public.hub_files f
   where f.company_id = p_company and f.id = p_id and f.stored and (not f.money or private.can_money(p_company));
end $$;

-- ---------- chats (the Edge Function writes them as the person) ----------
create or replace function public.assistant_chat_new(p_company uuid, p_title text)
returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare id uuid; days int;
begin
  if not private.is_staff(p_company) then raise exception 'Not allowed' using errcode = '42501'; end if;
  -- retention: this company's chats untouched for chat_days are erased
  select coalesce((select chat_days from public.assistant_settings where company_id = p_company), 90) into days;
  delete from public.assistant_chats where company_id = p_company and updated_at < now() - make_interval(days => days);
  -- decided suggestions after 1 year, usage rows after 2 years (DATA-MAP 8i)
  delete from public.assistant_proposals where company_id = p_company and status <> 'pending' and decided_at < now() - interval '1 year';
  delete from public.assistant_usage where company_id = p_company and at < now() - interval '2 years';
  insert into public.assistant_chats (company_id, user_id, title)
  values (p_company, (select auth.uid()), left(coalesce(trim(p_title), ''), 120)) returning assistant_chats.id into id;
  return id;
end $$;

create or replace function public.assistant_chat_add(p_chat uuid, p_role text, p_text text, p_blocks jsonb, p_sources jsonb default '[]'::jsonb)
returns bigint language plpgsql volatile security definer set search_path = '' as $$
declare id bigint;
begin
  if not exists (select 1 from public.assistant_chats c where c.id = p_chat and c.user_id = (select auth.uid())
                  and private.is_staff(c.company_id)) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  insert into public.assistant_messages (chat_id, role, text, blocks, sources)
  values (p_chat, p_role, coalesce(p_text, ''), p_blocks, coalesce(p_sources, '[]'::jsonb)) returning assistant_messages.id into id;
  update public.assistant_chats set updated_at = now() where assistant_chats.id = p_chat;
  return id;
end $$;

create or replace function public.assistant_chat_delete(p_chat uuid)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  delete from public.assistant_chats where id = p_chat and user_id = (select auth.uid());
end $$;

-- ---------- suggestions ----------
create or replace function public.assistant_propose(p_company uuid, p_chat uuid, p_path text, p_op text, p_data jsonb,
                                                    p_base bigint, p_summary text, p_reason text, p_source text)
returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare id uuid; is_money boolean := private.hub_is_money(p_path) or split_part(p_path, '/', 1) <> 'projects'
                                     or array_length(string_to_array(p_path, '/'), 1) = 2;
begin
  if not private.is_staff(p_company) then raise exception 'Not allowed' using errcode = '42501'; end if;
  if not private.hub_path_ok(p_path) then raise exception 'bad record path'; end if;
  -- a person can't suggest changes to records they aren't allowed to see
  if is_money and not private.can_money(p_company) then raise exception 'Not allowed' using errcode = '42501'; end if;
  if p_chat is not null and not exists (select 1 from public.assistant_chats c where c.id = p_chat
                                         and c.user_id = (select auth.uid()) and c.company_id = p_company) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if (select count(*) from public.assistant_proposals where company_id = p_company and status = 'pending'
        and created_by = (select auth.uid())) >= 100 then
    raise exception 'Too many suggestions waiting; approve or reject some first';
  end if;
  insert into public.assistant_proposals (company_id, created_by, chat_id, path, op, data, base_version, summary, reason, source, money)
  values (p_company, (select auth.uid()), p_chat, p_path, p_op, p_data, p_base, trim(p_summary), coalesce(p_reason, ''),
          coalesce(p_source, ''), is_money)
  returning assistant_proposals.id into id;
  return id;
end $$;

-- Owner/admin approve (applies it, with their name in the Hub history) or reject.
create or replace function public.assistant_decide(p_id uuid, p_approve boolean, p_note text default '')
returns text language plpgsql volatile security definer set search_path = '' as $$
declare pr public.assistant_proposals; who text; st text;
begin
  select * into pr from public.assistant_proposals where id = p_id for update;
  if pr.id is null or not private.is_admin(pr.company_id) then raise exception 'Not allowed' using errcode = '42501'; end if;
  if pr.status <> 'pending' then raise exception 'Already decided (%)', pr.status; end if;
  if not coalesce(p_approve, false) then
    st := 'rejected';
  else
    select coalesce(nullif(trim(full_name), ''), 'Staff') into who from public.profiles where id = (select auth.uid());
    begin
      perform private.hub_apply(pr.company_id, pr.path, pr.op, pr.data, pr.base_version, (select auth.uid()),
                                left(who, 80) || ' (approved assistant suggestion)', 'assistant');
      st := 'applied';
    exception
      when sqlstate '40001' then st := 'stale';     -- the record changed since the suggestion was made
      when others then st := 'failed'; p_note := left(coalesce(p_note, '') || ' [' || sqlerrm || ']', 2000);
    end;
  end if;
  update public.assistant_proposals set status = st, decided_by = (select auth.uid()), decided_at = now(),
         note = left(coalesce(p_note, ''), 2000) where id = p_id;
  return st;
end $$;

-- ---------- usage and the monthly cap ----------
create or replace function public.assistant_usage_add(p_company uuid, p_model text, p_in bigint, p_out bigint, p_cost numeric)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  if not private.is_staff(p_company) then raise exception 'Not allowed' using errcode = '42501'; end if;
  insert into public.assistant_usage (company_id, user_id, model, input_tokens, output_tokens, cost_usd)
  values (p_company, (select auth.uid()), left(p_model, 60), p_in, p_out, p_cost);
end $$;

-- This month's spend (UTC month), the cap and the model, for the Edge Function's check before each answer.
create or replace function public.assistant_budget(p_company uuid)
returns table (spent_usd numeric, cap_usd numeric, model text, instructions text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_staff(p_company) then raise exception 'Not allowed' using errcode = '42501'; end if;
  return query select
    coalesce((select sum(u.cost_usd) from public.assistant_usage u
               where u.company_id = p_company and u.at >= date_trunc('month', now())), 0)::numeric,
    coalesce((select s.monthly_cap_usd from public.assistant_settings s where s.company_id = p_company), 50)::numeric,
    coalesce((select s.model from public.assistant_settings s where s.company_id = p_company), 'claude-opus-5-5'),
    coalesce((select s.instructions from public.assistant_settings s where s.company_id = p_company), '');
end $$;

create or replace function public.assistant_set(p_company uuid, p_cap numeric, p_chat_days int, p_instructions text)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  if not private.is_admin(p_company) then raise exception 'Not allowed' using errcode = '42501'; end if;
  insert into public.assistant_settings (company_id, monthly_cap_usd, chat_days, instructions)
  values (p_company, coalesce(p_cap, 50), coalesce(p_chat_days, 90), coalesce(p_instructions, ''))
  on conflict (company_id) do update set monthly_cap_usd = excluded.monthly_cap_usd, chat_days = excluded.chat_days,
    instructions = excluded.instructions, updated_at = now();
end $$;

-- ---------- grants ----------
revoke all on function public.assistant_search(uuid, text, text, int), public.assistant_get(uuid, text[]),
  public.assistant_history(uuid, text), public.assistant_file(uuid, text), public.assistant_chat_new(uuid, text), public.assistant_chat_add(uuid, text, text, jsonb, jsonb),
  public.assistant_chat_delete(uuid), public.assistant_propose(uuid, uuid, text, text, jsonb, bigint, text, text, text),
  public.assistant_decide(uuid, boolean, text), public.assistant_usage_add(uuid, text, bigint, bigint, numeric),
  public.assistant_budget(uuid), public.assistant_set(uuid, numeric, int, text) from public, anon;
grant execute on function public.assistant_search(uuid, text, text, int), public.assistant_get(uuid, text[]),
  public.assistant_history(uuid, text), public.assistant_file(uuid, text), public.assistant_chat_new(uuid, text), public.assistant_chat_add(uuid, text, text, jsonb, jsonb),
  public.assistant_chat_delete(uuid), public.assistant_propose(uuid, uuid, text, text, jsonb, bigint, text, text, text),
  public.assistant_decide(uuid, boolean, text), public.assistant_usage_add(uuid, text, bigint, bigint, numeric),
  public.assistant_budget(uuid), public.assistant_set(uuid, numeric, int, text) to authenticated;
