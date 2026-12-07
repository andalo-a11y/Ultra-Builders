# 03 — How the routines' runs actually go (evidence from real runs)

Research for `docs/adr/plan-playbooks.md` ("deep analysis of the artifacts, scheduled tasks and real runs first").
Compiled 2026-12-07 from read-only inspection. Nothing was changed in any session, task, artifact, Gmail or QuickBooks.

## Sources and how far they reach

| Source | What it gave | Limits |
|---|---|---|
| Task definitions (`get_trigger`) for the three routines | Current prompts, schedules, connectors, last run | Only the **last** run's session id is exposed |
| Full transcript of the last run of each routine | Every step, tool call, error, timing, cost, notification text | One run each: A/P 12/06 (Sun), Apply 12/06, Evening 12/06 (Sun full) |
| `ops/KNOWN-STATE.md` as read inside the 12/06 A/P run | One dated section per A/P run and per markup apply, 11/23 → 12/06 (13 scheduled runs, 13 applies/live edits) | Written by the runs themselves (self-reported); quiet days before 12/02 wrote nothing |
| `ops/RUNBOOK.md` and `ops/MANUAL.md`, as read in the same run | The rules each run is supposed to follow | — |
| Sub-agent reports and run log inside the evening run | What the weekly full check found, which daily runs posted which items | No transcript of the 12/02–12/05 daily evening runs |

Past run sessions of scheduled tasks are **not listed** by `list_sessions` (origin `scheduled_trigger`), and there is no
run-history call, so older transcripts could not be opened. That is itself a finding: the platform gives us no run
history; the A/P routine only has one because it writes its own log into KNOWN-STATE.

Names below are Ultra's own people (Nick owner, Ricky mailbox owner, Nicole PM). No email addresses, bank, tax or
payment-link values are copied.

---

## 1. Per-routine run tables

### 1a. Daily A/P update (9:30 am Denver, cron `30 9 * * *`, connectors QuickBooks + Gmail)

| Run (Denver date) | Email window / threads | Attachments opened | New on markup | Gone on markup | QB A/P | Sheet after | Notes |
|---|---|---|---|---|---|---|---|
| 11/23 eve | backfill + 6 | 3 (Draw 9 pkg, 31 pp) | 33 carried | 1 | $896,326.51 | — | Nick's prior form never answered; items carried to new runId |
| 11/24 | 57 | ~21 (6 draw pkgs, 15 PDFs ~180 pp) | 33 ($115,650.98) | 1 | $896,326.51 | 75 / $801,871.19 | Nick's answers **saved but not submitted** → copied forward; prior run wrong on 3 "unpaid" bills (were paid) |
| 11/25 | 43 | 2 | 2 | 2 | $1,053,540.96 | 79 / $809,155.69 | QB jump = intake forwards landing; duplicate bill created by intake (Peaks #093026 twice) |
| 11/26 | 39 | 4 | 4 (+2 carried) | 0 | $1,053,540.96 | 79 | draft answers again unsubmitted; 4 items hit the "forwarded 2 days, not in QB" rule |
| 11/27, 11/29 | — | — | — | — | — | — | no KNOWN-STATE entry (quiet run wrote nothing, or no run; can't tell) |
| 11/28 | 40 (2 days) | 4 | 1 (+2 carried) | 0 | $1,053,540.96 | 80 / $808,991.05 | refreshed one pay link on an existing row |
| 11/30 | 14 | 1 | 1 (+1 carried) | 0 | $1,053,540.96 | 82 / $811,555.03 | a second same-day scheduled entry says "nothing new" |
| 12/01 | 63 | 4 | 2 | **14 ($251,545.03)** | $805,851.93 | 85 / $873,741.32 | 12 checks dated 12/01; one check $1 short; one payment unapplied |
| 12/02 | 39 | 6 | 5 | 2 | $774,198.38 | 71 / $622,196.29 | Nick's free-text "all 225 bills paid" note needed checking, not applied blindly |
| 12/03 | ~50 | 5 | 1 | 1 | — | 54 / $480,935.53 | first run with daily Every-bill PDF; 18 history bills set paid |
| 12/04 | ~62 | 9 (Draw 23: 13+94+1+1 pp) | 6 | 2 | $529,602.68 | 53 / $458,645.03 | Gmail blocked one trash receipt; draw sent internally, not yet to owner |
| 12/05 | ~55 | 8 | 2 | 0 | $544,331.56 | 55 / $421,785.92 | 35 logo PNGs skipped; a timesheet, photos, a personal receipt correctly not treated as bills |
| 12/06 (Sun) | 12 | 3 | 3 ($12,282.70) | 0 | $544,331.56 | 57 / $423,105.02 | **2 min 41 s, 34 turns, 33 tool calls, $3.43** (only run with a transcript) |

Typical weekday: 40–63 threads, 2–9 real attachments, 1–6 new bills, 0–2 gone; big days come from **draw packages**
(100–200 pages) and **check runs** (12–14 bills gone at once).

12/06 tool calls: Gmail search 3, get_thread 4, download attachment 3; QuickBooks company_info 1, get_bills 1,
get_bill_payments 1, AP aging summary 1; Artifact read/publish 3; Read 6; Bash 7; ToolSearch 1; SendUserFile 1; Push 1.
No errors, no retries, no publish conflict, no sign-in prompts.

Final 12/06 notification (verbatim gist): *"3 new Pro Services bills ($12,282.70) need a project and status on the
sheet … forwarded to QuickBooks 12/06 but none is a bill there yet. Each one has a pay link. No new payments … Still
waiting on you in QuickBooks: mark West Co 284/291/302/304 and Alset 1454-00-08 paid, apply checks 1664 and 1644, and
enter Y&M 0000262, West Co 320/321, Sherwin 0680-2 and Telluride Plumbing 03501. The sheet holds 57 bills,
$423,105.02, and both views tie."* (~600 characters; the prompt asks for one line leading with what needs Nick.)

### 1b. Apply A/P markup (no schedule; fired by Nick's "Send to Claude" button on the sheet; **no connectors**)

| Markup (runId) | Nick submitted (UTC) | Added | Removed | Ignored | Left open / problem |
|---|---|---|---|---|---|
| 20261124 | 11/24 18:10 | 6 | 1 | ~25 (all EAS Framing + 11 small) | 3 left; Nick asked in a note for a **new status** ("paid by other sub") → run refused to invent it; added later in a live session. No Gmail in this routine → pay links not checked |
| 20261126 | 11/28 02:29 | 3 | 2 | 1 | 2 left blank (no project/status) |
| 20261128 | 11/28 20:17 | 2 | 0 | 0 | 1 had status but no project → kept on form |
| 20261130 | 11/30 16:21 | 2 | 0 | 0 | Nick typed a **new project** in a note → project created |
| 20261201 | 12/01 23:16 | 0 | 14 | 2 | free-text note claiming many more bills paid → **not applied**, sent back to the next run to verify |
| 20261202 / b / c | 12/02 16:40, 17:22, 18:02 | 2 | 2 + 6 + 5 | 3 | three rounds in one afternoon; plus live-chat edits and sheet comments ("Remove") the same evening |
| 20261203 | 12/03 16:37 | 0 | 1 | 1 | — |
| 20261204 | 12/04 17:06, re-sent 17:25 | 3 + 1 | 2 | 2 | first pass: one item had only a note; on re-send the run **took the note as the project** and created a new project (judgment call, flagged "if Nick meant a different project, move it") |
| 20261205 | 12/05 16:37 | 2 | 0 | 0 | new vendor group created |
| 20261206 | 12/06 16:37:14 | 3 | 0 | 0 | **62 s, 17 tool calls, $1.24**; trigger fired **twice** for one tap — second firing saw `applied:true` and stopped ($0.08) |

12/06 steps: read page (2 Reads to "view every line") → load ArtifactData → get `markup/20261206` → read files →
grep runbook headings → extract → small Python apply script → build + pdfs (tie check) → KNOWN-STATE section →
publish (version 85) → update markup doc `{applied:true}` with `if_version` → SendUserFile → push. Notification:
*"Sheet updated: 3 bills added, 0 removed — total $435,387.72. …"*. It wrote `appliedAt` as 16:50:00Z, a made-up
time (the real time was 16:38) — small, but it is exactly the "never invent data" class of slip.

**Owner response time:** markup published ~16:33Z; Nick submitted at 16:37Z on 12/03, 12/05 and 12/06 — within
**4 minutes** of the daily run on most days. He answers on the phone, fast, in bursts.

### 1c. Projects app — evening update (18:17 Denver daily; full check Sundays; Gmail, Dropbox, Notion, Drive, QuickBooks)

| Run | Kind | Evidence | Result |
|---|---|---|---|
| 12/02 eve | daily | review item `conflict-ap-sheet-dropped-20261202` exists | transcript not reachable |
| 12/03 eve | daily | state version history | not reachable |
| 12/04 eve | daily | items `issue-not-in-qb-20261204`, `conflict-ap-status-20261204`; "the 12/04 check of Draw 23 listed ProCare 1450 as matched" (later found wrong) | not reachable |
| 12/05 eve | daily | `issue-not-in-qb-20261205` | not reachable |
| **12/06 eve (Sun)** | **weekly full** + first run with the website sync step (prompt edited 12/06 02:18Z) | full transcript | see below |

12/06 full run:
- Fired 01:17:44Z (= Sunday 6:17 pm Denver; the model correctly worked out it was still Sunday locally).
- First turn: 97 turns, 4 min 50 s, **$28.16**; spawned **16 background agents** (12 project agents + drawcheck,
  ap, calendar, newjobs), then ended its turn with "Agents still running". **The task reported the run as finished
  and succeeded at 01:22:37** while the work went on for another 26 minutes.
- 01:22–01:43: agents report back one by one (drawcheck took 6 min, 56 turns). Main thread checks overdue punch items
  (none), clones the repo for the sync.
- 01:43: 3 more agents export the app database for the website sync (148 collections, 1,789 records, ~180 list calls).
- 01:48: sync plan → 136 records copied to the website, 0 back, 0 questions; commit; run log `runs/20261206-audit`
  (kind "full", ok) + `ops/state` written atomically with `if_version`; push.
- **Total: 32 min, 19 sub-agents, $73.74 list cost, ~647k output tokens, 170M cache-read tokens.** The five-hour
  rate-limit window moved from ~31% to ~40% during the run (never throttled).
- Errors: one shell edit failed (sed didn't match) and was redone in Python. No connector failures. Gaps it reported
  itself: Gmail Spam unreachable; Gmail blocks some "sensitive" town-portal and Bruin emails; Dropbox checked by newest
  file only; QuickBooks scan limited to bills ≥ $200/$400 in some agents; draw PDFs before the window not opened.

Final push (verbatim): *"Draw checks: 306 Draw 25 and Peaks 546 Draw 12 have mis-billed ProCare invoices. Payment
checks: 110 D8 and 545 D5 have unpaid subs. 3 possible double payments. 63 items need your call."*

What it found that the daily A/P routine had not: 2 invoices billed to the wrong owner's draw, 3 possible double
payments (one $11,420 paid online **and** by check; one $33,403.27 bill in QuickBooks twice on the same check number),
funded draws with subs not paid, a permit-expiry notice sitting in Trash. It also posted 10 draft schedules and
**63 Needs Your Call items in one night**.

---

## 2. Step timeline of a typical run

### Daily A/P (12/06, 2 m 41 s)
| t | Step | Tools | Could be code? |
|---|---|---|---|
| 0:00 | Read sheet page in full (1,533 lines, 2 Reads, to satisfy "viewed") + 11 published files | Artifact, Read | code (load state) |
| 0:17 | Read RUNBOOK, MANUAL, KNOWN-STATE (~1,000 lines of rules every run) | Read | disappears in product |
| 0:28 | Load connector tools; QuickBooks `company_info`; Gmail search since last run | ToolSearch, QB, Gmail | code |
| 0:35 | Open 4 threads, download 3 PDFs, extract text (pdftotext) | Gmail, Bash | fetch = code; **reading = AI** |
| 0:52 | Payment-confirmation search `in:anywhere`, spam search | Gmail | code (query) + AI only for odd formats |
| 1:00 | QB bills since −30 d, bill payments since as_of, AP aging | QB | code |
| 1:07 | Update history JSON, run every-bill PDF builder (981 bills, 34 pp) | Bash | code |
| 1:33 | Write markup list (3 new + notes), build markup PDF, fix wording with sed | Bash | code for list; **AI for plain-language notes** |
| 1:58 | Prepend KNOWN-STATE section | Bash | code (run log) |
| 2:18 | Publish sheet + 4 PDFs + history + KNOWN-STATE (version 84) | Artifact | code |
| 2:27 | Send files, push notification, final summary | SendUserFile, Push | code (template) |

### Apply markup (62 s): read state → read answers → apply → rebuild → publish → mark applied → notify. **All code.**

### Evening full (32 min): read rules → plan → fan out 16 read-only agents (email, QB, drafts, calendar per project)
→ wait → verify each agent's values against rules → write proposals/review items → totals tie check vs A/P sheet →
export DB (3 more agents) → sync plan/commit → run log + state → notify.

---

## 3. Recurring problems and failure modes (ranked by frequency × impact)

1. **QuickBooks intake forwarding silently drops bills** (every run). Pay apps and Word files rarely land; some
   land twice (Peaks #093026, Highmark, ProCare risk). Each run re-checks forwards and writes "forwarded <date>, enter
   by hand"; the same items repeat for days (Y&M 0000262 from 11/26 to 12/06+).
2. **The same QuickBooks to-dos repeat run after run, and nobody acts on them.** "Apply check 1664", "mark West Co
   284/291/302/304 paid", "Service Pros 00009 $1,000 vs $1,792" appear daily from 11/25–12/03 to 12/06. Nick answers
   the sheet form within minutes but does not do QuickBooks chores from a notification. Push texts grow long because
   they re-list these.
3. **Answers that don't fit the form.** Saved-but-not-submitted drafts (11/24, 11/26), a project without status or a
   status without project (11/28), a project typed into the note field (12/04), a new status requested in a note
   (11/24), a free-text "all of these were paid" note (12/01). Each forced a judgment call or a carry-over, and the
   prompt had to grow ("read markup/<new> and if empty also markup/<old>" because an old open browser tab saved to the
   old runId).
4. **Earlier runs' conclusions turn out wrong** and need correcting: 3 bills reported unpaid were paid (11/24); a
   mismatch note was wrong (11/24); "ProCare 1450 matched" on Draw 23 (12/04) was wrong (12/06 full run). The weekly
   deep check catches what the lean daily misses; the full run's own drawcheck agent also missed it and a project agent
   caught it. Cross-checking pays off.
5. **Payment truth is split across three places** — QuickBooks payments (checks, "To print", unapplied), Intuit
   confirmation emails (often in **Trash**), vendor portals (Bruin autopay). Bills paid online stay open in
   QuickBooks; checks sit unapplied; payments have no check number. Result: possible double payments and "could be
   paid again" items, the highest-dollar risk found ($11,420, $33,403.27).
6. **Stale notes the rules forbid fixing.** "Not in QuickBooks" row notes stay wrong after the bill lands because a
   run may not change a bill without Nick's answer (12/05, 12/06). Rule rigidity → visible stale data.
7. **Rules drift and prompt sprawl.** RUNBOOK says "newer rules override older MANUAL wording"; template.html lacked
   the live page's theme for days, so every apply rebuilt from the live page instead. Each owner complaint becomes a
   new paragraph ("Nick, 11/23: make sure that never happens again").
8. **Lean daily runs skip parts of the written procedure.** The 12/06 A/P run ran one Gmail search for the last day
   instead of the four sweep queries over "last run − 3 days", did not rebuild the 45-day intake "For review" list,
   and used the AP summary rather than per-vendor detail. Fine on a 12-thread Sunday; on a 60-thread day it depends
   on the model choosing to be thorough.
9. **Run status ≠ work done.** The evening task reported success at 01:22 with all agents still running; the real
   finish (and the notification) came at 01:49. A failure after 01:22 would have been invisible to the scheduler.
10. **Duplicate firing.** One tap on "Send to Claude" fired Apply twice; the `applied:true` flag saved it.
11. **Coverage holes in connectors:** Gmail Spam not reachable from the evening routine; Gmail refuses some
    "sensitive" messages (a Bruin receipt, a town permit notice); a vendor's hosted invoice link (Invoice FLY) cannot be
    opened from the cloud; the Apply routine has **no Gmail at all**, so pay links for newly added bills were not
    checked (11/24).
12. **Notification overload on full runs:** 63 decision items and 10 draft schedules in one night.

Not observed in these runs: publish conflicts, connector sign-in expiries, rate-limit throttling, tool timeouts. The
prompts all carry instructions for conflicts and sign-in, so they have happened or were feared earlier.

---

## 4. AI judgment vs plain code

| Step | Verdict | Why |
|---|---|---|
| Fetch new mail, attachments, QB bills/payments/aging, paging, de-dupe | **Code** | deterministic API calls |
| Skip lists (BFS, Ace, logos < 50 KB, "Nick said ignore" vendor+ref+amount) | **Code** | rule table |
| Classify an attachment: invoice / pay app / statement / bid / receipt / timesheet / photo / personal | **AI** | 12/05 alone had a timesheet, client photos, a personal pickup receipt, a statement |
| Extract vendor, ref, amount, date, job from PDF/scan; "current payment due" on AIA G702 | **AI** (with code validation of sums) | free-form layouts, scans |
| Map invoice job text to a project ("110 Lawson" = "110 Cabin" = "BC-107"; "40 Mt. Wilson") | **AI** suggestion → person confirms | aliases, new addresses |
| Match email invoice ↔ QB bill ↔ payment (vendor + amount ± $1 + ref/date, sums of bills to one check) | **Code** first, AI only for leftovers | refs keyed oddly ("3", "04", no ref) |
| "Forwarded 2+ days and still not a bill", "To print > 2 days", paid-without-payment, duplicates, double payments | **Code** | pure rules on data |
| Read a payment confirmation email (who, which invoice, amount) | Code templates for Intuit; AI for vendor formats | |
| Pay link: real href of a "View and pay" button | **Code** (parse HTML) + AI to reject tracking/unsubscribe links | |
| Draw check: every draw line ties to a sub invoice on the right job; fee %; cover adds up | Code for sums; **AI to read the package** (13–200 pages) | |
| Apply owner's answers, rebuild lists/PDFs, totals tie, run log, notification | **Code** | the Apply routine is 100% mechanical |
| Interpret free-text owner notes ("all 225 bills were paid today") | **AI**, but output must be a proposal, never an edit | |
| Plain-language notes and the notification wording | AI (or templates) | |

Roughly: of the A/P run's ~33 tool calls, only the 3 PDF reads and the note wording needed a model. The evening full
run spends $70+ mostly on agents re-reading mail and documents that code could pre-index once.

---

## 5. Volumes (Ultra, Nov 23 – Dec 6)

- **Email:** 40–63 threads per weekday in Ricky's mailbox, 12–14 on weekends; 192 job threads in 45 days touched
  the full check. Most are marketing, overhead, Ace/BFS tickets (6–8 Ace tickets a day, all skipped).
- **Attachments that matter:** 2–9 per day; spikes of 15+ PDFs / ~200 pages on draw days (11/24: 6 draw packages;
  Draw 22 R2 = 203 pages; Draw 23 supporting invoices = 94 pages). One historical intake forward carried 31 invoices.
- **New bills:** 1–6 per day (median ~2); backfill day 33. **Gone (paid):** usually 0–2; check-run days 6–14.
- **Unpaid sheet:** 53–85 bills, $420k–$874k. QuickBooks: ~1,760 bills total (981 in the every-bill PDF after
  excluding statement vendors), ~710 bill payments; A/P $530k–$1.05M.
- **Owner answers:** ~1 markup round per day, sometimes 3 in one afternoon; 0–14 decisions each.
- **Projects app:** 12 jobs, 148 data collections, ~1,790 records; full run produced 71 record updates and 63
  questions; website sync moved 136 records.

## 6. Time and rough cost signals (list prices)

| Run | Wall time | Turns / tool calls | Cost |
|---|---|---|---|
| Daily A/P, quiet Sunday (12 threads) | 2 m 41 s | 34 / 33 | **$3.43** |
| Apply markup | 62 s (+5 s duplicate) | 17 / 17 | **$1.24** (+$0.08) |
| Evening weekly full (19 agents) | 32 min (scheduler said 4 m 53 s) | main 97 turns + agents | **$73.74** |
| Evening daily | not observable | — | unknown; prompt says "lean", helpers only above ~80 threads |

The A/P cost is dominated by re-reading ~75k tokens of rules and the 1,500-line page each run (cache reads 4.9M
tokens). A busy draw day would cost several times the Sunday figure. At these rates Ultra's routines run roughly
$100–$150 per week before counting the hourly hub syncs; most of that is the Sunday full check.

## 7. What the owner actually answers and acts on

- **Acts on, fast:** the on-sheet markup form — project + status for each new bill, Paid/Keep/Ignore for gone bills.
  Usually within minutes of the morning run. Uses **Ignore** heavily (≈30 items in two weeks, including "always ignore
  EAS Framing").
- **Acts on, in chat or comments:** removing rows ("Remove" comments), the Builders First Source statement total
  (sent as a phone photo of page 1 of a 60-page statement), new statuses and new projects, "fix the statuses from the
  draws".
- **Does not act on (from notifications):** QuickBooks chores — apply unapplied checks, mark online-paid bills paid,
  enter dropped intake bills, fix amount mismatches. These repeat for 1–2 weeks.
- **Rule-giving:** most RUNBOOK rules are dated owner quotes after a miss ("I can't have you missing invoices",
  "pay apps are invoices", "check trash", "every bill + check # PDF so I can print it at a moment's notice"). The
  owner's trust depends on never missing an invoice and the totals tying to the cent.

## 8. Implications for the product design

**Reliability**
- Fixed-step product code with model calls only at the judgment points in §4. Rules live in versioned specs with
  fixture tests (a pay app, a forward that never lands, a confirmation in Trash, a duplicate intake bill, a free-text
  note) instead of a growing prompt.
- A run is "done" only when every step, including background work, has finished; run status, timing, counts
  ("attachments found vs opened", "invoices matched / not in QuickBooks") and coverage gaps go in a run log the owner
  can see. Today only A/P keeps a log, and only because it writes one by hand.
- Coverage gaps (Spam unreachable, message blocked, link not fetchable) are first-class results: a card "couldn't
  open X — please look", never silence.

**Incremental by design**
- Keep a cursor per source (Gmail history id, QuickBooks change-data-capture/updated-since) so the daily run is
  truly incremental and the weekly check is a cheap re-verification of open items, not a $70 re-read of 45 days.
- Index each email/attachment once (extracted fields + source page) and reuse it across playbooks (A/P, draw check,
  project update all re-read the same draw packages today).

**Idempotency**
- Every external event (owner tap, scheduled fire) carries an idempotency key (`runId` + answer version); a second
  fire is a no-op. Today a stored `applied:true` flag is what saved the double fire.
- Item keys must be stable across runs (vendor + ref + amount, normalized), so carried-over items keep their
  answers; never tie answers to a per-run document an old browser tab might still write to.
- Timestamps come from the system clock, never from the model.

**Conflict handling**
- Writes use version checks (`if_version`) — already done for the run log and markup doc; keep it for every record.
- Human edits win; the run proposes instead of overwriting (the full run skipped 8 person-edited records correctly).
- Let the system correct its own stale notes (e.g. "not in QuickBooks" once the bill exists) without an owner
  answer; only money, project and status need a person.

**Answers and cards**
- Cards must accept what the owner actually does: partial answers saved as drafts, "new project" and "new status"
  options, a free-text note that becomes a *proposal* the next run verifies. Submit is implicit on each tap (no
  separate submit step to forget).
- Separate **"for you to decide"** cards from **"chores in QuickBooks"**; chores need their own list with age,
  a one-tap "done", and ideally a deep link into QuickBooks, so they stop repeating in every notification.
- Cap and rank: a full check that finds 63 items should surface the top 5 money risks (double payments, unpaid subs
  on funded draws, mis-billed draws) and queue the rest.

**Notifications**
- One short push, ranked by dollars at risk, under ~200 characters, with a count and a link to the cards; silence on
  quiet days (the A/P prompt says so; the 12/06 A/P push was ~600 characters).
- Never re-notify an unchanged item; show age instead ("open 9 days").

**Cost**
- Target: daily A/P well under $1 by doing fetch/match/build in code and sending only new attachments to the model.
  Weekly deep check as incremental re-verification, with a budget and a "what I didn't cover" line.

**Connectors**
- Every playbook that adds or changes a bill needs mail access (the Apply routine had none). Plan for Gmail Spam/
  "sensitive" refusals and vendor-portal links the server can't open; plan for intake-forward duplicates in
  QuickBooks as a normal case.
