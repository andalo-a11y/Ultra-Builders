// Unit checks for the saved-views engine: node --experimental-strip-types src/lib/views.test.mjs
import { applyView, cleanPage, visibleFields, defaultView, matches, companyViews, isCompanyId, companyRowId, settingsOf, sameSettings } from "./views.ts";
let fails = 0; const ok = (c, why) => { if (!c) { fails++; console.log("FAIL:", why); } };
const fields = [
  { key: "title", label: "Item", kind: "text", locked: true, value: (r) => r.title },
  { key: "status", label: "Status", kind: "choice", choices: [{ id: "todo", label: "To Do" }, { id: "doing", label: "In Progress" }, { id: "done", label: "Done" }], value: (r) => r.status },
  { key: "due", label: "Due", kind: "date", value: (r) => r.due },
  { key: "who", label: "Assigned", kind: "people", value: (r) => r.who },
  { key: "upd", label: "Updated", kind: "date", hiddenByDefault: true, value: (r) => r.upd },
];
const rows = [
  { title: "Outlet 10", status: "done", due: "2026-12-10", who: "Fiona Field, Frank Field", upd: "2026-12-01" },
  { title: "outlet 2", status: "todo", due: null, who: null, upd: "2026-12-02" },
  { title: "Paint", status: "doing", due: "2026-12-08", who: "Frank Field", upd: "2026-12-03" },
];
const v = defaultView(fields);
ok(visibleFields(fields, v).map((f) => f.key).join() === "title,status,due,who", "default hides only hiddenByDefault");
ok(visibleFields(fields, { ...v, hidden: ["title", "status"] }).map((f) => f.key)[0] === "title", "locked field was hidden");
ok(visibleFields(fields, { ...v, order: ["due", "title"] }).map((f) => f.key).join() === "due,title,status,who", "order not applied");
const g = applyView(rows, fields, { ...v, sort: { key: "due", dir: "asc" } })[0].rows.map((r) => r.title);
ok(g.join() === "Paint,Outlet 10,outlet 2", "date sort with blanks last: " + g);
const gd = applyView(rows, fields, { ...v, sort: { key: "due", dir: "desc" } })[0].rows.map((r) => r.title);
ok(gd.join() === "Outlet 10,Paint,outlet 2", "blanks last when descending: " + gd);
ok(applyView(rows, fields, { ...v, sort: { key: "title", dir: "asc" } })[0].rows.map((r) => r.title).join() === "outlet 2,Outlet 10,Paint", "natural, case-blind text sort");
const grp = applyView(rows, fields, { ...v, group: "status" });
ok(grp.map((x) => x.label).join() === "To Do,In Progress,Done", "groups follow status order: " + grp.map((x) => x.label));
ok(applyView(rows, fields, { ...v, group: "who" }).at(-1).label === "No assigned", "blank group last");
ok(matches(rows[0], fields, [{ key: "who", op: "is", value: "frank field" }]) && !matches(rows[1], fields, [{ key: "who", op: "is", value: "frank field" }]), "people includes");
ok(matches(rows[2], fields, [{ key: "due", op: "before", value: "2026-12-09" }]) && !matches(rows[1], fields, [{ key: "due", op: "before", value: "2026-12-09" }]), "date before ignores blanks");
ok(applyView(rows, fields, { ...v, filters: [{ key: "status", op: "is_not", value: "done" }, { key: "title", op: "contains", value: "out" }] })[0].rows.length === 1, "filters combine (AND)");
ok(matches(rows[0], fields, [{ key: "gone", op: "is", value: "x" }]), "a filter on a removed field hid rows");
// stored data is cleaned
const bad = cleanPage({ active: "zzz", views: [{ id: "a<script>", name: "x".repeat(99), hidden: ["status", "nope", 5], filters: [{ key: "status", op: "drop table", value: 1 }, { key: "due", op: "after", value: "2026" }], sort: { key: "nope" }, group: "__proto__" }, "junk"] }, fields);
ok(bad.views[0].id === "default" && bad.views.length === 2, "default view not added first");
const a = bad.views[1];
ok(a.id === "ascript" && a.name.length === 40 && a.hidden.join() === "status", "ids, names, fields not cleaned");
ok(a.filters.length === 1 && a.filters[0].op === "after" && a.sort === null && a.group === null, "bad filters/sort/group kept");
ok(bad.active === "default", "unknown active view kept");
ok(cleanPage({ views: Array.from({ length: 50 }, (_, i) => ({ id: "v" + i })) }, fields).views.length <= 21, "view count not capped");
ok(cleanPage(null, fields).views[0].hidden.join() === "upd", "default view for a new person");
// company views
const U = "0b3c4d5e-1111-4222-8333-944455556666";
const cv = companyViews([{ id: U, name: "Walkthrough", settings: { hidden: ["due", "nope"], group: "status", filters: [{ key: "x", op: "is" }] } },
  { id: "not-a-uuid", name: "x", settings: {} }, { id: U.replace("0b", "0c"), name: 5, settings: "junk" }], fields);
ok(cv.length === 2 && cv[0].id === "c-" + U && cv[0].hidden.join() === "due" && cv[0].group === "status" && cv[0].filters.length === 0, "company rows not cleaned");
ok(cv[1].name === "5" || cv[1].name === "View", "bad company name not handled");
ok(isCompanyId("c-" + U) && !isCompanyId("c-x") && !isCompanyId(U) && companyRowId("c-" + U) === U, "company id helpers");
ok(cleanPage({ active: "c-" + U }, fields).active === "c-" + U, "active company view not kept");
ok(cleanPage({ active: "c-<script>" }, fields).active === "default", "bad company id kept as active");
ok(cleanPage({ views: [{ id: "c-" + U, name: "spoof" }] }, fields).views.every((v) => !v.id.startsWith("c-")), "personal view can pose as a company view");
ok(!("id" in settingsOf(cv[0])) && !("name" in settingsOf(cv[0])), "settings carry id/name");
ok(sameSettings(cv[0], { ...cv[0], name: "other" }) && !sameSettings(cv[0], { ...cv[0], group: null }), "sameSettings");
console.log(fails ? `${fails} FAILED` : "ALL VIEW ENGINE CHECKS PASSED"); process.exit(fails ? 1 : 0);
