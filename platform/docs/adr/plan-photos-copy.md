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

## Needs input
- **Total photo count and storage plan.** Rough guide: 10,000 photos ≈ 5 GB (viewing copy + preview). Supabase Pro
  includes 100 GB; the free plan includes 1 GB. The dry run gives the real number before copying.
- **Read-only Dropbox app key** (owner creates it in the Dropbox App Console; steps in the runbook when we build it).

## Tests
- Copy job: GPS/EXIF gone from both copies; nothing copied twice; unmapped/inactive folders skipped; videos skipped;
  a removed Dropbox photo raises a review item and deletes nothing; resume after a stop.
- Database: field staff see the photos; guests only through a published share (hub_shares_files tests extended).
- Rehearsal: Photos tab shows all photos and opens the full copy; phone fits.
