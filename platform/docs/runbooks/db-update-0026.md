# Database update 0026 (2026-12-08): instant "someone else changed this" + synced photos visible to field staff

**Waiting for the owner's OK.** One file, run once, about 1 minute.

## What it fixes
1. **Saves that hang for a minute.** When two people (or a person and the sync) save the same record at the same moment,
   the second save waited 60 seconds and then failed with a timeout. After 0026 it is answered at once with
   "Someone else just changed this. Refresh and try again."
2. **Photos and files field staff couldn't open.** Files copied to the website by the two-way sync were left marked
   office-only (a timing bug in the sync script, fixed 2026-12-08). Field staff, and client/sub share pages, couldn't
   open them. 0026 clears that mark on files used only by non-money records (punch, photos, schedule, documents…).
   Files on invoices, draws, estimates and change orders stay office-only.

No new tables, fields or personal data. Checked with every database test (`bash scripts/test-db.sh`: all pass).

## Steps
Supabase → SQL Editor → New query → open `platform/supabase/migrations/0026_conflict_code.sql`, copy **all** of it,
paste, Run. Expect "Success". If it shows a red error, stop and send Claude the message.

Then the website needs a publish (Claude, `bash scripts/deploy.sh`, with your OK) so it shows the 409 message.
Until that publish, a save that collides shows a general error instead of that message (nothing is lost; refresh and save again), so publish soon after running the file.
