// Regression tests for Codex's seventh review: R7-02 (what someone else settles during an import is never lost) and R7-03
// (the QuickBooks date is checked against the real day, before anything is read). Made-up data, in-memory copy of the Hub
// sync RPCs; the command-line checks run the real script against a server on this machine that must not be asked anything.
//   node --no-warnings scripts/supplier-import.r7.test.mjs
import assert from "node:assert/strict";
import http from "node:http";
import { spawn } from "node:child_process";
import { buildPlan, apply, finalRollup, entryKey, qboAsOf, checkArgs, trustedToday } from "./supplier-import.mjs";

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


// ---- R7-02: the list-writing rule on its own ----
const S = "Timberline Ace", other = { supplier: S, project: "Misc place", projectId: null, other: true }, proj = { supplier: S, project: "Alpha House", projectId: "alpha", other: false };
const mk = (no, owed, seen, x = {}) => ({ id: no.toLowerCase(), path: null, no, date: "2026-12-01", due: "", amount: 10, owed, file: null, fileType: null, seen, ...x });
const memo = (no, seen, why = "paid") => ({ supplier: S, no, amount: 10, seen, why });
const k = (no) => entryKey(S, { no });
const doc = (row, items, settled) => ({ asOf: "", suppliers: [S], rows: items.length ? [{ ...row, owed: 0, n: items.length, items }] : [], source: {}, ...(settled ? { settled } : {}) });
const items = (d) => d.rows.flatMap((r) => r.items.map((i) => i.no)).sort();
for (const [where, row] of [["Other jobs", other], ["project invoice", proj]]) {
  await t(`R7-02 ${where}: Codex's reproduction: A settled by someone else during the run, B added`, () => {
    const A = mk("A1", 10, "2026-12-01"), M = memo("A1", "2026-12-20");
    const f = finalRollup(doc(row, [], { [k("A1")]: M }), doc(row, [A]), new Map([[k("A1"), { kind: "set", row, it: mk("A1", 8, "2026-12-10") }], [k("B2"), { kind: "set", row, it: mk("B2", 5, "2026-12-10") }]]));
    assert.deepEqual(items(f.doc), ["B2"]); assert.deepEqual(f.doc.settled[k("A1")], M, "the settlement is still remembered"); assert.deepEqual(f.bad, []);
    assert.match(f.issues.join(), /CHANGED WHILE IMPORTING/);
  });
  await t(`R7-02 ${where}: settled during the run although it was never on the list this run read`, () => {
    const M = memo("A1", "2026-12-05");
    const f = finalRollup(doc(row, [], { [k("A1")]: M }), doc(row, []), new Map([[k("A1"), { kind: "set", row, it: mk("A1", 8, "2026-12-10") }], [k("B2"), { kind: "set", row, it: mk("B2", 5, "2026-12-10") }]]));
    assert.deepEqual(items(f.doc), ["B2"], "even a newer document does not undo what changed under the run"); assert.deepEqual(f.doc.settled[k("A1")], M);
  });
  await t(`R7-02 ${where}: re-settled with a newer date during the run`, () => {
    const M = memo("A1", "2026-12-20");
    const f = finalRollup(doc(row, [], { [k("A1")]: M }), doc(row, [], { [k("A1")]: memo("A1", "2026-12-05") }), new Map([[k("A1"), { kind: "set", row, it: mk("A1", 8, "2026-12-10") }]]));
    assert.equal(f.unchanged, true); assert.match(f.issues.join(), /CHANGED WHILE IMPORTING/);
  });
  await t(`R7-02 ${where}: settled before the run: no document reopens it, whatever its date; a person can`, () => {
    const st = { [k("A1")]: memo("A1", "2026-12-10") }, base = doc(row, [], st);
    const go = (seen, x = {}) => finalRollup(base, base, new Map([[k("A1"), { kind: "set", row, it: mk("A1", 8, seen), ...x }], [k("B2"), { kind: "set", row, it: mk("B2", 5, "2026-12-11") }]]));
    for (const seen of ["2026-12-01", "2026-12-10", "2026-12-11", ""]) { const f = go(seen); assert.deepEqual(items(f.doc), ["B2"], seen); assert.deepEqual(f.doc.settled, st, seen); assert.match(f.issues.join(), /SETTLED BEFORE/); assert.deepEqual(f.bad, []); }
    for (const f of [go("2026-12-11", { byPerson: true }), go("2026-12-01", { byPerson: true })]) { assert.deepEqual(items(f.doc), ["A1", "B2"]); assert.ok(!f.doc.settled, "back on the list: no longer remembered as paid"); assert.deepEqual(f.bad, []); assert.match(f.issues.join(), /PUT BACK/); }
    assert.deepEqual(base.settled, st, "the list that was read is not changed in place");
  });
  await t(`R7-02 ${where}: someone else added an invoice and settled another: both kept`, () => {
    const A = mk("A1", 10, "2026-12-01"), C = mk("C3", 7, "2026-12-09"), st = { [k("A1")]: memo("A1", "2026-12-20"), [k("Z9")]: memo("Z9", "2026-11-30") };
    const f = finalRollup(doc(row, [C], st), doc(row, [A], { [k("Z9")]: st[k("Z9")] }), new Map([[k("A1"), { kind: "set", row, it: mk("A1", 8, "2026-12-10") }], [k("B2"), { kind: "set", row, it: mk("B2", 5, "2026-12-10") }]]));
    assert.deepEqual(items(f.doc), ["B2", "C3"]); assert.deepEqual(f.doc.settled, st); assert.deepEqual(f.bad, []);
  });
}

// ---- R7-02: whole runs. The other person settles A1 just before this run writes the list (its write is refused and retried) ----
const settleA = (H, no, seen) => H.edit(OPS, (d) => { const key = entryKey("Builders FirstSource", { no });
  return { ...d, rows: d.rows.map((r) => ({ ...r, items: r.items.filter((i) => i.no !== no) })).filter((r) => r.items.length), settled: { ...(d.settled || {}), [key]: { supplier: "Builders FirstSource", no, amount: 10, seen, why: "paid" } } }; });
for (const [where, job] of [["project", "ALPHA-1"], ["Other jobs", "MISC-1"]]) for (const seen of ["2026-12-20", "2026-12-12"]) {   // settled after, and before, this statement's own date
  await t(`R7-02 whole run, ${where}, settled ${seen}: between the read and the write, B added, then two reruns`, async () => {
    const H = fakeHub(), line = (no, remaining) => ({ no, remaining, amount: 10, date: "2026-12-01", due: "2026-12-30", job });
    await quiet(() => monthStmt(H, stmt([line("A1", 10)]), "2026-12-10"));
    assert.equal(find(H, "A1").owed, 10);
    let done = false; H.onWrite = (p) => { if (p === OPS && !done) { done = true; settleA(H, "A1", seen); } };
    const s2 = stmt([line("A1", 6), line("B2", 10)]);
    const out = await quiet(() => monthStmt(H, s2, "2026-12-15")); H.onWrite = null;
    const key = entryKey("Builders FirstSource", { no: "A1" }), mem = () => (H.store.get(OPS).data.settled || {})[key];
    assert.ok(done); assert.match(out, /CHANGED WHILE IMPORTING/, out);
    assert.ok(!find(H, "A1"), "not put back"); assert.equal(find(H, "B2").owed, 10); assert.equal(mem() && mem().seen, seen, "settlement kept");
    await quiet(() => monthStmt(H, s2, "2026-12-15"));   // the same statement again
    assert.ok(!find(H, "A1"), "the same command again doesn't undo the settlement"); assert.equal(mem() && mem().seen, seen);
    await quiet(() => monthStmt(H, stmt([line("A1", 4), line("B2", 10)]), "2026-12-18"));   // a newer statement still lists it
    assert.ok(!find(H, "A1")); assert.equal(mem() && mem().seen, seen);
    await quiet(() => night(H, [inv({ no: "A1", total: 10, date: "2026-12-01", job }), inv({ no: "C3", total: 4, date: "2026-12-16", job })]));   // the original email again, with a new one
    assert.ok(!find(H, "A1"), "a stale copy doesn't bring it back"); assert.equal(find(H, "C3").owed, 4); assert.equal(mem() && mem().seen, seen);
  });
}
await t("R7-02 a person reopens a paid invoice on its project record: back on the list, memory cleared", async () => {
  const H = fakeHub(), line = (remaining) => stmt([{ no: "A1", remaining, amount: 10, date: "2026-12-01", due: "2026-12-30" }]);
  await quiet(() => monthStmt(H, line(10), "2026-12-10")); await quiet(() => monthStmt(H, line(0), "2026-12-15"));
  assert.ok(!find(H, "A1"));
  const [path] = [...H.store.keys()].filter((p) => /invoices\//.test(p));
  H.edit(path, (d) => { const { paidAmount, paidDate, apOff, ...r } = d; return { ...r, apOn: true, apAmount: 10 }; });
  await quiet(() => night(H, [inv({ no: "A1", total: 10, date: "2026-12-01" })]));
  assert.equal(find(H, "A1") && find(H, "A1").owed, 10); assert.ok(!(H.store.get(OPS).data.settled || {})[entryKey("Builders FirstSource", { no: "A1" })]); agreeBoth(H, "A1");
});

await t("R7-02 someone else's settlement note is not overwritten by this run's own", () => {
  const M = memo("A1", "2026-12-10", "written off by Pat"), f = finalRollup(doc(proj, [], { [k("A1")]: M }), doc(proj, []), new Map([[k("A1"), { kind: "settle", supplier: S, it: mk("A1", 0, "2026-12-20"), why: "paid" }]]));
  assert.deepEqual(f.doc.settled[k("A1")], M);
});

// ---- R7-03 ----
await t("R7-03 a caller's --today never moves the QuickBooks check", () => {
  assert.throws(() => qboAsOf({ qboAsOf: "2098-01-01", today: "2099-01-01" }), /later than today/);
  assert.throws(() => qboAsOf({ qboAsOf: "2098-01-01", today: "2099-01-01" }, "2026-12-23"), /later than today/);
  assert.equal(qboAsOf({ qboAsOf: "2026-12-23", today: "2020-01-01" }, "2026-12-23"), "2026-12-23");
  assert.equal(trustedToday(new Date("2026-12-24T05:00:00Z")), "2026-12-23", "Denver's day, not London's"); assert.match(trustedToday(), /^\d{4}-\d{2}-\d{2}$/);
});
await t("R7-03 checkArgs: the dates are part of the argument check", () => {
  const D = "2026-12-23", c = (...a) => checkArgs(a, D);
  assert.match(c("--qbo", "q.json"), /--qbo-as-of/); assert.match(c("--jobs", "hub", "--qbo", "q.json"), /--qbo-as-of/);
  assert.match(c("--qbo", "q.json", "--qbo-as-of", "2026-02-30"), /--qbo-as-of/); assert.match(c("--qbo", "q.json", "--qbo-as-of", "2026-12-24"), /later than today/);
  assert.match(c("--qbo", "q.json", "--qbo-as-of", "2098-01-01", "--today", "2099-01-01"), /later than today/); assert.match(c("--qbo-as-of", D), /goes with --qbo/);
  assert.equal(c("--qbo", "q.json", "--qbo-as-of", D), "");
  assert.match(c("--qbo", "q.json", "--qbo-as-of", D, "--qbo-as-of", "2099-01-01"), /given twice/); assert.match(c("--apply", "--today", D, "--today", "2099-01-01"), /given twice/);
  assert.match(c("--apply", "--today", "2099-01-01"), /not today/); assert.match(c("--apply", "--today", "2026-12-21"), /not today/); assert.match(c("--today", "soon"), /real date/);
  assert.equal(c("--apply", "--today", D), ""); assert.equal(c("--apply", "--today", "2026-12-22"), "", "a run that crosses midnight"); assert.equal(c("--today", "2027-03-01"), "", "a dry run may look ahead");
});
await t("R7-03 the real command stops before reading a file or asking the Hub (also with --jobs hub)", async () => {
  let asked = 0; const srv = http.createServer((q, s) => { asked++; s.writeHead(500); s.end(); }); await new Promise((r) => srv.listen(0, "127.0.0.1", r));
  const cli = (...a) => new Promise((res) => { const p = spawn(process.execPath, ["--no-warnings", new URL("./supplier-import.mjs", import.meta.url).pathname, ...a],
    { env: { PATH: process.env.PATH, SUPABASE_URL: `http://127.0.0.1:${srv.address().port}`, SUPABASE_PUBLISHABLE_KEY: "x" } }); let o = ""; p.stdout.on("data", (d) => o += d); p.stderr.on("data", (d) => o += d); p.on("close", (code) => res({ code, o })); });
  const none = "/nonexistent/file.json";   // reading any of these would say ENOENT
  for (const jobs of [["--jobs", "hub"], ["--jobs", none]]) for (const [a, want] of [[["--qbo", none], /--qbo-as-of/], [["--qbo", none, "--qbo-as-of", "2098-01-01", "--today", "2099-01-01"], /later than today/], [["--qbo", none, "--qbo-as-of", "x"], /--qbo-as-of/]]) {
    const r = await cli(...jobs, ...a); assert.equal(r.code, 1); assert.match(r.o, want, r.o); assert.ok(!/ENOENT|no job table|failed \(/.test(r.o), r.o); }
  assert.equal(asked, 0, "the Hub was not asked anything");
  await cli("--jobs", "hub"); assert.ok(asked > 0, "control: a valid --jobs hub run does ask the Hub"); srv.close();
});

if (failed) { console.log(`supplier R7 tests: ${failed} failed`); process.exit(1); }
console.log("supplier R7 tests passed");
