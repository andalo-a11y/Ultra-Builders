# Photo copy job: every Dropbox site photo on our site (owner OK 2026-12-14)

> "Photo copy job: still wanted? — yes" (owner, 2026-12-14). Plan and owner decisions: `docs/adr/plan-photos-copy.md`.
> Privacy: DATA-MAP §8ar and §7 "Dropbox (photo copy job)". **Status: built and tested on the rehearsal copy; not running
> yet** — it needs the Dropbox app key below, then a dry run, then the owner's go for the first copy.

## What it does

`scripts/photos-copy.mjs`, run by hand or each night after the evening update:

1. **Dropbox → site.** Reads the team folder "Jobsite Progress Photos Hub" and, for every photo (JPG, PNG, WebP; HEIC
   only if this machine can read it) in a mapped job's day folder, stores on our site:
   - a **viewing copy** about 2,400 px on the long side (JPEG quality ~82) that the Photos viewer opens, and
   - a **preview** 640 px (JPEG ~72) for grids and lists.

   Both are redrawn from the pixels: **GPS location, camera and time stamps are not copied.** Originals stay in Dropbox
   as the archive. **Videos stay in Dropbox** (the day shows "▶ N videos in Dropbox" and "Open folder").
   Same job-folder → project mapping and skip rules as `04-projects-app/RULES.md` "Site photos": folders with no app
   project, "0-INACTIVE PROJECTS" and mapped jobs whose project isn't in the Hub yet are skipped and listed.
2. **Never twice, never deleted.** Each copied photo keeps its Dropbox file id on the photo record (staff only; clients
   and subs never get it), and its stored file names come from that id, so a stopped run started again carries on
   without duplicates. Nothing is ever deleted on the site or in Dropbox. A photo removed from Dropbox **stays on the
   site** and raises one Needs Your Call item per day ("Site Photos Removed From Dropbox · <date>"); answer it with Done
   (keep) or remove the photo by hand.
3. **Website photos → Dropbox** (`--to-dropbox`): photos added on the site ("+ Add photos", or a client's / sub's photo
   the office added to Site Photos) are added to the job's day folder
   `<Job>/[<Building>/]<Month YYYY>/<MM - DD - YY>/web_<YYYYMMDD>_<uploader>_<n>.jpg` (re-encoded, no GPS). **Add only:**
   Dropbox's "add" mode with no rename, so an existing file is never overwritten; a name already taken by another file
   moves on to the next number. These `web_` files are never copied back onto the site.

The Hub Photos tab then shows every copied photo; the viewer opens the full viewing copy on our site ("Full size ↗"),
with "Original in Dropbox ↗" one button further for staff. The "+N in Dropbox" tiles go away for copied days.

## 1. Owner: create the Dropbox app (one time, ~5 minutes)

Do this signed in to Dropbox as a **team admin** (the account that can see "Jobsite Progress Photos Hub").

1. Open **https://www.dropbox.com/developers/apps** → **Create app**.
2. **Choose an API:** "Scoped access".
3. **Choose the type of access:** **"Full Dropbox"** (the photos are in the team folder "Jobsite Progress Photos Hub";
   "App folder" can't see it). Business accounts: if Dropbox asks, also allow **team space** access so the team folder
   is visible.
4. **Name:** e.g. `Ultra Builders photo copy` → **Create app**.
5. Open the **Permissions** tab and tick **only** these three, then **Submit** at the bottom:
   - `files.metadata.read` — list the job and day folders;
   - `files.content.read` — download each photo to make our copy;
   - `files.content.write` — **used only to ADD the website photos** into the day folder (never to change, move or
     delete; the script has no delete call at all).

   Leave everything else unticked (no `sharing.*`: it never makes shared links; no `team_data.*`, no `account_info.*`).
6. Open the **Settings** tab → "OAuth 2" → **Access token expiration: "No expiration"** → **Generate** under
   "Generated access token". Keep the page open for step 2; **do not paste the key in the chat or any file.**
   (If Dropbox only offers short-lived tokens for your team, tell Claude: the job then needs a refresh-token setup, a
   small change.)

## 2. Save the key (through Claude's secure form, never the chat)

Ask Claude in a cloud session: "save the Dropbox photo-copy key". Claude opens the **secure credential form** twice,
once per host, and you paste the same key into each:

| Host | Header | Prefix |
|---|---|---|
| `api.dropboxapi.com` | `Authorization` | `Bearer` |
| `content.dropboxapi.com` | `Authorization` | `Bearer` |

The network proxy then puts the key on requests to those two hosts only. The script itself sends
`Authorization: Bearer proxy-injected`; it never reads a key from a file, never prints it, and the website and the
browser never have it. The Hub side uses the existing Hub sync key (`x-hub-sync-token`, already saved).

To stop the job reaching Dropbox at any time: delete the app in the App Console (or "Revoke" the token) — nothing on the
site changes.

## 3. Dry run first (writes nothing)

```
SUPABASE_URL=https://owxqtppmlwajfxphromd.supabase.co SUPABASE_PUBLISHABLE_KEY=<the site's public key> \
  NODE_USE_ENV_PROXY=1 node scripts/photos-copy.mjs --dry-run
```

It prints the mapped job folders, the skipped ones (no app project / inactive / project not in the Hub yet), per
project the day folders, photos, photos not copied yet and videos, the **estimated storage** (viewing copies +
previews; rough guide 10,000 photos ≈ 5 GB), HEIC photos it can't read, and photos already removed from Dropbox.
`--to-dropbox --dry-run` lists the website photos waiting to go into Dropbox and the folders they would go to.

**Owner check before copying:** the storage number fits the Supabase plan (Pro includes 100 GB; the free plan 1 GB).

## 4. First copy (back catalogue), in batches

```
… node scripts/photos-copy.mjs --apply --max 500          # at most 500 photos this run; run again to continue
… node scripts/photos-copy.mjs --apply --project 103-granite-ridge   # one project only
… node scripts/photos-copy.mjs --to-dropbox --apply       # website photos into Dropbox
```

Newest days go first. Ctrl-C stops after the current photo (a second Ctrl-C stops at once); start it again and it
carries on. `--report <file>` writes the run's counts as JSON. Exit code 2 = some photos failed (listed; re-run).

## 5. Nightly (after the first copy is done)

Add to the evening update's scheduled task, **after** its photo step (so the day records it makes are read, not raced):

```
node scripts/photos-copy.mjs --apply --max 2000 && node scripts/photos-copy.mjs --to-dropbox --apply --max 500
```

and put its summary line in the run summary. Its "removed from Dropbox" items arrive in Needs Your Call like any other.
Until the nightly step is added, the evening update keeps making its 6 small thumbnails per day as before; the copy job
upgrades those entries in place (the old small picture is kept as `f0`), it never adds a photo twice.

## Tests

- `scripts/photos-copy.test.mjs` (nightly `script-units`, local fakes, no network): GPS/EXIF gone from both copies and
  from the copy put into Dropbox; nothing copied twice (also across days, and after an evening-update thumbnail);
  unmapped / inactive / no-Hub-project folders skipped; videos and unreadable HEIC skipped with a count; a photo removed
  from Dropbox → one review item, never re-raised once answered; nothing deleted; resume after `--max`, Ctrl-C and a
  lost connection; dry run writes nothing; add-only uploads never overwrite.
- Rehearsal suite `photos-copy` (`scripts/rehearsal/photos-copy.cjs`): the real script against the rehearsal database
  and a stand-in Dropbox on 127.0.0.1, then the Hub Photos tab, viewer and Overview in a browser.

## Known limits

- HEIC: the image library bundled with the site (`sharp`'s prebuilt libvips) reads AVIF but not HEVC-coded HEIC, so
  iPhone HEIC files are skipped and counted ("HEIC … stays in Dropbox"; the day keeps a "+N in Dropbox" tile for them).
  Most crews' phones upload JPEG to Dropbox; if the dry run shows many HEIC, a HEIC-capable build is a separate step.
- A day folder that was renamed in Dropbox shows up as a new day (as with the evening update); the old record's photos
  then raise a "removed from Dropbox" item.
- Clients and subs see copied photos only through a published share of Site Photos (0019), as before; Dropbox links
  never go to them.
