-- 0049: a draw can be named with words, not only a number (owner 2026-12-10: "For the draw tab I need to be able to save
-- draws with words too, not just numbers. For example Peaks 546 has a retainer invoice but it won't let me save without
-- there being a number in the front."). No new tables, fields or personal data: a draw's "number" was always free JSON
-- in hub_docs; only the Hub page refused words (fixed in scripts/hub-page-fixes.mjs, "draw-number-words").
--
-- What changes here: what a client sees of a draw already sent to them (a share link, 0022, or a Portal, 0024). Until
-- now only a plain number came through, so a sent "Retainer" draw showed as just "Draw" with no name. Now:
--   * a plain number (1-6 digits) is shown exactly as before: share title "Draw 3", Portal number 3;
--   * a short safe name (letters, digits, spaces and . # & ( ) / + -, starting with a letter or digit, at most 40
--     characters) is shown too: share title "Retainer" ("Draw 3A" when it starts with a digit), Portal number "Retainer";
--   * anything else still shows as "Draw" with no name (Portal: no number), as before.
-- Everything else in private.hub_guest_record (0022) and private.portal_native (0024) is unchanged, copied as is.
-- Tested by supabase/tests/draw_names.sql. Who may create, change or send a draw is unchanged.

create or replace function private.hub_draw_name_ok(v text)
returns boolean language sql immutable set search_path = '' as $$
  select coalesce(btrim(v), '') ~ '^[A-Za-z0-9][A-Za-z0-9 .#&()/+-]{0,39}$'
$$;

create or replace function private.hub_draw_title(v text)
returns text language sql immutable set search_path = '' as $$
  select case when coalesce(v, '') ~ '^[0-9]{1,6}$' then 'Draw ' || v
              when private.hub_draw_name_ok(v) and btrim(v) ~ '^[0-9]' then 'Draw ' || btrim(v)
              when private.hub_draw_name_ok(v) then btrim(v)
              else 'Draw' end
$$;

revoke all on function private.hub_draw_name_ok(text), private.hub_draw_title(text) from public, anon, authenticated;

create or replace function private.hub_guest_record(p_page text, p_id text, d jsonb, f text[])
returns jsonb language sql immutable set search_path = '' as $$
  select jsonb_strip_nulls(case p_page
    when 'hub-punch' then jsonb_build_object('id', p_id, 'title', coalesce(d->>'title', ''),
      'status',      case when 'status' = any (f) then d->>'status' end,
      'location',    case when 'location' = any (f) then d->>'location' end,
      'priority',    case when 'priority' = any (f) then d->>'priority' end,
      'due',         case when 'due' = any (f) then d->>'due' end,
      'endDate',     case when 'due' = any (f) then d->>'endDate' end,
      'description', case when 'description' = any (f) then d->>'description' end,
      'checklist',   case when 'checklist' = any (f) and jsonb_typeof(d->'checklist') = 'array'
                       then (select coalesce(jsonb_agg(jsonb_build_object('t', c->>'t', 'done', coalesce((c->>'done')::boolean, false))), '[]'::jsonb)
                             from jsonb_array_elements(d->'checklist') c where jsonb_typeof(c) = 'object') end,
      'files',       case when 'photos' = any (f) then private.hub_att_files(d->'attachments') end)
    when 'hub-phases' then jsonb_build_object('id', p_id, 'title', coalesce(d->>'name', ''),
      'status',   case when 'status' = any (f) then d->>'status' end,
      'start',    case when 'dates' = any (f) then d->>'start' end,
      'finish',   case when 'dates' = any (f) then d->>'finish' end,
      'progress', case when 'progress' = any (f) and jsonb_typeof(d->'pct') = 'number' then d->'pct' end,
      'notes',    case when 'notes' = any (f) then d->>'notes' end)
    when 'hub-rfis' then jsonb_build_object('id', p_id,
      'title', case when coalesce((d->>'number')::text, '0') ~ '^[1-9][0-9]{0,5}$' then 'RFI-' || lpad(d->>'number', 3, '0') || ' · ' else '' end || coalesce(d->>'subject', ''),
      'status',     case when 'status' = any (f) then d->>'status' end,
      'question',   case when 'question' = any (f) then d->>'question' end,
      'reference',  case when 'reference' = any (f) then d->>'reference' end,
      'sentOn',     case when 'dates' = any (f) then d->>'sentOn' end,
      'needBy',     case when 'dates' = any (f) then d->>'needBy' end,
      'answeredOn', case when 'dates' = any (f) then d->>'answeredOn' end,
      'answer',     case when 'answer' = any (f) then d->>'answer' end,
      'costImpact', case when 'impact' = any (f) then d->>'costImpact' end,
      'timeImpact', case when 'impact' = any (f) then d->>'timeImpact' end,
      'files',      case when 'photos' = any (f) then private.hub_att_files(d->'attachments') end)
    when 'hub-photos' then jsonb_build_object('id', p_id, 'title', coalesce(d->>'date', ''), 'date', d->>'date',
      'building', case when 'building' = any (f) then d->>'building' end,
      'files',    case when 'photos' = any (f) then private.hub_thumb_files(d->'thumbs') end)
    when 'hub-documents' then jsonb_build_object('id', p_id, 'title', coalesce(d->>'title', ''), 'type', d->>'type',
      'date',       case when 'date' = any (f) then d->>'date' end,
      'discipline', case when 'discipline' = any (f) then d->>'discipline' end,
      'rev',        case when 'rev' = any (f) then d->>'rev' end,
      'status',     case when 'status' = any (f) then d->>'status' end,
      'from',       case when 'from' = any (f) then d->>'from' end,
      'notes',      case when 'notes' = any (f) then d->>'notes' end,
      'files',      case when 'files' = any (f) then private.hub_att_files(d->'attachments') end)
    -- 0022
    when 'hub-closeout' then jsonb_build_object('id', p_id, 'title', coalesce(d->>'item', ''),
      'type',   case when 'type' = any (f) then d->>'type' end,
      'status', case when 'status' = any (f) then case when coalesce((d->>'done')::boolean, false) then 'done' else 'open' end end,
      'due',    case when 'due' = any (f) then d->>'due' end,
      'notes',  case when 'notes' = any (f) then d->>'notes' end,
      'files',  case when 'files' = any (f) then private.hub_att_files(d->'attachments') end)
    when 'hub-changeorders' then jsonb_build_object('id', p_id,
      'title', 'CO' || case when coalesce(d->>'number', '') ~ '^[A-Za-z0-9.-]{1,12}$' then ' ' || (d->>'number') else '' end,
      'description', case when 'description' = any (f) then d->>'description' end,
      'amount',      case when 'amount' = any (f) then to_jsonb(private.hub_num(d->'amount')) end,
      'status',      case when 'status' = any (f) then case d->>'status' when 'approved' then 'approved' when 'rejected' then 'rejected' else 'pending' end end,
      'signedOn',    case when 'signed' = any (f) and d->>'status' = 'approved' then coalesce(d->>'signedOn', d->>'signedDate') end)
    when 'hub-draws' then jsonb_build_object('id', p_id,
      'title', private.hub_draw_title(d->>'number'),
      'amount', case when 'amount' = any (f) then to_jsonb(private.hub_num(d->'requestedAmount')) end,
      'sentOn', case when 'sent' = any (f) then d->>'requestedDate' end,
      'paid',   case when 'paid' = any (f) then case when d->>'status' = 'funded' then 'paid' else 'unpaid' end end)
    when 'hub-invoices' then jsonb_build_object('id', p_id,
      'title', 'Invoice' || case when coalesce(d->>'invoiceNo', '') ~ '^[A-Za-z0-9 ._/#-]{1,40}$' then ' #' || (d->>'invoiceNo') else '' end,
      'vendor', case when 'vendor' = any (f) then d->>'vendor' end,
      'date',   case when 'date' = any (f) then d->>'invoiceDate' end,
      'amount', case when 'amount' = any (f) then to_jsonb(private.hub_num(d->'amount')) end,
      'paid',   case when 'paid' = any (f) then
                  case when coalesce(private.hub_num(d->'amount'), 0) > 0 and coalesce(private.hub_num(d->'paidAmount'), 0) >= private.hub_num(d->'amount') - 0.005 then 'paid'
                       when coalesce(private.hub_num(d->'paidAmount'), 0) > 0 then 'partial' else 'unpaid' end end,
      'paidOn', case when 'paid' = any (f) and coalesce(private.hub_num(d->'paidAmount'), 0) > 0 then d->>'paidDate' end,
      'files',  case when 'file' = any (f) then private.hub_att_files(private.hub_att_kind(d->'attachments', 'invoice')) end)
    end)
$$;


create or replace function private.portal_native(p_page text, d jsonb, f text[])
returns jsonb language sql immutable set search_path = '' as $$
  select jsonb_strip_nulls(case p_page
    when 'hub-punch' then jsonb_build_object('title', coalesce(d->>'title', ''), 'order', case when jsonb_typeof(d->'order') = 'number' then d->'order' end,
      'status',      case when 'status' = any (f) then d->>'status' end,
      'location',    case when 'location' = any (f) then d->>'location' end,
      'priority',    case when 'priority' = any (f) then d->>'priority' end,
      'due',         case when 'due' = any (f) then d->>'due' end,
      'endDate',     case when 'due' = any (f) then d->>'endDate' end,
      'description', case when 'description' = any (f) then d->>'description' end,
      'checklist',   case when 'checklist' = any (f) and jsonb_typeof(d->'checklist') = 'array'
                       then (select coalesce(jsonb_agg(jsonb_build_object('t', c->>'t', 'done', coalesce((c->>'done')::boolean, false))), '[]'::jsonb)
                             from jsonb_array_elements(d->'checklist') c where jsonb_typeof(c) = 'object') end,
      'attachments', case when 'photos' = any (f) then private.portal_files(d->'attachments') end)
    when 'hub-phases' then jsonb_build_object('name', coalesce(d->>'name', ''), 'order', case when jsonb_typeof(d->'order') = 'number' then d->'order' end,
      'status', case when 'status' = any (f) then d->>'status' end,
      'start',  case when 'dates' = any (f) then d->>'start' end,
      'finish', case when 'dates' = any (f) then d->>'finish' end,
      'pct',    case when 'progress' = any (f) and jsonb_typeof(d->'pct') = 'number' then d->'pct' end,
      'notes',  case when 'notes' = any (f) then d->>'notes' end)
    when 'hub-rfis' then jsonb_build_object('number', case when jsonb_typeof(d->'number') = 'number' then d->'number' end, 'subject', coalesce(d->>'subject', ''),
      'status',     case when 'status' = any (f) then d->>'status' end,
      'question',   case when 'question' = any (f) then d->>'question' end,
      'reference',  case when 'reference' = any (f) then d->>'reference' end,
      'sentOn',     case when 'dates' = any (f) then d->>'sentOn' end,
      'needBy',     case when 'dates' = any (f) then d->>'needBy' end,
      'answeredOn', case when 'dates' = any (f) then d->>'answeredOn' end,
      'answer',     case when 'answer' = any (f) then d->>'answer' end,
      'costImpact', case when 'impact' = any (f) then d->>'costImpact' end,
      'timeImpact', case when 'impact' = any (f) then d->>'timeImpact' end,
      'attachments', case when 'photos' = any (f) then private.portal_files(d->'attachments') end)
    when 'hub-photos' then jsonb_build_object('date', d->>'date',
      'building', case when 'building' = any (f) then d->>'building' end,
      'thumbs',   case when 'photos' = any (f) then (select coalesce(jsonb_agg(jsonb_build_object('f', '/_blob/' || (t->>'id'), 'name', t->>'name')), '[]'::jsonb)
                                                     from jsonb_array_elements(private.hub_thumb_files(d->'thumbs')) t) end,
      'count',    case when 'photos' = any (f) then jsonb_array_length(private.hub_thumb_files(d->'thumbs')) end)
    when 'hub-documents' then jsonb_build_object('title', coalesce(d->>'title', ''), 'type', d->>'type',
      'date',       case when 'date' = any (f) then d->>'date' end,
      'discipline', case when 'discipline' = any (f) then d->>'discipline' end,
      'rev',        case when 'rev' = any (f) then d->>'rev' end,
      'status',     case when 'status' = any (f) then d->>'status' end,
      'from',       case when 'from' = any (f) then d->>'from' end,
      'notes',      case when 'notes' = any (f) then d->>'notes' end,
      'attachments', case when 'files' = any (f) then private.portal_files(d->'attachments') end)
    when 'hub-closeout' then jsonb_build_object('item', coalesce(d->>'item', ''),
      'type',  case when 'type' = any (f) then d->>'type' end,
      'done',  case when 'status' = any (f) then to_jsonb(coalesce((d->>'done')::boolean, false)) end,
      'due',   case when 'due' = any (f) then d->>'due' end,
      'notes', case when 'notes' = any (f) then d->>'notes' end,
      'attachments', case when 'files' = any (f) then private.portal_files(d->'attachments') end)
    when 'hub-changeorders' then jsonb_build_object(
      'number', case when coalesce(d->>'number', '') ~ '^[A-Za-z0-9.-]{1,12}$' then d->>'number' end,
      'description', case when 'description' = any (f) then d->>'description' end,
      'amount',      case when 'amount' = any (f) then to_jsonb(private.hub_num(d->'amount')) end,
      'status',      case when 'status' = any (f) then case d->>'status' when 'approved' then 'approved' when 'rejected' then 'rejected' else 'submitted' end end,
      'signedOn',    case when 'signed' = any (f) and d->>'status' = 'approved' then coalesce(d->>'signedOn', d->>'signedDate') end)
    when 'hub-draws' then jsonb_build_object(
      'number', case when coalesce(d->>'number', '') ~ '^[0-9]{1,6}$' then to_jsonb((d->>'number')::int)
                     when private.hub_draw_name_ok(d->>'number') then to_jsonb(btrim(d->>'number')) end,
      'status', case when 'paid' = any (f) then case when d->>'status' = 'funded' then 'funded' else 'submitted' end end,
      'requestedAmount', case when 'amount' = any (f) then to_jsonb(private.hub_num(d->'requestedAmount')) end,
      'requestedDate',   case when 'sent' = any (f) then d->>'requestedDate' end)
    when 'hub-invoices' then jsonb_build_object(
      'invoiceNo',   case when coalesce(d->>'invoiceNo', '') ~ '^[A-Za-z0-9 ._/#-]{1,40}$' then d->>'invoiceNo' end,
      'vendor',      case when 'vendor' = any (f) then d->>'vendor' end,
      'invoiceDate', case when 'date' = any (f) then d->>'invoiceDate' end,
      'amount',      case when 'amount' = any (f) then to_jsonb(private.hub_num(d->'amount')) end,
      'paidAmount',  case when 'paid' = any (f) then to_jsonb(coalesce(private.hub_num(d->'paidAmount'), 0)) end,
      'paidDate',    case when 'paid' = any (f) and coalesce(private.hub_num(d->'paidAmount'), 0) > 0 then d->>'paidDate' end,
      'attachments', case when 'file' = any (f) then private.portal_files(private.hub_att_kind(d->'attachments', 'invoice')) end)
    when 'hub-calendar' then jsonb_build_object('title', coalesce(d->>'title', ''), 'type', d->>'type', 'date', d->>'date', 'endDate', d->>'endDate',
      'time',     case when 'time' = any (f) then d->>'time' end,
      'status',   case when 'status' = any (f) then d->>'status' end,
      'location', case when 'location' = any (f) then d->>'location' end,
      'notes',    case when 'notes' = any (f) then d->>'notes' end)
    end)
$$;

