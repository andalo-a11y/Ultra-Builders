# Projects app — automatic update runbook

App: https://claude.ai/artifact/CbGCrJyg6LQGHgRQB3JH6a. It is the only one; never create a second app. Unpaid Bills sheet (read only): https://claude.ai/artifact/VMeh5h9nuMeq6pdD48jhYB.

There are two kinds of run. Both follow this file; read **RULES.md** and **AGENTS.md** first, and their hard stops apply at every step.

The scheduled task "Projects app — evening update" fires **every evening at 6:17 PM Mountain, seven days a week**:
Monday to Saturday it does the DAILY run, Sunday the WEEKLY FULL run (there is no separate Sunday daily run). During
the work day (weekdays 7:25 am–5:25 pm, hourly) the **Inspection watch** (`platform/docs/runbooks/inspection-watch.md`)
writes inspection dates and results; the evening run repeats that sweep as the safety net.

- **DAILY** (Monday to Saturday evenings): lean and incremental, and the whole run is done by one session.
  - **Window:** from `ops/state.lastUpdateAt` − 1 hour to now. Only new email (Trash included) and new QuickBooks bills and payments in that window.
  - **Steps, in order:**
    - §2 Nick's answers;
    - §3.1–3.2 for the window only;
    - §3.3 and §3.3b sheet sync and totals (always);
    - calendar items in the window (AGENTS D, done by the session itself);
    - the draw check (AGENTS C) only for draws sent in the window;
    - the payment check (AGENTS B.2) only for draws funded in the window;
    - §3.5 flags;
    - §3.6 site photos (new day folders only);
    - §3.7 punch list check (read only);
    - §5–§7.
  - **Helpers:** spawn helper agents only if the window holds more than about 80 new threads. Then spawn at most 3, one per group of jobs.
  - **Cost:** keep it lean. Don't re-read old threads or re-check unchanged records.
- **WEEKLY FULL**: Sunday evening. The agent team in §4 re-verifies every open item on every job from scratch. It drafts schedules for jobs that have none, and catches anything the daily runs missed.

Nick, 12/02: everything updated every day, without burning through the plan. If usage runs high, the weekly full check can go every other week. The daily run never skips.

## 0. Setup (every run)

1. `Artifact read` the app URL. Then `Artifact read` with `paths: ["ops/RULES.md","ops/RUNBOOK.md"]`. Read both in full.
2. ArtifactData `get` `ops/state` (collection `ops`, doc `state`). It holds:
   - `lastUpdateAt` / `lastAuditAt`: ISO times of the last successful runs.
   - `checked`: what is already handled, keyed by `<vendor>|<ref>|<amount>`, so nothing is re-reported.
   - `decisions`: Nick's standing answers, e.g. "Prospect 11244 → wait for Prospect".
   - `openQuestions`, `notes`.
   - If the doc is missing, create it with empty values and use a 14-day window.
   - Run markers (owner, 2026-12-10): `eveningRunStartedAt` (this run), `lastInspectionWatchAt` and
     `inspectionWatchLock` (the hourly Inspection watch's own keys — never change them). **At the start of every
     evening/weekly run** `merge` `{eveningRunStartedAt: <now>}` into `ops/state` with `if_version`; the watch skips
     itself while it is set. If `inspectionWatchLock` is under 50 minutes old, a watch run is still writing: do the
     other steps first and do the calendar step (AGENTS D / §3.1 f2) and §5 after re-reading `ops/state` and the
     events it wrote (dedupe against them; never write a second copy).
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

- **accepted**: apply `proposed` exactly, using `answerNote` where the item `needsNote` (e.g. the project he typed). Then set `{status:"applied", appliedAt:now}`.
  - For a schedule draft (`proposed.collection:"phases"`), add every phase (doc id `ph_<slug>`). If `setBaseline` is set, also set baselineStart/baselineFinish = start/finish.
  - If his note changes a date or phase, apply his version. Add the decision to `ops/state.decisions` when it is a standing rule ("always", "from now on").
- **ignored**: set `{appliedAt:now}`, and record its key **and its `dismissKey`** in `ops/state.checked` so it is never raised again.
- **accepted with `resolution:"answered"`** (the person typed one answer per question with the website's Update… box):
  read `answers[]` (same order as the questions) as the answer, apply what they settle as above, then `applied`.
- **done** (fixed by hand), **ignored**, **updated** (the person saved the linked record): nothing to apply. Record the
  `dismissKey` in `ops/state.checked`. **snoozed**: leave it; it shows again on `snoozeUntil`.
- If the answer is ambiguous, leave the item open. Add one fact to its `facts` (and the same line to `detail`) saying what is unclear, dated: `Unclear <YYYY-MM-DD>: …`.

**A closed item is never set back to open** (owner, 2026-12-10) — by a run, an agent or the sync. Closed = done,
ignored, applied, or accepted/answered. If its answer leaves a gap:
- write the gap into the closed item's `history` (one dated line: `<YYYY-MM-DD> run: …`); nothing else on it changes;
- only for a **rank 0–1 money or deadline item**, raise **one** new, narrower question that asks only about the gap,
  with `parent: "<path of the closed item>"` and its own `dismissKey`. Never a second follow-up on the same parent;
  lower ranks only get the history line. A person can always press **Reopen** in the website's Resolved list.

## 3. Update run — sweep the sources

### 3.1 Email (Ricky's Gmail, read-only)

Run each query with `after:<window start>` and page through every result:

a. `(invoice OR "payment request" OR "view and pay" OR "balance due" OR "amount due" OR statement OR "pay app" OR "pay application" OR "payment application" OR "application for payment" OR G702 OR G703 OR requisition OR "progress billing")`
b. `has:attachment filename:pdf -from:me`
c. `to:ultra_builders_llc+expenses@assist.intuit.com has:attachment`. Open every attachment in a batch forward.
d. `("change order" OR "CO #" OR docusign OR "completed:" OR signed)`
e. `(draw OR funded OR wire OR "has been funded" OR deposit OR "payment received")`
f. `(permit OR "plan set" OR revision OR "revised plans" OR drawings OR "notice" OR "deficiency" OR "inspection" OR "certificate of occupancy" OR HOA OR DRB)`
f2. **Calendar sweep — run with `includeTrash: true`:** `(inspection OR inspect OR "inspection request" OR "inspection result" OR passed OR failed OR "correction" OR "re-inspect" OR invitation OR "updated invitation" OR canceled OR meeting OR walkthrough OR "site visit" OR delivery OR "ship date" OR ETA OR "lead time" OR "on site" OR "start date" OR hearing OR agenda OR "due by" OR deadline OR "within" days) after:<window start>`, plus `from:(smartgovcommunity.com OR opengov.com OR townofmountainvillage.com OR mtnvillage.org OR telluride.gov OR sanmiguelcountyco.gov OR smpa.com)` with `includeTrash: true`. Every dated item for an app project → an event per RULES §4 "Events"; update, don't duplicate. Inspection results follow RULES §4 "Results" (move to the actual date, close the stale items they answer, OpenGov "completed" without a result → one check item). Many of these were already written during the day by the Inspection watch: match them, don't copy them.
g. Each project's own terms:
   - **AR-54:** "AR-54" OR "AR54" OR "Lot 54" OR BLD-26-218 OR PLN-26-103 OR Wesson
   - **122 Adams Way:** "122 Adams" OR "AR-56R" OR Hendricks OR BLD-26-132
   - **40 Mt Wilson:** "Mt Wilson" OR "Mount Wilson" OR "Mt. Wilson" OR Oliver-Li OR DEV-2025-10022
   - **811 Butcher Creek** (added 2026-12-10): "Butcher Creek" OR "811 Butcher" OR "BLDG-ALTERSFR-2026-006" OR "PW-26-156" OR "PW-26-137" OR coloradoquick.com OR "Quick Residence". Jack Wesson is also AR-54's architect: an email naming only Wesson is not enough for either job. **First load (§6) still to do** — do it on the next evening run (bills, draws One–Five, estimates, documents, photos), then remove this note.
   - Add terms for any new project from its record.

**Suppliers kept out of Needs Your Call (owner, 2026-12-10 — RULES §10, read it in full).** Builders FirstSource
(incl. Montrose Millwork), Timberline Ace Hardware, Viking Rentals, England Fence and Bruin Waste: keep recording their
invoices and payments as usual, but never raise a review item about them, and leave their lines out of every combined
item (payment checks, draw checks, A/P and QuickBooks payment lists — AGENTS B and C included). Write the count in the
run log (`suppliers: "<N> seen, <M> problems held back"`); on Sunday list the held-back problems in the run log's
`suppliers[]`. Never add facts to, or re-raise, the supplier items already open; the owner decides those.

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
  - **Plans, permit or report:** add the document **with the file attached** (RULES §8), and mark the older revision superseded.
  - **Every type above:** the attachment itself goes on the record (RULES §8) — download it, add it to the run's
    manifest, and run `node scripts/hub-attach.mjs apply` before §5. A Gmail link alone is never enough.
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

Also: every inspection event dated before today still `scheduled` → search for its result; found → apply it (RULES §4 "Results": done/failed, actual date, close the stale items it answers); none found → ONE company-level item `review/issue-insp-past-<YYYYMMDD>` listing them, one line each, plus one line in the notification (owner, 2026-12-10; replaces one `issue` per inspection; skip it if the morning Inspection watch already raised today's list and nothing changed). Every phase starting within 21 days with open constraints → `issue` (rank 1) naming the constraints. Every `deadline` event within 7 days → push notification line.

For every project, recompute and raise (once, keyed) any of the following:
- a CO notice due within 7 days or late;
- work done without a signed CO;
- a closeout item past due;
- an estimate's price expired while it is still open;
- a paid sub with no lien waiver (rank 3);
- an owner draw submitted more than 30 days ago and not funded.

### 3.6 Site photos (Dropbox, every run)

Daily and thorough (RULES §9): every mapped job folder, every month, every cursor. Script: `platform/scripts/dropbox-photo-audit.mjs` (env as §0: `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `NODE_USE_ENV_PROXY=1`, `NODE_EXTRA_CA_CERTS`).

1. **List.** `mcp__Dropbox__list_folder` each mapped job folder (RULES §4 "Site photos") with `recursive:true`, `max_results:600`, and keep calling with the cursor until `has_more` is false. Results over ~80K characters are saved to a tool-results file; read entries from there. Merge every entry into `scratchpad/photos/listing.json`. Never claim a folder is complete while a cursor is open.
2. **Audit.** `node scripts/dropbox-photo-audit.mjs audit scratchpad/photos/listing.json scratchpad/photos/run` → `plan.json` (missing photos per project/day/building, exact-copy folders skipped, videos and unmapped folders listed) and `preview-ids-<n>.json` (100 file ids each). Nothing is written to the Hub.
3. **Fetch.** For each `preview-ids-<n>.json`: `mcp__Dropbox__file_preview` with those ids (the result is saved to a file), then download each `thumbnail_url` at once (they expire) to `run/previews/<id without "id:">.jpg` (1024 px JPEG, no GPS/camera data). Retry any that time out. Never call `create_shared_link`.
4. **Apply.** `node scripts/dropbox-photo-audit.mjs apply scratchpad/photos/run` → uploads each preview to website storage and appends it to that day's `projects/<id>/photos/<day>` record (creates the record for a new day; `building` = the folder label). Add-only, version-checked, no duplicates (Dropbox id / name / sha256). It prints per-project counts by area and must end with "0 failed"; `applied.json` makes reruns safe.
5. Add one change line per job: "N new site photos (<date>, <building>)" with the folderUrl as the source. List skipped videos and unmapped folders in the run log.
6. Run `node scripts/hub-health.mjs <workdir>`: 0 missing files, 0 bad links.
7. If Dropbox needs sign-in or fails, say so in the run log and carry on; never remove photo docs because a listing failed.

**Inspection proof (every run, RULES §9).** For each inspection event without a real file: find the email(s) (`search_threads` with `includeTrash`), download the report/PDF/photo (`download_gmail_attachment`), or render the email to a PDF (sender, date, subject, body). Leave out invoice pages and black out signatures. Attach through the same upload flow as `hub-attach` (register → upload → mark stored → version-checked write of `attachments`), and add one `Proof: Result … · date · inspector · file` notes line, or `File: none found — <where you looked>`.

### 3.7 Punch list (read only, every run)

1. Read each active project's `projects/<id>/punch`. Never write to it (RULES §4 "Punch list").
2. In the run summary list open items (status not `done`) whose `due` is before today: "<Project>: <title> — due <date>". If there are none, say nothing.
3. If a new email/photo/document clearly matches an open item, add one `info` review item naming the item and the source. Do not change the item.

## 4. WEEKLY FULL run — the agent team

1. **Save each job's records** to JSON (§0.3) and save the sheet's `ap-data` JSON.
2. **Spawn the agents in parallel** with the Agent tool (general-purpose), giving each AGENTS.md, RULES.md, its input path and an output path:
   - one **project agent** per job in `projects` (AGENTS A);
   - **ap** (AGENTS B), **drawcheck** (AGENTS C), **calendar** (AGENTS D) and **newjobs** (AGENTS E).

   That's about 16 agents. Run them all at once; if a connector rate-limits, run them in waves of 8. An agent that fails or times out is re-run once. If it fails again, write `ok:false` in the run log and say which job wasn't covered — never pretend it was.
3. **Check every result before writing anything:**
   - drop any value without an https source;
   - drop anything that breaks RULES (vendors left off, invented projects or dates, bids written as invoices, a baseline change);
   - remove duplicates across agents (the same event from the project agent and the calendar agent, the same invoice from the project agent and the ap agent) by the RULES keys;
   - a human edit (`updatedAt` after `autoAt`) wins: raise a `conflict` item instead.
4. **Totals check (§3.3b).** After the writes, the amounts owed in the app must equal the Unpaid Bills sheet to the cent: per job, and app jobs + other = the sheet total. If not, fix it before §7.
5. **Schedules (Nick, 12/02: "take our time").** A job with no phases gets ONE draft from its project agent, as a Needs Your Call item. Nothing goes on the schedule until Nick says "Yes".
   - On "Yes" (§2), write the phases and set `baselineStart`/`baselineFinish` equal to the confirmed dates.
   - After that, dates move only with a source. The baseline never moves without Nick.
6. **Draw checks and payment checks always go first** in the notification when they find something missing, duplicated or unpaid.

## 5. Write

1. Batch the writes (≤ 50 per batch, `if_version` pinned).
2. For new review items, use the stable keys from RULES §5. Skip a key that already exists with any status.
   - **Before creating an item, skip it** (owner, 2026-12-10) when any of these is true:
     - a review item (project or company level, **any status**, also done / ignored / snoozed) has the same `dismissKey`;
     - `ops/state.checked` holds that `dismissKey` (or the old key);
     - it is about a supplier in RULES §10 (draw-check lines excepted — AGENTS C);
     - it matches a manager's rule in `ops/needs-rules` (`rules[].match`, whole words, any case, against the vendor,
       sender and title).
   - `dismissKey` and doc ids are **topic keys**, never dated keys: `issue-bruin-48943`, not
     `issue-bruin-2026-12-10`. A dated key lets the same question come back every day.
   - Write every new item **structured** (RULES §5, owner 12/09): `title` ≤ 70 characters, `question`, one-line
     `summary`, `facts[]` (one dated line each), `assumptions[]`, `opinion[]`, `source` (+ `sources[]`), and `detail`
     as the same content in labelled text (`Summary:` / `Facts: a • b` / `Assumptions:` / `Opinion:` / `Source:` lines).
     Never a paragraph that mixes them.
   - Notes you write or update: one `Label: value` per line (RULES §8).
   - The daily health check (`platform/scripts/hub-health.mjs`) lists a new open review item that misses any of these
     under "new long notes"; fix it the same run.
3. Write the run log: ArtifactData `set` collection `runs`, doc `<YYYYMMDD>-<am|pm|audit>`, with `{at:now ISO, kind:"update"|"audit", ok:true|false, summary:"<one or two plain sentences>", changes:[...], asked:<count>, problems:[...]}`.
   - If the run failed partway, `ok:false` and say what was not done.
   - Keep the latest 60 run docs; delete older ones.
4. Update `ops/state`:
   - `lastUpdateAt` / `lastAuditAt` = the run start time (only if the run reached this step);
   - remove `eveningRunStartedAt` (`{"__delete__": true}`), also when the run stops early;
   - add the `checked` keys;
   - update `openQuestions`.

## 6. New project, first load (after Nick says yes)

Do the full scrape that was done by hand for 122 Adams Way and 40 Mt Wilson Deck:
- every email and attachment about the job (plans, permits, deadlines, estimates, contracts, COs, draws, owner payments, vendor invoices);
- QuickBooks bills and payments matched by memo or document.

Load it with the rules above. Fill `facts`, `factsMoney` and `lender` per RULES §2 "Project record" (the `address` stays the street only), and a "Key Dates & Deadlines" document. On later runs touch these only when a source changes one (a permit status notice, a new signed contract/CO, a revised budget). Raise every gap as a review item.

## 7. Notify and finish

- **Nothing changed and nothing new to ask:** write the run log only. No notification.
- **Otherwise:** one push notification under 200 characters. Lead with what needs Nick, e.g. "Projects: 2 need your call (Sun Glass amount, new invoice project). 3 payments recorded, 1 pay link added."
- If a connector failed, say which one.
- The final message lists the changes and the asked items, with sources.
