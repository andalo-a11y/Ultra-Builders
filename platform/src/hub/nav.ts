// Labeled side menu for the Project Hub (owner request 2026-12-05), added on top of the artifact's page
// without changing it (same approach as the Job Cost tab).
//  - Computers: a sidebar with words, grouped (Project / Field / Money), and a button to shrink it to icons.
//    The choice is remembered on that device.
//  - iPad (761–999 px wide): starts as icons; opening it slides the menu over the page.
//  - Phones (owner 2026-12-06: "fix the phone bottom bar"): 4 main sections with words under the icons,
//    plus "More", which opens every section as a list.
// Only rearranges the existing buttons; the Hub's own code still switches tabs.

import { NAV_KEY } from "@/lib/nav";

// group names are word keys (src/lib/i18n, "hub.nav.…"); the page shows them in the person's language
// "guests" (From clients & subs, src/hub/guests.ts) is per project: it sits with the project items, not on top of the
// menu (owner 2026-12-09). Tabs not listed here stay where the page put them, i.e. above every group.
const ORDER: [string, string[]][] = [
  ["project", ["overview", "calendar", "schedule", "guests"]],
  ["field", ["documents", "rfis", "photos", "punch", "closeout"]],
  ["money", ["invoices", "estimates", "costbook", "budget", "jobcost", "estimator", "changes", "draws"]],   // owner 2026-12-08 order; Cost Book (a link, src/hub/estimator.ts) after Estimate / Takeoff, owner 2026-12-09
];
const EN_WORDS = { project: "Project", field: "Field", money: "Money", title: "Project Hub", shrink: "Make the menu smaller", grow: "Show the menu with words", back: "Back to Website", more: "More", moreSections: "More sections" };
const PHONE_MAIN = ["overview", "calendar", "photos", "punch"];

export const NAV_STYLE = `<style>
body .side.ub-nav .side-ind{display:none!important}
.ub-nav .ub-grp,.ub-nav .ub-top,.ub-nav .ub-site,.ub-more,.ub-scrim,.ub-tog.ub-small{display:none}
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
  body.ub-big .ub-nav .ub-site{display:flex;align-items:center;gap:12px;height:40px;padding:0 12px;margin-top:auto;border-top:1px solid rgba(255,255,255,.1);
    border-radius:0;color:rgba(255,255,255,.7);font:500 14px "IBM Plex Sans",system-ui,sans-serif;text-decoration:none;padding-top:10px;height:auto;min-height:40px}
  .ub-site:hover{color:#fff}
  .ub-site svg,.ub-tog svg{width:18px;height:18px;flex:none}
  body.ub-big #ub-home{display:none}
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
  #ub-home{display:none!important}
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
  .ub-nav.ub-open .ub-site{display:flex;align-items:center;gap:14px;min-height:48px;padding:0 12px;margin-top:8px;border-top:1px solid rgba(255,255,255,.1);color:rgba(255,255,255,.75);font:500 15px "IBM Plex Sans",system-ui,sans-serif;text-decoration:none}
  .ub-nav.ub-open .ub-site svg{width:20px;height:20px}
  body.ub-sheet .ub-scrim{display:block;position:fixed;inset:0;z-index:55;background:rgba(0,0,0,.45)}
  .wrap{padding-bottom:96px!important}
}
@media print{.ub-scrim{display:none!important}}
</style>`;

export const NAV_SCRIPT = `(function(){
var ORDER=${JSON.stringify(ORDER)},MAIN=${JSON.stringify(PHONE_MAIN)};
var nav=document.querySelector("nav.side");if(!nav)return;
var EN=${JSON.stringify(EN_WORDS)};
function L(k){var key="hub.nav."+k,s=window.UBL?window.UBL(key):key;return s===key?EN[k]:s;}
function esc(s){return String(s).replace(/[&<>"']/g,function(c){return "&#"+c.charCodeAt(0)+";";});}
var ic=function(d){return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+d+'</svg>';};
var LEFT='<path d="M15 18l-6-6 6-6"/>',RIGHT='<path d="M9 18l6-6-6-6"/>',CLOSE='<path d="M6 6l12 12M18 6 6 18"/>',PANEL='<rect x="3.5" y="4.5" width="17" height="15" rx="3"/><path d="M9.5 4.5v15"/>',GRID='<circle cx="6" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="18" cy="12" r="1.6"/>';
nav.classList.add("ub-nav");
var btn=function(t){return nav.querySelector('.side-btn[data-tab="'+t+'"]');};
var top=document.createElement("div");top.className="ub-top";
top.innerHTML='<b>'+esc(L("title"))+'</b><button type="button" class="ub-tog ub-shrink" aria-label="'+esc(L("shrink"))+'" title="'+esc(L("shrink"))+'">'+ic(LEFT)+'</button>';
var grow=document.createElement("button");grow.type="button";grow.className="ub-tog ub-small";grow.setAttribute("aria-label",L("grow"));grow.title=L("grow");grow.innerHTML=ic(RIGHT);
nav.insertBefore(top,nav.firstChild);nav.insertBefore(grow,top.nextSibling);
var heads=[];
ORDER.forEach(function(g){var h=document.createElement("div");h.className="ub-grp";h.setAttribute("role","presentation");h.textContent=L(g[0]);nav.appendChild(h);
  var list=[];g[1].forEach(function(t){var b=btn(t);if(b){nav.appendChild(b);list.push(b);}});heads.push([h,list]);});
nav.querySelectorAll(".side-btn").forEach(function(b){if(MAIN.indexOf(b.dataset.tab)>=0)b.classList.add("ub-main");});
var site=document.createElement("a");site.className="ub-site";site.href="/home";site.innerHTML=ic(LEFT)+'<span>'+esc(L("back"))+'</span>';nav.appendChild(site);
var more=document.createElement("button");more.type="button";more.className="ub-more";more.setAttribute("aria-label",L("moreSections"));more.innerHTML=ic(GRID)+'<span>'+esc(L("more"))+'</span>';
var punch=btn("punch");nav.insertBefore(more,punch?punch.nextSibling:null);
var scrim=document.createElement("div");scrim.className="ub-scrim";document.body.appendChild(scrim);
function sync(){heads.forEach(function(x){var vis=x[1].some(function(b){return getComputedStyle(b).display!=="none";});x[0].classList.toggle("ub-empty",!vis);});}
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
