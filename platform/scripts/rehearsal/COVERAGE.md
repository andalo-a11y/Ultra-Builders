# Rehearsal coverage: every user action, per role (owner request 2026-12-07)

What the nightly fake-staff run (`nightly.sh`) exercises, per action and role, on the throwaway rehearsal copy
(made-up data only). Roles: **owner**, **office**, **field** (field@, no money switch; field2@ is used for the money
switch), **sub** (sub@, a guest on one website project), **outsider** (outsider@, owner of a different company).

How to read a cell:
- a suite name (e.g. `invoices`) means the action is done in that suite and must succeed;
- `✗ suite` means the suite tries it as that role and checks it is **refused and rolled back** (the database is unchanged,
  and where the page made the change, the page's copy is put back);
- `crowd` means the 50-person API load test (`crowd.mjs`) does it for that kind of role at the same time as everyone
  else (its fake companies, not the six rehearsal logins);
- `—` means **not covered**; each one is explained under "Not covered / can't test yet".

Suites in this matrix that were added on 2026-12-07: invoices, change-orders, draws, estimates, schedule, closeout,
budget, documents, calendar, overview, and the new crowd steps. The others already existed (see README.md).

Counts at the bottom.

## Invoices (bills)

| Action | owner | office | field | sub | outsider |
|---|---|---|---|---|---|
| Open the tab / list | invoices | roles | ✗ invoices (tab hidden, #invoices → Overview) | ✗ invoices (reads nothing) | ✗ invoices (reads nothing) |
| Add (vendor, amount, date required) | invoices, crowd | roles, crowd | ✗ invoices, ✗ roles, ✗ crowd | ✗ invoices | ✗ invoices |
| EAS Framing refused as a vendor (our payroll) | invoices | — | n/a: can't add | n/a | n/a |
| Edit amount | invoices, crowd | invoices, crowd | ✗ invoices, ✗ crowd | — | ✗ invoices |
| Edit vendor / date (due date follows) | invoices, crowd | crowd | ✗ crowd | — | ✗ crowd |
| Overdue display | invoices | — | n/a | n/a | n/a |
| Pay in full (amount, date, method) | invoices | — | n/a | n/a | n/a |
| Attach a screenshot to an existing invoice: no duplicate warning | invoices | — | n/a | n/a | n/a |
| Duplicate rules (same # written differently, same amount new #, other vendor, edit into a dup) | invoices | — | n/a | n/a | n/a |
| Search / status filter | invoices | — | n/a | n/a | n/a |
| Export CSV | invoices | — | n/a | n/a | n/a |
| Delete (two presses) | invoices | — | ✗ invoices | — | ✗ invoices |
| Field with the money switch on → allowed; switched off → refused at once | n/a | n/a | invoices (field2@), crowd | n/a | n/a |

## Change orders

| Action | owner | office | field | sub | outsider |
|---|---|---|---|---|---|
| Open the tab / list | change-orders | change-orders | ✗ change-orders (hidden, reads nothing, no amounts on Overview) | ✗ change-orders | ✗ change-orders |
| Add (numbering, required fields, notice due) | change-orders | — | ✗ change-orders | — | — |
| Edit amount / description / notes | change-orders, crowd | crowd | ✗ change-orders, ✗ crowd | — | ✗ change-orders, ✗ crowd |
| Status change (every status; signed / rejected totals) | change-orders, crowd | change-orders, crowd | ✗ change-orders, ✗ crowd | ✗ change-orders | ✗ crowd |
| Notice late → Overview Needs Attention; work started not signed flag | change-orders | — | n/a | n/a | n/a |
| Attach a file (money file) | change-orders, attachments | — | ✗ change-orders, ✗ attachments (can't open it) | ✗ change-orders (can't open it) | — |
| Company View shows open change orders | change-orders | — | n/a | n/a | n/a |
| Share Hub change orders with a guest | ✗ change-orders (share builder refuses money) | — | n/a | ✗ change-orders (guest_hub section refused) | n/a |
| Website change orders shared with a sub's company | — | — | n/a | change-orders (sees only theirs, no crew names / prices) | ✗ change-orders |
| Delete | change-orders | — | ✗ change-orders | — | — |

## Loan draws

| Action | owner | office | field | sub | outsider |
|---|---|---|---|---|---|
| Open the tab / list | draws | draws | ✗ draws (hidden, reads nothing, no amounts on Overview) | ✗ draws | ✗ draws |
| Create (numbering, duplicate # and 0 refused) | draws | — | ✗ draws | — | — |
| Put invoices in a draw (invoice form) / take one out | draws | — | ✗ draws | — | — |
| Totals, documented count, Use invoice total | draws | — | n/a | n/a | n/a |
| Status draft → submitted → funded (billing status on invoices) | draws, crowd | crowd | ✗ draws, ✗ crowd | — | ✗ crowd |
| Edit amount | crowd | draws, crowd | ✗ crowd | ✗ draws | ✗ draws, ✗ crowd |
| Company View: awaiting funding, Late after 30 days | draws | — | n/a | n/a | n/a |
| Attach a file (money file) | draws | — | — | — | — |
| Backup CSV / invoices filter by draw | draws | — | n/a | n/a | n/a |
| Delete (invoices stay, unassigned) | draws | — | ✗ draws | — | — |
| Prepare next draw (2026-12-09): cutoff, EAS Framing billed as labor, statement/hold/retainage/duplicates left off, draft only | draw-draft | draw-draft (Spanish panel) | ✗ draw-draft (no button, writes refused, crew-hours API 403); field + money switch: button, crew-hours API 403, reads crew totals only (no names/hours), no crew table or LABOR SUPPORT page | ✗ draw-draft | — |
| Draft: remove/add bills, own lines, crew hours from the time clock (this project only; trade, rates, unapproved; office-only per-person lines), fee % project/one-off (default 12%), totals, cumulative Excel/PDF, "Framing / GC Labor" section, backup PDF (FRAMING / GC LABOR divider, LABOR SUPPORT, EAS divider), ready, delete; never submitted/funded | draw-draft | — | n/a | n/a | n/a |
| Supplier materials (2026-12-09): import (dry run, apply twice, person-edited records kept), one row per job per supplier with "N invoices" in All Projects Invoices, project Invoices and Unpaid Bills (statement line replaced), Open shows the picture inline / PDF in a new tab, 390 px, each invoice a draw line with all pages in the backup PDF | supplier-materials | — (strings in es.ts) | n/a | n/a | n/a |

## Estimates

| Action | owner | office | field | sub | outsider |
|---|---|---|---|---|---|
| Open the tab / list | estimates | estimates | ✗ estimates (hidden, reads nothing) | ✗ estimates | ✗ estimates |
| Add with PDF, download from list | estimates | — | ✗ estimates (can't open the PDF) | — | — |
| Edit amount / notes | estimates | — | ✗ estimates | ✗ estimates | — |
| Status change (accepted, declined, expired on Overview) | estimates | estimates | n/a | n/a | n/a |
| Invoice against it; left to bill / Over; Budget "Quoted" | estimates | — | n/a | n/a | n/a |
| Export CSV | estimates | — | n/a | n/a | n/a |
| Delete (invoices stay, unlinked) | estimates | — | ✗ estimates | — | ✗ estimates |

## Schedule (phases)

| Action | owner | office | field | sub | outsider |
|---|---|---|---|---|---|
| Open / list (date order, late, KPI, Make-Ready) | schedule | — | schedule | ✗ schedule (reads nothing directly) | ✗ schedule |
| Add (name required, finish not before start) | schedule | — | schedule | — | ✗ schedule |
| Move dates (reorders) | schedule, crowd | crowd | crowd | ✗ schedule | — |
| Edit % / status / constraints, mark Done | schedule, crowd | crowd | schedule, crowd | — | — |
| Set Baseline, slip shown (+4d) | schedule | — | — | n/a | n/a |
| Attach files | attachments | attachments (office's files) | attachments (opens office's files) | — | — |
| Drag to reorder | reorder | — | — | n/a | n/a |
| Delete | schedule | — | — | — | ✗ schedule |

## Closeout

| Action | owner | office | field | sub | outsider |
|---|---|---|---|---|---|
| Open / list (types, overdue, open count, Overview, Company View) | closeout | closeout | closeout (reads it) | ✗ closeout | ✗ closeout |
| Add item / document | closeout | — | closeout (owner decision 2026-12-07, 0023; office sees it) | — | — |
| Edit due date / notes | closeout | — | — | — | — |
| Mark done / reopen | closeout | closeout | closeout | ✗ closeout | — |
| Attach a file | closeout | — | — | — | — |
| Delete | closeout | — | — | — | ✗ closeout |

## Budget and Project Settings

| Action | owner | office | field | sub | outsider |
|---|---|---|---|---|---|
| Open the Budget tab | budget | budget | ✗ budget (no tab; their project copy has no budget / loan) | ✗ budget | ✗ budget |
| Edit / add / remove lines (used line can't go), totals | budget | budget | ✗ budget (refused, rolled back) | ✗ budget | ✗ budget |
| Over-budget line in red; line opens its invoices | budget | — | n/a | n/a | n/a |
| Export CSV | budget | — | n/a | n/a | n/a |
| Project Settings: lender, loan #, loan amount → top bar | budget | — | ✗ budget (top bar shows —) | — | — |
| Edit the project record (address etc.) | crowd | crowd | ✗ roles, ✗ crowd | — | ✗ crowd |

## Plans & Documents

| Action | owner | office | field | sub | outsider |
|---|---|---|---|---|---|
| Open / list | documents | — | documents | ✗ documents (reads nothing directly) | ✗ documents |
| Add with file (required fields) | documents | — | documents | — | — |
| Change-order document: number, cost, linked estimate, CO totals panel | documents | — | ✗ documents (cost cut out by the database, totals and cost input hidden, cost change refused; their save keeps the cost — bug B fixed, 0023) | n/a | n/a |
| Filters (type, discipline, search), superseded / current only | documents | — | — | n/a | n/a |
| Edit status (superseded, approved) | documents | — | ✗ documents (can't change the linked estimate) | ✗ documents | — |
| Export register CSV | documents | — | n/a | n/a | n/a |
| Delete | documents | — | — | — | ✗ documents |
| Shared with a client (no change orders, contracts hand-picked) | portals | — | n/a | portals (not switched on → can't open) | n/a |

## Calendar (events and inspections)

| Action | owner | office | field | sub | outsider |
|---|---|---|---|---|---|
| Add (title + date required, end not before start, https source) | calendar | — | calendar | — | ✗ calendar |
| Every status; failed / past inspection flagged on Overview | calendar | — | — | n/a | n/a |
| Move to another day; multi-day | calendar | — | calendar | ✗ calendar | — |
| Company View asks which project | calendar | — | n/a | n/a | n/a |
| Shows on Overview Coming Up and the Schedule's inspections row | calendar | — | — | n/a | n/a |
| No money items on the calendar | n/a | n/a | calendar | n/a | n/a |
| Read | calendar | — | calendar | ✗ calendar | ✗ calendar |
| Delete | calendar | — | — | — | — |

## Overview, Needs Your Call, Update Log

| Action | owner | office | field | sub | outsider |
|---|---|---|---|---|---|
| Needs Your Call: Yes, Do It (note required) / Ignore | overview | — | ✗ overview (no box, reads nothing, refused) | ✗ overview | ✗ overview |
| Update line → Update Log | overview | — | overview (no line shown) | n/a | n/a |
| KPI tiles open their tab | overview | — | — | n/a | n/a |
| Company View: Needs Your Call opens the job | overview | — | n/a | n/a | n/a |
| Needs Your Call detail readable: bullet lines, bold labels, link chips (Email ↗ office-only tip, QuickBooks ↗), Show more; `<img onerror>` text stays text | readable-notes | — | n/a (no box) | n/a | n/a |
| Notes box → "Sources" chips (de-duplicated, attachments' source links, no javascript:) | readable-notes (invoice, draw) | — | — | n/a | n/a |
| Open a record → its files with "Open ↗" (invoices, estimates, documents, draws, change orders; javascript: url defused) | readable-notes | — | ✗ readable-notes (reads no draws / change orders) | — | — |

## Punch list, RFIs, photos

| Action | owner | office | field | sub | outsider |
|---|---|---|---|---|---|
| Punch: add / edit / status / comment / photo | clicks, crowd | clicks, roles, crowd | clicks, roles, crowd | uploads (through their portal: a photo for a punch item shared with them, API; Sam opens it once office adds it) | ✗ roles, ✗ crowd |
| Punch: board drag (mouse, keyboard, touch) | board | — | — | n/a | n/a |
| Punch: delete | crowd | roles | roles | — | — |
| RFIs: write / required / send / answer / overdue / CSV | rfis | crowd | rfis, crowd | share (client/sub see shared RFIs, ask a question) | ✗ crowd |
| RFIs: edit status / answer under load | crowd | crowd | crowd | n/a | ✗ crowd |
| RFIs: attach | attachments | — | attachments (sees it) | — | — |
| RFIs: delete a draft (sent can't be) | rfis | — | rfis | — | — |
| Site photos: upload / open (GPS stripped) | uploads | roles | roles | uploads | — |
| Site photos: missing file → retried, then "Photo not available yet" tile + Open in Dropbox ↗, no broken image | readable-notes | — | — | — | n/a |

## Sharing, guests, website items

| Action | owner | office | field | sub | outsider |
|---|---|---|---|---|---|
| Share builder: share punch / RFIs, preview, publish, unpublish | share | share | — | share | — |
| Share files (photos, documents) | portals | — | — | portals | — |
| Guest uploads land in "From clients & subs" (portal Site Photos "Add photos", Send files to us; uploads.cjs rewritten for Portals 2026-12-08) | uploads | uploads | — | uploads | — |
| Guest sign-in by emailed code; schedule notes | guests | guests | — | guests | — |
| Shared views (published to clients) | shares | shares | — | shares | — |
| Saved views (personal / company) | views | views | views | views (never sees) | — |
| Website board drag | web-board | — | — | n/a | n/a |

## Time clock

| Action | owner | office | field | sub | outsider |
|---|---|---|---|---|---|
| Pin a job site | crowd | time | n/a | n/a | n/a |
| Clock in / lunch / switch job / clock out | n/a | n/a | time, crowd | — | ✗ crowd (other company) |
| Off-site flag, foreman clocks a worker, dispute, auto-close | n/a | time | time | n/a | n/a |
| Review, approve week, client hours report | — | time | ✗ time | n/a | n/a |
| Money / foreman switch for someone | crowd | crowd | ✗ crowd | n/a | n/a |

## Assistant

| Action | owner | office | field | sub | outsider |
|---|---|---|---|---|---|
| Ask; reads only what you may see; bank numbers masked | assistant | — | ✗ assistant (not shown; can't read bills) | — | ✗ assistant |
| Suggestions wait as cards in the chat; approve applies with history; stale not applied | assistant | — | ✗ assistant (can't suggest money) | n/a | n/a |
| Assistant page: past chats, draft a punch item, edit then approve, reject, What the assistant changed by day/project, undo | assistant-page | ✗ assistant-page (can't see, approve, reject, edit or undo the owner's, by API) | ✗ assistant-page (page refused; can't read the owner's by API) | n/a | n/a |
| Owner can't see or decide another person's suggestions (0028, per person) | ✗ assistant-page | assistant-page (own suggestion) | n/a | n/a | n/a |
| Clock-in reminder setting (Time → Reminders) | assistant-page | — | ✗ assistant-page (API) | n/a | n/a |
| Chats private, reopen, delete; monthly cap; standing instructions | assistant | assistant (can't see owner's chats) | n/a | n/a | n/a |

## App routes outside the Hub

| Action | owner | office | field | sub | outsider |
|---|---|---|---|---|---|
| Home dashboard / sub's project list | roles | — | roles | roles | — |
| Open the Hub | roles | roles | roles | ✗ roles | ✗ roles (sees none of ours) |
| Projects page ↔ Hub projects, add a project | projects-hub, fixes | — | — | n/a | n/a |
| Project picker (search, keyboard, Company View, phone) | picker | — | picker | n/a | n/a |
| Account menu, My settings, rename company | account, fixes | — | — | — | — |
| Saves from another website refused | ✗ roles | — | — | — | — |

## Language (Spanish, plan-spanish.md)

Each screen opened in Spanish on a computer and a phone fails on leftover English fixed words, raw word keys, buttons or
table headers whose words don't fit, broken images, page errors or a page language other than `es`.

| Action | owner | office | field | sub | outsider |
|---|---|---|---|---|---|
| Step 1 screens (sign-in, Home, My Work, Time clock, menu, Hub punch / schedule / photos / RFIs), switch back to English | spanish | spanish | spanish | — | n/a |
| Step 2 office & money screens (Hub Overview, Invoices, Estimates, Budget, Documents, Draws, Change orders, Closeout, Job Cost, Hub forms; Needs Your Call, Team, My settings, Assistant settings, Reminder keys, Review time, Client hours, Job pins, Portals, Client & sub views); English unchanged | spanish-office | spanish-office | spanish-office (without and with "Can handle money") | — | n/a |

## Files, email attachments, notes, health check (owner request 2026-12-08)

Added after photos broke on the live site (the two-way sync copied records but not their files). These test Claude's
scripts (`hub-twoway.mjs`, `hub-attach.mjs`, `hub-notes.mjs`, `hub-health.mjs`) end to end on the rehearsal copy with
the copy's sync key, and check what people get through the real website's `/_blob/<id>` route with the rehearsal logins.
Not part of the 545-cell matrix above (the scripts are not a person's role); roles are named where the website is used.

| Check | Suite | Roles through the website |
|---|---|---|
| Record made in the Projects app with an attachment `{id,name,…}` and a photo thumb `/_blob/<id>`: after `plan` + `files` (read_asset simulated from the stand-in artifact's files on disk) both files are in website storage | sync-files | field opens both, byte for byte |
| A bill's file synced the same way stays money-only | sync-files | owner opens it; ✗ field |
| Nothing uploaded twice (next full and hourly runs need and copy nothing; storage objects untouched) | sync-files | — |
| A file in neither place: `files` exits non-zero and lists it in `files-missing.json`; still listed next run | sync-files | — |
| `check-files` finds a file deleted from storage afterwards (with its record), and the next run puts it back | sync-files | field opens it again |
| hub-attach: PDF / JPG / DOCX onto a document, an invoice, a draw and a change order; `plan` writes nothing; only `attachments` changes | attach | — |
| hub-attach reruns are no-ops (applied.json; and with applied.json deleted, the sha already on the record); same file twice → once | attach | — |
| hub-attach skips bad paths, path tricks, missing records, non-https sources (http, javascript:), unsupported types, files over 50 MB, missing files | attach | — |
| Files attached to a document can be opened by field staff; on invoices, draws, change orders only with money access | attach | owner, office open; ✗ field (field opens the document's) |
| A write with an old version is answered at once, and leaves no retry loop on the database | ✗ attach, ✗ notes (Bug D) | — |
| A person changes the record between the script's read and its write: retried from the new version, their change kept; twice → FAILED, exit 2, next run adds it | attach | office (the person) |
| hub-notes: rewrite written; only the field changes; the old text is the `before` in hub_changes; a rerun writes nothing | notes | — |
| hub-notes: record changed before / during the run → skipped, the person's text kept | notes | office, field (the people) |
| hub-notes guards: invented number, invented date, invented link, dropped money amount → not written; `check` writes nothing | notes, script-units | — |
| hub-health: healthy → exit 0; no sync state → exit 2 (not "healthy") | health | — |
| hub-health: a stored file deleted → listed, exit 3; `javascript:` / `http:` attachment link → bad link, exit 3 | health | — |
| hub-health: Gmail-only document made now (after the last sync run) → newAttach, exit 3; an old one is backlog only | health | — |
| hub-health: long note written now → newNotes, exit 3 | health | — |
| Seeded files on every record type (invoice, punch, phase, event, photo day, document, change order, draw, estimate, closeout, RFI) open through `/_blob`, byte for byte | files-shown | owner all; office money files; field all non-money; ✗ field money files |
| Site Photos and punch-card pictures really load (naturalWidth > 0) | files-shown | owner, field |
| Every browser suite fails on a broken picture (img error / naturalWidth 0) or a `/_blob` request that answers 400+ on any page it opens (`media-guard.cjs`); checked by breaking one on purpose | files-shown + all browser suites | every login the suites use |

Seed data: `fake-seed.py` writes small real JPG / PDF / DOCX files into `fake-files/` and puts them on every record
type in `fake-export/` (photo day `photos/d20261201` with two thumbs, punch `p3`, document `doc1`, change order `co1`,
draw `dr1`, estimate `est1`, closeout `cl1`, RFI `rfi1`, and on the existing invoice, phase and event).

## Bugs found

### Bug A: field staff are shown "+ Add item" on Closeout, but every save is refused — FIXED (0023)
**Fixed 2026-12-07:** owner decision "field staff should be able to add closeout items"; `closeout` added to the
staff write rule in migration 0023. `closeout.cjs` now expects the field add (and mark done) to succeed and office to
see it; field still can't add an invoice. The original report follows.

`closeout.cjs` check "Field: no '+ Add item' button on a list they aren't allowed to change" FAILs on purpose.

- **Why it happens:** the database only lets staff without money access write `punch`, `events`, `photos`, `documents`,
  `phases`, `rfis` and `guestphotos` (`private.hub_can_write`; migration 0017 and later). `closeout` is not in that
  list. The Hub page still shows the Closeout tab to field staff with "+ Add item", the item form and Save.
- **What field staff see:** the save looks like it worked, then the toast says "Couldn't save: You don’t have permission
  to change that." and the item disappears. Nothing is written, so this is not a data leak. They just can't do what the
  page offers.
- **Repro (rehearsal copy):**
  1. Sign in as `field@rehearsal.test` and open `/hub#closeout` on 103 Granite Ridge.
  2. Press "+ Add item", type "Door closer", and press Save.
  3. You see the toast "Couldn't save: You don’t have permission to change that." and the row vanishes.
  4. The same thing as an API call: `POST /api/hub/write` with path `projects/103-granite-ridge/closeout/x` returns 403.
  5. Marking an existing item done is refused the same way.
- **Decision for the owner:** either let field staff write closeout (database rule) or hide the Add button and Save for
  them (page). The test passes once the page and the database agree.

### Bug B: change-order money reaches field staff through Plans & Documents — FIXED (0023)
**Fixed 2026-12-07:** migration 0023 makes `coAmount` on documents money: the database cuts it out for anyone without
the money switch on every read path (Hub read, live feed, history, assistant tools; guest shares never carried it),
refuses a cost change or the delete of a document carrying a cost, and keeps the stored cost when they save the
document. The page hides the totals panel and the cost input for them. `documents.cjs` now passes and also checks the
field save keeps the cost and a cost change is refused and rolled back. The original report follows.

`documents.cjs` checks "Field: change-order document costs are hidden from field staff" and "Field: no change-order
money totals on their Documents tab" FAIL on purpose.

- **Why it happens:** `documents` is not a money collection (`private.hub_is_money`), so the whole record goes to
  field staff. That includes a change-order document's cost (`coAmount`). The Documents tab also shows field staff the
  "Approved / Pending change orders $…" totals panel, and field staff can write `coAmount`.
- **Repro (rehearsal copy):**
  1. As `owner@rehearsal.test`, open `/hub#documents`, press Add, and fill in type "Change Orders", a title, discipline
     and date, CO # 3 and cost 1,250. Save.
  2. Sign in as `field@rehearsal.test` and open `/hub#documents`. The panel shows "Pending change orders $1,250".
  3. In the field user's browser console, run
     `await (await fetch('/api/hub/read?parent=projects/103-granite-ridge/documents')).json()`. The CO document comes
     back with `coAmount: 1250`.
- **Rule this breaks:** money (change orders included) is hidden from field staff without the money switch. The
  Change Orders tab itself is hidden and refused correctly; only this side door leaks.

### Bug C: photos and files synced from the Projects app were money-only, so field staff saw broken pictures — FIXED (hub-twoway.mjs)
- **Found by:** sync-files ("field opens the synced photo thumb", and the broken-file guard on field's Home page).
- **Cause:** `plan` wrote the record first and registered its files afterwards. The database makes a file visible to
  field staff when a non-money record that uses it is written, but only for files already registered; files registered
  later keep the default (money-only). Owner and office saw the photos; field staff got a broken picture.
- **Fix:** `plan` now registers the files before it writes any record. Files of records synced before this fix stay
  money-only on the live site until something rewrites those records: see the report of 2026-12-08.

### Bug D: a version conflict makes the database API retry the write forever — OPEN (needs the owner's OK: database change)
- **Found by:** attach-e2e ("a write with an old version is refused at once", the race checks) and notes-e2e.
- **What happens:** `hub_sync_write` refuses a stale write with SQLSTATE 40001. The database API (PostgREST) retries
  40001 by itself, without end: the script gets no answer (a 504 after 60 s), and the database keeps failing the same
  write about a thousand times a second until the API restarts. Affects the two-way sync, hub-attach, hub-notes and
  hub-add-files whenever a person edits a record while a script writes it.
- **Fix proposed (tried on the rehearsal copy: answered 409 in 33 ms):** in `private.hub_apply`, raise the conflict with
  `errcode = 'PT409'` instead of `'40001'` (a new migration), and catch `PT409` where `40001` is caught today
  (0011 / 0023 functions, `src/lib/hub-api.ts`). The scripts already accept `PT409`, and no longer resend a write the
  API timed out on (each resend started another endless loop). The 8 checks for it (6 in attach, 2 in notes) FAIL on purpose until then.

### Bug E: the daily health check missed records made after the last sync run — FIXED (hub-health.mjs)
- **Found by:** health-e2e ("new Gmail-only document (made after the last sync)").
- **Cause:** it checked only the records on the sync's list as of its last run; with no sync state at all it checked
  nothing and said healthy. **Fix:** it adds every record changed since then from the change log, and exits 2 when there
  is no sync state.

### Bug F: the note-rewrite guard let up to two money amounts drop out — FIXED (hub-notes.mjs)
- The script's own rule is "every money amount of the old text is still in the new text or in one of the record's
  fields"; the code only refused a rewrite that dropped three or more. Now any dropped amount is refused
  (`hub-notes.test.mjs` and notes-e2e check it).

### Bug G: the nightly run stopped other rehearsals' sites, and suites ignored the copy's ports — FIXED (nightly.sh, suites)
- `nightly.sh` killed every `next-server` on the machine (a site of another rehearsal running beside it went down
  mid-run), and most suites had the default ports written in, so a copy on its own ports (`REHEARSAL_STACK`) could not
  be tested. `nightly.sh` now stops only its own port; suites read `REHEARSAL_BASE` / `REHEARSAL_DB` /
  `NEXT_PUBLIC_SUPABASE_URL` / `REHEARSAL_INBOX` from `env.sh` (which now also exports `REHEARSAL_BASE`).

### Stress test 2026-12-09 (nightly twice + a heavier crowd): what failed and why
Run 1 (latest code, crowd 20 rounds): 9 of 62 suites failed. One was a page bug; the rest were tests left behind by the
day's owner changes, timing, or data other suites left. All fixed; run 2 on a fresh copy passed.
- **Page bug, `/my-work` (boxes):** the Overdue / Assigned to me / Recently changed headings and counts sat straight on
  the wallpaper (owner rule 2026-12-09: every text in a dark 95% box). Each section is now one `.sbox` with its
  heading, list and "next due" line inside (`src/app/(app)/my-work/page.tsx`). `boxes.cjs` already checks `/my-work`.
- **Stale after the owner's menu change (Estimate / Takeoff and Cost Book open their own pages):** `estimates`,
  `readable-notes` (both opened the project's Estimates tab through the menu, which now goes to `/hub/estimate`;
  `H.tab()` opens it by `#estimates` like the links inside the Hub do) and `assistant-bar` (it clicked every menu entry
  and lost the Hub after Cost Book; those entries are now checked to open their page).
- **Stale after other owner changes:** `fixes` ("My Settings" is title case since the menu change), `layout` (the Today
  boxes pushed the third box below a 900 px window, so the drag aimed off the screen), `language-first` (the field
  crew's phone bar no longer shows "Resumen"; it checks the punch list they land on is in Spanish).
- **Timing (flaky on a busy machine):** `time` (a field worker sent from `/time/review` is redirected in the browser
  after the streamed page loads; it now waits for the address to change and checks no review content is shown) and
  `web-board` (an item opened by a click arrived after the fixed 900 ms and broke the drag that followed; it waits now).
  The third run caught the same redirect timing in `assistant-page` (field sent away from `/assistant`, 500 ms); it and
  `projects-hub` (field sent away from `/projects/match`, 800 ms) wait for the address now.
- **Order-dependent data:** `guests`, `shares`, `views`, `web-board` found the website project by its name, which
  changes to "103 Granite Ridge" once it is matched to the Hub (`projects-hub`, `markup`); they use setup.sh's fixed id.
  `draw-draft` counted shifts `time.cjs` left on 103 Granite Ridge (18.42 h instead of 14); it now parks the other
  shifts on that project while it runs and puts them back afterwards.
- **crowd.mjs** now times every call (p50 / p95 / p99 / max per function), fails on any 5xx (a refusal must be a 4xx,
  not the server falling over) and takes `CROWD_SCALE` for heavier runs.

### Observation (not a fixed bug): a punch item with an old status is counted but not shown
The made-up punch item `p2` has status `open` (an old status). The Punch List header counts it ("6 items"), but no board
column shows it. Real records with old statuses would be invisible on the board the same way. Not changed here (the Hub
page comes from the Projects artifact).

### Observation (not a bug)
The fake-export invoice "Example Lumber #1001" has no invoice date. The form requires one, so it can't be saved again
until a date is added. `invoices.cjs` gives it a date for the run and puts the record back afterwards. Real imported
invoices without a date would behave the same way. Worth knowing for the sync.

## Not covered / can't test yet

The `—` cells above fall into these groups:

- **Office on owner-only flows** (many `—` in the office column): office has the same database rights as the owner
  (`can_money`). The office column covers one representative edit per money tab (invoices, change orders, draws,
  estimates, budget, closeout) plus crowd's API edits. The page flows the owner tests are not repeated for office.
  **Not covered yet**; low risk, because the rights are identical.
- **Sub on Hub actions with no guest path** (`—` in the sub column): the sub can't open `/hub`, and guests reach Hub
  data only through `guest_hub` (punch, phases, RFIs, photos, documents sections) and `guest_items`. Each tab has at
  least one refused sub read or write. The remaining `—` cells are other ops on the same refused path, so they are
  covered in kind, not one by one.
- **Outsider `—` cells:** the other company's Hub is not live, so every write from it gets the same 403 ("still a
  read-only copy"). Each tab tests at least one refused outsider read and write.
- **Field `—` on schedule Baseline, calendar statuses and delete, closeout edit / attach, punch board:** these are
  allowed for field (closeout too since 0023) through the same write rule the field add / move checks already
  exercise. **Not covered yet** as page flows.
- **Job Cost tab:** read-only. It shows the nightly accounting sheet (`jobcost`, `ops/apsheet`), which the sync writes,
  not people. There is no user action besides reading. Field is refused (money) in `roles` ("every Hub tab opens").
  **Can't test yet** beyond opening it, because the rehearsal has no fake accounting sheet to compare against.
- **Estimator (cost book, review queue, estimates, exports):** covered by `estimator.cjs` (2026-12-09, 83 checks): owner and office edit; office/admin accept or reject prices, field with the money switch sees the queue read-only and is refused by the API and the database; field without the switch, sub, outsider and signed out see no page, no tab, no export and no rows through the database API.
- **"Unpaid Bills" / "Overdue" tiles in Company View (ops/apsheet):** covered by `unpaid-bills.cjs` (2026-12-09): both tiles open the in-app list `/hub/bills` (no new tab, nothing sent to claude.ai), built from `ops/apbills` imported from the made-up sheet `fake-ap-sheet.html`; totals, the sheet's rules, project filter, money gating per role. Side by side with the real sheet (local copy only, not kept): 60/60 rows, totals, groups and footer identical in both views.
- **Subcontractors directory (subs/*, `/hub/subs`):** covered by `subs.cjs` (2026-12-09): staff-only page from the side menu, EAS Framing only under Our crew, search and filters, version-checked edits, C3 refusals, guests / other company / signed out refused on page and API; hostile `subs/*` record rendered for owner and field in `attacks14.cjs`; rules in `scripts/subs-import.test.mjs`.
- **Dropbox photo links and anything that reaches Dropbox, Gmail, QuickBooks or Notion:** the rehearsal never touches
  real services. **Can't test.**
- **Bot check on sign-in (Turnstile):** needs `REHEARSAL_CAPTCHA=1` and a separate setup; it runs as `captcha.cjs`,
  not nightly (see README).
- **Sub and outsider on the time clock:** subs have no time-clock screens. The outsider is covered only as "another
  company" in crowd. **Not covered** with the actual logins.
- **Sub in Spanish** (Language rows): clients and subs see the Hub through Portals; Portals words are Spanish since step 1,
  but no suite signs a guest in with `lang = es` yet. **Not covered yet.**

## Counts

- 115 actions (rows) × 5 roles = 575 cells.
- **Covered: 278** (done and must succeed, or tried and must be refused and rolled back).
- **Not covered: 174** (`—`, explained above).
- Not applicable: 123 (`n/a`: the role has no such action, e.g. a sub has no time clock).
- Rows covered for every role that has the action: 22. Rows with no coverage at all: 0.
- Bugs found: 2 (A, B); the 3 checks that show them FAIL on purpose until they are fixed.
- Files / attachments / notes / health (2026-12-08, outside the matrix): 21 rows above, 6 new suites
  (script-units, sync-files, attach, notes, health, files-shown) plus the broken-file guard in every browser suite.
  Bugs C–G; C, E, F, G fixed, D open (its 6 checks in attach and 2 in notes FAIL on purpose until the database change).
