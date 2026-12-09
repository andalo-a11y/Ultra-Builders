# Rehearsal: test the site with fake staff before real people use it

Builds a private copy of the whole site on this machine (its own database, logins and file storage
in Docker), loads a copy of the Project Hub data, and has scripted "robot staff" use it the way
people do. Nothing touches the live site, real accounts or real data.

**Run it before every change that reaches employees** (and before switch-over).

```bash
bash scripts/rehearsal/setup.sh <hub export dir> <hub files dir> /path/to/workdir
cd /path/to/workdir/app && . ../env.sh && npx next start -p 3000 -H 127.0.0.1     # leave running
. /path/to/workdir/env.sh && node scripts/rehearsal/roles.cjs && node scripts/rehearsal/clicks.cjs
```

Several rehearsals can run side by side: `REHEARSAL_STACK=<name> REHEARSAL_PORT=<base> REHEARSAL_SITE_PORT=<port>`
on `setup.sh` gives the copy its own Docker stack (API on base+21, database on base+22, test inbox on base+24; the local assistant and its fake model on base+99 / base+98) and
only ever removes that stack's own containers. Defaults: no name, base 54300, site 3000. `env.sh` then exports
`REHEARSAL_SITE`, `REHEARSAL_DB` and `REHEARSAL_INBOX`, which the suites read.

The export is the artifact's database saved with ArtifactData `out_dir`; files are its uploads.
These contain company data: keep them out of the repo. Screenshots land in `<workdir>/shots/`.

| Fake person | Login | Role |
|---|---|---|
| Olivia Owner | owner@rehearsal.test | owner |
| Oscar Office | office@rehearsal.test | office |
| Fiona Field, Frank Field | field@ / field2@rehearsal.test | field |
| Sam Sub | sub@rehearsal.test | sub (guest on one website project), Sam's Electric |
| Vera Volt | sub2@rehearsal.test | second sub on the same project, Volt Plumbing (Portals) |
| Xavier Outside | outsider@rehearsal.test | owner of a different company |

Password for all: `Rehearsal-Pass-2026` (local only).

**roles.cjs** (35 checks): sign-in per role; Home dashboard, calendar hover box, phone layout; who can
open the Hub; money hidden from field staff; a field punch item appears for office within seconds;
two people editing one item at once; refused saves (field → invoices/projects, other company,
other website) show a message and roll back; office invoice stays hidden from field; photo upload
and viewing; unsafe file types refused; deletes; change history names; Claude's sync feed; old
full copy locked after switch-over; every Hub tab opens without a crash.

**clicks.cjs** (11 checks): a field worker clicks + New Item, types, sets status/priority, comments,
attaches a photo; office watches it appear and marks it Done; a field worker on a **slow phone
connection (2 s per save)** keeps tapping and typing and nothing is lost; money screens are hidden
for field staff.

Found and fixed by the first rehearsal (2026-12-03): a title typed just before the notes could be
lost (page fix in `scripts/hub-page-fixes.mjs`); on slow connections text typed while a save was
still going out could vanish and saves could land out of order (saves now show instantly and go out
in order, `src/hub/shim.ts`); field staff saw empty money screens (now hidden).

## Time tracking (part 3)

`node scripts/rehearsal/time.cjs` (after applying `0006_timesheets.sql` to the local database). Fake phones at the job,
300 km away, and with location blocked; office pins a job, fixes an entry with a reason, approves the week, runs the client
report. It clears the local time tables first.

## Nightly run (owner decision 2026-12-06)
`bash scripts/rehearsal/nightly.sh [work dir] [crowd rounds]` builds the throwaway copy from **made-up data only**
(`fake-export/`, see FAKE-DATA.md; never real company data) and runs every suite: database attack tests,
50 fake users (`crowd.mjs`), two-way sync end to end, roles, clicks, time. One line per suite, a JSON report
in `<work dir>/nightly-report.json`, logs in `<work dir>/logs/`, exit 0 only if everything passed.
Scheduled task "Nightly test run" runs it every night; "Weekly AI testers" adds 5 exploratory testers once a week.
The time test backdates shifts without crossing 6 pm Denver, so the run works at any hour.
Every suite reads the copy's addresses from `env.sh` (`REHEARSAL_BASE`, `REHEARSAL_DB`, `NEXT_PUBLIC_SUPABASE_URL`,
`REHEARSAL_INBOX`), so `REHEARSAL_STACK=<name> REHEARSAL_PORT=<base> REHEARSAL_SITE_PORT=<port> bash nightly.sh …` runs
beside another rehearsal without touching it (nightly stops only the site on its own port).

**Files, attachments, notes, health (owner 2026-12-08, after broken photos on the live site):** `sync-files-e2e.mjs`,
`attach-e2e.mjs`, `notes-e2e.mjs`, `health-e2e.mjs` (Claude's scripts end to end; shared bits in `files-lib.mjs`,
`race-hook.mjs` makes a person's edit land between a script's read and write), `files-shown.cjs` (every seeded file
opens per role, pictures load), and `media-guard.cjs`, loaded by every browser suite: any broken picture or failed
`/_blob/` request on any page a suite opens is a FAIL. Details and bugs found: COVERAGE.md.

## Every Hub action, per role (owner request 2026-12-07)
One suite per Hub tab, all in the style of `rfis.cjs`: a PASS/FAIL line per check, exit 1 on any FAIL. Each one drives the
page as owner, office and field staff, and tries the refused paths (field without money access, the sub guest via the API,
another company via outsider@): the save must be refused **and** rolled back (database unchanged, the page's copy put
back). Shared helpers are in `hub-helpers.cjs`. Each suite only creates `Rehearsal …` records and removes them at the end.
What is and isn't covered, per action and role, and the bugs these found: **`COVERAGE.md`**.

| Suite | File | What it does |
|---|---|---|
| invoices | `invoices.cjs` | Add (required fields; EAS Framing refused as a vendor, it's our payroll crew), edit amount / vendor / date, pay in full, overdue, attach a screenshot to an existing invoice with no duplicate warning, every duplicate rule (same number written differently, same amount under a new number, different vendor, editing into a duplicate), filters, CSV, office, delete; field: tab hidden, add/edit/delete refused, money switch on → allowed, off → refused; sub and other company refused |
| change-orders | `change-orders.cjs` | Add / numbering / required fields, edit, every status, attach, Company View, office; field, sub and other company refused; the sub sees only the website change orders shared with them |
| draws | `draws.cjs` | Add / numbering / duplicates, assign invoices from the invoice form, totals, Use invoice total, draft → submitted → funded with each invoice's billing status, late draws in Company View, attach, CSV, office, delete unassigns invoices; field, sub, other company refused |
| estimates | `estimates.cjs` | Add with PDF, edit, invoice against an estimate, left to bill / Over, Budget "Quoted", statuses, expired on Overview, CSV, office, delete unlinks invoices; field, sub, other company refused |
| schedule | `schedule.cjs` | Add phase (validation, date order), late, KPI, Make-Ready, behind schedule on Overview, move dates, reorder, Set Baseline and slip, done, field edits/adds a phase; sub and other company refused |
| closeout | `closeout.cjs` | Add item / document, overdue (tab, Overview, Company View), edit, done / reopen, attach, office, delete; field adds an item and marks one done (owner decision 2026-12-07), still can't add an invoice; sub, other company refused |
| budget | `budget.cjs` | Edit / add / remove budget lines, totals, an over-budget line in red, a line opens its invoices, CSV, Project Settings (lender, loan) in the top bar, office; field: no tab, no budget or loan in their copy, changes refused and rolled back; sub, other company refused |
| documents | `documents.cjs` | Add with file, change-order document with number / cost / estimate, filters, superseded / current only, approve, CSV, field adds a document, never sees or changes a CO cost (hidden, refused, kept on their save), delete; sub, other company refused |
| calendar | `calendar.cjs` | Add event / inspection (validation), every status, failed and past-date flags on Overview, move, multi-day, Company View asks for the project, field adds and moves; field sees no money items; sub, other company refused; delete |
| overview | `overview.cjs` | Needs Your Call: Yes, Do It (note required), Ignore; Update Log; KPI tiles; Company View queue opens the job; field never sees or answers the queue; sub, other company refused |
| readable-notes | `readable-notes.cjs` | Needs Your Call detail as bullet lines with bold labels and link chips (Email ↗ / QuickBooks ↗), Show more, `<img onerror>` text stays text; Sources chips under the Notes box; every record type's files with Open ↗; a missing site photo becomes a "Photo not available yet" tile with Open in Dropbox ↗ (src/hub/notes.ts) |
| hub-today | `hub-today.cjs` | Owner requests 2026-12-09: staff land in the Project Hub (sign-in and site root), Today boxes on the overview (my clock, my to-dos, who is on the clock, old Home page link; hidden on other tabs), /home still opens, clock in from the Hub top bar on a phone (bottom sheet, open project preselected, same database function as the Time page) and desktop (side card), "From clients & subs" in the menu's Project group, Settings / Team sections in 95% dark boxes; sub: no clock, no Today, /clock/embed 404; /clock/embed framed only by this site, /time still DENY; a quieter top bar (project picker, clock, Ask only; the rest under Tools in the side menu / the phone More sheet, Needs Your Call number on its entry and on More; bottom bar ≤ 5) |
| field-home | `field-home.cjs` | Owner 2026-12-09, our field crew (role field; a field user and a foreman, foreman switch on for the run) at 390, 820 and 1300 px: big Clock In / Clock Out and Messages buttons first on landing, on screen with no scrolling or menu; side menu starts Schedule, Punch List, Messages, Time Clock, Site Photos, nothing they had is hidden; phone bar Schedule · Punch List · Clock · Messages · More with Site Photos first inside More; Clock clocks in and out through the real clock panel (`/clock/embed`) and the big button shows the job and time so far; Messages opens; Spanish words fit; owner and office menus and phone bar unchanged. `FIELD_HOME_SHOTS=<dir>` for screenshots (`src/hub/crew.ts`) |
| translation | `translation.cjs` | Translation of typed text (0033, owner OK 2026-12-09; fake translator only: `fake-claude.mjs` answers "[EN] …" / "[ES] …", never the real API; nightly starts `assistant-host.mjs <port> translate` on base+97). In a chat at 390 px: field's Spanish message shown to the office in English with "Translated from Spanish · Show original · Fix translation", Show original / Show translation; the office's English text never reaches the translator (fake model's request log); the reader's own text is not translated; an unsure phrase shows both meanings; made once (reopening asks nothing new); office fixes a translation and saves a word (stored, sent with the next request); field gets no word option and the database and `/api/translate` refuse a word from them; a Spanish reader sees English translated ("Traducido del inglés"); a Spanish punch item translated in the Hub list and under the title in the open item; per-person and company switches off; nothing wider than 390 px. `TR_SHOTS=<dir>` for screenshots |
| boxes | `boxes.cjs` | Owner 2026-12-09: no white text straight on the wallpaper. On every main page (Home, Time and its tabs, Assistant and its "What the assistant changed" tab, Settings, Portals, Project Hub and its bills / subs / cost book pages, My Work, Projects, sign-in, onboarding), at a computer's width and at 390 px, every visible piece of text has a dark box (95%, at least 90% opaque) behind it. Screenshots: `shots/boxes-<page>-<desktop\|phone>.png`. `BOXES_ONLY=/a,/b` limits the pages. Read-only. |
| portals | `portals.cjs` | Portals (0024, MADE-UP data only): empty page, create a portal from the directory and a new contact (EAS Framing refused), project chips, menu switches, which items / show fields, live preview matches the database, copy link, Open as them (read only); the client and two subs in the Hub see only their switched-on screens, own items and allowed money, sub marks only its own punch items Done; every refused path (hash, URL, portal and staff APIs, `?as=` for another portal, field and outsider, signed out); deleting a portal closes access at once. `PORTALS_SHOTS=<dir>` saves screenshots. Replaces the retired share / share-files / share-v2 suites |
| unpaid-bills | `unpaid-bills.cjs` | Unpaid Bills in the app (owner 2026-12-09, `/hub/bills`), on the MADE-UP sheet `fake-ap-sheet.html`: the import (`scripts/ap-import.mjs`: totals, unsafe links dropped, no write when unchanged, wrong key refused, written as "sync"); the Hub's Unpaid Bills and Overdue tiles open the in-app page (no new tab, nothing to claude.ai); the sheet's rules (totals, aging from the sheet's date, retainage, group/row order, catch-all buckets last, draw tag, bold draw note, NEW, pay-online chip, status colours, footer); search; project filter (menu and `?project=`); the tile catch-up note; hostile text stays text; office and field-with-switch allowed; field without the switch, sub, other company, signed out refused |
| subs | `subs.cjs` | Subcontractors page (owner 2026-12-09, `/hub/subs`), on the MADE-UP list `fake-subs.json`: the import (`scripts/subs-import.mjs`: written as "sync", no-op re-run, wrong key refused, staff edits kept); the Hub side-menu link; EAS Framing only under Our crew (also a card that says "sub"); call / email / map / website links and greyed-out missing ones; details with sources and Needs input; search (notes, other names, phone digits, person), trade / project / Show filters and `?show=`; edit saves through the Hub write with a version check (stale → 409), tax ID / bank numbers / script links / EAS-as-sub refused; add + remove; cross-site save refused; phone layout (one column, no sideways scroll, dark 95% boxes, 44 px taps); field without the switch can look but not change; client, sub, other company, signed out get nothing (page + API, no link in the portal) |
| estimator | `estimator.cjs` | Estimator (0030, owner 2026-12-09, MADE-UP data only: `fake-costbook.html`, `fake-estimate.json`): cost-book import (priceless and bank-text rows left out, owner labor rates, EAS Framing as own crew, rerun adds nothing, wrong key refused); estimate import creates the Hub project and replaces the same estimate on rerun; cost book, item history with chart, review queue; approvals by office/admin only (page, API and database); line editor (Line IDs per package, cost-book search, no formulas), PM removal, markups, delivered estimates locked; Hub Estimate tab; exports (workbook tabs in playbook §13 order with live formulas, estimate-tabs-only workbook, both PDFs); field without the switch, sub guest, other company and signed out see and export nothing. Run on `REHEARSAL_STACK=7` |
| costbook-daily | `costbook-daily.cjs` | Nightly invoices → cost book (0037, owner 2026-12-09, MADE-UP invoices on `fake-costbook.html`): `hub-today` finds a Hub invoice added today and saves its file (EAS Framing marked skip); before 0037 only clear matches are written (accepted) and unsure lines listed; with 0037 dry run writes nothing, unsure lines go to Review pending with reasons, repeats (incl. the same invoice from the Hub) skipped, a rerun adds nothing; Cost Book page: item count, yearly median graph data, Line Items, item history, Review with reasons, field read-only. Run on `REHEARSAL_STACK=21` |
| walkthrough | `walkthrough.cjs` | 3D walkthroughs (0035, owner decisions 2026-12-09, MADE-UP plan set and spec book drawn with pdf-lib, never real plans): owner uploads plans + spec on the Walkthroughs page (they become project Documents), pdf.js reads them, the fake model names the levels and rooms (2 levels, 5 rooms, a stair with its opening, furniture, the spec book's kitchen tile), the Draft saves with its real token use (3 calls; also in the monthly usage log); what reached the model has no names, emails or project name; an EXPENSIVE plan set stops at the $10-per-build limit and the function refuses more; office builds from Documents; field assigned sees but can't change / build / spend, field unassigned, sub, other company and signed out get nothing; Draft never shown to the client, Reviewed + shared shows on the client's portal Walkthrough page (menu link) with no download; viewer + disclaimer on phone 390×844, iPad 820×1180 and desktop; archive hides it (also from the client), restore, delete a Draft, a Reviewed one can't be deleted, 90-day clean-up archives a Draft. Needs the walkthrough host (nightly starts it on base+96). Run on `REHEARSAL_STACK=20` |
| allprojects | `allprojects.cjs` | Owner 2026-12-09 (MADE-UP data only): no "Pick a Project" modal anywhere. All Projects: every side-menu section shows one list for all projects (rows with a project chip) or a per-project summary, a project dropdown and a tapped row open that project on that section (a row at its item); field staff without the money switch see no amounts; 390 px with no sideways scrolling. `/hub/estimate` is one page: project dropdown, New project (same Hub project record as Add a Project), Cost Book button, big Takeoff / Estimates & Proposals switches, proposals from every project, add a proposal with a file, link it to a takeoff (the takeoff page lists it). Cost Book right after Estimate / Takeoff in the phone menu. Screenshots: `ALLP_SHOTS=<dir>` |
| invoice-list | `invoice-list.cjs` | Owner 2026-12-09 (MADE-UP data only): invoices in the Unpaid Bills layout (`src/hub/invoicelist.ts`). All Projects → Invoices: title, stats (Total owed / Overdue / Current / Bills), the Unpaid \| Paid \| All switch (stats, amounts, TOTAL follow it), By Subcontractor \| By Project Address with group totals, project dropdown filters in place, search (invoice #, note), aging in red, coloured billing status, NEW, pay-online chip, invoice # opens the bill link or else the invoice file, a tapped row opens the invoice in its project. A project's Invoices tab: the same list for that project, + Add invoice and edit through the page's own form, Prepare next draw kept, the old table / filters / CSV under "Full ledger" (opened by a budget line's filter; suites that drive the old table call `H.ledger(p)`). Field without the money switch: no list, no amounts (forced too). 390 px: no sideways scrolling, two lines per bill, stats 2 × 2. Screenshots: `INV_SHOTS=<dir>` |
| crowd | `crowd.mjs` | Now also: the 50 fake people edit bills (amount / vendor / date, add), change orders and draws (amount / status), move schedule dates, and add / edit RFIs at the same time; afterwards the database is checked for leaked refused writes, money changed by someone without money access, cross-company history, and that every allowed add is there once. Stress test 2026-12-09: every call is timed (p50 / p95 / p99 / max per database function in the report), any 5xx answer fails the run (a refusal must be a 4xx), and `CROWD_SCALE=2` (3, …) multiplies the staff for heavier runs (100, 150 people) |
| assistant-page | `assistant-page.cjs` | The Assistant page (0028): menu item, `/inbox` opens it, past chats, a punch item drafted by the fake model (`ADD …`) edited then approved in the chat, reject, reopen with cards, What the assistant changed (day / project / status), undo; per person: office and field can't list, read, approve, reject, edit or undo the owner's chats or suggestions by API, nor the owner the office's; Time → Reminders saves and field is refused. Needs the fake model and assistant host (nightly starts them). |
| office-* | the owner suites with `REHEARSAL_OWNER_AS=office` | Pass B (owner 2026-12-09, "every single function has to be touched"): invoices, change-orders, draws, draw-draft, estimates, schedule, closeout, budget, documents, calendar, overview and readable-notes run again with office@ in the owner's place (`hub-helpers.cjs` login), so every owner page flow is also done by office |
| matrix-gaps | `matrix-gaps.cjs` | Pass B: the matrix's remaining cells. Sub and other company: every add / edit / status / attach / move / delete on invoices, change orders, draws, estimates, schedule, closeout, documents, calendar, punch and RFIs refused by the write API with the database unchanged, reads empty; clocking in to our job and clocking our crew in refused by the database with their real logins, no time entry, no clock on their Time page. Field: Set Baseline, delete a phase, every calendar status, delete an event, closeout edit / attach (through the form) / delete, delete a document without a cost, punch statuses a board drag saves, an RFI's file list |
| devices | `devices.cjs` | Pass B device pass: every main page of owner, office, field, field + money switch, foreman, sub guest, client guest (a portal made for the run) and outsider on an iPhone ("iPhone 13"), an iPad and a computer. FAILs on sideways scrolling (names the element), primary buttons under 44 px on touch screens, cut-off words, console / page errors, broken pictures, same-site links answering 400+, server errors; then sub, field and office in Spanish on the iPhone: no English left. `DEV_ONLY=owner,field,es` limits it, `DEV_SHOTS=<dir>` saves screenshots |
| abuse | `abuse.cjs` | Pass B: breaking the forms. Blank / negative / zero / letters / 1e309 / $999 trillion amounts refused with a message and nothing saved; a nonsense date from the API doesn't stop the Hub; 300-character vendor and 20,000-character description saved whole; emoji kept exactly; Save double-clicked → one record; Back / Forward after a save → no copy; offline mid-save → told, never saved twice; expired session → refused, sent to sign in, no raw error; two tabs on one record → both people's fields kept; a 20 MB photo and a PDF upload, a text file renamed .jpg is refused with a message and never shown as a broken picture |
| routes | `routes.cjs` | Pass B: routes no suite opened. The Hub's code files (`/hub/a/…`: JavaScript, immutable, nosniff; unknown or path-trick names 404; nothing signed out), `/_msg/` with unknown / malformed ids and another company, broken sign-in links (`/auth/confirm`, `/auth/callback`) and a bad invitation never a server error, `/setup`, sign-out only by POST (303 + Clear-Site-Data) and nothing staff-only afterwards. Runs last before attacks14 (it signs the owner out) |

## The owner's 14 attacks (2026-12-07)
Standing checks for `docs/security/14-attacks-checklist.pdf`; results and what each check covers:
`docs/SECURITY-AUDIT-2026-12-07-14-attacks.md`. All three run in the nightly run and fail it loudly.

| Suite | File | What it does |
|---|---|---|
| database | `supabase/tests/attacks14.sql` (in `scripts/test-db.sh`) | Signed-out functions, admin-only actions, every function with a company/project argument called with another company's ids, every company table read across companies, money/number bounds, NaN/Infinity, sign-up role fields, writable sensitive columns, invitation tokens, assistant proposals, upload types and bucket rules, string-built SQL. Self-tests plant a leaky function and a string-built query and must catch them. |
| security-scan | `scripts/security-scan.mjs` | Secret-looking files and values in the tree and in every committed change (all branches), `.env` ignored, the built browser code of this copy (incl. its real service key), and every raw-HTML sink against `docs/security/html-sinks-allowlist.json` (a new or extra sink fails until it is reviewed and listed with its reason). |
| attacks14 | `attacks14.cjs` | Staff pages and APIs as signed-out / field / sub / client / outsider; swapped ids on `/api/hub/read`, `/api/hub/write`, `/_blob`, guest pages and invitation tokens; mass assignment through the database API; bad amounts; hostile text and `javascript:` links in every Hub collection, swept on every tab and form for owner, office, field and on the website for client and sub; uploads (.php/.html/.svg, polyglot .jpg, oversized, other project); assistant prompt injection with the fake model; wrong sign-in codes (last). `REHEARSAL_BASE` for a site not on :3000, `A14_SKIP_CODES=1` to skip the code step. |

## Bot check on sign-in (not part of the nightly run)
`REHEARSAL_CAPTCHA=1 bash scripts/rehearsal/setup.sh …`, start the site, then `node scripts/rehearsal/captcha.cjs`.
Uses Cloudflare's public Turnstile test keys (every check passes). See `docs/runbooks/bot-protection.md`.
