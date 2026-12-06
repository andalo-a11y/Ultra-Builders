# Runbook: turn on clock-out reminders (one time, about 10 minutes)

Built in migration `0010_push_reminders.sql`, the Edge Function `supabase/functions/clock-out-reminders/index.ts`,
and the Time page button. Until all four steps are done, the Time page button says "Reminders aren't set up yet"
and nothing is sent. No secret is ever pasted into chat, email or code.

1. **Database** (owner): Supabase → SQL Editor → New query → paste all of `supabase/migrations/0010_push_reminders.sql` → Run.
   Expect "Success". It also schedules the job `clock-out-reminders` (every 5 min, 5–7 pm Denver).
2. **Website** (Claude, after step 1): `bash scripts/deploy.sh`.
3. **Keys** (owner): open https://ultra-builders-app.netlify.app/settings/push-keys → **Make keys**.
   In Supabase → Edge Functions → **Secrets**, add two secrets, using **Copy** for each value:
   `VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY`. Close the keys page. (Make keys only once; new keys mean everyone turns reminders on again.)
4. **Sender** (owner): Supabase → Edge Functions → **Deploy a new function** → **Via Editor**. Name it exactly
   `clock-out-reminders`, replace the sample code with all of `supabase/functions/clock-out-reminders/index.ts`, Deploy.
   Then open the function's settings and turn **off** "Enforce JWT verification" (the schedule calls it without a login;
   the call is safe to repeat and only sends reminders that are due).

**Check:** open `https://owxqtppmlwajfxphromd.supabase.co/functions/v1/clock-out-reminders` in a browser; it should show
`{"publicKey":"B…"}`. Then on a phone: Time → **Turn on reminders** → Allow. iPhone: Share → Add to Home Screen first,
open from the Home Screen, then turn on. After 5:30 pm, Supabase → Edge Functions → clock-out-reminders → Logs shows
lines like `{"due":1,"sent":1,"failed":0,"gone":0}` (counts only).

**Turn it all off:** in SQL Editor run `select cron.unschedule('clock-out-reminders');`. People's switches stay; nothing is sent.
