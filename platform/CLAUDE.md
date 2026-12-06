# Instructions for Claude in `platform/` (the multi-company web app)

## Security & privacy (non-negotiable)
Read docs/SECURITY-PRIVACY-PLAYBOOK.md before touching data, auth, rules or storage.
Keep DATA-MAP.md current: every new field, table, bucket or third-party service gets a row
in the same PR. A PR that stores new personal data without a DATA-MAP row and a
failing-then-passing access test is not done.

## Working agreement
- Plan → owner OK → code. Schema changes need the owner's OK on the DATA-MAP rows first.
- Never store C3 data (tax IDs, SSNs, bank/routing numbers, insurance policy numbers, signatures) without an approved plan. The default is to keep it in QuickBooks or a payment processor and store only a status ("W-9 on file, expires …").
- The website uses only the anon key plus the user's session. The service-role key never goes in this code or the browser.
- New tables: enable RLS and add policies in the same migration, plus attack tests in `supabase/tests/`.
- Run `bash scripts/test-db.sh` before every commit that touches `supabase/`.

## Design and motion
- Follow docs/design/MOTION.md for any animation: use the motion tokens in globals.css, never one-off timings.
