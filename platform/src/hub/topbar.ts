// A quieter Project Hub top bar (owner 2026-12-09, "do what you think is best"). The top bar keeps only the project
// picker, the clock (src/hub/clock.ts) and ✦ Ask (src/hub/assistant.ts). Everything else the page puts there (the
// 3-week lookahead, the update log, all projects, Needs Your Call, project settings, search invoices, my settings) is
// listed under "Tools" in the side menu (src/hub/nav.ts): on computers in the sidebar, on phones in the bottom bar's
// "More" sheet (the bottom bar itself stays at 4 sections + More). The page's own Calendar and Invoices buttons are
// only hidden: the menu already has those tabs.
//
// The page's buttons stay where they are, only visually hidden (still laid out, so the page's own code keeps showing
// and hiding them per project and its pop-ups open near the top bar). Each menu entry clicks the page's button, copies
// its icon (cloneNode) and shows it only while the page would show the button. Needs Your Call's number is copied to
// its menu entry and, on phones, to "More". No innerHTML (DOM building only). Words: hub.nav.tools, hub.tools.*,
// hub.top.* (src/lib/i18n). Motion: the press/hover values of the globals.css tokens (--dur-press 120ms, --ease-out
// cubic-bezier(0.23,1,0.32,1)); the Hub has no tokens of its own.

import { hubTools } from "@/lib/menu-def";
import { t } from "@/lib/i18n";

// [page element id or selector, entry id, word key, English fallback, where] — built from the one menu definition
// (src/lib/menu-def.ts, Tools group). Owner 2026-12-08: Tools shows Search Invoices, Assistant, Needs Your Call, Update
// Log; "More Tools" opens a pop-up with the rest. Project Settings left Tools: it is a button at the top of each project
// (PROJECT_SETTINGS below).
const MOVE: [string, string, string, string, "main" | "more"][] = hubTools().map(([sel, id, key, where]) => [sel, id, key, t("en", key), where]);

const ASSIST_ICON = '<path d="M12 3.5l1.9 5.1 5.1 1.9-5.1 1.9L12 17.5l-1.9-5.1L5 10.5l5.1-1.9z"/><path d="M18.5 15.5l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8z"/>';
const DOTS_ICON = '<circle cx="6" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="18" cy="12" r="1.6"/>';
// already in the menu as tabs
const HIDE = ["#top-cal", "#top-inv", "#btn-settings"];

export const TOPBAR_STYLE = `<style>
/* the page's own buttons, moved to the menu: hidden but still laid out. Their children stay rendered: sync() below reads
   the bell badge's computed display to copy Needs Your Call's number (overflow:hidden on the button keeps them from
   widening the page) */
html body header.topbar .ub-moved{position:absolute!important;top:0!important;left:0!important;width:1px!important;height:1px!important;min-width:0!important;padding:0!important;margin:0!important;
  overflow:hidden!important;clip-path:inset(50%)!important;opacity:0!important;pointer-events:none!important;border:0!important}
html body header.topbar .tb-r .ibtn[data-tip]::after{left:auto;right:0;transform:translate(0,-4px)}
html body header.topbar .tb-r .ibtn:hover::after,html body header.topbar .tb-r .ibtn:focus-visible::after{transform:translate(0,0)}
html body header.topbar .tb-l{min-width:0}
/* "Tools" in the side menu */
.ub-nav .ub-tool{position:relative;display:grid;place-items:center;width:46px;height:40px;flex:none;padding:0;border:0;border-radius:999px;background:transparent;
  color:rgba(255,255,255,.7);font:500 14px "IBM Plex Sans",system-ui,sans-serif;cursor:pointer;text-align:left;
  transition:background-color 120ms cubic-bezier(0.23,1,0.32,1),color 120ms cubic-bezier(0.23,1,0.32,1),transform 120ms cubic-bezier(0.23,1,0.32,1)}
.ub-nav .ub-tool[hidden]{display:none!important}
.ub-nav .ub-tool:active{transform:scale(.97)}
.ub-nav .ub-tool .ub-ti{display:grid;place-items:center;width:20px;height:20px;flex:none}
.ub-nav .ub-tool .ub-ti svg{width:19px;height:19px}
.ub-nav .ub-tool .ub-ti img{width:20px;height:20px;border-radius:50%;object-fit:cover;display:block}
.ub-nav .ub-tool .ub-ti .ub-ini{font:600 9.5px "IBM Plex Sans",system-ui,sans-serif;width:20px;height:20px;border-radius:50%;display:grid;place-items:center;background:rgba(255,255,255,.16);color:#fff}
.ub-nav .ub-tool .ub-tl{display:none;flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ub-nav .ub-tool .ub-tn{position:absolute;top:2px;right:4px;min-width:17px;height:17px;padding:0 5px;border-radius:999px;background:#6aa8ff;color:#0d1420;
  font:600 10.5px/17px "IBM Plex Sans",system-ui,sans-serif;text-align:center}
.ub-nav .ub-tool .ub-tn[hidden]{display:none}
@media (hover:hover) and (pointer:fine){.ub-nav .ub-tool:hover{background:rgba(255,255,255,.08);color:#fff}}
.ub-nav .ub-tools-h{display:none}
.ub-more .ub-more-n{position:absolute;top:4px;right:calc(50% - 22px);min-width:16px;height:16px;padding:0 4px;border-radius:999px;background:#6aa8ff;color:#0d1420;
  font:600 10px/16px "IBM Plex Sans",system-ui,sans-serif;text-align:center}
.ub-more .ub-more-n[hidden]{display:none}
.ub-more{position:relative}
.ub-nav .ub-tools-mini{display:none!important}
@media (min-width:761px){
  /* icon-only menu: one "Tools" button (opens the menu with words) instead of every tool */
  body:not(.ub-big) .side.ub-nav .ub-tool:not(.ub-tools-mini){display:none!important}
  body:not(.ub-big) .side.ub-nav .ub-tool.ub-tools-mini{display:grid!important}
  /* an icon-only menu taller than the window (many sections): top to bottom of the window, scrolls */
  body:not(.ub-big) .side.ub-nav.ub-tall{top:18px;bottom:18px;transform:none;overflow-y:auto;overflow-x:hidden;overscroll-behavior:contain;scrollbar-width:none;justify-content:flex-start}
  body:not(.ub-big) .side.ub-nav.ub-tall::-webkit-scrollbar{display:none}
  body.ub-big .ub-nav .ub-tools-h{display:block}
  body.ub-big .side.ub-nav .ub-tool{width:100%;height:40px;border-radius:12px;display:flex;align-items:center;gap:12px;padding:0 12px;justify-content:flex-start}
  body.ub-big .ub-nav .ub-tool .ub-tl{display:block}
  body.ub-big .ub-nav .ub-tool .ub-tn{position:static;margin-left:auto}
}
@media (max-width:760px){
  body .side.ub-nav:not(.ub-open) .ub-tool{display:none!important}
  /* in the More sheet the tools come first, under the title (Needs Your Call's number is on More) */
  body .side.ub-nav.ub-open>*{order:1}body .side.ub-nav.ub-open>.ub-top{order:-2}body .side.ub-nav.ub-open>:is(.ub-tools-h,.ub-tool){order:-1}
  .ub-nav.ub-open .ub-tools-h{display:block;padding:14px 12px 6px;font:600 11px "IBM Plex Sans",system-ui,sans-serif;letter-spacing:.09em;text-transform:uppercase;color:rgba(255,255,255,.45)}
  body .side.ub-nav.ub-open .ub-tool{width:100%;height:48px;border-radius:14px;display:flex;align-items:center;gap:14px;padding:0 12px;justify-content:flex-start;font-size:15px}
  .ub-nav.ub-open .ub-tool .ub-tl{display:block}
  .ub-nav.ub-open .ub-tool .ub-tn{position:static;margin-left:auto}
  /* the top bar: project picker, clock, Ask */
  html body header.topbar .tb-c{flex:1 1 auto;min-width:0}
}
@media (prefers-reduced-motion:reduce){.ub-nav .ub-tool:active{transform:none}}
/* "More Tools" pop-up (owner 2026-12-08): a dark 95% box beside the button; on phones a sheet at the bottom */
.ub-tpop{position:fixed;z-index:80;min-width:230px;max-width:calc(100vw - 24px);padding:6px;border-radius:16px;background:rgba(20,19,21,.95);border:1px solid rgba(255,255,255,.14);
  box-shadow:0 18px 40px -12px rgba(0,0,0,.7);display:flex;flex-direction:column;gap:2px;transform-origin:left top;
  transition:opacity 160ms cubic-bezier(0.23,1,0.32,1),transform 160ms cubic-bezier(0.23,1,0.32,1)}
.ub-tpop[hidden]{display:none}
.ub-tpop .ub-tool{width:100%;height:42px;border-radius:12px;display:flex;align-items:center;gap:12px;padding:0 12px;justify-content:flex-start;position:relative;border:0;background:transparent;
  color:rgba(255,255,255,.85);font:500 14px "IBM Plex Sans",system-ui,sans-serif;cursor:pointer;text-align:left}
.ub-tpop .ub-tool[hidden]{display:none}
.ub-tpop .ub-tool .ub-ti{display:grid;place-items:center;width:20px;height:20px;flex:none}.ub-tpop .ub-tool .ub-ti svg{width:19px;height:19px}
.ub-tpop .ub-tool .ub-ti img{width:20px;height:20px;border-radius:50%;object-fit:cover;display:block}
.ub-tpop .ub-tool .ub-tl{display:block;flex:1}
.ub-tpop .ub-tool:hover,.ub-tpop .ub-tool:focus-visible{background:rgba(255,255,255,.1);color:#fff;outline:none}
@media (max-width:760px){.ub-tpop{left:12px!important;right:12px;top:auto!important;bottom:calc(12px + env(safe-area-inset-bottom,0px));transform-origin:center bottom}
  .ub-tpop .ub-tool{height:48px;font-size:15px}}
@media (prefers-reduced-motion:reduce){.ub-tpop{transition:none}}
/* Project Settings: a button at the top of each project (owner 2026-12-08) */
.ub-projbar{display:flex;justify-content:flex-end;margin:0 0 10px}.ub-projbar[hidden]{display:none}
.ub-projset{display:inline-flex;align-items:center;gap:8px;height:36px;padding:0 14px;border-radius:999px;background:rgba(14,14,16,.95);border:1px solid rgba(255,255,255,.18);
  color:#fff;font:500 13.5px "IBM Plex Sans",system-ui,sans-serif;cursor:pointer;transition:background-color 120ms cubic-bezier(0.23,1,0.32,1),transform 120ms cubic-bezier(0.23,1,0.32,1)}
.ub-projset:hover{background:rgba(40,38,42,.95)}.ub-projset:active{transform:scale(.97)}.ub-projset svg{width:16px;height:16px}
@media print{.ub-tool,.ub-tools-h,.ub-tpop,.ub-projbar{display:none!important}}
</style>`;

// window.__ubAssist (set inline by src/app/hub/route.ts) says whether this person has the assistant; the script itself is a fixed, cached file.
export const TOPBAR_SCRIPT = `(function(){
var MOVE=${JSON.stringify(MOVE)},HIDE=${JSON.stringify(HIDE)},ASSIST=window.__ubAssist===true;
var bar=document.querySelector("header.topbar"),nav=document.querySelector("nav.side.ub-nav");if(!bar||!nav)return;
function L(k,en){var s=window.UBL?window.UBL(k):k;return s===k?en:s;}
function hideEl(el){if(!el||el.classList.contains("ub-moved"))return;el.classList.add("ub-moved");el.setAttribute("tabindex","-1");el.setAttribute("aria-hidden","true");}
var head=document.createElement("div");head.className="ub-grp ub-tools-h";head.setAttribute("role","presentation");head.textContent=L("hub.nav.tools","Tools");
var site=nav.querySelector(".ub-site");nav.insertBefore(head,site);
// the icon-only menu (computers, iPad) has no room for 7 more icons: one "Tools" button opens the menu with words
var mini=document.createElement("button");mini.type="button";mini.className="ub-tool ub-tools-mini";mini.id="ub-t-tools";
mini.title=L("hub.nav.tools","Tools");mini.setAttribute("aria-label",mini.title);
var mi=document.createElement("span");mi.className="ub-ti";mi.setAttribute("aria-hidden","true");
var NS="http://www.w3.org/2000/svg",sv=document.createElementNS(NS,"svg");
[["viewBox","0 0 24 24"],["fill","none"],["stroke","currentColor"],["stroke-width","1.8"],["stroke-linecap","round"],["stroke-linejoin","round"]].forEach(function(a){sv.setAttribute(a[0],a[1]);});
[[4.5,4.5],[13.5,4.5],[4.5,13.5],[13.5,13.5]].forEach(function(p){var r=document.createElementNS(NS,"rect");r.setAttribute("x",p[0]);r.setAttribute("y",p[1]);r.setAttribute("width","6");r.setAttribute("height","6");r.setAttribute("rx","1.6");sv.appendChild(r);});
mi.appendChild(sv);var miN=document.createElement("span");miN.className="ub-tn";miN.hidden=true;miN.setAttribute("aria-hidden","true");
// right under the expand button at the top, so it is on screen however long the menu is
var grow=nav.querySelector(".ub-tog.ub-small");
mini.appendChild(mi);mini.appendChild(miN);nav.insertBefore(mini,grow?grow.nextSibling:site);
mini.addEventListener("click",function(){if(grow)grow.click();});
var items=[];
var pop=document.createElement("div");pop.className="ub-tpop";pop.id="ub-tpop";pop.hidden=true;pop.setAttribute("role","menu");document.body.appendChild(pop);
// fixed icons only (constants in this file), parsed as SVG, not HTML
function svgOf(d){var x=new DOMParser().parseFromString('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+d+'</svg>',"image/svg+xml");return document.importNode(x.documentElement,true);}
function closePop(){if(pop.hidden)return;pop.hidden=true;moreBtn.setAttribute("aria-expanded","false");}
function make(m){
  var b=document.createElement("button");b.type="button";b.className="ub-tool";b.id="ub-t-"+m[1];b.hidden=true;
  var ic=document.createElement("span");ic.className="ub-ti";ic.setAttribute("aria-hidden","true");
  var lb=document.createElement("span");lb.className="ub-tl";lb.textContent=L(m[2],m[3]);
  var n=document.createElement("span");n.className="ub-tn";n.hidden=true;n.setAttribute("aria-hidden","true");
  b.appendChild(ic);b.appendChild(lb);b.appendChild(n);b.title=lb.textContent;b.setAttribute("aria-label",lb.textContent);
  if(m[4]==="more"){b.setAttribute("role","menuitem");pop.appendChild(b);}else nav.insertBefore(b,site);
  return b;
}
// staff: only the tools in this person's menu (src/lib/menu-def.ts via window.__ubMenu.tools)
var TL=window.__ubMenu&&Array.isArray(window.__ubMenu.tools)?window.__ubMenu.tools:null;
MOVE.forEach(function(m){
  if(TL&&TL.indexOf(m[1])<0)return;
  if(m[1]==="assistant"){
    if(!ASSIST)return;
    var ab=make(m);ab.hidden=false;ab.querySelector(".ub-ti").appendChild(svgOf(${JSON.stringify(ASSIST_ICON)}));
    // owner 2026-12-09: opens the side chat (✦ Ask, src/hub/assistant.ts) right here instead of leaving the Hub;
    // the chat is saved, so it's on the Assistant page too. Without the side chat (it failed to load), the page.
    ab.addEventListener("click",function(){
      if(nav.classList.contains("ub-open")){nav.classList.remove("ub-open");document.body.classList.remove("ub-sheet");}
      var ask=document.getElementById("ub-ask");
      if(!ask){location.href="/assistant";return;}
      if(ask.getAttribute("aria-expanded")!=="true")ask.click();
    });return;
  }
  var b=make(m),ic=b.querySelector(".ub-ti"),n=b.querySelector(".ub-tn");
  var it={sel:m[0],key:m[1],btn:b,icon:ic,num:n,label:b.title,el:null};items.push(it);
  b.addEventListener("click",function(){
    closePop();
    if(nav.classList.contains("ub-open")){nav.classList.remove("ub-open");document.body.classList.remove("ub-sheet");}
    var el=it.el;if(!el)return;
    if(el.tagName==="A"){location.href=el.href;return;}
    el.click();
  });
});
// "More Tools": opens the pop-up with the rest
var moreBtn=make(["","moretools","hub.tools.more","More Tools","main"]);moreBtn.hidden=false;
moreBtn.querySelector(".ub-ti").appendChild(svgOf(${JSON.stringify(DOTS_ICON)}));
moreBtn.setAttribute("aria-haspopup","menu");moreBtn.setAttribute("aria-expanded","false");moreBtn.setAttribute("aria-controls","ub-tpop");
moreBtn.addEventListener("click",function(e){e.stopPropagation();
  if(!pop.hidden){closePop();return;}
  var r=moreBtn.getBoundingClientRect();pop.hidden=false;moreBtn.setAttribute("aria-expanded","true");
  var h=pop.offsetHeight,top=Math.max(12,Math.min(r.top,innerHeight-h-12));
  pop.style.left=Math.min(r.right+8,innerWidth-pop.offsetWidth-12)+"px";pop.style.top=top+"px";
  var f=pop.querySelector(".ub-tool:not([hidden])");if(f)f.focus();});
document.addEventListener("click",function(e){if(!pop.hidden&&!pop.contains(e.target))closePop();});
addEventListener("keydown",function(e){if(e.key==="Escape"&&!pop.hidden){closePop();moreBtn.focus();}});
addEventListener("resize",closePop);
// Project Settings: a button at the top of each project; shown while the page would show its own settings button
var projBar=document.createElement("div");projBar.className="ub-projbar";projBar.hidden=true;
var projSet=document.createElement("button");projSet.type="button";projSet.className="ub-projset";projSet.id="ub-projset";
projSet.appendChild(svgOf('<circle cx="12" cy="12" r="3"/><path d="M12 3.5v2M12 18.5v2M3.5 12h2M18.5 12h2M6 6l1.4 1.4M16.6 16.6 18 18M6 18l1.4-1.4M16.6 7.4 18 6"/>'));
var psl=document.createElement("span");psl.textContent=L("hub.tools.projectSettings","Project Settings");projSet.appendChild(psl);projBar.appendChild(projSet);
// the field crew's Clock / Messages buttons (src/hub/crew.ts) stay first
var mainEl=document.querySelector("main"),crewEl=document.getElementById("ub-crew");if(mainEl)mainEl.insertBefore(projBar,crewEl&&crewEl.parentNode===mainEl?crewEl.nextSibling:mainEl.firstChild);
projSet.addEventListener("click",function(){var el=document.getElementById("btn-settings");if(el)el.click();});
function icon(it){
  var el=it.el;while(it.icon.firstChild)it.icon.removeChild(it.icon.firstChild);
  var svg=el.querySelector("svg"),img=el.querySelector("img");
  if(svg)it.icon.appendChild(svg.cloneNode(true));
  else if(img){var i=img.cloneNode(false);i.removeAttribute("id");i.alt="";it.icon.appendChild(i);}
  else{var s=document.createElement("span");s.className="ub-ini";s.textContent=(el.textContent||"").trim().slice(0,2);it.icon.appendChild(s);}
}
var more=nav.querySelector(".ub-more"),moreN=null,moreLbl=more?more.getAttribute("aria-label"):"";
if(more){moreN=document.createElement("span");moreN.className="ub-more-n";moreN.hidden=true;moreN.setAttribute("aria-hidden","true");more.appendChild(moreN);}
var busy=false;
function sync(){
  if(busy)return;busy=true;
  try{
    HIDE.forEach(function(s){hideEl(bar.querySelector(s));});
    var bs=document.getElementById("btn-settings"),ps=!!bs&&!bs.hidden&&getComputedStyle(bs).display!=="none";if(projBar.hidden===ps)projBar.hidden=!ps;
    items.forEach(function(it){
      var el=document.querySelector(it.sel);
      if(el!==it.el){it.el=el;if(el){hideEl(el);icon(it);}}
      if(!el){it.btn.hidden=true;return;}
      if(it.key==="me"&&el.querySelector("img")&&!it.icon.querySelector("img"))icon(it);
      // shown when the page would show the button; My settings always (the page hides its circle on phones)
      var shown=it.key==="me"||(!el.hidden&&getComputedStyle(el).display!=="none");
      if(it.btn.hidden===shown)it.btn.hidden=!shown;
      var badge=el.querySelector(".ibadge"),t=badge&&!badge.hidden&&getComputedStyle(badge).display!=="none"?(badge.textContent||"").trim():"";
      if(it.num.textContent!==t)it.num.textContent=t;
      if(it.num.hidden!==!t)it.num.hidden=!t;
      var al=it.label+(t?" ("+t+")":"");if(it.btn.getAttribute("aria-label")!==al)it.btn.setAttribute("aria-label",al);
      if(it.key==="bell"){var on=!!t&&shown;
        if(miN.textContent!==(on?t:""))miN.textContent=on?t:"";if(miN.hidden!==!on)miN.hidden=!on;
        var tl=mini.title+(on?" · "+it.label+" ("+t+")":"");if(mini.getAttribute("aria-label")!==tl)mini.setAttribute("aria-label",tl);
        if(moreN){if(moreN.textContent!==(on?t:""))moreN.textContent=on?t:"";if(moreN.hidden!==!on)moreN.hidden=!on;
          var ml=moreLbl+(on?" · "+it.label+" ("+t+")":"");if(more.getAttribute("aria-label")!==ml)more.setAttribute("aria-label",ml);}}
    });
    fit();
  }finally{busy=false;}
}
function fit(){
  var small=innerWidth>760&&!document.body.classList.contains("ub-big");
  var tall=small&&nav.scrollHeight>innerHeight-36;
  if(nav.classList.contains("ub-tall")!==tall)nav.classList.toggle("ub-tall",tall);
}
addEventListener("resize",later);
var q=0;function later(){if(q)return;q=requestAnimationFrame(function(){q=0;sync();});}
new MutationObserver(later).observe(bar,{subtree:true,childList:true,attributes:true,characterData:true,attributeFilter:["hidden","class","style"]});
new MutationObserver(later).observe(document.body,{attributes:true,attributeFilter:["class"]});
sync();setTimeout(sync,400);setTimeout(sync,1500);
// ?tool=<id>: a Tools entry pressed on a page that isn't the Hub (src/hub/sitemenu.ts) opens that tool here, once the
// page has put its button in (the address is tidied first, so a reload doesn't open it again)
var TQ=null;try{var tq=new URLSearchParams(location.search);TQ=tq.get("tool");if(TQ){tq.delete("tool");var tr=tq.toString();history.replaceState(null,"",location.pathname+(tr?"?"+tr:"")+location.hash);}}catch(e){}
if(TQ&&/^[a-z]{2,12}$/.test(TQ)){var tries=0;(function go(){var it=items.filter(function(x){return x.key===TQ;})[0];
  if(it&&it.el&&!it.btn.hidden){if(it.el.tagName==="A")location.href=it.el.href;else it.el.click();return;}if(++tries<40)setTimeout(go,250);})();}
})();`;
