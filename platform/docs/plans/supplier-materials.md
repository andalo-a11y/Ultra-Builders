# Supplier materials: one row per job per supplier (owner request 2026-12-09)

Status: **built and rehearsed; the production import waits for the owner's OK on the dry-run report.**
No schema change (records live in the existing `hub_docs` collections). DATA-MAP §8ab rows: **awaiting owner OK**.

## What the owner asked for
- For the material suppliers (Builders FirstSource, Ace Hardware, Fuel Express, Bruin Waste Management = "T S Landfill",
  Viking Rentals = "Viking Rental", England Fence) show **one row per job per supplier** with what is still owed and
  "N invoices". Tapping the row lists every invoice (date, #, amount, **Open** shows the invoice in place). Works on an
  iPhone (390 px), English and Spanish.
- Builders FirstSource: what is owed comes from the **newest monthly statement**. The others: the sum of their **unpaid
  QuickBooks bills**.
- Three places: All Projects → Invoices, a project's Invoices tab, and Unpaid Bills (A/P). The A/P line
  "Builders FirstSource — multiple projects (monthly statement)" is replaced by one line per job.
- Every invoice is its own record on its project, with its file, so a draw lists each invoice and the backup PDF holds
  every page of it.
- Job mapping follows the owner's table (`scripts/supplier-jobs.json`, kept out of git; shape in
  `scripts/supplier-jobs.example.json`).
- EAS Framing is unchanged: Ultra payroll, never a sub and never an A/P bill; its invoices are billed on draws as labor.

## Data
**Invoice records** (existing `projects/<id>/invoices/<id>` collection; id `sup-<supplier-slug>-<invoice #>`): the usual
fields (`vendor`, `invoiceNo`, `invoiceDate`, `amount`, `dueDate`/`dueOverride`, `paidAmount`/`paidDate`, `notes`,
`attachments`), plus:

| Field | Meaning |
|---|---|
| `supplierGroup` | Supplier name the row groups under ("Builders FirstSource") |
| `rollup: true` | Show it inside the supplier row, not as its own line |
| `supplierSource` | Where it came from: `{kind:"statement", statement, job, so}` or `{kind:"quickbooks", billId, vendor}` |
| `supplierHash` | Hash of the import-owned fields at the last import; if a person changed the record, the import leaves it alone |
| `apOn` / `apAmount` / `apDue` (or `apOff`) | What is still owed per the statement or QuickBooks (old statement credits: `apOff`, listed for the owner) |

**Files**: the invoice picture (PNG cut from the statement PDF) or the QuickBooks/Gmail PDF, uploaded to the existing
`hub-files` bucket as an attachment of kind `invoice`.

**Unpaid Bills roll-up** `ops/supplierbills` (ops record, money): `{asOf, suppliers, rows:[{supplier, project,
projectId, other, owed, n, items:[{id, path, no, date, due, amount, owed, file, fileType}]}], source, importedAt}`.
The A/P route merges it into the sheet's bills (`mergeSupplierBills` in `src/hub/bills.ts`): the sheet's statement
line for those suppliers is dropped and one line per job with its items is added.

## Screens
- `src/hub/invoicelist.ts` (All Projects Invoices and the project Invoices tab): invoices with `supplierGroup` +
  `rollup` collapse into one row per project per supplier (owed, "N invoices", newest date). Tap → the invoice list;
  the invoice # opens the record as before; **Open** shows a picture inline (an `<img>` from `/_blob/…`), a PDF opens in
  a new tab (the CSP does not allow a PDF in a frame). "No file yet" when there is none.
- `src/hub/bills.ts` (Unpaid Bills): same roll-up for the `items` rows; search finds a row by any of its invoice #s.
- Strings: `hub.inv.roll.*`, `hub.ap.roll.*` in `src/lib/i18n/en.ts` / `es.ts`.

## Draws
`src/hub/drawdraft-core.ts`: a supplier invoice (`supplierGroup` set) is never left off as an old statement line, so
each invoice is its own draw line. `invoiceFiles(i)` returns every `invoice` file of the record (never payment or
lien-waiver files); `src/hub/drawdraft.ts` puts all of their pages in the supporting-invoices PDF.

## Import (`scripts/supplier-import.mjs`)
Dry run by default; writes a report and a preview. Reads only local files: the statement (`pdftotext -layout`), the
invoice pictures (`pdfimages`), and a read-only QuickBooks export of unpaid bills. Statement items due on or before
`--paid-through` are recorded as paid on `--paid-on` (the statement's 1–30 bucket was paid). Reconciles per job, the
statement total and the aging buckets. `--apply` writes through the sync RPCs (version-checked, never deletes, keeps
records a person edited) and refuses production unless `SUPPLIER_IMPORT_OWNER_OK=yes`.

## Tests
`scripts/supplier-import.test.mjs`, `scripts/drawdraft.test.mjs` (supplier block), rehearsal
`scripts/rehearsal/supplier-materials.cjs` (import twice, both Invoices lists, Unpaid Bills, money totals, 390 px,
draw draft + backup PDF pages). All fixtures are made up.

## Questions for the owner (from the dry run)
1. MISC statement invoices: which job each belongs to (ship-to addresses are in the report).
2. Two statement job names that may be one project (see the report).
3. One address with two Hub projects: which one (see the report).
4. The old statement credits (31–90 days): take any off a job?
5. Ace Hardware's overdue QuickBooks bills: really still unpaid, or already paid on the statement?
6. Personal and shop items: keep under Other jobs?
7. The statement header shows the supplier's former name; OK to treat it as Builders FirstSource?
8. Download the QuickBooks/Gmail invoice files before applying (many open bills have no file yet)?
