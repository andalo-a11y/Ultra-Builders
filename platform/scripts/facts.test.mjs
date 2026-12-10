// Unit tests for readable project lines (owner OK 2026-12-10, docs/plans/project-notes-cleanup.md):
// the one-liner (src/hub/factline.ts), the street-address cut shared with the website (src/lib/short-address.ts), and
// that every Hub page variant really carries the Project facts hooks (staff) or only the header part (guests).
// Made-up data only.   node scripts/facts.test.mjs
import assert from "node:assert/strict";
import vm from "node:vm";
import { createRequire } from "node:module";
import { FACT_LINE_JS } from "../src/hub/factline.ts";
import { shortAddress } from "../src/lib/short-address.ts";

const ctx = { window: {} }; vm.createContext(ctx);
vm.runInContext(FACT_LINE_JS + ";this.line = ubFactLine; this.addr = ubShortAddr;", ctx);
const { line, addr } = ctx;
let n = 0; const ok = (a, b, why) => { assert.equal(a, b, why); n++; };

// an old paragraph in `address` never comes through: only the street part
const PARA = "1 Test Lane, Telluride, CO 81435 (lot not found) · owner Pat Example · General Contracting Agreement, cost-plus 12% · permits BLD-1";
ok(addr(PARA), "1 Test Lane, Telluride, CO 81435", "street part of a paragraph");
ok(addr("9 Elm St, Mountain Village, CO 81435 — owner Some LLC; Town permit BLD-2"), "9 Elm St, Mountain Village, CO 81435", "em dash cut");
ok(addr("Lot 5, Some Ranch  ·  Telluride, Colorado 81435  ·  County"), "Lot 5, Some Ranch", "double-spaced dot cut");
ok(addr("7 Oak Rd, Town, CO 81435 - Lot 3 · owner X"), "7 Oak Rd, Town, CO 81435 - Lot 3", "hyphen before a lot is kept");
ok(addr("A".repeat(200)).length, 90, "at most 90 characters");
ok(addr(null), "", "no address");
for (const s of [PARA, "x — y", "a; b", "Lot (1)", "short", "", "A".repeat(150), "Line one\nline two"]) { ok(shortAddress(s), addr(s), "website cut = Hub cut: " + s.slice(0, 20)); }

// no facts yet: the street address (or the type), never the paragraph
ok(line({ name: "1 Test Lane", address: PARA }, true), "1 Test Lane, Telluride, CO 81435", "no facts → street address");
ok(line({ name: "1 Test Lane", address: "1 Test Lane" }, false), "", "address equal to the name → nothing");
ok(line({ name: "X", address: "", type: "Remodel" }, false), "Remodel", "type when there is no address");
// with facts: owner · type (+ fee for money people) · Now / open permit
const p = { name: "1 Test Lane", address: "1 Test Lane, Telluride, CO 81435",
  facts: { owner: { name: "Pat Example" }, contract: { type: "T&M" }, permits: [{ no: "BLD-9", status: "Finaled and Closed 11/10/2026" }, { no: "BLD-10", status: "issued" }] },
  factsMoney: { feePct: 25 } };
ok(line(p, true), "Owner: Pat Example · T&M + 25% · Permit BLD-10", "money line skips a closed permit");
ok(line(p, false), "Owner: Pat Example · T&M · Permit BLD-10", "field line has no fee");
ok(line({ ...p, factsMoney: undefined }, true), "Owner: Pat Example · T&M · Permit BLD-10", "money person, no money facts");
ok(line({ ...p, facts: { ...p.facts, status: "Building final 12/10/2026" } }, false), "Owner: Pat Example · T&M · Building final 12/10/2026", "Now wins over the permit");
ok(line({ ...p, facts: { contract: {} }, factsMoney: { feePct: 12.5 } }, true), "+ 12.5%", "fee alone");
ok(line({ ...p, facts: { owner: { name: "N".repeat(100) }, contract: { type: "Cost-plus" }, status: "S".repeat(60) } }, true).length <= 70, true, "at most 70 characters");
ok(line({ ...p, facts: { owner: { name: "N".repeat(100) }, contract: { type: "Cost-plus" } } }, true).includes("…"), true, "long owner cut with …");
ok(line({ ...p, facts: "Owner: text" }, true), "1 Test Lane, Telluride, CO 81435", "facts that aren't an object are ignored");
ok(line({ ...p, facts: { owner: { name: "<img src=x onerror=alert(1)>" } } }, false), "Owner: <img src=x onerror=alert(1)>", "text stays text (callers use textContent)");
// translated labels through window.UBL
const es = { window: { UBL: (k) => ({ "hub.facts.ownerIs": "Dueño:", "hub.facts.permitNo": "Permiso" }[k] || k) } }; vm.createContext(es);
vm.runInContext(FACT_LINE_JS + ";this.line = ubFactLine;", es);
ok(es.line(p, false), "Dueño: Pat Example · T&M · Permiso BLD-10", "Spanish labels");

// every staff page variant carries the facts hooks; guest variants only the short header
const require = createRequire(import.meta.url);
const { hubCode } = require("./hub-code.cjs");
const { files } = hubCode();
const staff = files.filter((f) => f.body.includes("__ubFactsEdit")), withLine = files.filter((f) => f.body.includes("function ubFactLine"));
assert.ok(staff.length > 0, "no Hub file carries the Project facts card"); n++;
assert.ok(staff.every((f) => f.body.includes("ub-facts-slot") && f.body.includes("__ubFactsSave(project)") && f.body.includes("__ubShortLender")), "a staff file misses a facts hook"); n++;
assert.ok(withLine.length > 0 && files.some((f) => f.body.includes("loadCof")), "All Projects / picker lines missing"); n++;
assert.ok(!files.some((f) => /\$\("#tb-addr"\)\.title = project\.address/.test(f.body)), "a page still puts the full address in the header tooltip"); n++;
console.log(`facts tests passed (${n} checks)`);
