# Runbook: turn on the Estimator (cost book + estimates), import the cost book and Appel

Plan: `docs/plans/estimator.md`. Data: `DATA-MAP.md` §8v. Owner decisions 2026-12-09.

## 1. Database update (owner)
Run **one file** in the Supabase SQL editor of the live project, after taking a backup:

```
supabase/migrations/0030_estimator_costbook.sql
```

It adds the cost book, price history, estimates, lines, notes and settings tables with their access rules (money people only;
office/admin accept prices). It changes no existing data. Then deploy the site as usual.

### 1b. Cost book for all staff — `0036_costbook_all_staff.sql` (owner decision 2026-12-09; **run only after the owner OKs DATA-MAP §8v**)
```
supabase/migrations/0036_costbook_all_staff.sql
```
Lets every staff member (field crew without the money switch too) read the cost book: items, price history, unit
aliases. Estimates and the estimate defaults stay money-only; changing or accepting prices stays office/admin. Subs,
clients and other companies still see nothing. Changes no data. Until it runs, the site keeps working: field staff
without the switch simply have no Cost Book (no menu button, "no access" on the page). Check after running: sign in as a
field worker without the switch → the Hub menu shows **Cost Book**, which opens Unit Rates, Line Items, Vendors.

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
   Lines whose unit can't be read are stored as `UNK` (percent lines as `PCT`) and wait in **Review**; the page marks
   them "Check unit". A rerun never changes rows already stored (each line is stored once, by its content).
4. The page keeps the computed book one minute in the server's memory: a fresh import shows on `/hub/costbook` within a
   minute (sooner after any price change made on the site).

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
- `node scripts/rehearsal/estimator.cjs` and `node scripts/rehearsal/costbook.cjs` against a rehearsal stack (made-up
  data only; costbook.cjs builds a production-size made-up book with `scripts/rehearsal/fake-costbook-big.mjs`). Both
  are in `scripts/rehearsal/nightly.sh`.
