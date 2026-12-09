# Supplier materials: one row per job per supplier (owner request 2026-12-09)

Status: **approved by the owner 2026-12-09 (DATA-MAP rows and the production import).**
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
statement total and the aging buckets. Optional: `--invoices` (invoices emailed after the statement: new, unpaid, each
with its page), `--files` (a file per QuickBooks bill), `--hub` (read-only Hub draws: marks next-draw invoices). `--apply` writes through the sync RPCs (version-checked, never deletes, keeps
records a person edited) and refuses production unless `SUPPLIER_IMPORT_OWNER_OK=yes`.

## Tests
`scripts/supplier-import.test.mjs`, `scripts/drawdraft.test.mjs` (supplier block), rehearsal
`scripts/rehearsal/supplier-materials.cjs` (import twice, both Invoices lists, Unpaid Bills, money totals, 390 px,
draw draft + backup PDF pages). All fixtures are made up.

## "Ignore anything past 60 days" (owner 2026-12-09)
A supplier invoice dated more than 60 days before today (rolling: `ignoreBefore(today)`) with **nothing still owed** is
ignored: the import flags the record `supplierIgnored: true` with a reason and the date it was first set (never
deleted; the flag comes off if the rule no longer applies), the Invoices lists (All Projects and the project tab) leave it
out of rows, totals and "N invoices" and say "N older invoices hidden (over 60 days)" on the open supplier line, and
the draw draft never takes it (`r.supOld`). The lists and the draft apply the same rolling rule themselves, so they
behave the same before a re-import. Money still owed is never hidden, whatever its age: those invoices stay shown and
counted and the report lists them for the owner. Unpaid Bills lists only invoices with money owed, so nothing there is
hidden. `--apply --only-flags` writes only the flag. Invoices within 60 days dated before the last sent draw keep the
billing status the import set.

## Owner answers (2026-12-09), now in the job table and the import
0. Draw-day rule: an invoice dated ON the day of a project's last sent draw was not on that draw; it goes on the next
   one (next draw = dated on or after the last sent draw's day). Invoices dated before it were billed: the import sets
   `billStatus` from the sent draw that covered each one (funded = Billed and Funded, submitted = Billed and Not
   Funded), so the draw draft leaves them off; the draft treats a supplier invoice dated on the draw day as new. An
   invoice already in the Hub on the same project (`--existing`, read-only list) is not written again.
1. MISC statement invoices: all go to one Other jobs place (job table `other`).
2. The two statement job names are one Hub project (job table).
3. The address goes on the Deck project (job table).
4. Old statement credits stay left out of what is owed (`creditsNote`).
5. Ace Hardware bills dated through September are already paid, though QuickBooks still shows them open: supplier
   `paidThrough` + `paidNote` mark them paid (still owed $0, no payment date invented; the records stay for history
   and draws). QuickBooks is not changed; the owner marks them there.
6. Personal and shop items stay under Other jobs; a supplier with `other` (fuel) goes to one place, "All jobs (fuel)".
7. Shown as Builders FirstSource everywhere (vendor name comes from the supplier group, never the statement header).
8. Only invoices for each project's **next draw** need their file: dated after the project's last draw that went out
   (status submitted/sent/funded, its requested date), read-only from the Hub (`--hub`). Their copies come from the
   supplier's invoice emails (read-only download; `--invoices` for invoices newer than the statement, `--files` for
   QuickBooks bills). The report lists next-draw invoices, how many have a file, and the ones missing.
