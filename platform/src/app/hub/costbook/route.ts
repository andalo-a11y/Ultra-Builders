import { headers } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";
import { getCtx } from "@/lib/context";
import { getLang, langPickerUrl, needsLangChoice } from "@/lib/i18n/server";
import { effectiveBackground } from "@/lib/branding";
import { isManager } from "@/lib/roles";
import { loadSettings, type ObsRow, type RateRow } from "@/lib/estimator/data";
import { DIVISIONS } from "@/lib/estimator/model";
import { costbookPage, messagePage, PAGE_SIZE, type CostbookView } from "@/hub/estimator";

export const dynamic = "force-dynamic";
const HTML = { "content-type": "text/html; charset=utf-8", "cache-control": "private, no-store" };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const OBS_COLS = "id, item_id, source_kind, source_ref, vendor, own_crew, project_label, observed_on, description, qty, unit, unit_raw, unit_cost, line_total, tax_rate, confidence, match_note, status";

// The cost book (/hub/costbook): items with their price range and trend (?q= &div= &page=), one item's price history and
// chart (?item=), the review queue (?tab=review; everyone with money sees it, only office/admin can decide — the database
// checks that too), labor and tax rates (?tab=labor) and the estimate defaults (?tab=settings).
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
  const sp = req.nextUrl.searchParams;
  const tabQ = sp.get("tab"), tab: CostbookView["tab"] = tabQ === "review" || tabQ === "labor" || tabQ === "settings" ? tabQ : "items";
  const q = (sp.get("q") ?? "").slice(0, 80), div = /^[0-9]{2}$/.test(sp.get("div") ?? "") ? sp.get("div")! : "";
  const page = Math.max(1, Math.min(10000, Number(sp.get("page")) || 1));
  const itemId = sp.get("item");
  const settings = await loadSettings(sb, cid, ctx.active.name);
  const { count: pending } = await sb.from("cost_observations").select("id", { count: "exact", head: true }).eq("company_id", cid).eq("status", "pending");
  const v: CostbookView = { nonce: (await headers()).get("x-nonce") ?? "", lang, wall, manager: isManager(ctx.active.role), tab, q, div, page, total: 0, rates: [],
    pending: pending ?? 0, item: null, queue: [], settings, divs: Object.keys(DIVISIONS) };
  if (itemId && UUID.test(itemId)) {
    const { data: it } = await sb.from("cost_items").select("id, name, unit, div, category").eq("company_id", cid).eq("id", itemId).maybeSingle();
    if (!it) return new NextResponse(messagePage(lang, wall, "notFound"), { status: 404, headers: HTML });
    const { data: rate } = await sb.from("cost_item_rates").select("*").eq("company_id", cid).eq("item_id", itemId).maybeSingle();
    const { data: hist } = await sb.from("cost_observations").select(OBS_COLS).eq("company_id", cid).eq("item_id", itemId).eq("status", "accepted").order("observed_on", { ascending: false }).limit(500);
    v.item = { item: it as never, rate: (rate as RateRow | null) ?? null, history: (hist ?? []) as ObsRow[] };
  } else if (tab === "review") {
    const { data } = await sb.from("cost_observations").select(OBS_COLS).eq("company_id", cid).eq("status", "pending").order("created_at").limit(200);
    const rows = (data ?? []) as ObsRow[], ids = [...new Set(rows.map((r) => r.item_id).filter(Boolean))] as string[];
    const { data: items } = ids.length ? await sb.from("cost_items").select("id, name").in("id", ids) : { data: [] as { id: string; name: string }[] };
    v.queue = rows.map((r) => ({ ...r, item_name: (items ?? []).find((i) => i.id === r.item_id)?.name ?? null }));
  } else if (tab === "items") {
    let query = sb.from("cost_item_rates").select("*", { count: "exact" }).eq("company_id", cid).eq("retired", false);
    for (const w of q.toLowerCase().replace(/[%_,()]/g, " ").split(/\s+/).filter(Boolean).slice(0, 5)) query = query.ilike("name", `%${w}%`);
    if (div) query = query.eq("div", div);
    const { data, count } = await query.order("div").order("category").order("name").range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);
    v.rates = (data ?? []) as RateRow[]; v.total = count ?? 0;
  }
  return new NextResponse(costbookPage(v), { headers: HTML });
}
