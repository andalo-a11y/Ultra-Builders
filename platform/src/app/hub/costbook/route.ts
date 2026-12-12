import { headers } from "next/headers";
import { withOfflineLine } from "@/lib/offline-line";   // speed step 2: money pages say when they can't save
import { NextResponse, type NextRequest } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";
import { getCtx } from "@/lib/context";
import { withStaffMenu } from "@/lib/menu-server";
import { getLang, langPickerUrl, needsLangChoice } from "@/lib/i18n/server";
import { effectiveBackground } from "@/lib/branding";
import { isManager } from "@/lib/roles";
import { loadSettings, type ObsRow, type RateRow } from "@/lib/estimator/data";
import { getBook, type Book } from "@/lib/estimator/book";
import { queryBook, parseQuery, QUERY_TABS } from "@/lib/estimator/book-query";
import { DIVISIONS } from "@/lib/estimator/model";
import { costbookPage, messagePage, type CostbookView } from "@/hub/estimator";
import { costbookBookPage, CB_TABS, CB_STAFF_TABS, type CbTab } from "@/hub/costbook";

export const dynamic = "force-dynamic";
const HTML = { "content-type": "text/html; charset=utf-8", "cache-control": "private, no-store" };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const OBS_COLS = "id, item_id, source_kind, source_ref, vendor, own_crew, project_label, observed_on, description, qty, unit, unit_raw, unit_cost, line_total, tax_rate, confidence, match_note, status";

// The cost book (/hub/costbook). Who: every staff member of the company (owner decision 2026-12-09, migration 0036,
// DATA-MAP §8v); the database decides what each person reads. Staff without the money switch get Unit Rates, Line
// Items, Vendors, the item pages and the review list read-only: Labor & Equipment, Sources & Tax and Defaults come from
// estimator_settings (money people only). Until 0036 runs they read no rows, so they keep getting "no access".
// Guests (subs, clients, architects) have no active company here and never reach it. Pages:
//  - the main page = the Master Cost Book artifact's layout (src/hub/costbook.ts): Unit Rates, Labor & Equipment, Line
//    Items, Vendors, Sources & Tax (#tab or ?tab=), from the whole book (src/lib/estimator/book.ts), sent a page of
//    rows at a time (src/lib/estimator/book-query.ts, ./rows);
//  - ?item=<id>: one item's price history and chart; ?tab=review: the review queue (everyone with money sees it, only
//    office/admin can decide — the database checks that too); ?tab=settings: the estimate defaults and "New item".
// A database error is shown as "didn't load", never as an empty book (2026-12-09: the old list's view ran past the 8 s
// limit on the live site and the page quietly said "No items match").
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
  const M = (h: string) => withStaffMenu(h, { sb, ctx, lang, path: "/hub/costbook", nonce: nonce0 });
  const cid = ctx.active.id;
  const money = (await sb.rpc("my_money", { p_company: cid })).data === true;
  const sp = req.nextUrl.searchParams;
  const tabQ = sp.get("tab") ?? "";
  if (!money) {
    // staff without the money switch: only once the database lets them read the book (0036), never the defaults
    const { data: one } = await sb.from("cost_items").select("id").eq("company_id", cid).limit(1);
    if (!one?.length || tabQ === "settings") return new NextResponse(await M(messagePage(lang, wall, "noAccess")), { status: 403, headers: HTML });
  }
  const itemId = sp.get("item");
  const nonce = (await headers()).get("x-nonce") ?? "";
  const [settings, { count: pending }] = await Promise.all([
    loadSettings(sb, cid, ctx.active.name),
    sb.from("cost_observations").select("id", { count: "exact", head: true }).eq("company_id", cid).eq("status", "pending"),
  ]);

  if (itemId || tabQ === "review" || tabQ === "settings") {
    const v: CostbookView = { nonce, lang, wall, manager: isManager(ctx.active.role), money, tab: tabQ === "settings" ? "settings" : "review", pending: pending ?? 0,
      item: null, queue: [], settings, divs: Object.keys(DIVISIONS) };
    if (itemId) {
      if (!UUID.test(itemId)) return new NextResponse(await M(messagePage(lang, wall, "notFound")), { status: 404, headers: HTML });
      const { data: it } = await sb.from("cost_items").select("id, name, unit, div, category").eq("company_id", cid).eq("id", itemId).maybeSingle();
      if (!it) return new NextResponse(await M(messagePage(lang, wall, "notFound")), { status: 404, headers: HTML });
      const [{ data: rate }, { data: hist }] = await Promise.all([
        sb.from("cost_item_rates").select("*").eq("company_id", cid).eq("item_id", itemId).maybeSingle(),
        sb.from("cost_observations").select(OBS_COLS).eq("company_id", cid).eq("item_id", itemId).eq("status", "accepted").order("observed_on", { ascending: false }).limit(500),
      ]);
      v.item = { item: it as never, rate: (rate as RateRow | null) ?? null, history: (hist ?? []) as ObsRow[] };
    } else if (v.tab === "review") {
      const { data } = await sb.from("cost_observations").select(OBS_COLS).eq("company_id", cid).eq("status", "pending").order("created_at").limit(200);
      const rows = (data ?? []) as ObsRow[], ids = [...new Set(rows.map((r) => r.item_id).filter(Boolean))] as string[];
      const { data: items } = ids.length ? await sb.from("cost_items").select("id, name").in("id", ids) : { data: [] as { id: string; name: string }[] };
      v.queue = rows.map((r) => ({ ...r, item_name: (items ?? []).find((i) => i.id === r.item_id)?.name ?? null }));
    }
    return new NextResponse(withOfflineLine(await M(costbookPage(v)), nonce, lang), { headers: HTML });
  }

  const allowed: readonly string[] = money ? CB_TABS : CB_STAFF_TABS;
  const tab: CbTab = allowed.includes(tabQ) ? (tabQ as CbTab) : "rates";
  let book: Book | null = null, failed = false;
  try {
    book = await getBook(sb, cid, settings, new Date().toISOString().slice(0, 10), money);
    if (!book.meta.rows && !book.rates.length) book = null;
  } catch (e) {
    failed = true;
    console.error("costbook: load failed", (e as { message?: string })?.message ?? e);
  }
  // the first page of rows for the tab asked for (Unit Rates when it is Labor or Sources), so the page draws at once;
  // the page's script asks /hub/costbook/rows for the rest (speed step 1)
  const q = new URLSearchParams({ tab: (QUERY_TABS as readonly string[]).includes(tab) ? tab : "rates" });
  const first = book ? queryBook(book, parseQuery(q)) : null;
  const page = costbookBookPage({ nonce, lang, wall, company: ctx.active.name, tab, pending: pending ?? 0, money, book, failed, first,
    labor: money ? settings.labor_rates : [], taxes: money ? settings.tax_rates : [], sources: money ? settings.sources : [] });
  return new NextResponse(withOfflineLine(await M(page), nonce, lang), { status: failed ? 503 : 200, headers: HTML });
}
