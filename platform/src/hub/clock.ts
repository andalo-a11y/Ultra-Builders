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

export type ClockState = { on: boolean; project: string; ref?: string; since: string };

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
#ub-clock[data-pending="true"]{border-color:rgba(240,182,74,.7)}
#ub-clock[data-pending="true"] .ub-ck-dot{display:block;background:#f0b64a}
#ub-ck-off{flex:1;min-height:0;overflow:auto;padding:14px 18px 22px;color:#fff;font:400 15px/1.45 "IBM Plex Sans",system-ui,sans-serif}
#ub-ck-off[hidden]{display:none}
#ub-ck-off h3{margin:6px 0 6px;font:600 17px "IBM Plex Sans",system-ui,sans-serif}
#ub-ck-off p{margin:0 0 14px;color:rgba(255,255,255,.75)}
#ub-ck-off .ub-ck-wait{color:#f0b64a}
#ub-ck-off .ub-ck-err{color:#ffb4a8}
#ub-ck-off .ub-ck-go{display:block;width:100%;min-height:56px;margin:0 0 10px;border-radius:16px;border:0;background:#2f9e5b;color:#fff;font:600 17px "IBM Plex Sans",system-ui,sans-serif;cursor:pointer;transition:transform 120ms var(--ub-ck-out)}
#ub-ck-off .ub-ck-go:active{transform:scale(.98)}
#ub-ck-off .ub-ck-go.out{background:#c2463c}
#ub-ck-off .ub-ck-go.alt{background:rgba(255,255,255,.12)}
#ub-ck-off .ub-ck-go:disabled{opacity:.45;cursor:default}
#ub-ck-off .ub-ck-chips{display:flex;flex-wrap:wrap;gap:8px;margin:0 0 14px}
#ub-ck-off .ub-ck-chips button{min-height:44px;padding:0 14px;border-radius:999px;border:1px solid rgba(255,255,255,.2);background:rgba(255,255,255,.06);color:#fff;font:500 14px "IBM Plex Sans",system-ui,sans-serif;cursor:pointer}
#ub-ck-off .ub-ck-chips button[aria-pressed="true"]{background:#f4f1ec;color:#141316;border-color:#f4f1ec}
#ub-ck iframe[hidden]{display:none}
#ub-ck-ld{position:absolute;left:0;right:0;top:60px;bottom:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;padding:24px;text-align:center;color:rgba(255,255,255,.8);font:400 15px/1.45 "IBM Plex Sans",system-ui,sans-serif;pointer-events:none}
#ub-ck-ld[hidden]{display:none}
#ub-ck-ld[data-failed="true"]{pointer-events:auto}
#ub-ck-ld .ub-ck-go,#ub-ck-ld a{pointer-events:auto}
#ub-ck-ld .ub-ck-spin{width:28px;height:28px;border-radius:50%;border:3px solid rgba(255,255,255,.18);border-top-color:#f4f1ec;animation:ub-ck-spin .8s linear infinite}
#ub-ck-ld[data-failed="true"] .ub-ck-spin{display:none}
#ub-ck-ld .ub-ck-go{min-height:48px;padding:0 22px;border-radius:14px;border:0;background:#f4f1ec;color:#141316;font:600 15px "IBM Plex Sans",system-ui,sans-serif;cursor:pointer}
#ub-ck-ld a{color:#fff;font-weight:500}
@keyframes ub-ck-spin{to{transform:rotate(360deg)}}
@media (prefers-reduced-motion:reduce){#ub-ck-ld .ub-ck-spin{animation-duration:2.4s}}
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
// 0054 (owner OK 2026-12-12): with no signal, a tap is kept in the Hub's outbox (src/hub/shim.ts, window.__ubOffline)
// with the time it was made and sent when signal returns; the button shows what is waiting on top of the server's state.
var OB=window.__ubOffline&&window.__ubOffline.clock?window.__ubOffline:null,server=st;
function applyPending(){if(!OB)return;var x=OB.clockState(server,OB.clockTaps());st={on:x.on,project:x.project,ref:x.ref,since:x.since,pending:x.pending};}
function paint(){btn.setAttribute("data-on",String(!!st.on));btn.setAttribute("data-pending",String(!!st.pending));var l=btn.querySelector(".ub-ck-l");
  var lab=st.on?L("hub.clock.on")+" · "+since():L("hub.clock.in");l.textContent=lab;
  var tip=(st.on?L("hub.clock.onTip",{project:st.project||"",time:since()}):L("hub.clock.tip"))+(st.pending?" · "+L("hub.clock.pending"):"");btn.title=tip;btn.setAttribute("aria-label",tip);
  document.querySelectorAll("[data-ub-clock-state]").forEach(function(el){el.hidden=el.getAttribute("data-ub-clock-state")!==(st.on?"on":"off");});
  document.querySelectorAll("[data-ub-clock-since]").forEach(function(el){el.textContent=since();});
  document.querySelectorAll("[data-ub-clock-project]").forEach(function(el){el.textContent=st.project||"";});
  document.querySelectorAll("[data-ub-clock-dot]").forEach(function(el){el.setAttribute("data-on",String(!!st.on));});}
paint();setInterval(paint,30000);
var open=false,dock=null,scrim=null,frame=null,panel=null,ld=null,loaded=null,loadedAt=0,ready=false,failT=0,slowT=0,failed=false,retried=false,lunch=null,errMsg="";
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
  // 2026-12-15 (owner: "must open every time"): a loading message until the clock inside says it is ready, and a
  // "didn't load" message with Try again if it never does (slow signal, an expired sign-in, a server hiccup) —
  // never an empty card. The frame is also loaded in the background once the Hub is idle, so it opens instantly.
  ld=document.createElement("div");ld.id="ub-ck-ld";ld.hidden=true;ld.setAttribute("aria-live","polite");
  frame.addEventListener("load",function(){if(!frame.getAttribute("src"))return;var ok=false;try{ok=frame.contentWindow.location.pathname.indexOf("/clock/embed")===0;}catch(e){}
    if(!ok)fail();else{clearTimeout(failT);failT=setTimeout(function(){if(!ready)fail();},12000);}});
  panel=document.createElement("div");panel.id="ub-ck-off";panel.hidden=true;panel.setAttribute("aria-live","polite");
  dock.appendChild(g);dock.appendChild(h);dock.appendChild(frame);dock.appendChild(ld);dock.appendChild(panel);document.body.appendChild(scrim);document.body.appendChild(dock);drag(g);
}
function show(v){
  if(v===open)return;open=v;if(v&&!dock)build();
  if(v){if(OB&&navigator.onLine===false)mode(true);else{mode(false);var s=src();if(loaded!==s||failed||(ready&&Date.now()-loadedAt>300000)){retried=false;load(s);}}var ask=document.getElementById("ub-ask");if(ask&&ask.getAttribute("aria-expanded")==="true")ask.click();}
  dock.setAttribute("data-open",String(v));scrim.setAttribute("data-open",String(v));dock.inert=!v;
  btn.setAttribute("aria-expanded",String(v));document.documentElement.classList.toggle("ub-ck-open",v);
  if(v){if(!phone())try{frame.focus();}catch(e){}}else if(dock.contains(document.activeElement)||document.activeElement===frame)btn.focus({preventScroll:true});
}
// 2026-12-16 (owner: "still isn't loading in the side bar"; Netlify logs: a cold server copy takes 6-7 s to start and one
// /clock/embed took 31 s): opening the card while the background load is still on its way no longer throws that load
// away and starts again (the log showed it cancelled at 2.3 s and restarted); after 8 s the card says it is still
// loading; a load that fails (no answer in 30 s, or a page that never says it's ready) is tried once more by itself
// before "didn't load" shows.
function load(s){ready=false;failed=false;loaded=s;loadedAt=Date.now();clearTimeout(failT);clearTimeout(slowT);
  if(ld){ld.hidden=false;ld.removeAttribute("data-failed");ld.textContent="";ld.appendChild(el("div","ub-ck-spin"));var m=el("p","",L(retried?"hub.clock.slow":"hub.clock.loading"));ld.appendChild(m);
    slowT=setTimeout(function(){if(ready)return;m.textContent=L("hub.clock.slow");escape(ld);},8000);}
  failT=setTimeout(function(){if(!ready)fail();},30000);frame.src=s;}
// audit F13 (2026-12-16): from the 8 s "still loading" point the card also offers Try again and the full Time page, so
// nobody waits out two slow tries (30 s each) before they can do something
function escape(box){if(box.querySelector(".ub-ck-go"))return;var b=el("button","ub-ck-go",L("hub.clock.retry"));b.type="button";
  b.addEventListener("click",function(){retried=false;load(src());});box.appendChild(b);var a=el("a","",L("hub.clock.page"));a.href="/time";box.appendChild(a);}
function fail(){if(ready||!ld)return;clearTimeout(failT);clearTimeout(slowT);
  if(!retried&&navigator.onLine!==false){retried=true;load(src());return;}
  failed=true;ld.hidden=false;ld.setAttribute("data-failed","true");ld.textContent="";
  ld.appendChild(el("p","",L("hub.clock.failed")));escape(ld);}
function drag(g){
  var s=null;
  g.addEventListener("pointerdown",function(e){s={y:e.clientY,t:performance.now(),dy:0};g.setPointerCapture(e.pointerId);dock.style.transition="none";frame.style.pointerEvents="none";});
  g.addEventListener("pointermove",function(e){if(!s)return;s.dy=Math.max(0,e.clientY-s.y);dock.style.transform="translateY("+s.dy+"px)";scrim.style.opacity=String(Math.max(0,1-s.dy/dock.offsetHeight));});
  function up(){if(!s)return;var v=s.dy/Math.max(1,performance.now()-s.t),dy=s.dy;s=null;dock.style.transition="";dock.style.transform="";scrim.style.opacity="";frame.style.pointerEvents="";
    if(dy<6||dy>120||v>0.6)show(false);}
  g.addEventListener("pointerup",up);g.addEventListener("pointercancel",up);
}
// The offline panel (instead of the frame, which needs signal): clock in at the project open in the Hub, clock out
// (with the lunch answer the database asks for), or switch to the open project. The tap's time is read first; a
// location reading is added only if the phone already allows it and has one within 4 s, else none ("location not
// checked"). Pages without the Hub's outbox (Bills, Cost Book, ...) keep the old "needs a connection" message.
function mode(off){if(!panel)return;panel.hidden=!off;frame.hidden=off;if(off)renderOff();}
function pname(){var s=document.getElementById("proj-sel");var o=s&&s.options&&s.options[s.selectedIndex];return o?String(o.text||"").slice(0,200):"";}
function el(tag,cls,text){var e=document.createElement(tag);if(cls)e.className=cls;if(text!=null)e.textContent=text;return e;}
function renderOff(){
  if(!panel)return;panel.textContent="";var p=pid(),nm=pname()||p;
  panel.appendChild(el("h3","",L("hub.clock.offTitle")));panel.appendChild(el("p","",L("hub.clock.offNote")));
  if(st.pending)panel.appendChild(el("p","ub-ck-wait",L("hub.clock.offWaiting",{n:st.pending})));
  if(errMsg)panel.appendChild(el("p","ub-ck-err",errMsg));
  function go(lbl,cls,fn){var b=el("button","ub-ck-go"+(cls?" "+cls:""),lbl);b.type="button";b.addEventListener("click",function(){b.disabled=true;fn();});panel.appendChild(b);return b;}
  if(!st.on){
    if(!p){panel.appendChild(el("p","",L("hub.clock.offPick")));return;}
    go(L("hub.clock.offIn",{project:nm}),"",function(){tap("in",p,nm);});return;
  }
  panel.appendChild(el("p","",L("hub.clock.offLunch")));
  var ch=el("div","ub-ck-chips");ch.setAttribute("role","group");ch.setAttribute("aria-label",L("hub.clock.offLunch"));var out;
  [["30","hub.clock.l30"],["45","hub.clock.l45"],["60","hub.clock.l60"],["none","hub.clock.lno"]].forEach(function(o){
    var b=el("button","",L(o[1]));b.type="button";b.setAttribute("aria-pressed",String(lunch===o[0]));
    b.addEventListener("click",function(){lunch=o[0];ch.querySelectorAll("button").forEach(function(x){x.setAttribute("aria-pressed",String(x===b));});out.disabled=false;});ch.appendChild(b);});
  panel.appendChild(ch);
  out=go(L("hub.clock.offOut"),"out",function(){tap("out",null,null,lunch);});out.disabled=!lunch;
  if(p&&p!==st.ref)go(L("hub.clock.offSwitch",{project:nm}),"alt",function(){tap("switch",p,nm);});
}
function where(cb){var done=false;function fin(v){if(!done){done=true;cb(v);}}setTimeout(function(){fin(null);},4000);
  try{if(!navigator.permissions||!navigator.geolocation)return fin(null);
    navigator.permissions.query({name:"geolocation"}).then(function(q){if(q.state!=="granted")return fin(null);
      navigator.geolocation.getCurrentPosition(function(x){fin({lat:x.coords.latitude,lng:x.coords.longitude,acc:Math.round(x.coords.accuracy)});},function(){fin(null);},{enableHighAccuracy:true,timeout:3500,maximumAge:600000});},function(){fin(null);});
  }catch(e){fin(null);}}
function tap(action,p,nm,ln){
  var at=new Date().toISOString();   // the moment of the tap: this is the time recorded
  where(function(loc){var t={action:action,at:at};if(action!=="out"){t.project=p;t.name=nm;}if(ln)t.lunch=ln;
    if(loc){t.lat=loc.lat;t.lng=loc.lng;t.acc=loc.acc;}
    if(OB.clock(t)){errMsg="";lunch=null;applyPending();paint();show(false);}else renderOff();});
}
if(OB){
  OB.ready.then(function(){applyPending();paint();});
  addEventListener("ub-clock:sync",function(e){var d=e.detail||{};if(d.state&&typeof d.state==="object")server={on:d.state.on===true,project:String(d.state.project||"").slice(0,200),ref:String(d.state.ref||"").slice(0,200),since:String(d.state.since||"").slice(0,40)};
    errMsg=d.error?String(d.error).slice(0,300):"";loaded=null;applyPending();paint();if(open&&panel&&!panel.hidden)renderOff();});
  addEventListener("offline",function(){if(open)mode(true);});
  addEventListener("online",function(){if(open&&panel&&!panel.hidden){mode(false);load(src());}});
}
function offline(){if(navigator.onLine!==false||OB)return false;var t=document.getElementById("toast");if(t){t.textContent=L("hub.clock.offline");t.hidden=false;setTimeout(function(){t.hidden=true;},6000);}return true;}
btn.addEventListener("click",function(){if(!open&&offline())return;show(!open);});
document.addEventListener("click",function(e){var t=e.target.closest&&e.target.closest("[data-ub-clock]");if(t){e.preventDefault();if(offline())return;show(true);}});
addEventListener("message",function(e){
  if(e.origin!==O||!frame||e.source!==frame.contentWindow)return;var d=e.data||{};
  if(d.type==="ub-clock:state"){ready=true;failed=false;retried=false;clearTimeout(failT);clearTimeout(slowT);if(ld)ld.hidden=true;server={on:d.on===true,project:typeof d.project==="string"?d.project.slice(0,200):"",ref:typeof d.ref==="string"?d.ref.slice(0,200):"",since:typeof d.since==="string"?d.since.slice(0,40):""};st=server;applyPending();paint();}
  else if(d.type==="ub-clock:close")show(false);
});
addEventListener("keydown",function(e){if(e.key==="Escape"&&open){show(false);}});
// background load once the Hub is idle (not on phones with data saver, not offline), so the first open is instant
setTimeout(function(){var c=navigator.connection;if(open||loaded||navigator.onLine===false||(c&&c.saveData))return;
  (window.requestIdleCallback||function(f){setTimeout(f,1);})(function(){if(open||loaded)return;if(!dock){build();dock.inert=true;}load(src());});},2500);
})();`;
