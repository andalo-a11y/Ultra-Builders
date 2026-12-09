// One page of the Cost Book at a time (speed step 1, owner OK 2026-12-09). The page used to receive the whole book as
// JSON (~4.9 MB for the live ~16,000 prices) and search, filter, sort and page it in the browser. Now the server does
// exactly what that script did (same filters, same sort rules, same 60 rows a page) and sends one page of rows plus the
// division counts (src/app/hub/costbook/rows, src/hub/costbook.ts). Pure (tested in book-query.test.mjs).
import type { Book } from "./book";

export const PAGE = 60;
export const QUERY_TABS = ["rates", "items", "vendors"] as const;
export type QueryTab = (typeof QUERY_TABS)[number];
export type BookQuery = {
  tab: QueryTab; div: string; q: string; page: number; sort: { k: string; dir: "asc" | "desc" } | null;
  f: { quotes: string; minObs: string; show: string; src: string; doc: string };
};
export type RateRow = { id: string; d: string; c: string; i: string; u: string; n: number; lo: number; md: number; hi: number; la: number; dt: string;
  q: boolean; tr: number | null; y: [number, number][]; up: number | null; dup: number; rv: boolean; vs: string };
export type LineRow = { dt: string; i: string; v: string; doc: string; q: number | null; u: string; up: number | null; lt: number | null; tx: number | null;
  d: string; c: string; p: string; nt: string; id: string; own: 0 | 1 };
export type VendorRow = { v: string; n: number; amt: number; c: string[]; d: string; pn: string[]; f: string; l: string; own: boolean };
export type QueryResult = { tab: QueryTab; total: number; page: number; pages: number; rows: (RateRow | LineRow | VendorRow)[]; divs: Record<string, number>; all: number; docs?: string[] };

// each tab's default sort (the page's defaults)
const DEF: Record<QueryTab, { k: string; dir: "asc" | "desc" }> = { rates: { k: "n", dir: "desc" }, items: { k: "dt", dir: "desc" }, vendors: { k: "n", dir: "desc" } };
const SORTABLE: Record<QueryTab, string[]> = {
  rates: ["d", "i", "u", "n", "lo", "md", "hi", "la", "tr", "up"], items: ["dt", "i", "v", "doc", "q", "u", "up", "lt", "tx"], vendors: ["d", "v", "n", "amt", "f"],
};

type Indexed = { rates: (RateRow & { s: string })[]; lines: (LineRow & { s: string })[]; vendors: (VendorRow & { s: string })[]; docs: string[] };
const INDEX = new WeakMap<Book, Indexed>();
/** The rows in the shapes the page draws, each with its search text (built once per book). */
function indexed(b: Book): Indexed {
  let x = INDEX.get(b);
  if (x) return x;
  const V = b.V, P = b.P;
  const rates = b.rates.map((r) => ({
    id: r.id, d: r.d, c: r.c, i: r.i, u: r.u, n: r.n, lo: r.lo, md: r.md, hi: r.hi, la: r.la, dt: r.dt, q: r.q, tr: r.tr, y: r.y, up: r.up, dup: r.dup, rv: r.rv,
    vs: r.v.slice(0, 3).map((k) => V[k]).join(", ") + (r.v.length > 3 ? " +" + (r.v.length - 3) : ""),
    s: (r.i + " " + r.c + " " + r.u + " " + r.v.map((k) => V[k]).join(" ") + " " + r.p.map((k) => P[k]).join(" ")).toLowerCase(),
  }));
  const lines = b.lines.map((l) => {
    const o: LineRow = { dt: l[0], i: l[1], v: V[l[2]], doc: l[3], q: l[4], u: l[5], up: l[6], lt: l[7], tx: l[8], d: l[9], c: l[10], p: P[l[11]], nt: l[12], id: l[13], own: l[14] };
    return { ...o, s: (o.i + " " + o.v + " " + o.p + " " + o.c + " " + o.nt).toLowerCase() };
  });
  const vendors = b.vendors.map((r) => { const pn = r.p.map((k) => P[k]); return { v: r.v, n: r.n, amt: r.amt, c: r.c, d: r.d, pn, f: r.f, l: r.l, own: r.own, s: (r.v + " " + r.c.join(" ") + " " + pn.join(" ")).toLowerCase() }; });
  const docs = [...new Set(lines.map((r) => r.doc))].sort();
  x = { rates, lines, vendors, docs };
  INDEX.set(b, x);
  return x;
}

/** The page's own sort: empty values last whatever the direction, text by localeCompare, numbers by value. */
function sortRows<T extends Record<string, unknown>>(rows: T[], s: { k: string; dir: "asc" | "desc" }) {
  const dir = s.dir === "asc" ? 1 : -1;
  return rows.slice().sort((a, b) => {
    const x = a[s.k] as unknown, y = b[s.k] as unknown;
    if (x == null || x === "") return 1;
    if (y == null || y === "") return -1;
    if (typeof x === "string") return x.localeCompare(String(y)) * dir;
    return ((x as number) - (y as number)) * dir;
  });
}

export function queryBook(b: Book, qy: BookQuery): QueryResult {
  const x = indexed(b);
  const terms = qy.q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const matchQ = (r: { s: string }) => terms.every((t) => r.s.includes(t));
  const matchD = (r: { d: string }) => qy.div === "all" || r.d === qy.div;
  const f = qy.f;
  let all: { d: string; s: string }[], rows: Record<string, unknown>[];
  if (qy.tab === "rates") {
    all = x.rates;
    rows = x.rates.filter((r) => matchD(r) && matchQ(r) && (f.quotes === "all" || !r.q) && r.n >= +f.minObs &&
      (f.show === "all" || (f.show === "up" && r.tr != null && r.tr > 0.005) || (f.show === "down" && r.tr != null && r.tr < -0.005) || (f.show === "dups" && r.dup > 0) || (f.show === "review" && r.rv)));
  } else if (qy.tab === "items") {
    all = x.lines;
    rows = x.lines.filter((r) => matchD(r) && matchQ(r) && (f.src === "all" || (f.src === "L") === (r.doc === "legacy")) && (f.doc === "all" || r.doc === f.doc));
  } else {
    all = x.vendors;
    rows = x.vendors.filter((r) => matchD(r) && matchQ(r));
  }
  const s = qy.sort && SORTABLE[qy.tab].includes(qy.sort.k) ? qy.sort : DEF[qy.tab];
  rows = sortRows(rows, s);
  const pages = Math.max(1, Math.ceil(rows.length / PAGE));
  const page = Math.min(Math.max(0, Math.floor(qy.page) || 0), pages - 1);
  const divs: Record<string, number> = {};
  for (const r of all) if (r.d) divs[r.d] = (divs[r.d] ?? 0) + 1;
  const out = rows.slice(page * PAGE, (page + 1) * PAGE).map((r) => { const { s: _s, ...rest } = r as Record<string, unknown> & { s: string }; void _s; return rest; });
  return { tab: qy.tab, total: rows.length, page, pages, rows: out as QueryResult["rows"], divs, all: all.length, ...(qy.tab === "items" ? { docs: x.docs } : {}) };
}

/** A query from the address (?tab=&div=&q=&page=&sort=k:dir&fq=&fo=&fw=&fs=&fd=), with the page's defaults. */
export function parseQuery(sp: URLSearchParams): BookQuery {
  const tab = (QUERY_TABS as readonly string[]).includes(sp.get("tab") ?? "") ? (sp.get("tab") as QueryTab) : "rates";
  const [k, dir] = (sp.get("sort") ?? "").split(":");
  const short = (v: string | null, d: string) => (v && v.length <= 40 ? v : d);
  return {
    tab, div: short(sp.get("div"), "all"), q: (sp.get("q") ?? "").slice(0, 200), page: Math.max(0, Math.min(100000, Number(sp.get("page")) || 0)),
    sort: k && (dir === "asc" || dir === "desc") ? { k, dir } : null,
    f: { quotes: short(sp.get("fq"), "all"), minObs: /^\d{1,3}$/.test(sp.get("fo") ?? "") ? sp.get("fo")! : "1", show: short(sp.get("fw"), "all"), src: short(sp.get("fs"), "all"), doc: short(sp.get("fd"), "all") },
  };
}
/** Every tab's row count (the tab labels) and the strip's numbers. */
export const bookCounts = (b: Book) => ({ rates: b.rates.length, items: b.lines.length, vendors: b.vendors.length });
