// Spanish for the Project Hub page, step 2 (plan docs/adr/plan-spanish.md, owner OK 2026-12-07): the office and money
// parts of the artifact's own script: Overview (one project and All Projects), Needs Your Call, Invoices, Estimates,
// Budget vs. Actual, Plans & Documents, Loan Draws, Change Orders, Closeout, their forms, Project settings, Add a
// project, the update log and the CSV copy box. Words: the "hub.m." keys of src/lib/i18n/en.ts / es.ts (step 2 block).
//
// Same rules as step 1 (scripts/hub-i18n-fixes.mjs): only fixed words change; stored values (statuses, payment
// methods, disciplines, estimate types, project types, the saved box order) stay exactly as they are; what people
// type is never translated. CSV files keep their English column names (the office's record for the bank).
// Words reach the page through LB() (src/hub/i18n.ts); a value filled into a word that ends up in HTML is esc()'d
// first, exactly as the English line did. Words for static HTML are set by data-l / data-l-ph / data-l-aria
// attributes, which HUB_I18N_SCRIPT (src/hub/i18n.ts) reads; English pages keep the artifact's own text.
//
// Each region fix finds its start text exactly once and its end text after it; every pair inside must match the
// stated number of times ("*" = at least once, all replaced). Anything else stops the copy with an error.
// These run after step 1 (spread last in PAGE_FIXES).

const L = (k, v) => (v ? `LB("${k}", ${v})` : `LB("${k}")`);   // a JS expression
const T = (k, v) => "${" + L(k, v) + "}";                      // inside a template literal
const h = (k, en, n = "*") => [">" + en + "<", ">" + T(k) + "<", n];           // element text in a template
const q = (k, en, n = "*") => ['"' + en + '"', L(k), n];                       // a "string" in the script
const r = (find, repl, n = 1) => [find, repl, n];                              // anything else, exactly
const fl = (k, en) => ["<span>" + en + ' <span class="req">', "<span>" + T(k) + ' <span class="req">', "*"];   // required field label

function reg(name, start, end, pairs) {
  return {
    name: "i18n2-" + name,
    apply(html) {
      const s = html.indexOf(start);
      if (s < 0 || html.indexOf(start, s + 1) >= 0) throw new Error(`page fix "i18n2-${name}": start text must be there once`);
      const e = end === null ? html.length : html.indexOf(end, s + start.length);
      if (e < 0) throw new Error(`page fix "i18n2-${name}": end text not found after the start`);
      let part = html.slice(s, e);
      const seen = new Set();
      for (const [find, repl, n] of pairs) {
        if (seen.has(find)) continue;   // the same word listed twice in one region (once is enough)
        seen.add(find);
        const c = part.split(find).length - 1;
        if (n === "*" ? c < 1 : c !== n) throw new Error(`page fix "i18n2-${name}": expected ${JSON.stringify(find).slice(0, 90)} ${n === "*" ? "at least once" : n + " time(s)"}, found ${c}`);
        part = part.split(find).join(repl);
      }
      return html.slice(0, s) + part + html.slice(e);
    },
  };
}
// static HTML: add data-l (text), data-l-ph (placeholder), data-l-aria, data-l-title to an opening tag
const st = (tag, attrs) => [tag, tag.replace(/>$/, "") + " " + Object.entries(attrs).map(([a, k]) => `data-l${a === "text" ? "" : "-" + a}="${k}"`).join(" ") + ">", 1];

export const HUB_I18N_OFFICE_FIXES = [
  // LBn(key, n): "<key>.one" when n is 1, "<key>.other" otherwise, with {n} filled in
  reg("helper", 'const LOC = window.UB_LOCALE || "en-US";', "\n", [
    r('const LOC = window.UB_LOCALE || "en-US";', 'const LOC = window.UB_LOCALE || "en-US";\nconst LBn = (k, n, v) => LB(k + (n === 1 ? ".one" : ".other"), Object.assign({n}, v || {}));'),
  ]),

  // ---------- static parts of the page: invoices toolbar and table head, documents toolbar ----------
  reg("static-invoices", '<section id="v-invoices" class="stack" hidden>', "<tbody id=\"inv-body\">", [
    st('<input class="input grow" id="f-q" type="search" placeholder="Search vendor, invoice #, description…" aria-label="Search invoices">', { ph: "hub.m.inv.searchPh", aria: "hub.top.search" }),
    st('<select class="input" id="f-status" aria-label="Status" style="width:auto">', { aria: "hub.status" }),
    r('<option value="">All Statuses</option>', '<option value="" data-l="hub.m.f.allSt">All Statuses</option>'),
    r('<option value="unpaid">Unpaid</option>', '<option value="unpaid" data-l="hub.m.st.unpaid">Unpaid</option>'),
    r('<option value="overdue">Overdue</option>', '<option value="overdue" data-l="hub.m.st.overdue">Overdue</option>'),
    r('<option value="partial">Partially Paid</option>', '<option value="partial" data-l="hub.m.st.partial">Partially Paid</option>'),
    r('<option value="paid">Paid</option>', '<option value="paid" data-l="hub.m.st.paid">Paid</option>'),
    r('<option value="offsheet">Not on Unpaid Sheet</option>', '<option value="offsheet" data-l="hub.m.st.offsheet">Not on Unpaid Sheet</option>'),
    r('<option value="payonline">Pay Online Available</option>', '<option value="payonline" data-l="hub.m.f.payonline">Pay Online Available</option>'),
    r('<option value="retainage">Retainage</option>', '<option value="retainage" data-l="hub.m.ag.retainage">Retainage</option>'),
    r('<option value="nolink">No Document Link</option>', '<option value="nolink" data-l="hub.m.f.nolink">No Document Link</option>'),
    r('<option value="missing">Missing Documents</option>', '<option value="missing" data-l="hub.m.f.missing">Missing Documents</option>'),
    r('id="f-payon" type="button" aria-pressed="false" hidden>', 'id="f-payon" type="button" aria-pressed="false" hidden data-l="hub.m.payOnline">'),
    r('aria-label="Client billing" style="width:auto"><option value="">All Billing</option>', 'aria-label="Client billing" data-l-aria="hub.m.inv.clientBilling" style="width:auto"><option value="">All Billing</option>'),
    r('id="f-cat" aria-label="Category"', 'id="f-cat" aria-label="Category" data-l-aria="hub.m.category"'),
    r('id="f-draw" aria-label="Draw"', 'id="f-draw" aria-label="Draw" data-l-aria="hub.cal.draw"'),
    r('<button class="btn" id="btn-export-inv" type="button">', '<button class="btn" id="btn-export-inv" type="button" data-l="hub.m.exportCsv">'),
    r('<button class="btn btn-primary" id="btn-add-inv" type="button">', '<button class="btn btn-primary" id="btn-add-inv" type="button" data-l="hub.m.inv.add">'),
    r("<th>Inv. date</th><th>Vendor / description</th><th>Invoice #</th><th>Category</th>",
      '<th data-l="hub.m.inv.thDate">Inv. date</th><th data-l="hub.m.inv.thVendor">Vendor / description</th><th data-l="hub.m.inv.thNo">Invoice #</th><th data-l="hub.m.category">Category</th>'),
    r('<th class="r">Amount</th><th class="r">Paid</th><th title="Payment status, then client billing status">Status</th><th title="Net 30 from the invoice date">Due / aging</th><th>Draw</th><th title="INV = invoice copy · PMT = proof of payment · LW = lien waiver">Bank docs</th>',
      '<th class="r" data-l="hub.m.amount">Amount</th><th class="r" data-l="hub.m.st.paid">Paid</th><th title="Payment status, then client billing status" data-l="hub.status" data-l-title="hub.m.inv.thStatusTip">Status</th><th title="Net 30 from the invoice date" data-l="hub.m.inv.thDue" data-l-title="hub.m.inv.net30">Due / aging</th><th data-l="hub.cal.draw">Draw</th><th title="INV = invoice copy · PMT = proof of payment · LW = lien waiver" data-l="hub.m.inv.thDocs" data-l-title="hub.m.inv.thDocsTip">Bank docs</th>'),
  ]),
  reg("static-documents", '<section id="v-documents" class="stack" hidden>', '<div id="doc-co"></div>', [
    r("<h2>Plans &amp; Documents</h2>", '<h2 data-l="hub.tab.documents">Plans &amp; Documents</h2>'),
    r('<span class="muted">Drawings, change orders,', '<span class="muted" data-l="hub.m.doc.intro">Drawings, change orders,'),
    r('<button class="btn" id="btn-export-doc" type="button">', '<button class="btn" id="btn-export-doc" type="button" data-l="hub.m.doc.exportList">'),
    r('<button class="btn btn-primary" type="button" data-add-doc>', '<button class="btn btn-primary" type="button" data-add-doc data-l="hub.m.doc.add">'),
    r('aria-label="Filter by document type"', 'aria-label="Filter by document type" data-l-aria="hub.m.doc.filterAria"'),
    r('placeholder="Search title, firm, revision, notes…" aria-label="Search documents"', 'placeholder="Search title, firm, revision, notes…" aria-label="Search documents" data-l-ph="hub.m.doc.searchPh" data-l-aria="hub.m.doc.searchAria"'),
    r('id="dc-disc" aria-label="Discipline"', 'id="dc-disc" aria-label="Discipline" data-l-aria="hub.m.doc.discipline"'),
    r('id="dc-st" aria-label="Status"', 'id="dc-st" aria-label="Status" data-l-aria="hub.status"'),
    r('<option value="active">Current &amp; In Review</option><option value="">All Statuses</option><option value="superseded">Superseded &amp; Void</option>',
      '<option value="active" data-l="hub.m.doc.fActive">Current &amp; In Review</option><option value="" data-l="hub.m.f.allSt">All Statuses</option><option value="superseded" data-l="hub.m.doc.fOld">Superseded &amp; Void</option>'),
  ]),

  // ---------- labels and rules (statuses, waivers, billing, aging, flags) ----------
  reg("labels", "const STATUS_LABEL = {paid:", "/* ---------- state ---------- */", [
    q("hub.m.st.paid", "Paid"), q("hub.m.st.partial", "Partially Paid"), q("hub.m.st.overdue", "Overdue"), q("hub.m.st.unpaid", "Unpaid"),
    q("hub.m.st.offsheet", "Not on Unpaid Sheet"),
    q("hub.m.wv.none", "Not Received"), q("hub.m.wv.conditional", "Conditional Received"), q("hub.m.wv.unconditional", "Unconditional Received"), q("hub.m.wv.na", "Not Required"),
    r('const SOURCES = ["","Owner Funds","Construction Loan","Other"];',
      'const SOURCES = ["","Owner Funds","Construction Loan","Other"];\n' +
      '/* shown words for the stored payment methods and sources (the saved value stays English) */\n' +
      'const METHOD_K = {"Check":"check", "ACH":"ach", "Online":"online", "Wire":"wire", "Credit Card":"card", "Paid by Lender (Draw)":"lender", "Cash":"cash", "Other":"other"}, SOURCE_K = {"Owner Funds":"owner", "Construction Loan":"loan", "Other":"other"};\n' +
      'const methodL = x => METHOD_K[x] ? LB("hub.m.pm." + METHOD_K[x]) : x, sourceL = x => SOURCE_K[x] ? LB("hub.m.src." + SOURCE_K[x]) : x;'),
    q("hub.m.bs.paid", "Billed and Funded"), q("hub.m.bs.open", "Billed and Not Funded"), q("hub.m.bs.draw", "Draw for Review"), q("hub.m.bs.unbilled", "Unbilled"),
    q("hub.m.bs.personal", "Personal"), q("hub.m.bs.hold", "Holding"), q("hub.m.bs.othersub", "Paid by Other Sub"),
    q("hub.m.lo.eas", "EAS Framing is left off. He's on payroll and invoices through his own LLC (Nick, 11/24)."),
    q("hub.m.lo.bfs", "Builders First Source is left off. It's carried as one monthly-statement line on the Unpaid Bills sheet, never itemised."),
    q("hub.m.lo.ace", "Ace Hardware is left off. It's carried as one monthly-statement line on the Unpaid Bills sheet, never itemised."),
    r('title="Client billing${inv.billStatus ? "" : " (from the draw)"}">', 'title="${inv.billStatus ? LB("hub.m.bill.tip") : LB("hub.m.bill.tipDraw")}">'),
    r('title="Client billing status not set">Not Set</span>', 'title="${LB("hub.m.bill.notSetTip")}">${LB("hub.m.bill.notSet")}</span>'),
    r('{t:d + "d Past (sheet)", bad:true, d}', '{t:LB("hub.m.ag.pastSheet", {n:d}), bad:true, d}'),
    r('{t:d + "d Past", bad:true, d}', '{t:LB("hub.m.ag.past", {n:d}), bad:true, d}'),
    q("hub.m.ag.current", "Current", 2), q("hub.m.ag.retainage", "Retainage"),
    r('title="Pay online (link seen on the invoice or its email)">Pay Online ↗</a>', 'title="${LB("hub.m.payTip")}">${LB("hub.m.payOnlineBtn")} ↗</a>'),
    r('title="Open the invoice">', 'title="${LB("hub.m.openInvoice")}">'),
    r('<span title="No document link yet">', '<span title="${LB("hub.m.noLinkYet")}">'),
    q("hub.m.cf.print", "Check not printed yet. Print and mail it."),
    q("hub.m.cf.noNumber", "Paid by check but no check number. Confirm it went out."),
    q("hub.m.cf.noMethod", "Marked paid with no method. Confirm how it was paid."),
  ]),
  reg("derived", "/* ---------- state ---------- */", "/* ---------- toast ---------- */", [
    q("hub.m.md.invoice", "invoice copy"), q("hub.m.md.payment", "proof of payment"), q("hub.m.md.waiver", "lien waiver"),
    q("hub.m.uncat", "Uncategorized"),
    r('return d ? "Draw " + d.number : "—"; }', 'return d ? LB("hub.m.drawN", {n:d.number}) : "—"; }'),
    q("hub.m.es.open", "Under Review"), q("hub.m.es.accepted", "Accepted"), q("hub.m.es.declined", "Declined"), q("hub.m.es.superseded", "Superseded"), q("hub.m.es.expired", "Price Expired"),
    r('const EST_TYPES = ["Proposal","Estimate","Quote","Bid","Contract"];',
      'const EST_TYPES = ["Proposal","Estimate","Quote","Bid","Contract"];\n' +
      'const estTypeL = t => { const k = {proposal:1, estimate:1, quote:1, bid:1, contract:1}[String(t || "").toLowerCase()] ? "hub.m.et." + String(t).toLowerCase() : ""; return k ? LB(k) : tc(t); };   /* shown word only */'),
  ]),

  // ---------- Needs Your Call + update log ----------
  reg("review", "const RV_KIND = {", "/* ---------- home: one box per kind", [
    q("hub.m.rk.new_invoice", "New Invoice"), q("hub.m.rk.payment", "Payment"), q("hub.m.rk.assign", "Which Project?"), q("hub.m.rk.document", "Document"),
    q("hub.m.rk.change_order", "Change Order"), q("hub.m.rk.draw", "Draw"), q("hub.m.rk.estimate", "Estimate"), q("hub.m.rk.remove", "Remove?"),
    q("hub.m.rk.conflict", "Conflicting Info"), q("hub.m.rk.deadline", "Deadline"), q("hub.m.rk.new_project", "New Project?"), q("hub.m.rk.issue", "Issue"),
    q("hub.m.rk.item", "Item"),
    h("hub.m.source", "Source ↗"),
    q("hub.m.rv.notePh", "Note for Claude (optional)"), q("hub.m.rv.yes", "Yes, Do It"), q("hub.m.rv.ignore", "Ignore"),
    h("hub.top.bell", "Needs Your Call"), h("hub.m.rv.applies", "The automatic update applies your answers on its next run."),
    q("hub.m.rv.noteFirst", "Add a note first"), q("hub.m.rv.gotIt", "Got it. Applied on the next update."), q("hub.m.rv.ignored", "Ignored"),
    r('when.toLocaleString([], {month:"short"', 'when.toLocaleString(LOC, {month:"short"'),
    r('>Auto-updated ${esc(t)} · ${r.changes ? r.changes.length : 0} change${r.changes && r.changes.length === 1 ? "" : "s"}${r.ok === false ? " · last run had a problem" : ""} ›</button>',
      '>${LBn("hub.m.run.line", r.changes ? r.changes.length : 0, {when:esc(t)})}${r.ok === false ? " · " + LB("hub.m.run.problem") : ""} ›</button>'),
    h("hub.top.log", "Update Log"),
    r("${esc(new Date(r.at).toLocaleString())} · ${esc(tc(r.kind || \"update\"))}${r.ok === false ? \" · problem\" : \"\"}",
      "${esc(new Date(r.at).toLocaleString(LOC))} · ${esc(tc(r.kind || \"update\"))}${r.ok === false ? \" · \" + LB(\"hub.m.run.problemShort\") : \"\"}"),
    h("hub.m.sourceLc", "source ↗"),
    r('>No changes${mine ? " to this project" : ""}.</p>', '>${mine ? LB("hub.m.run.noneHere") : LB("hub.m.run.none")}</p>'),
    h("hub.m.run.never", "No automatic updates have run yet."),
  ]),

  // ---------- Overview (one project) ----------
  reg("overview", "const AV_COLORS = [", "/* Invoice-style rows", [
    // box titles: the saved box order is keyed on the English title, so only the shown heading changes
    r("const box = (go, title, count, body, wide) => `<section",
      'const BOX_L = {"Needs Attention":"hub.m.ov.attention", "Invoices":"hub.tab.invoices", "Estimates &amp; Proposals":"hub.tab.estimates", "Budget vs. Actual":"hub.tab.budget", "Plans &amp; Documents":"hub.tab.documents", "Change Orders":"hub.tab.changes", "Loan Draws":"hub.tab.draws", "Closeout":"hub.tab.closeout", "Punch List":"hub.tab.punch", "Site Photos":"hub.tab.photos", "Coming Up · 14 Days":"hub.m.ov.comingUp"};\n' +
      "const box = (go, title, count, body, wide) => `<section"),
    r('aria-label="${esc(title).replace(/&amp;/g, "&")}">', 'aria-label="${BOX_L[title] ? LB(BOX_L[title]) : esc(title).replace(/&amp;/g, "&")}">'),
    r('<h2>${title}</h2><span class="box-n">${count}</span><span class="box-open">Open ›</span>', '<h2>${BOX_L[title] ? LB(BOX_L[title]) : title}</h2><span class="box-n">${count}</span><span class="box-open">${LB("hub.m.open")} ›</span>'),
    q("hub.m.ov.totalInv", "Total invoiced"),
    r('invoices.length + " invoice" + (invoices.length === 1 ? "" : "s")', 'LBn("hub.m.nInv", invoices.length)'),
    q("hub.m.st.paid", "Paid"),
    r('(t.invoiced ? Math.round(t.paid / t.invoiced * 100) : 0) + "% of invoiced"', 'LB("hub.m.ov.pctOfInv", {n:(t.invoiced ? Math.round(t.paid / t.invoiced * 100) : 0)})'),
    q("hub.m.ov.outstanding", "Outstanding"),
    r('invoices.filter(i => status(i) !== "paid").length + " awaiting payment" + (invoices.some(payable) ? " · " + money0(sum(invoices.filter(payable), i => owedOf(i))) + " payable online" : "")',
      'LB("hub.m.ov.awaiting", {n:invoices.filter(i => status(i) !== "paid").length}) + (invoices.some(payable) ? " · " + LB("hub.m.ov.payableOnline", {amt:money0(sum(invoices.filter(payable), i => owedOf(i)))}) : "")'),
    q("hub.m.st.overdue", "Overdue"), q("hub.m.ov.budgetUsed", "Budget used"),
    r('overdue.length + " need attention"', 'LB("hub.m.ov.needAtt", {n:overdue.length})'),
    r('money0(t.invoiced) + " of " + money0(budget)', 'LB("hub.m.aOfB", {a:money0(t.invoiced), b:money0(budget)})'),
    q("hub.m.ov.noBudget", "No budget set"),
    r('"Due " + fdate(dueOf(i)).replace(/<[^>]*>/g, "") + " · " + aging(i).t + (payable(i) ? " · Pay online" : "")',
      'LB("hub.m.dueOn", {date:fdate(dueOf(i)).replace(/<[^>]*>/g, "")}) + " · " + aging(i).t + (payable(i) ? " · " + LB("hub.m.payOnline") : "")'),
    q("hub.m.ov.pillCheck", "Check"),
    r('"Missing " + miss.join(", ")', 'LB("hub.m.ov.missing", {what:miss.join(", ")})'),
    q("hub.m.ov.paperwork", "Paperwork"),
    r('pillH("overdue","Change order")', 'pillH("overdue",LB("hub.cal.co"))'),
    r('"Price expired " + fdate(e.expires).replace(/<[^>]*>/g, "")', 'LB("hub.m.ov.priceExpired", {date:fdate(e.expires).replace(/<[^>]*>/g, "")})'),
    q("hub.m.ov.expired", "Expired"),
    r('"Was due " + fdate(c.due).replace(/<[^>]*>/g, "")', 'LB("hub.m.wasDue", {date:fdate(c.due).replace(/<[^>]*>/g, "")})'),
    r('pillH("overdue","Closeout")', 'pillH("overdue",LB("hub.tab.closeout"))'),
    r('${esc(ph.name)} behind schedule</div><div class="lrow-s">Finish ${esc(fdate(ph.finish))}${phSlip(ph) > 0 ? " · +" + phSlip(ph) + "d vs baseline" : ""}</div>',
      '${LB("hub.m.ov.phBehind", {name:esc(ph.name)})}</div><div class="lrow-s">${LB("hub.m.ov.phFinish", {date:esc(fdate(ph.finish))})}${phSlip(ph) > 0 ? " · " + LB("hub.m.ov.phSlip", {n:phSlip(ph)}) : ""}</div>'),
    r('pillH("overdue","Schedule")', 'pillH("overdue",LB("hub.cal.phase"))'),
    q("hub.m.ov.nothingOverdue", "Nothing overdue or missing paperwork."),
    q("hub.m.ov.noInvoices", "No invoices yet."),
    r('tc(e.type || "Estimate") + " · "', 'estTypeL(e.type || "Estimate") + " · "'),
    q("hub.m.ov.noEstimates", "No open estimates."),
    r('<span>${money0(t.invoiced)} invoiced</span><span class="faint">of ${money0(budget)}</span>', '<span>${LB("hub.m.ov.invoicedAmt", {amt:money0(t.invoiced)})}</span><span class="faint">${LB("hub.m.ov.ofAmt", {amt:money0(budget)})}</span>'),
    r('money0(r.invoiced) + " of " + (r.budget ? money0(r.budget) : "no budget")', 'LB("hub.m.aOfB", {a:money0(r.invoiced), b:(r.budget ? money0(r.budget) : LB("hub.m.noBudgetLc"))})'),
    r('pillH("overdue","Over")', 'pillH("overdue",LB("hub.m.over"))'),
    r('DOC_STATUS[d.status] || "Current"', 'DOC_STATUS[d.status] || LB("hub.m.ds.current")'),
    q("hub.m.ov.noDocs", "No documents yet."),
    r('"Found " + fdate(c.identified).replace(/<[^>]*>/g, "")', 'LB("hub.m.ov.found", {date:fdate(c.identified).replace(/<[^>]*>/g, "")})'),
    r('CO_STATUS[c.status] || "Identified"', 'CO_STATUS[c.status] || LB("hub.m.cs.identified")'),
    q("hub.m.ov.noCos", "No change orders yet."),
    r('<span>${money0(funded)} funded</span><span class="faint">of ${money0(project.loanAmount)} loan</span>', '<span>${LB("hub.m.ov.fundedAmt", {amt:money0(funded)})}</span><span class="faint">${LB("hub.m.ov.ofLoan", {amt:money0(project.loanAmount)})}</span>'),
    r('lrow("Draw " + d.number, "Draw " + d.number, d.requestedDate ? "Requested " + fdate(d.requestedDate).replace(/<[^>]*>/g, "") : "Not requested yet"',
      'lrow("Draw " + d.number, LB("hub.m.drawN", {n:d.number}), d.requestedDate ? LB("hub.m.ov.requestedOn", {date:fdate(d.requestedDate).replace(/<[^>]*>/g, "")}) : LB("hub.m.ov.notRequested")'),
    q("hub.m.dst.funded", "Funded"), q("hub.m.dst.submitted", "Submitted"), q("hub.m.dst.draft", "Draft"),
    r('empty(project.lender ? "Lender: " + project.lender + ". No draws yet." : "No draws yet.")', 'empty(project.lender ? LB("hub.m.ov.lenderNoDraws", {lender:project.lender}) : LB("hub.m.ov.noDraws"))'),
    r('(c.due ? "Due " + fdate(c.due).replace(/<[^>]*>/g, "") : "No due date")', '(c.due ? LB("hub.m.dueOn", {date:fdate(c.due).replace(/<[^>]*>/g, "")}) : LB("hub.m.noDueDate"))'),
    q("hub.m.open", "Open"), q("hub.m.ov.nothingOpen", "Nothing open."),
  ]),
  // the Overview's punch, photo and calendar boxes (their tabs were step 1)
  reg("overview-boxes", "function comingUpHtml(days = 14){", "\n}\n", [
    r('toLocaleDateString("en-US",{weekday:"short", month:"short", day:"numeric"})', 'toLocaleDateString(LOC,{weekday:"short", month:"short", day:"numeric"})'),
  ]),
  reg("overview-photos", "function photoBox(){", "\n}\n", [q("hub.m.ov.noPhotos", "No site photos yet.")]),
  reg("overview-punch", "function punchBox(){", "\n}\n", [
    r('<span>${done} of ${punch.length} done</span><span class="faint">${open.filter(x => x.status === "doing").length} in progress</span>',
      '<span>${LB("hub.m.ov.pDone", {a:done, b:punch.length})}</span><span class="faint">${LB("hub.m.ov.pDoing", {n:open.filter(x => x.status === "doing").length})}</span>'),
    r('x.due ? "Due " + fdate(x.due).replace(/<[^>]*>/g, "") : ""', 'x.due ? LB("hub.m.dueOn", {date:fdate(x.due).replace(/<[^>]*>/g, "")}) : ""'),
    q("hub.m.ov.noPunch", "No punch items yet."),
  ]),
  reg("overview-flags", "function flagsFor(x){", "\n}\n", [
    q("hub.m.fl.failed", "Failed — schedule the re-inspection"), q("hub.m.fl.passed", "Date passed with no result recorded"),
    r('d === 0 ? "Due today" : `Due in ${d} day${d === 1 ? "" : "s"}`', 'd === 0 ? LB("hub.m.fl.dueToday") : LBn("hub.m.fl.dueIn", d)'),
    q("hub.m.fl.pastDue", "Past due"),
    r('d < 0 ? "Notice is late" : `Notice due in ${d} day${d === 1 ? "" : "s"}`', 'd < 0 ? LB("hub.m.co.late") : LBn("hub.m.co.dueIn", d)'),
  ]),

  reg("catrows", "function catRows(){", "\n}\n", [r('name:"Uncategorized", code:""', 'name:LB("hub.m.uncat"), code:""')]),

  // ---------- Invoices tab ----------
  reg("invoices", "/* ---------- invoices view ---------- */", "/* ---------- estimates view ---------- */", [
    r('${chip("INV", d.invoice, d.invoice ? "Invoice copy attached" : "Invoice copy missing")}${chip("PMT", d.payment, d.payment === null ? "No payment yet" : d.payment ? "Proof of payment attached" : "Proof of payment missing")}${chip("LW", d.waiver, d.waiver ? "Lien waiver: " + (WAIVER_LABEL[inv.waiver] || "attached") : "Lien waiver missing")}',
      '${chip(LB("hub.m.chip.inv"), d.invoice, d.invoice ? LB("hub.m.chip.invOk") : LB("hub.m.chip.invMiss"))}${chip(LB("hub.m.chip.pmt"), d.payment, d.payment === null ? LB("hub.m.chip.pmtNone") : d.payment ? LB("hub.m.chip.pmtOk") : LB("hub.m.chip.pmtMiss"))}${chip(LB("hub.m.chip.lw"), d.waiver, d.waiver ? LB("hub.m.chip.lwOk", {what:(WAIVER_LABEL[inv.waiver] || LB("hub.m.chip.attached"))}) : LB("hub.m.chip.lwMiss"))}'),
    q("hub.m.f.allCat", "All Categories"), q("hub.m.f.allDraws", "All Draws"), q("hub.m.f.notInDraw", "Not in a Draw"),
    r('...sortedDraws().map(d => [d.id, "Draw " + d.number])', '...sortedDraws().map(d => [d.id, LB("hub.m.drawN", {n:d.number})])'),
    q("hub.m.f.allBilling", "All Billing"), q("hub.m.f.billNotSet", "Billing Not Set"),
    r('<span class="muted">Paid ${fdate(i.paidDate)}</span>', '<span class="muted">${LB("hub.m.paidOn", {date:fdate(i.paidDate)})}</span>'),
    h("hub.m.ag.retainage", "Retainage"),
    r('">Due ${fdate(due)}</span>', '">${LB("hub.m.dueOn", {date:fdate(due)})}</span>'),
    r('${i.dueOverride ? " · set by hand" : ""}', '${i.dueOverride ? " · " + LB("hub.m.inv.byHand") : ""}'),
    h("hub.m.inv.new", "NEW"),
    r('title="Linked estimate"', 'title="${LB("hub.m.inv.linkedEst")}"'),
    r('${list.length} invoice${list.length===1?"":"s"}${list.length !== invoices.length ? " (filtered)" : ""}', '${LBn("hub.m.nInv", list.length)}${list.length !== invoices.length ? " " + LB("hub.m.filtered") : ""}'),
    r('<td colspan="4" class="muted">Balance ${money(t.open)}</td>', '<td colspan="4" class="muted">${LB("hub.m.inv.balance", {amt:money(t.open)})}</td>'),
    r('>Overdue <b style="color:var(--bad)">', '>${LB("hub.m.st.overdue")} <b style="color:var(--bad)">'),
    r(' · Pay online <b style="color:#5ee69a">', ' · ${LB("hub.m.payOnline")} <b style="color:#5ee69a">'),
    r(' · ${list.length - unl.length} of ${list.length} invoice #s link to the document${unl.length && unl.length <= 8 ? ": not linked " + esc(',
      ' · ${LB("hub.m.inv.linkedN", {a:list.length - unl.length, b:list.length})}${unl.length && unl.length <= 8 ? ": " + LB("hub.m.inv.notLinked") + " " + esc('),
    h("hub.m.inv.rules", "Each bill is due 30 days after its invoice date, even if the invoice says otherwise. Retainage has no due date and never counts as overdue. Client billing says whether the owner has been billed and has funded it, not whether the sub is paid. EAS Framing, Builders First Source and Ace Hardware are left off. A linked invoice # opens the document; a plain one means it isn't reachable yet. Pay Online appears only where a pay button was seen on the invoice or its email."),
    h("hub.m.inv.noMatch", "No Invoices Match These Filters"), h("hub.m.clearFilters", "Clear filters"),
    h("hub.m.inv.emptyH", "Start the Record"),
    h("hub.m.inv.emptyP", "Add each invoice as it arrives: vendor, amount, category, and the PDF. When you pay it, add the payment details, proof of payment and lien waiver so the line is ready for the bank."),
    h("hub.m.inv.addFirst", "+ Add first invoice"),
  ]),

  // ---------- Estimates tab + form ----------
  reg("estimates", "/* ---------- estimates view ---------- */", "/* ---------- plans & documents ---------- */", [
    h("hub.tab.estimates", "Estimates &amp; Proposals"),
    h("hub.m.est.intro", "Quotes, bids and proposals, kept apart from invoices. They never count as cost until an invoice is linked to them."),
    h("hub.m.exportCsv", "Export CSV"), h("hub.m.est.add", "+ Add estimate"),
    h("hub.m.est.active", "Active estimates"), h("hub.m.est.against", "Invoiced against them"), h("hub.m.est.notYet", "Not yet invoiced"),
    r(">${act.length} on file<", '>${LB("hub.m.est.onFile", {n:act.length})}<'),
    r(">${quoted ? Math.round(billed/quoted*100) : 0}% billed<", '>${LB("hub.m.est.pctBilled", {n:quoted ? Math.round(billed/quoted*100) : 0})}<'),
    h("hub.m.est.toCome", "still to come"),
    h("hub.m.date", "Date"), h("hub.m.est.thVendor", "Vendor / scope"), h("hub.m.est.thType", "Type · #"), h("hub.m.category", "Category"),
    h("hub.m.rk.estimate", "Estimate"), h("hub.status", "Status"), h("hub.m.invoiced", "Invoiced"), h("hub.m.leftToBill", "Left to bill"), h("hub.m.billed", "Billed"),
    r('${esc(tc(e.type || "Estimate"))}', '${esc(estTypeL(e.type || "Estimate"))}'),
    h("hub.m.openPdf", "Open PDF ↗"), h("hub.m.downloadPdf", "Download PDF"),
    r('${state === "expired" ? "expired" : "valid to"} ${fdate(e.expires)}', '${LB(state === "expired" ? "hub.m.est.expiredOn" : "hub.m.est.validTo", {date:fdate(e.expires)})}'),
    r('${st.list.length} invoice${st.list.length === 1 ? "" : "s"}', '${LBn("hub.m.nInv", st.list.length)}'),
    r('"Over " + money(-st.remaining)', 'LB("hub.m.overAmt", {amt:money(-st.remaining)})'),
    h("hub.m.est.emptyH", "No Estimates on File"),
    h("hub.m.est.emptyP", "Add each quote or proposal here with its PDF. When the real invoice arrives, link it to the estimate and this tab shows how much of the quoted price has been billed and what is still to come."),
    h("hub.m.est.addFirst", "+ Add first estimate"),
    r('${isNew ? "Add Estimate or Proposal" : "Estimate · " + esc(est.vendor)}', '${isNew ? LB("hub.m.est.addH") : LB("hub.m.est.oneH", {vendor:esc(est.vendor)})}'),
    fl("hub.m.est.vendor", "Vendor / supplier"), h("hub.m.type", "Type"),
    r('<option ${t === d.type ? "selected" : ""}>${esc(tc(t))}</option>', '<option value="${esc(tc(t))}" ${t === d.type ? "selected" : ""}>${esc(estTypeL(t))}</option>'),
    h("hub.m.est.quoteNo", "Quote / proposal #"), fl("hub.m.date", "Date"), h("hub.m.est.validUntil", "Price valid until"), fl("hub.m.amount", "Amount"),
    h("hub.m.est.budgetCat", "Budget category"), h("hub.m.uncat", "Uncategorized"),
    h("hub.m.est.optOpen", "Under review"), h("hub.m.est.optAccepted", "Accepted / Ordered"), h("hub.m.est.optSuperseded", "Superseded by a Newer Quote"), h("hub.m.es.declined", "Declined"),
    h("hub.m.est.scope", "Scope"), r('placeholder="e.g. Windows and exterior doors, supply only"', 'placeholder="${LB("hub.m.est.scopePh")}"'),
    h("hub.m.est.notes", "Notes (what's excluded, open questions)"),
    h("hub.m.documents", "Documents"),
    h("hub.m.est.afterSave", "After saving, link invoices to this estimate from the invoice form."),
    r('>Invoices billed against this estimate <button', '>${LB("hub.m.est.billedAgainst")} <button'),
    h("hub.m.est.addInv", "+ Add invoice against it"), h("hub.m.est.noneLinked", "No invoices linked yet."),
    h("hub.m.st.paid", "Paid"), q("hub.m.est.overEst", "Over estimate"), q("hub.m.leftToBill", "Left to bill"),
    h("hub.m.est.del", "Delete estimate"), q("hub.m.est.addBtn", "Add estimate"),
    q("hub.m.est.slotEst", "Estimate / proposal"), q("hub.m.est.slotContract", "Signed contract or order confirmation"),
    q("hub.m.est.errVendor", "Enter the vendor or supplier name."), q("hub.m.est.errDate", "Enter the estimate date."), q("hub.m.errAmount", "Enter an amount greater than zero."),
    q("hub.m.est.added", "Estimate added"), q("hub.m.est.saved", "Estimate saved"), q("hub.m.est.deleted", "Estimate deleted; its invoices are unlinked"),
    q("hub.m.est.noExport", "No estimates to export."),
  ]),

  // ---------- Plans & Documents tab + form ----------
  reg("documents", "/* ---------- plans & documents ---------- */", "/* ---------- budget view ---------- */", [
    q("hub.m.dt.plans", "Plans & Drawings"), q("hub.tab.changes", "Change Orders"), q("hub.m.dt.report", "Reports & Studies"), q("hub.m.dt.permit", "Permits & Approvals"),
    q("hub.m.dt.contract", "Contracts & Agreements"), q("hub.m.dt.spec", "Specifications & Schedules"), q("hub.m.dt.submittal", "Submittals & Shop Drawings"),
    q("hub.m.dt.photo", "Photos"), q("hub.m.dt.other", "Other"),
    r('const DOC_DISC = ["Architectural","Structural","Civil / Site","Mechanical / Plumbing","Electrical","Energy / HERS","Interiors","Survey","Landscape","Loan / Legal","General"];',
      'const DOC_DISC = ["Architectural","Structural","Civil / Site","Mechanical / Plumbing","Electrical","Energy / HERS","Interiors","Survey","Landscape","Loan / Legal","General"];\n' +
      '/* shown word for a stored discipline (the saved value stays English) */\n' +
      'const DISC_K = {"Architectural":"arch", "Structural":"struct", "Civil / Site":"civil", "Mechanical / Plumbing":"mech", "Electrical":"elec", "Energy / HERS":"energy", "Interiors":"interiors", "Survey":"survey", "Landscape":"landscape", "Loan / Legal":"legal", "General":"general"};\n' +
      'const discL = x => DISC_K[x] ? LB("hub.m.disc." + DISC_K[x]) : x;'),
    q("hub.m.ds.current", "Current"), q("hub.m.ds.review", "For Review"), q("hub.m.ds.approved", "Approved"), q("hub.m.es.superseded", "Superseded"), q("hub.m.ds.void", "Rejected / Void"),
    r('[["","All disciplines"], ...DOC_DISC.map(x => [x, x])]', '[["",LB("hub.m.doc.allDisc")], ...DOC_DISC.map(x => [x, discL(x)])]'),
    r('aria-pressed="${docType === ""}">All <span class="n">', 'aria-pressed="${docType === ""}">${LB("hub.all")} <span class="n">'),
    h("hub.m.doc.coApproved", "Approved change orders"), h("hub.m.doc.coPending", "Pending change orders"), h("hub.m.doc.coIfAll", "Budget if all approved"),
    r(">${appr.length} approved<", '>${LB("hub.m.doc.nApproved", {n:appr.length})}<'),
    r(">${pend.length} awaiting approval<", '>${LB("hub.m.doc.nPending", {n:pend.length})}<'),
    r(">bank budget ${money0(sum(project.categories, c => c.budget))}<", '>${LB("hub.m.doc.bankBudget", {amt:money0(sum(project.categories, c => c.budget))})}<'),
    h("hub.m.noMatch", "Nothing Matches These Filters"), h("hub.m.clearFilters", "Clear filters"), h("hub.m.doc.emptyH", "No Documents Yet"),
    h("hub.m.doc.emptyP", "Add each plan set, change order, report or permit with its file. Every document gets a type, a discipline, a date and a status, so the current version is always easy to find."),
    h("hub.m.doc.addFirst", "+ Add first document"),
    r('${esc(tc(d.discipline || "General"))}', '${esc(discL(tc(d.discipline || "General")))}'),
    h("hub.m.openLink", "Open ↗"),
    r('>Download${fs.length > 1 ? " part " + (k + 1) : ""}</button>', '>${fs.length > 1 ? LB("hub.m.doc.dlPart", {n:k + 1}) : LB("hub.m.download")}</button>'),
    h("hub.m.doc.noFile", "No file"),
    h("hub.m.date", "Date"), h("hub.m.doc.document", "Document"), h("hub.m.doc.discipline", "Discipline"), h("hub.m.doc.rev", "Rev / set"), h("hub.status", "Status"),
    h("hub.m.doc.linkedTo", "Linked to"), h("hub.m.doc.file", "File"),
    q("hub.m.doc.noExport", "No documents to export."),
    r('${isNew ? "Add Document" : esc(doc.title)}', '${isNew ? LB("hub.m.doc.addH") : esc(doc.title)}'),
    fl("hub.m.doc.title", "Title"), r('placeholder="e.g. HOA Submittal #2 plan set"', 'placeholder="${LB("hub.m.doc.titlePh")}"'),
    fl("hub.m.type", "Type"), h("hub.m.doc.chooseType", "Choose a Type…"), fl("hub.m.doc.discipline", "Discipline"), h("hub.m.doc.chooseDisc", "Choose a Discipline…"),
    r('<option ${x === d.discipline ? "selected" : ""}>${esc(x)}</option>', '<option value="${esc(x)}" ${x === d.discipline ? "selected" : ""}>${esc(discL(x))}</option>'),
    fl("hub.m.doc.date", "Document date"), h("hub.m.doc.rev", "Rev / set"), r('placeholder="Rev 2, Permit set…"', 'placeholder="${LB("hub.m.doc.revPh")}"'),
    h("hub.m.doc.from", "From (firm or author)"), h("hub.m.doc.coNo", "Change order #"), h("hub.m.doc.coAmt", "Cost change (use a minus sign for a credit)"),
    h("hub.m.doc.budLine", "Budget line (optional)"), h("hub.m.doc.notTied", "Not Tied to a Budget Line"), h("hub.m.doc.relEst", "Related estimate / proposal (optional)"),
    h("hub.m.none", "None"), h("hub.m.doc.notes", "Notes (what it covers, what changed from the last version)"),
    h("hub.m.doc.file", "File"), h("hub.m.doc.del", "Delete document"), q("hub.m.doc.addBtn", "Add document"), q("hub.m.doc.slot", "Document file"),
    q("hub.m.doc.errTitle", "Give the document a title."), q("hub.m.doc.errType", "Choose a type."), q("hub.m.doc.errDisc", "Choose a discipline."), q("hub.m.doc.errDate", "Enter the document date."),
    q("hub.m.doc.added", "Document added"), q("hub.m.doc.saved", "Document saved"), q("hub.m.doc.deleted", "Document deleted"),
  ]),

  // ---------- Budget vs. Actual ----------
  reg("budget", "/* ---------- budget view ---------- */", "/* ---------- draws view ---------- */", [
    r('title="Show these invoices"', 'title="${LB("hub.m.bud.showInv")}"'),
    r(' <span class="faint">· ${r.count} inv.</span>', ' <span class="faint">· ${LB("hub.m.bud.nInv", {n:r.count})}</span>'),
    r("title=\"Quoted is over this line's budget by ${money0(r.quoted - r.budget)}\"", 'title="${LB("hub.m.bud.quotedOver", {amt:money0(r.quoted - r.budget)})}"'),
    r('"Over " + money0(-rem)', 'LB("hub.m.overAmt", {amt:money0(-rem)})'),
    q("hub.m.bud.noBudget", "No budget"),
    r('"Over " + money0(gi - gb)', 'LB("hub.m.overAmt", {amt:money0(gi - gb)})'),
    h("hub.m.bud.title", "Budget vs. Actual by Line Item"),
    h("hub.m.bud.intro", "Remaining = budget minus invoiced. Quoted = estimates and proposals on file. Anything over its line is flagged in red."),
    r('<b style="font-weight:600">Source:</b>', '<b style="font-weight:600">${LB("hub.m.bud.source")}</b>'),
    h("hub.m.bud.dlPdf", "Download budget PDF"), h("hub.m.exportCsv", "Export CSV"), h("hub.m.bud.edit", "Edit budget"),
    h("hub.m.bud.line", "Line item"), h("hub.m.bud.budget", "Budget"),
    r('<th class="r" title="Active estimates and proposals on file for this line">Quoted</th>', '<th class="r" title="${LB("hub.m.bud.quotedTip")}">${LB("hub.m.bud.quoted")}</th>'),
    h("hub.m.invoiced", "Invoiced"), h("hub.m.st.paid", "Paid"), h("hub.m.bud.remaining", "Remaining"), h("hub.m.bud.pctInv", "% invoiced"),
    r('(ti / tb * 100).toFixed(1) + "% of budget"', 'LB("hub.m.bud.pctOf", {n:(ti / tb * 100).toFixed(1)})'),
  ]),

  // ---------- Loan Draws ----------
  reg("draws", "/* ---------- draws view ---------- */", "/* ---------- file download", [
    h("hub.tab.draws", "Loan Draws"),
    h("hub.m.dr.intro", "Assign invoices to a draw from the invoice form. Each draw can be exported as its backup schedule."),
    h("hub.m.dr.new", "+ New draw"),
    r('${unassignedPaid.length} paid invoice${unassignedPaid.length===1?" is":"s are"} not in any draw (${money0(sum(unassignedPaid, i => i.paidAmount))}). If they were paid with owner funds, that\'s expected; otherwise assign them.',
      '${LBn("hub.m.dr.unassigned", unassignedPaid.length, {amt:money0(sum(unassignedPaid, i => i.paidAmount))})}'),
    h("hub.m.dr.emptyH", "No Draws Yet"),
    h("hub.m.dr.emptyP", "Create a draw when you're ready to request funds. Add invoices to it, and the draw shows its total and which backup documents are still missing."),
    h("hub.m.dr.first", "+ Create Draw 1"),
    h("hub.m.dr.askH", "What the Lender Will Ask For"),
    r('<span class="k">INV</span><span><b>Invoice copy</b> for every line item, matching the amount you report.</span>', '<span class="k">${LB("hub.m.chip.inv")}</span><span>${LB("hub.m.dr.ck1")}</span>'),
    r('<span class="k">PMT</span><span><b>Proof of payment</b> — cleared check image, ACH/wire confirmation or bank statement line.</span>', '<span class="k">${LB("hub.m.chip.pmt")}</span><span>${LB("hub.m.dr.ck2")}</span>'),
    r('<span class="k">LW</span><span><b>Lien waiver</b> from each contractor/supplier: conditional for the current draw, unconditional once paid.</span>', '<span class="k">${LB("hub.m.chip.lw")}</span><span>${LB("hub.m.dr.ck3")}</span>'),
    r('<span class="k">BVA</span><span><b>Budget vs. actual</b> by line item (Budget tab), so the bank can see cost to complete.</span>', '<span class="k">${LB("hub.m.chip.bva")}</span><span>${LB("hub.m.dr.ck4")}</span>'),
    r('<span class="k">DRW</span><span><b>Draw request summary</b> listing the invoices behind each draw (Loan draws tab).</span>', '<span class="k">${LB("hub.m.chip.drw")}</span><span>${LB("hub.m.dr.ck5")}</span>'),
    h("hub.m.dr.confirm", "Confirm the exact list with your loan officer; some banks require their own draw form or an inspector sign-off."),
    h("hub.m.dr.small", "DRAW"),
    q("hub.m.dst.funded", "Funded"), q("hub.m.dst.toBank", "Submitted to Bank"), q("hub.m.dst.draft", "Draft"),
    r('${inv.length ? `${ready}/${inv.length} invoices fully documented` : "No invoices assigned"}', '${inv.length ? LB("hub.m.dr.documented", {a:ready, b:inv.length}) : LB("hub.m.dr.noneAssigned")}'),
    h("hub.m.dr.invTotal", "Invoices total"), h("hub.m.dr.requested", "Requested"), h("hub.m.dst.funded", "Funded"),
    h("hub.m.dr.exportBackup", "Export backup CSV"), h("hub.m.edit", "Edit"),
  ]),
  reg("download", "/* ---------- file download", "/* ---------- global click delegation", [
    q("hub.m.dl.none", "Downloads aren't available in this view."),
    r('toast("Preparing " + name + "…")', 'toast(LB("hub.m.dl.preparing", {name}))'),
    r('toast("Saved " + name)', 'toast(LB("hub.m.dl.saved", {name}))'),
    r('err && err.code === "declined" ? "Download cancelled" : "Couldn\'t download: " + ((err && (err.message || err.code)) || "try again")',
      'err && err.code === "declined" ? LB("hub.m.dl.cancelled") : LB("hub.m.dl.failed", {why:(err && (err.message || err.code)) || LB("hub.m.tryAgain")})'),
  ]),
  reg("modal", "/* ---------- modal plumbing ---------- */", "/* ---------- invoice editor ---------- */", [
    q("hub.m.clickAgain", "Click again to delete"),
    q("hub.m.noSaving", "Saving isn't available in this view."),
    r('title="Download ${esc(a.name)}">', 'title="${LB("hub.m.dlName", {name:esc(a.name)})}">'),
    r('title="Download to this computer" aria-label="Download ${esc(a.name)}"', 'title="${LB("hub.m.dlHere")}" aria-label="${LB("hub.m.dlName", {name:esc(a.name)})}"'),
    r('aria-label="Remove ${esc(a.name)}"', 'aria-label="${LB("hub.m.rmName", {name:esc(a.name)})}"'),
    q("hub.m.addAnother", "Add another"), q("hub.m.attach", "Attach file"),
    r('toast("Uploading " + f.name + "…")', 'toast(LB("hub.m.up.uploading", {name:f.name}))'),
    r('toast("Attached " + f.name)', 'toast(LB("hub.m.up.attached", {name:f.name}))'),
    r('toast(c === "too_large" ? f.name + " is over 20 MB." : c === "unsupported_type" ? f.name + " isn\'t a supported file type. Use PDF or an image." : "Upload failed: " + ((err && err.message) || c || "try again"));',
      'toast(c === "too_large" ? LB("hub.m.up.tooBig", {name:f.name}) : c === "unsupported_type" ? LB("hub.m.up.badType", {name:f.name}) : LB("hub.m.up.failed", {why:(err && err.message) || c || LB("hub.m.tryAgain")}));'),
  ]),

  // ---------- invoice form ----------
  reg("invoice-form", "/* ---------- invoice editor ---------- */", "/* ---------- draw editor ---------- */", [
    r('${isNew ? "Add Invoice" : "Invoice · " + esc(inv.vendor)}', '${isNew ? LB("hub.m.inv.addH") : LB("hub.m.inv.oneH", {vendor:esc(inv.vendor)})}'),
    r('<aside class="inv2-docs" aria-label="Documents">', '<aside class="inv2-docs" aria-label="${LB("hub.m.documents")}">'),
    h("hub.m.documents", "Documents"),
    h("hub.m.inv.waiverSt", "Lien waiver status"),
    fl("hub.m.inv.vendor", "Vendor"), h("hub.m.inv.thNo", "Invoice #"), fl("hub.m.inv.date", "Invoice date"), h("hub.m.inv.dueDate", "Due date"), fl("hub.m.amount", "Amount"),
    h("hub.m.category", "Category"), h("hub.m.uncat", "Uncategorized"), h("hub.m.description", "Description"), r('placeholder="What the bill is for"', 'placeholder="${LB("hub.m.inv.descPh")}"'),
    h("hub.m.inv.paidFull", "Paid in full today"), h("hub.m.inv.record", "Record payment"),
    h("hub.m.inv.amtPaid", "Amount paid"), h("hub.m.inv.datePaid", "Date paid"), h("hub.m.inv.method", "Method"), h("hub.m.inv.ref", "Check # / confirmation"), h("hub.m.inv.paidFrom", "Paid from"),
    r('${opt(METHODS, d.method)}', '${opt(METHODS, d.method, methodL)}'), r('${opt(SOURCES, d.source)}', '${opt(SOURCES, d.source, sourceL)}'),
    h("hub.m.inv.more", "More options"),
    h("hub.m.inv.loanDraw", "Loan draw"), h("hub.m.f.notInDraw", "Not in a Draw"),
    r('>Draw ${esc(x.number)}</option>', '>${LB("hub.m.drawN", {n:esc(x.number)})}</option>'),
    h("hub.m.inv.clientBilling", "Client billing"), q("hub.m.inv.fromDraw", "From the Draw"), q("hub.m.bill.notSet", "Not Set"),
    h("hub.m.inv.estProp", "Estimate / proposal"), h("hub.m.inv.notLinkedOpt", "Not linked"),
    r('<span>Pay link <span class="qhelp" title="Paste it only when a pay button was actually seen on the invoice or its email. Never guessed from the vendor.">?</span>',
      '<span>${LB("hub.m.inv.payLink")} <span class="qhelp" title="${LB("hub.m.inv.payLinkTip")}">?</span>'),
    r('placeholder="https://… (adds a Pay button to this bill)"', 'placeholder="${LB("hub.m.inv.payLinkPh")}"'),
    h("hub.m.inv.qbLink", "QuickBooks or email link"),
    r('<span>Invoice\'s own terms <span class="qhelp" title="What the invoice itself says, e.g. Due on receipt. The due date above still follows net 30 unless you choose a different due date.">?</span>',
      '<span>${LB("hub.m.inv.terms")} <span class="qhelp" title="${LB("hub.m.inv.termsTip")}">?</span>'),
    r('placeholder="e.g. Due on receipt"', 'placeholder="${LB("hub.m.inv.termsPh")}"'),
    r('> Retainage <span class="qhelp" title="Held by agreement: no due date, never shows as overdue.">?</span>', '> ${LB("hub.m.ag.retainage")} <span class="qhelp" title="${LB("hub.m.inv.retTip")}">?</span>'),
    r('> Different due date <span class="qhelp" title="Normally net 30 from the invoice date. Tick to type another date, and say why in Notes.">?</span>', '> ${LB("hub.m.inv.ownDue")} <span class="qhelp" title="${LB("hub.m.inv.ownDueTip")}">?</span>'),
    h("hub.notes", "Notes"),
    h("hub.m.inv.del", "Delete invoice"), q("hub.m.inv.addBtn", "Add invoice"),
    q("hub.m.inv.slotInv", "Invoice copy"), q("hub.m.inv.slotPay", "Proof of payment (check, bank line, receipt)"), q("hub.m.inv.slotWaiver", "Lien waiver"),
    q("hub.m.inv.held", "Held by agreement, not late."), q("hub.m.inv.net30Hint", "Net 30 from the invoice date."), q("hub.m.inv.sayWhy", "Say why in Notes."),
    q("hub.m.inv.payApp", "Pay app: enter “Current Payment Due” only, never “Total Due”."), q("hub.m.inv.isBid", "A bid, proposal or quote isn't an invoice. Put it under Estimates."),
    r('s.textContent = !paid ? (amt ? "Unpaid · " + money(amt) + ($("#i-due").value ? " due " + fdate($("#i-due").value).replace(/<[^>]*>/g, "") : "") : "Unpaid")\n      : paid + 0.005 >= amt ? "Paid " + money(paid) + ($("#i-pdate").value ? " on " + fdate($("#i-pdate").value).replace(/<[^>]*>/g, "") : "") : "Partly paid · " + money(paid) + " of " + money(amt);',
      's.textContent = !paid ? (amt ? LB("hub.m.st.unpaid") + " · " + money(amt) + ($("#i-due").value ? " · " + LB("hub.m.dueOn", {date:fdate($("#i-due").value).replace(/<[^>]*>/g, "")}) : "") : LB("hub.m.st.unpaid"))\n      : paid + 0.005 >= amt ? LB("hub.m.inv.paidAmt", {amt:money(paid)}) + ($("#i-pdate").value ? " · " + fdate($("#i-pdate").value).replace(/<[^>]*>/g, "") : "") : LB("hub.m.inv.partly", {a:money(paid), b:money(amt)});'),
    q("hub.m.inv.hidePay", "Hide payment"), q("hub.m.inv.editPay", "Edit payment"), q("hub.m.inv.record", "Record payment"),
    r('bits.push("Draw " + dr.number)', 'bits.push(LB("hub.m.drawN", {n:dr.number}))'),
    q("hub.m.inv.estLinked", "Estimate linked"), q("hub.m.inv.payLink", "Pay link"), q("hub.m.ag.retainage", "Retainage"), q("hub.m.inv.ownDueShort", "Own due date"), q("hub.notes", "Notes"),
    q("hub.m.inv.addQuotes", "Add quotes in the Estimates & proposals tab, then link invoices to them here."),
    r('`Estimate ${money(x.amount)} · other invoices ${money(others)} · this invoice ${money(mine)} · ${left < 0 ? "over estimate by " + money(-left) : money(left) + " left to bill"}`',
      'LB("hub.m.inv.estHint", {a:money(x.amount), b:money(others), c:money(mine)}) + " · " + (left < 0 ? LB("hub.m.inv.overBy", {amt:money(-left)}) : LB("hub.m.inv.leftAmt", {amt:money(left)}))'),
    q("hub.m.inv.errDue", "Enter the due date, or untick “Different due date”."), q("hub.m.inv.errLink", "The invoice link must start with https://"),
    q("hub.m.inv.errPayLink", "The pay link must start with https://"), q("hub.m.inv.errPayOn", "Paste the pay link seen on the invoice or its email, or untick Pay online."),
    q("hub.m.inv.errTick", "Tick Pay online for this pay link, or clear the link."),
    r('warns.push(`Amount paid is ${money(out.paidAmount - out.amount)} more than the invoice amount.`)', 'warns.push(LB("hub.m.inv.wOverpaid", {amt:money(out.paidAmount - out.amount)}))'),
    q("hub.m.inv.wBid", "This reads like a bid, proposal or quote. Those go under Estimates, not invoices."),
    r('warns.push(`${sameAmt.vendor} already has ${money(sameAmt.amount)}${sameAmt.invoiceNo ? " on #" + sameAmt.invoiceNo : ""} (${fdate(sameAmt.invoiceDate).replace(/<[^>]*>/g, "")}). Same work under two numbers?`)',
      'warns.push(LB("hub.m.inv.wSameAmt", {vendor:sameAmt.vendor, amt:money(sameAmt.amount) + (sameAmt.invoiceNo ? " (#" + sameAmt.invoiceNo + ")" : ""), date:fdate(sameAmt.invoiceDate).replace(/<[^>]*>/g, "")}))'),
    q("hub.m.inv.errVendor", "Enter the vendor or contractor name."), q("hub.m.inv.errDate", "Enter the invoice date."), q("hub.m.errAmount", "Enter an amount greater than zero."),
    r('errs.push(`${out.vendor} invoice #${dup.invoiceNo} for ${money(dup.amount)} dated ${fdate(dup.invoiceDate).replace(/<[^>]*>/g, "")} is already in this project\'s Invoices list. Open that one instead of adding a second copy.`)',
      'errs.push(LB("hub.m.inv.eDup", {vendor:out.vendor, no:dup.invoiceNo, amt:money(dup.amount), date:fdate(dup.invoiceDate).replace(/<[^>]*>/g, "")}))'),
    r('"<br><b>Press save again to keep it anyway.</b>"', '"<br><b>" + LB("hub.m.inv.saveAgain") + "</b>"'),
    q("hub.m.saving", "Saving…"),
    q("hub.m.inv.added", "Invoice added"), q("hub.m.inv.saved", "Invoice saved"), q("hub.m.inv.deleted", "Invoice deleted"),
  ]),

  // ---------- draw form ----------
  reg("draw-form", "/* ---------- draw editor ---------- */", "/* ---------- budget editor ---------- */", [
    r('${isNew ? "New Draw" : "Draw " + esc(d.number)}', '${isNew ? LB("hub.m.dr.newH") : LB("hub.m.drawN", {n:esc(d.number)})}'),
    h("hub.m.dr.number", "Draw number"), h("hub.status", "Status"),
    h("hub.m.dr.optDraft", "Draft — Collecting Invoices"), h("hub.m.dst.toBank", "Submitted to Bank"), h("hub.m.dst.funded", "Funded"),
    h("hub.m.dr.dateReq", "Date requested"), h("hub.m.dr.amtReq", "Amount requested"),
    r('title="Use the total of invoices assigned to this draw">Use invoice total</button>', 'title="${LB("hub.m.dr.useTip")}">${LB("hub.m.dr.use")}</button>'),
    h("hub.m.dr.dateFunded", "Date funded"), h("hub.m.dr.amtFunded", "Amount funded"), h("hub.m.dr.notes", "Notes (inspector, retainage held, etc.)"),
    r('${isNew ? "After saving, open each invoice and choose this draw under “Loan draw”." : `Invoices assigned: ${money(assignedTotal)}.`}', '${isNew ? LB("hub.m.dr.afterSave") : LB("hub.m.dr.assigned", {amt:money(assignedTotal)})}'),
    h("hub.m.dr.del", "Delete draw"), q("hub.m.dr.create", "Create draw"), q("hub.m.dr.save", "Save draw"),
    q("hub.m.dr.errNo", "Enter a draw number."),
    r('"Draw " + n + " already exists."', 'LB("hub.m.dr.exists", {n})'),
    r('toast(isNew ? "Draw " + n + " created" : "Draw saved")', 'toast(isNew ? LB("hub.m.dr.created", {n}) : LB("hub.m.dr.saved"))'),
    q("hub.m.dr.deleted", "Draw deleted; its invoices are unassigned"),
  ]),
  reg("budget-form", "/* ---------- budget editor ---------- */", "/* ---------- settings ---------- */", [
    r('placeholder="Code" aria-label="Line code"', 'placeholder="${LB("hub.m.bud.code")}" aria-label="${LB("hub.m.bud.codeAria")}"'),
    r('aria-label="Line item name"', 'aria-label="${LB("hub.m.bud.nameAria")}"'),
    r('aria-label="Budget amount"', 'aria-label="${LB("hub.m.bud.amtAria")}"'),
    r('disabled title="${used(c.id)} invoice(s) use this line — reassign them first"', 'disabled title="${LB("hub.m.bud.inUse", {n:used(c.id)})}"'),
    r('title="Remove line"', 'title="${LB("hub.m.bud.rmLine")}"'),
    h("hub.m.bud.editH", "Edit Budget"),
    h("hub.m.bud.match", "Match these lines to the budget you submitted to the bank so the lender sees the same line items."),
    h("hub.m.bud.addLine", "+ Add line item"), h("hub.m.bud.save", "Save budget"),
    r('"Total " + money0(sum(cats, c => c.budget))', 'LB("hub.m.totalAmt", {amt:money0(sum(cats, c => c.budget))})'),
    q("hub.m.bud.saved", "Budget saved"),
  ]),
  reg("settings", "/* ---------- settings ---------- */", "/* ---------- export ---------- */", [
    h("hub.m.set.title", "Project Settings"), h("hub.m.set.name", "Project name"), h("hub.m.set.addr", "Property address"), h("hub.m.set.type", "Type of construction"),
    h("hub.m.choose", "Choose…"),
    r('<option${t === project.type ? " selected" : ""}>${esc(t)}</option>', '<option value="${esc(t)}"${t === project.type ? " selected" : ""}>${esc(ptypeL(t))}</option>'),
    h("hub.tb.lender", "Lender"), h("hub.m.set.loanNo", "Loan number"), h("hub.m.set.loan", "Loan commitment"),
    h("hub.save", "Save"), q("hub.m.set.saved", "Project saved"),
  ]),
  reg("csv", "/* ---------- export ---------- */", "/* ---------- change orders ---------- */", [
    q("hub.m.inv.noExport", "No invoices to export."),
    h("hub.m.csv.title", "Copy CSV"), h("hub.m.csv.help", "Downloads aren't available here. Copy this and paste it into Excel or Google Sheets."),
    h("hub.m.csv.copy", "Copy"), q("hub.m.csv.copied", "Copied"), q("hub.m.csv.press", "Press Ctrl/Cmd+C to copy"),
  ]),

  // ---------- Change Orders ----------
  reg("changes", "/* ---------- change orders ---------- */", "/* ---------- closeout ---------- */", [
    q("hub.m.cs.identified", "Identified"), q("hub.m.cs.notice", "Notice Sent"), q("hub.m.cs.submitted", "Priced & Sent to Sign"), q("hub.m.cs.approved", "Signed"), q("hub.m.cs.rejected", "Rejected"),
    q("hub.m.co.late", "Notice is late"),
    r('left === 0 ? "Notice due today" : `Notice due in ${left} day${left === 1 ? "" : "s"}`', 'left === 0 ? LB("hub.m.co.dueToday") : LBn("hub.m.co.dueIn", left)'),
    q("hub.m.co.workDone", "Work done, not signed"),
    h("hub.tab.changes", "Change Orders"),
    h("hub.m.co.intro", "Log each change the day it comes up. Send written notice before the contract deadline and get it signed before the work is billed."),
    h("hub.m.co.add", "+ Add change order"),
    h("hub.m.co.no", "CO #"), h("hub.m.description", "Description"), h("hub.m.cs.identified", "Identified"), h("hub.m.co.noticeDue", "Notice due"), h("hub.status", "Status"),
    h("hub.m.amount", "Amount"), h("hub.m.co.needsAtt", "Needs attention"),
    r('<td colspan="5">Signed ${money0(sum(live.filter(c => c.status === "approved"), c => c.amount))} · not signed yet ${money0(sum(live.filter(c => c.status !== "approved"), c => c.amount))}</td>',
      '<td colspan="5">${LB("hub.m.co.foot", {a:money0(sum(live.filter(c => c.status === "approved"), c => c.amount)), b:money0(sum(live.filter(c => c.status !== "approved"), c => c.amount))})}</td>'),
    h("hub.m.co.emptyH", "No Change Orders Yet"),
    h("hub.m.co.emptyP", "Add each change the day it comes up: what changed, when you found out, and the notice deadline from the contract."),
    h("hub.m.co.addFirst", "+ Add first change order"),
    r('${isNew ? "Add Change Order" : "Change Order " + esc(d.number)}', '${isNew ? LB("hub.m.co.addH") : LB("hub.m.co.oneH", {n:esc(d.number)})}'),
    fl("hub.m.co.what", "What changed"), r('placeholder="e.g. Owner moved the living room door after framing"', 'placeholder="${LB("hub.m.co.whatPh")}"'),
    fl("hub.m.co.dateId", "Date identified"), h("hub.m.co.noticePer", "Notice due (per contract)"),
    h("hub.m.co.started", "Work has started or is done"), h("hub.notes", "Notes"),
    h("hub.delete", "Delete"), q("hub.m.co.addBtn", "Add change order"),
    q("hub.m.co.errWhat", "Describe what changed."), q("hub.m.co.errDate", "Enter the date you found out about it."),
    q("hub.m.co.added", "Change order added"), q("hub.m.co.saved", "Change order saved"), q("hub.m.co.deleted", "Change order deleted"),
  ]),

  // ---------- Closeout ----------
  reg("closeout", "/* ---------- closeout ---------- */", "/* ---------- projects: switcher", [
    q("hub.m.cl.punch", "Punch Item"), q("hub.m.cl.doc", "Closeout Document"),
    h("hub.tab.closeout", "Closeout"),
    h("hub.m.cl.intro", "Punch items and the documents still owed (warranties, O&amp;M manuals, as-builts, final lien waivers) before final payment."),
    h("hub.m.cl.add", "+ Add item"),
    h("hub.m.type", "Type"), h("hub.m.cl.item", "Item"), h("hub.m.cl.resp", "Responsible"), h("hub.m.due", "Due"), h("hub.status", "Status"),
    q("hub.m.cl.punch", "Punch item"),
    q("hub.ph.st.done", "Done"), q("hub.m.st.overdue", "Overdue"), q("hub.m.open", "Open"),
    r('<td colspan="5">${list.filter(c => !c.done).length} open of ${list.length}</td>', '<td colspan="5">${LB("hub.m.cl.foot", {a:list.filter(c => !c.done).length, b:list.length})}</td>'),
    h("hub.m.cl.emptyH", "Nothing on the Closeout List Yet"),
    h("hub.m.cl.emptyP", "Add punch items from the walkthrough and each closeout document the contract requires, with who owes it and when."),
    h("hub.m.cl.addFirst", "+ Add first item"),
    q("hub.m.cl.addH", "Add Closeout Item"),
    fl("hub.m.cl.item", "Item"), r('placeholder="e.g. Door 204 closer not latching / Roofing warranty"', 'placeholder="${LB("hub.m.cl.itemPh")}"'),
    h("hub.m.cl.respSub", "Responsible sub"), h("hub.m.cl.doneRecv", "Done / received"), h("hub.notes", "Notes"), h("hub.delete", "Delete"),
    q("hub.m.cl.addBtn", "Add item"), q("hub.m.cl.errItem", "Describe the item."),
    q("hub.m.cl.added", "Item added"), q("hub.m.cl.saved", "Item saved"), q("hub.m.cl.deleted", "Item deleted"),
  ]),

  // ---------- All Projects (company Overview), project switcher, Add a project ----------
  reg("company", "/* ---------- projects: switcher", "/* ---------- boot ---------- */", [
    r('>All Projects (Company View)</option><option value="${ADDNEW}">+ Add a Project…</option>', '>${LB("hub.m.co.view")}</option><option value="${ADDNEW}">${LB("hub.m.co.addOpt")}</option>'),
    r('"Ultra Builders · All Projects"', '"Ultra Builders · " + LB("hub.m.co.all")'),
    r('projects.length + " active project" + (projects.length === 1 ? "" : "s")', 'LBn("hub.m.co.active", projects.length)'),
    r('s:`${money(bal)} · due ${fdate(dueOf(i))} · ${aging(i).t}${payable(i) ? " · Pay online" : ""}`', 's:`${money(bal)} · ${LB("hub.m.dueOn", {date:fdate(dueOf(i))})} · ${aging(i).t}${payable(i) ? " · " + LB("hub.m.payOnline") : ""}`'),
    r('t:`${estLabel(e)} price expired`, s:`${money(e.amount)} · was valid to ${fdate(e.expires)}`', 't:LB("hub.m.co.estExpired", {name:estLabel(e)}), s:`${money(e.amount)} · ${LB("hub.m.co.wasValid", {date:fdate(e.expires)})}`'),
    r('t:`Closeout · ${x.item}`, s:`Was due ${fdate(x.due)}`', 't:`${LB("hub.tab.closeout")} · ${x.item}`, s:LB("hub.m.wasDue", {date:fdate(x.due)})'),
    q("hub.m.co.jobs", "Active Jobs"),
    r('drawsOut.length + " draw" + (drawsOut.length === 1 ? "" : "s") + " awaiting funding"', 'LBn("hub.m.co.drawsWaiting", drawsOut.length)'),
    q("hub.m.co.unpaidBills", "Unpaid Bills"),
    r('`${apsheet.n} bills · ${money0(apsheet.total - ((apsheet.other || {}).total || 0))} on these jobs`', 'LB("hub.m.co.billsOnJobs", {n:apsheet.n, amt:money0(apsheet.total - ((apsheet.other || {}).total || 0))})'),
    q("hub.m.co.owed", "Owed to Subs"), q("hub.m.co.openBills", "open vendor bills on record"),
    q("hub.m.st.overdue", "Overdue"),
    r('"past net 30 as of " + fdate(apsheet.asOf)', 'LB("hub.m.co.pastAsOf", {date:fdate(apsheet.asOf)})'),
    r('sum(rows, r => r.nod) + " bills past net 30"', 'LB("hub.m.co.billsPast", {n:sum(rows, r => r.nod)})'),
    q("hub.top.bell", "Needs Your Call"),
    r('"across " + new Set(rvAll.map(x => x.p && x.p.id)).size + " jobs"', 'LB("hub.m.co.across", {n:new Set(rvAll.map(x => x.p && x.p.id)).size})'),
    q("hub.m.ov.comingUp", "Coming Up · 14 Days"),
    r('data-goto="calendar">Calendar ›</button>`', 'data-goto="calendar">${LB("hub.tab.calendar")} ›</button>`'),
    r('${esc(p ? projName(p) : "Company")}', '${esc(p ? projName(p) : LB("hub.m.co.company"))}'),
    q("hub.m.rk.item", "Item"),
    q("hub.m.co.nothingWaiting", "Nothing waiting on you."), q("hub.m.ov.attention", "Needs Attention"), q("hub.m.co.nothingFlagged", "Nothing overdue or flagged."),
    h("hub.m.co.otherJobs", "Other jobs on the Unpaid Bills sheet"),
    r('>${money0(apsheet.other.total)} open</div>', '>${LB("hub.m.co.openAmt", {amt:money0(apsheet.other.total)})}</div>'),
    q("hub.m.co.projects", "Projects"),
    r('${money0(r.t.invoiced)} invoiced · ${money0(r.open)} open${r.co ? " · " + r.co + " open CO" + (r.co === 1 ? "" : "s") : ""}',
      '${LB("hub.m.co.projLine", {a:money0(r.t.invoiced), b:money0(r.open)})}${r.co ? " · " + LBn("hub.m.co.openCos", r.co) : ""}'),
    r('money0(r.od) + " overdue"', 'LB("hub.m.co.overdueAmt", {amt:money0(r.od)})'),
    r('pillH("partial", r.rv + " to answer") : pillH("paid","Clear")', 'pillH("partial", LB("hub.m.co.toAnswer", {n:r.rv})) : pillH("paid",LB("hub.m.co.clear"))'),
    r('Open amounts match the Unpaid Bills sheet (${money0(apsheet.total)} total, synced ${esc(new Date(apsheet.syncedAt).toLocaleString([], {month:"short", day:"numeric", hour:"numeric", minute:"2-digit"}))}).',
      '${LB("hub.m.co.match", {amt:money0(apsheet.total), when:esc(new Date(apsheet.syncedAt).toLocaleString(LOC, {month:"short", day:"numeric", hour:"numeric", minute:"2-digit"}))})}'),
    q("hub.m.co.drawsBox", "Draws Awaiting Funding"),
    r(' · Draw ${esc(d.number)}</div>', ' · ${LB("hub.m.drawN", {n:esc(d.number)})}</div>'),
    r('${d.requestedDate ? "Sent " + esc(fdate(d.requestedDate)) : "Date not recorded"}', '${d.requestedDate ? LB("hub.m.co.sentOn", {date:esc(fdate(d.requestedDate))}) : LB("hub.m.co.noDate")}'),
    q("hub.m.co.lateP", "Late"), q("hub.m.co.allFunded", "Every draw sent has been funded."),
    q("hub.m.co.latest", "Latest Updates"),
    r('${esc(new Date(r0.at).toLocaleString([], {month:"short"', '${esc(new Date(r0.at).toLocaleString(LOC, {month:"short"'),
    q("hub.m.co.allProjectsLc", "All projects"), q("hub.m.co.noUpdates", "No automatic updates yet."),
    r('id="cb-log-open">Log ›</button>', 'id="cb-log-open">${LB("hub.m.co.log")} ›</button>'),
    // mini calendar
    r('["S","M","T","W","T","F","S"].map(', 'LB("hub.m.cal.dow").split(",").map('),
    r('toLocaleDateString("en-US", {month:"long", year:"numeric"})', 'toLocaleDateString(LOC, {month:"long", year:"numeric"})'),
    h("hub.tab.calendar", "Calendar"),
    r('aria-label="Previous month">', 'aria-label="${LB("hub.m.cal.prev")}">'), r('aria-label="Next month">', 'aria-label="${LB("hub.m.cal.next")}">'),
    r('data-goto="calendar">Open ›</button>', 'data-goto="calendar">${LB("hub.m.open")} ›</button>'),
    r('{invoices:"Invoices", estimates:"Estimates & Proposals", budget:"Budget vs. Actual", documents:"Plans & Documents", draws:"Loan Draws", changes:"Change Orders", closeout:"Closeout", schedule:"Phases / Schedule", photos:"Site Photos", punch:"Punch List"}[tab] || tc(tab)',
      '({invoices:1, estimates:1, budget:1, documents:1, draws:1, changes:1, closeout:1, schedule:1, photos:1, punch:1}[tab] ? LB("hub.tab." + tab) : tc(tab))'),
    r('${esc(lab)} · Pick a Project</h2>', '${esc(lab)} · ${LB("hub.m.co.pick")}</h2>'),
    // Add a project; project types are stored as written, only the shown word changes
    r('const PROJECT_TYPES = ["Residential new build","Residential remodel","Kitchen remodel","Bathroom remodel","Addition","Basement finish","Deck / porch","Exterior (roof, siding, windows)","Interior finish / paint","Commercial new build","Commercial remodel / tenant finish","Repair / warranty","Other"];',
      'const PROJECT_TYPES = ["Residential new build","Residential remodel","Kitchen remodel","Bathroom remodel","Addition","Basement finish","Deck / porch","Exterior (roof, siding, windows)","Interior finish / paint","Commercial new build","Commercial remodel / tenant finish","Repair / warranty","Other"];\n' +
      'const ptypeL = t => { const i = PROJECT_TYPES.indexOf(t); return i >= 0 ? LB("hub.m.pt." + i) : t; };   /* shown word only */'),
    h("hub.m.pj.addH", "Add a Project"), fl("hub.m.co.addrLot", "Project address / lot"), r('placeholder="e.g. 306 N Willow, or Lot AR-54"', 'placeholder="${LB("hub.m.co.addrPh")}"'),
    h("hub.m.set.type", "Type of construction"), h("hub.m.choose", "Choose…"),
    r('${PROJECT_TYPES.map(t => `<option>${esc(t)}</option>`).join("")}', '${PROJECT_TYPES.map(t => `<option value="${esc(t)}">${esc(ptypeL(t))}</option>`).join("")}'),
    h("hub.m.pj.addBtn", "Add project"), q("hub.m.co.errAddr", "Enter the project's address or lot."), q("hub.m.pj.added", "Project added"),
  ]),
  reg("boot", "/* ---------- boot ---------- */", "</script>", [
    q("hub.m.noData", "Saved data isn't available in this view."), q("hub.m.noDataKept", "Saved data isn't available in this view, so changes won't be kept."),
  ]),

  // ---------- words used all over the money screens (after the regions above) ----------
  reg("everywhere", "function renderHeader(){", "</script>", [
    q("hub.tb.addAddr", "Add address in Project settings"),
    r('aria-label="Close">✕', 'aria-label="${LB("hub.close")}">✕', "*"),
    r('aria-label="Drag to reorder" title="Drag to reorder"', 'aria-label="${LB("hub.m.drag")}" title="${LB("hub.m.drag")}"', "*"),
    r('>Cancel</button>', '>${LB("hub.cancel")}</button>', "*"),
    q("hub.m.saveChanges", "Save changes"),
    r('"Couldn\'t save: " + ((err && err.message) || "try again.")', 'LB("hub.m.cantSave", {why:(err && err.message) || LB("hub.m.tryAgain")})', "*"),
    r('"Couldn\'t save: " + ((err && err.message) || "try again")', 'LB("hub.m.cantSave", {why:(err && err.message) || LB("hub.m.tryAgain")})', "*"),
    r('"Couldn\'t delete: " + ((err && err.message) || "try again")', 'LB("hub.m.cantDelete", {why:(err && err.message) || LB("hub.m.tryAgain")})', "*"),
    h("hub.m.noUploads", "File uploads aren't available in this view. Only the artifact's owner can attach documents."),
    h("hub.m.pdfImg", "PDF or image, up to 20 MB each."), h("hub.m.pdfPhoto", "PDF or photo, up to 20 MB each."),
    r('"Couldn\'t load saved data" + (e && e.message ? ": " + e.message : "") + ". Refresh to try again."', 'LB("hub.m.loadFail", {why:e && e.message ? ": " + e.message : ""})', "*"),
  ]),
  // budget lines: a line still named as the default (same id, same English name) shows that name in the person's
  // language; a renamed or added line is what someone typed and stays as written. The stored name never changes.
  // Overview punch box: an item with no due date shows its status word
  reg("ovpunch-status", '|| P_ST[x.status || "todo"].l)}', "\n", [
    r('|| P_ST[x.status || "todo"].l)}', '|| LB("hub.p.st." + ({doing:1, done:1}[x.status] ? x.status : "todo")))}'),
  ]),
  reg("catnames","const catLabel = c => ", "\n", [
    r('const catLabel = c => (c.code ? c.code + " " : "") + c.name;',
      'const CAT_DEF = Object.fromEntries(DEFAULT_CATEGORIES.map(c => [c.id, c.name]));\nconst catShown = c => CAT_DEF[c.id] && CAT_DEF[c.id] === c.name ? LB("hub.m.cat." + c.id) : c.name;   /* shown word only */\nconst catLabel = c => (c.code ? c.code + " " : "") + catShown(c);'),
  ]),
  // budget rows carry the shown word beside the stored name (the CSV export keeps the stored name)
  reg("catrows-shown", "    return {id:c.id, name:c.name, code:", "\n", [
    r("return {id:c.id, name:c.name, code:", "return {id:c.id, name:c.name, shown:catShown(c), code:"),
  ]),
  reg("budrow-shown", '<span style="font-weight:500">${esc(r.name)}</span>', "\n", [
    r('<span style="font-weight:500">${esc(r.name)}</span>', '<span style="font-weight:500">${esc(r.shown)}</span>'),
  ]),
  reg("ovbud-shown", 'return lrow(r.name, (r.code ? r.code + " " : "") + r.name,', "\n", [
    r('return lrow(r.name, (r.code ? r.code + " " : "") + r.name,', 'return lrow(r.shown, (r.code ? r.code + " " : "") + r.shown,'),
  ]),
];
