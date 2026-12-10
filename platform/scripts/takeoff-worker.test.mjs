// node scripts/takeoff-worker.test.mjs — the AI takeoff worker's local checks (scripts/takeoff-worker.mjs). Made-up data only.
import assert from "node:assert/strict";
import { DRAFT_END, askSubDrafts, bookCents, bookRows, checkResult, mergeParts, ownCrew, searchBook } from "./takeoff-worker.mjs";

const ITEM = "44e00000-0000-0000-0000-00000000000a";
const book = bookRows([[ITEM, "06", "06 11 00", "Lumber", "2x6x16 SPF #2", "EA", 5, 9.85, 9.9, 10.1, "2026-11-20", false],
  ["44e00000-0000-0000-0000-00000000000c", "07", "07 62 00", "Roofing", "Drip edge", "LF", 0, null, null, null, null, false]]);
assert.deepEqual(bookCents(book[0]), [985, 990, 1010]);
assert.equal(searchBook(book, ["2x6"]).length, 1);
assert.equal(searchBook(book, ["drip", "LF"])[0].name, "Drip edge");

const good = {
  plan_set_label: "Permit set rev B",
  lines: [
    { line_id: "P05-001", csi: "06 11 00", category: "Framing", description: "2x6 studs", qty: 100, unit: "EA", rate_cents: 985, cost_source: "DB INVOICE", confidence: "high", basis: "material",
      plan_ref: "A2.1 p.1", takeoff_math: "40 LF wall / 16in oc", source_note: "Cost book 2x6x16 SPF #2 median $9.85", trace: { item_id: ITEM } },
    { line_id: "P03-001", csi: "03 30 00", category: "Concrete", description: "Footings (Needs input: footing schedule unreadable)", unit: "CY", confidence: "low", cost_source: "ALLOWANCE", plan_ref: "S1.1 p.4" },
    { line_id: "P09-001", csi: "22 00 00", category: "Plumbing", description: "Plumbing rough-in allowance", qty: 1, unit: "LS", rate_cents: 1500000, cost_source: "ALLOWANCE", confidence: "low", basis: "allowance",
      source_note: "ALLOWANCE | scaled by fixture count", ask_sub: true, ask_sub_trade: "Plumbing", ask_sub_question: "Price rough-in for 3 baths per P1.1?", plan_ref: "P1.1" },
  ],
  notes: [{ kind: "rfi", pkg: "P03", label: "RFI-1", body: "Footing schedule on S1.1 is unreadable; send a clean copy.", line_ids: ["P03-001"] }],
};
const ok = checkResult(good, book);
assert.deepEqual(ok.errors, [], "a good result passes");

const bad = (patch, why, re) => {
  const r = structuredClone(good); patch(r);
  const c = checkResult(r, book);
  assert.ok(c.errors.some((e) => re.test(e)), `${why}: ${JSON.stringify(c.errors)}`);
};
bad((r) => { delete r.lines[0].source_note; }, "priced line without a source", /where the price came from/);
bad((r) => { delete r.lines[0].trace; }, "cost-book price without its item", /name its cost-book item/);
bad((r) => { r.lines[0].trace.item_id = "44e00000-0000-0000-0000-0000000000ff"; }, "item not in the book", /not in this company's cost book/);
bad((r) => { r.lines[0].rate_cents = 1100; }, "a price the book doesn't have (invented / adjusted)", /isn't one of the cost book's prices/);
bad((r) => { r.lines[0].unit = "LF"; }, "unit differs from the book", /differs from the cost book/);
bad((r) => { r.lines[1].confidence = "med"; }, "Needs-input line not low", /must be low/);
bad((r) => { r.notes = []; }, "low line without RFI or Ask subs", /needs an RFI note/);
bad((r) => { r.lines[2].ask_sub_question = ""; }, "Ask subs without a question", /trade and a question/);
bad((r) => { r.lines[2].ask_sub_trade = "EAS Framing"; }, "our own crew as a sub", /our own crew/);
bad((r) => { r.lines[0].description = "Card 4111 1111 1111 1111"; }, "C3 text", /tax-ID shaped/);
bad((r) => { r.lines[1].line_id = "P05-001"; }, "a line id twice", /used twice/);
bad((r) => { r.lines[0].csi = "061100"; }, "CSI format", /CSI/);
bad((r) => { r.lines[0].takeoff_math = "=A1*2"; }, "formula in takeoff math", /formula/);
bad((r) => { r.notes[0].line_ids = ["P03-999"]; }, "a note naming a missing line", /isn't in the result/);

assert.ok(ownCrew("EAS Framing") && ownCrew("eas") && ownCrew("Ultra Builders LLC") && !ownCrew("Eastside Plumbing"));

const merged = mergeParts([{ plan_set_label: "Set B", lines: [good.lines[0]], notes: [], summary: { sheets: 12 } }, { lines: good.lines.slice(1), notes: good.notes }]);
assert.equal(merged.lines.length, 3); assert.equal(merged.notes.length, 1); assert.equal(merged.summary.sheets, 12); assert.equal(merged.plan_set_label, "Set B");
assert.throws(() => mergeParts([{ lines: [good.lines[0]] }, { lines: [good.lines[0]] }]), /two parts/);

const drafts = askSubDrafts({ ...good, lines: [...good.lines, { ...good.lines[2], line_id: "P05-009", ask_sub_trade: "EAS Framing" }] }, { project_name: "Job One" });
assert.equal(drafts.length, 1, "one draft per trade, never our own crew");
assert.equal(drafts[0].trade, "Plumbing");
assert.ok(drafts[0].body.trimEnd().endsWith(DRAFT_END), "every draft ends with the review line");
assert.ok(!/\$|15,?000|1500000/.test(drafts[0].body), "no prices of ours in a sub's e-mail");
assert.ok(/Job One/.test(drafts[0].subject));

console.log("takeoff-worker: all checks passed");
