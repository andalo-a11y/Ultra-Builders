# Draw history map and "Prepare next draw" (owner request 2026-12-09)

> **Flags first**
> - **Rules.** RULES.md §1.8 now lets the app prepare a draft draw for Nicole (owner 12/09, commit `f5b3152`). Building the final draw, changing amounts and sending stay with Nicole. The app never sets a draw to Submitted or Funded.
> - **Late-fee language is on our own draw sheets.** The footer reads "PAYMENT TERMS: DUE IN 7 DAYS" (Peaks 617) or "DUE IN 14 DAYS" (306 N Willow), plus a 3%-per-week late charge. The app does not pre-fill terms. Nicole types or keeps her own.
> - **EAS Framing.** Owner 12/09: EAS invoices are billed to the client on draws as labor, in the **"Framing / GC Labor"** section like the past 225 sheets, together with our crew's time-clock lines. They remain Ultra payroll, never a sub, in A/P and audits. Those rules are unchanged.
> - **Crew hours are office-only.** Owner 12/09: per-person crew lines and hours are seen only by owner, admin and office. They are never stored on the draft (totals only); field staff with the money switch see one "Crew labor (office only)" total and no LABOR SUPPORT page.
> - **Waiting on the owner:** OK on DATA-MAP §8t (new fields on draw and project records, no new table). Not deployed.

Sources: the Gmail threads named below (read only), the Projects artifact export (slug `CbGCrJyg6LQGHgRQB3JH6a`, read only) and the QuickBooks bills list (read only). No bank, loan or check numbers are copied here.

## 1. How a draw looks today (facts, with sources)

| Part | What we send | Source |
|---|---|---|
| Sheet | Our own per-project Excel "Master Invoicing" sheet, printed to PDF. Not an AIA G702/G703 | PDF titles inside the attachments: "Peaks Unit 617_Master Invoicing_0825026.xlsx", "306 N Willow_Ultra Builders_Master Invoicing_082024.xlsx", "Granite Ridge_Phase 2_Master Invoicing_07172026.xlsx", "150 Fox Farm_Master Invoicing_11182025.xlsx", "225NWillow_Master Invoicing_11042024.xlsx" |
| Header | "Ultra Builders, LLC" plus a Client Information block, Scope, and Month / Invoice Date / Invoice Amount. 306 and 225 also carry our address block | Peaks 617 Draw 4 (Gmail thread `1a20a43195cf47ff`, 11/23/2026); 306 Draw 25 (`1a209849174cdc2a`) |
| Table | Columns: Overview of Service, Draw N, Comments. Section headings follow either the 306/225 list (Operating Expenses … Materials, Change Orders) or numbered codes (617/150: 1.00 Soft & Indirect … 19.00 GC Labor/Carpentry) | same |
| Lines | "Vendor MMDDYYYY", one per bill. The sheet is cumulative (every past bill is listed), and only the current draw's lines carry an amount | same |
| Our own lines | PM/Admin (e.g. "5 weeks" $1,750), Liability Insurance $500, GC Labor (hours × rate, e.g. 223 h × $60 = $13,380), General Materials | 306 Draw 25; Peaks 617 Draw 4 |
| Footer | Hard Costs, Contractor's Fee (% of hard costs), Retainer Credited/Requested, Total; then the payment terms and late-fee line | same |
| Fee % seen | 306 12%; Peaks 617 24%; 103 25%; 150 17%; 225 10% "Discounted" (the RULES note says the contract is 12%); 110 Lawson 20% (Hub draw notes) | cover sheets; Hub `drawNotes` |
| Past due | 103 Draw 5 shows "TOTAL DUE $52,071.71 = $18,515.91 current + $33,555.80 past due Draw 4" | `1a20e62b22f2cd6d` (11/24/2026) |
| Backup PDF | Cover page (PROJECT / DRAW # / BILLING DATE / RE: SUPPORTING INVOICES), sub invoices in sheet order, a LABOR SUPPORT page (hours × rate), a MATERIALS divider page, then material tickets | 306 D25, 150 D5 (`1a20a96b04dce83b`) |
| File names | "Ultra Builders_<Project>_Draw <N or words>_<MMDDYYYY>.pdf" and "…_Supporting Invoices_…". 306 puts the draw first; 225 adds "Cost Tracking" and a "Bid Billing Tracker" | attachments of the threads above |
| Email | Subject "<Project> \| <Client> \| Ultra Builders \| Draw <Words> <MMDDYYYY>". Internal "<PROJECT> DRAW FOR REVIEW" first; revisions "R1/R2"; "DISCARD PREVIOUS"; "FUNDED - …" when paid | same; 225 D23 internal only (`1a23f8f47fb7ee8b`, 12/04) |

## 2. Per project: draws, date sent, bills, cutoff, unmatched

"Bills linked" means Hub invoices whose `drawId` points at the draw. The cutoff is the date the last sent (submitted or funded) draw went out. Anything dated after it goes on the next draw.

| Project | Draws in the Hub (date sent) | Last sent → cutoff | Bills linked | Unmatched / gaps |
|---|---|---|---|---|
| 306 N Willow | D1 8/26/2024 … D25 11/23/2026 (D7 has no date) | D25, 11/23/2026 | Only D24 (11 bills) and D25 (23) are linked. D1–D23 have none | **Before cutoff, not on a draw:** Tri River 109897 $40,271.68 (12/01/2025; QB bill $20,135.84), TCM 082026 $20,000 (hold), Snipps 368867365 / 368868133 (duplicates of records already on D25), Silos 200186-1 $500 and ProCare 1450 $3,350 (both also on 225 D23, possible cross-job duplicates). **After cutoff:** Bruin 3013483 $248.24; Telluride Plumbing 03501 $2,625.08 (not in QB) |
| 225 N Willow | D1 11/5/2024 … D22 11/3/2026, D22 R2 11/24/2026, D23 12/04/2026 | D23, 12/04/2026 | All 24 draws linked (337 invoices) | Hub marks D23 submitted, but only an internal "for review" email exists. The D23 cover lists TCM 111926 $27,815.47, which is not linked in the Hub. EAS lines appear on the D23 cover ($7,226.50, $6,699, $4,312) and on D21/D22 R2. **Before cutoff, not on a draw:** Crossfire 314 (hold), Aplin Pay App #4 $15,000 (othersub), Service Professionals 013 / blank / 00014 / 00015, Big Mountain Fire 1320 $810, Baja INV089 $495. **After:** Pro Services 6766 $1,045 |
| Peaks 617 | D1 8/26, D2 9/16, D3 10/29, D4 11/23/2026 | D4, 11/23/2026 | D1–D4 (1, 1, 2, 1) | Top Notch 2026-617 #1 $15,675 was billed separately on Ultra invoice 1093 |
| Peaks 546 | D1 11/18/2025 … D12 11/23/2026 | D12, 11/23/2026 | Only D11 (7) and D12 (3) | ProCare 1435 $1,400 not on a draw. TCM 093026 $3,800 is in QB twice (bills 11980 and 11970) |
| 150 Fox Farm | Phase 1 Draw One–Five (11/18/2025–7/14/2026); Phases 2-4 Draw One–Five (7/15–11/23/2026) | Phases 2-4 Draw Five, 11/23/2026 | Draw Four (6), Draw Five (3) | None unlinked |
| 103 Granite Ridge | Phase One D1–2; Phase Two D1–5; "Carpet Material Invoice #1098" (8/24) and "Carpet Final Invoice #1099" (11/11) are kept as draws | Phase Two - Draw Five, 11/24/2026 | D3 (1), D4 (2), D5 (2) | West Co #317 $1,986.78 in the Hub vs $1,986.87 on the cover (not linked to D5). Orchard Installs $9,943 is not on a draw. Pro Services 6610 is on hold. **After:** Abbey CG26A214 $2,219.68 |
| 110 Lawson Cabin | Retainer 10/7/2025; D1 2/11 … D9 11/23/2026 | D9, 11/23/2026 | D7 (1), D8 (17), D9 (7) | Snipps 369876439 $12,946.46 (8/18; QB dated 12/04) is not on a draw. **After:** Pro Services 6746 $1,609, Viking 309382 / 309444 $108.97 each, Bruin 3013482 $1,934.56, Outwest 497235 $975.07, Pro Services 6765 $5,869.50 |
| 545 W Columbia | Retainer 4/28; D1 6/22 … D6 11/23/2026 | D6, 11/23/2026 | D5 (10), D6 (2) | Snipps 369237882 $37,500 on hold, possible duplicate. Hub Par 30415 is $8,933.70 vs $4,678.70 in QB |
| 122 Adams Way | D1 11/03/2026 | D1, 11/03/2026 | D1 (5) | TMV permit $135,578.37 was re-billed on an Ultra invoice. Black Canyon Engineers $6,250 is owner-direct |
| 40 Mt Wilson bathroom | D1 12/22/2025 … D11 10/26/2026 | D11, 10/26/2026 | D1–D10 linked; D11 has no bills | — |
| 40 Mt Wilson deck | none | no draw yet | — | Prospect Steel 11364 $14,030.77 and 11367 $344.03 |
| AR54 | none | no draw yet | — | 14 paid soft-cost bills |

Cross-checks against the cover sheets:
- Black Canyon #810 / #811 / #919 have Hub invoice date 2026-03-19, while the covers say 11/21 and 11/13. Wrong dates move bills across the cutoff.
- Our own lines (GC labor, PM, insurance, general materials) are not Hub invoices. The draft has "Add a line you enter" for them, with the amounts typed by Nicole.
- QuickBooks bills dated after 11/15 that have no Hub record: Dynamic Fire 20938 $728.50, T S Landfill 3031393 $150, West Co #323 $807.35 (12/03), Telluride Rocks Works $8,110 ("Lake Fork Inv"), Rocky Mountain Finishes (small amounts). They will not appear on a draft until they are in the Hub.

## 3. What was built (not deployed)

- **Button.** "Prepare next draw" sits in the project's Invoices section (`src/hub/drawdraft.ts`, rules in `src/hub/drawdraft-core.ts`). The route adds it only for staff who can handle money.
- **Bills.**
  - The cutoff is the last submitted/funded draw's date sent. Bills dated after it, not on any draw, go on the draft. Earlier never-billed bills come along marked **Earlier**.
  - Left off, with the reason shown: statement vendors (Builders FirstSource, Ace), our own company, owner-direct, retainage, hold, personal, other-sub, possible duplicates of a bill on a sent draw, bills listed twice, and bills already on another draft.
- **EAS Framing (owner 12/09).** Their invoices are lines on the draw in the **"Framing / GC Labor"** section (a project category named "GC Labor" or "Framing / GC Labor" is used as that section; the standard list's "GC Labor" is now "Framing / GC Labor"). In the supporting-invoices PDF the section starts with a "FRAMING / GC LABOR" divider, then the LABOR SUPPORT page, then a "LABOR - EAS FRAMING" divider and their invoice pages.
- **Our crew's labor (owner 12/09).**
  - Hours come from the time clock: approved shifts on **this project** (`project_ref`) from the day after the cutoff through the billing date. One line per person for the whole period, in "Framing / GC Labor".
  - One line per person: hours × the project's hourly rate for the trade Nicole picks for that person. Company defaults are framing $40, general $50 and trim $60 (owner-confirmed). Each project can change them in the panel, and the trade picked for a person is remembered for the project.
  - No trade picked means no amount and a **Needs input** item. Unapproved shifts are listed under Needs input and left out until they are approved in Time review.
  - Only owner, admin and office can load the hours (`/api/hub/draw-labor`, 403 for anyone else). The backup PDF gets a **LABOR SUPPORT** page listing every time entry (date, hours, work type) and the hours × rate total per person.
  - **Office-only (owner 12/09).** Per-person lines are fetched live for owner/admin/office and never written to the draft. The draft keeps only `laborTotal`, `laborHours`, `laborPeople` and `laborOpen`. Field staff with the money switch see a single "Crew labor (office only)" line with the total, cannot change trades or rates, and get no LABOR SUPPORT page.
- **Fee % (owner 12/09).** The project's fee %, else the company default 12%. Changing it in the panel saves it on the project, so the next draft reuses it. "Only this draw" makes a one-off, like 225's 10%. The panel always shows which % is used and where it comes from.
- **Cumulative sheet (owner 12/09).** The Excel and PDF sheet lists every earlier draw's lines (bills on sent draws, and the lines of earlier app drafts that went out), marked with their draw in Comments. Only this draw's lines carry amounts. Earlier lines with no known section are grouped under "Earlier draws (section not set)". A checkbox turns this off.
- **Languages.** The panel is in English and Spanish, following the person's language. The sheet and backup PDF stay in English because they go to the client.
- **Storage.** The draft is a normal draw record with status `draft` (no new table), labelled "Draft — for Nicole". Its bills are linked to it.
- **What Nicole can do.** Remove or add bills, add her own lines (PM, insurance, materials), set sections, and download the sheet (Excel or PDF) and the supporting-invoices PDF. She can then mark it **Ready** (status stays Draft) or delete it, which unlinks the bills.
- **What the app never does:** set Submitted or Funded, or send email.

## 4. Needs input / owner questions

1. OK on DATA-MAP §8t: new fields on draw records, `drawSettings` on the project record, crew hours read from the time clock, no new table.
2. ~~Per-person crew hours for field staff with the money switch~~ — answered 12/09: office only (built, enforced server-side).
3. ~~One line per person or per week~~ — answered 12/09: one line per person, per project, for the whole draw period (built).
4. ~~EAS section name~~ — answered 12/09: "Framing / GC Labor", with crew lines in the same section (built).
5. Earlier draws' bills with no section show under "Earlier draws (section not set)" on the cumulative sheet. Should someone set categories on old invoices (306 D1–D23 have no linked bills at all)?
6. 103's "Carpet … Invoice" records are kept as draws. If one is ever the latest sent, it becomes the cutoff. Should they move out of Loan Draws?
7. Hub data to fix before relying on cutoffs:
   - 225 D23 is marked submitted with only an internal email;
   - the unlinked bills listed above;
   - the Black Canyon dates;
   - the Par 30415 amount;
   - the TCM 093026 QB duplicate.
