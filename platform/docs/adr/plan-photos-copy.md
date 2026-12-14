# Plan: every jobsite photo on our site (owner request 2026-12-07)

**Why:** today the evening update copies only up to 6 small previews (640 px) per day folder, none for folders
older than 60 days, and "Full size" opens Dropbox (04-projects-app/RULES.md "Site photos"). Each photo passed
through Claude one by one, so the number was kept low. The owner wants every photo on the site, and clients and
subs can only see photos that are on our site (share builder part 2, 0019).

**Owner decisions (2026-12-07):** viewing copies about 2,400 px on the long side (originals stay in Dropbox as the
archive); photos only for now, videos stay in Dropbox with an "Open video" link.

## How it works
1. **Dropbox stays the inbox.** Crews' phones keep uploading to "Jobsite Progress Photos Hub" as today.
2. **A copy job** (`scripts/photos-copy.mjs`), not Claude, runs nightly after the evening update and can be run by
   hand. It reads Dropbox with a **read-only Dropbox app key** (scope `files.content.read` + `files.metadata.read`
   only; saved as a secret through the secure form, never in chat, never in the website's code or the browser),
   and writes to our database with the Hub sync key it already uses (add-only, version-checked).
3. For each photo (jpg, jpeg, png, heic, webp) in a mapped job's day folder:
   - make a **viewing copy** (≈2,400 px long side, JPEG ~82) and a **preview** (640 px, JPEG ~72);
     re-encoding drops all hidden data: **GPS location, camera and time stamps are stripped** (DATA-MAP decision 6);
   - store both in the private `hub-files` bucket and list them in `hub_files` (not money);
   - add them to that day's photo record (`projects/<id>/photos/<day>`): `photos[{f, full, name}]` alongside the
     existing fields. The Dropbox path/id is kept only as a private key so a photo is never copied twice.
   - Same job-folder → project mapping, skip rules and "never delete automatically" rules as RULES.md; a photo
     removed from Dropbox raises a review item, it isn't deleted here.
4. **First run** copies the back catalogue in batches (stops and resumes safely); a dry run first reports the photo
   count and estimated storage for the owner before anything is copied.
5. **Hub Photos tab:** every photo in the grid, the viewer opens the full viewing copy on our site; "+N in Dropbox"
   tiles go away. "Open folder in Dropbox" stays for staff (videos and originals).
6. **Sharing:** shared Site Photos (0019) give clients/subs every photo of the shared days through the same file
   rule; Dropbox links still never go out.

## Uploading photos on the site (owner request 2026-12-07)
Dropbox is where the owner collects everything so Nicole can see it; it must not be the only way in. Anyone on the
job can add photos on the site, without Dropbox.
**Owner decisions:** all employees, subcontractors, and clients & architects can upload; a client's or sub's upload
is seen by the uploader and our staff only, until the office includes it in a share; website photos are copied
**into** the job's Dropbox day folder each night so Dropbox stays the complete archive.
1. **Photos tab: "Add photos"** for all staff: camera or phone library, goes into that day (same record as a Dropbox
   day folder). Photos are re-encoded on the phone before upload (GPS and camera data stripped, `src/lib/upload.ts`).
2. **Photos on the sections that need clarification:** punch items (exists for staff), RFIs, then notes,
   inspections and closeout. Clients and subs add photos on items shared with them.
3. **Clients and subs (guests):** only on projects/sections a published share gives them; images and PDFs only,
   size limit per file and a daily limit per person; each upload records who added it ("Name (Company)"); it shows
   to staff under "From clients & subs" and to the uploader; other guests see it only once the office shares it.
   The database enforces all of this (new guest-upload function + storage rule + attack tests), like 0018/0019.
4. **Into Dropbox:** the copy job also adds website photos to `<Job folder>/[<Building>/]<Month YYYY>/<MM - DD - YY>/`
   with a name like `web_<date>_<uploader>_<n>.jpg`. **Add only:** never overwrite, move or delete anything in
   Dropbox. This changes today's "Dropbox is read-only" rule for this one job: its Dropbox key gets
   `files.content.write` for adding files; Claude's own Dropbox connector stays read-only.

### Attachments on every section (owner request 2026-12-07, widened)
"Every section where you can add something (invoice, RFI, schedule, anything) needs an area to upload attachments:
files, videos, large plan sets, screenshots" — for staff, subs, the owner, whoever.
**Owner decisions:**
- **File types:** photos/screenshots (JPG, PNG, WebP, GIF, HEIC), PDFs, videos (MP4, MOV), Office files (Word, Excel,
  PowerPoint), CSV/text, CAD drawings (DWG, DXF). Nothing else (no HTML, SVG or programs: they could run code).
  Office, text and CAD files always download; they never open inside our site.
- **Size:** up to **500 MB per file** (large plan sets, videos). Needs Supabase Pro and the project's storage upload
  limit raised to 500 MB in the Supabase dashboard (owner to-do before deploy).
- **"Send files to the office":** clients and subs can send any file to us without picking an item; it lands in the
  Hub under **"From clients & subs"**, where the office adds it to an item, to Site Photos, or marks it handled.
- Attachments area on: punch, RFIs, schedule phases, calendar events/inspections, change orders, draws, invoices,
  estimates, documents, closeout and the Photos tab. Guests attach only on punch items, RFIs and Site Photos that a
  published share gives them, plus "Send files to the office".
- Limits for guests: 60 files a day per person and 20 waiting at once. Built in `0020_site_uploads.sql`,
  tested in `supabase/tests/site_uploads.sql`.

## Needs input
- **Total photo count and storage plan.** Rough guide: 10,000 photos ≈ 5 GB (viewing copy + preview). Supabase Pro
  includes 100 GB; the free plan includes 1 GB. The dry run gives the real number before copying.
- **Dropbox app key for the copy job** (owner creates it in the Dropbox App Console: read files + add files, nothing else; saved through the secure form; steps in the runbook when we build it).

## Tests
- Copy job: GPS/EXIF gone from both copies; nothing copied twice; unmapped/inactive folders skipped; videos skipped;
  a removed Dropbox photo raises a review item and deletes nothing; resume after a stop.
- Database: field staff see the photos; guests only through a published share (hub_shares_files tests extended).
- Database (0020, `site_uploads.sql`): guests upload only to shared items / office / their project; blocked types
  (HTML, SVG, programs) and >500 MB refused; storage only for your own registered file; another guest can't see an
  upload until the office adds it to a shared item; daily limit; staff new types and 500 MB.
- Rehearsal: Photos tab shows all photos and opens the full copy; phone fits.
- Rehearsal `attachments.cjs` (26 checks): Attachments box on phases, change orders and RFIs; GPS stripped; Office/CAD
  download with their name; HTML refused; files on money records hidden from field staff; Cancel changes nothing.
- Rehearsal `uploads.cjs` (36 checks): client adds a photo to a shared punch item, site photos (photos only) and a
  Word file with a note via "Send files to us"; HTML refused; GPS stripped; the sub can't see the client's photo until
  the office uses "Add to this punch item"; "Add to Site Photos" makes a `photos/web_<YYYYMMDD>` day the client's
  share then shows; "Mark handled"; staff "+ Add photos" on Site Photos; field staff see the inbox; phone fits.

### Copy job built (owner OK 2026-12-14: "Photo copy job: still wanted? - yes"), not running yet
- `scripts/photos-copy.mjs` (dry run by default, `--apply`, `--max`, `--project`, `--to-dropbox`); Hub Photos tab hooks
  `src/hub/photoscopy.ts`; runbook `docs/runbooks/photos-copy.md` (Dropbox App Console steps, secure-form key, dry run,
  nightly); DATA-MAP §8ar. The job's key has `files.content.write` too (only to ADD website photos, step 4 above).
- No migration: it uses the existing sync functions (0003/0004) and the 0031 previews.
- Tests: `scripts/photos-copy.test.mjs` (script-units) and rehearsal suite `photos-copy`.
- HEIC: the bundled image library can't read HEVC HEIC; those stay in Dropbox and are counted.

### Built (2026-12-07, not deployed)
- Guests: upload button on each shared punch item and RFI ("Your photos & files" lists theirs), "Add your site
  photos" on a shared Site Photos page, and a **"Send files to us"** tab (`/projects/<id>/send`) with a note.
- Hub: **"From clients & subs"** tab (`src/hub/guests.ts`): New / All, the note, who sent it, where; actions Add to
  this punch item / RFI, Add to Site Photos, Open file, Mark handled / Mark new. **"+ Add photos"** on Site Photos
  for staff (photos go into a `photos/web_<YYYYMMDD>` day, `source: "web"`).
- Known limits: video location data is not stripped (only photos are redrawn); changing a document's type after
  upload doesn't change its files' money flag.
