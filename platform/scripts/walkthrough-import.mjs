// Imports a finished 3D walkthrough model into a Project Hub project as a Reviewed walkthrough (migration 0035,
// owner decision 2026-12-09: "import Appel as the first completed walkthrough, keeping the Appel look"). It arrives
// Reviewed and NOT shared with the client: the office shares it from the app. Running it again replaces that same
// imported walkthrough (same project + title); walkthroughs built in the app are never touched.
//
//   node scripts/walkthrough-import.mjs <model.json> --project <hub project id> [--title "3D walkthrough"]
//        [--site <site.json> | --site '<json>'] [--dry-run]
//
// The model holds client data (C1): keep it in the git-ignored docs/plans/walkthrough-sources/private/ folder, never in
// git. The site settings (which look, and where the ground / hillside / terrace are) are not in git either: pass them
// with --site (a file or the JSON itself), or put a "site" object in the model. Without one the plain neutral look is used.
// Auth: the company's Project Hub sync key in the x-hub-sync-token header (the network proxy adds it in the cloud
// environment; elsewhere HUB_SYNC_TOKEN). Env: SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY.
// Exit 0 and "WALKTHROUGH IMPORT OK" on success.
import { existsSync, readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const PROJ = /^[A-Za-z0-9_.~:@+-]{1,200}$/;
// The same shapes the database refuses (private.no_c3): card / bank / tax-ID numbers.
const C3 = /\b(\d[ -]?){13,19}\b|\b\d{3}-\d{2}-\d{4}\b|\b\d{2}-\d{7}\b|\brouting\s*(no|number|#)|\baccount\s*(no|number|#)/i;
const num = (v) => typeof v === "number" && Number.isFinite(v);
const pt = (p) => Array.isArray(p) && p.length >= 2 && num(p[0]) && num(p[1]);
const poly = (p) => Array.isArray(p) && p.length >= 3 && p.every(pt);

/** Checks a model the way the database and the viewer will, so a bad file is found before anything is written. */
export function check(m) {
  const errors = [];
  if (!m || typeof m !== "object" || Array.isArray(m)) return { errors: ["not a model object"] };
  if (!Array.isArray(m.levels) || m.levels.length < 1 || m.levels.length > 12) errors.push("levels: 1 to 12 needed");
  const size = JSON.stringify(m).length;
  if (size > 4_000_000) errors.push(`model is ${size} bytes (4 MB at most)`);
  (m.levels ?? []).forEach((L, i) => {
    const w = `level ${i + 1} (${L?.name})`;
    if (typeof L?.name !== "string" || !L.name.trim() || L.name.length > 40) errors.push(`${w}: name missing or longer than 40`);
    if (!num(L?.y) || !num(L?.h) || L.h <= 0) errors.push(`${w}: y / h must be numbers`);
    if (!Array.isArray(L?.floors) || !L.floors.every((f) => Array.isArray(f) && poly(f[0]))) errors.push(`${w}: floors must be [polygon, kind] pairs`);
    if (!Array.isArray(L?.walls) || !L.walls.every(poly)) errors.push(`${w}: walls must be polygons`);
    for (const k of ["glass", "solid", "rail"]) if (L?.[k] != null && !(Array.isArray(L[k]) && L[k].every((s) => Array.isArray(s) && pt(s[0]) && pt(s[1])))) errors.push(`${w}: ${k} must be [a, b] segments`);
    (L?.labels ?? []).forEach((lb, j) => {
      if (!Array.isArray(lb) || typeof lb[0] !== "string" || lb[0].length > 80 || !num(lb[1]) || !num(lb[2])) errors.push(`${w}: label ${j + 1} must be [name ≤ 80, x, z]`);
    });
  });
  (m.stairs ?? []).forEach((s, i) => {
    if (!Number.isInteger(s?.frm) || !Number.isInteger(s?.to) || !m.levels?.[s.frm] || !m.levels?.[s.to] || !pt(s.a) || !pt(s.b)) errors.push(`stair ${i + 1}: frm / to / a / b`);
  });
  (m.roofs ?? []).forEach((r, i) => { if (!poly(r?.poly) || !num(r?.y)) errors.push(`roof ${i + 1}: poly / y`); });
  if (m.site != null) {
    const s = m.site;
    if (typeof s !== "object" || Array.isArray(s)) errors.push("site must be an object");
    else if (s.preset === "appel" && !(["ground", "cut", "hill", "clip"].every((k) => num(s[k])) && Array.isArray(s.keepOut) && s.keepOut.length === 4 && s.keepOut.every(num)))
      errors.push("site preset appel needs ground, cut, hill, clip (numbers) and keepOut [x0, x1, z0, z1]");
  }
  if (C3.test(JSON.stringify(m))) errors.push("the model looks like it holds a bank / card / tax-ID number");
  return { errors };
}

function readSite(arg) {
  if (!arg) return null;
  const txt = arg.trim().startsWith("{") ? arg : existsSync(arg) ? readFileSync(arg, "utf8") : null;
  if (txt == null) throw new Error(`--site: no such file ${arg}`);
  return JSON.parse(txt);
}

async function main() {
  const args = process.argv.slice(2), dry = args.includes("--dry-run");
  const opt = (k) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : undefined; };
  const taken = new Set(["--project", "--title", "--site"].flatMap((k) => { const i = args.indexOf(k); return i >= 0 ? [i, i + 1] : []; }));
  const src = args.filter((a, i) => !a.startsWith("--") && !taken.has(i))[0];
  const project = opt("--project"), title = (opt("--title") || "3D walkthrough").trim();
  if (!src || !project) { console.error("usage: node scripts/walkthrough-import.mjs <model.json> --project <hub id> [--title …] [--site <file|json>] [--dry-run]"); process.exit(1); }
  if (!PROJ.test(project)) { console.error(`bad project id "${project}"`); process.exit(1); }
  if (!title || title.length > 160) { console.error("title: 1 to 160 characters"); process.exit(1); }
  const model = JSON.parse(readFileSync(src, "utf8"));
  const site = readSite(opt("--site"));
  if (site) model.site = site;
  const { errors } = check(model);
  if (errors.length) { for (const e of errors.slice(0, 40)) console.error(`error: ${e}`); console.error(`${errors.length} problem(s); nothing written`); process.exit(1); }
  const labels = model.levels.reduce((s, L) => s + (L.labels ?? []).length, 0);
  console.log(`model: ${model.levels.length} levels (${model.levels.map((L) => L.name).join(", ")}), ${labels} room labels, ${(model.stairs ?? []).length} stairs, ${(model.roofs ?? []).length} roofs, ${(JSON.stringify(model).length / 1024).toFixed(0)} KB`);
  console.log(`look: ${model.site?.preset === "appel" ? "appel (hillside site)" : "neutral"}; into projects/${project} as "${title}" (Reviewed, not shared with the client)`);
  if (dry) { console.log("dry run: nothing written"); process.exit(0); }
  const URL_ = (process.env.SUPABASE_URL || "").replace(/\/$/, ""), KEY = process.env.SUPABASE_PUBLISHABLE_KEY || "";
  if (!URL_ || !KEY) { console.error("set SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY"); process.exit(1); }
  const headers = { apikey: KEY, "content-type": "application/json", "x-hub-sync-token": process.env.HUB_SYNC_TOKEN || "proxy-injected" };
  const rpc = async (name, body) => {
    const r = await fetch(`${URL_}/rest/v1/rpc/${name}`, { method: "POST", headers, body: JSON.stringify(body) });
    const t = await r.text(); if (!r.ok) throw new Error(`${name} failed (${r.status}): ${t.slice(0, 300)}`); return t ? JSON.parse(t) : null;
  };
  if (!(await rpc("hub_sync_whoami", {}))) throw new Error("the sync key was not accepted (check the x-hub-sync-token credential)");
  const id = await rpc("walkthrough_sync_import", { p_project: project, p_title: title, p_model: model,
    p_meta: { imported: new Date().toISOString().slice(0, 10), from: "artifact" } });
  console.log(`walkthrough ${id}: open /hub/walkthrough?id=${id}`);
  console.log("WALKTHROUGH IMPORT OK");
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) main().catch((e) => { console.error(String(e?.message ?? e)); process.exit(1); });
