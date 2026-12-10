// "Prepare next draw" in a project's Invoices section (owner request 2026-12-09; website only; staff who can
// handle money — the route adds it only for them, and the database refuses draws/invoices writes from anyone else).
//
// One press collects the bills that came in after the last draw that went out (and any earlier bill that never
// made it onto a draw, flagged), groups and orders them like our "Master Invoicing" draw sheet, totals them, and
// saves a DRAFT draw ("Draft — for Nicole") with those bills linked to it. Owner answers 2026-12-09:
//   - fee %: the project's setting (saved on the project, reused by the next draft), else the company default 12%;
//     Nicole can make a one-off % for one draw;
//   - EAS Framing invoices are billed on the draw as labor in the "Framing / GC Labor" section (like the past 225
//     sheets), with their invoice pages in the supporting-invoices PDF under a "FRAMING / GC LABOR" divider and a
//     "LABOR - EAS FRAMING" divider; they stay Ultra payroll everywhere else (A/P, audits);
//   - our crew's labor comes from the time clock (approved hours of THIS project, cutoff → billing date), one line per
//     person in the same section, at the project's billing rate for the trade Nicole picks (per-project contract rates,
//     no default: blank = Needs input; owner 2026-12-10), with a LABOR SUPPORT page listing the time entries in the
//     backup PDF. On the sheet the crew is one line per trade, and the materials one line per draw (draw package
//     builder, src/hub/drawpackage.ts);
//   - per-person crew lines and hours are office-only (owner, admin, office): they come live from /api/hub/draw-labor
//     (403 for anyone else) and are never stored on the draft, which keeps only totals (laborTotal, laborHours,
//     laborPeople, laborOpen). Field staff with the money switch see one "Crew labor (office only)" total line and no
//     LABOR SUPPORT page;
//   - the sheet is cumulative like our past sheets: every earlier draw's lines, amounts only on this draw.
// Nicole removes/adds lines, enters her own lines, downloads the sheet (Excel or PDF) and the supporting-invoices PDF,
// and marks it ready. The app never sends a draw and never sets a draw to submitted or funded.
// Panel words in English and Spanish (DD.WORDS); the sheet and backup stay in English (they go to the client).
// Rules: src/hub/drawdraft-core.ts. Format and sources: docs/plans/draw-history-map.md.
import { DRAW_CORE_JS } from "./drawdraft-core";
import { PKG_CORE_JS } from "./drawpackage-core";
import { PKG_UI_JS } from "./drawpackage";

// pdf-lib 1.17.1 (MIT), served from this site (public/vendor) and loaded only when a PDF is made; checked by hash.
export const PDF_LIB_URL = "/vendor/pdf-lib-1.17.1.min.js";
export const PDF_LIB_SRI = "sha384-weMABwrltA6jWR8DDe9Jp5blk+tZQh7ugpCsF3JwSA53WZM9/14PjS5LAJNHNjAI";

// Added to the Hub page like the Job Cost tab: each names the exact text it expects once; if the artifact changed
// that text the page is served without the button rather than broken.
type Fix = { name: string; find: string; replace: string; alt?: { find: string; replace: string } };
export const DRAWDRAFT_FIXES: Fix[] = [
  {
    name: "drawdraft-button",
    find: '<button class="btn" id="btn-export-inv" type="button"',
    replace: '<button class="btn" id="btn-prep-draw" type="button" hidden>Prepare next draw</button><button class="btn" id="btn-export-inv" type="button"',
  },
  {
    // The Loan Draws editor saved a draw by replacing the whole record, which would drop a prepared draft's lines,
    // fee % and the rest. It now saves only the fields it shows (merge), like every other editor's update.
    // (After the attachments fix the call reads "...toISOString()}, d));" -- both forms are handled.)
    name: "drawdraft-editor-merge",
    find: 'notes:$("#d-notes").value.trim(), updatedAt:new Date().toISOString()}, d));',
    replace: 'notes:$("#d-notes").value.trim(), updatedAt:new Date().toISOString()}, d), {merge:true});',
    alt: {
      find: 'notes:$("#d-notes").value.trim(), updatedAt:new Date().toISOString()});',
      replace: 'notes:$("#d-notes").value.trim(), updatedAt:new Date().toISOString()}, {merge:true});',
    },
  },
  {
    // The draw card says when a draft was prepared by the app and is waiting for Nicole (or marked ready by her).
    name: "drawdraft-card-pill",
    find: ': LB("hub.m.dst.draft")}</span>',
    replace: ': LB("hub.m.dst.draft")}</span>${d.prepared && st === "draft" && window.DD ? \'<span class="pill draw">\' + esc(DD.T(window.UB_LANG, d.review === "ready" ? "ui.ready" : "ui.draft")) + \'</span>\' : ""}',
  },
  {
    name: "drawdraft-render-hook",
    find: "function render(){\n  try { topSync(); } catch(e){}",
    replace: "function render(){\n  try { topSync(); } catch(e){}\n  try { if (window.__ubDrawDraft) window.__ubDrawDraft(pid, view); } catch(e){}",
  },
];

export function withDrawDraft(html: string | null) {
  if (!html) return null;
  const once = (h: string, find: string) => h.split(find).length - 1 === 1;
  for (const f of DRAWDRAFT_FIXES) {
    const h: string = html;
    const use: { find: string; replace: string } | null = once(h, f.find) ? f : f.alt && once(h, f.alt.find) ? f.alt : null;
    if (!use) return null;
    html = h.replace(use.find, () => use.replace);
  }
  return html;
}

export const DRAWDRAFT_SCRIPT = DRAW_CORE_JS + PKG_CORE_JS + String.raw`
(function(){
"use strict";
var LANG = window.UB_LANG === "es" ? "es" : "en";
function W(k, v){ return DD.T(LANG, k, v); }
var USD = new Intl.NumberFormat("en-US", {style:"currency", currency:"USD"});
var money = function(v){ return v === null || v === undefined || v === "" ? "—" : USD.format(v); };
var esc = function(s){ return String(s == null ? "" : s).replace(/[&<>"']/g, function(c){ return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]; }); };
var $ = function(s, r){ return (r || document).querySelector(s); };
var db = null, downloads = null, cur = null, unsub = [], data = {project:null, draws:[], invoices:[]}, openId = null, busy = false, preview = null, crew = {};
var company = (document.title || "").replace(/\s*Projects\s*$/, "").trim();
var me = (window.__ubMe || "");
// Per-person crew lines and hours are office-only (owner/admin/office; owner 2026-12-09). The server enforces it:
// /api/hub/draw-labor answers 403 to anyone else and the draft never stores them. This flag only shapes the panel.
var office = window.__ubOffice === true, crewBusy = {};
function today(){ var d = new Date(); return d.getFullYear() + "-" + ("0" + (d.getMonth() + 1)).slice(-2) + "-" + ("0" + d.getDate()).slice(-2); }
function fdate(iso){ var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || ""); return m ? m[2] + "/" + m[3] + "/" + m[1] : ""; }
function uid(){ return "draw_" + Date.now().toString(36) + Array.prototype.map.call(crypto.getRandomValues(new Uint8Array(5)), function(b){ return ("0" + b.toString(16)).slice(-2); }).join(""); }
function toast(t){ var e = document.getElementById("dd-toast"); if (!e) { e = document.createElement("div"); e.id = "dd-toast"; e.setAttribute("role", "status"); document.body.appendChild(e); } e.textContent = t; e.hidden = false; clearTimeout(e._t); e._t = setTimeout(function(){ e.hidden = true; }, 4000); }
function errMsg(err){ return (err && err.message) || "try again"; }
function base(){ return "projects/" + cur + "/"; }
function proj(){ return data.project || {}; }
function appDraft(){ return data.draws.filter(function(d){ return d.prepared && d.status === "draft"; }).sort(function(a, b){ return String(b.prepared.at || "").localeCompare(String(a.prepared.at || "")); })[0] || null; }
function drawById(id){ return data.draws.filter(function(d){ return d.id === id; })[0] || null; }
function invById(id){ return data.invoices.filter(function(i){ return i.id === id; })[0] || null; }

// ---- the only two writes: a prepared draft is only ever "draft"; the project keeps only its draw settings ----
function saveDraft(id, patch){
  var p = {}; Object.keys(patch).forEach(function(k){ if (k !== "status" && k !== "fundedDate" && k !== "fundedAmount") p[k] = patch[k]; });
  p.status = "draft"; p.updatedAt = new Date().toISOString();
  return db.doc(base() + "draws/" + id).set(p, {merge:true});
}
function saveSettings(patch){
  var s = Object.assign({}, proj().drawSettings || {}, patch);
  return db.doc("projects/" + cur).set({drawSettings:s}, {merge:true});
}
function link(invId, drawId){ return db.doc(base() + "invoices/" + invId).update({drawId:drawId, updatedAt:new Date().toISOString()}); }

// ---- data for the open project ----
function watch(pid){
  unsub.splice(0).forEach(function(u){ try { u(); } catch(e){} });
  data = {project:null, draws:[], invoices:[]}; cur = pid; crew = {};
  var col = function(n, f){ unsub.push(db.collection(base() + n).onSnapshot(function(s){ if (cur !== pid) return; f(s.docs.map(function(d){ var x = d.data() || {}; x.id = d.id; return x; })); if (openId || preview) paint(); pkDrawsPut(); }, function(){})); };
  unsub.push(db.collection("projects").doc(pid).onSnapshot(function(s){ if (cur !== pid) return; data.project = s.exists ? s.data() : null; if (openId) paint(); }, function(){}));
  col("draws", function(x){ data.draws = x; });
  col("invoices", function(x){ data.invoices = x; });
}
window.__ubDrawDraft = function(pid, view){
  var b = document.getElementById("btn-prep-draw");
  var real = pid && pid.indexOf("__") !== 0, on = view === "invoices" && real;
  if (b) { b.hidden = !on; b.textContent = W("ui.btn"); }
  pkDrawsButton(pid, view);
  if (!(on || (view === "draws" && real && office))) return;
  if (pid === cur) return;
  if (!db) { Promise.all([window.claude.use("db"), window.claude.use("downloads")]).then(function(r){ db = r[0]; downloads = r[1]; window.__ubDrawDraft(pid, view); }); return; }
  close(); watch(pid);
};
document.addEventListener("click", function(e){
  var b = e.target.closest && e.target.closest("#btn-prep-draw"); if (!b) return;
  e.preventDefault(); start();
});

// ---- crew hours from the time clock (owner/admin/office only; the draft keeps only totals) ----
function period(d){ return DD.laborPeriod(d.cutoff, d.billingDate || today()); }
function fetchCrew(d){
  var pr = period(d);
  return fetch("/api/hub/draw-labor?project=" + encodeURIComponent(cur) + "&from=" + encodeURIComponent(pr.from) + "&to=" + encodeURIComponent(pr.to), {credentials:"same-origin", cache:"no-store"})
    .then(function(r){ if (r.status === 403) return {office:true}; if (!r.ok) throw new Error("the server answered " + r.status); return r.json(); })
    .then(function(j){ if (!j.office) crew[d.id] = {from:pr.from, to:pr.to, entries:j.entries || [], other:j.other || []}; return j; });
}
// What the draft keeps: totals and counts only (no names, no per-person hours); "labor" is cleared.
function crewSummary(id, people, extra){ return saveDraft(id, Object.assign({labor:null}, DD.laborSummary(people), extra || {})); }
function loadCrew(id, quiet){
  var d = drawById(id); if (!d) return Promise.resolve();
  return fetchCrew(d).then(function(j){
    if (j.office) return saveDraft(id, {laborState:"office"});
    var r = DD.laborLines(j.entries, proj());
    return crewSummary(id, r.people, {laborUnapproved:r.unapproved, laborState:"loaded", laborFrom:j.from || "", laborTo:j.to || ""})
      .then(function(){ if (!quiet) toast(W("toast.crew", {n:r.people.length})); });
  }).catch(function(err){ toast(W("toast.crewFail", {msg:errMsg(err)})); });
}
// Office: the live per-person lines (fetched once per open draft). Everyone else: one total line, or none.
function crewPeople(d, project){ var c = crew[d.id]; return c ? DD.laborLines(c.entries, project || proj()).people : []; }
function ensureCrew(d){
  if (!office || crew[d.id] || crewBusy[d.id] || d.laborState !== "loaded") return;
  crewBusy[d.id] = true;
  fetchCrew(d).catch(function(){ return null; }).then(function(){ crewBusy[d.id] = false; if (crew[d.id] && openId === d.id) paint(); });
}

// "Other location" hours of the same people in the period (0032): listed for the office, never priced or billed
function notProject(d){
  var c = office && crew[d.id], o = c && c.other || [];
  if (!o.length) return '';
  return '<div class="dd-crewh" style="margin-top:10px"><b>' + esc(W("ui.notProject")) + '</b> <span class="faint">' + esc(W("ui.notProjectHint")) + '</span></div>' +
    '<table class="dd-t" id="dd-other-t"><thead><tr><th>' + esc(W("ui.person")) + '</th><th>' + esc(W("ui.day")) + '</th><th>' + esc(W("ui.place")) + '</th><th class="r">' + esc(W("ui.hours")) + '</th></tr></thead><tbody>' +
    o.map(function(x){ return '<tr><td>' + esc(x.name) + '</td><td>' + esc(fdate(x.day)) + '</td><td>' + esc(x.place) + (x.approved ? '' : ' <span class="faint">(' + esc(W("ui.unapproved")) + ')</span>') + '</td><td class="r">' + esc((x.minutes / 60).toFixed(2)) + '</td></tr>'; }).join("") +
    '</tbody></table>';
}

// ---- the button: open the app's draft, or show what the next draft would hold ----
function start(){
  if (!db || !cur) return;
  pick = {}; pickAdd = {}; pkWarn = [];
  var d = appDraft();
  if (d) { openId = d.id; preview = null; paint(); return; }
  preview = DD.plan({draws:data.draws, invoices:data.invoices, project:proj(), company:company});
  openId = null; paint();
}
function create(){
  if (busy || !preview) return;
  if (!office) { toast(PW("pk.createOffice")); return; }
  if (appDraft()) { start(); return; }        // someone (or another tab) made one meanwhile
  busy = true;
  var p = Object.assign({}, preview, {lines:pickedLines()}), id = uid(), prevApp = data.draws.filter(function(d){ return d.prepared; }).sort(function(a, b){ return String(b.updatedAt || "").localeCompare(String(a.updatedAt || "")); })[0] || {};
  var rec = {number:p.number, requestedDate:"", requestedAmount:"",
    notes:"Prepared by the app " + today() + (me ? " for " + me : "") + ": bills after " + (p.last ? p.last.label + " (sent " + fdate(p.cutoff) + ")" : "the start of the job") + ". Draft — for Nicole to check. Not sent.",
    prepared:{by:"app", byName:me, at:new Date().toISOString(), label:"Draft — for Nicole"}, review:"draft",
    basedOn:p.last ? {drawId:p.last.id, number:p.last.number, sentDate:p.last.sentDate} : null, cutoff:p.cutoff,
    lines:p.lines, extra:[], removed:preview.lines.filter(function(l){ return pick[l.invoiceId] === false; }).map(function(l){ return l.invoiceId; }), laborState:"", billingDate:today(), cumulative:true,
    // the fee % is the project's (or 12%); a one-off % is set on the draft by Nicole. Her own entries on the last app
    // draft of this job (client block, scope, terms) are offered again for her to check; nothing else is pre-filled.
    feePct:null, client:prevApp.client || "", scope:prevApp.scope || "", terms:prevApp.terms || ""};
  saveDraft(id, rec).then(function(){
    return p.lines.reduce(function(q, l){ return q.then(function(){ return link(l.invoiceId, id); }); }, Promise.resolve());
  }).then(function(){ openId = id; preview = null; toast(W("toast.made", {draw:DD.drawLabel(rec), n:p.lines.length})); return loadCrew(id, true); })
    .catch(function(err){ toast(W("toast.fail", {msg:errMsg(err)})); })
    .then(function(){ busy = false; paint(); });
}

// ---- the panel ----
function close(){ openId = null; preview = null; var o = document.getElementById("dd-overlay"); if (o) o.remove(); }
function shell(inner){
  var o = document.getElementById("dd-overlay");
  if (!o) {
    o = document.createElement("div"); o.id = "dd-overlay"; o.setAttribute("role", "dialog"); o.setAttribute("aria-modal", "true"); o.setAttribute("aria-label", W("ui.btn"));
    document.body.appendChild(o);
    o.addEventListener("click", onClick); o.addEventListener("change", onChange);
    o.addEventListener("keydown", function(e){ if (e.key === "Escape") close(); });
  }
  var keep = document.activeElement && o.contains(document.activeElement) ? document.activeElement.id : "";
  o.innerHTML = '<div class="dd-box">' + inner + '</div>';
  if (keep && document.getElementById(keep)) document.getElementById(keep).focus();
}
function secOptions(sel){
  return '<option value="">' + esc(W("ui.pick")) + '</option>' + DD.sections(proj()).map(function(s){ return '<option value="' + esc(s.id) + '"' + (s.id === sel ? " selected" : "") + '>' + esc(s.name) + '</option>'; }).join("");
}
function tradeOptions(sel){ return '<option value="">' + esc(W("ui.pickTrade")) + '</option>' + DD.TRADES.map(function(t){ return '<option value="' + t + '"' + (t === sel ? " selected" : "") + '>' + esc(W("t." + t)) + '</option>'; }).join(""); }
function noteHtml(l){
  var n = (l.notes && l.notes.length) ? l.notes.map(function(c){ return DD.say(LANG, c); }).join(" · ") : (l.note || "");
  return n ? '<div class="dd-note">' + esc(n) + '</div>' : '';
}
function reasonOf(s){ return s.code ? DD.say(LANG, s.code) : s.reason; }
function skippedHtml(list, addable, attr){
  if (!list.length) return "";
  return '<details class="dd-skip"><summary>' + esc(W("ui.leftOff", {n:list.length})) + '</summary><table class="dd-t"><tbody>' + list.map(function(s){
    var k = s.code && s.code.k;
    return '<tr><td>' + esc(s.vendor) + (s.invoiceNo ? ' <span class="faint">#' + esc(s.invoiceNo) + '</span>' : '') + '<div class="faint">' + esc(fdate(s.invoiceDate)) + '</div></td><td class="r">' + money(s.amount) + '</td><td class="dd-why">' + esc(reasonOf(s)) + '</td><td>' +
      (addable && k !== "r.statement" && k !== "r.onDraft" ? '<button class="btn btn-sm" type="button" ' + (attr || "data-dd-add") + '="' + esc(s.invoiceId) + '">' + esc(W("ui.addAnyway")) + '</button>' : '') + '</td></tr>';
  }).join("") + '</tbody></table></details>';
}
function liveLines(d){
  return (d.lines || []).map(function(l){ var i = invById(l.invoiceId); return i ? Object.assign({}, l, {vendor:i.vendor || l.vendor, invoiceNo:i.invoiceNo || l.invoiceNo, invoiceDate:i.invoiceDate || l.invoiceDate, amount:DD.cents(i.amount) / 100, gone:i.drawId !== d.id}) : Object.assign({}, l, {gone:true}); });
}
function labor(d){ return office ? crewPeople(d) : DD.crewTotalLine(d); }
// The live lines only when the office has them; otherwise needCodes uses the draft's counts.
function laborForNeeds(d){ return office && crew[d.id] ? crewPeople(d) : undefined; }
function paint(){
  if (!openId && !preview) return;
  if (preview) return paintPreview();
  var d = drawById(openId);
  if (!d) { close(); return; }
  var X = '<button class="btn btn-ghost" type="button" data-dd-close aria-label="' + esc(W("ui.close")) + '">✕</button>';
  if (d.status !== "draft") { shell('<div class="dd-head"><h2>' + esc(DD.drawLabel(d)) + '</h2>' + X + '</div><p>' + esc(W("ui.nowStatus", {status:d.status})) + '</p>'); return; }
  ensureCrew(d);
  var st = DD.settings(proj()), lines = liveLines(d), lab = labor(d), fee = DD.feeOf(d, proj()), oneOff = d.feePct !== null && d.feePct !== undefined && d.feePct !== "";
  var t = DD.totals(lines.filter(function(l){ return !l.gone; }), d.extra, fee, d.retainerCredit, lab);
  var need = DD.needCodes(Object.assign({}, d, {lines:lines}), proj(), laborForNeeds(d));
  var groups = DD.group(lines, d.extra || [], proj(), [], []);
  var fresh = DD.plan({draws:data.draws, invoices:data.invoices, project:proj(), company:company, draftId:d.id});
  var onIds = {}; lines.forEach(function(l){ onIds[l.invoiceId] = 1; });
  var removed = {}; (d.removed || []).forEach(function(x){ removed[x] = 1; });
  var arrived = fresh.lines.filter(function(l){ return !onIds[l.invoiceId]; });
  var ready = d.review === "ready", dis = ready ? " disabled" : "";
  var rows = groups.map(function(g){
    var own = g.items.filter(function(it){ return it.kind === "extra"; });
    if (!own.length) return "";
    return '<tr class="dd-sec"><td colspan="5">' + esc(g.name) + '</td></tr>' + own.map(function(it){
      var l = it.line;
      if (it.kind === "extra") return '<tr><td><span class="dd-ind">' + esc(l.label) + '</span> <span class="faint">' + esc(W("ui.entered")) + '</span></td><td></td><td class="r">' + money(l.amount) + '</td><td><select class="input dd-sel" data-dd-xsec="' + esc(l.id) + '" aria-label="' + esc(W("ui.section")) + '"' + dis + '>' + secOptions(l.section) + '</select></td><td><button class="btn btn-sm" type="button" data-dd-xdel="' + esc(l.id) + '"' + dis + '>' + esc(W("ui.remove")) + '</button></td></tr>';
      return '<tr class="' + (l.gone ? "dd-gone" : "") + '"><td><span class="dd-ind">' + esc(DD.lineLabel(l)) + '</span>' + (l.flag === "earlier" ? ' <span class="pill partial">' + esc(W("ui.earlier")) + '</span>' : '') +
        (l.gone ? ' <span class="pill overdue">' + esc(W("ui.unlinked")) + '</span>' : '') + noteHtml(l) + '</td><td class="faint">' + esc(l.invoiceNo ? "#" + l.invoiceNo : "") + '</td><td class="r">' + money(l.amount) + '</td>' +
        '<td><select class="input dd-sel" data-dd-sec="' + esc(l.invoiceId) + '" aria-label="' + esc(W("ui.section")) + '"' + dis + '>' + secOptions(l.section) + '</select></td><td><button class="btn btn-sm" type="button" data-dd-rm="' + esc(l.invoiceId) + '"' + dis + '>' + esc(W("ui.remove")) + '</button></td></tr>';
    }).join("");
  }).join("");
  var pr = period(d);
  var crewHtml = !office ? '<div class="dd-crew"><div class="dd-crewh"><b>' + esc(W("ui.crewOffice")) + '</b> <span class="faint">' + esc(W("ui.crewOfficeHint")) + '</span>' +
      (d.laborTotal ? ' <b>' + money(d.laborTotal) + '</b>' : '') + '</div></div>' : '<div class="dd-crew"><div class="dd-crewh"><b>' + esc(W("ui.crew")) + '</b> <span class="faint">' + esc(W("ui.crewHint", {from:pr.from ? fdate(pr.from) : "…", to:fdate(pr.to)})) + '</span>' +
      (ready ? '' : ' <button class="btn btn-sm" type="button" data-dd-crew>' + esc(W("ui.loadCrew")) + '</button>') + '</div>' +
    (lab.length ? '<table class="dd-t" id="dd-crew-t"><thead><tr><th>' + esc(W("ui.person")) + '</th><th class="r">' + esc(W("ui.hours")) + '</th><th>' + esc(W("ui.trade")) + '</th><th class="r">' + esc(W("ui.rate")) + '</th><th class="r">' + esc(W("ui.amount")) + '</th></tr></thead><tbody>' +
      lab.map(function(p){ return '<tr><td>' + esc(p.name) + '</td><td class="r">' + esc(p.hours.toFixed(2)) + '</td><td><select class="input dd-sel" data-dd-trade="' + esc(p.userId) + '" aria-label="' + esc(W("ui.trade")) + '"' + dis + '>' + tradeOptions(p.trade) + '</select></td><td class="r">' + (p.rate === null ? '' : money(p.rate)) + '</td><td class="r">' + (p.amount === null ? '<span class="dd-needs">' + esc(W("ui.needs")) + '</span>' : money(p.amount)) + '</td></tr>'; }).join("") +
      '</tbody></table>' : (d.laborState === "loaded" ? '<div class="faint">' + esc(W("ui.noCrew")) + '</div>' : '')) + notProject(d) +
    ratesHtml(dis) + '</div>';
  shell(
    '<div class="dd-head"><div><h2>' + esc(DD.drawLabel(d)) + ' <span class="pill draw">' + esc(W(ready ? "ui.ready" : "ui.draft")) + '</span></h2>' +
      '<div class="muted">' + esc(d.basedOn ? W("ui.basis", {draw:DD.drawLabel(d.basedOn), date:fdate(d.cutoff)}) : W("ui.basisNone")) + ' ' + esc(W("ui.preparedOn", {date:fdate((d.prepared && d.prepared.at || "").slice(0, 10))})) + (d.prepared && d.prepared.byName ? ' ' + esc(W("ui.by", {name:d.prepared.byName})) : '') + '.</div></div>' + X + '</div>' +
    '<div class="dd-banner">' + esc(W("ui.banner")) + '</div>' +
    (fresh.warnCodes.length ? '<div class="dd-warn">' + fresh.warnCodes.map(function(c){ return esc(DD.say(LANG, c)); }).join("<br>") + '</div>' : '') +
    (need.length ? '<div class="dd-need"><b>' + esc(W("ui.needs")) + '</b><ul>' + need.map(function(c){ return '<li>' + esc(DD.say(LANG, c)) + '</li>'; }).join("") + '</ul></div>' : '') +
    '<div class="dd-grid">' +
      '<label class="field"><span>' + esc(W("ui.no")) + '</span><input class="input" id="dd-no" value="' + esc(d.number) + '"' + dis + '></label>' +
      '<label class="field"><span>' + esc(W("ui.bdate")) + '</span><input class="input" type="date" id="dd-bdate" value="' + esc(d.billingDate || "") + '"' + dis + '></label>' +
      '<label class="field"><span>' + esc(W("ui.fee")) + '</span><input class="input num" id="dd-fee" inputmode="decimal" value="' + esc(fee) + '"' + dis + '>' +
        '<small class="faint">' + esc(W("ui.feeHint", {pct:st.feePct, src:W(st.feeFromProject ? "ui.feeProject" : "ui.feeDefault")})) + '</small>' +
        '<small><label class="dd-check"><input type="checkbox" id="dd-oneoff"' + (oneOff ? " checked" : "") + dis + '> ' + esc(W("ui.oneOff", {pct:st.feePct})) + '</label></small></label>' +
      '<label class="field"><span>' + esc(W("ui.ret")) + '</span><input class="input num" id="dd-ret" inputmode="decimal" placeholder="0.00" value="' + esc(d.retainerCredit == null ? "" : d.retainerCredit) + '"' + dis + '></label>' +
      '<label class="field dd-wide"><span>' + esc(W("ui.client")) + '</span><textarea class="input" id="dd-client" rows="3"' + dis + '>' + esc(d.client || "") + '</textarea></label>' +
      '<label class="field"><span>' + esc(W("ui.scope")) + '</span><input class="input" id="dd-scope" value="' + esc(d.scope || "") + '"' + dis + '></label>' +
      '<label class="field dd-wide"><span>' + esc(W("ui.terms")) + '</span><input class="input" id="dd-terms" placeholder="' + esc(W("ui.termsPh")) + '" value="' + esc(d.terms || "") + '"' + dis + '></label>' +
      '<label class="dd-check dd-wide"><input type="checkbox" id="dd-cum"' + (d.cumulative !== false ? " checked" : "") + dis + '> ' + esc(W("ui.cumulative")) + '</label>' +
    '</div>' +
    (lines.length ? pkTable(blocksHtml(lines, "draft", dis), "draft") : '<p class="muted">' + esc(W("ui.noLines")) + '</p>') +
    (rows ? '<div class="table-wrap"><table class="dd-t"><thead><tr><th>' + esc(W("ui.entered")) + '</th><th></th><th class="r">' + esc(DD.drawLabel(d)) + '</th><th>' + esc(W("ui.section")) + '</th><th></th></tr></thead><tbody>' + rows + '</tbody></table></div>' : '') +
    crewHtml +
    (ready ? '' : '<div class="dd-add"><b>' + esc(W("ui.addLine")) + '</b> <span class="faint">' + esc(W("ui.addLineHint")) + '</span>' +
      '<div class="dd-addrow"><select class="input" id="dd-xsec" aria-label="' + esc(W("ui.section")) + '">' + secOptions("") + '</select><input class="input" id="dd-xlbl" placeholder="' + esc(W("ui.addLinePh")) + '" aria-label="' + esc(W("ui.desc")) + '"><input class="input num" id="dd-xamt" inputmode="decimal" placeholder="0.00" aria-label="' + esc(W("ui.amount")) + '"><button class="btn" type="button" data-dd-xadd>' + esc(W("ui.addBtn")) + '</button></div></div>') +
    '<div class="dd-tot"><div><span>' + esc(W("ui.hard")) + '</span><b>' + money(t.hard) + '</b></div><div><span>' + esc(W("ui.feeLine", {pct:fee})) + '</span><b>' + money(t.fee) + '</b></div>' +
      (t.retainer ? '<div><span>' + esc(W("ui.retLine")) + '</span><b>− ' + money(t.retainer) + '</b></div>' : '') + '<div class="dd-sum"><span>' + esc(W("ui.total")) + '</span><b>' + money(t.total) + '</b></div></div>' +
    (arrived.length && !ready ? '<div class="dd-new"><b>' + esc(W("ui.arrived", {n:arrived.length})) + '</b> <span class="faint">' + esc(W("ui.arrivedHint")) + '</span><table class="dd-t"><tbody>' + arrived.map(function(l){
      return '<tr><td>' + esc(DD.lineLabel(l)) + (removed[l.invoiceId] ? ' <span class="faint">' + esc(W("ui.youRemoved")) + '</span>' : '') + noteHtml(l) + '</td><td class="faint">' + esc(l.invoiceNo ? "#" + l.invoiceNo : "") + '</td><td class="r">' + money(l.amount) + '</td><td><button class="btn btn-sm" type="button" data-dd-add="' + esc(l.invoiceId) + '">' + esc(W("ui.add")) + '</button></td></tr>'; }).join("") + '</tbody></table></div>' : '') +
    skippedHtml(fresh.skipped.filter(function(s){ return !onIds[s.invoiceId] && !removed[s.invoiceId]; }), !ready) +
    pkHtml(d) +
    '<div class="dd-foot">' +
      '<button class="btn" type="button" data-dd-xlsx>' + esc(W("ui.xlsx")) + '</button>' +
      '<button class="btn" type="button" data-dd-pdf>' + esc(W("ui.pdf")) + '</button>' +
      '<button class="btn" type="button" data-dd-backup>' + esc(W("ui.backup")) + '</button>' +
      '<span class="dd-sp"></span>' +
      (ready ? '<button class="btn" type="button" data-dd-unready>' + esc(W("ui.unready")) + '</button>' : '<button class="btn btn-danger" type="button" data-dd-del>' + esc(W("ui.delete")) + '</button><button class="btn btn-primary" type="button" data-dd-ready' + (need.length ? ' disabled title="' + esc(W("ui.fillFirst")) + '"' : '') + '>' + esc(W("ui.markReady")) + '</button>') +
    '</div>');
  pkSortable();
}
function paintPreview(){
  var p = preview;
  shell('<div class="dd-head"><div><h2>' + esc(W("ui.prep", {draw:DD.drawLabel({number:p.number})})) + '</h2><div class="muted">' +
      esc(p.last ? W("ui.lastIs", {draw:p.last.label, date:fdate(p.cutoff)}) : W("ui.noneYet")) + '</div></div>' +
      '<button class="btn btn-ghost" type="button" data-dd-close aria-label="' + esc(W("ui.close")) + '">✕</button></div>' +
    (p.warnCodes.length ? '<div class="dd-warn">' + p.warnCodes.map(function(c){ return esc(DD.say(LANG, c)); }).join("<br>") + '</div>' : '') +
    previewHtml() +
    skippedHtml(p.skipped.filter(function(s){ return !pickAdd[s.invoiceId]; }), office, "data-pk-addany") +
    '<div class="dd-banner">' + esc(W("ui.createBanner")) + '</div>' +
    (office ? '' : '<div class="dd-warn">' + esc(PW("pk.createOffice")) + '</div>') +
    '<div class="dd-foot"><span class="dd-sp"></span><button class="btn" type="button" data-dd-close>' + esc(W("ui.cancel")) + '</button><button class="btn btn-primary" type="button" data-dd-create' + (busy || !office ? " disabled" : "") + '>' + esc(W("ui.create")) + '</button></div>');
}

// ---- edits ----
function cur$(){ return drawById(openId); }
function setLines(fn){ var d = cur$(); if (!d) return Promise.resolve(); var r = fn((d.lines || []).slice(), (d.removed || []).slice()); return saveDraft(d.id, {lines:r[0], removed:r[1]}); }
function onClick(e){
  var t = e.target.closest("button"); if (!t || t.disabled) return;
  var d = cur$(), ds = t.dataset;
  if (ds.ddClose !== undefined) { close(); return; }
  if (ds.ddCreate !== undefined) { create(); return; }
  if (ds.pkAddany && preview) { pickAdd[ds.pkAddany] = true; delete pick[ds.pkAddany]; paint(); return; }
  if (!d) return;
  if (pkClick(t, d)) return;
  if (ds.ddRm) {
    var id = ds.ddRm;
    setLines(function(ls, rm){ return [ls.filter(function(l){ return l.invoiceId !== id; }), rm.indexOf(id) < 0 ? rm.concat([id]) : rm]; })
      .then(function(){ var i = invById(id); return i && i.drawId === d.id ? link(id, "") : null; }).then(function(){ toast(W("toast.removed")); });
    return;
  }
  if (ds.ddAdd) {
    var aid = ds.ddAdd, inv = invById(aid); if (!inv) return;
    if (inv.drawId && inv.drawId !== d.id && drawById(inv.drawId)) { toast(W("toast.onOther", {draw:DD.drawLabel(drawById(inv.drawId))})); return; }
    var fresh = DD.plan({draws:data.draws, invoices:data.invoices, project:proj(), company:company, draftId:d.id});
    var l = fresh.lines.filter(function(x){ return x.invoiceId === aid; })[0], sk = fresh.skipped.filter(function(x){ return x.invoiceId === aid; })[0];
    if (sk && sk.code && sk.code.k === "r.statement") { toast(DD.say(LANG, sk.code) + "."); return; }
    if (!l) { var hand = sk ? {k:"r.hand", v:{why:sk.reason}} : {k:"r.handOnly"};
      l = {invoiceId:aid, vendor:inv.vendor || "", invoiceNo:inv.invoiceNo || "", invoiceDate:inv.invoiceDate || "", amount:DD.cents(inv.amount) / 100, section:DD.isEas(inv.vendor) ? DD.laborId(proj()) : (inv.category || ""), flag:"added", eas:DD.isEas(inv.vendor), notes:[hand], note:DD.say("en", hand)}; }
    setLines(function(ls, rm){ return [ls.filter(function(x){ return x.invoiceId !== aid; }).concat([l]), rm.filter(function(x){ return x !== aid; })]; })
      .then(function(){ return link(aid, d.id); }).then(function(){ toast(W("toast.added")); });
    return;
  }
  if (ds.ddXadd !== undefined) {
    var lbl = $("#dd-xlbl").value.trim(), amt = $("#dd-xamt").value.replace(/[$,\s]/g, ""), sec = $("#dd-xsec").value;
    if (!lbl || !isFinite(Number(amt)) || amt === "") { toast(W("toast.enter")); return; }
    saveDraft(d.id, {extra:(d.extra || []).concat([{id:"x" + Date.now().toString(36), section:sec, label:lbl, amount:DD.cents(amt) / 100}])});
    return;
  }
  if (ds.ddXdel) { saveDraft(d.id, {extra:(d.extra || []).filter(function(x){ return x.id !== ds.ddXdel; })}); return; }
  if (ds.ddCrew !== undefined) { t.disabled = true; loadCrew(d.id).then(function(){ t.disabled = false; }); return; }
  if (ds.ddReady !== undefined) {
    var lines = (d.lines || []).filter(function(l){ var i = invById(l.invoiceId); return i && i.drawId === d.id; }).map(function(l){ var i = invById(l.invoiceId); return Object.assign({}, l, {amount:DD.cents(i.amount) / 100}); });
    var lab = labor(d), fee = DD.feeOf(d, proj()), tt = DD.totals(lines, d.extra, fee, d.retainerCredit, lab);
    if (DD.needCodes(Object.assign({}, d, {lines:lines}), proj(), laborForNeeds(d)).length || tt.total === null) return;
    // Nicole's own press: the requested amount and date are filled from her sheet. The status stays Draft.
    // The crew stays totals only (office: the live lines' totals; others: the totals already on the draft).
    var used = {}, rr = DP.rates(proj()); Object.keys(rr).forEach(function(k){ if (rr[k] !== null) used[k] = rr[k]; });
    var rp = Object.assign({review:"ready", readyAt:new Date().toISOString(), readyBy:me, lines:lines, labor:null, feePctUsed:fee, requestedAmount:tt.total, requestedDate:d.billingDate, totals:tt, laborRatesUsed:used},
      office && crew[d.id] ? DD.laborSummary(lab) : {});
    saveDraft(d.id, rp).then(function(){ toast(W("toast.ready")); });
    return;
  }
  if (ds.ddUnready !== undefined) { saveDraft(d.id, {review:"draft", readyAt:"", readyBy:"", requestedAmount:"", requestedDate:""}); return; }
  if (ds.ddDel !== undefined) {
    if (t.dataset.armed !== "1") { t.dataset.armed = "1"; t.textContent = W("ui.deleteAgain"); setTimeout(function(){ if (t.isConnected) { t.dataset.armed = ""; t.textContent = W("ui.delete"); } }, 4000); return; }
    var ids = data.invoices.filter(function(i){ return i.drawId === d.id; }).map(function(i){ return i.id; });
    ids.reduce(function(q, id){ return q.then(function(){ return link(id, ""); }); }, Promise.resolve())
      .then(function(){ return db.doc(base() + "draws/" + d.id).delete(); })
      .then(function(){ close(); toast(W("toast.deleted")); });
    return;
  }
  if (ds.ddXlsx !== undefined) { downloadXlsx(d); return; }
  if (ds.ddPdf !== undefined) { downloadCoverPdf(d, t); return; }
  if (ds.ddBackup !== undefined) { downloadBackup(d, t); return; }
}
function numIn(s){ s = String(s).replace(/[$,%\s]/g, ""); return s === "" || !isFinite(Number(s)) ? null : Number(s); }
function onChange(e){
  var t = e.target, d = cur$();
  if (pkChange(t, d)) return;
  if (!d) return;
  if (t.dataset.ddSec) { var id = t.dataset.ddSec, v = t.value; setLines(function(ls, rm){ return [ls.map(function(l){ return l.invoiceId === id ? Object.assign({}, l, {section:v}) : l; }), rm]; }); return; }
  if (t.dataset.ddXsec) { var xid = t.dataset.ddXsec, xv = t.value; saveDraft(d.id, {extra:(d.extra || []).map(function(x){ return x.id === xid ? Object.assign({}, x, {section:xv}) : x; })}); return; }
  if (t.dataset.ddTrade) {
    if (!office) return;
    // the trade sets the rate; it is remembered for this person on this project (next drafts reuse it)
    var who = t.dataset.ddTrade, tr = t.value, ct = Object.assign({}, (proj().drawSettings || {}).crewTrade || {});
    if (tr) ct[who] = tr; else delete ct[who];
    var pj = Object.assign({}, proj(), {drawSettings:Object.assign({}, proj().drawSettings || {}, {crewTrade:ct})});
    saveSettings({crewTrade:ct}).then(function(){ return crewSummary(d.id, crewPeople(d, pj)); });
    return;
  }
  var rm = /^dd-rate-(\w+)$/.exec(t.id || "");
  if (rm) {
    // a billing rate (per project, no default); blank clears it (Needs input again)
    var r = numIn(t.value); if (String(t.value).trim() !== "" && (r === null || r < 0)) { paint(); return; }
    var rates = Object.assign({}, DD.settings(proj()).rates); rates[rm[1]] = r;
    if (!office) { paint(); return; }
    saveSettings({laborRates:rates}).then(function(){ var d2 = cur$(); if (d2 && crew[d2.id]) return crewSummary(d2.id, crewPeople(d2, Object.assign({}, proj(), {drawSettings:Object.assign({}, proj().drawSettings || {}, {laborRates:rates})}))); });
    return;
  }
  if (t.id === "dd-fee") {
    var f = numIn(t.value); if (f === null || f < 0 || f > 100) { paint(); return; }
    // one-off: only this draw; otherwise it becomes the project's fee % (the next drafts reuse it)
    if ($("#dd-oneoff") && $("#dd-oneoff").checked) saveDraft(d.id, {feePct:f});
    else saveSettings({feePct:f}).then(function(){ return saveDraft(d.id, {feePct:null}); });
    return;
  }
  if (t.id === "dd-oneoff") { saveDraft(d.id, {feePct:t.checked ? DD.feeOf(d, proj()) : null}); return; }
  if (t.id === "dd-cum") { saveDraft(d.id, {cumulative:t.checked}); return; }
  if (t.id === "dd-ret") saveDraft(d.id, {retainerCredit:numIn(t.value)});
  else if (t.id === "dd-bdate") saveDraft(d.id, {billingDate:t.value});
  else if (t.id === "dd-client") saveDraft(d.id, {client:t.value.slice(0, 600)});
  else if (t.id === "dd-scope") saveDraft(d.id, {scope:t.value.slice(0, 200)});
  else if (t.id === "dd-terms") saveDraft(d.id, {terms:t.value.slice(0, 300)});
  else if (t.id === "dd-no") { var n = t.value.trim(); if (n) saveDraft(d.id, {number:/^\d+$/.test(n) ? +n : n.slice(0, 80)}); }
}

// ---- the sheet's rows (shared by Excel and PDF): cumulative, amounts only on this draw ----
function sheet(d){
  var lines = (d.lines || []).filter(function(l){ var i = invById(l.invoiceId); return i && i.drawId === d.id; }).map(function(l){ var i = invById(l.invoiceId); return Object.assign({}, l, {amount:DD.cents(i.amount) / 100, vendor:i.vendor || l.vendor, invoiceDate:i.invoiceDate || l.invoiceDate}); });
  var lab = labor(d).filter(function(p){ return p.amount !== null; }), fee = DD.feeOf(d, proj());
  var past = d.cumulative !== false ? DD.history({draws:data.draws, invoices:data.invoices, project:proj(), draftId:d.id, current:lines}) : [];
  // the materials invoices roll up to ONE line ("Materials — Draw 9"); the crew is one line per trade
  var roll = DP.rollMaterials(lines, invById, proj(), d), trades = DP.tradeLines(lab);
  var extra = (d.extra || []).concat(roll.roll ? [{id:roll.roll.id, section:roll.roll.section, label:roll.roll.label, amount:roll.roll.amount, roll:roll.roll.ids.length}] : []);
  var groups = DD.group(roll.lines, extra, proj(), past, trades), t = DD.totals(lines, d.extra, fee, d.retainerCredit, lab);
  var crewTotal = lab.reduce(function(a, p){ return a + DD.cents(p.amount); }, 0) / 100;
  // for the billed-to-date sheet: materials without a section count under the Materials section of the roll-up line
  var sumLines = lines.map(function(l){ return roll.roll && !l.section && roll.roll.ids.indexOf(l.invoiceId) >= 0 ? Object.assign({}, l, {section:roll.roll.section}) : l; });
  var rows = [];
  groups.forEach(function(g){
    rows.push({kind:"section", text:g.name});
    g.items.forEach(function(it){
      var l = it.line;
      if (it.kind === "past") rows.push({kind:"line", text:l.label || DD.lineLabel(l), amount:null, comment:l.draw});
      else if (it.kind === "bill") rows.push({kind:"line", text:DD.lineLabel(l), amount:l.amount, comment:l.eas ? "Labor (EAS Framing)" : l.flag === "earlier" ? "Earlier bill" : ""});
      else if (it.kind === "labor") rows.push({kind:"line", text:l.total ? l.name : (l.label || DD.laborLabel(l)), amount:l.amount, comment:"Time clock"});
      else rows.push({kind:"line", text:l.label, amount:l.amount, comment:l.roll ? l.roll + " supplier invoice" + (l.roll === 1 ? "" : "s") : ""});
    });
  });
  var bd = d.billingDate || today(), m = /^(\d{4})-(\d{2})-(\d{2})/.exec(bd);
  var month = m ? ["January","February","March","April","May","June","July","August","September","October","November","December"][+m[2] - 1] + " " + m[1] : "";
  return {lines:roll.lines, allLines:lines, sumLines:sumLines, labor:lab, trades:trades, crewTotal:crewTotal, fee:fee, groups:groups, rows:rows, totals:t, label:DD.drawLabel(d), month:month, date:m ? m[2] + "/" + m[3] + "/" + m[1].slice(2) : "", projectName:(data.project && data.project.name) || ""};
}
function fileName(d, suffix, ext){ return DD.fileBase(company, (data.project && data.project.name) || "Project", d.number, d.billingDate || today(), suffix) + "." + ext; }
function save(name, blob){ return downloads.save({filename:name, data:blob}).then(function(){ toast(W("toast.saved", {name:name})); }, function(err){ if (!(err && err.code === "declined")) toast(W("toast.saveFail", {msg:errMsg(err)})); }); }

// ---- Excel (.xlsx, written here: a plain zip of the sheet's XML parts) ----
var CRC = (function(){ var t = []; for (var n = 0; n < 256; n++) { var c = n; for (var k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(b){ var c = 0xFFFFFFFF; for (var i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
function zip(files){
  var enc = new TextEncoder(), parts = [], central = [], off = 0;
  function u16(v){ return [v & 255, (v >>> 8) & 255]; } function u32(v){ return [v & 255, (v >>> 8) & 255, (v >>> 16) & 255, (v >>> 24) & 255]; }
  files.forEach(function(f){
    var name = enc.encode(f.name), body = enc.encode(f.text), crc = crc32(body);
    var head = [].concat(u32(0x04034b50), u16(20), u16(0x0800), u16(0), u16(0), u16(0x21), u32(crc), u32(body.length), u32(body.length), u16(name.length), u16(0));
    parts.push(new Uint8Array(head), name, body);
    central.push(new Uint8Array([].concat(u32(0x02014b50), u16(20), u16(20), u16(0x0800), u16(0), u16(0), u16(0x21), u32(crc), u32(body.length), u32(body.length), u16(name.length), u16(0), u16(0), u16(0), u16(0), u32(0), u32(off))), name);
    off += head.length + name.length + body.length;
  });
  var csize = central.reduce(function(a, x){ return a + x.length; }, 0);
  var end = new Uint8Array([].concat(u32(0x06054b50), u16(0), u16(0), u16(files.length), u16(files.length), u32(csize), u32(off), u16(0)));
  return new Blob(parts.concat(central, [end]), {type:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"});
}
function x(s){ return String(s == null ? "" : s).replace(/[&<>"]/g, function(c){ return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]; }).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, ""); }
function downloadXlsx(d){
  var s = sheet(d), R = [], r = 0;
  function row(cells){ r++; R.push('<row r="' + r + '">' + cells.map(function(c, k){ if (c == null || c === "") return ""; var ref = "ABC"[k] + r;
    if (typeof c === "object") return typeof c.n === "number" ? '<c r="' + ref + '" s="' + (c.s || 2) + '"><v>' + c.n + '</v></c>' : '<c r="' + ref + '" t="inlineStr" s="' + (c.s || 0) + '"><is><t xml:space="preserve">' + x(c.t) + '</t></is></c>';
    return '<c r="' + ref + '" t="inlineStr"><is><t xml:space="preserve">' + x(c) + '</t></is></c>'; }).join("") + '</row>'); }
  row([{t:company, s:1}]); row(["Client Information:"]);
  String(d.client || "").split(/\n/).forEach(function(l){ if (l.trim()) row([l.trim()]); });
  if (d.scope) row(["Scope: " + d.scope]);
  row([]); row([{t:"Month", s:1}, {t:"Invoice Date", s:1}, {t:"Invoice Amount", s:1}]);
  row([s.month, s.date, s.totals.total === null ? "Needs input" : {n:s.totals.total, s:2}]);
  row([]); row([{t:"Overview of Service", s:1}, {t:s.label, s:1}, {t:"Comments", s:1}]);
  s.rows.forEach(function(x2){ if (x2.kind === "section") row([{t:x2.text, s:1}]); else row(["    " + x2.text, x2.amount === null ? "" : {n:x2.amount, s:2}, x2.comment]); });
  row([]);
  row([{t:"Hard Costs", s:1}, {n:s.totals.hard, s:3}]);
  row([{t:"Contractor's Fee (" + s.fee + "%)", s:1}, s.totals.fee === null ? "Needs input" : {n:s.totals.fee, s:3}]);
  if (s.totals.retainer) row([{t:"Retainer Credited", s:1}, {n:-s.totals.retainer, s:3}]);
  row([{t:"Total", s:1}, s.totals.total === null ? "Needs input" : {n:s.totals.total, s:3}]);
  if (d.terms) { row([]); row([d.terms]); }
  row([]); row(["DRAFT — prepared by the app for Nicole to check. Not sent."]);
  var sheetXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><cols><col min="1" max="1" width="62" customWidth="1"/><col min="2" max="2" width="18" customWidth="1"/><col min="3" max="3" width="30" customWidth="1"/></cols><sheetData>' + R.join("") + '</sheetData></worksheet>';
  var styles = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="1"><numFmt numFmtId="164" formatCode="&quot;$&quot;#,##0.00;-&quot;$&quot;#,##0.00"/></numFmts><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="4"><xf/><xf fontId="1" applyFont="1"/><xf numFmtId="164" applyNumberFormat="1"/><xf numFmtId="164" fontId="1" applyNumberFormat="1" applyFont="1"/></cellXfs></styleSheet>';
  var files = [
    {name:"[Content_Types].xml", text:'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>'},
    {name:"_rels/.rels", text:'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'},
    {name:"xl/workbook.xml", text:'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="' + x(s.label.slice(0, 31).replace(/[\\\/?*\[\]:]/g, " ")) + '" sheetId="1" r:id="rId1"/></sheets></workbook>'},
    {name:"xl/_rels/workbook.xml.rels", text:'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>'},
    {name:"xl/styles.xml", text:styles},
    {name:"xl/worksheets/sheet1.xml", text:sheetXml}
  ];
  save(fileName(d, "", "xlsx"), zip(files));
}

// ---- PDFs (pdf-lib, loaded from this site the first time) ----
var libP = null;
function pdfLib(){
  if (window.PDFLib) return Promise.resolve(window.PDFLib);
  if (libP) return libP;
  libP = new Promise(function(res, rej){
    var s = document.createElement("script"); s.src = "${PDF_LIB_URL}"; s.integrity = "${PDF_LIB_SRI}"; s.crossOrigin = "anonymous";
    s.onload = function(){ window.PDFLib ? res(window.PDFLib) : rej(new Error("the PDF tool didn't load")); };
    s.onerror = function(){ libP = null; rej(new Error("the PDF tool didn't load")); };
    document.head.appendChild(s);
  });
  return libP;
}
// Standard PDF fonts only know Latin-1: other characters become "?" rather than breaking the file.
function latin(s){ return String(s == null ? "" : s).replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, "-").replace(/×/g, "x").replace(/→/g, "->").replace(/[^\u0000-ÿ]/g, "?"); }
function textPage(doc, L, font, bold, lines){
  var p = doc.addPage([612, 792]), y = 720;
  lines.forEach(function(l){ p.drawText(latin(l.t), {x:72, y:y, size:l.size || 14, font:l.bold ? bold : font, color:L.rgb(0, 0, 0)}); y -= (l.size || 14) + 12; });
  return p;
}
function downloadCoverPdf(d, btn){
  btn.disabled = true;
  pdfLib().then(function(L){ return coverDoc(L, d); }).then(function(doc){ return doc.save(); })
    .then(function(bytes){ return save(fileName(d, "", "pdf"), new Blob([bytes], {type:"application/pdf"})); })
    .catch(function(err){ toast(W("toast.pdfFail", {msg:errMsg(err)})); })
    .then(function(){ btn.disabled = false; });
}
function coverDoc(L, d){
    return L.PDFDocument.create().then(function(doc){
      return Promise.all([doc.embedFont(L.StandardFonts.Helvetica), doc.embedFont(L.StandardFonts.HelveticaBold)]).then(function(f){
        var font = f[0], bold = f[1], s = sheet(d), pages = [], page = null, y = 0, black = L.rgb(0, 0, 0), grey = L.rgb(0.4, 0.4, 0.4);
        var amt = function(v){ return v === null ? "Needs input" : USD.format(v); };
        function right(p, t, x2, yy, fnt, size){ t = latin(t); p.drawText(t, {x:x2 - fnt.widthOfTextAtSize(t, size), y:yy, size:size, font:fnt, color:black}); }
        function head(){
          page = doc.addPage([612, 792]); pages.push(page); y = 750;
          page.drawText(latin(company), {x:40, y:y, size:14, font:bold}); y -= 18;
          page.drawText("Client Information:", {x:40, y:y, size:9, font:bold}); y -= 12;
          String(d.client || "").split(/\n/).forEach(function(l){ if (l.trim()) { page.drawText(latin(l.trim()).slice(0, 90), {x:40, y:y, size:9, font:font}); y -= 11; } });
          if (d.scope) { page.drawText(latin("Scope: " + d.scope).slice(0, 100), {x:40, y:y, size:9, font:font}); y -= 11; }
          y -= 6;
          page.drawText("Month", {x:40, y:y, size:9, font:bold}); page.drawText("Invoice Date", {x:200, y:y, size:9, font:bold}); right(page, "Invoice Amount", 420, y, bold, 9); y -= 12;
          page.drawText(latin(s.month), {x:40, y:y, size:9, font:font}); page.drawText(s.date, {x:200, y:y, size:9, font:font}); right(page, amt(s.totals.total), 420, y, font, 9); y -= 20;
          page.drawText("Overview of Service", {x:40, y:y, size:9, font:bold}); right(page, latin(s.label), 420, y, bold, 9); page.drawText("Comments", {x:440, y:y, size:9, font:bold}); y -= 4;
          page.drawLine({start:{x:40, y:y}, end:{x:572, y:y}, thickness:0.5, color:grey}); y -= 12;
        }
        function room(h){ if (!page || y - h < 90) head(); }
        s.rows.forEach(function(r){
          room(14);
          if (r.kind === "section") { y -= 2; page.drawText(latin(r.text).slice(0, 80), {x:40, y:y, size:9, font:bold}); y -= 12; return; }
          page.drawText(latin(r.text).slice(0, 70), {x:56, y:y, size:9, font:font}); if (r.amount !== null) right(page, USD.format(r.amount), 420, y, font, 9);
          if (r.comment) page.drawText(latin(r.comment).slice(0, 26), {x:440, y:y, size:8, font:font, color:grey});
          y -= 12;
        });
        room(80); y -= 10;
        [["Hard Costs", s.totals.hard], ["Contractor's Fee (" + s.fee + "%)", s.totals.fee]].concat(s.totals.retainer ? [["Retainer Credited", -s.totals.retainer]] : []).concat([["Total", s.totals.total]]).forEach(function(t){
          page.drawText(latin(t[0]), {x:260, y:y, size:10, font:bold}); right(page, amt(t[1]), 420, y, bold, 10); y -= 14;
        });
        pages.forEach(function(p, k){
          if (d.terms) p.drawText(latin(d.terms).slice(0, 110), {x:40, y:52, size:8, font:bold});
          if (d.review !== "ready") p.drawText("DRAFT - prepared by the app for Nicole to check. Not sent.", {x:40, y:38, size:8, font:font, color:grey});
          right(p, (k + 1) + " of " + pages.length, 572, 38, font, 8);
        });
        return doc;
      });
    });
}
// Supporting invoices: cover page; in sheet order, a "FRAMING / GC LABOR" divider, then (office only) a LABOR
// SUPPORT page for our crew (time entries), then a "LABOR - EAS FRAMING" divider before EAS Framing's invoices;
// a MATERIALS divider before the materials.
function laborSupport(doc, L, font, bold, d, s){
  if (!office) return;
  var c = crew[d.id], lab = s.labor, byUser = {};
  lab.forEach(function(p){ byUser[p.userId] = p; });
  var rows = [];
  if (!c) rows.push({t:"Crew hours were not loaded (owner, admin or office can load them).", b:false});
  else {
    DP.tradeLines(lab).forEach(function(x){ if (!x.total) rows.push({t:x.name + ": " + x.hours.toFixed(2) + " h x $" + Number(x.rate).toFixed(2) + "/h = " + USD.format(x.amount), b:true}); });
    if (lab.length) rows.push({t:"", b:false});
    lab.forEach(function(p){
      rows.push({t:p.name + " - " + DP.tradeName(p.trade) + " - $" + Number(p.rate).toFixed(2) + "/h", b:true});
      c.entries.filter(function(e){ return e.approved && e.userId === p.userId; }).forEach(function(e){
        rows.push({t:"    " + fdate(e.day) + "    " + (e.minutes / 60).toFixed(2) + " h" + (e.work && e.work.length ? "    " + e.work.join(", ") : ""), b:false});
      });
      rows.push({t:"    Total " + p.hours.toFixed(2) + " h x $" + Number(p.rate).toFixed(2) + " = " + USD.format(p.amount), b:true});
    });
  }
  var page = null, y = 0;
  function head(){ page = doc.addPage([612, 792]); y = 740; page.drawText("LABOR SUPPORT", {x:56, y:y, size:20, font:bold}); y -= 20;
    page.drawText(latin("Ultra Builders crew, time clock (approved hours) " + (c && c.from ? fdate(c.from) : "") + " - " + (c ? fdate(c.to) : "")), {x:56, y:y, size:10, font:font}); y -= 22; }
  head();
  rows.forEach(function(r){ if (y < 60) head(); page.drawText(latin(r.t).slice(0, 95), {x:56, y:y, size:10, font:r.b ? bold : font}); y -= 14; });
}
function downloadBackup(d, btn){
  btn.disabled = true; var orig = btn.textContent;
  var ready = office && !crew[d.id] && d.laborState === "loaded" ? fetchCrew(d).catch(function(){ return null; }) : Promise.resolve();
  ready.then(function(){ return pdfLib(); }).then(function(L){
    return buildPackage(L, d, d.pkg || {}, function(t){ btn.textContent = t; }).then(function(pk){
      return pk.parts.reduce(function(q, p, k){ return q.then(function(){ return p.doc.save().then(function(bytes){
        return save(fileName(d, k === 0 ? "Supporting Invoices" : "Supporting Invoices - Materials", "pdf"), new Blob([bytes], {type:"application/pdf"})); }); }); }, Promise.resolve())
        .then(function(){ if (pk.missing.length) toast(W("toast.missing", {n:pk.missing.length})); });
    });
  }).catch(function(err){ toast(W("toast.pdfFail", {msg:errMsg(err)})); })
    .then(function(){ btn.disabled = false; btn.textContent = orig; });
}
${PKG_UI_JS}
})();`;

export const DRAWDRAFT_STYLE = `<style>
#dd-overlay{position:fixed;inset:0;z-index:60;background:rgba(10,14,20,.45);display:flex;justify-content:center;align-items:flex-start;overflow:auto;padding:32px 12px}
#dd-overlay .dd-box{background:var(--surface,#fff);color:var(--ink,#14202e);border-radius:14px;max-width:1040px;width:100%;padding:20px 22px;box-shadow:0 24px 60px -20px rgba(0,0,0,.5);display:grid;gap:14px}
#dd-overlay h2{margin:0;font-size:20px;display:flex;gap:10px;align-items:center;flex-wrap:wrap}
.dd-head{display:flex;justify-content:space-between;gap:12px;align-items:flex-start}
.dd-banner{background:var(--accent-soft,#e2ebf8);color:var(--accent,#1d5fb8);border-radius:10px;padding:8px 12px;font-weight:600;font-size:13px}
.dd-warn{background:var(--warn-soft,#faefd9);color:var(--warn,#9a6008);border-radius:10px;padding:8px 12px;font-size:13px}
.dd-need{background:var(--warn-soft,#faefd9);border-radius:10px;padding:8px 12px;font-size:13px}.dd-need ul{margin:4px 0 0;padding-left:18px}
.dd-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px}.dd-grid .dd-wide{grid-column:span 2}
.dd-grid small{display:block;font-size:11.5px;margin-top:2px}.dd-check{display:flex;gap:6px;align-items:center;font-size:12.5px}
.dd-t{width:100%;border-collapse:collapse;font-size:13px}.dd-t td,.dd-t th{padding:6px 8px;border-bottom:1px solid var(--line,#d9e0e8);vertical-align:top;text-align:left}
.dd-t .r{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}
.dd-sec td{font-weight:700;background:var(--surface-2,#ebeff4)}
.dd-ind{padding-left:10px;font-weight:500}.dd-note{font-size:12px;color:var(--warn,#9a6008);padding-left:10px}.dd-why{font-size:12px;color:var(--ink-2,#475669)}
.dd-gone td{opacity:.55}.dd-sel{min-width:160px;font-size:12.5px}
.dd-crew{display:grid;gap:6px;font-size:13px;border:1px solid var(--line,#d9e0e8);border-radius:10px;padding:10px 12px}.dd-crewh{display:flex;gap:8px;align-items:baseline;flex-wrap:wrap}
.dd-rates{display:flex;gap:12px;flex-wrap:wrap;align-items:center;font-size:12.5px}.dd-rates input{width:70px;margin-left:4px}
.dd-add{display:grid;gap:6px;font-size:13px}.dd-addrow{display:grid;grid-template-columns:220px 1fr 120px auto;gap:8px}
.dd-tot{justify-self:end;min-width:320px;display:grid;gap:4px;font-variant-numeric:tabular-nums}.dd-tot div{display:flex;justify-content:space-between;gap:16px}.dd-tot .dd-sum{border-top:1px solid var(--line,#d9e0e8);padding-top:4px;font-size:16px}
.dd-needs{color:var(--warn,#9a6008);font-weight:600}
.dd-new{background:var(--good-soft,#e1f1e7);border-radius:10px;padding:8px 12px;font-size:13px}
.dd-skip summary{cursor:pointer;font-weight:600;font-size:13px}
.dd-foot{display:flex;gap:8px;flex-wrap:wrap;align-items:center}.dd-sp{flex:1}
.pk-t .pk-tick{width:28px}.pk-bh td{font-size:13.5px}.pk-sup td{background:var(--surface-2,#ebeff4);font-size:12.5px}
.pk-warn{display:flex;gap:4px;flex-wrap:wrap;padding-left:10px}.pk-chip{font-size:11px}
.pk-bsel{min-width:130px;font-size:12.5px;margin-top:4px}.pk-move{white-space:nowrap}
.pk-handle{cursor:grab;color:var(--ink-2,#475669);padding:0 4px;user-select:none}
.pk-r{transition:background-color var(--dur-move,220ms) var(--ease-in-out,cubic-bezier(0.77,0,0.175,1))}.pk-r.sortable-ghost{background:var(--accent-soft,#e2ebf8)}
.pk-box{border:1px solid var(--line,#d9e0e8);border-radius:10px;padding:12px 14px;display:grid;gap:10px;font-size:13px}.pk-box h3{margin:0;font-size:16px}
.pk-fs{border:1px solid var(--line,#d9e0e8);border-radius:8px;padding:8px 10px;display:grid;gap:6px}.pk-fs legend{font-weight:600;padding:0 4px}
.pk-loose ul,.pk-files ul{margin:4px 0 0;padding-left:18px}.pk-at{width:auto;display:inline-block;font-size:12px}
.pk-rates{display:grid;gap:4px;margin-top:6px}
.pk-files li,.pk-loose li,.dd-note,.dd-ind{overflow-wrap:anywhere}#dd-overlay .dd-box{grid-template-columns:minmax(0,1fr)}#dd-overlay .dd-box>*{min-width:0}.dd-crew{grid-template-columns:minmax(0,1fr)}.dd-crew>*{min-width:0}@media (max-width:760px){#dd-overlay :not(.table-wrap)>.dd-t{display:block;overflow-x:auto;min-width:0;max-width:100%}}.pk-fs{min-width:0;min-inline-size:0}.dd-warn,.dd-need,.pk-files{overflow-wrap:anywhere}
@media (prefers-reduced-motion:reduce){.pk-r{transition:none}}
@media (max-width:760px){.pk-t th:nth-child(3),.pk-t td:nth-child(3){display:none}.pk-bsel,.dd-sel{min-width:0;width:100%}}
#dd-toast{position:fixed;left:50%;bottom:28px;transform:translateX(-50%);z-index:70;background:rgba(14,14,16,.92);color:#fff;padding:10px 16px;border-radius:999px;font-size:14px}
@media (max-width:760px){.dd-grid{grid-template-columns:1fr 1fr}.dd-addrow{grid-template-columns:1fr}.dd-tot{min-width:0;justify-self:stretch}}
</style>`;
