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

// [page element id or selector, entry id, word key, English fallback]
const MOVE: [string, string, string, string][] = [
  ["#top-home", "home", "hub.tools.allProjects", "All projects"],
  ["#top-bell", "bell", "hub.top.bell", "Needs Your Call"],
  ["#top-dates", "dates", "hub.top.lookahead", "3-Week Lookahead"],
  ["#top-log", "log", "hub.top.log", "Update Log"],
  ["#btn-settings", "settings", "hub.tools.projectSettings", "Project settings"],
  ["#top-search", "search", "hub.top.search", "Search Invoices"],
  ["header.topbar a.me", "me", "hub.top.mySettings", "My settings"],
];
// already in the menu as tabs
const HIDE = ["#top-cal", "#top-inv"];

export const TOPBAR_STYLE = `<style>
/* the page's own buttons, moved to the menu: hidden but still laid out */
html body header.topbar .ub-moved{position:absolute!important;width:1px!important;height:1px!important;min-width:0!important;padding:0!important;margin:0!important;
  overflow:hidden!important;clip-path:inset(50%)!important;opacity:0!important;pointer-events:none!important;border:0!important}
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
@media print{.ub-tool,.ub-tools-h{display:none!important}}
</style>`;

export const TOPBAR_SCRIPT = `(function(){
var MOVE=${JSON.stringify(MOVE)},HIDE=${JSON.stringify(HIDE)};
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
MOVE.forEach(function(m){
  var b=document.createElement("button");b.type="button";b.className="ub-tool";b.id="ub-t-"+m[1];b.hidden=true;
  var ic=document.createElement("span");ic.className="ub-ti";ic.setAttribute("aria-hidden","true");
  var lb=document.createElement("span");lb.className="ub-tl";lb.textContent=L(m[2],m[3]);
  var n=document.createElement("span");n.className="ub-tn";n.hidden=true;n.setAttribute("aria-hidden","true");
  b.appendChild(ic);b.appendChild(lb);b.appendChild(n);b.title=lb.textContent;b.setAttribute("aria-label",lb.textContent);
  nav.insertBefore(b,site);
  var it={sel:m[0],key:m[1],btn:b,icon:ic,num:n,label:lb.textContent,el:null};items.push(it);
  b.addEventListener("click",function(){
    if(nav.classList.contains("ub-open")){nav.classList.remove("ub-open");document.body.classList.remove("ub-sheet");}
    var el=it.el;if(!el)return;
    if(el.tagName==="A"){location.href=el.href;return;}
    el.click();
  });
});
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
})();`;
