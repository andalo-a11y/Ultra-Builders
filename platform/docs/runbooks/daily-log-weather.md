# Runbook: turn on daily logs (database, weather, 4:30 pm reminder)

Owner OK 2026-12-09 ("yes, build all of it"; plan `docs/plans/daily-logs.md`; DATA-MAP §8ag and the NWS row in §7).
Built in migration `0042_daily_logs.sql`, the page code `src/hub/dailylog.ts`, the new Edge Function
`supabase/functions/daily-log-weather/` and one more kind in the existing sender `supabase/functions/clock-out-reminders/`.

**Order does not matter for safety:** until step 1 runs, the website keeps every daily-log screen hidden (the Hub tab,
the portal Updates screen, the Portals checkbox) and Daily Logs in the menu says "not switched on yet". After step 1 the
screens appear on the next page load. Steps 3–5 can come later (logs work without weather or reminders: the log says
"The weather is added automatically this evening" until the weather job runs).

## Steps

1. **Database** (owner): Supabase → SQL Editor → New query → paste all of `supabase/migrations/0042_daily_logs.sql` →
   Run. Expect "Success". It schedules nothing and sends nothing.
2. **Website** (Claude, after step 1): `bash scripts/deploy.sh`.
3. **Weather function** (owner, about 5 minutes):
   - Supabase → Edge Functions → Deploy a new function → name `daily-log-weather` → paste
     `supabase/functions/daily-log-weather/index.ts` **and** add the file `summary.ts` next to it (same folder) →
     "Enforce JWT verification" **off** (the schedule has no login; the secret below is the check) → Deploy.
   - Edge Functions → Secrets → add:
     - `NWS_CONTACT` = **the company's general contact address**, e.g. `office@<company domain>` (Needs input: the
       owner picks it). The US National Weather Service asks every caller to name a contact in the User-Agent. **Never
       a person's own email** (owner answer 3). Without it the function makes no weather request at all.
     - `DAILY_LOG_CRON_SECRET` = a long random value (e.g. from a password manager). Only the schedule knows it.
4. **Schedule the weather** (owner): SQL Editor → run (replace `<secret>` with the value from step 3)

   ```sql
   select cron.schedule('daily-log-weather', '15 3 * * *', $c$
     select net.http_post(url := 'https://owxqtppmlwajfxphromd.supabase.co/functions/v1/daily-log-weather',
                          body := '{}'::jsonb,
                          headers := '{"Content-Type": "application/json", "x-cron-secret": "<secret>"}'::jsonb)
   $c$);
   ```

   03:15 UTC = 8:15 pm Mountain (winter) / 9:15 pm (summer), after the work day. Each run looks up **yesterday**
   (anything that failed gets its one retry) and then **today**. A second miss shows "Weather not available" on the log.
5. **4:30 pm reminder** (owner; the push reminders must already be on, `docs/runbooks/push-reminders.md`):
   Supabase → Edge Functions → `clock-out-reminders` → replace the code with all of
   `supabase/functions/clock-out-reminders/index.ts` → Deploy (JWT verification stays **off**, as before). Then:

   ```sql
   select cron.schedule('daily-log-reminders', '*/5 22,23,0 * * 1-5', $c$
     select net.http_post(url := 'https://owxqtppmlwajfxphromd.supabase.co/functions/v1/clock-out-reminders',
                          body := '{"kind":"daily-log"}'::jsonb, headers := '{"Content-Type": "application/json"}'::jsonb)
   $c$);
   ```

   The database sends only between 4:30 and 6:00 pm Mountain on weekdays (the schedule covers summer and winter time;
   calls outside the window send nothing), only to **foremen** with reminders on who clocked in on a job today whose
   log isn't sent yet, once per day. The clock-out and clock-in reminders keep working unchanged.

## What leaves our systems

- To **api.weather.gov** (from Supabase's servers only): the job pin rounded to 2 decimals (about 1 km), the station
  and the day, and the User-Agent `(UltraBuildersApp, <NWS_CONTACT>)`. No names, addresses, people or photos.
- To the phone's push service: the encrypted reminder (job name inside the encryption only), as for the other reminders.

## Check

- Weather: the next morning, Supabase → Edge Functions → daily-log-weather → Logs shows `{"jobs":3,"ok":3,"miss":0}`
  (counts only). A log from yesterday on a job with a pin shows the weather and the station name.
- Reminder: on a weekday after 4:30 pm, a foreman who clocked in and hasn't sent the log gets "Today's log for … isn't
  in yet". Logs show `{"kind":"daily-log","due":1,"sent":1,…}`.

## Turn off

`select cron.unschedule('daily-log-weather');` and/or `select cron.unschedule('daily-log-reminders');`.
Logs, notes and client updates keep working without either.
