# Hub hardening after the 2026-12-09 stress test

Owner said "yes to all" on 2026-12-09. Built in `supabase/migrations/0034_hub_hardening.sql` plus small website
changes. **Status: built and tested on the rehearsal copy; the database change waits for the owner's OK on the
DATA-MAP rows (§8ac) and for the owner to run the SQL.** No new personal data is stored.

## What was wrong (found by the rehearsal, `scripts/rehearsal/COVERAGE.md`)

1. **Bug D — a clash between two writers could hang forever.** When a script or a person saved a record that someone
   else had just changed, the database answered with a code its web API treats as "try again", so the API retried by
   itself, without end. The script waited a minute for a timeout while the database kept failing the same save.
2. **Bug M — same field, same time.** Two people editing the same record: if they changed different fields, the Hub
   already kept both. If they changed the *same* field, the last save silently won.
3. **Bugs J and L — impossible amounts and nonsense dates.** The Hub's forms now refuse them, but anyone calling the
   website's API directly (or a script) could still store `"amount": "abc"`, $999 trillion, or `"2026-13-45"`.
4. **Fake photos.** A text or web page file renamed `photo.jpg` was refused by the page itself, but nothing on the
   server looked at what was actually inside an upload.

## What changes

1. **Clashes are answered at once.** A save based on an old version is refused with a "conflict" code the API answers
   immediately (HTTP 409). Scripts already re-read and try again, or report "someone changed it meanwhile".
2. **Every website save says which version it was based on.** The page now knows each record's version number. If
   someone else saved in between:
   - different fields: the page combines both changes and saves again on its own (as before);
   - the same field: nothing is overwritten. The page shows **"Someone else just changed this — here's their version"**
     with both values side by side, and two buttons: **Re-apply my change** (save mine over theirs, on purpose) or
     **Keep their version**. In Spanish too.
   - Lists such as comments or attachments are combined (theirs plus what I added) instead of being a clash.
   Scripts and older pages that send no version keep working exactly as before.
3. **The database checks amounts and dates itself.** On every Hub save (website, assistant, client/sub uploads, the
   two-way sync) the money fields (`amount`, `paidAmount`, `apAmount`, `coAmount`, `requestedAmount`,
   `fundedAmount`) must be blank, a number, or a number written as text like `"4200.00"` or `"$4,200.00"`, between
   −$50,000,000 and $50,000,000 (credits can be negative). Date fields must be blank or a real date written
   `2026-12-01`. A refused save gets a plain message naming the field (HTTP 400).
   - Only the fields a save actually changes are checked, so an old record that already holds a bad value still opens
     and can still be edited; the bad value just can't be written again.
   - Allowed on purpose because they may be legitimate and I was not sure: a date with a time after it
     (`2026-12-01T16:00:00Z`) and a month alone (`2026-11`). No record in the made-up export or the scripts uses the
     month form today.
4. **Uploads are checked by what is inside them.** When an upload finishes, the website reads its first 4 KB back (as
   the person who uploaded it, never with an admin key) and checks that the bytes are what the type and the file name
   say: JPEG, PNG, GIF, WebP, HEIC/HEIF, PDF, MP4/MOV, Word/Excel/PowerPoint, CSV/text, DWG/DXF — the same list as
   today. A text or web page file named `.jpg` is refused and removed. The email-attachment script (`hub-attach`) does
   the same check before uploading. The storage bucket keeps its list of allowed types (never HTML or SVG).
   - Found while testing: a refused (or removed) file used to stay in storage, because the old "remove a forgotten file"
     rule could never match. It now can (staff of that company, only files no record points to any more), and its
     check now sees every record, so a field worker can never remove or see the file of an invoice they can't see.

## What it does not do (known limits)

- A signed-in staff member, client or sub who skips the website entirely and calls the database's own API with their
  own login could still mark an unchecked upload as finished. What they can store is still limited by the bucket's
  allowed types (so it is always served as a photo, PDF, Office file…, never as a web page), and only their own
  company's people (or the office, for a client/sub) can open it. Closing that last gap needs a server secret shared
  between the website and the database; not done here.
- The browser copy of the Hub lists (§8x) does not keep versions; the first save after opening the Hub from the copy
  uses the version the server sends a moment later.
- Deleting a record is not versioned (a delete removes the record whatever changed since).

## Safe order

Either order works:

- **Deploy the website first:** saves fall back to the old unversioned save (`hub_write_checked` not there yet), reads
  carry no version, the staff upload check works at once, the client/sub upload check is skipped until the SQL runs.
- **Run the SQL first:** the old website keeps using `hub_write` and the `doc_id`/`data` columns of `hub_read`, which
  are unchanged; amounts, dates and the 409 conflict answer apply to it at once.

Recommended: run `0034_hub_hardening.sql` in the Supabase SQL editor, then deploy.

## Tests

- `bash scripts/test-db.sh` — `supabase/tests/hub_hardening.sql` (attack tests: stale write → 409 code; versioned
  saves; bad amounts and dates refused on the website and sync paths; good ones accepted; stored bad values still
  readable; the other company and signed-out people refused; client/sub read rule present).
- `node src/lib/file-sniff.test.mjs` — the file content check (59 cases).
- Rehearsal (`bash scripts/rehearsal/nightly.sh`): `abuse` (server-side amount/date refusals, 409 at once, same-field
  dialog both ways, fake `.jpg` sent straight to the API), `uploads` (a client's fake `.jpg`), `attach` and `notes`
  (bug D checks), `attach` (fake `.jpg` email attachment skipped).
