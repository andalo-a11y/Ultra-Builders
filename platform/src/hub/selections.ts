// Client selections (owner OK 2026-12-09, "yes, build all of it"; plan docs/plans/client-selections.md; migration 0043;
// DATA-MAP §8ah). One "Selections" tab per project, built for every kind of person by what the database sends:
//  - Owner / admin / office: the sheet builder: allowances with their source (or "Needs input"), contract terms, rooms,
//    categories, needed-by (a date, or a schedule phase minus lead days), who installs it, 2–4 options with photos,
//    spec sheets and https supplier links, client price (or "Needs input"), our cost and markup (only they see it),
//    share / recall, approve on the client's behalf (note required), reopen (reason required), the approval record
//    and its change-order draft, the order list, "Send reminder" (a notice in the client's portal; nothing is emailed),
//    copy from another project, names from the estimate's allowance lines (amounts stay "Needs input"), print record.
//  - Field with the money switch: the same, read only, plus the order list. Field without it: approved items, no prices.
//  - Portal (src/hub/portal.ts sets window.__ubSelQ): the client gets shared selections with a running over/under,
//    per-option over/under, a review of the exact words and an Approve button; the installing sub and an architect
//    (screen switched on) get approved items without prices.
//  - Company View: "Selections due soon" across every job (money people).
// Before 0043 runs the API answers {off:true} and the tab stays hidden.
// Added like the other tabs: each fix names the exact text it expects once; if the page changed, the Hub loads without
// this feature (withSelections returns the page unchanged) rather than break.
// No HTML from strings in the browser: createElement / textContent only (security scan check 11).
// Look: dark boxes at 95%+ opacity, phone first (one column, 44 px targets). Motion (docs/design/MOTION.md): dialogs
// fade in with --dur-pop and out with --dur-out on --ease-out; presses scale with --dur-press; none with Reduce Motion.

const STYLE = `<style>
.side-btn.ub-sel-off{display:none!important}
#v-selections{color:#fff}
#v-selections .ub-sel-list{display:flex;flex-direction:column;gap:12px}
#v-selections .ub-sel-room{font:600 11px "IBM Plex Sans",system-ui,sans-serif;letter-spacing:.09em;text-transform:uppercase;color:rgba(255,255,255,.6);margin:10px 2px 0}
#v-selections .ub-sel-card{gap:10px;background:rgba(24,24,27,.96)}
#v-selections .ub-sel-top{display:flex;flex-wrap:wrap;align-items:center;gap:8px}
#v-selections .ub-sel-top h3{margin:0;font-size:16px;flex:1 1 200px;overflow-wrap:anywhere}
#v-selections .ub-sel-chip{font-size:11.5px;font-weight:600;padding:2px 9px;border-radius:999px;background:#2a2930;color:#fff;white-space:nowrap}
#v-selections .ub-sel-chip.ok{background:#15301F;color:#9be3b8}
#v-selections .ub-sel-chip.warn{background:#3a2a10;color:#ffd38a}
#v-selections .ub-sel-chip.bad{background:#3a1616;color:#ffb3b3}
#v-selections .ub-sel-chip.need{background:#3a2a10;color:#ffd38a;border:1px dashed rgba(255,211,138,.6)}
#v-selections .ub-sel-meta{font-size:12.5px;color:rgba(255,255,255,.8);display:flex;flex-wrap:wrap;gap:4px 12px}
#v-selections .ub-sel-opts{display:grid;grid-template-columns:1fr;gap:10px}
@media (min-width:761px){#v-selections .ub-sel-opts{grid-template-columns:repeat(2,minmax(0,1fr))}}
#v-selections .ub-sel-opt{display:flex;flex-direction:column;gap:6px;padding:12px;border-radius:10px;background:rgba(20,19,22,.97);border:1px solid rgba(255,255,255,.12);min-width:0}
#v-selections .ub-sel-opt.chosen{border-color:#5ee69a;box-shadow:0 0 0 1px #5ee69a inset}
#v-selections .ub-sel-opt.gone{opacity:.6}
#v-selections .ub-sel-opt b{font-size:14.5px;overflow-wrap:anywhere}
#v-selections .ub-sel-opt small{color:rgba(255,255,255,.75);font-size:12.5px;overflow-wrap:anywhere}
#v-selections .ub-sel-price{font-family:var(--mono);font-size:13.5px}
#v-selections .ub-sel-ou{font-size:12.5px;font-weight:600}
#v-selections .ub-sel-ou.over{color:#ffb3b3}
#v-selections .ub-sel-ou.under{color:#9be3b8}
#v-selections .ub-sel-pics{display:flex;gap:6px;flex-wrap:wrap}
#v-selections .ub-sel-pics img{width:72px;height:72px;object-fit:cover;border-radius:8px;background:#141316;border:1px solid rgba(255,255,255,.12)}
#v-selections .ub-sel-links{display:flex;flex-wrap:wrap;gap:6px 12px;font-size:12.5px}
#v-selections .ub-sel-links a{color:#9cc3ff;overflow-wrap:anywhere}
#v-selections .ub-sel-acts{display:flex;flex-wrap:wrap;gap:8px}
#v-selections .ub-sel-acts .btn{min-height:40px}
#v-selections .ub-sel-cost{font-size:12.5px;padding:8px 10px;border-radius:8px;background:rgba(40,30,10,.96);border:1px dashed rgba(255,211,138,.5);color:#ffe2ad}
#v-selections .ub-sel-rec{margin:0;padding:10px 12px;border-radius:8px;background:rgba(20,19,22,.97);border:1px solid rgba(255,255,255,.12);list-style:none;display:flex;flex-direction:column;gap:8px;font-size:12.5px}
#v-selections .ub-sel-rec li{display:flex;flex-direction:column;gap:2px}
#v-selections .ub-sel-rec q{color:rgba(255,255,255,.85);quotes:"\\201C" "\\201D"}
#v-selections .ub-sel-alw{display:flex;flex-direction:column;gap:0;padding:0;overflow:hidden}
#v-selections .ub-sel-alw > div{display:flex;flex-wrap:wrap;align-items:center;gap:4px 12px;padding:10px 14px;border-top:1px solid rgba(255,255,255,.08)}
#v-selections .ub-sel-alw > div:first-child{border-top:0}
#v-selections .ub-sel-alw .n{flex:1 1 180px;font-weight:600;overflow-wrap:anywhere}
#v-selections .ub-sel-alw .s{flex-basis:100%;font-size:12px;color:rgba(255,255,255,.65)}
#v-selections .ub-sel-run{position:sticky;top:8px;z-index:5;display:flex;flex-wrap:wrap;align-items:center;gap:6px 14px;background:rgba(24,24,27,.97);border-color:rgba(255,255,255,.18)}
#v-selections .ub-sel-run b{font-size:15px}
#v-selections .ub-sel-note{padding:12px 14px;border-radius:10px;background:rgba(18,32,52,.97);border:1px solid rgba(156,195,255,.35);font-size:13.5px}
#v-selections .ub-sel-msg{padding:18px 16px;margin:0;color:rgba(255,255,255,.85)}
#v-selections .ub-sel-seg{display:inline-flex;border-radius:999px;border:1px solid rgba(255,255,255,.16);overflow:hidden}
#v-selections .ub-sel-seg button{min-height:38px;padding:0 14px;background:transparent;color:#fff;border:0;cursor:pointer;font:inherit}
#v-selections .ub-sel-seg button[aria-pressed="true"]{background:#f4f1ec;color:#141316}
#ub-sel-due{gap:8px;background:rgba(24,24,27,.96);color:#fff;margin-bottom:12px}
#ub-sel-due button{display:flex;flex-wrap:wrap;gap:2px 10px;align-items:center;text-align:left;width:100%;min-height:44px;padding:8px 10px;border-radius:8px;border:1px solid rgba(255,255,255,.1);background:rgba(20,19,22,.97);color:#fff;cursor:pointer;font:inherit}
#ub-sel-due button span{color:rgba(255,255,255,.7);font-size:12.5px}
#ub-sel-due button .late{color:#ffb3b3;font-weight:600}
.ub-sel-dlg{position:fixed;inset:0;z-index:320;display:grid;place-items:center;padding:12px;background:rgba(0,0,0,.5);opacity:0;
  transition:opacity var(--dur-out,120ms) var(--ease-out,cubic-bezier(0.23,1,0.32,1))}
.ub-sel-dlg.on{opacity:1;transition-duration:var(--dur-pop,180ms)}
.ub-sel-dlg form{width:min(560px,100%);max-height:calc(100dvh - 24px);overflow:auto;display:flex;flex-direction:column;gap:12px;padding:18px;border-radius:16px;
  background:rgba(24,24,27,.97);border:1px solid rgba(255,255,255,.14);color:#fff;box-shadow:0 30px 80px -20px rgba(0,0,0,.7);
  transform:translateY(8px);transition:transform var(--dur-pop,180ms) var(--ease-out,cubic-bezier(0.23,1,0.32,1))}
.ub-sel-dlg.on form{transform:none}
.ub-sel-dlg h3{margin:0;font-size:17px}
.ub-sel-dlg label{display:flex;flex-direction:column;gap:4px;font-size:12.5px;color:rgba(255,255,255,.8)}
.ub-sel-dlg label.ck{flex-direction:row;align-items:center;gap:10px;min-height:44px;font-size:14px;color:#fff}
.ub-sel-dlg input,.ub-sel-dlg select,.ub-sel-dlg textarea{font:inherit;font-size:16px;color:#fff;background:#141316;border:1px solid rgba(255,255,255,.2);border-radius:8px;padding:9px 10px;min-height:44px;width:100%;box-sizing:border-box}
.ub-sel-dlg input[type=checkbox]{width:20px;min-height:20px;height:20px;flex:none;accent-color:#5ee69a}
.ub-sel-dlg .row{display:grid;grid-template-columns:1fr 1fr;gap:10px}
.ub-sel-dlg .hint{font-size:12.5px;color:rgba(255,255,255,.7);margin:0}
.ub-sel-dlg .need{color:#ffd38a}
.ub-sel-dlg .quote{padding:12px;border-radius:10px;background:#141316;border:1px solid rgba(255,255,255,.16);font-size:15px;line-height:1.45;white-space:pre-wrap;overflow-wrap:anywhere}
.ub-sel-dlg .err{color:#ffb3b3;margin:0}
.ub-sel-dlg .foot{display:flex;justify-content:flex-end;gap:8px;flex-wrap:wrap}
.ub-sel-dlg .foot button,.ub-sel-dlg .files button{min-height:44px;padding:0 16px;border-radius:999px;border:1px solid rgba(255,255,255,.18);background:rgba(40,39,42,.97);color:#fff;font:inherit;cursor:pointer;
  transition:transform var(--dur-press,120ms) var(--ease-out,cubic-bezier(0.23,1,0.32,1))}
.ub-sel-dlg .foot button.pri{background:#f4f1ec;color:#141316;border-color:#f4f1ec;font-weight:600}
.ub-sel-dlg .foot button:active,.ub-sel-dlg .files button:active{transform:scale(.97)}
.ub-sel-dlg .files{display:flex;flex-wrap:wrap;gap:6px;align-items:center;font-size:12.5px}
.ub-sel-dlg .files span{padding:4px 8px;border-radius:999px;background:#2a2930}
#ub-sel-print{display:none}
@media print{body.ub-sel-printing > *:not(#ub-sel-print){display:none!important}body.ub-sel-printing #ub-sel-print{display:block;color:#000;background:#fff;font:12pt/1.45 Georgia,serif;padding:0}
  #ub-sel-print h1{font-size:16pt;margin:0 0 6pt}#ub-sel-print p{margin:0 0 6pt}#ub-sel-print li{margin-bottom:8pt}}
@media (max-width:760px){.ub-sel-dlg{place-items:end center;padding:0}.ub-sel-dlg form{border-radius:16px 16px 0 0;max-height:92dvh;padding:16px 16px calc(16px + env(safe-area-inset-bottom,0px))}
  .ub-sel-dlg .row{grid-template-columns:1fr}#v-selections .ub-sel-run{top:4px}}
@media (prefers-reduced-motion:reduce){.ub-sel-dlg,.ub-sel-dlg form{transition:none!important;transform:none!important}.ub-sel-dlg .foot button:active{transform:none}}
</style>`;

const ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3.5" y="4" width="7" height="7" rx="1.5"/><rect x="13.5" y="4" width="7" height="7" rx="1.5"/><rect x="3.5" y="14" width="7" height="7" rx="1.5"/><path d="m14 17.5 2 2 4-4.5"/></svg>';

// The browser part, placed inside the page's main script (part of the cached main file, no extra <script>).
const SCRIPT = `
/* ---------- Selections (client selections; src/hub/selections.ts, 0043) ---------- */
(function(){
"use strict";
var H = function(){ return window.__hubAPI || {}; };
var L = function(k, v, en){ var key = "hub.sel." + k, s = window.UBL ? window.UBL(key, v) : key;
  if (s !== key) return String(s); var t = String(en == null ? k : en); if (v) Object.keys(v).forEach(function(x){ t = t.split("{" + x + "}").join(String(v[x])); }); return t; };
var GUEST = document.documentElement.classList.contains("ubg-html");
var LOC = function(){ return window.UB_LOCALE || "en-US"; };
var LANG = function(){ return /^es/.test(document.documentElement.lang || LOC()) ? "es" : "en"; };
var FILE = /^[0-9a-f]{32}$/;
var CATS = ["tile","plumbing","appliances","paint","cabinets","lighting","hardware","flooring","countertops","other"];
var CAT_EN = {tile:"Tile", plumbing:"Plumbing", appliances:"Appliances", paint:"Paint", cabinets:"Cabinets", lighting:"Lighting", hardware:"Hardware", flooring:"Flooring", countertops:"Countertops", other:"Other"};
var st = {pid:null, at:0, busy:false, d:null, err:false, off:false, drawn:"", tab:"sheet", due:null, dueAt:0, dueBusy:false};
function mk(tag, cls, text){ var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = String(text); return e; }
function btn(){ return document.querySelector('.side-btn[data-tab="selections"]'); }
function money(n){ if (n == null || n === "") return ""; try { return Number(n).toLocaleString(LOC(), {style:"currency", currency:"USD"}); } catch(e){ return "$" + Number(n).toFixed(2); } }
function fdate(s){ var p = String(s || "").slice(0, 10).split("-"); if (p.length !== 3) return String(s || "");
  try { return new Date(+p[0], +p[1] - 1, +p[2]).toLocaleDateString(LOC(), {month:"short", day:"numeric", year:"numeric"}); } catch(e){ return String(s); } }
function ftime(s){ try { return new Date(s).toLocaleString(LOC(), {month:"short", day:"numeric", year:"numeric", hour:"numeric", minute:"2-digit", timeZone:"America/Denver"}) + " MT"; } catch(e){ return String(s || ""); } }
function days(s, today){ var a = Date.parse(String(s).slice(0, 10) + "T12:00:00Z"), b = Date.parse(String(today || new Date().toISOString()).slice(0, 10) + "T12:00:00Z"); return Math.round((a - b) / 864e5); }
function cat(c){ return L("cat." + c, null, CAT_EN[c] || c); }
function host(u){ try { var x = new URL(u); return x.protocol === "https:" ? x.hostname.replace(/^www[.]/, "") : ""; } catch(e){ return ""; } }
function idem(){ var a = new Uint8Array(16); (window.crypto || {}).getRandomValues ? window.crypto.getRandomValues(a) : a.forEach(function(_, i){ a[i] = Math.floor(Math.random() * 256); });
  return Array.prototype.map.call(a, function(x){ return (x < 16 ? "0" : "") + x.toString(16); }).join(""); }
function q(pid){
  if (!GUEST) return "/api/hub/selections?project=" + encodeURIComponent(pid);
  var c = window.__ubSelQ; if (!c) return null;
  return "/api/portal/selections?" + (c.as ? "as=" + encodeURIComponent(c.as) : "c=" + encodeURIComponent(c.c)) + "&project=" + encodeURIComponent(pid);
}
function readOnlyGuest(){ var c = window.__ubSelQ; return !!(c && c.as); }
function toast(m){ try { H().toast(m); } catch(e){} }
function post(body){
  var url = GUEST ? "/api/portal/selections" : "/api/hub/selections";
  return fetch(url, {method:"POST", credentials:"same-origin", headers:{"content-type":"application/json"}, body:JSON.stringify(body)})
    .then(function(r){ return r.json().catch(function(){ return {}; }).then(function(j){ if (!r.ok) throw new Error(j.error || L("failed", null, "Couldn't save that. Please try again.")); return j; }); });
}
function act(a, body){ var b = body || {}; b.action = a; if (!GUEST) b.project = st.pid; return post(b); }
function load(pid, force){
  var url = q(pid); if (!url || st.busy || st.off) return;
  if (!force && st.pid === pid && Date.now() - st.at < 30000) return;
  if (st.pid !== pid){ st.pid = pid; st.d = null; st.err = false; st.drawn = ""; }
  st.busy = true;
  fetch(url, {credentials:"same-origin", cache:"no-store"}).then(function(r){ return r.json().catch(function(){ return {}; }).then(function(j){ return {ok:r.ok, j:j}; }); })
    .then(function(x){
      st.busy = false; st.at = Date.now(); if (st.pid !== pid) return;
      var b = btn();
      if (x.j && x.j.off){ st.off = true; if (b) b.classList.add("ub-sel-off"); return; }
      if (!x.ok || !x.j || !Array.isArray(x.j.selections)){ st.err = true; if (b && !GUEST) b.classList.add("ub-sel-off"); draw(); return; }
      st.err = false; st.d = x.j; if (b) b.classList.remove("ub-sel-off");
      st.drawn = ""; draw();
    }).catch(function(){ st.busy = false; st.at = Date.now(); st.err = true; draw(); });
}
function reload(msg){ if (msg) toast(msg); st.at = 0; load(st.pid, true); }

// ---------- a dialog (dark box, phone: a sheet from the bottom) ----------
function dialog(title, build, onOk, okWord, opts){
  var w = mk("div", "ub-sel-dlg"), f = mk("form"); w.setAttribute("role", "dialog"); w.setAttribute("aria-modal", "true"); f.noValidate = true;
  f.appendChild(mk("h3", null, title)); var body = mk("div"); body.style.cssText = "display:flex;flex-direction:column;gap:12px"; f.appendChild(body);
  var err = mk("p", "err"); err.hidden = true; f.appendChild(err);
  var foot = mk("div", "foot"), cx = mk("button", null, L("cancel", null, "Cancel")); cx.type = "button"; foot.appendChild(cx);
  var ok = null; if (onOk){ ok = mk("button", "pri", okWord || L("save", null, "Save")); ok.type = "submit"; foot.appendChild(ok); }
  f.appendChild(foot); w.appendChild(f); document.body.appendChild(w);
  var close = function(){ w.classList.remove("on"); setTimeout(function(){ w.remove(); }, 130); };
  build(body, f, close);
  requestAnimationFrame(function(){ w.classList.add("on"); });
  cx.addEventListener("click", close);
  w.addEventListener("click", function(e){ if (e.target === w) close(); });
  w.addEventListener("keydown", function(e){ if (e.key === "Escape") close(); });
  var first = f.querySelector("input,select,textarea"); if (first && !(opts && opts.noFocus)) first.focus(); else if (ok) ok.focus();
  f.addEventListener("submit", function(e){ e.preventDefault(); if (!onOk) return; ok.disabled = true; err.hidden = true;
    Promise.resolve().then(function(){ return onOk(f); }).then(function(msg){ close(); if (msg !== false) reload(msg); },
      function(x){ ok.disabled = false; err.textContent = (x && x.message) || L("failed", null, "Couldn't save that. Please try again."); err.hidden = false; }); });
  return {close:close, form:f};
}
function inp(label, name, value, type, attrs){ var l = mk("label"); l.appendChild(mk("span", null, label)); var i = mk(type === "textarea" ? "textarea" : "input");
  if (type !== "textarea") i.type = type || "text"; i.name = name; if (value != null) i.value = String(value);
  Object.keys(attrs || {}).forEach(function(k){ i.setAttribute(k, attrs[k]); }); l.appendChild(i); return l; }
function sel(label, name, opts, value){ var l = mk("label"); l.appendChild(mk("span", null, label)); var s = mk("select"); s.name = name;
  opts.forEach(function(o){ var x = mk("option", null, o[1]); x.value = o[0]; if (String(o[0]) === String(value == null ? "" : value)) x.selected = true; s.appendChild(x); }); l.appendChild(s); return l; }
function row(){ var r = mk("div", "row"); Array.prototype.forEach.call(arguments, function(x){ r.appendChild(x); }); return r; }
function hint(t, cls){ return mk("p", "hint" + (cls ? " " + cls : ""), t); }
function numOrNull(v){ var s = String(v == null ? "" : v).replace(/[$,\\s]/g, ""); if (!s) return null; var n = Number(s); if (!isFinite(n)) throw new Error(L("notNumber", null, "Use a number")); return n; }

// ---------- figures ----------
function allowance(id){ return ((st.d && st.d.allowances) || []).filter(function(a){ return a.id === id; })[0] || null; }
function overUnder(s, o){   // what this option would make the allowance: + over, - under (null: no allowance or not priced)
  var a = s.allowance && s.allowance.amount != null ? s.allowance : allowance(s.allowanceId);
  if (!a || a.amount == null || o.total == null) return null;
  return Math.round(((Number(s.usedOther) || 0) + Number(o.total) - Number(a.amount)) * 100) / 100;
}
function ouEl(n, upgrade){
  if (upgrade) return mk("span", "ub-sel-ou over", L("upgrade", null, "Upgrade: not in an allowance"));
  if (n == null) return null;
  if (n > 0) return mk("span", "ub-sel-ou over", L("overBy", {amt:money(n)}, "{amt} over allowance"));
  if (n < 0) return mk("span", "ub-sel-ou under", L("underBy", {amt:money(-n)}, "{amt} under allowance"));
  return mk("span", "ub-sel-ou under", L("onAllowance", null, "Right on the allowance"));
}
function needEl(s, today){
  if (!s.neededBy) return null; var n = days(s.neededBy, today);
  var t = n < 0 ? L("lateBy", {date:fdate(s.neededBy), n:-n}, "Needed by {date} ({n} days late)") : n === 0 ? L("dueToday", {date:fdate(s.neededBy)}, "Needed by {date} (today)")
    : L("neededBy", {date:fdate(s.neededBy), n:n}, "Needed by {date} (in {n} days)");
  return mk("span", "ub-sel-chip " + (s.status === "approved" ? "" : n < 0 ? "bad" : n <= 14 ? "warn" : ""), t);
}
function pics(list, project){ var box = mk("div", "ub-sel-pics");
  (list || []).forEach(function(id){ if (!FILE.test(String(id))) return; var a = mk("a"); a.href = "/_blob/" + id + (project ? "?p=" + encodeURIComponent(project) : ""); a.target = "_blank"; a.rel = "noopener";
    var im = mk("img"); im.loading = "lazy"; im.alt = L("photo", null, "Photo"); im.src = "/_blob/" + id + (project ? "?p=" + encodeURIComponent(project) : "?s=t"); a.appendChild(im); box.appendChild(a); });
  return box.childNodes.length ? box : null; }
function links(o, project){ var box = mk("div", "ub-sel-links");
  (o.specs || []).forEach(function(id, i){ if (!FILE.test(String(id))) return; var a = mk("a", null, L("specN", {n:i + 1}, "Spec sheet {n}")); a.href = "/_blob/" + id + (project ? "?p=" + encodeURIComponent(project) : ""); a.target = "_blank"; a.rel = "noopener"; box.appendChild(a); });
  var h = o.supplierUrl ? host(o.supplierUrl) : "";
  if (h){ var a2 = mk("a", null, (o.supplier ? o.supplier + " · " : "") + h); a2.href = o.supplierUrl; a2.target = "_blank"; a2.rel = "noopener noreferrer nofollow"; box.appendChild(a2); }
  else if (o.supplier) box.appendChild(mk("span", null, o.supplier));
  return box.childNodes.length ? box : null; }
function optHead(o){ var w = mk("div"); w.style.cssText = "display:flex;flex-direction:column;gap:2px;min-width:0";
  w.appendChild(mk("b", null, (o.letter ? L("optionL", {l:o.letter}, "Option {l}") + ": " : "") + (o.name || "")));
  var sub = [o.maker, o.model, o.finish].filter(Boolean).join(" · "); if (sub) w.appendChild(mk("small", null, sub)); return w; }
function priceEl(o){
  if (o.needsPrice) return mk("span", "ub-sel-chip need", L("needsInputPrice", null, "Price: Needs input"));
  if (o.price == null) return null;
  return mk("span", "ub-sel-price", (o.qty || 1) + " " + (o.unit || "ea") + " × " + money(o.price) + " = " + money(o.total));
}

// ---------- the whole tab ----------
function draw(){
  var sec = document.getElementById("v-selections"), pid = st.pid; if (!sec || sec.hidden || !pid) return;
  var key = JSON.stringify([pid, st.err, st.d, st.tab]); if (key === st.drawn) return; st.drawn = key;
  var frag = document.createDocumentFragment(), d = st.d;
  var bar = mk("div", "toolbar"), g = mk("div", "grow");
  g.appendChild(mk("h2", null, L("title", null, "Selections")));
  var intro = !d ? "" : d.kind === "client" ? L("introClient", null, "Choose your finishes here. Each choice shows how it compares with your allowance before you approve it.")
    : d.kind === "noprice" || d.mode === "field" ? L("introNoPrice", null, "What was chosen and how to install it. Prices are not shown here.")
    : L("intro", null, "Finishes the client chooses: allowances, options, approvals and the order list.");
  if (intro) g.appendChild(mk("span", "muted", intro));
  bar.appendChild(g); frag.appendChild(bar);
  if (st.err && !d){ var p = mk("div", "panel"); p.appendChild(mk("p", "ub-sel-msg", L("error", null, "Couldn't load the selections. Check your connection and try again.")));
    var rb = mk("button", "btn", L("retry", null, "Try again")); rb.type = "button"; rb.addEventListener("click", function(){ st.err = false; st.drawn = ""; load(pid, true); draw(); }); p.appendChild(rb); frag.appendChild(p); }
  else if (!d){ var lp = mk("div", "panel"); lp.appendChild(mk("p", "ub-sel-msg", L("loading", null, "Loading selections…"))); frag.appendChild(lp); }
  else if (d.kind === "client") clientView(frag, d);
  else if (d.kind === "noprice" || d.mode === "field") noPriceView(frag, d.selections, d.project);
  else if (d.mode === "full") staffView(frag, bar, d);
  else { var e0 = mk("div", "empty panel"); e0.appendChild(mk("h3", null, L("emptyGuest", null, "Nothing to show here yet"))); frag.appendChild(e0); }
  while (sec.firstChild) sec.removeChild(sec.firstChild);
  sec.appendChild(frag);
}

// field without the money switch, the installing sub, an architect: approved items, never a price
function noPriceView(frag, list, project){
  if (!list.length){ var e = mk("div", "empty panel"); e.appendChild(mk("h3", null, L("emptyNoPrice", null, "No approved selections yet")));
    e.appendChild(mk("p", null, L("emptyNoPriceP", null, "Approved finishes show here with what to order and install."))); frag.appendChild(e); return; }
  var listEl = mk("div", "ub-sel-list"), room = null;
  list.forEach(function(s){
    if (s.room !== room){ room = s.room; listEl.appendChild(mk("div", "ub-sel-room", room || L("noRoom", null, "No room"))); }
    var c = mk("article", "panel ub-sel-card"), top = mk("div", "ub-sel-top");
    top.appendChild(mk("h3", null, s.title)); top.appendChild(mk("span", "ub-sel-chip", cat(s.category)));
    var stt = s.state === "delivered" ? ["ok", L("st.delivered", null, "Delivered")] : s.state === "ordered" ? ["", L("st.ordered", null, "Ordered")] : ["warn", L("st.to_order", null, "To order")];
    top.appendChild(mk("span", "ub-sel-chip " + stt[0], stt[1])); c.appendChild(top);
    var meta = mk("div", "ub-sel-meta"); var ne = needEl(s); if (ne) meta.appendChild(ne);
    if (s.installedBy) meta.appendChild(mk("span", null, L("installedBy", {who:s.installedBy}, "Installed by {who}")));
    if (s.deliveredOn) meta.appendChild(mk("span", null, L("deliveredOn", {date:fdate(s.deliveredOn)}, "Delivered {date}")));
    if (meta.childNodes.length) c.appendChild(meta);
    if (s.option){ var o = mk("div", "ub-sel-opt chosen"); o.appendChild(optHead(s.option));
      o.appendChild(mk("small", null, L("qty", {n:s.option.qty, unit:s.option.unit || "ea"}, "Quantity: {n} {unit}")));
      var ps = pics(s.option.photos, project); if (ps) o.appendChild(ps); var ls = links(s.option, project); if (ls) o.appendChild(ls); c.appendChild(o); }
    if (s.notes) c.appendChild(mk("small", null, s.notes));
    listEl.appendChild(c);
  });
  frag.appendChild(listEl);
}

// ---------- the client's portal ----------
function clientView(frag, d){
  var ro = readOnlyGuest(), today = d.today, proj = d.project;
  if (d.reminder){ var rn = mk("div", "ub-sel-note"); rn.appendChild(mk("b", null, L("remHead", {n:d.reminder.count}, "{n} selections need your choice soon")));
    rn.appendChild(document.createTextNode(" " + L("remFrom", {who:d.reminder.by, date:fdate(d.reminder.at)}, "(reminder from {who}, {date})"))); if (d.reminder.note){ rn.appendChild(mk("div", null, d.reminder.note)); } frag.appendChild(rn); }
  // running over/under: approved choices against each allowance, plus upgrades
  var tot = 0, any = false;
  (d.allowances || []).forEach(function(a){ if (a.amount != null && Number(a.used) > 0){ tot += Number(a.used) - Number(a.amount); any = true; } });
  d.selections.forEach(function(s){ if (s.status === "approved" && !s.allowance && !s.allowancePending){ var o = (s.options || []).filter(function(x){ return s.approval && x.id === s.approval.optionId; })[0]; if (o && o.total != null){ tot += Number(o.total); any = true; } } });
  tot = Math.round(tot * 100) / 100;
  var run = mk("div", "panel ub-sel-run"); run.setAttribute("aria-live", "polite");
  run.appendChild(mk("span", null, L("running", null, "Your choices so far")));
  run.appendChild(mk("b", "ub-sel-ou " + (tot > 0 ? "over" : "under"), !any ? L("runNone", null, "Nothing approved yet") : tot > 0 ? L("runOver", {amt:money(tot)}, "{amt} over your allowances") : tot < 0 ? L("runUnder", {amt:money(-tot)}, "{amt} under your allowances") : L("runEven", null, "Right on your allowances")));
  frag.appendChild(run);
  if (!d.selections.length){ var e = mk("div", "empty panel"); e.appendChild(mk("h3", null, L("emptyClient", null, "No selections to make yet"))); e.appendChild(mk("p", null, L("emptyClientP", null, "When there is a choice to make, it shows here with what it costs."))); frag.appendChild(e); return; }
  var listEl = mk("div", "ub-sel-list"), room = null;
  d.selections.forEach(function(s){
    if (s.room !== room){ room = s.room; listEl.appendChild(mk("div", "ub-sel-room", room || "")); }
    var c = mk("article", "panel ub-sel-card"), top = mk("div", "ub-sel-top");
    top.appendChild(mk("h3", null, s.title)); top.appendChild(mk("span", "ub-sel-chip", cat(s.category)));
    if (s.status === "approved") top.appendChild(mk("span", "ub-sel-chip ok", L("approved", null, "Approved")));
    c.appendChild(top);
    var meta = mk("div", "ub-sel-meta"); var ne = needEl(s, today); if (ne) meta.appendChild(ne);
    if (s.allowance) meta.appendChild(mk("span", null, L("allowanceIs", {name:s.allowance.name, amt:money(s.allowance.amount)}, "Allowance: {name}, {amt}") + (Number(s.usedOther) > 0 ? " · " + L("usedOther", {amt:money(s.usedOther)}, "{amt} used by other choices") : "")));
    else if (s.allowancePending) meta.appendChild(mk("span", "ub-sel-chip warn", L("allowancePending", null, "Allowance being confirmed by the office")));
    else meta.appendChild(mk("span", null, L("noAllowance", null, "Not in an allowance: the full price is an upgrade")));
    c.appendChild(meta);
    var opts = mk("div", "ub-sel-opts");
    (s.options || []).forEach(function(o){
      var chosen = s.approval && s.approval.optionId === o.id, box = mk("div", "ub-sel-opt" + (chosen ? " chosen" : ""));
      box.appendChild(optHead(o)); var pr = priceEl(o); if (pr) box.appendChild(pr);
      var ou = s.allowancePending ? null : ouEl(overUnder(s, o), !s.allowance); if (ou) box.appendChild(ou);
      if (o.leadDays) box.appendChild(mk("small", null, L("lead", {n:o.leadDays}, "About {n} days to arrive")));
      var ps = pics(o.photos, proj); if (ps) box.appendChild(ps); var ls = links(o, proj); if (ls) box.appendChild(ls);
      if (s.status === "open" && !s.allowancePending && !ro){
        var b = mk("button", "btn btn-primary", L("chooseL", {l:o.letter}, "Choose option {l}")); b.type = "button"; b.style.minHeight = "44px";
        b.addEventListener("click", function(){ approveDlg(s, o, null); }); box.appendChild(b);
      }
      opts.appendChild(box);
    });
    c.appendChild(opts);
    if (s.approval){ var ap = mk("div", "ub-sel-note");
      ap.appendChild(mk("div", null, L("approvedBy", {who:s.approval.by, at:ftime(s.approval.at)}, "Approved by {who}, {at}") + (s.approval.how === "office_on_behalf" ? " · " + L("onBehalf", null, "entered by the office for you") + (s.approval.note ? ": " + s.approval.note : "") : "")));
      if (s.approval.text) ap.appendChild(mk("q", null, s.approval.text)); c.appendChild(ap); }
    if (!ro && typeof window.__ubSelAsk === "function"){ var acts = mk("div", "ub-sel-acts"), ask = mk("button", "btn", L("ask", null, "Ask a question")); ask.type = "button";
      ask.addEventListener("click", function(){ window.__ubSelAsk(L("askSubject", {title:s.title}, "Selection: {title}")); }); acts.appendChild(ask); c.appendChild(acts); }
    listEl.appendChild(c);
  });
  frag.appendChild(listEl);
}
// Review the exact words (built by the database), then approve. The office version needs a note.
function approveDlg(s, o, office){
  var key = idem(), text = null;
  dialog(office ? L("approveForTitle", null, "Approve for the client") : L("reviewTitle", null, "Review and approve"), function(body){
    var qd = mk("div", "quote", L("loadingText", null, "Loading the words…")); body.appendChild(qd);
    body.appendChild(hint(L("recordHint", null, "This exact text, your name and the time are kept as the record. No signature is stored.")));
    if (office){ body.appendChild(inp(L("noteLbl", null, "How did the client tell you? (required)"), "note", "", "textarea", {rows:"3", maxlength:"500", placeholder:L("notePh", null, "Phone call 3/14, talked to Jane")})); }
    var b = {action:"review", selection:s.id, option:o.id, lang:LANG()}; if (!GUEST) b.project = st.pid;
    post(b).then(function(j){ text = j.text || (j.result || ""); qd.textContent = String(text); }, function(x){ qd.textContent = (x && x.message) || L("failed", null, "Couldn't save that. Please try again."); });
  }, function(f){
    if (!text) throw new Error(L("waitText", null, "Wait for the words to load"));
    var b = {action:"approve", selection:s.id, option:o.id, lang:LANG(), idem:key};
    if (office){ b.note = f.note.value.trim(); if (!b.note) throw new Error(L("noteNeed", null, "Say how the client told you")); b.project = st.pid; }
    return post(b).then(function(j){ var r = j.result || {}; return r.co ? L("approvedCo", null, "Approved. A change-order draft was made for the office.") : L("approvedOk", null, "Approved. Thank you!"); });
  }, L("approve", null, "Approve"));
}

// ---------- staff: the sheet builder ----------
function staffView(frag, bar, d){
  var mgr = !!d.manager, today = d.today;
  var seg = mk("div", "ub-sel-seg"); [["sheet", L("tabSheet", null, "Sheet")], ["order", L("tabOrder", null, "Order list")]].forEach(function(x){
    var b = mk("button", null, x[1]); b.type = "button"; b.setAttribute("aria-pressed", String(st.tab === x[0])); b.addEventListener("click", function(){ st.tab = x[0]; st.drawn = ""; draw(); }); seg.appendChild(b); });
  bar.appendChild(seg);
  if (st.tab === "order"){ orderList(frag, d); return; }
  if (mgr){ var acts = mk("div", "toolbar");
    [[L("addSel", null, "Add selection"), function(){ selDlg(null); }], [L("addAlw", null, "Add allowance"), function(){ alwDlg(null); }],
     [L("terms", null, "Contract terms"), termsDlg], [L("fromEst", null, "Names from estimate"), estDlg], [L("copy", null, "Copy from a project"), copyDlg],
     [L("remind", null, "Send reminder"), remindDlg]].forEach(function(x, i){ var b = mk("button", "btn" + (i === 0 ? " btn-primary" : ""), x[0]); b.type = "button"; b.addEventListener("click", x[1]); acts.appendChild(b); });
    frag.appendChild(acts); }
  // contract terms (markup on overages): Needs input until set, with their source
  var t = d.terms, tp = mk("div", "panel ub-sel-card");
  if (!t || !t.basis || t.markupPct == null){ tp.appendChild(mk("span", "ub-sel-chip need", L("termsNeed", null, "Allowance terms: Needs input")));
    tp.appendChild(mk("small", null, L("termsNeedP", null, "Change-order drafts show the markup as Needs input until the contract's allowance basis and markup are entered with their page."))); }
  else tp.appendChild(mk("small", null, L("termsAre", {basis:t.basis === "cost" ? L("basisCost", null, "cost only") : L("basisFee", null, "cost plus fee"), pct:t.markupPct, doc:t.sourceDoc, page:t.sourcePage}, "Allowances are {basis}; markup on overages {pct}% (source: {doc}, {page}).")));
  frag.appendChild(tp);
  // allowances
  var al = d.allowances || [];
  if (al.length){ var ap = mk("div", "panel ub-sel-alw");
    al.forEach(function(a){ var r = mk("div"); r.appendChild(mk("span", "n", a.name));
      if (a.needsInput) r.appendChild(mk("span", "ub-sel-chip need", L("needsInput", null, "Needs input")));
      else { r.appendChild(mk("span", "ub-sel-price", money(a.amount)));
        r.appendChild(mk("span", null, L("usedN", {amt:money(a.used)}, "{amt} approved")));
        var ov = ouEl(a.over === 0 && !Number(a.used) ? null : a.over); if (ov) r.appendChild(ov); }
      r.appendChild(mk("span", "s", a.needsInput ? (a.fromNote ? L("fromNote", {note:a.fromNote}, "From {note}") + " · " : "") + L("needSource", null, "Enter the amount with the contract page it comes from. Hidden from the client until then.")
        : L("source", {doc:a.sourceDoc, page:a.sourcePage}, "Source: {doc}, {page}")));
      if (mgr){ var eb = mk("button", "btn btn-sm", L("edit", null, "Edit")); eb.type = "button"; eb.addEventListener("click", function(){ alwDlg(a); }); r.appendChild(eb); }
      ap.appendChild(r); });
    frag.appendChild(ap); }
  if (!d.selections.length){ var e = mk("div", "empty panel"); e.appendChild(mk("h3", null, L("emptyStaff", null, "No selections on this project yet")));
    e.appendChild(mk("p", null, mgr ? L("emptyStaffP", null, "Add the allowances from the contract, then a selection for each finish the client chooses.") : "")); frag.appendChild(e); return; }
  var listEl = mk("div", "ub-sel-list"), room = null;
  d.selections.forEach(function(s){
    if (s.room !== room){ room = s.room; listEl.appendChild(mk("div", "ub-sel-room", room || L("noRoom", null, "No room"))); }
    listEl.appendChild(staffCard(s, d, mgr, today));
  });
  frag.appendChild(listEl);
}
function staffCard(s, d, mgr, today){
  var c = mk("article", "panel ub-sel-card"), top = mk("div", "ub-sel-top");
  top.appendChild(mk("h3", null, s.title)); top.appendChild(mk("span", "ub-sel-chip", cat(s.category)));
  top.appendChild(s.status === "approved" ? mk("span", "ub-sel-chip ok", L("approved", null, "Approved")) : s.shared ? mk("span", "ub-sel-chip warn", L("shared", null, "Shared, waiting for the client")) : mk("span", "ub-sel-chip", L("internal", null, "Not shared yet")));
  c.appendChild(top);
  var meta = mk("div", "ub-sel-meta"), a = allowance(s.allowanceId); var ne = needEl(s, today); if (ne) meta.appendChild(ne);
  meta.appendChild(mk("span", null, a ? L("allowanceIs", {name:a.name, amt:a.needsInput ? L("needsInput", null, "Needs input") : money(a.amount)}, "Allowance: {name}, {amt}") : L("noAllowanceStaff", null, "No allowance (upgrade)")));
  var sub = (d.subs || []).filter(function(x){ return x.id === s.installedBy; })[0];
  meta.appendChild(mk("span", null, L("installedBy", {who:sub ? sub.name : L("ourCrew", null, "our crew")}, "Installed by {who}")));
  c.appendChild(meta);
  if (s.neededChanged){ var nc = mk("div", "ub-sel-note"); nc.appendChild(mk("span", null, L("phaseMoved", {date:fdate(s.neededBy)}, "The schedule moved: this is now needed by {date}. ")));
    if (mgr){ var okb = mk("button", "btn btn-sm", L("gotIt", null, "OK")); okb.type = "button"; okb.addEventListener("click", function(){ act("neededOk", {id:s.id}).then(function(){ reload(); }, function(x){ toast(x.message); }); }); nc.appendChild(okb); }
    c.appendChild(nc); }
  var opts = mk("div", "ub-sel-opts"), live = 0;
  (s.options || []).forEach(function(o){ if (!o.withdrawn) live++;
    var box = mk("div", "ub-sel-opt" + (s.approvedOption === o.id ? " chosen" : "") + (o.withdrawn ? " gone" : ""));
    box.appendChild(optHead(o)); if (o.withdrawn) box.appendChild(mk("span", "ub-sel-chip", L("withdrawn", null, "Withdrawn")));
    var pr = priceEl(o); if (pr) box.appendChild(pr);
    var ou = ouEl(overUnder(s, o), !s.allowanceId && o.total != null); if (ou) box.appendChild(ou);
    if (o.leadDays) box.appendChild(mk("small", null, L("leadStaff", {n:o.leadDays}, "Lead time {n} days")));
    var ps = pics(o.photos); if (ps) box.appendChild(ps); var ls = links(o); if (ls) box.appendChild(ls);
    if (o.notes) box.appendChild(mk("small", null, o.notes));
    if (mgr){ var cost = mk("div", "ub-sel-cost");
      cost.textContent = o.cost && o.cost.unitCost != null ? L("ourCost", {amt:money(o.cost.unitCost), pct:o.cost.markupPct == null ? L("needsInput", null, "Needs input") : o.cost.markupPct + "%"}, "Our cost {amt} each · markup {pct} (office only)")
        : L("ourCostNone", null, "Our cost: Needs input (office only)");
      box.appendChild(cost); }
    var ba = mk("div", "ub-sel-acts");
    if (mgr){ var eb = mk("button", "btn btn-sm", L("edit", null, "Edit")); eb.type = "button"; eb.addEventListener("click", function(){ optDlg(s, o); }); ba.appendChild(eb);
      var cb = mk("button", "btn btn-sm", L("costBtn", null, "Our cost")); cb.type = "button"; cb.addEventListener("click", function(){ costDlg(o); }); ba.appendChild(cb);
      if (s.shared && s.status === "open" && !o.withdrawn && o.price != null){ var ab = mk("button", "btn btn-sm", L("approveFor", null, "Approve for client")); ab.type = "button"; ab.addEventListener("click", function(){ approveDlg(s, o, true); }); ba.appendChild(ab); } }
    if (ba.childNodes.length) box.appendChild(ba);
    opts.appendChild(box); });
  if (!(s.options || []).length) opts.appendChild(mk("p", "ub-sel-msg", L("noOptions", null, "No options yet. Offer the client 2 to 4.")));
  c.appendChild(opts);
  if (s.notes) c.appendChild(mk("small", null, s.notes));
  var rec = s.record || [];
  if (rec.length){ var ul = mk("ul", "ub-sel-rec"); ul.appendChild(mk("b", null, L("record", null, "Approval record (kept; can't be changed)")));
    rec.forEach(function(r){ var li = mk("li");
      li.appendChild(mk("span", null, (r.kind === "reopen" ? L("reopenedBy", {who:r.by, at:ftime(r.at)}, "Reopened by {who}, {at}") : L("approvedBy", {who:r.by, at:ftime(r.at)}, "Approved by {who}, {at}"))
        + (r.how === "office_on_behalf" ? " · " + L("officeFor", null, "office, for the client") : r.how === "portal" ? " · " + L("inPortal", null, "in their portal") : "") + (r.note && r.kind !== "reopen" ? ": " + r.note : "")));
      if (r.text) li.appendChild(mk("q", null, r.text));
      if (r.co){ var cl = mk("span", null, r.co.made ? L("coMade", {amt:money(r.co.amount)}, "Change-order draft {amt}, status Identified (not sent)") : L("coNotMade", {amt:money(r.co.amount)}, "Change-order draft {amt} not made (the Hub wasn't live): add it by hand"));
        li.appendChild(cl);
        if (r.co.made && r.co.doc){ var ob = mk("button", "btn btn-sm", L("openCo", null, "Open change orders")); ob.type = "button"; ob.addEventListener("click", function(){ try { H().openAt(st.pid, "changes", r.co.doc); } catch(e){} }); li.appendChild(ob); } }
      ul.appendChild(li); });
    c.appendChild(ul); }
  if (mgr){ var acts = mk("div", "ub-sel-acts");
    var add = function(t, fn, cls){ var b = mk("button", "btn" + (cls ? " " + cls : ""), t); b.type = "button"; b.addEventListener("click", fn); acts.appendChild(b); };
    add(L("editSel", null, "Edit selection"), function(){ selDlg(s); });
    if (s.status === "open" && live < 4) add(L("addOpt", null, "Add option"), function(){ optDlg(s, null); });
    if (s.status === "open") add(s.shared ? L("recall", null, "Take back from client") : L("share", null, "Share with client"), function(){
      act("share", {id:s.id, on:!s.shared}).then(function(){ reload(s.shared ? L("recalled", null, "Taken back") : L("sharedOk", null, "Shared: it shows in the client's portal")); }, function(x){ toast(x.message); }); }, s.shared ? "" : "btn-primary");
    if (s.status === "approved" && (!s.purchase || s.purchase.status === "to_order")) add(L("reopen", null, "Reopen"), function(){ reopenDlg(s); });
    if (rec.length) add(L("print", null, "Print record"), function(){ printRec(s); });
    if (!rec.length) add(L("delete", null, "Delete"), function(){ if (confirm(L("deleteQ", null, "Delete this selection and its options?"))) act("delete", {id:s.id}).then(function(){ reload(); }, function(x){ toast(x.message); }); }, "btn-danger");
    c.appendChild(acts); }
  return c;
}
function orderList(frag, d){
  var list = d.selections.filter(function(s){ return s.status === "approved"; });
  if (!list.length){ var e = mk("div", "empty panel"); e.appendChild(mk("h3", null, L("orderEmpty", null, "Nothing approved to order yet"))); frag.appendChild(e); return; }
  list.sort(function(a, b){ return String((a.purchase || {}).orderBy || "9").localeCompare(String((b.purchase || {}).orderBy || "9")); });
  var listEl = mk("div", "ub-sel-list");
  list.forEach(function(s){ var o = (s.options || []).filter(function(x){ return x.id === s.approvedOption; })[0] || {}, pu = s.purchase || {status:"to_order"};
    var c = mk("article", "panel ub-sel-card"), top = mk("div", "ub-sel-top"); top.appendChild(mk("h3", null, (s.room ? s.room + " · " : "") + s.title));
    top.appendChild(mk("span", "ub-sel-chip " + (pu.status === "delivered" ? "ok" : pu.status === "ordered" ? "" : "warn"), L("st." + pu.status, null, pu.status))); c.appendChild(top);
    c.appendChild(optHead(o)); var pr = priceEl(o); if (pr) c.appendChild(pr);
    var meta = mk("div", "ub-sel-meta");
    if (pu.orderBy) meta.appendChild(mk("span", "ub-sel-chip " + (pu.status === "to_order" && days(pu.orderBy, d.today) < 0 ? "bad" : ""), L("orderBy", {date:fdate(pu.orderBy)}, "Order by {date}")));
    if (pu.orderedOn) meta.appendChild(mk("span", null, L("orderedOn", {date:fdate(pu.orderedOn), who:pu.orderedBy || ""}, "Ordered {date} by {who}")));
    if (pu.orderNo) meta.appendChild(mk("span", null, L("orderNo", {no:pu.orderNo}, "Order no. {no}")));
    if (pu.deliveredOn) meta.appendChild(mk("span", null, L("deliveredOn", {date:fdate(pu.deliveredOn)}, "Delivered {date}")));
    c.appendChild(meta); var ls = links(o); if (ls) c.appendChild(ls);
    var acts = mk("div", "ub-sel-acts"), b = mk("button", "btn", L("update", null, "Update status")); b.type = "button"; b.addEventListener("click", function(){ purchaseDlg(s, pu); }); acts.appendChild(b); c.appendChild(acts);
    listEl.appendChild(c); });
  frag.appendChild(listEl);
}

// ---------- staff dialogs ----------
function selDlg(s){
  var d = st.d, x = s || {};
  dialog(s ? L("editSel", null, "Edit selection") : L("addSel", null, "Add selection"), function(b){
    b.appendChild(row(inp(L("room", null, "Room"), "room", x.room, "text", {maxlength:"80", required:"", placeholder:L("roomPh", null, "Kitchen")}),
      sel(L("category", null, "Category"), "category", CATS.map(function(c){ return [c, cat(c)]; }), x.category || "plumbing")));
    b.appendChild(inp(L("what", null, "What is being chosen"), "title", x.title, "text", {maxlength:"120", required:"", placeholder:L("whatPh", null, "Kitchen faucet")}));
    b.appendChild(sel(L("allowance", null, "Allowance"), "allowanceId", [["", L("noAllowanceStaff", null, "No allowance (upgrade)")]].concat((d.allowances || []).map(function(a){ return [a.id, a.name + (a.needsInput ? " · " + L("needsInput", null, "Needs input") : " · " + money(a.amount))]; })), x.allowanceId));
    b.appendChild(sel(L("phase", null, "Needed for schedule phase"), "phaseId", [["", L("noPhase", null, "No phase: use a date")]].concat((d.phases || []).map(function(p){ return [p.id, p.name + (p.start ? " · " + fdate(p.start) : "")]; })), x.phaseId));
    b.appendChild(row(inp(L("leadDays", null, "Days before the phase starts"), "leadDays", x.leadDays, "number", {min:"0", max:"365", inputmode:"numeric"}),
      inp(L("neededDate", null, "Or needed by (date)"), "neededBy", x.neededFixed, "date")));
    b.appendChild(sel(L("installer", null, "Installed by"), "installedBy", [["", L("ourCrewCap", null, "Our crew")]].concat((d.subs || []).map(function(p){ return [p.id, p.name]; })), x.installedBy));
    b.appendChild(hint(L("installerHint", null, "A sub here sees this item once it is approved, without prices.")));
    b.appendChild(inp(L("notes", null, "Notes"), "notes", x.notes, "textarea", {rows:"2", maxlength:"1000"}));
  }, function(f){
    var data = {room:f.room.value.trim(), category:f.category.value, title:f.title.value.trim(), allowanceId:f.allowanceId.value, phaseId:f.phaseId.value,
      leadDays:f.leadDays.value.trim(), neededBy:f.neededBy.value, installedBy:f.installedBy.value, notes:f.notes.value.trim()};
    if (!data.title || !data.room) throw new Error(L("needRoomTitle", null, "Fill in the room and what is being chosen"));
    return act("save", {id:s ? s.id : null, data:data}).then(function(){ return L("saved", null, "Saved"); });
  });
}
function alwDlg(a){
  var x = a || {};
  dialog(a ? L("editAlw", null, "Edit allowance") : L("addAlw", null, "Add allowance"), function(b){
    b.appendChild(inp(L("alwName", null, "Allowance name (as in the contract)"), "name", x.name, "text", {maxlength:"120", required:""}));
    b.appendChild(inp(L("amount", null, "Amount"), "amount", x.amount, "text", {inputmode:"decimal", placeholder:L("needsInput", null, "Needs input")}));
    b.appendChild(row(inp(L("srcDoc", null, "Source document"), "doc", x.sourceDoc, "text", {maxlength:"120", placeholder:L("srcDocPh", null, "Contract")}),
      inp(L("srcPage", null, "Page or section"), "page", x.sourcePage, "text", {maxlength:"60", placeholder:L("srcPagePh", null, "Exhibit B, p. 3")})));
    b.appendChild(hint(L("alwHint", null, "Only enter an amount the contract (or accepted estimate) states, with its page. Leave it empty and it shows as Needs input; the client doesn't see it until it's filled in."), "need"));
  }, function(f){
    var amt = numOrNull(f.amount.value);
    return act("allowance", {id:a ? a.id : null, name:f.name.value.trim(), amount:amt, doc:f.doc.value.trim(), page:f.page.value.trim()}).then(function(){ return L("saved", null, "Saved"); });
  });
}
function termsDlg(){
  var t = st.d.terms || {};
  dialog(L("terms", null, "Contract terms"), function(b){
    b.appendChild(sel(L("basis", null, "Allowances are"), "basis", [["", L("needsInput", null, "Needs input")], ["cost", L("basisCostCap", null, "Cost only")], ["cost_fee", L("basisFeeCap", null, "Cost plus fee")]], t.basis));
    b.appendChild(inp(L("markup", null, "Markup on overages (%)"), "markup", t.markupPct, "text", {inputmode:"decimal", placeholder:L("needsInput", null, "Needs input")}));
    b.appendChild(row(inp(L("srcDoc", null, "Source document"), "doc", t.sourceDoc, "text", {maxlength:"120"}), inp(L("srcPage", null, "Page or section"), "page", t.sourcePage, "text", {maxlength:"60"})));
    b.appendChild(hint(L("termsHint", null, "Copy these from the contract, with the page. Until both are set, change-order drafts say Markup: Needs input."), "need"));
  }, function(f){ return act("terms", {basis:f.basis.value, markup:numOrNull(f.markup.value), doc:f.doc.value.trim(), page:f.page.value.trim()}).then(function(){ return L("saved", null, "Saved"); }); });
}
function optDlg(s, o){
  var x = o || {qty:1, unit:"ea"}, photos = (x.photos || []).slice(), specs = (x.specs || []).slice();
  dialog(o ? L("editOpt", null, "Edit option") : L("addOpt", null, "Add option"), function(b){
    b.appendChild(inp(L("optName", null, "Name"), "name", x.name, "text", {maxlength:"120", required:""}));
    b.appendChild(row(inp(L("maker", null, "Maker"), "maker", x.maker, "text", {maxlength:"80"}), inp(L("model", null, "Model"), "model", x.model, "text", {maxlength:"80"})));
    b.appendChild(row(inp(L("finish", null, "Finish or color"), "finish", x.finish, "text", {maxlength:"80"}), inp(L("leadDaysOpt", null, "Lead time (days)"), "leadDays", x.leadDays, "number", {min:"0", max:"365", inputmode:"numeric"})));
    b.appendChild(row(inp(L("qtyLbl", null, "Quantity"), "qty", x.qty, "text", {inputmode:"decimal"}), inp(L("unit", null, "Unit"), "unit", x.unit, "text", {maxlength:"12"})));
    b.appendChild(inp(L("clientPrice", null, "Client price (each)"), "price", x.price, "text", {inputmode:"decimal", placeholder:L("needsInput", null, "Needs input")}));
    b.appendChild(hint(L("priceHint", null, "Use the supplier's quote or price list. Leave it empty if you don't have one: it shows as Needs input and the client can't choose it yet."), "need"));
    b.appendChild(row(inp(L("supplier", null, "Supplier"), "supplier", x.supplier, "text", {maxlength:"80"}), inp(L("supplierUrl", null, "Supplier link (https://)"), "supplierUrl", x.supplierUrl, "url", {maxlength:"500", placeholder:"https://"})));
    var fl = function(label, list, max, accept){ var w = mk("div"), lb = mk("span", "hint", label), box = mk("div", "files"); w.appendChild(lb); w.appendChild(box);
      var paint = function(){ while (box.firstChild) box.removeChild(box.firstChild);
        list.forEach(function(id, i){ var t = mk("span", null, (accept === "image/*" ? L("photo", null, "Photo") : L("spec", null, "Spec sheet")) + " " + (i + 1) + " ");
          var x0 = mk("button", null, "×"); x0.type = "button"; x0.setAttribute("aria-label", L("remove", null, "Remove")); x0.style.cssText = "min-height:28px;padding:0 8px"; x0.addEventListener("click", function(){ list.splice(i, 1); paint(); }); t.appendChild(x0); box.appendChild(t); });
        if (list.length < max){ var up = mk("button", null, L("addFile", null, "Add")); up.type = "button"; up.addEventListener("click", function(){
          var fi = mk("input"); fi.type = "file"; fi.accept = accept; fi.onchange = function(){ var file = fi.files && fi.files[0]; if (!file) return; up.disabled = true; up.textContent = L("uploading", null, "Uploading…");
            window.claude.use("assets").then(function(a){ return a.upload(file, {money:false}); }).then(function(r){ if (r && FILE.test(String(r.id))) list.push(r.id); paint(); }, function(e){ toast((e && e.message) || L("failed", null, "Couldn't save that. Please try again.")); paint(); }); };
          fi.click(); }); box.appendChild(up); } };
      paint(); return w; };
    b.appendChild(fl(L("photos", null, "Photos (up to 8)"), photos, 8, "image/*"));
    b.appendChild(fl(L("specs", null, "Spec sheets (PDF, up to 4)"), specs, 4, "application/pdf,image/*"));
    b.appendChild(inp(L("notes", null, "Notes"), "notes", x.notes, "textarea", {rows:"2", maxlength:"1000"}));
    if (o){ var ck = mk("label", "ck"), c0 = mk("input"); c0.type = "checkbox"; c0.name = "withdrawn"; c0.checked = !!x.withdrawn; ck.appendChild(c0); ck.appendChild(mk("span", null, L("withdraw", null, "Withdrawn (the client no longer sees it)"))); b.appendChild(ck); }
  }, function(f){
    var url = f.supplierUrl.value.trim(); if (url && !host(url)) throw new Error(L("httpsOnly", null, "The supplier link must start with https://"));
    var data = {name:f.name.value.trim(), maker:f.maker.value.trim(), model:f.model.value.trim(), finish:f.finish.value.trim(), qty:numOrNull(f.qty.value) || 1, unit:f.unit.value.trim(),
      price:numOrNull(f.price.value), leadDays:f.leadDays.value.trim(), supplier:f.supplier.value.trim(), supplierUrl:url, photos:photos, specs:specs, notes:f.notes.value.trim(), withdrawn:!!(f.withdrawn && f.withdrawn.checked)};
    if (!data.name) throw new Error(L("needName", null, "Give the option a name"));
    return act("option", {selection:s.id, id:o ? o.id : null, data:data}).then(function(){ return L("saved", null, "Saved"); });
  });
}
function costDlg(o){
  var c = o.cost || {};
  dialog(L("costTitle", null, "Our cost (office only)"), function(b){
    b.appendChild(row(inp(L("unitCost", null, "Our cost (each)"), "unitCost", c.unitCost, "text", {inputmode:"decimal", placeholder:L("needsInput", null, "Needs input")}),
      inp(L("markupOpt", null, "Markup (%)"), "markup", c.markupPct, "text", {inputmode:"decimal", placeholder:L("needsInput", null, "Needs input")})));
    b.appendChild(inp(L("costNotes", null, "Where the cost comes from"), "notes", c.notes, "textarea", {rows:"2", maxlength:"500"}));
    b.appendChild(hint(L("costHint", null, "Only owner, admin and office ever see this. Never shown to field, clients or subs.")));
  }, function(f){ return act("cost", {id:o.id, unitCost:numOrNull(f.unitCost.value), markup:numOrNull(f.markup.value), notes:f.notes.value.trim()}).then(function(){ return L("saved", null, "Saved"); }); });
}
function reopenDlg(s){
  dialog(L("reopenTitle", null, "Reopen this selection"), function(b){
    b.appendChild(inp(L("reason", null, "Why? (required, kept in the record)"), "reason", "", "textarea", {rows:"3", maxlength:"500"}));
    b.appendChild(hint(L("reopenHint", null, "The earlier approval stays in the record. Update or void its change-order draft yourself.")));
  }, function(f){ var r = f.reason.value.trim(); if (!r) throw new Error(L("reasonNeed", null, "Say why")); return act("reopen", {id:s.id, reason:r}).then(function(){ return L("reopened", null, "Reopened"); }); });
}
function purchaseDlg(s, pu){
  dialog(L("update", null, "Update status"), function(b){
    b.appendChild(sel(L("status", null, "Status"), "status", [["to_order", L("st.to_order", null, "To order")], ["ordered", L("st.ordered", null, "Ordered")], ["delivered", L("st.delivered", null, "Delivered")]], pu.status));
    b.appendChild(row(inp(L("date", null, "Date"), "date", "", "date"), inp(L("orderNoLbl", null, "Order number"), "orderNo", pu.orderNo, "text", {maxlength:"60"})));
  }, function(f){ return act("purchase", {id:s.id, status:f.status.value, date:f.date.value, orderNo:f.orderNo.value.trim()}).then(function(){ return L("saved", null, "Saved"); }); });
}
function remindDlg(){
  var cl = st.d.clients || [];
  dialog(L("remind", null, "Send reminder"), function(b){
    if (!cl.length){ b.appendChild(hint(L("noClients", null, "No client has a portal on this project yet."))); return; }
    b.appendChild(sel(L("to", null, "To"), "portal", cl.map(function(c){ return [c.id, c.name + (c.lastReminder ? " · " + L("lastSent", {date:fdate(c.lastReminder)}, "last {date}") : "")]; }), cl[0].id));
    b.appendChild(inp(L("noteOpt", null, "Note (optional)"), "note", "", "textarea", {rows:"2", maxlength:"300"}));
    b.appendChild(hint(L("remindHint", null, "This puts a notice at the top of their Selections screen listing what is due in the next 14 days. Nothing is emailed or texted.")));
  }, cl.length ? function(f){ return act("remind", {portal:f.portal.value, note:f.note.value.trim()}).then(function(j){ return L("reminded", {n:j.result}, "Notice added ({n} due)"); }); } : null, L("addNotice", null, "Add notice"));
}
function copyDlg(){
  var ps = []; try { ps = (H().allData().projects || []).filter(function(p){ return p.id !== st.pid; }); } catch(e){}
  dialog(L("copy", null, "Copy from a project"), function(b){
    if (!ps.length){ b.appendChild(hint(L("noProjects", null, "No other projects."))); return; }
    b.appendChild(sel(L("fromProject", null, "From"), "from", ps.map(function(p){ return [p.id, p.name || p.id]; }), ps[0].id));
    b.appendChild(hint(L("copyHint", null, "Copies rooms, names and options. Prices, allowances and sharing are not copied: fill them in for this job.")));
  }, ps.length ? function(f){ return act("copy", {from:f.from.value}).then(function(j){ return L("copied", {n:j.result}, "{n} copied"); }); } : null, L("copyBtn", null, "Copy"));
}
function estDlg(){
  var lines = null;
  dialog(L("fromEst", null, "Names from estimate"), function(b, f){
    var box = mk("div"); box.style.cssText = "display:flex;flex-direction:column;gap:4px"; box.appendChild(hint(L("loadingLines", null, "Loading the estimate…"))); b.appendChild(box);
    b.appendChild(hint(L("estHint", null, "Adds allowances with these names only. Each amount stays Needs input until you enter it from the contract with its page."), "need"));
    fetch("/api/hub/selections?estimate=1&project=" + encodeURIComponent(st.pid), {credentials:"same-origin", cache:"no-store"}).then(function(r){ return r.ok ? r.json() : {lines:[]}; }).catch(function(){ return {lines:[]}; }).then(function(j){
      lines = Array.isArray(j.lines) ? j.lines : []; while (box.firstChild) box.removeChild(box.firstChild);
      if (!lines.length){ box.appendChild(hint(L("estNone", null, "This project's estimates have no allowance lines."))); return; }
      lines.forEach(function(l, i){ var ck = mk("label", "ck"), c0 = mk("input"); c0.type = "checkbox"; c0.name = "l" + i; c0.checked = true; ck.appendChild(c0); ck.appendChild(mk("span", null, l.description + " · " + l.estimate)); box.appendChild(ck); }); });
  }, function(f){
    var pick = (lines || []).filter(function(l, i){ return f["l" + i] && f["l" + i].checked; }); if (!pick.length) throw new Error(L("pickOne", null, "Tick at least one"));
    return pick.reduce(function(p, l){ return p.then(function(){ return act("allowance", {id:null, name:String(l.description || "").slice(0, 120), amount:null, doc:"", page:"", from:L("estLine", {est:l.estimate, line:l.line}, "estimate {est}, line {line}")}); }); }, Promise.resolve())
      .then(function(){ return L("added", {n:pick.length}, "{n} added: fill in each amount from the contract"); });
  }, L("addBtn", null, "Add"));
}
// The approval record, printed (or saved as PDF from the print window)
function printRec(s){
  var old = document.getElementById("ub-sel-print"); if (old) old.remove();
  var w = mk("div"); w.id = "ub-sel-print";
  var p = null; try { p = (H().allData().projects || []).filter(function(x){ return x.id === st.pid; })[0]; } catch(e){}
  w.appendChild(mk("h1", null, L("printTitle", {title:s.title}, "Selection record: {title}")));
  w.appendChild(mk("p", null, (p && p.name ? p.name + " · " : "") + (s.room || "") + " · " + cat(s.category)));
  var ol = mk("ol"); (s.record || []).forEach(function(r){ var li = mk("li");
    li.appendChild(mk("div", null, (r.kind === "reopen" ? L("reopenedBy", {who:r.by, at:ftime(r.at)}, "Reopened by {who}, {at}") : L("approvedBy", {who:r.by, at:ftime(r.at)}, "Approved by {who}, {at}"))
      + (r.how === "office_on_behalf" ? " (" + L("officeFor", null, "office, for the client") + (r.note ? ": " + r.note : "") + ")" : "")));
    if (r.text) li.appendChild(mk("p", null, "“" + r.text + "”")); ol.appendChild(li); });
  w.appendChild(ol); w.appendChild(mk("p", null, L("printFoot", null, "Times are Mountain Time, recorded by the server. No signatures are stored.")));
  document.body.appendChild(w); document.body.classList.add("ub-sel-printing");
  var done = function(){ document.body.classList.remove("ub-sel-printing"); w.remove(); removeEventListener("afterprint", done); };
  addEventListener("afterprint", done); setTimeout(function(){ try { window.print(); } catch(e){ done(); } }, 50);
}

// ---------- Company View: due soon across every job (money people; the route refuses anyone else) ----------
// where the box goes: Company View's dashboard, or All Projects on the Selections section (src/hub/allprojects.ts)
function dueHost(){ var c = document.getElementById("v-company"), a = document.getElementById("v-all");
  if (c && !c.hidden) return c; if (st.view === "selections" && a && document.body.classList.contains("is-company")) return a; return null; }
function due(){
  if (GUEST || st.off || window.__ubMoney !== true) return; var host0 = dueHost(); if (!host0) return;   // can_money only (0043): no refused call for the crew
  // both redraw themselves as data arrives (not always through render()): put the box back when it is wiped
  if (!host0.__ubSelObs){ host0.__ubSelObs = new MutationObserver(function(){ if (st.due && st.due.length && !document.getElementById("ub-sel-due") && H().pid === H().COMPANY && dueHost() === host0) paintDue(); });
    host0.__ubSelObs.observe(host0, {childList:true}); }
  if (!st.dueBusy && Date.now() - st.dueAt > 60000){ st.dueBusy = true;
    fetch("/api/hub/selections?due=1", {credentials:"same-origin", cache:"no-store"}).then(function(r){ return r.ok ? r.json() : null; }).catch(function(){ return null; })
      .then(function(j){ st.dueBusy = false; st.dueAt = Date.now(); st.due = j && Array.isArray(j.due) ? j.due : []; if (j && j.off) st.off = true; paintDue(); }); }
  paintDue();
}
function paintDue(){
  var host0 = dueHost(), box = document.getElementById("ub-sel-due"); if (!host0){ if (box) box.remove(); return; }
  if (!st.due || !st.due.length){ if (box) box.remove(); return; }
  if (box && box.parentNode === host0 && box.getAttribute("data-k") === JSON.stringify(st.due)) return;
  if (box) box.remove(); box = mk("div", "panel"); box.id = "ub-sel-due"; box.setAttribute("data-k", JSON.stringify(st.due));
  box.appendChild(mk("h3", null, L("dueTitle", {n:st.due.length}, "Selections due soon ({n})")));
  st.due.slice(0, 12).forEach(function(x){ var b = mk("button"); b.type = "button";
    b.appendChild(mk("b", null, x.title)); b.appendChild(mk("span", null, (x.projectName || x.project) + (x.room ? " · " + x.room : "")));
    b.appendChild(mk("span", x.overdue ? "late" : null, x.overdue ? L("lateShort", {date:fdate(x.neededBy)}, "Late: needed {date}") : L("dueShort", {date:fdate(x.neededBy)}, "Needed {date}")));
    b.addEventListener("click", function(){ try { H().openAt(x.project, "selections"); } catch(e){} }); box.appendChild(b); });
  host0.insertBefore(box, host0.firstChild);
}

window.__ubSel = function(pid, view){
  if (!pid) return;
  st.view = view;
  if (pid === H().COMPANY){ setTimeout(due, 0); return; }
  load(pid, false);
  if (view === "selections") setTimeout(draw, 0);
};
window.__ubSelKick = function(){ try { window.__ubSel(H().pid, null); } catch(e){} };
})();
`;

type Fix = { name: string; find: string; replace: string };
const RENDER = "function render(){\n  try { topSync(); } catch(e){}";
export const SELECTIONS_FIXES: Fix[] = [
  { name: "sel-tab-list", find: '"closeout","rfis"', replace: '"closeout","rfis","selections"' },
  {
    name: "sel-tab-button",
    find: '<button class="tab side-btn" role="tab" data-tab="closeout"',
    replace: `<button class="tab side-btn ub-sel-off" role="tab" data-tab="selections" aria-selected="false" aria-label="Selections" type="button">${ICON}<span class="side-lbl">Selections</span></button>\n    <button class="tab side-btn" role="tab" data-tab="closeout"`,
  },
  { name: "sel-section", find: '<section id="v-closeout" class="stack" hidden></section>', replace: `${STYLE}<section id="v-selections" class="stack" hidden></section><section id="v-closeout" class="stack" hidden></section>` },
  { name: "sel-render-hook", find: RENDER, replace: RENDER + "\n  try { if (window.__ubSel) window.__ubSel(pid, view); } catch(e){}" },
  { name: "sel-script", find: "/* ---------- change orders ---------- */", replace: SCRIPT + "\n/* ---------- change orders ---------- */" },
];

// All fixes or none: if any text moved, the Hub loads exactly as before (no Selections tab).
export function withSelections(html: string): string {
  let out = html;
  for (const f of SELECTIONS_FIXES) {
    if (out.split(f.find).length - 1 !== 1) return html;
    out = out.replace(f.find, () => f.replace);
  }
  return out;
}
