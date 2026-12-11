// "Plans": a project's plan sheets inside the Hub, like Site Photos (owner OK 2026-12-09; plan
// docs/plans/messaging-and-plan-markup.md "Plans tab"; migration 0044; DATA-MAP §8ai).
// One menu item (owner 2026-12-11, "keep the one menu item, make the best way you can"): there is no separate "Plans" tab
// any more. In Plans & Documents, the "Plans & Drawings" chip shows a List / Sheets switch; "Sheets" is everything below
// (the old Plans tab, drawn into #v-plans inside #v-documents). Picking the chip opens the view last chosen on this device
// (localStorage "ubp-pl-view", DATA-MAP §1), Sheets the first time. Old links (/hub#plans, the viewer's back with
// back=plans, the prepare page, All Projects rows for "plans") land in Plans & Documents › Plans & Drawings › Sheets; while
// Sheets shows, the address says #plans so a reload or a copied link comes back to it. The menu badge stays the document
// count (no second Plans count). Guests: same place, same data (the switch only when the database shares sheets).
//  - Staff and the project's clients, subs and architects: a grid of sheet pictures grouped by plan set; the current set
//    first, older revisions under "Older revisions" (kept, never deleted). Tapping a sheet opens the existing viewer
//    (/plans/<project>?sheet=…&from=hub) with markup, comments and "Make RFI" (0029 rules unchanged).
//  - Guests get only the sets the database lets them see (plan_hub → private.plan_sheet_visible → hub_guest_file_ok:
//    their portal must share that PDF), and only each set's title. "Open as them" doesn't show the tab.
//  - Staff on the project (field crew included, same rule as documents): "Upload plans" → the PDF goes into the project's
//    Plans & Documents (a "plans" document, not a money file) and the viewer prepares the sheet pictures by itself with a
//    progress bar (/plans/<project>?prepare=<file>&doc=<doc>&from=hub), then comes back here. A set with a PDF but no
//    sheets yet has "Prepare sheets".
//  - Owner / admin / office: "Start takeoff" opens Estimate / Takeoff with this set picked (AI takeoff, 0044).
//  - Owner 2026-12-10 ("when I press Open, it just takes me to another browser tab. I need it to be within the project"):
//    a set on this tab has "View & mark up" (its first sheet; a set not prepared yet is prepared first, with progress,
//    then opens), and in Plans & Documents every plans / spec document with a PDF gets "View & mark up" on its row and
//    at the top of its form; "Open" on those PDFs opens the viewer in the same browser tab ("Download" keeps the raw
//    file). The viewer's "← Back to <project>" returns to where it came from (/hub#documents, or /hub#plans = Sheets).
// Before 0044 runs the API answers {off:true} and the Sheets switch never shows (Plans & Documents works as before).
// Added like the other tabs (src/hub/cofield.ts): each fix names the exact text it expects once; if the page changed,
// withPlans returns the page unchanged. Everything is built with createElement / textContent (security scan check 11).
// Motion (docs/design/MOTION.md): colour changes on hover / the List-Sheets switch and the progress bar width only, with
// the motion tokens; the switch itself is instant (a view switch people use many times a day).

const STYLE = `<style>
#ub-pl-mode{display:flex;flex-wrap:wrap;align-items:center;gap:10px}
#ub-pl-mode[hidden],#v-plans[hidden]{display:none!important}
.ub-pl-seg{display:inline-flex;padding:3px;gap:2px;border-radius:999px;background:rgba(20,19,22,.96);border:1px solid rgba(255,255,255,.16)}
.ub-pl-seg button{min-height:44px;min-width:92px;padding:0 18px;border:0;border-radius:999px;background:transparent;color:rgba(255,255,255,.85);font:inherit;font-weight:600;cursor:pointer;
  transition:background-color var(--dur-press,120ms) var(--ease-out,cubic-bezier(0.23,1,0.32,1)),color var(--dur-press,120ms) var(--ease-out,cubic-bezier(0.23,1,0.32,1))}
.ub-pl-seg button[aria-pressed="true"]{background:#f2f2f4;color:#141416}
@media (hover:hover) and (pointer:fine){.ub-pl-seg button[aria-pressed="false"]:hover{background:rgba(255,255,255,.1)}}
.ub-pl-seg button:focus-visible{outline:2px solid #9cc3ff;outline-offset:2px}
/* Sheets showing: the document list, its search / filters, the CO totals and its Export / + Add document buttons step aside */
#v-documents.ub-pl-sheets #doc-chips~.toolbar,#v-documents.ub-pl-sheets #doc-co,#v-documents.ub-pl-sheets #doc-body,#v-documents.ub-pl-sheets>.toolbar:first-child>.btn{display:none!important}
#v-plans .ub-pl-set{display:flex;flex-direction:column;gap:10px}
#v-plans .ub-pl-sethead{display:flex;flex-wrap:wrap;align-items:center;gap:8px 10px;color:#fff}
#v-plans .ub-pl-sethead h3{margin:0;font-size:16px;font-weight:650;overflow-wrap:anywhere}
#v-plans .ub-pl-pill{font-size:11.5px;font-weight:650;padding:2px 9px;border-radius:999px;background:#15301F;color:#9be3b8}
#v-plans .ub-pl-pill.old{background:#2a2930;color:rgba(255,255,255,.85)}
#v-plans .ub-pl-meta{font-size:12.5px;color:rgba(255,255,255,.78)}
#v-plans .ub-pl-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(180px,1fr));gap:12px;margin:0;padding:0;list-style:none}
#v-plans .ub-pl-sheet{display:flex;flex-direction:column;gap:6px;width:100%;padding:8px;border-radius:12px;border:1px solid rgba(255,255,255,.14);
  background:rgba(20,19,22,.96);color:#fff;text-align:left;cursor:pointer;font:inherit;min-height:44px;
  transition:background-color var(--dur-press,120ms) var(--ease-out,cubic-bezier(0.23,1,0.32,1)),border-color var(--dur-press,120ms) var(--ease-out,cubic-bezier(0.23,1,0.32,1))}
@media (hover:hover) and (pointer:fine){#v-plans .ub-pl-sheet:hover{background:#222127;border-color:rgba(255,255,255,.3)}}
#v-plans .ub-pl-sheet:focus-visible{outline:2px solid #9cc3ff;outline-offset:2px}
#v-plans .ub-pl-pic{display:block;width:100%;aspect-ratio:4/3;object-fit:contain;background:#fff;border-radius:8px}
#v-plans .ub-pl-pic.none{background:#2a2930}
#v-plans .ub-pl-no{font-family:var(--mono);font-weight:700;font-size:13px}
#v-plans .ub-pl-tt{font-size:12.5px;color:rgba(255,255,255,.8);overflow-wrap:anywhere;line-height:1.35}
#v-plans .ub-pl-prep{display:flex;flex-wrap:wrap;align-items:center;gap:10px;padding:12px;border-radius:10px;background:rgba(20,19,22,.96);border:1px dashed rgba(255,255,255,.25);color:rgba(255,255,255,.88);font-size:13.5px}
#v-plans details.ub-pl-old{border-radius:12px;background:rgba(20,19,22,.96);border:1px solid rgba(255,255,255,.12);padding:4px 12px}
#v-plans details.ub-pl-old>summary{min-height:44px;display:flex;align-items:center;cursor:pointer;color:#fff;font-weight:600}
#v-plans details.ub-pl-old[open]>summary{margin-bottom:8px}
#v-plans details.ub-pl-old .ub-pl-set{padding-bottom:12px}
#v-plans .ub-pl-msg{padding:18px 16px;margin:0;color:rgba(255,255,255,.85)}
#v-plans .ub-pl-acts{display:flex;flex-wrap:wrap;gap:8px}
#v-plans .ub-pl-list{display:flex;flex-direction:column;gap:18px}
.ub-pl-dlg{position:fixed;inset:0;z-index:2000;display:flex;align-items:center;justify-content:center;padding:16px;background:rgba(0,0,0,.6)}
.ub-pl-box{width:min(520px,100%);max-height:calc(100dvh - 32px);overflow:auto;border-radius:16px;background:rgba(20,19,22,.97);border:1px solid rgba(255,255,255,.16);
  color:#fff;padding:18px;display:flex;flex-direction:column;gap:12px;box-shadow:0 20px 60px rgba(0,0,0,.5)}
.ub-pl-box h3{margin:0;font-size:18px}
.ub-pl-box label{display:flex;flex-direction:column;gap:5px;font-size:13px;color:rgba(255,255,255,.85)}
.ub-pl-box label.ub-pl-chk{flex-direction:row;align-items:center;gap:10px;min-height:44px}
.ub-pl-box label.ub-pl-chk input{width:18px;height:18px;accent-color:#5ee69a}
.ub-pl-box .ub-pl-hint{font-size:12.5px;color:rgba(255,255,255,.75);margin:0}
.ub-pl-box .ub-pl-err{color:#ffb4b4;font-size:13px;margin:0}
.ub-pl-bar{height:8px;border-radius:999px;background:#2a2930;overflow:hidden}
.ub-pl-bar>i{display:block;height:100%;width:0;background:#5ee69a;transition:width var(--dur-move,220ms) var(--ease-out,cubic-bezier(0.23,1,0.32,1))}
.ub-pl-row{display:flex;flex-wrap:wrap;gap:8px;justify-content:flex-end}
#v-plans .ub-pl-sethead .ub-pl-go{margin-left:auto}
.ub-pv-go{margin-bottom:6px}
.ub-pv-dl{color:var(--accent);font-size:12.5px}
.ub-pv-top{display:flex;flex-wrap:wrap;align-items:center;gap:10px 14px;padding:12px 14px;margin:0 0 14px;border-radius:12px;background:rgba(106,168,255,.12);border:1px solid rgba(106,168,255,.38)}
.ub-pv-top .btn{min-height:44px;font-size:15px}
.ub-pv-top span{flex:1 1 220px;font-size:13px;color:rgba(255,255,255,.85)}
@media (max-width:760px){#v-plans .ub-pl-grid{grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}#v-plans .ub-pl-sheet{padding:6px}}
@media (prefers-reduced-motion:reduce){#v-plans .ub-pl-sheet,.ub-pl-bar>i,.ub-pl-seg button{transition:none}}
</style>`;

// The browser part, placed inside the page's main script (so it is part of the cached main file, no extra <script>).
const SCRIPT = `
/* ---------- Plans (sheet pictures by plan set; src/hub/plans.ts, 0044) ---------- */
(function(){
"use strict";
var H = function(){ return window.__hubAPI || {}; };
var L = function(k, v, en){ var key = "hub.pl." + k, s = window.UBL ? window.UBL(key, v) : key; if (s === key){ s = en || k; if (v) s = String(s).replace(/\\{(\\w+)\\}/g, function(m, x){ return v[x] != null ? String(v[x]) : m; }); } return String(s); };
var LV = function(k, en){ var key = "hub.pv." + k, s = window.UBL ? window.UBL(key) : key; return String(s === key ? en : s); };
var GUEST = document.documentElement.classList.contains("ubg-html");
var FILE = /^[0-9a-f]{32}$/, UUID = /^[0-9a-f-]{36}$/;
var st = {pid:null, at:0, busy:false, data:null, err:false, off:false, denied:false, drawn:""};
// List / Sheets under the "Plans & Drawings" chip: the last choice on this device, Sheets the first time
var VKEY = "ubp-pl-view", MODE = "sheets";
try { if (localStorage.getItem(VKEY) === "list") MODE = "list"; } catch(e){}
function setMode(m, save){ MODE = m === "list" ? "list" : "sheets"; if (save){ try { localStorage.setItem(VKEY, MODE); } catch(e){} } }
function mk(tag, cls, text){ var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = String(text); return e; }
function q(pid){
  if (!GUEST) return "/api/hub/plans?project=" + encodeURIComponent(pid);
  var c = window.__ubPlansQ; if (!c || !c.c) return null;   // "Open as them": no Plans tab
  return "/api/hub/plans?c=" + encodeURIComponent(c.c) + "&project=" + encodeURIComponent(pid);
}
// can this person see Sheets here? staff: once the Hub project is linked to a website project (shown while loading);
// guests: only when the database shares at least one sheet with them ("Open as them": never)
function avail(){
  var p = H().pid; if (!p || p === H().COMPANY || st.off || st.denied || !q(p)) return false;
  if (st.pid !== p || !st.data) return !GUEST && !st.err;
  return GUEST ? !!(st.data.sheets || []).length : !!st.data.project;
}
function load(pid, force){
  var url = q(pid); if (!url) return;
  if (st.busy || st.off) return;
  if (!force && st.pid === pid && Date.now() - st.at < 30000) return;
  if (st.pid !== pid){ st.pid = pid; st.data = null; st.err = false; st.denied = false; st.drawn = ""; }
  st.busy = true;
  fetch(url, {credentials:"same-origin", cache:"no-store"}).then(function(r){ return r.json().catch(function(){ return {}; }).then(function(j){ return {ok:r.ok, status:r.status, j:j}; }); })
    .then(function(x){
      st.busy = false; st.at = Date.now(); if (st.pid !== pid) return;
      if (x.j && x.j.off){ st.off = true; sync(); honourHash(); return; }
      if (!x.ok || !x.j || !Array.isArray(x.j.sheets)){ st.err = true; if (GUEST || x.status === 403 || (x.j && x.j.denied)) st.denied = true; sync(); draw(); honourHash(); return; }   /* 403: not on this project (or nothing shared): no Sheets */
      st.err = false; st.data = x.j;
      sync(); draw();
      honourHash();
    }).catch(function(){ st.busy = false; st.at = Date.now(); st.err = true; sync(); draw(); });
}
/* Links back from the viewer / prepare page use /hub#plans, /hub#documents (and the viewer's "Open RFI" /hub#rfis), but
   the Hub's start lands staff on Overview: open that tab once it is shown, for up to 15 s after the page opened; a tap
   on another tab, a chip or the switch meanwhile wins. #plans (the old Plans tab) = Plans & Documents with the
   "Plans & Drawings" chip and Sheets, once the plans have answered (List when this person can't see Sheets). */
var HASH_TABS = ["plans", "documents", "rfis"];
function hashTab(){ var h = String(location.hash || "").slice(1); return HASH_TABS.indexOf(h) >= 0 ? h : ""; }
var START = Date.now(), WANT = null, WTAB = "";   // null: not looked yet (the hash isn't there yet while this script first runs)
document.addEventListener("click", function(e){ if (e.isTrusted && WANT && e.target && e.target.closest && e.target.closest(".side-btn, .tab-btn, nav button, nav a, #doc-chips .chip, .ub-pl-seg button")) WANT = 0; }, true);
window.addEventListener("hashchange", function(){ var t = hashTab(); if (t){ WANT = Date.now(); WTAB = t; honourHash(); } });   // a link to #plans from inside the Hub
// the wanted place is on screen
function answered(){ var p = H().pid; return !!p && p !== H().COMPANY && st.pid === p && !!(st.data || st.off || st.denied || st.err); }
function arrived(){ return WTAB === "plans" ? answered() && view === "documents" && docType === "plans" && (MODE === "sheets" || !avail()) : view === WTAB; }
function honourHash(){
  if (WANT === null){ WTAB = hashTab(); WANT = WTAB ? START : 0; }
  if (!WANT) return;
  if (Date.now() - WANT > 15000){ WANT = 0; return; }
  var tab = WTAB === "plans" ? "documents" : WTAB;
  var b = document.querySelector('.side-btn[data-tab="' + tab + '"]'); if (!b || b.classList.contains("ubg-off")) return;
  if (WTAB === "plans"){
    if (!answered()) return;                                                       // wait for this project's plans answer
    if (GUEST && !avail()) return;                                                 // guests: only with shared sheets
  }
  setTimeout(function(){
    if (!WANT) return;
    if (WTAB === "plans"){ docType = "plans"; if (avail()) setMode("sheets"); }
    var sec = document.getElementById("v-" + tab);
    if (sec && sec.hidden) b.click(); else if (WTAB === "plans" && view === "documents") renderDocuments();
    // phones: the type chips fill the first screen, so an old Plans link lands with the switch at the top (no animation)
    if (WTAB === "plans" && innerWidth <= 760) setTimeout(function(){ var m = document.getElementById("ub-pl-mode"); if (m && !m.hidden && m.scrollIntoView) m.scrollIntoView({block:"start"}); }, 120);
  }, 60);
}
// back: the Hub tab the viewer's "← Back to <project>" returns to (plans is the viewer's default)
function viewer(project, sheet, back){ return "/plans/" + encodeURIComponent(project) + "?sheet=" + encodeURIComponent(sheet) + "&from=hub" + (back === "documents" ? "&back=documents" : ""); }
function prepUrl(project, doc, file, open, back){ return "/plans/" + encodeURIComponent(project) + "?prepare=" + encodeURIComponent(file) + "&doc=" + encodeURIComponent(doc) + "&from=hub"
  + (open ? "&open=1" : "") + (back === "documents" ? "&back=documents" : ""); }
function rememberProject(){ try { localStorage.setItem("ubp-project", st.pid); } catch(e){} }
function sheetCard(d, s){
  var li = mk("li"), b = mk("button", "ub-pl-sheet"); b.type = "button"; b.setAttribute("data-sheet", s.id);
  var label = s.sheetNo ? String(s.sheetNo) : L("page", {n:s.page}, "p. {n}");
  b.setAttribute("aria-label", label + (s.title ? " " + s.title : ""));
  if (s.thumb && FILE.test(String(s.thumb))){
    var im = document.createElement("img"); im.className = "ub-pl-pic"; im.alt = ""; im.loading = "lazy"; im.decoding = "async";
    im.src = "/_blob/" + s.thumb + "?p=" + encodeURIComponent(d.project); b.appendChild(im);
  } else b.appendChild(mk("span", "ub-pl-pic none"));
  b.appendChild(mk("span", "ub-pl-no", label));
  if (s.title) b.appendChild(mk("span", "ub-pl-tt", s.title));
  b.addEventListener("click", function(){ rememberProject(); location.assign(viewer(d.project, s.id, "plans")); });
  li.appendChild(b); return li;
}
function setBlock(d, set, sheets){
  var box = mk("section", "ub-pl-set"), head = mk("div", "ub-pl-sethead");
  head.appendChild(mk("h3", null, set.title || L("untitled", null, "Plan set")));
  head.appendChild(mk("span", "ub-pl-pill" + (set.current ? "" : " old"), set.current ? L("current", null, "Current") : L("older", null, "Older revision")));
  var meta = [set.rev ? (/^rev\\b/i.test(set.rev) ? set.rev : L("rev", {rev:set.rev}, "Rev {rev}")) : "", set.date || "", L("nSheets", {n:sheets.length}, "{n} sheets")].filter(Boolean);
  head.appendChild(mk("span", "ub-pl-meta", meta.join(" · ")));
  // the set itself opens its first sheet (owner 2026-12-10: no extra steps); not prepared yet → prepared first, then opened
  var firstPdf = Array.isArray(set.pdfs) ? set.pdfs.filter(function(f){ return f && FILE.test(String(f.id)); })[0] : null;
  if (sheets.length || (!GUEST && d.staff && firstPdf)){
    var open = mk("button", "btn primary ub-pl-go", LV("go", "View & mark up")); open.type = "button"; open.setAttribute("data-ub-pv-set", set.doc);
    open.addEventListener("click", function(){ rememberProject();
      var first = sheets.slice().sort(function(a, b){ return (a.page || 0) - (b.page || 0); })[0];
      location.assign(first ? viewer(d.project, first.id, "plans") : prepUrl(d.project, set.doc, firstPdf.id, true, "plans")); });
    head.appendChild(open);
  }
  box.appendChild(head);
  if (sheets.length){ var ul = mk("ul", "ub-pl-grid"); sheets.forEach(function(s){ ul.appendChild(sheetCard(d, s)); }); box.appendChild(ul); }
  var pdfs = Array.isArray(set.pdfs) ? set.pdfs.filter(function(f){ return f && FILE.test(String(f.id)); }) : [];
  if (!GUEST && d.staff && pdfs.length){
    var done = {}; sheets.forEach(function(s){ done[s.file] = 1; });
    pdfs.filter(function(f){ return !done[f.id]; }).forEach(function(f){
      var p = mk("div", "ub-pl-prep"); p.appendChild(mk("span", null, L("notPrepared", {name:f.name}, "{name}: sheets not prepared yet")));
      var go = mk("button", "btn", L("prepare", null, "Prepare sheets")); go.type = "button";
      go.addEventListener("click", function(){ rememberProject(); location.assign(prepUrl(d.project, set.doc, f.id, true, "plans")); });
      p.appendChild(go); box.appendChild(p);
    });
  }
  return box;
}
function draw(){
  var sec = document.getElementById("v-plans"), pid = st.pid; if (!sec || sec.hidden || !pid) return;
  var key = JSON.stringify([pid, st.err, st.data]); if (key === st.drawn) return; st.drawn = key;
  var d = st.data, frag = document.createDocumentFragment();
  var bar = mk("div", "toolbar"), g = mk("div", "grow");
  g.appendChild(mk("span", "muted", GUEST ? L("introGuest", null, "The plan sheets shared with you. Tap a sheet to open it, zoom, mark it up or ask a question.")
    : L("intro", null, "Every plan sheet of this project. Tap a sheet to open it, zoom, mark it up or make an RFI.")));
  bar.appendChild(g);
  if (d && !GUEST && d.project){
    var acts = mk("div", "ub-pl-acts");
    if (d.canTakeoff){
      var tk = mk("a", "btn", L("takeoff", null, "Start takeoff"));
      var cur = (d.sets || []).filter(function(s){ return s.current && Array.isArray(s.pdfs) && s.pdfs.length && s.type !== "spec"; })[0];
      tk.href = "/hub/estimate?view=takeoff&project=" + encodeURIComponent(pid) + (cur ? "&plan=" + encodeURIComponent(cur.doc) : "");
      acts.appendChild(tk);
    }
    if (d.canUpload){ var up = mk("button", "btn primary", L("upload", null, "Upload plans")); up.type = "button"; up.addEventListener("click", function(){ uploadDialog(d); }); acts.appendChild(up); }
    bar.appendChild(acts);
  }
  frag.appendChild(bar);
  if (st.err && !d){ var p = mk("div", "panel"); p.appendChild(mk("p", "ub-pl-msg", L("error", null, "Couldn't load the plans.")));
    var rb = mk("button", "btn", L("retry", null, "Try again")); rb.type = "button"; rb.addEventListener("click", function(){ st.err = false; st.drawn = ""; load(pid, true); draw(); }); p.appendChild(rb); frag.appendChild(p); }
  else if (!d){ var lp = mk("div", "panel"); lp.appendChild(mk("p", "ub-pl-msg", L("loading", null, "Loading plans…"))); frag.appendChild(lp); }
  else if (!d.project){ var np = mk("div", "empty panel"); np.appendChild(mk("h3", null, L("noProjectH", null, "Plans aren't set up for this project yet"))); np.appendChild(mk("p", null, d.notice || L("noProjectP", null, "Ask the office to open this project once; after that it works for everyone."))); frag.appendChild(np); }
  else if (!(d.sets || []).length){ var e = mk("div", "empty panel"); e.appendChild(mk("h3", null, L("emptyH", null, "No plans yet")));
    e.appendChild(mk("p", null, GUEST ? L("emptyGuest", null, "When the team shares plan sheets with you, they show here.") : L("emptyP", null, "Upload the plan set PDF. Its sheets are prepared automatically for phones."))); frag.appendChild(e); }
  else {
    var by = {}; (d.sheets || []).forEach(function(s){ (by[s.doc] = by[s.doc] || []).push(s); });
    var list = mk("div", "ub-pl-list"), cur2 = d.sets.filter(function(s){ return s.current; }), old = d.sets.filter(function(s){ return !s.current; });
    cur2.forEach(function(s){ list.appendChild(setBlock(d, s, by[s.doc] || [])); });
    if (old.length){
      var det = mk("details", "ub-pl-old"); det.appendChild(mk("summary", null, L("olderN", {n:old.length}, "Older revisions ({n})")));
      old.forEach(function(s){ det.appendChild(setBlock(d, s, by[s.doc] || [])); });
      if (!cur2.length) det.open = true;
      list.appendChild(det);
    }
    frag.appendChild(list);
  }
  while (sec.firstChild) sec.removeChild(sec.firstChild);
  sec.appendChild(frag);
}
// ---- Upload plans (staff): the PDF → the project's Plans & Documents → sheets prepared by the viewer ----
function uploadDialog(d){
  var pid = st.pid, ov = mk("div", "ub-pl-dlg"), box = mk("form", "ub-pl-box"); ov.setAttribute("role", "dialog"); ov.setAttribute("aria-modal", "true");
  box.appendChild(mk("h3", null, L("upTitle", null, "Upload plans")));
  box.appendChild(mk("p", "ub-pl-hint", L("upHint", null, "A PDF of the plan set. It is saved in this project's Plans & Documents, then each sheet is prepared for phones.")));
  function field(lbl, input){ var l = mk("label"); l.appendChild(mk("span", null, lbl)); l.appendChild(input); box.appendChild(l); return input; }
  var file = document.createElement("input"); file.type = "file"; file.accept = "application/pdf,.pdf"; file.required = true; field(L("upFile", null, "Plan set PDF"), file);
  var title = document.createElement("input"); title.className = "input"; title.maxLength = 160; title.required = true; title.value = L("upDefault", null, "Plan set"); field(L("upName", null, "Name"), title);
  var rev = document.createElement("input"); rev.className = "input mono"; rev.maxLength = 20; rev.placeholder = "A, B, 2…"; field(L("upRev", null, "Revision"), rev);
  var curSets = (d.sets || []).filter(function(s){ return s.current && s.type === "plans"; });
  var rep = null;
  if (curSets.length){ var cl = mk("label", "ub-pl-chk"); rep = document.createElement("input"); rep.type = "checkbox"; rep.checked = true; cl.appendChild(rep);
    cl.appendChild(mk("span", null, L("upReplace", {n:curSets.length}, "This replaces the current set (the older one moves to Older revisions; nothing is deleted)"))); box.appendChild(cl); }
  var barW = mk("div", "ub-pl-bar"), fill = mk("i"); barW.appendChild(fill); barW.hidden = true; box.appendChild(barW);
  var stat = mk("p", "ub-pl-hint"); stat.setAttribute("role", "status"); box.appendChild(stat);
  var err = mk("p", "ub-pl-err"); err.setAttribute("role", "alert"); err.hidden = true; box.appendChild(err);
  var row = mk("div", "ub-pl-row"), cancel = mk("button", "btn ghost", L("cancel", null, "Cancel")), go = mk("button", "btn primary", L("upGo", null, "Upload"));
  cancel.type = "button"; go.type = "submit"; row.appendChild(cancel); row.appendChild(go); box.appendChild(row);
  ov.appendChild(box); document.body.appendChild(ov); file.focus();
  var busy = false;
  function close(){ if (!busy && ov.parentNode) ov.parentNode.removeChild(ov); }
  cancel.addEventListener("click", close);
  ov.addEventListener("click", function(e){ if (e.target === ov) close(); });
  ov.addEventListener("keydown", function(e){ if (e.key === "Escape") close(); });
  function bad(m){ err.textContent = m; err.hidden = false; busy = false; go.disabled = false; cancel.disabled = false; }
  box.addEventListener("submit", function(e){
    e.preventDefault(); if (busy) return; err.hidden = true;
    var f = file.files && file.files[0], name = title.value.trim();
    if (!f || !(f.type === "application/pdf" || /\\.pdf$/i.test(f.name))) return bad(L("upNeedPdf", null, "Pick the plan set as a PDF."));
    if (!name) return bad(L("upNeedName", null, "Give the plan set a name."));
    busy = true; go.disabled = true; cancel.disabled = true; barW.hidden = false; stat.textContent = L("upSending", {pct:0}, "Uploading… {pct}%");
    Promise.all([window.claude.use("assets"), window.claude.use("db")]).then(function(x){
      var assets = x[0], db = x[1];
      return assets.upload(f, {money:false, onProgress:function(p){ var pct = Math.round(p * 100); fill.style.width = pct + "%"; stat.textContent = L("upSending", {pct:pct}, "Uploading… {pct}%"); }})
        .then(function(a){
          fill.style.width = "100%"; stat.textContent = L("upSaving", null, "Saving to Plans & Documents…");
          var now = new Date().toISOString(), today = now.slice(0, 10);
          var rec = {title:name, type:"plans", discipline:"Architectural", status:"current", date:today, rev:rev.value.trim(), from:"", coNumber:"", coAmount:0,
            category:"", estimateId:"", notes:"", attachments:[{id:a.id, url:a.url, name:a.name, contentType:a.contentType, sizeBytes:a.sizeBytes}], createdAt:now, updatedAt:now};
          return db.collection("projects/" + pid + "/documents").add(rec).then(function(ref){
            var olds = rep && rep.checked ? curSets : [];
            return Promise.all(olds.map(function(s){ return db.collection("projects/" + pid + "/documents").doc(s.doc).update({status:"superseded", updatedAt:now}).catch(function(){}); }))
              .then(function(){ return landed(pid, ref.id, olds.map(function(s){ return s.doc; })); })
              .then(function(){ return {doc:ref.id, file:a.id}; });
          });
        });
    }).then(function(r){
      busy = false; stat.textContent = L("upPreparing", null, "Saved. Preparing the sheets…");
      rememberProject(); location.assign(prepUrl(d.project, r.doc, r.file));
    }).catch(function(x){ bad((x && x.message) || L("upFail", null, "The upload didn't work. Try again.")); });
  });
}
/* The Hub's saves land in the background (the page shows them at once). The viewer reads the database, so wait until
   the new set is there (and the replaced ones are no longer current) before going to it: about 20 s at most. */
function landed(pid, doc, olds){
  var t0 = Date.now();
  return new Promise(function(ok, fail){
    (function look(){
      fetch(q(pid), {credentials:"same-origin", cache:"no-store"}).then(function(r){ return r.json(); }).then(function(j){
        var sets = (j && j.sets) || [], has = sets.some(function(s){ return s.doc === doc; });
        var gone = olds.every(function(o){ return !sets.some(function(s){ return s.doc === o && s.current; }); });
        if (has && gone) return ok();
        if (Date.now() - t0 > 20000) return fail(new Error(L("upSlow", null, "Saved, but it's taking a while to show up. Open Plans again in a minute.")));
        setTimeout(look, 500);
      }).catch(function(){ if (Date.now() - t0 > 20000) fail(); else setTimeout(look, 1000); });
    })();
  });
}
// ---- Plans & Documents: "View & mark up" on plan / spec PDFs, inside the project (owner 2026-12-10) ----
var PV_TYPES = {plans:1, spec:1};
function attId(a){ if (!a) return ""; var id = String(a.id || ""); if (FILE.test(id)) return id; var m = /^\\/_blob\\/([0-9a-f]{32})$/.exec(String(a.url || "")); return m ? m[1] : ""; }
function isPdf(a){ return !!a && (a.contentType === "application/pdf" || /\\.pdf$/i.test(String(a.name || ""))) && !!attId(a); }
function hasSheets(doc){ return !!(st.data && (st.data.sheets || []).some(function(s){ return s.doc === doc; })); }
// a document that opens in the viewer: plans / spec with a PDF (staff can prepare it); guests only once it has sheets
window.__ubPvIs = function(d){
  if (!d || !PV_TYPES[d.type] || !Array.isArray(d.attachments) || !d.attachments.some(isPdf)) return false;
  return GUEST ? hasSheets(d.id) : true;
};
window.__ubPvPdf = function(d, a){ return window.__ubPvIs(d) && isPdf(a); };
function say(m){ var h = H(); if (h.toast) h.toast(m); }
var going = false;
// doc (and the PDF tapped, if any) → its first sheet in the viewer; not prepared yet → prepared first, then opened
function goDoc(doc, file){
  var pid = st.pid || H().pid, url = pid && q(pid); if (!url || going) return;
  going = true; say(LV("opening", "Opening the plans…"));
  fetch(url, {credentials:"same-origin", cache:"no-store"}).then(function(r){ return r.json(); }).then(function(j){
    going = false;
    if (!j || j.off || j.denied || !Array.isArray(j.sheets)) return say(LV("fail", "Couldn't open the plans. Check your connection and try again."));
    if (st.pid === pid){ st.data = j; st.at = Date.now(); }
    if (!j.project) return say(j.notice || LV("noProject", "Plans aren't set up for this project yet. Ask the office to open this project once."));
    var mine = j.sheets.filter(function(s){ return s.doc === doc; }), pick = file ? mine.filter(function(s){ return s.file === file; }) : [];
    var list = (pick.length ? pick : mine).slice().sort(function(a, b){ return (a.page || 0) - (b.page || 0); });
    rememberProject();
    if (list.length && (!file || pick.length)) return location.assign(viewer(j.project, list[0].id, "documents"));
    var set = (j.sets || []).filter(function(s){ return s.doc === doc; })[0], pdfs = set && Array.isArray(set.pdfs) ? set.pdfs : [];
    var f = pdfs.filter(function(x){ return x && x.id === file; })[0] || (list.length ? null : pdfs[0]);
    if (list.length && !f) return location.assign(viewer(j.project, list[0].id, "documents"));
    if (!GUEST && j.staff && f && FILE.test(String(f.id))) return location.assign(prepUrl(j.project, doc, f.id, true, "documents"));
    say(LV("notReady", "The sheets for this set aren't ready yet. Ask the office to prepare them."));
  }).catch(function(){ going = false; say(LV("fail", "Couldn't open the plans. Check your connection and try again.")); });
}
// one listener, before the Hub's own (a row tap opens the form; a file link opened a new browser tab)
document.addEventListener("click", function(e){
  var t = e.target && e.target.closest && e.target.closest("[data-ub-pv],[data-ub-pv-file]"); if (!t) return;
  e.preventDefault(); e.stopImmediatePropagation();
  goDoc(t.getAttribute("data-ub-pv") || t.getAttribute("data-ub-pv-doc"), t.getAttribute("data-ub-pv-file") || "");
}, true);
// the document form: "View & mark up" at the top, and its PDF links open the viewer in this tab (+ a small Download)
window.__ubPvModal = function(d){
  if (!window.__ubPvIs(d)) return;
  var body = document.querySelector("#modal .m-body"); if (!body || body.querySelector(".ub-pv-top")) return;
  var top = mk("div", "ub-pv-top"), go = mk("button", "btn btn-primary ub-pv-go", LV("go", "View & mark up"));
  go.type = "button"; go.setAttribute("data-ub-pv", d.id);
  top.appendChild(go); top.appendChild(mk("span", null, LV("modalHint", "Opens the sheets inside this project: zoom, mark up, then ask an RFI or send it as a message.")));
  body.insertBefore(top, body.firstChild);
  var slots = document.getElementById("x-slots"); if (!slots) return;
  function fix(){
    Array.prototype.forEach.call(slots.querySelectorAll(".file"), function(row){
      if (row.getAttribute("data-ub-pv-done")) return;
      var a0 = row.querySelector("a[href], a[data-save]"); if (!a0) return;
      var m = /\\/_blob\\/([0-9a-f]{32})/.exec(a0.getAttribute("href") + " " + (a0.getAttribute("data-save") || ""));
      var att = m && (d.attachments || []).filter(function(a){ return attId(a) === m[1]; })[0];
      row.setAttribute("data-ub-pv-done", "1");
      if (!att || !isPdf(att)) return;
      var id = attId(att);
      Array.prototype.forEach.call(row.querySelectorAll("a"), function(a){
        a.removeAttribute("target"); a.setAttribute("data-ub-pv-file", id); a.setAttribute("data-ub-pv-doc", d.id);
        if (a.classList.contains("ubn-open")) a.textContent = LV("open", "Open");
      });
      if (!row.querySelector(".ub-pv-dl")){
        var dl = mk("a", "ub-pv-dl", LV("download", "Download")); dl.href = "/_blob/" + id; dl.setAttribute("download", String(att.name || "plans.pdf"));
        var rm = row.querySelector("[data-rm]"); row.insertBefore(dl, rm || null);
      }
    });
  }
  fix();
  var mo = new MutationObserver(function(){ if (!slots.isConnected){ mo.disconnect(); return; } fix(); });
  mo.observe(slots, {childList:true, subtree:true});
};
// ---- List / Sheets inside Plans & Documents (owner 2026-12-11: one menu item) ----
function seg(box){
  if (!box.firstChild){
    var g = mk("div", "ub-pl-seg"); g.setAttribute("role", "group"); g.setAttribute("aria-label", L("viewAria", null, "Show plans as"));
    [["list", L("viewList", null, "List")], ["sheets", L("viewSheets", null, "Sheets")]].forEach(function(x){
      var b = mk("button", null, x[1]); b.type = "button"; b.setAttribute("data-mode", x[0]);
      b.addEventListener("click", function(){ if (MODE === x[0]) return; setMode(x[0], true); sync(); });
      g.appendChild(b);
    });
    box.appendChild(g);
  }
  Array.prototype.forEach.call(box.querySelectorAll(".ub-pl-seg button"), function(b){ b.setAttribute("aria-pressed", String(b.getAttribute("data-mode") === MODE)); });
}
// called at the top of Plans & Documents' own drawing (and when the plans answer): switch, pane and the address
function sync(){
  var sec = document.getElementById("v-documents"), box = document.getElementById("ub-pl-mode"), pane = document.getElementById("v-plans");
  if (!sec || !box || !pane) return;
  var p = H().pid, here = view === "documents" && !!p && p !== H().COMPANY;
  if (here && st.pid !== p) load(p, false);
  var on = here && docType === "plans" && avail(), sheets = on && MODE === "sheets";
  box.hidden = !on; if (on) seg(box);
  sec.classList.toggle("ub-pl-sheets", sheets);
  var was = !pane.hidden; pane.hidden = !sheets;
  if (sheets){ if (!was) load(p, true); draw(); }
  // the address follows what is shown, so a reload or a copied link comes back to Sheets (#plans) or the list
  if (WANT === null){ WTAB = hashTab(); WANT = WTAB ? START : 0; }   // read a link's #plans before rewriting the address
  if (WANT && WTAB && arrived()) WANT = 0;
  if (here && !WANT){ var want = sheets ? "#plans" : "#documents";
    if ((location.hash === "#plans" || location.hash === "#documents") && location.hash !== want){ try { history.replaceState(null, "", want); } catch(e){} } }
}
window.__ubPlansDocs = sync;
// the Hub's setView("plans") (old links, All Projects rows): Plans & Documents › Plans & Drawings › Sheets
// (at the page's start setView("plans") rewrites the address to #documents before anything here reads it: keep the wish)
window.__ubPlansSheets = function(){ docType = "plans"; setMode("sheets"); if (WANT === null){ WTAB = "plans"; WANT = START; } };
window.__ubPlans = function(pid, v){
  if (!pid || pid === H().COMPANY) return;
  load(pid, false);
  if (WANT && WTAB && arrived()) WANT = 0;
  else honourHash();
};
window.__ubPlansKick = function(){ try { window.__ubPlans(H().pid, null); } catch(e){} };
})();
`;

type Fix = { name: string; find: string; replace: string };
const RENDER = "function render(){\n  try { topSync(); } catch(e){}";
// No tab of its own (owner 2026-12-11): the Sheets pane and the List / Sheets switch live inside Plans & Documents.
export const PLANS_FIXES: Fix[] = [
  { name: "plans-style", find: '<section id="v-photos" class="stack" hidden></section>', replace: `${STYLE}<section id="v-photos" class="stack" hidden></section>` },
  {
    name: "plans-mode-box",
    find: '<div class="chips" id="doc-chips" role="group" aria-label="Filter by document type" data-l-aria="hub.m.doc.filterAria"></div>',
    replace: '<div class="chips" id="doc-chips" role="group" aria-label="Filter by document type" data-l-aria="hub.m.doc.filterAria"></div><div id="ub-pl-mode" hidden></div>',
  },
  { name: "plans-pane", find: '<div id="doc-body"></div>', replace: '<div id="doc-body"></div><div id="v-plans" class="stack" hidden></div>' },
  { name: "plans-docs-hook", find: 'function renderDocuments(){\n  fillSelect(', replace: 'function renderDocuments(){\n  try { if (window.__ubPlansDocs) window.__ubPlansDocs(); } catch(e){}\n  fillSelect(' },
  // the old Plans tab's address (/hub#plans, setView("plans") from All Projects) opens Plans & Documents › Sheets
  { name: "plans-setview", find: 'function setView(v){\n  if (!TABS.includes(v)) v = "overview";', replace: 'function setView(v){\n  if (v === "plans"){ v = "documents"; try { if (window.__ubPlansSheets) window.__ubPlansSheets(); } catch(e){} }\n  if (!TABS.includes(v)) v = "overview";' },
  { name: "plans-start-hash", find: 'setView(TABS.includes(h) ? h : "overview");', replace: 'setView(TABS.includes(h) || h === "plans" ? h : "overview");' },
  { name: "plans-render-hook", find: RENDER, replace: RENDER + "\n  try { if (window.__ubPlans) window.__ubPlans(pid, view); } catch(e){}" },
  { name: "plans-script", find: "/* ---------- change orders ---------- */", replace: SCRIPT + "\n/* ---------- change orders ---------- */" },
];

// Plans & Documents (owner 2026-12-10): "View & mark up" on a plan / spec PDF's row (before its file links, which become
// "Download" for those PDFs: no new browser tab) and at the top of its form. Optional one by one: a fix whose text moved
// leaves that spot as it was. The tests: scripts/rehearsal/plans.cjs (the owner's path).
export const DOC_VIEW_FIXES: Fix[] = [
  {
    name: "pv-doc-row-button",
    find: '<td style="white-space:nowrap">${fs.length ? `<div style="display:flex;flex-direction:column;gap:4px;align-items:flex-start">',
    replace: '<td style="white-space:nowrap">${window.__ubPvIs && window.__ubPvIs(d) ? `<button class="btn btn-sm btn-primary ub-pv-go" type="button" data-ub-pv="${esc(d.id)}">${LB("hub.pv.go")}</button>` : ""}${fs.length ? `<div style="display:flex;flex-direction:column;gap:4px;align-items:flex-start">',
  },
  {
    name: "pv-doc-row-download",
    find: '${a.url ? `<a href="${safeUrl(a.url)}" target="_blank" rel="noopener" style="color:var(--accent)">${LB("hub.m.openLink")}</a>`',
    replace: '${a.url ? (window.__ubPvPdf && window.__ubPvPdf(d, a) ? `<a class="ub-pv-dl" href="${safeUrl(a.url)}" download="${esc(a.name || "plans.pdf")}">${LB("hub.pv.download")}</a>` : `<a href="${safeUrl(a.url)}" target="_blank" rel="noopener" style="color:var(--accent)">${LB("hub.m.openLink")}</a>`)',
  },
  {
    name: "pv-doc-form",
    find: 'slotWidget($("#x-slots"), d, [["file",LB("hub.m.doc.slot")]], uploaded, removed);',
    replace: 'slotWidget($("#x-slots"), d, [["file",LB("hub.m.doc.slot")]], uploaded, removed); try { if (window.__ubPvModal) window.__ubPvModal(d); } catch(e){}',
  },
];

// All fixes or none: if any text moved, the Hub loads exactly as before (Plans & Documents without Sheets).
export function withPlans(html: string): string {
  let out = html;
  for (const f of PLANS_FIXES) {
    if (out.split(f.find).length - 1 !== 1) return html;
    out = out.replace(f.find, () => f.replace);
  }
  for (const f of DOC_VIEW_FIXES) if (out.split(f.find).length - 1 === 1) out = out.replace(f.find, () => f.replace);
  return out;
}
