# Estimating rules recovered from the owner's sessions

These are the rules the Estimator must follow. I rewrote them without client names, addresses or prices. The only verbatim
original is the Lot 69 master prompt. It is kept, git-ignored, at `private/josefa-PACKAGE_PROMPT.md`. Every rule below cites the
place it came from.

**Sources**
- **[MP]** The "MASTER ESTIMATING PROMPT" written on 2026-12-08 for the Lot 69 estimate. Recovered verbatim from the transcript of
  `session_013NHkEW1ozHj8qrfXvy1eA8`, as the Write tool call to `projects/josefa-lot69/PACKAGE_PROMPT.md`. It was adapted from the
  Appel `PACKAGE_PROMPT.md`.
- **[CS]** That session's compaction summary, written 2026-12-08 00:38 UTC. It describes the workflow, pricing rules and gates of
  the local repo `ultrabuilders-estimating`: CLAUDE.md, docs/01–06, tools/.
- **[SAW]** Google Drive "Sawpit Estimate.xlsx", Basis of Estimate tab. This is the older 24-division format.
- **[CDB]** The CostDB session `session_013NHkEXp1eQLTbTyfJSa83U`, from `export_web.py` and `privacy.py`. It quotes "Intake
  Rules §10".
- **[FMT]** `format.md` in this folder: the Appel workbook and its PDFs.
- **Repo `CLAUDE.md`** for Ultra Builders. Its standing rules apply on top of all of the above.

## A. Workflow (one estimate) [CS]
1. **Scaffold the project.** `tools/new_project.py <id> "<name>" <plan pdf>` renders pages to `img/p-NN.png` at 100 dpi and puts
   the text in `work/plans.txt`.
2. **Write the sheet map and areas** (livable and gross, by level) into `project.json`.
3. **Write `PACKAGE_PROMPT.md`** from the previous project's prompt (docs/03 template).
4. **Run 11 trade-package agents in parallel**, P01–P11. Each writes `est/P??.json`. The packages are:

   | Package | Divisions |
   |---|---|
   | P01 General Conditions | Div 01 |
   | P02 Sitework & Utilities | 31/32/33 |
   | P03 Concrete | 03 |
   | P04 Structural & Misc Steel | 05, incl. Corten and glass guardrail |
   | P05 Framing | 06 |
   | P06 Envelope & Masonry | 04/07 |
   | P07 Windows & Doors | 08, incl. shower glass and mirrors |
   | P08 Interiors & Finishes | 09/10/11/12, appliances, fireplace, sauna, hot-tub unit |
   | P09 Plumbing & Fire | 21/22 |
   | P10 HVAC & Hydronics | 23, incl. snowmelt |
   | P11 Electrical & AV | 26/27/28 |

   [MP "Package scopes"]
5. **Senior PM review.** It writes `est/pm_adjustments.json`: duplicates removed between packages, missing items added (docs/06
   checklist). These become the PM Adjustments sheet and `PM-nnn` lines.
6. **Finish `project.json`.** Add rates (tax, contingency, fee), alternates, risks, exclusions, the sheet map and a hero image from
   a rendering.
7. **Run `tools/build.sh`:** compile → xlsx → recalc → layout audit → QA → PDF. It **must end with "QA PASSED" and "LAYOUT AUDIT
   PASSED"**. Then look at the Cover and Dashboard renders.
8. **Deliver** the xlsx, the Client Summary PDF and the Line Item Detail PDF.
9. **Add lessons** to `docs/02_ESTIMATING_STANDARDS.md` and commit.

## B. Quantities [MP, SAW]
- **Real takeoffs only.** Quantify from the drawings with dimensions shown, not guesses. Write the math in `takeoff`, for example
  "uphill wall 118 LF × 11' × 0.833' / 27 = 40.0 CY × 1.05". [MP Pricing rules 6, output schema]
- **Count individually wherever legible:** fixtures, devices, doors and windows. [MP 6]
- **Calibrate the scale from the graphic scale bar** and known area tags, not from the printed "1/8" = 1'-0"" label. Half-size
  prints make that label wrong. State the scale used. [MP "SD-level estimating" 1]
- **Every line carries a plan reference:** a sheet id or a page and section. [FMT column L; SAW "Every line carries a source note"]
- **Engineering-dependent scope** (structure, MEP, civil, geotech when those sheets are missing) is priced as **quantified
  allowances on stated assumptions**, with confidence "low", and each one is listed under RFIs/gaps. [MP 4]
- **Missing specs:** use the company's own reference spec books for spec level and say which one. Use the matching package of the
  closest comparable estimate as a **completeness checklist** and a unit-cost cross-check. **Never copy its quantities.**
  [MP 2–3]

## C. Pricing [MP, CS, SAW]
1. **Every priced line cites the cost book.** The source string format is `Vendor | Project | item text | $price (YYYY-MM) ×esc`,
   or `LEGACY REV2 …`.
   - If nothing fits, use the closest analog, scaled with stated logic. The source starts `BENCHMARK - `.
   - Only if there is truly no analog, use `ALLOWANCE - ` (or `MARKET ALLOWANCE - ` for a named product).
   - These map to the Cost Source column: DB INVOICE / DB LEGACY / BENCHMARK / MARKET / ALLOWANCE. [MP Pricing 1; FMT]
2. **Sweep every cost-book category** in the package's divisions ("use every single line item"). This catches delivery and fuel
   surcharges, equipment rental, dumpsters, temporary heat, hoisting, protection, cleaning, consumables, fasteners, adhesives,
   sealants, and punch/warranty. List the categories swept. [MP 2]
3. **Prefer the median of recent observations.** Use the latest price when it is clearly current. Escalate older data at
   **4%/yr to the construction midpoint** and state the factor. [MP 3; CS]
4. **Basis:**
   - `material`: before sales tax. Tax is applied once, at summary, on material only.
   - `sub`: installed, tax-inclusive.
   - `labor`: UB in-house labor at cost-book labor rates.
   - `equipment`
   - `allowance`

   [MP 4]
5. **Mountain and high-end factors are explicit lines, not hidden:** altitude, winter conditions, hoisting, crane days, long haul.
   [MP 5]
6. **No GC fee, contingency, insurance or bond on lines.** The PM applies those at summary. P01 is the exception: it prices
   general conditions, supervision, builders risk and permits. [MP 7]
7. **Markups:**
   - **Appel/Lot 69:** contingency 10% and fee 15%, both × total hard cost, not compounded. Hard cost = direct + material tax.
     [FMT Summary rows 33–38; CS]
   - **Sawpit (older template):** hard costs → + fee (template default **12%**; 18% on that job by client direction) →
     + contingency 10%, with a retainer credit line. [SAW]
   - The two sources **disagree on the default fee and on the order**. See Needs input in `../estimator.md`.
8. **Tax rate** comes from the cost book's observed rates for that town or subdivision. Appel used 3.15%. [CS; FMT DB Taxes]

## D. Output rules [FMT, SAW]
- Use the workbook and the two PDFs exactly as in `format.md`.
- Key sections every estimate carries: KEY CORRECTIONS (vs an earlier estimate), ALLOWANCES (LS / assumption-based, "verify with
  quotes"), EXCLUSIONS, owner-furnished items, and **"ITEMS A HUMAN ESTIMATOR MUST VERIFY (priority order)"**. [SAW Basis of
  Estimate] In the Appel format these are the Assumptions & RFIs, Exclusions and Alternates & Risk sheets.

## E. Cost-book intake and privacy [CDB, repo CLAUDE.md]
- **Labor is stored by role and rate only.** Individual workers' names and per-person hours are **never stored**. `privacy.py`
  scrubs crew names and per-worker hour listings. If a name is found next to hours, the row is **refused for review** instead of
  being stored. [CDB privacy.py docstring]
  - The original scrub list contains real worker names. It is not copied here. The Estimator must use the same rule: names never
    stored, a row with a name and hours is refused for review.
- **The internal cost book page** shows vendors. It **never shows vendor invoice/document numbers or worker names**. [CDB
  export_web.py docstring]
- **Client-facing ("Intake Rules §10"):** no vendor names, no client addresses, and **trade ranges only when 2+ subs back them**.
  [CDB export_web.py docstring] The full Intake Rules document lives only in the CostDB repo on the owner's computer (see
  README).
- **EAS Framing is Ultra payroll.** Its rows are our own crew, never a sub, and need no lien waiver. [repo CLAUDE.md]
  - The legacy cost book has EAS Framing labor rows (e.g. framing $/SF). These are priced as `labor`, own crew.
- **Builders FirstSource / Alpine Lumber and Ace Hardware** are never itemised in a project's invoice list (04-projects-app
  RULES.md §3). They are, however, the largest price source in the cost book (7,019 lines). The cost book must still ingest
  their line items. See owner question 2 in `../estimator.md`.

## F. Quality gates [CS]
- **Totals tie:** Summary direct = Estimate total ("✓ ties"). Cover = Summary.
- No clipped or overlapping cells in the PDFs (layout audit).
- QA passes: every line has a source, a basis, a confidence and a plan reference. There are no duplicate line ids.
- PM review was done and logged.
- The SD-set lesson is recorded in docs/02 (e.g. "with no schedules, MEP, structural or civil sheets, give every package (a) the
  matching …"). The text past that point was cut off in the transcript.
