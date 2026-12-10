-- 0046: Inspections tab (owner OK 2026-12-10: "yes build inspections tab and give me 46 to deploy when ready").
-- Plan: docs/plans/inspections.md. DATA-MAP §8aj. Tests: supabase/tests/inspections.sql.
--
-- What it does, in plain words:
--   The new Inspections tab keeps each inspection on the calendar event it already is (projects/<job>/events/<id>, type
--   "inspection"): no new table, no new stored data of its own, no change to who can read or write anything. This file
--   only adds CHECKS to the one write path every Hub change already goes through (the website, the assistant, the
--   two-way sync, daily logs), so a bad or oversized inspection detail is refused with a plain message (HTTP 400):
--     - the inspection's stage is one of requested, scheduled, passed, failed, partial, cancelled (or blank);
--     - the result date (new) and the requested date are real dates (YYYY-MM-DD), like every other date in the Hub;
--     - short text stays short: type and agency 120 characters, permit number 60, time window 80, result 500;
--     - the inspector is only a name (120), phone (40) and email (200);
--     - corrections: at most 50 lines of {text ≤ 500, done, punch item id};
--     - step history: at most 30 steps of {kind (request, schedule, result, correction, photo), date, by, up to 20 file
--       ids, an https source link, a note ≤ 300};
--     - source links: at most 20, https only;
--     - the re-inspection links (prevId / nextId) are plain record ids.
--   Like 0034's checks, only the details a save CHANGES are checked: records already stored stay readable and can still
--   be saved as long as the bad detail isn't changed. Calendar events without these details (every event today) are
--   not affected at all; the daily log's "passed / failed" on the calendar (0042) and the sync keep working.
--
-- Safe to run before or after the website deploy: before it runs, the new tab still works (the website checks the same
-- limits in the browser); after it runs, the database checks them too. Nothing is copied, moved or deleted, and running
-- it twice is harmless (every statement is "create or replace").
--
-- What is re-created: private.hub_date_keys() (0034, plus 'resultDate') and private.hub_values_check() (0034's body,
-- plus the inspection check below). private.hub_apply (0045, the file-unlock rules) is NOT touched: it already calls
-- hub_values_check.

-- ---------- dates: the result date joins the Hub's date fields (requestedDate already is one, from draws) ----------
create or replace function private.hub_date_keys()
returns text[] language sql immutable set search_path = '' as $$
  select array['date', 'endDate', 'start', 'finish', 'expires', 'invoiceDate', 'dueDate', 'due', 'paidDate',
               'requestedDate', 'fundedDate', 'identified', 'noticeDue', 'apDue', 'resultDate']
$$;

-- ---------- small helpers ----------
-- blank (null / empty text) or text of at most n characters
create or replace function private.insp_text_ok(v jsonb, n int)
returns boolean language sql immutable set search_path = '' as $$
  select v is null or jsonb_typeof(v) = 'null' or (jsonb_typeof(v) = 'string' and char_length(v #>> '{}') <= n)
$$;
-- blank or a Hub record id (the same characters hub_path_ok allows in a path segment)
create or replace function private.insp_id_ok(v jsonb)
returns boolean language sql immutable set search_path = '' as $$
  select v is null or jsonb_typeof(v) = 'null' or (jsonb_typeof(v) = 'string' and ((v #>> '{}') = '' or (v #>> '{}') ~ '^[A-Za-z0-9_.~:@+-]{1,200}$'))
$$;
-- blank or an https link (no spaces, at most 2000 characters)
create or replace function private.insp_https_ok(v jsonb)
returns boolean language sql immutable set search_path = '' as $$
  select v is null or jsonb_typeof(v) = 'null'
      or (jsonb_typeof(v) = 'string' and ((v #>> '{}') = '' or ((v #>> '{}') ~* '^https://[^[:space:]]+$' and char_length(v #>> '{}') <= 2000)))
$$;
-- an object whose keys are all in the list
create or replace function private.insp_keys_ok(v jsonb, allowed text[])
returns boolean language sql immutable set search_path = '' as $$
  select jsonb_typeof(v) = 'object' and not exists (select 1 from jsonb_object_keys(v) k where not (k = any (allowed)))
$$;

-- One inspection detail of a calendar event: is this value allowed? (k = the field's name)
create or replace function private.insp_value_ok(k text, v jsonb)
returns boolean language plpgsql immutable set search_path = '' as $$
declare x jsonb; f jsonb;
begin
  if v is null or jsonb_typeof(v) = 'null' then return true; end if;
  case k
    when 'stage' then
      return jsonb_typeof(v) = 'string' and (v #>> '{}') in ('', 'requested', 'scheduled', 'passed', 'failed', 'partial', 'cancelled');
    when 'inspType', 'agency' then return private.insp_text_ok(v, 120);
    when 'permitNo' then return private.insp_text_ok(v, 60);
    when 'window' then return private.insp_text_ok(v, 80);
    when 'result' then return private.insp_text_ok(v, 500);
    when 'prevId', 'nextId' then return private.insp_id_ok(v);
    when 'inspector' then
      return private.insp_keys_ok(v, array['name', 'phone', 'email'])
         and private.insp_text_ok(v -> 'name', 120) and private.insp_text_ok(v -> 'phone', 40) and private.insp_text_ok(v -> 'email', 200);
    when 'corrections' then
      if jsonb_typeof(v) <> 'array' or jsonb_array_length(v) > 50 then return false; end if;
      for x in select value from jsonb_array_elements(v) loop
        if not private.insp_keys_ok(x, array['t', 'done', 'punchId']) or not private.insp_text_ok(x -> 't', 500)
           or not (x -> 'done' is null or jsonb_typeof(x -> 'done') in ('boolean', 'null'))
           or not private.insp_id_ok(x -> 'punchId') then
          return false;
        end if;
      end loop;
      return true;
    when 'steps' then
      if jsonb_typeof(v) <> 'array' or jsonb_array_length(v) > 30 then return false; end if;
      for x in select value from jsonb_array_elements(v) loop
        if not private.insp_keys_ok(x, array['kind', 'date', 'by', 'fileIds', 'source', 'note'])
           or jsonb_typeof(x -> 'kind') is distinct from 'string'
           or (x ->> 'kind') not in ('request', 'schedule', 'result', 'correction', 'photo')
           or not private.hub_date_ok(x -> 'date')
           or not private.insp_text_ok(x -> 'by', 120)
           or not private.insp_https_ok(x -> 'source')
           or not private.insp_text_ok(x -> 'note', 300) then
          return false;
        end if;
        if x ? 'fileIds' and jsonb_typeof(x -> 'fileIds') <> 'null' then
          if jsonb_typeof(x -> 'fileIds') <> 'array' or jsonb_array_length(x -> 'fileIds') > 20 then return false; end if;
          for f in select value from jsonb_array_elements(x -> 'fileIds') loop
            if jsonb_typeof(f) <> 'string' or (f #>> '{}') !~ '^[0-9a-f]{32}$' then return false; end if;
          end loop;
        end if;
      end loop;
      return true;
    when 'sources' then
      if jsonb_typeof(v) <> 'array' or jsonb_array_length(v) > 20 then return false; end if;
      for x in select value from jsonb_array_elements(v) loop
        if jsonb_typeof(x) <> 'string' or (x #>> '{}') = '' or not private.insp_https_ok(x) then return false; end if;
      end loop;
      return true;
    else return true;
  end case;
end $$;

-- The inspection details a write to a calendar event changes (merge: the fields sent; set: the fields whose value differs
-- from the stored record). Raises 22023 (HTTP 400) naming the field.
create or replace function private.hub_event_check(p text, p_op text, p_data jsonb, cur jsonb)
returns void language plpgsql immutable set search_path = '' as $$
declare e record;
begin
  if p_op = 'delete' or p_data is null or jsonb_typeof(p_data) <> 'object' or p !~ '^projects/[^/]+/events/[^/]+$' then return; end if;
  for e in select key, value from jsonb_each(p_data)
            where key in ('stage', 'inspType', 'permitNo', 'agency', 'inspector', 'window', 'result', 'corrections', 'prevId', 'nextId', 'steps', 'sources')
              and (p_op = 'merge' or cur is null or (cur -> key) is distinct from value) loop
    if not private.insp_value_ok(e.key, e.value) then
      raise exception '%', case e.key
        when 'stage' then 'That inspection stage isn''t one of requested, scheduled, passed, failed, partial or cancelled (stage).'
        when 'corrections' then 'Up to 50 correction lines of up to 500 characters each (corrections).'
        when 'steps' then 'Up to 30 inspection steps, each a request, schedule, result, correction or photo step with a real date, up to 20 files and an https link (steps).'
        when 'sources' then 'Up to 20 source links, https only (sources).'
        when 'inspector' then 'The inspector is a name, phone and email only, each short (inspector).'
        when 'prevId' then 'That isn''t an inspection id (prevId).'
        when 'nextId' then 'That isn''t an inspection id (nextId).'
        else 'That inspection detail is too long (' || e.key || ').' end
        using errcode = '22023';
    end if;
  end loop;
end $$;

-- ---------- the check every Hub write already runs (0034's body + the inspection check) ----------
create or replace function private.hub_values_check(p text, p_op text, p_data jsonb, cur jsonb)
returns void language plpgsql immutable set search_path = '' as $$
declare e record;
begin
  if p_op = 'delete' or p_data is null or jsonb_typeof(p_data) <> 'object' or p !~ '^projects/[^/]+/[^/]+/[^/]+' then return; end if;
  for e in select key, value from jsonb_each(p_data)
            where (key = any (private.hub_amount_keys()) or key = any (private.hub_date_keys()))
              and (p_op = 'merge' or cur is null or (cur -> key) is distinct from value) loop
    if e.key = any (private.hub_amount_keys()) and not private.hub_amount_ok(e.value) then
      raise exception 'That amount isn''t a number or is too large (%). The most is $50,000,000.', e.key using errcode = '22023';
    end if;
    if e.key = any (private.hub_date_keys()) and not private.hub_date_ok(e.value) then
      raise exception 'That date isn''t a real date (%). Use YYYY-MM-DD.', e.key using errcode = '22023';
    end if;
  end loop;
  perform private.hub_event_check(p, p_op, p_data, cur);
end $$;

revoke all on function private.hub_date_keys(), private.insp_text_ok(jsonb, int), private.insp_id_ok(jsonb), private.insp_https_ok(jsonb),
  private.insp_keys_ok(jsonb, text[]), private.insp_value_ok(text, jsonb), private.hub_event_check(text, text, jsonb, jsonb),
  private.hub_values_check(text, text, jsonb, jsonb) from public, anon, authenticated;
