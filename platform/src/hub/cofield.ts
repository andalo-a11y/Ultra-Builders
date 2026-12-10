// "Changes": signed change orders for the field crew and subs, without prices (owner OK 2026-12-09; plan
// docs/plans/change-orders-field.md; migration 0041).
//  - Staff (field crew included): a "Changes" tab per project, in the Field group after Punch List. It lists the
//    project's signed (approved) change orders: number, what changed, signed date, whether work started, and the
//    drawings filed under that change order number. The list comes from co_field_list, which builds each row from a
//    short whitelist: amount, notes and the change order's own files never leave the database.
//  - Subs (portal): the same screen, only change orders whose "Affects:" lists their portal (co_portal_list).
//  - Owner / admin / office: an "Affects:" picker on the Change Orders form (subs with a portal on the project). The
//    database refuses the list from anyone else (trigger hub_docs_co_affects).
//  - "New": a number on the menu entry for signed changes this device hasn't shown yet (no phone notification).
// Before 0041 runs the API answers {off:true} and the tab stays hidden; a sub's portal menu has no "Changes" either.
// Added to the Hub page like the other tabs: each fix names the exact text it expects once; if the page changed, the
// Hub loads without this feature (withCoField returns the page unchanged) rather than break.
// No HTML from strings in the browser: everything is built with createElement / textContent (security scan check 11).
// Motion (docs/design/MOTION.md): only a quick colour change on hover, with the motion tokens (fallbacks = their values).

const STYLE = `<style>
.side-btn.ub-cof-off{display:none!important}
#v-cofield .ub-cof-list{display:flex;flex-direction:column;gap:12px}
#v-cofield .ub-cof-card{gap:8px;color:#fff}
#v-cofield .ub-cof-top{display:flex;flex-wrap:wrap;align-items:center;gap:8px}
#v-cofield .ub-cof-no{font-family:var(--mono);font-weight:700;font-size:13px;padding:2px 9px;border-radius:999px;background:#2a2930;color:#fff}
#v-cofield .ub-cof-new{font-size:11.5px;font-weight:700;padding:2px 9px;border-radius:999px;background:#5ee69a;color:#062b16}
#v-cofield .ub-cof-ok{font-size:11.5px;font-weight:600;padding:2px 9px;border-radius:999px;background:#15301F;color:#9be3b8}
#v-cofield .ub-cof-desc{font-size:15px;font-weight:600;line-height:1.4;overflow-wrap:anywhere;white-space:pre-wrap;margin:0}
#v-cofield .ub-cof-meta{font-size:12.5px;color:rgba(255,255,255,.8)}
#v-cofield .ub-cof-docs{display:flex;flex-direction:column;gap:6px;margin:0;padding:10px 12px;border-radius:8px;background:#141316;border:1px solid rgba(255,255,255,.12);list-style:none}
#v-cofield .ub-cof-docs b{font-size:12px;color:rgba(255,255,255,.75);font-weight:600}
#v-cofield .ub-cof-docs li{display:flex;flex-wrap:wrap;gap:6px 10px;align-items:center}
#v-cofield .ub-cof-docs a,#v-cofield .ub-cof-docs button{color:#9cc3ff;background:none;border:0;padding:0;font:inherit;cursor:pointer;text-decoration:underline;overflow-wrap:anywhere;text-align:left}
#v-cofield .ub-cof-msg{padding:18px 16px;margin:0;color:rgba(255,255,255,.85)}
#co-aff{display:flex;flex-direction:column;gap:6px}
#co-aff .ub-cof-hint{font-size:12px;color:rgba(255,255,255,.75)}
#co-aff .ub-cof-subs{display:flex;flex-direction:column;gap:0;border-radius:8px;background:#141316;border:1px solid rgba(255,255,255,.16);max-height:220px;overflow:auto}
#co-aff label{display:flex;align-items:center;gap:10px;min-height:44px;padding:8px 12px;border-top:1px solid rgba(255,255,255,.08);color:#fff;cursor:pointer;
  transition:background-color var(--dur-press,120ms) var(--ease-out,cubic-bezier(0.23,1,0.32,1))}
#co-aff label:first-child{border-top:0}
#co-aff label small{color:rgba(255,255,255,.7);margin-left:auto;font-size:12px}
#co-aff input{width:18px;height:18px;flex:none;accent-color:#5ee69a}
@media (hover:hover) and (pointer:fine){#co-aff label:hover{background:#222127}}
#co-aff .ub-cof-none{padding:12px;color:rgba(255,255,255,.8);font-size:13px}
@media (max-width:760px){#v-cofield .ub-cof-desc{font-size:14.5px}}
</style>`;

const ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 3.5h8l4 4v13H6z"/><path d="M14 3.5v4h4"/><path d="m9.5 14 2 2 3.5-4"/></svg>';

// The browser part, placed inside the page's main script (so it is part of the cached main file, no extra <script>).
const SCRIPT = `
/* ---------- Changes (signed change orders without prices; src/hub/cofield.ts, 0041) ---------- */
(function(){
"use strict";
var H = function(){ return window.__hubAPI || {}; };
var L = function(k, v, en){ var key = "hub.cof." + k, s = window.UBL ? window.UBL(key, v) : key; return s === key ? (en || k) : String(s); };
var GUEST = document.documentElement.classList.contains("ubg-html");
var LOC = function(){ return window.UB_LOCALE || "en-US"; };
var FILE = /^[0-9a-f]{32}$/;
var st = {pid:null, at:0, busy:false, rows:null, err:false, off:false, fresh:{}, drawn:""};
function mk(tag, cls, text){ var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = String(text); return e; }
function btn(){ return document.querySelector('.side-btn[data-tab="cofield"]'); }
function fdate(s){ var p = String(s || "").split("-"); if (p.length !== 3) return String(s || "");
  try { return new Date(+p[0], +p[1] - 1, +p[2]).toLocaleDateString(LOC(), {month:"short", day:"numeric", year:"numeric"}); } catch(e){ return String(s); } }
function no(n){ return n == null ? "CO" : /^[0-9]+$/.test(n) ? "CO-" + (n.length < 2 ? "0" + n : n) : String(n); }
function q(pid){
  if (!GUEST) return "/api/hub/cofield?project=" + encodeURIComponent(pid);
  var c = window.__ubCoQ; if (!c) return null;
  return "/api/portal/cofield?" + (c.as ? "as=" + encodeURIComponent(c.as) : "c=" + encodeURIComponent(c.c)) + "&project=" + encodeURIComponent(pid);
}
// "New": signed changes this device hasn't shown yet (per project; "ubp-" keys stay in memory in "Open as them")
// (a fingerprint per change order: id, signed date and a short hash of "what changed", so an edit shows as new again;
//  the text itself is never stored on the device)
function fp(r){ var t = String(r.description || ""), h = 5381; for (var i = 0; i < t.length; i++) h = ((h * 33) ^ t.charCodeAt(i)) >>> 0;
  return r.id + "|" + (r.approvedOn || "") + "|" + h.toString(36); }
function seen(pid){ try { var a = JSON.parse(localStorage.getItem("ubp-cof-seen:" + pid) || "[]"); return Array.isArray(a) ? a : []; } catch(e){ return []; } }
function markSeen(pid, rows){ try { localStorage.setItem("ubp-cof-seen:" + pid, JSON.stringify(rows.slice(0, 400).map(fp))); } catch(e){} }
function badge(){
  var b = btn(), c = document.getElementById("c-cof"); if (!b || !c) return;
  var s = st.rows ? seen(st.pid) : [], n = st.rows ? st.rows.filter(function(r){ return s.indexOf(fp(r)) < 0; }).length : 0;
  c.textContent = String(n); c.classList.toggle("zero", !n);
  if (n) b.setAttribute("title", L("nNew", {n:n}, n + " new")); else b.removeAttribute("title");
}
function load(pid, force){
  var url = q(pid); if (!url || st.busy || st.off) return;
  if (!force && st.pid === pid && Date.now() - st.at < 30000) return;
  if (st.pid !== pid){ st.pid = pid; st.rows = null; st.err = false; st.fresh = {}; st.drawn = ""; }
  st.busy = true;
  fetch(url, {credentials:"same-origin", cache:"no-store"}).then(function(r){ return r.json().catch(function(){ return {}; }).then(function(j){ return {ok:r.ok, j:j}; }); })
    .then(function(x){
      st.busy = false; st.at = Date.now(); if (st.pid !== pid) return;
      if (x.j && x.j.off){ st.off = true; var b0 = btn(); if (b0) b0.classList.add("ub-cof-off"); return; }
      if (!x.ok || !Array.isArray(x.j && x.j.rows)){ st.err = true; draw(); return; }
      st.err = false; st.rows = x.j.rows;
      var b = btn(); if (b) b.classList.remove("ub-cof-off");
      badge(); draw();
    }).catch(function(){ st.busy = false; st.at = Date.now(); st.err = true; draw(); });
}
// All Projects (Company View, owner 2026-12-10): show the Changes button there too, so the crew gets the combined list
// of signed change orders (src/hub/allprojects.ts). One read of the first project says whether 0041 has run.
var probed = false;
function probe(){
  if (GUEST || probed || st.off) return; probed = true;
  var s = document.getElementById("proj-sel"), o = s ? [].filter.call(s.options, function(x){ return x.value && !/^__/.test(x.value) && !/^\\+ ?Add/.test(x.textContent); })[0] : null;
  var url = o ? q(o.value) : ""; if (!url){ probed = false; return; }
  fetch(url, {credentials:"same-origin", cache:"no-store"}).then(function(r){ return r.json().catch(function(){ return {}; }).then(function(j){ return {ok:r.ok, j:j}; }); })
    .then(function(x){ var b = btn(); if (x.j && x.j.off){ st.off = true; if (b) b.classList.add("ub-cof-off"); return; }
      if (x.ok && Array.isArray(x.j && x.j.rows) && b) b.classList.remove("ub-cof-off"); })
    .catch(function(){ probed = false; });
}
function docList(pid, docs){
  var ul = mk("ul", "ub-cof-docs"); ul.appendChild(mk("b", null, L("drawings", null, "Drawings")));
  docs.forEach(function(d){
    var li = mk("li"), t = (d.title || L("drawings", null, "Drawings")) + (d.rev ? " · " + d.rev : "");
    var open = mk("button", null, t); open.type = "button";
    open.addEventListener("click", function(){ try { H().openAt(pid, "documents", d.id); } catch(e){} });
    li.appendChild(open);
    (Array.isArray(d.files) ? d.files : []).forEach(function(f){
      if (!f || !FILE.test(String(f.id))) return;
      var a = mk("a", null, f.name || "File"); a.href = "/_blob/" + f.id; a.target = "_blank"; a.rel = "noopener"; li.appendChild(a);
    });
    ul.appendChild(li);
  });
  return ul;
}
function draw(){
  var sec = document.getElementById("v-cofield"), pid = st.pid; if (!sec || sec.hidden || !pid) return;
  var key = JSON.stringify([pid, st.err, st.rows]); if (key === st.drawn) return; st.drawn = key;
  var s = seen(pid); (st.rows || []).forEach(function(r){ if (s.indexOf(fp(r)) < 0) st.fresh[r.id] = 1; });
  var frag = document.createDocumentFragment();
  var bar = mk("div", "toolbar"), g = mk("div", "grow");
  g.appendChild(mk("h2", null, L("title", null, "Changes"))); g.appendChild(mk("span", "muted", GUEST ? L("introSub", null, "Signed changes to your work on this project. Prices are not shown here.") : L("intro", null, "Signed change orders on this project: what changed in the work. Prices are not shown here.")));
  bar.appendChild(g); frag.appendChild(bar);
  if (st.err && !st.rows){ var p = mk("div", "panel"); p.appendChild(mk("p", "ub-cof-msg", L("error", null, "Couldn't load the changes.")));
    var rb = mk("button", "btn", L("retry", null, "Try again")); rb.type = "button"; rb.addEventListener("click", function(){ st.err = false; st.drawn = ""; load(pid, true); draw(); }); p.appendChild(rb); frag.appendChild(p); }
  else if (!st.rows){ var lp = mk("div", "panel"); lp.appendChild(mk("p", "ub-cof-msg", L("loading", null, "Loading changes…"))); frag.appendChild(lp); }
  else if (!st.rows.length){ var e = mk("div", "empty panel"); e.appendChild(mk("h3", null, L("emptyH", null, "No signed changes yet"))); e.appendChild(mk("p", null, L("emptyP", null, ""))); frag.appendChild(e); }
  else {
    var list = mk("div", "ub-cof-list");
    st.rows.forEach(function(r){
      var c = mk("article", "panel ub-cof-card"), top = mk("div", "ub-cof-top");
      top.appendChild(mk("span", "ub-cof-no", no(r.number)));
      top.appendChild(mk("span", "ub-cof-ok", L("signed", null, "Signed")));
      if (st.fresh[r.id]) top.appendChild(mk("span", "ub-cof-new", L("new", null, "New")));
      c.appendChild(top);
      c.appendChild(mk("p", "ub-cof-desc", r.description || L("noDesc", null, "No description")));
      var meta = [r.approvedOn ? L("signedOn", {date:fdate(r.approvedOn)}, "Signed " + fdate(r.approvedOn)) : "", r.identified ? L("found", {date:fdate(r.identified)}, "Found " + fdate(r.identified)) : "", r.workDone === true ? L("workStarted", null, "Work started") : ""].filter(Boolean);
      if (meta.length) c.appendChild(mk("div", "ub-cof-meta", meta.join(" · ")));
      if (Array.isArray(r.docs) && r.docs.length) c.appendChild(docList(pid, r.docs));
      list.appendChild(c);
    });
    frag.appendChild(list);
    markSeen(pid, st.rows); badge();
  }
  while (sec.firstChild) sec.removeChild(sec.firstChild);
  sec.appendChild(frag);
}
window.__ubCoField = function(pid, view){
  if (pid && pid === H().COMPANY){ probe(); return; }
  if (!pid) return;
  load(pid, false);
  if (view === "cofield") setTimeout(draw, 0);   // the page shows the section right after this hook
};
window.__ubCoFieldKick = function(){ try { window.__ubCoField(H().pid, null); } catch(e){} };

// ---- "Affects:" on the Change Orders form (owner / admin / office; the database refuses anyone else) ----
var aff = null;
window.__ubCoAffInit = function(d){
  var box = document.getElementById("co-aff"), pid = H().pid; aff = {id:d.id, ready:false, dirty:false, boxes:[]};
  if (!box || GUEST || !pid || pid === H().COMPANY) return;
  var me = aff, had = Array.isArray(d.affects) ? d.affects.map(String) : [];
  fetch("/api/hub/cofield?options=1&project=" + encodeURIComponent(pid), {credentials:"same-origin", cache:"no-store"})
    .then(function(r){ return r.ok ? r.json() : null; }).catch(function(){ return null; }).then(function(j){
      if (aff !== me || !j || !Array.isArray(j.options) || !document.body.contains(box)) return;
      while (box.firstChild) box.removeChild(box.firstChild);
      box.appendChild(mk("span", null, L("affects", null, "Affects")));
      var subs = mk("div", "ub-cof-subs");
      if (!j.options.length) subs.appendChild(mk("div", "ub-cof-none", L("noSubs", null, "No subs have a portal on this project yet.")));
      j.options.forEach(function(o){
        var lb = mk("label"), cb = document.createElement("input"); cb.type = "checkbox"; cb.value = String(o.id); cb.checked = had.indexOf(String(o.id)) >= 0;
        cb.addEventListener("change", function(){ me.dirty = true; });
        lb.appendChild(cb); lb.appendChild(mk("span", null, o.name || "—"));
        if (o.trade) lb.appendChild(mk("small", null, o.trade));
        subs.appendChild(lb); me.boxes.push(cb);
      });
      box.appendChild(subs);
      box.appendChild(mk("span", "ub-cof-hint", L("affectsHint", null, "Subs you tick see this change in their portal once it is signed. They never see the price.")));
      box.hidden = false; me.ready = true;
    });
};
// what the form adds to the record: the ticked subs, only if this person changed them (otherwise the stored list stays)
window.__ubCoAff = function(d){
  if (!aff || aff.id !== d.id || !aff.ready || !aff.dirty) return {};
  return {affects: aff.boxes.filter(function(b){ return b.checked; }).map(function(b){ return b.value; })};
};
})();
`;

type Fix = { name: string; find: string; replace: string };
const RENDER = "function render(){\n  try { topSync(); } catch(e){}";
export const COFIELD_FIXES: Fix[] = [
  { name: "cofield-tab-list", find: '"punch","closeout"', replace: '"punch","cofield","closeout"' },
  {
    name: "cofield-tab-button",
    find: '<button class="tab side-btn" role="tab" data-tab="closeout"',
    replace: `<button class="tab side-btn ub-cof-off" role="tab" data-tab="cofield" aria-selected="false" aria-label="Changes" type="button">${ICON}<span class="side-lbl">Changes<span class="side-n zero" id="c-cof">0</span></span></button>\n    <button class="tab side-btn" role="tab" data-tab="closeout"`,
  },
  { name: "cofield-section", find: '<section id="v-closeout" class="stack" hidden></section>', replace: `${STYLE}<section id="v-cofield" class="stack" hidden></section><section id="v-closeout" class="stack" hidden></section>` },
  { name: "cofield-render-hook", find: RENDER, replace: RENDER + "\n  try { if (window.__ubCoField) window.__ubCoField(pid, view); } catch(e){}" },
  { name: "cofield-script", find: "/* ---------- change orders ---------- */", replace: SCRIPT + "\n/* ---------- change orders ---------- */" },
  {
    name: "cofield-affects-box",
    find: '<label class="field span3"><span>${LB("hub.notes")}</span><textarea class="input" id="co-notes" rows="2">${esc(d.notes)}</textarea></label>',
    replace: '<label class="field span3"><span>${LB("hub.notes")}</span><textarea class="input" id="co-notes" rows="2">${esc(d.notes)}</textarea></label>\n      <div class="field span3" id="co-aff" hidden></div>',
  },
  {
    name: "cofield-affects-init",
    find: '$("#m-x").onclick = cancelModal; $("#co-cancel").onclick = cancelModal;',
    replace: '$("#m-x").onclick = cancelModal; $("#co-cancel").onclick = cancelModal;\n  try { if (window.__ubCoAffInit) window.__ubCoAffInit(d); } catch(e){}',
  },
  {
    name: "cofield-affects-save",
    find: 'workDone:$("#co-work").checked, notes:$("#co-notes").value.trim(),',
    replace: 'workDone:$("#co-work").checked, notes:$("#co-notes").value.trim(), ...(window.__ubCoAff ? window.__ubCoAff(d) : {}),',
  },
];

// All fixes or none: if any text moved, the Hub loads exactly as before (no tab, no picker).
export function withCoField(html: string): string {
  let out = html;
  for (const f of COFIELD_FIXES) {
    if (out.split(f.find).length - 1 !== 1) return html;
    out = out.replace(f.find, () => f.replace);
  }
  return out;
}
