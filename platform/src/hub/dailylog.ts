// Daily Log and client Updates in the Project Hub (owner OK 2026-12-09, "yes, build all of it"; plan
// docs/plans/daily-logs.md; migration 0042; DATA-MAP §8ag).
//  - Staff: a "Daily Log" tab per project, in the Field group. One log per job per day. The foreman's phone flow is
//    one screen, pre-filled: crew from the time clock (names and work; hours only for owner / admin / office), the
//    day's inspections and deliveries from the calendar, the day's site photos, the weather; type what was done, tap
//    Send. The office signs off (then the log is locked; later changes are dated notes), sees every day (Missing days
//    in red), exports a date range as a PDF (made in the browser with pdf-lib), writes client updates ("Draft it for
//    me" = the assistant, marked "AI draft" until published), publishes and withdraws them.
//  - Unsent work stays on the phone (localStorage "ubh-dl:<project>:<day>", removed on send and on sign-out) with a
//    "Not sent yet" banner, so no signal on site loses nothing. Speed step 2 (owner OK 2026-12-11,
//    docs/plans/offline-and-local-copy.md): when signal returns it is saved on its own (and submitted if Send was
//    pressed), with the version it was based on; if the log changed meanwhile nothing is overwritten: the banner asks
//    "Keep mine" or "Take theirs".
//  - Portals: an "Updates" screen for clients / architects whose portal has it on: published updates only.
// Before 0042 runs the API answers {off:true} and the tab stays hidden (and so does the portal screen).
// Added to the Hub page like the other tabs: each fix names the exact text it expects once; if the page changed, the
// Hub loads without this feature (withDailyLog returns the page unchanged) rather than break.
// No HTML from strings in the browser: everything is built with createElement / textContent (security scan check 11).
// Motion (docs/design/MOTION.md): colour changes on press / hover only, with the motion tokens (fallbacks = their values).
import { PDF_LIB_SRI, PDF_LIB_URL } from "./drawdraft";
import { JOURNAL_CORE, JOURNAL_STYLE } from "./journal";

const STYLE = `<style>${JOURNAL_STYLE}
.side-btn.ub-dl-off{display:none!important}
#v-dailylog,#v-updates{color:#fff}
#v-dailylog .ub-dl-box,#v-updates .ub-dl-box{background:rgba(20,19,22,.96);border:1px solid rgba(255,255,255,.14);border-radius:10px;padding:14px 16px;display:flex;flex-direction:column;gap:10px;min-width:0}
#v-dailylog .ub-dl-box h3,#v-updates .ub-dl-box h3{margin:0;font-size:15px;font-weight:700;display:flex;align-items:center;gap:8px;flex-wrap:wrap}
#v-dailylog .ub-dl-box h3 small{font-weight:500;color:rgba(255,255,255,.75);font-size:12.5px}
#v-dailylog .ub-dl-stack,#v-updates .ub-dl-stack{display:flex;flex-direction:column;gap:12px}
#v-dailylog .ub-dl-bar{display:flex;flex-wrap:wrap;align-items:center;gap:8px}
#v-dailylog .ub-dl-bar .grow{flex:1 1 auto;min-width:160px}
#v-dailylog .ub-dl-day{display:flex;align-items:center;gap:6px}
#v-dailylog .ub-dl-day input{width:auto;min-height:44px}
#v-dailylog .ub-dl-allseg{align-self:flex-start;width:fit-content}
#v-dailylog .ub-dl-seg,#v-updates .ub-dl-seg{display:inline-flex;border:1px solid rgba(255,255,255,.2);border-radius:999px;overflow:hidden}
#v-dailylog .ub-dl-seg button{background:transparent;color:#fff;border:0;padding:8px 14px;min-height:40px;font:inherit;cursor:pointer;
  transition:background-color var(--dur-press,120ms) var(--ease-out,cubic-bezier(0.23,1,0.32,1))}
#v-dailylog .ub-dl-seg button[aria-pressed="true"]{background:#2d6cdf}
#v-dailylog .ub-dl-seg{max-width:100%;overflow-x:auto}#v-dailylog .ub-dl-seg button{white-space:nowrap;min-height:44px}
.ub-dl-chip{display:inline-flex;align-items:center;font-size:11.5px;font-weight:700;padding:3px 10px;border-radius:999px;background:#2a2930;color:#fff;white-space:nowrap;align-self:flex-start;width:max-content}
.ub-dl-chip.draft{background:#3a3320;color:#ffd77a}.ub-dl-chip.submitted{background:#1d2c47;color:#9cc3ff}
.ub-dl-chip.signed_off,.ub-dl-chip.published{background:#15301F;color:#9be3b8}.ub-dl-chip.missing{background:#4a1717;color:#ffb3b3}
.ub-dl-chip.withdrawn{background:#2a2930;color:rgba(255,255,255,.7)}.ub-dl-chip.ai{background:#33244d;color:#d7b8ff;align-self:flex-start;width:max-content}
#v-dailylog .ub-dl-banner,#v-updates .ub-dl-banner{background:#3a3320;color:#ffe6a6;border-radius:8px;padding:10px 12px;font-size:13.5px}
#v-dailylog .ub-dl-banner.bad,#v-updates .ub-dl-banner.bad{background:#4a1717;color:#ffd0d0}
#v-dailylog .ub-dl-row{display:flex;flex-wrap:wrap;align-items:center;gap:8px;padding:8px 0;border-top:1px solid rgba(255,255,255,.08)}
#v-dailylog .ub-dl-row:first-of-type{border-top:0}
#v-dailylog .ub-dl-row .nm{font-weight:600;flex:1 1 140px;min-width:0;overflow-wrap:anywhere}
#v-dailylog .ub-dl-row .mut,#v-dailylog .mut,#v-updates .mut{color:rgba(255,255,255,.75);font-size:12.5px}
#v-dailylog .ub-dl-row input[type=checkbox]{width:22px;height:22px;accent-color:#5ee69a;flex:none}
#v-dailylog .ub-dl-row .input{flex:1 1 120px;min-height:40px}
#v-dailylog .ub-dl-row .input.n{flex:0 0 74px}
#v-dailylog .ub-dl-tag{font-size:11.5px;padding:2px 8px;border-radius:999px;background:#2a2930;color:rgba(255,255,255,.85)}
#v-dailylog .input,#v-dailylog select.input,#v-dailylog textarea.input,#v-updates .input{background:#141316;color:#fff;border:1px solid rgba(255,255,255,.22);border-radius:8px;padding:9px 11px;font:inherit;font-size:15px;width:100%;min-width:0}
#v-dailylog textarea.input,#v-updates textarea.input{min-height:110px;resize:vertical}
#v-dailylog label.ub-dl-check{display:flex;align-items:center;gap:10px;min-height:44px;cursor:pointer}
#v-dailylog label.ub-dl-check input{width:22px;height:22px;accent-color:#5ee69a}
#v-dailylog .ub-dl-photos,#v-updates .ub-dl-photos{display:grid;grid-template-columns:repeat(auto-fill,minmax(96px,1fr));gap:8px}
#v-dailylog .ub-dl-photos>p,#v-updates .ub-dl-photos>p{grid-column:1/-1;margin:0}
#v-dailylog .ub-dl-box>.btn{align-self:flex-start;width:auto}
.ub-dl-ph{position:relative;border-radius:8px;overflow:hidden;border:2px solid transparent;background:#000;aspect-ratio:1/1;padding:0;cursor:pointer;
  transition:border-color var(--dur-press,120ms) var(--ease-out,cubic-bezier(0.23,1,0.32,1))}
.ub-dl-ph img{width:100%;height:100%;object-fit:cover;display:block;opacity:.45}
.ub-dl-ph[aria-pressed="true"]{border-color:#5ee69a}.ub-dl-ph[aria-pressed="true"] img{opacity:1}
.ub-dl-star{position:absolute;top:4px;right:4px;width:32px;height:32px;border-radius:999px;border:0;background:rgba(0,0,0,.7);color:#fff;font-size:16px;cursor:pointer}
.ub-dl-star[aria-pressed="true"]{background:#ffd77a;color:#2b2000}
#v-dailylog .ub-dl-actions,#v-updates .ub-dl-actions{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
#v-dailylog .ub-dl-actions .btn,#v-updates .ub-dl-actions .btn{min-height:44px}
#v-dailylog .ub-dl-send{position:sticky;bottom:0;z-index:3;background:rgba(20,19,22,.97);border-top:1px solid rgba(255,255,255,.14);padding:10px 12px;margin:0 -2px;border-radius:10px}
#v-dailylog .ub-dl-note{white-space:pre-wrap;overflow-wrap:anywhere;padding:8px 0;border-top:1px solid rgba(255,255,255,.08)}
#v-dailylog .ub-dl-ro{white-space:pre-wrap;overflow-wrap:anywhere;margin:0;font-size:15px;line-height:1.45}
#v-dailylog .ub-dl-list{display:flex;flex-direction:column}
#v-dailylog .ub-dl-li{display:flex;flex-wrap:wrap;gap:8px;align-items:center;padding:10px 4px;border-top:1px solid rgba(255,255,255,.08);background:none;border-left:0;border-right:0;border-bottom:0;color:#fff;font:inherit;text-align:left;cursor:pointer;min-height:48px;
  transition:background-color var(--dur-press,120ms) var(--ease-out,cubic-bezier(0.23,1,0.32,1))}
@media (hover:hover) and (pointer:fine){#v-dailylog .ub-dl-li:hover{background:#222127}}
#v-dailylog .ub-dl-allday{margin:6px 0 0;font-size:13px;font-weight:600;color:rgba(255,255,255,.75)}
#v-dailylog .ub-dl-li b{min-width:110px}
#v-updates .ub-up-card h3{font-size:17px}
#v-updates .ub-up-body{white-space:pre-wrap;overflow-wrap:anywhere;margin:0;font-size:15px;line-height:1.5}
#v-updates .ub-dl-photos a{display:block;border-radius:8px;overflow:hidden;aspect-ratio:1/1;background:#000}
#v-updates .ub-dl-photos a img{width:100%;height:100%;object-fit:cover;display:block}
.ub-dl-ni{color:#ffd77a;font-size:12.5px}
@media (max-width:760px){#v-dailylog .ub-dl-box,#v-updates .ub-dl-box{padding:12px}#v-dailylog .ub-dl-li b{min-width:90px}
  /* stay above the phone's bottom menu (src/hub/nav.ts: 64 px bar, 10 px off the edge) */
  #v-dailylog .ub-dl-send{bottom:calc(82px + env(safe-area-inset-bottom,0px))}}
</style>`;

const ICON_LOG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="4" width="14" height="17" rx="2.5"/><path d="M9 2.5v3M15 2.5v3M8.5 10.5h7M8.5 14h7M8.5 17.5h4"/></svg>';
const ICON_UPD = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 5.5h16v11H9l-5 4z"/><path d="M8 9.5h8M8 12.5h5"/></svg>';

// ---- shared browser helpers (both pages) ----
const COMMON = `
var H = function(){ return window.__hubAPI || {}; };
var L = function(k, v){ var key = "hub.dl." + k, s = window.UBL ? window.UBL(key, v) : key; return s === key ? k : String(s); };
var LOC = function(){ return window.UB_LOCALE || "en-US"; };
var FILE = /^[0-9a-f]{32}$/;
function mk(tag, cls, text){ var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = String(text); return e; }
function clear(e){ while (e.firstChild) e.removeChild(e.firstChild); }
function pd(s){ var p = String(s || "").split("-"); return p.length === 3 ? new Date(+p[0], +p[1] - 1, +p[2]) : null; }
function fdate(s, long){ var d = pd(s); if (!d) return String(s || "");
  try { return d.toLocaleDateString(LOC(), long ? {weekday:"short", month:"short", day:"numeric", year:"numeric"} : {month:"short", day:"numeric"}); } catch(e){ return String(s); } }
function iso(d){ var m = d.getMonth() + 1, x = d.getDate(); return d.getFullYear() + "-" + (m < 10 ? "0" : "") + m + "-" + (x < 10 ? "0" : "") + x; }
function addDays(s, n){ var d = pd(s) || new Date(); d.setDate(d.getDate() + n); return iso(d); }
function todayIso(){ try { return new Intl.DateTimeFormat("en-CA", {timeZone:"America/Denver", year:"numeric", month:"2-digit", day:"2-digit"}).format(new Date()); } catch(e){ return iso(new Date()); } }   /* the database's day (private.dl_today) */
function toast(m){ try { H().toast(m); } catch(e){} }
function thumb(id){ var i = mk("img"); i.src = "/_blob/" + id; i.alt = ""; i.loading = "lazy"; i.decoding = "async"; return i; }
function getJ(url){ return fetch(url, {credentials:"same-origin", cache:"no-store"}).then(function(r){ return r.json().catch(function(){ return {}; }).then(function(j){ return {ok:r.ok, status:r.status, j:j || {}}; }); }); }
`;

// ---- staff page ----
const SCRIPT = `
/* ---------- Daily Log + client updates (src/hub/dailylog.ts, 0042) ---------- */
(function(){
"use strict";
${COMMON}
${JOURNAL_CORE}
var API = "/api/hub/dailylog", JAPI = "/api/hub/journal", jOff = false, jn = null;
var st = {pid:null, date:null, data:null, f:null, ver:0, busy:false, off:false, denied:{}, err:"", mode:"day", list:null, listKey:"", all:null, allKey:"", allMissing:false, ups:null, ed:null, probe:{}, local:false, saving:false};
var REASONS = ["weather", "decision", "inspection", "material", "sub", "access", "other"];
var IRES = ["", "passed", "failed", "noshow"], DRES = ["", "arrived", "short", "noshow"];
function tabBtn(){ return document.querySelector('.side-btn[data-tab="dailylog"]'); }
function sec(){ return document.getElementById("v-dailylog"); }
function post(body, url){
  return fetch(url || API, {method:"POST", credentials:"same-origin", headers:{"content-type":"application/json"}, body:JSON.stringify(body)})
    .then(function(r){ return r.json().catch(function(){ return {}; }).then(function(j){ if (!r.ok){ var e = new Error(j.error || "failed"); e.code = j.code || (r.status === 409 ? "conflict" : ""); e.status = r.status; throw e; } return j.data; }); });
}
function errText(e){ if (!e) return L("failed"); if (e.code === "conflict") return L("conflict"); if (e.status && e.status !== 500 && e.message && e.message !== "failed") return e.message; return L("failed"); }
// ---- the Journal (src/hub/journal.ts, 0059): first choice in this tab once the database has it ----
function theJournal(){
  return jn || (jn = journal({staff:true,
    load:function(pid, from, to, cb){ getJ(JAPI + "?project=" + encodeURIComponent(pid) + "&from=" + from + "&to=" + to).then(function(x){
      if (x.j.off) return cb("off"); if (x.j.denied) return cb(L("notOnJob")); if (!x.ok || !x.j.data) return cb(x.j.error && x.status === 400 ? x.j.error : L("failed")); cb(null, x.j.data); }).catch(function(){ cb(L("offline")); }); },
    off:function(){ jOff = true; if (st.mode === "journal"){ st.mode = "day"; draw(true); } },
    post:function(b){ return post(b, JAPI); },
    team:function(pid, day, cb){ getJ(API + "?project=" + encodeURIComponent(pid) + "&date=" + day).then(function(x){ cb(x.ok && x.j.data || null); }).catch(function(){ cb(null); }); },
    log:function(day){ st.mode = "day"; go(day); window.scrollTo({top:0, behavior:"instant"}); }}));
}
// ---- local copy of unsent work (this phone only) ----
function lkey(){ return "ubh-dl:" + st.pid + ":" + st.date; }
function keepLocal(){ try { localStorage.setItem(lkey(), JSON.stringify({v:st.ver, f:st.f, at:Date.now(), send:!!st.wantSend})); st.local = true; } catch(e){} }
function dropLocal(){ try { localStorage.removeItem(lkey()); } catch(e){} st.local = false; }
function readLocal(){ try { var x = JSON.parse(localStorage.getItem(lkey()) || "null"); return x && x.f && typeof x.f === "object" ? x : null; } catch(e){ return null; } }
// ---- the form's starting values ----
function startForm(d){
  var l = d.log, f;
  if (l) f = {work:l.work || "", phase:l.phase || "", subs:(l.subs || []).slice(), events:(l.events || []).slice(), visitors:(l.visitors || []).slice(),
    issue:l.issue || {any:false}, weatherNote:l.weatherNote || "", weatherAffected:!!l.weatherAffected, crewOff:(l.crewOff || []).slice(),
    crewTyped:(l.crewTyped || []).slice(), photos:(l.photos || []).slice(), starred:(l.starred || []).slice()};
  else f = {work:"", phase:"", subs:[], events:[], visitors:[], issue:{any:false}, weatherNote:"", weatherAffected:false, crewOff:[], crewTyped:[],
    photos:(d.dayPhotos || []).slice(0, 60).map(function(p){ return p.id; }), starred:[]};
  // the day's calendar inspections and deliveries are listed once each (the result is picked on the log)
  (d.calendar || []).forEach(function(c){ if (!f.events.some(function(e){ return e.id === c.id; })) f.events.push({id:c.id, kind:c.kind, title:c.title || "", result:""}); });
  // the crew's own notes from the clock start the "work done" text on a new log
  if (!l && !f.work){ var ns = (d.crew || []).map(function(c){ return c.notes; }).filter(Boolean); if (ns.length) f.work = ns.join("\\n"); }
  return f;
}
// ---- loading ----
function setOff(){ st.off = true; var b = tabBtn(); if (b) b.classList.add("ub-dl-off"); }
function show(pid, ok){ if (ok) st.probe[pid] = 1; var b = tabBtn(); if (b && pid === st.pid) b.classList.toggle("ub-dl-off", !ok); }
function load(force){
  var pid = st.pid, date = st.date; if (!pid || st.busy || st.off) return;
  st.busy = true;
  getJ(API + "?project=" + encodeURIComponent(pid) + "&date=" + date).then(function(x){
    st.busy = false; if (st.pid !== pid || st.date !== date) return load();
    if (x.j.off){ setOff(); return; }
    if (x.status === 403 || x.j.denied){ st.denied[pid] = 1; show(pid, false); st.err = L("notOnJob"); draw(true); return; }
    show(pid, true);
    if (!x.ok || !x.j.data){ st.err = x.j.error || L("failed"); draw(); return; }
    st.err = ""; st.data = x.j.data; st.ver = st.data.log ? st.data.log.version : 0;
    var loc = readLocal(), locked = st.data.log && st.data.log.state === "signed_off";
    if (loc && !locked){ st.f = loc.f; st.local = true; st.wantSend = !!loc.send; if (loc.v !== st.ver) st.stale = true; }
    else { if (loc && locked) dropLocal(); st.f = startForm(st.data); st.local = false; st.stale = false; }
    draw();
  }).catch(function(){
    st.busy = false; if (st.pid !== pid) return;
    // no signal: show what this phone kept
    var loc = readLocal(); st.err = L("offline"); if (loc && !st.data){ st.f = loc.f; st.local = true; }
    draw();
  });
}
// ---- saving ----
function payload(){ return payloadOf(st.f); }
function payloadOf(f){ return {work:f.work, phase:f.phase || null, subs:f.subs, events:f.events, visitors:f.visitors, issue:f.issue,
  weatherNote:f.weatherNote || null, weatherAffected:!!f.weatherAffected, crewOff:f.crewOff, crewTyped:f.crewTyped, photos:f.photos, starred:f.starred}; }
function clean(f){
  f.subs = f.subs.filter(function(s){ return String(s.name || "").trim(); }).map(function(s){ var o = {name:String(s.name).trim(), count:Math.max(0, Math.min(200, parseInt(s.count, 10) || 0))}; if (s.note && String(s.note).trim()) o.note = String(s.note).trim(); if (s.ref) o.ref = s.ref; return o; });
  f.visitors = f.visitors.filter(function(v){ return String(v.name || "").trim(); }).map(function(v){ var o = {name:String(v.name).trim()}; if (v.company && String(v.company).trim()) o.company = String(v.company).trim(); if (v.reason && String(v.reason).trim()) o.reason = String(v.reason).trim(); return o; });
  f.events = f.events.filter(function(e){ return String(e.title || "").trim(); }).map(function(e){ var o = {kind:e.kind, title:String(e.title).trim()}; if (e.id) o.id = e.id; if (e.result) o.result = e.result; if (e.note && String(e.note).trim()) o.note = String(e.note).trim(); return o; });
  f.crewTyped = f.crewTyped.filter(function(c){ return String(c.name || "").trim(); }).map(function(c){ return {name:String(c.name).trim()}; });
  if (!f.issue || !f.issue.any) f.issue = {any:false}; else { var i = {any:true, reason:f.issue.reason || "other", costs:!!f.issue.costs}; if (f.issue.note && String(f.issue.note).trim()) i.note = String(f.issue.note).trim(); f.issue = i; }
  return f;
}
function save(then){
  if (st.saving) return Promise.resolve(false);
  st.saving = true; clean(st.f); keepLocal(); paintSend();
  return post({op:"save", project:st.pid, date:st.date, data:payload(), version:st.ver}).then(function(r){
    st.saving = false; st.ver = r.version; st.stale = false; keepLocal();
    if (st.data && !st.data.log) st.data.log = {state:"draft", version:r.version};
    if (st.data && st.data.log) { st.data.log.version = r.version; }
    return then ? then(r) : (dropLocal(), toast(L("saved")), load(true), true);
  }).catch(function(e){
    st.saving = false; paintSend();
    if (e.code === "conflict"){ st.stale = true; toast(L("conflict")); draw(true); return false; }
    if (!e.status){ toast(L("keptOnPhone")); draw(true); return false; }
    toast(errText(e)); return false;
  });
}
function send(){
  st.wantSend = true;
  save(function(r){
    return post({op:"submit", project:st.pid, date:st.date, version:r.version}).then(function(){ st.wantSend = false; dropLocal(); toast(L("sent")); load(true); return true; });
  }).catch(function(e){ toast(errText(e)); });
}
function signOff(){
  var go = function(){ return post({op:"signoff", project:st.pid, date:st.date, version:st.ver}).then(function(r){
    dropLocal(); toast(L("signedOffToast")); if (r && r.costs) st.askCo = true; load(true); }).catch(function(e){ toast(errText(e)); load(true); }); };
  if (!confirm(L("signOffAsk"))) return;
  if (st.local || !st.data.log || st.dirty) save(function(){ return go(); }); else go();
}
function startCo(){
  post({op:"startco", project:st.pid, date:st.date}).then(function(r){ st.askCo = false; toast(L("coStarted", {n:r && r.number ? r.number : ""})); load(true); })
    .catch(function(e){ toast(errText(e)); });
}
function addNote(body, why, b){
  b.disabled = true;
  post({op:"note", project:st.pid, date:st.date, body:body, why:why || null}).then(function(){ toast(L("noteAdded")); load(true); })
    .catch(function(e){ b.disabled = false; toast(errText(e)); });
}
// ---- drawing helpers ----
function changed(){ st.dirty = true; keepLocal(); paintSend(); }
function input(val, ph, on, cls){ var i = mk("input", "input" + (cls ? " " + cls : "")); i.value = val == null ? "" : String(val); if (ph) i.placeholder = ph; i.maxLength = 120;
  i.addEventListener("input", function(){ on(i.value); changed(); }); return i; }
function sel(opts, val, on){ var s = mk("select", "input"); opts.forEach(function(o){ var op = mk("option", null, o[1]); op.value = o[0]; s.appendChild(op); }); s.value = val || ""; s.addEventListener("change", function(){ on(s.value); changed(); }); return s; }
function box(title, extra){ var b = mk("section", "ub-dl-box"), h = mk("h3", null, title); if (extra) h.appendChild(mk("small", null, extra)); b.appendChild(h); return b; }
function button(text, cls, fn){ var b = mk("button", "btn" + (cls ? " " + cls : ""), text); b.type = "button"; b.addEventListener("click", fn); return b; }
function hours(min){ var h = Math.round((+min || 0) / 6) / 10; return L("hours", {h:h.toLocaleString(LOC())}); }
function chip(state){ return mk("span", "ub-dl-chip " + state, L("st." + state)); }
// ---- the day ----
function drawDay(root){
  var d = st.data, f = st.f, l = d && d.log, ro = !!(l && l.state === "signed_off");
  if (!d || !f){ root.appendChild(mk("p", "mut", st.err || L("loading"))); return; }
  var top = mk("div", "ub-dl-bar");
  top.appendChild(l ? chip(l.state) : chip("none"));
  if (l && l.signedBy) top.appendChild(mk("span", "mut", L("signedBy", {name:l.signedBy, date:fdate(new Date(l.signedAt).toLocaleDateString("en-CA"))})));
  else if (l && l.submittedBy) top.appendChild(mk("span", "mut", L("sentBy", {name:l.submittedBy})));
  root.appendChild(top);
  if (st.local && !ro) root.appendChild(mk("div", "ub-dl-banner", L("notSent")));
  if (st.stale){
    // changed by someone else since this phone kept its copy: nothing is overwritten without a choice (speed step 2)
    var sb = mk("div", "ub-dl-banner bad", L("staleLocal")); sb.id = "ub-dl-stale";
    if (st.data && !ro){
      var sa = mk("div", "ub-dl-actions");
      sa.appendChild(button(L("keepMine"), "btn-primary", function(){ st.ver = st.data.log ? st.data.log.version : 0; st.stale = false; keepLocal(); save(); }));
      sa.appendChild(button(L("takeTheirs"), "", function(){ dropLocal(); st.wantSend = false; st.stale = false; st.dirty = false; st.f = startForm(st.data); draw(true); }));
      sb.appendChild(sa);
    }
    root.appendChild(sb);
  }
  if (st.err) root.appendChild(mk("div", "ub-dl-banner bad", st.err));
  if (st.askCo || (d.can && d.can.startCo)){
    var cb = box(L("coAskH"));
    cb.appendChild(mk("p", "mut", L("coAskP")));
    cb.appendChild(mk("p", "ub-dl-ni", L("coNeeds")));
    var ca = mk("div", "ub-dl-actions"); ca.appendChild(button(L("coStart"), "btn-primary", startCo)); cb.appendChild(ca); root.appendChild(cb);
  }
  // 1. crew (from the time clock)
  var crew = d.crew || [], on = crew.filter(function(c){ return f.crewOff.indexOf(c.user) < 0; });
  var total = d.crewFrom === "snapshot" ? d.crewTotal : on.reduce(function(a, c){ return a + (+c.minutes || 0); }, 0);
  var cbx = box(L("crew"), L("crewSum", {n:on.length + f.crewTyped.length}) + (d.crewTotal != null ? " · " + hours(d.crewFrom === "snapshot" || !d.manager ? d.crewTotal : total) : ""));
  if (!crew.length && !f.crewTyped.length) cbx.appendChild(mk("p", "mut", L("noCrew")));
  crew.forEach(function(c){
    var r = mk("div", "ub-dl-row");
    if (!ro && d.crewFrom !== "snapshot"){ var k = mk("input"); k.type = "checkbox"; k.checked = f.crewOff.indexOf(c.user) < 0; k.setAttribute("aria-label", c.name);
      k.addEventListener("change", function(){ var i = f.crewOff.indexOf(c.user); if (k.checked && i >= 0) f.crewOff.splice(i, 1); else if (!k.checked && i < 0 && c.user) f.crewOff.push(c.user); changed(); draw(true); }); r.appendChild(k); }
    r.appendChild(mk("span", "nm", c.name));
    (c.work || []).forEach(function(w){ r.appendChild(mk("span", "ub-dl-tag", L("w." + w))); });
    if (c.minutes != null) r.appendChild(mk("span", "mut", hours(c.minutes) + (c.approved === false ? " · " + L("notApproved") : "")));
    cbx.appendChild(r);
  });
  f.crewTyped.forEach(function(c, i){
    var r = mk("div", "ub-dl-row"); r.appendChild(mk("span", "nm", c.name)); r.appendChild(mk("span", "ub-dl-tag", L("typed")));
    if (!ro) r.appendChild(button("✕", "btn-ghost btn-sm", function(){ f.crewTyped.splice(i, 1); changed(); draw(true); }));
    cbx.appendChild(r);
  });
  if (!ro){ var tr = mk("div", "ub-dl-row"), ti = mk("input", "input"); ti.placeholder = L("addName"); ti.maxLength = 120;
    tr.appendChild(ti); tr.appendChild(button(L("add"), "btn-sm", function(){ if (ti.value.trim()){ f.crewTyped.push({name:ti.value.trim()}); changed(); draw(true); } })); cbx.appendChild(tr);
    cbx.appendChild(mk("span", "mut", L("hoursFromClock"))); }
  root.appendChild(cbx);
  // 2. work done
  var wb = box(L("work"));
  if (ro){ wb.appendChild(mk("p", "ub-dl-ro", f.work || "—")); if (f.phase) wb.appendChild(mk("span", "mut", L("phase") + ": " + f.phase)); }
  else {
    var ta = mk("textarea", "input"); ta.value = f.work; ta.maxLength = 4000; ta.placeholder = L("workPh"); ta.setAttribute("aria-label", L("work"));
    ta.addEventListener("input", function(){ f.work = ta.value; changed(); }); wb.appendChild(ta);
    var ph = (d.phases || []).map(function(p){ return [p, p]; }); if (f.phase && ph.every(function(p){ return p[0] !== f.phase; })) ph.unshift([f.phase, f.phase]);
    if (ph.length){ var pl = mk("label", "mut", L("phase")); pl.appendChild(sel([["", "—"]].concat(ph), f.phase, function(v){ f.phase = v; })); wb.appendChild(pl); }
  }
  root.appendChild(wb);
  // 3. weather
  var w = d.weather || null, web = box(L("weather"));
  if (w && w.status === "ok") web.appendChild(mk("p", null, [w.cond, (w.hi != null ? Math.round(w.hi) + "°" : "") + (w.lo != null ? " / " + Math.round(w.lo) + "°F" : ""),
    w.precip ? L("precip", {n:w.precip}) : "", w.wind != null ? L("wind", {n:Math.round(w.wind)}) : ""].filter(Boolean).join(" · ")));
  else web.appendChild(mk("p", "mut", w && w.status === "unavailable" ? L("noWeather") : d.pin ? L("weatherLater") : L("noPin")));
  if (w && w.stationName) web.appendChild(mk("span", "mut", L("station", {name:w.stationName})));
  if (ro){ if (f.weatherNote) web.appendChild(mk("p", "ub-dl-ro", f.weatherNote)); if (f.weatherAffected) web.appendChild(mk("span", "ub-dl-chip missing", L("weatherStopped"))); }
  else { web.appendChild(input(f.weatherNote, L("weatherNotePh"), function(v){ f.weatherNote = v; })).maxLength = 300;
    var wl = mk("label", "ub-dl-check"), wk = mk("input"); wk.type = "checkbox"; wk.checked = !!f.weatherAffected; wk.addEventListener("change", function(){ f.weatherAffected = wk.checked; changed(); });
    wl.appendChild(wk); wl.appendChild(mk("span", null, L("weatherStopped"))); web.appendChild(wl); }
  root.appendChild(web);
  // 4. inspections and deliveries
  var eb = box(L("events"));
  if (!f.events.length) eb.appendChild(mk("p", "mut", L("noEvents")));
  f.events.forEach(function(e, i){
    var r = mk("div", "ub-dl-row");
    r.appendChild(mk("span", "ub-dl-tag", L("k." + e.kind)));
    if (ro || e.id){ r.appendChild(mk("span", "nm", e.title)); }
    else r.appendChild(input(e.title, L("evTitle"), function(v){ e.title = v; }));
    if (ro) r.appendChild(mk("span", "mut", e.result ? L("r." + e.result) : "—"));
    else { r.appendChild(sel((e.kind === "inspection" ? IRES : DRES).map(function(x){ return [x, x ? L("r." + x) : L("r.none")]; }), e.result || "", function(v){ e.result = v; }));
      if (!e.id) r.appendChild(button("✕", "btn-ghost btn-sm", function(){ f.events.splice(i, 1); changed(); draw(true); })); }
    eb.appendChild(r);
  });
  if (!ro){ var ea = mk("div", "ub-dl-actions");
    ea.appendChild(button(L("addInspection"), "btn-sm", function(){ f.events.push({kind:"inspection", title:"", result:""}); changed(); draw(true); }));
    ea.appendChild(button(L("addDelivery"), "btn-sm", function(){ f.events.push({kind:"delivery", title:"", result:""}); changed(); draw(true); })); eb.appendChild(ea); }
  root.appendChild(eb);
  // 5. subs on site (never EAS Framing: our own crew, on payroll)
  var sb = box(L("subs"));
  if (!f.subs.length && ro) sb.appendChild(mk("p", "mut", L("noSubs")));
  f.subs.forEach(function(s, i){
    var r = mk("div", "ub-dl-row");
    if (ro){ r.appendChild(mk("span", "nm", s.name)); r.appendChild(mk("span", "mut", L("people", {n:s.count || 0}))); if (s.note) r.appendChild(mk("span", "mut", s.note)); }
    else { r.appendChild(input(s.name, L("subName"), function(v){ s.name = v; delete s.ref; })).setAttribute("list", "ub-dl-subs");
      var n = input(s.count, "0", function(v){ s.count = v; }, "n"); n.type = "number"; n.min = "0"; n.max = "200"; n.inputMode = "numeric"; n.setAttribute("aria-label", L("headCount")); r.appendChild(n);
      r.appendChild(input(s.note, L("note"), function(v){ s.note = v; }));
      r.appendChild(button("✕", "btn-ghost btn-sm", function(){ f.subs.splice(i, 1); changed(); draw(true); })); }
    sb.appendChild(r);
  });
  if (!ro){
    var dl = mk("datalist"); dl.id = "ub-dl-subs"; (d.subOptions || []).forEach(function(o){ var op = mk("option"); op.value = o.name; dl.appendChild(op); }); sb.appendChild(dl);
    var quick = mk("div", "ub-dl-actions");
    (d.subOptions || []).filter(function(o){ return o.here && !f.subs.some(function(s){ return s.ref === o.ref; }); }).slice(0, 6).forEach(function(o){
      quick.appendChild(button("+ " + o.name, "btn-sm", function(){ f.subs.push({name:o.name, ref:o.ref, count:1}); changed(); draw(true); })); });
    quick.appendChild(button(L("addSub"), "btn-sm", function(){ f.subs.push({name:"", count:1}); changed(); draw(true); }));
    sb.appendChild(quick);
  }
  root.appendChild(sb);
  // 6. visitors
  var vb = box(L("visitors"));
  if (!f.visitors.length && ro) vb.appendChild(mk("p", "mut", L("noVisitors")));
  f.visitors.forEach(function(v, i){
    var r = mk("div", "ub-dl-row");
    if (ro){ r.appendChild(mk("span", "nm", v.name)); r.appendChild(mk("span", "mut", [v.company, v.reason].filter(Boolean).join(" · "))); }
    else { r.appendChild(input(v.name, L("visitorName"), function(x){ v.name = x; })); r.appendChild(input(v.company, L("company"), function(x){ v.company = x; }));
      r.appendChild(input(v.reason, L("reason"), function(x){ v.reason = x; })); r.appendChild(button("✕", "btn-ghost btn-sm", function(){ f.visitors.splice(i, 1); changed(); draw(true); })); }
    vb.appendChild(r);
  });
  if (!ro && f.visitors.length < 20) vb.appendChild(button(L("addVisitor"), "btn-sm", function(){ f.visitors.push({name:""}); changed(); draw(true); }));
  root.appendChild(vb);
  // 7. delays and problems
  var ib = box(L("issue")), iss = f.issue || {any:false};
  if (ro){ ib.appendChild(mk("p", null, iss.any ? L("why." + iss.reason) : L("noIssue"))); if (iss.note) ib.appendChild(mk("p", "ub-dl-ro", iss.note)); if (iss.costs) ib.appendChild(mk("span", "ub-dl-chip missing", L("costs"))); }
  else {
    var il = mk("label", "ub-dl-check"), ik = mk("input"); ik.type = "checkbox"; ik.checked = !!iss.any;
    ik.addEventListener("change", function(){ f.issue = ik.checked ? {any:true, reason:iss.reason || "", note:iss.note || "", costs:!!iss.costs} : {any:false}; changed(); draw(true); });
    il.appendChild(ik); il.appendChild(mk("span", null, L("issueAsk"))); ib.appendChild(il);
    if (iss.any){
      ib.appendChild(sel([["", L("pickReason")]].concat(REASONS.map(function(x){ return [x, L("why." + x)]; })), iss.reason, function(v){ iss.reason = v; }));
      var it = mk("textarea", "input"); it.value = iss.note || ""; it.maxLength = 500; it.placeholder = L("issuePh"); it.addEventListener("input", function(){ iss.note = it.value; changed(); }); ib.appendChild(it);
      var cl = mk("label", "ub-dl-check"), ck = mk("input"); ck.type = "checkbox"; ck.checked = !!iss.costs; ck.addEventListener("change", function(){ iss.costs = ck.checked; changed(); });
      cl.appendChild(ck); cl.appendChild(mk("span", null, L("costsAsk"))); ib.appendChild(cl);
    }
  }
  root.appendChild(ib);
  // 8. photos of the day (tap to include; star up to 6 for the client)
  var phs = (d.dayPhotos || []).slice(), known = {};
  phs.forEach(function(p){ known[p.id] = 1; }); f.photos.forEach(function(id){ if (!known[id] && FILE.test(id)) phs.push({id:id}); });
  var pb = box(L("photos"), phs.length ? L("photosSum", {n:f.photos.length, s:f.starred.length}) : "");
  if (!phs.length) pb.appendChild(mk("p", "mut", L("noPhotos")));
  var grid = mk("div", "ub-dl-photos");
  phs.forEach(function(p){
    if (!FILE.test(String(p.id))) return;
    var inc = f.photos.indexOf(p.id) >= 0; if (ro && !inc) return;
    var t = mk("div", "ub-dl-ph"); t.setAttribute("role", "button"); t.tabIndex = 0; t.setAttribute("aria-pressed", String(inc)); t.setAttribute("aria-label", p.name || L("photo"));
    t.appendChild(thumb(p.id));
    if (!ro) t.addEventListener("click", function(ev){ if (ev.target.closest(".ub-dl-star")) return; var i = f.photos.indexOf(p.id);
      if (i >= 0){ f.photos.splice(i, 1); var j = f.starred.indexOf(p.id); if (j >= 0) f.starred.splice(j, 1); } else f.photos.push(p.id); changed(); draw(true); });
    if (inc){ var s = mk("button", "ub-dl-star", "★"); s.type = "button"; s.setAttribute("aria-pressed", String(f.starred.indexOf(p.id) >= 0)); s.setAttribute("aria-label", L("star")); s.disabled = ro;
      s.addEventListener("click", function(){ var j = f.starred.indexOf(p.id); if (j >= 0) f.starred.splice(j, 1); else if (f.starred.length < 6) f.starred.push(p.id); else toast(L("star6")); changed(); draw(true); }); t.appendChild(s); }
    grid.appendChild(t);
  });
  pb.appendChild(grid); root.appendChild(pb);
  // notes after sign-off (append-only)
  if (ro || (d.notes || []).length){
    var nb = box(L("notes"));
    if (!(d.notes || []).length) nb.appendChild(mk("p", "mut", L("noNotes")));
    (d.notes || []).forEach(function(n){ var e = mk("div", "ub-dl-note"); e.appendChild(mk("div", "mut", n.by + " · " + new Date(n.at).toLocaleString(LOC()) + (n.why ? " · " + n.why : ""))); e.appendChild(mk("div", null, n.body)); nb.appendChild(e); });
    if (d.can && d.can.note){ var na = mk("textarea", "input"); na.maxLength = 2000; na.placeholder = L("notePh"); var nw = mk("input", "input"); nw.maxLength = 300; nw.placeholder = L("whyPh");
      var nbtn = button(L("addNote"), "btn-primary", function(){ if (na.value.trim()) addNote(na.value.trim(), nw.value.trim(), nbtn); });
      nb.appendChild(na); nb.appendChild(nw); var nac = mk("div", "ub-dl-actions"); nac.appendChild(nbtn); nb.appendChild(nac); }
    root.appendChild(nb);
  }
  // the send bar (stays at the bottom of the phone screen)
  if (!ro){ var bar = mk("div", "ub-dl-actions ub-dl-send"); bar.id = "ub-dl-sendbar"; root.appendChild(bar); paintSend(bar); }
}
function paintSend(el){
  var bar = el || document.getElementById("ub-dl-sendbar"), d = st.data; if (!bar || !d) return; clear(bar);
  var l = d.log, b1 = button(L("saveDraft"), "", function(){ save(); }), b2 = button(l && l.state === "submitted" ? L("sendAgain") : L("send"), "btn-primary", send);
  b1.disabled = b2.disabled = st.saving; bar.appendChild(b2); bar.appendChild(b1);
  if (d.manager && (l || st.local)) { var b3 = button(L("signOff"), "", signOff); b3.disabled = st.saving; bar.appendChild(b3); }
  if (st.saving) bar.appendChild(mk("span", "mut", L("saving")));
}
// ---- every day of this job ----
function loadList(){
  var to = st.date, from = addDays(to, -13), key = st.pid + to; if (st.listKey === key && st.list) return draw(true);
  st.listKey = key; st.list = null; draw(true);
  getJ(API + "?project=" + encodeURIComponent(st.pid) + "&list=1&from=" + from + "&to=" + to).then(function(x){ if (st.listKey !== key) return; st.list = x.ok && Array.isArray(x.j.data) ? x.j.data : []; draw(true); })
    .catch(function(){ st.list = []; draw(true); });
}
function drawList(root){
  var b = box(L("days"), L("daysSub"));
  if (!st.list){ b.appendChild(mk("p", "mut", L("loading"))); root.appendChild(b); return; }
  var have = {}; st.list.forEach(function(r){ have[r.date] = r; });
  var list = mk("div", "ub-dl-list");
  for (var i = 0; i < 14; i++){
    var dd = addDays(st.date, -i), r = have[dd]; if (!r) continue;
    (function(dd, r){ var li = mk("button", "ub-dl-li"); li.type = "button"; li.appendChild(mk("b", null, fdate(dd, true))); li.appendChild(chip(r.state));
      li.appendChild(mk("span", "mut", L("people", {n:r.people || 0}) + (r.photos ? " · " + L("nPhotos", {n:r.photos}) : "") + (r.by ? " · " + r.by : "")));
      if (r.issue) li.appendChild(mk("span", "ub-dl-chip missing", r.costs ? L("costs") : L("issueShort")));
      li.addEventListener("click", function(){ st.mode = "day"; go(dd); }); list.appendChild(li); })(dd, r);
  }
  if (!list.firstChild) list.appendChild(mk("p", "mut", L("noDays")));
  b.appendChild(list); root.appendChild(b);
  if (st.data && st.data.manager){
    var xb = box(L("export"), L("exportSub")), row = mk("div", "ub-dl-actions"), f1 = mk("input", "input"), f2 = mk("input", "input");
    f1.type = f2.type = "date"; f1.value = addDays(st.date, -6); f2.value = st.date; f1.max = f2.max = todayIso(); f1.style.width = f2.style.width = "auto";
    f1.setAttribute("aria-label", L("from")); f2.setAttribute("aria-label", L("to"));
    var xbtn = button(L("exportBtn"), "btn-primary", function(){ exportPdf(f1.value, f2.value, xbtn); });
    row.appendChild(f1); row.appendChild(f2); row.appendChild(xbtn); xb.appendChild(row); root.appendChild(xb);
  }
}
// ---- every job (owner / admin / office; one menu, owner 2026-12-11: this was the website page /daily-logs) ----
// The database decides what the list shows (daily_log_list with no project: owner / admin / office only).
function canAll(){ return window.__ubCanStatus === true; }
function loadAll(){
  var to = st.date, from = addDays(to, -13), key = "*" + to; if (st.allKey === key && st.all) return draw(true);
  st.allKey = key; st.all = null; draw(true);
  getJ(API + "?project=*&list=1&from=" + from + "&to=" + to).then(function(x){ if (st.allKey !== key) return;
    st.all = x.status === 403 || x.j.denied ? "denied" : x.ok && Array.isArray(x.j.data) ? x.j.data : "failed"; draw(true); })
    .catch(function(){ if (st.allKey === key){ st.all = "failed"; draw(true); } });
}
// a row opens that job's log on that day (the picker opens the project; the day is read when the job opens)
function openJob(ref, d){
  try { sessionStorage.setItem("ub-dl-date", d); } catch(e){}
  if (ref === st.pid){ st.mode = "day"; go(d); return; }
  var sel = document.getElementById("proj-sel");
  if (sel && [].some.call(sel.options, function(o){ return o.value === ref; })){ sel.value = ref; sel.dispatchEvent(new Event("change", {bubbles:true}));
    setTimeout(function(){ if (location.hash !== "#dailylog") location.hash = "dailylog"; }, 0); return; }
  location.assign("/hub?project=" + encodeURIComponent(ref) + "#dailylog");
}
function drawAll(root){
  var b = box(L("allTitle"), L("allSub"));
  if (!st.all){ b.appendChild(mk("p", "mut", L("loading"))); root.appendChild(b); return; }
  if (st.all === "denied" || st.all === "failed"){ b.appendChild(mk("div", "ub-dl-banner bad", L(st.all === "denied" ? "allDenied" : "failed"))); root.appendChild(b); return; }
  var missing = st.all.filter(function(r){ return r.state === "missing"; }).length;
  var seg = mk("div", "ub-dl-seg ub-dl-allseg"); seg.setAttribute("role", "group");
  [[false, L("allEvery")], [true, L("allMissing", {n:missing})]].forEach(function(m){ var x = mk("button", null, m[1]); x.type = "button"; x.setAttribute("aria-pressed", String(st.allMissing === m[0]));
    x.addEventListener("click", function(){ st.allMissing = m[0]; draw(true); }); seg.appendChild(x); });
  b.appendChild(seg);
  var rows = st.all.filter(function(r){ return !st.allMissing || r.state === "missing"; });
  var days = []; rows.forEach(function(r){ if (days.indexOf(r.date) < 0) days.push(r.date); }); days.sort().reverse();
  if (!days.length) b.appendChild(mk("p", "mut", L("allNone")));
  days.forEach(function(dd){
    b.appendChild(mk("h4", "ub-dl-allday", fdate(dd, true)));
    var list = mk("div", "ub-dl-list");
    rows.filter(function(r){ return r.date === dd; }).forEach(function(r){
      var li = mk("button", "ub-dl-li"); li.type = "button"; li.setAttribute("data-job", String(r.project || ""));
      li.appendChild(mk("b", null, r.name || r.project)); li.appendChild(chip(r.state));
      li.appendChild(mk("span", "mut", L("people", {n:r.people || 0}) + (r.photos ? " · " + L("nPhotos", {n:r.photos}) : "") + (r.by ? " · " + r.by : "")));
      if (r.issue) li.appendChild(mk("span", "ub-dl-chip missing", r.costs ? L("costs") : L("issueShort")));
      li.addEventListener("click", function(){ openJob(String(r.project), dd); }); list.appendChild(li);
    });
    b.appendChild(list);
  });
  root.appendChild(b);
}
// ---- PDF of a date range (owner / admin / office; pdf-lib from this site, checked by hash) ----
var libP = null;
function pdfLib(){
  if (window.PDFLib) return Promise.resolve(window.PDFLib);
  if (libP) return libP;
  libP = new Promise(function(res, rej){ var s = document.createElement("script"); s.src = "${PDF_LIB_URL}"; s.integrity = "${PDF_LIB_SRI}"; s.crossOrigin = "anonymous";
    s.onload = function(){ window.PDFLib ? res(window.PDFLib) : rej(new Error("pdf")); }; s.onerror = function(){ libP = null; rej(new Error("pdf")); }; document.head.appendChild(s); });
  return libP;
}
function latin(s){ return String(s == null ? "" : s).replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, "-").replace(/[^\\u0000-\\u00ff]/g, "?"); }
function wrap(t, font, size, width){ var out = []; String(t || "").split(/\\r?\\n/).forEach(function(par){ var line = "";
  latin(par).split(" ").forEach(function(w){ var tryL = line ? line + " " + w : w; if (font.widthOfTextAtSize(tryL, size) > width && line){ out.push(line); line = w; } else line = tryL; }); out.push(line); }); return out; }
function exportPdf(from, to, b){
  if (!from || !to || to < from){ toast(L("pickDays")); return; }
  b.disabled = true;
  Promise.all([getJ(API + "?project=" + encodeURIComponent(st.pid) + "&export=1&from=" + from + "&to=" + to), pdfLib()]).then(function(x){
    var r = x[0], Lb = x[1]; if (!r.ok || !r.j.data) throw new Error(r.j.error || "failed");
    var data = r.j.data;
    return Lb.PDFDocument.create().then(function(doc){ return Promise.all([doc.embedFont(Lb.StandardFonts.Helvetica), doc.embedFont(Lb.StandardFonts.HelveticaBold)]).then(function(fs){
      var font = fs[0], bold = fs[1], grey = Lb.rgb(0.35, 0.35, 0.35), page = null, y = 0, pages = [];
      function np(){ page = doc.addPage([612, 792]); pages.push(page); y = 744; page.drawText(latin(L("pdfTitle", {name:data.name || data.project})), {x:48, y:y, size:13, font:bold}); y -= 16;
        page.drawText(latin(fdate(data.from, true) + " - " + fdate(data.to, true)), {x:48, y:y, size:9, font:font, color:grey}); y -= 20; }
      function line(t, o){ o = o || {}; var sz = o.size || 9.5, f = o.bold ? bold : font; wrap(t, f, sz, 516 - (o.indent || 0)).forEach(function(s){ if (!page || y < 64) np(); page.drawText(s, {x:48 + (o.indent || 0), y:y, size:sz, font:f, color:o.grey ? grey : Lb.rgb(0, 0, 0)}); y -= sz + 3.5; }); }
      if (!data.logs.length) { np(); line(L("pdfNone")); }
      data.logs.forEach(function(v){
        var g = v.log || {}; if (!page || y < 200) np(); else y -= 8;
        line(fdate(v.date, true) + "  -  " + L("st." + g.state) + (g.signedBy ? " (" + g.signedBy + ")" : ""), {bold:true, size:11});
        var w = v.weather; line(L("weather") + ": " + (w && w.status === "ok" ? [w.cond, w.hi != null ? Math.round(w.hi) + "/" + Math.round(w.lo) + " F" : "", w.stationName].filter(Boolean).join(", ") : L("noWeather")) + (g.weatherNote ? " - " + g.weatherNote : "") + (g.weatherAffected ? " - " + L("weatherStopped") : ""));
        line(L("crew") + ": " + (v.crew || []).map(function(c){ return c.name + (c.minutes != null ? " " + (Math.round(c.minutes / 6) / 10) + " h" : ""); }).concat((g.crewTyped || []).map(function(c){ return c.name + " (" + L("typed") + ")"; })).join(", ") + " - " + L("total") + " " + (Math.round((v.crewTotal || 0) / 6) / 10) + " h");
        if (g.phase) line(L("phase") + ": " + g.phase);
        line(L("work") + ":", {bold:true}); line(g.work || "-", {indent:10});
        if ((g.subs || []).length) line(L("subs") + ": " + g.subs.map(function(s){ return s.name + " (" + s.count + ")" + (s.note ? " " + s.note : ""); }).join("; "));
        if ((g.events || []).length) line(L("events") + ": " + g.events.map(function(e){ return L("k." + e.kind) + " " + e.title + (e.result ? " - " + L("r." + e.result) : ""); }).join("; "));
        if ((g.visitors || []).length) line(L("visitors") + ": " + g.visitors.map(function(x){ return [x.name, x.company, x.reason].filter(Boolean).join(", "); }).join("; "));
        if (g.issue && g.issue.any) line(L("issue") + ": " + L("why." + g.issue.reason) + (g.issue.note ? " - " + g.issue.note : "") + (g.issue.costs ? " - " + L("costs") : ""));
        if ((g.photos || []).length) line(L("nPhotos", {n:g.photos.length}), {grey:true});
        (v.notes || []).forEach(function(n){ line(L("noteBy", {name:n.by, date:new Date(n.at).toLocaleString(LOC())}) + (n.why ? " (" + n.why + ")" : "") + ": " + n.body, {indent:10, grey:true}); });
      });
      pages.forEach(function(p, k){ p.drawText(latin(L("pdfFoot", {n:k + 1, m:pages.length})), {x:48, y:36, size:8, font:font, color:grey}); });
      return doc.save();
    }); }).then(function(bytes){
      var a = document.createElement("a"), u = URL.createObjectURL(new Blob([bytes], {type:"application/pdf"}));
      a.href = u; a.download = "daily-logs-" + String(data.project).replace(/[^A-Za-z0-9_-]/g, "") + "-" + from + "-to-" + to + ".pdf"; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function(){ URL.revokeObjectURL(u); }, 30000);
    });
  }).catch(function(e){ toast(e && e.message === "pdf" ? L("pdfTool") : L("failed")); }).then(function(){ b.disabled = false; });
}
// ---- client updates (owner / admin / office write and publish; field on the job read the published ones) ----
function loadUps(){
  st.ups = null; draw(true);
  getJ(API + "?project=" + encodeURIComponent(st.pid) + "&updates=1").then(function(x){ st.ups = x.ok && Array.isArray(x.j.data) ? x.j.data : []; draw(true); }).catch(function(){ st.ups = []; draw(true); });
}
var projPhotos = {};
function photosFor(pid){
  if (projPhotos[pid]) return projPhotos[pid];
  projPhotos[pid] = window.claude.use("db").then(function(db){ return Promise.all(["photos", "guestphotos"].map(function(c){ return db.collection("projects/" + pid + "/" + c).get().then(function(s){ return s.docs.map(function(x){ return x.data() || {}; }); }).catch(function(){ return []; }); })); })
    .then(function(all){ var out = []; all[0].concat(all[1]).forEach(function(r){ (Array.isArray(r.thumbs) ? r.thumbs : Array.isArray(r.files) ? r.files : []).forEach(function(t){
      var f = String((t && (t.f || t.url)) || ""), id = f.indexOf("/_blob/") === 0 ? f.slice(7) : String((t && t.id) || ""); if (FILE.test(id)) out.push({id:id, date:String(r.date || "")}); }); }); return out; })
    .catch(function(){ return []; });
  return projPhotos[pid];
}
function editor(u){
  var to = st.date, e = u ? {id:u.id, version:u.version, title:u.title, body:u.body, from:u.from, to:u.to, photos:(u.photos || []).slice(), ai:!!u.ai, aiText:u.ai ? u.title + "\\n" + u.body : null}
    : {id:null, version:0, title:"", body:"", from:addDays(to, -6), to:to, photos:[], ai:false, aiText:null};
  st.ed = e; draw(true);
}
function drawEditor(root){
  var e = st.ed, b = box(e.id ? L("upEdit") : L("upNew"));
  if (e.ai && e.aiText === e.title + "\\n" + e.body) b.appendChild(mk("span", "ub-dl-chip ai", L("aiDraft")));
  var dates = mk("div", "ub-dl-actions"), f1 = mk("input", "input"), f2 = mk("input", "input"); f1.type = f2.type = "date"; f1.value = e.from; f2.value = e.to; f1.max = f2.max = todayIso(); f1.style.width = f2.style.width = "auto";
  f1.setAttribute("aria-label", L("from")); f2.setAttribute("aria-label", L("to"));
  f1.addEventListener("change", function(){ e.from = f1.value; draw(true); }); f2.addEventListener("change", function(){ e.to = f2.value; draw(true); });
  dates.appendChild(f1); dates.appendChild(f2);
  var ai = button(L("aiBtn"), "", function(){ ai.disabled = true; ai.textContent = L("aiBusy");
    post({op:"udraft", project:st.pid, from:e.from, to:e.to}).then(function(r){ e.title = r.title; e.body = r.body; e.ai = true; e.aiText = r.title + "\\n" + r.body; draw(true); })
      .catch(function(x){ toast(x && x.message === "budget" ? L("aiBudget") : x && x.message === "no_logs" ? L("aiNoLogs") : L("aiFail")); ai.disabled = false; ai.textContent = L("aiBtn"); }); });
  dates.appendChild(ai); b.appendChild(dates);
  b.appendChild(mk("span", "mut", L("aiNote")));
  var ti = mk("input", "input"); ti.value = e.title; ti.maxLength = 120; ti.placeholder = L("upTitle"); ti.setAttribute("aria-label", L("upTitle")); ti.addEventListener("input", function(){ e.title = ti.value; });
  var tb = mk("textarea", "input"); tb.value = e.body; tb.maxLength = 4000; tb.placeholder = L("upBody"); tb.setAttribute("aria-label", L("upBody")); tb.style.minHeight = "180px"; tb.addEventListener("input", function(){ e.body = tb.value; });
  b.appendChild(ti); b.appendChild(tb);
  var pg = mk("div", "ub-dl-photos"); b.appendChild(mk("span", "mut", L("upPhotos", {n:e.photos.length}))); b.appendChild(pg);
  photosFor(st.pid).then(function(list){ if (st.ed !== e) return; var seen = {};
    list.filter(function(p){ return e.photos.indexOf(p.id) >= 0 || (p.date >= e.from && p.date <= e.to); }).forEach(function(p){ if (seen[p.id]) return; seen[p.id] = 1;
      var on = e.photos.indexOf(p.id) >= 0, t = mk("button", "ub-dl-ph"); t.type = "button"; t.setAttribute("aria-pressed", String(on)); t.setAttribute("aria-label", L("photo") + " " + p.date); t.appendChild(thumb(p.id));
      t.addEventListener("click", function(){ var i = e.photos.indexOf(p.id); if (i >= 0) e.photos.splice(i, 1); else if (e.photos.length < 12) e.photos.push(p.id); else { toast(L("up12")); return; } draw(true); });
      pg.appendChild(t); });
    if (!pg.firstChild) pg.appendChild(mk("p", "mut", L("noPhotos"))); });
  var act = mk("div", "ub-dl-actions");
  var sv = button(L("saveDraft"), "btn-primary", function(){ sv.disabled = true;
    var same = e.ai && e.aiText === e.title + "\\n" + e.body;
    post({op:"usave", project:st.pid, id:e.id, version:e.version, data:{title:e.title, body:e.body, from:e.from, to:e.to, photos:e.photos, ai:same}})
      .then(function(r){ st.ed = null; toast(L("saved")); loadUps(); return r; }).catch(function(x){ sv.disabled = false; toast(errText(x)); }); });
  act.appendChild(sv); act.appendChild(button(L("cancel"), "btn-ghost", function(){ st.ed = null; draw(true); }));
  b.appendChild(act); root.appendChild(b);
}
function drawUps(root){
  var mgr = st.data && st.data.manager;
  if (mgr && !st.ed){ var a = mk("div", "ub-dl-actions"); a.appendChild(button(L("upNew"), "btn-primary", function(){ editor(null); })); root.appendChild(a); }
  if (st.ed){ drawEditor(root); return; }
  if (!st.ups){ root.appendChild(mk("p", "mut", L("loading"))); return; }
  if (!st.ups.length) root.appendChild(mk("p", "mut", mgr ? L("upNone") : L("upNoneField")));
  st.ups.forEach(function(u){
    var b = box(u.title), meta = mk("div", "ub-dl-bar"); meta.appendChild(chip(u.state || "published")); if (u.ai) meta.appendChild(mk("span", "ub-dl-chip ai", L("aiDraft")));
    meta.appendChild(mk("span", "mut", fdate(u.from) + " – " + fdate(u.to) + (u.publishedBy ? " · " + L("publishedBy", {name:u.publishedBy}) : u.writtenBy ? " · " + u.writtenBy : "")));
    b.appendChild(meta); b.appendChild(mk("p", "ub-dl-ro", u.body));
    if ((u.photos || []).length){ var g = mk("div", "ub-dl-photos"); u.photos.forEach(function(id){ if (FILE.test(id)){ var t = mk("div", "ub-dl-ph"); t.setAttribute("aria-pressed", "true"); t.appendChild(thumb(id)); g.appendChild(t); } }); b.appendChild(g); }
    if (mgr){ var act = mk("div", "ub-dl-actions");
      if (u.state === "draft"){
        act.appendChild(button(L("publish"), "btn-primary", function(){ if (!confirm(L("publishAsk"))) return; post({op:"upublish", project:st.pid, id:u.id, version:u.version}).then(function(){ toast(L("published")); loadUps(); }).catch(function(x){ toast(errText(x)); }); }));
        act.appendChild(button(L("edit"), "", function(){ editor(u); }));
        act.appendChild(button(L("delete"), "btn-danger", function(){ if (!confirm(L("deleteAsk"))) return; post({op:"udelete", project:st.pid, id:u.id}).then(function(){ loadUps(); }).catch(function(x){ toast(errText(x)); }); }));
      } else if (u.state === "published") act.appendChild(button(L("withdraw"), "btn-danger", function(){ if (!confirm(L("withdrawAsk"))) return; post({op:"uwithdraw", project:st.pid, id:u.id}).then(function(){ toast(L("withdrawn")); loadUps(); }).catch(function(x){ toast(errText(x)); }); }));
      b.appendChild(act); }
    root.appendChild(b);
  });
}
// ---- the section ----
function go(date){ st.date = date; st.data = null; st.f = null; st.err = ""; st.askCo = false; st.dirty = false; st.stale = false; st.wantSend = false; draw(true); load(); }
var drawn = "";
function draw(force){
  var s = sec(); if (!s || s.hidden || !st.pid) return;
  if (st.mode === "journal" && !force && s.querySelector(".jn") && theJournal().pid() === st.pid){ theJournal().tick(); return; }   /* it redraws itself, so half-typed text stays */
  var key = JSON.stringify([st.pid, st.date, st.mode, st.data && st.data.log, !!st.data, st.err]); if (!force && key === drawn) return; drawn = key;
  var y = window.scrollY, root = mk("div", "ub-dl-stack");
  var bar = mk("div", "toolbar ub-dl-bar"), g = mk("div", "grow"); g.appendChild(mk("h2", null, L("title")));
  g.appendChild(mk("span", "muted", st.data && st.data.name ? st.data.name : "")); bar.appendChild(g);
  var seg = mk("div", "ub-dl-seg"); seg.setAttribute("role", "group");
  (jOff ? [] : [["journal", L("mJournal")]]).concat([["day", L("mDay")], ["list", L("mList")], ["updates", L("mUpdates")]], canAll() ? [["all", L("mAll")]] : []).forEach(function(m){ var b = mk("button", null, m[1]); b.type = "button"; b.setAttribute("aria-pressed", String(st.mode === m[0]));
    if (m[0] === "all") b.setAttribute("data-dl-all", "");
    b.addEventListener("click", function(){ st.mode = m[0]; st.ed = null; if (m[0] === "list") loadList(); else if (m[0] === "updates") loadUps(); else if (m[0] === "all") loadAll(); else draw(true); }); seg.appendChild(b); });
  bar.appendChild(seg); root.appendChild(bar);
  if (st.mode === "day" || st.mode === "list" || st.mode === "all"){
    var more = function(){ if (st.mode === "list") loadList(); else if (st.mode === "all") loadAll(); };
    var day = mk("div", "ub-dl-day"), prev = button("‹", "btn-ghost", function(){ go(addDays(st.date, -1)); more(); }), di = mk("input", "input"), next = button("›", "btn-ghost", function(){ if (st.date < todayIso()){ go(addDays(st.date, 1)); more(); } });
    prev.setAttribute("aria-label", L("prevDay")); next.setAttribute("aria-label", L("nextDay")); next.disabled = st.date >= todayIso();
    di.type = "date"; di.value = st.date; di.max = todayIso(); di.setAttribute("aria-label", L("day")); di.addEventListener("change", function(){ if (di.value && di.value <= todayIso()){ go(di.value); more(); } });
    day.appendChild(prev); day.appendChild(di); day.appendChild(next);
    if (st.date !== todayIso()) day.appendChild(button(L("today"), "btn-sm", function(){ go(todayIso()); more(); }));
    day.appendChild(mk("span", "mut", fdate(st.date, true)));
    root.appendChild(day);
  }
  if (st.mode === "journal"){ var jh = mk("div"); root.appendChild(jh); clear(s); s.appendChild(root); theJournal().mount(jh, st.pid); if (force) window.scrollTo({top:y, behavior:"instant"}); return; }
  if (st.mode === "day") drawDay(root); else if (st.mode === "list") drawList(root); else if (st.mode === "all") drawAll(root); else drawUps(root);
  clear(s); s.appendChild(root); if (force) window.scrollTo({top:y, behavior:"instant"});
}
// the page calls this on every render (src/hub/page.ts render())
window.__ubDailyLog = function(pid, view){
  if (!pid || pid === H().COMPANY || st.off) return;
  if (st.pid !== pid){
    st.pid = pid; st.mode = "day"; st.list = null; st.ups = null; st.ed = null; drawn = "";
    var want = ""; try { want = sessionStorage.getItem("ub-dl-date") || ""; sessionStorage.removeItem("ub-dl-date"); } catch(e){}
    st.date = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(want) && want <= todayIso() ? want : todayIso();
    // the office opens on the Journal; the crew on today's log to fill in (or whoever followed a link to one day's log)
    if (canAll() && !jOff && st.date !== want && !waitingKeys().some(function(k){ return k.indexOf("ubh-dl:" + pid + ":") === 0; })) st.mode = "journal";
    st.data = null; st.f = null; st.err = "";
    // /daily-logs (every job) lands here: the All Jobs view first (src/app/hub/route.ts ?dl=all)
    var wantAll = ""; try { wantAll = sessionStorage.getItem("ub-dl-mode") || ""; sessionStorage.removeItem("ub-dl-mode"); } catch(e){}
    show(pid, !st.denied[pid] && !!st.probe[pid]);
    load();
    if (wantAll === "all" && canAll()){ st.mode = "all"; loadAll(); }
  }
  if (view === "dailylog") setTimeout(function(){ draw(); }, 0);
};
// Speed step 2 (owner OK 2026-12-11): a phone back online sends every log kept on it (any job, any day), with the
// version each was based on. Saved as a draft, then submitted if Send had been pressed. A log someone else changed
// meanwhile is not overwritten: it stays on the phone marked, and its day shows "Keep mine" / "Take theirs".
function waitingKeys(){ var keys = []; try { for (var i = 0; i < localStorage.length; i++){ var k = localStorage.key(i); if (k && k.indexOf("ubh-dl:") === 0) keys.push(k); } } catch(e){} return keys; }
// only (a) when signal comes back, every log kept; (b) once on opening the Hub, the logs left from an earlier visit. A log
// being typed while there is signal is never sent without a tap.
var leftOver = waitingKeys();
function sendWaiting(only){
  if (st.off || navigator.onLine === false) return;
  var keys = waitingKeys().filter(function(k){ return !only || only.indexOf(k) >= 0; });
  keys.forEach(function(k){
    var x; try { x = JSON.parse(localStorage.getItem(k) || "null"); } catch(e){ return; }
    var pid = k.slice(7, -11), date = k.slice(-10), here = pid === st.pid && date === st.date;
    if (!x || !x.f || typeof x.f !== "object" || x.stale || !pid || !/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(date) || (here && (st.saving || st.stale || (only && st.dirty)))) return;
    if (here) st.saving = true;
    post({op:"save", project:pid, date:date, data:payloadOf(clean(JSON.parse(JSON.stringify(x.f)))), version:x.v || 0}).then(function(r){
      return (x.send ? post({op:"submit", project:pid, date:date, version:r.version}) : Promise.resolve()).then(function(){
        try { localStorage.removeItem(k); } catch(e){}
        if (here){ st.saving = false; st.local = false; st.dirty = false; st.wantSend = false; load(true); }
        toast(L(x.send ? "sentLater" : "savedLater"));
      });
    }).catch(function(e){
      if (here) st.saving = false;
      if (e && e.code === "conflict"){ try { x.stale = true; localStorage.setItem(k, JSON.stringify(x)); } catch(_){} }
      if (here) load(true);
    });
  });
}
addEventListener("online", function(){ if (st.err && st.pid) { st.err = ""; load(); } setTimeout(function(){ sendWaiting(null); }, 800); });
setTimeout(function(){ sendWaiting(leftOver); }, 4000);
})();
`;

// ---- portal page: "Updates" (published client updates only) ----
const GUEST_SCRIPT = `
/* ---------- client Updates in the portal (src/hub/dailylog.ts, 0042) ---------- */
(function(){
"use strict";
${COMMON}
${JOURNAL_CORE}
var st = {pid:null, rows:null, days:null, off:false, busy:false, err:false, at:0};
function q(pid){ var c = window.__ubUpQ; if (!c) return null; return "/api/portal/updates?" + (c.as ? "as=" + encodeURIComponent(c.as) : "c=" + encodeURIComponent(c.c)) + "&project=" + encodeURIComponent(pid); }
function load(pid, force){
  var url = q(pid); if (!url || st.busy || st.off) return;
  if (!force && st.pid === pid && Date.now() - st.at < 30000) return;
  if (st.pid !== pid){ st.pid = pid; st.rows = null; st.days = null; st.err = false; }
  st.busy = true;
  getJ(url).then(function(x){ st.busy = false; st.at = Date.now(); if (st.pid !== pid) return;
    if (x.j.off){ st.off = true; var b = document.querySelector('.side-btn[data-tab="updates"]'); if (b) b.classList.add("ub-dl-off"); return; }
    if (!x.ok || !Array.isArray(x.j.rows)){ st.err = true; draw(); return; }
    st.err = false; var was = JSON.stringify([st.rows, st.days]); st.rows = x.j.rows; st.days = Array.isArray(x.j.days) ? x.j.days : x.j.daysError ? st.days : null; var bad = !!x.j.daysError; if (bad !== !!st.jerr){ st.jerr = bad; was = ""; } if (was !== JSON.stringify([st.rows, st.days])){ draw(); jn.tick(true); } }).catch(function(){ st.busy = false; st.err = true; draw(); });
}
// the Journal: approved days only, all of them already here (0059)
function near(l, from, to, up){ var f = l.filter(function(x){ return up ? x.day > to : x.day < from; }); return f.length ? (up ? f[0].day : f[f.length - 1].day) : null; }
var jn = journal({staff:false, load:function(pid, from, to, cb){ var l = st.days || [];
  cb(null, {today:todayIso(), share:false, last:l.length ? l[l.length - 1].day : null, prev:near(l, from, to, false), next:near(l, from, to, true),
    days:l.filter(function(x){ return x.day >= from && x.day <= to; }).map(function(x){ return {day:x.day, text:x.text, photos:x.photos || [], count:(x.photos || []).length, weather:x.weather, state:"shared"}; })}); }});
function draw(){
  var s = document.getElementById("v-updates"); if (!s || s.hidden) return;
  var root = mk("div", "ub-dl-stack"), bar = mk("div", "toolbar"), g = mk("div", "grow");
  g.appendChild(mk("h2", null, L("gTitle"))); g.appendChild(mk("span", "muted", L("gIntro"))); bar.appendChild(g); root.appendChild(bar);
  if (st.err && !st.rows) root.appendChild(mk("div", "ub-dl-banner bad", L("failed")));
  else if (!st.rows) root.appendChild(mk("p", "mut", L("loading")));
  else if (!st.rows.length && !(st.days || []).length && !st.jerr){ var e = mk("div", "ub-dl-box"); e.appendChild(mk("h3", null, L("gNone"))); e.appendChild(mk("p", "mut", L("gNoneP"))); root.appendChild(e); }
  else {
  if (st.jerr) root.appendChild(mk("div", "ub-dl-banner bad", L("failed")));
  var jh = null; if ((st.days || []).length){ jh = mk("div"); root.appendChild(jh); if (st.rows.length) root.appendChild(mk("h2", null, L("gPosts"))); }
  st.rows.forEach(function(u){
    var b = mk("article", "ub-dl-box ub-up-card"); b.appendChild(mk("h3", null, u.title));
    b.appendChild(mk("span", "mut", fdate(u.from) + " – " + fdate(u.to, true) + (u.publishedAt ? " · " + L("postedOn", {date:new Date(u.publishedAt).toLocaleDateString(LOC())}) : "")));
    b.appendChild(mk("p", "ub-up-body", u.body));
    if ((u.photos || []).length){ var gr = mk("div", "ub-dl-photos"); u.photos.forEach(function(id){ if (!FILE.test(String(id))) return; var a = mk("a"); a.href = "/_blob/" + id; a.target = "_blank"; a.rel = "noopener"; a.setAttribute("aria-label", L("photo")); a.appendChild(thumb(id)); gr.appendChild(a); }); b.appendChild(gr); }
    root.appendChild(b);
  }); }
  clear(s); s.appendChild(root); if (jh) jn.mount(jh, st.pid);
}
window.__ubUpdates = function(pid, view){ if (!pid || pid === H().COMPANY) return; load(pid, false); if (view === "updates") setTimeout(function(){ var s = document.getElementById("v-updates"); if (!s || !s.querySelector(".jn") || st.pid !== drawnFor){ drawnFor = st.pid; draw(); } }, 0); };
var drawnFor = null;
window.__ubUpdatesKick = function(){ try { window.__ubUpdates(H().pid, null); } catch(e){} };
})();
`;

type Fix = { name: string; find: string; replace: string };
const RENDER = "function render(){\n  try { topSync(); } catch(e){}";
const BEFORE_CLOSEOUT = '<button class="tab side-btn" role="tab" data-tab="closeout"';
const CLOSEOUT_SEC = '<section id="v-closeout" class="stack" hidden></section>';
const SCRIPT_MARK = "/* ---------- change orders ---------- */";

export const DAILYLOG_FIXES: Fix[] = [
  // after Changes (src/hub/cofield.ts, applied just before this in src/hub/bundle.ts), NOT after "overview": the Job Cost
  // tab (src/hub/jobcost.ts) looks for the list's start ("overview","calendar","schedule","invoices") and would drop out
  { name: "dailylog-tab-list", find: '"punch","cofield","closeout"', replace: '"punch","cofield","dailylog","closeout"' },
  {
    name: "dailylog-tab-button",
    find: BEFORE_CLOSEOUT,
    replace: `<button class="tab side-btn ub-dl-off" role="tab" data-tab="dailylog" aria-selected="false" aria-label="Daily Log" type="button">${ICON_LOG}<span class="side-lbl">Daily Log</span></button>\n    ${BEFORE_CLOSEOUT}`,
  },
  { name: "dailylog-section", find: CLOSEOUT_SEC, replace: `${STYLE}<section id="v-dailylog" class="stack" hidden></section>${CLOSEOUT_SEC}` },
  { name: "dailylog-render-hook", find: RENDER, replace: RENDER + "\n  try { if (window.__ubDailyLog) window.__ubDailyLog(pid, view); } catch(e){}" },
  { name: "dailylog-script", find: SCRIPT_MARK, replace: SCRIPT + "\n" + SCRIPT_MARK },
];
export const UPDATES_FIXES: Fix[] = [
  { name: "updates-tab-list", find: 'const TABS = ["overview",', replace: 'const TABS = ["overview","updates",' },
  {
    name: "updates-tab-button",
    find: BEFORE_CLOSEOUT,
    replace: `<button class="tab side-btn" role="tab" data-tab="updates" aria-selected="false" aria-label="Journal" type="button">${ICON_UPD}<span class="side-lbl">Journal</span></button>\n    ${BEFORE_CLOSEOUT}`,
  },
  { name: "updates-section", find: CLOSEOUT_SEC, replace: `${STYLE}<section id="v-updates" class="stack" hidden></section>${CLOSEOUT_SEC}` },
  { name: "updates-render-hook", find: RENDER, replace: RENDER + "\n  try { if (window.__ubUpdates) window.__ubUpdates(pid, view); } catch(e){}" },
  { name: "updates-script", find: SCRIPT_MARK, replace: GUEST_SCRIPT + "\n" + SCRIPT_MARK },
];

// All fixes or none: if any text moved, the Hub loads exactly as before (no Daily Log tab / no Updates screen).
function apply(html: string, fixes: Fix[]): string {
  let out = html;
  for (const f of fixes) {
    if (out.split(f.find).length - 1 !== 1) return html;
    out = out.replace(f.find, () => f.replace);
  }
  return out;
}
export const withDailyLog = (html: string) => apply(html, DAILYLOG_FIXES);
export const withUpdates = (html: string) => apply(html, UPDATES_FIXES);
