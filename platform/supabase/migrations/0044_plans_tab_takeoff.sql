-- 0044: Plans inside each Hub project, and the AI takeoff queue (owner approvals 2026-12-09; DATA-MAP §8ai;
-- plans docs/plans/messaging-and-plan-markup.md "Plans tab" and docs/plans/estimator.md Phase 4; runbook
-- docs/runbooks/takeoff-worker.md).
-- NOT APPLIED to production by Claude: the owner runs this file in the Supabase SQL editor after 0041 (it needs 0029
-- plan sheets and 0030 estimates). It changes no existing data.
--
-- 1. Plans tab (owner: "allow subs and other people to view plans within the project, much like we have the photo
--    preview … I okay it"). No new table. One read function:
--      plan_hub(company, hub project ref) → the website project id, the plan sets (Hub documents) and the sheets this
--      person may see. Staff on the project (owner/admin/office, field crew assigned to it) get every plan / spec
--      document with a PDF (to prepare sheets); a client, sub or architect of the project gets ONLY the sets with at
--      least one sheet that private.plan_sheet_visible (0029) already lets them see — the same rule as the /plans
--      viewer and /_blob, which uses hub_guest_file_ok (their portal must share that PDF). Guests get the set's title and
--      whether it is the current set (never its PDF list, revision letter, notes or "from"). Nothing is widened:
--      markups, comments and "Make RFI" stay the 0029 functions with their rules.
--
-- 2. AI takeoff (estimator Phase 4, option A: no new server). "Start takeoff" queues a job; a scheduled Claude session
--    (the company's own Claude account) picks it up with the company's Project Hub sync key, writes the estimate's lines
--    and notes, and marks the job done. New table takeoff_jobs (money people read; nobody writes directly):
--      takeoff_job_start / takeoff_job_cancel            owner, admin, office only (spend guard: 3 waiting or running
--                                                          per company, 10 started per 30 days, one per plan PDF)
--      takeoff_sync_next / _progress / _finish / _fail    the sync key only (scripts/takeoff-worker.mjs)
--      takeoff_sync_book                                  the sync key's own cost book (items + medians), read-only
--      takeoff_push_claim                                 service role only (the message-push Edge Function): one
--                                                          phone notification to the person who started the job
--    takeoff_sync_finish re-checks the owner's rule "never invent prices or quantities": a priced line must say where the
--    price came from (source_note), DB INVOICE / DB LEGACY lines must cite the cost book, a line without a quantity or
--    price is low confidence, and every low-confidence line is on the "Ask subs" list or named by an RFI note.
--    Estimates it makes have takeoffs.source = 'takeoff' and status 'pm_review' (a draft for an estimator to check).
-- Attack tests: supabase/tests/plans_takeoff.sql.

-- ======================================================================= 1. Plans tab
create or replace function public.plan_hub(p_company uuid, p_ref text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare me uuid := (select auth.uid()); p public.projects; staff boolean; pre text; sheets jsonb; sets jsonb;
begin
  if me is null or p_company is null or p_ref is null or p_ref !~ '^[A-Za-z0-9_.~:@+-]{1,200}$' or p_ref in ('.', '..') then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  select * into p from public.projects where company_id = p_company and hub_ref = p_ref order by created_at limit 1;
  if p.id is null then
    -- a Hub project with no website project yet: staff learn that; anyone else learns nothing
    if private.is_staff(p_company) then
      return jsonb_build_object('project', null, 'staff', true, 'canUpload', false, 'canTakeoff', false, 'sets', '[]'::jsonb, 'sheets', '[]'::jsonb);
    end if;
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  staff := private.is_project_staff(p.company_id, p.id);
  if not staff and not exists (select 1 from public.project_guests g where g.project_id = p.id and g.company_id = p.company_id and g.user_id = me) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'doc', s.doc_id, 'file', s.file_id, 'page', s.page, 'sheetNo', s.sheet_no,
           'title', s.title, 'width', s.width, 'height', s.height, 'thumb', s.thumb_id, 'preview', s.preview_id) order by s.doc_id, s.page), '[]'::jsonb)
    into sheets
    from public.plan_sheets s where s.project_id = p.id and private.plan_sheet_visible(s);
  pre := 'projects/' || p_ref || '/documents/';
  select coalesce(jsonb_agg(x.j order by x.cur desc, x.dt desc nulls last, x.title), '[]'::jsonb) into sets from (
    select coalesce(d.data->>'status', '') not in ('superseded', 'void') as cur, nullif(d.data->>'date', '') as dt, coalesce(d.data->>'title', '') as title,
      case when staff then jsonb_build_object('doc', d.doc_id, 'title', left(coalesce(nullif(d.data->>'title', ''), d.doc_id), 160),
             'type', left(coalesce(d.data->>'type', ''), 20), 'rev', left(coalesce(d.data->>'rev', ''), 20), 'status', left(coalesce(d.data->>'status', ''), 20),
             'date', left(coalesce(d.data->>'date', ''), 10), 'current', coalesce(d.data->>'status', '') not in ('superseded', 'void'),
             'sheets', (select count(*) from jsonb_array_elements(sheets) e where e->>'doc' = d.doc_id),
             'pdfs', (select coalesce(jsonb_agg(jsonb_build_object('id', f.id, 'name', left(f.name, 120)) order by f.name), '[]'::jsonb)
                        from public.hub_files f
                       where f.company_id = p.company_id and f.stored and not f.money and f.content_type = 'application/pdf'
                         and private.hub_att_files(d.data->'attachments') @> jsonb_build_array(jsonb_build_object('id', f.id))))
           else jsonb_build_object('doc', d.doc_id, 'title', left(coalesce(nullif(d.data->>'title', ''), d.doc_id), 160),
             'current', coalesce(d.data->>'status', '') not in ('superseded', 'void'),
             'sheets', (select count(*) from jsonb_array_elements(sheets) e where e->>'doc' = d.doc_id)) end as j
      from public.hub_docs d
     where d.company_id = p.company_id and not d.money and starts_with(d.path, pre) and d.parent = left(pre, -1)
       and (exists (select 1 from jsonb_array_elements(sheets) e where e->>'doc' = d.doc_id)
            or (staff and coalesce(d.data->>'type', '') in ('plans', 'spec')
                and exists (select 1 from public.hub_files f where f.company_id = p.company_id and f.stored and not f.money and f.content_type = 'application/pdf'
                              and private.hub_att_files(d.data->'attachments') @> jsonb_build_array(jsonb_build_object('id', f.id)))))
  ) x;
  return jsonb_build_object('project', p.id, 'staff', staff, 'canUpload', staff, 'canTakeoff', private.is_manager(p.company_id),
                            'sets', sets, 'sheets', sheets);
end $$;
comment on function public.plan_hub(uuid, text) is 'DATA-MAP §8ai. The Hub Plans tab: plan sets and the sheets this person may see (staff on the project; guests only sets with sheets plan_sheet_visible lets them see: title and current flag only).';

-- ======================================================================= 2. AI takeoff queue
alter table public.takeoffs drop constraint if exists takeoffs_source_check;
alter table public.takeoffs add constraint takeoffs_source_check check (source in ('app', 'import', 'takeoff'));

create table public.takeoff_jobs (
  id              uuid primary key default gen_random_uuid(),
  company_id      uuid not null references public.companies (id) on delete cascade,
  project_id      uuid not null references public.projects (id) on delete cascade,
  project_ref     text not null check (project_ref ~ '^[A-Za-z0-9_.~:@+-]{1,200}$'),
  name            text not null check (char_length(btrim(name)) between 1 and 160 and private.no_c3(name)),   -- the estimate's name
  plan_doc        text not null check (plan_doc ~ '^[A-Za-z0-9_.~:@+-]{1,200}$'),
  plan_file       text not null check (plan_file ~ '^[0-9a-f]{32}$'),
  spec_doc        text check (spec_doc is null or spec_doc ~ '^[A-Za-z0-9_.~:@+-]{1,200}$'),
  spec_file       text check (spec_file is null or spec_file ~ '^[0-9a-f]{32}$'),
  status          text not null default 'queued' check (status in ('queued', 'running', 'done', 'failed', 'cancelled')),
  started_by      uuid references auth.users (id) on delete set null,
  started_by_name text not null default '' check (char_length(started_by_name) <= 160),
  created_at      timestamptz not null default now(),
  claimed_at      timestamptz,
  finished_at     timestamptz,
  attempts        int not null default 0 check (attempts between 0 and 10),
  progress        text check (char_length(progress) <= 200 and private.no_c3(progress)),
  error           text check (char_length(error) <= 500 and private.no_c3(error)),
  takeoff_id      uuid references public.takeoffs (id) on delete set null,
  summary         jsonb not null default '{}' check (jsonb_typeof(summary) = 'object' and octet_length(summary::text) <= 4000),
  notified_at     timestamptz
);
create index takeoff_jobs_company on public.takeoff_jobs (company_id, status, created_at);
create index takeoff_jobs_project on public.takeoff_jobs (project_id, created_at desc);
comment on table public.takeoff_jobs is 'DATA-MAP §8ai. AI takeoff jobs (queued → running → done / failed). Money people read; owner/admin/office start; only the sync-key worker moves them.';
alter table public.takeoff_jobs enable row level security;
revoke all on public.takeoff_jobs from public, anon, authenticated;
grant select on public.takeoff_jobs to authenticated;
create policy takeoff_jobs_money_read on public.takeoff_jobs for select to authenticated using (private.can_money(company_id));

-- the spend guard (one place, so the page and the tests read the same numbers)
create or replace function private.takeoff_caps()
returns jsonb language sql immutable set search_path = '' as $$
  select jsonb_build_object('active', 3, 'per30days', 10, 'pages', 120)
$$;

-- A PDF that is a stored, non-money file on that very (non-money) document of that project.
create or replace function private.takeoff_pdf_ok(p_company uuid, p_ref text, p_doc text, p_file text)
returns boolean language sql stable security definer set search_path = '' as $$
  select p_doc ~ '^[A-Za-z0-9_.~:@+-]{1,200}$' and p_file ~ '^[0-9a-f]{32}$'
     and exists (select 1 from public.hub_docs d where d.company_id = p_company and d.path = 'projects/' || p_ref || '/documents/' || p_doc and not d.money
                   and private.hub_att_files(d.data->'attachments') @> jsonb_build_array(jsonb_build_object('id', p_file)))
     and exists (select 1 from public.hub_files f where f.company_id = p_company and f.id = p_file and f.stored and not f.money and f.content_type = 'application/pdf')
$$;

create or replace function public.takeoff_job_start(p_company uuid, p_ref text, p_doc text, p_file text, p_spec_doc text, p_spec_file text, p_name text)
returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare me uuid := (select auth.uid()); p public.projects; v uuid; who text; caps jsonb := private.takeoff_caps();
begin
  if me is null or p_company is null or not private.is_manager(p_company) then raise exception 'Only owner, admin or office can start a takeoff' using errcode = '42501'; end if;
  if p_ref is null or p_ref !~ '^[A-Za-z0-9_.~:@+-]{1,200}$' then raise exception 'Not allowed' using errcode = '42501'; end if;
  select * into p from public.projects where company_id = p_company and hub_ref = p_ref order by created_at limit 1;
  if p.id is null then raise exception 'This Hub project has no website project yet' using errcode = '22023'; end if;
  if not private.takeoff_pdf_ok(p_company, p_ref, p_doc, p_file) then raise exception 'That plan set isn''t a PDF on this project''s documents' using errcode = '22023'; end if;
  if (p_spec_doc is null) <> (p_spec_file is null) or (p_spec_doc is not null and not private.takeoff_pdf_ok(p_company, p_ref, p_spec_doc, p_spec_file)) then
    raise exception 'That spec book isn''t a PDF on this project''s documents' using errcode = '22023';
  end if;
  p_name := btrim(coalesce(p_name, ''));
  if char_length(p_name) not between 1 and 160 or not private.no_c3(p_name) then raise exception 'Give the estimate a name (up to 160 characters)' using errcode = '22023'; end if;
  -- serialize starts per company so the caps hold under double clicks
  perform 1 from public.companies where id = p_company for update;
  if exists (select 1 from public.takeoff_jobs where company_id = p_company and plan_file = p_file and status in ('queued', 'running')) then
    raise exception 'A takeoff of this plan set is already waiting or running' using errcode = '23505';
  end if;
  if (select count(*) from public.takeoff_jobs where company_id = p_company and status in ('queued', 'running')) >= (caps->>'active')::int then
    raise exception 'Three takeoffs are already waiting or running; wait for one to finish' using errcode = '54000';
  end if;
  if (select count(*) from public.takeoff_jobs where company_id = p_company and status <> 'cancelled' and created_at > now() - interval '30 days') >= (caps->>'per30days')::int then
    raise exception 'The limit of 10 takeoffs in 30 days is reached' using errcode = '54000';
  end if;
  select coalesce(nullif(btrim(full_name), ''), 'Staff') into who from public.profiles where id = me;
  insert into public.takeoff_jobs (company_id, project_id, project_ref, name, plan_doc, plan_file, spec_doc, spec_file, started_by, started_by_name)
  values (p_company, p.id, p_ref, p_name, p_doc, p_file, p_spec_doc, p_spec_file, me, left(coalesce(who, 'Staff'), 160))
  returning id into v;
  return v;
end $$;

create or replace function public.takeoff_job_cancel(p_job uuid)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare j public.takeoff_jobs;
begin
  select * into j from public.takeoff_jobs where id = p_job for update;
  if j.id is null or not private.is_manager(j.company_id) then raise exception 'Not allowed' using errcode = '42501'; end if;
  if j.status <> 'queued' then raise exception 'Only a waiting takeoff can be cancelled' using errcode = '22023'; end if;
  update public.takeoff_jobs set status = 'cancelled', finished_at = now(), notified_at = now() where id = j.id;
end $$;

-- ---------- the worker (sync key only) ----------
-- The next waiting job of the sync key's company: marks it running and returns what the worker needs. A job left
-- running for 4 hours is failed (the session died); finished jobs older than 400 days are removed (retention).
create or replace function public.takeoff_sync_next()
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare cid uuid := private.hub_sync_company(); j public.takeoff_jobs; pr text; st public.estimator_settings;
begin
  if cid is null then raise exception 'not allowed' using errcode = '42501'; end if;
  update public.takeoff_jobs set status = 'failed', finished_at = now(), error = 'Stopped: the takeoff session did not finish within 4 hours'
   where company_id = cid and status = 'running' and claimed_at < now() - interval '4 hours';
  delete from public.takeoff_jobs where company_id = cid and status in ('done', 'failed', 'cancelled') and coalesce(finished_at, created_at) < now() - interval '400 days';
  select * into j from public.takeoff_jobs where company_id = cid and status = 'queued' order by created_at limit 1 for update skip locked;
  if j.id is null then return null; end if;
  update public.takeoff_jobs set status = 'running', claimed_at = now(), attempts = attempts + 1, progress = 'Started', error = null where id = j.id;
  select left(coalesce(d.data->>'name', ''), 160) into pr from public.hub_docs d where d.company_id = cid and d.path = 'projects/' || j.project_ref;
  select * into st from public.estimator_settings where company_id = cid;
  return jsonb_build_object('id', j.id, 'name', j.name, 'project_ref', j.project_ref, 'project_name', coalesce(pr, ''),
    'plan', jsonb_build_object('doc', j.plan_doc, 'file', j.plan_file,
      'title', (select left(coalesce(d.data->>'title', ''), 160) from public.hub_docs d where d.company_id = cid and d.path = 'projects/' || j.project_ref || '/documents/' || j.plan_doc),
      'name', (select f.name from public.hub_files f where f.company_id = cid and f.id = j.plan_file)),
    'spec', case when j.spec_file is null then null else jsonb_build_object('doc', j.spec_doc, 'file', j.spec_file,
      'name', (select f.name from public.hub_files f where f.company_id = cid and f.id = j.spec_file)) end,
    'defaults', jsonb_build_object('fee_pct', coalesce(st.fee_pct, 15), 'contingency_pct', coalesce(st.contingency_pct, 12), 'escalation_pct', coalesce(st.escalation_pct, 4)),
    'caps', private.takeoff_caps(), 'started_by', j.started_by_name, 'created_at', j.created_at);
end $$;

create or replace function public.takeoff_sync_progress(p_job uuid, p_note text)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare cid uuid := private.hub_sync_company();
begin
  if cid is null then raise exception 'not allowed' using errcode = '42501'; end if;
  update public.takeoff_jobs set progress = left(btrim(coalesce(p_note, '')), 200) where id = p_job and company_id = cid and status = 'running';
  if not found then raise exception 'No running takeoff with that id' using errcode = '22023'; end if;
end $$;

create or replace function public.takeoff_sync_fail(p_job uuid, p_error text)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare cid uuid := private.hub_sync_company();
begin
  if cid is null then raise exception 'not allowed' using errcode = '42501'; end if;
  update public.takeoff_jobs set status = 'failed', finished_at = now(), error = left(btrim(coalesce(nullif(p_error, ''), 'Failed')), 500)
   where id = p_job and company_id = cid and status = 'running';
  if not found then raise exception 'No running takeoff with that id' using errcode = '22023'; end if;
end $$;

-- The sync key's cost book for the package passes: every item with its accepted-price count, median, latest price and
-- date, and the last 24 months' median (what estimates price from). Read-only; no vendor names or projects.
create or replace function public.takeoff_sync_book()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare cid uuid := private.hub_sync_company();
begin
  if cid is null then raise exception 'not allowed' using errcode = '42501'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_array(i.id, i.div, i.csi, i.category, i.name, i.unit, coalesce(s.n, 0), s.md, s.md24, s.la, s.dt, i.quote_only)
                     order by i.div, i.category, i.name, i.unit)
      from public.cost_items i
      left join (select o.item_id, count(*)::int as n,
                        round((percentile_cont(0.5) within group (order by o.unit_cost))::numeric, 4) as md,
                        round((percentile_cont(0.5) within group (order by o.unit_cost) filter (where o.observed_on > current_date - 730))::numeric, 4) as md24,
                        (array_agg(o.unit_cost order by o.observed_on desc, o.created_at desc))[1] as la,
                        max(o.observed_on) as dt
                   from public.cost_observations o
                  where o.company_id = cid and o.status = 'accepted' and o.item_id is not null and o.unit_cost is not null
                  group by o.item_id) s on s.item_id = i.id
     where i.company_id = cid and not i.retired), '[]'::jsonb);
end $$;

-- The finished takeoff: a new estimate (status pm_review, source takeoff) with its lines and notes, then the job is done.
-- p = {plan_set_label, livable_sf, gross_sf, facts, lines: [...], notes: [...], summary: {...}}; lines as takeoff_lines
-- (rate_cents in cents). The table checks apply to every row; on top of them (owner: never invent prices or quantities):
--   * a line with a rate must say where it came from (source_note, at least 8 characters);
--   * DB INVOICE / DB LEGACY lines must cite the cost book (an item id in trace.item_id of this company, or observation ids);
--   * a line without a quantity or a rate is low confidence ("Needs input");
--   * every low-confidence line is on the Ask subs list (ask_sub with a trade and a question) or named by an RFI note.
create or replace function public.takeoff_sync_finish(p_job uuid, p jsonb)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare cid uuid := private.hub_sync_company(); j public.takeoff_jobs; tid uuid; l jsonb; n jsonb; bad text; s jsonb; i int := 0;
begin
  if cid is null then raise exception 'not allowed' using errcode = '42501'; end if;
  select * into j from public.takeoff_jobs where id = p_job and company_id = cid for update;
  if j.id is null or j.status <> 'running' then raise exception 'No running takeoff with that id' using errcode = '22023'; end if;
  if jsonb_typeof(p) <> 'object' or jsonb_typeof(p -> 'lines') <> 'array' or jsonb_array_length(p -> 'lines') not between 1 and 3000
     or jsonb_typeof(coalesce(p -> 'notes', '[]')) <> 'array' or jsonb_array_length(coalesce(p -> 'notes', '[]')) > 2000 then
    raise exception 'The result needs 1–3,000 lines and at most 2,000 notes' using errcode = '22023';
  end if;
  insert into public.takeoffs (company_id, project_ref, name, status, plan_file_ids, plan_set_label, contingency_pct, fee_pct, escalation_pct,
    livable_sf, gross_sf, pricing_basis, facts, source, notes)
  select cid, j.project_ref, j.name, 'pm_review', array_remove(array[j.plan_file, j.spec_file], null), left(p ->> 'plan_set_label', 160),
    coalesce(st.contingency_pct, 12), coalesce(st.fee_pct, 15), coalesce(st.escalation_pct, 4),
    (p ->> 'livable_sf')::numeric, (p ->> 'gross_sf')::numeric, 'AI takeoff draft: check every line before it goes to a client',
    coalesce(p -> 'facts', '{}'), 'takeoff', 'Made by the AI takeoff (' || to_char(now() at time zone 'America/Denver', 'YYYY-MM-DD') || '), started by ' || j.started_by_name
  from (select 1) one left join public.estimator_settings st on st.company_id = cid
  returning id into tid;
  for l in select * from jsonb_array_elements(p -> 'lines') loop
    i := i + 1;
    if jsonb_typeof(l) <> 'object' then raise exception 'line % is not an object', i using errcode = '22023'; end if;
    if l ->> 'rate_cents' is not null and char_length(btrim(coalesce(l ->> 'source_note', ''))) < 8 then
      raise exception 'line % (%): a priced line must say where the price came from', i, l ->> 'line_id' using errcode = '23514';
    end if;
    if coalesce(l ->> 'cost_source', 'ALLOWANCE') in ('DB INVOICE', 'DB LEGACY')
       and not (coalesce(l -> 'trace' ->> 'item_id', '') ~ '^[0-9a-f-]{36}$'
                and exists (select 1 from public.cost_items ci where ci.company_id = cid and ci.id = (l -> 'trace' ->> 'item_id')::uuid))
       and jsonb_array_length(coalesce(l -> 'observation_ids', '[]')) = 0 then
      raise exception 'line % (%): a cost-book price must name its cost-book item', i, l ->> 'line_id' using errcode = '23514';
    end if;
    if (l ->> 'qty' is null or l ->> 'rate_cents' is null) and coalesce(l ->> 'confidence', 'low') <> 'low' then
      raise exception 'line % (%): a line without a quantity or price must be low confidence (Needs input)', i, l ->> 'line_id' using errcode = '23514';
    end if;
    insert into public.takeoff_lines (company_id, takeoff_id, line_id, csi, category, description, qty, unit, rate_cents, basis, cost_source,
      confidence, plan_ref, takeoff_math, source_note, note, observation_ids, trace, ask_sub, ask_sub_trade, ask_sub_question, sort)
    values (cid, tid, l ->> 'line_id', l ->> 'csi', l ->> 'category', l ->> 'description', (l ->> 'qty')::numeric, l ->> 'unit',
      (l ->> 'rate_cents')::bigint, coalesce(l ->> 'basis', 'allowance'), coalesce(l ->> 'cost_source', 'ALLOWANCE'), coalesce(l ->> 'confidence', 'low'),
      l ->> 'plan_ref', l ->> 'takeoff_math', l ->> 'source_note', l ->> 'note',
      coalesce((select array_agg(x::uuid) from jsonb_array_elements_text(l -> 'observation_ids') x
                 where exists (select 1 from public.cost_observations o where o.company_id = cid and o.id::text = x)), '{}'),
      coalesce(l -> 'trace', '{}'), coalesce((l ->> 'ask_sub')::boolean, false), l ->> 'ask_sub_trade', l ->> 'ask_sub_question', i);
  end loop;
  i := 0;
  for n in select * from jsonb_array_elements(coalesce(p -> 'notes', '[]')) loop
    i := i + 1;
    insert into public.takeoff_notes (company_id, takeoff_id, kind, pkg, label, body, detail, low_cents, high_cents, line_ids, extra, sort)
    values (cid, tid, n ->> 'kind', n ->> 'pkg', n ->> 'label', n ->> 'body', n ->> 'detail', (n ->> 'low_cents')::bigint, (n ->> 'high_cents')::bigint,
      coalesce((select array_agg(x) from jsonb_array_elements_text(n -> 'line_ids') x), '{}'), coalesce(n -> 'extra', '{}'), i);
  end loop;
  -- Ask subs: a line asking a sub needs the trade and the question
  select string_agg(line_id, ', ') into bad from public.takeoff_lines
   where takeoff_id = tid and ask_sub and (coalesce(btrim(ask_sub_trade), '') = '' or coalesce(btrim(ask_sub_question), '') = '');
  if bad is not null then raise exception 'Ask-a-sub lines need a trade and a question: %', left(bad, 200) using errcode = '23514'; end if;
  -- every low-confidence line is asked of a sub or named by an RFI note
  select string_agg(x.line_id, ', ') into bad from public.takeoff_lines x
   where x.takeoff_id = tid and x.confidence = 'low' and not x.ask_sub
     and not exists (select 1 from public.takeoff_notes r where r.takeoff_id = tid and r.kind = 'rfi' and x.line_id = any (r.line_ids));
  if bad is not null then raise exception 'Low-confidence lines need an RFI note or an Ask-subs question: %', left(bad, 200) using errcode = '23514'; end if;
  select jsonb_build_object('lines', count(*), 'low', count(*) filter (where confidence = 'low'), 'ask_subs', count(*) filter (where ask_sub),
           'needs_input', count(*) filter (where qty is null or rate_cents is null), 'allowances', count(*) filter (where cost_source = 'ALLOWANCE'),
           'total_cents', coalesce(sum(total_cents), 0),
           'rfis', (select count(*) from public.takeoff_notes where takeoff_id = tid and kind = 'rfi'),
           'trades', (select count(distinct lower(btrim(ask_sub_trade))) from public.takeoff_lines where takeoff_id = tid and ask_sub),
           'drafts', case when jsonb_typeof(p -> 'summary' -> 'drafts') = 'number' then least(greatest((p -> 'summary' ->> 'drafts')::int, 0), 500) end,
           'sheets', case when jsonb_typeof(p -> 'summary' -> 'sheets') = 'number' then least(greatest((p -> 'summary' ->> 'sheets')::int, 0), 5000) end)
    into s from public.takeoff_lines where takeoff_id = tid;
  update public.takeoff_jobs set status = 'done', finished_at = now(), takeoff_id = tid, progress = 'Done', summary = s where id = j.id;
  return jsonb_build_object('takeoff', tid, 'summary', s);
end $$;

-- ---------- phone notification when a job ends (service role: the message-push Edge Function, every minute) ----------
create or replace function public.takeoff_push_claim()
returns table (user_id uuid, endpoint text, p256dh text, auth text, takeoff_id uuid, title text, body text, lang text)
language plpgsql volatile security definer set search_path = '' as $$
begin
  return query
  with ended as (
    update public.takeoff_jobs j set notified_at = now()
     where j.notified_at is null and j.status in ('done', 'failed') and j.finished_at > now() - interval '1 day'
    returning j.id, j.started_by, j.takeoff_id, j.status, j.name, j.summary
  )
  select e.started_by, s.endpoint, s.p256dh, s.auth, e.takeoff_id,
         left(case when coalesce(pr.lang, 'es') = 'es' then case when e.status = 'done' then 'Takeoff listo' else 'El takeoff falló' end
                   else case when e.status = 'done' then 'Takeoff ready' else 'Takeoff failed' end end, 80),
         left(e.name || case when e.status = 'done' then ' · ' || coalesce(e.summary ->> 'lines', '0') ||
                case when coalesce(pr.lang, 'es') = 'es' then ' líneas' else ' lines' end else '' end, 200),
         coalesce(pr.lang, 'es')
    from ended e join public.push_subscriptions s on s.user_id = e.started_by
    left join public.profiles pr on pr.id = e.started_by;
end $$;

-- ======================================================================= grants
revoke all on function public.plan_hub(uuid, text), public.takeoff_job_start(uuid, text, text, text, text, text, text), public.takeoff_job_cancel(uuid),
  public.takeoff_sync_next(), public.takeoff_sync_progress(uuid, text), public.takeoff_sync_fail(uuid, text), public.takeoff_sync_book(),
  public.takeoff_sync_finish(uuid, jsonb), public.takeoff_push_claim(), private.takeoff_caps(), private.takeoff_pdf_ok(uuid, text, text, text) from public, anon;
grant execute on function public.plan_hub(uuid, text), public.takeoff_job_start(uuid, text, text, text, text, text, text), public.takeoff_job_cancel(uuid)
  to authenticated;
grant execute on function private.takeoff_caps() to authenticated, service_role;
-- the worker calls these with the publishable key + the sync key header (like estimator_sync_costbook)
grant execute on function public.takeoff_sync_next(), public.takeoff_sync_progress(uuid, text), public.takeoff_sync_fail(uuid, text),
  public.takeoff_sync_book(), public.takeoff_sync_finish(uuid, jsonb) to anon, authenticated, service_role;
revoke all on function public.takeoff_push_claim() from authenticated;
grant execute on function public.takeoff_push_claim() to service_role;
