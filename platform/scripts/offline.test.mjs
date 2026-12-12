// Unit tests for speed step 2 (owner OK 2026-12-11, docs/plans/offline-and-local-copy.md, DATA-MAP §8ao): saves made
// with no signal (src/hub/offline-core.ts, the exact text the Hub page runs), the money-never-offline rule, replay
// decisions and conflicts, and the wipe on the sign-in page (src/lib/device-copy.ts). Made-up data only.
//   node --no-warnings --experimental-strip-types scripts/offline.test.mjs
import assert from "node:assert/strict";
import vm from "node:vm";
import { createRequire } from "node:module";
import { OFFLINE_CORE_JS } from "../src/hub/offline-core.ts";
import { forgetDeviceCopy, DEVICE_DB } from "../src/lib/device-copy.ts";

const ctx = {}; vm.createContext(ctx); vm.runInContext(OFFLINE_CORE_JS + ";this.UBO = UBO;", ctx);
const U = ctx.UBO;
const J = (x) => JSON.parse(JSON.stringify(x === undefined ? null : x));
let n = 0; const t = (name, fn) => { fn(); n++; console.log("PASS " + name); };
const S = "u1:c1:field:n", NOW = Date.UTC(2026, 11, 11, 15);
let seq = 0; const e = (o) => ({ s: S, at: NOW, id: String(++seq).padStart(6, "0"), ...o });

// ---------- money is never saved offline ----------
t("money paths are never queued (the database's hub_is_money + project record + coAmount)", () => {
  for (const p of ["projects/103/invoices/i1", "projects/103/estimates/e1", "projects/103/draws/d1", "projects/103/changeOrders/c1",
    "projects/103/review/r1", "projects/103/jobcost/j1", "review/x", "runs/r", "ops/apsheet", "projects/103"]) assert.equal(U.isMoney(p, {}), true, p);
  assert.equal(U.isMoney("projects/103/documents/d1", { coAmount: 1200 }), true, "a change-order amount");
  assert.equal(U.isMoney("projects/103/documents/d1", { coAmount: "$4,200.00" }), true);
  assert.equal(U.isMoney("somethingNew/x", {}), true, "unknown top-level collections: live only");
});
t("everything else may wait on the device", () => {
  for (const p of ["projects/103/punch/p1", "projects/103/phases/ph1", "projects/103/events/ev1", "projects/103/notes/n1", "projects/103/rfis/r1",
    "projects/103/closeout/c1", "projects/103/photos/f1", "projects/103/documents/d1"]) assert.equal(U.isMoney(p, { title: "x" }), false, p);
  for (const v of [undefined, null, 0, "", "0", "$0.00", " 0.0 "]) assert.equal(U.isMoney("projects/103/documents/d1", { coAmount: v }), false, String(v));
});

// ---------- the queue ----------
t("several edits of one record become one entry: first version seen, last version wanted, moved to the end", () => {
  const q = [];
  U.add(q, e({ path: "projects/1/punch/a", op: "merge", data: { status: "open" }, want: { t: "A", status: "open" }, before: { t: "A", status: "new" }, base: 4 }));
  U.add(q, e({ file: { lid: "f".repeat(32), name: "x.jpg" } }));
  U.add(q, e({ path: "projects/1/punch/a", op: "merge", data: { note: "n" }, want: { t: "A", status: "open", note: "n" }, before: { t: "A", status: "open" }, base: 4 }));
  assert.equal(q.length, 2);
  assert.ok(q[0].file, "the photo is sent before the record that may mention it");
  assert.deepEqual(J(q[1].data), { status: "open", note: "n" });
  assert.deepEqual(J(q[1].before), { t: "A", status: "new" }, "based on what was seen before going offline");
  assert.equal(q[1].base, 4);
  U.add(q, e({ path: "projects/1/punch/a", op: "set", data: { t: "B" }, want: { t: "B" }, before: {}, base: 9 }));
  assert.equal(q[1].op, "set"); assert.deepEqual(J(q[1].data), { t: "B" }); assert.equal(q[1].base, 4);
});
t("a record made and deleted offline is never sent", () => {
  const q = [];
  U.add(q, e({ path: "projects/1/punch/n", op: "set", data: { t: "x" }, want: { t: "x" }, before: undefined, base: undefined, isNew: true }));
  U.add(q, e({ path: "projects/1/punch/n", op: "delete", data: null, want: undefined, before: { t: "x" }, base: undefined }));
  assert.equal(q.length, 0);
});
t("only this person's scope, at most 14 days", () => {
  const q = [e({ path: "projects/1/punch/a", at: NOW - 1000 }), e({ path: "projects/1/punch/b", s: "u2:c1:field:n" }), e({ path: "projects/1/punch/c", s: "u1:c1:office:m" }),
    e({ path: "projects/1/punch/d", at: NOW - 15 * 864e5 }), e({ path: "projects/1/punch/e", at: "soon" }), null];
  assert.deepEqual(U.fresh(q, S, NOW).map((x) => x.path), ["projects/1/punch/a"]);
  assert.equal(U.KEEP_MS, 14 * 864e5);
});

// ---------- replay: the database stays the judge, conflicts never overwrite ----------
const before = { title: "Fix door", status: "open", note: "" };
const mine = { title: "Fix door", status: "done", note: "" };
const q1 = () => e({ path: "projects/1/punch/a", op: "merge", data: { status: "done" }, want: mine, before, base: 7 });
t("unchanged on the server: sent with the server's version", () => {
  const d = U.decide(q1(), { exists: true, data: before, v: 7 });
  assert.deepEqual(J(d), { action: "send", op: "merge", data: { status: "done" }, base: 7 });
});
t("someone changed other fields: both kept, sent with their version", () => {
  const d = U.decide(q1(), { exists: true, data: { ...before, note: "Their note" }, v: 9 });
  assert.equal(d.action, "send"); assert.equal(d.base, 9); assert.equal(d.merged, true);
  assert.deepEqual(J(d.data), { title: "Fix door", status: "done", note: "Their note" });
});
t("someone changed the same field: stop and ask, nothing sent", () => {
  const d = U.decide(q1(), { exists: true, data: { ...before, status: "blocked" }, v: 9 });
  assert.equal(d.action, "conflict"); assert.deepEqual(J(d.fields), ["status"]); assert.equal(d.tv, 9);
});
t("deleted while offline: not saved again ('gone')", () => assert.equal(U.decide(q1(), { exists: false }).action, "gone"));
t("a new record: sent as new (-1), so the database refuses it if the id exists", () => {
  const d = U.decide(e({ path: "projects/1/punch/n", op: "set", data: { t: 1 }, want: { t: 1 }, isNew: true }), { exists: false });
  assert.deepEqual(J(d), { action: "send", op: "set", data: { t: 1 }, base: -1 });
});
t("a delete of a record they changed meanwhile: ask; already gone: drop", () => {
  const del = e({ path: "projects/1/punch/a", op: "delete", data: null, before, base: 7 });
  assert.equal(U.decide(del, { exists: true, data: { ...before, title: "Fix front door" }, v: 8 }).action, "conflict");
  assert.equal(U.decide(del, { exists: true, data: before, v: 7 }).action, "send");
  assert.equal(U.decide(del, { exists: false }).action, "drop");
});
t("lists (comments, photos) are combined, not a clash", () => {
  const b = { photos: [{ id: "p1" }] }, m = { photos: [{ id: "p1" }, { id: "mine" }] };
  const d = U.decide(e({ path: "projects/1/punch/a", op: "set", data: m, want: m, before: b, base: 1 }), { exists: true, data: { photos: [{ id: "p1" }, { id: "theirs" }] }, v: 2 });
  assert.equal(d.action, "send"); assert.deepEqual(J(d.data.photos).map((x) => x.id), ["p1", "theirs", "mine"]);
});
t("Keep mine: my changed fields on top of their version, with their version (still version-checked)", () => {
  const k = U.keepMine(q1(), { exists: true, data: { ...before, status: "blocked", note: "Their note" }, v: 9 });
  assert.deepEqual(J(k), { action: "send", op: "set", data: { title: "Fix door", status: "done", note: "Their note" }, base: 9 });
});
t("time stamps are bookkeeping, not a clash", () => {
  const d = U.decide(e({ path: "p/1/punch/a", op: "set", data: { a: 1, updatedAt: "2" }, want: { a: 1, updatedAt: "2" }, before: { a: 0, updatedAt: "1" }, base: 1 }),
    { exists: true, data: { a: 0, updatedAt: "3" }, v: 2 });
  assert.equal(d.action, "send");
});

// ---------- photos taken offline ----------
t("a photo's local id becomes its real id in every waiting save", () => {
  const lid = "a".repeat(32), rid = "b".repeat(32);
  const q = [e({ file: { lid } }), e({ path: "projects/1/punch/a", op: "set", data: { photos: [{ id: lid, url: "/_blob/" + lid }] }, want: { photos: [{ id: lid, url: "/_blob/" + lid }] } })];
  U.relink(q, lid, rid);
  assert.deepEqual(J(q[1].data), { photos: [{ id: rid, url: "/_blob/" + rid }] });
  assert.deepEqual(J(q[1].want), J(q[1].data));
  assert.deepEqual(J(q[0].file), { lid }, "the file entry itself keeps its local id");
});

// ---------- the sign-in page wipes the device ----------
t("sign-out wipes: the Hub database (lists + outbox + clock taps), ubh-* keys, the chat outbox and the speed timer's device id; nothing else", () => {
  const deleted = [], store = new Map(Object.entries({ "ubh-pre:u1:c1:field:n": "[]", "ubh-lnk:u1:c1:field:n": "{}", "ubh-dl:103:2026-12-11": "{}", "ub-msg-outbox": "[]", "ub-speed-dev": "a1b2c3d4e5f6a1b2c3d4e5f6",
    "ubp-project": "103", "ubp-lang": "en", "ubh-other": "kept" }));
  const ls = { get length() { return store.size; }, key: (i) => [...store.keys()][i] ?? null, removeItem: (k) => store.delete(k) };
  forgetDeviceCopy({ indexedDB: { deleteDatabase: (x) => deleted.push(x) }, localStorage: ls });
  assert.deepEqual(deleted, [DEVICE_DB]); assert.equal(DEVICE_DB, "ub-hub");
  assert.deepEqual([...store.keys()].sort(), ["ubh-other", "ubp-lang", "ubp-project"]);
  forgetDeviceCopy({});   // private mode / no storage: no error
});

// ---------- clock taps made offline (0054): never merged, kept in order, the clock shows them ----------
t("clock taps: each is its own queue entry, in order, even next to record saves", () => {
  const q = [];
  U.add(q, e({ clock: { action: "in", at: "2026-12-11T14:02:00.000Z", project: "103", name: "Granite Ridge" } }));
  U.add(q, e({ path: "projects/103/punch/p1", op: "merge", data: { status: "done" }, want: { status: "done" }, before: { status: "todo" }, base: 4 }));
  U.add(q, e({ clock: { action: "out", at: "2026-12-11T22:15:00.000Z", lunch: "30" } }));
  U.add(q, e({ clock: { action: "in", at: "2026-12-11T22:20:00.000Z", project: "104" } }));
  assert.deepEqual(J(q).map((x) => x.clock ? x.clock.action : x.path), ["in", "projects/103/punch/p1", "out", "in"]);
  U.relink(q, "local1", "real1");   // a photo id swap never touches a clock tap
  assert.equal(q[0].clock.at, "2026-12-11T14:02:00.000Z");
  assert.equal(U.fresh(q, S, NOW).length, 4);
  assert.equal(U.fresh(q, "u2:c1:field:n", NOW).length, 0, "another person's taps are never sent");
  assert.equal(U.fresh(q, S, NOW + U.KEEP_MS + 1).length, 0, "14 days at most");
});
t("clock taps: shape check (action, a real time, a project id for in / switch)", () => {
  assert.equal(U.clockTap({ action: "in", at: "2026-12-11T14:02:00Z", project: "103" }), true);
  assert.equal(U.clockTap({ action: "out", at: "2026-12-11T14:02:00Z" }), true);
  assert.equal(U.clockTap({ action: "switch", at: "2026-12-11T14:02:00Z", project: "_other" }), true);
  for (const bad of [null, {}, { action: "crew_in", at: "2026-12-11T14:02:00Z", project: "103" }, { action: "in", at: "yesterday-ish", project: "103" },
    { action: "in", at: "2026-12-11T14:02:00Z" }, { action: "in", at: "2026-12-11T14:02:00Z", project: "../x" }]) assert.equal(U.clockTap(bad), false, JSON.stringify(bad));
});
t("clock state while taps wait: the server's state with the taps on top", () => {
  const server = { on: false, project: "", ref: "", since: "" };
  assert.deepEqual(J(U.clockState(server, [])), { on: false, project: "", ref: "", since: "", pending: 0 });
  const q = [e({ clock: { action: "in", at: "2026-12-11T14:02:00.000Z", project: "103", name: "Granite Ridge" } })];
  assert.deepEqual(J(U.clockState(server, q)), { on: true, project: "Granite Ridge", ref: "103", since: "2026-12-11T14:02:00.000Z", pending: 1 });
  q.push(e({ clock: { action: "out", at: "2026-12-11T22:15:00.000Z" } }));
  assert.deepEqual(J(U.clockState(server, q)), { on: false, project: "", ref: "", since: "", pending: 2 });
  q.push(e({ path: "projects/103/punch/p1", op: "set", want: {} }));
  assert.equal(U.clockState(server, q).pending, 2, "record saves are not clock taps");
});

// ---------- the Hub page's shim parses, has the outbox, and guests get none ----------
t("the Hub page's code parses (staff and guest) and only staff pages keep anything", () => {
  const require = createRequire(import.meta.url);
  const acorn = require("../node_modules/next/dist/compiled/acorn");
  const { hubShim } = require("./hub-code.cjs").load("src/hub/shim.ts");
  const staff = hubShim("Me", null, { scope: "u1:c1:field:n", company: "c1" });
  const guest = hubShim("Guest", { read: "/api/portal/read?c=c1&", act: null, words: { viewOnly: "v", cantSave: "c" } });
  for (const js of [staff, guest]) acorn.parse(js, { ecmaVersion: "latest" });
  assert.match(staff, /var SCOPE = GUEST \? null : "u1:c1:field:n"/);
  assert.match(guest, /var SCOPE = GUEST \? null : null/);
  assert.match(staff, /indexedDB\.open\('ub-hub', 2\)/);
  assert.match(staff, /UBO\.isMoney\(path, cur\)/, "the save path checks the money rule");
  assert.match(staff, /fetch\('\/api\/time\/offline'/, "clock taps are sent to the offline clock route");
  // the clock and speed timer scripts parse too
  const { clockScript } = require("./hub-code.cjs").load("src/hub/clock.ts");
  const { SPEED_TIMER_JS } = require("./hub-code.cjs").load("src/hub/speedtimer.ts");
  acorn.parse(clockScript({ on: false, project: "", ref: "", since: "" }), { ecmaVersion: "latest" });
  acorn.parse(SPEED_TIMER_JS, { ecmaVersion: "latest" });
  assert.doesNotMatch(SPEED_TIMER_JS, /location\.(href|pathname|search|hash)|geolocation|ubp-me|UB_CO_NAME/, "the timer never reads the address, location or names");
});

console.log(`\noffline: ${n}/${n} passed`);
