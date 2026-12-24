// All Projects, section by section (owner 2026-12-09: "That [Pick a Project] screen needs to go away on every single
// page … if I click on any of those side menu options, it should just automatically bring me to all projects").
// In All Projects (Company View) a side-menu section no longer asks which project: it shows that section for every
// project at once, drawn into #v-all (page fixes "all-projects-*" in scripts/hub-page-fixes.mjs):
//  - list sections (invoices, estimates, draws, change orders, documents, closeout, phases, photos, punch, RFIs): one
//    combined list built from the lists the page already keeps per project (`company[projectId][key]`; RFIs are read
//    through /api/hub/read like the RFIs tab does). Each row carries the project's name; tapping it opens that project
//    on that section at that item.
//  - sections where a combined list makes no sense (budget, job cost, "From clients & subs", anything new): one row per
//    project with its key numbers; tapping it opens the project on that section.
//  - a project dropdown on top ("All Projects" + each project) jumps into a project on the same section.
//  - Invoices (money people) is the Unpaid Bills layout instead (src/hub/invoicelist.ts): Unpaid | Paid | All, by
//    subcontractor or by project, project dropdown that filters in place, search, Print; a row opens the invoice.
// Money: rows show amounts only for people who handle money (window.__ubMoney, set by src/app/hub/route.ts from the same
// my_money switch that hides the money tabs); the database already leaves money out of everyone else's lists.
// No HTML from strings: every row is built with createElement / textContent (security scan).
// Readable project lines (owner OK 2026-12-10, plan docs/plans/project-notes-cleanup.md): a "one row per project" row
// says one short line (src/hub/factline.ts: "Owner: X · T&M (+ fee% for money people) · Permit Y", or the street
// address until the project has facts), at most 70 characters on one line, never the old paragraph. Field › Changes
// is a real combined list: the signed change orders of every project, read like the Changes tab does
// (/api/hub/cofield, which never sends a price).
// Project status (0052, src/hub/status.ts): Closed projects are left out (labels on Bidding / On hold), with "Show closed
// (n)" in the header; a closed project's unpaid invoices still show (money still owed), and Inspections keeps its open
// inspections (src/hub/inspections.ts gets them as `hidden`).
import { FACT_LINE_JS } from "@/hub/factline";

export const ALL_STYLE = `<style>
body:not(.is-company) #v-all{display:none!important}
#v-all .ub-all-head{display:flex;flex-wrap:wrap;align-items:flex-end;gap:10px 14px}
#v-all .ub-all-head .grow{flex:1;min-width:200px}
#v-all .ub-all-pick{display:flex;flex-direction:column;gap:4px;font-size:12px;color:rgba(255,255,255,.7);min-width:0;max-width:100%}
#v-all .ub-all-pick select{min-width:220px;max-width:100%;height:40px;font-size:14px}
#v-all .ub-all-list{padding:0;overflow:hidden}
#v-all .ub-all-row{display:grid;grid-template-columns:minmax(0,1fr) auto;column-gap:12px;row-gap:3px;width:100%;min-height:52px;text-align:left;padding:12px 16px;border:0;
  border-top:1px solid rgba(255,255,255,.08);background:transparent;color:inherit;font:inherit;cursor:pointer;transition:background-color 120ms cubic-bezier(0.23,1,0.32,1)}
#v-all .ub-all-row:first-child{border-top:0}
@media (hover:hover) and (pointer:fine){#v-all .ub-all-row:hover{background:rgba(255,255,255,.06)}}
#v-all .ub-all-row:focus-visible{outline:2px solid rgba(255,255,255,.6);outline-offset:-2px}
#v-all .ub-all-chip{grid-column:1;display:inline-flex;align-items:center;gap:6px;justify-self:start;max-width:100%;padding:2px 9px 2px 3px;border-radius:999px;
  background:rgba(255,255,255,.1);font-size:11.5px;font-weight:600;color:rgba(255,255,255,.9);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#v-all .ub-all-chip i{flex:none;width:16px;height:16px;border-radius:50%;background:var(--c,#6aa8ff);color:#141316;font:700 8.5px/16px "IBM Plex Sans",system-ui,sans-serif;font-style:normal;text-align:center}
#v-all .ub-all-chip span{overflow:hidden;text-overflow:ellipsis}
#v-all .ub-all-t{grid-column:1;font-weight:600;font-size:14.5px;overflow-wrap:anywhere}
#v-all .ub-all-s{grid-column:1;font-size:12.5px;color:rgba(255,255,255,.72);overflow-wrap:anywhere}
#v-all .ub-all-s.ub-all-one{overflow-wrap:normal;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0}
#v-all .ub-all-r{grid-column:2;grid-row:1 / span 3;align-self:center;display:flex;flex-direction:column;align-items:flex-end;gap:4px;text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums}
#v-all .ub-all-r b{font-size:14.5px}
#v-all .ub-all-r small{font-size:11.5px;color:rgba(255,255,255,.65)}
#v-all .ub-all-more{display:block;width:100%;padding:12px;border:0;border-top:1px solid rgba(255,255,255,.08);background:transparent;color:#fff;font:inherit;font-weight:600;cursor:pointer}
#v-all .ub-all-empty{padding:18px 16px;margin:0;color:rgba(255,255,255,.72)}
@media (max-width:760px){#v-all .ub-all-pick,#v-all .ub-all-pick select{width:100%;min-width:0}#v-all .ub-all-row{padding:12px 14px}}
@media print{#v-all .ub-all-pick{display:none}}
</style>`;

export const ALL_SCRIPT = `(function(){
"use strict";
var H = window.__hubAPI, sec = document.getElementById("v-all"); if (!H || !sec || !H.allData) return;
var MONEY = window.__ubMoney === true;
${FACT_LINE_JS}
var L = function(k, v, en){ var s = window.UBL ? window.UBL(k, v) : k; return s === k ? (en || k) : s; };
var LIMIT = 150, showAll = {}, rfis = {at:0, by:{}, busy:false}, cof = {at:0, by:{}, busy:false, off:false}, raf = 0, lastView = "";
function mk(tag, cls, text){ var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = String(text); return e; }
function tabLabel(t){ var b = document.querySelector('.side-btn[data-tab="' + t + '"]'); var s = b && (b.getAttribute("aria-label") || b.textContent || "").trim(); return s || L("hub.tab." + t, null, t); }
function ini(s){ return String(s || "").split(/\\s+/).filter(Boolean).slice(0, 2).map(function(w){ return w[0].toUpperCase(); }).join("") || "?"; }
function col(s){ var h = 0, x = String(s || ""); for (var i = 0; i < x.length; i++) h = (h * 31 + x.charCodeAt(i)) >>> 0; return ["#6aa8ff","#5ee69a","#ffc95c","#ff7db0","#9b8cff","#4fc3e8","#ffb35c","#b8e986"][h % 8]; }
var F = function(){ return H.allFmt; };
var fd = function(d){ return d ? F().fdate(String(d).slice(0, 10)) : ""; };
var amt = function(n){ return MONEY && n !== "" && n != null && !isNaN(+n) ? F().money(+n) : ""; };
var join = function(a){ return a.filter(function(x){ return x; }).join(" · "); };
// one list section: where its records are, and what a row says
var LISTS = {
  invoices: {money:true, key:"invoices", date:function(x){ return x.invoiceDate; }, row:function(x){ var st = F().status(x);
    return {t:join([x.vendor, x.invoiceNo ? "#" + x.invoiceNo : ""]), s:join([fd(x.invoiceDate), F().STATUS_LABEL[st] || ""]), a:amt(x.amount)}; }},
  estimates: {money:true, key:"estimates", date:function(x){ return x.date; }, row:function(x){
    return {t:x.vendor, s:join([x.type, x.number, fd(x.date), F().EST_LABEL[F().estState(x)] || ""]), a:amt(x.amount)}; }},
  draws: {money:true, key:"draws", date:function(x){ return x.requestedDate || x.fundedDate; }, row:function(x){
    return {t:L("hub.m.drawN", {n:x.number}, "Draw " + x.number), s:join([L("hub.m.dst." + (x.status || "draft"), null, x.status), fd(x.requestedDate)]), a:amt(x.requestedAmount || x.fundedAmount)}; }},
  changes: {money:true, key:"changeOrders", date:function(x){ return x.identified; }, row:function(x){
    return {t:join(["CO " + (x.number || ""), x.description]), s:join([F().CO_STATUS[x.status] || x.status, fd(x.identified)]), a:amt(x.amount)}; }},
  documents: {key:"documents", date:function(x){ return x.date; }, row:function(x){ return {t:x.title || x.from || "—", s:join([x.rev ? (/^\\d/.test(String(x.rev)) ? "Rev " + x.rev : x.rev) : "", fd(x.date), x.from])}; }},
  closeout: {key:"closeout", date:function(x){ return (x.done ? "0" : "1") + (x.due || ""); }, row:function(x){
    return {t:x.item || "—", s:join([x.responsible, x.done ? L("hub.p.st.done", null, "Done") : fd(x.due)])}; }},
  schedule: {key:"phases", date:function(x){ return x.start; }, row:function(x){
    return {t:x.name || "—", s:join([x.start ? fd(x.start) + (x.finish ? " – " + fd(x.finish) : "") : "", F().PH_STATUS[x.status] || "", x.who])}; }},
  photos: {key:"photos", date:function(x){ return x.date; }, row:function(x){
    return {t:x.title || x.building || fd(x.date) || "—", s:join([fd(x.date), L("hub.pho.n.other", {n:+x.count || 0}, (+x.count || 0) + " photos")])}; }},
  punch: {key:"punch", date:function(x){ return (x.status === "done" ? "0" : "1") + (x.due || x.createdAt || ""); }, row:function(x){
    return {t:x.title || "—", s:join([(F().P_ST[x.status] || {}).l, x.due ? fd(x.due) : "", (x.assignees || []).join(", "), x.location])}; }},
  // Field › Changes: signed change orders without prices (0041), newest signed first
  cofield: {key:"cofield", date:function(x){ return x.approvedOn || x.identified || ""; }, row:function(x){
    var n = x.number == null ? "CO" : /^[0-9]+$/.test(String(x.number)) ? "CO " + x.number : String(x.number);
    return {t:join([n, x.description || L("hub.cof.noDesc", null, "No description")]), s:join([x.approvedOn ? L("hub.cof.signedOn", {date:fd(x.approvedOn)}, "Signed " + fd(x.approvedOn)) : L("hub.cof.signed", null, "Signed"), x.workDone === true ? L("hub.cof.workStarted", null, "Work started") : ""])}; }},
  rfis: {key:"rfis", date:function(x){ return (x.status === "closed" ? "0" : "1") + (x.needBy || x.sentOn || ""); }, row:function(x){
    return {t:join([x.number ? "RFI #" + x.number : "RFI", x.subject]), s:join([L("hub.rfi.st." + (x.status || "draft"), null, x.status), x.needBy ? fd(x.needBy) : ""])}; }},
};
var MONEY_TABS = {invoices:1, estimates:1, draws:1, changes:1, budget:1, jobcost:1, estimator:1};
// RFIs aren't in the page's company lists: read them like the RFIs tab (the database decides what comes back)
function loadRfis(ps){
  if (rfis.busy || Date.now() - rfis.at < 20000) return;
  rfis.busy = true; var by = {}, ids = ps.map(function(p){ return p.id; }), parts = [];
  for (var i = 0; i < ids.length; i += 40) parts.push(ids.slice(i, i + 40));
  Promise.all(parts.map(function(g){ return fetch("/api/hub/read?parents=" + g.map(function(id){ return encodeURIComponent("projects/" + id + "/rfis"); }).join("|"), {credentials:"same-origin", cache:"no-store"})
    .then(function(r){ return r.ok ? r.json() : {}; }).then(function(j){ g.forEach(function(id){ by[id] = (j["projects/" + id + "/rfis"] || []).map(function(r){ var d = r.data || {}; d.id = r.id; return d; }); }); }); }))
    .catch(function(){}).then(function(){ rfis = {at:Date.now(), by:by, busy:false}; schedule(); });
}
// Changes (Field): each project's signed change orders from /api/hub/cofield (whitelisted fields, never amounts or
// notes), four projects at a time. {off:true} = 0041 not run yet: the list says so instead of loading forever.
function loadCof(ps){
  if (cof.busy || cof.off || Date.now() - cof.at < 30000) return;
  cof.busy = true; var by = {}, queue = ps.map(function(p){ return p.id; }), off = false;
  function one(){ var id = queue.shift(); if (!id) return Promise.resolve();
    return fetch("/api/hub/cofield?project=" + encodeURIComponent(id), {credentials:"same-origin", cache:"no-store"})
      .then(function(r){ return r.ok ? r.json() : {}; }).then(function(j){ if (j && j.off) off = true; by[id] = Array.isArray(j && j.rows) ? j.rows : []; })
      .catch(function(){}).then(one); }
  Promise.all([one(), one(), one(), one()]).then(function(){ cof = {at:Date.now(), by:by, busy:false, off:off}; schedule(); });
}
function chip(p){ var c = mk("span", "ub-all-chip"), i = mk("i", "", ini(F().projName(p))); i.style.setProperty("--c", col(p.id)); i.setAttribute("aria-hidden", "true"); c.appendChild(i);
  var PS = window.__ubPS, st = PS ? PS.of(p) : "active"; c.appendChild(mk("span", "", F().projName(p) + (st !== "active" ? " · " + PS.word(st) : ""))); if (st !== "active") c.setAttribute("data-st", st); return c; }
function rowEl(p, r, tab, item){
  var b = mk("button", "ub-all-row"); b.type = "button"; b.setAttribute("data-all-p", p.id); if (item) b.setAttribute("data-all-i", item);
  b.appendChild(chip(p)); b.appendChild(mk("span", "ub-all-t", r.t || "—")); if (r.s){ var se = mk("span", "ub-all-s" + (r.one ? " ub-all-one" : ""), r.s); if (r.one) se.setAttribute("data-ub-line", "1"); b.appendChild(se); }
  if (r.a || r.a2){ var rr = mk("span", "ub-all-r"); if (r.a) rr.appendChild(mk("b", "", r.a)); if (r.a2) rr.appendChild(mk("small", "", r.a2)); b.appendChild(rr); }
  b.addEventListener("click", function(){ H.openAt(p.id, tab, item || ""); });
  return b;
}
function head(tab, ps, lead){
  var h = mk("div", "toolbar ub-all-head"), g = mk("div", "grow");
  g.appendChild(mk("h2", "", tabLabel(tab))); g.appendChild(mk("span", "muted", lead)); h.appendChild(g);
  var lab = mk("label", "ub-all-pick"); lab.appendChild(mk("span", "", L("hub.allp.project", null, "Project")));
  var s = mk("select"); s.id = "ub-all-proj"; s.setAttribute("aria-label", L("hub.allp.project", null, "Project"));
  var o = mk("option", "", L("hub.m.co.all", null, "All Projects")); o.value = ""; s.appendChild(o);
  ps.forEach(function(p){ var x = mk("option", "", F().projName(p)); x.value = p.id; s.appendChild(x); });
  s.value = ""; s.addEventListener("change", function(){ if (s.value) H.openAt(s.value, tab, ""); });
  lab.appendChild(s); h.appendChild(lab);
  var PS = window.__ubPS, nc = PS ? PS.closedN() : 0;
  if (PS && (nc || PS.showClosed)){ var tb = mk("button", "ub-ps-toggle", PS.showClosed ? L("hub.ps.hideClosed", null, "Hide closed projects") : L("hub.ps.showClosed", {n:nc}, "Show closed (" + nc + ")"));
    tb.type = "button"; tb.id = "ub-all-closed"; tb.setAttribute("aria-pressed", String(!!PS.showClosed)); tb.addEventListener("click", function(){ PS.setShowClosed(!PS.showClosed); }); h.appendChild(tb); }
  return h;
}
function draw(tab){
  var d = H.allData(), all = d.projects.slice().sort(function(a, b){ return F().projName(a).localeCompare(F().projName(b)); });
  var PS = window.__ubPS, ps = PS ? all.filter(PS.vis) : all, hid = PS ? all.filter(function(p){ return !PS.vis(p); }) : [];
  // Invoices: the Unpaid Bills layout for every project (src/hub/invoicelist.ts, owner 2026-12-09). The list keeps its
  // box between redraws so the search box keeps what is typed while project lists arrive.
  if (tab === "invoices" && MONEY && window.__ubInvList){
    var host = lastView === tab ? sec.querySelector("#ub-all-inv") : null;
    if (!host){ sec.textContent = ""; host = mk("div", "ub-ap"); host.id = "ub-all-inv"; sec.appendChild(host); }
    var rows0 = [];
    ps.forEach(function(p){ var c = d.company[p.id] || {}, nm = F().projName(p);
      (c.invoices || []).forEach(function(x){ rows0.push(window.__ubInvList.rowOf(F(), p, nm, x, c.draws || [])); }); });
    // a closed project's bills that are still owed stay in the list
    hid.forEach(function(p){ var c = d.company[p.id] || {}, nm = F().projName(p);
      (c.invoices || []).forEach(function(x){ if ((+F().owedOf(x) || 0) > 0) rows0.push(window.__ubInvList.rowOf(F(), p, nm, x, c.draws || [])); }); });
    window.__ubInvList.draw(host, {scope:"all", rows:rows0, where:window.UB_CO_NAME || L("hub.m.co.all", null, "All Projects"),
      open:function(r){ H.openAt(r.p.id, "invoices", r.id); }});
    lastView = tab; return;
  }
  // a section that draws its own All Projects list (Inspections, src/hub/inspections.ts) registers it here
  var own = window.__ubAllTabs && window.__ubAllTabs[tab];
  if (typeof own === "function"){
    var y0 = lastView === tab ? window.scrollY : -1;
    var out = own({data:d, projects:ps, hidden:hid, fmt:F(), head:function(lead){ return head(tab, ps, lead); }, chip:chip,
      row:function(p, r, item){ return rowEl(p, r, tab, item); }, redraw:function(){ draw(tab); }});
    sec.textContent = ""; if (out) sec.appendChild(out); lastView = tab;
    if (y0 >= 0) window.scrollTo({top:y0, behavior:"instant"});
    return;
  }
  var box = mk("div", "panel ub-all-list"), cfg = LISTS[tab], frag = document.createDocumentFragment();
  if (MONEY_TABS[tab] && !MONEY){
    frag.appendChild(head(tab, ps, L("hub.allp.leadSum", null, "Every project. Tap one to open it."))); box.appendChild(mk("p", "ub-all-empty", L("hub.allp.noMoney", null, "Only people who handle money can see this.")));
  } else if (cfg){
    if (tab === "rfis") loadRfis(ps);
    if (tab === "cofield") loadCof(ps);
    var rows = [];
    ps.forEach(function(p){ var list = tab === "rfis" ? (rfis.by[p.id] || []) : tab === "cofield" ? (cof.by[p.id] || []) : ((d.company[p.id] || {})[cfg.key] || []);
      list.forEach(function(x){ rows.push({p:p, x:x, k:String(cfg.date(x) || "")}); }); });
    rows.sort(function(a, b){ return b.k.localeCompare(a.k); });
    var n = new Set(rows.map(function(r){ return r.p.id; })).size;
    frag.appendChild(head(tab, ps, rows.length ? L("hub.allp.lead", {n:rows.length, p:n}, rows.length + " across " + n + " projects. Tap one to open it.") : L("hub.allp.leadSum", null, "Every project. Tap one to open it.")));
    var max = showAll[tab] ? rows.length : Math.min(rows.length, LIMIT);
    for (var i = 0; i < max; i++){ var r = rows[i]; box.appendChild(rowEl(r.p, cfg.row(r.x), tab, r.x.id)); }
    if (!rows.length) box.appendChild(mk("p", "ub-all-empty", (tab === "rfis" && !rfis.at) || (tab === "cofield" && !cof.at) ? L("hub.est.loading", null, "Loading…")
      : tab === "cofield" && cof.off ? L("hub.facts.cofOff", null, "Signed changes aren't switched on yet.") : tab === "cofield" ? L("hub.facts.cofNone", null, "No signed change orders in any project yet.") : L("hub.allp.none", null, "Nothing here yet in any project.")));
    if (rows.length > max){ var m = mk("button", "ub-all-more", L("hub.allp.more", {n:rows.length}, "Show all " + rows.length)); m.type = "button";
      m.addEventListener("click", function(){ showAll[tab] = true; draw(tab); }); box.appendChild(m); }
  } else {
    // one row per project with its key numbers (budget, job cost, From clients & subs, …)
    frag.appendChild(head(tab, ps, L("hub.allp.leadSum", null, "Every project. Tap one to open it.")));
    ps.forEach(function(p){ var c = d.company[p.id] || {}, inv = c.invoices || [], r = {t:F().projName(p), s:ubFactLine(p, MONEY), one:true};
      if (MONEY && MONEY_TABS[tab]){ var t = F().totals(inv), open = inv.reduce(function(s, i){ return s + (+F().owedOf(i) || 0); }, 0);
        r.a = F().money(t.invoiced); r.a2 = L("hub.allp.openAmt", {amt:F().money(open)}, F().money(open) + " open"); r.s = ubCut(join([L("hub.allp.nInv", {n:inv.length}, inv.length + " invoices"), r.s]), 70); }
      box.appendChild(rowEl(p, r, tab, "")); });
    if (!ps.length) box.appendChild(mk("p", "ub-all-empty", L("hub.allp.none", null, "Nothing here yet in any project.")));
  }
  frag.appendChild(box);
  var y = lastView === tab ? window.scrollY : -1;
  sec.textContent = ""; sec.appendChild(frag); lastView = tab;
  if (y >= 0) window.scrollTo({top:y, behavior:"instant"});
}
var want = "";
function schedule(){ if (raf) return; raf = requestAnimationFrame(function(){ raf = 0; var d = H.allData(); if (H.pid === H.COMPANY && want && want === d.view) draw(want); }); }
window.__ubAll = function(view){
  var vc = document.getElementById("v-company");
  if (H.pid !== H.COMPANY || view === "overview" || view === "calendar"){ sec.hidden = true; want = ""; return; }
  if (vc) vc.hidden = true; sec.hidden = false;
  if (want !== view){ want = view; lastView = ""; try { draw(view); } catch(e){ console.error("ub-all", view, e && e.message); } } else schedule();
};
// "Show closed" changed (src/hub/status.ts): draw the section again
document.addEventListener("ub-ps-change", function(){ var d1 = H.allData(); if (H.pid === H.COMPANY && want && want === d1.view){ lastView = ""; try { draw(want); } catch(e){} } });
// the page may already be in All Projects on a section when this loads
try { var d0 = H.allData(); if (H.pid === H.COMPANY) window.__ubAll(d0.view); } catch(e){}
})();`;
