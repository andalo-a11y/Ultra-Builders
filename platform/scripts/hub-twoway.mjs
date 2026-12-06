// Two-way sync between the website's Project Hub (main record once live) and the
// "Ultra Builders Projects" artifact. Run by Claude; see docs/runbooks/hub-two-way-sync.md.
//
// How it decides (per record path):
//   a = fingerprint of the artifact's copy, w = the website's, s = the last fingerprint both agreed on.
//   a == w            → in step, nothing to do.
//   only w changed    → copy website → artifact.
//   only a changed    → copy artifact → website.
//   both changed      → "Needs your call": nothing is overwritten.
//   one side deleted  → "Needs your call" (records are never deleted automatically).
// Writes on both sides carry version checks, so a change made while the sync runs is never lost.
//
//   node scripts/hub-twoway.mjs feed  <W>            website changes since the last run → <W>/feed.json,
//                                                    and the artifact collections to read → <W>/collections.json
//   node scripts/hub-twoway.mjs plan  <W> [--full]   reads <W>/art/*.jsonl (db_list as_file of each collection),
//                                                    copies artifact → website, writes <W>/to-artifact.json
//                                                    (db_write ops) and <W>/needs.json (Needs your call)
//   node scripts/hub-twoway.mjs commit <W>           after Claude applied to-artifact.json (and listed any
//                                                    refused paths in <W>/failed.json): saves the new state
//   node scripts/hub-twoway.mjs init  <W>            once, right after the final full copy and before go-live:
//                                                    both sides are identical; records the starting state
//
// Auth: the company's Project Hub sync key in the x-hub-sync-token header (added by the network proxy
// in the cloud environment; elsewhere HUB_SYNC_TOKEN). Env: SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export const STATE_PATH = "ops/hubsync";
const SEG = /^[A-Za-z0-9_.~:@+-]{1,200}$/;
const okPath = (p) => typeof p === "string" && p.split("/").length % 2 === 0 && p.split("/").every((s) => SEG.test(s) && s !== "." && s !== "..");

// ---- pure decision logic (unit-tested in scripts/hub-twoway.test.mjs) ----
export function canon(x) {
  if (Array.isArray(x)) return `[${x.map(canon).join(",")}]`;
  if (x && typeof x === "object") return `{${Object.keys(x).sort().map((k) => `${JSON.stringify(k)}:${canon(x[k])}`).join(",")}}`;
  return JSON.stringify(x);
}
export const fp = (data) => (data == null ? null : createHash("sha256").update(canon(data)).digest("hex").slice(0, 20));

// art/web: {data, version} or null (missing). known: last agreed fingerprint or undefined (never synced).
export function decide(path, art, web, known) {
  const a = art ? fp(art.data) : null, w = web ? fp(web.data) : null;
  if (a === w) return { path, act: a ? "same" : "gone", fp: a };
  if (known === undefined) {
    // never synced: a record on one side only is new → copy it; on both sides but different → ask
    if (!art) return { path, act: "toArt", fp: w };
    if (!web) return { path, act: "toWeb", fp: a };
    return { path, act: "ask", why: "Changed differently in the Projects app and on the website", a, w };
  }
  if (a === known) return web ? { path, act: "toArt", fp: w } : { path, act: "ask", why: "Deleted on the website", a, w };
  if (w === known) return art ? { path, act: "toWeb", fp: a } : { path, act: "ask", why: "Deleted in the Projects app", a, w };
  return { path, act: "ask", why: "Changed in both the Projects app and on the website since the last sync", a, w };
}

// ---- website calls ----
const URL_ = (process.env.SUPABASE_URL || "").replace(/\/$/, "");
const KEY = process.env.SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "";
const headers = { apikey: KEY, "content-type": "application/json", "x-hub-sync-token": process.env.HUB_SYNC_TOKEN || "proxy-injected" };
async function rpc(name, body) {
  for (let attempt = 1; ; attempt++) {
    const r = await fetch(`${URL_}/rest/v1/rpc/${name}`, { method: "POST", headers, body: JSON.stringify(body) });
    const text = await r.text();
    if (r.ok) return text ? JSON.parse(text) : null;
    const err = new Error(`${name} failed (${r.status}): ${text.slice(0, 300)}`);
    try { err.code = JSON.parse(text).code; } catch {}
    if (attempt >= 3 || r.status < 500) throw err;
    await new Promise((res) => setTimeout(res, 1000 * attempt));
  }
}
async function webGet(paths) {
  const out = new Map();
  for (let i = 0; i < paths.length; i += 400) {
    for (const r of await rpc("hub_sync_get", { p_paths: paths.slice(i, i + 400) })) {
      out.set(r.path, r.version === -1 ? null : { data: r.data, version: r.version });
    }
  }
  return out;
}
async function loadState() {
  const s = (await webGet([STATE_PATH])).get(STATE_PATH);
  if (!s) return null;
  return { version: s.version, seq: s.data.seq, h: s.data.h || {}, at: s.data.at, pending: s.data.pending || [] };
}
async function saveState(prev, seq, h, extra = {}) {
  await rpc("hub_sync_write", { p_path: STATE_PATH, p_op: "set", p_data: { seq, h, at: new Date().toISOString(), ...extra }, p_base: prev ? prev.version : -1 });
}

// ---- artifact export (db_list as_file output: one JSON object per line, id/data/version/updatedAt) ----
function readArt(W) {
  const dir = join(W, "art"), art = new Map(), listed = new Set(), tooLarge = [];
  if (!existsSync(dir)) return { art, listed, tooLarge };
  for (const f of readdirSync(dir)) {
    if (!f.endsWith(".jsonl")) continue;
    const coll = f.slice(0, -6).split("__").join("/");
    if (!okPath(coll + "/x")) throw new Error(`bad collection file name: ${f}`);
    listed.add(coll);
    for (const line of readFileSync(join(dir, f), "utf8").split("\n")) {
      const i = line.indexOf("{"); if (i < 0) continue;
      let o; try { o = JSON.parse(line.slice(i)); } catch { continue; }
      if (typeof o.id !== "string" || typeof o.version !== "number") continue;
      const path = `${coll}/${o.id}`;
      if (!okPath(path)) continue;
      if (o.tooLarge || !o.data) { tooLarge.push(path); continue; }
      art.set(path, { data: o.data, version: o.version });
    }
  }
  return { art, listed, tooLarge };
}
const collOf = (p) => p.split("/").slice(0, -1).join("/");
const SUBS = ["invoices", "estimates", "draws", "changeOrders", "review", "jobcost", "punch", "events", "photos", "documents", "phases", "closeout"];

// ---- commands ----
const [cmd, W, flag] = process.argv.slice(2);
if (import.meta.url === `file://${process.argv[1]}`) {
  if (!cmd || !W || !URL_ || !KEY) { console.error("usage: node scripts/hub-twoway.mjs feed|plan|commit|init <workdir> [--full]"); process.exit(1); }
  mkdirSync(W, { recursive: true });
  const write = (n, x) => writeFileSync(join(W, n), JSON.stringify(x, null, 1));
  const read = (n, d) => (existsSync(join(W, n)) ? JSON.parse(readFileSync(join(W, n), "utf8")) : d);

  if (cmd === "init") {
    const { art } = readArt(W);
    if (![...art.keys()].some((p) => p.startsWith("projects/"))) throw new Error("no projects in <W>/art; export every collection first");
    const web = await webGet([...art.keys()]);
    const h = {}, diff = [];
    for (const [p, v] of art) { if (p === STATE_PATH) continue; const w = web.get(p); if (w && fp(w.data) === fp(v.data)) h[p] = fp(v.data); else diff.push(p); }
    const prev = await loadState();
    let seq = prev?.seq ?? 0; for (;;) { const r = await rpc("hub_sync_changes", { p_after: seq, p_limit: 1000 }); if (!r.length) break; seq = r[r.length - 1].seq; }
    await saveState(prev, seq, h, { init: true, pending: diff });
    console.log(`init: ${Object.keys(h).length} records match; ${diff.length} differ (left for the first run)`);
    if (diff.length) console.log(`DIFFER ${diff.slice(0, 50).join(",")}`);
    process.exit(0);
  }

  const state = await loadState();
  if (!state) throw new Error("no sync state yet: run init right after the final full copy");

  if (cmd === "feed") {
    const rows = []; let seq = state.seq;
    for (;;) { const r = await rpc("hub_sync_changes", { p_after: seq, p_limit: 1000 }); if (!r.length) break; rows.push(...r); seq = r[r.length - 1].seq; }
    const people = rows.filter((r) => r.source !== "sync" && r.path !== STATE_PATH && okPath(r.path));
    // also re-check records left over from the last run (refused writes, open "Needs your call" items)
    const paths = [...new Set(people.map((r) => r.path).concat(state.pending))];
    write("feed.json", { from: state.seq, to: seq, paths, who: people.map((r) => ({ path: r.path, op: r.op, by: r.actor_name, at: r.at })) });
    const projects = [...new Set(Object.keys(state.h).filter((p) => /^projects\/[^/]+$/.test(p)).concat(paths.filter((p) => /^projects\/[^/]+$/.test(p))))];
    const all = new Set(["projects", "review", "runs", "ops"]);
    for (const p of projects) for (const s of SUBS) all.add(`${p}/${s}`);
    for (const p of Object.keys(state.h)) all.add(collOf(p));
    write("collections.json", { hourly: [...new Set(paths.map(collOf))].sort(), full: [...all].sort() });
    console.log(`feed: ${paths.length} records changed on the website since change ${state.seq} (now ${seq})`);
    process.exit(0);
  }

  if (cmd === "plan") {
    const full = flag === "--full";
    const feed = read("feed.json", null);
    if (!feed || feed.from !== state.seq) throw new Error("run feed first (the state moved since)");
    const { art, listed, tooLarge } = readArt(W);
    // scope: hourly = what changed on the website; full = everything either side knows about, in listed collections
    const scope = new Set(feed.paths);
    if (full) {
      for (const p of art.keys()) scope.add(p);
      for (const p of Object.keys(state.h)) if (listed.has(collOf(p))) scope.add(p);
    }
    scope.delete(STATE_PATH);
    for (const p of [...scope]) if (!listed.has(collOf(p))) throw new Error(`collection not exported: ${collOf(p)} (needed for ${p})`);
    const web = await webGet([...scope]);
    const decisions = [...scope].sort().map((p) => decide(p, art.get(p) || null, web.get(p) || null, state.h[p]));
    const toArt = [], needs = [], agreed = {}, log = { toWeb: [], toArt: [], same: 0, ask: [] };
    for (const d of decisions) {
      if (d.act === "same") agreed[d.path] = d.fp;
      else if (d.act === "gone") agreed[d.path] = null;
      else if (d.act === "toArt") {
        const a = art.get(d.path), w = web.get(d.path);
        toArt.push({ op: "set", path: d.path, data: w.data, ...(a ? { ifVersion: a.version } : {}) });
        agreed[d.path] = d.fp; log.toArt.push(d.path);
      } else if (d.act === "toWeb") {
        const a = art.get(d.path), w = web.get(d.path);
        try {
          await rpc("hub_sync_write", { p_path: d.path, p_op: "set", p_data: a.data, p_base: w ? w.version : -1 });
          agreed[d.path] = d.fp; log.toWeb.push(d.path);
        } catch (e) {
          if (e.code === "40001") needs.push({ path: d.path, why: "Changed on the website while the sync ran; will retry next run" });
          else needs.push({ path: d.path, why: `Website refused the copy: ${e.message.slice(0, 160)}` });
        }
      } else { needs.push({ path: d.path, why: d.why, artifact: art.get(d.path)?.data ?? null, website: web.get(d.path)?.data ?? null }); log.ask.push(d.path); }
    }
    log.same = Object.keys(agreed).length - log.toArt.length - log.toWeb.length;
    for (const p of tooLarge) needs.push({ path: p, why: "Too large to read from the Projects app; not synced" });
    const batches = []; for (let i = 0; i < toArt.length; i += 25) batches.push(toArt.slice(i, i + 25));
    write("to-artifact.json", batches);
    write("needs.json", needs);
    write("agreed.json", { from: state.seq, to: feed.to, agreed, pending: needs.map((n) => n.path).filter(okPath) });
    console.log(`plan${full ? " (full)" : ""}: ${log.toWeb.length} copied to the website, ${log.toArt.length} to copy to the Projects app (${batches.length} db_write calls), ${needs.length} need a call, ${log.same} already in step`);
    process.exit(0);
  }

  if (cmd === "commit") {
    const ag = read("agreed.json", null);
    if (!ag || ag.from !== state.seq) throw new Error("run plan first (the state moved since)");
    const failed = new Set(read("failed.json", []));
    const h = { ...state.h };
    for (const [p, v] of Object.entries(ag.agreed)) {
      if (failed.has(p)) continue;                 // not written: decide again next run
      if (v === null) delete h[p]; else h[p] = v;
    }
    const pending = [...new Set(ag.pending.concat([...failed]))].filter((p) => p !== STATE_PATH);
    await saveState(state, ag.to, h, { pending });
    console.log(`commit: state saved at change ${ag.to}; ${Object.keys(h).length} records tracked; ${failed.size} left for next run`);
    process.exit(0);
  }
  console.error(`unknown command ${cmd}`); process.exit(1);
}
