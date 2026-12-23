import { headers } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";
import { ACTIVE_COMPANY_COOKIE, getCtx } from "@/lib/context";
import { hubShim } from "@/hub/shim";
import { LOOK_STYLE } from "@/hub/look";
import { NAV_STYLE, hubMenu } from "@/hub/nav";
import { BUILT_SLOTS } from "@/lib/menu-def";
import { LAYOUT_STYLE } from "@/hub/layout";
import { BOARD_STYLE } from "@/hub/board";
import { ADD_PROJECT_FLAG } from "@/hub/addproject";
import { RFI_STYLE, rfiScript } from "@/hub/rfis";
import { ATTACH_STYLE } from "@/hub/attach";
import { GUESTS_STYLE, guestsScript } from "@/hub/guests";
import { SHARE_BUTTON_STYLE } from "@/hub/share";
import { PICKER_STYLE } from "@/hub/picker";
import { STATUS_STYLE } from "@/hub/status";
import { SELECTS_STYLE } from "@/hub/selects";
import { ALL_STYLE } from "@/hub/allprojects";
import { INVLIST_STYLE } from "@/hub/invoicelist";
import { isManager } from "@/lib/roles";
import { effectiveBackground, isPhoto, logoUrl } from "@/lib/branding";
import { JOBCOST_STYLE } from "@/hub/jobcost";
import { ESTIMATOR_TAB_STYLE, COSTBOOK_STAFF_NAV_SCRIPT } from "@/hub/estimator";
import { hubI18nHead } from "@/hub/i18n";
import { getLang } from "@/lib/i18n/server";
import { t, type Lang } from "@/lib/i18n";
import { PORTAL_STYLE, portalHead, portalScript, type PortalCfg } from "@/hub/portal";
import { langPickerUrl, needsLangChoice } from "@/lib/i18n/server";
import { assistantOn, menuPerson } from "@/lib/menu";
import { ASSISTANT_STYLE } from "@/hub/assistant";
import { NOTES_STYLE } from "@/hub/notes";
import { NEEDS_STYLE } from "@/hub/needs";
import { KEEP_STYLE } from "@/hub/keep";
import { DRAWDRAFT_STYLE } from "@/hub/drawdraft";
import { SUBS_LINK_STYLE, subsLinkScript } from "@/hub/subs";
import { CLOCK_STYLE, clockScript } from "@/hub/clock";
import { SPEED_TIMER_JS } from "@/hub/speedtimer";
import { TODAY_STYLE, todayHtml, withToday, type TodayData } from "@/hub/today";
import { TOPBAR_STYLE } from "@/hub/topbar";
import { TRANSLATE_STYLE } from "@/hub/translate";
import { CREW_STYLE, crewHtml, withCrew } from "@/hub/crew";
import { WT_NAV_STYLE, wtNavScript, wtPortalNavScript } from "@/hub/walkthrough";
import { nameOf } from "@/lib/data";
import { isClosed, isOverdue } from "@/lib/format";
import { myWork, WORK_COLS, type WorkItem } from "@/lib/my-work";
import type { SupabaseClient } from "@supabase/supabase-js";
import { HUB_WITH_GUESTS, HUB_WITH_RFIS, PAGE_ESTIMATOR, PAGE_GUEST, PAGE_JOBCOST, guestBundle, staffBundle, staffPage, type HubVariant } from "@/hub/bundle";
import { MAIN_MARK } from "@/hub/speed";
import type { HubAsset } from "@/hub/speed";

// The page variants (Job Cost and Estimate tabs and "Prepare next draw" for money people, RFIs, "From clients & subs",
// readable notes, Unpaid Bills link, photo previews) are built once in src/hub/bundle.ts; their code is sent as files
// the browser keeps (src/hub/speed.ts). Anything that differs per request (nonce, names, Today, clock, words) stays inline.
// Since speed step 1 (owner OK 2026-12-09) all of a page's code is ONE file (staffBundle / guestBundle in src/hub/bundle.ts),
// at the end of the page; the per-request scripts that ran between two files become window.__ubSlots.<slot> functions
// that the file calls at the same place.
const ext = (a: HubAsset, nonce: string) => `<script nonce="${nonce}" src="${a.url}"></script>`;
// The inline head scripts (shim etc.) where the page's own code was; that code now runs first in the bundle. If the page
// couldn't be split, its code stays inline there and the bundle carries no page code.
function withMain(v: HubVariant, html: string, head: string, nonce: string) {
  return v.main ? html.replace(MAIN_MARK, () => head) : html.replace("<script>", () => `${head}<script nonce="${nonce}">`);
}
// window.__ubSlots: each slot's scripts as one function (each script is a self-contained (function(){…})(); call).
const slotsJs = (slots: Record<string, string[]>) =>
  `window.__ubSlots={${Object.entries(slots).map(([k, list]) => [k, list.filter(Boolean)] as const).filter(([, l]) => l.length)
    .map(([k, l]) => `${JSON.stringify(k)}:function(){\n${l.join("\n;")}\n}`).join(",")}};`;

export const dynamic = "force-dynamic";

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
const MONEY_TABS = ["invoices", "jobcost", "estimator", "estimates", "costbook", "budget", "draws", "changes"];
const FIELD_VIEW = `<style>${MONEY_TABS.map((t) => `.tab[data-tab="${t}"]`).join(",")},#top-inv,.plink:has([data-p-link="invoices"]),.plink:has([data-p-link="estimates"]),.plink:has([data-p-link="changeOrders"]),#doc-co,#x-co-amt-w{display:none!important}</style>`;
const fieldHashGuard = (nonce: string) => `<script nonce="${nonce}">(function(){var m=${JSON.stringify(MONEY_TABS)};function g(){if(m.indexOf(location.hash.slice(1))>=0)history.replaceState(null,"","#overview");}g();addEventListener("hashchange",function(){if(m.indexOf(location.hash.slice(1))>=0){location.hash="overview";}});})();</script>`;

// Old website addresses land in the right Hub place (one menu, owner 2026-12-11; src/lib/menu-def.ts STAFF_REDIRECTS).
// Runs before the page's own code, which opens the project remembered in "ubp-project":
//  ?go=today        Today: Company View on the overview (/home, /my-work, the menu's Today from other pages)
//  first Hub page of a visit (new tab, the phone app reopened; sessionStorage "ub-in", cleared at sign-in) with no
//  project or tab asked for: Company View on the overview too (owner 2026-12-15: "the All Projects overview every time")
//  ?project=<ref>   that project (/plans?ref=<ref> → Plans & Documents)
//  ?dl=all          the Daily Log tab's "All Jobs" view (/daily-logs); a project is opened if Company View was remembered
// The address is tidied to /hub#<tab> so a reload doesn't repeat it. Only ids go into this browser's storage.
const landing = (nonce: string) => `<script nonce="${nonce}">(function(){try{var q=new URLSearchParams(location.search),h=location.hash,K="ubp-project";
var first=!sessionStorage.getItem("ub-in");sessionStorage.setItem("ub-in","1");
if(q.get("go")==="today"||(first&&!q.has("project")&&!q.has("dl")&&(!h||h==="#"||h==="#overview"||h==="#today"))){localStorage.setItem(K,"__company");if(h!=="#overview"){h="#overview";history.replaceState(null,"",location.pathname+location.search+h);}}
var p=q.get("project");if(p&&/^[A-Za-z0-9_.~:@+-]{1,200}$/.test(p))localStorage.setItem(K,p);
if(q.get("dl")==="all"){sessionStorage.setItem("ub-dl-mode","all");var c=localStorage.getItem(K);if(!c||c==="__company")localStorage.removeItem(K);h="#dailylog";}
if(q.has("go")||q.has("project")||q.has("dl")){q.delete("go");q.delete("project");q.delete("dl");var r=q.toString();history.replaceState(null,"","/hub"+(r?"?"+r:"")+h);}}catch(e){}})();</script>`;

// The Project Hub: the Projects artifact's own page, unchanged, on top of this site's database.
export async function GET(req: NextRequest) {
  // Who is asking and whether they still have to pick a language: one database round trip together (speed, 2026-12-09).
  const [ctx, pickLang] = await Promise.all([getCtx(), needsLangChoice()]);
  const site = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000";
  // Never picked a language: "Choose your language" first, then back to the Hub (the browser keeps the #tab;
  // ?as= / ?project= / ?guest= ride along in next).
  if (pickLang) return NextResponse.redirect(new URL(langPickerUrl(req.nextUrl.pathname + req.nextUrl.search), site));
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
  // Field staff see no money tabs unless the office turned on their "Can handle money" switch (0009).
  // Field staff also: can the database show them the cost book (0036, all staff, owner 2026-12-09)? Until 0036 runs, no.
  const [{ error }, moneyRes, lang, bookRes] = await Promise.all([
    sb.rpc("hub_last_sync", { p_company: ctx.active.id }),
    ctx.active.role === "field" ? sb.rpc("my_money", { p_company: ctx.active.id }) : Promise.resolve(null),
    getLang(),   // the person's language (profile, then this device); fixed words only
    ctx.active.role === "field" ? sb.from("cost_items").select("id").eq("company_id", ctx.active.id).limit(1) : Promise.resolve(null),
  ]);
  if (error) return new NextResponse("The Project Hub isn't set up yet.", { status: 503 });
  const nonce = (await headers()).get("x-nonce") ?? "";
  const money = moneyRes === null || moneyRes.data === true;
  const field = !money;
  const manager = isManager(ctx.active.role);   // owner/admin/office: the Share button (share builder, 0018)
  const jobCost = !field && PAGE_JOBCOST !== null;
  const estimator = jobCost && PAGE_ESTIMATOR !== null;
  const staffBook = field && !!bookRes?.data?.length;   // the Cost Book button alone (no estimates) for field without money
  // function replacements: the inserted scripts contain "$" patterns that a plain string replacement would expand
  // the company's (or the person's own) background and the company logo (lib/branding.ts, Team → Look)
  const branding = ctx.active.branding ?? {};
  const wall = effectiveBackground(branding, ctx.prefs.background).replace(/[<>]/g, "");
  const look = `<style>.glass-bg{background:${isPhoto(wall) ? "linear-gradient(rgba(0,0,0,.3),rgba(0,0,0,.3))," : ""}${wall}!important}a.me.has-logo{background:#fff!important;overflow:hidden;padding:0}a.me.has-logo img{width:100%;height:100%;object-fit:cover;border-radius:50%;display:block}</style>`;
  // The browser's copy of the Hub lists is kept per person + company + role + money switch (src/hub/shim.ts).
  const cache = { scope: [ctx.userId, ctx.active.id, ctx.active.role, money ? "m" : "n"].join(":"), company: ctx.active.id };
  // "Today" on the overview + the clock in the top bar (owner 2026-12-09: staff land here instead of Home)
  // Our field crew (role "field", foremen included; owner 2026-12-09, src/hub/crew.ts): big Clock and Messages buttons on
  // landing, and the menu in the order they use it. Office, owner and admin pages are unchanged.
  const crew = ctx.active.role === "field";
  const [today, unread] = await Promise.all([todayData(sb, ctx.active.id, ctx.userId, manager, ctx.active.role, ctx.prefs.home), unreadMessages(sb, ctx.active.id)]);
  const crewCfg = crew ? `window.__ubCrew=${JSON.stringify({ clock: !!today.clock, unread })};` : "";
  // The one menu (plan docs/plans/navigation.md step 2): this person's whole menu, from src/lib/menu-def.ts
  const menuCfg = `window.__ubMenu=${JSON.stringify(hubMenu({ ...menuPerson(ctx, money), slots: BUILT_SLOTS }, lang, { clock: !!today.clock, unread, menu: ctx.prefs.menu })).replace(/</g, "\\u003c")};`;
  const { v, drawDraft } = staffPage(money, jobCost, estimator);
  const inl = (js: string) => `<script nonce="${nonce}">${js}</script>`;
  // Needs Your Call buttons (src/hub/needs.ts): who closes an item (id + name on the item, DATA-MAP) and whether this person
  // may add "Ignore everything from…" rules / say Yes to a delete (owners and admins; 0048 enforces the rules doc).
  const needsCfg = JSON.stringify({ uid: ctx.userId, name: ctx.name ?? "", admin: ctx.active.role === "owner" || ctx.active.role === "admin" }).replace(/</g, "\\u003c");
  const assist = assistantOn(ctx.active.role);   // the assistant's "✦ Ask" (NEXT_PUBLIC_ASSISTANT_ROLES)
  const head = `${landing(nonce)}${field ? fieldHashGuard(nonce) : ""}<script nonce="${nonce}">window.UB_CO_NAME=${jsStr(ctx.active.name)};window.__ubStaffPunch=true;window.__ubMoney=${money ? "true" : "false"};window.__ubCanStatus=${manager ? "true" : "false"};${crewCfg}${menuCfg}${hubI18nHead(lang)}${ADD_PROJECT_FLAG}${hubShim(ctx.name, null, cache)}</script>`;
  const withToday1 = withToday(withCompanyName(v.shell, ctx.active.name, logoUrl(branding), lang), todayHtml(today, lang));
  const html = withMain(v, crew ? withCrew(withToday1, crewHtml({ clock: today.clock, unread }, lang)) : withToday1, head, nonce)
    .replace("</body>", () => `${inl(`${SPEED_TIMER_JS}\n${drawDraft ? `window.__ubMe=${jsStr(ctx.name ?? "")};window.__ubOffice=${manager ? "true" : "false"};` : ""}window.__ubAssist=${assist ? "true" : "false"};window.__ubNeedsCfg=${needsCfg};${slotsJs({
      book: [staffBook ? COSTBOOK_STAFF_NAV_SCRIPT : ""], nav: [subsLinkScript(lang), wtNavScript(lang)], clock: [today.clock ? clockScript(today.clock) : ""],
      people: [HUB_WITH_RFIS ? rfiScript(ctx.name ?? "") : "", HUB_WITH_GUESTS ? guestsScript(ctx.name ?? "") : ""],
    })}`)}${ext(staffBundle(v, { jobCost, estimator, drawDraft, share: manager, assistant: assist }), nonce)}</body>`)
    .replace("</head>", () => `${APP_HEAD}${LOOK_STYLE}${NAV_STYLE}${SUBS_LINK_STYLE}${WT_NAV_STYLE}${LAYOUT_STYLE}${BOARD_STYLE}${PICKER_STYLE}${STATUS_STYLE}${SELECTS_STYLE}${ALL_STYLE}${INVLIST_STYLE}${ATTACH_STYLE}${NOTES_STYLE}${NEEDS_STYLE}${KEEP_STYLE}${TRANSLATE_STYLE}${HUB_WITH_RFIS ? RFI_STYLE : ""}${HUB_WITH_GUESTS ? GUESTS_STYLE : ""}${manager ? SHARE_BUTTON_STYLE : ""}${TODAY_STYLE}${crew ? CREW_STYLE : ""}${today.clock ? CLOCK_STYLE : ""}${TOPBAR_STYLE}${look}${field ? FIELD_VIEW : jobCost ? JOBCOST_STYLE : ""}${drawDraft ? DRAWDRAFT_STYLE : ""}${estimator ? ESTIMATOR_TAB_STYLE : ""}</head>`);
  // The assistant's "✦ Ask" in the top bar (src/hub/assistant.ts), only for roles that have it (NEXT_PUBLIC_ASSISTANT_ROLES).
  const page = assist ? html.replace("</head>", () => `${ASSISTANT_STYLE}</head>`) : html;
  return new NextResponse(page, {
    headers: { "content-type": "text/html; charset=utf-8", "cache-control": "private, no-store" },
  });
}

// Unread messages for the crew's Messages button: the same database function as the website menu's badge
// (msg_unread, 0029: only chats this person is in and hasn't muted). 0 when it can't be read.
async function unreadMessages(sb: SupabaseClient, companyId: string): Promise<number> {
  const { data, error } = await sb.rpc("msg_unread", { p_company: companyId });
  if (error || !data || typeof data !== "object") return 0;
  let n = 0;
  for (const v of Object.values(data as Record<string, unknown>)) n += Number(v) || 0;
  return Math.max(0, Math.min(9999, Math.floor(n)));
}

// What the "Today" boxes show (src/hub/today.ts), read as the signed-in person: the database's own rules apply.
// A part that can't be read (e.g. time tracking not set up) is left out.
async function todayData(sb: SupabaseClient, companyId: string, userId: string, manager: boolean, role: string, home?: Parameters<typeof myWork>[4]): Promise<TodayData> {
  let onQ = sb.from("time_entries").select("user_id, project_name, project_ref, clock_in").eq("company_id", companyId).is("clock_out", null).order("clock_in");
  if (!manager) onQ = onQ.eq("user_id", userId);
  const [on, items, notes, projs] = await Promise.all([
    onQ.limit(200),
    // My Work (src/lib/my-work.ts): the same read as the old /my-work page, newest change first
    sb.from("items").select(WORK_COLS).eq("company_id", companyId).order("updated_at", { ascending: false }).limit(500),
    sb.from("guest_notes").select("project_id, title, status, projects(name)").eq("company_id", companyId).in("status", ["new", "seen"])
      .order("starts_on", { ascending: true, nullsFirst: false }).order("created_at").limit(30),
    sb.from("projects").select("id, name").eq("company_id", companyId).neq("status", "closed").limit(1000),
  ]);
  const rows = (on.data ?? []) as { user_id: string; project_name: string; project_ref: string; clock_in: string }[];
  const mine = rows.find((r) => r.user_id === userId);
  let crew: TodayData["crew"] = null;
  if (manager && !on.error) {
    const ids = [...new Set(rows.map((r) => r.user_id))];
    const { data: prof } = ids.length ? await sb.from("profiles").select("id, full_name, email").in("id", ids) : { data: [] };
    const by = new Map((prof ?? []).map((p) => [p.id as string, p]));
    crew = rows.map((r) => ({ name: nameOf(by.get(r.user_id) as { full_name: string | null; email: string | null } | undefined), project: r.project_name }));
  }
  const all = (items.data ?? []) as WorkItem[];
  const open = all.filter((i) => !isClosed(i) && (i.assignee_ids ?? []).includes(userId));
  const projectNames = Object.fromEntries(((projs.data ?? []) as { id: string; name: string }[]).map((p) => [p.id, p.name]));
  const n = (notes.data ?? []) as unknown as { project_id: string; title: string; status: string; projects: { name: string } | null }[];
  return {
    clock: on.error ? null : { on: !!mine, project: mine?.project_name ?? "", ref: mine?.project_ref ?? "", since: mine?.clock_in ?? "" },
    crew,
    work: { open: open.length, overdue: open.filter(isOverdue).length },
    myWork: items.error ? null : myWork(all, userId, role, Object.keys(projectNames).length, home),
    projectNames,
    notes: n.map((x) => ({ title: x.title, project: x.projects?.name ?? "", projectId: x.project_id, isNew: x.status === "new" })),
    notesNew: n.filter((x) => x.status === "new").length,
  };
}

// ---------- Portals (0024; owner decisions 2026-12-07) ----------
// A client, sub or architect with a portal opens this same page (no active company of their own, or ?guest=<company>
// when they also work somewhere else). Owner / admin / office open it "as them" with ?as=<portal>. The data comes from
// /api/portal/read, which the database fills with only what their portal allows; src/hub/portal.ts shows only their
// screens and keeps the page read-only. Staff tools (board drag, layout, add project, share, staff inbox) are left out.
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
  // 3D walkthroughs (0035): a client's own "Walkthrough" page, only when the office shared one with them (Reviewed only).
  // Before 0035 is applied, or for subs and architects, the function answers nothing and no link is added.
  const wt = !asPortal && c.kind === "client" && c.company.id
    ? await sb.rpc("walkthrough_portal_list", { p_company: c.company.id }).then((r) => (Array.isArray(r.data) && r.data.length ? c.company.id : null), () => null)
    : null;
  const head = `<script nonce="${nonce}">window.UB_CO_NAME=${jsStr(c.company.name)};${portalHead(cfg, want)}${hubI18nHead(lang, true)}${shim}</script>`;
  const html = withMain(PAGE_GUEST, withCompanyName(PAGE_GUEST.shell, c.company.name, null, lang), head, nonce)
    .replace("</body>", () => `<script nonce="${nonce}">${slotsJs({ people: [HUB_WITH_RFIS ? rfiScript(c.org || c.name) : ""], portal: [portalScript(cfg), wt ? wtPortalNavScript(lang, wt) : ""] })}</script>${ext(guestBundle(), nonce)}</body>`)
    .replace("</head>", () => `${APP_HEAD}${LOOK_STYLE}${NAV_STYLE}${PICKER_STYLE}${SELECTS_STYLE}${ATTACH_STYLE}${NOTES_STYLE}${HUB_WITH_RFIS ? RFI_STYLE : ""}${KEEP_STYLE}${PORTAL_STYLE}${wt ? WT_NAV_STYLE : ""}${look}</head>`);
  return new NextResponse(html, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "private, no-store" } });
}
