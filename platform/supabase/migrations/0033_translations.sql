-- 0033: Automatic Spanish <-> English translation of typed text (owner request 2026-12-09; plan
-- docs/plans/translation.md, APPROVED by the owner 2026-12-09: send typed text with C3 masked, keep translations up to
-- 1 year; automatic; the areas as listed; clients and subs later). DATA-MAP §8aa.
--
-- What it stores:
--   * text_translations: one reading copy per (record path, field, target language), with a hash of the original it was
--     made from. The original is never changed; the translation is for reading only.
--   * translation_terms: the company word list ("tablaroca" = "drywall"), added by owner/admin/office.
--   * Two switches: the company's (assistant_settings.translate_on, owner/admin, off until they turn it on) and each
--     person's ("Translate what others write", user_preferences.prefs.translate = "off" turns it off; default on).
--   * The model the translator uses (assistant_settings.translate_model; the Edge Function reads it here, the same way
--     the assistant reads its model). Cost goes into assistant_usage, under the assistant's monthly cap.
--
-- Record paths (the only sources; nothing else can be translated):
--   msg/<message id>            body            messages the person can open (0029 msg_access), not deleted/removed
--   time/<entry id>             notes           time entries the person can read (own, or owner/admin/office)
--   gnote/<guest note id>       title, details  schedule notes from clients and subs (0013 read rule)
--   hub/projects/<p>/punch/<id>        title, description
--   hub/projects/<p>/rfis/<id>         subject, question, answer
--   hub/projects/<p>/guestphotos/<id>  note (the caption a client or sub typed with a photo)
-- Every function re-reads the record with the same rule its own screens use, AS THE SIGNED-IN PERSON. Staff only in
-- this version (clients and subs later). Nobody writes the tables directly: only the functions below.
-- Retention: deleted with the record (and when a message is deleted or removed), and after 1 year.

-- ---------- settings ----------
alter table public.assistant_settings
  add column if not exists translate_on boolean not null default false,
  add column if not exists translate_model text not null default 'claude-haiku-5-5' check (translate_model ~ '^[a-z0-9.-]{3,60}$');

-- ---------- tables ----------
create table public.text_translations (
  id            bigint generated always as identity primary key,
  company_id    uuid not null references public.companies (id) on delete cascade,
  path          text not null check (char_length(path) <= 300 and path ~ '^(msg|time|gnote|hub)/[A-Za-z0-9_.~:@+/-]+$'),
  field         text not null check (field ~ '^[a-z]{1,20}$'),
  lang          text not null check (lang in ('en', 'es')),           -- the reader's language (target)
  src_lang      text not null check (src_lang in ('en', 'es')),       -- what the model says the original was written in
  src_hash      text not null check (src_hash ~ '^[0-9a-f]{64}$'),    -- sha256 of the original it was made from
  text          text not null check (char_length(text) <= 12000),
  unsure        jsonb not null default '[]'::jsonb check (jsonb_typeof(unsure) = 'array' and pg_column_size(unsure) <= 16384),
  created_by    uuid references auth.users (id) on delete set null,
  corrected_by  uuid references auth.users (id) on delete set null,   -- "Fix translation"
  created_at    timestamptz not null default now(),
  unique (company_id, path, field, lang)
);
create index text_translations_age on public.text_translations (company_id, created_at);

create table public.translation_terms (
  id          uuid primary key default gen_random_uuid(),
  company_id  uuid not null references public.companies (id) on delete cascade,
  term        text not null check (char_length(btrim(term)) between 1 and 80 and term !~ '[\r\n]'),
  meaning     text not null check (char_length(btrim(meaning)) between 1 and 200 and meaning !~ '[\r\n]'),
  added_by    uuid references auth.users (id) on delete set null,
  created_at  timestamptz not null default now()
);
create unique index translation_terms_one on public.translation_terms (company_id, lower(term));

-- the Hub's "who last changed this field" lookup (own text is never translated)
create index if not exists hub_changes_company_path on public.hub_changes (company_id, path, seq desc);

-- ---------- the source text, as the signed-in person may read it ----------
-- (text, author) or no row. Same rule as each record's own screens.
create or replace function private.translation_source(cid uuid, p_path text, p_field text)
returns table (txt text, author uuid)
language plpgsql stable security definer set search_path = '' as $$
declare kind text := split_part(coalesce(p_path, ''), '/', 1); rest text; me uuid := (select auth.uid()); d public.hub_docs; v jsonb;
begin
  if me is null or cid is null or not private.is_staff(cid) or p_field is null then return; end if;
  rest := substr(p_path, length(kind) + 2);
  if kind in ('msg', 'time', 'gnote') and rest !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then return; end if;
  if kind = 'msg' then
    if p_field <> 'body' then return; end if;
    return query select m.body, m.author_id from public.messages m
      where m.id = rest::uuid and m.company_id = cid and m.kind = 'text' and m.deleted_at is null and m.redacted_at is null
        and private.msg_access(m.conversation_id) is not null;
  elsif kind = 'time' then
    if p_field <> 'notes' then return; end if;
    return query select e.notes, e.user_id from public.time_entries e
      where e.id = rest::uuid and e.company_id = cid and (e.user_id = me or private.is_manager(cid));
  elsif kind = 'gnote' then
    if p_field not in ('title', 'details') then return; end if;
    return query select case when p_field = 'title' then g.title else g.details end, g.author_id from public.guest_notes g
      where g.id = rest::uuid and g.company_id = cid and (g.author_id = me or private.is_project_staff(cid, g.project_id));
  elsif kind = 'hub' then
    if rest !~ '^projects/[A-Za-z0-9_.~:@+-]{1,200}/(punch|rfis|guestphotos)/[A-Za-z0-9_.~:@+-]{1,200}$'
       or rest ~ '(^|/)\.\.?(/|$)' then return; end if;
    if not ((split_part(rest, '/', 3) = 'punch' and p_field in ('title', 'description'))
         or (split_part(rest, '/', 3) = 'rfis' and p_field in ('subject', 'question', 'answer'))
         or (split_part(rest, '/', 3) = 'guestphotos' and p_field = 'note')) then return; end if;
    select * into d from public.hub_docs h where h.company_id = cid and h.path = rest;
    if d.path is null then return; end if;
    v := private.assistant_visible(cid, d);
    if v is null or jsonb_typeof(v -> p_field) <> 'string' then return; end if;
    return query select v ->> p_field,
      (select c.actor from public.hub_changes c where c.company_id = cid and c.path = rest
          and (c.before ->> p_field) is distinct from (c.after ->> p_field) order by c.seq desc limit 1);
  end if;
end $$;
revoke all on function private.translation_source(uuid, text, text) from public, anon;
grant execute on function private.translation_source(uuid, text, text) to authenticated;

create or replace function private.translation_hash(t text)
returns text language sql immutable set search_path = '' as $$ select encode(pg_catalog.sha256(convert_to(coalesce(t, ''), 'UTF8')), 'hex') $$;

-- may the signed-in person read this translation row? (they must be able to read the original)
create or replace function private.translation_can_read(cid uuid, p_path text, p_field text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from private.translation_source(cid, p_path, p_field))
$$;
revoke all on function private.translation_can_read(uuid, text, text) from public, anon;
grant execute on function private.translation_can_read(uuid, text, text) to authenticated;

-- ---------- RLS ----------
alter table public.text_translations enable row level security;
alter table public.translation_terms enable row level security;
revoke all on public.text_translations, public.translation_terms from public, anon, authenticated;
grant select on public.text_translations, public.translation_terms to authenticated;
create policy text_translations_read on public.text_translations for select to authenticated
  using (private.is_staff(company_id) and created_at > now() - interval '1 year'
         and private.translation_can_read(company_id, path, field));
create policy translation_terms_read on public.translation_terms for select to authenticated
  using (private.is_staff(company_id));
-- no insert/update/delete policies: writes only through the functions below

-- ---------- reads (the Edge Function, as the person) ----------
-- Switches, the model and the word list.
create or replace function public.translation_config(p_company uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_staff(p_company) then raise exception 'Not allowed' using errcode = '42501'; end if;
  return jsonb_build_object(
    'on', coalesce((select s.translate_on from public.assistant_settings s where s.company_id = p_company), false),
    'mine', coalesce((select p.prefs ->> 'translate' from public.user_preferences p where p.user_id = (select auth.uid())), 'on') <> 'off',
    'model', coalesce((select s.translate_model from public.assistant_settings s where s.company_id = p_company), 'claude-haiku-5-5'),
    'terms', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'term', t.term, 'meaning', t.meaning) order by lower(t.term))
                         from (select * from public.translation_terms where company_id = p_company order by created_at desc limit 300) t), '[]'::jsonb));
end $$;

-- For each {path, field} the person can read: the original, its hash, whether it is their own, and the cached
-- translation into p_lang if one was made from this exact text in the last year. Unreadable items are left out.
create or replace function public.translation_lookup(p_company uuid, p_items jsonb, p_lang text)
returns table (path text, field text, src text, src_hash text, mine boolean, src_lang text, translated text, unsure jsonb)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_staff(p_company) then raise exception 'Not allowed' using errcode = '42501'; end if;
  if p_lang not in ('en', 'es') or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) > 60 then raise exception 'Bad request'; end if;
  return query
    select i.p, i.f, s.txt, private.translation_hash(s.txt), coalesce(s.author = (select auth.uid()), false), t.src_lang, t.text, t.unsure
      from (select distinct x ->> 'path' p, x ->> 'field' f from jsonb_array_elements(p_items) x
             where jsonb_typeof(x -> 'path') = 'string' and jsonb_typeof(x -> 'field') = 'string') i
      cross join lateral private.translation_source(p_company, i.p, i.f) s
      left join public.text_translations t on t.company_id = p_company and t.path = i.p and t.field = i.f and t.lang = p_lang
             and t.src_hash = private.translation_hash(s.txt) and t.created_at > now() - interval '1 year'
     where s.txt is not null and btrim(s.txt) <> '';
end $$;

-- ---------- writes ----------
-- Save one translation (the Edge Function, as the person who asked). Re-checks: switches on, the person can read the
-- original, it isn't their own text, and the original is still the text that was translated (hash).
create or replace function public.translation_save(p_company uuid, p_path text, p_field text, p_lang text, p_hash text,
                                                   p_src_lang text, p_text text, p_unsure jsonb default '[]'::jsonb)
returns boolean language plpgsql volatile security definer set search_path = '' as $$
declare s record; me uuid := (select auth.uid());
begin
  if not private.is_staff(p_company) then raise exception 'Not allowed' using errcode = '42501'; end if;
  if not coalesce((select translate_on from public.assistant_settings where company_id = p_company), false) then
    raise exception 'Translation is off for this company' using errcode = '42501';
  end if;
  select * into s from private.translation_source(p_company, p_path, p_field) limit 1;
  if s.txt is null then raise exception 'Not allowed' using errcode = '42501'; end if;
  if s.author = me then raise exception 'Your own text is not translated' using errcode = '42501'; end if;
  if private.translation_hash(s.txt) <> p_hash then return false; end if;    -- edited since: skip, translate again later
  if p_lang not in ('en', 'es') or p_src_lang not in ('en', 'es') or coalesce(char_length(p_text), 0) = 0
     or char_length(p_text) > 12000 then raise exception 'Bad translation'; end if;
  if jsonb_typeof(coalesce(p_unsure, '[]'::jsonb)) <> 'array' or jsonb_array_length(coalesce(p_unsure, '[]'::jsonb)) > 10
     or pg_column_size(coalesce(p_unsure, '[]'::jsonb)) > 16384 then raise exception 'Bad translation'; end if;
  if (select count(*) from public.text_translations t where t.company_id = p_company and t.created_by = me
        and t.created_at > now() - interval '1 hour') >= 2000 then
    raise exception 'Too many translations; try again later';
  end if;
  -- retention: anything older than a year goes
  delete from public.text_translations t where t.company_id = p_company and t.created_at < now() - interval '1 year';
  insert into public.text_translations (company_id, path, field, lang, src_lang, src_hash, text, unsure, created_by)
  values (p_company, p_path, p_field, p_lang, p_src_lang, p_hash, p_text, coalesce(p_unsure, '[]'::jsonb), me)
  on conflict (company_id, path, field, lang) do update set src_lang = excluded.src_lang, src_hash = excluded.src_hash,
    text = excluded.text, unsure = excluded.unsure, created_by = excluded.created_by, corrected_by = null, created_at = now();
  return true;
end $$;

-- "Fix translation": anyone who can read the original types the right meaning; it replaces the cached translation
-- (the original is untouched; "Show original" still shows it).
create or replace function public.translation_fix(p_company uuid, p_path text, p_field text, p_lang text, p_text text)
returns boolean language plpgsql volatile security definer set search_path = '' as $$
declare s record; me uuid := (select auth.uid()); n int;
begin
  if not private.is_staff(p_company) then raise exception 'Not allowed' using errcode = '42501'; end if;
  select * into s from private.translation_source(p_company, p_path, p_field) limit 1;
  if s.txt is null then raise exception 'Not allowed' using errcode = '42501'; end if;
  if char_length(btrim(coalesce(p_text, ''))) = 0 or char_length(p_text) > 12000 then raise exception 'Bad translation'; end if;
  update public.text_translations t set text = btrim(p_text), unsure = '[]'::jsonb, corrected_by = me
   where t.company_id = p_company and t.path = p_path and t.field = p_field and t.lang = p_lang
     and t.src_hash = private.translation_hash(s.txt);
  get diagnostics n = row_count;
  return n > 0;
end $$;

-- The company word list: owner/admin/office only.
create or replace function public.translation_term_add(p_company uuid, p_term text, p_meaning text)
returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare id uuid;
begin
  if not private.is_manager(p_company) then raise exception 'Only the office can change the word list' using errcode = '42501'; end if;
  if (select count(*) from public.translation_terms where company_id = p_company) >= 300 then raise exception 'The word list is full (300 words)'; end if;
  insert into public.translation_terms (company_id, term, meaning, added_by)
  values (p_company, btrim(p_term), btrim(p_meaning), (select auth.uid()))
  on conflict (company_id, lower(term)) do update set meaning = excluded.meaning, added_by = excluded.added_by, created_at = now()
  returning translation_terms.id into id;
  return id;
end $$;

create or replace function public.translation_term_remove(p_company uuid, p_id uuid)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  if not private.is_manager(p_company) then raise exception 'Only the office can change the word list' using errcode = '42501'; end if;
  delete from public.translation_terms where company_id = p_company and id = p_id;
end $$;

-- The company switch: owner/admin.
create or replace function public.translation_set(p_company uuid, p_on boolean)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  if not private.is_admin(p_company) then raise exception 'Not allowed' using errcode = '42501'; end if;
  insert into public.assistant_settings (company_id, translate_on) values (p_company, coalesce(p_on, false))
  on conflict (company_id) do update set translate_on = excluded.translate_on, updated_at = now();
end $$;

revoke all on function public.translation_config(uuid), public.translation_lookup(uuid, jsonb, text),
  public.translation_save(uuid, text, text, text, text, text, text, jsonb), public.translation_fix(uuid, text, text, text, text),
  public.translation_term_add(uuid, text, text), public.translation_term_remove(uuid, uuid), public.translation_set(uuid, boolean)
  from public, anon;
grant execute on function public.translation_config(uuid), public.translation_lookup(uuid, jsonb, text),
  public.translation_save(uuid, text, text, text, text, text, text, jsonb), public.translation_fix(uuid, text, text, text, text),
  public.translation_term_add(uuid, text, text), public.translation_term_remove(uuid, uuid), public.translation_set(uuid, boolean)
  to authenticated;

-- ---------- retention: a translation goes with its record ----------
create or replace function private.translation_forget()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_table_name = 'messages' then
    if tg_op = 'DELETE' or new.deleted_at is not null or new.redacted_at is not null then
      delete from public.text_translations where company_id = old.company_id and path = 'msg/' || old.id;
    end if;
  elsif tg_table_name = 'time_entries' then
    delete from public.text_translations where company_id = old.company_id and path = 'time/' || old.id;
  elsif tg_table_name = 'guest_notes' then
    delete from public.text_translations where company_id = old.company_id and path = 'gnote/' || old.id;
  elsif tg_table_name = 'hub_docs' then
    delete from public.text_translations where company_id = old.company_id and path = 'hub/' || old.path;
  end if;
  return null;
end $$;
create trigger translation_forget after delete on public.messages for each row execute function private.translation_forget();
create trigger translation_forget_hidden after update of deleted_at, redacted_at on public.messages for each row
  when (new.deleted_at is not null or new.redacted_at is not null) execute function private.translation_forget();
create trigger translation_forget after delete on public.time_entries for each row execute function private.translation_forget();
create trigger translation_forget after delete on public.guest_notes for each row execute function private.translation_forget();
create trigger translation_forget after delete on public.hub_docs for each row execute function private.translation_forget();
