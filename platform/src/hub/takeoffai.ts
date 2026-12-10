// "AI takeoff" on Estimate / Takeoff (estimator Phase 4, option A; owner OK 2026-12-09; migration 0044; runbook
// docs/runbooks/takeoff-worker.md; DATA-MAP §8ai).
//  - Owner / admin / office pick a project's plan set PDF (and, if they like, its spec book) and press "Start takeoff":
//    a job is queued (takeoff_job_start; the database checks the PDFs and the spend guard: 3 at a time, 10 per 30 days).
//  - A scheduled Claude session (weekdays, hourly during work hours) does the takeoff with the company's sync key and
//    writes a new estimate (status "PM review") with plan references, takeoff math, sources and confidence; it never
//    invents prices or quantities (the database refuses a priced line with no source). It marks the job done and the
//    person who started it gets a phone notification.
//  - Every money person sees the jobs: waiting / running / done / failed, who started it and when, and "Open".
// Built in the browser with createElement / textContent only (security scan check 11); words come from the server.
import { t, type Lang } from "@/lib/i18n";
import type { Key } from "@/lib/i18n/en";

const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const data = (v: unknown) => JSON.stringify(v).replace(/</g, "\\u003c").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");
const KEYS = ["lead", "pick", "planSet", "spec", "specNone", "name", "nameDef", "start", "starting", "started", "noSets", "limits", "jobs", "none",
  "st.queued", "st.running", "st.done", "st.failed", "st.cancelled", "by", "open", "cancel", "cancelQ", "summary", "errBusy", "errLimit", "off",
  "onlyManagers", "err", "current", "older"] as const;

export function aiPanelHtml(lang: Lang, o: { manager: boolean; plan: string }) {
  const w: Record<string, string> = {};
  for (const k of KEYS) w[k] = t(lang, `est.ai.${k}` as Key);
  return `<section class="panel" id="ai-tk" aria-labelledby="ai-h"><h2 id="ai-h" style="margin:0 0 4px">${esc(t(lang, "est.ai.title"))}</h2>
<p class="note" style="margin:0 0 10px">${esc(w.lead)}</p><div id="ai-form"></div><div id="ai-jobs"></div></section>
<script type="application/json" id="ai-words">${data({ w, manager: o.manager, plan: o.plan })}</script>`;
}

export function aiPanelScript(nonce: string) {
  return `<script nonce="${esc(nonce)}">(function(){
"use strict";
var C = JSON.parse(document.getElementById("ai-words").textContent), W = C.w, pf = document.getElementById("pf");
var form = document.getElementById("ai-form"), jobsBox = document.getElementById("ai-jobs"), timer = null, want = C.plan || "", seq = 0;
function mk(tag, cls, text){ var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = String(text); return e; }
function fill(s, v){ return String(s).replace(/\\{(\\w+)\\}/g, function(m, k){ return v && v[k] != null ? String(v[k]) : m; }); }
function clear(e){ while (e.firstChild) e.removeChild(e.firstChild); }
function say(m){ var t = document.getElementById("toast"); if (!t) return; t.textContent = String(m); t.hidden = false; clearTimeout(say.h); say.h = setTimeout(function(){ t.hidden = true; }, 3200); }
function when(s){ try { return new Date(s).toLocaleString(document.documentElement.lang === "es" ? "es-US" : "en-US", {month:"short", day:"numeric", hour:"numeric", minute:"2-digit"}); } catch(e){ return String(s || ""); } }
function api(method, body, q){ return fetch("/api/estimator/takeoff" + (q || ""), {method:method, credentials:"same-origin", cache:"no-store", headers:body ? {"content-type":"application/json"} : {}, body:body ? JSON.stringify(body) : undefined})
  .then(function(r){ return r.json().catch(function(){ return {}; }).then(function(j){ if (!r.ok){ var e = new Error(j.code === "busy" ? W.errBusy : j.code === "limit" ? W.errLimit : (j.error || W.err)); throw e; } return j; }); }); }
function projName(){ var o = pf && pf.options[pf.selectedIndex]; return o && o.value ? o.textContent : ""; }
function drawForm(j){
  clear(form); var ref = pf ? pf.value : "";
  if (!ref){ form.appendChild(mk("p", "faint", W.pick)); return; }
  if (!C.manager){ form.appendChild(mk("p", "faint", W.onlyManagers)); return; }
  var sets = Array.isArray(j.sets) ? j.sets : [];
  if (!j.canStart || !sets.length){ form.appendChild(mk("p", "faint", W.noSets)); return; }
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
  var nl = mk("label", null, W.name), ni = document.createElement("input"); ni.maxLength = 160; ni.size = 30; ni.required = true; ni.value = fill(W.nameDef, {project:projName()}); nl.appendChild(ni); f.appendChild(nl);
  var go = mk("button", "btn primary", W.start); go.type = "submit"; f.appendChild(go);
  f.addEventListener("submit", function(e){ e.preventDefault(); var a = ps.value.split("|"), b = ss.value ? ss.value.split("|") : null;
    go.disabled = true; go.textContent = W.starting;
    api("POST", {action:"start", project:ref, doc:a[0], file:a[1], specDoc:b ? b[0] : null, specFile:b ? b[1] : null, name:ni.value.trim()})
      .then(function(){ say(W.started); load(); })
      .catch(function(x){ go.disabled = false; go.textContent = W.start; say(x.message); }); });
  form.appendChild(f); form.appendChild(mk("p", "note", W.limits));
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
  api("GET", null, ref ? "?project=" + encodeURIComponent(ref) : "").then(function(j){
    if (me !== seq) return;
    if (j.off){ clear(form); clear(jobsBox); form.appendChild(mk("p", "faint", W.off)); return; }
    drawForm(j); drawJobs(Array.isArray(j.jobs) ? j.jobs : []);
    if ((j.jobs || []).some(function(x){ return x.status === "queued" || x.status === "running"; })) timer = setTimeout(load, 60000);
  }).catch(function(){ if (me !== seq) return; clear(form); form.appendChild(mk("p", "bad", W.err)); });
}
if (pf) pf.addEventListener("change", function(){ want = ""; load(); });
load();
})();</script>`;
}
