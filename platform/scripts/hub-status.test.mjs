// node scripts/hub-status.test.mjs — the pure parts of scripts/hub-status.mjs (0052).
import assert from "node:assert/strict";
import { projectPath, normStatus, nextRecord } from "./hub-status.mjs";

assert.equal(projectPath("40-mt-wilson-bathroom"), "projects/40-mt-wilson-bathroom");
assert.equal(projectPath("projects/811-butcher-creek"), "projects/811-butcher-creek");
assert.equal(projectPath("projects/a/invoices/b"), null, "a sub-record is not a project");
assert.equal(projectPath("../x"), null);
assert.equal(projectPath(""), null);
assert.equal(normStatus("Closed"), "closed");
assert.equal(normStatus("on hold"), "on_hold");
assert.equal(normStatus("on-hold"), "on_hold");
assert.equal(normStatus("archived"), null);
const cur = { name: "40 Mt. Wilson Bathroom Remodel", address: "40 Mount Wilson Way", facts: { x: 1 } };
const n = nextRecord(cur, "closed", "2026-12-11T00:00:00Z");
assert.equal(n.was, "active", "no status reads as Active");
assert.deepEqual(n.data, { ...cur, status: "closed", updatedAt: "2026-12-11T00:00:00Z" }, "only status and updatedAt change");
assert.equal(nextRecord({ ...cur, status: "closed" }, "closed", "t"), null, "already closed: nothing to write");
assert.equal(nextRecord({ ...cur, status: "closed" }, "active", "t").was, "closed");
console.log("hub-status: all tests passed");
