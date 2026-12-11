// Unit checks for the one menu definition: node --experimental-strip-types src/lib/menu-def.test.mjs
// The exact menu for each role (plan docs/plans/navigation.md, step 1). Menu only: the database is the real guard.
import { MENU, GROUPS, BUILT_SLOTS, menuFor, siteMenu, hubTools, hubTabOrder, shows } from "./menu-def.ts";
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
// one menu item for plans (owner 2026-12-11): the sheets are Plans & Documents › Plans & Drawings › Sheets, no Plans entry
ok(!MENU.some((e) => e.tab === "plans" || e.id === "planSheets" || e.id === "plans"), "a separate Plans menu entry is back (one item: Plans & Documents)");
ok(MENU.filter((e) => e.tab === "documents").length === 1, "Plans & Documents listed once");

// the website menu (unchanged by step 1, plus Daily Logs every job for owner / admin / office after Portals, 0042)
const site = (p) => siteMenu(p).map((e) => `${e.href}|${e.label}|${e.group}`);
eq(site(P.owner), ["/home|nav.home|main", "/messages|nav.messages|main", "/time|nav.time|main", "/my-work|nav.myWork|main", "/assistant|nav.assistant|main",
  "/hub|nav.hub|projects", "/projects|nav.projects|projects", "/plans|nav.plans|projects", "/portals|nav.portals|projects", "/daily-logs|nav.dailyLogs|projects", "/settings/company|nav.team|company"], "website owner");
eq(site(P.office), ["/home|nav.home|main", "/messages|nav.messages|main", "/time|nav.time|main", "/my-work|nav.myWork|main",
  "/hub|nav.hub|projects", "/projects|nav.projects|projects", "/plans|nav.plans|projects", "/portals|nav.portals|projects", "/daily-logs|nav.dailyLogs|projects", "/settings/company|nav.company|company"], "website office");
eq(site(P.field), ["/home|nav.home|main", "/messages|nav.messages|main", "/time|nav.time|main", "/my-work|nav.myWork|main",
  "/hub|nav.hub|projects", "/projects|nav.projects|projects", "/plans|nav.plans|projects", "/settings/company|nav.company|company"], "website field");
eq(site(P.guest), ["/my-work|nav.myWork|main", "/messages|nav.messages|main", "/projects|nav.projects|main", "/plans|nav.plans|main"], "website guest");
ok(siteMenu(P.owner).find((e) => e.href === "/hub").plain === true, "Project Hub is a full page load");

// the Hub's Tools (unchanged by step 1: same buttons, ids and order as src/hub/topbar.ts had)
eq(hubTools().map(([sel, id, , where]) => `${sel}|${id}|${where}`),
  ["#top-search|search|main", "|assistant|main", "#top-bell|bell|main", "#top-log|log|main", "#top-home|home|more", "#top-dates|dates|more", "header.topbar a.me|me|more"], "hub tools");
eq(hubTabOrder(), [["project", ["overview", "calendar", "schedule"]], ["clients", ["guests", "selections"]], ["field", ["documents", "rfis", "photos", "punch", "cofield", "dailylog", "inspections", "closeout"]],
  ["money", ["invoices", "estimates", "budget", "jobcost", "estimator", "changes", "draws"]], ["company", ["costbook"]]], "hub tab order");
ok(shows(MENU.find((e) => e.id === "costbook"), P.fieldMoney) && shows(MENU.find((e) => e.id === "costbook"), P.field), "Cost Book for all staff (0036; the page button decides)");

if (fails) { console.log(fails + " menu check(s) failed"); process.exit(1); }
console.log("menu-def: all checks passed");
