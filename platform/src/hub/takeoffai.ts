// "AI takeoff" on Estimate / Takeoff (estimator Phase 4, option A; owner OK 2026-12-09; migration 0044; runbook
// docs/runbooks/takeoff-worker.md; DATA-MAP §8ai).
//  - "Upload plans (PDF)" drop zone (owner OK 2026-12-10; no migration): owner / admin / office drop a plan set PDF (and,
//    if they like, a spec book PDF) right on the page. pdf.js (bundled, /vendor/pdfjs-4.10.38) counts the pages first and
//    sets over 120 pages are refused with a plain message. A short card asks "Which job is this for?": New bid (name and
//    address from the file name, editable) or, when a project is picked in the page's dropdown, that project; "Pick an
//    existing project" switches. Start takeoff then runs these steps, each saying plainly which one failed, and "Try
//    again" carries on from the step that failed (nothing done twice; the same document is reused):
//      1. New bid only: the Hub project, the same record the page's "New project" writes (hub_write projects/<id>),
//         with status "bidding" (0052): a bid shows labeled Bidding in the lists until the office marks it Active.
//      2. Its website project (project_for_hub, 0016; status active), which takeoff_job_start needs.
//      3. The PDF(s): hub_new_file with money:false + signed PUT (progress bar) + /api/hub/upload {done} (0034 check).
//      4. A Plans & Documents record per PDF, the same shape the Hub's Plans tab writes (type "plans" / "spec",
//         status "current"), so a won bid already has its plans.
//      5. takeoff_job_start (0044: the database checks the PDFs and the spend guard: 3 at a time, 10 per 30 days).
//  - The older picker ("use a plan set already in this project") stays as a smaller second option, shown only when the
//    picked project has one; the Hub Plans tab's own "Start takeoff" (?plan=<document>) opens it with that set picked.
//  - A scheduled Claude session (weekdays, hourly during work hours) does the takeoff with the company's sync key and
//    writes a new estimate (status "PM review") with plan references, takeoff math, sources and confidence; it never
//    invents prices or quantities (the database refuses a priced line with no source). It marks the job done and the
//    person who started it gets a phone notification.
//  - Every money person sees the jobs: waiting / running / done / failed, who started it and when, and "Open".
// Built in the browser with createElement / textContent only (security scan check 11); words come from the server.
// Motion (docs/design/MOTION.md): colour changes on the drop zone (press tier) and the progress bar's scaleX, with the
// motion tokens; nothing moves with Reduce Motion.
import { t, type Lang } from "@/lib/i18n";
import type { Key } from "@/lib/i18n/en";
import { MAX_UPLOAD_BYTES } from "@/lib/file-types";
import { IMPORT_STYLE, importScriptPart, importWords } from "@/hub/takeoffimport";

const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const data = (v: unknown) => JSON.stringify(v).replace(/</g, "\\u003c").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");
const KEYS = ["lead", "planSet", "spec", "specNone", "name", "nameDef", "start", "starting", "started", "limits", "jobs", "none",
  "st.queued", "st.running", "st.done", "st.failed", "st.cancelled", "by", "open", "cancel", "cancelQ", "summary", "errBusy", "errLimit", "off",
  "onlyManagers", "err", "current", "older",
  "drop", "dropHint", "dropChange", "specDrop", "specChange", "specRemove", "reading", "pages", "tooMany", "notPdf", "badPdf", "tooBig",
  "which", "jobNew", "jobIs", "newBid", "bidName", "bidAddress", "pickExisting", "useNew", "project", "needName", "needProject",
  "up", "stepProject", "stepSite", "stepDoc", "stepStart", "failProject", "failSite", "failUpload", "failDoc", "failStart", "retry",
  "retryNote", "another", "orExisting", "useSet", "specTitle"] as const;
// The most pages the takeoff worker reads (docs/runbooks/takeoff-worker.md); checked here before anything is uploaded.
export const TAKEOFF_MAX_PAGES = 120;

const STYLE = `<style>
#ai-drop{margin:0 0 12px}
.ai-dz{position:relative;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;min-height:150px;padding:22px 16px;margin:0;
  border:2px dashed rgba(255,255,255,.34);border-radius:18px;background:rgba(14,14,16,.95);color:#fff;text-align:center;cursor:pointer;
  transition:background-color var(--dur-press,120ms) var(--ease-out,cubic-bezier(0.23,1,0.32,1)),border-color var(--dur-press,120ms) var(--ease-out,cubic-bezier(0.23,1,0.32,1))}
.ai-dz b{font-size:16px;font-weight:650;overflow-wrap:anywhere;max-width:100%}
.ai-dz .faint{font-size:12.5px;overflow-wrap:anywhere;max-width:100%}
.ai-dz svg{width:30px;height:30px;opacity:.85}
.ai-dz.over{border-color:#5ee69a;background:rgba(21,48,31,.95)}
.ai-dz.has{border-style:solid;border-color:rgba(94,230,154,.55)}
.ai-dz.small{min-height:64px;padding:12px 14px;border-width:1px;flex-direction:row;flex-wrap:wrap;gap:6px 12px}
.ai-dz.small b{font-size:13.5px}
.ai-dz:focus-within{outline:2px solid var(--link);outline-offset:2px}
@media (hover:hover) and (pointer:fine){.ai-dz:hover{border-color:rgba(255,255,255,.6)}.ai-dz.has:hover{border-color:#5ee69a}}
.ai-vh{position:absolute;width:1px;height:1px;opacity:0;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
.ai-dzs{display:flex;flex-direction:column;gap:8px}
.ai-specrow{display:flex;flex-wrap:wrap;align-items:center;gap:8px}.ai-specrow .ai-dz{flex:1 1 260px}
.ai-card{display:flex;flex-direction:column;gap:10px;margin:10px 0 0;padding:16px;border-radius:16px;background:rgba(24,23,25,.97);border:1px solid rgba(255,255,255,.18)}
.ai-card h3{margin:0;font-size:15px}
.ai-chosen{margin:0;font-size:13.5px;overflow-wrap:anywhere}.ai-chosen b{font-weight:650}
.ai-fields{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:10px}
.ai-fields label{display:flex;flex-direction:column;gap:3px;font-size:12px;color:var(--muted)}
.ai-fields input,.ai-fields select{width:100%;max-width:100%;min-height:40px}
.ai-link{align-self:flex-start;background:none;border:0;padding:4px 0;color:var(--link);font:inherit;font-size:12.5px;text-decoration:underline;cursor:pointer}
.ai-link:focus-visible{outline:2px solid var(--link);outline-offset:2px}
.ai-acts{display:flex;flex-wrap:wrap;align-items:center;gap:10px}
.ai-bar{height:8px;border-radius:999px;background:#2a2930;overflow:hidden}
.ai-bar>i{display:block;height:100%;width:100%;background:#5ee69a;transform-origin:left center;transform:scaleX(0);
  transition:transform var(--dur-move,220ms) var(--ease-out,cubic-bezier(0.23,1,0.32,1))}
.ai-msg{margin:0;font-size:13px;overflow-wrap:anywhere}
.ai-err{margin:0;font-size:13px;color:var(--red);overflow-wrap:anywhere}
details.ai-old{margin:12px 0 0;border-radius:14px;background:rgba(14,14,16,.95);border:1px solid rgba(255,255,255,.14);padding:2px 12px}
details.ai-old>summary{min-height:44px;display:flex;align-items:center;cursor:pointer;font-size:13px;color:rgba(255,255,255,.9)}
details.ai-old[open]{padding-bottom:10px}
details.ai-old form label{min-width:0;max-width:100%}
details.ai-old form select,details.ai-old form input{max-width:100%}
.ai-job b{overflow-wrap:anywhere}
@media (pointer:coarse){.ai-link{min-height:44px}.ai-dz.small{min-height:52px}}
@media (max-width:760px){.ai-dz{min-height:130px;padding:18px 12px}details.ai-old form label,details.ai-old form select,details.ai-old form input{width:100%}}
@media (prefers-reduced-motion:reduce){.ai-dz,.ai-bar>i{transition:none}}
</style>`;
const ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 16V4M7 9l5-5 5 5"/><path d="M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3"/></svg>';

export function aiPanelHtml(lang: Lang, o: { manager: boolean; plan: string }) {
  const w: Record<string, string> = {};
  for (const k of KEYS) w[k] = t(lang, `est.ai.${k}` as Key);
  w.tooBig = w.tooBig.replace("{mb}", String(Math.round(MAX_UPLOAD_BYTES / 1048576)));
  return `${STYLE}${o.manager ? IMPORT_STYLE : ""}<section class="panel" id="ai-tk" aria-labelledby="ai-h"><h2 id="ai-h" style="margin:0 0 4px">${esc(t(lang, "est.ai.title"))}</h2>
<p class="note" style="margin:0 0 10px">${esc(w.lead)}</p><div id="ai-drop"${o.manager ? "" : " hidden"}></div><div id="ai-form"></div><div id="ai-jobs"></div></section>
<template id="ai-icon">${ICON}</template>
<script type="application/json" id="ai-words">${data({ w, manager: o.manager, plan: o.plan, maxPages: TAKEOFF_MAX_PAGES, maxBytes: MAX_UPLOAD_BYTES, impWords: o.manager ? importWords(lang) : {} })}</script>`;
}

export function aiPanelScript(nonce: string) {
  return `<script nonce="${esc(nonce)}">(function(){
"use strict";
var C = JSON.parse(document.getElementById("ai-words").textContent), W = C.w, pf = document.getElementById("pf");
var EPel = document.getElementById("est-page"), EP = EPel ? JSON.parse(EPel.textContent) : {projects:[], cats:[]};
var form = document.getElementById("ai-form"), jobsBox = document.getElementById("ai-jobs"), drop = document.getElementById("ai-drop"), timer = null, want = C.plan || "", seq = 0;
function mk(tag, cls, text){ var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = String(text); return e; }
function fill(s, v){ return String(s).replace(/\\{(\\w+)\\}/g, function(m, k){ return v && v[k] != null ? String(v[k]) : m; }); }
function clear(e){ while (e.firstChild) e.removeChild(e.firstChild); }
function say(m){ var t = document.getElementById("toast"); if (!t) return; t.textContent = String(m); t.hidden = false; clearTimeout(say.h); say.h = setTimeout(function(){ t.hidden = true; }, 3200); }
function when(s){ try { return new Date(s).toLocaleString(document.documentElement.lang === "es" ? "es-US" : "en-US", {month:"short", day:"numeric", hour:"numeric", minute:"2-digit"}); } catch(e){ return String(s || ""); } }
function api(method, body, q){ return fetch("/api/estimator/takeoff" + (q || ""), {method:method, credentials:"same-origin", cache:"no-store", headers:body ? {"content-type":"application/json"} : {}, body:body ? JSON.stringify(body) : undefined})
  .then(function(r){ return r.json().catch(function(){ return {}; }).then(function(j){ if (!r.ok){ var e = new Error(j.code === "busy" ? W.errBusy : j.code === "limit" ? W.errLimit : (j.error || W.err)); throw e; } if (j.off) throw new Error(W.off); return j; }); }); }
function projName(ref){ var o = null; if (pf) for (var i = 0; i < pf.options.length; i++) if (pf.options[i].value === ref) o = pf.options[i]; return o && o.value ? o.textContent : ""; }

// ------------------------------------------------------------ the drop zone (owner / admin / office)
var S = {plan:null, planPages:0, spec:null, mode:"", existing:"", name:"", address:"", touched:false, touchedJob:false, created:null, site:"", up:{}, doc:{}, busy:false, done:false};
function postJson(url, body){ return fetch(url, {method:"POST", credentials:"same-origin", cache:"no-store", headers:{"content-type":"application/json"}, body:JSON.stringify(body)})
  .then(function(r){ return r.json().catch(function(){ return {}; }).then(function(j){ if (!r.ok){ var e = new Error(j.error || W.err); e.status = r.status; e.code = j.code; throw e; } return j; }); }); }
function hubSet(path, rec){ return postJson("/api/hub/write", {path:path, op:"set", data:rec, base:-1}); }
function newId(){ var a = new Uint8Array(10); crypto.getRandomValues(a); return Array.prototype.map.call(a, function(b){ return ("0" + b.toString(16)).slice(-2); }).join(""); }
function fromFile(n){ return String(n || "").replace(/\\.pdf$/i, "").replace(/[_]+/g, " ").replace(/\\s*-\\s*/g, " - ").replace(/\\s+/g, " ").replace(/^[\\s-]+|[\\s-]+$/g, "").slice(0, 160); }
function isPdf(f){ return f && (f.type === "application/pdf" || /\\.pdf$/i.test(f.name || "")); }
var pdfjsP = null;
function pdfLib(){ if (!pdfjsP) pdfjsP = import("/vendor/pdfjs-4.10.38/pdf.min.js").then(function(m){ m.GlobalWorkerOptions.workerSrc = "/vendor/pdfjs-4.10.38/pdf.worker.min.js"; return m; }).catch(function(e){ pdfjsP = null; throw e; }); return pdfjsP; }
// a PDF: the right size, starts with %PDF-, and (plan set) pdf.js can open it → its page count
function checkPdf(f, count){
  if (!isPdf(f)) return Promise.reject(new Error(W.notPdf));
  if (f.size > C.maxBytes) return Promise.reject(new Error(W.tooBig));
  if (!f.size) return Promise.reject(new Error(W.badPdf));
  return f.slice(0, 5).text().then(function(h){
    if (h !== "%PDF-") throw new Error(W.notPdf);
    if (!count) return 0;
    return f.arrayBuffer().then(function(buf){ return pdfLib().then(function(L){
      return L.getDocument({data:new Uint8Array(buf), isEvalSupported:false, enableXfa:false}).promise.then(function(d){ var n = d.numPages; d.destroy(); return n; }); }); })
      .catch(function(){ throw new Error(W.badPdf); });
  });
}
function icon(){ var tp = document.getElementById("ai-icon"); return tp && tp.content ? tp.content.cloneNode(true) : document.createTextNode(""); }
// one drop target: a label wrapping a visually hidden file input (keyboard, tap and screen readers work as usual)
function zone(cls, big, small, onFiles){
  var l = mk("label", "ai-dz" + (cls ? " " + cls : "")), inp = document.createElement("input");
  inp.type = "file"; inp.accept = "application/pdf,.pdf" + (C.imp && cls === "" ? ",.xlsx,.xls,.csv,.jpg,.jpeg,.png" : ""); inp.className = "ai-vh"; if (cls === "") inp.multiple = true;
  if (cls === "") l.appendChild(icon());
  l.appendChild(mk("b", null, big)); if (small) l.appendChild(mk("span", "faint", small)); l.appendChild(inp);
  inp.addEventListener("change", function(){ var fs = inp.files ? Array.prototype.slice.call(inp.files) : []; inp.value = ""; if (fs.length && !S.busy) onFiles(fs); });
  var depth = 0;
  l.addEventListener("dragenter", function(e){ e.preventDefault(); depth++; l.classList.add("over"); });
  l.addEventListener("dragover", function(e){ e.preventDefault(); if (e.dataTransfer) e.dataTransfer.dropEffect = S.busy ? "none" : "copy"; });
  l.addEventListener("dragleave", function(){ depth = Math.max(0, depth - 1); if (!depth) l.classList.remove("over"); });
  l.addEventListener("drop", function(e){ e.preventDefault(); depth = 0; l.classList.remove("over"); var fs = e.dataTransfer && e.dataTransfer.files ? Array.prototype.slice.call(e.dataTransfer.files) : []; if (fs.length && !S.busy) onFiles(fs); });
  return l;
}
var msgEl = null, errEl = null;
function setErr(m){ if (!errEl) return; errEl.textContent = m || ""; errEl.hidden = !m; }
function setMsg(m){ if (!msgEl) return; msgEl.textContent = m || ""; msgEl.hidden = !m; }
function fresh(){ return {plan:null, planPages:0, spec:null, mode:"", existing:"", name:"", address:"", touched:false, touchedJob:false, created:null, site:"", up:{}, doc:{}, busy:false, done:false}; }
function pickPlan(fs){
  var f = fs[0]; if (S.done || S.what) S = fresh();
  if (C.imp && !isPdf(f)){ startImport(f); return; }   // a spreadsheet or a picture: the takeoff import (0051)
  if (fs.length > 1 && isPdf(fs[1])) pickSpec([fs[1]], true);
  S.plan = null; S.planPages = 0; S.reading = f.name; drawDrop(); setErr("");
  checkPdf(f, true).then(function(n){
    if (S.reading !== f.name) return;
    S.reading = "";
    if (n > C.maxPages && !C.imp){ drawDrop(); setErr(fill(W.tooMany, {n:n, max:C.maxPages})); return; }
    S.plan = f; S.planPages = n; delete S.up.plan; delete S.doc.plan;
    if (!S.touched && !S.created){ S.name = fromFile(f.name); S.address = S.name; }
    drawDrop();
  }).catch(function(x){ S.reading = ""; drawDrop(); setErr(x.message); });
}
function pickSpec(fs, quiet){
  var f = fs[0];
  checkPdf(f, false).then(function(){ S.spec = f; delete S.up.spec; delete S.doc.spec; drawDrop(); })
    .catch(function(x){ if (!quiet){ drawDrop(); } setErr(x.message); });
}
function targetRef(){ return S.mode === "new" ? (S.created ? S.created.ref : "") : S.existing; }
function jobLabel(){ return S.mode === "new" ? fill(W.jobNew, {name:S.name || "—"}) : (projName(S.existing) || "—"); }
function drawDrop(){
  if (!C.manager || !drop) return;
  clear(drop); msgEl = null; errEl = null;
  var box = mk("div", "ai-dzs");
  var planZone = S.plan
    ? zone("has", S.plan.name, fill(W.pages, {n:S.planPages}) + " · " + W.dropChange, pickPlan)
    : zone("", S.reading ? W.reading : W.drop, S.reading ? S.reading : W.dropHint, pickPlan);
  planZone.id = "ai-dz-plan"; box.appendChild(planZone);
  var sr = mk("div", "ai-specrow"), specZone = zone("small" + (S.spec ? " has" : ""), S.spec ? S.spec.name : W.specDrop, S.spec ? W.specChange : null, function(fs){ pickSpec(fs, false); });
  specZone.id = "ai-dz-spec"; sr.appendChild(specZone);
  if (S.spec && !S.busy){ var rm = mk("button", "btn small", W.specRemove); rm.type = "button"; rm.addEventListener("click", function(){ S.spec = null; delete S.up.spec; delete S.doc.spec; drawDrop(); }); sr.appendChild(rm); }
  box.appendChild(sr);
  drop.appendChild(box);
  if (C.imp && S.what !== "import") drop.appendChild(impButton());
  var err = mk("p", "ai-err"); err.setAttribute("role", "alert"); err.hidden = true; errEl = err;
  if (S.what === "import"){ var ic = mk("div", "ai-card"); ic.id = "ai-card"; ic.setAttribute("aria-labelledby", "ai-which"); drop.appendChild(ic); importCard(ic, err); return; }
  if (!S.plan){ drop.appendChild(err); return; }
  // a PDF and spreadsheet import is available: "what is this file?" first (0051)
  if (C.imp && !S.what){ drop.appendChild(choiceCard()); drop.appendChild(err); return; }
  var card = mk("div", "ai-card"); card.id = "ai-card"; card.setAttribute("aria-labelledby", "ai-which");
  var locked = S.busy || !!S.created || S.done;
  jobCard(card, locked);
  var bar = mk("div", "ai-bar"), fillEl = mk("i"); bar.appendChild(fillEl); bar.hidden = true; bar.id = "ai-bar"; card.appendChild(bar);
  var msg = mk("p", "ai-msg"); msg.id = "ai-msg"; msg.setAttribute("role", "status"); msg.hidden = true; msgEl = msg; card.appendChild(msg);
  card.appendChild(err);
  var acts = mk("div", "ai-acts");
  if (S.done){
    var again = mk("button", "btn", W.another); again.type = "button"; again.id = "ai-another";
    again.addEventListener("click", function(){ S = fresh(); drawDrop(); });
    acts.appendChild(again); card.appendChild(acts); drop.appendChild(card); setMsg(W.started); return;
  }
  var go = mk("button", "btn primary", S.failed ? W.retry : W.start); go.type = "button"; go.id = "ai-go"; go.disabled = S.busy; acts.appendChild(go);
  card.appendChild(acts);
  if (S.failed){ card.appendChild(mk("p", "note", W.retryNote)); setErr(S.failed); }
  drop.appendChild(card);
  go.addEventListener("click", function(){ run(go, fillEl, bar); });
}
// "Which job is this for?" (shared by the AI takeoff and the takeoff import)
function jobCard(card, locked){
  if (!S.mode){ S.mode = pf && pf.value ? "existing" : "new"; S.existing = pf && pf.value ? pf.value : ""; }
  var h = mk("h3", null, W.which); h.id = "ai-which"; card.appendChild(h);
  var chosen = mk("p", "ai-chosen"); chosen.id = "ai-chosen";
  function showChosen(){ clear(chosen); chosen.appendChild(mk("b", null, W.jobIs + " ")); chosen.appendChild(document.createTextNode(jobLabel())); }
  showChosen(); card.appendChild(chosen);
  var fields = mk("div", "ai-fields");
  if (S.mode === "new"){
    var nl = mk("label", null, W.bidName), ni = document.createElement("input"); ni.name = "bidName"; ni.maxLength = 160; ni.autocomplete = "off"; ni.value = S.name; ni.disabled = locked; nl.appendChild(ni); fields.appendChild(nl);
    var al = mk("label", null, W.bidAddress), ai = document.createElement("input"); ai.name = "bidAddress"; ai.maxLength = 300; ai.autocomplete = "off"; ai.value = S.address; ai.disabled = locked; al.appendChild(ai); fields.appendChild(al);
    ni.addEventListener("input", function(){ S.touched = true; S.name = ni.value; showChosen(); });
    ai.addEventListener("input", function(){ S.touched = true; S.address = ai.value; });
  } else {
    var pl = mk("label", null, W.project), ps = document.createElement("select"); ps.name = "project";
    var o0 = mk("option", null, "—"); o0.value = ""; ps.appendChild(o0);
    (EP.projects || []).forEach(function(p){ var o = mk("option", null, p.name); o.value = p.ref; ps.appendChild(o); });
    ps.value = S.existing; ps.disabled = locked; pl.appendChild(ps); fields.appendChild(pl);
    ps.addEventListener("change", function(){ S.existing = ps.value; S.touchedJob = true; S.site = ""; S.doc = {}; showChosen(); });
  }
  card.appendChild(fields);
  if (!locked){
    if (S.mode === "new" && (EP.projects || []).length){ var pe = mk("button", "ai-link", W.pickExisting); pe.type = "button"; pe.id = "ai-pick-existing";
      pe.addEventListener("click", function(){ S.mode = "existing"; S.touchedJob = true; if (!S.existing && pf && pf.value) S.existing = pf.value; S.site = ""; S.doc = {}; drawDrop(); }); card.appendChild(pe); }
    if (S.mode === "existing"){ var nb = mk("button", "ai-link", W.useNew); nb.type = "button"; nb.id = "ai-use-new";
      nb.addEventListener("click", function(){ S.mode = "new"; S.touchedJob = true; S.site = ""; S.doc = {}; drawDrop(); }); card.appendChild(nb); }
  }
}
function step(word, p){ return p.catch(function(x){ var e = new Error(fill(word, {why:(x && x.message) || W.err})); e.raw = x; throw e; }); }
// one PDF: register (not a money file), signed PUT with progress, then the server's content check
function upload(f, onPct, type, money){
  type = type || "application/pdf";
  return postJson("/api/hub/upload", {name:f.name.slice(0, 255), type:type, size:f.size, money:!!money}).then(function(j){
    return new Promise(function(res, rej){
      var x = new XMLHttpRequest(); x.open("PUT", j.url); x.setRequestHeader("content-type", type); x.setRequestHeader("x-upsert", "false");
      x.upload.onprogress = function(e){ if (e.lengthComputable) onPct(e.loaded / e.total); };
      x.onload = function(){ x.status >= 200 && x.status < 300 ? res() : rej(new Error("HTTP " + x.status)); };
      x.onerror = function(){ rej(new Error(W.err)); };
      x.send(f);
    }).then(function(){ return postJson("/api/hub/upload", {done:j.id}); })
      .then(function(){ return {id:j.id, url:"/_blob/" + j.id, name:f.name, contentType:type, sizeBytes:f.size}; });
  });
}
function run(go, fillEl, bar){
  if (S.busy) return;
  setErr(""); S.failed = "";
  if (S.mode === "new"){ S.name = S.name.trim(); S.address = S.address.trim(); if (!S.name){ setErr(W.needName); return; } }
  else if (!S.existing){ setErr(W.needProject); return; }
  S.busy = true; go.disabled = true; go.textContent = W.starting;
  document.querySelectorAll("#ai-card input, #ai-card select, #ai-card .ai-link, #ai-drop .ai-specrow .btn").forEach(function(e){ e.disabled = true; });
  var now = new Date().toISOString(), today = now.slice(0, 10);
  function pct(v){ bar.hidden = false; fillEl.style.transform = "scaleX(" + Math.max(0, Math.min(1, v)) + ")"; }
  var p = ensureJob(true);
  // 3. the PDF(s), with one progress bar over both
  p = p.then(function(){
    var list = [["plan", S.plan]].concat(S.spec ? [["spec", S.spec]] : []).filter(function(x){ return !S.up[x[0]]; });
    var total = list.reduce(function(a, x){ return a + x[1].size; }, 0) || 1, before = 0;
    var q = Promise.resolve();
    list.forEach(function(x){ q = q.then(function(){
      function on(v){ var r = (before + v * x[1].size) / total; pct(r); setMsg(fill(W.up, {pct:Math.round(r * 100)})); }
      on(0);
      return step(W.failUpload, upload(x[1], on)).then(function(a){ S.up[x[0]] = a; before += x[1].size; on(0); });
    }); });
    return q.then(function(){ pct(1); });
  });
  // 4. Plans & Documents records (the Plans tab's shape; never a money record)
  p = p.then(function(){ var ref = targetRef(), q = Promise.resolve();
    [["plan", "plans", "Architectural"], ["spec", "spec", "General"]].forEach(function(k){ var a = S.up[k[0]]; if (!a || (S.doc[k[0]] && S.doc[k[0]].ref === ref)) return;
      q = q.then(function(){ setMsg(W.stepDoc);
        var doc = newId(), title = k[0] === "plan" ? (fromFile(a.name) || W.planSet) : (fromFile(a.name) || W.specTitle);
        var rec = {title:title, type:k[1], discipline:k[2], status:"current", date:today, rev:"", from:"", coNumber:"", coAmount:0, category:"", estimateId:"", notes:"",
          attachments:[{id:a.id, url:a.url, name:a.name, contentType:a.contentType, sizeBytes:a.sizeBytes}], createdAt:now, updatedAt:now};
        return step(W.failDoc, hubSet("projects/" + ref + "/documents/" + doc, rec)).then(function(){ S.doc[k[0]] = {ref:ref, id:doc}; }); }); });
    return q; });
  // 5. the takeoff job
  p = p.then(function(){ var ref = targetRef(), pd = S.doc.plan, sd = S.doc.spec;
    setMsg(W.stepStart);
    var name = fill(W.nameDef, {project:S.mode === "new" ? S.name : (projName(ref) || ref)}).slice(0, 160);
    return step(W.failStart, api("POST", {action:"start", project:ref, doc:pd.id, file:S.up.plan.id, specDoc:sd ? sd.id : null, specFile:sd ? S.up.spec.id : null, name:name})).then(function(){ return ref; }); });
  p.then(function(ref){
    var isNew = S.mode === "new";
    S.busy = false; S.done = true; drawDrop(); say(W.started);
    // the job shows in the AI takeoffs list: a new bid joins the page's project lists
    if (isNew && pf && !Array.prototype.some.call(pf.options, function(o){ return o.value === ref; })){
      [pf, document.querySelector('#new select[name="project"]'), document.querySelector('#prf select[name="project"]')].forEach(function(s){ if (!s) return; var o = mk("option", null, S.created.name); o.value = ref; s.appendChild(o); });
    }
    if (pf && pf.value && pf.value !== ref){ pf.value = ref; pf.dispatchEvent(new Event("change", {bubbles:true})); } else load();
  }).catch(function(x){
    S.busy = false; S.failed = (x && x.message) || W.err; drawDrop();
  });
}
// steps 1–2, shared by the AI takeoff and the takeoff import (0051): the job's Hub project (new bid) and, for a takeoff
// job, its website project
function ensureJob(withSite){
  var now = new Date().toISOString(), p = Promise.resolve();
  // 1. a new bid: the Hub project (the page's "New project" record)
  if (S.mode === "new" && !S.created) p = p.then(function(){
    setMsg(W.stepProject);
    var id = S.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || ("p" + Date.now().toString(36));
    if ((EP.projects || []).some(function(x){ return x.ref === id; })) id += "-" + Date.now().toString(36).slice(-4);
    var rec = {name:S.name, address:S.address || S.name, type:"", lender:"", loanNumber:"", loanAmount:0, categories:EP.cats || [], status:"bidding", createdAt:now, updatedAt:now};
    function attempt(ref, last){ return hubSet("projects/" + ref, rec).then(function(){ return ref; }, function(x){
      if (x.status === 409 && !last) return attempt(id.slice(0, 55) + "-" + newId().slice(0, 4), true); throw x; }); }
    return step(W.failProject, attempt(id, false)).then(function(ref){ S.created = {ref:ref, name:S.name}; EP.projects = (EP.projects || []).concat([{ref:ref, name:S.name}]); });
  });
  // 2. its website project (project_for_hub: takeoff_job_start needs it)
  if (withSite) p = p.then(function(){ var ref = targetRef(); if (S.site === ref) return;
    setMsg(W.stepSite);
    return step(W.failSite, api("POST", {action:"project", project:ref})).then(function(){ S.site = ref; }); });
  return p;
}
if (pf) pf.addEventListener("change", function(){ if (S.plan && !S.busy && !S.created && !S.done && !S.touchedJob){ S.mode = pf.value ? "existing" : "new"; S.existing = pf.value || ""; S.site = ""; S.doc = {}; drawDrop(); } });

// ------------------------------------------------------------ the older picker: a plan set already in the project
function drawForm(j){
  clear(form); var ref = pf ? pf.value : "";
  if (!ref) return;
  if (!C.manager){ form.appendChild(mk("p", "faint", W.onlyManagers)); return; }
  var sets = Array.isArray(j.sets) ? j.sets : [];
  if (!j.canStart || !sets.length) return;
  var det = mk("details", "ai-old"); det.id = "ai-old"; if (want) det.open = true;
  det.appendChild(mk("summary", null, W.orExisting));
  var f = mk("form", "row"); f.style.alignItems = "flex-end";
  function sel(label, opts, none){ var l = mk("label", null, label), s = document.createElement("select"); s.setAttribute("data-native", "");
    if (none){ var o0 = mk("option", null, none); o0.value = ""; s.appendChild(o0); }
    opts.forEach(function(o){ var x = mk("option", null, o.label); x.value = o.value; s.appendChild(x); }); l.appendChild(s); f.appendChild(l); return s; }
  var opts = []; sets.forEach(function(s){ (s.pdfs || []).forEach(function(p){ opts.push({value:s.doc + "|" + p.id, doc:s.doc, type:s.type,
    label:s.title + (s.rev ? " · " + s.rev : "") + (s.current ? "" : " · " + W.older) + ((s.pdfs || []).length > 1 ? " · " + p.name : "")}); }); });
  var plans = opts.filter(function(o){ return o.type !== "spec"; }), specs = opts.filter(function(o){ return o.type === "spec"; });
  if (!plans.length) plans = opts;
  var ps = sel(W.planSet, plans, null), ss = sel(W.spec, specs.length ? specs : opts, W.specNone);
  var pick = plans.filter(function(o){ return o.doc === want; })[0]; if (pick) ps.value = pick.value;
  var nl = mk("label", null, W.name), ni = document.createElement("input"); ni.maxLength = 160; ni.size = 30; ni.required = true; ni.value = fill(W.nameDef, {project:projName(ref)}); nl.appendChild(ni); f.appendChild(nl);
  var go = mk("button", "btn", W.useSet); go.type = "submit"; f.appendChild(go);
  f.addEventListener("submit", function(e){ e.preventDefault(); var a = ps.value.split("|"), b = ss.value ? ss.value.split("|") : null;
    go.disabled = true; go.textContent = W.starting;
    api("POST", {action:"start", project:ref, doc:a[0], file:a[1], specDoc:b ? b[0] : null, specFile:b ? b[1] : null, name:ni.value.trim()})
      .then(function(){ say(W.started); load(); })
      .catch(function(x){ go.disabled = false; go.textContent = W.useSet; say(x.message); }); });
  det.appendChild(f); form.appendChild(det);
}
function drawJobs(list){
  clear(jobsBox); jobsBox.appendChild(mk("h3", null, W.jobs));
  if (!list.length){ jobsBox.appendChild(mk("p", "faint", W.none)); return; }
  list.forEach(function(j){
    var row = mk("div", "panel row ai-job"); row.style.alignItems = "center"; row.setAttribute("data-job", j.id); row.setAttribute("data-status", j.status);
    var left = mk("div"); left.style.flex = "1"; left.style.minWidth = "200px";
    var top = mk("div"); top.appendChild(mk("b", null, j.name)); top.appendChild(document.createTextNode(" "));
    top.appendChild(mk("span", "lchip ai-st-" + j.status, W["st." + j.status] || j.status)); left.appendChild(top);
    left.appendChild(mk("div", "faint", fill(W.by, {name:j.started_by_name || "—", when:when(j.created_at)})));
    if (j.status === "running" && j.progress) left.appendChild(mk("div", "faint", j.progress));
    if (j.status === "failed" && j.error) left.appendChild(mk("div", "bad", j.error));
    if (j.status === "done" && j.summary) left.appendChild(mk("div", "faint", fill(W.summary, {lines:j.summary.lines || 0, low:j.summary.low || 0, ask:j.summary.ask_subs || 0, rfis:j.summary.rfis || 0, needs:j.summary.needs_input || 0})));
    row.appendChild(left);
    if (j.takeoff_id){ var a = mk("a", "btn", W.open); a.href = "/hub/estimate?id=" + encodeURIComponent(j.takeoff_id); row.appendChild(a); }
    if (j.status === "queued" && C.manager){ var c = mk("button", "btn", W.cancel); c.type = "button";
      c.addEventListener("click", function(){ if (!confirm(W.cancelQ)) return; c.disabled = true; api("POST", {action:"cancel", id:j.id}).then(load).catch(function(x){ c.disabled = false; say(x.message); }); });
      row.appendChild(c); }
    jobsBox.appendChild(row);
  });
}
function load(){
  var ref = pf ? pf.value : "", me = ++seq; clearTimeout(timer);
  fetch("/api/estimator/takeoff" + (ref ? "?project=" + encodeURIComponent(ref) : ""), {credentials:"same-origin", cache:"no-store"})
    .then(function(r){ return r.json().then(function(j){ if (!r.ok) throw new Error(W.err); return j; }); }).then(function(j){
    if (me !== seq) return;
    if (j.off){ clear(form); clear(jobsBox); if (drop){ clear(drop); drop.hidden = true; } form.appendChild(mk("p", "faint", W.off)); return; }
    drawForm(j); drawJobs(Array.isArray(j.jobs) ? j.jobs : []);
    if ((j.jobs || []).some(function(x){ return x.status === "queued" || x.status === "running"; })) timer = setTimeout(load, 60000);
  }).catch(function(){ if (me !== seq) return; clear(form); form.appendChild(mk("p", "bad", W.err)); });
}
if (pf) pf.addEventListener("change", function(){ want = ""; load(); });
${importScriptPart()}
drawDrop();
load();
})();</script>`;
}
