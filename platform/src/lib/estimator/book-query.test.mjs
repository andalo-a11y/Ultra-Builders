// node --no-warnings --experimental-strip-types src/lib/estimator/book-query.test.mjs — the Cost Book's server-side
// search, filters, sort and pages (made-up rows); must match what the page's script used to do in the browser.
import assert from "node:assert/strict";
import { computeBook } from "./book.ts";
import { queryBook, parseQuery, bookCounts, PAGE } from "./book-query.ts";

const items = [], obs = [];
let n = 0;
for (let i = 0; i < 130; i++) {
  const div = i % 2 ? "06" : "09";
  items.push({ id: `i${String(i).padStart(3, "0")}`, name: `Item ${i}${i === 7 ? " Cedar" : ""}`, unit: "EA", div, category: div === "06" ? "Lumber" : "Paint", quote_only: i === 5, retired: false });
  for (let k = 0; k <= i % 4; k++) obs.push({ id: `o${n++}`, item_id: `i${String(i).padStart(3, "0")}`, source_kind: i === 5 ? "quote" : i === 9 ? "legacy" : "invoice",
    vendor: i === 7 ? "Cedar Supply" : `Vendor ${i % 3}`, own_crew: false, project_label: `Job ${i % 5}`, observed_on: `202${4 + (k % 3)}-0${1 + k}-01`,
    description: "line", qty: 1, unit: null, unit_cost: 10 + i + k, line_total: 10 + i + k, tax_rate: 0.029, match_note: null });
}
const b = computeBook(items, obs, { labor_rates: [], sources: [] }, "2026-12-09");
const q = (s) => queryBook(b, parseQuery(new URLSearchParams(s)));

// counts and the first page (default sort: most prices first)
assert.deepEqual(bookCounts(b), { rates: b.rates.length, items: b.lines.length, vendors: b.vendors.length });
let r = q("tab=rates");
assert.equal(r.tab, "rates"); assert.equal(r.total, 130); assert.equal(r.pages, 3); assert.equal(r.rows.length, PAGE); assert.equal(r.page, 0);
assert.equal(r.all, 130); assert.deepEqual(r.divs, { "06": 65, "09": 65 });
assert.ok(r.rows.every((x, i, a) => !i || a[i - 1].n >= x.n));
assert.equal("s" in r.rows[0], false);          // search text stays on the server
assert.equal(typeof r.rows[0].vs, "string");
// last page and a page past the end (clamped)
assert.equal(q("tab=rates&page=2").rows.length, 10);
assert.equal(q("tab=rates&page=99").page, 2);
// search: every word must appear (item, category, unit, vendors, projects), any case
assert.deepEqual(q("tab=rates&q=CEDAR").rows.map((x) => x.i), ["Item 7 Cedar"]);
assert.equal(q("tab=rates&q=cedar%20supply").total, 1);
assert.equal(q("tab=rates&q=cedar%20nothing").total, 0);
// division, filters, sort
assert.equal(q("tab=rates&div=06").total, 65);
assert.ok(q("tab=rates&div=06").rows.every((x) => x.d === "06"));
assert.equal(q("tab=rates&fq=inv").total, 129);
assert.equal(q("tab=rates&fo=4").total, 32);
const byName = q("tab=rates&sort=i:asc").rows.map((x) => x.i);
assert.deepEqual(byName, [...byName].sort((x, y) => x.localeCompare(y)));
assert.equal(q("tab=rates&sort=nope:asc").rows[0].n, r.rows[0].n);   // unknown column → the default sort
// line items: newest first, source and document type filters, the list of types
r = q("tab=items");
assert.equal(r.total, b.lines.length); assert.ok(r.rows.every((x, i, a) => !i || a[i - 1].dt >= x.dt));
assert.ok(r.docs.includes("legacy") && r.docs.includes("quote"));
assert.ok(q("tab=items&fs=L").rows.every((x) => x.doc === "legacy"));
assert.ok(q("tab=items&fd=quote").rows.every((x) => x.doc === "quote"));
// vendors
r = q("tab=vendors&q=cedar");
assert.equal(r.total, 1); assert.equal(r.rows[0].v, "Cedar Supply"); assert.ok(Array.isArray(r.rows[0].pn));
// bad input falls back to the defaults
const d = parseQuery(new URLSearchParams("tab=labor&page=-4&fo=1%3B&sort=i:sideways&div=" + "x".repeat(99)));
assert.deepEqual([d.tab, d.page, d.f.minObs, d.sort, d.div], ["rates", 0, "1", null, "all"]);
console.log("book-query: ok");
