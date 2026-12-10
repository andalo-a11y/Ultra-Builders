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
//
// One-time project text cleanup (owner OK 2026-12-10; docs/plans/project-notes-cleanup.md, migration 0047):
//   node scripts/hub-notes.mjs project <drafts.json> <export.json>            (dry run: checks + shows, no writes)
//   node scripts/hub-notes.mjs project <drafts.json> <export.json> --apply    (writes; office runs it, never automatic)
// export.json is the read-only export {path: data} the drafts were made from. Per project the long `address` text is
// replaced by the street only, the drafted `facts` (staff) / `factsMoney` (money-only) are added, and the old text is
// copied VERBATIM from the export into `notesArchive` (money-only). Guards — a project failing any is not written:
//   - the export text still matches the drafts (readHash = sha256 of the address read);
//   - live record holds that same text or already the new street address (the street-only shortening may have run);
//     a record that already has notesArchive is left alone (no second run);
//   - no invention: every number, date and link in facts/factsMoney/moved appears in the old record text
//     (address, lender, team, contacts, drawNotes, budgetSource, sources) or in the Hub records the draft names as sources;
//   - street address only (≤120, no "·", "owner", "$" or email); no email address in facts; in factsMoney only
//     inside link fields; 0047's sizes (permits ≤20, dates ≤5, real dates, fee 0–100).
import { readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";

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
  if (dropped.length) errs.push(`dropped money amounts: ${dropped.slice(0, 4).join(", ")}`);
  return errs;
}

const EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i;
const LINK_KEYS = new Set(["link", "feeLink"]);
const isObj = (o) => !!o && typeof o === "object" && !Array.isArray(o);
export const sha = (t) => createHash("sha256").update(String(t ?? ""), "utf8").digest("hex");
// every string of a value, without the link fields (links are checked as links)
const texts = (v, out = [], skipLinks = true) => {
  if (typeof v === "string") out.push(v);
  else if (typeof v === "number") out.push(String(v));
  else if (Array.isArray(v)) v.forEach((x) => texts(x, out, skipLinks));
  else if (isObj(v)) for (const [k, x] of Object.entries(v)) { if (!(skipLinks && LINK_KEYS.has(k))) texts(x, out, skipLinks); }
  return out;
};
const links = (v, out = []) => {
  if (Array.isArray(v)) v.forEach((x) => links(x, out));
  else if (isObj(v)) for (const [k, x] of Object.entries(v)) { if (LINK_KEYS.has(k) && typeof x === "string") out.push(x); else links(x, out); }
  return out;
};
const realDate = (d) => d == null || d === "" || (/^\d{4}-\d{2}-\d{2}$/.test(d) && !isNaN(Date.parse(d + "T00:00:00Z")) && new Date(d + "T00:00:00Z").toISOString().slice(0, 10) === d);

// The old record text a draft may draw on: the project's own text fields plus the named Hub records.
export function evidenceOf(record, sources = []) {
  const r = record || {};
  return texts([r.address, r.lender, r.team, r.contacts, r.drawNotes, r.budgetSource, r.sources, r.name].concat(sources), [], false)
    .join("\n");
}

export function checkProject(draft, record, sources = []) {
  const errs = [], d = draft || {}, r = record || {};
  const a = d.address;
  if (typeof a !== "string" || !a.trim()) errs.push("no street address");
  else {
    if (a.length > 120) errs.push(`address ${a.length} characters (max 120)`);
    if (/ · |\bowner\b|\$/i.test(a) || EMAIL.test(a)) errs.push("address holds more than the street");
  }
  if (d.lender != null && (typeof d.lender !== "string" || EMAIL.test(d.lender))) errs.push("lender: text without email");
  const f = d.facts, fm = d.factsMoney;
  if (f != null && !isObj(f)) errs.push("facts is not an object");
  if (fm != null && !isObj(fm)) errs.push("factsMoney is not an object");
  if (isObj(f)) {
    if (JSON.stringify(f).length > 8000) errs.push("facts over 8000 characters");
    if (EMAIL.test(JSON.stringify(f))) errs.push("email address in facts (staff see it)");
    if (links(f).length) errs.push("links belong in factsMoney, not facts");
    const ps = f.permits ?? [], ds = f.dates ?? [];
    if (!Array.isArray(ps) || ps.length > 20) errs.push("permits: at most 20");
    if (!Array.isArray(ds) || ds.length > 5) errs.push("key dates: at most 5");
    const bad = [f.contract?.signed, ...(Array.isArray(ps) ? ps.map((x) => x?.date) : []), ...(Array.isArray(ds) ? ds.map((x) => x?.date) : [])].filter((x) => !realDate(x));
    if (bad.length) errs.push(`not a real date: ${bad.slice(0, 3).join(", ")}`);
    errs.push(...projectTextIssues({ facts: f }).filter((x) => /finaled/.test(x)));
  }
  if (isObj(fm)) {
    if (JSON.stringify(fm).length > 8000) errs.push("factsMoney over 8000 characters");
    if (EMAIL.test(texts(fm).join("\n"))) errs.push("email address in factsMoney outside a link");
    if (fm.feePct != null && (typeof fm.feePct !== "number" || fm.feePct < 0 || fm.feePct > 100)) errs.push("feePct must be a number 0-100");
  }
  const moved = d.moved ?? [];
  if (!Array.isArray(moved)) errs.push("moved is not a list");
  // no invention
  const ev = evidenceOf(r, sources);
  const evNums = new Set(nums(ev).map((n) => n.replace(/\.0+$/, ""))), evDates = new Set(dates(ev)), evUrls = new Set(urls(ev));
  const isoToSlash = (t) => t.replace(/\b(\d{4})-(\d{2})-(\d{2})\b/g, (_, y, m, dd) => `${+m}/${+dd}/${y}`);
  const said = isoToSlash(texts([f ?? {}, fm ?? {}, moved, d.address ?? "", d.lender ?? ""]).join("\n"));
  const newNums = [...new Set(nums(said).map((n) => n.replace(/\.0+$/, "")))].filter((x) => !evNums.has(x) && !/^[0-9]$/.test(x));
  if (newNums.length) errs.push(`numbers not in the old text: ${newNums.slice(0, 6).join(", ")}`);
  const newDates = [...new Set(dates(said))].filter((x) => !evDates.has(x));
  if (newDates.length) errs.push(`dates not in the old text: ${newDates.slice(0, 4).join(", ")}`);
  const newUrls = [...new Set(links([f ?? {}, fm ?? {}]).concat(urls(said)))].filter((u) => !evUrls.has(u));
  if (newUrls.some((u) => !/^https:\/\//.test(u))) errs.push("links must be https");
  if (newUrls.length) errs.push(`links not in the old text: ${newUrls.length}`);
  return errs;
}

// What hub-health.mjs flags on a project record (RULES §2 "Project record").
export function projectTextIssues(d) {
  const why = [], a = d && d.address;
  if (typeof a === "string") {
    if (a.length > 120) why.push(`address ${a.length} characters (max 120)`);
    if (/ · |\bowner\b|\$/i.test(a) || EMAIL.test(a)) why.push("address holds more than the street");
  }
  const ps = d && isObj(d.facts) && Array.isArray(d.facts.permits) ? d.facts.permits : [];
  const done = ps.filter((x) => x && /\bfinaled\b|\bclosed\b|\bfinal\b.*\bclos/i.test(String(x.status || "")));
  if (done.length) why.push(`finaled/closed permit still in facts: ${done.map((x) => x.no || "?").join(", ")}`);
  if (d && isObj(d.facts) && EMAIL.test(JSON.stringify(d.facts))) why.push("email address in facts");
  return why;
}

// The record to write: everything else kept as it is.
export function buildProject(draft, live, readText, oldLender, today) {
  const out = { ...live, address: draft.address.trim() };
  if (draft.lender != null) out.lender = draft.lender;
  if (draft.facts) out.facts = { ...draft.facts, updated: today };
  if (draft.factsMoney) out.factsMoney = { ...draft.factsMoney };
  out.notesArchive = { text: readText, from: "address", savedAt: today, moved: (draft.moved || []).slice() };
  if (draft.lender != null && typeof oldLender === "string" && oldLender && oldLender !== draft.lender) out.notesArchive.lender = oldLender;
  return out;
}

async function projectMode(draftsPath, exportPath, apply) {
  const drafts = JSON.parse(readFileSync(draftsPath, "utf8"));
  const exp = JSON.parse(readFileSync(exportPath, "utf8"));
  const today = new Date().toISOString().slice(0, 10);
  const URL_ = process.env.SUPABASE_URL, KEY = process.env.SUPABASE_PUBLISHABLE_KEY;
  if (apply && (!URL_ || !KEY)) { console.error("apply needs SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY"); process.exit(1); }
  const headers = { apikey: KEY, "content-type": "application/json", "x-hub-sync-token": process.env.HUB_SYNC_TOKEN || "proxy-injected" };
  const rpc = async (name, body) => {
    const r = await fetch(`${URL_}/rest/v1/rpc/${name}`, { method: "POST", headers, body: JSON.stringify(body) });
    const t = await r.text(); if (!r.ok) throw new Error(`${name} ${r.status}: ${t.slice(0, 200)}`); return t ? JSON.parse(t) : null;
  };
  let ok = 0, bad = 0, skipped = 0; const report = [];
  console.log(`${apply ? "APPLY" : "DRY RUN (no writes)"}: ${drafts.projects.length} projects from ${draftsPath}`);
  for (const d of drafts.projects) {
    const read = exp[d.path];
    const line = (why, extra = "") => console.log(`  ${d.path}: ${why}${extra}`);
    if (!read) { report.push({ path: d.path, why: "not in the export" }); bad++; line("FAIL not in the export"); continue; }
    const readText = String(read.address ?? "");
    const errs = [];
    if (d.readHash && sha(readText) !== d.readHash) errs.push("export text differs from the text the drafts were made from");
    if (readText.trim() === d.address.trim() && !read.notesArchive) errs.push("export already holds the street address: no old text to archive");
    const sources = (d.sources || []).map((p) => exp[p]).filter(Boolean);
    if ((d.sources || []).length !== sources.length) errs.push(`${(d.sources || []).length - sources.length} named source record(s) not in the export`);
    errs.push(...checkProject(d, read, sources));
    if (errs.length) { report.push({ path: d.path, why: errs.join("; ") }); bad++; line("FAIL ", errs.join("; ")); continue; }
    const shown = `address ${readText.length} → ${d.address.length} chars "${d.address}"; facts: ${Object.keys(d.facts || {}).join(",") || "-"}; ` +
      `money: ${Object.keys(d.factsMoney || {}).join(",") || "-"}; archive ${readText.length} chars + ${(d.moved || []).length} moved` +
      (d.lender != null ? "; lender shortened" : "") + (d.hide ? `; NOT hidden (${d.hide})` : "");
    if (!apply) { ok++; line("ok  ", shown); continue; }
    const cur = (await rpc("hub_sync_get", { p_paths: [d.path] }))[0];
    const live = cur && cur.version !== -1 ? cur.data || {} : null;
    if (!live) { skipped++; report.push({ path: d.path, why: "record gone" }); line("SKIP record gone"); continue; }
    if (live.notesArchive) { skipped++; report.push({ path: d.path, why: "already has Older notes; left alone" }); line("SKIP already done"); continue; }
    const la = String(live.address ?? "");
    if (la !== readText && la.trim() !== d.address.trim()) { skipped++; report.push({ path: d.path, why: "address changed since the export; skipped" }); line("SKIP changed since the export"); continue; }
    try {
      await rpc("hub_sync_write", { p_path: d.path, p_op: "set", p_data: buildProject(d, live, readText, read.lender, today), p_base: cur.version });
      ok++; line("written ", shown);
    } catch (e) { skipped++; report.push({ path: d.path, why: e.message.slice(0, 160) }); line("SKIP ", e.message.slice(0, 160)); }
  }
  if (apply) writeFileSync(draftsPath.replace(/\.json$/, "") + ".apply-report.json", JSON.stringify(report, null, 1));
  console.log(`${apply ? "apply" : "dry run"}: ${ok} ${apply ? "written" : "pass"}, ${bad} failed checks, ${skipped} skipped`);
}

if (import.meta.url === `file://${process.argv[1]}` && process.argv[2] === "project") {
  const [, draftsPath, exportPath, flag] = process.argv.slice(2);
  if (!draftsPath || !exportPath || (flag && flag !== "--apply")) { console.error("usage: node scripts/hub-notes.mjs project <drafts.json> <export.json> [--apply]"); process.exit(1); }
  await projectMode(draftsPath, exportPath, flag === "--apply");
} else if (import.meta.url === `file://${process.argv[1]}`) {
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
