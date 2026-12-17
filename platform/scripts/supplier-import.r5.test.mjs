// Regression tests for Codex's fifth review (R5-01 … R5-03) and the money authority model (docs/runbooks/supplier-daily.md), made-up data only, against an in-memory copy of the Hub's
// sync RPCs (no network). Each scenario runs the real planning + write flow.
//   node --no-warnings scripts/supplier-import.r5.test.mjs
import assert from "node:assert/strict";
import { buildPlan, apply } from "./supplier-import.mjs";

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
// the project invoice and Unpaid Bills never disagree on what is owed (an entry that came off counts as 0)
const agreeBoth = (H, no) => { const l = find(H, no), r = rec(H, no); assert.ok(r, `${no}: project record exists`);
  assert.equal(owedOf(r), l ? Number(l.owed) : 0, `${no}: project record owes ${owedOf(r)} but Unpaid Bills ${l ? l.owed : "has no entry (0)"}`);
  if (r.paidAmount) assert.ok(!(Number(r.apAmount) > 0 && Number(r.paidAmount) >= Number(r.amount) - 0.005), `${no}: record both paid in full and owed ${r.apAmount}`); };

// ---- R5-01: replaying the original invoice email never undoes a later payment ----
await t("R5-01 A full payment, then the original email again", async () => {
  const H = fakeHub();
  await quiet(() => night(H, [inv({ no: "R1", total: 10, date: "2026-12-01" })]));
  await quiet(() => monthStmt(H, stmt([{ no: "R1", remaining: 10, amount: 10, date: "2026-12-01", due: "2026-12-10" }]), "2026-12-15", { paidThrough: "2026-12-10" }));
  assert.equal(owedOf(rec(H, "R1")), 0, "paid on the 12/15 statement"); assert.ok(!find(H, "R1"));
  await quiet(() => night(H, [inv({ no: "R1", total: 10, date: "2026-12-01" })]));
  assert.ok(!find(H, "R1"), "the replayed $10 email does not put R1 back on Unpaid Bills"); assert.equal(H.owed(), 0);
  agreeBoth(H, "R1");
});
await t("R5-01 B partial payment, then the original email again", async () => {
  const H = fakeHub();
  await quiet(() => night(H, [inv({ no: "R2", total: 10, date: "2026-12-01" })]));
  await quiet(() => monthStmt(H, stmt([{ no: "R2", amount: 10, remaining: 5, date: "2026-12-01" }]), "2026-12-15"));
  assert.equal(find(H, "R2").owed, 5);
  await quiet(() => night(H, [inv({ no: "R2", total: 10, date: "2026-12-01" })]));
  assert.equal(find(H, "R2").owed, 5, "the replayed email does not raise $5 back to $10"); agreeBoth(H, "R2");
});
await t("R5-01 C an Other-jobs invoice (no project record) paid, then replayed", async () => {
  const H = fakeHub();
  await quiet(() => night(H, [inv({ no: "M1", total: 10, date: "2026-12-01", job: "MISC" })]));
  await quiet(() => monthStmt(H, stmt([{ no: "M1", remaining: 10, amount: 10, job: "MISC", due: "2026-12-10" }]), "2026-12-15", { paidThrough: "2026-12-10" }));
  assert.ok(!find(H, "M1"));
  await quiet(() => night(H, [inv({ no: "M1", total: 10, date: "2026-12-01", job: "MISC" })]));
  assert.ok(!find(H, "M1"), "the list remembers M1 was paid"); assert.equal(H.owed(), 0);
});
await t("R5-01 D an office correction is kept on replay", async () => {
  const H = fakeHub();
  await quiet(() => night(H, [inv({ no: "R3", total: 10, date: "2026-12-01" })]));
  const p = [...H.store.keys()].find((k) => /invoices\//.test(k)); H.edit(p, (d) => ({ ...d, paidAmount: 10, paidDate: "2026-12-05", apAmount: 0 }));
  await quiet(() => night(H, [inv({ no: "R3", total: 10, date: "2026-12-01" })]));
  assert.equal(owedOf(rec(H, "R3")), 0, "the person's payment stays on the record");
});

// ---- R5-02: an older statement changes neither the project invoice nor the list ----
await t("R5-02 older statement after a newer one", async () => {
  const H = fakeHub();
  await quiet(() => monthStmt(H, stmt([{ no: "O1", amount: 10, remaining: 5 }]), "2026-12-31"));
  assert.equal(find(H, "O1").owed, 5); agreeBoth(H, "O1");
  let writes = []; H.onWrite = (p) => writes.push(p);
  const out = await quiet(() => monthStmt(H, stmt([{ no: "O1", amount: 10, remaining: 10 }]), "2026-12-15"));
  assert.match(out, /OLDER DOCUMENT/); assert.equal(find(H, "O1").owed, 5); agreeBoth(H, "O1");
  assert.ok(!writes.some((p) => /invoices\//.test(p)), `no project invoice written for a rejected older document (${writes.join(", ")})`);
});

// ---- R5-03: a newer statement that confirms the same balance moves the confirmation date forward ----
await t("R5-03 identical newer statement, then a stale one", async () => {
  const H = fakeHub();
  await quiet(() => monthStmt(H, stmt([{ no: "C1", amount: 10, remaining: 5 }]), "2026-12-10"));
  await quiet(() => monthStmt(H, stmt([{ no: "C1", amount: 10, remaining: 5 }]), "2026-12-31"));
  assert.equal(find(H, "C1").seen, "2026-12-31", "the 12/31 confirmation is remembered");
  const out = await quiet(() => monthStmt(H, stmt([{ no: "C1", amount: 10, remaining: 8 }]), "2026-12-20"));
  assert.match(out, /OLDER DOCUMENT/); assert.equal(find(H, "C1").owed, 5, "a 12/20 statement can't override the 12/31 confirmation"); agreeBoth(H, "C1");
  const v = ver(H); await quiet(() => monthStmt(H, stmt([{ no: "C1", amount: 10, remaining: 5 }]), "2026-12-31"));
  assert.equal(ver(H), v, "the same 12/31 statement again writes nothing");
});
await t("R5-03 same date, different balance: held", async () => {
  const H = fakeHub();
  await quiet(() => monthStmt(H, stmt([{ no: "C2", amount: 10, remaining: 5 }]), "2026-12-31"));
  const out = await quiet(() => monthStmt(H, stmt([{ no: "C2", amount: 10, remaining: 7 }]), "2026-12-31"));
  assert.match(out, /SAME DATE, DIFFERENT BALANCE/); assert.equal(find(H, "C2").owed, 5); agreeBoth(H, "C2");
});
await t("positive: a newer statement still lowers the balance and settles", async () => {
  const H = fakeHub();
  await quiet(() => monthStmt(H, stmt([{ no: "P1", amount: 10, remaining: 10 }]), "2026-12-10"));
  await quiet(() => monthStmt(H, stmt([{ no: "P1", amount: 10, remaining: 4 }]), "2026-12-20")); assert.equal(find(H, "P1").owed, 4); agreeBoth(H, "P1");
  await quiet(() => monthStmt(H, stmt([{ no: "P1", amount: 10, remaining: 0 }]), "2026-12-31")); assert.ok(!find(H, "P1")); agreeBoth(H, "P1");
});
await t("held: a newer statement that RAISES a balance waits for a person", async () => {
  const H = fakeHub();
  await quiet(() => monthStmt(H, stmt([{ no: "U1", amount: 10, remaining: 4 }]), "2026-12-10"));
  const out = await quiet(() => monthStmt(H, stmt([{ no: "U1", amount: 10, remaining: 9 }]), "2026-12-31"));
  assert.match(out, /BALANCE WENT UP/); assert.equal(find(H, "U1").owed, 4); agreeBoth(H, "U1");
});
await t("positive: a brand-new emailed invoice is still added", async () => {
  const H = fakeHub(); await quiet(() => night(H, [inv({ no: "E1", total: 12, date: "2026-12-16" })]));
  assert.equal(find(H, "E1").owed, 12); agreeBoth(H, "E1");
});

await t("QuickBooks: a known bill read again lower is accepted, older or higher held, same read again writes nothing", async () => {
  const H = fakeHub();
  const qrun = (open, day) => { const p = buildPlan({ jobs: { ...J, qboJobs: [{ match: "^alpha house$", project: "Alpha House" }] }, hub, skipUnplaced: true,
    qbo: [{ billId: "9", vendor: "Timberline Ace", ref: "Q1", date: "2026-12-02", due: "2026-12-30", total: 20, open, memo: "", job: "Alpha House" }], existing: H.existing() });
    return apply(p, { ...MONTH, statementDate: "", qboDate: day }).then(() => p); };
  await quiet(() => qrun(20, "2026-12-10")); assert.equal(find(H, "Q1").owed, 20);
  await quiet(() => qrun(15, "2026-12-20")); assert.equal(find(H, "Q1").owed, 15, "a newer QuickBooks read with less open is accepted");
  const v = ver(H); await quiet(() => qrun(15, "2026-12-20")); assert.equal(ver(H), v, "the same read again writes nothing");
  const out = await quiet(() => qrun(20, "2026-12-15")); assert.match(out, /OLDER DOCUMENT/); assert.equal(find(H, "Q1").owed, 15);
  agreeBoth(H, "Q1");
});
if (failed) { console.log(`supplier import R5 tests: ${failed} scenario(s) failed`); process.exit(1); }
console.log("supplier import R5 tests passed");
