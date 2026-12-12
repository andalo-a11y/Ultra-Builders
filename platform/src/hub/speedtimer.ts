// Real-phone Hub speed timer (owner OK 2026-12-12; docs/runbooks/hub-speed.md "Step 3"; DATA-MAP §8aq; 0054).
// The staff Project Hub page (Today is the same page) reports its own load timing ONCE per page load, so the owner
// sees numbers from the crew's real phones instead of the test copy's. What is sent (POST /api/hub/speed):
//   first   first content on screen (paint timing; else DOMContentLoaded), ms from the start of the navigation
//   usable  the first Hub list on screen (window.__ubUsable, set by src/hub/shim.ts), ms
//   load    page fully loaded (load event end), ms
//   kb      data transferred for the page and its files so far (0 for what the browser already had)
//   net     navigator.connection.effectiveType when the browser says it (slow-2g / 2g / 3g / 4g), else "unknown"
//   form    "phone" (screen ≤ 760 px wide) or "desktop"
//   view    "today" (Company View) or "project"
//   copy    the first list came from the copy on the device
//   device  a random id made on this device (localStorage "ub-speed-dev"), only to count devices; wiped on sign-out
//           (src/lib/device-copy.ts)
// Nothing else: no address, project, record id, name or location. Skipped when the page was opened or put in the
// background (hidden tabs are throttled) or with no signal.
export const SPEED_TIMER_JS = `(function(){
try{
  if(document.visibilityState==="hidden"||navigator.onLine===false||!window.performance||!performance.getEntriesByType)return;
  var hid=false;document.addEventListener("visibilitychange",function(){if(document.visibilityState==="hidden")hid=true;});
  var sent=false,t0=Date.now();
  var view=(function(){try{return localStorage.getItem("ubp-project")==="__company"?"today":"project";}catch(e){return "project";}})();
  function dev(){try{var k="ub-speed-dev",v=localStorage.getItem(k);if(v&&/^[A-Za-z0-9_-]{16,40}$/.test(v))return v;
    var a=new Uint8Array(12);crypto.getRandomValues(a);v=Array.prototype.map.call(a,function(x){return ("0"+x.toString(16)).slice(-2);}).join("");localStorage.setItem(k,v);return v;}catch(e){return "";}}
  function ms(v){return typeof v==="number"&&isFinite(v)&&v>=0&&v<=120000?Math.round(v):null;}
  function send(){
    if(sent||hid)return;sent=true;
    var nav=performance.getEntriesByType("navigation")[0]||{},fcp=performance.getEntriesByName("first-contentful-paint")[0];
    var bytes=nav.transferSize||0;performance.getEntriesByType("resource").forEach(function(r){bytes+=r.transferSize||0;});
    var c=navigator.connection&&navigator.connection.effectiveType,u=window.__ubUsable;
    var d=dev();if(!d)return;
    var body={device:d,view:view,form:innerWidth<=760?"phone":"desktop",net:/^(slow-2g|2g|3g|4g)$/.test(c||"")?c:"unknown",
      first:ms(fcp?fcp.startTime:nav.domContentLoadedEventEnd),usable:ms(u&&u.ms),load:ms(nav.loadEventEnd||null),
      kb:Math.min(200000,Math.round(bytes/1024)),copy:!!(u&&u.copy)};
    try{fetch("/api/hub/speed",{method:"POST",credentials:"same-origin",keepalive:true,headers:{"content-type":"application/json"},body:JSON.stringify(body)}).catch(function(){});}catch(e){}
  }
  // after the page has loaded and the first list is on screen (or 20 s at most), once
  function wait(){if(sent)return;var nav=performance.getEntriesByType("navigation")[0];
    if((window.__ubUsable&&nav&&nav.loadEventEnd>0)||Date.now()-t0>20000){setTimeout(send,0);return;}setTimeout(wait,300);}
  if(document.readyState==="complete")wait();else addEventListener("load",function(){setTimeout(wait,0);});
  addEventListener("pagehide",function(){if(!sent&&window.__ubUsable)send();});
}catch(e){}
})();`;
