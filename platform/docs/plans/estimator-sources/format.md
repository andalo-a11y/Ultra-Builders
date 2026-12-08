# Ultra Builders estimate format: the three outputs

The owner uploaded three example files on 2026-12-08. The Estimator export must reproduce them exactly. This document describes their
structure only. It contains **no client pricing**. The files themselves are a real client's pricing, so they are **not in git**.
They stay at the upload paths below. Copy them to `estimator-sources/private/` (git-ignored) if a local copy is needed.

| # | File | Upload path (this machine) | What it is | Audience |
|---|---|---|---|---|
| 1 | `Appel_Residence_Estimate_UltraBuilders.xlsx` (3.5 MB, 20 sheets) | `/root/.claude/uploads/87a173c9-0dbe-519a-83a0-6923a4f77b66/5b8d8df6-Appel_Residence_Estimate_UltraBuilders.xlsx` | The working workbook. Everything is formula-driven and it embeds the **entire cost database** | **Internal only** |
| 2 | `Appel_Residence_Estimate_-_Line_Item_Detail.pdf` (71 pp, landscape letter) | `/root/.claude/uploads/87a173c9-0dbe-519a-83a0-6923a4f77b66/1036da75-Appel_Residence_Estimate_-_Line_Item_Detail.pdf` | Print of the **Estimate** sheet, columns A–L (print area `'Estimate'!$A$1:$L$1026`, header row 5 repeated) | Internal (shows our unit costs) |
| 3 | `Appel_Residence_Estimate_-_Client_Summary.pdf` (22 pp, portrait letter, made by LibreOffice Calc) | `/root/.claude/uploads/87a173c9-0dbe-519a-83a0-6923a4f77b66/9b1fa338-Appel_Residence_Estimate_-_Client_Summary.pdf` | Print of Cover, Dashboard, Summary, Benchmarks, REV2 Reconciliation, Alternates & Risk and Exclusions | Client |

**C3 check:** I scanned every cell of the workbook and the text of both PDFs. There are no SSNs, EINs, bank or routing numbers, card
numbers or insurance policy numbers. Regex hits were false positives such as "reinforcing" and "builders risk policy years". The
files do hold the client's entity name, the lot address, the architect, our staff phone numbers, the office address and our
P.O. Box. The workbook also embeds 16,330 vendor invoice lines, with spend by vendor across 52 projects. That is why they are kept
out of git.

They were produced by the Claude Code session "Construction estimate from plan set" (`session_013NHkEW1ozHj8qrfXvy1eA8`), using
the tool chain in its local repo `/home/user/ultrabuilders-estimating`, which was never pushed:
- `tools/compile.py`: package JSON → `estimate.json`
- `tools/build_xlsx.py`: the workbook
- recalc
- `tools/pdf_audit.py` and a layout audit: "LAYOUT AUDIT PASSED: nothing clipped, nothing overlapping"
- QA: "QA PASSED"
- `tools/visuals.py`: charts
- LibreOffice: the PDFs

See `README.md` for what can and cannot be recovered.

---

## 1. Look and feel (every sheet)

- **Row 1:** brand bar. Column A: `=HYPERLINK("https://ultrabuildersllc.com","ULTRA BUILDERS, LLC · ultrabuildersllc.com")`. Far
  right: `=HYPERLINK("tel:+19707291221","Call (970) 729-1221")`.
- **Row 2:** sheet title in caps (e.g. `DETAILED ESTIMATE`, `ESTIMATE SUMMARY`), with "<Project> · <subtitle>" on the right.
- **Row 4:** a one-line plain-English note on how to read the sheet.
- **Row 5:** column headers. The freeze pane sits below the headers (Estimate `E6`, Summary `A7`, Cost Trace `D6`, DB tabs `B5`).
- **Footer on every printed page:** "PAYMENT TERMS: NET 30 · MONTHLY DRAW INVOICES ARE DUE IN FULL EACH MONTH SO SUBCONTRACTORS AND
  SUPPLIERS ARE PAID ON TIME | CHECKS PAYABLE TO: ULTRA BUILDERS, LLC · P.O. BOX … · TELLURIDE, CO 81435 | OFFICE: 220 E COLORADO
  AVE …", followed by "Page N of M".
  - The **P.O. Box differs between sources.** This workbook says 1084. `Sawpit Estimate.xlsx` says 1835. See Needs input.
- **Input convention:** inputs are blue text on a yellow cell (the rates on Summary J6:K10). Everything else is a formula.
- **Number formats:**
  - money: `$#,##0;($#,##0);"–"`
  - unit cost: `$#,##0.00;($#,##0.00);"–"`
  - qty: `#,##0.##;(#,##0.##);"–"`
  - %: `0.0%;(0.0%);"–"`
  - $/SF: `$#,##0.00`
  - zero shows as an en dash
- **Cost-source colour legend** (Cover rows 60–66). Each estimate line is shaded by its source:
  - **DB INVOICE:** an actual Ultra invoice or vendor quote in the cost database (vendor, project and date cited).
  - **DB LEGACY:** the legacy unit-cost book (REV 2 rates).
  - **BENCHMARK:** a comparable Ultra project total or labor rate, scaled (the scaling is shown).
  - **MARKET:** a specified make/model with no database history; current market price.
  - **ALLOWANCE:** not fully designed or not in the plan set.
- **Confidence:**
  - HIGH: measured and matched
  - MEDIUM: scaled or escalated
  - LOW: allowance, or design incomplete
- **Charts:** 24 native Excel charts. Every chart reads live formulas through the **Chart Data** sheet or directly from
  Summary/Estimate.
- **Navigation:** internal hyperlinks everywhere, such as `#'Estimate'!D99` from the Summary division names, and "Trace →" from
  each Estimate line to its Cost Trace row. The Estimate sheet uses outline grouping (`summaryBelow`) so it collapses to division
  subtotals.

## 2. Sheet by sheet

### 2.1 Cover
- **Header:** "PRELIMINARY BID ESTIMATE", then "Construction Estimate", then "<plan set> · Issued <date>", then the office line. A
  hero rendering image follows (2 images on the sheet).
- **Project block:** project name in caps; lot, subdivision, town, county; a one-line description (SF livable, structure, scope
  removed, rendering credit).
- **Three KPI tiles:**
  - TOTAL PROJECT ESTIMATE `=Summary!D38`
  - COST PER LIVABLE SF `=Summary!D40`
  - COST PER GROSS SF `=Summary!D41`
  - Captions: "Hard cost + 10% contingency + 15% fee", the livable SF, and the gross SF incl. garage and mechanical.
- **"The Project"** table: Owner, Architect, Plan set, Livable area (by level), Gross in scope, Pricing basis ("Mid-2027 midpoint
  · 4%/yr escalation"), Excluded.
- **"How the Total Builds Up"** table: Direct construction, Materials tax %, Total hard cost, Contingency %, Contractor's fee %,
  TOTAL ESTIMATE. Each row shows a share of the total and an amount, as formulas into Summary D33–D38.
- **"Inside This Workbook":** 20 tab links with one-line descriptions, split into estimate & analysis tabs and cost database tabs.
- **Reading the Colors:** the legend above.
- **Contact Ultra Builders:** four staff names with tel: links, office, email, office address, mail-checks-to, website, consultation,
  projects, services, field notes, Google reviews.
- **Footer:** payment terms.

### 2.2 Dashboard (8 charts, internal and client)
- **KPI row:** TOTAL PROJECT ESTIMATE, COST PER LIVABLE SF, TOTAL HARD COST, CONTINGENCY + FEE.
- **Charts:**
  - Direct cost by division (bar)
  - Where the money goes (doughnut: direct, tax, contingency, fee)
  - Top 15 line items (bar)
  - Where the prices come from (doughnut by cost source)
  - Cost by trade package (bar P01–P11 + PM)
  - Confidence (doughnut, share of direct cost)
  - Cost per livable SF by division (bar)
  - REV 2 vs this estimate (bar)

### 2.3 Summary (columns A–K; freeze A7)
- **DIVISION SUMMARY (rows 6–29):** `Div | Description | Lines | Total | % of Direct | $ / Livable SF | $ / Gross SF | Material (taxable)`.
  - One row per **CSI MasterFormat division** that has lines: 01, 03, 04, 05, 06, 07, 08, 09, 10, 11, 12, 13, 14, 21, 22, 23, 26,
    27, 28, 31, 32, 33.
  - Description is a hyperlink to that division's subtotal on the Estimate sheet.
  - Lines `=COUNTIFS(Estimate!N:N,"Div 01")`
  - Total `=SUMIFS(Estimate!H:H,Estimate!N:N,"Div 01")`
  - Material `=SUMIFS(... ,Estimate!I:I,"material")`
  - Row 29: DIRECT CONSTRUCTION COST. Row 30 check: `=IF(ABS(D29-Estimate!H1022)<1,"✓ ties","✗ CHECK")`.
- **RATES (inputs), J6:K10:**
  - Materials sales/use tax (0.0315 on Appel)
  - Contingency (0.10)
  - Contractor's fee (0.15)
  - Livable SF
  - Gross SF in scope
- **MARKUPS & TOTAL (rows 33–41):**
  - Direct construction cost `=D29`
  - Materials sales/use tax `=H29*K6` (taxable material × rate)
  - **TOTAL HARD COST** `=D33+D34`
  - Contingency `=D35*K7` (on hard cost)
  - Contractor's fee `=D35*K8` (on hard cost; **not compounded** on contingency)
  - **TOTAL PROJECT ESTIMATE** `=D35+D36+D37`
  - Per livable and per gross SF
- **WHERE THE COST COMES FROM (rows 44–50):** lines, total and % by cost source (DB INVOICE, DB LEGACY, BENCHMARK, MARKET,
  ALLOWANCE), each with its legend text.
- **BY CONFIDENCE (rows 53–55):** HIGH / MED / LOW.
- **NOTES (rows 58–61):**
  - scope removed
  - "Fee and contingency are both applied to total hard cost …"
  - which equipment is market-priced
  - owner-furnished items
- **CONTACT (rows 64–72):** staff, email, website, office, checks payable to, payment terms.
- **Charts (4):** Direct cost by division, Cost source mix, Where the money goes, Confidence.

### 2.4 Estimate (columns A–Q; freeze E6; print A–L landscape)
| Col | Header | Content |
|---|---|---|
| A | Line ID | `P01-001` … `P11-nnn` = trade package + sequence; `PM-nnn` = added at PM review |
| B | CSI Code | 6-digit MasterFormat code, e.g. `01 31 13` |
| C | Category | Cost-book category, e.g. "GC Supervision/PM", "Permits/Fees", "Fuel/Delivery" |
| D | Description of Work | Plain description with the takeoff basis in brackets where useful |
| E | Qty | number |
| F | Unit | EA, LF, SF, SY, CY, MO, WK, HR, LS, MI, PAGE, LOAD, TON … |
| G | Unit Cost | **our cost**, before tax, no markup |
| H | Extended | `=E*G` |
| I | Basis | `material` (taxable at summary) / `sub` (tax-inclusive) / `labor` (UB in-house) / `equipment` / `allowance` |
| J | Cost Source | DB INVOICE / DB LEGACY / BENCHMARK / MARKET / ALLOWANCE (cell colour by source) |
| K | Conf. | high / med / low |
| L | Plan Ref | sheet ids or notes, e.g. `A2.4`, `S-101, S-202`, `C1 note 15`, `—` |
| M | Trace | `=HYPERLINK("#'Cost Trace'!A6","Trace →")` |
| N | Div Key | `Div 01` … (drives every SUMIFS) |
| O | REV2 § | section number in the client's earlier estimate structure (drives REV2 Reconciliation) |
| Q | AT A GLANCE | side panel with 3 charts |

- **Division header rows:** `DIVISION 01` / `GENERAL REQUIREMENTS`.
- **Subtotal rows:**
  - D: "Subtotal — Division 01 · General Requirements"
  - H: `=SUBTOTAL(9,H7:H98)`
  - I: `=COUNT(H7:H98)&" lines"`
- **Grand total row:** "TOTAL DIRECT CONSTRUCTION COST (before tax, contingency & fee)", `=SUBTOTAL(9,H6:H1021)`.
- **Bottom rows:** call/email/website links. Lines are sorted by CSI code within each division.

### 2.5 Cost Trace (columns A–Z; one row per Estimate line; internal)
- **A–H:** Line ID (link back), Div, Description, Qty, Unit, Unit Cost, Extended (all `=Estimate!…`), Cost Source.
- **I:** "How the quantity & price were built" (takeoff math).
- **J:** "Source as carried by the estimator". Format: `Vendor | Project | item text | $price (YYYY-MM) ×esc`.
- **K:** Match Level (VENDOR = the cited vendor's own record; other levels are described in the A4 note).
- **L:** Matched Vendor(s).
- **M–V:** Cost DB record:
  - item, DB Unit, DB Low, DB Median, DB High, DB Latest, DB Last Date, DB # Inv., DB Projects
  - **DB Row** (row in DB Rates)
- **W–X:** 2nd and 3rd DB record.
- **Y:** Estimator note.
- **Z:** package (feeds Chart Data "Cost by trade package").

### 2.6 Quantity Takeoff (A–I; internal)
- Columns: `Line ID (link) | Div | Category | Item | Qty (=Estimate!E) | Unit | Takeoff method / measurement | Plan sheet(s) | Conf.`
- Grouped by division.
- Row 2 names the plan set the quantities were measured from.

### 2.7 Benchmarks (A–H; 1 chart)
- Columns: `Div | Description | <This project> (SUMIFS) | $/livable SF | <comparable project 1..4>` (hyperlinked to
  ultrabuildersllc.com/projects/…).
- Comparable columns are **totals invoiced to date in the cost database by division for other Ultra projects**.

### 2.8 REV2 Reconciliation (A–G; 1 chart)
- Columns: `§ | Section (REV 2 structure) | REV 2 | This Estimate (=SUMIFS(Estimate!H:H,Estimate!O:O,§)) | Variance $ | Variance % | What changed / why`.
- The REV 2 structure is the older Ultra section list (1 Site Prep & Mobilization, 2 Survey & Engineering, 3 Permits & Fees,
  4 Excavation & Foundation …). It matches the 24 divisions in `Sawpit Estimate.xlsx`.

### 2.9 Alternates & Risk (A–G; 2 charts)
- **DEDUCT / ADD ALTERNATES:**
  - Columns: `Alt (D-1…) | Description | Direct cost (=-(Estimate!H…)) | Incl. markups | Lines (line ids) | Notes`.
  - "Incl. markups" `=C*(1+tax*0.85)*(1+contingency+fee)`. The note says "Markup factor uses tax on ~85% material share".
- **RISK REGISTER (not in the total unless noted):** `# | Risk / owner decision | Low (direct) | High (direct) | Carried? | Owner | Comment`.

### 2.10 Assumptions & RFIs (A–H; 1 chart)
- Columns: `Pkg | Trade package | Type (PM NOTE / ASSUMPTION / RFI / GAP) | Item`.
- Side table: counts of assumptions and RFIs per package, by COUNTIFS.

### 2.11 Exclusions (A–C)
- Columns: `Pkg (ALL / P01…) | Trade package | Excluded item`.

### 2.12 PM Adjustments (A–K; 1 chart)
- **LINES REMOVED:** `Line ID | Action (REMOVED) | Div | Item as originally priced | Original $ | Reason | Pkg`.
- **Lines added / repriced** by the PM, plus an impact summary: removed $, added $.

### 2.13 Plan Index (A–G; 1 chart)
- Columns: `PDF Page | Sheet | Title | Scope (In scope / Partial / EXCLUDED)`, plus counts.

### 2.14 Chart Data (A–C)
- Live formulas feeding the charts:
  - Where the money goes
  - Trade package (`SUMIFS('Cost Trace'!G:G,'Cost Trace'!Z:Z,"P01*")` …)
  - Top 15 line items (`=LEFT(Estimate!D…,48)` and `=Estimate!H…`)

### 2.15–2.20 Cost database tabs (internal; a snapshot of the Master Cost Book, REV 14, built 2026-11-18)
- **DB Rates:** 9,451 rows. Columns:
  - `Rate # | Div | Division | Category | Item (normalized) | Unit | Low | Median | High | Latest | Last Date | # Inv. | Vendor(s) | Project(s) | Quality Flag | USED IN THIS ESTIMATE (line IDs)`
  - Orange rows are used in this estimate. Side table: rates per division.
- **DB Invoice Items:** 16,330 rows. Columns:
  - `Row # | Type | Source document | Project | Date | Vendor | Div | Category | Item | Qty | Unit | Unit $ | Extended $ | Tax | Note | Basis of a rate used here`
- **DB Labor:** 368 rows. Columns:
  - `Vendor | Div | Category | Role | # Inv. | Hours | Low $/hr | Median $/hr | High $/hr | Project(s) | Includes equipment`
  - By role only. No worker names.
- **DB Vendors:** 161 rows. Columns: `Vendor | Primary Div | # Lines | Total Spend | First | Last | Categories | Projects`.
- **DB Taxes:** 100 rows. Columns: `Vendor | Tax rate | # Inv. | Project(s)`.
- **DB Sources:** 337 rows. Columns: `File | Project | Draw / Ref | Date | # Lines | Duplicates | # Vendors | Unreadable pages / notes`.

## 3. How the detail rolls up

```
package JSON lines (P01..P11) ──compile──▶ Estimate rows (qty × unit cost = Extended, basis, source, conf, plan ref)
   + PM adjustments (removed / added)              │
                                                   ├─ SUBTOTAL per division  ─▶ Summary DIVISION SUMMARY (SUMIFS on Div Key)
                                                   ├─ SUMIFS on Basis="material" ─▶ taxable material ─▶ × tax rate
                                                   ├─ SUMIFS on Cost Source / Conf. ─▶ source mix, confidence
                                                   ├─ SUMIFS on REV2 § ─▶ REV2 Reconciliation
                                                   └─ Cost Trace Z (package) ─▶ Chart Data ─▶ Dashboard
Direct cost + material tax = HARD COST; contingency % × hard; fee % × hard; TOTAL = hard + contingency + fee
Alternates: direct × (1 + tax×0.85) × (1 + contingency + fee)
```

## 4. What the client sees vs. what stays internal

| Item | Line Item Detail PDF | Client Summary PDF | Workbook (xlsx) |
|---|---|---|---|
| Our unit costs and every line | **yes** | no | yes |
| Vendor names, cost-database records, invoice history, other projects' spend | no (Cost Source category only) | **Benchmarks page: other projects' invoiced totals by division** | yes (DB tabs, Cost Trace) |
| Division totals (direct cost) | subtotals | yes | yes |
| Material tax, contingency **and contractor's fee %/$** | no | **yes** (Cover, Dashboard, Summary) | yes |
| Alternates incl. markups, risk ranges | no | yes | yes |
| Assumptions & RFIs, PM adjustments, Quantity Takeoff, Plan Index | no | no | yes |

**Findings for the owner (the export must not repeat these without a decision):**
1. **The client PDF shows the fee and contingency openly** ("Hard cost + 10% contingency + 15% fee", and the fee in dollars). The
   web app's locked-forever list (DATA-MAP §8r, from 0022) says markup/fee is never shown to clients. Either Appel is a cost-plus
   job where showing the fee is intended, or this is a leak. **Owner decision per estimate:** "show fee" (cost-plus) or "fold fee
   and contingency into the division totals" (fixed price). The default must be **hide**.
2. **The client PDF's Benchmarks pages show other clients' projects** by address, with their invoiced totals by division. That is
   other clients' cost data. The default must be to **leave Benchmarks out of client output**, or anonymise it to "Comparable
   A/B/C, $/SF only".
3. **The Cover's "Inside This Workbook" list in the client PDF advertises the internal tabs** (Cost Trace, DB Rates "9,451 unit
   rates", DB Invoice Items "16,330 invoice & quote lines", DB Vendors). The client version must list only the pages it contains.
4. **The xlsx embeds the whole cost database.** It must never be sent to a client, owner's rep or architect. The export must name
   it `… — INTERNAL.xlsx` and offer it to money people only. A client spreadsheet, if wanted, is a separate build with only the
   client pages and **values, not formulas** (formulas reveal the hidden rates).
5. The **Line Item Detail PDF shows our unit costs**. On a fixed-price job that is "our costs", which the locked list keeps from
   clients. It is internal unless the owner marks the job cost-plus and chooses to share it.

## 5. What the Estimator export must produce

From one takeoff (the tables in migration 0030 plus the cost book), three files:
1. **Internal workbook:** all 20 sheets in the order and column layout above, with live formulas, the same formats and colours,
   and native charts. The DB tabs are filled from the cost book: only rows the company can read, plus the "used here" marks.
2. **Line Item Detail PDF:** the Estimate sheet, columns A–L, landscape letter, header repeated, division subtotals, "N priced
   lines".
3. **Client Summary PDF:** Cover, Dashboard, Summary, (Benchmarks: off by default), (REV2 Reconciliation: only when there is an
   earlier estimate), Alternates & Risk, Exclusions, portrait letter, with the footer. It follows the **client-safe rules** in §4.
   - Fee/contingency are hidden unless the estimate is marked "show markup".
   - There is no vendor, invoice, database or other-project data.

Each output gets a **leak check** before download. Every client-output cell must come from an allow-list of fields. A test fails
if a vendor name, a DB record, a unit cost or the fee % appears in client output when "show markup" is off. Totals must tie:
Summary D29 = Estimate total, and the Cover total = Summary D38.
