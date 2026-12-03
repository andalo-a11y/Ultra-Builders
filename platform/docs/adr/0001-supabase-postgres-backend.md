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
