import { headers } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";
import { getCtx } from "@/lib/context";
import { withStaffMenu } from "@/lib/menu-server";
import { getLang, langPickerUrl, needsLangChoice } from "@/lib/i18n/server";
import { effectiveBackground } from "@/lib/branding";
import { withOfflineLine } from "@/lib/offline-line";
import { leadsMessage, leadsPage, type Row } from "@/hub/leads";
import { CONTACT_COLL, denverToday, LEAD_COLL } from "@/lib/leads-core";

export const dynamic = "force-dynamic";
const HTML = { "content-type": "text/html; charset=utf-8", "cache-control": "private, no-store" };
const MANAGERS = new Set(["owner", "admin", "office"]);

// Leads (src/hub/leads.ts; plan docs/plans/leads.md, owner OK 2026-12-14). Owner / admin / office only (0055: the
// database gives leads/* and lead_contacts/* to nobody else). Field crew, guests (Portals: clients, subs, architects)
// and people with no company get a 404 with nothing in it, the same answer as a page that doesn't exist.
export async function GET(req: NextRequest) {
  const ctx = await getCtx();
  const site = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000";
  if (await needsLangChoice()) return NextResponse.redirect(new URL(langPickerUrl(req.nextUrl.pathname + req.nextUrl.search), site));
  const lang = await getLang();
  const wall = effectiveBackground(ctx.active?.branding ?? {}, ctx.prefs.background).replace(/[<>]/g, "");
  if (!ctx.active || !MANAGERS.has(ctx.active.role)) return new NextResponse(leadsMessage(lang, wall, "noAccess"), { status: 404, headers: HTML });
  const sb = await supabaseServer();
  const nonce = (await headers()).get("x-nonce") ?? "";
  const M = (h: string) => withStaffMenu(h, { sb, ctx, lang, path: "/hub/leads", nonce });
  const { data, error } = await sb.rpc("hub_read_many", { p_company: ctx.active.id, p_parents: [LEAD_COLL, CONTACT_COLL] });
  if (error) return new NextResponse(await M(leadsMessage(lang, wall, "error")), { status: 503, headers: HTML });
  const lists = (data ?? {}) as Record<string, { id: string; data: unknown; v: number }[]>;
  const rows = (k: string): Row[] => (lists[k] ?? []).filter((r) => r && typeof r.id === "string" && r.data && typeof r.data === "object" && !Array.isArray(r.data))
    .map((r) => ({ id: r.id, v: Number(r.v) || 0, data: r.data as Row["data"] }));
  const html = leadsPage({ nonce, lang, wall, leads: rows(LEAD_COLL), contacts: rows(CONTACT_COLL), today: denverToday(), me: ctx.name ?? "" });
  return new NextResponse(withOfflineLine(await M(html), nonce, lang, "leads"), { headers: HTML });
}
