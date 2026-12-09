// "RFIs" tab for the Project Hub (owner OK 2026-12-07; plan docs/adr/plan-hub-main.md §3; migration 0017).
// An RFI is a formal, numbered written question to the architect or engineer when the drawings or specs are unclear,
// conflict or are missing something. The record matters in disputes, so it keeps who asked, when it was sent, when
// the answer is needed, the answer, and whether it changes cost or time (Yes / No / Not yet known only: amounts go on
// a change order). Records live at projects/<id>/rfis/<id>; every staff member can read and write them (0017).
// Added to the Hub page like the Job Cost tab: each fix names the exact text it expects once; if the artifact changed
// that text the Hub loads without the tab rather than break.

export const RFI_FIXES = [
  { name: "rfi-tab-list", find: '"punch","closeout"];', replace: '"punch","closeout","rfis"];' },
  {
    name: "rfi-tab-button",
    find: '<button class="tab side-btn" role="tab" data-tab="documents"',
    replace: '<button class="tab side-btn" role="tab" data-tab="rfis" aria-selected="false" aria-label="RFIs" type="button"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 5.5h14a1.5 1.5 0 0 1 1.5 1.5v8a1.5 1.5 0 0 1-1.5 1.5h-7l-4.5 3.5v-3.5H5A1.5 1.5 0 0 1 3.5 15V7A1.5 1.5 0 0 1 5 5.5z"/><path d="M10 9.3a2 2 0 1 1 2.6 1.9c-.4.2-.6.5-.6.9v.4"/><path d="M12 14.2v.1"/></svg><span class="side-lbl">RFIs<span class="side-n" id="c-rfi">0</span></span></button><button class="tab side-btn" role="tab" data-tab="documents"',
  },
  { name: "rfi-section", find: '<section id="v-punch" class="stack" hidden></section>', replace: '<section id="v-rfis" class="stack" hidden></section><section id="v-punch" class="stack" hidden></section>' },
  { name: "rfi-render-hook", find: "function render(){\n  try { topSync(); } catch(e){}", replace: "function render(){\n  try { topSync(); } catch(e){}\n  try { if (window.__ubRfis) window.__ubRfis(pid, view); } catch(e){}" },
  {
    name: "rfi-hub-api",
    find: "renderPunch: () => renderPunch() };",
    replace: "renderPunch: () => renderPunch(), openModal: (h, f) => openModal(h, f), closeModal: () => closeModal(), cancelModal: () => cancelModal(), armDelete: (b, a) => armDelete(b, a) };",
  },
];

export function withRfis(html: string) {
  for (const f of RFI_FIXES) {
    if (html.split(f.find).length - 1 !== 1) return null;
    html = html.replace(f.find, () => f.replace);
  }
  return html;
}

const jsStr = (t: string) => JSON.stringify(t).replace(/</g, "\\u003c");

export const rfiScript = (me: string) => `(function(){
"use strict";
var ME = ${jsStr(me)};
// Fixed words come from the person's word list (window.UBL, src/hub/i18n.ts; keys "hub.rfi.…"). What people type,
// the stored status codes, the history notes and the CSV log stay as they are (the log is the office's English record).
var L = function(k, v){ var key = "hub." + k, s = window.UBL ? window.UBL(key, v) : key; return s === key ? k : s; };
var ST = {submitted:{l:"Submitted",c:"submitted"}, draft:{l:"Draft",c:"draft"}, sent:{l:"Sent",c:"submitted"}, answered:{l:"Answered",c:"partial"}, closed:{l:"Closed",c:"paid"}};
var IMP = {unknown:"Not yet known", yes:"Yes", no:"No"};
var stL = function(k){ return L("rfi.st." + k); };
var ST_SHOWN = {}; Object.keys(ST).forEach(function(k){ ST_SHOWN[k] = stL(k); });
var IMP_SHOWN = {}; Object.keys(IMP).forEach(function(k){ IMP_SHOWN[k] = L("rfi.imp." + k); });
var LOC = window.UB_LOCALE || "en-US";
var esc = function(s){ return String(s == null ? "" : s).replace(/[&<>"']/g, function(c){ return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]; }); };
var $ = function(s){ return document.querySelector(s); };
var today = function(){ var d = new Date(); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
var fdate = function(s){ if (!s) return ""; var p = String(s).split("-"); return p.length === 3 ? new Date(+p[0], +p[1] - 1, +p[2]).toLocaleDateString(LOC, {month:"short", day:"numeric", year:"numeric"}) : esc(s); };
var no = function(n){ return n > 0 ? "RFI-" + String(n).padStart(3, "0") : L("rfi.new"); };
var newId = function(){ return "rfi_" + Date.now().toString(36) + Array.from(crypto.getRandomValues(new Uint8Array(6)), function(b){ return b.toString(16).padStart(2, "0"); }).join(""); };
var isHttps = function(u){ try { return new URL(u).protocol === "https:"; } catch(e){ return false; } };
var db = null, cur = null, unsub = null, list = [], showAll = false;
var H = function(){ return window.__hubAPI || {}; };
var toast = function(t){ if (H().toast) H().toast(t); };
var overdue = function(r){ return r.status === "sent" && r.needBy && r.needBy < today(); };
var ball = function(r){ return r.status === "submitted" ? L("rfi.ballReview") : r.status === "draft" ? L("rfi.ballSend") : r.status === "sent" ? (r.sentTo || L("rfi.ballThem")) : r.status === "answered" ? L("rfi.ballAnswer") : "—"; };
var projName = function(){ var s = document.getElementById("proj-sel"); return s && s.selectedOptions[0] ? s.selectedOptions[0].textContent : "Project"; };

function count(){ var c = document.getElementById("c-rfi"); if (c) c.textContent = list.filter(function(r){ return r.status !== "closed"; }).length; }
function render(){
  count();
  var el = document.getElementById("v-rfis"); if (!el || el.hidden) return;
  var rows = list.slice().sort(function(a, b){ return ((b.number || 0) || 1e9) - ((a.number || 0) || 1e9); });
  var open = rows.filter(function(r){ return r.status !== "closed"; }), od = rows.filter(overdue);
  var shown = showAll ? rows : open;
  var head = '<div class="toolbar"><div class="grow"><h2>' + esc(L("rfi.title")) + '</h2><span class="muted">' + esc(L("rfi.intro")) + ' ' + esc(L("rfi.nOpen", {n:open.length})) + (od.length ? ' · <b style="color:var(--bad)">' + esc(L("rfi.nOverdue", {n:od.length})) + '</b>' : '') + '</span></div>'
    + (rows.length ? '<div class="chips rfi-chips" role="group" aria-label="' + esc(L("rfi.show")) + '"><button class="chip" type="button" data-rfi-show="open" aria-pressed="' + !showAll + '">' + esc(L("rfi.open")) + '</button><button class="chip" type="button" data-rfi-show="all" aria-pressed="' + showAll + '">' + esc(L("rfi.allN", {n:rows.length})) + '</button></div>'
      + '<button class="btn" type="button" data-rfi-csv>' + esc(L("rfi.csv")) + '</button><button class="btn" type="button" data-rfi-print>' + esc(L("rfi.print")) + '</button>' : '')
    + '<button class="btn btn-primary" type="button" data-rfi-add>' + esc(L("rfi.add")) + '</button></div>';
  if (!rows.length) { el.innerHTML = head + '<div class="empty panel"><h3>' + esc(L("rfi.emptyH")) + '</h3><p>' + esc(L("rfi.emptyP")) + '</p><button class="btn btn-primary" type="button" data-rfi-add>' + esc(L("rfi.addFirst")) + '</button></div>'; return; }
  el.innerHTML = head + (shown.length ? '<div class="table-wrap"><table class="rfi-table"><thead><tr>' + ["colRfi", "colSubject", "colStatus", "colSentTo", "colNeedBy", "colBall", "colImpact"].map(function(k){ return '<th>' + esc(L("rfi." + k)) + '</th>'; }).join("") + '</tr></thead><tbody>'
    + shown.map(function(r){
      var s = ST[r.status] || ST.draft, late = overdue(r);
      var imp = [r.costImpact === "yes" ? L("rfi.cost") : "", r.timeImpact === "yes" ? L("rfi.time") : ""].filter(Boolean).join(" + ");
      var unk = r.costImpact === "unknown" || r.timeImpact === "unknown" || !r.costImpact || !r.timeImpact;
      return '<tr data-rfi-open="' + esc(r.id) + '" tabindex="0"><td class="mono">' + no(r.number) + '</td>'
        + '<td><div class="vendor">' + esc(r.subject) + '</div>' + (r.reference || r.submittedByName ? '<div class="desc">' + esc([r.reference, r.submittedByName ? L("rfi.askedBy", {name:r.submittedByName}) : ""].filter(Boolean).join(" · ")) + '</div>' : '') + '</td>'
        + '<td><span class="pill ' + (late ? "overdue" : s.c) + '">' + esc(late ? L("rfi.overdue") : stL(r.status in ST ? r.status : "draft")) + '</span></td>'
        + '<td>' + esc(r.sentTo || "") + '</td>'
        + '<td class="num" style="white-space:nowrap' + (late ? ';color:var(--bad);font-weight:700' : '') + '">' + fdate(r.needBy) + '</td>'
        + '<td>' + esc(ball(r)) + '</td>'
        + '<td>' + (imp ? '<span class="pill overdue">' + esc(imp) + '</span>' : unk && r.status !== "closed" ? '<span class="faint">' + esc(IMP_SHOWN.unknown) + '</span>' : '<span class="faint">' + esc(IMP_SHOWN.no) + '</span>') + (r.changeOrder ? ' <span class="faint">CO ' + esc(r.changeOrder) + '</span>' : '') + '</td></tr>';
    }).join("") + '</tbody></table></div>'
    : '<div class="empty panel"><h3>' + esc(L("rfi.noOpenH")) + '</h3><p>' + esc(L("rfi.noOpenP")) + '</p></div>');
}

function field(label, html, span){ return '<label class="field' + (span ? ' span' + span : '') + '"><span>' + label + '</span>' + html + '</label>'; }
// the option value is the stored code; only the word shown changes with the language
function sel(id, opts, v){ return '<select class="input" id="' + id + '">' + Object.keys(opts).map(function(k){ return '<option value="' + k + '"' + (k === v ? ' selected' : '') + '>' + esc(opts[k]) + '</option>'; }).join("") + '</select>'; }
function inp(id, v, attrs){ return '<input class="input" id="' + id + '" value="' + esc(v || "") + '"' + (attrs || "") + '>'; }
function area(id, v, rows, ph){ return '<textarea class="input" id="' + id + '" rows="' + rows + '"' + (ph ? ' placeholder="' + esc(ph) + '"' : '') + '>' + esc(v || "") + '</textarea>'; }

function open(r){
  var h = H(); if (!h.openModal) return;
  var isNew = !r, pidNow = cur;
  var next = list.length ? Math.max.apply(null, list.map(function(x){ return x.number || 0; })) + 1 : 1;
  var d = r ? Object.assign({}, r, (r.number || 0) > 0 ? {} : {number:next}) : {id:newId(), number:next, status:"draft", subject:"", question:"", suggestion:"", reference:"", sentTo:"", sentOn:"", needBy:"", answer:"", answeredBy:"", answeredOn:"", costImpact:"unknown", timeImpact:"unknown", changeOrder:"", source:""};
  try { window.__ubRfiOpen = isNew ? null : d.id; } catch(e){}   // for translation (src/hub/translate.ts)
  var act = (d.activity || []).slice(-8).reverse();
  h.openModal('<div class="m-head"><h2>' + (isNew ? esc(L("rfi.newTitle")) : no(d.number) + " · " + esc(d.subject)) + '</h2><button class="btn btn-ghost" type="button" id="m-x" aria-label="' + esc(L("close")) + '">✕</button></div>'
    + '<div class="m-body"><div class="fgrid">'
    + field(esc(L("rfi.fNo")), inp("rf-no", String(d.number), ' inputmode="numeric" style="font-family:var(--mono,monospace)"'))
    + field(esc(L("status")), sel("rf-status", ST_SHOWN, d.status), 2)
    + field(esc(L("rfi.fSubject")) + ' <span class="req">*</span>', inp("rf-subj", d.subject, ' placeholder="' + esc(L("rfi.fSubjectPh")) + '"'), 3)
    + field(esc(L("rfi.fQuestion")) + ' <span class="req">*</span>', area("rf-q", d.question, 4, L("rfi.fQuestionPh")), 3)
    + field(esc(L("rfi.fSug")), area("rf-sug", d.suggestion, 2, L("rfi.fSugPh")), 3)
    + field(esc(L("rfi.fRef")), inp("rf-ref", d.reference, ' placeholder="' + esc(L("rfi.fRefPh")) + '"'), 2)
    + field(esc(L("rfi.fSentTo")), inp("rf-to", d.sentTo, ' placeholder="' + esc(L("rfi.fSentToPh")) + '"'))
    + field(esc(L("rfi.fSentOn")), inp("rf-sent", d.sentOn, ' type="date"'))
    + field(esc(L("rfi.fNeedBy")), inp("rf-need", d.needBy, ' type="date"'))
    + field(esc(L("rfi.fCost")), sel("rf-cost", IMP_SHOWN, d.costImpact || "unknown"))
    + field(esc(L("rfi.fAnswer")), area("rf-ans", d.answer, 3, L("rfi.fAnswerPh")), 3)
    + field(esc(L("rfi.fAnsBy")), inp("rf-by", d.answeredBy), 2)
    + field(esc(L("rfi.fAnsOn")), inp("rf-on", d.answeredOn, ' type="date"'))
    + field(esc(L("rfi.fTime")), sel("rf-time", IMP_SHOWN, d.timeImpact || "unknown"))
    + field(esc(L("rfi.fCo")), inp("rf-co", d.changeOrder))
    + field(esc(L("rfi.fSrc")), inp("rf-src", d.source, ' type="url" placeholder="https://…"'))
    + '</div>' + (d.submittedByName ? '<p class="rfi-note">' + L("rfi.guest", {name:esc(d.submittedByName)}) + '</p>' : '') + '<p class="faint rfi-note">' + esc(L("rfi.note")) + '</p>'
    + (act.length ? '<div class="rfi-act"><b>' + esc(L("rfi.history")) + '</b>' + act.map(function(a){ return '<div class="faint">' + esc(new Date(a.at).toLocaleString(LOC, {month:"short", day:"numeric", hour:"numeric", minute:"2-digit"})) + ' · ' + esc(a.who) + ' · ' + esc(a.what) + '</div>'; }).join("") + '</div>' : '')
    + '<div class="err" id="rf-err" hidden></div></div>'
    + '<div class="m-foot">' + (!isNew && (d.status === "draft" || d.status === "submitted") ? '<button class="btn btn-danger" type="button" id="rf-del">' + esc(d.status === "submitted" ? L("rfi.delete") : L("rfi.deleteDraft")) + '</button>' : '') + '<div class="right"><button class="btn" type="button" id="rf-cancel">' + esc(L("cancel")) + '</button><button class="btn btn-primary" type="button" id="rf-save">' + esc(isNew ? L("rfi.addBtn") : L("save")) + '</button></div></div>');
  $("#m-x").onclick = h.cancelModal; $("#rf-cancel").onclick = h.cancelModal;
  // sending: fill in today's date; answering: fill in today's date
  $("#rf-status").addEventListener("change", function(e){ var v = e.target.value;
    if (v === "sent" && !$("#rf-sent").value) $("#rf-sent").value = today();
    if (v === "answered" && !$("#rf-on").value) $("#rf-on").value = today(); });
  var path = "projects/" + pidNow + "/rfis/" + d.id;
  // photos, marked-up drawings, plan sets… (src/hub/attach.ts); clients/subs see them when a share includes "Photos & files"
  try { if (window.__ubAttMount) window.__ubAttMount(d, false); } catch(e){}
  $("#rf-save").onclick = async function(){
    if (!db) { toast(L("rfi.noSave")); return; }
    var v = function(id){ return $("#" + id).value.trim(); };
    var out = {number:parseInt(v("rf-no"), 10) || 0, status:v("rf-status"), subject:v("rf-subj"), question:v("rf-q"), suggestion:v("rf-sug"), reference:v("rf-ref"),
      sentTo:v("rf-to"), sentOn:v("rf-sent"), needBy:v("rf-need"), answer:v("rf-ans"), answeredBy:v("rf-by"), answeredOn:v("rf-on"),
      costImpact:v("rf-cost"), timeImpact:v("rf-time"), changeOrder:v("rf-co"), source:v("rf-src"),
      createdAt:d.createdAt || new Date().toISOString(), createdBy:d.createdBy || ME, updatedAt:new Date().toISOString()};
    var errs = [];
    if (!out.number || out.number < 1) errs.push(L("rfi.eNumber"));
    else if (list.some(function(x){ return x.id !== d.id && x.number === out.number; })) errs.push(L("rfi.eUsed", {no:no(out.number)}));
    if (!out.subject) errs.push(L("rfi.eSubject"));
    if (!out.question) errs.push(L("rfi.eQuestion"));
    if (out.status !== "draft" && out.status !== "submitted" && !out.sentTo) errs.push(L("rfi.eSentTo"));
    if (out.status !== "draft" && out.status !== "submitted" && !out.sentOn) errs.push(L("rfi.eSentOn"));
    if ((out.status === "answered" || out.status === "closed") && !out.answer) errs.push(L("rfi.eAnswer"));
    if (out.needBy && out.sentOn && out.needBy < out.sentOn) errs.push(L("rfi.eDates"));
    if (out.source && !isHttps(out.source)) errs.push(L("rfi.eSrc"));
    if (errs.length) { var e = $("#rf-err"); e.innerHTML = errs.map(esc).join("<br>"); e.hidden = false; return; }
    var what = isNew ? "Wrote the RFI" : d.status !== out.status ? "Marked it " + ST[out.status].l : "Changed the details";
    if (d.submittedBy) { out.submittedBy = d.submittedBy; out.submittedByName = d.submittedByName; }
    if (window.__ubAttOut) window.__ubAttOut(out, d);
    out.activity = (d.activity || []).slice(-80).concat([{at:new Date().toISOString(), who:ME || "Someone", what:what}]);
    try { await db.doc(path).set(out); h.closeModal(); toast(isNew ? L("rfi.added", {no:no(out.number)}) : L("rfi.saved")); }
    catch(err){ var e2 = $("#rf-err"); e2.textContent = L("rfi.cantSave", {why:(err && err.message) || L("rfi.tryAgain")}); e2.hidden = false; }
  };
  var del = $("#rf-del");
  if (del && h.armDelete) h.armDelete(del, async function(){ try { await db.doc(path).delete(); h.closeModal(); toast(L("rfi.draftDeleted")); } catch(err){ toast(L("cantDelete")); } });
}

function csv(){
  var q = function(t){ t = String(t == null ? "" : t); return /[",\\n\\r]/.test(t) || /^[=+\\-@]/.test(t) ? '"' + (/^[=+\\-@]/.test(t) ? "'" : "") + t.replace(/"/g, '""') + '"' : t; };
  var cols = ["RFI #","Subject","Question","Suggested answer","Reference","Status","Sent to","Date sent","Answer needed by","Answer","Answered by","Answered on","Changes cost?","Changes schedule?","Change order #","Source"];
  var rows = list.slice().sort(function(a, b){ return (a.number || 0) - (b.number || 0); }).map(function(r){
    return [no(r.number), r.subject, r.question, r.suggestion, r.reference, overdue(r) ? "Sent (overdue)" : (ST[r.status] || ST.draft).l, r.sentTo, r.sentOn, r.needBy, r.answer, r.answeredBy, r.answeredOn, IMP[r.costImpact] || "", IMP[r.timeImpact] || "", r.changeOrder, r.source];
  });
  var text = [cols].concat(rows).map(function(r){ return r.map(q).join(","); }).join("\\r\\n");
  var a = document.createElement("a"); a.href = URL.createObjectURL(new Blob(["\\ufeff" + text], {type:"text/csv"}));
  a.download = "RFI log - " + projName().replace(/[\\\\/:*?"<>|]+/g, " ").trim() + " - " + today() + ".csv";
  document.body.appendChild(a); a.click(); setTimeout(function(){ URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}

document.addEventListener("click", function(e){
  var t = e.target.closest && e.target.closest("[data-rfi-add],[data-rfi-open],[data-rfi-show],[data-rfi-csv],[data-rfi-print]"); if (!t) return;
  if (t.hasAttribute("data-rfi-add")) open(null);
  else if (t.hasAttribute("data-rfi-open")) { var r = list.find(function(x){ return x.id === t.getAttribute("data-rfi-open"); }); if (r) open(r); }
  else if (t.hasAttribute("data-rfi-show")) { showAll = t.getAttribute("data-rfi-show") === "all"; render(); }
  else if (t.hasAttribute("data-rfi-csv")) csv();
  else if (t.hasAttribute("data-rfi-print")) window.print();
});
document.addEventListener("keydown", function(e){
  if (e.key !== "Enter" && e.key !== " ") return;
  var t = e.target.closest && e.target.closest("[data-rfi-open]"); if (!t) return;
  e.preventDefault(); var r = list.find(function(x){ return x.id === t.getAttribute("data-rfi-open"); }); if (r) open(r);
});

function watch(pid){
  if (unsub) { try { unsub(); } catch(e){} unsub = null; }
  cur = pid; list = []; count();
  if (!pid || pid.indexOf("__") === 0) return;
  unsub = db.collection("projects/" + pid + "/rfis").onSnapshot(function(s){
    if (cur !== pid) return;
    list = s.docs.map(function(x){ return Object.assign({id:x.id}, x.data()); }); render();
  }, function(){ list = []; render(); });
}
window.__ubRfis = function(pid, view){
  if (!window.claude || !window.claude.use) return;
  if (!db) { window.claude.use("db").then(function(d){ db = d; window.__ubRfis(pid, view); }); return; }
  if (pid !== cur) watch(pid);
  else render();
};
})();`;

export const RFI_STYLE = `<style>
.rfi-chips{display:flex;gap:6px}.rfi-chips .chip[aria-pressed="true"]{background:#fff!important;color:#111!important}
.rfi-table tbody tr{cursor:pointer}.rfi-table tbody tr:focus-visible{outline:2px solid #fff;outline-offset:-2px}
.rfi-note{margin:8px 0 0;font-size:12px}
.rfi-act{margin-top:12px;display:grid;gap:4px;font-size:12px}
@media print{#v-rfis .toolbar .btn,#v-rfis .rfi-chips{display:none!important}}
</style>`;
