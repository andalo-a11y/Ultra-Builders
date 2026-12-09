// node scripts/costbook-import.test.mjs — batching of the cost book import (scripts/costbook-import.mjs). Made-up rows.
import assert from "node:assert/strict";
import { BATCH, NOTE_DROPPED, buildRows, buildSettings, cleanUnit, noC3, reviewWhy, sendRows } from "./costbook-import.mjs";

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

// noC3 gives private.no_c3's answer (made-up numbers): plain words pass, number shapes don't
{
  for (const ok of ["Labor: start re-routing existing wiring", "Investigate power routing to 5th floor", "2x6x16 SPF #2", "Invoice 104433 ref 20220915",
    "Tax 3.97% on materials", "BX/50", null, "PO 1234567", "Order 123456789", "account for waste 10%"]) assert.equal(noC3(ok), true, `should pass: ${ok}`);
  for (const bad of ["4111 1111 1111 1111", "SSN 123-45-6789", "EIN 12-3456789", "acct 1104.0000.4413", "new customer acct 39485",
    "account 50-5245-00", "routing 021000021", "SKU 141232 604-0398 and 123", "DE89 3704 0044 0532 0130 00", "site 021000021"]) assert.equal(noC3(bad), false, `should refuse: ${bad}`);
}

// units: written forms kept, a leading "." gets its 0, "%" is PCT, missing / unreadable is UNK (never guessed)
{
  assert.equal(cleanUnit("lf"), "LF"); assert.equal(cleanUnit("BX/50"), "BX/50"); assert.equal(cleanUnit(".5P"), "0.5P"); assert.equal(cleanUnit(".5PT-1"), "0.5PT-1");
  assert.equal(cleanUnit("%"), "PCT"); assert.equal(cleanUnit(null), "UNK"); assert.equal(cleanUnit("per 12' stick"), "UNK");
  assert.equal(reviewWhy("LF"), null); assert.match(reviewWhy("UNK"), /no readable unit/); assert.match(reviewWhy("PCT"), /percentage/);
}

// rows: priced lines accepted; no-unit and percentage lines pending with a note; a C3 note dropped (price kept);
// a C3 item name left out; no price left out (never invented)
{
  const L = (item, unit, up, notes = null, qty = 1) => ["N", "Invoice", "Job A", "2026-01-02", "Vendor A", "06", "Lumber", item, qty, unit, up, up, null, notes];
  const d = { items: [L("2x6x16 SPF", "EA", 9.5), L("Primer", null, 30), L("Fee 20% on subtotal", "%", 1000), L("Half pint stain", ".5P", 4.62),
    L("Dumpster", "MO", 400, "new customer acct 39485"), L("Suit 141232 604-0398", "EA", 12), L("No price", "EA", null)] };
  const { rows, skipped, c3, review } = buildRows(d);
  const by = (n) => rows.find((r) => r.name === n);
  assert.equal(by("2x6x16 SPF").status, "accepted");
  assert.equal(by("Primer").unit, "UNK"); assert.equal(by("Primer").status, "pending"); assert.match(by("Primer").note, /no readable unit/);
  assert.equal(by("Fee 20% on subtotal").unit, "PCT"); assert.equal(by("Fee 20% on subtotal").status, "pending");
  assert.equal(by("Half pint stain").unit, "0.5P"); assert.equal(by("Half pint stain").unit_raw, ".5P"); assert.equal(by("Half pint stain").status, "accepted");
  assert.equal(by("Dumpster").note, NOTE_DROPPED); assert.equal(by("Dumpster").unit_cost, 400); assert.equal(skipped.note_dropped, 1);
  assert.equal(by("Suit 141232 604-0398"), undefined); assert.deepEqual(c3, [5]); assert.equal(skipped.c3, 1);
  assert.equal(by("No price"), undefined); assert.equal(skipped.no_price, 1);
  assert.deepEqual(review, [1, 2]);
  assert.ok(rows.every((r) => r.status === "pending" || /^[A-Za-z0-9$][A-Za-z0-9/.%$-]{0,11}$/.test(r.unit)));
  assert.equal(rows.filter((r) => r.kind === "manual").length, 3, "the owner's three labor rates ride along");
}

console.log("costbook-import tests OK");
