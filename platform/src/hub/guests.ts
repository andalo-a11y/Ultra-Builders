// "From clients & subs" tab + "Add photos" on Site Photos (owner decisions 2026-12-07; plan docs/adr/plan-photos-copy.md;
// migration 0020). Clients and subs send photos and files from their shared pages or "Send files to us"; each one is a
// record at projects/<id>/guestphotos/g_<file id> (written by the database, public.guest_file_done). Only the sender and
// our staff can open those files until the office adds one to a shared item here:
//   • Add to <punch item / RFI>  → appended to that record's attachments (a share showing "Photos & files" then shows it)
//   • Add to Site Photos          → a photo day photos/web_<YYYYMMDD> (source "web")
//   • Mark handled / Open file
// Staff can also add photos to Site Photos straight from the website (no Dropbox needed).
// Added to the Hub page like the RFIs tab (needs the RFIs tab: the fixes hook into text it adds). A fix whose text
// changed means the page loads without this tab.

type Fix = { name: string; find: string; replace: string };

export const GUEST_FIXES: Fix[] = [
  { name: "guests-tab-list", find: '"punch","closeout","rfis"];', replace: '"punch","closeout","rfis","guests"];' },
  {
    name: "guests-tab-button",
    find: '<button class="tab side-btn" role="tab" data-tab="documents"',
    replace: '<button class="tab side-btn" role="tab" data-tab="guests" aria-selected="false" aria-label="From Clients &amp; Subs" type="button"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 13.5V18a1.5 1.5 0 0 0 1.5 1.5h13A1.5 1.5 0 0 0 20 18v-4.5"/><path d="M4 13.5l2.2-7A1.5 1.5 0 0 1 7.6 5.5h8.8a1.5 1.5 0 0 1 1.4 1l2.2 7"/><path d="M4 13.5h4.5l1 2h5l1-2H20"/></svg><span class="side-lbl">From Clients &amp; Subs<span class="side-n" id="c-gst">0</span></span></button><button class="tab side-btn" role="tab" data-tab="documents"',
  },
  { name: "guests-section", find: '<section id="v-rfis" class="stack" hidden></section>', replace: '<section id="v-rfis" class="stack" hidden></section><section id="v-guests" class="stack" hidden></section>' },
  {
    name: "guests-render-hook",
    find: "try { if (window.__ubRfis) window.__ubRfis(pid, view); } catch(e){}",
    replace: "try { if (window.__ubRfis) window.__ubRfis(pid, view); } catch(e){}\n  try { if (window.__ubGuests) window.__ubGuests(pid, view); } catch(e){}",
  },
];

/** Needs the page with the RFIs tab already added; null if any hook text is missing (then no tab, nothing breaks). */
export function withGuests(html: string | null) {
  if (!html) return null;
  for (const f of GUEST_FIXES) {
    if (html.split(f.find).length - 1 !== 1) return null;
    html = html.replace(f.find, () => f.replace);
  }
  return html;
}

const jsStr = (t: string) => JSON.stringify(t).replace(/</g, "\\u003c");

export const guestsScript = (me: string) => `(function(){
"use strict";
var ME = ${jsStr(me)};
var SEC = {"hub-punch":{l:"Punch item", coll:"punch"}, "hub-rfis":{l:"RFI", coll:"rfis"}, "hub-photos":{l:"Site Photos"}, "office":{l:"Sent to the office"}};
var ROLE = {client:"Client", sub:"Sub"};
var esc = function(s){ return String(s == null ? "" : s).replace(/[&<>"']/g, function(c){ return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]; }); };
var ID = /^[0-9a-f]{32}$/;
var IMG = /^image\\/(jpeg|png|webp|gif)$/;
var H = function(){ return window.__hubAPI || {}; };
var toast = function(t){ if (H().toast) H().toast(t); };
var today = function(){ var d = new Date(); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
var size = function(n){ n = +n || 0; return n >= 1048576 ? (n / 1048576).toFixed(1) + " MB" : n >= 1024 ? Math.round(n / 1024) + " KB" : n + " B"; };
var when = function(s){ try { return new Date(s).toLocaleString("en-US", {month:"short", day:"numeric", hour:"numeric", minute:"2-digit"}); } catch(e){ return ""; } };
var db = null, cur = null, unsub = null, list = [], showAll = false, busy = {};

function count(){ var c = document.getElementById("c-gst"); if (c) c.textContent = list.filter(function(x){ return x.status !== "done"; }).length; }
function fileOf(x){ var f = x.file || {}; return ID.test(f.id || "") ? f : null; }
function render(){
  count();
  var el = document.getElementById("v-guests"); if (!el || el.hidden) return;
  var rows = list.slice().sort(function(a, b){ return String(b.at || "").localeCompare(String(a.at || "")); });
  var open = rows.filter(function(x){ return x.status !== "done"; }), shown = showAll ? rows : open;
  var head = '<div class="toolbar"><div class="grow"><h2>From Clients &amp; Subs</h2><span class="muted">Photos and files clients and subs sent from their shared pages. Only they and our staff can open them until you add one to an item. ' + open.length + ' new</span></div>'
    + (rows.length ? '<div class="chips gst-chips" role="group" aria-label="Show"><button class="chip" type="button" data-gst-show="open" aria-pressed="' + !showAll + '">New</button><button class="chip" type="button" data-gst-show="all" aria-pressed="' + showAll + '">All ' + rows.length + '</button></div>' : '') + '</div>';
  if (!shown.length) { el.innerHTML = head + '<div class="empty panel"><h3>' + (rows.length ? "All Caught Up" : "Nothing Sent Yet") + '</h3><p>' + (rows.length ? "Everything clients and subs sent has been handled." : "When a client or sub adds a photo to a shared punch item, RFI or Site Photos, or uses “Send files to us”, it shows up here.") + '</p></div>'; return; }
  el.innerHTML = head + '<div class="gst-list">' + shown.map(function(x){
    var f = fileOf(x); if (!f) return "";
    var url = "/_blob/" + f.id, sec = SEC[x.section] || {l:"Upload"}, img = IMG.test(f.contentType || "");
    var target = x.item && sec.coll ? sec.l + (x.itemTitle ? ": " + x.itemTitle : "") : sec.l;
    var acts = (x.item && sec.coll ? '<button class="btn btn-sm" type="button" data-gst-item="' + esc(x.id) + '"' + (x.addedTo ? ' disabled' : '') + '>' + (x.addedTo ? "Added to the " + esc(sec.l.toLowerCase()) : "Add to this " + esc(sec.l.toLowerCase())) + '</button>' : '')
      + (img ? '<button class="btn btn-sm" type="button" data-gst-photos="' + esc(x.id) + '"' + (x.inPhotos ? ' disabled' : '') + '>' + (x.inPhotos ? "In Site Photos" : "Add to Site Photos") + '</button>' : '')
      + '<a class="btn btn-sm" href="' + esc(url) + '" target="_blank" rel="noopener">Open file ↗</a>'
      + (x.status !== "done" ? '<button class="btn btn-sm" type="button" data-gst-done="' + esc(x.id) + '">Mark handled</button>' : '<button class="btn btn-sm" type="button" data-gst-undo="' + esc(x.id) + '">Mark new</button>');
    return '<article class="gst panel' + (x.status === "done" ? " done" : "") + '" data-gst="' + esc(x.id) + '">'
      + (img ? '<a class="gst-th" href="' + esc(url) + '" target="_blank" rel="noopener"><img loading="lazy" decoding="async" src="' + esc(url + '?s=t') + '" alt="' + esc(f.name || "Photo") + '"></a>' : '<a class="gst-th file" href="' + esc(url) + '" target="_blank" rel="noopener"><span>' + esc(((/\\.([a-z0-9]{1,4})$/i.exec(f.name || "") || [])[1] || "file").toUpperCase()) + '</span></a>')
      + '<div class="gst-main"><div class="gst-h"><b>' + esc(f.name || "File") + '</b><span class="pill ' + (x.status === "done" ? "paid" : "submitted") + '">' + (x.status === "done" ? "Handled" : "New") + '</span></div>'
      + '<div class="faint">' + esc([x.byName || ROLE[x.role] || "Guest", target, when(x.at), size(f.size)].filter(Boolean).join(" · ")) + '</div>'
      + (x.note ? '<p class="gst-note">' + esc(x.note) + '</p>' : '')
      + (x.handledBy ? '<div class="faint" style="font-size:12px">' + esc((x.status === "done" ? "Handled by " : "Last change by ") + x.handledBy + (x.handledAt ? " · " + when(x.handledAt) : "")) + '</div>' : '')
      + '<div class="gst-acts">' + acts + '</div></div></article>';
  }).join("") + '</div>';
}

function mark(x, patch){ return db.doc("projects/" + cur + "/guestphotos/" + x.id).set(Object.assign({}, x, patch, {handledBy:ME || "Office", handledAt:new Date().toISOString()}, {id:undefined})); }
function attachment(x){ var f = fileOf(x); return {id:f.id, url:"/_blob/" + f.id, name:f.name || "File", contentType:f.contentType || "", size:f.size || 0, added:today(), by:x.byName || "", fromGuest:true}; }

async function addToItem(x){
  var sec = SEC[x.section]; if (!sec || !sec.coll || !x.item) return;
  var ref = db.doc("projects/" + cur + "/" + sec.coll + "/" + x.item), snap = await ref.get();
  if (!snap.exists) { toast("That " + sec.l.toLowerCase() + " was deleted."); return; }
  var d = snap.data() || {}, a = Array.isArray(d.attachments) ? d.attachments.slice() : [];
  if (!a.some(function(y){ return y && y.id === x.file.id; })) a.push(attachment(x));
  await ref.update({attachments:a});
  await mark(x, {addedTo:sec.coll + "/" + x.item, status:"done"});
  toast("Added to the " + sec.l.toLowerCase() + ". Anyone it's shared with (with Photos & files) can see it now.");
}
// one photo day per date for photos added on the website: photos/web_<YYYYMMDD>
async function addPhotos(files, date){
  date = date || today();
  var ref = db.doc("projects/" + cur + "/photos/web_" + date.replace(/-/g, "")), snap = await ref.get();
  var d = snap.exists ? (snap.data() || {}) : {date:date, building:"", count:0, thumbs:[], source:"web"};
  var th = Array.isArray(d.thumbs) ? d.thumbs.slice() : [];
  files.forEach(function(f){ if (!th.some(function(t){ return t.f === "/_blob/" + f.id; })) th.push({f:"/_blob/" + f.id, name:f.name || "Photo", by:f.by || ""}); });
  var n = th.length;
  await ref.set(Object.assign({}, d, {date:d.date || date, thumbs:th, count:Math.max(n, (+d.count || 0) - ((d.thumbs || []).length) + n), source:d.source || "web", updatedAt:new Date().toISOString()}));
}
async function guestToPhotos(x){
  var f = fileOf(x); if (!f) return;
  await addPhotos([{id:f.id, name:f.name, by:x.byName || ""}], String(x.at || "").slice(0, 10) || today());
  await mark(x, {inPhotos:true, status:x.item ? x.status : "done"});
  toast("Added to Site Photos.");
}

document.addEventListener("click", function(e){
  var t = e.target.closest && e.target.closest("[data-gst-show],[data-gst-item],[data-gst-photos],[data-gst-done],[data-gst-undo],[data-ph-webadd]"); if (!t) return;
  if (t.hasAttribute("data-gst-show")) { showAll = t.getAttribute("data-gst-show") === "all"; render(); return; }
  if (t.hasAttribute("data-ph-webadd")) { pickPhotos(); return; }
  var id = t.getAttribute("data-gst-item") || t.getAttribute("data-gst-photos") || t.getAttribute("data-gst-done") || t.getAttribute("data-gst-undo");
  var x = list.find(function(y){ return y.id === id; }); if (!x || !db || busy[id]) return;
  busy[id] = true; t.disabled = true;
  var job = t.hasAttribute("data-gst-item") ? addToItem(x) : t.hasAttribute("data-gst-photos") ? guestToPhotos(x)
    : mark(x, {status:t.hasAttribute("data-gst-done") ? "done" : "new"});
  Promise.resolve(job).catch(function(err){ toast("Couldn't do that: " + ((err && err.message) || "try again.")); })
    .then(function(){ delete busy[id]; t.disabled = false; });
});

// ---- staff: "Add photos" on Site Photos (photos lose GPS/camera data on the device: ubPrep in the shim) ----
function pickPhotos(){
  if (!cur || cur.indexOf("__") === 0) return;
  var i = document.createElement("input"); i.type = "file"; i.multiple = true; i.accept = "image/*";
  i.onchange = function(){ upload(Array.prototype.slice.call(i.files || [])); };
  i.click();
}
function upload(files){
  if (!files.length || !window.claude) return;
  var btn = document.querySelector("[data-ph-webadd]"), pidNow = cur;
  window.claude.use("assets").then(function(assets){
    var done = [], n = 0;
    var set = function(){ if (btn) { btn.disabled = n < files.length; btn.textContent = n < files.length ? "Uploading " + (n + 1) + " of " + files.length + "…" : "+ Add photos"; } };
    set();
    return files.reduce(function(chain, f){
      return chain.then(function(){
        if (!/^image\\//.test(f.type) && !/\\.(heic|heif)$/i.test(f.name)) { toast(f.name + " isn't a photo. Put files on an item or in Documents."); return; }
        return assets.upload(f, {money:false}).then(function(r){ done.push({id:r.id, name:r.name || f.name, by:ME}); })
          .catch(function(e){ toast((e && e.message) || ("Couldn't upload " + f.name)); });
      }).then(function(){ n++; set(); });
    }, Promise.resolve()).then(function(){
      if (!done.length || pidNow !== cur) return;
      return addPhotos(done).then(function(){ toast(done.length === 1 ? "Photo added to Site Photos" : done.length + " photos added to Site Photos"); });
    });
  }).catch(function(e){ toast("Couldn't add the photos: " + ((e && e.message) || "try again.")); })
    .then(function(){ if (btn) { btn.disabled = false; btn.textContent = "+ Add photos"; } });
}
// the Hub redraws Site Photos often; put the button back each time
var phObs = null;
function photoButton(){
  var el = document.getElementById("v-photos"); if (!el) return;
  var put = function(){
    if (cur && cur.indexOf("__") === 0) return;
    var bar = el.querySelector(".toolbar"); if (!bar || bar.querySelector("[data-ph-webadd]")) return;
    var b = document.createElement("button"); b.type = "button"; b.className = "btn btn-primary"; b.setAttribute("data-ph-webadd", ""); b.textContent = "+ Add photos";
    bar.appendChild(b);
  };
  if (!phObs) { phObs = new MutationObserver(put); phObs.observe(el, {childList:true}); }
  put();
}

function watch(pid){
  if (unsub) { try { unsub(); } catch(e){} unsub = null; }
  cur = pid; list = []; count();
  if (!pid || pid.indexOf("__") === 0) return;
  unsub = db.collection("projects/" + pid + "/guestphotos").onSnapshot(function(s){
    if (cur !== pid) return;
    list = s.docs.map(function(x){ return Object.assign({}, x.data(), {id:x.id}); }); render();
  }, function(){ list = []; render(); });
}
window.__ubGuests = function(pid, view){
  if (!window.claude || !window.claude.use) return;
  if (!db) { window.claude.use("db").then(function(d){ db = d; window.__ubGuests(pid, view); }); return; }
  if (pid !== cur) watch(pid); else render();
  photoButton();
};
})();`;

export const GUESTS_STYLE = `<style>
.gst-chips{display:flex;gap:6px}.gst-chips .chip[aria-pressed="true"]{background:#fff!important;color:#111!important}
.gst-list{display:grid;gap:10px}
/* article.gst only: the schedule's status dot is also .gst (span), and this rule blew it up over the phase name (design audit 2026-12-09) */
article.gst{display:flex;gap:14px;align-items:flex-start;padding:12px}
article.gst.done{opacity:.72}
.gst-th{flex:none;width:96px;height:96px;border-radius:10px;overflow:hidden;background:rgba(255,255,255,.06);display:flex;align-items:center;justify-content:center;color:inherit;text-decoration:none}
.gst-th img{width:100%;height:100%;object-fit:cover}
.gst-th.file span{font:700 13px/1 var(--mono,monospace);opacity:.8}
.gst-main{flex:1;min-width:0;display:grid;gap:4px}
.gst-h{display:flex;gap:8px;align-items:center}.gst-h b{flex:1;min-width:0;overflow-wrap:anywhere}
.gst-note{margin:2px 0;white-space:pre-wrap}
.gst-acts{display:flex;gap:6px;flex-wrap:wrap;margin-top:4px}
@media (max-width:560px){article.gst{flex-direction:column}.gst-th{width:100%;height:180px}}
</style>`;
