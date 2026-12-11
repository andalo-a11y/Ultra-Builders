// Set one Hub project's status (owner OK 2026-12-11; migration 0052, DATA-MAP §8am): Claude sets the statuses the owner
// names ("40 Mt Wilson Bathroom is finished"), through the company's sync key, the same way scripts/hub-notes.mjs writes.
//
//   node scripts/hub-status.mjs <projectPath> <status>            dry run (default): reads the record, says what would change
//   node scripts/hub-status.mjs <projectPath> <status> --apply    writes it (version-checked)
//
// <projectPath>: "projects/<id>" or just "<id>"; <status>: bidding | active | on_hold | closed ("on hold" also accepted).
// Only the status (and updatedAt) changes; every other field is written back exactly as read, and the write carries the
// version that was read, so a change made meanwhile is never overwritten (the database refuses it: run again).
// Never invent: run it only for a status the owner named (RULES §2: runs never close a project themselves).
// The two-way sync copies the change to the Projects app like any other website change (the record isn't website-only).
// Env: SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY; sync key header via the network proxy (or HUB_SYNC_TOKEN).

export const STATUSES = ["bidding", "active", "on_hold", "closed"];
const SEG = /^[A-Za-z0-9_.~:@+-]{1,200}$/;

// "<id>" or "projects/<id>" → "projects/<id>", or null if it isn't a project record path
export function projectPath(arg) {
  const s = String(arg ?? "").trim().replace(/^\/+|\/+$/g, "");
  const id = s.startsWith("projects/") ? s.slice(9) : s;
  return SEG.test(id) && id !== "." && id !== ".." && !id.includes("/") ? `projects/${id}` : null;
}
export function normStatus(arg) {
  const s = String(arg ?? "").trim().toLowerCase().replace(/[\s-]+/g, "_");
  return STATUSES.includes(s) ? s : null;
}
// what the record would become: only status + updatedAt change; null = nothing to do
export function nextRecord(cur, status, now) {
  const was = STATUSES.includes(cur?.status) ? cur.status : "active";
  if (cur && cur.status === status) return null;
  return { was, data: { ...cur, status, updatedAt: now } };
}

async function main() {
  const [pathArg, statusArg, flag] = process.argv.slice(2);
  const path = projectPath(pathArg), status = normStatus(statusArg);
  if (!path || !status || (flag && flag !== "--apply")) {
    console.error("usage: node scripts/hub-status.mjs <projectPath> <bidding|active|on_hold|closed> [--apply]");
    process.exit(1);
  }
  const apply = flag === "--apply";
  const URL_ = process.env.SUPABASE_URL, KEY = process.env.SUPABASE_PUBLISHABLE_KEY;
  if (!URL_ || !KEY) { console.error("needs SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY (and the sync key header)"); process.exit(1); }
  const headers = { apikey: KEY, "content-type": "application/json", "x-hub-sync-token": process.env.HUB_SYNC_TOKEN || "proxy-injected" };
  const rpc = async (name, body) => {
    const r = await fetch(`${URL_}/rest/v1/rpc/${name}`, { method: "POST", headers, body: JSON.stringify(body) });
    const t = await r.text(); if (!r.ok) throw new Error(`${name} ${r.status}: ${t.slice(0, 200)}`); return t ? JSON.parse(t) : null;
  };
  const cur = (await rpc("hub_sync_get", { p_paths: [path] }))[0];
  if (!cur || cur.version === -1 || !cur.data) { console.error(`${path}: no such project`); process.exit(1); }
  const name = cur.data.name || path;
  const next = nextRecord(cur.data, status, new Date().toISOString());
  if (!next) { console.log(`${path} (${name}): already ${status}; nothing to do`); return; }
  console.log(`${apply ? "APPLY" : "DRY RUN (no writes)"}: ${path} (${name}): ${next.was} → ${status} (version ${cur.version})`);
  if (!apply) { console.log("Run again with --apply to write it."); return; }
  try {
    const v = await rpc("hub_sync_write", { p_path: path, p_op: "set", p_data: next.data, p_base: cur.version });
    console.log(`written (version ${v})`);
  } catch (e) {
    console.error(`not written: ${e.message.slice(0, 200)}${/409|PT409|changed by someone/.test(e.message) ? " — changed meanwhile; run again" : ""}`);
    process.exit(1);
  }
}

if (import.meta.url === `file://${process.argv[1]}`) await main();
