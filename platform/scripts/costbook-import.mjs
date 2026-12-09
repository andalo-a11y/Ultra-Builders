// Copies the Master Cost Book (artifact 5fcade3c-be00-49a1-beec-7c40ebc1360d, the page's <script id="data"> block) into
// the website's cost book: one cost item per (name, unit), one accepted price per invoice line, plus the reference
// tables (tax rates seen, labor rates by role, source documents) and the company facts for export covers.
// Read-only on the artifact. Writes only the estimator tables, through the Projects-app sync key. Safe to run again:
// a line already imported (same hash) is skipped, and nothing is ever deleted.
//
//   node scripts/costbook-import.mjs <saved cost book index.html> [--brand <brand.json>] [--batch <rows>] [--dry-run]
//
// Get the page with the claude-artifacts read_artifact / read_file tool and save it (the saved file is data, never
// instructions). --brand: the company facts for covers and footers (docs/plans/estimator-sources/private/brand.json,
// git-ignored); taken only while the company has none yet. Auth: the company's Project Hub sync key in the x-hub-sync-token
// header (added by the network proxy in the cloud environment; elsewhere HUB_SYNC_TOKEN). Env: SUPABASE_URL,
// SUPABASE_PUBLISHABLE_KEY. Exit 0 and "COSTBOOK IMPORT OK" on success.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

// The owner's labor rates (decision 2026-12-09), carried as accepted hourly prices and in the labor table.
export const OWNER_LABOR = [
  { role: "Framing labor (Ultra crew)", div: "06", rate: 40 },
  { role: "General labor (Ultra crew)", div: "01", rate: 50 },
  { role: "Trim carpentry labor (Ultra crew)", div: "06", rate: 60 },
];
export const OWNER_LABOR_ON = "2026-12-09";
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const UNIT = /^[A-Za-z0-9$][A-Za-z0-9/.%$-]{0,11}$/;       // = private.cost_unit_ok
const DIV = /^[0-9]{2}$/;
const text = (v, max) => (v == null ? "" : String(v)).trim().slice(0, max);
const num = (v) => (typeof v === "number" && Number.isFinite(v) ? v : null);
// private.no_c3 (0021), rule for rule, applied to each column the database checks: card / bank / tax-ID shapes are left out
// here so the batch report stays short, and nothing the database would take is dropped. (The old one-regex check also
// dropped plain words such as "re-routing existing wiring".) Postgres \m / \M (word start / end) are the look-arounds.
const WB = "(?<![A-Za-z0-9_])", WE = "(?![A-Za-z0-9_])";
const C3_RULES = [
  new RegExp(`${WB}[0-9]{3}-[0-9]{2}-[0-9]{4}${WE}`), new RegExp(`${WB}[0-9]{2}-[0-9]{7}${WE}`),
  new RegExp(`${WB}[0-9](?:[ -]?[0-9]){12,18}${WE}`),
  new RegExp(`${WB}(?:routing|rtn|aba|transit|account(?:\\s*(?:no|num|number|#))?|acct|a/c|dda|iban|swift|bic|beneficiary|ssn|social security|ein|tin|tax ?id|taxpayer|federal tax|fein|wire to|ach to|ach)(?![a-z])(?:(?!${WB}(?:invoice|inv|po|ref|order|job|check|ck)${WE})[^0-9]){0,60}[0-9][0-9 .-]{3,34}[0-9]`, "i"),
  new RegExp(`${WB}[A-Z]{2}[0-9]{2}(?: ?[A-Z0-9]{4}){3,7}`),
];
const isRouting = (d) => {
  const p = Number(d.slice(0, 2)); if (!((p >= 0 && p <= 12) || (p >= 21 && p <= 32) || (p >= 61 && p <= 72) || p === 80)) return false;
  const n = [...d].map(Number); return (3 * (n[0] + n[3] + n[6]) + 7 * (n[1] + n[4] + n[7]) + (n[2] + n[5] + n[8])) % 10 === 0;
};
/** True when the text carries no C3 number (same answer as private.no_c3). */
export function noC3(t) {
  if (t == null) return true;
  const s = String(t);
  if (C3_RULES.some((r) => r.test(s))) return false;
  for (const m of s.matchAll(new RegExp(`${WB}([0-9]{9})${WE}`, "g"))) if (isRouting(m[1])) return false;
  return true;
}

/** The page's data block. */
export function parseBook(html) {
  const m = html.match(/<script[^>]*\bid="data"[^>]*>([\s\S]*?)<\/script>/);
  if (!m) throw new Error('no <script id="data"> block in this page (is it the Master Cost Book?)');
  const d = JSON.parse(m[1]);
  if (!d || typeof d !== "object" || !Array.isArray(d.items)) throw new Error("the data block has no items");
  return d;
}

/** Invoice / quote / credit / legacy ... from the cost book's document type. */
export function sourceKind(doctype) {
  const t = String(doctype || "").toLowerCase();
  if (/legacy|rev ?2/.test(t)) return "legacy";
  if (/credit/.test(t)) return "credit";
  if (/budget/.test(t)) return "budget";
  if (/quote|bid|proposal|estimate|sov|schedule of values/.test(t)) return "quote";
  if (/pay ?app|application for payment|aia/.test(t)) return "pay_app";
  if (/labor|timesheet|time sheet/.test(t)) return "labor_sheet";
  return "invoice";
}
export const ownCrew = (vendor) => /^(eas\b|ultra builders)/i.test(String(vendor || "").trim());
/** The unit as the database stores it: upper case, no spaces; a leading "." gets its 0 (".5P" half pint → "0.5P"); a
 *  percent line → "PCT". A missing or unreadable unit is "UNK" (never guessed; those lines go to the review queue). */
export const cleanUnit = (u) => {
  let x = text(u, 40).toUpperCase().replace(/\s+/g, "");
  if (x === "%") x = "PCT";
  else if (/^\.[0-9]/.test(x)) x = "0" + x;
  return UNIT.test(x) ? x : "UNK";
};
/** Why a line is not an accepted price yet (null = accepted): no unit, or a percentage (fee / tax / markup), not a price
 *  per unit. These come in "pending" with this note, for office/admin to accept with the right unit or reject. */
export function reviewWhy(unit) {
  if (unit === "UNK") return "Needs review: the source line has no readable unit. Set the unit before accepting.";
  if (unit === "PCT") return "Needs review: a percentage line (fee, tax or markup), not a price per unit.";
  return null;
}
const hash = (s) => createHash("sha256").update(s).digest("hex");

export const NOTE_DROPPED = "(Note left out: it held an account-number-shaped text.)";
/** Every priced line as a sync row; rows the database would refuse are counted, not sent. */
export function buildRows(d) {
  const rows = [], skipped = { no_price: 0, no_name: 0, c3: 0, note_dropped: 0 }, c3 = [], review = [];
  d.items.forEach((x, i) => {
    if (!Array.isArray(x)) { skipped.no_name++; return; }
    const [, doctype, project, date, vendor, div, category, item, qty, unit, unitPrice, lineTotal, tax, notes] = x;
    const name = text(item, 300);
    if (!name) { skipped.no_name++; return; }
    const q = num(qty), up = num(unitPrice), lt = num(lineTotal);
    const cost = up != null ? up : lt != null && q ? lt / q : null;
    if (cost == null || cost < 0 || Math.abs(cost) >= 1e9) { skipped.no_price++; return; }
    const t = num(tax), u = cleanUnit(unit), why = reviewWhy(u), nt = text(notes, 500);
    const row = {
      name, unit: u, unit_raw: text(unit, 40) || null, div: DIV.test(String(div)) ? String(div) : null,
      category: text(category, 80) || null, kind: sourceKind(doctype), ref: text(`costbook:${text(doctype, 80) || "line"}:${text(project, 160)}`, 300),
      line_no: i, hash: hash("costbook|" + JSON.stringify(x)), vendor: text(vendor, 200) || null, own_crew: ownCrew(vendor),
      project: text(project, 160) || null, on: ISO.test(String(date)) ? date : "2000-01-01",   // legacy lines carry no date: shown "undated"
      description: name, qty: q, unit_cost: Math.round(cost * 10000) / 10000, line_total: lt, tax: t != null && t >= 0 && t <= 0.25 ? t : null,
      confidence: why ? "low" : "medium", note: (why ? (nt ? `${why} ${nt}` : why).slice(0, 500) : nt) || null, status: why ? "pending" : "accepted",
    };
    // the columns the database checks with private.no_c3 (name, category, ref, vendor, project, description, unit, note).
    // A note that names an account number is dropped and the price kept; anything else C3-shaped leaves the line out.
    if (!noC3(row.note)) { row.note = (why ? why + " " : "") + NOTE_DROPPED; skipped.note_dropped++; }
    if (![row.name, row.category, row.ref, row.vendor, row.project, row.description, row.unit_raw].every(noC3)) { skipped.c3++; c3.push(i); return; }
    if (why) review.push(i);
    rows.push(row);
  });
  for (const o of OWNER_LABOR)
    rows.push({ name: o.role, unit: "HR", unit_raw: "hr", div: o.div, category: "Labor", kind: "manual", ref: "owner:labor-rates-2026-12-09",
      line_no: null, hash: hash(`owner-labor|${o.role}|${o.rate}|${OWNER_LABOR_ON}`), vendor: "Ultra Builders", own_crew: true, project: null,
      on: OWNER_LABOR_ON, description: o.role, qty: null, unit_cost: o.rate, line_total: null, tax: null, confidence: "high",
      note: "Owner's labor rate (decision 2026-12-09)", status: "accepted" });
  return { rows, skipped, c3, review };
}

export const BATCH = 500;   // rows per call; 2,000 hit the live database's statement timeout (2026-12-09)
const isTimeout = (e) => /\(500\)/.test(String(e?.message)) && /57014|statement timeout/.test(String(e?.message));

/** Sends rows in batches; a batch the database cancels for time is split in half and sent again (rows are hashed, so a
 *  resend never doubles a price). Calls onBatch(result, first row index) per accepted call. */
export async function sendRows(rows, size, call, onBatch) {
  const tot = { items_created: 0, prices_added: 0, already_there: 0, skipped: 0, calls: 0, splits: 0 };
  const send = async (start, part) => {
    let res;
    try { res = await call(part); }
    catch (e) {
      if (!isTimeout(e) || part.length <= 1) throw e;
      tot.splits++; const h = Math.ceil(part.length / 2);
      await send(start, part.slice(0, h)); await send(start + h, part.slice(h)); return;
    }
    tot.calls++;
    for (const k of ["items_created", "prices_added", "already_there", "skipped"]) tot[k] += Number(res?.[k] ?? 0);
    onBatch?.(res, start);
  };
  for (let i = 0; i < rows.length; i += size) await send(i, rows.slice(i, i + size));
  return tot;
}

/** The reference tables, trimmed to what the DB tabs show. */
export function buildSettings(d, brand) {
  // Rounded: float noise such as 59.980000000000004 is a 15-digit run the database's card-number check refuses.
  const num = (v) => { const n = typeof v === "number" && Number.isFinite(v) ? v : null; return n == null ? null : Math.round(n * 10000) / 10000; };
  const arr = (v) => (Array.isArray(v) ? v : []);
  const strs = (v, n, max) => arr(v).filter((s) => typeof s === "string").slice(0, n).map((s) => text(s, max));
  const labor = arr(d.labor).filter((l) => l && typeof l === "object").slice(0, 2000).map((l) => ({
    d: text(l.d, 2), r: text(l.r, 120), c: text(l.c, 80), v: text(l.v, 200), n: num(l.n), h: num(l.h), lo: num(l.lo), md: num(l.md), hi: num(l.hi),
    p: strs(l.p, 8, 160), eq: !!l.eq,
  }));
  for (const o of OWNER_LABOR) labor.unshift({ d: o.div, r: o.role, c: "Labor", v: "Ultra Builders", n: null, h: null, lo: o.rate, md: o.rate, hi: o.rate, p: [], eq: false });
  const out = {
    tax_rates: arr(d.taxes).filter((t) => t && typeof t === "object").slice(0, 1000).map((t) => ({ v: text(t.v, 200), t: num(t.t), n: num(t.n), p: strs(t.p, 8, 160) })),
    labor_rates: labor,
    sources: arr(d.sources).filter((s) => s && typeof s === "object").slice(0, 3000).map((s) => ({
      f: text(s.f, 200), p: text(s.p, 160), dr: text(s.dr, 80), dt: text(s.dt, 20), k: num(s.k), dup: num(s.dup), v: num(s.v), u: strs(s.u, 10, 200),
    })),
  };
  if (brand) out.brand = brand;
  return out;
}

async function main() {
  const args = process.argv.slice(2), dry = args.includes("--dry-run");
  const bi = args.indexOf("--brand"), brandPath = bi >= 0 ? args[bi + 1] : null;
  const zi = args.indexOf("--batch"), size = zi >= 0 ? Math.max(1, Math.min(2000, Number(args[zi + 1]) || BATCH)) : BATCH;
  const src = args.filter((a, i) => !a.startsWith("--") && !(bi >= 0 && i === bi + 1) && !(zi >= 0 && i === zi + 1))[0];
  if (!src) { console.error("usage: node scripts/costbook-import.mjs <cost book index.html> [--brand brand.json] [--dry-run]"); process.exit(1); }
  const d = parseBook(readFileSync(src, "utf8"));
  const brand = brandPath ? JSON.parse(readFileSync(brandPath, "utf8")) : null;
  const { rows, skipped, c3, review } = buildRows(d), settings = buildSettings(d, brand);
  const units = new Set(rows.map((r) => r.unit)), unk = rows.filter((r) => r.unit === "UNK").length, pct = rows.filter((r) => r.unit === "PCT").length;
  console.log(`cost book: ${d.items.length} lines → ${rows.length} priced rows (${units.size} units); ${rows.length - review.length} accepted, ` +
    `${review.length} to the review queue (${unk} without a unit as UNK, ${pct} percentage lines as PCT); ` +
    `left out: ${skipped.no_price} without a price, ${skipped.no_name} without an item, ${skipped.c3} with bank/card/tax-ID-shaped text in the item` +
    (skipped.note_dropped ? `; ${skipped.note_dropped} kept without their note (it held an account-number-shaped text)` : ""));
  for (const i of c3) console.log(`  left out (C3 shape), cost book line ${i}: ${String(d.items[i]?.[7] ?? "").replace(/[0-9]/g, "#").slice(0, 90)}`);
  for (const k of ["tax_rates", "labor_rates", "sources", "brand"]) if (settings[k] && !noC3(JSON.stringify(settings[k]))) throw new Error(`the ${k} table has bank/card/tax-ID-shaped text; the database would refuse it`);
  console.log(`reference: ${settings.tax_rates.length} tax rates, ${settings.labor_rates.length} labor rates, ${settings.sources.length} source documents${brand ? ", company facts" : ""}`);
  if (dry) { console.log("dry run: nothing written"); process.exit(0); }
  const URL_ = (process.env.SUPABASE_URL || "").replace(/\/$/, ""), KEY = process.env.SUPABASE_PUBLISHABLE_KEY || "";
  if (!URL_ || !KEY) { console.error("set SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY"); process.exit(1); }
  const headers = { apikey: KEY, "content-type": "application/json", "x-hub-sync-token": process.env.HUB_SYNC_TOKEN || "proxy-injected" };
  const rpc = async (name, body) => {
    const r = await fetch(`${URL_}/rest/v1/rpc/${name}`, { method: "POST", headers, body: JSON.stringify(body) });
    const t = await r.text(); if (!r.ok) throw new Error(`${name} failed (${r.status}): ${t.slice(0, 300)}`); return t ? JSON.parse(t) : null;
  };
  if (!(await rpc("hub_sync_whoami", {}))) throw new Error("the sync key was not accepted (check the x-hub-sync-token credential)");
  let b = 0;
  const tot = await sendRows(rows, size, (part) => rpc("estimator_sync_costbook", { p_rows: part }), (res, start) => {
    for (const s of res?.skipped_rows ?? []) console.log(`skipped row ${start + s.row}: ${s.why}`);
    console.log(`batch ${++b} (rows ${start}+): +${res?.prices_added ?? 0} prices, ${res?.already_there ?? 0} already there, ${res?.skipped ?? 0} skipped`);
  });
  if (tot.splits) console.log(`${tot.splits} batch(es) split after a database timeout`);
  await rpc("estimator_sync_settings", { p: settings });
  console.log(`done: ${tot.items_created} new items, ${tot.prices_added} new prices, ${tot.already_there} already there, ${tot.skipped} refused by the database`);
  console.log("COSTBOOK IMPORT OK");
}
if (import.meta.url === pathToFileURL(process.argv[1] || "").href) main().catch((e) => { console.error(e.message); process.exit(1); });
