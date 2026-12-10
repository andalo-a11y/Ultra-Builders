# Inspections tab (owner OK 2026-12-10)

Owner, 2026-12-10: "yes build inspections tab and give me 46 to deploy when ready".
Code: `src/hub/inspections.ts` (Hub tab + All Projects list), `src/hub/allprojects.ts` (hook), `src/lib/menu-def.ts`
(menu entry), `supabase/migrations/0046_inspections.sql` (checks), `scripts/hub-health.mjs` (proof check).
Data: DATA-MAP §8aj. Tests: `supabase/tests/inspections.sql`, `scripts/rehearsal/inspections.cjs`.

## What the owner and crew see

- **Inspections** in each project's Field menu, right after Daily Log. Staff only (field crew included); guests never.
- One card per inspection: stage chip (Requested, Scheduled, Passed, Failed, Partial, Cancelled), type / title, date,
  time window, permit #, agency, inspector, how many files and how many corrections are still open. Open ones first
  (soonest on top), then the done ones (newest on top). Phone: one column, big chips, "+ Inspection" stays above the
  bottom menu. iPad / computer: a grid of cards.
- Tap a card: a full-screen sheet (phone) or a panel (iPad / computer) with
  - the stage buttons (tapping Scheduled / Passed / … records a step with today's date and your name);
  - details: type (pick from the usual list or type one), title, permit #, agency, requested on, inspection date, time,
    window, location; inspector name / phone / email (a "Call" button once saved);
  - result and result date;
  - corrections required: add lines from the notice, tick them done, or "Make punch items" (one ordinary punch item per
    open line, high priority, linked back to the inspection; the line then follows that punch item);
  - files and proof per step: Request confirmation, Inspection card / report, Correction notice, Photos. Each has
    "Take photo" (opens the phone camera), "Add file", and "Email link" (paste the original email's https link; a
    "Source ↗" button then opens it);
  - history: the inspection → re-inspection chain (tap one to open it) and every step with date, who and file count.
- Failed or Partial: "Request re-inspection" makes a new linked inspection (Requested, same type, permit, agency and
  inspector) and opens it.
- A re-inspection can't be marked Passed while punch items made from the corrections are still open, unless you give
  a reason; the reason is kept in the history ("Passed with open corrections: …").
- **All Projects → Inspections:** one list for every job with filters All / Waiting for a date / This week / Failed with
  open corrections / No result yet (scheduled date passed, nothing recorded). Each row shows the job; tap to open it.
- **Calendar unchanged.** The inspection *is* the calendar event, so editing it in either place edits the same record.
  The calendar's own form keeps the inspection details when it saves. If someone changes the status on the calendar or
  a daily log marks it passed / failed, the tab follows the status.

## Stage ↔ calendar status

| Stage | Calendar status |
|---|---|
| requested | tentative |
| scheduled | scheduled |
| passed | done |
| failed, partial | failed |
| cancelled | cancelled |

A record with no stage (older ones, or ones a run wrote with only a status) shows the stage from its status. If the
stored stage doesn't match the status (the status was changed elsewhere), the status wins.

## Rules for runs (Claude's scheduled email/Dropbox runs)

This section is the text for the runs. It is kept here (not in `04-projects-app/RULES.md` / `RUNBOOK.md`, which another
change is editing); copy it into RULES §4 / §9 when that change lands.

1. **Same record.** An inspection is a calendar event (`projects/<id>/events/<id>`, `type: "inspection"`). Never make a
   second record for the same inspection; update the one that exists (match on project + inspection type + date, or
   the permit # and the request confirmation number).
2. **Keys you may write** (all optional; unknown values are refused by the database since 0046):
   - `stage`: one of `requested`, `scheduled`, `passed`, `failed`, `partial`, `cancelled`. **Always write `status`
     with it**, from the table above (requested → tentative, passed → done, failed / partial → failed, …).
   - `inspType` (≤ 120, e.g. "Framing"), `permitNo` (≤ 60), `agency` (≤ 120), `window` (≤ 80, e.g. "8 am – noon").
   - `inspector`: `{name, phone, email}` (≤ 120 / 40 / 200). **Only here.** Never put the inspector's name, phone or
     email in `title` or `notes`: a client portal with calendar notes switched on can see the notes.
   - `requestedDate`, `date` (the inspection date), `resultDate`: `YYYY-MM-DD`.
   - `result`: what the card / email says, ≤ 500 characters, no names of people.
   - `corrections`: up to 50 `{t, done}` lines, `t` ≤ 500. **Runs never create punch items** and never set `punchId`.
   - `prevId` / `nextId`: the event id of the inspection before / after (a re-inspection points `prevId` at the failed
     one, and the failed one gets `nextId`).
   - `steps`: up to 30, oldest first, each `{kind, date, by, fileIds, source, note}` — `kind` one of `request`,
     `schedule`, `result`, `correction`, `photo`; `by: "Claude run"`; `fileIds` = ids of files **also listed in the
     record's `attachments`**; `source` = the https link of the email it came from; `note` ≤ 300. Add a step; don't
     rewrite earlier ones.
   - `sources`: up to 20 https links (the original emails). Only `https://` links; never `http:` or anything else.
3. **Files.** Upload the request confirmation, the inspection card / report, the correction notice and photos as normal
   hub files (not money files) and put each in both `attachments` and its step's `fileIds`. Signatures and invoice pages
   stay out (C3 / money).
4. **Proof line (RULES §9).** In `notes`, keep `Proof: Result <passed / failed / partial> · <date> · <what is attached>`
   **without the inspector's name** (it is in `inspector.name`). When no file exists, keep the
   `File: none found — <where you looked>` line. The nightly health check (`scripts/hub-health.mjs`) now flags an
   inspection with a `result` step that has no file and no `File:` line, and a step that names a file that isn't in
   `attachments` (problems in the last 36 h make the check fail).
5. **Don't** change `stage` back from passed / failed to scheduled because an older email arrives; add the step and
   leave the stage.

## Database (0046)

`0046_inspections.sql` adds checks only (no table, no data change, no change to who can read or write):

- `private.hub_date_keys()` adds `resultDate` (so it must be a real date like the other date fields).
- `private.hub_event_check(...)`: for `projects/*/events/*` saves, checks only the keys being changed: the stage word,
  text lengths, inspector / corrections / steps shapes and counts, file ids (32 hex characters), https-only links.
  A bad value is refused with a plain message naming the field.
- `private.hub_values_check(...)`: the 0034 body plus one line calling the event check. Every save path (website,
  sync key) already goes through it.
- Safe to run before or after the website deploy, and safe to run twice.

## Visibility and tests

- Staff (all roles, field crew included): read and write, like calendar events.
- Guests: nothing new. The tab is not on the guest page; the portal calendar's allow-list never sends these keys
  (`supabase/tests/inspections.sql` checks every guest kind).
- Rehearsal: `scripts/rehearsal/inspections.cjs` (owner, office, field phone, foreman, sub portal, client portal, other
  company; phone + desktop; full chain, files per step, punch creation, All Projects filters), plus additions to
  `calendar.cjs`, `daily-logs.cjs`, `attacks14.cjs`, `allprojects.cjs` and `spanish.cjs`.
