# Plan: clock-out push reminders

**Status: owner OK 2026-12-06 ("yes build it, opt-in at 5:30"). Built:** migration 0010, `supabase/tests/push.sql`,
Edge Function `supabase/functions/clock-out-reminders`, Time page button, `/settings/push-keys`, DATA-MAP 8h.
Decisions: opt-in per person/device; one reminder at 5:30 pm, no 5:55 second reminder, no 12-hour nudge (not asked for).
Turn-on steps: `docs/runbooks/push-reminders.md`.

## Why
Shifts still open at 6:00 pm (Denver) are closed automatically (`private.time_sweep`, migration 0008) and flagged
"auto_closed", which the office then has to fix by hand. A reminder before the cutoff lets people clock out themselves.

## What people see
- A one-time **"Turn on reminders"** button on the Time page. Each person chooses; nothing is on by default.
- At **5:30 pm** (Denver), anyone still clocked in gets: "Still clocked in at <job>. Tap to clock out." Tapping opens the
  Time page. One reminder per shift, never after they clock out.
- Optional second nudge at the 12-hour limit for very early starts (same rule the sweep already uses).
- iPhone: web push works only after the site is added to the Home Screen (iOS 16.4 or later). The button explains this.
  Android and desktop Chrome work in the browser. The later App Store app (docs/ROADMAP-app.md) reuses the same
  server side with Apple push.

## How it works
1. A small service worker (`public/sw.js`) shows the notification and opens `/time` on tap.
2. New table `push_subscriptions` stores where to deliver each person's notifications.
3. A Supabase **Edge Function** `clock-out-reminders` runs every 5 minutes (pg_cron), finds open shifts that crossed
   5:30 pm and have not been reminded, sends Web Push, and records `reminded_at` on the time entry.
   It runs inside Supabase, so the service-role key stays out of the website code and the browser.
4. Dead subscriptions (phone uninstalled / permission revoked, HTTP 404/410) are deleted by the function.

## Data (DATA-MAP rows to add, owner OK needed first)
| Data | Class | Where | Who can read | Kept |
|---|---|---|---|---|
| Push subscription: endpoint URL, p256dh key, auth secret, device label (e.g. "iPhone Safari"), created/last used | C2 (device identifier, no content) | `push_subscriptions` (RLS: a person sees/deletes only their own; no one else, managers included) | the person; the Edge Function | until turned off, or 60 days unused, or the person leaves the company |
| `time_entries.reminded_at` | C1 | existing table, same rules as the entry | as today | as the entry |
| VAPID private key (signs pushes) | secret | Supabase function secret, set by the owner in the dashboard | the function only | — |

No message content is stored; the notification text is built at send time. Push goes through Apple/Google push services
(new third-party processors to list in DATA-MAP).

## Tests (before any code ships)
- Attack tests in `supabase/tests/`: another user (same company, manager, other company, anon) cannot read, add or delete
  someone's subscription; the function only reminds people who are actually clocked in.
- Rehearsal: fake user clocks in, clock moved to 5:31 pm, exactly one reminder queued; none after clock-out.

## Owner decisions needed
1. OK to store the push subscription data above?
2. Reminder time: 5:30 pm (30 min before the 6:00 pm auto-close)? A second one at 5:55?
3. Opt-in per person (recommended), or on for all field staff by default?
4. Owner sets the VAPID key in Supabase (I give the exact steps; the key never goes in chat or code).
