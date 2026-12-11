// The estimator inside the app (owner decisions 2026-12-09; plan docs/plans/estimator.md, rules = the owner's playbook):
//  - "Takeoff" in the Hub menu (money people only) opens /hub/estimate: every estimate, a project filter, and
//    "New estimate" with a project dropdown (owner 2026-12-08); one estimate opens at
//  - /hub/estimate: one estimate — totals, markups, the line grid by trade package (§5/§6), notes, and the three exports
//    (workbook §13, Line Item Detail PDF, Client Summary PDF);
//  - /hub/costbook: the cost book — items with low / median / high / latest and the trend, each item's price history with
//    a chart, the review queue (office/admin accept or reject new invoice prices), labor and tax rates, and defaults.
// Pages are built on the server from what the signed-in person's own database session returns (row-level security:
// money people only). Changes go through /api/estimator. Words: src/lib/i18n (est.*, cb.*, hub.est.*).
import { HUB_FONTS_LINK } from "@/lib/fonts";
import { t, type Lang } from "@/lib/i18n";
import type { Key } from "@/lib/i18n/en";
import {
  BASES, CONFIDENCES, FROZEN, NOTE_KINDS, PACKAGES, SOURCE_FILL, SOURCES, STATUSES, CONF_FILL, divName, isLive, pkgOf, totals, trendPct, usd,
  type Line, type Note, type Takeoff,
} from "@/lib/estimator/model";
import type { ObsRow, RateRow, Settings } from "@/lib/estimator/data";
import { PREP_JS } from "@/lib/file-types";
import { aiPanelHtml, aiPanelScript } from "@/hub/takeoffai";
import { LP_GLOBAL_JS, LP_STYLE } from "@/hub/linepick-core";

export const escHtml = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
/** JSON for a <script type="application/json"> block: no "<", and no U+2028/2029 (they end lines in some parsers). */
export const jsonData = (v: unknown) => JSON.stringify(v).replace(/</g, "\\u003c").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");
const L = (lang: Lang, k: Key, v?: Record<string, string | number>) => escHtml(t(lang, k, v));
const pct = (n: number) => `${+Number(n).toFixed(2)}%`;
const money2 = (d: number | null | undefined) => (d == null ? "—" : "$" + Number(d).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));

// ---------------------------------------------------------------- the Hub tab
export const ESTIMATOR_FIXES = [
  { name: "estimator-tab-list", find: 'const TABS = ["overview",', replace: 'const TABS = ["overview","estimator",' },
  {
    name: "estimator-tab-button",
    find: '<button class="tab side-btn" role="tab" data-tab="estimates"',
    replace: '<button class="tab side-btn" role="tab" data-tab="estimator" aria-selected="false" aria-label="Takeoff" type="button"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 7h8M8 11h2M12 11h2M16 11h0M8 15h2M12 15h2M8 18h8"/></svg><span class="side-lbl">Takeoff</span></button>\n    <button class="tab side-btn" role="tab" data-tab="estimates"',
  },
  { name: "estimator-section", find: '<section id="v-estimates" class="stack" hidden></section>', replace: '<section id="v-estimator" class="stack" hidden></section><section id="v-estimates" class="stack" hidden></section>' },
  { name: "estimator-render-hook", find: "function render(){\n  try { topSync(); } catch(e){}", replace: "function render(){\n  try { topSync(); } catch(e){}\n  try { if (window.__ubEstimator) window.__ubEstimator(pid, view); } catch(e){}" },
];
/** The Hub page with the Estimate tab; null if the artifact changed a text the tab hooks into (the Hub then loads without it). */
export function withEstimator(html: string | null) {
  if (!html) return null;
  for (const f of ESTIMATOR_FIXES) {
    if (html.split(f.find).length - 1 !== 1) return null;
    html = html.replace(f.find, () => f.replace);
  }
  return html;
}

// The Cost Book menu button (not a Hub tab: it opens /hub/costbook), put right after the Estimate / Takeoff button
// (hidden for field staff without the money switch, but still in the page); src/hub/nav.ts puts it in the Money group.
const CB_BUTTON_JS = `function cbButton(b){
  if (!b || document.querySelector('.side-btn[data-tab="costbook"]')) return;
  var c = document.createElement("button"); c.type = "button"; c.className = "side-btn ub-cb"; c.setAttribute("data-tab", "costbook");
  var cl = (window.UBL && window.UBL("hub.tab.costbook")) || "Cost Book"; c.setAttribute("aria-label", cl); if (b.hasAttribute("data-tip")) c.setAttribute("data-tip", cl);
  var NS = "http://www.w3.org/2000/svg", svg = document.createElementNS(NS, "svg");
  [["viewBox","0 0 24 24"],["fill","none"],["stroke","currentColor"],["stroke-width","1.8"],["stroke-linecap","round"],["stroke-linejoin","round"],["aria-hidden","true"]].forEach(function(a){ svg.setAttribute(a[0], a[1]); });
  ["M5 4.5h11a3 3 0 0 1 3 3v12H8a3 3 0 0 1-3-3z","M5 16.5a3 3 0 0 1 3-3h11","M9 8h6"].forEach(function(d){ var p = document.createElementNS(NS, "path"); p.setAttribute("d", d); svg.appendChild(p); });
  var sp = document.createElement("span"); sp.className = "side-lbl"; sp.textContent = cl; c.appendChild(svg); c.appendChild(sp);
  b.parentNode.insertBefore(c, b.nextSibling);
}`;
/** For staff WITHOUT the money switch whom the database lets read the cost book (0036, owner 2026-12-09: "everyone
 * should be able to see the cost book"): only the Cost Book button, no estimates. Runs before src/hub/nav.ts. */
export const COSTBOOK_STAFF_NAV_SCRIPT = `(function(){
"use strict";
${CB_BUTTON_JS}
cbButton(document.querySelector('.side-btn[data-tab="estimates"]'));
document.addEventListener("click", function(e){
  var b = e.target && e.target.closest && e.target.closest('.side-btn[data-tab="costbook"]'); if (!b) return;
  e.preventDefault(); e.stopPropagation(); location.assign("/hub/costbook");
}, true);
})();`;

export const ESTIMATOR_TAB_SCRIPT = `(function(){
"use strict";
${CB_BUTTON_JS}
var W = function(k, v){ var f = window.UBL; return f ? f("hub.est." + k, v) : k; };
var esc = function(s){ return String(s == null ? "" : s).replace(/[&<>"']/g, function(c){ return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]; }); };
var USD = new Intl.NumberFormat("en-US",{style:"currency",currency:"USD",maximumFractionDigits:0});
var cur = null, seq = 0;
function paint(el, list){
  var top = '<div class="toolbar"><div class="grow"><h2>' + esc(W("title")) + '</h2><span class="muted">' + esc(W("lead")) + '</span></div>' +
    '<a class="btn" href="/hub/costbook">' + esc(W("costbook")) + '</a> <a class="btn primary" href="/hub/estimate?project=' + encodeURIComponent(cur) + '">' + esc(W("new")) + '</a></div>';
  if (!list) { el.innerHTML = top + '<p class="muted">' + esc(W("failed")) + '</p>'; return; }
  if (!list.length) { el.innerHTML = top + '<div class="panel"><p class="muted">' + esc(W("none")) + '</p></div>'; return; }
  el.innerHTML = top + list.map(function(e){
    return '<div class="panel est-row"><div class="grow"><b>' + esc(e.name) + '</b><div class="faint">' + esc(e.status_label) + ' · ' + esc(W("lines", {n: e.lines})) + ' · ' + esc(W("updated", {d: String(e.updated_at).slice(0, 10)})) + '</div></div>' +
      '<div class="est-tot"><span class="faint">' + esc(W("total")) + '</span><b>' + USD.format(e.total_cents / 100) + '</b></div>' +
      '<a class="btn" href="/hub/estimate?id=' + encodeURIComponent(e.id) + '">' + esc(W("open")) + '</a></div>';
  }).join("");
}
// Owner 2026-12-09: "Estimate / Takeoff" in the menu is ONE page, /hub/estimate (Takeoff | Estimates & Proposals,
// a project dropdown, New project), never the "Pick a Project" screen. An open project is preselected there.
var q = function(view){ var pid = window.__ubPid || ""; return "/hub/estimate?view=" + view + (pid && pid.indexOf("__") !== 0 ? "&project=" + encodeURIComponent(pid) : ""); };
document.addEventListener("click", function(e){
  var b = e.target && e.target.closest && e.target.closest('[data-tab="estimator"],.side-btn[data-tab="estimates"],.side-btn[data-tab="costbook"]'); if (!b) return;
  e.preventDefault(); e.stopPropagation();
  var t = b.getAttribute("data-tab");
  location.assign(t === "costbook" ? "/hub/costbook" : t === "estimator" ? q("takeoff") : q(""));
}, true);
// one menu entry: the Estimates & Proposals button is labeled "Estimate / Takeoff"; the Takeoff button itself is hidden
(function(){ var b = document.querySelector('.side-btn[data-tab="estimates"]'); if (!b) return; var l = W("menu");
  b.setAttribute("aria-label", l); if (b.hasAttribute("data-tip")) b.setAttribute("data-tip", l);
  var sl = b.querySelector(".side-lbl"), n = sl && sl.firstChild; if (n && n.nodeType === 3) n.nodeValue = l;
  // Cost Book, right after Estimate / Takeoff in the Money group (owner 2026-12-09: "on the iPhone … it's hard to find
  // the cost book"). Not a Hub tab: it opens /hub/costbook. src/hub/nav.ts puts it in its place (this runs first).
  cbButton(b); })();
// the switch at the top of a project's Estimates & Proposals tab (reached from links inside the Hub): "Estimates &
// Proposals" (this tab) | "Takeoff" (the one Estimate / Takeoff page)
function estSwitch(){
  var sec = document.getElementById("v-estimates"); if (!sec || sec.querySelector(".ub-estsw")) return;
  var bar = document.createElement("div"); bar.className = "ub-estsw"; bar.setAttribute("role", "navigation"); bar.setAttribute("aria-label", W("menu"));
  var cur = document.createElement("span"); cur.textContent = W("swProposals"); cur.setAttribute("aria-current", "page");
  var go = document.createElement("a"); go.textContent = W("swTakeoff"); go.id = "ub-sw-takeoff";
  go.href = q("takeoff");
  bar.appendChild(go); bar.insertBefore(cur, go); sec.insertBefore(bar, sec.firstChild);
}
(function(){ var sec = document.getElementById("v-estimates"); if (!sec) return; estSwitch();
  new MutationObserver(function(){ estSwitch(); var a = document.getElementById("ub-sw-takeoff"); if (a) a.href = q("takeoff"); }).observe(sec, {childList: true}); })();
window.__ubEstimator = function(pid, view){
  window.__ubPid = pid;
  if (view !== "estimator" || !pid || pid.indexOf("__") === 0) return;
  var el = document.getElementById("v-estimator"); if (!el) return;
  if (pid === cur && el.getAttribute("data-loaded") === pid) return;
  cur = pid; el.setAttribute("data-loaded", pid); var my = ++seq;
  el.innerHTML = '<p class="muted">' + esc(W("loading")) + '</p>';
  fetch("/api/estimator?project=" + encodeURIComponent(pid), {credentials:"same-origin", cache:"no-store"})
    .then(function(r){ return r.ok ? r.json() : null; }).then(function(d){ if (my === seq) paint(el, d && d.estimates); })
    .catch(function(){ if (my === seq) paint(el, null); });
};
})();`;
export const ESTIMATOR_TAB_STYLE = `<style>
.est-row{display:flex;align-items:center;gap:14px}.est-row .grow{flex:1;min-width:0}
.est-tot{display:flex;flex-direction:column;align-items:flex-end;font-variant-numeric:tabular-nums}
@media (max-width:760px){.est-row{flex-wrap:wrap}}
/* owner 2026-12-08: one menu entry "Estimate / Takeoff" (the Estimates & Proposals tab) with a switch on top */
.side-btn[data-tab="estimator"]{display:none!important}
.ub-estsw{display:inline-flex;gap:4px;padding:4px;margin:0 0 12px;border-radius:999px;background:rgba(14,14,16,.95);border:1px solid rgba(255,255,255,.14)}
.ub-estsw a,.ub-estsw span{display:inline-flex;align-items:center;height:34px;padding:0 16px;border-radius:999px;font:500 13.5px "IBM Plex Sans",system-ui,sans-serif;text-decoration:none;color:rgba(255,255,255,.8);
  transition:background-color 120ms cubic-bezier(0.23,1,0.32,1),color 120ms cubic-bezier(0.23,1,0.32,1)}
.ub-estsw a:hover{background:rgba(255,255,255,.1);color:#fff}.ub-estsw [aria-current]{background:#f4f1ec;color:#141316}
@media print{.ub-estsw{display:none!important}}
</style>`;

// ---------------------------------------------------------------- page shell
const FONTS = HUB_FONTS_LINK;   // self-hosted Poppins (speed step 1, scripts/fonts-selfhost.mjs)
const APP_HEAD = `<link rel="manifest" href="/manifest.webmanifest"><link rel="apple-touch-icon" href="/apple-touch-icon.png"><meta name="apple-mobile-web-app-capable" content="yes"><meta name="theme-color" content="#1b1a1d">`;
const STYLE = `<style>
:root{color-scheme:dark;--font:"Poppins",ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;--fg:rgba(255,255,255,.96);--muted:rgba(255,255,255,.7);
--faint:rgba(255,255,255,.5);--rule:rgba(255,255,255,.12);--band:rgba(255,255,255,.07);--link:#6aa8ff;--red:#ff7d7d;--green:#5ee69a;--amber:#ffc95c}
*{box-sizing:border-box}html body{margin:0;background:#1c1a19;color:var(--fg);font:13px/1.45 var(--font);-webkit-font-smoothing:antialiased;
padding:0 max(14px,env(safe-area-inset-right,0px)) 90px max(14px,env(safe-area-inset-left,0px))}
.glass-bg{position:fixed;inset:0;z-index:-1;pointer-events:none;background:#1c1a19}
a{color:var(--link)}h1{font-size:22px;margin:0 0 4px}h2{font-size:16px;margin:22px 0 8px}h3{font-size:14px;margin:0 0 8px}
.wrap{max-width:1400px;margin:20px auto;padding:24px clamp(14px,3vw,28px);background:rgba(24,23,25,.95);border:1px solid rgba(255,255,255,.14);border-radius:26px;
box-shadow:0 10px 28px -14px rgba(0,0,0,.55),inset 0 1px 0 rgba(255,255,255,.08)}
.sub{color:var(--muted);margin:0 0 14px}.faint{color:var(--faint)}.muted{color:var(--muted)}.r{text-align:right}.nowrap{white-space:nowrap}
.kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:10px;margin:14px 0}
.kpi{background:var(--band);border:1px solid var(--rule);border-radius:16px;padding:10px 14px;display:flex;flex-direction:column;gap:2px}
.kpi b{font-size:18px;font-variant-numeric:tabular-nums}.kpi.big{background:#f2f0ea;color:#1c1a19}.kpi.big .faint{color:#5b554f}
.panel{background:var(--band);border:1px solid var(--rule);border-radius:16px;padding:14px;margin:10px 0}
.row{display:flex;flex-wrap:wrap;gap:10px;align-items:flex-end}.row label{display:flex;flex-direction:column;gap:3px;font-size:12px;color:var(--muted)}
input,select,textarea{font:inherit;color:var(--fg);background:rgba(0,0,0,.25);border:1px solid rgba(255,255,255,.18);border-radius:10px;padding:7px 10px;min-width:0}
select option{background:#2a2829;color:#fff}textarea{width:100%;min-height:60px}
input:focus-visible,select:focus-visible,textarea:focus-visible,.btn:focus-visible,a:focus-visible{outline:2px solid var(--link);outline-offset:2px}
.btn{display:inline-flex;align-items:center;gap:6px;font:inherit;font-weight:600;font-size:13px;padding:7px 14px;border-radius:999px;cursor:pointer;text-decoration:none;
background:rgba(14,14,16,.95);color:#fff;border:1px solid rgba(255,255,255,.22)}.btn:hover{border-color:rgba(255,255,255,.4)}
.btn.primary{background:#f2f2f4;color:#141416;border-color:#f2f2f4}.btn.small{padding:3px 10px;font-size:12px}.btn.danger{color:var(--red)}
@media (pointer:coarse){.btn.primary,button.btn[type=submit]{min-height:44px}}
.btn[disabled]{opacity:.5;cursor:default}
.tabs{display:flex;flex-wrap:wrap;gap:6px;margin:10px 0}.tabs a{padding:6px 14px;border-radius:999px;background:rgba(14,14,16,.95);border:1px solid rgba(255,255,255,.22);color:#fff;text-decoration:none}
.tabs a[aria-current="page"]{background:#f2f2f4;color:#141416}
.tw{overflow-x:auto;border:1px solid var(--rule);border-radius:14px}
table{border-collapse:collapse;width:100%;font-variant-numeric:tabular-nums}th,td{padding:6px 8px;border-bottom:1px solid var(--rule);vertical-align:top;text-align:left}
th{position:sticky;top:0;background:#2b2826;font-size:11.5px;font-weight:600;color:var(--muted);white-space:nowrap}
tr.pkg td{background:rgba(255,255,255,.1);font-weight:700}tr.subt td{font-weight:700;border-bottom:2px solid rgba(255,255,255,.3)}
td.desc{min-width:260px;max-width:520px}td .faint{font-size:11.5px}
.chip{display:inline-block;padding:1px 8px;border-radius:999px;font-size:11px;font-weight:600;color:#1c1a19;white-space:nowrap}
.note{color:var(--muted);font-size:12px}.warn{color:var(--amber)}.ok{color:var(--green)}.bad{color:var(--red)}
dialog{max-width:760px;width:calc(100% - 24px);background:#232123;color:var(--fg);border:1px solid rgba(255,255,255,.2);border-radius:20px;padding:18px}
dialog::backdrop{background:rgba(0,0,0,.55)}.grid2{display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:10px}
.grid2 label{display:flex;flex-direction:column;gap:3px;font-size:12px;color:var(--muted)}.grid2 .wide{grid-column:1/-1}
#toast{position:fixed;right:18px;bottom:18px;background:#f2f2f4;color:#141416;padding:8px 14px;border-radius:12px;font-weight:600}
#ub-hub{position:fixed;left:22px;bottom:calc(22px + env(safe-area-inset-bottom,0px));z-index:45;display:flex;align-items:center;gap:8px;height:42px;padding:0 16px 0 12px;border-radius:999px;
background:rgba(14,14,16,.95);border:1px solid rgba(255,255,255,.12);color:#fff;font:500 14px var(--font);text-decoration:none}#ub-hub svg{width:16px;height:16px}
.spark{display:block;width:100%;max-width:640px;height:auto}
[hidden]{display:none!important}
.ehead{display:flex;flex-wrap:wrap;align-items:center;gap:10px 14px;justify-content:space-between}.ehead h1,.ehead h2{margin:0}.ehead-b{display:flex;gap:8px;flex-wrap:wrap}
.epick select{min-width:240px;max-width:100%;height:40px}
.bigsw{display:grid;grid-template-columns:1fr 1fr;gap:6px;padding:6px;margin:14px 0 6px;border-radius:20px;background:rgba(14,14,16,.95);border:1px solid rgba(255,255,255,.18);max-width:640px}
.bigsw-b{min-height:52px;border:0;border-radius:15px;background:transparent;color:rgba(255,255,255,.85);font:inherit;font-size:15.5px;font-weight:600;cursor:pointer;padding:6px 10px;
transition:background-color 120ms cubic-bezier(0.23,1,0.32,1),color 120ms cubic-bezier(0.23,1,0.32,1)}
.bigsw-b:hover{background:rgba(255,255,255,.1);color:#fff}.bigsw-b[aria-selected="true"]{background:#f4f1ec;color:#141316}
.bigsw-b:focus-visible{outline:2px solid var(--link);outline-offset:2px}
.lchip{display:inline-block;margin-top:4px;padding:1px 9px;border-radius:999px;background:rgba(106,168,255,.18);color:#cfe1ff;font-size:11.5px;font-weight:600}
@media (max-width:760px){.epick,.epick label,.epick select{width:100%;min-width:0}.bigsw{max-width:none}.pr-item,.est-item{gap:8px}#new label{flex:1 1 100%;min-width:0}#new input,#new select,#new textarea{width:100%;max-width:100%;min-width:0;box-sizing:border-box}}
@media (max-width:760px){#ub-hub{left:12px;height:40px;width:40px;padding:0;justify-content:center}#ub-hub span{display:none}}
.estsw{display:inline-flex;gap:4px;padding:4px;margin:0 0 12px;border-radius:999px;background:rgba(14,14,16,.95);border:1px solid rgba(255,255,255,.14)}
.estsw a,.estsw span{display:inline-flex;align-items:center;height:34px;padding:0 16px;border-radius:999px;font-weight:500;text-decoration:none;color:rgba(255,255,255,.8)}
.estsw a:hover{background:rgba(255,255,255,.1);color:#fff}.estsw [aria-current]{background:#f4f1ec;color:#141316}
@media print{.btn,#ub-hub,dialog,.noprint{display:none!important}.wrap{border:0;box-shadow:none}}
</style>`;

export function shell(lang: Lang, title: string, wall: string, body: string, tail = "") {
  const bg = `<style>.glass-bg{background:${wall.startsWith("url(") ? "linear-gradient(rgba(0,0,0,.3),rgba(0,0,0,.3))," : ""}${wall}!important}</style>`;
  const back = `<a id="ub-hub" href="/hub" title="${L(lang, "est.backTip")}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 18l-6-6 6-6"/></svg><span>${L(lang, "est.back")}</span></a>`;
  return `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>${escHtml(title)}</title>${APP_HEAD}${FONTS}${STYLE}${bg}</head><body><div class="glass-bg" aria-hidden="true"></div>${body}${back}${tail}</body></html>`;
}
export function messagePage(lang: Lang, wall: string, kind: "noAccess" | "notFound") {
  const h = kind === "noAccess" ? L(lang, "est.noAccessTitle") : L(lang, "est.meta");
  return shell(lang, t(lang, "est.meta"), wall, `<div class="wrap" style="max-width:560px;text-align:center"><h1>${h}</h1><p class="muted">${L(lang, kind === "noAccess" ? "est.noAccess" : "est.notFound")}</p></div>`);
}
const toast = (lang: Lang) => `<div id="toast" role="status" hidden></div><script type="application/json" id="est-words">${jsonData({ saved: t(lang, "est.saved"), err: t(lang, "est.err"), del: t(lang, "est.g.confirmDelete") })}</script>`;

// shared client helpers (post to /api/estimator, toast, reload)
const CLIENT_BASE = `var WORDS = JSON.parse(document.getElementById("est-words").textContent);
function toast(m){ var t = document.getElementById("toast"); t.textContent = m; t.hidden = false; clearTimeout(toast.h); toast.h = setTimeout(function(){ t.hidden = true; }, 2600); }
function post(body){ return fetch("/api/estimator", {method:"POST", credentials:"same-origin", headers:{"content-type":"application/json"}, body: JSON.stringify(body)})
  .then(function(r){ return r.json().catch(function(){ return {}; }).then(function(j){ if (!r.ok) throw new Error(j && j.error || WORDS.err); return j; }); }); }
function done(){ toast(WORDS.saved); setTimeout(function(){ location.reload(); }, 400); }
function fail(e){ toast(e && e.message ? e.message : WORDS.err); }
function formObj(f){ var o = {}; new FormData(f).forEach(function(v, k){ o[k] = v; }); return o; }`;

// ---------------------------------------------------------------- Estimate / Takeoff: ONE page (owner 2026-12-09)
// "This needs to be one page where I can just select the project within that page. And then there's clear buttons for
// estimate and takeoff." The page has a project dropdown (All Projects + every Hub project), "New project" (the Hub's
// own Add a Project record, for a job that is only being estimated), a Cost Book button, and two large switch buttons:
//  - Takeoff: every takeoff (filtered by the dropdown) with how many proposals are linked to it, and "New estimate";
//  - Estimates & Proposals: the Hub's per-project proposals (projects/<id>/estimates, the same records as a project's
//    Estimates & Proposals tab) across all projects, with Add / Edit and an optional link to one takeoff of the same
//    project (field takeoffId, DATA-MAP §8z). Saves go through /api/hub/write (hub_write), files through /api/hub/upload,
//    exactly like the Hub; nothing new is stored anywhere else.
export type Proposal = { id: string; project: string; project_name: string; data: Record<string, unknown> };
type ListRow = { id: string; project: string; project_name: string; name: string; status: string; lines: number; total_cents: number; updated_at: string };
const PR_STATUS = ["open", "accepted", "superseded", "declined"] as const;
const PR_TYPES = ["Proposal", "Estimate", "Quote", "Bid", "Contract"];
const s_ = (v: unknown) => (typeof v === "string" ? v : v == null ? "" : String(v));
const prState = (d: Record<string, unknown>, today: string) => { const st = s_(d.status) || "open"; return st === "open" && s_(d.expires) && s_(d.expires) < today ? "expired" : st; };
const typeWord = (lang: Lang, ty: string) => { const k = ty.toLowerCase(); return ["proposal", "estimate", "quote", "bid", "contract"].includes(k) ? t(lang, `hub.m.et.${k}` as Key) : ty; };
const FILE_ID = /^[0-9a-f]{32}$/;
export function prFiles(d: Record<string, unknown>) {
  return (Array.isArray(d.attachments) ? d.attachments : []).filter((a): a is { id: string; name?: string } => !!a && typeof a === "object" && FILE_ID.test(s_((a as { id?: unknown }).id)));
}
const money0 = (n: unknown) => { const v = Number(n); return Number.isFinite(v) ? "$" + v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : "—"; };
/** One proposal row (also used on a takeoff's page for its linked proposals). */
export function proposalRow(lang: Lang, p: Proposal, takeoffName: string | null, today: string, withProject = true, lineName?: string | null) {
  const d = p.data, st = prState(d, today), files = prFiles(d);
  const bits = [withProject ? p.project_name : "", typeWord(lang, s_(d.type) || "Estimate"), s_(d.number), s_(d.date), t(lang, `hub.m.es.${st}` as Key)].filter(Boolean).map(escHtml).join(" · ");
  return `<div class="panel row pr-item" data-project="${escHtml(p.project)}" data-id="${escHtml(p.id)}" data-takeoff="${escHtml(s_(d.takeoffId))}" style="align-items:center">
<div style="flex:1;min-width:200px"><b>${escHtml(s_(d.vendor) || "—")}</b><div class="faint">${bits}</div>${s_(d.description) ? `<div class="faint">${escHtml(s_(d.description))}</div>` : ""}${lineName !== undefined || takeoffName ? `<div>${lineName !== undefined ? `<span class="lchip${lineName ? "" : " pr-noline"}">${lineName ? L(lang, "est.pr.onLine", { name: lineName }) : L(lang, "est.pr.noLine")}</span> ` : ""}${takeoffName ? `<span class="lchip">${L(lang, "est.pr.linkedTo", { name: takeoffName })}</span>` : ""}</div>` : ""}</div>
<b class="nowrap">${money0(d.amount)}</b>${files.length ? `<a class="btn small" href="/_blob/${files[0].id}" target="_blank" rel="noopener">${L(lang, "est.pr.openFile")}</a>` : ""}
<button class="btn small" type="button" data-pr-edit="${escHtml(p.id)}">${L(lang, "est.pr.edit")}</button></div>`;
}

// the type-ahead's words (the Hub's hub.lp.* keys, so both places say the same thing)
const LP_KEYS = ["label", "type", "add", "fromList", "forget", "forgotten", "bank", "none", "count", "adding", "added", "cant", "pending", "pickProject",
  "err.empty", "err.long", "err.c3", "err.bank", "err.forbidden", "err.managers", "err.conflict"] as const;
export function lpWords(lang: Lang) {
  const w: Record<string, string> = {};
  for (const k of LP_KEYS) w[k] = t(lang, `hub.lp.${k}` as Key);
  return w;
}

export function estimatesPage(o: { nonce: string; lang: Lang; wall: string; projects: { ref: string; name: string }[]; list: ListRow[]; defaults: Settings; pick: string;
  view: "takeoff" | "proposals" | ""; proposals: Proposal[]; cats: { id: string; name: string; budget: number }[] | null; types: string[]; addFor: string; selects: { style: string; script: string };
  // budget link (owner 2026-12-11): each project's real budget lines, and the line a takeoff's trade points at (suggestion)
  lines?: Record<string, { id: string; name: string; code: string; group: string }[]>; tkLine?: Record<string, string>;
  // the "Budget line" type-ahead (owner 2026-12-11): the company list, the bank-budget projects, who may remove a name
  lp?: { names: string[]; bank: Record<string, true>; manager: boolean };
  ai?: { manager: boolean; plan: string } }) {
  const { lang } = o;
  const today = new Date().toISOString().slice(0, 10);
  const opt = (v: string, label: string, sel: boolean) => `<option value="${escHtml(v)}"${sel ? " selected" : ""}>${escHtml(label)}</option>`;
  const pick = o.pick && o.projects.some((p) => p.ref === o.pick) ? o.pick : "";
  const tkName = new Map(o.list.map((x) => [x.id, x.name]));
  const linkedN = new Map<string, number>();
  for (const p of o.proposals) { const k = s_(p.data.takeoffId); if (k && tkName.has(k)) linkedN.set(k, (linkedN.get(k) ?? 0) + 1); }
  const hide = (proj: string) => (pick && proj !== pick ? " hidden" : "");
  const lineLabel = (p: Proposal) => { const id = s_(p.data.category), l = id ? (o.lines?.[p.project] ?? []).find((x) => x.id === id) : null; return l ? (l.code ? l.code + " " : "") + l.name : null; };
  const rows = o.list.map((e) => `<div class="panel row est-item" data-project="${escHtml(e.project)}" style="align-items:center"${hide(e.project)}><div style="flex:1;min-width:200px"><b>${escHtml(e.name)}</b><div class="faint">${escHtml(e.project_name)} · ${L(lang, `est.st.${e.status}` as Key)} · ${L(lang, "hub.est.lines", { n: e.lines })} · ${escHtml(e.updated_at.slice(0, 10))}</div>${linkedN.get(e.id) ? `<div><span class="lchip">${L(lang, linkedN.get(e.id) === 1 ? "est.tk.linked1" : "est.tk.linked", { n: linkedN.get(e.id)! })}</span></div>` : ""}</div><b class="nowrap">${usd(e.total_cents)}</b><a class="btn" href="/hub/estimate?id=${encodeURIComponent(e.id)}">${L(lang, "hub.est.open")}</a></div>`).join("");
  const prs = o.proposals.slice().sort((a, b) => s_(b.data.date).localeCompare(s_(a.data.date)) || s_(a.data.vendor).localeCompare(s_(b.data.vendor)))
    .map((p) => proposalRow(lang, p, tkName.get(s_(p.data.takeoffId)) ?? null, today, true, lineLabel(p)).replace('class="panel row pr-item"', `class="panel row pr-item"${hide(p.project)}`)).join("");
  const view = o.view === "proposals" || o.addFor ? "proposals" : o.view === "takeoff" ? "takeoff" : "";
  const sw = (id: string, label: string, on: boolean) => `<button type="button" role="tab" class="bigsw-b" id="sw-${id}" aria-controls="p-${id}" aria-selected="${on}">${label}</button>`;
  const typeOpts = o.types.map((x, i) => `<option value="${escHtml(x)}">${L(lang, `hub.m.pt.${i}` as Key)}</option>`).join("");
  const body = `<div class="wrap">
<div class="ehead"><h1>${L(lang, "hub.est.menu")}</h1><div class="ehead-b noprint"><a class="btn" id="cb-btn" href="/hub/costbook">${L(lang, "est.page.costbook")}</a>${o.cats ? `<button class="btn primary" type="button" id="np-btn">${L(lang, "est.np.btn")}</button>` : ""}</div></div>
<p class="sub">${L(lang, "est.page.lead")}</p>
<div class="row noprint epick"><label>${L(lang, "est.f.filter")}<select id="pf">${opt("", t(lang, "est.f.allProjects"), !pick)}${o.projects.map((x) => opt(x.ref, x.name, x.ref === pick)).join("")}</select></label></div>
<div class="bigsw noprint" role="tablist" aria-label="${L(lang, "hub.est.menu")}">${sw("takeoff", L(lang, "hub.est.swTakeoff"), view !== "proposals")}${sw("proposals", L(lang, "hub.est.swProposals"), view === "proposals")}</div>
<section id="p-takeoff" role="tabpanel" aria-labelledby="sw-takeoff"${view === "proposals" ? " hidden" : ""}>
${o.ai ? aiPanelHtml(lang, o.ai) : ""}
<h2>${L(lang, "est.tk.title")}</h2>
<div id="est-list">${rows}<div class="panel muted est-none"${o.list.some((e) => !hide(e.project)) ? " hidden" : ""}>${L(lang, "est.noneAll")}</div></div>
<h2>${L(lang, "est.newTitle")}</h2><p class="note">${L(lang, "est.newLead")} (${L(lang, "cb.set.fee")} ${o.defaults.fee_pct} · ${L(lang, "cb.set.cont")} ${o.defaults.contingency_pct})</p>
<form id="new" class="panel row"><label>${L(lang, "est.f.project")}<select name="project" required>${opt("", t(lang, "est.f.pickProject"), !pick)}${o.projects.map((x) => opt(x.ref, x.name, x.ref === pick)).join("")}</select></label>
<label>${L(lang, "est.f.name")}<input name="name" required maxlength="160" size="34"></label>
<label>${L(lang, "est.f.planSet")}<input name="plan_set_label" maxlength="160" size="30"></label><button class="btn primary" type="submit">${L(lang, "est.f.create")}</button></form>
</section>
<section id="p-proposals" role="tabpanel" aria-labelledby="sw-proposals"${view === "proposals" ? "" : " hidden"}>
<div class="ehead"><h2>${L(lang, "est.pr.title")}</h2><button class="btn primary noprint" type="button" id="pr-add">${L(lang, "est.pr.add")}</button></div>
<p class="note">${L(lang, "est.pr.lead")}</p>
<div id="pr-list">${prs}<div class="panel muted pr-none"${o.proposals.some((p) => !hide(p.project)) ? " hidden" : ""}>${L(lang, "est.pr.none")}</div></div>
</section></div>
<dialog id="npd"><form id="npf" method="dialog"><h3>${L(lang, "est.np.title")}</h3><p class="note">${L(lang, "est.np.lead")}</p><div class="grid2">
<label class="wide">${L(lang, "est.np.name")}<input name="name" maxlength="160" autocomplete="off"></label>
<label class="wide">${L(lang, "est.np.type")}<select name="type" data-native><option value="">${L(lang, "est.np.choose")}</option>${typeOpts}</select></label></div>
<p class="bad" id="np-err" hidden></p><div class="row" style="margin-top:12px"><button class="btn primary" value="save" id="np-save">${L(lang, "est.np.create")}</button><button class="btn" value="cancel" formnovalidate>${L(lang, "est.g.cancel")}</button></div></form></dialog>
<dialog id="prd"><form id="prf" method="dialog"><h3 id="pr-h">${L(lang, "est.pr.newTitle")}</h3><div class="grid2">
<label class="wide">${L(lang, "est.f.project")}<select name="project" data-native>${opt("", t(lang, "est.f.pickProject"), true)}${o.projects.map((x) => opt(x.ref, x.name, false)).join("")}</select></label>
<label class="wide">${L(lang, "est.pr.line")}<select name="category" data-native aria-label="${L(lang, "est.pr.line")}"></select><span class="faint" id="pr-line-hint"></span></label>
<label class="wide">${L(lang, "est.pr.takeoff")}<select name="takeoffId" data-native></select><span class="faint">${L(lang, "est.pr.takeoffHint")}</span></label>
<label class="wide">${L(lang, "est.pr.vendor")}<input name="vendor" maxlength="200" autocomplete="off"></label>
<label>${L(lang, "est.pr.type")}<select name="type" data-native>${PR_TYPES.map((x) => `<option value="${x}">${escHtml(typeWord(lang, x))}</option>`).join("")}</select></label>
<label>${L(lang, "est.pr.number")}<input name="number" maxlength="60"></label>
<label>${L(lang, "est.pr.date")}<input name="date" type="date"></label><label>${L(lang, "est.pr.expires")}<input name="expires" type="date"></label>
<label>${L(lang, "est.pr.amount")}<input name="amount" inputmode="decimal" placeholder="0.00"></label>
<label>${L(lang, "est.pr.status")}<select name="status" data-native>${PR_STATUS.map((x) => `<option value="${x}">${L(lang, `hub.m.es.${x}` as Key)}</option>`).join("")}</select></label>
<label class="wide">${L(lang, "est.pr.scope")}<input name="description" maxlength="600"></label>
<label class="wide">${L(lang, "est.pr.notes")}<textarea name="notes" maxlength="4000"></textarea></label>
<label class="wide">${L(lang, "est.pr.file")}<input name="file" type="file" accept="application/pdf,image/*"><span class="faint" id="pr-files"></span></label></div>
<p class="bad" id="pr-err" hidden></p><div class="row" style="margin-top:12px"><button class="btn primary" value="save" id="pr-save">${L(lang, "est.pr.save")}</button><button class="btn" value="cancel" formnovalidate>${L(lang, "est.g.cancel")}</button>
<span style="flex:1"></span><a class="btn" id="pr-hub" href="/hub" hidden>${L(lang, "est.pr.inHub")}</a></div></form></dialog>
<script type="application/json" id="est-page">${jsonData({
    view, addFor: o.addFor, projects: o.projects, cats: o.cats, today, lines: o.lines ?? {}, tkLine: o.tkLine ?? {},
    lp: { names: o.lp?.names ?? [], bank: o.lp?.bank ?? {}, manager: !!o.lp?.manager, w: lpWords(lang) },
    takeoffs: o.list.map((x) => ({ id: x.id, project: x.project, name: x.name })),
    proposals: o.proposals.map((p) => ({ id: p.id, project: p.project, data: p.data })),
    w: { req: t(lang, "est.pr.errReq"), npErr: t(lang, "est.np.err"), none: t(lang, "est.pr.noTakeoff"), up: t(lang, "est.pr.uploading"), edit: t(lang, "est.pr.editTitle"), add: t(lang, "est.pr.newTitle"), created: t(lang, "est.np.created"), files: t(lang, "est.pr.files"), lineNone: t(lang, "est.pr.noLine"), lineSugg: t(lang, "est.pr.lineSugg"), lineAuto: t(lang, "est.pr.lineAuto") },
  })}</script>`;
  const script = `<script nonce="${o.nonce}">${LP_GLOBAL_JS}</script><script nonce="${o.nonce}">(function(){${CLIENT_BASE}
${PREP_JS}
var P = JSON.parse(document.getElementById("est-page").textContent), W2 = P.w;
// "Budget line" type-ahead (src/hub/linepick-core.ts): "+ Add" puts the line on the project (/api/hub/budget/lines) and
// the company list; the upload dialog (src/hub/takeoffimport.ts) uses the same helpers through window.__ubLP
var LPW = (P.lp && P.lp.w) || {}; P.lp = P.lp || {names:[], bank:{}, manager:false};
function lpErr(x){ var k = x && x.code ? "err." + x.code : ""; return (k && LPW[k]) || (x && x.message) || LPW.cant || WORDS.err; }
function lpAdd(ref, name){
  if (!ref) return Promise.reject(new Error(LPW.pickProject || WORDS.err));
  return UBLinePick.addLine(ref, name).then(function(j){
    var ls = P.lines[ref] || (P.lines[ref] = (P.cats || []).map(function(c){ return {id:c.id, name:c.name, code:"", group:""}; }));
    if (!ls.some(function(c){ return c.id === j.id; })) ls.push({id:j.id, name:j.name, code:"", group:""});
    P.lp.names = UBLP.addName(P.lp.names, j.name).names;
    return {id:j.id, name:j.name, label:j.name, existed:!!j.existed};
  }, function(x){ throw new Error(lpErr(x)); });
}
function lpForget(name){ return UBLinePick.forgetName(name).then(function(){ P.lp.names = UBLP.removeName(P.lp.names, name).names; }, function(x){ throw new Error(lpErr(x)); }); }
window.__ubLP = {add:lpAdd, forget:lpForget, words:LPW, names:function(){ return P.lp.names; }, bank:function(ref){ return !!(P.lp.bank && P.lp.bank[ref]); }, manager:!!P.lp.manager};
var pf = document.getElementById("pf"), KEY = "ub-est-view";
function hubWrite(path, op, data){ return fetch("/api/hub/write", {method:"POST", credentials:"same-origin", headers:{"content-type":"application/json"}, body: JSON.stringify({path:path, op:op, data:data})})
  .then(function(r){ return r.json().catch(function(){ return {}; }).then(function(j){ if (!r.ok) throw new Error(j && j.error || WORDS.err); return j; }); }); }
function url(){ var u = new URL(location.href); u.searchParams.delete("add"); u.searchParams.delete("takeoff"); if (pf.value) u.searchParams.set("project", pf.value); else u.searchParams.delete("project");
  u.searchParams.set("view", document.getElementById("sw-proposals").getAttribute("aria-selected") === "true" ? "proposals" : "takeoff"); try { history.replaceState(null, "", u.pathname + u.search); } catch(e){} }
// the two big switch buttons
function show(v){ ["takeoff","proposals"].forEach(function(k){ var on = k === v; document.getElementById("sw-" + k).setAttribute("aria-selected", String(on)); document.getElementById("p-" + k).hidden = !on; });
  try { localStorage.setItem(KEY, v); } catch(e){} url(); }
document.getElementById("sw-takeoff").addEventListener("click", function(){ show("takeoff"); });
document.getElementById("sw-proposals").addEventListener("click", function(){ show("proposals"); });
if (!P.view){ var was = null; try { was = localStorage.getItem(KEY); } catch(e){} show(was === "proposals" ? "proposals" : "takeoff"); }
// the project dropdown filters both lists and preselects the project for a new takeoff / proposal
function filter(){ var v = pf.value;
  [["#est-list .est-item", ".est-none"], ["#pr-list .pr-item", ".pr-none"]].forEach(function(x){ var any = false;
    document.querySelectorAll(x[0]).forEach(function(r){ var on = !v || r.getAttribute("data-project") === v; r.hidden = !on; any = any || on; });
    var n = document.querySelector(x[1]); if (n) n.hidden = any; });
  var nf = document.querySelector('#new select[name="project"]'); if (v && nf) nf.value = v; url(); }
pf.addEventListener("change", filter);
document.getElementById("new").addEventListener("submit", function(e){ e.preventDefault(); var b = formObj(e.target); b.action = "takeoff_create";
  post(b).then(function(j){ location.assign("/hub/estimate?id=" + encodeURIComponent(j.id)); }).catch(fail); });
// New project: the same record the Hub's own Add a Project writes (name, address, type, empty loan, default categories)
var npd = document.getElementById("npd"), npf = document.getElementById("npf"), npb = document.getElementById("np-btn");
if (npb) npb.addEventListener("click", function(){ npf.reset(); document.getElementById("np-err").hidden = true; npd.showModal(); npf.elements.name.focus(); });
npf.addEventListener("submit", function(e){ if (e.submitter && e.submitter.value !== "save") return; e.preventDefault();
  var name = npf.elements.name.value.trim(), err = document.getElementById("np-err");
  if (!name){ err.textContent = W2.npErr; err.hidden = false; return; }
  var id = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || ("p" + Date.now().toString(36));
  if (P.projects.some(function(p){ return p.ref === id; })) id += "-" + Date.now().toString(36).slice(-4);
  var now = new Date().toISOString(), btn = document.getElementById("np-save"); btn.disabled = true;
  hubWrite("projects/" + id, "set", {name:name, address:name, type:npf.elements.type.value, lender:"", loanNumber:"", loanAmount:0, categories:P.cats, createdAt:now, updatedAt:now})
    .then(function(){ toast(W2.created); var u = new URL(location.href); u.searchParams.set("project", id); u.searchParams.delete("add"); u.searchParams.delete("takeoff"); setTimeout(function(){ location.assign(u.pathname + u.search); }, 300); })
    .catch(function(x){ btn.disabled = false; err.textContent = x && x.message ? x.message : WORDS.err; err.hidden = false; }); });
// Estimates & Proposals: add / edit / link (the Hub's own records and write path)
var prd = document.getElementById("prd"), prf = document.getElementById("prf"), cur = null, files = [];
var byId = {}; P.proposals.forEach(function(p){ byId[p.id] = p; });
function tkOpts(project, keep){ var s = prf.elements.takeoffId; s.textContent = ""; var o = document.createElement("option"); o.value = ""; o.textContent = W2.none; s.appendChild(o);
  P.takeoffs.filter(function(t){ return t.project === project; }).forEach(function(t){ var x = document.createElement("option"); x.value = t.id; x.textContent = t.name; s.appendChild(x); });
  s.value = keep && P.takeoffs.some(function(t){ return t.id === keep && t.project === project; }) ? keep : ""; }
// "Budget line" (budget link, owner 2026-12-11): the project's own lines; a takeoff's trade only SUGGESTS one
function lineOpts(project, keep){ var s = prf.elements.category; s.textContent = ""; var o = document.createElement("option"); o.value = ""; o.textContent = W2.lineNone; s.appendChild(o);
  var ls = (P.lines && P.lines[project]) || P.cats || [];
  ls.forEach(function(c){ var x = document.createElement("option"); x.value = c.id; x.textContent = (c.code ? c.code + " " : "") + c.name; s.appendChild(x); });
  s.value = keep && ls.some(function(c){ return c.id === keep; }) ? keep : ""; s.removeAttribute("data-sugg"); if (s.__ublp) s.__ublp.sync(); }
function suggestLine(){ var s = prf.elements.category, h = document.getElementById("pr-line-hint"), tk = prf.elements.takeoffId.value, sug = tk && P.tkLine ? P.tkLine[tk] : "";
  if (sug && (!s.value || s.getAttribute("data-sugg") === "1") && Array.prototype.some.call(s.options, function(x){ return x.value === sug; })){ s.value = sug; s.setAttribute("data-sugg", "1"); h.textContent = W2.lineSugg; }
  else if (s.getAttribute("data-sugg") !== "1") h.textContent = cur && cur.data && cur.data.lineAuto && s.value ? W2.lineAuto : "";
  if (s.__ublp) s.__ublp.sync(); }
function fileNote(){ var n = document.getElementById("pr-files"); n.textContent = files.length ? " " + files.map(function(a){ return a.name; }).join(", ") : ""; }
function openPr(p, preset){ cur = p; prf.reset(); document.getElementById("pr-err").hidden = true;
  var d = p ? p.data : {}, proj = p ? p.project : (preset && preset.project) || pf.value || "";
  prf.elements.project.value = proj; prf.elements.project.disabled = !!p;
  tkOpts(proj, p ? d.takeoffId : preset && preset.takeoff);
  lineOpts(proj, p ? d.category : ""); document.getElementById("pr-line-hint").textContent = ""; suggestLine();
  ["vendor","number","date","expires","description","notes"].forEach(function(k){ prf.elements[k].value = d[k] == null ? "" : String(d[k]); });
  prf.elements.amount.value = d.amount == null || d.amount === "" ? "" : String(d.amount);
  prf.elements.type.value = d.type || "Proposal"; if (!prf.elements.type.value) prf.elements.type.value = "Proposal";
  prf.elements.status.value = d.status || "open"; if (!prf.elements.status.value) prf.elements.status.value = "open";
  if (!p) prf.elements.date.value = P.today;
  files = Array.isArray(d.attachments) ? d.attachments.slice() : []; fileNote();
  document.getElementById("pr-h").textContent = p ? W2.edit.replace("{vendor}", d.vendor || "") : W2.add;
  var hub = document.getElementById("pr-hub"); hub.hidden = !p; if (p) hub.href = "/hub#estimates";
  if (p) hub.onclick = function(){ try { localStorage.setItem("ubp-project", p.project); } catch(e){} };
  prd.showModal(); }
function prProject(){ return cur ? cur.project : prf.elements.project.value; }
UBLinePick.enhance(prf.elements.category, {words:LPW, lines:function(){ var pr = prProject(); return (pr && P.lines && P.lines[pr]) || P.cats || []; },
  names:function(){ return P.lp.names; }, bank:function(){ var pr = prProject(); return !!(pr && P.lp.bank[pr]); }, canAdd:function(){ return true; },
  canForget:function(){ return !!P.lp.manager; }, add:function(name){ return lpAdd(prProject(), name); }, forget:lpForget, say:function(t){ toast(t); }});
prf.elements.project.addEventListener("change", function(){ tkOpts(prf.elements.project.value, ""); lineOpts(prf.elements.project.value, ""); suggestLine(); });
prf.elements.takeoffId.addEventListener("change", suggestLine);
prf.elements.category.addEventListener("change", function(){ prf.elements.category.removeAttribute("data-sugg"); document.getElementById("pr-line-hint").textContent = ""; });
document.getElementById("pr-add").addEventListener("click", function(){ openPr(null); });
document.querySelectorAll("[data-pr-edit]").forEach(function(b){ b.addEventListener("click", function(){ openPr(byId[b.getAttribute("data-pr-edit")]); }); });
prf.elements.file.addEventListener("change", function(){ var f = prf.elements.file.files[0]; if (!f) return; var btn = document.getElementById("pr-save"); btn.disabled = true; toast(W2.up);
  ubPrep(f).then(function(p){ return fetch("/api/hub/upload", {method:"POST", credentials:"same-origin", headers:{"content-type":"application/json"}, body: JSON.stringify({name:p.name, type:p.type, size:p.blob.size, money:true})})
    .then(function(r){ return r.json().then(function(j){ if (!r.ok) throw new Error(j && j.error || WORDS.err); return j; }); })
    .then(function(j){ return fetch(j.url, {method:"PUT", headers:{"content-type":p.type, "x-upsert":"false"}, body:p.blob}).then(function(r){ if (!r.ok) throw new Error(WORDS.err);
      return fetch("/api/hub/upload", {method:"POST", credentials:"same-origin", headers:{"content-type":"application/json"}, body: JSON.stringify({done:j.id})}); })
      .then(function(r){ if (!r.ok) throw new Error(WORDS.err); files.push({id:j.id, name:p.name, kind:"estimate", contentType:p.type, size:p.blob.size, added:P.today}); fileNote(); }); }); })
    .catch(fail).then(function(){ btn.disabled = false; prf.elements.file.value = ""; }); });
prf.addEventListener("submit", function(e){ if (e.submitter && e.submitter.value !== "save") return; e.preventDefault();
  var E = prf.elements, proj = cur ? cur.project : E.project.value, amt = Number(String(E.amount.value).replace(/[$,\\s]/g, "")), err = document.getElementById("pr-err");
  var out = {vendor:E.vendor.value.trim(), type:E.type.value, number:E.number.value.trim(), date:E.date.value, expires:E.expires.value, amount:amt, status:E.status.value,
    description:E.description.value.trim(), notes:E.notes.value.trim(), attachments:files, takeoffId:E.takeoffId.value, updatedAt:new Date().toISOString(),
    category:E.category.value, lineAuto:!!E.category.value && (E.category.getAttribute("data-sugg") === "1" || (!!(cur && cur.data.lineAuto) && E.category.value === cur.data.category))};
  if (!proj || !out.vendor || !out.date || !(amt > 0)){ err.textContent = W2.req; err.hidden = false; return; }
  var base = cur ? cur.data : {category:"", createdAt:new Date().toISOString()}, data = {}, k;
  for (k in base) if (Object.prototype.hasOwnProperty.call(base, k)) data[k] = base[k];
  for (k in out) data[k] = out[k];
  if (!data.takeoffId) delete data.takeoffId;
  var id = cur ? cur.id : "est_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8), btn = document.getElementById("pr-save"); btn.disabled = true;
  hubWrite("projects/" + proj + "/estimates/" + id, "set", data).then(function(){ prd.close(); var u = new URL(location.href); u.searchParams.set("view", "proposals"); u.searchParams.delete("add"); u.searchParams.delete("takeoff");
      toast(WORDS.saved); setTimeout(function(){ location.assign(u.pathname + u.search); }, 300); })
    .catch(function(x){ btn.disabled = false; err.textContent = x && x.message ? x.message : WORDS.err; err.hidden = false; }); });
// /hub/estimate?view=proposals&project=…&takeoff=…&add=1 (from a takeoff's "Add a proposal for this takeoff")
if (P.addFor){ var tk = P.takeoffs.filter(function(t){ return t.id === P.addFor; })[0]; if (tk) openPr(null, {project:tk.project, takeoff:tk.id}); }
})();</script>${o.selects.style}<script nonce="${o.nonce}">${o.selects.script}</script>`;
  return shell(lang, t(lang, "hub.est.menu"), o.wall, body + LP_STYLE, toast(lang) + script + (o.ai ? aiPanelScript(o.nonce) : ""));
}

// ---------------------------------------------------------------- one estimate
// "Ask subs" (0030 fields; the AI takeoff fills them, 0044): lines to get a sub's price on, by trade, with the question.
// The takeoff session leaves a Gmail draft per trade for Nicole / the estimator to check and send; nothing is sent.
function askSubs(lang: Lang, live: Line[], fromAi: boolean) {
  const ask = live.filter((l) => l.ask_sub);
  if (!ask.length) return "";
  const by = new Map<string, Line[]>();
  for (const l of ask) { const k = (l.ask_sub_trade ?? "").trim() || "—"; by.set(k, [...(by.get(k) ?? []), l]); }
  const groups = [...by.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([trade, ls]) =>
    `<li><b>${escHtml(trade)}</b><ul>${ls.map((l) => `<li><b>${escHtml(l.line_id)}</b> · ${escHtml(l.description)}${l.ask_sub_question ? `<div class="faint">${escHtml(l.ask_sub_question)}</div>` : ""}</li>`).join("")}</ul></li>`).join("");
  return `<details class="panel" id="ask-subs" open><summary><b>${L(lang, "est.ai.askSubs", { n: ask.length })}</b></summary>
<p class="note">${L(lang, fromAi ? "est.ai.askSubsDrafts" : "est.ai.askSubsLead")}</p><ul>${groups}</ul></details>`;
}
// "Upload a completed takeoff" (0051): which file it came from, the flagged lines and why, an expired quote
function uploadBanner(lang: Lang, tk: Takeoff, live: Line[]) {
  const imp = (tk.facts && typeof tk.facts.import === "object" && tk.facts.import ? tk.facts.import : {}) as Record<string, unknown>;
  const flagged = live.map((l) => ({ id: l.line_id, flags: Array.isArray((l.trace as { flags?: unknown }).flags) ? ((l.trace as { flags: unknown[] }).flags.filter((f): f is string => typeof f === "string")) : [] }))
    .filter((x) => x.flags.length);
  const why = (f: string) => (["uom", "total_mismatch", "list_price", "expired", "no_qty", "needs_input", "book_diff", "no_unit", "scan"].includes(f) ? t(lang, `est.imp.fl.${f}` as Key) : f);
  const list = flagged.slice(0, 60).map((x) => `<li>${escHtml(t(lang, "est.imp.bannerLine", { id: x.id, why: x.flags.map(why).join("; ") }))}</li>`).join("");
  return `<div class="warn" id="imp-banner"><p style="margin:0">${L(lang, "est.imp.banner", { file: String(imp.file_name ?? "—"), flagged: flagged.length, lines: live.length })}</p>
${imp.expired === true && typeof imp.expires === "string" ? `<p style="margin:4px 0 0"><b>${L(lang, "est.imp.bannerExpired", { date: imp.expires })}</b></p>` : ""}
${list ? `<details style="margin-top:4px"><summary>${flagged.length}</summary><ul style="margin:4px 0 0">${list}</ul></details>` : ""}</div>`;
}

export function estimatePage(o: { nonce: string; lang: Lang; wall: string; takeoff: Takeoff; lines: Line[]; notes: Note[]; project: { ref: string; name: string; address: string }; manager: boolean; proposals: Proposal[] }) {
  const { lang, takeoff: tk } = o;
  const frozen = FROZEN.includes(tk.status), tt = totals(tk, o.lines), live = o.lines.filter(isLive), removed = o.lines.filter((l) => !isLive(l));
  const kpi = (label: string, v: string, big = false) => `<div class="kpi${big ? " big" : ""}"><span class="faint">${label}</span><b>${v}</b></div>`;
  const per = [tt.perLivable != null ? t(lang, "est.t.perLivable", { v: usd(tt.perLivable, 2) }) : "", tt.perGross != null ? t(lang, "est.t.perGross", { v: usd(tt.perGross, 2) }) : ""].filter(Boolean).join(" · ");
  const pkgs = [...new Set(live.map((l) => pkgOf(l.line_id)))].sort((a, b) => (a === "PM" ? 1 : b === "PM" ? -1 : a.localeCompare(b)));
  const chip = (txt: string, fill: string) => `<span class="chip" style="background:#${fill}">${escHtml(txt)}</span>`;
  const lineRow = (l: Line) => `<tr data-line="${escHtml(l.id ?? "")}" data-pkg="${escHtml(pkgOf(l.line_id))}" data-text="${escHtml((l.line_id + " " + l.csi + " " + (l.category ?? "") + " " + l.description).toLowerCase())}">
<td class="nowrap"><b>${escHtml(l.line_id)}</b></td><td class="nowrap">${escHtml(l.csi)}</td><td>${escHtml(l.category ?? "")}</td>
<td class="desc">${escHtml(l.description)}${l.takeoff_math ? `<div class="faint">${escHtml(l.takeoff_math)}</div>` : ""}${l.source_note ? `<div class="faint">${escHtml(l.source_note)}</div>` : ""}</td>
<td class="r">${l.qty == null ? "" : escHtml(Number(l.qty).toLocaleString("en-US", { maximumFractionDigits: 4 }))}</td><td>${escHtml(l.unit ?? "")}</td>
<td class="r">${l.rate_cents == null ? "" : usd(l.rate_cents, 2)}</td><td class="r"><b>${usd(Number(l.total_cents ?? 0), 2)}</b></td>
<td>${L(lang, `est.basis.${l.basis}` as Key)}</td><td>${chip(l.cost_source, SOURCE_FILL[l.cost_source])}</td><td>${chip(t(lang, `est.conf.${l.confidence}` as Key), CONF_FILL[l.confidence])}</td>
<td>${escHtml(l.plan_ref ?? "")}</td><td class="nowrap noprint">${frozen ? "" : `<button class="btn small" data-edit>${L(lang, "est.g.edit")}</button>`}</td></tr>`;
  const grid = pkgs.map((p) => {
    const ls = live.filter((l) => pkgOf(l.line_id) === p), sum = ls.reduce((s, l) => s + Number(l.total_cents ?? 0), 0);
    return `<tbody data-pkgbody="${p}"><tr class="pkg"><td colspan="13">${escHtml(p)} · ${escHtml(PACKAGES[p] ?? p)}</td></tr>${ls.map(lineRow).join("")}
<tr class="subt"><td colspan="7">${L(lang, "est.g.sub", { pkg: `${p} ${PACKAGES[p] ?? ""}` })}</td><td class="r">${usd(sum, 2)}</td><td colspan="5">${L(lang, "hub.est.lines", { n: ls.length })}</td></tr></tbody>`;
  }).join("");
  const head = ["est.g.lineId", "est.g.csi", "est.g.category", "est.g.desc", "est.g.qty", "est.g.unit", "est.g.rate", "est.g.ext", "est.g.basis", "est.g.source", "est.g.conf", "est.g.plan"]
    .map((k) => `<th${["est.g.qty", "est.g.rate", "est.g.ext"].includes(k) ? ' class="r"' : ""}>${L(lang, k as Key)}</th>`).join("") + `<th class="noprint"></th>`;
  const removedRows = removed.map((l) => `<tr data-line="${escHtml(l.id ?? "")}"><td><b>${escHtml(l.line_id)}</b></td><td class="desc">${escHtml(l.description)}</td><td class="r">${usd(Number(l.total_cents ?? 0), 2)}</td><td>${escHtml(l.removed_reason ?? "")}</td><td class="noprint">${frozen ? "" : `<button class="btn small" data-restore>${L(lang, "est.g.restore")}</button>`}</td></tr>`).join("");
  const notesBy = NOTE_KINDS.map((k) => {
    const ns = o.notes.filter((n) => n.kind === k);
    if (!ns.length) return "";
    return `<details class="panel"${k === "assumption" || k === "rfi" || k === "pm_note" ? " open" : ""}><summary><b>${L(lang, `est.n.${k}` as Key)}</b> <span class="faint">(${ns.length})</span></summary><ul>${ns.map((n) =>
      `<li data-note="${escHtml(n.id ?? "")}">${n.pkg ? `<b>${escHtml(n.pkg)}</b> · ` : ""}${n.label ? `${escHtml(n.label)} · ` : ""}${escHtml(n.body)}${n.low_cents != null ? ` <span class="faint">${usd(n.low_cents)}${n.high_cents != null ? "–" + usd(n.high_cents) : ""}</span>` : ""}${n.detail ? `<div class="faint">${escHtml(n.detail)}</div>` : ""}${frozen ? "" : ` <button class="btn small danger noprint" data-delnote>${L(lang, "est.g.delete")}</button>`}</li>`).join("")}</ul></details>`;
  }).join("");
  const status = `<select name="status" ${frozen && !o.manager ? "disabled" : ""}>${STATUSES.map((s) => `<option value="${s}"${s === tk.status ? " selected" : ""}>${L(lang, `est.st.${s}` as Key)}</option>`).join("")}</select>`;
  const num = (name: string, v: number | null, step = "0.01") => `<input name="${name}" type="number" step="${step}" min="0" value="${v == null ? "" : escHtml(v)}" style="width:110px">`;
  const pkgOpts = Object.keys(PACKAGES).map((p) => `<option value="${p}">${p} · ${escHtml(PACKAGES[p])}</option>`).join("");
  const body = `<div class="wrap">
<p class="faint" style="margin:0"><a href="/hub/estimate?project=${encodeURIComponent(o.project.ref)}">${escHtml(o.project.name)}</a>${o.project.address ? ` · ${escHtml(o.project.address)}` : ""}</p>
<h1>${escHtml(tk.name)}</h1><p class="sub">${tk.plan_set_label ? escHtml(tk.plan_set_label) + " · " : ""}${L(lang, `est.st.${tk.status}` as Key)}${tk.source === "import" ? ` · ${L(lang, "est.imported")}` : ""}</p>
${tk.source === "takeoff" ? `<p class="warn" id="ai-banner">${L(lang, "est.ai.banner")}</p>` : ""}${tk.source === "upload" ? uploadBanner(lang, tk, live) : ""}
${frozen ? `<p class="warn">${L(lang, "est.frozen")}</p>` : ""}${askSubs(lang, live, tk.source === "takeoff")}
<div class="row noprint" style="margin:6px 0 2px">${frozen ? "" : `<button class="btn primary" type="button" id="pricecb">${L(lang, "est.tk.priceCb")}</button>`}<a class="btn" href="/hub/costbook">${L(lang, "est.page.costbook")}</a><a class="btn" href="${`/hub/estimate?view=proposals&amp;project=${encodeURIComponent(o.project.ref)}`}">${L(lang, "est.tk.prAll")}</a></div>
<div class="kpis">${kpi(L(lang, "est.t.direct"), usd(tt.direct))}${kpi(L(lang, "est.t.tax", { rate: pct(tk.tax_rate * 100) }), usd(tt.tax))}${kpi(L(lang, "est.t.hard"), usd(tt.hard))}
${kpi(L(lang, "est.t.cont", { pct: pct(tk.contingency_pct) }), usd(tt.contingency))}${kpi(L(lang, "est.t.fee", { pct: pct(tk.fee_pct) }), usd(tt.fee))}${kpi(L(lang, "est.t.total"), usd(tt.total), true)}</div>
${per ? `<p class="note">${escHtml(per)}</p>` : ""}
<form id="markups" class="panel row noprint"><b style="width:100%">${L(lang, "est.m.title")}</b>
<label>${L(lang, "est.status")}${status}</label><label>${L(lang, "est.m.tax")}${num("tax_pct", +(tk.tax_rate * 100).toFixed(4), "0.0001")}</label>
<label>${L(lang, "est.m.cont")}${num("contingency_pct", tk.contingency_pct)}</label><label>${L(lang, "est.m.fee")}${num("fee_pct", tk.fee_pct)}</label>
<label>${L(lang, "est.m.livable")}${num("livable_sf", tk.livable_sf, "0.1")}</label><label>${L(lang, "est.m.gross")}${num("gross_sf", tk.gross_sf, "0.1")}</label>
<button class="btn primary" type="submit">${L(lang, "est.m.save")}</button><span class="note" style="width:100%">${L(lang, "est.m.note")}</span></form>
<h2>${L(lang, "est.x.title")}</h2><div class="row noprint">
<a class="btn" href="/api/estimator/export?id=${encodeURIComponent(tk.id)}&amp;kind=xlsx">${L(lang, "est.x.xlsx")}</a>
<a class="btn" href="/api/estimator/export?id=${encodeURIComponent(tk.id)}&amp;kind=xlsx-lite">${L(lang, "est.x.xlsxLite")}</a>
<a class="btn" href="/api/estimator/export?id=${encodeURIComponent(tk.id)}&amp;kind=detail">${L(lang, "est.x.detail")}</a>
<a class="btn" href="/api/estimator/export?id=${encodeURIComponent(tk.id)}&amp;kind=client">${L(lang, "est.x.client")}</a></div><p class="note">${L(lang, "est.x.note")}</p>
<h2>${L(lang, "est.g.title")} <span class="faint">(${live.length})</span></h2>
<div class="row noprint"><label>${L(lang, "est.g.find")}<input id="find" type="search" size="28"></label><label>${L(lang, "est.g.pkg")}<select id="pkgsel"><option value="">${L(lang, "est.g.all")}</option>${pkgOpts}</select></label>
${frozen ? "" : `<button class="btn primary" id="addline" type="button">${L(lang, "est.g.add")}</button>`}</div>
<div class="tw" style="margin-top:10px;max-height:75vh"><table id="grid"><thead><tr>${head}</tr></thead>${grid || `<tbody><tr><td colspan="13" class="muted">${L(lang, "est.g.none")}</td></tr></tbody>`}</table></div>
${removed.length ? `<h2>${L(lang, "est.g.removed", { n: removed.length })}</h2><div class="tw"><table><tbody>${removedRows}</tbody></table></div>` : ""}
<h2 id="linked">${L(lang, "est.tk.prTitle")} <span class="faint">(${o.proposals.length})</span></h2>
${o.proposals.length ? o.proposals.map((p) => proposalRow(lang, p, null, new Date().toISOString().slice(0, 10), false).replace(/<button class="btn small" type="button" data-pr-edit="[^"]*">[^<]*<\/button>/, "")).join("") : `<p class="muted">${L(lang, "est.tk.prNone")}</p>`}
<p class="noprint"><a class="btn" href="/hub/estimate?view=proposals&amp;takeoff=${encodeURIComponent(tk.id)}&amp;add=1">${L(lang, "est.tk.prAdd")}</a></p>
<h2>${L(lang, "est.n.title")}</h2>${notesBy || `<p class="muted">${L(lang, "est.n.none")}</p>`}
${frozen ? "" : `<form id="addnote" class="panel row noprint"><label>${L(lang, "est.n.kind")}<select name="kind">${["assumption", "rfi", "pm_note", "exclusion"].map((k) => `<option value="${k}">${L(lang, `est.n.${k}` as Key)}</option>`).join("")}</select></label>
<label>${L(lang, "est.g.pkg")}<select name="pkg"><option value="">—</option>${pkgOpts}<option value="ALL">ALL</option></select></label><label style="flex:1;min-width:240px">${L(lang, "est.n.body")}<input name="body" required maxlength="2000"></label>
<button class="btn" type="submit">${L(lang, "est.n.add")}</button></form>`}
</div>
<dialog id="ed"><form id="edf" method="dialog"><h3 id="edt">${L(lang, "est.g.edit")}</h3><input type="hidden" name="id"><div class="grid2">
<label>${L(lang, "est.g.csi")}<input name="csi" required pattern="[0-9]{2} [0-9]{2} [0-9]{2}" placeholder="06 10 00"></label><label>${L(lang, "est.g.category")}<input name="category" maxlength="80"></label>
<label class="wide">${L(lang, "est.g.desc")}<input name="description" required maxlength="600"></label>
<label>${L(lang, "est.g.qty")}<input name="qty" type="number" step="any" min="0"></label><label>${L(lang, "est.g.unit")}<input name="unit" maxlength="12"></label>
<label>${L(lang, "est.g.rate")} ($)<input name="rate" type="number" step="0.01" min="0"></label>
<label>${L(lang, "est.g.basis")}<select name="basis">${BASES.map((b) => `<option value="${b}">${L(lang, `est.basis.${b}` as Key)}</option>`).join("")}</select></label>
<label>${L(lang, "est.g.source")}<select name="cost_source">${SOURCES.map((s) => `<option>${s}</option>`).join("")}</select></label>
<label>${L(lang, "est.g.conf")}<select name="confidence">${CONFIDENCES.map((c) => `<option value="${c}">${L(lang, `est.conf.${c}` as Key)}</option>`).join("")}</select></label>
<label>${L(lang, "est.g.plan")}<input name="plan_ref" maxlength="200"></label>
<label class="wide">${L(lang, "est.g.math")}<input name="takeoff_math" maxlength="2000"></label>
<label class="wide">${L(lang, "est.g.srcNote")}<input name="source_note" maxlength="600"></label>
<label class="wide">${L(lang, "est.g.note")}<input name="note" maxlength="1000"></label>
<div class="wide panel" style="margin:0"><b>${L(lang, "est.g.pick")}</b><div class="note">${L(lang, "est.tk.cbLead")}</div><div class="row"><input id="cbq" type="search" placeholder="${L(lang, "est.g.pickHint")}" style="flex:1"><button class="btn small" type="button" id="cbgo">${L(lang, "cb.go")}</button></div><div id="cbres"></div></div>
</div><div class="row" style="margin-top:12px"><button class="btn primary" value="save" id="edsave">${L(lang, "est.g.save")}</button><button class="btn" value="cancel" formnovalidate>${L(lang, "est.g.cancel")}</button>
<span style="flex:1"></span><button class="btn danger" type="button" id="edremove">${L(lang, "est.g.remove")}</button><button class="btn danger" type="button" id="eddelete">${L(lang, "est.g.delete")}</button></div></form></dialog>
<script type="application/json" id="est-data">${jsonData({ id: tk.id, reasonQ: t(lang, "est.g.reason"), lines: o.lines.map((l) => ({ id: l.id, line_id: l.line_id, csi: l.csi, category: l.category, description: l.description, qty: l.qty, unit: l.unit, rate_cents: l.rate_cents, basis: l.basis, cost_source: l.cost_source, confidence: l.confidence, plan_ref: l.plan_ref, takeoff_math: l.takeoff_math, source_note: l.source_note, note: l.note })) })}</script>`;
  const script = `<script nonce="${o.nonce}">(function(){${CLIENT_BASE}
var D = JSON.parse(document.getElementById("est-data").textContent), byId = {}; D.lines.forEach(function(l){ byId[l.id] = l; });
var find = document.getElementById("find"), pk = document.getElementById("pkgsel");
function filter(){ var q = find.value.trim().toLowerCase(), p = pk.value;
  document.querySelectorAll("#grid tbody[data-pkgbody]").forEach(function(tb){ var any = false, show = !p || tb.getAttribute("data-pkgbody") === p;
    tb.querySelectorAll("tr[data-line]").forEach(function(tr){ var on = show && (!q || tr.getAttribute("data-text").indexOf(q) >= 0); tr.hidden = !on; any = any || on; });
    tb.hidden = !any; }); }
find.addEventListener("input", filter); pk.addEventListener("change", filter);
var mk = document.getElementById("markups");
mk.addEventListener("submit", function(e){ e.preventDefault(); var b = formObj(mk); b.action = "takeoff_update"; b.id = D.id; post(b).then(done).catch(fail); });
var ed = document.getElementById("ed"), f = document.getElementById("edf");
function open(l){ f.reset(); f.id.value = l ? l.id : ""; ["csi","category","description","qty","unit","basis","cost_source","confidence","plan_ref","takeoff_math","source_note","note"].forEach(function(k){ if (l && l[k] != null) f[k].value = l[k]; });
  f.rate.value = l && l.rate_cents != null ? (l.rate_cents / 100).toFixed(2) : ""; document.getElementById("edremove").hidden = document.getElementById("eddelete").hidden = !l;
  document.getElementById("edt").textContent = l ? l.line_id : ${JSON.stringify(t(lang, "est.g.add"))}; document.getElementById("cbres").innerHTML = ""; ed.showModal(); }
document.querySelectorAll("[data-edit]").forEach(function(b){ b.addEventListener("click", function(){ open(byId[b.closest("tr").getAttribute("data-line")]); }); });
var add = document.getElementById("addline"); if (add) add.addEventListener("click", function(){ open(null); });
var pcb = document.getElementById("pricecb"); if (pcb) pcb.addEventListener("click", function(){ open(null); var q = document.getElementById("cbq"); q.scrollIntoView({block:"center"}); q.focus(); });
f.addEventListener("submit", function(e){ if (e.submitter && e.submitter.value !== "save") return; e.preventDefault(); if (!f.reportValidity()) return;
  var b = formObj(f); b.action = "line_save"; b.takeoff_id = D.id; post(b).then(function(){ ed.close(); done(); }).catch(fail); });
document.getElementById("eddelete").addEventListener("click", function(){ if (!confirm(WORDS.del)) return; post({action:"line_delete", id: f.id.value}).then(function(){ ed.close(); done(); }).catch(fail); });
document.getElementById("edremove").addEventListener("click", function(){ var r = prompt(D.reasonQ); if (!r) return; post({action:"line_remove", id: f.id.value, reason: r}).then(function(){ ed.close(); done(); }).catch(fail); });
document.querySelectorAll("[data-restore]").forEach(function(b){ b.addEventListener("click", function(){ post({action:"line_restore", id: b.closest("tr").getAttribute("data-line")}).then(done).catch(fail); }); });
document.querySelectorAll("[data-delnote]").forEach(function(b){ b.addEventListener("click", function(){ if (!confirm(WORDS.del)) return; post({action:"note_delete", id: b.closest("li").getAttribute("data-note")}).then(done).catch(fail); }); });
var an = document.getElementById("addnote"); if (an) an.addEventListener("submit", function(e){ e.preventDefault(); var b = formObj(an); b.action = "note_save"; b.takeoff_id = D.id; post(b).then(done).catch(fail); });
var esc = function(s){ return String(s == null ? "" : s).replace(/[&<>"']/g, function(c){ return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]; }); };
function search(){ var q = document.getElementById("cbq").value.trim(); if (!q) return; var box = document.getElementById("cbres"); box.textContent = "…";
  post({action:"costbook_search", q: q}).then(function(j){ var rs = j.items || []; box.innerHTML = rs.length ? '<table><tbody>' + rs.map(function(r, i){
    return '<tr><td>' + esc(r.name) + '<div class="faint">' + esc(r.source) + '</div></td><td>' + esc(r.unit) + '</td><td class="r">$' + Number(r.median).toFixed(2) + '<div class="faint">' + esc(r.n) + '</div></td><td><button class="btn small" type="button" data-use="' + i + '">${escHtml(t(lang, "est.g.use"))}</button></td></tr>'; }).join("") + '</tbody></table>' : ${JSON.stringify(escHtml(t(lang, "cb.none")))};
    box.querySelectorAll("[data-use]").forEach(function(b){ b.addEventListener("click", function(){ var r = rs[+b.getAttribute("data-use")];
      f.unit.value = r.unit; f.rate.value = Number(r.median).toFixed(2); f.source_note.value = r.source; f.cost_source.value = r.cost_source; if (!f.description.value) f.description.value = r.name; }); });
  }).catch(fail); }
document.getElementById("cbgo").addEventListener("click", search);
document.getElementById("cbq").addEventListener("keydown", function(e){ if (e.key === "Enter") { e.preventDefault(); search(); } });
})();</script>`;
  return shell(lang, `${tk.name} · ${t(lang, "est.meta")}`, o.wall, body, toast(lang) + script);
}

// ---------------------------------------------------------------- the cost book
export type CostbookView = {
  nonce: string; lang: Lang; wall: string; manager: boolean; money: boolean; tab: "review" | "settings"; pending: number;
  item: { rate: RateRow | null; item: { id: string; name: string; unit: string; div: string | null; category: string | null }; history: ObsRow[] } | null;
  queue: (ObsRow & { item_name?: string | null })[]; settings: Settings; divs: string[];
};
export const PAGE_SIZE = 50;
const fmtDate = (lang: Lang, d: string) => (d <= "2000-01-01" ? t(lang, "cb.undated") : d);
function trendCell(lang: Lang, r: Pick<RateRow, "median_12m" | "median_prev_12m">) {
  const p = trendPct(r.median_12m == null ? null : Number(r.median_12m), r.median_prev_12m == null ? null : Number(r.median_prev_12m));
  if (p == null) return `<span class="faint">${L(lang, "cb.trendNone")}</span>`;
  const s = `${Math.abs(p * 100).toFixed(1)}%`;
  return Math.abs(p) < 0.005 ? L(lang, "cb.trendFlat") : p > 0 ? `<span class="bad">▲ ${L(lang, "cb.trendUp", { p: s })}</span>` : `<span class="ok">▼ ${L(lang, "cb.trendDown", { p: s })}</span>`;
}
/** The change from the first year's median price to the latest year's (the artifact page's "price by year" graph). */
function sinceKpi(lang: Lang, hist: ObsRow[]) {
  const by = new Map<number, number[]>();
  for (const h of hist) if (h.observed_on > "2000-01-01" && h.unit_cost != null) { const y = Number(h.observed_on.slice(0, 4)); by.set(y, [...(by.get(y) ?? []), Number(h.unit_cost)]); }
  const ys = [...by.keys()].sort((a, b) => a - b);
  if (ys.length < 2) return "";
  const med = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
  const a = med(by.get(ys[0])!), b = med(by.get(ys[ys.length - 1])!);
  if (!(a > 0)) return "";
  const p = (b - a) / a, txt = `${p > 0 ? "+" : ""}${(p * 100).toFixed(0)}%`;
  return `<div class="kpi"><span class="faint">${L(lang, "cbx.since", { y: ys[0] })}</span><b class="${p > 0.005 ? "bad" : p < -0.005 ? "ok" : ""}">${escHtml(txt)}</b><span class="faint">${escHtml(money2(a))} → ${escHtml(money2(b))}</span></div>`;
}
/** Price over time as an SVG (dated prices only; undated legacy rates are listed but not charted). */
export function priceChart(lang: Lang, hist: ObsRow[]) {
  const pts = hist.filter((h) => h.observed_on > "2000-01-01" && h.unit_cost != null).map((h) => ({ x: Date.parse(h.observed_on), y: Number(h.unit_cost) })).sort((a, b) => a.x - b.x);
  if (pts.length < 2) return "";
  const W = 640, H = 180, P = 34, x0 = pts[0].x, x1 = pts[pts.length - 1].x || x0 + 1, ys = pts.map((p) => p.y), lo = Math.min(...ys), hi = Math.max(...ys);
  const sx = (x: number) => P + ((x - x0) / Math.max(1, x1 - x0)) * (W - 2 * P), sy = (y: number) => H - P + 10 - ((y - lo) / Math.max(1e-9, hi - lo || 1)) * (H - 2 * P);
  const path = pts.map((p, i) => `${i ? "L" : "M"}${sx(p.x).toFixed(1)},${sy(p.y).toFixed(1)}`).join("");
  return `<svg class="spark" viewBox="0 0 ${W} ${H}" role="img" aria-label="${L(lang, "cb.chart")}"><title>${L(lang, "cb.chart")}</title>
<line x1="${P}" y1="${H - P + 10}" x2="${W - P}" y2="${H - P + 10}" stroke="rgba(255,255,255,.25)"/><path d="${path}" fill="none" stroke="#6aa8ff" stroke-width="2"/>
${pts.map((p) => `<circle cx="${sx(p.x).toFixed(1)}" cy="${sy(p.y).toFixed(1)}" r="3" fill="#6aa8ff"/>`).join("")}
<text x="${P}" y="14" fill="rgba(255,255,255,.7)" font-size="11">${escHtml(money2(hi))}</text><text x="${P}" y="${H - 4}" fill="rgba(255,255,255,.7)" font-size="11">${escHtml(new Date(x0).toISOString().slice(0, 10))} · ${escHtml(money2(lo))}</text>
<text x="${W - P}" y="${H - 4}" fill="rgba(255,255,255,.7)" font-size="11" text-anchor="end">${escHtml(new Date(x1).toISOString().slice(0, 10))}</text></svg>`;
}
/** The Cost Book's tab bar: the artifact's five tabs (drawn by src/hub/costbook.ts) + Review and Defaults (drawn here). */
export const CB_TAB_CSS = `<style>
.cb-tabs{display:flex;flex-wrap:wrap;gap:6px;margin:0 0 4px}
.cb-tabs a{display:inline-flex;align-items:center;gap:6px;min-height:36px;padding:0 14px;border-radius:999px;background:rgba(14,14,16,.95);border:1px solid rgba(255,255,255,.22);
  color:#fff;text-decoration:none;font-weight:500;white-space:nowrap;transition:background-color 120ms ease,transform 120ms cubic-bezier(0.23,1,0.32,1)}
.cb-tabs a:active{transform:scale(.97)}.cb-tabs a[aria-current="page"]{background:#f2f2f4;color:#141416;border-color:#f2f2f4}
.cb-tabs .c{font:11px ui-monospace,"SFMono-Regular",Menlo,monospace;opacity:.7}
@media (max-width:640px){.cb-tabs a{min-height:44px;padding:0 13px}}
@media (prefers-reduced-motion:reduce){.cb-tabs a:active{transform:none}}
</style>`;
/** money = false (all staff without the money switch, 0036): no Labor, Sources & Tax or Defaults (estimator_settings). */
export function cbTabs(lang: Lang, current: string, pending: number, money = true) {
  const a = (k: string, href: string, label: string, n: string) =>
    `<a href="${href}" data-${["review", "settings"].includes(k) ? "page" : "tab"}="${k}"${current === k ? ' aria-current="page"' : ""}>${label}<span class="c">${n}</span></a>`;
  return `<nav class="cb-tabs" aria-label="${L(lang, "cb.title")}">${a("rates", "/hub/costbook#rates", L(lang, "cbx.t.rates"), "")}${money ? a("labor", "/hub/costbook#labor", L(lang, "cbx.t.labor"), "") : ""}${a("items", "/hub/costbook#items", L(lang, "cbx.t.items"), "")}${a("vendors", "/hub/costbook#vendors", L(lang, "cbx.t.vendors"), "")}${money ? a("sources", "/hub/costbook#sources", L(lang, "cbx.t.sources"), "") : ""}${a("review", "/hub/costbook?tab=review", L(lang, "cbx.t.review"), String(pending))}${money ? a("settings", "/hub/costbook?tab=settings", L(lang, "cb.tab.settings"), "") : ""}</nav>`;
}
export function costbookPage(v: CostbookView) {
  const { lang } = v;
  const tabs = cbTabs(lang, v.item ? "rates" : v.tab, v.pending, v.money);
  let main = "";
  if (v.item) {
    const it = v.item.item, r = v.item.rate;
    main = `<p style="margin-top:14px"><a href="/hub/costbook#rates">← ${L(lang, "cbx.t.rates")}</a></p><h2>${escHtml(it.name)} <span class="faint">· ${escHtml(it.unit)}${it.div ? ` · ${escHtml(it.div)} ${escHtml(divName(it.div))}` : ""}</span></h2>
${r ? `<div class="kpis"><div class="kpi"><span class="faint">${L(lang, "cb.lo")}</span><b>${money2(r.lo)}</b></div><div class="kpi"><span class="faint">${L(lang, "cb.med")}</span><b>${money2(r.median)}</b></div><div class="kpi"><span class="faint">${L(lang, "cb.hi")}</span><b>${money2(r.hi)}</b></div><div class="kpi"><span class="faint">${L(lang, "cb.latest")}</span><b>${money2(r.latest)}</b><span class="faint">${escHtml(fmtDate(lang, r.last_on))}</span></div><div class="kpi"><span class="faint">${L(lang, "cb.trend")}</span><b>${trendCell(lang, r)}</b></div>${sinceKpi(lang, v.item.history)}</div>` : ""}
${priceChart(lang, v.item.history)}
<h3 style="margin-top:14px">${L(lang, "cb.history")}</h3><div class="tw"><table><thead><tr><th>${L(lang, "cb.date")}</th><th>${L(lang, "cb.vendor")}</th><th>${L(lang, "cb.project")}</th><th>${L(lang, "cb.source")}</th><th class="r">${L(lang, "cb.qty")}</th><th class="r">${L(lang, "cb.price")}</th><th>${L(lang, "est.g.note")}</th></tr></thead><tbody>
${v.item.history.map((h) => `<tr><td class="nowrap">${escHtml(fmtDate(lang, h.observed_on))}</td><td>${escHtml(h.vendor ?? "")}${h.own_crew ? ` <span class="faint">(${L(lang, "cb.ownCrew")})</span>` : ""}</td><td>${escHtml(h.project_label ?? "")}</td><td>${escHtml(h.source_kind)}<div class="faint">${escHtml(h.source_ref)}</div></td><td class="r">${h.qty == null ? "" : escHtml(h.qty)}</td><td class="r">${money2(h.unit_cost)}</td><td>${escHtml(h.match_note ?? "")}</td></tr>`).join("")}</tbody></table></div>
${v.manager ? `<h3 style="margin-top:14px">${L(lang, "cb.addPrice")}</h3><p class="note">${L(lang, "cb.addPriceLead")}</p><form id="addprice" class="panel row"><input type="hidden" name="item" value="${escHtml(it.id)}">
<label>${L(lang, "cb.f.on")}<input name="on" type="date" required></label><label>${L(lang, "cb.f.vendor")}<input name="vendor" maxlength="200"></label><label>${L(lang, "cb.f.cost")}<input name="unit_cost" type="number" step="0.0001" min="0" required></label>
<label>${L(lang, "cb.f.qty")}<input name="qty" type="number" step="any" min="0"></label><label style="flex:1">${L(lang, "cb.f.note")}<input name="note" maxlength="500"></label><button class="btn primary" type="submit">${L(lang, "cb.f.add")}</button></form>` : ""}`;
  } else if (v.tab === "review") {
    main = `<p class="note">${L(lang, "cb.review.lead")}</p>${v.manager ? "" : `<p class="warn">${L(lang, "cb.review.only")}</p>`}
${v.queue.length ? `<div class="tw"><table><thead><tr><th>${L(lang, "cb.date")}</th><th>${L(lang, "cb.vendor")}</th><th>${L(lang, "cb.item")}</th><th>${L(lang, "cb.review.item")}</th><th class="r">${L(lang, "cb.qty")}</th><th>${L(lang, "cb.unit")}</th><th class="r">${L(lang, "cb.price")}</th><th></th></tr></thead><tbody>
${v.queue.map((q) => `<tr data-obs="${escHtml(q.id)}"><td class="nowrap">${escHtml(fmtDate(lang, q.observed_on))}</td><td>${escHtml(q.vendor ?? "")}<div class="faint">${escHtml(q.project_label ?? "")}</div></td><td>${escHtml(q.description)}<div class="faint">${escHtml(q.source_ref)}</div>${q.match_note ? `<div class="faint">${escHtml(q.match_note)}</div>` : ""}</td><td>${q.item_name ? escHtml(q.item_name) : `<span class="faint">${L(lang, "cb.review.newItem")}</span>`}</td><td class="r">${q.qty == null ? "" : escHtml(q.qty)}</td><td>${escHtml(q.unit ?? q.unit_raw ?? "")}</td><td class="r">${money2(q.unit_cost)}</td>
<td class="nowrap">${v.manager ? `<button class="btn small" data-accept${q.item_id ? "" : " disabled"}>${L(lang, "cb.review.accept")}</button> <button class="btn small danger" data-reject>${L(lang, "cb.review.reject")}</button>` : ""}</td></tr>`).join("")}</tbody></table></div>` : `<div class="panel muted">${L(lang, "cb.review.none")}</div>`}`;
  } else if (v.tab === "settings") {
    const st = v.settings, dis = v.manager ? "" : " disabled";
    main = `<h2>${L(lang, "cb.set.title")}</h2>${v.manager ? "" : `<p class="warn">${L(lang, "cb.set.only")}</p>`}<form id="settings" class="panel row">
<label>${L(lang, "cb.set.fee")}<input name="fee_pct" type="number" step="0.01" min="0" max="50" value="${st.fee_pct}"${dis}></label><label>${L(lang, "cb.set.cont")}<input name="contingency_pct" type="number" step="0.01" min="0" max="50" value="${st.contingency_pct}"${dis}></label>
<label>${L(lang, "cb.set.esc")}<input name="escalation_pct" type="number" step="0.01" min="0" max="25" value="${st.escalation_pct}"${dis}></label>
<label>${L(lang, "cb.set.bench")}<select name="benchmark_names"${dis}><option value="anonymous"${st.benchmark_names === "anonymous" ? " selected" : ""}>${L(lang, "cb.set.anon")}</option><option value="address"${st.benchmark_names === "address" ? " selected" : ""}>${L(lang, "cb.set.addr")}</option></select></label>
${v.manager ? `<button class="btn primary" type="submit">${L(lang, "cb.set.save")}</button>` : ""}</form>
${v.manager ? `<h2>${L(lang, "cb.newItem")}</h2><form id="newitem" class="panel row"><label style="flex:1;min-width:220px">${L(lang, "cb.f.name")}<input name="name" required maxlength="300"></label><label>${L(lang, "cb.unit")}<input name="unit" required maxlength="12" size="6"></label>
<label>${L(lang, "cb.f.div")}<input name="div" pattern="[0-9]{2}" size="4"></label><label>${L(lang, "cb.f.category")}<input name="category" maxlength="80"></label><button class="btn" type="submit">${L(lang, "cb.f.save")}</button></form>` : ""}`;
  }
  const body = `<div class="wrap"><h1>${L(lang, "cb.title")}</h1><p class="sub">${L(lang, "cb.lead")}</p>${tabs}${main}</div>`;
  const script = `<script nonce="${v.nonce}">(function(){${CLIENT_BASE}
function on(id, action){ var f = document.getElementById(id); if (f) f.addEventListener("submit", function(e){ e.preventDefault(); var b = formObj(f); b.action = action; post(b).then(done).catch(fail); }); }
on("addprice", "price_add"); on("newitem", "item_save"); on("settings", "settings_save");
document.querySelectorAll("[data-accept],[data-reject]").forEach(function(b){ b.addEventListener("click", function(){
  post({action:"obs_decide", id: b.closest("tr").getAttribute("data-obs"), accept: b.hasAttribute("data-accept")}).then(done).catch(fail); }); });
})();</script>`;
  return shell(lang, t(lang, "cb.title"), v.wall, CB_TAB_CSS + body, toast(lang) + script);
}
