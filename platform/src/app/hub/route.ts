import { headers } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";
import { ACTIVE_COMPANY_COOKIE, getCtx } from "@/lib/context";
import { HUB_PAGE } from "@/hub/page";
import { hubShim } from "@/hub/shim";
import { LOOK_STYLE } from "@/hub/look";
import { NAV_SCRIPT, NAV_STYLE } from "@/hub/nav";
import { LAYOUT_SCRIPT, LAYOUT_STYLE } from "@/hub/layout";
import { SORTABLE_JS } from "@/hub/sortable";
import { BOARD_SCRIPT, BOARD_STYLE } from "@/hub/board";
import { ADD_PROJECT_FLAG, ADD_PROJECT_SCRIPT } from "@/hub/addproject";
import { RFI_STYLE, rfiScript, withRfis } from "@/hub/rfis";
import { ATTACH_SCRIPT, ATTACH_STYLE, withAttachments } from "@/hub/attach";
import { GUESTS_STYLE, guestsScript, withGuests } from "@/hub/guests";
import { SHARE_BUTTON_SCRIPT, SHARE_BUTTON_STYLE } from "@/hub/share";
import { PICKER_SCRIPT, PICKER_STYLE } from "@/hub/picker";
import { SELECTS_SCRIPT, SELECTS_STYLE } from "@/hub/selects";
import { isManager } from "@/lib/roles";
import { effectiveBackground, isPhoto, logoUrl } from "@/lib/branding";
import { JOBCOST_SCRIPT, JOBCOST_STYLE, withJobCost } from "@/hub/jobcost";
import { ESTIMATOR_TAB_SCRIPT, ESTIMATOR_TAB_STYLE, withEstimator } from "@/hub/estimator";
import { HUB_I18N_SCRIPT, hubI18nHead } from "@/hub/i18n";
import { getLang } from "@/lib/i18n/server";
import { t, type Lang } from "@/lib/i18n";
import { PORTAL_STYLE, portalHead, portalScript, type PortalCfg } from "@/hub/portal";
import { langPickerUrl, needsLangChoice } from "@/lib/i18n/server";
import { assistantOn } from "@/lib/menu";
import { ASSISTANT_SCRIPT, ASSISTANT_STYLE } from "@/hub/assistant";
import { NOTES_SCRIPT, NOTES_STYLE, withNotes } from "@/hub/notes";
import { BILLS_LINK_SCRIPT, withBillsLink } from "@/hub/bills";
import { DRAWDRAFT_SCRIPT, DRAWDRAFT_STYLE, withDrawDraft } from "@/hub/drawdraft";
import { SUBS_LINK_STYLE, subsLinkScript } from "@/hub/subs";
import { CLOCK_STYLE, clockScript } from "@/hub/clock";
import { TODAY_STYLE, todayHtml, withToday, type TodayData } from "@/hub/today";
import { TOPBAR_SCRIPT, TOPBAR_STYLE } from "@/hub/topbar";
import { nameOf } from "@/lib/data";
import { isClosed, isOverdue } from "@/lib/format";
import type { Item } from "@/lib/types";
import type { SupabaseClient } from "@supabase/supabase-js";

// The Hub page with the Job Cost tab added (office roles only). null if the artifact changed the
// text the tab hooks into; the Hub then loads without the tab.
// The RFIs tab (all staff) goes in first; null if the artifact changed the text it hooks into (then no RFIs tab).
const HUB_WITH_RFIS = withRfis(HUB_PAGE);
// "From clients & subs" + "Add photos" (0020) hook into text the RFIs tab adds; null = the page loads without them.
const HUB_WITH_GUESTS = withGuests(HUB_WITH_RFIS);
// Readable notes, link chips, photo fallback and "Open ↗" on files (src/hub/notes.ts); its hooks are skipped if their text changed.
// The Unpaid Bills / Overdue tiles open the in-app Unpaid Bills page (/hub/bills, src/hub/bills.ts), not the sheet in Claude.
const HUB_BASE = withBillsLink(withNotes(withAttachments(HUB_WITH_GUESTS ?? HUB_WITH_RFIS ?? HUB_PAGE)));
const HUB_WITH_JOBCOST = withJobCost(HUB_BASE);
// The Estimate tab (src/hub/estimator.ts; money people only), on top of the Job Cost tab; null = the Hub loads without it.
const HUB_WITH_ESTIMATOR = withEstimator(HUB_WITH_JOBCOST);
// Staff pages also get "Company · Subcontractors" in the side menu (src/hub/subs.ts → /hub/subs); the portal page never does.
// "Prepare next draw" (money staff only): a draft for Nicole to check; the app never sends a draw.
const HUB_DD_BASE = withDrawDraft(HUB_BASE);
const HUB_DD_JOBCOST = withDrawDraft(HUB_WITH_JOBCOST);
const HUB_DD_ESTIMATOR = withDrawDraft(HUB_WITH_ESTIMATOR);

export const dynamic = "force-dynamic";

// The one addition to the Hub's page: a "Home" pill back to the website, styled like the Hub's own
// buttons (bottom-left on computers, above the bottom bar on phones). Plain HTML, no script.
const homeButton = (lang: Lang) => `<style>
#ub-home{position:fixed;left:22px;bottom:calc(22px + env(safe-area-inset-bottom,0px));z-index:45;display:flex;align-items:center;gap:8px;height:42px;padding:0 16px 0 12px;border-radius:999px;
background:rgba(14,14,16,.88);border:1px solid rgba(255,255,255,.12);color:#fff;font:500 14px "IBM Plex Sans",system-ui,sans-serif;text-decoration:none;box-shadow:0 10px 24px -10px rgba(0,0,0,.6)}
#ub-home:hover{background:rgba(32,31,34,.95)}#ub-home svg{width:16px;height:16px}
@media (max-width:760px){#ub-home{left:12px;bottom:calc(72px + env(safe-area-inset-bottom,0px));height:40px;width:40px;padding:0;justify-content:center}#ub-home span{display:none}}
@media print{#ub-home{display:none}}
</style><a id="ub-home" href="/home" title="${escHtml(t(lang, "hub.top.homeTip"))}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 18l-6-6 6-6"/></svg><span>${escHtml(t(lang, "hub.top.home"))}</span></a>`;
// The artifact page says "Ultra Builders" in four places; every company sees its own name instead (2026-12-06:
// a new company's Hub still said Ultra Builders). Each text is checked to occur once; if the artifact changes it,
// that spot is left as it is rather than guessing.
const escHtml = (t: string) => t.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const jsStr = (t: string) => JSON.stringify(t).replace(/</g, "\\u003c");
const initials = (n: string) => n.split(/\s+/).filter((w) => /^[\p{L}\p{N}]/u.test(w)).slice(0, 2).map((w) => [...w][0].toUpperCase()).join("") || "?";
function withCompanyName(html: string, name: string, logo: string | null = null, lang: Lang = "en") {
  const mySettings = escHtml(t(lang, "hub.top.mySettings"));
  const swaps: [string, string][] = [
    ["<title>Ultra Builders Projects", `<title>${escHtml(name)} Projects`],
    ['<span class="me" title="Ultra Builders, LLC" aria-hidden="true">UB</span>', `<a class="me${logo ? " has-logo" : ""}" href="/settings/me" title="${escHtml(name)} · ${mySettings}" aria-label="${mySettings}">${logo ? `<img src="${escHtml(logo)}" alt="">` : escHtml(initials(name))}</a>`],
    ['<h1 id="tb-name">Ultra Builders Projects', `<h1 id="tb-name">${escHtml(name)} Projects`],
    ['"Ultra Builders · All Projects"', jsStr(`${name} · All Projects`)],
    // since Spanish step 2 (scripts/hub-i18n-office.mjs) the company view header is built from the word list
    ['"Ultra Builders · " + LB("hub.m.co.all")', `${jsStr(`${name} · `)} + LB("hub.m.co.all")`],
  ];
  for (const [from, to] of swaps) if (html.split(from).length === 2) html = html.replace(from, () => to);
  return html;
}
// Same home-screen icon and app settings as the rest of the site.
const APP_HEAD = `<link rel="manifest" href="/manifest.webmanifest"><link rel="apple-touch-icon" href="/apple-touch-icon.png"><meta name="apple-mobile-web-app-capable" content="yes"><meta name="theme-color" content="#1b1a1d">`;

// Field staff can't see or change money (the database enforces that). Hide the money screens and
// buttons so they don't land on empty pages or buttons that only say "no permission".
const MONEY_TABS = ["invoices", "jobcost", "estimator", "estimates", "budget", "draws", "changes"];
const FIELD_VIEW = `<style>${MONEY_TABS.map((t) => `.tab[data-tab="${t}"]`).join(",")},#top-inv,.plink:has([data-p-link="invoices"]),.plink:has([data-p-link="estimates"]),.plink:has([data-p-link="changeOrders"]),#doc-co,#x-co-amt-w{display:none!important}</style>`;
const fieldHashGuard = (nonce: string) => `<script nonce="${nonce}">(function(){var m=${JSON.stringify(MONEY_TABS)};function g(){if(m.indexOf(location.hash.slice(1))>=0)history.replaceState(null,"","#overview");}g();addEventListener("hashchange",function(){if(m.indexOf(location.hash.slice(1))>=0){location.hash="overview";}});})();</script>`;

// The Project Hub: the Projects artifact's own page, unchanged, on top of this site's database.
export async function GET(req: NextRequest) {
  const ctx = await getCtx();
  const site = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000";
  // Never picked a language: "Choose your language" first, then back to the Hub (the browser keeps the #tab;
  // ?as= / ?project= / ?guest= ride along in next).
  if (await needsLangChoice()) return NextResponse.redirect(new URL(langPickerUrl(req.nextUrl.pathname + req.nextUrl.search), site));
  const portal = await portalHub(req, ctx);   // Portals (0024): clients, subs, architects, and "Open as them" (never the assistant)
  if (portal) return portal;
  if (!ctx.active) {
    // Signed in with the company's Google Workspace account but not on the team yet: let them in.
    const { data: joined } = await (await supabaseServer()).rpc("join_company_by_domain");
    if (typeof joined === "string") {
      const res = NextResponse.redirect(new URL("/hub", site));
      res.cookies.set(ACTIVE_COMPANY_COOKIE, joined, { path: "/", httpOnly: true, sameSite: "lax", secure: true, maxAge: 60 * 60 * 24 * 365 });
      return res;
    }
    return NextResponse.redirect(new URL("/onboarding", site));
  }
  const sb = await supabaseServer();
  const { error } = await sb.rpc("hub_last_sync", { p_company: ctx.active.id });
  if (error) return new NextResponse("The Project Hub isn't set up yet.", { status: 503 });
  const nonce = (await headers()).get("x-nonce") ?? "";
  const lang = await getLang();   // the person's language (profile, then this device); fixed words only
  // Field staff see no money tabs unless the office turned on their "Can handle money" switch (0009).
  const money = ctx.active.role !== "field" || (await sb.rpc("my_money", { p_company: ctx.active.id })).data === true;
  const field = !money;
  const manager = isManager(ctx.active.role);   // owner/admin/office: the Share button (share builder, 0018)
  const jobCost = !field && HUB_WITH_JOBCOST !== null;
  const estimator = jobCost && HUB_WITH_ESTIMATOR !== null;
  // function replacements: the inserted scripts contain "$" patterns that a plain string replacement would expand
  // the company's (or the person's own) background and the company logo (lib/branding.ts, Team → Look)
  const branding = ctx.active.branding ?? {};
  const wall = effectiveBackground(branding, ctx.prefs.background).replace(/[<>]/g, "");
  const look = `<style>.glass-bg{background:${isPhoto(wall) ? "linear-gradient(rgba(0,0,0,.3),rgba(0,0,0,.3))," : ""}${wall}!important}a.me.has-logo{background:#fff!important;overflow:hidden;padding:0}a.me.has-logo img{width:100%;height:100%;object-fit:cover;border-radius:50%;display:block}</style>`;
  // "Today" on the overview + the clock in the top bar (owner 2026-12-09: staff land here instead of Home)
  const today = await todayData(sb, ctx.active.id, ctx.userId, manager);
  const drawDraftHtml = money ? (estimator ? HUB_DD_ESTIMATOR : jobCost ? HUB_DD_JOBCOST : HUB_DD_BASE) : null;
  const drawDraft = drawDraftHtml !== null;
  const html = withToday(withCompanyName(drawDraftHtml ?? (estimator ? HUB_WITH_ESTIMATOR! : jobCost ? HUB_WITH_JOBCOST! : HUB_BASE), ctx.active.name, logoUrl(branding), lang), todayHtml(today, lang))
    .replace("<script>", () => `${field ? fieldHashGuard(nonce) : ""}<script nonce="${nonce}">${hubI18nHead(lang)}${ADD_PROJECT_FLAG}${hubShim(ctx.name)}</script><script nonce="${nonce}">`)
    .replace("</body>", () => `${homeButton(lang)}<script nonce="${nonce}">${BILLS_LINK_SCRIPT}</script><script nonce="${nonce}">${HUB_I18N_SCRIPT}</script>${jobCost ? `<script nonce="${nonce}">${JOBCOST_SCRIPT}</script>` : ""}${estimator ? `<script nonce="${nonce}">${ESTIMATOR_TAB_SCRIPT}</script>` : ""}${drawDraft ? `<script nonce="${nonce}">window.__ubMe=${JSON.stringify(ctx.name ?? "").replace(/</g, "\\u003c")};window.__ubOffice=${manager ? "true" : "false"};${DRAWDRAFT_SCRIPT}</script>` : ""}<script nonce="${nonce}">${NAV_SCRIPT}</script><script nonce="${nonce}">${subsLinkScript(lang)}</script><script nonce="${nonce}">${SORTABLE_JS}</script><script nonce="${nonce}">${LAYOUT_SCRIPT}</script><script nonce="${nonce}">${BOARD_SCRIPT}</script><script nonce="${nonce}">${ADD_PROJECT_SCRIPT}</script>${today.clock ? `<script nonce="${nonce}">${clockScript(today.clock)}</script>` : ""}<script nonce="${nonce}">${PICKER_SCRIPT}</script><script nonce="${nonce}">${SELECTS_SCRIPT}</script><script nonce="${nonce}">${ATTACH_SCRIPT}</script><script nonce="${nonce}">${NOTES_SCRIPT}</script>${HUB_WITH_RFIS ? `<script nonce="${nonce}">${rfiScript(ctx.name ?? "")}</script>` : ""}${HUB_WITH_GUESTS ? `<script nonce="${nonce}">${guestsScript(ctx.name ?? "")}</script>` : ""}${manager ? `<script nonce="${nonce}">${SHARE_BUTTON_SCRIPT}</script>` : ""}<script nonce="${nonce}">${TOPBAR_SCRIPT}</script></body>`)
    .replace("</head>", () => `${APP_HEAD}${LOOK_STYLE}${NAV_STYLE}${SUBS_LINK_STYLE}${LAYOUT_STYLE}${BOARD_STYLE}${PICKER_STYLE}${SELECTS_STYLE}${ATTACH_STYLE}${NOTES_STYLE}${HUB_WITH_RFIS ? RFI_STYLE : ""}${HUB_WITH_GUESTS ? GUESTS_STYLE : ""}${manager ? SHARE_BUTTON_STYLE : ""}${TODAY_STYLE}${today.clock ? CLOCK_STYLE : ""}${TOPBAR_STYLE}${look}${field ? FIELD_VIEW : jobCost ? JOBCOST_STYLE : ""}${drawDraft ? DRAWDRAFT_STYLE : ""}${estimator ? ESTIMATOR_TAB_STYLE : ""}</head>`);
  // The assistant's "✦ Ask" in the top bar (src/hub/assistant.ts), only for roles that have it (NEXT_PUBLIC_ASSISTANT_ROLES).
  const page = assistantOn(ctx.active.role)
    ? html.replace("</head>", () => `${ASSISTANT_STYLE}</head>`).replace("</body>", () => `<script nonce="${nonce}">${ASSISTANT_SCRIPT}</script></body>`)
    : html;
  return new NextResponse(page, {
    headers: { "content-type": "text/html; charset=utf-8", "cache-control": "private, no-store" },
  });
}

// What the "Today" boxes show (src/hub/today.ts), read as the signed-in person: the database's own rules apply.
// A part that can't be read (e.g. time tracking not set up) is left out.
async function todayData(sb: SupabaseClient, companyId: string, userId: string, manager: boolean): Promise<TodayData> {
  let onQ = sb.from("time_entries").select("user_id, project_name, clock_in").eq("company_id", companyId).is("clock_out", null).order("clock_in");
  if (!manager) onQ = onQ.eq("user_id", userId);
  const [on, items, notes] = await Promise.all([
    onQ.limit(200),
    sb.from("items").select("status, due_date, assignee_ids").eq("company_id", companyId).contains("assignee_ids", [userId]).limit(500),
    sb.from("guest_notes").select("project_id, title, status, projects(name)").eq("company_id", companyId).in("status", ["new", "seen"])
      .order("starts_on", { ascending: true, nullsFirst: false }).order("created_at").limit(30),
  ]);
  const rows = (on.data ?? []) as { user_id: string; project_name: string; clock_in: string }[];
  const mine = rows.find((r) => r.user_id === userId);
  let crew: TodayData["crew"] = null;
  if (manager && !on.error) {
    const ids = [...new Set(rows.map((r) => r.user_id))];
    const { data: prof } = ids.length ? await sb.from("profiles").select("id, full_name, email").in("id", ids) : { data: [] };
    const by = new Map((prof ?? []).map((p) => [p.id as string, p]));
    crew = rows.map((r) => ({ name: nameOf(by.get(r.user_id) as { full_name: string | null; email: string | null } | undefined), project: r.project_name }));
  }
  const open = ((items.data ?? []) as Pick<Item, "status" | "due_date">[]).filter((i) => !isClosed(i));
  const n = (notes.data ?? []) as unknown as { project_id: string; title: string; status: string; projects: { name: string } | null }[];
  return {
    clock: on.error ? null : { on: !!mine, project: mine?.project_name ?? "", since: mine?.clock_in ?? "" },
    crew,
    work: { open: open.length, overdue: open.filter(isOverdue).length },
    notes: n.map((x) => ({ title: x.title, project: x.projects?.name ?? "", projectId: x.project_id, isNew: x.status === "new" })),
    notesNew: n.filter((x) => x.status === "new").length,
  };
}

// ---------- Portals (0024; owner decisions 2026-12-07) ----------
// A client, sub or architect with a portal opens this same page (no active company of their own, or ?guest=<company>
// when they also work somewhere else). Owner / admin / office open it "as them" with ?as=<portal>. The data comes from
// /api/portal/read, which the database fills with only what their portal allows; src/hub/portal.ts shows only their
// screens and keeps the page read-only. Staff tools (board drag, layout, add project, share, staff inbox) are left out.
const HUB_GUEST = withNotes(withAttachments(HUB_WITH_RFIS ?? HUB_PAGE));
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
type Ctx = Awaited<ReturnType<typeof getCtx>>;
async function portalHub(req: NextRequest, ctx: Ctx): Promise<NextResponse | null> {
  const sp = req.nextUrl.searchParams;
  const as = sp.get("as"), guestCo = sp.get("guest"), wantRef = sp.get("project");
  const portalCos = [...new Set(ctx.guestOf.filter((g) => g.portal_id).map((g) => g.company_id))];
  let company: string | null = null, asPortal: string | null = null;
  if (as && UUID_RE.test(as) && ctx.active) asPortal = as;
  else if (guestCo && UUID_RE.test(guestCo) && portalCos.includes(guestCo)) company = guestCo;
  else if (!ctx.active && portalCos.length) company = portalCos[0];
  if (!company && !asPortal) return null;
  const sb = await supabaseServer();
  const { data, error } = asPortal
    ? await sb.rpc("portal_context_as", { p_portal: asPortal })
    : await sb.rpc("portal_context", { p_company: company! });
  if (error || !data) return new NextResponse("This portal isn't available to you.", { status: 404, headers: { "cache-control": "private, no-store" } });
  const c = data as { kind: PortalCfg["me"]["kind"]; name: string; org: string | null; company: PortalCfg["company"]; projects: PortalCfg["projects"] };
  const cfg: PortalCfg = {
    company: c.company, me: { name: c.name, org: c.org, kind: c.kind }, projects: c.projects ?? [],
    viewAs: asPortal ? { portal: asPortal, back: `/portals?portal=${asPortal}` } : null,
  };
  const nonce = (await headers()).get("x-nonce") ?? "";
  const lang = await getLang();
  const guest = c.company.id ? ctx.guestOf.find((g) => g.company_id === c.company.id) : undefined;
  const branding = asPortal ? ctx.active?.branding ?? {} : guest?.company_branding ?? {};
  const wall = effectiveBackground(branding, ctx.prefs.background).replace(/[<>]/g, "");
  const look = `<style>.glass-bg{background:${isPhoto(wall) ? "linear-gradient(rgba(0,0,0,.3),rgba(0,0,0,.3))," : ""}${wall}!important}</style>`;
  const read = asPortal ? `/api/portal/read?as=${asPortal}&` : `/api/portal/read?c=${c.company.id}&`;
  const act = !asPortal && c.kind === "sub" ? `/api/portal/act?c=${c.company.id}` : null;
  const shim = hubShim(c.org || c.name, { read, act, words: { viewOnly: t(lang, "hub.portal.viewOnly"), cantSave: t(lang, "hub.portal.cantSave") } });
  const want = wantRef && cfg.projects.some((p) => p.ref === wantRef) ? wantRef : null;
  const html = withCompanyName(HUB_GUEST, c.company.name, null, lang)
    .replace("<script>", () => `<script nonce="${nonce}">${portalHead(cfg, want)}${hubI18nHead(lang, true)}${shim}</script><script nonce="${nonce}">`)
    .replace("</body>", () => `<script nonce="${nonce}">${HUB_I18N_SCRIPT}</script><script nonce="${nonce}">${NAV_SCRIPT}</script><script nonce="${nonce}">${PICKER_SCRIPT}</script><script nonce="${nonce}">${SELECTS_SCRIPT}</script><script nonce="${nonce}">${ATTACH_SCRIPT}</script><script nonce="${nonce}">${NOTES_SCRIPT}</script>${HUB_WITH_RFIS ? `<script nonce="${nonce}">${rfiScript(c.org || c.name)}</script>` : ""}<script nonce="${nonce}">${portalScript(cfg)}</script></body>`)
    .replace("</head>", () => `${APP_HEAD}${LOOK_STYLE}${NAV_STYLE}${PICKER_STYLE}${SELECTS_STYLE}${ATTACH_STYLE}${NOTES_STYLE}${HUB_WITH_RFIS ? RFI_STYLE : ""}${PORTAL_STYLE}${look}</head>`);
  return new NextResponse(html, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "private, no-store" } });
}
