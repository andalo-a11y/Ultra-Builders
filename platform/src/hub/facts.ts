// "Project facts" on the Hub (owner request 2026-12-10, "We need to make these subnotes way easier to read"; plan
// docs/plans/project-notes-cleanup.md, owner OK 2026-12-10 "I approve project note cleanup"; migration 0047).
//  - Overview: a "Project facts" card, collapsed until tapped (its summary line is the same one-liner the lists use,
//    src/hub/factline.ts). Inside, one labeled row per fact with its source:
//      everyone (staff): Address (street only) and lot, Owner / contact, Contract (type, signed date, source), Now,
//        open Permits, up to 5 Key dates, Needs input;
//      money people only: Fee %, Budget, Labor rates, Draw terms, Clauses to watch (pay-when-paid, completion
//        deadlines / default, late fees), and an "Older notes" fold with the old long text kept verbatim.
//    The money rows and Older notes come only from `factsMoney` / `notesArchive`, which the database gives to money
//    people only (0047 / hub_view); field staff's browser never receives them.
//  - Project header: the address shows the street part only, with no full text on hover; the Lender cell is short.
//  - Project Settings (owner / admin / office): the Address box takes the street address only (at most 120
//    characters; the database refuses longer, 0047), and a "Project facts" section edits every fact; money fields
//    only for money people. Personal email addresses are refused in the facts (they belong in team contacts).
// Added like the other Hub features: each hook names the exact text it expects once; if the page changed, the Hub loads
// without this feature (withFacts returns the page unchanged) rather than break.
// Security (docs/SECURITY-PRIVACY-PLAYBOOK.md, 14-attacks check 11): no HTML from strings — every part is built with
// createElement / textContent; a source link is made only for an https: URL checked with the browser's URL parser.
// Motion (docs/design/MOTION.md): the card opens instantly (opened tens of times a day: no animation); only a quick
// colour change on hover with a mouse, with the motion tokens.
import { FACT_LINE_JS } from "@/hub/factline";

const STYLE = `<style>
#ub-facts-slot:empty{display:none}
.ub-facts{padding:0;color:#fff;margin:0 0 14px}
.ub-facts>summary{list-style:none;display:flex;align-items:center;gap:12px;min-height:52px;padding:12px 16px;cursor:pointer;border-radius:inherit;
  transition:background-color var(--dur-press,120ms) var(--ease-out,cubic-bezier(0.23,1,0.32,1))}
.ub-facts>summary::-webkit-details-marker{display:none}
.ub-facts>summary:focus-visible{outline:2px solid rgba(255,255,255,.6);outline-offset:-2px}
@media (hover:hover) and (pointer:fine){.ub-facts>summary:hover{background:rgba(255,255,255,.06)}}
.ub-facts .ub-fh{font-weight:700;font-size:15px;flex:none}
.ub-facts .ub-fl{flex:1;min-width:0;font-size:13px;color:rgba(255,255,255,.75);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ub-facts .ub-fchev{flex:none;width:16px;height:16px;opacity:.7}
.ub-facts[open] .ub-fchev{transform:rotate(180deg)}
.ub-facts .ub-fbody{padding:4px 16px 16px;display:flex;flex-direction:column;gap:4px}
.ub-facts .ub-fsec{margin:12px 0 2px;font-size:11.5px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:rgba(255,255,255,.6)}
.ub-facts dl{margin:0;display:flex;flex-direction:column}
.ub-facts .ub-fr{display:grid;grid-template-columns:150px minmax(0,1fr);gap:4px 14px;padding:8px 0;border-top:1px solid rgba(255,255,255,.08)}
.ub-facts .ub-fr:first-child{border-top:0}
.ub-facts dt{font-size:12.5px;color:rgba(255,255,255,.7);font-weight:600}
.ub-facts dd{margin:0;display:flex;flex-direction:column;gap:4px;min-width:0}
.ub-facts .ub-fv{font-size:14px;line-height:1.45;overflow-wrap:anywhere}
.ub-facts .ub-fsrc{font-size:11.5px;color:rgba(255,255,255,.6);overflow-wrap:anywhere}
.ub-facts .ub-fsrc a{color:#9cc3ff;margin-left:6px}
.ub-facts .ub-fempty{font-size:13px;color:rgba(255,255,255,.72);margin:8px 0 0}
.ub-facts .ub-folder{margin-top:12px;border:1px solid rgba(255,255,255,.12);border-radius:10px;background:#141316}
.ub-facts .ub-folder>summary{cursor:pointer;padding:10px 12px;font-weight:600;font-size:13px}
.ub-facts .ub-folder pre{margin:0;padding:0 12px 12px;white-space:pre-wrap;overflow-wrap:anywhere;font:13px/1.5 "IBM Plex Sans",system-ui,sans-serif;color:rgba(255,255,255,.85)}
.ub-facts .ub-folder ul{margin:0 0 12px;padding:0 12px 0 30px;font-size:13px;color:rgba(255,255,255,.85)}
@media (max-width:640px){.ub-facts .ub-fr{grid-template-columns:1fr}.ub-facts>summary{flex-wrap:wrap}.ub-facts .ub-fl{flex-basis:100%;order:3}}
.ub-fe{display:flex;flex-direction:column;gap:12px;margin-top:6px;padding-top:14px;border-top:1px solid rgba(255,255,255,.12)}
.ub-fe h3{margin:0;font-size:15px}
.ub-fe .ub-fe-hint{font-size:12.5px;color:rgba(255,255,255,.72);margin:0}
.ub-fe .ub-fe-rows{display:flex;flex-direction:column;gap:8px}
.ub-fe .ub-fe-row{display:grid;grid-template-columns:repeat(3,minmax(0,1fr)) auto;gap:8px;align-items:end;padding:8px;border-radius:8px;background:rgba(255,255,255,.04)}
.ub-fe .ub-fe-row .field{min-width:0}
@media (max-width:640px){.ub-fe .ub-fe-row{grid-template-columns:1fr 1fr}}
.ub-fe textarea.input{min-height:64px}
</style>`;

// The browser part, placed inside the page's main script (part of the cached main file, no extra <script>).
const SCRIPT = `
/* ---------- Project facts (src/hub/facts.ts, 0047) ---------- */
(function(){
"use strict";
${FACT_LINE_JS}
var W = function(k, en, v){ var key = "hub.facts." + k, s = window.UBL ? window.UBL(key, v) : key; if (s === key || s == null) { s = en; if (v) s = String(s).replace(/\\{(\\w+)\\}/g, function(m, x){ return x in v ? String(v[x]) : m; }); } return String(s); };
var MONEY = function(){ return window.__ubMoney === true; };
var LOC = function(){ return window.UB_LOCALE || "en-US"; };
function chev(){ var NS = "http://www.w3.org/2000/svg", v = document.createElementNS(NS, "svg"), pa = document.createElementNS(NS, "path");
  v.setAttribute("viewBox", "0 0 24 24"); v.setAttribute("fill", "none"); v.setAttribute("stroke", "currentColor"); v.setAttribute("stroke-width", "2"); v.setAttribute("stroke-linecap", "round"); v.setAttribute("stroke-linejoin", "round");
  v.setAttribute("aria-hidden", "true"); v.setAttribute("class", "ub-fchev"); pa.setAttribute("d", "M6 9l6 6 6-6"); v.appendChild(pa); return v; }
var openBy = {};
function mk(tag, cls, text){ var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = String(text); return e; }
function str(v, n){ return typeof v === "string" || typeof v === "number" ? String(v).replace(/\\s+/g, " ").trim().slice(0, n || 400) : ""; }
function obj(v){ return v && typeof v === "object" && !Array.isArray(v) ? v : {}; }
function arr(v){ return Array.isArray(v) ? v : []; }
function fdate(s){ s = str(s, 40); var m = /^(\\d{4})-(\\d{2})-(\\d{2})/.exec(s); if (!m) return s;
  try { return new Date(+m[1], +m[2] - 1, +m[3]).toLocaleDateString(LOC(), {month:"short", day:"numeric", year:"numeric"}); } catch(e){ return s; } }
function httpsUrl(u){ try { var x = new URL(String(u || "")); return x.protocol === "https:" ? x.href : ""; } catch(e){ return ""; } }
function srcEl(o){ o = obj(o); var s = str(o.src, 200), l = httpsUrl(o.link); if (!s && !l) return null;
  var e = mk("span", "ub-fsrc", s ? W("source", "Source: {s}", {s:s}) : "");
  if (l){ var a = mk("a", null, W("open", "Open") + " ↗"); a.href = l; a.target = "_blank"; a.rel = "noopener noreferrer"; e.appendChild(a); }
  return e; }
function row(dl, label, value, src){ if (!value) return; var r = mk("div", "ub-fr"), dd = mk("dd"); r.appendChild(mk("dt", null, label));
  (Array.isArray(value) ? value : [value]).forEach(function(v){ if (v && v.nodeType) dd.appendChild(v); else if (v) dd.appendChild(mk("span", "ub-fv", v)); });
  var se = src ? srcEl(src) : null; if (se) dd.appendChild(se); r.appendChild(dd); dl.appendChild(r); }
function joinDot(a){ return a.filter(function(x){ return x; }).join(" · "); }

// ---------- the card ----------
function card(p, pid){
  var f = obj(p.facts), fm = MONEY() ? obj(p.factsMoney) : {}, na = MONEY() ? obj(p.notesArchive) : {};
  var d = mk("details", "panel ub-facts"); d.id = "ub-facts";
  if (openBy[pid]) d.open = true;
  d.addEventListener("toggle", function(){ openBy[pid] = d.open; });
  var s = mk("summary"); s.appendChild(mk("span", "ub-fh", W("title", "Project facts")));
  s.appendChild(mk("span", "ub-fl", ubFactLine(p, MONEY()) || W("none", "No facts yet")));
  s.appendChild(chev());
  d.appendChild(s);
  var body = mk("div", "ub-fbody"), dl = mk("dl");
  var addr = ubShortAddr(p.address);
  row(dl, W("address", "Address"), [addr, f.lot ? W("lot", "Lot: {lot}", {lot:str(f.lot, 200)}) : ""]);
  var ow = obj(f.owner);
  row(dl, W("owner", "Owner / contact"), [str(ow.name, 200), joinDot([str(ow.role, 120), ow.contact ? W("contact", "Contact: {c}", {c:str(ow.contact, 200)}) : ""])], ow);
  var c = obj(f.contract);
  row(dl, W("contract", "Contract"), [joinDot([str(c.type, 60), c.signed ? W("signed", "signed {date}", {date:fdate(c.signed)}) : ""]), str(c.note, 400)], c);
  row(dl, W("now", "Now"), str(f.status, 120));
  var permits = arr(f.permits).filter(function(x){ return x && typeof x === "object" && (x.no || x.kind); });
  if (permits.length) row(dl, W("permits", "Permits"), permits.map(function(x){ var w = mk("span", "ub-fv", joinDot([str(x.no, 60), str(x.agency, 80), str(x.kind, 80), str(x.status, 120), x.date ? fdate(x.date) : ""]));
    var e = srcEl(x); if (!e) return w; var box = mk("span"); box.appendChild(w); box.appendChild(mk("br")); box.appendChild(e); return box; }));
  var dates = arr(f.dates).filter(function(x){ return x && typeof x === "object" && (x.label || x.date); }).slice(0, 5);
  if (dates.length) row(dl, W("dates", "Key dates"), dates.map(function(x){ var w = mk("span", "ub-fv", joinDot([str(x.label, 120), x.date ? fdate(x.date) : "", str(x.note, 200)]));
    var e = srcEl(x); if (!e) return w; var box = mk("span"); box.appendChild(w); box.appendChild(mk("br")); box.appendChild(e); return box; }));
  var needs = arr(f.needs).concat(arr(fm.needs)).map(function(x){ return str(x, 300); }).filter(Boolean);
  if (needs.length) row(dl, W("needs", "Needs input"), needs);
  body.appendChild(dl);
  // money rows: only what the database gave this person (money people)
  var mdl = mk("dl"), fee = ubFeePct(fm);
  if (fee) row(mdl, W("fee", "Fee"), fee + "%", {src:fm.feeSrc, link:fm.feeLink});
  [["budget", "Budget"], ["rates", "Labor rates"], ["draws", "Draw terms"]].forEach(function(k){ var o = obj(fm[k[0]]); if (o.text) row(mdl, W(k[0], k[1]), str(o.text, 600), o); });
  var cl = arr(fm.clauses).filter(function(x){ return x && typeof x === "object" && x.text; });
  if (cl.length) row(mdl, W("clauses", "Clauses to watch"), cl.map(function(x){ var w = mk("span", "ub-fv", str(x.text, 600)); var e = srcEl(x); if (!e) return w; var box = mk("span"); box.appendChild(w); box.appendChild(mk("br")); box.appendChild(e); return box; }));
  if (mdl.childNodes.length){ body.appendChild(mk("div", "ub-fsec", W("moneyH", "Money (office only)"))); body.appendChild(mdl); }
  if (!dl.childNodes.length && !mdl.childNodes.length) body.appendChild(mk("p", "ub-fempty", W("empty", "No project facts yet. The office adds them in Project settings.")));
  if (na.text || arr(na.moved).length){
    var od = mk("details", "ub-folder"); od.appendChild(mk("summary", null, W("older", "Older notes")));
    if (na.savedAt) od.appendChild(mk("p", "ub-fsrc", W("olderFrom", "The project text as it was on {date}, kept unchanged.", {date:fdate(na.savedAt)}))).style.padding = "0 12px";
    if (na.text) od.appendChild(mk("pre", null, String(na.text).slice(0, 40000)));
    if (typeof na.lender === "string" && na.lender) od.appendChild(mk("pre", null, W("lenderWas", "Lender (old text): {t}", {t:na.lender.slice(0, 4000)})));
    var mv = arr(na.moved).map(function(x){ return str(typeof x === "string" ? x : obj(x).text, 1000); }).filter(Boolean);
    if (mv.length){ var ul = mk("ul"); mv.forEach(function(t){ ul.appendChild(mk("li", null, t)); }); od.appendChild(ul); }
    body.appendChild(od);
  }
  d.appendChild(body);
  return d;
}
window.__ubFacts = function(project, pid){
  var slot = document.getElementById("ub-facts-slot"); if (!slot) return;
  while (slot.firstChild) slot.removeChild(slot.firstChild);
  if (!project || !pid) return;
  slot.appendChild(card(project, pid));
};
window.__ubShortLender = function(s){ var x = str(s, 400).split(/ \\(|; |\\. | — | · /)[0].trim(); return x.length > 48 ? x.slice(0, 47).trim() + "…" : x; };

// ---------- Project settings: address + facts ----------
var EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]*[A-Za-z]|\\b[a-z0-9._%+-]{2,}@(?=[\\s,.;)]|$)/;
var ed = null;
function inp(label, val, opts){ opts = opts || {}; var l = mk("label", "field" + (opts.cls ? " " + opts.cls : "")), s = mk("span", null, label), i = document.createElement(opts.area ? "textarea" : "input");
  i.className = "input"; if (!opts.area) i.type = opts.type || "text"; if (opts.max) i.maxLength = opts.max; if (opts.ph) i.placeholder = opts.ph; if (opts.list) i.setAttribute("list", opts.list); if (opts.mode) i.inputMode = opts.mode;
  i.value = val == null ? "" : String(val); l.appendChild(s); l.appendChild(i); return {l:l, i:i}; }
function rowsBox(title, list, cols, max){
  var wrap = mk("div", "field span3"), rows = mk("div", "ub-fe-rows"), items = [];
  wrap.appendChild(mk("span", null, title)); wrap.appendChild(rows);
  function add(v){ if (items.length >= max) return; v = obj(v); var r = mk("div", "ub-fe-row"), it = {r:r, f:{}};
    cols.forEach(function(c){ var x = inp(c[1], c[2] === "date" ? str(v[c[0]], 10) : str(v[c[0]], 300), {type:c[2] === "date" ? "date" : "text", max:c[3] || 200}); it.f[c[0]] = x.i; r.appendChild(x.l); });
    var rm = mk("button", "btn btn-sm", "✕"); rm.type = "button"; rm.setAttribute("aria-label", W("remove", "Remove"));
    rm.addEventListener("click", function(){ rows.removeChild(r); items.splice(items.indexOf(it), 1); more.hidden = items.length >= max; });
    r.appendChild(rm); rows.appendChild(r); items.push(it); more.hidden = items.length >= max; }
  var more = mk("button", "btn btn-sm", W("addRow", "+ Add")); more.type = "button"; more.addEventListener("click", function(){ add({}); });
  wrap.appendChild(more); arr(list).slice(0, max).forEach(add);
  return {el:wrap, read:function(){ return items.map(function(it){ var o = {}; cols.forEach(function(c){ var v = it.f[c[0]].value.trim(); if (v) o[c[0]] = v; }); return o; }).filter(function(o){ return Object.keys(o).length; }); }};
}
function lines(v){ return String(v || "").split("\\n").map(function(x){ return x.trim(); }).filter(Boolean); }
window.__ubFactsEdit = function(project){
  var box = document.getElementById("ub-facts-edit"); ed = null; if (!box || !project) return;
  var f = obj(project.facts), fm = obj(project.factsMoney), ow = obj(f.owner), c = obj(f.contract), money = MONEY();
  var a = document.getElementById("s-addr"); if (a){ a.maxLength = Math.max(120, String(a.value || "").length); a.placeholder = W("addrPh", "Street, town, state ZIP");
    var h = mk("span", "ub-fe-hint", W("addrHint", "Street address only (at most 120 characters). Owner, contract and permits go in Project facts below."));
    h.style.fontSize = "12px"; h.style.color = "rgba(255,255,255,.7)"; a.parentNode.appendChild(h); }
  box.appendChild(mk("h3", null, W("title", "Project facts")));
  box.appendChild(mk("p", "ub-fe-hint", W("editHint", "One current value per box, each with its source (document + section). No personal email addresses. Older text stays in Older notes.")));
  var g = mk("div", "fgrid"), F = {};
  function put(k, x){ F[k] = x.i; x.i.setAttribute("data-fk", k); g.appendChild(x.l); }
  put("owner", inp(W("ownerName", "Owner"), ow.name, {max:160}));
  put("role", inp(W("ownerRole", "Owner role / company"), ow.role, {max:160}));
  put("contact", inp(W("ownerContact", "Day-to-day contact"), ow.contact, {max:200}));
  put("ownerSrc", inp(W("srcL", "Source"), ow.src, {max:200, cls:"span2", ph:W("srcPh", "e.g. GCA 2/20/2026 §1")}));
  put("lot", inp(W("lotL", "Lot"), f.lot, {max:200}));
  put("type", inp(W("ctype", "Contract type"), c.type, {max:40, list:"ub-fe-types", ph:"T&M"}));
  put("signed", inp(W("csigned", "Contract signed"), str(c.signed, 10), {type:"date"}));
  put("cSrc", inp(W("srcL", "Source"), c.src, {max:200}));
  put("cNote", inp(W("cnote", "Contract note"), c.note, {max:400, cls:"span3"}));
  put("status", inp(W("nowL", "Now (short, shows in lists)"), f.status, {max:40, cls:"span3", ph:W("nowPh", "e.g. Phase 4 Bathroom")}));
  var dlist = mk("datalist"); dlist.id = "ub-fe-types"; ["T&M", "Cost-plus", "Fixed price", "Own job"].forEach(function(t){ var o = mk("option"); o.value = t; dlist.appendChild(o); }); g.appendChild(dlist);
  var permits = rowsBox(W("permits", "Permits") + " — " + W("openOnly", "open permits only"), f.permits, [["no", W("pNo", "Number")], ["agency", W("pAgency", "Agency")], ["kind", W("pKind", "Type")], ["status", W("pStatus", "Status")], ["date", W("pDate", "Status date"), "date"], ["src", W("srcL", "Source")]], 20);
  var dates = rowsBox(W("dates", "Key dates") + " — " + W("max5", "at most 5"), f.dates, [["label", W("dLabel", "What")], ["date", W("dDate", "Date"), "date"], ["note", W("dNote", "Note")], ["src", W("srcL", "Source")]], 5);
  g.appendChild(permits.el); g.appendChild(dates.el);
  put("needs", inp(W("needs", "Needs input") + " — " + W("onePerLine", "one per line"), arr(f.needs).join("\\n"), {area:true, cls:"span3", max:3000}));
  box.appendChild(g);
  var M = null;
  if (money){
    box.appendChild(mk("div", "ub-fsec", W("moneyH", "Money (office only)")));
    var mg = mk("div", "fgrid"); M = {};
    function mput(k, x){ M[k] = x.i; mg.appendChild(x.l); }
    mput("fee", inp(W("feeL", "Fee %"), fm.feePct == null ? "" : fm.feePct, {mode:"decimal", max:8}));
    mput("feeSrc", inp(W("srcL", "Source"), fm.feeSrc, {max:200, cls:"span2"}));
    [["budget", "Budget"], ["rates", "Labor rates"], ["draws", "Draw terms"]].forEach(function(k){ var o = obj(fm[k[0]]);
      mput(k[0], inp(W(k[0], k[1]), o.text, {max:600, cls:"span2"})); mput(k[0] + "Src", inp(W("srcL", "Source"), o.src, {max:200})); });
    mput("clauses", inp(W("clauses", "Clauses to watch") + " — " + W("clauseLine", "one per line: text | source"), arr(fm.clauses).map(function(x){ x = obj(x); return str(x.text, 600) + (x.src ? " | " + str(x.src, 200) : ""); }).join("\\n"), {area:true, cls:"span3", max:4000}));
    mput("mneeds", inp(W("mneeds", "Needs input (money)") + " — " + W("onePerLine", "one per line"), arr(fm.needs).join("\\n"), {area:true, cls:"span3", max:3000}));
    box.appendChild(mg);
  }
  ed = {pid:project, F:F, M:M, permits:permits, dates:dates, addr0:String(project.address || "")};
};
function clean(o){ Object.keys(o).forEach(function(k){ var v = o[k]; if (v === "" || v == null || (Array.isArray(v) && !v.length) || (typeof v === "object" && !Array.isArray(v) && !Object.keys(v).length)) delete o[k]; }); return o; }
// What Settings adds to the project record; throws (the page shows "Can't save: …") when something must be fixed.
window.__ubFactsSave = function(project){
  var a = document.getElementById("s-addr"), addr = a ? a.value.trim() : "";
  if (ed && addr !== ed.addr0.trim() && addr.length > 120) throw new Error(W("errAddr", "The address is too long. Put the street address only (at most 120 characters)."));
  if (!ed || ed.pid !== project) return {};
  var F = ed.F, v = function(k){ return F[k].value.trim(); };
  var old = obj(project.facts), oldC = obj(old.contract), oldO = obj(old.owner);
  var facts = Object.assign({}, old, {
    owner: clean(Object.assign({}, oldO, {name:v("owner"), role:v("role"), contact:v("contact"), src:v("ownerSrc")})),
    lot: v("lot"),
    contract: clean(Object.assign({}, oldC, {type:v("type"), signed:v("signed"), src:v("cSrc"), note:v("cNote")})),
    status: v("status"),
    permits: ed.permits.read(), dates: ed.dates.read(), needs: lines(F.needs.value)
  });
  clean(facts);
  var out = {}, changed = JSON.stringify(facts) !== JSON.stringify(clean(Object.assign({}, old)));
  if (changed){ facts.updated = new Date().toISOString().slice(0, 10); out.facts = facts; }
  var noLink = function(k, val){ return k === "link" ? undefined : val; };   // stored source links (https) may name the mailbox
  var text = JSON.stringify(facts, noLink);
  if (ed.M){
    var M = ed.M, m = function(k){ return M[k].value.trim(); }, oldM = obj(project.factsMoney), fee = m("fee").replace(/[%\\s]/g, "");
    if (fee && (isNaN(+fee) || +fee < 0 || +fee > 100)) throw new Error(W("errFee", "Fee % must be a number between 0 and 100."));
    var fm = Object.assign({}, oldM, {feePct: fee === "" ? null : +fee, feeSrc: m("feeSrc"),
      budget: clean(Object.assign({}, obj(oldM.budget), {text:m("budget"), src:m("budgetSrc")})),
      rates: clean(Object.assign({}, obj(oldM.rates), {text:m("rates"), src:m("ratesSrc")})),
      draws: clean(Object.assign({}, obj(oldM.draws), {text:m("draws"), src:m("drawsSrc")})),
      clauses: lines(M.clauses.value).map(function(l){ var i = l.lastIndexOf(" | "); return clean(i > 0 ? {text:l.slice(0, i).trim(), src:l.slice(i + 3).trim()} : {text:l}); }),
      needs: lines(M.mneeds.value)});
    clean(fm);
    if (JSON.stringify(fm) !== JSON.stringify(clean(Object.assign({}, oldM)))) out.factsMoney = fm;
    text += JSON.stringify(fm, noLink);
  }
  if (EMAIL.test(text) && (out.facts || out.factsMoney)) throw new Error(W("errEmail", "Personal email addresses don't go in Project facts. Keep them in the team contacts."));
  if (EMAIL.test(addr) && addr !== ed.addr0.trim()) throw new Error(W("errEmail", "Personal email addresses don't go in Project facts. Keep them in the team contacts."));
  return out;
};
})();
`;

type Fix = { name: string; find: string; replace: string };
// the page's header (staff and guests): street address only, no full text on hover; short Lender cell
const HEADER_FIXES: Fix[] = [
  { name: "facts-header-title", find: '$("#tb-addr").title = project.address || "";', replace: '$("#tb-addr").title = shortAddr(project.address);' },
];
const SHORT_LENDER = '(window.__ubShortLender ? window.__ubShortLender(project.lender) : project.lender)';
export const FACTS_FIXES: Fix[] = [
  ...HEADER_FIXES,
  { name: "facts-header-lender", find: '$("#tb-lender").textContent = project.lender || "—";', replace: `$("#tb-lender").textContent = ${SHORT_LENDER} || "—";` },
  { name: "facts-overview-lender", find: "{lender:project.lender}", replace: `{lender:${SHORT_LENDER}}` },
  { name: "facts-overview-slot", find: '$("#v-overview").innerHTML = kpis + ', replace: '$("#v-overview").innerHTML = \'<div id="ub-facts-slot"></div>\' + kpis + ' },
  { name: "facts-overview-hook", find: 'applyOrder($("#v-overview .boxes"), pid);', replace: 'applyOrder($("#v-overview .boxes"), pid);\n  try { if (window.__ubFacts) window.__ubFacts(project, pid); } catch(e){}' },
  { name: "facts-settings-box", find: 'placeholder="0"></label>\n    </div></div>', replace: 'placeholder="0"></label>\n    </div><div id="ub-facts-edit" class="ub-fe"></div></div>' },
  {
    name: "facts-settings-init",
    find: '$("#m-x").onclick = cancelModal; $("#s-cancel").onclick = cancelModal;',
    replace: '$("#m-x").onclick = cancelModal; $("#s-cancel").onclick = cancelModal;\n  try { if (window.__ubFactsEdit) window.__ubFactsEdit(project); } catch(e){}',
  },
  {
    name: "facts-settings-save",
    find: 'address:$("#s-addr").value.trim(), type:',
    replace: 'address:$("#s-addr").value.trim(), ...(window.__ubFactsSave ? window.__ubFactsSave(project) : {}), type:',
  },
  { name: "facts-script", find: "/* ---------- settings ---------- */", replace: SCRIPT + "\n/* ---------- settings ---------- */" },
  { name: "facts-style", find: '<section id="v-overview" class="stack"></section>', replace: '<section id="v-overview" class="stack"></section>' + STYLE },  // after, not before: withToday anchors on "<main>\n    <section id=\"v-overview\
];

function apply(html: string, fixes: Fix[]): string {
  let out = html;
  for (const f of fixes) {
    if (out.split(f.find).length - 1 !== 1) return html;
    out = out.replace(f.find, () => f.replace);
  }
  return out;
}
// All fixes or none: if any text moved, the Hub loads exactly as before.
export const withFacts = (html: string): string => apply(html, FACTS_FIXES);
// Portals (guests): only the header fix (guests never receive facts; their address is shown as the street part).
export const withFactsHeader = (html: string): string => apply(html, HEADER_FIXES);
