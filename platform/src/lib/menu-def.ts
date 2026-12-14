// One menu definition for the whole app (plan docs/plans/navigation.md, approved 2026-12-09, step 1).
// Every menu entry is listed here once: its id, group, word key, icon, where it goes (a page address, a Hub tab or a
// Hub top-bar button moved into Tools) and who sees it. The website's menu (src/lib/menu.ts → src/components/Nav.tsx)
// and the Project Hub's side menu (src/hub/nav.ts, src/hub/topbar.ts) are both built from this file.
//
// Hiding an entry here never grants or removes access: the database is the only real guard (src/lib/roles.ts).
// No React and no "@/" imports at run time: the Hub's menu script embeds parts of this as JSON, and the unit test
// (src/lib/menu-def.test.mjs) loads it with plain Node.
import type { Key } from "./i18n";

/** "" = top of the menu, no heading (Today, Messages). Order of the groups is the order of this list. */
export const GROUPS = ["", "project", "clients", "field", "money", "company", "tools"] as const;
export type MenuGroup = (typeof GROUPS)[number];
/** Heading word keys per group (hub.nav.* words are shared with the Hub page). */
export const GROUP_LABEL: Record<Exclude<MenuGroup, "">, Key> = {
  project: "hub.nav.project", clients: "hub.nav.clients", field: "hub.nav.field", money: "hub.nav.money", company: "hub.subs.navGroup", tools: "hub.nav.tools",
};

/** Who sees an entry (menu only; the database decides what they can open):
 *  everyone = staff and guests; staff = any company role; manager = owner/admin/office; money = staff with money
 *  (every role but field, or field with the "Can handle money" switch); assistant = staff whose role has the assistant;
 *  guest = people with no active company (clients, architects, subs). */
export type Who = "everyone" | "staff" | "manager" | "money" | "assistant" | "guest";

export interface MenuEntry {
  id: string;
  group: MenuGroup;
  label: Key;
  /** owner/admin see this word instead (Team & Settings vs Company) */
  adminLabel?: Key;
  /** icon name (the website's NavIcon names; the Hub draws the same set, src/lib/menu-icons.ts) */
  icon: string;
  /** a page address (website page or a Hub stand-alone page) */
  href?: string;
  /** a Hub tab (the page's .side-btn[data-tab]); follows the project picker */
  tab?: string;
  /** a Hub top-bar button moved into Tools: [selector, "main" | "more" (More Tools pop-up)] */
  tool?: [string, "main" | "more"];
  /** the Hub's element id word when it differs from id (#ub-t-<dom>, kept so links and tests stay stable) */
  dom?: string;
  /** field crew: the group they see it in when it differs (their menu has no Clients group) */
  crewGroup?: MenuGroup;
  /** reserved for a page that isn't built yet: shown only once window.__ubMenu.slots / the site's flags list this id */
  slot?: true;
  who: Who;
}

// The whole menu for staff, in order. Hub tabs not listed here stay where the page put them.
export const MENU: MenuEntry[] = [
  // top, no heading
  { id: "today", group: "", label: "menu.today", icon: "today", href: "/hub", who: "staff" },
  { id: "messages", group: "", label: "nav.messages", icon: "chat", href: "/messages", who: "everyone" },
  // Project (follows the picker)
  { id: "overview", group: "project", label: "hub.tab.overview", icon: "home", tab: "overview", who: "everyone" },
  { id: "calendar", group: "project", label: "hub.tab.calendar", icon: "calendar", tab: "calendar", who: "everyone" },
  { id: "schedule", group: "project", label: "hub.tab.schedule", icon: "schedule", tab: "schedule", who: "everyone" },
  // Clients (owner addition 2026-12-09): client-facing features, owner / admin / office only
  { id: "guests", group: "clients", label: "hub.tab.guests", icon: "inbox", tab: "guests", crewGroup: "project", who: "staff" },
  { id: "portals", group: "clients", label: "menu.clientPortals", icon: "portals", href: "/portals", who: "manager" },
  { id: "share", group: "clients", label: "menu.shareClient", icon: "share", tool: [".ub-share", "main"], who: "manager" },
  // Selections (docs/plans/client-selections.md; Hub tab src/hub/selections.ts, 0043). The tab is built for every staff
  // role by what the database sends (field: approved items, no prices; field with money: read only), so field crew get
  // it too, at the end of their Field group (docs/plans/client-section.md: "field get only the no-price pieces inside
  // the Field group").
  { id: "selections", group: "clients", label: "menu.selections", icon: "selections", tab: "selections", crewGroup: "field", slot: true, who: "staff" },
  // Field (follows the picker)
  // Plans & Documents. One item (owner 2026-12-11): the plan sheets by set and revision (src/hub/plans.ts, 0044) are its
  // "Plans & Drawings" chip › Sheets, no separate Plans entry; /hub#plans still lands there.
  { id: "documents", group: "field", label: "hub.tab.documents", icon: "plans", tab: "documents", who: "everyone" },
  { id: "rfis", group: "field", label: "hub.tab.rfis", icon: "rfi", tab: "rfis", who: "everyone" },
  { id: "photos", group: "field", label: "hub.tab.photos", icon: "photo", tab: "photos", who: "everyone" },
  { id: "punch", group: "field", label: "hub.tab.punch", icon: "punch", tab: "punch", who: "everyone" },
  // "Changes": change orders without prices (docs/plans/change-orders-field.md; Hub tab src/hub/cofield.ts, 0041).
  { id: "fieldChanges", group: "field", label: "menu.fieldChanges", icon: "changes", tab: "cofield", slot: true, who: "staff" },
  // Daily Log per project (docs/plans/daily-logs.md; Hub tab src/hub/dailylog.ts, 0042). Every job at once is the tab's
  // "All Jobs" view (owner / admin / office; the old page /daily-logs opens it).
  { id: "dailyLogs", group: "field", label: "menu.dailyLogs", icon: "log", tab: "dailylog", slot: true, who: "staff" },
  // Inspections per project (docs/plans/inspections.md; Hub tab src/hub/inspections.ts, 0046): staff only, after Daily Log.
  // Not a slot: the Hub shows a tab entry only when the page has the tab.
  { id: "inspections", group: "field", label: "hub.tab.inspections", icon: "check", tab: "inspections", who: "staff" },
  { id: "closeout", group: "field", label: "hub.tab.closeout", icon: "check", tab: "closeout", who: "everyone" },
  { id: "time", group: "field", label: "nav.time", icon: "time", href: "/time", who: "staff" },
  // Money (follows the picker; hidden without the money switch) — owner 2026-12-08 order
  { id: "invoices", group: "money", label: "hub.tab.invoices", icon: "doc", tab: "invoices", who: "money" },
  { id: "estimates", group: "money", label: "hub.est.menu", icon: "doc", tab: "estimates", who: "money" },
  { id: "budget", group: "money", label: "hub.tab.budget", icon: "chart", tab: "budget", who: "money" },
  { id: "jobcost", group: "money", label: "hub.tab.jobcost", icon: "time", tab: "jobcost", who: "money" },
  { id: "estimator", group: "money", label: "hub.tab.estimator", icon: "doc", tab: "estimator", who: "money" },
  { id: "changes", group: "money", label: "hub.tab.changes", icon: "pen", tab: "changes", who: "money" },
  { id: "draws", group: "money", label: "hub.tab.draws", icon: "bank", tab: "draws", who: "money" },
  { id: "bills", group: "money", label: "hub.m.co.unpaidBills", icon: "bills", href: "/hub/bills", who: "money" },
  // Company (no picker needed)
  { id: "projects", group: "company", label: "nav.projects", icon: "projects", href: "/projects", who: "everyone" },
  { id: "subs", group: "company", label: "hub.subs.nav", icon: "subs", href: "/hub/subs", who: "staff" },
  // Leads (docs/plans/leads.md, owner OK 2026-12-14): owner / admin / office only (plan question 4; the database
  // gives leads to nobody else, 0055). Right after Subcontractor Contacts; page src/hub/leads.ts.
  { id: "leads", group: "company", label: "menu.leads", icon: "leads", href: "/hub/leads", slot: true, who: "manager" },
  // Cost Book: all staff (owner 2026-12-09 with 0036: "everyone should be able to see the cost book"; this overrides
  // plan question 8's "money switch only"). The Hub button (src/hub/estimator.ts) exists only when the database lets
  // the person read a cost book, so the menu shows it only when that button is there (no link fallback).
  { id: "costbook", group: "company", label: "hub.tab.costbook", icon: "book", tab: "costbook", href: "/hub/costbook", who: "staff" },
  { id: "team", group: "company", label: "nav.company", adminLabel: "menu.teamSettings", icon: "team", href: "/settings/company", who: "staff" },
  // Tools (the Hub's top-bar buttons, src/hub/topbar.ts) — owner 2026-12-08
  { id: "search", group: "tools", label: "hub.top.search", icon: "search", tool: ["#top-search", "main"], who: "money" },
  { id: "assistant", group: "tools", label: "hub.tools.assistant", icon: "spark", href: "/assistant", who: "assistant" },
  { id: "bell", group: "tools", label: "hub.top.bell", icon: "bell", tool: ["#top-bell", "main"], who: "staff" },
  { id: "log", group: "tools", label: "hub.top.log", icon: "log", tool: ["#top-log", "main"], who: "staff" },
  { id: "allProjects", group: "tools", label: "hub.tools.allProjects", icon: "projects", dom: "home", tool: ["#top-home", "more"], who: "staff" },
  { id: "lookahead", group: "tools", label: "hub.top.lookahead", icon: "calendar", dom: "dates", tool: ["#top-dates", "more"], who: "staff" },
  { id: "mySettings", group: "tools", label: "hub.top.mySettings", icon: "me", dom: "me", tool: ["header.topbar a.me", "more"], who: "staff" },
];
export const byId = (id: string) => MENU.find((e) => e.id === id);
/** Reserved slots whose page now exists. A project that builds one (e.g. Field › Changes, docs/plans/change-orders-field.md)
 *  gives its entry an `href` (or `tab`) above and adds its id here; until then the entry stays hidden everywhere. */
export const BUILT_SLOTS: string[] = ["fieldChanges", "dailyLogs", "selections", "leads"];

/** The Hub menu's groups: [group, [tab ids]] — Hub tabs only, in MENU order (src/hub/nav.ts). */
export function hubTabOrder(): [MenuGroup, string[]][] {
  return GROUPS.filter((g) => g !== "tools").map((g) => [g, MENU.filter((e) => e.group === g && e.tab).map((e) => e.tab!)] as [MenuGroup, string[]])
    .filter(([, tabs]) => tabs.length);
}
/** The Hub's Tools: [selector, id, word key, where] for each top-bar button moved into the menu (src/hub/topbar.ts). */
export function hubTools(): [string, string, Key, "main" | "more"][] {
  return MENU.filter((e) => e.group === "tools").map((e) => [e.tool?.[0] ?? "", e.dom ?? e.id, e.label, e.tool?.[1] ?? "main"]);
}

// Field crew preset (role "field", foremen included; owner 2026-12-09, src/hub/crew.ts): Today, then the five things
// they use most, on top with no heading; then everything else in its group. "From Clients & Subs" stays in their Project group
// (they had it; the Clients group is owner / admin / office only).
export const CREW_TOP = ["today", "schedule", "punch", "messages", "time", "photos"];

export interface MenuFor { staff: boolean; role?: string | null; money: boolean; assistant: boolean; slots?: string[] }
/** Is this entry for this person? (menu only) */
export function shows(e: MenuEntry, p: MenuFor): boolean {
  if (e.slot && !(p.slots ?? []).includes(e.id)) return false;
  switch (e.who) {
    case "everyone": return true;
    case "guest": return !p.staff;
    case "staff": return p.staff;
    case "manager": return p.staff && (p.role === "owner" || p.role === "admin" || p.role === "office");
    case "money": return p.staff && (p.role !== "field" || p.money);
    case "assistant": return p.staff && p.assistant;
  }
}
/** The person's whole menu as [group, entries], groups in order, empty groups left out. Field crew: the crew preset
 *  first (no heading), the Clients group left out: "From Clients & Subs" under Project, Selections at the end of Field. */
export function menuFor(p: MenuFor): [MenuGroup, MenuEntry[]][] {
  const list = MENU.filter((e) => shows(e, p));
  const crew = p.staff && p.role === "field";
  if (!crew) return GROUPS.map((g) => [g, list.filter((e) => e.group === g)] as [MenuGroup, MenuEntry[]]).filter(([, l]) => l.length);
  const top = CREW_TOP.map((id) => list.find((e) => e.id === id)).filter((e): e is MenuEntry => !!e);
  const rest = list.filter((e) => !top.includes(e));
  const groupOf = (e: MenuEntry): MenuGroup => e.crewGroup ?? (e.group === "clients" ? "project" : e.group);
  const moved = (e: MenuEntry) => (groupOf(e) !== e.group ? 1 : 0);   // moved-in entries go after the group's own
  return [["", top] as [MenuGroup, MenuEntry[]], ...GROUPS.filter((g) => g && g !== "clients")
    .map((g) => [g, rest.filter((e) => groupOf(e) === g).sort((a, b) => moved(a) - moved(b))] as [MenuGroup, MenuEntry[]])]
    .filter(([, l]) => l.length);
}

// ---- One menu everywhere (plan step 3, simplified; owner 2026-12-11) ----
// Staff see this menu on every page: the Hub draws it from its own buttons (src/hub/nav.ts); website pages and the Hub's
// stand-alone pages draw the same entries as links (src/hub/sitemenu.ts). The old website "Main" menu is gone; each of
// its entries is in the Hub menu (Home, My Work → Today; Plans → Plans & Documents; Daily Logs, every job → the Daily
// Log tab's "All Jobs" view). Guests (clients, subs and architects without a portal) keep their own short website menu.

/** The key a person's own menu (My Settings → Menu, prefs.menu) uses for an entry: its address, or /hub#<tab>. */
export const menuKey = (e: MenuEntry) => e.href ?? (e.tab ? `/hub#${e.tab}` : `#${e.id}`);
/** Old website addresses saved in personal menus before the one menu, and where they live now (nothing lost). */
export const OLD_KEYS: Record<string, string> = {
  "/home": "/hub", "/my-work": "/hub", "/plans": "/hub#documents", "/inbox": "/assistant", "/daily-logs": "/hub#dailylog",
};
/** A saved personal menu with the old addresses mapped to the new entries (first one wins, no duplicates). */
export function mapSavedMenu(menu?: { hidden?: unknown; order?: unknown } | null): { hidden: string[]; order: string[] } {
  const list = (v: unknown) => (Array.isArray(v) ? v.filter((h): h is string => typeof h === "string") : []);
  const map = (l: string[]) => [...new Set(l.map((h) => OLD_KEYS[h] ?? h))];
  // an old page that became Today was "hidden" (e.g. My Work): Today itself is never hidden
  return { hidden: map(list(menu?.hidden)).filter((h) => h !== "/hub"), order: map(list(menu?.order)) };
}
/** Entries that can't be hidden: Today for everyone; Time for field crew (owner decision 2026-12-06). */
export const lockedKeys = (role?: string | null) => (role === "field" ? ["/hub", "/time"] : ["/hub"]);
/** The person's menu with their own choices: hidden entries left out (never a locked one), the saved order applied
 *  inside each group. Display only: hidden pages still open from links. */
export function personalMenu(p: MenuFor, menu?: { hidden?: unknown; order?: unknown } | null): [MenuGroup, MenuEntry[]][] {
  const { hidden, order } = mapSavedMenu(menu);
  const locked = lockedKeys(p.role);
  const rank = (e: MenuEntry) => { const i = order.indexOf(menuKey(e)); return i < 0 ? order.length : i; };
  return menuFor(p).map(([g, l]) => [g, l.map((e, i) => ({ e, i })).filter(({ e }) => !hidden.includes(menuKey(e)) || locked.includes(menuKey(e)))
    .sort((a, b) => rank(a.e) - rank(b.e) || a.i - b.i).map(({ e }) => e)] as [MenuGroup, MenuEntry[]]).filter(([, l]) => l.length);
}

/** Old website addresses for staff, and the Hub place each opens now (the pages redirect; guests keep their own). */
export const STAFF_REDIRECTS: Record<string, string> = {
  "/home": "/hub?go=today",
  "/my-work": "/hub?go=today",
  "/plans": "/hub#documents",            // ?ref=<hub project> → /hub?project=<ref>#documents
  "/daily-logs": "/hub?dl=all#dailylog", // owner / admin / office (the database decides what the list shows)
};

// ---- Guests' website menu (clients, subs and architects; unchanged) ----
export const SITE_ONLY: MenuEntry[] = [
  { id: "myWork", group: "", label: "nav.myWork", icon: "work", href: "/my-work", who: "guest" },
  { id: "plans", group: "", label: "nav.plans", icon: "plans", href: "/plans", who: "guest" },
];
/** Guests (no active company) on the website: their own short menu. */
export const SITE_GUEST_NOW = ["myWork", "messages", "projects", "plans"];
export interface SiteEntry { id: string; href: string; label: Key; icon: string }
/** The website menu for a guest, before their own hide / reorder (src/lib/nav.ts applyMenu). Staff: none (the one menu). */
export function siteMenu(p: MenuFor): SiteEntry[] {
  if (p.staff) return [];
  const all = [...MENU, ...SITE_ONLY];
  return SITE_GUEST_NOW.map((id) => { const e = all.find((x) => x.id === id)!; return { id, href: e.href!, label: e.label, icon: e.icon }; });
}
