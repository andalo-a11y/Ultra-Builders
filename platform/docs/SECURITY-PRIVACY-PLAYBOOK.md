# Security & Privacy Playbook

> **For Claude Code:** read this whole file before writing any backend code, database schema, security rules, or anything that stores user data in this project. Part 1 is the record of what was done on ROAMR, the owner's previous app. Treat it as evidence of the standard, not code to copy. Part 2 is the process you must follow in this project. Part 3 turns the backend choice into a checklist. Part 4 has templates for the docs this project must keep.
>
> Owner: Andalo. Written 2026-12-03 from the ROAMR repo (`andalosantangelo-hue/ROAMR`, main @ `681ce70`).

---

## How to use this file

1. Copy this file into the new repo as `docs/SECURITY-PRIVACY-PLAYBOOK.md`.
2. Add these lines to the new project's `CLAUDE.md`:
   ```md
   ## Security & privacy (non-negotiable)
   Read docs/SECURITY-PRIVACY-PLAYBOOK.md before touching data, auth, rules or storage.
   Keep DATA-MAP.md current: every new field, table, bucket or third-party service gets a row
   in the same PR. A PR that stores new personal data without a DATA-MAP row and a
   failing-then-passing access test is not done.
   ```
3. On day one, run **Part 2, Phase 0** (the data inventory) before any schema exists.

---

# Part 1 — What ROAMR did (the reference standard)

ROAMR is a React 19 + Vite + Capacitor (iOS/Android) outdoor social app on Firebase project `roamr-55afb`. It has no custom server. Firebase Auth, Firestore, Storage, Cloud Functions (31 of them, `us-central1`) and Cloud Messaging do everything. Decision record: `docs/adr/0002-firebase-backend-no-custom-server.md`.

## 1.1 Where ROAMR's data lives

| Data | Where it's stored | Who can read it | Who can write it | Deleted when the account is deleted? |
|---|---|---|---|---|
| Login identity (email, password hash, Google/Apple ID) | Firebase Authentication | Nobody through the app; admins in the console | Firebase Auth only | Yes (`deleteAccount` calls `auth.deleteUser`) |
| Public profile (name, photo, bio, interests, skill levels, prompts, rating/vouch counts) | Firestore `users/{uid}` | Any signed-in user | Owner, only whitelisted fields; counters are server-only | Yes |
| Private data (email copy, phone, gender, emergency contact/medical info, push tokens) | Firestore `users/{uid}/private/data` | **Owner only** | Owner only | Yes |
| Saves, following, blocked list, notifications | Subcollections under `users/{uid}` | Owner (followers list is readable by signed-in users) | Owner; notifications server-only | Yes |
| Posts, activities, tribes, listings (+ likes, comments, attendees, members, chat) | Top-level collections + subcollections | Signed-in users | Author only; counters server-only | Yes, including the user's likes and comments on other people's content |
| Direct messages | `threads/{tid}/messages` | **The two participants only** | Participants, subject to the recipient's "who can message me" setting and block lists | Yes |
| Trip plans (where you're going, return time) | `tripPlans/{id}` | Owner and listed partners only | Owner | Yes |
| ID/selfie verification | `verifications/{uid}` + Storage `verifications/{uid}/` | Owner only (admins review in the console) | Owner submits; approval is admin-only | Yes |
| Guide applications (licence, insurance) | `guideApplications/{uid}` | Owner only | Owner, always submitted as `pending`; approval is admin-only | Yes |
| Reports | `reports/{id}` | **Nobody through the app**; admins in the console | Create-only, as yourself | No (kept for safety and moderation) |
| Rate limits, abuse flags | `rateLimits`, `abuseFlags` | Nobody | Cloud Functions only | n/a |
| Photos, video, audio | Cloud Storage, one folder per user (`avatars/`, `posts/`, `activities/`, `listings/`, `tribes/`) | Anyone with the exact URL (`get` only; listing a folder is blocked) | Owner, into their own folder only | Yes (`bucket.deleteFiles` by prefix) |
| Analytics | Google Analytics for Firebase | Owners | Only after the user opts in on the consent banner | No (aggregate) |
| Crash reports | Sentry (only when `VITE_SENTRY_DSN` is set) | Owners | App | No |

**Third parties that receive user data.** Each one must be named in the privacy policy:

| Service | What it receives | Why |
|---|---|---|
| Google Firebase / Google Cloud | Everything above | Backend (processor) |
| Google Sign-In, Sign in with Apple | Name, email, provider ID | Login |
| Firebase Cloud Messaging (Apple APNs, Google FCM) | Push token, notification text | Push notifications |
| Photon (komoot) | Typed place searches, and coordinates when "Use current location" is tapped | Place search and reverse geocoding |
| OpenStreetMap tile servers | IP address and map area viewed | Map tiles |
| Shopify (roamrapparel.org) | Cart contents; checkout data entered on Shopify | Apparel store |
| Sentry (optional) | Error stack traces, device info | Crash reporting |
| reCAPTCHA / App Check (when enabled) | Device signals | Bot protection |

> **Gap found while writing this:** ROAMR's privacy policy (`legal/privacy.html` and `src/screens/Legal.jsx`) still says *"We do not collect your precise GPS location."* Since PR #62, "Use current location" sends GPS coordinates to Photon and saves `{lat,lng}` on activities and posts. It also doesn't name Photon, OpenStreetMap, Shopify or Sentry, and the HTML version says "under 13" while the app enforces 18+. **Fix the policy before ROAMR ships.** The lesson for every project: the privacy policy is generated from DATA-MAP.md, never written from memory.

## 1.2 Security and privacy controls ROAMR put in place

**Authorization: the security rules are the real wall.** Client-side route guards are only for UX.
- Every read requires sign-in. Every write checks that the author ID (`authorId`, `ownerId`, `sellerId` or `reporterId`) equals the signed-in user.
- Every client-writable document has a field whitelist (`keysOnly([...])`) plus type and size checks (`strMax()`), on **create and update**. Two attacks this stopped: an object-typed `location` that crashed every client's feed, and a 900 KB bio.
- Image and media URLs must point at ROAMR's own Storage bucket or Google avatars, so no tracking pixels.
- Counters (likes, comments, members, attendees, followers, ratings, vouches) are written **only** by Cloud Functions. Create forces them to 0.
- Subscription, verification, guide badge and "adventure credited" are server-only fields.
- DMs: the thread ID is bound to its sorted participants (no duplicate-thread spam, no self-threads). Sender names are filled in by the server, so nobody can pose as "ROAMR Safety Team". The recipient's settings (verified-only, people-I-follow, women-only) and blocks are enforced in the rules, both directions.
- Users can't delete their own profile doc to wipe bad ratings. Deletion is server-side only.
- Tribe owner role can't be self-assigned.
- Listings require numeric, bounded prices.

**Personal data handling**
- PII lives in an owner-only `private` subcollection, never on the public profile. A rules test proves another user can't read it.
- Photos are always re-encoded on the device (canvas → JPEG), which strips EXIF and GPS metadata. Undecodable, untyped, HEIC and oversized files are rejected rather than uploaded raw. That was a bug: untyped files used to upload as the original.
- **Not yet done:** video uploads go up raw and can carry GPS metadata. Transcoding is planned before real traffic.
- Analytics never fires before consent.
- Sign-out removes the device's push token and clears the offline cache (DMs, trip plans, medical info).
- Users must be 18+ (date of birth at sign-up).
- **Account deletion** is a server-side callable function (`deleteAccount`, 540 s timeout). It deletes:
  - everything the user owns: posts, activities, tribes, listings, trip plans, threads;
  - their footprint on other people's content: likes, attendance, memberships, comments, tribe messages, vouches and reviews given, follow edges;
  - their verification and guide application;
  - their profile with all subcollections;
  - every Storage folder under their user ID;
  - finally, the Auth user.

  It logs counts only, not content.

**Abuse and cost protection**
- Per-user rate limits run server-side in Cloud Functions (posts, activities, listings, tribes, comments, reports, follows, messages). Over-limit docs are deleted and logged to `abuseFlags`. Rate limits **fail open**, so a bug can't lock real users out.
- Idempotent triggers (`processedEvents`, with a TTL policy) stop retries from double-counting. Notification dedupe (`notifDedupe`, with a TTL) means one notification per actor per day.
- Feeds and listeners are bounded (`limit(20/50/100)`).
- **Not yet done:** App Check enforcement, which blocks scripted sign-ups and scraping.

**Transport and browser**
- Hosting sends CSP, X-Frame-Options, X-Content-Type-Options, Referrer-Policy and Permissions-Policy (geolocation and camera limited to self; microphone off). HSTS is automatic on Firebase Hosting.
- No `dangerouslySetInnerHTML`; React escaping covers XSS. SVG uploads are blocked.
- `safeReturnPath` guards against open redirects in invite links.
- Raw Firebase errors are never shown to users (`friendlyError`).

**Secrets**
- Only the public Firebase web config is committed. It is public by design.
- No service-account keys in the repo. `.gitignore` blocks them and CI runs **gitleaks** on every push and PR.
- Deploys use a GitHub Actions secret (`FIREBASE_SERVICE_ACCOUNT`).

## 1.3 How ROAMR was tested

| Layer | What | Size | Where |
|---|---|---|---|
| Unit tests | Helpers, error boundary, geo/shop logic | 12 test files | `npm run test` (Vitest + jsdom) |
| **Security rules tests** | Each one tries to break a rule: read another user's private data, spoof an author, inflate counters, add unknown fields, oversize fields, DM someone who blocked you, self-approve as a guide, upload outside your folder | **65 tests** (`test/rules.test.js` 17, `rules.hardening.test.js` 40, `rules.guides.test.js` 8) | Firestore + Storage emulators, in CI |
| **Synthetic-user test** | Fake users drive the real app in a real browser (details below) | **100 users on every push to main, 30 on every PR** | Emulators only, project `demo-roamr`; never production |
| Red-team audit | 8 personas (attacker, privacy regulator, App Store reviewer, lawyer, cost auditor, competitor, etc.) review the code | One pass, June 2026 | `AUDIT-REPORT.md` |
| CI gates | lint → unit → coverage gate → build → `npm audit` → rules tests → synthetic users → gitleaks | Every PR | `.github/workflows/ci.yml` |

> You remembered this as a 50-user test. The script defaults to **100** (`e2e/synthetic-users.mjs`), and CI runs 100 on main and 30 on PRs.

**What the synthetic-user test does (`e2e/synthetic-users.mjs`)**
1. **Phase 1, build a life:** every user signs up, onboards, fills every profile section with a generated avatar, posts, creates activities, and some create tribes, listings, emergency info and trip plans, then signs out and back in.
2. **Phase 2, interact:** likes, follows, vouches, DMs, comments, joins activities, joins tribes and chats, leaves reviews.
3. **Phase 3, tap everything:** two users crawl every route and press every button.
4. **Phase 4, leave:** a few users delete their accounts.
5. **Audit:** compares what's stored (counters, memberships, deleted data) against what the users actually did, after the triggers settle.

**Edge cases built in on purpose:**
- Names: `<script>alert(1)</script>`, emoji, Arabic, Chinese, 40-character, quote-heavy and whitespace-padded names.
- Files: a 6000 px image, a corrupt JPEG, a non-image renamed `.png`, HEIC, a 400×4000 image, a 1 px image.

**Captured per user:** every step's pass/fail and timing, console errors, page errors, HTTP 4xx/5xx, on-screen error text, and a screenshot of each failure. Output goes to `e2e/.results/`.

**What it found and fixed (PR #66 and its predecessors):**
- New users saw an empty app until restart (feeds subscribed before sign-in).
- Returning users lost their name and photo on every sign-in.
- Edit Profile could save an empty form over a real profile.
- Likes, joins and saves on older items silently reverted.
- The "Message" button failed silently.
- Chat froze at the oldest 200 messages.
- `attendeeCount` drifted under concurrent joins (10 vs 9). Re-tested with a burst of 40 simultaneous joins and 15 leaves: count 25, actual 25.
- Untyped photos skipped the EXIF/GPS strip.
- Raw Firebase errors were shown to users.
- Listings duplicated on retry.
- 31 new rules tests came out of the same run.

**What it doesn't prove:** emulators aren't production load, and this isn't a pen test.

## 1.4 Still open on ROAMR (for context)

These are listed so you know the standard has known gaps. They're not tasks for this new project.

- Privacy policy out of date (see 1.1).
- App Check not enforced.
- Video not transcoded (GPS metadata).
- OSM tiles and Photon must be swapped for paid providers.
- No staging project.
- No branch protection on `main`.
- No backup-restore drill.
- No monitoring alerts.
- The private doc (`users/{uid}/private/data`) has no field whitelist (owner-only, so low risk).

---

# Part 2 — The process Claude Code must follow in this project

This project is construction project management. **It holds more sensitive data than ROAMR**: subcontractor tax IDs (W-9 TINs), bank details for payments, certificates of insurance, contract and bid amounts, lien waivers, and workers' phone numbers and addresses. It is also **multi-company**: each contractor's data must be invisible to every other contractor. Run every phase below and record the results in the repo.

## Phase 0 — Data inventory (before any schema)

1. List every piece of data the app will touch, using the DATA-MAP template in Part 4. Each row needs: field, example, sensitivity class, why it's needed, who can read it, who can write it, where it's stored, retention, deleted on account/company deletion (yes/no), third parties that receive it.
2. Sensitivity classes:
   - **C0 public**: project name on a shared portal.
   - **C1 internal**: tasks, schedules, notes.
   - **C2 personal**: names, emails, phones, photos, job-site addresses.
   - **C3 financial/regulated**: TIN/SSN/EIN, bank account and routing numbers, payment amounts, insurance policy numbers, signatures.
3. **Default to not storing C3.** Can a payment processor (Stripe, QuickBooks Payments) or a document vault hold it instead? If C3 must be stored:
   - store it in its own table or collection with owner/admin-only access;
   - encrypt it at the field level (Cloud KMS, or pgsodium / Supabase Vault);
   - mask it in the UI (last 4 only);
   - never log it, never put it in analytics, never send it to an LLM.
4. Show the owner the inventory and get an OK before writing a schema. (Working agreement: plan → owner OK → code.)

## Phase 1 — Access model

1. Define roles per company: e.g. owner, admin, PM, field, subcontractor, client-viewer. A user can belong to several companies with different roles.
2. Write a matrix of role × table × read/create/update/delete. Default deny.
3. **Tenant isolation:**
   - Every row or doc carries `company_id`.
   - Every rule or policy checks the caller's membership in that company.
   - Every query filters by it.
   - There must be no endpoint or query a member of company A can use to reach company B's data.
4. Subcontractors see only the projects and documents they're invited to.
5. Server-only fields are never client-writable: approvals, totals, payment status, counters, roles, audit logs.

## Phase 2 — Write the rules and their attack tests together

For **every** table or collection, write the access test that fails first, then the rule. Minimum attack cases per resource:
- [ ] Signed-out user can't read or write.
- [ ] A user from another company can't read, list, update or delete.
- [ ] A lower role can't do a higher role's action (field user approving a pay app).
- [ ] Can't create as someone else (spoofed `created_by` or `company_id`).
- [ ] Can't add unknown fields; types and sizes enforced; numbers bounded (no negative or absurd amounts).
- [ ] Can't write server-only fields (status, totals, role).
- [ ] Can't change ownership or `company_id` on update.
- [ ] Storage: can only upload to your own company/project path; allowed file types only (no SVG/HTML); size cap; can't list a folder.
- [ ] C3 data: only the roles in the matrix can read it, and the read returns masked values to everyone else.

## Phase 3 — Privacy controls (port these from ROAMR)

- [ ] PII and C3 split from shareable records into owner/admin-only storage.
- [ ] Images re-encoded on upload to strip EXIF/GPS. Job-site photos *may* intentionally keep location: decide explicitly and say so in the policy.
- [ ] PDFs/documents: virus-scan or type-check, size cap, private bucket, short-lived signed URLs (never public URLs for contracts, W-9s or COIs).
- [ ] Account deletion **and company deletion** done server-side. They cascade to every table and storage path, keep only what law requires (financial records are often kept 7 years; confirm with the accountant or lawyer), and log counts, not content.
- [ ] Data export for a company (CSV/ZIP).
- [ ] Consent before analytics; no C2/C3 in analytics or error reports (scrub Sentry `beforeSend`).
- [ ] Sign-out clears local caches and push tokens.
- [ ] Audit log: who viewed or changed C3 fields, approvals and payments. Append-only, server-written.
- [ ] Privacy policy and terms generated from DATA-MAP.md; every third party listed.

## Phase 4 — Abuse, secrets, transport

- [ ] Server-side rate limits on writes, sign-ups, invites, uploads. Fail open for reads; fail closed for money actions.
- [ ] Bot protection (App Check, or Supabase captcha / Turnstile) on auth.
- [ ] Idempotency keys on anything that creates money movements or notifications.
- [ ] Secrets only in env/secret managers. gitleaks in CI. The service role / admin key **never** ships to the client.
- [ ] Security headers: CSP, frame-ancestors, nosniff, Referrer-Policy, Permissions-Policy, HSTS.
- [ ] No HTML injection paths; validate on server and client; friendly errors only.
- [ ] Dependency audit in CI; Dependabot on.

## Phase 5 — Synthetic-user test (the "fake users" run)

Build `e2e/synthetic-users.mjs` modelled on ROAMR's, against a local emulator or local database. **Never against production.**
- **Personas:** several companies (at least 3), each with owner, PM, field, subcontractor and client-viewer users. At least 50 users per run; 100 on main.
- **Phase 1, build:** sign up, create a company, invite members, create projects, tasks, daily logs with photos, RFIs, change orders, upload W-9/COI PDFs, enter bills.
- **Phase 2, interact:** assign tasks, comment, approve and reject change orders, mark bills paid, message, and send notifications.
- **Phase 3, tap everything:** crawl every route with each role.
- **Phase 4, cross-tenant attacks from the browser:** as company A, try to open company B's project URLs, fetch B's file paths, and call the API with B's IDs. **Every one must fail.**
- **Phase 5, leave:** delete a user, delete a whole company; verify nothing of theirs remains in the database or storage (except legally retained records, which must be flagged).
- **Audit:** totals, statuses and counts match what users did; no orphaned files.
- **Edge inputs:** script-tag names, emoji/RTL text, 10k-character notes, negative and huge amounts, corrupt/huge/renamed files, duplicate double-clicks on "Approve" and "Pay".
- **Capture:** step pass/fail plus timing, console errors, page errors, 4xx/5xx responses, on-screen errors, failure screenshots.
- **Output:** `e2e/.results/results.json`.

## Phase 6 — Gates and reports

- **Definition of done for any PR:** lint, unit tests, access/rules tests (including new attack cases), build, synthetic-user run, screenshots of changed screens, and a report of what passed, failed, and was not tested.
- CI runs all of the above plus gitleaks and the dependency audit. Branch protection on `main` from day one.
- Separate **dev / staging / production** projects from day one. ROAMR never got its staging project.
- **Before launch:**
  - backups on, and **one restore drill**;
  - monitoring and alerts;
  - bot protection enforced;
  - privacy policy reviewed by a lawyer;
  - a one-page incident-response runbook.
- Keep `SECURITY.md`, `DATA-MAP.md`, `AUDIT-REPORT.md` and `TESTING.md` current. Never let a policy say something the code doesn't do.

## Standing attack checks
Two owner-supplied pen-test checklists are checked against this repository, and their checks run every night (the
nightly run fails loudly if any one fails):

| Audit | Standing tests |
|---|---|
| `docs/SECURITY-AUDIT-2026-12-06.md` (20 pen-test attacks) | `supabase/tests/security.sql`, `hardening.sql` (in `scripts/test-db.sh`) |
| `docs/SECURITY-AUDIT-2026-12-07-14-attacks.md` (14 attacks, `docs/security/14-attacks-checklist.pdf`) | `supabase/tests/attacks14.sql` (in `scripts/test-db.sh`); `scripts/security-scan.mjs` with `docs/security/html-sinks-allowlist.json`; `scripts/rehearsal/attacks14.cjs` |

**Rule: every new feature must pass `node scripts/security-scan.mjs`, `scripts/rehearsal/attacks14.cjs` and
`bash scripts/test-db.sh` before it goes live.** A new function taking a company or project id is probed automatically;
a new table with a company_id is swept automatically; a new raw-HTML sink fails the scan until it is reviewed and
listed with the reason it escapes its input; a new Hub collection or field that renders record text gets hostile
records in `attacks14.cjs`. Payments, checkout and coupons don't exist yet: the 14-attacks audit lists what to re-check
when they are added (`attacks14.sql` already fails if a coupon/checkout/payment table or function appears untested).

---

# Part 3 — Backend choice: Firebase or Supabase

ROAMR didn't use Supabase because it chose Firebase. Choose for **this** app's data, not by habit. Both pass this playbook if the rules are written and tested.

| | Firebase (what ROAMR used) | Supabase (Postgres) |
|---|---|---|
| Fit for construction PM data (projects → tasks → bills → change orders, reports, totals) | Weaker: no joins; totals need Cloud Functions; reporting needs BigQuery exports | **Stronger**: relational, SQL reporting, foreign keys, transactions |
| Multi-company isolation | Rules on every path, checking a membership doc | Row Level Security policies on every table using `company_id` |
| Where the "wall" lives | `firestore.rules`, `storage.rules` | RLS policies, Storage policies, Postgres roles |
| Attack-test tooling | `@firebase/rules-unit-testing` + emulators | pgTAP or SQL tests against `supabase start` (local Docker) |
| Server-only logic | Cloud Functions (admin SDK) | Edge Functions or Postgres functions (`security definer`) with the service role |
| Biggest footgun | Rules left in test mode; counters writable by clients | **RLS not enabled on a table = the whole table is public through the API**; service-role key leaked to the client |
| C3 encryption | Cloud KMS in Functions | Supabase Vault / pgsodium |
| Owner already knows it | Yes | No |

**Recommendation** [Likely]: Supabase fits a construction PM app better, because the data is relational and financial and you will want reports. Firebase is fine if speed of reuse matters more than reporting. Whichever you pick, record it as ADR-0001 in `docs/adr/` with the reason.

**If Supabase:**
- Enable RLS on **every** table in the same migration that creates it.
- Add a CI check that fails if any table in `public` has RLS off.
- Never expose the `service_role` key to the browser.
- Use the anon key plus RLS on the client.
- Run all tests against `supabase start` locally, never against the hosted project.

**If Firebase:** reuse ROAMR's patterns directly:
- `keysOnly`/`strMax` rules;
- a private subcollection for PII;
- server-only counters;
- `deleteAccount` callable;
- emulator rules tests;
- `demo-*` project for e2e.

---

# Part 4 — Templates

## DATA-MAP.md

```md
| Field | Example | Class (C0–C3) | Why we need it | Read | Write | Stored in | Retention | Deleted on user/company delete | Third parties |
|---|---|---|---|---|---|---|---|---|---|
| sub.tin | ***-**-1234 | C3 | 1099 filing | owner, admin | admin | vault.tins (encrypted) | 7 yrs after last payment | user: no (legal hold) / company: after hold | none |
```

## Per-resource access test checklist (copy into each PR)

```md
- [ ] signed-out denied  - [ ] other company denied  - [ ] lower role denied
- [ ] spoofed creator/company denied  - [ ] unknown/oversized/bad-type fields denied
- [ ] server-only fields denied  - [ ] storage path/type/size enforced  - [ ] C3 masked
```

## Report format after every test run

```md
| Step | Result | Counts | Notes |
|---|---|---|---|
| lint | pass | 0 issues | |
| unit | pass | 48/48 | |
| access/rules | pass | 72/72 | 6 new attack cases |
| build | pass | | |
| synthetic users | 2 failures | 100 users, 3 companies | screenshots in e2e/.results/shots |
| cross-tenant attacks | pass | 40/40 blocked | |
Not tested: production load, real devices, pen test.
```
