// Small fixes applied to the artifact's page when it is copied into the website (scripts/hub-page.mjs).
// Each one names the exact text it replaces; if the artifact changes that text, the copy stops with
// an error instead of silently skipping the fix. Fixes should also be made in the artifact itself.
export const PAGE_FIXES = [
  {
    // Punch drawer: all text boxes shared one 0.7 s save timer, so typing in a second box within
    // 0.7 s of the first cancelled the first box's save (found in the 2026-12-03 rehearsal: a title
    // typed just before the notes was lost). Now switching boxes saves the first one right away.
    name: "punch-drawer-save-timer",
    find: 'clearTimeout(pSaveT); pSaveT = setTimeout(() => pSet(id, {[k]:v}, `Changed the ${P_FLD[k]}`), k === "due" || k === "endDate" ? 0 : 700);',
    replace: 'if (pSaveT && pSaveT.k !== k) { clearTimeout(pSaveT.t); pSaveT.run(); } else if (pSaveT) clearTimeout(pSaveT.t); { const run = () => { if (pSaveT && pSaveT.run === run) pSaveT = null; pSet(id, {[k]:v}, `Changed the ${P_FLD[k]}`); }; pSaveT = {k, run, t:setTimeout(run, k === "due" || k === "endDate" ? 0 : 700)}; }',
  },
  {
    // Punch status labels: a punch item with a status the page doesn't know (anything but todo/doing/done,
    // e.g. "open" from another source or an older record) crashed the whole Hub page ("reading 'l'").
    // Found by the nightly test copy 2026-12-06. Unknown statuses now show as "To Do".
    name: "punch-unknown-status",
    find: 'const P_ST = {todo:{l:"To Do", c:"#a0a6ad"}, doing:{l:"In Progress", c:"#6aa8ff"}, done:{l:"Done", c:"#5ee69a"}};',
    replace: 'const P_ST = new Proxy({todo:{l:"To Do", c:"#a0a6ad"}, doing:{l:"In Progress", c:"#6aa8ff"}, done:{l:"Done", c:"#5ee69a"}}, {get:(o, k) => (k in o ? o[k] : typeof k === "string" ? o.todo : undefined)});',
  },
  {
    // New record and file ids came from Math.random(), which is predictable (security audit 2026-12-06, check 13).
    // Ids don't grant access on their own (the database checks every read and write), but they now come from
    // the browser's cryptographic random source like every other id in the app.
    name: "crypto-ids",
    find: 'const uid = p => p + "_" + Date.now().toString(36) + Math.random().toString(36).slice(2,7);',
    replace: 'const uid = p => p + "_" + Date.now().toString(36) + Array.from(crypto.getRandomValues(new Uint8Array(6)), b => b.toString(16).padStart(2, "0")).join("");',
  },
  {
    // Add a Project (owner request 2026-12-06): the first box is the project's address / lot (it is the project's
    // name, as the projects are named today), the second is the type of construction, picked from a list.
    // Stored on the project record as `type` (DATA-MAP §8m).
    name: "add-project-address-and-type",
    find: `      <label class="field span3"><span>Project name <span class="req">*</span></span><input class="input" id="np-name" placeholder="e.g. 306 N Willow"></label>
      <label class="field span3"><span>Address / lot</span><input class="input" id="np-addr"></label>`,
    replace: `      <label class="field span3"><span>Project address / lot <span class="req">*</span></span><input class="input" id="np-name" placeholder="e.g. 306 N Willow, or Lot AR-54"></label>
      <label class="field span3"><span>Type of construction</span><select class="input" id="np-type"><option value="">Choose…</option>\${PROJECT_TYPES.map(t => \`<option>\${esc(t)}</option>\`).join("")}</select></label>`,
  },
  {
    name: "add-project-save-type",
    find: `    if (!name){ const e = $("#np-err"); e.textContent = "Give the project a name."; e.hidden = false; return; }`,
    replace: `    if (!name){ const e = $("#np-err"); e.textContent = "Enter the project's address or lot."; e.hidden = false; return; }`,
  },
  {
    name: "add-project-save-fields",
    find: `{name, address:$("#np-addr").value.trim(), lender:""`,
    replace: `{name, address:name, type:$("#np-type").value, lender:""`,
  },
  {
    name: "project-types-list",
    find: `function openAddProject(){`,
    replace: `const PROJECT_TYPES = ["Residential new build","Residential remodel","Kitchen remodel","Bathroom remodel","Addition","Basement finish","Deck / porch","Exterior (roof, siding, windows)","Interior finish / paint","Commercial new build","Commercial remodel / tenant finish","Repair / warranty","Other"];
function openAddProject(){`,
  },
  {
    // Project Settings: the type can be changed later (an older project without one shows "Choose…").
    name: "project-settings-type",
    find: `      <label class="field span2"><span>Property address</span><input class="input" id="s-addr" value="\${esc(project.address)}"></label>`,
    replace: `      <label class="field span2"><span>Property address</span><input class="input" id="s-addr" value="\${esc(project.address)}"></label>
      <label class="field span3"><span>Type of construction</span><select class="input" id="s-type"><option value="">Choose…</option>\${[...new Set([...PROJECT_TYPES, ...(project.type ? [project.type] : [])])].map(t => \`<option\${t === project.type ? " selected" : ""}>\${esc(t)}</option>\`).join("")}</select></label>`,
  },
  {
    name: "project-settings-save-type",
    find: `address:$("#s-addr").value.trim(), lender:$("#s-lender").value.trim(),`,
    replace: `address:$("#s-addr").value.trim(), type:$("#s-type").value, lender:$("#s-lender").value.trim(),`,
  },
  {
    // "Schedule" is called "Phases / Schedule" everywhere in the Hub (owner request 2026-12-06).
    name: "phases-schedule-tab",
    find: `aria-label="Schedule" type="button">`,
    replace: `aria-label="Phases / Schedule" type="button">`,
  },
  {
    name: "phases-schedule-label",
    find: `<span class="side-lbl">Schedule<span class="side-n" id="c-ph">`,
    replace: `<span class="side-lbl">Phases / Schedule<span class="side-n" id="c-ph">`,
  },
  {
    name: "phases-schedule-title",
    find: `closeout:"Closeout", schedule:"Schedule",`,
    replace: `closeout:"Closeout", schedule:"Phases / Schedule",`,
  },
  {
    name: "phases-schedule-heading",
    find: `<div class="toolbar"><div class="grow"><h2>Schedule</h2>`,
    replace: `<div class="toolbar"><div class="grow"><h2>Phases / Schedule</h2>`,
  },
  {
    // Invoices: a visible "Pay online (n)" button next to the filters that shows only the bills with a pay link
    // (owner request 2026-12-06). Same as the existing "Pay Online Available" status filter; each bill keeps its
    // "Pay Online ↗" button that opens the vendor's pay page.
    name: "pay-online-button",
    find: `</select>
        <select class="input" id="f-bill"`,
    replace: `</select>
        <button class="btn" id="f-payon" type="button" aria-pressed="false" hidden>Pay online <span id="f-payon-n"></span></button>
        <select class="input" id="f-bill"`,
  },
  {
    name: "pay-online-button-wire",
    find: `["#f-q","#f-status","#f-cat","#f-draw","#f-bill"].forEach(s => $(s).addEventListener("input", renderInvoices));`,
    replace: `["#f-q","#f-status","#f-cat","#f-draw","#f-bill"].forEach(s => $(s).addEventListener("input", renderInvoices));
$("#f-payon").onclick = () => { const s = $("#f-status"); s.value = s.value === "payonline" ? "" : "payonline"; renderInvoices(); };`,
  },
  {
    name: "pay-online-button-count",
    find: `function filteredInvoices(){
  const q = `,
    replace: `function filteredInvoices(){
  { const b = $("#f-payon"), on = $("#f-status").value === "payonline", n = invoices.filter(payable).length;
    if (b) { b.hidden = !n && !on; $("#f-payon-n").textContent = n ? "(" + n + ")" : ""; b.setAttribute("aria-pressed", on ? "true" : "false"); } }
  const q = `,
  },
  // owner 2026-12-06: invoice form too busy -> documents left, essentials right, payment one line, rest under More options
  {"name":"invoice-form-two-pane","find":"    <form id=\"inv-form\" class=\"m-body\" novalidate>\n      <div class=\"fsection\"><span class=\"label\">Invoice</span>\n        <div class=\"fgrid\">\n          <label class=\"field span2\"><span>Vendor / contractor <span class=\"req\">*</span></span><input class=\"input\" id=\"i-vendor\" list=\"vendor-list\" value=\"${esc(d.vendor)}\" autocomplete=\"off\"><datalist id=\"vendor-list\">${vendors.map(v => `<option value=\"${esc(v)}\">`).join(\"\")}</datalist></label>\n          <label class=\"field\"><span>Invoice #</span><input class=\"input mono\" id=\"i-no\" value=\"${esc(d.invoiceNo)}\"></label>\n          <label class=\"field\"><span>Invoice date <span class=\"req\">*</span></span><input class=\"input\" id=\"i-date\" type=\"date\" value=\"${esc(d.invoiceDate)}\"></label>\n          <label class=\"field\"><span>Due date · net 30</span><input class=\"input\" id=\"i-due\" type=\"date\" value=\"${esc(dueOf(d))}\"></label>\n          <label class=\"field\"><span>Amount <span class=\"req\">*</span></span><input class=\"input num\" id=\"i-amt\" inputmode=\"decimal\" placeholder=\"0.00\" value=\"${esc(d.amount)}\"><span class=\"hint\" id=\"i-amt-hint\"></span></label>\n          <label class=\"field span2\"><span>Invoice's own terms</span><input class=\"input\" id=\"i-terms\" value=\"${esc(d.termsNote || \"\")}\" placeholder=\"e.g. Due on receipt (still dated net 30)\"></label>\n          <div class=\"field span3\" style=\"flex-direction:row;flex-wrap:wrap;gap:16px;align-items:center\">\n            <label style=\"display:flex;gap:6px;align-items:center\"><input type=\"checkbox\" id=\"i-ret\" ${d.retainage ? \"checked\" : \"\"}> Retainage (no due date, never overdue)</label>\n            <label style=\"display:flex;gap:6px;align-items:center\"><input type=\"checkbox\" id=\"i-dueov\" ${d.dueOverride ? \"checked\" : \"\"}> Different due date (Nick's call)</label>\n            <span class=\"hint\" id=\"i-due-hint\"></span></div>\n          <label class=\"field\"><span>Client billing</span><select class=\"input\" id=\"i-bill\"><option value=\"\">${d.drawId && drawById(d.drawId) ? \"From the Draw\" : \"Not Set\"}</option>${Object.entries(BILL_STATUS).map(([k, v]) => `<option value=\"${k}\" ${k === d.billStatus ? \"selected\" : \"\"}>${v[0]}</option>`).join(\"\")}</select></label>\n          <label class=\"field span2\"><span>Invoice link (QuickBooks bill or invoice email)</span><input class=\"input\" id=\"i-link\" type=\"url\" value=\"${esc(d.link || \"\")}\" placeholder=\"https://…\"></label>\n          <div class=\"field span3\" style=\"flex-direction:row;flex-wrap:wrap;gap:10px;align-items:center\">\n            <label style=\"display:flex;gap:6px;align-items:center;white-space:nowrap\"><input type=\"checkbox\" id=\"i-payon\" ${d.payOnline ? \"checked\" : \"\"}> Pay online</label>\n            <input class=\"input\" id=\"i-paylink\" type=\"url\" style=\"flex:1;min-width:220px\" value=\"${esc(d.payLink || \"\")}\" placeholder=\"Pay link from the invoice or its email (https://…)\">\n            <span class=\"hint\" style=\"flex-basis:100%\">Only when a pay button was actually seen on the invoice or its email. Never guessed from the vendor.</span></div>\n          <label class=\"field\"><span>Budget category</span><select class=\"input\" id=\"i-cat\"><option value=\"\">Uncategorized</option>${catOptions(d.category)}</select></label>\n          <label class=\"field span2\"><span>Description / scope</span><input class=\"input\" id=\"i-desc\" value=\"${esc(d.description)}\" placeholder=\"e.g. Excavation and footings, progress bill 2\"></label>\n          <label class=\"field span3\"><span>Bills against estimate / proposal</span><select class=\"input\" id=\"i-est\"><option value=\"\">Not Linked to an Estimate</option>${sortedEstimates().filter(x => estActive(x) || x.id === d.estimateId).map(x => `<option value=\"${esc(x.id)}\" ${x.id === d.estimateId ? \"selected\" : \"\"}>${esc(estLabel(x))} — ${money0(x.amount)} · ${esc(catName(x.category))}</option>`).join(\"\")}</select><span class=\"hint\" id=\"i-est-hint\"></span></label>\n        </div>\n      </div>\n      <div class=\"fsection\"><div class=\"label\" style=\"display:flex;justify-content:space-between;align-items:center\">Payment <button class=\"btn btn-sm\" type=\"button\" id=\"i-payfull\">Mark paid in full today</button></div>\n        <div class=\"fgrid\">\n          <label class=\"field\"><span>Amount paid</span><input class=\"input num\" id=\"i-paid\" inputmode=\"decimal\" placeholder=\"0.00\" value=\"${esc(d.paidAmount)}\"></label>\n          <label class=\"field\"><span>Date paid</span><input class=\"input\" id=\"i-pdate\" type=\"date\" value=\"${esc(d.paidDate)}\"></label>\n          <label class=\"field\"><span>Method</span><select class=\"input\" id=\"i-method\">${opt(METHODS, d.method)}</select></label>\n          <label class=\"field\"><span>Check # / confirmation</span><input class=\"input mono\" id=\"i-ref\" value=\"${esc(d.reference)}\"></label>\n          <label class=\"field\"><span>Paid from</span><select class=\"input\" id=\"i-source\">${opt(SOURCES, d.source)}</select></label>\n          <label class=\"field\"><span>Loan draw</span><select class=\"input\" id=\"i-draw\"><option value=\"\">Not in a Draw</option>${sortedDraws().map(x => `<option value=\"${esc(x.id)}\" ${x.id === d.drawId ? \"selected\" : \"\"}>Draw ${esc(x.number)}</option>`).join(\"\")}</select></label>\n          <label class=\"field span3\"><span>Lien waiver</span><select class=\"input\" id=\"i-waiver\">${opt(Object.keys(WAIVER_LABEL), d.waiver || \"none\", k => WAIVER_LABEL[k])}</select></label>\n        </div>\n      </div>\n      <div class=\"fsection\"><span class=\"label\">Backup documents for the bank</span>\n        ${assets ? \"\" : `<div class=\"banner\">File uploads aren't available in this view. Only the artifact's owner can attach documents.</div>`}\n        <div class=\"slots\" id=\"slots\"></div>\n        <span class=\"hint\">PDF or photo, up to 20 MB each. Files stay attached to this invoice.</span>\n      </div>\n      <label class=\"field\"><span>Notes</span><textarea class=\"input\" id=\"i-notes\" rows=\"2\">${esc(d.notes)}</textarea></label>\n      <div class=\"err\" id=\"i-err\" hidden></div>\n    </form>","replace":"    <form id=\"inv-form\" class=\"m-body inv2\" novalidate>\n      <aside class=\"inv2-docs\" aria-label=\"Documents\">\n        <div class=\"inv2-h\">Documents</div>\n        ${assets ? \"\" : `<div class=\"banner\">File uploads aren't available in this view. Only the artifact's owner can attach documents.</div>`}\n        <div class=\"slots inv2-slots\" id=\"slots\"></div>\n        <label class=\"field\"><span>Lien waiver status</span><select class=\"input\" id=\"i-waiver\">${opt(Object.keys(WAIVER_LABEL), d.waiver || \"none\", k => WAIVER_LABEL[k])}</select></label>\n        <span class=\"hint\">PDF or photo, up to 20 MB each.</span>\n      </aside>\n      <div class=\"inv2-main\">\n        <div class=\"fgrid\">\n          <label class=\"field span2\"><span>Vendor <span class=\"req\">*</span></span><input class=\"input\" id=\"i-vendor\" list=\"vendor-list\" value=\"${esc(d.vendor)}\" autocomplete=\"off\"><datalist id=\"vendor-list\">${vendors.map(v => `<option value=\"${esc(v)}\">`).join(\"\")}</datalist></label>\n          <label class=\"field\"><span>Invoice #</span><input class=\"input mono\" id=\"i-no\" value=\"${esc(d.invoiceNo)}\"></label>\n          <label class=\"field\"><span>Invoice date <span class=\"req\">*</span></span><input class=\"input\" id=\"i-date\" type=\"date\" value=\"${esc(d.invoiceDate)}\"></label>\n          <label class=\"field\"><span>Due date</span><input class=\"input\" id=\"i-due\" type=\"date\" value=\"${esc(dueOf(d))}\"><span class=\"hint\" id=\"i-due-hint\"></span></label>\n          <label class=\"field\"><span>Amount <span class=\"req\">*</span></span><input class=\"input num inv2-amt\" id=\"i-amt\" inputmode=\"decimal\" placeholder=\"0.00\" value=\"${esc(d.amount)}\"><span class=\"hint\" id=\"i-amt-hint\"></span></label>\n        </div>\n        <div class=\"inv2-line\">\n          <label class=\"field\"><span>Category</span><select class=\"input\" id=\"i-cat\"><option value=\"\">Uncategorized</option>${catOptions(d.category)}</select></label>\n          <label class=\"field\"><span>Description</span><input class=\"input\" id=\"i-desc\" value=\"${esc(d.description)}\" placeholder=\"What the bill is for\"></label>\n        </div>\n        <section class=\"inv2-pay\" id=\"i-paybox\">\n          <div class=\"inv2-payrow\"><span id=\"i-paysum\" class=\"inv2-paysum\"></span>\n            <span class=\"inv2-paybtns\"><button class=\"btn btn-sm\" type=\"button\" id=\"i-payfull\">Paid in full today</button><button class=\"btn btn-sm\" type=\"button\" id=\"i-payopen\" aria-expanded=\"false\">Record payment</button></span></div>\n          <div class=\"fgrid\" id=\"i-paydetail\" hidden>\n            <label class=\"field\"><span>Amount paid</span><input class=\"input num\" id=\"i-paid\" inputmode=\"decimal\" placeholder=\"0.00\" value=\"${esc(d.paidAmount)}\"></label>\n            <label class=\"field\"><span>Date paid</span><input class=\"input\" id=\"i-pdate\" type=\"date\" value=\"${esc(d.paidDate)}\"></label>\n            <label class=\"field\"><span>Method</span><select class=\"input\" id=\"i-method\">${opt(METHODS, d.method)}</select></label>\n            <label class=\"field\"><span>Check # / confirmation</span><input class=\"input mono\" id=\"i-ref\" value=\"${esc(d.reference)}\"></label>\n            <label class=\"field span2\"><span>Paid from</span><select class=\"input\" id=\"i-source\">${opt(SOURCES, d.source)}</select></label>\n          </div>\n        </section>\n        <details class=\"inv2-more\" id=\"i-more\">\n          <summary><span>More options</span><span class=\"inv2-moresum\" id=\"i-moresum\"></span></summary>\n          <div class=\"fgrid\">\n            <label class=\"field\"><span>Loan draw</span><select class=\"input\" id=\"i-draw\"><option value=\"\">Not in a Draw</option>${sortedDraws().map(x => `<option value=\"${esc(x.id)}\" ${x.id === d.drawId ? \"selected\" : \"\"}>Draw ${esc(x.number)}</option>`).join(\"\")}</select></label>\n            <label class=\"field\"><span>Client billing</span><select class=\"input\" id=\"i-bill\"><option value=\"\">${d.drawId && drawById(d.drawId) ? \"From the Draw\" : \"Not Set\"}</option>${Object.entries(BILL_STATUS).map(([k, v]) => `<option value=\"${k}\" ${k === d.billStatus ? \"selected\" : \"\"}>${v[0]}</option>`).join(\"\")}</select></label>\n            <label class=\"field\"><span>Estimate / proposal</span><select class=\"input\" id=\"i-est\"><option value=\"\">Not linked</option>${sortedEstimates().filter(x => estActive(x) || x.id === d.estimateId).map(x => `<option value=\"${esc(x.id)}\" ${x.id === d.estimateId ? \"selected\" : \"\"}>${esc(estLabel(x))} — ${money0(x.amount)} · ${esc(catName(x.category))}</option>`).join(\"\")}</select></label>\n            <span class=\"hint span3\" id=\"i-est-hint\"></span>\n            <label class=\"field span3\"><span>Pay link <span class=\"qhelp\" title=\"Paste it only when a pay button was actually seen on the invoice or its email. Never guessed from the vendor.\">?</span></span><input class=\"input\" id=\"i-paylink\" type=\"url\" value=\"${esc(d.payLink || \"\")}\" placeholder=\"https://… (adds a Pay button to this bill)\"><input type=\"checkbox\" id=\"i-payon\" hidden ${d.payOnline ? \"checked\" : \"\"}></label>\n            <label class=\"field span3\"><span>QuickBooks or email link</span><input class=\"input\" id=\"i-link\" type=\"url\" value=\"${esc(d.link || \"\")}\" placeholder=\"https://…\"></label>\n            <label class=\"field span3\"><span>Invoice's own terms <span class=\"qhelp\" title=\"What the invoice itself says, e.g. Due on receipt. The due date above still follows net 30 unless you choose a different due date.\">?</span></span><input class=\"input\" id=\"i-terms\" value=\"${esc(d.termsNote || \"\")}\" placeholder=\"e.g. Due on receipt\"></label>\n            <div class=\"field span3 inv2-checks\">\n              <label><input type=\"checkbox\" id=\"i-ret\" ${d.retainage ? \"checked\" : \"\"}> Retainage <span class=\"qhelp\" title=\"Held by agreement: no due date, never shows as overdue.\">?</span></label>\n              <label><input type=\"checkbox\" id=\"i-dueov\" ${d.dueOverride ? \"checked\" : \"\"}> Different due date <span class=\"qhelp\" title=\"Normally net 30 from the invoice date. Tick to type another date, and say why in Notes.\">?</span></label></div>\n            <label class=\"field span3\"><span>Notes</span><textarea class=\"input\" id=\"i-notes\" rows=\"2\">${esc(d.notes)}</textarea></label>\n          </div>\n        </details>\n        <div class=\"err\" id=\"i-err\" hidden></div>\n      </div>\n    </form>"},
  // owner 2026-12-06: invoice form too busy -> documents left, essentials right, payment one line, rest under More options
  {"name":"invoice-form-pay-summary","find":"  $(\"#i-payon\").addEventListener(\"change\", () => { if ($(\"#i-payon\").checked) $(\"#i-paylink\").focus(); });","replace":"  { const pl = $(\"#i-paylink\"), po = $(\"#i-payon\"); pl.addEventListener(\"input\", () => { po.checked = !!pl.value.trim(); }); po.checked = !!pl.value.trim(); }\n  const paySum = () => { const amt = num($(\"#i-amt\").value), paid = num($(\"#i-paid\").value), s = $(\"#i-paysum\");\n    s.textContent = !paid ? (amt ? \"Unpaid · \" + money(amt) + ($(\"#i-due\").value ? \" due \" + fdate($(\"#i-due\").value).replace(/<[^>]*>/g, \"\") : \"\") : \"Unpaid\")\n      : paid + 0.005 >= amt ? \"Paid \" + money(paid) + ($(\"#i-pdate\").value ? \" on \" + fdate($(\"#i-pdate\").value).replace(/<[^>]*>/g, \"\") : \"\") : \"Partly paid · \" + money(paid) + \" of \" + money(amt);\n    s.dataset.state = !paid ? \"unpaid\" : paid + 0.005 >= amt ? \"paid\" : \"part\"; };\n  const showPay = on => { $(\"#i-paydetail\").hidden = !on; $(\"#i-payopen\").setAttribute(\"aria-expanded\", on ? \"true\" : \"false\"); $(\"#i-payopen\").textContent = on ? \"Hide payment\" : (num($(\"#i-paid\").value) ? \"Edit payment\" : \"Record payment\"); };\n  $(\"#i-payopen\").onclick = () => showPay($(\"#i-paydetail\").hidden);\n  [\"#i-amt\",\"#i-paid\",\"#i-pdate\",\"#i-due\",\"#i-date\"].forEach(s => { $(s).addEventListener(\"input\", paySum); $(s).addEventListener(\"change\", paySum); });\n  showPay(false); paySum();\n  const moreSum = () => { const bits = [];\n    const dr = drawById($(\"#i-draw\").value); if (dr) bits.push(\"Draw \" + dr.number);\n    if ($(\"#i-bill\").value) bits.push((BILL_STATUS[$(\"#i-bill\").value] || [\"\"])[0]);\n    if ($(\"#i-est\").value) bits.push(\"Estimate linked\"); if ($(\"#i-paylink\").value.trim()) bits.push(\"Pay link\");\n    if ($(\"#i-ret\").checked) bits.push(\"Retainage\"); if ($(\"#i-dueov\").checked) bits.push(\"Own due date\"); if ($(\"#i-notes\").value.trim()) bits.push(\"Notes\");\n    $(\"#i-moresum\").textContent = bits.join(\" · \"); };\n  $(\"#i-more\").addEventListener(\"input\", moreSum); $(\"#i-more\").addEventListener(\"change\", moreSum); moreSum();"},
  // owner 2026-12-06: invoice form too busy -> documents left, essentials right, payment one line, rest under More options
  {"name":"invoice-form-payfull-opens","find":"  $(\"#i-payfull\").onclick = () => { $(\"#i-paid\").value = num($(\"#i-amt\").value) || \"\"; $(\"#i-pdate\").value = localISO(); if ($(\"#i-waiver\").value === \"none\") $(\"#i-waiver\").focus(); };","replace":"  $(\"#i-payfull\").onclick = () => { $(\"#i-paid\").value = num($(\"#i-amt\").value) || \"\"; $(\"#i-pdate\").value = localISO(); showPay(true); paySum(); if ($(\"#i-waiver\").value === \"none\") $(\"#i-waiver\").focus(); };"},
  // owner 2026-12-06: invoice form too busy -> documents left, essentials right, payment one line, rest under More options
  {"name":"invoice-form-proof-label","find":"[[\"invoice\",\"Invoice copy\"],[\"payment\",\"Proof of payment\"],[\"waiver\",\"Lien waiver\"]], uploaded, removed);","replace":"[[\"invoice\",\"Invoice copy\"],[\"payment\",\"Proof of payment (check, bank line, receipt)\"],[\"waiver\",\"Lien waiver\"]], uploaded, removed);"},
  {"name":"invoice-form-short-due-hint","find":"h.textContent = \"Net 30 from the invoice date, whatever the invoice says.\";","replace":"h.textContent = \"Net 30 from the invoice date.\";"},
];
export function applyPageFixes(html) {
  for (const f of PAGE_FIXES) {
    const n = html.split(f.find).length - 1;
    if (n !== 1) throw new Error(`page fix "${f.name}": expected the text once, found it ${n} times`);
    html = html.replace(f.find, () => f.replace);
  }
  return html;
}
