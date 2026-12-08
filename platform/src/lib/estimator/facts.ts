// takeoffs.facts: the project.json of the playbook (§12), read defensively (it is stored JSON; anything missing is left
// out of the exports, never made up). Names of comparable projects are shown only when the company chose "address"
// (Benchmarks default: anonymous, by size / type / year; owner decision 2026-12-09).
import type { Note } from "./model";

export type Benchmark = { project: string; label: string | null; sf: number | null; type: string | null; year: number | null; link: string | null; byDiv: Record<string, number> };
export type Facts = {
  name: string | null; address: string | null; tagline: string | null; owner: string | null; architect: string | null;
  planSet: string | null; issued: string | null; livableDetail: string | null; grossDetail: string | null; grossCardSub: string | null;
  excluded: string | null; summaryNotes: string[]; benchmarks: Benchmark[]; benchmarkNote: string | null;
  packageChecks: Record<string, string>; priorLabel: string | null; priorNote: string | null; priorFeePct: number | null; priorContingencyPct: number | null; sheetCount: number | null;
  planIndexNote: string | null; generalExclusions: string[];
};
const str = (v: unknown, max = 600) => (typeof v === "string" && v.trim() ? v.slice(0, max) : null);
const numOrNull = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
const pct = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= 100 ? v : null);
export function readFacts(f: Record<string, unknown>): Facts {
  const arr = (v: unknown) => (Array.isArray(v) ? v : []);
  const pc: Record<string, string> = {};
  if (f.package_checks && typeof f.package_checks === "object") for (const [k, v] of Object.entries(f.package_checks as Record<string, unknown>)) { const s = str(v, 2000); if (s && /^(P[0-9]{2}|PM)$/.test(k)) pc[k] = s; }
  return {
    name: str(f.name, 160), address: str(f.address, 300), tagline: str(f.tagline, 400), owner: str(f.owner, 200), architect: str(f.architect, 200),
    planSet: str(f.plan_set, 200), issued: str(f.issued, 60), livableDetail: str(f.livable_detail, 200), grossDetail: str(f.gross_detail, 200),
    grossCardSub: str(f.gross_card_sub, 200), excluded: str(f.excluded, 300),
    summaryNotes: arr(f.summary_notes).map((x) => str(x, 1200)).filter((x): x is string => !!x).slice(0, 12),
    benchmarks: arr(f.benchmarks).map((b): Benchmark | null => {
      if (!b || typeof b !== "object") return null;
      const o = b as Record<string, unknown>, byDiv: Record<string, number> = {};
      if (o.by_div && typeof o.by_div === "object") for (const [k, v] of Object.entries(o.by_div as Record<string, unknown>)) if (/^[0-9]{2}$/.test(k) && typeof v === "number" && Number.isFinite(v)) byDiv[k] = v;
      const project = str(o.project, 160); if (!project) return null;
      const link = typeof o.link === "string" && /^https:\/\/[^\s"'<>\\]+$/i.test(o.link) ? o.link : null;
      return { project, label: str(o.label, 160), sf: numOrNull(o.sf), type: str(o.type, 60), year: numOrNull(o.year), link, byDiv };
    }).filter((x): x is Benchmark => !!x).slice(0, 8),
    benchmarkNote: str(f.benchmark_note, 1500), packageChecks: pc, priorLabel: str(f.prior_label, 120), priorNote: str(f.prior_note, 300), priorFeePct: pct(f.prior_fee_pct), priorContingencyPct: pct(f.prior_contingency_pct),
    sheetCount: numOrNull(f.sheet_count), planIndexNote: str(f.plan_index_note, 600),
    generalExclusions: arr(f.general_exclusions).map((x) => str(x, 600)).filter((x): x is string => !!x).slice(0, 40),
  };
}
/** How a comparable project is named in exports: by address only when the company chose it. */
export function benchmarkLabel(b: Benchmark, i: number, mode: "anonymous" | "address") {
  if (mode === "address") return b.label || b.project;
  const bits = [b.type, b.sf ? `${Math.round(b.sf).toLocaleString("en-US")} SF` : null, b.year ? String(b.year) : null].filter(Boolean);
  return `Comparable ${String.fromCharCode(65 + i)}${bits.length ? " · " + bits.join(" · ") : ""}`;
}
export const notesOf = (notes: Note[], kind: Note["kind"]) => notes.filter((n) => n.kind === kind).sort((a, b) => a.sort - b.sort);
export const NOTE_TYPE_LABEL: Record<string, string> = { assumption: "ASSUMPTION", rfi: "RFI", pm_note: "PM NOTE" };
