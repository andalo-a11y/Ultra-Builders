// Notion (read-only import; spec-connectors §2 row 6). The owner shares pages/databases with the integration; we read
// trackers and notes once at first run (and on request) and turn them into PROPOSED items with a link back to the
// Notion page. Ultra rule: never write to Notion — this module has no write path. Text is untrusted (fenced before AI).
type Obj = Record<string, unknown>;
const s = (v: unknown, max = 2000) => (typeof v === "string" ? v.slice(0, max) : null);

export type NotionValue = string | number | boolean | null | string[];
export interface NotionRecord { id: string; url: string | null; title: string; lastEdited: string | null; props: Record<string, NotionValue> }

function plain(rich: unknown): string {
  return Array.isArray(rich) ? rich.map((r) => s((r as Obj)?.plain_text) ?? "").join("").replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "").slice(0, 2000) : "";
}

/** One Notion property → a plain value. Unknown types → null (never guessed). */
export function propValue(p: Obj): NotionValue {
  const t = s(p?.type);
  const v = t ? (p[t] as unknown) : undefined;
  switch (t) {
    case "title": case "rich_text": return plain(v) || null;
    case "number": return typeof v === "number" && Number.isFinite(v) ? v : null;
    case "checkbox": return v === true;
    case "select": case "status": return s((v as Obj | null)?.name, 200);
    case "multi_select": return Array.isArray(v) ? v.map((x) => s((x as Obj)?.name, 200) ?? "").filter(Boolean) : null;
    case "date": { const st = s((v as Obj | null)?.start, 40); return st && /^\d{4}-\d{2}-\d{2}/.test(st) ? st : null; }
    case "url": case "email": case "phone_number": return s(v, 500);
    case "people": return Array.isArray(v) ? v.map((x) => s((x as Obj)?.name, 200) ?? "").filter(Boolean) : null;
    case "created_time": case "last_edited_time": return s(v, 40);
    case "formula": { const f = v as Obj | null; const ft = s(f?.type); return ft ? (propValue({ type: ft, [ft]: f![ft] }) ) : null; }
    default: return null; // relation, rollup, files, unique_id…: not imported automatically
  }
}

export function normalizeNotionPage(page: Obj): NotionRecord | null {
  const id = s(page?.id, 64);
  if (!id || page.object !== "page" || page.archived === true || page.in_trash === true) return null;
  const props: Record<string, NotionValue> = {};
  let title = "";
  for (const [name, p] of Object.entries((page.properties as Obj) ?? {}).slice(0, 100)) {
    const val = propValue(p as Obj);
    props[name.slice(0, 100)] = val;
    if ((p as Obj)?.type === "title" && typeof val === "string") title = val;
  }
  const url = s(page.url, 500);
  return { id, url: url && /^https:\/\/(www\.)?notion\.so\//.test(url) ? url : null, title: title || "(untitled)", lastEdited: s(page.last_edited_time, 40), props };
}

/** Page blocks → plain text (headings, paragraphs, lists, to-dos), capped. Used for "facts with page links". */
export function blocksToText(blocks: Obj[], max = 50_000): string {
  const out: string[] = [];
  let len = 0;
  for (const b of blocks) {
    const t = s(b?.type);
    if (!t) continue;
    const body = (b[t] as Obj) ?? {};
    const text = plain(body.rich_text);
    if (!text) continue;
    const line = t.startsWith("heading") ? `# ${text}` : t === "to_do" ? `[${body.checked === true ? "x" : " "}] ${text}`
      : t.endsWith("list_item") ? `- ${text}` : text;
    if (len + line.length > max) break;
    out.push(line); len += line.length + 1;
  }
  return out.join("\n");
}

// ---------- import mapping (suggested, confirmed by a person once) ----------
export type AppField = "title" | "status" | "due" | "assignee" | "project" | "notes" | "amount" | "done";
const HINTS: [AppField, RegExp][] = [
  ["status", /^(status|stage|state)$/i], ["due", /^(due|due date|deadline|date|needed by)$/i],
  ["assignee", /^(assignee|assigned( to)?|owner|who|responsible)$/i], ["project", /^(project|job|site|address)$/i],
  ["notes", /^(notes?|description|details|comments?)$/i], ["amount", /^(amount|cost|price|total|\$)$/i], ["done", /^(done|complete(d)?|finished)$/i],
];

/** Suggest which Notion column feeds which app field. Each app field used once; ties left unmapped (asked on a card). */
export function suggestMapping(sample: NotionRecord[]): Partial<Record<AppField, string>> {
  const cols = new Map<string, NotionValue[]>();
  for (const r of sample.slice(0, 50)) for (const [k, v] of Object.entries(r.props)) cols.set(k, [...(cols.get(k) ?? []), v]);
  const out: Partial<Record<AppField, string>> = {};
  const titleCol = sample[0] ? Object.keys(sample[0].props).find((k) => sample.every((r) => r.title === r.props[k] || r.props[k] === null)) : undefined;
  if (titleCol) out.title = titleCol;
  for (const [field, re] of HINTS) {
    const hits = [...cols.keys()].filter((k) => re.test(k.trim()) && k !== titleCol);
    if (hits.length === 1) out[field] = hits[0];
  }
  return out;
}

export interface ImportProposal { sourceId: string; sourceUrl: string | null; title: string; status: string | null; due: string | null; assignee: string | null; project: string | null; notes: string | null; done: boolean | null }

export function proposeImport(records: NotionRecord[], map: Partial<Record<AppField, string>>): ImportProposal[] {
  const str = (r: NotionRecord, f: AppField) => { const k = map[f]; const v = k ? r.props[k] : null; return Array.isArray(v) ? v.join(", ") || null : v == null ? null : String(v); };
  return records.map((r) => ({
    sourceId: r.id, sourceUrl: r.url, title: (map.title ? str(r, "title") : null) ?? r.title,
    status: str(r, "status"), due: str(r, "due")?.slice(0, 10) ?? null, assignee: str(r, "assignee"), project: str(r, "project"),
    notes: str(r, "notes"), done: map.done ? r.props[map.done] === true : null,
  }));
}
