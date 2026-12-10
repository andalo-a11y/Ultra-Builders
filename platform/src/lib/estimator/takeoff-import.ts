// "Upload a completed takeoff" (owner OK 2026-12-10, "yes to all and build"; DATA-MAP §8aj; migration 0051): a supplier
// quote, a sub's takeoff, a window quote, our own budget estimate or our own estimate workbook becomes a NEW estimate
// (status PM review, source "upload") on Estimate / Takeoff. This file is the pure part (no database, no network):
//   * findHeader / guessMapping: which row holds the column names and which column is what (item / description, qty,
//     unit, unit price, price unit, total, section / CSI, product code, plan ref, list and net price);
//   * buildImport: the estimate lines, the section and subtotal rows, the facts (quote number, date, expiry);
//   * parseOwnWorkbook: our own workbook (src/lib/estimator/workbook.ts format) read back exactly, no mapping step;
//   * matchBook: the closest cost-book item (name + unit, like the estimate's "pick from the cost book").
// The owner's rule (CLAUDE.md): never invent a price or a quantity. Every line keeps where it came from
// (plan_ref "Quote 64477 · Sheet1 row 48", trace.src {file, sheet, row}); a line whose quantity × price doesn't give the
// file's total keeps the FILE's total and is low confidence; a price per another unit (EA bought, priced per MBF) keeps
// the quantity and takes unit cost = line total ÷ qty; anything missing is low confidence and "Needs input"; a list
// price (no net shown) is labelled "list". The cost book is never changed here: it only suggests an item and a median.
// Tested in takeoff-import.test.mjs (made-up files only).
import { createHash } from "node:crypto";
import { parseNumber } from "./csv-read";
import { grid, type CellValue, type SheetRows } from "./xlsx-read";
import { BASES, LINE_ID, NOTE_KINDS, packageOfDiv, type Basis, type Line, type Note } from "./model";

// ---------------------------------------------------------------- small helpers
export const MAX_LINES = 3000;                         // = takeoff_import (0051)
const UNIT_OK = /^[A-Za-z0-9$][A-Za-z0-9/.%$-]{0,11}$/; // = private.cost_unit_ok
const CSI_RE = /^[0-9]{2} [0-9]{2} [0-9]{2}$/;
const clip = (s: unknown, n: number) => { const t = s == null ? "" : String(s).replace(/\s+/g, " ").trim(); return t ? t.slice(0, n) : null; };
const txt = (v: CellValue) => (v == null ? "" : typeof v === "string" ? v.trim() : String(v));
export const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9#%/]+/g, " ").replace(/\s+/g, " ").trim();
const money2 = (n: number) => "$" + n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 4 });

// private.no_c3 (0021), rule for rule (same as scripts/costbook-import.mjs): the database refuses card / bank / tax-ID shapes
const WB = "(?<![A-Za-z0-9_])", WE = "(?![A-Za-z0-9_])";
const C3_RULES = [
  new RegExp(`${WB}[0-9]{3}-[0-9]{2}-[0-9]{4}${WE}`), new RegExp(`${WB}[0-9]{2}-[0-9]{7}${WE}`),
  new RegExp(`${WB}[0-9](?:[ -]?[0-9]){12,18}${WE}`),
  new RegExp(`${WB}(?:routing|rtn|aba|transit|account(?:\\s*(?:no|num|number|#))?|acct|a/c|dda|iban|swift|bic|beneficiary|ssn|social security|ein|tin|tax ?id|taxpayer|federal tax|fein|wire to|ach to|ach)(?![a-z])(?:(?!${WB}(?:invoice|inv|po|ref|order|job|check|ck)${WE})[^0-9]){0,60}[0-9][0-9 .-]{3,34}[0-9]`, "i"),
  new RegExp(`${WB}[A-Z]{2}[0-9]{2}(?: ?[A-Z0-9]{4}){3,7}`),
];
const isRouting = (d: string) => {
  const p = Number(d.slice(0, 2)); if (!((p >= 0 && p <= 12) || (p >= 21 && p <= 32) || (p >= 61 && p <= 72) || p === 80)) return false;
  const n = [...d].map(Number); return (3 * (n[0] + n[3] + n[6]) + 7 * (n[1] + n[4] + n[7]) + (n[2] + n[5] + n[8])) % 10 === 0;
};
export function noC3(t: unknown) {
  if (t == null) return true;
  const s = String(t);
  if (C3_RULES.some((r) => r.test(s))) return false;
  for (const m of s.matchAll(new RegExp(`${WB}([0-9]{9})${WE}`, "g"))) if (isRouting(m[1])) return false;
  return true;
}
/** Text the database will take: long spaced product codes ("630 2863 300341") get "/" between their groups (as the
 *  Appel import did); anything still card / bank / tax-ID shaped is left out (null) and counted by the caller. */
export function c3Safe(s: string | null): string | null {
  if (s == null || noC3(s)) return s;
  const fixed = s.replace(/(?<![A-Za-z0-9_])[0-9](?:[ -]?[0-9]){12,18}(?![A-Za-z0-9_])/g, (m) => m.replace(/[ -]+/g, "/"));
  return noC3(fixed) ? fixed : null;
}

/** A unit as the database stores it ("ea" → EA, "LIN FT" → LF, "M BF" → MBF), or null. */
export function normUnit(v: CellValue): string | null {
  let s = txt(v).toUpperCase().replace(/\.$/, "").replace(/\s+/g, "");
  if (!s) return null;
  const alias: Record<string, string> = { EACH: "EA", PC: "EA", PCS: "EA", PIECE: "EA", PIECES: "EA", LINFT: "LF", LFT: "LF", LINEALFT: "LF", FT: "LF",
    SQFT: "SF", SQ: "SQ", SQUARE: "SQ", SQYD: "SY", CUYD: "CY", MBDFT: "MBF", "M/BF": "MBF", "M/SF": "MSF", BOX: "BX", BOXES: "BX", ROLL: "RL", ROLLS: "RL",
    BAG: "BG", BAGS: "BG", SHEET: "SHT", SHEETS: "SHT", LOT: "LS", LUMPSUM: "LS", HOUR: "HR", HOURS: "HR", HRS: "HR", GAL: "GAL", GALLON: "GAL", TONS: "TON" };
  s = alias[s] ?? s;
  return UNIT_OK.test(s) ? s : null;
}
/** A CSI code from a cell: "06 11 00", "061100", "06-11-00", "06.11", "6" → "06 11 00" / "06 00 00"; else null. */
export function normCsi(v: CellValue): string | null {
  const s = txt(v);
  let m = /^(\d{2})[ .-]?(\d{2})[ .-]?(\d{2})$/.exec(s);
  if (m) return `${m[1]} ${m[2]} ${m[3]}`;
  m = /^(?:div(?:ision)?\.?\s*)?(\d{1,2})(?:[ .-](\d{2}))?$/i.exec(s);
  if (m && Number(m[1]) <= 49) return `${m[1].padStart(2, "0")} ${m[2] ?? "00"} 00`;
  return null;
}
/** A date from a cell: 2026-11-02 · 11/2/2026 · 11/2/26 · Nov 2, 2026 · 2 November 2026 → YYYY-MM-DD, else null. */
export function parseDate(v: CellValue): string | null {
  const s = txt(v);
  let m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = /^(\d{1,2})[/-](\d{1,2})[/-](\d{2}|\d{4})$/.exec(s);
  if (m) { const y = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]); return ok(y, Number(m[1]), Number(m[2])); }
  const MON = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
  m = /^([A-Za-z]{3,9})\.?\s+(\d{1,2}),?\s+(\d{4})$/.exec(s);
  if (m && MON.indexOf(m[1].slice(0, 3).toLowerCase()) >= 0) return ok(Number(m[3]), MON.indexOf(m[1].slice(0, 3).toLowerCase()) + 1, Number(m[2]));
  m = /^(\d{1,2})\s+([A-Za-z]{3,9})\.?,?\s+(\d{4})$/.exec(s);
  if (m && MON.indexOf(m[2].slice(0, 3).toLowerCase()) >= 0) return ok(Number(m[3]), MON.indexOf(m[2].slice(0, 3).toLowerCase()) + 1, Number(m[1]));
  return null;
  function ok(y: number, mo: number, d: number) {
    if (y < 2000 || y > 2100 || mo < 1 || mo > 12 || d < 1 || d > 31) return null;
    const iso = `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    return new Date(iso + "T00:00:00Z").toISOString().slice(0, 10) === iso ? iso : null;
  }
}

// ---------------------------------------------------------------- columns
export const FIELDS = ["description", "code", "qty", "unit", "price", "price_uom", "total", "section", "plan_ref", "list_price", "net_price"] as const;
export type Field = (typeof FIELDS)[number];
const SYN: Record<Field, string[]> = {
  description: ["description", "desc", "item description", "product description", "description of work", "scope", "scope of work", "work item", "item", "material", "product", "line item", "items", "work description"],
  code: ["product code", "sku", "item #", "item no", "item number", "part #", "part no", "part number", "product #", "product no", "code", "item code", "mfr #", "model", "model #", "catalog #"],
  qty: ["qty", "quantity", "qnty", "quan", "count", "takeoff qty", "qty ordered", "ordered", "ship qty", "shipped", "order qty", "qty.", "pcs", "no of units"],
  unit: ["unit", "uom", "u/m", "um", "units", "qty uom", "unit of measure", "u m"],
  price: ["unit price", "unit cost", "price", "price each", "each", "rate", "cost each", "cost", "unit rate", "price/unit", "price / unit", "sell", "sell price", "unit sell"],
  price_uom: ["price uom", "per", "price per", "pricing unit", "price unit", "pricing uom", "price u/m", "price um", "uom price"],
  total: ["total", "extended", "ext", "ext price", "extended price", "amount", "line total", "net amount", "total price", "extension", "ext amount", "extended amount", "total cost", "budget", "estimate", "cost total", "subtotal amount"],
  section: ["section", "csi", "csi code", "division", "div", "category", "phase", "cost code", "trade", "group"],
  plan_ref: ["plan ref", "sheet", "plan sheet", "page", "drawing", "location", "room", "area", "tag", "mark", "plan"],
  list_price: ["list", "list price", "msrp", "retail", "list each", "list unit price"],
  net_price: ["net", "net price", "discounted", "discount price", "your price", "net each", "net unit price", "net unit", "dealer net", "net cost"],
};
const AR_WORDS = ["balance", "open balance", "due date", "days past due", "aging", "invoice #", "invoice no", "inv #", "past due", "amount due", "payment", "credit limit", "statement date", "terms"];

/** Which field a header cell names (exact name first, then a known name at its start), or null. */
export function fieldOf(cell: CellValue): Field | null {
  const s = norm(txt(cell)).replace(/\s*#$/, " #").trim();
  if (!s || s.length > 40) return null;
  for (const f of FIELDS) if (SYN[f].includes(s)) return f;
  for (const f of ["net_price", "list_price", "price_uom", "total", "price", "qty", "code", "description", "unit", "section", "plan_ref"] as Field[]) {
    if (SYN[f].some((w) => w.length >= 3 && (s.startsWith(w + " ") || s.endsWith(" " + w)))) return f;
  }
  return null;
}
export type Mapping = {
  header_row: number;                      // 1-based sheet row of the column names
  cols: Partial<Record<Field, number>>;    // 1-based column of each field
  default_div: string;                     // "06"
  basis: Basis;                            // material for a supplier quote, sub for a sub's quote, allowance for a budget
  vendor: string | null;                   // who the prices are from (for the source string and the cost book's Review)
  label: string | null;                    // "BFS framing package": the source this mapping is remembered for
};
export type HeaderGuess = { row: number; cols: Partial<Record<Field, number>>; names: string[]; score: number };

/** The row (within the first 40) that best looks like column names. */
export function findHeader(sheet: SheetRows): HeaderGuess | null {
  let best: HeaderGuess | null = null;
  for (const row of sheet.rows) {
    if (row.r > 40) break;
    const cols: Partial<Record<Field, number>> = {}; let score = 0;
    row.cells.forEach((v, i) => {
      if (typeof v !== "string") return;
      const f = fieldOf(v);
      if (f && cols[f] == null) { cols[f] = i + 1; score++; }
    });
    // "item" as a lone description column next to a real description column is the item code
    if (cols.description != null && /^item\b/i.test(txt(row.cells[cols.description - 1])) && cols.code == null) {
      const other = row.cells.findIndex((v, i) => i + 1 !== cols.description && typeof v === "string" && /desc/i.test(v));
      if (other >= 0) { cols.code = cols.description; cols.description = other + 1; }
    }
    if (score >= 2 && (!best || score > best.score)) best = { row: row.r, cols, names: row.cells.map((v) => txt(v)), score };
  }
  return best;
}
/** Why a sheet can't be a takeoff (A/R statements, sheets without description and quantity / price), or null. */
export function refuseReason(h: HeaderGuess | null): string | null {
  if (!h) return "No column names were found (description, quantity, unit price or total). Pick the header row by hand or upload the takeoff sheet itself.";
  const ar = h.names.map((n) => norm(n)).filter((n) => AR_WORDS.includes(n)).length;
  if (ar >= 2 && h.cols.qty == null) return "This looks like an account statement (invoices and balances), not a takeoff or a quote. Nothing was imported.";
  if (h.cols.description == null && h.cols.code == null) return "This sheet has no description or item column, so its rows can't become estimate lines.";
  if (h.cols.qty == null && h.cols.total == null && h.cols.price == null && h.cols.net_price == null && h.cols.list_price == null) {
    return "This sheet has no quantity, price or total column, so there's nothing to import.";
  }
  return null;
}
/** Stable signature of a header row (to remember a mapping per source): 16 hex characters. */
export function headerSignature(names: string[]) {
  const key = names.map((n) => norm(n)).filter(Boolean).join("|");
  return createHash("sha256").update(key).digest("hex").slice(0, 16);
}

/** The CSI division a file most likely belongs to (framing lumber 06, windows / doors 08, …); the person can change it. */
export function guessDiv(descriptions: string[]): string {
  const rules: [string, RegExp][] = [
    ["06", /\b(2x\d+|stud|osb|plywood|joist|lvl|glulam|truss|sheathing|hanger|framing|blocking|rafter|header|beam|lumber|psl|ijoist|i-joist|simpson)\b/i],
    ["08", /\b(window|door|slider|casement|awning|skylight|glazing|sash|jamb|patio door|french door|garage door)\b/i],
    ["07", /\b(roof|shingle|underlayment|membrane|insulation|siding|flashing|gutter|soffit|fascia|housewrap|tyvek)\b/i],
    ["09", /\b(drywall|gypsum|tile|paint|flooring|carpet|hardwood|trim|casing|baseboard)\b/i],
    ["03", /\b(concrete|rebar|footing|slab|foundation|form)\b/i],
    ["22", /\b(plumb|pipe|pex|fixture|faucet|toilet|water heater)\b/i],
    ["26", /\b(electric|wire|outlet|switch|panel|breaker|fixture|lighting)\b/i],
    ["23", /\b(hvac|duct|furnace|boiler|heat pump|radiant)\b/i],
  ];
  const n = new Map<string, number>();
  for (const d of descriptions) for (const [div, re] of rules) if (re.test(d)) n.set(div, (n.get(div) ?? 0) + 1);
  return [...n.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "01";
}

/** The mapping to show first: the remembered one for this header (if any), else the guess from the column names. */
export function guessMapping(sheet: SheetRows, fileName: string): { mapping: Mapping; header: HeaderGuess | null; refuse: string | null } {
  const h = findHeader(sheet), refuse = refuseReason(h);
  const descs = h ? sheet.rows.filter((r) => r.r > h.row).slice(0, 200).map((r) => txt(r.cells[(h.cols.description ?? h.cols.code ?? 1) - 1])) : [];
  const lumpSum = !!h && h.cols.qty == null;
  return {
    header: h, refuse,
    mapping: { header_row: h?.row ?? 1, cols: h?.cols ?? {}, default_div: guessDiv(descs), basis: lumpSum ? "allowance" : "material",
      vendor: null, label: clip(fileName.replace(/\.[a-z0-9]+$/i, ""), 120) },
  };
}

/** Quote number, quote date and expiry from the rows above the column names (and the first 30 rows). */
export function quoteFacts(sheet: SheetRows, headerRow: number) {
  const out: { quote_no: string | null; quote_date: string | null; expires: string | null } = { quote_no: null, quote_date: null, expires: null };
  for (const row of sheet.rows) {
    const above = row.r < headerRow;   // below the column names only "valid until …" footers are read
    row.cells.forEach((v, i) => {
      const s = txt(v); if (!s) return;
      const next = () => { for (let j = i + 1; j < row.cells.length; j++) if (row.cells[j] != null && txt(row.cells[j])) return row.cells[j]; return null; };
      const after = (re: RegExp) => { const m = re.exec(s); return m ? (m[1]?.trim() || null) : undefined; };
      let x = after(/^(?:quote|quotation|estimate|proposal|bid)\s*(?:#|no\.?|number)?\s*[:#]?\s*([A-Z0-9][A-Z0-9-]{2,24})?\s*$/i);
      if (above && x !== undefined && !out.quote_no) { const val = x ?? txt(next()); if (/^[A-Z0-9][A-Z0-9-]{2,24}$/i.test(val) && /\d/.test(val)) out.quote_no = val; }
      x = after(/^(?:quote date|quote dated|date|dated|order date|bid date)\s*[:]?\s*(.*)$/i);
      if (above && x !== undefined && !out.quote_date) out.quote_date = parseDate(x ?? next()) ?? (x ? null : parseDate(next()));
      x = after(/^(?:expires?|expiration(?: date)?|exp\.? date|valid (?:until|through|thru)|good (?:until|through|thru)|quote expires)\s*(?:on)?\s*[:]?\s*(.*)$/i);
      if (x !== undefined && !out.expires) out.expires = parseDate(x ?? next()) ?? (x ? null : parseDate(next()));
    });
  }
  return out;
}

// ---------------------------------------------------------------- the cost book (suggestion only)
export type BookRate = { id: string; i: string; u: string; n: number; md: number; la: number };
const words = (s: string) => new Set(norm(s).split(" ").filter((w) => w.length >= 2 && !["of", "and", "the", "for", "with", "per", "ea", "lf"].includes(w)));
export type BookIndex = { byUnit: Map<string, { r: BookRate; w: Set<string> }[]> };
export function indexBook(rates: BookRate[]): BookIndex {
  const byUnit = new Map<string, { r: BookRate; w: Set<string> }[]>();
  for (const r of rates) { const u = String(r.u).toUpperCase(); if (!byUnit.has(u)) byUnit.set(u, []); byUnit.get(u)!.push({ r, w: words(r.i) }); }
  return { byUnit };
}
/** The cost-book item with the same unit whose name words are (nearly) all in the description; null when none is close. */
export function matchBook(ix: BookIndex, description: string, unit: string | null): BookRate | null {
  if (!unit) return null;
  const list = ix.byUnit.get(unit.toUpperCase()); if (!list) return null;
  const dw = words(description); if (!dw.size) return null;
  let best: { r: BookRate; s: number } | null = null;
  for (const { r, w } of list) {
    if (!w.size) continue;
    let hit = 0; for (const x of w) if (dw.has(x)) hit++;
    const s = hit / w.size;
    if (s < 0.75 || hit < Math.min(2, w.size)) continue;
    if (!best || s > best.s || (s === best.s && r.n > best.r.n)) best = { r, s };
  }
  return best?.r ?? null;
}

// ---------------------------------------------------------------- building the estimate
export type ImportLine = Omit<Line, "id" | "total_cents" | "ask_sub" | "ask_sub_trade" | "ask_sub_question" | "observation_ids">;
export type Skipped = { row: number; sheet: string; why: string; text: string };
export type Observation = {
  item_id: string | null; description: string; qty: number | null; unit_raw: string | null; unit: string | null; unit_cost: number;
  line_total: number | null; observed_on: string; vendor: string | null; source_ref: string; line_no: number; line_hash: string; confidence: "low" | "medium"; match_note: string;
};
export type ImportResult = {
  lines: ImportLine[]; notes: Omit<Note, "id">[]; skipped: Skipped[]; observations: Observation[];
  facts: { format: string; quote_no: string | null; quote_date: string | null; expires: string | null; expired: boolean; rows: number; imported: number;
    skipped: number; flagged: number; needs_input: number; priced: number; c3_dropped: number };
  quantityOnly: boolean;
};
export type Ctx = { fileId: string; fileName: string; sheet: string; today: string; book?: BookIndex | null };

/** Next Line ID per package (P05-001 …), from the division. */
function lineIds() {
  const n = new Map<string, number>();
  return (div: string) => { const p = packageOfDiv(div); const k = (n.get(p) ?? 0) + 1; n.set(p, k); return `${p}-${String(k).padStart(3, "0")}`; };
}
const SUBTOTAL = /^\s*(sub-?\s*total|total|grand\s+total|totals|order\s+total|quote\s+total|net\s+total|page\s+total)\b|\btotal\s*:?\s*$/i;
const TAXROW = /^\s*(sales\s+tax|tax|use\s+tax)\b/i;
const OWNER_PAID = /\b(paid\s+by\s+owner|by\s+owner|owner\s+paid|owner[- ]furnished|n\.?i\.?c\.?|not\s+in\s+contract)\b/i;
const NEEDS = /^\s*(as\s+billed|tbd|t\.b\.d\.?|to\s+be\s+determined|pending|allowance\s+tbd|cost\s*\+|time\s+and\s+materials?|t\s*&\s*m)\s*$/i;
const INCLUDED = /^\s*(incl\.?|included|in\s+base|n\/c|no\s+charge)\s*$/i;

/** Lines from a mapped sheet (supplier / sub / window quote, budget estimate). The rows are read from the stored file. */
export function buildImport(sheet: SheetRows, m: Mapping, ctx: Ctx): ImportResult {
  const nextId = lineIds();
  const lines: ImportLine[] = [], notes: Omit<Note, "id">[] = [], skipped: Skipped[] = [], observations: Observation[] = [];
  const q = quoteFacts(sheet, m.header_row);
  const expired = !!q.expires && q.expires < ctx.today;
  const col = (f: Field) => m.cols[f];
  const cellOf = (row: CellValue[], f: Field) => { const c = col(f); return c ? row[c - 1] ?? null : null; };
  const lumpSum = col("qty") == null;
  const div = /^[0-9]{2}$/.test(m.default_div) ? m.default_div : "01";
  const basis: Basis = BASES.includes(m.basis) ? m.basis : "material";
  const label = q.quote_no ? `Quote ${q.quote_no}` : null;
  const vendor = clip(m.vendor, 120) ?? clip(ctx.fileName.replace(/\.[a-z0-9]+$/i, ""), 120);
  const month = (q.quote_date ?? ctx.today).slice(0, 7);
  let category: string | null = null, rows = 0, c3 = 0, sort = 0;
  const safe = (s: string | null, n: number) => { const v = c3Safe(clip(s, n)); if (s && v == null) c3++; return v; };
  for (const row of sheet.rows) {
    if (row.r <= m.header_row) continue;
    const cells = row.cells;
    if (!cells.some((v) => v != null && txt(v) !== "")) continue;
    rows++;
    const where = `${ctx.sheet} row ${row.r}`;
    const descRaw = txt(cellOf(cells, "description")) || txt(cellOf(cells, "code"));
    const code = col("code") && col("description") ? txt(cellOf(cells, "code")) : "";
    const qtyN = parseNumber(cellOf(cells, "qty")), totalCell = cellOf(cells, "total"), totalN = parseNumber(totalCell);
    const netN = parseNumber(cellOf(cells, "net_price")), listN = parseNumber(cellOf(cells, "list_price")), priceN0 = parseNumber(cellOf(cells, "price"));
    const priceN = netN ?? priceN0 ?? listN, isList = netN == null && priceN0 == null && listN != null;
    const rowText = cells.map(txt).filter(Boolean).join(" · ").slice(0, 160);
    const sectionCell = txt(cellOf(cells, "section"));
    if (!descRaw) {
      if (totalN != null || priceN != null) skipped.push({ row: row.r, sheet: ctx.sheet, why: "no description", text: rowText });
      continue;
    }
    // subtotal / total / tax rows: skipped and listed (tax is set on the estimate, from the BFS / Ace invoices)
    if (SUBTOTAL.test(descRaw) && qtyN == null) { skipped.push({ row: row.r, sheet: ctx.sheet, why: "subtotal", text: rowText }); continue; }
    if (TAXROW.test(descRaw) && qtyN == null) { skipped.push({ row: row.r, sheet: ctx.sheet, why: "tax", text: rowText }); continue; }
    const totalText = typeof totalCell === "string" && totalN == null ? totalCell.trim() : "";
    // a section header: text only, no numbers anywhere in the row
    if (qtyN == null && totalN == null && priceN == null && !totalText && !cells.some((v, i) => typeof v === "number" && i + 1 !== col("code") && i + 1 !== col("section"))) {
      category = clip(descRaw, 80); continue;
    }
    // budget estimate words in the amount column
    if (totalText && OWNER_PAID.test(totalText)) {
      notes.push({ kind: "exclusion", pkg: "ALL", label: null, body: safe(`${descRaw} — ${totalText} (${where})`, 2000) ?? "Paid by owner", detail: null, low_cents: null, high_cents: null, line_ids: [], extra: { src: { file: ctx.fileId, sheet: ctx.sheet, row: row.r } }, sort: notes.length });
      continue;
    }
    if (totalText && INCLUDED.test(totalText)) { skipped.push({ row: row.r, sheet: ctx.sheet, why: "included", text: rowText }); continue; }
    if ((qtyN != null && qtyN < 0) || (priceN != null && priceN < 0) || (totalN != null && totalN < 0)) {
      skipped.push({ row: row.r, sheet: ctx.sheet, why: "credit", text: rowText }); continue;
    }
    if (lines.length >= MAX_LINES) { skipped.push({ row: row.r, sheet: ctx.sheet, why: "limit", text: rowText }); continue; }
    const unit = normUnit(cellOf(cells, "unit")) ?? (lumpSum ? "LS" : null);
    const puom = normUnit(cellOf(cells, "price_uom"));
    const csi = normCsi(cellOf(cells, "section")) ?? `${div} 00 00`;
    const flags: string[] = [];
    let qty: number | null = lumpSum ? 1 : qtyN, rate: number | null = null, conf: "high" | "med" | "low" = "med", math: string | null = null;
    const notesOut: string[] = [];
    const fileTotalC = totalN != null ? Math.round(totalN * 100) : null;
    if (lumpSum) {
      // our budget estimate (and any sheet with no quantity column): 1 LS allowance at the file's amount
      if (totalN != null || priceN != null) { rate = Math.round((totalN ?? priceN!) * 100); math = `1 LS at the file's amount ${money2(totalN ?? priceN!)} (no quantity in the file)`; }
      else { flags.push("needs_input"); notesOut.push(`Needs input: the file says "${totalText || "no amount"}"`); }
      conf = "low";
    } else if (qty == null) {
      if (totalN != null) { qty = 1; rate = fileTotalC; math = `No quantity in the file: 1 LS at the file's line total ${money2(totalN)}`; conf = "low"; flags.push("no_qty"); }
      else { flags.push("needs_input"); conf = "low"; notesOut.push("Needs input: no quantity and no total in the file"); }
    } else if (puom && unit && puom !== unit) {
      // bought in one unit, priced in another (EA vs MBF / MSF): keep the quantity, unit cost = line total ÷ qty
      flags.push("uom");
      if (totalN != null && qty > 0) { rate = Math.round((totalN / qty) * 100); math = `${qty} ${unit}; supplier price ${priceN != null ? money2(priceN) : "—"}/${puom}; line total ${money2(totalN)} ÷ ${qty} ${unit}`; }
      else { rate = null; conf = "low"; flags.push("needs_input"); notesOut.push(`Needs input: priced per ${puom} but bought per ${unit}, and the file has no line total`); }
    } else if (priceN != null) {
      rate = Math.round(priceN * 100);
      math = `${qty} ${unit ?? ""} × ${money2(priceN)}${totalN != null ? ` = ${money2(totalN)} in the file` : ""}`.replace(/\s+/g, " ");
      if (totalN != null && Math.abs(qty * priceN - totalN) > Math.max(0.011, Math.abs(totalN) * 0.005)) {
        // the file's arithmetic doesn't hold: keep the FILE's total, flag it
        flags.push("total_mismatch"); conf = "low";
        rate = qty > 0 ? Math.round((totalN / qty) * 100) : null;
        math = `File: ${qty} ${unit ?? ""} × ${money2(priceN)} = ${money2(qty * priceN)}, but its line total is ${money2(totalN)}; the file's total is kept (unit cost = total ÷ qty)`.replace(/\s+/g, " ");
        if (rate == null) { flags.push("needs_input"); notesOut.push("Needs input: quantity 0 with a line total"); }
      }
    } else if (totalN != null) {
      rate = qty > 0 ? Math.round((totalN / qty) * 100) : null;
      math = `Line total ${money2(totalN)} ÷ ${qty} ${unit ?? ""}`.replace(/\s+/g, " ");
      if (rate == null) { flags.push("needs_input"); conf = "low"; }
    } else { flags.push("needs_input"); conf = "low"; notesOut.push("Needs input: quantity only, no price in the file"); }
    if (isList && rate != null) { flags.push("list_price"); conf = "low"; notesOut.push("List price (no net / discounted price in the file)"); }
    if (expired && rate != null) flags.push("expired");
    if (!unit && rate != null) { conf = "low"; flags.push("no_unit"); }
    const id = nextId(csi.slice(0, 2));
    if (!LINE_ID.test(id)) { skipped.push({ row: row.r, sheet: ctx.sheet, why: "limit", text: rowText }); continue; }
    const description = safe(code ? `${descRaw} (${code})` : descRaw, 600) ?? safe(descRaw, 600) ?? `Line from ${where}`;
    const planCol = txt(cellOf(cells, "plan_ref"));
    const planRef = clip([label, where, planCol].filter(Boolean).join(" · "), 200);
    let source: string | null = null, src: Line["cost_source"] = lumpSum ? "ALLOWANCE" : "MARKET";
    if (rate != null) {
      const p = isList ? "list price" : netN != null && listN != null ? "net price" : "price";
      source = lumpSum
        ? `ALLOWANCE | budget estimate ${ctx.fileName} | ${where} | ${money2(rate / 100)} (${month})`
        : `MARKET | ${vendor ?? "supplier"} | ${label ?? ctx.fileName} | ${p} ${money2((priceN ?? rate / 100))}/${puom ?? unit ?? "unit"} (${month})${expired ? " | quote expired " + q.expires : ""}`;
    }
    const trace: Record<string, unknown> = { src: { file: ctx.fileId, name: clip(ctx.fileName, 120), sheet: ctx.sheet, row: row.r } };
    if (code) trace.code = clip(code, 60);
    if (fileTotalC != null) trace.file_total_cents = fileTotalC;
    if (priceN != null) trace.supplier_price = priceN;
    if (puom) trace.supplier_uom = puom;
    // cost book suggestion: never changes this line's price; DB INVOICE only when the file's price IS the book's price
    if (ctx.book && unit && !lumpSum) {
      const hit = matchBook(ctx.book, descRaw, unit);
      if (hit) {
        const diff = rate != null && hit.md > 0 ? (rate / 100 - hit.md) / hit.md : null;
        trace.book = { item_id: hit.id, name: clip(hit.i, 120), unit: hit.u, median: hit.md, n: hit.n, diff_pct: diff == null ? null : Math.round(diff * 1000) / 10 };
        if (diff != null && Math.abs(diff) > 0.15) flags.push("book_diff");
        if (rate != null && (rate === Math.round(hit.md * 100) || rate === Math.round(hit.la * 100))) { src = "DB INVOICE"; trace.item_id = hit.id; }
      }
    }
    if (flags.length) trace.flags = flags;
    if (section(sectionCell) && !normCsi(sectionCell)) category = clip(sectionCell, 80);
    const line: ImportLine = {
      line_id: id, csi: CSI_RE.test(csi) ? csi : `${div} 00 00`, category: safe(category ?? m.label ?? null, 80), description,
      qty, unit, rate_cents: rate, basis, cost_source: rate == null ? "ALLOWANCE" : src, confidence: conf, plan_ref: safe(planRef, 200),
      takeoff_math: safe(math, 2000), source_note: safe(source, 600), note: safe(notesOut.join(". ") || null, 1000), ref_section: null,
      trace: JSON.parse(JSON.stringify(trace)), removed_reason: null, sort: ++sort * 10,
    };
    if (!noC3(JSON.stringify(line.trace))) {
      // an all-digit id can look like a card number to the database's check: drop the book link first, then everything but src
      const t = { ...line.trace }; delete t.book; delete t.item_id;
      if (line.cost_source === "DB INVOICE") line.cost_source = "MARKET";
      line.trace = noC3(JSON.stringify(t)) ? t : { src: trace.src };
      trace.book = undefined; c3++;
    }
    lines.push(line);
    // the supplier's price goes to the cost book's Review queue (pending; office/admin accept), never straight in
    if (rate != null && unit && !lumpSum && rate > 0) {
      const unitCost = rate / 100;
      observations.push({
        item_id: (trace.book as { item_id?: string } | undefined)?.item_id ?? null, description: description.slice(0, 500), qty, unit_raw: clip(txt(cellOf(cells, "unit")), 40),
        unit, unit_cost: unitCost, line_total: fileTotalC != null ? fileTotalC / 100 : qty != null ? Math.round(qty * rate) / 100 : null,
        observed_on: q.quote_date ?? ctx.today, vendor, source_ref: `upload:${ctx.fileId} ${ctx.sheet} row ${row.r}`.slice(0, 300), line_no: row.r,
        line_hash: createHash("sha256").update(`upload|${ctx.fileId}|${ctx.sheet}|${row.r}|${description}|${rate}`).digest("hex"),
        confidence: conf === "low" ? "low" : "medium", match_note: `From an uploaded ${lumpSum ? "estimate" : "quote"}${label ? " (" + label + ")" : ""}${flags.length ? "; check: " + flags.join(", ") : ""}`.slice(0, 500),
      });
    }
  }
  const flagged = lines.filter((l) => Array.isArray((l.trace as { flags?: unknown }).flags)).length;
  const priced = lines.filter((l) => l.rate_cents != null).length;
  return {
    lines, notes, skipped, observations,
    quantityOnly: lines.length > 0 && priced === 0,
    facts: { format: lumpSum ? "budget" : "sheet", quote_no: q.quote_no, quote_date: q.quote_date, expires: q.expires, expired, rows, imported: lines.length,
      skipped: skipped.length, flagged, needs_input: lines.filter((l) => l.qty == null || l.rate_cents == null).length, priced, c3_dropped: c3 },
  };
  function section(s: string) { return !!s && s.length <= 80; }
}

// ---------------------------------------------------------------- our own workbook (exact round trip)
const KIND_OF_TYPE: Record<string, Note["kind"]> = { "PM NOTE": "pm_note", ASSUMPTION: "assumption", RFI: "rfi", GAP: "rfi", "RFI / GAP": "rfi" };
const DEFAULT_TYPE: Record<string, string> = { assumption: "ASSUMPTION", rfi: "RFI", pm_note: "PM NOTE" };
const TRACE_COLS: Record<number, string> = { 11: "match", 12: "vendor", 13: "db_item", 14: "db_unit", 15: "lo", 16: "md", 17: "hi", 18: "latest", 19: "last", 20: "n", 21: "projects", 22: "db_row", 23: "r2", 24: "r3" };

/** True for a workbook this app exported (Estimate tab with its row-5 headers). */
export function isOwnWorkbook(sheets: SheetRows[]) {
  const e = sheets.find((s) => s.name === "Estimate");
  if (!e) return false;
  const h = e.rows.find((r) => r.r === 5)?.cells ?? [];
  return txt(h[0]) === "Line ID" && txt(h[1]) === "CSI Code" && txt(h[3]) === "Description of Work" && !!sheets.find((s) => s.name === "Cost Trace");
}
export const OWN_TABS = ["Summary", "Estimate", "Cost Trace", "Quantity Takeoff", "REV2 Reconciliation", "Alternates & Risk", "Assumptions & RFIs", "Exclusions", "PM Adjustments", "Plan Index"];

/** Our workbook back into lines, notes and markups: the port of scripts/estimate-extract.py for this app's own format. */
export function parseOwnWorkbook(sheets: SheetRows[], ctx: { fileId: string; fileName: string }) {
  const get = (n: string) => sheets.find((s) => s.name === n);
  const G = (n: string) => { const s = get(n); return s ? grid(s) : []; };
  const at = (g: CellValue[][], r: number, c: number) => g[r - 1]?.[c - 1] ?? null;
  const E = G("Estimate"), T = G("Cost Trace"), Q = G("Quantity Takeoff"), S = G("Summary");
  const num = (v: CellValue) => (typeof v === "number" && Number.isFinite(v) ? v : null);
  const s = (v: CellValue, n: number) => { const x = clip(txt(v), n); return x === "—" ? null : x; };
  const lines: ImportLine[] = [], byId = new Map<string, ImportLine>();
  let sort = 0;
  for (let r = 6; r <= E.length; r++) {
    const id = txt(at(E, r, 1));
    if (!LINE_ID.test(id)) continue;
    const rate = num(at(E, r, 7)), qty = num(at(E, r, 5));
    const basis = txt(at(E, r, 9)), cs = txt(at(E, r, 10)), conf = txt(at(E, r, 11));
    const l: ImportLine = {
      line_id: id, csi: CSI_RE.test(txt(at(E, r, 2))) ? txt(at(E, r, 2)) : `${txt(at(E, r, 2)).slice(0, 2).padStart(2, "0")} 00 00`,
      category: s(at(E, r, 3), 80), description: s(at(E, r, 4), 600) ?? id, qty, unit: normUnit(at(E, r, 6)),
      rate_cents: rate == null ? null : Math.round(rate * 100),
      basis: (BASES as string[]).includes(basis) ? (basis as Basis) : "allowance",
      cost_source: (["DB INVOICE", "DB LEGACY", "BENCHMARK", "MARKET", "ALLOWANCE"].includes(cs) ? cs : "ALLOWANCE") as Line["cost_source"],
      confidence: (["high", "med", "low"].includes(conf) ? conf : "low") as Line["confidence"],
      plan_ref: s(at(E, r, 12), 200), takeoff_math: null, source_note: null, note: null,
      ref_section: num(at(E, r, 15)) != null ? Math.round(num(at(E, r, 15))!) : null,
      trace: { src: { file: ctx.fileId, name: clip(ctx.fileName, 120), sheet: "Estimate", row: r } }, removed_reason: null, sort: ++sort * 10,
    };
    lines.push(l); byId.set(id, l);
  }
  for (let r = 6; r <= T.length; r++) {
    const l = byId.get(txt(at(T, r, 1))); if (!l) continue;
    l.takeoff_math = s(at(T, r, 9), 2000); l.source_note = s(at(T, r, 10), 600); l.note = s(at(T, r, 25), 1000);
    for (const [c, k] of Object.entries(TRACE_COLS)) {
      const v = at(T, r, Number(c));
      if (v == null || v === "" || (k === "match" && v === "—")) continue;
      (l.trace as Record<string, unknown>)[k] = typeof v === "number" ? v : String(v).slice(0, 400);
    }
  }
  for (let r = 6; r <= Q.length; r++) { const l = byId.get(txt(at(Q, r, 1))); if (l && !l.takeoff_math) l.takeoff_math = s(at(Q, r, 7), 2000); }
  // PM Adjustments: removed lines (only the original $ is in the workbook: 1 LS at that amount, the reason kept)
  const P = G("PM Adjustments");
  for (let r = 7; r <= P.length; r++) {
    const id = txt(at(P, r, 1));
    if (!LINE_ID.test(id) || txt(at(P, r, 2)) !== "REMOVED" || byId.has(id)) continue;
    const orig = num(at(P, r, 5)) ?? 0, div = txt(at(P, r, 3)).padStart(2, "0").slice(0, 2);
    const l: ImportLine = { line_id: id, csi: `${/^[0-9]{2}$/.test(div) ? div : "01"} 00 00`, category: null, description: s(at(P, r, 4), 600) ?? id, qty: 1, unit: "LS",
      rate_cents: Math.round(orig * 100), basis: "allowance", cost_source: "ALLOWANCE", confidence: "low", plan_ref: null, takeoff_math: null,
      source_note: `ALLOWANCE | removed in PM review | workbook ${ctx.fileName} PM Adjustments row ${r}`.slice(0, 600),
      note: "Removed in PM review; the workbook keeps only the original $ (stored as 1 LS).", ref_section: null,
      trace: { src: { file: ctx.fileId, name: clip(ctx.fileName, 120), sheet: "PM Adjustments", row: r } }, removed_reason: s(at(P, r, 6), 500) ?? "Removed in PM review", sort: 900000 + r };
    lines.push(l); byId.set(id, l);
  }
  // a priced line must say where its price came from (the database checks it): the workbook row is that source
  for (const l of lines) if (l.rate_cents != null && (!l.source_note || l.source_note.length < 8)) {
    const src = (l.trace as { src: { sheet: string; row: number } }).src;
    l.source_note = `Workbook ${ctx.fileName} | ${src.sheet} row ${src.row}`.slice(0, 600);
  }
  const notes: Omit<Note, "id">[] = [];
  const note = (n: Omit<Partial<Omit<Note, "id">>, "body"> & { kind: Note["kind"]; body: string | null }) => {
    if (!n.body || !NOTE_KINDS.includes(n.kind)) return;
    notes.push({ pkg: null, label: null, detail: null, low_cents: null, high_cents: null, line_ids: [], extra: {}, ...n, body: n.body.slice(0, 2000), sort: notes.length });
  };
  const pkg = (v: CellValue) => { const p = txt(v); return /^(P[0-9]{2}|PM|ALL)$/.test(p) ? p : null; };
  const A = G("Assumptions & RFIs");
  for (let r = 6; r <= A.length; r++) {
    const type = txt(at(A, r, 3)), body = s(at(A, r, 4), 2000), kind = KIND_OF_TYPE[type];
    if (!body || !kind) continue;
    note({ kind, pkg: pkg(at(A, r, 1)), body, extra: DEFAULT_TYPE[kind] === type ? {} : { type } });
  }
  const X = G("Exclusions");
  for (let r = 6; r <= X.length; r++) { const body = s(at(X, r, 3), 2000); if (body) note({ kind: "exclusion", pkg: pkg(at(X, r, 1)) ?? "ALL", body }); }
  const AR = G("Alternates & Risk");
  let r = 7;
  for (; r <= AR.length && at(AR, r, 1) != null; r++) {
    const ids = txt(at(AR, r, 5)).split(",").map((x) => x.trim()).filter((x) => LINE_ID.test(x)).slice(0, 60);
    const direct = num(at(AR, r, 3));
    note({ kind: "alternate", label: clip(txt(at(AR, r, 1)), 40), body: s(at(AR, r, 2), 2000), detail: s(at(AR, r, 7), 2000), line_ids: ids,
      low_cents: ids.length || direct == null ? null : Math.round(direct * 100),
      extra: ids.length ? { lines: ids.map((x) => [x, 1]), sign: direct != null && direct > 0 ? 1 : -1 } : {} });
  }
  const hr = AR.findIndex((row, i) => i + 1 >= r && txt(row?.[0] ?? null) === "#");
  if (hr >= 0) for (let i = hr + 2; i <= AR.length; i++) {
    const body = s(at(AR, i, 2), 2000); if (!body) continue;
    const lo = num(at(AR, i, 3)), hi = num(at(AR, i, 4));
    note({ kind: "risk", label: clip(txt(at(AR, i, 1)), 40), body, detail: s(at(AR, i, 7), 2000), low_cents: lo == null ? null : Math.round(lo * 100), high_cents: hi == null ? null : Math.round(hi * 100),
      extra: { carried: txt(at(AR, i, 5)), owner: txt(at(AR, i, 6)) } });
  }
  const PI = G("Plan Index");
  for (let i = 6; i <= PI.length; i++) {
    const body = s(at(PI, i, 3), 2000); if (!body) continue;
    note({ kind: "plan_sheet", label: clip(txt(at(PI, i, 1)), 40), body, extra: { sheet: txt(at(PI, i, 2)), scope: txt(at(PI, i, 4)) } });
  }
  const R = G("REV2 Reconciliation");
  if (txt(at(R, 5, 1)) === "§") for (let i = 6; i <= R.length; i++) {
    const n = num(at(R, i, 1)); if (n == null) continue;
    note({ kind: "rev2", label: String(n), body: s(at(R, i, 2), 2000), low_cents: num(at(R, i, 3)) == null ? null : Math.round(num(at(R, i, 3))! * 100), detail: s(at(R, i, 7), 2000) });
  }
  // the inputs on Summary K6:K10 (tax, contingency, fee as fractions; livable and gross SF)
  const k = (row: number) => num(at(S, row, 11));
  const markups = {
    tax_rate: k(6) != null && k(6)! >= 0 && k(6)! <= 0.25 ? k(6) : null,
    contingency_pct: k(7) != null ? Math.round(k(7)! * 10000) / 100 : null, fee_pct: k(8) != null ? Math.round(k(8)! * 10000) / 100 : null,
    livable_sf: k(9) || null, gross_sf: k(10) || null,
  };
  let c3 = 0;
  for (const l of lines) for (const f of ["category", "description", "plan_ref", "takeoff_math", "source_note", "note"] as const) {
    const v = l[f]; if (v != null && !noC3(v)) { const fixed = c3Safe(v); if (fixed == null) c3++; (l as Record<string, unknown>)[f] = fixed ?? (f === "description" ? l.line_id : null); }
  }
  for (const l of lines) if (!noC3(JSON.stringify(l.trace))) { l.trace = { src: (l.trace as { src: unknown }).src }; c3++; }
  for (const n of notes) for (const f of ["body", "detail", "label"] as const) { const v = n[f]; if (v != null && !noC3(v)) { const fixed = c3Safe(v); if (fixed == null) c3++; (n as Record<string, unknown>)[f] = fixed ?? (f === "body" ? "(left out: number-like text)" : null); } }
  return { lines: lines.slice(0, MAX_LINES), notes: notes.slice(0, 2000), markups, c3_dropped: c3, truncated: lines.length > MAX_LINES };
}

/** The flagged lines for the banner on the new estimate: line id + the reasons. */
export function flaggedLines(lines: Pick<ImportLine, "line_id" | "trace">[]) {
  return lines.map((l) => ({ id: l.line_id, flags: Array.isArray((l.trace as { flags?: unknown }).flags) ? ((l.trace as { flags: string[] }).flags) : [] })).filter((x) => x.flags.length);
}
