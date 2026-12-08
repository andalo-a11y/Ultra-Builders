// Tests for the note-rewrite guards (owner 2026-12-08: short labeled notes, never invent anything).
import assert from "node:assert/strict";
import { checkRewrite } from "./hub-notes.mjs";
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
console.log("hub-notes guard tests passed");
