// Regression tests for Codex's second review (R2-01 … R2-07), made-up data only, against an in-memory copy of the Hub's
// sync RPCs (no network). Each scenario runs the real planning + write flow, across separate "nights" where it matters.
import assert from "node:assert/strict";
import { buildPlan, apply, checkArgs, invoiceId } from "./supplier-import.mjs";

const J = {
  suppliers: [{ name: "Builders FirstSource", match: "builders?\\s*first\\s*source" }],
  statementJobs: [{ match: "^ALPHA", project: "Alpha House" }, { match: "^MISC", other: "Misc place" }],
  noJob: "Shop / no job",
};
const projects = [{ id: "alpha", name: "Alpha House" }];
const inv = (x) => ({ supplier: "Builders FirstSource", date: "2026-12-17", job: "ALPHA-1", total: 10, ...x });
function fakeHub(docs = {}) {
  const store = new Map(Object.entries({ "projects/alpha": { name: "Alpha House" }, "ops/supplierbills": { rows: [] }, ...docs }).map(([k, v]) => [k, { data: v, version: 1 }]));
  globalThis.fetch = async (url, init) => {
    const name = String(url).split("/rpc/")[1], body = JSON.parse(init.body || "{}");
    const ok = (x) => ({ ok: true, status: 200, text: async () => JSON.stringify(x) });
    if (name === "hub_sync_whoami") return ok("co");
    if (name === "hub_sync_changes") return ok([]);
    if (name === "hub_sync_get") return ok(body.p_paths.map((p) => store.has(p) ? { path: p, ...store.get(p) } : { path: p, version: -1, data: null }));
    if (name === "hub_sync_write") {
      const cur = store.get(body.p_path); if ((cur ? cur.version : -1) !== body.p_base) return { ok: false, status: 409, text: async () => "version conflict" };
      store.set(body.p_path, { data: body.p_data, version: (cur ? cur.version : 0) + 1 }); return ok(null);
    }
    throw new Error("unexpected " + name);
  };
  // what --from-hub reads: the invoice records already in the Hub
  const existing = () => [...store].filter(([k]) => /^projects\/[^/]+\/invoices\//.test(k)).map(([path, { data: d }]) => ({ path, vendor: d.vendor, no: d.invoiceNo, amount: d.amount, date: d.invoiceDate }));
  const list = () => store.get("ops/supplierbills").data.rows.flatMap((r) => r.items.map((it) => ({ ...it, where: r.project })));
  const owed = () => Math.round(list().reduce((a, it) => a + it.owed, 0) * 100) / 100;
  return { store, existing, list, owed };
}
process.env.SUPABASE_URL = "http://fake.local"; process.env.SUPABASE_PUBLISHABLE_KEY = "x";
const O = { merge: true, nightly: true, projects, today: "2026-12-17" };
const hub = { projects, draws: [] };
const night = (H, invoices) => { const p = buildPlan({ jobs: J, hub, nightly: true, skipUnplaced: true, invoices, existing: H.existing() }); return apply(p, O).then(() => p); };
const quiet = async (f) => { const log = console.log; const out = []; console.log = (...a) => out.push(a.join(" ")); try { await f(); } finally { console.log = log; } return out; };

// ---- R2-01: two long numbers that agree in their first 40 characters, on different nights ----
{
  const a = "A".repeat(40) + "1", b = "A".repeat(40) + "2";
  assert.notEqual(invoiceId("Builders FirstSource", a), invoiceId("Builders FirstSource", b), "long numbers get different record ids");
  assert.equal(invoiceId("Builders FirstSource", "Y-1"), "sup-builders-firstsource-y-1", "short numbers keep the id they always had");
  const H = fakeHub();
  await quiet(() => night(H, [inv({ no: a, total: 10 })]));
  await quiet(() => night(H, [inv({ no: b, total: 25 })]));
  const recs = [...H.store.keys()].filter((k) => k.includes("/invoices/"));
  assert.equal(recs.length, 2, "night 2 makes its own record; night 1's is not overwritten");
  assert.deepEqual(recs.map((k) => H.store.get(k).data.invoiceNo).sort(), [a, b].sort());
  assert.equal(H.owed(), 35, "both invoices owed");
  // a record from before this fix sitting at the old (cut-short) id but holding a DIFFERENT invoice is never changed
  const old = `projects/alpha/invoices/sup-builders-firstsource-${"a".repeat(40)}`;
  const H2 = fakeHub({ [old]: { vendor: "Builders FirstSource", invoiceNo: a, amount: 10 } });
  const p = buildPlan({ jobs: J, hub, nightly: true, invoices: [inv({ no: b, total: 25 })], existing: [] });
  p.items[0].existingPath = old;   // as if an older run had matched it there
  const out = await quiet(() => apply(p, O));
  assert.match(out.join("\n"), /RECORD BELONGS TO ANOTHER INVOICE/); assert.equal(H2.store.get(old).data.amount, 10, "the other invoice is untouched");
}
// ---- R2-02: copies that disagree are never merged and no file moves between them ----
{
  const p = buildPlan({ jobs: J, nightly: true, skipUnplaced: true, invoices: [inv({ no: "A-1", total: 10, job: "ALPHA-1" }), inv({ no: "A1", total: 50, job: "MISC", file: "b.pdf" })] });
  assert.equal(p.items.length, 0, "neither conflicting copy is written"); assert.match(p.issues.join("\n"), /CONFLICTING COPIES/);
  assert.ok(p.recon.every((c) => c.ok), "every invoice accounted for (both held)");
  const p2 = buildPlan({ jobs: J, nightly: true, invoices: [inv({ no: "A-1", total: 10, date: "2026-12-16" }), inv({ no: "A1", total: 10, date: "2026-12-17", file: "c.pdf" })] });
  assert.equal(p2.items.length, 0, "different dates: held"); assert.equal(p2.items.concat(...[]).some((x) => (x.files || []).includes("c.pdf")), false);
  const p3 = buildPlan({ jobs: J, nightly: true, invoices: [inv({ no: "A-1", total: 10 }), inv({ no: "A1", total: 10, file: "d.pdf" })] });
  assert.equal(p3.items.length, 1, "agreeing copies are one invoice"); assert.deepEqual(p3.items[0].files, ["d.pdf"], "an agreeing copy may lend its file");
  assert.ok(p3.recon.every((c) => c.ok)); assert.match(p3.recon.map((c) => c.what).join("\n"), /1 duplicate/);
}
// ---- R2-03: an Other jobs invoice imported again under another spelling is one invoice; a different amount is held ----
{
  const H = fakeHub();
  await quiet(() => night(H, [inv({ no: "Y-1", job: "MISC" })]));
  await quiet(() => night(H, [inv({ no: "Y1", job: "MISC" })]));
  assert.equal(H.list().length, 1, "Y-1 then Y1 on Misc: one line"); assert.equal(H.owed(), 10, "balance not doubled");
  await quiet(() => night(H, [inv({ no: "Y-1", job: "MISC" })]));
  assert.equal(H.owed(), 10, "a third run changes nothing");
  const out = await quiet(() => night(H, [inv({ no: "Y1", job: "MISC", total: 15 })]));
  assert.match(out.join("\n"), /ALREADY ON UNPAID BILLS DIFFERENTLY/); assert.equal(H.owed(), 10, "different amount: held, list unchanged");
  const out2 = await quiet(() => night(H, [inv({ no: "Y1", job: "ALPHA-1" })]));
  assert.match(out2.join("\n"), /ALREADY ON UNPAID BILLS DIFFERENTLY/); assert.equal(H.list().length, 1, "same invoice, another place: held");
  // a distinct number is a distinct invoice
  await quiet(() => night(H, [inv({ no: "Y2", job: "MISC" })])); assert.equal(H.owed(), 20);
  // a project record whose amount differs from the new copy: held, record untouched
  const H3 = fakeHub(); await quiet(() => night(H3, [inv({ no: "Z1" })]));
  const p = buildPlan({ jobs: J, hub, nightly: true, invoices: [inv({ no: "Z-1", total: 99 })], existing: H3.existing() });
  assert.equal(p.items.length, 0); assert.match(p.issues.join("\n"), /AMOUNT DIFFERS/);
}
// ---- R2-05: the email reconciliation counts every invoice that came in ----
{
  const p = buildPlan({ jobs: J, nightly: true, skipUnplaced: true, invoices: [inv({ no: "R1" }), inv({ no: "R1" }), inv({ no: "R2", total: "" }), inv({ no: "R3", job: "NOWHERE" }), inv({ no: "R4", total: 5 }), inv({ no: "R-4", total: 6 })] });
  const c = p.recon.find((x) => x.count);
  assert.ok(c && c.ok && c.expected === 6, "6 in = 1 added + 2 not added + 1 duplicate + 2 held");
  assert.match(c.what, /1 added \+ 2 not added \+ 1 duplicate copies \+ 2 held/);
  assert.ok(p.recon.every((x) => x.ok));
  // the write step refuses to touch the list when a planned invoice has no outcome
  const H = fakeHub(); const q = buildPlan({ jobs: J, nightly: true, invoices: [inv({ no: "Q1" })] });
  q.items.push({ ...q.items[0], no: "GHOST", skip: undefined, project: "Alpha House", id: "ghost", files: [], flags: [] });
  q.items[1].supplier = "Nobody"; Object.defineProperty(q.items[1], "outcome", { set() {}, get() { return undefined; } });
  await assert.rejects(quiet(() => apply(q, O)), /no outcome/); assert.equal(H.list().length, 0, "list untouched");
}
// ---- R2-06: arguments are checked before anything runs ----
{
  assert.equal(checkArgs(["--nightly", "--jobs", "hub", "--from-hub", "--invoices", "f.json", "--apply", "--today", "2026-12-17", "--report", "r.md"], "2026-12-17"), "");
  assert.match(checkArgs(["--nightly", "--jobs", "hub", "--from-hub", "--invoices", "f.json", "--save-jobs", "t.json"]), /save-jobs/);
  assert.match(checkArgs(["--nightly", "--jobs", "hub", "--from-hub", "--invoices", "f.json", "--projects", "p.json"]), /does not take --projects/);
  assert.match(checkArgs(["--nightly", "--jobs", "hub", "--from-hub", "--invoices", "f.json", "--merge"]), /does not take --merge/);
  assert.match(checkArgs(["--nightly", "--jobs", "local.json", "--from-hub", "--invoices", "f.json"]), /needs --jobs hub/);
  assert.match(checkArgs(["--nightly", "--jobs", "hub", "--invoices", "f.json"]), /needs --jobs hub --from-hub/);
  assert.match(checkArgs(["--save-jobs", "t.json", "--apply"]), /on its own/);
  assert.equal(checkArgs(["--save-jobs", "t.json"]), "");
  assert.match(checkArgs(["--nightly", "--bogus"]), /unknown argument --bogus/);
  assert.match(checkArgs(["--invoices"]), /needs a value/);
}
console.log("supplier import R2 tests passed");
