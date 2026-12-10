// Estimator model: the playbook's rules in code (docs/plans/estimator.md; the owner's Estimating System Playbook,
// private copy in docs/plans/estimator-sources/private/, wins over anything else).
//   §5  trade packages P01–P11 (+ PM-added lines)        §7  line schema and line IDs
//   §8  cost sources, the source-string classifier, confidence   §10 markups and the total (not compounded)
//   §14 brand colours used by the workbook and the PDFs
// Money in the app is integer cents; the workbook carries dollars (its formulas compute the same totals).

export type Basis = "material" | "sub" | "labor" | "equipment" | "allowance";
export type CostSource = "DB INVOICE" | "DB LEGACY" | "BENCHMARK" | "MARKET" | "ALLOWANCE";
export type Confidence = "high" | "med" | "low";
export type Status = "intake" | "plans_read" | "pricing" | "pm_review" | "build_qa" | "delivered" | "archived";
export type NoteKind = "assumption" | "rfi" | "pm_note" | "exclusion" | "alternate" | "risk" | "plan_sheet" | "rev2";

export const BASES: Basis[] = ["material", "sub", "labor", "equipment", "allowance"];
export const SOURCES: CostSource[] = ["DB INVOICE", "DB LEGACY", "BENCHMARK", "MARKET", "ALLOWANCE"];
export const CONFIDENCES: Confidence[] = ["high", "med", "low"];
export const STATUSES: Status[] = ["intake", "plans_read", "pricing", "pm_review", "build_qa", "delivered", "archived"];
export const NOTE_KINDS: NoteKind[] = ["assumption", "rfi", "pm_note", "exclusion", "alternate", "risk", "plan_sheet", "rev2"];
export const FROZEN: Status[] = ["delivered", "archived"];

// §5 trade packages
export const PACKAGES: Record<string, string> = {
  P01: "General Conditions", P02: "Sitework & Utilities", P03: "Concrete", P04: "Structural & Misc. Steel", P05: "Framing",
  P06: "Envelope & Masonry", P07: "Windows & Doors", P08: "Interiors & Finishes", P09: "Plumbing & Fire", P10: "HVAC & Hydronics",
  P11: "Electrical & AV", PM: "PM additions",
};
export const PACKAGE_DIVS: Record<string, string[]> = {
  P01: ["01"], P02: ["31", "32", "33"], P03: ["03"], P04: ["05"], P05: ["06"], P06: ["04", "07"], P07: ["08"],
  P08: ["09", "10", "11", "12"], P09: ["21", "22"], P10: ["23"], P11: ["26", "27", "28"],
};
/** The package a new line in this division belongs to (§5). */
export const packageOfDiv = (div: string) => Object.keys(PACKAGE_DIVS).find((p) => PACKAGE_DIVS[p].includes(div)) ?? "PM";

// CSI divisions as Ultra Builders writes them (the Appel workbook's division headers).
export const DIVISIONS: Record<string, string> = {
  "01": "General Requirements", "02": "Existing Conditions", "03": "Concrete", "04": "Masonry", "05": "Metals",
  "06": "Wood, Plastics & Composites", "07": "Thermal & Moisture Protection", "08": "Openings", "09": "Finishes",
  "10": "Specialties", "11": "Equipment / Appliances", "12": "Furnishings / Countertops", "13": "Special Construction",
  "14": "Conveying (Elevator)", "21": "Fire Suppression", "22": "Plumbing", "23": "HVAC & Hydronics", "25": "Integrated Automation",
  "26": "Electrical", "27": "Communications & AV", "28": "Electronic Safety & Security", "31": "Earthwork",
  "32": "Exterior Improvements", "33": "Utilities",
};
export const divName = (d: string, own?: Record<string, string>) => own?.[d] ?? DIVISIONS[d] ?? `Division ${d}`;

// §8.1 / §14.1 fills (hex without #)
export const SOURCE_FILL: Record<CostSource, string> = {
  "DB INVOICE": "DCE6D2", "DB LEGACY": "C3D3B4", BENCHMARK: "DCE2E3", MARKET: "F3E4C2", ALLOWANCE: "F3D6C6",
};
export const CONF_FILL: Record<Confidence, string> = { high: "D5E3CB", med: "F1E2B8", low: "EFC9BC" };
export const SOURCE_MEANING: Record<CostSource, string> = {
  "DB INVOICE": "Priced from an actual Ultra Builders invoice / vendor quote in the cost database (vendor, project, date cited).",
  "DB LEGACY": "Priced from the legacy Ultra Builders unit-cost book (REV 2 rates) carried in the cost database.",
  BENCHMARK: "Priced from a comparable Ultra Builders project total or labor rate, scaled to this house (scaling shown).",
  MARKET: "Specified make/model with no cost-database history; current dealer/market pricing.",
  ALLOWANCE: "Not fully designed or not in the plan set; an allowance the owner should expect to refine.",
};
export const BRAND = {
  orange: "D4470F", saddle: "B03D14", ink: "8F3010", espresso: "3F2D26", walnut: "573F36", slate: "6B5046", paper: "FAFAF5",
  bone: "F2EFE6", bone2: "F6F3EB", sandstone: "EBE4D6", wheat: "DFCEB3", tan: "DCC3AE", pewter: "9D948F", taupe: "736A65",
  sage: "4E7D4F", ochre: "C99A3E", stone: "8C9DA3",
};
export const CHART_SERIES = [BRAND.walnut, BRAND.orange, BRAND.sage, BRAND.ochre, BRAND.stone];

/** §8.2: the cost source from the source string (the classifier the workbook's colours depend on). */
export function classifySource(source: string | null | undefined, basis?: string | null): CostSource {
  const s = String(source ?? "").trim(), u = s.toUpperCase();
  if (u.startsWith("ALLOWANCE") || (basis === "allowance" && !s.includes("|"))) return "ALLOWANCE";
  if (u.startsWith("MARKET")) return "MARKET";
  if (/\bLEGACY\b|\bREV ?2\b/.test(u)) return "DB LEGACY";
  if (u.startsWith("BENCHMARK")) return "BENCHMARK";
  if (s.includes("|")) return "DB INVOICE";
  return "ALLOWANCE";
}

/** §7 takeoff text must never start with "=" (it would become a formula); the compiler strips it. */
export const noFormula = (s: string | null | undefined) => (s == null ? s : String(s).replace(/^\s*=+/, ""));

/** Line IDs: <PKG>-<NNN> in order; PM-added lines PM-001… */
export const LINE_ID = /^(P[0-9]{2}|PM)-[0-9]{3,4}$/;
export const pkgOf = (lineId: string) => lineId.split("-")[0];
export function nextLineId(pkg: string, existing: string[]) {
  const n = existing.filter((x) => x.startsWith(pkg + "-")).map((x) => Number(x.split("-")[1]) || 0);
  return `${pkg}-${String((n.length ? Math.max(...n) : 0) + 1).padStart(3, "0")}`;
}
export const divOf = (csi: string) => String(csi ?? "").slice(0, 2);

export type Line = {
  id?: string; line_id: string; csi: string; category: string | null; description: string; qty: number | null; unit: string | null;
  rate_cents: number | null; total_cents?: number; basis: Basis; cost_source: CostSource; confidence: Confidence;
  plan_ref: string | null; takeoff_math: string | null; source_note: string | null; note: string | null; ref_section: number | null;
  trace: Record<string, unknown>; removed_reason: string | null; sort: number; observation_ids?: string[];
  ask_sub?: boolean; ask_sub_trade?: string | null; ask_sub_question?: string | null;   // "Ask subs" (0030; AI takeoff 0044)
};
export type Note = {
  id?: string; kind: NoteKind; pkg: string | null; label: string | null; body: string; detail: string | null;
  low_cents: number | null; high_cents: number | null; line_ids: string[]; extra: Record<string, unknown>; sort: number;
};
export type Takeoff = {
  id: string; project_ref: string; name: string; status: Status; plan_set_label: string | null; tax_rate: number;
  contingency_pct: number; fee_pct: number; escalation_pct: number; show_markup: boolean; livable_sf: number | null;
  gross_sf: number | null; pricing_basis: string | null; facts: Record<string, unknown>; source: "app" | "import" | "takeoff" | "upload";   // takeoff: made by the AI takeoff worker (0044); upload: "Upload a completed takeoff" (0051)
  notes: string | null; created_at: string; updated_at: string;
};

/** Extended in cents, exactly as the database computes total_cents. */
export const extCents = (l: Pick<Line, "qty" | "rate_cents">) => Math.round((Number(l.qty) || 0) * (Number(l.rate_cents) || 0));
export const isLive = (l: Pick<Line, "removed_reason">) => !l.removed_reason;

export type Totals = {
  lines: number; direct: number; material: number; tax: number; hard: number; contingency: number; fee: number; total: number;
  perLivable: number | null; perGross: number | null;
  byDiv: { div: string; lines: number; total: number; material: number }[];
  bySource: Record<CostSource, { lines: number; total: number }>;
  byConf: Record<Confidence, { lines: number; total: number }>;
  byPkg: { pkg: string; lines: number; total: number }[];
};

/** §10, in cents. Fee and contingency are both on hard cost (not compounded). */
export function totals(t: Pick<Takeoff, "tax_rate" | "contingency_pct" | "fee_pct" | "livable_sf" | "gross_sf">, all: Line[]): Totals {
  const live = all.filter(isLive);
  const sum = (ls: Line[]) => ls.reduce((s, l) => s + extCents(l), 0);
  const direct = sum(live), material = sum(live.filter((l) => l.basis === "material"));
  const tax = Math.round(material * Number(t.tax_rate || 0)), hard = direct + tax;
  const contingency = Math.round(hard * Number(t.contingency_pct || 0) / 100), fee = Math.round(hard * Number(t.fee_pct || 0) / 100);
  const total = hard + contingency + fee;
  const divs = [...new Set(live.map((l) => divOf(l.csi)))].sort();
  const pkgs = [...new Set(live.map((l) => pkgOf(l.line_id)))].sort((a, b) => (a === "PM" ? 1 : b === "PM" ? -1 : a.localeCompare(b)));
  const bySource = Object.fromEntries(SOURCES.map((s) => { const ls = live.filter((l) => l.cost_source === s); return [s, { lines: ls.length, total: sum(ls) }]; })) as Totals["bySource"];
  const byConf = Object.fromEntries(CONFIDENCES.map((c) => { const ls = live.filter((l) => l.confidence === c); return [c, { lines: ls.length, total: sum(ls) }]; })) as Totals["byConf"];
  return {
    lines: live.length, direct, material, tax, hard, contingency, fee, total,
    perLivable: t.livable_sf ? total / Number(t.livable_sf) : null, perGross: t.gross_sf ? total / Number(t.gross_sf) : null,
    byDiv: divs.map((d) => { const ls = live.filter((l) => divOf(l.csi) === d); return { div: d, lines: ls.length, total: sum(ls), material: sum(ls.filter((l) => l.basis === "material")) }; }),
    bySource, byConf,
    byPkg: pkgs.map((p) => { const ls = live.filter((l) => pkgOf(l.line_id) === p); return { pkg: p, lines: ls.length, total: sum(ls) }; }),
  };
}

/** Alternates incl. markups (§13 Alternates & Risk): direct × (1 + tax × material share) × (1 + contingency + fee).
 *  The playbook's workbook uses a 0.85 material share for alternates. */
export const ALT_MATERIAL_SHARE = 0.85;
export const altWithMarkups = (directCents: number, t: Pick<Takeoff, "tax_rate" | "contingency_pct" | "fee_pct">) =>
  Math.round(directCents * (1 + Number(t.tax_rate) * ALT_MATERIAL_SHARE) * (1 + (Number(t.contingency_pct) + Number(t.fee_pct)) / 100));

/** The source string for a cost-book price (§8.2): "Vendor | Project | item | $price/unit (YYYY-MM) ×1.12 esc". */
export function sourceString(o: { vendor?: string | null; project?: string | null; item: string; unitCost: number; unit: string; on: string; escalation?: number | null }) {
  const esc = o.escalation && Math.abs(o.escalation - 1) > 0.005 ? ` ×${o.escalation.toFixed(2)} esc` : "";
  const price = `$${o.unitCost.toLocaleString("en-US", { minimumFractionDigits: o.unitCost < 10 ? 2 : 0, maximumFractionDigits: 2 })}/${o.unit}`;
  return `${o.vendor || "Ultra Builders"} | ${o.project || "—"} | ${o.item} | ${price} (${o.on.slice(0, 7)})${esc}`.slice(0, 600);
}
/** Escalation factor from a price date to the construction midpoint at pct %/yr (§8.3). */
export function escalation(on: string, midpoint: string, pct: number) {
  const yrs = (Date.parse(midpoint) - Date.parse(on)) / (365.25 * 864e5);
  return yrs > 0 ? Math.pow(1 + pct / 100, yrs) : 1;
}

/** Trend of an item's accepted prices: the last 12 months' median vs. the 12 before (prices move both ways). */
export function trendPct(median12: number | null, prev12: number | null) {
  if (median12 == null || prev12 == null || !prev12) return null;
  return (median12 - prev12) / prev12;
}

export const usd = (cents: number, digits = 0) =>
  (cents < 0 ? "-" : "") + "$" + (Math.abs(cents) / 100).toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });
export const usdDollars = (d: number, digits = 2) =>
  (d < 0 ? "-" : "") + "$" + Math.abs(d).toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });

/** Company facts for exports (estimator_settings.brand; playbook §1). Every field optional; the export leaves out what's missing. */
export type Brand = {
  company?: string; tagline?: string; website?: string; office?: string; office_short?: string; phone?: string; email?: string;
  map?: string; mail_to?: string; payment_terms?: string; footer_band?: string; team?: { name: string; phone?: string }[];
  project_pages?: Record<string, string>;
};
export function cleanBrand(b: unknown, company: string): Brand {
  const o = b && typeof b === "object" && !Array.isArray(b) ? (b as Record<string, unknown>) : {};
  const s = (k: string, max = 300) => (typeof o[k] === "string" ? String(o[k]).slice(0, max) : undefined);
  const https = (v: unknown) => (typeof v === "string" && /^https:\/\/[^\s"'<>\\]+$/i.test(v) ? v : undefined);
  const team = Array.isArray(o.team) ? (o.team as unknown[]).filter((x): x is { name: string; phone?: string } => !!x && typeof (x as { name?: unknown }).name === "string").slice(0, 8).map((x) => ({ name: String(x.name).slice(0, 80), phone: typeof x.phone === "string" ? x.phone.slice(0, 30) : undefined })) : [];
  const pages: Record<string, string> = {};
  if (o.project_pages && typeof o.project_pages === "object") for (const [k, v] of Object.entries(o.project_pages as Record<string, unknown>)) { const u = https(v); if (u) pages[k.slice(0, 120)] = u; }
  return {
    company: s("company") || company, tagline: s("tagline"), website: https(o.website), office: s("office"), office_short: s("office_short"),
    phone: s("phone", 30), email: s("email", 120), map: https(o.map), mail_to: s("mail_to"), payment_terms: s("payment_terms", 400),
    footer_band: s("footer_band"), team, project_pages: pages,
  };
}
/** The printed page footer (§1): payment terms | checks payable | office. */
export function footerText(b: Brand) {
  const parts = [b.payment_terms && `PAYMENT TERMS: ${b.payment_terms}`, b.mail_to && `CHECKS PAYABLE TO: ${b.mail_to}`, (b.office_short || b.office) && `OFFICE: ${b.office_short || b.office}`].filter(Boolean) as string[];
  return parts.map((p) => p.toUpperCase());
}
export const telHref = (phone: string) => "tel:+1" + phone.replace(/\D/g, "").replace(/^1(?=\d{10}$)/, "");
