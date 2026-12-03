# ADR-0001: Supabase (Postgres) as the backend

- **Status:** Accepted (built 2026-12-03, recorded the same day)
- **Decider:** Andalo (owner)

## Context
The app is construction project management for several companies at once. Its data is relational: companies → projects → items → costs, comments and files, plus change orders and, later, invoices. It needs reports and totals, and each company's data must be invisible to every other company.

The owner's previous app (ROAMR) used Firebase. Its security standard is recorded in `docs/SECURITY-PRIVACY-PLAYBOOK.md`.

## Decision
Use Supabase:
- **Postgres** for data, with Row-Level Security (RLS) as the company wall;
- **Supabase Auth** for one-time email codes and links;
- **Supabase Storage**, a private bucket, for files.

The website (Next.js on Netlify) talks to it with the public anon key plus the signed-in user's session only.

## Why
- **Relational data:** joins, foreign keys, transactions and SQL reporting. Firebase would need Cloud Functions for totals and BigQuery for reports. The playbook (Part 3) rates Supabase stronger for this.
- **The wall lives in one place.** RLS policies on every table plus `security definer` helpers in a `private` schema, checked by SQL attack tests.
- **No custom server needed for authorization.**

## Consequences and rules
- **RLS must be enabled on every table,** in the same migration that creates it. `supabase/tests/walls.sql` fails if any public table lacks RLS or policies.
- **The service-role key is never used by the website.**
- **The owner is learning Supabase.** It's new to them (ROAMR used Firebase), so the go-live steps in `README.md` are written out click by click.
- **Testing:** local tests currently run on plain Postgres with a small stand-in for Supabase's auth schema (`supabase/tests/shim.sql`). Tests against the real Supabase stack (`supabase start`, which needs Docker) are still to do. Until then, Storage policies and real sign-in are untested.
- **C3 data** (tax IDs, bank details), if ever stored, would use Supabase Vault / pgsodium field encryption. Default: don't store it.

## Update 2026-12-03: sign-in method
- **Decision (owner):** email + password, joining by invite link. "Confirm email" is turned off in Supabase, so the app needs no email sender to start. This replaces the one-time email codes, which needed a custom email sender (Resend + DNS records), more setup than the owner wanted for an employees-and-subs rollout.
- **Why it's still private:** an account by itself can read nothing. Every table's rules require company membership or a project guest record, and those are created only by `accept_invitation()`. That function checks that the account's email matches the email the invite was made for.
- **Accepted risks:**
  - *Unverified emails.* Someone could create an account using another person's email address. They still can't see anything without that person's invite link. So **invite links must be sent only to the invitee** (by text or direct email). They work once and expire in 14 days.
  - *Passwords can be guessed or reused.* Minimum 10 characters, enforced in the app and in Supabase's settings. Supabase rate-limits sign-in attempts. Leaked-password checking needs a paid Supabase plan.
  - *No self-service password reset* until an email sender is connected. The owner sets a temporary password from the Supabase SQL Editor (see README, go-live step 5), and the person changes it under **Me**.
- **Revisit when:** clients are invited, or the app is sold to other companies. Add an email sender then, turn "Confirm email" back on, and add password reset.

## Update 2026-12-03: Google sign-in
- **Decision (owner):** offer "Continue with Google" next to email + password. It's turned on with `NEXT_PUBLIC_AUTH_PROVIDERS=google`, only after Google is configured in Supabase. Apple was considered and **dropped**, because it needs a $99/year developer account and a secret that expires every 6 months.
- **Effect on privacy:** none to the walls. Google only proves who you are; access still comes only from accepted invites. Google gives a verified email, which is stronger than an unverified password sign-up.
- **Known issues:**
  - The invite is matched by email. Someone invited at a work email who signs in with a personal Google account won't match.
  - **Account-linking check (go-live step 5b):** we must confirm that a password account pre-registered with someone's email can't keep access after that person signs in with Google. This has to be tested on the real Supabase project.

## Update 2026-12-03: Google sign-in is employees only
- **Decision (owner):** the Google app is set to **Internal** in Google Workspace, so only @ultrabuildersllc.com accounts can use "Continue with Google". Subcontractors, clients and anyone else use email + password.
- **Why:** no Google publishing/review, no 100-user cap, and no outside Google account can use the button at all.
- **Screen:** the sign-in page shows a highlighted "Ultra Builders employees only" box for Google and a separate "Subcontractors, clients and everyone else" section for email + password. The Google account picker is limited to the company domain (`hd` hint; Google's Internal setting is what actually enforces it).
- **If another company ever uses the app:** this button would need to become per-company; revisit then.

## Update 2026-12-03: Project Hub (copy of the Projects artifact)
- **Decision (owner):** all Ultra Builders employees use the existing "Ultra Builders Projects" artifact, unchanged, inside the website ("absolutely everything transferred over in the exact format"). The artifact stays the master; its database and files are copied here every night.
- **How:** the artifact's page is copied into the site as-is (`src/hub/page.ts`). A small stand-in for the artifact runtime (`src/hub/shim.ts`) feeds it from this site's copy (`hub_docs`, `hub_files`, bucket `hub-files`) through `/api/hub/read` and `/_blob/<id>`. The page runs under the site's CSP with a nonce. Saving is refused (read-only) because the artifact is the master.
- **Access:** staff only; money records and their files for owner/admin/office only; field staff get project records without budget/loan fields. Guests never.
- **Nightly copy:** `scripts/hub-sync.mjs`, authenticated by a per-company sync key in the `x-hub-sync-token` header (stored only as a hash; the key lives as an environment network secret). Only the copy can write; it can't touch another company, and an empty run can't wipe the copy.
- **Accepted exception:** loan numbers and payment-proof images are copied (owner choice), see DATA-MAP section 8.
- **Later:** make the website the master (the evening task writes here directly, editing turned on), then retire the artifact.

## Product direction: the Project Hub is the product (owner, 2026-12-03)
The Projects app's layout, dashboard, design and every feature (photos, punch, invoices,
draws, change orders, documents, closeout…) is the product every company gets. A new company
sees the same hub, empty, and fills it in or connects its own tools later. Priority now:
get Ultra Builders' own version right first; selling it comes later.

What this means for later work (not started):
- The website becomes the master (hub writes go to the database with the same RLS walls),
  instead of a nightly copy from the artifact.
- Remove Ultra-specific text from the hub page: the "UB" badge and "Ultra Builders, LLC" title,
  "Ultra Builders · All Projects", and the built-in people list (Nick, Nicole, Ricky). These
  come from each company's own settings and team instead.
- A new company's hub opens on a blank, working page (today it shows "not set up yet").
- Integrations (QuickBooks, Dropbox, Gmail…) are per-company connections, added later.

## Update 2026-12-03: the website is the main record for the Project Hub

At switch-over (`hub_sync_go_live`) the nightly full copy is locked out and the website becomes the
main record. Staff save through `hub_write` (version-checked, history kept 1 year, field staff limited
to punch/calendar/photos/documents). Claude keeps the artifact matched with a two-way sync that copies
only changes since the last run, uses version checks on both sides, and turns any conflict into a
"Needs your call" item instead of overwriting.
