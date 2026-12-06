// Saved views (Airtable-style), views plan step 3: which fields show and in what order, filters, sort and grouping.
// Personal views live in the person's own preferences (prefs.views[page]); company views in the saved_views table
// (0012), shown to all staff, saved by owner/admin/office. A view changes what you see, never what you may see:
// the rows come from the database already limited to your access.
// Pure functions (no React), so they're tested on their own (src/lib/views.test.mjs).

export type FieldKind = "text" | "date" | "choice" | "people" | "number";
export interface Field<T> {
  key: string;
  label: string;
  kind: FieldKind;
  value: (row: T) => string | number | null;          // what sort, filter and group use
  choices?: { id: string; label: string }[];           // for kind "choice"
  locked?: boolean;                                    // always shown (e.g. the item title)
  hiddenByDefault?: boolean;
}
export type FilterOp = "is" | "is_not" | "contains" | "empty" | "not_empty" | "before" | "after";
export interface Filter { key: string; op: FilterOp; value?: string }
export interface View {
  id: string;
  name: string;
  hidden: string[];                 // field keys turned off
  order: string[];                  // field keys in the person's order (unlisted fields keep their default place)
  filters: Filter[];                // all must match
  sort: { key: string; dir: "asc" | "desc" } | null;
  group: string | null;             // field key to group rows by
}
export interface PageViews { active: string; views: View[] }

export const LIMITS = { views: 20, filters: 10, name: 40, value: 200 };
export const DEFAULT_ID = "default";
export const blankView = (name = "My view", id = DEFAULT_ID, hidden: string[] = []): View => ({ id, name, hidden, order: [], filters: [], sort: null, group: null });
// a page's starting view: fields marked hiddenByDefault start off
export const defaultView = <T,>(fields: Field<T>[], name = "My view", id = DEFAULT_ID) => blankView(name, id, fields.filter((f) => f.hiddenByDefault).map((f) => f.key));

// Fields in the view's order, minus hidden ones (locked fields always stay).
export function visibleFields<T>(fields: Field<T>[], v: View): Field<T>[] {
  return orderedFields(fields, v).filter((f) => f.locked || !isHidden(f, v));
}
export function isHidden<T>(f: Field<T>, v: View) { return !f.locked && v.hidden.includes(f.key); }
export function orderedFields<T>(fields: Field<T>[], v: View): Field<T>[] {
  const rank = (k: string) => { const i = v.order.indexOf(k); return i < 0 ? v.order.length : i; };
  return fields.map((f, i) => ({ f, i })).sort((a, b) => rank(a.f.key) - rank(b.f.key) || a.i - b.i).map(({ f }) => f);
}

const norm = (x: string | number | null) => (x == null ? "" : String(x)).toLowerCase();
export function matches<T>(row: T, fields: Field<T>[], filters: Filter[]) {
  return filters.every((flt) => {
    const f = fields.find((x) => x.key === flt.key);
    if (!f) return true;                                      // a field that no longer exists doesn't hide rows
    const v = f.value(row), s = norm(v), want = norm(flt.value ?? "");
    switch (flt.op) {
      case "empty": return s === "";
      case "not_empty": return s !== "";
      case "is": return f.kind === "people" ? s.split(",").map((x) => x.trim()).includes(want) : s === want;
      case "is_not": return f.kind === "people" ? !s.split(",").map((x) => x.trim()).includes(want) : s !== want;
      case "contains": return s.includes(want);
      case "before": return s !== "" && s < want;
      case "after": return s !== "" && s > want;
      default: return true;
    }
  });
}

function compare(a: string | number | null, b: string | number | null) {
  if (a == null || a === "") return b == null || b === "" ? 0 : 1;   // blanks last, either direction
  if (b == null || b === "") return -1;
  if (typeof a === "number" && typeof b === "number") return a - b;
  return String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: "base" });
}

export interface Group<T> { key: string; label: string; rows: T[] }
// Filter, sort and group rows for a view. Grouping keeps choice order (e.g. status order), blanks last.
export function applyView<T>(rows: T[], fields: Field<T>[], v: View): Group<T>[] {
  let out = rows.filter((r) => matches(r, fields, v.filters));
  const sf = v.sort && fields.find((f) => f.key === v.sort!.key);
  if (sf) {
    const dir = v.sort!.dir === "desc" ? -1 : 1;
    out = out.map((r, i) => ({ r, i })).sort((a, b) => {
      const x = sf.value(a.r), y = sf.value(b.r);
      const blankA = x == null || x === "", blankB = y == null || y === "";
      if (blankA !== blankB) return blankA ? 1 : -1;
      return dir * compare(x, y) || a.i - b.i;
    }).map(({ r }) => r);
  }
  const gf = v.group ? fields.find((f) => f.key === v.group) : null;
  if (!gf) return [{ key: "", label: "", rows: out }];
  const map = new Map<string, T[]>();
  for (const r of out) { const k = norm(gf.value(r)); map.set(k, [...(map.get(k) ?? []), r]); }
  const label = (k: string) => k === "" ? `No ${gf.label.toLowerCase()}` : gf.choices?.find((c) => c.id.toLowerCase() === k)?.label ?? String(gf.value(map.get(k)![0]));
  const rank = (k: string) => { if (k === "") return 1e9; const i = gf.choices?.findIndex((c) => c.id.toLowerCase() === k) ?? -1; return i < 0 ? 1e6 : i; };
  return [...map.keys()].sort((a, b) => rank(a) - rank(b) || a.localeCompare(b)).map((k) => ({ key: k, label: label(k), rows: map.get(k)! }));
}

// Clean up whatever comes back from storage: unknown keys dropped, sizes capped. Never trust stored prefs blindly.
export function cleanPage<T>(raw: unknown, fields: Field<T>[]): PageViews {
  const str = (x: unknown, max: number) => (typeof x === "string" ? x.slice(0, max) : "");
  const r = (raw && typeof raw === "object" ? raw : {}) as { active?: unknown; views?: unknown };
  const views: View[] = (Array.isArray(r.views) ? r.views : []).slice(0, LIMITS.views).flatMap((x): View[] => {
    if (!x || typeof x !== "object") return [];
    const o = x as Record<string, unknown>;
    const id = str(o.id, 40).replace(/[^a-z0-9_-]/gi, "");
    if (!id || id.startsWith(COMPANY_PREFIX)) return [];
    return [cleanView(o, fields, id, str(o.name, LIMITS.name) || "View")];
  });
  if (!views.some((v) => v.id === DEFAULT_ID)) views.unshift(defaultView(fields));
  // a company view stays active by id; the page falls back to the first view if it's gone
  const active = typeof r.active === "string" && (views.some((v) => v.id === r.active) || isCompanyId(r.active)) ? r.active : views[0].id;
  return { active, views };
}

// One view's settings, cleaned (shared by personal views and company views).
export function cleanView<T>(raw: unknown, fields: Field<T>[], id: string, name: string): View {
  const keys = new Set(fields.map((f) => f.key));
  const str = (x: unknown, max: number) => (typeof x === "string" ? x.slice(0, max) : "");
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const arr = (a: unknown) => (Array.isArray(a) ? a.filter((k): k is string => typeof k === "string" && keys.has(k)) : []);
  const ops: FilterOp[] = ["is", "is_not", "contains", "empty", "not_empty", "before", "after"];
  const filters = (Array.isArray(o.filters) ? o.filters : []).slice(0, LIMITS.filters).flatMap((f): Filter[] => {
    const g = (f ?? {}) as Record<string, unknown>;
    return typeof g.key === "string" && keys.has(g.key) && ops.includes(g.op as FilterOp)
      ? [{ key: g.key, op: g.op as FilterOp, value: str(g.value, LIMITS.value) }] : [];
  });
  const s = o.sort as { key?: unknown; dir?: unknown } | null;
  const sort = s && typeof s.key === "string" && keys.has(s.key) ? { key: s.key, dir: s.dir === "desc" ? "desc" as const : "asc" as const } : null;
  const group = typeof o.group === "string" && keys.has(o.group) ? o.group : null;
  return { id, name, hidden: arr(o.hidden), order: arr(o.order), filters, sort, group };
}

// ----- company views (saved_views table) -----
export const COMPANY_PREFIX = "c-";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isCompanyId = (id: string) => id.startsWith(COMPANY_PREFIX) && UUID.test(id.slice(COMPANY_PREFIX.length));
export const companyRowId = (id: string) => id.slice(COMPANY_PREFIX.length);
export interface CompanyViewRow { id: string; name: string; settings: unknown }
export function companyViews<T>(rows: CompanyViewRow[] | null | undefined, fields: Field<T>[]): View[] {
  return (rows ?? []).filter((r) => r && typeof r.id === "string" && UUID.test(r.id))
    .map((r) => cleanView(r.settings, fields, COMPANY_PREFIX + r.id, String(r.name ?? "").slice(0, LIMITS.name) || "View"));
}
// what's stored for a view (no id or name: those are their own columns / keys)
export const settingsOf = (v: View) => ({ hidden: v.hidden, order: v.order, filters: v.filters, sort: v.sort, group: v.group });
export const sameSettings = (a: View, b: View) => JSON.stringify(settingsOf(a)) === JSON.stringify(settingsOf(b));
