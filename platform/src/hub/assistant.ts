// The assistant in the Project Hub's top bar (owner 2026-12-07: "move it into the top bar on every screen").
// The Hub page isn't React, so it shows the website's own assistant panel from /assistant/embed in a frame:
//  - computers: "✦ Ask" before the bell; the panel slides in on the right as a card; 1600 px and wider the page narrows
//    to make room (nothing covered), narrower it slides over the page below the top bar. ⌘J / Ctrl+J toggles, Esc closes.
//    If the top bar no longer fits (long project name, the panel taking room), its pills drop their words and keep
//    their icons (html.ub-tb-tight), the same way the Hub already does below 980 px.
//  - phones: a ✦ button before the bell; a bottom sheet that can be dragged down, or closed by tapping the handle
//    or the dimmed page.
// The frame loads on first open only (pages that never open it pay nothing) and stays, so the chat survives closing.
// Safety: /assistant/embed is the only page allowed in a frame, and only inside this website (frame-ancestors 'self',
// X-Frame-Options SAMEORIGIN). Messages both ways are checked for this website's origin AND the exact window.
// What the panel is told: the open project's id and name and the tab (the function gets only id + tab; it still
// reads everything as the signed-in person, so this adds no access).
// Only injected for roles that have the assistant (route.ts, assistantOn). Words: hub.ai.* (src/lib/i18n).

const SPARK = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true"><path d="M11 3.5c.6 4.2 2.8 6.4 7 7-4.2.6-6.4 2.8-7 7-.6-4.2-2.8-6.4-7-7 4.2-.6 6.4-2.8 7-7z"/><path d="M18.5 15.5c.25 1.5.95 2.2 2.5 2.5-1.55.3-2.25 1-2.5 2.5-.25-1.5-.95-2.2-2.5-2.5 1.55-.3 2.25-1 2.5-2.5z"/></svg>`;

// Same sizes and motion tokens as the website's dock (globals.css "Assistant"); the Hub has no motion tokens of its
// own, so the values are copied from src/app/globals.css (--ease-drawer, --ease-out, --dur-panel, --dur-panel-out).
export const ASSISTANT_STYLE = `<style>
:root{--ub-ai-w:400px;--ub-ai-gap:18px;--ub-ai-ease:cubic-bezier(0.32,0.72,0,1);--ub-ai-out:cubic-bezier(0.23,1,0.32,1);--ub-ai-in-t:280ms;--ub-ai-out-t:200ms}
#ub-ask{position:relative;display:inline-flex;align-items:center;gap:8px;height:44px;padding:0 18px 0 15px;border-radius:999px;flex:none;
  border:1px solid rgba(255,255,255,.16);background:rgba(20,19,21,.72);color:rgba(255,255,255,.92);font:inherit;font-size:14px;font-weight:500;cursor:pointer;white-space:nowrap;
  -webkit-backdrop-filter:blur(20px);backdrop-filter:blur(20px);transition:background-color .15s ease,color .15s ease,transform 120ms var(--ub-ai-out)}
#ub-ask svg{width:18px;height:18px;flex:none}
#ub-ask:active{transform:scale(.97)}
@media (hover:hover) and (pointer:fine){#ub-ask:hover{background:rgba(40,38,42,.9);color:#fff}}
#ub-ask[aria-expanded="true"]{background:#f4f1ec;color:#141316;border-color:#f4f1ec}
#ub-ai-scrim,#ub-ai .ub-ai-grab{display:none}
#ub-ai{position:fixed;top:calc(var(--ub-ai-gap) + env(safe-area-inset-top,0px));right:var(--ub-ai-gap);bottom:var(--ub-ai-gap);z-index:47;width:var(--ub-ai-w);
  display:flex;flex-direction:column;overflow:hidden;border-radius:24px;background:rgba(20,19,21,.9);border:1px solid rgba(255,255,255,.12);
  box-shadow:0 30px 80px -24px rgba(0,0,0,.75),inset 0 1px 0 rgba(255,255,255,.06);-webkit-backdrop-filter:blur(28px) saturate(1.3);backdrop-filter:blur(28px) saturate(1.3);
  transform:translateX(calc(100% + var(--ub-ai-gap) + 8px));visibility:hidden;transition:transform var(--ub-ai-out-t) var(--ub-ai-out),visibility 0s linear var(--ub-ai-out-t)}
#ub-ai[data-open="true"]{transform:none;visibility:visible;transition:transform var(--ub-ai-in-t) var(--ub-ai-ease),visibility 0s}
#ub-ai iframe{flex:1;min-height:0;width:100%;border:0;background:transparent;color-scheme:dark;display:block}
@media (min-width:1600px){html.ub-ai-open body{padding-right:calc(var(--ub-ai-w) + var(--ub-ai-gap) + 8px)}}
@media (min-width:761px) and (max-width:1599px){#ub-ai{top:calc(80px + env(safe-area-inset-top,0px));box-shadow:0 30px 90px -10px rgba(0,0,0,.8),inset 0 1px 0 rgba(255,255,255,.06)}}
@media (min-width:761px){html.ub-tb-tight .topbar .pillnav span:not(.ibadge){display:none}html.ub-tb-tight .topbar .pillnav{padding:0 13px}:is(html.ub-tb-tight,html.ub-ask-icon) #ub-ask{width:44px;padding:0;justify-content:center}:is(html.ub-tb-tight,html.ub-ask-icon) #ub-ask span{display:none}}
@media (max-width:980px){#ub-ask{width:44px;padding:0;justify-content:center}#ub-ask span{display:none}}
@media (max-width:760px){
  #ub-ask{width:40px;height:40px}
  .topbar .tb-r{gap:6px}.topbar .tb-c #ubp-btn,.topbar .tb-c #top-proj{flex:1 1 0;min-width:0;max-width:none}
  #ub-ai-scrim{display:block;position:fixed;inset:0;z-index:46;background:rgba(0,0,0,.5);opacity:0;visibility:hidden;transition:opacity var(--ub-ai-out-t) ease,visibility 0s linear var(--ub-ai-out-t)}
  #ub-ai-scrim[data-open="true"]{opacity:1;visibility:visible;transition:opacity var(--ub-ai-in-t) ease,visibility 0s}
  #ub-ai{top:auto;left:0;right:0;bottom:0;width:auto;height:calc(100dvh - 64px - env(safe-area-inset-top,0px));max-height:820px;border-radius:26px 26px 0 0;border-bottom:0;
    transform:translateY(100%);box-shadow:0 -24px 60px rgba(0,0,0,.55),inset 0 1px 0 rgba(255,255,255,.08)}
  #ub-ai .ub-ai-grab{display:flex;justify-content:center;align-items:center;flex:none;height:24px;margin-bottom:-6px;touch-action:none;cursor:grab;border:0;background:none;padding:0;width:100%}
  #ub-ai .ub-ai-grab span{width:40px;height:5px;border-radius:3px;background:rgba(255,255,255,.28)}
  html.ub-ai-open,html.ub-ai-open body{overflow:hidden}
}
@media (prefers-reduced-motion:reduce){#ub-ai,#ub-ai[data-open="true"]{transform:none!important;transition-property:opacity,visibility!important}#ub-ai:not([data-open="true"]){opacity:0}#ub-ask:active{transform:none}}
@media print{#ub-ask,#ub-ai,#ub-ai-scrim{display:none!important}}
</style>`;

export const ASSISTANT_SCRIPT = `(function(){
var L=window.UBL||function(k){return k;};
var bar=document.querySelector("header.topbar .tb-r");if(!bar)return;
var O=location.origin,mac=/Mac|iP(hone|ad|od)/.test(navigator.platform),keys=mac?"\\u2318J":"Ctrl+J";
var btn=document.createElement("button");btn.type="button";btn.id="ub-ask";btn.setAttribute("aria-expanded","false");btn.setAttribute("aria-controls","ub-ai");
btn.setAttribute("aria-label",L("hub.ai.tip")+" ("+keys+")");btn.title=L("hub.ai.tip")+" ("+keys+")";
btn.innerHTML=${JSON.stringify(SPARK)};var sp=document.createElement("span");sp.textContent=L("hub.ai.ask");btn.appendChild(sp);
var bell=document.getElementById("top-bell");bar.insertBefore(btn,bell&&bell.parentNode===bar?bell:bar.firstChild);
var open=false,dock=null,scrim=null,frame=null,ready=false;
function phone(){return matchMedia("(max-width:760px)").matches;}
function ctx(){
  var sel=document.getElementById("proj-sel");var id=sel&&sel.value;if(!id||id.indexOf("__")===0)return null;
  var o=sel.options[sel.selectedIndex];var b=document.querySelector(".side-btn[data-tab][aria-selected=\\"true\\"]");
  var tab=b?b.getAttribute("data-tab"):"";var lb=b&&b.querySelector(".side-lbl");var tl="";
  if(lb){var n=lb.firstChild;tl=(n&&n.nodeType===3?n.nodeValue:lb.textContent||"").trim();}
  return {project:String(id).slice(0,200),name:String(o?o.text:id).slice(0,200),tab:/^[a-z]{2,20}$/.test(tab)?tab:"",tabLabel:tl.slice(0,60)};
}
function post(m){if(frame&&ready&&frame.contentWindow)frame.contentWindow.postMessage(m,O);}
var pend=0;function sendCtx(){clearTimeout(pend);pend=setTimeout(function(){post({type:"ub-ai:context",context:ctx()});},0);}
function build(){
  scrim=document.createElement("div");scrim.id="ub-ai-scrim";scrim.setAttribute("aria-hidden","true");scrim.addEventListener("click",function(){show(false);});
  dock=document.createElement("div");dock.id="ub-ai";dock.setAttribute("role","dialog");dock.setAttribute("aria-label",L("hub.ai.title"));
  var g=document.createElement("button");g.type="button";g.className="ub-ai-grab";g.setAttribute("aria-label",L("hub.ai.handle"));g.appendChild(document.createElement("span"));
  frame=document.createElement("iframe");frame.title=L("hub.ai.title");frame.src="/assistant/embed";frame.setAttribute("referrerpolicy","same-origin");
  dock.appendChild(g);dock.appendChild(frame);document.body.appendChild(scrim);document.body.appendChild(dock);drag(g);
}
function show(v){
  if(v===open)return;open=v;if(v&&!dock)build();
  dock.setAttribute("data-open",String(v));scrim.setAttribute("data-open",String(v));dock.inert=!v;
  btn.setAttribute("aria-expanded",String(v));document.documentElement.classList.toggle("ub-ai-open",v);refit();
  if(v){sendCtx();post({type:"ub-ai:open"});if(!phone())try{frame.focus();}catch(e){}}
  else if(document.activeElement===frame)btn.focus({preventScroll:true});
}
function drag(g){
  var s=null;
  g.addEventListener("pointerdown",function(e){s={y:e.clientY,t:performance.now(),dy:0};g.setPointerCapture(e.pointerId);dock.style.transition="none";frame.style.pointerEvents="none";});
  g.addEventListener("pointermove",function(e){if(!s)return;s.dy=Math.max(0,e.clientY-s.y);dock.style.transform="translateY("+s.dy+"px)";scrim.style.opacity=String(Math.max(0,1-s.dy/dock.offsetHeight));});
  function up(){if(!s)return;var v=s.dy/Math.max(1,performance.now()-s.t),dy=s.dy;s=null;dock.style.transition="";dock.style.transform="";scrim.style.opacity="";frame.style.pointerEvents="";
    if(dy<6||dy>120||v>0.6)show(false);}
  g.addEventListener("pointerup",up);g.addEventListener("pointercancel",up);
}
btn.addEventListener("click",function(){show(!open);});
addEventListener("message",function(e){
  if(e.origin!==O||!frame||e.source!==frame.contentWindow)return;var d=e.data||{};
  if(d.type==="ub-ai:ready"){ready=true;sendCtx();if(open)post({type:"ub-ai:open"});}
  else if(d.type==="ub-ai:close")show(false);
  else if(d.type==="ub-ai:toggle")show(!open);
});
// capture phase: decide before the Hub's own Esc handlers close their drawer (Esc closes whatever is on top first)
addEventListener("keydown",function(e){
  if((e.metaKey||e.ctrlKey)&&!e.altKey&&!e.shiftKey&&(e.key||"").toLowerCase()==="j"){e.preventDefault();show(!open);return;}
  if(e.key!=="Escape"||!open)return;
  var ov=document.getElementById("overlay"),pd=document.getElementById("pdrawer");
  if((ov&&!ov.hidden)||(pd&&pd.classList.contains("open"))||document.querySelector(".ppick-wrap,.calpop:not([hidden]),.phlb"))return;
  show(false);
},true);
// keep the top bar on one line: first "✦ Ask" drops its word, then (if still too tight) the pills drop theirs
var cen=document.querySelector("header.topbar .tb-c"),fq=0;
function over(){var c=cen.getBoundingClientRect(),k=[].filter.call(bar.children,function(x){return x.getClientRects().length;});if(!k.length)return false;
  var l=k[0].getBoundingClientRect().left,r=k[k.length-1].getBoundingClientRect().right,tb=bar.parentNode.getBoundingClientRect().right;
  return l<c.right+6||r>Math.min(tb,document.documentElement.clientWidth)+2;}
function fit(){var R=document.documentElement;R.classList.remove("ub-tb-tight","ub-ask-icon");if(!cen||phone())return;
  if(over()){R.classList.add("ub-ask-icon");if(over())R.classList.add("ub-tb-tight");}}
function refit(){cancelAnimationFrame(fq);fq=requestAnimationFrame(fit);}
addEventListener("resize",refit);addEventListener("load",refit);setTimeout(refit,1200);refit();
var ps=document.getElementById("proj-sel");if(ps){ps.addEventListener("change",sendCtx);ps.addEventListener("change",refit);new MutationObserver(refit).observe(ps,{childList:true});}
addEventListener("hashchange",sendCtx);
document.addEventListener("click",function(e){if(open&&e.target.closest&&e.target.closest(".side-btn[data-tab],[data-goto],#top-home,#top-cal,#top-inv"))sendCtx();},true);
})();`;
