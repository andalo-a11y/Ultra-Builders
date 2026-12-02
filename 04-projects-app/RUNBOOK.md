# Projects app — automatic update runbook

App: https://claude.ai/artifact/CbGCrJyg6LQGHgRQB3JH6a. It is the only one; never create a second app. Unpaid Bills sheet (read only): https://claude.ai/artifact/VMeh5h9nuMeq6pdD48jhYB.

There are two kinds of run:
- **update**: twice daily. It handles what is new since the last run.
- **audit**: weekly. It re-verifies everything open on every project, so that nothing that slipped through an update stays wrong.

Both follow this file. Read **RULES.md** first; its hard stops apply at every step.

## 0. Setup (every run)

1. `Artifact read` the app URL. Then `Artifact read` with `paths: ["ops/RULES.md","ops/RUNBOOK.md"]`. Read both in full.
2. ArtifactData `get` `ops/state` (collection `ops`, doc `state`). It holds:
   - `lastUpdateAt` / `lastAuditAt`: ISO times of the last successful runs.
   - `checked`: what is already handled, keyed by `<vendor>|<ref>|<amount>`, so nothing is re-reported.
   - `decisions`: Nick's standing answers, e.g. "Prospect 11244 → wait for Prospect".
   - `openQuestions`, `notes`.
   - If the doc is missing, create it with empty values and use a 14-day window.
3. ArtifactData `list` the `projects` collection, and for each project its `invoices`, `draws`, `estimates`, `documents`, `changeOrders`, `closeout`, `review`. Use `out_dir` and read the JSON files. Note each doc's `version`.
4. Unpaid Bills sheet: `Artifact read` its URL, then pull the JSON in `<script type="application/json" id="ap-data">`. Bills with `project` "122 Adams Way" or "40 Mt Wilson Way" (and any future app project) are A/P facts to mirror (§3.4).
5. QuickBooks: `mcp__Intuit_QuickBooks__company_info` first. If a connector needs sign-in, say so in the run log and the notification, do everything else, and invent nothing.
6. Window = from (`lastUpdateAt` − 3 days) to now for an update run. An audit run covers all open items on every project, plus email from the last 45 days.

## 1. Guard

- Keep a list `changes = []`. Each entry: `{project, what (plain words, one line), source (https URL)}`.
- Keep `asked = []` for new review items.
- Never write a record whose `updatedAt` is later than its `autoAt` without checking which fields a person changed (RULES §1.4).
- A record with no `autoAt` yet came from the first load. Treat it as unedited unless `updatedAt` is after 2026-12-02T23:59Z.

## 2. Nick's answers first

For every `review` item (company level and per project) with `status` "accepted" or "ignored" and no `appliedAt`:

- **accepted**: apply `proposed` exactly, using `answerNote` where the item `needsNote` (e.g. the project he typed). Then set `{status:"applied", appliedAt:now}`. Add the decision to `ops/state.decisions` when it is a standing rule ("always", "from now on").
- **ignored**: set `{appliedAt:now}`, and record its key in `ops/state.checked` so it is never raised again.
- If the answer is ambiguous, leave the item open. Add one line to its `detail` saying what is unclear.

## 3. Update run — sweep the sources

### 3.1 Email (Ricky's Gmail, read-only)

Run each query with `after:<window start>` and page through every result:

a. `(invoice OR "payment request" OR "view and pay" OR "balance due" OR "amount due" OR statement OR "pay app" OR "pay application" OR "payment application" OR "application for payment" OR G702 OR G703 OR requisition OR "progress billing")`
b. `has:attachment filename:pdf -from:me`
c. `to:ultra_builders_llc+expenses@assist.intuit.com has:attachment`. Open every attachment in a batch forward.
d. `("change order" OR "CO #" OR docusign OR "completed:" OR signed)`
e. `(draw OR funded OR wire OR "has been funded" OR deposit OR "payment received")`
f. `(permit OR "plan set" OR revision OR "revised plans" OR drawings OR "notice" OR "deficiency" OR "inspection" OR "certificate of occupancy" OR HOA OR DRB)`
f2. **Calendar sweep — run with `includeTrash: true`:** `(inspection OR inspect OR "inspection request" OR "inspection result" OR passed OR failed OR "correction" OR "re-inspect" OR invitation OR "updated invitation" OR canceled OR meeting OR walkthrough OR "site visit" OR delivery OR "ship date" OR ETA OR "lead time" OR "on site" OR "start date" OR hearing OR agenda OR "due by" OR deadline OR "within" days) after:<window start>`, plus `from:(townofmountainvillage.com OR mtnvillage.org OR telluride.gov OR sanmiguelcountyco.gov OR smpa.com)` with `includeTrash: true`. Every dated item for an app project → an event per RULES §4 "Events"; update, don't duplicate.
g. Each project's own terms:
   - **AR-54:** "AR-54" OR "AR54" OR "Lot 54" OR BLD-26-218 OR PLN-26-103 OR Wesson
   - **122 Adams Way:** "122 Adams" OR "AR-56R" OR Hendricks OR BLD-26-132
   - **40 Mt Wilson:** "Mt Wilson" OR "Mount Wilson" OR "Mt. Wilson" OR Oliver-Li OR DEV-2025-10022
   - Add terms for any new project from its record.

Skip Builders First Source and Ace Hardware senders (count them in one line), and EAS Framing. For every other message that may concern an app project:
- Open the thread (`get_thread`) and each relevant attachment (`download_gmail_attachment`; render scanned pages).
- Decide what it is: invoice, pay app, bid, CO, draw, funded notice, payment confirmation, plan set, permit, notice, lien waiver, photo, other.
- Then apply RULES §5:
  - **Invoice or pay app:**
    1. Find the project (RULES §2).
    2. Check for duplicates (RULES §3.9).
    3. Look it up in QuickBooks (`qbo_billpay_get_bills` by vendor, any status) and in payments (`qbo_billpay_get_bill_payments`, memo or amount).
    4. Add or update the invoice with link, payment facts and pay link.
    5. If it is not in QuickBooks and not paid → `issue` ("not in QuickBooks — enter it").
    6. If it is in QuickBooks with a different amount → `conflict`.
  - **Bid, quote or proposal:** add or update the estimate. A revision supersedes the old one.
  - **Draw sent or funded:** create or update the draw and link its listed invoices (subcontractor invoices before the MATERIALS page only).
  - **Change order:** update or create it (approved only if signed). Billed but unsigned, or work done without a CO → `change_order` item.
  - **Payment confirmation:** record the payment on that exact invoice.
  - **Plans, permit or report:** add the document (attach the PDF if it is 15 MB or less), and mark the older revision superseded.
  - **Notice with a date, or a contract with LDs, pay-when-paid, no-damage-for-delay or waiver language:** `deadline` item, rank 0.
  - **Anything about a job not in the app:** a company-level `new_project` item (only once; check `ops/state.checked`).

### 3.2 QuickBooks (read-only)

1. List bills and bill payments created or changed in the window (`qbo_billpay_get_bills` with dates; `qbo_billpay_get_bill_payments` with `date_from`).
2. **Payments:** for each payment whose memo or amount matches an unpaid app invoice, record the payment (RULES §3.12) and apply the paid-but-no-check rule.
3. **New bills:**
   - A memo naming an app project → treat it like an invoice found in email (find the document; if none → `issue` "QuickBooks has <vendor> <ref> $<amt> but no invoice found in email").
   - No project → leave it to the Unpaid Bills run. Do not ask here unless the vendor has billed an app project before; in that case raise an `assign` item.

### 3.3 Unpaid Bills sheet mirror

For each sheet bill whose project maps to an app project:
- **Already in the app (vendor + ref + amount):** copy `status` → `billStatus`, `link` (if the app has none), and `payOnline` / `payLink`. Never copy `due`; the app computes net 30 itself.
- **Not in the app:** add it (the project is Nick's assignment on the sheet), with the sheet's note as the source.
- **In the app as unpaid, but gone from the sheet and paid in QuickBooks or by a confirmation:** record the payment.
- **Gone from the sheet with no payment found:** raise a `remove` / `conflict` item. Never mark it paid without a payment source.

### 3.3b Keep the app's money totals equal to the Unpaid Bills sheet (every run)

The sheet is the record of what is still owed. After 3.3:

1. **Rewrite `ops/apsheet`** with these fields:
   - `asOf`: the sheet's `meta.agingAsOf`, or `meta.snapshot` if that is missing. This is the same date the sheet ages bills by.
   - `sheetUrl`, `syncedAt`.
   - `total`, `overdue` (bills with due < asOf, not retainage), `n`.
   - `byProject{appId:{total, overdue, n}}`.
   - `other{total, overdue, n, projects}` for sheet jobs that are not in the app.

   Project map:
   - 225 N Willow→225-n-willow, 306 N Willow→306-n-willow, 545 W Columbia→545-w-columbia, 110 Cabin→110-lawson-cabin, 150 Fox Farm→150-fox-farm, 103 Granite Ridge→103-granite-ridge, Peaks 546→peaks-546, Peaks 617→peaks-617, 122 Adams Way→122-adams-way.
   - 40 Mt Wilson Way→40-mt-wilson-deck for deck work (e.g. Prospect 11364), otherwise 40-mt-wilson-bathroom.
2. **Every sheet bill on an app job must match exactly one app invoice.** Match by vendor + invoice # (normalised), then vendor + amount, then vendor + open balance. On the match, set:
   - `apOn: <bill id>`, `apAmount: <sheet amount>` (the amount still owed),
   - `apStatus` and `billStatus` = the sheet status,
   - `apDue` = the sheet due date,
   - delete `apOff`.

   A sheet bill with no app invoice → add one (`inv_ap_<bill id>`), with the sheet's link, pay link and note.
3. **Every unpaid app invoice that is NOT on the sheet** → `apOff: true` (not owed), and delete `apOn`. If it later reappears on the sheet, step 2 turns it back on.
4. **Check before writing:** for each app job, the sum of what's owed must equal `byProject[job].total` to the cent, and the app jobs plus `other.total` must equal the sheet total. If not, find the mismatch; never publish a total that doesn't tie.
5. **When a draw funds** (FUNDED/wire email), its bills on the sheet should read BILLED AND FUNDED. When a draw goes out unfunded, its bills should read Billed and not funded.
   - Don't edit the sheet from this run. Raise one company `conflict` item listing the rows; on "Yes" the Daily A/P markup applies it.
   - Only a person in a live session can tell Claude to edit the sheet directly.

### 3.4 Pay links

For every unpaid app invoice without `payLink`, check that vendor's newest email for that invoice (`get_thread`, full content) for a real pay link (RULES §3.11). On an audit run do this for all unpaid invoices; on an update run only for invoices touched in the window.

### 3.5 Deadlines and flags

Also: every inspection event dated before today still `scheduled` → search for its result; none found → `issue` "Inspection on <date> has no result on record". Every phase starting within 21 days with open constraints → `issue` (rank 1) naming the constraints. Every `deadline` event within 7 days → push notification line.

For every project, recompute and raise (once, keyed) any of the following:
- a CO notice due within 7 days or late;
- work done without a signed CO;
- a closeout item past due;
- an estimate's price expired while it is still open;
- a paid sub with no lien waiver (rank 3);
- an owner draw submitted more than 30 days ago and not funded.

## 4. Audit run (weekly) — delegate per project

1. Spawn **one subagent per project in parallel** (Agent tool, general-purpose). Give each one:
   - the project id;
   - the path to its saved JSON;
   - RULES.md;
   - this task: *"Re-verify every invoice that is not fully paid, every draw not funded, every CO not signed and every open estimate against QuickBooks and Ricky's Gmail. Also search the last 45 days of email for anything about this project that is missing from the app (invoices, pay apps, bids, COs, draws, plan revisions, permits, notices). READ-ONLY: do not write to the app, QuickBooks or Gmail. Return JSON: `{updates:[{collection, doc_id, fields, source, what}], adds:[{collection, doc, source, what}], review:[review items per RULES §5], gaps:[...]}`. Every value needs a source; use null for unknowns."*
2. When all return, check their output against RULES:
   - reject any value without a source, or any project they guessed;
   - drop duplicates against the app and `ops/state.checked`.
   Then write the results yourself (§5).
3. The audit also checks totals per project:
   - invoices total vs. the budget categories;
   - draw requested vs. the invoices linked to it;
   - funded vs. the owner payments found.
   Raise a `conflict` for any gap over $1, with both figures and sources.

## 5. Write

1. Batch the writes (≤ 50 per batch, `if_version` pinned).
2. For new review items, use the stable keys from RULES §5. Skip a key that already exists with any status.
3. Write the run log: ArtifactData `set` collection `runs`, doc `<YYYYMMDD>-<am|pm|audit>`, with `{at:now ISO, kind:"update"|"audit", ok:true|false, summary:"<one or two plain sentences>", changes:[...], asked:<count>, problems:[...]}`.
   - If the run failed partway, `ok:false` and say what was not done.
   - Keep the latest 60 run docs; delete older ones.
4. Update `ops/state`:
   - `lastUpdateAt` / `lastAuditAt` = the run start time (only if the run reached this step);
   - add the `checked` keys;
   - update `openQuestions`.

## 6. New project, first load (after Nick says yes)

Do the full scrape that was done by hand for 122 Adams Way and 40 Mt Wilson Deck:
- every email and attachment about the job (plans, permits, deadlines, estimates, contracts, COs, draws, owner payments, vendor invoices);
- QuickBooks bills and payments matched by memo or document.

Load it with the rules above. Put the owner contract terms and lender in the project record, and a "Key Dates & Deadlines" document. Raise every gap as a review item.

## 7. Notify and finish

- **Nothing changed and nothing new to ask:** write the run log only. No notification.
- **Otherwise:** one push notification under 200 characters. Lead with what needs Nick, e.g. "Projects: 2 need your call (Sun Glass amount, new invoice project). 3 payments recorded, 1 pay link added."
- If a connector failed, say which one.
- The final message lists the changes and the asked items, with sources.
