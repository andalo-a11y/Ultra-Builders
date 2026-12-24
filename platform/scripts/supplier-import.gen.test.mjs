// Generated scenarios (codex R5-04): a seeded differential test of the supplier import against a small, independent model of the money authority rules (docs/runbooks/supplier-daily.md), made-up data only, in-memory Hub (no network).
//   node --no-warnings scripts/supplier-import.gen.test.mjs   (GEN_SEEDS=1,2,3 to choose seeds; SUPPLIER_IMPORT=<path> to run it against another copy of the import)
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
const { buildPlan, apply } = await import(process.env.SUPPLIER_IMPORT ? pathToFileURL(process.env.SUPPLIER_IMPORT).href : "./supplier-import.mjs");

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
const legacy = () => ({ [OPS]: { rows: [{ supplier: "Builders FirstSource", project: "Misc place", projectId: null, other: true, owed: 30, n: 2, items: [
  { id: "sup-builders-firstsource-a-1", no: "A-1", date: "2026-11-02", amount: 10, owed: 10 },
  { id: "sup-builders-firstsource-a1", no: "A1", date: "2026-11-03", amount: 20, owed: 20 }] }] } });

// ---- the generator: mulberry32 (32-bit integer math, no precision loss), several seeds ----
const mulberry32 = (a) => () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
// fixed facts per invoice (a statement line and its email agree on date and due date); G2 and "G-2" are one invoice
const INV = { G1: { date: "2026-12-01", due: "2026-12-04", job: "ALPHA-1", total: 10 }, G2: { date: "2026-12-05", due: "2026-12-12", job: "ALPHA-1", total: 11 },
  G3: { date: "2026-12-10", due: "2026-12-25", job: "ALPHA-1", total: 12 }, M1: { date: "2026-12-03", due: "2026-12-08", job: "MISC", total: 10 } };
const NOS = Object.keys(INV), key = (no) => no.replace(/-/g, "");
const STMT_DATES = ["2026-12-12", "2026-12-15", "2026-12-31", "2027-01-31"], PAID_THROUGH = [undefined, "2026-12-05", "2026-12-20"];

/** the independent model: per invoice {owed, seen}; returns what it expects the run to do per invoice */
function expect(model, ev) {
  const out = {};
  if (ev.kind === "email") {
    const k = key(ev.no), p = model[k];
    if (ev.bad) return { cat: "email: invalid total (rejected)" };
    if (!p) { model[k] = { owed: ev.total, seen: INV[k].date }; return { cat: "email: new invoice" }; }
    if (p.locked) return { cat: "email: replay after a person's edit" };
    return { cat: p.owed === 0 ? "email: replay after it was paid" : ev.no !== k ? "email: same invoice, other spelling" : "email: replay of a known invoice" };
  }
  if (ev.kind === "empty") return { cat: "empty nightly import" };
  if (ev.kind === "person") {   // R6-04: someone in the office pays it (in full or in part) on the project record
    const p = model[ev.no]; if (!p) return { cat: "person: nothing to edit yet" };
    model[ev.no] = { owed: ev.left, seen: p.seen, locked: true };
    return { cat: ev.left ? "person: part-paid in the Hub" : "person: paid in full in the Hub" };
  }
  if (ev.bad) return { cat: "statement: totals don't add up (nothing written)" };
  const cats = [];
  for (const l of ev.lines) {
    const k = l.no, p = model[k], owed = ev.pt && INV[k].due <= ev.pt ? 0 : l.remaining;
    if (!p) { model[k] = { owed, seen: ev.date }; cats.push(owed ? "statement: new invoice" : "statement: new, already paid"); continue; }
    if (p.locked) { cats.push("statement: a person's edit is kept"); continue; }
    if (ev.date < p.seen) { cats.push("statement: older document (held)"); continue; }
    if (ev.date === p.seen) { cats.push(owed === p.owed ? "statement: same document again" : "statement: same date, other balance (held)"); continue; }
    if (owed > p.owed) { cats.push("statement: balance went up (held)"); continue; }
    cats.push(owed === p.owed ? "statement: newer, same balance (date moves)" : owed === 0 ? "statement: newer, paid (settles)" : "statement: newer, lower balance");
    model[k] = { owed, seen: ev.date };
  }
  if (ev.crash) cats.push("statement: crash before the list was saved");
  return { cats };
}

function event(r) {
  const x = r();
  if (x < 0.12) return { kind: "empty" };
  if (x < 0.2) return { kind: "person", no: ["G1", "G2", "G3"][Math.floor(r() * 3)], left: r() < 0.5 ? 0 : 2 };
  if (x < 0.45) {
    const no = ["G1", "G2", "G-2", "G3", "M1"][Math.floor(r() * 5)], bad = r() < 0.12;
    return { kind: "email", no, bad, total: bad ? "bad" : INV[key(no)].total };
  }
  const n = 1 + Math.floor(r() * 3), bad = r() < 0.06, crash = !bad && r() < 0.18;
  const picked = [...new Set(Array.from({ length: n }, () => NOS[Math.floor(r() * NOS.length)]))].filter((no) => !crash || no !== "M1");
  if (!picked.length) picked.push("G1");
  return { kind: "statement", date: STMT_DATES[Math.floor(r() * STMT_DATES.length)], pt: PAID_THROUGH[Math.floor(r() * PAID_THROUGH.length)], bad, crash, recover: crash && r() < 0.5,
    lines: picked.map((no) => ({ no, remaining: Math.min(INV[no].total, 5 + Math.floor(r() * 8)) })) };
}
async function run(H, ev, noCrash) {
  if (ev.kind === "empty") return night(H, []);
  if (ev.kind === "person") {
    const e = [...H.store].find(([p, v]) => /^projects\/alpha\/invoices\//.test(p) && key(v.data.invoiceNo) === ev.no); if (!e) return;
    const amt = Number(e[1].data.amount) || 0;
    return H.edit(e[0], (d) => ({ ...d, apOn: true, apAmount: ev.left, paidAmount: Math.round((amt - ev.left) * 100) / 100, paidDate: "2026-12-16" }));
  }
  if (ev.kind === "email") { const k = key(ev.no); return night(H, [inv({ no: ev.no, total: ev.total, date: INV[k].date, job: INV[k].job })]); }
  const ls = ev.lines.map((l) => ({ ...l, amount: INV[l.no].total, date: INV[l.no].date, due: INV[l.no].due, job: INV[l.no].job }));
  const s = stmt(ls); if (ev.bad) s.total += 1;
  if (ev.crash && !noCrash) { let n = 0; H.onWrite = (p) => { if (p === OPS && n++ === 0) throw new Error("simulated crash before the list"); }; }
  try { return await monthStmt(H, s, ev.date, ev.pt ? { paidThrough: ev.pt } : {}); } finally { H.onWrite = null; }
}
// output capture that does NOT swallow exceptions: a throw is returned as {threw} and must be one the event expects
const capture = async (f) => { const log = console.log, out = []; console.log = (...a) => out.push(a.join(" ")); let threw = null;
  try { await f(); } catch (e) { threw = e; } finally { console.log = log; } return { out: out.join("\n"), threw }; };
const snapshot = (H) => JSON.stringify([...H.store].sort(([a], [b]) => a.localeCompare(b)));

const SEEDS = (process.env.GEN_SEEDS || "1,2,3,4,5,42,4242,9001").split(",").map(Number), RUNS = 40, STEPS = 10;
const cover = {}; let steps = 0, failed = 0;
for (const seed of SEEDS) {
  const r = mulberry32(seed);
  for (let runNo = 0; runNo < RUNS; runNo++) {
    const old = r() < 0.3, H = fakeHub(old ? legacy() : {}), model = {};
    const legacyOf = () => JSON.stringify(H.list().filter((it) => /^A-?1$/.test(it.no)).map((it) => [it.no, it.date, Number(it.amount), Number(it.owed), it.where]).sort());
    const legacyBefore = legacyOf(), stale = new Set();   // invoices whose list entry may lag their record (crash, office edit)
    if (old) cover["start: legacy duplicates on the list"] = (cover["start: legacy duplicates on the list"] || 0) + 1;
    for (let step = 0; step < STEPS; step++) {
      const ev = event(r), where = `seed ${seed} run ${runNo} step ${step} (${JSON.stringify(ev)})`;
      const v = ver(H), before = snapshot(H), exp = expect(model, ev);
      for (const c of exp.cats || [exp.cat]) cover[c] = (cover[c] || 0) + 1;
      steps++;
      try {
        const { out, threw } = await capture(() => run(H, ev));
        if (process.env.GEN_TRACE === `${seed}/${runNo}`) console.log(`-- step ${step} ${JSON.stringify(ev)}\n${out}\n   list: ${JSON.stringify(H.list().map((it) => [it.no, it.owed, it.seen]))}\n   G2 record: ${JSON.stringify(rec(H, "G2"))}`);
        if (threw && !(ev.kind === "statement" && (ev.bad || ev.crash))) throw new Error(`unexpected exception: ${threw.message}`);
        const crashed = !!(ev.crash && threw);   // a run with nothing to save never reaches the list, so it can't crash there
        // an import that saved the list brings every invoice it touched back in line; a crash or an office edit leaves them lagging
        const touched = ev.kind === "email" && !ev.bad ? [key(ev.no)] : ev.kind === "statement" && !ev.bad ? ev.lines.map((l) => l.no) : [];
        for (const k of touched) if (crashed) stale.add(k); else stale.delete(k);
        if (ev.kind === "person" && model[ev.no]) stale.add(ev.no);
        if (crashed) cover["statement: crashed before the list was saved"] = (cover["statement: crashed before the list was saved"] || 0) + 1;
        if (crashed && ev.recover) {   // the same statement run again: recovery
          const rr = await capture(() => run(H, ev, true)); if (rr.threw) throw new Error(`recovery rerun threw: ${rr.threw.message}`);
          for (const k of touched) stale.delete(k); cover["statement: rerun after a crash"] = (cover["statement: rerun after a crash"] || 0) + 1;
        }
        if (ev.kind === "statement" && ev.bad) { assert.ok(threw, "a statement whose totals don't add up must stop the run"); assert.equal(snapshot(H), before, "failed reconciliation wrote something"); }
        if (ev.kind === "empty" || ev.kind === "person" || ev.bad || (crashed && !ev.recover)) assert.equal(ver(H), v, "empty, invalid or crashed input wrote the list");
        // the list matches the model, invoice by invoice (owing 0 = not on the list)
        for (const k of NOS) {
          const l = H.list().filter((it) => key(it.no) === k), m = model[k];
          if (INV[k].job !== "MISC") {   // the project record always holds the newest evidence (or the person's edit)
            const rs = [...H.store].filter(([p, v]) => /^projects\/alpha\/invoices\//.test(p) && key(v.data.invoiceNo) === k).map(([, v]) => v.data);
            if (m) { assert.equal(rs.length, 1, `${k}: no project record`); assert.equal(owedOf(rs[0]), m.owed, `${k}: project record owes ${owedOf(rs[0])}, model ${m.owed}`); }
          }
          if (stale.has(k)) { cover["check: list lagging after a crash or an office edit"] = (cover["check: list lagging after a crash or an office edit"] || 0) + 1; continue; }
          assert.ok(l.length <= 1, `${k} is on Unpaid Bills ${l.length} times`);
          assert.equal(l.length ? Number(l[0].owed) : 0, m ? m.owed : 0, `${k}: Unpaid Bills ${l.length ? l[0].owed : "none"}, model ${m ? m.owed : "none"} — ${out.split("\n").filter((s) => /^issue/.test(s)).join(" | ")}`);
          if (l.length && m) assert.equal(l[0].seen, m.seen, `${k}: the list's date ${l[0].seen} ≠ the document behind it ${m.seen}`);
          if (INV[k].job !== "MISC") {   // the project record and Unpaid Bills agree (either spelling of the number)
            const rs = [...H.store].filter(([p, v]) => /^projects\/alpha\/invoices\//.test(p) && key(v.data.invoiceNo) === k).map(([, v]) => v.data);
            assert.ok(rs.length <= 1, `${k}: ${rs.length} project records`);
            if (rs.length) { const r = rs[0]; assert.equal(owedOf(r), l.length ? Number(l[0].owed) : 0, `${k}: project record owes ${owedOf(r)} but Unpaid Bills ${l.length ? l[0].owed : "none"}`);
              assert.ok(!(Number(r.apAmount) > 0 && Number(r.paidAmount) >= Number(r.amount) - 0.005), `${k}: record both paid in full and owed`); }
          }
        }
        assert.equal(legacyOf(), legacyBefore, "legacy duplicates changed");
        // idempotent: the same input again changes nothing at all (an office edit and a crashed run are not repeated)
        if (ev.kind === "person" || crashed) continue;
        const again = snapshot(H), second = await capture(() => run(H, ev));
        if (second.threw && !(ev.kind === "statement" && ev.bad)) throw new Error(`unexpected exception on the rerun: ${second.threw.message}`);
        assert.equal(snapshot(H), again, "the same input a second time changed something");
      } catch (e) { failed++; console.log(`FAIL ${where}: ${e.message.split("\n")[0]}`); if (failed > 15) { console.log("(stopping after 16 failures)"); process.exit(1); } }
    }
  }
}
console.log(`generated: ${SEEDS.length} seeds × ${RUNS} runs × ${STEPS} steps = ${steps} imports (each run twice). Coverage:`);
for (const [c, n] of Object.entries(cover).sort()) console.log(`  ${String(n).padStart(5)}  ${c}`);
// every kind of case must actually be reached (the old generator produced 149 empty imports and no monthly run)
const MIN = 10, NEED = ["empty nightly import", "email: new invoice", "email: replay of a known invoice", "email: replay after it was paid", "email: same invoice, other spelling",
  "email: invalid total (rejected)", "statement: new invoice", "statement: new, already paid", "statement: older document (held)", "statement: same document again",
  "statement: same date, other balance (held)", "statement: balance went up (held)", "statement: newer, same balance (date moves)", "statement: newer, paid (settles)",
  "statement: newer, lower balance", "statement: totals don't add up (nothing written)", "start: legacy duplicates on the list",
  "statement: crashed before the list was saved", "statement: rerun after a crash", "check: list lagging after a crash or an office edit", "person: paid in full in the Hub", "person: part-paid in the Hub",
  "email: replay after a person's edit", "statement: a person's edit is kept"];
if (!process.env.GEN_SEEDS) for (const c of NEED) if ((cover[c] || 0) < MIN) { failed++; console.log(`FAIL coverage: "${c}" reached ${cover[c] || 0} times (need ${MIN})`); }
if (failed) { console.log(`supplier import generated tests: ${failed} failure(s)`); process.exit(1); }
console.log("supplier import generated tests passed");
