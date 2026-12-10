// The AI takeoff worker's helper (estimator Phase 4, option A: no new server; owner OK 2026-12-09; runbook
// docs/runbooks/takeoff-worker.md; DATA-MAP §8ai; migration 0044).
// A scheduled Claude session (the company's own Claude account, weekdays, hourly during work hours) runs this script
// for everything that touches the website, and does the reading and estimating itself between the steps:
//
//   node scripts/takeoff-worker.mjs next --out <dir>                 claim the oldest waiting job → <dir>/job.json, the plan
//                                                                    PDF (+ spec), page pictures (pages/), page text (text/),
//                                                                    the cost book (book.json). Prints "none" if no job.
//   node scripts/takeoff-worker.mjs book <dir> <words…>              search the cost book (id, unit, prices, count, date)
//   node scripts/takeoff-worker.mjs progress <job> <note>            what the job page shows while it runs ("P05 framing")
//   node scripts/takeoff-worker.mjs merge <out.json> <part.json…>    the package passes (P01–P11, PM) → one result
//   node scripts/takeoff-worker.mjs check <result.json> [--book <dir>/book.json]   the owner's rules, before finishing
//   node scripts/takeoff-worker.mjs drafts <result.json> [--out <file>]  the "Ask subs" e-mails per trade (for Gmail DRAFTS)
//   node scripts/takeoff-worker.mjs finish <job> <result.json> [--dry-run] [--book …]   write the estimate, mark the job done
//   node scripts/takeoff-worker.mjs fail <job> <reason>              mark the job failed (the starter is told)
//
// Rules this script enforces (the database checks them again in takeoff_sync_finish):
//   * never invent prices or quantities: a priced line names its source (source_note); a cost-book price (DB INVOICE /
//     DB LEGACY) names the cost-book item (trace.item_id) and, with --book, its rate must be one of that item's prices;
//     a line with no quantity or price is low confidence ("Needs input");
//   * every low-confidence line is an allowance asked of a sub (ask_sub + trade + question) or named by an RFI note;
//   * EAS Framing is our own payroll crew: never an "Ask subs" trade or a draft recipient;
//   * no bank / card / tax-ID shaped text anywhere (C3).
// No AI is called from here. Auth: publishable key + the company's Project Hub sync key (x-hub-sync-token; the network
// proxy adds it in the cloud, elsewhere HUB_SYNC_TOKEN). Env: SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY. Never the
// service-role key. Production writes need TAKEOFF_WORKER_LIVE=yes (the scheduled session sets it; nobody else should).
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { noC3 } from "./costbook-import.mjs";

const PROD_REF = "owxqtppmlwajfxphromd";
export const DRAFT_END = "DRAFT — review before sending";
export const MAX_PAGES = 120;                         // = private.takeoff_caps().pages
const LINE_ID = /^(P[0-9]{2}|PM)-[0-9]{3,4}$/, CSI = /^[0-9]{2} [0-9]{2} [0-9]{2}$/, UNIT = /^[A-Za-z0-9$][A-Za-z0-9/.%$-]{0,11}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i, FILE = /^[0-9a-f]{32}$/;
const BASES = ["material", "sub", "labor", "equipment", "allowance"], SOURCES = ["DB INVOICE", "DB LEGACY", "BENCHMARK", "MARKET", "ALLOWANCE"];
const CONF = ["high", "med", "low"], KINDS = ["assumption", "rfi", "pm_note", "exclusion", "alternate", "risk", "plan_sheet", "rev2"];
const str = (v, max = 2000) => (v == null ? "" : String(v)).trim().slice(0, max);
/** EAS Framing (and Ultra Builders itself) is our own crew: never a sub to ask. */
export const ownCrew = (s) => /^\s*(eas(\s+framing)?|ultra\s+builders)\b/i.test(String(s ?? ""));

// ---------------------------------------------------------------- the cost book (takeoff_sync_book rows)
/** [id, div, csi, category, name, unit, n, median, median24, latest, date, quote_only] → objects */
export function bookRows(raw) {
  return (Array.isArray(raw) ? raw : []).map((r) => ({ id: r[0], div: r[1], csi: r[2], category: r[3], name: r[4], unit: r[5], n: r[6] ?? 0,
    median: r[7] == null ? null : Number(r[7]), median24: r[8] == null ? null : Number(r[8]), latest: r[9] == null ? null : Number(r[9]), date: r[10], quoteOnly: !!r[11] }));
}
export function searchBook(items, words, max = 25) {
  const ws = words.map((w) => w.toLowerCase()).filter(Boolean);
  return items.filter((it) => ws.every((w) => `${it.name} ${it.category ?? ""} ${it.csi ?? ""} ${it.unit ?? ""}`.toLowerCase().includes(w))).slice(0, max);
}
/** The cents a cost-book item may be priced at: its median, 24-month median or latest price (no escalation here). */
export const bookCents = (it) => [it.median, it.median24, it.latest].filter((x) => x != null && Number.isFinite(x)).map((x) => Math.round(x * 100));

// ---------------------------------------------------------------- the result: checks
/** Errors (the database would refuse) and warnings (worth a look) for a finished result. */
export function checkResult(res, book = null) {
  const errors = [], warnings = [], err = (m) => errors.push(m), warn = (m) => warnings.push(m);
  if (!res || typeof res !== "object" || !Array.isArray(res.lines)) return { errors: ["the result needs a lines array"], warnings };
  if (!res.lines.length || res.lines.length > 3000) err("the result needs 1–3,000 lines");
  const notes = Array.isArray(res.notes) ? res.notes : [];
  if (notes.length > 2000) err("at most 2,000 notes");
  const byId = book ? new Map(book.map((b) => [b.id, b])) : null;
  const ids = new Set(), rfiIds = new Set();
  for (const n of notes) if (n && n.kind === "rfi" && Array.isArray(n.line_ids)) for (const x of n.line_ids) rfiIds.add(String(x));
  res.lines.forEach((l, i) => {
    const at = `line ${i + 1} (${l && l.line_id || "?"})`;
    if (!l || typeof l !== "object") { err(`${at}: not an object`); return; }
    if (!LINE_ID.test(str(l.line_id))) err(`${at}: line_id must look like P05-001 or PM-001`);
    if (ids.has(l.line_id)) err(`${at}: line_id used twice`); ids.add(l.line_id);
    if (!CSI.test(str(l.csi))) err(`${at}: CSI must look like "06 11 00"`);
    if (!str(l.description) || str(l.description, 10000).length > 600) err(`${at}: description 1–600 characters`);
    if (l.unit != null && !UNIT.test(String(l.unit))) err(`${at}: unit "${l.unit}" isn't a unit`);
    if (l.qty != null && !(typeof l.qty === "number" && l.qty >= 0 && l.qty < 1e9)) err(`${at}: qty must be a number ≥ 0 (or null for Needs input)`);
    if (l.rate_cents != null && !(Number.isInteger(l.rate_cents) && l.rate_cents >= 0)) err(`${at}: rate_cents must be whole cents ≥ 0 (or null)`);
    const src = l.cost_source ?? "ALLOWANCE", conf = l.confidence ?? "low", basis = l.basis ?? "allowance";
    if (!SOURCES.includes(src)) err(`${at}: cost_source must be one of ${SOURCES.join(", ")}`);
    if (!CONF.includes(conf)) err(`${at}: confidence must be high, med or low`);
    if (!BASES.includes(basis)) err(`${at}: basis must be one of ${BASES.join(", ")}`);
    if (l.rate_cents != null && str(l.source_note).length < 8) err(`${at}: a priced line must say where the price came from (source_note)`);
    if (src === "DB INVOICE" || src === "DB LEGACY") {
      const item = l.trace && l.trace.item_id;
      if (!UUID.test(str(item)) && !(Array.isArray(l.observation_ids) && l.observation_ids.length)) err(`${at}: a cost-book price must name its cost-book item (trace.item_id)`);
      else if (byId && UUID.test(str(item))) {
        const it = byId.get(item);
        if (!it) err(`${at}: trace.item_id is not in this company's cost book`);
        else {
          if (l.rate_cents != null && !bookCents(it).includes(l.rate_cents)) err(`${at}: rate ${l.rate_cents}¢ isn't one of the cost book's prices for "${it.name}" (${bookCents(it).join(", ") || "none"}); never adjust or invent a price`);
          if (l.unit && it.unit && String(l.unit).toUpperCase() !== String(it.unit).toUpperCase()) err(`${at}: unit ${l.unit} differs from the cost book's ${it.unit}`);
        }
      }
    }
    if ((l.qty == null || l.rate_cents == null) && conf !== "low") err(`${at}: no quantity or price → confidence must be low (Needs input)`);
    if (conf === "low" && !l.ask_sub && !rfiIds.has(l.line_id)) err(`${at}: low confidence needs an RFI note naming it or an Ask-subs question`);
    if (l.ask_sub && (!str(l.ask_sub_trade) || !str(l.ask_sub_question))) err(`${at}: Ask-subs needs a trade and a question`);
    if (l.ask_sub && ownCrew(l.ask_sub_trade)) err(`${at}: EAS Framing / Ultra Builders is our own crew, not a sub to ask`);
    for (const k of ["description", "category", "plan_ref", "takeoff_math", "source_note", "note", "ask_sub_trade", "ask_sub_question"]) if (!noC3(l[k])) err(`${at}: ${k} has bank / card / tax-ID shaped text`);
    if (l.trace && !noC3(JSON.stringify(l.trace))) err(`${at}: trace has bank / card / tax-ID shaped text`);
    if (/^\s*=/.test(str(l.takeoff_math))) err(`${at}: takeoff_math can't start with "=" (a spreadsheet formula)`);
    if (!str(l.plan_ref) && conf !== "low") warn(`${at}: no plan_ref (sheet / page) for a ${conf}-confidence line`);
    if (l.qty != null && !str(l.takeoff_math) && conf !== "low") warn(`${at}: a quantity without takeoff_math`);
  });
  notes.forEach((n, i) => {
    const at = `note ${i + 1}`;
    if (!n || !KINDS.includes(n.kind)) err(`${at}: kind must be one of ${KINDS.join(", ")}`);
    if (!str(n && n.body)) err(`${at}: body is empty`);
    if (n && n.pkg != null && !/^(P[0-9]{2}|PM|ALL)$/.test(String(n.pkg))) err(`${at}: pkg must be P01–P11, PM or ALL`);
    if (n && Array.isArray(n.line_ids)) for (const x of n.line_ids) if (!ids.has(String(x))) err(`${at}: names line ${x}, which isn't in the result`);
    for (const k of ["body", "detail", "label"]) if (n && !noC3(n[k])) err(`${at}: ${k} has bank / card / tax-ID shaped text`);
  });
  return { errors, warnings };
}

/** Package passes → one result. Later parts can't reuse a line_id; notes are concatenated. */
export function mergeParts(parts) {
  const out = { plan_set_label: null, lines: [], notes: [], facts: {}, summary: {} }, seen = new Set();
  for (const p of parts) {
    if (p.plan_set_label && !out.plan_set_label) out.plan_set_label = p.plan_set_label;
    for (const k of ["livable_sf", "gross_sf"]) if (p[k] != null && out[k] == null) out[k] = p[k];
    Object.assign(out.facts, p.facts || {});
    for (const l of p.lines || []) { if (seen.has(l.line_id)) throw new Error(`line ${l.line_id} is in two parts`); seen.add(l.line_id); out.lines.push(l); }
    out.notes.push(...(p.notes || []));
    if (p.summary && typeof p.summary.sheets === "number") out.summary.sheets = Math.max(out.summary.sheets || 0, p.summary.sheets);
  }
  return out;
}

/** The "Ask subs" e-mails, one per trade, for Gmail DRAFTS (never sent). No prices of ours, no recipients filled in. */
export function askSubDrafts(res, job = {}) {
  const by = new Map();
  for (const l of res.lines || []) if (l.ask_sub && str(l.ask_sub_trade) && !ownCrew(l.ask_sub_trade)) {
    const k = str(l.ask_sub_trade, 80); by.set(k, [...(by.get(k) || []), l]);
  }
  const project = str(job.project_name || job.project_ref || "the project", 160), set = str(res.plan_set_label || (job.plan && job.plan.title) || "", 160);
  return [...by.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([trade, ls]) => ({
    trade,
    subject: `Pricing request: ${trade} — ${project}`,
    body: [
      `Hello,`, ``,
      `Ultra Builders is pricing ${project}${set ? ` (${set})` : ""}. Could you send us your price for the ${trade.toLowerCase()} scope below?`, ``,
      ...ls.map((l) => `- ${l.description}${l.qty != null && l.unit ? ` (about ${l.qty} ${l.unit})` : ""}${l.plan_ref ? ` — see ${l.plan_ref}` : ""}\n  ${str(l.ask_sub_question, 500)}`),
      ``, `Please list anything you excluded and how long the price is good for. We can share the plan sheets on request.`, ``,
      `Thank you,`, `Ultra Builders LLC`, ``, DRAFT_END,
    ].join("\n"),
    lines: ls.map((l) => l.line_id),
  }));
}

// ---------------------------------------------------------------- website calls (sync key)
function api() {
  const URL_ = (process.env.SUPABASE_URL || "").replace(/\/$/, ""), KEY = process.env.SUPABASE_PUBLISHABLE_KEY || "";
  if (!URL_ || !KEY) throw new Error("set SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY (never the service-role key)");
  if (/service_role|sb_secret_/.test(KEY)) throw new Error("that is a secret key; use the publishable key");
  const TOKEN = process.env.HUB_SYNC_TOKEN || "proxy-injected";
  const headers = { apikey: KEY, "content-type": "application/json", "x-hub-sync-token": TOKEN };
  const rpc = async (name, body) => {
    const r = await fetch(`${URL_}/rest/v1/rpc/${name}`, { method: "POST", headers, body: JSON.stringify(body) });
    const t = await r.text();
    if (!r.ok) { const e = new Error(`${name} failed (${r.status}): ${t.slice(0, 400)}`); e.status = r.status; try { e.code = JSON.parse(t).code; } catch {} throw e; }
    return t ? JSON.parse(t) : null;
  };
  const file = async (cid, id) => {
    if (!FILE.test(id)) throw new Error("bad file id");
    const r = await fetch(`${URL_}/storage/v1/object/authenticated/hub-files/${cid}/${id}`, { headers: { apikey: KEY, "x-hub-sync-token": TOKEN } });
    if (!r.ok) throw new Error(`file ${id}: ${r.status}`);
    return Buffer.from(await r.arrayBuffer());
  };
  return { rpc, file, prod: URL_.includes(PROD_REF) };
}
const liveOk = (w, dry) => { if (w.prod && !dry && process.env.TAKEOFF_WORKER_LIVE !== "yes") throw new Error("production: the scheduled takeoff session sets TAKEOFF_WORKER_LIVE=yes; run with --dry-run otherwise"); };

// ---------------------------------------------------------------- the PDF on disk: page count, pictures, text
export function pdfPages(path) {
  const m = /Pages:\s+(\d+)/.exec(execFileSync("pdfinfo", [path], { encoding: "utf8" }));
  return m ? Number(m[1]) : 0;
}
/** pages/page-NNN.png at 110 dpi (readable sheet text, small files) and text/page-NNN.txt (layout kept). */
export function renderPdf(path, dir, dpi = 110) {
  const n = pdfPages(path);
  mkdirSync(join(dir, "pages"), { recursive: true }); mkdirSync(join(dir, "text"), { recursive: true });
  execFileSync("pdftoppm", ["-r", String(dpi), "-png", path, join(dir, "pages", "page")]);
  for (let p = 1; p <= n; p++) {
    const out = join(dir, "text", `page-${String(p).padStart(3, "0")}.txt`);
    try { execFileSync("pdftotext", ["-layout", "-f", String(p), "-l", String(p), path, out]); } catch { writeFileSync(out, ""); }
  }
  return { pages: n, pictures: readdirSync(join(dir, "pages")).filter((f) => f.endsWith(".png")).length };
}

// ---------------------------------------------------------------- commands
const flag = (args, name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
const readJson = (p) => JSON.parse(readFileSync(p, "utf8"));
function report(c) {
  for (const w of c.warnings) console.log("warning:", w);
  for (const e of c.errors) console.log("ERROR:", e);
  console.log(c.errors.length ? `${c.errors.length} error(s): fix them before finishing` : `OK (${c.warnings.length} warning(s))`);
}

async function main() {
  const [cmd, ...args] = process.argv.slice(2);
  if (cmd === "check") {
    const bk = flag(args, "--book");
    const c = checkResult(readJson(args[0]), bk ? bookRows(readJson(bk)) : null); report(c); process.exit(c.errors.length ? 2 : 0);
  }
  if (cmd === "merge") { const out = mergeParts(args.slice(1).map(readJson)); writeFileSync(args[0], JSON.stringify(out, null, 1)); console.log(`${out.lines.length} lines, ${out.notes.length} notes → ${args[0]}`); return; }
  if (cmd === "drafts") {
    const res = readJson(args[0]), jobPath = flag(args, "--job"), drafts = askSubDrafts(res, jobPath ? readJson(jobPath) : {});
    const out = flag(args, "--out"); if (out) writeFileSync(out, JSON.stringify(drafts, null, 1));
    console.log(JSON.stringify(drafts, null, 1)); return;
  }
  if (cmd === "book") {
    const items = bookRows(readJson(join(args[0], "book.json")));
    for (const it of searchBook(items, args.slice(1))) console.log(JSON.stringify({ id: it.id, name: it.name, unit: it.unit, csi: it.csi, n: it.n, median: it.median, median24: it.median24, latest: it.latest, date: it.date, quoteOnly: it.quoteOnly }));
    return;
  }
  if (cmd === "render") { console.log(JSON.stringify(renderPdf(args[0], args[1]))); return; }   // local: a PDF on disk
  const w = api();
  if (cmd === "next") {
    const dir = flag(args, "--out"); if (!dir) throw new Error("next --out <dir>");
    const cid = await w.rpc("hub_sync_whoami", {}); if (!cid) throw new Error("the sync key was not accepted");
    const job = await w.rpc("takeoff_sync_next", {});
    if (!job) { console.log("none"); return; }
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, "job.json"), JSON.stringify(job, null, 1));
    try {
      const plan = join(dir, "plan.pdf"); writeFileSync(plan, await w.file(cid, job.plan.file));
      const n = pdfPages(plan);
      if (n > MAX_PAGES) { await w.rpc("takeoff_sync_fail", { p_job: job.id, p_error: `The plan set has ${n} pages; the limit is ${MAX_PAGES}. Split it into smaller sets.` }); console.log(`failed: ${n} pages`); return; }
      const r = renderPdf(plan, join(dir, "plan"));
      let spec = null;
      if (job.spec && job.spec.file) { const sp = join(dir, "spec.pdf"); writeFileSync(sp, await w.file(cid, job.spec.file)); spec = { pages: pdfPages(sp) }; mkdirSync(join(dir, "spec", "text"), { recursive: true });
        execFileSync("pdftotext", ["-layout", sp, join(dir, "spec", "text", "spec.txt")]); }
      writeFileSync(join(dir, "book.json"), JSON.stringify(await w.rpc("takeoff_sync_book", {})));
      await w.rpc("takeoff_sync_progress", { p_job: job.id, p_note: `Reading ${r.pages} sheets` });
      console.log(JSON.stringify({ job: job.id, name: job.name, project: job.project_name || job.project_ref, plan: r, spec, dir }));
    } catch (e) {
      await w.rpc("takeoff_sync_fail", { p_job: job.id, p_error: `Couldn't open the plan set: ${String(e.message).slice(0, 200)}` }).catch(() => {});
      throw e;
    }
    return;
  }
  if (cmd === "progress") { await w.rpc("takeoff_sync_progress", { p_job: args[0], p_note: args.slice(1).join(" ").slice(0, 200) }); console.log("ok"); return; }
  if (cmd === "fail") { liveOk(w, false); await w.rpc("takeoff_sync_fail", { p_job: args[0], p_error: args.slice(1).join(" ").slice(0, 500) }); console.log("failed"); return; }
  if (cmd === "finish") {
    const dry = args.includes("--dry-run"), bk = flag(args, "--book"), res = readJson(args[1]);
    const c = checkResult(res, bk ? bookRows(readJson(bk)) : null); report(c);
    if (c.errors.length) process.exit(2);
    if (dry) { console.log(`dry run: would write ${res.lines.length} lines and ${(res.notes || []).length} notes for job ${args[0]}`); return; }
    liveOk(w, dry);
    console.log(JSON.stringify(await w.rpc("takeoff_sync_finish", { p_job: args[0], p: res })));
    return;
  }
  console.log("usage: next --out <dir> | book <dir> <words…> | progress <job> <note> | merge <out> <parts…> | check <result> [--book f] | drafts <result> [--job f] [--out f] | finish <job> <result> [--dry-run] [--book f] | fail <job> <reason> | render <pdf> <dir>");
  process.exit(cmd ? 1 : 0);
}
if (import.meta.url === pathToFileURL(process.argv[1] || "").href) main().catch((e) => { console.error(e.message); process.exit(1); });
