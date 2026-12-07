# Playbook 1 research — how Ultra's "Unpaid Bills" system actually works (deep dive)

Research only, read-only. Compiled 2026-12-07 from the unpaid-bills sheet artifact (VMeh5h9nuMeq6pdD48jhYB, live
version 1796575087-4157) and the two scheduled tasks that drive it. Nothing was published, edited, fired or written
anywhere except this file. Personal data (emails, phone numbers, bank data, pay-link URLs, intake address) is left out
on purpose; vendor/project names and dollar figures appear only where they illustrate a rule.

**Sources read in full** (cited below by short name + section heading):

| Short name | What it is |
|---|---|
| MANUAL | `ops/MANUAL.md` — "Subcontractor Payables Manual", compiled 2026-11-16 (divisions 00–11) |
| RUNBOOK | `ops/RUNBOOK.md` — titled "Weekly A/P update — runbook" (it runs daily); newer than MANUAL and overrides it |
| KS | `ops/KNOWN-STATE.md` — volatile facts, a dated log from 11/16 to 12/06 (548 lines) |
| apsheet | `tools/apsheet.py` — extract / build / pdfs / markup |
| aphistory | `tools/aphistory.py` — the "Every bill + check #s" PDF |
| render | `tools/render.cjs` — Playwright renderer + tie checker |
| template | `tools/template.html` — page template with a `/*DATA*/` slot |
| page | `index.html` — the live page, data block `ap-data`, the markup form |
| config / bills / payments / confirmations | `history/*.json` |
| DB | artifact database, collection `markup` (21 docs, 20261117 … 20261206) |
| T-daily | scheduled task "Daily A/P update" (trig_0192bPVDSgvU4sLDZrpWcw99) |
| T-apply | scheduled task "Apply A/P markup" (trig_01W53DtEjvx3mZVbdNAyXg5E) |
| PLAN | `platform/docs/adr/plan-playbooks.md` (the draft being checked) |

Precedence as the system itself defines it (T-daily step 3): **RUNBOOK's newer rules override older MANUAL wording;
MANUAL's hard stops still apply.** KNOWN-STATE's "Who goes on the sheet" wins over MANUAL's exclusion table
(MANUAL §05 "Overridden by Nick, 11/21").

---

## 1. What the system produces, and for whom

### 1.1 People and roles (as the sources state them)

| Who | Role in this system | Source |
|---|---|---|
| **Nick** (owner) | Makes **every judgement call**: billing status, project assignment, what gets removed, snapshot date, statement totals, new projects, new statuses. Reads the PDFs and fills in the markup form. Pays online himself in several cases ("Nick paid it online", BFS bucket paid 12/02). | MANUAL §01 "Who"; KS 11/24 late, 12/02 BFS |
| **Ricky** | Receives vendor invoices; forwards them to the QuickBooks bill-intake address. **The Gmail connector authenticates as Ricky** — "Ricky's mailbox" is the only mailbox read. Ricky also replies to vendors about holds. | MANUAL §01, §06 |
| **Nicole** (PM) | Relays invoices to Ricky; prepares and sends client draws. Her relays are what most often fall through intake. | MANUAL §01, §06 "Established" |
| **Wayne** | Forwards some vendor invoices (Prospect Steel) to Ricky/Nick/Nicole. | KS 11/30 run, 12/05 run |
| **Andalo** | The Claude account that created both scheduled tasks (trigger `creator.display_name`). The sources say nothing about Andalo paying bills. | T-daily, T-apply metadata |
| **"admin"** | A live-session user who re-set statuses from draws (12/02) and to whom Nicole sends "FUNDED" notices; Black Canyon bills the admin mailbox, not Ricky's. | KS 12/02 evening; MANUAL §06 |
| "everyone in Ultra Builders" | Audience of the Every-bill + check # PDF ("print it off at a moment's notice and it is correct"). | RUNBOOK "Every bill + check #s" |

> Note for PLAN: PLAN's table says "Andalo pays; Nick decides". The sources only support "Nick decides"; who pays is not
> stated anywhere (Nick is recorded paying online himself). Treat "who pays" as **Needs input**.

### 1.2 The sheet (the web page) — system of record for project, status, notes, links

One dataset (`<script type="application/json" id="ap-data">`) rendered as **two views** (page; MANUAL §07):

* **By Subcontractor** (`#by-subcontractor`): group = vendor; first column = project. Title "Accounts Payable — Unpaid
  Subcontractor Bills".
* **By Project Address** (`#by-project`): group = project; first column = vendor. Title "Accounts Payable — Unpaid
  Bills by Project". Each project group may show a **draw tag** (`meta.projectTags`, e.g. "DRAW 22 SENT 11/02/26") and a
  **group note** (`meta.projectNotes`; if it starts with "Draw" / "Phase N Draw" its first sentence is bolded).
* Subtitle (both): "`<company>` · Snapshot as of `<snapshot>` · N subcontractors|projects · N bills" (synthetic buckets
  are not counted as projects).
* Columns in each group table, in order: **Project|Vendor · Invoiced · Due · Invoice # (click) · Aging · Amount ·
  Billing status**. Eight columns in MANUAL's wording (first cell carries name + NEW badge + note). No new column may be
  added (MANUAL §07 "Links go on the invoice number").
* Row extras: red **NEW** badge (`isNew`), grey note under the name, an amber **"Pay online ↗"** chip under the invoice
  number when `payOnline` (href = `payLink`, falling back to `link`).
* **Aging** cell: "Retainage" if retainage/no due date; else days past due measured from `meta.agingAsOf || meta.snapshot`
  (NOT today) → "Nd past" (red) or "Current".
* **Group order**: by group total descending; the two synthetic buckets pinned last in the order "— multiple projects
  (monthly statement)", then "— project not assigned". **Row order inside a group**: by status rank, then `sOrder`
  (vendor view) / `pOrder` (project view). Status rows must be contiguous, never interleaved (MANUAL §03).
* Group header shows the group total recomputed from its own rows; group gets a NEW tag if listed in `meta.newGroups`.
* **Stats strip**: Total owed · Overdue · Current · Bills.
* **TOTAL line** "TOTAL — Unpaid Subcontractor Bills" sits outside both view containers (MANUAL §07 — nesting it
  inside the second view made the first lose its grand total).
* **Methodology footer** (generated): Reconciliation (both views carry the same N bills and tie to $X: overdue / current);
  Status mix (count + $ per status); How to read it (`meta.howToRead`); Invoice links (N of M linked, and every unlinked
  row named "ref — vendor, $"); Payable online (count + $ of rows with a seen pay option).
* **Search box**: filters rows on vendor, project, ref, note, noteDetail, status label; hides empty groups.
* **PDF bar** (`meta.pdfs`, `meta.pdfsDate` "Updated MM/DD/YYYY"): buttons open each PDF in an in-page pdf.js viewer.
  Markup PDF button styled amber (`kind: "markup"`).
* **Markup panel** "Mark Up Today's List — <run_date>" (see §6). Shown only if `meta.markup` has at least one new or gone
  item; hidden in print.
* Print CSS hides controls, PDF bar, viewer and markup panel.

Status vocabulary and colours (page `STATUS`, apsheet `STATUSES`):

| key | label | rank (page) | colour |
|---|---|---|---|
| paid | BILLED AND FUNDED | 0 | green bold |
| open | Billed and not funded | 1 | blue |
| draw | Draw for Review | 2 | red bold |
| unbilled | Unbilled | 3 | amber |
| personal | PERSONAL | 4 | muted bold |
| hold | HOLDING | 5 | purple bold |
| othersub | Paid by other sub | 6 | muted italic |
| done | Paid | 7 | faint |

(MANUAL §03's table predates `othersub` and gives `done` rank 6 — stale.) **A status describes the client side (have we
billed the owner, has the owner funded it), not whether the sub has been paid.** "A bill marked BILLED AND FUNDED is
still owed." (MANUAL §03)

### 1.3 The PDFs

| PDF (published path) | Built by | Content / grouping / totals | Who reads it |
|---|---|---|---|
| `pdf/Unpaid_Bills_by_Subcontractor.pdf` (built as `Ultra_Builders__Unpaid_Bills_by_Subcontractor_<YYYYMMDD>.pdf`) | `apsheet.py pdfs` | The page rendered at `#by-subcontractor`, Letter portrait, scale 0.8, footer "`<company>` — snapshot `<date>` — net 30 from invoiced date" + page N / total. Same columns/totals/footer as the page view. | Nick; anyone he sends it to |
| `pdf/Unpaid_Bills_by_Project.pdf` | same | `#by-project` view | same |
| `pdf/AP_Markup.pdf` (built as `Ultra_Builders__AP_Markup_<YYYYMMDD>.pdf`) | `apsheet.py markup` | Landscape, no footer. H1 "A/P markup — <run_date>". Instruction box. Sections in order: **New bills — fill in project and status** (count · $ total; columns Vendor+why · Invoice # (linked) · Invoiced · Due (net 30) · Amount · Project (blank, with "Invoice says: <hint>") · Billing status tick-boxes [BILLED AND FUNDED, Billed and not funded, Draw for Review, Unbilled, HOLDING, Paid by other sub, Ignore — don't add] · Notes (blank)); **No longer open in QuickBooks — confirm** (Vendor · Invoice # · Project · Amount · What I found · Your call [Paid — remove / Voided — remove / Keep on sheet / Ignore]); **QuickBooks "For review" queue — not yet created as bills** (status text, optional screenshot, table Vendor · Bill # · Date · Category · Due · Amount · Your call [Create bill + add to sheet / Ignore]); **Changed on rows already on the sheet** (bullets); **Needs you in QuickBooks** (notes bullets). Refuses to build if every section is empty. | Nick (paper fallback for the on-sheet form) |
| `pdf/Every_Bill_in_QuickBooks.pdf` (label "Every bill + check #s (NN pp)") | `aphistory.py` | Every QuickBooks bill, paid and unpaid, **minus `exclude_vendors`** (BFS, Ace, Alpine Lumber). Grouped by vendor A–Z, oldest first. Per vendor header: "N bills · billed $ · still owed $". Columns: Bill date · Invoice # · Amount · Still owed · Status · Paid by · Paid on. Summary strip: bills, vendors, total billed, still owed, paid bills matched, "paid since 2025 with NO payment found", "still open in QuickBooks but a confirmation email shows paid online". Red flags for future-dated bills. Then a **Check register** (new page): every non-voided payment > $0, checks in number order first, then online/other by date; columns Check # / how · Date · Vendor · Amount · Bills paid (matched refs, or the memo). Footer "… every bill with check numbers — pulled MM/DD/YYYY". 34 pp at 981 bills. | Everyone at Ultra; Nick works bank statements from the register |
| `pdf/Email_Invoice_Check_since_0801.pdf` (18 pp) | one-off backfill 11/23 | 833 distinct invoices/pay apps/statements found in 4,091 attachments 8/1–11/23, each checked against QuickBooks | Nick (historical) |

"Paid by" vocabulary (aphistory `how()`): `Check #NNNN` (ref is 3–6 digits) · `Online` (ref contains "online") ·
`Check NOT printed yet` (ref "To print") · `No check # ("<ref>")` / `No check #` · suffix "(one check, several bills)" /
"(several bills)" · suffix `*` = matched by amount, not by invoice # ("double-check against the bank statement") ·
`Online (confirmation email)` · `Paid online (confirmation email) — still OPEN in QuickBooks` · `Paid before 2025 — no
payment record` · `Paid — NO payment found`.

### 1.4 Notifications and chat output

* **One push notification per run that found something**, leading with what needs Nick ("3 new bills $41,210 need
  projects; 2 gone bills to confirm") (RUNBOOK Deliver step 5). Apply run: "Sheet updated: N bills added, M removed —
  total $X." (T-apply step 7). Fold-in in RUNBOOK also names new total, overdue and pay-online total.
* **Nothing-changed day: no publish of the sheet, no build, no notification** — one line in the session (MANUAL §04
  "Nothing-changed runs"; RUNBOOK "Deliver"). Exception added later: the Every-bill PDF and `history/*.json` **are still
  rebuilt and published every run**, silently (RUNBOOK "Every bill + check #s"; T-daily last paragraph).
* The narrow exemption does **not** apply when the diff found something ineligible that still needs Nick in QuickBooks —
  those runs notify (MANUAL §04).
* PDFs are also sent into the chat (SendUserFile). A copy to Nick's Downloads folder is a bonus; if his computer is
  unreachable, say so in one line and move on; never retry repeatedly or skip the notification (MANUAL §08 "Delivery").
* If a connector needs sign-in, say so in the push notification and do what you can (T-daily).
* Write-up (Phase E): two or three lines plus numbers; **always state both views tie**; list pay links added; state
  attachment counts (found / opened / invoices / matched to QB / not in QB / mismatched); "Every-bill PDF updated through
  MM/DD: N new payments (check #s …), N online confirmations".
* Notes must be "short and plain — a sentence or two a child could follow" (T-daily).

---

## 2. Data model

### 2.1 Bill (one row on the sheet; `ap-data.bills[]`)

| Field | Type / allowed values | Meaning / rule | Source |
|---|---|---|---|
| `id` | `bNNN`, unique | Next id = max+1. Never reused. | apsheet validate; RUNBOOK Phase D |
| `vendor` | string, required | Vendor display name as on the sheet (not necessarily QB's name, e.g. "Service Professionals"). | apsheet |
| `project` | must be in `PROJECTS` (apsheet) = `meta.projectList` | Validation refuses unknown projects ("never invent one"). Includes the 2 synthetic buckets. | apsheet validate |
| `invoiced` | ISO date | Invoice date (from document; TCM's MMDDYY refs give the date). | MANUAL §01 quirks |
| `due` | ISO date or null | **invoiced + 30**, always, regardless of the invoice/QB terms, unless Nick says otherwise (e.g. three Black Canyon bills due 12/12 by Nick's call). Null only with `retainage: true`. | MANUAL §02.1–2; howToRead |
| `retainage` | bool | No due date; aging shows "Retainage"; excluded from overdue. | MANUAL §02.2 |
| `ref` | string (may be "" / "— (no ref)") | The vendor's spelling, not corrected ("225 N WILOW-0xx"). Pay apps: "Pay App #N". Statement lines: e.g. "Stmt 11/25 · Current (72 items)". | MANUAL §01, RUNBOOK pay apps, KS 12/02 BFS |
| `amount` | number | Amount owed on this bill: pay app → current payment due; net of vendor credits Nick names (Par 30415 $8,933.70 − $4,255 = $4,678.70); partial payments shown in note (Sun Glass "$25,831.20 less $12,251.08 paid = $13,580.12"). | MANUAL §02.3; KS 11/21 Par; KS 11/24 evening |
| `status` | `paid|open|draw|unbilled|personal|hold|othersub|done` | Client billing status — only from invoice, sheet or Nick. | MANUAL §02.6, §03 |
| `note` | string | Short plain note (Nick's note or a short summary). Notes like "not in QuickBooks"/"never forwarded" go stale and must be re-verified. | MANUAL §04 "changed" |
| `noteDetail` | string (optional) | Longer note; searchable. | page |
| `link` | absolute https or null | On the invoice number. QB bill URL, or Gmail message URL, or a file published on the sheet. Plain ref = no reachable document — a deliberate signal. | MANUAL §07; apsheet validate |
| `payOnline` | bool | True **only** if a pay option was actually seen in the PDF or email. | MANUAL §07; RUNBOOK pay links |
| `payLink` | https or null | Exact href from the email/PDF. Not allowed without `payOnline`. | apsheet validate |
| `isNew` | bool | Only this run's additions; previous run's cleared before edits. | RUNBOOK Phase D |
| `sOrder`, `pOrder` | int | Order inside vendor / project group (after status rank). New = max+1. | RUNBOOK Phase D |
| `_*` | transient | Stripped on build. | apsheet build |

Duplicate guard (apsheet validate): refuses two bills with the same lowercased vendor + normalised ref (alphanumerics
only, leading zeros stripped) + amount. The code comment also promises "OR same vendor + amount + date" — **that
second check is not implemented**.

### 2.2 Meta (`ap-data.meta`)

| Field | Meaning |
|---|---|
| `company` | "Ultra Builders, LLC" — used in subtitle and PDF footer |
| `snapshot` | "As of" date for subtitle and aging. **Only Nick changes it.** Still 2026-10-16 on 12/06 (open question since 11/16). Must match `YYYY-MM-DD`. |
| `agingAsOf` | Optional override for aging; changes only on Nick's word |
| `newGroups` | `{vendors:[], projects:[]}` — groups that are wholly new this run (NEW tag) |
| `projectTags` | project → draw tag text |
| `projectNotes` | project → short group note; `projectNotesDetail` → long version |
| `howToRead` | sentence shown in the footer (net 30 rule, BFS/Ace rule, source of projects/status) |
| `rebuiltFrom` | provenance of the 11/16 rebuild |
| `pdfs` | `[{label, path, kind: markup|sheet|history}]`; the two history entries must always be kept |
| `pdfsDate` | "Updated MM/DD/YYYY" |
| `markup` | today's list (§2.4) or `null` when nothing is left to answer (form disappears) |
| `projectList` | the dropdown on the form; must mirror apsheet `PROJECTS` |
| `applyTrigger` | id of the "Apply A/P markup" scheduled task, fired by the form's Send button |

### 2.3 Projects

Known list (apsheet `PROJECTS`): 225 N Willow, 306 N Willow, 545 W Columbia, 1145 Elk Run, 110 Cabin, Peaks 546,
Peaks 617, 150 Fox Farm, 103 Granite Ridge, 223 E Columbia, 222 High Country, 528 Benchmark, 68 Sanborn Park,
811 Butcher Creek, 122 Adams Way, 40 Mt Wilson Way, + added by Nick later: Senate Building (11/17), Preschool (11/30),
"651 W Pacific Ave Unit 201A (Vikings Lodge)" (12/04, typed in a note). Synthetic: "— multiple projects (monthly
statement)", "— project not assigned".

Aliases (MANUAL §01 "Aliases — match on these, never create a new project"): 545 W Columbia = Reynolds residence;
110 Cabin = 110 Lawson Overlook (ADU bills as "Lawson Overlook ADU"); BC-107 / BC 107 = 110 Lawson = 110 Cabin
(RUNBOOK pay apps); 306 N Willow = Peacock residence; 40 Mt Wilson Way = 40 Mount Wilson; Peaks 546/617 are hotel
units, dictated as "piece 546"; "Willows St" was read as 225 N Willow (KS 11/26).

Projects come **only from the invoice (as a hint), the sheet, or Nick — never from QuickBooks** (QB has no project
field). A PO/ship-to address that is not a known project (Sherwin "415 MTN VILLAGE") is not mapped; Nick decides
(he created "Preschool").

### 2.4 Markup list (`meta.markup`) and the answers document

`meta.markup = {runId: "YYYYMMDD"[+letter], run_date: "Friday 2026-11-20", new:[…], gone:[…], notes:[…]}` (RUNBOOK
"Nick marks up ON THE SHEET"; the file form `markup.json` also has `changed`, `for_review`, `for_review_status`,
`for_review_image`, `for_review_caption`).

* **new item**: `key` (`n-<Vendor first word>-<ref>`, stable across runs), `vendor`, `ref`, `invoiced`, `due`, `amount`,
  `link`, `payLink`, `project_hint` ("invoice says 225 N Willow" — hint only), `why` ("in A/P since 11/18", "NOT in
  QuickBooks", "Pay app —…", "Used to be left off —…", "billed to the owner in Draw N, not in QuickBooks, not paid").
* **gone item**: `key` (`g-…`), `vendor`, `ref`, `project`, `amount`, `link`, `why` ("not in A/P today; no payment
  confirmation found", "check 1665 12/03").
* **notes**: plain strings ("Needs fixing in QuickBooks (just so you know)").
* **changed**: strings about existing rows (PDF only).
* **for_review**: `{vendor, ref, date, category ("subcontractor" / "bid — do not create" / "supplier"), due, amount, link}`.

Keys in practice are not uniform (`n-Telluride-093026-peaks`, `g-Aplin-PayApp2(Sept)`, `n-Telluride-RocksWorks-20261201`).
They only need to be stable so a carried-over item keeps its saved answer.

Answers doc in the artifact DB at `markup/<runId>`:

```
{ runId, answers: { <key>: {project, status, note} | {decision: "paid"|"voided"|"keep"|"ignore", note} },
  submitted: true|false, submittedAt, updatedAt, applied: true, appliedAt }
```

`project: "__skip"` = Ignore (may coexist with a stale `status` — skip wins). Observed answer shapes in the DB: full
(project+status), status only + project typed in `note` ("Senate Building", "651 W Pacific …"), project only (no
status), note only, empty project `""`, "__skip" + note ("this was paid, how is there not proof in quickbooks").

### 2.5 History (Every-bill PDF inputs)

* **bills.json** — every QuickBooks bill, any status, keyed/de-duped by `billId`. Fields: `billId, vendorName,
  referenceNumber, transactionDate, dueDate, paymentStatus ("Paid" 1341 / "Unpaid" 420 / "Partially Paid" 1),
  totalAmount, openAmount, memo` (+ `currency`, `isOverdue` on newer rows). 1,762 rows, dating back to 2006.
* **payments.json** — every bill payment. Fields: `vendorName, referenceNumber, transactionDate, paymentStatus
  ("APPLIED" 716 / "VOIDED" 14 / "UNAPPLIED" 8), totalAmount, memo` + either `window` (the date window it was pulled
  in) or (`withdrawalDate, paymentMethod ("Unknown"), currency, linkedBills, linkedBillNumbers`). `linkedBills` was
  empty on all 49 rows that have it — QuickBooks' tool does not link payments to bills. referenceNumber values seen:
  check numbers (578), "Online" (63) and variants ("online", "Online Payment", "Online 12/1/26", "Online 22",
  "3294 (Online #23)"), blank (27), "To print" (7), free text ("Deacon Rick Developme"). 738 rows, 2025-01-22 → 2026-12-03.
* **confirmations.json** — online-payment confirmation emails: `{date, vendor, invoice, amount|null, thread_id,
  subject}` + optional `invoice_amount` (partial payment: ProCare 1440 paid $3,075 of $6,075) and `note` (amount not in
  body, only in the PDF). 15 rows. Vendor names are as the email writes them ("ProCareCleanings LLC").
* **config.json** — `exclude_vendors` ["Builders First Source", "Ace Hardware", "Alpine Lumber"]; `expected_bills`
  (1762 — the script refuses if bills.json differs); `as_of` (2026-12-06; start of the next incremental pull);
  `deleted_bills` [{billId, vendorName, referenceNumber, totalAmount, missing:true}] (two Telluride Rocks Works $8,110
  bills that vanished from QB). `deleted_bills` is not read by the script — it is a record only.

### 2.6 Run state that lives only in prose (KNOWN-STATE)

Last run date / email window end ("Email 12/05 16:35Z – 12/06 16:35Z"), attachment log summary, "Nick said ignore"
list, "Checked and paid — do not re-report", "Pay apps checked", open defects, forwarded-to-intake items with their
"check by" date, unanswered/carry-over markup ids ("NEXT RUN: read markup/20261126; if empty, also read
markup/20261125"), open questions, mailbox facts. **None of this is structured data.**

---

## 3. The daily run, step by step

Schedule: **every day 09:30 America/Denver** (T-daily cron `CRON_TZ=America/Denver 30 9 * * *`), fresh cloud session,
connectors Gmail + QuickBooks, push notifications on. Unattended: nobody reads the session, nothing on Nick's computer
is reachable (normal, note it in one line), never ask a question nobody can answer — leave the bill off and list it
(MANUAL §04 "It runs unattended").

### Step 0 — Load (T-daily 1–3; RUNBOOK "Setup")
1. Read the page fully (so the version counts as viewed); save as `live.html`.
2. Read MANUAL, KNOWN-STATE, RUNBOOK, the tools and the four history files.
3. `apsheet.py extract live.html data.json` — validates and prints count + total. **Both views must already tie; if
   not, stop and find the duplicate first** (MANUAL Phase A).
4. QuickBooks: call `company_info` first ("nothing else works until you do"). Gmail authenticates as Ricky, read-only.

### Step 1 — Apply yesterday's answers first (T-daily "FIRST"; RUNBOOK "Every run, first")
* Read `markup/<previous meta.markup.runId>`. If `meta.markup` is null, the last one was already applied.
* If `submitted` true (or answers complete) and not `applied` → apply exactly (Phase D, §6) **before** building today's
  list, then set `{applied: true}`.
* Never apply a half-filled, unsubmitted set without Nick saying so. Saved-but-unsubmitted drafts are **carried** onto
  today's runId: same keys, and his draft answers copied into the new doc (`submitted:false`) so the form shows them;
  next run reads the new doc and, if empty, also the older one ("an open browser tab with the older page saves there")
  (KS 11/23 evening, 11/24, 11/26, 11/30).

### Step 2 — RULE #1: open every attachment (RUNBOOK "RULE #1"; Nick 11/23)
* Window: messages since the last run **minus 3 days** (`has:attachment after:<date>`), **inbox and sent** (Nicole/Ricky
  forwards), every page of results.
* Skip only Builders First Source / Ace Hardware senders and image signatures/logos (`image00N.png/jpg` < 50 KB, inline
  `cid:` logos).
* Open every attachment: PDF → text of every page; scanned/no-text pages → render to PNG and look; images (jpg/png/heic)
  → look; .doc/.docx/.xlsx → extract text. Batch forwards: each file. Multi-page packages: every page ("one page can be
  one invoice").
* Log one line per attachment: message date, sender, filename, kind (invoice / pay app / statement / change order / bid /
  lien waiver / receipt / photo / other); for invoices and pay apps also vendor, #, job, amount, outcome (on sheet / paid
  / markup new / ignored per Nick).
* Every invoice/pay app not on the sheet and not paid → markup `new`. Unsure what a file is → markup `notes` with
  filename + link. Could not open → note "couldn't open <file> from <sender> <date> — please look".
* **Done only when attachments opened = attachments found**; state both numbers.
* Log summary goes to KNOWN-STATE "Attachments checked"; next run starts where the log ends.

### Step 3 — Every-invoice email sweep (RUNBOOK "Every-invoice email sweep", Nick 11/17)
Window: after (last run date − 3 days); **first run of a week: 14 days**. Page through all results of each query.
Include sent mail. Do NOT drop draw-package emails here. Queries (verbatim):

* a. `(invoice OR "payment request" OR "view and pay" OR "balance due" OR "amount due" OR statement) -subject:"payment confirmation" -subject:"has been paid"`
* b. `("pay app" OR "pay application" OR "payment application" OR "application for payment" OR "payment app" OR "pay request" OR "progress billing" OR requisition OR G702 OR G703 OR CAP702 OR AIA OR "draw request") OR filename:pay OR filename:app OR filename:application OR filename:G702 OR filename:G703 OR filename:draw OR filename:requisition`
* c. `has:attachment filename:pdf -from:me`
* d. `to:<QuickBooks intake address> has:attachment` — open **every** attachment of a batch forward (9/18: one email, 31
  invoices; Par Pay App #3 was #3 of 31).

For each invoice (vendor + # + amount; open the PDF if the email doesn't say), look it up with
`qbo_billpay_get_bills` (vendor_name, any status incl. paid):
* open in QB and on sheet → fine;
* open in QB, not on sheet → markup `new`;
* paid in QB, or a "Payment confirmation"/"has been paid" email exists → ignore (but if it is on the sheet → markup `gone`);
* not a QB bill → search bill **payments** (memo "INV # …", vendor + amount). Paid by check/online → ignore. Only if no
  payment either → markup `new`, why "NOT in QuickBooks", and say whether it was ever sent to intake.
* Flag duplicates: same vendor + same amount under two invoice numbers.
* Record everything checked-and-paid in KNOWN-STATE so it isn't re-reported.

Mail search hygiene (MANUAL §06 "Searching"): quote the vendor and add the ref; **quote hyphenated refs**; always exclude
the recurring 15 MB draw-package subject in targeted searches; previews show only the *oldest* messages per thread with no
truncation marker — never answer "what is the latest" from previews; download attachments by message + attachment id.

### Step 4 — Pay apps and draw packages (RUNBOOK "Pay apps are invoices", Nick 11/23)
1. Find via queries b, c, d.
2. Open the PDF; never write "job unknown" before opening. Job = PROJECT / "Project name and location" / architect #.
3. **Amount owed** = "CURRENT PAYMENT DUE" / "PAYMENT DUE" / "NET PAYMENT DUE" / "THIS REQUISITION" (after retainage,
   less previous payments). If the sub writes "LESS AND EXCEPT PREVIOUS …" or "TOTAL DUE" below it, use the sub's TOTAL
   DUE and say why. MANUAL §02.3's counter-example: San Juan App 5 TOTAL DUE $12,466 = current $8,202 + prior $4,264
   already carried → enter $8,202. Ref = "Pay App #N" or the QB ref.
4. Check like any invoice: QB bills (QB often keys pay apps by app number "3", "04", "1") → bill payments (memo
   "Bill #4, 5 …", "Pay App", amount) → sheet. Not paid and not on sheet → markup `new`, why starting "Pay app —".
5. **Client draw packages both ways**: every draw email (subject "Draw <N>", attachments "…_Draw <N>_….pdf" and
   "…_Supporting Invoices_Draw <N>_….pdf") lists sub invoices/pay apps by vendor + date + amount. Each line in the
   current draw: find in QB or on the sheet; none and no payment → markup `new` ("billed to the owner in Draw N, not in
   QuickBooks, not paid"). When the draw is **FUNDED** ("FUNDED", "has been funded", "wire"), its lines are BILLED AND
   FUNDED — say so in `project_hint`.
   * Package order (MANUAL §02.8): sub invoices → **MATERIALS** divider → material tickets → in-house labour timesheets.
     **Only the sub invoices ahead of MATERIALS** belong on the sheet.
   * New draw packages go in as "Billed and not funded" unless told otherwise; project gets a draw tag with the date;
     when a draw goes out the whole project usually changes status together — ask once (MANUAL §02.7).
   * Status inference rule (admin 12/02, KS): every draw before a job's latest draw is funded (a new draw only goes out
     once the previous one is paid); the latest is funded only if a FUNDED/wire email exists. Exception needs written
     evidence (103 Granite Ridge Draw Four carried as past due). When a draw funds, flip its bills to BILLED AND FUNDED.
   * Internal draft draws (prepared, not sent to the owner) are read but do not change statuses (KS 12/04 Draw 23).
6. A pay app forwarded to intake that is still not a bill 2 days later → note "Forwarded but not in QuickBooks (pay app
   format) — enter it by hand."
7. Record every pay app checked in KNOWN-STATE "Pay apps checked".

### Step 5 — The QuickBooks diff (MANUAL Phase B; RUNBOOK "The diff")
* Pull A/P aging **detail per vendor** (unfiltered caps at 50 rows, silently). Aging **summary: one filter per call**
  (two filters return garbage). Read the vendor cell on every row (vendor search is loose/word-based: "Pro Services
  LLC" also returns Y & M *Services*; "West Co Electric" → Mountain *West* Mechanical; "Telluride Plumbing" → Reid
  Rutherford *Plumbing*).
* **Compare by vendor + ref + amount only. Never by date, never by arithmetic.** The aging report rebuilds by bill date,
  so a bill keyed late with an old date never looks "new since yesterday"; sheet total − QB total is not "what got paid"
  (missing could be paid *or* never entered). **The two totals are not supposed to match** (sheet = sub payables; QB
  A/P = everything owed to anybody).
* Four lists: **new** (in QB, not on sheet), **gone** (on sheet, no longer open), **changed**, **for review** (forwarded,
  not yet in A/P).
* Leave off only BFS and Ace; every other vendor is included or a flag vendor (KS "Who goes on the sheet").
* Disqualify from `new`: bids/proposals/quotes/estimates; bills already paid per an Intuit payment confirmation; duplicates
  of a sheet row under different punctuation; invoices Nick already skipped (KS "Nick said ignore").
* **Gone**: match a specific row by ref **and** amount; read its note first (≈10 rows are deliberately not in QB and
  say so); never delete — list it; Nick often knows it was voided, not paid.
* **Changed**: memos like "not in QuickBooks"/"never forwarded" go stale — verify against today's A/P.
* **Credits mask bucket balances** (West Co Electric −$33,696.48 credit vs ~$2,411 open): if a vendor's net is far below
  the sum of its bills, find the credit and say so.
* For each new bill: search the mailbox (quoted vendor + ref, draw subject excluded) for a link (Gmail message URL or
  QB bill URL), the project named on the invoice (hint only), and whether a pay-online option is shown.
* **The other direction** (RULE #1 step 7): every QB bill created or changed since the last run must match a document in
  the log or a sheet row. No document anywhere → note "QuickBooks has <vendor> <ref> $<amt>, but no invoice found in the
  email — check it."
* Per-invoice reconciliation result recorded on the log line: **in QB open** (txn) / **in QB paid** (check # or Online)
  / **paid, no bill** (check #) / **NOT in QB**. Matching: `qbo_billpay_get_bills` by vendor, any status (refs keyed
  oddly: "3", "04", "1", none) → vendor + amount (± $1) + ref or date; not a bill → bill payments (memo "INV #", "Bill #",
  "Pay App", amount, sums). Flags (plain words, in markup notes): NOT in QB and not paid → "<vendor> <ref> $<amt> — not in
  QuickBooks. Enter it." (+ `new` if not on sheet); amount differs → "<vendor> <ref>: QuickBooks says $X, the invoice
  says $Y — fix it"; in QB twice or same work under two numbers → "possible duplicate"; marked paid but no check/online
  payment → paid-but-no-check flag.

### Step 6 — For-review / intake reconciliation (RUNBOOK "For review queue — reconstructed from the intake mailbox")
No connector can see QuickBooks' "For review" queue ("There never will be one", MANUAL §05). So:
1. Gmail `to:<intake address> after:<today − 45 days>`, page through all; each thread with a message *to* intake = one
   forwarded item; read the thread for vendor, #, date, amount.
2. Skip BFS/Ace (one parenthetical count only), and anything matched to an open or paid QB bill by vendor + ref + amount
   (paid = gone from A/P and on no sheet row, or a confirmation exists).
3. What is left was forwarded but **never created as a bill** (in For review, or an unfinished "Review before you save"
   draft). List each in `for_review`: vendor, ref, date, category, due (net 30), amount, Gmail link. Flag bids/proposals
   "do not create".
4. `for_review_status` e.g. "rebuilt from 66 intake forwards since 10/02 — 3 not yet bills"; state once the limit: items
   sent to intake by anyone who did not copy Ricky are invisible.
5. Never report the queue empty unless the reconciliation actually ran; "could not check" is an honest answer.
6. **2-day rule** (RUNBOOK "QuickBooks intake is unreliable"): any invoice forwarded to intake still not a bill 2 days later
   → note "<vendor> <ref> $<amount> — forwarded <date> but never made it into QuickBooks. Enter it by hand." Never write
   "should reach A/P shortly"; write "forwarded on <date>, not in QuickBooks yet". The sheet does not depend on QB: an
   unpaid invoice in email goes on the markup list whether or not it reaches QB.
7. A For-review item is never added to the sheet; suggest Nick click "Create bill". Once created it shows in the diff;
   if he said to add it *and* it appears in A/P, that is **one** bill.

### Step 7 — Payments, confirmations, Every-bill PDF (RUNBOOK "Every bill + check #s", "Paid online", "Paid-but-no-check")
1. `qbo_billpay_get_bill_payments` with `date_from` = config `as_of` − 3 days (paid-but-no-check section says last run − 2
   days), page through all (offset/nextOffset; split the date range if nextOffset is null) → append to payments.json,
   de-dupe on vendor + ref + date + amount + memo.
2. `qbo_billpay_get_bills` `bill_date_from` = `as_of` − 30 days, all statuses, page fully → upsert by billId. Then every
   bill Unpaid in bills.json with a payment since `as_of` (same vendor) → re-read (exact vendor, status paid, its bill date)
   and upsert. A bill that vanished → move to `deleted_bills` and say so in markup notes.
3. Gmail confirmations since `as_of` − 3 days, **always `in:anywhere`** (Trash + Spam; Gmail empties Trash after 30 days,
   so daily): `in:anywhere ("payment confirmation" OR "has been paid" OR "you paid" OR "payment received" OR "payment
   receipt")` for payments **we** made → append to confirmations.json (skip BFS/Ace).
4. Set `as_of` = today, `expected_bills` = len(bills.json); run aphistory (refuses on count mismatch); update the
   meta.pdfs label page count.
5. Publish the PDF + four history files every run, even if nothing else changed.
6. **Paid-but-no-check rule** (applies to payments from 2026-11-17 on): referenceNumber check # → fine; "Online" → fine;
   **"To print"** → flag once 2+ days old "Check not printed yet — print and mail it."; blank / "Paid" / "paid" / "Check
   number ?" / other → "no check number — confirm it went out". Paid bills since last run (status paid) with no matching
   payment by vendor AND (invoice # in memo OR exact amount alone or summed) → "Marked paid in QuickBooks, but no check or
   online payment found." **Double payment**: a To-print/check payment for an invoice that also has an online confirmation
   → "possible double payment — don't print/void the check". Lesson: an invoice not in QB as a bill may still be paid by a
   check written straight from Bill Payments — always check the payment list before calling it missing.
7. Also flag: **UNAPPLIED** payments (Rocky Mountain check 1664, Prospect 1644), and bills still OPEN in QB that a
   confirmation shows paid online (`open_but_confirmed_paid`) → "Nick should apply the payment in QuickBooks".
8. **Paid online** (Nick 11/17): a sheet bill comes off only when a confirmation for **that exact invoice number** exists
   (inbox, Trash or Spam). No confirmation → it stays even if a portal or QB says otherwise; list as `gone` for Nick.

### Step 8 — Pay-online links, always (RUNBOOK "Pay-online links — ALWAYS", Nick 11/17 "no matter what")
Whenever any invoice/email is looked at (new bill, re-send, reminder, overdue notice, markup item): open the full email
HTML; read the real href of "View and pay", "Pay now", "Pay invoice", "Make a Payment", "Pay online", "view the invoice
online here" (portals: smartglazier, ServiceTitan, FreshBooks, Intuit, Square, Stripe, Bill.com, Melio); also check the
PDF for a printed pay URL. Use the vendor's **newest** email (links expire) — existing rows get their payLink replaced
with the newer href (Big Mountain 1325, Counter Kulture 1002, Pro Services 6218/6619). Never a tracking pixel or
unsubscribe link; "View details" with no pay button = no pay link. Put `payLink` on markup items so the apply job carries
it. List pay links added in the write-up.

### Step 9 — Deliver (Phase C) — then stop (RUNBOOK "Deliver")
* If the diff is empty, the sweep found no unplaced invoice and intake reconciliation found only BFS/Ace: publish
  nothing (except the Every-bill PDF/history), build nothing, notify nobody.
* Otherwise: write `markup.json`; build markup PDF (only if at least one eligible `new` — "do not produce one when every
  candidate was disqualified"; otherwise say why in notes); `build` (confirms data still validates); `pdfs` (must print
  "ties" and "all https"); set `meta.markup` (stable keys), `meta.pdfs` (markup entry + two sheet PDFs + keep both history
  entries), `meta.pdfsDate`; build; publish to the **same** URL with the PDFs (and `pdf/AP_Markup.pdf: null` when none).
  **This is the one republish allowed before Nick answers — it changes only PDF links and meta.markup, never a bill**
  (pay-link refreshes on existing rows are the stated exception in T-daily (c)).
* Omit `capabilities` on publish so the form's DB keeps working. On a publish conflict: re-read the changed paths,
  rebuild from the live version, publish again (a deleted path like `pdf/AP_Markup.pdf` may need overwrite_unread).
* SendUserFile the PDFs; one push notification leading with what needs Nick.
* Do **not** add, remove or change any bill before Nick answers. Never assign projects or statuses yourself.

### Step 10 — Write-up and record (Phase E)
Two or three lines plus numbers; both views tie; rewrite KNOWN-STATE with what this run learned (dated section) and
publish it with the page.

### How totals must tie (code-enforced)
* Both views: same row count, same sum, sum of group headers = sum of rows = grand total = sum of `bills.amount`;
  identical bill-id sets; identical link sets (apsheet `pdfs` + render). Title matches view; subtitle count matches
  (`· N subcontractor(s)` / `· N project(s)`); the correct view is visible and the other hidden.
* No relative link on the page; every PDF link annotation starts with `https://`.
* Every-bill: count of bills in bills.json = `expected_bills`.
* What does **not** tie and must not be forced: sheet total vs QB A/P total; BFS line vs QB.

---

## 4. Every rule, numbered, with source and classification

Legend: **G** = GENERIC (every GC needs it) · **C** = CONFIGURABLE (same rule, company value — question in quotes) ·
**U** = ULTRA-ONLY (history/one-off).

### A. Scope and inclusion
1. Every invoice found in email that is not on the list and not paid is flagged for a person to add or skip; nothing is
   silently dropped. — RUNBOOK "Every invoice gets flagged"; KS "Who goes on the sheet". **G**
2. Statement/account vendors are left off invoice by invoice (Ultra: BFS, Ace; history also excludes Alpine Lumber =
   BFS's remit-to name). — MANUAL §02.5; config. **C** "Which suppliers send you a monthly statement instead of
   invoices? Should we track them as one statement line or leave them off?"
3. Former exclusion categories (suppliers, rental/fuel/waste, cleaning, professional services, unplaced subs) are
   "flag vendors": each new invoice goes on the list with why "Used to be left off —". — RUNBOOK; KS. **C** (default:
   flag everything) "Are there vendors you never want on this list?"
4. A vendor never seen before → flag. — KS "Who goes on the sheet". **G**
5. Own-company name (Ultra Builders) as vendor is not an invoice. — MANUAL §05 table; KS. **G** (auto from company name)
6. Payroll crews that issue their own LLC invoices (EAS Framing) are never bills, never subs, all invoices ignored. —
   KS 11/24 Nick said ignore; root CLAUDE.md owner rule. **C** "Are any of these people actually on your payroll?"
7. Bids, proposals, quotes, estimates are never payables, even if QB turned them into bills; list them in notes (and say
   "delete in QuickBooks" if QB has them). — MANUAL §02.4, §09 (Chavez $88,500). **G**
8. Payment receipts, autopay notices ("Do Not Pay"), card-paid receipts, $0.00 invoices, change orders, lien waivers,
   timesheets without $ are not invoices. — KS 12/01 (Stearns, Valvoline), 11/24 (Snipps $0), 12/05. **G**
9. Overhead/personal bills (office HOA, insurance, town fees, software, personal orders) are noted but not flagged as sub
   payables; Nick ignored the one that was flagged. — KS 12/01, 12/02 late, 12/04. **C** "Should office/overhead bills
   (rent, HOA, software, insurance) show up here?"
10. If unsure whether something is an invoice → flag it (notes with filename + link). — RUNBOOK RULE #1.4. **G**
11. Pay applications (pay app, payment application, application for payment, AIA G702/G703, CAP702, pay request,
    progress billing, requisition, sub "Draw #N") are invoices. — RUNBOOK "Pay apps are invoices". **G**
12. Partly included vendors (High Mesa backlog 20262175 stays off; Snipps only some). — MANUAL §05; KS. **U** (becomes
    per-bill ignore memory)

### B. Amounts and dates
13. Due date = invoice date + 30, overriding invoice and QB terms; flag "due on receipt" in one line, don't change it. —
    MANUAL §02.1. **C** "Do you pay on a standard term (e.g. net 30 from invoice) regardless of what the invoice says?"
14. Per-bill due-date override only on the owner's word (Black Canyon due 12/12). — howToRead. **G**
15. Retainage has no due date; shows "Retainage"; excluded from overdue. — MANUAL §02.2. **G**
16. Pay-app amount = current payment due, not TOTAL DUE (unless the sub's "LESS AND EXCEPT PREVIOUS / TOTAL DUE" line
    below it applies; say why). — MANUAL §02.3; RUNBOOK pay apps 3. **G**
17. Net amounts after owner-named vendor credits; match QB on the net once QB has the credit. — KS 11/21 Par. **G**
18. Partial payments: carry the remaining balance; note the paid portion. — KS 11/24 (Sun Glass), 11/25 (ProCare 1440). **G**
19. Invoice-number spelling is the vendor's (no "fixes"). — MANUAL §01 quirks. **G**
20. Date-encoded refs (MMDDYY) give the invoice date. — MANUAL §01. **U** (TCM)
21. Aging is computed from the snapshot date (or agingAsOf), not today; snapshot changes only on owner's word. — MANUAL
    §10; page. **C** — and an unresolved open question: "Age bills from a fixed snapshot date or from today?" (KS open
    question 1). Recommend: today.

### C. Projects and statuses
22. Project and billing status come only from the invoice (hint), the list, or the owner — never from QuickBooks, never
    guessed. — MANUAL §02.6, §10. **G**
23. Never create a project by inference; match aliases. — MANUAL §01 aliases. **G** mechanism, **C** data (project list +
    aliases).
24. Owner can create a new project (by typing it). — KS 11/17, 11/30, 12/04. **G** (needs a "New project" option on the card)
25. Status vocabulary (8 statuses incl. "Paid by other sub" added 11/24). — apsheet; KS 11/24 evening. **C** "What do
    you call the client-billing stages?" (default set: Not billed / Billed, not funded / Funded / On hold / Personal /
    Paid by someone else)
26. Status is about the client side, not the sub; funded ≠ paid. — MANUAL §03. **G**
27. Status rows contiguous by rank within a group. — MANUAL §03. **G**
28. Restatus exactly what was named, nothing else; list the selected rows back before changing. — MANUAL §03. **G**
29. Draw packages go in as "Billed and not funded" unless told; tag project with draw date; ask once when a draw goes out
    whether the whole project changes. — MANUAL §02.7. **G** (when connected to draws)
30. Draw-funding inference: drawn before latest = funded; latest funded only with a FUNDED/wire email. — KS 12/02
    evening (admin). **C** "Do you only send a new draw after the last one is paid?"
31. When a draw is funded, its lines' hint says BILLED AND FUNDED; flip on owner's OK. — RUNBOOK pay apps 5; KS. **G**
32. Only sub invoices before the MATERIALS divider of a draw package go on the list. — MANUAL §02.8. **C** (package layout)
33. Without a status from the owner, leave the bill off and list it. — MANUAL §04 unattended. **G**

### D. Duplicates and matching
34. Never duplicate: move/edit in place; before adding search ref AND vendor+amount. — MANUAL §02. **G**
35. Diff by vendor + ref + amount; never by date, never by total arithmetic. — MANUAL §04 Phase B. **G**
36. Ref normalisation: punctuation-insensitive, leading zeros ignored ("03491" = "003491"; "INV-0015" vs "00015"). —
    MANUAL §04; apsheet nref. **G**
37. Amount tolerance ±$1 when matching email ↔ QB (Par "3" $1 short). — RUNBOOK RULE #1.7. **G** (flag the difference)
38. Same vendor + same amount under two numbers → possible duplicate. — RUNBOOK sweep 4. **G**
39. Vendor-name collisions: never merge partial-name matches (Service Professionals ≠ Pro Services LLC ≠ Pro Services CO
    LLC; West Co Electric ≠ San Juan Electric; Telluride Custom Millwork ≠ Telluride Engineering ≠ Telluride Plumbing ≠
    Telluride Rocks Works; Montrose Millwork ≠ TCM). — MANUAL §01. **G** rule, **C** data
40. Same company, two names (High Mesa Craftsmen = High Mesa; Chavez Masonry = Chavez Excavation; Rocky Mountain Building
    Solutions bills under "Rocky Mountain Finishes" in QB). — MANUAL §01; KS 11/25. **C** (vendor alias memory)
41. Vendor duplicates in email (Snipps sent each invoice twice; Cumulus forwarded twice). — KS. **G**
42. Same invoice number, different bills (TCM #093026 $58,200 vs #093026 Peaks $3,800). — KS 11/21. **G** (match must
    include amount)

### E. QuickBooks handling
43. QuickBooks is the source for which bills exist and how much — nothing else. — MANUAL §05. **G**
44. Read-only: never void, pay or edit; say what needs doing. — MANUAL §05, §10. **G** (v1)
45. Aging summary one filter per call; detail caps at 50 rows → pull per vendor; loose vendor search → check vendor cell. —
    MANUAL §05 traps. **G** (connector-specific)
46. No project field, no transaction id in the aging report. — MANUAL §05. **G**
47. Credits mask vendor balances; find and name the credit. — MANUAL §05. **G**
48. Three bill states: open, paid, unsaved "Review before you save" draft (invisible to both lists); re-entering
    duplicates. — MANUAL §05. **G** (QuickBooks)
49. For-review queue is invisible to connectors; reconstruct from intake forwards; never call it empty without looking. —
    MANUAL §05; RUNBOOK. **C** "Do you forward bills to QuickBooks' email intake? From which mailbox?"
50. Intake forwarding is unreliable for any file; 2-day rule "enter it by hand". — RUNBOOK; KS 11/23. **G** (if intake used)
51. Pay apps especially fail intake (format). — RUNBOOK pay apps 6. **G**
52. Phone photos / handwritten invoices fail intake (Arch Electrical 545-5). — MANUAL §06. **G**
53. A bill can vanish from QB (deleted) → record and tell owner. — RUNBOOK Every-bill 3; config deleted_bills. **G**
54. QB bills created by intake from sales orders/will-call orders are not invoices (Out West SO 497235) — but Nick later
    added it. — KS 12/03, 12/05. **G** (flag, don't decide)
55. Future/typo dates in QB (2028) flagged. — aphistory; KS 11/19. **G**
56. $0 bills marked paid (Prospect 11353) need fixing in QB. — KS 11/18. **G**
57. BFS line is never compared to QuickBooks. — KS 11/30, 12/02. **C** (statement vendors)

### F. Email handling
58. Read the invoice mailbox read-only; never send, reply, forward, label, trash unless asked in that session. — MANUAL
    §06, §10. **G** (Note: on 11/23–11/24 Claude did forward invoices to intake at Nick's live request.)
59. Search the mailbox before asking the owner anything answerable. — MANUAL §06. **G**
60. Thread with a sent message to intake = forwarded; without = not; always say which when a bill is missing. — MANUAL §06. **G**
61. Second-hand mail (portal "view and pay" notices, PM relays) is what falls through. — MANUAL §06. **G**
62. Some vendors bill a different mailbox (Black Canyon → admin). — MANUAL §06. **C** "Which mailboxes receive invoices?"
63. Include sent mail (internal forwards). — RUNBOOK RULE #1. **G**
64. Look-back: last run − 3 days; first run of week 14 days; intake reconstruction 45 days; backfill 8/1. — RUNBOOK. **C**
    (defaults)
65. Exclude recurring huge threads (draw package) from targeted searches; don't trust previews for "latest". — MANUAL §06. **G**
66. Logos/signatures (< 50 KB image00N, inline cid) are not opened. — RUNBOOK RULE #1.1. **G**
67. Word/Excel invoices: extract text; convert to PDF before attaching anywhere. — RUNBOOK; MANUAL §07. **G**
68. Over-size (> 12 MB), password-locked and HEIC files may fail: say so. — KS 11/23 backfill. **G**
69. Some links can't be opened from the cloud (InvoiceFly view link) → ask. — KS 11/24. **G**
70. An Intuit "payment confirmation" means paid through the vendor's portal; the bill in our books stays open
    indefinitely; not new money owed. — MANUAL §06. **G**

### G. Paid / gone
71. Paid means removed entirely, never "marked paid and left". — MANUAL §02.9. **G**
72. Never remove without matching a specific row by ref and amount, and never without the owner's confirmation. — MANUAL
    §04, §10. **G**
73. Paid online comes off only with a confirmation for that exact invoice #. — RUNBOOK "Paid online". **G**
74. Paid by check: QB payment with check # + bill paid → listed as gone (no email needed). — KS 12/04. **G**
75. Search confirmations in all mail incl. Trash and Spam, daily (30-day trash purge). — RUNBOOK; KS 12/02 late. **G**
76. A vendor/PM saying "paid online" is not proof (ProCare 11/30). — KS 12/01. **G**
77. QB "paid" with no confirmation can be a mis-posting (ProCare 1450 marked paid by the 1440 payment). — KS 11/25. **G**
78. Owner-removed bills without reason ("Remove last Alset") are not re-flagged even if still open in QB. — KS 12/02. **G**
79. On a marked-up paper PDF: yellow = paid; red pen = a note to read. — MANUAL §02.9. **U**

### H. Payment-integrity checks
80. "To print" > 2 days → "Check not printed yet". — RUNBOOK paid-but-no-check. **G**
81. Blank/"Paid"/other ref → "no check number — confirm it went out". **G**
82. Paid bill with no matching payment → flag. **G**
83. Possible double payment (check + online confirmation, or two checks). — RUNBOOK; KS 11/23 backfill (Liberty Bell
    $52,932.69). **G**
84. Unapplied payments → apply in QB. — RUNBOOK Every-bill 7. **G**
85. Open in QB but confirmed paid online → mark paid in QB. **G**
86. Reused check numbers. — KS 11/23 backfill notes. **G**
87. Baseline date: only payments from 2026-11-17 are checked. — RUNBOOK. **C** "From what date should I start checking
    payments?" (default: connection date)
88. Check memo that names a bill it doesn't cover (TCM 1648 memo names #100126, amount covers #093026 only). — KS 12/02. **G**

### I. Pay links
89. Badge "pay online" only if the option was seen; never infer from vendor. — MANUAL §07. **G**
90. Always capture the real href; newest email; no pixels/unsubscribe; "View details" ≠ pay. — RUNBOOK. **G**
91. Report the pay-online total — "the most actionable number". — MANUAL §07. **G**

### J. Links and evidence
92. Link goes on the invoice number; linked = document reachable; unlinked rows named in the footer. — MANUAL §07. **G**
93. Link preference: QB bill (with attachment) → original email → document published on the sheet itself; every row
    should point somewhere. — MANUAL §07; page blurb. **G**
94. All links absolute https; PDFs verified. — MANUAL §08; apsheet. **G**

### K. Run behaviour
95. Diff-and-confirm, not generation: never regenerate the list from QuickBooks. — MANUAL §04, §10. **G**
96. Nothing changed → notify nobody. — MANUAL §04. **G**
97. Anything not pushed doesn't exist. — MANUAL §04. **G**
98. Apply the owner's previous answers before building today's list. — RUNBOOK; T-daily. **G**
99. Don't apply unsubmitted answers; carry them forward. — RUNBOOK; KS. **G**
100. Every run must account for every invoice email found: on list, paid, flagged, or skipped by owner. — RUNBOOK "Every
     invoice gets flagged". **G**
101. Record checked-and-paid items so they aren't re-reported. — RUNBOOK sweep 5. **G**
102. Open questions parked by the owner are not re-raised. — KS 11/16 "Ignore #4". **G** (question snooze)
103. One sheet, never a second artifact, never delete. — MANUAL §10. **U** (artifact-specific; product = one list per company)
104. Two views must tie before publish. — MANUAL §07, §10. **G** (becomes a DB invariant)
105. "New" markers only on this run's additions. — MANUAL §07. **G**
106. Notes plain, one or two sentences. — T-daily. **G**
107. Unreachable owner computer is not a failure. — MANUAL §04, §08. **U**

### L. Statement vendors (BFS)
108. BFS = one line in the synthetic bucket "— multiple projects (monthly statement)"; amount = what the owner gives from
     the latest statement; edit in place; never itemise; never a second row. — KS 11/30, 12/02. **C** "For statement
     vendors, which number do you want carried: the whole balance, current, or a specific aging bucket?"
109. Which bucket changed over time: QB 1–30 bucket → statement 1–30 bucket → statement Current. — KS 11/30, 12/02. **U**
     (shows the value must be owner-supplied)
110. Ace has no line at all (policy says it should). — MANUAL open question 3. **U**

---

## 5. KNOWN-STATE, item by item, and the product memory each implies

### 5.1 Exclusions / scope decisions → company settings ("Company rules")
* Left off completely: Builders First Source, Ace Hardware (+ Alpine Lumber in history). → `statement_vendor` /
  `excluded_vendor` setting with a "count only" summary line.
* Included vendors by name decision: Snipps (11/17), Par Mechanical (11/21), ProCare (11/21). → vendor classification
  `include`.
* Flag-vendor list (suppliers, rental/fuel/waste, cleaning, professional, unplaced subs). → default classification
  `flag` for all; product needs no list.
* Internal: Ultra Builders. → auto rule from company name.
* EAS Framing = payroll. → `payroll_crew` vendor setting (vendor-level ignore).
* High Mesa partly included (20262175 off). → per-bill ignore.
* Snipps 10/31 duplicate copies ($73,991.39) never both on. → per-bill "duplicate of X" memory.

### 5.2 Ignore list ("Nick said ignore — never flag these again")
Per-bill, keyed vendor + ref + amount, with date: Bruin 2906671 $5,213.04; New San Juan 2454 $136.66; Viking 309444,
309382, 309267; ProCare 1406; Fuel Express 675624CT, 676116CT; England Fence 2026-979, 2026-1068; Telluride Rocks Works
no-ref $8,110; West Co 246, 279; Crossfire 314; Alset 1454-00-09; TCM #082026 ("do not re-add from email or QuickBooks
unless Nick asks"); All Points 24014; Black Canyon 1115; Cumulus 10666; De Alva INV-26/27; Green Glove 6075; Jujuy;
Reid Rutherford 98252; SnowCap; Stone Ridge App 6; EAS (all). **Reversal exists**: Par #3 was ignored 11/23 a.m. then
put on the sheet the same day — so ignore needs an **undo** and a "why".
→ `ignored_item {vendor, ref, amount, reason, decided_by, decided_at, scope: bill|vendor}`. Gone-item "ignore" = keep on
list and stop listing as gone unless something new happens (new confirmation, owner asks).

### 5.3 Decisions (owner answers that changed state or rules)
* Rule-level: every invoice gets flagged (11/21); pay apps are invoices (11/23); open every attachment (11/23); intake
  unreliable / 2-day rule (11/23); confirmations in Trash/Spam (12/02); Every-bill PDF current every run (12/02);
  BFS = statement Current total (12/02); new status "Paid by other sub" (11/24); draw-status inference (12/02 admin).
  → these become **built-in product behaviour**, not memory.
* Data-level: new projects (Senate Building, Preschool, Vikings Lodge); 110 Cabin fully paid (11/16); 225 Draw 22 rows
  Billed and not funded; Chavez App 1 being paid; Par 30415 net of $4,255 credit; Sun Glass 58496 net. → stored as edits
  on bills/projects with audit trail.
* Ambiguous decisions recorded as interpretations ("Ignore #4" read as "stop re-raising the manual's questions";
  "Vikings Lodge" note taken as the project "If Nick meant a different project, move it"). → product must store "how we
  read your answer" and let the owner correct it.

### 5.4 Checked bills ("do NOT re-report")
* "Checked and paid" lists (West Co 113+308, Liberty Bell, Everon, Highmark 1691, Prospect 11334, TCM #081926, …).
* "Pay apps checked" (Par PA#3, Aplin PA#1/#2, San Juan PA#4/#5, Chavez App 1).
* Backfill 8/1–11/23: 833 invoices checked ("Do NOT re-flag anything in the backfill list unless its status changes").
* Not-invoices seen (estimates, HOA, ski pass forms, photos) so they aren't reopened.
→ `seen_document {source msg id, attachment hash, classification, vendor, ref, amount, outcome, checked_at}` — the
attachment log, structured, and keyed so a re-sent copy of the same invoice is recognised.

### 5.5 Pending follow-ups with a due date
"NOT in QB yet (check 12/08)", "enter-by-hand note due 12/07", "flag the To-print check again if still unprinted on 12/04",
"tell Nick once if it is still open after 12/04", "mention it once only if still open after 11/20". → `follow_up {item,
check_on, message, once: true}` — a scheduler, not prose.

### 5.6 Open QuickBooks defects (to-do list for the owner)
Chavez bid $88,500 delete; Telluride Plumbing 03491 entered twice; Pro Services 6643 paid but open; Black Canyon drafts;
RMBS 100708 twice; Peaks #093026 twice; Service Pros 00009 $1,000 vs $1,792; Snipps 66548 $181.01 vs $967.99; Sherwin
$150.75 vs $202.33; Prospect 1644 / RMBS 1664 unapplied; West Co 284/291/302/304 + Alset -08 open but paid online;
hand-entry list (Y&M 0000262, West Co 320/321/323, Sherwin 0680-2). These were re-listed in notes day after day ("Dropped
with the form, still needs Nick in QuickBooks"). → `qb_issue {kind, vendor, ref, amounts, first_seen, last_seen,
status: open|fixed|ignored}` with a Fixed / Ignore button, auto-closed when QB shows it fixed.

### 5.7 Open questions
Age from snapshot or run date; can Nick open the old sheet (21 links); 14 unclassified vendors (parked). → `question
{text, asked_at, snoozed_until|parked}`.

### 5.8 Mailbox facts
Black Canyon → admin; Cumulus forwarded twice; second-hand mail falls through. → mailbox settings + vendor notes.

### 5.9 Run log
Every dated "run" section (A/P total, payments since, email window, attachments opened N of N, pay links added, tie
statement). → `playbook_run` table with structured counters; KNOWN-STATE's prose log becomes the run log.

---

## 6. The markup loop (form → answers → apply → applied)

1. **Daily run builds the list**: `meta.markup = {runId, run_date, new, gone, notes}` with stable keys; publishes the
   page (bills unchanged). Answered-and-applied items leave; unanswered items are carried to the next runId with the same
   key (and their draft answers copied).
2. **Form** (page, "Mark Up Today's List — <date>"): shown only if there is ≥1 new or gone item (a notes-only list shows
   no form). Intro: "Pick a project and a status for each new bill — or tap Ignore to leave it off. Say whether each gone
   bill was paid. Your answers save as you go. When you're finished, tap Send to Claude."
   * **New bill card**: vendor · linked ref · amount · invoiced date; "On the sheet under: <project>" if present;
     "Invoice says: <hint>"; why. Controls: **Ignore — don't add** (red toggle → project "__skip"); **Project** dropdown
     (`meta.projectList` + "Don't add this bill" = "__skip") — **no free-text project**; **Billing status** segmented
     buttons: BILLED AND FUNDED, Billed and not funded, Draw for Review, Unbilled, HOLDING, Paid by other sub (not
     PERSONAL or Paid); **Notes** text ("Anything I should know"). Answered = "__skip" or (project and status).
   * **Gone bill card**: **Paid — remove**, **Voided — remove**, **Keep on sheet**, **Ignore**; Notes (optional).
     Answered = any decision.
   * **Notes section**: "Needs Fixing in QuickBooks (Just So You Know)" — read-only bullets, no buttons.
   * Tapping a pressed button again clears it. Header shows "N of M answered" / "Sent to Claude ✓" / "Can't save here".
3. **Saving**: every change debounced 600 ms → `markup/<runId>.set({runId, answers, submitted:false, updatedAt})`. On
   load the form restores saved answers. If the DB is unavailable: "Saving isn't available in this view. Reply to Claude in
   chat with your answers instead."
4. **Send to Claude**: writes `{…, submitted:true, submittedAt}`, then tries to fire the "Apply A/P markup" scheduled task
   via the Claude Code Remote connector with text "runId=<id> — Nick tapped Send to Claude at <ISO>". Fallback messages by
   error: approval needed → "allow the connection, tap Send again; otherwise next morning"; not connected → "next morning
   run"; server error → "may or may not have started; if no notification in 10 minutes, tap Send again"; else "will apply
   at the next morning run". "Sent ✓ — send again" allows re-sending (KS 12/04 2nd: a re-send after a partial apply
   applied only the newly answered item).
5. **Apply job** (T-apply; RUNBOOK Phase D) — runs **without Gmail or QuickBooks** (no connectors on the trigger):
   * Missing/unsubmitted doc → change nothing, say so in the push. Already `applied` → stop.
   * Clear previous `isNew` and `meta.newGroups`.
   * **new + project + status** → add bill: next id, vendor, ref, invoiced/due ISO (due = invoiced + 30; retainage →
     due null, retainage true), amount, link, note (his note or a short plain one), `payOnline`/`payLink` only if the item
     carried a payLink, `isNew`, orders = max+1. Project not in PROJECTS (typed by Nick) → add to PROJECTS and
     meta.projectList. Whole new group → `meta.newGroups`.
   * **new + "__skip"** → not added; recorded in KS "Nick said ignore (never flag again)" with vendor + ref + amount.
   * **new with only status, only project, or only a note** → not applied; stays on the form (e.g. West Co 320/321,
     Sherwin 0680-2, Aplin PA #4). Exception in practice: a project typed into the note was taken as the project (West Co
     323) with a caveat recorded.
   * **new with a note asking for something the system lacks** (a new status) → not invented; asked; added only after the
     owner's explicit request in a live session (`othersub`, which required code + template + form changes).
   * **gone paid / voided** → delete the bill matched on vendor + ref + amount; **keep** → leave; **ignore** → leave and
     record so it isn't re-listed.
   * Re-project / re-status → edit in place; never a second copy.
   * Notes with instructions ("forward to quickbooks") are not performed by the apply job (read-only) — asked instead.
   * Notes that are claims ("All 225 bills … were paid today … check QuickBooks to confirm") are **not applied** — logged
     OPEN and verified next run against payments and draw emails.
   * Answered items leave `meta.markup`; if none left → `meta.markup = null`, markup PDF removed (`pdf/AP_Markup.pdf: null`).
   * `snapshot`/`agingAsOf` unchanged; BFS line changes only if the answer says so.
   * build → pdfs → meta.pdfs (keep the two history entries) → build → publish same URL with PDFs + KNOWN-STATE (+ tools
     if changed), no `capabilities`; conflict → re-read, rebuild from live, publish again.
   * Mark `{applied: true, appliedAt}`; dated KNOWN-STATE section; if a removed bill was paid online, cite the
     confirmation so the next daily run carries it into the Every-bill PDF.
   * Push: "Sheet updated: N bills added, M removed — total $X."
   * Because the apply job has no Gmail, pay links for newly added bills that weren't on the markup item are checked on
     the next daily run (KS 11/18, 11/23, 11/24 "no Gmail in apply session").
6. **Other answer channels seen**: comments on the sheet ("Remove" on a row → removed + ignore-listed, KS 12/02 late);
   live chat instructions ("Remove last alset invoice for 225 Willow", BFS totals, status fixes); paper markup PDF / photo
   / reply (markup PDF instructions). All must land in the same decision log.

Answer types and effects (summary):

| Item | Answer | Effect |
|---|---|---|
| new | project + status (+ note) | add bill, NEW badge |
| new | "__skip" (Ignore / Don't add), with or without status | not added; never flagged again (bill-level) |
| new | status only / project only / note only / empty | not applied; carried to next list |
| new | note naming a project not in list | treated as new project (interpretation, flagged) |
| new | note requesting a new status/action | ask; never invent |
| gone | paid | remove |
| gone | voided | remove |
| gone | keep | stays; may be re-listed later if evidence changes |
| gone | ignore | stays; not listed as gone again unless something new happens |
| any | note only | stored as bill note when the bill is added; otherwise read by next run |

---

## 7. Edge cases and lessons learned (all found in the sources)

1. QuickBooks email intake drops invoices — even clean PDFs; Ace forwards often never arrived so Nick stopped (KS 11/23).
2. Pay apps fail intake because of format; must be a PDF invoice (KS 11/23).
3. Phone photo of a handwritten invoice forwarded but unparseable (MANUAL §06).
4. Intake creates **drafts** ("Review before you save") visible nowhere; re-entering duplicates (MANUAL §05).
5. Intake turns **bids** into bills (Chavez $88,500) and **sales orders** into bills (Out West) (MANUAL §09; KS 12/03).
6. Re-forwarding to intake creates duplicates (Peaks #093026 twice; Highmark/ProCare/Prospect/Aplin warned) (KS 11/25).
7. Gmail Trash auto-empties after 30 days → confirmations lost unless checked daily `in:anywhere` (KS 12/02 late).
8. Gmail blocked opening one trashed receipt (Bruin 12/02) (KS 12/04).
9. Pay apps missed because labelled "Pay Application" not "invoice" ($29,576.50 + $45,080, billed to owner and funded,
   subs unpaid) — the origin of RULE #1 (RUNBOOK).
10. One batch email with 31 invoices (KS/RUNBOOK).
11. Draw packages up to 203 pages; supporting-invoice PDFs 94 pp; re-sends byte-identical (don't reopen) (KS 11/24).
12. Draw summary typos (summary $1,986.87 vs $1,986.78) (KS 11/24).
13. Lines removed from a revised draw (R1/R2) while the sheet still says billed (KS 11/24 evening).
14. Statement vendors: hundreds of tickets; total must come from the owner; the chosen bucket changed twice (KS 11/30, 12/02).
15. Statement only partly visible (page 1 of 60 as a phone photo) (KS 11/30).
16. Vendor credit balances mask open bills (West Co) and England Fence $290.40 masked by −$289.80 credit (MANUAL §05; KS 12/02).
17. Partial online payment of an invoice; QB bill edited down instead of payment recorded (ProCare 1440) (KS 11/25).
18. QB marks a bill paid via a payment that belongs to another invoice (ProCare 1450) (KS 11/25).
19. **Unapplied payments** (check posted but not applied: RMBS 1664 "All Outstanding Invoices" = statement total; Prospect
    1644 split across a $0 bill) (KS 12/02–12/06).
20. "To print" checks later get numbers — re-check before flagging (KS 11/24 evening).
21. Paid straight from Bill Payments with no bill — reported missing by mistake (KS 11/17 correction).
22. Online payment + printed check for the same invoice (Modern Steel 3546) (KS 11/17).
23. Double payment found in backfill: Liberty Bell $52,932.69 (KS 11/23).
24. Reused check numbers (KS 11/23 backfill notes).
25. A check memo naming a bill it doesn't pay (TCM 1648) (KS 12/02).
26. QB bill deleted silently (Telluride Rocks Works ×2) (config; KS 12/02).
27. QB date typo 2028 (KS 11/19); bills dated 2006 in history (bills.json).
28. QB pay-app refs keyed as "3", "04", "1", "5"; QB ref differs from paper ("000010" vs "00001") — keep the QB ref so
    the link resolves (projectNotesDetail 223 E Columbia).
29. $1 differences between invoice and QB (Par "3") (KS 11/23).
30. Vendors with "due on receipt"/net 15 — still net 30 (MANUAL §02.1; KS 11/22 Highmark).
31. Vendor portal "Finish your payment" email = payment started but not finished → still owed (KS 11/21).
32. Vendor says "paid online"/PM says "paid online" without a confirmation → not proof (KS 12/01).
33. Duplicate invoice copies from the vendor (Snipps) and "Unpaid Invoices" statements listing duplicates and paid ones
    (KS 12/03).
34. Overdue re-sends forwarded twice (Cumulus) (MANUAL §06).
35. Different mailbox per vendor (Black Canyon → admin) (MANUAL §06).
36. .doc/.docx invoices (TCM via Nicole) — must be converted to PDF to forward/publish; Word/Excel publish fails the whole
    publish (MANUAL §07; KS 11/21).
37. Files > 12 MB, password-locked PDFs, HEIC photos couldn't be opened (KS 11/23).
38. InvoiceFly/"view online" links that can't be opened from the cloud (KS 11/24).
39. Tracking-pixel-only "links" in ServiceTitan emails are not pay links (KS 11/24).
40. Pay links expire — refresh from the newest email (KS 11/19, 11/21, 11/28).
41. PO/ship-to addresses that aren't projects (Sherwin "415 MTN VILLAGE" → Preschool; BFS job "MOUNTAIN MUNCHKINS" same
    address) (KS 11/28, 11/30).
42. Invoice-says project differs from owner's pick (Silos 200186-1: invoice 225, Nick 306) — owner wins (KS 11/18).
43. Bills paid before funding ("Going to pay before getting funded") (DB 20261205).
44. Another sub pays a bill (Crossfire pays Aplin PA #4) → new status (KS 11/24).
45. Deposits/down payments ("Going to pay today, mark as down payment") — no status for it; item later dropped when
    paid (KS 11/18, 11/19).
46. Owner disputes / holds payment (Pro Services 6619 held over a defect elsewhere; Y&M "amount likely to change — poor
    performance") — notes, HOLDING (KS 12/03; DB 20261119).
47. Unsubmitted answers in an old browser tab save to an old runId → must read both (KS 11/23 evening, 11/26).
48. Owner answers partially across several sends (KS 12/04 re-send).
49. Owner types a project in Notes because the form has no free-text project (KS 12/04).
50. Owner note requests an action the job can't do ("forward to quickbooks") (KS 11/24).
51. Owner note makes a sweeping claim ("all 225 bills paid today") that proved only partly true → verify, don't apply (KS 12/01).
52. Restatusing the whole project when only some rows were named — happened once (MANUAL §03).
53. **Publish conflicts** (two jobs publishing; deleted `pdf/AP_Markup.pdf` needs overwrite) (T-daily; T-apply).
54. Template drift: `tools/template.html` lacks the live page's glass theme and differs in heading capitalisation; runs
    build from the live page's own template instead (KS 12/01) — two templates in circulation.
55. PDF view-splitter shipped wrong headings ("25 subcontractors" on by-project) → counts now asserted (MANUAL §08).
56. Relative links became `file:///tmp/…` in PDFs → absolute-link rewrite + assertion (MANUAL §08).
57. Footer recomputed by a script that didn't exist → shipped wrong once (MANUAL §11).
58. Duplicate guard missed linked refs → fixed; status rank missing statuses → fixed; snapshot hardcoded → fixed (MANUAL §11).
59. Hand-aged rows ("7d past") inflated overdue vs computed aging (KS Baseline).
60. Stale snapshot date (10/16) makes the "overdue" figure wrong by weeks (MANUAL open question 4; KS).
61. 21 links point at an old artifact that can't be read (KS Baseline).
62. Apply session without Gmail can't check pay links (KS 11/18, 11/23, 11/24).
63. Bills keyed late with an old date never look "new" by date (MANUAL §04).
64. Sheet total − QB total ≠ what got paid (MANUAL §04).
65. Unattended run must not ask questions; unpushed findings don't exist (MANUAL §04).
66. Daily "no change" pings get the task turned off (MANUAL §04).
67. Same invoice number for two different bills from one vendor (TCM #093026) (KS 11/21).
68. Vendor "Unpaid Invoices" statements as a cross-check source (Snipps 12/02) (KS 12/03).
69. A gone bill may be "voided", not paid — owner knows (MANUAL §04).
70. Payment status VOIDED and $0 payments are dropped from matching (aphistory).

---

## 8. Deterministic code vs model judgement

### 8.1 Computed by code today
* **apsheet validate**: snapshot format; unique ids; status in vocabulary; project in list; vendor present; amount numeric;
  https links; payLink ⇒ payOnline; due or retainage; duplicate vendor+normalised-ref+amount.
* **apsheet build**: strips `_` fields; exactly one `/*DATA*/`; escapes `</`.
* **page JS**: aging (from snapshot/agingAsOf), totals, overdue, current, grouping, sort (group total desc, synthetic
  last, status rank then order), group totals, counts, footer text (status mix, unlinked rows, pay-online total), search,
  form state/answered counts, DB save, trigger fire.
* **apsheet pdfs + render**: per-view row count, sum, group-sum, grand total, id sets, link sets, title/subtitle checks,
  view visibility, relative-link check, PDF link annotations https. Refuses on any mismatch.
* **apsheet markup**: layout of markup PDF; refuses empty; https check.
* **aphistory**: dedupe bills by billId and payments by (vendor, ref, date, amount, memo); drop VOIDED and ≤ $0 payments;
  exclude vendors; `expected_bills` gate; vendor normalisation (strip punctuation and llc/inc/co/ltd/corp; prefix match if
  both > 5 chars); ref normalisation; **matching cascade**: (0) linkedBills → (1) ref token in payment memo (ref ≥ 2 chars;
  if < 3 chars only within −180…+400 days) → (2) exact cents, payment unused, in window → (3) combination of 2–8 of the
  vendor's unmatched paid bills (closest 18 by date, within 240 days) summing exactly to an unused payment → (4)
  confirmation email by invoice # or exact amount (same vendor or same first word) → (4b) unpaid bill whose ref matches a
  confirmation (amount equal to open or total, or confirmation amount null) = "open but confirmed paid"; classification of
  payment refs; "paid before 2025" bucket; future-date flags; check register; JSON counters (`matched`, `checks`,
  `online`, `warn_matched`, `starred`, `paid_2025plus_nopay`, `payments_unused`, `open_but_confirmed_paid`).

### 8.2 Done by the model's judgement today (no code)
* Finding emails (queries, paging, windows), deciding which attachments to open, reading PDFs/scans/photos/Word.
* Classifying each document (invoice / pay app / statement / bid / receipt / CO / photo / personal / overhead).
* Extracting vendor, ref, date, amount, project hint, "current payment due", retainage.
* Mapping email vendor names to QB vendor names and sheet names; avoiding collisions.
* All QB calls (aging per vendor, bills, payments), paging, and the **new/gone/changed** diff itself.
* Email ↔ QB reconciliation both directions, ±$1 tolerance, "possible duplicate", amount mismatch.
* Intake reconstruction and the 2-day rule (dates tracked in prose).
* Draw-package parsing (MATERIALS divider), funded detection, status-inference suggestions.
* Paid-but-no-check, To-print age, double-payment, unapplied flags (aphistory only counts some of these).
* Pay-link extraction from HTML.
* Checking the ignore list and "already checked" lists (prose search in KNOWN-STATE).
* Writing `why`, notes, project hints, markup keys; carrying unanswered items and drafts.
* Applying answers (JSON edits by hand), interpreting notes, adding projects.
* Deciding whether a run is "nothing changed"; composing the push.
* Rewriting KNOWN-STATE; publish/conflict handling.

### 8.3 Code that exists but is weaker than the docs claim
* aphistory's first docstring is stale (different CLI); the second is current.
* `deleted_bills` not used by the script.
* `in_window` for memo matches only applies to refs < 3 chars; long refs match a memo token at any date.
* Memo tokens include amounts ("INV # 805" for an $805 payment) — a numeric ref equal to an amount could false-match.
* apsheet duplicate guard lacks the promised vendor+amount+date check; refs that normalise to "" skip the guard.
* UNAPPLIED payments are matched like applied ones in the history PDF; the flag lives only in the model's notes.

---

## 9. Gaps and fragilities (what breaks for another company)

1. **All memory is prose.** Ignore list, checked items, follow-up dates, carried answers, open defects live in a 548-line
   append-only markdown file the model must re-read and rewrite every run. It already contradicts itself (BFS standing
   rule changed twice; "Last updated: 2026-11-23" in the middle; ignore list split across three headings). Needs tables.
2. **The diff is model work.** Nothing deterministic computes new/gone/changed from QB vs the list. The product must.
3. **No stable bill identity across sources.** Sheet ids (bNNN), QB billId/txnId, email message ids and refs are joined by
   hand. Product needs `bill.qb_bill_id`, `bill.source_message_id`, `attachment_hash`.
4. **Ultra's vocabulary baked into code**: statuses, project list, synthetic buckets, company name in PDF titles, "Unpaid
   Subcontractor Bills", "Nick" in prompts and markup text, Ultra in filenames.
5. **Mailbox assumptions**: one mailbox (Ricky) authenticated; other mailboxes (admin, Nicole) invisible; intake
   forwards by people who don't copy Ricky are invisible.
6. **QuickBooks-specific traps** (50-row cap, one filter per call, loose vendor search, no linkedBills, intake drafts) are
   written as connector folklore; another accounting system (or a different QB tool) changes all of them.
7. **Aging basis unresolved** (snapshot vs today); snapshot stuck at 10/16 for 7 weeks → overdue figure misleading.
8. **"Sub payables" vs "all A/P" scope** was inferred, never stated, then reversed ("every invoice"). A new company needs
   this asked on day one.
9. **Statement vendors** need an owner-entered number; there is no flow to request it; Ace has had no line for weeks.
10. **Status assignment is fully manual**; draw-funding inference was introduced once by an admin session. No product
    link between draws (Playbook 4) and bill statuses.
11. **Two parallel templates** (tools/template.html vs live page) and two status rank tables (MANUAL vs code).
12. **Apply job has no Gmail/QB** — cannot verify, cannot fetch pay links; relies on the markup item being complete.
13. **Form limitations**: no free-text/new project, no PERSONAL/Paid status, no "notes-only" display, no undo of Ignore,
    no "Fixed" on QB notes; notes repeat daily with no state.
14. **Trigger fired from the browser** through a connector permission the owner may not have → fallback to next morning.
15. **Publish conflicts** between daily and apply jobs on the same artifact.
16. **Time windows are relative to "last run" that is only written in prose** ("Email 12/05 16:35Z – 12/06 16:35Z").
17. **Implicit knowledge not written anywhere as a rule**: that overhead/personal bills are noted not flagged; that receipts
    for card-paid purchases are skipped; that a sales order is not an invoice; that "Finish your payment" means unpaid;
    that internal (unsent) draws don't change status; that re-sent identical draw PDFs needn't be reopened; that a "Remove"
    comment also means "ignore forever"; how to treat a status-only answer; that notes with claims are verified not applied.
18. **Who pays / who gets notified / who approves** is not modelled; push goes to the trigger owner's account.
19. **Backfill** (8/1, 4,091 attachments) was a one-off manual job; a new company needs it as the first run, with limits
    (time, cost, size).
20. **Cost and scale**: ~50–60 threads/day, draw packages of 200 pages; opening every attachment is expensive.
21. **Hard stops rely on the model obeying text** (never publish untied, never invent a link) — partially enforced by code
    (apsheet), partially not (invent a project via notes was allowed).
22. **Credential/identity data in prose**: KNOWN-STATE holds Gmail thread URLs with a user's mailbox name; the product
    must store message ids, not URLs with identities.
23. **Retainage, deposits, partial payments, vendor credits** are handled ad hoc in notes and amounts; no fields.
24. **"Changed" list** (amount changed in QB, memo stale) has no structured output.
25. **No test fixtures** — correctness is checked by the owner noticing ("make sure that never happens again").

---

## 10. Proposed product spec outline — "Playbook 1: Unpaid bills"

### 10.1 Inputs
* Connections: Gmail (one or more mailboxes, read-only), QuickBooks Online (read-only in v1).
* Company rules (settings, see 10.6).
* State tables (all company-scoped, RLS): `ap_bill` (the list), `ap_document` (every email attachment seen, with
  classification + extraction + outcome), `ap_qb_bill` (mirror of QB bills, any status), `ap_qb_payment` (mirror of bill
  payments), `ap_confirmation` (payment-confirmation emails), `ap_decision` (every owner answer, immutable), `ap_ignore`
  (bill- or vendor-scoped), `ap_issue` (QuickBooks to-dos with open/fixed/ignored), `ap_follow_up` (dated re-checks),
  `vendor_rule` (include/flag/statement/payroll/exclude + aliases + collision list), `project` + `project_alias`,
  `playbook_run` (log + counters + window). Each needs a DATA-MAP row; no C3 data (pay links are URLs — store, but treat
  as sensitive; never bank details).

### 10.2 Schedule
* Daily at a company-chosen time (Ultra 09:30 local), plus "Run now". Apply happens immediately on each card tap (no
  separate apply job, no artifact publish).
* First run: backfill N days (default 45; option "since <date>") with a progress view.

### 10.3 Steps (code unless marked AI)
1. Load state; compute window = last successful run end − 3 days (first run of week 14 days; first run = backfill).
2. Sync QuickBooks: bills (bill date ≥ as_of − 30, all statuses, full paging) upsert by id; re-read bills with new
   payments; payments (≥ as_of − 3) dedupe; detect deleted bills.
3. Gmail: run the four sweep queries + attachment listing + intake-sent query (45 days) + confirmations `in:anywhere`;
   all pages; inbox + sent; skip statement-vendor senders and logos (< 50 KB inline images).
4. AI: classify and extract every new attachment (dedupe by content hash); pay-app rules; draw-package parsing with
   MATERIALS divider; bid/quote detection; pay-link extraction from HTML (newest email wins).
5. Code: reconcile each document → QB bill (vendor alias + normalised ref + amount ± $1) → QB payment (memo tokens,
   exact, sums) → confirmation → list row → ignore list. Outcome enum: on_list / qb_open / qb_paid / paid_no_bill /
   not_in_qb / ignored / not_invoice.
6. Code: reverse check — QB bills created/changed since last run with no document → issue.
7. Code: diff list vs QB/payments/confirmations → candidates new / gone (paid by check, paid online with exact-invoice
   confirmation, voided/deleted) / changed (amount, memo stale, now in QB).
8. Code: payment integrity — To print > 2 days, blank/odd ref, paid-no-payment, double payment, unapplied, open-but-
   confirmed-paid, reused check #, future dates, $0 bills, duplicates (same vendor+amount, two numbers; same number
   twice), amount mismatches, intake 2-day rule, deleted bills.
9. Code: follow-ups due today re-checked; issues auto-closed when QB shows them fixed.
10. Code: totals/aging recomputed from data (no "views" to tie; one table).
11. Notify once if anything needs a person; quiet otherwise. Run log always written (counts: attachments found/opened/
    invoices/matched/not in QB/mismatched; payments; confirmations; pay links added).

### 10.4 Outputs
* **Unpaid bills page**: two groupings (by vendor, by project) of one table; columns Project|Vendor · Invoiced · Due ·
  Invoice # (linked) · Aging · Amount · Billing status; badges NEW / Pay online; group tags & notes (draws); totals,
  overdue, current, count, pay-online total, unlinked list, status mix; search.
* **PDF exports**: by vendor, by project (same as page; link annotations https), every bill + check # history + check
  register (vendor-excluded per settings), optional "email invoice check" report for the backfill.
* **Cards** (10.5), **QuickBooks to-do list** (issues), **run log** with "why did you flag this?" sources.

### 10.5 Cards and buttons
| Card | Shows | Buttons | Effect |
|---|---|---|---|
| New bill | vendor, ref (link), date, due, amount, "invoice says <project>", why, pay link | Project picker (+ **New project…**), Status picker (company list), Notes, **Add**, **Ignore** (this bill), **Always ignore this vendor** | Add creates row; Ignore writes ap_ignore; vendor-ignore writes vendor_rule |
| Looks paid (gone) | vendor, ref, project, amount, evidence (check # / confirmation email / not in A/P) | **Paid — remove**, **Voided — remove**, **Keep**, **Ignore** | remove / keep / keep + stop listing |
| Not in QuickBooks | document + "forwarded <date>, not in QB" or "never forwarded" | **Open document**, **I entered it**, **Ignore** | follow-up re-check, auto-close when QB shows it |
| QuickBooks problem | kind (To print, no check #, unapplied, double payment, paid-no-payment, duplicate, amount mismatch, bid in A/P, open but paid online, deleted bill) | **Open in QuickBooks**, **Fixed**, **Ignore** | issue state; auto-verify next run |
| Couldn't read | file, sender, date, reason | **Open**, **It's not a bill**, **It's a bill → (new bill card)** | |
| Draw funded? | draw, lines on list | **Mark these Billed and funded**, **Not yet** | restatus exactly those rows |
| Statement total | vendor, latest statement seen | amount entry + date, **Save** | edits the single statement line |
| Question | company-rule question | one-tap answers, **Ask me later** | company_rules |
* Partial answers persist (no "submit" step needed); every tap is logged in `ap_decision` with who/when; Ignore has Undo.

### 10.6 Settings / questions (asked once, editable on Company rules)
1. Which mailbox(es) receive invoices? (multi) — and "do invoices for some vendors go to another mailbox?"
2. Do you forward bills to QuickBooks' email intake? (enables 2-day rule)
3. What should this list cover: subcontractors only, or every vendor bill? (default: every invoice flagged)
4. Statement vendors: which, and do you want one line (which number: whole balance / current / bucket) or none?
5. Payroll crews who send invoices (pick from vendors) → never bills.
6. Vendors to always leave off / overhead to leave off?
7. Payment terms: standard net N from invoice date regardless of invoice? (Ultra: net 30)
8. Aging: from today (recommended) or a fixed snapshot date?
9. Billing statuses you use (default list incl. "Paid by someone else", "On hold", "Personal").
10. Projects list + aliases (import from QB customers/projects where available; aliases learned from answers).
11. Do you only send a new draw after the previous one is funded? (enables status inference suggestions)
12. Who decides new bills / who gets the notice / who pays? (roles; notify list)
13. Start date for payment checks (default: connection date).
14. Backfill start date for the first run.

### 10.7 Hard stops (not configurable)
Never send/reply/forward/label/trash email; never write to QuickBooks in v1; never add, remove or restatus a bill without
a person's tap; never invent project, status, due date, amount or link; never mark paid on a portal/PM claim; never add a
bid/quote; never show a pay link not seen in the email/PDF; never re-flag an ignored item; never regenerate the list from
QuickBooks; links https only.

### 10.8 Tests (fixture mailbox + fake QuickBooks; expected cards/rows to the cent)
1. Plain PDF invoice, not in QB → New bill "NOT in QuickBooks", due = +30 even though "due on receipt".
2. Same invoice already a QB open bill, not on list → New bill "in A/P since …".
3. Pay app G702 with TOTAL DUE $12,466 / current due $8,202 / prior $4,264 on list → amount $8,202.
4. Pay app with "LESS AND EXCEPT PREVIOUS" → sub's TOTAL DUE, note says why.
5. Batch forward with 31 PDFs, #3 is a pay app → found.
6. Draw package: sub invoices, MATERIALS page, tickets, timesheets → only pre-divider lines; line not in QB and unpaid →
   New bill "billed to the owner in Draw N".
7. Draw "FUNDED" email → Draw funded? card for exactly its rows.
8. Bid PDF ("proposes to furnish") that QB turned into a bill → no New bill; QuickBooks problem "bid in A/P — delete".
9. Intake forward 3 days old, no QB bill → Not in QuickBooks "forwarded <date> … enter it by hand"; 1 day old → nothing.
10. Confirmation email in **Trash** for a list row → Looks paid card; QB bill still open → QuickBooks problem "open but
    paid online".
11. Vendor "has been paid" email without amount → matched by invoice #.
12. PM says "paid online", no confirmation → nothing removed.
13. QB payment check # with memo "INV # 4041" → Looks paid (check 1656).
14. Payment "To print" 1 day → nothing; 3 days → problem.
15. Payment blank ref, not online → "no check number".
16. Paid bill with no payment → problem.
17. Check + online confirmation same invoice → "possible double payment".
18. Unapplied payment → problem.
19. Two QB bills "03491" and "003491" same amount → duplicate problem; list carries one.
20. Same vendor + amount, two invoice numbers → possible duplicate.
21. Invoice $1 off from QB → matched with mismatch note.
22. Vendor credit nets the vendor negative → note naming the credit.
23. Partial online payment ($3,075 of $6,075) → row amount remains $3,000 only after owner confirms; problem if QB
    edited instead of payment.
24. Ignored bill re-sent by vendor → no card. Undo ignore → card returns.
25. Payroll-crew vendor invoice → no card, ever.
26. Statement-vendor invoices → no cards; statement total card only.
27. Collision: "Pro Services LLC" vs "Service Professionals" same ref → not matched.
28. Alias: "Peacock Res" → 306 N Willow hint.
29. Pay link: email with "View and pay" href + tracking pixel → only the href; "View details" only → none; two emails →
    newest href.
30. Word invoice → extracted; scanned PDF → OCR/vision; HEIC; 15 MB file → "couldn't read" card.
31. QB bill created since last run with no email anywhere → problem "no invoice found".
32. QB bill deleted → problem "vanished".
33. $0 invoice → not a bill.
34. Unanswered card stays across runs; answered on day 2 applies once.
35. Quiet day → no notification; run log written; history PDF refreshed.
36. Totals: list total equals sum of rows; grouping by vendor and by project equal; overdue computed from chosen basis.
37. Bill keyed late with an old date in QB → still detected as new (by id, not date).
38. Same ref, different amount, same vendor (TCM #093026) → two bills.

---

## Appendix — where PLAN (plan-playbooks.md) misses or misstates the sources

1. **Billing status is missing from the New-bill card.** PLAN's card is "pick the project → Add / Ignore"; the real form
   requires project **and** client billing status (8-value vocabulary incl. "Paid by other sub"), plus notes, and a
   bill is not added until both are given.
2. **No "New project" path.** Nick created three projects from the form/notes; PLAN only offers picking.
3. **"Andalo pays"** is not in the sources (Andalo created the routines; Nick pays online himself). Mark Needs input.
4. **"Comes off only with a confirmation"** applies to *online* payments; check payments (QB payment with check #) are
   listed as gone without any email. PLAN's wording could block check-paid removals.
5. **UNAPPLIED payments**, reused check numbers, deleted QB bills, $0 bills, future-dated bills, bid-in-A/P, amount
   mismatches, the reverse check (QB bill with no document) are not in PLAN's problem list.
6. **Net-30 due-date override, retainage, aging basis (snapshot vs today)** are absent.
7. **Draw packages**: MATERIALS divider, both-ways draw-line check, funded detection and status inference are absent from
   Playbook 1 (Playbook 4 only covers draws vs bills after the fact).
8. **"Review before you save" drafts / For-review reconstruction**, and the visibility limit (forwards that don't copy
   the mailbox) are absent.
9. **Statement vendors**: the carried number is owner-supplied and its basis changed twice; must never be compared to QB;
   Alpine Lumber (remit-to) excluded in history. PLAN just says "a person enters".
10. **Ignore needs Undo and vendor scope** (Par #3 was un-ignored; EAS is vendor-wide). Gone-item "Ignore" means keep on
    the list, not "never flag".
11. **Look-back windows** (last run − 3 days; 14 days first run of week; 45 days intake; confirmations as_of − 3) are
    absent; PLAN says "since the last run".
12. **Multiple mailboxes/senders** (sent mail, PM relays, admin mailbox) — PLAN asks for one mailbox.
13. **"Checked — don't re-report" memory and the attachment-count invariant** (opened = found) are absent.
14. **Partial payments, vendor credits, deposits, owner holds/disputes** are absent.
15. **The Every-bill + check # history PDF and check register** are mentioned only as "printout"; its matching cascade
    and "* = matched by amount" honesty marker should be specified.
16. **Answers that are notes/claims** ("all 225 bills paid today") must be verified, not applied — not covered.
17. Payment-check **start date** (Ultra 11/17 baseline) should be a setting.
