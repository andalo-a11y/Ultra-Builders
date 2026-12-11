import { NextResponse, type NextRequest } from "next/server";
import { dbError, hubCtx, NO_STORE } from "@/lib/hub-api";
import { isManager } from "@/lib/roles";
import { companyRules, okLineId } from "@/lib/budget-lines";

export const dynamic = "force-dynamic";
const PROJECT = /^[A-Za-z0-9_.~:@+-]{1,200}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const bad = () => NextResponse.json({ error: "Bad request." }, { status: 400, headers: NO_STORE });

// "Set up budget" on the Hub's Budget tab (src/hub/budgetlink.ts; 0053, DATA-MAP §8an). Owner, admin and office only
// (the database agrees: budget_apply and row-level security). Everything is read and written with the person's own
// session (the anon key + their login); no service key.
//   GET ?project=<hub project id> → the project's lines and version, its takeoffs (with their lines, at cost), its
//     Estimates & Proposals records and the company's trade-map rules, for the picker's preview.
//   POST {project, version, takeoffs, place, new_lines, links} → budget_apply. Only picks go up: the database adds the
//     amounts up again from takeoff_lines and the proposal records.
export async function GET(request: NextRequest) {
  const c = await hubCtx(request);
  if ("error" in c) return c.error;
  if (!isManager(c.ctx.active!.role)) return NextResponse.json({ error: "Only owner, admin or office can set up a budget." }, { status: 403, headers: NO_STORE });
  const ref = request.nextUrl.searchParams.get("project") ?? "";
  if (!PROJECT.test(ref)) return bad();
  const [proj, props, tks, rules] = await Promise.all([
    c.sb.rpc("hub_read", { p_company: c.cid, p_parent: "projects" }),
    c.sb.rpc("hub_read", { p_company: c.cid, p_parent: "projects/" + ref + "/estimates" }),
    c.sb.from("takeoffs").select("id, name, status, tax_rate, contingency_pct, fee_pct, updated_at").eq("company_id", c.cid).eq("project_ref", ref).order("updated_at", { ascending: false }).limit(50),
    companyRules(c.sb, c.cid),
  ]);
  if (proj.error || props.error || tks.error) return NextResponse.json({ error: "Couldn't load the takeoffs and proposals." }, { status: 500, headers: NO_STORE });
  const doc = ((proj.data ?? []) as { doc_id: string; data: Record<string, unknown>; version: number }[]).find((r) => r.doc_id === ref);
  if (!doc) return NextResponse.json({ error: "No such project." }, { status: 404, headers: NO_STORE });
  const ids = (tks.data ?? []).map((t) => t.id as string);
  const lines: Record<string, unknown>[] = [];
  for (let from = 0; ids.length && from < 20000; from += 1000) {
    const { data, error } = await c.sb.from("takeoff_lines").select("takeoff_id, line_id, csi, category, description, qty, rate_cents, total_cents, basis, source_note, removed_reason")
      .eq("company_id", c.cid).in("takeoff_id", ids).order("id").range(from, from + 999);
    if (error) return NextResponse.json({ error: "Couldn't load the takeoffs and proposals." }, { status: 500, headers: NO_STORE });
    lines.push(...(data ?? []));
    if (!data || data.length < 1000) break;
  }
  const d = doc.data ?? {};
  const num = (v: unknown) => (typeof v === "number" && isFinite(v) ? v : Number(v) || 0);
  return NextResponse.json({
    version: doc.version,
    project: { categories: Array.isArray(d.categories) ? d.categories : [], bankBudget: d.bankBudget === true, budgetSource: typeof d.budgetSource === "string" ? d.budgetSource : "" },
    takeoffs: (tks.data ?? []).map((t) => ({ id: t.id, name: t.name, status: t.status, tax_rate: num(t.tax_rate), contingency_pct: num(t.contingency_pct), fee_pct: num(t.fee_pct),
      lines: lines.filter((l) => l.takeoff_id === t.id).map((l) => ({ ...l, qty: l.qty == null ? null : num(l.qty), rate_cents: l.rate_cents == null ? null : num(l.rate_cents), total_cents: num(l.total_cents) })) })),
    proposals: ((props.data ?? []) as { doc_id: string; data: Record<string, unknown> }[]).map((r) => ({
      id: r.doc_id, vendor: String(r.data.vendor ?? ""), type: String(r.data.type ?? ""), status: String(r.data.status ?? "open"), amount: num(r.data.amount),
      category: String(r.data.category ?? ""), takeoffId: String(r.data.takeoffId ?? "") })),
    rules,
  }, { headers: NO_STORE });
}

export async function POST(request: NextRequest) {
  const c = await hubCtx(request);
  if ("error" in c) return c.error;
  const b = await request.json().catch(() => null) as Record<string, unknown> | null;
  if (!b || typeof b !== "object" || !PROJECT.test(String(b.project ?? "")) || !Number.isSafeInteger(b.version)) return bad();
  const takeoffs = Array.isArray(b.takeoffs) ? b.takeoffs : [];
  const newLines = Array.isArray(b.new_lines) ? b.new_lines : [];
  const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
  const place = isObj(b.place) ? b.place : {}, links = isObj(b.links) ? b.links : {};
  if (takeoffs.length > 10 || !takeoffs.every((t) => typeof t === "string" && UUID.test(t)) || newLines.length > 20 || Object.keys(links).length > 300
      || !Object.values(links).every((v) => okLineId(v) !== null)
      || !Object.entries(place).every(([k, m]) => UUID.test(k) && isObj(m) && Object.keys(m).length <= 5000 && Object.values(m).every((v) => okLineId(v) !== null))
      || JSON.stringify(b).length > 200000) return bad();
  const { data, error } = await c.sb.rpc("budget_apply", { p_company: c.cid, p_ref: b.project, p_version: b.version,
    p: { takeoffs, place, new_lines: newLines, links } });
  if (error) {
    if (error.code === "22023") return NextResponse.json({ error: error.message }, { status: 400, headers: NO_STORE });
    return dbError(error);
  }
  return NextResponse.json(data, { headers: NO_STORE });
}
