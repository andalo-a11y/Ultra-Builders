Made-up Project Hub data for the nightly test copy (scripts/rehearsal/nightly.sh). The project id/name match
what the browser tests expect; every value is invented. Never put real company data here.

Files (2026-12-08): `fake-files/` holds small made-up JPG / PDF / DOCX files named `<32-hex id>.<ext>`, and every record type
in `fake-export/` points to one (photo thumbs, attachments). Both are written by `python3 scripts/rehearsal/fake-seed.py`.

Estimator (2026-12-09): `fake-costbook.html` is a made-up page in the Master Cost Book page's data shape (9 lines, one with bank-looking text and one without a price, to test that they are left out) and `fake-estimate.json` is a made-up estimate ("Rehearsal Estimate House (made up)"). Both are used only by `estimator.cjs`. Not real prices, vendors' prices or clients.
