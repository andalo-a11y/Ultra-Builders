// "Leads" (plan docs/plans/leads.md, owner OK 2026-12-14; DATA-MAP §8as): the company's list of projects we could build,
// the people on them and what happens next. Owner / admin / office only (0055); route src/app/hub/leads/route.ts,
// saves /api/hub/leads (src/lib/leads-core.ts). Loaded once from Notion by scripts/leads-import.mjs.
//   - phone first: search, "+ New lead", tabs List / Board / Contacts / Inbox, filters (stage, town, type, how we heard,
//     who follows up, architect / firm, has architect, score 7+, next date past);
//   - List: one card per lead (title, stage, town, score, who follows up, next date in red when past, how we heard,
//     last activity); Board: the stage columns, drag a card to change its stage (asks first for Won / Lost / Not a fit;
//     phones press and hold, a quick swipe still scrolls);
//   - the lead card (a side sheet; full screen on a phone): stage, score, next step and date, lot / address and the
//     evidence links, the people with their business email and phone and where we got them, the architect with the
//     firm's other leads, the timeline of dated notes, add a note, change the stage, edit;
//   - Contacts: one card per architect, planner, agent or lender, with every lead linked to them;
//   - Inbox: proposals from email and the weekly research come in the next step (phase 2), so it only says so.
// Saves send the record's version; a card someone else changed in the meantime is refused (409), never overwritten.
// Motion: docs/design/MOTION.md tokens (copied: this stand-alone page doesn't load globals.css). Tab switches and
// filtering don't move; the card sheet slides in on the drawer curve; a dropped card settles with --dur-move.
// Built with textContent / createElement only (no raw-HTML sinks); links are tel:, mailto: and https only.
import { HUB_FONTS_LINK } from "@/lib/fonts";
import { t, type Lang } from "@/lib/i18n";
import en from "@/lib/i18n/en";
import { CLOSED_STAGES, CONFIRM_STAGES, CONTACT_KINDS, OPEN_STAGES, SOURCES, STAGES, TYPES, type Lead, type LeadContact } from "@/lib/leads-core";

export const LEADS_PATH = "/hub/leads";
export type Row = { id: string; v: number; data: Lead | LeadContact };

const json = (v: unknown) => JSON.stringify(v).replace(/</g, "\\u003c").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");
const escHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const words = (lang: Lang) => Object.fromEntries(Object.keys(en).filter((k) => k.startsWith("hub.leads.")).map((k) => [k, t(lang, k as keyof typeof en)]));

const STYLE = `<style>
:root{color-scheme:dark;--t1:rgba(255,255,255,.96);--t2:rgba(255,255,255,.7);--t3:rgba(255,255,255,.5);--line:rgba(255,255,255,.12);
  --box:rgba(20,19,21,.95);--chip:rgba(255,255,255,.08);--accent:#6aa8ff;--amber:#ffc95c;--green:#5ee69a;--red:#ff7d7d;
  --font:"Poppins",ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;
  /* the motion tokens of src/app/globals.css (docs/design/MOTION.md); this page doesn't load globals.css */
  --ease-out:cubic-bezier(0.23,1,0.32,1);--ease-in-out:cubic-bezier(0.77,0,0.175,1);--ease-drawer:cubic-bezier(0.32,0.72,0,1);
  --dur-press:120ms;--dur-pop:180ms;--dur-out:120ms;--dur-panel:280ms;--dur-panel-out:200ms;--dur-move:220ms}
*{box-sizing:border-box}
html,body{margin:0}
body{background:#1c1a19;color:var(--t1);font:14px/1.45 var(--font);-webkit-font-smoothing:antialiased;
  padding:max(12px,env(safe-area-inset-top,0px)) max(12px,env(safe-area-inset-right,0px)) calc(84px + env(safe-area-inset-bottom,0px)) max(12px,env(safe-area-inset-left,0px))}
.glass-bg{position:fixed;inset:0;z-index:-1;pointer-events:none;background:#1c1a19}
[hidden]{display:none!important}
.wrap{max-width:1280px;margin:0 auto}
.box{background:var(--box);border:1px solid var(--line);border-radius:22px;box-shadow:0 10px 28px -14px rgba(0,0,0,.55),inset 0 1px 0 rgba(255,255,255,.06)}
.head{padding:18px 16px 14px;margin-bottom:12px}
.head h1{margin:0;font-size:22px;font-weight:600;letter-spacing:-.01em}
.head .sub{margin:4px 0 12px;color:var(--t2);font-size:13px}
.top{display:grid;grid-template-columns:1fr auto;gap:8px;align-items:center}
input,select,textarea{font:inherit}
.top input,.filters select,.f input,.f select,.f textarea,.note-f textarea,.note-f input,.stage-f select{width:100%;min-height:44px;padding:10px 14px;border-radius:14px;border:1px solid rgba(255,255,255,.16);
  background:rgba(255,255,255,.06);color:var(--t1);font-size:16px}
select option{background:#2a2829;color:#fff}
.tabs{display:flex;gap:6px;overflow-x:auto;padding:12px 0 2px;scrollbar-width:none}
.tabs::-webkit-scrollbar,.chips::-webkit-scrollbar{display:none}
.tabs button,.chips button,.btn{flex:none;min-height:44px;padding:0 14px;border-radius:999px;border:1px solid rgba(255,255,255,.2);background:rgba(14,14,16,.95);color:#fff;font:500 13px var(--font);cursor:pointer;white-space:nowrap;
  transition:transform var(--dur-press) var(--ease-out),background-color var(--dur-press) ease}
.tabs button:active,.chips button:active,.btn:active{transform:scale(.97)}
.tabs button[aria-selected="true"],.chips button[aria-pressed="true"]{background:#f2f2f4;color:#141416;border-color:#f2f2f4}
.btn.primary{background:#f2f2f4;color:#141416;border-color:#f2f2f4;font-weight:600;min-height:44px}
.btn.danger{color:var(--red);border-color:rgba(255,125,125,.4)}
.btn.small{min-height:32px;padding:0 12px;font-size:12.5px}
.filters{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:10px}
.chips{display:flex;gap:6px;overflow-x:auto;padding:10px 0 0;scrollbar-width:none}
.bar{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-top:10px}
.bar .count{color:var(--t3);font-size:12.5px;margin-right:auto}
.list{display:grid;grid-template-columns:1fr;gap:10px}
.lrow{padding:14px 14px 12px;cursor:pointer;text-align:left;width:100%;color:inherit;font:inherit}
.lrow:focus-visible,.bcard:focus-visible,.btn:focus-visible,.tabs button:focus-visible,.chips button:focus-visible,a:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
.lrow h2,.ccard h2{margin:0;font-size:16px;font-weight:600;line-height:1.3;overflow-wrap:anywhere}
.meta{display:flex;flex-wrap:wrap;gap:6px;margin:6px 0 0;color:var(--t2);font-size:12.5px;align-items:center}
.chip{display:inline-flex;align-items:center;padding:2px 9px;border-radius:999px;background:var(--chip);color:var(--t2);font-size:11.5px}
.chip.st{color:#fff;background:rgba(106,168,255,.22)}
.chip.st[data-s="meeting"],.chip.st[data-s="proposal"]{background:rgba(94,230,154,.2)}
.chip.st[data-s="won"]{background:rgba(94,230,154,.38)}
.chip.st[data-s="lost"],.chip.st[data-s="notfit"]{background:rgba(255,255,255,.1);color:var(--t2)}
.chip.st[data-s="nurture"]{background:rgba(255,201,92,.18)}
.chip.dup,.chip.need{background:rgba(255,201,92,.14);color:var(--amber)}
.chip.sc{font-variant-numeric:tabular-nums}
.facts{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:4px 12px;margin-top:8px;font-size:12.5px;color:var(--t2)}
.facts b{display:block;color:var(--t3);font-weight:500;font-size:11px;text-transform:uppercase;letter-spacing:.05em}
.facts span{overflow-wrap:anywhere}
.past{color:var(--red)!important;font-weight:600}
.nextstep{margin:8px 0 0;font-size:13px;color:var(--t1);display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.empty{padding:28px 16px;text-align:center;color:var(--t2)}.empty p{margin:0 auto 14px;max-width:52ch;color:var(--t1)}
.msg{max-width:560px;margin:14vh auto;padding:28px 22px;text-align:center}.msg h1{font-size:20px;margin:0 0 8px}.msg p{color:var(--t2);margin:0}
/* board */
.board{display:flex;gap:10px;overflow-x:auto;padding-bottom:10px;scroll-snap-type:x proximity;-webkit-overflow-scrolling:touch}
.col{flex:none;width:min(82vw,290px);display:flex;flex-direction:column;max-height:calc(100dvh - 150px);padding:10px;scroll-snap-align:start;
  transition:border-color var(--dur-pop) var(--ease-out),background-color var(--dur-pop) var(--ease-out)}
.col.closed{width:min(60vw,200px)}
.col h3{margin:2px 4px 8px;font:600 11px var(--font);letter-spacing:.09em;text-transform:uppercase;color:rgba(255,255,255,.7);display:flex;justify-content:space-between}
.col .cb{display:flex;flex-direction:column;gap:8px;overflow-y:auto;min-height:60px;flex:1}
.col.over{border-color:rgba(94,230,154,.6);background:rgba(28,40,33,.95)}
.col .drop{color:var(--t3);font-size:12px;text-align:center;padding:14px 6px;border:1px dashed var(--line);border-radius:14px}
.col .cb:has(.ph) .drop{display:none}
.bcard{padding:10px 12px;border-radius:14px;background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.08);cursor:grab;touch-action:pan-x pan-y;-webkit-user-select:none;user-select:none;-webkit-touch-callout:none}
.bcard .t{font-weight:600;font-size:13.5px;line-height:1.3;overflow-wrap:anywhere}
.bcard .s{color:var(--t2);font-size:12px;margin-top:4px;display:flex;gap:8px;flex-wrap:wrap}
.bcard.src{display:none!important}
.bcard.lifted{position:fixed!important;z-index:1000;margin:0;pointer-events:none;cursor:grabbing;box-shadow:0 26px 54px -16px rgba(0,0,0,.8),0 0 0 2px rgba(106,168,255,.6);background:rgba(30,29,33,.98);rotate:1deg;scale:1.03}
.ph{border:2px dashed rgba(94,230,154,.85);background:rgba(94,230,154,.07);border-radius:14px;flex:none}
body.dragging,body.dragging *{cursor:grabbing!important}
body.dragging .board{scroll-snap-type:none}
/* contacts */
.cgrid{display:grid;grid-template-columns:1fr;gap:10px}
.ccard{padding:14px}
.cl{display:flex;align-items:center;gap:8px;margin-top:6px;font-size:14px;overflow:hidden}
.cl a{color:var(--accent);text-decoration:none;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.cl a:hover{text-decoration:underline}
.linkbtn{background:none;border:0;padding:4px 0;color:var(--accent);font:inherit;font-size:13px;cursor:pointer;text-align:left}
.linkbtn:hover{text-decoration:underline}
.src{display:block;color:var(--t3);font-size:11.5px;overflow-wrap:anywhere}
/* the lead card: side sheet (computer), full screen (phone) */
dialog{color:var(--t1);border:1px solid var(--line);background:rgba(20,19,21,.98);padding:0}
dialog::backdrop{background:rgba(0,0,0,.55)}
dialog.sheet{position:fixed;inset:0 0 0 auto;margin:0;width:min(580px,100vw);max-width:100vw;height:100dvh;max-height:100dvh;border-radius:22px 0 0 22px;overflow-y:auto}
dialog.sheet[open]{animation:sheetin var(--dur-panel) var(--ease-drawer)}
dialog.sheet.out{animation:sheetout var(--dur-panel-out) var(--ease-out) forwards}
@keyframes sheetin{from{transform:translateX(40px);opacity:0}to{transform:none;opacity:1}}
@keyframes sheetout{to{transform:translateX(40px);opacity:0}}
dialog.form{width:min(680px,100vw - 16px);max-height:calc(100dvh - 24px);border-radius:22px}
dialog.form[open]{animation:popin var(--dur-pop) var(--ease-out)}
@keyframes popin{from{transform:scale(.96);opacity:0}to{transform:none;opacity:1}}
.sh{padding:16px 16px 24px;display:grid;gap:14px}
.sh-top{display:flex;gap:8px;align-items:flex-start;position:sticky;top:0;background:rgba(20,19,21,.98);padding:16px 16px 10px;margin:-16px -16px 0;z-index:2;border-bottom:1px solid var(--line)}
.sh-top h2{margin:0;font-size:19px;line-height:1.3;flex:1;overflow-wrap:anywhere}
.sec{margin:0 0 6px;font:600 11px var(--font);letter-spacing:.09em;text-transform:uppercase;color:rgba(255,255,255,.6)}
.part{border-top:1px solid var(--line);padding-top:12px}
.person{padding:8px 0;border-bottom:1px dashed var(--line)}.person:last-child{border-bottom:0}
.tl{list-style:none;margin:0;padding:0;display:grid;gap:10px}
.tl li{display:grid;grid-template-columns:86px 1fr;gap:8px;font-size:13.5px}
.tl time{color:var(--t3);font-variant-numeric:tabular-nums;font-size:12.5px}
.tl .k{color:var(--t3);font-size:11px;text-transform:uppercase;letter-spacing:.05em;margin-right:6px}
.tl .by{color:var(--t3);font-size:11.5px}
.tl .x{white-space:pre-wrap;overflow-wrap:anywhere}
.note-f,.stage-f{display:grid;gap:8px}
.note-f .row{display:grid;grid-template-columns:1fr auto;gap:8px}
.stage-f{grid-template-columns:1fr auto;align-items:center}
.f{padding:18px 16px 16px;display:grid;gap:12px}
.f h2{margin:0;font-size:18px}
.f label{display:grid;gap:4px;font-size:12.5px;color:var(--t2)}
.f .two{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.f fieldset{border:1px solid var(--line);border-radius:16px;padding:10px;display:grid;gap:8px;margin:0}
.f legend{padding:0 6px;color:var(--t2);font-size:12.5px}
.f .checks{display:grid;grid-template-columns:1fr 1fr;gap:6px}
.f .checks label{display:flex;gap:8px;align-items:center;font-size:14px;color:var(--t1)}
.f .checks input{width:20px;height:20px;min-height:0}
.f .line{display:grid;grid-template-columns:1fr;gap:6px;padding-bottom:8px;border-bottom:1px dashed var(--line)}
.f .line:last-of-type{border-bottom:0}
.f .foot{display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap;position:sticky;bottom:0;background:rgba(20,19,21,.98);padding-top:8px}
.f .err,.note-f .err{color:var(--red);font-size:13px;margin:0}
.hint{color:var(--t3);font-size:12px;margin:0}
.toast{position:fixed;left:50%;bottom:calc(76px + env(safe-area-inset-bottom,0px));transform:translateX(-50%);z-index:2000;max-width:calc(100vw - 24px);padding:10px 16px;border-radius:14px;
  background:rgba(14,14,16,.95);border:1px solid var(--line);color:#fff;font-size:13.5px;animation:popin var(--dur-pop) var(--ease-out)}
.lay-live{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
#ub-hub{position:fixed;left:12px;bottom:calc(12px + env(safe-area-inset-bottom,0px));z-index:45;display:flex;align-items:center;gap:8px;height:42px;padding:0 16px 0 12px;border-radius:999px;
  background:rgba(14,14,16,.95);border:1px solid rgba(255,255,255,.12);color:#fff;font:500 14px var(--font);text-decoration:none;box-shadow:0 10px 24px -10px rgba(0,0,0,.6)}
#ub-hub svg{width:16px;height:16px}
@media (max-width:699px){dialog.sheet{width:100vw;border-radius:0;inset:0}
  @keyframes sheetin{from{transform:translateY(32px);opacity:0}to{transform:none;opacity:1}}
  @keyframes sheetout{to{transform:translateY(32px);opacity:0}}}
@media (min-width:700px){.filters{grid-template-columns:repeat(3,minmax(0,1fr))}.list,.cgrid{grid-template-columns:repeat(2,minmax(0,1fr))}.f .line{grid-template-columns:repeat(3,minmax(0,1fr)) auto;align-items:end}
  .f .line.ev{grid-template-columns:2fr 1fr auto}.f .line.ph2{grid-template-columns:1fr 1.4fr 1.6fr auto}.f .line.em2{grid-template-columns:1.4fr 1.6fr auto}
  body{padding-left:24px;padding-right:24px}#ub-hub{left:22px;bottom:calc(22px + env(safe-area-inset-bottom,0px))}}
@media (min-width:1100px){.filters{grid-template-columns:repeat(6,minmax(0,1fr))}.list,.cgrid{grid-template-columns:repeat(3,minmax(0,1fr))}}
@media (hover:hover) and (pointer:fine){.lrow:hover,.bcard:hover{border-color:rgba(255,255,255,.24)}}
@media print{#ub-hub,.top,.tabs,.filters,.chips,.bar{display:none!important}.box{background:#fff;color:#000;box-shadow:none;border-color:#ccc}body{background:#fff;color:#000}}
@media (prefers-reduced-motion:reduce){*{animation:none!important;transition:background-color var(--dur-press) ease!important}.bcard.lifted{rotate:none;scale:none}.tabs button:active,.chips button:active,.btn:active{transform:none}}
</style>`;
const APP_HEAD = `<link rel="manifest" href="/manifest.webmanifest"><link rel="apple-touch-icon" href="/apple-touch-icon.png"><meta name="apple-mobile-web-app-capable" content="yes"><meta name="theme-color" content="#1b1a1d">`;

function shell(lang: Lang, title: string, wall: string, body: string) {
  const bg = `<style>.glass-bg{background:${wall.startsWith("url(") ? "linear-gradient(rgba(0,0,0,.3),rgba(0,0,0,.3))," : ""}${wall}!important}</style>`;
  const back = `<a id="ub-hub" href="/hub" title="${escHtml(t(lang, "hub.ap.backTip"))}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 18l-6-6 6-6"/></svg><span>${escHtml(t(lang, "hub.ap.back"))}</span></a>`;
  return `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>${escHtml(title)}</title>${APP_HEAD}${HUB_FONTS_LINK}${STYLE}${bg}</head><body><div class="glass-bg" aria-hidden="true"></div>${body}${back}</body></html>`;
}

/** A short page instead of the leads (not allowed / not loaded). Says nothing about any lead. */
export function leadsMessage(lang: Lang, wall: string, kind: "noAccess" | "error") {
  const h = t(lang, kind === "noAccess" ? "hub.leads.noAccessTitle" : "hub.leads.errorTitle"), p = t(lang, kind === "noAccess" ? "hub.leads.noAccess" : "hub.leads.error");
  return shell(lang, t(lang, kind === "noAccess" ? "hub.leads.noAccessTitle" : "hub.leads.meta"), wall, `<div class="wrap"><div class="box msg"><h1>${escHtml(h)}</h1><p>${escHtml(p)}</p></div></div>`);
}

export function leadsPage(o: { nonce: string; lang: Lang; wall: string; leads: Row[]; contacts: Row[]; today: string; me: string }) {
  const L = (k: keyof typeof en) => escHtml(t(o.lang, k));
  const body = `<main class="wrap">
  <section class="box head">
    <h1>${L("hub.leads.title")}</h1>
    <p class="sub">${L("hub.leads.subtitle")}</p>
    <div class="top">
      <input id="q" type="search" autocomplete="off" placeholder="${L("hub.leads.search")}" aria-label="${L("hub.leads.search")}">
      <button type="button" class="btn primary" id="add">${L("hub.leads.add")}</button>
    </div>
    <div class="tabs" id="tabs" role="tablist" aria-label="${L("hub.leads.viewAria")}"></div>
    <div class="filters" id="filters">
      <select id="f-stage" aria-label="${L("hub.leads.f.stage")}"></select>
      <select id="f-town" aria-label="${L("hub.leads.f.town")}"></select>
      <select id="f-type" aria-label="${L("hub.leads.f.type")}"></select>
      <select id="f-source" aria-label="${L("hub.leads.f.source")}"></select>
      <select id="f-owner" aria-label="${L("hub.leads.f.owner")}"></select>
      <select id="f-firm" aria-label="${L("hub.leads.f.firm")}"></select>
    </div>
    <div class="chips" id="chips" role="group" aria-label="${L("hub.leads.chipsAria")}"></div>
    <div class="bar"><span class="count" id="count" aria-live="polite"></span></div>
  </section>
  <div id="out"></div>
</main>
<dialog id="card" class="sheet" aria-labelledby="card-h"></dialog>
<dialog id="dlg" class="form" aria-labelledby="dlg-h"><form class="f" id="form" method="dialog" novalidate></form></dialog>
<script type="application/json" id="leads-data">${json({ leads: o.leads, contacts: o.contacts, today: o.today, me: o.me,
    stages: STAGES, open: OPEN_STAGES, closed: CLOSED_STAGES, confirm: CONFIRM_STAGES, types: TYPES, sources: SOURCES, kinds: CONTACT_KINDS })}</script>
<script type="application/json" id="leads-words">${json(words(o.lang))}</script>
<script nonce="${escHtml(o.nonce)}">${LEADS_SCRIPT}</script>`;
  return shell(o.lang, t(o.lang, "hub.leads.meta"), o.wall, body);
}

// The page script. String.raw: backslashes are written once. No backticks or dollar-brace inside (template literal).
export const LEADS_SCRIPT = String.raw`(function(){
"use strict";
var D=JSON.parse(document.getElementById("leads-data").textContent), X=JSON.parse(document.getElementById("leads-words").textContent);
var has=function(o,k){return Object.prototype.hasOwnProperty.call(o,k);};
var L=function(k,v){var s=has(X,"hub.leads."+k)?X["hub.leads."+k]:k;if(v)s=String(s).replace(/\{(\w+)\}/g,function(m,x){return has(v,x)?String(v[x]):m;});return s;};
var Ln=function(k,n,v){var o={n:n};if(v)for(var x in v)o[x]=v[x];return L(k+(n===1?".one":".other"),o);};
var str=function(v){return v==null?"":String(v);};
var list=function(a){return Array.isArray(a)?a.filter(function(x){return x&&typeof x==="object";}):[];};
var rowsOf=function(a){return list(a).filter(function(r){return typeof r.id==="string"&&r.data&&typeof r.data==="object";}).map(function(r){return {id:r.id,v:Number(r.v)||0,data:r.data};});};
var LEADS=rowsOf(D.leads), CONTACTS=rowsOf(D.contacts), TODAY=str(D.today), STAGES=D.stages, OPEN=D.open, CLOSED=D.closed, CONFIRM=D.confirm;
var reduce=function(){return matchMedia("(prefers-reduced-motion: reduce)").matches;};
var tok=function(n,fb){var v=getComputedStyle(document.documentElement).getPropertyValue(n).trim();return v||fb;};
var ms=function(n,fb){var v=parseFloat(tok(n,""));return isNaN(v)?fb:v;};
// ---- safe link builders: tel / mailto / https only ----
var telHref=function(n){var m=str(n).split(/\s*(?:x|ext\.?)\s*/i),d=m[0].replace(/[^0-9+]/g,"");return d.replace(/\D/g,"").length>=7?"tel:"+d:null;};
var mailHref=function(a){a=str(a).trim();return /^[A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9-]{1,63}(\.[A-Za-z0-9-]{1,63})*\.[A-Za-z]{2,24}$/.test(a)?"mailto:"+a:null;};
var webHref=function(u){u=str(u);return /^https:\/\/[A-Za-z0-9.-]+\.[A-Za-z]{2,24}(:\d{1,5})?([\/?#][^\s"'<>\\]*)?$/i.test(u)?u:null;};
var mapHref=function(t){t=str(t).trim();return t?"https://www.google.com/maps/search/?api=1&query="+encodeURIComponent(t.slice(0,200)):null;};
// ---- tiny DOM helper: text only ----
function h(tag,attrs,kids){var e=document.createElement(tag);if(attrs)for(var k in attrs){if(!has(attrs,k)||attrs[k]==null||attrs[k]===false)continue;
  if(k==="text")e.textContent=attrs[k];else if(k==="cls")e.className=attrs[k];else if(k.slice(0,2)==="on")e.addEventListener(k.slice(2),attrs[k]);else e.setAttribute(k,attrs[k]===true?"":String(attrs[k]));}
  (kids||[]).forEach(function(c){if(c!=null&&c!==false)e.appendChild(typeof c==="string"?document.createTextNode(c):c);});return e;}
var live=h("div",{cls:"lay-live","aria-live":"polite"});document.body.appendChild(live);
var say=function(t){live.textContent="";setTimeout(function(){live.textContent=t;},30);};
function toast(m){var t=h("div",{cls:"toast",role:"status",text:m});document.body.appendChild(t);setTimeout(function(){t.remove();},4200);}
// ---- lead helpers ----
var score=function(l){return (l.ownsLot?3:0)+(l.budgetFits?3:0)+(l.startsSoon?2:0)+(l.hasArchitect?2:0);};
var stageName=function(s){return STAGES.indexOf(s)>=0?L("st."+s):str(s);};
var isClosed=function(s){return CLOSED.indexOf(s)>=0;};
var contactById=function(id){for(var i=0;i<CONTACTS.length;i++)if(CONTACTS[i].id===id)return CONTACTS[i];return null;};
var leadById=function(id){for(var i=0;i<LEADS.length;i++)if(LEADS[i].id===id)return LEADS[i];return null;};
var lastAct=function(l){var d="";list(l.timeline).forEach(function(x){if(str(x.date)>d)d=str(x.date);});var u=str(l.updatedAt).slice(0,10);return u>d?u:d;};
var isPast=function(l){return !!l.nextDate&&!isClosed(l.stage)&&str(l.nextDate)<TODAY;};
var linked=function(l){var s={};(l.contactIds||[]).forEach(function(c){s[c]=1;});if(l.architectId)s[l.architectId]=1;list(l.people).forEach(function(p){if(p.contactId)s[p.contactId]=1;});return Object.keys(s);};
var leadsOf=function(cid){return LEADS.filter(function(r){return linked(r.data).indexOf(cid)>=0;});};
var fmtDate=function(d){d=str(d);if(!/^\d{4}-\d{2}-\d{2}$/.test(d))return d;try{return new Date(d+"T12:00:00Z").toLocaleDateString(document.documentElement.lang==="es"?"es-US":"en-US",{month:"short",day:"numeric",year:"numeric",timeZone:"UTC"});}catch(e){return d;}};
function hay(r){var l=r.data,a=l.architectId&&contactById(l.architectId);
  return [l.title,l.lot,l.town,l.contactRoute,l.referredBy,l.nextStep,l.owner,a?a.data.name+" "+a.data.firm:""].concat(
    list(l.people).map(function(p){return [p.name,p.role,p.firm,p.email,p.phone,str(p.phone).replace(/\D/g,"")].join(" ");}),
    list(l.timeline).map(function(x){return x.text;})).map(str).join(" ").toLowerCase();}
function chay(r){var c=r.data;return [c.name,c.firm,c.notes,c.kind].concat(list(c.emails).map(function(e){return e.address;}),list(c.phones).map(function(p){return p.number+" "+str(p.number).replace(/\D/g,"");})).map(str).join(" ").toLowerCase();}
// ---- state, from the address bar ----
var sp=new URLSearchParams(location.search);
var VIEWS=["list","board","contacts","inbox"];
var S={view:VIEWS.indexOf(sp.get("view"))>=0?sp.get("view"):"list",q:str(sp.get("q")).slice(0,100),stage:str(sp.get("stage"))||"open",town:str(sp.get("town")),type:str(sp.get("type")),source:str(sp.get("source")),
  owner:str(sp.get("owner")),firm:str(sp.get("firm")),arch:sp.get("arch")==="1",hi:sp.get("hi")==="1",past:sp.get("past")==="1"};
var q=document.getElementById("q"),out=document.getElementById("out"),count=document.getElementById("count"),tabs=document.getElementById("tabs"),chips=document.getElementById("chips"),addBtn=document.getElementById("add");
var sel={stage:document.getElementById("f-stage"),town:document.getElementById("f-town"),type:document.getElementById("f-type"),source:document.getElementById("f-source"),owner:document.getElementById("f-owner"),firm:document.getElementById("f-firm")};
q.value=S.q;
function keep(){var u=new URL(location.href);[["view",S.view==="list"?"":S.view],["q",S.q],["stage",S.stage==="open"?"":S.stage],["town",S.town],["type",S.type],["source",S.source],["owner",S.owner],["firm",S.firm],
  ["arch",S.arch?"1":""],["hi",S.hi?"1":""],["past",S.past?"1":""]].forEach(function(p){if(p[1])u.searchParams.set(p[0],p[1]);else u.searchParams.delete(p[0]);});history.replaceState(null,"",u.pathname+u.search+u.hash);}
function opt(s,v,t){s.appendChild(h("option",{value:v,text:t}));}
function fillFilters(){
  var keepV={};for(var k in sel)keepV[k]=S[k];
  for(var k2 in sel)sel[k2].textContent="";
  opt(sel.stage,"open",L("stage.open"));opt(sel.stage,"all",L("stage.all"));STAGES.forEach(function(s){opt(sel.stage,s,stageName(s));});opt(sel.stage,"closed",L("stage.closed"));
  var uniq=function(f){var o={};LEADS.forEach(function(r){var v=str(f(r.data)).trim();if(v)o[v]=1;});return Object.keys(o).sort(function(a,b){return a.localeCompare(b);});};
  opt(sel.town,"",L("allTowns"));uniq(function(l){return l.town;}).forEach(function(v){opt(sel.town,v,v);});
  opt(sel.type,"",L("allTypes"));D.types.forEach(function(v){opt(sel.type,v,L("ty."+v));});
  opt(sel.source,"",L("allSources"));D.sources.forEach(function(v){opt(sel.source,v,L("src."+v));});opt(sel.source,"none",L("src.none"));
  opt(sel.owner,"",L("allOwners"));uniq(function(l){return l.owner;}).forEach(function(v){opt(sel.owner,v,v);});
  opt(sel.firm,"",L("allFirms"));CONTACTS.filter(function(c){return leadsOf(c.id).length;}).sort(function(a,b){return str(a.data.name).localeCompare(str(b.data.name));}).forEach(function(c){opt(sel.firm,c.id,str(c.data.name));});
  for(var k3 in sel){sel[k3].value=keepV[k3];if(sel[k3].value!==keepV[k3]){sel[k3].value=k3==="stage"?"open":"";S[k3]=sel[k3].value;}}
}
function fillTabs(){tabs.textContent="";VIEWS.forEach(function(v){tabs.appendChild(h("button",{type:"button",role:"tab",id:"tab-"+v,"aria-selected":String(S.view===v),text:L("tab."+v),onclick:function(){S.view=v;fillTabs();render();keep();}}));});}
function fillChips(){chips.textContent="";[["arch","chip.arch"],["hi","chip.score"],["past","chip.past"]].forEach(function(c){chips.appendChild(h("button",{type:"button","data-chip":c[0],"aria-pressed":String(!!S[c[0]]),text:L(c[1]),onclick:function(){S[c[0]]=!S[c[0]];fillChips();render();keep();}}));});}
function match(r,ignoreStage){var l=r.data;
  if(!ignoreStage){if(S.stage==="open"&&isClosed(l.stage))return false;if(S.stage==="closed"&&!isClosed(l.stage))return false;if(STAGES.indexOf(S.stage)>=0&&l.stage!==S.stage)return false;}
  if(S.town&&str(l.town).trim()!==S.town)return false;if(S.type&&l.type!==S.type)return false;
  if(S.source&&(S.source==="none"?!!l.source:l.source!==S.source))return false;if(S.owner&&str(l.owner).trim()!==S.owner)return false;
  if(S.firm&&linked(l).indexOf(S.firm)<0)return false;if(S.arch&&!(l.hasArchitect||l.architectId))return false;if(S.hi&&score(l)<7)return false;if(S.past&&!isPast(l))return false;
  var w=S.q.toLowerCase().split(/\s+/).filter(Boolean);if(w.length){var x=hay(r);return w.every(function(t){return x.indexOf(t)>=0||(/\d{3,}/.test(t)&&x.indexOf(t.replace(/\D/g,""))>=0);});}return true;}
var byNext=function(a,b){var x=str(a.data.nextDate)||"9999",y=str(b.data.nextDate)||"9999";return x<y?-1:x>y?1:(score(b.data)-score(a.data))||str(a.data.title).localeCompare(str(b.data.title));};
// ---- the views ----
function stageChip(s){return h("span",{cls:"chip st","data-s":s,text:stageName(s)});}
function fact(k,v,cls){return v?h("div",null,[h("b",{text:L(k)}),h("span",{cls:cls||null,text:v})]):null;}
function row(r){var l=r.data,sc=score(l),pst=isPast(l);
  return h("button",{type:"button",cls:"box lrow","data-id":r.id,onclick:function(){openCard(r.id);}},[h("h2",{text:str(l.title)}),
    h("div",{cls:"meta"},[stageChip(l.stage),l.town?h("span",{cls:"chip",text:str(l.town)}):null,h("span",{cls:"chip",text:L("ty."+l.type)}),h("span",{cls:"chip sc",text:L("score",{n:sc})}),
      Array.isArray(l.dupes)&&l.dupes.length?h("span",{cls:"chip dup",text:L("dupShort")}):null]),
    l.nextStep?h("p",{cls:"nextstep",text:str(l.nextStep)}):null,
    h("div",{cls:"facts"},[fact("nextDate",l.nextDate?fmtDate(l.nextDate)+(pst?" · "+L("past"):""):L("none2"),pst?"past":null),fact("owner",str(l.owner)||L("none2")),
      fact("heard",l.source?L("src."+l.source):L("src.none")),fact("last",fmtDate(lastAct(l))||L("none2"))])]);}
function renderList(hits){hits.sort(byNext);
  if(!hits.length){out.appendChild(LEADS.length?h("div",{cls:"box empty",text:L("none")}):h("div",{cls:"box empty"},[h("p",{text:L("empty")}),h("button",{type:"button",cls:"btn primary",text:L("add"),onclick:function(){openForm(null);}})]));return;}
  out.appendChild(h("div",{cls:"list"},hits.map(row)));}
function bcard(r){var l=r.data,pst=isPast(l);return h("article",{cls:"bcard","data-id":r.id,tabindex:"0","aria-label":str(l.title)+", "+stageName(l.stage)},[h("div",{cls:"t",text:str(l.title)}),
  h("div",{cls:"s"},[h("span",{text:L("score",{n:score(l)})}),l.town?h("span",{text:str(l.town)}):null,l.nextDate?h("span",{cls:pst?"past":null,text:fmtDate(l.nextDate)}):null,l.owner?h("span",{text:str(l.owner)}):null])]);}
function renderBoard(hits){var b=h("div",{cls:"board",id:"board"});
  var showClosed=S.stage==="all"||S.stage==="closed"||CLOSED.indexOf(S.stage)>=0;
  OPEN.concat(CLOSED).forEach(function(s){var rs=hits.filter(function(r){return r.data.stage===s;}).sort(byNext);var cl=isClosed(s);
    var body=h("div",{cls:"cb"},(cl&&!showClosed?[]:rs.map(bcard)).concat([h("div",{cls:"drop",text:L("board.drop")})]));
    b.appendChild(h("section",{cls:"box col"+(cl?" closed":""),"data-stage":s,"aria-label":stageName(s)},[h("h3",null,[h("span",{text:stageName(s)}),h("span",{text:String(rs.length)})]),body]));});
  out.appendChild(b);}
function ccard(r){var c=r.data,ls=leadsOf(r.id);
  var line=function(href,text){return h("div",{cls:"cl"},[href?h("a",{href:href,text:text}):h("span",{text:text})]);};
  return h("article",{cls:"box ccard","data-cid":r.id},[h("h2",{text:str(c.name)}),h("div",{cls:"meta"},[h("span",{cls:"chip",text:L("kind."+(c.kind||"other"))}),c.firm&&c.firm!==c.name?h("span",{cls:"chip",text:str(c.firm)}):null]),
    h("div",null,list(c.emails).map(function(e){return line(mailHref(e.address),str(e.address));}).concat(list(c.phones).map(function(p){return line(telHref(p.number),(p.label?p.label+": ":"")+str(p.number));}),
      c.website&&webHref(c.website)?[h("div",{cls:"cl"},[h("a",{href:webHref(c.website),target:"_blank",rel:"noopener noreferrer",text:str(c.website).replace(/^https:\/\//,"")})])]:[])),
    c.nextStep?h("p",{cls:"nextstep",text:str(c.nextStep)}):null,
    h("div",{cls:"part",style:"margin-top:10px"},[h("p",{cls:"sec",text:ls.length?Ln("c.leads",ls.length):L("c.noLeads")})].concat(ls.map(function(lr){return h("div",null,[h("button",{type:"button",cls:"linkbtn",text:str(lr.data.title),onclick:function(){openCard(lr.id);}})]);}))),
    h("div",{style:"margin-top:10px"},[h("button",{type:"button",cls:"btn small","data-edit-contact":r.id,text:L("edit"),onclick:function(){openContactForm(r);}})])]);}
function render(){
  out.textContent="";var view=S.view;
  document.getElementById("filters").hidden=view==="contacts"||view==="inbox";chips.hidden=view==="contacts"||view==="inbox";
  addBtn.textContent=view==="contacts"?L("addContact"):L("add");addBtn.hidden=view==="inbox";
  if(view==="inbox"){out.appendChild(h("div",{cls:"box empty",id:"inbox"},[h("p",{text:L("inboxSoon")})]));count.textContent="";publish([]);return;}
  if(view==="contacts"){var w=S.q.toLowerCase().split(/\s+/).filter(Boolean);
    var cs=CONTACTS.filter(function(r){var x=chay(r);return w.every(function(t){return x.indexOf(t)>=0;});}).sort(function(a,b){return str(a.data.name).localeCompare(str(b.data.name));});
    count.textContent=L("countContacts",{n:cs.length,all:CONTACTS.length});
    out.appendChild(cs.length?h("div",{cls:"cgrid"},cs.map(ccard)):h("div",{cls:"box empty",text:L("noneContacts")}));publish(cs);return;}
  var hits=LEADS.filter(function(r){return match(r,view==="board"&&S.stage==="open");});
  count.textContent=L("count",{n:view==="board"?hits.filter(function(r){return !isClosed(r.data.stage);}).length:hits.length,all:LEADS.length});
  if(view==="board")renderBoard(hits);else renderList(hits);publish(hits);}
function publish(hits){window.__LEADS={view:S.view,shown:hits.length,all:LEADS.length,contacts:CONTACTS.length,ids:hits.map(function(r){return r.id;})};}
// ---- saving (owner / admin / office; the server and the database check again) ----
function post(body){return fetch("/api/hub/leads",{method:"POST",credentials:"same-origin",headers:{"content-type":"application/json"},body:JSON.stringify(body)})
  .then(function(r){return r.json().catch(function(){return {};}).then(function(j){if(!r.ok)throw {status:r.status,msg:j&&j.error};return j;});});}
var errText=function(e){return e&&e.status===409?L("conflict"):(e&&e.msg?String(e.msg):navigator.onLine===false?L("offline"):L("saveFail"));};
function put(arr,j){var i=arr.findIndex(function(r){return r.id===j.id;});if(j.deleted){if(i>=0)arr.splice(i,1);return;}var r={id:j.id,v:Number(j.v)||0,data:j.data};if(i>=0)arr[i]=r;else arr.push(r);}
function moveStage(id,stage,done){var r=leadById(id);if(!r||r.data.stage===stage){if(done)done(false);return;}
  if(CONFIRM.indexOf(stage)>=0&&!confirm(L("confirmStage",{title:r.data.title,stage:stageName(stage)}))){if(done)done(false);return;}
  var was=r.data;r.data=Object.assign({},was,{stage:stage});render();
  post({coll:"leads",id:id,v:r.v,op:"stage",stage:stage}).then(function(j){put(LEADS,j);render();say(L("moved",{stage:stageName(stage)}));toast(L("moved",{stage:stageName(stage)}));if(cardId===id)openCard(id,true);if(done)done(true);},
    function(e){r.data=was;render();toast(errText(e));if(done)done(false);});}
// ---- board: drag a card to another column (mouse at once; phone after a short hold; a quick swipe scrolls) ----
(function(){var st=null,HOLD=250;
  function colAt(x,y){var e=document.elementFromPoint(x,y);return e&&e.closest?e.closest(".col[data-stage]"):null;}
  function begin(){var c=st.card,r=c.getBoundingClientRect();st.on=true;st.dx=st.x-r.left;st.dy=st.y-r.top;
    st.ph=h("div",{cls:"ph"});st.ph.style.height=r.height+"px";c.parentNode.insertBefore(st.ph,c);
    st.lift=c.cloneNode(true);st.lift.classList.add("lifted");st.lift.style.width=r.width+"px";st.lift.style.left=r.left+"px";st.lift.style.top=r.top+"px";document.body.appendChild(st.lift);
    c.classList.add("src");document.body.classList.add("dragging");if(navigator.vibrate)try{navigator.vibrate(8);}catch(e){}}
  function move(x,y){if(!st||!st.on)return;st.lift.style.left=(x-st.dx)+"px";st.lift.style.top=(y-st.dy)+"px";
    var col=colAt(x,y);document.querySelectorAll(".col.over").forEach(function(c){if(c!==col)c.classList.remove("over");});
    if(col){col.classList.add("over");var cb=col.querySelector(".cb"),drop=cb.querySelector(".drop");if(st.ph.parentNode!==cb||st.ph.nextSibling!==drop)cb.insertBefore(st.ph,drop);}
    var b=document.getElementById("board");if(b){if(x<48)b.scrollLeft-=14;else if(x>innerWidth-48)b.scrollLeft+=14;}}
  function end(drop){if(!st)return;var s=st;st=null;clearTimeout(s.timer);if(!s.on)return;
    var col=drop?colAt(s.lx,s.ly):null,to=col?col.getAttribute("data-stage"):null,from=s.card.closest(".col").getAttribute("data-stage");
    var rect=s.lift.getBoundingClientRect();s.lift.remove();s.ph.remove();s.card.classList.remove("src");document.body.classList.remove("dragging");document.querySelectorAll(".col.over").forEach(function(c){c.classList.remove("over");});
    if(!to||to===from)return;
    moveStage(s.id,to,function(ok){if(!ok||reduce())return;var n=document.querySelector('.bcard[data-id="'+CSS.escape(s.id)+'"]');if(!n)return;var b2=n.getBoundingClientRect();
      n.animate([{transform:"translate("+(rect.left-b2.left)+"px,"+(rect.top-b2.top)+"px)"},{transform:"none"}],{duration:ms("--dur-move",220),easing:tok("--ease-in-out","ease")});});}
  document.addEventListener("pointerdown",function(e){var c=e.target.closest&&e.target.closest(".bcard");if(!c||e.button>0)return;
    st={card:c,id:c.getAttribute("data-id"),x:e.clientX,y:e.clientY,lx:e.clientX,ly:e.clientY,on:false,touch:e.pointerType!=="mouse",moved:false};
    if(st.touch)st.timer=setTimeout(function(){if(st&&!st.moved){begin();}},HOLD);});
  document.addEventListener("pointermove",function(e){if(!st)return;st.lx=e.clientX;st.ly=e.clientY;var d=Math.abs(e.clientX-st.x)+Math.abs(e.clientY-st.y);
    if(!st.on){if(st.touch){if(d>8){st.moved=true;clearTimeout(st.timer);st=null;}return;}if(d>5)begin();else return;}
    e.preventDefault();move(e.clientX,e.clientY);},{passive:false});
  document.addEventListener("touchmove",function(e){if(st&&st.on)e.preventDefault();},{passive:false,capture:true});
  document.addEventListener("pointerup",function(e){if(!st)return;var was=st.on;if(was){st.lx=e.clientX;st.ly=e.clientY;}end(true);if(!was){var c=e.target.closest&&e.target.closest(".bcard");if(c)openCard(c.getAttribute("data-id"));}});
  document.addEventListener("pointercancel",function(){end(false);});
  document.addEventListener("keydown",function(e){if(e.key==="Escape"&&st&&st.on){end(false);e.preventDefault();}
    var c=e.target.closest&&e.target.closest(".bcard");if(c&&(e.key==="Enter"||e.key===" ")){e.preventDefault();openCard(c.getAttribute("data-id"));}});
  document.addEventListener("contextmenu",function(e){if(e.target.closest&&e.target.closest(".bcard"))e.preventDefault();});
})();
// ---- the lead card (side sheet) ----
var card=document.getElementById("card"),cardId=null;
function closeCard(){if(!card.open)return;cardId=null;var u=new URL(location.href);u.searchParams.delete("lead");history.replaceState(null,"",u.pathname+u.search);
  if(reduce()){card.close();return;}card.classList.add("out");setTimeout(function(){card.classList.remove("out");card.close();},ms("--dur-panel-out",200));}
card.addEventListener("cancel",function(e){e.preventDefault();closeCard();});
card.addEventListener("click",function(e){if(e.target===card)closeCard();});
function person(p){var tel=telHref(p.phone),mail=mailHref(p.email);
  return h("div",{cls:"person"},[h("div",{text:[p.name,p.role,p.firm&&p.firm!==p.name?p.firm:""].filter(Boolean).join(" · ")||L("noName")}),
    p.email?h("div",{cls:"cl"},[mail?h("a",{href:mail,text:str(p.email)}):h("span",{text:str(p.email)})]):null,
    p.phone?h("div",{cls:"cl"},[tel?h("a",{href:tel,text:str(p.phone)}):h("span",{text:str(p.phone)})]):null,
    p.source?h("span",{cls:"src",text:L("from",{src:p.source})}):null]);}
function contactBlock(c){var d=c.data;return h("div",{cls:"person"},[h("div",{text:[d.name,d.firm&&d.firm!==d.name?d.firm:"",L("kind."+(d.kind||"other"))].filter(Boolean).join(" · ")}),
  h("div",null,list(d.emails).map(function(e){var m=mailHref(e.address);return h("div",{cls:"cl"},[m?h("a",{href:m,text:str(e.address)}):h("span",{text:str(e.address)})]);})
    .concat(list(d.phones).map(function(p){var t=telHref(p.number);return h("div",{cls:"cl"},[t?h("a",{href:t,text:str(p.number)}):h("span",{text:str(p.number)})]);})))]);}
function lineText(x){if(x.kind==="stage"){var m=/^(\w+) → (\w+)$/.exec(str(x.text));if(m)return stageName(m[1])+" → "+stageName(m[2]);}return str(x.text);}
function openCard(id,stay){var r=leadById(id);if(!r)return;var l=r.data;cardId=id;card.textContent="";
  var u=new URL(location.href);u.searchParams.set("lead",id);history.replaceState(null,"",u.pathname+u.search);
  var sc=score(l),pst=isPast(l),arch=l.architectId?contactById(l.architectId):null;
  var sh=h("div",{cls:"sh"});
  sh.appendChild(h("div",{cls:"sh-top"},[h("h2",{id:"card-h",text:str(l.title)}),h("button",{type:"button",cls:"btn small",id:"card-edit",text:L("edit"),onclick:function(){openForm(r);}}),
    h("button",{type:"button",cls:"btn small",id:"card-close","aria-label":L("close"),text:"✕",onclick:closeCard})]));
  sh.appendChild(h("div",{cls:"meta"},[stageChip(l.stage),h("span",{cls:"chip sc",text:L("score",{n:sc})}),h("span",{cls:"chip",text:L("ty."+l.type)}),l.town?h("span",{cls:"chip",text:str(l.town)}):null]));
  var dupes=list((l.dupes||[]).map(leadById));
  if(dupes.length)sh.appendChild(h("div",{cls:"chip dup",style:"white-space:normal;padding:6px 10px",text:L("dup",{titles:dupes.map(function(d){return d.data.title;}).join(" · ")})}));
  sh.appendChild(h("div",{cls:"facts"},[fact("nextStep",str(l.nextStep)||L("none2")),fact("nextDate",l.nextDate?fmtDate(l.nextDate)+(pst?" · "+L("past"):""):L("none2"),pst?"past":null),
    fact("owner",str(l.owner)||L("none2")),fact("heard",l.source?L("src."+l.source):L("src.none")),l.referredBy?fact("referred",str(l.referredBy)):null,
    fact("scoreParts",[l.ownsLot?L("s.ownsLot"):"",l.budgetFits?L("s.budgetFits"):"",l.startsSoon?L("s.startsSoon"):"",l.hasArchitect?L("s.hasArchitect"):""].filter(Boolean).join(", ")||L("none2"))]));
  // change stage
  var ss=h("select",{"aria-label":L("changeStage"),id:"card-stage"},STAGES.map(function(s){return h("option",{value:s,text:stageName(s)});}));ss.value=l.stage;
  sh.appendChild(h("div",{cls:"part"},[h("p",{cls:"sec",text:L("changeStage")}),h("div",{cls:"stage-f"},[ss,h("button",{type:"button",cls:"btn",id:"card-move",text:L("move"),onclick:function(){if(ss.value!==l.stage)moveStage(id,ss.value);}})])]));
  // lot / address and evidence
  var ev=list(l.evidence).map(function(e){var u2=webHref(e.url);return u2?h("div",{cls:"cl"},[h("a",{href:u2,target:"_blank",rel:"noopener noreferrer",text:str(e.label)||u2.replace(/^https:\/\//,"").slice(0,80)})]):null;});
  sh.appendChild(h("div",{cls:"part"},[h("p",{cls:"sec",text:L("lot")}),h("div",{cls:"note",style:"white-space:pre-wrap;overflow-wrap:anywhere",text:str(l.lot)||L("none2")}),
    l.lot?h("div",{cls:"cl"},[h("a",{href:mapHref(l.lot),target:"_blank",rel:"noopener noreferrer",text:L("map")})]):null].concat(ev.length?[h("p",{cls:"sec",style:"margin-top:10px",text:L("evidence")})].concat(ev):[])));
  // people
  sh.appendChild(h("div",{cls:"part"},[h("p",{cls:"sec",text:L("people")})].concat(list(l.people).length?list(l.people).map(person):[h("p",{cls:"hint",text:L("noPeople")})],
    l.contactRoute?[h("p",{cls:"hint",style:"margin-top:6px",text:L("route")+": "+str(l.contactRoute)})]:[])));
  // architect and the firm's other leads
  var archKids=[h("p",{cls:"sec",text:L("architect")})];
  if(arch){archKids.push(contactBlock(arch));var others=leadsOf(arch.id).filter(function(x){return x.id!==id;});
    archKids.push(h("p",{cls:"hint",id:"firm-others",text:others.length?Ln("firmOther",others.length):L("firmNone")}));
    others.forEach(function(o2){archKids.push(h("div",null,[h("button",{type:"button",cls:"linkbtn","data-open":o2.id,text:str(o2.data.title)+" · "+stageName(o2.data.stage),onclick:function(){openCard(o2.id,true);}})]));});}
  else archKids.push(h("p",{cls:"hint",text:L("noArch")}));
  var otherC=linked(l).filter(function(c){return c!==l.architectId;}).map(contactById).filter(Boolean);
  if(otherC.length){archKids.push(h("p",{cls:"sec",style:"margin-top:10px",text:L("otherContacts")}));otherC.forEach(function(c){archKids.push(contactBlock(c));});}
  sh.appendChild(h("div",{cls:"part"},archKids));
  // timeline + add a note
  var ta=h("textarea",{id:"note-text",rows:"3",placeholder:L("notePh"),"aria-label":L("addNote")}),nd=h("input",{id:"note-date",type:"date",value:TODAY,"aria-label":L("noteDate")}),ne=h("p",{cls:"err",role:"alert"});
  var addN=h("button",{type:"button",cls:"btn primary",id:"note-add",text:L("addNote"),onclick:function(){var t=ta.value.trim();if(!t){ne.textContent=L("noteNeeded");return;}addN.disabled=true;ne.textContent="";
    post({coll:"leads",id:id,v:r.v,op:"note",note:{text:t,date:nd.value}}).then(function(j){put(LEADS,j);render();toast(L("noteAdded"));openCard(id,true);},function(e){ne.textContent=errText(e);addN.disabled=false;});}});
  var tl=list(l.timeline).map(function(x,i){return {x:x,i:i};}).sort(function(a,b){return str(b.x.date).localeCompare(str(a.x.date))||b.i-a.i;});
  sh.appendChild(h("div",{cls:"part"},[h("p",{cls:"sec",text:L("timeline")}),h("div",{cls:"note-f"},[ta,h("div",{cls:"row"},[nd,addN]),ne]),
    h("ol",{cls:"tl",id:"timeline",style:"margin-top:12px"},tl.map(function(o3){var x=o3.x;return h("li",null,[h("time",{datetime:str(x.date),text:fmtDate(x.date)||"—"}),
      h("div",null,[h("span",{cls:"k",text:L("k."+(x.kind||"note"))}),h("span",{cls:"x",text:lineText(x)}),x.by?h("div",{cls:"by",text:str(x.by)}):null])]);}))]));
  card.appendChild(sh);
  if(!card.open){card.showModal();}if(!stay)card.scrollTop=0;
}
// ---- add / edit a lead ----
var dlg=document.getElementById("dlg"),form=document.getElementById("form"),editing=null,editKind="lead";
function field(lbl,name,val,type,extra){var a={name:name,type:type||"text",value:str(val),autocomplete:"off"};if(extra)for(var k in extra)a[k]=extra[k];return h("label",null,[lbl,h("input",a)]);}
function select(lbl,name,opts,val){var s=h("select",{name:name},opts.map(function(o){return h("option",{value:o[0],text:o[1]});}));s.value=val;return h("label",null,[lbl,s]);}
function lines(kind,cols,items,cls){var fs=h("fieldset",{"data-kind":kind},[h("legend",{text:L("f."+kind)})]);
  var add=function(it){var line=h("div",{cls:"line"+(cls?" "+cls:"")},cols.map(function(c){return h("label",null,[L("f.col."+c),h("input",{"data-k":c,value:str(it&&it[c]),autocomplete:"off"})]);})
    .concat([h("button",{type:"button",cls:"btn small",text:L("f.remove"),onclick:function(){line.remove();}})]));fs.insertBefore(line,more);};
  var more=h("button",{type:"button",cls:"btn small",text:L("f.addLine"),onclick:function(){add(null);}});fs.appendChild(more);
  (items||[]).forEach(add);if(!(items||[]).length)add(null);return fs;}
function linesOf(kind){return Array.prototype.map.call(form.querySelectorAll('fieldset[data-kind="'+kind+'"] .line'),function(line){var o={};line.querySelectorAll("input[data-k]").forEach(function(i){o[i.dataset.k]=i.value.trim();});return o;});}
function foot(onDel){return h("div",{cls:"foot"},[onDel?h("button",{type:"button",cls:"btn danger",id:"f-del",text:L("f.delete"),onclick:onDel}):null,
  h("button",{type:"button",cls:"btn",text:L("f.cancel"),onclick:function(){dlg.close();}}),h("button",{type:"submit",cls:"btn primary",id:"f-save",text:L("f.save")})]);}
function openForm(r){editing=r;editKind="lead";var l=r?r.data:{stage:"new",type:"owner"};form.textContent="";
  var archOpts=[["",L("f.noArchitect")]].concat(CONTACTS.slice().sort(function(a,b){return str(a.data.name).localeCompare(str(b.data.name));}).map(function(c){return [c.id,str(c.data.name)+" · "+L("kind."+(c.data.kind||"other"))];}));
  var cbox=h("fieldset",{"data-kind":"contacts"},[h("legend",{text:L("f.contacts")})].concat(CONTACTS.slice().sort(function(a,b){return str(a.data.name).localeCompare(str(b.data.name));}).map(function(c){
    return h("label",{style:"display:flex;gap:8px;align-items:center;color:var(--t1);font-size:14px"},[h("input",{type:"checkbox","data-contact":c.id,checked:(l.contactIds||[]).indexOf(c.id)>=0,style:"width:20px;height:20px;min-height:0"}),str(c.data.name)]);})));
  var checks=h("div",{cls:"checks"},[["ownsLot","s.ownsLot"],["budgetFits","s.budgetFits"],["startsSoon","s.startsSoon"],["hasArchitect","s.hasArchitect"]].map(function(c){
    return h("label",null,[h("input",{type:"checkbox",name:c[0],checked:!!l[c[0]]}),L(c[1])]);}));
  [h("h2",{id:"dlg-h",text:r?L("f.editTitle"):L("f.addTitle")}),field(L("f.title"),"title",l.title),
   h("div",{cls:"two"},[select(L("f.stage"),"stage",STAGES.map(function(s){return [s,stageName(s)];}),l.stage||"new"),select(L("f.type"),"type",D.types.map(function(s){return [s,L("ty."+s)];}),l.type||"owner")]),
   h("div",{cls:"two"},[field(L("f.town"),"town",l.town),select(L("f.source"),"source",[["",L("src.none")]].concat(D.sources.map(function(s){return [s,L("src."+s)];})),l.source||"")]),
   h("label",null,[L("f.lot"),h("textarea",{name:"lot",rows:"2",text:str(l.lot)})]),
   h("div",{cls:"two"},[field(L("f.owner"),"owner",l.owner),field(L("f.referredBy"),"referredBy",l.referredBy)]),
   h("label",null,[L("f.nextStep"),h("textarea",{name:"nextStep",rows:"2",text:str(l.nextStep)})]),field(L("f.nextDate"),"nextDate",l.nextDate,"date"),
   h("fieldset",null,[h("legend",{text:L("f.score")}),checks]),
   select(L("f.architect"),"architectId",archOpts,l.architectId||""),cbox,
   lines("people",["name","role","firm","email","phone","source"],list(l.people)),
   lines("evidence",["url","label"],list(l.evidence),"ev"),
   h("label",null,[L("f.route"),h("textarea",{name:"contactRoute",rows:"2",text:str(l.contactRoute)})]),
   h("p",{cls:"hint",text:L("f.hint")}),h("p",{cls:"err",id:"f-err",role:"alert"}),
   foot(r?function(){if(!confirm(L("deleteConfirm",{title:l.title})))return;send({coll:"leads",id:r.id,v:r.v,op:"delete"}).then(function(){put(LEADS,{id:r.id,deleted:true});dlg.close();closeCard();fillFilters();render();toast(L("deleted"));},function(){});}:null)
  ].forEach(function(e){form.appendChild(e);});
  dlg.showModal();form.querySelector('input[name="title"]').focus();}
function collectLead(){var v=function(n){var e=form.querySelector('[name="'+n+'"]');return e?e.value.trim():"";};var c=function(n){var e=form.querySelector('input[name="'+n+'"]');return !!(e&&e.checked);};
  var base=editing?editing.data:{};
  return Object.assign({},base,{title:v("title"),stage:v("stage"),type:v("type"),town:v("town"),source:v("source"),lot:v("lot"),owner:v("owner"),referredBy:v("referredBy"),nextStep:v("nextStep"),nextDate:v("nextDate"),
    ownsLot:c("ownsLot"),budgetFits:c("budgetFits"),startsSoon:c("startsSoon"),hasArchitect:c("hasArchitect"),architectId:v("architectId"),contactRoute:v("contactRoute"),
    contactIds:Array.prototype.filter.call(form.querySelectorAll("input[data-contact]"),function(x){return x.checked;}).map(function(x){return x.dataset.contact;}),
    people:linesOf("people").map(function(p){var old=list(base.people).filter(function(o){return o.name===p.name&&o.email===p.email;})[0];return Object.assign({contactId:old?old.contactId:""},p);}).filter(function(p){return p.name||p.email||p.phone;}),
    evidence:linesOf("evidence").filter(function(e){return e.url;})});}
function send(body){var b=form.querySelectorAll("button");b.forEach(function(x){x.disabled=true;});var err=document.getElementById("f-err");if(err)err.textContent="";
  return post(body).catch(function(e){if(err)err.textContent=errText(e);throw e;}).finally(function(){b.forEach(function(x){x.disabled=false;});});}
form.addEventListener("submit",function(e){e.preventDefault();
  if(editKind==="contact"){var cd=collectContact();if(!cd.name){document.getElementById("f-err").textContent=L("c.nameNeeded");return;}
    send({coll:"contacts",id:editing?editing.id:null,v:editing?editing.v:null,op:"save",data:cd}).then(function(j){put(CONTACTS,j);dlg.close();fillFilters();render();if(cardId)openCard(cardId,true);toast(L("saved"));},function(){});return;}
  var data=collectLead();if(!data.title){document.getElementById("f-err").textContent=L("f.titleNeeded");return;}
  if(editing&&data.stage!==editing.data.stage&&CONFIRM.indexOf(data.stage)>=0&&!confirm(L("confirmStage",{title:data.title,stage:stageName(data.stage)})))return;
  send({coll:"leads",id:editing?editing.id:null,v:editing?editing.v:null,op:"save",data:data}).then(function(j){put(LEADS,j);dlg.close();fillFilters();render();openCard(j.id,true);toast(L("saved"));},function(){});});
// ---- add / edit a contact ----
function openContactForm(r){editing=r;editKind="contact";var c=r?r.data:{kind:"architect"};form.textContent="";
  [h("h2",{id:"dlg-h",text:r?L("c.editTitle"):L("c.addTitle")}),field(L("c.name"),"name",c.name),
   h("div",{cls:"two"},[select(L("c.kind"),"kind",D.kinds.map(function(k){return [k,L("kind."+k)];}),c.kind||"other"),field(L("c.firm"),"firm",c.firm)]),
   lines("emails",["address","source"],list(c.emails),"em2"),lines("phones",["label","number","source"],list(c.phones),"ph2"),
   field(L("c.website"),"website",c.website,"url",{inputmode:"url"}),
   h("div",{cls:"two"},[field(L("f.owner"),"owner",c.owner),field(L("f.nextDate"),"nextDate",c.nextDate,"date")]),
   h("label",null,[L("f.nextStep"),h("textarea",{name:"nextStep",rows:"2",text:str(c.nextStep)})]),h("label",null,[L("c.notes"),h("textarea",{name:"notes",rows:"3",text:str(c.notes)})]),
   h("p",{cls:"hint",text:L("f.hint")}),h("p",{cls:"err",id:"f-err",role:"alert"}),
   foot(r?function(){if(!confirm(L("deleteConfirm",{title:c.name})))return;send({coll:"contacts",id:r.id,v:r.v,op:"delete"}).then(function(){put(CONTACTS,{id:r.id,deleted:true});dlg.close();fillFilters();render();toast(L("deleted"));},function(){});}:null)
  ].forEach(function(e){form.appendChild(e);});dlg.showModal();form.querySelector('input[name="name"]').focus();}
function collectContact(){var v=function(n){var e=form.querySelector('[name="'+n+'"]');return e?e.value.trim():"";};var base=editing?editing.data:{};
  return Object.assign({},base,{name:v("name"),kind:v("kind"),firm:v("firm"),website:v("website"),owner:v("owner"),nextDate:v("nextDate"),nextStep:v("nextStep"),notes:v("notes"),
    emails:linesOf("emails").filter(function(e){return e.address;}),phones:linesOf("phones").filter(function(p){return p.number;})});}
// ---- wiring ----
addBtn.addEventListener("click",function(){if(S.view==="contacts")openContactForm(null);else openForm(null);});
q.addEventListener("input",function(){S.q=q.value.trim().slice(0,100);render();keep();});
Object.keys(sel).forEach(function(k){sel[k].addEventListener("change",function(){S[k]=sel[k].value;render();keep();});});
fillTabs();fillChips();fillFilters();render();
var deep=sp.get("lead");if(deep&&leadById(deep))openCard(deep);
})();`;
