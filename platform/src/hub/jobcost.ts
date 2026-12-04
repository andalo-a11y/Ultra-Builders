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
var esc = function(s){ return String(s == null ? "" : s).replace(/[&<>"']/g, function(c){ return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]; }); };
var sum = function(a, f){ return a.reduce(function(t, x){ return t + (Number(f(x)) || 0); }, 0); };
var cents = function(v){ return Math.round(v * 100); };
var db = null, cur = null, unsub = [], data = {audit:null, cos:[], inv:[], draws:[]}, shown = "";
function pill(s){
  var t = String(s || ""), c = /held|disputed|bad/i.test(t) ? "overdue" : /next draw|pays with|not signed|never|partial|to date|on account/i.test(t) ? "partial" : /paid in full|signed|paid dec|final/i.test(t) ? "paid" : "unpaid";
  return '<span class="pill ' + c + '">' + esc(t) + '</span>';
}
function tie(a, b){ return cents(a) === cents(b); }
function check(ok, label, detail){ return '<li class="jc-chk ' + (ok ? "ok" : "no") + '"><b>' + (ok ? "Ties" : "Check") + '</b> ' + esc(label) + (detail ? ' <span class="faint">' + esc(detail) + '</span>' : '') + '</li>'; }
function lines(card){
  return '<div class="panel jc-card"><h3>' + esc(card.title) + '</h3>' + card.lines.map(function(l){
    return '<div class="jc-line' + (l.sum ? ' sum' : '') + '"><span>' + esc(l.label) + '</span><b>' + (l.amount < 0 ? '− ' + m(-l.amount) : m(l.amount)) + '</b></div>'; }).join("") + '</div>';
}
function render(){
  var el = document.getElementById("v-jobcost"); if (!el) return;
  var a = data.audit;
  if (!a) { el.innerHTML = '<div class="toolbar"><div class="grow"><h2>Job Cost</h2><span class="muted">No money audit for this project yet. Once one is loaded, this shows where the owner\\'s money went, every sub\\'s estimate, change orders, billed, paid and unpaid, open bills and lien waivers.</span></div></div>'; return; }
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
    ownerPaid == null ? "" : check(tie(drawTot, ownerPaid), "Draws in the Hub add up to what the owner paid", m(drawTot) + " vs " + m(ownerPaid)),
    agreedCos == null ? "" : check(tie(coLive, agreedCos), "Change orders in the Hub add up to the agreed change orders", m(coLive) + " vs " + m(agreedCos)),
    check(tie(rows.billed, tot.billed) && tie(rows.paid, tot.paid), "Sub rows add up to the audit's total", tie(rows.billed, tot.billed) ? "" : "rows " + m(rows.billed) + " billed / " + m(rows.paid) + " paid; total says " + m(tot.billed) + " / " + m(tot.paid) + " (" + m(tot.billed - rows.billed) + " not on any row)"),
    check(!heldMissing.length, "Held and disputed bills are marked Holding in Invoices", heldMissing.length ? heldMissing.map(function(o){ return o.name + " " + o.invoice; }).join(", ") + " not marked" : ""),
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
    '<div class="toolbar"><div class="grow"><h2>Job Cost</h2><span class="muted">' + esc(a.title || "Money audit") + ' · as of ' + esc(a.asOf) + ' · ' + esc(a.source || "") + '</span></div><button class="btn" type="button" id="jc-print">Print</button></div>' +
    '<div class="kpis jc-kpis">' + stat + '</div>' +
    '<div class="panel"><h3>Checks</h3><ul class="jc-checks">' + checks + '</ul></div>' +
    '<h2 class="jc-h">Where the owner\\'s money went</h2><div class="jc-grid2">' + (a.tie || []).map(lines).join("") + '</div>' + (a.tieNote ? '<p class="jc-ok">' + esc(a.tieNote) + '</p>' : '') +
    '<h2 class="jc-h">Agreed vs. paid</h2><div class="jc-grid3">' + (a.contract || []).map(lines).join("") + '</div>' +
    (byLine ? '<h2 class="jc-h">Over the estimate, by job line</h2><p class="muted">' + esc(a.byLineLead || "") + '</p><div class="panel">' + byLine + '</div>' : '') +
    (st ? '<h2 class="jc-h">' + esc(st.title) + '</h2><p class="muted">' + esc(st.lead) + '</p><div class="panel">' + st.items.map(function(i){ return '<div class="jc-line"><span>' + esc(i.label) + ' <span class="faint">' + esc(i.when) + '</span></span><b>' + m0(i.amount) + '</b></div>'; }).join("") + '</div><div class="jc-grid3">' + st.flags.map(function(f){ return '<div class="panel"><b>' + esc(f.title) + '</b><span class="muted">' + esc(f.text) + '</span></div>'; }).join("") + '</div>' : '') +
    '<h2 class="jc-h">Every sub: estimate, billed and paid</h2><p class="muted">“Billed” is what we charged the owner. “Paid” is what we paid the sub.</p><div class="table-wrap"><table><thead><tr><th>Sub</th><th class="r">Estimate</th><th class="r">Change orders</th><th class="r">Billed to owner</th><th class="r">Paid by us</th><th class="r">Not paid</th><th>Status</th></tr></thead><tbody>' + subRows + '</tbody><tfoot><tr><td>Total</td><td></td><td></td><td class="r amt">' + m(tot.billed) + '</td><td class="r amt">' + m(tot.paid) + '</td><td class="r amt">' + m(tot.unpaid) + '</td><td></td></tr></tfoot></table></div>' +
    (over ? '<h2 class="jc-h">Paid more than the estimate</h2><p class="muted">' + esc(a.overLead || "") + '</p><div class="table-wrap"><table style="min-width:760px"><thead><tr><th>Sub</th><th class="r">Estimate + COs</th><th class="r">Paid</th><th class="r">Over</th><th>Why</th></tr></thead><tbody>' + over + '</tbody></table></div>' : '') +
    (open ? '<h2 class="jc-h">Every open bill, and why</h2><div class="table-wrap"><table style="min-width:760px"><thead><tr><th>Sub</th><th>Invoice</th><th class="r">Amount</th><th>Owner paid us on</th><th>Status</th><th>Reason</th></tr></thead><tbody>' + open + '</tbody></table></div>' : '') +
    (cos ? '<h2 class="jc-h">' + esc(a.coTitle || "Change orders") + '</h2><p class="muted">' + esc(a.coLead || "") + '</p><div class="kpis jc-kpis">' + (a.coSplit || []).map(function(s){ return '<div class="kpi"><span class="faint">' + esc(s.label) + '</span><span class="big">' + m(s.amount) + '</span></div>'; }).join("") + '</div><div class="table-wrap"><table style="min-width:760px"><thead><tr><th>CO</th><th>What</th><th class="r">Amount</th><th>Status</th><th>Sent / signed</th></tr></thead><tbody>' + cos + '</tbody></table></div>' : '') +
    ((a.unpriced || []).length ? '<h2 class="jc-h">Not priced yet</h2><div class="table-wrap"><table style="min-width:700px"><thead><tr><th>Date</th><th>Change</th><th>Owner\\'s rep wrote</th><th>Cost</th></tr></thead><tbody>' + a.unpriced.map(function(u){ return '<tr><td>' + esc(u.date) + '</td><td>' + esc(u.change) + '</td><td><i>' + esc(u.words) + '</i></td><td>' + esc(u.cost) + '</td></tr>'; }).join("") + '</tbody></table></div>' : '') +
    ((a.facts || []).length ? '<h2 class="jc-h">Facts to have ready</h2><div class="panel"><ul class="jc-facts">' + a.facts.map(function(f){ return '<li>' + esc(f) + '</li>'; }).join("") + '</ul></div>' : '') +
    (waiv ? '<h2 class="jc-h">Lien waivers to collect</h2><p class="muted">' + esc(a.waiverLead || "") + '</p><div class="table-wrap"><table style="min-width:600px"><thead><tr><th>Sub</th><th>Waiver</th><th class="r">Amount on waiver</th></tr></thead><tbody>' + waiv + '</tbody></table></div>' : '') +
    (a.sources ? '<p class="faint jc-src">Sources: ' + esc(a.sources) + '</p>' : '');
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
