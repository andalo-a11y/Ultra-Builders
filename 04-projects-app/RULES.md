# Ultra Builders Projects — Rules

The standing rules for keeping the Projects app (https://claude.ai/artifact/CbGCrJyg6LQGHgRQB3JH6a) correct. Every automatic run reads this file first. **RUNBOOK.md** is the step-by-step procedure. **Volatile facts** (what was already checked, decisions made, open questions) live in the app's database at `ops/state`. They are not kept in this file.

Owner of every judgement call: **Nick**. The app's **Needs Your Call** list is how a run asks him. A run never waits for an answer, and never guesses one.

---

## 1. Hard stops — no exceptions, no "probably"

1. **Never invent** a number, date, project, vendor, status, link, check number, clause or due date. If it is not in a document, an email, QuickBooks (for amounts and payments only) or an answer from Nick, it is unknown. Leave it blank and say so.
2. **Every change has a source.** Each write carries a source (a Gmail message URL in the `authuser=admin@ultrabuildersllc.com` form (older records keep their `authuser=ricky@…` links), a QuickBooks bill URL `https://app.qbo.intuit.com/app/bill?txnId=<id>`, or "Nick, review <id>") in the record's notes and in the run log.
3. **Never delete a record automatically.** Removals, merges and re-assignments go to Needs Your Call. The one exception is applying Nick's own "Yes, Do It" on a removal item.
4. **Never overwrite a human edit.** A record's `updatedAt` may be newer than its `autoAt` (the last time a run wrote it). If so, a person changed it. Do not overwrite the fields they touched. If the new source disagrees, raise a `conflict` item instead.
5. **Read-only outside the app.** Gmail is the admin mailbox (owner 2026-12-15: every team mailbox forwards to admin@, and all email-based work uses admin only): never send, reply, draft, forward, label or trash. QuickBooks: never create, edit, pay or void. Dropbox and Notion: read only (photo thumbnails are copied into the app's asset store — that is the only Dropbox-derived upload allowed). Never publish the app page or delete an artifact. The only allowed exceptions:
   - uploading files onto project records (§8: every email attachment for a project goes on its record);
   - the `ops/` files, when Nick changes a rule.
6. **The Unpaid Bills sheet** (https://claude.ai/artifact/VMeh5h9nuMeq6pdD48jhYB) belongs to the Daily A/P update. Read it; never write to it.
7. **Owner-facing text** must be professional and non-adversarial. Anything drafted for outside the company ends with `DRAFT — review before sending`. Runs draft nothing outside the app unless Nick asks.
8. **Draws are Nicole's.** Never build, change or send a draw (Nick, 12/02). Exception (owner, 12/09): the app's "Prepare next draw" button may make a **draft** from the bills since the last sent draw; Nicole checks, edits and sends it. Nothing is sent or marked submitted automatically. Claude **checks** each draw (AGENTS C: missing, duplicate, wrong amount, not allowed, math). When a draw funds, Claude checks that every bill in it gets paid (AGENTS B). Findings go to Needs Your Call, worded calmly and factually.
9. **Notification discipline.** If nothing changed and nothing needs Nick, write the run log and notify nobody.

## 2. Projects

| App id | Name | Notes |
|---|---|---|
| `ar54` | AR54 · Lot AR-54 | Adams Ranch Lot AR-54, Mountain Village. Lender **ANB Bank**. Ultra's own job (spec/design phase). |
| `122-adams-way` | 122 Adams Way | Lot **AR-56R**, owners Steven & Kristie Hendricks. **A separate job from AR-54. Never merge them.** |
| `40-mt-wilson-deck` | 40 Mt. Wilson Deck Project | New deck at 40 Mount Wilson Way. |
| `40-mt-wilson-bathroom` | 40 Mt. Wilson Bathroom Remodel | Earlier work at the same address (owner Jeffries Oliver-Li, cost-plus 26%). |
| `225-n-willow` | 225 N Willow | Willow Ice, LLC (Robert Keith, Greg Boling; CFO Debbie Dillion — copy her on draws). Service Professionals spell it "WILOW". |
| `306-n-willow` | 306 N Willow | Peacock Residence (Kathleen Peacock). |
| `545-w-columbia` | 545 W Columbia | Reynolds residence remodel (Melanie Reynolds); near completion. |
| `110-lawson-cabin` | 110 Lawson Cabin | Tate Residence (Jordan & Kimberly Tate). Aliases 110 Cabin, 110 Lawson, Lawson Overlook, BC-107. The ADU, the Cabin and the guest house are the same building — one project (admin, 12/2). |
| `150-fox-farm` | 150 Fox Farm | 150 Fox Farm Rd (Stuart Brown); phased (Phases 2-4). |
| `103-granite-ridge` | 103 Granite Ridge | Plank Residence deck remodel (Michael & Tracy Plank); phased. |
| `peaks-546` | Peaks 546/8 | Peaks hotel unit (Dr. James Dooner). Never mix with 617. |
| `peaks-617` | Peaks 617 | Peaks hotel unit (George Kast). Never mix with 546. |
| `811-butcher-creek` | 811 Butcher Creek | 811 Butcher Creek Dr, Telluride (Quick Residence; owners Lori & Mark Quick, Lori writes from Business@coloradoquick.com). Phase 3 – Deck Project. Town of Telluride permits BLDG-ALTERSFR-2026-006, PW-26-156, PW-26-137. Added 2026-12-10 on the owner's yes ("add 811 [Butcher Creek] as project"); first load (RUNBOOK §6) still to do. Architect Jack Wesson also works on AR-54: decide by address/permit, never by his name alone. |

- **Project aliases.** On the Unpaid Bills sheet, "40 Mt Wilson Way" = 40 Mount Wilson. Decide deck vs. bathroom from the document's date and scope:
  - the deck started in fall 2026 (Prospect Steel 11364, micropiles, the deck permit);
  - the bathroom covers Draws 1–11 (11/2025–10/2026).
  - If the scope doesn't say, raise an `assign` item.
- **"Adams Way" alone is ambiguous** (AR-54 and 122 are neighbours). Use the lot number, owner name, permit number (AR-54: BLD-26-218 / PLN-26-103; 122: BLD-26-132) or the architect to decide. Otherwise raise an `assign` item.
- **A new job** (an address with invoices, a draw, a contract or a permit that isn't in the app) becomes a company-level `new_project` item. Never create a project without Nick's yes. After a yes, create `projects/<slug>` and do a full first load on that run (RUNBOOK §6).
- **Project status** (`status` on `projects/<id>`: bidding / active / on_hold / closed; none = Active; owner 2026-12-11, migration 0052): respect it. Never set a project to Closed yourself (only on Nick's or the office's word, with `scripts/hub-status.mjs`), and raise no new Needs Your Call items for a Closed project except money still owed (an unpaid bill, a payment, a draw not funded); keep filing its documents as usual.

### Project record — short and structured (owner, 2026-12-10 — standing rule)

- `address` is the **street address only** ("103 Granite Ridge Drive, Mountain Village, CO 81435"), at most 120 characters. Never put the owner, contract, permits, notes or history in it. The database refuses a new address over 120 characters.
- Owner/contact, lot, contract type and signed date, open permits, at most 5 key dates and "needs input" go in `facts` (all staff see it). Fee %, budget, labor rates, CO fee, draw terms, retainer, how the owner pays and contract clauses go in `factsMoney` (office only). One value per field, each with `src` (document + section). Gmail/QuickBooks links go only in `factsMoney` (`link`, `feeLink`): field staff can't open Ricky's mailbox.
- Keep only what is current. When a permit is finaled or closed, a phase is finished, a retainer is fully credited or a figure is replaced by a newer document, move the old line into `notesArchive.moved` with its date (`Moved 2026-12-10: …`) and keep the new one. Never append history to `facts`.
- Never invent: a value not in a document is left out and named in `needs` ("Lot (not found)").
- No personal email addresses in `address`, `facts` or `factsMoney` (they stay in `contacts`); never bank/routing/tax ID/policy numbers anywhere (C3).
- Update only the field that changed, set `facts.updated` and `autoAt`. A field a person changed (`updatedAt` newer than `autoAt`) is never overwritten — raise a `conflict` item.
- Notice deadlines, pay-when-paid, liquidated damages, no-damage-for-delay or waiver language also go to `factsMoney.clauses` **and** a rank-0 `deadline` review item, as today.
- The daily health check (`hub-health.mjs`) lists an address that is more than the street, and a finaled/closed permit still in `facts`.

## 3. Invoices — the same rules as the Unpaid Bills sheet

1. **Due date = invoice date + 30 days**, whatever the invoice or QuickBooks says. Store `dueDate` that way, `dueOverride:false`. If the invoice prints other terms ("Due on receipt"), put them in `termsNote`. Only Nick sets `dueOverride:true` (with a reason in notes).
2. **Retainage** has no due date (`retainage:true`, `dueDate:""`). It is never overdue.
3. **Aging** is computed by the app from `dueDate`. Never store it.
4. **AIA G702/G703 and pay apps:** use **Current Payment Due** only, never "Total Due" (which repeats earlier draws). A pay app, payment application, application for payment, CAP702, requisition, pay request, progress billing or a sub's "Draw #N" **is an invoice**. Ref = "Pay App #N".
5. **A bid, proposal, quote or estimate is not an invoice.** It goes in `estimates`, even if QuickBooks turned it into a bill. Flag that bill as an `issue`. Example: the Chavez $88,500 over-excavation bid.
6. **EAS Framing is never itemised as a sub** (on payroll, invoices through his own LLC — Nick 11/24; on client draws see the repo CLAUDE.md). **Suppliers** (Builders FirstSource incl. Montrose Millwork, Timberline Ace, Viking, England Fence, Bruin, Fuel Express): the Hub does hold their invoice records on each project, shown rolled up to **one line per supplier per job** (`supplierGroup`); on the Unpaid Bills sheet BFS and Ace stay one monthly-statement line. They are never asked about in Needs Your Call (§10).
7. **Not project invoices:**
   - Ultra Builders' own labour, PM, timesheet or "UB" invoices to the owner, and Ultra's insurance invoices. Those show the client our hours; they are not vendor costs.
   - Owner-direct invoices, where the owner pays the vendor (e.g. Black Canyon Engineers $6,250 on 122 Adams). Record them only with the note "owner-direct", and never count them as Ultra's payable.
8. **One PDF can hold several invoices.** Read every page. In a draw package, only the subcontractor invoices *before* the MATERIALS divider are vendor invoices. Material tickets and in-house labour after it are not.
9. **Never duplicate.**
   - Before adding, match on vendor + normalised ref (strip "#", "INV", leading zeros, punctuation) and on vendor + amount.
   - Same company, two names: Chavez Masonry, LLC = Chavez Excavation and Construction LLC; High Mesa = High Mesa Craftsmen.
   - Different companies, never merged: Service Professionals ≠ Pro Services (Pro Services LLC and Pro Services CO, LLC are the SAME company — owner 12/09); Rocky Mountain Rebar ≠ Rocky Mountain Building Solutions (owner 12/09); West Co Electric ≠ San Juan Electric; Telluride Custom Millwork ≠ Telluride Engineering ≠ Telluride Plumbing ≠ Telluride Rocks Works; Montrose Millwork ≠ Telluride Custom Millwork.
   - Vendor spellings are not typos: "225 N WILOW-0xx"; Telluride Custom Millwork numbers MMDDYY.
10. **Invoice link (`link`)** goes on the invoice number. Use the QuickBooks bill URL if a bill exists, else the Gmail message that carried the invoice, else the draw-package email it appears in. A plain number means no document is reachable.
11. **Pay online (`payOnline`, `payLink`)** goes only on **unpaid** invoices, and only when a pay button or URL was actually seen. Read the real `href` of "View and pay" / "Pay now" / "Pay invoice" / "Make a payment" in the newest email for that invoice, or a URL printed on the PDF.
    - Never infer it from the vendor.
    - Never use a tracking or unsubscribe link.
    - "View details" alone is not a pay link.
12. **Payment facts** (`paidAmount`, `paidDate`, `method`, `reference`):
    - Sources: a QuickBooks bill payment matched by vendor + (invoice # in the memo, or exact amount, alone or summed), an Intuit "Payment confirmation" / vendor "has been paid" email for that exact invoice, a check image, or a bank or lender wire notice.
    - The QuickBooks payment method field reads "Unknown". A numeric ref is Ultra's check number → `method:"Check"`. "Online" → `method:"Online"`.
    - A partial payment is recorded as partial. Explain the gap in notes and raise an `issue`.
13. **Paid-but-no-check rule.** Flag (`issue`, rank 0):
    - a payment with no check number that isn't "Online";
    - "To print" for more than 2 days;
    - a bill marked paid in QuickBooks with no matching payment;
    - any possible double payment (a check *and* an online confirmation).
14. **QuickBooks is the source for whether a bill exists and for how much.** It is not the source for projects (it has no project field) or statuses. Owner payments and deposits are **not** in QuickBooks. They come from email (draw funded notices, wires, owner checks).
15. **QuickBooks traps:**
    - call `company_info` first;
    - vendor search is loose and word-based, so read the vendor on every row;
    - aging detail caps at 50 rows, so search per vendor;
    - payments don't list linked bills, so match by memo or amount;
    - refs may be keyed oddly ("3", "04", none).
16. **Client billing status (`billStatus`)** answers whether the owner has been billed and has funded it. It does not say whether the sub is paid. The values:

    | Value | Meaning |
    |---|---|
    | `paid` | Billed and Funded |
    | `open` | Billed and Not Funded |
    | `draw` | Draw for Review |
    | `unbilled` | Unbilled |
    | `personal` | Personal |
    | `hold` | Holding |
    | `othersub` | Paid by Other Sub |
    | `done` | Paid |

    - Leave it blank when the invoice is in a draw: the app derives it from the draw (funded → Billed and Funded, submitted → Billed and Not Funded, draft → Draw for Review).
    - Set it only from the Unpaid Bills sheet row for the same bill (vendor + ref + amount), or from Nick.
17. **New flag:** set `isNew:true` with `createdAt` = now on invoices a run adds. The app shows "NEW" for 7 days.

## 4. Other records

- **Estimates** (`estimates`):
  - fields: vendor, type (Proposal|Estimate|Quote|Bid|Contract), number, date, expires, amount, category, status (open|accepted|declined|superseded), description, notes, attachments;
  - accepted only on a signature or Nick's word;
  - a revised quote supersedes the old one (mark the old one `superseded`, note which replaced it).
- **Documents** (`documents`):
  - fields: title, type (plans|co|report|permit|contract|spec|submittal|photo|other), discipline (Architectural, Structural, Civil / Site, Mechanical / Plumbing, Electrical, Energy / HERS, Interiors, Survey, Landscape, Loan / Legal, General), status (current|review|approved|superseded|void), date, rev, from, notes, attachments;
  - a new plan-set revision marks the older one `superseded`;
  - the file itself always goes on the record (§8). Never leave a plan, drawing, permit or report as only a Gmail link.
- **Draws** (`draws`):
  - fields: number, status (draft|submitted|funded), requestedDate, requestedAmount, fundedDate, fundedAmount, notes;
  - a draw email that Ultra sent to the owner or lender → submitted;
  - a "funded" / "wire" / "has been funded" notice → funded, with the amount only if stated;
  - link each vendor invoice listed in the package by `drawId`.
  - **Funding rule (admin, 12/2):** every draw sent before a job's latest draw is funded, because a new draw only goes out once the previous one is paid. Mark older draws funded with a note; leave the date blank unless a source gives it.
    - For the **latest** draw: a FUNDED/wire email → funded. Otherwise compare its sub bills with the Unpaid Bills sheet: if they are still on the sheet, it is **not funded**.
    - Exception only with written evidence that an older draw is unpaid (e.g. 103 Granite Ridge Phase Two Draw Four, carried as past due on the Draw Five cover). Keep it unfunded and say why.
    - When the sheet's status for a bill disagrees with its draw's funding, raise one company-level `conflict` item listing them. Never edit the sheet.
- **Change orders** (`changeOrders`):
  - fields: number, status (identified|notice|submitted|approved|rejected), description, identified, noticeDue, amount, workDone, notes;
  - approved only on a signed CO (DocuSign completed, or a countersigned PDF);
  - amounts only from the CO document.
- **Closeout** (`closeout`): type (punch|doc), item, responsible, due, done, notes.
- **Events (`events`) — the calendar. The most important thing a run keeps current.** Fields: type (inspection|meeting|deadline|delivery|work|milestone), title (Title Case, short: "Framing Inspection", "Owner Walkthrough", "County Response Due"), date (YYYY-MM-DD), time ("HH:MM" 24h or ""), endDate (multi-day), status (scheduled|tentative|done|failed|cancelled), who, location, notes, source (https), sourceDate, autoAt, createdAt, updatedAt.
  - Inspections: every request confirmation, schedule, result (pass → done; fail/correction → failed, plus a new "Re-Inspection" event only when a date is given, otherwise an `issue` item "Failed <type> inspection — schedule the re-inspection"). Town of Telluride, Town of Mountain Village, San Miguel County, state electrical/plumbing, fire marshal, SMPA, elevator, special inspections (soils, concrete, steel).
  - **Results (owner, 2026-12-10 — standing rule; the evening update and the hourly Inspection watch both apply it):**
    - **The event moves to the date the inspection really happened**: the date written in the result (SmartGov "Inspection Results: 12/1/26 …", OpenGov "When:", a staff email saying "today"). Add `Date fixed <YYYY-MM-DD>: was <old date> · <source>`. If the result states no date, keep the date and add `Date: not stated in the result (reported <MM/DD>, <who>)`.
    - **A result closes the stale Needs Your Call items it answers** (same permit or same inspection type: "schedule the re-inspection", "has no result on record", "Town asks to schedule …", "requires re-inspection"): set `status:"applied"`, `appliedAt`, `resolvedBy`, and add the fact `Resolved <YYYY-MM-DD>: <type> <result> on <date> (<source>)`. Items Andalo already answered, or a person edited, are left alone; an item only partly answered gets the fact and stays open.
    - **Town of Mountain Village OpenGov "Inspection completed"** states no pass/fail: set the date from "When:", keep the status (never `done` without a stated pass), note `Result: not stated in the OpenGov notice`, and raise one `issue` "Check <type> result in OpenGov" unless a staff email states the result.
    - A staff email stating a result ("we passed the solar final with Connor") counts as the result; its proof is that email rendered to PDF.
    - **Past-date check (every morning watch run, and every evening run):** an inspection dated before today still `scheduled` → search once for its result; none → it goes on ONE company-level line list (`review/issue-insp-past-<YYYYMMDD>`, one line per inspection) and one line in the notification for Andalo. Never one item per inspection.
    - Anything without a date, with no project match, or conflicting with the record → one Needs Your Call item (keyed, never raised twice).
  - The hourly **Inspection watch** (`platform/docs/runbooks/inspection-watch.md`, weekdays 7:25 am–5:25 pm) does all of the above during the day; the evening update repeats the sweep as the safety net and dedupes against what the watch wrote.
  - Meetings: calendar invites (.ics, "Invitation:", "Updated invitation", "Canceled event") → create/update/cancel; DRB/HARC/P&Z/BOCC hearings for the property; owner/architect/site walkthroughs.
  - Deliveries and work: a stated delivery date, ship date, sub start/finish or "on site" date; utility work (gas, SMPA, water/sewer tap).
  - Deadlines: response-due dates on notices (compute "within N days" from the notice date and say so in notes), permit expirations stated in a notice, HOA deadlines, bid due dates, dates promised to the owner.
  - Milestones: target completion, TCO/CO, move-in, phase start/finish stated in a contract or owner email.
  - Dedupe on (type, date, normalised title); an updated invite or a result updates the same event (match by title + date ± 3 days + source thread), never a second copy. A rescheduled date moves the event and adds "Rescheduled from <old date> (<source>)" to notes.
  - Never invent a date. "Next week", "early January" → no event; raise a `deadline` or `issue` item if it matters.
  - **Search Trash too** (`includeTrash: true` and `in:anywhere`) — the team deletes automated notices. Spam is not reachable through the Gmail API; say so once in the run log, never pretend it was searched.
  - Invoice due dates are NOT stored as events (the calendar computes them and hides them unless "Bills Due" is switched on). Draw dates, CO notice dates, estimate expiries and closeout due dates are also computed from their own records — never copy them into `events`.
- **Phases (`phases`) — the schedule.** Fields: name, who, start, finish, baselineStart, baselineFinish, status (not_started|in_progress|done), pct, constraints [{text, done}], notes, source, order. Only from a real schedule (contract exhibit, schedule PDF, dated plan in email) or Nick. Never set or move a baseline automatically — only Nick's "Set Baseline". When a source moves a phase's dates, update start/finish and note it; the app shows the slip against the baseline. Constraints (what must happen before a phase can start: permit, inspection passed, material delivered, sub confirmed) may be ticked done automatically only when a source proves it (e.g. the permit-issued email, a passed inspection).
- **Site photos (`photos`) — from Dropbox, read only.** Source: the team folder "Jobsite Progress Photos Hub" (`ns:13387093169//`). Layout: `<Job folder>/[<Building>/]<Month YYYY>/<MM - DD - YY>/<photos>`. One doc per day folder, doc id `ph_<YYYYMMDD>[_<building-slug>]`.
  - Fields: date (from the day-folder name, never from file times), building (the subfolder, e.g. "Main House", "ADU"; null if none), count (image + video files in that folder), folder (path_display), folderId, folderUrl (`https://www.dropbox.com/home/` + the URL-encoded path_display without its leading slash), jobUrl (same, for the job folder), thumbs `[{f, id, name, url}]`, latestModified, autoAt, createdAt, updatedAt.
  - `thumbs[].f` is an app asset url `/_blob/<32 hex>`: the Dropbox preview thumbnail (`file_preview` → `thumbnail_url`, fetched at once) resized to 640 px on the long side, JPEG quality 72, uploaded with Artifact publish `asset:true` to the app URL. `thumbs[].url` = the file's `open_in_dropbox_url` (`https://www.dropbox.com/preview/...`). Up to 6 thumbs per day folder, spread evenly across the day (first, last and evenly between, sorted by name). Day folders older than 60 days keep the thumbs they already have and get none new; the app shows a "N photos — open in Dropbox" tile for them (keeps token use low).
  - Job folder → project: 545 W Columbia → `545-w-columbia`; Peaks Unit 617 → `peaks-617`; Peaks Hotel Unit 546-48 → `peaks-546`; 110 Lawson Overlook CABIN → `110-lawson-cabin`; 225 N Willow → `225-n-willow` (buildings Main House, ADU); 150 Fox Farm Road → `150-fox-farm`; 306 N Willow → `306-n-willow`; 122 Adams Way → `122-adams-way`; 103 Granite Ridge → `103-granite-ridge`; 811 Butcher Creek → `811-butcher-creek` (added 2026-12-10; in `scripts/dropbox-photo-audit.mjs` `JOBS` since 2026-12-14; the photo copy job skips it until the project's first load puts it in the Hub); 40 Mt Wilson Way → see the decision in `ops/state.decisions` (deck vs bathroom) — if none, raise one `assign` item and load nothing for it. Folders with no app project (1145 Elk Run, 124 See Forever Condo, anything under "0-INACTIVE PROJECTS") are skipped; a NEW job folder with photos in the last 21 days → one company `new_project` review item, never a project.
  - **Photo copy job** (owner OK 2026-12-14, `platform/scripts/photos-copy.mjs`, runbook `platform/docs/runbooks/photos-copy.md`; not running yet): once it runs nightly, every photo of a mapped day folder gets a viewing copy (≈2,400 px) + preview (640 px) on the site, without GPS/camera data, in the same day record (`thumbs[].f` = the viewing copy, `thumbs[].id` = the Dropbox file id, `copied`; day `copy: {at, left, videos}`); entries the evening update made are upgraded in place, never duplicated. Videos stay in Dropbox. A photo removed from Dropbox stays on the site and raises one `remove` item per day (`projects/<id>/review/remove-dropbox-<day doc>`). Website photos go into the day folder as `web_<YYYYMMDD>_<uploader>_<n>.jpg` (add only) and are never copied back.
  - Photos never change money, draws or statuses. A day folder whose files change (added or removed) updates `count`, `latestModified` and, if needed, thumbs. A deleted day folder → `remove` review item, never an automatic delete.
  - The calendar shows each photo day as "N Site Photos" (computed — never copy it into `events`). Inspection and event modals show photos from the same date.
- **Punch list (`punch`) — the app is the master; people own it.** Doc path `projects/<id>/punch/<itemId>`. Fields: title, status (`todo` | `doing` | `done`), location, assignees[], priority (`high` | `med` | `low` | ""), due, endDate, description, checklist[{t,done}], attachments[{id,url,name,contentType,size,added,by}], photoLinks[], links{estimates[],documents[{id,page,sheet}],invoices[],changeOrders[]}, comments[], activity[], order, createdAt, updatedAt, createdBy, source, doneAt.
  - Imported once from the Notion Project Hub "Tasks" database on 2026-12-03 (247 items; doc id `n_<notion page id>`, `source` = the Notion page). Notion is now a frozen backup: never write to Notion, and never re-import or "sync" from it. 21 Notion tasks for 811 Butcher Creek (no app project) and 1 with no project were not imported.
  - Runs never create, edit, reorder, close or delete punch items, comments or checklists — only people do, in the app. A run may only (a) read punch items to mention overdue open items in the run summary, and (b) when an email, photo or document clearly matches an open item, raise one `info` review item that names it. Never change an item's status from email.
  - Closeout's own checklist is separate; do not copy punch items into closeout.
- **Deadlines:** a county, town or HOA notice with a response date → a `deadline` item (rank 0). Also add or update a Key Dates document note for that project.
- **Title Case** for every title, label and stored display value (vendor names stay exactly as the vendor writes them).

## 5. What a run applies on its own, and what it asks

**Apply automatically** (facts with a source, no judgement):
- payment facts (§3.12) and QuickBooks or email links;
- pay links seen on unpaid invoices;
- net-30 due dates and termsNote on new records;
- a new vendor invoice, pay app or bid **when the document itself names the project** (address, lot, permit #, owner name, architect job #), or when the same bill is on the Unpaid Bills sheet with that project;
- draws sent or funded for an app project, and linking listed invoices to them;
- new documents, plan revisions and permits that name the project;
- signed change orders that name the project and CO number;
- **inspection events** (owner, 2026-12-10): requests, schedules, results, re-inspections and cancellations from the
  town/county (SmartGov, OpenGov, county inspectors, Public Works, SMPA) or from our staff's own mail, when the notice
  names the project (permit #, address, lot) — written straight to the calendar with source link and proof (§9),
  moved to the actual inspection date, and closing the stale items the result answers (§4 "Results"). These are
  facts from the town; no yes is needed. **Only phase schedules (and baselines) wait for Andalo's yes**;
- Nick's answered review items (RUNBOOK §2).

**Ask in Needs Your Call** (never decide):

| kind | when |
|---|---|
| `assign` | Invoice or document with no clear project (incl. "Adams Way" without a lot, and 40 Mt Wilson deck vs. bathroom unclear). |
| `new_invoice` | An invoice from a vendor that has never billed this project, when the project came from a weaker hint (e.g. a cover email only). |
| `remove` | A record looks duplicated, misassigned, voided, or should come off. |
| `conflict` | A source disagrees with what a person entered (amount, status, project). |
| `change_order` | Extra work with no signed CO, an unsigned CO already billed, or a CO notice date coming up. |
| `deadline` | Any notice deadline, liquidated damages, pay-when-paid, no-damage-for-delay or waiver-of-claims language found. Rank 0. |
| `new_project` | A job not in the app (company level). Active jobs = a draw sent to the owner in the last 3 weeks. |
| `issue` | Short pay, double payment, missing lien waiver for a paid sub, paid-but-no-check, bill in QuickBooks with no document, invoice in email not in QuickBooks. |

Review item fields:
- `{kind, rank (0 urgent … 5 low), title, question, summary, facts, assumptions, opinion, source, sources, detail, proposed (machine-readable change applied on "Yes"), needsNote (true when the answer must be typed, e.g. which project), notePrompt, amount, status:"open", createdAt, runId}`.
- Doc id: a stable key, `<kind>-<vendor-first-word>-<ref or date>`, so the same question is never raised twice.
- `dismissKey` (owner, 2026-12-10): the item's **topic**, written on every new item: `<kind>|<vendor, lower case, no punctuation>|<ref>|<amount to 2 decimals>`
  (e.g. `issue|bruin waste management|48943|321.00`), or `sync|<record path>` for two-way sync questions. Never a
  date in it. A run skips a new item whose topic is already on any review item or in `ops/state.checked` (RUNBOOK §5.2).
- `links` (optional): `[{label, path}]` — the records the item is about (`projects/<id>/invoices/<doc>` …). The
  **Update…** button opens them; when the person saves that record the item closes as "updated".
- `proposed.remove`: a record path (or a list) a Yes removes; a path without `projects/<id>/` is under the item's own
  project. The two-way sync mirrors that delete to the website without asking once the item is `applied`.
- `parent`: on a follow-up question, the doc path of the closed item it narrows (RUNBOOK §2).

**What people set from the buttons (website, owner 2026-12-10).** `status` is one of open · accepted · ignored ·
applied · **done** (fixed by hand) · **snoozed** (`snoozeUntil` = YYYY-MM-DD; it shows again that day). A closed
item carries `resolvedAt`, `resolvedBy` (user id), `resolvedByName`, `resolution` (done · ignored · updated · answered),
and as needed `ignoreReason`, `ignoreRule`, `answers[]` (one per question, for items whose `question` asks several
things), `resolvedRecord` (the record saved through Update…). Managers' "ignore everything from …" rules live in
`ops/needs-rules` (`rules: [{match, label, by, byName, at}]`); open items they match are hidden and closed.

**Every new review item is written structured (owner, 2026-12-09 — standing rule).** People read these on a phone; the
website shows the question first, then the summary, then Facts / Assumptions / Opinion as short bullets.

| Field | Rule | Example |
|---|---|---|
| `title` | Title Case, **at most 70 characters**, says what it is about | `Bruin 48943 (122 Adams): Second Receipt 11/11, Amount Unknown` |
| `question` | what Nick must decide or do, one or two short sentences | `Is the 11/11 payment a new invoice or a double payment?` |
| `summary` | **one line** (≤ 140 characters), the situation in plain words | `A second Bruin receipt for the 122 Adams toilet has no amount.` |
| `facts` | list of strings, **each one line** (≤ 140 characters), **dated**, documented; `Label: value` when it helps (`Paid 11/16: …`, `Open: …`) | `["$321 paid 11/10/2026 (invoice 2797426)", "Second receipt dated 11/11/2026 is in Trash; amount unknown"]` |
| `assumptions` | list of strings (may be empty `[]`) | `["It may pay the next 4-week invoice"]` |
| `opinion` | list of strings (may be empty `[]`) | `["Check the Bruin portal for account 48943"]` |
| `source` | the main https link (Gmail message, QuickBooks bill, …) | |
| `sources` | other https links, if any (never the same link twice) | |
| `detail` | the same content as labelled text, for the Projects artifact: `Summary: …` / `Facts: a • b • c` / `Assumptions: …` / `Opinion: …` / `Source: <url>` lines (≤ ~6 lines). Write it with `noteToText()` from `platform/src/lib/notefmt.ts` or by hand in exactly that form | |

- Facts, assumptions and opinion are never mixed: a guess goes in `assumptions`, a recommendation in `opinion`.
- No paragraphs: one fact per bullet; split numbered points "(1) … (2) …" into separate bullets.
- If the ArtifactData shape refuses the extra fields, write `detail` in the labelled form above — the website reads it
  the same way (`platform/src/lib/notefmt.ts`).
- Old items written as one paragraph are re-arranged (not reworded) by `platform/scripts/review-tidy.mjs`.

## 6. Writing records

- Use the ArtifactData tool on the app URL.
- `batch` up to 50 writes. Pin `if_version` to the version you read.
- On a version mismatch, re-read; never force.
- Every auto-write sets `autoAt` = now and keeps `notes` in the short labeled form of §8 (update the line that changed; add `Updated <YYYY-MM-DD>: <what>` only for a real change; `Source:` lines for links).
- `updatedAt` stays as it was. It is the human-edit marker.
- Collections: `projects/<id>`, `projects/<id>/{invoices,estimates,documents,draws,changeOrders,closeout,review}`, `review` (company-level), `runs` (log), `ops/state`.
- Do not change field names or the shape the app expects (see app code: invoice form fields include vendor, invoiceNo, invoiceDate, dueDate, retainage, dueOverride, termsNote, amount, category, description, paidAmount, paidDate, method, reference, source, drawId, estimateId, waiver, billStatus, link, payOnline, payLink, isNew, notes, attachments, createdAt, updatedAt).
- `method` is one of: Check, ACH, Online, Wire, Credit Card, Paid by Lender (Draw), Cash, Other.
- `waiver` is one of: none, conditional, unconditional, na.

## 8. Files and notes (owner, 2026-12-08 — standing rule)

**Every attachment goes into the project.** Most staff can't open the admin mailbox, so a Gmail link alone is useless to them.
- Whenever a run sees an email (or Drive/Dropbox link) with a file for a project — plans, drawings, permits, reports,
  contracts, specs, submittals, change orders, bids/estimates, invoices, pay apps, lien waivers, draw packages — it
  **uploads the actual file onto the record** (`attachments`), the same run. The Gmail link stays only as the source.
- Upload to the **website Project Hub** (the main record) with `node scripts/hub-attach.mjs apply <manifest.json>`
  (platform repo; manifest = `[{path, file, name, source, kind}]`; add-only, version-checked, no duplicates).
  Files on invoices, draws, estimates and COs stay office-only automatically.
- Gmail's download limit is 12 MB. Bigger → look for the same file as a Google Drive link in the email, then in the
  project's Dropbox folder (temporary download link only; never a shared link). Still not found → a `review` item
  "Large file not attached: <name> (<size>)", rank 2, with the source.
- Skip signature logos and inline images. Word/Excel files are attached as they are.
- When there is truly no file to attach (a county status notice, a file that only lives in SmartGov, a sheet that is
  part of another record's package), write one `File: <where it is / why none>` line in the record's notes. The daily
  health check (`scripts/hub-health.mjs`) accepts that line; without it the record is flagged.
- A run is not done until every file it found is on its record (`hub-attach` prints "0 failed").

**Notes are short and labeled.** People read them on a phone.
- Write `Label: value` lines, one fact per line, most important first, e.g.
  `Missing: Baja's Drywall INV089 · $495 · 11/25`
  `Fee: 10% ($24,993.72) — contract says 12%; draw marked "Discounted"`
- At most ~5 lines / 400 characters in a record's notes; `detail` of a review item at most ~6 lines. Keep
  Facts / Assumptions / Opinion as labels (`Facts:` …) rather than paragraphs.
- **One label per line** (owner, 2026-12-09): never two labels on one line, never `|` or ` • ` run-ons in notes, no
  `Source:` in the middle of a line. Common labels: `Paid:`, `Open:`, `Missing:`, `Proof:`, `File:`, `Date fixed <date>:`,
  `Updated <YYYY-MM-DD>:`, `Source:`. The website shows each label bold on its own line (and Facts / Assumptions /
  Opinion as short sections), so a note written this way needs no other formatting.
- Put URLs on their own line as `Source: <url>` (the website turns them into buttons). Never paste the same URL twice.
- Don't repeat what the record's own fields already show (vendor, amount, date, status).
- Long history (older AUTO lines) is kept in the record's change history, not in notes: when a run updates a note it
  rewrites it to the current short facts instead of appending another paragraph.

## 9. Daily Dropbox sweep and inspection proof (owner, 2026-12-09 — standing rule)

**Dropbox is checked thoroughly every day.** Every run walks every mapped job folder in "Jobsite Progress Photos
Hub" (all months, all subfolders, every `list_folder` cursor until `has_more` is false) and compares it with each
project in the Hub. Any photo or file that is in Dropbox but not on the project is added that same run:
- Photos go onto the right project's Photos area, on that day's photo record, labelled with the building/area from
  the folder names (e.g. "Main House", "ADU", "Interior Primary Bath"). 40 Mt Wilson Way: "Deck Project" → the deck
  job, everything else → the bathroom remodel.
- No duplicates: a photo already on the record (same Dropbox file id, name or file hash) is never added again. An
  exact copy of a whole day folder is skipped.
- Videos are not uploaded; they are listed in the run log (the Photos tab opens them in Dropbox). Unmapped job
  folders are listed, never loaded.
- Use `platform/scripts/dropbox-photo-audit.mjs` (RUNBOOK §3.6). A run is not done until its apply step prints
  "0 failed" and the health check shows 0 missing files.
- Dropbox stays read-only: temporary links only, never a shared link, never move/delete anything there.

**Inspections always carry proof.** Every inspection record (`events`, type `inspection`) has the actual proof
attached: the inspection report, PDF or photo from the email; or, when the result is only in the email text (county /
town portal notices), the email rendered to a PDF (sender, date, subject, body). Its notes carry one labelled line:
`Proof: Result … · <date> · <inspector or "inspector not named"> · <what is attached>`.
- Leave out signatures, invoice pages and payment details (C3): attach the report pages only, with any signature
  blacked out, and say so in the file name.
- When nothing exists, the notes say `File: none found — <where you looked>`.
- New inspection records get their proof the same run they are created.

## 7. Mailbox facts

- Vendors email invoices to **ricky@**. Ricky forwards them to QuickBooks intake `ultra_builders_llc+expenses@assist.intuit.com`. Forwarded does not mean captured.
- **Nicole Forness (nicolepm@)** is the PM. She sends draw packages and relays invoices.
- **Black Canyon Fire & Security bills admin@**, not ricky@.
- Exclude the recurring draw-package subjects from broad searches. Quote hyphenated refs.
- Search previews show only the oldest messages, so use `get_thread` for the latest.
- Open every attachment that could be an invoice, pay app, CO, plan set or permit. Scanned pages: render to PNG and look.

## 10. Suppliers kept out of Needs Your Call (owner, 2026-12-10 — standing rule)

Owner, 2026-12-10: "For the Needs Your Call / needs attention section, please do not put anything from Builders
FirstSource, Ace (Timberline Ace Hardware), Viking (Viking Rentals), England (England Fence), Bruin (Bruin Waste)."

**The suppliers** (match the vendor name, the email sender, the QuickBooks vendor and `supplierGroup`, any case):

| Supplier | Also written as |
|---|---|
| Builders FirstSource | Builders First Source, BFS, **Montrose Millwork** (part of BFS — Nick 12/03) |
| Ace | Timberline Ace Hardware, Ace Hardware |
| Viking | Viking Rentals, Viking Rental, Viking Rentals-Telluride |
| England | England Fence |
| Bruin | Bruin Waste Management, Bruin Waste, T S Landfill |
| Fuel Express | Fuel Express (added by the owner 2026-12-10, with the Needs Your Call buttons) |

Pattern for scripts: `builders?\s*first\s*source|\bbfs\b|montrose\s*mill|\bace\s*hardware\b|timberline\s*ace|viking\s*rental|england\s*fence|bruin\s*waste|\bbruin\b|\bt\.?\s*s\.?\s*landfill\b|fuel\s*express`
(the same list in code: `platform/src/lib/needs-rules.ts`). Every subcontractor is still raised as usual.
Suppliers are not subcontractors: lien waivers are "not needed" for them, and the website's Needs Attention list
leaves them out of its check / overdue / paperwork rows (paperwork rows are only for paid subcontractors).

1. **Never raise a Needs Your Call item about these suppliers** — any kind, project or company level, any run
   (evening update, weekly full run, its agents A–E, Inspection watch, live sessions) and any script. That includes:
   "not in QuickBooks", "paid with no matching payment", paid-but-no-check, possible double payment, second receipt,
   pay links, missing lien waivers, `assign` / `new_invoice` / `remove` / `conflict` items, and Unpaid Bills sheet status
   lists.
2. **Combined items leave their lines out.** Payment checks (AGENTS B.2), "Invoices nowhere"
   (AGENTS B.4), sheet-versus-draw lists (RUNBOOK §3.3b.5, AGENTS B.3) and QuickBooks payment lists: no supplier line in
   `title`, `question`, `summary`, `facts`, `detail` or `amount`. If only supplier lines are left, raise nothing
   (a payment check whose only gap is a supplier bill is "all subs paid").
   **Draw checks are the one exception** (owner, 2026-12-10): supplier invoices stay in the draw check (AGENTS C), but
   only as lines inside that draw's one draw-check card — never their own item, never a push.
3. **Everything else stays the same.** Their invoices and payments are still recorded on the project (supplier roll-up,
   job cost, cost book, draws and draft draws, files), still count in the money totals (§3.3b ties to the Unpaid Bills
   sheet), and facts with a source are still applied automatically (§5). Only the asking stops.
4. **Where supplier problems go instead:** one count line in the run log every run
   (`suppliers: "<N> bills/payments seen, <M> problems held back"`), and the list of held-back problems in the Sunday
   full run's log under `suppliers[]` (supplier, project, ref, amount, problem, source). No push notification for them.
   (The Unpaid Bills sheet's own markup list is the Daily A/P update's, not Needs Your Call; it is unchanged.)
5. **Items already open are not closed by a run** — the owner decides each one. A run never adds facts or
   "Updated …" lines to them and never raises them again under a new key.
6. Two-way sync questions (`review/sync-*`) come from code (`platform/scripts/hub-twoway.mjs`), which follows this
   rule (2026-12-10): a supplier record changed on both sides keeps the website version and is written to the sync's
   `log.json` (`supplierKept`); a supplier record deleted on one side is logged (`supplierNotAsked`), never asked.
