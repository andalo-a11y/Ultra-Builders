// Normalizing names and invoice numbers so the same bill matches across email, accounting and our list.

// Legal-form words that never tell two vendors apart. "Co"/"Company" is kept (normalized to "co"): Ultra pays both
// "Pro Services LLC" and "Pro Services CO LLC", which are different companies (research R39).
const SUFFIX = /\b(llc|l\.l\.c|inc|incorporated|corp|corporation|ltd|pllc|lp|llp)\b\.?/g;

/** "Peak Plumbing, LLC" and "PEAK PLUMBING" → "peak plumbing". */
export function vendorKey(name: string | null | undefined): string {
  return (name ?? "")
    .normalize("NFKD").replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/\bcompany\b/g, "co")
    .replace(SUFFIX, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\b(the)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** "INV #00123", "Invoice 123", "inv-123" → "123"; keeps letters that are part of the number ("A-17B" → "a17b"). */
export function refKey(ref: string | null | undefined): string {
  let s = (ref ?? "").toLowerCase().trim();
  s = s.replace(/^(invoice|inv|bill|pay ?app(lication)?|application|app|draw|no|number|ref)\b[\s.:#-]*/g, "");
  s = s.replace(/^(invoice|inv|no|number)\b[\s.:#-]*/g, "");
  s = s.replace(/[^a-z0-9]/g, "").replace(/^0+(?=\d)/, "");
  return s;
}

/** Same vendor? Equal keys, or linked by a company alias. Partial-name containment is NEVER a match (spec §3.1:
 *  "Pro Services LLC" ≠ "Pro Services CO LLC" ≠ "Service Professionals"); use `vendorAliasSuggestion` to ask instead. */
export function sameVendor(a: string, b: string, aliases?: Map<string, string>): boolean {
  const ka = canonicalVendor(vendorKey(a), aliases), kb = canonicalVendor(vendorKey(b), aliases);
  return !!ka && ka === kb;
}

/** Follow alias links (key → canonical key). Cycles stop after 10 hops. */
export function canonicalVendor(key: string, aliases?: Map<string, string>): string {
  let k = key;
  for (let i = 0; i < 10 && aliases?.has(k); i++) k = aliases.get(k)!;
  return k;
}

/** One name's key is the other's leading words (≥ 5 chars) → worth asking "same company?" — never auto-merged. */
export function vendorAliasSuggestion(a: string, b: string): boolean {
  const ka = vendorKey(a), kb = vendorKey(b);
  if (!ka || !kb || ka === kb) return false;
  const [short, long] = ka.length <= kb.length ? [ka, kb] : [kb, ka];
  return short.length >= 5 && long.startsWith(short + " ");
}

/** ISO date (YYYY-MM-DD) → whole days from a to b. */
/** Whole days from a to b (dates or timestamps). NaN if either isn't a real date — callers must treat NaN as "unknown". */
export function daysBetween(a: string | null | undefined, b: string | null | undefined): number {
  if (!isIsoDate(a) || !isIsoDate(b)) return NaN;
  return Math.round((Date.parse(b!.slice(0, 10) + "T00:00:00Z") - Date.parse(a!.slice(0, 10) + "T00:00:00Z")) / 86_400_000);
}

/** A real calendar date at the start (YYYY-MM-DD…), round-tripped so "2026-02-30" is rejected. */
export function isIsoDate(v: unknown): v is string {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}/.test(v)) return false;
  const d = v.slice(0, 10), t = Date.parse(d + "T00:00:00Z");
  return !Number.isNaN(t) && new Date(t).toISOString().slice(0, 10) === d && d >= "1990-01-01" && d <= "2100-12-31";
}

/** Compare two timestamps as instants (offsets respected). Date-only values count as the start of that UTC day. */
export function instant(v: string | null | undefined): number {
  if (!v) return NaN;
  return Date.parse(/^\d{4}-\d{2}-\d{2}$/.test(v) ? v + "T00:00:00Z" : v);
}
