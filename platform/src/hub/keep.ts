// Long lists keep the person's place, every press registers, one press finishes a punch item (owner 2026-12-23: "if I
// scroll down to say like the 70th … and I mark it complete … it should be where I was"; "if I press it, it needs to
// actually work, not, sometimes work"). Loads first of the page's extra scripts; staff and guest pages.
//
// Why it was needed: the Hub draws a view by replacing its whole HTML, on every save and on every change that arrives.
// That threw away the scrolling boxes (Needs Your Call, a board column, an open item), so they went back to the top, and
// a button replaced between press and release never got its click.
//
// - Place: before a redraw, the rows on screen and where they are; after it, the first of them that is still there goes
//   back to where it was (never the one just finished: it may have moved). Boxes and the page itself; also when coming
//   back to a view. Kept in memory only.
// - Presses: a redraw waits while a finger or button is down, while a finger or wheel is scrolling the list, and while a finished row
//   fades; at most a few seconds. Only the drawing waits: the page's records are already up to date.
// - What was being typed in a Needs Your Call card, and the cursor, survive a redraw.
// - Motion: docs/design/MOTION.md (tick, 120 ms fade, neighbours close the gap in 220 ms; nothing moves with Reduce Motion).
// - Vibration: Android browsers only; iPhone browsers offer no vibration to websites.
// Each hook names the exact text it changes and goes in only if that text is there once (like src/hub/notes.ts); all or none.

const KEY = '(pid === COMPANY ? "co" : pid) + "|" + view';
const hold = (fn: string) => `  if (window.__ubHold && window.__ubHold(${fn}, ${KEY})) return;\n`;
export const KEEP_FIXES: { find: string; replace: string }[] = [
  { find: "function render(){\n  try { topSync(); } catch(e){}", replace: "function render(){\n  try { topSync(); } catch(e){}\n" + hold("render").trimEnd() },
  ...["renderCompany", "renderCalendar", "renderPunch"].map((f) => ({ find: `function ${f}(){\n`, replace: `function ${f}(){\n${hold(f)}` })),
  // an open punch item: which one it is (its scroll place is its own), and no redraw under a finger
  { find: "const x = punch.find(p => p.id === id); if (!x) return;\n  pOpen = id;", replace: "const x = punch.find(p => p.id === id); if (!x) return;\n  if (window.__ubHoldItem && window.__ubHoldItem(id, focusTitle, openPunch, pOpen)) return;\n  pOpen = id;" },
  { find: 'd.innerHTML = `<div class="pd-top">', replace: 'd.setAttribute("data-pd", id); d.innerHTML = `<div class="pd-top">' },
  { find: '  d.classList.add("open"); document.body.classList.add("pd-on");', replace: '  try { if (window.__ubPunchBar) window.__ubPunchBar(d, x); } catch(e){}\n  d.classList.add("open"); document.body.classList.add("pd-on");' },
  // the finish circle: board cards, Overview rows (was a picture only), By location (went To Do → In Progress → Done)
  { find: '<div class="pcard-t">${esc(x.title || LB("hub.p.untitled"))}</div>', replace: '<div class="pcard-h">${window.__ubPunchCheck ? window.__ubPunchCheck(x) : ""}<div class="pcard-t">${esc(x.title || LB("hub.p.untitled"))}</div></div>' },
  { find: '<span class="pchk ${esc(x.status || "todo")}" aria-hidden="true"></span>', replace: '${window.__ubPunchCheck ? window.__ubPunchCheck(x) : `<span class="pchk ${esc(x.status || "todo")}" aria-hidden="true"></span>`}' },
  { find: '<button class="pchk ${esc(x.status || "todo")}" type="button" data-p-cycle="${esc(x.id)}" aria-label="${LB("hub.p.changeStatus", {st:LB("hub.p.st." + (x.status || "todo"))})}" title="${LB("hub.p.st." + (x.status || "todo"))}"></button>',
    replace: '${window.__ubPunchCheck ? window.__ubPunchCheck(x) : `<button class="pchk ${esc(x.status || "todo")}" type="button" data-p-cycle="${esc(x.id)}" aria-label="${LB("hub.p.changeStatus", {st:LB("hub.p.st." + (x.status || "todo"))})}" title="${LB("hub.p.st." + (x.status || "todo"))}"></button>`}' },
];
export function withKeep(html: string) {
  if (!KEEP_FIXES.every((f) => html.split(f.find).length === 2)) { console.error("hub keep-place: the page's text changed, left out"); return html; }
  for (const f of KEEP_FIXES) html = html.replace(f.find, () => f.replace);
  return html;
}

export const KEEP_STYLE = `<style>
:where(button,a,label,summary,select,[role=button],.lrow,.prow,.pick-row){touch-action:manipulation;-webkit-tap-highlight-color:transparent}
body .btn{transition:transform 120ms cubic-bezier(0.23,1,0.32,1),background .15s,border-color .15s,color .15s}
body .btn:active:not(:disabled),.pchk[data-p-done]:active,.ubk-bar button:active{transform:scale(.97)}
@media (hover:none){.pcard:hover{transform:none;box-shadow:none;border-color:var(--line)}}
.pcard-h{display:flex;align-items:flex-start;gap:9px}.pcard-h .pcard-t{flex:1;min-width:0}
.pchk[data-p-done]{width:20px;height:20px;transition:transform 120ms cubic-bezier(0.23,1,0.32,1),background .12s ease,border-color .12s ease}
.pchk[data-p-done]::before{content:"";position:absolute;inset:-14px}
.pchk[data-p-done].done::after{left:5px;top:2px}
.pcard-h .pchk{margin-top:-1px}
.pchk[data-p-done]:focus-visible{outline:2px solid var(--accent);outline-offset:3px}
@media (hover:hover) and (pointer:fine){.pchk[data-p-done]:not(.done):hover{border-color:#5ee69a}}
.ubk-bar{flex:none;padding:10px 16px calc(10px + env(safe-area-inset-bottom,0px));border-top:1px solid var(--line)}
.ubk-bar button{width:100%;min-height:48px;border-radius:14px;border:1px solid rgba(94,230,154,.55);background:rgba(94,230,154,.92);color:#0e141b;font:inherit;font-size:15px;font-weight:650;cursor:pointer;transition:transform 120ms cubic-bezier(0.23,1,0.32,1)}
.ubk-bar button.is-done{background:transparent;color:var(--ink);border-color:var(--line-strong)}
@media (prefers-reduced-motion:reduce){body .btn:active,.pchk[data-p-done]:active,.ubk-bar button:active{transform:none!important}}
</style>`;

export const KEEP_SCRIPT = `(function(){
"use strict";
if (window.__ubKeepOn) return; window.__ubKeepOn = true;
var H = window.__hubAPI; if (!H) return;
var OUT_MS = 120, TICK_MS = 90, MOVE_MS = 220, EASE_OUT = "cubic-bezier(0.23, 1, 0.32, 1)", EASE_MOVE = "cubic-bezier(0.77, 0, 0.175, 1)";  /* motion tokens (globals.css) */
var BOX = ".rvs,.lrows,.pcol-b,.pd-body", ATTR = ["data-rv","data-ubnd-rpath","data-p-open","data-open","data-open-est","data-open-co","data-open-doc","data-open-cl","data-pick-rv","data-pick"];
var ITEM = ATTR.map(function(a){ return "[" + a + "]"; }).join(","), HEAD = 72;   /* HEAD: room for the bar at the top of the page */
var FIELDS = "input,textarea";
var refocus = null, soon = false, places = {}, cur = "", last = null, acted = null, moveUntil = 0, saved = null;
var now = function(){ return performance.now(); };
/* the page scrolls smoothly on purpose (Today, the bell, a jump to a box): that wins over keeping the place, unless we are on the way back to one */
var goUntil = 0, nativeTo = window.scrollTo, nativeInto = Element.prototype.scrollIntoView;
function smooth(o){ return !!o && typeof o === "object" && o.behavior === "smooth"; }
window.scrollTo = function(o){ if (smooth(o)) { var p = places[cur]; if (p && p.win && p.win.wait && !o.top) return; goUntil = now() + 1000; if (p) p.win = null; } return nativeTo.apply(window, arguments); };
Element.prototype.scrollIntoView = function(o){ if (smooth(o)) { goUntil = now() + 1000; var p = places[cur]; if (p) p.win = null; } return nativeInto.apply(this, arguments); };
var reduce = function(){ return matchMedia("(prefers-reduced-motion: reduce)").matches; };
function each(list, f){ Array.prototype.forEach.call(list, f); }
function W(k, v){ return window.UBL ? window.UBL(k, v) : k; }

/* ---------- where things are ---------- */
function keyOf(n){ for (var i = 0; i < ATTR.length; i++) { var v = n.getAttribute(ATTR[i]); if (v !== null) return ATTR[i] + "=" + v + (ATTR[i] === "data-pick-rv" ? "|" + n.textContent.slice(0, 90) : ""); } return ""; }
function boxKey(b){
  if (b.classList.contains("pd-body")) { var d = b.closest("#pdrawer"); return d ? "pd:" + d.getAttribute("data-pd") : ""; }
  var c = b.closest("[data-p-col]"); if (c) return "col:" + c.getAttribute("data-p-col");
  c = b.closest("[data-key]"); return c ? "box:" + c.getAttribute("data-key") + (b.classList.contains("rvs") ? ":rvs" : "") : "";
}
function scrolls(b){ return b.scrollHeight > b.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(b).overflowY); }
function boxes(){ var out = {}; each(document.querySelectorAll("main :is(" + BOX + "),#pdrawer.open .pd-body"), function(b){ if (b.offsetParent === null && !b.closest("#pdrawer")) return; var k = boxKey(b); if (k && !(k in out) && scrolls(b)) out[k] = b; }); return out; }
function rowsIn(root, skip){ var out = []; each(root.querySelectorAll(ITEM), function(n){ if (skip) for (var i = 0; i < skip.length; i++) if (skip[i].contains(n)) return; out.push(n); }); return out; }
function seen(rows, a, z){   /* the rows on screen, top to bottom as the page lists them */
  var out = []; for (var i = 0; i < rows.length; i++) { var r = rows[i].getBoundingClientRect(); if (!r.height || r.bottom <= a + 1) continue; if (r.top >= z) { if (out.length) break; continue; } out.push({k: keyOf(rows[i]), top: r.top, el: rows[i]}); if (out.length >= 40) break; }
  return out;
}
function P(){ return places[cur] || (places[cur] = {box: {}, win: null, via: false}); }
function capture(){
  if (soon) return;   /* already remembered; the new HTML isn't back in place yet */
  var p = P(), bs = boxes();
  Object.keys(bs).forEach(function(k){ if (p.box[k] && p.box[k].wait) return; var b = bs[k], r = b.getBoundingClientRect(); p.box[k] = {el: b, top: b.scrollTop, a: r.top, items: seen(rowsIn(b), r.top, r.bottom)}; });
  if (now() < goUntil) p.win = null;
  else if (!(p.win && p.win.wait)) { var m = document.querySelector("main"), sk = Object.keys(bs).map(function(k){ return bs[k]; }); p.win = {top: window.scrollY, a: HEAD, items: m ? seen(rowsIn(m, sk), HEAD, innerHeight) : []}; }
}
function anchor(rec, map){   /* the first row that was on screen, is still there, and isn't the one just finished */
  for (var i = 0; i < rec.items.length; i++) { var it = rec.items[i], n = map[it.k]; if (!n || it.k === acted) continue; return {el: n, top: i ? Math.max(rec.items[0].top, rec.a) : it.top}; }
  return null;
}
function mapOf(rows){ var m = {}; rows.forEach(function(n){ var k = keyOf(n); if (!(k in m)) m[k] = n; }); return m; }
function slide(rec, map){
  if (now() > moveUntil || reduce()) return;
  var d = 0; rec.items.forEach(function(it){ var n = map[it.k]; if (!n || it.k === acted || !n.animate) return; var y = it.top - n.getBoundingClientRect().top; if (Math.abs(y) < 2 || Math.abs(y) > innerHeight) return; d = y;
    n.animate([{transform: "translateY(" + y + "px)"}, {transform: "none"}], {duration: MOVE_MS, easing: EASE_MOVE}); });
}
function restore(){
  var p = places[cur]; if (!p) return; var bs = boxes(), k, more = false;
  for (k in p.box) {
    var rec = p.box[k], b = bs[k]; if (!b) { if (k.indexOf("pd:") === 0) delete p.box[k]; else if (rec.top > 0) { rec.wait = true; more = true; } continue; }
    if (b === rec.el) { rec.wait = false; continue; }
    var map = mapOf(rowsIn(b));
    if (rec.top > 0) { var t = anchor(rec, map);
      if (t) b.scrollTop += t.el.getBoundingClientRect().top - (t.top + (b.getBoundingClientRect().top - rec.a)); else b.scrollTop = rec.top;
      rec.wait = !t && b.scrollTop < rec.top - 2; if (rec.wait) { more = true; continue; } }
    rec.wait = false; rec.el = b; slide(rec, map);
  }
  var w = p.win;
  if (w && (w.wait || (w.items.length && !w.items[0].el.isConnected))) {
    var m = document.querySelector("main"), sk = Object.keys(bs).map(function(x){ return bs[x]; }), wm = m ? mapOf(rowsIn(m, sk)) : {}, a = w.items.length ? anchor(w, wm) : null;
    if (w.top > 0) { if (a && a.el.getBoundingClientRect().height) { var dy = a.el.getBoundingClientRect().top - a.top; if (Math.abs(dy) >= 1) window.scrollTo({top: window.scrollY + dy, behavior: "instant"}); } else { a = null; if (Math.abs(window.scrollY - w.top) > 1) window.scrollTo({top: w.top, behavior: "instant"}); } }
    else if (w.wait && window.scrollY > 0) window.scrollTo({top: 0, behavior: "instant"});
    if (w.wait) { w.wait = w.top > 0 && !a && (w.items.length > 0 || window.scrollY < w.top - 2); if (w.wait) more = true; }
    if (!w.wait) slide(w, wm);
  }
  typedBack(); settled();
  if (refocus) { var fb = document.querySelector('main [data-p-done="' + CSS.escape(refocus) + '"]'); if (fb && document.activeElement === document.body) { refocus = null; fb.focus({preventScroll: true}); } }   /* finished with the keyboard: on to the next one */
  return more;
}
/* half-typed answers in Needs Your Call and the cursor */
function typed(){
  var out = []; each(document.querySelectorAll("main .rv[data-rv]"), function(c){ each(c.querySelectorAll(FIELDS), function(f, i){
    var on = f === document.activeElement; if (!on && f.value === f.defaultValue) return; var o = {rv: c.getAttribute("data-rv"), i: i, cls: f.className, v: f.value, on: on}; if (on) try { o.s = f.selectionStart; o.e = f.selectionEnd; } catch(e){} out.push(o); }); });
  return out;
}
function typedBack(){
  if (!saved || !saved.length) return; var list = saved; saved = null;
  each(document.querySelectorAll("main .rv[data-rv]"), function(c){ var rv = c.getAttribute("data-rv"); list.forEach(function(o){ if (o.rv !== rv) return;
    var f = c.querySelectorAll(FIELDS)[o.i]; if (!f || f.className !== o.cls) return; if (f.value !== o.v) f.value = o.v;
    if (o.on && document.activeElement !== f) { f.focus({preventScroll: true}); if (typeof o.s === "number") try { f.setSelectionRange(o.s, o.e); } catch(e){} } }); });
}
/* called just before a redraw: remember, then put back once the page's own scripts have finished with the new HTML */
function before(fresh){   /* fresh: the HTML on screen still belongs to the view or project being left, so there is nothing to remember */
  if (!fresh) try { capture(); var t = typed(); if (t.length) saved = t; } catch(e){}
  if (soon) return; soon = true;
  Promise.resolve().then(function(){}).then(function(){}).then(function(){}).then(function(){ soon = false; try { restore(); } catch(e){} });
}
/* another view, or another project: back to where the person was there */
function enter(key){
  cur = key; var p = P(), c = last && now() - last.at < 2500 ? last : null, k;
  for (k in p.box) { if (k.indexOf("pd:") === 0) { delete p.box[k]; continue; } p.box[k].wait = true; p.box[k].el = null; }
  if (c && c.skip) { p.win = null; for (k in p.box) delete p.box[k]; }
  else if (p.win && (p.via || (c && c.tab))) p.win.wait = true;
  else { p.win = null; if (c && c.tab && window.scrollY > 0) window.scrollTo({top: 0, behavior: "instant"}); }
  p.via = false; acted = null; goUntil = 0; saved = null;
  [80, 250, 600, 1200, 2500, 5000].forEach(function(ms){ setTimeout(function(){ if (cur === key && waiting()) try { restore(); } catch(e){} }, ms); });
  before(true);
}
function waiting(){ var p = places[cur]; if (!p) return false; if (p.win && p.win.wait) return true; for (var k in p.box) if (p.box[k].wait) return true; return false; }
function letGo(){ var p = places[cur]; if (!p || !waiting()) return; if (p.win) p.win.wait = false; for (var k in p.box) if (p.box[k].wait) delete p.box[k]; }   /* the person moved the list: their place now */

/* ---------- a double press never finishes the next one ---------- */
/* the row below slides under the finger: until half a second after it is there, a press on the same spot is the same press */
var fin = null, spot = {x: 0, y: 0, n: 0}, GUARD_MS = 500;
function finish(k, any){ fin = spot.n ? {k: k, x: spot.x, y: spot.y, at: now(), any: any, moved: false} : null; }
function rowKey(el){ var r = el && el.closest && el.closest(ITEM); return r ? keyOf(r) : ""; }
function settled(){ if (!fin || fin.moved || now() - fin.at > 15000) return; if (rowKey(document.elementFromPoint(fin.x, fin.y)) === fin.k) return; fin.moved = true; fin.at = now(); }
function samePress(e, t){
  if (!fin || !t || !e.detail || Math.abs(e.clientX - fin.x) > 24 || Math.abs(e.clientY - fin.y) > 24 || now() - fin.at > GUARD_MS) return false;
  if (t.closest("#ubnd-toast")) return false;
  return fin.any || (!!t.closest(ITEM) && rowKey(t) !== fin.k);
}
var from = null;   /* where the mouse button went down */
function dropped(t, e){   /* the end of a drag, not a press: the board just dropped a card, or the mouse was pulled along the card starting on its circle */
  if (!t || !t.closest(".pboard")) return false;
  return Date.now() - (window.__ubDropAt || 0) < 80 || (!!e.detail && !!from && from.mouse && Math.abs(e.clientX - from.x) + Math.abs(e.clientY - from.y) > 16);
}

/* ---------- a redraw waits for the finger ---------- */
var down = null, touch = null, drawing = false, upT = 0, scrollAt = 0, wheelAt = 0, leaveUntil = 0, queue = [], item = null, since = 0, pollT = 0;
function busy(){
  var t = now();
  if (t < leaveUntil) return true;
  if (down && t - down.at < 8000) return true;
  if (touch && touch.moved && t - touch.at < 8000) return true;   /* a finger is dragging the list: replacing it would stop it dead */
  return t - scrollAt < 140 && (!since || t - since < 2500);
}
function later(){ if (!since) since = now(); if (!pollT) pollT = setTimeout(function(){ pollT = 0; if (busy()) later(); else flush(); }, 60); }
function typingIn(){ var d = document.getElementById("pdrawer"), a = document.activeElement; return !!d && d.contains(a) && a.matches("input:not([type=checkbox]),textarea,select"); }   /* the page never redraws an open item under someone typing */
function flush(){
  if (busy()) { if (queue.length || item) later(); return; }
  var q = queue, it = item; queue = []; item = null; since = 0;
  var names = q.map(function(f){ return f.name; });
  drawing = true;   /* the wait is over, also when the list is still gliding */
  try { q.forEach(function(f){ if (f.name !== "render" && names.indexOf("render") >= 0) return; try { f(); } catch(e){ setTimeout(function(){ throw e; }); } }); } finally { drawing = false; }
  if (it && !typingIn()) { var d = document.getElementById("pdrawer"); if (d && d.classList.contains("open") && d.getAttribute("data-pd") === it.id) it.f(it.id, it.t); }
}
window.__ubHold = function(f, key){
  if (key !== cur) { enter(key); return false; }
  if (H.dragS && H.dragS.board) { H.dragPending = true; return true; }
  if (!drawing && busy()) { if (queue.indexOf(f) < 0) queue.push(f); later(); return true; }
  before(); return false;
};
/* buttons that name a row by its number: a late redraw could make the press hit another row, so those never wait */
var NUMBERED = "[data-p-cirm],[data-p-unassign],[data-p-unlink],[data-p-plrm],[data-p-frm],[data-p-ci]";
window.__ubHoldItem = function(id, t, f, open){
  var d = document.getElementById("pdrawer");
  if (open === id && !t && down && down.el && d && d.contains(down.el) && !down.el.closest(NUMBERED) && busy()) { item = {id: id, t: t, f: f}; later(); return true; }
  before(); return false;
};
function release(){ down = null; clearTimeout(upT); if (queue.length || item) setTimeout(flush, 0); }
addEventListener("pointerdown", function(e){ if (!e.isPrimary) return; from = {x: e.clientX, y: e.clientY, mouse: e.pointerType === "mouse"}; clearTimeout(upT); scrollAt = 0; letGo(); down = {at: now(), el: e.target && e.target.closest ? e.target : null}; }, true);
addEventListener("pointerup", function(){ clearTimeout(upT); upT = setTimeout(release, 250); }, true);
addEventListener("pointercancel", function(e){ if (e.pointerType === "touch") scrollAt = wheelAt = now(); release(); }, true);   /* the finger started scrolling */
addEventListener("touchstart", function(){ touch = {at: now(), moved: false}; }, {capture: true, passive: true});
["touchend", "touchcancel"].forEach(function(n){ addEventListener(n, function(e){ if (e.touches.length) return; if (touch && touch.moved) scrollAt = wheelAt = now(); touch = null; }, {capture: true, passive: true}); });
 addEventListener("blur", release);
document.addEventListener("visibilitychange", release);
addEventListener("wheel", function(){ wheelAt = scrollAt = now(); goUntil = 0; letGo(); }, {capture: true, passive: true});
addEventListener("touchmove", function(){ wheelAt = now(); goUntil = 0; if (touch) touch.moved = true; letGo(); }, {capture: true, passive: true});
addEventListener("scroll", function(){ var t = now(); if (t - wheelAt < 200 || t - scrollAt < 120) scrollAt = t; }, {capture: true, passive: true});
addEventListener("click", function(e){
  var t = e.target && e.target.closest ? e.target : null, tab = t && t.closest("[data-tab]"), row = t && t.closest(ITEM);
  scrollAt = 0; down = null; clearTimeout(upT);
  if (samePress(e, t)) { e.preventDefault(); e.stopImmediatePropagation(); if (queue.length || item) setTimeout(flush, 0); return; }
  if (e.isTrusted) spot = {x: e.clientX, y: e.clientY, n: e.detail};
  try { capture(); } catch(x){}
  acted = null; last = {at: now(), tab: !!tab, skip: !!(t && t.closest("#top-bell,#top-search,[data-pick-rv],[data-scroll]"))};
  if (cur) P().via = !!row && !t.closest("#pdrawer");
  if (t && t.closest("[data-p-open]") && !t.closest("#pdrawer") && cur) Object.keys(P().box).forEach(function(k){ if (k.indexOf("pd:") === 0) delete P().box[k]; });
  if (tab && tab.getAttribute("aria-selected") === "true" && e.isTrusted && window.scrollY > 0) window.scrollTo({top: 0, behavior: reduce() ? "instant" : "smooth"});
  if (queue.length || item) setTimeout(flush, 0);
}, true);

/* ---------- small touches ---------- */
/* a short buzz for things that finish or are put back; never for moving around */
window.__ubBuzz = function(kind){ try { if (navigator.vibrate) navigator.vibrate(kind === "bad" ? [30, 60, 30] : kind === "back" ? 8 : 12); } catch(e){} };
/* a finished row: it fades, then the rows below close the gap */
window.__ubLeave = function(row){
  if (!row) return; acted = keyOf(row); finish(acted, false); moveUntil = now() + 1200;
  if (reduce() || !row.animate) return;
  leaveUntil = now() + TICK_MS + OUT_MS;
  var a = row.animate([{opacity: 1, transform: "none"}, {opacity: 0, transform: "scale(.98)"}], {duration: OUT_MS, delay: TICK_MS, easing: EASE_OUT, fill: "forwards"});
  setTimeout(function(){ if (row.isConnected) a.cancel(); }, TICK_MS + OUT_MS + 400);   /* the save was refused: the row is still there */
};

/* ---------- one press finishes a punch item (staff) ---------- */
if (window.__ubStaffPunch) {
  var A = function(s){ return String(s === undefined || s === null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); };
  window.__ubPunchCheck = function(x){ var d = x.status === "done", st = d ? "done" : x.status === "doing" ? "doing" : "todo", w = W(d ? "hub.p.reopen" : "hub.p.markDone");
    return '<button class="pchk ' + st + '" type="button" data-p-done="' + A(x.id) + '" aria-label="' + A(w + ": " + (x.title || "")) + '" title="' + A(w) + '"></button>'; };
  window.__ubPunchBar = function(d, x){ var bar = document.createElement("div"), b = document.createElement("button"), done = x.status === "done"; bar.className = "ubk-bar"; b.type = "button";
    b.setAttribute("data-p-done", x.id); b.textContent = W(done ? "hub.p.reopen" : "hub.p.markDone"); if (done) b.className = "is-done"; bar.appendChild(b); d.appendChild(bar); };
  var today = function(){ var t = new Date(); return t.getFullYear() + "-" + ("0" + (t.getMonth() + 1)).slice(-2) + "-" + ("0" + t.getDate()).slice(-2); };
  var word = function(s){ var o = H.punchStatuses().filter(function(x){ return x.id === s; })[0]; return "Moved to " + (o ? o.label : s); };
  var pressed = {};
  addEventListener("click", function(e){   /* on window: before the page's own "open this item" */
    var b = e.target && e.target.closest && e.target.closest("[data-p-done]"); if (!b) return; if (dropped(b, e)) { e.preventDefault(); e.stopImmediatePropagation(); return; }
    e.preventDefault(); e.stopImmediatePropagation();
    var id = b.getAttribute("data-p-done"), x = H.punchItem(id); if (!x || now() - (pressed[id] || -1e4) < 700) return;   /* a double tap doesn't undo itself */
    pressed[id] = now();
    var was = {status: x.status || "todo", doneAt: x.doneAt || ""}, next = was.status === "done" ? "todo" : "done", drawer = b.closest("#pdrawer"), row = b.closest("[data-p-open]"), title = String(x.title || W("hub.p.untitled")).slice(0, 60);
    if (!drawer) { b.className = "pchk " + next; if (row) { row.classList.toggle("is-done", next === "done"); window.__ubLeave(row); } }
    else { acted = "data-p-open=" + id; moveUntil = now() + 1200; }
    var patch = {status: next, doneAt: next === "done" ? today() : ""};
    if (drawer) {   /* a comment or a step typed but not sent goes along: closing the item must not lose it */
      var com = drawer.querySelector("[data-p-comment]"), step = drawer.querySelector("[data-p-ciadd]"), nm = drawer.querySelector("[data-p-me]"), who = nm ? nm.value.trim() : "";
      try { who = who || localStorage.getItem("ubp-me") || ""; } catch(x){}
      if (com && com.value.trim()) { if (!who) { delete pressed[id]; H.toast(W("hub.p.nameFirst")); if (nm) nm.focus(); return; } patch.comments = (x.comments || []).concat([{at: new Date().toISOString(), who: who, text: com.value.trim()}]); }
      if (step && step.value.trim()) patch.checklist = (x.checklist || []).concat([{t: step.value.trim(), done: false}]);
    }
    else if (!e.detail && row) { var rs = rowsIn(document.querySelector("#v-" + H.allData().view) || document).filter(function(n){ return n.querySelector("[data-p-done]"); }), at = rs.indexOf(row), nx = rs[at + 1] || rs[at - 1]; refocus = nx ? nx.getAttribute("data-p-open") : null; }
    var pid0 = H.pid;
    H.pSet(id, patch, word(next));
    var y = H.punchItem(id); if (!y || y.status !== next) return;   /* the page said why it can't save */
    window.__ubBuzz(next === "done" ? "done" : "back");
    if (drawer) { var c = drawer.querySelector("[data-p-close]"); if (c) c.click(); acted = "data-p-open=" + id; finish(acted, true); } else H.render();
    var msg = W(next === "done" ? "hub.p.doneT" : "hub.p.reopenT", {title: title});
    if (window.__ubToast) window.__ubToast(msg, function(){
      var cu = H.pid === pid0 ? H.punchItem(id) : null;
      if (!cu || cu.status !== next) { window.__ubToast(W(cu ? "hub.p.undoChanged" : "hub.p.undoOther", {title: title})); return; }   /* another project is open, or someone changed it since: nothing is overwritten */
      window.__ubBuzz("back"); delete pressed[id]; H.pSet(id, was, word(was.status)); H.render(); }); else H.toast(msg);
  }, true);
  try { H.render(); } catch(e){}   /* drawn before this script ran: draw the circles */
}
})();`;
