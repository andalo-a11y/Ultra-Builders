// Regression tests for Codex's fourth review (R4-01 … R4-04) and the settlement decision model, made-up data only, against an in-memory copy of the Hub's
// sync RPCs (no network). Each scenario runs the real planning + write flow.
//   node --no-warnings scripts/supplier-import.r4.test.mjs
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
const legacy = () => ({ [OPS]: { rows: [{ supplier: "Builders FirstSource", project: "Misc place", projectId: null, other: true, owed: 30, n: 2, items: [
  { id: "sup-builders-firstsource-a-1", no: "A-1", date: "2026-11-02", amount: 10, owed: 10 },
  { id: "sup-builders-firstsource-a1", no: "A1", date: "2026-11-03", amount: 20, owed: 20 }] }] } });

// ---- R4-01: an older statement never erases newer invoices; out of order; overlapping ----
await t("R4-01 older statement", async () => {
  const H = fakeHub();
  await quiet(() => night(H, [inv({ no: "N17", total: 40, date: "2026-12-17" })]));
  const out = await quiet(() => monthStmt(H, stmt([{ no: "S1", remaining: 5 }]), "2026-12-15"));
  assert.ok(find(H, "N17"), "the 12/17 invoice is still owed after a 12/15 statement"); assert.match(out, /NOT ON THE STATEMENT/);
  assert.equal(H.owed(), 45);
});
await t("R4-01 older document cannot settle", async () => {
  const H = fakeHub();
  await quiet(() => night(H, [inv({ no: "X1", total: 10, date: "2026-12-01" })]));
  const out = await quiet(() => monthStmt(H, stmt([{ no: "X1", remaining: 10, due: "2026-12-05" }]), "2026-12-15", { paidThrough: "2026-12-10" }));
  assert.ok(find(H, "X1"), "a statement older than the email that put X1 on the list does not take it off"); assert.match(out, /OLDER DOCUMENT/);
  await quiet(() => monthStmt(H, stmt([{ no: "X1", remaining: 10, due: "2026-12-05" }]), "2026-12-31", { paidThrough: "2026-12-10" }));
  assert.ok(!find(H, "X1"), "a newer statement that shows X1 paid takes it off (positive control)");
});
await t("R4-01 out of order + overlapping + idempotent", async () => {
  const H = fakeHub();
  await quiet(() => monthStmt(H, stmt([{ no: "P1", remaining: 7 }, { no: "P2", remaining: 3 }]), "2026-12-31"));
  const v = ver(H);
  await quiet(() => monthStmt(H, stmt([{ no: "P1", remaining: 7 }, { no: "P2", remaining: 3 }]), "2026-12-31"));
  assert.equal(ver(H), v, "the identical statement again writes nothing"); assert.equal(H.owed(), 10);
  await quiet(() => monthStmt(H, stmt([{ no: "P1", amount: 7, remaining: 2 }]), "2026-11-30"));   // an older, overlapping statement arrives late
  assert.equal(find(H, "P1").owed, 7, "an older statement does not lower a newer balance"); assert.ok(find(H, "P2"));
  await quiet(() => monthStmt(H, stmt([{ no: "P1", amount: 7, remaining: 2 }, { no: "P2", remaining: 3 }]), "2027-01-31"));
  assert.equal(find(H, "P1").owed, 2, "a newer statement shows a partial payment: the balance follows the same invoice");
  assert.equal(H.owed(), 5);
});
await t("R4-01 missing dates", async () => {
  const H = fakeHub();
  await quiet(() => night(H, [inv({ no: "D0", total: 9, date: "" })]));
  assert.ok(find(H, "D0"));
  await quiet(() => monthStmt(H, stmt([{ no: "S1", remaining: 1 }]), "2026-12-31"));
  assert.ok(find(H, "D0"), "an invoice with no date is not settled by a statement that doesn't list it"); assert.equal(H.owed(), 10);
});

// ---- R4-02: every rejection pathway leaves an existing obligation exactly as it is ----
const J2 = { ...J, suppliers: [{ ...J.suppliers[0], hold: "owner question open" }, J.suppliers[1]] };
const paths = [
  ["BAD TOTAL", (H) => night(H, [inv({ no: "B1", total: "abc" })])],
  ["BAD TOTAL (monthly)", (H) => month(H, [inv({ no: "B1", total: "" }), inv({ no: "S1", total: 1 })])],
  ["OVERRIDE REFUSED", (H) => night(H, [inv({ no: "B1", total: 10, paid: true })])],
  ["NEEDS A JOB", (H) => night(H, [inv({ no: "B1", total: 10, job: "NOWHERE-9" })])],
  ["NEEDS A JOB (monthly)", (H) => month(H, [inv({ no: "B1", total: 0.01, job: "NOWHERE-9" }), inv({ no: "S1", total: 1 })])],
  ["WAITING ON OWNER", (H) => { const p = buildPlan({ jobs: J2, hub, nightly: true, skipUnplaced: true, invoices: [inv({ no: "B1", total: 10 })], existing: H.existing() }); p.issues.forEach((i) => console.log("issue: " + i)); return apply(p, NIGHT); }],
  ["UNKNOWN SUPPLIER", (H) => night(H, [inv({ no: "B1", total: 10, supplier: "Nobody Lumber" })])],
  ["NO INVOICE NUMBER", (H) => night(H, [inv({ no: "", total: 10 })])],
  ["CONFLICTING COPIES", (H) => month(H, [inv({ no: "B1", total: 10 }), inv({ no: "B-1", total: 0.5, job: "MISC" })])],
];
for (const [name, run] of paths) await t(`R4-02 ${name}`, async () => {
  const H = fakeHub();
  await quiet(() => night(H, [inv({ no: "B1", total: 10 })]));
  const out = await quiet(() => run(H));
  assert.ok(find(H, "B1"), `${name}: B1 still owed`); assert.equal(find(H, "B1").owed, 10, `${name}: B1 unchanged`);
  assert.ok(!/THREW/.test(out) || /nothing written/.test(out), `${name}: ${out.split("\n").find((l) => /THREW/.test(l))}`);
  if (/BAD TOTAL|OVERRIDE|NEEDS A JOB|WAITING/.test(name)) assert.match(out, /HELD: Builders FirstSource B1/, `${name}: held and reported`);
});

// ---- R4-03: legacy duplicates (A-1 $10, A1 $20 read as one identity) ----
await t("R4-03 empty nightly import", async () => {
  const H = fakeHub(legacy()); const v = ver(H);
  await quiet(() => night(H, []));
  assert.equal(ver(H), v, "an empty import writes nothing"); assert.equal(H.owed(), 30);
});
await t("R4-03 other invoice", async () => {
  const H = fakeHub(legacy());
  await quiet(() => night(H, [inv({ no: "Q1", total: 5 })]));
  assert.equal(H.owed(), 35, "both legacy entries kept beside the new one"); assert.equal(H.list().length, 3);
});
await t("R4-03 one of the colliding pair comes in", async () => {
  // the pre-checks hold a copy that differs (amount/date); a copy that agrees with both reaches the list rule, which holds it too
  for (const same of [false, true]) {
    const L = legacy(); if (same) L[OPS].rows[0].items.forEach((it) => { it.amount = 10; it.owed = 10; it.date = "2026-12-01"; });
    const H = fakeHub(L), total = H.owed();
    const out = await quiet(() => monthStmt(H, stmt([{ no: "A1", remaining: 10, amount: 10, job: "MISC" }]), "2026-12-31", { paidThrough: "2026-12-31" }));
    assert.equal(H.owed(), total, "a paid A1 settles neither copy while two entries read as A1"); assert.equal(H.list().length, 2);
    assert.match(out, same ? /DUPLICATE ON UNPAID BILLS/ : /DATE DIFFERS|ALREADY ON UNPAID BILLS DIFFERENTLY/);
  }
});
await t("R4-03 two inputs, one identity", async () => {
  const H = fakeHub();
  await quiet(() => monthStmt(H, stmt([{ no: "K-1", remaining: 4 }, { no: "K1", remaining: 4 }]), "2026-12-31"));
  assert.ok(H.list().length <= 1 && H.owed() <= 4, "never written twice");
});

// ---- R4-04: a failed reconciliation stops the whole run before anything is uploaded or written ----
await t("R4-04 monthly failed reconciliation", async () => {
  const H = fakeHub(); await quiet(() => night(H, [inv({ no: "R1", total: 10 })]));
  const before = JSON.stringify([...H.store]); let writes = 0; H.onWrite = () => writes++;
  const out = await quiet(() => monthStmt(H, stmt([{ no: "R1", remaining: 10, due: "2026-12-01" }, { no: "R2", remaining: 6 }], 99), "2026-12-31", { paidThrough: "2026-12-05" }));
  assert.match(out, /THREW a total doesn't add up.*nothing written/); assert.equal(writes, 0); assert.equal(JSON.stringify([...H.store]), before);
});
await t("R4-04 flags only + failed reconciliation", async () => {
  const H = fakeHub(); let writes = 0; H.onWrite = () => writes++;
  const p = buildPlan({ jobs: J, hub, statement: stmt([{ no: "R2", remaining: 6 }], 1), existing: [] });
  const out = await quiet(() => apply(p, { ...MONTH, onlyFlags: true }));
  assert.match(out, /THREW a total doesn't add up/); assert.equal(writes, 0);
});

// ---- generated scenarios over the invariants (seeded, repeatable) ----
await t("generated", async () => {
  let seed = 4242; const rnd = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; };
  for (let run = 0; run < 25; run++) {
    const H = fakeHub(rnd(2) ? legacy() : {});
    for (let step = 0; step < 6; step++) {
      const prev = new Map(H.list().map((it) => [it.no, it.owed])), v = ver(H), kind = rnd(4);
      const nos = ["G1", "G2", "G-2", "G3"], pick = () => nos[rnd(nos.length)];
      let ev = new Set(), invalid = false;
      if (kind === 0) await quiet(() => night(H, []));
      else if (kind === 1) { const xs = [inv({ no: pick(), total: rnd(3) ? 10 + rnd(5) : "bad" })]; invalid = xs[0].total === "bad"; await quiet(() => night(H, xs)); }
      else { const ls = [...new Set([pick(), pick()])].map((no) => ({ no, remaining: 10 + rnd(3), due: rnd(2) ? "2026-12-01" : "2026-12-30" }));
        const pt = rnd(2) ? "2026-12-15" : undefined; ls.forEach((l) => { if (pt && l.due <= pt) ev.add(l.no); });
        await quiet(() => monthStmt(H, stmt(ls), ["2026-12-15", "2026-12-31", "2027-01-31"][rnd(3)], pt ? { paidThrough: pt } : {})); }
      const nowNos = new Set(H.list().map((it) => it.no));
      for (const [no] of prev) if (!nowNos.has(no)) assert.ok(ev.has(no), `run ${run} step ${step}: ${no} disappeared without a paid record of the same invoice`);
      if (kind === 0 || invalid) { assert.equal(ver(H), v, `run ${run} step ${step}: empty/invalid import wrote the list`); }
      const ids = H.list().map((it) => it.no); assert.equal(new Set(ids).size, ids.length, `run ${run}: an invoice is on the list twice`);
    }
  }
});

if (failed) { console.log(`supplier import R4 tests: ${failed} scenario(s) failed`); process.exit(1); }
console.log("supplier import R4 tests passed");
