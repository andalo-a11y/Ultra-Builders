# Plan: privacy-safe attachments (codex R5-05). PROPOSAL, needs the owner's OK

Status: written 2026-12-17. Nothing here is built. The owner must OK it before any code is written, as must any
storage or policy change (`platform/CLAUDE.md`, the security playbook).

## The problem
Two jobs copy files out of the admin@ mailbox into the Hub (bucket `hub-files`):
- the nightly supplier import, which attaches invoice PDFs and photos (`scripts/supplier-import.mjs`, the upload step);
- `scripts/hub-attach.mjs`, which attaches draws, plans and other documents.

Neither job looks inside the file. A supplier invoice, a draw or a receipt can carry **C3 data**, which the playbook
does not allow us to store without an approved plan:
- bank routing or account numbers (wire or ACH instructions);
- full card numbers;
- tax IDs, W-9s, SSNs;
- insurance policy numbers;
- signatures.

Example from 2026-12-17: the 122 Adams Way draw email had wire details. They were in the email body, not in the
attached PDFs, and they were not copied anywhere. But no check would have caught them if they had been inside a PDF.

## Proposal

### 1. Check every file before it is uploaded, on this machine only
No outside service ever sees the file.

**Type check.**
- Allowed types: PDF, JPEG, PNG, HEIC.
- Size limit: 25 MB.
- The real type must match the extension (magic bytes), as the website's upload check already does (DATA-MAP
  "Upload content check").
- PDFs with JavaScript, embedded files or encryption are refused.

**Text scan.** The text is pulled out locally (`pdftotext`; for images, any text layer). It is checked for:
- an ABA routing number (9 digits that pass the ABA checksum) near the words routing, ABA, ACH or wire;
- "account" or "acct" followed by 6–17 digits;
- IBAN or SWIFT/BIC codes;
- 13–19 digits that pass the Luhn check and are not masked (`XXXX1234` is fine);
- SSN patterns (`123-45-6789`);
- EIN patterns next to "EIN", "Tax ID" or "TIN";
- the words "W-9", "policy number" or "policy #".

**Image-only files** (a photographed receipt with no text) can't be checked locally. Owner decision A below.

### 2. Clean files are uploaded as today; others are held
- **Clean:** the file is uploaded as it is today.
- **Hit, or can't be checked** (under decision A): the file is **not uploaded**.
  - The invoice or draw record is still written, without that file.
  - The record gets a short note: "File held for review: it may contain bank or tax details (page 2). The original is
    in the admin@ email of <date>."
  - The run summary lists it.

**Quarantine stores nothing new.** It is a pointer only: message date, sender, attachment name. The original stays where
it already is, in the admin@ mailbox. We make no second copy, so nothing sensitive is duplicated.

### 3. A person reviews held files
A manager with the money permission opens the email, then does one of two things:
1. Uploads a **redacted** copy on the record with the normal upload button (the website's upload check applies).
2. Marks the record "file checked, OK to attach". The next run then attaches the original. The mark is stored as
   `fileReviewedBy` / `fileReviewedAt` on the record; this needs a new DATA-MAP row and the owner's OK.

The checker never deletes, changes or redacts a file by itself.

### 4. Keeping the originals
- **The source of truth is the email in admin@.** Hub copies are convenience copies for draws and the office.
- Taking a copy out of the Hub never touches the email.
- How long Hub copies are kept follows the project record. Owner decision C.

### 5. Who can see the files
- Supplier invoice and draw files are money files (`hub_files.money = true`). Only people with the money switch can
  open them.
- They are never shown to clients or subs: the share builder excludes invoices and draws.
- New attack tests in `supabase/tests/`, written to fail first:
  - a guest cannot open a supplier invoice file or a draw file;
  - a sub cannot;
  - staff without the money switch cannot;
  - a link to a held file does not exist.

### 6. Logs
Logs and run summaries never contain a detected number or any file text, only "routing number pattern, page 2".

### 7. Files already in the Hub (one-time, read-only)
- Run the same checker locally over the supplier invoice and draw files already in `hub-files`. That is 10 draw files
  added today plus the supplier invoices.
- Give the owner the list of hits.
- Nothing is deleted or replaced without the owner's OK (deleting is a protected action).

### 8. Tests
- Made-up PDFs and images with each pattern: each is held, and the record is written without the file.
- Masked card numbers and normal invoice numbers pass.
- A failed check stops that one file, not the run.
- The run summary has no numbers in it.
- The storage attack tests above.

## Owner decisions needed
- **A.** A photo with no text layer can't be checked locally. Choose one:
  - (1) hold it for review every time (safest, more clicks); or
  - (2) attach it for the suppliers you name (e.g. Timberline Ace counter receipts) and hold it for the rest.
- **B.** Who may mark a held file "OK to attach": managers with the money switch only, or you only?
- **C.** How long Hub copies of invoices and draws are kept: the life of the project record, or N years?
- **D.** OK to run the one-time read-only scan of the files already in the Hub, then decide on each hit?
- **E.** OK to add `fileReviewedBy` / `fileReviewedAt` (DATA-MAP row) and the storage attack tests?
