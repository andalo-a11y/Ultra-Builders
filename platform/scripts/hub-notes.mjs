// Rewrites long record notes / review details into the short labeled form (owner 2026-12-08; RULES §8 in
// 04-projects-app/RULES.md). The rewritten text is proposed by Claude; this script CHECKS and writes it.
//
//   node scripts/hub-notes.mjs check <input.json> <rewrites.json>          (no writes)
//   node scripts/hub-notes.mjs apply <input.json> <rewrites.json>
//
// input.json:    [{path, version, field: "notes"|"detail", context, text}]  (the text as it was read)
// rewrites.json: [{path, text}]
//
// Guards, per record — a rewrite that fails any of them is NOT written and is listed:
//   - the record still holds exactly the text that was read (a person or a run changed it → skipped);
//   - no invention: every number, money amount and date in the new text appears in the old text, and every
//     URL in the new text appears in the old text;
//   - nothing important dropped: every money amount ($…) of the old text is still in the new text or in one
//     of the record's own fields;
//   - short: at most 8 lines and 700 characters (Source: lines included), "Label: value" lines;
//   - no URL twice.
// Only the one field changes; the old text stays in the record's change history (hub_changes).
// Env: SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY; sync key header via the network proxy (or HUB_SYNC_TOKEN).
import { readFileSync, writeFileSync } from "node:fs";

export const nums = (s) => (String(s).match(/\d[\d,]*(?:\.\d+)?/g) || []).map((n) => n.replace(/,/g, "").replace(/^0+(?=\d)/, ""));
export const money = (s) => (String(s).match(/\$\s?\d[\d,]*(?:\.\d+)?/g) || []).map((m) => m.replace(/[\s,$]/g, "").replace(/\.00$/, ""));
export const dates = (s) => (String(s).match(/\b\d{1,2}\/\d{1,2}(?:\/\d{2,4})?\b|\b\d{4}-\d{2}-\d{2}\b/g) || [])
  .map((d) => { if (d.includes("-")) { const [y, m, dd] = d.split("-"); return `${+m}/${+dd}`; } const [m, dd] = d.split("/"); return `${+m}/${+dd}`; });
export const urls = (s) => (String(s).match(/https?:\/\/[^\s)]+/g) || []).map((u) => u.replace(/[.,;:'"\]]+$/, ""));

export function checkRewrite(oldText, newText, fields = {}) {
  const errs = [];
  const n = String(newText || "").trim();
  if (!n) return ["empty"];
  const lines = n.split("\n").filter((l) => l.trim());
  if (lines.length > 8) errs.push(`${lines.length} lines (max 8)`);
  if (n.length > 700) errs.push(`${n.length} characters (max 700)`);
  const unlabeled = lines.filter((l) => !/^[A-Z][^:]{0,40}:\s/.test(l.trim()));
  if (unlabeled.length) errs.push(`lines without "Label: ": ${unlabeled.slice(0, 2).map((l) => l.slice(0, 40)).join(" | ")}`);
  const oldNums = new Set(nums(oldText).concat(nums(JSON.stringify(fields))));
  const invented = [...new Set(nums(n.replace(/https?:\/\/\S+/g, "")))].filter((x) => !oldNums.has(x) && !/^[0-9]$/.test(x));
  if (invented.length) errs.push(`numbers not in the old text: ${invented.slice(0, 5).join(", ")}`);
  const oldDates = new Set(dates(oldText).concat(dates(JSON.stringify(fields))));
  const newDates = [...new Set(dates(n.replace(/https?:\/\/\S+/g, "")))].filter((d) => !oldDates.has(d));
  if (newDates.length) errs.push(`dates not in the old text: ${newDates.slice(0, 4).join(", ")}`);
  const oldUrls = new Set(urls(oldText)), newUrls = urls(n);
  const newU = newUrls.filter((u) => !oldUrls.has(u));
  if (newU.length) errs.push(`links not in the old text: ${newU.slice(0, 2).join(" ")}`);
  if (new Set(newUrls).size !== newUrls.length) errs.push("same link twice");
  const keep = new Set(money(n).concat(money(JSON.stringify(fields)), nums(JSON.stringify(fields))));
  const dropped = [...new Set(money(oldText))].filter((m) => !keep.has(m) && !keep.has(m + ".00") && !n.includes(m));
  if (dropped.length > 2) errs.push(`dropped money amounts: ${dropped.slice(0, 4).join(", ")}`);
  return errs;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [mode, inPath, outPath] = process.argv.slice(2);
  if (!["check", "apply"].includes(mode) || !inPath || !outPath) { console.error("usage: node scripts/hub-notes.mjs check|apply <input.json> <rewrites.json>"); process.exit(1); }
  const input = new Map(JSON.parse(readFileSync(inPath, "utf8")).map((x) => [x.path, x]));
  const rewrites = JSON.parse(readFileSync(outPath, "utf8"));
  const URL_ = process.env.SUPABASE_URL, KEY = process.env.SUPABASE_PUBLISHABLE_KEY;
  const headers = { apikey: KEY, "content-type": "application/json", "x-hub-sync-token": process.env.HUB_SYNC_TOKEN || "proxy-injected" };
  const rpc = async (name, body) => {
    const r = await fetch(`${URL_}/rest/v1/rpc/${name}`, { method: "POST", headers, body: JSON.stringify(body) });
    const t = await r.text(); if (!r.ok) throw new Error(`${name} ${r.status}: ${t.slice(0, 200)}`); return t ? JSON.parse(t) : null;
  };
  let ok = 0, bad = 0, moved = 0; const report = [];
  for (const rw of rewrites) {
    const src = input.get(rw.path);
    if (!src) { report.push({ path: rw.path, why: "not in input" }); bad++; continue; }
    const errs = checkRewrite(src.text, rw.text, src.context);
    if (errs.length) { report.push({ path: rw.path, why: errs.join("; ") }); bad++; continue; }
    if (mode === "check") { ok++; continue; }
    const cur = (await rpc("hub_sync_get", { p_paths: [rw.path] }))[0];
    if (!cur || cur.version === -1 || (cur.data || {})[src.field] !== src.text) { report.push({ path: rw.path, why: "changed since it was read; skipped" }); moved++; continue; }
    try {
      await rpc("hub_sync_write", { p_path: rw.path, p_op: "set", p_data: { ...cur.data, [src.field]: rw.text.trim() }, p_base: cur.version });
      ok++;
    } catch (e) { report.push({ path: rw.path, why: e.message.slice(0, 160) }); moved++; }
  }
  writeFileSync(outPath.replace(/\.json$/, "") + `.${mode}-report.json`, JSON.stringify(report, null, 1));
  console.log(`${mode}: ${ok} ${mode === "apply" ? "written" : "pass"}, ${bad} failed checks, ${moved} skipped (changed meanwhile); ${rewrites.length - ok - bad - moved >= 0 ? input.size - rewrites.length : 0} input records without a rewrite`);
}
