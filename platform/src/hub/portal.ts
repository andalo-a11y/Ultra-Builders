// Portals (owner decisions 2026-12-07; design docs/design/portals.html; migration 0024): clients, subs and architects
// open the SAME Project Hub page, with the same look. What they can see is decided by the database alone
// (/api/portal/read → portal_hub_read: only their switched-on screens, items and details). Everything here is
// presentation on top of that: their menu shows only those screens, staff-only buttons are hidden, forms are
// read-only, and the few things a guest may do are added (ask a question, leave a schedule note, add photos, and
// for subs: mark their own punch item Done). Hiding something here never grants or removes access.
//
// The same page also serves "Open as them" (owner / admin / office): exactly what that person gets, read only, with
// a "Viewing as …" bar on top.
//
// Words come from the word list ("hub.portal.*" keys in src/lib/i18n), through window.UBL like the rest of the Hub.
// Motion follows docs/design/MOTION.md (180 ms in / 120 ms out, ease-out, transform/opacity only, none with
// Reduce Motion; hover only with a fine pointer).

export interface PortalCfg {
  company: { id: string; name: string; phone?: string | null };
  me: { name: string; org: string | null; kind: "client" | "sub" | "architect" | "other" };
  projects: { id: string; ref: string; menu: { screen: string; mode: string; fields: string[] }[] }[];
  viewAs: { portal: string; back: string } | null;
}

const json = (v: unknown) => JSON.stringify(v).replace(/</g, "\\u003c");

// Runs before the page's own script: open one of THEIR projects (never Company View), and in "Open as them" keep the
// staff member's own remembered project untouched.
export function portalHead(cfg: PortalCfg, want: string | null) {
  const refs = cfg.projects.map((p) => p.ref);
  return `(function(){var R=${json(refs)},W=${json(want)},K="ubp-project";
try{${cfg.viewAs ? `var mem={},S=Storage.prototype,g=S.getItem,s=S.setItem;S.setItem=function(k,v){if(this===localStorage&&/^ubp-/.test(k)){mem[k]=String(v);return;}return s.apply(this,arguments);};
S.getItem=function(k){if(this===localStorage&&/^ubp-/.test(k))return Object.prototype.hasOwnProperty.call(mem,k)?mem[k]:null;return g.apply(this,arguments);};` : ""}
var cur=localStorage.getItem(K);if(W&&R.indexOf(W)>=0)localStorage.setItem(K,W);else if(R.indexOf(cur)<0&&R.length)localStorage.setItem(K,R[0]);}catch(e){}
document.documentElement.classList.add("ubg-html");})();`;
}

export const PORTAL_STYLE = `<style>
/* ---------- what guests never get: staff tools (the database already sends them nothing for these) ---------- */
body.ubg #top-dates,body.ubg #top-log,body.ubg #top-home,body.ubg #top-inv,body.ubg #top-search,body.ubg #btn-settings,body.ubg #top-bell,
body.ubg #ub-home,body.ubg .ub-site,body.ubg .ub-share,body.ubg #runhost,body.ubg #banner,
body.ubg .tb-cell:has(#tb-lender),body.ubg .tb-cell:has(#tb-loanno),body.ubg .tb-cell:has(#tb-loan),body.ubg .tb-cell.asof,body.ubg .tb-project>.label,
body.ubg .ubp-foot,body.ubg .ubp-add,body.ubg [data-v="__company"],body.ubg [data-v="__add"],
body.ubg [data-add-doc],body.ubg #btn-add-inv,body.ubg #btn-export-inv,body.ubg #btn-export-doc,body.ubg [data-rfi-add],body.ubg [data-rfi-csv],
body.ubg .ubg-off,body.ubg .side-btn.ubg-off,body.ubg #v-overview,
body.ubg #pdrawer .pcomment,body.ubg #pdrawer .plinks,body.ubg #pdrawer .pf-add,body.ubg #pdrawer .pf-x,body.ubg #pdrawer [data-p-cirm],
body.ubg #pdrawer [data-p-unassign],body.ubg #pdrawer .pchip-in,body.ubg #pdrawer [data-p-link],body.ubg #pdrawer .pd-h:has(+ .plinks),
body.ubg #pdrawer .pd-h:has(+ .pact),body.ubg #pdrawer .pact,body.ubg #pdrawer .pprop:has(.pchips),body.ubg #pdrawer [data-p-del],
body.ubg #pdrawer .pchk-add,body.ubg #pdrawer [data-p-sitepick],
body.ubg #modal .m-foot .btn-primary,body.ubg #modal .m-foot .btn-danger,body.ubg #modal .ub-att label.btn,body.ubg #modal .ub-att li button{display:none!important}
body.ubg #v-estimates>*:not(.ubg-sum),body.ubg #v-budget>*:not(.ubg-sum){display:none!important}
body.ubg #pdrawer input,body.ubg #pdrawer textarea,body.ubg #modal input,body.ubg #modal textarea,body.ubg #modal select{pointer-events:none}
body.ubg #pdrawer .pseg button{pointer-events:none;opacity:.55}
body.ubg #pdrawer .pseg button.on{opacity:1}
body.ubg #pdrawer .pseg button.ubg-can{pointer-events:auto;opacity:1}

/* ---------- title block: shared with you by …, your contact ---------- */
.ubg-chip{display:inline-flex;align-items:center;gap:8px;margin-top:10px;height:34px;padding:0 14px 0 6px;border-radius:999px;width:max-content;max-width:100%;
 background:rgba(0,0,0,.42);border:1px solid rgba(255,255,255,.1);color:#fff;font:600 13.5px "IBM Plex Sans",system-ui,sans-serif}
.ubg-chip i,.ubg-av{display:grid;place-items:center;width:24px;height:24px;border-radius:50%;background:linear-gradient(140deg,#ffd27a,#f0a53a);color:#2a1d08;
 font:700 10px "IBM Plex Sans",system-ui,sans-serif;font-style:normal;flex:none;letter-spacing:.02em}
.ubg-contact{display:flex;flex-direction:column;gap:10px;align-items:flex-end;justify-content:flex-start;text-align:right;margin-left:auto}
.ubg-contact div{display:flex;gap:14px;align-items:baseline;justify-content:flex-end}
.ubg-contact span{font:600 11px "IBM Plex Sans",system-ui,sans-serif;letter-spacing:.12em;text-transform:uppercase;color:rgba(255,255,255,.55)}
.ubg-contact b{font:600 15px "IBM Plex Sans",system-ui,sans-serif;color:#fff}
.ubg-contact a{color:#fff;text-decoration:none;font:600 15px "IBM Plex Sans",system-ui,sans-serif;font-variant-numeric:tabular-nums;white-space:nowrap}
@media (max-width:760px){.ubg-contact{align-items:flex-start;text-align:left;margin:6px 0 0;gap:6px}.ubg-contact div{justify-content:flex-start;flex-wrap:wrap;gap:4px 10px}.ubg-contact span{min-width:96px}}

/* ---------- side menu: company on top, the person at the bottom ---------- */
.ubg-me{display:none}
@media (min-width:761px){
 body.ub-big.ubg .ub-nav .ubg-me{display:flex;align-items:center;gap:12px;margin-top:auto;padding:14px 8px 4px;border-top:1px solid rgba(255,255,255,.1)}
 .ubg-me .ubg-av{width:40px;height:40px;font-size:13px}
 .ubg-me b{display:block;font:600 14.5px "IBM Plex Sans",system-ui,sans-serif;color:#fff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
 .ubg-me small{display:block;font:400 13px "IBM Plex Sans",system-ui,sans-serif;color:rgba(255,255,255,.6)}
 .ubg-me small a,.ubg-me small button{color:inherit;text-decoration:none;background:none;border:0;padding:0;font:inherit;cursor:pointer}
 .ubg-me small a:hover,.ubg-me small button:hover{color:#fff}
}
body.ubg .ub-top .ubg-av{width:28px;height:28px;font-size:10.5px}
body.ubg .ub-top b{display:flex;align-items:center;gap:10px}

/* ---------- Overview, summaries and the guest's own buttons ---------- */
.ubg-panel{background:rgba(22,22,25,.72);-webkit-backdrop-filter:blur(22px) saturate(1.3);backdrop-filter:blur(22px) saturate(1.3);
 border:1px solid rgba(255,255,255,.1);border-radius:24px;padding:22px 26px;color:#f3f2f0;font:14px "IBM Plex Sans",system-ui,sans-serif}
.ubg-panel h2{margin:0 0 4px;font:600 21px "IBM Plex Sans",system-ui,sans-serif;color:#fff}
.ubg-panel .ubg-sub{color:rgba(255,255,255,.62);font-size:14.5px}
.ubg-bar{height:6px;border-radius:3px;background:rgba(255,255,255,.12);overflow:hidden;margin-top:14px;max-width:420px}
.ubg-bar i{display:block;height:100%;background:#5b9cff;border-radius:3px}
.ubg-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:12px;margin-top:16px}
.ubg-tile{display:flex;align-items:center;gap:12px;padding:14px 16px;border-radius:16px;background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.08);
 color:#fff;cursor:pointer;text-align:left;font:500 14.5px "IBM Plex Sans",system-ui,sans-serif;transition:transform var(--dur-press,120ms) cubic-bezier(.23,1,.32,1),background-color .15s ease}
.ubg-tile:active{transform:scale(.97)}
@media (hover:hover) and (pointer:fine){.ubg-tile:hover{background:rgba(255,255,255,.1)}}
.ubg-tile svg{width:20px;height:20px;flex:none;opacity:.85}
.ubg-tile span{flex:1}
.ubg-tile em{font-style:normal;color:rgba(255,255,255,.55);font-size:13px}
.ubg-list{list-style:none;margin:12px 0 0;padding:0;display:flex;flex-direction:column;gap:2px}
.ubg-list li{display:flex;gap:14px;align-items:baseline;padding:10px 0;border-bottom:1px solid rgba(255,255,255,.07)}
.ubg-list li:last-child{border-bottom:0}
.ubg-list time{flex:none;width:92px;color:rgba(255,255,255,.6);font-variant-numeric:tabular-nums;font-size:13.5px}
.ubg-list b{font-weight:500;color:#fff}
.ubg-list small{margin-left:auto;color:rgba(255,255,255,.5);font-size:12.5px;white-space:nowrap}
.ubg-empty{color:rgba(255,255,255,.55);margin:10px 0 0}
.ubg-sum table{width:100%;border-collapse:collapse;margin-top:12px;font-variant-numeric:tabular-nums}
.ubg-sum th,.ubg-sum td{padding:10px 8px;text-align:left;border-bottom:1px solid rgba(255,255,255,.08)}
.ubg-sum th{font:600 11px "IBM Plex Sans",system-ui,sans-serif;letter-spacing:.1em;text-transform:uppercase;color:rgba(255,255,255,.5)}
.ubg-sum td.r,.ubg-sum th.r{text-align:right}
.ubg-sum tr.t td{font-weight:600;border-bottom:0}
.ubg-acts{display:flex;gap:8px;flex-wrap:wrap;margin:0 0 14px}
.ubg-btn{display:inline-flex;align-items:center;gap:8px;height:38px;padding:0 16px;border-radius:999px;border:1px solid rgba(255,255,255,.16);
 background:rgba(14,14,16,.95);color:#fff;font:600 13.5px "IBM Plex Sans",system-ui,sans-serif;cursor:pointer;
 transition:transform var(--dur-press,120ms) cubic-bezier(.23,1,.32,1),background-color .15s ease}
.ubg-btn:active{transform:scale(.97)}
.ubg-btn.pri{background:#f4f1ec;color:#141316;border-color:#f4f1ec}
@media (hover:hover) and (pointer:fine){.ubg-btn:hover{background:rgba(40,39,42,.95)}.ubg-btn.pri:hover{background:#fff}}
.ubg-btn svg{width:16px;height:16px}
#pdrawer .ubg-done{margin:10px 0 0}

/* ---------- dialogs ---------- */
.ubg-dlg{position:fixed;inset:0;z-index:300;display:grid;place-items:center;padding:16px;background:rgba(0,0,0,.45);opacity:0;transition:opacity 120ms cubic-bezier(.23,1,.32,1)}
.ubg-dlg.on{opacity:1;transition-duration:180ms}
.ubg-dlg form{width:min(480px,100%);display:flex;flex-direction:column;gap:12px;background:rgba(24,24,27,.96);-webkit-backdrop-filter:blur(22px);backdrop-filter:blur(22px);
 border:1px solid rgba(255,255,255,.14);border-radius:22px;padding:22px;color:#f3f2f0;font:14px "IBM Plex Sans",system-ui,sans-serif;
 transform:scale(.96);transition:transform 120ms cubic-bezier(.23,1,.32,1)}
.ubg-dlg.on form{transform:none;transition-duration:180ms}
.ubg-dlg h3{margin:0;font:600 18px "IBM Plex Sans",system-ui,sans-serif;color:#fff}
.ubg-dlg label{display:flex;flex-direction:column;gap:6px;font-size:13px;color:rgba(255,255,255,.7)}
.ubg-dlg input,.ubg-dlg textarea,.ubg-dlg select{font:15px "IBM Plex Sans",system-ui,sans-serif;color:#fff;background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.14);border-radius:12px;padding:10px 12px}
.ubg-dlg .row{display:flex;gap:10px}.ubg-dlg .row>*{flex:1}
.ubg-dlg .foot{display:flex;justify-content:flex-end;gap:8px;margin-top:4px}
.ubg-dlg .err{color:#ff9d9d;font-size:13px;margin:0}

/* ---------- "Open as them" ---------- */
.ubg-as{position:fixed;top:0;left:0;right:0;z-index:250;display:flex;align-items:center;justify-content:center;gap:14px;height:40px;padding:0 12px;
 background:#f0b44c;color:#2a1d08;font:600 13.5px "IBM Plex Sans",system-ui,sans-serif}
.ubg-as a{color:#2a1d08;text-decoration:underline;font-weight:600}
body.ubg-viewas{padding-top:40px}
body.ubg-viewas .topbar{top:52px}

@media (prefers-reduced-motion:reduce){.ubg-dlg,.ubg-dlg form,.ubg-tile,.ubg-btn{transition:none!important}}
@media print{.ubg-as,.ubg-acts{display:none!important}}
</style>`;

export function portalScript(cfg: PortalCfg) {
  return `(function(){
var CFG=${json(cfg)};
var L=function(k,v){var key="hub.portal."+k,s=window.UBL?window.UBL(key,v):key;return s===key?k:s;};
function esc(s){return String(s==null?"":s).replace(/[&<>"']/g,function(c){return "&#"+c.charCodeAt(0)+";";});}
function ini(s){return String(s||"?").split(/\\s+/).filter(function(w){return /^[A-Za-z0-9\\u00C0-\\u024F]/.test(w);}).slice(0,2).map(function(w){return w[0].toUpperCase();}).join("")||"?";}
var $=function(s,r){return (r||document).querySelector(s);};
var ICON={
 overview:'<path d="M4 11.5 12 5l8 6.5"/><path d="M6.5 10v8.5h11V10"/>',calendar:'<rect x="4" y="5.5" width="16" height="14.5" rx="3"/><path d="M8 3.5v4M16 3.5v4M4 10h16"/>',
 schedule:'<path d="M4 6.5h9M7 12h11M5 17.5h7"/>',punch:'<rect x="4" y="4" width="16" height="16" rx="4"/><path d="m8 12 2.5 2.5L16 9"/>',
 rfis:'<circle cx="12" cy="12" r="8"/><path d="M9.6 9.5a2.5 2.5 0 0 1 4.8 1c0 1.7-2.4 2-2.4 3.5M12 17h0"/>',photos:'<path d="M4 8.5a2 2 0 0 1 2-2h2l1.5-2h5L16 6.5h2a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z"/><circle cx="12" cy="13" r="3.5"/>',
 plans:'<path d="M4 5.5h11l5 5v8a2 2 0 0 1-2 2H4z"/><path d="M4 10h7v10.5M11 14h9"/>',documents:'<path d="M3.5 7.5a2 2 0 0 1 2-2h4l2 2h7a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z"/>',closeout:'<path d="M6 21V4"/><path d="M6 4.5h11l-2 3.5 2 3.5H6"/>',
 changes:'<path d="M7 7.5h11l-3-3M17 16.5H6l3 3"/>',cofield:'<path d="M6 3.5h8l4 4v13H6z"/><path d="M14 3.5v4h4"/><path d="m9.5 14 2 2 3.5-4"/>',draws:'<path d="M4 9.5 12 5l8 4.5"/><path d="M5.5 10v7M9.5 10v7M14.5 10v7M18.5 10v7"/>',
 invoices:'<path d="M7 3.5h10v17l-2.5-1.6L12 20.5l-2.5-1.6L7 20.5z"/>',estimates:'<rect x="5.5" y="4.5" width="13" height="16" rx="2.5"/><path d="m9 12 2 2 4-4.5"/>',
 budget:'<path d="M5 19.5V11M10 19.5V6M15 19.5v-6M20 19.5V9"/>',selections:'<rect x="3.5" y="4" width="7" height="7" rx="1.5"/><rect x="13.5" y="4" width="7" height="7" rx="1.5"/><rect x="3.5" y="14" width="7" height="7" rx="1.5"/><path d="m14 17.5 2 2 4-4.5"/>',plus:'<path d="M12 5v14M5 12h14"/>',note:'<path d="M5 4.5h14v15H5z"/><path d="M8.5 9h7M8.5 12.5h7M8.5 16h4"/>'};
var ic=function(k){return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+(ICON[k]||"")+'</svg>';};
var GUEST=!CFG.viewAs, SUB=CFG.me.kind==="sub", CO=CFG.company.name;
var H=function(){return window.__hubAPI||{};};
function proj(){var pid=H().pid;return CFG.projects.filter(function(p){return p.ref===pid;})[0]||CFG.projects[0]||{menu:[]};}
function menu(){return proj().menu||[];}
// "Plans" (0044, src/hub/plans.ts): with Documents on, guests also get Plans (only the sheets the database shares with
// them; the tab hides itself when there are none). Not in "Open as them".
function screens(){var s=menu().map(function(m){return m.screen;});if(!CFG.viewAs&&s.indexOf("documents")>=0&&s.indexOf("plans")<0)s.splice(s.indexOf("documents")+1,0,"plans");return s;}
function fieldsOf(s){var m=menu().filter(function(x){return x.screen===s;})[0];return m?m.fields:[];}
var db=null;window.claude.use("db").then(function(d){db=d;});
function col(name){var p=proj();return db&&p.ref?db.collection("projects/"+p.ref+"/"+name).get().then(function(s){return s.docs.map(function(x){var o=x.data()||{};o.id=x.id;return o;});}):Promise.resolve([]);}
function post(url,body){return fetch(url,{method:"POST",credentials:"same-origin",headers:{"content-type":"application/json"},body:JSON.stringify(body)})
  .then(function(r){return r.json().catch(function(){return {};}).then(function(j){if(!r.ok)throw new Error(j.error||L("failed"));return j;});});}
function toast(m){try{H().toast(m);}catch(e){}}
document.body.classList.add("ubg");
// "Plans" (0044, src/hub/plans.ts): the sets the database shares with this guest; not in "Open as them"
window.__ubPlansQ=CFG.viewAs?null:{c:CFG.company.id};if(window.__ubPlansKick)window.__ubPlansKick();
// "Changes" (0041, src/hub/cofield.ts): subs only; the database decides which signed change orders they get
if(SUB){window.__ubCoQ=CFG.viewAs?{as:CFG.viewAs.portal}:{c:CFG.company.id};if(window.__ubCoFieldKick)window.__ubCoFieldKick();}
// "Updates" (0042, src/hub/dailylog.ts): published client updates; never subs (the database refuses them anyway)
else{window.__ubUpQ=CFG.viewAs?{as:CFG.viewAs.portal}:{c:CFG.company.id};if(window.__ubUpdatesKick)window.__ubUpdatesKick();}
// "Selections" (0043, src/hub/selections.ts): the database decides what each portal gets (client: shared, with its prices;
// installing sub / architect with the screen on: approved items, no prices). "Ask a question" only with the RFIs screen.
window.__ubSelQ=CFG.viewAs?{as:CFG.viewAs.portal}:{c:CFG.company.id};
if(GUEST)window.__ubSelAsk=function(subj){if(screens().indexOf("rfis")<0)return false;askRfi(subj);return true;};
if(window.__ubSelKick)setTimeout(window.__ubSelKick,0);

// ---------- "Open as them" bar ----------
if(CFG.viewAs){document.body.classList.add("ubg-viewas");var bar=document.createElement("div");bar.className="ubg-as";
  bar.innerHTML='<span>'+esc(L("viewingAs",{name:CFG.me.org||CFG.me.name}))+'</span><a href="'+esc(CFG.viewAs.back)+'">'+esc(L("closeView"))+'</a>';document.body.appendChild(bar);}

// ---------- the menu: only their screens ----------
var lastMain="";
function applyMenu(){
  var on=screens(),tabs=document.querySelectorAll(".side-btn[data-tab]");
  tabs.forEach(function(b){b.classList.toggle("ubg-off",on.indexOf(b.dataset.tab)<0);});
  // phones: up to five screens sit in the bottom bar; more than five → four + More
  var vis=Array.prototype.filter.call(tabs,function(b){return on.indexOf(b.dataset.tab)>=0&&!b.classList.contains("ub-pl-off");});
  var key=vis.map(function(b){return b.dataset.tab;}).join(",");
  if(key!==lastMain){lastMain=key;tabs.forEach(function(b){b.classList.remove("ub-main");});
    vis.slice(0,vis.length<=5?5:4).forEach(function(b){b.classList.add("ub-main");});
    var more=$(".ub-more");if(more)more.classList.toggle("ubg-off",vis.length<=5);}
  var cur=$('.side-btn[aria-selected="true"]');
  // a link to one of their screens (/hub#punch) opens it once their menu is known; any other screen never opens
  var want=location.hash.slice(1);
  if(want&&want!==hashDone&&on.indexOf(want)>=0){hashDone=want;var wb=$('.side-btn[data-tab="'+want+'"]');if(wb&&wb!==cur){wb.click();return;}}
  if(!cur||on.indexOf(cur.dataset.tab)<0){var first=vis[0];if(first&&(!cur||cur!==first))first.click();}
  var cal=$("#top-cal");if(cal)cal.classList.toggle("ubg-off",on.indexOf("calendar")<0);
}
var hashDone=null;
addEventListener("hashchange",function(){hashDone=null;applyMenu();});

// ---------- project list: their projects only ----------
var sel=$("#proj-sel");
function cleanSel(){if(!sel)return;Array.prototype.slice.call(sel.options).forEach(function(o){if(o.value==="__company"||o.value==="__add")o.remove();});}
if(sel){new MutationObserver(cleanSel).observe(sel,{childList:true});cleanSel();}

// ---------- title block: shared with you by …, your contact ----------
var tbp=$(".titleblock .tb-project");
if(tbp&&!$(".ubg-chip")){var chip=document.createElement("div");chip.className="ubg-chip";chip.innerHTML='<i>'+esc(ini(CO))+'</i>'+esc(L("sharedBy",{company:CO}));tbp.appendChild(chip);}
var tb=$(".titleblock");
if(tb&&!$(".ubg-contact")){var c=document.createElement("div");c.className="tb-cell ubg-contact";
  var ph=CFG.company.phone;
  c.innerHTML='<div><span>'+esc(L("yourContact"))+'</span><b>'+esc(L("office",{company:CO}))+'</b></div>'+(ph?'<div><span>'+esc(L("phone"))+'</span><a href="tel:'+esc(ph.replace(/[^0-9+]/g,""))+'">'+esc(ph)+'</a></div>':"");
  tb.appendChild(c);}

// ---------- side menu: company name on top, the person at the bottom ----------
var top=$(".ub-top b");if(top){top.innerHTML='<i class="ubg-av">'+esc(ini(CO))+'</i>'+esc(CO);}
var nav=$("nav.side");
if(nav&&!$(".ubg-me")){var me=document.createElement("div");me.className="ubg-me";var who=CFG.me.org||CFG.me.name;
  me.innerHTML='<i class="ubg-av">'+esc(ini(who))+'</i><div style="min-width:0"><b>'+esc(who)+'</b><small>'+(GUEST?'<a href="/settings/me">'+esc(L("settings"))+'</a> · <form action="/auth/signout" method="post" style="display:inline"><button>'+esc(L("signOut"))+'</button></form>':esc(L("readOnly")))+'</small></div>';
  nav.appendChild(me);}
var meBtn=$(".topbar .me");if(meBtn){meBtn.innerHTML=esc(ini(CFG.me.org||CFG.me.name));meBtn.classList.remove("has-logo");if(!GUEST){meBtn.removeAttribute("href");}}

// ---------- Overview (their own: progress, coming up, their screens) ----------
var ov=document.createElement("section");ov.id="ubg-ov";ov.className="stack";ov.hidden=true;
var vo=$("#v-overview");if(vo)vo.parentNode.insertBefore(ov,vo.nextSibling);
var ovKey="";
function day(d){try{return new Date(d+"T12:00:00").toLocaleDateString(window.UB_LOCALE||"en-US",{month:"short",day:"numeric"});}catch(e){return d;}}
function iso(dt){var z=new Date(dt.getTime()-dt.getTimezoneOffset()*6e4);return z.toISOString().slice(0,10);}
function renderOv(){
  var p=proj(),f=fieldsOf("overview"),on=screens();
  Promise.all([on.indexOf("schedule")>=0?col("phases"):Promise.resolve([]),on.indexOf("calendar")>=0?col("events"):Promise.resolve([])]).then(function(r){
    var ph=r[0],ev=r[1],today=iso(new Date()),until=iso(new Date(Date.now()+21*864e5));
    var html='<div class="ubg-panel"><h2>'+esc(L("welcome",{name:CFG.me.name.split(" ")[0]}))+'</h2><div class="ubg-sub">'+esc(L("welcomeSub",{company:CO}))+'</div>';
    if(f.indexOf("progress")>=0&&ph.length){var done=ph.filter(function(x){return x.status==="done"||x.status==="complete"||x.status==="completed"||x.pct===100;}).length,
      pct=Math.round(ph.reduce(function(a,x){return a+(typeof x.pct==="number"?x.pct:(x.status==="done"||x.status==="complete"||x.status==="completed")?100:0);},0)/ph.length);
      html+='<div class="ubg-bar" role="progressbar" aria-valuenow="'+pct+'" aria-valuemin="0" aria-valuemax="100"><i style="width:'+pct+'%"></i></div><div class="ubg-sub" style="margin-top:8px">'+esc(L("progress",{done:done,total:ph.length,pct:pct}))+'</div>';}
    html+='<div class="ubg-grid">'+on.filter(function(s){return s!=="overview"&&!$('.side-btn.ub-pl-off[data-tab="'+s+'"]');}).map(function(s){var b=$('.side-btn[data-tab="'+s+'"] .side-lbl');var t=b?b.firstChild&&b.firstChild.nodeValue||b.textContent:s;
      return '<button type="button" class="ubg-tile" data-ubg-go="'+esc(s)+'">'+ic(s)+'<span>'+esc(t)+'</span></button>';}).join("")+'</div></div>';
    if(f.indexOf("comingup")>=0){var up=[];
      ev.forEach(function(x){if(x.date&&x.date>=today&&x.date<=until)up.push({d:x.date,t:x.title,k:L("event")});});
      ph.forEach(function(x){if(x.start&&x.start>=today&&x.start<=until)up.push({d:x.start,t:x.name,k:L("phaseStarts")});if(x.finish&&x.finish>=today&&x.finish<=until)up.push({d:x.finish,t:x.name,k:L("phaseEnds")});});
      up.sort(function(a,b){return a.d<b.d?-1:a.d>b.d?1:0;});
      html+='<div class="ubg-panel"><h2>'+esc(L("comingUp"))+'</h2><div class="ubg-sub">'+esc(L("comingUpSub"))+'</div>'+(up.length?'<ul class="ubg-list">'+up.slice(0,12).map(function(u){return '<li><time>'+esc(day(u.d))+'</time><b>'+esc(u.t)+'</b><small>'+esc(u.k)+'</small></li>';}).join("")+'</ul>':'<p class="ubg-empty">'+esc(L("nothingSoon"))+'</p>')+'</div>';}
    if(html!==ovKey){ovKey=html;ov.innerHTML=html;}
  });
}
ov.addEventListener("click",function(e){var b=e.target.closest("[data-ubg-go]");if(!b)return;var t=$('.side-btn[data-tab="'+b.getAttribute("data-ubg-go")+'"]');if(t)t.click();});

// ---------- Estimates and Budget: category subtotals only (built by the database) ----------
function money(n){try{return Number(n||0).toLocaleString(window.UB_LOCALE||"en-US",{style:"currency",currency:"USD",maximumFractionDigits:0});}catch(e){return "$"+n;}}
var sumKey={};
function renderSum(which){
  var host=$("#v-"+which);if(!host||host.hidden)return;
  var box=host.querySelector(".ubg-sum");if(!box){box=document.createElement("div");box.className="ubg-sum ubg-panel";host.appendChild(box);}
  col("summary-"+which).then(function(rows){
    var f=fieldsOf(which),html='<h2>'+esc(L(which==="estimates"?"estTitle":"budTitle"))+'</h2><div class="ubg-sub">'+esc(L(which==="estimates"?"estSub":"budSub"))+'</div>';
    if(!rows.length)html+='<p class="ubg-empty">'+esc(L("nothingShared"))+'</p>';
    else if(which==="estimates")html+='<table><thead><tr><th>'+esc(L("category"))+'</th><th class="r">'+esc(L("amount"))+'</th></tr></thead><tbody>'+rows.map(function(r){return '<tr class="'+(r.total?"t":"")+'"><td>'+esc(r.title)+'</td><td class="r">'+money(r.amount)+'</td></tr>';}).join("")+'</tbody></table>';
    else{var cols=["budget","spent","left"].filter(function(k){return f.indexOf(k)>=0;});
      html+='<table><thead><tr><th>'+esc(L("category"))+'</th>'+cols.map(function(k){return '<th class="r">'+esc(L(k))+'</th>';}).join("")+'</tr></thead><tbody>'+rows.map(function(r){return '<tr><td>'+esc(r.title)+'</td>'+cols.map(function(k){return '<td class="r">'+(r[k]==null?"—":money(r[k]))+'</td>';}).join("")+'</tr>';}).join("")+'</tbody></table>';}
    if(sumKey[which]!==html){sumKey[which]=html;box.innerHTML=html;}
  });
}

// ---------- read-only forms; subs can mark their own punch item Done ----------
function lockDrawer(){
  var d=$("#pdrawer");if(!d||!d.classList.contains("open"))return;
  d.querySelectorAll("input,textarea,select").forEach(function(x){if(x.readOnly)return;x.readOnly=true;if(x.type==="checkbox"||x.type==="file"||x.tagName==="SELECT")x.disabled=true;x.tabIndex=-1;});
  var done=d.querySelector('[data-p-status="done"]');
  var can=GUEST&&SUB&&done&&!done.classList.contains("on");
  d.querySelectorAll("[data-p-status],[data-p-pri]").forEach(function(b){var want=!!(can&&b===done);if(b.classList.contains("ubg-can")!==want)b.classList.toggle("ubg-can",want);});
}
function lockModal(){var m=$("#modal");if(!m)return;m.querySelectorAll("input,textarea,select").forEach(function(x){if(x.readOnly)return;x.readOnly=true;if(x.type==="checkbox"||x.type==="file"||x.tagName==="SELECT")x.disabled=true;});}
// "+ Add …" buttons on every screen are staff tools
function hideAdds(){document.querySelectorAll("main button, main label.btn").forEach(function(b){var t=(b.textContent||"").trim();if(/^[+＋]/.test(t)&&!b.classList.contains("ubg-btn"))b.classList.add("ubg-off");});}

// ---------- what a guest may do: ask a question, leave a schedule note, add photos ----------
function dialog(title,body,onOk,okWord){
  var w=document.createElement("div");w.className="ubg-dlg";w.setAttribute("role","dialog");w.setAttribute("aria-modal","true");
  w.innerHTML='<form novalidate><h3>'+esc(title)+'</h3>'+body+'<p class="err" hidden></p><div class="foot"><button type="button" class="ubg-btn" data-x>'+esc(L("cancel"))+'</button><button class="ubg-btn pri">'+esc(okWord||L("send"))+'</button></div></form>';
  document.body.appendChild(w);requestAnimationFrame(function(){w.classList.add("on");});
  var close=function(){w.classList.remove("on");setTimeout(function(){w.remove();},130);};
  w.addEventListener("click",function(e){if(e.target===w||e.target.hasAttribute("data-x"))close();});
  w.addEventListener("keydown",function(e){if(e.key==="Escape")close();});
  var f=w.querySelector("form"),err=w.querySelector(".err"),first=f.querySelector("input,textarea");if(first)first.focus();
  f.addEventListener("submit",function(e){e.preventDefault();var ok=f.querySelector(".pri");ok.disabled=true;err.hidden=true;
    onOk(f).then(function(msg){close();if(msg)toast(msg);},function(x){ok.disabled=false;err.textContent=(x&&x.message)||L("failed");err.hidden=false;});});
}
var ACT="/api/portal/act?c="+encodeURIComponent(CFG.company.id);
function askRfi(pre){dialog(L("askTitle"),'<label>'+esc(L("askSubject"))+'<input name="s" maxlength="200" required value="'+esc(typeof pre==="string"?pre:"")+'"></label><label>'+esc(L("askQuestion"))+'<textarea name="q" rows="5" maxlength="4000" required></textarea></label><label>'+esc(L("askRef"))+'<input name="r" maxlength="200"></label>',
  function(f){var s=f.s.value.trim(),q=f.q.value.trim();if(!s||!q)return Promise.reject(new Error(L("askNeed")));
    return post(ACT,{kind:"rfi",project:proj().id,subject:s,question:q,reference:f.r.value.trim()}).then(function(){setTimeout(function(){location.reload();},900);return L("askSent");});});}
function leaveNote(){dialog(L("noteTitle"),'<label>'+esc(L("noteKind"))+'<select name="k"><option value="note">'+esc(L("noteNote"))+'</option><option value="visit">'+esc(L("noteVisit"))+'</option><option value="on_site">'+esc(L("noteOnSite"))+'</option></select></label><label>'+esc(L("noteWhat"))+'<input name="t" maxlength="120" required></label><div class="row"><label>'+esc(L("noteFrom"))+'<input type="date" name="a"></label><label>'+esc(L("noteTo"))+'<input type="date" name="b"></label></div><label>'+esc(L("noteDetails"))+'<textarea name="d" rows="3" maxlength="1000"></textarea></label>',
  function(f){var t=f.t.value.trim();if(!t)return Promise.reject(new Error(L("noteNeed")));if(f.k.value!=="note"&&!f.a.value)return Promise.reject(new Error(L("noteNeedDate")));
    return post(ACT,{kind:"note",project:proj().id,type:f.k.value,title:t,details:f.d.value,starts:f.a.value||null,ends:f.b.value||null}).then(function(){return L("noteSent");});});}
function addPhotos(){
  var inp=document.createElement("input");inp.type="file";inp.multiple=true;inp.accept="image/*,video/*,application/pdf";
  inp.onchange=function(){var files=Array.prototype.slice.call(inp.files||[]);if(!files.length)return;toast(L("uploading",{n:files.length}));
    window.claude.use("assets").then(function(a){return files.reduce(function(p,file){return p.then(function(){return a.prepare(file).then(function(pr){
      var body={project:proj().id,page:"hub-photos",item:null};
      return post("/api/guest/upload",Object.assign({name:pr.name,type:pr.type,size:pr.blob.size},body)).then(function(j){
        return fetch(j.url,{method:"PUT",headers:{"content-type":pr.type,"x-upsert":"false"},body:pr.blob}).then(function(r){if(!r.ok)throw new Error(L("failed"));
          return post("/api/guest/upload",Object.assign({done:j.id},body));});});});});},Promise.resolve());})
      .then(function(){toast(L("photosSent"));},function(e){toast((e&&e.message)||L("failed"));});};
  inp.click();
}
function acts(host,list){if(!host||!GUEST)return;var bar=host.querySelector(":scope > .ubg-acts");
  if(!bar){bar=document.createElement("div");bar.className="ubg-acts";host.insertBefore(bar,host.firstChild);}
  var key=list.map(function(x){return x[0];}).join(",");if(bar.getAttribute("data-k")===key)return;bar.setAttribute("data-k",key);
  bar.innerHTML=list.map(function(x){return '<button type="button" class="ubg-btn" data-ubg-act="'+x[0]+'">'+ic(x[1])+esc(x[2])+'</button>';}).join("");}
document.addEventListener("click",function(e){var b=e.target.closest&&e.target.closest("[data-ubg-act]");if(!b)return;var k=b.getAttribute("data-ubg-act");
  if(k==="rfi")askRfi();else if(k==="note")leaveNote();else if(k==="photos")addPhotos();});
var canNote=CFG.me.kind==="client"||CFG.me.kind==="sub";

// ---------- keep it all in step with the page (it redraws screens as data arrives) ----------
var busy=false;
function tick(){if(busy)return;busy=true;try{
  applyMenu();hideAdds();lockDrawer();lockModal();
  var view=($('.side-btn[aria-selected="true"]')||{dataset:{}}).dataset.tab;
  if(ov.hidden!==(view!=="overview"))ov.hidden=view!=="overview";if(view==="overview")renderOv();
  if(view==="estimates"||view==="budget")renderSum(view);
  if(view==="rfis")acts($("#v-rfis"),[["rfi","rfis",L("ask")]]);
  if(view==="schedule"&&canNote)acts($("#v-schedule"),[["note","note",L("note")]]);
  if(view==="photos")acts($("#v-photos"),[["photos","plus",L("addPhotos")]]);
}finally{busy=false;}}
var pend=null;new MutationObserver(function(){if(pend)return;pend=setTimeout(function(){pend=null;tick();},60);}).observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:["aria-selected","class","hidden"]});
tick();setTimeout(tick,400);setTimeout(tick,1500);
})();`;
}
