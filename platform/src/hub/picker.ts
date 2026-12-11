// Project picker for the Hub (owner request 2026-12-07): replaces the browser's own gray project menu with ours.
// The Hub's real <select id="proj-sel"> stays in the page and keeps doing the work (this only sets its value and
// fires "change", exactly like picking from it), so opening projects, Company View and Add a Project are unchanged.
// - Search box (type "fox" → 150 Fox Farm), name with the address underneath, your recent projects first,
//   Company View pinned at the top, "+ Add a project" as a button at the bottom.
// - Arrow keys / Enter / Esc; on a phone it opens as a sheet from the bottom.
// - Addresses come from /api/hub/read (the same project records the Hub already loads). Recent projects are kept
//   only in this browser (localStorage "ub-recent-projects", ids only).
// - Under each name: one short line (owner OK 2026-12-10, src/hub/factline.ts): "Owner: X · T&M · Permit Y" (fee % for
//   money people), or the street address until the project has facts; never the old long paragraph. Search still
//   matches the street address and that line.
// - Project status (0052, src/hub/status.ts, staff pages): Bidding / On hold are labeled after the name; Closed projects
//   are left out of the Hub's menu (except the one open now) and "Show closed (n)" at the bottom brings them back.
// Motion follows docs/design/MOTION.md: grows from 96% out of the button, 180 ms in / 120 ms out, ease-out; none
// with reduced motion. The values match the --dur-pop / --dur-out / --ease-out tokens in globals.css.
export const PICKER_STYLE = `<style>
#top-proj.ubp-has{display:none!important}
.ubp-btn{display:inline-flex;align-items:center;gap:8px;max-width:340px;height:var(--ubp-h,38px);padding:0 12px 0 12px;border-radius:999px;cursor:pointer;
 background:rgba(14,14,16,.95);color:#fff;border:1px solid rgba(255,255,255,.22);font:500 14px "IBM Plex Sans",system-ui,sans-serif;
 transition:background-color .15s ease,transform 120ms cubic-bezier(.23,1,.32,1)}
.ubp-btn:active{transform:scale(.97)}
.ubp-btn:focus-visible{outline:none;box-shadow:0 0 0 3px rgba(255,255,255,.3)}
@media (hover:hover) and (pointer:fine){.ubp-btn:hover{background:rgba(40,39,42,.92)}}
.ubp-btn svg{width:17px;height:17px;flex:none}
.ubp-btn .ubp-cur{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ubp-btn .ubp-chev{width:14px;height:14px;opacity:.7;transition:transform 180ms cubic-bezier(.23,1,.32,1)}
.ubp-btn[aria-expanded="true"] .ubp-chev{transform:rotate(180deg)}
.ubp-pop{position:fixed;z-index:200;width:380px;max-width:calc(100vw - 16px);max-height:min(560px,calc(100vh - 90px));display:flex;flex-direction:column;
 background:rgba(22,22,25,.94);-webkit-backdrop-filter:blur(22px) saturate(1.4);backdrop-filter:blur(22px) saturate(1.4);color:#f3f2f0;
 border:1px solid rgba(255,255,255,.14);border-radius:16px;box-shadow:0 24px 60px rgba(0,0,0,.45),0 2px 8px rgba(0,0,0,.3);
 font:14px "IBM Plex Sans",system-ui,sans-serif;transform-origin:var(--ubp-o,top left);
 opacity:0;transform:scale(.96);transition:opacity 120ms cubic-bezier(.23,1,.32,1),transform 120ms cubic-bezier(.23,1,.32,1);pointer-events:none}
.ubp-pop.on{opacity:1;transform:none;pointer-events:auto;transition-duration:180ms}
.ubp-pop[hidden]{display:none}
.ubp-search{display:flex;align-items:center;gap:8px;margin:10px 10px 6px;padding:0 12px;height:40px;border-radius:10px;background:rgba(255,255,255,.08);border:1px solid rgba(255,255,255,.1)}
.ubp-search svg{width:16px;height:16px;opacity:.6;flex:none}
.ubp-search input{flex:1;min-width:0;border:0;outline:0;background:transparent;color:inherit;font:inherit;font-size:15px}
.ubp-search input::placeholder{color:rgba(255,255,255,.45)}
.ubp-list{overflow:auto;padding:2px 6px 6px;overscroll-behavior:contain}
.ubp-h{padding:10px 10px 4px;font-size:11px;font-weight:600;letter-spacing:.06em;text-transform:uppercase;color:rgba(255,255,255,.5)}
.ubp-o{display:flex;align-items:center;gap:10px;width:100%;padding:8px 10px;border:0;border-radius:10px;background:transparent;color:inherit;font:inherit;text-align:left;cursor:pointer}
.ubp-o .ubp-t{display:flex;flex-direction:column;min-width:0;flex:1}
.ubp-o b{font-weight:500;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ubp-o small{font-size:12.5px;color:rgba(255,255,255,.55);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ubp-o .ubp-ic{flex:none;width:30px;height:30px;border-radius:8px;display:grid;place-items:center;background:rgba(255,255,255,.08);font-size:12px;font-weight:600;color:rgba(255,255,255,.8)}
.ubp-o .ubp-ic svg{width:16px;height:16px}
.ubp-o .ubp-ok{flex:none;width:16px;height:16px;opacity:0}
.ubp-o[aria-selected="true"] .ubp-ok{opacity:1}
.ubp-o.act{background:rgba(255,255,255,.1)}
.ubp-o mark{background:transparent;color:#fff;font-weight:700;text-decoration:underline;text-underline-offset:2px}
.ubp-none{padding:18px 12px;color:rgba(255,255,255,.55);text-align:center}
.ubp-foot{border-top:1px solid rgba(255,255,255,.1);padding:8px}
.ubp-add{display:flex;align-items:center;justify-content:center;gap:8px;width:100%;height:40px;border-radius:10px;border:1px dashed rgba(255,255,255,.28);background:transparent;color:#fff;font:600 14px "IBM Plex Sans",system-ui,sans-serif;cursor:pointer}
/* project status (0052, src/hub/status.ts): a label after a project that isn't Active, and "Show closed (n)" */
.ubp-o .ubp-st{display:inline-block;margin-left:6px;padding:0 7px;border-radius:999px;font-size:11px;font-weight:600;line-height:17px;vertical-align:1px;background:rgba(255,255,255,.1);color:rgba(255,255,255,.85);border:1px solid var(--ps,rgba(255,255,255,.2))}
.ubp-o .ubp-st.st-bidding{--ps:#6aa8ff}.ubp-o .ubp-st.st-on_hold{--ps:#ffc95c}.ubp-o .ubp-st.st-closed{--ps:#a9a6ad}
.ubp-closed{display:block;width:100%;margin-top:6px;padding:8px;border:0;border-radius:10px;background:transparent;color:#9cc3ff;font:600 13px "IBM Plex Sans",system-ui,sans-serif;cursor:pointer}
.ubp-closed:focus-visible{outline:2px solid rgba(255,255,255,.5);outline-offset:-2px}
@media (hover:hover) and (pointer:fine){.ubp-closed:hover{background:rgba(255,255,255,.07)}}
.ubp-add.act,.ubp-add:focus-visible{background:rgba(255,255,255,.1);outline:none}
@media (hover:hover) and (pointer:fine){.ubp-o:hover{background:rgba(255,255,255,.07)}.ubp-o.act:hover{background:rgba(255,255,255,.1)}.ubp-add:hover{background:rgba(255,255,255,.07)}}
.ubp-scrim{position:fixed;inset:0;z-index:199;background:rgba(0,0,0,.35);opacity:0;transition:opacity 120ms ease}
.ubp-scrim.on{opacity:1;transition-duration:180ms}
@media (max-width:640px){
 .ubp-btn{max-width:60vw}
 .ubp-pop{left:0!important;right:0;top:auto!important;bottom:0;width:auto;max-width:none;max-height:82vh;border-radius:18px 18px 0 0;padding-bottom:env(safe-area-inset-bottom,0px);
  transform:translateY(16px);transform-origin:bottom center}
 .ubp-o{padding:11px 10px}
}
@media (prefers-reduced-motion:reduce){.ubp-pop,.ubp-pop.on,.ubp-scrim,.ubp-btn,.ubp-btn .ubp-chev{transition:none}.ubp-pop{transform:none}}
@media print{.ubp-btn,.ubp-pop{display:none}}
</style>`;

import { FACT_LINE_JS } from "@/hub/factline";

export const PICKER_SCRIPT = `(function(){
"use strict";
var sel = document.getElementById("proj-sel"), wrap = document.getElementById("top-proj");
if (!sel || !wrap) return;
var esc = function(s){ return String(s == null ? "" : s).replace(/[&<>"']/g, function(c){ return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]; }); };
// fixed words in the person's language (window.UBL from src/hub/i18n.ts, keys "hub.pk.…"); project names stay as typed
var EN = {choose:"Choose a project", loading:"Loading projects…", searchPh:"Search projects or addresses", search:"Search projects", projects:"Projects", add:"+ Add a project", every:"Every project at once", recent:"Recent", allN:"All projects · {n}", none:"No project matches “{q}”", showClosed:"Show closed ({n})", hideClosed:"Hide closed projects"};
var L = function(k, v){ var key = "hub.pk." + k, s = window.UBL ? window.UBL(key, v) : key; if (s !== key) return s; s = EN[k]; if (v) s = s.replace(/\{(\w+)\}/g, function(m, x){ return x in v ? String(v[x]) : m; }); return s; };
var ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4.5" y="4.5" width="15" height="15" rx="3"/><path d="M8.5 9h7M8.5 12.5h7M8.5 16h4"/></svg>';
var GRID = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="4" width="7" height="7" rx="1.5"/><rect x="13" y="4" width="7" height="7" rx="1.5"/><rect x="4" y="13" width="7" height="7" rx="1.5"/><rect x="13" y="13" width="7" height="7" rx="1.5"/></svg>';
var CHECK = '<svg class="ubp-ok" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
var RK = "ub-recent-projects";
${FACT_LINE_JS}

// our button, in the same place as the Hub's
var btn = document.createElement("button");
btn.type = "button"; btn.className = "ubp-btn"; btn.id = "ubp-btn";
btn.setAttribute("aria-haspopup", "listbox"); btn.setAttribute("aria-expanded", "false"); btn.setAttribute("aria-label", L("choose"));
btn.innerHTML = ICON + '<span class="ubp-cur">' + esc(L("loading")) + '</span><svg class="ubp-chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>';
wrap.parentNode.insertBefore(btn, wrap.nextSibling);
wrap.classList.add("ubp-has");
var cs = getComputedStyle(wrap); if (cs && parseFloat(cs.height) > 20) btn.style.setProperty("--ubp-h", cs.height);

var pop = document.createElement("div");
pop.className = "ubp-pop"; pop.hidden = true; pop.id = "ubp-pop";
pop.innerHTML = '<label class="ubp-search"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="M16 16l4 4"/></svg>'
  + '<input type="search" id="ubp-q" placeholder="' + esc(L("searchPh")) + '" aria-label="' + esc(L("search")) + '" autocomplete="off" role="combobox" aria-expanded="true" aria-controls="ubp-list" aria-autocomplete="list"></label>'
  + '<div class="ubp-list" id="ubp-list" role="listbox" aria-label="' + esc(L("projects")) + '"></div><div class="ubp-foot"><button type="button" class="ubp-add" data-v="__add">' + esc(L("add")) + '</button><button type="button" class="ubp-closed" id="ubp-closed" hidden aria-pressed="false"></button></div>';
document.body.appendChild(pop);
var scrim = document.createElement("div"); scrim.className = "ubp-scrim"; scrim.hidden = true; document.body.appendChild(scrim);
var q = pop.querySelector("#ubp-q"), list = pop.querySelector("#ubp-list"), addBtn = pop.querySelector(".ubp-add"), closedBtn = pop.querySelector("#ubp-closed");
// project status (0052): the page's window.__ubPS (staff pages only; guests never have it)
var ST = {bidding:"Bidding", on_hold:"On hold", closed:"Closed"};
function stWord(st){ var k = "hub.ps." + st, w = window.UBL ? window.UBL(k) : k; return w !== k ? w : (ST[st] || st); }

var info = {};   // id -> {address (street part), line (the one-liner)}
var infoLoaded = false;
function loadInfo(){
  if (infoLoaded) return; infoLoaded = true;
  fetch("/api/hub/read?parent=projects", {credentials:"same-origin"}).then(function(r){ return r.ok ? r.json() : []; }).then(function(rows){
    (Array.isArray(rows) ? rows : []).forEach(function(r){ var d = r && r.data || {}; info[r.id] = {address: ubShortAddr(typeof d.address === "string" ? d.address : ""), line: ubFactLine(d, window.__ubMoney === true)}; });
    if (!pop.hidden) paint();
  }).catch(function(){});
}
function recent(){ try { var a = JSON.parse(localStorage.getItem(RK) || "[]"); return Array.isArray(a) ? a.filter(function(x){ return typeof x === "string"; }).slice(0, 3) : []; } catch(e){ return []; } }
function remember(v){ try { var a = recent().filter(function(x){ return x !== v; }); a.unshift(v); localStorage.setItem(RK, JSON.stringify(a.slice(0, 3))); } catch(e){} }

// the Hub's own options: projects, then "__company"-style Company View, then Add
function opts(){
  var all = Array.prototype.map.call(sel.options, function(o){ return {v:o.value, t:o.textContent, st:o.getAttribute("data-st") || ""}; });
  var add = all.filter(function(o){ return /^\\+ ?Add/.test(o.t); })[0];
  var company = all.filter(function(o){ return /Company View/.test(o.t); })[0];
  var projects = all.filter(function(o){ return o !== add && o !== company && o.v && !/^Loading/.test(o.t); });
  return {projects:projects, company:company, add:add};
}
function syncBtn(){
  var o = sel.options[sel.selectedIndex];
  var t = o ? o.textContent : "";
  if (/^\\+ ?Add/.test(t)) return;
  btn.querySelector(".ubp-cur").textContent = t || L("choose");
}
function initials(t){ var m = String(t).match(/^\\s*([0-9]+)/); if (m) return m[1].slice(0, 3); var w = String(t).split(/[^A-Za-z0-9]+/).filter(Boolean); return ((w[0] || "?")[0] + ((w[1] || "")[0] || "")).toUpperCase(); }
function hi(text, term){
  if (!term) return esc(text);
  var i = text.toLowerCase().indexOf(term); if (i < 0) return esc(text);
  return esc(text.slice(0, i)) + "<mark>" + esc(text.slice(i, i + term.length)) + "</mark>" + esc(text.slice(i + term.length));
}
var rows = [], act = 0;
function row(o, kind, term){
  var addr = (info[o.v] || {}).line || "";
  var cur = sel.value === o.v;
  return '<button type="button" class="ubp-o" role="option" id="ubp-' + rows.length + '" data-v="' + esc(o.v) + '" aria-selected="' + cur + '" tabindex="-1">'
    + '<span class="ubp-ic">' + (kind === "company" ? GRID : esc(initials(o.t))) + '</span>'
    + '<span class="ubp-t"><b>' + hi(o.t, term) + (o.st && ST[o.st] ? '<span class="ubp-st st-' + esc(o.st) + '">' + esc(stWord(o.st)) + '</span>' : '') + '</b>' + (kind === "company" ? '<small>' + esc(L("every")) + '</small>' : addr && addr !== o.t ? '<small>' + hi(addr, term) + '</small>' : '') + '</span>' + CHECK + '</button>';
}
function paint(){
  var O = opts(), term = q.value.trim().toLowerCase(), h = "";
  rows = [];
  var match = function(o){ var i = info[o.v] || {}; return !term || o.t.toLowerCase().indexOf(term) >= 0 || (i.address || "").toLowerCase().indexOf(term) >= 0 || (i.line || "").toLowerCase().indexOf(term) >= 0; };
  var push = function(o, kind){ h += row(o, kind, term); rows.push(o.v); };
  if (!term && O.company) push(O.company, "company");
  var found = O.projects.filter(match);
  if (!term && O.projects.length > 6) {
    var rec = recent().map(function(v){ return O.projects.filter(function(o){ return o.v === v; })[0]; }).filter(Boolean);
    if (rec.length) { h += '<div class="ubp-h" role="presentation">' + esc(L("recent")) + '</div>'; rec.forEach(function(o){ push(o); }); }
    h += '<div class="ubp-h" role="presentation">' + esc(L("allN", {n:O.projects.length})) + '</div>';
  } else if (!term) h += '<div class="ubp-h" role="presentation">' + esc(L("projects")) + '</div>';
  found.forEach(function(o){ push(o); });
  if (term && O.company && match(O.company)) push(O.company, "company");
  if (!rows.length) h += '<div class="ubp-none">' + esc(L("none", {q:q.value.trim()})) + '</div>';
  list.innerHTML = h;
  addBtn.hidden = !O.add;
  var PS = window.__ubPS, nClosed = PS ? PS.closedN() : 0;
  closedBtn.hidden = !PS || (!nClosed && !PS.showClosed);
  if (PS){ closedBtn.textContent = PS.showClosed ? L("hideClosed") : L("showClosed", {n:nClosed}); closedBtn.setAttribute("aria-pressed", String(!!PS.showClosed)); }
  if (act >= rows.length + (O.add ? 1 : 0)) act = 0;
  mark();
}
function items(){ var a = Array.prototype.slice.call(list.querySelectorAll(".ubp-o")); if (!addBtn.hidden) a.push(addBtn); return a; }
function mark(){
  var a = items();
  a.forEach(function(el, i){ el.classList.toggle("act", i === act); });
  var el = a[act];
  if (el) { if (el.id) q.setAttribute("aria-activedescendant", el.id); else q.removeAttribute("aria-activedescendant"); if (el.scrollIntoView) el.scrollIntoView({block:"nearest"}); }
}
function place(){
  if (matchMedia("(max-width:640px)").matches) { pop.style.left = ""; pop.style.top = ""; return; }
  var r = btn.getBoundingClientRect(), w = Math.min(380, innerWidth - 16);
  var left = Math.max(8, Math.min(r.left, innerWidth - w - 8));
  pop.style.left = left + "px"; pop.style.top = (r.bottom + 8) + "px";
  pop.style.setProperty("--ubp-o", (r.left + r.width / 2 - left) + "px top");
}
var closing = 0;
function open(){
  if (!pop.hidden && pop.classList.contains("on")) return;
  clearTimeout(closing); loadInfo();
  q.value = ""; act = 0; paint();
  for (var i = 0; i < rows.length; i++) if (rows[i] === sel.value) { act = i; break; }
  pop.hidden = false; place(); mark();
  var phone = matchMedia("(max-width:640px)").matches;
  scrim.hidden = !phone;
  requestAnimationFrame(function(){ pop.classList.add("on"); if (phone) scrim.classList.add("on"); });
  btn.setAttribute("aria-expanded", "true");
  if (!phone) q.focus({preventScroll:true});   // on a phone, don't pop the keyboard over the list
}
function close(back){
  if (pop.hidden) return;
  pop.classList.remove("on"); scrim.classList.remove("on");
  btn.setAttribute("aria-expanded", "false");
  closing = setTimeout(function(){ pop.hidden = true; scrim.hidden = true; }, 130);
  if (back) btn.focus({preventScroll:true});
}
function choose(v){
  close(true);
  if (!v) return;
  if (v !== "__add" && !/^\\+/.test(v)) remember(v);
  var O = opts(), target = v === "__add" && O.add ? O.add.v : v;
  if (sel.value === target && target !== (O.add && O.add.v)) return;
  sel.value = target;
  sel.dispatchEvent(new Event("change", {bubbles:true}));
  setTimeout(syncBtn, 0);
}
btn.addEventListener("click", function(){ if (pop.hidden || !pop.classList.contains("on")) open(); else close(true); });
btn.addEventListener("keydown", function(e){ if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); open(); } });
q.addEventListener("input", function(){ act = 0; paint(); });
pop.addEventListener("keydown", function(e){
  var a = items();
  if (e.key === "ArrowDown") { e.preventDefault(); act = (act + 1) % Math.max(1, a.length); mark(); }
  else if (e.key === "ArrowUp") { e.preventDefault(); act = (act - 1 + a.length) % Math.max(1, a.length); mark(); }
  else if (e.key === "Home" && e.target !== q) { e.preventDefault(); act = 0; mark(); }
  else if (e.key === "End" && e.target !== q) { e.preventDefault(); act = a.length - 1; mark(); }
  else if (e.key === "Enter") { e.preventDefault(); var el = a[act]; if (el) choose(el.getAttribute("data-v")); }
  else if (e.key === "Escape") { e.preventDefault(); close(true); }
  else if (e.key === "Tab") { close(false); }
});
pop.addEventListener("click", function(e){ var el = e.target.closest("[data-v]"); if (el) choose(el.getAttribute("data-v")); });
scrim.addEventListener("click", function(){ close(true); });
closedBtn.addEventListener("click", function(e){ e.stopPropagation(); var PS = window.__ubPS; if (!PS) return; PS.setShowClosed(!PS.showClosed); act = 0; paint(); });
document.addEventListener("pointerdown", function(e){ if (!pop.hidden && !pop.contains(e.target) && !btn.contains(e.target)) close(false); }, true);
addEventListener("resize", function(){ if (!pop.hidden) place(); });
addEventListener("scroll", function(){ if (!pop.hidden && !matchMedia("(max-width:640px)").matches) place(); }, true);
// keep the button in step with the Hub (it refills the menu as projects load and change)
new MutationObserver(function(){ syncBtn(); if (!pop.hidden) paint(); }).observe(sel, {childList:true, subtree:true, characterData:true});
sel.addEventListener("change", function(){ setTimeout(syncBtn, 0); });
var n = 0; (function tick(){ syncBtn(); if (++n < 20) setTimeout(tick, 250); })();
})();`;
