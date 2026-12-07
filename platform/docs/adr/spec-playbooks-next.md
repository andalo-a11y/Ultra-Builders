# Spec: the playbooks after Unpaid bills (draft for owner OK)

Sources: `docs/research/playbooks/02-project-update-deep-dive.md` (PU — §3 run steps, §4 the 83 RULES, §7 lessons,
§9 outlines), `03-how-the-runs-actually-go.md` (RUN), `spec-playbook-unpaid-bills.md` (UB), `spec-connectors.md`.
Each playbook below lists what it needs, what it does, its cards, its company questions and its test cases. Hard stops
for **all** playbooks: never send email, never change money in accounting, never delete, never invent a value, every
write has a source, never overwrite a person's edit (checked **per field**, PU §10.2), judgement → card, one quiet
notification, run log with start/end/coverage/cost.

## Order (after Unpaid bills)
1. **Plans & documents from email** — small, high value, finishes task #14 (plan sets by email). Needs mail.read.
2. **Draws & payments watch** — protects money: missing/duplicate lines on a draw, subs unpaid after funding.
3. **Project update** — calendar/inspections lifecycle, notices and deadlines, site photos, punch reminders.
4. **Weekly check** — re-verifies everything once a week as one summary, not 60 cards.
5. **Morning brief** — today/this week at a glance.

## Cards that don't wear people out (all playbooks)
Real runs posted 89 and 63 "Needs Your Call" items; 63 had only a "Noted" button and 70 of 115 sampled were never
answered (PU §5, RUN §7). So:
- **Information goes in the daily summary, not the queue.** A card exists only if a person must decide something.
- Cards are **grouped** (one "Draw check: 225 N Willow Draw 23 — 3 to look at" card with per-line buttons, not 3 cards),
  **capped** per run (top 5 by dollars/risk shown; the rest behind "Show 12 more"), and can be **snoozed**.
- Cards say **Facts** (with sources), **Assumptions** and **Opinion** separately (root CLAUDE.md).
- A typed answer that states a standing rule ("Montrose Millwork is part of Builders First Source — always ignore") gets a
  one-tap **"Save as a company rule?"** so it isn't lost in a note (PU §10.6).
- Shared card record: `{kind, rank, title, facts[], assumptions[], opinion, question, buttons[{label, effect}], proposed
  (typed JSON), sources[], dedupe_key, status, answered_by, answered_at, applied_at}` (PU §9).

---

## 2. Plans & documents from email
- **Needs:** mail.read. Optional: files.write (copy approved sets to the job folder in Dropbox/Drive/OneDrive).
- **Runs:** with the daily mail pass (no extra schedule).
- **Steps:**
  1. Emails with PDFs/plan-room links from design-team senders (learned per project) or towns.
  2. AI reads the title block of the first pages: project, sheet numbers, discipline, revision, date, author.
  3. Code matches the project (job name/address alias/architect job #), and compares with the project's current
     documents: new set / new revision / re-send (same hash → nothing).
  4. Card proposes **add + supersede** (older revision becomes "superseded"). Add-only, version-checked, safe to
     re-run (`docs/runbooks/plan-sets.md`).
  5. Town review comments → a "review" document + a deadline card if a response date is printed.
  6. Punch items that mention a sheet/page → info line on the item (people own punch).
- **Cards:** "Add *Architectural Rev C* to 225 N Willow? Rev B becomes superseded" [Add] [Wrong job → picker] [Ignore];
  "Town comments on 545 W Columbia: 4 items, response due 12/18" [Add deadline] [Handled].
- **Files:** ≤ the storage limit stored in Documents; larger sets stored as a link + first pages preview (50 MB limit
  today; 500 MB needs the Supabase plan change).
- **Questions:** where should approved plan sets also be copied (none / Dropbox / Drive / OneDrive folder per job)?
- **Tests:** mechanical set revision; same set re-sent (no duplicate); 60 MB set (link only); revision letter vs full
  set; plan-room link that can't be opened (Couldn't read card); a set for an unknown address (Which project? card).

## 3. Draws & payments watch
- **Needs:** mail.read + accounting.read. Reads draws only — **never builds, changes or sends a draw** (root CLAUDE.md:
  that stays with the person who builds draws — Nicole at Ultra). It may record a draw already sent as "submitted",
  with its source.
- **Contract terms** per project become a small structured record the first time a draw is checked (fee %, retainage %,
  retainer credit, pay-when-paid, CO fee) — asked as a card with values read from the contract (with page cites),
  confirmed by a person (PU §10.3).
- **Draw check** (when a sent draw is seen; once per version — "Draw 22" and "Draw 22 R2" separately; PU §3.9):
  1. AI reads every page of the package and lists the lines up to the MATERIALS divider.
  2. Code compares the lines with the bills received for that job since the previous draw (email + accounting + the
     unpaid list). It sorts each into:
     - **Missing:** received but in no draw.
     - **Duplicate:** already billed earlier, listed twice, or **on another job's draw**.
     - **Wrong amount:** for pay apps, current payment due.
     - **Not allowed:** a bid billed as an invoice, payroll-crew lines, own labour billed as sub cost, an unsigned CO.
     - **Math:** lines vs cover totals, fee % vs contract (a marked discount is accepted), retainage, retainer credit.
- **Payment check** (when a funded/wire notice is seen; PU §3.10): every sub bill in the draw goes into one bucket:
  - **paid**, with check # or confirmation date;
  - **on hold** (a person said so);
  - **still unpaid N days after funding** (default 3);
  - **paid twice**;
  - **paid but not in the draw**.
  Follow up daily until every bill is paid or held. A draw submitted more than 30 days ago and not funded gets a card.
- **Funding status** is set only by a funded/wire notice or a person's tap. With the company rule "a new draw goes out
  only after the previous one is paid", older draws are marked funded without a date (Ultra admin 12/02).
- **Cards:**
  - "Draw check: <job> Draw N — 3 to look at", with buttons on each line: [Add to next draw] [Wrong job → picker]
    [OK as billed].
  - "Payment check: <job> Draw N — 2 unpaid", with [Paid → check #/date] [On hold] [Open pay link].
  - "Possible double payment", with [I'll fix it in QuickBooks] [Not a duplicate].
  - A draw that looks complete gets a summary line, not a card.
- **Questions:** who builds draws; who pays bills; draw format (AIA or own cover + supporting invoices); days after
  funding before "unpaid" (3); track lien waivers (on/off — today every invoice says "none" so that flag fires on
  everything, PU §10.7).
- **Tests:**
  - a package with a MATERIALS divider;
  - a pay app with Total Due vs Current Payment Due;
  - an invoice already on the previous draw;
  - the same invoice on two jobs' draws;
  - a fee of 10% marked "Discounted" vs a 12% contract;
  - a wire in two parts;
  - a check AND an online confirmation for one invoice;
  - a bill marked paid with no payment;
  - a bill on hold;
  - payroll-crew lines on a draw.

## 4. Project update (calendar, notices, photos, punch)
- **Needs:** mail.read. Optional: calendar.read/write, files.read (photos/specs), accounting.read.
- **Runs:** daily at a company time (Ultra 6:17 pm). Window = last success − 1 hour → now. Skipped windows are
  re-covered. The window advances only on success (RUN §3: a missing connector must not lose a day).
- **Steps** (PU §9.1, §3.12–3.15):
  1. Apply answered cards.
  2. New threads, Trash included. AI classifies each message and attachment: permit / inspection / notice / meeting /
     delivery / plan set / CO / draw / funded / invoice / payment confirmation / lien waiver / other.
  3. **Project match in code**, strongest first: permit # → lot → address alias → owner → architect job # → sender
     history. A weak match becomes a "Which project?" card. Portals often say "0 NO STREET", so the permit # wins.
  4. **Calendar:**
     - Create or update events, deduped on (type, date, normalized title, ±3 days, thread).
     - A reschedule moves the event and notes "Rescheduled from <date> (<source>)".
     - Inspection lifecycle: requested → scheduled → passed / failed. A failed inspection gets a re-inspection event
       only when a date is given; otherwise a card.
     - Vague dates ("next week") create no event.
     - Computed dates (bill due, CO notice windows, closeout) are never stored as events; they are computed on the fly.
  5. **Flags:**
     - an inspection in the past with no result;
     - a phase starting within 21 days with open constraints;
     - a deadline within 7 days;
     - a CO notice due or late;
     - work done without a signed CO;
     - closeout past due;
     - an estimate expired while still open;
     - a paid sub with no lien waiver (only if waiver tracking is on);
     - an owner draw submitted more than 30 days ago and not funded.
     Each one is raised once (keyed).
  6. **Site photos** (files.read): read the job's photo folders (pattern learned once, e.g.
     `<Job>/[<Building>/]<Month YYYY>/<MM - DD - YY>/`). For new or changed days, add up to 6 thumbnails, spread
     evenly. Days older than 60 days get no new thumbnails. Never create share links. A new job folder with recent
     photos gets a "New job?" card.
  7. Punch: overdue items listed in the summary. Status is never changed from email.
  8. Write version-checked → run log → notify.
- **Schedules** are only drafted from evidence (dates can be blank). A schedule is set as the baseline only on the
  owner's yes, and never moved by the playbook after that.
- **Cards:**
  - Which project? [picker] [Ignore]
  - New job? [Add project] [Not ours]
  - Conflicting info [Keep mine] [Use the email's]
  - Inspection result missing [Passed] [Failed] [New date…]
  - Deadline [Add to calendar] [Handled]
  - Schedule draft [Approve & set baseline] [Edit] [Not now]
- **Questions:** run time; mailboxes to read; towns/counties you build in (preloads authority senders and portal
  formats); what makes a job active; where jobsite photos live and how the folders are named; which calendar to write
  approved inspections to.
- **Tests:**
  - request → schedule → fail → re-inspection with a date;
  - a portal "0 NO STREET" notice with a permit #;
  - two jobs on adjacent lots;
  - an ADU/Cabin alias;
  - an updated .ics moving a meeting;
  - "next week" (no event);
  - "respond within 10 days" (a deadline);
  - a human-edited event, then a conflicting email (the person's edit wins and a card is raised);
  - a portal notice found only in Trash;
  - a message blocked by the mail provider (coverage below 100% is shown);
  - a connector that disconnects mid-run (the window doesn't advance).

## 5. Weekly check
- **Runs:** once a week (Ultra: Sunday; every other week is an option). Has a budget cap per run.
- **Does:** re-verifies every open item, not a full re-read. That means:
  - pay links, payments and confirmations for every unpaid bill;
  - draws not yet checked;
  - a calendar sweep of authority senders;
  - schedule drafts for jobs with none (one card per job, batched);
  - new-job detection (a draw, permit or invoices for an unknown address in the last 3 weeks);
  - a tie-out of the app's bill totals with accounting's unpaid bills to the cent, minus statement vendors and
    owner-direct items (PU §10.1);
  - a coverage report.
  The model is used only to read new documents (RUN §6: the current $70+ weekly run re-reads 45 days).
- **Output:** one weekly summary grouped by job, with the few decisions that matter first.
- **Tests:** a daily that failed mid-week (the weekly covers it); 10 jobs without schedules (batched); an unknown address
  with a draw; human-edited records skipped and listed.

## 6. Morning brief
- **Needs:** nothing (better with calendar.read and notify.post).
- **Shows:** inspections and meetings today/tomorrow; deadlines this week; bills due this week and the "payable online"
  total; cards waiting with their age; broken connections. Phone push + optional email, Slack or Teams.
- **Questions:** time; who receives it; channels.

## Company questions added by these playbooks (asked once, on the Company rules page)
- Other mailboxes that receive bills or job mail.
- New draw only after the last one is paid?
- Track lien waivers?
- What makes a job active?
- Which towns/counties/utilities?
- Where are jobsite photos and how are folders named?
- How do you age bills (net N vs printed terms)?
- Are owner payments recorded in accounting?
- Who builds draws, who pays bills, who gets the morning brief?

## Not carried over (Ultra-only; retire with the old artifact)
- Hourly and full Hub ↔ artifact syncs, and the evening run's sync tail.
- The disabled weekly-audit task (delete it).
- Field Notes (marketing; separate).
- Lead Finder: failing with "access denied" since 12/04 (**Needs input**: fix or delete).
