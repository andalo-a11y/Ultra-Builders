// "Prepare next draw" in a project's Invoices section (owner request 2026-12-09; website only; staff who can
// handle money — the route adds it only for them, and the database refuses draws/invoices writes from anyone else).
//
// One press collects the bills that came in after the last draw that went out (and any earlier bill that never
// made it onto a draw, flagged), groups and orders them like our "Master Invoicing" draw sheet, totals them, and
// saves a DRAFT draw ("Draft — for Nicole") with those bills linked to it. Nicole removes/adds lines, enters the
// numbers only she has (fee %, retainer credit, our labor / PM / insurance / materials lines, client block, terms),
// downloads the sheet (Excel or PDF) and the supporting-invoices PDF (every invoice file in sheet order, a
// MATERIALS divider before the materials), and marks it ready. The app never sends a draw and never sets a draw to
// submitted or funded: Nicole emails it and changes the status herself in Loan Draws.
// Rules: src/hub/drawdraft-core.ts. Format and sources: docs/plans/draw-draft.md and docs/plans/draw-history-map.md.
import { DRAW_CORE_JS } from "./drawdraft-core";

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
    replace: '<button class="btn" id="btn-prep-draw" type="button" hidden title="Collects the bills that came in since the last draw went out into a draft draw for Nicole to check. Nothing is sent.">Prepare next draw</button><button class="btn" id="btn-export-inv" type="button"',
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
    replace: ': LB("hub.m.dst.draft")}</span>${d.prepared && st === "draft" ? \'<span class="pill draw">\' + esc(d.review === "ready" ? "Ready for Nicole to send" : "Draft \\u2014 for Nicole") + \'</span>\' : ""}',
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

export const DRAWDRAFT_SCRIPT = DRAW_CORE_JS + `
(function(){
"use strict";
var USD = new Intl.NumberFormat("en-US", {style:"currency", currency:"USD"});
var money = function(v){ return v === null || v === undefined || v === "" ? "\\u2014" : USD.format(v); };
var esc = function(s){ return String(s == null ? "" : s).replace(/[&<>"']/g, function(c){ return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]; }); };
var $ = function(s, r){ return (r || document).querySelector(s); };
var db = null, downloads = null, cur = null, unsub = [], data = {project:null, draws:[], invoices:[]}, openId = null, busy = false, preview = null;
var company = (document.title || "").replace(/\\s*Projects\\s*$/, "").trim();
var me = (window.__ubMe || "");
function today(){ var d = new Date(); return d.getFullYear() + "-" + ("0" + (d.getMonth() + 1)).slice(-2) + "-" + ("0" + d.getDate()).slice(-2); }
function fdate(iso){ var m = /^(\\d{4})-(\\d{2})-(\\d{2})/.exec(iso || ""); return m ? m[2] + "/" + m[3] + "/" + m[1] : ""; }
function uid(){ return "draw_" + Date.now().toString(36) + Array.prototype.map.call(crypto.getRandomValues(new Uint8Array(5)), function(b){ return ("0" + b.toString(16)).slice(-2); }).join(""); }
function toast(t){ var e = document.getElementById("dd-toast"); if (!e) { e = document.createElement("div"); e.id = "dd-toast"; e.setAttribute("role", "status"); document.body.appendChild(e); } e.textContent = t; e.hidden = false; clearTimeout(e._t); e._t = setTimeout(function(){ e.hidden = true; }, 4000); }
function base(){ return "projects/" + cur + "/"; }
function appDraft(){ return data.draws.filter(function(d){ return d.prepared && d.status === "draft"; }).sort(function(a, b){ return String(b.prepared.at || "").localeCompare(String(a.prepared.at || "")); })[0] || null; }
function drawById(id){ return data.draws.filter(function(d){ return d.id === id; })[0] || null; }
function invById(id){ return data.invoices.filter(function(i){ return i.id === id; })[0] || null; }

// ---- every write goes through here: a prepared draft is only ever "draft" ----
function saveDraft(id, patch){
  var p = {}; Object.keys(patch).forEach(function(k){ if (k !== "status" && k !== "fundedDate" && k !== "fundedAmount") p[k] = patch[k]; });
  p.status = "draft"; p.updatedAt = new Date().toISOString();
  return db.doc(base() + "draws/" + id).set(p, {merge:true});
}
function link(invId, drawId){ return db.doc(base() + "invoices/" + invId).update({drawId:drawId, updatedAt:new Date().toISOString()}); }

// ---- data for the open project ----
function watch(pid){
  unsub.splice(0).forEach(function(u){ try { u(); } catch(e){} });
  data = {project:null, draws:[], invoices:[]}; cur = pid;
  var col = function(n, f){ unsub.push(db.collection(base() + n).onSnapshot(function(s){ if (cur !== pid) return; f(s.docs.map(function(d){ var x = d.data() || {}; x.id = d.id; return x; })); if (openId || preview) paint(); }, function(){})); };
  unsub.push(db.collection("projects").doc(pid).onSnapshot(function(s){ if (cur !== pid) return; data.project = s.exists ? s.data() : null; }, function(){}));
  col("draws", function(x){ data.draws = x; });
  col("invoices", function(x){ data.invoices = x; });
}
window.__ubDrawDraft = function(pid, view){
  var b = document.getElementById("btn-prep-draw");
  var on = view === "invoices" && pid && pid.indexOf("__") !== 0;
  if (b) b.hidden = !on;
  if (!on) return;
  if (pid === cur) return;
  if (!db) { Promise.all([window.claude.use("db"), window.claude.use("downloads")]).then(function(r){ db = r[0]; downloads = r[1]; window.__ubDrawDraft(pid, view); }); return; }
  close(); watch(pid);
};
document.addEventListener("click", function(e){
  var b = e.target.closest && e.target.closest("#btn-prep-draw"); if (!b) return;
  e.preventDefault(); start();
});

// ---- the button: open the app's draft, or show what the next draft would hold ----
function start(){
  if (!db || !cur) return;
  var d = appDraft();
  if (d) { openId = d.id; preview = null; paint(); return; }
  preview = DD.plan({draws:data.draws, invoices:data.invoices, project:data.project || {}, company:company});
  openId = null; paint();
}
function create(){
  if (busy || !preview) return;
  if (appDraft()) { start(); return; }        // someone (or another tab) made one meanwhile
  busy = true;
  var p = preview, id = uid(), last = drawById(p.last && p.last.id), prevApp = data.draws.filter(function(d){ return d.prepared; }).sort(function(a, b){ return String(b.updatedAt || "").localeCompare(String(a.updatedAt || "")); })[0] || {};
  var rec = {number:p.number, requestedDate:"", requestedAmount:"", fundedDate:"", fundedAmount:"",
    notes:"Prepared by the app " + today() + (me ? " for " + me : "") + ": bills after " + (p.last ? p.last.label + " (sent " + fdate(p.cutoff) + ")" : "the start of the job") + ". Draft \\u2014 for Nicole to check. Not sent.",
    prepared:{by:"app", byName:me, at:new Date().toISOString(), label:"Draft \\u2014 for Nicole"}, review:"draft",
    basedOn:p.last ? {drawId:p.last.id, number:p.last.number, sentDate:p.last.sentDate} : null, cutoff:p.cutoff,
    lines:p.lines, extra:[], removed:[], billingDate:today(),
    // Nicole's own entries on the last app draft of this job are offered again (she checks them); nothing else is pre-filled.
    feePct:prevApp.feePct != null ? prevApp.feePct : null, client:prevApp.client || "", scope:prevApp.scope || "", terms:prevApp.terms || ""};
  rec.status = "draft";
  saveDraft(id, rec).then(function(){
    return p.lines.reduce(function(q, l){ return q.then(function(){ return link(l.invoiceId, id); }); }, Promise.resolve());
  }).then(function(){ openId = id; preview = null; toast("Draft " + DD.drawLabel(rec) + " prepared with " + p.lines.length + " bill" + (p.lines.length === 1 ? "" : "s") + ". Nothing was sent."); })
    .catch(function(err){ toast("Couldn't prepare the draft: " + ((err && err.message) || "try again")); })
    .then(function(){ busy = false; paint(); });
}

// ---- the panel ----
function close(){ openId = null; preview = null; var o = document.getElementById("dd-overlay"); if (o) o.remove(); }
function shell(inner){
  var o = document.getElementById("dd-overlay");
  if (!o) {
    o = document.createElement("div"); o.id = "dd-overlay"; o.setAttribute("role", "dialog"); o.setAttribute("aria-modal", "true"); o.setAttribute("aria-label", "Prepare next draw");
    document.body.appendChild(o);
    o.addEventListener("click", onClick); o.addEventListener("change", onChange);
    o.addEventListener("keydown", function(e){ if (e.key === "Escape") close(); });
  }
  var keep = document.activeElement && o.contains(document.activeElement) ? document.activeElement.id : "";
  o.innerHTML = '<div class="dd-box">' + inner + '</div>';
  if (keep && document.getElementById(keep)) document.getElementById(keep).focus();
}
function secOptions(sel){
  return '<option value="">Pick a section\\u2026</option>' + DD.sections(data.project || {}).map(function(s){ return '<option value="' + esc(s.id) + '"' + (s.id === sel ? " selected" : "") + '>' + esc(s.name) + '</option>'; }).join("");
}
function skippedHtml(list, addable){
  if (!list.length) return "";
  return '<details class="dd-skip"><summary>Left off (' + list.length + ')</summary><table class="dd-t"><tbody>' + list.map(function(s){
    return '<tr><td>' + esc(s.vendor) + (s.invoiceNo ? ' <span class="faint">#' + esc(s.invoiceNo) + '</span>' : '') + '<div class="faint">' + esc(fdate(s.invoiceDate)) + '</div></td><td class="r">' + money(s.amount) + '</td><td class="dd-why">' + esc(s.reason) + '</td><td>' +
      (addable && !/payroll crew|statement/.test(s.reason) && !/^Already on draft/.test(s.reason) ? '<button class="btn btn-sm" type="button" data-dd-add="' + esc(s.invoiceId) + '">Add anyway</button>' : '') + '</td></tr>';
  }).join("") + '</tbody></table></details>';
}
function paint(){
  if (!openId && !preview) return;
  if (preview) return paintPreview();
  var d = drawById(openId);
  if (!d) { close(); return; }
  if (d.status !== "draft") { shell('<div class="dd-head"><h2>' + esc(DD.drawLabel(d)) + '</h2><button class="btn btn-ghost" type="button" data-dd-close aria-label="Close">\\u2715</button></div><p>This draw is now marked ' + esc(d.status) + ' in Loan Draws, so it is no longer a draft here.</p>'); return; }
  var lines = (d.lines || []).map(function(l){ var i = invById(l.invoiceId); return i ? Object.assign({}, l, {vendor:i.vendor || l.vendor, invoiceNo:i.invoiceNo || l.invoiceNo, invoiceDate:i.invoiceDate || l.invoiceDate, amount:DD.cents(i.amount) / 100, gone:i.drawId !== d.id}) : Object.assign({}, l, {gone:true}); });
  var t = DD.totals(lines.filter(function(l){ return !l.gone; }), d.extra, d.feePct, d.retainerCredit);
  var need = DD.needs(Object.assign({}, d, {lines:lines}));
  var groups = DD.group(lines, d.extra || [], data.project || {});
  var fresh = DD.plan({draws:data.draws, invoices:data.invoices, project:data.project || {}, company:company, draftId:d.id});
  var onIds = {}; lines.forEach(function(l){ onIds[l.invoiceId] = 1; });
  var removed = {}; (d.removed || []).forEach(function(x){ removed[x] = 1; });
  var arrived = fresh.lines.filter(function(l){ return !onIds[l.invoiceId]; });
  var ready = d.review === "ready";
  var rows = groups.map(function(g){
    return '<tr class="dd-sec"><td colspan="5">' + esc(g.name) + '</td></tr>' + g.items.map(function(it){
      var l = it.line;
      if (it.kind === "extra") return '<tr><td><span class="dd-ind">' + esc(l.label) + '</span> <span class="faint">(you entered)</span></td><td></td><td class="r">' + money(l.amount) + '</td><td><select class="input dd-sel" data-dd-xsec="' + esc(l.id) + '" aria-label="Section">' + secOptions(l.section) + '</select></td><td><button class="btn btn-sm" type="button" data-dd-xdel="' + esc(l.id) + '"' + (ready ? " disabled" : "") + '>Remove</button></td></tr>';
      return '<tr class="' + (l.gone ? "dd-gone" : "") + '"><td><span class="dd-ind">' + esc(DD.lineLabel(l)) + '</span>' + (l.flag === "earlier" ? ' <span class="pill partial">Earlier</span>' : '') +
        (l.gone ? ' <span class="pill overdue">No longer linked to this draft</span>' : '') + (l.note ? '<div class="dd-note">' + esc(l.note) + '</div>' : '') + '</td><td class="faint">' + esc(l.invoiceNo ? "#" + l.invoiceNo : "") + '</td><td class="r">' + money(l.amount) + '</td>' +
        '<td><select class="input dd-sel" data-dd-sec="' + esc(l.invoiceId) + '" aria-label="Section"' + (ready ? " disabled" : "") + '>' + secOptions(l.section) + '</select></td><td><button class="btn btn-sm" type="button" data-dd-rm="' + esc(l.invoiceId) + '"' + (ready ? " disabled" : "") + '>Remove</button></td></tr>';
    }).join("");
  }).join("");
  var skippedNow = fresh.skipped.filter(function(s){ return !onIds[s.invoiceId]; }).concat(lines.length ? [] : []);
  var removedList = (d.removed || []).map(function(id){ var i = invById(id); return i && !i.drawId ? {invoiceId:id, vendor:i.vendor, invoiceNo:i.invoiceNo, invoiceDate:i.invoiceDate, amount:DD.cents(i.amount) / 100, reason:"You removed it from this draft"} : null; }).filter(Boolean);
  shell(
    '<div class="dd-head"><div><h2>' + esc(DD.drawLabel(d)) + ' <span class="pill draw">' + (ready ? "Ready for Nicole to send" : "Draft \\u2014 for Nicole") + '</span></h2>' +
      '<div class="muted">' + (d.basedOn ? 'Bills after ' + esc(DD.drawLabel(d.basedOn)) + ' (sent ' + esc(fdate(d.cutoff)) + '), plus earlier bills never billed (marked Earlier).' : 'No draw has gone out yet: every bill not on a draw.') + ' Prepared ' + esc(fdate((d.prepared && d.prepared.at || "").slice(0, 10))) + (d.prepared && d.prepared.byName ? ' by ' + esc(d.prepared.byName) : '') + '.</div></div>' +
      '<button class="btn btn-ghost" type="button" data-dd-close aria-label="Close">\\u2715</button></div>' +
    '<div class="dd-banner">Nothing here is sent. Check every line, then email the draw yourself and set it to Submitted in Loan Draws.</div>' +
    (fresh.warnings.length ? '<div class="dd-warn">' + fresh.warnings.map(esc).join("<br>") + '</div>' : '') +
    (need.length ? '<div class="dd-need"><b>Needs input</b><ul>' + need.map(function(n){ return '<li>' + esc(n) + '</li>'; }).join("") + '</ul></div>' : '') +
    '<div class="dd-grid">' +
      '<label class="field"><span>Draw number</span><input class="input" id="dd-no" value="' + esc(d.number) + '"' + (ready ? " disabled" : "") + '></label>' +
      '<label class="field"><span>Invoice / billing date</span><input class="input" type="date" id="dd-bdate" value="' + esc(d.billingDate || "") + '"' + (ready ? " disabled" : "") + '></label>' +
      '<label class="field"><span>Contractor\\u2019s fee %</span><input class="input num" id="dd-fee" inputmode="decimal" placeholder="from the contract" value="' + esc(d.feePct == null ? "" : d.feePct) + '"' + (ready ? " disabled" : "") + '></label>' +
      '<label class="field"><span>Retainer credit ($)</span><input class="input num" id="dd-ret" inputmode="decimal" placeholder="0.00" value="' + esc(d.retainerCredit == null ? "" : d.retainerCredit) + '"' + (ready ? " disabled" : "") + '></label>' +
      '<label class="field dd-wide"><span>Client block (as on the sheet)</span><textarea class="input" id="dd-client" rows="3"' + (ready ? " disabled" : "") + '>' + esc(d.client || "") + '</textarea></label>' +
      '<label class="field"><span>Scope</span><input class="input" id="dd-scope" value="' + esc(d.scope || "") + '"' + (ready ? " disabled" : "") + '></label>' +
      '<label class="field dd-wide"><span>Payment terms line</span><input class="input" id="dd-terms" placeholder="e.g. PAYMENT TERMS: DUE IN 14 DAYS" value="' + esc(d.terms || "") + '"' + (ready ? " disabled" : "") + '></label>' +
    '</div>' +
    '<div class="table-wrap"><table class="dd-t"><thead><tr><th>Overview of service</th><th>Invoice #</th><th class="r">' + esc(DD.drawLabel(d)) + '</th><th>Section</th><th></th></tr></thead><tbody>' + (rows || '<tr><td colspan="5" class="muted">No lines yet.</td></tr>') + '</tbody></table></div>' +
    (ready ? '' : '<div class="dd-add"><b>Add a line you enter</b> <span class="faint">(our GC labor, project management, insurance, materials, cleaning: the amounts come from you)</span>' +
      '<div class="dd-addrow"><select class="input" id="dd-xsec" aria-label="Section">' + secOptions("") + '</select><input class="input" id="dd-xlbl" placeholder="e.g. Project Management/Administration (5 weeks)" aria-label="Description"><input class="input num" id="dd-xamt" inputmode="decimal" placeholder="0.00" aria-label="Amount"><button class="btn" type="button" data-dd-xadd>Add line</button></div></div>') +
    '<div class="dd-tot"><div><span>Hard costs</span><b>' + money(t.hard) + '</b></div><div><span>Contractor\\u2019s fee' + (d.feePct != null && d.feePct !== "" ? " (" + esc(d.feePct) + "%)" : "") + '</span><b>' + (t.fee === null ? '<span class="dd-needs">Needs input</span>' : money(t.fee)) + '</b></div>' +
      (t.retainer ? '<div><span>Retainer credited</span><b>\\u2212 ' + money(t.retainer) + '</b></div>' : '') + '<div class="dd-sum"><span>Total</span><b>' + (t.total === null ? '<span class="dd-needs">Needs the fee %</span>' : money(t.total)) + '</b></div></div>' +
    (arrived.length && !ready ? '<div class="dd-new"><b>Not on this draft yet (' + arrived.length + ')</b> <span class="faint">bills that came in since it was prepared, or that you removed</span><table class="dd-t"><tbody>' + arrived.map(function(l){
      return '<tr><td>' + esc(DD.lineLabel(l)) + (removed[l.invoiceId] ? ' <span class="faint">(you removed it)</span>' : '') + (l.note ? '<div class="dd-note">' + esc(l.note) + '</div>' : '') + '</td><td class="faint">' + esc(l.invoiceNo ? "#" + l.invoiceNo : "") + '</td><td class="r">' + money(l.amount) + '</td><td><button class="btn btn-sm" type="button" data-dd-add="' + esc(l.invoiceId) + '">Add</button></td></tr>'; }).join("") + '</tbody></table></div>' : '') +
    skippedHtml(skippedNow.filter(function(s){ return !removed[s.invoiceId]; }), !ready) +
    '<div class="dd-foot">' +
      '<button class="btn" type="button" data-dd-xlsx>Download sheet (Excel)</button>' +
      '<button class="btn" type="button" data-dd-pdf>Download sheet (PDF)</button>' +
      '<button class="btn" type="button" data-dd-backup>Download supporting invoices (PDF)</button>' +
      '<span class="dd-sp"></span>' +
      (ready ? '<button class="btn" type="button" data-dd-unready>Back to draft</button>' : '<button class="btn btn-danger" type="button" data-dd-del>Delete draft</button><button class="btn btn-primary" type="button" data-dd-ready' + (need.length ? ' disabled title="Fill in the Needs input list first"' : '') + '>Mark ready</button>') +
    '</div>');
}
function paintPreview(){
  var p = preview;
  shell('<div class="dd-head"><div><h2>Prepare ' + esc(DD.drawLabel({number:p.number})) + '</h2><div class="muted">' +
      (p.last ? 'The last draw that went out is ' + esc(p.last.label) + ', sent ' + esc(fdate(p.cutoff)) + '. Bills dated after it go on the next draw; earlier bills that were never on a draw are added too and marked Earlier.' : 'No draw has gone out for this project yet: every bill not on a draw is included.') + '</div></div>' +
      '<button class="btn btn-ghost" type="button" data-dd-close aria-label="Close">\\u2715</button></div>' +
    (p.warnings.length ? '<div class="dd-warn">' + p.warnings.map(esc).join("<br>") + '</div>' : '') +
    '<table class="dd-t"><tbody>' + (p.lines.map(function(l){ return '<tr><td>' + esc(DD.lineLabel(l)) + (l.flag === "earlier" ? ' <span class="pill partial">Earlier</span>' : '') + (l.note ? '<div class="dd-note">' + esc(l.note) + '</div>' : '') + '</td><td class="faint">' + esc(l.invoiceNo ? "#" + l.invoiceNo : "") + '</td><td class="r">' + money(l.amount) + '</td></tr>'; }).join("") || '<tr><td class="muted">No new bills since the last draw.</td></tr>') + '</tbody></table>' +
    skippedHtml(p.skipped, false) +
    '<div class="dd-banner">This makes a draft draw for Nicole to check and links these bills to it. Nothing is sent.</div>' +
    '<div class="dd-foot"><span class="dd-sp"></span><button class="btn" type="button" data-dd-close>Cancel</button><button class="btn btn-primary" type="button" data-dd-create' + (busy ? " disabled" : "") + '>Create the draft</button></div>');
}

// ---- edits ----
function cur$(){ return drawById(openId); }
function setLines(fn){ var d = cur$(); if (!d) return Promise.resolve(); var r = fn((d.lines || []).slice(), (d.removed || []).slice()); return saveDraft(d.id, {lines:r[0], removed:r[1]}); }
function onClick(e){
  var t = e.target.closest("button"); if (!t || t.disabled) return;
  var d = cur$(), ds = t.dataset;
  if (ds.ddClose !== undefined) { close(); return; }
  if (ds.ddCreate !== undefined) { create(); return; }
  if (!d) return;
  if (ds.ddRm) {
    var id = ds.ddRm;
    setLines(function(ls, rm){ return [ls.filter(function(l){ return l.invoiceId !== id; }), rm.indexOf(id) < 0 ? rm.concat([id]) : rm]; })
      .then(function(){ var i = invById(id); return i && i.drawId === d.id ? link(id, "") : null; }).then(function(){ toast("Removed from the draft. The bill is unchanged."); });
    return;
  }
  if (ds.ddAdd) {
    var aid = ds.ddAdd, inv = invById(aid); if (!inv) return;
    if (inv.drawId && inv.drawId !== d.id && drawById(inv.drawId)) { toast("That bill is already on " + DD.drawLabel(drawById(inv.drawId)) + "."); return; }
    var fresh = DD.plan({draws:data.draws, invoices:data.invoices, project:data.project || {}, company:company, draftId:d.id});
    var l = fresh.lines.filter(function(x){ return x.invoiceId === aid; })[0], sk = fresh.skipped.filter(function(x){ return x.invoiceId === aid; })[0];
    if (!l) l = {invoiceId:aid, vendor:inv.vendor || "", invoiceNo:inv.invoiceNo || "", invoiceDate:inv.invoiceDate || "", amount:DD.cents(inv.amount) / 100, section:inv.category || "", flag:"added", note:sk ? "Added by hand. Left off because: " + sk.reason : "Added by hand"};
    if (DD.leftOff(inv.vendor)) { toast(DD.leftOff(inv.vendor) + "."); return; }
    setLines(function(ls, rm){ return [ls.filter(function(x){ return x.invoiceId !== aid; }).concat([l]), rm.filter(function(x){ return x !== aid; })]; })
      .then(function(){ return link(aid, d.id); }).then(function(){ toast("Added to the draft."); });
    return;
  }
  if (ds.ddXadd !== undefined) {
    var lbl = $("#dd-xlbl").value.trim(), amt = $("#dd-xamt").value.replace(/[$,\\s]/g, ""), sec = $("#dd-xsec").value;
    if (!lbl || !isFinite(Number(amt)) || amt === "") { toast("Enter a description and an amount."); return; }
    saveDraft(d.id, {extra:(d.extra || []).concat([{id:"x" + Date.now().toString(36), section:sec, label:lbl, amount:DD.cents(amt) / 100}])});
    return;
  }
  if (ds.ddXdel) { saveDraft(d.id, {extra:(d.extra || []).filter(function(x){ return x.id !== ds.ddXdel; })}); return; }
  if (ds.ddReady !== undefined) {
    var lines = (d.lines || []).filter(function(l){ var i = invById(l.invoiceId); return i && i.drawId === d.id; }).map(function(l){ var i = invById(l.invoiceId); return Object.assign({}, l, {amount:DD.cents(i.amount) / 100}); });
    var tt = DD.totals(lines, d.extra, d.feePct, d.retainerCredit);
    if (DD.needs(Object.assign({}, d, {lines:lines})).length || tt.total === null) return;
    // Nicole's own press: the requested amount and date are filled from her sheet. The status stays Draft.
    saveDraft(d.id, {review:"ready", readyAt:new Date().toISOString(), readyBy:me, lines:lines, requestedAmount:tt.total, requestedDate:d.billingDate, totals:tt}).then(function(){ toast("Marked ready. Send it yourself, then set it to Submitted in Loan Draws."); });
    return;
  }
  if (ds.ddUnready !== undefined) { saveDraft(d.id, {review:"draft", readyAt:"", readyBy:"", requestedAmount:"", requestedDate:""}); return; }
  if (ds.ddDel !== undefined) {
    if (t.dataset.armed !== "1") { t.dataset.armed = "1"; t.textContent = "Press again to delete"; setTimeout(function(){ if (t.isConnected) { t.dataset.armed = ""; t.textContent = "Delete draft"; } }, 4000); return; }
    var ids = data.invoices.filter(function(i){ return i.drawId === d.id; }).map(function(i){ return i.id; });
    ids.reduce(function(q, id){ return q.then(function(){ return link(id, ""); }); }, Promise.resolve())
      .then(function(){ return db.doc(base() + "draws/" + d.id).delete(); })
      .then(function(){ close(); toast("Draft deleted. Its bills are unchanged and off any draw again."); });
    return;
  }
  if (ds.ddXlsx !== undefined) { downloadXlsx(d); return; }
  if (ds.ddPdf !== undefined) { downloadCoverPdf(d, t); return; }
  if (ds.ddBackup !== undefined) { downloadBackup(d, t); return; }
}
function onChange(e){
  var t = e.target, d = cur$(); if (!d) return;
  if (t.dataset.ddSec) { var id = t.dataset.ddSec, v = t.value; setLines(function(ls, rm){ return [ls.map(function(l){ return l.invoiceId === id ? Object.assign({}, l, {section:v}) : l; }), rm]; }); return; }
  if (t.dataset.ddXsec) { var xid = t.dataset.ddXsec, xv = t.value; saveDraft(d.id, {extra:(d.extra || []).map(function(x){ return x.id === xid ? Object.assign({}, x, {section:xv}) : x; })}); return; }
  var num = function(s){ s = String(s).replace(/[$,%\\s]/g, ""); return s === "" || !isFinite(Number(s)) ? null : Number(s); };
  if (t.id === "dd-fee") saveDraft(d.id, {feePct:num(t.value)});
  else if (t.id === "dd-ret") saveDraft(d.id, {retainerCredit:num(t.value)});
  else if (t.id === "dd-bdate") saveDraft(d.id, {billingDate:t.value});
  else if (t.id === "dd-client") saveDraft(d.id, {client:t.value.slice(0, 600)});
  else if (t.id === "dd-scope") saveDraft(d.id, {scope:t.value.slice(0, 200)});
  else if (t.id === "dd-terms") saveDraft(d.id, {terms:t.value.slice(0, 300)});
  else if (t.id === "dd-no") { var n = t.value.trim(); if (n) saveDraft(d.id, {number:/^\\d+$/.test(n) ? +n : n.slice(0, 80)}); }
}

// ---- the sheet's rows (shared by Excel and PDF) ----
function sheet(d){
  var lines = (d.lines || []).filter(function(l){ var i = invById(l.invoiceId); return i && i.drawId === d.id; }).map(function(l){ var i = invById(l.invoiceId); return Object.assign({}, l, {amount:DD.cents(i.amount) / 100, vendor:i.vendor || l.vendor, invoiceDate:i.invoiceDate || l.invoiceDate}); });
  var groups = DD.group(lines, d.extra || [], data.project || {}), t = DD.totals(lines, d.extra, d.feePct, d.retainerCredit);
  var rows = [];
  groups.forEach(function(g){
    rows.push({kind:"section", text:g.name});
    g.items.forEach(function(it){ var l = it.line; rows.push(it.kind === "bill" ? {kind:"line", text:DD.lineLabel(l), amount:l.amount, comment:l.flag === "earlier" ? "Earlier bill" : ""} : {kind:"line", text:l.label, amount:l.amount, comment:""}); });
  });
  var bd = d.billingDate || today(), m = /^(\\d{4})-(\\d{2})-(\\d{2})/.exec(bd);
  var month = m ? ["January","February","March","April","May","June","July","August","September","October","November","December"][+m[2] - 1] + " " + m[1] : "";
  return {lines:lines, groups:groups, rows:rows, totals:t, label:DD.drawLabel(d), month:month, date:m ? m[2] + "/" + m[3] + "/" + m[1].slice(2) : "", projectName:(data.project && data.project.name) || ""};
}
function fileName(d, suffix, ext){ return DD.fileBase(company, (data.project && data.project.name) || "Project", d.number, d.billingDate || today(), suffix) + "." + ext; }
function save(name, blob){ return downloads.save({filename:name, data:blob}).then(function(){ toast("Saved " + name); }, function(err){ if (!(err && err.code === "declined")) toast("Couldn't save: " + ((err && err.message) || "try again")); }); }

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
function x(s){ return String(s == null ? "" : s).replace(/[&<>"]/g, function(c){ return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]; }).replace(/[\\u0000-\\u0008\\u000b\\u000c\\u000e-\\u001f]/g, ""); }
function downloadXlsx(d){
  var s = sheet(d), R = [], r = 0;
  function row(cells){ r++; R.push('<row r="' + r + '">' + cells.map(function(c, k){ if (c == null || c === "") return ""; var ref = "ABC"[k] + r;
    if (typeof c === "object") return typeof c.n === "number" ? '<c r="' + ref + '" s="' + (c.s || 2) + '"><v>' + c.n + '</v></c>' : '<c r="' + ref + '" t="inlineStr" s="' + (c.s || 0) + '"><is><t xml:space="preserve">' + x(c.t) + '</t></is></c>';
    return '<c r="' + ref + '" t="inlineStr"><is><t xml:space="preserve">' + x(c) + '</t></is></c>'; }).join("") + '</row>'); }
  row([{t:company, s:1}]); row(["Client Information:"]);
  String(d.client || "").split(/\\n/).forEach(function(l){ if (l.trim()) row([l.trim()]); });
  if (d.scope) row(["Scope: " + d.scope]);
  row([]); row([{t:"Month", s:1}, {t:"Invoice Date", s:1}, {t:"Invoice Amount", s:1}]);
  row([s.month, s.date, s.totals.total === null ? "Needs input: fee %" : {n:s.totals.total, s:2}]);
  row([]); row([{t:"Overview of Service", s:1}, {t:s.label, s:1}, {t:"Comments", s:1}]);
  s.rows.forEach(function(x2){ if (x2.kind === "section") row([{t:x2.text, s:1}]); else row(["    " + x2.text, {n:x2.amount, s:2}, x2.comment]); });
  row([]);
  row([{t:"Hard Costs", s:1}, {n:s.totals.hard, s:3}]);
  row([{t:"Contractor's Fee" + (d.feePct != null && d.feePct !== "" ? " (" + d.feePct + "%)" : ""), s:1}, s.totals.fee === null ? "Needs input" : {n:s.totals.fee, s:3}]);
  if (s.totals.retainer) row([{t:"Retainer Credited", s:1}, {n:-s.totals.retainer, s:3}]);
  row([{t:"Total", s:1}, s.totals.total === null ? "Needs input" : {n:s.totals.total, s:3}]);
  if (d.terms) { row([]); row([d.terms]); }
  row([]); row(["DRAFT \\u2014 prepared by the app for Nicole to check. Not sent."]);
  var sheetXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><cols><col min="1" max="1" width="62" customWidth="1"/><col min="2" max="2" width="18" customWidth="1"/><col min="3" max="3" width="30" customWidth="1"/></cols><sheetData>' + R.join("") + '</sheetData></worksheet>';
  var styles = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="1"><numFmt numFmtId="164" formatCode="&quot;$&quot;#,##0.00;-&quot;$&quot;#,##0.00"/></numFmts><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="4"><xf/><xf fontId="1" applyFont="1"/><xf numFmtId="164" applyNumberFormat="1"/><xf numFmtId="164" fontId="1" applyNumberFormat="1" applyFont="1"/></cellXfs></styleSheet>';
  var files = [
    {name:"[Content_Types].xml", text:'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>'},
    {name:"_rels/.rels", text:'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'},
    {name:"xl/workbook.xml", text:'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="' + x(s.label.slice(0, 31).replace(/[\\\\\\/?*\\[\\]:]/g, " ")) + '" sheetId="1" r:id="rId1"/></sheets></workbook>'},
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
function latin(s){ return String(s == null ? "" : s).replace(/[\\u2018\\u2019]/g, "'").replace(/[\\u201c\\u201d]/g, '"').replace(/[\\u2013\\u2014]/g, "-").replace(/[^\\u0000-\\u00ff]/g, "?"); }
function textPage(doc, L, font, bold, lines){
  var p = doc.addPage([612, 792]), y = 720;
  lines.forEach(function(l){ p.drawText(latin(l.t), {x:72, y:y, size:l.size || 14, font:l.bold ? bold : font, color:L.rgb(0, 0, 0)}); y -= (l.size || 14) + 12; });
  return p;
}
function downloadCoverPdf(d, btn){
  btn.disabled = true;
  pdfLib().then(function(L){
    return L.PDFDocument.create().then(function(doc){
      return Promise.all([doc.embedFont(L.StandardFonts.Helvetica), doc.embedFont(L.StandardFonts.HelveticaBold)]).then(function(f){
        var font = f[0], bold = f[1], s = sheet(d), pages = [], page = null, y = 0, black = L.rgb(0, 0, 0), grey = L.rgb(0.4, 0.4, 0.4);
        var amt = function(v){ return v === null ? "Needs input" : USD.format(v); };
        function right(p, t, x2, yy, fnt, size){ t = latin(t); p.drawText(t, {x:x2 - fnt.widthOfTextAtSize(t, size), y:yy, size:size, font:fnt, color:black}); }
        function head(){
          page = doc.addPage([612, 792]); pages.push(page); y = 750;
          page.drawText(latin(company), {x:40, y:y, size:14, font:bold}); y -= 18;
          page.drawText("Client Information:", {x:40, y:y, size:9, font:bold}); y -= 12;
          String(d.client || "").split(/\\n/).forEach(function(l){ if (l.trim()) { page.drawText(latin(l.trim()).slice(0, 90), {x:40, y:y, size:9, font:font}); y -= 11; } });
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
          page.drawText(latin(r.text).slice(0, 70), {x:56, y:y, size:9, font:font}); right(page, USD.format(r.amount), 420, y, font, 9);
          if (r.comment) page.drawText(latin(r.comment).slice(0, 26), {x:440, y:y, size:8, font:font, color:grey});
          y -= 12;
        });
        room(80); y -= 10;
        [["Hard Costs", s.totals.hard], ["Contractor's Fee" + (d.feePct != null && d.feePct !== "" ? " (" + d.feePct + "%)" : ""), s.totals.fee]].concat(s.totals.retainer ? [["Retainer Credited", -s.totals.retainer]] : []).concat([["Total", s.totals.total]]).forEach(function(t){
          page.drawText(latin(t[0]), {x:260, y:y, size:10, font:bold}); right(page, amt(t[1]), 420, y, bold, 10); y -= 14;
        });
        pages.forEach(function(p, k){
          if (d.terms) p.drawText(latin(d.terms).slice(0, 110), {x:40, y:52, size:8, font:bold});
          p.drawText("DRAFT - prepared by the app for Nicole to check. Not sent.", {x:40, y:38, size:8, font:font, color:grey});
          right(p, (k + 1) + " of " + pages.length, 572, 38, font, 8);
        });
        return doc.save();
      });
    });
  }).then(function(bytes){ return save(fileName(d, "", "pdf"), new Blob([bytes], {type:"application/pdf"})); })
    .catch(function(err){ toast("Couldn't make the PDF: " + ((err && err.message) || "try again")); })
    .then(function(){ btn.disabled = false; });
}
// Supporting invoices: cover page, every bill's invoice file in sheet order, a MATERIALS divider before the materials.
function invoiceFile(i){
  var a = (i.attachments || []).filter(function(a){ return a && a.url && a.kind !== "payment" && a.kind !== "waiver"; });
  return a.filter(function(f){ return f.kind === "invoice"; })[0] || a[0] || null;
}
function downloadBackup(d, btn){
  btn.disabled = true; var orig = btn.textContent, s = sheet(d), missing = [];
  pdfLib().then(function(L){
    return L.PDFDocument.create().then(function(doc){
      return Promise.all([doc.embedFont(L.StandardFonts.Helvetica), doc.embedFont(L.StandardFonts.HelveticaBold)]).then(function(f){
        var font = f[0], bold = f[1];
        textPage(doc, L, font, bold, [{t:"PROJECT: " + String(s.projectName).toUpperCase(), bold:true, size:20}, {t:"DRAW # " + String(d.number).toUpperCase(), bold:true, size:20},
          {t:"BILLING DATE: " + fdate(d.billingDate || today()), bold:true, size:20}, {t:"RE: SUPPORTING INVOICES", bold:true, size:20}]);
        var order = [];
        s.groups.forEach(function(g){ g.items.forEach(function(it){ if (it.kind === "bill") order.push({line:it.line, materials:g.materials}); }); });
        var divider = false, k = 0;
        function next(){
          if (k >= order.length) return Promise.resolve();
          var o = order[k++], i = invById(o.line.invoiceId);
          btn.textContent = "Adding " + k + " of " + order.length + "\\u2026";
          if (o.materials && !divider) { divider = true; textPage(doc, L, font, bold, [{t:"MATERIALS", bold:true, size:28}]); }
          var file = i && invoiceFile(i), label = DD.lineLabel(o.line) + (o.line.invoiceNo ? " #" + o.line.invoiceNo : "") + " " + USD.format(o.line.amount);
          if (!file) { missing.push(label); textPage(doc, L, font, bold, [{t:"No invoice file in the Hub for:", bold:true}, {t:label}, {t:"Attach it to the bill, then download the backup again."}]); return next(); }
          return fetch(file.url, {credentials:"same-origin"}).then(function(r){ if (!r.ok) throw new Error("the file store answered " + r.status); return r.arrayBuffer().then(function(b){ return {b:b, type:(r.headers.get("content-type") || file.contentType || "").toLowerCase()}; }); })
            .then(function(got){
              var head = new Uint8Array(got.b.slice(0, 8)), isPdf = head[0] === 0x25 && head[1] === 0x50 && head[2] === 0x44 && head[3] === 0x46;
              var isPng = head[0] === 0x89 && head[1] === 0x50, isJpg = head[0] === 0xFF && head[1] === 0xD8;
              if (isPdf) return L.PDFDocument.load(got.b, {ignoreEncryption:true}).then(function(src){ return doc.copyPages(src, src.getPageIndices()).then(function(ps){ ps.forEach(function(p){ doc.addPage(p); }); }); });
              if (isPng || isJpg) return (isPng ? doc.embedPng(got.b) : doc.embedJpg(got.b)).then(function(img){
                var p = doc.addPage([612, 792]), sc = Math.min(552 / img.width, 732 / img.height, 1), w = img.width * sc, h = img.height * sc;
                p.drawImage(img, {x:(612 - w) / 2, y:(792 - h) / 2, width:w, height:h});
              });
              throw new Error("this file type can't go in a PDF");
            })
            .catch(function(err){ missing.push(label); textPage(doc, L, font, bold, [{t:"Couldn't add the invoice file for:", bold:true}, {t:label}, {t:String(file.name || "")}, {t:(err && err.message) || ""}]); })
            .then(next);
        }
        return next().then(function(){ return doc.save(); });
      });
    });
  }).then(function(bytes){ return save(fileName(d, "Supporting Invoices", "pdf"), new Blob([bytes], {type:"application/pdf"})); })
    .then(function(){ if (missing.length) toast(missing.length + " invoice file" + (missing.length === 1 ? " is" : "s are") + " missing; a page in the PDF names each one."); })
    .catch(function(err){ toast("Couldn't make the backup PDF: " + ((err && err.message) || "try again")); })
    .then(function(){ btn.disabled = false; btn.textContent = orig; });
}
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
.dd-t{width:100%;border-collapse:collapse;font-size:13px}.dd-t td,.dd-t th{padding:6px 8px;border-bottom:1px solid var(--line,#d9e0e8);vertical-align:top;text-align:left}
.dd-t .r{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}
.dd-sec td{font-weight:700;background:var(--surface-2,#ebeff4)}
.dd-ind{padding-left:10px;font-weight:500}.dd-note{font-size:12px;color:var(--warn,#9a6008);padding-left:10px}.dd-why{font-size:12px;color:var(--ink-2,#475669)}
.dd-gone td{opacity:.55}.dd-sel{min-width:180px;font-size:12.5px}
.dd-add{display:grid;gap:6px;font-size:13px}.dd-addrow{display:grid;grid-template-columns:220px 1fr 120px auto;gap:8px}
.dd-tot{justify-self:end;min-width:320px;display:grid;gap:4px;font-variant-numeric:tabular-nums}.dd-tot div{display:flex;justify-content:space-between;gap:16px}.dd-tot .dd-sum{border-top:1px solid var(--line,#d9e0e8);padding-top:4px;font-size:16px}
.dd-needs{color:var(--warn,#9a6008);font-weight:600}
.dd-new{background:var(--good-soft,#e1f1e7);border-radius:10px;padding:8px 12px;font-size:13px}
.dd-skip summary{cursor:pointer;font-weight:600;font-size:13px}
.dd-foot{display:flex;gap:8px;flex-wrap:wrap;align-items:center}.dd-sp{flex:1}
#dd-toast{position:fixed;left:50%;bottom:28px;transform:translateX(-50%);z-index:70;background:rgba(14,14,16,.92);color:#fff;padding:10px 16px;border-radius:999px;font-size:14px}
@media (max-width:760px){.dd-grid{grid-template-columns:1fr 1fr}.dd-addrow{grid-template-columns:1fr}.dd-tot{min-width:0;justify-self:stretch}}
</style>`;
