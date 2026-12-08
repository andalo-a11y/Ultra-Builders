// "Unpaid Bills" inside the app (owner request 2026-12-09): the Unpaid Bills sheet artifact (VMeh5h9nuMeq6pdD48jhYB,
// tools/template.html + its glass theme) brought into the website, so the Hub's Unpaid Bills and Overdue tiles open it
// here instead of in Claude. Same columns, groupings, order, totals, colours and rules as the sheet:
//   - two views of the same rows: By Subcontractor (group = vendor, first column = project) and By Project Address
//     (group = project, first column = vendor, with the draw tag and group note);
//   - aging from the sheet's "as of" date (meta.agingAsOf, else meta.snapshot), never today; retainage has no due date
//     and is never overdue; "Nd past" in red, else "Current";
//   - groups by total (largest first), the two catch-all buckets pinned last; rows by billing status, then the sheet's
//     own order (sOrder / pOrder);
//   - stats Total owed · Overdue · Current · Bills; TOTAL line; the generated footer (reconciliation, status mix, how to
//     read it, invoice links + every unlinked row named, payable online).
// Added for the app: a project filter (?project=), Print (in place of the sheet's PDF buttons) and a pill back to the
// Hub. Left out on purpose: the sheet's markup form and PDF viewer (they belong to Claude's daily A/P run).
// Data: hub_docs ops/apbills (scripts/ap-import.mjs copies the sheet into it). It is a money record: only people with
// the money switch get it from the database, guests never (route src/app/hub/bills/route.ts).
import { t, type Lang } from "@/lib/i18n";
import en from "@/lib/i18n/en";

export const BILLS_PATH = "/hub/bills";

// ---- 1. the Hub's tiles open this page, not the sheet in Claude ----
// The Hub page opens apsheet.sheetUrl (the artifact) for every [data-open-ap] element (the Unpaid Bills and Overdue
// tiles, and the "Other jobs" row in Company View). The replacement sends it here; the capture listener below does the
// same even if the artifact ever changes that line, so the tiles never lead back to Claude.
const AP_OPEN = 'window.open(apsheet.sheetUrl, "_blank", "noopener")';
export function withBillsLink(html: string) {
  return html.split(AP_OPEN).length === 2 ? html.replace(AP_OPEN, () => `location.assign(${JSON.stringify(BILLS_PATH)})`) : html;
}
export const BILLS_LINK_SCRIPT = `document.addEventListener("click",function(e){var b=e.target&&e.target.closest&&e.target.closest("[data-open-ap]");if(!b)return;e.preventDefault();e.stopImmediatePropagation();location.assign(${JSON.stringify(BILLS_PATH)});},true);`;

// ---- 2. the page ----
export type ApBill = {
  id: string; vendor: string; project: string; invoiced?: string | null; due?: string | null; retainage?: boolean; ref?: string;
  amount: number; status: string; note?: string; noteDetail?: string; link?: string | null; payOnline?: boolean; payLink?: string | null;
  isNew?: boolean; sOrder?: number; pOrder?: number;
};
export type ApBillsDoc = {
  meta?: { company?: string; snapshot?: string; agingAsOf?: string | null; newGroups?: { vendors?: string[]; projects?: string[] };
    projectTags?: Record<string, string>; projectNotes?: Record<string, string>; howToRead?: string; pdfsDate?: string };
  bills?: ApBill[]; source?: { updated?: string; version?: string }; importedAt?: string;
};
export type ApSheetTile = { total?: number; syncedAt?: string } | null;

const json = (v: unknown) => JSON.stringify(v).replace(/</g, "\\u003c").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");
const escHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const words = (lang: Lang) => Object.fromEntries(Object.keys(en).filter((k) => k.startsWith("hub.ap.")).map((k) => [k, t(lang, k as keyof typeof en)]));

// The sheet's own stylesheet (tools/template.html) and its glass theme, unchanged except: no markup form / PDF viewer
// rules, the wallpaper comes from the company's Look (like the Hub), and the added project filter / Print / back pill.
const STYLE = `<style>:root{color-scheme:light;box-sizing:border-box;padding-top:env(safe-area-inset-top,0px);padding-bottom:env(safe-area-inset-bottom,0px)}html{scroll-padding-top:env(safe-area-inset-top,0px)}body{margin:0;padding:0;font:14px -apple-system,BlinkMacSystemFont,sans-serif;background:#fff;color:#000}img{max-width:100%}[hidden]:not([hidden=until-found i]){display:none!important}</style>
<style>
:root{
  --bg:#ffffff; --fg:#14171c; --muted:#6b7079; --faint:#9aa0a8; --rule:#e3e5e8; --band:#f0f1f3;
  --link:#1747c4; --red:#c0392b; --green:#17803d; --blue:#1d4fb8; --amber:#b86a00; --purple:#6b3fb5;
  --chip-bg:#fff4dc; --chip-fg:#8a5200; --chip-bd:#f0c873; --new-bg:#fde8e6; --new-fg:#b0281a;
  --font:"Inter",ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif;
}
body{background:var(--bg);color:var(--fg);font-family:var(--font);font-size:13px;line-height:1.4}
.wrap{max-width:1000px;margin:0 auto;padding-block:28px 48px;padding-left:max(16px,env(safe-area-inset-left,0px));padding-right:max(16px,env(safe-area-inset-right,0px))}
h1{font-size:24px;font-weight:700;letter-spacing:-.01em;margin:0 0 6px;text-wrap:balance}
.sub{color:var(--muted);font-size:14px;margin:0 0 18px}
.stats{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px 24px;margin-bottom:10px}
.stat .k{color:var(--muted);font-size:12px}
.stat .v{font-size:20px;font-weight:700;font-variant-numeric:tabular-nums;margin-top:4px}
.stat.over .v{color:var(--red)}
.blurb{color:var(--muted);font-size:11px;max-width:180px;margin:0 0 18px}
.controls{display:flex;flex-wrap:wrap;gap:10px;align-items:center;margin:0 0 18px}
.tabs{display:flex;border:1px solid var(--rule);border-radius:8px;overflow:hidden}
.tabs a{padding:7px 14px;color:var(--muted);text-decoration:none;font-weight:600;font-size:13px}
.tabs a[aria-current="page"]{background:var(--fg);color:var(--bg)}
.tabs a:focus-visible,.search:focus-visible,a:focus-visible{outline:2px solid var(--link);outline-offset:2px}
.search{flex:1 1 220px;min-width:0;padding:7px 10px;border:1px solid var(--rule);border-radius:8px;background:var(--bg);color:var(--fg);font:inherit}
.group{margin:0 0 18px;break-inside:auto}
.ghead{display:flex;align-items:center;gap:10px;background:var(--band);padding:8px 8px;break-after:avoid}
.ghead h2{font-size:14px;font-weight:700;margin:0}
.ghead .gt{margin-left:auto;font-size:15px;font-weight:700;font-variant-numeric:tabular-nums}
.tag{font-size:10px;font-weight:700;letter-spacing:.06em;padding:2px 7px;border-radius:3px;white-space:nowrap}
.tag.new{background:var(--new-bg);color:var(--new-fg)}
.tag.draw{border:1.5px solid var(--green);color:var(--green)}
.gnote{font-size:11px;color:var(--muted);padding:6px 8px 2px;max-width:none}
.gnote b{color:var(--green)}
.tw{overflow-x:auto}
table{width:100%;border-collapse:collapse;min-width:640px}
th{font-size:10.5px;font-weight:500;color:var(--faint);text-align:left;padding:9px 6px 7px;border-bottom:1px solid var(--rule)}
td{padding:7px 6px;border-bottom:1px solid var(--rule);vertical-align:top;font-variant-numeric:tabular-nums}
tr{break-inside:avoid}
th.num,td.num{text-align:right}
td.first{width:27%}
td.first .nm{font-weight:500}
td.d{white-space:nowrap;width:8.5%}
td.ref{width:12%}
td.ref a{color:var(--link);font-weight:600;text-decoration:underline;text-underline-offset:2px}
td.age{width:8%;white-space:nowrap}
td.age.past{color:var(--red)}
td.amt{width:10%;white-space:nowrap}
td.st{padding-left:14px;white-space:nowrap}
.note{color:var(--muted);font-size:11.5px;margin-top:3px;max-width:260px}
.chip{display:inline-block;margin-top:4px;font-size:10px;font-weight:600;padding:1px 6px;border-radius:9px;background:var(--chip-bg);color:var(--chip-fg);border:1px solid var(--chip-bd);text-decoration:none;white-space:nowrap}
.rnew{font-size:9px;font-weight:700;color:var(--new-fg);background:var(--new-bg);padding:0 4px;border-radius:3px;margin-left:5px;vertical-align:1px}
.bs-paid{color:var(--green);font-weight:700}
.bs-open{color:var(--blue)}
.bs-draw{color:var(--red);font-weight:700}
.bs-unbilled{color:var(--amber)}
.bs-personal{color:var(--muted);font-weight:700}
.bs-hold{color:var(--purple);font-weight:700}
.bs-othersub{color:var(--muted);font-weight:700;font-style:italic}
.bs-done{color:var(--faint)}
.total{display:flex;align-items:baseline;border-top:2px solid var(--fg);margin-top:26px;padding-top:12px}
.total h2{font-size:16px;margin:0}
.total .gt{margin-left:auto;font-size:20px;font-weight:700;font-variant-numeric:tabular-nums}
.method{columns:2 210px;column-gap:24px;color:var(--muted);font-size:11px;line-height:1.6;border-top:1px solid var(--rule);margin-top:14px;padding-top:12px;max-width:560px}
.method b{color:var(--fg);font-weight:600}
.empty{color:var(--muted);padding:20px 0}
@media (max-width:640px){.stats{grid-template-columns:repeat(2,minmax(0,1fr))}.blurb{max-width:none}}
@media print{
  :root{--bg:#fff;--fg:#14171c;--muted:#6b7079;--faint:#9aa0a8;--rule:#e3e5e8;--band:#f0f1f3;--link:#1747c4;--red:#c0392b;--green:#17803d;--blue:#1d4fb8;--amber:#b86a00;--purple:#6b3fb5;--chip-bg:#fff4dc;--chip-fg:#8a5200;--chip-bd:#f0c873;--new-bg:#fde8e6;--new-fg:#b0281a;color-scheme:light}
  .controls,.ap-tile,#ub-hub{display:none!important}
  .wrap{padding:0;max-width:none}
  table{min-width:0}
  .tw{overflow:visible}
  .ghead{-webkit-print-color-adjust:exact;print-color-adjust:exact}
  .tag,.chip,.rnew{-webkit-print-color-adjust:exact;print-color-adjust:exact}
}
@media (prefers-reduced-motion:reduce){*{transition:none!important}}
</style>
<style id="glass-theme">
:root:not(#glass){
  color-scheme:dark;
  --g-font:"Poppins",ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;
  --g-text:rgba(255,255,255,.96); --g-text-2:rgba(255,255,255,.7); --g-text-3:rgba(255,255,255,.5);
  --g-fill:rgba(20,19,21,.95); --g-deep:rgba(16,15,17,.86); --g-ink:rgba(12,12,14,.72);
  --g-surface:rgba(255,255,255,.07); --g-surface-2:rgba(255,255,255,.12); --g-surface-3:rgba(255,255,255,.19);
  --g-stroke:rgba(255,255,255,.1); --g-stroke-2:rgba(255,255,255,.2);
  --g-accent:#6aa8ff; --g-green:#5ee69a; --g-red:#ff7d7d; --g-amber:#ffc95c; --g-violet:#9b8cff;
  --g-blur:34px;
  --g-shadow:0 34px 70px -28px rgba(0,0,0,.42),0 12px 28px -16px rgba(0,0,0,.3),inset 0 1px 1px rgba(255,255,255,.12);
}
html body{background:#1c1a19;color:var(--g-text);font-family:var(--g-font);-webkit-font-smoothing:antialiased}
.glass-bg{position:fixed;inset:0;z-index:-1;pointer-events:none;background:#1c1a19}
::selection{background:rgba(255,255,255,.28)}
*{scrollbar-width:thin;scrollbar-color:rgba(255,255,255,.22) transparent}
:root:not(#glass){
  --bg:rgba(255,255,255,.06); --fg:var(--g-text); --muted:var(--g-text-2); --faint:var(--g-text-3); --rule:var(--g-stroke); --band:rgba(255,255,255,.08);
  --link:var(--g-accent); --red:var(--g-red); --green:var(--g-green); --blue:var(--g-accent); --amber:var(--g-amber); --purple:var(--g-violet);
  --chip-bg:rgba(255,201,92,.16); --chip-fg:var(--g-amber); --chip-bd:rgba(255,201,92,.4); --new-bg:rgba(255,125,125,.18); --new-fg:var(--g-red);
  --font:var(--g-font);
}
body{padding-left:max(16px,env(safe-area-inset-left,0px));padding-right:max(16px,env(safe-area-inset-right,0px))}
body .wrap{margin-block:24px;padding-block:28px 32px;padding-left:max(16px,min(28px,4vw));padding-right:max(16px,min(28px,4vw))}
body .wrap{background:var(--g-fill);border:1px solid rgba(255,255,255,.14);border-radius:30px;box-shadow:var(--g-shadow)}
body .search,body .ap-sel{border-color:rgba(255,255,255,.16);border-radius:999px}
body .ghead{border-radius:14px}
body .total{border-top-color:rgba(255,255,255,.5)}
body .tabs{border:0;gap:6px;overflow:visible}
body .tabs a,body .ap-btn{background:rgba(14,14,16,.95);color:#fff;border:1px solid rgba(255,255,255,.22);border-radius:999px}
body .tabs a:hover,body .ap-btn:hover{background:rgba(14,14,16,.94);border-color:rgba(255,255,255,.38)}
body .tabs a[aria-current="page"]{background:#f2f2f4;color:#141416;border-color:#f2f2f4}
</style>
<style id="smooth">.glass-bg{transform:translateZ(0);will-change:transform;backface-visibility:hidden}body *{-webkit-backdrop-filter:none!important;backdrop-filter:none!important}body .wrap{background:rgba(24,23,25,.95);box-shadow:0 10px 28px -14px rgba(0,0,0,.55),inset 0 1px 0 rgba(255,255,255,.08)}</style>
<style>
/* added in the app: project filter, Print, the note when the Hub's tile was synced at another time, the pill back to the Hub */
.ap-sel{padding:7px 12px;border:1px solid var(--rule);background:var(--bg);color:var(--fg);font:inherit;max-width:100%}
.ap-sel option{background:#2a2829;color:#fff}
.ap-btn{font:inherit;font-weight:600;font-size:13px;padding:7px 14px;cursor:pointer}
.ap-btn:focus-visible,.ap-sel:focus-visible{outline:2px solid var(--link);outline-offset:2px}
.ap-tile{color:var(--muted);font-size:11.5px;margin:-6px 0 16px}
.ap-from{color:var(--faint);font-size:11px;margin:10px 0 0}
.ap-msg{max-width:560px;margin:12vh auto;text-align:center}.ap-msg h1{font-size:20px}.ap-msg p{color:var(--muted)}
#ub-hub{position:fixed;left:22px;bottom:calc(22px + env(safe-area-inset-bottom,0px));z-index:45;display:flex;align-items:center;gap:8px;height:42px;padding:0 16px 0 12px;border-radius:999px;
background:rgba(14,14,16,.95);border:1px solid rgba(255,255,255,.12);color:#fff;font:500 14px "Poppins",system-ui,sans-serif;text-decoration:none;box-shadow:0 10px 24px -10px rgba(0,0,0,.6)}
#ub-hub:hover{background:rgba(32,31,34,.95)}#ub-hub svg{width:16px;height:16px}
@media (max-width:760px){#ub-hub{left:12px;bottom:calc(12px + env(safe-area-inset-bottom,0px));height:40px;width:40px;padding:0;justify-content:center}#ub-hub span{display:none}}
</style>`;

const FONTS = `<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Poppins:wght@400;500;600;700&display=swap">`;
const APP_HEAD = `<link rel="manifest" href="/manifest.webmanifest"><link rel="apple-touch-icon" href="/apple-touch-icon.png"><meta name="apple-mobile-web-app-capable" content="yes"><meta name="theme-color" content="#1b1a1d">`;

function shell(lang: Lang, title: string, wall: string, body: string) {
  const bg = `<style>.glass-bg{background:${wall.startsWith("url(") ? "linear-gradient(rgba(0,0,0,.3),rgba(0,0,0,.3))," : ""}${wall}!important}</style>`;
  const back = `<a id="ub-hub" href="/hub" title="${escHtml(t(lang, "hub.ap.backTip"))}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 18l-6-6 6-6"/></svg><span>${escHtml(t(lang, "hub.ap.back"))}</span></a>`;
  return `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>${escHtml(title)}</title>${APP_HEAD}${FONTS}${STYLE}${bg}</head><body><div class="glass-bg" aria-hidden="true"></div>${body}${back}</body></html>`;
}

/** A short page instead of the list: not set up yet, or not allowed (no money switch). Says nothing about the bills. */
export function billsMessage(lang: Lang, wall: string, kind: "empty" | "noAccess") {
  const h = t(lang, kind === "empty" ? "hub.ap.emptyTitle" : "hub.ap.noAccessTitle"), p = t(lang, kind === "empty" ? "hub.ap.empty" : "hub.ap.noAccess");
  return shell(lang, t(lang, "hub.ap.meta"), wall, `<div class="wrap ap-msg"><h1>${escHtml(h)}</h1><p>${escHtml(p)}</p></div>`);
}

export function billsPage(o: { nonce: string; lang: Lang; wall: string; doc: ApBillsDoc; tile: ApSheetTile; project: string | null }) {
  const L = (k: keyof typeof en) => escHtml(t(o.lang, k));
  const body = `<div class="wrap">
  <h1 id="title">${L("hub.ap.titleSub")}</h1>
  <p class="sub" id="subtitle"></p>
  <div class="stats" id="stats"></div>
  <p class="ap-tile" id="ap-tile" hidden></p>
  <p class="blurb">${L("hub.ap.blurb")}</p>
  <div class="controls">
    <nav class="tabs" aria-label="${L("hub.ap.viewAria")}">
      <a href="#by-subcontractor" id="tab-sub">${L("hub.ap.tabSub")}</a>
      <a href="#by-project" id="tab-proj">${L("hub.ap.tabProj")}</a>
    </nav>
    <select class="ap-sel" id="proj" aria-label="${L("hub.ap.projectAria")}"><option value="">${L("hub.ap.allProjects")}</option></select>
    <input class="search" id="q" type="search" placeholder="${L("hub.ap.search")}" aria-label="${L("hub.ap.searchAria")}">
    <button type="button" class="ap-btn" id="print">${L("hub.ap.print")}</button>
  </div>
  <section id="view-sub" data-view="sub"></section>
  <section id="view-proj" data-view="proj" hidden></section>
  <div class="total"><h2>${L("hub.ap.total")}</h2><span class="gt" id="grand"></span></div>
  <div class="method" id="method"></div>
  <p class="ap-from" id="ap-from"></p>
</div>
<script type="application/json" id="ap-data">${json({ meta: o.doc.meta ?? {}, bills: Array.isArray(o.doc.bills) ? o.doc.bills : [], source: o.doc.source ?? {}, importedAt: o.doc.importedAt ?? null })}</script>
<script type="application/json" id="ap-words">${json({ ...words(o.lang), project: o.project, tile: o.tile, today: new Date().toISOString().slice(0, 10) })}</script>
<script nonce="${escHtml(o.nonce)}">${BILLS_SCRIPT}</script>`;
  return shell(o.lang, t(o.lang, "hub.ap.meta"), o.wall, body);
}

// The sheet's script (tools/template.html), the same rules line for line, with the app's fixed words, safe links only
// (https), the project filter, and no markup form / PDF viewer. Every record value goes through esc().
export const BILLS_SCRIPT = `(function(){
"use strict";
var D=JSON.parse(document.getElementById("ap-data").textContent), X=JSON.parse(document.getElementById("ap-words").textContent);
var has=function(o,k){return Object.prototype.hasOwnProperty.call(o,k);};
var L=function(k,v){var s=has(X,k)?X[k]:k;if(v)s=String(s).replace(/\\{(\\w+)\\}/g,function(m,x){return has(v,x)?String(v[x]):m;});return s;};
var LN=function(k,n,v){var o={n:n};if(v)for(var x in v)o[x]=v[x];return L(k+(n===1?".one":".other"),o);};
var M=D.meta||{}, ALL=(Array.isArray(D.bills)?D.bills:[]).filter(function(b){return b&&typeof b==="object";});
var ORDER=["paid","open","draw","unbilled","personal","hold","othersub","done"], RANK={};
ORDER.forEach(function(k,i){RANK[k]=i;});
var rank=function(s){return has(RANK,s)?RANK[s]:ORDER.length;};
var SL=function(s){return has(RANK,s)?L("hub.ap.s."+s):String(s==null?"":s);};
var SC=function(s){return has(RANK,s)?s:"x";};
var SYNTH=["\\u2014 multiple projects (monthly statement)","\\u2014 project not assigned"];
var ISO=/^\\d{4}-\\d{2}-\\d{2}$/;
var asOf=[M.agingAsOf,M.snapshot,X.today].filter(function(d){return typeof d==="string"&&ISO.test(d);})[0];
var snap=new Date(asOf+"T00:00:00Z");
var fmt=function(n){return "$"+Number(n).toLocaleString("en-US",{minimumFractionDigits:2,maximumFractionDigits:2});};
var md=function(s){return typeof s==="string"&&ISO.test(s)?s.slice(5,7)+"/"+s.slice(8,10)+"/"+s.slice(0,4):"\\u2014";};
var esc=function(s){return String(s==null?"":s).replace(/[&<>"']/g,function(c){return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c];});};
var r2=function(n){return Math.round(n*100)/100;};
var amt=function(b){var a=Number(b.amount);return isFinite(a)?a:0;};
var safe=function(u){return typeof u==="string"&&/^https:\\/\\/[^\\s"'<>\\\\]+$/i.test(u)?u:null;};
var str=function(v){return v==null?"":String(v);};
var plain=function(o){return o&&typeof o==="object"&&!Array.isArray(o)?o:{};};
var NG=plain(M.newGroups), TAGS=plain(M.projectTags), NOTES=plain(M.projectNotes);
var list=function(a){return Array.isArray(a)?a.map(str):[];};
function aging(b){
  if(b.retainage||!b.due||!ISO.test(b.due)) return {t:L("hub.ap.retainage"),past:0};
  var d=Math.round((snap-new Date(b.due+"T00:00:00Z"))/864e5);
  return d>0?{t:L("hub.ap.past",{n:d}),past:d}:{t:L("hub.ap.current"),past:0};
}
var B=[], proj="";
function groups(key,orderKey){
  var m=new Map();
  B.forEach(function(b){var k=str(b[key]);if(!m.has(k))m.set(k,[]);m.get(k).push(b);});
  var gs=Array.from(m).map(function(e){var rows=e[1].sort(function(a,c){return rank(a.status)-rank(c.status)||(Number(a[orderKey])-Number(c[orderKey]))||0;});
    return {name:e[0],rows:rows,total:r2(rows.reduce(function(s,b){return s+amt(b);},0))};});
  return gs.sort(function(a,c){var sa=SYNTH.indexOf(a.name),sc=SYNTH.indexOf(c.name);
    if(sa>=0||sc>=0) return (sa<0?-1:sa)-(sc<0?-1:sc)||0; return c.total-a.total;});
}
function row(b,first){
  var ln=safe(b.link), pl=safe(b.payLink)||ln;
  var ref=ln?'<a href="'+esc(ln)+'" target="_blank" rel="noopener noreferrer">'+esc(b.ref)+'</a>':esc(b.ref);
  var chip=b.payOnline&&pl?'<br><a class="chip" href="'+esc(pl)+'" target="_blank" rel="noopener noreferrer">'+esc(L("hub.ap.payOnline"))+'</a>':"";
  return '<tr data-id="'+esc(b.id)+'" data-s="'+esc((str(b.vendor)+" "+str(b.project)+" "+str(b.ref)+" "+str(b.note)+" "+str(b.noteDetail)+" "+SL(b.status)).toLowerCase())+'">'+
    '<td class="first"><span class="nm">'+esc(b[first])+'</span>'+(b.isNew?'<span class="rnew">'+esc(L("hub.ap.new"))+'</span>':"")+(b.note?'<div class="note">'+esc(b.note)+'</div>':"")+'</td>'+
    '<td class="d">'+md(b.invoiced)+'</td><td class="d">'+(b.retainage?"\\u2014":md(b.due))+'</td>'+
    '<td class="ref">'+ref+chip+'</td><td class="age'+(b._a.past?" past":"")+'">'+esc(b._a.t)+'</td>'+
    '<td class="num amt">'+fmt(amt(b))+'</td><td class="st bs-'+SC(b.status)+'">'+esc(SL(b.status))+'</td></tr>';
}
function view(el,key,first,firstLabel,orderKey,newList){
  var gs=groups(key,orderKey);
  el.innerHTML=gs.length?gs.map(function(g){
    var tag=key==="project"&&has(TAGS,g.name)&&TAGS[g.name]?'<span class="tag draw">'+esc(TAGS[g.name])+'</span>':"";
    var nw=newList.indexOf(g.name)>=0?'<span class="tag new">'+esc(L("hub.ap.new"))+'</span>':"";
    var note="";
    if(key==="project"&&has(NOTES,g.name)&&NOTES[g.name]){var n=esc(NOTES[g.name]),i=n.indexOf(". "),dr=/^(Phase \\d+ )?Draw/.test(n);
      note='<div class="gnote">'+(i>0&&dr?"<b>"+n.slice(0,i+1)+"</b>"+n.slice(i+1):(dr?"<b>"+n+"</b>":n))+'</div>';}
    return '<div class="group"><div class="ghead"><h2>'+esc(g.name)+'</h2>'+tag+nw+'<span class="gt">'+fmt(g.total)+'</span></div>'+note+
      '<div class="tw"><table><thead><tr><th>'+esc(firstLabel)+'</th><th>'+esc(L("hub.ap.colInvoiced"))+'</th><th>'+esc(L("hub.ap.colDue"))+'</th><th>'+esc(L("hub.ap.colRef"))+'</th><th>'+esc(L("hub.ap.colAging"))+'</th><th class="num">'+esc(L("hub.ap.colAmount"))+'</th><th style="padding-left:14px">'+esc(L("hub.ap.colStatus"))+'</th></tr></thead>'+
      '<tbody>'+g.rows.map(function(b){return row(b,first);}).join("")+'</tbody></table></div></div>';}).join(""):'<p class="empty">'+esc(L("hub.ap.none"))+'</p>';
}
var vSub=document.getElementById("view-sub"), vProj=document.getElementById("view-proj"), sel=document.getElementById("proj"), q=document.getElementById("q");
var vendors=[], projects=[], total=0, overdue=0;
function fill(){
  var names=Array.from(new Set(ALL.map(function(b){return str(b.project);}))).sort(function(a,c){var sa=SYNTH.indexOf(a),sc=SYNTH.indexOf(c);return (sa-sc)||a.localeCompare(c,undefined,{numeric:true});});
  names.forEach(function(p){var o=document.createElement("option");o.value=p;o.textContent=p;sel.appendChild(o);});
  if(X.project&&names.indexOf(X.project)>=0){proj=X.project;sel.value=proj;}
}
function render(){
  B=proj?ALL.filter(function(b){return str(b.project)===proj;}):ALL.slice();
  B.forEach(function(b){b._a=aging(b);});
  total=r2(B.reduce(function(s,b){return s+amt(b);},0));
  overdue=r2(B.filter(function(b){return b._a.past>0;}).reduce(function(s,b){return s+amt(b);},0));
  vendors=Array.from(new Set(B.map(function(b){return str(b.vendor);})));
  projects=Array.from(new Set(B.map(function(b){return str(b.project);}).filter(function(p){return SYNTH.indexOf(p)<0;})));
  view(vSub,"vendor","project",L("hub.ap.colProject"),"sOrder",list(NG.vendors));
  view(vProj,"project","vendor",L("hub.ap.colVendor"),"pOrder",list(NG.projects));
  var linked=B.filter(function(b){return safe(b.link);}), unl=B.filter(function(b){return !safe(b.link);}), pay=B.filter(function(b){return b.payOnline;});
  var mix=ORDER.map(function(k){var r=B.filter(function(b){return b.status===k;});return r.length?r.length+" "+SL(k).toLowerCase()+" "+fmt(r2(r.reduce(function(s,b){return s+amt(b);},0))):null;}).filter(Boolean).join(" \\u00b7 ");
  var H=function(k){return "<b>"+esc(L(k))+"</b> ";};
  document.getElementById("method").innerHTML=
    H("hub.ap.m.reconH")+esc(L("hub.ap.m.recon",{n:B.length,total:fmt(total),overdue:fmt(overdue),current:fmt(r2(total-overdue))}))+" "+
    H("hub.ap.m.mixH")+esc(mix)+". "+H("hub.ap.m.howH")+esc(M.howToRead)+" "+
    H("hub.ap.m.linksH")+esc(L("hub.ap.m.links",{linked:linked.length,n:B.length}))+" "+
    (unl.length?esc(LN("hub.ap.m.unl",unl.length,{list:unl.map(function(b){return str(b.ref)+" \\u2014 "+str(b.vendor)+", "+fmt(amt(b));}).join(" \\u00b7 ")}))+" ":"")+
    H("hub.ap.m.payH")+esc(L("hub.ap.m.pay",{n:pay.length,amt:fmt(r2(pay.reduce(function(s,b){return s+amt(b);},0)))}));
  document.getElementById("grand").textContent=fmt(total);
  document.getElementById("stats").innerHTML=[[L("hub.ap.stTotal"),fmt(total)],[L("hub.ap.stOverdue"),fmt(overdue),"over"],[L("hub.ap.stCurrent"),fmt(r2(total-overdue))],[L("hub.ap.stBills"),String(B.length)]]
    .map(function(s){return '<div class="stat '+(s[2]||"")+'"><div class="k">'+esc(s[0])+'</div><div class="v">'+esc(s[1])+'</div></div>';}).join("");
  var tile=X.tile, tp=document.getElementById("ap-tile");
  if(!proj&&tile&&typeof tile.total==="number"&&Math.abs(tile.total-total)>0.005){tp.textContent=L("hub.ap.tile",{amt:fmt(tile.total)});tp.hidden=false;}else tp.hidden=true;
  var src=D.source&&D.source.updated||D.importedAt;
  document.getElementById("ap-from").textContent=src?L("hub.ap.from",{when:String(src)}):"";
  setView(); search();
  window.__AP={total:total,overdue:overdue,count:B.length,vendors:vendors.length,projects:projects.length,project:proj};
}
function setView(){
  var p=location.hash==="#by-project";
  vSub.hidden=p; vProj.hidden=!p;
  document.getElementById("tab-sub").toggleAttribute("aria-current",!p); document.getElementById("tab-proj").toggleAttribute("aria-current",p);
  document.getElementById(p?"tab-proj":"tab-sub").setAttribute("aria-current","page");
  document.getElementById("title").textContent=L(p?"hub.ap.titleProj":"hub.ap.titleSub");
  document.getElementById("subtitle").textContent=L("hub.ap.subtitle",{company:str(M.company),date:str(M.snapshot),groups:p?LN("hub.ap.nProjects",projects.length):LN("hub.ap.nSubs",vendors.length),bills:LN("hub.ap.nBills",B.length)})+(proj?" \\u00b7 "+proj:"");
  document.documentElement.dataset.view=p?"proj":"sub";
}
function search(){var t=q.value.trim().toLowerCase();
  document.querySelectorAll(".group").forEach(function(g){var any=false;g.querySelectorAll("tbody tr").forEach(function(tr){var hit=!t||tr.dataset.s.indexOf(t)>=0;tr.hidden=!hit;any=any||hit;});g.hidden=!any;});}
window.addEventListener("hashchange",setView);
q.addEventListener("input",search);
sel.addEventListener("change",function(){proj=sel.value;var u=new URL(location.href);if(proj)u.searchParams.set("project",proj);else u.searchParams.delete("project");history.replaceState(null,"",u.pathname+u.search+u.hash);render();});
document.getElementById("print").addEventListener("click",function(){window.print();});
fill(); render();
})();`;
