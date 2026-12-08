# Runbook: turn on the Estimator (cost book + estimates), import the cost book and Appel

Plan: `docs/plans/estimator.md`. Data: `DATA-MAP.md` §8s. Owner decisions 2026-12-09.

## 1. Database update (owner)
Run **one file** in the Supabase SQL editor of the live project, after taking a backup:

```
supabase/migrations/0030_estimator_costbook.sql
```

It adds the cost book, price history, estimates, lines, notes and settings tables with their access rules (money people only;
office/admin accept prices). It changes no existing data. Then deploy the site as usual.

## 2. Cost book import (read-only on the artifact)
1. Open the **Master Cost Book** artifact and save the page as HTML (File → Save Page As, "HTML only") to a private folder
   outside git, e.g. `docs/plans/estimator-sources/private/costbook.html` (git-ignored).
2. Optional: company facts for the exports in a JSON file (`--brand`), e.g. name, office, phone, email, mailing address
   (P.O. Box 1084), payment terms, team. Without it the defaults from Settings are used.
3. Dry run first, then the real run (needs the Hub sync key in the environment: `SUPABASE_URL`,
   `SUPABASE_PUBLISHABLE_KEY`, `HUB_SYNC_TOKEN`):
   ```
   node scripts/costbook-import.mjs docs/plans/estimator-sources/private/costbook.html --brand brand.json --dry-run
   node scripts/costbook-import.mjs docs/plans/estimator-sources/private/costbook.html --brand brand.json
   ```
   It prints `COSTBOOK IMPORT OK` with items created, prices added, already there and skipped rows. Safe to rerun.
   Skipped rows (they looked like card/bank numbers, or had no price) are listed: check them by hand.

## 3. Appel estimate import
```
python3 scripts/estimate-extract.py "<Appel REV workbook>.xlsx" docs/plans/estimator-sources/private/appel-estimate.json
node scripts/estimate-import.mjs docs/plans/estimator-sources/private/appel-estimate.json --dry-run
node scripts/estimate-import.mjs docs/plans/estimator-sources/private/appel-estimate.json
```
Creates the project `appel-telluride-residence` only if missing, then its estimate. Prints `ESTIMATE IMPORT OK` with the
direct cost; compare it with the workbook's direct cost before using the estimate.

## 4. After import (office/admin)
- Cost book → Settings: check fee 15 %, contingency 12 %, escalation, benchmarks "anonymous", company facts.
- Each new estimate starts with tax 0 %: enter the local rate (**Needs input**).
- Review the exports before anything goes out. The **full workbook** holds our vendor prices: internal only.

## Testing (developers)
- `bash scripts/test-db.sh` (includes `supabase/tests/estimator.sql`).
- `node scripts/rehearsal/estimator.cjs` against a rehearsal stack (`REHEARSAL_STACK=7`, made-up data only).
