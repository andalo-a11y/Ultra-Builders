// Closeout binder on the Project Hub's Closeout tab (owner OK 2026-12-17: "yes build it, suggest products from
// invoices, attach warranty PDFs"; plan docs/plans/closeout-binder.md; format 03-closeout/closeout-binder-format.md;
// rules in src/hub/closeout-core.ts, tested by scripts/closeout.test.mjs).
//  - Staff only (the guest page never gets it; the record path projects/<id>/binder is on no portal allow-list).
//  - Under the closeout checklist: the binder's four sections, each a list of records (projects/<id>/binder/<id>):
//      Team & contacts · Paint, stain & finishes by room · Materials, products & equipment · Warranties & manuals.
//    Tap a row to edit it; "Add" on each section. Product and warranty rows hold files (warranty PDFs, manuals,
//    registrations; uploaded as non-money files).
//  - Suggestions from this project's invoices (a product named with a model number; every company we were billed by):
//    "Add" makes it a confirmed row (it opens for checking first), "Not needed" stores it as dismissed so it doesn't come
//    back. People without the money switch don't load invoices, so they get no suggestions.
//  - "Print closeout": the binder PDF in the Peaks 546 layout (cover, contents, the four sections; gaps read "To be
//    confirmed"), made in the browser with pdf-lib (served from this site, hash-checked), with every warranty / manual
//    file appended at the back (PDF pages copied, pictures one per page). A file that can't be read (locked or broken
//    PDF, other types) is listed on an "Not attached" page instead of breaking the binder. Limits: 150 MB of files, 800
//    pages.
// Saves go through the page's own data layer (db → /api/hub/write → hub_write, version-checked). No HTML from strings:
// everything is built with createElement / textContent. Motion: colour changes only (docs/design/MOTION.md tokens).
import { BINDER_CORE_JS } from "@/hub/closeout-core";
import { PDF_LIB_URL, PDF_LIB_SRI } from "@/hub/drawdraft";

const STYLE = `<style>
#v-binder{color:#fff;margin-top:18px}
#v-binder .cb-sec{background:rgba(20,19,22,.96);border:1px solid rgba(255,255,255,.14);border-radius:12px;padding:14px 16px;margin-top:12px}
#v-binder .cb-sec>header{display:flex;flex-wrap:wrap;align-items:center;gap:8px 12px;margin-bottom:8px}
#v-binder .cb-sec h3{margin:0;font-size:16px}
#v-binder .cb-sec .cb-n{font-size:12.5px;color:rgba(255,255,255,.7)}
#v-binder .cb-sec header .btn{margin-left:auto}
#v-binder .cb-g{margin:12px 0 4px;font-size:13px;font-weight:700;color:rgba(255,255,255,.78)}
#v-binder .cb-empty{margin:4px 0;color:rgba(255,255,255,.7);font-size:13.5px}
#v-binder table{width:100%}
#v-binder tr[data-cb]{cursor:pointer}
#v-binder .cb-tbc{color:#ffc98a;font-style:italic}
#v-binder .cb-sug{border-color:rgba(255,215,122,.45)}
#v-binder .cb-sug li{display:flex;flex-wrap:wrap;align-items:center;gap:6px 10px;padding:8px 0;border-top:1px solid rgba(255,255,255,.1)}
#v-binder .cb-sug ul{list-style:none;margin:0;padding:0}
#v-binder .cb-sug .cb-what{flex:1 1 260px;min-width:0;overflow-wrap:anywhere}
#v-binder .cb-sug .cb-src{display:block;font-size:12.5px;color:rgba(255,255,255,.7)}
#v-binder .cb-chip{font-size:11.5px;padding:2px 8px;border-radius:999px;background:#2a2930;white-space:nowrap}
#v-binder .cb-prog{font-size:13px;color:rgba(255,255,255,.8)}
.cb-scrim{position:fixed;inset:0;z-index:2147482000;background:rgba(0,0,0,.55);display:flex;align-items:center;justify-content:center;padding:16px}
.cb-sheet{display:flex;flex-direction:column;width:100%;max-width:720px;max-height:92vh;border-radius:16px;background:#141316;color:#fff;border:1px solid rgba(255,255,255,.16)}
.cb-sheet>header{display:flex;align-items:center;gap:10px;padding:14px 16px;border-bottom:1px solid rgba(255,255,255,.12)}
.cb-sheet>header h2{margin:0;font-size:17px;flex:1;min-width:0;overflow-wrap:anywhere}
.cb-body{overflow:auto;padding:14px 16px;display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:12px}
.cb-body label{display:flex;flex-direction:column;gap:4px;font-size:12.5px;color:rgba(255,255,255,.8)}
.cb-body label.wide{grid-column:1/-1}
.cb-body input,.cb-body textarea,.cb-body select{font:inherit;font-size:15px;color:#fff;background:#1d1c21;border:1px solid rgba(255,255,255,.2);border-radius:8px;padding:8px 10px;min-height:40px}
.cb-body textarea{min-height:90px;resize:vertical}
.cb-body .cb-check{flex-direction:row;align-items:center;gap:8px;font-size:14px;color:#fff}
.cb-body .cb-check input{min-height:0;width:20px;height:20px}
.cb-files{grid-column:1/-1;display:flex;flex-direction:column;gap:6px}
.cb-files .cb-f{display:flex;align-items:center;gap:8px;font-size:13.5px;overflow-wrap:anywhere}
.cb-files .cb-f a{color:#9cc3ff;flex:1;min-width:0}
.cb-foot{display:flex;flex-wrap:wrap;gap:8px;padding:12px 16px;border-top:1px solid rgba(255,255,255,.12)}
.cb-foot .grow{flex:1}
.cb-err{grid-column:1/-1;color:#ffb3b3;font-size:13.5px}
@media (max-width:760px){.cb-scrim{padding:0;align-items:stretch}.cb-sheet{max-height:none;height:100%;border-radius:0}}
</style>`;

// the binder's on-screen words in Spanish too (src/lib/i18n "hub.cb.*"); the printed binder stays in English
const CB_WORDS: Record<string, string> = {"1. Project team & contacts": "sec1", "2. Paint, stain & finishes by room": "sec2", "3. Materials, products & equipment": "sec3", "4. Warranties & manuals": "sec4", "Add company": "addCompany", "Add finish": "addFinish", "Add product": "addProduct", "Add warranty / manual": "addWarranty", "Company / role": "cCompanyRole", "Scope": "cScope", "Contacts": "cContacts", "Surface": "cSurface", "Item": "cItem", "Brand / product": "cBrand", "Color": "cColor", "Sheen": "cSheen", "Supplier / installer": "cInstaller", "Location": "cLocation", "Manufacturer / model": "cModel", "Description": "cDescription", "Supplier": "cSupplier", "Serial": "cSerial", "In binder": "cInBinder", "Notes": "cNotes", "Files": "cFiles", "Group": "lGroup", "Company": "lCompany", "Role": "lRole", "Mailing address": "lAddress", "Contacts (one per line: Name | title | phone | email)": "lContacts", "Warranty contact": "lWarranty", "Room": "lRoom", "Paper copy is in the binder": "lInBinder", "Finish": "kFinish", "Product": "kProduct", "Warranty / manual": "kWarranty", "Closeout binder": "title", "Everything about this job in one place: who worked on it, finishes, products and warranties. Print closeout makes the binder PDF with the warranty files at the back.": "intro", "Making the binder…": "making", "Print closeout": "print", "Import rows": "import", "Loading…": "loading", "Read only: the office keeps the binder up to date.": "readOnly", "Suggested from invoices": "suggested", "Add": "add", "Not needed": "notNeeded", "Nothing here yet.": "empty", "To be confirmed": "tbc", "Close": "close", "Remove": "remove", "Cancel": "cancel", "Save": "save", "Add file": "addFile", "Yes": "yes", "Warranty / manual files (printed at the back of the binder)": "filesW", "Warranty, manual or spec files (printed at the back of the binder)": "filesP", "Uploads aren't available here.": "noUploads", "Add the company name.": "needCompany", "Add the room and the surface.": "needRoom", "Add the item.": "needItem", "Saved": "saved", "Removed": "removed", "Remove this row from the binder?": "confirmRemove", "That file is too big for a binder import.": "tooBig", "That file isn't a binder import (.json).": "notImport", "{n} to check": "toCheck", "{n} rows": "rows", "1 row": "row1", "Billed us": "billedUs", "Invoice {no} from {vendor}": "invoiceFrom", "Source: {what}": "fromInv", "Uploading {name}…": "uploading", "The upload didn't work: {e}": "uploadFail", "Didn't save: {e}": "saveFail", "Didn't remove: {e}": "removeFail", "Warranty: {w}": "warrantyC"};
const SCRIPT = String.raw`
/* ---------- Closeout binder (src/hub/closeout.ts) ---------- */
(function(){
"use strict";
%CORE%
var PDFURL = "%PDFURL%", PDFSRI = "%PDFSRI%";
var CB_W = %WORDS%;
function T(en, v){ var k = CB_W[en], s = k && window.UBL ? String(window.UBL("hub.cb." + k, v)) : "";
  if (!s || s === "hub.cb." + k){ s = en; if (v) Object.keys(v).forEach(function(x){ s = s.split("{" + x + "}").join(String(v[x])); }); }
  return s; }
var SEC = [
  {kind:"team", title:T("1. Project team & contacts"), add:T("Add company"), cols:[["company", T("Company / role")], ["scope", T("Scope")], ["contacts", T("Contacts")]], groupBy:"group"},
  {kind:"finish", title:T("2. Paint, stain & finishes by room"), add:T("Add finish"), cols:[["surface", T("Surface")], ["item", T("Item")], ["brand", T("Brand / product")], ["color", T("Color")], ["sheen", T("Sheen")], ["installer", T("Supplier / installer")]], groupBy:"room"},
  {kind:"product", title:T("3. Materials, products & equipment"), add:T("Add product"), cols:[["item", T("Item")], ["location", T("Location")], ["model", T("Manufacturer / model")], ["description", T("Description")], ["supplier", T("Supplier")], ["serial", T("Serial")]], groupBy:"group"},
  {kind:"warranty", title:T("4. Warranties & manuals"), add:T("Add warranty / manual"), cols:[["inBinder", T("In binder")], ["item", T("Item")], ["notes", T("Notes")], ["files", T("Files")]], groupBy:null}
];
var LABEL = {group:T("Group"), company:T("Company"), role:T("Role"), address:T("Mailing address"), scope:T("Scope"), contacts:T("Contacts (one per line: Name | title | phone | email)"),
  warranty:T("Warranty contact"), room:T("Room"), surface:T("Surface"), item:T("Item"), brand:T("Brand / product"), color:T("Color"), sheen:T("Sheen"), installer:T("Supplier / installer"),
  location:T("Location"), model:T("Manufacturer / model"), description:T("Description"), supplier:T("Supplier"), serial:T("Serial"), inBinder:T("Paper copy is in the binder"), notes:T("Notes")};
var WIDE = {scope:1, contacts:1, description:1, notes:1, address:1, warranty:1};
var KIND_EN = {team:T("Company"), finish:T("Finish"), product:T("Product"), warranty:T("Warranty / manual")};
var bs = {pid:null, rows:[], loaded:false, unsub:null, busy:false, prog:""};
function mk(tag, cls, text){ var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = String(text); return e; }
function clear(e){ while (e.firstChild) e.removeChild(e.firstChild); }
function say(m){ try { toast(m); } catch(e){} }
function nowIso(){ return new Date().toISOString(); }
function rid(){ var a = new Uint8Array(8); crypto.getRandomValues(a); return "cb_" + Array.prototype.map.call(a, function(b){ return ("0" + b.toString(16)).slice(-2); }).join(""); }
// the project is always passed in, pinned when the action starts: a save, import or print that is still running when
// someone switches projects keeps writing to (and naming) the project it started on (Codex R6-02)
function path(id, pid){ if (!pid) throw new Error("no project"); return "projects/" + pid + "/binder/" + id; }
function sec(){ return document.getElementById("v-binder"); }
function watch(p){
  if (bs.unsub){ try { bs.unsub(); } catch(e){} bs.unsub = null; }
  bs.pid = p; bs.rows = []; bs.loaded = false;
  if (!db || !p) return;
  try {
    bs.unsub = db.collection("projects/" + p + "/binder").onSnapshot(function(s){ if (bs.pid !== p) return;
      bs.rows = s.docs.map(function(x){ var d = Object.assign({}, x.data()); d.id = x.id; return d; }); bs.loaded = true; draw(); }, function(){ bs.loaded = true; draw(); });
  } catch(e){ bs.loaded = true; }
}
// a new row is written whole; a change to an existing row sends only the fields this person changed (base = the row as
// the form opened it), so someone else's edit to another field, or a file they added, is not overwritten
function save(row, id, base, pid){
  var t = CB.tidy(row); if (!t) return Promise.reject(new Error("not a binder row"));
  var n = nowIso();
  if (!base || !id){ t.updatedAt = n; t.createdAt = t.createdAt || n; return db.doc(path(id || rid(), pid)).set(t); }
  var b = CB.tidy(base) || {}, patch = {}, J = function(v){ return JSON.stringify(v === undefined ? null : v); };
  Object.keys(t).forEach(function(k){ if (k !== "createdAt" && k !== "files" && J(t[k]) !== J(b[k])) patch[k] = t[k]; });
  if (J(t.files) !== J(b.files)){
    // files: the latest list, minus the ones this person removed, plus the ones they added
    var now = ((bs.pid === pid && bs.rows.filter(function(r){ return r.id === id; })[0]) || base).files || [], had = {}, keep = {};
    (b.files || []).forEach(function(f){ had[f.url] = 1; }); t.files.forEach(function(f){ keep[f.url] = 1; });
    var out = now.filter(function(f){ return !had[f.url] || keep[f.url]; }), inn = {}; out.forEach(function(f){ inn[f.url] = 1; });
    t.files.forEach(function(f){ if (!had[f.url] && !inn[f.url]) out.push(f); });
    patch.files = (CB.tidy({kind:t.kind, files:out}) || {files:[]}).files;
  }
  if (!Object.keys(patch).length) return Promise.resolve(null);
  patch.updatedAt = n;
  return db.doc(path(id, pid)).update(patch);
}
// a suggestion's row id comes from what it suggests, so two people (or Not needed, then Add) never make two rows
function sid(key){ return "src_" + String(key).replace(/[^A-Za-z0-9_.~:@+-]/g, "_").slice(0, 190); }
function okUrl(u){ return /^\/_blob\/[0-9a-f]{32}$/.test(String(u || "")); }
function same(r){ var t = CB.tidy(r); if (!t) return ""; delete t.createdAt; delete t.updatedAt; delete t.order; return JSON.stringify(t); }
function importRows(file){
  var pid = bs.pid, rows0 = bs.rows.slice(); if (!pid) return;
  if (file.size > 2000000){ say(T("That file is too big for a binder import.")); return; }
  var rd = new FileReader();
  rd.onload = function(){
    var list; try { list = JSON.parse(String(rd.result || "")); } catch(e){ say(T("That file isn't a binder import (.json).")); return; }
    if (!Array.isArray(list)){ say(T("That file isn't a binder import (.json).")); return; }
    var have = {}; rows0.forEach(function(r){ have[same(r)] = 1; });
    var add = [], bad = 0, dup = 0;
    list.slice(0, 1000).forEach(function(r){ var k = same(r); if (!k){ bad++; return; } if (have[k]){ dup++; return; } have[k] = 1; add.push(r); });
    if (!add.length){ say("Nothing new to import" + (dup ? " (" + dup + " already in the binder)" : "") + (bad ? "; " + bad + " not binder rows" : "") + "."); return; }
    if (bs.pid !== pid) return;
    if (!confirm("Add " + add.length + " row" + (add.length === 1 ? "" : "s") + " to this project's binder?" + (dup ? " " + dup + " already there will be skipped." : "") + (bad ? " " + bad + " aren't binder rows and will be skipped." : ""))) return;
    bs.busy = true; bs.prog = "Importing 0 of " + add.length + "…"; draw();
    var done = 0, failed = 0, chain = Promise.resolve();
    add.forEach(function(r){ chain = chain.then(function(){ return save(r, null, null, pid).then(function(){ done++; }, function(){ failed++; }).then(function(){
      bs.prog = "Importing " + (done + failed) + " of " + add.length + "…"; var e = document.querySelector("#v-binder .cb-prog"); if (e) e.textContent = bs.prog; }); }); });
    chain.then(function(){ bs.busy = false; bs.prog = ""; draw(); say("Imported " + done + " row" + (done === 1 ? "" : "s") + (failed ? "; " + failed + " didn't save" : "") + "."); });
  };
  rd.readAsText(file);
}
function cellText(r, f, en){
  if (f === "company") return [r.company, r.role, r.address].filter(Boolean).join("\n");
  if (f === "contacts") return (r.contacts || []).map(function(c){ return [c.name + (c.title ? ", " + c.title : ""), c.phone, c.email].filter(Boolean).join("\n"); }).concat(r.warranty ? [en ? "Warranty: " + r.warranty : T("Warranty: {w}", {w:r.warranty})] : []).join("\n\n");
  if (f === "inBinder") return r.inBinder ? T("Yes") : "";
  if (f === "files") return (r.files || []).map(function(x){ return x.name; }).join("\n");
  return r[f] || "";
}
// ---------- the lists ----------
var CB_EDIT = window.__ubMoney === true;
function draw(){
  var s = sec(); if (!s || s.hidden) return;
  var y = window.scrollY; clear(s);
  var bar = mk("div", "toolbar"), g = mk("div", "grow");
  g.appendChild(mk("h2", null, T("Closeout binder")));
  g.appendChild(mk("span", "muted", T("Everything about this job in one place: who worked on it, finishes, products and warranties. Print closeout makes the binder PDF with the warranty files at the back.")));
  bar.appendChild(g);
  var pr = mk("button", "btn btn-primary", bs.busy ? T("Making the binder…") : T("Print closeout")); pr.type = "button"; pr.disabled = bs.busy || !bs.loaded; pr.setAttribute("data-cb-print", "");
  pr.addEventListener("click", printBinder);
  if (CB_EDIT){
    // Import rows: a .json list of binder rows (e.g. prepared from a finished job's papers); every row goes through the
    // same checks as a typed one (CB.tidy), and a row that is already in the binder is skipped, so importing twice adds nothing
    var imf = mk("input"); imf.type = "file"; imf.accept = "application/json,.json"; imf.hidden = true; imf.setAttribute("data-cb-import-file", "");
    var im = mk("button", "btn", T("Import rows")); im.type = "button"; im.setAttribute("data-cb-import", ""); im.disabled = bs.busy || !bs.loaded;
    im.addEventListener("click", function(){ imf.click(); });
    imf.addEventListener("change", function(){ var f = imf.files && imf.files[0]; if (f) importRows(f); imf.value = ""; });
    bar.appendChild(im); bar.appendChild(imf);
  }
  bar.appendChild(pr);
  s.appendChild(bar);
  if (bs.prog) s.appendChild(mk("p", "cb-prog", bs.prog));
  if (!bs.loaded){ s.appendChild(mk("p", "muted", T("Loading…"))); return; }
  // only people who handle money may change the binder (the database allows it to them only: private.hub_can_write);
  // field staff without money see it read-only (and print it)
  var sug = CB_EDIT ? CB.productSuggestions(invoices, bs.rows).concat(CB.teamSuggestions(invoices, bs.rows)) : [];
  if (!CB_EDIT) s.appendChild(mk("p", "muted", T("Read only: the office keeps the binder up to date.")));
  if (sug.length) s.appendChild(suggestBox(sug));
  SEC.forEach(function(d){ s.appendChild(section(d)); });
  window.scrollTo({top:y, behavior:"instant"});
}
function suggestBox(list){
  var box = mk("section", "cb-sec cb-sug"), h = mk("header");
  h.appendChild(mk("h3", null, T("Suggested from invoices"))); h.appendChild(mk("span", "cb-n", T("{n} to check", {n:list.length})));
  box.appendChild(h);
  var ul = mk("ul");
  list.slice(0, 40).forEach(function(x){
    var li = mk("li"); li.setAttribute("data-cb-sug", x.sourceKey);
    li.appendChild(mk("span", "cb-chip", KIND_EN[x.kind]));
    var w = mk("span", "cb-what", x.kind === "team" ? x.company : (x.item + (x.model ? " · " + x.model : "")));
    w.appendChild(mk("span", "cb-src", x.kind === "team" ? (T("Billed us") + (x.scope ? ": " + x.scope : "")) : T("Invoice {no} from {vendor}", {no:x.source.no ? "#" + x.source.no : "", vendor:x.source.vendor}).replace(/\s+/g, " ")));
    li.appendChild(w);
    var a = mk("button", "btn btn-sm", T("Add")); a.type = "button"; a.setAttribute("data-cb-accept", x.sourceKey);
    a.addEventListener("click", function(){ var r = Object.assign({}, x, {status:"confirmed"}); openForm(r, sid(x.sourceKey), true); });
    var n = mk("button", "btn btn-sm btn-ghost", T("Not needed")); n.type = "button"; n.setAttribute("data-cb-dismiss", x.sourceKey);
    n.addEventListener("click", function(){ n.disabled = true; save({kind:x.kind, status:"dismissed", sourceKey:x.sourceKey}, sid(x.sourceKey), null, bs.pid).catch(function(e){ n.disabled = false; say(T("Didn't save: {e}", {e:(e && e.message) || ""})); }); });
    li.appendChild(a); li.appendChild(n); ul.appendChild(li);
  });
  box.appendChild(ul);
  return box;
}
function section(d){
  var rows = bs.rows.filter(function(r){ return r.kind === d.kind && r.status !== "dismissed" && r.status !== "suggested"; });
  var box = mk("section", "cb-sec"), h = mk("header"); box.setAttribute("data-cb-sec", d.kind);
  h.appendChild(mk("h3", null, d.title)); h.appendChild(mk("span", "cb-n", rows.length ? (rows.length === 1 ? T("1 row") : T("{n} rows", {n:rows.length})) : ""));
  var add = mk("button", "btn btn-sm", d.add); add.type = "button"; add.setAttribute("data-cb-add", d.kind);
  add.addEventListener("click", function(){ openForm({kind:d.kind, status:"confirmed", group:d.kind === "team" ? "Other" : d.kind === "product" ? "Other" : ""}, null, true); });
  if (CB_EDIT) h.appendChild(add); box.appendChild(h);
  if (!rows.length){ box.appendChild(mk("p", "cb-empty", T("Nothing here yet."))); return box; }
  var m = CB.model(rows), groups = d.kind === "team" ? m.team : d.kind === "finish" ? m.finishes : d.kind === "product" ? m.products : [{name:"", rows:m.warranties}];
  groups.forEach(function(gp){
    if (gp.name) box.appendChild(mk("div", "cb-g", gp.name));
    var wrap = mk("div", "table-wrap"), tb = mk("table"), th = mk("thead"), tr = mk("tr");
    d.cols.forEach(function(c){ tr.appendChild(mk("th", null, c[1])); }); th.appendChild(tr); tb.appendChild(th);
    var body = mk("tbody");
    gp.rows.forEach(function(r){
      var row = mk("tr"); row.setAttribute("data-cb", r.id); row.tabIndex = 0;
      d.cols.forEach(function(c){ var v = cellText(r, c[0]), td = mk("td");
        if (!v && c[0] !== "inBinder" && c[0] !== "files" && c[0] !== "notes" && c[0] !== "serial") td.appendChild(mk("span", "cb-tbc", T("To be confirmed")));
        else v.split("\n").forEach(function(line, i){ if (i) td.appendChild(mk("br")); td.appendChild(document.createTextNode(line)); });
        row.appendChild(td); });
      if (CB_EDIT){ row.addEventListener("click", function(){ openForm(r, r.id, false); });
        row.addEventListener("keydown", function(e){ if (e.key === "Enter") openForm(r, r.id, false); }); }
      else row.removeAttribute("tabindex");
      body.appendChild(row);
    });
    tb.appendChild(body); wrap.appendChild(tb); box.appendChild(wrap);
  });
  return box;
}
// ---------- the form ----------
function openForm(r, id, isNew){
  var fpid = bs.pid;
  var w = JSON.parse(JSON.stringify(r)); w.files = w.files || [];
  var scrim = mk("div", "cb-scrim"), sh = mk("div", "cb-sheet"); sh.setAttribute("role", "dialog"); sh.setAttribute("aria-modal", "true");
  var head = mk("header"); head.appendChild(mk("h2", null, isNew ? T(({team:"Add company", finish:"Add finish", product:"Add product", warranty:"Add warranty / manual"})[w.kind]) : KIND_EN[w.kind]));
  var x = mk("button", "btn btn-ghost", "✕"); x.type = "button"; x.setAttribute("aria-label", T("Close")); head.appendChild(x); sh.appendChild(head);
  var body = mk("div", "cb-body"), inputs = {}, err = mk("p", "cb-err"); err.hidden = true;
  CB.FIELDS[w.kind].forEach(function(f){
    var lab = mk("label", WIDE[f] ? "wide" : (f === "inBinder" ? "cb-check" : null)), inp;
    if (f === "inBinder"){ inp = mk("input"); inp.type = "checkbox"; inp.checked = !!w.inBinder; lab.appendChild(inp); lab.appendChild(mk("span", null, LABEL[f])); }
    else {
      lab.appendChild(mk("span", null, LABEL[f]));
      if (f === "contacts" || WIDE[f]){ inp = mk("textarea"); inp.value = f === "contacts" ? CB.contactsText(w.contacts) : (w[f] || ""); }
      else if (f === "group"){ inp = mk("select"); (w.kind === "team" ? CB.TEAM_GROUPS : CB.PRODUCT_GROUPS).forEach(function(g){ var o = mk("option", null, g); o.value = g; inp.appendChild(o); }); inp.value = w.group || "Other"; }
      else { inp = mk("input"); inp.type = "text"; inp.value = w[f] || "";
        if (f === "room"){ var dl = mk("datalist"); dl.id = "cb-rooms"; uniq(bs.rows.map(function(z){ return z.room; })).forEach(function(v){ var o = mk("option"); o.value = v; dl.appendChild(o); }); lab.appendChild(dl); inp.setAttribute("list", "cb-rooms"); } }
      inp.maxLength = f === "contacts" ? 4000 : 600; lab.appendChild(inp);
    }
    inputs[f] = inp; body.appendChild(lab);
  });
  if (w.source && w.source.kind === "invoice") body.appendChild(mk("p", "cb-n wide", T("Source: {what}", {what:(w.source.no ? "#" + w.source.no + " · " : "") + w.source.vendor})));
  var filesBox = null;
  if (w.kind === "product" || w.kind === "warranty"){
    filesBox = mk("div", "cb-files"); body.appendChild(filesBox);
  }
  body.appendChild(err); sh.appendChild(body);
  var foot = mk("div", "cb-foot");
  var del = null;
  if (!isNew){ del = mk("button", "btn btn-ghost", T("Remove")); del.type = "button"; foot.appendChild(del); }
  foot.appendChild(mk("span", "grow"));
  var cancel = mk("button", "btn btn-ghost", T("Cancel")); cancel.type = "button";
  var ok = mk("button", "btn btn-primary", T("Save")); ok.type = "button"; ok.setAttribute("data-cb-save", "");
  foot.appendChild(cancel); foot.appendChild(ok); sh.appendChild(foot);
  scrim.appendChild(sh); document.body.appendChild(scrim);
  function shut(){ if (scrim.parentNode) scrim.parentNode.removeChild(scrim); document.removeEventListener("keydown", esc1); }
  function esc1(e){ if (e.key === "Escape") shut(); }
  document.addEventListener("keydown", esc1);
  x.addEventListener("click", shut); cancel.addEventListener("click", shut);
  scrim.addEventListener("click", function(e){ if (e.target === scrim) shut(); });
  function paintFiles(){
    if (!filesBox) return; clear(filesBox);
    filesBox.appendChild(mk("span", null, w.kind === "warranty" ? T("Warranty / manual files (printed at the back of the binder)") : T("Warranty, manual or spec files (printed at the back of the binder)")));
    w.files.forEach(function(f, i){
      if (!okUrl(f.url)) return;
      var row = mk("div", "cb-f"), a = mk("a", null, f.name || "file"); a.href = f.url; a.target = "_blank"; a.rel = "noopener"; row.appendChild(a);
      var rm = mk("button", "btn btn-sm btn-ghost", T("Remove")); rm.type = "button"; rm.addEventListener("click", function(){ w.files.splice(i, 1); paintFiles(); });
      row.appendChild(rm); filesBox.appendChild(row);
    });
    var fi = mk("input"); fi.type = "file"; fi.multiple = true; fi.accept = "application/pdf,image/jpeg,image/png"; fi.hidden = true; fi.setAttribute("data-cb-file", "");
    var up = mk("button", "btn btn-sm", T("Add file")); up.type = "button"; up.addEventListener("click", function(){ fi.click(); });
    var pg = mk("span", "cb-n");
    fi.addEventListener("change", function(){
      var list = Array.prototype.slice.call(fi.files || []).slice(0, 10); if (!list.length) return;
      if (!assets){ err.textContent = T("Uploads aren't available here."); err.hidden = false; return; }
      up.disabled = true; var chain = Promise.resolve();
      list.forEach(function(f){ chain = chain.then(function(){ pg.textContent = T("Uploading {name}…", {name:f.name});
        return assets.upload(f, {money:false}).then(function(res){ w.files.push({id:res.id, url:"/_blob/" + res.id, name:res.name || f.name, contentType:res.contentType || f.type, size:res.sizeBytes || f.size}); }); }); });
      chain.then(function(){ pg.textContent = ""; up.disabled = false; paintFiles(); }, function(e){ pg.textContent = ""; up.disabled = false; err.textContent = T("The upload didn't work: {e}", {e:(e && e.message) || ""}); err.hidden = false; });
    });
    filesBox.appendChild(up); filesBox.appendChild(fi); filesBox.appendChild(pg);
  }
  paintFiles();
  ok.addEventListener("click", function(){
    CB.FIELDS[w.kind].forEach(function(f){ var i = inputs[f]; if (f === "inBinder") w.inBinder = i.checked; else if (f === "contacts") w.contacts = CB.parseContacts(i.value); else w[f] = i.value; });
    var main = w.kind === "team" ? w.company : w.kind === "finish" ? (w.room && w.surface) : w.item;
    if (!String(main || "").trim()){ err.textContent = w.kind === "team" ? T("Add the company name.") : w.kind === "finish" ? T("Add the room and the surface.") : T("Add the item."); err.hidden = false; return; }
    ok.disabled = true;
    save(w, id, isNew ? null : r, fpid).then(function(){ shut(); say(T("Saved")); }, function(e){ ok.disabled = false; err.textContent = T("Didn't save: {e}", {e:(e && e.message) || ""}); err.hidden = false; });
  });
  if (del) del.addEventListener("click", function(){
    if (!confirm(T("Remove this row from the binder?"))) return;
    del.disabled = true;
    db.doc(path(id, fpid)).delete().then(function(){ shut(); say(T("Removed")); }, function(e){ del.disabled = false; err.textContent = T("Didn't remove: {e}", {e:(e && e.message) || ""}); err.hidden = false; });
  });
  setTimeout(function(){ var first = body.querySelector("input,textarea,select"); if (first) try { first.focus(); } catch(e){} }, 0);
}
function uniq(a){ var o = []; a.forEach(function(v){ v = String(v || "").trim(); if (v && o.indexOf(v) < 0) o.push(v); }); return o; }
// ---------- Print closeout (pdf-lib) ----------
var libP = null;
function pdfLib(){
  if (window.PDFLib) return Promise.resolve(window.PDFLib);
  if (libP) return libP;
  libP = new Promise(function(res, rej){
    var s = document.createElement("script"); s.src = PDFURL; s.integrity = PDFSRI; s.crossOrigin = "anonymous";
    s.onload = function(){ window.PDFLib ? res(window.PDFLib) : rej(new Error("the PDF tool didn't load")); };
    s.onerror = function(){ libP = null; rej(new Error("the PDF tool didn't load")); };
    document.head.appendChild(s);
  });
  return libP;
}
function latin(s){ return String(s == null ? "" : s).replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, "-").replace(/×/g, "x").replace(/→/g, "->").replace(/[\u007f-\u009f]/g, "").replace(/[^\u0000-ÿ]/g, "?"); }
function wrap(t, font, size, width){
  var out = [];
  latin(t).split("\n").forEach(function(par){
    var line = "";
    par.split(/\s+/).forEach(function(word){
      if (!word) return;
      while (font.widthOfTextAtSize(word, size) > width && word.length > 1){
        var k = word.length; while (k > 1 && font.widthOfTextAtSize(word.slice(0, k), size) > width) k--;
        if (line){ out.push(line); line = ""; }
        out.push(word.slice(0, k)); word = word.slice(k);
      }
      var test = line ? line + " " + word : word;
      if (font.widthOfTextAtSize(test, size) > width){ out.push(line); line = word; } else line = test;
    });
    out.push(line);
  });
  return out;
}
function buildDoc(L, m, project){
  return L.PDFDocument.create().then(function(doc){
    return Promise.all([doc.embedFont(L.StandardFonts.Helvetica), doc.embedFont(L.StandardFonts.HelveticaBold), doc.embedFont(L.StandardFonts.HelveticaOblique)]).then(function(f){
      var font = f[0], bold = f[1], ital = f[2], W = 612, Hh = 792, M = 50, page = null, y = 0;
      var grey = L.rgb(0.42, 0.42, 0.42), black = L.rgb(0.1, 0.1, 0.1), amber = L.rgb(0.7, 0.45, 0.05), fill = L.rgb(0.94, 0.94, 0.94), line = L.rgb(0.8, 0.8, 0.8);
      function np(){ page = doc.addPage([W, Hh]); y = Hh - M; }
      function need(h){ if (!page || y - h < M + 20) np(); }
      function text(t, x, size, fnt, color){ page.drawText(latin(t), {x:x, y:y, size:size, font:fnt || font, color:color || black}); }
      function h1(t){ need(40); y -= 6; text(t, M, 16, bold); y -= 8; page.drawLine({start:{x:M, y:y}, end:{x:W - M, y:y}, thickness:1.2, color:black}); y -= 18; }
      function h2(t){ need(34); text(t, M, 11.5, bold, L.rgb(0.25, 0.25, 0.25)); y -= 14; }
      function table(cols, rows){
        var tw = W - 2 * M, size = 8, lh = 10, pad = 4;
        var xs = [], acc = M; cols.forEach(function(c){ xs.push(acc); acc += c.w * tw; });
        function header(){ var hh = 0; var cells = cols.map(function(c){ var l = wrap(c.t, bold, size, c.w * tw - 2 * pad); hh = Math.max(hh, l.length * lh + 2 * pad); return l; });
          need(hh + lh * 2); page.drawRectangle({x:M, y:y - hh, width:tw, height:hh, color:fill, borderColor:line, borderWidth:0.6});
          cells.forEach(function(l, i){ l.forEach(function(s, k){ page.drawText(s, {x:xs[i] + pad, y:y - pad - (k + 1) * lh + 2, size:size, font:bold, color:black}); }); });
          y -= hh; }
        header();
        rows.forEach(function(r){
          var cells = r.map(function(v, i){ var tbc = v == null || String(v).trim() === ""; return {tbc:tbc && cols[i].gap, lines:wrap(tbc ? (cols[i].gap ? "To be confirmed" : "") : v, font, size, cols[i].w * tw - 2 * pad)}; });
          var rh = Math.max.apply(null, cells.map(function(c){ return c.lines.length; })) * lh + 2 * pad;
          if (y - rh < M + 20){ np(); header(); }
          page.drawRectangle({x:M, y:y - rh, width:tw, height:rh, borderColor:line, borderWidth:0.6});
          cells.forEach(function(c, i){ c.lines.forEach(function(s, k){ page.drawText(s, {x:xs[i] + pad, y:y - pad - (k + 1) * lh + 2, size:size, font:c.tbc ? ital : font, color:c.tbc ? amber : black}); }); });
          y -= rh;
        });
        y -= 12;
      }
      // cover
      np(); y = Hh - 230;
      text("Closeout Binder", M, 26, bold); y -= 30;
      text(project.name || "Project", M, 16, font); y -= 26;
      wrap(project.address || "", font, 10.5, W - 2 * M).forEach(function(s){ text(s, M, 10.5); y -= 14; }); y -= 8;
      text("Prepared by Ultra Builders LLC", M, 10.5); y -= 22;
      text("Compiled " + new Date().toLocaleDateString("en-US", {month:"long", year:"numeric"}), M, 10.5, font, grey); y -= 30;
      text("Contents", M, 12, bold); y -= 18;
      ["Project team & contacts", "Paint, stain & finishes by room", "Materials, products & equipment", "Warranties & manuals"].concat(m.files.length ? ["Attached warranties, manuals & documents"] : [])
        .forEach(function(t, i){ text((i + 1) + ". " + t, M + 18, 10.5); y -= 15; });
      // 1 team
      np(); h1("1. Project team & contacts");
      if (!m.team.length) { text("None recorded.", M, 10, ital, grey); y -= 16; }
      m.team.forEach(function(g){ h2(g.name); table([{t:"Company / role", w:0.3}, {t:"Scope", w:0.28}, {t:"Contacts", w:0.42}],
        g.rows.map(function(r){ return [[r.company, r.role, r.address].filter(Boolean).join("\n"), r.scope, cellText(r, "contacts", true)]; })); });
      // 2 finishes
      h1("2. Paint, stain & finishes by room");
      if (!m.finishes.length) { text("None recorded.", M, 10, ital, grey); y -= 16; }
      m.finishes.forEach(function(g){ h2(g.name); table([{t:"Surface", w:0.14}, {t:"Item", w:0.14}, {t:"Brand / product", w:0.24, gap:1}, {t:"Color", w:0.14, gap:1}, {t:"Sheen", w:0.1}, {t:"Supplier / installer", w:0.24}],
        g.rows.map(function(r){ return [r.surface, r.item, r.brand, r.color, r.sheen, r.installer]; })); });
      // 3 products
      h1("3. Materials, products & equipment");
      if (!m.products.length) { text("None recorded.", M, 10, ital, grey); y -= 16; }
      m.products.forEach(function(g){ h2(g.name); table([{t:"Item", w:0.15}, {t:"Location", w:0.12}, {t:"Manufacturer / model", w:0.2, gap:1}, {t:"Description", w:0.25}, {t:"Supplier", w:0.18}, {t:"Serial", w:0.1}],
        g.rows.map(function(r){ return [r.item, r.location, r.model, r.description, r.supplier, r.serial || "-"]; })); });
      // 4 warranties
      h1("4. Warranties & manuals");
      text("Paper copies are kept in this binder. Check each one off as it is added.", M, 9, font, grey); y -= 14;
      var wr = m.warranties.map(function(r){ return [r.inBinder ? "[x]" : "[ ]", r.item, [r.notes, (r.files || []).length ? "Attached at the back: " + r.files.map(function(x){ return x.name; }).join(", ") : ""].filter(Boolean).join("\n")]; });
      for (var i = 0; i < 6; i++) wr.push(["[ ]", "", ""]);
      table([{t:"In binder", w:0.1}, {t:"Item", w:0.5}, {t:"Notes", w:0.4}], wr);
      return {doc:doc, font:font, bold:bold};
    });
  });
}
function attach(L, d, files, onStep){
  var doc = d.doc, skipped = [], total = 0, LIMIT = 150 * 1048576, PAGES = 800;
  if (!files.length) return Promise.resolve(skipped);
  var div = doc.addPage([612, 792]);
  div.drawText("Attached warranties, manuals & documents", {x:50, y:700, size:16, font:d.bold});
  var yy = 676; files.slice(0, 40).forEach(function(x){ div.drawText(latin("- " + (x.row.item || x.row.company || "") + ": " + x.file.name).slice(0, 110), {x:60, y:yy, size:9, font:d.font}); yy -= 13; });
  var chain = Promise.resolve();
  files.forEach(function(x, n){
    chain = chain.then(function(){
      if (doc.getPageCount() >= PAGES || total >= LIMIT){ skipped.push(x.file.name + " (the binder is at its size limit)"); return; }
      onStep("Adding " + (n + 1) + " of " + files.length + ": " + x.file.name);
      return fetch(x.file.url, {credentials:"same-origin"}).then(function(r){ if (!r.ok) throw new Error("the file store answered " + r.status); return r.arrayBuffer(); }).then(function(b){
        total += b.byteLength; if (total > LIMIT) throw new Error("over the 150 MB limit");
        var u = new Uint8Array(b.slice(0, 8)), isPdf = u[0] === 0x25 && u[1] === 0x50 && u[2] === 0x44 && u[3] === 0x46, isJpg = u[0] === 0xff && u[1] === 0xd8, isPng = u[0] === 0x89 && u[1] === 0x50;
        if (isPdf) return L.PDFDocument.load(b, {updateMetadata:false}).then(function(src){
          var idx = src.getPageIndices().slice(0, Math.max(0, PAGES - doc.getPageCount()));
          return doc.copyPages(src, idx).then(function(ps){ ps.forEach(function(p){ doc.addPage(p); }); });
        });
        if (isJpg || isPng) return (isJpg ? doc.embedJpg(b) : doc.embedPng(b)).then(function(img){
          var p = doc.addPage([612, 792]), s = Math.min(512 / img.width, 692 / img.height, 1);
          p.drawImage(img, {x:(612 - img.width * s) / 2, y:(792 - img.height * s) / 2, width:img.width * s, height:img.height * s});
        });
        throw new Error("not a PDF or picture");
      }).catch(function(e){ skipped.push(x.file.name + " (" + (/encrypt/i.test(String(e && e.message)) ? "the PDF is locked" : ((e && e.message) || "can't be read")) + ")"); });
    });
  });
  return chain.then(function(){
    if (skipped.length){
      var p = doc.addPage([612, 792]), y = 700;
      p.drawText("Not attached (add a paper copy by hand)", {x:50, y:y, size:14, font:d.bold}); y -= 22;
      skipped.forEach(function(s){ if (y > 60){ p.drawText(latin("- " + s).slice(0, 110), {x:60, y:y, size:9, font:d.font}); y -= 13; } });
    }
    return skipped;
  });
}
function footers(L, d, project){
  var n = d.doc.getPageCount(), name = latin((project.name || "Project") + " Closeout Binder");
  d.doc.getPages().forEach(function(p, i){ var t = name + " - page " + (i + 1) + " of " + n, w = d.font.widthOfTextAtSize(t, 7.5), s = p.getSize();
    p.drawText(t, {x:(s.width - w) / 2, y:22, size:7.5, font:d.font, color:L.rgb(0.4, 0.4, 0.4)}); });
}
function printBinder(){
  if (bs.busy) return;
  bs.busy = true; bs.prog = "Making the binder…"; draw();
  // the project and its rows are taken now: switching projects while the PDF is made changes neither its pages nor its name
  var m = CB.model(bs.rows), L0, proj = {name:(project && project.name) || "", address:(project && project.address) || ""};
  pdfLib().then(function(L){ L0 = L; return buildDoc(L, m, proj); }).then(function(d){
    return attach(L0, d, m.files, function(t){ bs.prog = t; var e = document.querySelector("#v-binder .cb-prog"); if (e) e.textContent = t; }).then(function(sk){
      footers(L0, d, proj); return d.doc.save().then(function(bytes){ return {bytes:bytes, skipped:sk}; }); });
  }).then(function(r){
    var a = document.createElement("a"), url = URL.createObjectURL(new Blob([r.bytes], {type:"application/pdf"}));
    a.href = url; a.download = latin((proj.name || "Project") + " Closeout Binder " + new Date().toISOString().slice(0, 10)).replace(/[\\/:*?"<>|]+/g, "-") + ".pdf";
    document.body.appendChild(a); a.click(); setTimeout(function(){ URL.revokeObjectURL(url); a.remove(); }, 4000);
    bs.busy = false; bs.prog = r.skipped.length ? r.skipped.length + " file(s) couldn't be attached; they are listed on the last page." : ""; draw();
  }).catch(function(e){ bs.busy = false; bs.prog = "The binder wasn't made: " + ((e && e.message) || ""); draw(); });
}
// called by the page's render(): shown under the closeout checklist on a project's Closeout tab
window.__ubBinder = function(p, view){
  var s = sec(); if (!s) return;
  var on = view === "closeout" && p && p !== COMPANY;
  s.hidden = !on;
  if (!on) return;
  if (bs.pid !== p || (!bs.unsub && db)) watch(p);
  draw();
};
window.__ubBinderTest = {CB:CB, model:function(){ return CB.model(bs.rows); }};
})();
`
  .replace("%CORE%", () => BINDER_CORE_JS)
  .replace("%WORDS%", () => JSON.stringify(CB_WORDS).replace(/</g, "\\u003c"))
  .replace("%PDFURL%", PDF_LIB_URL)
  .replace("%PDFSRI%", PDF_LIB_SRI);

type Fix = { name: string; find: string; replace: string };
const RENDER = "function render(){\n  try { topSync(); } catch(e){}";
const CLOSEOUT_SEC = '<section id="v-closeout" class="stack" hidden></section>';
const SCRIPT_MARK = "/* ---------- change orders ---------- */";
export const BINDER_FIXES: Fix[] = [
  { name: "binder-section", find: CLOSEOUT_SEC, replace: `${CLOSEOUT_SEC}${STYLE}<section id="v-binder" class="stack" hidden></section>` },
  { name: "binder-render-hook", find: RENDER, replace: RENDER + "\n  try { if (window.__ubBinder) window.__ubBinder(pid, view); } catch(e){}" },
  { name: "binder-script", find: SCRIPT_MARK, replace: SCRIPT + "\n" + SCRIPT_MARK },
];
// All fixes or none: if any text moved, the Hub loads exactly as before (no binder).
export function withBinder(html: string): string {
  let out = html;
  for (const f of BINDER_FIXES) {
    if (out.split(f.find).length - 1 !== 1) return html;
    out = out.replace(f.find, () => f.replace);
  }
  return out;
}
