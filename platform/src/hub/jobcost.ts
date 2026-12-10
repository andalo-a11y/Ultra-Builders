// "Job Cost" tab for the Project Hub (website only; office roles). It shows a project's money audit:
// where the owner's money went, agreed vs. paid, every sub (estimate, change orders, billed, paid,
// unpaid, status), overruns, open bills, change orders by status and lien waivers. The audited
// numbers live in projects/<id>/jobcost/audit (a money collection, office-only). Live checks compare
// them with the Hub's own draws, change orders and bills and flag anything that doesn't tie.

// Added to the Hub page the same way as scripts/hub-page-fixes.mjs: each names the exact text it
// expects once, and the page refuses to load the tab if the artifact changed that text.
export const JOBCOST_FIXES = [
  { name: "jobcost-tab-list", find: 'const TABS = ["overview","calendar","schedule","invoices",', replace: 'const TABS = ["overview","calendar","schedule","invoices","jobcost",' },
  {
    name: "jobcost-tab-button",
    find: '<button class="tab side-btn" role="tab" data-tab="estimates"',
    replace: '<button class="tab side-btn" role="tab" data-tab="jobcost" aria-selected="false" aria-label="Job Cost" type="button"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/></svg><span class="side-lbl">Job Cost</span></button>\n    <button class="tab side-btn" role="tab" data-tab="estimates"',
  },
  { name: "jobcost-section", find: '<section id="v-estimates" class="stack" hidden></section>', replace: '<section id="v-jobcost" class="stack" hidden></section><section id="v-estimates" class="stack" hidden></section>' },
  { name: "jobcost-render-hook", find: "function render(){\n  try { topSync(); } catch(e){}", replace: "function render(){\n  try { topSync(); } catch(e){}\n  try { if (window.__ubJobCost) window.__ubJobCost(pid, view); } catch(e){}" },
];

export function withJobCost(html: string) {
  for (const f of JOBCOST_FIXES) {
    const n = html.split(f.find).length - 1;
    if (n !== 1) return null;   // the artifact changed: serve the Hub without the tab rather than break it
    html = html.replace(f.find, () => f.replace);
  }
  return html;
}

export const JOBCOST_SCRIPT = `(function(){
"use strict";
var USD = new Intl.NumberFormat("en-US",{style:"currency",currency:"USD"});
var m = function(v){ return v == null || v === "" ? "—" : USD.format(v); };
var m0 = function(v){ return v == null ? "—" : USD.format(Math.round(v)).replace(".00",""); };
// plan-spanish step 2: fixed words from the Hub word list (window.UBL, keys hub.jc.*); the audit's own text (titles,
// labels, notes, statuses) is record data and stays as written. {vars} are filled with money or esc()'d text only.
var J = function(k, v){ var f = window.UBL; return f ? f("hub.jc." + k, v) : k; };
var esc = function(s){ return String(s == null ? "" : s).replace(/[&<>"']/g, function(c){ return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]; }); };
var sum = function(a, f){ return a.reduce(function(t, x){ return t + (Number(f(x)) || 0); }, 0); };
var cents = function(v){ return Math.round(v * 100); };
var db = null, cur = null, unsub = [], data = {audit:null, cos:[], inv:[], draws:[]}, shown = "";
function pill(s){
  var t = String(s || ""), c = /held|disputed|bad/i.test(t) ? "overdue" : /next draw|pays with|not signed|never|partial|to date|on account/i.test(t) ? "partial" : /paid in full|signed|paid dec|final/i.test(t) ? "paid" : "unpaid";
  return '<span class="pill ' + c + '">' + esc(t) + '</span>';
}
function tie(a, b){ return cents(a) === cents(b); }
function check(ok, label, detail){ return '<li class="jc-chk ' + (ok ? "ok" : "no") + '"><b>' + (ok ? J("ties") : J("check")) + '</b> ' + esc(label) + (detail ? ' <span class="faint">' + esc(detail) + '</span>' : '') + '</li>'; }
function lines(card){
  return '<div class="panel jc-card"><h3>' + esc(card.title) + '</h3>' + card.lines.map(function(l){
    return '<div class="jc-line' + (l.sum ? ' sum' : '') + '"><span>' + esc(l.label) + '</span><b>' + (l.amount < 0 ? '− ' + m(-l.amount) : m(l.amount)) + '</b></div>'; }).join("") + '</div>';
}
function render(){
  var el = document.getElementById("v-jobcost"); if (!el) return;
  var a = data.audit;
  // no audit yet (design clean-up 2026-12-09): the Hub's usual empty box with one next step. Job Cost is for money
  // people only, who all have the Invoices tab, where the bills the audit is built from are entered.
  if (!a) { el.innerHTML = '<div class="toolbar"><div class="grow"><h2>' + J("title") + '</h2></div></div><div class="empty panel"><h3>' + J("noneH") + '</h3><p>' + J("none") + '</p><button class="btn btn-primary" type="button" id="jc-go-inv">' + J("noneGo") + '</button></div>';
    var go = document.getElementById("jc-go-inv"), tab = document.querySelector('.tab[data-tab="invoices"]');
    if (go) { if (tab) go.addEventListener("click", function(){ tab.click(); }); else go.remove(); }
    return; }
  var subs = a.subs || [], tot = a.subsTotal || {};
  var rows = {billed: sum(subs, function(s){ return s.billed; }), paid: sum(subs, function(s){ return s.paid; })};
  // live checks against the Hub's own records
  var draws = data.draws.filter(function(d){ return !data.draws.some(function(o){ return o !== d && String(o.number).replace(/\\s*R\\d+$/i, "") === String(d.number) && /R\\d+$/i.test(String(o.number)); }); });
  // Only funded draws count toward "owner paid"; a sent-but-unfunded draw (e.g. the latest) is shown apart.
  var drawTot = sum(draws.filter(function(d){ return d.status === "funded"; }), function(d){ return d.requestedAmount; });
  var ownerPaid = (((a.tie || [])[0] || {}).lines || [])[0]; ownerPaid = ownerPaid ? ownerPaid.amount : null;
  var coLive = sum(data.cos, function(c){ return c.amount; });
  var agreedCos = null; (a.contract || []).forEach(function(c){ c.lines.forEach(function(l){ if (/change orders/i.test(l.label)) agreedCos = l.amount; }); });
  var heldAudit = (a.open || []).filter(function(o){ return /held|disputed/i.test(o.status); });
  var heldMissing = heldAudit.filter(function(o){ var n = String(o.invoice).split(/[ (]/)[0].replace(/^#/, ""); return !data.inv.some(function(i){ return String(i.invoiceNo || "").replace(/^#/, "") === n && i.billStatus === "hold"; }); });
  var checks = [
    ownerPaid == null ? "" : check(tie(drawTot, ownerPaid), J("chkDraws"), J("vs", {a: m(drawTot), b: m(ownerPaid)})),
    agreedCos == null ? "" : check(tie(coLive, agreedCos), J("chkCos"), J("vs", {a: m(coLive), b: m(agreedCos)})),
    check(tie(rows.billed, tot.billed) && tie(rows.paid, tot.paid), J("chkSubs"), tie(rows.billed, tot.billed) ? "" : J("chkSubsD", {billed: m(rows.billed), paid: m(rows.paid), tb: m(tot.billed), tp: m(tot.paid), gap: m(tot.billed - rows.billed)})),
    check(!heldMissing.length, J("chkHeld"), heldMissing.length ? J("notMarked", {list: heldMissing.map(function(o){ return o.name + " " + o.invoice; }).join(", ")}) : ""),
  ].join("");
  var stat = (a.stats || []).map(function(s, i){ return '<div class="kpi' + (i === 2 ? ' jc-hot' : '') + '"><span class="faint">' + esc(s.label) + '</span><span class="big">' + esc(s.value) + '</span><span class="faint">' + esc(s.note) + '</span></div>'; }).join("");
  var maxLine = Math.max.apply(null, (a.byLine || []).map(function(l){ return Math.abs(l.delta); }).concat([1]));
  var byLine = (a.byLine || []).map(function(l){ return '<div class="jc-bar"><span>' + esc(l.label) + ' <span class="faint">(' + esc(l.range) + ')</span></span><div class="meter' + (l.delta > 0 ? ' over' : '') + '"><span style="width:' + (Math.abs(l.delta) / maxLine * 100).toFixed(1) + '%' + (l.delta < 0 ? ';background:var(--good)' : '') + '"></span></div><b style="' + (l.delta < 0 ? 'color:var(--good)' : '') + '">' + (l.delta > 0 ? '+' : '−') + m0(Math.abs(l.delta)) + '</b></div>'; }).join("");
  var subRows = subs.map(function(s){ return '<tr class="' + (s.minor ? 'jc-minor' : '') + '"><td><span class="vendor">' + esc(s.name) + '</span><div class="desc">' + esc(s.trade) + '</div></td><td class="r amt">' + (s.estimate ? m(s.estimate) : '—') + '<div class="desc">' + esc(s.estimateBasis) + '</div></td><td class="r amt">' + (s.cos ? m(s.cos) : '—') + '<div class="desc">' + esc(s.coRefs) + '</div></td><td class="r amt">' + m(s.billed) + '<div class="desc">' + esc(s.billedNote) + '</div></td><td class="r amt">' + m(s.paid) + '<div class="desc">' + esc(s.paidNote) + '</div></td><td class="r amt">' + (s.unpaid ? m(s.unpaid) : '—') + '</td><td>' + pill(s.status) + '</td></tr>'; }).join("");
  var over = (a.over || []).map(function(o){ return '<tr><td class="vendor">' + esc(o.name) + '</td><td class="r amt">' + m(o.agreed) + '</td><td class="r amt">' + m(o.paid) + '</td><td class="r amt" style="color:var(--bad)">+' + m(o.over) + '</td><td>' + esc(o.why) + '</td></tr>'; }).join("");
  var open = (a.open || []).map(function(o){ return '<tr><td class="vendor">' + esc(o.name) + '</td><td>' + esc(o.invoice) + '</td><td class="r amt">' + m(o.amount) + '</td><td>' + esc(o.ownerPaid) + '</td><td>' + pill(o.status) + '</td><td>' + esc(o.reason) + '</td></tr>'; }).join("");
  var cos = (a.cos || []).map(function(c){ return '<tr><td class="vendor">CO ' + esc(c.number) + '</td><td>' + esc(c.what) + '</td><td class="r amt">' + (c.amount ? m(c.amount) : '—') + '</td><td>' + pill(c.status) + '</td><td class="desc" style="font-size:13px">' + esc(c.sent) + '</td></tr>'; }).join("");
  var waiv = (a.waivers || []).map(function(w){ return '<tr><td class="vendor">' + esc(w.name) + '</td><td>' + pill(w.type) + '</td><td class="r amt">' + (w.amount != null ? m(w.amount) : esc(w.amountText)) + '</td></tr>'; }).join("");
  var st = a.story;
  el.innerHTML =
    '<div class="toolbar"><div class="grow"><h2>' + J("title") + '</h2><span class="muted">' + esc(a.title || J("audit")) + ' · ' + J("asOf", {d: esc(a.asOf)}) + ' · ' + esc(a.source || "") + '</span></div><button class="btn" type="button" id="jc-print">' + J("print") + '</button></div>' +
    '<div class="kpis jc-kpis">' + stat + '</div>' +
    '<div class="panel"><h3>' + J("checks") + '</h3><ul class="jc-checks">' + checks + '</ul></div>' +
    '<h2 class="jc-h">' + J("where") + '</h2><div class="jc-grid2">' + (a.tie || []).map(lines).join("") + '</div>' + (a.tieNote ? '<p class="jc-ok">' + esc(a.tieNote) + '</p>' : '') +
    '<h2 class="jc-h">' + J("agreed") + '</h2><div class="jc-grid3">' + (a.contract || []).map(lines).join("") + '</div>' +
    (byLine ? '<h2 class="jc-h">' + J("byLine") + '</h2><p class="muted">' + esc(a.byLineLead || "") + '</p><div class="panel">' + byLine + '</div>' : '') +
    (st ? '<h2 class="jc-h">' + esc(st.title) + '</h2><p class="muted">' + esc(st.lead) + '</p><div class="panel">' + st.items.map(function(i){ return '<div class="jc-line"><span>' + esc(i.label) + ' <span class="faint">' + esc(i.when) + '</span></span><b>' + m0(i.amount) + '</b></div>'; }).join("") + '</div><div class="jc-grid3">' + st.flags.map(function(f){ return '<div class="panel"><b>' + esc(f.title) + '</b><span class="muted">' + esc(f.text) + '</span></div>'; }).join("") + '</div>' : '') +
    '<h2 class="jc-h">' + J("subsH") + '</h2><p class="muted">' + J("subsP") + '</p><div class="table-wrap"><table><thead><tr><th>' + J("sub") + '</th><th class="r">' + J("estimate") + '</th><th class="r">' + J("cos") + '</th><th class="r">' + J("billed") + '</th><th class="r">' + J("paidUs") + '</th><th class="r">' + J("notPaid") + '</th><th>' + J("status") + '</th></tr></thead><tbody>' + subRows + '</tbody><tfoot><tr><td>' + J("total") + '</td><td></td><td></td><td class="r amt">' + m(tot.billed) + '</td><td class="r amt">' + m(tot.paid) + '</td><td class="r amt">' + m(tot.unpaid) + '</td><td></td></tr></tfoot></table></div>' +
    (over ? '<h2 class="jc-h">' + J("overH") + '</h2><p class="muted">' + esc(a.overLead || "") + '</p><div class="table-wrap"><table style="min-width:760px"><thead><tr><th>' + J("sub") + '</th><th class="r">' + J("estCos") + '</th><th class="r">' + J("paid") + '</th><th class="r">' + J("over") + '</th><th>' + J("why") + '</th></tr></thead><tbody>' + over + '</tbody></table></div>' : '') +
    (open ? '<h2 class="jc-h">' + J("openH") + '</h2><div class="table-wrap"><table style="min-width:760px"><thead><tr><th>' + J("sub") + '</th><th>' + J("invoice") + '</th><th class="r">' + J("amount") + '</th><th>' + J("ownerPaidOn") + '</th><th>' + J("status") + '</th><th>' + J("reason") + '</th></tr></thead><tbody>' + open + '</tbody></table></div>' : '') +
    (cos ? '<h2 class="jc-h">' + esc(a.coTitle || J("cos")) + '</h2><p class="muted">' + esc(a.coLead || "") + '</p><div class="kpis jc-kpis">' + (a.coSplit || []).map(function(s){ return '<div class="kpi"><span class="faint">' + esc(s.label) + '</span><span class="big">' + m(s.amount) + '</span></div>'; }).join("") + '</div><div class="table-wrap"><table style="min-width:760px"><thead><tr><th>CO</th><th>' + J("what") + '</th><th class="r">' + J("amount") + '</th><th>' + J("status") + '</th><th>' + J("sent") + '</th></tr></thead><tbody>' + cos + '</tbody></table></div>' : '') +
    ((a.unpriced || []).length ? '<h2 class="jc-h">' + J("unpriced") + '</h2><div class="table-wrap"><table style="min-width:700px"><thead><tr><th>' + J("date") + '</th><th>' + J("change") + '</th><th>' + J("repWrote") + '</th><th>' + J("cost") + '</th></tr></thead><tbody>' + a.unpriced.map(function(u){ return '<tr><td>' + esc(u.date) + '</td><td>' + esc(u.change) + '</td><td><i>' + esc(u.words) + '</i></td><td>' + esc(u.cost) + '</td></tr>'; }).join("") + '</tbody></table></div>' : '') +
    ((a.facts || []).length ? '<h2 class="jc-h">' + J("facts") + '</h2><div class="panel"><ul class="jc-facts">' + a.facts.map(function(f){ return '<li>' + esc(f) + '</li>'; }).join("") + '</ul></div>' : '') +
    (waiv ? '<h2 class="jc-h">' + J("waivers") + '</h2><p class="muted">' + esc(a.waiverLead || "") + '</p><div class="table-wrap"><table style="min-width:600px"><thead><tr><th>' + J("sub") + '</th><th>' + J("waiver") + '</th><th class="r">' + J("waiverAmt") + '</th></tr></thead><tbody>' + waiv + '</tbody></table></div>' : '') +
    (a.sources ? '<p class="faint jc-src">' + J("sources") + ' ' + esc(a.sources) + '</p>' : '');
  var p = document.getElementById("jc-print"); if (p) p.addEventListener("click", function(){ window.print(); });
}
function watch(pid){
  unsub.splice(0).forEach(function(u){ try { u(); } catch(e){} });
  data = {audit:null, cos:[], inv:[], draws:[]}; cur = pid;
  var base = "projects/" + pid + "/";
  var col = function(n, f){ unsub.push(db.collection(base + n).onSnapshot(function(s){ if (cur !== pid) return; f(s.docs.map(function(d){ return d.data(); })); render(); }, function(){})); };
  unsub.push(db.collection(base + "jobcost").doc("audit").onSnapshot(function(s){ if (cur !== pid) return; data.audit = s.exists ? s.data() : null; render(); }, function(){ data.audit = null; render(); }));
  col("changeOrders", function(x){ data.cos = x; });
  col("invoices", function(x){ data.inv = x; });
  col("draws", function(x){ data.draws = x; });
}
window.__ubJobCost = function(pid, view){
  if (view !== "jobcost" || !pid || pid.indexOf("__") === 0) return;
  if (pid === cur) { render(); return; }
  if (!db) { window.claude.use("db").then(function(d){ db = d; window.__ubJobCost(pid, view); }); return; }
  watch(pid);
};
})();`;

export const JOBCOST_STYLE = `<style>
.jc-kpis{grid-template-columns:repeat(4,minmax(0,1fr))!important}
.jc-hot .big{color:var(--bad)}
.jc-h{margin-top:18px}
.jc-grid2{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
.jc-grid3{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}
.jc-card h3{margin:0}
.jc-line{display:flex;justify-content:space-between;gap:12px;padding:7px 0;border-bottom:1px solid var(--line);font-variant-numeric:tabular-nums}
.jc-line:last-child{border-bottom:0}.jc-line span{color:var(--ink-2)}.jc-line.sum span,.jc-line.sum b{color:var(--ink);font-weight:700}
.jc-ok{color:var(--good);font-weight:600;font-size:14px}
.jc-checks{list-style:none;margin:0;padding:0;display:grid;gap:6px}
.jc-chk b{display:inline-block;min-width:52px;font-size:12px;padding:1px 8px;border-radius:999px;margin-right:6px;text-align:center}
.jc-chk.ok b{background:var(--good-soft);color:var(--good)}.jc-chk.no b{background:var(--warn-soft);color:var(--warn)}
.jc-bar{display:grid;grid-template-columns:minmax(0,320px) minmax(0,1fr) 110px;gap:12px;align-items:center;font-size:14px}
.jc-bar b{text-align:right;font-variant-numeric:tabular-nums}.jc-bar .meter{margin:0}
.jc-minor td{color:var(--ink-2)}
.jc-facts{margin:0;padding-left:18px;display:grid;gap:8px;color:var(--ink-2)}
.jc-src{font-size:12px}
#v-jobcost .desc{font-size:12px;font-weight:400}
@media (max-width:900px){.jc-kpis,.jc-grid2,.jc-grid3{grid-template-columns:1fr!important}.jc-bar{grid-template-columns:minmax(0,1fr) 100px}.jc-bar .meter{grid-column:1/-1;grid-row:2}}
@media print{#v-jobcost .toolbar .btn{display:none}}
</style>`;
