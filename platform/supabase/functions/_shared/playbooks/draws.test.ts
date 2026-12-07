import { test } from "node:test";
import assert from "node:assert/strict";
import { drawCheck, paymentCheck, type Draw, type Received } from "./draws.ts";
import type { AcctBill, AcctPayment } from "./types.ts";

const rules = { payrollVendors: ["EAS Framing"], ownCompanyNames: ["Ultra Builders"], statementVendors: ["Builders First Source"], vendorAliases: [] as [string, string][] };
const L = (vendor: string, ref: string | null, amountCents: number, kind: Draw["lines"][number]["kind"] = "invoice") => ({ vendor, ref, amountCents, kind });
const d22: Draw = { project: "225 N Willow", label: "Draw 22", sentAt: "2026-11-02", lines: [L("Peak Plumbing", "1001", 100000)] };

test("draw check: missing since last draw, duplicates (same draw, earlier draw, other job), not allowed, wrong pay-app amount", () => {
  const d23: Draw = { project: "225 N Willow", label: "Draw 23", sentAt: "2026-12-01", lines: [
    L("Peak Plumbing", "1001", 100000),                 // already on Draw 22
    L("Silos", "200186-1", 50000), L("Silos", "200186-1", 50000), // twice
    L("Chavez Masonry", "Q-7", 8850000, "bid"),          // a bid
    L("EAS Framing", "W48", 1823750),                    // payroll crew
    L("San Juan", "Pay App #5", 1246600, "pay_app"),     // total due instead of current due
  ] };
  const other: Draw = { project: "306 N Willow", label: "Draw 25", sentAt: "2026-11-20", lines: [L("Silos", "200186-1", 50000)] };
  const received: Received[] = [
    { vendor: "Baja", ref: "INV089", amountCents: 49500, receivedAt: "2026-11-20", source: "email 11/20", kind: "invoice" },
    { vendor: "San Juan", ref: "App 5", amountCents: 820200, receivedAt: "2026-11-25", source: "email 11/25", kind: "pay_app" },
    { vendor: "Builders First Source", ref: "S1", amountCents: 999, receivedAt: "2026-11-25", source: "x", kind: "invoice" },
  ];
  const kinds = drawCheck(d23, { previous: [d22], otherJobs: [other], received, contract: null, rules }).map((i) => i.kind).sort();
  assert.deepEqual(kinds, ["duplicate", "duplicate", "duplicate_other_job", "duplicate_other_job", "missing", "not_allowed", "not_allowed", "wrong_amount"]);
});

test("draw check math: lines vs cover, fee % (discount accepted), retainage, total", () => {
  const d: Draw = { project: "225 N Willow", label: "Draw 23", sentAt: "2026-12-01", lines: [L("A", "1", 1000000), L("B", "2", 500000)],
    cover: { hardCostCents: 1500000, feeCents: 150000, retainageCents: 0, totalCents: 1650000 } };
  const issues = drawCheck(d, { previous: [], otherJobs: [], received: [], contract: { feePct: 12, retainagePct: null }, rules });
  assert.equal(issues.length, 1);
  assert.match(issues[0].text, /12% of \$15,000\.00 is \$1,800\.00/);
  const discounted = drawCheck({ ...d, cover: { ...d.cover!, feeNote: "Discounted" } }, { previous: [], otherJobs: [], received: [], contract: { feePct: 12, retainagePct: null }, rules });
  assert.equal(discounted.length, 0);
  const badTotal = drawCheck({ ...d, cover: { ...d.cover!, totalCents: 1700000 } }, { previous: [], otherJobs: [], received: [], contract: null, rules });
  assert.equal(badTotal[0].kind, "math");
});

const bill = (o: Partial<AcctBill>): AcctBill => ({ id: "b", vendor: "Peak Plumbing", ref: "1001", txnDate: "2026-10-20", dueDate: null, totalCents: 100000, balanceCents: 0, status: "paid", createdAt: "2026-10-21", updatedAt: "2026-11-05", ...o });
const pay = (o: Partial<AcctPayment>): AcctPayment => ({ id: "p", vendor: "Peak Plumbing", ref: "1656", date: "2026-12-02", amountCents: 100000, status: "applied", memo: null, appliedBillIds: ["b"], ...o });

test("payment check: paid (check #), online + its confirmation is ONE payment, check + confirmation is twice, hold, unpaid after N days", () => {
  const funded = { ...d22, fundedAt: "2026-11-30", lines: [L("Peak Plumbing", "1001", 100000), L("Aplin", "PA4", 300000, "pay_app"), L("Y&M", "262", 50000), L("Sun Glass", "58496", 70000)] };
  const r = paymentCheck(funded, {
    today: "2026-12-07", unpaidAfterDays: 3,
    bills: [bill({}), bill({ id: "b2", vendor: "Aplin", ref: "PA4", totalCents: 300000, balanceCents: 300000, status: "open" }),
      bill({ id: "b3", vendor: "Y&M", ref: "262", totalCents: 50000, balanceCents: 50000, status: "open" }),
      bill({ id: "b4", vendor: "Sun Glass", ref: "58496", totalCents: 70000 })],
    payments: [pay({}), pay({ id: "p4", vendor: "Sun Glass", ref: "Online", amountCents: 70000, appliedBillIds: ["b4"] })],
    confirmations: [{ id: "c", vendor: "Sun Glass", invoiceRef: "58496", amountCents: 70000, date: "2026-12-01", messageId: "<c>", folder: "inbox" }],
    holds: [{ vendor: "Aplin", ref: "PA4" }],
  });
  assert.deepEqual(r.lines.map((l) => l.bucket), ["paid", "on_hold", "unpaid", "paid"]);
  assert.match(r.lines[0].evidence, /check #1656/);
  const twice = paymentCheck(funded, { today: "2026-12-07", unpaidAfterDays: 3, bills: [bill({})], payments: [pay({})],
    confirmations: [{ id: "c", vendor: "Peak Plumbing", invoiceRef: "1001", amountCents: 100000, date: "2026-12-01", messageId: "<c>", folder: "trash" }], holds: [] });
  assert.equal(twice.lines[0].bucket, "paid_twice");
});

test("payment check waits N days after funding before calling a bill unpaid; unfunded draws aren't checked", () => {
  const funded = { ...d22, fundedAt: "2026-12-06" };
  const r = paymentCheck(funded, { today: "2026-12-07", unpaidAfterDays: 3, bills: [], payments: [], confirmations: [], holds: [] });
  assert.equal(r.lines[0].bucket, "waiting");
  assert.equal(paymentCheck(d22, { today: "2026-12-07", unpaidAfterDays: 3, bills: [], payments: [], confirmations: [], holds: [] }).lines.length, 0);
});
