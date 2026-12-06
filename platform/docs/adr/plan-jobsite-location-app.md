# Plan: job-site arrival/departure for the time clock (phone app)

**Status: plan only, 2026-12-06. Not built. Needs owner OK on the decisions in §7 and the DATA-MAP rows in §5, plus a
legal check (§6), before any code.** Owner, 2026-12-06: "I do want to create the location tracker for the timesheet …
I don't want to ship it yet … test it more with our 50 user test."

## 1. What changes from today
Today (migrations 0006/0008, DATA-MAP 8d/8f) the phone's location is read **only when someone taps Clock in / Clock out**,
and checked against the job-site pin. That decision (owner, 2026-12-03) was "no background tracking".

This plan adds one thing: the phone notices when it **enters or leaves a job-site circle** and offers a one-tap
clock-in or clock-out. It is **not** a continuous tracker:
- No route, no trail, no "where was Juan at 2:14". The phone's own operating system watches the circles
  (iPhone "region monitoring", Android "geofencing") and wakes the app only when a boundary is crossed.
- What we store is the crossing event only: person, job, arrived/left, time, accuracy. Nothing between crossings.
- It only runs inside work hours the company sets (default proposal: Mon–Sat, 5:00 am–8:00 pm Denver) and only for
  people who turned it on.

This is still a change to the 12/03 decision, so it needs the owner's explicit OK (§7, decision 1).

## 2. What people see
- **Turn on "Job-site check-in"** (opt-in per person, per phone). A plain-language notice in English/Spanish says what is
  and isn't recorded; acceptance is recorded (same pattern as `time_consents`). Can be turned off any time.
- **Arriving** at a job while not clocked in: notification "You're at 225 N Willow. Clock in?" → one tap clocks in
  (the normal clock-in, location read at that moment, flagged `ok`).
- **Leaving** a job while clocked in there: "You left 225 N Willow. Clock out?" (or "Switch to 306 N Willow?" on
  arriving at another job). Lunch rules from 0008 still apply.
- **Nothing happens automatically in phase 1.** Every clock-in/out is still a tap by the person (or their foreman).
  The office sees the crossing times next to the shift so "forgot to clock out at 3:10, left site at 3:12" is easy to fix.
- Auto mode (clock in/out without a tap) is a later decision (§7, decision 4); not in this plan.

## 3. Why it needs a real phone app
A website can't watch geofences in the background on iPhone or Android. So this is step 2 of `docs/ROADMAP-app.md`:
the **same website inside a thin native shell (Capacitor)**, plus native plugins for geofencing and push. One codebase;
the shell adds only what a browser can't do.
- **iPhone:** Core Location region monitoring, max 20 circles per app → register the 20 jobs nearest the person
  (Ultra has 12 today). Needs "Always" location permission with Apple's justification text; App Store review.
- **Android:** Google Play services geofencing (up to 100 circles), background-location permission and Play's
  declaration form.
- Push for the prompts reuses the clock-out reminder server side (0010); the app adds Apple/Google native push.

## 4. How it works
1. **Job-site circles:** existing `job_sites` pins (0006). Add a radius per job (default 150 m, managers can change).
2. **Phone app:** on sign-in and when jobs change, downloads "my company's active job circles" (only lat/lng/radius/
   name, only for jobs the person can see) and registers them with the OS.
3. **On a crossing**, the app calls one database function `time_site_event(job, kind, at, accuracy)`:
   - checks the person turned the feature on and it's inside company work hours (else drops it, stores nothing);
   - stores the event; rate-limited (one per job per kind per 10 min) so a person standing on the boundary doesn't spam;
   - returns what to offer (clock in / out / switch / nothing) and the app shows the notification.
4. **Clock in/out from the notification** calls the existing `time_clock_in` / `time_clock_out` functions. No new way to
   change hours.
5. **Retention:** crossing events erased after 1 year, same as tap locations (0006). Turning the feature off deletes
   the person's future registrations immediately; past events follow the 1-year rule (§7, decision 3).

## 5. Data (DATA-MAP rows to add; owner OK needed first)
| Data | Example | Class | Why | Who can see | Who can change | Kept |
|---|---|---|---|---|---|---|
| Job-site crossing: person, job, arrived/left, time, accuracy (no coordinates stored) | "arrived 225 N Willow 6:58 am ±12 m" | C2 (location-derived) | Offer one-tap clock in/out; help fix forgotten clock-outs | The person; Owner/Office (attached to that person's shifts) | Nobody edits; written only by `time_site_event` | 1 year |
| Feature on/off + notice acceptance per device | "on since 12/10, notice v2" | C2 | Opt-in proof | The person; managers | The person | Life of employment record |
| Job radius | 150 m | C1 | Circle size | Company staff | Managers | Until changed |
| Company work-hours window | Mon–Sat 5 am–8 pm | C1 | Feature is off outside it | Company staff | Owner/admin | Until changed |
| Native push token (Apple/Google) | opaque token | C2 | Deliver the prompt | Nobody in the app (sender only) | The person (on/off) | Until off, sign-out, 60 days unused |

New third parties for DATA-MAP §7: **Apple Push Notification service, Firebase Cloud Messaging** (message text only:
"You're at <job>. Clock in?"), **Apple App Store / Google Play** (distribution). Location never goes to them.

## 6. Legal and store checks (Needs input)
- **Employment-law review for Colorado** (and any state a future customer works in): employee location monitoring,
  consent wording, off-hours limits, retention. Not something to guess; Ultra's employment lawyer or HR provider.
- Apple and Google background-location policies at submission time (both require a clear in-app reason and a
  visible on/off).
- Privacy policy update (also needed for the App Store anyway, ROADMAP step 2).

## 7. Owner decisions
1. OK to change the 12/03 "taps only" rule to "taps + job-site crossings, opt-in, work hours only"?
2. Opt-in for everyone, or required for field staff? (Recommendation: opt-in to start; legal check decides later.)
3. Erase a person's past crossings when they turn it off, or keep for 1 year like tap locations? (Recommendation: keep
   1 year: they're part of the payroll record.)
4. Auto clock-in/out without a tap: not now (recommendation), revisit after 4+ weeks of data.
5. Default radius 150 m and hours Mon–Sat 5 am–8 pm?
6. Apple Developer account in the company name ($99/yr) + D-U-N-S number: who sets it up? (ROADMAP step 2.)

## 8. Build steps (after OK) and how it gets tested before anyone real uses it
| Step | What | Where it can run |
|---|---|---|
| A1 | Migration: `job_site_events`, radius, work hours, `time_site_event`; RLS + attack tests `supabase/tests/sites.sql` (other company, coworker, off-hours, feature off, spam, forged job id, no coordinates stored) | Cloud session, local DB |
| A2 | Office view: crossing times beside each shift; "left site 3:12, still clocked in" hint | Website |
| A3 | **Rehearsal:** extend `scripts/rehearsal/crowd.mjs` (the 50 fake users) with fake phones that cross circles on a schedule: arrive/leave/switch jobs/stand on the boundary/off-hours/feature off. Checks: right prompt, no prompt off-hours, never an automatic clock change, office view correct, other companies see nothing. Runs nightly with the rest. | Cloud session |
| A4 | Capacitor shell for Android, geofence + push plugins; run on the Android emulator with mock locations | Cloud session (Android SDK) or a PC |
| A5 | iPhone build: needs macOS + Xcode. Use a macOS build runner (e.g. GitHub Actions macOS) or a Mac; test on the iOS Simulator with simulated locations, then TestFlight to 2–3 Ultra phones | Mac / CI |
| A6 | Field pilot: owner + 2 people for 2 weeks on TestFlight / Play internal testing, compare crossings with taps | Real phones |
| A7 | Store submission only after owner says ship | — |

Nothing ships to the crew until A3 and A6 pass and the owner says so.
