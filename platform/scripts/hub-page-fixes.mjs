// Small fixes applied to the artifact's page when it is copied into the website (scripts/hub-page.mjs).
// Each one names the exact text it replaces; if the artifact changes that text, the copy stops with
// an error instead of silently skipping the fix. Fixes should also be made in the artifact itself.
import { HUB_I18N_FIXES } from "./hub-i18n-fixes.mjs";
import { HUB_I18N_OFFICE_FIXES } from "./hub-i18n-office.mjs";
import { CLEANUP_FIXES } from "./hub-page-cleanup.mjs";
export const PAGE_FIXES = [
  {
    // Check 11 (found by attacks14.cjs): the Overview's status pills put the status into the class attribute unescaped, so a
    // draw whose status was "x\"><img …>" added HTML to the Overview. pillH() now escapes its class like its text.
    name: "xss-overview-pill-class",
    find: "const pillH = (cls, txt) => `<span class=\"pill ${cls}\">",
    replace: "const pillH = (cls, txt) => `<span class=\"pill ${esc(cls)}\">",
  },
  {
    // Security audit 2026-12-07 (14 attacks, check 11): attachment links were written as href="${esc(url)}" with no check of the
    // address, so a record whose attachment url is javascript:… rendered a script link (blocked by the CSP, but it must not
    // render at all). safeUrl() keeps https/http/mailto/tel/blob and site-relative links (/_blob/…) and turns any other
    // scheme into "#". Used by the six record-file links below. Tested by scripts/rehearsal/attacks14.cjs.
    name: "xss-safe-url-helper",
    find: "const esc = s => String(s ?? \"\").replace(/[&<>\"']/g, c => ({\"&\":\"&amp;\",\"<\":\"&lt;\",\">\":\"&gt;\",'\"':\"&quot;\",\"'\":\"&#39;\"}[c]));",
    replace: "const esc = s => String(s ?? \"\").replace(/[&<>\"']/g, c => ({\"&\":\"&amp;\",\"<\":\"&lt;\",\">\":\"&gt;\",'\"':\"&quot;\",\"'\":\"&#39;\"}[c]));\nconst safeUrl = u => { const s = String(u ?? \"\"), bare = s.replace(/[\\u0000-\\u0020\\u007f-\\u009f]/g, \"\"); return /^[a-z][a-z0-9+.-]*:/i.test(bare) && !/^(https?|mailto|tel|blob):/i.test(bare) ? \"#\" : esc(s); };",
  },
  {
    // Check 11: an estimate's file link goes through safeUrl().
    name: "xss-safe-url-estimate-file",
    find: "f.url ? `<a href=\"${esc(f.url)}\"",
    replace: "f.url ? `<a href=\"${safeUrl(f.url)}\"",
  },
  {
    // Check 11: a document's file links go through safeUrl() (field staff can add documents).
    name: "xss-safe-url-document-files",
    find: "${a.url ? `<a href=\"${esc(a.url)}\" target=\"_blank\" rel=\"noopener\" style=\"color:var(--accent)\">Open ↗</a>`",
    replace: "${a.url ? `<a href=\"${safeUrl(a.url)}\" target=\"_blank\" rel=\"noopener\" style=\"color:var(--accent)\">Open ↗</a>`",
  },
  {
    // Check 11: the attachment box on every form links its files through safeUrl().
    name: "xss-safe-url-attachment-widget",
    find: "${a.url ? `<a href=\"${esc(a.url)}\" target=\"_blank\" rel=\"noopener\" title=\"${esc(a.name)}\">",
    replace: "${a.url ? `<a href=\"${safeUrl(a.url)}\" target=\"_blank\" rel=\"noopener\" title=\"${esc(a.name)}\">",
  },
  {
    // Check 11: a punch item's photo/file links (field staff can add them) go through safeUrl().
    name: "xss-safe-url-punch-photo",
    find: "return `<div class=\"pf\">${img ? `<a href=\"${esc(a.url)}\"",
    replace: "return `<div class=\"pf\">${img ? `<a href=\"${safeUrl(a.url)}\"",
  },
  {
    // Check 11: the same for a punch item's non-photo files.
    name: "xss-safe-url-punch-file",
    find: "`<a class=\"pf-doc\" href=\"${esc(a.url)}\"",
    replace: "`<a class=\"pf-doc\" href=\"${safeUrl(a.url)}\"",
  },
  {
    // Check 11: a punch item's linked plan/document opens through safeUrl() (the link comes from the document's file).
    name: "xss-safe-url-punch-links",
    find: "`<div class=\"plink-r\">${r.href ? `<a href=\"${esc(r.href)}\"",
    replace: "`<div class=\"plink-r\">${r.href ? `<a href=\"${safeUrl(r.href)}\"",
  },
  {
    // Check 11: a calendar item's status was put into its class attribute unescaped (status "x\"><img …>" added HTML to
    // the calendar). Escaped like every other value.
    name: "xss-calendar-status-class",
    find: "const st = x.status && x.status !== \"scheduled\" ? ` <span class=\"cst ${x.status}\">",
    replace: "const st = x.status && x.status !== \"scheduled\" ? ` <span class=\"cst ${esc(x.status)}\">",
  },
  {
    // Check 11: the same in the calendar day pop-up.
    name: "xss-calendar-popover-status-class",
    find: "${x.status && x.status !== \"scheduled\" ? ` <span class=\"cst ${x.status}\">",
    replace: "${x.status && x.status !== \"scheduled\" ? ` <span class=\"cst ${esc(x.status)}\">",
  },
  {
    // Check 11: a punch item's status (field staff can set it) went into the class attribute unescaped.
    name: "xss-punch-status-class",
    find: "<button class=\"pchk ${x.status || \"todo\"}\" type=\"button\"",
    replace: "<button class=\"pchk ${esc(x.status || \"todo\")}\" type=\"button\"",
  },
  {
    // Check 11: the same on the Overview's punch list.
    name: "xss-overview-punch-status-class",
    find: "<span class=\"pchk ${x.status || \"todo\"}\" aria-hidden=\"true\">",
    replace: "<span class=\"pchk ${esc(x.status || \"todo\")}\" aria-hidden=\"true\">",
  },
  {
    // Check 11: a draw's status went into the class attribute unescaped.
    name: "xss-draw-status-class",
    find: "<span class=\"pill ${st}\">${st === \"funded\"",
    replace: "<span class=\"pill ${esc(st)}\">${st === \"funded\"",
  },
  {
    // Invoice editor (owner report 2026-12-07, second pass): saving an invoice that already exists (e.g. adding a proof
    // of payment screenshot) re-ran the duplicate checks against the project's other invoices and showed a red message
    // with no way to find the "duplicate". The checks now run only for a new invoice, or when the vendor, number or
    // amount is changed; messages name the other invoice's number, amount and date. Owner, same day: numbers that only
    // START the same ("BLD-26-132 permit…" vs "BLD-26-132 plan review…") are different invoices: the whole number must
    // match ("INV #0123" = "123"), like the playbooks' refKey.
    name: "invoice-checks-only-when-key-changes",
    find: "const sameAmt = invoices.find(i => i.id !== d.id && vkey(i.vendor) === vkey(out.vendor)",
    replace: "const fullRef = r => String(r || \"\").toLowerCase().trim().replace(/^(invoice|inv|bill|no|number|ref)\\b[\\s.:#-]*/, \"\").replace(/^#+/, \"\").replace(/[^a-z0-9]/g, \"\").replace(/^0+(?=\\d)/, \"\");\n    const keyChanged = isNew || vkey(out.vendor) !== vkey(inv.vendor) || fullRef(out.invoiceNo) !== fullRef(inv.invoiceNo) || Math.abs((+inv.amount||0) - out.amount) >= 0.005;\n    const sameAmt = keyChanged && invoices.find(i => i.id !== d.id && vkey(i.vendor) === vkey(out.vendor)",
  },
  {
    // Invoice editor (owner report 2026-12-07): the duplicate check compared only the first word of the invoice
    // number, so two different Town of Mountain Village fees on permit BLD-26-132 ("permit/custom payment" and
    // "plan review fee") blocked saving. Owner rule: the EXACT same invoice number (whole number, "INV #0123" = "123")
    // for the same payee is a duplicate, whatever the amount; numbers that only start the same are different invoices.
    name: "invoice-duplicate-whole-number",
    find: "const dup = invoices.find(i => i.id !== d.id && refKey(out.invoiceNo) && refKey(i.invoiceNo) === refKey(out.invoiceNo) && vkey(i.vendor) === vkey(out.vendor));\n    if (dup) errs.push(`Invoice #${out.invoiceNo} from ${out.vendor} is already recorded${dup.invoiceNo !== out.invoiceNo ? \" as #\" + dup.invoiceNo : \"\"}. Edit that one instead of adding a second copy.`);",
    replace: "const sameRef = keyChanged ? invoices.filter(i => i.id !== d.id && fullRef(out.invoiceNo) && fullRef(i.invoiceNo) === fullRef(out.invoiceNo) && vkey(i.vendor) === vkey(out.vendor)) : [];\n    const dup = sameRef[0];\n    if (dup) errs.push(`${out.vendor} invoice #${dup.invoiceNo} for ${money(dup.amount)} dated ${fdate(dup.invoiceDate).replace(/<[^>]*>/g, \"\")} is already in this project's Invoices list. Open that one instead of adding a second copy.`);",
  },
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
  // owner 2026-12-06: reordering glitchy -> SortableJS engine in src/hub/layout.ts (research: docs/research/reorder-libraries.md)
  {"name":"layout-engine-sortable","find":"function flip(wrap, mutate){\n  const kids = [...wrap.children], before = new Map(kids.map(k => [k, k.getBoundingClientRect()]));\n  mutate();\n  kids.forEach(k => { if (k === dragS.box) return; const a = before.get(k), b = k.getBoundingClientRect(); const dx = a.left - b.left, dy = a.top - b.top;\n    if (dx || dy){ k.style.transition = \"none\"; k.style.transform = `translate(${dx}px,${dy}px)`; requestAnimationFrame(() => { k.style.transition = \"transform .28s cubic-bezier(.2,.8,.2,1)\"; k.style.transform = \"\"; }); } });\n}\ndocument.addEventListener(\"pointerdown\", e => {\n  const g = e.target.closest && e.target.closest(\".grip\"); if (!g) return;\n  const box = g.closest(\".box\"), wrap = box && box.parentElement; if (!wrap) return;\n  e.preventDefault(); e.stopPropagation();\n  dragS = {box, wrap, id:pid, y:e.clientY, x:e.clientX, raf:0};\n  box.classList.add(\"dragging\"); document.body.classList.add(\"is-dragging\");\n  try { g.setPointerCapture(e.pointerId); } catch(err){}\n  const loop = () => { if (!dragS) return; const m = 70, y = dragS.y; if (y < m) scrollBy(0, -Math.ceil((m - y) / 5)); else if (y > innerHeight - m) scrollBy(0, Math.ceil((y - innerHeight + m) / 5)); dragS.raf = requestAnimationFrame(loop); };\n  dragS.raf = requestAnimationFrame(loop);\n}, true);\ndocument.addEventListener(\"pointermove\", e => {\n  if (!dragS) return; dragS.x = e.clientX; dragS.y = e.clientY;\n  const {box, wrap} = dragS;\n  box.style.pointerEvents = \"none\";\n  const over = document.elementFromPoint(e.clientX, e.clientY); box.style.pointerEvents = \"\";\n  const t = over && over.closest(\".box\"); if (!t || t === box || t.parentElement !== wrap) return;\n  const kids = [...wrap.children], bi = kids.indexOf(box), ti = kids.indexOf(t);\n  flip(wrap, () => { if (bi < ti) t.after(box); else t.before(box); });\n}, true);\nconst endDrag = () => {\n  if (!dragS) return; const {box, wrap, id, raf} = dragS; cancelAnimationFrame(raf);\n  box.classList.remove(\"dragging\"); document.body.classList.remove(\"is-dragging\");\n  saveOrder(id, [...wrap.children].map(k => k.dataset.key).filter(Boolean));\n  dragS = null;\n  if (dragPending){ dragPending = false; render(); }\n  toast(\"Layout saved\");\n};\ndocument.addEventListener(\"pointerup\", endDrag, true); document.addEventListener(\"pointercancel\", endDrag, true);\n","replace":"/* drag, keyboard moving and show/hide now live in src/hub/layout.ts (SortableJS): dashed placeholder, live reflow, touch + keyboard */\nwindow.__hubAPI = { get dragS(){ return dragS; }, set dragS(v){ dragS = v; }, get dragPending(){ return dragPending; }, set dragPending(v){ dragPending = v; }, loadOrder, saveOrder, orderKey, render: () => render(), toast: t => toast(t), get pid(){ return pid; }, get COMPANY(){ return COMPANY; }, punchRank: () => pFilter(punch).sort(pSort).map(x => x.id), punchItem: id => punch.find(x => x.id === id), punchStatuses: () => Object.keys(P_ST).map(k => ({id:k, label:P_ST[k].l})), pSet: (id, patch, what) => pSet(id, patch, what), renderPunch: () => renderPunch() };\n"},
  {"name":"layout-attach-after-order","find":"  const kids = [...wrap.children], by = {}; kids.forEach(k => { if (k.dataset.key) by[k.dataset.key] = k; });\n  saved.forEach(k => { if (by[k]) { wrap.appendChild(by[k]); delete by[k]; } });\n  kids.forEach(k => { if (!k.dataset.key || by[k.dataset.key]) wrap.appendChild(k); });\n}","replace":"  const kids = [...wrap.children], by = {}; kids.forEach(k => { if (k.dataset.key) by[k.dataset.key] = k; });\n  saved.forEach(k => { if (by[k]) { wrap.appendChild(by[k]); delete by[k]; } });\n  kids.forEach(k => { if (!k.dataset.key || by[k.dataset.key]) wrap.appendChild(k); });\n  if (window.hubLayout) window.hubLayout.attach(wrap, id);\n}"},
  {"name":"layout-attach-no-saved-order","find":"  if (!wrap) return; const saved = loadOrder(id); if (!saved) return;","replace":"  if (!wrap) return; const saved = loadOrder(id); if (!saved){ if (window.hubLayout) window.hubLayout.attach(wrap, id); return; }"},
  // owner 2026-12-07: punch board drag -> src/hub/layout.ts engine
  {"name":"punch-board-native-dnd-removed","find":"/* drag cards between board columns */\nlet pDragId = null;\ndocument.addEventListener(\"dragstart\", e => { const c = e.target.closest && e.target.closest(\".pcard\"); if (!c) return; pDragId = c.dataset.pOpen; c.classList.add(\"dragging\"); e.dataTransfer.effectAllowed = \"move\"; try { e.dataTransfer.setData(\"text/plain\", pDragId); } catch(err){} });\ndocument.addEventListener(\"dragend\", e => { document.querySelectorAll(\".pcard.dragging,.pcol.over\").forEach(x => x.classList.remove(\"dragging\", \"over\")); pDragId = null; });\ndocument.addEventListener(\"dragover\", e => { const col = e.target.closest && e.target.closest(\"[data-p-col]\"); if (!col || !pDragId) return; e.preventDefault(); document.querySelectorAll(\".pcol.over\").forEach(x => x !== col && x.classList.remove(\"over\")); col.classList.add(\"over\"); });\ndocument.addEventListener(\"drop\", async e => { const col = e.target.closest && e.target.closest(\"[data-p-col]\"); if (!col || !pDragId) return; e.preventDefault(); const x = punch.find(p => p.id === pDragId), s = col.dataset.pCol; col.classList.remove(\"over\"); if (x && (x.status || \"todo\") !== s){ await pSet(x.id, {status:s, doneAt:s === \"done\" ? localISO() : \"\"}, `Moved to ${P_ST[s].l}`); renderPunch(); } });\n","replace":"/* dragging cards between board columns: src/hub/layout.ts (pointer + touch + keyboard, dashed outline where it lands) */\n"},
  {"name":"punch-card-not-native-draggable","find":"<article class=\"pcard\" draggable=\"true\" data-p-open=","replace":"<article class=\"pcard\" data-p-open="},
  // plan-spanish step 1 (2026-12-07): the Hub's fixed words in the person's language (LB() / LOC, from src/hub/i18n.ts).
  // Kept last and self-contained: they match the page text after every fix above.
  ...HUB_I18N_FIXES,
  // plan-spanish step 2 (2026-12-08): office & money words (invoices, estimates, budget, draws, documents, changes,
  // closeout, settings, Overview). Region fixes ({name, apply}): each region must match exactly or the copy stops.
  ...HUB_I18N_OFFICE_FIXES,
  {
    // Punch items with a status the page doesn't know (e.g. "open" from an older record or another source) were
    // counted in the "N of M done" line but shown in no board column, and their status button did nothing.
    // "punch-unknown-status" already labels them To Do; now they are treated as To Do everywhere on the page
    // (board column, counts, list, status button). Only the page's copy; the record keeps its value until someone
    // changes the status. Found by the nightly test copy 2026-12-08 (fake-export punch/p2.json has "open").
    name: "punch-unknown-status-on-board",
    find: 'sub("punch", v => { punch = v;',
    replace: 'sub("punch", v => { punch = v.map(x => x.status && !(x.status in {todo:1, doing:1, done:1}) ? {...x, status:"todo"} : x);',
  },
  {
    // Owner 2026-12-09: a milestone with an end date (e.g. a 14-month "Construction" milestone) filled every day of the
    // calendar (month grid, mini calendar, lookahead, day pop-up). A milestone now shows on two days only: its start
    // ("Start: <title>") and its end ("End: <title>"; words hub.cal.msStart / msEnd). Other multi-day items (site work,
    // deliveries, punch items with a range) still show on each day. The Phases / Schedule chart keeps it as one bar.
    name: "calendar-milestone-start-end-only",
    find: "  items.forEach(x => {\n    const end = x.endDate && x.endDate > x.date ? x.endDate : x.date;",
    replace: "  items.forEach(x => {\n    if (x.type === \"milestone\" && x.endDate && x.endDate > x.date){\n      [[x.date, \"hub.cal.msStart\"], [x.endDate, \"hub.cal.msEnd\"]].forEach(([d, k]) => { if (d >= from && d <= to) (m[d] = m[d] || []).push({...x, date:d, endDate:\"\", title:LB(k, {t:x.title})}); });\n      return;\n    }\n    const end = x.endDate && x.endDate > x.date ? x.endDate : x.date;",
  },
  {
    // Same request: on the Phases / Schedule chart a milestone with an end date is one bar from start to end (it was a
    // single diamond on the start day, and the chart's range ignored the end date). Style: .gmk.gspan in src/hub/look.ts.
    name: "schedule-milestone-bar-range",
    find: "concat(marks.map(m => m.date), [today])",
    replace: "concat(marks.flatMap(m => m.endDate && m.endDate > m.date ? [m.date, m.endDate] : [m.date]), [today])",
  },
  {
    name: "schedule-milestone-bar",
    find: '${marks.map(m => `<button type="button" class="gmk" data-cal-open="event|${esc(m.id)}|${esc(pid)}" style="left:${pct(m.date)}%;--c:${CAL_T[m.type].c}" title="${esc(CAL_T[m.type].l + ": " + m.title + " · " + fdate(m.date))}"></button>`).join("")}',
    replace: '${marks.map(m => { const sp = !!(m.endDate && m.endDate > m.date); return `<button type="button" class="gmk${sp ? " gspan" : ""}" data-cal-open="event|${esc(m.id)}|${esc(pid)}" style="left:${pct(m.date)}%;${sp ? `width:${Math.max(.8, pct(m.endDate) - pct(m.date))}%;` : ""}--c:${CAL_T[m.type].c}" title="${esc(CAL_T[m.type].l + ": " + m.title + " · " + fdate(m.date) + (sp ? " – " + fdate(m.endDate) : ""))}"></button>`; }).join("")}',
  },
  {
    // Owner 2026-12-09: "From clients & subs" moved into the menu's Project group (src/hub/nav.ts). In Company View it asks
    // which project, like the other per-project tabs; the picker now names it (and RFIs) in the person's words.
    name: "pick-project-guests-rfis-label",
    find: "const lab = ({invoices:1, estimates:1, budget:1, documents:1, draws:1, changes:1, closeout:1, schedule:1, photos:1, punch:1}[tab] ? LB(\"hub.tab.\" + tab) : tc(tab));",
    replace: "const lab = ({invoices:1, estimates:1, budget:1, documents:1, draws:1, changes:1, closeout:1, schedule:1, photos:1, punch:1, rfis:1, guests:1}[tab] ? LB(\"hub.tab.\" + tab) : tc(tab));",
  },  {
    // Test hook (rehearsal calendar.cjs, owner 2026-12-09 long milestones): the calendar's own day lists for a date
    // range, so the suite can check a 14-month milestone appears only on its start and end day. Read-only.
    name: "hubapi-cal-days",
    // (not on "renderPunch() };" — src/hub/rfis.ts hooks into that text)
    find: "get pid(){ return pid; }, get COMPANY(){ return COMPANY; },",
    replace: "get pid(){ return pid; }, get COMPANY(){ return COMPANY; }, calDays: (a, z) => itemsByDay(calItems(), a, z),",
  },
  // ---- Owner 2026-12-09 ("that Pick a Project screen needs to go away on every single page"): in All Projects every
  // side-menu section opens that section for ALL projects (src/hub/allprojects.ts draws it into #v-all from the
  // `company` lists the page already keeps), never the "Pick a Project" modal. pickProjectFor() is gone.
  {
    name: "all-projects-no-picker",
    find: '  if (pid === COMPANY && v !== "calendar" && v !== "overview"){ pickProjectFor(v); return; }\n',
    replace: "",
  },
  {
    name: "all-projects-remove-picker",
    // the whole function, checked to be there exactly once (it was the only way into a section from All Projects)
    apply: (html) => {
      const a = html.indexOf("function pickProjectFor(tab){"), b = a < 0 ? -1 : html.indexOf("\n}\n", a);
      if (a < 0 || b < 0 || html.indexOf("function pickProjectFor(tab){", a + 1) >= 0) throw new Error('page fix "all-projects-remove-picker": expected the function once');
      return html.slice(0, a) + html.slice(b + 3);
    },
  },
  {
    name: "all-projects-section",
    find: '<section id="v-company" class="stack" hidden></section>',
    replace: '<section id="v-company" class="stack" hidden></section><section id="v-all" class="stack" hidden></section>',
  },
  {
    // render(): the company branch hides the all-projects list first; renderCompany() shows it again when a section is open
    name: "all-projects-render-hide",
    find: '$("#v-company").hidden = cal; if (cal) renderCalendar(); else renderCompany(); return; }',
    replace: '$("#v-company").hidden = cal; { const va = document.getElementById("v-all"); if (va) va.hidden = true; } if (cal) renderCalendar(); else renderCompany(); return; }',
  },
  {
    // every company refresh (render, each project's list arriving) redraws the open all-projects section
    name: "all-projects-render-hook",
    find: "function renderCompany(){\n  if (pid !== COMPANY) return;\n  try { topSync(); } catch(e){}",
    replace: "function renderCompany(){\n  if (pid !== COMPANY) return;\n  try { topSync(); } catch(e){}\n  try { if (window.__ubAll) window.__ubAll(view); } catch(e){}",
  },
  {
    // Plans & Documents across all projects: the company lists now include each project's documents (read by the same
    // rules as the project screen; field staff never get a document's change-order cost from the database)
    name: "all-projects-documents",
    find: 'company[p.id] = {invoices:[], changeOrders:[], estimates:[], closeout:[], review:[], events:[], phases:[], draws:[], photos:[], punch:[]};\n    ["invoices","changeOrders","estimates","closeout","review","events","phases","draws","photos","punch"].forEach(',
    replace: 'company[p.id] = {invoices:[], changeOrders:[], estimates:[], closeout:[], review:[], events:[], phases:[], draws:[], photos:[], punch:[], documents:[]};\n    ["invoices","changeOrders","estimates","closeout","review","events","phases","draws","photos","punch","documents"].forEach(',
  },
  {
    // what src/hub/allprojects.ts reads (read-only) and the one thing it does: open a project on a tab, at one item
    name: "all-projects-hub-api",
    find: "calDays: (a, z) => itemsByDay(calItems(), a, z),",
    replace: "calDays: (a, z) => itemsByDay(calItems(), a, z), allData: () => ({company, projects:projects.slice(), view}), get allFmt(){ return {money, fdate, status, owedOf, totals, estState, projName, STATUS_LABEL, EST_LABEL, CO_STATUS, PH_STATUS, P_ST}; },\n  openAt: (id, tab, item) => { if (!projects.some(p => p.id === id)) return; openProject(id); setView(tab); try { window.scrollTo({top:0}); } catch(e){} if (!item) return; let n = 0;\n    const go = () => { if (pid !== id || view !== tab) return; const f = {invoices:[invoices, openInvoice], estimates:[estimates, openEstimate], documents:[documents, openDocument], draws:[draws, openDraw], changes:[changeOrders, openChange], closeout:[closeoutItems, openCloseout], schedule:[phases, openPhase], punch:[punch, x => openPunch(x.id)]}[tab]; if (!f) return;\n      const x = f[0].find(y => y.id === item); if (x){ if ($(\"#overlay\").hidden) f[1](x); return; } if (++n < 60) setTimeout(go, 150); };\n    setTimeout(go, 150); },",
  },
  {
    // Owner 2026-12-09: a proposal can be linked to a takeoff on /hub/estimate (field takeoffId on the estimates record,
    // DATA-MAP §8z). The Hub's own proposal form saves the whole record, so it carries the link along instead of dropping it.
    name: "estimate-keeps-takeoff-link",
    find: 'notes:$("#e-notes").value.trim(),\n      attachments:d.attachments, createdAt:d.createdAt || new Date().toISOString(), updatedAt:new Date().toISOString()};',
    replace: 'notes:$("#e-notes").value.trim(),\n      attachments:d.attachments, createdAt:d.createdAt || new Date().toISOString(), updatedAt:new Date().toISOString(), ...(d.takeoffId ? {takeoffId:String(d.takeoffId)} : {})};',
  },
  // ---- Owner 2026-12-09 ("the Invoices page is confusing … make it look like the Unpaid Bills report"): All Projects →
  // Invoices and a project's Invoices tab show the Unpaid Bills layout (src/hub/invoicelist.ts). It uses the page's own
  // rules (status, owed, aging, due date, billing status), never a copy of them.
  {
    // billing status from a given project's draws (All Projects reads every project's draws from the company lists);
    // without the second argument it is the page's own function, unchanged
    name: "invoice-list-bill-status-draws",
    find: 'function billStatus(inv){\n  if (inv.billStatus && BILL_STATUS[inv.billStatus]) return inv.billStatus;\n  const dr = typeof drawById === "function" ? drawById(inv.drawId) : null;',
    replace: 'function billStatus(inv, ds){\n  if (inv.billStatus && BILL_STATUS[inv.billStatus]) return inv.billStatus;\n  const dr = ds ? ds.find(d => d.id === inv.drawId) : typeof drawById === "function" ? drawById(inv.drawId) : null;',
  },
  {
    // what the list reads (read-only) and the one thing it does in a project: open an invoice in the page's own form
    name: "invoice-list-hub-api",
    find: "P_ST}; },",
    replace: "P_ST, aging, dueOf, billStatus, payable, isNewInv, isHttps}; }, invData: () => ({invoices:invoices.slice(), draws:draws.slice(), project}), openInv: id => { const x = invoices.find(i => i.id === id); if (x && $(\"#overlay\").hidden) openInvoice(x); },",
  },
  {
    // every redraw of the Invoices tab (data arriving, a save, a filter) redraws the Unpaid Bills-style list on top
    name: "invoice-list-render-hook",
    find: "function renderInvoices(){\n",
    replace: "function renderInvoices(){\n  try { if (window.__ubInvTab) window.__ubInvTab(); } catch(e){}\n",
  },
  {
    // Pass B 2026-12-09 (scripts/rehearsal/abuse.cjs): one record with a date that isn't a date (e.g. "2026-13-45" from
    // an import or the API) threw "Invalid time value" in localISO() on every redraw, so the whole Hub stopped drawing.
    // A bad date now counts as no date ("" / "—"), like an empty one; good dates read exactly as before.
    name: "bad-date-no-crash",
    find: 'const localISO = (d = new Date()) => new Date(d - d.getTimezoneOffset()*60000).toISOString().slice(0,10);\nconst addDays = (iso, n) => { const d = new Date(iso + "T12:00:00"); d.setDate(d.getDate()+n); return localISO(d); };\nconst fdate = iso => iso ? new Date(iso + "T12:00:00").toLocaleDateString(',
    replace: 'const localISO = (d = new Date()) => { const t = new Date(d - d.getTimezoneOffset()*60000); return isNaN(t) ? "" : t.toISOString().slice(0,10); };\nconst addDays = (iso, n) => { const d = new Date(iso + "T12:00:00"); d.setDate(d.getDate()+n); return localISO(d); };\nconst fdate = iso => iso && !isNaN(new Date(iso + "T12:00:00")) ? new Date(iso + "T12:00:00").toLocaleDateString(',
  },
  {
    // Pass B 2026-12-09 (scripts/rehearsal/devices.cjs, Spanish on the iPhone): the Calendar tab's own words were fixed
    // English ("Today", "Week", "3-Week Lookahead", "+ Add Event", day names …) on Spanish screens. They now come from
    // the "hub.calv." words (src/lib/i18n); English reads exactly as before. Each text must be in renderCalendar() once.
    name: "calendar-words",
    apply: (html) => {
      const a = html.indexOf("function renderCalendar("), b = a < 0 ? -1 : html.indexOf("\n}\n", a);
      if (a < 0 || b < 0) throw new Error('page fix "calendar-words": renderCalendar() not found');
      let f = html.slice(a, b);
      const R = [
        ['<option value="">All Projects</option>', '<option value="">${LB("hub.calv.allProjects")}</option>'],
        ['data-cal-today>Today</button>', 'data-cal-today>${LB("hub.calv.today")}</button>'],
        ['data-cal-mode="${m}">${tc(m)}</button>', 'data-cal-mode="${m}">${LB("hub.calv.mode." + m)}</button>'],
        ['data-cal-add>+ Add Event</button>', 'data-cal-add>${LB("hub.calv.add")}</button>'],
        ['>Nothing in the next 60 days with these filters.</p>', '>${LB("hub.calv.none60")}</p>'],
        ['<p class="box-empty">Nothing scheduled. <button', '<p class="box-empty">${LB("hub.calv.noneDay")} <button'],
        ['data-cal-add="${calSel}">Add an event</button>', 'data-cal-add="${calSel}">${LB("hub.calv.addOne")}</button>'],
        ['<h2>3-Week Lookahead</h2>', '<h2>${LB("hub.calv.lookahead")}</h2>'],
        ['<b>Needs follow-up</b>', '<b>${LB("hub.calv.followUp")}</b>'],
        ['<p class="box-empty">Nothing in the next three weeks.</p>', '<p class="box-empty">${LB("hub.calv.none3w")}</p>'],
        ['data-cal-nav="-1" aria-label="Previous">', 'data-cal-nav="-1" aria-label="${LB("hub.calv.prev")}">'],
        ['data-cal-nav="1" aria-label="Next">', 'data-cal-nav="1" aria-label="${LB("hub.calv.next")}">'],
        ['"Week of " + fdate(from)', 'LB("hub.calv.weekOf", {date:fdate(from)})'],
        ['"Next 60 Days"', 'LB("hub.calv.next60")'],
        ['title="Needs attention"', 'title="${LB("hub.calv.attention")}"'],
        ['["Sun","Mon","Tue","Wed","Thu","Fri","Sat"]', 'String(LB("hub.calv.dows")).split(",")'],
      ];
      for (const [x, y] of R) {
        const n = f.split(x).length - 1;
        if (n !== 1) throw new Error(`page fix "calendar-words": expected ${JSON.stringify(x)} once, found ${n}`);
        f = f.replace(x, () => y);
      }
      return html.slice(0, a) + f + html.slice(b);
    },
  },
  // Design clean-up part 1 (2026-12-09): phone table cards, loading skeleton, broken words, empty Budget (scripts/hub-page-cleanup.mjs).
  ...CLEANUP_FIXES,
  {
    // Owner 2026-12-10: "For the draw tab I need to be able to save draws with words too, not just numbers. For example
    // Peaks 546 has a retainer invoice but it won't let me save without there being a number in the front." The draw
    // editor read its box with parseInt() and refused anything that didn't start with a number (and "3A" was saved as 3).
    // Now a draw's number is free text up to 80 characters ("Retainer", "Retainer invoice", "Final", "3A"); a plain
    // number is still stored as a number, exactly as before. 0 / negative / decimal numbers and an empty box are still
    // refused, and two draws can't share a name (case and extra spaces ignored). Numbered draws keep their order; a
    // named draw sits by its date among them (a Retainer sent before Draw 1 comes first; one with no date goes last).
    // The next draw's number is one past the highest number ("3A" counts as 3). Only the field's checks change: who may
    // create, change or send a draw is unchanged. Tested by scripts/rehearsal/draws.cjs ("Retainer").
    name: "draw-number-words",
    apply: (html) => {
      const R = [
        ['const sortedDraws = () => draws.slice().sort((a,b) => (+a.number||0) - (+b.number||0));',
          'const drawLead = v => { const m = /^\\d+/.exec(String(v ?? "").trim()); return m ? +m[0] : null; };   /* "3", "3A", "3 R1" → 3; "Retainer" → null */\n' +
          'const drawWhen = d => d.requestedDate || d.fundedDate || "";\n' +
          'const sortedDraws = () => {\n' +
          '  const dated = draws.filter(x => drawLead(x.number) != null && drawWhen(x));\n' +
          '  const key = d => { const n = drawLead(d.number); if (n != null) return n; const w = drawWhen(d); if (!w) return Infinity;\n' +
          '    return dated.filter(x => drawWhen(x) <= w).reduce((m, x) => Math.max(m, drawLead(x.number)), 0) + 0.5; };\n' +
          '  const txt = d => String(d.number ?? "");\n' +
          '  return draws.map(d => [key(d), d]).sort((a, b) => (a[0] === b[0] ? 0 : a[0] - b[0]) || (drawLead(a[1].number) == null ? (drawWhen(a[1]) || "~").localeCompare(drawWhen(b[1]) || "~") : 0)\n' +
          '    || txt(a[1]).localeCompare(txt(b[1]), undefined, {numeric:true, sensitivity:"base"})).map(x => x[1]);\n' +
          '};'],
        ['const next = draws.length ? Math.max(...draws.map(x => +x.number || 0)) + 1 : 1;',
          'const next = Math.max(0, ...draws.map(x => drawLead(x.number) || 0)) + 1;'],
        ['<input class="input num" id="d-no" inputmode="numeric" value="${esc(d.number)}">',
          '<input class="input" id="d-no" maxlength="80" autocomplete="off" placeholder="${esc(LB("hub.m.dr.noHint"))}" value="${esc(d.number)}">'],
        ['const n = parseInt($("#d-no").value, 10);\n    if (!(n > 0)) {',
          'const raw = $("#d-no").value.replace(/\\s+/g, " ").trim().slice(0, 80), n = /^\\d+$/.test(raw) ? parseInt(raw, 10) : raw;\n' +
          '    if (!raw || n === 0 || /^[-+]?[\\d.,]+$/.test(raw) && typeof n !== "number") {'],
        ['if (draws.some(x => x.id !== d.id && +x.number === n)) {',
          'const sameNo = v => { const s = String(v ?? "").replace(/\\s+/g, " ").trim(); return typeof n === "number" ? /^\\d+$/.test(s) && +s === n : s.toLowerCase() === raw.toLowerCase(); };\n' +
          '    if (draws.some(x => x.id !== d.id && sameNo(x.number))) {'],
        ['<div class="draw-no"><small>${LB("hub.m.dr.small")}</small>${esc(d.number)}</div>',
          '<div class="draw-no${drawLead(d.number) == null || String(d.number).trim().length > 4 ? " word" : ""}"><small>${LB("hub.m.dr.small")}</small>${esc(d.number)}</div>'],
        ['.draw-no small{display:block;font-size:10px;letter-spacing:.1em;color:var(--ink-3);font-family:var(--sans);font-weight:600}',
          '.draw-no small{display:block;font-size:10px;letter-spacing:.1em;color:var(--ink-3);font-family:var(--sans);font-weight:600}\n.draw-no.word{font-size:18px;line-height:1.15;max-width:9em;overflow-wrap:anywhere}'],
      ];
      for (const [x, y] of R) {
        const n = html.split(x).length - 1;
        if (n !== 1) throw new Error(`page fix "draw-number-words": expected ${JSON.stringify(x)} once, found ${n}`);
        html = html.replace(x, () => y);
      }
      return html;
    },
  },
];
export function applyPageFixes(html) {
  for (const f of PAGE_FIXES) {
    if (f.apply) { html = f.apply(html); continue; }
    const n = html.split(f.find).length - 1;
    if (n !== 1) throw new Error(`page fix "${f.name}": expected the text once, found it ${n} times`);
    html = html.replace(f.find, () => f.replace);
  }
  return html;
}
