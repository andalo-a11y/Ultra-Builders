# Project Hub speed (owner complaint 2026-12-09)

> "the website's still way too slow when loading in or switching over to the project hub … reconsider the ways we're
> caching data, storing files, and the photos"

## How it was measured

- Rehearsal copy (stack 3) with live-size made-up data: `scripts/rehearsal/scale-seed.py` (12 projects, ~1,700 Hub
  records, ~1,000 files, site photos 4000 px / 2.6 MB like real phone uploads).
- `scripts/rehearsal/slow-proxy.mjs` adds 40 ms to every call from the website's server to the database, like
  Netlify → Supabase.
- `scripts/rehearsal/perf.cjs`: a browser signed in as the owner, on a 40 ms / 20 Mbit connection with the CPU slowed
  2x. "Useful" means the project's name is in the top bar and its invoice count is on the Overview.
- Before and after builds ran side by side against the same database, interleaved, 5 runs each (the machine was
  busy, so single runs vary ±40 %). Medians below.

| Step | Before | After | Data before → after |
|---|---|---|---|
| Home page | 871 ms | 736 ms | same (29 KB) |
| Home → Hub, first visit | 3,131 ms | 1,736 ms | 6,037 KB → 573 KB |
| Hub reload | 2,711 ms | 1,175 ms | 600 KB → 264 KB |
| Switch project | 827 ms | 565 ms | 224 KB → 179 KB |
| Switch back | 467 ms | 207 ms | — |
| Open Photos | 3,403 ms | 1,204 ms | 10,861 KB → 643 KB |
| Home → Hub, later visits | 2,560 ms | 1,210 ms | 600 KB → 310 KB |

Locally the Hub page is sent uncompressed (211 KB, was 546 KB). On Netlify it is compressed, so live transfers are
smaller in both columns.

## What changed

1. **Photo previews.** Lists, grids, the Overview and Home covers showed full 2–3 MB photos. They now ask for a ≤ 512 px
   preview (`/_blob/<id>?s=t`, ~40 KB). Access is checked on the photo itself. New uploads make their preview in the
   browser; existing photos need the one-time backfill below. With no preview, the full photo is sent as before.
2. **Browser copy of the Hub lists** (IndexedDB, per person + company + role + money switch). The Hub draws from it at
   once, then refreshes every list from the server. Live updates, save conflicts (409) and money hiding are
   unchanged. Loan numbers are never kept. The copy is removed on sign-out and after 14 days. Guests get none.
   DATA-MAP §8x.
3. **First lists asked for at once.** The lists the Hub opened first last time are requested in one call before the
   page's code has even loaded.
4. **The Hub's code is kept by the browser.** The ~560 KB of page code moved into files named by their content
   (`/hub/a/…`, cached for a year), so each visit sends ~210 KB instead of ~550 KB. Home prefetches these files.
5. **Fewer server round trips.**
   - The Hub's reads, live feed and photo links name the company the page was built for, so the server skips
     re-looking-up the person; the database still checks every read.
   - The Hub page's own lookups run in parallel.
6. **Dates.** One date formatter per format instead of one per date. Same text, about 30x cheaper. This was the
   biggest single cost of drawing a project.
7. **Netlify cache rule.** Next.js code files (`/_next/static/*`) are now served "immutable", written by
   `scripts/deploy.sh`. Live, they were `max-age=0, must-revalidate`, so every page load re-checked all ~11 files.

## Owner steps (in order)

1. OK and run migration `supabase/migrations/0031_hub_photo_previews.sql`. It adds two functions only, usable only with
   the Hub sync key; tests are in `supabase/tests/thumbs.sql`.
2. Deploy as usual (`bash scripts/deploy.sh`).
3. One-time preview backfill for the photos already stored. It is safe to re-run and only does photos that have no
   preview yet:

   ```
   SUPABASE_URL=https://owxqtppmlwajfxphromd.supabase.co SUPABASE_PUBLISHABLE_KEY=<the site's public key> \
     NODE_USE_ENV_PROXY=1 node scripts/hub-thumbs.mjs --dry-run     # count only
   … node scripts/hub-thumbs.mjs                                   # make them
   ```

   The sync key travels as the `x-hub-sync-token` header (proxy-injected in the cloud, or `HUB_SYNC_TOKEN`).
   Rehearsal: 109 photos (275 MB) → 1.5 MB of previews in 17 s.

## Known limits

- A full copy run of the old nightly sync (copy mode, before go-live) marks previews office-only. Field staff then get
  the full photo, which is slower but never shows more than they may see. The live two-way sync does not touch
  previews.
- Guests and portals get the full photo (their file checks only know the photos they were given).

## Step 2: copy on the device and saves with weak signal (owner OK 2026-12-11)

Plan: `docs/plans/offline-and-local-copy.md`. Privacy: DATA-MAP §8ao. Same setup as above (scale-seed data, 40 ms
proxy, `perf.cjs`), before = the commit before step 2, after = step 2. Builds side by side against the same database,
interleaved, 5 runs each, medians:

| Step | Before | After | Data before → after |
|---|---|---|---|
| Hub reload | 1,197 ms | 1,338 ms | 442 KB → 467 KB |
| Switch project | 2,257 ms | 2,363 ms | 237 KB → 237 KB |
| Open Photos | 281 ms | 270 ms | 1,025 KB → 1,025 KB |
| Home → Hub, later visits | 1,219 ms | 1,142 ms | 489 KB → 514 KB |

With a good connection there is no measurable change: the differences are within the run-to-run spread (Hub reload
ranged 1,051–1,383 ms before and 1,087–1,533 ms after). The page is 25 KB larger uncompressed (380 → 405 KB) because the
save queue runs inline before the Hub's own code. What step 2 changes is weak or no signal: lists then come from the phone
straight away instead of failing, and punch, schedule, daily-log and photo saves wait on the phone and are sent when
signal returns (rehearsal suite `offline`). The machine was busier than for step 1, so the absolute times above are not
comparable with the step 1 table.

## Step 3: a speed timer on the team's real phones (owner OK 2026-12-12) — `0054_offline_clock_and_speed.sql`

The numbers above come from the rehearsal copy. To get numbers from the crew's real phones, the staff Hub page (Today is
the same page) reports its own load **once per page load** (`src/hub/speedtimer.ts` → `POST /api/hub/speed` →
`hub_speed_add`). Privacy: DATA-MAP §8aq.

**Exactly what is stored** (table `hub_speed`, one row per Hub page load):

| Column | What | Example |
|---|---|---|
| `company_id` | the company (for the wall between companies) | — |
| `at` | when the server got it | 2026-12-12 07:14 |
| `device` | a random id made on the device (localStorage `ub-speed-dev`), only to count devices; deleted on sign-out | `9f2c…` (24 hex) |
| `view` | Today (Company View) or a project | `project` |
| `form` | phone (≤ 760 px wide) or desktop | `phone` |
| `net` | the browser's connection estimate (Chrome/Android only) | `3g`, or `unknown` |
| `first_ms` | first content on screen | 820 |
| `usable_ms` | the first Hub list on screen (from the server or the phone's copy) | 1,940 |
| `load_ms` | page fully loaded | 2,600 |
| `kb` | data transferred so far (files the browser already had count 0) | 350 |
| `copy` | the first list came from the phone's copy | true |

Not stored: no user id, name, email, address/URL, project, record id or location. Not sent when the page opened or was
put in the background, or with no signal.

**Limits:** the database accepts it only from staff of that company; at most 200 reports per person per day (a
separate counter, person + day + count, kept 2 days and never joined to the timings); rows older than 60 days are
deleted on each new report. Only the owner and admins can read the rows (RLS); nobody can change or delete them.

**Where the owner sees it:** Team → "Hub speed on real phones ›" (`/settings/speed`, owner/admin only): per day, phone
and computer, the typical (median) and slow (90th percentile) time until the first list is on screen; and per
connection type, the same plus first content and typical data size, over the last 7 or 30 days.

**Owner steps:** run `0054` (it also holds the offline clock, plan `docs/plans/offline-and-local-copy.md`), then deploy.
Before 0054 runs the reports are ignored (the website keeps working) and the page says it isn't set up yet.

Tests: `supabase/tests/hub_speed.sql` (other company, guest, anon, worker/office can't read, no direct writes, bad
values, 200/day, 60 days), `scripts/offline.test.mjs` (the timer code parses and never reads the address, location or
names; sign-out wipes the device id), rehearsal `offline` (one report per load, its columns, the owner page; field staff
can't open it).
