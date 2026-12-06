# Security audit: the 20 pen-test attacks (2026-12-06)

Source: owner-supplied PDF "Security Audit: 20 Pen-Test-Level Attacks Your Vibecoded App Was Never Checked For"
(Aidan Murphy, reel of 2026-11-13). Run against this repository on 2026-12-06. Owner: "just apply it".

App: Next.js 15 website on Netlify, Supabase (Postgres with row level security, Auth, Storage, Realtime, Edge
Functions). Sign-in: email links/password and Google (Workspace) through Supabase Auth. No GraphQL used by the app,
no SAML, no Microsoft login, no XML parsing, no own WebSocket server, no own proxy.

| # | Check | Applies? | Evidence | Result |
|---|---|---|---|---|
| 1 | HTTP/2 Rapid Reset | No | Netlify and Supabase terminate HTTP/2; we run no server or proxy | Their patching |
| 2 | bcrypt 72-byte limit | No | Passwords hashed by Supabase Auth only; our tokens use SHA-256 of 24–32 random bytes (0001, 0003) | — |
| 3 | SAML bypass | No | No SAML sign-in | Re-check if SSO is added for a customer |
| 4 | nOAuth (Microsoft email claim) | No | Google only (`NEXT_PUBLIC_AUTH_PROVIDERS=google`). Domain join (0005) requires Google's verified email **and** the Workspace `hd` claim, not the email alone | Re-check if Microsoft login is added (assistant plan §4) |
| 5 | GraphQL alias batching | No (for login) | App doesn't use GraphQL; sign-in isn't GraphQL. Supabase's GraphQL endpoint exists by default and respects RLS | **Owner setting:** turn off the `pg_graphql` extension (unused) to shrink the surface |
| 6 | TOTP replay | No | No own 2FA code checking | Supabase MFA if turned on later |
| 7 | ReDoS | No | Regexes on input are bounded (`HUB_PATH` has length caps and no overlapping repeats); Postgres checks use non-backtracking regex | — |
| 8 | JWT algorithm confusion | No | We don't verify JWTs; Supabase does. The push sender only *signs* (ES256 fixed) | — |
| 9 | Request smuggling | No | No own proxy | — |
| 10 | Cache poisoning / Host header | **Partly** | Invite links fell back to the request's `Host` header when the site address wasn't set (`src/app/actions.ts`). The live site sets it (`scripts/deploy.sh`), so not exploitable today | **Fixed:** the live site now refuses to build a link without the configured address |
| 11 | Spoofed X-Forwarded-For | No | No IP rate limiting in our code; Supabase Auth applies its own limits | **Owner setting:** Authentication → Rate Limits, keep defaults; consider CAPTCHA before selling |
| 12 | Views bypassing RLS | No views today | No views in any migration | **Added standing test** `supabase/tests/security.sql`: fails on any view without `security_invoker`, any security-definer function without a fixed search path, any public table without RLS (proven by planting a leaky view: test failed, then passed when removed). **Owner check:** run the first block of that file in the production SQL Editor once, in case a view was made in the dashboard |
| 13 | Math.random() tokens | **Yes (low)** | Hub page made record/file ids with `Math.random()`. Ids don't grant access (every read/write is checked), but they were predictable | **Fixed:** ids now from `crypto.getRandomValues` (`scripts/hub-page-fixes.mjs` "crypto-ids", applied to `src/hub/page.ts`) |
| 14 | Timing attacks | No | Secrets (invite, sync key) are hashed then looked up by hash; no `===` on secrets | Assistant plan: webhook signatures will use constant-time compare |
| 15 | Padding oracle | No | No own CBC encryption; push uses AES-GCM | — |
| 16 | Prototype pollution | **Yes (low)** | Hub records are merged into objects in the page (`src/hub/shim.ts`); a record containing `__proto__` / `constructor` / `prototype` keys could alter that object | **Fixed:** the write API refuses records with those keys at any depth (`safeRecord`, `src/lib/hub-api.ts`) |
| 17 | Template injection | No | No server template engine; user text is passed as data | — |
| 18 | XXE | No | Uploads limited to JPEG/PNG/WebP/PDF; SVG refused (`src/lib/upload.ts`, tested in hardening.sql) | — |
| 19 | WebSocket hijacking | No | Supabase Realtime authenticates with the access token in the connection, not cookies | — |
| 20 | Unicode username normalization | No | Logins are emails handled by Supabase; invitations compare `lower(trim(email))` the same way on both sides; domain join allows ASCII domains only | — |

## Also noted (outside the 20)
- The Edge Function `clock-out-reminders` accepts calls without a login (needed for the schedule). A call only sends
  reminders that are already due and never twice, so it's harmless; when the assistant adds more functions, the
  schedule will send a secret header checked with a constant-time compare.

## Owner to-do (dashboard, 5 minutes)
1. Supabase → Database → Extensions → turn **pg_graphql** off (the app doesn't use it). **Done 2026-12-06 (owner: already off).**
   Step-by-step for 1–3: `docs/runbooks/bot-protection.md` (3 is now built: Cloudflare Turnstile, off until keys are set).
2. Supabase → SQL Editor → paste all of `supabase/tests/security.sql` → Run (read-only). `ALL SECURITY AUDIT CHECKS PASSED` = fine.
3. Supabase → Authentication → Rate Limits: leave on; before selling, turn on CAPTCHA protection.

Re-run this audit before launch to other companies and after each big feature (assistant, phone app).
