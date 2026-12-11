// runAction (src/lib/action-call.ts): a server action that throws (stale deploy, owner report 2026-12-11) becomes a
// failed result instead of crashing the page; with no signal it says so and does not reload.
import assert from "node:assert/strict";
const { runAction } = await import("../src/lib/action-call.ts");
const W = { offline: "OFF", updated: "UPD" };
let reloads = 0;
globalThis.window = { location: { reload: () => { reloads++; } } };
globalThis.setTimeout = (f) => { f(); return 0; };
assert.deepEqual(await runAction(async () => ({ ok: true }), W), { ok: true });
assert.deepEqual(await runAction(async () => ({ ok: false, error: "x" }), W), { ok: false, error: "x" });
Object.defineProperty(globalThis, "navigator", { value: { onLine: true }, configurable: true });
assert.deepEqual(await runAction(async () => { throw new Error('Failed to find Server Action "abc"'); }, W), { ok: false, error: "UPD" });
assert.equal(reloads, 1);
Object.defineProperty(globalThis, "navigator", { value: { onLine: false }, configurable: true });
assert.deepEqual(await runAction(async () => { throw new TypeError("Failed to fetch"); }, W), { ok: false, error: "OFF" });
assert.equal(reloads, 1);
console.log("ok action-call: 6 checks");
