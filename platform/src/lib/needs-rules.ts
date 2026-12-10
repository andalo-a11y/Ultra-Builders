// Needs Your Call: the rules shared by the Hub page (src/hub/needs.ts, through needsLib.toString()), the two-way sync
// (scripts/hub-twoway.mjs) and the daily health check (scripts/hub-health.mjs). Owner 2026-12-10.
//  - isSupplier / supplierText: the material suppliers kept out of Needs Your Call and Needs Attention
//    (04-projects-app/RULES.md §10: Builders FirstSource incl. Montrose Millwork, Timberline Ace, Viking Rentals,
//    England Fence, Bruin Waste, Fuel Express). An invoice with a supplierGroup (the supplier roll-up) is a supplier too.
//  - dismissKey: the TOPIC of an item, so an ignored or closed question is never raised again under a new dated key:
//    `<kind>|<vendor-norm>|<ref>|<amount>` (`sync|<path>` for two-way sync questions; `<kind>|t:<title-norm>` when an
//    item names no vendor and no ref).
//  - ruleHits: an "Ignore everything from this supplier/sender" rule (ops/needs-rules) matches an item.
// needsLib must stay self-contained (no imports, no outside names): the Hub page runs it from its source text.
/* eslint-disable @typescript-eslint/no-explicit-any */
export function needsLib() {
  const SUP = /builders?\s*first\s*source|\bbfs\b|montrose\s*mill|\bace\s*hardware\b|timberline\s*ace|viking\s*rental|england\s*fence|bruin\s*waste|\bbruin\b|\bt\.?\s*s\.?\s*landfill\b|fuel\s*express/i;
  const EAS = /\beas\s*framing\b/i;
  const s = (v: any): string => (v === null || v === undefined ? "" : typeof v === "string" ? v : typeof v === "number" ? String(v) : "");
  const norm = (v: any): string => s(v).toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9@.]+/g, " ").replace(/[.@](?=\s|$)/g, "").trim().replace(/\s+/g, " ");
  const refNorm = (v: any): string => s(v).toLowerCase().replace(/^\s*(?:inv(?:oice)?|no|ref|#)\.?\s*/, "").replace(/[^a-z0-9]+/g, "").replace(/^0+(?=[0-9a-z])/, "");
  const data = (r: any): any => (r && r.proposed && typeof r.proposed === "object" && r.proposed.data && typeof r.proposed.data === "object" ? r.proposed.data : {});
  const vendorOf = (r: any): string => (r ? s(r.vendor) || s(r.supplier) || s(r.sender) || s(r.from) || s(data(r).vendor) : "").trim();
  const refOf = (r: any): string => (r ? s(r.ref) || s(r.invoiceNo) || s(data(r).invoiceNo) || s(data(r).number) : "");
  const amountOf = (r: any): string => { const n = Number(r && r.amount); return isFinite(n) && n !== 0 ? n.toFixed(2) : ""; };
  // invoices and other records (vendor / supplierGroup)
  const isSupplier = (x: any): boolean => !!x && typeof x === "object" && (!!s(x.supplierGroup).trim() || SUP.test(s(x.vendor)));
  const isEas = (x: any): boolean => !!x && typeof x === "object" && EAS.test(s(x.vendor));
  const supplierText = (t: any): boolean => SUP.test(s(t));
  // a Needs Your Call item about one of the suppliers (its vendor, sender, title or summary names one)
  const isSupplierItem = (r: any): boolean => !!r && (SUP.test(vendorOf(r)) || SUP.test(s(r.title)) || SUP.test(s(r.summary)) || isSupplier(data(r)));
  const dismissKey = (r: any): string => {
    if (!r || typeof r !== "object") return "";
    if (s(r.dismissKey)) return s(r.dismissKey);
    const kind = s(r.kind).trim().toLowerCase() || "item";
    if (s(r.syncPath)) return "sync|" + s(r.syncPath);
    const v = norm(vendorOf(r)), ref = refNorm(refOf(r));
    if (v || ref) return [kind, v, ref, amountOf(r)].join("|");
    return kind + "|t:" + norm(r.title).replace(/\b\d{1,2} \d{1,2}(?: \d{2,4})?\b/g, "").replace(/\s+/g, " ").trim().slice(0, 80);
  };
  // rule: {match: "bruin waste" | "<a sender address>", ...}; it matches whole words of the item's vendor/sender/title
  const ruleHits = (rule: any, r: any): boolean => {
    const m = norm(rule && rule.match);
    if (!m || m.length < 3 || !r) return false;
    const hay = [vendorOf(r), s(r.sender), s(r.from), s(r.title), s(data(r).vendor)].map(norm).filter(Boolean);
    return hay.some((h) => (" " + h + " ").indexOf(" " + m + " ") >= 0);
  };
  const hiddenBy = (rules: any, r: any): any => (Array.isArray(rules) ? rules.find((x: any) => ruleHits(x, r)) || null : null);
  // open = shown in Needs Your Call: open, or snoozed until a day that has come (today = YYYY-MM-DD, the person's day)
  const isOpen = (r: any, today: string): boolean => !!r && (!r.status || r.status === "open" || (r.status === "snoozed" && !(s(r.snoozeUntil) > today)));
  return { SUP, norm, refNorm, vendorOf, refOf, isSupplier, isEas, supplierText, isSupplierItem, dismissKey, ruleHits, hiddenBy, isOpen };
}
export const NL = needsLib();
