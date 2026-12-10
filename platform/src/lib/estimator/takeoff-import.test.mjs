// node --no-warnings --experimental-strip-types src/lib/estimator/takeoff-import.test.mjs — "Upload a completed takeoff"
// (0051): header detection, the line rules (never invent a price or a quantity), CSV edge cases, our own workbook round
// trip. Made-up suppliers, quotes and amounts only.
import assert from "node:assert/strict";
import { register } from "node:module";
register("./ts-hook.mjs", import.meta.url);
const { buildImport, guessMapping, findHeader, refuseReason, headerSignature, normUnit, normCsi, parseDate, quoteFacts, indexBook, matchBook,
  isOwnWorkbook, parseOwnWorkbook, flaggedLines, c3Safe, noC3, MAX_LINES } = await import("./takeoff-import.ts");
const { readCsv, parseNumber, decodeText, guessSeparator } = await import("./csv-read.ts");
const { readXlsx } = await import("./xlsx-read.ts");
const { buildWorkbook } = await import("./workbook.ts");
const { cleanBrand } = await import("./model.ts");

let pass = 0;
const ok = async (name, fn) => { try { await fn(); pass++; console.log("PASS", name); } catch (e) { console.log("FAIL", name, e && e.stack || e); process.exitCode = 1; } };
const sheet = (name, rows) => ({ name, rows: rows.map((cells, i) => ({ r: i + 1, cells })).filter((x) => x.cells.length), maxCol: Math.max(...rows.map((r) => r.length)) });
const ctx = (extra = {}) => ({ fileId: "a".repeat(32), fileName: "Made-up quote.xlsx", sheet: "Sheet1", today: "2026-12-10", ...extra });

// ---------------------------------------------------------------- a made-up lumber-yard quote (BFS-like)
const lumber = sheet("Sheet1", [
  ["Made-Up Lumber Co."], ["Quote #", "Q-64477"], ["Quote Date:", "11/02/2026"], ["Valid until", "2027-01-15"], [],
  ["Item #", "Description", "Qty", "UOM", "Price", "Per", "Extended"],
  ["FRAMING"],
  ["2416SPF", "2x4x16 SPF #2 stud", 120, "EA", 9.5, "EA", 1140],
  ["2610DF", "2x6x10 DF #2", 80, "EA", 912, "MBF", 730.08],            // priced per MBF, bought per EA
  ["OSB716", "OSB 7/16 4x8 sheathing", 60, "EA", 18.25, "EA", 1200],   // 60 × 18.25 = 1095 ≠ 1200
  ["HU26", "Simpson HU26 hanger", 40, "EA", null, "EA", null],          // no price → Needs input
  ["", "Subtotal", null, null, null, null, 4070.08],
  ["", "Sales tax", null, null, null, null, 300],
  ["", "Total", null, null, null, null, 4370.08],
]);

await ok("header found below the letterhead; columns named; signature stable", () => {
  const h = findHeader(lumber);
  assert.equal(h.row, 6);
  assert.deepEqual(h.cols, { code: 1, description: 2, qty: 3, unit: 4, price: 5, price_uom: 6, total: 7 });
  assert.equal(refuseReason(h), null);
  assert.equal(headerSignature(h.names), headerSignature(["ITEM #", "description", "QTY", "uom", "price", "per", "extended"]));
  assert.match(headerSignature(h.names), /^[0-9a-f]{16}$/);
  const g = guessMapping(lumber, "Made-up lumber quote.xlsx");
  assert.equal(g.mapping.default_div, "06");
  assert.equal(g.mapping.basis, "material");
});

await ok("lumber quote: every line from the file, nothing invented; subtotal / tax / total skipped and listed", () => {
  const g = guessMapping(lumber, "x.xlsx");
  const res = buildImport(lumber, { ...g.mapping, vendor: "Made-Up Lumber Co." }, ctx());
  assert.equal(res.lines.length, 4);
  assert.deepEqual(res.skipped.map((s) => s.why), ["subtotal", "tax", "subtotal"]);
  assert.equal(res.facts.quote_no, "Q-64477");
  assert.equal(res.facts.quote_date, "2026-11-02");
  assert.equal(res.facts.expires, "2027-01-15");
  assert.equal(res.facts.expired, false);
  const [stud, df, osb, hanger] = res.lines;
  assert.equal(stud.line_id, "P05-001");
  assert.equal(stud.category, "FRAMING");
  assert.equal(stud.qty, 120); assert.equal(stud.rate_cents, 950); assert.equal(stud.unit, "EA");
  assert.equal(stud.cost_source, "MARKET");
  assert.match(stud.source_note, /^MARKET \| Made-Up Lumber Co\. \| Quote Q-64477 \| price \$9\.50\/EA \(2026-11\)$/);
  assert.equal(stud.plan_ref, "Quote Q-64477 · Sheet1 row 8");
  assert.deepEqual(stud.trace.src, { file: "a".repeat(32), name: "Made-up quote.xlsx", sheet: "Sheet1", row: 8 });
  assert.match(stud.description, /\(2416SPF\)$/);
  // EA bought, priced per MBF: the quantity stays, unit cost = line total ÷ qty
  assert.equal(df.qty, 80); assert.equal(df.unit, "EA"); assert.equal(df.rate_cents, 913);
  assert.deepEqual(df.trace.flags, ["uom"]); assert.equal(df.trace.supplier_uom, "MBF"); assert.equal(df.trace.supplier_price, 912);
  // qty × price ≠ total: the FILE's total kept, low confidence
  assert.equal(osb.rate_cents, 2000); assert.equal(osb.confidence, "low"); assert.deepEqual(osb.trace.flags, ["total_mismatch"]);
  assert.equal(osb.trace.file_total_cents, 120000);
  // no price: no rate, Needs input, low
  assert.equal(hanger.rate_cents, null); assert.equal(hanger.qty, 40); assert.equal(hanger.confidence, "low");
  assert.match(hanger.note, /Needs input/); assert.equal(hanger.source_note, null); assert.equal(hanger.cost_source, "ALLOWANCE");
  assert.equal(res.facts.needs_input, 1);
  assert.equal(res.quantityOnly, false);
  // priced lines go to the cost book's Review as pending quotes; the unpriced one doesn't
  assert.equal(res.observations.length, 3);
  assert.ok(res.observations.every((o) => /^[0-9a-f]{64}$/.test(o.line_hash) && o.vendor === "Made-Up Lumber Co." && o.observed_on === "2026-11-02"));
  assert.deepEqual(flaggedLines(res.lines).map((x) => x.id), ["P05-002", "P05-003", "P05-004"]);
});

await ok("expired quote flagged; past dates after the header are only expiry footers", () => {
  const res = buildImport(lumber, guessMapping(lumber, "x").mapping, ctx({ today: "2027-02-01" }));
  assert.equal(res.facts.expired, true);
  assert.ok(res.lines[0].trace.flags.includes("expired"));
  assert.match(res.lines[0].source_note, /quote expired 2027-01-15/);
});

await ok("cost book: a suggestion only; >15% apart flagged; DB INVOICE only when the file's price IS the book's", () => {
  const book = indexBook([
    { id: "a1b2c3d4-aaaa-4bbb-8ccc-ddddeeeeffff", i: "2x4x16 SPF stud", u: "EA", n: 12, md: 7.5, la: 8 },
    { id: "b1b2c3d4-aaaa-4bbb-8ccc-ddddeeeeffff", i: "OSB 7/16 sheathing", u: "EA", n: 5, md: 20, la: 19 },
  ]);
  assert.equal(matchBook(book, "2x4x16 SPF #2 stud", "EA").id.startsWith("a1b2"), true);
  assert.equal(matchBook(book, "2x4x16 SPF #2 stud", "LF"), null);
  assert.equal(matchBook(book, "Copper pipe", "EA"), null);
  const res = buildImport(lumber, guessMapping(lumber, "x").mapping, ctx({ book }));
  const [stud, , osb] = res.lines;
  assert.equal(stud.rate_cents, 950);                    // never changed by the book
  assert.equal(stud.trace.book.median, 7.5);
  assert.ok(stud.trace.flags.includes("book_diff"));     // 9.50 vs 7.50 = +26.7%
  assert.equal(stud.cost_source, "MARKET");
  assert.equal(osb.cost_source, "DB INVOICE");           // 1200 ÷ 60 = $20.00 = the book's median
  assert.equal(osb.trace.item_id, "b1b2c3d4-aaaa-4bbb-8ccc-ddddeeeeffff");
  assert.equal(res.observations[2].item_id, "b1b2c3d4-aaaa-4bbb-8ccc-ddddeeeeffff");
});

// ---------------------------------------------------------------- a made-up window quote (list and net prices)
await ok("window quote: net price used when shown; list price labelled when it's the only price", () => {
  const w = sheet("Quote", [
    ["Made-Up Window Co. — Quotation 88120"], ["Quote Date", "Nov 20, 2026"], [],
    ["Line", "Mark", "Description", "Qty", "UOM", "List Price", "Net Price", "Ext. Net"],
    [1, "W1", "Casement window 30x48", 6, "ea", 1200, 840, 5040],
    [2, "W2", "Awning window 36x24", 2, "", 900, null, null],
    [3, "PD1", "Patio door 6068", 1, "EA", 4100, 2870, 2870],
  ]);
  const h = findHeader(w);
  assert.equal(h.cols.list_price, 6); assert.equal(h.cols.net_price, 7); assert.equal(h.cols.plan_ref, 2); assert.equal(h.cols.description, 3);
  const g = guessMapping(w, "w.xlsx");
  assert.equal(g.mapping.default_div, "08");
  const res = buildImport(w, g.mapping, ctx({ sheet: "Quote" }));
  assert.equal(res.facts.quote_date, "2026-11-20");
  const [a, b, c] = res.lines;
  assert.equal(a.rate_cents, 84000); assert.equal(a.confidence, "med"); assert.match(a.source_note, /net price \$840\.00\/EA/);
  assert.equal(a.plan_ref, "Quote row 5 · W1");
  assert.equal(b.rate_cents, 90000); assert.equal(b.confidence, "low"); assert.ok(b.trace.flags.includes("list_price"));
  assert.match(b.source_note, /list price/); assert.equal(b.unit, null); assert.ok(b.trace.flags.includes("no_unit"));
  assert.equal(c.line_id, a.line_id.replace(/-001$/, "-003"));
});

// ---------------------------------------------------------------- our budget estimate (lump sums)
await ok("budget estimate: 1 LS allowance lines, Paid by Owner → exclusion, TBD / As Billed → Needs input", () => {
  const b = sheet("Budget", [
    ["Budget estimate — made-up project"], [],
    ["Division", "Description", "Budget"],
    ["06", "Rough framing labor and material", 185000],
    ["08", "Windows and exterior doors", 62000],
    ["22", "Plumbing fixtures", "Paid by Owner"],
    ["26", "Electrical service upgrade", "TBD"],
    ["31", "Excavation", "As Billed"],
    ["", "Total", 247000],
  ]);
  const g = guessMapping(b, "budget.xlsx");
  assert.equal(g.refuse, null);
  assert.equal(g.mapping.basis, "allowance");
  const res = buildImport(b, g.mapping, ctx({ sheet: "Budget" }));
  assert.equal(res.facts.format, "budget");
  assert.equal(res.lines.length, 4);
  const [fr, win, el, ex] = res.lines;
  assert.equal(fr.qty, 1); assert.equal(fr.unit, "LS"); assert.equal(fr.rate_cents, 18500000); assert.equal(fr.basis, "allowance");
  assert.equal(fr.cost_source, "ALLOWANCE"); assert.equal(fr.confidence, "low"); assert.equal(fr.csi, "06 00 00");
  assert.match(fr.source_note, /^ALLOWANCE \| budget estimate /);
  assert.equal(win.csi, "08 00 00");
  assert.equal(el.rate_cents, null); assert.match(el.note, /Needs input: the file says "TBD"/);
  assert.equal(ex.rate_cents, null); assert.match(ex.note, /As Billed/);
  assert.equal(res.notes.length, 1); assert.equal(res.notes[0].kind, "exclusion"); assert.match(res.notes[0].body, /Plumbing fixtures — Paid by Owner/);
  assert.equal(res.observations.length, 0);   // allowances never go to the cost book
  assert.deepEqual(res.skipped.map((s) => s.why), ["subtotal"]);
});

await ok("quantity-only takeoff (no prices) is marked quantity-only", () => {
  const q = sheet("Takeoff", [["Description", "Qty", "Unit", "Sheet"], ["Exterior wall 2x6 @16", 420, "LF", "A2.1"], ["Interior wall 2x4", 610, "LF", "A2.1"]]);
  const res = buildImport(q, guessMapping(q, "t.csv").mapping, ctx({ sheet: "Takeoff" }));
  assert.equal(res.quantityOnly, true);
  assert.equal(res.lines.length, 2);
  assert.ok(res.lines.every((l) => l.rate_cents == null && l.qty > 0 && /Needs input/.test(l.note)));
  assert.equal(res.lines[0].plan_ref, "Takeoff row 2 · A2.1");
});

await ok("an A/R statement or a sheet with nothing to import is refused", () => {
  const ar = sheet("Aging", [["Made-Up Supply — Statement"], ["Invoice #", "Date", "Due Date", "Description", "Amount", "Balance"], ["INV-1", "2026-10-01", "2026-10-31", "Lumber", 100, 100]]);
  assert.match(guessMapping(ar, "s.xlsx").refuse, /account statement/);
  assert.match(refuseReason(findHeader(sheet("x", [["Name", "Phone"], ["A", "B"]]))) ?? "", /No column names|nothing to import|no description/);
  assert.match(refuseReason(null), /No column names/);
  assert.match(refuseReason({ row: 1, cols: { qty: 1, unit: 2 }, names: [], score: 2 }), /no description/);
});

await ok("credits and Included rows skipped; card / bank-number-shaped text left out", () => {
  const s = sheet("S", [["Description", "Qty", "Unit", "Unit Price", "Total"],
    ["Return credit", -2, "EA", 10, -20], ["Delivery", 1, "LS", null, "Included"], ["Acct 4111 1111 1111 1111 note", 1, "EA", 5, 5]]);
  const res = buildImport(s, guessMapping(s, "s").mapping, ctx({ sheet: "S" }));
  assert.deepEqual(res.skipped.map((x) => x.why), ["credit", "included"]);
  assert.equal(res.lines.length, 1);
  assert.ok(noC3(res.lines[0].description));
  assert.equal(c3Safe("Part 630 2863 300341"), "Part 630/2863/300341");
});

await ok("unit, CSI and date parsing", () => {
  assert.equal(normUnit("ea"), "EA"); assert.equal(normUnit("Lin Ft"), "LF"); assert.equal(normUnit("M/BF"), "MBF"); assert.equal(normUnit("=bad unit!"), null);
  assert.equal(normCsi("061100"), "06 11 00"); assert.equal(normCsi("Div 8"), "08 00 00"); assert.equal(normCsi("06.11"), "06 11 00"); assert.equal(normCsi("Framing"), null);
  assert.equal(parseDate("11/2/26"), "2026-11-02"); assert.equal(parseDate("2 November 2026"), "2026-11-02"); assert.equal(parseDate("2/30/2026"), null);
  assert.deepEqual(quoteFacts(sheet("q", [["Quotation", "QX-1001"], ["Date", "2026-12-01"], ["Description", "Qty"], ["Quote expires on 1/31/2027"]]), 3),
    { quote_no: "QX-1001", quote_date: "2026-12-01", expires: "2027-01-31" });
});

await ok("the 3,000-line cap", () => {
  const rows = [["Description", "Qty", "Unit", "Unit Price"]];
  for (let i = 0; i < MAX_LINES + 5; i++) rows.push([`Stud ${i}`, 1, "EA", 1]);
  const res = buildImport(sheet("S", rows), guessMapping(sheet("S", rows), "s").mapping, ctx({ sheet: "S" }));
  assert.equal(res.lines.length, MAX_LINES);
  assert.equal(res.skipped.filter((s) => s.why === "limit").length, 5);
});

// ---------------------------------------------------------------- CSV
await ok("CSV: BOM, quotes, newlines in quotes, ; separator, $1,234.50 and (123) negatives, leading = stripped", () => {
  const text = decodeText(new TextEncoder().encode('﻿Description,Qty,Unit,Unit Price,Total\r\n"Stud, 2x4 ""premium""",10,EA,"$1,234.50","$12,345.00"\r\n"Two\nlines",1,LS,=1+1,(123)\r\n'));
  assert.equal(guessSeparator(text), ",");
  const s = readCsv(text, "Made-up.csv");
  assert.deepEqual(s.rows[0].cells, ["Description", "Qty", "Unit", "Unit Price", "Total"]);
  assert.equal(s.rows[1].cells[0], 'Stud, 2x4 "premium"');
  assert.equal(parseNumber(s.rows[1].cells[3]), 1234.5);
  assert.equal(s.rows[2].cells[0], "Two\nlines");
  assert.equal(String(s.rows[2].cells[3]).startsWith("="), false);
  assert.equal(parseNumber("(123)"), -123); assert.equal(parseNumber("1.234,50"), 1234.5); assert.equal(parseNumber("12%"), 12); assert.equal(parseNumber("abc"), null);
  const semi = readCsv("Description;Qty;Unit\nStud;10;EA\n", "x.csv");
  assert.equal(semi.sep, ";"); assert.deepEqual(semi.rows[1].cells, ["Stud", 10, "EA"].map((v, i) => (i === 1 ? semi.rows[1].cells[1] : v)));
  assert.equal(parseNumber(semi.rows[1].cells[1]), 10);
  assert.equal(decodeText(new Uint8Array([0x43, 0x61, 0x66, 0xe9])), "Café");   // latin-1 fallback
});

// ---------------------------------------------------------------- our own workbook: export → import gives the same estimate
await ok("own workbook round trip: lines, notes and markups come back identical", async () => {
  const L = (o) => ({ category: null, plan_ref: null, takeoff_math: null, source_note: null, note: null, ref_section: null, trace: {}, removed_reason: null, ...o });
  const lines = [
    L({ line_id: "P05-001", csi: "06 11 00", category: "Wall framing", description: "2x6 exterior wall studs", qty: 420, unit: "LF", rate_cents: 1250, basis: "labor", cost_source: "DB INVOICE", confidence: "high",
      plan_ref: "A2.1", takeoff_math: "420 LF from A2.1 walls", source_note: "DB INVOICE | Made-Up Lumber | Test job | $12.50/LF (2026-10)", note: "Check corners", ref_section: 12,
      trace: { match: "exact", vendor: "Made-Up Lumber", md: 12.5, n: 4 }, sort: 10 }),
    L({ line_id: "P06-001", csi: "08 50 00", description: "Casement windows", qty: 6, unit: "EA", rate_cents: 84000, basis: "material", cost_source: "MARKET", confidence: "med",
      source_note: "MARKET | Made-Up Window Co. | Quote 88120 | $840/EA (2026-11)", sort: 20 }),
    L({ line_id: "P05-002", csi: "06 10 00", description: "Blocking allowance", qty: 1, unit: "LS", rate_cents: null, basis: "allowance", cost_source: "ALLOWANCE", confidence: "low", sort: 30 }),
    L({ line_id: "P05-003", csi: "06 10 00", description: "Duplicate header line", qty: 1, unit: "LS", rate_cents: 50000, basis: "material", cost_source: "ALLOWANCE", confidence: "low",
      removed_reason: "Duplicate of P05-001", sort: 40 }),
  ];
  const N = (o) => ({ pkg: null, label: null, detail: null, low_cents: null, high_cents: null, line_ids: [], extra: {}, ...o });
  const notes = [
    N({ kind: "assumption", pkg: "P05", body: "Studs at 16 in. on center", sort: 0 }),
    N({ kind: "rfi", pkg: "P06", body: "Confirm window rough openings", sort: 1 }),
    N({ kind: "exclusion", pkg: "ALL", body: "Permits and fees", sort: 2 }),
  ];
  const takeoff = { id: "t1", project_ref: "TEST-1", name: "Made-up estimate", status: "pm_review", plan_set_label: null, tax_rate: 0.0625, contingency_pct: 12, fee_pct: 15,
    escalation_pct: 4, show_markup: true, livable_sf: 2400, gross_sf: 3100, pricing_basis: null, facts: {}, source: "app", notes: null, created_at: "2026-12-01", updated_at: "2026-12-01" };
  const settings = { fee_pct: 15, contingency_pct: 12, escalation_pct: 4, benchmark_names: "anonymous", brand: cleanBrand({}, "Test Co"), tax_rates: [], labor_rates: [], sources: [] };
  const { bytes } = await buildWorkbook({ takeoff, lines, notes, project: { ref: "TEST-1", name: "Made-up", address: "" }, settings, company: "Test Co", rates: [], observations: [] }, { withDb: false, today: "2026-12-10" });
  const { sheets } = await readXlsx(bytes);
  assert.equal(isOwnWorkbook(sheets), true);
  assert.equal(isOwnWorkbook([lumber]), false);
  const back = parseOwnWorkbook(sheets, { fileId: "b".repeat(32), fileName: "Made-up estimate.xlsx" });
  const pick = (l) => ({ line_id: l.line_id, csi: l.csi, category: l.category, description: l.description, qty: l.qty, unit: l.unit, rate_cents: l.rate_cents, basis: l.basis,
    cost_source: l.cost_source, confidence: l.confidence, plan_ref: l.plan_ref, takeoff_math: l.takeoff_math, source_note: l.source_note, note: l.note, ref_section: l.ref_section,
    removed: !!l.removed_reason });
  const byId = (a) => [...a].sort((x, y) => x.line_id.localeCompare(y.line_id));
  const want = byId(lines).map(pick);
  // the one difference is by design: a priced line with no source gets the workbook row as its source (the DB requires one)
  const got = byId(back.lines).map(pick);
  assert.deepEqual(got.filter((l) => !l.removed), want.filter((l) => !l.removed));
  const rem = back.lines.find((l) => l.line_id === "P05-003");
  assert.equal(rem.removed_reason, "Duplicate of P05-001"); assert.equal(rem.rate_cents, 50000); assert.equal(rem.description, "Duplicate header line");
  const p1 = back.lines.find((l) => l.line_id === "P05-001");
  assert.deepEqual({ ...p1.trace, src: undefined }, { match: "exact", vendor: "Made-Up Lumber", md: 12.5, n: 4, src: undefined });
  assert.equal(p1.trace.src.sheet, "Estimate");
  assert.deepEqual(back.notes.map((n) => [n.kind, n.pkg, n.body]), notes.map((n) => [n.kind, n.pkg, n.body]));
  assert.deepEqual(back.markups, { tax_rate: 0.0625, contingency_pct: 12, fee_pct: 15, livable_sf: 2400, gross_sf: 3100 });
  assert.equal(back.c3_dropped, 0); assert.equal(back.truncated, false);
});

console.log(`takeoff-import: ${pass} passed`);
