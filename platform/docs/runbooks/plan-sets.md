# Runbook: plan sets and punch-item drawings (owner request 2026-12-06)

1. **Find (read-only).** Helpers search Gmail (the admin mailbox, incl. Trash) and the project Dropbox folders,
   download plan sets / drawings / spec books into a staging folder and write `<staging>/<project>/manifest.json`
   (format in the helper brief: files with title/discipline/rev/date/from/source/status, `existingDocId` when the
   Hub already has a record for it, punch matches with page numbers and confidence, and a needsInput list).
   Gmail and Dropbox stay read-only: no sends, labels, shared links or moves.
2. **Review.** Claude checks each manifest (right project, newest revision marked current, older ones superseded,
   punch pages make sense) before anything is written.
3. **Plan, then apply.**
   ```
   node scripts/hub-add-files.mjs plan  <staging> <project…>   # no writes; prints every change
   node scripts/hub-add-files.mjs apply <staging> <project…>
   ```
   Add-only: new Plans & Documents records (or the file attached to the existing record), page extracts
   ("Plans A2.1 ….pdf") appended to punch items. Never deletes, never overwrites a filled field, every write is
   version-checked; records someone changed meanwhile are skipped and reported. Safe to rerun (`applied.json`).
   Files over 50 MB, unclear matches and Gmail attachments over 12 MB go to **Needs input**.
4. The two-way sync's next full run copies the new records to the Projects app (files themselves stay on the website).
