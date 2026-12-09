// Invoices in the Unpaid Bills layout (owner 2026-12-09: "the new Invoices page is confusing … make it look and list the
// bills as close as possible to the Unpaid Bills report"). One list, used in two places:
//  - All Projects → Invoices (src/hub/allprojects.ts calls window.__ubInvList.draw): every project's invoices;
//  - a project's Invoices tab (window.__ubInvTab, called by the page's renderInvoices through the page fix
//    "invoice-list-render-hook"): that project's invoices, on top of the tab. The tab's own toolbar and table (filters,
//    categories, draws, bank documents, CSV) stay, folded under "Full ledger"; "+ Add invoice" and "Prepare next draw"
//    (the page's own buttons, moved, not copied) sit in the list's controls. Tapping a row opens the page's own invoice
//    form (edit, files, status, payments), so every action works as before.
// The look is the Unpaid Bills page's own stylesheet (src/hub/apstyle.ts), scoped to .ub-ap. The rules (owed, status,
// aging, due date, billing status, pay online) are the page's own functions (window.__hubAPI.allFmt), never a copy.
//   Unpaid | Paid | All: Unpaid = still owed (amount = what is owed, like the sheet), Paid = nothing owed (amount =
//   what was paid), All = every invoice (amount = the invoice amount). Stats, group totals and TOTAL follow the switch,
//   the project dropdown and the search.
// Money: the list exists only for people with the money switch (window.__ubMoney); everyone else gets nothing from it,
// and the database already leaves invoices out of their copy.
// No HTML from strings: everything is built with createElement / textContent; links are https or the site's own
// /_blob/<id> files only (security scan).
import { AP_GLASS_VARS, AP_PRINT_VARS, apAppRules, apGlassRules, apRules } from "@/hub/apstyle";

const S = ".ub-ap ";
export const INVLIST_STYLE = `<style>
.ub-ap{${AP_GLASS_VARS};color:var(--fg);background:rgba(24,23,25,.95);border:1px solid rgba(255,255,255,.14);border-radius:30px;
 box-shadow:0 10px 28px -14px rgba(0,0,0,.55),inset 0 1px 0 rgba(255,255,255,.08);padding:28px max(16px,min(28px,4vw)) 32px;font-size:13px;line-height:1.4;min-width:0}
${apRules(S)}
${apGlassRules(S)}
${apAppRules(S)}
.ub-ap h1,.ub-ap h2{font-family:inherit;font-stretch:normal}
.ub-ap h1{font-size:24px}
.ub-ap th{letter-spacing:normal;text-transform:none;background:none;white-space:nowrap;font-weight:500}
.ub-ap .tabs a{cursor:pointer;user-select:none}
.ub-ap .empty{display:block;text-align:left;padding:20px 0}
.ub-ap .chip{cursor:pointer}
.ub-ap .ghead{display:flex;grid-template-columns:none}
.ub-ap .ghead h2{min-width:0;overflow-wrap:anywhere}
.ub-ap tbody tr{cursor:pointer;transition:background-color 120ms cubic-bezier(0.23,1,0.32,1)}
@media (hover:hover) and (pointer:fine){.ub-ap tbody tr:hover{background:rgba(255,255,255,.05)}}
/* the Hub's glass table rows (rounded boxes, spaced rows) don't apply here: the sheet's plain ruled rows do */
html body .ub-ap table{border-collapse:collapse;border-spacing:0}
html body .ub-ap thead th{border:0!important;border-bottom:1px solid var(--rule)!important;padding:9px 6px 7px;letter-spacing:normal;color:var(--faint)}
html body .ub-ap tbody td,html body .ub-ap tbody tr:hover td{background:transparent!important;border:0!important;border-bottom:1px solid var(--rule)!important;border-radius:0;vertical-align:top}
html body.is-company .ub-ap nav.tabs{display:flex!important}
.ub-ap tbody tr:focus-visible{outline:2px solid var(--link);outline-offset:-2px}
.ub-ap td.first .nm{overflow-wrap:anywhere}
.ub-ap .note{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;overflow-wrap:anywhere}
.ub-ap td .k{display:none}
.ub-ap .bs-none{color:var(--faint)}
.ub-ap .controls .btn{height:auto}
/* supplier roll-up (docs/plans/supplier-materials.md): one row per job per supplier, opening to each invoice */
.ub-ap .roll-n{display:none;margin-left:8px;color:var(--muted);font-size:11.5px;white-space:nowrap}
.ub-ap tr.roll td.first .nm::before{content:"\\25B8";display:inline-block;margin-right:6px;color:var(--faint);transition:transform 160ms cubic-bezier(0.23,1,0.32,1)}
.ub-ap tr.roll[aria-expanded="true"] td.first .nm::before{transform:rotate(90deg)}
html body .ub-ap tr.roll-x td{padding:0 6px 10px 22px!important}
.ub-ap tr.roll-x{cursor:default}
.ub-ap .ri-list{display:flex;flex-direction:column;gap:2px;min-width:0}.ub-ap .ri-old{color:var(--muted);font-size:12px;padding:6px 0 2px}
.ub-ap .ri{display:grid;grid-template-columns:minmax(0,7.5em) minmax(0,1fr) auto auto;gap:4px 12px;align-items:baseline;padding:6px 0;border-top:1px solid var(--rule);min-width:0}
.ub-ap .ri .rd{color:var(--muted);white-space:nowrap}
.ub-ap .ri .rn{overflow-wrap:anywhere;min-width:0}
.ub-ap .ri .rn button{all:unset;cursor:pointer;color:var(--link);overflow-wrap:anywhere}
.ub-ap .ri .ra{font-variant-numeric:tabular-nums;text-align:right;white-space:nowrap}
.ub-ap .ri .ro{white-space:nowrap}
.ub-ap .ri .ro button,.ub-ap .ri .ro a{font:inherit;font-size:12px;padding:3px 10px;border-radius:999px;border:1px solid var(--rule);background:transparent;color:var(--link);cursor:pointer;text-decoration:none}
.ub-ap .ri .ro .nofile{color:var(--faint);font-size:12px}
.ub-ap .ri .rv{grid-column:1/-1;min-width:0}
.ub-ap .ri .rv img{display:block;width:100%;max-width:760px;height:auto;border-radius:8px;background:#fff;margin-top:6px}
.ub-ap .ub-led{margin-top:18px}
#v-invoices.ub-inv-on:not(.ub-led-on) > .toolbar,#v-invoices.ub-inv-on:not(.ub-led-on) > .table-wrap,
#v-invoices.ub-inv-on:not(.ub-led-on) > #inv-empty,#v-invoices.ub-inv-on:not(.ub-led-on) > #inv-note{display:none!important}
@media (max-width:640px){
 .ub-ap{border-radius:22px;padding:18px 14px 20px}
 .ub-ap h1{font-size:20px}
 .ub-ap .controls{gap:8px}
 .ub-ap .ap-sel,.ub-ap .search{flex:1 1 100%;width:100%}
 .ub-ap .tw{overflow:visible}
 .ub-ap table,.ub-ap tbody{display:block;min-width:0;width:100%}
 .ub-ap thead{display:none}
 html body .ub-ap tbody td,html body .ub-ap tbody tr:hover td{border-bottom:0!important}
 .ub-ap tbody tr{display:flex;flex-wrap:wrap;align-items:baseline;padding:9px 6px;border-bottom:1px solid var(--rule)}
 .ub-ap tbody tr::after{content:"";order:1;flex-basis:100%;height:3px}
 .ub-ap td{display:block;border:0;padding:0;width:auto}
 .ub-ap td.first{order:0;flex:1 1 0;min-width:0;width:auto;padding-right:10px}
 .ub-ap td.amt{order:0;flex:none;width:auto;font-weight:600;font-size:14px}
 .ub-ap td.l2{order:2;flex:none;font-size:11.5px;white-space:nowrap;width:auto;padding:0}
 .ub-ap td.d{color:var(--muted)}
 .ub-ap td.l2 ~ td.l2::before{content:"·";margin:0 6px;color:var(--faint);font-weight:400;font-style:normal}
 .ub-ap td.st{padding-left:0}
 .ub-ap td .k{display:inline}
 .ub-ap td .cy{display:none}
 .ub-ap .note{max-width:none}
 .ub-ap .total h2{font-size:14px}
 .ub-ap .total .gt{font-size:18px}
 .ub-ap .roll-n{display:inline-block}
 .ub-ap tr.roll td.ref{display:none}
 .ub-ap tr.roll-x{display:block;padding:0 0 8px;border-bottom:1px solid var(--rule)}
 .ub-ap tr.roll-x::after{display:none}
 html body .ub-ap tr.roll-x td{display:block;width:100%;padding:0 4px!important}
 .ub-ap .ri{grid-template-columns:auto minmax(0,1fr) auto;font-size:12.5px}
 .ub-ap .ri .ro{grid-column:1/-1}
}
@media print{
 .ub-ap{${AP_PRINT_VARS};background:#fff;color:#14171c;border:0;box-shadow:none;padding:0}
 .ub-ap .controls,.ub-ap .ub-led{display:none!important}
 .ub-ap table{min-width:0}.ub-ap .tw{overflow:visible}
 .ub-ap .ghead{-webkit-print-color-adjust:exact;print-color-adjust:exact}
}
</style>`;

export const INVLIST_SCRIPT = `(function(){
"use strict";
if (window.__ubInvList) return;
var H = window.__hubAPI; if (!H || !H.allFmt) return;
var MONEY = window.__ubMoney === true;
var L = function(k, v, en){ var s = window.UBL ? window.UBL(k, v) : k; return s === k ? (en || k) : s; };
var ORDER = ["paid","open","draw","unbilled","personal","hold","othersub","done"];
var ISO = /^\\d{4}-\\d{2}-\\d{2}$/;
function mk(tag, cls, text){ var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = String(text); return e; }
var md = function(s){ s = String(s || "").slice(0, 10); return ISO.test(s) ? s.slice(5, 7) + "/" + s.slice(8, 10) + "/" + s.slice(0, 4) : "\\u2014"; };
// MM/DD/YYYY like the sheet; on a phone the century is hidden (MM/DD/YY) so a bill's second line fits
function dateIn(el, s){ var t = md(s); if (!/^\\d\\d\\/\\d\\d\\/\\d{4}$/.test(t)){ el.appendChild(document.createTextNode(t)); return; }
  el.appendChild(document.createTextNode(t.slice(0, 6))); el.appendChild(mk("span", "cy", t.slice(6, 8))); el.appendChild(document.createTextNode(t.slice(8))); }
var r2 = function(n){ return Math.round(n * 100) / 100; };
var str = function(v){ return v == null ? "" : String(v); };
// a link only to an https address or one of the site's own files; anything else is plain text
function okUrl(u){ u = str(u).trim(); return /^https:\\/\\/[^\\s"'<>\\\\]+$/i.test(u) || /^\\/_blob\\/[0-9a-f]{32}$/.test(u) ? u : null; }
// the invoice # opens the bill (its QuickBooks / document link, like the Unpaid Bills sheet) or else its own invoice file
function fileOf(F, x){
  if (F.isHttps(x.link) && okUrl(x.link)) return okUrl(x.link);
  var a = Array.isArray(x.attachments) ? x.attachments.filter(function(f){ return f && typeof f === "object"; }) : [];
  var f = a.filter(function(f){ return f.kind === "invoice"; })[0] || a[0]; if (!f) return null;
  if (f.url) return okUrl(f.url);
  return /^[0-9a-f]{32}$/.test(str(f.id)) ? "/_blob/" + f.id : null;
}
// the invoice's own file (never the QuickBooks link) and whether it can be shown in the page: a picture is shown inline;
// the site's CSP keeps PDFs out of frames, so a PDF opens in a new tab
function ownFile(x){
  var a = Array.isArray(x.attachments) ? x.attachments.filter(function(f){ return f && typeof f === "object" && f.kind !== "payment" && f.kind !== "waiver"; }) : [];
  var f = a.filter(function(f){ return f.kind === "invoice"; })[0] || a[0]; if (!f) return null;
  var u = f.url ? okUrl(f.url) : (/^[0-9a-f]{32}$/.test(str(f.id)) ? "/_blob/" + f.id : null); if (!u) return null;
  var ty = str(f.contentType || f.type).toLowerCase(), nm = str(f.name).toLowerCase();
  return {url:u, img:/^image\\/(png|jpe?g|gif|webp)$/.test(ty) || (!ty && /\\.(png|jpe?g|gif|webp)$/.test(nm))};
}
var store = function(k, v){ try { if (v === undefined) return sessionStorage.getItem(k); sessionStorage.setItem(k, v); } catch(e){} return null; };
var STATE = {};
function stateOf(scope){
  if (!STATE[scope]){ var s = {mode:"unpaid", view:"sub", proj:"", q:""};
    try { var j = JSON.parse(store("ub-invlist-" + scope) || "{}"); if (/^(unpaid|paid|all)$/.test(j.mode)) s.mode = j.mode; if (/^(sub|proj)$/.test(j.view)) s.view = j.view; } catch(e){}
    STATE[scope] = s; }
  return STATE[scope];
}
function keep(scope){ var s = STATE[scope]; store("ub-invlist-" + scope, JSON.stringify({mode:s.mode, view:s.view})); }

// one row per invoice, with everything the list shows worked out by the page's own rules
function rowOf(F, p, pname, x, draws){
  var amt = +x.amount || 0, owed = +F.owedOf(x) || 0, ag = F.aging(x) || {}, st = F.status(x), bs = F.billStatus(x, draws) || "";
  var a;
  if (st === "paid") a = {t: x.paidDate ? L("hub.m.paidOn", {date:md(x.paidDate)}, "Paid " + md(x.paidDate)) : L("hub.ap.s.done", null, "Paid"), past:0};
  else if (ag.bad && ag.d > 0) a = {t:L("hub.ap.past", {n:ag.d}, ag.d + "d past"), past:ag.d};
  else if (x.retainage) a = {t:L("hub.ap.retainage", null, "Retainage"), past:0};
  else if (st === "offsheet") a = {t:(F.STATUS_LABEL || {}).offsheet || "", past:0};
  else a = {t: ag.d == null ? "\\u2014" : L("hub.ap.current", null, "Current"), past:0};
  var note = str(x.description || x.notes).trim().slice(0, 240);
  return {p:p, pname:pname, x:x, id:str(x.id), vendor:str(x.vendor).trim() || "\\u2014", ref:str(x.invoiceNo).trim(), inv:x.invoiceDate, due:x.retainage ? "" : F.dueOf(x),
    owed:owed, paid:Math.max(0, r2(amt - owed)), amt:amt, unpaid:owed > 0.005, over:a.past > 0 && owed > 0.005, age:a, bs:bs,
    isNew:!!F.isNewInv(x), pay:F.payable(x) ? okUrl(x.payLink) : null, file:fileOf(F, x), own:ownFile(x), note:note, sup:str(x.supplierGroup).trim(),
    old:supOld(x, owed),
    s:[x.vendor, pname, x.invoiceNo, x.description, x.notes, x.reference, bs ? L("hub.ap.s." + bs) : ""].map(str).join(" ").toLowerCase()};
}
// Owner 2026-12-09: "ignore anything past 60 days". A supplier invoice (supplierGroup) dated more than 60 days ago
// (rolling) with nothing still owed is hidden from these lists and never goes on a draw; the import also marks it
// supplierIgnored. Money still owed is never hidden, whatever its age.
function supCutoff(){ var d = new Date(); d.setDate(d.getDate() - 60);
  return d.getFullYear() + "-" + ("0" + (d.getMonth() + 1)).slice(-2) + "-" + ("0" + d.getDate()).slice(-2); }
function supOld(x, owed){
  if (!str(x.supplierGroup).trim() || Math.abs(+owed || 0) >= 0.005) return false;
  return x.supplierIgnored === true || (!!x.invoiceDate && str(x.invoiceDate) < supCutoff());
}
var amtOf = function(mode, r){ return mode === "unpaid" ? r.owed : mode === "paid" ? r.paid : r.amt; };
var rank = function(b){ var i = ORDER.indexOf(b); return i < 0 ? ORDER.length : i; };
// Supplier groups (Builders FirstSource, Ace Hardware, …: the invoice's supplierGroup): every invoice of one supplier on
// one project becomes ONE row with what is owed there and "N invoices"; tapping it opens the list of its invoices.
// Amounts are the page's own rules (owedOf / paid / amount) summed, so totals and stats do not change.
function rollup(rows){
  var out = [], at = {};
  rows.forEach(function(r){
    if (!r.sup){ out.push(r); return; }
    var k = r.p.id + "|" + r.sup.toLowerCase(), g = at[k];
    if (!g){ g = at[k] = {roll:true, key:k, p:r.p, pname:r.pname, vendor:r.sup, id:"", ref:"", items:[], owed:0, paid:0, amt:0, unpaid:false, over:false,
      inv:"", due:"", age:{t:"", past:0}, bs:r.bs, isNew:false, pay:null, file:null, note:""}; out.push(g); }
    g.items.push(r); g.owed = r2(g.owed + r.owed); g.paid = r2(g.paid + r.paid); g.amt = r2(g.amt + r.amt);
    g.unpaid = g.unpaid || r.unpaid; g.over = g.over || r.over; g.isNew = g.isNew || r.isNew;
    if (str(r.inv) > str(g.inv)) g.inv = r.inv;
    if (r.unpaid && r.due && (!g.due || r.due < g.due)) g.due = r.due;
    if (r.age.past > g.age.past || (!g.age.t && r.age.t)) g.age = r.age;
    if (g.bs !== r.bs) g.bs = g.bs && r.bs ? (rank(r.bs) < rank(g.bs) ? r.bs : g.bs) : (g.bs || r.bs);
  });
  out.forEach(function(g){ if (g.roll) g.items.sort(function(a, b){ return str(b.inv).localeCompare(str(a.inv)) || a.ref.localeCompare(b.ref, undefined, {numeric:true}); }); });
  return out;
}

// The list. host: an element the list owns. o: {scope, rows, projects:[{id,name}], where, inProject, open(row), extra(controls)}
function draw(host, o){
  var F = H.allFmt, st = stateOf(o.scope);
  if (!host.__ub){ build(host, o, st); }
  var ui = host.__ub; ui.o = o;
  // project dropdown: All projects + each project with invoices (kept as the person left it)
  if (!o.inProject){ var have = {}; o.rows.forEach(function(r){ have[r.p.id] = r.pname; });
    var ids = Object.keys(have).sort(function(a, b){ return have[a].localeCompare(have[b], undefined, {numeric:true}); });
    var sig = ids.map(function(i){ return i + "=" + have[i]; }).join("|");
    if (sig !== ui.sig){ ui.sig = sig; var s = ui.sel; while (s.options.length > 1) s.remove(1);
      ids.forEach(function(i){ var op = mk("option", "", have[i]); op.value = i; s.appendChild(op); });
      if (st.proj && !have[st.proj]) st.proj = ""; s.value = st.proj; } }
  paint(host);
}
function build(host, o, st){
  host.textContent = ""; host.classList.add("ub-ap");
  var ui = host.__ub = {};
  ui.title = host.appendChild(mk("h1", "ub-inv-title"));
  ui.sub = host.appendChild(mk("p", "sub"));
  ui.stats = host.appendChild(mk("div", "stats")); ui.stats.setAttribute("data-ub-stats", "");
  host.appendChild(mk("p", "blurb", L("hub.inv.blurb", null, "Invoice numbers are links: click one to open the bill or its file. Tap a row to open the invoice.")));
  var c = ui.controls = host.appendChild(mk("div", "controls"));
  function seg(label, items, key){
    var n = mk("nav", "tabs"); n.setAttribute("aria-label", label); n.setAttribute("data-ub-" + key, "");
    items.forEach(function(it){ var a = mk("a", "", it[1]); a.href = "#"; a.setAttribute("role", "button"); a.setAttribute("data-v", it[0]);
      a.addEventListener("click", function(e){ e.preventDefault(); e.stopPropagation(); st[key] = it[0]; keep(o.scope); paint(host); });
      n.appendChild(a); });
    return c.appendChild(n);
  }
  ui.modeNav = seg(L("hub.inv.swAria", null, "Which bills"), [["unpaid", L("hub.inv.sw.unpaid", null, "Unpaid")], ["paid", L("hub.inv.sw.paid", null, "Paid")], ["all", L("hub.inv.sw.all", null, "All")]], "mode");
  ui.viewNav = seg(L("hub.ap.viewAria", null, "View"), [["sub", L("hub.ap.tabSub", null, "By Subcontractor")], ["proj", L("hub.ap.tabProj", null, "By Project Address")]], "view");
  var sel = ui.sel = mk("select", "ap-sel"); sel.setAttribute("aria-label", L("hub.ap.projectAria", null, "Project")); sel.setAttribute("data-ub-proj", "");
  var o0 = mk("option", "", L("hub.ap.allProjects", null, "All projects")); o0.value = ""; sel.appendChild(o0);
  sel.addEventListener("change", function(){ st.proj = sel.value; paint(host); });
  if (!o.inProject) c.appendChild(sel);
  var q = ui.q = mk("input", "search"); q.type = "search"; q.placeholder = L("hub.ap.search", null, "Search vendor, project, invoice #, note"); q.setAttribute("aria-label", L("hub.ap.searchAria", null, "Search bills")); q.value = st.q;
  q.addEventListener("input", function(){ st.q = q.value; paint(host); });
  c.appendChild(q);
  var pr = mk("button", "ap-btn", L("hub.ap.print", null, "Print")); pr.type = "button"; pr.addEventListener("click", function(){ window.print(); });
  c.appendChild(pr);
  if (o.extra) o.extra(c);
  ui.body = host.appendChild(mk("div", "ub-inv-groups"));
  var tot = host.appendChild(mk("div", "total")); ui.totalH = tot.appendChild(mk("h2")); ui.grand = tot.appendChild(mk("span", "gt")); ui.grand.setAttribute("data-ub-grand", "");
  if (o.after) o.after(host);
}
function paint(host){
  var ui = host.__ub, o = ui.o, st = stateOf(o.scope), F = H.allFmt, mode = st.mode, byProj = st.view === "proj";
  var t = st.q.trim().toLowerCase();
  var hidOld = {}, nOld = 0;
  var rows = rollup(o.rows.filter(function(r){
    var on = (mode === "all" || (mode === "unpaid") === r.unpaid) && (!st.proj || o.inProject || r.p.id === st.proj) && (!t || r.s.indexOf(t) >= 0);
    if (on && r.old){ var hk = r.p.id + "|" + r.sup.toLowerCase(); hidOld[hk] = (hidOld[hk] || 0) + 1; nOld++; return false; }
    return on; }));
  rows.forEach(function(r){ if (r.roll) r.hidden = hidOld[r.key] || 0; });
  if (!ui.open) ui.open = {};
  [ui.modeNav, ui.viewNav].forEach(function(n, i){ var cur = i ? st.view : mode;
    [].forEach.call(n.children, function(a){ var on = a.getAttribute("data-v") === cur; if (on) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current"); a.setAttribute("aria-pressed", on ? "true" : "false"); }); });
  if (ui.sel.value !== st.proj) ui.sel.value = st.proj;
  var A = function(r){ return amtOf(mode, r); };
  var total = r2(rows.reduce(function(s, r){ return s + A(r); }, 0));
  var owed = r2(rows.reduce(function(s, r){ return s + r.owed; }, 0)), over = r2(rows.reduce(function(s, r){ return s + (r.over ? r.owed : 0); }, 0));
  // groups: by vendor or by project, largest first; rows by billing status, then invoice date
  var m = new Map();
  rows.forEach(function(r){ var k = byProj ? r.p.id : r.vendor.toLowerCase(); if (!m.has(k)) m.set(k, {name:byProj ? r.pname : r.vendor, p:r.p, rows:[]}); m.get(k).rows.push(r); });
  var gs = Array.from(m.values()).map(function(g){ g.total = r2(g.rows.reduce(function(s, r){ return s + A(r); }, 0));
    g.rows.sort(function(a, b){ return rank(a.bs) - rank(b.bs) || str(a.inv).localeCompare(str(b.inv)) || a.vendor.localeCompare(b.vendor); }); return g; })
    .sort(function(a, b){ return b.total - a.total || a.name.localeCompare(b.name); });
  var tk = mode === "unpaid" ? (byProj ? "hub.ap.titleProj" : "hub.ap.titleSub") : "hub.inv.title." + mode + (byProj ? ".proj" : ".sub");
  ui.title.textContent = L(tk, null, "Accounts Payable");
  var nG = gs.length, nB = rows.reduce(function(s, r){ return s + (r.roll ? r.items.length : 1); }, 0);
  ui.sub.textContent = L("hub.inv.subtitle", {where:(o.inProject ? o.where : (st.proj ? (gs[0] && byProj ? gs[0].name : (o.rows.filter(function(r){ return r.p.id === st.proj; })[0] || {}).pname || o.where) : o.where)),
    groups:L(byProj ? (nG === 1 ? "hub.ap.nProjects.one" : "hub.ap.nProjects.other") : (nG === 1 ? "hub.ap.nSubs.one" : "hub.ap.nSubs.other"), {n:nG}),
    bills:L(nB === 1 ? "hub.ap.nBills.one" : "hub.ap.nBills.other", {n:nB})});
  var S = mode === "unpaid" ? [[L("hub.ap.stTotal", null, "Total owed"), F.money(total), "", "total"], [L("hub.ap.stOverdue", null, "Overdue"), F.money(over), "over", "overdue"], [L("hub.ap.stCurrent", null, "Current"), F.money(r2(total - over)), "", "current"], [L("hub.ap.stBills", null, "Bills"), String(nB), "", "bills"]]
    : mode === "paid" ? [[L("hub.inv.stPaid", null, "Total paid"), F.money(total), "", "total"], [L("hub.ap.stBills", null, "Bills"), String(nB), "", "bills"]]
    : [[L("hub.inv.stInvoiced", null, "Total invoiced"), F.money(total), "", "total"], [L("hub.inv.stOwed", null, "Still owed"), F.money(owed), "", "owed"], [L("hub.ap.stOverdue", null, "Overdue"), F.money(over), "over", "overdue"], [L("hub.ap.stBills", null, "Bills"), String(nB), "", "bills"]];
  ui.stats.textContent = "";
  S.forEach(function(s){ var d = mk("div", "stat " + s[2]); d.setAttribute("data-k", s[3]); d.appendChild(mk("div", "k", s[0])); d.appendChild(mk("div", "v", s[1])); ui.stats.appendChild(d); });
  var frag = document.createDocumentFragment();
  var firstLabel = byProj ? L("hub.ap.colVendor", null, "Vendor") : L("hub.ap.colProject", null, "Project");
  var dueK = L("hub.ap.colDue", null, "Due");
  gs.forEach(function(g){
    var box = mk("div", "group"); box.setAttribute("data-group", byProj ? g.p.id : g.name);
    var gh = mk("div", "ghead"); gh.appendChild(mk("h2", "", g.name)); var gt = mk("span", "gt", F.money(g.total)); gh.appendChild(gt); box.appendChild(gh);
    var tw = mk("div", "tw"), tb = mk("table"), th = mk("thead"), hr = mk("tr");
    [[firstLabel], [L("hub.ap.colInvoiced", null, "Invoiced")], [dueK], [L("hub.ap.colRef", null, "Invoice # (click)")], [L("hub.ap.colAging", null, "Aging")], [L("hub.ap.colAmount", null, "Amount"), "num"], [L("hub.ap.colStatus", null, "Billing status"), "", "padding-left:14px"]]
      .forEach(function(h){ var e = mk("th", h[1] || "", h[0]); if (h[2]) e.setAttribute("style", h[2]); hr.appendChild(e); });
    th.appendChild(hr); tb.appendChild(th);
    var body = mk("tbody");
    g.rows.forEach(function(r){
      if (r.roll){ rollRow(host, body, r, byProj, mode, o, ui, dueK); return; }
      var tr = mk("tr"); tr.tabIndex = 0; tr.setAttribute("data-inv", r.id); tr.setAttribute("data-inv-p", r.p.id);
      var td = mk("td", "first"); td.appendChild(mk("span", "nm", byProj ? r.vendor : r.pname));
      if (r.isNew) td.appendChild(mk("span", "rnew", L("hub.ap.new", null, "NEW")));
      if (r.note) td.appendChild(mk("div", "note", r.note));
      tr.appendChild(td);
      var di = mk("td", "d l2"); dateIn(di, r.inv); tr.appendChild(di);
      var dd = mk("td", "d l2"); dd.appendChild(mk("span", "k", dueK + " ")); dateIn(dd, r.due); tr.appendChild(dd);
      var rf = mk("td", "ref l2");
      if (r.file){ var a = mk("a", "", r.ref || "#"); a.href = r.file; a.target = "_blank"; a.rel = "noopener noreferrer"; a.setAttribute("data-inv-link", ""); rf.appendChild(a); }
      else rf.appendChild(document.createTextNode(r.ref || "\\u2014"));
      if (r.pay && mode !== "paid"){ var ch = mk("a", "chip", L("hub.ap.payOnline", null, "Pay online")); ch.href = r.pay; ch.target = "_blank"; ch.rel = "noopener noreferrer"; rf.appendChild(document.createTextNode(" ")); rf.appendChild(ch); }
      tr.appendChild(rf);
      tr.appendChild(mk("td", "age l2" + (r.age.past ? " past" : ""), r.age.t));
      tr.appendChild(mk("td", "num amt", F.money(amtOf(mode, r))));
      tr.appendChild(mk("td", "st l2 bs-" + (r.bs || "none"), r.bs ? L("hub.ap.s." + r.bs) : L("hub.m.bill.notSet", null, "Not set")));
      tr.addEventListener("click", function(e){ if (e.target.closest && e.target.closest("a")) { e.stopPropagation(); return; } o.open(r); });
      tr.addEventListener("keydown", function(e){ if (e.key === "Enter" && e.target === tr){ e.preventDefault(); o.open(r); } });
      body.appendChild(tr);
    });
    tb.appendChild(body); tw.appendChild(tb); box.appendChild(tw); frag.appendChild(box);
  });
  if (!gs.length) frag.appendChild(mk("p", "empty", t || st.proj ? L("hub.inv.noMatch", null, "No bills match.") : L("hub.inv.none." + mode, null, "No bills.")));
  ui.body.textContent = ""; ui.body.appendChild(frag);
  ui.totalH.textContent = L(mode === "unpaid" ? "hub.ap.total" : "hub.inv.total." + mode, null, "TOTAL");
  ui.grand.textContent = F.money(total);
  // what the rehearsal suites read (numbers only)
  host.__state = {mode:mode, view:st.view, project:st.proj, q:st.q, total:total, owed:owed, overdue:over, count:nB, hiddenOld:nOld, groups:gs.map(function(g){ return {name:g.name, total:g.total, n:g.rows.length}; }),
    rollups:rows.filter(function(r){ return r.roll; }).map(function(r){ return {project:r.p.id, supplier:r.vendor, total:amtOf(mode, r), n:r.items.length, hidden:r.hidden || 0, open:!!ui.open[r.key]}; })};
}
// one supplier roll-up row and, when open, the list of its invoices under it (date · # · amount · Open)
function rollRow(host, body, r, byProj, mode, o, ui, dueK){
  var F = H.allFmt, n = r.items.length, open = !!ui.open[r.key];
  var tr = mk("tr", "roll"); tr.tabIndex = 0; tr.setAttribute("data-roll", r.key); tr.setAttribute("data-inv-p", r.p.id); tr.setAttribute("aria-expanded", open ? "true" : "false");
  var nl = L(n === 1 ? "hub.inv.roll.n.one" : "hub.inv.roll.n.other", {n:n}, n + (n === 1 ? " invoice" : " invoices"));
  var td = mk("td", "first"); td.appendChild(mk("span", "nm", byProj ? r.vendor : r.pname)); td.appendChild(mk("span", "roll-n", nl));
  if (r.isNew) td.appendChild(mk("span", "rnew", L("hub.ap.new", null, "NEW")));
  tr.appendChild(td);
  var di = mk("td", "d l2"); dateIn(di, r.inv); tr.appendChild(di);
  var dd = mk("td", "d l2"); dd.appendChild(mk("span", "k", dueK + " ")); dateIn(dd, r.due); tr.appendChild(dd);
  tr.appendChild(mk("td", "ref l2", nl));
  tr.appendChild(mk("td", "age l2" + (r.age.past ? " past" : ""), r.age.t || "\\u2014"));
  tr.appendChild(mk("td", "num amt", F.money(amtOf(mode, r))));
  tr.appendChild(mk("td", "st l2 bs-" + (r.bs || "none"), r.bs ? L("hub.ap.s." + r.bs) : L("hub.m.bill.notSet", null, "Not set")));
  function toggle(){ ui.open[r.key] = !ui.open[r.key]; paint(host);
    var again = [].filter.call(host.querySelectorAll("tr.roll"), function(x){ return x.getAttribute("data-roll") === r.key; })[0]; if (again) again.focus(); }
  tr.addEventListener("click", toggle);
  tr.addEventListener("keydown", function(e){ if ((e.key === "Enter" || e.key === " ") && e.target === tr){ e.preventDefault(); toggle(); } });
  body.appendChild(tr);
  if (!open) return;
  var xr = mk("tr", "roll-x"); xr.setAttribute("data-roll-x", r.key);
  var xd = mk("td"); xd.colSpan = 7;
  var list = mk("div", "ri-list"); list.setAttribute("role", "list"); list.setAttribute("aria-label", L("hub.inv.roll.aria", {who:r.vendor, where:r.pname}, r.vendor + " invoices, " + r.pname));
  r.items.forEach(function(it){
    var li = mk("div", "ri"); li.setAttribute("role", "listitem"); li.setAttribute("data-inv", it.id);
    var d = mk("span", "rd"); dateIn(d, it.inv); li.appendChild(d);
    var rn = mk("span", "rn"), b = mk("button", "", it.ref ? "#" + it.ref : L("hub.inv.roll.noNo", null, "No number")); b.type = "button";
    b.title = L("hub.inv.roll.edit", null, "Open the invoice record"); b.addEventListener("click", function(e){ e.stopPropagation(); o.open(it); }); rn.appendChild(b); li.appendChild(rn);
    li.appendChild(mk("span", "ra", F.money(amtOf(mode, it))));
    var ro = mk("span", "ro"), view = null;
    if (it.own && it.own.img){
      var ob = mk("button", "", L("hub.inv.roll.open", null, "Open")); ob.type = "button"; ob.setAttribute("aria-expanded", "false"); ob.setAttribute("data-roll-open", "");
      ob.addEventListener("click", function(e){ e.stopPropagation();
        if (view){ view.remove(); view = null; ob.textContent = L("hub.inv.roll.open", null, "Open"); ob.setAttribute("aria-expanded", "false"); return; }
        view = mk("div", "rv"); var im = mk("img"); im.src = it.own.url; im.alt = L("hub.inv.roll.imgAlt", {no:it.ref}, "Invoice " + it.ref); im.decoding = "async";
        view.appendChild(im); li.appendChild(view); ob.textContent = L("hub.inv.roll.close", null, "Close"); ob.setAttribute("aria-expanded", "true"); });
      ro.appendChild(ob);
    } else if (it.own){
      var oa = mk("a", "", L("hub.inv.roll.open", null, "Open")); oa.href = it.own.url; oa.target = "_blank"; oa.rel = "noopener noreferrer"; oa.setAttribute("data-roll-open", "");
      oa.addEventListener("click", function(e){ e.stopPropagation(); }); ro.appendChild(oa);
    } else ro.appendChild(mk("span", "nofile", L("hub.inv.roll.noFile", null, "No file yet")));
    li.appendChild(ro);
    list.appendChild(li);
  });
  if (r.hidden){ var hn = mk("div", "ri-old", L(r.hidden === 1 ? "hub.inv.roll.hidden.one" : "hub.inv.roll.hidden.other", {n:r.hidden},
    r.hidden + (r.hidden === 1 ? " older invoice hidden (over 60 days)" : " older invoices hidden (over 60 days)"))); hn.setAttribute("data-roll-hidden", String(r.hidden)); list.appendChild(hn); }
  xd.appendChild(list); xr.appendChild(xd); body.appendChild(xr);
}
window.__ubInvList = {draw:draw, rowOf:rowOf};

// ---- a project's Invoices tab ----
var FILTERS = ["#f-q", "#f-status", "#f-cat", "#f-draw", "#f-bill"];
function ledger(on, save){
  var sec = document.getElementById("v-invoices"); if (!sec) return;
  sec.classList.toggle("ub-led-on", !!on);
  var b = document.getElementById("ub-led-btn"); if (b){ b.textContent = on ? L("hub.inv.ledgerHide", null, "Hide full ledger") : L("hub.inv.ledger", null, "Full ledger: filters, categories, draws, bank documents, CSV"); b.setAttribute("aria-expanded", on ? "true" : "false"); }
  if (save) store("ub-inv-ledger", on ? "1" : "0");
}
var busy = 0;
window.__ubInvTab = function(){
  if (busy) return; busy = requestAnimationFrame(function(){ busy = 0;
    if (!MONEY || H.pid === H.COMPANY || !H.invData) return;
    var sec = document.getElementById("v-invoices"); if (!sec) return;
    var host = document.getElementById("ub-inv");
    if (!host){ host = mk("div", "ub-ap"); host.id = "ub-inv"; sec.insertBefore(host, sec.firstChild); sec.classList.add("ub-inv-on"); }
    var d = H.invData(), F = H.allFmt, p = (H.allData().projects || []).filter(function(x){ return x.id === H.pid; })[0] || {id:H.pid, name:(d.project && d.project.name) || ""};
    var pname = F.projName(p) || str(d.project && d.project.name);
    var rows = (d.invoices || []).map(function(x){ return rowOf(F, p, pname, x, d.draws || []); });
    draw(host, {scope:"project", rows:rows, inProject:true, where:pname,
      open:function(r){ H.openInv(r.id); },
      extra:function(c){ ["btn-prep-draw", "btn-add-inv"].forEach(function(id){ var b = document.getElementById(id); if (b) c.appendChild(b); }); },
      after:function(h){ var b = mk("button", "ap-btn ub-led"); b.type = "button"; b.id = "ub-led-btn"; b.addEventListener("click", function(){ ledger(!sec.classList.contains("ub-led-on"), true); }); h.appendChild(b); }});
    var filtered = FILTERS.some(function(s){ var e = document.querySelector(s); return e && e.value; });
    if (filtered) ledger(true, true); else ledger(store("ub-inv-ledger") === "1", false);
  });
};
window.__ubInvLedger = function(on){ ledger(on !== false, true); };
// the tab may already be open when this loads
try { if (H.pid !== H.COMPANY && H.allData().view === "invoices") window.__ubInvTab(); } catch(e){}
})();`;
