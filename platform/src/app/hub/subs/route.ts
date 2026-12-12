import { headers } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";
import { getCtx } from "@/lib/context";
import { withStaffMenu } from "@/lib/menu-server";
import { getLang, langPickerUrl, needsLangChoice } from "@/lib/i18n/server";
import { effectiveBackground } from "@/lib/branding";
import { subsMessage, subsPage, type ProjectName, type SubRow } from "@/hub/subs";
import { SUBS_COLL } from "@/lib/subs-core";

export const dynamic = "force-dynamic";
const HTML = { "content-type": "text/html; charset=utf-8", "cache-control": "private, no-store" };

// Subcontractors (src/hub/subs.ts): the company's directory of subs, suppliers, designers / engineers and towns.
// Staff only: the cards come from hub_docs subs/* through hub_read, which the database gives only to the company's
// staff; guests (Portals: clients, subs, architects) have no company of their own and get a 404 with nothing in it.
// Edit / Add only for people the database lets write subs/* (private.hub_can_write: the money people).
export async function GET(req: NextRequest) {
  const ctx = await getCtx();
  const site = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000";
  if (await needsLangChoice()) return NextResponse.redirect(new URL(langPickerUrl(req.nextUrl.pathname + req.nextUrl.search), site));
  const lang = await getLang();
  const wall = effectiveBackground(ctx.active?.branding ?? {}, ctx.prefs.background).replace(/[<>]/g, "");
  if (!ctx.active) return new NextResponse(subsMessage(lang, wall, "noAccess"), { status: 404, headers: HTML });
  const sb = await supabaseServer();
  const nonce0 = (await headers()).get("x-nonce") ?? "";
  // the one menu instead of the back pill (owner 2026-12-11; src/hub/sitemenu.ts)
  const M = (h: string) => withStaffMenu(h, { sb, ctx, lang, path: "/hub/subs", nonce: nonce0 });
  const cid = ctx.active.id;
  const [subs, projects] = await Promise.all([
    sb.rpc("hub_read", { p_company: cid, p_parent: SUBS_COLL }),
    sb.rpc("hub_read", { p_company: cid, p_parent: "projects" }),
  ]);
  if (subs.error || projects.error) return new NextResponse(await M(subsMessage(lang, wall, "error")), { status: 503, headers: HTML });
  const rows = ((subs.data ?? []) as { doc_id: string; data: unknown }[])
    .filter((r) => r.data && typeof r.data === "object" && !Array.isArray(r.data))
    .map((r) => ({ id: r.doc_id, data: r.data }) as SubRow);
  const names: ProjectName[] = ((projects.data ?? []) as { doc_id: string; data: { name?: unknown } | null }[])
    .map((r) => ({ id: r.doc_id, name: typeof r.data?.name === "string" ? r.data.name : r.doc_id }));
  const canEdit = ctx.active.role !== "field" || (await sb.rpc("my_money", { p_company: cid })).data === true;
  const nonce = (await headers()).get("x-nonce") ?? "";
  return new NextResponse(await M(subsPage({ nonce, lang, wall, rows, projects: names, canEdit })), { headers: HTML });
}
