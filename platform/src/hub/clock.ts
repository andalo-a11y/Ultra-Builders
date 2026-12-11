// Clock in / out inside the Project Hub (owner 2026-12-09). Staff only: route.ts adds it to the staff Hub, never to the
// Portals page (clients, subs, architects). The Hub page isn't React, so it shows the website's own clock
// (TimeClock, the same buttons, questions and database functions as the Time page) from /clock/embed in a frame,
// started on the project open in the Hub.
//  - Top bar: a clock button before the bell. Off the clock: "Clock in"; on the clock: a green dot and the time so far.
//    Phones: an icon button (green dot when on the clock), always in the top bar, one tap away from any tab.
//  - Computers: the clock slides in on the right as a card; phones: a bottom sheet (drag down or tap outside to close).
//  - Anything with data-ub-clock (the "Today" box on the overview, src/hub/today.ts) opens it too.
// The frame loads on first open and again only when the open project changed. Messages are checked for this website's
// origin AND the frame's window. Words: hub.clock.* (src/lib/i18n). Motion: the assistant panel's values
// (src/hub/assistant.ts, copied from the globals.css tokens; the Hub has none of its own).

export type ClockState = { on: boolean; project: string; since: string };

const ICON = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="13" r="7.5"/><path d="M12 9.5V13l2.5 1.6"/><path d="M9.5 3h5"/></svg>`;

export const CLOCK_STYLE = `<style>
:root{--ub-ck-w:420px;--ub-ck-gap:18px;--ub-ck-ease:cubic-bezier(0.32,0.72,0,1);--ub-ck-out:cubic-bezier(0.23,1,0.32,1);--ub-ck-in-t:280ms;--ub-ck-out-t:200ms}
#ub-clock{position:relative;display:inline-flex;align-items:center;gap:8px;height:44px;padding:0 16px 0 13px;border-radius:999px;flex:none;
  border:1px solid rgba(255,255,255,.16);background:rgba(20,19,21,.95);color:rgba(255,255,255,.92);font:inherit;font-size:14px;font-weight:500;cursor:pointer;white-space:nowrap;
  -webkit-backdrop-filter:blur(20px);backdrop-filter:blur(20px);transition:background-color .15s ease,color .15s ease,transform 120ms var(--ub-ck-out)}
#ub-clock svg{width:19px;height:19px;flex:none}
#ub-clock:active{transform:scale(.97)}
@media (hover:hover) and (pointer:fine){#ub-clock:hover{background:rgba(40,38,42,.9);color:#fff}}
#ub-clock[data-on="true"]{border-color:rgba(94,230,154,.55);color:#fff}
#ub-clock .ub-ck-dot{display:none;position:absolute;top:5px;right:5px;width:9px;height:9px;border-radius:50%;background:#5ee69a;box-shadow:0 0 0 2px rgba(20,19,21,.95)}
#ub-clock[data-on="true"] .ub-ck-dot{display:block}
#ub-clock[aria-expanded="true"]{background:#f4f1ec;color:#141316;border-color:#f4f1ec}
#ub-ck-scrim,#ub-ck .ub-ck-grab{display:none}
#ub-ck{position:fixed;top:calc(var(--ub-ck-gap) + env(safe-area-inset-top,0px));right:var(--ub-ck-gap);bottom:var(--ub-ck-gap);z-index:48;width:var(--ub-ck-w);max-width:calc(100vw - 2 * var(--ub-ck-gap));
  display:flex;flex-direction:column;overflow:hidden;border-radius:24px;background:rgba(20,19,21,.96);border:1px solid rgba(255,255,255,.12);
  box-shadow:0 30px 80px -24px rgba(0,0,0,.75),inset 0 1px 0 rgba(255,255,255,.06);
  transform:translateX(calc(100% + var(--ub-ck-gap) + 8px));visibility:hidden;transition:transform var(--ub-ck-out-t) var(--ub-ck-out),visibility 0s linear var(--ub-ck-out-t)}
#ub-ck[data-open="true"]{transform:none;visibility:visible;transition:transform var(--ub-ck-in-t) var(--ub-ck-ease),visibility 0s}
#ub-ck .ub-ck-head{display:flex;align-items:center;gap:10px;padding:12px 12px 0 18px;flex:none}
#ub-ck .ub-ck-head b{flex:1;font:600 16px "IBM Plex Sans",system-ui,sans-serif;color:#fff}
#ub-ck .ub-ck-head a{color:rgba(255,255,255,.75);font:500 13px "IBM Plex Sans",system-ui,sans-serif;text-decoration:none}
#ub-ck .ub-ck-head a:hover{color:#fff}
#ub-ck .ub-ck-x{display:grid;place-items:center;width:36px;height:36px;border-radius:999px;border:0;background:rgba(255,255,255,.1);color:#fff;cursor:pointer;font-size:16px}
#ub-ck iframe{flex:1;min-height:0;width:100%;border:0;background:transparent;color-scheme:dark;display:block}
@media (min-width:761px) and (max-width:1599px){#ub-ck{top:calc(80px + env(safe-area-inset-top,0px))}}
@media (min-width:761px){html.ub-tb-tight #ub-clock{width:44px;padding:0;justify-content:center}html.ub-tb-tight #ub-clock .ub-ck-l{display:none}}
@media (max-width:980px){#ub-clock{width:44px;padding:0;justify-content:center}#ub-clock .ub-ck-l{display:none}}
@media (max-width:760px){
  #ub-clock{width:40px;height:40px}
  /* room for the button: the project picker gives way (same rule as the assistant's ✦ button) */
  .topbar .tb-r{gap:6px}.topbar .tb-c #ubp-btn,.topbar .tb-c #top-proj{flex:1 1 0;min-width:0;max-width:none}
  #ub-ck-scrim{display:block;position:fixed;inset:0;z-index:47;background:rgba(0,0,0,.5);opacity:0;visibility:hidden;transition:opacity var(--ub-ck-out-t) ease,visibility 0s linear var(--ub-ck-out-t)}
  #ub-ck-scrim[data-open="true"]{opacity:1;visibility:visible;transition:opacity var(--ub-ck-in-t) ease,visibility 0s}
  #ub-ck{top:auto;left:0;right:0;bottom:0;width:auto;max-width:none;height:calc(100dvh - 64px - env(safe-area-inset-top,0px));max-height:860px;border-radius:26px 26px 0 0;border-bottom:0;
    transform:translateY(100%);box-shadow:0 -24px 60px rgba(0,0,0,.55),inset 0 1px 0 rgba(255,255,255,.08)}
  #ub-ck .ub-ck-grab{display:flex;justify-content:center;align-items:center;flex:none;height:24px;margin-bottom:-8px;touch-action:none;cursor:grab;border:0;background:none;padding:0;width:100%}
  #ub-ck .ub-ck-grab span{width:40px;height:5px;border-radius:3px;background:rgba(255,255,255,.28)}
  html.ub-ck-open,html.ub-ck-open body{overflow:hidden}
}
@media (prefers-reduced-motion:reduce){#ub-ck,#ub-ck[data-open="true"]{transform:none!important;transition-property:opacity,visibility!important}#ub-ck:not([data-open="true"]){opacity:0}#ub-clock:active{transform:none}}
@media print{#ub-clock,#ub-ck,#ub-ck-scrim{display:none!important}}
</style>`;

const json = (v: unknown) => JSON.stringify(v).replace(/</g, "\\u003c");

export const clockScript = (initial: ClockState) => `(function(){
var L=window.UBL||function(k){return k;};
var bar=document.querySelector("header.topbar .tb-r");if(!bar)return;
var O=location.origin,st=${json(initial)};
var btn=document.createElement("button");btn.type="button";btn.id="ub-clock";btn.setAttribute("aria-expanded","false");btn.setAttribute("aria-controls","ub-ck");
btn.innerHTML=${json(ICON)}+'<span class="ub-ck-l"></span><span class="ub-ck-dot"></span>';
var bell=document.getElementById("top-bell");bar.insertBefore(btn,bell&&bell.parentNode===bar?bell:bar.firstChild);
function since(){var t=Date.parse(st.since);if(!t)return "";var m=Math.max(0,Math.floor((Date.now()-t)/60000));return Math.floor(m/60)+"h "+String(m%60).padStart(2,"0")+"m";}
function paint(){btn.setAttribute("data-on",String(!!st.on));var l=btn.querySelector(".ub-ck-l");
  var lab=st.on?L("hub.clock.on")+" · "+since():L("hub.clock.in");l.textContent=lab;
  var tip=st.on?L("hub.clock.onTip",{project:st.project||"",time:since()}):L("hub.clock.tip");btn.title=tip;btn.setAttribute("aria-label",tip);
  document.querySelectorAll("[data-ub-clock-state]").forEach(function(el){el.hidden=el.getAttribute("data-ub-clock-state")!==(st.on?"on":"off");});
  document.querySelectorAll("[data-ub-clock-since]").forEach(function(el){el.textContent=since();});
  document.querySelectorAll("[data-ub-clock-project]").forEach(function(el){el.textContent=st.project||"";});
  document.querySelectorAll("[data-ub-clock-dot]").forEach(function(el){el.setAttribute("data-on",String(!!st.on));});}
paint();setInterval(paint,30000);
var open=false,dock=null,scrim=null,frame=null,loaded=null,loadedAt=0;
function phone(){return matchMedia("(max-width:760px)").matches;}
function pid(){var s=document.getElementById("proj-sel");var v=s&&s.value;return v&&v.indexOf("__")!==0?String(v).slice(0,200):"";}
function src(){var p=pid();return "/clock/embed"+(p?"?project="+encodeURIComponent(p):"");}
function build(){
  scrim=document.createElement("div");scrim.id="ub-ck-scrim";scrim.setAttribute("aria-hidden","true");scrim.addEventListener("click",function(){show(false);});
  dock=document.createElement("div");dock.id="ub-ck";dock.setAttribute("role","dialog");dock.setAttribute("aria-label",L("hub.clock.title"));
  var g=document.createElement("button");g.type="button";g.className="ub-ck-grab";g.setAttribute("aria-label",L("hub.clock.handle"));g.appendChild(document.createElement("span"));
  var h=document.createElement("div");h.className="ub-ck-head";var b=document.createElement("b");b.textContent=L("hub.clock.title");
  var a=document.createElement("a");a.href="/time";a.textContent=L("hub.clock.page");
  var x=document.createElement("button");x.type="button";x.className="ub-ck-x";x.setAttribute("aria-label",L("hub.clock.close"));x.textContent="\\u2715";x.addEventListener("click",function(){show(false);});
  h.appendChild(b);h.appendChild(a);h.appendChild(x);
  frame=document.createElement("iframe");frame.title=L("hub.clock.title");frame.setAttribute("allow","geolocation");frame.setAttribute("referrerpolicy","same-origin");
  dock.appendChild(g);dock.appendChild(h);dock.appendChild(frame);document.body.appendChild(scrim);document.body.appendChild(dock);drag(g);
}
function show(v){
  if(v===open)return;open=v;if(v&&!dock)build();
  if(v){var s=src();if(loaded!==s||Date.now()-loadedAt>300000){loaded=s;loadedAt=Date.now();frame.src=s;}var ask=document.getElementById("ub-ask");if(ask&&ask.getAttribute("aria-expanded")==="true")ask.click();}
  dock.setAttribute("data-open",String(v));scrim.setAttribute("data-open",String(v));dock.inert=!v;
  btn.setAttribute("aria-expanded",String(v));document.documentElement.classList.toggle("ub-ck-open",v);
  if(v){if(!phone())try{frame.focus();}catch(e){}}else if(dock.contains(document.activeElement)||document.activeElement===frame)btn.focus({preventScroll:true});
}
function drag(g){
  var s=null;
  g.addEventListener("pointerdown",function(e){s={y:e.clientY,t:performance.now(),dy:0};g.setPointerCapture(e.pointerId);dock.style.transition="none";frame.style.pointerEvents="none";});
  g.addEventListener("pointermove",function(e){if(!s)return;s.dy=Math.max(0,e.clientY-s.y);dock.style.transform="translateY("+s.dy+"px)";scrim.style.opacity=String(Math.max(0,1-s.dy/dock.offsetHeight));});
  function up(){if(!s)return;var v=s.dy/Math.max(1,performance.now()-s.t),dy=s.dy;s=null;dock.style.transition="";dock.style.transform="";scrim.style.opacity="";frame.style.pointerEvents="";
    if(dy<6||dy>120||v>0.6)show(false);}
  g.addEventListener("pointerup",up);g.addEventListener("pointercancel",up);
}
// speed step 2 (docs/plans/offline-and-local-copy.md): with no signal the clock says so instead of a blank frame. Taps
// are not kept on the phone yet: recording the time a tap was made needs a database function the owner hasn't OK'd.
function offline(){if(navigator.onLine!==false)return false;var t=document.getElementById("toast");if(t){t.textContent=L("hub.clock.offline");t.hidden=false;setTimeout(function(){t.hidden=true;},6000);}return true;}
btn.addEventListener("click",function(){if(!open&&offline())return;show(!open);});
document.addEventListener("click",function(e){var t=e.target.closest&&e.target.closest("[data-ub-clock]");if(t){e.preventDefault();if(offline())return;show(true);}});
addEventListener("message",function(e){
  if(e.origin!==O||!frame||e.source!==frame.contentWindow)return;var d=e.data||{};
  if(d.type==="ub-clock:state"){st={on:d.on===true,project:typeof d.project==="string"?d.project.slice(0,200):"",since:typeof d.since==="string"?d.since.slice(0,40):""};paint();}
  else if(d.type==="ub-clock:close")show(false);
});
addEventListener("keydown",function(e){if(e.key==="Escape"&&open){show(false);}});
})();`;
