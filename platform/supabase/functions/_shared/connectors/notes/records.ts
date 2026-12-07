// Airtable bases and Google Sheets / Excel tables (spec-connectors §2 row 14: records.read, on request) → the same
// record shape as Notion, so one mapping + proposal flow imports trackers from any of them. Read-only; untrusted text.
import type { NotionRecord, NotionValue } from "./notion.ts";

type Obj = Record<string, unknown>;
const clean = (v: string, max = 2000) => v.replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "").slice(0, max);

function cell(v: unknown): NotionValue {
  if (v == null || v === "") return null;
  if (typeof v === "string") return clean(v);
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v === "boolean") return v;
  if (Array.isArray(v)) {
    const xs = v.map((x) => (typeof x === "string" ? clean(x, 200) : typeof (x as Obj)?.name === "string" ? clean((x as Obj).name as string, 200) : "")).filter(Boolean);
    return xs.length ? xs : null;
  }
  if (typeof (v as Obj).name === "string") return clean((v as Obj).name as string, 200); // collaborator / single select objects
  return null; // attachments, linked-record ids, buttons: not imported automatically
}

/** Airtable list-records item → record. Title = the table's primary field (passed in), never guessed. */
export function normalizeAirtable(r: Obj, baseId: string, tableId: string, primaryField: string): NotionRecord | null {
  const id = typeof r?.id === "string" && /^rec[A-Za-z0-9]{14}$/.test(r.id) ? r.id : null;
  if (!id || !/^app[A-Za-z0-9]{14}$/.test(baseId) || !/^tbl[A-Za-z0-9]{14}$/.test(tableId)) return null;
  const props: Record<string, NotionValue> = {};
  for (const [k, v] of Object.entries((r.fields as Obj) ?? {}).slice(0, 200)) props[clean(k, 100)] = cell(v);
  const t = props[primaryField];
  return { id: `airtable:${id}`, url: `https://airtable.com/${baseId}/${tableId}/${id}`, title: typeof t === "string" && t ? t : "(untitled)",
    lastEdited: typeof r.createdTime === "string" ? r.createdTime : null, props };
}

/** A sheet as rows of cells (Google Sheets values API / Excel usedRange). The first non-empty row is the header. */
export function normalizeSheet(values: unknown[][], sheetUrl: string | null, titleColumn?: string): NotionRecord[] {
  const rows = values.filter((r) => Array.isArray(r) && r.some((c) => c !== "" && c != null)).slice(0, 5001);
  if (rows.length < 2) return [];
  const header = rows[0].map((h, i) => clean(String(h ?? "").trim(), 100) || `Column ${i + 1}`);
  // duplicate headers get a suffix so no column is silently overwritten
  const seen = new Map<string, number>();
  const cols = header.map((h) => { const n = (seen.get(h) ?? 0) + 1; seen.set(h, n); return n > 1 ? `${h} (${n})` : h; });
  const tcol = titleColumn && cols.includes(titleColumn) ? titleColumn : cols[0];
  const safeUrl = sheetUrl && /^https:\/\/(docs\.google\.com\/spreadsheets|[a-z0-9-]+\.sharepoint\.com|onedrive\.live\.com)\//.test(sheetUrl) ? sheetUrl : null;
  return rows.slice(1).map((r, i) => {
    const props: Record<string, NotionValue> = {};
    cols.forEach((c, j) => { const v = r[j]; props[c] = typeof v === "string" && /^[=+\-@]/.test(v) ? clean(v) : cell(v); });
    const t = props[tcol];
    return { id: `row:${i + 2}`, url: safeUrl, title: typeof t === "string" && t ? t : typeof t === "number" ? String(t) : "(untitled)", lastEdited: null, props };
  });
}

/** Text going back OUT to a spreadsheet export (CSV/Excel) must not start a formula (CSV injection). */
export function csvSafe(v: string): string {
  return /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
}
