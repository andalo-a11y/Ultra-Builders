// Unit checks for the one menu definition: node --experimental-strip-types src/lib/menu-def.test.mjs
// The exact menu for each role (plan docs/plans/navigation.md, step 1). Menu only: the database is the real guard.
import { MENU, GROUPS, BUILT_SLOTS, menuFor, siteMenu, hubTools, hubTabOrder, shows, menuKey, mapSavedMenu, personalMenu, lockedKeys, OLD_KEYS, STAFF_REDIRECTS } from "./menu-def.ts";
import en from "./i18n/en.ts";
import es from "./i18n/es.ts";
let fails = 0; const ok = (c, why) => { if (!c) { fails++; console.log("FAIL:", why); } };
const eq = (a, b, why) => ok(JSON.stringify(a) === JSON.stringify(b), `${why}\n  got:  ${JSON.stringify(a)}\n  want: ${JSON.stringify(b)}`);

const P = {
  owner: { staff: true, role: "owner", money: true, assistant: true },
  admin: { staff: true, role: "admin", money: true, assistant: true },
  office: { staff: true, role: "office", money: true, assistant: false },
  field: { staff: true, role: "field", money: false, assistant: false },
  fieldMoney: { staff: true, role: "field", money: true, assistant: false },
  guest: { staff: false, role: null, money: false, assistant: false },
};
const ids = (p) => menuFor(p).map(([g, l]) => `${g || "top"}:${l.map((e) => e.id).join(",")}`);

// every entry is well formed and has words in both languages
const seen = new Set();
for (const e of MENU) {
  ok(!seen.has(e.id), "duplicate id " + e.id); seen.add(e.id);
  ok(GROUPS.includes(e.group), "unknown group " + e.group);
  ok(e.label in en && e.label in es, "missing words for " + e.id);
  ok(!e.adminLabel || (e.adminLabel in en && e.adminLabel in es), "missing admin words for " + e.id);
  ok(e.slot || e.href || e.tab || e.tool, "entry goes nowhere: " + e.id);
  ok(!e.href || /^\/[a-z]/.test(e.href), "bad address " + e.href);
}
for (const k of ["hub.nav.clients", "hub.nav.project", "hub.nav.field", "hub.nav.money", "hub.subs.navGroup", "hub.nav.tools"]) ok(k in en && k in es, "group word " + k);

// the whole menu per role
eq(ids(P.owner), [
  "top:today,messages", "project:overview,calendar,schedule", "clients:guests,portals,share", "field:documents,rfis,photos,punch,inspections,closeout,time",
  "money:invoices,estimates,budget,jobcost,estimator,changes,draws,bills", "company:projects,subs,costbook,team",
  "tools:search,assistant,bell,log,allProjects,lookahead,mySettings",
], "owner menu");
eq(ids(P.admin), ids(P.owner), "admin = owner");
eq(ids(P.office), ids(P.owner).map((g) => g.replace("assistant,", "")), "office: no assistant unless switched on");
// field crew: the crew preset on top, no Clients group (From Clients & Subs under Project), no Money, no Cost Book, no Search Invoices
eq(ids(P.field), [
  "top:today,schedule,punch,messages,time,photos", "project:overview,calendar,guests", "field:documents,rfis,inspections,closeout",
  "company:projects,subs,costbook,team", "tools:bell,log,allProjects,lookahead,mySettings",
], "field menu");
eq(ids(P.fieldMoney), [
  "top:today,schedule,punch,messages,time,photos", "project:overview,calendar,guests", "field:documents,rfis,inspections,closeout",
  "money:invoices,estimates,budget,jobcost,estimator,changes,draws,bills", "company:projects,subs,costbook,team",
  "tools:search,bell,log,allProjects,lookahead,mySettings",
], "field + money menu");
ok(!menuFor(P.field).some(([g]) => g === "clients"), "field sees the Clients group");
// guests never get the staff menu
eq(ids(P.guest), ["top:messages", "project:overview,calendar,schedule", "field:documents,rfis,photos,punch,closeout", "company:projects"], "guest entries");
ok(!menuFor(P.guest).flatMap(([, l]) => l).some((e) => ["staff", "manager", "money", "assistant"].includes(e.who)), "guest got a staff entry");

// reserved slots stay hidden until their page says it exists
const slotIds = MENU.filter((e) => e.slot).map((e) => e.id);
eq(slotIds, ["selections", "fieldChanges", "dailyLogs", "leads"], "reserved slots");
ok(!ids(P.owner).join().includes("fieldChanges"), "Changes shown before it is built");
ok(ids({ ...P.owner, slots: ["fieldChanges"] }).some((g) => g === "field:documents,rfis,photos,punch,fieldChanges,inspections,closeout,time"), "Changes slot in Field after Punch List");
ok(ids({ ...P.field, slots: ["fieldChanges", "dailyLogs"] }).some((g) => g === "field:documents,rfis,fieldChanges,dailyLogs,inspections,closeout"), "field crew get Changes / Daily Logs when built");
// Selections: Clients for owner / admin / office; field crew get the no-price tab at the end of Field (client-section plan)
ok(ids({ ...P.field, slots: ["selections"] }).some((g) => g === "field:documents,rfis,inspections,closeout,selections"), "field crew: Selections at the end of Field");
ok(!ids({ ...P.field, slots: ["selections"] }).some((g) => g.startsWith("clients:")), "field crew see the Clients group");
ok(ids({ ...P.office, slots: ["leads"] }).some((g) => g === "company:projects,subs,leads,costbook,team"), "Leads slot in Company");
ok(!ids({ ...P.fieldMoney, slots: ["leads"] }).join().includes("leads"), "field crew see Leads");
ok(ids({ ...P.office, slots: ["selections"] }).some((g) => g === "clients:guests,portals,share,selections"), "Selections slot in Clients");

// built slots: each has a tab or an address (Field › Changes = the Hub's cofield tab, 0041)
for (const id of BUILT_SLOTS) { const e = MENU.find((x) => x.id === id); ok(e && e.slot && (e.tab || e.href), "built slot goes nowhere: " + id); }
ok(MENU.find((e) => e.id === "fieldChanges").tab === "cofield", "Changes slot is the cofield tab");
ok(MENU.find((e) => e.id === "dailyLogs").tab === "dailylog", "Daily Logs slot is the dailylog tab");
ok(MENU.find((e) => e.id === "inspections").tab === "inspections" && MENU.find((e) => e.id === "inspections").who === "staff", "Inspections: staff-only tab after Daily Log (0046)");
ok(!ids(P.guest).join().includes("inspections"), "guests see Inspections");
ok(MENU.find((e) => e.id === "selections").tab === "selections", "Selections slot is the selections tab");
// Leads (owner OK 2026-12-14, 0055): the /hub/leads page, Company group right after Subcontractor Contacts, managers only
ok(MENU.find((e) => e.id === "leads").href === "/hub/leads" && MENU.find((e) => e.id === "leads").who === "manager", "Leads slot is /hub/leads for managers");
for (const r of ["owner", "admin", "office"]) ok(ids({ ...P[r], slots: BUILT_SLOTS }).some((g) => /^company:projects,subs,leads,/.test(g)), `${r}: Leads right after Subcontractor Contacts`);
for (const r of ["field", "fieldMoney", "guest"]) ok(!ids({ ...P[r], slots: BUILT_SLOTS }).join().includes("leads"), `${r} sees Leads`);
// one menu item for plans (owner 2026-12-11): the sheets are Plans & Documents › Plans & Drawings › Sheets, no Plans entry
ok(!MENU.some((e) => e.tab === "plans" || e.id === "planSheets" || e.id === "plans"), "a separate Plans menu entry is back (one item: Plans & Documents)");
ok(MENU.filter((e) => e.tab === "documents").length === 1, "Plans & Documents listed once");

// one menu (owner 2026-12-11): staff have no website menu any more; guests keep their short one
const site = (p) => siteMenu(p).map((e) => `${e.href}|${e.label}`);
for (const r of ["owner", "admin", "office", "field", "fieldMoney"]) eq(site(P[r]), [], `no website menu for ${r}`);
eq(site(P.guest), ["/my-work|nav.myWork", "/messages|nav.messages", "/projects|nav.projects", "/plans|nav.plans"], "website guest");
// every entry of the old website Main menu is in the one menu (or opens a place in it)
const all = (p) => menuFor({ ...p, slots: BUILT_SLOTS }).flatMap(([, l]) => l.map((e) => e.id));
ok(["today", "messages", "time", "assistant", "projects", "portals", "team"].every((id) => all(P.owner).includes(id)), "old Main entries missing from the owner's menu");
ok(all(P.owner).includes("documents") && all(P.owner).includes("dailyLogs"), "Plans & Documents / Daily Logs in the menu");
eq(STAFF_REDIRECTS, { "/home": "/hub?go=today", "/my-work": "/hub?go=today", "/plans": "/hub#documents", "/daily-logs": "/hub?dl=all#dailylog" }, "old addresses → Hub places");
// personal menus: keys, old saved addresses mapped (nothing lost), hide / order inside groups, locked entries
eq(MENU.filter((e) => ["today", "punch", "messages", "costbook", "bell"].includes(e.id)).map(menuKey), ["/hub", "/messages", "/hub#punch", "/hub/costbook", "#bell"], "menu keys");
eq(Object.keys(OLD_KEYS).sort(), ["/daily-logs", "/home", "/inbox", "/my-work", "/plans"], "old keys mapped");
eq(mapSavedMenu({ hidden: ["/plans", "/my-work", "/portals"], order: ["/messages", "/home", "/hub", "/plans", "/inbox", 3] }),
  { hidden: ["/hub#documents", "/portals"], order: ["/messages", "/hub", "/hub#documents", "/assistant"] }, "saved menu mapped (Today never hidden)");
eq(mapSavedMenu(null), { hidden: [], order: [] }, "no saved menu");
const pm = (p, menu) => personalMenu({ ...p, slots: BUILT_SLOTS }, menu).map(([g, l]) => `${g || "top"}:${l.map((e) => e.id).join(",")}`);
ok(pm(P.owner, { hidden: ["/portals", "/plans"] }).some((g) => g === "clients:guests,share,selections"), "hidden entry left out");
ok(!pm(P.owner, { hidden: ["/plans"] }).join().includes("documents,"), "old /plans hide hides Plans & Documents");
ok(pm(P.owner, { order: ["/hub#punch", "/hub#rfis"] }).some((g) => g === "field:punch,rfis,documents,photos,fieldChanges,dailyLogs,inspections,closeout,time"), "saved order inside the group");
ok(pm(P.owner, { order: ["/messages", "/home"] })[0] === "top:messages,today", "old saved order with /home still orders Today");
ok(pm(P.owner, { hidden: ["/hub", "/home"] })[0].startsWith("top:today"), "Today can't be hidden");
ok(pm(P.field, { hidden: ["/time"] })[0].includes("time"), "field crew can't hide Time");
ok(!pm(P.office, { hidden: ["/time"] }).join().includes("time"), "office can hide Time");
eq(lockedKeys("field"), ["/hub", "/time"], "crew locked"); eq(lockedKeys("owner"), ["/hub"], "owner locked");
eq(pm(P.field, null), ids({ ...P.field, slots: BUILT_SLOTS }), "no choices = the menu as defined");
ok(!pm(P.field, { order: ["/hub#invoices"] }).join().includes("invoices"), "a saved order never adds Money without the money switch");

// the Hub's Tools (unchanged by step 1: same buttons, ids and order as src/hub/topbar.ts had)
eq(hubTools().map(([sel, id, , where]) => `${sel}|${id}|${where}`),
  ["#top-search|search|main", "|assistant|main", "#top-bell|bell|main", "#top-log|log|main", "#top-home|home|more", "#top-dates|dates|more", "header.topbar a.me|me|more"], "hub tools");
eq(hubTabOrder(), [["project", ["overview", "calendar", "schedule"]], ["clients", ["guests", "selections"]], ["field", ["documents", "rfis", "photos", "punch", "cofield", "dailylog", "inspections", "closeout"]],
  ["money", ["invoices", "estimates", "budget", "jobcost", "estimator", "changes", "draws"]], ["company", ["costbook"]]], "hub tab order");
ok(shows(MENU.find((e) => e.id === "costbook"), P.fieldMoney) && shows(MENU.find((e) => e.id === "costbook"), P.field), "Cost Book for all staff (0036; the page button decides)");

if (fails) { console.log(fails + " menu check(s) failed"); process.exit(1); }
console.log("menu-def: all checks passed");
