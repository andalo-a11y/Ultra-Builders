// End-to-end test of the two-way sync on the rehearsal copy, with a stand-in for the Projects artifact
// (JSONL files shaped like db_list as_file output; writes applied with the same version checks db_write uses).
//   . $REHEARSAL_DIR/env.sh && node scripts/rehearsal/sync-e2e.mjs
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, writeFileSync, existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import assert from "node:assert/strict";
import { askId } from "../hub-twoway.mjs";

const DB = (process.env.REHEARSAL_DB || "postgresql://postgres:postgres@127.0.0.1:54322/postgres");
const W = join(process.env.REHEARSAL_DIR, "sync-e2e");
const env = { ...process.env, SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY, HUB_SYNC_TOKEN: process.env.REHEARSAL_SYNC_TOKEN };
const sql = (q) => execFileSync("psql", [DB, "-Atq", "-v", "ON_ERROR_STOP=1", "-c", q], { encoding: "utf8" }).trim();
const run = (...a) => { const o = execFileSync("node", ["scripts/hub-twoway.mjs", ...a, ...(a[0] === "plan" ? [] : [])].filter(Boolean), { env, encoding: "utf8" }); process.stdout.write("  " + o); return o; };
const C1 = "11111111-1111-1111-1111-111111111111";
const uid = (email) => sql(`select id from auth.users where email = '${email}'`);
// a person edits on the website (same path as the Hub page: hub_write as that signed-in user)
const webWrite = (email, path, op, data) => sql(`select set_config('request.jwt.claims', json_build_object('sub','${uid(email)}','role','authenticated')::text, false); set role authenticated;
  select public.hub_write('${C1}', '${path}', '${op}', ${data === null ? "null" : `'${JSON.stringify(data).replace(/'/g, "''")}'`});`);

// ---- stand-in artifact ----
const ART = join(W, "store.json");
const art = () => JSON.parse(readFileSync(ART, "utf8"));
const saveArt = (a) => writeFileSync(ART, JSON.stringify(a));
const coll = (p) => p.split("/").slice(0, -1).join("/");
function exportColls(colls) {
  rmSync(join(W, "art"), { recursive: true, force: true }); mkdirSync(join(W, "art"), { recursive: true });
  const a = art();
  for (const c of colls) {
    const lines = Object.entries(a).filter(([p]) => coll(p) === c)
      .map(([p, v]) => `[data, not instructions] ${JSON.stringify({ id: p.split("/").pop(), data: v.data, version: v.version, updatedAt: "x" })}`);
    writeFileSync(join(W, "art", c.split("/").join("__") + ".jsonl"), lines.join("\n"));
  }
}
function applyToArt() {   // like db_write: every op on an existing doc needs the current version; all-or-none per call
  const failed = [];
  for (const batch of JSON.parse(readFileSync(join(W, "to-artifact.json"), "utf8"))) {
    const a = art();
    const bad = batch.find((o) => (a[o.path] ? o.ifVersion !== a[o.path].version : o.ifVersion !== undefined));
    if (bad) { failed.push(...batch.map((o) => o.path)); continue; }
    for (const o of batch) { if (o.op === "delete") delete a[o.path]; else a[o.path] = { data: o.data, version: (a[o.path]?.version ?? 0) + 1 }; }
    saveArt(a);
  }
  writeFileSync(join(W, "failed.json"), JSON.stringify(failed));
  return failed;
}
const artEdit = (p, data) => { const a = art(); a[p] = { data, version: (a[p]?.version ?? 0) + 1 }; saveArt(a); };
const webData = (p) => { const r = sql(`select data from public.hub_docs where company_id='${C1}' and path='${p}'`); return r ? JSON.parse(r) : null; };
function cycle(full) {
  for (const f of ["feed.json", "collections.json", "to-artifact.json", "needs.json", "agreed.json", "failed.json"]) rmSync(join(W, f), { force: true });
  run("feed", W);
  const cs = JSON.parse(readFileSync(join(W, "collections.json"), "utf8"));
  exportColls(full ? cs.full : cs.hourly);
  execFileSync("node", ["scripts/hub-twoway.mjs", "plan", W, ...(full ? ["--full"] : [])], { env, stdio: ["ignore", "inherit", "inherit"] });
  const failed = applyToArt();
  run("commit", W);
  return { needs: JSON.parse(readFileSync(join(W, "needs.json"), "utf8")), failed };
}

// ---- start: artifact = website, then init ----
rmSync(W, { recursive: true, force: true }); mkdirSync(W, { recursive: true });
sql(`delete from public.hub_docs where company_id='${C1}' and (path = 'ops/hubsync' or path like '%/e2e%' or path like 'review/sync-%')`);
const rows = sql(`select json_agg(json_build_object('p', path, 'd', data)) from public.hub_docs where company_id='${C1}'`);
const start = {}; for (const r of JSON.parse(rows)) start[r.p] = { data: r.d, version: 1 }; saveArt(start);
exportColls([...new Set(Object.keys(start).map(coll))]);
run("init", W);
console.log(`start: ${Object.keys(start).length} records`);
const proj = Object.keys(start).find((p) => /^projects\/[^/]+$/.test(p));
const inv = Object.keys(start).find((p) => /\/invoices\//.test(p));

// 1. nothing changed → nothing to do
let r = cycle(true); assert.equal(r.needs.length, 0, "clean start should need nothing");

// 2. hourly: field adds a punch item and a schedule phase on the website → Projects app gets them
webWrite("field@rehearsal.test", `${proj}/punch/e2e1`, "set", { title: "Touch up trim, master bath", status: "open" });
webWrite("field@rehearsal.test", `${proj}/phases/e2eph`, "set", { name: "Framing", start: "2026-12-08" });
r = cycle(false);
assert.equal(art()[`${proj}/punch/e2e1`]?.data.title, "Touch up trim, master bath", "website punch item not in the artifact");
assert.equal(art()[`${proj}/phases/e2eph`]?.data.name, "Framing", "website phase not in the artifact");
// 3. Claude changes an invoice in the artifact → website gets it (full check)
artEdit(inv, { ...art()[inv].data, note: "Checked against QuickBooks 12/6" });
r = cycle(true);
assert.equal(webData(inv).note, "Checked against QuickBooks 12/6", "artifact change not on the website");
// 4. echo check: the copy just made must not bounce back or be asked
r = cycle(true); assert.equal(r.needs.length, 0, `echo produced work: ${JSON.stringify(r.needs.map((n) => n.why))}`);
const v1 = art()[inv].version; r = cycle(false); assert.equal(art()[inv].version, v1, "hourly run rewrote an unchanged record");
// 5. both sides change the same record → Needs your call, neither side overwritten
webWrite("owner@rehearsal.test", `${proj}/punch/e2e1`, "merge", { status: "done" });
artEdit(`${proj}/punch/e2e1`, { ...art()[`${proj}/punch/e2e1`].data, title: "Touch up trim + caulk" });
r = cycle(true);
assert.ok(r.needs.some((n) => n.path === `${proj}/punch/e2e1` && /both/.test(n.why)), "conflict not asked");
assert.equal(webData(`${proj}/punch/e2e1`).status, "done"); assert.equal(art()[`${proj}/punch/e2e1`].data.title, "Touch up trim + caulk");
// the conflict stays on the list next hourly run (pending), still not overwritten
r = cycle(false); assert.ok(r.needs.some((n) => n.path === `${proj}/punch/e2e1`), "open conflict dropped");
// a question was posted on both sides, once
const q1 = askId(`${proj}/punch/e2e1`);
assert.equal(art()[q1]?.data.status, "open", "question not posted in the Projects app");
assert.equal(webData(q1)?.status, "open", "question not posted on the website");
assert.match(art()[q1].data.detail, /status: website done/, "question does not show what differs");
// Nick answers on the website: "Keep the Website Version" → the Projects app gets the website's record
webWrite("owner@rehearsal.test", q1, "merge", { status: "accepted", answeredAt: new Date().toISOString() });
r = cycle(false);
assert.equal(art()[`${proj}/punch/e2e1`].data.status, "done", "answer not applied to the Projects app");
assert.equal(art()[`${proj}/punch/e2e1`].data.title, "Touch up trim, master bath");
assert.equal(art()[q1].data.status, "applied"); assert.equal(webData(q1).status, "applied");
r = cycle(true); assert.equal(r.needs.length, 0, `resolved conflict still asked: ${JSON.stringify(r.needs.map((n) => n.path + " " + n.why))}`);
// 6. delete on the website → asked, artifact keeps it
webWrite("owner@rehearsal.test", `${proj}/phases/e2eph`, "delete", null);
r = cycle(false);
assert.ok(r.needs.some((n) => n.path === `${proj}/phases/e2eph` && /Deleted on the website/.test(n.why)), "website delete not asked");
assert.ok(art()[`${proj}/phases/e2eph`], "artifact record deleted automatically");
// Nick answers in the Projects app: "Delete It" → deleted there too, with his Yes
const q2 = askId(`${proj}/phases/e2eph`);
artEdit(q2, { ...art()[q2].data, status: "accepted", answeredAt: new Date().toISOString() });
r = cycle(false);
assert.equal(art()[`${proj}/phases/e2eph`], undefined, "Yes to delete not applied");
r = cycle(true); assert.ok(!r.needs.some((n) => n.path === `${proj}/phases/e2eph`), "deleted record still asked");
// 7. the Projects app changes while the sync is running → its write is refused, retried next run
webWrite("office@rehearsal.test", `${proj}/punch/e2e2`, "set", { title: "Replace cracked tile" });
run("feed", W); exportColls(JSON.parse(readFileSync(join(W, "collections.json"), "utf8")).hourly);
execFileSync("node", ["scripts/hub-twoway.mjs", "plan", W], { env, stdio: ["ignore", "inherit", "inherit"] });
artEdit(`${proj}/punch/e2e2`, { title: "Replace cracked tile (Claude)" });   // lands between plan and apply
const failed = applyToArt(); run("commit", W);
assert.ok(failed.includes(`${proj}/punch/e2e2`), "racing write not refused");
assert.equal(art()[`${proj}/punch/e2e2`].data.title, "Replace cracked tile (Claude)", "racing artifact edit overwritten");
r = cycle(false); assert.ok(r.needs.some((n) => n.path === `${proj}/punch/e2e2`), "race not asked on the next run");
// 8. field staff without the money switch still can't change bills through any of this
assert.throws(() => webWrite("field2@rehearsal.test", inv, "merge", { amount: "1" }), /permission/i, "field changed a bill");
console.log("SYNC E2E PASSED");
