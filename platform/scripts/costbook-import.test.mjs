// node scripts/costbook-import.test.mjs — batching of the cost book import (scripts/costbook-import.mjs). Made-up rows.
import assert from "node:assert/strict";
import { BATCH, buildSettings, sendRows } from "./costbook-import.mjs";

const rows = Array.from({ length: 1234 }, (_, i) => ({ name: `item ${i}` }));
const ok = (part) => ({ items_created: part.length, prices_added: part.length, already_there: 0, skipped: 0 });

// default batches stay well under the 2,000-row limit and cover every row once
{
  const sizes = [], starts = [];
  const tot = await sendRows(rows, BATCH, async (p) => { sizes.push(p.length); return ok(p); }, (_, s) => starts.push(s));
  assert.ok(BATCH <= 500);
  assert.deepEqual(sizes, [500, 500, 234]);
  assert.deepEqual(starts, [0, 500, 1000]);
  assert.equal(tot.prices_added, 1234);
  assert.equal(tot.splits, 0);
}

// a statement timeout splits the batch in half and resends; every row still sent exactly once
{
  const seen = [];
  const call = async (p) => {
    if (p.length > 300) throw new Error('estimator_sync_costbook failed (500): {"code":"57014","message":"canceling statement due to statement timeout"}');
    seen.push(...p.map((r) => r.name)); return ok(p);
  };
  const starts = [];
  const tot = await sendRows(rows, 500, call, (_, s) => starts.push(s));
  assert.equal(seen.length, 1234);
  assert.equal(new Set(seen).size, 1234);
  assert.equal(tot.prices_added, 1234);
  assert.equal(tot.splits, 2);
  assert.deepEqual(starts, [0, 250, 500, 750, 1000]);
}

// any other error stops the import (no silent retry)
{
  await assert.rejects(sendRows(rows, 500, async () => { throw new Error("estimator_sync_costbook failed (401): bad key"); }), /401/);
  await assert.rejects(sendRows([{ name: "x" }], 500, async () => { throw new Error('failed (500): {"code":"57014"}'); }), /57014/);
}

// reference numbers are rounded, so float noise never looks like a card number to the database (private.no_c3)
{
  const st = buildSettings({ items: [], labor: [{ d: "01", r: "Trim carpenter", c: "Labor", v: "UB", n: 2, h: 333.5, lo: 59.96, md: 59.980000000000004, hi: 60 }],
    taxes: [{ v: "Vendor", t: 0.028700000000000003, n: 3 }], sources: [{ f: "a.pdf", k: 1.0000000000000002 }] }, null);
  const lab = st.labor_rates.find((l) => l.r === "Trim carpenter");
  assert.equal(lab.md, 59.98);
  assert.equal(st.tax_rates[0].t, 0.0287);
  assert.equal(st.sources[0].k, 1);
  assert.ok(!/\d{13,}/.test(JSON.stringify(st)), "no 13+ digit run in the settings JSON");
}

console.log("costbook-import tests OK");
