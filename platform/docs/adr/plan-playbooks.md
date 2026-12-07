# Plan: built-in playbooks — "connect your tools and it just works" (draft for owner OK)

Owner, 2026-12-07: "All the instructions and rules you're running for the hourly project update, and including my
unpaid bills report … every little thing that goes into those things needs to be how the website/app functions when
people connect their tools. And once they connect their tools, it should automatically start doing it … I don't know
how I'm going to sell this to some older guy … It kind of just needs to be something that works."

## The idea in one paragraph
Today Ultra's daily jobs run as long written instructions (Claude routines) that only work because someone wrote them
and keeps them up to date. A customer will never do that. So each of those jobs becomes a **built-in playbook**: the
steps and rules are part of the product, on by default, and start the moment a company connects Gmail and QuickBooks.
Nobody writes instructions. The few things that differ from company to company are asked **once, as a plain
question card** ("Is EAS Framing your own crew or a subcontractor?") and remembered. Every result shows up as cards in
one place with one-tap answers, and every answer teaches it ("Ignore" means never flag that again).

## Where the rules come from (sources)
| Today (Ultra only) | Source | Becomes |
|---|---|---|
| Daily A/P update, 9:30 am | routine "Daily A/P update"; sheet ops/RUNBOOK.md, MANUAL.md, KNOWN-STATE.md | Playbook 1 — Unpaid bills |
| Apply A/P markup (on demand) | routine "Apply A/P markup" | the answer buttons on Playbook 1 cards |
| Evening project update (daily, full on Sunday) | routine "Projects app — evening update"; artifact ops/RULES.md, RUNBOOK.md, AGENTS.md | Playbook 2 — Project update (+ weekly full check) |
| Plan-set import (Dec 6, by hand) | docs/runbooks/plan-sets.md | Playbook 3 — Plans & documents from email |
| Draw check / payment check (inside the evening update) | same as above, RUNBOOK §3 | Playbook 4 — Draws & payments watch |
| Hub sync hourly / full | docs/runbooks/hub-two-way-sync.md | **Not a product feature.** Only exists because Ultra still has the old Projects artifact; retires when the artifact does. |
| Nightly tests, weekly AI testers | routines of those names | Internal (our quality checks), not customer-facing |
| Field Notes weekly post | routine of that name | Maybe later ("marketing helper"); out of scope |

## The playbooks

### 1. Unpaid bills (needs Gmail + QuickBooks) — every morning
What it does, with no setup (each line is an existing Ultra rule, generalized):
1. Reads every new email since the last run and **opens every attachment** (every PDF page; scans and photos looked at;
   multi-invoice packages line by line).
2. Treats **pay applications as invoices** (pay app, AIA G702/G703, application for payment, progress billing,
   requisition, a sub's "Draw #N"); the amount is the current payment due.
3. **Reconciles both ways with QuickBooks:** invoice in email but no bill in QuickBooks → card; new bill in QuickBooks
   not on the list → added. Checks bills of any status, bill payments (memo "INV #…") and confirmation emails before
   calling anything missing.
4. **Forwarded-to-QuickBooks check:** an invoice forwarded to the QuickBooks intake address that still isn't a bill
   2 days later → card "forwarded <date> but never made it into QuickBooks — enter it by hand."
5. **Paid online?** Searches payment confirmations in all mail including Trash and Spam (Trash empties after 30 days,
   so this runs daily). A bill comes off the list only with a confirmation for that exact invoice, and only after a
   person taps "Yes, paid".
6. **Pay links:** if the email has a real "pay online" link, it goes on the bill (taken from the email, never guessed).
7. **Problems flagged:** bills marked paid with no payment, payments "To print" after 2 days, payments with no check #
   that aren't online, possible double payments, duplicate bills, bills still open in QuickBooks that a confirmation
   shows paid.
8. **Statement vendors** (lumber yard, hardware store accounts) are not flagged invoice by invoice; their line is the
   statement total a person enters.
9. Produces the unpaid list (by subcontractor and by project) and an "every bill + check #" printout, refreshed daily.
10. Notifies once, leading with what needs a person; says nothing on a quiet day.

The cards (replacing the markup form): **New bill → pick the project → Add / Ignore**; **Looks paid → Yes, paid /
Keep / Ignore**; **Problem → Open / Fixed / Ignore**. "Ignore" is remembered forever for that vendor + ref + amount.

### 2. Project update (needs Gmail; QuickBooks and Dropbox/Drive if connected) — every evening, full check Sunday
1. Reads new job email and files since the last run; links each fact to its project with the source (email + date,
   page).
2. Proposes updates as cards: a new inspection date, a changed phase date, an RFI answer, a selection decision.
   **Schedules are only drafted** — written after a person approves.
3. Never overwrites something a person typed; never deletes; anything it is unsure about becomes a "Needs your call"
   card.
4. Sunday: full check of every open item and the last 45 days of email (the weekly audit, done by the product).

### 3. Plans & documents from email (needs Gmail; Drive/Dropbox optional)
Architect or engineer sends a plan set → it reads the title block (project, discipline, revision, date) → card
"Add *Architectural Rev C* to 225 N Willow → Documents? The old Rev B becomes 'superseded'." → Approve.

### 4. Draws & payments watch (needs QuickBooks; Gmail for "sent" proof)
- When a draw is sent to the client, it checks the draw against the bills it covers and records it as "submitted" with
  its source. **It never builds, changes or sends a draw** (company setting: who builds draws).
- When a draw is funded, it checks that every bill in it actually gets paid, and flags what's still open after N days.

### 5. Morning brief (no connector needed; better with them)
What's due today/this week, inspections tomorrow, bills due, items waiting on a person. Phone push + optional email.

## The few things that differ by company — asked, not written
Asked as one-tap cards during the first run or the first time it matters. All answers live on one **Company rules**
page in Settings, pre-filled, editable, each with "asked on <date> · answered by <name>".

| Question card | Ultra's answer (today's rules) |
|---|---|
| "These people are paid through payroll, not as subs — right?" (picked from QuickBooks employees + vendors who look like crews) | EAS Framing = our crew: never a bill, never a sub, no lien waiver needed |
| "Which vendors send a monthly statement instead of invoices?" | Builders First Source, Ace Hardware |
| "Which mailbox gets invoices?" | Ricky's mailbox |
| "Do you forward bills to QuickBooks' intake email?" | Yes (and it's unreliable — hence rule 1.4) |
| "Who builds and sends draws?" | Nicole — the app only records sent draws as "submitted" |
| "Who pays the bills? Who approves new bills?" | Andalo decides, pays and gets the notice (owner 2026-12-07) |
| "Who gets the morning notice?" | Needs input |

Anything a person answers on a card ("Ignore", "this vendor is a crew", "this project is 306 N Willow") is saved as a
company rule with its date, so the next run already knows.

## First run ("connect and it starts")
1. Settings → Connections → **Connect Gmail**, **Connect QuickBooks** (Google/Intuit sign-in; we never see passwords).
2. Right away: "Reading the last 45 days of email and your open bills… (about N minutes)". A progress bar, not a chat.
3. Results page: "Here's what I found" — unpaid bills by project, items that look wrong, plan sets found — as cards.
4. 3–5 question cards (the table above). Skipping is fine; it asks again when it matters.
5. "From now on I'll do this every morning and evening. You'll get one notice when something needs you." Each
   playbook has an on/off switch and a time; nothing else to set.

## How it's built (so it is reliable, not a long prompt)
- Each playbook is **product code** with fixed steps (scheduled with pg_cron → Edge Function). The AI model is used
  only where judgment is needed: reading an invoice PDF, matching an email to a project, reading a title block.
  Matching, totals and "is it paid" are computed by code from QuickBooks data, so numbers are never made up.
- The rules above are written once as a **versioned playbook spec** in the repo with tests (a fixture mailbox and a
  fake QuickBooks with known answers, e.g. a pay app, a forwarded bill that never arrived, a confirmation in Trash).
  A change to a rule must pass those tests — the same way Ultra's routines are checked today, but automatic.
- Company answers live in a **company_rules** table (company-scoped, RLS); every run writes a **run log** (what it
  read, what it found, ok/not ok and why) visible to the owner.
- Hard stops built in, not configurable: never send email, never change money without a person's tap, never delete,
  never invent a number, project, date or link; judgment calls become cards.
- Same cards and approval flow as the assistant (plan-assistant-v2 phase B/C), so the chat and the playbooks feel like
  one product. In the chat: "why did you flag this?" answers from the run log with sources.

## Order (fits the v2 plan)
A readable/faster chat → B actions + approval cards → D Gmail + QuickBooks connections → **Playbook 1 Unpaid bills**
(Ultra runs it side by side with today's routine for 2 weeks; results must match the sheet to the cent before we turn
the old routine off) → Playbook 3 Plans → Playbook 2 Project update → 4 Draws → 5 Morning brief.

## Before other companies can use it
- Gmail's read access is a Google "restricted scope": brand verification + security review (CASA), about 2–4 months.
  Start the paperwork early (docs/research/assistant-v2/04-connectors-and-notifications.md).
- Intuit app review for QuickBooks.
- New tables (company_rules, playbook runs, connector tokens) need DATA-MAP rows and the owner's OK before any code.
- Cost per company per day: Needs measuring on Ultra's real volume (side-by-side run) before we set prices.

## Detailed specs (2026-12-07 night)
- `spec-playbook-unpaid-bills.md` — Playbook 1 in full, every rule sourced to the research.
- `spec-playbooks-next.md` — Plans & documents, Draws & payments watch, Project update, Weekly check, Morning brief.
- `spec-connectors.md` — every service in order (email → accounting → Dropbox → calendars → Drive → Notion → e-sign →
  Microsoft 365 files → messaging → SMS → CompanyCam → Airtable/Sheets/Box), one framework.
- Research behind them: `docs/research/playbooks/01`–`05`.
- Corrections to this plan from the research: "Andalo pays" is not in any source (Needs input); Spam can't be read
  through the Gmail API (Trash can); new-bill cards need a billing status and a "New project" option; Ignore needs undo
  and a whole-vendor option; check payments don't need a confirmation email to come off.

## Owner decisions (2026-12-07)
- Unpaid bills is the first playbook.
- The in-app cards replace the markup form (after the side-by-side run matches).
- Email is not only Gmail: Microsoft 365 / Outlook (and others) must be supported.
- "The instructions aren't going to be detailed enough": deep analysis of the artifacts, scheduled tasks and real runs
  first (docs/research/playbooks/), then a detailed spec.

## Questions for the owner (answered above)
1. Is Playbook 1 (Unpaid bills) the right first one? (Recommended: yes — it's the one you rely on daily and it's the
   easiest to prove: totals must match QuickBooks to the cent.)
2. OK to retire your markup form in favor of the same cards inside the app, once the side-by-side run matches?
