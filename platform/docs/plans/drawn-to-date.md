# "Drawn to date" on Budget vs. Actual (owner request 2026-12-21)

> **Flags first**
> - **Draw rules (CLAUDE.md).** This plan only reads draws. Building a draw, changing its amounts and sending it stay with Nicole. Nothing here creates, edits, sends or marks a draw submitted.
> - **Bug found while planning (confirmed in code, not fixed yet):** "Prepare next draw" marks every bill whose file was uploaded on the website as "No invoice file". `hasFile` and `invoiceFiles` in `src/hub/drawdraft-core.ts` (lines 293 and 296) only count attachments with a `url`; website uploads have an `id` only. So the backup PDF would leave those invoices out. This should be fixed before or with this work (section 6).
> - **Waiting on the owner:** OK on the plan and on the DATA-MAP row in section 4 (one optional field on draw records, no new table, no personal data).

## 1. What the owner asked (2026-12-21)

"For the budget versus actual, I need it built out the same way because I need to track… each line item as these invoices come in. The draw is different than this page. The draw is the work that was already done compared to the estimate, so we need to keep it updated both ways."

In plain words: on each budget line, show the estimate, what has been billed to us, what we have paid, and **what we have already drawn from the client or bank**. That way each line shows two gaps: billed but not drawn yet, and drawn ahead of the bills.

## 2. What exists today (facts)

| Piece | Today | Source |
|---|---|---|
| Budget lines | `projects/<id>.categories` `{id, code, name, budget, group, note}`, plus `bankBudget` on AR54 | `src/hub/budgetlink-core.ts` |
| Budget vs. Actual columns | Budget, Committed (accepted proposals), Pending bids, Invoiced, Paid, Remaining | `src/hub/budgetlink.ts` |
| Invoices | Each has a `category` (the budget line) and, once billed, a `drawId` | Hub data |
| Sent draws | `projects/<id>/draws/draw_N` hold only totals: requested, funded, dates, status, files. No per-line split | Hub data; `docs/plans/draw-history-map.md` §2 |
| App-prepared drafts | The draft has `lines[]`, each with `invoiceId`, `amount` and `section` (a budget line id). Nicole's typed lines (PM, insurance, crew labor) also have a section | `src/hub/drawdraft-core.ts` `line()` |
| Linked bills per draw | Good for 225 N Willow (all 24 draws), 150 Fox Farm, Peaks 617, 110 Lawson D7–D9, 545 W Columbia D5–D6. **Missing** for 306 N Willow D1–D23 and Peaks 546 D1–D10 | `draw-history-map.md` §2 |

## 3. How "Drawn" is worked out (proposal)

For each budget line, add up every **sent** draw (status submitted or funded; never a draft) in this order:

1. **The draw has its own lines** (it was prepared in the app and Nicole sent it): use each line's `section` and `amount`. Nicole's typed lines count too.
2. **No lines, but bills are linked** (`drawId`): use each linked bill's `category` and amount.
3. **Neither:** the draw's total goes into one row, **"Drawn, not split by line"**, at the bottom of the table, so the grand total still ties to what was requested. Nicole can split an old draw later (section 4) if she wants it on the lines.

The fee and retainer are shown apart, not on the lines. Lines are hard cost; the footer adds "Fee drawn" and "Retainer credited", taken from the draw totals, so **hard cost drawn + fee + retainer = total requested**. If they don't add up, the table says so instead of forcing it.

**Requested or funded?** Show **Drawn (requested)** by default, with a small "Funded" figure under the total. The owner can change the default.

## 4. Data (needs the owner's OK)

- **No new table.** Drawn is computed when the page opens, from records the Hub already has.
- **One optional field, only for old draws:** `projects/<id>/draws/<id>.lineSplit = [{category, amount}]`. Nicole (or the office) types it from her draw sheet to put an old, unlinked draw on the lines. If present, it wins over rules 2 and 3. It holds no personal data.
- DATA-MAP row to add once approved (§8 Hub records): "draws.lineSplit: per-budget-line amounts of a sent draw, typed by office staff from the draw sheet; C1 business data; same access as the draw (money switch)."
- **Who can see it:** same as today's money columns: owner, admin, office, and field staff only when their money switch is on. Subs and clients never see it.

## 5. What the page shows

New columns on Budget vs. Actual, in this order:

| Budget | Committed | Pending bids | Invoiced | Paid | **Drawn** | Remaining |

- **Drawn**: as worked out in section 3.
- **Flags on a line**, quietly marked, never blocking:
  - **Billed, not drawn yet:** invoiced minus drawn is over $0 and the bills are dated before the last sent draw. These are bills that missed a draw (`draw-history-map.md` already lists some).
  - **Drawn ahead of bills:** drawn is more than invoiced. This is normal for our own labor lines and for deposits, so it's only a note.
  - **Over budget on draws:** drawn is more than the budget.
- **Bank-budget projects (AR54):** the same columns, with the bank's line names and order. Retainage, if any, is shown in the footer.
- **Phone:** Drawn is one of the columns that stays (with Budget, Invoiced and Remaining); the rest fold away, as in the wide-tables fix.
- Clicking a Drawn figure lists the draws and the bills behind it, with links.

## 6. Order of work, once approved

1. **Fix the "No invoice file" bug** in `drawdraft-core.ts`: count id-only website uploads as files, and fetch them for the backup PDF through the same signed-link path the file box uses. Add a test with a website-uploaded bill.
2. Drawn calculation in `budgetlink-core.ts` (pure code, unit tests: each of rules 1–3, the fee/retainer footer, a draft never counting, a cancelled draw never counting).
3. Column, flags and drill-down in `budgetlink.ts`; Spanish words; rehearsal suites `budget`, `budgetlink`, `office-budget`, `draws`, `draw-draft`.
4. Optional `lineSplit` editor on a sent draw (office only), only if the owner wants old draws split.
5. Codex review on the pull request, then deploy when tests pass.

## 7. Questions for the owner

1. Show **Drawn as requested** (what we asked for) or **as funded** (what was paid)? The plan defaults to requested.
2. Should Nicole split old draws onto lines (306 D1–D23, Peaks 546 D1–D10), or is a "Drawn, not split by line" row fine for those?
3. OK to fix the "No invoice file" bug first, as its own small change?
