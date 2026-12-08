// Every dropdown in the Project Hub looks like the project picker (owner request 2026-12-09: "this drop-down menu needs
// to be the same as the project's drop-down menu … for all drop-down menus"). The Hub page (src/hub/page.ts) is
// generated, so this sibling module changes it from outside, the same way picker.ts does:
// - Closed: CSS gives every <select> the picker's dark 95% pill-like box with our chevron.
// - Open: a click, tap or ↓ / Enter / Space / Alt+↓ on a <select> opens our list (search box when there are more than 8
//   choices, check on the chosen one, bottom sheet on phones) instead of the browser's gray menu. The list is built from
//   the select's own options each time it opens, and picking sets the select's value and fires "input" and "change"
//   exactly like the browser does, so the Hub's code, field names and saving behave as before.
// - Left alone: the project menu (#proj-sel has its own picker), multi-selects, list boxes (size > 1), disabled selects,
//   and anything marked data-native.
// No HTML is written from strings: rows are built with createElement / textContent (security scan, no innerHTML).
// Motion follows docs/design/MOTION.md (180 ms in / 120 ms out, ease-out, from 96%; none with Reduce Motion), the same
// values as the --dur-pop / --dur-out / --ease-out tokens.
export const SELECTS_STYLE = `<style>
html body select:not([multiple]):not([size]):not(#proj-sel):not([data-native]){-webkit-appearance:none;appearance:none;
 background-color:rgba(14,14,16,.95);color:#f3f2f0;border:1px solid rgba(255,255,255,.22);border-radius:10px;
 padding-right:32px;background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%23ffffff' stroke-opacity='.7' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M6 9l6 6 6-6'/%3E%3C/svg%3E");
 background-repeat:no-repeat;background-position:right 10px center;background-size:14px 14px;cursor:pointer;
 transition:border-color .15s ease,background-color .15s ease}
html body select:not([multiple]):not([size]):not(#proj-sel):not([data-native]):focus-visible{outline:none;box-shadow:0 0 0 3px rgba(255,255,255,.3);border-color:rgba(255,255,255,.5)}
html body select:not([multiple]):not([size]):not(#proj-sel):not([data-native])[aria-expanded="true"]{border-color:rgba(255,255,255,.5)}
html body select:disabled{opacity:.55;cursor:default}
html body select option{background:#1d1c20;color:#fff}
@media (hover:hover) and (pointer:fine){html body select:not([multiple]):not([size]):not(#proj-sel):not([data-native]):not(:disabled):hover{background-color:rgba(40,39,42,.95)}}
.ubsel-pop{position:fixed;z-index:400;display:flex;flex-direction:column;min-width:200px;max-width:calc(100vw - 16px);
 background:rgba(14,14,16,.95);-webkit-backdrop-filter:blur(22px) saturate(1.4);backdrop-filter:blur(22px) saturate(1.4);color:#f3f2f0;
 border:1px solid rgba(255,255,255,.14);border-radius:14px;box-shadow:0 24px 60px rgba(0,0,0,.45),0 2px 8px rgba(0,0,0,.3);
 font:14px "IBM Plex Sans",system-ui,sans-serif;opacity:0;transform:scale(.96);pointer-events:none;
 transition:opacity 120ms cubic-bezier(.23,1,.32,1),transform 120ms cubic-bezier(.23,1,.32,1)}
.ubsel-pop.on{opacity:1;transform:none;pointer-events:auto;transition-duration:180ms}
.ubsel-search{display:flex;align-items:center;gap:8px;margin:8px 8px 4px;padding:0 10px;height:38px;border-radius:10px;background:rgba(255,255,255,.08);border:1px solid rgba(255,255,255,.1)}
.ubsel-search input{flex:1;min-width:0;border:0;outline:0;background:transparent;color:inherit;font:inherit;font-size:15px}
.ubsel-search input::placeholder{color:rgba(255,255,255,.45)}
.ubsel-list{overflow:auto;padding:4px;overscroll-behavior:contain;outline:none;flex:1;min-height:0}
.ubsel-h{padding:8px 10px 4px;font-size:11px;font-weight:600;letter-spacing:.06em;text-transform:uppercase;color:rgba(255,255,255,.5)}
.ubsel-o{display:flex;align-items:center;gap:10px;padding:8px 10px;border-radius:9px;cursor:pointer}
.ubsel-o b{flex:1;min-width:0;font-weight:500;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ubsel-o i{flex:none;width:16px;height:16px;opacity:0;background:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%23ffffff' stroke-width='2.2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M5 12.5l4.5 4.5L19 7.5'/%3E%3C/svg%3E") center/16px no-repeat}
.ubsel-o[aria-selected="true"] i{opacity:1}
.ubsel-o.act{background:rgba(255,255,255,.1)}
.ubsel-o.dis{opacity:.4;cursor:default}
.ubsel-o mark{background:transparent;color:#fff;font-weight:700;text-decoration:underline;text-underline-offset:2px}
.ubsel-none{padding:16px 12px;color:rgba(255,255,255,.55);text-align:center}
.ubsel-scrim{position:fixed;inset:0;z-index:399;background:rgba(0,0,0,.35);opacity:0;transition:opacity 120ms ease}
.ubsel-scrim.on{opacity:1;transition-duration:180ms}
@media (max-width:640px){.ubsel-pop{left:0!important;right:0;top:auto!important;bottom:0!important;width:auto!important;max-width:none;max-height:72vh!important;border-radius:18px 18px 0 0;
 padding-bottom:env(safe-area-inset-bottom,0px);transform:translateY(16px);transform-origin:bottom center!important}.ubsel-pop.on{transform:none}.ubsel-o{padding:12px;font-size:16px}}
@media (prefers-reduced-motion:reduce){.ubsel-pop,.ubsel-pop.on,.ubsel-scrim{transition:none}.ubsel-pop{transform:none}}
@media print{.ubsel-pop,.ubsel-scrim{display:none}}
</style>`;

export const SELECTS_SCRIPT = `(function(){
"use strict";
if (window.__ubSelects) return; window.__ubSelects = true;
var PHONE = "(max-width:640px)";
var L = function(k, en){ var key = "hub.sel." + k, s = window.UBL ? window.UBL(key) : key; return s !== key ? s : en; };
function ours(s){ return s && s.tagName === "SELECT" && !s.multiple && !(s.size > 1) && s.id !== "proj-sel" && !s.hasAttribute("data-native") && !s.disabled; }
var pop = null, scrim = null, list = null, q = null, sel = null, rows = [], act = 0, closing = 0, phone = false;
function txt(el, s){ el.textContent = s; return el; }
function mk(tag, cls){ var e = document.createElement(tag); if (cls) e.className = cls; return e; }
function hi(b, text, term){
  var i = term ? text.toLowerCase().indexOf(term) : -1;
  if (i < 0) { b.textContent = text; return; }
  b.appendChild(document.createTextNode(text.slice(0, i)));
  b.appendChild(txt(mk("mark"), text.slice(i, i + term.length)));
  b.appendChild(document.createTextNode(text.slice(i + term.length)));
}
function build(){
  pop = mk("div", "ubsel-pop"); pop.hidden = true; pop.setAttribute("data-ub-select", "");
  var lab = mk("label", "ubsel-search");
  q = mk("input"); q.type = "search"; q.autocomplete = "off"; q.placeholder = L("search", "Search"); q.setAttribute("aria-label", L("search", "Search"));
  q.setAttribute("role", "combobox"); q.setAttribute("aria-expanded", "true"); q.setAttribute("aria-controls", "ubsel-list"); q.setAttribute("aria-autocomplete", "list");
  lab.appendChild(q); pop.appendChild(lab);
  list = mk("div", "ubsel-list"); list.id = "ubsel-list"; list.setAttribute("role", "listbox"); list.tabIndex = -1; pop.appendChild(list);
  scrim = mk("div", "ubsel-scrim"); scrim.hidden = true;
  document.body.appendChild(scrim); document.body.appendChild(pop);
  q.addEventListener("input", function(){ act = 0; paint(); });
  pop.addEventListener("keydown", key);
  pop.addEventListener("click", function(e){ var o = e.target.closest && e.target.closest(".ubsel-o"); if (o) pick(+o.getAttribute("data-i")); });
  pop.addEventListener("mousemove", function(e){ var o = e.target.closest && e.target.closest(".ubsel-o"); if (o && !o.classList.contains("dis")) { var i = +o.getAttribute("data-r"); if (i !== act) { act = i; mark(); } } });
  ["mousedown", "pointerdown", "touchstart"].forEach(function(t){ pop.addEventListener(t, function(e){ e.stopPropagation(); }, {passive:true}); });
  scrim.addEventListener("click", function(){ close(true); });
}
// the select's own options (with optgroup headings), filtered by the search box
function items(){
  var term = q.value.trim().toLowerCase(), out = [];
  Array.prototype.forEach.call(sel.options, function(o, i){
    if (o.hidden || o.style.display === "none") return;
    var t = (o.textContent || "").replace(/\\s+/g, " ").trim();
    if (term && t.toLowerCase().indexOf(term) < 0) return;
    var g = o.parentNode && o.parentNode.tagName === "OPTGROUP" ? o.parentNode.label : "";
    out.push({i:i, t:t, dis:o.disabled || (o.parentNode && o.parentNode.disabled), g:g});
  });
  return out;
}
function paint(){
  var term = q.value.trim().toLowerCase(), g = null;
  rows = items(); list.textContent = "";
  rows.forEach(function(r, n){
    if (r.g && r.g !== g) { g = r.g; list.appendChild(txt(mk("div", "ubsel-h"), g)).setAttribute("role", "presentation"); }
    var o = mk("div", "ubsel-o" + (r.dis ? " dis" : "")); o.id = "ubsel-o" + n; o.setAttribute("role", "option");
    o.setAttribute("data-i", r.i); o.setAttribute("data-r", n); o.setAttribute("aria-selected", sel.selectedIndex === r.i ? "true" : "false");
    if (r.dis) o.setAttribute("aria-disabled", "true");
    var b = mk("b"); hi(b, r.t || "\\u00a0", term); o.appendChild(b); o.appendChild(mk("i"));
    list.appendChild(o);
  });
  if (!rows.length) list.appendChild(txt(mk("div", "ubsel-none"), L("none", "No match")));
  if (act >= rows.length) act = 0;
  mark();
}
function mark(){
  var a = list.querySelectorAll(".ubsel-o");
  Array.prototype.forEach.call(a, function(el, n){ el.classList.toggle("act", n === act); });
  var el = a[act], f = pop.querySelector(".ubsel-search").hidden ? list : q;
  if (el) { f.setAttribute("aria-activedescendant", el.id); if (el.scrollIntoView) el.scrollIntoView({block:"nearest"}); } else f.removeAttribute("aria-activedescendant");
}
function place(){
  if (phone) { pop.style.left = pop.style.top = pop.style.bottom = pop.style.width = pop.style.maxHeight = ""; return; }
  var r = sel.getBoundingClientRect(), w = Math.min(Math.max(r.width, 220), 380, innerWidth - 16);
  var left = Math.max(8, Math.min(r.left, innerWidth - w - 8)), below = innerHeight - r.bottom - 12, above = r.top - 12, up = below < 260 && above > below;
  pop.style.left = left + "px"; pop.style.width = w + "px"; pop.style.maxHeight = Math.max(160, Math.min(420, up ? above : below)) + "px";
  if (up) { pop.style.top = ""; pop.style.bottom = (innerHeight - r.top + 6) + "px"; } else { pop.style.bottom = ""; pop.style.top = (r.bottom + 6) + "px"; }
  pop.style.transformOrigin = (r.left + r.width / 2 - left) + "px " + (up ? "bottom" : "top");
}
function step(d){ for (var i = act + d; i >= 0 && i < rows.length; i += d) if (!rows[i].dis) { act = i; break; } mark(); }
function key(e){
  e.stopPropagation();
  if (e.key === "ArrowDown") { e.preventDefault(); step(1); }
  else if (e.key === "ArrowUp") { e.preventDefault(); step(-1); }
  else if (e.key === "Home" && e.target !== q) { e.preventDefault(); act = -1; step(1); }
  else if (e.key === "End" && e.target !== q) { e.preventDefault(); act = rows.length; step(-1); }
  else if (e.key === "Enter" || (e.key === " " && e.target !== q)) { e.preventDefault(); if (rows[act]) pick(rows[act].i); }
  else if (e.key === "Escape") { e.preventDefault(); close(true); }
  else if (e.key === "Tab") { close(false); }
}
function open(s){
  if (!pop) build();
  if (sel === s && pop.classList.contains("on")) return;
  if (sel && sel !== s) close(false);
  clearTimeout(closing);
  sel = s; phone = matchMedia(PHONE).matches;
  var many = s.options.length > 8;
  pop.querySelector(".ubsel-search").hidden = !many;
  q.value = ""; act = 0; paint();
  for (var n = 0; n < rows.length; n++) if (rows[n].i === s.selectedIndex) { act = n; break; }
  list.setAttribute("aria-label", s.getAttribute("aria-label") || (s.labels && s.labels[0] ? s.labels[0].textContent.trim() : "") || L("choose", "Choose"));
  pop.hidden = false; scrim.hidden = !phone; place(); mark();
  s.setAttribute("aria-expanded", "true");
  requestAnimationFrame(function(){ pop.classList.add("on"); if (phone) scrim.classList.add("on"); if (many && !phone) q.focus({preventScroll:true}); else list.focus({preventScroll:true}); });
}
function close(back){
  if (!pop || pop.hidden || !sel) return;
  var s = sel;
  pop.classList.remove("on"); scrim.classList.remove("on"); s.removeAttribute("aria-expanded");
  closing = setTimeout(function(){ pop.hidden = true; scrim.hidden = true; }, 130);
  if (back) s.focus({preventScroll:true});
  sel = null;
}
function pick(i){
  var s = sel; if (!s) return;
  var o = s.options[i]; if (!o || o.disabled) return;
  close(true);
  if (s.selectedIndex === i) return;
  s.selectedIndex = i;
  s.dispatchEvent(new Event("input", {bubbles:true}));
  s.dispatchEvent(new Event("change", {bubbles:true}));
}
// open ours instead of the browser's menu
function down(e){
  var s = e.target; if (!ours(s) || e.button > 0) return;
  e.preventDefault();
  if (sel === s && pop && pop.classList.contains("on")) { close(true); return; }
  s.focus({preventScroll:true}); open(s);
}
document.addEventListener("mousedown", down, true);
document.addEventListener("touchend", function(e){ var s = e.target; if (!ours(s)) return; e.preventDefault(); s.focus({preventScroll:true}); open(s); }, {capture:true, passive:false});
document.addEventListener("keydown", function(e){
  var s = e.target; if (!ours(s) || (pop && !pop.hidden && sel === s)) return;
  if (e.key === "ArrowDown" || e.key === "ArrowUp" || e.key === "Enter" || e.key === " " || (e.altKey && e.key === "ArrowDown") || e.key === "F4") { e.preventDefault(); open(s); }
}, true);
document.addEventListener("mousedown", function(e){ if (pop && !pop.hidden && sel && !pop.contains(e.target) && e.target !== sel) close(false); }, true);
addEventListener("resize", function(){ if (sel) { phone = matchMedia(PHONE).matches; place(); } });
addEventListener("scroll", function(e){ if (sel && !(pop && pop.contains(e.target))) place(); }, true);
})();`;
