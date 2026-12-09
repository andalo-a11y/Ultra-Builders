// node --no-warnings --experimental-strip-types src/lib/estimator/book.test.mjs — the Cost Book's numbers (made-up rows).
import assert from "node:assert/strict";
import { computeBook, median, sliced } from "./book.ts";

const it = (id, name, unit, extra = {}) => ({ id, name, unit, div: "06", category: "Lumber", quote_only: false, retired: false, ...extra });
let n = 0;
const ob = (item_id, on, cost, extra = {}) => ({ id: `o${n++}`, item_id, source_kind: "invoice", vendor: "Vendor A", own_crew: false, project_label: "Job 1",
  observed_on: on, description: "line", qty: 2, unit: null, unit_cost: cost, line_total: cost * 2, tax_rate: 0.029, match_note: null, ...extra });

assert.equal(median([3, 1, 2]), 2);
assert.equal(median([4, 1, 2, 3]), 2.5);

const items = [it("a", "2x6 SPF", "EA"), it("b", "2x6 SPF", "LF"), it("c", "Primer", "UNK"), it("d", "Old thing", "EA", { retired: true }), it("e", "Quote only", "LS"), it("f", "Fence", "LF")];
const obs = [
  ob("a", "2024-03-01", 5), ob("a", "2025-06-01", 6), ob("a", "2026-06-01", 7.5, { vendor: "Vendor B", project_label: "Job 2" }), ob("a", "2026-01-15", 8),
  ob("b", "2026-02-01", 0.5), ob("c", "2026-02-01", 30), ob("d", "2026-02-01", 1),
  ob("e", "2026-03-01", 1000, { source_kind: "quote" }), ob("f", "2000-01-01", 0.55, { source_kind: "legacy", vendor: "Fence Co" }),
  ob("a", "2026-05-01", 9, { source_kind: "credit", vendor: "EAS Framing", own_crew: true, line_total: -18 }),
];
const settings = { labor_rates: [{ r: "x" }, { r: "y" }], sources: [{ dup: 2 }, { dup: 3 }, { f: "no dup" }] };
const b = computeBook(items, obs, settings, "2026-12-09");
const r = (id) => b.rates.find((x) => x.id === id);

// unit rates: low / median / high / latest, one row per item (name + unit), retired items left out
assert.equal(b.rates.length, 5);
assert.equal(r("d"), undefined);
assert.deepEqual([r("a").n, r("a").lo, r("a").md, r("a").hi, r("a").la, r("a").dt], [5, 5, 7.5, 9, 7.5, "2026-06-01"]);
// trend: last 12 months (2026-01-15, 2026-05-01, 2026-06-01 → median 8) vs the 12 before (2025-06-01 → 6): +33 %
assert.equal(r("a").tr, 0.3333);
// price graph: median per year and the change first year → latest year (2024: 5 → 2026: 8 = +60 %)
assert.deepEqual(r("a").y, [[2024, 5], [2025, 6], [2026, 8]]);
assert.equal(r("a").up, 0.6);
assert.equal(r("b").tr, null);
assert.equal(r("b").up, null);
// duplicates: the same item name priced in another unit
assert.equal(r("a").dup, 1); assert.equal(r("b").dup, 1); assert.equal(r("f").dup, 0);
// review: no unit / percentage
assert.equal(r("c").rv, true); assert.equal(r("a").rv, false); assert.equal(b.meta.review, 1);
// quote-only items are flagged; vendors listed most-used first
assert.equal(r("e").q, true); assert.equal(r("a").q, false);
assert.equal(b.V[r("a").v[0]], "Vendor A");
// legacy undated rate: counted, not dated
assert.equal(r("f").dt, ""); assert.deepEqual(r("f").y, []); assert.equal(b.meta.legacy, 1);

// line items: every accepted price of a live item, newest first, undated last
assert.equal(b.lines.length, 9);
assert.equal(b.lines[0][0], "2026-06-01");
assert.equal(b.lines[b.lines.length - 1][0], "");
assert.ok(b.lines.some((l) => l[14] === 1 && b.V[l[2]] === "EAS Framing"));

// vendors: billed = invoices, pay apps, labor sheets and credits; quotes and legacy rates are not billed
const va = b.vendors.find((v) => v.v === "Vendor A");
assert.equal(va.n, 6); assert.equal(va.amt, (5 + 6 + 8 + 0.5 + 30 + 1000 * 0) * 2);
assert.equal(b.vendors.find((v) => v.v === "Fence Co").amt, 0);
assert.equal(b.vendors.find((v) => v.v === "EAS Framing").own, true);
assert.equal(va.f, "2024-03-01"); assert.equal(va.l, "2026-03-01");   // its quote is still a dated line

// strip
assert.deepEqual([b.meta.rows, b.meta.rates, b.meta.labor, b.meta.projects, b.meta.pdfs, b.meta.dups, b.meta.first, b.meta.last], [9, 5, 2, 2, 3, 5, "2024-03-01", "2026-06-01"]);

// reading in id slices: every row once, full slices split again, errors stop the read
{
  const ids = Array.from({ length: 2600 }, (_, i) => { const h = ((BigInt(i) * 0x9e3779b97f4a7c15n * 0x100000001n) % 2n ** 128n).toString(16).padStart(32, "0"); return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`; });
  let calls = 0;
  const read = async (lo, hi) => { calls++; const rows = ids.filter((x) => x >= lo && (hi == null || x < hi)).slice(0, 1000); return { data: rows.map((id) => ({ id })), error: null }; };
  const got = await sliced(read, 2);
  assert.equal(got.length, 2600); assert.equal(new Set(got.map((x) => x.id)).size, 2600); assert.ok(calls > 2);
  await assert.rejects(sliced(async () => ({ data: null, error: new Error("canceling statement due to statement timeout") })), /timeout/);
}
console.log("book tests OK");
