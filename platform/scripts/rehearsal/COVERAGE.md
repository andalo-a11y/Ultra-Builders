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
| EAS Framing refused as a vendor (our payroll) | invoices | office-invoices | n/a: can't add | n/a | n/a |
| Edit amount | invoices, crowd | invoices, crowd | ✗ invoices, ✗ crowd | ✗ matrix-gaps | ✗ invoices |
| Edit vendor / date (due date follows) | invoices, crowd | crowd | ✗ crowd | ✗ matrix-gaps | ✗ crowd |
| Overdue display | invoices | office-invoices | n/a | n/a | n/a |
| Pay in full (amount, date, method) | invoices | office-invoices | n/a | n/a | n/a |
| Attach a screenshot to an existing invoice: no duplicate warning | invoices | office-invoices | n/a | n/a | n/a |
| Duplicate rules (same # written differently, same amount new #, other vendor, edit into a dup) | invoices | office-invoices | n/a | n/a | n/a |
| Search / status filter | invoices | office-invoices | n/a | n/a | n/a |
| Export CSV | invoices | office-invoices | n/a | n/a | n/a |
| Delete (two presses) | invoices | office-invoices | ✗ invoices | ✗ matrix-gaps | ✗ invoices |
| Field with the money switch on → allowed; switched off → refused at once | n/a | n/a | invoices (field2@), crowd | n/a | n/a |

## Change orders

| Action | owner | office | field | sub | outsider |
|---|---|---|---|---|---|
| Open the tab / list | change-orders | change-orders | ✗ change-orders (hidden, reads nothing, no amounts on Overview) | ✗ change-orders | ✗ change-orders |
| Add (numbering, required fields, notice due) | change-orders | office-change-orders | ✗ change-orders | ✗ matrix-gaps | ✗ matrix-gaps |
| Edit amount / description / notes | change-orders, crowd | crowd | ✗ change-orders, ✗ crowd | ✗ matrix-gaps | ✗ change-orders, ✗ crowd |
| Status change (every status; signed / rejected totals) | change-orders, crowd | change-orders, crowd | ✗ change-orders, ✗ crowd | ✗ change-orders | ✗ crowd |
| Notice late → Overview Needs Attention; work started not signed flag | change-orders | office-change-orders | n/a | n/a | n/a |
| Attach a file (money file) | change-orders, attachments | office-change-orders | ✗ change-orders, ✗ attachments (can't open it) | ✗ change-orders (can't open it) | ✗ matrix-gaps |
| Company View shows open change orders | change-orders | office-change-orders | n/a | n/a | n/a |
| Share Hub change orders with a guest | ✗ change-orders (share builder refuses money) | office-change-orders | n/a | ✗ change-orders (guest_hub section refused) | n/a |
| Website change orders shared with a sub's company | — | — | n/a | change-orders (sees only theirs, no crew names / prices) | ✗ change-orders |
| Delete | change-orders | office-change-orders | ✗ change-orders | ✗ matrix-gaps | ✗ matrix-gaps |

## Loan draws

| Action | owner | office | field | sub | outsider |
|---|---|---|---|---|---|
| Open the tab / list | draws | draws | ✗ draws (hidden, reads nothing, no amounts on Overview) | ✗ draws | ✗ draws |
| Create (numbering, duplicate # and 0 refused; named draw "Retainer" saved, sorted by date, not counted for next #) | draws | office-draws | ✗ draws | ✗ matrix-gaps | ✗ matrix-gaps |
| Put invoices in a draw (invoice form) / take one out | draws | office-draws | ✗ draws | ✗ matrix-gaps | ✗ matrix-gaps |
| Totals, documented count, Use invoice total | draws | office-draws | n/a | n/a | n/a |
| Status draft → submitted → funded (billing status on invoices) | draws, crowd | crowd | ✗ draws, ✗ crowd | ✗ matrix-gaps | ✗ crowd |
| Edit amount | crowd | draws, crowd | ✗ crowd | ✗ draws | ✗ draws, ✗ crowd |
| Company View: awaiting funding, Late after 30 days | draws | office-draws | n/a | n/a | n/a |
| Attach a file (money file) | draws | office-draws | — | ✗ matrix-gaps | ✗ matrix-gaps |
| Backup CSV / invoices filter by draw | draws | office-draws | n/a | n/a | n/a |
| Delete (invoices stay, unassigned) | draws | office-draws | ✗ draws | ✗ matrix-gaps | ✗ matrix-gaps |
| Prepare next draw (2026-12-09): cutoff, EAS Framing billed as labor, statement/hold/retainage/duplicates left off, draft only | draw-draft | draw-draft (Spanish panel) | ✗ draw-draft (no button, writes refused, crew-hours API 403); field + money switch: button, crew-hours API 403, reads crew totals only (no names/hours), no crew table or LABOR SUPPORT page | ✗ draw-draft | — |
| Draft: remove/add bills, own lines, crew hours from the time clock (this project only; trade, rates, unapproved; office-only per-person lines), fee % project/one-off (default 12%), totals, cumulative Excel/PDF, "Framing / GC Labor" section, backup PDF (FRAMING / GC LABOR divider, LABOR SUPPORT, EAS divider), ready, delete; never submitted/funded | draw-draft | office-draw-draft | n/a | n/a | n/a |
| Draw package builder (0050, 2026-12-10): Create draw on Loan Draws, block checklist, supplier tick-all, rates (no default, hint, <$40 warning), move/reorder, summary sheets, loose files, Build PDFs (sheet + supporting + combined), rebuild replaces, office-only supporting PDF, another project's file refused, phone, Spanish | draw-package | draw-package (Spanish) | ✗ draw-package (no button, no files); field + money switch: reads the draft and opens the sheet PDF, never the supporting PDF, can't store an office-only file | ✗ draw-package (neither PDF) | — |
| Supplier materials (2026-12-09): import (dry run, apply twice, person-edited records kept), one row per job per supplier with "N invoices" in All Projects Invoices, project Invoices and Unpaid Bills (statement line replaced), Open shows the picture inline / PDF in a new tab, 390 px, each invoice a draw line with all pages in the backup PDF | supplier-materials | — (strings in es.ts) | n/a | n/a | n/a |

## Estimates

| Action | owner | office | field | sub | outsider |
|---|---|---|---|---|---|
| Open the tab / list | estimates | estimates | ✗ estimates (hidden, reads nothing) | ✗ estimates | ✗ estimates |
| Add with PDF, download from list | estimates | office-estimates | ✗ estimates (can't open the PDF) | ✗ matrix-gaps | ✗ matrix-gaps |
| Edit amount / notes | estimates | office-estimates | ✗ estimates | ✗ estimates | ✗ matrix-gaps |
| Status change (accepted, declined, expired on Overview) | estimates | estimates | n/a | n/a | n/a |
| Invoice against it; left to bill / Over; Budget "Quoted" | estimates | office-estimates | n/a | n/a | n/a |
| Export CSV | estimates | office-estimates | n/a | n/a | n/a |
| Delete (invoices stay, unlinked) | estimates | office-estimates | ✗ estimates | ✗ matrix-gaps | ✗ estimates |

## Schedule (phases)

| Action | owner | office | field | sub | outsider |
|---|---|---|---|---|---|
| Open / list (date order, late, KPI, Make-Ready) | schedule | office-schedule | schedule | ✗ schedule (reads nothing directly) | ✗ schedule |
| Add (name required, finish not before start) | schedule | office-schedule | schedule | ✗ matrix-gaps | ✗ schedule |
| Move dates (reorders) | schedule, crowd | crowd | crowd | ✗ schedule | ✗ matrix-gaps |
| Edit % / status / constraints, mark Done | schedule, crowd | crowd | schedule, crowd | ✗ matrix-gaps | ✗ matrix-gaps |
| Set Baseline, slip shown (+4d) | schedule | office-schedule | matrix-gaps | n/a | n/a |
| Attach files | attachments | attachments (office's files) | attachments (opens office's files) | ✗ matrix-gaps | ✗ matrix-gaps |
| Drag to reorder | reorder | — | — | n/a | n/a |
| Delete | schedule | office-schedule | matrix-gaps | ✗ matrix-gaps | ✗ schedule |

## Closeout

| Action | owner | office | field | sub | outsider |
|---|---|---|---|---|---|
| Open / list (types, overdue, open count, Overview, Company View) | closeout | closeout | closeout (reads it) | ✗ closeout | ✗ closeout |
| Add item / document | closeout | office-closeout | closeout (owner decision 2026-12-07, 0023; office sees it) | ✗ matrix-gaps | ✗ matrix-gaps |
| Edit due date / notes | closeout | office-closeout | matrix-gaps | ✗ matrix-gaps | ✗ matrix-gaps |
| Mark done / reopen | closeout | closeout | closeout | ✗ closeout | ✗ matrix-gaps |
| Attach a file | closeout | office-closeout | matrix-gaps | ✗ matrix-gaps | ✗ matrix-gaps |
| Delete | closeout | office-closeout | matrix-gaps | ✗ matrix-gaps | ✗ closeout |

## Budget and Project Settings

| Action | owner | office | field | sub | outsider |
|---|---|---|---|---|---|
| Open the Budget tab | budget | budget | ✗ budget (no tab; their project copy has no budget / loan) | ✗ budget | ✗ budget |
| Edit / add / remove lines (used line can't go), totals | budget | budget | ✗ budget (refused, rolled back) | ✗ budget | ✗ budget |
| Over-budget line in red; line opens its invoices | budget | office-budget | n/a | n/a | n/a |
| Export CSV | budget | office-budget | n/a | n/a | n/a |
| Project Settings: lender, loan #, loan amount → top bar | budget | office-budget | ✗ budget (top bar shows —) | — | — |
| Edit the project record (address etc.) | crowd | crowd | ✗ roles, ✗ crowd | — | ✗ crowd |

## Plans & Documents

| Action | owner | office | field | sub | outsider |
|---|---|---|---|---|---|
| Open / list | documents | office-documents | documents | ✗ documents (reads nothing directly) | ✗ documents |
| Add with file (required fields) | documents | office-documents | documents | ✗ matrix-gaps | ✗ matrix-gaps |
| Change-order document: number, cost, linked estimate, CO totals panel | documents | office-documents | ✗ documents (cost cut out by the database, totals and cost input hidden, cost change refused; their save keeps the cost — bug B fixed, 0023) | n/a | n/a |
| Filters (type, discipline, search), superseded / current only | documents | office-documents | — | n/a | n/a |
| Edit status (superseded, approved) | documents | office-documents | ✗ documents (can't change the linked estimate) | ✗ documents | ✗ matrix-gaps |
| Export register CSV | documents | office-documents | n/a | n/a | n/a |
| Delete | documents | office-documents | matrix-gaps | ✗ matrix-gaps | ✗ documents |
| "Upload plans (PDF)" drop zone on Estimate / Takeoff (2026-12-10): drop a PDF → New bid → Hub project + website project (active) + Plans & Documents record (plans, not money) + job Waiting; a failed step says which and Try again makes nothing twice; the worker claims and downloads it | plans; estimator (phone / iPad / desktop, project picked = default job, switch links) | estimator (sees the zone); plans_takeoff.sql (database steps) | ✗ estimator (money switch: no zone; no switch: no page); ✗ plans_takeoff.sql (project_for_hub, job start) | ✗ plans_takeoff.sql | ✗ plans_takeoff.sql (other company's file / project) |
| Drop zone: a renamed, corrupt, Word, 121-page or 600 MB file refused before anything is uploaded; a renamed file sent straight to the API refused by the server's content check | uploads | — | n/a | n/a | n/a |
| Drop zone: hostile file and bid names (HTML, `<script>`, javascript: look-alike, RTL, very long) shown as text in the AI takeoffs list, the estimate list, the project dropdown and the new bid's Plans tab | attacks14 | attacks14 | n/a | n/a | n/a |
| "Upload a completed takeoff" (0051, 2026-12-10): a sub's or supplier's takeoff / quote (CSV, .xlsx) → column check (first rows, remembered per source) → a NEW estimate in PM review, every line traced to its file row, flagged lines in a banner, supplier prices pending in the cost book Review; our own workbook round trip; a PDF kept as a reference; a dropped PDF asks plans or import | takeoff-import (desktop / iPhone / iPad, Spanish) | takeoff-import; takeoff_import.sql | ✗ takeoff-import (field with and without money: no button, API 403); ✗ takeoff_import.sql | ✗ takeoff-import; ✗ takeoff_import.sql | ✗ takeoff-import (another company's owner can't read or import our file); ✗ takeoff_import.sql |
| Upload a completed takeoff: lines can't be invented or faked (no file row/page, priced line without its source text, DB INVOICE without a company item, quantity-only file with prices, browser-sent lines, doctored mapping) | takeoff_import.sql; attacks14 | takeoff_import.sql | ✗ takeoff_import.sql | ✗ attacks14 | ✗ takeoff_import.sql |
| Upload a completed takeoff: hostile file name, vendor, quote number, descriptions and remembered label shown as text on the column check, the result, the estimate (banner, lines) and the proposal list | attacks14 | attacks14 | n/a | n/a | n/a |
| Shared with a client (no change orders, contracts hand-picked) | portals | — | n/a | portals (not switched on → can't open) | n/a |

## Calendar (events and inspections)

| Action | owner | office | field | sub | outsider |
|---|---|---|---|---|---|
| Add (title + date required, end not before start, https source) | calendar | office-calendar | calendar | ✗ matrix-gaps | ✗ calendar |
| Every status; failed / past inspection flagged on Overview | calendar | office-calendar | matrix-gaps | n/a | n/a |
| Move to another day; multi-day | calendar | office-calendar | calendar | ✗ calendar | ✗ matrix-gaps |
| Company View asks which project | calendar | office-calendar | n/a | n/a | n/a |
| Shows on Overview Coming Up and the Schedule's inspections row | calendar | office-calendar | — | n/a | n/a |
| No money items on the calendar | n/a | n/a | calendar | n/a | n/a |
| Read | calendar | office-calendar | calendar | ✗ calendar | ✗ calendar |
| Delete | calendar | office-calendar | matrix-gaps | ✗ matrix-gaps | ✗ matrix-gaps |
| Inspection details (0046) kept by the calendar's form; stage follows the calendar status | calendar | office-calendar | — | n/a | n/a |

## Inspections (0046, owner OK 2026-12-10)

The sub and client columns are portal users (calendar screen on, every calendar field ticked).

| Action | owner | office | field | sub | outsider |
|---|---|---|---|---|---|
| Open the tab (Field group, after Daily Log); old records show their stage from the status | inspections | inspections | inspections (phone: one column, sticky "+ Inspection") | ✗ inspections (no tab, no code) | ✗ inspections (reads nothing) |
| Add (Requested → tentative); permit #, agency, inspector | inspections | — | inspections (phone) | ✗ inspections | ✗ inspections |
| Date → Scheduled; window | inspections | — | — | ✗ inspections | n/a |
| Files per step (request confirmation, correction notice, photo with Take photo) | inspections | — | inspections (phone camera) | ✗ inspections (can't open the files) | n/a |
| Failed + corrections; Make punch items (linked both ways) | inspections | — | — | n/a | n/a |
| Request re-inspection (linked chain, history) | inspections | — | — | n/a | n/a |
| Passed refused while punch items open, allowed with a reason | inspections | — | — | n/a | n/a |
| Result date | inspections | inspections | — | n/a | n/a |
| Bad values refused by the database (stage, javascript: link, step kind, long result, extra inspector keys) | inspections | — | — | n/a | n/a |
| Portal calendar never carries the details | n/a | n/a | n/a | inspections (client and sub) | n/a |
| Daily log result reaches the inspection; details kept | n/a | n/a | daily-logs | n/a | n/a |
| Journal: days fill themselves in; Day / Week / Month | journal | — | journal | journal (client, phone, Spanish) | n/a |
| Journal: approve, approve week, edit, leave a photo out, don't share, take back, Undo, late photos, changed-while-looking | journal | journal | ✗ journal | ✗ journal | n/a |
| All Projects list + filters (Waiting for a date, This week, Failed with open corrections, No result yet); a row opens it | inspections, allprojects | — | — | n/a | n/a |
| Hostile text in every detail rendered as text (owner, office, field) | attacks14 | attacks14 | attacks14 | n/a | n/a |
| Spanish (tab, new inspection sheet) | spanish | — | spanish | n/a | n/a |

## Overview, Needs Your Call, Update Log

| Action | owner | office | field | sub | outsider |
|---|---|---|---|---|---|
| Needs Your Call: Yes, Do It (note required) / Ignore | overview | office-overview | ✗ overview (no box, reads nothing, refused) | ✗ overview | ✗ overview |
| Update line → Update Log | overview | office-overview | overview (no line shown) | n/a | n/a |
| KPI tiles open their tab | overview | office-overview | — | n/a | n/a |
| Company View: Needs Your Call opens the job | overview | office-overview | n/a | n/a | n/a |
| Needs Your Call detail readable: bullet lines, bold labels, link chips (Email ↗ office-only tip, QuickBooks ↗), Show more; `<img onerror>` text stays text | readable-notes | office-readable-notes | n/a (no box) | n/a | n/a |
| Notes box → "Sources" chips (de-duplicated, attachments' source links, no javascript:) | readable-notes (invoice, draw) | office-readable-notes | — | n/a | n/a |
| Open a record → its files with "Open ↗" (invoices, estimates, documents, draws, change orders; javascript: url defused) | readable-notes | office-readable-notes | ✗ readable-notes (reads no draws / change orders) | — | — |

## Punch list, RFIs, photos

| Action | owner | office | field | sub | outsider |
|---|---|---|---|---|---|
| Punch: add / edit / status / comment / photo | clicks, crowd | clicks, roles, crowd | clicks, roles, crowd | uploads (through their portal: a photo for a punch item shared with them, API; Sam opens it once office adds it) | ✗ roles, ✗ crowd |
| Punch: board drag (mouse, keyboard, touch) | board | — | matrix-gaps | n/a | n/a |
| Punch: delete | crowd | roles | roles | ✗ matrix-gaps | ✗ matrix-gaps |
| RFIs: write / required / send / answer / overdue / CSV | rfis | crowd | rfis, crowd | share (client/sub see shared RFIs, ask a question) | ✗ crowd |
| RFIs: edit status / answer under load | crowd | crowd | crowd | n/a | ✗ crowd |
| RFIs: attach | attachments | — | attachments (sees it) | ✗ matrix-gaps | ✗ matrix-gaps |
| RFIs: delete a draft (sent can't be) | rfis | — | rfis | ✗ matrix-gaps | ✗ matrix-gaps |
| Site photos: upload / open (GPS stripped) | uploads | roles | roles | uploads | — |
| Site photos copied from Dropbox (photo copy job): every photo in the grid (640 px previews), no "+N in Dropbox" tile, viewer opens the 2,400 px copy on our site, Overview "+N more"; GPS gone; removed photo → review item; website photos → Dropbox add-only | photos-copy | — | photos-copy (opens preview and full copy) | n/a | n/a |
| Site photos: missing file → retried, then "Photo not available yet" tile + Open in Dropbox ↗, no broken image | readable-notes | office-readable-notes | — | — | n/a |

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
| Clock in / lunch / switch job / clock out | n/a | n/a | time, crowd | ✗ matrix-gaps | ✗ crowd (other company) |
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
| Home dashboard / sub's project list | roles | devices (opens, phone / tablet / computer) | roles | roles | devices (opens on phone / tablet / computer) |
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
| Step 1 screens (sign-in, Home, My Work, Time clock, menu, Hub punch / schedule / photos / RFIs), switch back to English | spanish | spanish | spanish | devices (sub@ in Spanish on an iPhone: Home, portal Hub, Messages) | n/a |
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
| A write with an old version is answered at once, and leaves no retry loop on the database | attach, notes, abuse (Bug D, fixed 0034) | — |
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

### Bug D: a version conflict makes the database API retry the write forever — FIXED in the rehearsal copy (0026, repeated in 0034; owner runs the SQL)
- **Found by:** attach-e2e ("a write with an old version is refused at once", the race checks) and notes-e2e.
- **What happens:** `hub_sync_write` refuses a stale write with SQLSTATE 40001. The database API (PostgREST) retries
  40001 by itself, without end: the script gets no answer (a 504 after 60 s), and the database keeps failing the same
  write about a thousand times a second until the API restarts. Affects the two-way sync, hub-attach, hub-notes and
  hub-add-files whenever a person edits a record while a script writes it.
- **Fix proposed (tried on the rehearsal copy: answered 409 in 33 ms):** in `private.hub_apply`, raise the conflict with
  `errcode = 'PT409'` instead of `'40001'` (a new migration), and catch `PT409` where `40001` is caught today
  (0011 / 0023 functions, `src/lib/hub-api.ts`). The scripts already accept `PT409`, and no longer resend a write the
  API timed out on (each resend started another endless loop). The 8 checks for it (6 in attach, 2 in notes) failed on purpose until then.
- **Fix (0034_hub_hardening.sql, owner "yes to all" 2026-12-09):** `private.hub_apply` raises `PT409` (0026 did it
  first; 0034 re-creates the function with the same code, so 0034 alone also fixes it). `assistant_decide` (0028) and
  `src/lib/hub-api.ts` treat `PT409` like `40001`. The 8 checks pass; `abuse` and `supabase/tests/hub_hardening.sql`
  check a stale website save and a stale sync write get 409 / PT409 at once.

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

### Pass B (2026-12-09): devices, abuse and the remaining matrix cells

New suites: `office-*`, `matrix-gaps`, `devices`, `abuse`, `routes`; `unpaid-bills` gained an iPhone check. Test fix:
`estimates.cjs` timed out because the side-menu Estimates button now opens `/hub/estimate`; the helper opens the Hub's
estimates list directly. Run 1 of the full nightly found four more tests left behind by today's menu work (no app
bug): `assistant-bar` clicked Cost Book / Estimates as if they were Hub tabs (they open their own pages now);
`owner-fixes` looked for "My settings" (now "My Settings", 83e713d); `layout` dragged to a box the new My Clock / My
To-dos row had pushed below a 900 px window; `language-first` looked for "Resumen" on the field crew's phone bar,
which no longer has Overview (6b64675). All four updated to the owner's new screens. Run 2 found one flaky check:
`time` gave field 800 ms to be sent away from `/time/review` (the redirect can arrive client-side once the page is
streaming); it now waits for the address to change.

Results, full nightly twice on stack 17: run 1, 74 of 79 suites passed (the four stale tests above and the Cost Book
taps in `devices`); run 2, after the fixes, 78 of 79 (the `time` flake, then 36/36 twice on its own). New suites in both
runs: office-* all pass, matrix-gaps 121/121, devices 381/385 → 385/385, abuse 25/25, routes 21/21, unpaid-bills 63/63.

### Bug H: Unpaid Bills scrolled sideways on an iPhone — FIXED (src/hub/bills.ts)
The bills table was wider than a 390 px screen. On phones each bill is now a two-line row: name and amount on top,
dates, reference, age and status below. `unpaid-bills` section 4b checks it at both list views.

### Bug I: main buttons were smaller than a finger on touch screens — FIXED (globals.css, today.ts, estimator.ts, subs.ts)
Save, Got it, Clock in ›, New chat, New project and similar buttons were under 44 px tall on phones and tablets. On touch
screens (`pointer: coarse`) primary buttons are now at least 44 × 44 px. Computers are unchanged. Checked by `devices`
(run 1 still caught the Cost Book's Search and Save item buttons at 35 px; fixed in estimator.ts).

### Bug J: money boxes took impossible amounts — FIXED (src/hub/guards.ts)
Typing `1e309` saved an invoice with no amount; $999 trillion saved as is. The Hub's money boxes (invoice amount and
paid, expense, change order, draw amounts) now refuse anything that isn't a number up to $50,000,000, with a message in
the form (English or Spanish). Checked by `abuse`. **Server side (0034):** the database refuses the same through the API
or a script (400, names the field); `abuse` sends them straight to `/api/hub/write`.

### Bug K: an expired session showed "Unexpected token '<'" — FIXED (src/hub/shim.ts)
When the sign-in had expired, a save got the sign-in page back, showed a raw error and left the unsaved row on screen as
if it had saved. It now says the save failed and sends the person to sign in. Checked by `abuse`.

### Bug L: one record with a nonsense date stopped the whole Hub — FIXED (hub-page-fixes.mjs "bad-date-no-crash")
A record whose date was not a real date (possible through the API or a sync) crashed every Hub page with "Invalid time
value". Bad dates now show as "—". Checked by `abuse`. **Server side (0034):** a date that isn't a real `YYYY-MM-DD`
is refused (400) on every Hub write; records that already hold one stay readable.

### Bug M: two tabs editing one record lost the first person's change — FIXED for different fields (src/hub/shim.ts)
Tab A changed the notes, tab B (opened earlier) changed the amount; B's save wiped A's notes. The Hub now re-reads the
record before saving an edit and keeps the other person's changes to other fields. If both changed the same field, the
last save wins (a full fix needs versioned writes: a database change for the owner to approve). Checked by `abuse`.
**Same field (0034):** website saves now send the version they read; a save of the same field after someone else's is
refused and tab B sees "Someone else just changed this — here's their version" with both values, **Re-apply my change**
or **Keep their version** (src/hub/shim.ts). Lists (comments, files) are combined. `abuse` checks both buttons.

### Bug N: the Hub Calendar tab was English on Spanish screens — FIXED (hub-page-fixes.mjs "calendar-words", i18n)
Month / Week / Agenda, Today, Add, the empty messages and the day names are now translated. Checked by `devices`.

### Bug O: the Projects page was English on Spanish screens — FIXED (src/app/(app)/projects/page.tsx, i18n)
Every fixed word on `/projects` now goes through the translation list. Checked by `devices`.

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

- **Office on owner-only flows:** covered since pass B (2026-12-09): the twelve owner page suites run again as office
  (`office-*` in nightly, `REHEARSAL_OWNER_AS=office`). The office `—` cells left are flows outside those suites
  (website board, share files, assistant, picker, settings) where office has the owner's rights.
- **Sub and outsider on Hub actions:** covered since pass B by `matrix-gaps`: every write op (add, edit, status,
  attach, move, delete) on every Hub collection is refused with their real logins and the database is unchanged, and
  their reads come back empty. The `—` cells left are non-Hub flows (assistant, shares, saved views, settings).
- **Field on schedule Baseline, calendar statuses and delete, closeout edit / attach, punch statuses, RFI files:**
  covered since pass B by `matrix-gaps`. Still `—` for field: drag to reorder phases, document filters, KPI tiles and
  some share / website-board flows (same write rule as the covered ones).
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
- **Sub and outsider on the time clock:** covered since pass B by `matrix-gaps`: clocking in to our job and clocking our
  crew in are refused by the database with their real logins, nothing is written, and their Time page has no clock.
- **Sub in Spanish:** covered since pass B by `devices` (sub@ with `lang = es` on an iPhone: Home, portal Hub,
  Messages; no English left).

## Counts

Pass B (2026-12-09), counted by script over the table rows:

- 121 actions (rows) × 5 roles = 605 cells.
- **Covered: 416** (was 292 before pass B).
- **Not covered: 53** (was 177; `—`, explained above).
- Not applicable: 136 (`n/a`: the role has no such action, e.g. a sub has no time clock).
- New in pass B: `office-*` (12 owner suites run as office), `matrix-gaps`, `devices`, `abuse`, `routes`, and the
  iPhone layout check in `unpaid-bills`. Bugs H–O, all fixed (see "Bugs found").

2026-12-10: +3 rows for the takeoff drop zone (Plans & Documents), not yet in the counts above.
2026-12-10: +3 rows for "Upload a completed takeoff" (takeoff-import, takeoff_import.sql, attacks14 11c), not yet in the counts above.

Earlier counts (2026-12-08, 115 rows): covered 278, not covered 174, n/a 123. Bug D: fixed by 0026/0034 (its 6 checks in
attach and 2 in notes pass).

### Hub hardening (0034, 2026-12-09): fake photos are refused by the server
Pass B's `abuse` uploaded a text file renamed `.jpg`: the page's own check refused it, but nothing on the server looked
inside uploads. Now `/api/hub/upload` and `/api/guest/upload` read the first 4 KB back as the uploader and refuse
bytes that don't match the registered type and name (`src/lib/file-sniff.mjs`; 400 `content_mismatch`, staff upload
removed). `abuse` (staff) and `uploads` (client) send a text file and an HTML page named `.jpg` straight to the API;
`attach` checks `hub-attach` skips a fake `.jpg` email attachment.
