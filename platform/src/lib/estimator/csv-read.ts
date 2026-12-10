// CSV / text takeoffs for "Upload a completed takeoff" (0051, DATA-MAP §8al). Pure; tested in takeoff-import.test.mjs.
//   * a UTF-8 byte-order mark is dropped; Windows-1252 bytes that aren't valid UTF-8 are read as Latin-1;
//   * the separator is guessed from the first lines: comma, semicolon or tab;
//   * "quoted" fields may hold the separator, line breaks and doubled quotes ("");
//   * every value stays text here; money and numbers are read by parseNumber ($1,234.50, (123) = -123, 1.234,50);
//   * the same caps as spreadsheets (20,000 rows, 200 columns) and the same "=" rule (safeCellText).
import { MAX_COLS, MAX_ROWS, READ_MESSAGES, ReadError, safeCellText, type CellValue, type SheetRows } from "./xlsx-read";

export function decodeText(b: Uint8Array): string {
  let s: string;
  try { s = new TextDecoder("utf-8", { fatal: true }).decode(b); }
  catch { s = new TextDecoder("latin1").decode(b); }
  return s.replace(/^﻿/, "");
}

export function guessSeparator(text: string): "," | ";" | "\t" {
  const head = text.split(/\r?\n/).slice(0, 10).join("\n").replace(/"(?:[^"]|"")*"/g, "");
  const n = (c: string) => head.split(c).length - 1;
  const c = n(","), sc = n(";"), tab = n("\t");
  return tab > c && tab > sc ? "\t" : sc > c ? ";" : ",";
}

export function readCsv(text: string, name = "CSV"): SheetRows & { sep: string } {
  const sep = guessSeparator(text);
  const rows: { r: number; cells: CellValue[] }[] = [];
  let cur: string[] = [], field = "", q = false, r = 1, maxCol = 0, i = 0;
  const pushRow = () => {
    cur.push(field); field = "";
    const cells: CellValue[] = cur.slice(0, MAX_COLS).map((v) => { const t = safeCellText(v).trim(); return t === "" ? null : t; });
    while (cells.length && cells[cells.length - 1] == null) cells.pop();
    if (cells.length) {
      rows.push({ r, cells }); maxCol = Math.max(maxCol, cells.length);
      if (rows.length > MAX_ROWS) throw new ReadError("too_many_rows", READ_MESSAGES.too_many_rows);
    }
    cur = []; r++;
  };
  while (i < text.length) {
    const ch = text[i];
    if (q) {
      if (ch === '"') { if (text[i + 1] === '"') { field += '"'; i += 2; continue; } q = false; i++; continue; }
      field += ch; i++; continue;
    }
    if (ch === '"' && field.trim() === "") { q = true; field = ""; i++; continue; }
    if (ch === sep) { cur.push(field); field = ""; i++; continue; }
    if (ch === "\r") { i++; continue; }
    if (ch === "\n") { pushRow(); i++; continue; }
    field += ch; i++;
  }
  if (field !== "" || cur.length) pushRow();
  if (!rows.length) throw new ReadError("empty", READ_MESSAGES.empty);
  return { name, rows, maxCol, sep };
}

/** A number from a cell: 12 · "1,234.50" · "$1,234.50" · "(123.00)" = -123 · "-5" · "1.234,50" · "12 %" = 12. Else null. */
export function parseNumber(v: CellValue): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v !== "string") return null;
  let s = v.trim();
  if (!s) return null;
  let neg = false;
  if (/^\(.*\)$/.test(s)) { neg = true; s = s.slice(1, -1).trim(); }
  if (/^-/.test(s)) { neg = !neg; s = s.slice(1).trim(); }
  s = s.replace(/^(US)?\$\s*/i, "").replace(/\s*(USD|%)$/i, "").trim();
  if (/^-/.test(s)) { neg = !neg; s = s.slice(1).trim(); }
  if (/^\d{1,3}(\.\d{3})+,\d+$/.test(s) || /^\d+,\d{1,2}$/.test(s)) s = s.replace(/\./g, "").replace(",", ".");   // 1.234,50 / 12,5
  else s = s.replace(/,(?=\d{3}(\D|$))/g, "");
  if (!/^\d*\.?\d+$/.test(s)) return null;
  const n = Number(s);
  return Number.isFinite(n) ? (neg ? -n : n) : null;
}
