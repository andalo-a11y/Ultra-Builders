// Regression tests for Codex's sixth review (R6-03, R6-04, R6-05): interrupted roll-up writes, stale documents before recovery,
// manual payments then an email replay, and the QuickBooks export date. Made-up data, in-memory copy of the Hub sync RPCs.
// sync RPCs (no network). Each scenario runs the real planning + write flow.
//   node --no-warnings scripts/supplier-import.r6.test.mjs
import assert from "node:assert/strict";
import { buildPlan, apply, qboAsOf } from "./supplier-import.mjs";

const J = {
  suppliers: [{ name: "Builders FirstSource", match: "builders?\\s*first\\s*source" }, { name: "Timberline Ace", match: "ace" }],
  statementJobs: [{ match: "^ALPHA", project: "Alpha House" }, { match: "^GONE", project: "Gone House" }, { match: "^MISC", other: "Misc place" }],
  noJob: "Shop / no job",
};
const projects = [{ id: "alpha", name: "Alpha House" }];
const hub = { projects, draws: [] };
const inv = (x) => ({ supplier: "Builders FirstSource", date: "2026-12-17", job: "ALPHA-1", total: 10, ...x });
const OPS = "ops/supplierbills";
function fakeHub(docs = {}) {
  const store = new Map(Object.entries({ "projects/alpha": { name: "Alpha House" }, [OPS]: { rows: [] }, ...docs }).map(([k, v]) => [k, { data: v, version: 1 }]));
  const H = { store, gets: {}, onGet: null, onWrite: null };
  globalThis.fetch = async (url, init) => {
    const name = String(url).split("/rpc/")[1], body = JSON.parse(init.body || "{}");
    const ok = (x) => ({ ok: true, status: 200, text: async () => JSON.stringify(x) });
    if (name === "hub_sync_whoami") return ok("co");
    if (name === "hub_sync_changes") return ok([]);
    if (name === "hub_sync_get") {
      for (const p of body.p_paths) { H.gets[p] = (H.gets[p] || 0) + 1; if (H.onGet) H.onGet(p, H.gets[p]); }
      return ok(body.p_paths.map((p) => store.has(p) ? { path: p, ...structuredClone(store.get(p)) } : { path: p, version: -1, data: null }));
    }
    if (name === "hub_sync_write") {
      if (H.onWrite) H.onWrite(body.p_path);
      const cur = store.get(body.p_path); if ((cur ? cur.version : -1) !== body.p_base) return { ok: false, status: 409, text: async () => "version conflict" };
      store.set(body.p_path, { data: body.p_data, version: (cur ? cur.version : 0) + 1 }); return ok(null);
    }
    throw new Error("unexpected " + name);
  };
  H.existing = () => [...store].filter(([k]) => /^projects\/[^/]+\/invoices\//.test(k)).map(([path, { data: d }]) => ({ path, vendor: d.vendor, no: d.invoiceNo, amount: d.amount, date: d.invoiceDate }));
  H.list = () => store.get(OPS).data.rows.flatMap((r) => r.items.map((it) => ({ ...it, supplier: r.supplier, where: r.project })));
  H.owed = () => Math.round(H.list().reduce((a, it) => a + Number(it.owed), 0) * 100) / 100;
  H.edit = (path, f) => { const c = store.get(path); store.set(path, { data: f(structuredClone(c.data)), version: c.version + 1 }); };
  return H;
}
process.env.SUPABASE_URL = "http://fake.local"; process.env.SUPABASE_PUBLISHABLE_KEY = "x";
const NIGHT = { merge: true, nightly: true, projects, today: "2026-12-17" };
const MONTH = { merge: false, projects, today: "2026-12-31", statementDate: "2026-12-31" };
const night = (H, invoices) => { const p = buildPlan({ jobs: J, hub, nightly: true, skipUnplaced: true, invoices, existing: H.existing() }); p.issues.forEach((i) => console.log("issue: " + i)); return apply(p, NIGHT).then(() => p); };
// a monthly full run: everything the statement lists, written as the whole list (not --merge)
const month = (H, invoices) => { const p = buildPlan({ jobs: J, hub, skipUnplaced: true, invoices, existing: H.existing() }); p.issues.forEach((i) => console.log("issue: " + i)); return apply(p, MONTH).then(() => p); };
const quiet = async (f) => { const log = console.log; const out = []; console.log = (...a) => out.push(a.join(" ")); try { await f(); } catch (e) { out.push("THREW " + e.message); } finally { console.log = log; } return out.join("\n"); };
let failed = 0;
const t = async (n, f) => { try { await f(); } catch (e) { failed++; console.log(`FAIL ${n}: ${e.message.split("\n")[0]}`); } };
const find = (H, no) => H.list().find((it) => it.no === no);
const ver = (H) => H.store.get(OPS).version;
// a Builders FirstSource statement (monthly): lines with what is left to pay; paidThrough marks what the owner says is paid
const stmt = (lines, total) => ({ items: lines.map((l) => ({ type: "invoice", job: "ALPHA-1", date: "2026-12-01", due: "2026-12-10", so: "", amount: l.remaining, ...l })),
  pageTotals: [], total: total ?? Math.round(lines.reduce((a, l) => a + l.remaining, 0) * 100) / 100 });
const monthStmt = (H, statement, date, extra = {}) => {
  const p = buildPlan({ jobs: J, hub, skipUnplaced: true, statement, existing: H.existing(), ...extra });
  p.issues.forEach((i) => console.log("issue: " + i));
  return apply(p, { ...MONTH, statementDate: date }).then(() => p);
};

const rec = (H, no) => { const e = [...H.store].find(([k, v]) => /^projects\/alpha\/invoices\//.test(k) && v.data.invoiceNo === no); return e ? e[1].data : null; };
const owedOf = (r) => { if (!r) return null; const a = Number(r.amount) || 0, p = Number(r.paidAmount) || 0; if (r.apOff || (a > 0 && p >= a - 0.005)) return 0; return r.apOn && r.apAmount != null ? Number(r.apAmount) : Math.max(0, a - p); };
const agreeBoth = (H, no) => { const l = find(H, no), r = rec(H, no); assert.ok(r, `${no}: project record exists`);
  assert.equal(owedOf(r), l ? Number(l.owed) : 0, `${no}: project record owes ${owedOf(r)} but Unpaid Bills ${l ? l.owed : "has no entry (0)"}`);
  if (r.paidAmount) assert.ok(!(Number(r.apAmount) > 0 && Number(r.paidAmount) >= Number(r.amount) - 0.005), `${no}: record both paid in full and owed ${r.apAmount}`); };
// a crash between the project record and the roll-up: the first write to the roll-up throws once
const crashOnce = (H) => { let n = 0; H.onWrite = (p) => { if (p === OPS && n++ === 0) throw new Error("simulated crash before the roll-up"); }; };
const S1 = (date, remaining) => stmt([{ no: "X1", remaining, amount: 10, date: "2026-12-01", due: "2026-12-30" }]);

// ---- R6-03: an interrupted import must not let an older statement overwrite newer evidence ----
await t("R6-03 A Codex's reproduction: 12/10 $10, 12/31 $3 (crash before roll-up), then 12/20 $6", async () => {
  const H = fakeHub();
  await quiet(() => monthStmt(H, S1("2026-12-10", 10), "2026-12-10"));
  assert.equal(find(H, "X1").owed, 10); assert.equal(owedOf(rec(H, "X1")), 10);
  crashOnce(H);
  const out = await quiet(() => monthStmt(H, S1("2026-12-31", 3), "2026-12-31"));
  assert.match(out, /THREW/, "the simulated crash happened"); H.onWrite = null;
  assert.equal(owedOf(rec(H, "X1")), 3, "project record has the 12/31 balance"); assert.equal(find(H, "X1").owed, 10, "roll-up still the 12/10 one (crash)");
  const out2 = await quiet(() => monthStmt(H, S1("2026-12-20", 6), "2026-12-20"));
  assert.equal(owedOf(rec(H, "X1")), 3, "the 12/20 statement is older than the 12/31 record: record keeps $3\n" + out2);
  assert.match(out2, /OLDER DOCUMENT/);
  agreeBoth(H, "X1");
  assert.equal(find(H, "X1").seen, "2026-12-31", "Unpaid Bills is brought back in line with the newer record, with its date");
});
await t("R6-03 B rerun of the interrupted 12/31 statement repairs the roll-up", async () => {
  const H = fakeHub();
  await quiet(() => monthStmt(H, S1("2026-12-10", 10), "2026-12-10"));
  crashOnce(H); await quiet(() => monthStmt(H, S1("2026-12-31", 3), "2026-12-31")); H.onWrite = null;
  await quiet(() => monthStmt(H, S1("2026-12-31", 3), "2026-12-31"));
  agreeBoth(H, "X1"); assert.equal(find(H, "X1").owed, 3);
});
await t("R6-03 C crash, then a NEWER statement: it wins on both", async () => {
  const H = fakeHub();
  await quiet(() => monthStmt(H, S1("2026-12-10", 10), "2026-12-10"));
  crashOnce(H); await quiet(() => monthStmt(H, S1("2026-12-20", 6), "2026-12-20")); H.onWrite = null;
  await quiet(() => monthStmt(H, S1("2026-12-31", 2), "2026-12-31"));
  agreeBoth(H, "X1"); assert.equal(find(H, "X1").owed, 2); assert.equal(find(H, "X1").seen, "2026-12-31");
});
await t("R6-03 D crash after a full payment; the original email replays: stays paid on both", async () => {
  const H = fakeHub();
  await quiet(() => night(H, [inv({ no: "X1", total: 10, date: "2026-12-01" })]));
  crashOnce(H); await quiet(() => monthStmt(H, S1("2026-12-15", 0), "2026-12-15")); H.onWrite = null;
  assert.equal(owedOf(rec(H, "X1")), 0); assert.equal(find(H, "X1").owed, 10, "crash left the roll-up stale");
  await quiet(() => night(H, [inv({ no: "X1", total: 10, date: "2026-12-01" })]));
  agreeBoth(H, "X1"); assert.ok(!find(H, "X1"), "the paid invoice comes off Unpaid Bills");
});
await t("R6-03 E record and roll-up disagree on the SAME date: held for a person, nothing written", async () => {
  const H = fakeHub();
  await quiet(() => monthStmt(H, S1("2026-12-10", 10), "2026-12-10"));
  // the roll-up says $10 as of 12/10, the record (our own write, hash intact) says $7 as of 12/10: corrupt evidence
  const [path] = [...H.store.keys()].filter((k) => /invoices\//.test(k));
  const { hashOf } = await import("./supplier-import.mjs");
  H.edit(path, (d) => { d.apOn = true; d.apAmount = 7; d.supplierHash = hashOf(d); return d; });
  const v0 = H.store.get(path).version;
  const out = await quiet(() => monthStmt(H, S1("2026-12-20", 6), "2026-12-20"));
  assert.match(out, /DISAGREE/, out); assert.equal(H.store.get(path).version, v0, "record not written");
});

// ---- R6-04: a manual payment in the Hub, then the original email again ----
await t("R6-04 A full manual payment, then the email replays: off Unpaid Bills", async () => {
  const H = fakeHub();
  await quiet(() => night(H, [inv({ no: "M1", total: 10, date: "2026-12-01" })]));
  const [path] = [...H.store.keys()].filter((k) => /invoices\//.test(k));
  H.edit(path, (d) => ({ ...d, paidAmount: 10, apAmount: 0, paidDate: "2026-12-05" }));
  await quiet(() => night(H, [inv({ no: "M1", total: 10, date: "2026-12-01" })]));
  assert.equal(owedOf(rec(H, "M1")), 0, "record stays paid"); assert.ok(!find(H, "M1"), "and comes off Unpaid Bills"); agreeBoth(H, "M1");
});
await t("R6-04 B partial manual payment, then replay: Unpaid Bills shows what is left", async () => {
  const H = fakeHub();
  await quiet(() => night(H, [inv({ no: "M2", total: 10, date: "2026-12-01" })]));
  const [path] = [...H.store.keys()].filter((k) => /invoices\//.test(k));
  H.edit(path, (d) => ({ ...d, paidAmount: 4, apOn: true, apAmount: 6 }));
  await quiet(() => night(H, [inv({ no: "M2", total: 10, date: "2026-12-01" })]));
  assert.equal(find(H, "M2").owed, 6); agreeBoth(H, "M2");
});
await t("R6-04 C person took it off the sheet (apOff), then replay", async () => {
  const H = fakeHub();
  await quiet(() => night(H, [inv({ no: "M3", total: 10, date: "2026-12-01" })]));
  const [path] = [...H.store.keys()].filter((k) => /invoices\//.test(k));
  H.edit(path, (d) => ({ ...d, apOff: true }));
  await quiet(() => night(H, [inv({ no: "M3", total: 10, date: "2026-12-01" })]));
  assert.ok(!find(H, "M3")); agreeBoth(H, "M3");
});
await t("R6-04 D manual payment, then a newer statement still owing: the person's edit is left alone on both", async () => {
  const H = fakeHub();
  await quiet(() => night(H, [inv({ no: "X1", total: 10, date: "2026-12-01" })]));
  const [path] = [...H.store.keys()].filter((k) => /invoices\//.test(k));
  H.edit(path, (d) => ({ ...d, paidAmount: 10, apAmount: 0 }));
  await quiet(() => monthStmt(H, S1("2026-12-31", 10), "2026-12-31"));
  assert.equal(owedOf(rec(H, "X1")), 0, "a person's change in the Hub always wins"); agreeBoth(H, "X1");
});
await t("R6-04 E office edit between read and write (version conflict) is not overwritten", async () => {
  const H = fakeHub();
  await quiet(() => night(H, [inv({ no: "M5", total: 10, date: "2026-12-01" })]));
  const [path] = [...H.store.keys()].filter((k) => /invoices\//.test(k));
  let done = false;   // the office marks it paid while the import is between its read and its write: the write gets a version conflict
  H.onWrite = (p) => { if (p === path && !done) { done = true; H.edit(path, (d) => ({ ...d, paidAmount: 10, apAmount: 0 })); } };
  const out = await quiet(() => monthStmt(H, stmt([{ no: "M5", remaining: 10, amount: 10, date: "2026-12-01", due: "2026-12-30" }]), "2026-12-20"));
  H.onWrite = null;
  assert.ok(done, "the conflict happened\n" + out);
  assert.equal(owedOf(rec(H, "M5")), 0, JSON.stringify(rec(H, "M5"))); agreeBoth(H, "M5");
});

// ---- R6-05: a QuickBooks export's date ----
await t("R6-05 qboAsOf: required, a real date, not in the future; the run date is never used", () => {
  assert.throws(() => qboAsOf({}, "2026-12-21"), /qbo-as-of/);
  assert.throws(() => qboAsOf({ qboAsOf: "2026-02-30" }, "2026-12-21"), /qbo-as-of/);
  assert.throws(() => qboAsOf({ qboAsOf: "2026-12-22" }, "2026-12-21"), /later than today/);
  assert.equal(qboAsOf({ qboAsOf: "2026-12-01" }, "2026-12-21"), "2026-12-01");
});
await t("R6-05 an old QuickBooks export processed after a newer statement is held", async () => {
  const H = fakeHub();
  const qrun = (open, day) => { const p = buildPlan({ jobs: { ...J, qboJobs: [{ match: "^alpha house$", project: "Alpha House" }] }, hub, skipUnplaced: true,
    qbo: [{ billId: "9", vendor: "Timberline Ace", ref: "Q1", date: "2026-12-02", due: "2026-12-30", total: 20, open, memo: "", job: "Alpha House" }], existing: H.existing() });
    return apply(p, { ...MONTH, statementDate: "", qboDate: day }).then(() => p); };
  await quiet(() => qrun(5, "2026-12-20"));
  const out = await quiet(() => qrun(20, "2026-12-05"));   // an export read on 12/05, processed after the 12/20 one
  assert.match(out, /OLDER DOCUMENT/); assert.equal(find(H, "Q1").owed, 5); agreeBoth(H, "Q1");
});

if (failed) { console.log(`supplier R6 tests: ${failed} failed`); process.exit(1); }
console.log("supplier R6 tests passed");
