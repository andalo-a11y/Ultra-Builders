// "Upload a completed takeoff" on Estimate / Takeoff (owner OK 2026-12-10, "yes to all and build"; migration 0051;
// DATA-MAP §8al; route src/app/api/estimator/import/route.ts). It shares the "Upload plans (PDF)" drop zone and its
// "Which job is this for?" card (src/hub/takeoffai.ts: jobCard, ensureJob, upload, step); this file adds:
//   * the choice for a dropped PDF: "Plans — do an AI takeoff" or "A finished takeoff or quote — import it";
//     spreadsheets (.xlsx / .csv) and pictures go straight to the import;
//   * the import card: the job, the file (uploaded as a MONEY file: Estimates & Proposals until the server decides it is
//     a quantity-only takeoff), "Read the file" (the server reads the stored file), the column check (first 20 rows,
//     every column choice, CSI division, what the prices are, remembered per source), Import, and the result with
//     "Open the new estimate". Our own estimate workbook skips the column check (exact round trip).
// Owner / admin / office only (the route and the database check it again). Built with createElement / textContent only
// (security scan check 11); the words come from the server. Motion: the shared drop zone's tokens; nothing new moves.
import { t, type Lang } from "@/lib/i18n";
import type { Key } from "@/lib/i18n/en";

export const IMP_KEYS = ["button", "buttonHint", "what", "plans", "finished", "fileIs", "read", "reading", "up", "failUpload", "failRead", "failImport",
  "mapTitle", "mapLead", "sheet", "headerRow", "f.description", "f.code", "f.qty", "f.unit", "f.price", "f.price_uom", "f.total", "f.section", "f.plan_ref",
  "f.list_price", "f.net_price", "none", "div", "basis", "b.material", "b.sub", "b.labor", "b.equipment", "b.allowance", "vendor", "label", "remember",
  "remembered", "preview", "quote", "expired", "import", "importing", "own", "pdfWhat", "pdfRef", "pdfAi", "imageNote", "done", "open", "another",
  "notSheet", "qtyOnly", "queued", "tooManyPlans", "row", "col", "line", "lineAuto", "lineNone", "lineHint"] as const;

export function importWords(lang: Lang) {
  const w: Record<string, string> = {};
  for (const k of IMP_KEYS) w[k] = t(lang, `est.imp.${k}` as Key);
  return w;
}

export const IMPORT_STYLE = `<style>
.imp-map{display:flex;flex-direction:column;gap:10px}
.imp-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:8px}
.imp-grid label{display:flex;flex-direction:column;gap:3px;font-size:12px;color:var(--muted);min-width:0}
.imp-grid select,.imp-grid input{width:100%;max-width:100%;min-height:40px}
.imp-wrap{overflow:auto;max-height:340px;border:1px solid rgba(255,255,255,.14);border-radius:10px;-webkit-overflow-scrolling:touch}
.imp-wrap table{border-collapse:collapse;font-size:12px;min-width:100%}
.imp-wrap th,.imp-wrap td{padding:4px 8px;border-bottom:1px solid rgba(255,255,255,.08);white-space:nowrap;max-width:260px;overflow:hidden;text-overflow:ellipsis;text-align:left}
.imp-wrap th{position:sticky;top:0;background:#1d1c20;font-weight:650}
.imp-wrap tr.hdr td{font-weight:650;color:#5ee69a}
.imp-choice{display:flex;flex-direction:column;gap:8px}
.imp-choice .btn{justify-content:flex-start;text-align:left;white-space:normal;min-height:48px}
.imp-check{display:flex;align-items:center;gap:8px;font-size:13px;min-height:40px}
.imp-up{display:inline-flex;position:relative}
@media (max-width:760px){.imp-grid{grid-template-columns:1fr 1fr}}
@media (max-width:420px){.imp-grid{grid-template-columns:1fr}}
</style>`;

/** Functions inserted into the takeoffai.ts panel script (they use its mk, fill, clear, S, jobCard, ensureJob, upload, step). */
export function importScriptPart() {
  return `
// ------------------------------------------------------------ "Upload a completed takeoff" (0051)
var I = C.impWords || {};
function extOf(f){ var m = /\\.([a-z0-9]+)$/i.exec(f && f.name || ""); return m ? m[1].toLowerCase() : ""; }
function typeOf(f){ var e = extOf(f); return e === "xlsx" ? "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" : e === "csv" ? "text/csv" : e === "pdf" ? "application/pdf"
  : e === "jpg" || e === "jpeg" ? "image/jpeg" : e === "png" ? "image/png" : e === "xls" ? "application/vnd.ms-excel" : (f.type || ""); }
function baseName(f){ return String(f.name || "").replace(/\\.[a-z0-9]+$/i, "").replace(/[_]+/g, " ").replace(/\\s+/g, " ").trim().slice(0, 160) || "Uploaded takeoff"; }
function importable(f){ return /^(xlsx|xls|csv|pdf|jpg|jpeg|png)$/.test(extOf(f)); }
function impApi(body){ return postJson("/api/estimator/import", body); }
function startImport(f){ S = fresh(); S.what = "import"; S.impFile = f; S.imp = {}; drawDrop(); }
// the "Upload a completed takeoff" button under the drop zone
function impButton(){
  var l = mk("label", "btn imp-up"), inp = document.createElement("input"); l.id = "imp-upload";
  inp.type = "file"; inp.accept = ".xlsx,.xls,.csv,.pdf,.jpg,.jpeg,.png,application/pdf"; inp.className = "ai-vh";
  l.appendChild(document.createTextNode(I.button)); l.appendChild(inp);
  inp.addEventListener("change", function(){ var f = inp.files && inp.files[0]; inp.value = ""; if (f && !S.busy) startImport(f); });
  var box = mk("div", "ai-acts"); box.appendChild(l); box.appendChild(mk("span", "faint", I.buttonHint)); return box;
}
// a dropped PDF: plans for the AI takeoff, or a finished takeoff / quote to import
function choiceCard(){
  var card = mk("div", "ai-card"); card.id = "ai-choice";
  card.appendChild(mk("h3", null, I.what));
  card.appendChild(mk("p", "ai-chosen", S.plan ? S.plan.name : ""));
  var box = mk("div", "imp-choice");
  var a = mk("button", "btn", I.plans); a.type = "button"; a.id = "imp-as-plans";
  a.addEventListener("click", function(){ if (S.planPages > C.maxPages){ setErr(fill(W.tooMany, {n:S.planPages, max:C.maxPages})); return; } S.what = "plans"; drawDrop(); });
  var b = mk("button", "btn", I.finished); b.type = "button"; b.id = "imp-as-import";
  b.addEventListener("click", function(){ var f = S.plan; startImport(f); });
  box.appendChild(a); box.appendChild(b); card.appendChild(box);
  return card;
}
// the "Budget line" type-ahead (src/hub/linepick-core.ts, owner 2026-12-11). "+ Add" here only marks the new line
// ("~new"): it is put on the project when Import is pressed (the project may not exist yet), through the page's own
// helper (window.__ubLP.add → /api/hub/budget/lines), so a cancelled upload adds nothing.
var LPX = window.__ubLP || null;
function pendingLabel(name){ return fill((LPX && LPX.words && LPX.words.pending) || "{name} (new line)", {name:name}); }
function lineSelect(X, noLines){
  var l = mk("label", "imp-check"); l.style.flexWrap = "wrap"; l.appendChild(mk("b", null, I.line));
  var s = document.createElement("select"); s.setAttribute("data-native", ""); s.name = "budget-line"; s.id = "imp-line"; s.disabled = !!S.busy;
  s.setAttribute("aria-label", I.line);
  // the job can change in the card above: the list follows the project chosen when it is opened
  function linesNow(){ var ref = targetRef(); return ref && EP.lines && EP.lines[ref] ? EP.lines[ref] : (EP.cats || []); }
  function fillLines(){ var ref = targetRef(), lines = linesNow();
    if (s.options.length && s.getAttribute("data-ref") === ref) return; s.setAttribute("data-ref", ref); s.textContent = "";
    if (!noLines){ var a = mk("option", null, I.lineAuto); a.value = "~auto"; s.appendChild(a); }
    var n0 = mk("option", null, I.lineNone); n0.value = ""; s.appendChild(n0);
    (lines || []).forEach(function(c){ var o = mk("option", null, (c.code ? c.code + " " : "") + c.name); o.value = c.id; s.appendChild(o); });
    if (X.newLine){ var nw = mk("option", null, pendingLabel(X.newLine)); nw.value = "~new"; s.appendChild(nw); }
    if (X.cat == null) X.cat = noLines ? "" : "~auto";
    s.value = X.cat; if (s.value !== X.cat) { X.cat = s.options[0].value; s.value = X.cat; } }
  fillLines(); s.addEventListener("focus", fillLines); s.addEventListener("mousedown", fillLines);
  s.addEventListener("change", function(){ X.cat = s.value; });
  l.appendChild(s); l.appendChild(mk("span", "faint", I.lineHint));
  if (window.UBLinePick && LPX){
    l.style.alignItems = "flex-start"; l.style.flexDirection = "column";
    UBLinePick.enhance(s, {words:LPX.words, lines:linesNow, names:LPX.names, bank:function(){ var r = targetRef(); return !!(r && LPX.bank(r)); },
      canAdd:function(){ return !S.busy; }, canForget:function(){ return !!LPX.manager; }, forget:LPX.forget,
      beforeOpen:function(){ fillLines(); if (s.__ublp) s.__ublp.sync(); },
      add:function(name){ X.newLine = name; return {id:"~new", name:name, label:pendingLabel(name)}; },
      say:function(t){ setMsg(t); }});
  }
  return l;
}
// before Import: the new line the person typed goes on the project now (it exists by then: ensureJob)
function addPendingLine(X){
  if (X.cat !== "~new" || !X.newLine || !LPX) return Promise.resolve();
  var ref = targetRef();
  return LPX.add(ref, X.newLine).then(function(r){ X.cat = r.id; X.newLine = null;
    var ls = EP.lines && EP.lines[ref]; if (ls && !ls.some(function(c){ return c.id === r.id; })) ls.push({id:r.id, name:r.name, code:"", group:""}); });
}
function colName(n){ var s = ""; for (; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s; return s; }
function importCard(card, err){
  var X = S.imp, f = S.impFile, ext = extOf(f), isPdfF = ext === "pdf", isPic = /^(jpg|jpeg|png)$/.test(ext);
  var locked = S.busy || !!X.result || !!X.up;
  jobCard(card, locked);
  var fi = mk("p", "ai-chosen"); fi.appendChild(mk("b", null, I.fileIs + " ")); fi.appendChild(document.createTextNode(f.name)); card.appendChild(fi);
  // "Budget line" (budget link, owner 2026-12-11): the project's own lines (the page's est-page data), or suggested from
  // the file's lines (spreadsheets only: the server maps them with the approved trade map, never a guess)
  if (!X.result){
    var bl = lineSelect(X, isPdfF || isPic);
    if (bl) card.appendChild(bl);
  }
  var bar = mk("div", "ai-bar"), fillEl = mk("i"); bar.appendChild(fillEl); bar.hidden = true; card.appendChild(bar);
  var msg = mk("p", "ai-msg"); msg.setAttribute("role", "status"); msg.hidden = true; msgEl = msg; card.appendChild(msg);
  card.appendChild(err); errEl = err;
  var acts = mk("div", "ai-acts");
  function pct(v){ bar.hidden = false; fillEl.style.transform = "scaleX(" + Math.max(0, Math.min(1, v)) + ")"; }
  if (!importable(f)){ setErr(I.notSheet); var ag = mk("button", "btn", I.another); ag.type = "button"; ag.addEventListener("click", function(){ S = fresh(); drawDrop(); }); acts.appendChild(ag); card.appendChild(acts); return; }
  if (X.result){
    var r = X.result, s = r.summary || {};
    setMsg(r.queued ? I.queued : fill(I.done, {lines:s.lines || 0, flagged:s.flagged || 0, needs:s.needs_input || 0}));
    if (r.record && /^documents\\//.test(r.record)) card.appendChild(mk("p", "note", I.qtyOnly));
    if (r.expired && r.quote) card.appendChild(mk("p", "bad", fill(I.expired, {date:r.quote.expires})));
    if (r.takeoff){ var o = mk("a", "btn primary", I.open); o.id = "imp-open"; o.href = "/hub/estimate?id=" + encodeURIComponent(r.takeoff); acts.appendChild(o); }
    var an = mk("button", "btn", I.another); an.type = "button"; an.id = "imp-another"; an.addEventListener("click", function(){ S = fresh(); drawDrop(); }); acts.appendChild(an);
    card.appendChild(acts); return;
  }
  // a PDF or a picture: kept as a reference, or (when the AI reading is on) read with AI
  if ((isPdfF || isPic) && !X.read){
    var q = mk("div", "imp-choice"); q.appendChild(mk("b", null, I.pdfWhat));
    if (!X.how) X.how = isPic && C.impAi ? "ai" : "reference";
    [["reference", I.pdfRef], ["ai", I.pdfAi]].forEach(function(o){
      if (o[0] === "ai" && !C.impAi) return; if (o[0] === "reference" && isPic) return;
      var l = mk("label", "imp-check"), rb = document.createElement("input"); rb.type = "radio"; rb.name = "imp-how"; rb.value = o[0]; rb.checked = X.how === o[0]; rb.disabled = S.busy;
      rb.addEventListener("change", function(){ X.how = o[0]; }); l.appendChild(rb); l.appendChild(document.createTextNode(o[1])); q.appendChild(l); });
    if (isPic) q.appendChild(mk("p", "note", I.imageNote));
    card.appendChild(q);
    if (isPic && !C.impAi){ card.appendChild(acts); return; }
  }
  if (X.read && !X.read.own && X.read.kind !== "pdf" && X.read.kind !== "image") mapScreen(card, X);
  var go = mk("button", "btn primary", X.read ? I.import : (isPdfF || isPic ? I.import : I.read)); go.type = "button"; go.id = "imp-go"; go.disabled = S.busy;
  if (X.read && X.read.refuse && !X.touched) go.disabled = true;
  acts.appendChild(go); card.appendChild(acts);
  if (X.failed) setErr(X.failed);
  go.addEventListener("click", function(){
    if (S.busy) return; setErr(""); X.failed = "";
    if (S.mode === "new"){ S.name = String(S.name || "").trim(); if (!S.name){ setErr(W.needName); return; } } else if (!S.existing){ setErr(W.needProject); return; }
    S.busy = true; go.disabled = true; go.textContent = X.read ? I.importing : I.reading;
    // an AI read is a takeoff job, which needs the website side of the project (as the AI takeoff does)
    var p = ensureJob((isPdfF || isPic) && X.how === "ai");
    p = p.then(function(){ return addPendingLine(X); });
    if (!X.up) p = p.then(function(){ setMsg(fill(I.up, {pct:0}));
      return step(I.failUpload, upload(f, function(v){ pct(v); setMsg(fill(I.up, {pct:Math.round(v * 100)})); }, typeOf(f), true)).then(function(a){ X.up = a; }); });
    if (!X.read) p = p.then(function(){ setMsg(I.reading); return step(I.failRead, impApi({action:"read", file:X.up.id})).then(function(j){ X.read = j; if (j.mapping) X.map = j.mapping; X.sheet = j.sheet; }); });
    p.then(function(){
      var j = X.read;
      // a spreadsheet that isn't ours: show the column check first (nothing imported yet)
      if (!j.own && j.kind !== "pdf" && j.kind !== "image" && !X.confirmed){ X.confirmed = true; S.busy = false; drawDrop(); return; }
      if (j.kind === "pdf" || j.kind === "image"){
        if (X.how === "ai") return step(I.failImport, impApi({action:"extract", project:targetRef(), file:X.up.id, name:baseName(f), category:X.cat === "~auto" ? "" : (X.cat || "")})).then(function(r){ r.queued = true; X.result = r; });
      }
      setMsg(I.importing);
      return step(I.failImport, impApi({action:"import", project:targetRef(), file:X.up.id, name:baseName(f), sheet:X.sheet, mapping:X.map,
        kind:j.kind === "pdf" ? "reference" : "auto", saveMap:!!X.remember, category:X.cat == null ? "~auto" : X.cat})).then(function(r){ X.result = r; });
    }).then(function(){ S.busy = false; drawDrop(); if (X.result) say(msgEl ? msgEl.textContent : ""); if (typeof load === "function") load(); })
      .catch(function(x){ S.busy = false; X.failed = (x && x.message) || W.err; drawDrop(); });
  });
}
// the column check: every field's column, the division, what the prices are, who they're from, remember; first 20 rows
function mapScreen(card, X){
  var j = X.read, m = X.map || {cols:{}}, box = mk("div", "imp-map"); box.id = "imp-map";
  box.appendChild(mk("h3", null, I.mapTitle)); box.appendChild(mk("p", "note", I.mapLead));
  if (j.remembered) box.appendChild(mk("p", "faint", fill(I.remembered, {label:j.remembered.label || "—"})));
  if (j.refuse) box.appendChild(mk("p", "bad", j.refuse));
  if (j.facts && (j.facts.quote_no || j.facts.quote_date || j.facts.expires)) box.appendChild(mk("p", "faint", fill(I.quote, {no:j.facts.quote_no || "—", date:j.facts.quote_date || "—", expires:j.facts.expires || "—"})));
  var g = mk("div", "imp-grid");
  function lab(text, el){ var l = mk("label", null, text); l.appendChild(el); g.appendChild(l); return el; }
  if ((j.sheets || []).length > 1){
    var ss = document.createElement("select"); ss.setAttribute("data-native", ""); ss.name = "sheet";
    j.sheets.forEach(function(s){ var o = mk("option", null, s.name); o.value = s.name; ss.appendChild(o); }); ss.value = X.sheet || "";
    ss.addEventListener("change", function(){ S.busy = true; impApi({action:"read", file:X.up.id, sheet:ss.value}).then(function(r){ X.read = r; X.map = r.mapping; X.sheet = r.sheet; S.busy = false; drawDrop(); })
      .catch(function(x){ S.busy = false; X.failed = x.message; drawDrop(); }); });
    lab(I.sheet, ss);
  }
  var hr = document.createElement("input"); hr.type = "number"; hr.min = "1"; hr.max = "40"; hr.name = "header_row"; hr.value = String(m.header_row || 1);
  hr.addEventListener("change", function(){ m.header_row = Math.max(1, Math.min(20000, parseInt(hr.value, 10) || 1)); X.touched = true; });
  lab(I.headerRow, hr);
  var names = j.header || [], width = Math.max(names.length, (j.rows || []).reduce(function(a, r){ return Math.max(a, r.cells.length); }, 0));
  (j.fields || []).forEach(function(fd){
    var s = document.createElement("select"); s.setAttribute("data-native", ""); s.name = "col-" + fd;
    var o0 = mk("option", null, I.none); o0.value = ""; s.appendChild(o0);
    for (var c = 1; c <= width; c++){ var o = mk("option", null, fill(I.col, {col:colName(c), name:names[c - 1] || ""})); o.value = String(c); s.appendChild(o); }
    s.value = m.cols && m.cols[fd] ? String(m.cols[fd]) : "";
    s.addEventListener("change", function(){ m.cols = m.cols || {}; if (s.value) m.cols[fd] = Number(s.value); else delete m.cols[fd]; X.touched = true; var go = document.getElementById("imp-go"); if (go) go.disabled = false; });
    lab(I["f." + fd] || fd, s);
  });
  var dv = document.createElement("input"); dv.name = "default_div"; dv.maxLength = 2; dv.inputMode = "numeric"; dv.value = m.default_div || "01";
  dv.addEventListener("change", function(){ if (/^[0-9]{2}$/.test(dv.value)) m.default_div = dv.value; }); lab(I.div, dv);
  var bs = document.createElement("select"); bs.setAttribute("data-native", ""); bs.name = "basis";
  ["material", "sub", "labor", "equipment", "allowance"].forEach(function(b){ var o = mk("option", null, I["b." + b]); o.value = b; bs.appendChild(o); }); bs.value = m.basis || "material";
  bs.addEventListener("change", function(){ m.basis = bs.value; }); lab(I.basis, bs);
  var vd = document.createElement("input"); vd.name = "vendor"; vd.maxLength = 120; vd.value = m.vendor || ""; vd.addEventListener("input", function(){ m.vendor = vd.value; }); lab(I.vendor, vd);
  var lb = document.createElement("input"); lb.name = "label"; lb.maxLength = 120; lb.value = m.label || ""; lb.addEventListener("input", function(){ m.label = lb.value; }); lab(I.label, lb);
  box.appendChild(g);
  var rl = mk("label", "imp-check"), rc = document.createElement("input"); rc.type = "checkbox"; rc.name = "remember"; if (X.remember == null) X.remember = !j.remembered; rc.checked = X.remember;
  rc.addEventListener("change", function(){ X.remember = rc.checked; }); rl.appendChild(rc); rl.appendChild(document.createTextNode(I.remember)); box.appendChild(rl);
  box.appendChild(mk("b", null, I.preview));
  var wrap = mk("div", "imp-wrap"), tb = document.createElement("table"), th = document.createElement("tr");
  th.appendChild(mk("th", null, I.row)); for (var c = 1; c <= Math.min(width, 30); c++) th.appendChild(mk("th", null, colName(c)));
  var thead = document.createElement("thead"); thead.appendChild(th); tb.appendChild(thead);
  var body = document.createElement("tbody");
  (j.rows || []).forEach(function(r){ var tr = document.createElement("tr"); if (r.r === m.header_row) tr.className = "hdr";
    tr.appendChild(mk("td", null, r.r)); for (var c = 0; c < Math.min(width, 30); c++){ var v = r.cells[c]; tr.appendChild(mk("td", null, v == null ? "" : v)); } body.appendChild(tr); });
  tb.appendChild(body); wrap.appendChild(tb); box.appendChild(wrap);
  X.map = m;
  card.appendChild(box);
}
// is the import there (0051 run)? Then the drop zone takes spreadsheets and PDFs get the choice
fetch("/api/estimator/import", {credentials:"same-origin", cache:"no-store"}).then(function(r){ return r.ok ? r.json() : {off:true}; })
  .then(function(j){ if (j && !j.off && C.manager){ C.imp = true; C.impAi = !!j.extract; drawDrop(); } }).catch(function(){});
`;
}
