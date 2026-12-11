// Unit tests for the Estimate/Takeoff ↔ Budget vs. Actual link (owner-approved plan 2026-12-11): the trade map,
// Committed / Pending bids / Remaining, "Set up budget" preview math, vendor → line auto-assign, EAS and suppliers.
// Run: node scripts/budgetlink.test.mjs
import assert from "node:assert/strict";
import { BL_CORE_JS } from "../src/hub/budgetlink-core.ts";
import { NL } from "../src/lib/needs-rules.ts";
import { totals } from "../src/lib/estimator/model.ts";
import { HUB_PAGE } from "../src/hub/page.ts";
import { readFileSync } from "node:fs";

const BL = new Function(BL_CORE_JS + "\nreturn BL;")();
const J = (x) => JSON.parse(JSON.stringify(x));
let n = 0;
const t = (name, f) => { f(); n++; };

// the Hub's own default lines, read from the generated page the same way src/hub/projectdefaults.ts does
const dm = /const DEFAULT_CATEGORIES = (\[[\s\S]*?\])\.map\(\(\[id,name\]\) => \(\{id, name, budget:0\}\)\);/.exec(HUB_PAGE);
const DEFAULTS = (dm ? JSON.parse(dm[1]) : []).map(([id, name]) => ({ id, name, budget: 0 }));

t("default lines read from the page", () => {
  assert.ok(DEFAULTS.length >= 15, "the page still has DEFAULT_CATEGORIES");
  for (const id of ["elec", "plumb", "mech", "roof", "insul", "site", "extfin", "frame", "gc", "cont"]) assert.ok(DEFAULTS.some((c) => c.id === id), id);
});

t("the database's default lines (0053) are the page's", () => {
  const sql = readFileSync(new URL("../supabase/migrations/0053_budget_link.sql", import.meta.url), "utf8");
  const m = /budget_default_lines\(\)[\s\S]*?select '(\[[\s\S]*?\])'::jsonb/.exec(sql);
  assert.ok(m, "budget_default_lines found");
  assert.deepEqual(JSON.parse(m[1]), DEFAULTS);
  const bank = /p_ref in \(([^)]*)\)/.exec(sql)[1].match(/'([^']+)'/g).map((x) => x.slice(1, -1));
  assert.deepEqual(bank, BL.BANK_REFS, "the same bank-budget projects");
});

t("every default rule points at a real default line (or a markup line / Not placed)", () => {
  for (const r of BL.DEFAULT_RULES) {
    if (!r.code && !r.name) continue;
    if (r.kind === "markup" && r.code !== "cont") continue;   // fee / escalation / tax are added as their own lines
    const c = DEFAULTS.find((x) => x.id === r.code);
    assert.ok(c, "rule " + r.pattern + " → " + r.code);
    assert.equal(BL.norm(c.name), BL.norm(r.name), "rule name matches the line name: " + r.code);
  }
});

t("supplier and EAS words are the same as needs-rules", () => {
  assert.equal(BL.SUP.source, NL.SUP.source); assert.equal(BL.SUP.flags, NL.SUP.flags);
  for (const v of ["EAS Framing", "eas  framing llc", "Measframing", "Sparks"]) assert.equal(BL.isEas(v), NL.isEas({ vendor: v }), v);
  for (const v of ["Builders FirstSource", "Montrose Millwork", "Timberline Ace Hardware", "Viking Rentals", "England Fence", "Bruin Waste", "Fuel Express"]) assert.ok(BL.isSupplier({ vendor: v }), v);
  assert.ok(BL.isEas("EAS Framing LLC")); assert.ok(!BL.isEas("Sparks Electric"));
});

t("mapping order: category beats section beats division; company rules first; Not placed stops", () => {
  const cats = DEFAULTS;
  const own = [{ kind: "takeoff_category", pattern: "Lighting", code: "intfin", name: "" }, { kind: "csi_section", pattern: "07 3", code: "roof", name: "" }];
  assert.equal(BL.target(BL.ruleFor({ category: "Electrical", csi: "22 00 00" }).rule, cats), "elec", "category wins over the division");
  assert.equal(BL.target(BL.ruleFor({ category: "Lighting", csi: "26 51 00" }, own).rule, cats), "intfin", "company rule first");
  assert.equal(BL.target(BL.ruleFor({ category: "", csi: "07 31 13" }, own).rule, cats), "roof", "section");
  assert.equal(BL.target(BL.ruleFor({ category: "", csi: "31 23 00" }).rule, cats), "site", "division");
  assert.equal(BL.target(BL.ruleFor({ category: "Permits/Fees", csi: "01 41 00" }).rule, cats), "", "Permits/Fees is Not placed, not GC");
  assert.equal(BL.target(BL.ruleFor({ category: "Electrical Rough", csi: "" }).rule, cats), "elec", "first words of the category");
  assert.equal(BL.target(BL.ruleFor({ category: "Cabinetry", csi: "06 41 00" }).rule, cats), "", "no rule: Not placed");
  assert.equal(BL.target({ code: "x9", name: "Electrical" }, cats), "elec", "falls back to the exact name");
});

// an Appel-shaped takeoff (made-up numbers; never production data)
const tk = { id: "tk1", name: "Appel model", tax_rate: 0.08, contingency_pct: 5, fee_pct: 10, lines: [
  { line_id: "E-1", csi: "26 05 00", category: "Electrical", qty: 1, rate_cents: 2000000, basis: "material" },
  { line_id: "E-2", csi: "26 51 00", category: "Lighting", qty: 10, rate_cents: 11200, basis: "material", source_note: "Vendor quote ×1.12 esc" },
  { line_id: "P-1", csi: "22 11 00", category: "Plumbing", qty: 1, rate_cents: 1500000, basis: "sub" },
  { line_id: "S-1", csi: "31 23 00", category: "", qty: 100, rate_cents: 2500, basis: "sub" },
  { line_id: "G-1", csi: "01 41 00", category: "Permits/Fees", qty: 1, rate_cents: 500000, basis: "sub" },
  { line_id: "X-1", csi: "26 05 00", category: "Electrical", qty: 1, rate_cents: 999900, basis: "material", removed_reason: "dup" },
] };

t("spread ties out to the estimate's own total (model.ts totals)", () => {
  const sp = BL.spread(tk, DEFAULTS, []);
  const tt = totals({ tax_rate: tk.tax_rate, contingency_pct: tk.contingency_pct, fee_pct: tk.fee_pct, livable_sf: null, gross_sf: null }, tk.lines);
  const placed = Object.values(sp.byLine).reduce((a, b) => a + b, 0), np = sp.notPlaced.reduce((a, x) => a + x.cents, 0);
  assert.equal(sp.total, tt.total); assert.equal(placed + np, tt.total, "every cent is on a line or in Not placed");
  assert.equal(sp.markups.escalation, 112000 - Math.round(112000 / 1.12), "escalation built into the unit price");
  assert.equal(sp.byLine.elec, 2000000 + Math.round(112000 / 1.12), "our cost without escalation");
  assert.equal(sp.byLine.cont, tt.contingency, "contingency on its own line");
  assert.ok(sp.notPlaced.some((x) => x.line_id === "G-1"), "permits left for a person");
  assert.ok(sp.notPlaced.some((x) => x.markup === "fee"), "no fee line on the defaults: Not placed until the line is added");
});

t("preview adds fee / escalation / tax lines on a normal project; budget = our cost", () => {
  const pv = BL.preview({ ref: "appel", project: { categories: DEFAULTS }, takeoffs: [tk], proposals: [], rules: [] });
  assert.equal(pv.bank, false);
  assert.deepEqual(pv.added.map((x) => x.id).sort(), ["esc", "fee", "tax"]);
  const tt = totals({ tax_rate: tk.tax_rate, contingency_pct: tk.contingency_pct, fee_pct: tk.fee_pct, livable_sf: null, gross_sf: null }, tk.lines);
  assert.equal(Math.round(pv.total * 100) + Math.round(pv.notPlacedTotal * 100), tt.total);
  assert.equal(pv.lines.find((l) => l.id === "fee").budget, tt.fee / 100);
  assert.ok(pv.lines.find((l) => l.id === "fee").isNew);
});

t("bank budget: lines fixed, no new lines, amounts unchanged", () => {
  const cats = [{ id: "a", name: "Electrical", budget: 1234 }, { id: "b", name: "Plumbing", budget: 50 }];
  for (const [ref, project] of [["ar54", { categories: cats }], ["122-adams-way", { categories: cats }], ["x", { categories: cats, bankBudget: true }], ["y", { categories: cats, budgetSource: "Bank draw schedule" }]]) {
    const pv = BL.preview({ ref, project, takeoffs: [tk], proposals: [{ id: "p1", vendor: "Sparks", amount: 9, status: "accepted", category: "" }], links: { p1: "a" } });
    assert.equal(pv.bank, true, ref); assert.equal(pv.added.length, 0, ref);
    assert.deepEqual(pv.lines.map((l) => l.budget), [1234, 50], ref);
    assert.equal(pv.links[0].category, "a", "estimates still link to existing lines");
  }
  assert.equal(BL.isBank("other", { categories: cats }), false);
});

t("preview without a takeoff: accepted linked proposals, else unchanged", () => {
  const cats = [{ id: "elec", name: "Electrical", budget: 100 }, { id: "plumb", name: "Plumbing", budget: 70 }];
  const pv = BL.preview({ ref: "p", project: { categories: cats }, takeoffs: [], proposals: [
    { id: "a", vendor: "Sparks", amount: 300, status: "accepted", category: "elec" },
    { id: "b", vendor: "Volt", amount: 900, status: "open", category: "elec" }] });
  assert.deepEqual(pv.lines.map((l) => [l.id, l.budget, l.from]), [["elec", 300, "proposals"], ["plumb", 70, ""]], "open bids never set a budget");
});

t("rollup: committed, pending range (never summed), remaining = budget - max(committed, invoiced)", () => {
  const cats = [{ id: "elec", name: "Electrical", budget: 1000 }, { id: "plumb", name: "Plumbing", budget: 500 }];
  const est = [
    { id: "1", vendor: "Sparks", status: "accepted", amount: 300, category: "elec" },
    { id: "2", vendor: "Volt", status: "open", amount: 700, category: "elec" },
    { id: "3", vendor: "Amp", status: "open", amount: 500, category: "elec" },
    { id: "4", vendor: "Old", status: "declined", amount: 9999, category: "elec" },
    { id: "5", vendor: "Drip", status: "open", amount: 50, category: "" }];
  const inv = [{ id: "i1", vendor: "Drip", amount: 600, paidAmount: 600, category: "plumb" }, { id: "i2", vendor: "Nobody", amount: 40, category: "" }];
  const r = J(BL.rollup({ categories: cats, estimates: est, invoices: inv }));
  const e = r.rows.find((x) => x.id === "elec"), p = r.rows.find((x) => x.id === "plumb");
  assert.deepEqual([e.committed, e.pending.n, e.pending.lo, e.pending.hi, e.remaining], [300, 2, 500, 700, 700]);
  assert.deepEqual([p.invoiced, p.paid, p.remaining], [600, 600, -100], "invoiced over budget shows negative");
  assert.equal(r.orphan.est.length, 1); assert.equal(r.orphan.inv.length, 1);
  assert.equal(r.total.remaining, 1500 - 300 - 600 - 40);
});

const cats = [{ id: "elec", name: "Electrical" }, { id: "plumb", name: "Plumbing" }];
t("vendor → line: exactly one accepted proposal → auto; none → nothing; several → a person", () => {
  const est = [{ id: "e1", vendor: "Sparks, Inc.", status: "accepted", amount: 100, category: "elec" },
    { id: "e2", vendor: "Drip LLC", status: "accepted", amount: 100, category: "plumb" },
    { id: "e3", vendor: "Drip, LLC", status: "accepted", amount: 50, category: "elec" },
    { id: "e4", vendor: "Volt", status: "open", amount: 100, category: "elec" }];
  assert.deepEqual(J(BL.forBill({ invoice: { vendor: "SPARKS", amount: 10 }, estimates: est, categories: cats }).set), { category: "elec", estimateId: "e1", lineAuto: true });
  assert.equal(BL.forBill({ invoice: { vendor: "Volt" }, estimates: est, categories: cats }).set, undefined, "an open bid never assigns a bill");
  assert.equal(BL.forBill({ invoice: { vendor: "Volt" }, estimates: est, categories: cats }).ask, undefined);
  const amb = BL.forBill({ invoice: { vendor: "Drip", invoiceNo: "7", amount: 25 }, estimates: est, categories: cats, path: "projects/p/invoices/i9", now: "2026-12-11T00:00:00Z" });
  assert.equal(amb.set, undefined); assert.equal(amb.ask.kind, "assign"); assert.equal(amb.ask.dismissKey, "assign|line|projects/p/invoices/i9");
  assert.deepEqual(amb.ask.candidates.sort(), ["elec", "plumb"]);
  assert.deepEqual(J(BL.forBill({ invoice: { vendor: "Sparks", category: "plumb" }, estimates: est, categories: cats })), {}, "a bill already on a line is never touched");
});

t("EAS Framing is never matched; suppliers are never asked about", () => {
  const est = [{ id: "e1", vendor: "EAS Framing", status: "accepted", amount: 100, category: "elec" },
    { id: "b1", vendor: "Builders FirstSource", status: "accepted", amount: 1, category: "elec" },
    { id: "b2", vendor: "Builders FirstSource", status: "accepted", amount: 1, category: "plumb" }];
  assert.deepEqual(J(BL.vendorLine({ vendor: "EAS Framing LLC", estimates: est, categories: cats })), { kind: "eas" });
  const e = BL.forBill({ invoice: { vendor: "EAS Framing" }, estimates: est, categories: cats });
  assert.equal(e.set, undefined); assert.equal(e.ask, undefined);
  const s = BL.forBill({ invoice: { vendor: "Builders FirstSource" }, estimates: est, categories: cats, path: "x" });
  assert.equal(s.set, undefined); assert.equal(s.ask, undefined, "ambiguous supplier bill stays in Not on a line yet");
  const g = BL.forBill({ invoice: { vendor: "Some Yard", supplierGroup: "Lumber" }, estimates: [{ id: "y1", vendor: "Some Yard", status: "accepted", category: "elec" }, { id: "y2", vendor: "Some Yard", status: "accepted", category: "plumb" }], categories: cats, path: "x" });
  assert.equal(g.ask, undefined, "a supplier group is a supplier too");
});

t("suggest: one line for the whole takeoff, else nothing", () => {
  assert.equal(BL.suggest(tk.lines.filter((l) => l.category === "Electrical" || l.category === "Lighting"), DEFAULTS, []), "elec");
  assert.equal(BL.suggest(tk.lines, DEFAULTS, []), "", "mixed trades: no guess");
});

console.log("budgetlink: " + n + " tests passed");
