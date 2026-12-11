// Server helpers for the budget ↔ estimates link (DATA-MAP §8an): a project's REAL budget lines (not the Hub's 20
// defaults, unless the project never saved a budget: then the same defaults the Hub shows), the company's mapping rules
// (budget_line_rules, 0053; empty before 0053 runs), and the check on a line id sent by a browser.
// Everything is read with the signed-in person's own session (row-level security: money people only).
import type { SupabaseClient } from "@supabase/supabase-js";
import { HUB_DEFAULT_CATEGORIES } from "@/hub/projectdefaults";
import { BL } from "@/hub/budgetlink-core";
import { LP } from "@/hub/linepick-core";

export type BudgetLine = { id: string; name: string; code: string; group: string };
export type LineRule = { kind: string; pattern: string; code: string; name: string };
const LINE_ID = /^[A-Za-z0-9_.~:@+-]{1,80}$/;
/** A line id as the Hub stores it ("" = not on a line yet); anything else → null. */
export const okLineId = (v: unknown): string | null => (v === "" ? "" : typeof v === "string" && LINE_ID.test(v) ? v : null);

const str = (v: unknown, n: number) => (typeof v === "string" ? v.slice(0, n) : typeof v === "number" ? String(v) : "");
/** The lines of a project record's `categories` (defaults when it has none), without amounts. */
export function linesOf(data: Record<string, unknown> | null | undefined): BudgetLine[] {
  const cats = data && Array.isArray(data.categories) ? data.categories : HUB_DEFAULT_CATEGORIES ?? [];
  return (cats as Record<string, unknown>[]).filter((c) => c && typeof c === "object" && okLineId(c.id))
    .map((c) => ({ id: String(c.id), name: str(c.name, 160) || String(c.id), code: str(c.code, 40), group: str(c.group, 80) }));
}

/** Every project's lines (hub_read "projects" as the person), keyed by the Hub project id. */
export async function projectLines(sb: SupabaseClient, cid: string): Promise<Record<string, BudgetLine[]>> {
  return (await projectInfo(sb, cid)).lines;
}
/** Every project's lines, and which projects keep the bank's lines (ar54, 122-adams-way, or marked: owner decision 7). */
export async function projectInfo(sb: SupabaseClient, cid: string): Promise<{ lines: Record<string, BudgetLine[]>; bank: Record<string, true> }> {
  const { data } = await sb.rpc("hub_read", { p_company: cid, p_parent: "projects" });
  const lines: Record<string, BudgetLine[]> = {}, bank: Record<string, true> = {};
  for (const r of (data ?? []) as { doc_id: string; data: Record<string, unknown> }[]) {
    lines[r.doc_id] = linesOf(r.data);
    if (BL.isBank(r.doc_id, r.data ?? {})) bank[r.doc_id] = true;
  }
  return { lines, bank };
}

// The company's list of budget line names people have added (owner 2026-12-11; DATA-MAP §8an "Budget line names"):
// the Hub record ops/budget-line-names {names: ["Garage Doors", …], updatedAt}. Names only (no amounts, no people).
// A money record (ops/*): owner / admin / office and staff with the money switch read and write it (0009 / 0048
// private.hub_can_write; never field staff without the switch, guests, portals or another company). Website only:
// the two-way sync leaves it out (scripts/hub-twoway.mjs WEB_ONLY_PATHS).
export const NAMES_DOC = "budget-line-names";
export const NAMES_PATH = "ops/" + NAMES_DOC;
/** The company list as the signed-in person may read it (empty for anyone else, or before anyone added a name). */
export async function companyLineNames(sb: SupabaseClient, cid: string): Promise<{ names: string[]; version: number | null }> {
  const { data, error } = await sb.rpc("hub_read", { p_company: cid, p_parent: "ops" });
  if (error || !data) return { names: [], version: null };
  const doc = (data as { doc_id: string; data: Record<string, unknown>; version?: number }[]).find((r) => r.doc_id === NAMES_DOC);
  return doc ? { names: LP.namesOf(doc.data) as string[], version: typeof doc.version === "number" ? doc.version : null } : { names: [], version: null };
}

/** The company's own mapping rules (0053). Before 0053 runs, or for someone without the money switch: none. */
export async function companyRules(sb: SupabaseClient, cid: string): Promise<LineRule[]> {
  const { data, error } = await sb.from("budget_line_rules").select("kind, pattern, target_code, target_name").eq("company_id", cid).limit(1000);
  if (error || !data) return [];
  return (data as { kind: string; pattern: string; target_code: string | null; target_name: string | null }[])
    .map((r) => ({ kind: r.kind, pattern: r.pattern, code: r.target_code ?? "", name: r.target_name ?? "" }));
}
