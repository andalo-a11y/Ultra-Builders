// Project Hub: moving and hiding boxes on the overview and company pages (owner 2026-12-06: reordering "is very
// glitchy… looks really bad"; "I should be able to toggle which content I see on each page").
// Research: docs/research/reorder-libraries.md. SortableJS (src/hub/sortable.ts) does the drag: the box follows the
// finger or mouse, a dashed outline shows where it will land, and the other boxes slide out of the way before you let
// go. Keyboard: focus the ⋮⋮ handle, Enter or Space picks up, arrows move, Enter drops, Escape puts it back.
// "Customize layout" shows a Show/Hide button on every box, Reset and Done. Order and hidden boxes are saved in this
// browser only (as the order already was), per project page and for the company page.
// Runs after the Hub page's own script, through the hooks it exposes as window.__hubAPI (dragS, dragPending,
// loadOrder, saveOrder, orderKey, render, toast, pid, COMPANY). The page fix "layout-engine" in scripts/hub-page-fixes.mjs replaces the old drag code and
// calls window.hubLayout.attach() after each render.
export const LAYOUT_STYLE = `<style>
/* dashed "skeleton" where the box will land: same size, contents hidden */
body .box.dnd-ph{border:2px dashed rgba(94,230,154,.85)!important;background:rgba(94,230,154,.07)!important;box-shadow:none!important;transform:none!important}
body .box.dnd-ph>*{visibility:hidden}
/* the box under your finger: lifted, slight tilt */
body .box.dnd-lifted{opacity:1!important;background:rgba(24,23,26,.98)!important;backdrop-filter:none;box-shadow:0 30px 60px -18px rgba(0,0,0,.8),0 0 0 2px rgba(106,168,255,.6)!important;rotate:.6deg;scale:1.02;cursor:grabbing;transition:scale var(--dur-press,120ms) var(--ease-out,ease-out)}
body.is-dragging{user-select:none;-webkit-user-select:none;cursor:grabbing}
body .grip{touch-action:none;width:34px;height:34px;color:rgba(255,255,255,.6)}
body .grip:hover,body .grip:focus-visible{color:#fff;background:rgba(255,255,255,.1)}
body .grip:focus-visible{outline:2px solid rgba(106,168,255,.9);outline-offset:1px}
/* keyboard: picked-up box */
body .box.kb-picked{outline:2px dashed rgba(94,230,154,.9);outline-offset:3px;box-shadow:0 24px 50px -20px rgba(0,0,0,.8)!important}
/* hidden boxes: gone, except while customizing (then dimmed, dashed, with "Show") */
body .box.lay-hidden{display:none!important}
body .lay-editing .box.lay-hidden{display:flex!important;height:auto!important;opacity:.45;border-style:dashed!important}
body .lay-editing .box.lay-hidden>:not(.panel-head){display:none}
.lay-eye{display:none;margin-left:auto;flex:none;border:1px solid rgba(255,255,255,.25);background:rgba(14,14,16,.92);color:#fff;border-radius:999px;padding:4px 12px;font:inherit;font-size:12.5px;font-weight:600;cursor:pointer}
.lay-eye[aria-pressed=false]{background:rgba(94,230,154,.16);border-color:rgba(94,230,154,.6)}
body .lay-editing .lay-eye{display:inline-flex}
body .lay-editing .box .box-open{display:none}
.lay-bar{display:flex;justify-content:flex-end;align-items:center;gap:8px;flex-wrap:wrap;margin:0 0 10px}
.lay-bar .lay-tip{display:none;margin-right:auto;font-size:13px;color:rgba(255,255,255,.8);background:rgba(18,18,20,.9);border-radius:10px;padding:6px 10px}
.lay-bar.on .lay-tip{display:block}
.lay-bar .lay-reset,.lay-bar .lay-done{display:none}
.lay-bar.on .lay-reset,.lay-bar.on .lay-done{display:inline-flex}
.lay-bar.on .lay-edit{display:none}
.lay-done{background:#5ee69a!important;border-color:#5ee69a!important;color:#062b16!important;font-weight:700}
.lay-live{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
@media (prefers-reduced-motion:reduce){body .box.dnd-lifted{rotate:none;scale:none;transition:none}}
</style>`;

export const LAYOUT_SCRIPT = `(function(){
  var H = window.__hubAPI; if (typeof Sortable === "undefined" || !H) return;
  // plan-spanish step 2: shown words from the Hub word list (keys hub.lay.*); screen-reader announcements stay English
  var W = function(k, v){ return window.UBL ? window.UBL("hub.lay." + k, v) : k; };
  var reduce = function(){ return matchMedia("(prefers-reduced-motion: reduce)").matches; };
  var MOVE_MS = 220, EASE = "cubic-bezier(0.77, 0, 0.175, 1)";   /* = --dur-move / --ease-in-out in globals.css */
  var hideKey = function(id){ return "ubp-hide-" + id; };
  function loadHidden(id){ try { var a = JSON.parse(localStorage.getItem(hideKey(id)) || "null") || (id !== H.COMPANY ? JSON.parse(localStorage.getItem(hideKey("_lastproj")) || "null") : null); return Array.isArray(a) ? a : []; } catch(e){ return []; } }
  function saveHidden(id, keys){ try { localStorage.setItem(hideKey(id), JSON.stringify(keys)); if (id !== H.COMPANY) localStorage.setItem(hideKey("_lastproj"), JSON.stringify(keys)); } catch(e){} }
  var editing = {};                                         /* page id -> customizing? */
  var live = document.createElement("div"); live.className = "lay-live"; live.setAttribute("aria-live", "polite"); document.body.appendChild(live);
  var say = function(t){ live.textContent = ""; setTimeout(function(){ live.textContent = t; }, 30); };
  var titleOf = function(box){ var h = box.querySelector("h2"); return (h && h.textContent.trim()) || "box"; };
  var keysOf = function(wrap){ return [].slice.call(wrap.children).map(function(k){ return k.dataset.key; }).filter(Boolean); };
  var boxesOf = function(wrap){ return [].slice.call(wrap.children).filter(function(k){ return k.classList.contains("box") && (wrap.classList.contains("lay-editing") || !k.classList.contains("lay-hidden")); }); };
  function finish(){ document.body.classList.remove("is-dragging"); H.dragS = null; if (H.dragPending){ H.dragPending = false; H.render(); } }

  /* FLIP for keyboard moves: measure, move, animate from the old spot (tokens' timing) */
  function flipMove(wrap, mutate){
    var kids = [].slice.call(wrap.children), before = new Map(kids.map(function(k){ return [k, k.getBoundingClientRect()]; }));
    mutate();
    if (reduce()) return;
    kids.forEach(function(k){ var a = before.get(k), b = k.getBoundingClientRect(), dx = a.left - b.left, dy = a.top - b.top;
      if (dx || dy) k.animate([{ transform: "translate(" + dx + "px," + dy + "px)" }, { transform: "none" }], { duration: MOVE_MS, easing: EASE }); });
  }

  function bar(wrap, id){
    var b = wrap.previousElementSibling;
    if (!b || !b.classList.contains("lay-bar")){
      b = document.createElement("div"); b.className = "lay-bar";
      b.innerHTML = '<span class="lay-tip">' + W("tip") + '</span>'
        + '<button class="btn btn-sm lay-reset" type="button">' + W("reset") + '</button>'
        + '<button class="btn btn-sm lay-edit" type="button" aria-pressed="false">' + W("customize") + '</button>'
        + '<button class="btn btn-sm lay-done" type="button">' + W("done") + '</button>';
      wrap.parentNode.insertBefore(b, wrap);
    }
    b.dataset.id = id; b.classList.toggle("on", !!editing[id]);
    b.querySelector(".lay-edit").setAttribute("aria-pressed", editing[id] ? "true" : "false");
    return b;
  }

  function attach(wrap, id){
    if (!wrap) return;
    var hidden = loadHidden(id);
    wrap.dataset.layId = id;
    wrap.classList.toggle("lay-editing", !!editing[id]);
    bar(wrap, id);
    [].slice.call(wrap.children).forEach(function(box){
      if (!box.classList.contains("box")) return;
      var key = box.dataset.key, off = !!key && hidden.indexOf(key) >= 0;
      box.classList.toggle("lay-hidden", off);
      var g = box.querySelector(".grip");
      if (g){ var t = titleOf(box); g.setAttribute("aria-label", W("moveAria", {t: t})); g.title = W("drag"); }
      var head = box.querySelector(".panel-head");
      if (head && key){
        var eye = head.querySelector(".lay-eye");
        if (!eye){ eye = document.createElement("button"); eye.type = "button"; eye.className = "lay-eye"; head.appendChild(eye); }
        eye.setAttribute("aria-pressed", off ? "false" : "true");
        eye.textContent = off ? W("show") : W("hide");
        eye.setAttribute("aria-label", W(off ? "showAria" : "hideAria", {t: titleOf(box)}));
      }
    });
    if (wrap._sortable) return;
    wrap._sortable = Sortable.create(wrap, {
      handle: ".grip", draggable: ".box", filter: ".lay-eye", preventOnFilter: false,
      forceFallback: true, fallbackOnBody: true, fallbackTolerance: 4,
      animation: reduce() ? 0 : MOVE_MS, easing: EASE,
      ghostClass: "dnd-ph", fallbackClass: "dnd-lifted", chosenClass: "dnd-chosen",
      scroll: true, bubbleScroll: true, scrollSensitivity: 90, scrollSpeed: 14,
      onStart: function(){ H.dragS = { sortable: true }; document.body.classList.add("is-dragging"); },
      onEnd: function(e){
        var w = e.from, changed = e.oldIndex !== e.newIndex;
        if (changed){ H.saveOrder(w.dataset.layId, keysOf(w)); H.toast(W("saved")); say(titleOf(e.item) + " moved."); }
        finish();
      }
    });
  }

  /* Customize layout / Done / Reset / Show-Hide */
  document.addEventListener("click", function(e){
    var t = e.target.closest && e.target.closest(".lay-edit, .lay-done, .lay-reset, .lay-eye"); if (!t) return;
    e.preventDefault(); e.stopPropagation();
    if (t.classList.contains("lay-eye")){
      var box = t.closest(".box"), wrap = box.parentElement, id = wrap.dataset.layId, key = box.dataset.key, h = loadHidden(id);
      var off = h.indexOf(key) < 0; h = h.filter(function(k){ return k !== key; }); if (off) h.push(key);
      saveHidden(id, h); attach(wrap, id); say(titleOf(box) + (off ? " hidden." : " shown."));
      var again = box.querySelector(".lay-eye"); if (again) again.focus();
      return;
    }
    var b = t.closest(".lay-bar"), id2 = b.dataset.id, w2 = b.nextElementSibling;
    if (t.classList.contains("lay-edit")){ editing[id2] = true; attach(w2, id2); var d = b.querySelector(".lay-done"); if (d) d.focus(); return; }
    if (t.classList.contains("lay-done")){ editing[id2] = false; attach(w2, id2); var n = loadHidden(id2).length; H.toast(n ? W("savedHidden", {n: n}) : W("saved")); var ed = b.querySelector(".lay-edit"); if (ed) ed.focus(); return; }
    if (t.classList.contains("lay-reset")){
      try { localStorage.removeItem(H.orderKey(id2)); localStorage.removeItem(hideKey(id2)); if (id2 !== H.COMPANY){ localStorage.removeItem(H.orderKey("_lastproj")); localStorage.removeItem(hideKey("_lastproj")); } } catch(err){}
      H.toast(W("resetDone")); H.render();
    }
  }, true);

  /* keyboard moving on the ⋮⋮ handle */
  var kb = null;
  function drop(save){
    if (!kb) return; var k = kb; kb = null;
    k.box.classList.remove("kb-picked"); k.grip.setAttribute("aria-pressed", "false");
    if (save){ if (keysOf(k.wrap).join() !== k.start.join()){ H.saveOrder(k.wrap.dataset.layId, keysOf(k.wrap)); H.toast(W("saved")); } say(titleOf(k.box) + " dropped."); }
    else { flipMove(k.wrap, function(){ k.start.forEach(function(key){ var el = [].slice.call(k.wrap.children).find(function(c){ return c.dataset.key === key; }); if (el) k.wrap.appendChild(el); }); }); say("Move cancelled."); }
    k.grip.focus(); finish();
  }
  document.addEventListener("keydown", function(e){
    var g = e.target.closest && e.target.closest(".grip"); if (!g) return;
    var box = g.closest(".box"), wrap = box && box.parentElement; if (!wrap || !wrap.dataset.layId) return;
    var k = e.key;
    if (k === "Enter" || k === " "){
      e.preventDefault(); e.stopPropagation();
      if (!kb){ kb = { box: box, wrap: wrap, grip: g, start: keysOf(wrap) }; H.dragS = { keyboard: true };
        box.classList.add("kb-picked"); g.setAttribute("aria-pressed", "true");
        var list = boxesOf(wrap); say("Picked up " + titleOf(box) + ". Position " + (list.indexOf(box) + 1) + " of " + list.length + ". Use the arrow keys, then Enter to drop or Escape to cancel."); }
      else drop(true);
      return;
    }
    if (!kb || kb.box !== box) return;
    if (k === "Escape"){ e.preventDefault(); e.stopPropagation(); drop(false); return; }
    var dir = (k === "ArrowUp" || k === "ArrowLeft") ? -1 : (k === "ArrowDown" || k === "ArrowRight") ? 1 : 0; if (!dir) return;
    e.preventDefault(); e.stopPropagation();
    var list2 = boxesOf(wrap), i = list2.indexOf(box), j = i + dir; if (j < 0 || j >= list2.length) return;
    flipMove(wrap, function(){ if (dir < 0) list2[j].before(box); else list2[j].after(box); });
    g.focus(); box.scrollIntoView({ block: "nearest", behavior: reduce() ? "auto" : "smooth" });
    say(titleOf(box) + ", position " + (j + 1) + " of " + list2.length + ".");
  }, true);

  window.hubLayout = { attach: attach };
  [["#v-overview .boxes", function(){ return H.pid; }], ["#v-company .boxes", function(){ return H.COMPANY; }]].forEach(function(x){
    var w = document.querySelector(x[0]); if (w && w.children.length) attach(w, x[1]()); });
})();`;
