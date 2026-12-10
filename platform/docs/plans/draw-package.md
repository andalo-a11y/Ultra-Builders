# Draw package builder (owner-approved design 2026-12-10)

Builds on "Prepare next draw" (DATA-MAP §8t, `docs/plans/draw-history-map.md`). Data rows: DATA-MAP §8aj. SQL:
`supabase/migrations/0050_draw_package.sql`. Code: `src/hub/drawpackage-core.ts` (rules, unit-tested),
`src/hub/drawpackage.ts` (panel and PDF building, inside `src/hub/drawdraft.ts`).

## What Nicole does
1. **Loan Draws → pick the project → Create draw** (owner, admin, office; hidden on All Projects). The Invoices tab's
   "Prepare next draw" opens the same panel. If an app draft exists, the button reads "Open draw draft".
2. **Checklist** of everything since the last SENT draw (the same rules as §8t), in four blocks: **Overhead** (Bruin /
   landfill, England Fence, Viking Rentals, cleaning, rentals, Operating Expenses / Equipment Rentals sections),
   **Labor** (EAS Framing: our payroll crew, billed as labor, never a sub; Framing / GC Labor section), **Subcontractors**
   (everything else), **Materials** (supplier invoices, grouped by supplier with tick-all, count and total; Montrose
   Millwork is Builders FirstSource, RULES §10). Each row: vendor, #, date, amount, the file to open, warnings (no file,
   not in QuickBooks / QuickBooks not checked, Earlier). "Left off" keeps Add anyway. Untick to leave off.
3. **The draft**: same rows; untick removes (the bill is unchanged), any row can move to another block, ↑ ↓ (or drag)
   reorder within a block. Crew from the time clock, one sheet line per trade.
4. **Billing rates** per project: carpentry, framing, general, trim, cleaning. **No default** (blank = Needs input; the
   labor block can't be built until each trade in use has one). The last sent draw's recorded rates are shown as a hint
   with "Use these". A rate under $40/h shows "below crew pay — check" (not blocked). Crew **pay** rates ($25–40/h,
   owner 2026-12-10) are never read or printed.
5. **Draw package**: materials line label (default "Materials — Draw N"; the sheet has ONE materials line per draw),
   optional summary sheets (billed to date / cost to date per section; Budget vs Actual), loose supporting files (PDF or
   picture) placed after the cover / overhead / labor / subs / at the end, "also one combined PDF", "split materials into
   a second PDF". **Build PDFs** → progress "Adding k of n" → both PDFs saved on the draft, listed with pages, size, who
   and when. Build again replaces them. Nicole downloads and sends them herself.

## Supporting Invoices page order
Cover → (summary sheets) → loose@start → overhead invoices → loose@overhead → FRAMING / GC LABOR divider → LABOR SUPPORT
(owner/admin/office builds only; per-trade line then each person's dated hours) → LABOR - EAS FRAMING divider + EAS
invoices → other labor → loose@labor → subcontractors (sheet order) → loose@subs → (split: second cover) MATERIALS divider
→ each supplier's invoices by date → loose@end.

## Limits
Warn when a PDF is over 20 MB ("Gmail refuses over 25 MB — split materials into a second PDF?"). About 300 pages and
150 MB of input at most (the rest listed on a page). Pictures redrawn as JPEG about 150 dpi. Password-protected or broken
files become a labeled page and a warning. Desktop recommended for big draws.

## Who
Create, rates and Build: owner, admin, office. Field with the money switch: reads the draft, its totals and the sheet PDF;
never LABOR SUPPORT (the supporting / combined PDFs are office-only files, 0050). Field without the switch, guests,
Portals and share links: nothing. Claude never builds, changes or sends a draw (CLAUDE.md Draws rule).

## Needs input
- Billing rates for each project (contract rates; none are assumed).
- Budgets per section, if Nicole wants the summary sheets filled (else they print "Needs input").
