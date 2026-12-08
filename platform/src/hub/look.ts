// Easier reading on the Project Hub (owner request 2026-12-05): every box a bit darker (still slightly
// see-through), and a box behind text that used to sit straight on the background photo.
// Added on top of the artifact's page; the artifact is unchanged.
export const LOOK_STYLE = `<style>
/* calendar day numbers in full white (owner 2026-12-06: the grey was hard to read); other-month days stay dimmed by their box */
body .cnum{color:#fff;font-weight:700}
/* the top bar's hover labels ("Needs Your Call", …) showed behind the project title box (owner 2026-12-07): keep the top bar above it */
header.topbar{position:relative;z-index:40}
/* all secondary text brighter (owner 2026-12-06: "whatever you think is too faint, brighten it up") */
html body{--g-text-2:rgba(255,255,255,.86);--g-text-3:rgba(255,255,255,.68)}
/* Invoices: the "Pay online" button (page fix pay-online-button) */
#f-payon{white-space:nowrap;flex-wrap:nowrap}#f-payon[aria-pressed="true"]{background:#5ee69a!important;border-color:#5ee69a!important;color:#062b16!important}
/* content boxes 95% dark (owner 2026-12-09: easier to read over the photo). "html body": the page's own styles sit in
   <body>, after this sheet, so plain "body .panel" lost to their 82%. */
html body .panel,html body .kpi,html body .table-wrap,html body .draw{background:rgba(22,21,23,.95)}
html body .titleblock{background:rgba(20,19,21,.95)}
html body .toolbar,html body .chips{background:rgba(18,18,20,.95)}
html body .modal{background:rgba(16,15,17,.95)}
body .tab,body .chip,body .btn,body .btn-ghost{background:rgba(14,14,16,.95)}
body .btn-primary{background:rgba(14,14,16,.95)}
/* "Customize layout" sits straight on the photo: 95% dark like the boxes (owner 2026-12-09); "html body" beats the page's 88% */
html body .lay-edit:not(:hover),html body .lay-done:not(:hover),html body .lay-reset:not(:hover){background:rgba(14,14,16,.95)}
html body .side,html body .ibtn,html body .me{background:rgba(20,19,21,.95)}
a.me{cursor:pointer;text-decoration:none;transition:box-shadow 120ms cubic-bezier(0.23,1,0.32,1)}a.me:hover,a.me:focus-visible{outline:none;box-shadow:0 0 0 3px rgba(255,255,255,.4)}
html body .pillnav{background:rgba(20,19,21,.95)}
body #proj-sel{background:rgba(14,14,16,.95)}
html body .kpi-go:hover,html body .box:hover,html body .box:focus-visible,html body :is(#v-overview,#v-company) .box:hover{background:rgba(32,31,34,.97)}
/* a milestone with an end date: one bar on the Phases / Schedule chart (page fix schedule-milestone-bar) */
body .gmk.gspan{margin-left:0;transform:none;border-radius:7px;opacity:.9}
body .gmk.gspan:hover{transform:none;opacity:1;box-shadow:0 0 0 2px rgba(255,255,255,.5)}
/* calendar color labels */
body .clg{background:color-mix(in srgb,var(--c) 16%,rgba(18,17,19,.92))!important}
body .clg.off{background:rgba(18,17,19,.9)!important}
/* yellow notices (e.g. Loan Draws) keep their color on a dark box */
html body .banner,html body #banner{background:linear-gradient(var(--warn-soft),var(--warn-soft)),rgba(18,18,20,.95)}
/* note under the invoice list */
#inv-note p.muted{background:rgba(18,18,20,.95);border:1px solid rgba(255,255,255,.1);border-radius:14px;padding:10px 14px;margin:6px 0 0!important}
/* Invoice form, two panes (owner 2026-12-06 "too busy"): documents left, essentials right, payment on one line, the rest under More options */
.modal:has(.inv2){max-width:1060px}
.m-body.inv2{display:grid;grid-template-columns:300px minmax(0,1fr);gap:22px;align-items:start}
.inv2-docs{display:flex;flex-direction:column;gap:12px;padding:14px;border:1px solid rgba(255,255,255,.1);border-radius:12px;background:rgba(255,255,255,.03);position:sticky;top:0}
.inv2-h{font-size:11px;letter-spacing:.08em;text-transform:uppercase;font-weight:700;color:var(--g-text-2,#ddd)}
.inv2-slots{display:flex!important;flex-direction:column;gap:10px}
.inv2-slots .slot{border:1.5px dashed rgba(255,255,255,.22);border-radius:10px;padding:10px 12px;display:flex;flex-direction:column;gap:6px;min-height:0}
.inv2-slots .slot.has{border-style:solid;border-color:rgba(94,230,154,.55)}
.inv2-main{display:flex;flex-direction:column;gap:16px;min-width:0}
.inv2-amt{font-size:17px;font-weight:700}
.inv2-line{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,2fr);gap:12px}
.inv2-pay{border:1px solid rgba(255,255,255,.1);border-radius:12px;padding:12px 14px;display:flex;flex-direction:column;gap:12px}
.inv2-payrow{display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap}
.inv2-paybtns{display:flex;gap:8px}
.inv2-paysum{font-weight:600}
.inv2-paysum[data-state=unpaid]{color:#ffcf70}.inv2-paysum[data-state=part]{color:#ffcf70}.inv2-paysum[data-state=paid]{color:#5ee69a}
.inv2-more{border-top:1px solid rgba(255,255,255,.1);padding-top:10px}
.inv2-more>summary{cursor:pointer;display:flex;gap:10px;align-items:baseline;font-weight:600;list-style:none;padding:4px 0}
.inv2-more>summary::-webkit-details-marker{display:none}
.inv2-more>summary::before{content:"▸";display:inline-block;transition:transform var(--dur-pop,.18s) var(--ease-out,ease-out)}
.inv2-more[open]>summary::before{transform:rotate(90deg)}
.inv2-more>.fgrid{margin-top:12px}
.inv2-moresum{font-weight:400;font-size:12.5px;color:var(--g-text-3,#aaa)}
.inv2-checks{flex-direction:row!important;flex-wrap:wrap;gap:18px;align-items:center}
.inv2-checks label{display:flex;gap:6px;align-items:center}
.qhelp{display:inline-grid;place-items:center;width:16px;height:16px;border-radius:50%;border:1px solid rgba(255,255,255,.35);font-size:10.5px;font-weight:700;cursor:help;margin-left:4px;vertical-align:1px}
@media (max-width:860px){.m-body.inv2{grid-template-columns:1fr}.inv2-docs{position:static;order:2}.inv2-line{grid-template-columns:1fr}}
/* Form fields (owner 2026-12-06): every word of a field label capitalized ("Invoice Date", "Check # / Confirmation"),
   and boxes in the same row line up even when one label wraps to two lines (phones): each field shares the row's
   label / box / hint tracks through subgrid. Fields laid out in a row (checkbox groups, inline styles) keep their own layout. */
body .field>span:first-child,body .inv2-checks label,body .inv2-more>summary>span:first-child{text-transform:capitalize}
body .field .hint,body .field input,body .field select,body .field textarea{text-transform:none}
body .fgrid>.field:not(.inv2-checks):not([style]){display:grid;grid-row:span 3;grid-template-rows:subgrid;row-gap:4px;align-content:start}
body .fgrid>.field:not(.inv2-checks):not([style])>span:first-child{align-self:end}
</style>`;
