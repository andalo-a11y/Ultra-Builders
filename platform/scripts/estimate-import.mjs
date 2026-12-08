// Creates a project in the Project Hub (if it isn't there) and loads a finished estimate into it, from the JSON that
// scripts/estimate-extract.py makes out of a delivered estimate workbook. Used once, for Appel (owner decision
// 2026-12-09: "import Appel only, as a new project with its existing estimate"). Running it again replaces that same
// imported estimate (same project + estimate name); estimates made in the app are never touched.
//
//   python3 -I scripts/estimate-extract.py <Appel workbook.xlsx> docs/plans/estimator-sources/private/appel-estimate.json
//   node scripts/estimate-import.mjs docs/plans/estimator-sources/private/appel-estimate.json [--project appel-telluride] [--dry-run]
//
// The extract holds client data: keep it in the git-ignored estimator-sources/private/ folder. Auth: the company's
// Project Hub sync key in the x-hub-sync-token header (the network proxy adds it in the cloud environment; elsewhere
// HUB_SYNC_TOKEN). Env: SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY. Exit 0 and "ESTIMATE IMPORT OK" on success.
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const LINE_ID = /^(P[0-9]{2}|PM)-[0-9]{3,4}$/, CSI = /^[0-9]{2} [0-9]{2} [0-9]{2}$/, UNIT = /^[A-Za-z0-9$][A-Za-z0-9/.%$-]{0,11}$/;
const PROJ = /^[A-Za-z0-9_.~:@+-]{1,200}$/;
const KINDS = ["assumption", "rfi", "pm_note", "exclusion", "alternate", "risk", "plan_sheet", "rev2"];
const BASIS = ["material", "sub", "labor", "equipment", "allowance"], SOURCES = ["DB INVOICE", "DB LEGACY", "BENCHMARK", "MARKET", "ALLOWANCE"];
// The same shapes the database refuses (private.no_c3): card / bank / tax-ID numbers.
const C3 = /\b(\d[ -]?){13,19}\b|\b\d{3}-\d{2}-\d{4}\b|\b\d{2}-\d{7}\b|\brouting\s*(no|number|#)|\baccount\s*(no|number|#)/i;

export const slug = (s) => String(s || "").toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60);

/** Checks the extract the way the database will, so a bad row is found before anything is written. */
export function check(x) {
  const errors = [];
  const e = x?.estimate, p = x?.project;
  if (!e || typeof e !== "object" || !Array.isArray(e.lines)) return { errors: ["no estimate.lines in this file (is it an estimate-extract.py result?)"] };
  if (!p || typeof p.name !== "string" || !p.name.trim()) errors.push("project.name missing");
  if (typeof e.name !== "string" || !e.name.trim() || e.name.length > 160) errors.push("estimate.name missing or longer than 160");
  const ids = new Set();
  e.lines.forEach((l, i) => {
    const w = `line ${i + 1} (${l?.line_id})`;
    if (!LINE_ID.test(String(l.line_id))) errors.push(`${w}: bad Line ID`);
    if (ids.has(l.line_id)) errors.push(`${w}: duplicate Line ID`); ids.add(l.line_id);
    if (!CSI.test(String(l.csi))) errors.push(`${w}: bad CSI code`);
    if (l.unit != null && !UNIT.test(String(l.unit))) errors.push(`${w}: unit "${l.unit}" not accepted`);
    if (!BASIS.includes(l.basis)) errors.push(`${w}: basis "${l.basis}"`);
    if (!SOURCES.includes(l.cost_source)) errors.push(`${w}: cost source "${l.cost_source}"`);
    if (typeof l.description !== "string" || !l.description || l.description.length > 600) errors.push(`${w}: description missing or too long`);
    if (l.qty != null && !(l.qty >= 0)) errors.push(`${w}: negative quantity`);
    if (l.rate_cents != null && !(Number.isInteger(l.rate_cents) && l.rate_cents >= 0)) errors.push(`${w}: unit cost not whole cents ≥ 0`);
    if (JSON.stringify(l.trace ?? {}).length > 6000) errors.push(`${w}: trace too large`);
    if (C3.test(JSON.stringify(l))) errors.push(`${w}: looks like it holds a bank/card/tax-ID number`);
  });
  (e.notes ?? []).forEach((n, i) => {
    const w = `note ${i + 1} (${n?.kind})`;
    if (!KINDS.includes(n.kind)) errors.push(`${w}: kind`);
    if (typeof n.body !== "string" || !n.body || n.body.length > 2000) errors.push(`${w}: body missing or longer than 2000`);
    if (C3.test(JSON.stringify(n))) errors.push(`${w}: looks like it holds a bank/card/tax-ID number`);
  });
  if (JSON.stringify(e.facts ?? {}).length > 200000) errors.push("facts too large");
  if (C3.test(JSON.stringify(e.facts ?? {}))) errors.push("facts look like they hold a bank/card/tax-ID number");
  return { errors };
}

/** Direct cost in cents, as the database computes it (sum of round(qty × unit cost) over the live lines). */
export const directCents = (lines) => lines.filter((l) => !l.removed_reason).reduce((s, l) => s + Math.round((Number(l.qty) || 0) * (Number(l.rate_cents) || 0)), 0);

async function main() {
  const args = process.argv.slice(2), dry = args.includes("--dry-run");
  const pi = args.indexOf("--project"), src = args.filter((a, i) => !a.startsWith("--") && !(pi >= 0 && i === pi + 1))[0];
  if (!src) { console.error("usage: node scripts/estimate-import.mjs <extract.json> [--project <hub id>] [--dry-run]"); process.exit(1); }
  const x = JSON.parse(readFileSync(src, "utf8"));
  const { errors } = check(x);
  if (errors.length) { for (const e of errors.slice(0, 40)) console.error(`error: ${e}`); console.error(`${errors.length} problem(s); nothing written`); process.exit(1); }
  const e = x.estimate, project = pi >= 0 ? args[pi + 1] : slug(x.project.name);
  if (!PROJ.test(project || "")) { console.error(`bad project id "${project}"`); process.exit(1); }
  const live = e.lines.filter((l) => !l.removed_reason).length;
  console.log(`estimate "${e.name}": ${live} lines + ${e.lines.length - live} removed by PM, ${(e.notes ?? []).length} notes; direct $${(directCents(e.lines) / 100).toLocaleString("en-US", { minimumFractionDigits: 2 })}`);
  console.log(`project: projects/${project} (${x.project.name}${x.project.address ? ", " + x.project.address : ""})`);
  if (dry) { console.log("dry run: nothing written"); process.exit(0); }
  const URL_ = (process.env.SUPABASE_URL || "").replace(/\/$/, ""), KEY = process.env.SUPABASE_PUBLISHABLE_KEY || "";
  if (!URL_ || !KEY) { console.error("set SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY"); process.exit(1); }
  const headers = { apikey: KEY, "content-type": "application/json", "x-hub-sync-token": process.env.HUB_SYNC_TOKEN || "proxy-injected" };
  const rpc = async (name, body) => {
    const r = await fetch(`${URL_}/rest/v1/rpc/${name}`, { method: "POST", headers, body: JSON.stringify(body) });
    const t = await r.text(); if (!r.ok) throw new Error(`${name} failed (${r.status}): ${t.slice(0, 300)}`); return t ? JSON.parse(t) : null;
  };
  if (!(await rpc("hub_sync_whoami", {}))) throw new Error("the sync key was not accepted (check the x-hub-sync-token credential)");
  const path = `projects/${project}`, got = await rpc("hub_sync_get", { p_paths: [path] });
  if (got.some((r) => r.path === path && Number(r.version) >= 0 && r.data)) console.log(`${path} is already in the Hub: left as it is`);
  else {
    await rpc("hub_sync_write", { p_path: path, p_op: "set", p_base: -1,
      p_data: { name: String(x.project.name).slice(0, 160), address: String(x.project.address || "").slice(0, 300), note: "Created by the estimate import (bid set estimate)." } });
    console.log(`created ${path}`);
  }
  const { lines, notes, ...head } = e;
  const id = await rpc("estimator_sync_estimate", { p_project: project, p: { ...head, lines, notes: notes ?? [] } });
  console.log(`estimate loaded: ${id}`);
  console.log("ESTIMATE IMPORT OK");
}
if (import.meta.url === pathToFileURL(process.argv[1] || "").href) main().catch((err) => { console.error(err.message); process.exit(1); });
