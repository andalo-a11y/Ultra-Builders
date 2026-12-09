-- 0035: 3D walkthroughs (owner decisions 2026-12-09; plan docs/plans/walkthrough.md; DATA-MAP §8v-w).
-- NOT APPLIED to production by Claude: the owner runs this file after OK-ing the DATA-MAP rows
-- ("owner decisions 2026-12-09; awaiting owner OK to run the SQL"). 0030 (walkthrough_models) is already live, so every
-- change is here. The website keeps working without this file: the Walkthroughs page then says "not set up yet".
--
-- What changes on walkthrough_models (a client's house layout drawn from their plans: C1):
--   * READ: owner/admin/office see every walkthrough; field staff only those of projects they are assigned to (the same
--     rule as plan sheets, private.is_project_staff). 0030 let every staff member read every model.
--   * WRITE: owner/admin/office only, through the functions below (build/save, Draft -> Reviewed, share with the client,
--     archive / restore, delete a draft). Nobody writes the table directly.
--   * STATUS: draft -> reviewed. Only a Reviewed, not archived walkthrough can be shared with the client, and only
--     through the client's portal sign-in (walkthrough_portal_list / walkthrough_portal_get): never an open link.
--     Saving a change to a Reviewed walkthrough puts it back to Draft and stops the sharing until it is reviewed again.
--   * PLAN SET / SPEC BOOK: the Hub document + PDF the walkthrough was built from, and the optional spec book.
--   * AI SPEND: every build logs its real token use and cost; a build stops at $10 (walkthrough_ai_spend refuses more).
--     The company's monthly assistant budget (assistant_settings / assistant_budget) also applies.
--   * RETENTION: walkthroughs stay with their project (deleted with the project or company; the 7-year project hold),
--     no longer "3 years after creation". A Draft nobody changed for 90 days is ARCHIVED (hidden from lists, kept,
--     restorable), never deleted by age.
-- Attack tests: supabase/tests/walkthroughs.sql (and estimator.sql, updated for the new read rule).

-- ---------- columns ----------
alter table public.walkthrough_models
  add column if not exists project_id    uuid references public.projects (id) on delete cascade,
  add column if not exists doc_id        text check (doc_id is null or doc_id ~ '^[A-Za-z0-9_.~:@+-]{1,200}$'),
  add column if not exists spec_doc_id   text check (spec_doc_id is null or spec_doc_id ~ '^[A-Za-z0-9_.~:@+-]{1,200}$'),
  add column if not exists spec_file_id  text check (spec_file_id is null or spec_file_id ~ '^[0-9a-f]{32}$'),
  add column if not exists status        text not null default 'draft' check (status in ('draft', 'reviewed')),
  add column if not exists client_shared boolean not null default false,
  add column if not exists look          text not null default 'neutral' check (look in ('neutral', 'appel')),
  add column if not exists source        text not null default 'build' check (source in ('build', 'import')),
  add column if not exists meta          jsonb not null default '{}'::jsonb
                                         check (jsonb_typeof(meta) = 'object' and octet_length(meta::text) <= 262144 and private.no_c3(meta::text)),
  add column if not exists ai_calls      int not null default 0 check (ai_calls between 0 and 1000),
  add column if not exists ai_in_tokens  bigint not null default 0 check (ai_in_tokens between 0 and 1000000000),
  add column if not exists ai_out_tokens bigint not null default 0 check (ai_out_tokens between 0 and 1000000000),
  add column if not exists ai_cost_usd   numeric(10,4) not null default 0 check (ai_cost_usd between 0 and 1000),
  add column if not exists archived_at   timestamptz,
  add column if not exists created_by    uuid references auth.users (id) on delete set null,
  add column if not exists updated_by    uuid references auth.users (id) on delete set null,
  add column if not exists updated_at    timestamptz not null default now(),
  add column if not exists reviewed_by   uuid references auth.users (id) on delete set null,
  add column if not exists reviewed_at   timestamptz,
  add column if not exists shared_by     uuid references auth.users (id) on delete set null,
  add column if not exists shared_at     timestamptz;
alter table public.walkthrough_models drop constraint if exists walkthrough_share_reviewed;
alter table public.walkthrough_models add constraint walkthrough_share_reviewed
  check (not client_shared or (status = 'reviewed' and archived_at is null));
create index if not exists walkthrough_models_project on public.walkthrough_models (company_id, project_id);
comment on table public.walkthrough_models is 'DATA-MAP §8v-w (0035). 3D walkthroughs (C1: the client''s house layout). Managers all; field staff assigned projects; a client only Reviewed + shared ones through their portal. Written only through walkthrough_* functions.';

-- A walkthrough's project must be in its own company (backstop for every writer, the import included).
create or replace function private.walkthrough_guard()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.project_id is not null and not exists (select 1 from public.projects p where p.id = new.project_id and p.company_id = new.company_id) then
    raise exception 'That project isn''t in this company' using errcode = '42501';
  end if;
  if tg_op = 'UPDATE' and new.company_id <> old.company_id then raise exception 'Not allowed' using errcode = '42501'; end if;
  return new;
end $$;
drop trigger if exists walkthrough_guard on public.walkthrough_models;
create trigger walkthrough_guard before insert or update on public.walkthrough_models for each row execute function private.walkthrough_guard();

-- ---------- read rule ----------
drop policy if exists walkthrough_models_staff_read on public.walkthrough_models;
create policy walkthrough_models_staff_read on public.walkthrough_models for select to authenticated
  using (case when project_id is null then private.is_manager(company_id) else private.is_project_staff(company_id, project_id) end);
revoke all on public.walkthrough_models from anon, authenticated;
grant select on public.walkthrough_models to authenticated;

-- ---------- helpers ----------
create or replace function private.walkthrough_build_cap() returns numeric language sql immutable set search_path = '' as $$ select 10::numeric $$;

-- The walkthrough row, if the caller is owner/admin/office of its company; else "Not allowed".
create or replace function private.walkthrough_manage(p_id uuid)
returns public.walkthrough_models language plpgsql stable security definer set search_path = '' as $$
declare w public.walkthrough_models;
begin
  select * into w from public.walkthrough_models where id = p_id;
  if w.id is null or not private.is_manager(w.company_id) then raise exception 'Not allowed' using errcode = '42501'; end if;
  return w;
end $$;

-- A PDF stored in hub-files, not money, attached to the Hub document projects/<ref>/documents/<doc>.
create or replace function private.walkthrough_pdf_ok(p_company uuid, p_ref text, p_doc text, p_file text)
returns boolean language sql stable security definer set search_path = '' as $$
  select p_doc ~ '^[A-Za-z0-9_.~:@+-]{1,200}$' and p_file ~ '^[0-9a-f]{32}$'
     and exists (select 1 from public.hub_docs d where d.company_id = p_company and d.path = 'projects/' || p_ref || '/documents/' || p_doc and not d.money
                   and private.hub_att_files(d.data->'attachments') @> jsonb_build_array(jsonb_build_object('id', p_file)))
     and exists (select 1 from public.hub_files f where f.company_id = p_company and f.id = p_file and f.stored and not f.money and f.content_type = 'application/pdf')
$$;

-- The model a viewer draws: an object with 1-12 levels, at most 4 MB, room names free of C3 numbers.
create or replace function private.walkthrough_model_ok(m jsonb)
returns boolean language plpgsql immutable set search_path = '' as $$
declare l jsonb; lb jsonb;
begin
  if m is null or jsonb_typeof(m) <> 'object' or octet_length(m::text) > 4000000 then return false; end if;
  if jsonb_typeof(m->'levels') <> 'array' or jsonb_array_length(m->'levels') not between 1 and 12 then return false; end if;
  for l in select value from jsonb_array_elements(m->'levels') loop
    if jsonb_typeof(l) <> 'object' or jsonb_typeof(l->'name') <> 'string' or not private.no_c3(l->>'name') then return false; end if;
    for lb in select value from jsonb_array_elements(case when jsonb_typeof(l->'labels') = 'array' then l->'labels' else '[]' end) loop
      if jsonb_typeof(lb) <> 'array' or not private.no_c3(lb->>0) or char_length(coalesce(lb->>0, '')) > 80 then return false; end if;
    end loop;
  end loop;
  return true;
end $$;

-- ---------- build / save (owner, admin, office) ----------
-- New (p_id null): a Draft on the Hub project p_project_ref. Existing: replaced, back to Draft, sharing stopped.
create or replace function public.walkthrough_save(p_company uuid, p_id uuid, p_project_ref text, p_title text, p_doc text, p_file text,
  p_spec_doc text, p_spec_file text, p_sheets text[], p_model jsonb, p_meta jsonb, p_warnings text[])
returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare pid uuid; w public.walkthrough_models; me uuid := (select auth.uid()); nid uuid;
begin
  if me is null or not private.is_manager(p_company) then raise exception 'Not allowed' using errcode = '42501'; end if;
  if p_project_ref is null or p_project_ref !~ '^[A-Za-z0-9_.~:@+-]{1,200}$'
     or not exists (select 1 from public.hub_docs where company_id = p_company and path = 'projects/' || p_project_ref) then
    raise exception 'Unknown project' using errcode = '22023';
  end if;
  pid := public.project_for_hub(p_company, p_project_ref);
  if (p_file is not null and not private.walkthrough_pdf_ok(p_company, p_project_ref, p_doc, p_file))
     or (p_file is null and p_doc is not null) then
    raise exception 'That plan set isn''t on this project''s documents' using errcode = '22023';
  end if;
  if (p_spec_file is not null and not private.walkthrough_pdf_ok(p_company, p_project_ref, p_spec_doc, p_spec_file))
     or (p_spec_file is null and p_spec_doc is not null) then
    raise exception 'That spec book isn''t on this project''s documents' using errcode = '22023';
  end if;
  if not private.walkthrough_model_ok(p_model) then raise exception 'The model is not valid' using errcode = '22023'; end if;
  if p_meta is not null and (jsonb_typeof(p_meta) <> 'object' or octet_length(p_meta::text) > 262144 or not private.no_c3(p_meta::text)) then
    raise exception 'The build notes are not valid' using errcode = '22023';
  end if;
  if p_id is null then
    insert into public.walkthrough_models (company_id, project_ref, project_id, title, doc_id, source_file_id, spec_doc_id, spec_file_id, sheets,
      model, meta, warnings, look, created_by, updated_by)
    values (p_company, p_project_ref, pid, btrim(p_title), p_doc, p_file, p_spec_doc, p_spec_file, coalesce(p_sheets, '{}'), p_model,
      coalesce(p_meta, '{}'), coalesce(p_warnings, '{}'), case when p_model->'site'->>'preset' = 'appel' then 'appel' else 'neutral' end, me, me)
    returning id into nid;
    return nid;
  end if;
  w := private.walkthrough_manage(p_id);
  if w.company_id <> p_company then raise exception 'Not allowed' using errcode = '42501'; end if;
  update public.walkthrough_models set project_ref = p_project_ref, project_id = pid, title = btrim(p_title), doc_id = p_doc, source_file_id = p_file,
    spec_doc_id = p_spec_doc, spec_file_id = p_spec_file, sheets = coalesce(p_sheets, '{}'), model = p_model, meta = coalesce(p_meta, '{}'),
    warnings = coalesce(p_warnings, '{}'), status = 'draft', client_shared = false, reviewed_by = null, reviewed_at = null,
    updated_by = me, updated_at = now()
  where id = p_id;
  return p_id;
end $$;

-- Draft <-> Reviewed. Back to Draft stops the client sharing.
create or replace function public.walkthrough_set_status(p_id uuid, p_status text)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare w public.walkthrough_models := private.walkthrough_manage(p_id); me uuid := (select auth.uid());
begin
  if p_status not in ('draft', 'reviewed') then raise exception 'Bad status' using errcode = '22023'; end if;
  if p_status = 'reviewed' and w.archived_at is not null then raise exception 'Restore it first' using errcode = '22023'; end if;
  update public.walkthrough_models set status = p_status,
    reviewed_by = case when p_status = 'reviewed' then me end, reviewed_at = case when p_status = 'reviewed' then now() end,
    client_shared = case when p_status = 'reviewed' then client_shared else false end,
    updated_by = me, updated_at = now()
  where id = p_id;
end $$;

-- Show / stop showing it on the client's portal ("Walkthrough" page). Reviewed only.
create or replace function public.walkthrough_share(p_id uuid, p_on boolean)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare w public.walkthrough_models := private.walkthrough_manage(p_id); me uuid := (select auth.uid());
begin
  if coalesce(p_on, false) and (w.status <> 'reviewed' or w.archived_at is not null) then
    raise exception 'Only a Reviewed walkthrough can be shared with the client' using errcode = '22023';
  end if;
  update public.walkthrough_models set client_shared = coalesce(p_on, false),
    shared_by = case when coalesce(p_on, false) then me end, shared_at = case when coalesce(p_on, false) then now() end
  where id = p_id;
end $$;

-- Archive (hidden from the lists, kept, restorable) or restore.
create or replace function public.walkthrough_archive(p_id uuid, p_on boolean)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare w public.walkthrough_models := private.walkthrough_manage(p_id);
begin
  update public.walkthrough_models set archived_at = case when coalesce(p_on, false) then coalesce(w.archived_at, now()) end,
    client_shared = case when coalesce(p_on, false) then false else client_shared end,
    updated_at = case when coalesce(p_on, false) then updated_at else now() end   -- a restored draft gets another 90 days
  where id = p_id;
end $$;

-- Delete a Draft (a Reviewed walkthrough stays with the project's records; archive it instead).
create or replace function public.walkthrough_delete(p_id uuid)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare w public.walkthrough_models := private.walkthrough_manage(p_id);
begin
  if w.status <> 'draft' then raise exception 'Only a Draft can be deleted; archive a Reviewed walkthrough instead' using errcode = '22023'; end if;
  delete from public.walkthrough_models where id = p_id;
end $$;

-- ---------- AI spend per build (owner: "$10 per build: stop and report if reached; log the real token usage") ----------
-- Before each AI request: may this build spend more? Also the company's monthly assistant budget and model.
create or replace function public.walkthrough_ai_check(p_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare w public.walkthrough_models := private.walkthrough_manage(p_id); b record;
begin
  select * into b from public.assistant_budget(w.company_id);
  return jsonb_build_object('spent', w.ai_cost_usd, 'cap', private.walkthrough_build_cap(), 'calls', w.ai_calls,
    'in', w.ai_in_tokens, 'out', w.ai_out_tokens, 'month_spent', b.spent_usd, 'month_cap', b.cap_usd, 'model', b.model,
    'ok', w.ai_cost_usd < private.walkthrough_build_cap() and b.spent_usd < b.cap_usd and w.archived_at is null);
end $$;
-- After each AI request: the real tokens and cost, on the build and in the company's usage log (monthly budget).
create or replace function public.walkthrough_ai_spend(p_id uuid, p_model text, p_in bigint, p_out bigint, p_cost numeric)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare w public.walkthrough_models := private.walkthrough_manage(p_id);
begin
  if p_in is null or p_out is null or p_cost is null or p_in not between 0 and 50000000 or p_out not between 0 and 50000000
     or p_cost not between 0 and 1000 or p_model !~ '^[a-z0-9.-]{3,60}$' then
    raise exception 'Bad usage' using errcode = '22023';
  end if;
  insert into public.assistant_usage (company_id, user_id, model, input_tokens, output_tokens, cost_usd)
  values (w.company_id, (select auth.uid()), p_model, p_in, p_out, p_cost);
  update public.walkthrough_models set ai_calls = least(ai_calls + 1, 1000), ai_in_tokens = ai_in_tokens + p_in, ai_out_tokens = ai_out_tokens + p_out,
    ai_cost_usd = least(ai_cost_usd + p_cost, 1000)
  where id = p_id returning * into w;
  return jsonb_build_object('spent', w.ai_cost_usd, 'cap', private.walkthrough_build_cap(), 'calls', w.ai_calls, 'in', w.ai_in_tokens, 'out', w.ai_out_tokens,
    'stop', w.ai_cost_usd >= private.walkthrough_build_cap());
end $$;

-- ---------- the client's portal: Reviewed + shared walkthroughs of their own projects, view only ----------
-- Clients only (a portal for a contact of kind "client"); never subs, architects, other companies or signed-out people.
create or replace function private.walkthrough_portal_rows(p_company uuid)
returns setof public.walkthrough_models language sql stable security definer set search_path = '' as $$
  select m.* from public.walkthrough_models m
    join public.portals po on po.id = private.my_portal(p_company) and po.company_id = m.company_id
    join public.contacts c on c.id = po.contact_id and c.kind = 'client'
    join public.portal_projects pp on pp.portal_id = po.id and pp.project_id = m.project_id
    join public.project_guests g on g.project_id = m.project_id and g.user_id = (select auth.uid()) and g.portal_id = po.id
   where m.company_id = p_company and m.status = 'reviewed' and m.client_shared and m.archived_at is null
$$;
create or replace function public.walkthrough_portal_list(p_company uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'title', m.title, 'project', p.name, 'ref', p.hub_ref, 'updated', m.updated_at)
           order by p.name, m.title), '[]'::jsonb)
  from private.walkthrough_portal_rows(p_company) m join public.projects p on p.id = m.project_id
$$;
-- The model only: never the build notes, warnings, sheets, AI spend or who built it.
create or replace function public.walkthrough_portal_get(p_company uuid, p_id uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', m.id, 'title', m.title, 'project', p.name, 'model', m.model)
  from private.walkthrough_portal_rows(p_company) m join public.projects p on p.id = m.project_id where m.id = p_id
$$;

-- ---------- import (the Appel walkthrough) through the Projects-app sync key, like estimator_sync_estimate ----------
-- Replaces its own earlier import of the same title on that project; arrives Reviewed (it was reviewed as an artifact),
-- NOT shared with the client (the office decides that in the app).
create or replace function public.walkthrough_sync_import(p_project text, p_title text, p_model jsonb, p_meta jsonb)
returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare cid uuid := private.hub_sync_company(); d jsonb; pid uuid; nid uuid;
begin
  if cid is null then raise exception 'not allowed' using errcode = '42501'; end if;
  if p_project is null or p_project !~ '^[A-Za-z0-9_.~:@+-]{1,200}$' then raise exception 'bad project' using errcode = '22023'; end if;
  select data into d from public.hub_docs where company_id = cid and path = 'projects/' || p_project;
  if d is null then raise exception 'no such Hub project: %', p_project using errcode = '22023'; end if;
  if not private.walkthrough_model_ok(p_model) then raise exception 'bad model' using errcode = '22023'; end if;
  select id into pid from public.projects where company_id = cid and hub_ref = p_project;
  if pid is null then
    insert into public.projects (company_id, name, address, status, hub_ref)
    values (cid, left(coalesce(nullif(d->>'name', ''), p_project), 160), left(nullif(d->>'address', ''), 300), 'active', p_project)
    returning id into pid;
  end if;
  delete from public.walkthrough_models where company_id = cid and project_id = pid and title = btrim(p_title) and source = 'import';
  insert into public.walkthrough_models (company_id, project_ref, project_id, title, model, meta, status, reviewed_at, look, source)
  values (cid, p_project, pid, btrim(p_title), p_model, coalesce(p_meta, '{}'), 'reviewed', now(),
    case when p_model->'site'->>'preset' = 'appel' then 'appel' else 'neutral' end, 'import')
  returning id into nid;
  return nid;
end $$;

-- ---------- retention: walkthroughs stay with the project; unused drafts are archived, never deleted by age ----------
create or replace function public.walkthrough_retention(p_at timestamptz default now())
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare n int;
begin
  update public.walkthrough_models set archived_at = p_at, client_shared = false
   where status = 'draft' and archived_at is null and updated_at < p_at - interval '90 days';
  get diagnostics n = row_count;
  return jsonb_build_object('walkthroughs_archived', n);
end $$;
-- 0030's estimator clean-up deleted walkthroughs 3 years after they were made: no longer (owner 2026-12-09).
create or replace function public.estimator_retention(p_at timestamptz default now())
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare r jsonb := '{}'::jsonb; n int;
begin
  delete from public.cost_observations where status = 'rejected' and decided_at < p_at - interval '400 days';
  get diagnostics n = row_count; r := r || jsonb_build_object('cost_observations', n);
  perform set_config('estimator.sync', 'on', true);
  delete from public.takeoffs where status = 'archived' and updated_at < p_at - interval '7 years';
  get diagnostics n = row_count; r := r || jsonb_build_object('takeoffs', n);
  perform set_config('estimator.sync', 'off', true);
  return r || public.walkthrough_retention(p_at);
end $$;

-- ---------- grants ----------
revoke all on function private.walkthrough_guard(), private.walkthrough_build_cap(), private.walkthrough_manage(uuid),
  private.walkthrough_pdf_ok(uuid, text, text, text), private.walkthrough_model_ok(jsonb), private.walkthrough_portal_rows(uuid) from public, anon;
grant execute on function private.walkthrough_build_cap(), private.walkthrough_manage(uuid), private.walkthrough_pdf_ok(uuid, text, text, text),
  private.walkthrough_model_ok(jsonb), private.walkthrough_portal_rows(uuid) to authenticated;
revoke all on function public.walkthrough_save(uuid, uuid, text, text, text, text, text, text, text[], jsonb, jsonb, text[]),
  public.walkthrough_set_status(uuid, text), public.walkthrough_share(uuid, boolean), public.walkthrough_archive(uuid, boolean),
  public.walkthrough_delete(uuid), public.walkthrough_ai_check(uuid), public.walkthrough_ai_spend(uuid, text, bigint, bigint, numeric),
  public.walkthrough_portal_list(uuid), public.walkthrough_portal_get(uuid, uuid) from public, anon;
grant execute on function public.walkthrough_save(uuid, uuid, text, text, text, text, text, text, text[], jsonb, jsonb, text[]),
  public.walkthrough_set_status(uuid, text), public.walkthrough_share(uuid, boolean), public.walkthrough_archive(uuid, boolean),
  public.walkthrough_delete(uuid), public.walkthrough_ai_check(uuid), public.walkthrough_ai_spend(uuid, text, bigint, bigint, numeric),
  public.walkthrough_portal_list(uuid), public.walkthrough_portal_get(uuid, uuid) to authenticated;
revoke all on function public.walkthrough_sync_import(text, text, jsonb, jsonb) from public;
grant execute on function public.walkthrough_sync_import(text, text, jsonb, jsonb) to anon, authenticated, service_role;
revoke all on function public.walkthrough_retention(timestamptz), public.estimator_retention(timestamptz) from public, anon, authenticated;
grant execute on function public.walkthrough_retention(timestamptz), public.estimator_retention(timestamptz) to service_role;
