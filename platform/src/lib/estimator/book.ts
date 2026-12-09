// The whole cost book for the Cost Book page (/hub/costbook, src/hub/costbook.ts) and the estimate's "price from the
// cost book" search, read with the signed-in person's own Supabase client (row-level security: money people only).
//
// Why not the cost_item_rates view: it aggregates every price of the company and checks access (private.can_money) on
// every row it touches, and the page asked it twice (count + page). With the real book (~16,000 prices) that ran past
// the database's 8 s limit for signed-in people on the live site (2026-12-09: every /hub/costbook took 8.5–8.9 s and
// showed "No items match"). Offset paging is no better (the skipped rows are checked too). So the rows are read in
// slices of the id range, in parallel, each touching only its own rows (an index range on the primary key), and the
// low / median / high / latest / trend are worked out here, the way the Master Cost Book artifact does it.
//
// computeBook is pure (tested in book.test.mjs). The result is kept in this server's memory for a minute per company
// (BOOK_TTL_MS) and dropped at once when this server saves a price or item; only someone whose own session just passed
// the money check for that company is ever given it (every money person of a company sees the same rows, by policy).
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Settings } from "./data";

export type BookItem = { id: string; name: string; unit: string; div: string | null; category: string | null; quote_only: boolean; retired: boolean };
export type BookObs = {
  id: string; item_id: string | null; source_kind: string; vendor: string | null; own_crew: boolean; project_label: string | null;
  observed_on: string; description: string; qty: number | null; unit: string | null; unit_cost: number | null; line_total: number | null;
  tax_rate: number | null; match_note: string | null;
};
/** One unit rate (an item with its accepted prices), named like the artifact's D.rates rows. */
export type BookRate = {
  id: string; d: string; c: string; i: string; u: string; n: number; lo: number; md: number; hi: number; la: number; dt: string;
  v: number[]; p: number[]; q: boolean;
  tr: number | null;              // median of the last 12 months vs the 12 before (null: not enough prices)
  y: [number, number][];          // median by year (dated prices), for the price graph
  up: number | null;              // first year's median → latest year's median
  dup: number;                    // other units the same item name is priced in
  rv: boolean;                    // unit needs review (UNK: none on the source line; PCT: a percentage line)
};
/** A priced line (Line Items tab): [date, text, vendor#, kind, qty, unit, unit price, line total, tax, div, category, project#, note, item id, own crew]. */
export type BookLine = [string, string, number, string, number | null, string, number | null, number | null, number | null, string, string, number, string, string, 0 | 1];
export type BookVendor = { v: string; n: number; amt: number; c: string[]; d: string; p: number[]; f: string; l: string; own: boolean };
export type Book = {
  meta: { rows: number; legacy: number; rates: number; labor: number; vendors: number; projects: number; pdfs: number; first: string; last: string; dups: number; review: number };
  V: string[]; P: string[]; rates: BookRate[]; lines: BookLine[]; vendors: BookVendor[];
};

const UNDATED = "2000-01-01";     // legacy rates carry no date (the import stores this day; shown "undated")
const BILLED = new Set(["invoice", "pay_app", "labor_sheet", "credit"]);   // the artifact's "Billed" (quotes and bids excluded)
const QUOTES = new Set(["quote", "budget"]);
export const REVIEW_UNITS = new Set(["UNK", "PCT"]);
const r4 = (n: number) => Math.round(n * 10000) / 10000;
export function median(xs: number[]) {
  if (!xs.length) return NaN;
  const s = [...xs].sort((a, b) => a - b), m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}
const nameKey = (s: string) => s.toLowerCase().replace(/[^a-z0-9/."' -]+/g, " ").trim();

/** The artifact's tables from items + accepted prices (pure). today: YYYY-MM-DD (trend window). */
export function computeBook(items: BookItem[], obs: BookObs[], settings: Pick<Settings, "labor_rates" | "sources">, today: string): Book {
  const V: string[] = [], vi = new Map<string, number>(), P: string[] = [], pi = new Map<string, number>();
  const vix = (s: string | null) => { const k = (s ?? "").trim(); if (!vi.has(k)) { vi.set(k, V.length); V.push(k); } return vi.get(k)!; };
  const pix = (s: string | null) => { const k = (s ?? "").trim(); if (!pi.has(k)) { pi.set(k, P.length); P.push(k); } return pi.get(k)!; };
  vix(""); pix("");
  const byId = new Map(items.map((i) => [i.id, i]));
  const units = new Map<string, Set<string>>();
  for (const i of items) if (!i.retired) { const k = nameKey(i.name); if (!units.has(k)) units.set(k, new Set()); units.get(k)!.add(i.unit); }
  const t = Date.parse(today + "T12:00:00Z"), d365 = 365 * 864e5;
  const since = new Date(t - d365).toISOString().slice(0, 10), prev = new Date(t - 2 * d365).toISOString().slice(0, 10);

  const groups = new Map<string, BookObs[]>();
  const lines: BookLine[] = [];
  let first = "", last = "", legacy = 0;
  for (const o of obs) {
    const it = o.item_id ? byId.get(o.item_id) : undefined;
    if (!it || it.retired || o.unit_cost == null) continue;
    const cost = Number(o.unit_cost);
    if (!Number.isFinite(cost)) continue;
    if (!groups.has(it.id)) groups.set(it.id, []);
    groups.get(it.id)!.push(o);
    if (o.source_kind === "legacy") legacy++;
    const dated = o.observed_on > UNDATED;
    if (dated) { if (!first || o.observed_on < first) first = o.observed_on; if (o.observed_on > last) last = o.observed_on; }
    lines.push([dated ? o.observed_on : "", o.description || it.name, vix(o.vendor), o.source_kind, o.qty == null ? null : Number(o.qty), o.unit ?? it.unit,
      r4(cost), o.line_total == null ? null : Number(o.line_total), o.tax_rate == null ? null : Number(o.tax_rate), it.div ?? "", it.category ?? "",
      pix(o.project_label), o.match_note ?? "", it.id, o.own_crew ? 1 : 0]);
  }
  lines.sort((a, b) => (b[0] || "").localeCompare(a[0] || "") || a[1].localeCompare(b[1]));

  const rates: BookRate[] = [];
  for (const [id, os] of groups) {
    const it = byId.get(id)!;
    if (it.retired) continue;
    const costs = os.map((o) => Number(o.unit_cost));
    const sorted = [...os].sort((a, b) => b.observed_on.localeCompare(a.observed_on));
    const latest = sorted[0];
    const vc = new Map<number, number>(), pset = new Set<number>(), years = new Map<number, number[]>();
    for (const o of os) {
      if (o.vendor) { const k = vix(o.vendor); vc.set(k, (vc.get(k) ?? 0) + 1); }
      if (o.project_label) pset.add(pix(o.project_label));
      if (o.observed_on > UNDATED) { const y = Number(o.observed_on.slice(0, 4)); if (!years.has(y)) years.set(y, []); years.get(y)!.push(Number(o.unit_cost)); }
    }
    const recent = os.filter((o) => o.observed_on > since).map((o) => Number(o.unit_cost));
    const before = os.filter((o) => o.observed_on <= since && o.observed_on > prev).map((o) => Number(o.unit_cost));
    const mr = median(recent), mb = median(before);
    const y = [...years.entries()].sort((a, b) => a[0] - b[0]).map(([yr, xs]) => [yr, r4(median(xs))] as [number, number]);
    rates.push({
      id, d: it.div ?? "", c: it.category ?? "", i: it.name, u: it.unit, n: os.length, lo: r4(Math.min(...costs)), md: r4(median(costs)), hi: r4(Math.max(...costs)),
      la: r4(Number(latest.unit_cost)), dt: latest.observed_on > UNDATED ? latest.observed_on : "",
      v: [...vc.entries()].sort((a, b) => b[1] - a[1]).map(([k]) => k), p: [...pset],
      q: it.quote_only || os.every((o) => QUOTES.has(o.source_kind)),
      tr: recent.length && before.length && mb > 0 ? r4((mr - mb) / mb) : null,
      y, up: y.length >= 2 && y[0][1] > 0 ? r4((y[y.length - 1][1] - y[0][1]) / y[0][1]) : null,
      dup: Math.max(0, (units.get(nameKey(it.name))?.size ?? 1) - 1), rv: REVIEW_UNITS.has(it.unit),
    });
  }
  rates.sort((a, b) => b.n - a.n || a.i.localeCompare(b.i));

  const vend = new Map<number, { n: number; amt: number; c: Map<string, number>; d: Map<string, number>; p: Set<number>; f: string; l: string; own: boolean }>();
  for (const l of lines) {
    if (!l[2]) continue;
    let x = vend.get(l[2]);
    if (!x) { x = { n: 0, amt: 0, c: new Map(), d: new Map(), p: new Set(), f: "", l: "", own: false }; vend.set(l[2], x); }
    x.n++;
    if (BILLED.has(l[3]) && l[7] != null) x.amt += l[7];
    if (l[10]) x.c.set(l[10], (x.c.get(l[10]) ?? 0) + 1);
    if (l[9]) x.d.set(l[9], (x.d.get(l[9]) ?? 0) + 1);
    if (l[11]) x.p.add(l[11]);
    if (l[0]) { if (!x.f || l[0] < x.f) x.f = l[0]; if (l[0] > x.l) x.l = l[0]; }
    if (l[14]) x.own = true;
  }
  const top = (m: Map<string, number>) => [...m.entries()].sort((a, b) => b[1] - a[1]).map(([k]) => k);
  const vendors: BookVendor[] = [...vend.entries()].map(([k, x]) => ({ v: V[k], n: x.n, amt: Math.round(x.amt * 100) / 100, c: top(x.c), d: top(x.d)[0] ?? "", p: [...x.p], f: x.f, l: x.l, own: x.own }))
    .sort((a, b) => b.n - a.n);

  const sources = Array.isArray(settings.sources) ? settings.sources : [];
  const dups = sources.reduce((s, x) => s + (typeof x.dup === "number" ? x.dup : 0), 0);
  return {
    meta: { rows: lines.length, legacy, rates: rates.length, labor: Array.isArray(settings.labor_rates) ? settings.labor_rates.length : 0, vendors: vendors.length,
      projects: P.length - 1, pdfs: sources.length, first, last, dups, review: rates.filter((r) => r.rv).length },
    V, P, rates, lines, vendors,
  };
}

// ---------------------------------------------------------------- reading
const MAX = 2n ** 128n, CAP = 1000;   // the API returns at most 1,000 rows per request
const uuidOf = (n: bigint) => { const h = n.toString(16).padStart(32, "0"); return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`; };
/** Every row, read in id-range slices in parallel; a slice that comes back full is split in two and read again. */
export async function sliced<T>(read: (lo: string, hi: string | null) => PromiseLike<{ data: T[] | null; error: unknown }>, parts = 32): Promise<T[]> {
  const one = async (lo: bigint, hi: bigint, depth: number): Promise<T[]> => {
    const { data, error } = await read(uuidOf(lo), hi >= MAX ? null : uuidOf(hi));
    if (error) throw error;
    const rows = data ?? [];
    if (rows.length < CAP) return rows;
    if (depth > 64 || hi - lo < 2n) throw new Error("cost book: too many rows in one slice");
    const mid = lo + (hi - lo) / 2n;
    return [...(await one(lo, mid, depth + 1)), ...(await one(mid, hi, depth + 1))];
  };
  const step = MAX / BigInt(parts);
  const res = await Promise.all(Array.from({ length: parts }, (_, i) => one(step * BigInt(i), i === parts - 1 ? MAX : step * BigInt(i + 1), 0)));
  return res.flat();
}

const ITEM_COLS = "id, name, unit, div, category, quote_only, retired";
const OBS_COLS = "id, item_id, source_kind, vendor, own_crew, project_label, observed_on, description, qty, unit, unit_cost, line_total, tax_rate, match_note";
export async function readBook(sb: SupabaseClient, cid: string) {
  const [items, obs] = await Promise.all([
    sliced<BookItem>((lo, hi) => { let q = sb.from("cost_items").select(ITEM_COLS).eq("company_id", cid).gte("id", lo); if (hi) q = q.lt("id", hi); return q.range(0, CAP - 1); }),
    sliced<BookObs>((lo, hi) => { let q = sb.from("cost_observations").select(OBS_COLS).eq("company_id", cid).eq("status", "accepted").gte("id", lo); if (hi) q = q.lt("id", hi); return q.range(0, CAP - 1); }),
  ]);
  return { items, obs };
}

export const BOOK_TTL_MS = 60_000;
const cache = new Map<string, { at: number; book: Promise<Book> }>();
/** The company's book, cached a minute in this server per company AND per money switch (the database decides what each
 * person reads: before 0036 field staff without the switch read nothing, and the settings they can read differ), so
 * one person's book is never handed to someone the database would have shown less. */
export function getBook(sb: SupabaseClient, cid: string, settings: Settings, today: string, money: boolean): Promise<Book> {
  const key = `${cid}:${money ? "m" : "s"}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < BOOK_TTL_MS) return hit.book;
  const book = readBook(sb, cid).then(({ items, obs }) => computeBook(items, obs, settings, today));
  cache.set(key, { at: Date.now(), book });
  book.catch(() => cache.delete(key));
  if (cache.size > 50) cache.delete(cache.keys().next().value!);
  return book;
}
/** The cached book when this server built it less than BOOK_TTL_MS ago (same key as getBook), else null: the Cost Book's
 * page-of-rows requests skip reading the estimate settings when the book is already here. Callers check access first. */
export function peekBook(cid: string, money: boolean): Promise<Book> | null {
  const hit = cache.get(`${cid}:${money ? "m" : "s"}`);
  return hit && Date.now() - hit.at < BOOK_TTL_MS ? hit.book : null;
}
/** After this server changes a price, item or the reference tables. */
export function forgetBook(cid: string) { cache.delete(`${cid}:m`); cache.delete(`${cid}:s`); }
