// Hub tables fit the screen on laptops and iPads (owner 2026-12-17: "The RFIs table is wider than the screen on smaller
// laptops. OK to fix that table, and others like it, so they fit desktop, iPad and phone? yes").
//
// Cause: the Hub page gives every table a 980 px minimum width (and a few tables an inline 600–980 px one), and column
// headings never wrap. On a small laptop with the side menu open, or an iPad, the box is narrower than that, so the table
// ran off the right edge and the only way across was the scroll bar at the bottom of the box.
//
// Fix, wider than a phone (761 px and up):
//   1. tables may shrink to their box (no fixed minimum width) and the column headings wrap between words;
//   2. if a table still can't fit its box at that width, it switches to the same labelled cards phones already use
//      (ubCards() on the Hub page labels every cell with its column heading; this file only reuses that layout).
// The switch is decided by measuring each table in its own box, not by the screen size, so it holds with the side menu
// open or closed, in English and Spanish, and for tables added later. Phones (760 px and less) are unchanged.
// The card rules are copied from the Hub page's own phone rules at build time (one source, so they never drift apart).
// Test: scripts/rehearsal/devices.cjs ("tables fit their box").
// Motion (docs/design/MOTION.md): nothing moves; the switch happens before the browser paints.
import { HUB_PAGE } from "@/hub/page";

const PHONE_CARDS_START = "@media (max-width:760px){\n  body .table-wrap:has(> table.ubc)";

// The Hub page's phone card block, with every rule narrowed to tables marked ub-stack and the media query removed.
export function stackedCardRules(page: string): string {
  const i = page.indexOf(PHONE_CARDS_START);
  if (i < 0) throw new Error("fittables: the Hub page's phone card rules were not found");
  const body = page.slice(i + "@media (max-width:760px){".length, page.indexOf("\n}", i));
  const rules = body.split("\n").map((l) => l.trim()).filter(Boolean);
  if (!rules.length || rules.some((r) => !r.includes("table.ubc") || !r.endsWith("}"))) throw new Error("fittables: unexpected phone card rules");
  return rules.map((r) => r.replace(/table\.ubc/g, "table.ubc.ub-stack")).join("\n");
}

const STYLE = `<style id="ub-fit-tables">
@media (min-width:761px){
  body .table-wrap>table{min-width:0!important}
  body .table-wrap>table>thead th{white-space:normal;overflow-wrap:normal;word-break:normal;hyphens:manual}
${stackedCardRules(HUB_PAGE).split("\n").map((r) => "  " + r).join("\n")}
  body table.ubc.ub-stack tbody,body table.ubc.ub-stack tfoot{grid-template-columns:minmax(0,1fr)}
  body table.ubc.ub-stack tr{min-width:0;max-width:100%}
  body table.ubc.ub-stack td{min-width:0;max-width:100%;overflow-wrap:anywhere}
  body table.ubc.ub-stack .vendor,body table.ubc.ub-stack .desc{white-space:normal!important;max-width:none!important;text-overflow:clip}
}
</style>`;

// Added after the page's own styles (end of <head>), so the card rules win over the page's table rules; staff and guest pages.
export function withFitTables(html: string): string {
  if (html.split("</head>").length - 1 !== 1) return html;
  return html.replace("</head>", () => STYLE + "</head>");
}

// Runs after every change to the page (tables are redrawn often) and on resize; one pass per frame at most.
// A table is measured without the cards (in the same frame, so nothing flickers) and only again when its box width or
// its text changed. Part of the page's code bundle (src/hub/bundle.ts).
// When to measure again (codex R5-07: a cache keyed on width + text length + row count missed same-length text,
// font swaps, style changes and a sidebar opening). A table is measured again when:
//  - something inside it changes (MutationObserver: the record's own table, whatever the text length);
//  - its box or its scroll box changes size (ResizeObserver on both: window, sidebar, fonts, styles, a tab shown);
//  - fonts finish loading; the window crosses the phone width; or it is new (never measured).
// No loop: measuring happens in one animation frame and ends in the same state unless the answer changed, so the
// ResizeObserver sees no new size; class changes are attributes, which the MutationObserver does not watch.
export const FIT_TABLES_SCRIPT = `(function(){
  var q = 0, all = true, dirty = new Set(), seen = new WeakSet();
  var ro = window.ResizeObserver ? new ResizeObserver(function(es){
    es.forEach(function(e){ var t = e.target.tagName === "TABLE" ? e.target : e.target.querySelector(":scope > table.ubc"); if (t) dirty.add(t); });
    soon();
  }) : null;
  function measure(t){
    var w = t.parentElement;
    if (!w || !w.getClientRects().length) return;
    if (t.classList.contains("ub-stack")) t.classList.remove("ub-stack");
    if (w.scrollWidth > w.clientWidth + 1) t.classList.add("ub-stack");
  }
  function fit(){
    q = 0;
    var phone = window.innerWidth <= 760, every = all; all = false;
    var list = document.querySelectorAll(".table-wrap > table.ubc");
    list.forEach(function(t){
      if (!seen.has(t)) { seen.add(t); dirty.add(t); if (ro) { ro.observe(t); ro.observe(t.parentElement); } }
      if (phone) { if (t.classList.contains("ub-stack")) t.classList.remove("ub-stack"); return; }
      if (every || dirty.has(t)) measure(t);
    });
    dirty.clear();
  }
  function soon(){ if (!q) q = requestAnimationFrame(fit); }
  new MutationObserver(function(rs){
    for (var i = 0; i < rs.length; i++) {
      var n = rs[i].target, el = n.nodeType === 1 ? n : n.parentElement, t = el && el.closest ? el.closest("table.ubc") : null;
      if (t) dirty.add(t);
    }
    soon();
  }).observe(document.documentElement, {childList:true, subtree:true, characterData:true});
  var lastPhone = window.innerWidth <= 760;
  window.addEventListener("resize", function(){ var ph = window.innerWidth <= 760; if (ph !== lastPhone || !ro) { lastPhone = ph; all = true; } soon(); });
  if (document.fonts) { if (document.fonts.ready) document.fonts.ready.then(function(){ all = true; soon(); }); if (document.fonts.addEventListener) document.fonts.addEventListener("loadingdone", function(){ all = true; soon(); }); }
  soon();
})();`;
