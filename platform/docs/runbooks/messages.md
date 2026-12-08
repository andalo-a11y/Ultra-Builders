# Runbook: turn on Messages and Plans (one time, about 15 minutes)

Owner requests and approval 2026-12-09 ("approve all"); plan `docs/plans/messaging-and-plan-markup.md`, data rows
`DATA-MAP.md` §8w. Built in migration `supabase/migrations/0029_messaging_markup.sql` (tables, functions, the
`message-files` bucket, storage rules, the realtime ping), the website pages `/messages` and `/plans`, and the sender
`supabase/functions/message-push/index.ts`. It uses the same push keys and phone opt-in as the clock-out reminder
(`docs/runbooks/push-reminders.md`), so that one must already be on for notifications.

**Nothing here is live until the owner runs these steps.** Claude does not run SQL in production or deploy.

## Steps

1. **Database** (owner): Supabase → SQL Editor → New query → paste all of
   `supabase/migrations/0029_messaging_markup.sql` → Run. Expect "Success". It makes the private bucket
   `message-files` (100 MB limit, photos/PDF/audio/video/Office/text only) and does **not** schedule anything.
   Before: `bash scripts/test-db.sh` passes on the branch (it runs `supabase/tests/messaging.sql`).
2. **Realtime** (owner, optional but faster): Supabase → Project Settings → Realtime → make sure
   "Allow public access" is **off** (private channels only). The migration's rule lets a person join only
   `inbox:<their own id>` and `conv:<a chat they can read>`; pings carry ids only. Without Realtime the pages still
   work: the list checks every 20 seconds and an open chat every 5 seconds.
3. **Sender** (owner): Supabase → Edge Functions → Deploy a new function → name `message-push` → paste all of
   `supabase/functions/message-push/index.ts` → turn **"Enforce JWT verification" off** → Deploy. It uses the
   existing secrets `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` (already set for clock-out-reminders). Optional: add a
   secret `MESSAGE_PUSH_SECRET` (any long random text) and put the same value in the schedule's header (step 5).
4. **Website** (Claude, after step 1 and the owner's OK): `bash scripts/deploy.sh`. This adds Messages (second in the
   menu and in the phone's bottom bar, with an unread badge), Plans, and the updated `sw.js` that opens the chat when a
   message notification is tapped.
5. **Schedule** (owner): SQL Editor → run

   ```sql
   select cron.schedule('message-push', '* * * * *', $c$
     select net.http_post(url := 'https://owxqtppmlwajfxphromd.supabase.co/functions/v1/message-push',
                          body := '{}'::jsonb,
                          headers := '{"Content-Type": "application/json"}'::jsonb)
   $c$);
   ```

   (With `MESSAGE_PUSH_SECRET` set, add `"x-push-secret": "<the value>"` to the headers.) Every minute the database
   hands over what is due: it waits 20 seconds after a message (someone reading the chat live gets no push), skips
   what was read meanwhile, and bundles several messages in one chat into one push ("3 new messages").

## Check

- Sign in as a field worker on a phone, open Messages, tap ⋯ → "Turn on" notifications. Send them a message from
  another account. Within about a minute the phone shows the chat name and "Name: text". Tapping it opens the chat.
- Supabase → Edge Functions → message-push → Logs shows lines like `{"kind":"msg","due":2,"sent":2,"failed":0,"gone":0}`
  (counts only; no names, chats or text).
- Plans: open Plans → a project → "Prepare sheets" next to a plan-set PDF (staff only). After saving, the sheets
  appear for staff, and for clients/subs whose share or portal shows that document.

## Settings people use

- **Chat settings** (owner / admin / office): Messages → ⋯ → Chat settings → per project:
  subs can message each other (off by default), client in "Everyone" (off by default), only the office posts in
  "Everyone".
- **Previews** (each person): Messages → ⋯ → "Show the message text on the lock screen" (on by default; off sends
  "2 new messages" with the chat name only).
- **Oversight & export** (owner / admin / office): Messages → ⋯ → Oversight & export: every chat on a project, the
  access log, reported messages, and Export (ZIP with record.json, messages.csv and the files, plus a printable page;
  the export is logged).
- **Remove** (owner / admin / office): long-press a message → Remove. Erases its text, earlier versions and files for
  good; a reason is required and kept in the log. People's own "Delete" only hides the message; the office keeps a copy.

## Turn it off

- Notifications only: `select cron.unschedule('message-push');`
- Messages for one project: there is no off switch per project; switch off "subs can message each other" and keep
  "only the office posts in Everyone" on to limit it.

## Open items (not built)

- Email digest (opt-in, owner decision 2026-12-07).
- "Keep this plan set on this phone" (offline) and markups offline.
- PDFs with JPEG 2000 pictures need `'wasm-unsafe-eval'` in the site's CSP for pdf.js's decoder; without it those
  pictures may not draw when preparing a set (see the hand-off).
