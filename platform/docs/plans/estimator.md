# Plan: Estimator page, cost book, takeoff from plans, 3D walkthrough

Status: **PLAN, waiting for owner OK.** Nothing is built or deployed. The draft migration
`supabase/migrations/0030_estimator_costbook.sql` is **not approved and not applied**. Its attack tests
(`supabase/tests/estimator.sql`) pass locally under `bash scripts/test-db.sh`.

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
- **Fee and contingency currently show in the client PDF.** The Appel Client Summary prints contingency 10% and fee 15%
  (`estimator-sources/format.md`, leak finding 1). The app's standing rule (DATA-MAP §8r "Locked forever") says markup and fee
  never go to clients. The plan keeps them **hidden by default** (`takeoffs.show_markup = false`) until the owner decides.
  This is owner question 1.
- **Other clients' totals in client output.** The Benchmarks page of the client PDF lists other projects' totals and $/SF
  (format.md, leak finding 2). The plan leaves it out of client output unless the owner says otherwise.
- **The full cost database is inside the xlsx.** The Appel workbook embeds DB Rates, DB Invoice Items, DB Vendors and related
  tabs: 9,451 + 16,330 rows of our prices and vendors. That workbook must be internal only. Any spreadsheet a client gets is
  values-only, without the DB tabs (format.md, leak finding 4).
- No contract, notice-deadline, liquidated-damages, pay-when-paid or no-damage-for-delay language is involved in this work.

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
6. **Who may see the cost book.** The plan says money people only (see §9). Confirm.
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
   - All cost tables can be read only by people with the money switch (`can_money`).
   - Field workers without it see nothing.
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
| Field staff without money switch | **No** | **No** | No | Yes (view) |
| Subs (portal) | **Never** | **Never** | Never | Only if shared later (needs a decision) |
| Clients (portal) | **Never** | **Never** | The PDF when we send it; never in the portal unless a later decision | Only if shared later |

All money rules are enforced in the database (RLS + `can_money`), not just hidden in the page, and they are tested in
`supabase/tests/estimator.sql`.

## 10. Phased build (after owner OK)

| Phase | What | Time |
|---|---|---|
| 0 | Owner answers §3 / §11. DATA-MAP §8s approved. Migration 0030 finalized | — |
| 1 | Cost book page: import REV14, search and filter, item → price history (median, latest, sources), unit aliases. Money-gated | 1–1.5 weeks |
| 2 | Invoice line extractor + review queue (needs 8o Gmail connection live) | 1.5–2 weeks |
| 3 | Estimate grid (lines, notes, totals, status, freeze) + the 3 exports with leak and tie-out checks. Built from format.md; can be used with hand-entered lines first | 2–3 weeks |
| 4 | AI takeoff worker: page images, package agents with cost-book tools, PM pass, "Ask subs" screen with Gmail drafts. Spend limits | 3–4 weeks |
| 5 | Walkthrough viewer (phase A) | 1 week |
| 6 | Automatic walkthrough builder (phase B), vector PDFs only | 2–3 weeks |

Total: about 11–15 weeks of focused build. Phases 1 and 3 give value without AI.

**Infrastructure note.** Phases 2, 4 and 6 need a background worker that can run long jobs (minutes) with Python or Node,
PDF rendering and LibreOffice. Supabase Edge Functions have short time limits and no LibreOffice. This is a new service; it
needs a DATA-MAP §7 row and owner OK before it is chosen.

## 11. Questions for the owner (plain)
1. Should clients see the fee and contingency percentages on the summary? The Appel PDF shows them. Our app rule says hide
   them. Which do you want?
2. Should the client summary keep the "Benchmarks" page with other projects' totals, made anonymous, or drop it?
3. Which fee and contingency do we start with: 15% fee + 10% contingency (Appel), or 12% fee then 10% contingency (Sawpit)?
4. Builders FirstSource and Ace invoices aren't itemized in project invoices. Should their line items still feed the cost book?
   They are our biggest price source.
5. Who should be allowed to accept new prices into the cost book: only you and the office, or field leads with the money
   switch too?
6. Do you have a copy of the estimating repo's rules docs, or of the CostDB folder from Nick's computer? They were never uploaded
   anywhere I can reach.
7. Is the P.O. Box 1084 or 1835?

## 12. DATA-MAP
Proposed rows are in `DATA-MAP.md` §8s, marked **PROPOSED, pending owner OK**. There is also a note on the Anthropic row in §7:
plan images and cost-book excerpts would be sent to the AI provider.
