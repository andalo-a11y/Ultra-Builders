// Easier reading on the Project Hub (owner request 2026-12-05): every box a bit darker (still slightly
// see-through), and a box behind text that used to sit straight on the background photo.
// Added on top of the artifact's page; the artifact is unchanged.
export const LOOK_STYLE = `<style>
/* calendar day numbers in full white (owner 2026-12-06: the grey was hard to read); other-month days stay dimmed by their box */
body .cnum{color:#fff;font-weight:700}
/* all secondary text brighter (owner 2026-12-06: "whatever you think is too faint, brighten it up") */
html body{--g-text-2:rgba(255,255,255,.86);--g-text-3:rgba(255,255,255,.68)}
/* Invoices: the "Pay online" button (page fix pay-online-button) */
#f-payon{white-space:nowrap;flex-wrap:nowrap}#f-payon[aria-pressed="true"]{background:#5ee69a!important;border-color:#5ee69a!important;color:#062b16!important}
body .panel,body .kpi,body .table-wrap,body .draw{background:rgba(22,21,23,.9)}
body .titleblock{background:rgba(20,19,21,.9)}
body .toolbar,body .chips,body #banner{background:rgba(18,18,20,.9)}
body .tab,body .chip,body .btn,body .btn-ghost{background:rgba(14,14,16,.92)}
body .btn-primary{background:rgba(14,14,16,.92)}
body .side,.ibtn,.me{background:rgba(20,19,21,.9)}
.pillnav{background:rgba(20,19,21,.88)}
body #proj-sel{background:rgba(14,14,16,.92)}
body .kpi-go:hover,body .box:hover,body .box:focus-visible{background:rgba(32,31,34,.94)}
/* calendar color labels */
body .clg{background:color-mix(in srgb,var(--c) 16%,rgba(18,17,19,.92))!important}
body .clg.off{background:rgba(18,17,19,.9)!important}
/* yellow notices (e.g. Loan Draws) keep their color on a dark box */
body .banner{background:linear-gradient(var(--warn-soft),var(--warn-soft)),rgba(18,18,20,.92)}
/* note under the invoice list */
#inv-note p.muted{background:rgba(18,18,20,.9);border:1px solid rgba(255,255,255,.1);border-radius:14px;padding:10px 14px;margin:6px 0 0!important}
</style>`;
