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
| Punch: add / edit / status / comment / photo | clicks, crowd | clicks, roles, crowd | clicks, roles, crowd | share, uploads (shared items, adds a photo) | ✗ roles, ✗ crowd |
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
| Guest uploads land in "From clients & subs" | uploads | uploads | — | uploads | — |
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
| Suggestions wait; approve applies with history; stale not applied | assistant | — | ✗ assistant (can't suggest money) | n/a | n/a |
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
- **"Unpaid Bills" link in Company View (ops/apsheet):** needs a fake A/P sheet in `fake-export`. **Can't test yet.**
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
