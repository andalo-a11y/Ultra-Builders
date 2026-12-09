// node scripts/costbook-daily.test.mjs — the daily invoices → cost book job (scripts/costbook-daily.mjs). Made-up data only.
import assert from "node:assert/strict";
import { dayRange, gmailQuery, spanRange, indexFromBook, indexFromDb, invoiceKey, isSummary, looseKey, makeIndex, matchItem, nameKey, ownCrew, planRun,
  summarize, todayIn, unitOf, vendorKey, writePlan } from "./costbook-daily.mjs";

const ix = makeIndex([
  { id: "i-2x6", name: "2x6x16 SPF #2", unit: "EA", div: "06", category: "Lumber", n: 5, md: 10 },
  { id: "i-osb", name: "OSB 7/16 4x8", unit: "EA", div: "06", category: "Sheathing", n: 3, md: 20 },
  { id: "i-nail", name: "Framing nails 16d", unit: "BOX", div: "06", category: "Fasteners", n: 2, md: 50 },
  { id: "i-new", name: "Simpson LUS26 hanger", unit: "EA", div: "06", category: "Hardware", n: 0, md: null },
  { id: "i-lf", name: "Drip edge", unit: "LF", div: "07", category: "Roofing", n: 4, md: 1.2 },
], [{ raw: "bx/50", unit: "EA", factor: 50 }]);
const L = (o) => ({ vendor: "Example Lumber Co", invoice_no: "INV-1001", date: "2026-12-09", project: "Granite Ridge", project_ref: "103-granite-ridge",
  item: "2x6x16 SPF #2", qty: 10, unit: "EA", unit_cost: 10.5, line_total: 105, tax: 0.0315, source: "gmail:msg-a", confidence: "high", ...o });

// keys and units
{
  assert.equal(nameKey("2x6x16 SPF #2"), "2x6x16 spf  2");
  assert.equal(looseKey("SPF 2 x 6 x 16  #2"), looseKey("2x6x16 SPF #2"));
  assert.equal(vendorKey("Builders FirstSource, Inc."), "builders firstsource");
  assert.equal(vendorKey("BFS"), "builders firstsource");
  assert.equal(invoiceKey("INV-0009123"), "9123"); assert.equal(invoiceKey("9123"), "9123"); assert.equal(invoiceKey("#09123"), "9123");
  assert.ok(ownCrew("EAS Framing LLC")); assert.ok(ownCrew("EAS")); assert.ok(ownCrew("Ultra Builders")); assert.ok(!ownCrew("Easton Supply"));
  assert.deepEqual(unitOf("each"), { unit: "EA", factor: 1, raw: "each" });
  assert.deepEqual(unitOf("BX/50", ix.aliases), { unit: "EA", factor: 50, raw: "BX/50" });
  assert.equal(unitOf("per 12' stick").unit, "UNK");
  assert.ok(isSummary({ item: "Balance forward" })); assert.ok(isSummary({ item: "Sales Tax" })); assert.ok(isSummary({ item: "Subtotal" }));
  assert.ok(!isSummary({ item: "Delivery charge" })); assert.ok(isSummary({ item: "x", summary: true }));
  assert.ok(!isSummary({ item: "Total station rental" })); assert.ok(isSummary({ item: "Sales tax 3.15%" })); assert.ok(isSummary({ item: "TOTAL: $1,234.00" }));
}

// matching: exact and same-words are confident; fuzzy only a suggestion; another unit is not a match
{
  assert.equal(matchItem(ix, "2x6x16 SPF #2", "EA").how, "exact");
  assert.equal(matchItem(ix, "SPF 2 x 6 x 16 #2", "EA").how, "words");
  const f = matchItem(ix, "2x6x16 SPF #2 premium kiln dried", "EA");
  assert.equal(f.item, null); assert.equal(f.suggestion.name, "2x6x16 SPF #2");
  const u = matchItem(ix, "Drip edge", "EA"); assert.equal(u.item, null); assert.deepEqual(u.otherUnits, ["LF"]);
}

// the decision, line by line
{
  const { plan, skipped } = planRun({ lines: [
    L({}),                                                                    // 0 clear
    L({ item: "OSB 7/16 4x8", unit_cost: 27, line_total: 270, line_no: 2 }),  // 1 +35% → review
    L({ item: "OSB 7/16 4x8", unit_cost: 25, line_total: 250, line_no: 3 }),  // 2 +25% → clear
    L({ item: "Mystery widget", unit_cost: 4, line_total: 40, line_no: 4 }),  // 3 no match → review
    L({ item: "Drip edge", unit: "per 10' stick", unit_cost: 12, line_total: 120, line_no: 5 }),  // 4 odd unit → review
    L({ item: "Framing nails 16d", unit: "bx/50", qty: 1, unit_cost: 50, line_total: 50, line_no: 6 }), // 5 alias → EA $1, no EA item → review
    L({ invoice_no: "CM-77", doc_type: "credit", qty: -2, unit_cost: 10, line_total: -20, line_no: 1 }), // 6 credit → review
    L({ item: "Simpson LUS26 hanger", unit_cost: 1.5, line_total: 15, line_no: 7 }),   // 7 no history → review
    L({ confidence: "low", invoice_no: "1002", line_no: 1 }),                // 8 low confidence → review
    L({ invoice_no: "1003", line_total: 200, line_no: 1 }),                  // 9 total ≠ qty × price → review
    L({ vendor: "EAS Framing", item: "Framing labor", unit: "HR", unit_cost: 40, invoice_no: "E-1" }),   // skip own crew
    L({ item: "Balance forward", doc_type: "statement", qty: null, unit: "", unit_cost: 5000, invoice_no: "STMT" }),  // skip summary
    L({ item: "Sales tax", unit_cost: 3.3, qty: 1, line_no: 8 }),            // skip summary
    L({ item: "Nails", unit_cost: null, line_total: null, line_no: 9 }),     // skip no price
    L({ item: "Wire to acct 123456789012", line_no: 10 }),                   // skip C3
    L({ invoice_no: "0001001", source: "hub:projects/103-granite-ridge/invoices/inv9" }),   // skip: same invoice + line as #0 (re-sent)
    L({ item: "Delivery", doc_type: "receipt", qty: null, unit_cost: 75, invoice_no: "R-1" }),  // skip receipt without item lines
  ] }, ix, { day: "2026-12-09" });
  const st = Object.fromEntries(plan.map((p) => [p.i, p.status]));
  assert.deepEqual(st, { 0: "accepted", 1: "pending", 2: "accepted", 3: "pending", 4: "pending", 5: "pending", 6: "pending", 7: "pending", 8: "pending", 9: "pending" });
  const why = (i) => plan.find((p) => p.i === i).reasons.join("; ");
  assert.match(why(1), /\+35% from the item's median \$20/); assert.match(why(3), /no confident item match/); assert.match(why(4), /odd or unknown unit/);
  assert.match(why(5), /book has this item in BOX/); assert.match(why(6), /credit or return/); assert.match(why(7), /no accepted price/);
  assert.match(why(8), /low extraction confidence/); assert.match(why(9), /not qty × price/);
  assert.deepEqual(skipped.map((s) => [s.i, s.kind]), [[10, "own_crew"], [11, "summary"], [12, "summary"], [13, "no_price"], [14, "c3"], [15, "repeat"], [16, "summary"]]);
  const p0 = plan[0].row, p5 = plan.find((p) => p.i === 5).row, p6 = plan.find((p) => p.i === 6).row;
  assert.equal(p0.item_id, "i-2x6"); assert.equal(p0.unit_cost, 10.5); assert.equal(p0.confidence, "high"); assert.equal(p0.kind, "invoice"); assert.equal(p0.tax, 0.0315);
  assert.match(p0.hash, /^[0-9a-f]{64}$/); assert.match(p0.doc_hash, /^[0-9a-f]{64}$/); assert.equal(p0.line_no, 1); assert.equal(p0.ref, "Invoice INV-1001 · gmail:msg-a");
  assert.equal(p5.unit, "EA"); assert.equal(p5.unit_cost, 1); assert.equal(p5.qty, 50);
  assert.equal(p6.kind, "credit"); assert.equal(p6.qty, -2); assert.equal(p6.unit_cost, 10); assert.equal(p6.line_total, -20); assert.equal(p6.status, "pending");
  assert.match(plan.find((p) => p.i === 3).row.note, /^Needs review: no confident item match/);
  assert.equal(plan.find((p) => p.i === 3).row.item_id, undefined, "no weak match is ever linked to a book item");
  // hashes are stable: the same file twice gives the same rows (so the database sees repeats)
  const again = planRun({ lines: [L({})] }, ix, { day: "2026-12-09" });
  assert.equal(again.plan[0].row.hash, p0.hash); assert.equal(again.plan[0].row.doc_hash, p0.doc_hash);
  // the same invoice re-sent with the vendor spelled differently and line numbers missing: still the same lines
  const re = planRun({ lines: [L({ vendor: "EXAMPLE LUMBER CO.", invoice_no: "1001", line_no: undefined })] }, ix, { day: "2026-12-09" });
  assert.equal(re.plan[0].row.hash, p0.hash); assert.equal(re.plan[0].row.doc_hash, p0.doc_hash);
  // two identical lines on ONE invoice are two prices, not a repeat
  const twin = planRun({ lines: [L({ line_no: 1 }), L({ line_no: 2 })] }, ix, { day: "2026-12-09" });
  assert.equal(twin.plan.length, 2); assert.notEqual(twin.plan[0].row.hash, twin.plan[1].row.hash);
  // no date: the run day, and review
  const nd = planRun({ lines: [L({ date: "12/09/2026" })] }, ix, { day: "2026-12-09" });
  assert.equal(nd.plan[0].row.on, "2026-12-09"); assert.equal(nd.plan[0].status, "pending");
  assert.throws(() => planRun({ nope: 1 }, ix), /lines/);
}

// writing: full mode sends everything (database results win); degraded mode writes clear lines only and lists the rest
{
  const { plan, skipped } = planRun({ lines: [L({}), L({ item: "Mystery widget", unit_cost: 4, line_total: 40, line_no: 2 }), L({ item: "OSB 7/16 4x8", unit_cost: 21, line_total: 210, line_no: 3 })] }, ix, { day: "2026-12-09" });
  const calls = [];
  const full = await writePlan(plan, { mode: "full", dry: false, rpc: async (name, body) => {
    calls.push(name); assert.equal(name, "estimator_sync_invoice_lines"); assert.equal(body.p_rows.length, 3);
    return { rows: [{ row: 0, result: "added", status: "accepted" }, { row: 1, result: "added", status: "pending" }, { row: 2, result: "repeat" }] };
  } });
  const s = summarize({ day: "2026-12-09", mode: "full", dry: false, plan, skipped, results: full });
  assert.equal(s.line, "added 1 prices from 1 invoices, 1 need review, 1 skipped (repeat 1 / no price 0 / C3 0)");
  assert.equal(s.review[0].written, true);
  const sent = [];
  const deg = await writePlan(plan, { mode: "degraded", dry: false, rpc: async (name, body) => {
    sent.push(name); assert.equal(name, "estimator_sync_costbook"); assert.equal(body.p_rows[0].status, "accepted");
    assert.equal(body.p_rows[0].name, body.p_rows[0].name); assert.ok(!("item_id" in body.p_rows[0]) && !("doc_hash" in body.p_rows[0]));
    return body.p_rows[0].description === "OSB 7/16 4x8" ? { prices_added: 0, already_there: 1 } : { prices_added: 1, already_there: 0 };
  } });
  assert.equal(sent.length, 2, "only the two clear lines are written before 0037");
  const d = summarize({ day: "2026-12-09", mode: "degraded", dry: false, plan, skipped, results: deg });
  assert.equal(d.line, "added 1 prices from 1 invoices, 1 need review, 1 skipped (repeat 1 / no price 0 / C3 0)");
  assert.equal(d.review[0].written, false);
  // a dry run before 0037 calls nothing
  await writePlan(plan, { mode: "degraded", dry: true, rpc: async () => { throw new Error("dry run wrote"); } });
}

// the book index from the database (0037) and from a saved Master Cost Book page (before 0037)
{
  const db = indexFromDb({ items: [["u1", "Drip edge", "LF", "07", "Roofing", 4, "1.2000", "1.25", "2026-11-01"]], aliases: [["lin ft", "LF", 1]] });
  assert.equal(matchItem(db, "Drip edge", "LF").item.md, 1.2); assert.equal(unitOf("lin ft", db.aliases).unit, "LF");
  const html = `<script id="data">${JSON.stringify({ items: [["N", "Invoice", "Job A", "2026-01-02", "Vendor A", "06", "Lumber", "2x6x16 SPF #2", 1, "EA", 9, 9, null, null],
    ["N", "Invoice", "Job B", "2026-02-02", "Vendor A", "06", "Lumber", "2x6x16 SPF #2", 1, "EA", 11, 11, null, null]] })}</script>`;
  const bk = indexFromBook(html), m = matchItem(bk, "2x6x16 SPF #2", "EA");
  assert.equal(m.how, "exact"); assert.equal(m.item.md, 10); assert.equal(m.item.id, null);
}

// Denver days and the Gmail query
{
  const [a, b] = dayRange("2026-12-09");
  assert.equal(new Date(a).toISOString(), "2026-12-09T07:00:00.000Z"); assert.equal(new Date(b).toISOString(), "2026-12-10T07:00:00.000Z");
  const [s, e] = dayRange("2026-07-04"); assert.equal(new Date(s).toISOString(), "2026-07-04T06:00:00.000Z"); assert.equal(e - s, 864e5);
  const [m1, m2] = dayRange("2026-03-08"); assert.equal(m2 - m1, 23 * 3600e3, "spring-forward day is 23 hours");
  assert.equal(gmailQuery("2026-12-09").slice(0, 38), "after:1796799600 before:1796886000 -in");
  assert.deepEqual(spanRange("2026-12-09", 2), [dayRange("2026-12-08")[0], b]);
  assert.match(gmailQuery("2026-12-09", 2), /^after:1796713200 before:1796886000 /);
  assert.equal(todayIn("America/Denver", Date.parse("2026-12-10T03:00:00Z")), "2026-12-09");
}

console.log("costbook-daily tests OK");
