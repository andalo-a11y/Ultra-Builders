import { headers } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";
import { getCtx } from "@/lib/context";
import { getLang, langPickerUrl, needsLangChoice } from "@/lib/i18n/server";
import { effectiveBackground } from "@/lib/branding";
import { isManager } from "@/lib/roles";
import { loadEstimate, loadProject, loadProjects, loadSettings } from "@/lib/estimator/data";
import { totals, type Line } from "@/lib/estimator/model";
import { estimatePage, estimatesPage, messagePage } from "@/hub/estimator";

export const dynamic = "force-dynamic";
const HTML = { "content-type": "text/html; charset=utf-8", "cache-control": "private, no-store" };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const PROJ = /^[A-Za-z0-9_.~:@+-]{1,200}$/;

// /hub/estimate?id=<estimate>   one estimate (grid, markups, notes, exports)
// /hub/estimate                 all estimates (filter by project) and "New estimate" (?project=<ref> preselects)
// Money people only: the my_money switch here, and row-level security in the database for every row shown.
export async function GET(req: NextRequest) {
  const ctx = await getCtx();
  const site = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000";
  if (await needsLangChoice()) return NextResponse.redirect(new URL(langPickerUrl(req.nextUrl.pathname + req.nextUrl.search), site));
  const lang = await getLang();
  const wall = effectiveBackground(ctx.active?.branding ?? {}, ctx.prefs.background).replace(/[<>]/g, "");
  if (!ctx.active) return new NextResponse(messagePage(lang, wall, "noAccess"), { status: 404, headers: HTML });
  const sb = await supabaseServer();
  const cid = ctx.active.id;
  const money = (await sb.rpc("my_money", { p_company: cid })).data === true;
  if (!money) return new NextResponse(messagePage(lang, wall, "noAccess"), { status: 403, headers: HTML });
  const nonce = (await headers()).get("x-nonce") ?? "";
  const id = req.nextUrl.searchParams.get("id"), project = req.nextUrl.searchParams.get("project");
  if (id && UUID.test(id)) {
    const est = await loadEstimate(sb, cid, id).catch(() => null);
    if (!est) return new NextResponse(messagePage(lang, wall, "notFound"), { status: 404, headers: HTML });
    const p = await loadProject(sb, cid, est.takeoff.project_ref);
    return new NextResponse(estimatePage({ nonce, lang, wall, takeoff: est.takeoff, lines: est.lines, notes: est.notes, manager: isManager(ctx.active.role),
      project: p ?? { ref: est.takeoff.project_ref, name: est.takeoff.project_ref, address: "" } }), { headers: HTML });
  }
  // The general "Estimate / takeoff" page (owner 2026-12-08): every estimate, a project filter (projects that have one),
  // and "New estimate" with a project dropdown. ?project=<ref> only preselects that project.
  const { data: tks } = await sb.from("takeoffs").select("id, project_ref, name, status, tax_rate, contingency_pct, fee_pct, updated_at").eq("company_id", cid).order("updated_at", { ascending: false }).limit(500);
  const lines: (Line & { takeoff_id: string })[] = [];
  for (let from = 0; (tks ?? []).length && from < 200000; from += 1000) {
    const { data } = await sb.from("takeoff_lines").select("takeoff_id, line_id, csi, qty, rate_cents, basis, removed_reason").eq("company_id", cid).order("id").range(from, from + 999);
    lines.push(...((data ?? []) as never[]));
    if (!data || data.length < 1000) break;
  }
  const byTk = new Map<string, (Line & { takeoff_id: string })[]>();
  for (const l of lines) { const a = byTk.get(l.takeoff_id) ?? []; a.push({ ...l, qty: l.qty == null ? null : Number(l.qty), rate_cents: l.rate_cents == null ? null : Number(l.rate_cents) }); byTk.set(l.takeoff_id, a); }
  const projects = await loadProjects(sb, cid);
  const pname = new Map(projects.map((x) => [x.ref, x.name]));
  const list = (tks ?? []).map((x) => {
    const tt = totals({ tax_rate: Number(x.tax_rate), contingency_pct: Number(x.contingency_pct), fee_pct: Number(x.fee_pct), livable_sf: null, gross_sf: null }, byTk.get(x.id as string) ?? []);
    const ref = x.project_ref as string;
    return { id: x.id as string, project: ref, project_name: pname.get(ref) ?? ref, name: x.name as string, status: x.status as string, lines: tt.lines, total_cents: tt.total, updated_at: String(x.updated_at) };
  });
  const defaults = await loadSettings(sb, cid, ctx.active.name);
  const pick = project && PROJ.test(project) && pname.has(project) ? project : "";
  return new NextResponse(estimatesPage({ nonce, lang, wall, projects, list, defaults, pick }), { headers: HTML });
}
