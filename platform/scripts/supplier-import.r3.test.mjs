// Regression tests for Codex's third review (R3-01 … R3-03), made-up data only, against an in-memory copy of the Hub's
// sync RPCs (no network). Each scenario runs the real planning + write flow.
//   node --no-warnings scripts/supplier-import.r3.test.mjs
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
// a statement run (R5: since an original email for a known invoice changes nothing, the races below use a NEWER statement
// that lowers the balance, so the import really tries to change the entry while a person corrects it)
const stmt = (lines, total) => ({ items: lines.map((l) => ({ type: "invoice", job: "ALPHA-1", date: "2026-12-01", due: "2026-12-10", so: "", amount: l.remaining, ...l })),
  pageTotals: [], total: total ?? Math.round(lines.reduce((a, l) => a + l.remaining, 0) * 100) / 100 });
const monthStmt = (H, statement, date) => { const p = buildPlan({ jobs: J, hub, skipUnplaced: true, statement, existing: H.existing() }); p.issues.forEach((i) => console.log("issue: " + i)); return apply(p, { ...MONTH, statementDate: date }).then(() => p); };
const quiet = async (f) => { const log = console.log; const out = []; console.log = (...a) => out.push(a.join(" ")); try { await f(); } catch (e) { out.push("THREW " + e.message); } finally { console.log = log; } return out.join("\n"); };
let failed = 0;
const t = async (n, f) => { try { await f(); } catch (e) { failed++; console.log(`FAIL scenario ${n}: ${process.env.DBG ? e.message : e.message.split("\n")[0]}`); } };
const find = (H, no) => H.list().find((it) => it.no === no);

// ---- R3-01: a monthly full run never drops an obligation because the incoming copy was held ----
await t(1, async () => {
  const H = fakeHub();
  await quiet(() => night(H, [inv({ no: "Z1", total: 10 })]));
  assert.equal(H.owed(), 10);
  const out = await quiet(() => month(H, [inv({ no: "Z1", total: 20 })]));
  assert.match(out, /AMOUNT DIFFERS/, "the discrepancy is reported");
  assert.equal(H.store.get("projects/alpha/invoices/sup-builders-firstsource-z1").data.amount, 10, "record kept at $10");
  assert.ok(find(H, "Z1"), "Z1 is still on Unpaid Bills after the monthly run (held, not dropped)");
  assert.equal(H.owed(), 10, "total owed stays $10, not $0");
});
await t(2, async () => { // monthly (changed by R4-01/R4-02): an invoice the statement no longer lists is NOT settled; it stays owed and is listed
  const H = fakeHub();
  await quiet(() => night(H, [inv({ no: "S1" }), inv({ no: "S2", total: 7 }), inv({ no: "A1", supplier: "Timberline Ace", total: 4 })]));
  assert.equal(H.owed(), 21);
  const out = await quiet(() => month(H, [inv({ no: "S1" })]));
  assert.ok(find(H, "S2"), "S2 not on this statement: absence is not proof of payment, still owed");
  assert.match(out, /NOT ON THE STATEMENT: 1 invoice/);
  assert.ok(find(H, "A1"), "another supplier's invoice is not touched by a Builders FirstSource statement");
  assert.equal(H.owed(), 21);
});
await t(3, async () => { // monthly: an incoming invoice whose project is missing in the Hub keeps the existing entry
  const H = fakeHub({ [OPS]: { rows: [{ supplier: "Builders FirstSource", project: "Misc place", projectId: null, other: true, owed: 5, n: 1, items: [{ id: "sup-builders-firstsource-g1", no: "G1", date: "2026-12-10", amount: 5, owed: 5 }] }] } });
  const out = await quiet(() => month(H, [inv({ no: "G1", total: 5, job: "GONE-1" })]));
  assert.ok(find(H, "G1"), "held for a missing project: the existing obligation stays");
  assert.equal(H.owed(), 5); assert.match(out, /Gone House/);
});
await t(4, async () => { // monthly: conflicting copies on the statement hold both; the existing entry stays
  const H = fakeHub();
  await quiet(() => night(H, [inv({ no: "C1", total: 12 })]));
  await quiet(() => month(H, [inv({ no: "C1", total: 12 }), inv({ no: "C-1", total: 13, job: "MISC" })]));
  assert.ok(find(H, "C1"), "conflicting copies: existing C1 kept"); assert.equal(H.owed(), 12);
});

// ---- R3-02: another writer's change is never overwritten by the import's older decision ----
await t(5, async () => { // before the first write: Other jobs Y1 $10 → someone corrects it to $30 after the import read the list
  const H = fakeHub();
  await quiet(() => night(H, [inv({ no: "Y1", job: "MISC" })]));
  H.onGet = (p, n) => { if (p === OPS && n === 4) H.edit(OPS, (d) => { d.rows[0].items[0].owed = 30; d.rows[0].items[0].amount = 30; d.rows[0].owed = 30; return d; }); };
  const out = await quiet(() => monthStmt(H, stmt([{ no: "Y1", job: "MISC", date: "2026-12-17", amount: 10, remaining: 4 }]), "2026-12-31"));
  H.onGet = null;
  assert.equal(find(H, "Y1").owed, 30, "the $30 correction survives the import");
  assert.match(out, /CHANGED WHILE IMPORTING/);
});
await t(6, async () => { // during a version-conflict retry: the list changes while the import is writing
  const H = fakeHub();
  await quiet(() => night(H, [inv({ no: "Y1", job: "MISC" })]));
  let once = false;
  H.onWrite = (p) => { if (p === OPS && !once) { once = true; H.edit(OPS, (d) => { d.rows[0].items[0].owed = 30; d.rows[0].items[0].amount = 30; d.rows[0].owed = 30; return d; }); } };
  const out = await quiet(() => monthStmt(H, stmt([{ no: "Y1", job: "MISC", date: "2026-12-17", amount: 10, remaining: 4 }, { no: "Y2", job: "MISC", remaining: 3 }]), "2026-12-31"));
  H.onWrite = null;
  assert.equal(find(H, "Y1").owed, 30, "retry re-validates: the correction made meanwhile is kept");
  assert.equal(find(H, "Y2").owed, 3, "the new invoice is still added");
  assert.match(out, /CHANGED WHILE IMPORTING/);
});
await t(7, async () => { // someone took an invoice off the list (paid) while the import ran: it is not put back
  const H = fakeHub();
  await quiet(() => night(H, [inv({ no: "Y1", job: "MISC" })]));
  H.onGet = (p, n) => { if (p === OPS && n === 4) H.edit(OPS, (d) => { d.rows = []; return d; }); };
  await quiet(() => night(H, [inv({ no: "Y1", job: "MISC" })]));
  H.onGet = null;
  assert.ok(!find(H, "Y1"), "an invoice removed meanwhile is not re-added by the import");
});
await t(8, async () => { // project invoice record saved by someone else at the moment the import writes it: never overwritten
  const H = fakeHub();
  const path = "projects/alpha/invoices/sup-builders-firstsource-p1";
  let once = false;
  H.onWrite = (p) => { if (p === path && !once) { once = true; H.store.set(path, { data: { vendor: "Builders FirstSource", invoiceNo: "P1", amount: 10, invoiceDate: "2026-12-17", paidAmount: 10, apAmount: 0 }, version: 1 }); } };
  const out = await quiet(() => night(H, [inv({ no: "P1" })]));
  H.onWrite = null;
  assert.doesNotMatch(out, /THREW/, "the run finishes (reads again after the conflict), it doesn't crash");
  assert.equal(H.store.get(path).data.paidAmount, 10, "the payment recorded meanwhile is kept");
  assert.ok(!find(H, "P1"), "paid: not on Unpaid Bills");
});

// ---- R3-03: a different date for the same invoice is held, never changed silently ----
await t(9, async () => { // project invoice, a later night with an earlier date
  const H = fakeHub();
  await quiet(() => night(H, [inv({ no: "Z1", date: "2026-12-17" })]));
  const out = await quiet(() => night(H, [inv({ no: "Z1", date: "2026-12-12" })]));
  assert.match(out, /DATE DIFFERS/);
  assert.equal(H.store.get("projects/alpha/invoices/sup-builders-firstsource-z1").data.invoiceDate, "2026-12-17", "record date kept");
  assert.equal(find(H, "Z1").date, "2026-12-17", "list date kept");
});
await t(10, async () => { // Other jobs, another year
  const H = fakeHub();
  await quiet(() => night(H, [inv({ no: "Y1", job: "MISC", date: "2026-12-17" })]));
  const out = await quiet(() => night(H, [inv({ no: "Y1", job: "MISC", date: "2025-12-17" })]));
  assert.match(out, /DATE DIFFERS/); assert.equal(find(H, "Y1").date, "2026-12-17");
});
await t(11, async () => { // a copy WITHOUT a date never blanks a known date (missing ≠ conflicting) and is not held
  const H = fakeHub();
  await quiet(() => night(H, [inv({ no: "Z1", date: "2026-12-17" })]));
  const out = await quiet(() => night(H, [inv({ no: "Z1", date: "" })]));
  assert.doesNotMatch(out, /DATE DIFFERS/);
  assert.equal(H.store.get("projects/alpha/invoices/sup-builders-firstsource-z1").data.invoiceDate, "2026-12-17", "date not blanked");
  assert.equal(find(H, "Z1").date, "2026-12-17");
});
await t(12, async () => { // a record the import wrote without a date gets one filled in later (not a conflict)
  const path = "projects/alpha/invoices/sup-builders-firstsource-d1";
  const H = fakeHub();
  await quiet(() => night(H, [inv({ no: "D1", date: "" })]));
  assert.equal(H.store.get(path).data.invoiceDate, "");
  const out = await quiet(() => night(H, [inv({ no: "D1", date: "2026-12-15" })]));
  assert.doesNotMatch(out, /DATE DIFFERS/); assert.equal(H.store.get(path).data.invoiceDate, "2026-12-15");
});
await t(13, async () => { // a record a PERSON made without a date is theirs: left alone, not filled in
  const path = "projects/alpha/invoices/sup-builders-firstsource-d2";
  const H = fakeHub({ [path]: { vendor: "Builders FirstSource", invoiceNo: "D2", amount: 10, invoiceDate: "" } });
  await quiet(() => night(H, [inv({ no: "D2", date: "2026-12-15" })]));
  assert.equal(H.store.get(path).data.invoiceDate, "", "person's record untouched");
});
await t(14, async () => { // monthly run with a date conflict: held and the existing entry kept (60-day rule / aging protected)
  const H = fakeHub();
  await quiet(() => night(H, [inv({ no: "Z1", date: "2026-12-17" })]));
  const out = await quiet(() => month(H, [inv({ no: "Z1", date: "2026-09-01" })]));
  assert.match(out, /DATE DIFFERS/); assert.equal(find(H, "Z1").date, "2026-12-17"); assert.equal(H.owed(), 10);
});
if (failed) { console.log(`supplier import R3 tests: ${failed} scenario(s) failed`); process.exit(1); }
console.log("supplier import R3 tests passed");
