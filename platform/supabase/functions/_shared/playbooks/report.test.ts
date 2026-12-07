import { test } from "node:test";
import assert from "node:assert/strict";
import { everyBill, tieOut, unpaidReport } from "./report.ts";
import type { AcctBill, ListRow } from "./types.ts";

const R = (o: Partial<ListRow>): ListRow => ({ id: Math.random().toString(36), vendor: "Peak Plumbing", ref: "1001", invoiced: "2026-11-01", due: "2026-12-01", amountCents: 125000, status: "open", project: "225 N Willow", ...o });
const B = (o: Partial<AcctBill>): AcctBill => ({ id: Math.random().toString(36), vendor: "Peak Plumbing", ref: "1001", txnDate: "2026-11-01", dueDate: null, totalCents: 125000, balanceCents: 125000, status: "open", createdAt: "x", updatedAt: "x", ...o });
const rules = { statementVendors: ["Builders First Source"], payrollVendors: ["EAS Framing"], ownCompanyNames: ["Ultra Builders"], excludedVendors: [], vendorAliases: [] as [string, string][] };

test("unpaid report: by sub and by project, overdue from today, cents exact", () => {
  const r = unpaidReport([R({}), R({ ref: "1002", due: "2026-12-20", amountCents: 1 }), R({ vendor: "Ace", project: "306 N Willow", amountCents: 999 }), R({ status: "paid" })], "2026-12-07");
  assert.equal(r.totalCents, 126000);
  assert.equal(r.bySub[0].name, "Peak Plumbing"); assert.equal(r.bySub[0].overdueCents, 125000);
  assert.equal(r.bySub[0].rows[0].daysLate, 6);
  assert.deepEqual(r.byProject.map((g) => g.name), ["225 N Willow", "306 N Willow"]);
});

test("every-bill printout shows the check number or says no payment found", () => {
  const b1 = B({ id: "b1", status: "paid", balanceCents: 0 }), b2 = B({ id: "b2", ref: "1002", status: "paid", balanceCents: 0 }), b3 = B({ id: "b3", ref: "1003" });
  const lines = everyBill([b1, b2, b3], (id) => (id === "b1" ? [{ id: "p", vendor: "Peak Plumbing", ref: "1656", date: "2026-11-20", amountCents: 125000, status: "applied", memo: null, appliedBillIds: ["b1"], method: "check" }] : []), "2026-01-01");
  assert.deepEqual(lines.map((l) => l.paidBy), ["check #1656 2026-11-20", "marked paid — no payment found", "open"]);
});

test("weekly tie-out to the cent, statement and payroll vendors left out", () => {
  const ok = tieOut([R({}), R({ vendor: "Builders First Source", amountCents: 5 })], [B({}), B({ vendor: "EAS Framing", ref: "9" })], rules);
  assert.equal(ok.ok, true);
  const bad = tieOut([R({ amountCents: 125001 }), R({ ref: "2000" })], [B({}), B({ ref: "3000" })], rules);
  assert.equal(bad.ok, false); assert.equal(bad.amountDiffs.length, 1); assert.equal(bad.onlyInApp[0].ref, "2000"); assert.equal(bad.onlyInAcct[0].ref, "3000");
});
