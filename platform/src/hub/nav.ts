// Labeled side menu for the Project Hub (owner request 2026-12-05), added on top of the artifact's page
// without changing it (same approach as the Job Cost tab).
//  - Computers: a sidebar with words, grouped (Project / Field / Money), and a button to shrink it to icons.
//    The choice is remembered on that device.
//  - iPad (761–999 px wide): starts as icons; opening it slides the menu over the page.
//  - Phones (owner 2026-12-06: "fix the phone bottom bar"): 4 main sections with words under the icons,
//    plus "More", which opens every section as a list.
// Only rearranges the existing buttons; the Hub's own code still switches tabs.

import { NAV_KEY } from "@/lib/nav";
import { menuFor, personalMenu, GROUP_LABEL, type MenuFor } from "@/lib/menu-def";
import { MENU_ICONS, type IconPart } from "@/lib/menu-icons";
import { t, type Lang } from "@/lib/i18n";

// Staff (plan docs/plans/navigation.md step 2, approved 2026-12-09): the Hub's side menu is the whole app's menu, built
// from the one menu definition (src/lib/menu-def.ts) for the signed-in person on the server (hubMenu below; route.ts
// puts it in window.__ubMenu). Hub tabs are the page's own buttons, moved into their group; pages (Messages, Time,
// Unpaid Bills, Projects, Subcontractor Contacts, Client Portals, Team & Settings) are links drawn here; Today opens
// Company View; Share With Client clicks the project's Share button (src/hub/share.ts). Nobody has to leave the Hub
// to reach anything, so there is no "Back to Website" any more.
// Guests (Portals, src/hub/portal.ts) keep GUEST_ORDER until plan step 6.
// group names are word keys (src/lib/i18n, "hub.nav.…"); the page shows them in the person's language
const GUEST_ORDER: [string, string[]][] = [
  ["project", ["overview", "updates", "calendar", "schedule", "guests", "selections"]],
  ["field", ["documents", "rfis", "photos", "punch", "cofield", "closeout"]],
  ["money", ["invoices", "estimates", "costbook", "budget", "jobcost", "estimator", "changes", "draws"]],
];
const EN_WORDS = { project: "Project", field: "Field", money: "Money", title: "Project Hub", shrink: "Make the menu smaller", grow: "Show the menu with words", more: "More", moreSections: "More sections",
  sSchedule: "Schedule", sPunch: "Punch List", sClock: "Clock", sMessages: "Messages" };
const PHONE_MAIN = ["overview", "calendar", "photos", "punch"];
// Field crew (role "field", foremen included; owner 2026-12-09, src/hub/crew.ts): their preset comes first in the menu
// (src/lib/menu-def.ts CREW_TOP). Phone bar: Schedule · Punch List · Clock · Messages · More (Site Photos first inside
// More) until plan step 4. route.ts sets window.__ubCrew = { clock, unread } for the crew only.
const CREW_MAIN = ["schedule", "punch", "@time", "@messages"];   // phone bar slots 1-4, in this order
const CREW_SHORT: Record<string, string> = { schedule: "sSchedule", punch: "sPunch", "@time": "sClock", "@messages": "sMessages" };

/** One menu entry as the Hub's script draws it: [id, words, kind, address or tab, icon parts]. */
export type HubMenuItem = [string, string, "tab" | "href" | "today" | "share" | "clock", string, IconPart[], string?];
/** The person's menu for the Hub (everything but Tools, which src/hub/topbar.ts draws from the same definition). */
/** `menu`: the person's own choices (My Settings → Menu, prefs.menu): hidden entries left out, their order inside each
 *  group. `hide`: Hub tabs the person hid (the page keeps the buttons, out of the menu). */
export function hubMenu(p: MenuFor, lang: Lang, o: { clock: boolean; unread: number; menu?: { hidden?: unknown; order?: unknown } | null }) {
  const admin = p.role === "owner" || p.role === "admin";
  const crew = p.role === "field";
  const mine = personalMenu(p, o.menu);
  const kept = new Set(mine.flatMap(([, l]) => l.map((e) => e.id)));
  const hide = menuFor(p).flatMap(([, l]) => l).filter((e) => e.tab && !kept.has(e.id)).map((e) => e.tab!);
  const groups = mine.filter(([g]) => g !== "tools").map(([g, list]) => [g, g ? t(lang, GROUP_LABEL[g]) : "",
    list.filter((e) => e.tab || e.href || e.tool || e.id === "today").map((e): HubMenuItem => {
      const label = t(lang, (admin && e.adminLabel) || e.label), icon = MENU_ICONS[e.icon] ?? [];
      if (e.id === "today") return [e.id, label, "today", "/hub", icon];
      if (e.id === "share") return [e.id, label, "share", "", icon];
      if (e.id === "time" && crew && o.clock) return [e.id, t(lang, "hub.nav.clock"), "clock", "", icon];
      // a tab with an address too (Cost Book): the address when this page has no such button
      if (e.tab) return e.href ? [e.id, label, "tab", e.tab, icon, e.href] : [e.id, label, "tab", e.tab, icon];
      return [e.id, label, "href", e.href!, icon];
    })] as [string, string, HubMenuItem[]]);
  // Tools this person has (topbar.ts leaves the others out, e.g. Search Invoices without the money switch)
  const tools = (mine.find(([g]) => g === "tools")?.[1] ?? []).map((e) => e.dom ?? e.id);
  return { groups, tools, hide, unread: Math.max(0, Math.min(9999, Math.floor(o.unread || 0))) };
}

export const NAV_STYLE = `<style>
body .side.ub-nav .side-ind{display:none!important}
.ub-nav .ub-grp,.ub-nav .ub-top,.ub-nav .ub-site,.ub-more,.ub-scrim,.ub-tog.ub-small{display:none}
body .side.ub-nav .side-btn.ub-hid{display:none!important}
/* entries the menu adds (pages, Today, Share): links and buttons that look like the page's tabs */
.ub-nav a.side-btn{text-decoration:none}
.ub-nav .side-btn.ub-x{font:inherit}
.ub-nav .side-btn.ub-x[hidden]{display:none!important}
body .side.ub-nav .side-btn.ub-x[aria-current="page"]{background:#f4f1ec;color:#141316}
/* Today is Company View's overview: Today is the selected entry, not Overview */
body.ub-today-on .side.ub-nav .side-btn[data-tab="overview"][aria-selected="true"]{background:transparent;color:inherit}
@media (hover:hover) and (pointer:fine){body.ub-today-on .side.ub-nav .side-btn[data-tab="overview"][aria-selected="true"]:hover{background:rgba(255,255,255,.08)}}
.ub-nav .side-btn .ub-cdot{display:none;position:absolute;top:6px;right:8px;width:8px;height:8px;border-radius:50%;background:#5ee69a;box-shadow:0 0 0 2px rgba(20,19,21,.95)}
.ub-nav .side-btn[data-on="true"] .ub-cdot{display:block}
body .side.ub-nav .side-btn[aria-selected="true"]{background:#f4f1ec;color:#141316}
/* ---------- computers and iPad, large menu ---------- */
@media (min-width:761px){
  body.ub-big .side.ub-nav{top:18px;bottom:18px;left:18px;transform:none;width:236px;border-radius:24px;padding:12px 10px;gap:2px;
    align-items:stretch;overflow-y:auto;overscroll-behavior:contain;scrollbar-width:none}
  body.ub-big .side.ub-nav::-webkit-scrollbar{display:none}
  body.ub-big .ub-nav .ub-top{display:flex;align-items:center;gap:8px;padding:4px 4px 10px 10px;margin-bottom:4px;border-bottom:1px solid rgba(255,255,255,.1)}
  .ub-top b{flex:1;font:600 15px "IBM Plex Sans",system-ui,sans-serif;color:#fff;letter-spacing:.01em}
  body.ub-big .ub-nav .ub-grp{display:block;padding:14px 12px 6px;font:600 10.5px "IBM Plex Sans",system-ui,sans-serif;letter-spacing:.09em;text-transform:uppercase;color:rgba(255,255,255,.45)}
  body.ub-big .ub-nav .ub-grp.ub-empty{display:none}
  body.ub-big .side.ub-nav .side-btn{width:100%;height:40px;border-radius:12px;display:flex;align-items:center;gap:12px;padding:0 12px;justify-content:flex-start;flex:none}
  body.ub-big .side.ub-nav .side-btn:hover{background:rgba(255,255,255,.08)}
  body.ub-big .side.ub-nav .side-btn[aria-selected="true"]{background:#f4f1ec;color:#141316}
  body.ub-big .side.ub-nav .side-btn:hover svg{transform:none}
  body.ub-big .side.ub-nav .side-btn svg{width:19px;height:19px;flex:none}
  body.ub-big .ub-nav .side-lbl,body.ub-big .ub-nav .side-btn:hover .side-lbl{position:static;opacity:1;transform:none;background:none;border:0;box-shadow:none;padding:0;
    font:500 14px "IBM Plex Sans",system-ui,sans-serif;color:inherit;flex:1;display:flex;align-items:center;gap:8px;pointer-events:none;min-width:0}
  body.ub-big .ub-nav .side-lbl::before{display:none}
  body.ub-big .ub-nav .side-n{margin-left:auto}
  body.ub-big .ub-nav .side-btn[aria-selected="true"] .side-n{background:rgba(0,0,0,.1);color:#141316}
  body.ub-big .ub-nav .side-btn[data-n]:not([data-n="0"])::after{position:static;margin-left:auto}
  body.ub-big .ub-nav .side-btn .ub-cdot{position:static;margin-left:auto;flex:none}
  .ub-tog svg{width:18px;height:18px;flex:none}
  .ub-tog{display:grid;place-items:center;width:34px;height:34px;border-radius:10px;border:1px solid rgba(255,255,255,.14);background:rgba(255,255,255,.06);color:#fff;cursor:pointer;flex:none}
  .ub-tog:hover{background:rgba(255,255,255,.14)}
  body:not(.ub-big) .ub-nav .ub-tog.ub-small{display:grid}
}
/* small (icons) menu keeps the Hub's look; adds the expand button on top */
@media (min-width:761px){
  .ub-tog.ub-small{display:none;width:46px;height:34px;border-radius:999px;margin-bottom:2px}
  body.ub-big .ub-tog.ub-small{display:none!important}
  body.ub-big .wrap{padding-left:270px!important;max-width:1590px}
}
/* iPad: the large menu slides over the page instead of pushing it */
@media (min-width:761px) and (max-width:999px){
  body.ub-big .wrap{padding-left:84px!important;max-width:1404px}
  body.ub-big .side.ub-nav{z-index:60;box-shadow:0 30px 80px -20px rgba(0,0,0,.7);background:rgba(20,19,21,.96)}
  body.ub-big .ub-scrim{display:block;position:fixed;inset:0;z-index:55;background:rgba(0,0,0,.35)}
}
/* ---------- phones: 4 main sections with words + More ---------- */
@media (max-width:760px){
  body .side.ub-nav{gap:0;padding:6px;border-radius:22px;bottom:calc(10px + env(safe-area-inset-bottom,0px));width:calc(100vw - 20px);max-width:420px;justify-content:space-around}
  body .side.ub-nav:not(.ub-open) .side-btn:not(.ub-main){display:none!important}
  body .side.ub-nav .side-btn.ub-main,body .side.ub-nav .ub-more{width:auto;flex:1;height:52px;border-radius:16px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3px;padding:0 2px}
  body .side.ub-nav .side-btn svg,.ub-more svg{width:21px;height:21px}
  body .side.ub-nav:not(.ub-open) .side-lbl{position:static;opacity:1;transform:none;background:none;border:0;box-shadow:none;padding:0;
    font:500 10.5px "IBM Plex Sans",system-ui,sans-serif;color:inherit;white-space:nowrap;pointer-events:none}
  body .side.ub-nav:not(.ub-open) .side-lbl::before,body .side.ub-nav:not(.ub-open) .side-n{display:none}
  body .side.ub-nav .side-btn[data-n]:not([data-n="0"])::after{top:4px;right:calc(50% - 20px)}
  .ub-more{display:flex;border:0;background:transparent;color:rgba(255,255,255,.7);font:500 10.5px "IBM Plex Sans",system-ui,sans-serif;cursor:pointer}
  .side.ub-nav:has(.side-btn:not(.ub-main)[aria-selected="true"]) .ub-more{background:#f4f1ec;color:#141316}
  /* the "More" list */
  body .side.ub-nav.ub-open{left:0;right:0;bottom:0;top:auto;transform:none;width:100%;max-width:none;max-height:82vh;overflow-y:auto;flex-direction:column;align-items:stretch;
    border-radius:24px 24px 0 0;padding:8px 14px calc(18px + env(safe-area-inset-bottom,0px));gap:2px;z-index:60;background:rgba(20,19,21,.97)}
  .ub-nav.ub-open .ub-top{display:flex;align-items:center;padding:10px 4px 6px 10px}
  .ub-nav.ub-open .ub-top b{flex:1;font:600 16px "IBM Plex Sans",system-ui,sans-serif;color:#fff}
  .ub-nav.ub-open .ub-tog{display:grid;place-items:center;width:36px;height:36px;border-radius:999px;border:0;background:rgba(255,255,255,.1);color:#fff}
  .ub-nav.ub-open .ub-tog svg{width:18px;height:18px}
  .ub-nav.ub-open .ub-tog.ub-small{display:none}
  .ub-nav.ub-open .ub-grp{display:block;padding:14px 12px 6px;font:600 11px "IBM Plex Sans",system-ui,sans-serif;letter-spacing:.09em;text-transform:uppercase;color:rgba(255,255,255,.45)}
  .ub-nav.ub-open .ub-grp.ub-empty{display:none}
  body .side.ub-nav.ub-open .side-btn{display:flex;width:100%;height:48px;flex:none;flex-direction:row;justify-content:flex-start;gap:14px;padding:0 12px;border-radius:14px}
  body .side.ub-nav.ub-open .side-lbl{position:static;opacity:1;transform:none;background:none;border:0;box-shadow:none;padding:0;font:500 15px "IBM Plex Sans",system-ui,sans-serif;color:inherit;flex:1;display:flex;gap:8px;align-items:center}
  body .side.ub-nav.ub-open .side-lbl::before{display:none}
  body .side.ub-nav.ub-open .side-n{margin-left:auto}
  body .side.ub-nav.ub-open .side-btn[data-n]:not([data-n="0"])::after{position:static;margin-left:auto}
  body .side.ub-nav.ub-open .ub-more{display:none!important}
  body.ub-sheet .ub-scrim{display:block;position:fixed;inset:0;z-index:55;background:rgba(0,0,0,.45)}
  .wrap{padding-bottom:96px!important}
}
@media print{.ub-scrim{display:none!important}}
</style>`;

export const NAV_SCRIPT = `(function(){
var CREW=window.__ubCrew&&typeof window.__ubCrew==="object"?window.__ubCrew:null;
// staff: the whole menu for this person (src/lib/menu-def.ts via hubMenu, set inline by route.ts); guests: GUEST_ORDER
var M=window.__ubMenu&&typeof window.__ubMenu==="object"&&Array.isArray(window.__ubMenu.groups)?window.__ubMenu:null;
var MAIN=CREW?${JSON.stringify(CREW_MAIN)}:${JSON.stringify(PHONE_MAIN)};
var nav=document.querySelector("nav.side");if(!nav)return;
var EN=${JSON.stringify(EN_WORDS)};
function L(k){var key="hub.nav."+k,s=window.UBL?window.UBL(key):key;return s===key?EN[k]:s;}
var X={},NS="http://www.w3.org/2000/svg",ORDER;
// a menu entry that isn't one of the page's tabs: a link or a button that looks like the tabs (icons from fixed
// constants, built with createElementNS; words as text)
var mk=function(tag,id,icon,label){var e=document.createElement(tag);e.className="side-btn ub-x";e.id="ub-nav-"+id;e.setAttribute("aria-label",label);e.setAttribute("data-tip",label);
  var sv=document.createElementNS(NS,"svg");[["viewBox","0 0 24 24"],["fill","none"],["stroke","currentColor"],["stroke-width","1.8"],["stroke-linecap","round"],["stroke-linejoin","round"],["aria-hidden","true"]].forEach(function(a){sv.setAttribute(a[0],a[1]);});
  (icon||[]).forEach(function(p){var x=document.createElementNS(NS,p[0]);for(var k in p[1])x.setAttribute(k,p[1][k]);sv.appendChild(x);});e.appendChild(sv);
  var l=document.createElement("span");l.className="side-lbl";l.textContent=label;e.appendChild(l);return e;};
var today=null,share=null;
if(M){
  ORDER=M.groups.map(function(g){return [g[1],g[2].map(function(it){
    var id=it[0],label=it[1],kind=it[2],to=it[3],icon=it[4];
    if(kind==="tab"){
      if(nav.querySelector('.side-btn[data-tab="'+to+'"]'))return to;
      if(!it[5]||id==="costbook")return null;kind="href";to=it[5];}
    var e;
    if(kind==="href"){e=mk("a",id,icon,label);e.href=to;if(id==="subs")e.classList.add("ub-subs-link");
      if(location.pathname===to)e.setAttribute("aria-current","page");}
    else if(kind==="clock"){e=mk("button","clock",icon,label);e.type="button";e.setAttribute("data-ub-clock","");e.setAttribute("data-ub-clock-dot","");
      var cd=document.createElement("span");cd.className="ub-cdot";cd.setAttribute("aria-hidden","true");e.appendChild(cd);}
    else if(kind==="today"){e=mk("button",id,icon,label);e.type="button";today=e;}
    else if(kind==="share"){e=mk("button",id,icon,label);e.type="button";e.hidden=true;share=e;}
    if(!e)return null;
    if(id==="messages"){var un=Math.max(0,Math.min(999,Math.floor(Number(M.unread)||0)));if(un)e.setAttribute("data-n",un>99?"99+":String(un));}
    X["@"+id]=e;return "@"+id;}).filter(Boolean),g[0]];});
  // the page's tabs this person's menu doesn't list (the money tabs without the money switch, which the page hides):
  // after every group, out of the way; the Cost Book button (a link, not a tab) without the money switch: out
  var listed={};ORDER.forEach(function(g){g[1].forEach(function(t){listed[t]=1;});});
  var cb=nav.querySelector('.side-btn[data-tab="costbook"]');if(cb&&!listed.costbook)cb.remove();
  // tabs the person hid (My Settings → Menu): kept on the page for its own code, out of the menu
  var HID=Array.isArray(M.hide)?M.hide:[];HID.forEach(function(t){var b=nav.querySelector('.side-btn[data-tab="'+t+'"]');if(b&&!listed[t])b.classList.add("ub-hid");});
  var rest=[].slice.call(nav.querySelectorAll(".side-btn[data-tab]")).map(function(b){return b.getAttribute("data-tab");}).filter(function(t){return !listed[t]&&HID.indexOf(t)<0;});
  if(rest.length)ORDER.push(["",rest,"rest"]);
}else ORDER=${JSON.stringify(GUEST_ORDER)}.map(function(g){return [L(g[0]),g[1]];});
if(CREW){
  document.body.classList.add("ub-crew");
  // no clock (time tracking not set up): Site Photos takes the clock's place in the phone bar
  if(CREW.clock!==true)MAIN=["schedule","punch","@messages","photos"];
}
function esc(s){return String(s).replace(/[&<>"']/g,function(c){return "&#"+c.charCodeAt(0)+";";});}
var ic=function(d){return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+d+'</svg>';};
var LEFT='<path d="M15 18l-6-6 6-6"/>',RIGHT='<path d="M9 18l6-6-6-6"/>',CLOSE='<path d="M6 6l12 12M18 6 6 18"/>',GRID='<circle cx="6" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="18" cy="12" r="1.6"/>';
nav.classList.add("ub-nav");
var btn=function(t){return t.charAt(0)==="@"?X[t]||null:nav.querySelector('.side-btn[data-tab="'+t+'"]');};
var top=document.createElement("div");top.className="ub-top";
top.innerHTML='<b></b><button type="button" class="ub-tog ub-shrink" aria-label="'+esc(L("shrink"))+'" title="'+esc(L("shrink"))+'">'+ic(LEFT)+'</button>';
// one app: the company's name on top for staff (the Hub's title for guests), as text
top.firstChild.textContent=M&&window.UB_CO_NAME?String(window.UB_CO_NAME):L("title");
var grow=document.createElement("button");grow.type="button";grow.className="ub-tog ub-small";grow.setAttribute("aria-label",L("grow"));grow.title=L("grow");grow.innerHTML=ic(RIGHT);
nav.insertBefore(top,nav.firstChild);nav.insertBefore(grow,top.nextSibling);
var heads=[];
ORDER.forEach(function(g){var h=null;if(g[0]){h=document.createElement("div");h.className="ub-grp";h.setAttribute("role","presentation");h.textContent=g[0];
  if(g[2]){h.setAttribute("data-grp",g[2]);if(g[2]==="company")h.classList.add("ub-grp-co");}nav.appendChild(h);}
  var list=[];g[1].forEach(function(t){var b=btn(t);if(b){nav.appendChild(b);list.push(b);}});if(h)heads.push([h,list]);});
MAIN.forEach(function(t,i){var b=btn(t);if(!b)return;b.classList.add("ub-main");
  if(CREW){b.setAttribute("data-ub-slot",String(i+1));var k=${JSON.stringify(CREW_SHORT)}[t];
    if(k){var sh=document.createElement("span");sh.className="ub-short";sh.setAttribute("aria-hidden","true");sh.textContent=L(k);b.appendChild(sh);}}});
// end of the menu: Tools (src/hub/topbar.ts), Company links (subs.ts, walkthrough.ts) are put before this marker
var site=document.createElement("span");site.className="ub-site";site.hidden=true;nav.appendChild(site);
var more=document.createElement("button");more.type="button";more.className="ub-more";more.setAttribute("aria-label",L("moreSections"));more.innerHTML=ic(GRID)+'<span>'+esc(L("more"))+'</span>';
var punch=btn("punch");nav.insertBefore(more,punch?punch.nextSibling:null);
var scrim=document.createElement("div");scrim.className="ub-scrim";document.body.appendChild(scrim);
// Today: Company View with the Today boxes (the page's own "All Projects" button), on the overview
function isToday(){var h=document.getElementById("top-home");return !!h&&h.classList.contains("on")&&(location.hash===""||location.hash==="#overview");}
if(today)today.addEventListener("click",function(){var h=document.getElementById("top-home");if(!h){location.href="/hub";return;}
  h.click();var o=nav.querySelector('.side-btn[data-tab="overview"]');if(o&&location.hash!=="#overview")o.click();setTimeout(sync,0);});
if(share)share.addEventListener("click",function(){var a=document.querySelector(".ub-share");if(a)a.click();});
function sync(){
  if(today){var on=isToday();if((today.getAttribute("aria-current")==="page")!==on){if(on)today.setAttribute("aria-current","page");else today.removeAttribute("aria-current");}
    if(document.body.classList.contains("ub-today-on")!==on)document.body.classList.toggle("ub-today-on",on);}
  if(share){var a=document.querySelector(".ub-share"),vis=!!a&&!a.hidden;if(share.hidden===vis)share.hidden=!vis;}
  heads.forEach(function(x){var vis=x[1].some(function(b){return getComputedStyle(b).display!=="none";});x[0].classList.toggle("ub-empty",!vis);});}
if(today||share){addEventListener("hashchange",function(){setTimeout(sync,0);});
  var th=document.getElementById("top-home");if(th)new MutationObserver(sync).observe(th,{attributes:true,attributeFilter:["class"]});
  var tn=document.getElementById("tb-name");if(tn)new MutationObserver(function(){setTimeout(sync,0);}).observe(tn,{childList:true,characterData:true,subtree:true});
  setTimeout(sync,1200);setTimeout(sync,2500);}
var KEY=${JSON.stringify(NAV_KEY)};
function want(){var s=null;try{s=localStorage.getItem(KEY);}catch(e){}return s?s==="big":innerWidth>=1000;}
function setBig(v,save){document.body.classList.toggle("ub-big",v);if(save){try{localStorage.setItem(KEY,v?"big":"small");}catch(e){}}sync();}
var phone=function(){return innerWidth<=760;},pad=function(){return innerWidth>760&&innerWidth<1000;};
function sheet(v){nav.classList.toggle("ub-open",v);document.body.classList.toggle("ub-sheet",v);top.querySelector(".ub-shrink").innerHTML=ic(v?CLOSE:LEFT);sync();}
top.querySelector(".ub-shrink").addEventListener("click",function(){if(phone())sheet(false);else setBig(false,!pad());});
grow.addEventListener("click",function(){setBig(true,!pad());});
more.addEventListener("click",function(){sheet(true);});
scrim.addEventListener("click",function(){if(phone())sheet(false);else setBig(false,false);});
nav.addEventListener("click",function(e){if(e.target.closest(".side-btn")){if(phone())sheet(false);else if(pad())setBig(false,false);}});
addEventListener("keydown",function(e){if(e.key==="Escape"){if(nav.classList.contains("ub-open"))sheet(false);else if(pad())setBig(false,false);}});
setBig(pad()?false:want(),false);
addEventListener("resize",function(){if(!phone()&&nav.classList.contains("ub-open"))sheet(false);});
new MutationObserver(sync).observe(document.body,{attributes:true,attributeFilter:["class"]});
setTimeout(sync,300);
})();`;
