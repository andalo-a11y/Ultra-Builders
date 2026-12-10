// Reads an uploaded spreadsheet for "Upload a completed takeoff" (owner OK 2026-12-10; DATA-MAP §8al; migration 0051).
// The server reads the STORED file as the signed-in person (never rows sent by the browser) and gets plain cell values:
//   * .xlsx: the values Excel saved (a formula's cached value; never the formula itself), shared and inline strings,
//     booleans, dates as YYYY-MM-DD (date number formats, 1900 and 1904 date systems);
//   * .csv / .txt: src/lib/estimator/csv-read.ts.
// Hostile files: text that starts with "=" is never kept as a formula (=HYPERLINK("…","label") keeps only its label,
// anything else loses the "="); a zip bomb stops at MAX_UNZIPPED bytes while inflating (counted as it inflates, not
// taken from the zip's own headers, which can lie); at most MAX_SHEETS sheets and MAX_ROWS rows with values per sheet;
// broken XML and old .xls files are refused with a plain reason. Pure (no database, no network); tested in
// xlsx-read.test.mjs.
import JSZip from "jszip";

export type CellValue = string | number | boolean | null;
export type SheetRows = { name: string; rows: { r: number; cells: CellValue[] }[]; maxCol: number };
export type ReadCode = "xls" | "not_xlsx" | "too_big" | "too_many_sheets" | "too_many_rows" | "broken" | "empty";
export class ReadError extends Error {
  code: ReadCode;
  constructor(code: ReadCode, message: string) { super(message); this.code = code; }
}

export const MAX_FILE = 25 * 1024 * 1024;        // the stored file itself
export const MAX_UNZIPPED = 80 * 1024 * 1024;    // all the XML we inflate, together
export const MAX_SHEETS = 50;
export const MAX_ROWS = 20000;                   // rows with at least one value, per sheet
export const MAX_COLS = 200;                     // columns past this are ignored

export const READ_MESSAGES: Record<ReadCode, string> = {
  xls: "This is an old Excel file (.xls). Open it in Excel and use Save as .xlsx or .csv, then upload that.",
  not_xlsx: "That file isn't a spreadsheet we can read. Upload an .xlsx or .csv file.",
  too_big: "That spreadsheet is too big to read here (more than 80 MB unzipped).",
  too_many_sheets: "That workbook has more than 50 sheets. Save the takeoff sheet on its own and upload that.",
  too_many_rows: "A sheet has more than 20,000 rows. Save the takeoff on its own and upload that.",
  broken: "That spreadsheet looks damaged and couldn't be read. Open it in Excel, save it again and upload it.",
  empty: "There's nothing in that spreadsheet to import.",
};
const fail = (code: ReadCode): never => { throw new ReadError(code, READ_MESSAGES[code]); };

/** What the bytes are, from their signature (never from the name the browser gave). */
export function sniff(b: Uint8Array): "xlsx" | "xls" | "pdf" | "jpeg" | "png" | "text" | "other" {
  if (b.length >= 4 && b[0] === 0x50 && b[1] === 0x4b && b[2] === 0x03 && b[3] === 0x04) return "xlsx";
  if (b.length >= 8 && b[0] === 0xd0 && b[1] === 0xcf && b[2] === 0x11 && b[3] === 0xe0) return "xls";
  if (b.length >= 5 && b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46 && b[4] === 0x2d) return "pdf";
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "jpeg";
  if (b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "png";
  // text: no NUL bytes in the first 4 KB
  const n = Math.min(b.length, 4096);
  for (let i = 0; i < n; i++) if (b[i] === 0) return "other";
  return n ? "text" : "other";
}

/** A text cell made safe: =HYPERLINK("url","label") → label; any other leading "=" removed; control characters gone. */
export function safeCellText(s: string): string {
  let v = s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "");
  const t = v.trim();
  if (t.startsWith("=")) {
    const m = /^=+\s*HYPERLINK\(\s*"(?:[^"]|"")*"\s*[,;]\s*"((?:[^"]|"")*)"\s*\)\s*$/i.exec(t);
    if (m) return m[1].replace(/""/g, '"');
    if (/^=+\s*HYPERLINK\(/i.test(t)) return "";
    v = t.replace(/^=+/, "").trim();
  }
  return v;
}

const decodeXml = (s: string) => s.replace(/&(#x[0-9a-fA-F]+|#[0-9]+|amp|lt|gt|quot|apos);/g, (m, e: string) => {
  if (e === "amp") return "&"; if (e === "lt") return "<"; if (e === "gt") return ">"; if (e === "quot") return '"'; if (e === "apos") return "'";
  const cp = e[1] === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
  return Number.isFinite(cp) && cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : "";
});
const attr = (tag: string, name: string) => { const m = new RegExp(`\\s${name}="([^"]*)"`).exec(tag); return m ? decodeXml(m[1]) : null; };
/** The text of <t> runs inside one <si> / <is> (rich text has several; phonetic runs <rPh> are skipped). */
const runsText = (xml: string) => {
  const noPh = xml.replace(/<rPh\b[\s\S]*?<\/rPh>/g, "");
  let out = "";
  for (const m of noPh.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>|<t(?:\s[^>]*)?\/>/g)) out += m[1] ? decodeXml(m[1]) : "";
  return out;
};
export const colIndex = (letters: string) => { let n = 0; for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64); return n; };

// Excel's built-in date / time number formats, and custom formats that show a day, month or year.
const DATE_IDS = new Set([14, 15, 16, 17, 18, 19, 20, 21, 22, 27, 30, 36, 45, 46, 47, 50, 57]);
const isDateFormat = (code: string) => {
  const c = code.replace(/"[^"]*"/g, "").replace(/\\./g, "").replace(/\[[^\]]*\]/g, "");
  return /[dy]/i.test(c) || /m{1,5}/i.test(c) && !/[0#?]/.test(c);
};
/** Excel serial day → YYYY-MM-DD (1900 system with its Feb-29-1900 bug, or the 1904 system). */
export function serialDate(n: number, d1904 = false): string | null {
  if (!Number.isFinite(n) || n < 1 || n > 2958465) return null;
  const days = Math.floor(n) + (d1904 ? 1462 : 0);
  const ms = Date.UTC(1899, 11, 30) + days * 864e5;
  return new Date(ms).toISOString().slice(0, 10);
}

/** Inflate one zip entry, counting bytes as they come out; past the shared budget the read stops (zip bomb). */
function inflate(f: JSZip.JSZipObject, budget: { left: number }): Promise<string> {
  return new Promise((resolve, reject) => {
    const parts: Uint8Array[] = [];
    let stopped = false;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const h = (f as any).internalStream("uint8array");
    h.on("data", (chunk: Uint8Array) => {
      if (stopped) return;
      budget.left -= chunk.length;
      if (budget.left < 0) { stopped = true; h.pause(); reject(new ReadError("too_big", READ_MESSAGES.too_big)); return; }
      parts.push(chunk);
    });
    h.on("error", (e: unknown) => { if (!stopped) { stopped = true; reject(e instanceof ReadError ? e : new ReadError("broken", READ_MESSAGES.broken)); } });
    h.on("end", () => {
      if (stopped) return;
      const total = parts.reduce((s, p) => s + p.length, 0), all = new Uint8Array(total);
      let o = 0; for (const p of parts) { all.set(p, o); o += p.length; }
      try { resolve(new TextDecoder("utf-8", { fatal: false }).decode(all)); } catch { reject(new ReadError("broken", READ_MESSAGES.broken)); }
    });
    h.resume();
  });
}

/** Every sheet of an .xlsx file as rows of plain values (see the top of this file). onlySheets: read just these names. */
export async function readXlsx(bytes: Uint8Array, o: { onlySheets?: string[]; maxUnzipped?: number } = {}): Promise<{ sheets: SheetRows[]; date1904: boolean }> {
  if (bytes.length > MAX_FILE) fail("too_big");
  const kind = sniff(bytes);
  if (kind === "xls") fail("xls");
  if (kind !== "xlsx") fail("not_xlsx");
  let zip: JSZip;
  try { zip = await JSZip.loadAsync(bytes, { checkCRC32: false }); } catch { return fail("broken"); }
  const budget = { left: o.maxUnzipped ?? MAX_UNZIPPED };
  // the zip's own size claims are checked first (cheap), then every inflate is counted anyway
  let declared = 0;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  zip.forEach((_p, f) => { declared += Number((f as any)._data?.uncompressedSize) || 0; });
  if (declared > budget.left) fail("too_big");
  const get = async (path: string) => { const f = zip.file(path.replace(/^\//, "")); return f ? inflate(f, budget) : null; };

  const wb = await get("xl/workbook.xml");
  if (!wb || !/<workbook\b/.test(wb)) fail("not_xlsx");
  const date1904 = /<workbookPr\b[^>]*\bdate1904="(1|true)"/.test(wb!);
  const rels = (await get("xl/_rels/workbook.xml.rels")) ?? "";
  const target = new Map<string, string>();
  for (const m of rels.matchAll(/<Relationship\b[^>]*>/g)) {
    const id = attr(m[0], "Id"), t = attr(m[0], "Target"), type = attr(m[0], "Type") ?? "";
    if (id && t && /\/worksheet$/.test(type)) target.set(id, t.startsWith("/") ? t.slice(1) : "xl/" + t.replace(/^\.\//, ""));
  }
  const list: { name: string; path: string }[] = [];
  for (const m of wb!.matchAll(/<sheet\b[^>]*\/?>/g)) {
    const name = attr(m[0], "name"), rid = attr(m[0], "r:id");
    if (name && rid && target.has(rid)) list.push({ name, path: target.get(rid)! });
  }
  if (!list.length) fail("empty");
  if (list.length > MAX_SHEETS) fail("too_many_sheets");

  // shared strings
  const sstXml = (await get("xl/sharedStrings.xml")) ?? "";
  const sst: string[] = [];
  for (const m of sstXml.matchAll(/<si>([\s\S]*?)<\/si>|<si\/>/g)) sst.push(m[1] ? runsText(m[1]) : "");
  // styles: which cell formats are dates
  const stylesXml = (await get("xl/styles.xml")) ?? "";
  const custom = new Map<number, string>();
  for (const m of stylesXml.matchAll(/<numFmt\b[^>]*\/?>/g)) { const id = Number(attr(m[0], "numFmtId")), code = attr(m[0], "formatCode"); if (Number.isFinite(id) && code) custom.set(id, code); }
  const xfDate: boolean[] = [];
  const cellXfs = /<cellXfs\b[^>]*>([\s\S]*?)<\/cellXfs>/.exec(stylesXml)?.[1] ?? "";
  for (const m of cellXfs.matchAll(/<xf\b[^>]*\/?>/g)) {
    const id = Number(attr(m[0], "numFmtId") ?? 0);
    xfDate.push(DATE_IDS.has(id) || (custom.has(id) && isDateFormat(custom.get(id)!)));
  }

  const want = o.onlySheets ? new Set(o.onlySheets) : null;
  const sheets: SheetRows[] = [];
  for (const s of list) {
    if (want && !want.has(s.name)) continue;
    const xml = await get(s.path);
    if (xml == null) fail("broken");
    sheets.push(parseSheet(s.name, xml!, sst, xfDate, date1904));
  }
  return { sheets, date1904 };
}

function parseSheet(name: string, xml: string, sst: string[], xfDate: boolean[], d1904: boolean): SheetRows {
  if (!/<worksheet\b/.test(xml)) fail("broken");
  const open = xml.indexOf("<sheetData"), selfClosed = /<sheetData\s*\/>/.test(xml);
  const close = xml.indexOf("</sheetData>");
  if (open < 0) fail("broken");
  if (selfClosed && close < 0) return { name, rows: [], maxCol: 0 };
  if (close < open) fail("broken");
  const data = xml.slice(open, close);
  // every <row> must close and every <c> inside it must close (or be self-closed): a cut-off file is refused
  const nRowOpen = (data.match(/<row\b/g) ?? []).length, nRowClose = (data.match(/<\/row>|<row\b[^>]*\/>/g) ?? []).length;
  if (nRowOpen !== nRowClose) fail("broken");
  const rows: { r: number; cells: CellValue[] }[] = [];
  let maxCol = 0, nextRow = 1;
  for (const rm of data.matchAll(/<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g)) {
    const rAttr = /\sr="(\d+)"/.exec(rm[1]);
    const r = rAttr ? Number(rAttr[1]) : nextRow;
    nextRow = r + 1;
    const body = rm[2] ?? "";
    const cells: CellValue[] = [];
    let nextCol = 1, any = false;
    const nOpen = (body.match(/<c\b/g) ?? []).length, nClose = (body.match(/<\/c>|<c\b[^>]*\/>/g) ?? []).length;
    if (nOpen !== nClose) fail("broken");
    for (const cm of body.matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const a = cm[1], inner = cm[2] ?? "";
      const ref = /\sr="([A-Z]{1,3})(\d+)"/.exec(a);
      const c = ref ? colIndex(ref[1]) : nextCol;
      nextCol = c + 1;
      if (c > MAX_COLS) continue;
      const t = /\st="([^"]*)"/.exec(a)?.[1] ?? "n", sIdx = Number(/\ss="(\d+)"/.exec(a)?.[1] ?? 0);
      const vRaw = /<v>([\s\S]*?)<\/v>/.exec(inner)?.[1];
      let v: CellValue = null;
      if (t === "s") { const i = Number(vRaw); v = Number.isInteger(i) && i >= 0 && i < sst.length ? sst[i] : null; }
      else if (t === "inlineStr") v = runsText(/<is>([\s\S]*?)<\/is>/.exec(inner)?.[1] ?? "");
      else if (t === "str") v = vRaw == null ? null : decodeXml(vRaw);
      else if (t === "b") v = vRaw == null ? null : vRaw.trim() === "1";
      else if (t === "e") v = null;                                   // #DIV/0!, #REF! … carry no value
      else if (t === "d") v = vRaw ? decodeXml(vRaw).slice(0, 10) : null;   // ISO date cell
      else if (vRaw != null && vRaw.trim() !== "") {
        const n = Number(vRaw);
        v = Number.isFinite(n) ? (xfDate[sIdx] ? serialDate(n, d1904) ?? n : n) : null;
      }
      if (typeof v === "string") { v = safeCellText(v); if (v === "") v = null; }
      if (v == null) continue;
      while (cells.length < c - 1) cells.push(null);
      cells[c - 1] = v;
      any = true;
      if (c > maxCol) maxCol = c;
    }
    if (!any) continue;
    rows.push({ r, cells });
    if (rows.length > MAX_ROWS) fail("too_many_rows");
  }
  rows.sort((x, y) => x.r - y.r);
  return { name, rows, maxCol };
}

/** A sheet's rows as a dense grid from row 1 (row r at index r-1); empty rows are []. For the small parts we look at. */
export function grid(s: SheetRows, upTo = Infinity): CellValue[][] {
  const out: CellValue[][] = [];
  for (const row of s.rows) {
    if (row.r > upTo) break;
    while (out.length < row.r - 1) out.push([]);
    out[row.r - 1] = row.cells;
  }
  return out;
}
