// Unit tests for "Prepare next draw" (src/hub/drawdraft-core.ts): cutoff, which bills go on, duplicates,
// EAS Framing billed as labor (owner 2026-12-09), fee default 12%, crew labor from the time clock, the cumulative
// sheet, grouping, totals, numbering, names, en/es words. Made-up data only.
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
assert.deepEqual(Object.keys(on).sort(), ["b", "c", "d", "d2b", "h"], JSON.stringify(p.lines.map((l) => l.invoiceId)));
// EAS Framing: billed on the draw as labor, in "Framing / GC Labor" like the 225 sheets (still payroll, never a sub)
assert.equal(on.d.section, DD.laborId({})); assert.equal(on.d.eas, true); assert.match(on.d.note, /payroll crew/);
assert.equal(on.d2b.section, DD.laborId({}));
assert.equal(DD.sections({}).filter((x) => x.id === on.d.section)[0].name, "Framing / GC Labor");
assert.equal(on.b.flag, "new");
assert.equal(on.c.flag, "earlier");
assert.match(on.c.note, /before Draw 2 went out/);
assert.match(on.c.note, /No invoice file/);
const why = Object.fromEntries(p.skipped.map((s) => [s.invoiceId, s.reason]));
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
// Owner 2026-12-10: draws can be named with words ("Retainer"). A named draw never counts as a number; "3A" counts as 3.
assert.equal(DD.nextNumber([{ number: "Retainer", status: "submitted", requestedDate: "2026-01-05" }]), 1);
assert.equal(DD.nextNumber([{ number: "Retainer", status: "funded", requestedDate: "2026-01-05" }, { number: 1, status: "funded", requestedDate: "2026-02-01" }, { number: "Retainer invoice", status: "submitted", requestedDate: "2026-03-01" }]), 2);
assert.equal(DD.nextNumber([{ number: 2, status: "funded", requestedDate: "2026-02-01" }, { number: "3A", status: "submitted", requestedDate: "2026-03-01" }]), 4);
assert.equal(DD.lastSent([{ id: "r", number: "Retainer", status: "submitted", requestedDate: "2026-03-01" }, { id: "1", number: 1, status: "funded", requestedDate: "2026-02-01" }]).id, "r");
assert.equal(DD.drawLabel({ number: "Retainer" }), "Retainer");

// Sections: project categories when it has them, else the sheet's standard list. One "Framing / GC Labor" section
// holds EAS Framing and our crew (owner 2026-12-09): a "GC Labor" category becomes it, else it goes at the end.
// Materials last, "To place" before it.
const proj = { categories: [{ id: "c1", name: "Operating Expenses" }, { id: "c2", name: "Materials" }, { id: "c3", name: "Plumbing" }] };
assert.deepEqual(J(DD.sections(proj).map((s) => s.id)), ["c1", "c2", "c3", "labor"]);
assert.equal(DD.sections({}).length, DD.STANDARD_SECTIONS.length);
assert.ok(DD.STANDARD_SECTIONS.includes("Framing / GC Labor") && !DD.STANDARD_SECTIONS.includes("GC Labor"));
assert.deepEqual(J(DD.sections({ categories: [{ id: "k1", name: "GC Labor" }, { id: "k2", name: "Tile" }] })), [{ id: "k1", name: "Framing / GC Labor" }, { id: "k2", name: "Tile" }]);
assert.equal(DD.laborId({ categories: [{ id: "k1", name: "framing / gc labor" }] }), "k1");
assert.ok(!DD.sections({}).some((x) => /EAS/.test(x.name)), "no separate 'Labor - EAS Framing' section");
const g = DD.group([{ vendor: "Z", section: "c3", invoiceDate: "2026-11-02" }, { vendor: "A", section: "c3", invoiceDate: "2026-11-03" }, { vendor: "M", section: "c2" }, { vendor: "Q", section: "" }, { vendor: "B", section: "c1" }, { vendor: "EAS Framing", section: "labor:eas" }],
  [{ section: "c1", label: "Project Management", amount: 100 }], proj,
  [{ kind: "past", rank: 0, line: { vendor: "Old Plumber", invoiceDate: "2026-01-02", section: "c3", draw: "Draw 1" } }, { kind: "past", rank: 1, line: { vendor: "Nobody Knows", section: "", draw: "Draw 2" } }],
  [{ userId: "u1", name: "Ana", hours: 10, rate: 40, amount: 400, trade: "framing" }]);
assert.deepEqual(J(g.map((s) => s.name)), ["Operating Expenses", "Plumbing", "Framing / GC Labor", DD.PAST_UNPLACED, DD.TO_PLACE, "Materials"]);
assert.deepEqual(J(g[1].items.map((x) => x.kind + ":" + x.line.vendor)), ["past:Old Plumber", "bill:A", "bill:Z"], "earlier draws' lines first (cumulative), then this draw's");
assert.equal(g[0].items[1].kind, "extra");
assert.ok(g[2].labor && g[2].crew && g[2].eas, "EAS bills (old section id too) and crew lines share the section");
assert.deepEqual(J(g[2].items.map((x) => x.kind)), ["bill", "labor"]);
assert.ok(g[5].materials);

// Cumulative history: bills on sent draws (no amounts), plus lines of earlier app drafts that went out.
const hist = DD.history({ draws: [...draws, { id: "d0", number: 0, status: "funded", requestedDate: "2026-09-01", prepared: { by: "app" }, extra: [{ label: "PM (4 weeks)", section: "std:Operating Expenses" }], laborTotal: 80 }],
  invoices: inv, project: {}, draftId: "dd" });
assert.ok(hist.some((h) => h.line.vendor === "Rehearsal Steel" && h.line.draw === "Draw 2"), "bill a on Draw 2 is listed");
assert.ok(hist.some((h) => h.line.label === "PM (4 weeks)") && hist.some((h) => h.line.label === "Crew labor (time clock)"), JSON.stringify(hist));
assert.ok(!JSON.stringify(hist).includes("Ana"), "no per-person crew lines from earlier drafts");
assert.ok(hist.every((h) => h.line.amount === undefined), "earlier lines never carry an amount");

// Fee %: the project's setting, else the company default 12% (owner 2026-12-09); a draft's own % is a one-off.
assert.equal(DD.feeOf({}, {}), 12);
assert.equal(DD.feeOf({}, { drawSettings: { feePct: 15 } }), 15);
assert.equal(DD.feeOf({ feePct: 10 }, { drawSettings: { feePct: 15 } }), 10);
assert.equal(DD.settings({}).feeFromProject, false);

// Crew labor: approved hours per person x the rate for the trade Nicole picked; no trade = Needs input, no amount.
const ent = [{ userId: "u1", name: "Ana", minutes: 600, approved: true }, { userId: "u1", name: "Ana", minutes: 30, approved: true },
  { userId: "u2", name: "Beto", minutes: 480, approved: true }, { userId: "u3", name: "Caro", minutes: 240, approved: false }];
const lab = DD.laborLines(ent, { drawSettings: { crewTrade: { u1: "framing" }, laborRates: { trim: 65 } } }, [{ userId: "u2", trade: "trim" }]);
assert.deepEqual(J(lab.people.map((x) => [x.name, x.hours, x.trade, x.rate, x.amount])), [["Ana", 10.5, "framing", 40, 420], ["Beto", 8, "trim", 65, 520]]);
assert.deepEqual(J(lab.unapproved), { n: 1, hours: 4 });
const lab2 = DD.laborLines(ent, {}, []);
assert.equal(lab2.people[0].amount, null, "no trade picked: no amount, never a guessed rate");
assert.deepEqual(J(DD.reprice([{ userId: "u2", name: "Beto", minutes: 480, trade: "general" }], {}).map((x) => x.amount)), [400]);
assert.deepEqual(J(DD.settings({}).rates), { framing: 40, general: 50, trim: 60 });
assert.deepEqual(J(DD.laborPeriod("2026-11-23", "2026-12-09")), { from: "2026-11-24", to: "2026-12-09" });

// Totals in cents (labor included); no fee % = no total (never guessed).
assert.deepEqual({ ...DD.totals([{ amount: 151826.26 }], [], 12, 0) }, { hard: 151826.26, fee: 18219.15, retainer: 0, total: 170045.41 });   // 306 N Willow Draw 25
assert.deepEqual({ ...DD.totals([{ amount: 10236.19 }], [], 24, 0) }, { hard: 10236.19, fee: 2456.69, retainer: 0, total: 12692.88 });       // Peaks 617 Draw 4
assert.equal(DD.totals([{ amount: 10 }], [], null, 0).total, null);
assert.equal(DD.totals([{ amount: 100 }], [{ amount: 50 }], 10, 15).total, 150);
assert.equal(DD.totals([{ amount: 100 }], [], 10, 0, [{ amount: 400 }, { amount: null }]).total, 550);
const n = DD.needs({ lines: [{ vendor: "X", section: "" }], extra: [{ label: "GC Labor", amount: "" }], laborState: "loaded", laborUnapproved: { n: 2, hours: 3 } }, {}, "en", [{ name: "Beto", trade: "" }]);
assert.ok(!n.some((s) => /fee %/.test(s)), "the 12% default applies: no 'fee %' needed");
assert.ok(n.some((s) => /Section for X/.test(s)) && n.some((s) => /Amount for GC Labor/.test(s)) && n.some((s) => /billing date/.test(s)) && n.some((s) => /Trade .* for Beto/.test(s)) && n.some((s) => /2 time entries/.test(s)), JSON.stringify(n));
assert.ok(DD.needs({ laborState: "office" }, {}).some((s) => /only owner, admin or office/.test(s)));
// Without the live lines (not office), the draft's counts say what is open, with no names.
assert.ok(DD.needs({ laborState: "loaded", laborOpen: 2 }, {}).some((s) => /2 person\(s\) still need a trade/.test(s)));
assert.ok(!DD.needs({ laborState: "loaded", laborPeople: 1, laborTotal: 100 }, {}).some((s) => /At least one line/.test(s)));

// What a draft keeps about the crew: totals and counts only; others see one "office only" total line.
const sum = DD.laborSummary([...lab.people, ...lab2.people.slice(1, 2)]);
assert.deepEqual(J(sum), { laborTotal: 940, laborHours: 26.5, laborPeople: 3, laborOpen: 1 });
assert.ok(!/Ana|Beto|u1|u2/.test(JSON.stringify(sum)));
assert.deepEqual(J(DD.crewTotalLine({ laborTotal: 940 })), [{ name: "Crew labor (office only)", amount: 940, total: true }]);
assert.deepEqual(J(DD.crewTotalLine({})), []);
assert.deepEqual([...DD.needs({ billingDate: "2026-12-09", client: "C", terms: "T", lines: [{ vendor: "X", section: "c1" }], extra: [], laborState: "loaded" }, {})], []);

// Spanish: every English word has a Spanish one; placeholders match.
const en = DD.WORDS.en, es = DD.WORDS.es;
const ph = (t) => (String(t).match(/\{\w+\}/g) || []).sort().join();
for (const k of Object.keys(en)) {
  assert.ok(es[k], "Spanish missing: " + k);
  assert.equal(ph(es[k]), ph(en[k]), "placeholders differ: " + k);
}
assert.equal(DD.T("es", "ui.btn"), "Preparar el siguiente cobro");
assert.equal(DD.say("es", p.skipped.find((s) => s.invoiceId === "l").code), "Builders FirstSource se cobra por estado de cuenta mensual");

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
assert.equal((UI.match(/\.set\(/g) || []).length, 2, "two writes: saveDraft (draws) and saveSettings (only the project's drawSettings)");
assert.match(UI, /\.set\(\{drawSettings:/);
// Per-person crew lines are office-only (owner 2026-12-09): never written to the draft, and the LABOR SUPPORT
// page is only built for owner/admin/office.
assert.doesNotMatch(UI, /(saveDraft|crewSummary)\([^;]*labor:\s*(r\.people|lab\b|DD\.reprice)/, "per-person crew lines must never be stored on the draft");
assert.match(UI, /function crewSummary\(id, people, extra\)\{ return saveDraft\(id, Object\.assign\(\{labor:null\}, DD\.laborSummary\(people\)/);
assert.match(UI, /var office = window\.__ubOffice === true/);
assert.match(UI, /function laborSupport\(doc, L, font, bold, d, s\)\{\n  if \(!office\) return;/);
assert.match(UI, /divider:"FRAMING \/ GC LABOR"/);
const ROUTE = readFileSync(new URL("../src/app/hub/route.ts", import.meta.url), "utf8");
assert.match(ROUTE, /window\.__ubOffice=\$\{manager \? "true" : "false"\}/);
// Supplier materials (docs/plans/supplier-materials.md): invoices imported one by one carry supplierGroup. They are
// bills like any other: each goes on the draft as its own line (the old one-line statement records stay left off),
// and every page picture of an invoice goes in the backup PDF.
{
  const page = (n) => ({ id: "p" + n, url: "/_blob/" + String(n).repeat(32).slice(0, 32), kind: "invoice", name: "page" + n + ".png", contentType: "image/png" });
  const sup = [
    { id: "s1", vendor: "Builders FirstSource", supplierGroup: "Builders FirstSource", invoiceNo: "9000001", invoiceDate: "2026-11-05", amount: 120.5, apOn: true, apAmount: 120.5, attachments: [page(1)] },
    { id: "s2", vendor: "Builders FirstSource", supplierGroup: "Builders FirstSource", invoiceNo: "9000002", invoiceDate: "2026-11-06", amount: 80, attachments: [page(2), page(3), { id: "w", url: "/_blob/w", kind: "waiver" }] },
    { id: "s3", vendor: "Ace Hardware", supplierGroup: "Ace Hardware", invoiceNo: "D1", invoiceDate: "2026-11-07", amount: 12.34, attachments: [] },
    { id: "s4", vendor: "Builders FirstSource", invoiceNo: "STMT", invoiceDate: "2026-11-08", amount: 999, attachments: pdf },   // old statement record
  ];
  const ps = DD.plan({ draws, invoices: sup, project: {}, company: "Ultra Builders, LLC" });
  const onIt = ps.lines.map((l) => l.invoiceId);
  assert.deepEqual(J(onIt).sort(), ["s1", "s2", "s3"], "each supplier invoice is its own line on the draft");
  assert.equal(ps.lines.find((l) => l.invoiceId === "s1").amount, 120.5);
  assert.equal(ps.lines.find((l) => l.invoiceId === "s2").invoiceNo, "9000002");
  assert.match(ps.lines.find((l) => l.invoiceId === "s3").note, /no invoice file|No invoice file/i, "a supplier invoice without its file is flagged");
  assert.match(ps.skipped.find((x) => x.invoiceId === "s4").reason, /statement/, "a record without supplierGroup keeps the statement rule");
  assert.deepEqual(J(DD.invoiceFiles(sup[1]).map((f) => f.id)), ["p2", "p3"], "both page pictures of a two-page invoice go in the backup, never the waiver");
  assert.deepEqual(J(DD.invoiceFiles(sup[0]).map((f) => f.id)), ["p1"]);
  assert.deepEqual(J(DD.invoiceFiles(sup[2])), []);
  const UI2 = readFileSync(new URL("../src/hub/drawdraft.ts", import.meta.url), "utf8");
  assert.match(UI2, /files = i \? DD\.invoiceFiles\(i\) : \[\]/, "the backup PDF uses every invoice file of each line");
  // draw-day rule (owner 2026-12-09): a supplier invoice dated ON the last sent draw's day is new on the next draw;
  // one dated before it with the billing status the import sets (already billed) is left off
  const sent1 = [{ id: "d9", number: 9, status: "funded", requestedDate: "2026-11-23" }];
  const day = DD.plan({ draws: sent1, invoices: [
    { id: "t1", vendor: "Builders FirstSource", supplierGroup: "Builders FirstSource", invoiceNo: "9100001", invoiceDate: "2026-11-23", amount: 10, attachments: [page(1)] },
    { id: "t2", vendor: "Builders FirstSource", supplierGroup: "Builders FirstSource", invoiceNo: "9100002", invoiceDate: "2026-11-22", amount: 11, billStatus: "paid", attachments: [page(2)] },
    { id: "t3", vendor: "Rehearsal Tile", invoiceNo: "T9", invoiceDate: "2026-11-23", amount: 12, attachments: pdf }], project: {}, company: "Ultra Builders, LLC" });
  assert.equal(day.lines.find((l) => l.invoiceId === "t1").flag, "new", "supplier invoice dated on the draw day: new");
  assert.equal(day.lines.find((l) => l.invoiceId === "t3").flag, "earlier", "other bills keep the old rule");
  assert.ok(day.skipped.some((x) => x.invoiceId === "t2" && /already billed/i.test(x.reason)), "already billed supplier invoice is left off");
  // "ignore anything past 60 days" (owner 2026-12-09): rolling from today; only invoices with nothing owed
  const oldp = DD.plan({ draws: [], today: "2026-12-09", invoices: [
    { id: "o1", vendor: "Ace Hardware", supplierGroup: "Ace Hardware", invoiceNo: "A1", invoiceDate: "2026-10-09", amount: 20, paidAmount: 20, attachments: [page(1)] },
    { id: "o2", vendor: "Ace Hardware", supplierGroup: "Ace Hardware", invoiceNo: "A2", invoiceDate: "2026-10-10", amount: 21, paidAmount: 21, attachments: [page(2)] },
    { id: "o3", vendor: "Viking Rentals", supplierGroup: "Viking Rentals", invoiceNo: "V1", invoiceDate: "2026-09-16", amount: 50, apOn: true, apAmount: 40, attachments: [page(3)] },
    { id: "o4", vendor: "Builders FirstSource", supplierGroup: "Builders FirstSource", invoiceNo: "B1", invoiceDate: "2026-11-20", amount: 5, paidAmount: 5, supplierIgnored: true, attachments: [page(1)] },
    { id: "o5", vendor: "Builders FirstSource", supplierGroup: "Builders FirstSource", invoiceNo: "B2", invoiceDate: "2026-09-01", amount: 9, apOn: true, apAmount: 9, supplierIgnored: true, attachments: [page(1)] },
    { id: "o6", vendor: "Rehearsal Tile", invoiceNo: "T1", invoiceDate: "2026-09-01", amount: 7, paidAmount: 7, attachments: pdf }], project: {}, company: "Ultra Builders, LLC" });
  const oldOn = J(oldp.lines.map((l) => l.invoiceId)).sort();
  assert.ok(oldp.skipped.some((x) => x.invoiceId === "o1" && /60 days/.test(x.reason)), "paid supplier invoice dated 61 days ago: ignored");
  assert.ok(oldOn.includes("o2"), "dated exactly 60 days ago: kept");
  assert.ok(oldOn.includes("o3"), "older but money still owed: never ignored");
  assert.ok(oldp.skipped.some((x) => x.invoiceId === "o4"), "the import's supplierIgnored flag is honoured");
  assert.ok(oldOn.includes("o5"), "…but not when money is still owed");
  assert.ok(oldOn.includes("o6"), "other bills are not touched by the 60-day rule");
  assert.match(UI2, /function onePage\(\)\{ if \(fk >= files\.length\) return Promise\.resolve\(\);/);
}
console.log("drawdraft core tests passed");
