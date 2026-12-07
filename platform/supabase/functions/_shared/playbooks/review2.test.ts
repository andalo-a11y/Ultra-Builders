// Regression tests for the second adversarial review (2026-12-07): plans, draws, calendar, photos, Dropbox.
import { test } from "node:test";
import assert from "node:assert/strict";
import { compareRev, decidePlan, disciplineOf, type DocRecord, type ProjectRef, type TitleBlock } from "./plans.ts";
import { drawCheck, paymentCheck, type Draw } from "./draws.ts";
import { applyInspectionFact, normalizeGoogleEvent, normalizeGraphEvent, type Inspection } from "../connectors/calendar/calendar.ts";
import { parsePhotoPath } from "../connectors/files/photos.ts";
import { applyPage, hasTraversal, normalizeDropbox } from "../connectors/files/dropbox.ts";
import type { FileMeta } from "../connectors/files/types.ts";

const projects: ProjectRef[] = [
  { id: "p8", name: "8 Main", aliases: ["Oak"], addresses: ["8 Main St"], architectJobs: [] },
  { id: "p225", name: "225 N Willow", aliases: [], addresses: ["225 N Willow St"], architectJobs: [] },
];
const tb = (o: Partial<TitleBlock>): TitleBlock => ({ fileSha256: "new", fileName: "set.pdf", sizeBytes: 1e6, receivedAt: "2026-12-05", from: "a@b.test", project: "225 N Willow",
  address: null, architectJob: null, discipline: "Architectural", setName: null, rev: "C", date: "2026-12-01", sheets: [], kind: "full_set", ...o });
const doc = (o: Partial<DocRecord>): DocRecord => ({ id: "cur", projectId: "p225", title: "Architectural — Rev C", discipline: "Architectural", rev: "C", date: "2026-10-01", status: "current", fileSha256: "old", ...o });
const opts = { maxStoreBytes: 50 * 1048576 };

test("don't swap peaks: a late 'REV. B' never supersedes current Rev C; unlike schemes ask", () => {
  assert.equal(decidePlan(tb({ rev: "REV. B", date: "2026-11-01" }), projects, [doc({})], opts).action, "older_revision");
  assert.ok(compareRev("R2", "R1")! > 0); assert.ok(compareRev("2A", "2")! > 0); assert.ok(compareRev("Rev #10", "rev 9")! > 0);
  assert.equal(compareRev("C", "3"), null); assert.equal(compareRev("Rev 0", "A"), null);
  assert.equal(decidePlan(tb({ rev: "3" }), projects, [doc({})], opts).action, "ask_revision");
});

test("same rev, different file → ask; bad date and no rev → ask, never 'older'", () => {
  assert.equal(decidePlan(tb({ rev: "C" }), projects, [doc({})], opts).action, "ask_revision");
  assert.equal(decidePlan(tb({ rev: null, date: "2026-02-30" }), projects, [doc({ rev: "" })], opts).action, "ask_revision");
});

test("disciplines are exact words: Specs, Lighting, Acoustical, Survey", () => {
  assert.equal(disciplineOf({ discipline: "Specs", sheets: [] }), "Specs");
  assert.equal(disciplineOf({ discipline: "Specifications", sheets: [] }), "Specs");
  assert.equal(disciplineOf({ discipline: "Lighting", sheets: [] }), "Electrical");
  assert.equal(disciplineOf({ discipline: "Acoustical", sheets: [] }), "General");
  assert.equal(disciplineOf({ discipline: "Survey", sheets: [] }), "Survey");
  const d = decidePlan(tb({ discipline: "Specs", kind: "spec_book", rev: null }), projects, [doc({ discipline: "Structural", rev: "" })], opts);
  assert.ok(d.action === "add" && d.supersedes.length === 0 && d.discipline === "Specs");
});

test("addresses need the whole address; names are whole words", () => {
  assert.equal(decidePlan(tb({ project: null, address: "308 Main St" }), projects, [], opts).action, "which_project");
  assert.equal(decidePlan(tb({ project: null, address: "Main St" }), projects, [], opts).action, "which_project");
  assert.equal(decidePlan(tb({ project: "Oakwood Estates Lot 4" }), projects, [], opts).action, "which_project");
  assert.equal((decidePlan(tb({ project: null, address: "8 Main St" }), projects, [], opts) as { projectId: string }).projectId, "p8");
});

const draw = (o: Partial<Draw>): Draw => ({ project: "225 N Willow", label: "Draw 23", sentAt: "2026-12-01", lines: [], ...o });
const rules = { payrollVendors: ["EAS Framing"], ownCompanyNames: ["Ultra Builders"], statementVendors: [], vendorAliases: [] as [string, string][] };

test("draws: payroll labor isn't flagged; a revised draw isn't 'already billed'", () => {
  const issues = drawCheck(draw({ lines: [{ vendor: "EAS Framing", ref: null, amountCents: 500000, kind: "labor" }, { vendor: "Peak", ref: "1", amountCents: 100, kind: "invoice" }] }),
    { previous: [draw({ label: "Draw 23 (revised)", lines: [{ vendor: "Peak", ref: "1", amountCents: 100, kind: "invoice" }] })], otherJobs: [], received: [], contract: null, rules });
  assert.deepEqual(issues, []);
});

test("payment check: ACH + confirmation is one payment; no-ref line matches by amount; payroll is its own bucket", () => {
  const bill = { id: "b", vendor: "Peak", ref: "1", txnDate: "2026-11-20", dueDate: null, totalCents: 100, balanceCents: 0, status: "paid" as const, createdAt: "x", updatedAt: "x" };
  const pc = paymentCheck(draw({ fundedAt: "2026-12-03", lines: [{ vendor: "Peak", ref: "1", amountCents: 100, kind: "invoice" }, { vendor: "Peak", ref: null, amountCents: 777, kind: "invoice" }, { vendor: "EAS Framing", ref: "9", amountCents: 5, kind: "invoice" }] }),
    { today: "2026-12-07", bills: [bill, { ...bill, id: "b2", ref: "2", totalCents: 777 }], holds: [], unpaidAfterDays: 3, rules,
      payments: [{ id: "p", vendor: "Peak", ref: null, date: "2026-12-04", amountCents: 100, status: "applied", memo: null, appliedBillIds: ["b"], method: "ach" }],
      confirmations: [{ id: "c", vendor: "Peak", invoiceRef: "1", amountCents: 100, date: "2026-12-04", messageId: "m", folder: "inbox" }] });
  assert.deepEqual(pc.lines.map((l) => l.bucket), ["paid", "paid", "payroll"]);
  assert.match(pc.lines[1].evidence, /matched by amount/);
});

test("calendar: exact thread ids, date first; named-zone wall times refused; null JSON safe", () => {
  const known: Inspection[] = [
    { key: "a", projectId: "p", type: "Framing", stage: "scheduled", date: "2026-12-01", history: [{ stage: "scheduled", date: "2026-12-01", source: "s", at: "x", threadId: "1234" }] },
    { key: "b", projectId: "p", type: "Framing", stage: "scheduled", date: "2026-12-20", history: [] }];
  const a = applyInspectionFact(known, { projectId: "p", type: "Framing", stage: "passed", date: "2026-12-20", source: "x", threadId: "123", at: "y" });
  assert.ok(a.kind === "update" && a.key === "b");
  assert.equal(normalizeGraphEvent({ id: "o", start: { dateTime: "2026-12-09T09:00:00.0000000", timeZone: "Eastern Standard Time" } }, false), null);
  assert.equal(normalizeGoogleEvent(null as never, false), null); assert.equal(normalizeDropbox(null as never), null);
});

test("photos: day folder must agree with its month folder (swaps accepted); odd roots and '..' refused", () => {
  assert.equal(parsePhotoPath("/R/Job/December 2026/07 - 12 - 26/a.jpg", "/R")?.date, "2026-12-07");
  assert.equal(parsePhotoPath("/R/Job/December 2026/12 - 07 - 25/a.jpg", "/R"), null);
  assert.equal(parsePhotoPath("/R/Job/December 2026/11 - 07 - 26/a.jpg", "/R"), null);
  assert.equal(parsePhotoPath("/İPhotos/225 N Willow/December 2026/12 - 01 - 26/a.jpg", "/İPhotos")?.job, "225 N Willow");
  assert.equal(parsePhotoPath("/R/../December 2026/12 - 01 - 26/a.jpg", "/R"), null);
});

test("Dropbox: bidi/C1/backslash/fullwidth-dot names refused; id-less then id'd file kept once", () => {
  for (const p of ["/a/a‮gpj.exe", "/a/x\u0085y", "/a\\b", "/a/．．/b", "/a/․․/b", "/a/.. /b"]) assert.ok(hasTraversal(p), JSON.stringify(p));
  assert.ok(!hasTraversal("/Jobs/225 N Willow/IMG_1.jpg"));
  const f = (id: string): FileMeta => ({ id, name: "x.jpg", path: "/R/x.jpg", kind: "file", sizeBytes: 1, modifiedAt: null, contentHash: null, rev: null });
  assert.equal(applyPage(applyPage(new Map(), { entries: [f("path:/r/x.jpg")] }), { entries: [f("id:1")] }).size, 1);
});
