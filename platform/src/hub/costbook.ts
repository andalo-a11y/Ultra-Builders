// The Cost Book page (/hub/costbook) laid out like the "Ultra Builders Master Cost Book" artifact (owner 2026-12-09:
// "see how I want that exact artifact imported into that page, just like we did the unpaid bills artifact"; the
// artifact is 5fcade3c-be00-49a1-beec-7c40ebc1360d, read-only). Same parts, in the app's design (dark 95% boxes,
// MOTION.md timings):
//   - title + search box ("/" jumps to it), the six-number strip, the lede line and the footer (repeated draw lines
//     counted once, no worker names or invoice numbers);
//   - the CSI division rail on the left whose counts follow the open tab (a dropdown on phones);
//   - the five tabs: Unit Rates (pricing filter, "seen at least", low / median / high, the spread bar, latest),
//     Labor & Equipment (crew / equipment), Line Items (source and document filters, notes), Vendors (billed, projects,
//     active dates), Sources & Tax (draw packages read with repeats and pages to review; sales tax charged);
//   - sortable columns (tap a heading; a Sort menu on phones) and 60 rows a page.
// Speed step 1 (owner OK 2026-12-09): the page no longer receives the whole book (~4.9 MB for the live book). The server
// searches, filters, sorts and pages Unit Rates, Line Items and Vendors (src/lib/estimator/book-query.ts, the same
// rules this script used) and sends one page of 60 rows at a time (/hub/costbook/rows); Labor & Equipment and Sources &
// Tax (small, from the estimate settings) are still drawn here from the page's own data.
// Added for the app: each rate's price by year as a small graph with the change since the first year, the 12-month
// trend, a "Show" filter (prices going up / down, the same item in other units = duplicates to clean up, units to
// check), rows that open the item's price history (/hub/costbook?item=), and the Review queue and Defaults tabs.
// Phones (390 px): every table row becomes two lines (name + median, then the details), no sideways scrolling, 44 px
// taps. Data: src/lib/estimator/book.ts (the person's own session; money people only, checked by the route).
import { t, tn, type Lang } from "@/lib/i18n";
import en, { type Key } from "@/lib/i18n/en";
import { DIVISIONS } from "@/lib/estimator/model";
import type { Book } from "@/lib/estimator/book";
import { bookCounts, type QueryResult } from "@/lib/estimator/book-query";
import { escHtml, jsonData, shell, cbTabs, CB_TAB_CSS } from "@/hub/estimator";

export const CB_TABS = ["rates", "labor", "items", "vendors", "sources"] as const;
export type CbTab = (typeof CB_TABS)[number];
/** Tabs for staff without the money switch (0036): Labor & Equipment and Sources & Tax come from estimator_settings. */
export const CB_STAFF_TABS: readonly CbTab[] = ["rates", "items", "vendors"];
export type CostbookBookView = {
  nonce: string; lang: Lang; wall: string; company: string; tab: CbTab; pending: number; money: boolean;
  book: Book | null; labor: Record<string, unknown>[]; taxes: Record<string, unknown>[]; sources: Record<string, unknown>[]; failed?: boolean;
  // the first page of rows for the tab asked for (Unit Rates when that tab is drawn here); the script asks for the others
  first: QueryResult | null;
};

// words the page script uses (client side): every cbx.* plus a few shared cost-book words
const CLIENT_KEYS = ["cb.lo", "cb.med", "cb.hi", "cb.latest", "cb.item", "cb.unit", "cb.date", "cb.vendor", "cb.qty", "cb.price", "cb.undated", "cb.ownCrew",
  "cb.prev", "cb.next", "cb.trendUp", "cb.trendDown", "cb.trendFlat"] as const;

const CSS = `<style>
/* same values as the motion tokens in src/app/globals.css (docs/design/MOTION.md) */
:root{--ease-out:cubic-bezier(0.23,1,0.32,1);--dur-press:120ms;--dur-pop:180ms;--mono:ui-monospace,"SFMono-Regular",Menlo,monospace}
.cb{max-width:1480px}
.cb-mast{display:flex;flex-wrap:wrap;align-items:center;gap:10px 20px;margin-bottom:4px}
.cb-brand{display:flex;align-items:baseline;gap:12px;min-width:0}.cb-brand h1{margin:0;font-size:22px;letter-spacing:.01em}
.cb-brand span{color:var(--faint);font-size:12px;letter-spacing:.06em;text-transform:uppercase}
.cb-search{flex:1 1 280px;display:flex;align-items:center;gap:8px;min-width:0;padding:0 14px;height:42px;border-radius:999px;background:rgba(0,0,0,.25);border:1px solid rgba(255,255,255,.18)}
.cb-search input{flex:1;min-width:0;border:0;background:transparent;padding:0;height:40px;font-size:15px}.cb-search input:focus-visible{outline:none}
.cb-search:focus-within{outline:2px solid var(--link);outline-offset:2px}
.cb-search kbd{font:11px var(--mono);color:var(--faint);border:1px solid var(--rule);border-radius:4px;padding:0 5px}
.cb-strip{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:1px;background:var(--rule);border:1px solid var(--rule);border-radius:16px;overflow:hidden;margin:16px 0 12px}
.cb-strip div{background:rgba(24,23,25,.95);padding:12px 14px}.cb-strip b{display:block;font-size:22px;font-weight:600;font-variant-numeric:tabular-nums}
.cb-strip small{color:var(--muted);font-size:11px;letter-spacing:.05em;text-transform:uppercase}
.cb-lede{color:var(--muted);max-width:90ch;margin:0 0 14px}
.cb-body{display:grid;grid-template-columns:236px minmax(0,1fr);gap:18px;align-items:start}
.cb-rail{position:sticky;top:12px;max-height:calc(100vh - 24px);overflow:auto;border:1px solid var(--rule);border-radius:16px;background:rgba(14,14,16,.95)}
.cb-rail h2{margin:0;padding:12px 14px 8px;font-size:11px;letter-spacing:.08em;text-transform:uppercase;color:var(--muted);font-weight:600}
.cb-rail button{display:grid;grid-template-columns:30px 1fr auto;gap:8px;width:100%;text-align:left;align-items:baseline;padding:8px 14px;border:0;border-top:1px solid var(--rule);
  background:transparent;color:var(--fg);font:inherit;cursor:pointer;transition:background-color var(--dur-press) ease}
.cb-rail .code,.cb-rail .ct{font:12px var(--mono);color:var(--faint)}
.cb-rail button[aria-pressed="true"]{background:rgba(106,168,255,.16);box-shadow:inset 3px 0 0 var(--link)}.cb-rail button[aria-pressed="true"] .code{color:var(--link)}
@media (hover:hover) and (pointer:fine){.cb-rail button:hover{background:rgba(255,255,255,.07)}.cb-tbl tbody tr:hover{background:rgba(255,255,255,.05)}}
.cb-toolbar.cb-divsel{display:none}
.cb-toolbar{display:flex;flex-wrap:wrap;gap:8px 16px;align-items:center;padding:12px 0}
.cb-toolbar label{display:inline-flex;gap:6px;align-items:center;color:var(--muted);font-size:13px}.cb-toolbar select{height:36px;border-radius:999px}
.cb-toolbar .count{margin-left:auto;color:var(--muted);font-size:12.5px}
.cb-sortsel{display:none!important}
.cb-note{font-size:12.5px;color:var(--muted);background:var(--band);border-radius:12px;padding:8px 12px;margin:0 0 10px;max-width:110ch}
.cb-tbl{overflow-x:auto;border:1px solid var(--rule);border-radius:16px;background:rgba(14,14,16,.6)}
.cb-tbl table{font-size:13px}.cb-tbl th{background:#232123;font-size:11px;letter-spacing:.06em;text-transform:uppercase;cursor:pointer;user-select:none}
.cb-tbl th[data-sort]:focus-visible{outline:2px solid var(--link);outline-offset:-2px}
.cb-tbl th[aria-sort="ascending"]::after{content:" ▲";color:var(--link)}.cb-tbl th[aria-sort="descending"]::after{content:" ▼";color:var(--link)}
.cb-tbl th.n,.cb-tbl td.n{text-align:right;white-space:nowrap}.cb-tbl tbody tr:last-child td{border-bottom:0}
.cb-tbl td .sub{display:block;color:var(--faint);font-size:11.5px;margin-top:2px}.cb-tbl td.item{min-width:240px;max-width:520px}
.cb-tbl td.item a{color:var(--fg);text-decoration:none}.cb-tbl td.item a:hover{text-decoration:underline}
.cb-tbl .div{font:12px var(--mono);color:var(--faint)}.cb-tbl td.num{font-family:var(--mono)}
.cb-tbl .m2,.cb-tbl .pu{display:none}
.pill{display:inline-block;font-size:10.5px;letter-spacing:.04em;text-transform:uppercase;padding:1px 7px;border-radius:999px;background:rgba(255,255,255,.1);color:var(--muted);white-space:nowrap;font-weight:600;vertical-align:1px}
.pill.q{background:rgba(255,201,92,.16);color:var(--amber)}.pill.l{background:rgba(155,140,255,.18);color:#b9adff}.pill.c{background:rgba(255,125,125,.16);color:var(--red)}
.pill.inv{background:rgba(94,230,154,.14);color:var(--green)}.pill.d{background:rgba(106,168,255,.16);color:#a9cbff}.pill.r{background:rgba(255,125,125,.2);color:var(--red)}
.neg{color:var(--red)}.up{color:var(--red)}.down{color:var(--green)}
.rng{position:relative;width:120px;height:14px}.rng::before{content:"";position:absolute;left:0;right:0;top:7px;height:1px;background:var(--rule)}
.rng i{position:absolute;top:6px;height:3px;background:rgba(106,168,255,.35);border-radius:2px}.rng b{position:absolute;top:2px;width:2px;height:11px;background:var(--link);border-radius:1px}
.spk{display:inline-flex;align-items:center;gap:6px;white-space:nowrap}.spk svg{width:64px;height:18px;overflow:visible}
details.notes summary{cursor:pointer;color:var(--link);font-size:12px}
.cb-pager{display:flex;gap:8px;align-items:center;justify-content:flex-end;padding:12px 0;color:var(--muted);font-size:12.5px}
.cb-pager button{min-height:36px}
.cb-empty{padding:40px 16px;text-align:center;color:var(--muted)}.cb-empty p{margin:0 auto 14px;max-width:52ch;color:var(--fg)}.cb-empty p:only-child{margin-bottom:0}
.cb-two{display:grid;grid-template-columns:minmax(0,1.4fr) minmax(0,1fr);gap:18px}.cb-two h3{margin:8px 0}
.cb-foot{color:var(--faint);font-size:12px;margin-top:18px}
.btn{transition:transform var(--dur-press) var(--ease-out),border-color var(--dur-press) ease}.btn:active{transform:scale(.97)}
.cb-strip.s4{grid-template-columns:repeat(4,minmax(0,1fr))}
@media (max-width:1100px){.cb-strip{grid-template-columns:repeat(3,minmax(0,1fr))}.cb-strip.s4{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media (max-width:900px){.cb-body{grid-template-columns:minmax(0,1fr)}.cb-rail{display:none}.cb-toolbar.cb-divsel{display:flex}.cb-two{grid-template-columns:minmax(0,1fr)}}
/* phones: two-line rows, nothing wider than the screen, 44 px taps */
@media (max-width:640px){
  .wrap.cb{margin:10px auto;padding:16px 12px;border-radius:20px}
  .cb-brand span{display:none}.cb-search{flex-basis:100%;height:44px}
  .cb-strip{grid-template-columns:repeat(2,minmax(0,1fr))}.cb-strip b{font-size:18px}
  .cb-toolbar{gap:8px}.cb-toolbar label{width:100%;justify-content:space-between}.cb-toolbar select{min-height:44px;flex:1;max-width:66%}
  .cb-toolbar .count{margin-left:0;width:100%}.cb-sortsel{display:flex!important}
  .cb-pager button{min-height:44px;min-width:88px}
  .cb-tbl{overflow:visible;border-radius:14px}.cb-tbl table,.cb-tbl tbody{display:block;width:100%}.cb-tbl thead{display:none}
  .cb-tbl tr{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:3px 10px;padding:10px 12px;border-bottom:1px solid var(--rule);min-height:44px;position:relative}
  .cb-tbl tbody tr:last-child{border-bottom:0}.cb-tbl td{display:none;padding:0;border:0;min-width:0}
  .cb-tbl td.c-name{display:block;grid-column:1;grid-row:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:none;min-width:0}
  .cb-tbl td.c-name .sub,.cb-tbl td.c-name details{display:none}
  .cb-tbl td.c-main{display:block;grid-column:2;grid-row:1;text-align:right}.cb-tbl .pu{display:inline;color:var(--faint);font-size:11.5px;font-weight:400}
  .cb-tbl td.m2{display:block;grid-column:1/-1;grid-row:2;color:var(--muted);font-size:12px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .cb-tbl td.c-name a::after{content:"";position:absolute;inset:0}
  .cb-tbl td.c-name .pill{display:none}
}
@media (prefers-reduced-motion:reduce){.btn,.cb-tabs a{transition:background-color var(--dur-press) ease}.btn:active,.cb-tabs a:active{transform:none}}
</style>`;

// Nothing imported yet (design clean-up 2026-12-09): one sentence and the one next step. Prices read from invoices wait in
// the review queue, which everyone with money opens (only office and admin accept); staff without money never get here.
function emptyBook(lang: Lang, pending: number, money: boolean) {
  const n = Math.max(0, Math.floor(pending));
  const say = escHtml(n ? tn(lang, "cbx.emptyPending", n) : t(lang, "cbx.empty"));
  return `<div class="panel cb-empty"><p>${say}</p>${money ? `<a class="btn primary" href="/hub/costbook?tab=review">${escHtml(t(lang, "cbx.emptyGo"))}</a>` : ""}</div>`;
}

/** The whole page: the server puts the book in as JSON; the script draws the tabs like the artifact does. */
export function costbookBookPage(v: CostbookBookView) {
  const { lang } = v;
  const words: Record<string, string> = {};
  for (const k of [...(Object.keys(en) as Key[]).filter((k) => k.startsWith("cbx.")), ...CLIENT_KEYS] as Key[]) words[k] = t(lang, k);
  const divs: Record<string, string> = { ...DIVISIONS };
  const tabs = cbTabs(lang, v.tab, v.pending, v.money);
  const body = !v.book ? `<div class="wrap cb"><div class="cb-brand"><h1>${escHtml(t(lang, "cb.title"))}</h1></div>${tabs}${v.failed ? `<div class="panel cb-empty">${escHtml(t(lang, "cbx.failed"))}</div>` : emptyBook(lang, v.pending, v.money)}</div>`
    : `<div class="wrap cb">
<header class="cb-mast"><div class="cb-brand"><h1>${escHtml(t(lang, "cb.title"))}</h1><span>${escHtml(v.company)}</span></div>
<label class="cb-search" for="cbq"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
<input id="cbq" type="search" placeholder="${escHtml(t(lang, "cbx.search"))}" aria-label="${escHtml(t(lang, "cb.search"))}" autocomplete="off"><kbd aria-hidden="true">/</kbd></label></header>
<section class="cb-strip" id="cb-strip" aria-label="${escHtml(t(lang, "cb.title"))}"></section>
<p class="cb-lede" id="cb-lede"></p>
${tabs}
<div class="cb-body"><nav class="cb-rail" id="cb-rail" aria-label="${escHtml(t(lang, "cbx.rail"))}"></nav>
<section style="min-width:0"><div class="cb-toolbar cb-divsel"><label for="cb-div">${escHtml(t(lang, "cbx.rail"))}<select id="cb-div"></select></label></div><div id="cb-panel"></div></section></div>
<p class="cb-foot" id="cb-foot"></p></div>
<script type="application/json" id="cb-data">${jsonData({ meta: v.book.meta, counts: bookCounts(v.book), first: v.first, labor: v.labor, taxes: v.taxes, sources: v.sources, divs, words, tab: v.tab, lang, tabs: v.money ? CB_TABS : CB_STAFF_TABS })}</script>`;
  const script = v.book ? `<script nonce="${v.nonce}">${CLIENT}</script>` : "";
  return shell(lang, t(lang, "cb.title"), v.wall, CSS + CB_TAB_CSS + body, script);
}

// the page script (mirrors the artifact's own script; data from #cb-data, words in the page's language)
const CLIENT = `(function(){
"use strict";
var X = JSON.parse(document.getElementById("cb-data").textContent), W = X.words, M = X.meta, CNT = X.counts, R = X.first, DIVS = X.divs;
var $ = function(s){ return document.querySelector(s); };
var w = function(k, v){ var s = W[k] || k; if (v) for (var n in v) s = s.split("{" + n + "}").join(v[n]); return s; };
var esc = function(s){ return String(s == null ? "" : s).replace(/[&<>"']/g, function(c){ return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]; }); };
var LOC = X.lang === "es" ? "es-US" : "en-US";
var money = function(v, dp){ if (v == null || v === "") return ""; v = Number(v); return (v < 0 ? "\\u2212" : "") + "$" + Math.abs(v).toLocaleString("en-US", {minimumFractionDigits: dp == null ? 2 : dp, maximumFractionDigits: dp == null ? (Math.abs(v) < 10 ? 4 : 2) : dp}); };
var qty = function(v){ return v == null ? "" : (+v).toLocaleString("en-US", {maximumFractionDigits: 2}); };
var pct = function(v){ return v == null ? "" : (v * 100).toFixed(2).replace(/\\.?0+$/, "") + "%"; };
var mon = function(s){ if (!s) return ""; var d = new Date(s + "T12:00:00"); return isNaN(d) ? s : d.toLocaleDateString(LOC, {month: "short", year: "numeric"}); };
var day = function(s){ if (!s) return w("cb.undated"); var d = new Date(s + "T12:00:00"); return isNaN(d) ? s : d.toLocaleDateString(LOC, {month: "short", day: "numeric", year: "numeric"}); };
var num = function(n){ return Number(n || 0).toLocaleString("en-US"); };
var itemUrl = function(id){ return "/hub/costbook?item=" + encodeURIComponent(id); };

// Unit Rates, Line Items and Vendors come a page at a time from the server (R: the page of rows on screen, with its
// division counts); Labor & Equipment is small and filtered here
var SERVER = {rates: 1, items: 1, vendors: 1};
var LAB = (X.labor || []).map(function(r){ var o = {}; for (var k in r) o[k] = r[k]; o.p = Array.isArray(r.p) ? r.p : []; o.s = [r.r, r.v, r.c].concat(o.p).join(" ").toLowerCase(); return o; });

var TABS = X.tabs || ["rates", "labor", "items", "vendors", "sources"];
var st = {tab: X.tab, div: "all", q: "", page: 0, sort: {}, f: {quotes: "all", minObs: "1", show: "all", kind: "labor", src: "all", doc: "all"}};
var h = (location.hash || "").slice(1); if (TABS.indexOf(h) >= 0) st.tab = h;
function qstr(){
  var s = st.sort[st.tab], f = st.f, e = encodeURIComponent;
  return "tab=" + st.tab + "&div=" + e(st.div) + "&q=" + e(st.q) + "&page=" + st.page + "&sort=" + (s ? s.k + ":" + s.dir : "") +
    "&fq=" + e(f.quotes) + "&fo=" + e(f.minObs) + "&fw=" + e(f.show) + "&fs=" + e(f.src) + "&fd=" + e(f.doc);
}
if (R) { var t0 = st.tab; st.tab = R.tab; R.qs = qstr(); st.tab = t0; }
var asked = null, failedQ = null;
function load(qs){
  if (asked === qs) return;
  asked = qs; $("#cb-panel").setAttribute("aria-busy", "true");
  fetch("/hub/costbook/rows?" + qs, {credentials: "same-origin", cache: "no-store"})
    .then(function(r){ if (!r.ok || (r.redirected && /\\/login/.test(r.url))) throw new Error(String(r.status)); return r.json(); })
    .then(function(j){ if (asked !== qs) return; j.qs = qs; R = j; st.page = j.page; R.qs = qstr(); asked = null; failedQ = null; $("#cb-panel").removeAttribute("aria-busy"); render(); },
      function(){ if (asked !== qs) return; asked = null; failedQ = qs; $("#cb-panel").removeAttribute("aria-busy"); render(); });
}

// strip, lede, footer
// labor, PDFs and duplicate counts come from the estimate settings: money people only (they're not in a staff book)
var FULL = TABS.indexOf("sources") >= 0;
$("#cb-strip").innerHTML = [[num(M.rows), w("cbx.s.rows")], [num(M.rates), w("cbx.s.rates")], FULL && [num(M.labor), w("cbx.s.labor")], [num(M.vendors), w("cbx.s.vendors")],
  [num(M.projects), w("cbx.s.projects")], FULL && [num(M.pdfs), w("cbx.s.pdfs")]].filter(Boolean).map(function(x){ return "<div><b>" + x[0] + "</b><small>" + esc(x[1]) + "</small></div>"; }).join("");
if (!FULL) $("#cb-strip").classList.add("s4");
$("#cb-lede").textContent = w("cbx.lede", {first: mon(M.first), last: mon(M.last), legacy: num(M.legacy)});
$("#cb-foot").textContent = ((FULL ? w("cbx.foot", {dups: num(M.dups)}) : "") + (M.review ? " " + w("cbx.footReview", {n: num(M.review)}) : "")).trim();

function divCounts(){
  if (SERVER[st.tab]) return R && R.tab === st.tab ? [R.divs, R.all] : [{}, CNT[st.tab] || 0];
  var c = {}, all = 0; (st.tab === "labor" ? LAB : []).forEach(function(r){ if (r.d) c[r.d] = (c[r.d] || 0) + 1; all++; }); return [c, all];
}
function drawRail(){
  var x = divCounts(), c = x[0], keys = Object.keys(c).sort();
  var btn = function(code, name, n){ return '<button type="button" data-div="' + esc(code) + '" aria-pressed="' + (st.div === code) + '"><span class="code">' + (code === "all" ? "\\u2014" : esc(code)) + '</span><span class="nm">' + esc(name) + '</span><span class="ct">' + num(n) + '</span></button>'; };
  $("#cb-rail").innerHTML = "<h2>" + esc(w("cbx.rail")) + "</h2>" + btn("all", w("cbx.allDivs"), x[1]) + keys.map(function(k){ return btn(k, DIVS[k] || ("Division " + k), c[k]); }).join("");
  $("#cb-div").innerHTML = '<option value="all">' + esc(w("cbx.allDivs")) + " (" + num(x[1]) + ")</option>" + keys.map(function(k){ return '<option value="' + esc(k) + '"' + (st.div === k ? " selected" : "") + ">" + esc(k + " \\u00b7 " + (DIVS[k] || "") + " (" + num(c[k]) + ")") + "</option>"; }).join("");
}
function drawTabs(){
  var counts = {rates: CNT.rates, labor: LAB.length, items: CNT.items, vendors: CNT.vendors, sources: (X.sources || []).length};
  document.querySelectorAll(".cb-tabs a[data-tab]").forEach(function(a){ var k = a.getAttribute("data-tab");
    if (k === st.tab) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
    var c = a.querySelector(".c"); if (c && counts[k] != null) c.textContent = num(counts[k]); });
}
var matchQ = function(r){ return !st.q || st.q.split(/\\s+/).every(function(t){ return r.s.indexOf(t) >= 0; }); };
var matchD = function(r){ return st.div === "all" || r.d === st.div; };
function sortRows(rows, key, defKey, defDir){
  var s = st.sort[key] || {k: defKey, dir: defDir}, dir = s.dir === "asc" ? 1 : -1;
  return rows.slice().sort(function(a, b){ var x = a[s.k], y = b[s.k]; if (x == null || x === "") return 1; if (y == null || y === "") return -1; if (typeof x === "string") return x.localeCompare(y) * dir; return (x - y) * dir; });
}
var COLS = {};   // per tab: [key, label] for the phone Sort menu
function th(tab, k, label, cls, defKey, defDir){
  var s = st.sort[tab] || {k: defKey, dir: defDir};
  (COLS[tab] = COLS[tab] || []).push([k, label]);
  return '<th scope="col" class="' + (cls || "") + '" data-sort="' + k + '" aria-sort="' + (s.k === k ? (s.dir === "asc" ? "ascending" : "descending") : "none") + '" tabindex="0">' + esc(label) + "</th>";
}
function sortSel(tab, defKey, defDir){
  var s = st.sort[tab] || {k: defKey, dir: defDir}, cols = COLS[tab] || [];
  return '<label class="cb-sortsel" for="fsort">' + esc(w("cbx.f.sort")) + '<select id="fsort">' + cols.map(function(c){
    return ["desc", "asc"].map(function(d){ var v = c[0] + ":" + d; return '<option value="' + v + '"' + (s.k === c[0] && s.dir === d ? " selected" : "") + ">" + esc(c[1]) + (d === "desc" ? " \\u2193" : " \\u2191") + "</option>"; }).join("");
  }).join("") + "</select></label>";
}
var PAGE = 60;
function pager(total){
  var pages = SERVER[st.tab] ? R.pages : Math.max(1, Math.ceil(total / PAGE)); if (st.page >= pages) st.page = pages - 1;
  if (pages <= 1) return "";
  return '<div class="cb-pager"><span>' + esc(w("cbx.page", {p: st.page + 1, n: pages})) + '</span><button class="btn" type="button" data-pg="-1"' + (st.page === 0 ? " disabled" : "") + ">" + esc(w("cb.prev")) + '</button><button class="btn" type="button" data-pg="1"' + (st.page >= pages - 1 ? " disabled" : "") + ">" + esc(w("cb.next")) + "</button></div>";
}
function sel(id, label, opts, val){ return '<label for="' + id + '">' + esc(label) + '<select id="' + id + '">' + opts.map(function(o){ return '<option value="' + esc(o[0]) + '"' + (o[0] === val ? " selected" : "") + ">" + esc(o[1]) + "</option>"; }).join("") + "</select></label>"; }
function rangeBar(lo, md, hi){
  if (!(hi > 0)) return "";
  var L = Math.max(0, lo / hi * 100), Md = md / hi * 100;
  return '<div class="rng" title="' + esc(money(lo) + " \\u2013 " + money(hi) + ", " + w("cb.med") + " " + money(md)) + '"><i style="left:' + L.toFixed(1) + "%;width:" + (100 - L).toFixed(1) + '%"></i><b style="left:calc(' + Md.toFixed(1) + '% - 1px)"></b></div>';
}
function trend(p){ if (p == null) return '<span class="faint">\\u2014</span>'; var s = Math.abs(p * 100).toFixed(1) + "%";
  return Math.abs(p) < 0.005 ? esc(w("cb.trendFlat")) : p > 0 ? '<span class="up">\\u25b2 ' + esc(w("cb.trendUp", {p: s})) + "</span>" : '<span class="down">\\u25bc ' + esc(w("cb.trendDown", {p: s})) + "</span>"; }
// price by year: a small line, red when it went up, green when down, with the change since the first year
function spark(r){
  if (!r.y || r.y.length < 2) return '<span class="faint">\\u2014</span>';
  var ys = r.y.map(function(p){ return p[1]; }), lo = Math.min.apply(null, ys), hi = Math.max.apply(null, ys), n = r.y.length;
  var pts = r.y.map(function(p, i){ return (i / (n - 1) * 64).toFixed(1) + "," + (16 - (hi > lo ? (p[1] - lo) / (hi - lo) * 14 : 7)).toFixed(1); }).join(" ");
  var cls = r.up > 0.005 ? "up" : r.up < -0.005 ? "down" : "faint";
  var tip = r.y.map(function(p){ return p[0] + ": " + money(p[1]); }).join(" \\u00b7 ");
  return '<span class="spk ' + cls + '" title="' + esc(tip) + '"><svg viewBox="0 0 64 18" aria-hidden="true"><polyline points="' + pts + '" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"/></svg>' +
    (r.up == null ? "" : (r.up > 0 ? "+" : "") + (r.up * 100).toFixed(0) + "% <span class=\\"faint\\">" + esc(w("cbx.since", {y: r.y[0][0]})) + "</span>") + "</span>";
}
var KIND_PILL = {invoice: "inv", quote: "q", budget: "q", credit: "c", legacy: "l"};
var kindPill = function(k){ return '<span class="pill ' + (KIND_PILL[k] || "") + '">' + esc(w("cbx.k." + k)) + "</span>"; };

// ---- the tabs (same columns, filters and notes as the artifact)
function rates(){
  var f = st.f, rows = R.rows, total = R.total;
  COLS.rates = [];
  var head = th("rates", "d", w("cbx.c.div"), "", "n", "desc") + th("rates", "i", w("cb.item"), "", "n", "desc") + th("rates", "u", w("cb.unit"), "", "n", "desc") + th("rates", "n", w("cbx.c.obs"), "n", "n", "desc") +
    th("rates", "lo", w("cb.lo"), "n", "n", "desc") + th("rates", "md", w("cb.med"), "n", "n", "desc") + th("rates", "hi", w("cb.hi"), "n", "n", "desc") + '<th scope="col">' + esc(w("cbx.c.spread")) + "</th>" +
    th("rates", "la", w("cb.latest"), "n", "n", "desc") + th("rates", "tr", w("cbx.c.trend"), "", "n", "desc") + th("rates", "up", w("cbx.c.byYear"), "", "n", "desc");
  var body = rows.map(function(r){
    var vs = r.vs;
    var pills = (r.q ? ' <span class="pill q">' + esc(w("cbx.p.quoteOnly")) + "</span>" : "") + (r.rv ? ' <span class="pill r">' + esc(w("cbx.p.check")) + "</span>" : "") + (r.dup ? ' <span class="pill d">' + esc(w("cbx.p.alsoIn", {n: r.dup})) + "</span>" : "");
    return "<tr>" + '<td class="div c-x">' + esc(r.d) + "</td>" +
      '<td class="item c-name"><a href="' + itemUrl(r.id) + '" title="' + esc(w("cbx.open")) + '">' + esc(r.i) + "</a>" + pills + '<span class="sub">' + esc(r.c) + (vs ? " \\u00b7 " + esc(vs) : "") + "</span></td>" +
      '<td class="c-x">' + esc(r.u) + '</td><td class="n c-x">' + num(r.n) + '</td><td class="n num c-x">' + money(r.lo) + '</td><td class="n num c-main"><b>' + money(r.md) + '</b><span class="pu"> /' + esc(r.u) + "</span></td>" +
      '<td class="n num c-x">' + money(r.hi) + '</td><td class="c-x">' + rangeBar(r.lo, r.md, r.hi) + '</td><td class="n num c-x">' + money(r.la) + '<span class="sub">' + esc(mon(r.dt)) + "</span></td>" +
      '<td class="c-x">' + trend(r.tr) + '</td><td class="c-x">' + spark(r) + "</td>" +
      '<td class="m2">' + esc(r.n + "\\u00d7 \\u00b7 " + money(r.lo) + "\\u2013" + money(r.hi)) + (r.tr != null && Math.abs(r.tr) >= 0.005 ? " \\u00b7 " + trend(r.tr) : "") + (r.rv ? " \\u00b7 " + esc(w("cbx.p.check")) : "") + (r.dup ? " \\u00b7 " + esc(w("cbx.p.alsoIn", {n: r.dup})) : "") + "</td></tr>";
  }).join("");
  return '<div class="cb-toolbar">' + sel("fq", w("cbx.f.pricing"), [["all", w("cbx.f.allPricing")], ["inv", w("cbx.f.invOnly")]], f.quotes) +
    sel("fo", w("cbx.f.seen"), [["1", "1\\u00d7"], ["2", "2\\u00d7"], ["3", "3\\u00d7"], ["5", "5\\u00d7"]], f.minObs) +
    sel("fw", w("cbx.f.show"), [["all", w("cbx.f.all")], ["up", w("cbx.f.rising")], ["down", w("cbx.f.falling")], ["dups", w("cbx.f.dups")], ["review", w("cbx.f.review")]], f.show) +
    sortSel("rates", "n", "desc") + '<span class="count">' + esc(w("cbx.n.rates", {n: num(total)})) + "</span></div>" +
    '<p class="cb-note">' + esc(w("cbx.note.rates")) + "</p>" +
    (rows.length ? '<div class="cb-tbl"><table class="t-rates"><thead><tr>' + head + "</tr></thead><tbody>" + body + "</tbody></table></div>" + pager(total) : '<div class="cb-empty">' + esc(w("cbx.none.rates")) + "</div>");
}
function labor(){
  var f = st.f;
  var rows = LAB.filter(function(r){ return matchD(r) && matchQ(r) && (f.kind === "all" || (f.kind === "equip") === !!r.eq); });
  COLS.labor = [];
  var head = th("labor", "d", w("cbx.c.div"), "", "h", "desc") + th("labor", "r", w("cbx.c.role"), "", "h", "desc") + th("labor", "v", w("cbx.c.crew"), "", "h", "desc") + th("labor", "n", w("cbx.c.obs"), "n", "h", "desc") +
    th("labor", "h", w("cbx.c.hours"), "n", "h", "desc") + th("labor", "lo", w("cb.lo"), "n", "h", "desc") + th("labor", "md", w("cb.med"), "n", "h", "desc") + th("labor", "hi", w("cb.hi"), "n", "h", "desc") + '<th scope="col">' + esc(w("cbx.c.projects")) + "</th>";
  rows = sortRows(rows, "labor", "h", "desc");
  var body = rows.slice(st.page * PAGE, (st.page + 1) * PAGE).map(function(r){
    return '<tr><td class="div c-x">' + esc(r.d) + '</td><td class="item c-name">' + esc(r.r) + '<span class="sub">' + esc(r.c) + '</span></td><td class="c-x">' + esc(r.v) + "</td>" +
      '<td class="n c-x">' + esc(r.n == null ? "" : r.n) + '</td><td class="n c-x">' + qty(r.h) + '</td><td class="n num c-x">' + money(r.lo, 0) + '</td><td class="n num c-main"><b>' + money(r.md, 0) + '</b><span class="pu"> /h</span></td><td class="n num c-x">' + money(r.hi, 0) + "</td>" +
      '<td class="c-x">' + esc(r.p.join(", ")) + '</td><td class="m2">' + esc(r.v + (r.lo != null && r.hi != null && r.lo !== r.hi ? " \\u00b7 " + money(r.lo, 0) + "\\u2013" + money(r.hi, 0) : "") + (r.h ? " \\u00b7 " + qty(r.h) + " h" : "")) + "</td></tr>";
  }).join("");
  return '<div class="cb-toolbar">' + sel("fk", w("cbx.f.show"), [["labor", w("cbx.f.crew")], ["equip", w("cbx.f.equip")], ["all", w("cbx.f.both")]], f.kind) + sortSel("labor", "h", "desc") +
    '<span class="count">' + esc(w("cbx.n.labor", {n: num(rows.length)})) + "</span></div>" + '<p class="cb-note">' + esc(w("cbx.note.labor")) + "</p>" +
    (rows.length ? '<div class="cb-tbl"><table><thead><tr>' + head + "</tr></thead><tbody>" + body + "</tbody></table></div>" + pager(rows.length) : '<div class="cb-empty">' + esc(w("cbx.none.labor")) + "</div>");
}
function items(){
  var f = st.f, rows = R.rows, total = R.total, docs = R.docs || [];
  COLS.items = [];
  var head = th("items", "dt", w("cb.date"), "n", "dt", "desc") + th("items", "i", w("cb.item"), "", "dt", "desc") + th("items", "v", w("cb.vendor"), "", "dt", "desc") + th("items", "doc", w("cbx.c.type"), "", "dt", "desc") +
    th("items", "q", w("cb.qty"), "n", "dt", "desc") + th("items", "u", w("cb.unit"), "", "dt", "desc") + th("items", "up", w("cb.price"), "n", "dt", "desc") + th("items", "lt", w("cbx.c.total"), "n", "dt", "desc") + th("items", "tx", w("cbx.c.tax"), "n", "dt", "desc");
  var body = rows.map(function(r){
    return '<tr><td class="n c-x">' + esc(day(r.dt)) + '</td><td class="item c-name"><a href="' + itemUrl(r.id) + '">' + esc(r.i) + '</a><span class="sub">' + esc(r.c) + (r.p ? " \\u00b7 " + esc(r.p) : "") + "</span>" +
      (r.nt ? '<details class="notes"><summary>' + esc(w("cbx.notes")) + "</summary>" + esc(r.nt) + "</details>" : "") + "</td>" +
      '<td class="c-x">' + esc(r.v) + (r.own ? ' <span class="faint">(' + esc(w("cb.ownCrew")) + ")</span>" : "") + '</td><td class="c-x">' + kindPill(r.doc) + "</td>" +
      '<td class="n c-x">' + qty(r.q) + '</td><td class="c-x">' + esc(r.u) + '</td><td class="n num c-main"><b>' + money(r.up) + '</b><span class="pu"> /' + esc(r.u) + "</span></td>" +
      '<td class="n num c-x' + (r.lt < 0 ? " neg" : "") + '">' + money(r.lt) + '</td><td class="n c-x">' + pct(r.tx) + "</td>" +
      '<td class="m2">' + esc(day(r.dt) + " \\u00b7 " + r.v + " \\u00b7 " + w("cbx.k." + r.doc) + (r.q != null ? " \\u00b7 " + qty(r.q) + " " + r.u : "")) + "</td></tr>";
  }).join("");
  return '<div class="cb-toolbar">' + sel("fs", w("cbx.f.source"), [["all", w("cbx.f.allRows")], ["N", w("cbx.f.draws")], ["L", w("cbx.f.legacy")]], f.src) +
    sel("fd", w("cbx.f.doc"), [["all", w("cbx.f.allTypes")]].concat(docs.map(function(d){ return [d, w("cbx.k." + d)]; })), f.doc) + sortSel("items", "dt", "desc") +
    '<span class="count">' + esc(w("cbx.n.lines", {n: num(total)})) + "</span></div>" + '<p class="cb-note">' + esc(w("cbx.note.items")) + "</p>" +
    (rows.length ? '<div class="cb-tbl"><table><thead><tr>' + head + "</tr></thead><tbody>" + body + "</tbody></table></div>" + pager(total) : '<div class="cb-empty">' + esc(w("cbx.none.lines")) + "</div>");
}
function vendors(){
  var rows = R.rows, total = R.total;
  COLS.vendors = [];
  var head = th("vendors", "d", w("cbx.c.div"), "", "n", "desc") + th("vendors", "v", w("cb.vendor"), "", "n", "desc") + th("vendors", "n", w("cbx.c.lines"), "n", "n", "desc") + th("vendors", "amt", w("cbx.c.billed"), "n", "n", "desc") +
    '<th scope="col" class="n">' + esc(w("cbx.c.projects")) + "</th>" + th("vendors", "f", w("cbx.c.active"), "", "n", "desc") + '<th scope="col">' + esc(w("cbx.c.where")) + "</th>";
  var body = rows.map(function(r){
    var act = mon(r.f) + (r.l && r.l !== r.f ? " \\u2013 " + mon(r.l) : "");
    return '<tr><td class="div c-x">' + esc(r.d) + '</td><td class="item c-name"><b>' + esc(r.v) + "</b>" + (r.own ? ' <span class="faint">(' + esc(w("cb.ownCrew")) + ")</span>" : "") + '<span class="sub">' + esc(r.c.join(" \\u00b7 ")) + "</span></td>" +
      '<td class="n c-x">' + num(r.n) + '</td><td class="n num c-main"><b>' + money(r.amt, 0) + '</b></td><td class="n c-x">' + r.pn.length + '</td><td class="c-x nowrap">' + esc(act) + '</td><td class="c-x">' + esc(r.pn.join(", ")) + "</td>" +
      '<td class="m2">' + esc(w("cbx.n.lines", {n: num(r.n)}) + " \\u00b7 " + r.pn.length + " " + w("cbx.c.projects").toLowerCase() + (act ? " \\u00b7 " + act : "")) + "</td></tr>";
  }).join("");
  return '<div class="cb-toolbar">' + sortSel("vendors", "n", "desc") + '<span class="count">' + esc(w("cbx.n.vendors", {n: num(total)})) + "</span></div>" + '<p class="cb-note">' + esc(w("cbx.note.vendors")) + "</p>" +
    (rows.length ? '<div class="cb-tbl"><table><thead><tr>' + head + "</tr></thead><tbody>" + body + "</tbody></table></div>" + pager(total) : '<div class="cb-empty">' + esc(w("cbx.none.vendors")) + "</div>");
}
function sources(){
  var rows = (X.sources || []).filter(function(r){ return !st.q || ((r.f || "") + " " + (r.p || "")).toLowerCase().indexOf(st.q) >= 0; }).slice().sort(function(a, b){ return (b.dt || "").localeCompare(a.dt || ""); });
  var body = rows.map(function(r){ var u = Array.isArray(r.u) ? r.u : [];
    return '<tr><td class="n c-x">' + esc(r.dt ? day(r.dt) : "") + '</td><td class="item c-name">' + esc(r.p || r.f) + '<span class="sub">' + esc(r.dr || "") + "</span></td>" +
      '<td class="n c-main">' + esc(r.k == null ? "" : r.k) + '</td><td class="n c-x">' + esc(r.dup || "") + '</td><td class="n c-x">' + esc(r.v == null ? "" : r.v) + "</td>" +
      '<td class="c-x">' + u.map(function(x){ return '<span class="pill q">' + esc(w("cbx.p.review")) + "</span> " + esc(x); }).join("<br>") + "</td>" +
      '<td class="m2">' + esc((r.dt ? day(r.dt) + " \\u00b7 " : "") + (r.dr || "") + (r.dup ? " \\u00b7 " + w("cbx.c.repeats") + " " + r.dup : "") + (u.length ? " \\u00b7 " + w("cbx.p.review") + " " + u.length : "")) + "</td></tr>"; }).join("");
  var tx = (X.taxes || []).map(function(t){ var p = Array.isArray(t.p) ? t.p.filter(Boolean) : [];
    return '<tr><td class="n c-main"><b>' + pct(t.t) + '</b></td><td class="item c-name">' + esc(t.v) + '</td><td class="n c-x">' + esc(t.n == null ? "" : t.n) + '</td><td class="c-x">' + esc(p.join(", ")) + "</td>" +
      '<td class="m2">' + esc(w("cbx.n.lines", {n: t.n == null ? 0 : t.n}) + (p.length ? " \\u00b7 " + p.join(", ") : "")) + "</td></tr>"; }).join("");
  return '<div class="cb-two"><div><h3>' + esc(w("cbx.h.draws")) + '</h3><p class="cb-note">' + esc(w("cbx.note.sources")) + "</p>" +
    '<div class="cb-tbl"><table><thead><tr><th class="n">' + esc(w("cbx.c.drawDate")) + "</th><th>" + esc(w("cbx.c.drawProj")) + '</th><th class="n">' + esc(w("cbx.c.lines")) + '</th><th class="n">' + esc(w("cbx.c.repeats")) + '</th><th class="n">' + esc(w("cbx.t.vendors")) + "</th><th>" + esc(w("cbx.c.needs")) + "</th></tr></thead><tbody>" + body + "</tbody></table></div></div>" +
    "<div><h3>" + esc(w("cbx.h.tax")) + '</h3><p class="cb-note">' + esc(w("cbx.note.tax")) + "</p>" +
    '<div class="cb-tbl"><table><thead><tr><th class="n">' + esc(w("cbx.c.rate")) + "</th><th>" + esc(w("cb.vendor")) + '</th><th class="n">' + esc(w("cbx.c.lines")) + "</th><th>" + esc(w("cbx.c.projects")) + "</th></tr></thead><tbody>" + tx + "</tbody></table></div></div></div>";
}
function render(){
  drawTabs();
  if (SERVER[st.tab] && (!R || R.qs !== qstr())) {
    var qs = qstr();
    if (failedQ === qs) { drawRail(); $("#cb-panel").innerHTML = '<div class="cb-empty">' + esc(w("cbx.failed")) + "</div>"; return; }
    if (!R || R.tab !== st.tab) drawRail();   // otherwise the rows on screen stay until the next page arrives
    load(qs); return;
  }
  drawRail();
  var fn = {rates: rates, labor: labor, items: items, vendors: vendors, sources: sources}[st.tab];
  $("#cb-panel").innerHTML = fn();
  document.body.setAttribute("data-cb-tab", st.tab);
}
// ---- events (no animation on tab switches and filters: instant, MOTION.md)
document.querySelector(".cb-tabs").addEventListener("click", function(e){
  var a = e.target.closest && e.target.closest("a[data-tab]"); if (!a || e.metaKey || e.ctrlKey) return;
  e.preventDefault(); st.tab = a.getAttribute("data-tab"); st.page = 0; st.div = st.div;
  try { history.replaceState(null, "", "/hub/costbook#" + st.tab); } catch (err) {}
  render();
});
$("#cb-rail").addEventListener("click", function(e){ var b = e.target.closest("button[data-div]"); if (!b) return; st.div = b.getAttribute("data-div"); st.page = 0; render(); });
$("#cb-div").addEventListener("change", function(e){ st.div = e.target.value; st.page = 0; render(); });
var FMAP = {fq: "quotes", fo: "minObs", fw: "show", fk: "kind", fs: "src", fd: "doc"};
$("#cb-panel").addEventListener("change", function(e){
  var id = e.target.id;
  if (FMAP[id]) { st.f[FMAP[id]] = e.target.value; st.page = 0; render(); }
  else if (id === "fsort") { var p = e.target.value.split(":"); st.sort[st.tab] = {k: p[0], dir: p[1]}; st.page = 0; render(); }
});
function onSort(t){
  var tab = st.tab, k = t.getAttribute("data-sort"), cur = st.sort[tab];
  st.sort[tab] = {k: k, dir: cur && cur.k === k && cur.dir === "desc" ? "asc" : (cur && cur.k === k ? "desc" : (["i", "v", "r", "c", "u", "p", "doc", "d"].indexOf(k) >= 0 ? "asc" : "desc"))};
  st.page = 0; render();
}
$("#cb-panel").addEventListener("click", function(e){
  var t = e.target.closest("th[data-sort]"); if (t) return onSort(t);
  var p = e.target.closest("[data-pg]"); if (p) { st.page += +p.getAttribute("data-pg"); render(); var top = document.querySelector(".cb-tabs").getBoundingClientRect().top + window.scrollY - 12; window.scrollTo({top: top}); }
});
$("#cb-panel").addEventListener("keydown", function(e){ var t = e.target.closest("th[data-sort]"); if (t && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); onSort(t); } });
var tmr; $("#cbq").addEventListener("input", function(e){ clearTimeout(tmr); tmr = setTimeout(function(){ st.q = e.target.value.trim().toLowerCase(); st.page = 0; render(); }, 120); });
document.addEventListener("keydown", function(e){ var a = document.activeElement, tg = a && a.tagName; if (e.key === "/" && tg !== "INPUT" && tg !== "SELECT" && tg !== "TEXTAREA") { e.preventDefault(); $("#cbq").focus(); } });
render();
})();`;
