// Plans & Documents on a phone (owner report 2026-12-11, iPhone ~390 px: "plans and documents when selecting 'all' it
// does not fit on the screen"). CSS only.
// Cause: on phones every Hub table becomes a list of cards (the page's ubCards(): tbody is a CSS grid, each row a card).
// The grid's one column was sized by its widest card's min-content, and a document card carries text that never wraps:
// the firm / note lines (.desc: white-space:nowrap, its max-width lifted on cards), the discipline chip and the status
// pill (nowrap), long revision names and file names with no spaces. One long line made the column, and so EVERY card in
// the list, wider than the screen: titles, notes, Status / Date / Discipline values and the file buttons ran off the right.
// Fix: the card column can never be wider than the list (minmax(0,1fr), min-width:0 on the cards; all phone card
// lists); in Plans & Documents the text wraps (overflow-wrap:anywhere), label/value rows wrap, chips / pills shrink and
// wrap, and the file buttons wrap onto their own line. Only inside the phone media query (max-width:760px), the same one
// the cards use. Computers (1100 px and up) get a fixed-column table that always fits (see the second block). The Sheets pane (#v-plans) gets the same guard
// for long set names and file names. Test: scripts/rehearsal/devices.cjs ("documents fit the phone").
// Motion (docs/design/MOTION.md): nothing moves.

const STYLE = `<style>
@media (max-width:760px){
  body table.ubc tbody,body table.ubc tfoot{grid-template-columns:minmax(0,1fr)}
  body table.ubc tr{min-width:0;max-width:100%}
  #doc-body table.ubc td{min-width:0;max-width:100%;overflow-wrap:anywhere}
  #doc-body table.ubc td>*{min-width:0;max-width:100%}
  #doc-body table.ubc .vendor,#doc-body table.ubc .desc{white-space:normal!important;overflow-wrap:anywhere;max-width:none!important;text-overflow:clip}
  #doc-body table.ubc .disc{white-space:normal;overflow-wrap:normal;word-break:normal;hyphens:auto;min-width:0;max-width:100%;text-align:left}
  #doc-body table.ubc .pill,#doc-body table.ubc .code{white-space:normal;overflow-wrap:anywhere;min-width:0;max-width:100%;text-align:left}
  #doc-body table.ubc .btn{white-space:normal;overflow-wrap:anywhere;max-width:100%;text-align:center;justify-content:center}
  #doc-body table.ubc tr.sub>td:last-child{flex-wrap:wrap;justify-content:flex-end;row-gap:8px}
  #doc-body table.ubc tr.sub>td:last-child>div{flex-direction:row!important;flex-wrap:wrap;justify-content:flex-end;align-items:center!important;gap:6px 14px!important}
  #doc-body table.ubc tr.sub>td:last-child>div>span{flex-wrap:wrap;min-width:0;max-width:100%}
  #doc-co .est-sum>div{min-width:0;overflow-wrap:anywhere}
  #v-plans .ub-pl-sethead>*,#v-plans .ub-pl-prep>*,#v-plans .ub-pl-acts>*{min-width:0;max-width:100%;overflow-wrap:anywhere}
  #v-plans .ub-pl-meta,#v-plans .ub-pl-msg{overflow-wrap:anywhere}
}
/* Computers and laptops (owner 2026-12-16, desktop with a mouse: "the content box is cut off and I can't view the
   documents"). The table sized its columns from their content and the file buttons never wrapped, so it ran past the
   right edge and the only way across was the scroll bar at the very bottom. From 1100 px up the columns are fixed and
   the text and buttons wrap, so the whole table always fits the page and nothing needs scrolling sideways. Below that
   (iPad portrait, narrow windows) the table keeps its width and the box swipes sideways by touch; phones get cards. */
@media (min-width:1100px){
  #doc-body .table-wrap{overflow-x:visible}
  #doc-body table{table-layout:fixed;width:100%;min-width:0!important}
  #doc-body thead th:nth-child(1){width:104px}
  #doc-body thead th:nth-child(3){width:140px}
  #doc-body thead th:nth-child(4){width:104px}
  #doc-body thead th:nth-child(5){width:124px}
  #doc-body thead th:nth-child(6){width:104px}
  #doc-body thead th:nth-child(7){width:156px}
  #doc-body tbody td{overflow-wrap:anywhere;min-width:0}
  #doc-body tbody td:last-child{white-space:normal!important}
  #doc-body tbody td:last-child .btn,#doc-body tbody td:last-child a{white-space:normal;max-width:100%;text-align:center}
  #doc-body tbody td:last-child>div,#doc-body tbody td:last-child>div>span{flex-wrap:wrap;max-width:100%}
  #doc-body .desc{max-width:none!important}
  #doc-body .disc,#doc-body .pill{white-space:normal;max-width:100%}
  /* a discipline is one word ("Architectural", "Arquitectónico"): never split inside it (owner 2026-12-17, the chip
     read "Architectura / l"); the column is wide enough for the longest one, and a word that still can't fit is hyphenated */
  #doc-body tbody td .disc{overflow-wrap:normal;word-break:normal;hyphens:auto}
}
@media (min-width:761px) and (max-width:1099px){
  #doc-body .table-wrap{overflow-x:auto;-webkit-overflow-scrolling:touch;overscroll-behavior-x:contain;touch-action:pan-x pan-y}
}
</style>`;

const FIND = '<section id="v-documents" class="stack" hidden>';

// Optional: if the page no longer has this text, the Hub loads exactly as before.
export function withDocPhone(html: string): string {
  if (html.split(FIND).length - 1 !== 1) return html;
  return html.replace(FIND, () => STYLE + FIND);
}
