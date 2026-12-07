import { test } from "node:test";
import assert from "node:assert/strict";
import { compareRev, decidePlan, disciplineOf, type DocRecord, type ProjectRef, type TitleBlock } from "./plans.ts";

const projects: ProjectRef[] = [
  { id: "p225", name: "225 N Willow", aliases: ["Willows St"], addresses: ["225 N Willow St"], architectJobs: ["2417"] },
  { id: "p306", name: "306 N Willow", aliases: ["Peacock residence"], addresses: ["306 N Willow St"], architectJobs: [] },
  { id: "p110", name: "110 Cabin", aliases: ["110 Lawson Overlook", "Lawson Overlook ADU"], addresses: ["110 Lawson Overlook"], architectJobs: [] },
];
const tb = (o: Partial<TitleBlock>): TitleBlock => ({ fileSha256: "h1", fileName: "A-Set.pdf", sizeBytes: 5e6, receivedAt: "2026-12-05", from: "arch@studio.test",
  project: "225 N Willow Residence", address: null, architectJob: null, discipline: "Architectural", setName: "Construction Documents", rev: "C", date: "2026-12-01",
  sheets: ["A1.0", "A2.1"], kind: "full_set", ...o });
const doc = (o: Partial<DocRecord>): DocRecord => ({ id: "d1", projectId: "p225", title: "Architectural — Rev B", discipline: "Architectural", rev: "B", date: "2026-10-01", status: "current", fileSha256: "old", ...o });
const opts = { maxStoreBytes: 50 * 1048576 };

test("revisions compare: letters, numbers, date-coded, REV prefix; unknown → null", () => {
  assert.ok(compareRev("C", "B")! > 0);
  assert.ok(compareRev("10", "2")! > 0);
  assert.ok(compareRev("250603", "250317")! > 0);
  assert.ok(compareRev("REV2", "rev 1")! > 0);
  assert.equal(compareRev("IFC", "Permit"), null);
});

test("disciplines from the label or the sheet numbers", () => {
  assert.equal(disciplineOf({ discipline: "MECH", sheets: [] }), "Mechanical");
  assert.equal(disciplineOf({ discipline: null, sheets: ["S2.0"] }), "Structural");
  assert.equal(disciplineOf({ discipline: null, sheets: [] }), "General");
});

test("new revision of a full set → add + supersede the older current set", () => {
  const d = decidePlan(tb({}), projects, [doc({})], opts);
  assert.equal(d.action, "add");
  assert.deepEqual(d.action === "add" && d.supersedes, ["d1"]);
});

test("same file re-sent → nothing", () => {
  assert.deepEqual(decidePlan(tb({ fileSha256: "old" }), projects, [doc({})], opts), { action: "resend", docId: "d1" });
});

test("older revision arriving late → flagged, not added as current", () => {
  assert.equal(decidePlan(tb({ rev: "A", date: "2026-09-01" }), projects, [doc({})], opts).action, "older_revision");
});

test("partial set or revision letter never supersedes the full set", () => {
  const d = decidePlan(tb({ kind: "partial", rev: "C" }), projects, [doc({})], opts);
  assert.ok(d.action === "add" && d.supersedes.length === 0);
});

test("project matching: architect job #, address, alias; unknown or ambiguous → ask", () => {
  assert.equal((decidePlan(tb({ project: null, architectJob: "2417" }), projects, [], opts) as { projectId: string }).projectId, "p225");
  assert.equal((decidePlan(tb({ project: "Lawson Overlook ADU" }), projects, [], opts) as { projectId: string }).projectId, "p110");
  assert.equal(decidePlan(tb({ project: "N Willow" }), projects, [], opts).action, "which_project");
  assert.equal(decidePlan(tb({ project: "Elk Meadows" }), projects, [], opts).action, "which_project");
});

test("over the upload limit → link only", () => {
  assert.equal(decidePlan(tb({ sizeBytes: 60 * 1048576 }), projects, [], opts).action, "link_only");
});
