// "Subcontractors" (owner request 2026-12-09): one page with the business contact info of every sub, supplier,
// designer / engineer and town we work with, built from their invoices, emails and the public web
// (scripts/data/subs.json, loaded by scripts/subs-import.mjs). Staff only; guests never (route src/app/hub/subs/route.ts).
//   - phone first: one column of dark 95% boxes; two or three columns on bigger screens; Hub wallpaper and back pill;
//   - search (name, other names, trade, contact person, phone, email, town), filters by trade and by project, and a
//     "Show" row (All / Subcontractors / Suppliers / Design & engineering / Towns & utilities / Our crew);
//   - each card: tap to call, tap to email, open the address in Maps, open the website; "Details" shows every number,
//     email and address with where it came from, the projects, notes and what is still missing ("Needs input");
//   - EAS Framing is our payroll crew: it is only shown under "Our crew" (owner rule), never with the subs;
//   - people who may change it (the money people: owner, admin, office, field with "Can handle money" — the database
//     rule for subs/*) get Edit / Add; saves go to /api/hub/subs with the card's version, so two people editing the
//     same card can't overwrite each other.
// The page is built with textContent / createElement only (no raw-HTML sinks); links are tel:, mailto:, https only.
import { t, type Lang } from "@/lib/i18n";
import en from "@/lib/i18n/en";
import type { Sub } from "@/lib/subs-core";

export const SUBS_PATH = "/hub/subs";
export type SubRow = { id: string; data: Sub };
export type ProjectName = { id: string; name: string };

const json = (v: unknown) => JSON.stringify(v).replace(/</g, "\\u003c").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");
const escHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const words = (lang: Lang) => Object.fromEntries(Object.keys(en).filter((k) => k.startsWith("hub.subs.")).map((k) => [k, t(lang, k as keyof typeof en)]));

// ---- 1. the link in the Hub's side menu (staff pages only; the portal page never gets this script) ----
// the menu icon as [tag, attributes] (built with createElementNS: no raw HTML)
const ICON_SUBS: [string, Record<string, string>][] = [["rect", { x: "4", y: "3.5", width: "16", height: "17", rx: "3" }], ["circle", { cx: "12", cy: "10", r: "2.6" }], ["path", { d: "M7.8 17c.7-2 2.3-3 4.2-3s3.5 1 4.2 3" }]];
export const SUBS_LINK_STYLE = `<style>
.ub-nav a.ub-subs-link{text-decoration:none}
@media (max-width:760px){body .side.ub-nav:not(.ub-open) .ub-subs-link,body .side.ub-nav:not(.ub-open) .ub-grp-co{display:none!important}}
</style>`;
/** Adds "Company · Subcontractors" to the Hub's side menu (after nav.ts has built it). Fixed words only. */
export function subsLinkScript(lang: Lang) {
  const W = { group: t(lang, "hub.subs.navGroup"), label: t(lang, "hub.subs.nav") };
  return `(function(){var nav=document.querySelector("nav.side.ub-nav");if(!nav||nav.querySelector(".ub-subs-link"))return;var W=${json(W)};
var h=document.createElement("div");h.className="ub-grp ub-grp-co";h.setAttribute("role","presentation");h.textContent=W.group;
var a=document.createElement("a");a.className="side-btn ub-subs-link";a.href=${json(SUBS_PATH)};a.setAttribute("aria-label",W.label);
var NS="http://www.w3.org/2000/svg",sv=document.createElementNS(NS,"svg");[["viewBox","0 0 24 24"],["fill","none"],["stroke","currentColor"],["stroke-width","1.8"],["stroke-linecap","round"],["stroke-linejoin","round"],["aria-hidden","true"]].forEach(function(x){sv.setAttribute(x[0],x[1]);});
${json(ICON_SUBS)}.forEach(function(p){var e=document.createElementNS(NS,p[0]);for(var k in p[1])e.setAttribute(k,p[1][k]);sv.appendChild(e);});a.appendChild(sv);
var l=document.createElement("span");l.className="side-lbl";l.textContent=W.label;a.appendChild(l);
var site=nav.querySelector(".ub-site");nav.insertBefore(h,site);nav.insertBefore(a,site);})();`;
}

// ---- 2. the page ----
const STYLE = `<style>
:root{color-scheme:dark;--t1:rgba(255,255,255,.96);--t2:rgba(255,255,255,.7);--t3:rgba(255,255,255,.5);--line:rgba(255,255,255,.12);
  --box:rgba(20,19,21,.95);--chip:rgba(255,255,255,.08);--accent:#6aa8ff;--amber:#ffc95c;--green:#5ee69a;--red:#ff7d7d;
  --font:"Poppins",ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
*{box-sizing:border-box}
html,body{margin:0}
body{background:#1c1a19;color:var(--t1);font:14px/1.45 var(--font);-webkit-font-smoothing:antialiased;
  padding:max(12px,env(safe-area-inset-top,0px)) max(12px,env(safe-area-inset-right,0px)) calc(84px + env(safe-area-inset-bottom,0px)) max(12px,env(safe-area-inset-left,0px))}
.glass-bg{position:fixed;inset:0;z-index:-1;pointer-events:none;background:#1c1a19}
[hidden]{display:none!important}
.wrap{max-width:1180px;margin:0 auto}
.box{background:var(--box);border:1px solid var(--line);border-radius:22px;box-shadow:0 10px 28px -14px rgba(0,0,0,.55),inset 0 1px 0 rgba(255,255,255,.06)}
.head{padding:18px 16px 14px;margin-bottom:12px}
.head h1{margin:0;font-size:22px;font-weight:600;letter-spacing:-.01em}
.head .sub{margin:4px 0 12px;color:var(--t2);font-size:13px}
.ctl{display:grid;grid-template-columns:1fr;gap:8px}
.ctl input,.ctl select,.f input,.f select,.f textarea{width:100%;min-height:44px;padding:10px 14px;border-radius:14px;border:1px solid rgba(255,255,255,.16);
  background:rgba(255,255,255,.06);color:var(--t1);font:inherit;font-size:16px}
.ctl select option,.f select option{background:#2a2829;color:#fff}
.row2{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.shows{display:flex;gap:6px;overflow-x:auto;padding:10px 0 2px;scrollbar-width:none}
.shows::-webkit-scrollbar{display:none}
.shows button,.btn{flex:none;min-height:38px;padding:0 14px;border-radius:999px;border:1px solid rgba(255,255,255,.2);background:rgba(14,14,16,.95);color:#fff;font:500 13px var(--font);cursor:pointer;white-space:nowrap}
.shows button[aria-pressed="true"]{background:#f2f2f4;color:#141416;border-color:#f2f2f4}
.btn.primary{background:#f2f2f4;color:#141416;border-color:#f2f2f4;font-weight:600}
@media (pointer:coarse){.btn.primary{min-height:44px}}
.btn.danger{color:var(--red);border-color:rgba(255,125,125,.4)}
.bar{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-top:10px}
.bar .count{color:var(--t3);font-size:12.5px;margin-right:auto}
.sec{margin:18px 4px 8px;font:600 11px var(--font);letter-spacing:.09em;text-transform:uppercase;color:rgba(255,255,255,.6)}
.grid{display:grid;grid-template-columns:1fr;gap:10px}
.card{padding:14px 14px 12px}
.card h2{margin:0;font-size:16.5px;font-weight:600;line-height:1.3;overflow-wrap:anywhere}
.meta{display:flex;flex-wrap:wrap;gap:6px;margin:6px 0 0;color:var(--t2);font-size:12.5px}
.chip{display:inline-flex;align-items:center;padding:2px 9px;border-radius:999px;background:var(--chip);color:var(--t2);font-size:11.5px}
.chip.need{background:rgba(255,201,92,.14);color:var(--amber)}
.chip.crew{background:rgba(94,230,154,.14);color:var(--green)}
.who{margin-top:6px;color:var(--t2);font-size:13px}
.acts{display:grid;grid-template-columns:repeat(4,1fr);gap:6px;margin-top:12px}
.act{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3px;min-height:56px;border-radius:14px;background:rgba(255,255,255,.07);
  color:#fff;text-decoration:none;font:500 11.5px var(--font);border:1px solid transparent}
.act svg{width:20px;height:20px}
.acts.two{grid-template-columns:repeat(2,1fr)}
.cls{display:grid;gap:6px;margin-top:12px}
.cl{display:flex;align-items:center;gap:8px;min-height:40px;padding:6px 10px;border-radius:12px;background:rgba(255,255,255,.07);font-size:15px;overflow:hidden}
.cl svg{width:18px;height:18px;flex:none;opacity:.8}
.cl a,.cl>span{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:inherit;text-decoration:none;user-select:all}
.cl a:hover{text-decoration:underline}
.cl.none{opacity:.4}
.cp{flex:none;border:0;border-radius:9px;padding:4px 10px;background:rgba(255,255,255,.12);color:inherit;font:inherit;font-size:12px;cursor:pointer}
.cp:hover{background:rgba(255,255,255,.2)}
.cp:focus-visible,.cl a:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
.act:hover{background:rgba(255,255,255,.13)}
.act[aria-disabled="true"]{opacity:.32;pointer-events:none}
.act:focus-visible,.btn:focus-visible,.shows button:focus-visible,summary:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
details{margin-top:10px;border-top:1px solid var(--line);padding-top:8px}
summary{cursor:pointer;color:var(--t2);font-size:13px;min-height:32px;display:flex;align-items:center;gap:8px;list-style:none}
summary::-webkit-details-marker{display:none}
.dl{margin:6px 0 0;display:grid;gap:8px;font-size:13.5px}
.dl .k{color:var(--t3);font-size:11px;text-transform:uppercase;letter-spacing:.06em}
.dl a{color:var(--accent);text-decoration:none;overflow-wrap:anywhere}
.src{display:block;color:var(--t3);font-size:11.5px;overflow-wrap:anywhere}
.note{color:var(--t2);font-size:12.5px;white-space:pre-wrap}
.edit{margin-top:10px}
.empty{padding:28px 16px;text-align:center;color:var(--t2)}.empty p{margin:0 auto 14px;max-width:46ch;color:var(--t1)}
.msg{max-width:560px;margin:14vh auto;padding:28px 22px;text-align:center}.msg h1{font-size:20px;margin:0 0 8px}.msg p{color:var(--t2);margin:0}
dialog{width:min(640px,100vw - 16px);max-height:calc(100dvh - 24px);padding:0;border:1px solid var(--line);border-radius:22px;background:rgba(20,19,21,.98);color:var(--t1)}
dialog::backdrop{background:rgba(0,0,0,.55)}
.f{padding:18px 16px 16px;display:grid;gap:12px}
.f h2{margin:0;font-size:18px}
.f label{display:grid;gap:4px;font-size:12.5px;color:var(--t2)}
.f fieldset{border:1px solid var(--line);border-radius:16px;padding:10px;display:grid;gap:8px;margin:0}
.f legend{padding:0 6px;color:var(--t2);font-size:12.5px}
.f .line{display:grid;grid-template-columns:1fr;gap:6px;padding-bottom:8px;border-bottom:1px dashed var(--line)}
.f .line:last-of-type{border-bottom:0}
.f .x{justify-self:end;min-height:32px}
.f .foot{display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap;position:sticky;bottom:0;background:rgba(20,19,21,.98);padding-top:8px}
.f .err{color:var(--red);font-size:13px;margin:0}
.toast{position:fixed;left:50%;bottom:calc(76px + env(safe-area-inset-bottom,0px));transform:translateX(-50%);z-index:70;max-width:calc(100vw - 24px);padding:10px 16px;border-radius:14px;
  background:rgba(14,14,16,.95);border:1px solid var(--line);color:#fff;font-size:13.5px}
#ub-hub{position:fixed;left:12px;bottom:calc(12px + env(safe-area-inset-bottom,0px));z-index:45;display:flex;align-items:center;gap:8px;height:42px;padding:0 16px 0 12px;border-radius:999px;
  background:rgba(14,14,16,.95);border:1px solid rgba(255,255,255,.12);color:#fff;font:500 14px var(--font);text-decoration:none;box-shadow:0 10px 24px -10px rgba(0,0,0,.6)}
#ub-hub svg{width:16px;height:16px}
@media (min-width:700px){.ctl{grid-template-columns:2fr 1fr 1fr}.grid{grid-template-columns:repeat(2,minmax(0,1fr))}.f .line{grid-template-columns:1fr 1.4fr 1.6fr auto;align-items:end}
  .f .line.two{grid-template-columns:1.4fr 1.6fr auto}body{padding-left:24px;padding-right:24px}#ub-hub{left:22px;bottom:calc(22px + env(safe-area-inset-bottom,0px))}}
@media (min-width:1100px){.grid{grid-template-columns:repeat(3,minmax(0,1fr))}}
@media print{#ub-hub,.ctl,.shows,.bar,.acts,.edit{display:none!important}.box{background:#fff;color:#000;box-shadow:none;border-color:#ccc}body{background:#fff;color:#000}details>*{display:block}}
@media (prefers-reduced-motion:reduce){*{transition:none!important}}
</style>`;
const FONTS = `<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Poppins:wght@400;500;600;700&display=swap">`;
const APP_HEAD = `<link rel="manifest" href="/manifest.webmanifest"><link rel="apple-touch-icon" href="/apple-touch-icon.png"><meta name="apple-mobile-web-app-capable" content="yes"><meta name="theme-color" content="#1b1a1d">`;
const svg = (d: string, k: string) => `<svg data-i="${k}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
// fixed icons, cloned by the script (never built from record text)
const ICONS = `<template id="ic">${svg('<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2"/>', "call")}${svg('<rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="m4 7 8 6 8-6"/>', "mail")}${svg('<path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>', "map")}${svg('<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.6 2.6 2.6 15.4 0 18M12 3c-2.6 2.6-2.6 15.4 0 18"/>', "web")}</template>`;

function shell(lang: Lang, title: string, wall: string, body: string) {
  const bg = `<style>.glass-bg{background:${wall.startsWith("url(") ? "linear-gradient(rgba(0,0,0,.3),rgba(0,0,0,.3))," : ""}${wall}!important}</style>`;
  const back = `<a id="ub-hub" href="/hub" title="${escHtml(t(lang, "hub.ap.backTip"))}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 18l-6-6 6-6"/></svg><span>${escHtml(t(lang, "hub.ap.back"))}</span></a>`;
  return `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>${escHtml(title)}</title>${APP_HEAD}${FONTS}${STYLE}${bg}</head><body><div class="glass-bg" aria-hidden="true"></div>${body}${back}</body></html>`;
}

/** A short page instead of the directory (not allowed / not loaded). Says nothing about the businesses. */
export function subsMessage(lang: Lang, wall: string, kind: "noAccess" | "error") {
  const h = t(lang, kind === "noAccess" ? "hub.subs.noAccessTitle" : "hub.subs.errorTitle"), p = t(lang, kind === "noAccess" ? "hub.subs.noAccess" : "hub.subs.error");
  return shell(lang, t(lang, "hub.subs.meta"), wall, `<div class="wrap"><div class="box msg"><h1>${escHtml(h)}</h1><p>${escHtml(p)}</p></div></div>`);
}

export function subsPage(o: { nonce: string; lang: Lang; wall: string; rows: SubRow[]; projects: ProjectName[]; canEdit: boolean }) {
  const L = (k: keyof typeof en) => escHtml(t(o.lang, k));
  const body = `<main class="wrap">
  <section class="box head">
    <h1>${L("hub.subs.title")}</h1>
    <p class="sub">${L("hub.subs.subtitle")}</p>
    <div class="ctl">
      <input id="q" type="search" autocomplete="off" placeholder="${L("hub.subs.search")}" aria-label="${L("hub.subs.search")}">
      <select id="trade" aria-label="${L("hub.subs.tradeAria")}"><option value="">${L("hub.subs.allTrades")}</option></select>
      <select id="proj" aria-label="${L("hub.subs.projectAria")}"><option value="">${L("hub.subs.allProjects")}</option></select>
    </div>
    <div class="shows" id="shows" role="group" aria-label="${L("hub.subs.showAria")}"></div>
    <div class="bar"><span class="count" id="count" aria-live="polite"></span>${o.canEdit ? `<button type="button" class="btn primary" id="add">${L("hub.subs.add")}</button>` : ""}</div>
  </section>
  <div id="list"></div>
</main>
${ICONS}
<dialog id="dlg" aria-labelledby="dlg-h"><form class="f" id="form" method="dialog" novalidate></form></dialog>
<script type="application/json" id="subs-data">${json({ rows: o.rows, projects: o.projects, canEdit: o.canEdit })}</script>
<script type="application/json" id="subs-words">${json(words(o.lang))}</script>
<script nonce="${escHtml(o.nonce)}">${SUBS_SCRIPT}</script>`;
  return shell(o.lang, t(o.lang, "hub.subs.meta"), o.wall, body);
}

export const SUBS_SCRIPT = `(function(){
"use strict";
var D=JSON.parse(document.getElementById("subs-data").textContent), X=JSON.parse(document.getElementById("subs-words").textContent);
var has=function(o,k){return Object.prototype.hasOwnProperty.call(o,k);};
var L=function(k,v){var s=has(X,"hub.subs."+k)?X["hub.subs."+k]:k;if(v)s=String(s).replace(/\\{(\\w+)\\}/g,function(m,x){return has(v,x)?String(v[x]):m;});return s;};
var GROUPS=["sub","supplier","pro","agency","crew"];
var str=function(v){return v==null?"":String(v);};
var list=function(a){return Array.isArray(a)?a.filter(function(x){return x&&typeof x==="object";}):[];};
var isEas=function(n){return /^\\s*eas(\\s|$|\\b)/i.test(str(n));};
// EAS Framing is our payroll crew: whatever a record says, it is only ever shown under Our crew
var groupOf=function(s){return isEas(s.name)?"crew":(GROUPS.indexOf(s.group)>=0?s.group:"sub");};
var ROWS=list(D.rows).filter(function(r){return r.data&&typeof r.data==="object"&&typeof r.id==="string";});
var PROJ={};list(D.projects).forEach(function(p){PROJ[str(p.id)]=str(p.name)||str(p.id);});
var pname=function(id){return has(PROJ,id)?PROJ[id]:id;};
// ---- safe link builders: tel / mailto / maps / https only ----
var telHref=function(n){var m=str(n).split(/\\s*(?:x|ext\\.?)\\s*/i),d=m[0].replace(/[^0-9+]/g,"");return d.replace(/\\D/g,"").length>=7?"tel:"+d:null;};
var mailHref=function(a){a=str(a).trim();return /^[A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9-]{1,63}(\\.[A-Za-z0-9-]{1,63})*\\.[A-Za-z]{2,24}$/.test(a)?"mailto:"+a:null;};
var mapHref=function(t){t=str(t).trim();return t?"https://www.google.com/maps/search/?api=1&query="+encodeURIComponent(t):null;};
var webHref=function(u){u=str(u);return /^https:\\/\\/[A-Za-z0-9.-]+\\.[A-Za-z]{2,24}(:\\d{1,5})?([\\/?#][^\\s"'<>\\\\\\\`]*)?$/i.test(u)?u:null;};
// ---- tiny DOM helper: text only ----
function h(tag,attrs,kids){var e=document.createElement(tag);if(attrs)for(var k in attrs){if(!has(attrs,k)||attrs[k]==null||attrs[k]===false)continue;
  if(k==="text")e.textContent=attrs[k];else if(k==="cls")e.className=attrs[k];else if(k.slice(0,2)==="on")e.addEventListener(k.slice(2),attrs[k]);else e.setAttribute(k,attrs[k]===true?"":String(attrs[k]));}
  (kids||[]).forEach(function(c){if(c!=null)e.appendChild(typeof c==="string"?document.createTextNode(c):c);});return e;}
var icon=function(k){var s=document.querySelector('#ic svg[data-i="'+k+'"]');return s?s.cloneNode(true):null;};
function missing(s){var m=[];if(!str(s.trade))m.push("trade");if(!list(s.phones).length)m.push("phone");if(!list(s.emails).length)m.push("email");if(!list(s.addresses).length)m.push("address");if(!(s.website&&webHref(s.website.url)))m.push("website");return m;}
function hay(r){var s=r.data;return [s.name].concat(s.aliases||[],[s.trade,s.notes],list(s.contacts).map(function(c){return c.name+" "+c.role;}),
  list(s.phones).map(function(p){return p.number+" "+str(p.number).replace(/\\D/g,"");}),list(s.emails).map(function(e){return e.address;}),list(s.addresses).map(function(a){return a.text;}),
  (s.projects||[]).map(pname)).map(str).join(" ").toLowerCase();}
var q=document.getElementById("q"),selT=document.getElementById("trade"),selP=document.getElementById("proj"),shows=document.getElementById("shows"),out=document.getElementById("list"),count=document.getElementById("count");
var show="all";
function fillFilters(){
  var keepT=selT.value,keepP=selP.value;
  while(selT.options.length>1)selT.remove(1);while(selP.options.length>1)selP.remove(1);
  var trades={},projs={};ROWS.forEach(function(r){var t=str(r.data.trade).trim();if(t)trades[t]=1;(r.data.projects||[]).forEach(function(p){projs[str(p)]=1;});});
  Object.keys(trades).sort(function(a,b){return a.localeCompare(b);}).forEach(function(t){selT.appendChild(h("option",{value:t,text:t}));});
  Object.keys(projs).sort(function(a,b){return pname(a).localeCompare(pname(b),undefined,{numeric:true});}).forEach(function(p){selP.appendChild(h("option",{value:p,text:pname(p)}));});
  selT.value=keepT;selP.value=keepP;
}
function fillShows(){shows.textContent="";["all"].concat(GROUPS).forEach(function(g){shows.appendChild(h("button",{type:"button","data-show":g,"aria-pressed":String(show===g),text:L("g."+g),onclick:function(){show=g;fillShows();render();}}));});}
function act(kind,href,label){var a=h("a",{cls:"act",href:href||null,"aria-disabled":href?null:"true",target:kind==="web"||kind==="map"?"_blank":null,rel:kind==="web"||kind==="map"?"noopener noreferrer":null,"aria-label":label},[icon(kind),h("span",{text:L("a."+kind)})]);return a;}
function srcLine(s){return s?h("span",{cls:"src",text:L("from",{src:s})}):null;}
function card(r){
  var s=r.data,g=groupOf(s),ph=list(s.phones),em=list(s.emails),ad=list(s.addresses),ct=list(s.contacts),web=s.website&&webHref(s.website.url);
  var meta=h("div",{cls:"meta"},[s.trade?h("span",{cls:"chip",text:str(s.trade)}):null,h("span",{cls:"chip"+(g==="crew"?" crew":""),text:L("one."+g)})]);
  var miss=missing(s);
  // owner 2026-12-09: show the number and the email themselves (on a computer a "Call" button does nothing), each
  // clickable plus a copy button; Map and Website stay as buttons.
  var line=function(kind,text,href,aria){return h("div",{cls:"cl"},[icon(kind),
    href?h("a",{href:href,text:text,"aria-label":aria}):h("span",{text:text}),
    h("button",{type:"button",cls:"cp","aria-label":L("a.copy")+": "+text,title:L("a.copy"),text:L("a.copy"),"data-copy":text})]);};
  var lines=h("div",{cls:"cls"},[
    ph.length?line("call",str(ph[0].number),telHref(ph[0].number),L("a.callAria",{name:s.name,num:ph[0].number})):h("div",{cls:"cl none"},[icon("call"),h("span",{text:L("m.phone")})]),
    em.length?line("mail",str(em[0].address),mailHref(em[0].address),L("a.mailAria",{name:s.name,mail:em[0].address})):h("div",{cls:"cl none"},[icon("mail"),h("span",{text:L("m.email")})])]);
  var acts=h("div",{cls:"acts two"},[
    act("map",ad.length?mapHref(ad[0].text):null,ad.length?L("a.mapAria",{name:s.name}):L("a.none")),
    act("web",web,web?L("a.webAria",{name:s.name}):L("a.none"))]);
  var dl=h("div",{cls:"dl"});
  var item=function(k,kids){dl.appendChild(h("div",null,[h("div",{cls:"k",text:L(k)})].concat(kids)));};
  if(ph.length)item("phones",ph.map(function(p){var hr=telHref(p.number);return h("div",null,[(p.label?p.label+": ":""),hr?h("a",{href:hr,text:str(p.number)}):str(p.number),srcLine(p.source)]);}));
  if(em.length)item("emails",em.map(function(e){var hr=mailHref(e.address);return h("div",null,[hr?h("a",{href:hr,text:str(e.address)}):str(e.address),srcLine(e.source)]);}));
  if(ad.length)item("addresses",ad.map(function(a){var hr=mapHref(a.text);return h("div",null,[(a.label?a.label+": ":""),hr?h("a",{href:hr,target:"_blank",rel:"noopener noreferrer",text:str(a.text)}):str(a.text),srcLine(a.source)]);}));
  if(web)item("website",[h("div",null,[h("a",{href:web,target:"_blank",rel:"noopener noreferrer",text:web.replace(/^https:\\/\\//,"")}),srcLine(s.website.source)])]);
  if(ct.length)item("contacts",ct.map(function(c){return h("div",null,[str(c.name)+(c.role?" · "+c.role:""),srcLine(c.source)]);}));
  if((s.projects||[]).length)item("projects",[h("div",{text:s.projects.map(pname).join(" · ")})]);
  if(Array.isArray(s.aliases)&&s.aliases.length)item("aliases",[h("div",{text:(s.aliases||[]).map(str).join(" · ")})]);
  if(s.notes)item("notes",[h("div",{cls:"note",text:str(s.notes)})]);
  if(miss.length)item("needs",[h("div",{cls:"meta"},miss.map(function(m){return h("span",{cls:"chip need",text:L("m."+m)});}))]);
  var who=ct.length?h("div",{cls:"who",text:str(ct[0].name)+(ct[0].role?" · "+ct[0].role:"")}):null;
  var kids=[h("h2",{text:str(s.name)}),meta,who,lines,acts,h("details",null,[h("summary",{text:miss.length?L("detailsNeeds",{n:miss.length}):L("details")}),dl])];
  if(D.canEdit)kids.push(h("div",{cls:"edit"},[h("button",{type:"button",cls:"btn","data-edit":r.id,text:L("edit"),onclick:function(){openForm(r);}})]));
  return h("article",{cls:"box card","data-id":r.id,"data-group":g},kids);
}
function render(){
  var t=q.value.trim().toLowerCase(),tr=selT.value,pj=selP.value,words=t?t.split(/\\s+/):[];
  var hits=ROWS.filter(function(r){var s=r.data,g=groupOf(s);
    if(show!=="all"&&g!==show)return false;if(tr&&str(s.trade).trim()!==tr)return false;if(pj&&(s.projects||[]).indexOf(pj)<0)return false;
    if(words.length){var x=hay(r);return words.every(function(w){return x.indexOf(w)>=0||x.indexOf(w.replace(/\\D/g,""))>=0&&/\\d{3,}/.test(w);});}return true;});
  hits.sort(function(a,b){return str(a.data.name).localeCompare(str(b.data.name));});
  out.textContent="";
  GROUPS.forEach(function(g){var rs=hits.filter(function(r){return groupOf(r.data)===g;});if(!rs.length)return;
    out.appendChild(h("h2",{cls:"sec",id:"sec-"+g,text:L("g."+g)+" · "+rs.length}));out.appendChild(h("div",{cls:"grid"},rs.map(card)));});
  // nothing filtered out: say what the list is for and offer the one next step (Add business, people allowed to change it only)
  if(!hits.length)out.appendChild(ROWS.length?h("div",{cls:"box empty",text:L("none")}):h("div",{cls:"box empty"},[h("p",{text:L(D.canEdit?"empty":"emptyView")}),
    D.canEdit?h("button",{type:"button",cls:"btn primary",text:L("add"),onclick:function(){openForm(null);}}):null]));
  count.textContent=L("count",{n:hits.length,all:ROWS.length});
  window.__SUBS={shown:hits.length,all:ROWS.length,ids:hits.map(function(r){return r.id;}),crew:ROWS.filter(function(r){return groupOf(r.data)==="crew";}).map(function(r){return r.id;})};
}
// ---- edit / add (people allowed to change it only; the server and the database check again) ----
var dlg=document.getElementById("dlg"),form=document.getElementById("form"),editing=null;
function toast(m){var t=h("div",{cls:"toast",role:"status",text:m});document.body.appendChild(t);setTimeout(function(){t.remove();},4200);}
function field(lbl,name,val,type){return h("label",null,[lbl,h("input",{name:name,type:type||"text",value:str(val),autocomplete:"off"})]);}
function lines(kind,cols,items){
  var fs=h("fieldset",{"data-kind":kind},[h("legend",{text:L("f."+kind)})]);
  var add=function(it){var line=h("div",{cls:"line"+(cols.length===2?" two":"")},cols.map(function(c){return h("label",null,[L("f."+c),h("input",{"data-k":c,value:str(it&&it[c]),autocomplete:"off"})]);})
    .concat([h("button",{type:"button",cls:"btn x",text:L("f.remove"),onclick:function(){line.remove();}})]));fs.insertBefore(line,more);};
  var more=h("button",{type:"button",cls:"btn",text:L("f.addLine"),onclick:function(){add(null);}});fs.appendChild(more);
  (items||[]).forEach(add);if(!(items||[]).length)add(null);return fs;}
function openForm(r){
  editing=r;var s=r?r.data:{group:"sub"};form.textContent="";
  var g=h("select",{name:"group"},GROUPS.map(function(x){return h("option",{value:x,text:L("one."+x)});}));g.value=groupOf(s);
  var web=h("fieldset",{"data-kind":"web1"},[h("legend",{text:L("f.website")}),h("div",{cls:"line two"},[h("label",null,[L("f.url"),h("input",{"data-k":"url",value:str(s.website&&s.website.url),inputmode:"url",autocomplete:"off"})]),h("label",null,[L("f.source"),h("input",{"data-k":"source",value:str(s.website&&s.website.source),autocomplete:"off"})])])]);
  var projBox=h("fieldset",null,[h("legend",{text:L("projects")})].concat(Object.keys(PROJ).sort(function(a,b){return PROJ[a].localeCompare(PROJ[b],undefined,{numeric:true});}).map(function(p){
    return h("label",{style:"display:flex;gap:8px;align-items:center"},[h("input",{type:"checkbox","data-proj":p,checked:(s.projects||[]).indexOf(p)>=0}),PROJ[p]]);})));
  form.appendChild(h("h2",{id:"dlg-h",text:r?L("f.editTitle",{name:s.name}):L("f.addTitle")}));
  [field(L("f.company"),"name",s.name),h("label",null,[L("f.group"),g]),field(L("f.trade"),"trade",s.trade),field(L("f.aliases"),"aliases",(s.aliases||[]).join("; ")),
   lines("phones",["label","number","source"],list(s.phones)),lines("emails",["address","source"],list(s.emails)),lines("addresses",["label","text","source"],list(s.addresses)),web,
   lines("contacts",["name","role","source"],list(s.contacts)),projBox,h("label",null,[L("notes"),h("textarea",{name:"notes",rows:"3",text:str(s.notes)})]),
   h("p",{cls:"f-hint note",text:L("f.hint")}),h("p",{cls:"err",id:"f-err",role:"alert"})].forEach(function(e){form.appendChild(e);});
  var foot=h("div",{cls:"foot"},[r?h("button",{type:"button",cls:"btn danger",id:"f-del",text:L("f.delete"),onclick:del}):null,h("button",{type:"button",cls:"btn",text:L("f.cancel"),onclick:function(){dlg.close();}}),
    h("button",{type:"submit",cls:"btn primary",id:"f-save",text:L("f.save")})]);
  form.appendChild(foot);dlg.showModal();form.querySelector('input[name="name"]').focus();
}
function rowsOf(kind){return Array.prototype.map.call(form.querySelectorAll('fieldset[data-kind="'+kind+'"] .line'),function(line){var o={};line.querySelectorAll("input[data-k]").forEach(function(i){o[i.dataset.k]=i.value.trim();});return o;});}
function collect(){var v=function(n){var e=form.querySelector('[name="'+n+'"]');return e?e.value.trim():"";};var w=rowsOf("web1")[0]||{};
  return {name:v("name"),group:v("group"),trade:v("trade"),aliases:v("aliases").split(/\\s*;\\s*/).filter(Boolean),phones:rowsOf("phones").filter(function(x){return x.number;}),
    emails:rowsOf("emails").filter(function(x){return x.address;}),addresses:rowsOf("addresses").filter(function(x){return x.text;}),website:w.url?{url:w.url,source:w.source||""}:null,
    contacts:rowsOf("contacts").filter(function(x){return x.name;}),projects:Array.prototype.filter.call(form.querySelectorAll("input[data-proj]"),function(c){return c.checked;}).map(function(c){return c.dataset.proj;}),notes:v("notes")};}
function send(body){var b=form.querySelectorAll("button");b.forEach(function(x){x.disabled=true;});var err=document.getElementById("f-err");err.textContent="";
  return fetch("/api/hub/subs",{method:"POST",credentials:"same-origin",headers:{"content-type":"application/json"},body:JSON.stringify(body)})
    .then(function(r){return r.json().catch(function(){return {};}).then(function(j){if(!r.ok)throw {status:r.status,msg:j&&j.error};return j;});})
    .catch(function(e){err.textContent=e&&e.status===409?L("conflict"):(e&&e.msg?String(e.msg):L("saveFail"));throw e;})
    .finally(function(){b.forEach(function(x){x.disabled=false;});});}
function apply(j){var i=ROWS.findIndex(function(r){return r.id===j.id;});if(j.deleted){if(i>=0)ROWS.splice(i,1);}else if(i>=0)ROWS[i]={id:j.id,data:j.data};else ROWS.push({id:j.id,data:j.data});fillFilters();render();}
form.addEventListener("submit",function(e){e.preventDefault();var data=collect();if(!data.name){document.getElementById("f-err").textContent=L("f.nameNeeded");return;}
  send({id:editing?editing.id:null,base:editing?Number(editing.data.rev)||0:null,data:data}).then(function(j){dlg.close();apply(j);toast(L("saved"));},function(){});});
function del(){if(!editing||!confirm(L("f.deleteConfirm",{name:editing.data.name})))return;
  send({id:editing.id,base:Number(editing.data.rev)||0,op:"delete"}).then(function(j){dlg.close();apply({id:editing.id,deleted:true});toast(L("deleted"));},function(){});}
// copy a number or email (works on a computer where tel: does nothing); textContent only
document.addEventListener("click",function(e){var b=e.target&&e.target.closest&&e.target.closest("button.cp");if(!b)return;var v=b.getAttribute("data-copy")||"";
  var ok=function(){b.textContent=L("a.copied");setTimeout(function(){b.textContent=L("a.copy");},1500);};
  if(navigator.clipboard&&navigator.clipboard.writeText)navigator.clipboard.writeText(v).then(ok,function(){});});
var addBtn=document.getElementById("add");if(addBtn)addBtn.addEventListener("click",function(){openForm(null);});
// ---- filters ----
var sp=new URLSearchParams(location.search);
fillFilters();fillShows();
if(sp.get("q"))q.value=sp.get("q").slice(0,100);if(sp.get("trade"))selT.value=sp.get("trade");if(sp.get("project"))selP.value=sp.get("project");
if(GROUPS.indexOf(sp.get("show"))>=0){show=sp.get("show");fillShows();}
var keep=function(){var u=new URL(location.href);[["q",q.value.trim()],["trade",selT.value],["project",selP.value],["show",show==="all"?"":show]].forEach(function(p){if(p[1])u.searchParams.set(p[0],p[1]);else u.searchParams.delete(p[0]);});history.replaceState(null,"",u.pathname+u.search);};
q.addEventListener("input",function(){render();keep();});selT.addEventListener("change",function(){render();keep();});selP.addEventListener("change",function(){render();keep();});
shows.addEventListener("click",keep);
render();
})();`;
