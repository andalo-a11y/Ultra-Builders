# Plan: short, readable project notes ("Project facts")

Status: **plan only — waiting for the owner's OK** (platform/CLAUDE.md: plan → owner OK → code; DATA-MAP rows first).
Owner request 2026-12-10 (screenshot of All Projects → Changes): "We need to make these subnotes way easier to read
and understand. A lot of the stuff in here isn't even important anymore. We really have to reconsider this."

Data read: read-only export of the live Hub, `hub.json` taken 2026-12-10 18:30 (project records + events + phases).
Nothing was written anywhere.

---

## Flags (read first)

Contract language found in the text being cleaned up. None of it is new; it is listed so it is not lost when the text
is shortened. Each one stays visible (money people) in the new "Project facts" card.

| Project | Language | Source (as quoted in the project record) |
|---|---|---|
| 306 N Willow | **Pay-when-paid**: "Section 9: Contractor pays subs upon receipt of payment from Owner" | GCA 2024-05-03 §9 |
| Peaks 546/8 | **Pay-when-paid**: "Contractor shall pay the subcontractors upon receipt of payment from the Owner" | GCA 8/7/2025 §9 |
| 225 N Willow | **Default / completion deadline**: "Completion: 24 months max from permit issue (Sec. 4); Final Completion within 30 days of Substantial Completion deadline or contractor in default (12.9)" | GCA 10/8/2024 §4, §12.9 |
| 225 N Willow | **Final draw held back**: "Final draw >=10% of Contract Price, payable 30 days after final submittals incl. final CO, may be received 3-6 months after completion (5C)" | GCA §5C |
| 306 N Willow | **Completion deadline**: "20 months maximum from date of permit issue; change orders extend timeline". Permit issued 2024-07-25 → 20 months = **2026-03-25 (computed — an assumption, not a document date)**; already past. | GCA 2024-05-03; permit BLDG-NEWSFR-2024-007 |
| 150 Fox Farm | **No signed contract or CO for Phases 2–4**: "they rest on budget estimates the owner approved by email" | project record (first load 12/02) |
| 103 Granite Ridge | **No written contract for Phase Two**: "NO separate written contract found — per Nicole 8/18/2026 it is Time & Materials" | project record |
| 545 W Columbia | **Contract terms not read**: "contract PDF not in mailbox; terms not read"; fee shown two ways (25% by draw math, 26% on the 04/17 estimate) | project record |
| Several | Late charges (3%/week: 103, 110, 150, 545, Peaks 546, Peaks 617; 1%/month: 225; 3% after 14 days: 306) | each GCA as quoted below |

No liquidated-damages, no-damage-for-delay or waiver-of-claims wording appears in these texts.

**Privacy finding (not a flag in the contract sense, but urgent):** the long text lives in the project's `address`
field. `address` is treated as non-money, public-ish data, so today:
- **field staff without the money switch** receive it (`private.hub_view` / `hub_view_as` give them
  `name, address, team, contacts`) — i.e. budgets, fee %, labor rates;
- **portal guests (clients, subs, architects)** receive it whenever their Overview shows "address" — the default for
  every portal kind (`0024_portals.sql`: `portal_project_docs` returns `d.data->>'address'`); the Portals page preview
  shows it too (`PortalsClient.tsx` line ~549);
- the website `projects.address` holds its first 300 characters (`project_for_hub`, 0016), shown on `/projects`,
  the website project header and the **time-clock job picker** hint (`TimeClock.tsx`);
- 150 Fox Farm's text holds three **personal email addresses** (C2) and Peaks 546 / 103 Granite Ridge hold partial
  personal mailbox names — all reach the same people.
Shortening `address` to the street address fixes all of these at once, with no code change.

---

## 1. What the text is, where it shows, who writes it

**What it is.** The paragraph under each project name is the project record's **`address`** field
(`hub_docs` path `projects/<id>`, key `address`). The first-load runs of 2026-12-02 (RUNBOOK §6: "Put the owner contract
terms and lender in the project record") put owner, contract terms, rates, draw terms and permit history into
`address` (plus `team`, `lender`, `drawNotes`, `sources`). Lengths today: 103 Granite Ridge 1,413 chars, 225 N Willow
1,924, Peaks 546 1,945, 110 Lawson 1,099, 150 Fox Farm 1,156, 306 N Willow 967, Peaks 617 862, 545 W Columbia 844.
AR54, 122 Adams Way, both 40 Mt Wilson records and Appel are already short (74–201 chars).

Other long fields on the same record (not shown in lists):
- `team` (349–710 chars, visible to all staff; not drawn by the Hub page today),
- `drawNotes` (426–1,328 chars, money only — hidden from non-money by `hub_view`; not drawn by the page),
- `lender` (up to 138 chars — drawn in the project header "Lender" cell),
- `sources` (Gmail links, money only), `contacts` (40 Mt Wilson Deck only, all staff).

**Why "Changes" shows it.** "Changes" in the side menu is **Field › Changes** (tab `cofield`, signed change orders
without prices, 0041) — not the money tab "Change Orders" (tab `changes`). In All Projects, `src/hub/allprojects.ts`
has a combined list only for the sections in `LISTS` (invoices, estimates, draws, changes, documents, closeout,
schedule, photos, punch, rfis). `cofield` is not there, so it falls into the "one row per project" branch, whose
second line is:

```js
r = {t:F().projName(p), s:p.address && p.address !== p.name ? p.address : (p.type || "")}
```

So the row prints the whole `address` paragraph. The same branch (and the same paragraph) is used by every other
section without a combined list: **Budget, Job Cost, Estimator** (plus "N invoices"), **Daily Log, Selections,
Plans**, and any new tab. So: yes, "Changes" is supposed to list (signed) change orders; it shows descriptions
because All Projects has no combined list for it yet.

**Every place the text shows (or is sent):**

| Where | What is shown | Code |
|---|---|---|
| All Projects, every section without a combined list (Changes, Budget, Job Cost, Estimator, Daily Log, Selections, Plans) | **full text** | `src/hub/allprojects.ts` fallback branch |
| Project picker (search box list) | **full text** under the name; also searched | `src/hub/picker.ts` `row()` |
| Project header | first chunk (`shortAddr`: cut at ` · `, ` — `, `; `, ` (`; ≤ 90 chars); **full text in the hover tooltip** (`title`) | `src/hub/page.ts` `renderHeader` |
| Project header "Lender" cell | full `lender` text (e.g. 110 Lawson: 138 chars) | `src/hub/page.ts` |
| Project Settings modal | full text in the Address input | `src/hub/page.ts` |
| Home / Projects cards | only the town (`townOf`) | `src/lib/hub-summary.ts` |
| Website `/projects`, website project header, Portals page | `projects.address` = **first 300 chars** | `ProjectsGrid.tsx`, `projects/page.tsx`, `ProjectHeader.tsx`, `PortalsClient.tsx` |
| Time clock job dropdown | `projects.address` (300 chars) as hint | `time/TimeClock.tsx` (`time/sites/Sites.tsx` already cuts at `—`/`(`) |
| Client / sub / architect portals | full text in the data the browser gets (header shows `shortAddr`, tooltip shows all) | `0024_portals.sql` `portal_project_docs` |
| Assistant | full record for money people; name/address/team/contacts for others | `hub_view` paths |
| Projects artifact (evening-update master copy) | same record (two-way sync) | `scripts/hub-twoway.mjs` |

**Who writes it.**
- First load (RUNBOOK §6) and the weekly full run, writing the **Projects artifact** (`projects/<id>`) with
  ArtifactData; the **two-way sync** (`scripts/hub-twoway.mjs`, hourly/full) copies it to the website Hub
  (`hub_sync_write`). Since 2026-12-06 the website is the main record and changes flow both ways.
- People: Project Settings → Address (owner/admin/office), "Add a project" and `/hub/estimate` new project
  (`address = name`).
- Website `projects.address` is re-copied from the Hub record (first 300 chars) every time someone opens the project's
  website side (`project_for_hub`, 0016).
- The daily evening run does not rewrite `address` today; nothing keeps it current, which is why permit histories and
  superseded figures piled up and went stale (e.g. 225 N Willow's building permit "Finaled and Closed 11/10/2026" sits
  next to ROW permits from June).

---

## 2. Design in plain words

### a) Lists: one short line, never the paragraph
- The row under a project name becomes **one line, at most ~70 characters, cut with "…"** (CSS `white-space:nowrap;
  text-overflow:ellipsis`), built in the browser from the structured fields below:
  - everyone: `Owner: <name> · <contract type> · Permit <current permit no.>`
  - money people: the fee is added to the contract part: `T&M + 25%`.
  - Example: money people see `Owner: Michael Plank · T&M + 25% · Permit BLD-25-54`; field staff see
    `Owner: Michael Plank · T&M · Permit BLD-25-54`.
- Until a project has structured facts, the line is the street address cut like the header does (`shortAddr`), or
  nothing. Never the full text. This part ships first and fixes the screenshot on its own.
- Same one-liner in the **project picker** (instead of the full text) and the header tooltip shows the street address
  only.
- **Changes (Field) in All Projects gets a real combined list**: the signed change orders of every project, read the
  way the RFIs list is read (per project from `/api/hub/cofield?project=…`, which already strips amounts):
  `CO 3 · what changed` / `Signed 11/02 · Work started`. A project with none shows no row. (Alternative if you prefer:
  one row per project with "N signed changes".)

### b) "Project facts" card on the project Overview
A card titled **Project facts**, **collapsed by default** (one summary line, the same one-liner as the lists). Tap to
open. Inside, labeled rows, one fact per row, each with a small "source" link/label:

| Row | Who sees it | Content |
|---|---|---|
| Address | everyone | street address, city, ZIP; lot on its own line if known |
| Owner / contact | everyone (staff) | owner of record + day-to-day contact, role (no personal emails here — those stay in `contacts`) |
| Contract | everyone: type + signed date + source; **money people: fee %** | e.g. "Time & Materials · signed 3/5/2026 (DocuSign)" |
| Budget | money only | Exhibit A hard costs / fee / total, the current figure only |
| Labor rates | money only | trade → $/hr; CO fee; admin/insurance lines |
| Draw terms | money only | frequency · due days · late fee · retainer (only while not fully credited) · lender / how paid |
| Clauses to watch | money only | pay-when-paid, completion deadlines, final-draw holdback (the flags above) |
| Permits | everyone | **open** permits only: number · agency · type · status · status date |
| Key dates | everyone | at most 5, current: contract timeline, next final/inspection, warranty end — each with source |
| Needs input | everyone (money items for money people) | what is missing, e.g. "Lot not found" |
| Older notes (fold) | money only | the full previous text, untouched, plus anything moved out (closed permits, old phases, deed history, superseded figures) |

Field staff never receive the money rows at all (the database leaves them out — see §3), not just hidden by the page.

### c) What gets dropped from the front (moved, never deleted)
- Closed or finaled permits and their inspection history (they stay as calendar events).
- Finished phases' budgets and terms (e.g. 103 Granite Ridge Phase One, 150 Fox Farm Phase 1) — kept in Older notes.
- Deed/title history, alternate address spellings, people only cc'd once.
- Superseded figures (e.g. 225 N Willow's original $3,513,007 budget once the 11/24/2026 tracker shows $3,934,567.84).
- One-off draw events (a one-time discount on one draw), retainers already fully credited.
- DocuSign envelope IDs / document numbers.
- Personal email addresses (C2): out of the facts entirely; they belong in `contacts` (staff only) or only in history.
All of it remains in **Older notes** (money only) and in the record's change history (`hub_changes`, 1 year).

---

## 3. How to store it (recommendation)

**Recommendation: structured keys on the existing project record, written with the existing `hub_write` /
`hub_sync_write`; one small read-rule migration.** Reformatting the paragraph into "Label: value" lines (the RULES §8
approach) is not enough here, because the same text must show different things to money and non-money people, and
`address` is sent to guests and the time clock.

Keys on `projects/<id>` (`hub_docs.data`):

| Key | Type | Who reads | Notes |
|---|---|---|---|
| `address` | string, ≤ 120 chars | everyone who reads it today (staff, portal Overview, website `projects.address`) | **street address only**. No owner, contract, permit or history. |
| `facts` (new) | object | all company staff (needs 0046, below) | `{owner:{name, contact, role, src}, lot, contract:{type, signed, src, link}, permits:[{no, agency, kind, status, date, src}], dates:[{label, date, src}], needs:[string], updated:"YYYY-MM-DD"}` |
| `factsMoney` (new) | object | **money people only** — automatic: `hub_view` keeps only whitelisted keys for non-money people, so a new key is money-only with no change | `{feePct, budget:{hard, fee, total, src}, rates:[{trade, rate, src}], coFee, draws:{every, dueDays, late, retainer, paidBy, src}, clauses:[{text, src}], needs:[string]}` |
| `notesArchive` (new) | object | money people only (same reason) | `{text, from:"address", savedAt, moved:[string]}` — the old paragraph verbatim + the moved lines |
| `team`, `drawNotes`, `lender`, `sources`, `contacts` | unchanged | unchanged | `lender` shortened to one value ("ANB Bank" / "None — owner wires"); long text to `notesArchive.moved` |

`src` is a short label naming the document + section (e.g. `GCA 2/20/2026 Exhibit A`) and, where the existing record
has it, the Gmail/QuickBooks/Hub link from `sources` (`https` only).

**Migration needed: yes, small (`0046_project_facts.sql`).**
- Re-create `private.hub_view` and `private.hub_view_as` with `'facts'` added to the projects whitelist
  (`name, address, team, contacts, createdAt, updatedAt` → `+ facts`). Nothing else changes; `factsMoney` and
  `notesArchive` stay money-only by the existing default.
- Optional in the same migration (0034 style, only fields a save changes): `address` ≤ 160 chars on `projects/<id>`,
  `facts`/`factsMoney` ≤ 8 KB, `facts.dates[].date` / `permits[].date` real dates. Turn this on **after** the cleanup so
  the two-way sync never refuses an old long value.
- Writes need nothing new: `hub_write` / `hub_write_checked` / `hub_sync_write` already accept any keys on a project
  record for owner/admin/office and the sync key.
- Portals: no change — `portal_project_docs` only ever sends `name` and `address`, so with a short `address` guests
  get the street address and nothing else.
- **Without the migration** (fallback): the whole card is money-only; field staff see only the short address line.
  Acceptable as a first step.

**One-time cleanup (data migration, no schema):** extend `scripts/hub-notes.mjs` with a `project` mode
(`check` / `apply`, input = the drafts in §5 as JSON). Same guards it already has, plus:
- the record still holds exactly the text that was read (version-checked);
- no invention: every number, money amount, date and URL in the new keys appears in the old `address`/`team`/
  `lender`/`drawNotes`/`budgetSource` text or in a Hub record named as source;
- nothing lost: the old `address` text is written verbatim into `notesArchive.text` in the same write;
- no personal email (`@gmail.com`, `@proton.me`, … or a bare `name@`) in `address` or `facts`;
- `address` ≤ 120 chars, no ` · ` and no `owner`/`$`.
Write through `hub_sync_write` on the website (main record); the two-way sync copies it to the Projects artifact.
Then open each project's website side once (or run `project_for_hub` per project) so `projects.address` picks up the
short address.

**DATA-MAP rows (to add in the same PR, §8 "Hub" section; update rows 91 and 130):**

| Data | Example | Where | Class | Who can read | Who writes | Retention |
|---|---|---|---|---|---|---|
| Project address (now **street address only**) | 103 Granite Ridge Drive, Mountain Village, CO 81435 | `hub_docs` `projects/<id>`.`address`; website `projects.address` | C2 (job-site address) | Staff; portal guests when their Overview shows Address | Owner/admin/office (Settings); Claude (evening run, cleanup) | With the project |
| Project facts: owner/contact name and role, lot, contract type and signed date, open permits (no., agency, status, date), key dates, "needs input", each with its source | Owner: Michael Plank · Permit BLD-25-54 issued 6/15/2026 | `hub_docs` `projects/<id>`.`facts` | C1; names C2. **No personal emails, no C3** | All company staff (0046); never guests | Owner/admin/office (`hub_write`); Claude via the Projects artifact + two-way sync; `hub-notes.mjs project` | With the project; history 1 year |
| Project money facts: fee %, budget, labor rates, CO fee, draw terms, retainer, how the owner pays, contract clauses | 25% · carpenters $75/hr · due 7 days · 3%/week late | `projects/<id>`.`factsMoney` | C1-financial | Money people only (default `hub_view`) | Same as above | Same |
| Older notes: the previous long project text, verbatim, and lines moved out of the facts | the 12/02 first-load paragraph | `projects/<id>`.`notesArchive` | C1-financial; **C2 (contains personal emails today)** — consider redacting emails on archive | Money people only | The cleanup script once; Claude when it moves a line | With the project (owner may choose: delete after 1 year) |

---

## 4. Rule text for the evening update (RULES §2, new sub-section) and the sync

> **Project record — short and structured (owner, 2026-12-10 — standing rule).**
> - `address` is the street address only ("103 Granite Ridge Drive, Mountain Village, CO 81435"). Never put the owner,
>   contract, permits, notes or history in it. At most 120 characters.
> - Owner, contract type and signed date, open permits and key dates go in `facts`; fee %, budget, labor rates, CO fee,
>   draw terms, retainer, how the owner pays and contract clauses go in `factsMoney`. One value per field, each with
>   `src` (document + section, or the Gmail/QuickBooks link).
> - Keep only what is current. When a permit is finaled or closed, a phase is finished, a retainer is fully credited or
>   a figure is replaced by a newer document, move the old line into `notesArchive.moved` with its date
>   (`Moved 2026-12-10: …`) and keep the new one. Never append history to `facts`.
> - Never invent: a value not in a document is left out and named in `needs` ("Needs input: lot").
> - No personal email addresses in `address`, `facts` or `factsMoney` (C2 → `contacts`); never bank/routing/tax
>   ID/policy numbers anywhere (C3).
> - Update only the field that changed, set `facts.updated`, `autoAt`. A field a person changed (`updatedAt` newer than
>   `autoAt`) is never overwritten — raise a `conflict` item.
> - Notice deadlines, pay-when-paid, liquidated damages, no-damage-for-delay or waiver language also go to
>   `factsMoney.clauses` **and** a rank-0 `deadline` review item, as today.

RUNBOOK §6 ("Put the owner contract terms and lender in the project record") changes to: "Fill `facts`,
`factsMoney` and `lender` per RULES §2 'Project record'". The daily run touches these only when a source changes one
(a permit status notice, a new signed contract/CO, a revised budget).

**Sync.** `hub-twoway.mjs` copies whole records, so the new keys travel both ways with no change. Checks to add:
- `hub-health.mjs`: flag a project whose `address` is over 120 chars or contains ` · `, `owner`, `$` or an email;
  flag a `facts.permits[]` entry whose status says finaled/closed (should have moved to Older notes).
- Confirm once that the Projects artifact's ArtifactData accepts the nested `facts` objects (it already stores
  `categories` arrays of objects on the same record, so it should).

---

## 5. Proposed short version, every project

Format per project: **list line** (staff / money people), **facts card**, **moved to Older notes (owner to confirm)**,
**Needs input**. All quotes are from the project record as it is today (`projects/<id>`, first load 2026-12-02,
fields named) unless a Hub event is named. Nothing below is new information.

### 103 Granite Ridge (`103-granite-ridge`)
**List line** — staff: `Owner: Michael Plank · T&M · Permit BLD-25-54` · money: `Owner: Michael Plank · T&M + 25% · Permit BLD-25-54`

| Field | Value | Source |
|---|---|---|
| Address | 103 Granite Ridge Drive, Mountain Village, CO 81435 | `address` |
| Lot | Lot 93, Town of Mountain Village | `address`: "per 2008 warranty deed" |
| Owner / contact | Michael (Mike) Plank, Chairman & CEO, The Plank Companies, Inc. (contract Owner). Contact/AP: Tracy Mitchell, Executive Assistant | `address` |
| Contract | Phase Two (Deck Remodel): Time & Materials — no separate written contract | `address`: "per Nicole 8/18/2026 … as Nick told Michael ('no proposal')" |
| Contract (earlier) | Phase One (Staircase Remodel): General Contracting Agreement dated 2/20/2026, DocuSign completed 3/5/2026, Time & Materials | `address` |
| (money) Fee | 25% contractor fee (both phases) | `address`: Exhibit A; "draws bill hard costs + 25% contractor fee" |
| (money) Labor rates | Carpenters $75/hr, laborers $50/hr, concrete/masonry $75/hr; COs $175 each (Phase One contract); Phase Two carpentry $75/hr | `address` |
| (money) Draw terms | Payments due 7 days from draw; 3%/week late charge | `address` (Phase One contract) |
| Permits | BLD-25-54 (Town of Mountain Village, Commercial and Residential Remodels) — issued 6/15/2026; final inspection not yet scheduled | `address`; Hub event 2026-11-19 "Final Inspection BLD-25-54 To Be Scheduled" |
| Key dates | Final inspection BLD-25-54: to be scheduled (no date) | Hub event 2026-11-19 |

**Move to Older notes (confirm):**
- Record title Granite Ridge, LLC (Delaware LLC, Houston address) — deed history, not used day to day.
- "Contract Exhibit A header names 'Susan Plank'" — a document oddity, not a current fact.
- Phase One budget ($32,456.00 + $8,114.00 = $40,570.00), $5,000 deposit, liability insurance $406 — Phase One is
  finished ("FINAL Draw Two", `drawNotes`).
- Carpet agreement letter 7/6/2026 capping Plank's share at $34,347.88 — completed (Hub event 2026-11-11 "Carpet Final
  Invoice #1099 Sent … completes owner's $34,347.88 carpet cap").
- Owner contact's partial mailbox name ("tmitchell@") — C2; keep in `contacts` if wanted.

**Needs input:** signed Phase Two contract or written terms (draw frequency, rates beyond carpentry).

### 110 Lawson Cabin (`110-lawson-cabin`)
**List line** — staff: `Owner: Jordan Tate (Dauerhaft Trust) · T&M · Permit BLD-25-116` · money: `… · T&M + 20% · …`

| Field | Value | Source |
|---|---|---|
| Address | 110 Lawson Overlook, Mountain Village, CO 81435 | `address` |
| Lot | Lot BC 107 (Boston Commons); "The Cabin" / guest house on the lot | `address` |
| Owner / contact | The Dauerhaft Trust, by Jordan Tate, Trustee (owners Jordan & Kimberly Tate); contact Jordan Tate, Montage Partners, Inc. | `address` |
| Contract | Time & Materials (cost-plus); General Contracting Agreement dated 10/7/2025, DocuSign, signed by Jordan Tate (Trustee) and Ricky Denesik 10/7/2025; based on Jack Wesson Permit Set Phase 2 dated 07.25.25 | `address` |
| (money) Fee | 20% contractor fee/overhead | `address` |
| (money) Budget | Exhibit A: hard costs $1,090,612.00 + $218,122.40 supervision & overhead = $1,308,734.40 | `address` |
| (money) Labor rates | $50–$75/hr | `address` |
| (money) Draw terms | Every 2–3 weeks; due within 7 days by ACH/wire; 3% per week late finance charge; $150,000 retainer credited over draws; owner pays by wire (no lender) | `address`, `lender` |
| Permits | BLD-25-116 (Town of Mountain Village, Residential New Building Permit) — open; latest inspection 12/08/2026 | `address`; Hub event 2026-12-08 |
| Permits | F-25-174 (Town of Mountain Village, Tree Removal) | `address` |
| Key dates | Timeline 13–15 months from executed contract + retainer; 1-year warranty from CO | `address` |

**Move to Older notes (confirm):**
- `lender` text "Ultra's earlier ANB Bank loan was for its own 2024-25 spec build of the main house, not this cabin" —
  history; `lender` becomes "None — owner pays by wire".
- Builders risk $5,000 (one-time charge).

**Needs input:** status of tree permit F-25-174 (open or closed); retainer received date (to turn "13–15 months" into a
date); how much of the $150,000 retainer is still to credit.

### 150 Fox Farm (`150-fox-farm`)
**List line** — staff: `Owner: Stuart Brown Jr. · T&M · Phase 4 Bathroom` · money: `… · T&M + 17% · Phase 4 Bathroom`

| Field | Value | Source |
|---|---|---|
| Address | 150 Fox Farm Road, Telluride, CO 81435 | `address` ("draw covers") |
| Owner / contact | Stuart (Stu) Brown Jr. | `address` |
| Contract | Phases 2–4 (Stain Work, Window Well, Bathroom Remodel): no signed contract or CO — budget estimates approved by the owner by email | `address` |
| Contract (earlier) | Phase 1 (Brown Deck Project): General Contracting Agreement dated 10/22/2025, signed by the owner 10/23/2025 and Ricky Denesik 10/24/2025 (DocuSign), Time & Materials | `address` |
| (money) Fee | 17% on Phases 2–4 draws (Phase 1 was 16%) | `address`; `drawNotes` "The fee is 17% on every Phases 2-4 draw" |
| (money) Labor rates | Laborers $50/hr, drywallers $60/hr, concrete/masonry $75/hr, carpenters $75/hr; change orders $100 each (Phase 1 contract) | `address` |
| (money) Draw terms | Due within 7 days; 3% per week late charge (Phase 1 contract) | `address` |
| Current phase | Phase 4 – Bathroom Remodel, in progress (Phases 1–3 done) | Hub phases records |
| Permits | none named | — |
| Key dates | Phase 1 deck warranty ends 7/15/2027 (computed: 1 year from Revised FINAL Draw Five 07/15/2026) | Hub event 2027-07-15 (tentative) |

**Move to Older notes (confirm):**
- "contract reads '150 Fox Farm Road, Mountain Village'"; "Sun Glass quote lists 'Ski Ranches'" — address spellings.
- Mary Ellen Brown / Mary Ellen Williams, Stuart Brown Sr. and **their three personal email addresses** (C2) — remove
  from the front; keep the people in `contacts` only if you want them there.
- Phase 1 budget ($98,250.00 + $15,720.00, 16%) — Phase 1 done.

**Needs input:** lot ("Lot not found"); whether any permit applies to the Phase 4 bathroom; written OK for Phases 2–4.

### 225 N Willow (`225-n-willow`)
**List line** — staff: `Owner: Willow Ice, LLC · Cost-plus · CO issued 11/10` · money: `… · Cost-plus 12% · CO issued 11/10`

| Field | Value | Source |
|---|---|---|
| Address | 225 N. Willow Street, Telluride, CO 81435 | `address` |
| Owner / contact | Willow Ice, LLC, a Texas limited liability company (signed by Roy Seiders, Manager). Contacts: Robert Keith (draw recipient), Greg Boling, Debbie Dillion (Director of Finance & Operations, Seiders Ice Interests LLC — copy on draws) | `address`; RULES §2 |
| Contract | Cost-plus General Contracting Agreement, signed 10/8/2024 by Roy Seiders and Ricky Denesik (DocuSign) | `address` |
| (money) Fee | 12% Contractor Fee (Sec. 1) | `address` |
| (money) Budget | Budget estimate $3,934,567.84 (cost tracker 11/24/2026) | `address`; `drawNotes` |
| (money) Labor rates | Laborer $50/h, drywall $60/h, carpenter/concrete $75/h; CO $100 each; admin $350/wk; insurance $100/wk (Sec. 8) | `address` |
| (money) Draw terms | Every 3–4 weeks; owner pays within 7 calendar days; late fee 1%/month after 14 days past due (Sec. 5A) | `address` |
| (money) Clauses | Final draw ≥10% of Contract Price, payable 30 days after final submittals incl. final CO, may be received 3–6 months after completion (5C). Completion 24 months max from permit issue (Sec. 4); Final Completion within 30 days of Substantial Completion deadline or contractor in default (12.9) | `address` |
| Permits | BLDG-ADDSFR-2024-013 — Finaled and Closed 11/10/2026 (Certificate of Occupancy report issued) | `address`; Hub event 2026-11-10 |
| Open item | Solar final failed 12/01; re-inspection set for 12/08 | Hub events 2026-12-01, 2026-12-08 |
| Key dates | CO issued 11/10/2026; final draw terms per 5C above | Hub event 2026-11-10 |

**Move to Older notes (confirm):**
- Original budget $3,513,007.00 and est. fee $421,560.84 (Sec. 3) — superseded by the 11/24/2026 tracker figure.
- DocuSign envelope ID and "doc 4119370.1" — noise.
- "Draw 22 R2 fee shown as a one-time double discount (5% per Ricky 11/24)" — one draw only.
- Finished ROW permits: PW-26-199 (finaled 8/11/2026), PW-26-139 (finaled 6/9/2026), PW-26-065 (excavation inspection
  complete 8/11/2026).
- "lot not stated in any document found" → becomes a Needs input line.

**Needs input:** whether ROW permits PW-26-218 ("Ready 8/6/2026"), PW-26-169 ("routed for review 6/29/2026"),
PW-26-161 ("issued 6/22/2026") and PW-26-133 ("issued 6/2/2026") are still open — if closed, they move to Older notes;
building-permit issue date (for the 24-month clause); lot.

### 306 N Willow (`306-n-willow`)
**List line** — staff: `Owner: Kathleen & Jonathan Peacock · T&M · Building final 12/10` · money: `… · T&M + 12% · …`

| Field | Value | Source |
|---|---|---|
| Address | 306 N. Willow Street, Telluride, CO 81435 | `address` |
| Owner / contact | Jonathan & Kathleen Peacock (Kathleen handles draws and payments) | `address` |
| Contract | Time & Materials (cost-plus); General Contracting Agreement dated 2024-05-03 (Ultra 5/3/2024; Jonathan 5/6/2024; Kathleen 5/13/2024, DocuSign). Changes need an executed CO via DocuSign or email. Engineering, architecture and permits by Owner. 1-year warranty | `address` |
| (money) Fee | 12% Base Contractor Fee per draw | `address` |
| (money) Budget | Exhibit A: hard costs $2,781,500.00 + 12% fee $333,780.00 = $3,115,280.00 | `address` |
| (money) Labor rates | Needs input (contract text names none; Draw 25 bills GC labor at $60/h) | `drawNotes` |
| (money) Draw terms | Every 4 weeks; due within 14 days; 3% finance charge after 14 days; $200,000.00 retainer credited over future draws; owner pays by wire (no lender) | `address`, `lender` |
| (money) Clauses | Pay-when-paid (Section 9). Completion 20 months max from permit issue; COs extend | `address` |
| Permits | BLDG-NEWSFR-2024-007 (Town of Telluride, New SFR, issued 2024-07-25) — finals in progress: Building Final requested for 12/10/2026 | `address`; Hub event 2026-12-10 |
| Key dates | Building Final 12/10/2026 (scheduled); Fire & Mechanical finals complete 11/24; Electrical re-inspection complete 12/03; HARC final complete 12/04; Public Works re-inspection complete 12/09 | Hub events of those dates |

**Move to Older notes (confirm):** "(3,069 sf at $1,015/sf)" — estimate math; "lot/legal description not found" →
Needs input.

**Needs input:** lot; labor rates; how much of the $200,000 retainer is still to credit; Planning final result (requested
for 11/20, no result in the Hub).

### 545 W Columbia (`545-w-columbia`)
**List line** — staff: `Owner: Zac & Melanie Reynolds · Cost-plus · PW final open` · money: `… · Cost-plus 25%? · …` (fee needs input)

| Field | Value | Source |
|---|---|---|
| Address | 545 W. Columbia Ave., Telluride, CO 81435 | `address` |
| Owner / contact | Zac & Melanie Reynolds | `address` |
| Contract | Ultra Builders Construction Contract, DocuSign completed 2026-04-28 — PDF not in the mailbox, terms not read | `address` |
| (money) Fee | Needs input: Draws 1–3 math = 25% on hard costs; 04/17 budget estimate showed 26% | `address` |
| (money) Budget | 04/17 budget estimate: $418,832.00 hard + $108,896.32 fee = $527,728.32 | `address` |
| (money) Draw terms | "Due in 7 days; past due accounts charged 3% per week" (printed on draw cover) | `address` |
| Permits | BLDG-ALTERSFR-2026-014 (Town of Telluride, Alter/Repair SFR) — issued 2026-06-02; building final signed off 2026-10-08; **Public Works final still open** | `address`; Hub event 2026-10-08 |
| Open item | PW final conditions: cross-connection survey, sewer CCTV scope, meter upgrade; Town asked 12/02 whether the sewer scope was done | Hub events 2026-10-08, 2026-12-02 |
| Key dates | Building final 10/08/2026; one final electrician invoice still to come (Nicole 11/23) | Hub event; `drawNotes` |

**Move to Older notes (confirm):** "$45,000 retainer, credited across Draws 1-4" (fully credited); "Draw 5/6 'DISCOUNTED
Cont. Fee'" (one-off); permit applied date 2026-04-30.

**Needs input:** the signed contract PDF (fee %, rates, terms); PW-26-168 (ROW Excavation; "Ready 2026-07-06";
"'permit is expiring' notice 2026-08-03") — open, expired or closed?

### Peaks 546/8 (`peaks-546`)
**List line** — staff: `Owner: Jim Dooner & Leslie Wilson · T&M · Permit BLD-25-89` · money: `… · T&M + 28% · …`

| Field | Value | Source |
|---|---|---|
| Address | 136 Country Club Dr, Unit 546 (combined with Unit 548), The Peaks Resort, Mountain Village, CO 81435 | `address` |
| Owner / contact | James (Jim) Dooner MD and Leslie Wilson (both Owner in the contract). Draws go to Jim, cc Leslie and Robert Keith (Jim's request 1/6/2026) | `address` |
| Contract | Time & Materials (cost-plus); General Contracting Agreement dated 8/7/2025 (DocuSign; Leslie Wilson, James Dooner, Ricky Denesik). COs executed via DocuSign or email before work (§6). One punch list, signed within 24 hrs of final walk-through (§10). 1-year warranty from completion (§12). No stamped plans; contractor not responsible for design (§1) | `address` |
| (money) Fee | 28% (§8) | `address` |
| (money) Budget | Budget Estimate $621,440.00 (hard $485,500 + fee $135,940), "for discussion purposes only" (§3) | `address` |
| (money) Labor rates | Laborer $50, drywaller $60, concrete/masonry $75, carpenter $75/hr; admin/supervision $750/week; $200 per CO (§8) | `address` |
| (money) Draw terms | Every 3–4 weeks; due within 7 days of receipt; 3%/week late (§5). Owner pays by wire; the bank's wire limit splits draws into several wires | `address`, `lender` |
| (money) Clauses | Pay-when-paid (§9) | `address` |
| Permits | BLD-25-89 (Town of Mountain Village, Commercial and Residential Remodels) — final inspection conducted 11/20/2026 (pass/fail not stated); planning final approved 11/30/2026 | `address`; Hub events 2026-11-20, 2026-11-30 |
| Key dates | Planning final approved 11/30/2026; warranty 1 year from completion (date needs input) | Hub event; `address` |

**Move to Older notes (confirm):**
- $80,000 material-deposit retainer (Inv 1089, 8/8/2025) — "fully credited by Draw 12" (`drawNotes`).
- Design Review approval (forwarded 6/4/2025, number not found) and TMV fees billed 08/11, 09/23, 10/06/2025.
- "Lot: not found"; timeline "typical remodels range from 9 to 15 months" (job is at finals); "No builder's risk
  required".
- Partial personal mailbox names (C2).

**Needs input:** building final result for BLD-25-89; completion date (for the warranty).

### Peaks 617 (`peaks-617`)
**List line** — staff: `Owner: George Kast (MSP Realty) · T&M · Deck remodel` · money: `… · T&M + 24% · …`

| Field | Value | Source |
|---|---|---|
| Address | 136 Country Club Drive, Unit #617, The Peaks Hotel & Spa, Mountain Village, CO 81435 | `address` |
| Owner / contact | MSP Realty, LLC (George Kast, Operator); contact George Kast | `address` |
| Contract | Time & Materials (cost-plus); General Contracting Agreement dated 07/10/2026 (DocuSign completed 07/10/2026); scope Deck Remodel (Deck & Door Install option; Andersen doors provided by owner) | `address` |
| (money) Fee | 24% | `address` |
| (money) Budget | Exhibit A 07/10/2026: hard costs $108,690.00, total $134,775.60 | `address` |
| (money) Labor rates | Laborer $55/hr, drywall $65/hr, carpenter $75/hr, concrete/masonry $75/hr; change orders $250 each | `address` |
| (money) Draw terms | Every 2–3 weeks; due 7 days; late fee 3% per week | `address` |
| Permits | none named | — |
| Key dates | Timeline roughly 3 months pending material deliveries, start after full execution and retainer | `address` |

**Move to Older notes (confirm):** $15,000.00 retainer (credited $7,500 on Draw 1 and $7,500 on Draw 2 — fully
credited, `drawNotes`); insurance flat $800 on Draw One.

**Needs input:** permit (HOA / Town approval for the deck?); expected completion date.

### 122 Adams Way (`122-adams-way`) — already short; split only
**List line** — staff: `Owner: Sugaree, LLC (Hendricks) · Contract 6/30/2026 · Permit BLD-26-132` · money: `… · + 15% · …`

| Field | Value | Source |
|---|---|---|
| Address | 122 Adams Way, Mountain Village, CO 81435 | `address` |
| Lot | Unit AR-56R | `address`; RULES §2 ("a separate job from AR-54") |
| Owner / contact | Sugaree, LLC (Steven & Kristie Hendricks) | `address` |
| Contract | FINAL construction contract signed 6/30/2026 (proposal 6/19/2026) | `budgetSource` |
| (money) Fee / budget | Exhibit A: hard costs $2,709,016 + 15% fee $406,352.40 = $3,115,368.40 (line items add to $2,728,902, $19,886 more) | `budgetSource` |
| Permits | BLD-26-132 (Town of Mountain Village) — issued ~9/24/2026 | `address`; Hub event 2026-09-24 |

**Needs input:** contract type wording, labor rates, draw terms (not in the record).

### AR54 · 121 Adams Way (`ar54`) — Ultra's own job; already short
**List line** — everyone: `Ultra spec build · ANB Bank · Permit BLD-26-218`

| Field | Value | Source |
|---|---|---|
| Address | 121 Adams Way, Adams Ranch, Mountain Village, CO 81435 | `address` |
| Lot | AR-54 (Town permit lists "0 No Street, AR54") | `address` |
| Owner | Ultra Builders (own job) | RULES §2 |
| (money) Lender / budget | ANB Bank; Revised #2 Bank Budget 8/25/2026 (5,721 sq ft at $626.43/sq ft, includes land) | `lender`, `budgetSource` |
| Permits | BLD-26-218 — Town building review complete 12/09/2026; tree permit inspection to schedule. PLN-26-103 | Hub event 2026-12-09; RULES §2 |
| Key dates | ANB loan closing 12/10/2026; water & sewer tap 1/5/2027 (tentative); target occupancy 1/5/2029 (tentative, per tap application) | Hub events |

### 40 Mt. Wilson Deck Project (`40-mt-wilson-deck`)
**List line** — everyone: `Owner: Jeffries Oliver-Li · Permit DEV-2026-114 in review`

| Field | Value | Source |
|---|---|---|
| Address | 40 Mount Wilson Way, Telluride, CO 81435 | `address` |
| Lot | Lot 69, Ski Ranches Filing 4C, unincorporated San Miguel County (county permit lists ZIP 81423) | `address` |
| Owner / contact | Jeffries Oliver-Li | `address`; `contacts` |
| Contract | Needs input — "No owner budget or estimate for the deck exists yet" | `budgetSource` |
| Permits | DEV-2026-114 (San Miguel County) — in review; Rev 1 resubmitted 12/02/2026 | `address`; Hub event 2026-12-02 |
| Key dates | Deficiency response due 2/28/2027 (90 days) | Hub event 2027-02-28 |

Note: `contacts` holds four personal gmail addresses (C2). It is staff-only and labeled; leave it, but do not copy
them into `facts`.

### 40 Mt. Wilson Bathroom Remodel (`40-mt-wilson-bathroom`) — finished?
**List line** — staff: `Owner: Jeffries Oliver-Li · Cost-plus · Finished 7/2026` · money: `… · Cost-plus 26% · …`

| Field | Value | Source |
|---|---|---|
| Address | 40 Mount Wilson Way, Telluride, CO 81435 | `address` |
| Owner | Jeffries Oliver-Li | `address` |
| Contract | Cost-plus, signed 11/17/2025 | `address` |
| (money) Fee / budget | 26%; Exhibit A 11/13/2025: hard costs $68,071.00, total $85,769.46 | `budgetSource` |
| Permits | DEV-2025-10022 (San Miguel County) — final inspection complete 7/13/2026 → Older notes | Hub event 2026-07-13 |

**Decision:** mark this project finished / hide it from active lists? (RULES §2: Draws 1–11, 11/2025–10/2026.)

### Appel Telluride Residence (`appel-telluride-residence`) — estimate only
**List line:** `Lot 95, Aldasoro Ranch · bid estimate` (no owner, contract or permit in the record).
Address stays "Lot 95, Aldasoro Ranch, Telluride, CO 81435"; "San Miguel County" → `facts.lot`. **Needs input:**
everything else — or hide from active lists until it is a job.

---

## 6. Build steps, size, tests

| Step | What | Size |
|---|---|---|
| 1 | **Quick fix (code only, no data):** `allprojects.ts` fallback row shows the one-liner / `shortAddr`, single line with ellipsis; `picker.ts` shows the same; header tooltip = street address only | ~40 lines; 0.5 day incl. rehearsal |
| 2 | **Changes (Field) combined list** in All Projects (`LISTS.cofield` + a loader like `loadRfis`, using `/api/hub/cofield`) | ~60 lines; 0.5 day |
| 3 | `0046_project_facts.sql` (`facts` added to the `hub_view`/`hub_view_as` whitelist; optional size/date checks) + `supabase/tests` | ~40 SQL + tests; 0.5 day |
| 4 | **Project facts card** on Overview (collapsed `<details>`, labeled rows, money rows only when present, Older notes fold) + edit form in Project Settings for owner/admin/office | ~250 lines; 1–1.5 days |
| 5 | `hub-notes.mjs project` mode + tests; write the 13 records from §5 after the owner's OK; refresh website `projects.address` | ~120 lines; 0.5 day |
| 6 | RULES §2 / RUNBOOK §6 text, `hub-health.mjs` checks, DATA-MAP rows | 0.25 day |

**Total ≈ 3.5–4 days.** Steps 1–2 can ship alone and fix the screenshot.

**Tests / rehearsal suites to extend**
- `supabase/tests/hub_read_many.sql` (parity `hub_view` vs `hub_view_as`), `documents_money.sql` / `money.sql`:
  field staff get `facts` but never `factsMoney` / `notesArchive`; `hub_changes_since` and assistant read paths the
  same; other company and signed-out get nothing.
- `supabase/tests/portals.sql`: `portal_project_docs` returns only `name` + `address`; never `facts`.
- `supabase/tests/hub_hardening.sql` (if the optional checks go in): long `address` / bad fact date refused on change,
  old values still readable.
- `supabase/tests/hub_link.sql`: `project_for_hub` copies the short address.
- Rehearsal `allprojects.cjs`: every fallback row is one line (≤ 1 line height, ≤ ~70 chars visible), no `$` for a
  non-money login; Changes shows signed COs across projects, no amounts.
- Rehearsal `overview.cjs`: card collapsed by default, opens on tap, labeled rows, money rows absent for field staff;
  Older notes only for money people.
- Rehearsal `picker.cjs`, `portals.cjs` (guest Overview shows the street address only), `time.cjs` (job hint),
  `roles.cjs`, `readable-notes.cjs`.
- `scripts/hub-notes.test.mjs`: project mode guards (no invented numbers/dates/URLs, archive written, no personal
  emails, address length).
- `scripts/rehearsal/fake-seed.py`: add a fake project with a long paragraph in `address` so the old bug is reproduced
  (fake data only).

---

## 7. Decisions needed from the owner
1. OK the split: short **address** + **Project facts** (all staff) + **money facts** (money people) + **Older notes**
   (money people)?
2. OK the small read-rule migration (0046) so field staff see owner/permits/key dates? (Without it the card is
   money-only.)
3. Is the contract **type** ("T&M", "Cost-plus") fine for field staff, with the fee % for money people only?
4. Confirm each "Move to Older notes" list in §5 (or say what must stay on the front).
5. Personal emails in today's text (150 Fox Farm family, partial names on 103 and Peaks 546): drop from the front and
   redact them in Older notes too, or keep them in Older notes?
6. All Projects → Changes: combined list of signed change orders (recommended) or one row per project with a count?
7. Hide **40 Mt. Wilson Bathroom** (finished) and **Appel** (estimate only) from active lists?
8. The "Needs input" items in §5 (ROW permit statuses at 225 N Willow, 545's contract PDF and PW-26-168, lots, labor
   rates, retainer balances).
9. Fix the guest/time-clock exposure first by shortening `address` alone (a live data write), before the rest is built?
