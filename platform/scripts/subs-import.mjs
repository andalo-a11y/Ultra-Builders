// Loads the Subcontractors & suppliers directory (scripts/data/subs.json) into the website's Project Hub, one record per
// business at subs/<id>, which the Subcontractors page (/hub/subs) shows to staff. Website only: never synced to the
// Projects app (scripts/hub-twoway.mjs leaves subs/ alone), never shown to guests (portals read projects/ only).
//
//   node scripts/subs-import.mjs [scripts/data/subs.json] [--dry-run]
//
// Every card is checked with the same rules as the page's save (src/lib/subs-core.ts): business contact info only,
// anything that looks like a tax ID / SSN / bank or policy number is refused, https websites only, EAS Framing only
// under "Our crew". Safe to run again: a card that is unchanged is skipped, and a card that staff have edited on the
// website (origin "staff") is never overwritten — the script lists it instead. Writes go through hub_sync_write with
// the record's current version (a card created or changed in the meantime is refused, not overwritten).
// Auth: the company's Project Hub sync key in the x-hub-sync-token header (added by the network proxy in the cloud
// environment; elsewhere HUB_SYNC_TOKEN). Env: SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY. Exit 0 and "SUBS IMPORT OK".
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { cleanSub, okSubId, SUBS_COLL } from "../src/lib/subs-core.ts";

const DEFAULT_FILE = new URL("./data/subs.json", import.meta.url);

/** Checks every card of the data file; returns the records to write and the reasons to stop. */
export function buildRecords(file, now = new Date().toISOString()) {
  const errors = [], ids = new Set(), records = [];
  const list = file && Array.isArray(file.subs) ? file.subs : null;
  if (!list) return { records, errors: ["the file has no subs list"] };
  list.forEach((raw, i) => {
    const where = `card ${i + 1} (${raw && raw.id})`;
    if (!raw || typeof raw !== "object") { errors.push(`${where}: not an object`); return; }
    if (!okSubId(raw.id)) { errors.push(`${where}: bad id`); return; }
    if (ids.has(raw.id)) { errors.push(`${where}: duplicate id`); return; }
    ids.add(raw.id);
    const { sub, errors: e } = cleanSub(raw, { name: "Import (invoices, email, web)", origin: "import", now, rev: 1 });
    for (const x of e) errors.push(`${where}: ${x}`);
    records.push({ path: `${SUBS_COLL}/${raw.id}`, data: sub });
  });
  return { records, errors };
}

// same fingerprint rule as hub-twoway.mjs (key order doesn't matter); the stamp fields are left out so a re-run is a no-op
export function canon(x) {
  if (Array.isArray(x)) return `[${x.map(canon).join(",")}]`;
  if (x && typeof x === "object") return `{${Object.keys(x).sort().map((k) => `${JSON.stringify(k)}:${canon(x[k])}`).join(",")}}`;
  return JSON.stringify(x);
}
const body = (d) => ({ ...d, rev: 0, updatedAt: 0, updatedBy: 0 });
export const same = (a, b) => !!a && !!b && canon(body(a)) === canon(body(b));

/** What to do with each card, given what the website has now ({path → {data, version}}). */
export function plan(records, current) {
  const out = { create: [], update: [], same: [], kept: [] };
  for (const r of records) {
    const cur = current.get(r.path);
    if (!cur || cur.data == null) out.create.push(r);
    else if (cur.data.origin === "staff") out.kept.push({ ...r, cur });
    else if (same(cur.data, r.data)) out.same.push(r);
    else out.update.push({ ...r, cur, data: { ...r.data, rev: (Number(cur.data.rev) || 0) + 1 } });
  }
  return out;
}

async function main() {
  const args = process.argv.slice(2), dry = args.includes("--dry-run"), [src] = args.filter((a) => a !== "--dry-run");
  const file = JSON.parse(readFileSync(src || DEFAULT_FILE, "utf8"));
  const { records, errors } = buildRecords(file);
  if (errors.length) { for (const e of errors) console.error(`error: ${e}`); console.error("nothing written"); process.exit(1); }
  const n = (k) => records.filter((r) => (k === "website" ? r.data.website : r.data[k].length)).length;
  console.log(`file: ${records.length} businesses · phone ${n("phones")} · email ${n("emails")} · address ${n("addresses")} · website ${n("website")}`);
  if (dry) { console.log("dry run: nothing written"); process.exit(0); }
  const URL_ = (process.env.SUPABASE_URL || "").replace(/\/$/, ""), KEY = process.env.SUPABASE_PUBLISHABLE_KEY || "";
  if (!URL_ || !KEY) { console.error("set SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY"); process.exit(1); }
  const headers = { apikey: KEY, "content-type": "application/json", "x-hub-sync-token": process.env.HUB_SYNC_TOKEN || "proxy-injected" };
  const rpc = async (name, b) => {
    const r = await fetch(`${URL_}/rest/v1/rpc/${name}`, { method: "POST", headers, body: JSON.stringify(b) });
    const t = await r.text(); if (!r.ok) throw new Error(`${name} failed (${r.status}): ${t.slice(0, 300)}`); return t ? JSON.parse(t) : null;
  };
  if (!(await rpc("hub_sync_whoami", {}))) throw new Error("the sync key was not accepted (check the x-hub-sync-token credential)");
  const current = new Map();
  for (let i = 0; i < records.length; i += 100) {
    const got = await rpc("hub_sync_get", { p_paths: records.slice(i, i + 100).map((r) => r.path) });
    for (const g of got || []) current.set(g.path, { data: g.data, version: Number(g.version) });
  }
  const p = plan(records, current);
  let failed = 0;
  for (const r of [...p.create, ...p.update]) {
    try { await rpc("hub_sync_write", { p_path: r.path, p_op: "set", p_data: r.data, p_base: r.cur ? r.cur.version : -1 }); }
    catch (e) { failed++; console.error(`not written ${r.path}: ${e.message}`); }
  }
  for (const k of p.kept) console.log(`kept (edited on the website, not overwritten): ${k.path}`);
  console.log(`created ${p.create.length} · updated ${p.update.length} · unchanged ${p.same.length} · kept ${p.kept.length} · failed ${failed}`);
  if (failed) process.exit(1);
  console.log("SUBS IMPORT OK");
}
if (import.meta.url === pathToFileURL(process.argv[1] || "").href) main().catch((e) => { console.error(e.message); process.exit(1); });
