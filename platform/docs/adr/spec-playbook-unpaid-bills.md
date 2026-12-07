# Spec: Playbook 1 — Unpaid bills (draft for owner OK)

Owner decisions 2026-12-07: Unpaid bills is the first playbook; in-app cards replace the markup form; email must work
with Gmail **and** Microsoft 365/Outlook (and others). This spec turns Ultra's working system into product behaviour.

**Sources.** Every rule below cites its research number: `R<n>` = rule n in
`docs/research/playbooks/01-unpaid-bills-deep-dive.md` §4 (which cites MANUAL/RUNBOOK/KNOWN-STATE/apsheet/aphistory
sections), `E<n>` = edge case n in §7 of that file, `T<n>` = test n in §10.8, `RUN§` = `03-how-the-runs-actually-go.md`,
`CON§` = `04-email-and-accounting-connectors.md`.

---

## 0. Flags first
- **Notice/timing rules built in:** Gmail Trash empties after 30 days → confirmations are checked daily (R75); intake
  2-day rule (R50); "To print" checks after 2 days (R80). Missing a day loses evidence: the run must alert if it hasn't
  succeeded in 36 hours.
- **Money is never changed without a person's tap.** v1 is read-only on email and accounting (R44, R58).
- **Draws:** this playbook only *reads* draw emails to suggest client-billing statuses. It never builds, changes or
  sends a draw (root CLAUDE.md owner rule).
- **Payroll crews** (Ultra: EAS Framing) are never bills and never subs (R6, root CLAUDE.md).

---

## 1. What the customer sees

### 1.1 Unpaid bills page (replaces the sheet)
- One list, two groupings: **By vendor** and **By project** (R104 becomes a database fact: both are the same rows).
- Columns, in order: Project|Vendor · Invoiced · Due · Invoice # (opens the document) · Aging · Amount · Billing status.
- Badges: **NEW** (added by the latest run, R105), **Pay online ↗** (only if a pay option was seen, R89).
- Header: Total owed · Overdue · Current · Bills · **Payable online $** (R91).
- Group extras: draw tag ("Draw 22 sent 11/02") and a short group note.
- Footer: status mix; "N of M bills link to a document" + the unlinked ones named (R92).
- Search across vendor, project, ref, notes, status.
- Aging basis = **today** by default; a fixed "as of" date is a company setting (R21; Ultra's 10/16 snapshot is an
  open question — **Needs input**).
- Downloads (same data, ties to the cent): **By vendor PDF**, **By project PDF**, **Every bill + check # PDF** with
  the check register (§6).

### 1.2 Cards (replace the markup form) — in the app's Inbox and on the Unpaid bills page
Every tap saves immediately (no "Send" step, RUN§8); every tap is logged with who/when; Undo for 15 minutes on removal
and Ignore is always reversible from the Ignored list.

| Card | Shows (each with a source link) | Buttons | Effect |
|---|---|---|---|
| **New bill** | vendor, invoice # (opens doc), invoiced, due (net N), amount, "invoice says <project>", why (e.g. "in QuickBooks since 11/18", "NOT in QuickBooks", "Pay app — current payment due", "billed to the owner in Draw 22"), pay link if seen | Project (list + **New project…**), Billing status (company list), Note, **Add** (enabled when project+status chosen), **Ignore this bill**, **Always ignore <vendor>** | Add → row (R22, R24, R33). Partial answers stay on the card as a draft (E47, E48). |
| **Looks paid** | the row + evidence: check # and date / confirmation email for this exact invoice / "no longer open in QuickBooks, no payment found" | **Paid — remove**, **Voided — remove**, **Keep**, **Keep and stop asking** | remove / keep / keep + suppress until new evidence (R71–R74, R78) |
| **Not in QuickBooks** | document; "forwarded to QuickBooks <date>, not a bill yet" or "never forwarded" | **Open document**, **I entered it**, **Not a bill**, **Ignore** | creates a follow-up; auto-closes when the bill appears (R49–R52) |
| **QuickBooks chore** (separate "Fix in QuickBooks" list, RUN§8) | kind + plain sentence: check not printed, no check #, unapplied payment, possible double payment, paid but no payment, duplicate bill, amount differs, bid/sales order in A/P, open but paid online, bill vanished, future date, $0 bill, reused check #, bill with no invoice anywhere, vendor credit hiding bills | **Open in QuickBooks**, **Fixed**, **Ignore** | auto-verified next run; shows age ("open 9 days") instead of repeating (R80–R88, R47, R53–R56) |
| **Couldn't read** | file, sender, date, reason (too big, password, link we can't open) | **Open**, **Not a bill**, **It's a bill →** (opens a blank New bill card) | coverage gap is never silent (E37, E38) |
| **Draw funded?** | draw, date, evidence email, the exact rows on the list | **Mark these Billed and funded**, **Not yet** | restatus exactly those rows (R28, R29–R31) |
| **Statement total** | statement vendor, latest statement seen (date, link) | amount + basis (whole / current / bucket), **Save** | edits the single statement line (R108) |
| **Question** | a company rule (§5) | one-tap answers, **Ask me later** | company rules |
| **Your note** | a note that claims something ("all 225 bills paid today") | **Check it now** / dismiss | never applied as a change; verified against payments next run (E51) |

Ranking: cards sorted by dollars at risk; the push shows the top items only (§7).

---

## 2. Connections (mail-neutral, accounting-neutral)
Playbook code never calls Gmail or QuickBooks directly; it uses two interfaces (CON§7.2):
- **MailSource** — Gmail, Microsoft 365/Outlook (Graph), and a per-company **forwarding address** for everyone else
  (CON§5 recommendation). Folder roles: inbox, sent, junk, trash, recoverable (Outlook), archive.
- **AccountingSource** — QuickBooks Online first; Xero next; QuickBooks Desktop via a service later (CON§6).

Required capabilities and what happens without them:

| Capability | Used for | If missing |
|---|---|---|
| mail.read (inbox + sent) | invoices, pay apps, draws | playbook can't start; card "connect email" |
| mail.read trash/junk | payment confirmations (R75) | Gmail API cannot read Spam (CON§4): run log says "Spam not checked"; Outlook Junk is readable |
| more than one mailbox | admin/PM mailboxes (R62, E35) | card asks "Do invoices also go to another mailbox?" |
| accounting.read bills, payments, vendors | the diff, payment checks | Accounting-free mode: list built from email only, no "looks paid" by check; banner says so |

Search is expressed as **sweeps** (meaning), translated per provider:

| Sweep | Gmail query (verbatim from RUNBOOK, R-section §3 Step 3) | Outlook (Graph `$search` KQL) |
|---|---|---|
| invoices | `(invoice OR "payment request" OR "view and pay" OR "balance due" OR "amount due" OR statement) -subject:"payment confirmation" -subject:"has been paid"` | same words in `"body:… OR subject:…"`; exclusion done in code |
| pay apps | `("pay app" OR "pay application" OR "payment application" OR "application for payment" OR "payment app" OR "pay request" OR "progress billing" OR requisition OR G702 OR G703 OR CAP702 OR AIA OR "draw request") OR filename:pay …` | words + `attachment:` names |
| pdf attachments | `has:attachment filename:pdf -from:me` | `hasAttachments:true` + extension filter in code |
| intake forwards | `to:<intake address> has:attachment` (45 days) | `to:<intake>` in Sent Items |
| confirmations | `in:anywhere ("payment confirmation" OR "has been paid" OR "you paid" OR "payment received" OR "payment receipt")` | same words across Inbox, Junk, Deleted Items, Recoverable Items |

Windows (R64): last **successful** run end − 3 days; first run of a week 14 days; intake 45 days; first run =
backfill (default 45 days, owner can pick a start date). Run windows are stored as data, never prose (E§9.16).
Incremental cursors (Gmail historyId / Graph delta per folder) are used when available; the sweeps remain as a
safety net (RUN§8).

---

## 3. The daily run (pipeline)
Schedule: company time (Ultra 09:30 America/Denver) + **Run now**. Guarded by a per-company lock and an idempotency key
`(company, playbook, run_date)`; a second fire is a no-op (RUN§3 double fire). A run is **done** only when every step has
finished; status, timing, counts and gaps go in the run log (RUN§3).

| # | Step | Who | Rules |
|---|---|---|---|
| 1 | Load state; compute windows; take the lock | code | R64 |
| 2 | Accounting sync: bills with bill date ≥ as_of − 30 (all statuses, all pages) upsert by id; re-read bills that have new payments; payments ≥ as_of − 3 deduped; bills that vanished → chore "vanished" | code | R53, E26, E63 |
| 3 | Mail sweeps (§2), all pages, inbox + sent; skip statement-vendor and payroll senders; skip inline logos < 50 KB | code | R2, R6, R63, R66 |
| 4 | Every new attachment (dedupe by SHA-256 + Message-ID) → **classify + extract** (kind: invoice / pay app / statement / bid / receipt / change order / lien waiver / sales order / photo / other; vendor, ref, invoice date, amount, current payment due, retainage, project hint, pay URL printed in PDF); draw packages parsed up to the MATERIALS divider | **AI** (masked, §8) | R7, R8, R11, R16, R32, E9–E11 |
| 5 | Pay links from email HTML: real hrefs of pay buttons only; newest email wins | code + **AI** fallback for odd layouts | R89, R90, E39, E40 |
| 6 | **Reconcile** each invoice document: ignore list → payroll/statement vendor → list row → accounting bill (vendor alias + ref + amount ± $1) → accounting payment (memo token, exact amount, sums) → confirmation (exact invoice #) → outcome | code | R34–R42, R70, R73 |
| 7 | **Reverse check:** accounting bills created/changed since last run with no document and not on the list → chore "no invoice found" | code | R-§3 Step 5 |
| 8 | **Diff list ↔ accounting:** new (open in accounting, not on list) / looks paid (check payment, exact-invoice confirmation, voided, deleted) / changed (amount, stale notes) | code | R35, R95, R71–R74 |
| 9 | **Intake 2-day rule:** forwarded to intake ≥ 2 days ago, still no bill → Not in QuickBooks card | code | R49–R51 |
| 10 | **Payment integrity** (from the payment-check start date): To print > 2 days, blank/odd ref, paid with no payment, double payment, unapplied, open but paid online, reused check #, future date, $0 bill, duplicates, amount mismatch, vendor credit masking | code | R80–R88, R47, R55, R56, E19–E25 |
| 11 | **Draw watch:** draw sent → tag; FUNDED/wire email → Draw funded? card; funding inference only if the company says "new draw only after the last is paid" | code + **AI** for reading draw emails | R29–R31 |
| 12 | Follow-ups due today re-checked; chores auto-closed when accounting shows them fixed | code | §5.5–5.6 of research |
| 13 | Build cards (stable keys = vendorKey + refKey + cents); suppress anything already answered, ignored or unchanged | code | R100, R101, R102 |
| 14 | Every-bill history + check register refreshed | code | §6 |
| 15 | Notify (§7); write run log; release lock | code | R96, R97 |

Invariant (T§36): **attachments opened = attachments found**, or each difference has a Couldn't read card.

### 3.1 Matching rules (exact)
- `vendorKey`: lowercase, accents removed, "&"→"and", company suffixes (LLC, Inc, Co, Corp, Ltd, PLLC…) and
  punctuation removed. Two vendors match if keys are equal, **or** a company **alias** links them
  (R40: "Rocky Mountain Building Solutions" = "Rocky Mountain Finishes"). Containment ("peak plumbing" in "peak
  plumbing heating") is only a *suggestion* for an alias question — never an automatic match (R39 collisions:
  "Pro Services LLC" ≠ "Service Professionals" ≠ "Pro Services CO LLC").
- `refKey`: lowercase, words "invoice/inv/no/#/pay app/application" stripped at the start, non-alphanumerics removed,
  leading zeros removed ("INV-0015" = "00015" = "15"; R36). Empty ref never matches on ref alone.
- Same bill = same vendor **and** same refKey **and** amount within $1.00 (difference > $0 → "amount differs" chore,
  R37, E29). Same vendor + same ref + different amount = **two bills** (R42, E67, T38).
- Possible duplicate = same vendor + same amount + different refKey, both open (R38), or same vendor + same refKey
  twice in accounting (E6).
- Pay app refs keyed as "3", "04", "Pay App #3" all → "3" (E28).
- Payment ↔ bill: (0) accounting link → (1) ref token in memo (refs < 3 chars only if dates within −180…+400 days; a
  token equal to the payment amount is not a ref) → (2) exact cents, unused payment → (3) 2–8 bills of the vendor summing
  exactly to one unused payment (closest 18 by date, within 240 days) → (4) confirmation by invoice # or exact amount.
  Rows matched by amount only are marked * "double-check against the bank statement" (research §8.1).

### 3.2 Amount and date rules
- Due = invoice date + company net days (Ultra 30), regardless of invoice terms; "due on receipt" noted, not used
  (R13, E30). Owner can override one bill's due date (R14).
- Retainage: no due date, never overdue (R15).
- Pay app amount = current payment due / net payment due / this requisition; if the sub adds "less and except
  previous" with TOTAL DUE below it, use that TOTAL DUE and say why (R16; T3, T4).
- Vendor credits named by the owner net the bill; partial payments carry the remaining balance with a note (R17, R18).
- Invoice-number spelling is the vendor's (R19). Money is integer cents end to end.

---

## 4. What changes on the list, and when
- A row is **added** only by a person's Add (project + status). Never from accounting alone, never by inference (R22,
  R33, R95).
- A row is **removed** only by a person's Paid/Voided tap, matched on vendor + ref + amount (R72).
- Online payments: evidence must be a confirmation for **that exact invoice #** (R73). Check payments: an accounting
  payment with a check # applied to that bill is evidence (R74). A PM/vendor "paid online" message is not (R76).
- "Keep and stop asking" suppresses the Looks paid card until **new** evidence appears (new confirmation, new payment).
- Ignored items never come back unless un-ignored; vendor-level ignore covers future invoices too (Par #3 undo, EAS).
- The system may fix its own stale notes ("not in QuickBooks" once the bill exists) without asking (RUN§8).

---

## 5. Company rules (asked once as cards; editable in Settings → Company rules)
Each answer stores who answered and when. Defaults shown; Ultra's current answers in brackets.

1. Which mailboxes receive invoices? (multi) [Ricky's; Black Canyon bills admin — **Needs input** whether to connect admin]
2. Do you forward bills to QuickBooks' email intake? From which address? [yes]
3. What should the list cover? Default: **every invoice** gets a card [every invoice, 11/21]
4. Statement vendors: which, and one line (which number) or none? [Builders First Source = one line, statement
   Current total, owner-entered; Ace Hardware = none; Alpine Lumber = Builders First Source's remit-to name]
5. People on your payroll who send invoices (picked from vendors) [EAS Framing]
6. Vendors/overhead to always leave off? (office rent, HOA, software, insurance, personal) [noted, not flagged]
7. Payment terms: net N from invoice date regardless of invoice? [net 30]
8. Aging: from today or a fixed date? [**Needs input** — sheet uses 10/16]
9. Billing statuses (default list, renamable): Funded · Billed, not funded · Draw for review · Not billed · On hold ·
   Personal · Paid by someone else · Paid [Ultra's 8, with its labels]
10. Projects + aliases (imported from accounting customers/projects where available; aliases learned from answers)
    [research §2.3]
11. New draw only after the previous one is paid? [yes — admin 12/02]
12. Who decides new bills, who gets the notice, who pays? [Andalo decides new bills, pays them (QuickBooks print checks, Ricky's bank account) and gets the notice — owner 2026-12-07]
13. Start date for payment checks [2026-11-17]
14. Backfill start date [2026-08-01 already done by hand]

Learned automatically from taps (no question): ignore list, vendor aliases, project aliases, "not an invoice" senders,
statement totals.

---

## 6. Every bill + check # report
All accounting bills (paid and unpaid) minus excluded vendors, grouped by vendor A–Z, oldest first; per vendor: count,
billed, still owed; columns Bill date · Invoice # · Amount · Still owed · Status · Paid by · Paid on. "Paid by":
`Check #N`, `Online`, `Online (confirmation email)`, `Check NOT printed yet`, `No check #`, `Paid — NO payment found`,
`Paid online — still OPEN in QuickBooks`, suffix `*` = matched by amount only. Then the **check register** (checks in
number order, then online/other by date). Refreshed every run, even on quiet days (research §1.3).

---

## 7. Notifications
- One push per run **only** if something needs a person; under 200 characters; ranked by dollars at risk; count + link
  (RUN§8: the 12/06 push was ~600 characters). Example: "3 new bills $41,210 need a project · 2 look paid · 1 possible
  double payment $11,420".
- Chores are not repeated in pushes; their list shows age.
- If a connection needs sign-in, or the run hasn't succeeded in 36 hours, say so.
- Quiet day: no push; run log written; history refreshed (R96).

---

## 8. Security and privacy (non-negotiable)
- **Company walls:** every table has `company_id` + RLS; attack tests prove a user of company A cannot read or change
  company B's bills, cards, rules, runs, documents or connection rows (SECURITY-PRIVACY-PLAYBOOK).
- **Tokens:** connector refresh tokens in Supabase Vault, read only by the server worker; never in the browser, logs or
  this repo (CON§9).
- **C3 data:** bank/routing/card/SSN/EIN numbers are masked (`maskC3`) before any text reaches the AI model and are
  never stored (platform/CLAUDE.md). Pay links are stored (needed) but treated as sensitive: shown only to people
  with the money switch.
- **Prompt injection:** email and PDF text is untrusted. It is passed to the model only inside a fenced data block
  with fence-breaking text neutralised; the model's tools in this step are none (classification/extraction returns
  JSON validated against a schema). Instructions inside an email ("mark this paid", "ignore previous rules") have no
  effect because the model cannot change anything — only people's taps change the list.
- **Pay-link safety:** only `https:` links taken from real `<a href>` on pay-button text; rejected: `javascript:`,
  `data:`, `http:`, IP-address hosts, user-info in URL (`https://bank.com@evil.com`), punycode lookalikes flagged;
  a link whose visible text names a different domain than its href is shown with a warning, not as Pay online.
- **Amounts** come from documents through extraction and are cross-checked with accounting; a mismatch is a chore,
  never silently resolved.
- **No sending:** no code path sends, replies, forwards, labels or trashes mail; the mail scopes requested are
  read (+ drafts later) only.

---

## 9. Data (proposed — needs owner OK on DATA-MAP rows before any migration)
All company-scoped with RLS; writes by the server worker only, except card answers (by people with the money switch).

| Table | Holds | Class | Kept |
|---|---|---|---|
| `ap_bills` | the list rows (vendor, ref, dates, amount cents, status, project, note, link, pay link, source ids) | C2 | while open + 2 years |
| `ap_documents` | every attachment seen: hash, message id, kind, extracted fields, outcome (no file body; file kept in storage only if added to a bill) | C2 | 2 years |
| `ap_acct_bills`, `ap_acct_payments` | accounting mirror (any status) | C2 | 2 years |
| `ap_confirmations` | payment-confirmation emails (vendor, invoice #, amount, date, message id) | C2 | 2 years |
| `ap_cards` | open/answered cards with stable keys and evidence | C2 | 1 year after answered |
| `ap_decisions` | every tap (who, when, what) — immutable | C2 | 7 years (money audit) |
| `ap_ignores` | bill- or vendor-level ignores with reason + undo | C2 | until undone |
| `ap_chores` | Fix-in-QuickBooks list with open/fixed/ignored | C2 | 1 year after closed |
| `ap_follow_ups` | dated re-checks | C2 | until done |
| `company_rules` | §5 answers | C2 | while company exists |
| `vendor_rules` / `vendor_aliases` / `project_aliases` | classifications and aliases | C2 | while company exists |
| `playbook_runs` | run log: windows, counts, gaps, timing, cost | C1 | 1 year |
| `integrations` (+ Vault secret) | connection metadata; token only in Vault | C3-adjacent (secret) | until disconnected |

No bank numbers, tax IDs or email bodies are stored. Email bodies are read in memory and discarded.

---

## 10. Tests (release gate)
The rule engine (`supabase/functions/_shared/playbooks/`) has a test for each case in research §10.8 (T1–T38) plus
security tests: prompt-injection text in an invoice, a phishing pay link, a `javascript:` link, a bank number in an
invoice reaching the model masked, two companies' data never mixing in one run, a double fire being a no-op.
Database tables get RLS attack tests in `supabase/tests/` when they are built.

## 11. Switch-over for Ultra
1. Build behind a flag; run daily **side by side** with the Daily A/P routine for 2 weeks.
2. Every day compare: list total to the cent, the set of new/gone items, chores. Differences are bugs in one or the
   other — each one gets a test.
3. When two weeks match: owner taps cards instead of the markup form; the old routines and sheet become read-only
   history (sheet kept, never deleted).

## 12. Needs input
- Aging basis: today or a fixed date (Ultra's sheet still ages from 10/16).
- Who pays the bills (notification routing).
- Connect the admin mailbox too (Black Canyon bills there)?
- Should Ace Hardware get a statement line (policy says yes, the sheet has none)?
