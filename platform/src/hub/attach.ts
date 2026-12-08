// "Attachments" on every Hub form that didn't have one (owner request 2026-12-07; plan docs/adr/plan-photos-copy.md):
// schedule phases, change orders, draws, calendar events/inspections and closeout items (RFIs call the same box from
// src/hub/rfis.ts). Photos, screenshots, PDFs, videos, Office files and CAD drawings, up to 500 MB each; photos lose
// their GPS/camera data on the device (src/lib/file-types.ts, ubPrep in the shim). The files are listed on the record as
// attachments: [{id, url, name, contentType, size, added, by}] — the same shape punch items already use, so a share
// (0019/0020) can show them to clients and subs.
// Added to the Hub page like the RFIs tab: each fix names the exact text it expects once. A fix whose text the artifact
// changed is skipped (that form simply has no Attachments box) instead of breaking the page.
import { ACCEPT_ALL } from "@/lib/file-types";

type Fix = { name: string; find: string; replace: string };

const mount = (money: boolean) => `try { window.__ubAttMount && window.__ubAttMount(d, ${money}); } catch(e){} `;
const FORMS: Fix[][] = [
  [
    { name: "att-phase-mount", find: '$("#ph-save").onclick = async () => {', replace: mount(false) + '$("#ph-save").onclick = async () => {' },
    { name: "att-phase-save", find: 'await D("phases/" + d.id).set(out)', replace: 'await D("phases/" + d.id).set(window.__ubAttOut(out, d))' },
  ],
  [
    { name: "att-co-mount", find: '$("#co-save").onclick = async () => {', replace: mount(true) + '$("#co-save").onclick = async () => {' },
    { name: "att-co-save", find: 'await D("changeOrders/" + d.id).set(out)', replace: 'await D("changeOrders/" + d.id).set(window.__ubAttOut(out, d))' },
  ],
  [
    { name: "att-draw-mount", find: '$("#d-save").onclick = async () => {', replace: mount(true) + '$("#d-save").onclick = async () => {' },
    { name: "att-draw-save1", find: 'await D("draws/" + d.id).set({number:n,', replace: 'await D("draws/" + d.id).set(window.__ubAttOut({number:n,' },
    { name: "att-draw-save2", find: 'notes:$("#d-notes").value.trim(), updatedAt:new Date().toISOString()});', replace: 'notes:$("#d-notes").value.trim(), updatedAt:new Date().toISOString()}, d));' },
  ],
  [
    { name: "att-event-mount", find: '$("#ev-save").onclick = async () => {', replace: mount(false) + '$("#ev-save").onclick = async () => {' },
    { name: "att-event-save", find: 'try { await db.doc(path()).set(out); closeModal(); toast(isNew ? "Event added"', replace: 'try { await db.doc(path()).set(window.__ubAttOut(out, d)); closeModal(); toast(isNew ? "Event added"' },
  ],
  [
    { name: "att-closeout-mount", find: '$("#cl-save").onclick = async () => {', replace: mount(false) + '$("#cl-save").onclick = async () => {' },
    { name: "att-closeout-save", find: 'await D("closeout/" + d.id).set(out)', replace: 'await D("closeout/" + d.id).set(window.__ubAttOut(out, d))' },
  ],
];

// The existing upload spots (invoices, estimates, documents, punch items) take the new types and size too.
// Since the Spanish fixes (scripts/hub-i18n-fixes.mjs, hub-i18n-office.mjs) the hints, the size / type errors and the
// punch label come from the word list (hub.m.pdfImg, hub.m.pdfPhoto, hub.m.up.tooBig, hub.m.up.badType, hub.p.upload
// in src/lib/i18n/en.ts / es.ts), which carries this wording; the text fixes below only apply to an untranslated page.
const WORDING: Fix[] = [
  { name: "att-accept-slots", find: 'accept="application/pdf,image/*"', replace: `accept="${ACCEPT_ALL}"` },
  { name: "att-accept-punch", find: 'accept="image/*,video/*,application/pdf"', replace: `accept="${ACCEPT_ALL}"` },
  { name: "att-hint-docs", find: "PDF or image, up to 20 MB each.", replace: "Photos, PDFs, videos, Office or CAD files, up to 500 MB each." },
  { name: "att-hint-slots", find: "PDF or photo, up to 20 MB each.", replace: "Photos, PDFs, videos, Office or CAD files, up to 500 MB each." },
  { name: "att-err-size", find: " is over 20 MB.", replace: " is over 500 MB." },
  { name: "att-err-type", find: "isn't a supported file type. Use PDF or an image.", replace: "isn't a supported file type. Photos, PDFs, videos, Office, CSV and CAD files are fine." },
  { name: "att-punch-label", find: "<small>Upload photo, video or PDF</small>", replace: "<small>Add photos or files</small>" },
];

export function withAttachments(html: string) {
  const once = (h: string, f: Fix) => h.split(f.find).length - 1 === 1;
  for (const group of FORMS) {
    if (!group.every((f) => once(html, f))) continue;          // all or nothing per form: never save without the box
    for (const f of group) html = html.replace(f.find, () => f.replace);
  }
  for (const f of WORDING) if (once(html, f)) html = html.replace(f.find, () => f.replace);
  return html;
}

export const ATTACH_STYLE = `<style>
.ub-att{margin-top:14px;border:1px dashed rgba(255,255,255,.22);border-radius:12px;padding:12px;display:flex;flex-direction:column;gap:8px;transition:border-color var(--dur-out,120ms) ease,background var(--dur-out,120ms) ease}
.ub-att.over{border-color:var(--accent,#6aa8ff);background:rgba(106,168,255,.08)}
.ub-att-h{display:flex;align-items:baseline;gap:10px;flex-wrap:wrap}.ub-att-h b{font-size:13px}.ub-att-h small{opacity:.65;font-size:12px}
.ub-att ul{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:4px}
.ub-att li{display:flex;align-items:center;gap:8px;min-height:32px;font-size:13px}
.ub-att li a{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:inherit}
.ub-att li .k{font:600 10px/1 var(--mono,monospace);padding:4px 5px;border-radius:5px;background:rgba(255,255,255,.1);text-transform:uppercase;flex:none}
.ub-att li small{opacity:.6;flex:none}
.ub-att li button{flex:none;min-width:32px;min-height:32px;border:0;background:none;color:inherit;opacity:.65;cursor:pointer;border-radius:8px}
.ub-att li button:hover{opacity:1;background:rgba(255,255,255,.08)}
.ub-att .bar{height:4px;border-radius:2px;background:rgba(255,255,255,.12);overflow:hidden;flex:0 0 90px}.ub-att .bar i{display:block;height:100%;background:var(--accent,#6aa8ff);width:0}
.ub-att label.btn{align-self:flex-start}
</style>`;

export const ATTACH_SCRIPT = `(function(){
"use strict";
var ACCEPT = ${JSON.stringify(ACCEPT_ALL)};
var esc = function(s){ return String(s == null ? "" : s).replace(/[&<>"']/g, function(c){ return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]; }); };
var size = function(n){ n = +n || 0; return n >= 1048576 ? (n / 1048576).toFixed(n >= 104857600 ? 0 : 1) + " MB" : n >= 1024 ? Math.round(n / 1024) + " KB" : n + " B"; };
var kind = function(t, n){ t = String(t || ""); var e = (/\\.([a-z0-9]+)$/i.exec(n || "") || [])[1] || "";
  return /^image\\/(jpeg|png|webp|gif|heic|heif)$/.test(t) ? "photo" : t === "application/pdf" ? "pdf" : /^video/.test(t) ? "video" : e ? e.slice(0, 4) : "file"; };
var ME = function(){ try { return localStorage.getItem("ubp-me") || ""; } catch(e){ return ""; } };
var OPEN = (function(){ var s = window.UBL ? window.UBL("hub.notes.open") : ""; return s && s !== "hub.notes.open" ? String(s) : "Open"; })();
var toast = function(t){ var h = window.__hubAPI; if (h && h.toast) h.toast(t); };

// The save handlers copy d.attachments into what they store (window.__ubAttOut, added to each form's save).
window.__ubAttOut = function(out, d){ if (d && Array.isArray(d.attachments)) out.attachments = d.attachments.slice(); return out; };

// Puts the Attachments box into the form that just opened. d is the record being edited; money = this is a money
// record (change order, draw), so its files are office-only like the record.
window.__ubAttMount = function(d, money){
  var body = document.querySelector("#modal .m-body"); if (!body || body.querySelector(".ub-att")) return;
  d.attachments = Array.isArray(d.attachments) ? d.attachments.slice() : [];   // a copy: Cancel leaves the record as it was
  var box = document.createElement("div"); box.className = "ub-att";
  var err = body.querySelector(".err"); if (err && err.parentNode === body) body.insertBefore(box, err); else body.appendChild(box);
  var busy = [];
  var save = function(){ return document.querySelector("#modal .m-foot .btn-primary"); };
  function draw(){
    box.innerHTML = '<div class="ub-att-h"><b>Attachments</b><small>Photos, screenshots, PDFs, videos, Office or CAD files · up to 500 MB each · or drop files here</small></div>'
      + '<ul>' + d.attachments.map(function(a, i){
        var id = String(a.id || ""), url = a.url && /^\\/_blob\\/[0-9a-f]{32}$/.test(a.url) ? a.url : /^[0-9a-f]{32}$/.test(id) ? "/_blob/" + id : "";
        return '<li><span class="k">' + esc(kind(a.contentType, a.name)) + '</span>' + (url ? '<a href="' + esc(url) + '" target="_blank" rel="noopener" title="' + esc(a.name) + '">' + esc(a.name) + '</a>' : '<span>' + esc(a.name) + '</span>')
          + (url ? '<a class="ubn-open" href="' + esc(url) + '" target="_blank" rel="noopener" style="flex:none">' + esc(OPEN) + ' ↗</a>' : '')
          + '<small>' + esc(size(a.size)) + (a.by ? ' · ' + esc(a.by) : '') + '</small><button type="button" data-att-rm="' + i + '" aria-label="Remove ' + esc(a.name) + '" title="Remove from this item">×</button></li>';
      }).join("") + busy.map(function(b){ return '<li><span class="k">…</span><span style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + esc(b.name) + '</span><span class="bar"><i style="width:' + Math.round(b.p * 100) + '%"></i></span></li>'; }).join("") + '</ul>'
      + '<label class="btn btn-sm">' + (d.attachments.length ? "Attach more" : "Attach files") + '<input type="file" multiple hidden accept="' + esc(ACCEPT) + '"></label>';
    var s = save(); if (s) s.disabled = busy.length > 0;
  }
  function add(files){
    if (!files.length || !window.claude) return;
    window.claude.use("assets").then(function(assets){
      var ok = 0;
      files.reduce(function(chain, f){
        var b = {name: f.name, p: 0}; busy.push(b); draw();
        return chain.then(function(){
          return assets.upload(f, {money: money, onProgress: function(p){ b.p = p; var i = box.querySelectorAll(".bar i")[busy.indexOf(b)]; if (i) i.style.width = Math.round(p * 100) + "%"; }})
            .then(function(r){ ok++; d.attachments.push({id: r.id, url: "/_blob/" + r.id, name: r.name || f.name, contentType: r.contentType, size: r.sizeBytes, added: new Date().toISOString().slice(0, 10), by: ME()}); })
            .catch(function(e){ toast((e && e.message) || ("Couldn't upload " + f.name)); })
            .then(function(){ busy.splice(busy.indexOf(b), 1); if (box.isConnected) draw(); });
        });
      }, Promise.resolve()).then(function(){ if (box.isConnected && ok) toast(ok === 1 ? "Attached. Save to keep it on this item." : ok + " files attached. Save to keep them on this item."); });
    });
  }
  box.addEventListener("change", function(e){ var i = e.target.closest("input[type=file]"); if (!i) return; var f = Array.prototype.slice.call(i.files); i.value = ""; add(f); });
  box.addEventListener("click", function(e){ var b = e.target.closest("[data-att-rm]"); if (!b) return; d.attachments.splice(+b.dataset.attRm, 1); draw(); });
  box.addEventListener("dragover", function(e){ e.preventDefault(); box.classList.add("over"); });
  box.addEventListener("dragleave", function(){ box.classList.remove("over"); });
  box.addEventListener("drop", function(e){ e.preventDefault(); box.classList.remove("over"); add(Array.prototype.slice.call(e.dataTransfer.files || [])); });
  draw();
};
})();`;
