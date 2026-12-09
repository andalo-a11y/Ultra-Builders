// The daily "invoices → cost book" update (owner approval 2026-12-09; runbook docs/runbooks/costbook-daily.md; DATA-MAP §8v).
// Every evening the scheduled Claude session reads that day's invoices (Gmail, read-only, and the invoices staff added in
// the Hub), writes their lines into a JSON file, and runs this script. The script decides, per line:
//   * repeat (same line hash, or the same vendor + invoice no + line already in, or twice in this file) → skipped;
//   * our own crew (EAS Framing, Ultra Builders: payroll, never a vendor price), statement / summary rows (subtotal, tax,
//     total, balance, payment), lines without a price, lines with bank / card / tax-ID shaped text (C3) → skipped;
//   * CLEAR: an exact item match in the book (the import's name / unit normalisation), in that item's unit, a positive
//     qty and price within 30 % of the item's median, extraction confidence high or medium, not a credit → ACCEPTED;
//   * anything else (odd or unknown unit, no confident item match, > 30 % from the median, a credit / return, low
//     confidence, totals that don't add up, no invoice no or date) → PENDING in the Cost Book's Review tab, with the reasons.
// No AI is called from here: extraction is done by the session (the runbook). The database checks again
// (estimator_sync_invoice_lines, 0037) and only ever makes a line more careful.
//
//   node scripts/costbook-daily.mjs run <lines.json> [--dry-run] [--summary <file.json>] [--day YYYY-MM-DD] [--book <saved cost book.html>]
//   node scripts/costbook-daily.mjs gmail-query [--day YYYY-MM-DD] [--days N]   the exact Gmail search (America/Denver days)
//   node scripts/costbook-daily.mjs hub-today --out <dir> [--day YYYY-MM-DD] [--days N]   Hub invoices created those days + files (read-only)
//
// Before 0037 runs (the sync key can't read the book yet), "run" degrades safely: with --book (a saved copy of the Master
// Cost Book artifact page, the import's source) it matches against that copy and writes ONLY clear matches, as accepted,
// through estimator_sync_costbook; unsure lines are listed in the summary, not written. Without --book nothing is clear.
// Auth: publishable key + the company's Project Hub sync key (x-hub-sync-token; the network proxy adds it in the cloud,
// elsewhere HUB_SYNC_TOKEN). Env: SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY. Never the service-role key.
// Production writes need COSTBOOK_DAILY_LIVE=yes (the scheduled job sets it; nobody else should).
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { buildRows, cleanUnit, noC3, ownCrew as importOwnCrew, parseBook } from "./costbook-import.mjs";

export const TZ = "America/Denver";
export const MAX_CHANGE = 0.30;          // owner: a price more than 30 % from the item's median needs review
const PROD_REF = "owxqtppmlwajfxphromd";
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const sha = (s) => createHash("sha256").update(s).digest("hex");
const r4 = (n) => Math.round(n * 10000) / 10000;
const r2 = (n) => Math.round(n * 100) / 100;
const str = (v, max = 500) => (v == null ? "" : String(v)).trim().slice(0, max);
const numOf = (v) => {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v !== "string" || !v.trim()) return null;
  const t = v.trim(), neg = /^\(.*\)$/.test(t) || /^-/.test(t), n = Number(t.replace(/[(),$\s-]/g, ""));
  return Number.isFinite(n) ? (neg ? -n : n) : null;
};

// ---------------------------------------------------------------- names, vendors, invoice numbers, units
/** = private.cost_name_key / book.ts nameKey: how the database files an item name. */
export const nameKey = (s) => String(s ?? "").toLowerCase().replace(/[^a-z0-9/."' -]+/g, " ").trim().slice(0, 300);
/** A looser key for "the same words": dimension spacing ("2 x 6" = "2x6"), punctuation and word order ignored. */
export const looseKey = (s) => nameKey(s).replace(/["']/g, " ").replace(/(\d)\s*x\s*(?=\d)/g, "$1x").split(/\s+/)
  .map((w) => w.replace(/^[.]+|[.]+$/g, "")).filter((w) => w && !["the", "of", "and", "w/", "with"].includes(w)).sort().join(" ");
const VENDOR_ALIASES = { bfs: "builders firstsource", "builders first source": "builders firstsource" };
/** ≈ private.vendor_key, with spaces collapsed: "Builders FirstSource, Inc." → "builders firstsource". */
export function vendorKey(v) {
  const k = String(v ?? "").toLowerCase().replace(/&/g, " and ").replace(/\bcompany\b/g, "co")
    .replace(/\b(llc|l\.l\.c|inc|incorporated|corp|corporation|ltd|pllc|lp|llp)\b\.?/g, " ").replace(/[^a-z0-9]+/g, " ")
    .replace(/\bthe\b/g, " ").replace(/\s+/g, " ").trim();
  return VENDOR_ALIASES[k] ?? k;
}
/** "INV-0009123" and "9123" are the same invoice number. */
export const invoiceKey = (s) => String(s ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "").replace(/^(INVOICE|INV)(?=\d)/, "").replace(/^0+(?=.)/, "");
/** Our payroll crew: the import's rule plus "EAS Framing" anywhere at the start. Never a vendor price. */
export const ownCrew = (v) => importOwnCrew(v) || /^eas(\s|$)/.test(vendorKey(v));
// Spellings that are the same unit (no conversion factor). Anything with a factor comes from the book's unit aliases.
const SAME_UNIT = { EACH: "EA", PC: "EA", PCS: "EA", PIECE: "EA", PIECES: "EA", LINFT: "LF", LNFT: "LF", LINEALFT: "LF", LINEARFT: "LF",
  SQFT: "SF", HRS: "HR", HOUR: "HR", HOURS: "HR", GALLON: "GAL", GALLONS: "GAL" };
/** {unit, factor, raw}: the import's cleanUnit, then the book's aliases ("bx/50" → EA ×50), then plain spellings. */
export function unitOf(raw, aliases = new Map()) {
  const r = str(raw, 40), u = cleanUnit(r);
  const a = aliases.get(r.toLowerCase()) ?? aliases.get(u.toLowerCase());
  if (a) return { unit: a.unit, factor: a.factor > 0 ? a.factor : 1, raw: r };
  return { unit: SAME_UNIT[u] ?? u, factor: 1, raw: r };
}
// Rows that are a document's sums, not an item: never a price (statements especially).
const SUMMARY = /^(sub\s*-?\s*total|total|invoice total|grand total|amount due|balance( forward| due)?|previous balance|beginning balance|ending balance|payments?( received| applied)?|finance charge|late (fee|charge)|sales tax|tax( total)?|credit applied|amount paid|discount taken)\b[\s:#$0-9.,()%-]*$/i;   // the words alone ("Sales tax 3.15%"), never "Total station rental"
export const isSummary = (l) => l.summary === true || SUMMARY.test(str(l.item));

// ---------------------------------------------------------------- the book index
/** items: [{id, name, unit, div, category, n, md}], aliases: Map(raw → {unit, factor}). */
export function makeIndex(items, aliases = []) {
  const byKey = new Map(), byLoose = new Map(), byName = new Map(), byTok = new Map();
  for (const it of items) {
    const k = nameKey(it.name), lk = looseKey(it.name);
    byKey.set(`${k}|${it.unit}`, it);
    for (const [m, key] of [[byLoose, `${lk}|${it.unit}`], [byName, lk]]) { if (!m.has(key)) m.set(key, []); m.get(key).push(it); }
    for (const t of new Set(lk.split(" "))) if (t.length > 1) { if (!byTok.has(t)) byTok.set(t, []); byTok.get(t).push(it); }
  }
  const am = new Map(aliases.map((a) => [String(a.raw).toLowerCase(), { unit: a.unit, factor: Number(a.factor) || 1 }]));
  return { items, byKey, byLoose, byName, byTok, aliases: am };
}
/** From estimator_sync_book_index (0037). */
export const indexFromDb = (j) => makeIndex((j?.items ?? []).map(([id, name, unit, div, category, n, md]) =>
  ({ id, name, unit, div, category, n: Number(n) || 0, md: md == null ? null : Number(md) })), (j?.aliases ?? []).map(([raw, unit, factor]) => ({ raw, unit, factor })));
/** From a saved copy of the Master Cost Book artifact (before 0037): the accepted rows the import would write. */
export function indexFromBook(html) {
  const { rows } = buildRows(parseBook(html)), g = new Map();
  for (const r of rows) {
    const key = `${nameKey(r.name)}|${r.unit}`;
    if (!g.has(key)) g.set(key, { id: null, name: r.name, unit: r.unit, div: r.div, category: r.category, costs: [] });
    if (r.status === "accepted" && r.unit_cost != null) g.get(key).costs.push(r.unit_cost);
  }
  return makeIndex([...g.values()].map((x) => ({ ...x, n: x.costs.length, md: x.costs.length ? median(x.costs) : null, costs: undefined })));
}
export function median(xs) { const s = [...xs].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; }
const dice = (a, b) => { const A = new Set(a.split(" ")), B = new Set(b.split(" ")); let n = 0; for (const t of A) if (B.has(t)) n++; return (2 * n) / (A.size + B.size || 1); };

/** {item, how: exact|words|null, suggestion, otherUnits}: only an exact match (database name key, or the same words) is confident. */
export function matchItem(ix, text, unit) {
  const exact = ix.byKey.get(`${nameKey(text)}|${unit}`);
  if (exact) return { item: exact, how: "exact" };
  const lk = looseKey(text), same = ix.byLoose.get(`${lk}|${unit}`) ?? [];
  if (same.length === 1) return { item: same[0], how: "words" };
  const otherUnits = [...new Set((ix.byName.get(lk) ?? []).map((i) => i.unit).filter((u) => u !== unit))];
  let best = null, score = 0;
  const seen = new Set();
  for (const t of new Set(lk.split(" "))) for (const it of ix.byTok.get(t) ?? []) {
    if (seen.has(it) || it.unit !== unit) continue; seen.add(it);
    const s = dice(lk, looseKey(it.name)); if (s > score) { score = s; best = it; }
  }
  return { item: null, how: null, ambiguous: same.length > 1, otherUnits, suggestion: best && score >= 0.5 ? { name: best.name, unit: best.unit, score: r2(score) } : null };
}

// ---------------------------------------------------------------- one line → a decision
/** The JSON line as the session writes it (runbook): normalised, nothing invented. */
export function readLine(x) {
  const o = x && typeof x === "object" ? x : {};
  const conf = String(o.confidence ?? "").toLowerCase();
  return {
    vendor: str(o.vendor, 200), invoice_no: str(o.invoice_no, 60), date: ISO.test(str(o.date)) ? str(o.date) : "", project: str(o.project, 160),
    project_ref: /^[A-Za-z0-9_.~:@+-]{1,200}$/.test(str(o.project_ref, 200)) ? str(o.project_ref, 200) : "",
    doc_type: ["invoice", "credit", "statement", "receipt"].includes(String(o.doc_type ?? "").toLowerCase()) ? String(o.doc_type).toLowerCase() : "invoice",
    summary: o.summary === true, line_no: Number.isInteger(o.line_no) && o.line_no >= 0 && o.line_no <= 100000 ? o.line_no : null,
    item: str(o.item, 500), qty: numOf(o.qty), unit: str(o.unit, 40), unit_cost: numOf(o.unit_cost), line_total: numOf(o.line_total),
    tax: numOf(o.tax), source: str(o.source, 200), confidence: ["high", "medium", "low"].includes(conf) ? conf : "low",
  };
}

/** Every line of the file → {plan: [...], skipped: [...]}. Pure. */
export function planRun(input, ix, opts = {}) {
  const day = opts.day ?? "";
  const raw = Array.isArray(input) ? input : Array.isArray(input?.lines) ? input.lines : null;
  if (!raw) throw new Error('the file needs {"lines": [...]} (docs/runbooks/costbook-daily.md)');
  const plan = [], skipped = [], seenDoc = new Set(), seenHash = new Set(), nextLine = new Map(), occ = new Map();
  raw.forEach((x, i) => {
    const l = readLine(x), skip = (kind, why) => skipped.push({ i, kind, why, vendor: l.vendor, invoice_no: l.invoice_no, item: l.item, source: l.source });
    if (ownCrew(l.vendor)) return skip("own_crew", "EAS Framing / Ultra Builders is our payroll crew, never a vendor price");
    if (l.doc_type === "receipt" && !l.qty) return skip("summary", "payment receipt without item lines");
    if (isSummary(l) || (l.doc_type === "statement" && (l.qty == null || !l.unit))) return skip("summary", "statement or summary line, not an item");
    if (!l.item) return skip("no_price", "no item text");
    const vk = vendorKey(l.vendor), ik = l.invoice_no ? invoiceKey(l.invoice_no) : "";
    const docId = ik ? `${vk}|${ik}` : `src:${l.source}|${l.date}`;
    // no line number on the invoice: count the lines of this copy (each source separately, so a re-sent copy counts from 1 again)
    const copy = `${docId}|${l.source}`;
    if (!nextLine.has(copy)) nextLine.set(copy, 0);
    const lineNo = l.line_no ?? nextLine.get(copy) + 1;
    nextLine.set(copy, Math.max(nextLine.get(copy), lineNo));
    // the price: the unit price, else line total ÷ qty (never invented)
    const u = unitOf(l.unit, ix.aliases);
    let cost = l.unit_cost != null ? l.unit_cost : l.line_total != null && l.qty ? l.line_total / l.qty : null;
    if (cost == null || !Number.isFinite(cost) || Math.abs(cost) >= 1e9) return skip("no_price", "no unit price and no line total with a quantity");
    const credit = l.doc_type === "credit" || (l.qty != null && l.qty < 0) || (l.line_total != null && l.line_total < 0) || cost < 0;
    const reasons = [];
    if (l.unit_cost != null && l.qty && l.line_total != null && Math.abs(l.unit_cost * l.qty - l.line_total) > Math.max(0.02, Math.abs(l.line_total) * 0.01))
      reasons.push(`line total ${l.line_total} is not qty × price (${r2(l.unit_cost * l.qty)})`);
    cost = Math.abs(cost) / u.factor;
    const qty = l.qty == null ? null : (credit ? -Math.abs(l.qty) : l.qty) * u.factor;
    const lineTotal = l.line_total == null ? null : credit ? -Math.abs(l.line_total) : l.line_total;
    const docHash = sha(`invoice|${docId}`);
    const okey = [vk, ik || docId, looseKey(l.item), qty, r4(cost)].join("|"), n = occ.get(okey) ?? 0; occ.set(okey, n + 1);
    const hash = sha(`daily|${okey}|${n}`);
    if (seenDoc.has(`${docHash}|${lineNo}`) || seenHash.has(hash)) return skip("repeat", "the same line twice in today's file (re-sent or forwarded)");
    seenDoc.add(`${docHash}|${lineNo}`); seenHash.add(hash);
    const ref = str(`${l.invoice_no ? "Invoice " + l.invoice_no : "No invoice no"}${l.source ? " · " + l.source : ""}`, 300);
    const texts = [l.item, l.vendor, l.project, ref, l.unit];
    if (!texts.every(noC3)) return skip("c3", "bank, card or tax-ID shaped text (never stored)");
    // clear or unsure
    if (u.unit === "UNK" || u.unit === "PCT") reasons.push(u.unit === "UNK" ? `odd or unknown unit "${l.unit || "none"}"` : "a percentage line, not a price per unit");
    const m = matchItem(ix, l.item, u.unit), it = m.item;
    if (!it) {
      reasons.push(m.otherUnits?.length ? `the book has this item in ${m.otherUnits.join(", ")}, not ${u.unit}` : m.ambiguous ? "several book items fit" : "no confident item match");
    } else if (it.md == null || !(it.md > 0)) reasons.push("the item has no accepted price to compare with");
    else if (Math.abs(cost - it.md) > MAX_CHANGE * it.md) reasons.push(`price ${cost > it.md ? "+" : ""}${Math.round(((cost - it.md) / it.md) * 100)}% from the item's median $${r4(it.md)}`);
    if (credit) reasons.push("a credit or return");
    if (l.confidence === "low") reasons.push("low extraction confidence");
    if (!l.invoice_no) reasons.push("no invoice number");
    if (!l.date) reasons.push(`no invoice date (run day ${day || "?"} used)`);
    const tax = l.tax != null && l.tax >= 0 && l.tax <= 0.25 ? l.tax : null;
    const status = reasons.length ? "pending" : "accepted";
    const suggestion = !it && m.suggestion ? `Closest book item: ${m.suggestion.name} (${m.suggestion.unit}). ` : "";
    const note = status === "pending" ? str(`Needs review: ${reasons.join("; ")}. ${suggestion}`, 500) : (m.how === "words" ? str(`Matched to "${it.name}" by its words.`) : null);
    plan.push({
      i, status, reasons, item: it ? { id: it.id, name: it.name, unit: it.unit, md: it.md } : null, how: m.how, suggestion: m.suggestion ?? null,
      invoice: docId, line: l,
      row: {
        ...(it && it.id ? { item_id: it.id } : {}), name: it ? it.name : l.item, unit: it && status === "accepted" ? it.unit : u.unit,
        div: it?.div ?? null, category: it?.category ?? null, kind: credit ? "credit" : "invoice", ref, doc_hash: docHash, line_no: lineNo, hash,
        vendor: l.vendor || null, own_crew: false, project: l.project || null, project_ref: l.project_ref || null, on: l.date || day,
        description: l.item, qty, unit_raw: u.raw || null, unit_cost: r4(cost), line_total: lineTotal, tax,
        confidence: status === "accepted" ? (m.how === "exact" ? "high" : "medium") : l.confidence, note, status,
      },
    });
  });
  return { plan, skipped };
}

// ---------------------------------------------------------------- summary
export const KINDS = [["repeat", "repeat"], ["no_price", "no price"], ["c3", "C3"], ["own_crew", "own crew"], ["summary", "statement/summary"], ["refused", "refused by the database"]];
export function summarize({ day, mode, dry, plan, skipped, results }) {
  // results[i] = {result: added|repeat|skipped|listed, status, why} per plan entry
  const sk = Object.fromEntries(KINDS.map(([k]) => [k, 0]));
  for (const s of skipped) sk[s.kind] = (sk[s.kind] ?? 0) + 1;
  const acc = [], rev = [], extra = [], inv = new Set();
  plan.forEach((p, n) => {
    const r = results[n] ?? { result: "listed" };
    const entry = { vendor: p.line.vendor, invoice_no: p.line.invoice_no, line_no: p.row.line_no, item: p.line.item, qty: p.row.qty, unit: p.row.unit,
      unit_cost: p.row.unit_cost, book_item: p.item?.name ?? null, median: p.item?.md ?? null, source: p.line.source, project: p.line.project };
    if (r.result === "repeat") { sk.repeat++; extra.push({ ...entry, kind: "repeat", why: "already in the cost book" }); return; }
    if (r.result === "skipped") { const k = /bank|card|tax-ID|no_c3/i.test(r.why ?? "") ? "c3" : /own crew/.test(r.why ?? "") ? "own_crew" : "refused"; sk[k]++; extra.push({ ...entry, kind: k, why: r.why }); return; }
    if (r.result === "added" && r.status === "accepted") { acc.push(entry); inv.add(p.invoice); return; }
    rev.push({ ...entry, reasons: r.held ? [...p.reasons, `database: ${r.held}`] : p.reasons, suggestion: p.suggestion, written: r.result === "added" });
    if (r.result === "added") inv.add(p.invoice);
  });
  const nSkip = Object.values(sk).reduce((a, b) => a + b, 0);
  const parts = KINDS.filter(([k], j) => j < 3 || sk[k]).map(([k, label]) => `${label} ${sk[k]}`).join(" / ");
  const line = `${dry ? "[dry run] " : ""}added ${acc.length} prices from ${inv.size} invoices, ${rev.length} need review, ${nSkip} skipped (${parts})`;
  return { day, mode, dry, line, counts: { accepted: acc.length, invoices: inv.size, review: rev.length, review_written: rev.filter((r) => r.written).length, skipped: sk },
    accepted: acc, review: rev, skipped: [...skipped.map((s) => ({ ...s, i: undefined })), ...extra] };
}

// ---------------------------------------------------------------- dates (America/Denver)
const offsetMin = (t, tz) => {
  const v = new Intl.DateTimeFormat("en-US", { timeZone: tz, timeZoneName: "longOffset" }).formatToParts(new Date(t)).find((p) => p.type === "timeZoneName").value;
  const m = /GMT([+-])(\d\d):?(\d\d)?/.exec(v); return m ? (m[1] === "-" ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3] || 0)) : 0;
};
const midnight = (day, tz) => { const g = Date.parse(day + "T00:00:00Z"); let t = g - offsetMin(g, tz) * 60000; t = g - offsetMin(t, tz) * 60000; return t; };
/** [start, end) of a calendar day in the company's time zone, as epoch ms. */
export function dayRange(day, tz = TZ) {
  const next = new Date(Date.parse(day + "T12:00:00Z") + 864e5).toISOString().slice(0, 10);
  return [midnight(day, tz), midnight(next, tz)];
}
/** [start, end) of the `days` calendar days ending with `day` (2 = yesterday and today). */
export function spanRange(day, days = 1) {
  const first = new Date(Date.parse(day + "T12:00:00Z") - (Math.max(1, days) - 1) * 864e5).toISOString().slice(0, 10);
  return [dayRange(first)[0], dayRange(day)[1]];
}
export const todayIn = (tz = TZ, at = Date.now()) => new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(at));
/** The exact Gmail search for one Denver day (runbook step 1). Statements and receipts are found too and kept only if
 *  they carry item lines (the session decides by reading them). */
export function gmailQuery(day, days = 1) {
  const [a, b] = spanRange(day, days);
  return `after:${Math.floor(a / 1000)} before:${Math.floor(b / 1000)} -in:sent -in:drafts -in:chats -in:spam -in:trash ` +
    `(invoice OR invoices OR inv OR "credit memo" OR "credit note" OR statement OR receipt OR "sales order")`;
}

// ---------------------------------------------------------------- website calls (sync key)
function api() {
  const URL_ = (process.env.SUPABASE_URL || "").replace(/\/$/, ""), KEY = process.env.SUPABASE_PUBLISHABLE_KEY || "";
  if (!URL_ || !KEY) return null;
  const TOKEN = process.env.HUB_SYNC_TOKEN || "proxy-injected";
  const headers = { apikey: KEY, "content-type": "application/json", "x-hub-sync-token": TOKEN };
  const rpc = async (name, body) => {
    const r = await fetch(`${URL_}/rest/v1/rpc/${name}`, { method: "POST", headers, body: JSON.stringify(body) });
    const t = await r.text();
    if (!r.ok) { const e = new Error(`${name} failed (${r.status}): ${t.slice(0, 300)}`); e.status = r.status; try { e.code = JSON.parse(t).code; } catch {} throw e; }
    return t ? JSON.parse(t) : null;
  };
  const file = async (cid, id) => {
    const r = await fetch(`${URL_}/storage/v1/object/authenticated/hub-files/${cid}/${id}`, { headers: { apikey: KEY, "x-hub-sync-token": TOKEN } });
    if (!r.ok) throw new Error(`file ${id}: ${r.status}`);
    return Buffer.from(await r.arrayBuffer());
  };
  return { URL_, rpc, file, prod: URL_.includes(PROD_REF) };
}
const missingFn = (e) => e.status === 404 || e.code === "PGRST202" || e.code === "42883";

/** Writes the plan. Full mode (0037): every line through estimator_sync_invoice_lines. Degraded: clear lines only. */
export async function writePlan(plan, { rpc, mode, dry }) {
  const results = new Array(plan.length);
  if (mode === "full") {
    for (let s = 0; s < plan.length; s += 200) {
      const part = plan.slice(s, s + 200);
      const res = await rpc("estimator_sync_invoice_lines", { p_rows: part.map((p) => p.row), p_dry: dry });
      for (const r of res?.rows ?? []) results[s + r.row] = r;
    }
    return results;
  }
  for (let n = 0; n < plan.length; n++) {
    const p = plan[n];
    if (p.status !== "accepted") { results[n] = { result: "listed" }; continue; }
    if (mode === "offline" || dry) { results[n] = { result: "added", status: "accepted" }; continue; }
    const { item_id, doc_hash, project_ref, ...row } = p.row;   // estimator_sync_costbook files by name + unit
    const res = await rpc("estimator_sync_costbook", { p_rows: [row] });
    results[n] = res?.prices_added ? { result: "added", status: "accepted" } : res?.already_there ? { result: "repeat" }
      : { result: "skipped", why: res?.skipped_rows?.[0]?.why ?? "refused" };
  }
  return results;
}

async function cmdRun(args) {
  const file = args.find((a, j) => !a.startsWith("--") && !["--summary", "--day", "--book"].includes(args[j - 1]));
  if (!file) throw new Error("usage: node scripts/costbook-daily.mjs run <lines.json> [--dry-run] [--summary f.json] [--day YYYY-MM-DD] [--book costbook.html]");
  const opt = (k) => { const j = args.indexOf(k); return j >= 0 ? args[j + 1] : null; };
  const dry = args.includes("--dry-run"), day = opt("--day") || todayIn(), bookPath = opt("--book");
  if (!ISO.test(day)) throw new Error("--day must be YYYY-MM-DD");
  const input = JSON.parse(readFileSync(file, "utf8"));
  const w = api();
  if (w?.prod && !dry && process.env.COSTBOOK_DAILY_LIVE !== "yes") throw new Error("production: run the dry run first; the scheduled job sets COSTBOOK_DAILY_LIVE=yes for the real run");
  let mode = "offline", ix = makeIndex([]);
  if (w) {
    if (!(await w.rpc("hub_sync_whoami", {}))) throw new Error("the sync key was not accepted (check the x-hub-sync-token credential)");
    try { ix = indexFromDb(await w.rpc("estimator_sync_book_index", {})); mode = "full"; }
    catch (e) { if (!missingFn(e)) throw e; mode = "degraded"; }
  }
  if (mode !== "full" && bookPath) ix = indexFromBook(readFileSync(bookPath, "utf8"));
  if (!w && !dry) throw new Error("set SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY (or use --dry-run)");
  const { plan, skipped } = planRun(input, ix, { day });
  const results = await writePlan(plan, { rpc: w?.rpc, mode, dry });
  const sum = summarize({ day, mode, dry, plan, skipped, results });
  const notes = { full: null, degraded: "0037 is not run yet: only clear matches were written; the lines that need review are listed here, not in the Review tab.",
    offline: "No database settings: nothing was written; matched against " + (bookPath ? "the saved cost book" : "an empty book") + "." };
  sum.note = notes[mode]; sum.book_items = ix.items.length;
  const out = opt("--summary") || `costbook-daily-${day}${dry ? "-dry" : ""}.json`;
  writeFileSync(out, JSON.stringify(sum, null, 2));
  for (const r of sum.review) console.log(`  review: ${r.vendor} #${r.invoice_no} line ${r.line_no}: ${r.item} — ${r.reasons.join("; ")}${r.written ? "" : " (listed only)"}`);
  if (sum.note) console.log(sum.note);
  console.log(`mode ${mode}; book items ${ix.items.length}; summary → ${out}`);
  console.log(sum.line);
}

/** Hub invoices created on that Denver day, with their files, read-only (runbook step 3). */
async function cmdHubToday(args) {
  const opt = (k) => { const j = args.indexOf(k); return j >= 0 ? args[j + 1] : null; };
  const day = opt("--day") || todayIn(), out = opt("--out"), days = Number(opt("--days") || 1);
  if (!out || !ISO.test(day) || !(days >= 1 && days <= 7)) throw new Error("usage: node scripts/costbook-daily.mjs hub-today --out <dir> [--day YYYY-MM-DD] [--days 1-7]");
  const w = api(); if (!w) throw new Error("set SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY");
  const cid = await w.rpc("hub_sync_whoami", {}); if (!cid) throw new Error("the sync key was not accepted");
  const [t0, t1] = spanRange(day, days);
  const first = async (after) => (await w.rpc("hub_sync_changes", { p_after: after, p_limit: 1 }))[0] ?? null;
  // the change log is in time order: find the first change of the day by halving, then read the day
  let hi = 1024; while (await first(hi)) hi *= 2;
  let lo = 0;
  if (!((await first(0)) && Date.parse((await first(0)).at) < t0)) hi = 0;
  while (hi - lo > 1) { const mid = Math.floor((lo + hi) / 2), r = await first(mid); if (r && Date.parse(r.at) < t0) lo = mid; else hi = mid; }
  const created = new Map();
  for (let seq = lo; ;) {
    const rows = await w.rpc("hub_sync_changes", { p_after: seq, p_limit: 1000 }); if (!rows.length) break;
    for (const c of rows) {
      const t = Date.parse(c.at);
      if (t >= t0 && t < t1 && c.op === "set" && c.before == null && /^projects\/[^/]+\/invoices\/[^/]+$/.test(c.path)) created.set(c.path, c.source);
    }
    seq = rows[rows.length - 1].seq; if (Date.parse(rows[rows.length - 1].at) >= t1) break;
  }
  const paths = [...created.keys()], projIds = [...new Set(paths.map((p) => p.split("/")[1]))];
  const docs = new Map();
  for (let i = 0; i < paths.length + projIds.length; i += 400) {
    const batch = [...paths, ...projIds.map((p) => `projects/${p}`)].slice(i, i + 400);
    for (const r of await w.rpc("hub_sync_get", { p_paths: batch })) if (r.version !== -1) docs.set(r.path, r.data);
  }
  mkdirSync(join(out, "files"), { recursive: true });
  const list = [];
  for (const path of paths) {
    const d = docs.get(path); if (!d) continue;   // deleted again the same day
    const pid = path.split("/")[1], rec = { path, source: `hub:${path}`, project_ref: pid, project: str(docs.get(`projects/${pid}`)?.name, 160),
      vendor: str(d.vendor, 200), invoice_no: str(d.invoiceNo, 60), date: str(d.invoiceDate, 10), amount: d.amount ?? null, written_by: created.get(path), files: [] };
    if (ownCrew(rec.vendor)) { rec.skip = "own crew (EAS Framing / Ultra Builders): never a vendor price"; list.push(rec); continue; }
    for (const a of Array.isArray(d.attachments) ? d.attachments : []) {
      if (!a || !/^[0-9a-f]{32}$/.test(String(a.id))) continue;
      const ext = (String(a.name || "").split(".").pop() || "bin").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 5) || "bin";
      const local = join(out, "files", `${a.id}.${ext}`);
      try { writeFileSync(local, await w.file(cid, a.id)); rec.files.push({ id: a.id, name: str(a.name, 200), kind: a.kind ?? null, local }); }
      catch (e) { rec.files.push({ id: a.id, name: str(a.name, 200), error: e.message }); }
    }
    list.push(rec);
  }
  writeFileSync(join(out, "hub-invoices.json"), JSON.stringify({ day, days, invoices: list }, null, 2));
  console.log(`hub-today ${day} (${days} day${days > 1 ? "s" : ""}): ${list.length} invoice record(s) created, ${list.reduce((n, r) => n + r.files.filter((f) => f.local).length, 0)} file(s) saved → ${join(out, "hub-invoices.json")}`);
}

async function main() {
  const [cmd, ...args] = process.argv.slice(2);
  if (cmd === "run") return cmdRun(args);
  if (cmd === "hub-today") return cmdHubToday(args);
  if (cmd === "gmail-query") {
    const j = args.indexOf("--day"), k = args.indexOf("--days"), day = j >= 0 ? args[j + 1] : todayIn(), days = k >= 0 ? Number(args[k + 1]) : 1;
    if (!ISO.test(day) || !(days >= 1 && days <= 7)) throw new Error("--day YYYY-MM-DD --days 1-7"); console.log(gmailQuery(day, days)); return;
  }
  throw new Error("usage: node scripts/costbook-daily.mjs run|gmail-query|hub-today … (see the top of this file)");
}
if (import.meta.url === pathToFileURL(process.argv[1] || "").href) main().catch((e) => { console.error(e.message); process.exit(1); });
