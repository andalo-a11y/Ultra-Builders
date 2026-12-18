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
// Except (owner 2026-12-10, with the Needs Your Call buttons; tested in scripts/hub-twoway.test.mjs):
//   review items (review/*, projects/<id>/review/*) changed on both sides → merged, never asked: the newest human
//                     answer wins (status, answers, resolved… fields), the run's facts are kept (mergeReview);
//   a record deleted in the Projects app because Nick said Yes to a review item that removes it (status "applied",
//                     proposed.remove names the record) → deleted on the website too, without asking;
//   supplier records (RULES §10: Builders FirstSource, Ace, Viking, England, Bruin, Fuel Express, or a supplierGroup)
//                     changed on both sides → the website version is kept and the run log says so; never asked.
// Writes on both sides carry version checks, so a change made while the sync runs is never lost.
//
//   node scripts/hub-twoway.mjs feed  <W>            website changes since the last run → <W>/feed.json,
//                                                    and the artifact collections to read → <W>/collections.json
//   node scripts/hub-twoway.mjs plan  <W> [--full]   reads <W>/art/*.jsonl (db_list as_file of each collection),
//                                                    copies artifact → website, writes <W>/to-artifact.json
//                                                    (db_write ops) and <W>/needs.json (Needs your call)
//   node scripts/hub-twoway.mjs files <W>            uploads <W>/files/<id>.<ext> for every id in files-needed.json
//                                                    (saved from the Projects app with read_asset), then re-checks storage
//   node scripts/hub-twoway.mjs check-files <W>      every website record: lists files it points to that storage lacks
//   node scripts/hub-twoway.mjs commit <W>           after Claude applied to-artifact.json (and listed any
//                                                    refused paths in <W>/failed.json): saves the new state
//   node scripts/hub-twoway.mjs todir <W>            <W>/art → <W>/export (for scripts/hub-sync.mjs, the final full copy)
//   node scripts/hub-twoway.mjs init  <W>            once, right after the final full copy and before go-live:
//                                                    both sides are identical; records the starting state
//
// Auth: the company's Project Hub sync key in the x-hub-sync-token header (added by the network proxy
// in the cloud environment; elsewhere HUB_SYNC_TOKEN). Env: SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { NL } from "../src/lib/needs-rules.ts";
import { BL_CORE_JS } from "../src/hub/budgetlink-core.ts";
const BL = new Function(BL_CORE_JS + "\nreturn BL;")();

export const STATE_PATH = "ops/hubsync";
const SEG = /^[A-Za-z0-9_.~:@+-]{1,200}$/;
const okPath = (p) => typeof p === "string" && p.split("/").length % 2 === 0 && p.split("/").every((s) => SEG.test(s) && s !== "." && s !== "..");
// Records that live on the website only and are never copied to the Projects app (staff edits there, and scripts that
// write them through the sync door, must not reach the plan):
//   - the Subcontractors directory (subs/*, src/hub/subs.ts);
//   - Leads (leads/*, lead_contacts/*, and the phase-2 lead_campaigns/*, lead_optouts/*, lead_inbox/*; src/hub/leads.ts,
//     scripts/leads-import.mjs; owner / admin / office only, 0055; owner OK 2026-12-14, DATA-MAP §8as);
//   - ops/apbills, the Unpaid Bills list (scripts/ap-import.mjs; the Projects app reads the Unpaid Bills sheet itself);
//   - ops/budget-line-names, the company's list of budget line names people typed (the "Budget line" type-ahead,
//     src/hub/linepick-core.ts; owner 2026-12-11). The LINES themselves live in each project's `categories` and are
//     copied with the project record like every field (new ids "u-<words>" included; tested in hub-twoway.test.mjs);
//   - projects/<id>/guestphotos/*, the guests' "Send files to the office" inbox (DATA-MAP: website only).
// Any new script that writes through the sync door (hub_sync_write) either leaves its records to this sync (they are
// picked up by `feed`) or adds them here — see docs/runbooks/hub-two-way-sync.md "Scripts that write through the sync door".
export const WEB_ONLY = new Set(["subs", "leads", "lead_contacts", "lead_campaigns", "lead_optouts", "lead_inbox"]);
export const WEB_ONLY_PATHS = new Set(["ops/apbills", "ops/budget-line-names"]);
export const WEB_ONLY_SUBS = new Set(["guestphotos"]);
export const webOnly = (p) => {
  if (typeof p !== "string") return false;
  const s = p.split("/");
  return WEB_ONLY.has(s[0]) || WEB_ONLY_PATHS.has(p) || (s[0] === "projects" && s.length >= 4 && WEB_ONLY_SUBS.has(s[2]));
};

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


// ---- review items: merge instead of asking (owner 2026-12-10) ----
export const isReviewPath = (p) => typeof p === "string" && (/^review\/[^/]+$/.test(p) || /^projects\/[^/]+\/review\/[^/]+$/.test(p));
// what a person (or the run applying a person's answer) sets on an item; the rest (title, facts, detail…) is the run's
export const HUMAN = ["status", "answerNote", "answeredAt", "answers", "resolvedAt", "resolvedBy", "resolvedByName", "resolution", "snoozeUntil",
  "snoozedAt", "snoozedByName", "links", "resolvedRecord", "dismissKey", "ignoreReason", "ignoreRule", "reopenedAt", "reopenedByName", "appliedAt"];
const stamp = (d) => [d && d.answeredAt, d && d.resolvedAt, d && d.appliedAt, d && d.snoozedAt, d && d.reopenedAt].map((t) => (typeof t === "string" ? t : "")).sort().pop() || "";
// art/web: the two copies' data. The copy with the newest human stamp (answered / resolved / applied / snoozed /
// reopened) wins every HUMAN field it has; facts and the rest come from the Projects app (the run writes them there);
// anything only one side has is kept; history[] lines from both sides are kept (each once).
// Calendar events: the Projects app's event form has no Invite people box, so an edit there would drop the people
// invited on the website (and email them that they were taken off). Their attendees stay unless the app sent its own.
export function keepInvites(path, art, web) {
  if (!/^projects\/[^/]+\/events\/[^/]+$/.test(path) || !art || !web || !Array.isArray(web.attendees) || "attendees" in art) return art;
  return { ...art, attendees: web.attendees };
}
export function mergeReview(art, web) {
  if (!art || !web) return art || web || null;
  const out = { ...web, ...art };
  const win = stamp(web) > stamp(art) ? web : art;
  for (const k of HUMAN) if (k in win) out[k] = win[k];
  const h = [...(Array.isArray(art.history) ? art.history : []), ...(Array.isArray(web.history) ? web.history : [])];
  if (h.length) out.history = [...new Map(h.map((x) => [canon(x), x])).values()];
  return out;
}
// records that a review item Nick said Yes to removes (proposed.remove: a record path or a list of them; a path
// without "projects/<id>/" is under the item's own project; proposed {op:"delete", path} works too)
export function appliedRemoves(items) {
  const out = new Set();
  for (const [path, d] of items) {
    if (!d || d.status !== "applied" || !d.proposed || typeof d.proposed !== "object") continue;
    const base = /^projects\/[^/]+\//.test(path) ? path.split("/").slice(0, 2).join("/") + "/" : "";
    const rm = d.proposed.remove ?? (d.proposed.op === "delete" ? d.proposed.path : undefined);
    for (const r of Array.isArray(rm) ? rm : rm ? [rm] : []) {
      if (typeof r !== "string") continue;
      const p = /^(projects|review|ops)\//.test(r) ? r : base + r;
      if (okPath(p)) out.add(p);
    }
  }
  return out;
}
export const isSupplierRecord = (art, web) => [art, web].some((d) => !!d && NL.isSupplier(d));
// What the sync does instead of asking, for a record decide() would ask about (a/w: {data, version} or null; removes:
// appliedRemoves(...)): "merge" (review items on both sides), "mirrorDelete" (removed by an applied item),
// "keepWeb" (supplier record changed on both sides), else "ask" (noAsk: "supplier" = logged, never asked).
export function instead(path, a, w, removes) {
  if (isReviewPath(path) && a && w) return { act: "merge", data: mergeReview(a.data, w.data) };
  if (!a && w && removes && removes.has(path)) return { act: "mirrorDelete" };
  if (a && w && isSupplierRecord(a.data, w.data)) return { act: "keepWeb" };
  return isSupplierRecord(a?.data, w?.data) ? { act: "ask", noAsk: "supplier" } : { act: "ask" };
}

// Which change-log rows the next run must look at. People's changes (source "web"), plus writes through the sync door
// (source "sync") whose data isn't what this sync last agreed on: other scripts (photo audit, inspection proof, hub-attach,
// records fixes) write through the same door, and until 2026-12-08 their records never reached the Projects app.
// The sync's own writes are recognised because their data matches the fingerprint the commit recorded (no echo).
// Deletes through the sync door are left to the full run (it asks "Deleted on the website" for tracked records).
export function feedRows(rows, h) {
  return rows.filter((r) => r.path !== STATE_PATH && okPath(r.path) && !webOnly(r.path)
    && (r.source !== "sync" || (r.op !== "delete" && fp(r.after) !== h[r.path])));
}

// ---- budget lines for bills copied from the Projects app (owner decision 5, 2026-12-11; src/hub/budgetlink-core.ts) ----
// A NEW invoice record coming from the Projects app without a budget line: if its vendor has exactly ONE accepted
// proposal on that project (on a line), the bill goes on that line, marked lineAuto (visible and changeable in the Hub).
// Several → a Needs Your Call "assign" item (never for suppliers or EAS Framing: those stay in "Not on a line yet").
// get(path) → the record's data (artifact copy first, then website), or undefined; estimates: that project's records.
// → {data} (the record to write, changed or not) and, when a person must pick, {askPath, ask}.
export const isInvoicePath = (p) => typeof p === "string" && /^projects\/[^/]+\/invoices\/[^/]+$/.test(p);
export function lineFor(path, data, get, estimates, now) {
  if (!isInvoicePath(path) || !data || typeof data !== "object" || data.category) return { data };
  const proj = path.split("/").slice(0, 2).join("/"), p = get(proj) || {};
  const r = BL.forBill({ invoice: { ...data, id: path.split("/")[3] }, estimates, categories: Array.isArray(p.categories) ? p.categories : [], path, now });
  if (r.set) return { data: { ...data, ...r.set } };
  if (r.ask) {
    const askPath = `${proj}/review/bl_${path.split("/")[3]}`.slice(0, 400);
    if (okPath(askPath) && !get(askPath)) return { data, askPath, ask: r.ask };
  }
  return { data };
}

// ---- "Needs your call" items (same shape as the Projects app's review items) ----
export const askId = (path) => `review/sync-${fp(path)}`;
const LABEL = { invoices: "Invoices", estimates: "Estimates", draws: "Draws", changeOrders: "Change Orders", review: "Needs Your Call", jobcost: "Job Cost",
  punch: "Punch List", events: "Calendar", photos: "Site Photos", documents: "Plans & Documents", phases: "Schedule", closeout: "Closeout", rfis: "RFIs" };
const short = (v) => { const t = typeof v === "string" ? v : JSON.stringify(v); return t === undefined ? "(empty)" : t.length > 70 ? t.slice(0, 67) + "…" : t; };
export function describe(path, art, web, projName) {
  const parts = path.split("/"), d = (web || art || {});
  const name = d.title || d.name || [d.vendor, d.invoiceNo || d.number].filter(Boolean).join(" ") || parts[parts.length - 1];
  const where = parts[0] === "projects" ? [projName || parts[1], LABEL[parts[2]] || parts[2]].filter(Boolean).join(" · ") : parts[0];
  const keys = [...new Set(Object.keys(art || {}).concat(Object.keys(web || {})))].filter((k) => canon((art || {})[k]) !== canon((web || {})[k]));
  const lines = keys.slice(0, 8).map((k) => `• ${k}: website ${short((web || {})[k])} / Projects app ${short((art || {})[k])}`);
  if (keys.length > 8) lines.push(`• …and ${keys.length - 8} more fields`);
  return { where, name, lines };
}
export function askDoc(n, projName, now) {
  const { where, name, lines } = describe(n.path, n.artifact, n.website, projName);
  const del = /^Deleted on the website/.test(n.why) ? "web" : /^Deleted in the Projects app/.test(n.why) ? "art" : null;
  return {
    kind: "conflict", status: "open", rank: "2", runId: `sync-${now.slice(0, 10).replace(/-/g, "")}`, createdAt: now,
    source: "https://ultra-builders-app.netlify.app/hub", syncPath: n.path, syncWhy: n.why,
    title: del ? `${name} was deleted ${del === "web" ? "on the website" : "in the Projects app"}` : `${name}: changed in two places`,
    question: del === "web" ? `${where}: delete it in the Projects app too? "Put It Back" restores it on the website.`
      : del === "art" ? `${where}: delete it on the website too? "Put It Back" restores it in the Projects app.`
      : `${where}: which version is right?`,
    detail: `Facts (sync ${now.slice(0, 16).replace("T", " ")} UTC): ${n.why}. Nothing was overwritten.\n${lines.join("\n")}`,
    yesLabel: del ? "Delete It" : "Keep the Website Version",
    noLabel: del ? "Put It Back" : "Keep the Projects App Version",
  };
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
    err.status = r.status;
    // 504 = the API gave up waiting: a write refused for a version conflict is retried by the database API itself, endlessly
    // (rehearsal 2026-12-08); sending it again only starts another such loop, so a gateway timeout is not retried.
    if (attempt >= 3 || r.status < 500 || r.status === 504) throw err;
    await new Promise((res) => setTimeout(res, 1000 * attempt));
  }
}
// a write refused because the record changed meanwhile: PT409 (0026/0034; the API answers 409 and does not retry);
// 40001 and 504 kept for a database from before 0026, where the API retried 40001 itself, endlessly, until it timed out
const conflict = (e) => e.code === "40001" || e.code === "PT409" || e.status === 504;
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

// File name of an exported collection = its path with "/" replaced by "__". A path segment that itself starts with
// "__" (the website's company-wide calendar, projects/__company/events, 2026-12-17) gives four underscores in a row:
// "projects____company__events". An empty piece after splitting means the next piece starts with "__".
export function artFileColl(name) {
  const parts = name.split("__"), out = [];
  for (let i = 0; i < parts.length; i++) {
    if (parts[i] === "" && i + 1 < parts.length) { out.push("__" + parts[++i]); continue; }
    out.push(parts[i]);
  }
  return out.join("/");
}

// ---- artifact export (db_list as_file output: one JSON object per line, id/data/version/updatedAt) ----
function readArt(W) {
  const dir = join(W, "art"), art = new Map(), listed = new Set(), tooLarge = [];
  if (!existsSync(dir)) return { art, listed, tooLarge };
  for (const f of readdirSync(dir)) {
    if (!f.endsWith(".jsonl")) continue;
    const coll = artFileColl(f.slice(0, -6));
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
// Every file a record points to: {id (32 hex), name, …} objects and /_blob/<id> links (photo thumbnails).
// Owner 2026-12-08 ("photos ... can never happen"): a record is only useful if its files are on the website too.
export function fileRefs(data, into = new Map()) {
  const visit = (x) => {
    if (Array.isArray(x)) return x.forEach(visit);
    if (!x || typeof x !== "object") return;
    if (typeof x.id === "string" && /^[0-9a-f]{32}$/.test(x.id) && typeof x.name === "string" && !into.has(x.id)) {
      into.set(x.id, { id: x.id, name: x.name || "file", contentType: x.contentType || x.type || "", size: Number(x.size) || Number(x.sizeBytes) || 0 });
    }
    Object.values(x).forEach(visit);
  };
  visit(data);
  for (const m of JSON.stringify(data ?? null).matchAll(/\/_blob\/([0-9a-f]{32})/g)) {
    if (!into.has(m[1])) into.set(m[1], { id: m[1], name: "photo.jpg", contentType: "image/jpeg", size: 0 });
  }
  return into;
}
const EXT_TYPES = { pdf: "application/pdf", jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", gif: "image/gif",
  heic: "image/heic", mp4: "video/mp4", mov: "video/quicktime" };
// Which of these files the website's storage really has (asks storage itself, not the file list).
async function storedOnWebsite(ids) {
  const who = await rpc("hub_sync_whoami", {}), out = new Set(), list = [...ids];
  for (let i = 0; i < list.length; i += 10) {
    await Promise.all(list.slice(i, i + 10).map(async (id) => {
      const r = await fetch(`${URL_}/storage/v1/object/info/hub-files/${who}/${id}`, { headers: { apikey: KEY, "x-hub-sync-token": headers["x-hub-sync-token"] } });
      if (r.ok) out.add(id);
    }));
  }
  return out;
}
// Registers the files and writes <W>/files-needed.json: the ones storage doesn't have yet.
async function filesNeeded(W, refs) {
  if (!refs.size) { writeFileSync(join(W, "files-needed.json"), "[]"); return []; }
  const have = await storedOnWebsite(refs.keys());
  const need = [...refs.values()].filter((f) => !have.has(f.id));
  for (let i = 0; i < need.length; i += 400) await rpc("hub_sync_files", { p_files: need.slice(i, i + 400).map((f) => ({ ...f, contentType: f.contentType || EXT_TYPES[(f.name.split(".").pop() || "").toLowerCase()] || "application/octet-stream" })) });
  writeFileSync(join(W, "files-needed.json"), JSON.stringify(need, null, 1));
  return need;
}
const SUBS = ["invoices", "estimates", "draws", "changeOrders", "review", "jobcost", "punch", "events", "photos", "documents", "phases", "closeout", "rfis"];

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

  if (cmd === "todir") {   // <W>/art/*.jsonl → <W>/export/<path>.json (the layout scripts/hub-sync.mjs reads), for the final full copy
    const { art, tooLarge } = readArt(W);
    if (tooLarge.length) throw new Error(`too large to export: ${tooLarge.join(", ")}`);
    for (const [p, v] of art) { const f = join(W, "export", ...p.split("/")) + ".json"; mkdirSync(join(f, ".."), { recursive: true }); writeFileSync(f, JSON.stringify(v.data)); }
    console.log(`todir: ${art.size} records written to ${join(W, "export")}`);
    process.exit(0);
  }

  const state = await loadState();
  if (!state) throw new Error("no sync state yet: run init right after the final full copy");

  if (cmd === "feed") {
    const rows = []; let seq = state.seq;
    for (;;) { const r = await rpc("hub_sync_changes", { p_after: seq, p_limit: 1000 }); if (!r.length) break; rows.push(...r); seq = r[r.length - 1].seq; }
    const people = feedRows(rows, state.h);
    // also re-check records left over from the last run (refused writes, open "Needs your call" items)
    const paths = [...new Set(people.map((r) => r.path).concat(state.pending.filter((p) => !webOnly(p))))];
    write("feed.json", { from: state.seq, to: seq, paths, who: people.map((r) => ({ path: r.path, op: r.op, by: r.actor_name, at: r.at })) });
    const projects = [...new Set(Object.keys(state.h).filter((p) => /^projects\/[^/]+$/.test(p)).concat(paths.filter((p) => /^projects\/[^/]+$/.test(p))))];
    const all = new Set(["projects", "review", "runs", "ops"]);
    for (const p of projects) for (const s of SUBS) all.add(`${p}/${s}`);
    for (const p of Object.keys(state.h)) all.add(collOf(p));
    write("collections.json", { hourly: [...new Set(paths.map(collOf).concat(["review"]))].sort(), full: [...all].sort() });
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
    // sync questions in the Projects app (and their copies on the website)
    const asks = new Map();   // syncPath → {id, art, web}
    for (const [p, v] of art) if (p.startsWith("review/sync-") && v.data.syncPath) asks.set(v.data.syncPath, { id: p });
    const web = await webGet([...new Set([...scope, ...[...asks.values()].map((x) => x.id), ...[...scope].map(askId)])]);
    for (const [p, v] of web) if (v && p.startsWith("review/sync-") && v.data.syncPath && !asks.has(v.data.syncPath)) asks.set(v.data.syncPath, { id: p });
    const toArt = [], needs = [], agreed = {}, log = { toWeb: [], toArt: [], same: 0, ask: [], answered: [], merged: [], mirrored: [], supplierKept: [], lineAuto: [], lineAsk: [] };
    // records Nick's applied removal items took out of the Projects app (mirrored on the website without asking)
    const removes = appliedRemoves([...art].filter(([p]) => isReviewPath(p)).map(([p, v]) => [p, v.data]));
    const now = new Date().toISOString();
    const estimatesOf = (p) => { const c = p.split("/").slice(0, 2).join("/") + "/estimates/"; return [...art].filter(([k]) => k.startsWith(c) && k.split("/").length === 4).map(([k, v]) => ({ ...v.data, id: k.split("/")[3] })); };
    const projName = (p) => { const k = p.split("/").slice(0, 2).join("/"); return (art.get(k)?.data || web.get(k)?.data || {}).name; };
    // write the same record on both sides (used for sync questions themselves, so they never conflict)
    async function both(path, data) {
      const a = art.get(path), w = web.get(path);
      await rpc("hub_sync_write", { p_path: path, p_op: "set", p_data: data, p_base: w ? w.version : -1 });
      toArt.push({ op: "set", path, data, ...(a ? { ifVersion: a.version } : {}) });
      agreed[path] = fp(data);
    }
    // 0. register the files BEFORE any record is written: the write is what makes a file on a non-money record (punch,
    //    photos, documents…) visible to field staff, and it only does that for files already registered. Registering after
    //    the write left synced photos money-only: field staff saw broken pictures (found by the nightly sync-files rehearsal).
    const refs = new Map();
    for (const p of [...scope, ...asks.keys()]) {
      const a = art.get(p);
      if (a && (full || asks.has(p) || decide(p, a, web.get(p) || null, state.h[p]).act === "toWeb")) fileRefs(a.data, refs);
    }
    const need = await filesNeeded(W, refs);
    // 1. apply answers (Yes = "accepted", No = "ignored"), from whichever side was answered
    const handled = new Set();
    for (const [path, x] of asks) {
      const qa = art.get(x.id)?.data, qw = web.get(x.id)?.data;
      // "Done – I fixed it" (website buttons, 2026-12-10): on a "changed in two places" question the website version is
      // kept (the person fixed it there); on a delete question nothing is deleted (as "Put It Back")
      const q = [qa, qw].filter((d) => d && (d.status === "accepted" || d.status === "ignored" || d.status === "done"))
        .sort((m, n) => String(n.answeredAt || n.resolvedAt).localeCompare(String(m.answeredAt || m.resolvedAt)))[0];
      handled.add(x.id);
      if (!q) { if (qa && qw && fp(qa) === fp(qw)) agreed[x.id] = fp(qa); continue; }
      if (!listed.has(collOf(path))) { scope.delete(path); continue; }   // hourly run without that collection: next full run
      const a = art.get(path) ?? null, w = (web.has(path) ? web.get(path) : (await webGet([path])).get(path)) ?? null;
      const why = q.syncWhy || "", yes = q.status === "accepted" || (q.status === "done" && !/^Deleted /.test(why));
      try {
        if (/^Deleted on the website/.test(why)) {
          if (yes) { if (a) toArt.push({ op: "delete", path, ifVersion: a.version }); agreed[path] = null; }
          else if (a) { await rpc("hub_sync_write", { p_path: path, p_op: "set", p_data: a.data, p_base: w ? w.version : -1 }); agreed[path] = fp(a.data); }
        } else if (/^Deleted in the Projects app/.test(why)) {
          if (yes) { if (w) await rpc("hub_sync_write", { p_path: path, p_op: "delete", p_data: null, p_base: w.version }); agreed[path] = null; }
          else if (w) { toArt.push({ op: "set", path, data: w.data, ...(a ? { ifVersion: a.version } : {}) }); agreed[path] = fp(w.data); }
        } else if (yes && w) { toArt.push({ op: "set", path, data: w.data, ...(a ? { ifVersion: a.version } : {}) }); agreed[path] = fp(w.data); }
        else if (!yes && a) { const k = keepInvites(path, a.data, w?.data); await rpc("hub_sync_write", { p_path: path, p_op: "set", p_data: k, p_base: w ? w.version : -1 }); agreed[path] = fp(k);
          if (k !== a.data) toArt.push({ op: "set", path, data: k, ifVersion: a.version }); }
        await both(x.id, { ...q, status: "applied", appliedAt: now });
        log.answered.push(path);
      } catch (e) { needs.push({ path, why: `Answer not applied yet (${conflict(e) ? "changed again meanwhile" : e.message.slice(0, 120)}); will retry`, transient: true }); }
      scope.delete(path);
    }
    for (const id of handled) scope.delete(id);
    const decisions = [...scope].sort().map((p) => decide(p, art.get(p) || null, web.get(p) || null, state.h[p]));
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
          // a new bill from the Projects app: its budget line from the vendor's one accepted proposal (both copies get it)
          const ln = !w && isInvoicePath(d.path) && listed.has(collOf(d.path).replace(/invoices$/, "estimates"))
            ? lineFor(d.path, a.data, (p) => art.get(p)?.data ?? web.get(p)?.data, estimatesOf(d.path), now) : { data: keepInvites(d.path, a.data, w?.data) };
          await rpc("hub_sync_write", { p_path: d.path, p_op: "set", p_data: ln.data, p_base: w ? w.version : -1 });
          if (ln.data !== a.data) { toArt.push({ op: "set", path: d.path, data: ln.data, ifVersion: a.version }); agreed[d.path] = fp(ln.data); log.lineAuto.push(d.path); }
          else agreed[d.path] = d.fp;
          if (ln.ask && !art.get(ln.askPath)) {   // the question on both sides; an existing website copy (version conflict) is left as it is
            try { await both(ln.askPath, ln.ask); log.lineAsk.push(d.path); } catch (e) { if (!conflict(e)) console.log(`line question not posted for ${d.path}: ${e.message.slice(0, 120)}`); }
          }
          log.toWeb.push(d.path);
        } catch (e) {
          if (conflict(e)) needs.push({ path: d.path, why: "Changed on the website while the sync ran; will retry next run", transient: true });
          else needs.push({ path: d.path, why: `Website refused the copy: ${e.message.slice(0, 160)}` });
        }
      } else {
        const a = art.get(d.path), w = web.get(d.path), x = instead(d.path, a, w, removes);
        try {
          if (x.act === "merge") {          // review items: merged, never asked (owner 2026-12-10)
            await rpc("hub_sync_write", { p_path: d.path, p_op: "set", p_data: x.data, p_base: w.version });
            toArt.push({ op: "set", path: d.path, data: x.data, ifVersion: a.version });
            agreed[d.path] = fp(x.data); log.merged.push(d.path); continue;
          }
          if (x.act === "mirrorDelete") {   // deleted in the Projects app by Nick's own Yes on a removal item
            await rpc("hub_sync_write", { p_path: d.path, p_op: "delete", p_data: null, p_base: w.version });
            agreed[d.path] = null; log.mirrored.push(d.path); continue;
          }
          if (x.act === "keepWeb") {        // supplier record changed on both sides: the website version stays (RULES §10)
            toArt.push({ op: "set", path: d.path, data: w.data, ifVersion: a.version });
            agreed[d.path] = fp(w.data); log.supplierKept.push(d.path); continue;
          }
        } catch (e) {
          needs.push(conflict(e) ? { path: d.path, why: "Changed on the website while the sync ran; will retry next run", transient: true }
            : { path: d.path, why: `Website refused the copy: ${e.message.slice(0, 160)}` });
          continue;
        }
        // other supplier questions (one side deleted) are logged in log.json, never asked (RULES §10)
        needs.push({ path: d.path, why: d.why, artifact: a?.data ?? null, website: w?.data ?? null, ...(x.noAsk ? { noAsk: x.noAsk } : {}) });
      }
    }
    // 2. new questions: one per record, on both sides; an open one is left alone
    for (const n of needs) {
      if (n.transient || n.noAsk || !n.why || !okPath(n.path) || /^Website refused/.test(n.why)) continue;
      const id = askId(n.path), cur = art.get(id)?.data || web.get(id)?.data;
      if (cur && cur.status !== "applied") continue;
      try { await both(id, askDoc(n, projName(n.path), now)); log.ask.push(n.path); if (process.env.SYNC_DEBUG) console.log("asked", n.path, n.why); } catch (e) { n.why += ` (question not posted: ${e.message.slice(0, 80)})`; }
    }
    log.same = Object.keys(agreed).length - log.toArt.length - log.toWeb.length - log.ask.length - log.answered.length - log.merged.length - log.mirrored.length - log.supplierKept.length - log.lineAsk.length;
    write("log.json", { merged: log.merged, mirrored: log.mirrored, supplierKept: log.supplierKept, lineAuto: log.lineAuto, lineAsk: log.lineAsk, supplierNotAsked: needs.filter((n) => n.noAsk).map((n) => ({ path: n.path, why: n.why })) });
    for (const p of tooLarge) needs.push({ path: p, why: "Too large to read from the Projects app; not synced" });
    const batches = []; for (let i = 0; i < toArt.length; i += 25) batches.push(toArt.slice(i, i + 25));
    write("to-artifact.json", batches);
    write("needs.json", needs);
    write("agreed.json", { from: state.seq, to: feed.to, agreed, pending: needs.map((n) => n.path).filter(okPath) });
    console.log(`plan${full ? " (full)" : ""}: ${log.toWeb.length} copied to the website, ${log.toArt.length} to copy to the Projects app (${batches.length} db_write calls), ${log.answered.length} answers applied, ${log.merged.length} Needs Your Call items merged, ${log.mirrored.length} removals mirrored, ${log.supplierKept.length} supplier records kept as on the website (log.json), ${log.ask.length} new questions, ${needs.length} need a call, ${Math.max(0, log.same)} already in step; ${need.length} file(s) to copy (files-needed.json)`);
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
  if (cmd === "files") {   // upload <W>/files/<id>.<ext> (saved with read_asset from the Projects app) for files-needed.json
    const need = read("files-needed.json", []), who = await rpc("hub_sync_whoami", {});
    const local = new Map();
    if (existsSync(join(W, "files"))) for (const n of readdirSync(join(W, "files"))) { const m = n.match(/^([0-9a-f]{32})(\.|$)/); if (m) local.set(m[1], join(W, "files", n)); }
    const done = [], still = [];
    for (const f of need) {
      const p = local.get(f.id);
      if (!p) { still.push(f.id); continue; }
      const type = f.contentType || EXT_TYPES[(p.split(".").pop() || "").toLowerCase()] || "application/octet-stream";
      const r = await fetch(`${URL_}/storage/v1/object/hub-files/${who}/${f.id}`, { method: "POST",
        headers: { apikey: KEY, "x-hub-sync-token": headers["x-hub-sync-token"], "content-type": type, "x-upsert": "false" }, body: readFileSync(p) });
      const t = r.ok ? "" : await r.text();
      if (r.ok || /already exists|Duplicate/i.test(t)) done.push(f.id); else { console.error(`upload failed for ${f.id}: ${r.status} ${t.slice(0, 160)}`); still.push(f.id); }
    }
    if (done.length) await rpc("hub_mark_stored", { p_ids: done });
    const left = await storedOnWebsite(need.map((f) => f.id));
    const missing = need.filter((f) => !left.has(f.id)).map((f) => f.id);
    write("files-missing.json", missing);
    console.log(`files: ${done.length} copied to the website; ${missing.length} still missing${missing.length ? ": " + missing.join(",") : ""}`);
    if (missing.length) process.exitCode = 3;
    process.exit();
  }

  if (cmd === "check-files") {   // every record on the website: does storage have every file it points to?
    const paths = Object.keys(state.h).filter(okPath), refs = new Map(), where = new Map();
    const web = await webGet(paths);
    for (const [p, v] of web) if (v) { const r = fileRefs(v.data); for (const [id, f] of r) { if (!refs.has(id)) refs.set(id, f); if (!where.has(id)) where.set(id, p); } }
    const need = await filesNeeded(W, refs);
    write("files-needed.json", need.map((f) => ({ ...f, record: where.get(f.id) })));
    console.log(`check-files: ${refs.size} files on ${web.size} records; ${need.length} missing from website storage${need.length ? " → files-needed.json" : ""}`);
    if (need.length) process.exitCode = 3;
    process.exit();
  }
  console.error(`unknown command ${cmd}`); process.exit(1);
}
