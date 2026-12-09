import { headers } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";
import { getCtx } from "@/lib/context";
import { getLang, langPickerUrl, needsLangChoice } from "@/lib/i18n/server";
import { effectiveBackground } from "@/lib/branding";
import { isManager } from "@/lib/roles";
import { loadProjects } from "@/lib/estimator/data";
import { wtListPage, wtMessagePage, wtPortalListPage, wtViewerPage, type WtDoc, type WtRow } from "@/hub/walkthrough";

export const dynamic = "force-dynamic";
const HTML = { "content-type": "text/html; charset=utf-8", "cache-control": "private, no-store" };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const PROJ = /^[A-Za-z0-9_.~:@+-]{1,200}$/;
const FILE = /^[0-9a-f]{32}$/;
const COLS = "id, project_ref, title, status, client_shared, look, source, archived_at, updated_at, ai_cost_usd, ai_calls, warnings";

// /hub/walkthrough                    staff: the Walkthroughs page (build for owner/admin/office; the completed list for all
//                                     staff as row-level security allows). ?project=<ref> preselects, ?view=build|done.
// /hub/walkthrough?id=<id>            the viewer (staff: any walkthrough they may read; drafts say so on screen)
// /hub/walkthrough?guest=<company>    a client's own "Walkthrough" page in their portal (Reviewed + shared only), &id= opens one
// Before migration 0035 is applied the page says "not set up yet" and nothing else changes.
export async function GET(req: NextRequest) {
  const ctx = await getCtx();
  const site = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000";
  if (await needsLangChoice()) return NextResponse.redirect(new URL(langPickerUrl(req.nextUrl.pathname + req.nextUrl.search), site));
  const lang = await getLang();
  const sp = req.nextUrl.searchParams;
  const id = sp.get("id"), guestCo = sp.get("guest");
  const nonce = (await headers()).get("x-nonce") ?? "";
  const sb = await supabaseServer();

  // ---- a client in their portal (0024): only through their own sign-in, only what the office shared with them
  const portalCos = [...new Set(ctx.guestOf.filter((g) => g.portal_id).map((g) => g.company_id))];
  const company = guestCo && UUID.test(guestCo) && portalCos.includes(guestCo) ? guestCo : !ctx.active && portalCos.length ? portalCos[0] : null;
  if (company) {
    const guest = ctx.guestOf.find((g) => g.company_id === company);
    const wall = effectiveBackground(guest?.company_branding ?? {}, ctx.prefs.background).replace(/[<>]/g, "");
    if (id) {
      if (!UUID.test(id)) return new NextResponse(wtMessagePage(lang, wall, "noAccess"), { status: 404, headers: HTML });
      const { data } = await sb.rpc("walkthrough_portal_get", { p_company: company, p_id: id });
      const w = data as { title: string; project: string; model: unknown } | null;
      if (!w || !w.model) return new NextResponse(wtMessagePage(lang, wall, "noAccess"), { status: 404, headers: HTML });
      return new NextResponse(wtViewerPage({ nonce, lang, title: w.title, project: w.project, model: w.model, draft: false,
        back: `/hub/walkthrough?guest=${encodeURIComponent(company)}` }), { headers: HTML });
    }
    const { data, error } = await sb.rpc("walkthrough_portal_list", { p_company: company });
    if (error) return new NextResponse(wtMessagePage(lang, wall, "noAccess"), { status: 404, headers: HTML });
    return new NextResponse(wtPortalListPage({ lang, wall, company, rows: (data ?? []) as { id: string; title: string; project: string }[] }), { headers: HTML });
  }

  // ---- staff
  if (!ctx.active) return NextResponse.redirect(new URL("/hub", site));
  const cid = ctx.active.id;
  const wall = effectiveBackground(ctx.active.branding ?? {}, ctx.prefs.background).replace(/[<>]/g, "");
  const manager = isManager(ctx.active.role);
  if (id) {
    if (!UUID.test(id)) return new NextResponse(wtMessagePage(lang, wall, "noAccess"), { status: 404, headers: HTML });
    const { data, error } = await sb.from("walkthrough_models").select("id, project_ref, title, status, archived_at, model").eq("company_id", cid).eq("id", id).maybeSingle();
    if (error) return new NextResponse(wtMessagePage(lang, wall, "notSetUp"), { status: 503, headers: HTML });
    if (!data) return new NextResponse(wtMessagePage(lang, wall, "noAccess"), { status: 404, headers: HTML });
    const projects = await loadProjects(sb, cid);
    const ref = String(data.project_ref ?? "");
    return new NextResponse(wtViewerPage({ nonce, lang, title: String(data.title), project: projects.find((p) => p.ref === ref)?.name ?? ref, model: data.model,
      draft: data.status !== "reviewed", back: `/hub/walkthrough?view=done${ref ? `&project=${encodeURIComponent(ref)}` : ""}` }), { headers: HTML });
  }
  const { data: rows, error } = await sb.from("walkthrough_models").select(COLS).eq("company_id", cid).order("updated_at", { ascending: false }).limit(1000);
  if (error) return new NextResponse(wtMessagePage(lang, wall, "notSetUp"), { status: 503, headers: HTML });
  const projects = await loadProjects(sb, cid);
  const project = sp.get("project");
  const pick = project && PROJ.test(project) && projects.some((p) => p.ref === project) ? project : "";
  const v = sp.get("view");
  const view = v === "build" || v === "done" ? v : manager ? "build" : "done";
  return new NextResponse(wtListPage({ nonce, lang, wall, manager, projects, rows: (rows ?? []) as unknown as WtRow[], pick, view,
    docs: manager ? await pdfDocs(sb, cid, projects) : [] }), { headers: HTML });
}

// The PDFs on every project's Documents, for "From this project's Documents" in the build form. hub_docs has no direct
// read (0003), so through hub_read per project like the Hub itself; walkthrough_save checks the pick again (not money,
// on that project, a stored PDF).
async function pdfDocs(sb: Awaited<ReturnType<typeof supabaseServer>>, cid: string, projects: { ref: string }[]): Promise<WtDoc[]> {
  const out: WtDoc[] = [];
  const lists = await Promise.all(projects.slice(0, 300).map((p) =>
    sb.rpc("hub_read", { p_company: cid, p_parent: `projects/${p.ref}/documents` }).then((r) => ({ project: p.ref, rows: (r.data ?? []) as { doc_id: string; data: Record<string, unknown> }[] }))));
  for (const { project, rows } of lists) for (const d of rows) {
    const atts = Array.isArray(d.data?.attachments) ? d.data.attachments as Record<string, unknown>[] : [];
    for (const a of atts) {
      if (!a || typeof a !== "object") continue;
      const file = typeof a.id === "string" && FILE.test(a.id) ? a.id : typeof a.url === "string" ? (a.url.match(/^\/_blob\/([0-9a-f]{32})$/) ?? [])[1] : undefined;
      const name = typeof a.name === "string" ? a.name : "";
      const type = typeof a.contentType === "string" ? a.contentType : "";
      if (!file || !(type === "application/pdf" || /\.pdf$/i.test(name))) continue;
      out.push({ project, doc: d.doc_id, title: typeof d.data?.title === "string" ? d.data.title : d.doc_id, file, name: name || "plans.pdf" });
    }
  }
  return out.slice(0, 1000);
}
