// Unit tests for "Prepare next draw" (src/hub/drawdraft-core.ts): cutoff, which bills go on, duplicates,
// EAS Framing left off, grouping, totals, numbering, names. Made-up data only.
import assert from "node:assert/strict";
import vm from "node:vm";
import { readFileSync } from "node:fs";
import { DRAW_CORE_JS } from "../src/hub/drawdraft-core.ts";
const ctx = {}; vm.createContext(ctx); vm.runInContext(DRAW_CORE_JS + ";this.DD = DD;", ctx);
const DD = ctx.DD;
const J = (x) => JSON.parse(JSON.stringify(x));   // values from the test sandbox, compared as plain data
const pdf = [{ id: "f", url: "/_blob/f", kind: "invoice", name: "x.pdf" }];
const draws = [
  { id: "d1", number: 1, status: "funded", requestedDate: "2026-10-01" },
  { id: "d2", number: 2, status: "submitted", requestedDate: "2026-11-01" },
  { id: "d3", number: 3, status: "draft", requestedDate: "" },                 // a draft someone started: never a cutoff
];
const inv = [
  { id: "a", vendor: "Rehearsal Steel", invoiceNo: "100", invoiceDate: "2026-10-20", amount: 500, drawId: "d2", attachments: pdf },
  { id: "b", vendor: "Rehearsal Steel", invoiceNo: "101", invoiceDate: "2026-11-05", amount: 1000.1, attachments: pdf },     // new
  { id: "c", vendor: "Rehearsal Plumbing", invoiceNo: "7", invoiceDate: "2026-10-15", amount: 250, attachments: [] },     // earlier, not on a draw, no file
  { id: "d", vendor: "EAS Framing LLC", invoiceNo: "E1", invoiceDate: "2026-11-06", amount: 4000, attachments: pdf },     // payroll crew
  { id: "d2b", vendor: "EAS", invoiceNo: "E2", invoiceDate: "2026-11-06", amount: 400, attachments: pdf },               // payroll crew, short name
  { id: "e", vendor: "Rehearsal Steel, Inc.", invoiceNo: "INV #0100", invoiceDate: "2026-11-07", amount: 500, attachments: pdf }, // duplicate of a on Draw 2
  { id: "f", vendor: "Rehearsal Tile", invoiceNo: "9", invoiceDate: "2026-11-08", amount: 90, billStatus: "hold", attachments: pdf },
  { id: "g", vendor: "Rehearsal Glass", invoiceNo: "G-1", invoiceDate: "2026-11-09", amount: 75, retainage: true, attachments: pdf },
  { id: "h", vendor: "Rehearsal Paint", invoiceNo: "P1", invoiceDate: "2026-11-10", amount: 60, attachments: pdf },
  { id: "h2", vendor: "Rehearsal Paint", invoiceNo: "P-1", invoiceDate: "2026-11-11", amount: 60, attachments: pdf },     // listed twice
  { id: "i", vendor: "Rehearsal Owner Pays", invoiceNo: "O1", invoiceDate: "2026-11-12", amount: 60, notes: "Owner-direct: owner pays", attachments: pdf },
  { id: "j", vendor: "Ultra Builders", invoiceNo: "UB1", invoiceDate: "2026-11-12", amount: 60, attachments: pdf },
  { id: "k", vendor: "Rehearsal Hand Draft", invoiceNo: "K", invoiceDate: "2026-11-12", amount: 60, drawId: "d3", attachments: pdf },
  { id: "l", vendor: "Builders FirstSource", invoiceNo: "S", invoiceDate: "2026-11-12", amount: 60, attachments: pdf },
];
const p = DD.plan({ draws, invoices: inv, project: { name: "Test" }, company: "Ultra Builders, LLC" });
assert.equal(p.last.id, "d2", "the last SENT draw is the cutoff, not the draft");
assert.equal(p.cutoff, "2026-11-01");
const on = Object.fromEntries(p.lines.map((l) => [l.invoiceId, l]));
assert.deepEqual(Object.keys(on).sort(), ["b", "c", "h"], JSON.stringify(p.lines.map((l) => l.invoiceId)));
assert.equal(on.b.flag, "new");
assert.equal(on.c.flag, "earlier");
assert.match(on.c.note, /before Draw 2 went out/);
assert.match(on.c.note, /No invoice file/);
const why = Object.fromEntries(p.skipped.map((s) => [s.invoiceId, s.reason]));
assert.match(why.d, /payroll crew/); assert.match(why.d2b, /payroll crew/);
assert.match(why.e, /Possible duplicate .* Draw 2/);
assert.match(why.f, /hold/i); assert.match(why.g, /Retainage/); assert.match(why.h2, /twice/);
assert.match(why.i, /Owner-direct/); assert.match(why.j, /own company/); assert.match(why.k, /draft Draw 3/); assert.match(why.l, /statement/);
assert.equal(why.a, undefined, "bills on a sent draw are simply billed");
assert.ok(p.warnings.some((w) => /Draw 3 is a draft/.test(w)));
assert.equal(p.number, 4);

// The app draft being refreshed keeps its own lines as candidates.
const p2 = DD.plan({ draws: [...draws, { id: "dd", number: 4, status: "draft", prepared: { by: "app" } }], invoices: inv.map((i) => (i.id === "b" ? { ...i, drawId: "dd" } : i)), project: {}, draftId: "dd" });
assert.ok(p2.lines.some((l) => l.invoiceId === "b"));

// No sent draw yet: everything not on a draw is new.
const p3 = DD.plan({ draws: [], invoices: [inv[1], inv[2]], project: {} });
assert.equal(p3.last, null); assert.ok(p3.lines.every((l) => l.flag === "new")); assert.equal(p3.number, 1);

// Cutoff falls back to the latest invoice date on the draw when the sent date is blank.
assert.equal(DD.cutoffOf({ id: "z", status: "funded", requestedDate: "" }, [{ drawId: "z", invoiceDate: "2026-03-02" }, { drawId: "z", invoiceDate: "2026-03-09" }]), "2026-03-09");

// Numbering follows the series.
assert.equal(DD.nextNumber([{ number: "Phases 2-4 Draw Five", status: "funded", requestedDate: "2026-11-23" }]), "Phases 2-4 Draw Six");
assert.equal(DD.nextNumber([{ number: "Phase Two - Draw Nineteen", status: "submitted", requestedDate: "2026-11-23" }]), "Phase Two - Draw Twenty");
assert.equal(DD.nextNumber([{ number: "Draw Twenty-Two", status: "submitted", requestedDate: "2026-11-23" }]), "Draw Twenty-Three");
assert.equal(DD.nextNumber([{ number: "22 R2", status: "funded", requestedDate: "2026-11-24" }, { number: "23", status: "submitted", requestedDate: "2026-12-04" }]), 24);

// Sections: project categories when it has them, else the sheet's standard list; Materials last, "To place" before it.
const proj = { categories: [{ id: "c1", name: "Operating Expenses" }, { id: "c2", name: "Materials" }, { id: "c3", name: "Plumbing" }] };
const g = DD.group([{ vendor: "Z", section: "c3", invoiceDate: "2026-11-02" }, { vendor: "A", section: "c3", invoiceDate: "2026-11-03" }, { vendor: "M", section: "c2" }, { vendor: "Q", section: "" }, { vendor: "B", section: "c1" }],
  [{ section: "c1", label: "Project Management", amount: 100 }], proj);
assert.deepEqual(J(g.map((s) => s.name)), ["Operating Expenses", "Plumbing", DD.TO_PLACE, "Materials"]);
assert.deepEqual(J(g[1].items.map((x) => x.line.vendor)), ["A", "Z"]);
assert.equal(g[0].items[1].kind, "extra");
assert.ok(g[3].materials);
assert.equal(DD.sections({}).length, DD.STANDARD_SECTIONS.length);

// Totals in cents; no fee % = no total (never guessed).
assert.deepEqual({ ...DD.totals([{ amount: 151826.26 }], [], 12, 0) }, { hard: 151826.26, fee: 18219.15, retainer: 0, total: 170045.41 });   // 306 N Willow Draw 25
assert.deepEqual({ ...DD.totals([{ amount: 10236.19 }], [], 24, 0) }, { hard: 10236.19, fee: 2456.69, retainer: 0, total: 12692.88 });       // Peaks 617 Draw 4
assert.equal(DD.totals([{ amount: 10 }], [], null, 0).total, null);
assert.equal(DD.totals([{ amount: 100 }], [{ amount: 50 }], 10, 15).total, 150);
const n = DD.needs({ lines: [{ vendor: "X", section: "" }], extra: [{ label: "GC Labor", amount: "" }] });
assert.ok(n.some((s) => /fee %/.test(s)) && n.some((s) => /Section for X/.test(s)) && n.some((s) => /Amount for GC Labor/.test(s)) && n.some((s) => /billing date/.test(s)));
assert.deepEqual([...DD.needs({ feePct: 0, billingDate: "2026-12-09", client: "C", terms: "T", lines: [{ vendor: "X", section: "c1" }], extra: [] })], []);

// Names like the files Nicole sends.
assert.equal(DD.fileBase("Ultra Builders", "Peaks 617", 5, "2026-12-09"), "Ultra Builders_Peaks 617_Draw 5_12092026");
assert.equal(DD.fileBase("Ultra Builders", "150 Fox Farm", "Phases 2-4 Draw Six", "2026-12-09", "Supporting Invoices"), "Ultra Builders_150 Fox Farm_Phases 2-4 Draw Six_Supporting Invoices_12092026");
assert.equal(DD.lineLabel({ vendor: "Prospect Steel", invoiceDate: "2026-10-20" }), "Prospect Steel 10202026");
assert.equal(DD.ref("INV #0123"), "123");

// The page script never sets a sent status: every write goes through saveDraft, which forces status "draft".
const UI = readFileSync(new URL("../src/hub/drawdraft.ts", import.meta.url), "utf8");
assert.doesNotMatch(UI, /status\s*:\s*["'](submitted|funded)["']/, "the app must never mark a draw submitted/funded");
assert.doesNotMatch(UI, /\.(send|sendMessage)\(/, "the app must never send anything");
assert.match(UI, /if \(k !== "status" && k !== "fundedDate" && k !== "fundedAmount"\) p\[k\] = patch\[k\]; \}\);\n  p\.status = "draft";/);
assert.equal((UI.match(/\.set\(/g) || []).length, 1, "one write path for draws (saveDraft)");
console.log("drawdraft core tests passed");
