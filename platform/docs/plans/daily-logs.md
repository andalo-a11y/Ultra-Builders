# Plan: daily logs (what happened on each job each day), plus a client update the office approves

Status: **APPROVED by the owner 2026-12-09** ("yes, build all of it"): every question in §6 is answered with its
**Suggested** answer, and the DATA-MAP rows in §3 and the NWS row are OK'd (recorded in DATA-MAP as **§8ag**, since
§8ae/§8af were taken by then). Build: migration `0042_daily_logs.sql`; build notes and what is left are in §8 below.
(Was: plan only, for owner review 2026-12-09.) Related: DATA-MAP §8d/§8f/§8y (time clock),
§8n (site photos), §8r (portals), §8i/§8aa (assistant, translation), `docs/plans/client-section.md`.

## The owner's question

> "Is this just like what was done each day at each project so the client knows?"

**Short answer: yes, and one more thing.** A daily log is a one-page record per job per day: who was on site and for
how long, the weather, what got done, deliveries, inspections, visitors, problems or delays, and that day's photos.
It does two jobs:

1. **Our own dated record (internal).** If a job runs late or the scope changes, the log is the proof of what happened
   on which day ("rained out 3/14", "waited on owner's tile choice 3/15–3/19", "inspector failed framing 3/20"). This
   is what backs a change order or a delay claim. The client never sees this version.
2. **A short, friendly update for the client** ("Framing on the second floor is done; drywall delivery Thursday"),
   with a few good photos. The office reads and approves it first. **Nothing goes to a client by itself.**

Most of it fills itself in from what the app already has, so the foreman only checks and adds a line or two.

## 1. What the app already has (facts, from the code)

| Piece | Where it is today | What the log would reuse |
|---|---|---|
| Time clock entries: person, project, clock in/out (server time), lunch, **work done** (fixed list: framing, concrete, drywall, paint, plumbing, electrical, carpentry, demo, material, cleanup, other) and a **"what I did" note** | `time_entries.work`, `.notes` (`supabase/migrations/0006_timesheets.sql`, `0008_time_clock_v2.sql`); screens `src/app/(app)/time/**` | Crew list, hours, work chips and notes, pre-filled |
| Foreman switch (a foreman can clock the crew in/out) | `company_members.foreman` (`0008`) | Who drafts the log |
| Per-person crew hours are **office-only** (owner 2026-12-09, draws) | DATA-MAP §8t, `/api/hub/draw-labor` | Same rule on the log |
| "Other location" time (not on a project) | `time_entries.other_place` (`0032`) | Never on a project's log |
| Job-site pin per project (lat/lng) | `job_sites` (`0006`) | Where to look up the weather |
| Site photos, one record per day (date, building, photos) plus photos from clients and subs | Hub `projects/<id>/photos`, `projects/<id>/guestphotos` (`0020`, `0031` previews) | "Photos of the day", pre-attached |
| Calendar events of type **inspection** (scheduled / passed / failed) and **delivery** | Hub `projects/<id>/events` (`src/hub/page.ts`, `EV_TYPES`) | Inspections and deliveries for that day, pre-filled |
| Schedule phases | Hub `projects/<id>/phases` (`0009`) | "Phase this work belongs to" (optional) |
| Client and sub portals, screens picked per portal | `portals`, `portal_screens` (`0024`) | A new "Updates" screen for clients |
| Assistant (Anthropic, owner OK'd the data terms 2026-12-09) and Spanish ↔ English translation | `0011`, `0033`; DATA-MAP §7 | Optional AI draft of the client update; Spanish notes readable in English |
| Push notifications and the in-app inbox | `0010`, `message-push` (§8w) | "Log not done yet" reminder to the foreman (later) |

There is **no daily log today**, and no weather data anywhere in the app.

## 2. What we'd build

### 2a. The foreman's phone flow (60 seconds or less)
Opened from Time (after clock-out a button says **"Today's log for <job>"**), from the Hub project, or from a 4:30 pm
reminder (later step). Everything below is already filled in; the foreman scrolls, taps, sends.

1. **Crew on site** (from the time clock): names and work chips. Tap a name to untick it if it's wrong (the office
   fixes the time entry itself in Time Review; the log never changes hours).
2. **Subs on site:** tap the subs on this job (from the project's sub contacts / portals) and type a head count
   ("Sam's Electric · 3"). EAS Framing is **never** listed here: it is our payroll crew (owner rule) and shows under
   crew when its people are on the clock.
3. **Weather:** filled in automatically (2c). Tap "Weather stopped or slowed work" if it did.
4. **Work done:** one box, pre-filled from the crew's work chips and notes ("Framing, carpentry. Ana: set trusses
   east side. Luis: sheathing north wall"). The foreman edits it into one or two sentences. Phone dictation works here
   (it's the phone's own keyboard microphone, not ours).
5. **Inspections and deliveries:** today's calendar events of those types are listed; tap "passed / failed / didn't
   come" and "arrived / short / didn't come". "+ Add" for one that wasn't on the calendar.
6. **Visitors:** "+ Add" (name, company, why). Usually empty.
7. **Delays or problems?** No (one tap) / Yes → pick a reason (weather, waiting on owner/architect decision, waiting
   on inspection, material late or wrong, sub no-show, access, other), a short note, and "Could this cost time or
   money?" yes/no.
8. **Photos of the day:** that day's site photos are attached automatically; tap a star on the best 3–6 for the
   client update. "+ Photo" adds one (same upload path as Site Photos, GPS stripped).
9. **Send to office.** The log is saved as **Submitted** with the foreman's name and time.

A field worker who isn't a foreman can also start the log if no one has (question 2).

### 2b. The office side (desktop or phone)
- **Daily Logs** list per project (Hub, Field group) and across all jobs (Clients group, `client-section.md`): one row
  per job per day, coloured by state: *Not started* · *Draft* · *Submitted* · *Signed off*. Days with crew on the
  clock but no log show as "Missing" so nothing slips.
- The office reviews, fixes wording, and presses **Sign off**. A signed-off log is **locked**: later changes are added
  as a dated **note added after sign-off** (who, when, why), never by overwriting. This keeps the record usable for
  claims (root CLAUDE.md: keep facts dated).
- A delay marked "Could cost time or money" appears at the top of the log, and on sign-off the office is asked:
  **"Start a change-order record?"** Yes creates a change order in `projects/<id>/changeOrders` with status
  *Identified*, the date, "Source: Daily log 3/14/2027", and the note. It also shows the reminder: **"Check the
  contract for a notice deadline."** The app never fills in a clause number or a deadline it doesn't have; if the
  contract isn't in Documents it says *Needs input: contract notice clause*. Nothing is sent to anyone.
- **Export:** "Download logs as PDF" for a date range (e.g. everything from 3/1 to 3/31 for a delay claim), with
  photos, weather and the after-sign-off notes, one log per page. Built in the browser like the draw PDFs (pdf-lib,
  already used), no third party.

### 2c. Weather (automatic, free, no key)
- **Source proposed: the US National Weather Service API (`api.weather.gov`).** It is free, needs no account or key,
  and its data is "open data, free to use for any purpose" ([NWS API documentation](https://www.weather.gov/documentation/services-web-api)).
  It asks every app to send a User-Agent naming the app and a contact, which may become an API key later (same page).
- **Not proposed: Open-Meteo.** It is also free with no key, but the free tier is for **non-commercial use only**
  ([Open-Meteo terms](https://open-meteo.com/en/terms)), and a contractor's app is commercial. (A paid plan exists.)
  For reference, Buildertrend fills weather from the job's address using Aeris Weather, a paid provider
  ([Buildertrend help: Daily Logs Overview](https://buildertrend.com/help-article/daily-logs-overview/)).
- **How:** once a day at 7 pm (Denver) a server job (Supabase Edge Function, same place as the reminders) asks NWS for
  the nearest station's observations for each job that has a log or crew on the clock that day, and stores a short
  summary on the log: conditions, high/low °F, precipitation, wind, and the station name. The phone never calls NWS.
  NWS keeps station observations for **7 days only** (same NWS page), so a missed run is retried the next evening and
  then marked "Weather not available".
- **What NWS receives:** the job pin **rounded to 2 decimals (about 1 km)**, never a client name, address or person,
  and our server's address. That needs a new row in DATA-MAP §7 (below).
- A job with no pin shows *Needs input: set the job-site pin* (Time → Job Sites) and the foreman types the weather.
- Mountain caveat: the nearest NWS station can be miles away and at a different height (e.g. an airport). The log
  shows which station was used, and the foreman can correct it ("snow on site, station says clear").

### 2d. The client update (separate from the internal log)
- From one log, or from a week of logs ("This week at 103 Granite Ridge"), the office presses **"Write client update"**.
- The update is its own short text plus the starred photos. It **never copies** crew names, hours, sub head counts,
  visitor names, internal delay notes or anything about money, unless the office types it in.
- **Optional AI draft:** a button "Draft it for me" asks the existing assistant to write the update from the log, in
  plain friendly words, with C3 numbers masked as today. The owner already OK'd the Anthropic data terms (DATA-MAP
  §7). The draft is marked "AI draft" until a person edits or approves it. Buildertrend sells the same idea ("AI tool
  for 97% faster client updates", [Buildertrend press release](https://buildertrend.com/press-releases/buildertrend-launches-ai-tool-for-97-faster-client-updates/)).
- **Approve and publish:** only owner, admin or office can press **Publish to client**. Then, and only then, the update
  appears in that client's portal on the **Updates** screen, if the office switched that screen on for the portal.
  The office may also tick "Tell the client" (one in-app/push notice: "New update from Ultra Builders"). Publishing
  is the office's own act; nothing is published or sent on a timer.
- A published update can be **withdrawn** (it disappears from the portal; the record of what was shown and when stays).

### 2e. Who sees what

| Who | Internal log | Client update |
|---|---|---|
| Owner, admin, office | All projects: everything, including per-person hours | Write, edit, AI-draft, publish, withdraw |
| Foreman / field staff assigned to the job | Their jobs: write and edit until sign-off; see crew **names** and the **crew total** hours, not each person's hours (same rule as draws, §8t) | See published updates (read only) |
| Field staff not on the job | Nothing | Nothing |
| Client (portal with Updates on) | **Never** | Only published updates for their own projects |
| Architect (portal) | Never (question 6) | Only if the office switches Updates on for that portal |
| Sub (portal) | Never | Never (question 6) |
| Other companies, signed out | Nothing | Nothing |

### 2f. Offline (a later step, not in the first build)
Telluride sites often have no signal. First build: the log form keeps an unsent draft **on the phone** and sends it
when signal returns, with a clear "Not sent yet" banner; signing out clears it (playbook Phase 3). Later step: an
installable app (PWA) with a proper queue for photos too, as the competitor report recommends (`reports/Construction
software competitive analysis.md`, priority 2). That choice is still open (the report found no source comparing the
options).

## 3. Data (DATA-MAP rows, added as §8ag "Daily logs" — owner OK 2026-12-09)

Two new tables and one Hub screen. Kept **out of the Hub record store** on purpose: logs need a lock after sign-off,
an append-only history and a 7-year life, and the Hub's change history keeps only 1 year (§8b).

| Field | Example | Class | Why | Read | Write | Stored in | Retention | Deleted on user delete | Deleted on company delete | Third parties |
|---|---|---|---|---|---|---|---|---|---|---|
| Log header: project, date, state (draft / submitted / signed off), started by, submitted by/at, signed off by/at, version | 103 Granite Ridge · 3/14/2027 · Signed off by Nicole 3/15 9:02 | C1 | Dated record per job per day | Managers; field assigned to the project | Field on the project (until sign-off); managers. State changes only through database functions | `daily_logs` (one row per company + project + date) | **7 years after the project closes** (decision 3) | Names kept as "Former member" | Yes | Supabase |
| Crew snapshot: person, name copy, work chips, hours that day (copied from approved/unapproved time entries at submit, marked which) | Ana R. · framing · 8.0 h | **C2** (hours worked by a named person) | Who was on site, for claims | Names and crew total: as the log. **Per-person hours: managers only** (served by a function, never sent to field) | Database (copied from `time_entries`); never typed | `daily_logs.crew` | 7 years with the log (question 4: longer than the 3-year time records) | Name blanked, hours kept as "Former member" | Yes | Supabase |
| Subs on site: contact/portal id, company name, head count, note | Sam's Electric · 3 | C1 | Who else was working | As the log | As the log | `daily_logs.subs` | With the log | — | Yes | Supabase |
| Weather summary: conditions, high/low, precipitation, wind, station id/name, fetched at, "affected work" flag, foreman's correction | Light snow · 31/18 °F · KTEX Telluride Airport | C1 | Weather delays are a common claim | As the log | Database job (fetch); field/managers (correction and flag) | `daily_logs.weather` | With the log | — | Yes | Supabase; **NWS** receives the rounded job pin |
| Work done text (pre-filled, then edited), phase | "Set trusses east side; sheathing north wall" | C1 (may name people) | What was done | As the log | As the log; 1–4,000 characters; C3 refused (`private.no_c3`) | `daily_logs.work_text` | With the log | — | Yes | Supabase; Anthropic only if someone uses "Draft it for me" or translation |
| Inspections, deliveries (linked calendar event ids + result + note) | Framing inspection · failed · "nailing at hold-downs" | C1 | Dated record | As the log | As the log; result also written back to the calendar event (question 7) | `daily_logs.events` | With the log | — | Yes | Supabase |
| Visitors: name, company, reason | J. Smith · County · stop-work check | **C2** | Who came on site | As the log | As the log; ≤ 20 a day, 120 characters each | `daily_logs.visitors` | With the log | — | Yes | Supabase |
| Delays/issues: reason, note, "could cost time or money", linked change order id | Waiting on owner · tile not chosen · yes · CO-014 | C1 | Backs change orders and delay claims | As the log | As the log | `daily_logs.issues` | With the log | — | Yes | Supabase |
| Photos of the day: Hub file ids, starred for client | 6 photos, 3 starred | C2 (people may appear) | The day in pictures | As the log; files keep their own Hub rules | As the log (only file ids the person may already see) | `daily_logs.photo_ids`, files stay in `hub-files` | With the log | — | Yes | Supabase |
| Notes added after sign-off: text, who, when, why | "Hours corrected in Time Review; Luis left 2 pm" | C1 | Locked record stays honest | As the log | Field on the project and managers, add only | `daily_log_notes` (append-only, no update/delete) | With the log | Name kept as "Former member" | Yes | Supabase |
| Client update: project, dates covered, title, text, photo ids, state (draft / published / withdrawn), "AI draft" flag, written by, published by/at, withdrawn by/at | "Second floor framed" · 3 photos · published by Nicole 3/15 | C1 (shared with the client) | Keep the client informed | Draft: managers. Published: managers, field on the project, and the client's portal people if the Updates screen is on | Managers only (field cannot publish) | `client_updates` | While the project's portal exists + 7 years | — | Yes | Supabase; Anthropic if AI-drafted |
| Unsent log draft on the phone | the form's contents | C2 | No signal on site | That person | That person | Phone storage (localStorage), cleared on send and on sign-out | Until sent | Yes (sign-out) | — | none |

- **New third party (DATA-MAP §7):** *US National Weather Service API (api.weather.gov)* | Receives: job-site
  coordinates rounded to 2 decimals and the date, from our server; our User-Agent (app name + a contact address,
  question 3). No names, addresses or photos. | Why: weather on daily logs | Free, no key, open data.
- No C3. No money fields anywhere on a log or update.
- Portals: `private.portal_screen_list()` gains `updates` (client and architect portals only; refused for subs, like
  `draws`/`estimates`/`budget` today in `0024`).

## 4. Tests (before anything goes live)

**Database attack tests** (`supabase/tests/daily_logs.sql`, in `scripts/test-db.sh`; written failing first):
- Signed-out: no read, no write, no function call.
- Another company's owner: can't list, read, write, sign off, export or publish (ids guessed or real).
- Field not on the project: nothing. Field on the project: can write a draft, can't sign off, can't publish, can't
  edit after sign-off (only add a note), can't change `company_id`, project, date, state, signer or crew hours.
- Per-person hours: a field user (with or without the money switch) never gets them through any read path (table,
  function, live feed, assistant); a manager does.
- Crew snapshot can't be typed: a direct write with made-up hours or someone else's name is refused.
- No log on `_other` (Other location) and none for a project the person can't see.
- Notes after sign-off: insert only; update and delete refused for everyone, including the owner.
- Size and content: 4,001-character text, 21 visitors, HTML/script text (stored, shown escaped), C3 numbers refused.
- Photos: a log can't point at a Hub file the writer can't see (no borrowing another project's photo).
- EAS Framing refused as a "sub on site".
- Client updates: client sees only **published** updates of **their** projects with the Updates screen on; not
  drafts, not withdrawn ones, not the internal log, not another client's. A sub portal can't have the Updates screen.
  A client can't write or publish. A field user can't publish.
- The standing sweeps (`attacks14.sql`, `security.sql`, `walls.sql`) pick up the new tables and functions; check they
  still report 0 answers for another company.

**Browser rehearsal** (`scripts/rehearsal/daily-logs.cjs`):
- Phone, dark theme, Spanish and English: foreman clocks out → "Today's log" opens pre-filled (crew, work, weather,
  today's inspection, photos) → submit in under 60 seconds of taps.
- Office signs off → the log locks → a later note shows with name and time.
- Delay "could cost" → "Start a change-order record?" → a CO record with status Identified, no amount, and the
  "Needs input: contract notice clause" line.
- Client update: AI draft marked, office edits and publishes, client portal shows it; withdrawn → gone.
- Weather: a mock NWS answer is stored; an NWS error leaves "Weather not available" and doesn't block the log.
- Hostile records in `attacks14.cjs` (script tags in work text, visitor names, update text).
- `node scripts/security-scan.mjs` passes (no new raw-HTML sink).

## 5. Steps

1. **Owner OK** on this plan, the data rows in §3 and the NWS row (questions below).
2. Migration (next free number): `daily_logs`, `daily_log_notes`, `client_updates`, the functions (start / save /
   submit / sign off / add note / publish / withdraw), RLS, the `updates` portal screen, attack tests. Owner runs it
   in the SQL Editor.
3. Phone flow and office list in the Hub (Field group) and the all-jobs list (Clients group); "Missing" days.
4. Weather job (Edge Function + 7 pm schedule) with the DATA-MAP §7 row.
5. Client update screen, portal "Updates" screen, publish/withdraw.
6. "Draft it for me" with the assistant; PDF export by date range.
7. Later: 4:30 pm "log not done" reminder; offline queue (PWA); delay → change-order link report.

Rough size: steps 2–3 about three days, step 4 half a day, step 5 a day and a half, step 6 a day, each with tests.

## 6. Questions for the owner (with suggested answers)

1. **Who writes, who approves?** Suggested: the **foreman** (or any crew member on the job if no foreman) drafts;
   **office (Nicole) or owner** signs off the internal log and is the only one who can publish a client update.
2. **One log per job per day, even with two crews there?** Suggested: yes, one log; each crew member's work shows
   inside it.
3. **Weather from the National Weather Service** (free, no key, US-only, open data), sending only the job pin rounded
   to about 1 km? It asks for a contact in each request: suggested contact is a general company address (e.g. an
   office mailbox), not a person's. Suggested: yes.
4. **Keep the crew names and hours on each log for 7 years** (like other project records), even though time records
   themselves are kept 3 years? Suggested: yes, names and hours only (no locations), because logs back claims.
5. **How often do clients get updates?** Suggested: a **weekly** update per job (the office picks the days and
   photos), plus a one-off update for big moments. No automatic schedule.
6. **Architects and subs:** should architects see client updates, and should subs see anything from the log?
   Suggested: architects only if the office switches it on for that portal; subs nothing for now.
7. **Inspection results on the log update the calendar event** (passed/failed), so the two never disagree? Suggested:
   yes.
8. **AI draft of the client update:** offer the "Draft it for me" button? Suggested: yes, always marked "AI draft"
   until a person approves it; it runs under the assistant's monthly spending cap.
9. **Reminder if no log by 4:30 pm** (push to the foreman, later step)? Suggested: yes, foreman only, weekdays.

## 7. Assumptions and limits
- Assumes foremen clock in through the app on each job; days with no clock entries show an empty crew list the
  foreman can fill by hand (marked "typed, not from the clock").
- The weather station can be far from a mountain site; the log names the station and the foreman can correct it.
- Phone dictation sends speech to Apple or Google under the phone's own settings; the app adds nothing to that.
- Competitor details above come from vendor help pages and press releases, not from using those products.

## 8. Owner answers (2026-12-09) and build notes

**Answers:** all nine questions in §6 = the **Suggested** answer: (1) foreman (or any crew member on the job) drafts;
office or owner signs off and is the only one who publishes; (2) one log per job per day; (3) NWS weather, job pin
rounded to ~1 km, a **general company contact** in the User-Agent (a setting the owner fills, never a person's email);
(4) crew names and hours kept 7 years with the log; (5) weekly updates picked by the office, no automatic schedule;
(6) architects only if the office switches Updates on for their portal, subs nothing; (7) inspection results on the log
also update the calendar event; (8) "Draft it for me" offered, always marked "AI draft" until approved, under the
assistant's monthly cap; (9) 4:30 pm reminder to the foreman, weekdays (a later step).

**Build notes (migration 0042):**
- "On the job" = owner / admin / office, or field staff assigned to the project on the website **or who clocked in on
  it in the last 30 days** (assumption: assignments are often not kept up to date for foremen moving between jobs).
- The crew snapshot is its own table (`daily_log_crew`) rather than a column, so its read rule can be managers-only
  while the log itself is readable by everyone on the job. The automatic weather lives in `daily_log_weather` (server
  writes only) and is copied onto the log at sign-off. The 4:30 pm reminder uses `daily_log_reminders` (one a day).
- Client updates are written by owner / admin / office only (the plan's "managers"); field on the job read the
  published ones.
