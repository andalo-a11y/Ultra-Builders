// Unit tests for the structured-notes parser (src/lib/notefmt.ts; owner 2026-12-09). The Hub page runs the same
// function through parseNote.toString(), so every case is also run that way (in a bare VM context: proves it is
// self-contained). Made-up and owner-screenshot text only.
import assert from "node:assert/strict";
import vm from "node:vm";
import { parseNote, noteToText } from "../src/lib/notefmt.ts";

const ctx = {}; vm.createContext(ctx); vm.runInContext("var P = " + parseNote.toString() + ";", ctx);
const both = (t, f, split) => {
  const a = parseNote(t, f, split), b = JSON.parse(JSON.stringify(ctx.P(t, f, split)));
  assert.deepEqual(b, JSON.parse(JSON.stringify(a)), "browser copy (toString) gives the same result");
  return a;
};
const sec = (p, k) => (p.sections.find((s) => s.key === k) || { items: [] }).items;
const flat = (p) => p.sections.flatMap((s) => s.items.flatMap((i) => [i.label, i.text, ...i.parts])).join(" ");
const words = (s) => s.replace(/https?:\/\/\S+/g, "").replace(/\b(Facts?|Assumptions?|Opinion|facts|assumptions)\b/g, "").replace(/[—:;·•\s]+/g, " ").trim();

// 1. the owner's first screenshot
const RFI = `Facts: On 11/6/2026 Steven Hendricks emailed Ricky (cc Nicole) two discrepancies: (1) arch sheets A2.1/A2.2 show 100'-0" and 89'-0" (11 ft) vs 10 ft. (2) garage top of slab 101'-0" vs 100'-0" (S1-A/B/C). He asked Ken/Ty for a ceiling plan. No reply through 12/6. Tracked as RFI-1. Assumptions: replies may exist in Nicole's or the architect's mailbox. Opinion: resolve before footings/walls are formed.`;
let p = both(RFI, null, true);
assert.deepEqual(p.sections.map((s) => s.key), ["facts", "assumptions", "opinion"]);
assert.equal(sec(p, "facts").length, 6);
assert.match(sec(p, "facts")[1].text, /^\(1\) arch sheets A2\.1\/A2\.2 show/);
assert.match(sec(p, "facts")[2].text, /^\(2\) garage top of slab/);
assert.equal(sec(p, "assumptions")[0].text, "replies may exist in Nicole's or the architect's mailbox.");
assert.equal(sec(p, "opinion")[0].text, "resolve before footings/walls are formed.");
assert.equal(words(flat(p)).replace(/\s+/g, ""), words(RFI).replace(/\s+/g, ""), "nothing dropped, nothing added");

// 2. the second screenshot, written lowercase with dashes, a Source: inside the text
const BRUIN = `facts — account 48943 is the 122 Adams Way site (invoice 2797426, $321, site 489430001); $321 paid 11/10/2026. assumptions: it may pay the next invoice, or be a second payment of 2797426. Opinion: check the Bruin portal for account 48943 Source: https://mail.google.com/mail/?authuser=x#all/1`;
p = both(BRUIN, null, true);
assert.deepEqual(p.sections.map((s) => s.key), ["facts", "assumptions", "opinion"]);
assert.deepEqual(sec(p, "facts").map((i) => i.text), ["account 48943 is the 122 Adams Way site (invoice 2797426, $321, site 489430001)", "$321 paid 11/10/2026."]);
assert.equal(sec(p, "opinion")[0].text, "check the Bruin portal for account 48943");
assert.deepEqual(p.sources, ["https://mail.google.com/mail/?authuser=x#all/1"]);

// 3. labelled lines (the 12/08 short form), "Assumptions: none · Opinion: …" on one line, long lists split on " · "
const PAY = `Facts: Draw 24 R1 ($115,505.86) funded 11/16\nPaid 11/16: Highmark 1691 $21,026.32 ck 1621 · Prospect 11334 $2,675.38 ck 1622 · Service Pros PROG-4 $423 ck 1624 · TCM 081926 $52,000 ck 1625\nUnpaid: Bruin 2621252 $219.35\nAssumptions: none · Opinion: Bruin may have been paid through its portal\nSource: https://app.qbo.intuit.com/app/bill?txnId=1`;
p = both(PAY, null, true);
assert.deepEqual(sec(p, "facts").map((i) => i.label), ["", "Paid 11/16", "Unpaid"]);
assert.equal(sec(p, "facts")[1].parts.length, 4);
assert.equal(sec(p, "facts")[1].parts[0], "Highmark 1691 $21,026.32 ck 1621");
assert.equal(sec(p, "assumptions")[0].text, "none");
assert.equal(sec(p, "opinion")[0].text, "Bruin may have been paid through its portal");
assert.deepEqual(p.sources, ["https://app.qbo.intuit.com/app/bill?txnId=1"]);
// without split (record notes): one line per label, nothing cut
assert.equal(both(PAY, null, false).sections[0].items[1].text.split(" · ").length, 4);

// 4. record notes with labels and no section words
p = both("Proof: Result passed · 12/03 · inspector not named · report PDF\nFile: report.pdf\nDate fixed 12/03: was 12/13 (typo)", null, false);
assert.deepEqual(p.sections.map((s) => s.key), ["details"]);
assert.deepEqual(p.sections[0].items.map((i) => i.label), ["Proof", "File", "Date fixed 12/03"]);
assert.equal(p.rich, true);
// a short plain sentence stays as it is; a time is not a label
assert.equal(both("Called the county, waiting.", null, false).rich, false);
assert.equal(both("Meeting at 10:30 with the owner", null, false).sections[0].items[0].label, "");
// no cut after abbreviations or inside numbers
p = both("Facts: approx. 12 ft at St. Regis per No. 5 drawing. Paid $1,234.50 on 11.5 hrs. Next step e.g. Ken", null, true);
assert.deepEqual(sec(p, "facts").map((i) => i.text), ["approx. 12 ft at St. Regis per No. 5 drawing.", "Paid $1,234.50 on 11.5 hrs.", "Next step e.g. Ken"]);
// "my opinion: …" inside a sentence is not a section; "Facts" inside a word is not either
p = both("Ricky gave his opinion: wait. Artifacts: none", null, true);
assert.ok(!p.sections.some((s) => s.key === "opinion"));
// Spanish section words
p = both("Hechos: pagado 11/10. Supuestos: ninguno. Opinión: revisar", null, true);
assert.deepEqual(p.sections.map((s) => s.key), ["facts", "assumptions", "opinion"]);

// 5. structured fields win over the text; summary and question come through
const F = { question: "Add it?", summary: "One bill missing.", facts: ["Stone Ridge App 7: $637.50", "Sheet: not listed (12/06)"], assumptions: ["Draw 25 not funded"], opinion: "Add it", source: "https://x.example/a" };
p = both("old text Facts: ignored", F, true);
assert.equal(p.structured, true); assert.equal(p.summary, "One bill missing."); assert.equal(p.question, "Add it?");
assert.deepEqual(sec(p, "facts").map((i) => [i.label, i.text]), [["Stone Ridge App 7", "$637.50"], ["Sheet", "not listed (12/06)"]]);
assert.equal(noteToText(F), "Summary: One bill missing.\nFacts: Stone Ridge App 7: $637.50 • Sheet: not listed (12/06)\nAssumptions: Draw 25 not funded\nOpinion: Add it\nSource: https://x.example/a");
// the labelled text written for `detail` reads back as the same sections
const back = both(noteToText(F), null, false);
assert.equal(back.summary, "One bill missing.");
assert.deepEqual(back.sections.map((s) => s.key), ["facts", "assumptions", "opinion"]);
assert.deepEqual(back.sections[0].items.map((i) => [i.label, i.text]), [["Stone Ridge App 7", "$637.50"], ["Sheet", "not listed (12/06)"]]);
// a labelled fact that holds a " · " list survives the round trip as one bullet
const G = { facts: ["Paid 11/16: Highmark 1691 $21,026.32 ck 1621 · Prospect 11334 $2,675.38 ck 1622", "no double payments"], sources: ["https://a.example/1", "https://a.example/1"] };
const g = both(noteToText(G), null, false);
assert.deepEqual(g.sections[0].items.map((i) => i.label || i.text), ["Paid 11/16", "no double payments"]);
assert.deepEqual(g.sources, ["https://a.example/1"]);
assert.deepEqual(both("", G, true).sources, ["https://a.example/1"]);

// 6. hostile text is only text (the renderer uses textContent; the parser never makes markup or links of it)
p = both(`Facts: <img src=x onerror=alert(1)> · javascript:alert(2) · "><script>x</script>`, { summary: "<b>x</b>" }, true);
assert.ok(flat(p).includes("<img src=x onerror=alert(1)>"));
assert.deepEqual(p.sources, []);
assert.equal(both(null, null, true).rich, false);
assert.equal(both(12, { facts: [1, null, "ok"] }, true).sections[0].items.length, 1);
console.log("notefmt tests passed");
