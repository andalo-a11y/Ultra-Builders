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

//  4. (owner 2026-12-09, "organizing our sub-notes better all across the website") Every "Needs Your Call" card reads
//     top-down: what we need from you (the question, bold) first, a one-line summary, then "Facts" / "Assumptions" /
//     "Opinion" as short bullets, then the sources as chips; on phones long sections fold behind "Show more". Record
//     notes shown in the lists (calendar, documents, draws, change orders, closeout) get the same layout: bold labels,
//     one per line. The text is read by parseNote (src/lib/notefmt.ts — the same function, via toString, also runs on
//     the website pages); review items written with the structured fields (summary, facts[], assumptions[],
//     opinion[]) use those. Display only; built with createElement/textContent like the rest of this file.
import { parseNote } from "@/lib/notefmt";

type Hook = { name: string; find: string; replace?: string; afterLine?: string; count?: number };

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
  // the punch item open in the drawer, so translation (src/hub/translate.ts) knows which record its fields are
  { name: "notes-punch-open", find: "  pOpen = id;\n", replace: "  pOpen = id; try { window.__ubPOpen = id; } catch(e){}\n" },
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
  // review cards: the structured fields ride along as JSON in an attribute (escaped by the page's esc(), read back
  // with JSON.parse — never as HTML)
  {
    name: "notes-rv-fields",
    find: '<div class="rv" data-rv="${esc(path)}"',
    replace: '<div class="rv" data-rv="${esc(path)}" data-ubn-s="${esc(JSON.stringify({summary:r.summary || "", facts:r.facts || null, assumptions:r.assumptions || null, opinion:r.opinion || null, sources:r.sources || null}))}"',
  },
  // record notes in the lists: marked .ubn-note so the sweep lays them out (labels bold, one per line)
  {
    name: "notes-cal",
    find: '${x.notes && opts.notes ? `<br>${esc(x.notes)}` : ""}',
    replace: '${x.notes && opts.notes ? `<span class="ubn-note ubn-cal">${esc(x.notes)}</span>` : ""}',
  },
  {
    name: "notes-doc",
    find: '<div class="desc" style="max-width:300px">${esc([d.from, d.notes].filter(Boolean).join(" · "))}</div>',
    replace: '${d.from ? `<div class="desc" style="max-width:300px">${esc(d.from)}</div>` : ""}${d.notes ? `<div class="desc ubn-note" style="max-width:300px">${esc(d.notes)}</div>` : ""}',
  },
  {
    name: "notes-draw",
    find: '${d.notes ? `<div class="draw-body muted" style="font-size:13px">${esc(d.notes)}</div>` : ""}',
    replace: '${d.notes ? `<div class="draw-body muted ubn-note" style="font-size:13px">${esc(d.notes)}</div>` : ""}',
  },
  // change orders and closeout items (the same text in both lists)
  {
    name: "notes-co-closeout",
    find: '${c.notes ? `<div class="desc">${esc(c.notes)}</div>` : ""}',
    replace: '${c.notes ? `<div class="desc ubn-note">${esc(c.notes)}</div>` : ""}',
    count: 2,
  },
];

export function withNotes(html: string) {
  for (const h of HOOKS) {
    if (html.split(h.find).length !== (h.count ?? 1) + 1) continue;
    if (h.replace !== undefined) { html = html.split(h.find).join(h.replace); continue; }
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
/* 4. structured cards and notes */
.rv .rv-q.ubn-q{margin:8px 0 2px;padding:7px 10px;border-left:3px solid var(--accent,#6aa8ff);border-radius:0 10px 10px 0;background:rgba(106,168,255,.08);font-size:14px;font-weight:650;line-height:1.4;color:var(--ink,#fff);overflow-wrap:anywhere}
.ubn-ql{display:block;margin-bottom:2px;font-size:10.5px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:#8fbcff}
.ubn-sum{margin:6px 0 2px;font-size:13px;line-height:1.4;color:var(--ink,#fff);overflow-wrap:anywhere}
.ubn-sec{margin-top:6px}
.ubn-h{font-size:10.5px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;opacity:.75;margin:0 0 1px}
.ubn-assumptions .ubn-h{color:#e8c48f}.ubn-opinion .ubn-h{color:#c3a8ff}
.ubn-sec .ubn-lines{margin:2px 0 0}
.ubn-sub{list-style:none;margin:2px 0 0;padding:0;display:flex;flex-direction:column;gap:2px}
.ubn-sub li{position:relative;padding-left:12px;line-height:1.4;overflow-wrap:anywhere}
.ubn-sub li::before{content:"–";position:absolute;left:1px;top:0;opacity:.55}
.ubn-srcs{display:flex;flex-wrap:wrap;align-items:center;gap:4px;margin-top:6px}
.ubn-srcs a.ilink.ubn-chip{margin:1px 2px}
.ubn-body .ubn-more{display:none;margin:4px 0 0}
.ubn-note[data-ub-rich]{white-space:normal;overflow:visible;text-overflow:clip}
.ubn-note .ubn-lines{margin:2px 0}
.ubn-cal{display:block}
@media (max-width:760px){
  .ubn-fold:not(.ubn-unfold) .ubn-x{display:none}
  .ubn-fold .ubn-more{display:inline-block}
  .rv .rv-q.ubn-q{font-size:14.5px}
}
:is(#v-overview,#v-company) .box.rvbox{height:min(660px,80vh)}
@media (max-width:640px){:is(#v-overview,#v-company) .box.rvbox{height:min(600px,76vh)}}
</style>`;

// parseNote as browser code (it is self-contained; see src/lib/notefmt.ts)
const PARSE_JS = parseNote.toString();
export const NOTES_SCRIPT = `(function(){
"use strict";
var ubParseNote = ${PARSE_JS};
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
  else if (h === "mail.google.com") { lab = W("email", "Email"); tip = W("emailTip", "Opens in the office mailbox — office only"); }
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

/* ---------- 2 + 4. Needs Your Call cards and record notes, structured ---------- */
// ubParseNote = parseNote from src/lib/notefmt.ts (put in front of this script by NOTES_SCRIPT)
var SEC_T = function(k){ return k === "facts" ? W("facts", "Facts") : k === "assumptions" ? W("assumptions", "Assumptions") : k === "opinion" ? W("opinion", "Opinion") : ""; };
function itemLi(it){
  var li = el("li");
  if (it.label) { li.appendChild(el("b", "", it.label + ":")); if (it.text) li.appendChild(document.createTextNode(" ")); }
  if (it.text) inline(li, it.text);
  if (it.parts && it.parts.length) {
    var sub = el("ul", "ubn-sub");
    it.parts.forEach(function(p){ var s = el("li"); inline(s, p); sub.appendChild(s); });
    li.appendChild(sub);
  }
  return li;
}
// phones: the first bullets of each section stay, the rest fold behind "Show more" (computers show everything)
function fold(body, keep){
  var hidden = 0;
  Array.prototype.forEach.call(body.querySelectorAll(".ubn-sec"), function(sec){
    var lim = /ubn-(facts|details)/.test(sec.className) ? keep : 2;
    Array.prototype.forEach.call(sec.querySelectorAll(":scope > ul > li"), function(li, i){
      if (i >= lim) { li.classList.add("ubn-x"); hidden++; return; }
      var sub = li.querySelector(".ubn-sub");
      if (sub) Array.prototype.forEach.call(sub.children, function(s, j){ if (j >= 3) { s.classList.add("ubn-x"); hidden++; } });
    });
  });
  if (!hidden) return;
  body.classList.add("ubn-fold");
  var more = el("button", "ubn-more", W("more", "Show more")); more.type = "button"; more.setAttribute("aria-expanded", "false");
  more.addEventListener("click", function(e){ e.stopPropagation(); var open = body.classList.toggle("ubn-unfold");
    more.textContent = open ? W("less", "Show less") : W("more", "Show more"); more.setAttribute("aria-expanded", open ? "true" : "false"); });
  body.appendChild(more);
}
function bodyOf(p, isCard, srcLink){
  var body = el("div", "ubn-body" + (isCard ? " ubn-card" : ""));
  if (isCard && p.summary) { var s = el("div", "ubn-sum"); inline(s, p.summary); body.appendChild(s); }
  p.sections.forEach(function(sec){
    var box = el("div", "ubn-sec ubn-" + sec.key);
    if (sec.key !== "details") box.appendChild(el("div", "ubn-h", SEC_T(sec.key)));
    var ul = el("ul", "ubn-lines");
    sec.items.forEach(function(it){ ul.appendChild(itemLi(it)); });
    box.appendChild(ul); body.appendChild(box);
  });
  var row = el("div", "ubn-srcs"), seen = {};
  if (srcLink) { srcLink.classList.add("ubn-chip"); row.appendChild(srcLink); seen[srcLink.href] = 1; }
  p.sources.forEach(function(u){ var a = chip(u); if (a && !seen[a.href]) { seen[a.href] = 1; row.appendChild(a); } });
  if (row.firstChild) body.appendChild(row);
  fold(body, 3);
  return body;
}
function textNodes(box){ var out = []; Array.prototype.forEach.call(box.childNodes, function(n){ if (n.nodeType === 3) out.push(n); }); return out; }
function card(rv){
  rv.setAttribute("data-ubn-card", "1");
  var top = rv.querySelector(".rv-top"), d = rv.querySelector(".rv-d"), q = rv.querySelector(".rv-q");
  var f = null; try { f = JSON.parse(rv.getAttribute("data-ubn-s") || "null"); } catch(e){ f = null; }
  if (!f || typeof f !== "object") f = {};
  var nodes = d ? textNodes(d) : [], text = nodes.map(function(x){ return x.nodeValue; }).join("").trim();
  var src = d ? d.querySelector("a.ilink") : null;
  var p = ubParseNote(text, {summary: f.summary, facts: f.facts, assumptions: f.assumptions, opinion: f.opinion, sources: f.sources}, true);
  // what we need from you, first
  if (!q && p.question) { q = el("div", "rv-q", p.question); }
  if (q && top) {
    q.classList.add("ubn-q");
    if (!q.querySelector(".ubn-ql")) q.insertBefore(el("span", "ubn-ql", W("needFromYou", "What we need from you")), q.firstChild);
    top.parentNode.insertBefore(q, top.nextSibling);
  }
  if (!p.rich) return;
  if (!d) { d = el("div", "rv-d"); rv.insertBefore(d, (q && q.nextSibling) || null); }
  d.setAttribute("data-ub-rich", "1");
  nodes.forEach(function(x){ x.parentNode && x.parentNode.removeChild(x); });
  if (src && src.parentNode) src.parentNode.removeChild(src);
  while (d.firstChild) d.removeChild(d.firstChild);
  d.appendChild(bodyOf(p, true, src));
  if (q) q.parentNode.insertBefore(d, q.nextSibling);
}
function note(box){
  box.setAttribute("data-ub-rich", "1");
  var nodes = textNodes(box), text = nodes.map(function(x){ return x.nodeValue; }).join("").trim();
  if (!text || nodes.length !== box.childNodes.length) return;   // only plain text the page wrote
  var p = ubParseNote(text, null, false);
  if (!p.rich) { box.removeAttribute("data-ub-rich"); box.setAttribute("data-ubn-plain", "1"); return; }
  nodes.forEach(function(x){ x.parentNode && x.parentNode.removeChild(x); });
  box.appendChild(bodyOf(p, false, null));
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
  document.querySelectorAll(".rv[data-rv]:not([data-ubn-card])").forEach(function(r){ try { card(r); } catch(e){} });
  document.querySelectorAll(".ubn-note:not([data-ub-rich]):not([data-ubn-plain])").forEach(function(b){ try { note(b); } catch(e){} });
  document.querySelectorAll(NOTES).forEach(function(t){ if (!t.hasAttribute("data-ubn-src")) try { sources(t); } catch(e){} });
}
var queued = false;
new MutationObserver(function(){ if (queued) return; queued = true; Promise.resolve().then(function(){ queued = false; sweep(); }); })
  .observe(document.body, {childList: true, subtree: true});
sweep(); scanBroken();
})();`;
