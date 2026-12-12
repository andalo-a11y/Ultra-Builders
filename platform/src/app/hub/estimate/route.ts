import { headers } from "next/headers";
import { withOfflineLine } from "@/lib/offline-line";   // speed step 2: money pages say when they can't save
import { NextResponse, type NextRequest } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";
import { getCtx } from "@/lib/context";
import { withStaffMenu } from "@/lib/menu-server";
import { getLang, langPickerUrl, needsLangChoice } from "@/lib/i18n/server";
import { effectiveBackground } from "@/lib/branding";
import { isManager } from "@/lib/roles";
import { loadEstimate, loadProject, loadProjects, loadSettings } from "@/lib/estimator/data";
import { totals, type Line } from "@/lib/estimator/model";
import { estimatePage, estimatesPage, messagePage, type Proposal } from "@/hub/estimator";
import { HUB_DEFAULT_CATEGORIES, HUB_PROJECT_TYPES } from "@/hub/projectdefaults";
import { SELECTS_SCRIPT, SELECTS_STYLE } from "@/hub/selects";
import { companyLineNames, companyRules, linesOf, projectInfo } from "@/lib/budget-lines";
import { BL } from "@/hub/budgetlink-core";
import type { SupabaseClient } from "@supabase/supabase-js";

// The Hub's proposals (projects/<ref>/estimates) of some projects, read through hub_read as the signed-in person.
async function proposalsOf(sb: SupabaseClient, cid: string, projects: { ref: string; name: string }[]): Promise<Proposal[]> {
  const out = await Promise.all(projects.map(async (p) => {
    const { data } = await sb.rpc("hub_read", { p_company: cid, p_parent: `projects/${p.ref}/estimates` });
    return ((data ?? []) as { doc_id: string; data: Record<string, unknown> }[])
      .filter((r) => r.data && typeof r.data === "object" && !Array.isArray(r.data))
      .map((r) => ({ id: r.doc_id, project: p.ref, project_name: p.name, data: r.data }));
  }));
  return out.flat();
}

export const dynamic = "force-dynamic";
const HTML = { "content-type": "text/html; charset=utf-8", "cache-control": "private, no-store" };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const PROJ = /^[A-Za-z0-9_.~:@+-]{1,200}$/;

// /hub/estimate?id=<estimate>   one estimate (grid, markups, notes, exports)
// /hub/estimate                 the one Estimate / Takeoff page (owner 2026-12-09): project dropdown, New project, Cost Book,
//                               Takeoff | Estimates & Proposals. ?project=<ref> preselects, ?view=takeoff|proposals picks
//                               the switch, ?takeoff=<id>&add=1 opens "Add a proposal" linked to that takeoff,
//                               ?plan=<document> preselects that plan set for "Start takeoff" (AI takeoff, 0044)
// Money people only: the my_money switch here, and row-level security in the database for every row shown.
export async function GET(req: NextRequest) {
  const ctx = await getCtx();
  const site = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000";
  if (await needsLangChoice()) return NextResponse.redirect(new URL(langPickerUrl(req.nextUrl.pathname + req.nextUrl.search), site));
  const lang = await getLang();
  const wall = effectiveBackground(ctx.active?.branding ?? {}, ctx.prefs.background).replace(/[<>]/g, "");
  if (!ctx.active) return new NextResponse(messagePage(lang, wall, "noAccess"), { status: 404, headers: HTML });
  const sb = await supabaseServer();
  const nonce0 = (await headers()).get("x-nonce") ?? "";
  // the one menu instead of the back pill (owner 2026-12-11; src/hub/sitemenu.ts)
  const M = (h: string) => withStaffMenu(h, { sb, ctx, lang, path: "/hub/estimate", nonce: nonce0 });
  const cid = ctx.active.id;
  const money = (await sb.rpc("my_money", { p_company: cid })).data === true;
  if (!money) return new NextResponse(await M(messagePage(lang, wall, "noAccess")), { status: 403, headers: HTML });
  const nonce = (await headers()).get("x-nonce") ?? "";
  const id = req.nextUrl.searchParams.get("id"), project = req.nextUrl.searchParams.get("project");
  if (id && UUID.test(id)) {
    const est = await loadEstimate(sb, cid, id).catch(() => null);
    if (!est) return new NextResponse(await M(messagePage(lang, wall, "notFound")), { status: 404, headers: HTML });
    const p = await loadProject(sb, cid, est.takeoff.project_ref);
    const project = p ?? { ref: est.takeoff.project_ref, name: est.takeoff.project_ref, address: "" };
    // the proposals linked to this takeoff (owner 2026-12-09: "a takeoff can show its linked proposals")
    const linked = (await proposalsOf(sb, cid, [project])).filter((x) => x.data.takeoffId === est.takeoff.id);
    return new NextResponse(withOfflineLine(await M(estimatePage({ nonce, lang, wall, takeoff: est.takeoff, lines: est.lines, notes: est.notes, manager: isManager(ctx.active.role),
      project, proposals: linked })), nonce, lang), { headers: HTML });
  }
  // The general "Estimate / takeoff" page (owner 2026-12-08): every estimate, a project filter (projects that have one),
  // and "New estimate" with a project dropdown. ?project=<ref> only preselects that project.
  const { data: tks } = await sb.from("takeoffs").select("id, project_ref, name, status, tax_rate, contingency_pct, fee_pct, updated_at").eq("company_id", cid).order("updated_at", { ascending: false }).limit(500);
  const lines: (Line & { takeoff_id: string })[] = [];
  for (let from = 0; (tks ?? []).length && from < 200000; from += 1000) {
    const { data } = await sb.from("takeoff_lines").select("takeoff_id, line_id, csi, category, qty, rate_cents, basis, removed_reason").eq("company_id", cid).order("id").range(from, from + 999);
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
  const v = req.nextUrl.searchParams.get("view"), tk = req.nextUrl.searchParams.get("takeoff");
  const view = v === "proposals" || v === "takeoff" ? v : "";
  const addFor = req.nextUrl.searchParams.get("add") === "1" && tk && UUID.test(tk) && list.some((x) => x.id === tk) ? tk : "";
  const proposals = await proposalsOf(sb, cid, projects);
  // budget link (owner 2026-12-11): the proposal form's "Budget line" lists the project's REAL lines, and a linked
  // takeoff only suggests the line its trade maps to (the approved trade map + the company's own rules; never a guess)
  const [pinfo, rules, lpNames] = await Promise.all([projectInfo(sb, cid), companyRules(sb, cid), companyLineNames(sb, cid)]);
  const plines = pinfo.lines;
  const tkLine: Record<string, string> = {};
  for (const x of tks ?? []) {
    const sug = BL.suggest(byTk.get(x.id as string) ?? [], plines[x.project_ref as string] ?? linesOf(null), rules) as string;
    if (sug) tkLine[x.id as string] = sug;
  }
  // AI takeoff (0044): ?plan=<document> (from the Hub's Plans tab) preselects that plan set; owner/admin/office start one
  const plan = req.nextUrl.searchParams.get("plan") ?? "";
  const ai = { manager: isManager(ctx.active.role), plan: PROJ.test(plan) ? plan : "" };
  return new NextResponse(withOfflineLine(await M(estimatesPage({ nonce, lang, wall, projects, list, defaults, pick, view, proposals, addFor, ai,
    cats: HUB_DEFAULT_CATEGORIES, types: HUB_PROJECT_TYPES, lines: plines, tkLine,
    // the "Budget line" type-ahead (owner 2026-12-11): the company list, bank-budget projects, who may remove a name
    lp: { names: lpNames.names, bank: pinfo.bank, manager: isManager(ctx.active.role) }, selects: { style: SELECTS_STYLE, script: SELECTS_SCRIPT } })), nonce, lang), { headers: HTML });
}
