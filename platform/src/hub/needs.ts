// Needs Your Call buttons (owner-approved 2026-12-10). Why items "never went away": answers only applied at 6:17 pm,
// Ignore was per dated key, fixing the record didn't close the item, one box held 2–3 questions, and typing saved
// nothing. Now every card has:
//   Done – I fixed it      closes it now, for everyone (status "done", resolution "done")
//   Update…                opens the linked record (links[]: save it and the item closes, resolution "updated") or one
//                          answer box per question (saving closes it, status "accepted", resolution "answered", answers[])
//   Ignore                 closes it and stores its topic (dismissKey) so a run never raises it again; an urgent item
//                          (rank 0 or a deadline) needs a typed reason
//   Snooze until…          tomorrow / next week / a date (status "snoozed", snoozeUntil): it comes back by itself
//   Ignore everything from this supplier/sender   owners and admins only: a rule in ops/needs-rules (0048: the
//                          database refuses everyone else) + closes every open item from that name
//   Yes, Do It (+ the item's own No)   kept for proposed changes; a delete ("Delete It") is for owners/admins only
// A "Resolved" toggle in the box lists the last 30 days (who, when, Reopen), and every close shows an Undo toast.
// Writes go through the page's db (the shim: /api/hub/write, version-checked), so other open pages see the change
// through the changes feed within seconds. Review items are money records (hub_is_money): field staff without the
// money switch, subs, clients and other companies can't read or write them (supabase/tests/needs.sql).
// The Needs Attention box (computed in the browser) leaves out the RULES §10 suppliers (checkFlag, Paperwork, overdue
// rows), suppliers and EAS count as waiver "not required", and Paperwork rows are only for paid subcontractors.
// Security (14-attacks check 11): the buttons, panels and lists are built with createElement/textContent; the page
// hooks below only pass record text through the page's own esc().
// Like attach.ts / notes.ts each hook names the exact text it expects once; the card hooks go in all together or not
// at all (then the page keeps its old Yes / Ignore buttons), the Needs Attention hooks one by one.
import { needsLib } from "@/lib/needs-rules";

type Fix = { name: string; find: string; replace: string };

// ---- Needs Attention: suppliers out (RULES §10, owner 2026-12-10) ----
const ATTN: Fix[] = [
  {
    name: "needs-sup-checkflag",
    find: 'function checkFlag(inv){\n  if (!((+inv.paidAmount || 0) > 0)) return "";',
    replace: 'const ubNL = (' + needsLib.toString() + ')();\nconst ubSup = inv => ubNL.isSupplier(inv);\nfunction checkFlag(inv){\n  if (!((+inv.paidAmount || 0) > 0) || ubSup(inv)) return "";',
  },
  {
    name: "needs-sup-waiver",
    find: '    waiver: has("waiver") || inv.waiver === "na"\n',
    replace: '    waiver: has("waiver") || inv.waiver === "na" || ubSup(inv) || ubNL.isEas(inv)\n',
  },
  {
    name: "needs-sup-overdue",
    find: '    if (st === "overdue") items.push({r:0, html:lrow(i.vendor,',
    replace: '    if (st === "overdue" && !ubSup(i)) items.push({r:0, html:lrow(i.vendor,',
  },
  {
    name: "needs-sup-paperwork",
    find: '    if (miss.length && st !== "overdue") items.push({r:2,',
    replace: '    if (miss.length && st !== "overdue" && !ubSup(i) && !ubNL.isEas(i) && (+i.paidAmount || 0) > 0) items.push({r:2,',
  },
  {
    name: "needs-sup-company-overdue",
    find: '      if (st === "overdue") att.push({p, rank:0,',
    replace: '      if (st === "overdue" && !ubSup(i)) att.push({p, rank:0,',
  },
];

const GRIP = '<button class="grip" type="button" aria-label="${LB("hub.m.drag")}" title="${LB("hub.m.drag")}"><svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="9" cy="6" r="1.6"/><circle cx="15" cy="6" r="1.6"/><circle cx="9" cy="12" r="1.6"/><circle cx="15" cy="12" r="1.6"/><circle cx="9" cy="18" r="1.6"/><circle cx="15" cy="18" r="1.6"/></svg></button>';
const OLD_ACT = '    <div class="rv-act"><input class="input rv-note" placeholder="${esc(r.notePrompt || LB("hub.m.rv.notePh"))}" value="${esc(r.answerNote || "")}">\n'
  + '      <button class="btn btn-sm btn-primary" type="button" data-rv-act="accepted">${esc(r.yesLabel || LB("hub.m.rv.yes"))}</button>\n'
  + '      <button class="btn btn-sm" type="button" data-rv-act="ignored">${esc(r.noLabel || LB("hub.m.rv.ignore"))}</button></div></div>`;';
const OLD_COMPANY = '  const rvBoxC = cbox("cb-rv", LB("hub.top.bell"), rvAll.length, rvAll.length ? `<div class="lrows">${rvAll.map(({p, r}) => `<div class="lrow" ${p ? `data-pick-rv="${esc(p.id)}"` : ""} style="cursor:pointer"><span class="av" style="--av:${r.rank === 0 ? "#ff7d7d" : r.rank <= 1 ? "#ffb35c" : "#6aa8ff"}">${esc(initials(p ? projName(p) : "UB"))}</span><div class="lrow-main"><div class="lrow-t">${esc(r.title || "")}</div><div class="lrow-s">${esc(p ? projName(p) : LB("hub.m.co.company"))} · ${esc(RV_KIND[r.kind] || tc(r.kind || LB("hub.m.rk.item")))}</div></div><div class="lrow-r num">${r.amount ? money0(r.amount) : ""}</div><div class="lrow-p"></div></div>`).join("")}</div>` : empty(LB("hub.m.co.nothingWaiting")));';

// ---- the cards (all or nothing) ----
const CARDS: Fix[] = [
  {
    // open = open, or snoozed until a day that has come; an "Ignore everything from …" rule hides the rest, and so does
    // a closed item's topic (dismissKey): a question someone already closed never shows again under a new key (the runs
    // must skip it — RUNBOOK §5.2; scripts/hub-health.mjs reports it if one slips through)
    name: "needs-open",
    find: 'const openRv = list => list.filter(r => !r.status || r.status === "open").sort(',
    replace: 'const rvLive = r => ubNL.isOpen(r, localISO()) && !(window.__ubNeeds && window.__ubNeeds.hidden(r));\n'
      + 'const ubClosedK = list => new Set(list.filter(r => r && r.status && r.status !== "open" && r.status !== "snoozed").map(r => ubNL.dismissKey(r)));\n'
      + 'const openRv = list => ((k) => list.filter(r => rvLive(r) && !k.has(ubNL.dismissKey(r))))(ubClosedK(list)).sort(',
  },
  {
    name: "needs-row-reg",
    find: 'function rvRow(r, path){\n',
    replace: 'function rvRow(r, path, where){\n  try { if (window.__ubNeeds) window.__ubNeeds.reg(path, r); } catch(e){}\n',
  },
  {
    name: "needs-row-where",
    find: '<span class="rv-t">${esc(r.title || "")}</span>',
    replace: '${where && where.n ? (where.pid ? `<button class="rv-where" type="button" data-pick-rv="${esc(where.pid)}">${esc(where.n)} ›</button>` : `<span class="rv-where">${esc(where.n)}</span>`) : ""}<span class="rv-t">${esc(r.title || "")}</span>',
  },
  { name: "needs-row-act", find: OLD_ACT, replace: '    <div class="rv-act" data-ubnd-act="1"></div></div>`;' },
  {
    // the box also shows when nothing is open but something was resolved lately (for the Resolved list)
    name: "needs-box",
    find: 'const rvBox = (list, pathOf) => list.length ? ',
    replace: 'const ubReg = e => { try { return window.__ubNeeds ? window.__ubNeeds.regAll(e) : 0; } catch(err){ return 0; } };\n'
      + 'const rvBox = (list, pathOf, all) => (ubReg((all || list).map(r => ({r, path:pathOf(r), where:null}))) + list.length) ? ',
  },
  {
    name: "needs-box-project",
    find: 'const rq = rvBox(openRv(reviewItems), r => "projects/" + pid + "/review/" + r.id);',
    replace: 'const rq = rvBox(openRv(reviewItems), r => "projects/" + pid + "/review/" + r.id, reviewItems);',
  },
  {
    // Company View: the same cards (company-level items had no buttons at all), each with its job's name
    name: "needs-box-company",
    find: OLD_COMPANY,
    replace: '  const rvBoxC = (() => { const all = [], where = p => p ? {n:projName(p), pid:p.id} : {n:LB("hub.m.co.company"), pid:""}, pathOf = (p, r) => p ? "projects/" + p.id + "/review/" + r.id : "review/" + r.id;\n'
      + '    P.forEach(p => ((company[p.id] || {}).review || []).forEach(r => all.push({r, path:pathOf(p, r), where:where(p)})));\n'
      + '    coReview.forEach(r => all.push({r, path:pathOf(null, r), where:where(null)}));\n'
      + '    const nRes = ubReg(all);\n'
      + '    return `<section class="panel box wide rvbox" id="cb-rv" data-key="cb-rv"><div class="panel-head">' + GRIP + '<h2>${LB("hub.top.bell")}</h2><span class="box-n">${rvAll.length}</span></div>${rvAll.length ? `<div class="rvs">${rvAll.map(({p, r}) => rvRow(r, pathOf(p, r), where(p))).join("")}</div>` : nRes ? `<div class="rvs"></div>` : empty(LB("hub.m.co.nothingWaiting"))}</section>`; })();',
  },
  {
    // the page's old Yes / Ignore handler stands down: src/hub/needs.ts handles every button on the card
    name: "needs-old-handler",
    find: '  const b = e.target.closest("[data-rv-act]"); if (!b) return;',
    replace: '  const b = window.__ubNeeds ? null : e.target.closest("[data-rv-act]"); if (!b) return;',
  },
  {
    // Update… opens the linked record (any job) with the page's own openers
    name: "needs-nav",
    find: 'function calOpen(kind, id, ppid){\n',
    replace: 'window.__ubNeedsNav = { calOpen: (k, i, pp) => calOpen(k, i, pp), openProject: id => openProject(id), setView: v => setView(v), get pid(){ return pid; }, has: (coll, id) => ({invoices, estimates, changeOrders, draws, closeout:closeoutItems, events, phases, punch, documents})[coll] ? (({invoices, estimates, changeOrders, draws, closeout:closeoutItems, events, phases, punch, documents})[coll] || []).some(x => x.id === id) : true };\nfunction calOpen(kind, id, ppid){\n',
  },
];

export function withNeeds(html: string) {
  const once = (h: string, f: Fix) => h.split(f.find).length - 1 === 1;
  if (CARDS.every((f) => once(html, f))) for (const f of CARDS) html = html.replace(f.find, () => f.replace);
  // the supplier filter needs ubNL / ubSup (defined by the first fix) before the others can go in
  if (once(html, ATTN[0])) {
    html = html.replace(ATTN[0].find, () => ATTN[0].replace);
    for (const f of ATTN.slice(1)) if (once(html, f)) html = html.replace(f.find, () => f.replace);
  } else if (html.includes("ubNL.isOpen(")) {
    // the cards use ubNL too: give them their own copy when checkFlag moved
    html = html.replace("const rvLive = r => ", () => "const ubNL = (" + needsLib.toString() + ")();\nconst rvLive = r => ");
  }
  return html;
}

export const NEEDS_STYLE = `<style>
.rv .rv-act.ubnd{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin-top:10px}
.rv .rv-act.ubnd .rv-note{flex:1 1 220px;min-width:0}
.rv .rv-act.ubnd .btn{min-height:34px}
.rv .rv-act.ubnd .ubnd-faint{font-size:12px;opacity:.7}
.ubnd-panel{flex-basis:100%;display:flex;flex-direction:column;gap:8px;margin-top:2px;padding:10px;border:1px solid rgba(255,255,255,.14);border-radius:12px;background:rgba(255,255,255,.04);transform-origin:top left}
@media (prefers-reduced-motion:no-preference){.ubnd-panel{animation:ubndIn var(--dur-pop,180ms) var(--ease-out,ease-out)}}
@keyframes ubndIn{from{opacity:0;transform:scale(.96)}to{opacity:1;transform:none}}
.ubnd-panel label{display:flex;flex-direction:column;gap:4px;font-size:12.5px}
.ubnd-panel textarea,.ubnd-panel input{width:100%;box-sizing:border-box}
.ubnd-panel textarea{min-height:58px;resize:vertical}
.ubnd-row{display:flex;flex-wrap:wrap;gap:6px;align-items:center}
.ubnd-help{font-size:12px;opacity:.72;margin:0}
.rv .rv-where{flex:none;margin-right:6px;padding:1px 8px;border-radius:999px;border:1px solid rgba(255,255,255,.22);background:rgba(255,255,255,.06);color:inherit;font:inherit;font-size:11.5px;font-weight:600;line-height:18px;white-space:nowrap;max-width:46%;overflow:hidden;text-overflow:ellipsis}
.rv button.rv-where{cursor:pointer}
.rvbox .ubnd-head{margin-left:auto;display:flex;align-items:center;gap:8px;min-width:0}
.rvbox .ubnd-head .faint{font-size:12px;overflow:hidden;text-overflow:ellipsis}
.rvbox .ubnd-rtog{flex:none}
.ubnd-res{margin-top:10px;padding-top:8px;border-top:1px solid rgba(255,255,255,.12)}
.ubnd-res h3{margin:0 0 6px;font-size:12px;letter-spacing:.06em;text-transform:uppercase;opacity:.75}
.ubnd-ri{display:flex;flex-wrap:wrap;align-items:center;gap:4px 10px;padding:7px 0;border-bottom:1px solid rgba(255,255,255,.07)}
.ubnd-ri .t{flex:1 1 220px;min-width:0;overflow-wrap:anywhere;font-size:13px}
.ubnd-ri .s{font-size:12px;opacity:.72}
.ubnd-empty{font-size:13px;opacity:.7;margin:4px 0}
#ubnd-toast{position:fixed;left:50%;bottom:calc(72px + env(safe-area-inset-bottom,0px));z-index:61;display:flex;align-items:center;gap:12px;max-width:calc(100% - 32px);padding:8px 8px 8px 16px;border-radius:999px;background:rgba(14,14,16,.94);color:#fff;font-size:13px;box-shadow:0 10px 30px rgba(0,0,0,.45);
  opacity:0;visibility:hidden;pointer-events:none;transform:translate(-50%,0) scale(.96);transform-origin:bottom center;transition:opacity var(--dur-out,120ms) ease,transform var(--dur-out,120ms) var(--ease-out,ease-out),visibility 0s linear var(--dur-out,120ms)}
#ubnd-toast.on{opacity:1;visibility:visible;pointer-events:auto;transform:translate(-50%,0) scale(1);transition:opacity var(--dur-pop,180ms) ease,transform var(--dur-pop,180ms) var(--ease-out,ease-out),visibility 0s}
#ubnd-toast span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0}
#ubnd-toast button{flex:none;min-height:32px;padding:0 14px;border-radius:999px;border:1px solid rgba(255,255,255,.3);background:rgba(255,255,255,.1);color:#fff;font:inherit;font-weight:650;cursor:pointer}
@media (prefers-reduced-motion:reduce){#ubnd-toast,#ubnd-toast.on{transition:opacity var(--dur-out,120ms) ease;transform:translate(-50%,0)}}
@media (max-width:640px){.rv .rv-act.ubnd .btn{flex:1 1 auto}.rvbox .ubnd-head .faint{display:none}}
</style>`;

export const NEEDS_SCRIPT = `(function(){
"use strict";
if (window.__ubNeedsOn) return; window.__ubNeedsOn = true;
var NL = (${needsLib.toString()})();
var CFG = window.__ubNeedsCfg || {};
var ADMIN = CFG.admin === true, ME = String(CFG.name || ""), UID = String(CFG.uid || "");
function W(k, v){ return window.UBL ? window.UBL("hub.needs." + k, v) : k; }
function LBx(k, v){ return window.UBL ? window.UBL(k, v) : k; }
function el(tag, cls, text){ var e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined && text !== null) e.textContent = String(text); return e; }
function btn(label, attrs, cls){ var b = el("button", "btn btn-sm" + (cls ? " " + cls : ""), label); b.type = "button"; Object.keys(attrs || {}).forEach(function(k){ b.setAttribute(k, attrs[k]); }); return b; }
function iso(d){ return d.getFullYear() + "-" + ("0" + (d.getMonth() + 1)).slice(-2) + "-" + ("0" + d.getDate()).slice(-2); }
function today(){ return iso(new Date()); }
function addDays(n){ var d = new Date(); d.setDate(d.getDate() + n); return iso(d); }
function fdate(s){ var m = /^(\\d{4})-(\\d{2})-(\\d{2})/.exec(String(s || "")); if (!m) return ""; try { return new Date(+m[1], +m[2] - 1, +m[3]).toLocaleDateString(window.UB_LOCALE || "en-US", {month:"short", day:"numeric"}); } catch(e){ return m[2] + "/" + m[3]; } }
function fwhen(s){ var d = new Date(String(s || "")); if (isNaN(d)) return ""; try { return d.toLocaleString(window.UB_LOCALE || "en-US", {month:"short", day:"numeric", hour:"numeric", minute:"2-digit"}); } catch(e){ return d.toISOString().slice(0, 16); } }
var REC = /^projects\\/[A-Za-z0-9_.~:@+-]{1,200}\\/(invoices|estimates|changeOrders|draws|closeout|events|phases|punch|documents)\\/[A-Za-z0-9_.~:@+-]{1,200}$/;
var KIND = {invoices:"inv", estimates:"est", changeOrders:"co", draws:"draw", closeout:"cl", events:"event", phases:"phase", punch:"punch"};
var TAB = {invoices:"invoices", estimates:"estimates", changeOrders:"changes", draws:"draws", closeout:"closeout", events:"calendar", phases:"schedule", punch:"punch", documents:"documents"};

var db = null, rules = [], REG = {}, CUR = [], showRes = false, open = {}, watching = {};
function getDb(){
  if (db) return Promise.resolve(db);
  if (!window.claude || !window.claude.use) return Promise.reject(new Error("no db"));
  return window.claude.use("db").then(function(d){ if (!db) { db = d; watchRules(); } return db; });
}
function rerender(){ try { if (window.__hubAPI) window.__hubAPI.render(); } catch(e){} }
function watchRules(){
  try { db.doc("ops/needs-rules").onSnapshot(function(s){ var d = s && s.exists ? (s.data() || {}) : {}; rules = Array.isArray(d.rules) ? d.rules.filter(function(x){ return x && typeof x.match === "string"; }) : []; rerender(); }, function(){}); } catch(e){}
}
getDb().catch(function(){});
// a new day while the page stays open: snoozed items come back
var day = today(); setInterval(function(){ if (today() !== day) { day = today(); rerender(); } }, 5 * 60e3);

function closedAt(r){ return String(r.resolvedAt || r.answeredAt || r.appliedAt || r.snoozedAt || ""); }
function resolvedRecent(r){
  if (!r || NL.isOpen(r, today())) return false;
  if (r.status === "snoozed") return true;
  var t = Date.parse(closedAt(r)); return !isNaN(t) && Date.now() - t < 30 * 864e5;
}
window.__ubNeeds = {
  reg: function(path, r){ if (typeof path === "string" && r) REG[path] = r; },
  regAll: function(entries){
    CUR = (entries || []).filter(function(e){ return e && e.r && typeof e.path === "string"; });
    CUR.forEach(function(e){ REG[e.path] = e.r; });
    return CUR.filter(function(e){ return resolvedRecent(e.r); }).length;
  },
  hidden: function(r){ return !!NL.hiddenBy(rules, r); },
};

// ---------- the buttons on each card ----------
function deleteLike(r){ var p = r.proposed || {}; return /^delete/i.test(String(r.yesLabel || "")) || p.op === "delete" || !!p.remove; }
function hasYes(r){ return !!(r.proposed || r.yesLabel || r.needsNote || r.syncPath); }
function urgent(r){ return String(r.rank) === "0" || r.kind === "deadline"; }
function linksOf(r){
  return (Array.isArray(r.links) ? r.links : []).map(function(x){ return typeof x === "string" ? {path:x, label:""} : x && typeof x === "object" ? {path:String(x.path || ""), label:String(x.label || "")} : null; })
    .filter(function(x){ return x && REC.test(x.path); }).slice(0, 6);
}
function questionsOf(r){
  if (Array.isArray(r.questions) && r.questions.length) return r.questions.map(String).filter(Boolean).slice(0, 6);
  var q = String(r.question || "").trim(); if (!q) return [""];
  var parts = q.match(/[^?]+\\?+|[^?]+$/g) || [q];
  parts = parts.map(function(x){ return x.trim(); }).filter(Boolean);
  return parts.length > 1 && parts.length <= 4 ? parts : [q];
}
function vendorGuess(r){ var v = NL.vendorOf(r); if (v) return v; var t = String(r.title || "").replace(/^rehearsal:\\s*/i, ""); var m = /^([A-Za-z][A-Za-z&'. -]{2,40}?)(?=\\s*(?:\\d|\\(|:|#|—|-\\s))/.exec(t); return m ? m[1].trim() : ""; }
function build(card, act){
  var path = card.getAttribute("data-rv"), r = REG[path];
  act.setAttribute("data-ubnd-done", "1"); act.classList.add("ubnd");
  if (!r) return;
  if (hasYes(r)) {
    if (deleteLike(r) && !ADMIN) act.appendChild(el("span", "ubnd-faint", W("deleteAdmin")));
    else {
      if (r.needsNote) { var n = el("input", "input rv-note"); n.placeholder = r.notePrompt || LBx("hub.m.rv.notePh"); n.value = r.answerNote || ""; act.appendChild(n); }
      act.appendChild(btn(r.yesLabel || LBx("hub.m.rv.yes"), {"data-rv-act": "accepted"}, "btn-primary"));
    }
  }
  if (r.noLabel) act.appendChild(btn(r.noLabel, {"data-rv-act": "ignored"}));
  act.appendChild(btn(W("done"), {"data-ubnd": "done"}, hasYes(r) ? "" : "btn-primary"));
  act.appendChild(btn(W("update"), {"data-ubnd": "update", "aria-expanded": "false"}));
  if (!r.noLabel) act.appendChild(btn(W("ignore"), {"data-ubnd": "ignore", "data-rv-act": "ignored"}));
  act.appendChild(btn(W("snooze"), {"data-ubnd": "snooze", "aria-expanded": "false"}));
  if (ADMIN && !r.syncPath) { var v = NL.vendorOf(r); act.appendChild(btn(v ? W("ruleBtn", {name: v}) : W("ruleBtnAny"), {"data-ubnd": "rule", "aria-expanded": "false"})); }
  if (open[path]) panel(card, open[path]);
}
function panelOf(card){ return card.querySelector(".ubnd-panel"); }
function panel(card, which){
  var path = card.getAttribute("data-rv"), r = REG[path], act = card.querySelector(".rv-act"); if (!r || !act) return;
  var old = panelOf(card); if (old) old.remove();
  card.querySelectorAll("[aria-expanded]").forEach(function(b){ b.setAttribute("aria-expanded", "false"); });
  if (!which) { delete open[path]; return; }
  open[path] = which;
  var t = card.querySelector('[data-ubnd="' + which + '"]'); if (t) t.setAttribute("aria-expanded", "true");
  var p = el("div", "ubnd-panel"); p.setAttribute("data-ubnd-panel", which);
  var row = el("div", "ubnd-row");
  if (which === "update") {
    var links = linksOf(r);
    if (links.length) {
      p.appendChild(el("p", "ubnd-help", W("linkHelp")));
      links.forEach(function(l, i){ row.appendChild(btn(W("linkOpen", {label: l.label || W("record")}), {"data-ubnd": "link", "data-i": String(i)})); });
      p.appendChild(row);
    } else {
      questionsOf(r).forEach(function(q, i){
        var lab = el("label"); if (q) lab.appendChild(el("span", "", q));
        var ta = el("textarea", "input ubnd-ans"); ta.setAttribute("data-i", String(i)); ta.placeholder = W("ansPh");
        try { ta.value = localStorage.getItem("ubnd:" + path + ":" + i) || ""; } catch(e){}
        ta.addEventListener("input", function(){ try { localStorage.setItem("ubnd:" + path + ":" + i, ta.value); } catch(e){} });
        lab.appendChild(ta); p.appendChild(lab);
      });
      p.appendChild(el("p", "ubnd-help", W("ansDraft")));
      row.appendChild(btn(W("ansSave"), {"data-ubnd": "answers"}, "btn-primary")); row.appendChild(btn(W("cancel"), {"data-ubnd": "close"}));
      p.appendChild(row);
    }
  } else if (which === "snooze") {
    row.appendChild(btn(W("tomorrow"), {"data-ubnd": "snz", "data-d": "1"}));
    row.appendChild(btn(W("nextWeek"), {"data-ubnd": "snz", "data-d": "7"}));
    var lab2 = el("label"); lab2.appendChild(el("span", "", W("pickDate")));
    var di = el("input", "input ubnd-date"); di.type = "date"; di.min = addDays(1); lab2.appendChild(di);
    p.appendChild(row); p.appendChild(lab2);
    var r2 = el("div", "ubnd-row"); r2.appendChild(btn(W("save"), {"data-ubnd": "snz-date"}, "btn-primary")); r2.appendChild(btn(W("cancel"), {"data-ubnd": "close"})); p.appendChild(r2);
  } else if (which === "ignore") {
    var lab3 = el("label"); lab3.appendChild(el("span", "", W("reasonLabel")));
    var ri = el("input", "input ubnd-reason"); ri.placeholder = W("reasonPh"); ri.maxLength = 300; lab3.appendChild(ri); p.appendChild(lab3);
    row.appendChild(btn(W("ignoreGo"), {"data-ubnd": "ignore-go"}, "btn-primary")); row.appendChild(btn(W("cancel"), {"data-ubnd": "close"})); p.appendChild(row);
  } else if (which === "rule") {
    var lab4 = el("label"); lab4.appendChild(el("span", "", W("ruleHelp")));
    var vi = el("input", "input ubnd-vendor"); vi.value = vendorGuess(r); vi.maxLength = 80; lab4.appendChild(vi); p.appendChild(lab4);
    row.appendChild(btn(W("ruleGo"), {"data-ubnd": "rule-go"}, "btn-primary")); row.appendChild(btn(W("cancel"), {"data-ubnd": "close"})); p.appendChild(row);
  }
  act.appendChild(p);
  var f = p.querySelector("textarea,input"); if (f && which !== "snooze") try { f.focus({preventScroll:true}); } catch(e){}
}

// ---------- saving ----------
function closeFields(r, extra){
  var now = new Date().toISOString(), o = {resolvedAt: now, resolvedBy: UID, resolvedByName: ME, dismissKey: NL.dismissKey(r)};
  Object.keys(extra || {}).forEach(function(k){ o[k] = extra[k]; });
  return o;
}
function undoOf(r, patch){ var u = {}; Object.keys(patch).forEach(function(k){ u[k] = r[k] === undefined ? null : r[k]; }); return u; }
function busy(card, on){ if (card) card.querySelectorAll("button,input,textarea").forEach(function(b){ b.disabled = on; }); }
function save(path, patch){ return getDb().then(function(d){ return d.doc(path).update(patch); }); }
function buzz(k){ if (window.__ubBuzz) window.__ubBuzz(k); }
function fail(card, err){ busy(card, false); buzz("bad"); toast(W("cantSave", {why: (err && err.message) || LBx("hub.m.tryAgain")}), null); }
// one or more items closed together, with Undo
function act(list, msg, card, after){
  busy(card, true); if (card) { buzz("done"); if (window.__ubLeave) window.__ubLeave(card); }
  var undo = list.map(function(x){ return {path: x.path, patch: undoOf(x.r, x.patch)}; });
  return Promise.all(list.map(function(x){ return save(x.path, x.patch); })).then(function(){
    list.forEach(function(x){ delete open[x.path]; });   // the page's own copy updates itself (the shim) and redraws
    toast(msg, function(){
      return Promise.all(undo.map(function(u){ return save(u.path, u.patch); })).then(function(){ return after && after.undo ? after.undo() : null; })
        .then(function(){ toast(W("undone"), null); }, function(err){ toast(W("cantSave", {why: (err && err.message) || ""}), null); });
    });
  }, function(err){ fail(card, err); });
}
function itemTitle(r){ var t = String(r.title || "").trim(); return t.length > 60 ? t.slice(0, 58) + "…" : t; }

document.addEventListener("click", function(e){
  var b = e.target.closest("[data-ubnd],[data-rv-act],[data-ubnd-x]"); if (!b) return;
  if (b.hasAttribute("data-ubnd-x")) { e.stopPropagation(); boxAction(b); return; }
  var card = b.closest(".rv[data-rv]"); if (!card) return;
  var path = card.getAttribute("data-rv"), r = REG[path]; if (!r) return;
  e.stopPropagation(); e.preventDefault();
  var what = b.getAttribute("data-ubnd") || (b.getAttribute("data-rv-act") === "accepted" ? "yes" : "no");
  if (b.getAttribute("data-ubnd") === "ignore") what = urgent(r) ? "ignore-ask" : "ignore";
  var now = new Date().toISOString();
  if (what === "yes" || what === "no") {
    var ni = card.querySelector(".rv-note"), note = ni ? ni.value.trim() : "";
    if (what === "yes" && r.needsNote && !note) { pageToast(LBx("hub.m.rv.noteFirst")); if (ni) ni.focus(); return; }
    if (what === "yes" && deleteLike(r) && !ADMIN) { pageToast(W("deleteAdmin")); return; }
    var pa = closeFields(r, {status: what === "yes" ? "accepted" : "ignored", answerNote: note, answeredAt: now, resolution: "answered"});
    act([{path: path, r: r, patch: pa}], what === "yes" ? LBx("hub.m.rv.gotIt") : W("closedT", {title: itemTitle(r)}), card); return;
  }
  if (what === "done") { act([{path: path, r: r, patch: closeFields(r, {status: "done", resolution: "done"})}], W("closedT", {title: itemTitle(r)}), card); return; }
  if (what === "ignore") { act([{path: path, r: r, patch: closeFields(r, {status: "ignored", resolution: "ignored", answeredAt: now})}], W("closedT", {title: itemTitle(r)}), card); return; }
  if (what === "ignore-ask") { panel(card, open[path] === "ignore" ? null : "ignore"); return; }
  if (what === "ignore-go") {
    var reason = (card.querySelector(".ubnd-reason") || {}).value || ""; reason = reason.trim();
    if (!reason) { pageToast(W("reasonFirst")); var rf = card.querySelector(".ubnd-reason"); if (rf) rf.focus(); return; }
    act([{path: path, r: r, patch: closeFields(r, {status: "ignored", resolution: "ignored", answeredAt: now, ignoreReason: reason.slice(0, 300)})}], W("closedT", {title: itemTitle(r)}), card); return;
  }
  if (what === "update" || what === "snooze" || what === "rule") { panel(card, open[path] === what ? null : what); return; }
  if (what === "close") { panel(card, null); delete open[path]; return; }
  if (what === "snz" || what === "snz-date") {
    var until = what === "snz" ? addDays(+b.getAttribute("data-d") || 1) : ((card.querySelector(".ubnd-date") || {}).value || "");
    if (!/^\\d{4}-\\d{2}-\\d{2}$/.test(until) || until <= today()) { pageToast(W("dateFirst")); return; }
    act([{path: path, r: r, patch: {status: "snoozed", snoozeUntil: until, snoozedAt: now, snoozedByName: ME, dismissKey: NL.dismissKey(r)}}], W("snoozedT", {date: fdate(until)}), card); return;
  }
  if (what === "answers") {
    var qs = questionsOf(r), ans = [], any = false;
    card.querySelectorAll(".ubnd-ans").forEach(function(t){ var i = +t.getAttribute("data-i") || 0, a = t.value.trim(); if (a) any = true; ans.push({q: qs[i] || "", a: a.slice(0, 2000)}); });
    if (!any) { pageToast(W("ansFirst")); return; }
    var joined = ans.filter(function(x){ return x.a; }).map(function(x){ return (x.q ? x.q + " " : "") + x.a; }).join("\\n");
    act([{path: path, r: r, patch: closeFields(r, {status: "accepted", resolution: "answered", answers: ans, answerNote: joined.slice(0, 4000), answeredAt: now})}], W("answeredT"), card)
      .then(function(){ qs.forEach(function(q, i){ try { localStorage.removeItem("ubnd:" + path + ":" + i); } catch(e){} }); });
    return;
  }
  if (what === "link") { var l = linksOf(r)[+b.getAttribute("data-i") || 0]; if (l) openLinked(path, r, l.path); return; }
  if (what === "rule-go") {
    if (!ADMIN) return;
    var name = ((card.querySelector(".ubnd-vendor") || {}).value || "").trim(), m = NL.norm(name);
    if (m.length < 3) { pageToast(W("ruleShort")); return; }
    var rule = {match: m, label: name.slice(0, 80), by: UID, byName: ME, at: now};
    var hits = Object.keys(REG).filter(function(p){ var x = REG[p]; return x && NL.isOpen(x, today()) && (p === path || NL.ruleHits(rule, x)); });
    var before = rules.slice();
    busy(card, true);
    getDb().then(function(d){ return d.doc("ops/needs-rules").set({rules: before.concat([rule]).slice(-300), updatedAt: now}, {merge: true}); }).then(function(){
      act(hits.map(function(p){ var x = REG[p]; return {path: p, r: x, patch: closeFields(x, {status: "ignored", resolution: "ignored", answeredAt: now, ignoreRule: m})}; }), W("ruleSaved", {name: name.slice(0, 40)}), card,
        {undo: function(){ return getDb().then(function(d){ return d.doc("ops/needs-rules").set({rules: before, updatedAt: new Date().toISOString()}, {merge: true}); }); }});
    }, function(err){ fail(card, err); });
    return;
  }
}, true);

// Update… on a linked record: open it with the page's own form; when it is saved the item closes (resolution "updated")
function openLinked(path, r, rec){
  var parts = rec.split("/"), pp = parts[1], coll = parts[2], id = parts[3], nav = window.__ubNeedsNav;
  if (!nav) { watch(path, r, rec); return; }
  // the form opens once the record's current copy is known (at most 1.5 s), so a quick save is never taken for it
  var started = false, start = function(){ if (started) return; started = true; open1(); };
  watch(path, r, rec, start); setTimeout(start, 1500);
  function open1(){
  var go = function(){ if (KIND[coll]) nav.calOpen(KIND[coll], id, pp); else nav.setView(TAB[coll] || "overview"); };
  if (nav.pid !== pp) {
    nav.openProject(pp); setTimeout(function(){ try { nav.setView(TAB[coll] || "overview"); } catch(e){} }, 100);
    var t0 = Date.now(), tick = function(){ if (nav.has(coll, id) || Date.now() - t0 > 6000) { if (KIND[coll]) go(); } else setTimeout(tick, 200); };
    setTimeout(tick, 300);
  } else go();
  }
}
function watch(path, r, rec, ready){
  if (watching[path]) { if (ready) ready(); return; }
  getDb().then(function(d){
    // saved = the record changed after its first copy came in, or it carries a save time after the click (the first
    // copy can arrive after a quick save on a slow page; the forms stamp updatedAt)
    var first = true, base = null, un = null, since = new Date(Date.now() - 2000).toISOString();
    un = d.doc(rec).onSnapshot(function(s){
      var v = s && s.exists ? s.data() : null, j = JSON.stringify(v), late = !!v && typeof v.updatedAt === "string" && v.updatedAt > since;
      if (first) { first = false; base = j; if (ready) ready(); if (!late) return; }
      else { if (j === base) return; base = j; }
      var cur = REG[path] || r;
      if (!NL.isOpen(cur, today())) return;
      try { if (typeof un === "function") un(); } catch(e){}
      delete watching[path];
      act([{path: path, r: cur, patch: closeFields(cur, {status: "done", resolution: "updated", resolvedRecord: rec})}], W("updatedT", {title: itemTitle(cur)}), null);
    }, function(){ delete watching[path]; if (ready) ready(); });
    watching[path] = un || true;
  }).catch(function(){ if (ready) ready(); });
}

// ---------- the box: hint, Resolved toggle, resolved list ----------
function boxUi(box){
  box.setAttribute("data-ubnd-box", "1");
  var head = box.querySelector(".panel-head"); if (!head) return;
  var hint = head.querySelector(".faint"); if (hint) hint.remove();
  var wrap = el("div", "ubnd-head"); wrap.appendChild(el("span", "faint", W("hint")));
  var res = CUR.filter(function(e){ return resolvedRecent(e.r); });
  var tog = btn(showRes ? W("resolvedHide") : W("resolved", {n: res.length}), {"data-ubnd-x": "res", "aria-expanded": String(showRes)}, "btn-ghost ubnd-rtog");
  wrap.appendChild(tog); head.appendChild(wrap);
  var rvs = box.querySelector(".rvs");
  if (rvs && !rvs.children.length) rvs.appendChild(el("p", "ubnd-empty", W("nothing")));
  if (!showRes) return;
  var sec = el("div", "ubnd-res"); sec.appendChild(el("h3", "", W("resolvedTitle")));
  if (!res.length) sec.appendChild(el("p", "ubnd-empty", W("resolvedNone")));
  res.sort(function(a, b){ return closedAt(b.r).localeCompare(closedAt(a.r)); }).slice(0, 100).forEach(function(e){
    var r = e.r, row = el("div", "ubnd-ri"); row.setAttribute("data-ubnd-rpath", e.path);
    var t = el("div", "t"); if (e.where && e.where.n) t.appendChild(el("span", "rv-where", e.where.n)); t.appendChild(document.createTextNode(String(r.title || r.question || "")));
    row.appendChild(t);
    var how = r.status === "snoozed" ? W("res.snoozed", {date: fdate(r.snoozeUntil)}) : W("res." + (r.status === "applied" ? "applied" : r.resolution || (r.status === "accepted" ? "accepted" : r.status === "ignored" ? "ignored" : "done")));
    var who = r.status === "snoozed" ? (r.snoozedByName || "") : r.status === "applied" && !r.resolvedByName ? W("theUpdate") : (r.resolvedByName || "");
    var when = fwhen(r.status === "snoozed" ? r.snoozedAt : r.appliedAt && r.status === "applied" ? r.appliedAt : closedAt(r));
    row.appendChild(el("span", "s", [how, who, when].filter(Boolean).join(" · ")));
    if (r.ignoreReason) row.appendChild(el("span", "s", W("reasonShown", {why: String(r.ignoreReason).slice(0, 120)})));
    row.appendChild(btn(W("reopen"), {"data-ubnd-x": "reopen", "data-path": e.path}));
    sec.appendChild(row);
  });
  box.appendChild(sec);
}
function boxAction(b){
  var x = b.getAttribute("data-ubnd-x");
  if (x === "res") { showRes = !showRes; rerender(); return; }
  if (x === "reopen") {
    var path = b.getAttribute("data-path"), r = REG[path]; if (!r) return;
    b.disabled = true;
    var patch = {status: "open", resolution: null, resolvedAt: null, snoozeUntil: null, reopenedAt: new Date().toISOString(), reopenedByName: ME};
    var undo = undoOf(r, patch);
    save(path, patch).then(function(){ toast(W("reopened"), function(){ return save(path, undo).then(function(){ toast(W("undone"), null); }); }); }, function(err){ b.disabled = false; toast(W("cantSave", {why: (err && err.message) || ""}), null); });
  }
}

// ---------- toasts ----------
function pageToast(t){ try { if (window.__hubAPI) { window.__hubAPI.toast(t); return; } } catch(e){} toast(t, null, true); }
var tt = null;
window.__ubToast = function(msg, undo){ toast(msg, undo, true); };   // the same bar for punch items (src/hub/keep.ts)
function toast(msg, undo, own){
  if (!undo && !own && window.__hubAPI) { pageToast(msg); return; }
  var t = document.getElementById("ubnd-toast");
  if (!t) { t = el("div"); t.id = "ubnd-toast"; t.setAttribute("role", "status"); t.setAttribute("aria-live", "polite"); document.body.appendChild(t); }
  while (t.firstChild) t.removeChild(t.firstChild);
  t.appendChild(el("span", "", msg));
  if (undo) { var u = btn(W("undo"), {"data-ubnd-undo": "1"}); u.className = ""; u.onclick = function(){ u.disabled = true; t.classList.remove("on"); undo(); }; t.appendChild(u); }
  t.classList.add("on"); clearTimeout(tt); tt = setTimeout(function(){ t.classList.remove("on"); }, undo ? 8000 : 3500);
}

// ---------- watch the page ----------
function sweep(){
  document.querySelectorAll(".rv[data-rv] .rv-act[data-ubnd-act]:not([data-ubnd-done])").forEach(function(a){ try { build(a.closest(".rv[data-rv]"), a); } catch(e){} });
  document.querySelectorAll(".rvbox:not([data-ubnd-box])").forEach(function(b){ try { boxUi(b); } catch(e){} });
}
var queued = false;
new MutationObserver(function(){ if (queued) return; queued = true; Promise.resolve().then(function(){ queued = false; sweep(); }); }).observe(document.body, {childList: true, subtree: true});
sweep();
})();`;
