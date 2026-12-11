// The "Budget line" type-ahead (owner request 2026-12-11: "a bar that allows me to type in something as well if it's
// not there … as I type them in and save them, maybe just add them to the list"; DATA-MAP §8an "Budget line names").
// One copy, as plain browser JavaScript (the same pattern as budgetlink-core.ts), run by:
//   - the Hub page (src/hub/budgetlink.ts): Set up budget's rows, "Not on a line yet" Assign, the Hub's proposal form;
//   - Estimate / Takeoff (src/hub/estimator.ts): the proposal form, and the "Upload a completed takeoff" dialog
//     (src/hub/takeoffimport.ts);
//   - the server (src/app/api/hub/budget/lines/route.ts: the add / forget rules) and the unit tests
//     (scripts/linepick.test.mjs).
// LP_CORE_JS: rules only (no records): name clean-up, Title Case, the matching key (case and accents ignored, "&" =
// "and", the same as budgetlink-core's norm), the suggestions list, the new line's id, the company list, and
// planAdd (what the server does with "+ Add"). LP_UI_JS: the combobox itself (createElement / textContent only:
// security scan check 11). It sits on top of the form's own <select> (kept, visually hidden, so every form reads and
// saves exactly as before) and sets that select's value and fires "input" + "change" like a person picking.
// Motion (docs/design/MOTION.md): typing is the "many times a minute" tier: the list appears instantly; rows only
// change colour (mouse hover only) with the motion tokens.
export const LP_CORE_JS = String.raw`
var LP = (function(){
  "use strict";
  var MAX = 80, LIST_MAX = 500;
  // little words that stay lower case inside a name (English and Spanish), never the first word
  var SMALL = {a:1, an:1, and:1, as:1, at:1, by:1, for:1, in:1, of:1, on:1, or:1, the:1, to:1, with:1,
    de:1, del:1, el:1, la:1, las:1, los:1, y:1, e:1, o:1, u:1, en:1, con:1, para:1, por:1};
  function s(v){ return typeof v === "string" ? v : typeof v === "number" ? String(v) : ""; }
  function arr(v){ return Array.isArray(v) ? v : []; }
  // what a person typed, tidied: one line, no control or invisible characters, single spaces
  function clean(v){ return s(v).normalize("NFC").replace(/[\u0000-\u001f\u007f-\u009f\u00ad\u200b-\u200f\u2028-\u202e\u2060-\u2064\ufeff]/g, " ").replace(/\s+/g, " ").trim(); }
  // the matching key: lower case, no accents, "&" and "and" dropped, punctuation = space (budgetlink-core's norm)
  function key(v){ return s(v).toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/&/g, " ").replace(/[^a-z0-9]+/g, " ")
    .replace(/\band\b/g, " ").replace(/\s+/g, " ").trim(); }
  function cap(w){ return w.charAt(0).toUpperCase() + w.slice(1).toLowerCase(); }
  // Title Case: "garage doors" → "Garage Doors"; "doors and windows" → "Doors and Windows"; acronyms and mixed-case
  // words stay ("HVAC", "AV", "McNeil"); ALL CAPS typing is calmed down ("GARAGE DOORS" → "Garage Doors"; 2-letter
  // words stay: "GC FEE" → "GC Fee"). Parts joined by "/" or "-" each get a capital ("doors/windows" → "Doors/Windows").
  function titleCase(v){
    var t = clean(v), letters = t.replace(/[^A-Za-z\u00c0-\u024f]/g, ""), shout = letters.length > 3 && letters === letters.toUpperCase();
    var parts = t.split(/([\s\/-]+)/), firstWord = true;
    for (var i = 0; i < parts.length; i += 2){
      var w = parts[i], sep = i ? parts[i - 1] : "";
      if (!w) continue;
      var l = w.replace(/[^A-Za-z\u00c0-\u024f]/g, "");
      var lower = w.toLowerCase(), afterJoin = /[\/-]/.test(sep);
      if (!l) { firstWord = false; continue; }
      if (shout) w = l.length <= 2 ? w : (!firstWord && !afterJoin && SMALL[lower] ? lower : cap(w));
      else if (l.length >= 2 && l === l.toUpperCase()) w = w;                      // an acronym
      else if (/[A-Z\u00c0-\u00de]/.test(l.slice(1)) ) w = w;                       // McNeil, iPad
      else if (!firstWord && !afterJoin && SMALL[lower]) w = lower;
      else w = cap(w);
      parts[i] = w; firstWord = false;
    }
    return parts.join("");
  }
  // private.no_c3 (0021), rule for rule (also src/lib/estimator/takeoff-import.ts): card / bank / tax-ID shapes
  // (built when first needed, inside try: an old phone browser without look-behind just skips the check; the server
  // and the database check again)
  var C3 = null, WB = "(?<![A-Za-z0-9_])", WE = "(?![A-Za-z0-9_])";
  function c3(){
    if (C3) return C3;
    try {
      C3 = [new RegExp(WB + "[0-9]{3}-[0-9]{2}-[0-9]{4}" + WE), new RegExp(WB + "[0-9]{2}-[0-9]{7}" + WE),
        new RegExp(WB + "[0-9](?:[ -]?[0-9]){12,18}" + WE),
        new RegExp(WB + "(?:routing|rtn|aba|transit|account(?:\\s*(?:no|num|number|#))?|acct|a/c|dda|iban|swift|bic|beneficiary|ssn|social security|ein|tin|tax ?id|taxpayer|federal tax|fein|wire to|ach to|ach)(?![a-z])(?:(?!" + WB + "(?:invoice|inv|po|ref|order|job|check|ck)" + WE + ")[^0-9]){0,60}[0-9][0-9 .-]{3,34}[0-9]", "i"),
        new RegExp(WB + "[A-Z]{2}[0-9]{2}(?: ?[A-Z0-9]{4}){3,7}"), new RegExp(WB + "([0-9]{9})" + WE, "g")];
    } catch(e){ C3 = []; }
    return C3;
  }
  function routing(d){ var p = Number(d.slice(0, 2)); if (!((p >= 0 && p <= 12) || (p >= 21 && p <= 32) || (p >= 61 && p <= 72) || p === 80)) return false;
    var n = d.split("").map(Number); return (3 * (n[0] + n[3] + n[6]) + 7 * (n[1] + n[4] + n[7]) + (n[2] + n[5] + n[8])) % 10 === 0; }
  function noC3(v){
    var t = s(v), m, r = c3();
    if (!r.length) return true;
    if (r.slice(0, 5).some(function(x){ return x.test(t); })) return false;
    var re = new RegExp(r[5].source, "g");
    while ((m = re.exec(t))) if (routing(m[1])) return false;
    return true;
  }
  // a typed name → {name} (Title Case) or {error: "empty" | "long" | "c3"}
  function checkName(v){
    var c = clean(v);
    if (!c || !/[A-Za-z0-9\u00c0-\u024f]/.test(c)) return {error:"empty"};
    if (c.length > MAX) return {error:"long"};
    if (!noC3(c)) return {error:"c3"};
    return {name:titleCase(c)};
  }
  // a line's own name (without its code), for matching
  function lineName(c){ return c && typeof c === "object" ? s(c.name) || s(c.id) : ""; }
  // the project's line with that name (case, accents and "&"/"and" ignored), or null
  function findLine(lines, name){
    var k = key(name); if (!k) return null;
    var l = arr(lines);
    for (var i = 0; i < l.length; i++) if (l[i] && typeof l[i] === "object" && key(lineName(l[i])) === k) return l[i];
    return null;
  }
  // a new line's id: stable (kept for good once saved), "u-" + the name's words, unique on the project
  var ID = /^[A-Za-z0-9_.~:@+-]{1,80}$/;
  function newId(name, lines){
    var ids = {}; arr(lines).forEach(function(c){ if (c && c.id != null) ids[s(c.id)] = true; });
    var base = "u-" + key(name).replace(/ /g, "-").slice(0, 40).replace(/-+$/, "");
    if (base === "u-") base = "u-line";
    if (!ids[base] && ID.test(base)) return base;
    for (var n = 2; n < 10000; n++) if (!ids[base + "-" + n]) return base + "-" + n;
    return base + "-" + Date.now().toString(36);
  }
  // the company list (Hub record ops/budget-line-names: {names: [...], updatedAt}): names only, tidied, once each
  function namesOf(doc){
    var out = [], seen = {};
    arr(doc && doc.names).forEach(function(n){ if (typeof n !== "string") return; var c = clean(n), k = key(c); if (!k || c.length > MAX || seen[k] || out.length >= LIST_MAX) return; seen[k] = true; out.push(c); });
    return out;
  }
  function sortNames(l){ return l.slice().sort(function(a, b){ return key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0; }); }
  // → {names, added, full}; a name already on the list (any case) is not added twice
  function addName(list, name){
    var l = namesOf({names:list}), c = clean(name), k = key(c);
    if (!k || c.length > MAX) return {names:l, added:false, full:false};
    if (l.some(function(x){ return key(x) === k; })) return {names:l, added:false, full:false};
    if (l.length >= LIST_MAX) return {names:l, added:false, full:true};
    return {names:sortNames(l.concat([c])), added:true, full:false};
  }
  function removeName(list, name){
    var l = namesOf({names:list}), k = key(name), out = l.filter(function(x){ return key(x) !== k; });
    return {names:out, removed:out.length !== l.length};
  }
  // does an entry match what was typed? every typed word is found in it (case, accents, "&" ignored)
  function hits(label, qk){
    if (!qk) return true;
    var k = " " + key(label) + " ";
    return qk.split(" ").every(function(w){ return k.indexOf(" " + w) >= 0 || k.indexOf(w) >= 0; });
  }
  function starts(label, qk){ return (" " + key(label)).indexOf(" " + qk) === 0; }
  // The list under the box. o: {lines: [{id, label, name}] (the project's lines; label may carry a code),
  //   fixed: [{id, label}] (choices that aren't lines: "Not on a line yet", "Suggest from the trades"),
  //   names: the company list, q: what was typed ("" = show everything), bank, canAdd}
  // → {items: [{kind: "fixed"|"line"|"list"|"add", id?, label, name?}] ("add" last, only when no line or list name
  //    matches), bank: true when "+ Add" is replaced by the
  //    bank note, exact: what was typed is already a line or a list name}
  function suggest(o){
    var qk = key(o.q), lines = arr(o.lines), items = [];
    var onProject = {}; lines.forEach(function(l){ onProject[key(l.name || l.label)] = true; });
    if (!qk) arr(o.fixed).forEach(function(f){ items.push({kind:"fixed", id:s(f.id), label:s(f.label)}); });
    else arr(o.fixed).forEach(function(f){ if (hits(f.label, qk)) items.push({kind:"fixed", id:s(f.id), label:s(f.label)}); });
    var ls = lines.filter(function(l){ return hits(l.label, qk) || hits(l.name, qk); });
    if (qk) ls = ls.filter(function(l){ return starts(l.name || l.label, qk); }).concat(ls.filter(function(l){ return !starts(l.name || l.label, qk); }));
    ls.forEach(function(l){ items.push({kind:"line", id:s(l.id), label:s(l.label || l.name), name:s(l.name || l.label)}); });
    // a bank-budget project takes no new lines, so names from the company list aren't offered there either
    var ns = o.bank ? [] : namesOf({names:o.names}).filter(function(n){ return !onProject[key(n)] && hits(n, qk); });
    ns = sortNames(ns);
    if (qk) ns = ns.filter(function(n){ return starts(n, qk); }).concat(ns.filter(function(n){ return !starts(n, qk); }));
    ns.forEach(function(n){ items.push({kind:"list", label:n, name:n}); });
    var exact = !!qk && (lines.some(function(l){ return key(l.name || l.label) === qk; }) || namesOf({names:o.names}).some(function(n){ return key(n) === qk; }));
    var c = checkName(o.q), bank = false;
    // "+ Add" only when nothing matches (owner: "if it's not there"), so a near-duplicate isn't one tap away
    var matched = items.some(function(it){ return it.kind === "line" || it.kind === "list"; });
    if (qk && !exact && !matched && c.name){
      if (o.bank) bank = true;
      else if (o.canAdd) items.push({kind:"add", label:c.name, name:c.name});
    }
    return {items:items, bank:bank, exact:exact};
  }
  // What the server does with "+ Add" (src/app/api/hub/budget/lines): o: {project (the record's data), defaults (the
  // Hub's default lines, for a project that never saved its own), name, bank}
  // → {error} | {existed: true, line} (already a line: nothing to add) | {existed: false, line, categories} (save these)
  function planAdd(o){
    var c = checkName(o.name); if (c.error) return {error:c.error};
    var p = o.project && typeof o.project === "object" ? o.project : {};
    var cats = Array.isArray(p.categories) ? p.categories : arr(o.defaults);
    var have = findLine(cats, c.name);
    if (have) return {existed:true, line:{id:s(have.id), name:lineName(have)}};
    if (o.bank) return {error:"bank"};
    var line = {id:newId(c.name, cats), name:c.name, code:"", group:"", note:"", budget:0};
    return {existed:false, line:line, categories:cats.concat([line])};
  }
  return {MAX:MAX, LIST_MAX:LIST_MAX, clean:clean, key:key, titleCase:titleCase, noC3:noC3, checkName:checkName, findLine:findLine, newId:newId,
    namesOf:namesOf, addName:addName, removeName:removeName, hits:hits, suggest:suggest, planAdd:planAdd};
})();
`;

// The combobox. Needs LP (above). window-free except for document; one instance per <select>.
//   UBLinePick.enhance(select, o) → {sync, refresh, input, addOption}
//   o: {words, lines() → [{id, name, code}] (the project's lines; else read from the select's options),
//       names() → company list, bank() → bool, canAdd() → bool, canForget() → bool,
//       add(name) → Promise<{id, name, label?}>, forget(name) → Promise, onAdded(line), beforeOpen(), say(text)}
//   UBLinePick.addLine(ref, name) / forgetName(name): the website's /api/hub/budget/lines (the server checks everything).
export const LP_UI_JS = String.raw`
var UBLinePick = (function(){
  "use strict";
  var seq = 0;
  function mk(tag, cls, text){ var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = String(text); return e; }
  function fill(t, v){ return String(t || "").replace(/\{(\w+)\}/g, function(m, x){ return v && Object.prototype.hasOwnProperty.call(v, x) ? String(v[x]) : m; }); }
  function post(body){
    return fetch("/api/hub/budget/lines", {method:"POST", credentials:"same-origin", headers:{"content-type":"application/json"}, body:JSON.stringify(body)})
      .then(function(r){ return r.json().catch(function(){ return {}; }).then(function(j){ if (!r.ok){ var e = new Error(j && j.error || "Couldn't save that. Please try again."); e.code = j && j.code; throw e; } return j; }); });
  }
  function addLine(ref, name){ return post({action:"add", project:ref, name:name}); }
  function forgetName(name){ return post({action:"forget", name:name}); }
  function enhance(sel, o){
    if (!sel || sel.tagName !== "SELECT") return null;
    if (sel.__ublp) return sel.__ublp;
    o = o || {};
    var W = o.words || {}, id = "ublp" + (++seq) + "-" + Math.random().toString(36).slice(2, 6);
    var wrap = mk("div", "ublp"), input = document.createElement("input"), list = mk("ul", "ublp-list"), note = mk("p", "ublp-bank"), live = mk("div", "ublp-sr");
    input.type = "text"; input.className = "ublp-in " + (sel.className || "").replace(/\bublp-native\b/g, "");
    input.setAttribute("role", "combobox"); input.setAttribute("aria-autocomplete", "list"); input.setAttribute("aria-expanded", "false");
    input.setAttribute("aria-controls", id + "-l"); input.setAttribute("autocomplete", "off"); input.setAttribute("autocapitalize", "words");
    input.setAttribute("spellcheck", "false"); input.setAttribute("enterkeyhint", "done"); input.maxLength = 120;
    input.setAttribute("aria-label", sel.getAttribute("aria-label") || W.label || "Budget line");
    if (sel.id) input.id = sel.id + "-q";
    input.setAttribute("data-lp-for", sel.getAttribute("name") || sel.id || "");
    list.id = id + "-l"; list.setAttribute("role", "listbox"); list.setAttribute("aria-label", W.label || "Budget line"); list.hidden = true;
    note.id = id + "-n"; note.hidden = true; note.setAttribute("role", "note");
    live.setAttribute("aria-live", "polite"); live.setAttribute("role", "status");
    sel.parentNode.insertBefore(wrap, sel);
    wrap.appendChild(input); wrap.appendChild(sel); wrap.appendChild(list); wrap.appendChild(note); wrap.appendChild(live);
    sel.classList.add("ublp-native"); sel.setAttribute("data-native", ""); sel.setAttribute("tabindex", "-1"); sel.setAttribute("aria-hidden", "true");
    var items = [], act = -1, typed = false, busy = false, isOpen = false;
    function call(f, d){ try { return typeof f === "function" ? f() : d; } catch(e){ return d; } }
    function opts(){ return Array.prototype.slice.call(sel.options); }
    // the project's lines: from o.lines() when given (their own names, for matching), shown as the select labels them
    function model(){
      var byId = {}, ls = call(o.lines, null), fixed = [], lines = [];
      if (Array.isArray(ls)) ls.forEach(function(c){ if (c && c.id != null) byId[String(c.id)] = c; });
      opts().forEach(function(op){
        if (op.value === "" || op.value.charAt(0) === "~") fixed.push({id:op.value, label:op.textContent});
        else { var c = byId[op.value]; lines.push({id:op.value, label:op.textContent, name:c && c.name ? String(c.name) : op.textContent}); }
      });
      return {fixed:fixed, lines:lines};
    }
    function current(){ var op = sel.options[sel.selectedIndex]; return op || null; }
    function placeholder(){ var f = opts().filter(function(x){ return x.value === ""; })[0]; return f ? f.textContent : (W.choose || ""); }
    function sync(){
      if (busy) return;
      var op = current();
      input.value = op && op.value !== "" ? op.textContent : "";
      input.placeholder = placeholder() || W.type || "";
      input.disabled = sel.disabled; typed = false;
      if (isOpen) render();
    }
    function selectable(it){ return it && (it.kind === "fixed" || it.kind === "line" || it.kind === "list" || it.kind === "add"); }
    function render(){
      var m = model(), r = LP.suggest({lines:m.lines, fixed:m.fixed, names:call(o.names, []), q:typed ? input.value : "",
        bank:!!call(o.bank, false), canAdd:!!call(o.canAdd, false) && typeof o.add === "function"});
      items = r.items; list.textContent = "";
      var forget = !!call(o.canForget, false) && typeof o.forget === "function";
      items.forEach(function(it, i){
        var li = mk("li", "ublp-o ublp-k-" + it.kind); li.id = id + "-o" + i; li.setAttribute("role", "option");
        li.setAttribute("data-i", String(i));
        li.setAttribute("aria-selected", String((it.kind === "line" || it.kind === "fixed") && it.id === sel.value));
        if (it.kind === "add"){ li.appendChild(mk("span", "ublp-t", fill(W.add || '+ Add "{name}" as a new line', {name:it.name}))); }
        else {
          li.appendChild(mk("span", "ublp-t", it.label));
          if (it.kind === "list"){
            li.appendChild(mk("span", "ublp-tag", W.fromList || "from your list"));
            if (forget){ var x = mk("button", "ublp-x", "×"); x.type = "button"; x.tabIndex = -1; x.setAttribute("data-forget", it.name);
              x.setAttribute("aria-label", fill(W.forget || 'Remove "{name}" from your list', {name:it.name})); x.title = x.getAttribute("aria-label"); li.appendChild(x); }
          }
        }
        if (i === act) li.classList.add("act");
        list.appendChild(li);
      });
      if (!items.length){ var none = mk("li", "ublp-none", W.none || "No lines match"); none.setAttribute("role", "presentation"); list.appendChild(none); }
      note.hidden = !r.bank; note.textContent = r.bank ? (W.bank || "This project uses the bank's lines. Pick the closest one.") : "";
      if (r.bank) input.setAttribute("aria-describedby", note.id); else input.removeAttribute("aria-describedby");
      if (act >= 0 && items[act]) input.setAttribute("aria-activedescendant", id + "-o" + act); else input.removeAttribute("aria-activedescendant");
      if (typed) live.textContent = r.bank ? note.textContent : fill(W.count || "{n} suggestions", {n:items.length});
    }
    function open(){ if (isOpen || sel.disabled) return; call(o.beforeOpen); isOpen = true; list.hidden = false; input.setAttribute("aria-expanded", "true"); wrap.classList.add("on"); render(); }
    function close(restore){ isOpen = false; list.hidden = true; note.hidden = true; act = -1; input.setAttribute("aria-expanded", "false"); input.removeAttribute("aria-activedescendant"); wrap.classList.remove("on"); if (restore) sync(); }
    function move(d){
      if (!isOpen) open();
      if (!items.length) return;
      var n = items.length, i = act;
      for (var k = 0; k < n; k++){ i = i < 0 ? (d > 0 ? 0 : n - 1) : (i + d + n) % n; if (selectable(items[i])) break; }
      act = i; render();
      var li = document.getElementById(id + "-o" + act); if (li && li.scrollIntoView) li.scrollIntoView({block:"nearest"});
    }
    function addOption(lineId, label){
      var op = opts().filter(function(x){ return x.value === lineId; })[0];
      if (!op){ op = document.createElement("option"); op.value = lineId; sel.appendChild(op); }
      op.textContent = label;
      return op;
    }
    function setVal(v){
      sel.value = v;
      try { sel.dispatchEvent(new Event("input", {bubbles:true})); sel.dispatchEvent(new Event("change", {bubbles:true})); } catch(e){}
      close(true);
    }
    function say(t){ live.textContent = t; if (typeof o.say === "function") try { o.say(t); } catch(e){} }
    function choose(it){
      if (!it || busy) return;
      if (it.kind === "fixed" || it.kind === "line") { setVal(it.id); return; }
      if (typeof o.add !== "function") return;
      busy = true; input.setAttribute("aria-busy", "true"); input.readOnly = true; wrap.classList.add("busy");
      live.textContent = fill(W.adding || "Adding {name}…", {name:it.name});
      close(false);
      Promise.resolve().then(function(){ return o.add(it.name, it.kind); }).then(function(r){
        busy = false; input.removeAttribute("aria-busy"); input.readOnly = false; wrap.classList.remove("busy");
        if (!r || r.id == null){ sync(); return; }
        addOption(String(r.id), String(r.label || r.name || it.name));
        setVal(String(r.id));
        say(fill(W.added || "{name} added to this project's lines", {name:r.name || it.name}));
        if (typeof o.onAdded === "function") try { o.onAdded(r); } catch(e){}
      }, function(err){
        busy = false; input.removeAttribute("aria-busy"); input.readOnly = false; wrap.classList.remove("busy");
        sync(); say((err && err.message) || W.cant || "Couldn't add that line.");
      });
    }
    function forgetIt(name){
      if (typeof o.forget !== "function") return;
      Promise.resolve().then(function(){ return o.forget(name); }).then(function(){ say(fill(W.forgotten || "{name} removed from your list", {name:name})); if (isOpen) render(); },
        function(err){ say((err && err.message) || W.cant || "Couldn't change the list."); });
    }
    input.addEventListener("focus", function(){ if (!busy){ try { input.select(); } catch(e){} } });
    input.addEventListener("click", function(){ if (!busy) open(); });
    input.addEventListener("input", function(){ if (busy) return; typed = true; if (!isOpen) open(); act = -1; render();
      if (input.value.trim()){ for (var i = 0; i < items.length; i++) if (selectable(items[i]) && items[i].kind !== "fixed"){ act = i; break; } render(); } });
    input.addEventListener("keydown", function(e){
      if (busy) { if (e.key === "Enter") e.preventDefault(); return; }
      if (e.key === "ArrowDown" || (e.key === "Down")){ e.preventDefault(); move(1); }
      else if (e.key === "ArrowUp" || e.key === "Up"){ e.preventDefault(); move(-1); }
      else if (e.key === "Enter"){ if (isOpen){ e.preventDefault(); if (act >= 0) choose(items[act]); else close(true); } }
      else if (e.key === "Escape" || e.key === "Esc"){ if (isOpen){ e.preventDefault(); e.stopPropagation(); close(true); } }
      else if (e.key === "Tab"){ if (isOpen) close(true); }
      else if (e.key === "Delete" && isOpen && act >= 0 && items[act] && items[act].kind === "list" && call(o.canForget, false)){ e.preventDefault(); forgetIt(items[act].name); }
    });
    input.addEventListener("blur", function(){ setTimeout(function(){ if (document.activeElement !== input && !busy && isOpen) close(true); else if (document.activeElement !== input && !busy && typed) sync(); }, 150); });
    list.addEventListener("mousedown", function(e){ e.preventDefault(); });
    list.addEventListener("click", function(e){
      var x = e.target.closest ? e.target.closest("[data-forget]") : null;
      if (x){ e.stopPropagation(); forgetIt(x.getAttribute("data-forget")); return; }
      var li = e.target.closest ? e.target.closest("li[data-i]") : null; if (!li) return;
      choose(items[Number(li.getAttribute("data-i"))]);
    });
    sel.addEventListener("change", function(){ if (!busy) sync(); });
    var api = {sync:sync, refresh:function(){ if (isOpen) render(); }, input:input, addOption:addOption, open:open, close:close};
    sel.__ublp = api; sync();
    return api;
  }
  return {enhance:enhance, addLine:addLine, forgetName:forgetName, fill:fill};
})();
`;

/** The type-ahead's look: the project-picker dark list (src/hub/selects.ts), tokens from docs/design/MOTION.md. */
export const LP_STYLE = `<style>
.ublp{position:relative;display:block;min-width:0;width:100%}
.ublp-native{position:absolute!important;left:0;bottom:0;width:1px!important;height:1px!important;min-height:0!important;opacity:0!important;pointer-events:none!important;overflow:hidden;margin:0!important;padding:0!important;border:0!important}
.ublp-in{width:100%;box-sizing:border-box;min-height:40px}
.ublp.busy .ublp-in{opacity:.6}
.ublp-list{position:absolute;left:0;right:0;top:calc(100% + 4px);z-index:450;margin:0;padding:4px;list-style:none;max-height:min(320px,50vh);overflow:auto;overscroll-behavior:contain;
 background:rgba(14,14,16,.97);color:#f3f2f0;border:1px solid rgba(255,255,255,.14);border-radius:12px;box-shadow:0 18px 48px rgba(0,0,0,.4);font-size:14px;line-height:1.3;text-align:left;min-width:220px}
.ublp-list[hidden],.ublp-bank[hidden]{display:none}
.ublp-o{display:flex;align-items:center;gap:8px;padding:9px 10px;border-radius:8px;cursor:pointer;transition:background-color var(--dur-press,120ms) var(--ease-out,cubic-bezier(0.23,1,0.32,1))}
.ublp-o.act{background:rgba(255,255,255,.14)}
@media (hover:hover) and (pointer:fine){.ublp-o:hover{background:rgba(255,255,255,.09)}}
.ublp-o .ublp-t{flex:1;min-width:0;overflow-wrap:anywhere}
.ublp-o[aria-selected="true"] .ublp-t{font-weight:600}
.ublp-o[aria-selected="true"] .ublp-t::after{content:" ✓";font-weight:600}
.ublp-k-fixed .ublp-t{color:rgba(255,255,255,.7)}
.ublp-k-add .ublp-t{color:#5ee69a;font-weight:600}
.ublp-tag{flex:none;font-size:11px;padding:1px 7px;border-radius:999px;background:rgba(255,255,255,.12);color:rgba(255,255,255,.78);white-space:nowrap}
.ublp-x{flex:none;width:28px;height:28px;border:0;border-radius:6px;background:transparent;color:inherit;opacity:.7;cursor:pointer;font-size:17px;line-height:1;padding:0;transition:background-color var(--dur-press,120ms) var(--ease-out,cubic-bezier(0.23,1,0.32,1))}
@media (hover:hover) and (pointer:fine){.ublp-x:hover{opacity:1;background:rgba(255,255,255,.14)}}
.ublp-none{padding:10px;color:rgba(255,255,255,.6);font-size:13px}
.ublp-bank{margin:6px 0 0;font-size:13px;line-height:1.35;padding:8px 10px;border-radius:8px;background:rgba(255,196,0,.12);border:1px solid rgba(255,196,0,.35);color:inherit}
.ublp-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);clip-path:inset(50%);white-space:nowrap}
@media (max-width:640px){.ublp-in{font-size:16px;min-height:44px}.ublp-list{position:static;margin-top:4px;max-height:45vh;min-width:0}.ublp-o{padding:12px;font-size:16px}.ublp-x{width:40px;height:40px}}
@media (prefers-reduced-motion:reduce){.ublp-o,.ublp-x{transition:none}}
@media print{.ublp-list{display:none}}
</style>`;

/** Both parts as one self-contained script that sets window.UBLP and window.UBLinePick (Estimate / Takeoff pages). */
export const LP_GLOBAL_JS = `(function(){${LP_CORE_JS}\n${LP_UI_JS}\nwindow.UBLP = LP; window.UBLinePick = UBLinePick;})();`;

/* eslint-disable @typescript-eslint/no-explicit-any */
// The same rules for server code and tests (one copy of the text above).
export const LP: any = new Function(LP_CORE_JS + "\nreturn LP;")();
