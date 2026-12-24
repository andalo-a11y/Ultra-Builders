// Project Hub punch-list board: moving cards between To Do / In Progress / Done (owner 2026-12-07; research:
// docs/research/reorder-libraries.md). Replaces the browser's own drag and drop (see-through ghost, no outline, poor on
// phones, no keyboard). Moving a card only changes its status; each column keeps its usual order. So the dashed
// outline goes exactly where the card will end up in that column, and the cards there make room before you let go.
// - Mouse / touchpad: press on a card and move (a plain click still opens it).
// - Phone: press and hold a card for a moment, then drag; a quick swipe still scrolls.
// - Keyboard: focus a card, Space picks it up, ← → (or ↑ ↓) choose the column, Space or Enter drops, Escape cancels.
// Uses the Hub page's hooks (window.__hubAPI: punchRank, punchItem, punchStatuses, pSet, renderPunch, toast).
export const BOARD_STYLE = `<style>
.pboard .pcard{touch-action:pan-y;-webkit-user-select:none;user-select:none}
.pcard.pdrag-src{display:none!important}
.pcard-ph{border:2px dashed rgba(94,230,154,.85);background:rgba(94,230,154,.07);border-radius:14px;flex:none}
.pcol-b:has(.pcard-ph) .pcol-e{display:none}
.pcol.pdrop-over{border-color:rgba(94,230,154,.6)!important;background:color-mix(in srgb,rgba(94,230,154,.08),var(--surface))!important}
.pcard.pdrag-lifted{position:fixed!important;z-index:100000;margin:0;pointer-events:none;cursor:grabbing;box-shadow:0 26px 54px -16px rgba(0,0,0,.8),0 0 0 2px rgba(106,168,255,.6)!important;background:rgba(30,29,33,.98)!important;rotate:1deg;scale:1.03;transition:none!important}
.pcard.kb-picked{outline:2px dashed rgba(94,230,154,.9)!important;outline-offset:3px;box-shadow:0 20px 40px -18px rgba(0,0,0,.8)}
body.p-dragging,body.p-dragging *{cursor:grabbing!important}
@media (prefers-reduced-motion:reduce){.pcard.pdrag-lifted{rotate:none;scale:none}}
</style>`;

export const BOARD_SCRIPT = `(function(){
  var H = window.__hubAPI; if (!H || !H.punchRank) return;
  var MOVE_MS = 220, EASE = "cubic-bezier(0.77, 0, 0.175, 1)", DROP_MS = 180, DROP_EASE = "cubic-bezier(0.23, 1, 0.32, 1)";  /* motion tokens */
  var reduce = function(){ return matchMedia("(prefers-reduced-motion: reduce)").matches; };
  var live = document.createElement("div"); live.setAttribute("aria-live", "polite"); live.className = "lay-live";
  live.style.cssText = "position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap"; document.body.appendChild(live);
  var say = function(t){ live.textContent = ""; setTimeout(function(){ live.textContent = t; }, 30); };
  var today = function(){ var t = new Date(); return t.getFullYear() + "-" + String(t.getMonth() + 1).padStart(2, "0") + "-" + String(t.getDate()).padStart(2, "0"); };
  var colOf = function(el){ return el && el.closest && el.closest("[data-p-col]"); };
  var bodyOf = function(col){ return col.querySelector(".pcol-b"); };
  var labelOf = function(s){ var st = H.punchStatuses().find(function(x){ return x.id === s; }); return st ? st.label : s; };
  var titleOf = function(card){ var t = card.querySelector(".pcard-t"); return (t && t.textContent.trim()) || "card"; };

  /* slide cards from where they were to where they are now (FLIP), with the move tokens */
  function snapshot(cols){ var m = new Map(); cols.forEach(function(c){ if (c) [].slice.call(bodyOf(c).children).forEach(function(k){ m.set(k, k.getBoundingClientRect()); }); }); return m; }
  function play(before){ if (reduce()) return; before.forEach(function(a, k){ if (!k.isConnected || k.classList.contains("pdrag-src")) return; var b = k.getBoundingClientRect(), dx = a.left - b.left, dy = a.top - b.top;
    if (dx || dy) k.animate([{ transform: "translate(" + dx + "px," + dy + "px)" }, { transform: "none" }], { duration: MOVE_MS, easing: EASE }); }); }

  /* where the card will end up in a column: after every card there that comes before it in the usual order */
  function placeIn(col, id, ph){
    var rank = H.punchRank(), r = rank.indexOf(id), b = bodyOf(col);
    var cards = [].slice.call(b.querySelectorAll(".pcard")).filter(function(c){ return c.dataset.pOpen !== id; });
    var after = null; for (var i = 0; i < cards.length; i++){ if (rank.indexOf(cards[i].dataset.pOpen) > r){ after = cards[i]; break; } }
    if (after) b.insertBefore(ph, after); else b.appendChild(ph);
  }

  var d = null, pending = null, suppressClick = 0;
  function clean(){
    if (!d) return; var x = d; d = null;
    if (x.clone && x.clone.parentNode) x.clone.remove();
    if (x.ph && x.ph.parentNode) x.ph.remove();
    x.card.classList.remove("pdrag-src", "kb-picked");
    document.querySelectorAll(".pcol.pdrop-over").forEach(function(c){ c.classList.remove("pdrop-over"); });
    document.body.classList.remove("p-dragging"); cancelAnimationFrame(x.raf || 0);
    H.dragS = null; if (H.dragPending){ H.dragPending = false; H.render(); }
  }
  function target(col){
    if (!d || !col || col === d.target) return;
    var before = snapshot([d.target, col]);
    if (d.target) d.target.classList.remove("pdrop-over");
    d.target = col; col.classList.add("pdrop-over");
    if (d.keyboard){ placeIn(col, d.id, d.card); d.card.focus({ preventScroll: true }); d.card.scrollIntoView({ block: "nearest", behavior: reduce() ? "auto" : "smooth" }); }
    else placeIn(col, d.id, d.ph);
    play(before);
  }
  async function commit(){
    var x = d, s = x.target && x.target.dataset.pCol, item = H.punchItem(x.id), was = item && (item.status || "todo");
    if (!s || !item || s === was){ cancel(); return; }
    if (x.clone && !reduce()){ var r = x.ph.getBoundingClientRect(), c = x.clone.getBoundingClientRect();
      try { await x.clone.animate([{ transform: "none" }, { transform: "translate(" + (r.left - c.left) + "px," + (r.top - c.top) + "px)", rotate: "0deg", scale: "1" }], { duration: DROP_MS, easing: DROP_EASE, fill: "forwards" }).finished; } catch(e){} }
    clean(); say(titleOf(x.card) + " moved to " + labelOf(s) + ".");
    await H.pSet(x.id, { status: s, doneAt: s === "done" ? today() : "" }, "Moved to " + labelOf(s));
    H.renderPunch();
    var again = document.querySelector('.pcard[data-p-open="' + CSS.escape(x.id) + '"]'); if (again && x.keyboard) again.focus();
  }
  function cancel(){
    if (!d) return; var x = d;
    if (x.keyboard){ var before = snapshot([x.target, x.from]); placeIn(x.from, x.id, x.card); play(before); }
    clean(); if (x.keyboard){ x.card.focus(); say("Move cancelled."); }
  }

  /* ---- pointer: mouse moves 6px, or a finger holds 250 ms ---- */
  function start(p, e){
    var card = p.card, r = card.getBoundingClientRect(), from = colOf(card);
    var clone = card.cloneNode(true); clone.removeAttribute("tabindex"); clone.classList.add("pdrag-lifted"); clone.setAttribute("aria-hidden", "true");
    clone.style.width = r.width + "px"; clone.style.left = r.left + "px"; clone.style.top = r.top + "px";
    var ph = document.createElement("div"); ph.className = "pcard-ph"; ph.style.height = r.height + "px";
    document.body.appendChild(clone);
    d = { id: card.dataset.pOpen, card: card, from: from, target: null, clone: clone, ph: ph, dx: p.x - r.left, dy: p.y - r.top, x: e.clientX, y: e.clientY, raf: 0 };
    H.dragS = { board: true }; document.body.classList.add("p-dragging");
    card.parentNode.insertBefore(ph, card); card.classList.add("pdrag-src");
    d.target = from; from.classList.add("pdrop-over");
    if (navigator.vibrate && p.touch) try { navigator.vibrate(8); } catch(err){}
    var loop = function(){ if (!d || d.keyboard) return;
      var m = 70, y = d.y; if (y < m) scrollBy(0, -Math.ceil((m - y) / 4)); else if (y > innerHeight - m) scrollBy(0, Math.ceil((y - innerHeight + m) / 4));
      var col = colOf(document.elementFromPoint(d.x, d.y)); if (col) { var b = bodyOf(col), br = b.getBoundingClientRect();
        if (d.y < br.top + 40) b.scrollTop -= 8; else if (d.y > br.bottom - 40) b.scrollTop += 8; target(col); }
      d.raf = requestAnimationFrame(loop); };
    d.raf = requestAnimationFrame(loop);
    say("Picked up " + titleOf(card) + ". Drop it on a column.");
  }
  document.addEventListener("pointerdown", function(e){
    var card = e.target.closest && e.target.closest(".pboard .pcard"); if (!card || d) return;
    if (e.button !== 0 || e.target.closest("button, a, input, select, textarea, label")) return;
    var touch = e.pointerType === "touch";
    pending = { card: card, x: e.clientX, y: e.clientY, touch: touch, id: e.pointerId, timer: 0 };
    if (touch) pending.timer = setTimeout(function(){ if (pending) { var p = pending; pending = null; start(p, { clientX: p.x, clientY: p.y }); } }, 250);
  }, true);
  document.addEventListener("pointermove", function(e){
    if (pending){
      var dist = Math.hypot(e.clientX - pending.x, e.clientY - pending.y);
      if (pending.touch){ if (dist > 8){ clearTimeout(pending.timer); pending = null; } return; }
      if (dist > 6){ var p = pending; pending = null; start(p, e); }
    }
    if (!d || d.keyboard) return;
    d.x = e.clientX; d.y = e.clientY;
    d.clone.style.left = (e.clientX - d.dx) + "px"; d.clone.style.top = (e.clientY - d.dy) + "px";
  }, true);
  /* while a finger drags a card, the page must not scroll under it */
  document.addEventListener("touchmove", function(e){ if (d && !d.keyboard) e.preventDefault(); }, { passive: false, capture: true });
  var up = function(e){
    if (pending){ clearTimeout(pending.timer); pending = null; return; }
    if (!d || d.keyboard) return;
    suppressClick = window.__ubDropAt = Date.now();
    if (e.type === "pointercancel") cancel(); else commit();
  };
  document.addEventListener("pointerup", up, true); document.addEventListener("pointercancel", up, true);
  document.addEventListener("contextmenu", function(e){ if (d || (pending && pending.touch)) e.preventDefault(); }, true);
  document.addEventListener("click", function(e){ if (Date.now() - suppressClick < 80 && e.target.closest && e.target.closest(".pboard")){ e.preventDefault(); e.stopPropagation(); } }, true);

  /* ---- keyboard ---- */
  document.addEventListener("keydown", function(e){
    if (d && !d.keyboard && e.key === "Escape"){ e.preventDefault(); cancel(); return; }
    var card = e.target.closest && e.target.closest(".pboard .pcard"); if (!card) return;
    var k = e.key;
    if (!d && k === "Enter" && e.target === card){ e.preventDefault(); card.click(); return; }   /* Enter opens it, like a click */
    if (!d && k === " " && e.target === card){ e.preventDefault(); e.stopPropagation();
      d = { id: card.dataset.pOpen, card: card, from: colOf(card), target: colOf(card), keyboard: true };
      H.dragS = { board: true }; card.classList.add("kb-picked"); d.target.classList.add("pdrop-over");
      say("Picked up " + titleOf(card) + ", in " + labelOf(d.target.dataset.pCol) + ". Use the arrow keys to choose a column, then Space to drop, or Escape to cancel.");
      return; }
    if (!d || !d.keyboard || d.card !== card) return;
    if (k === " " || k === "Enter"){ e.preventDefault(); e.stopPropagation(); commit(); return; }
    if (k === "Escape"){ e.preventDefault(); e.stopPropagation(); cancel(); return; }
    var dir = (k === "ArrowLeft" || k === "ArrowUp") ? -1 : (k === "ArrowRight" || k === "ArrowDown") ? 1 : 0; if (!dir) return;
    e.preventDefault(); e.stopPropagation();
    var cols = [].slice.call(document.querySelectorAll(".pboard [data-p-col]")), i = cols.indexOf(d.target), j = i + dir;
    if (j < 0 || j >= cols.length) return;
    target(cols[j]); say(labelOf(cols[j].dataset.pCol) + ".");
  }, true);
})();`;
