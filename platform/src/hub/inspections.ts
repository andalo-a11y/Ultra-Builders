// Inspections in the Project Hub (owner OK 2026-12-10: "yes build inspections tab and give me 46 to deploy when ready";
// plan docs/plans/inspections.md; migration 0046; DATA-MAP §8aj).
//  - Staff (field crew included): an "Inspections" tab per project, in the Field group after Daily Log. One card per
//    inspection: type, permit #, agency, inspector, and its stage (Requested → Scheduled → Passed / Failed / Partial /
//    Cancelled). Tapping a card opens a full-screen sheet (phone) or a panel (iPad / computer) with every detail, the
//    files for each step (request confirmation, inspection card, correction notice, photos: "Take photo" on a phone),
//    the original email ("Source"), the corrections (each can become a punch item) and the re-inspection history.
//  - No new collection: an inspection IS its calendar event (projects/<id>/events/<id>, type "inspection"), with extra
//    details. The stage sets the calendar status (requested → tentative, scheduled → scheduled, passed → done,
//    failed / partial → failed, cancelled → cancelled), so the calendar, Overview's flags and the daily log's
//    "passed / failed" keep working. Old records without a stage get it from their status; when someone changed the
//    status elsewhere (calendar, daily log), the tab follows the status.
//  - The calendar's own form keeps these details when it saves (window.__ubInspKeep, a page fix below).
//  - All Projects (src/hub/allprojects.ts): one list across jobs with filters Waiting for a date / This week / Failed
//    with open corrections / No result yet.
//  - Guests get nothing new: the tab is on staff pages only, and the portal's calendar is an allow-list (0024) that never
//    sends these details (tested in supabase/tests/inspections.sql).
// Added to the Hub page like the other tabs: each fix names the exact text it expects once; if the page changed, the
// Hub loads without this tab (withInspections returns the page unchanged) rather than break.
// Saves go through the page's own data layer (window.claude.use("db") → /api/hub/write → hub_write, version-checked);
// files through the page's upload (/api/hub/upload, not a money file; photos lose GPS / camera data on the device).
// No HTML from strings in the browser: everything is built with createElement / textContent (security scan check 11).
// Motion (docs/design/MOTION.md): colour changes on press / hover; the sheet comes in with --dur-panel on --ease-drawer
// and leaves with --dur-panel-out (fallbacks = their values); nothing moves with Reduce Motion.
import { ACCEPT_ALL } from "@/lib/file-types";

const STYLE = `<style>
#v-inspections{color:#fff}
#v-inspections .ub-in-stack{display:flex;flex-direction:column;gap:12px;padding-bottom:12px}
#v-inspections .ub-in-group{display:flex;flex-direction:column;gap:10px}
#v-inspections .ub-in-group>h3{margin:6px 2px 0;font-size:13px;font-weight:700;letter-spacing:.02em;color:rgba(255,255,255,.75)}
#v-inspections .ub-in-cards{display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:10px}
.ub-in-card{display:flex;flex-direction:column;gap:6px;text-align:left;width:100%;min-height:96px;padding:14px 16px;border-radius:12px;background:rgba(20,19,22,.96);
  border:1px solid rgba(255,255,255,.14);color:#fff;font:inherit;cursor:pointer;min-width:0;
  transition:background-color var(--dur-press,120ms) var(--ease-out,cubic-bezier(0.23,1,0.32,1)),border-color var(--dur-press,120ms) var(--ease-out,cubic-bezier(0.23,1,0.32,1))}
@media (hover:hover) and (pointer:fine){.ub-in-card:hover{background:#222127;border-color:rgba(255,255,255,.24)}}
.ub-in-card:focus-visible{outline:2px solid rgba(255,255,255,.7);outline-offset:2px}
.ub-in-card .t{font-size:16px;font-weight:700;overflow-wrap:anywhere}
.ub-in-card .m{font-size:13px;color:rgba(255,255,255,.78);overflow-wrap:anywhere}
.ub-in-top{display:flex;flex-wrap:wrap;align-items:center;gap:6px 8px}
.ub-in-chip{display:inline-flex;align-items:center;min-height:28px;font-size:12.5px;font-weight:700;padding:3px 12px;border-radius:999px;background:#2a2930;color:#fff;white-space:nowrap}
.ub-in-chip.requested{background:#3a3320;color:#ffd77a}.ub-in-chip.scheduled{background:#1d2c47;color:#9cc3ff}
.ub-in-chip.passed{background:#15301F;color:#9be3b8}.ub-in-chip.failed{background:#4a1717;color:#ffb3b3}
.ub-in-chip.partial{background:#47300f;color:#ffc98a}.ub-in-chip.cancelled{background:#2a2930;color:rgba(255,255,255,.7)}
.ub-in-tag{font-size:11.5px;padding:2px 8px;border-radius:999px;background:#2a2930;color:rgba(255,255,255,.88);white-space:nowrap}
.ub-in-tag.warn{background:#4a1717;color:#ffd0d0}
#v-inspections .ub-in-empty{background:rgba(20,19,22,.96);border:1px solid rgba(255,255,255,.14);border-radius:12px;padding:18px 16px}
#v-inspections .ub-in-empty h3{margin:0 0 6px;font-size:15px}
#v-inspections .ub-in-empty p{margin:0;color:rgba(255,255,255,.78)}
#v-inspections .ub-in-add-sticky{display:none}
.ub-in-scrim{position:fixed;inset:0;z-index:2147482000;background:rgba(0,0,0,.55);display:flex;align-items:center;justify-content:center;padding:20px;
  opacity:0;transition:opacity var(--dur-panel,280ms) var(--ease-drawer,cubic-bezier(0.32,0.72,0,1))}
.ub-in-scrim.on{opacity:1}
.ub-in-scrim.out{opacity:0;transition-duration:var(--dur-panel-out,200ms)}
.ub-in-sheet{position:relative;display:flex;flex-direction:column;width:100%;max-width:780px;max-height:92vh;border-radius:16px;background:#141316;color:#fff;
  border:1px solid rgba(255,255,255,.16);box-shadow:0 24px 60px -20px rgba(0,0,0,.8);transform:translateY(16px);
  transition:transform var(--dur-panel,280ms) var(--ease-drawer,cubic-bezier(0.32,0.72,0,1))}
.ub-in-scrim.on .ub-in-sheet{transform:none}
.ub-in-scrim.out .ub-in-sheet{transform:translateY(16px);transition-duration:var(--dur-panel-out,200ms)}
.ub-in-head{display:flex;align-items:center;gap:10px;padding:14px 16px;border-bottom:1px solid rgba(255,255,255,.12)}
.ub-in-head h2{margin:0;font-size:17px;flex:1;min-width:0;overflow-wrap:anywhere}
.ub-in-body{overflow:auto;padding:14px 16px 20px;display:flex;flex-direction:column;gap:14px;-webkit-overflow-scrolling:touch}
.ub-in-foot{display:flex;flex-wrap:wrap;gap:8px;justify-content:flex-end;padding:12px 16px calc(12px + env(safe-area-inset-bottom,0px));border-top:1px solid rgba(255,255,255,.12)}
.ub-in-foot .grow{flex:1}
.ub-in-sheet .btn{min-height:44px}
.ub-in-sec{display:flex;flex-direction:column;gap:8px;padding:12px;border-radius:12px;background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.1)}
.ub-in-sec>h3{margin:0;font-size:14px;font-weight:700;display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.ub-in-sec>h3 small{font-weight:500;color:rgba(255,255,255,.7);font-size:12px}
.ub-in-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
.ub-in-grid .full{grid-column:1/-1}
.ub-in-f{display:flex;flex-direction:column;gap:4px;font-size:12.5px;color:rgba(255,255,255,.78);min-width:0}
.ub-in-sheet .input{background:#0e0d10;color:#fff;border:1px solid rgba(255,255,255,.22);border-radius:8px;padding:9px 11px;font:inherit;font-size:16px;width:100%;min-width:0;min-height:44px}
.ub-in-sheet textarea.input{min-height:84px;resize:vertical}
.ub-in-stages{display:flex;flex-wrap:wrap;gap:8px}
.ub-in-stages button{min-height:48px;padding:0 16px;border-radius:999px;border:1px solid rgba(255,255,255,.22);background:transparent;color:#fff;font:inherit;font-weight:700;cursor:pointer;
  transition:background-color var(--dur-press,120ms) var(--ease-out,cubic-bezier(0.23,1,0.32,1))}
.ub-in-stages button[aria-pressed="true"].requested{background:#3a3320;color:#ffd77a;border-color:#ffd77a}
.ub-in-stages button[aria-pressed="true"].scheduled{background:#1d2c47;color:#9cc3ff;border-color:#9cc3ff}
.ub-in-stages button[aria-pressed="true"].passed{background:#15301F;color:#9be3b8;border-color:#9be3b8}
.ub-in-stages button[aria-pressed="true"].failed{background:#4a1717;color:#ffb3b3;border-color:#ffb3b3}
.ub-in-stages button[aria-pressed="true"].partial{background:#47300f;color:#ffc98a;border-color:#ffc98a}
.ub-in-stages button[aria-pressed="true"].cancelled{background:#2a2930;color:#fff;border-color:#fff}
.ub-in-row{display:flex;flex-wrap:wrap;align-items:center;gap:8px;padding:8px 0;border-top:1px solid rgba(255,255,255,.08)}
.ub-in-row:first-of-type{border-top:0}
.ub-in-row .grow{flex:1 1 160px;min-width:0;overflow-wrap:anywhere}
.ub-in-row input[type=checkbox]{width:24px;height:24px;accent-color:#5ee69a;flex:none}
.ub-in-row .done{text-decoration:line-through;color:rgba(255,255,255,.6)}
.ub-in-files{display:flex;flex-wrap:wrap;gap:8px}
.ub-in-file{display:inline-flex;align-items:center;gap:6px;max-width:100%;min-height:40px;padding:4px 10px 4px 4px;border-radius:8px;background:#222127;color:#9cc3ff;text-decoration:none;font-size:13px}
.ub-in-file img{width:44px;height:44px;object-fit:cover;border-radius:6px;background:#000;flex:none}
.ub-in-file span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:200px}
.ub-in-acts{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
.ub-in-chain{display:flex;flex-direction:column}
.ub-in-chain button{display:flex;flex-wrap:wrap;align-items:center;gap:8px;text-align:left;min-height:48px;padding:8px 4px;border:0;border-top:1px solid rgba(255,255,255,.08);background:none;color:#fff;font:inherit;cursor:pointer}
.ub-in-chain button:first-child{border-top:0}
.ub-in-chain button[aria-current="true"]{font-weight:700}
.ub-in-err{background:#4a1717;color:#ffd0d0;border-radius:8px;padding:10px 12px;font-size:13.5px}
.ub-in-warn{background:#3a3320;color:#ffe6a6;border-radius:8px;padding:10px 12px;font-size:13.5px}
.ub-in-mut{color:rgba(255,255,255,.72);font-size:12.5px}
.ub-in-bar{display:flex;flex-wrap:wrap;gap:8px}
.ub-in-bar button{min-height:40px;padding:0 14px;border-radius:999px;border:1px solid rgba(255,255,255,.2);background:transparent;color:#fff;font:inherit;font-weight:600;cursor:pointer;
  transition:background-color var(--dur-press,120ms) var(--ease-out,cubic-bezier(0.23,1,0.32,1))}
.ub-in-bar button[aria-pressed="true"]{background:#2d6cdf;border-color:#2d6cdf}
.ub-in-bar button b{margin-left:6px;font-variant-numeric:tabular-nums}
@media (max-width:760px){
  #v-inspections .ub-in-cards{grid-template-columns:minmax(0,1fr)}
  #v-inspections .ub-in-add-top{display:none}
  /* one column of cards; "+ Inspection" stays above the phone's bottom menu (src/hub/nav.ts: 64 px bar, 10 px off the edge) */
  #v-inspections .ub-in-add-sticky{display:block;position:sticky;bottom:calc(82px + env(safe-area-inset-bottom,0px));z-index:3}
  #v-inspections .ub-in-add-sticky .btn{width:100%;min-height:52px;font-size:16px;box-shadow:0 10px 24px -10px rgba(0,0,0,.8)}
  .ub-in-scrim{padding:0;align-items:stretch}
  .ub-in-sheet{max-width:none;max-height:none;height:100%;border-radius:0;border:0}
  .ub-in-grid{grid-template-columns:minmax(0,1fr)}
  .ub-in-stages button{flex:1 1 30%}
}
@media (prefers-reduced-motion:reduce){.ub-in-scrim,.ub-in-sheet{transition:none!important;transform:none!important}}
</style>`;

const ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="3.5" width="14" height="17.5" rx="2.5"/><path d="M9 3.5v2h6v-2"/><path d="m8.5 12.5 2.2 2.2 4.8-4.8"/><path d="M8.5 18h7"/></svg>';

// The browser part, placed inside the page's main script (so it is part of the cached main file, no extra <script>).
const SCRIPT = `
/* ---------- Inspections (src/hub/inspections.ts, 0046) ---------- */
(function(){
"use strict";
var H = function(){ return window.__hubAPI || {}; };
// only real word keys are looked up (a key built from a stored value, like a step kind, falls back to the English)
var L = function(k, v, en){ var key = "hub.insp." + k, s = window.UBL && /^[A-Za-z0-9_.]+$/.test(key) ? window.UBL(key, v) : key; if (s !== key) return String(s);
  var t = en || k; if (v) Object.keys(v).forEach(function(x){ t = t.split("{" + x + "}").join(String(v[x])); }); return t; };
var LOC = function(){ return window.UB_LOCALE || "en-US"; };
var FILE = /^[0-9a-f]{32}$/;
var ACCEPT = ${JSON.stringify(ACCEPT_ALL)};
var STAGES = ["requested", "scheduled", "passed", "failed", "partial", "cancelled"];
var EN_ST = {requested:"Requested", scheduled:"Scheduled", passed:"Passed", failed:"Failed", partial:"Partial", cancelled:"Cancelled"};
var S2C = {requested:"tentative", scheduled:"scheduled", passed:"done", failed:"failed", partial:"failed", cancelled:"cancelled"};
var C2S = {tentative:"requested", scheduled:"scheduled", done:"passed", failed:"failed", cancelled:"cancelled"};
// the step each file box belongs to: [step kind, word key, English]
var SLOTS = [["request", "reqConf", "Request confirmation"], ["result", "card", "Inspection card / report"], ["correction", "notice", "Correction notice"], ["photo", "photos", "Photos"]];
var TYPES = ["Footing", "Foundation", "Under Slab Plumbing", "Framing", "Rough Electrical", "Rough Plumbing", "Rough Mechanical", "Gas Line", "Insulation",
  "Drywall Screw", "Fire Sprinkler", "Fire Alarm", "Elevator", "Soils", "Concrete", "Structural Steel", "SMPA Service", "Final Electrical", "Final Plumbing",
  "Final Mechanical", "Building Final", "Certificate of Occupancy"];
var KEYS = ["stage", "inspType", "permitNo", "agency", "inspector", "requestedDate", "window", "resultDate", "result", "corrections", "prevId", "nextId", "steps", "sources"];
var MAX = {inspType:120, agency:120, permitNo:60, window:80, result:500, title:140, location:200};
var st = {pid:null, evs:[], punch:[], loaded:false, err:false, unsub:[], sheet:null, dbp:null, ap:null, drawn:""};

function mk(tag, cls, text){ var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = String(text); return e; }
function clear(e){ while (e.firstChild) e.removeChild(e.firstChild); }
function toast(m){ try { H().toast(m); } catch(e){} }
function me(){ try { return (localStorage.getItem("ubp-me") || "").slice(0, 120) || "Staff"; } catch(e){ return "Staff"; } }
function pd(s){ var p = String(s || "").slice(0, 10).split("-"); return p.length === 3 ? new Date(+p[0], +p[1] - 1, +p[2]) : null; }
function iso(d){ var m = d.getMonth() + 1, x = d.getDate(); return d.getFullYear() + "-" + (m < 10 ? "0" : "") + m + "-" + (x < 10 ? "0" : "") + x; }
function today(){ try { return new Intl.DateTimeFormat("en-CA", {timeZone:"America/Denver", year:"numeric", month:"2-digit", day:"2-digit"}).format(new Date()); } catch(e){ return iso(new Date()); } }
function addDays(s, n){ var d = pd(s) || new Date(); d.setDate(d.getDate() + n); return iso(d); }
function fdate(s, long){ var d = pd(s); if (!d) return ""; try { return d.toLocaleDateString(LOC(), long ? {weekday:"short", month:"short", day:"numeric", year:"numeric"} : {month:"short", day:"numeric"}); } catch(e){ return String(s); } }
function realDate(s){ var d = pd(s); return !!d && /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(String(s)) && iso(d) === String(s); }
function https(u){ return typeof u === "string" && /^https:\\/\\/[^\\s]+$/i.test(u) && u.length <= 2000; }
function cut(s, n){ return String(s == null ? "" : s).trim().slice(0, n); }
function clone(o){ return JSON.parse(JSON.stringify(o || {})); }
function same(a, b){ return JSON.stringify(a === undefined ? null : a) === JSON.stringify(b === undefined ? null : b); }
function uid(p){ var a = new Uint8Array(8); crypto.getRandomValues(a); return p + "_" + Array.prototype.map.call(a, function(b){ return ("0" + b.toString(16)).slice(-2); }).join(""); }
function tc(s){ return String(s || "").replace(/\\b([a-z])/g, function(m){ return m.toUpperCase(); }); }
function stLabel(s){ return L("st." + s, null, EN_ST[s] || s); }
// the stage shown: the stored stage while it matches the calendar status; otherwise the status decides (old records, or
// someone changed the status on the calendar or in a daily log)
function stageOf(e){ var s = e && e.stage, c = (e && e.status) || "scheduled"; return s && S2C[s] === c ? s : (C2S[c] || "scheduled"); }
function isInsp(e){ return e && e.type === "inspection"; }
function byId(list, id){ for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i]; return null; }
// the re-inspection chain this one belongs to, oldest first (ids that lead nowhere or loop are ignored)
function chain(e, list){
  var out = [e], seen = {}, x = e; seen[e.id] = 1;
  while (x.prevId && !seen[x.prevId] && out.length < 20){ var p = byId(list, x.prevId); if (!p) break; seen[p.id] = 1; out.unshift(p); x = p; }
  x = e; while (x.nextId && !seen[x.nextId] && out.length < 20){ var n = byId(list, x.nextId); if (!n) break; seen[n.id] = 1; out.push(n); x = n; }
  return out;
}
// punch items made from corrections on this chain that are still open
function openPunch(e, list, punch){
  var ids = []; chain(e, list).forEach(function(c){ (c.corrections || []).forEach(function(k){ if (k && k.punchId) ids.push(k.punchId); }); });
  return punch.filter(function(p){ return ids.indexOf(p.id) >= 0 && p.status !== "done"; });
}
function corrOpen(e, punch){ return (e.corrections || []).filter(function(k){ if (!k || !String(k.t || "").trim()) return false; if (k.punchId){ var p = byId(punch, k.punchId); return p ? p.status !== "done" : !k.done; } return !k.done; }).length; }
function filesOf(e){ var n = 0; (e.steps || []).forEach(function(s){ n += (s.fileIds || []).length; }); return n; }
function attOf(e, id){ var a = (e.attachments || []).filter(function(x){ return x && x.id === id; })[0]; return a || {id:id, name:L("file", null, "File")}; }
function isPic(a){ return /^image\\//.test(a.contentType || "") || /\\.(jpe?g|png|webp|gif|heic)$/i.test(a.name || ""); }
function whenText(e){
  var s = stageOf(e), out = [];
  if (s === "requested") out.push(L("waitDate", null, "Waiting for a date") + (e.requestedDate ? " · " + L("reqOn", {date:fdate(e.requestedDate)}, "requested " + fdate(e.requestedDate)) : ""));
  else { if (e.date) out.push(fdate(e.date, true)); if (e.time) out.push(e.time); if (e.window) out.push(e.window); }
  if ((s === "passed" || s === "failed" || s === "partial") && e.resultDate && e.resultDate !== e.date) out.push(L("resultOn", {date:fdate(e.resultDate)}, "result " + fdate(e.resultDate)));
  return out.join(" · ");
}

// ---------- the page's data layer ----------
function dbP(){ if (!st.dbp) st.dbp = window.claude && window.claude.use ? window.claude.use("db") : Promise.reject(new Error("no data")); return st.dbp; }
function apP(){ if (!st.ap) st.ap = window.claude && window.claude.use ? window.claude.use("assets") : Promise.reject(new Error("no uploads")); return st.ap; }
function evPath(pid, id){ return "projects/" + pid + "/events/" + id; }
function watch(pid){
  st.unsub.forEach(function(u){ try { u(); } catch(e){} }); st.unsub = []; st.evs = []; st.punch = []; st.loaded = false; st.err = false;
  dbP().then(function(db){
    if (st.pid !== pid) return;
    st.unsub.push(db.collection("projects/" + pid + "/events").onSnapshot(function(s){ if (st.pid !== pid) return;
      st.evs = s.docs.map(function(x){ var d = Object.assign({}, x.data()); d.id = x.id; return d; }); st.loaded = true; changed(); }, function(){ st.loaded = true; st.err = true; changed(); }));
    st.unsub.push(db.collection("projects/" + pid + "/punch").onSnapshot(function(s){ if (st.pid !== pid) return;
      st.punch = s.docs.map(function(x){ var d = Object.assign({}, x.data()); d.id = x.id; return d; }); changed(); }, function(){}));
  }).catch(function(){ st.loaded = true; st.err = true; changed(); });
}
function changed(){ draw(); if (st.sheet) st.sheet.refresh(); wanted(); }
// an inspection asked for by All Projects (window.__ubInspOpen): opened once this project's inspections have arrived
function wanted(){
  var want = window.__ubInspOpen, s = sec(); if (!want || !st.loaded || !s || s.hidden) return;
  window.__ubInspOpen = null; if (byId(st.evs, want) && !(st.sheet && st.sheet.id === want)) openSheet(want);
}
// a change to an existing record: only the fields that changed (others' edits to other fields stay); a new record whole
function write(pid, id, rec, base){
  return dbP().then(function(db){
    var now = new Date().toISOString();
    if (!base){ var full = Object.assign({}, rec); delete full.id; full.createdAt = full.createdAt || now; full.updatedAt = now; return db.doc(evPath(pid, id)).set(full); }
    var patch = {};
    Object.keys(rec).forEach(function(k){ if (k !== "id" && k !== "updatedAt" && k !== "createdAt" && !same(rec[k], base[k])) patch[k] = rec[k]; });
    if (!Object.keys(patch).length) return null;
    patch.updatedAt = now;
    return db.doc(evPath(pid, id)).update(patch);
  });
}

// ---------- the calendar form keeps the inspection details (page fix "insp-keep") ----------
window.__ubInspKeep = function(out, d){
  if (!d) return out;
  KEYS.forEach(function(k){ if (d[k] !== undefined && out[k] === undefined) out[k] = d[k]; });
  // the calendar's copy of the record can be older than the stage the Inspections tab saved: an inspection always
  // gets the stage that matches the status picked on the calendar (the save is a merge, so a missing stage kept the old one)
  var insp = d.stage || out.type === "inspection" || d.type === "inspection";
  if (insp && out.status && S2C[out.stage] !== out.status) out.stage = C2S[out.status] || out.stage || "scheduled";
  return out;
};

// ---------- the list ----------
function sec(){ return document.getElementById("v-inspections"); }
function cardEl(e, list){
  var s = stageOf(e), b = mk("button", "ub-in-card"); b.type = "button"; b.setAttribute("data-insp", e.id);
  var top = mk("span", "ub-in-top"); top.appendChild(mk("span", "ub-in-chip " + s, stLabel(s)));
  if (e.prevId) top.appendChild(mk("span", "ub-in-tag", L("reinsp", null, "Re-inspection")));
  var co = corrOpen(e, st.punch); if (co) top.appendChild(mk("span", "ub-in-tag warn", L("nCorr", {n:co}, co + " corrections open")));
  b.appendChild(top);
  b.appendChild(mk("span", "t", e.title || e.inspType || L("untitled", null, "Inspection")));
  var w = whenText(e); if (w) b.appendChild(mk("span", "m", w));
  var meta = [e.permitNo ? L("permitShort", {n:e.permitNo}, "Permit " + e.permitNo) : "", e.agency || ""].filter(Boolean).join(" · ");
  if (meta) b.appendChild(mk("span", "m", meta));
  var who = e.inspector && e.inspector.name ? e.inspector.name : "";
  var nf = filesOf(e), tail = [who ? L("inspBy", {name:who}, "Inspector: " + who) : "", nf ? L("nFiles", {n:nf}, nf + " files") : ""].filter(Boolean).join(" · ");
  if (tail) b.appendChild(mk("span", "m", tail));
  b.addEventListener("click", function(){ openSheet(e.id); });
  return b;
}
function sortKey(e){ return (e.date || e.requestedDate || "9999") + (e.time || ""); }
function draw(){
  var s = sec(); if (!s || s.hidden || !st.pid || st.pid === H().COMPANY) return;
  var y = window.scrollY, list = st.evs.filter(isInsp), root = mk("div", "ub-in-stack");
  var bar = mk("div", "toolbar"), g = mk("div", "grow");
  g.appendChild(mk("h2", null, L("title", null, "Inspections")));
  g.appendChild(mk("span", "muted", L("intro", null, "Every inspection on this job: request, date, result, corrections and re-inspections. Same records as the calendar.")));
  bar.appendChild(g);
  var add = mk("button", "btn btn-primary ub-in-add-top", L("add", null, "+ Inspection")); add.type = "button"; add.addEventListener("click", function(){ openSheet(null); });
  bar.appendChild(add); root.appendChild(bar);
  if (!st.loaded) root.appendChild(mk("p", "ub-in-mut", L("loading", null, "Loading…")));
  else if (st.err && !list.length) root.appendChild(mk("div", "ub-in-err", L("failed", null, "Couldn't load the inspections. Try again.")));
  else if (!list.length){ var em = mk("div", "ub-in-empty"); em.appendChild(mk("h3", null, L("emptyH", null, "No inspections yet")));
    em.appendChild(mk("p", null, L("emptyP", null, "Add the first one when it is requested. It shows on the calendar too."))); root.appendChild(em); }
  else {
    var open = [], closed = [];
    list.forEach(function(e){ var k = stageOf(e); ((k === "requested" || k === "scheduled" || ((k === "failed" || k === "partial") && !e.nextId)) ? open : closed).push(e); });
    open.sort(function(a, b){ return sortKey(a).localeCompare(sortKey(b)); });
    closed.sort(function(a, b){ return sortKey(b).localeCompare(sortKey(a)); });
    [[open, L("gOpen", {n:open.length}, "Open (" + open.length + ")")], [closed, L("gDone", {n:closed.length}, "Done (" + closed.length + ")")]].forEach(function(gr){
      if (!gr[0].length) return; var box = mk("section", "ub-in-group"); box.appendChild(mk("h3", null, gr[1]));
      var cards = mk("div", "ub-in-cards"); gr[0].forEach(function(e){ cards.appendChild(cardEl(e, list)); }); box.appendChild(cards); root.appendChild(box); });
  }
  var sticky = mk("div", "ub-in-add-sticky"), sb = mk("button", "btn btn-primary", L("add", null, "+ Inspection")); sb.type = "button";
  sb.addEventListener("click", function(){ openSheet(null); }); sticky.appendChild(sb); root.appendChild(sticky);
  clear(s); s.appendChild(root); window.scrollTo({top:y, behavior:"instant"});
}

// ---------- the sheet (one inspection, every detail) ----------
function field(label, input, full){ var l = mk("label", "ub-in-f" + (full ? " full" : "")); l.appendChild(mk("span", null, label)); l.appendChild(input); return l; }
function inp(v, type, max){ var i = mk("input", "input"); i.type = type || "text"; i.value = v == null ? "" : String(v); if (max) i.maxLength = max; return i; }
function btn(text, cls, fn){ var b = mk("button", "btn" + (cls ? " " + cls : ""), text); b.type = "button"; if (fn) b.addEventListener("click", fn); return b; }
function blank(){
  var t = today();
  return {type:"inspection", title:"", inspType:"", date:t, time:"", endDate:"", status:"tentative", stage:"requested", who:"", location:"", notes:"", source:"",
    permitNo:"", agency:"", inspector:{name:"", phone:"", email:""}, requestedDate:t, window:"", resultDate:"", result:"", corrections:[], steps:[], sources:[], attachments:[]};
}
function openSheet(id, fresh){
  var pid = st.pid; if (!pid) return;
  var base = id ? byId(st.evs, id) : null; if (id && !base && !fresh) { toast(L("gone", null, "That inspection was deleted.")); return; }
  if (st.sheet) st.sheet.close(true);
  // fresh = a record just saved here (a re-inspection) that the live list hasn't brought back yet
  var isNew = !base && !fresh, eid = id || uid("ev"), w = base ? clone(base) : clone(fresh || blank());
  if (!w.inspector || typeof w.inspector !== "object") w.inspector = {name:"", phone:"", email:""};
  ["corrections", "steps", "sources", "attachments"].forEach(function(k){ if (!Array.isArray(w[k])) w[k] = []; });
  w.stage = stageOf(w); if (!w.type) w.type = "inspection";
  var saved = isNew ? null : clone(base || fresh), busy = false, opener = document.activeElement;
  var scrim = mk("div", "ub-in-scrim"), sh = mk("div", "ub-in-sheet"); sh.setAttribute("role", "dialog"); sh.setAttribute("aria-modal", "true"); sh.id = "ub-in-sheet";
  var head = mk("div", "ub-in-head"), h2 = mk("h2"); h2.id = "ub-in-h"; sh.setAttribute("aria-labelledby", "ub-in-h");
  var x = btn("✕", "btn-ghost", function(){ close(); }); x.setAttribute("aria-label", L("close", null, "Close"));
  head.appendChild(h2); head.appendChild(x);
  var body = mk("div", "ub-in-body"), foot = mk("div", "ub-in-foot"); sh.appendChild(head); sh.appendChild(body); sh.appendChild(foot); scrim.appendChild(sh);
  scrim.addEventListener("click", function(ev){ if (ev.target === scrim) close(); });
  var keys = function(ev){ if (ev.key === "Escape"){ ev.stopPropagation(); close(); } };
  document.addEventListener("keydown", keys, true);
  document.body.appendChild(scrim);
  requestAnimationFrame(function(){ scrim.classList.add("on"); });
  var err = mk("div", "ub-in-err"); err.hidden = true; err.id = "ub-in-err";

  function close(now){
    document.removeEventListener("keydown", keys, true);
    if (st.sheet === api) st.sheet = null;
    if (now || matchMedia("(prefers-reduced-motion: reduce)").matches){ scrim.remove(); }
    else { scrim.classList.add("out"); setTimeout(function(){ scrim.remove(); }, 220); }
    try { if (opener && opener.focus) opener.focus(); } catch(e){}
  }
  function say(m){ err.textContent = m; err.hidden = !m; if (m) try { err.scrollIntoView({block:"nearest"}); } catch(e){} }
  // the record as it will be saved (lengths cut to the database's limits; status follows the stage)
  function out(){
    var o = clone(w);
    o.title = tc(cut(o.title, MAX.title)) || (o.inspType ? tc(cut(o.inspType, 100)) + " " + L("suffix", null, "Inspection") : "");
    ["inspType", "agency", "permitNo", "window", "result", "location"].forEach(function(k){ o[k] = cut(o[k], MAX[k]); });
    o.inspector = {name:cut(o.inspector.name, 120), phone:cut(o.inspector.phone, 40), email:cut(o.inspector.email, 200)};
    o.corrections = o.corrections.filter(function(k){ return cut(k.t, 500) || k.punchId; }).slice(0, 50).map(function(k){ var c = {t:cut(k.t, 500), done:!!k.done}; if (k.punchId) c.punchId = k.punchId; return c; });
    o.steps = o.steps.slice(-30); o.sources = o.sources.filter(https).slice(0, 20);
    if (o.stage === "requested"){ if (!o.requestedDate) o.requestedDate = today(); if (!o.date) o.date = o.requestedDate; }
    if ((o.stage === "passed" || o.stage === "failed" || o.stage === "partial") && !o.resultDate) o.resultDate = today();
    o.status = S2C[o.stage] || "scheduled";
    if (!o.who && o.inspector.name) o.who = o.inspector.name;
    return o;
  }
  function check(o){
    var e = [];
    if (!o.title) e.push(L("needTitle", null, "Give the inspection a type or a title."));
    if (!o.date) e.push(L("needDate", null, "Pick the inspection date."));
    ["date", "requestedDate", "resultDate"].forEach(function(k){ if (o[k] && !realDate(o[k])) e.push(L("badDate", null, "That date isn't a real date.")); });
    if (o.inspector.email && !/^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$/.test(o.inspector.email)) e.push(L("badEmail", null, "The inspector's email doesn't look right."));
    return e;
  }
  // saves what is on the sheet now; resolves to true when saved
  function save(quiet){
    if (busy) return Promise.resolve(false);
    var o = out(), e = check(o); if (e.length){ say(e.join(" ")); return Promise.resolve(false); }
    say(""); busy = true;
    return write(pid, eid, o, saved).then(function(){ busy = false; saved = clone(o); isNew = false; if (!quiet) toast(L("saved", null, "Inspection saved")); paint(); return true; })
      .catch(function(x){ busy = false; say(L("cantSave", null, "Couldn't save: ") + ((x && x.message) || "")); return false; });
  }
  function addStep(kind, extra){
    var s = Object.assign({kind:kind, date:today(), by:me()}, extra || {});
    w.steps.push(s); if (w.steps.length > 30) w.steps = w.steps.slice(-30); return s;
  }
  function setStage(s){
    if (s === w.stage) return;
    if (s === "passed"){
      var op = openPunch(Object.assign({}, w, {id:eid}), st.evs, st.punch);
      if (op.length){
        var why = prompt(L("overrideAsk", {n:op.length}, op.length + " punch items from the corrections are still open. Mark it passed anyway? Say why:"), "");
        if (!why || !why.trim()) { toast(L("notPassed", null, "Not marked passed: finish the punch items first, or give a reason.")); paint(); return; }
        addStep("result", {date:w.resultDate || today(), note:cut(L("overrideNote", {why:why.trim()}, "Passed with open corrections: " + why.trim()), 300)});
        w.stage = s; if (!w.resultDate) w.resultDate = today(); paint(); return;
      }
    }
    var kind = s === "requested" ? "request" : s === "scheduled" ? "schedule" : s === "cancelled" ? null : "result";
    w.stage = s;
    if (kind) addStep(kind, {date:kind === "request" ? (w.requestedDate || today()) : kind === "schedule" ? today() : (w.resultDate || today())});
    if (kind === "result" && !w.resultDate) w.resultDate = today();
    paint();
  }
  function slotStep(kind){ for (var i = w.steps.length - 1; i >= 0; i--) if (w.steps[i].kind === kind && (w.steps[i].fileIds || []).length < 20) return w.steps[i]; return addStep(kind, {fileIds:[]}); }
  function upload(kind, files, ui){
    files = Array.prototype.slice.call(files || []); if (!files.length) return;
    var o = out(), e = check(o); if (e.length){ say(e.join(" ")); return; }
    ui.textContent = L("uploading", null, "Uploading…");
    apP().then(function(assets){
      var chainP = Promise.resolve(), n = 0;
      files.slice(0, 20).forEach(function(f){ chainP = chainP.then(function(){ return assets.upload(f, {money:false, onProgress:function(p){ ui.textContent = L("uploadingP", {p:Math.round(p * 100)}, "Uploading… " + Math.round(p * 100) + "%"); }}).then(function(r){
        var s = slotStep(kind); s.fileIds = (s.fileIds || []).concat([r.id]); s.date = s.date || today();
        w.attachments.push({id:r.id, url:"/_blob/" + r.id, name:r.name || f.name, contentType:r.contentType || f.type, size:r.sizeBytes || f.size, added:today(), by:me()}); n++;
      }); }); });
      return chainP.then(function(){ return save(true); }).then(function(ok){ ui.textContent = ""; if (ok) toast(L("added", {n:n}, n + " added")); });
    }).catch(function(x){ ui.textContent = ""; say(L("upFail", null, "The upload didn't work: ") + ((x && x.message) || "")); paint(); });
  }
  function makePunch(){
    var todo = w.corrections.filter(function(k){ return cut(k.t, 500) && !k.punchId && !k.done; });
    if (!todo.length){ toast(L("noneToMake", null, "Every open correction already has a punch item.")); return; }
    save(true).then(function(ok){
      if (!ok) return;
      return dbP().then(function(db){
        var now = new Date().toISOString(), max = 0; st.punch.forEach(function(p){ if ((+p.order || 0) > max) max = +p.order || 0; });
        var t = w.title || out().title, from = L("fromInsp", {title:t, date:fdate(w.resultDate || w.date, true)}, "From " + t + " (" + fdate(w.resultDate || w.date, true) + ")");
        todo.forEach(function(k){
          var id = uid("pi"); k.punchId = id;
          db.doc("projects/" + pid + "/punch/" + id).set({title:tc(cut(k.t, 200)), status:"todo", location:cut(w.location, 200), assignees:[], priority:"high", due:"", endDate:"", description:from,
            checklist:[], attachments:[], photoLinks:[], links:{estimates:[], documents:[], invoices:[], changeOrders:[], events:[eid]}, comments:[],
            activity:[{at:now, who:me(), what:"Created from inspection corrections"}], order:++max, createdAt:now, updatedAt:now, createdBy:me()});
        });
        return save(true).then(function(ok2){ if (ok2) toast(L("madePunch", {n:todo.length}, todo.length + " punch items made")); });
      });
    });
  }
  function reinspect(){
    save(true).then(function(ok){
      if (!ok) return;
      // the same title with "Re-Inspection" at the end ("Framing Inspection" → "Framing Re-Inspection")
      var o = out(), nid = uid("ev"), t = today(), name = String(o.title || "").replace(/\\s*(re-?)?inspecci[oó]n$|\\s*(re-)?inspection$/i, "") || tc(cut(o.inspType, 100));
      var n = {type:"inspection", title:cut(name + " " + L("reSuffix", null, "Re-Inspection"), MAX.title), inspType:o.inspType, date:t, time:"", endDate:"", status:"tentative", stage:"requested",
        who:o.who || "", location:o.location || "", notes:"", source:"", permitNo:o.permitNo, agency:o.agency, inspector:clone(o.inspector), requestedDate:t, window:"",
        resultDate:"", result:"", corrections:[], prevId:eid, steps:[{kind:"request", date:t, by:me()}], sources:[], attachments:[]};
      return write(pid, nid, n, null).then(function(){
        w.nextId = nid; return save(true);
      }).then(function(){ toast(L("reMade", null, "Re-inspection requested")); close(true); setTimeout(function(){ openSheet(nid, n); }, 60); });
    });
  }
  function fileChip(e, id){
    var a = attOf(e, id), l = mk("a", "ub-in-file"); l.href = "/_blob/" + id; l.target = "_blank"; l.rel = "noopener";
    if (isPic(a)){ var im = mk("img"); im.alt = ""; im.loading = "lazy"; im.src = window.ubT ? window.ubT("/_blob/" + id) : "/_blob/" + id; l.appendChild(im); }
    l.appendChild(mk("span", null, a.name || L("file", null, "File"))); return l;
  }
  function sourceBtn(u){ var a = mk("a", "btn btn-sm", L("source", null, "Source ↗")); a.href = u; a.target = "_blank"; a.rel = "noopener noreferrer"; a.title = L("origEmail", null, "Original email"); return a; }

  function paint(){
    var y = body.scrollTop, cur = Object.assign({}, w, {id:eid}), list = st.evs;
    h2.textContent = isNew ? L("addTitle", null, "Add Inspection") : (w.title || L("untitled", null, "Inspection"));
    clear(body); clear(foot); body.appendChild(err);
    // stage
    var s1 = mk("section", "ub-in-sec"); s1.appendChild(mk("h3", null, L("stage", null, "Stage")));
    var stg = mk("div", "ub-in-stages"); stg.setAttribute("role", "group"); stg.setAttribute("aria-label", L("stage", null, "Stage"));
    STAGES.forEach(function(s){ var b = btn(stLabel(s), s, function(){ setStage(s); }); b.className = s; b.setAttribute("aria-pressed", String(w.stage === s)); b.setAttribute("data-stage", s); stg.appendChild(b); });
    s1.appendChild(stg);
    var op = openPunch(cur, list, st.punch);
    if (op.length && w.stage !== "passed" && w.prevId) s1.appendChild(mk("div", "ub-in-warn", L("openPunchWarn", {n:op.length}, op.length + " punch items from the last inspection are still open.")));
    if ((w.stage === "failed" || w.stage === "partial") && !w.nextId && !isNew) s1.appendChild(btn(L("reinspect", null, "Request re-inspection"), "btn-primary", reinspect));
    body.appendChild(s1);
    // details
    var s2 = mk("section", "ub-in-sec"); s2.appendChild(mk("h3", null, L("details", null, "Details")));
    var gr = mk("div", "ub-in-grid");
    var ty = inp(w.inspType, "text", MAX.inspType); ty.setAttribute("list", "ub-in-types"); ty.id = "ub-in-type";
    var dl = document.getElementById("ub-in-types"); if (!dl){ dl = mk("datalist"); dl.id = "ub-in-types"; TYPES.forEach(function(t){ var o = mk("option"); o.value = t; dl.appendChild(o); }); document.body.appendChild(dl); }
    ty.addEventListener("input", function(){ w.inspType = ty.value; });
    gr.appendChild(field(L("type", null, "Inspection type"), ty));
    var ti = inp(w.title, "text", MAX.title); ti.id = "ub-in-title"; ti.placeholder = L("titlePh", null, "e.g. Framing Inspection"); ti.addEventListener("input", function(){ w.title = ti.value; });
    gr.appendChild(field(L("titleL", null, "Title"), ti));
    var pn = inp(w.permitNo, "text", MAX.permitNo); pn.id = "ub-in-permit"; pn.addEventListener("input", function(){ w.permitNo = pn.value; }); gr.appendChild(field(L("permit", null, "Permit #"), pn));
    var ag = inp(w.agency, "text", MAX.agency); ag.id = "ub-in-agency"; ag.placeholder = L("agencyPh", null, "e.g. Town of Telluride"); ag.addEventListener("input", function(){ w.agency = ag.value; }); gr.appendChild(field(L("agency", null, "Agency"), ag));
    var rq = inp(w.requestedDate, "date"); rq.id = "ub-in-req"; rq.addEventListener("change", function(){ w.requestedDate = rq.value; }); gr.appendChild(field(L("requested", null, "Requested on"), rq));
    var dt = inp(w.date, "date"); dt.id = "ub-in-date"; dt.addEventListener("change", function(){ w.date = dt.value; if (dt.value && w.stage === "requested") setStage("scheduled"); });
    gr.appendChild(field(L("date", null, "Inspection date"), dt));
    var tm = inp(w.time, "time"); tm.id = "ub-in-time"; tm.addEventListener("change", function(){ w.time = tm.value; }); gr.appendChild(field(L("time", null, "Time"), tm));
    var wi = inp(w.window, "text", MAX.window); wi.id = "ub-in-window"; wi.placeholder = L("windowPh", null, "e.g. 8 am – noon"); wi.addEventListener("input", function(){ w.window = wi.value; }); gr.appendChild(field(L("window", null, "Window"), wi));
    var lo = inp(w.location, "text", MAX.location); lo.addEventListener("input", function(){ w.location = lo.value; }); gr.appendChild(field(L("location", null, "Location"), lo, true));
    s2.appendChild(gr); body.appendChild(s2);
    // inspector
    var s3 = mk("section", "ub-in-sec"); s3.appendChild(mk("h3", null, L("inspector", null, "Inspector")));
    var g3 = mk("div", "ub-in-grid");
    var nm = inp(w.inspector.name, "text", 120); nm.id = "ub-in-iname"; nm.autocomplete = "off"; nm.addEventListener("input", function(){ w.inspector.name = nm.value; }); g3.appendChild(field(L("iName", null, "Name"), nm));
    var ph = inp(w.inspector.phone, "tel", 40); ph.id = "ub-in-iphone"; ph.addEventListener("input", function(){ w.inspector.phone = ph.value; }); g3.appendChild(field(L("iPhone", null, "Phone"), ph));
    var em = inp(w.inspector.email, "email", 200); em.id = "ub-in-iemail"; em.addEventListener("input", function(){ w.inspector.email = em.value; }); g3.appendChild(field(L("iEmail", null, "Email"), em, true));
    s3.appendChild(g3);
    var tel = String(w.inspector.phone || "").replace(/[^0-9+]/g, "");
    if (tel.length >= 7 && saved && same(w.inspector, saved.inspector)){ var ca = mk("a", "btn btn-sm", L("call", null, "Call")); ca.href = "tel:" + tel; var ac = mk("div", "ub-in-acts"); ac.appendChild(ca); s3.appendChild(ac); }
    body.appendChild(s3);
    // result
    var s4 = mk("section", "ub-in-sec"); s4.appendChild(mk("h3", null, L("resultH", null, "Result")));
    var g4 = mk("div", "ub-in-grid");
    var rd = inp(w.resultDate, "date"); rd.id = "ub-in-rdate"; rd.addEventListener("change", function(){ w.resultDate = rd.value; }); g4.appendChild(field(L("resultDate", null, "Result date"), rd));
    var rt = mk("textarea", "input"); rt.id = "ub-in-result"; rt.maxLength = 500; rt.value = w.result || ""; rt.addEventListener("input", function(){ w.result = rt.value; }); g4.appendChild(field(L("result", null, "Result"), rt, true));
    s4.appendChild(g4); body.appendChild(s4);
    // corrections
    var s5 = mk("section", "ub-in-sec"); var h5 = mk("h3", null, L("corrections", null, "Corrections required"));
    var nOpen = corrOpen(cur, st.punch); if (w.corrections.length) h5.appendChild(mk("small", null, L("nOpenOf", {n:nOpen, t:w.corrections.length}, nOpen + " open of " + w.corrections.length)));
    s5.appendChild(h5);
    var cl = mk("div");
    w.corrections.forEach(function(k, i){
      var r = mk("div", "ub-in-row"), cb = mk("input"); cb.type = "checkbox"; var p = k.punchId ? byId(st.punch, k.punchId) : null;
      cb.checked = p ? p.status === "done" : !!k.done; cb.disabled = !!p; cb.setAttribute("aria-label", L("corrDone", null, "Done"));
      cb.addEventListener("change", function(){ k.done = cb.checked; paint(); });
      var t = mk("span", "grow" + (cb.checked ? " done" : ""), k.t); r.appendChild(cb); r.appendChild(t);
      if (k.punchId){ var pb = btn(p ? (p.status === "done" ? L("punchDone", null, "Punch item: done") : L("punchOpen", null, "Punch item: open")) : L("punchGone", null, "Punch item removed"), "btn-sm", function(){ if (p){ close(true); H().openAt && H().openAt(pid, "punch", k.punchId); } }); r.appendChild(pb); }
      else { var rm = btn("✕", "btn-sm btn-ghost", function(){ w.corrections.splice(i, 1); paint(); }); rm.setAttribute("aria-label", L("remove", null, "Remove")); r.appendChild(rm); }
      cl.appendChild(r);
    });
    s5.appendChild(cl);
    if (w.corrections.length < 50){
      var ar = mk("div", "ub-in-acts"), ci = inp("", "text", 500); ci.id = "ub-in-corr"; ci.placeholder = L("corrPh", null, "Add a correction from the notice"); ci.style.flex = "1 1 220px";
      var addC = function(){ var v = cut(ci.value, 500); if (!v) return; w.corrections.push({t:v, done:false}); paint(); var n = document.getElementById("ub-in-corr"); if (n) n.focus(); };
      ci.addEventListener("keydown", function(ev){ if (ev.key === "Enter"){ ev.preventDefault(); addC(); } });
      ar.appendChild(ci); ar.appendChild(btn(L("addCorr", null, "Add"), "btn-sm", addC)); s5.appendChild(ar);
    }
    if (w.corrections.some(function(k){ return cut(k.t, 500) && !k.punchId && !k.done; })) { var mp = btn(L("makePunch", null, "Make punch items"), "", makePunch); mp.id = "ub-in-mkpunch"; s5.appendChild(mp); }
    body.appendChild(s5);
    // files per step
    var s6 = mk("section", "ub-in-sec"); s6.appendChild(mk("h3", null, L("files", null, "Files and proof")));
    SLOTS.forEach(function(sl){
      var box = mk("div", "ub-in-row"); box.setAttribute("data-slot", sl[0]); var lab = mk("div", "grow"); lab.appendChild(mk("b", null, L(sl[1], null, sl[2])));
      var steps = w.steps.filter(function(s){ return s.kind === sl[0]; }), files = mk("div", "ub-in-files"), srcs = [];
      steps.forEach(function(s){ (s.fileIds || []).forEach(function(id){ if (FILE.test(id)) files.appendChild(fileChip(w, id)); }); if (https(s.source) && srcs.indexOf(s.source) < 0) srcs.push(s.source); });
      if (files.childNodes.length) lab.appendChild(files); else lab.appendChild(mk("div", "ub-in-mut", L("noFile", null, "No file yet")));
      box.appendChild(lab);
      var acts = mk("div", "ub-in-acts"), prog = mk("span", "ub-in-mut");
      var fi = mk("input"); fi.type = "file"; fi.multiple = true; fi.accept = ACCEPT; fi.hidden = true; fi.setAttribute("data-file", sl[0]); fi.addEventListener("change", function(){ upload(sl[0], fi.files, prog); });
      var cam = mk("input"); cam.type = "file"; cam.accept = "image/*"; cam.setAttribute("capture", "environment"); cam.hidden = true; cam.setAttribute("data-cam", sl[0]); cam.addEventListener("change", function(){ upload(sl[0], cam.files, prog); });
      acts.appendChild(fi); acts.appendChild(cam);
      acts.appendChild(btn(L("takePhoto", null, "Take photo"), "btn-sm", function(){ cam.click(); }));
      acts.appendChild(btn(L("addFile", null, "Add file"), "btn-sm", function(){ fi.click(); }));
      srcs.forEach(function(u){ acts.appendChild(sourceBtn(u)); });
      acts.appendChild(btn(L("addSource", null, "Email link"), "btn-sm btn-ghost", function(){
        var u = prompt(L("sourceAsk", null, "Paste the link to the original email (https://…):"), ""); if (u === null) return; u = u.trim();
        if (!https(u)){ toast(L("badSource", null, "The link must start with https://")); return; }
        var s = null; for (var i = w.steps.length - 1; i >= 0; i--) if (w.steps[i].kind === sl[0]){ s = w.steps[i]; break; }
        if (!s) s = addStep(sl[0]); s.source = u; if (w.sources.indexOf(u) < 0 && w.sources.length < 20) w.sources.push(u); paint();
      }));
      acts.appendChild(prog); box.appendChild(acts); s6.appendChild(box);
    });
    body.appendChild(s6);
    // history: the re-inspection chain, then the steps
    var ch = chain(cur, list.concat(isNew ? [cur] : []).filter(function(e, i, a){ return a.indexOf(e) === i; }));
    var s7 = mk("section", "ub-in-sec"); s7.appendChild(mk("h3", null, L("history", null, "History")));
    if (ch.length > 1){
      var cw = mk("div", "ub-in-chain"); cw.setAttribute("aria-label", L("chain", null, "Inspection and re-inspections"));
      ch.forEach(function(c){ var k = c.id === eid ? w.stage : stageOf(c), b = mk("button"); b.type = "button";
        b.appendChild(mk("span", "ub-in-chip " + k, stLabel(k))); b.appendChild(mk("span", null, (c.id === eid ? (w.title || c.title) : c.title) || L("untitled", null, "Inspection")));
        b.appendChild(mk("span", "ub-in-mut", fdate(c.resultDate || c.date || c.requestedDate, true)));
        if (c.id === eid) b.setAttribute("aria-current", "true"); else b.addEventListener("click", function(){ openSheet(c.id); });
        cw.appendChild(b); });
      s7.appendChild(cw);
    }
    var steps = w.steps.slice().reverse();
    if (!steps.length) s7.appendChild(mk("div", "ub-in-mut", L("noSteps", null, "Nothing recorded yet.")));
    steps.forEach(function(s){
      var r = mk("div", "ub-in-row"), t = mk("div", "grow");
      t.appendChild(mk("b", null, L("k." + s.kind, null, {request:"Requested", schedule:"Scheduled", result:"Result", correction:"Correction notice", photo:"Photos"}[s.kind] || s.kind)));
      t.appendChild(mk("div", "ub-in-mut", [fdate(s.date, true), s.by || "", (s.fileIds || []).length ? L("nFiles", {n:s.fileIds.length}, s.fileIds.length + " files") : ""].filter(Boolean).join(" · ")));
      if (s.note) t.appendChild(mk("div", null, s.note));
      r.appendChild(t); if (https(s.source)) r.appendChild(sourceBtn(s.source)); s7.appendChild(r);
    });
    body.appendChild(s7);
    // footer
    if (!isNew){ var cal = btn(L("onCalendar", null, "Open on calendar"), "btn-ghost", function(){ close(true); try { H().openAt(pid, "calendar", ""); } catch(e){} }); foot.appendChild(cal); }
    foot.appendChild(mk("span", "grow"));
    foot.appendChild(btn(L("cancel", null, "Cancel"), "", function(){ close(); }));
    var sv = btn(isNew ? L("addTitle", null, "Add Inspection") : L("save", null, "Save"), "btn-primary", function(){ save(false).then(function(ok){ if (ok) close(); }); }); sv.id = "ub-in-save";
    foot.appendChild(sv);
    body.scrollTop = y;
  }
  var api = {id:eid, close:close, refresh:function(){
    // someone else saved this inspection: take their fields where this sheet has no unsaved change
    var now = byId(st.evs, eid); if (!now || !saved) return;
    var a = document.activeElement, typing = a && sh.contains(a) && /^(INPUT|TEXTAREA)$/.test(a.tagName);
    Object.keys(now).forEach(function(k){ if (k !== "id" && same(w[k], saved[k]) && !same(now[k], saved[k])) w[k] = clone(now[k]); });
    saved = clone(now); delete saved.id; w.stage = stageOf(Object.assign({}, now, {stage:w.stage && S2C[w.stage] === now.status ? w.stage : now.stage}));
    if (!typing) paint();
  }};
  st.sheet = api; paint();
  setTimeout(function(){ var f = document.getElementById(isNew ? "ub-in-type" : "ub-in-save"); try { if (f) f.focus({preventScroll:true}); } catch(e){} }, 60);
}

// the page calls this on every render (src/hub/page.ts render())
window.__ubInsp = function(pid, view){
  if (!pid || pid === H().COMPANY){ if (st.sheet) st.sheet.close(true); return; }
  if (st.pid !== pid){ if (st.sheet) st.sheet.close(true); st.pid = pid; watch(pid); }
  if (view === "inspections") setTimeout(function(){ draw(); wanted(); }, 0);
};

// ---------- All Projects: one list across jobs (src/hub/allprojects.ts calls this) ----------
var allF = "all";
(window.__ubAllTabs = window.__ubAllTabs || {}).inspections = function(c){
  var t = today(), wk = addDays(t, 6), rows = [];
  c.projects.forEach(function(p){ var d = c.data.company[p.id] || {}, evs = d.events || [], pu = d.punch || [];
    evs.forEach(function(e){ if (isInsp(e)) rows.push({p:p, e:e, s:stageOf(e), open:corrOpen(e, pu)}); }); });
  // closed projects (0052, hidden from All Projects): only inspections still open — waiting, scheduled, or failed with
  // corrections still open
  (c.hidden || []).forEach(function(p){ var d = c.data.company[p.id] || {}, evs = d.events || [], pu = d.punch || [];
    evs.forEach(function(e){ if (!isInsp(e)) return; var s = stageOf(e), o = corrOpen(e, pu);
      if (s === "requested" || s === "scheduled" || ((s === "failed" || s === "partial") && o > 0)) rows.push({p:p, e:e, s:s, open:o}); }); });
  var F = {
    all: function(){ return true; },
    wait: function(r){ return r.s === "requested"; },
    week: function(r){ return r.s === "scheduled" && !!r.e.date && r.e.date >= t && r.e.date <= wk; },
    failed: function(r){ return (r.s === "failed" || r.s === "partial") && r.open > 0; },
    nores: function(r){ return r.s === "scheduled" && !!r.e.date && r.e.date < t; }
  };
  var NAMES = [["all", L("fAll", null, "All")], ["wait", L("fWait", null, "Waiting for a date")], ["week", L("fWeek", null, "This week")], ["failed", L("fFailed", null, "Failed with open corrections")], ["nores", L("fNoRes", null, "No result yet")]];
  if (!F[allF]) allF = "all";
  var fr = document.createDocumentFragment();
  fr.appendChild(c.head(rows.length ? L("allLead", {n:rows.length}, rows.length + " inspections across every job. Tap one to open it.") : L("allNone", null, "No inspections on any job yet.")));
  var bar = mk("div", "ub-in-bar"); bar.setAttribute("role", "group"); bar.setAttribute("aria-label", L("filter", null, "Show"));
  NAMES.forEach(function(n){ var b = mk("button", null, n[1]); b.type = "button"; b.setAttribute("data-insp-f", n[0]); b.setAttribute("aria-pressed", String(allF === n[0]));
    b.appendChild(mk("b", null, rows.filter(F[n[0]]).length)); b.addEventListener("click", function(){ allF = n[0]; c.redraw(); }); bar.appendChild(b); });
  fr.appendChild(bar);
  var list = rows.filter(F[allF]);
  list.sort(function(a, b){ var oa = a.s === "requested" || a.s === "scheduled" ? 0 : 1, ob = b.s === "requested" || b.s === "scheduled" ? 0 : 1;
    return oa - ob || (oa ? sortKey(b.e).localeCompare(sortKey(a.e)) : sortKey(a.e).localeCompare(sortKey(b.e))); });
  var box = mk("div", "panel ub-all-list");
  list.slice(0, 300).forEach(function(r){
    var b = c.row(r.p, {t:r.e.title || r.e.inspType || L("untitled", null, "Inspection"), s:[stLabel(r.s), whenText(r.e), r.e.agency || "", r.open ? L("nCorr", {n:r.open}, r.open + " corrections open") : ""].filter(Boolean).join(" · ")}, r.e.id);
    b.setAttribute("data-insp-row", r.s); b.addEventListener("click", function(){ window.__ubInspOpen = r.e.id; }, true);
    box.appendChild(b); });
  if (!list.length) box.appendChild(mk("p", "ub-all-empty", L("allEmpty", null, "Nothing here right now.")));
  fr.appendChild(box);
  return fr;
};
})();
`;

type Fix = { name: string; find: string; replace: string };
const RENDER = "function render(){\n  try { topSync(); } catch(e){}";
const BEFORE_CLOSEOUT = '<button class="tab side-btn" role="tab" data-tab="closeout"';
const CLOSEOUT_SEC = '<section id="v-closeout" class="stack" hidden></section>';
const SCRIPT_MARK = "/* ---------- change orders ---------- */";
// the calendar's form (openEvent) builds the record from its own boxes; this keeps the inspection details on it
const EVENT_KEEP = "if (d.autoAt) out.autoAt = d.autoAt; if (d.sourceDate) out.sourceDate = d.sourceDate;";

export const INSPECTIONS_FIXES: Fix[] = [
  // after Daily Log (src/hub/dailylog.ts, applied just before this in src/hub/bundle.ts)
  { name: "insp-tab-list", find: '"dailylog","closeout"', replace: '"dailylog","inspections","closeout"' },
  {
    name: "insp-tab-button",
    find: BEFORE_CLOSEOUT,
    replace: `<button class="tab side-btn" role="tab" data-tab="inspections" aria-selected="false" aria-label="Inspections" type="button">${ICON}<span class="side-lbl">Inspections</span></button>\n    ${BEFORE_CLOSEOUT}`,
  },
  { name: "insp-section", find: CLOSEOUT_SEC, replace: `${STYLE}<section id="v-inspections" class="stack" hidden></section>${CLOSEOUT_SEC}` },
  { name: "insp-render-hook", find: RENDER, replace: RENDER + "\n  try { if (window.__ubInsp) window.__ubInsp(pid, view); } catch(e){}" },
  { name: "insp-keep", find: EVENT_KEEP, replace: EVENT_KEEP + " try { if (window.__ubInspKeep) window.__ubInspKeep(out, d); } catch(e){}" },
  { name: "insp-script", find: SCRIPT_MARK, replace: SCRIPT + "\n" + SCRIPT_MARK },
];

// All fixes or none: if any text moved, the Hub loads exactly as before (no Inspections tab).
export function withInspections(html: string): string {
  let out = html;
  for (const f of INSPECTIONS_FIXES) {
    if (out.split(f.find).length - 1 !== 1) return html;
    out = out.replace(f.find, () => f.replace);
  }
  return out;
}
