// Unit tests for scripts/review-tidy.mjs (owner 2026-12-09): re-arranges, never rewords. Made-up / screenshot text.
import assert from "node:assert/strict";
import { tidyReview, tidyNotes, sameWords } from "./review-tidy.mjs";
import { parseNote } from "../src/lib/notefmt.ts";

const SRC = "https://mail.google.com/mail/?authuser=x#all/thread-f:1|msg-f:1";
const RFI = { title: "Owner's Drawing Conflicts (11/6) Still Unanswered Before Foundation", source: SRC, question: "Has the architect answered?",
  detail: `Facts: On 11/6/2026 Steven Hendricks emailed Ricky (cc Nicole) two discrepancies: (1) arch sheets A2.1/A2.2 at 100'-0" vs 10 ft. (2) garage slab 101'-0" vs 100'-0". No reply through 12/6. Assumptions: replies may exist in Nicole's mailbox. Opinion: resolve before footings are formed. Source: ${SRC}` };
let t = tidyReview(RFI);
assert.ok(t.after, JSON.stringify(t));
assert.deepEqual(t.after.facts, ["On 11/6/2026 Steven Hendricks emailed Ricky (cc Nicole) two discrepancies:", "(1) arch sheets A2.1/A2.2 at 100'-0\" vs 10 ft.", "(2) garage slab 101'-0\" vs 100'-0\".", "No reply through 12/6."]);
assert.deepEqual(t.after.assumptions, ["replies may exist in Nicole's mailbox."]);
assert.deepEqual(t.after.opinion, ["resolve before footings are formed."]);
assert.equal(t.after.sources, undefined, "the item's own source stays in `source`, not repeated");
assert.equal(t.after.title, undefined); assert.equal(t.after.question, undefined);
assert.ok(t.flags.some((f) => /summary/.test(f)), "no summary is invented");
// the rewritten detail reads back as the same sections
const back = parseNote(t.after.detail, null, true);
assert.deepEqual(back.sections.map((s) => s.key), ["facts", "assumptions", "opinion"]);
assert.equal(back.sections[0].items.length, 4);

// second screenshot, lowercase, extra link, hostile text kept as text
const BRUIN = { title: "Bruin Account 48943 (122 Adams): Second Payment Receipt 11/11, Amount Unknown", source: SRC,
  detail: "facts — $321 paid 11/10/2026 <img src=x onerror=alert(1)>; second receipt 11/11/2026 (bank ****8787). assumptions: may pay the next invoice. Opinion: check the Bruin portal Source: https://app.qbo.intuit.com/app/bill?txnId=9" };
t = tidyReview(BRUIN, { title: "Bruin 48943 (122 Adams): Second Receipt 11/11, Amount Unknown", summary: "A second Bruin receipt (11/11) has no amount." });
assert.equal(t.after.title, "Bruin 48943 (122 Adams): Second Receipt 11/11, Amount Unknown");
assert.equal(t.after.summary, "A second Bruin receipt (11/11) has no amount.");
assert.deepEqual(t.after.facts, ["$321 paid 11/10/2026 <img src=x onerror=alert(1)>", "second receipt 11/11/2026 (bank ****8787)."]);
assert.deepEqual(t.after.sources, ["https://app.qbo.intuit.com/app/bill?txnId=9"]);
// overrides that invent or drop are refused
t = tidyReview(BRUIN, { title: "Bruin 48943: Second Receipt 11/12 for $400", summary: "Paid $999 on 1/1" });
assert.equal(t.after.title, undefined); assert.equal(t.after.summary, undefined);
assert.ok(t.flags.some((f) => /title override not used/.test(f)) && t.flags.some((f) => /summary override not used/.test(f)));
t = tidyReview({ ...BRUIN, title: "Bruin 48943 receipt of $77.10 on 12/1 needs a long title that goes on and on and on and on" }, { title: "Bruin Receipt Needs a Look" });
assert.equal(t.after.title, undefined, "a shorter title may not drop the $77.10 that only the title had");
// already structured / empty → left alone
assert.equal(tidyReview({ facts: ["x"], detail: "x" }).skip, "already structured");
assert.equal(tidyReview({ detail: "" }).skip, "no detail");

// notes: only re-laid out, one label per line
let n = tidyNotes(`Listed on the sheet. AUTO 2026-12-02. Source: ${SRC} | AUDIT 2026-12-04: Signed at $86,065 Nov 19, 2025.`);
assert.equal(n.next, `Listed on the sheet. AUTO 2026-12-02.\nAUDIT 2026-12-04: Signed at $86,065 Nov 19, 2025.\nSource: ${SRC}`);
n = tidyNotes("Paid: ck 1621 · Highmark\nProof: report attached");
assert.equal(n.skip, "already one label per line");
n = tidyNotes("Facts: a 12/1 • b $5 Assumptions: c Opinion: d");
assert.equal(n.next, "Facts: a 12/1 • b $5\nAssumptions: c\nOpinion: d");
assert.match(tidyNotes("x ".repeat(250)).skip, /needs wording/);
assert.ok(sameWords("a, b; c 1/2", "c • a b 1/2") && !sameWords("a $5", "a $6") && sameWords(`x ${SRC} ${SRC}`, `x ${SRC}`));
console.log("review-tidy tests passed");
