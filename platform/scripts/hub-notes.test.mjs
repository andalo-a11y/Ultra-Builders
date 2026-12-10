// Tests for the note-rewrite guards (owner 2026-12-08: short labeled notes, never invent anything).
import assert from "node:assert/strict";
import { checkRewrite, checkProject, buildProject, evidenceOf, sha, projectTextIssues } from "./hub-notes.mjs";
const old = "OWNER-DIRECT: Nicole 10/7/2026 told BCE the $6,250 invoice should go to the Hendricks. Source: https://mail.google.com/mail/?authuser=r#all/thread-f:1|msg-f:1 | PAYMENT CHECK 12/2/2026: no payment found near $6,250.";
const good = "Owner-direct: Nicole told BCE 10/7/2026 to bill the Hendricks directly; not an Ultra cost\nPayment: none found (checked 12/2/2026)\nSource: https://mail.google.com/mail/?authuser=r#all/thread-f:1|msg-f:1";
assert.deepEqual(checkRewrite(old, good, { amount: 6250 }), []);
assert.match(checkRewrite(old, good.replace("10/7/2026", "10/9/2026"), {}).join(), /dates not in the old text: 10\/9/);         // invented date
assert.match(checkRewrite(old, good + "\nOther: https://evil.example/x", {}).join(), /links not in the old text/);              // invented link
assert.match(checkRewrite(old, "Owner-direct: yes", {}).join(), /dropped money amounts: 6250/);                                   // the $6,250 is gone and not in a field
assert.deepEqual(checkRewrite(old, "Owner-direct: yes", { amount: 6250 }), []);                                                // …unless the record keeps it in a field
assert.match(checkRewrite(old, "just a sentence without label", {}).join(), /without "Label: "/);
assert.match(checkRewrite(old, Array.from({ length: 10 }, (_, i) => `L${i}: x`).join("\n"), {}).join(), /10 lines/);
assert.match(checkRewrite(old, `Source: https://mail.google.com/mail/?authuser=r#all/thread-f:1|msg-f:1\nAgain: https://mail.google.com/mail/?authuser=r#all/thread-f:1|msg-f:1`, {}).join(), /same link twice/);
assert.deepEqual(checkRewrite(old, "", {}), ["empty"]);

// --- project mode (one-time project text cleanup, owner OK 2026-12-10) -------------------------------------
const longAddr = "12 Fake Way, Telluride, CO 81435 · Owner: Pat Example (pat.example@gmail.com) · Contract: GCA 3/4/2026, 20% fee, laborers $50/hr · Permit BLD-26-001 issued 4/1/2026";
const rec = { name: "12 Fake", address: longAddr, lender: "None - owner pays by wire; earlier note about 2025", team: { pm: "Nicole" } };
const draft = {
  path: "projects/12-fake", readHash: sha(longAddr), address: "12 Fake Way, Telluride, CO 81435", lender: "None (owner pays by wire)",
  facts: { owner: { name: "Pat Example", src: "GCA 3/4/2026" }, contract: { type: "T&M", signed: "2026-03-04", src: "GCA 3/4/2026" },
    permits: [{ no: "BLD-26-001", status: "Issued", date: "2026-04-01", src: "permit" }] },
  factsMoney: { feePct: 20, feeSrc: "GCA", rates: { text: "Laborers $50/hr", src: "GCA" } },
  moved: ["Owner email kept in Older notes"],
};
let n = 9;
assert.deepEqual(checkProject(draft, rec), []); n++;
const evid = evidenceOf(rec); assert.ok(evid.includes("Pat Example") && evid.includes("Nicole")); n++;
const bad = (patch) => checkProject({ ...draft, ...patch }, rec).join("; ");
assert.match(bad({ factsMoney: { ...draft.factsMoney, feePct: 25 } }), /numbers not in the old text: 25/); n++;                       // invented fee
assert.match(bad({ factsMoney: { rates: { text: "Carpenters $75/hr", src: "GCA" } } }), /numbers not in the old text: 75/); n++;      // invented rate
assert.match(bad({ facts: { ...draft.facts, contract: { type: "T&M", signed: "2026-03-05" } } }), /dates not in the old text: 3\/5/); n++; // invented date
assert.match(bad({ facts: { ...draft.facts, contract: { signed: "2026-02-30" } } }), /not a real date/); n++;
assert.match(bad({ facts: { ...draft.facts, owner: { name: "Pat", contact: "pat.example@gmail.com" } } }), /email address in facts/); n++;
assert.match(bad({ factsMoney: { draws: { text: "ask pat.example@gmail.com" } } }), /email address in factsMoney/); n++;
assert.match(bad({ factsMoney: { draws: { text: "x", link: "https://evil.example/x" } } }), /links not in the old text/); n++;
assert.match(bad({ facts: { ...draft.facts, link: "https://evil.example/x" } }), /links belong in factsMoney/); n++;
assert.match(bad({ address: longAddr }), /address \d+ characters|more than the street/); n++;
assert.match(bad({ address: "12 Fake Way · Owner: Pat" }), /more than the street/); n++;
assert.match(bad({ facts: { dates: [1, 2, 3, 4, 5, 6].map(() => ({ label: "x" })) } }), /at most 5/); n++;
assert.match(bad({ factsMoney: { feePct: "20%" } }), /feePct/); n++;
const out = buildProject(draft, { ...rec, budget: { keep: 1 } }, longAddr, rec.lender, "2026-12-10");
assert.equal(out.address, draft.address); n++;
assert.equal(out.notesArchive.text, longAddr); n++;                                    // old text kept verbatim
assert.equal(out.notesArchive.lender, rec.lender); n++;                                // old lender text kept too
assert.deepEqual(out.budget, { keep: 1 }); n++;                                        // everything else untouched
assert.equal(out.facts.updated, "2026-12-10"); n++;
assert.ok(!JSON.stringify(out.facts).includes("@") && !JSON.stringify(out.factsMoney).includes("@")); n++;
assert.ok(JSON.stringify(out.notesArchive).includes("pat.example@gmail.com")); n++;  // personal email stays only in Older notes (money-only)
// hub-health's project text check
assert.match(projectTextIssues(rec).join(), /address \d+ characters.*more than the street/); n++;
assert.deepEqual(projectTextIssues(out), []); n++;
assert.deepEqual(projectTextIssues({ address: "x".repeat(120) }), []); n++;
assert.match(projectTextIssues({ address: "1 Main St" , facts: { permits: [{ no: "P-1", status: "Finaled and Closed 11/10/2026" }, { no: "P-2", status: "Issued" }] } }).join(), /still in facts: P-1$/); n++;
assert.match(projectTextIssues({ address: "1 Main St, owner Pat" }).join(), /more than the street/); n++;
assert.match(projectTextIssues({ facts: { owner: { contact: "a@b.co" } } }).join(), /email address in facts/); n++;
console.log(`hub-notes guard tests passed (${n} checks)`);
