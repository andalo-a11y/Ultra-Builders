# Plan: Estimator page, cost book, takeoff from plans, 3D walkthrough

Status: **Phases 1–2 BUILT (2026-12-09), not deployed.** Owner approved the build on 2026-12-09 (decisions in §0).
The migration `supabase/migrations/0030_estimator_costbook.sql` is **applied on the live site and the Master Cost Book is
imported** (2026-12-09). `0036_costbook_all_staff.sql` (the cost book for all staff, owner decision 2026-12-09) is
written and tested, **awaiting the owner's OK on DATA-MAP §8v** before it runs (runbook `docs/runbooks/estimator.md`). Tests: `supabase/tests/estimator.sql` (under `bash scripts/test-db.sh`) and the
rehearsal suite `scripts/rehearsal/estimator.cjs` (made-up data, `REHEARSAL_STACK=7`).

This plan answers the owner request of 2026-12-09:
- an Estimator page with the Ultra Builders cost book imported;
- the cost book kept current from emailed invoices;
- takeoff from plans and spec books, using the assistant, with low-confidence flags and an "ask subs" list, exported in our
  Excel format;
- a 3D walkthrough from plan sets that follows the owner's rules file;
- "is this feasible?"

## 0. Owner decisions (2026-12-09)
- **Client transparency:** clients see the full estimate, including fee and contingency percentages. (Overrides the earlier "markup never shown to clients" default for estimates only.)
- **Benchmarks page:** keep it in the client summary.
- **Default markup:** 15% fee + 12% contingency.
- **Sales tax (owner 2026-12-09):** "it changes on each item; refer to the Ace Hardware or Builders FirstSource invoices." So the tax rate is never typed in from memory: it is taken from the latest BFS / Ace invoices for a job in the same tax area, applied to material lines only, and shown with its source invoice. Rates seen on invoices (cost book tax table): BFS Telluride 2.9% / 3.15% / 3.97% (unincorporated San Miguel County jobs, changing over time), 8.65%–9.47% (Town of Telluride jobs); Ace 8.62%–9.48% (town). Appel (Lot 95 Aldasoro Ranch, county) imported at the workbook's 3.15%, which matches BFS invoices on other county jobs (125 Russell Dr, 121 Adams Way, 110 Lawson Overlook). To build: per-vendor, per-area suggestion from the newest invoices when an estimate is made; office can override per line.
- **Builders FirstSource / Ace:** yes, their line items feed the cost book. Material prices rise over time, so the cost book keeps price history per item (date, vendor, source invoice) and shows the trend.
- **Pricing method:** follow the "How we price" section of ultrabuildersllc.com.
- **Rules docs:** none survive; owner will have the estimating chat write an MD file of the rules.
- **Company P.O. Box:** 1084.
- **Labor rates:** framing $40/hr, general $50/hr, trim $60/hr (confirmed).
- **Who accepts new prices from invoices:** office and admin only.
- **Estimator is a per-project feature:** an estimate starts when a new plan set comes in for a (new) project. Appel is added as a new project with its existing estimate; other past estimates are not imported — new ones are created as plans arrive.
- **Rules source:** the owner's Estimating System Playbook (received 2026-12-09; kept at `estimator-sources/private/ESTIMATING_PLAYBOOK.md`, git-ignored because it names clients). It wins over the rules recovered from the session.
- **Benchmarks names:** not decided; default = anonymous (size/type/year), since they are other clients' totals.

## Flagged at the top
- **Clients see fee and contingency** (owner decision 2026-12-09). The Client Summary PDF prints the full estimate with
  fee and contingency, like the Appel PDF. This is the one place the DATA-MAP §8r "markup never to clients" rule does not
  apply; it applies to estimates only.
- **Benchmarks are anonymous** (type, size, year) by default because they are other clients' totals. Switch to addresses only
  if the owner chooses it in Cost book → Settings.
- **The full workbook contains the cost database tabs** (our vendor prices). It is internal only. Use "Workbook (estimate tabs
  only)" or the PDFs for anything that leaves the company.
- No contract, notice-deadline, liquidated-damages, pay-when-paid or no-damage-for-delay language is involved in this work.

All money rules are enforced in the database (RLS + `can_money`, office/admin-only functions), not just hidden in the page.

## What is built (phases 1–2)
- **Cost book page** `/hub/costbook` (all staff once 0036 runs; money people until then), laid out like the Master Cost
  Book artifact (`src/hub/costbook.ts`): Unit Rates, Labor & Equipment, Line Items, Vendors, Sources & Tax, Review and
  Defaults tabs, a division rail, search, the artifact's filters (pricing, seen at least, went up / down, duplicate
  units, check unit), sortable columns, a price range bar and 12-month trend line per item, yearly medians and the
  change since the first year. Built on the server from the whole book (`src/lib/estimator/book.ts`): the old list read a
  database view that ran past the 8 s limit on the full book and showed "No items match". Each item opens
  its price history (every price with vendor, project, date, qty, unit, tax, source) with a trend chart, median, latest and
  low/high; **review queue** where office/admin accept or reject pending prices (others see it read-only); add a price by
  hand (office/admin); labor rates and observed tax rates; estimate defaults and company facts (fee, contingency,
  escalation, benchmark naming, P.O. Box, team, payment terms).
- **Cost book import** `scripts/costbook-import.mjs` reads a saved copy of the Master Cost Book artifact page (read-only)
  and loads items, accepted prices (Builders FirstSource and Ace lines included), labor, taxes and the source list through
  the sync key. Adds the owner's labor rates (framing $40, general $50, trim $60 /hr). Safe to rerun (row hashes).
- **Estimate tab** on each project in the Hub (money people only) lists the project's estimates and starts a new one.
- **Estimate page** `/hub/estimate?id=…`: totals, markups (tax %, contingency %, fee %, escalation, SF), lines grouped by
  playbook package with Line IDs `<PKG>-<NNN>`, line editor with cost-book search (fills the price and the cost trace),
  PM removal with reason and restore, notes (assumptions, RFIs, PM notes, exclusions, alternates, risks, plan index),
  status, and freeze when delivered.
- **Exports** (built on request, never stored): the workbook per playbook §13 (20 tabs, live formulas), "workbook (estimate
  tabs only)" without the cost database, Line Item Detail PDF, and Client Summary PDF.
- **Appel import**: `scripts/estimate-extract.py` reads the Appel REV workbook into JSON (git-ignored), and
  `scripts/estimate-import.mjs` creates Appel as a new Hub project with its estimate.
- Strings in English and Spanish (exports are English only).

## Known limits (phases 1–2)
- No native Excel charts in the workbook: Dashboard uses tables and data bars.
- Workbook cost-database tabs have their header on row 5 (Appel reference: row 4).
- Lines the PM removed in the Appel workbook come in as 1 LS at their original amount, with the removal reason.
- The cost-book import skips rows that look like card/bank numbers (e.g. long spaced product codes); the import prints them.
  Odd units are cleaned (e.g. "bx of 50" becomes `BXOF50`); fix them with unit aliases.
- New estimates start with tax 0 % until someone enters the rate (**Needs input** per project).
- The owner counts as admin for accepting prices.

## 1. Is it feasible? (plain answer)

| Ask | Feasible? | Why |
|---|---|---|
| Estimator page with the cost book imported | **Yes, low risk.** | The cost book already exists as structured data: the "Ultra Builders Master Cost Book" artifact and the REV14 workbook. Importing it is a one-time load into the new tables. |
| Cost book updated automatically from emailed invoices | **Yes, with a review step.** | Reading line items from a PDF invoice works well, and the session that built the cost book did exactly this at scale. It can't be blind-automatic: units differ ("BX/50", "MBF", "per 12' stick"), item names drift, and a wrong-lot or double-billed invoice must not become a price. New prices land in a **review queue** that a money person accepts with one click. Invoices keep going to the project as today. |
| Takeoff from plans and specs, using the whole cost book, flagging low confidence, "ask subs" list, our Excel format | **Yes, proven but expensive and slow.** | The Appel and Lot 69 estimates were produced exactly this way in Claude Code sessions: 11 trade packages, every line cited to the cost book, a confidence on every line, RFIs and gaps, and the three outputs. Bringing it into the app is a large build. The result is always a **draft for an estimator to check**, never a final number. |
| 3D walkthrough from plan sets | **Partly.** | It works on **vector CAD PDFs** like the Appel bid set; that session built a walkable three-level model. It does **not** work reliably on scanned or photographed plans. Rooms, walls and windows come out right; furniture, finishes and anything not drawn are guesses. It is a sales and visualization tool, not a construction document. The guide the owner sent says the same. |

## 2. What was found (sources)
The full index is in `estimator-sources/README.md`. In short:

- **Cost book:**
  - The artifact "Ultra Builders Master Cost Book" (slug `5fcade3c-be00-49a1-beec-7c40ebc1360d`).
  - It was built in Claude Code session `session_013NHkEXp1eQLTbTyfJSa83U` from `UltraBuilders_Master_Cost_Database_REV14.xlsx` on the
    owner's Windows PC (`C:\Users\Nick\Documents\UltraBuilders\CostDB`).
  - Workbook tabs: DB Rates 9,451 rows, DB Invoice Items 16,330, DB Labor 368, DB Vendors 161, DB Taxes 100, DB Sources 337.
    The counts are from the embedded tabs of the Appel workbook.
- **Estimating method and rules:**
  - Recovered from session `session_013NHkEW1ozHj8qrfXvy1eA8` "Construction estimate from plan set" →
    `estimator-sources/estimating-rules.md`.
  - The verbatim master prompt is git-ignored in `estimator-sources/private/`.
- **Estimate format:** the owner's three uploaded Appel files (xlsx, Line Item Detail PDF, Client Summary PDF) →
  `estimator-sources/format.md`. The files stay out of git; it cites their upload paths only.
- **Older format:** Google Drive "Sawpit Estimate.xlsx", a 24-division layout with a Basis of Estimate tab.
- **Walkthrough rules and approach:** the owner's uploaded guide `floor-plan-to-3d-walkthrough-ariacodez.pdf`, plus the
  published "Appel Residence Walkthrough" artifact (`9cc9857c-0377-461f-a6ed-19ba547cbb48`) →
  `estimator-sources/walkthrough-approach.md`.
- **Plans used:** Dropbox `/ATR-12_5_2025BIDSET__7_-compressed.pdf` (Appel bid set).
- **App today:**
  - The assistant (`supabase/functions/assistant`, `src/hub/assistant.ts`) reads Hub records and file **text** only. It can't
    see plan drawings yet.
  - Invoices reach projects through the 8o playbooks (Gmail read-only), which are designed but **not connected**.
  - There is no estimating code in `platform/` yet.
  - `01-estimating/` holds the prompt and CSV templates for quick estimates. The Appel workbook format supersedes them for
    full estimates.

## 3. Needs input (missing; not invented)
1. **The estimating repo's rules docs** (`ultrabuilders-estimating`: CLAUDE.md, docs/01_WORKFLOW … 06_PM_CHECKLIST) and its
   tools (`build_xlsx.py`, `compile.py`, `visuals.py`, `cb.py`, QA and layout audits).
   - They were committed only inside that session's container and never pushed; the private GitHub repo was never created.
   - Only the master prompt and summaries survive (README "Unrecoverable").
   - Does anyone have a copy, for example a download? If not, the format spec in format.md is the replacement.
2. **The CostDB repo on the owner's PC:** `privacy.py`, `export_web.py`, "Intake Rules" (§10 is quoted only partly) and
   `HISTORY.md`. The cost-book session's computer is offline, so the full intake rules can't be read.
3. **Fee and contingency defaults and order.**
   - Appel: 10% contingency + 15% fee, both × hard cost.
   - Sawpit template: 12% fee then 10% contingency, compounded, with a retainer credit.
   - Which is the company default?
4. **Company P.O. Box:** the Appel cover shows **1084**; Sawpit shows **1835**. Which is right?
5. **Labor rates** used in estimates: framing $75/hr, general $50/hr, trim $60/hr, from the master prompt.
   - Confirm these are current.
   - Confirm they are loaded rates (with burden), so they can live in the cost book with a date.
6. **Who may see the cost book.** Answered 2026-12-09: **all staff** ("everyone should be able to see the cost book"),
   migration 0036; estimates stay money-only.
7. **Anthropic data terms** (retention and training). These are still open from §7 of DATA-MAP. Plans and cost-book excerpts
   would go to the provider.
8. **A blank master template**, if one exists, or confirmation that the Appel workbook is the template to copy.

## 4. Cost book data model (draft migration 0030)
Seven tables. All have RLS on. All are company-scoped, with cross-company access refused (tested). Money is stored in integer
cents.

| Table | What it holds | Key rules |
|---|---|---|
| `cost_items` | The catalog: one row per item + unit, with CSI division (`06`) and section (`06 11 00`), category, name, notes, retired flag | Unique per company by normalized name + unit. Saved only through `cost_item_save` (money people) |
| `cost_observations` | **Unit-cost history.** One row per priced line seen anywhere: invoice, credit, quote, pay app, labor sheet, budget, legacy REV14 row or manual entry. Holds vendor, `own_crew` (EAS Framing and our payroll), project, date, raw description, qty, raw unit, normalized unit, unit cost, line total, tax rate, confidence, status (pending / accepted / rejected), who decided and when | `line_hash` unique per company is the dedupe. Accepted rows need an item, unit and price. Only the worker writes; people only **decide** through `cost_observation_decide` |
| `cost_unit_aliases` | Raw unit text → our unit and factor ("bx/50" → EA ×50; "mbf" → BF ×1000) | Money people, `cost_unit_alias_save` |
| `takeoffs` | One estimate: project, plan files used, plan-set label, status draft / review / final / archived, tax rate, contingency %, fee %, `show_markup` (default **false**), livable and gross SF | Money people only. Final or archived estimates freeze their lines |
| `takeoff_lines` | The Estimate sheet row: line id `P05-014` / `PM-003`, CSI, category, description, qty, unit, rate, total (computed by the database), basis, cost source, confidence, plan ref, takeoff math, source note, observation ids it priced from, `ask_sub` + trade + question | Column-level grants: nobody can type a total, `created_by` or a timestamp |
| `takeoff_notes` | Assumptions, RFIs, PM notes, exclusions, alternates, risks, plan-sheet index rows, with optional low/high amounts | Same rules as lines |
| `walkthrough_models` | The 3D model JSON (≤ 4 MB) built from a plan set, with warnings | Staff can view. Only the worker writes |

- **Unit price for pricing:**
  - computed, not stored: the **median of accepted observations from the last 24 months**;
  - else the latest, escalated at 4%/yr to the job's midpoint and shown as such;
  - this follows estimating-rules §C.3.
  - The estimator sees every observation behind a number (vendor, date, project) in the Cost Trace.
- **Supersedes nothing:** the Hub's existing invoices, job cost and draws are untouched.

## 5. Invoice → cost book pipeline
1. **Intake.** This reuses the 8o Gmail read-only playbook once it is connected.
   - A new invoice PDF is already filed to its project today.
   - The same worker also sends it to the **line-item extractor**: a cheap model reading the PDF pages.
   - The extractor outputs: vendor, invoice date, project, and for each line the description, qty, unit, unit price, line
     total and tax.
2. **Dedupe.**
   - `doc_hash` per invoice file; `line_hash` per line (vendor + doc ref + line no + description + amounts).
   - A re-sent or forwarded invoice adds nothing.
   - Credits are stored as `credit` and never lower a unit price on their own.
3. **Normalize.**
   - Units go through `cost_unit_aliases`. An unknown unit leaves the line pending with a note; it is never guessed.
   - The match to an item uses normalized name + unit + vendor history and gets a confidence.
4. **Privacy filter, before anything is stored.** This follows CostDB Intake Rules §10, rules §E.
   - Labor lines keep role and rate only.
   - A line with a person's name next to hours is held for review, never stored as-is.
   - C3 numbers (account, routing) are refused by the database (`no_c3`, tested).
   - **EAS Framing** lines are `own_crew` (our payroll), never a sub.
5. **Review queue.**
   - New observations arrive as **pending**. A money person sees "12 new prices from Builders FirstSource" and accepts, fixes
     (item, unit) or rejects each with one click.
   - Lines that change a median by more than 15% are flagged.
   - Lines from invoices the Hub flags as billing problems (wrong lot, rework, double-billed) are pre-flagged.
   - Only accepted rows feed prices.
6. **Money gating.**
   - Estimates, lines, notes and the estimate defaults can be read only by people with the money switch (`can_money`).
   - The cost book (items, price history, unit aliases) is read by all staff once 0036 runs (owner 2026-12-09).
   - Clients and subs never see the cost book (see §9).
7. **Retention.**
   - Rejected observations are deleted after 400 days.
   - Archived estimates after 7 years.
   - Walkthrough models after 3 years.
   - These are in `estimator_retention`, run by the service role. The periods need owner confirmation.
8. **One-time import of today's cost book.**
   - The REV14 rows load as `source_kind = legacy` / `invoice` with their original vendor, project and date, status accepted,
     confidence as recorded.
   - Vendor invoice numbers and worker names are **not** imported (export_web.py rule).

## 6. Takeoff workflow (in the app)
1. **Start an estimate.** Pick the project and the plan set (PDF from Dropbox or upload). Set the tax rate (suggested from DB
   Taxes for the town), fee % and contingency %.
2. **Sheet index.** The worker renders every page to an image and reads the title blocks. The estimator confirms the **Plan
   Index** (sheet id, title, page) and the scale check from the graphic scale bar.
3. **Package agents.**
   - The worker runs P01–P11 in parallel, each with:
     - the master prompt rules (estimating-rules.md);
     - its sheets as **images** (vision);
     - the cost-book tools: search items, list a category's items and observations, get median and latest. This is the "use
       the whole cost book" requirement: every category in the division is swept and listed.
   - Each writes `takeoff_lines` and `takeoff_notes`. Every line carries:
     - **plan_ref** (sheet / page), **takeoff_math**, **source_note** in the cost-book format, basis, cost source and
       confidence high / med / low.
   - Engineering-dependent or unreadable scope becomes a quantified **allowance, confidence low**, plus an RFI note.
4. **PM pass.** One more agent removes duplicates across packages and adds missing items from the PM checklist. Its changes are
   `PM-nnn` lines and PM Adjustments notes.
5. **Ask subs.**
   - Every low-confidence line, every ALLOWANCE / MARKET line over a threshold, and every RFI is listed on an **"Ask subs"**
     screen, grouped by trade with a suggested plain question.
   - The estimator ticks which to send. Emails are drafted only (Gmail draft; never sent automatically) and end with
     "DRAFT — review before sending".
   - Sub answers come back as `quote` observations and re-price the line.
6. **Review.**
   - The estimator edits any line on the Estimate grid; totals are recalculated by the database.
   - Status goes draft → review → final. Final freezes lines and notes (tested).
7. **Export: exactly the three outputs** in format.md:
   - **Workbook (INTERNAL)**: the same 20 sheets, columns, formulas, number formats and print areas. DB tabs are filled from
     the cost-book rows actually used, plus the full sweep lists.
   - **Line Item Detail PDF**: the Estimate sheet print area, landscape, header repeated. **Internal / trade use only**,
     because it shows unit costs.
   - **Client Summary PDF**: Cover, Dashboard, Summary, (Benchmarks — owner Q2), Reconciliation, Alternates & Risk,
     Exclusions. Fee and contingency are folded in unless `show_markup`.
   - **Leak check before any client file is written:**
     - no vendor names, unit costs, DB tabs, other clients' totals, crew names or markup (unless allowed);
     - the export fails if any are found.
   - **Tie-out checks:** Summary = Estimate total, Cover = Summary, sum of divisions = direct. These are the old "QA PASSED"
     gates.
   - Generating xlsx and PDFs needs a worker with a spreadsheet library and LibreOffice or an equivalent. It can't run in a
     Supabase Edge Function (see §10).

## 7. 3D walkthrough: approach and honest limits
- **Phase A: viewer only.**
  - Port the proven three.js viewer: walk and dollhouse modes, level switcher, minimap, phone joystick.
  - Self-host three.js to meet our CSP.
  - It reads a `walkthrough_models.model` JSON.
  - For the first jobs, the JSON is built **offline** in a Claude Code session, as Appel was, and uploaded.
- **Phase B: automatic build.** A worker with Python and pdftotext extracts walls, glass, rooms and tags from **vector** plan
  PDFs, then runs the guide's checks:
  - every room present;
  - each within 5% of its plan area;
  - doors and windows on the right walls;
  - a walkable path to every room;
  - every guess listed.

  It stores warnings with the model.
- **Limits, stated on screen:**
  - Scanned or raster plans fail.
  - Furniture, finishes and colors are illustrative.
  - Stairs and odd roofs need manual help.
  - It is not to be used for dimensions or pricing.
- The Blender / Higgsfield path in the guide needs a desktop and paid third-party services. It is **not** part of the app.
  Photoreal stills or video would be a separate decision with a new DATA-MAP row.

## 8. API costs (list prices in `supabase/functions/_shared/ai.ts`: Opus 4 / 20, Haiku 0.10 / 0.50 USD per million tokens)

| Job | Estimate | Basis |
|---|---|---|
| One full house estimate (11 packages + PM, vision on 15–40 sheets) | **about $40–60** | The owner's session cost $126 list for two full estimates plus the $18 walkthrough. The split per estimate is my inference, not a measured number |
| One invoice → cost-book lines | **under $0.01** on the small model, about $0.05 on the large one | 1–3 pages, a few thousand tokens. Estimate |
| Re-pricing an estimate after cost-book updates | **$0** | Database math, no AI |
| One walkthrough model, offline as Appel | **about $18** | Measured across 6 iterations |
| One walkthrough model, automatic (phase B) | **$2–5** | Mostly code, AI only for checks. Estimate |

The assistant's existing spend cap and usage log (§8i) would cover these runs. A per-estimate spend limit is part of the
build.

## 9. Who can see costs

| Who | Cost book & observations | Estimates (internal) | Client Summary | Walkthrough |
|---|---|---|---|---|
| Owner / admin / office with money switch | Read, review queue, edit catalog | Full | Export, send (draft) | Yes |
| Field staff with money switch | Read | Edit lines | — | Yes |
| Field staff without money switch | **Read (0036, owner 2026-12-09)**; no labor/tax/source tables or defaults | **No** | No | Yes (view) |
| Subs (portal) | **Never** | **Never** | Never | Only if shared later (needs a decision) |
| Clients (portal) | **Never** | **Never** | The PDF when we send it; never in the portal unless a later decision | Only if shared later |

All money rules are enforced in the database (RLS + `can_money`), not just hidden in the page, and they are tested in
`supabase/tests/estimator.sql`.

## 10. Phased build

| Phase | What | Status |
|---|---|---|
| 0 | Owner answers; DATA-MAP §8v; migration 0030 finalized | Done 2026-12-09 (migration not applied yet) |
| 1 | Cost book page, import, price history and trend, review queue, unit aliases | **Built** |
| 2 | Estimate grid (lines, notes, totals, status, freeze) + the 3 exports; Appel import | **Built** |
| 3 | Invoice → cost book worker: read emailed invoices, extract lines, send them to the review queue | **Built 2026-12-09 as a nightly scheduled Claude session** (owner approval 2026-12-09): `scripts/costbook-daily.mjs`, runbook `docs/runbooks/costbook-daily.md`, `0037_costbook_daily.sql` (awaiting owner OK on DATA-MAP §8v-daily). Clear matches go in accepted; unsure lines (odd unit, no confident match, > 30 % from the median, credit, low confidence) pending in Review. No 8o Gmail connection or background worker needed: the session reads Gmail read-only and extracts the lines itself |
| 4 | AI takeoff worker: page images, package agents with cost-book tools, PM pass, "Ask subs" screen with Gmail drafts. Spend limits | **Built 2026-12-09 as a scheduled Claude session (option A, no new server; owner OK 2026-12-09)**: "Start takeoff" on Estimate / Takeoff (and from a project's Plans tab) queues a job (`takeoff_jobs`, `0044_plans_tab_takeoff.sql`, DATA-MAP §8ai); the session (`docs/runbooks/takeoff-worker.md`, `scripts/takeoff-worker.mjs`, weekdays hourly 7–17 Denver) renders the sheets, runs P01–P11 with the whole cost book and the PM pass, writes the estimate (status PM review, source takeoff) and leaves "Ask subs" Gmail drafts (never sent); the database refuses invented prices / quantities. Job status (waiting / running / done / failed, who, when) on the page; push to the starter. Spend guard: 3 at a time, 10 per 30 days, 120 pages. **2026-12-10 (owner OK, no migration): "Upload plans (PDF)" drop zone** at the top of Estimate / Takeoff → Takeoff (owner / admin / office): drop the plan set (and optional spec book), pdf.js counts the pages (over 120 refused before upload), "Which job is this for?" (New bid with name/address from the file name, or the picked / an existing project), Start takeoff → new-bid Hub project (`hub_write`) + `project_for_hub`, upload (money:false, progress bar, 0034 content check), Plans & Documents record, `takeoff_job_start`; each step names itself when it fails and Try again resumes. The old "plan set already in this project" picker stays as a smaller option (`src/hub/takeoffai.ts`). Awaiting: owner runs 0044, then creates the scheduled task |
| 5 | Walkthrough viewer (phase A) | Not started |
| 6 | Automatic walkthrough builder (phase B), vector PDFs only | Not started |

**Infrastructure note.** (Phase 4 no longer needs one: it runs as a scheduled Claude session, above.) Phases 2, 4 and 6 need a background worker that can run long jobs (minutes) with Python or Node,
PDF rendering and LibreOffice. Supabase Edge Functions have short time limits and no LibreOffice. This is a new service; it
needs a DATA-MAP §7 row and owner OK before it is chosen.

### Owner requests 2026-12-08 (queued)

- **Estimate / takeoff page (built 12/08):** the menu entry is "Estimate / takeoff" and opens `/hub/estimate`, a general
  page with every estimate, a project filter (only projects that have an estimate) and "New estimate" with a project
  dropdown (the Hub's projects). An estimate still belongs to one project (`takeoffs.project_ref` is required).
- **Cost book page = the cost book artifact (BUILT 2026-12-09, see "What is built"):** lay `/hub/costbook` out exactly like the cost book
  artifact: its menus, the full item list, and the duplicates view, plus a price-increase section with graphs (trend per
  item and per trade, biggest movers). Read the artifact only (never edit it). Use the app's own design: dark 95% boxes,
  MOTION.md tokens, the same dropdown style. Make it very detailed.

### Upload a completed takeoff (owner OK 2026-12-10, "yes to all and build"; migration 0051; DATA-MAP §8aj)
- One drop zone on Estimate / Takeoff (shared with "Upload plans (PDF)") plus an "Upload a completed takeoff" button,
  owner / admin / office only. A PDF asks "Plans — do an AI takeoff" or "A finished takeoff or quote — import it";
  .xlsx / .csv go straight to the import. Same "Which job is this for?" card (new bid or existing project).
- Excel / CSV: uploaded as a money file; the server reads the STORED file (`src/lib/estimator/xlsx-read.ts`,
  `csv-read.ts`), finds the header row and columns (`takeoff-import.ts`), shows the first 20 rows to check the columns
  (remembered per source), then makes a NEW estimate (PM review, source `upload`) with every line traced to its sheet row.
  Our own exported workbook comes back exactly (no column step).
- Line rules: nothing invented (see DATA-MAP §8aj); supplier prices go to the cost book's Review as pending quotes.
- PDF: Phase A keeps it as a reference on a new estimate; Phase B reads it with the scheduled takeoff session
  (`takeoff_jobs.kind = 'extract'`, same caps), every line with its page and the text it came from.

## 11. Questions for the owner (plain)
Answered 2026-12-09 (see §0). Still open: the background worker service for phases 3, 4 and 6 (see the infrastructure note),
and the Anthropic data terms (DATA-MAP Needs input) before any AI phase.

## 12. DATA-MAP
Rows are in `DATA-MAP.md` §8v (built; migration not applied yet). There is also a note on the Anthropic row in §7:
plan images and cost-book excerpts would be sent to the AI provider.
