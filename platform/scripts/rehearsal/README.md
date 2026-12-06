# Rehearsal: test the site with fake staff before real people use it

Builds a private copy of the whole site on this machine (its own database, logins and file storage
in Docker), loads a copy of the Project Hub data, and has scripted "robot staff" use it the way
people do. Nothing touches the live site, real accounts or real data.

**Run it before every change that reaches employees** (and before switch-over).

```bash
bash scripts/rehearsal/setup.sh <hub export dir> <hub files dir> /path/to/workdir
cd /path/to/workdir/app && . ../env.sh && npx next start -p 3000 -H 127.0.0.1     # leave running
. /path/to/workdir/env.sh && node scripts/rehearsal/roles.cjs && node scripts/rehearsal/clicks.cjs
```

The export is the artifact's database saved with ArtifactData `out_dir`; files are its uploads.
These contain company data: keep them out of the repo. Screenshots land in `<workdir>/shots/`.

| Fake person | Login | Role |
|---|---|---|
| Olivia Owner | owner@rehearsal.test | owner |
| Oscar Office | office@rehearsal.test | office |
| Fiona Field, Frank Field | field@ / field2@rehearsal.test | field |
| Sam Sub | sub@rehearsal.test | sub (guest on one website project) |
| Xavier Outside | outsider@rehearsal.test | owner of a different company |

Password for all: `Rehearsal-Pass-2026` (local only).

**roles.cjs** (35 checks): sign-in per role; Home dashboard, calendar hover box, phone layout; who can
open the Hub; money hidden from field staff; a field punch item appears for office within seconds;
two people editing one item at once; refused saves (field → invoices/projects, other company,
other website) show a message and roll back; office invoice stays hidden from field; photo upload
and viewing; unsafe file types refused; deletes; change history names; Claude's sync feed; old
full copy locked after switch-over; every Hub tab opens without a crash.

**clicks.cjs** (11 checks): a field worker clicks + New Item, types, sets status/priority, comments,
attaches a photo; office watches it appear and marks it Done; a field worker on a **slow phone
connection (2 s per save)** keeps tapping and typing and nothing is lost; money screens are hidden
for field staff.

Found and fixed by the first rehearsal (2026-12-03): a title typed just before the notes could be
lost (page fix in `scripts/hub-page-fixes.mjs`); on slow connections text typed while a save was
still going out could vanish and saves could land out of order (saves now show instantly and go out
in order, `src/hub/shim.ts`); field staff saw empty money screens (now hidden).

## Time tracking (part 3)

`node scripts/rehearsal/time.cjs` (after applying `0006_timesheets.sql` to the local database). Fake phones at the job,
300 km away, and with location blocked; office pins a job, fixes an entry with a reason, approves the week, runs the client
report. It clears the local time tables first.

## Nightly run (owner decision 2026-12-06)
`bash scripts/rehearsal/nightly.sh [work dir] [crowd rounds]` builds the throwaway copy from **made-up data only**
(`fake-export/`, see FAKE-DATA.md; never real company data) and runs every suite: database attack tests,
50 fake users (`crowd.mjs`), two-way sync end to end, roles, clicks, time. One line per suite, a JSON report
in `<work dir>/nightly-report.json`, logs in `<work dir>/logs/`, exit 0 only if everything passed.
Scheduled task "Nightly test run" runs it every night; "Weekly AI testers" adds 5 exploratory testers once a week.
The time test backdates shifts without crossing 6 pm Denver, so the run works at any hour.

## Bot check on sign-in (not part of the nightly run)
`REHEARSAL_CAPTCHA=1 bash scripts/rehearsal/setup.sh …`, start the site, then `node scripts/rehearsal/captcha.cjs`.
Uses Cloudflare's public Turnstile test keys (every check passes). See `docs/runbooks/bot-protection.md`.
