import { headers } from "next/headers";
import { withOfflineLine } from "@/lib/offline-line";   // speed step 2: money pages say when they can't save
import { NextResponse, type NextRequest } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";
import { getCtx } from "@/lib/context";
import { withStaffMenu } from "@/lib/menu-server";
import { getLang, langPickerUrl, needsLangChoice } from "@/lib/i18n/server";
import { effectiveBackground } from "@/lib/branding";
import { billsMessage, billsPage, mergeSupplierBills, type ApBillsDoc, type ApSheetTile, type SupplierBillsDoc } from "@/hub/bills";

export const dynamic = "force-dynamic";
const HTML = { "content-type": "text/html; charset=utf-8", "cache-control": "private, no-store" };

// Unpaid Bills (src/hub/bills.ts): the Hub's Unpaid Bills / Overdue tiles open this page. Money: the list comes from
// hub_docs ops/apbills through hub_read, which the database gives only to staff with the money switch (owner, admin,
// office, or field with "Can handle money"); guests (Portals) are not staff and get nothing.
export async function GET(req: NextRequest) {
  const ctx = await getCtx();
  const site = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000";
  if (await needsLangChoice()) return NextResponse.redirect(new URL(langPickerUrl(req.nextUrl.pathname + req.nextUrl.search), site));
  const lang = await getLang();
  const wall = effectiveBackground(ctx.active?.branding ?? {}, ctx.prefs.background).replace(/[<>]/g, "");
  // signed out: the middleware already sends people to /login; a guest with no company of their own: not for them
  if (!ctx.active) return new NextResponse(billsMessage(lang, wall, "noAccess"), { status: 404, headers: HTML });
  const sb = await supabaseServer();
  const nonce0 = (await headers()).get("x-nonce") ?? "";
  // the one menu instead of the back pill (owner 2026-12-11; src/hub/sitemenu.ts)
  const M = (h: string) => withStaffMenu(h, { sb, ctx, lang, path: "/hub/bills", nonce: nonce0 });
  const cid = ctx.active.id;
  const money = (await sb.rpc("my_money", { p_company: cid })).data === true;
  if (!money) return new NextResponse(await M(billsMessage(lang, wall, "noAccess")), { status: 403, headers: HTML });
  const { data, error } = await sb.rpc("hub_read", { p_company: cid, p_parent: "ops" });
  if (error) return new NextResponse(await M(billsMessage(lang, wall, "empty")), { status: 503, headers: HTML });
  const ops = new Map(((data ?? []) as { doc_id: string; data: unknown }[]).map((r) => [r.doc_id, r.data]));
  const sheetDoc = ops.get("apbills") as ApBillsDoc | undefined;
  if (!sheetDoc || !Array.isArray(sheetDoc.bills)) return new NextResponse(await M(billsMessage(lang, wall, "empty")), { headers: HTML });
  // supplier materials (ops/supplierbills, same money record rules): per-job supplier rows replace the statement row
  const doc = mergeSupplierBills(sheetDoc, (ops.get("supplierbills") ?? null) as SupplierBillsDoc);
  const sheet = ops.get("apsheet") as { total?: unknown; syncedAt?: unknown } | undefined;
  const tile: ApSheetTile = sheet && typeof sheet.total === "number" ? { total: sheet.total, syncedAt: typeof sheet.syncedAt === "string" ? sheet.syncedAt : undefined } : null;
  const project = req.nextUrl.searchParams.get("project");
  const nonce = (await headers()).get("x-nonce") ?? "";
  return new NextResponse(withOfflineLine(await M(billsPage({ nonce, lang, wall, doc, tile, project: project && project.length <= 200 ? project : null })), nonce, lang), { headers: HTML });
}
