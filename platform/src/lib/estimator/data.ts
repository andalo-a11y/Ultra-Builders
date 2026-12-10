// Loads an estimate and what its exports need, with the signed-in person's own Supabase client: row-level security
// decides what comes back (money people only; guests, field staff without the switch and other companies get nothing).
import type { SupabaseClient } from "@supabase/supabase-js";
import { cleanBrand, type Brand, type Line, type Note, type Takeoff } from "./model";

export type RateRow = {
  item_id: string; div: string | null; csi: string | null; category: string | null; name: string; unit: string; quote_only: boolean;
  retired: boolean; n: number; lo: number; median: number; hi: number; latest: number; last_on: string; first_on: string;
  vendors: number; vendor_names: string[] | null; projects: string[] | null; median_12m: number | null; median_prev_12m: number | null;
};
export type ObsRow = {
  id: string; item_id: string | null; source_kind: string; source_ref: string; vendor: string | null; own_crew: boolean;
  project_label: string | null; observed_on: string; description: string; qty: number | null; unit: string | null; unit_raw: string | null;
  unit_cost: number | null; line_total: number | null; tax_rate: number | null; confidence: string; match_note: string | null; status: string;
};
export type Settings = {
  fee_pct: number; contingency_pct: number; escalation_pct: number; benchmark_names: "anonymous" | "address"; brand: Brand;
  tax_rates: Record<string, unknown>[]; labor_rates: Record<string, unknown>[]; sources: Record<string, unknown>[];
};
export type Bundle = {
  takeoff: Takeoff; lines: Line[]; notes: Note[]; project: { ref: string; name: string; address: string };
  settings: Settings; company: string; rates: RateRow[]; observations: ObsRow[];
};

export const DEFAULTS = { fee_pct: 15, contingency_pct: 12, escalation_pct: 4 };   // owner decision 2026-12-09

/** Every row of a query, 1,000 at a time (the API returns at most 1,000 per request). */
export async function allRows<T>(q: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>, max = 60000): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; from < max; from += 1000) {
    const { data, error } = await q(from, from + 999);
    if (error) throw error;
    out.push(...(data ?? []));
    if (!data || data.length < 1000) break;
  }
  return out;
}

export async function loadSettings(sb: SupabaseClient, cid: string, company: string): Promise<Settings> {
  const { data } = await sb.from("estimator_settings").select("fee_pct, contingency_pct, escalation_pct, benchmark_names, brand, tax_rates, labor_rates, sources").eq("company_id", cid).maybeSingle();
  const d = (data ?? {}) as Partial<Settings> & { brand?: unknown };
  return {
    fee_pct: Number(d.fee_pct ?? DEFAULTS.fee_pct), contingency_pct: Number(d.contingency_pct ?? DEFAULTS.contingency_pct),
    escalation_pct: Number(d.escalation_pct ?? DEFAULTS.escalation_pct), benchmark_names: d.benchmark_names === "address" ? "address" : "anonymous",
    brand: cleanBrand(d.brand, company), tax_rates: Array.isArray(d.tax_rates) ? d.tax_rates : [], labor_rates: Array.isArray(d.labor_rates) ? d.labor_rates : [],
    sources: Array.isArray(d.sources) ? d.sources : [],
  };
}

/** The Hub project's name and address (hub_docs projects/<ref>, through hub_read). */
export async function loadProject(sb: SupabaseClient, cid: string, ref: string) {
  const { data } = await sb.rpc("hub_read", { p_company: cid, p_parent: "projects" });
  const row = ((data ?? []) as { doc_id: string; data: Record<string, unknown> }[]).find((r) => r.doc_id === ref);
  if (!row) return null;
  const s = (v: unknown) => (typeof v === "string" ? v : "");
  return { ref, name: s(row.data?.name) || ref, address: s(row.data?.address) };
}
export async function loadProjects(sb: SupabaseClient, cid: string) {
  const { data } = await sb.rpc("hub_read", { p_company: cid, p_parent: "projects" });
  return ((data ?? []) as { doc_id: string; data: Record<string, unknown> }[])
    .map((r) => ({ ref: r.doc_id, name: typeof r.data?.name === "string" ? (r.data.name as string) : r.doc_id }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

const LINE_COLS = "id, line_id, csi, category, description, qty, unit, rate_cents, total_cents, basis, cost_source, confidence, plan_ref, takeoff_math, source_note, note, ref_section, trace, removed_reason, sort, observation_ids, ask_sub, ask_sub_trade, ask_sub_question";
const NOTE_COLS = "id, kind, pkg, label, body, detail, low_cents, high_cents, line_ids, extra, sort";
const TAKEOFF_COLS = "id, project_ref, name, status, plan_set_label, tax_rate, contingency_pct, fee_pct, escalation_pct, show_markup, livable_sf, gross_sf, pricing_basis, facts, source, notes, created_at, updated_at";

export async function loadTakeoffs(sb: SupabaseClient, cid: string, project?: string) {
  let q = sb.from("takeoffs").select(TAKEOFF_COLS).eq("company_id", cid).order("created_at", { ascending: false }).limit(200);
  if (project) q = q.eq("project_ref", project);
  const { data, error } = await q;
  if (error) throw error;
  return (data ?? []).map(normTakeoff);
}
const num = (v: unknown) => (v == null ? null : Number(v));
function normTakeoff(t: Record<string, unknown>): Takeoff {
  return { ...(t as unknown as Takeoff), tax_rate: Number(t.tax_rate), contingency_pct: Number(t.contingency_pct), fee_pct: Number(t.fee_pct),
    escalation_pct: Number(t.escalation_pct), livable_sf: num(t.livable_sf), gross_sf: num(t.gross_sf), facts: (t.facts ?? {}) as Record<string, unknown> };
}
export async function loadEstimate(sb: SupabaseClient, cid: string, id: string) {
  const { data: t } = await sb.from("takeoffs").select(TAKEOFF_COLS).eq("company_id", cid).eq("id", id).maybeSingle();
  if (!t) return null;
  const lines = await allRows<Line>((a, b) => sb.from("takeoff_lines").select(LINE_COLS).eq("takeoff_id", id).order("sort").order("line_id").range(a, b) as never);
  const notes = await allRows<Note>((a, b) => sb.from("takeoff_notes").select(NOTE_COLS).eq("takeoff_id", id).order("kind").order("sort").range(a, b) as never);
  for (const l of lines) { l.qty = num(l.qty); l.rate_cents = num(l.rate_cents); l.total_cents = Number(l.total_cents); }
  for (const n of notes) { n.low_cents = num(n.low_cents); n.high_cents = num(n.high_cents); }
  return { takeoff: normTakeoff(t as Record<string, unknown>), lines, notes };
}

/** Everything the workbook and the PDFs need. withDb: the cost-database tabs (rates, invoice lines). */
export async function loadBundle(sb: SupabaseClient, cid: string, company: string, id: string, withDb: boolean): Promise<Bundle | null> {
  const est = await loadEstimate(sb, cid, id);
  if (!est) return null;
  const [settings, project] = await Promise.all([loadSettings(sb, cid, company), loadProject(sb, cid, est.takeoff.project_ref)]);
  const rates = withDb ? await allRows<RateRow>((a, b) => sb.from("cost_item_rates").select("*").eq("company_id", cid).order("div").order("category").order("name").range(a, b) as never) : [];
  const observations = withDb ? await allRows<ObsRow>((a, b) => sb.from("cost_observations")
    .select("id, item_id, source_kind, source_ref, vendor, own_crew, project_label, observed_on, description, qty, unit, unit_raw, unit_cost, line_total, tax_rate, confidence, match_note, status")
    .eq("company_id", cid).eq("status", "accepted").order("observed_on").range(a, b) as never) : [];
  const f = est.takeoff.facts as Record<string, unknown>;
  return {
    ...est, settings, company, rates, observations,
    project: project ?? { ref: est.takeoff.project_ref, name: typeof f.name === "string" ? f.name : est.takeoff.name, address: typeof f.address === "string" ? f.address : "" },
  };
}
