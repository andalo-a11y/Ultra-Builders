// Readable notes and photos on the Project Hub (owner requests 2026-12-08):
//  1. A photo or file preview that fails to load is tried once more after ~3 s; if it still fails it becomes a tile
//     "Photo not available yet" (same size as the thumbnail), with "Open in Dropbox ↗" when the photo has a Dropbox link.
//  2. "Needs Your Call" details (long run-on text from the automatic update) show as a short list: one line per
//     " • " / new line / Facts: / Assumptions: / Opinion:, a bold "Label:" at the start of a line, every raw link as a
//     small chip (Email ↗, QuickBooks ↗, Dropbox ↗, Drive ↗, File ↗, or the site's name ↗), the first 3 lines with
//     "Show more". Display only: the stored text is unchanged.
//  3. Under every record form's Notes box (invoices, estimates, documents, draws, change orders, closeout, events,
//     phases) a read-only "Sources" row with a chip for each link in the notes and each attachment's source link.
// Security (docs/SECURITY-PRIVACY-PLAYBOOK.md, 14 attacks check 11): everything here is built with createElement and
// textContent, never innerHTML, so record text can't add HTML; a chip is made only for an http(s) link or the site's own
// /_blob/<id>, checked with the browser's URL parser. Like attach.ts, the page hooks below name the exact text they
// expect once; a hook whose text the artifact changed is skipped (that part simply isn't added) instead of breaking the page.

type Hook = { name: string; find: string; replace?: string; afterLine?: string };

// The record each form opens, so the Sources row can list its attachments' source links (window.__ubNotesRec).
const REC = (name: string, find: string): Hook => ({ name, find, afterLine: "  try { window.__ubNotesRec = d; } catch(e){}" });
const HOOKS: Hook[] = [
  REC("notes-rec-event", 'const d = ev ? {...ev} : {id:uid("ev")'),
  REC("notes-rec-phase", 'const d = ph ? {...ph} : {id:uid("ph")'),
  REC("notes-rec-invoice", 'const d = inv ? structuredClone(inv) : {id:uid("inv")'),
  REC("notes-rec-estimate", 'const d = est ? structuredClone(est) : {id:uid("est")'),
  REC("notes-rec-document", 'const d = doc ? structuredClone(doc) : {id:uid("doc")'),
  REC("notes-rec-draw", 'const d = dr ? {...dr} : {id:uid("draw")'),
  REC("notes-rec-co", 'const d = co ? {...co} : {id:uid("co")'),
  REC("notes-rec-closeout", 'const d = it ? {...it} : {id:uid("cl")'),
  // a photo's own Dropbox link on its thumbnail, for the "Open in Dropbox" fallback (dbxOk: https://www.dropbox.com/ only)
  {
    name: "notes-photo-dbx",
    find: 'function phImg(t, attrs){ return `<button class="pht" type="button" ${attrs || ""} title="${esc(t.name || "Photo")}"><img loading="lazy"',
    replace: 'function phImg(t, attrs){ return `<button class="pht" type="button" ${attrs || ""} title="${esc(t.name || "Photo")}"><img${dbxOk(t.url) ? ` data-ub-dbx="${esc(t.url)}"` : ""} loading="lazy"',
  },
  // invoice / estimate / document files: an "Open ↗" link next to each stored file (through the page's safeUrl())
  {
    name: "notes-slot-open",
    find: '${a.url ? "" : `<button type="button" data-save="',
    replace: '${a.url ? `<a class="ubn-open" href="${safeUrl(a.url)}" target="_blank" rel="noopener">${LB("hub.notes.open")} ↗</a>` : ""}${a.url ? "" : `<button type="button" data-save="',
  },
];

export function withNotes(html: string) {
  for (const h of HOOKS) {
    if (html.split(h.find).length !== 2) continue;
    if (h.replace !== undefined) { html = html.replace(h.find, () => h.replace!); continue; }
    const at = html.indexOf(h.find), eol = html.indexOf("\n", at);
    if (eol < 0 || !/};\s*$/.test(html.slice(at, eol))) continue;   // the whole `const d = …;` line, or nothing
    html = html.slice(0, eol + 1) + h.afterLine + "\n" + html.slice(eol + 1);
  }
  return html;
}

export const NOTES_STYLE = `<style>
.ubn-chip{display:inline-flex;align-items:center;gap:3px;margin:1px 2px;padding:1px 8px;border-radius:999px;font-size:11.5px;font-weight:600;line-height:18px;white-space:nowrap;text-decoration:none;color:#cfe0ff;background:rgba(106,168,255,.14);border:1px solid rgba(106,168,255,.38);vertical-align:baseline;transition:background var(--dur-out,120ms) ease}
.ubn-chip:hover,.ubn-chip:focus-visible{background:rgba(106,168,255,.26);outline:none}
.ubn-lines{list-style:none;margin:4px 0 2px;padding:0;display:flex;flex-direction:column;gap:3px}
.ubn-lines li{position:relative;padding-left:14px;line-height:1.45;overflow-wrap:anywhere}
.ubn-lines li::before{content:"";position:absolute;left:3px;top:.62em;width:4px;height:4px;border-radius:50%;background:currentColor;opacity:.55}
.ubn-lines li b{color:var(--ink,#fff);font-weight:600}
.ubn-lines.ubn-clip li:nth-child(n+4){display:none}
.ubn-more{background:none;border:0;padding:0;margin:2px 0 0 14px;color:#8fbcff;font:inherit;font-size:12px;cursor:pointer}
.ubn-src{display:flex;flex-wrap:wrap;align-items:center;gap:2px;margin-top:6px}
.ubn-src>span{font-size:11.5px;opacity:.7;margin-right:4px}
.ubn-open{margin-left:6px;color:var(--accent,#6aa8ff);font-size:12px;white-space:nowrap;flex:none}
body .ubn-miss{box-sizing:border-box;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;width:100%;min-height:72px;aspect-ratio:4/3;padding:8px;border-radius:12px;text-align:center;
  background:rgba(22,21,23,.9);border:1px solid rgba(255,255,255,.12);color:rgba(255,255,255,.78);font-size:12px;line-height:1.3;cursor:default;overflow:hidden}
body .ubn-miss svg{width:22px;height:22px;opacity:.6;flex:none}
.ubn-miss .ubn-chip{font-size:11px}
.phlb-img .ubn-miss{max-width:560px;margin:0 auto}
</style>`;

export const NOTES_SCRIPT = `(function(){
"use strict";
var W = function(k, fb){ var s = window.UBL ? window.UBL("hub.notes." + k) : ""; return s && s !== "hub.notes." + k ? String(s) : fb; };
var el = function(tag, cls, text){ var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

/* ---------- link chips (also used by the Sources row) ---------- */
// http(s) links and the site's own /_blob/<id> files; the URL parser decides, the href is never raw text
var URL_RE = /(https?:\\/\\/[^\\s<>"'\`]+)|(\\/_blob\\/[0-9a-f]{32}(?:\\?[\\w=&%.-]*)?)/g;
function trimUrl(u){ var tail = ""; for (;;) { var c = u.slice(-1);
  if (/[.,;:!?'"\\]]/.test(c) || (c === ")" && (u.split("(").length < u.split(")").length))) { tail = c + tail; u = u.slice(0, -1); } else break; }
  return [u, tail]; }
function chip(raw){
  var u; try { u = new URL(raw, location.origin); } catch(e){ return null; }
  var own = u.origin === location.origin && /^\\/_blob\\/[0-9a-f]{32}$/.test(u.pathname);
  if (!own && !/^https?:$/.test(u.protocol)) return null;
  var h = u.hostname.toLowerCase(), lab, tip = "";
  var is = function(d){ return h === d || h.slice(-(d.length + 1)) === "." + d; };
  if (own) lab = W("file", "File");
  else if (h === "mail.google.com") { lab = W("email", "Email"); tip = W("emailTip", "Opens in Ricky's mailbox — office only"); }
  else if (is("qbo.intuit.com")) lab = "QuickBooks";
  else if (is("dropbox.com") || is("dropboxusercontent.com")) lab = "Dropbox";
  else if (h === "drive.google.com" || h === "docs.google.com") lab = "Drive";
  else lab = h.replace(/^www\\./, "");
  var a = el("a", "ubn-chip", lab + " ↗");
  a.href = own ? u.pathname + u.search : u.href; a.target = "_blank"; a.rel = "noopener noreferrer";
  a.title = tip || (own ? lab : u.href);
  return a;
}
// text with its links turned into chips, appended to parent as text nodes and <a> elements
function inline(parent, text){
  var out = [], last = 0, m; URL_RE.lastIndex = 0;
  while ((m = URL_RE.exec(text))) {
    var t = trimUrl(m[0]), a = chip(t[0]);
    if (!a) continue;
    out.push(text.slice(last, m.index)); out.push(a); out.push(t[1]); last = m.index + m[0].length;
  }
  out.push(text.slice(last));
  for (var i = 0; i < out.length; i++) {
    var x = out[i]; if (typeof x !== "string") continue;
    // "(link)" → just the chip
    if (/\\($/.test(x) && typeof out[i + 1] === "object" && /^\\)/.test(out[i + 2] || "")) { out[i] = x.replace(/\\s*\\($/, " "); out[i + 2] = out[i + 2].slice(1); }
  }
  out.forEach(function(x){ if (typeof x === "string") { if (x) parent.appendChild(document.createTextNode(x)); } else parent.appendChild(x); });
}
function urlsIn(text){ var r = [], m; URL_RE.lastIndex = 0; while ((m = URL_RE.exec(String(text || "")))) r.push(trimUrl(m[0])[0]); return r; }

/* ---------- 2. Needs Your Call details as a short list ---------- */
var HEAD = /^(Facts|Assumptions?|Opinions?)\\b\\s*:?\\s*([\\s\\S]*)$/;
var LABEL = /^([A-Z][A-Za-z0-9 '’&\\/#.-]{0,38}?):\\s+([\\s\\S]+)$/;
function lines(text){
  var out = [];
  String(text).split(/\\r?\\n+/).forEach(function(p){
    p.split(/\\s+•\\s*|^\\s*•\\s*/).forEach(function(q){
      q.split(/\\s+(?=(?:Facts|Assumptions?|Opinions?)\\s*[:(])/).forEach(function(r){ r = r.replace(/^\\s*[-*·]\\s+/, "").trim(); if (r) out.push(r); });
    });
  });
  return out;
}
function richify(box){
  box.setAttribute("data-ub-rich", "1");
  var nodes = [], n = box.firstChild;
  while (n && n.nodeType === 3) { nodes.push(n); n = n.nextSibling; }
  var text = nodes.map(function(x){ return x.nodeValue; }).join("").trim();
  if (!text) return;
  var ls = lines(text);
  URL_RE.lastIndex = 0;
  if (ls.length < 2 && !URL_RE.test(text) && !LABEL.test(text)) return;   // a short plain sentence stays as it is
  var ul = el("ul", "ubn-lines");
  ls.forEach(function(s){
    var li = el("li"), m = HEAD.exec(s), lab = "", rest = s;
    if (m) { lab = m[1]; rest = m[2].replace(/:\\s*$/, ""); }
    else if ((m = LABEL.exec(s)) && !/:\\/\\//.test(m[1])) { lab = m[1] + ":"; rest = m[2]; }
    if (lab) { li.appendChild(el("b", "", lab)); if (rest) li.appendChild(document.createTextNode(" ")); }
    inline(li, rest);
    ul.appendChild(li);
  });
  var first = nodes[0];
  box.insertBefore(ul, first);
  nodes.forEach(function(x){ x.parentNode && x.parentNode.removeChild(x); });
  if (ls.length > 3) {
    ul.classList.add("ubn-clip");
    var more = el("button", "ubn-more", W("more", "Show more")); more.type = "button"; more.setAttribute("aria-expanded", "false");
    more.addEventListener("click", function(e){ e.stopPropagation(); var open = ul.classList.toggle("ubn-clip") === false;
      more.textContent = open ? W("less", "Show less") : W("more", "Show more"); more.setAttribute("aria-expanded", open ? "true" : "false"); });
    box.insertBefore(more, ul.nextSibling);
  }
}

/* ---------- 3. "Sources" under each record's Notes box ---------- */
var NOTES = "#i-notes,#e-notes,#x-notes,#d-notes,#co-notes,#cl-notes,#ev-notes,#ph-notes";
function sources(ta){
  ta.setAttribute("data-ubn-src", "1");
  var rec = window.__ubNotesRec; window.__ubNotesRec = null;
  var row = el("div", "ubn-src"); row.hidden = true;
  ta.parentNode.insertBefore(row, ta.nextSibling);
  function draw(){
    var att = rec && Array.isArray(rec.attachments) ? rec.attachments : [];
    var list = urlsIn(ta.value).concat(att.map(function(a){ return a && typeof a.source === "string" ? a.source.trim() : ""; }).filter(function(s){ return /^(https?:\\/\\/|\\/_blob\\/)/.test(s); }));
    var seen = {}; while (row.firstChild) row.removeChild(row.firstChild);
    row.appendChild(el("span", "", W("sources", "Sources")));
    var n = 0;
    list.forEach(function(u){ var a = chip(u); if (!a || seen[a.href]) return; seen[a.href] = 1; row.appendChild(a); n++; });
    row.hidden = n === 0;
  }
  ta.addEventListener("input", draw);
  draw();
}

/* ---------- 1. photos that don't load ---------- */
var SKIP = ".me,.av,#ub-home,.ubn-miss";
function bust(src){ return src.replace(/([?&])ubr=\\d+&?/, "$1").replace(/[?&]$/, "") + (src.indexOf("?") >= 0 ? "&" : "?") + "ubr=" + Date.now(); }
function dropboxFor(img){
  var own = img.getAttribute("data-ub-dbx") || "";
  if (/^https:\\/\\/www\\.dropbox\\.com\\//.test(own)) return own;
  var wrap = img.closest(".phday,.phlb"), a = wrap && wrap.querySelector('a[href^="https://www.dropbox.com/"]');
  return a ? a.getAttribute("href") : "";
}
function tile(img){
  var p = img.parentNode; if (!p) return;
  var swap = (p.tagName === "BUTTON" || p.tagName === "A") && p.children.length === 1 ? p : img;
  var t = el("div", "ubn-miss" + (swap !== img && swap.classList.contains("pht") ? " pht" : ""));
  t.setAttribute("role", "img"); t.setAttribute("aria-label", W("photoMissing", "Photo not available yet"));
  var svg = document.createElementNS("http://www.w3.org/2000/svg", "svg"); svg.setAttribute("viewBox", "0 0 24 24"); svg.setAttribute("fill", "none"); svg.setAttribute("stroke", "currentColor"); svg.setAttribute("stroke-width", "1.8"); svg.setAttribute("aria-hidden", "true");
  var path = document.createElementNS("http://www.w3.org/2000/svg", "path"); path.setAttribute("d", "M4 7h3l1.5-2h7L17 7h3v12H4zM12 16a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM3 3l18 18"); svg.appendChild(path);
  t.appendChild(svg); t.appendChild(el("span", "ubn-miss-t", W("photoMissing", "Photo not available yet")));
  var dbx = dropboxFor(img);
  if (dbx) { var a = el("a", "ubn-chip", W("openDropbox", "Open in Dropbox") + " ↗"); a.href = dbx; a.target = "_blank"; a.rel = "noopener noreferrer"; t.appendChild(a); }
  swap.parentNode.replaceChild(t, swap);
}
function failed(img){
  if (!img || img.tagName !== "IMG" || !img.isConnected || img.closest(SKIP)) return;
  var src = img.getAttribute("src") || ""; if (!src || /^data:/.test(src)) return;
  if (!img.hasAttribute("data-ub-retry")) {
    img.setAttribute("data-ub-retry", "1");
    setTimeout(function(){ if (img.isConnected) img.src = bust(src); }, 3000);
    return;
  }
  tile(img);
}
document.addEventListener("error", function(e){ failed(e.target); }, true);
function scanBroken(){ document.querySelectorAll("img").forEach(function(i){ if (i.complete && i.naturalWidth === 0 && i.getAttribute("src")) failed(i); }); }

/* ---------- watch the page ---------- */
function sweep(){
  document.querySelectorAll(".rv-d:not([data-ub-rich])").forEach(function(b){ try { richify(b); } catch(e){} });
  document.querySelectorAll(NOTES).forEach(function(t){ if (!t.hasAttribute("data-ubn-src")) try { sources(t); } catch(e){} });
}
var queued = false;
new MutationObserver(function(){ if (queued) return; queued = true; Promise.resolve().then(function(){ queued = false; sweep(); }); })
  .observe(document.body, {childList: true, subtree: true});
sweep(); scanBroken();
})();`;
