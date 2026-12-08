# Runbook: turn on the morning clock-in reminder (one time, about 5 minutes)

Owner request 2026-12-09: "remind these guys to clock in at 8 o'clock with a push notification to their phone".
Built in migration `0028_assistant_page_clock_in.sql` (settings + who is due), the existing sender
`supabase/functions/clock-out-reminders/index.ts` (now also sends the morning reminder when called with
`{"kind":"clock-in"}`), and the page **Time → Reminders** (`/time/reminders`). Same push keys and same phone opt-in as
the 5:30 pm clock-out reminder (`docs/runbooks/push-reminders.md`), so that one must already be on.

**Who gets it:** people who turned reminders on on their phone (Time → Turn on reminders), agreed to the time-clock
notice and clocked in at least once in the last 14 days, and haven't clocked in yet today (in any company) and have no
shift still open. One per person per day, in their own language (Spanish unless they chose English). Sent from the
company's time (default **8:00 am Mountain**) until 90 minutes after it, on the company's work days (default
**Monday–Friday**). Owner / admin / office change the time, days or switch it off on Time → Reminders.

**Not tracked yet:** days off, vacation and holidays. Someone who is off on a work day still gets the reminder (see
proposals in the hand-off). A company-wide holiday: switch it off on Time → Reminders for that day.

## Steps (after the owner OKs 0028)

1. **Database** (owner): Supabase → SQL Editor → New query → paste all of
   `supabase/migrations/0028_assistant_page_clock_in.sql` → Run. Expect "Success". It does **not** schedule anything.
2. **Sender** (owner): Supabase → Edge Functions → `clock-out-reminders` → edit → replace the code with all of
   `supabase/functions/clock-out-reminders/index.ts` → Deploy. ("Enforce JWT verification" stays **off**, as before.)
   The 5:30 pm reminder keeps working unchanged (a call without `kind` is the clock-out reminder).
3. **Website** (Claude, after step 1): `bash scripts/deploy.sh` (adds Time → Reminders and the new wording on the Time page).
4. **Schedule** (owner): SQL Editor → run

   ```sql
   select cron.schedule('clock-in-reminders', '*/5 10-19 * * *', $c$
     select net.http_post(url := 'https://owxqtppmlwajfxphromd.supabase.co/functions/v1/clock-out-reminders',
                          body := '{"kind":"clock-in"}'::jsonb, headers := '{"Content-Type": "application/json"}'::jsonb)
   $c$);
   ```

   This asks the sender every 5 minutes from 3/4 am to 12/1 pm Mountain (10:00–19:59 UTC, so it covers every time the
   setting allows, 4:00 am–12:00 pm, in summer and winter time). The database decides who is due; calls outside the
   company's window send nothing. Same pattern as `clock-out-reminders` (0010, `*/5 23,0 * * *`).

**Check:** the next work-day morning, Supabase → Edge Functions → clock-out-reminders → Logs shows lines like
`{"kind":"clock-in","due":3,"sent":3,"failed":0,"gone":0}` (counts only; no names). Or, as a test, set Time → Reminders
to a time 5 minutes from now on a phone that has reminders on and hasn't clocked in today.

**Change the time or days:** Time → Reminders (owner / admin / office). No SQL needed.

**Turn it off:** for the company, switch it off on Time → Reminders. To stop the schedule entirely:
`select cron.unschedule('clock-in-reminders');` (the 5:30 pm reminder keeps running).
