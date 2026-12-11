// Unit tests for the "Budget line" type-ahead (owner request 2026-12-11; src/hub/linepick-core.ts, the route
// src/app/api/hub/budget/lines, DATA-MAP §8an "Budget line names"): name matching, dedupe, Title Case, the
// suggestions list ("+ Add" / "from your list" / the bank note), the new line's id, the company list, and the
// bank-budget refusal. Made-up names only.
// Run: node --no-warnings scripts/linepick.test.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { LP_CORE_JS, LP_UI_JS, LP_GLOBAL_JS } from "../src/hub/linepick-core.ts";
import { BL_CORE_JS } from "../src/hub/budgetlink-core.ts";
import { noC3 } from "./costbook-import.mjs";   // the scripts' copy of private.no_c3 (rule for rule)

const LP = new Function(LP_CORE_JS + "\nreturn LP;")();
const BL = new Function(BL_CORE_JS + "\nreturn BL;")();
let n = 0;
const t = (name, f) => { try { f(); n++; } catch (e) { console.error("FAIL " + name); throw e; } };
const root = new URL("..", import.meta.url);
const read = (p) => readFileSync(new URL(p, root), "utf8");

t("Title Case", () => {
  const cases = [["garage doors", "Garage Doors"], ["GARAGE DOORS", "Garage Doors"], ["  garage   doors ", "Garage Doors"],
    ["doors and windows", "Doors and Windows"], ["doors/windows", "Doors/Windows"], ["HVAC repairs", "HVAC Repairs"], ["GC FEE", "GC Fee"],
    ["McNeil trim", "McNeil Trim"], ["r-38 insulation", "R-38 Insulation"], ["2x4 lumber", "2x4 Lumber"], ["the gutters", "The Gutters"],
    ["puertas de garaje", "Puertas de Garaje"], ["señal y alarma", "Señal y Alarma"], ["Garage Doors", "Garage Doors"]];
  for (const [a, b] of cases) assert.equal(LP.titleCase(a), b, a);
});

t("matching key ignores case, accents, & / and, punctuation", () => {
  assert.equal(LP.key("Garage Doors"), LP.key("garage doors"));
  assert.equal(LP.key("GARAGE-DOORS"), LP.key("garage doors"));
  assert.equal(LP.key("Doors & Windows"), LP.key("doors and windows"));
  assert.equal(LP.key("Señal"), LP.key("senal"));
  assert.notEqual(LP.key("Garage Doors"), LP.key("Garage Door Openers"));
  // the same words budgetlink-core uses for the trade map (one rule for "is this the same line")
  for (const x of ["Windows & Doors", "HVAC / Mechanical", "Exterior Finishes & Landscaping"]) assert.equal(LP.key(x), BL.norm(x), x);
});

const CATS = [{ id: "windows", name: "Windows & Doors", budget: 0 }, { id: "elec", name: "Electrical", budget: 26000 }, { id: "u-garage-doors", name: "Garage Doors", budget: 0 }];

t("dedupe: a line with that name (any case) is found, not added again", () => {
  assert.equal(LP.findLine(CATS, "garage doors").id, "u-garage-doors");
  assert.equal(LP.findLine(CATS, "GARAGE DOORS ").id, "u-garage-doors");
  assert.equal(LP.findLine(CATS, "windows and doors").id, "windows");
  assert.equal(LP.findLine(CATS, "Gutters"), null);
  const p = LP.planAdd({ project: { categories: CATS }, name: "garage DOORS", bank: false });
  assert.deepEqual([p.existed, p.line.id, p.categories], [true, "u-garage-doors", undefined]);
});

t("planAdd: a new line goes on the project at $0 with a new stable id, every other line kept whole", () => {
  const p = LP.planAdd({ project: { categories: CATS.slice(0, 2) }, name: "garage doors", bank: false });
  assert.equal(p.existed, false);
  assert.deepEqual(p.line, { id: "u-garage-doors", name: "Garage Doors", code: "", group: "", note: "", budget: 0 });
  assert.equal(p.categories.length, 3);
  assert.deepEqual(p.categories.slice(0, 2), CATS.slice(0, 2), "existing lines (and their budgets) untouched");
  assert.equal(LP.planAdd({ project: { categories: CATS.slice(0, 2) }, name: "Garage Doors", bank: false }).line.id, "u-garage-doors", "the same id every time for the same name");
  // a project that never saved its own lines starts from the Hub's defaults
  const d = LP.planAdd({ project: {}, defaults: [{ id: "elec", name: "Electrical", budget: 0 }], name: "Gutters", bank: false });
  assert.deepEqual(d.categories.map((c) => c.id), ["elec", "u-gutters"]);
});

t("new ids: unique on the project, the Hub's id shape, never reused", () => {
  const ids = [{ id: "u-garage-doors" }, { id: "u-garage-doors-2" }];
  assert.equal(LP.newId("Garage Doors", ids), "u-garage-doors-3");
  assert.equal(LP.newId("!!!", []), "u-line");
  const long = LP.newId("A".repeat(80), []);
  assert.ok(/^[A-Za-z0-9_.~:@+-]{1,80}$/.test(long) && long.length <= 42, long);
  assert.ok(/^[A-Za-z0-9_.~:@+-]{1,80}$/.test(LP.newId("Puertas de Garaje (señal)", [])));
});

t("bank-budget projects: no new lines (ar54, 122-adams-way, marked, or a bank budget source)", () => {
  for (const [ref, proj] of [["ar54", {}], ["122-adams-way", {}], ["p9", { bankBudget: true }], ["p8", { budgetSource: "First Bank draw budget" }]]) {
    const bank = BL.isBank(ref, proj);
    assert.equal(bank, true, ref);
    const p = LP.planAdd({ project: { ...proj, categories: CATS.slice(0, 2) }, name: "Garage Doors", bank });
    assert.deepEqual(p, { error: "bank" }, ref);
    // picking one of the bank's own lines by typing its name still works (nothing is added)
    assert.equal(LP.planAdd({ project: { ...proj, categories: CATS.slice(0, 2) }, name: "electrical", bank }).existed, true);
  }
  assert.equal(BL.isBank("p1", { bankBudget: false }), false);
  // the type-ahead shows the note instead of "+ Add"
  const s = LP.suggest({ lines: [{ id: "elec", label: "Electrical", name: "Electrical" }], q: "garage doors", bank: true, canAdd: true });
  assert.deepEqual([s.items.length, s.bank], [0, true]);
  const sb = LP.suggest({ lines: [{ id: "elec", label: "Electrical", name: "Electrical" }], names: ["Garage Doors"], q: "gar", bank: true, canAdd: true });
  assert.deepEqual([sb.items.length, sb.bank], [0, true], "no \"from your list\" names on a bank project (they would be new lines)");
  assert.deepEqual(LP.suggest({ lines: [{ id: "elec", label: "Electrical", name: "Electrical" }], q: "elec", bank: true }).items.map((i) => i.id), ["elec"], "the bank's own lines still filter");
  // …and the server asks the same question (route reads BL.isBank and refuses "bank" before writing)
  const route = read("src/app/api/hub/budget/lines/route.ts");
  assert.ok(/LP\.planAdd\(\{[^}]*bank: BL\.isBank\(ref, d\)/.test(route), "route passes BL.isBank to planAdd");
  assert.ok(route.indexOf('if (plan.error) return fail(') < route.indexOf('hub_write_checked", { p_company: c.cid, p_path: "projects/"'), "refused before any write");
});

t("names: empty, too long, card / bank / tax-ID shaped are refused (no C3)", () => {
  assert.deepEqual(LP.planAdd({ project: { categories: [] }, name: "   " }), { error: "empty" });
  assert.deepEqual(LP.planAdd({ project: { categories: [] }, name: "—" }), { error: "empty" });
  assert.deepEqual(LP.planAdd({ project: { categories: [] }, name: "x".repeat(81) }), { error: "long" });
  for (const bad of ["Acct 123456789012", "123-45-6789", "EIN 12-3456789", "Doors 4111 1111 1111 1111", "021000021"]) {
    assert.deepEqual(LP.planAdd({ project: { categories: [] }, name: bad }), { error: "c3" }, bad);
  }
  // the browser copy of private.no_c3 agrees with the scripts' copy (costbook-import.mjs) on every sample
  for (const x of ["Garage Doors", "Acct 123456789012", "123-45-6789", "EIN 12-3456789", "021000021", "Lot 12 fence", "Invoice 123456789", "Unit 4B"]) {
    assert.equal(LP.noC3(x), noC3(x), x);
  }
  assert.equal(LP.checkName("garage doors​\n").name, "Garage Doors", "invisible characters and newlines tidied");
});

t("suggestions: typing filters the lines; the list marks company names; + Add only when nothing matches", () => {
  const lines = [{ id: "windows", label: "Windows & Doors", name: "Windows & Doors" }, { id: "elec", label: "26 Electrical", name: "Electrical" }];
  const fixed = [{ id: "", label: "Not on a line yet" }];
  const all = LP.suggest({ lines, fixed, names: ["Gutters", "Garage Doors", "electrical"], q: "", canAdd: true });
  assert.deepEqual(all.items.map((i) => i.kind + ":" + (i.id ?? i.name)), ["fixed:", "line:windows", "line:elec", "list:Garage Doors", "list:Gutters"],
    "empty box: everything; a list name already on the project isn't repeated");
  const g = LP.suggest({ lines, fixed, names: [], q: "Garage", canAdd: true });
  assert.deepEqual(g.items.map((i) => i.kind), ["add"]);
  assert.equal(g.items[0].name, "Garage");
  const gd = LP.suggest({ lines, fixed, names: [], q: "garage doors", canAdd: true });
  assert.equal(gd.items.at(-1).kind, "add"); assert.equal(gd.items.at(-1).name, "Garage Doors", "Title Case");
  const listed = LP.suggest({ lines, fixed, names: ["Garage Doors"], q: "gar", canAdd: true });
  assert.deepEqual(listed.items.map((i) => i.kind + ":" + i.name), ["list:Garage Doors"], "from your list, and no + Add next to it");
  const elec = LP.suggest({ lines, fixed, names: [], q: "ELEC", canAdd: true });
  assert.deepEqual(elec.items.map((i) => i.id), ["elec"], "case-insensitive; matches the name under a code");
  const exact = LP.suggest({ lines, fixed, names: [], q: "windows and doors", canAdd: true });
  assert.deepEqual([exact.exact, exact.items.map((i) => i.kind)], [true, ["line"]], "an existing line is never offered as new");
  assert.equal(LP.suggest({ lines, fixed, names: [], q: "Garage Doors", canAdd: false }).items.length, 0, "no + Add for someone who can't add");
  assert.equal(LP.suggest({ lines, fixed, names: [], q: "123-45-6789", canAdd: true }).items.length, 0, "no + Add for a tax-ID shape");
  const pre = LP.suggest({ lines: [{ id: "a", label: "Doors & Hardware", name: "Doors & Hardware" }, { id: "b", label: "Garage Doors", name: "Garage Doors" }], q: "gar" });
  assert.equal(pre.items[0].id, "b", "names starting with what was typed come first");
});

t("the company list: names only, once each (any case), sorted, capped, removable", () => {
  let r = LP.addName([], "Garage Doors");
  assert.deepEqual(r, { names: ["Garage Doors"], added: true, full: false });
  r = LP.addName(r.names, "garage doors"); assert.equal(r.added, false); assert.equal(r.names.length, 1);
  r = LP.addName(r.names, "Awnings"); assert.deepEqual(r.names, ["Awnings", "Garage Doors"]);
  assert.deepEqual(LP.removeName(r.names, "GARAGE DOORS"), { names: ["Awnings"], removed: true });
  assert.deepEqual(LP.removeName(r.names, "Nope").removed, false);
  const big = Array.from({ length: LP.LIST_MAX }, (_, i) => "Line " + i);
  assert.deepEqual(LP.addName(big, "One More").full, true);
  assert.deepEqual(LP.namesOf({ names: ["a", 5, null, "A", { x: 1 }, "x".repeat(81), " b "] }), ["a", "b"], "junk in the record is ignored");
  assert.deepEqual(LP.namesOf(null), []);
});

t("browser code: parses, builds rows with createElement / textContent only, combobox roles", () => {
  new Function("var window = {}, document = {};" + LP_GLOBAL_JS);
  assert.ok(!/innerHTML|outerHTML|insertAdjacentHTML|document\.write/.test(LP_UI_JS + LP_CORE_JS), "no raw-HTML sinks");
  for (const x of ['"role", "combobox"', '"aria-autocomplete", "list"', '"aria-expanded"', '"aria-controls"', '"aria-activedescendant"', '"role", "listbox"', '"role", "option"', '"aria-live", "polite"'])
    assert.ok(LP_UI_JS.includes(x), x);
  for (const k of ["ArrowDown", "ArrowUp", "Enter", "Escape", "Tab", "Delete"]) assert.ok(LP_UI_JS.includes('"' + k + '"'), k);
  // motion: tokens only (docs/design/MOTION.md), hover only with a mouse, nothing moves with Reduce Motion
  const style = read("src/hub/linepick-core.ts").split("export const LP_STYLE")[1].split("</style>")[0];
  for (const d of (style.match(/transition:[^;}]*/g) || []).filter((x) => x !== "transition:none")) assert.ok(/var\(--dur-[a-z]+,[^)]*\) var\(--ease-out/.test(d), d);
  assert.ok(/@media \(hover:hover\) and \(pointer:fine\)/.test(style) && /prefers-reduced-motion:reduce/.test(style));
  assert.ok(/max-width:640px\)\{\.ublp-in\{font-size:16px/.test(style), "16px on phones (no zoom on focus)");
});

t("every place that picks a budget line uses the type-ahead", () => {
  const require = createRequire(import.meta.url);
  const { hubCode } = require("./hub-code.cjs");
  const all = hubCode().files.map((f) => f.body).join("\n");
  assert.ok(all.includes('ubLineBox($("#e-cat"))'), "the Hub's proposal form");
  assert.ok(all.includes('#ub-bl-wrap select[data-bl-to]'), "Not on a line yet → Assign");
  assert.ok(all.includes('select[data-bl-link], select[data-bl-place]') && all.includes("ubPickEnh()"), "Set up budget rows");
  assert.ok(all.includes('db.doc("ops/budget-line-names")'), "the company list, read live");
  const est = read("src/hub/estimator.ts"), imp = read("src/hub/takeoffimport.ts");
  assert.ok(/UBLinePick\.enhance\(prf\.elements\.category/.test(est), "Estimate / Takeoff proposal form");
  assert.ok(/UBLinePick\.enhance\(s, \{/.test(imp) && imp.includes("addPendingLine(X)"), "the upload dialog (added on Import)");
});

t("words in English and Spanish", () => {
  const en = read("src/lib/i18n/en.ts"), es = read("src/lib/i18n/es.ts");
  const keys = [...en.matchAll(/"(hub\.lp\.[a-zA-Z.]+)":/g)].map((m) => m[1]);
  assert.ok(keys.length >= 20, String(keys.length));
  for (const k of keys) assert.ok(es.includes(`"${k}":`), "es " + k);
  assert.ok(es.includes('"hub.lp.bank": "Este proyecto usa las líneas del banco. Elija la más parecida."'));
  assert.ok(en.includes('"hub.lp.bank": "This project uses the bank\'s lines. Pick the closest one."'));
});

console.log(`linepick: ${n} tests passed`);
