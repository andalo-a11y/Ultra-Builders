// Regression tests for the Codex audit of 2026-12-16 (F1–F5, F7, F8): made-up data only. The write step runs against an
// in-memory copy of the Hub's sync RPCs (no network, no real project).
import assert from "node:assert/strict";
import { buildPlan, place, parseTotal, savedOwed, mergeRollup, apply, hashOf } from "./supplier-import.mjs";

const J = {
  suppliers: [{ name: "Builders FirstSource", match: "builders?\\s*first\\s*source" }, { name: "Ace Hardware", match: "\\bace\\b", paidWhenBought: "Paid by card" }],
  statementJobs: [{ match: "^ALPHA", project: "Alpha House" }, { match: "^BETA", project: "Beta House" }, { match: "^ALPHA BETA", project: "Beta House" }, { match: "^MISC", other: "Misc place" }],
  noJob: "Shop / no job",
};
const projects = [{ id: "alpha", name: "Alpha House" }, { id: "beta", name: "Beta House" }, { id: "b2", name: "Beta House" }];
const inv = (x) => ({ supplier: "Builders FirstSource", date: "2026-12-17", job: "ALPHA-1", total: 10, ...x });

// ---- F1: totals ----
assert.equal(parseTotal(""), null); assert.equal(parseTotal(null), null); assert.equal(parseTotal(undefined), null);
assert.equal(parseTotal("abc"), null); assert.equal(parseTotal("12.3.4"), null); assert.equal(parseTotal("(5"), null); assert.equal(parseTotal(NaN), null);
assert.equal(parseTotal("1,234.50"), 1234.5); assert.equal(parseTotal("$1,234.50"), 1234.5); assert.equal(parseTotal("(10.00)"), -10); assert.equal(parseTotal("-10"), -10); assert.equal(parseTotal(0), 0);
{
  const p = buildPlan({ jobs: J, invoices: [inv({ no: "A1", total: "" }), inv({ no: "A2", total: "n/a" }), inv({ no: "A3", total: "12.00" })] });
  assert.deepEqual(p.items.map((x) => x.no), ["A3"], "missing or unreadable totals are never imported as $0");
  assert.equal(p.issues.filter((i) => /^BAD TOTAL/.test(i)).length, 2);
}
// ---- missing invoice numbers ----
{ const p = buildPlan({ jobs: J, invoices: [inv({ no: "" }), inv({ no: "--" }), inv({})] }); assert.equal(p.items.length, 0); assert.equal(p.issues.filter((i) => /^NO INVOICE NUMBER/.test(i)).length, 3); }

// ---- F2: one invoice, two spellings ----
{
  const p = buildPlan({ jobs: J, invoices: [inv({ no: "Y-1" }), inv({ no: "Y1" })] });
  assert.equal(p.items.length, 1, "Y-1 and Y1 are the same invoice");
  const hub = { projects: [{ id: "alpha", name: "Alpha House" }], draws: [] };
  const q = buildPlan({ jobs: J, hub, invoices: [inv({ no: "Y1" })], existing: [{ path: "projects/alpha/invoices/sup-builders-firstsource-y-1", vendor: "Builders FirstSource", no: "Y-1" }] });
  assert.equal(q.items[0].id, "sup-builders-firstsource-y-1", "an invoice already in the Hub keeps that record's id");
  const m = mergeRollup({ rows: [{ supplier: "Builders FirstSource", project: "Alpha House", projectId: "alpha", items: [{ id: "sup-builders-firstsource-y-1", path: "projects/alpha/invoices/sup-builders-firstsource-y-1", owed: 10 }] }] },
    { rows: [{ supplier: "Builders FirstSource", project: "Alpha House", projectId: "alpha", items: [{ id: "other-id", path: "projects/alpha/invoices/sup-builders-firstsource-y-1", owed: 10 }], allItems: [{ id: "other-id", path: "projects/alpha/invoices/sup-builders-firstsource-y-1" }] }] });
  assert.equal(m.rows[0].items.length, 1, "the same record path is listed once"); assert.equal(m.rows[0].owed, 10, "the balance is not doubled");
}
// ---- F4: overlapping rules, overrides, other projects ----
{
  const pl = place(J.statementJobs, "ALPHA BETA-3", "Shop / no job");
  assert.equal(pl.unplaced, true, "two rules pointing to different projects: never the first one"); assert.match(pl.flag, /more than one rule/);
  assert.equal(place([{ match: "^A", project: "X" }, { match: "^AB", project: "X" }], "AB-1").project, "X", "two rules, same place: fine");
  const p = buildPlan({ jobs: J, skipUnplaced: true, invoices: [inv({ no: "O1", job: "ALPHA BETA-3" })] }); assert.equal(p.items.length, 0);
  const n = buildPlan({ jobs: J, nightly: true, skipUnplaced: true, invoices: [inv({ no: "O2", project: "Beta House" }), inv({ no: "O3", paid: true }), inv({ no: "O4", other: "x" })] });
  assert.equal(n.items.length, 0, "nightly: placement / payment fields in the input are refused"); assert.equal(n.issues.filter((i) => /^OVERRIDE REFUSED/.test(i)).length, 3);
  const hub = { projects: [{ id: "alpha", name: "Alpha House" }, { id: "beta", name: "Beta House" }], draws: [] };
  const r = buildPlan({ jobs: J, hub, nightly: true, invoices: [inv({ no: "R1" })], existing: [{ path: "projects/beta/invoices/sup-builders-firstsource-r1", vendor: "Builders FirstSource", no: "R1" }] });
  assert.equal(r.items.length, 0, "already on another project: no second copy"); assert.match(r.issues.join("\n"), /ON ANOTHER PROJECT/);
}
// ---- F5: unknown supplier ----
{
  const p = buildPlan({ jobs: J, nightly: true, skipUnplaced: true, invoices: [inv({ supplier: "Totally Unknown Co", no: "U1" })] });
  assert.equal(p.items.length, 0); assert.match(p.issues[0], /^UNKNOWN SUPPLIER/);
}
// ---- F3: savedOwed ----
assert.equal(savedOwed({ apOn: true, apAmount: 0 }, 50), 0); assert.equal(savedOwed({ apOn: false, apAmount: 50 }, 50), 0); assert.equal(savedOwed({ apOff: true }, 50), 0);
assert.equal(savedOwed({ paidAmount: 50, amount: 50 }, 50), 0); assert.equal(savedOwed({ apOn: true, apAmount: 20, amount: 50 }, 50), 20); assert.equal(savedOwed(null, 50), 50);
// R2-07: the Hub's own order (owedOf in src/hub/page.ts): paid in full beats a stale sheet amount; partial payment; credit; apOff
assert.equal(savedOwed({ amount: 50, paidAmount: 50, apOn: true, apAmount: 50 }, 50), 0, "full payment beats an old apAmount");
assert.equal(savedOwed({ amount: 50, paidAmount: 20 }, 50), 30, "partial payment off the sheet");
assert.equal(savedOwed({ amount: 50, paidAmount: 20, apOn: true, apAmount: 25 }, 50), 25, "on the sheet: the sheet amount (a person's correction)");
assert.equal(savedOwed({ amount: 50, apOff: true }, 50), 0, "off the sheet");
assert.equal(savedOwed({ amount: -10 }, -10), 0, "a credit is not owed");
assert.equal(savedOwed({ amount: 50, apOn: true, apAmount: null }, 50), 50, "on the sheet without an amount: amount − paid");

// ---- the write step against an in-memory Hub ----
function fakeHub(docs) {
  docs = { ...Object.fromEntries(projects.map((p) => [`projects/${p.id}`, { name: p.name }])), ...docs };
  const store = new Map(Object.entries(docs).map(([k, v]) => [k, { data: v, version: 1 }])); let fail = 0;
  globalThis.fetch = async (url, init) => {
    const name = String(url).split("/rpc/")[1], body = JSON.parse(init.body || "{}");
    const ok = (x) => ({ ok: true, status: 200, text: async () => JSON.stringify(x) });
    if (name === "hub_sync_whoami") return ok("co");
    if (name === "hub_sync_changes") return ok([]);
    if (name === "hub_sync_get") return ok(body.p_paths.map((p) => store.has(p) ? { path: p, ...store.get(p) } : { path: p, version: -1, data: null }));
    if (name === "hub_sync_write") {
      if (body.p_path === "ops/supplierbills" && fail > 0) { fail--; return { ok: false, status: 409, text: async () => "version conflict" }; }
      const cur = store.get(body.p_path); if ((cur ? cur.version : -1) !== body.p_base) return { ok: false, status: 409, text: async () => "version conflict" };
      store.set(body.p_path, { data: body.p_data, version: (cur ? cur.version : 0) + 1 }); return ok(null);
    }
    throw new Error("unexpected " + name);
  };
  return { store, failNext: (n) => { fail = n; } };
}
process.env.SUPABASE_URL = "http://fake.local"; process.env.SUPABASE_PUBLISHABLE_KEY = "x";
const O = { merge: true, nightly: true, projects, today: "2026-12-17" };
{
  // F3: a person marked the invoice paid in the Hub; the next run keeps their record AND $0 on Unpaid Bills
  const path = "projects/alpha/invoices/sup-builders-firstsource-p1";
  const edited = { vendor: "Builders FirstSource", invoiceNo: "P1", amount: 40, apOn: true, apAmount: 40, supplierHash: "x" };
  edited.supplierHash = hashOf(edited); edited.apAmount = 0; edited.paidAmount = 40;   // the person's change after our write
  const H = fakeHub({ [path]: edited, "ops/supplierbills": { rows: [] } });
  const plan = buildPlan({ jobs: J, hub: { projects, draws: [] }, nightly: true, invoices: [inv({ no: "P1", total: 40 })], existing: [{ path, vendor: "Builders FirstSource", no: "P1" }] });
  await apply(plan, O);
  assert.equal(H.store.get(path).data.apAmount, 0, "the person's record is left alone");
  assert.equal(H.store.get(path).version, 1, "not rewritten");
  assert.equal(H.store.get("ops/supplierbills").data.rows.length, 0, "and the paid invoice does not come back on Unpaid Bills");
}
{
  // F7 + duplicate names: an invoice whose project is missing or ambiguous goes nowhere (no record, no Unpaid Bills line)
  const H = fakeHub({ "ops/supplierbills": { rows: [] } });
  const J2 = { ...J, statementJobs: [...J.statementJobs, { match: "^GONE", project: "Deleted House" }] };
  const plan = buildPlan({ jobs: J2, nightly: true, invoices: [inv({ no: "G1", job: "GONE-1" }), inv({ no: "D1", job: "BETA-1" }), inv({ no: "K1", job: "ALPHA-1", total: 25 })] });
  await apply(plan, O);
  const rows = H.store.get("ops/supplierbills").data.rows;
  assert.deepEqual(rows.map((r) => `${r.project}:${r.owed}`), ["Alpha House:25"], "only the invoice with one real project is listed");
  assert.ok(rows.every((r) => r.items.every((it) => it.path)), "no Unpaid Bills line without a record");
  assert.ok(![...H.store.keys()].some((k) => /g1|d1/.test(k)), "no record written for a missing or ambiguous project");
  // F8: running the same thing again changes nothing and doesn't double anything
  await apply(buildPlan({ jobs: J2, nightly: true, invoices: [inv({ no: "K1", job: "ALPHA-1", total: 25 })] }), O);
  assert.equal(H.store.get("ops/supplierbills").data.rows[0].owed, 25, "a repeat run doesn't double the balance");
  // F8: a version conflict on the list is re-read and merged again
  H.failNext(2);
  await apply(buildPlan({ jobs: J2, nightly: true, invoices: [inv({ no: "K2", job: "ALPHA-1", total: 5 })] }), O);
  assert.equal(H.store.get("ops/supplierbills").data.rows[0].owed, 30, "after two conflicts the third try lands");
  H.failNext(5);
  await assert.rejects(apply(buildPlan({ jobs: J2, nightly: true, invoices: [inv({ no: "K3", job: "ALPHA-1", total: 5 })] }), O), /run the same command again/);
}
{
  // F5: nightly writes nothing without --merge or when a total doesn't add up
  const H = fakeHub({ "ops/supplierbills": { rows: [{ supplier: "X", project: "Y", items: [{ id: "keep", owed: 9 }], owed: 9, n: 1 }] } });
  const plan = buildPlan({ jobs: J, nightly: true, invoices: [inv({ no: "M1" })] });
  await assert.rejects(apply(plan, { ...O, merge: false }), /--merge is required/);
  await assert.rejects(apply({ ...plan, recon: [{ what: "x", ok: false }] }, O), /doesn't add up/);
  assert.equal(H.store.get("ops/supplierbills").data.rows[0].items[0].id, "keep", "the list is untouched");
}
console.log("supplier import audit tests passed");
