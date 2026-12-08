// node scripts/migration-status.mjs — which migrations are on the LIVE database? (owner 2026-12-09, after 0024 was
// found missing). Read-only: for each migration it asks the API about one table it creates (or, if it creates none,
// one function with its exact argument names). "missing" = the API doesn't know it; "present" = it exists (a
// permission refusal counts as present). Exit 1 if any migration is missing, so deploy.sh can warn.
// Env: SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY (the public key). Run with NODE_USE_ENV_PROXY=1 in the cloud.
import { readdirSync, readFileSync } from "node:fs";

const DIR = new URL("../supabase/migrations/", import.meta.url);
const URL_ = (process.env.SUPABASE_URL || "").replace(/\/$/, ""), KEY = process.env.SUPABASE_PUBLISHABLE_KEY || "";
const ZERO = "00000000-0000-0000-0000-000000000000";

/** One thing to ask about per migration: the first public table, else the first public function with its args. */
export function probeFor(sql) {
  const t = sql.match(/create table (?:if not exists )?public\.([a-z_0-9]+)/i);
  if (t) return { kind: "table", name: t[1] };
  const f = sql.match(/create (?:or replace )?function public\.([a-z_0-9]+)\s*\(([^)]*)\)/i);
  if (!f) return null;
  const args = {};
  for (const a of f[2].split(",").map((s) => s.trim()).filter(Boolean)) {
    const [name, ...type] = a.replace(/\s+default\s+.*$/i, "").split(/\s+/);
    if (/default/i.test(a)) continue;   // optional: leave out
    const ty = type.join(" ").toLowerCase();
    args[name] = ty.includes("uuid") ? (ty.endsWith("[]") ? [] : ZERO) : ty.includes("bool") ? false
      : /int|numeric|bigint/.test(ty) ? 0 : ty.includes("json") ? {} : ty.includes("date") || ty.includes("time") ? null : ty.endsWith("[]") ? [] : "";
  }
  return { kind: "function", name: f[1], args };
}
/** present / missing / unknown from the API's answer code. */
export function verdict(code) {
  if (code === "PGRST205" || code === "PGRST202") return "missing";
  if (!code || /^(42501|22|23|P0|PT|42883)/.test(code)) return "present";   // refused or rejected = it exists
  return "unknown";
}

async function main() {
  if (!URL_ || !KEY) { console.error("set SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY"); process.exit(2); }
  const h = { apikey: KEY, "content-type": "application/json" };
  const missing = [];
  for (const f of readdirSync(DIR).filter((n) => /^\d{4}_.*\.sql$/.test(n)).sort()) {
    const p = probeFor(readFileSync(new URL(f, DIR), "utf8"));
    if (!p) { console.log(`${f}: no table or function to check`); continue; }
    const r = p.kind === "table"
      ? await fetch(`${URL_}/rest/v1/${p.name}?select=*&limit=0`, { headers: h })
      : await fetch(`${URL_}/rest/v1/rpc/${p.name}`, { method: "POST", headers: h, body: JSON.stringify(p.args) });
    const body = await r.text(); let code = null; try { code = JSON.parse(body)?.code ?? null; } catch { /* not json */ }
    const v = r.ok ? "present" : verdict(code);
    if (v === "missing") missing.push(f);
    console.log(`${f}: ${v} (${p.kind} ${p.name}${r.ok ? "" : `, ${code ?? r.status}`})`);
  }
  console.log(missing.length ? `MISSING ON LIVE: ${missing.join(", ")}` : "ALL MIGRATIONS PRESENT");
  process.exit(missing.length ? 1 : 0);
}
if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split("/").pop())) main();
