// node scripts/ap-import.test.mjs — rules of the Unpaid Bills import (scripts/ap-import.mjs), on the MADE-UP sheet
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildDoc, parseSheet, same } from "./ap-import.mjs";

const html = readFileSync(new URL("./rehearsal/fake-ap-sheet.html", import.meta.url), "utf8");
const sheet = parseSheet(html);
const { doc, errors, warnings } = buildDoc(sheet, "v1", "2026-12-09T00:00:00Z");
assert.deepEqual(errors, [], "the made-up sheet is valid");
assert.equal(doc.bills.length, 8);
// totals: aging from the sheet's snapshot (2026-10-16), retainage never overdue
assert.equal(doc.totals.total, 9885.31);
assert.equal(doc.totals.overdue, 3084.8, "A-101 15d + Stmt 6d + hostile 46d + E-55 77d past; retainage and current excluded");
// unsafe links are dropped, never stored
const h = doc.bills.find((b) => b.id === "f006");
assert.equal(h.link, null); assert.equal(h.payLink, null);
assert.ok(warnings.some((w) => /f006.*link dropped/.test(w)));
// the markup form, its trigger and the PDF list stay with the sheet (Claude's run); not copied
assert.equal(doc.meta.markup, undefined); assert.equal(doc.meta.applyTrigger, undefined); assert.equal(doc.meta.pdfs, undefined);
assert.equal(doc.source.updated, "Updated 10/16/2026");
// unchanged sheet → no write (importedAt ignored)
assert.ok(same(doc, buildDoc(sheet, "v1", "2026-12-10T00:00:00Z").doc));
assert.ok(!same(doc, buildDoc({ ...sheet, bills: sheet.bills.slice(1) }, "v1").doc));
// refusals: unknown status, bad amount, duplicate id, EAS Framing (our payroll crew, never a bill), bad date
const bad = (patch) => buildDoc({ ...sheet, bills: [{ ...sheet.bills[0], ...patch }, ...sheet.bills.slice(1)] }).errors;
assert.ok(bad({ status: "maybe" }).length);
assert.ok(bad({ amount: "12" }).length);
assert.ok(bad({ amount: Infinity }).length);
assert.ok(bad({ id: "f002" }).length);
assert.ok(bad({ vendor: "EAS Framing LLC" }).length);
assert.ok(bad({ due: "10/01/2026" }).length);
assert.throws(() => parseSheet("<html>no data</html>"));
console.log("ap-import tests passed");
