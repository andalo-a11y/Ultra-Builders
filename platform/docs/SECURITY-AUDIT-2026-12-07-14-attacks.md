# Security audit: the 14 attacks (2026-12-07)

Source: owner-supplied checklist `docs/security/14-attacks-checklist.pdf` ("14 attacks", with its 14-point audit prompt).
Run against this repository on 2026-12-07 (branch base `claude/adoring-hamilton-xy0j0i` at 6b5d95e, including share
builder v2 (0022), playbooks/connections (0021), the Spanish pages and language picker, and the rehearsal suites).
Companion to `SECURITY-AUDIT-2026-12-06.md` (the 20 pen-test attacks).

App: Next.js 15 website on Netlify; Supabase (Postgres with row level security, security-definer functions, Storage,
Auth email codes/password/Google, an Edge Function for the assistant). The Project Hub is one HTML page
(`src/hub/page.ts`) served under a nonce CSP with no `unsafe-inline`. There is no checkout, no payment and no coupon.

Every check now runs every night (`scripts/rehearsal/nightly.sh`) and fails the run if it breaks:
- **DB** = `supabase/tests/attacks14.sql` (in `scripts/test-db.sh`; section numbers below)
- **scan** = `scripts/security-scan.mjs` (+ `docs/security/html-sinks-allowlist.json`)
- **browser** = `scripts/rehearsal/attacks14.cjs` (the real site + real database, made-up data)

| # | Check | Applies? | Evidence (file:line) | Result | Severity if FAIL | Standing test |
|---|---|---|---|---|---|---|
| 1 | Admin routes | Yes | Signed out: `src/middleware.ts:5` sends every page and API to /login (307). Pages check the role on the server: `settings/push-keys/page.tsx:11`, `settings/assistant/page.tsx:12`, `time/review/page.tsx:13`, `projects/[id]/share/page.tsx:22`, `projects/match/page.tsx:25`, `inbox/page.tsx:16`. The database is the wall: signed out, only the 10 `hub_sync_*` functions can be called and they need the sync key. **Found:** an admin could demote or remove one of two owners (`private.keep_an_owner`, 0001) although admins may do "everything except transferring ownership" | **FAIL → fixed** (`0025_owner_guard.sql`) | Medium-low (needs an admin account) | DB 1a–1d; browser "1 …" (signed-out / field / sub / client / outsider) |
| 2 | IDOR | Yes | Every read/write runs as the person with the company from their own membership (`src/lib/hub-api.ts:24`); `/_blob` checks the company or a live guest share (`src/app/%5Fblob/[id]/route.ts`); guest pages 404 (`projects/[id]/shared/[section]/page.tsx`). Probe: all 69 company/project functions called with another company's ids: 55 refused, 14 empty, 0 answered | PASS | — | DB 2a (generic probe + planted-leak self-test), 2b (every company_id table), 2c; browser "2 …" |
| 3 | API keys in browser source | Yes | Only `NEXT_PUBLIC_SUPABASE_URL` / anon key / Turnstile site key are public. The service-role key is never in the site code (rehearsal only). Built browser code of the rehearsal copy scanned, including its real service key: clean | PASS | — | scan "3 …" (tree, every committed change, built `.next/static`; self-test: a planted key fails it) |
| 4 | Price tampering at checkout | **No** | No checkout, cart or price sent by a browser | NOT PRESENT | — | DB 6/7 reminder fails if a checkout/payment/coupon table or function appears. **When added:** compute every price on the server from stored items; never accept a total/discount/price from the browser |
| 5 | Negative / huge / NaN amounts | Yes | Stored money is bounded by CHECKs (0021, e.g. `item_costs.amount` −10M…50M, numeric(12,2)); guest totals recomputed by `hub_num` (0022) and ignore junk. Hub record amounts are free JSON writable only by money staff (owner/admin/office or field with the money switch) | PASS (note below) | — | DB 5a (every money column must be bounded), 5b, 5c; browser "5 …" (NaN/Infinity/huge refused; bad Hub amounts don't break the Invoices page) |
| 6 | Faked payment responses | **No** | No payment provider. `webhook_inbox` exists (0021) but no receiver writes to it yet; it is server-only | NOT PRESENT | — | DB 6/7 (webhook_inbox not readable/writable by users). **When added:** verify the provider's signature on the raw body with a constant-time compare, re-fetch the payment from the provider, make the handler idempotent |
| 7 | Coupon reuse / race | **No** | No coupons or discounts | NOT PRESENT | — | DB 6/7 reminder. **When added:** one-use claim in a single `update … where used = false returning` (or a unique index), per-person limits in the database, not in the page |
| 8 | Admin via sign-up payload (mass assignment) | Yes | Sign-up reads only `full_name` from metadata (0001 `handle_new_user`); membership/role/company columns are not writable by users except the reviewed list; server actions copy named fields only (`src/app/actions.ts`); Hub writes pick the company from the membership, never the record. Same owner-guard issue as #1 | **FAIL → fixed** (0025) | Medium-low | DB 8a, 8b (every writable sensitive column must be on a reviewed list), 8c; browser "8 …" |
| 9 | Brute-forcing 6-digit codes | Partly | Invitations: 192-bit random token, stored as SHA-256, tied to the invited email, 14 days, single use (0001 `create_invitation`/`accept_invitation`). Sign-in codes: Supabase email OTP, 6 digits, 10 minutes (`src/app/login/LoginForm.tsx:54,70`); no lockout in our code; the only limit is Supabase's per-address "token verifications" rate limit (hosted). The local copy has no address header, so 40 wrong codes in a row were not limited there | PASS for invitations; **owner setting** for sign-in codes | (Low-medium if the hosted limit were off) | DB 9; browser "9 …" (25 guessed tokens, someone else's token, 40 wrong codes never accepted; reports whether a limit showed) |
| 10 | Prompt-injecting the AI | Yes | The assistant acts as the person (their token; `supabase/functions/assistant/index.ts:28,53`); tools are the person's own database calls; changes are only suggestions that an owner/admin approves (`assistant_decide`); the system prompt says record text is data (`agent.ts:61`); record text reaches the model only as tool results | PASS (note below) | — | DB 10; browser "10 …" (fake model reads a record with injected orders; nothing changes; field can't read/suggest money; others can't approve; other company refused) |
| 11 | Stored XSS | Yes | React pages escape. The Hub page escapes with `esc()`, but: record **status** values went into `class="…"` unescaped (calendar, punch, Overview pills, draws), record **file links** accepted `javascript:` (estimates, documents, attachment box, punch files and links), and a status the page had no words for came back from `LB()` unescaped (`src/hub/i18n.ts`). The CSP blocked every script (nothing ran in any test), but hostile HTML did render | **FAIL → fixed** (13 page fixes + `i18n.ts`) | Medium (Low in practice: CSP blocks execution) | browser "11 …" (hostile records in every collection, 95 screens/forms as owner, office, field, client, sub; proven failing before the fix, passing after); scan "11 …" (every raw-HTML sink reviewed) |
| 12 | .php disguised as a photo | Yes | Type allow-list in the database (`hub_type_ok`, 0020) and on every bucket; SVG/HTML/JS/PHP/XML/exe/octet-stream refused; size caps (DB and bucket); files served from the storage address, never the site's; non-photo types forced to download; `nosniff` (`next.config.ts:6`, branding route) | PASS (note below) | — | DB 12a–12c; browser "12 …" (php/html/svg/js/exe/xml, polyglot .jpg, 600 MB, negative size, other project, unshared item, outsider) |
| 13 | .env in Git | Yes | Only `.env.example` (placeholders) ever committed; `.env*` ignored | PASS | — | scan "13 …" (file names in all history, ignore rules, added lines in every commit) |
| 14 | SQL injection | Yes | Website uses supabase-js/PostgREST (parameterised). The only string-built SQL in functions is migration `DO` blocks; `private.connection_forget_secret` uses `EXECUTE … USING`. The one `.or()` filter (`time/page.tsx:26`) uses a server-computed date | PASS | — | DB 14a (every EXECUTE must be reviewed; self-test plants one), 14b (quote/statement payloads) |

## FAILs found and fixed

1. **Admin could demote/remove an owner** (#1, #8). Repro before the fix: as an admin of a company with two owners,
   `update company_members set role = 'field' where user_id = <second owner>` succeeded (and `delete` too).
   Fix: `supabase/migrations/0025_owner_guard.sql` (only an owner can change or remove an owner; owners may still step
   down; the last owner is still kept; no new data, no DATA-MAP change). Proof: `attacks14.sql` 1d fails on the
   migrations without 0025 (`HOLE: 1d admin: demote one of two owners`, `… remove one of two owners`) and passes with it.
2. **Hostile HTML from record values on the Hub** (#11). Repro before the fix: a draw or calendar event with status
   `x"><img data-xss src=x>` or a document whose file `url` is `javascript:…` rendered an `<img>` / a script link
   (owner, office and field; 46 payload elements and up to 5 script links per screen). Fixes, all as `PAGE_FIXES` at the
   top of `scripts/hub-page-fixes.mjs` (applied to `src/hub/page.ts`): `safeUrl()` for the six record-file links,
   `esc()` on five status classes and on `pillH()`; and `src/hub/i18n.ts` escapes a key it has no words for. Proof:
   `attacks14.cjs` failed before (`11 no hostile HTML element rendered anywhere`, `11 no javascript: link rendered`) and
   passes after.

## Also noted (not failures)

- **Money files for field staff by id** (low, by design): `hub_apply` lets a field person open a money file when its
  32-hex id appears in a non-money record (so a photo attached to a punch item works). The id is a 128-bit random value
  only staff who can see the money record learn.
- **Hub record amounts are free JSON** (low): money staff can type any number into a Hub record; the page shows bad
  values without breaking and client/sub totals are recomputed and bounded by the database (`hub_num`).
- **Uploaded bytes aren't checked against the declared type** (low): the browser re-draws photos (strips location
  data) but the server doesn't inspect bytes. A renamed or polyglot file is still served from the storage address as
  the declared safe type (tested), so it can't run as a page on the site.
- **Assistant web tools** (low): `web_search` / `web_fetch` (`agent.ts:46-47`) could, if a record's injected text
  convinced the model, send something the person can already see to an outside address. Owner/admin only while in
  testing; consider turning web fetch off or limiting it to search.
- A path like `companies/<other company>/…` written to the Hub API is only a name: it is stored in the writer's own
  company (tested).

## Owner to-do (dashboard, 5 minutes)

- **Supabase → Authentication → Rate Limits:** keep "Token verifications" at the default (30 per 5 minutes per address)
  or lower, and "Sign-ins/sign-ups" on. This is the only limit on wrong sign-in codes.
- **Supabase → Authentication → Email:** consider an 8-digit code (OTP length 8) and turning on CAPTCHA (Turnstile is
  already wired, `docs/runbooks/bot-protection.md`) before selling to other companies.
- No key rotation needed: no secret was found in the code, its history or the built browser code.
