// Draw package builder: the rules, as plain browser JavaScript (owner-approved design 2026-12-10). Runs after
// DRAW_CORE_JS (it uses DD) in the Project Hub page (src/hub/drawpackage.ts) and in the unit tests
// (scripts/drawdraft.test.mjs), so what is tested is what runs. Plain ES5 inside String.raw: no backticks, no dollar-brace.
//
// What it decides:
//   - which block each line of the draw belongs to, in the owner's order: Overhead, Labor, Subcontractors, Materials.
//     Overhead = Bruin / T S Landfill, England Fence, Viking Rentals, cleaning, rentals (and the sheet's Operating
//     Expenses / Equipment Rentals sections); Labor = EAS Framing (our payroll crew, billed as labor, never a sub) and
//     anything in "Framing / GC Labor"; Materials = supplier invoices (supplierGroup), Builders FirstSource (Montrose
//     Millwork is part of BFS, RULES §10), Ace, Fuel Express, and the sheet's Materials section; everything else is a
//     Subcontractor. Nicole can move any line to another block (line.block);
//   - materials grouped by supplier (tick-all per supplier, count and total), and rolled up to ONE sheet line per draw
//     ("Materials — Draw 9") like our past sheets;
//   - crew labor one sheet line per trade (hours × the project's billing rate for that trade). Billing rates are
//     per-project contract rates with NO default (owner 2026-12-10: crew PAY is $25–40/h; billing rates on real sheets
//     were Carpentry $75 / General $50 / Cleaning $50, 306 used $60). Blank = Needs input, and the labor block can't be
//     built until it is filled. The last sent draw's recorded rates are offered as a hint only. A billing rate under
//     $40 gets a soft warning ("below crew pay — check"); crew pay rates never go on a draw or a client page;
//   - the page order of the Supporting Invoices PDF: cover → (optional summary sheets) → overhead → FRAMING / GC LABOR
//     divider → LABOR SUPPORT (office only, right after overhead, always) → LABOR - EAS FRAMING divider and EAS invoices
//     → subcontractors in sheet order → MATERIALS divider → each supplier's invoices by date → loose files (where
//     Nicole puts them; default the end);
//   - the optional summary sheets, from app data only (never invented): billed-to-date / cost-to-date per section, and
//     Budget vs Actual per budget category. A missing budget is a "Needs input" line, never a guess;
//   - size limits: warn at 20 MB (Gmail refuses over 25 MB), cap about 300 pages / 150 MB of input.
export const PKG_CORE_JS = String.raw`
var DP = (function(){
  "use strict";
  var BLOCKS = ["overhead", "labor", "subs", "materials"];
  var OVERHEAD_RE = /\bbruin\b|\bt\.?\s*s\.?\s*landfill\b|england\s*fence|viking\s*rental|\bclean(ing|ers?)\b|\brentals?\b|\bporta(ble)?\s*(john|toilet|potty)|dumpster/i;
  var MATERIAL_RE = /builders?\s*first\s*source|\bbfs\b|montrose\s*mill|\bace\s*hardware\b|timberline\s*ace|fuel\s*express|rocky\s*mountain\s*building/i;
  var OVERHEAD_SECTIONS = /^(operating expenses|equipment rentals)$/i;
  // crew billing trades (the LABOR SUPPORT page of our past draws: Carpentry, General, Cleaning; framing and trim kept
  // for projects that already use them)
  var TRADES = ["carpentry", "framing", "general", "trim", "cleaning"];
  var CREW_PAY_FLOOR = 40;   // owner 2026-12-10: crew is paid $25–40/h; a billing rate under this is flagged, not blocked
  var LIMITS = {warnBytes:20 * 1048576, gmailBytes:25 * 1048576, maxPages:300, maxInputBytes:150 * 1048576};
  var LOOSE_AT = ["start", "overhead", "labor", "subs", "end"];

  function cents(v){ var n = Number(v); return isFinite(n) ? Math.round(n * 100) : 0; }
  function secName(project, id){ var s = DD.sections(project).filter(function(x){ return x.id === id; })[0]; return s ? s.name : ""; }
  // QuickBooks: a bill link to QuickBooks, or a supplier invoice imported from a QuickBooks bill, counts as "in QuickBooks";
  // notInQb (set by the evening run) as "not in QuickBooks"; anything else is "not checked" (never guessed).
  function qb(inv){
    if (!inv) return "unchecked";
    if (inv.notInQb === true) return "out";
    var src = inv.supplierSource || {};
    if (src.kind === "quickbooks" || src.billId || /intuit\.com|quickbooks/i.test(String(inv.link || ""))) return "in";
    return "unchecked";
  }
  // The supplier a materials line groups under: Montrose Millwork is Builders FirstSource (RULES §10).
  function supplier(l, inv){
    var v = String((inv && inv.supplierGroup) || "").trim() || String(l.vendor || (inv && inv.vendor) || "").trim();
    if (/montrose\s*mill|builders?\s*first\s*source|\bbfs\b/i.test(v + " " + (l.vendor || ""))) return "Builders FirstSource";
    if (/\bace\s*hardware\b|timberline\s*ace/i.test(v)) return "Ace Hardware";
    return v || "Supplier";
  }
  function autoBlock(l, inv, project){
    var who = String(l.vendor || "") + " " + String((inv && inv.supplierGroup) || "");
    var sec = secName(project, l.section);
    if (l.eas || DD.isEas(l.vendor) || (l.section && l.section === DD.laborId(project))) return "labor";
    if (OVERHEAD_RE.test(who) || OVERHEAD_SECTIONS.test(sec)) return "overhead";
    if ((inv && String(inv.supplierGroup || "").trim()) || MATERIAL_RE.test(who) || /^materials$/i.test(sec)) return "materials";
    return "subs";
  }
  function blockOf(l, inv, project){ return l.block && BLOCKS.indexOf(l.block) >= 0 ? l.block : autoBlock(l, inv, project); }

  // Rows of the draw by block, in package order. lines: the draft's bill lines (with section); invById(id) -> invoice;
  // order: {block: [invoiceId, ...]} Nicole's drag order (ids missing from it follow in the default order).
  function arrange(lines, invById, project, order){
    order = order || {};
    var secs = DD.sections(project), rank = {}; secs.forEach(function(s, k){ rank[s.id] = k; });
    var out = {}; BLOCKS.forEach(function(b){ out[b] = []; });
    (lines || []).forEach(function(l){
      var inv = invById ? invById(l.invoiceId) : null, b = blockOf(l, inv, project);
      out[b].push(Object.assign({}, l, {block:b, supplier:b === "materials" ? supplier(l, inv) : "", qb:qb(inv), hasFile:inv ? DD.hasFile(inv) : false}));
    });
    function byDefault(b){ return function(a, c){
      if (b === "subs") { var ra = rank[a.section] == null ? 999 : rank[a.section], rc = rank[c.section] == null ? 999 : rank[c.section]; if (ra !== rc) return ra - rc; }
      if (b === "materials" && a.supplier !== c.supplier) return a.supplier.localeCompare(c.supplier);
      if (b === "subs" || b === "overhead") { var v = DD.vkey(a.vendor).localeCompare(DD.vkey(c.vendor)); if (v) return v; }
      return String(a.invoiceDate || "").localeCompare(String(c.invoiceDate || "")) || String(a.invoiceId).localeCompare(String(c.invoiceId));
    }; }
    return BLOCKS.map(function(b){
      var rows = out[b].sort(byDefault(b)), o = order[b] || [];
      if (o.length) {
        var pos = {}; o.forEach(function(id, k){ pos[id] = k; });
        var base = rows.slice();
        rows = rows.slice().sort(function(a, c){
          if (b === "materials" && a.supplier !== c.supplier) return a.supplier.localeCompare(c.supplier);
          var pa = pos[a.invoiceId], pc = pos[c.invoiceId];
          if (pa != null && pc != null) return pa - pc;
          if (pa != null) return -1; if (pc != null) return 1;
          return base.indexOf(a) - base.indexOf(c);
        });
      }
      var res = {id:b, rows:rows, total:rows.reduce(function(t, r){ return t + cents(r.amount); }, 0) / 100};
      if (b === "materials") {
        var sup = [], at = {};
        rows.forEach(function(r){ if (at[r.supplier] == null) { at[r.supplier] = sup.length; sup.push({name:r.supplier, rows:[], total:0, count:0}); }
          var s = sup[at[r.supplier]]; s.rows.push(r); s.count++; s.total = Math.round((s.total * 100 + cents(r.amount))) / 100; });
        res.suppliers = sup;
      }
      return res;
    });
  }
  // The rows of the "Left off" list and lines not on the draft, sorted into blocks the same way (for the checklist).
  function warnings(row){
    var w = [];
    if (!row.hasFile) w.push("noFile");
    if (row.qb === "out") w.push("notInQb"); else if (row.qb === "unchecked") w.push("qbUnchecked");
    if (row.flag === "earlier") w.push("earlier");
    return w;
  }

  // ---- the draw sheet: materials ONE line per draw, crew one line per trade ----
  function materialsLabel(d){ return String((d && d.materialsLabel) || "").trim() || "Materials — " + DD.drawLabel(d || {}); }
  // lines -> {lines: the lines that stay one per invoice, roll: {label, amount, section, ids}|null}
  function rollMaterials(lines, invById, project, d){
    var keep = [], ids = [], sum = 0;
    (lines || []).forEach(function(l){
      var inv = invById ? invById(l.invoiceId) : null;
      if (blockOf(l, inv, project) === "materials") { ids.push(l.invoiceId); sum += cents(l.amount); } else keep.push(l);
    });
    var mat = DD.sections(project).filter(function(s){ return /^materials$/i.test(s.name); })[0];
    return {lines:keep, roll:ids.length ? {id:"materials-roll", label:materialsLabel(d), amount:sum / 100, section:mat ? mat.id : "", ids:ids} : null};
  }
  // crew people (hours, trade, rate, amount) -> one line per trade
  function tradeLines(people){
    var by = {}, order = [];
    (people || []).forEach(function(p){
      if (p.total) { order.push("_t"); by._t = {trade:"", total:true, name:p.name, amount:p.amount}; return; }
      var t = p.trade || ""; if (!t || p.amount === null || p.amount === undefined) return;
      if (!by[t]) { by[t] = {trade:t, minutes:0, rate:p.rate, amount:0, people:0}; order.push(t); }
      by[t].minutes += Number(p.minutes) || 0; by[t].amount += cents(p.amount); by[t].people++;
    });
    return order.map(function(t){
      var x = by[t]; if (x.total) return {name:x.name, amount:x.amount, total:true};
      var hours = Math.round(x.minutes / 60 * 100) / 100, name = tradeName(t) + " Labor";
      return {trade:t, name:name, hours:hours, rate:x.rate, people:x.people, amount:x.amount / 100,
        label:name + " — " + hours.toFixed(2) + " h × $" + Number(x.rate).toFixed(2) + "/h"};
    }).sort(function(a, b){ return TRADES.indexOf(a.trade) - TRADES.indexOf(b.trade); });
  }
  function tradeName(t){ return {carpentry:"Carpentry", framing:"Framing", general:"General", trim:"Trim", cleaning:"Cleaning"}[t] || String(t || ""); }

  // ---- crew billing rates (per project, no default) ----
  function num(v){ return v !== null && v !== undefined && v !== "" && isFinite(Number(v)) ? Number(v) : null; }
  function rates(project){ var r = ((project && project.drawSettings) || {}).laborRates || {}, out = {}; TRADES.forEach(function(t){ out[t] = num(r[t]); }); return out; }
  // the rates the last SENT draw recorded (laborRatesUsed, written when its package was built or it was marked ready)
  function lastRates(draws){ var d = DD.lastSent(draws || []); var r = d && d.laborRatesUsed; if (!r || typeof r !== "object") return null;
    var out = {}, any = false; TRADES.forEach(function(t){ var v = num(r[t]); if (v !== null) { out[t] = v; any = true; } }); return any ? {draw:DD.drawLabel(d), rates:out} : null; }
  function lowRates(r){ return TRADES.filter(function(t){ return r[t] !== null && r[t] !== undefined && r[t] < CREW_PAY_FLOOR; }); }
  // what blocks the labor block: people with no trade, trades in use with no rate
  function laborNeeds(people, r){
    var n = [], seen = {};
    (people || []).forEach(function(p){
      if (p.total) return;
      if (!p.trade) n.push({k:"pq.trade", v:{name:p.name}});
      else if ((r[p.trade] === null || r[p.trade] === undefined) && !seen[p.trade]) { seen[p.trade] = 1; n.push({k:"pq.rate", v:{trade:tradeName(p.trade)}}); }
    });
    return n;
  }

  // ---- summary sheets (numbers only from app data) ----
  function sentDraws(draws, draftId){ return (draws || []).filter(function(d){ return DD.sent(d) && d.id !== draftId; }); }
  function sectionOfInv(i, project){
    if (DD.isEas(i.vendor)) return DD.laborId(project);
    var secs = DD.sections(project);
    for (var k = 0; k < secs.length; k++) if (secs[k].id === i.category) return secs[k].id;
    return "";
  }
  // Billed to date per section: budget (the project's budget category of that section), billed on earlier SENT draws
  // (bills linked to them, plus the lines and crew totals of earlier app drafts that went out), this draw, to date, %.
  // cur: {lines, extra, crewTotal} of this draw (hard costs, before the fee).
  function billedToDate(o){
    var project = o.project || {}, secs = DD.sections(project), byId = {}, rows = {}, order = [];
    var cats = {}; (project.categories || []).forEach(function(c){ cats[c.id] = c; });
    secs.forEach(function(s){ rows[s.id] = {id:s.id, name:s.name, budget:cats[s.id] && Number(cats[s.id].budget) > 0 ? Number(cats[s.id].budget) : null, prev:0, now:0}; order.push(s.id); });
    rows[""] = {id:"", name:"Not in a section", budget:null, prev:0, now:0}; order.push("");
    var sent = sentDraws(o.draws, o.draftId); sent.forEach(function(d){ byId[d.id] = d; });
    function add(sec, field, amt){ var r = rows[sec] || rows[""]; r[field] += cents(amt); }
    (o.invoices || []).forEach(function(i){ if (i.drawId && byId[i.drawId]) add(sectionOfInv(i, project), "prev", i.amount); });
    sent.forEach(function(d){ if (!d.prepared) return; (d.extra || []).forEach(function(x){ add(x.section || "", "prev", x.amount); }); if (num(d.laborTotal)) add(DD.laborId(project), "prev", d.laborTotal); });
    var cur = o.current || {};
    (cur.lines || []).forEach(function(l){ add(l.section || "", "now", l.amount); });
    (cur.extra || []).forEach(function(x){ add(x.section || "", "now", x.amount); });
    if (num(cur.crewTotal)) add(DD.laborId(project), "now", cur.crewTotal);
    var out = [], tot = {budget:0, prev:0, now:0, toDate:0}, needs = [];
    order.forEach(function(id){
      var r = rows[id]; if (r.budget === null && !r.prev && !r.now) return;
      var toDate = r.prev + r.now, b = r.budget === null ? null : Math.round(r.budget * 100);
      if (b === null && toDate) needs.push({k:"pq.budget", v:{section:r.name}});
      out.push({id:id, name:r.name, budget:b === null ? null : b / 100, prev:r.prev / 100, now:r.now / 100, toDate:toDate / 100, pct:b ? Math.round(toDate / b * 1000) / 10 : null});
      if (b !== null) tot.budget += b; tot.prev += r.prev; tot.now += r.now; tot.toDate += toDate;
    });
    var requested = sent.reduce(function(t, d){ return t + cents(d.requestedAmount); }, 0);
    return {rows:out, total:{budget:tot.budget / 100, prev:tot.prev / 100, now:tot.now / 100, toDate:tot.toDate / 100, pct:tot.budget ? Math.round(tot.toDate / tot.budget * 1000) / 10 : null},
      sentDraws:sent.length, requestedSent:requested / 100, needs:needs};
  }
  // Budget vs Actual per budget line (the Budget tab's numbers): budget, committed (accepted proposals on the line, added
  // up), invoiced (actual cost), paid, remaining, %. Remaining = budget - the larger of committed and invoiced (owner
  // 2026-12-11; the same rule as the Budget tab's budgetlink-core rollup). Without o.estimates committed is 0.
  function budgetVsActual(o){
    var project = o.project || {}, cats = project.categories || [], inv = o.invoices || [], out = [], needs = [];
    var acc = (o.estimates || []).filter(function(e){ return e && e.status === "accepted"; });
    if (!cats.length) needs.push({k:"pq.cats"});
    function sumOf(list, k){ return list.reduce(function(t, i){ return t + cents(i[k]); }, 0); }
    cats.forEach(function(c){
      var list = inv.filter(function(i){ return i.category === c.id; }), b = Number(c.budget) > 0 ? cents(c.budget) : null;
      var a = sumOf(list, "amount"), p = sumOf(list, "paidAmount"), cm = sumOf(acc.filter(function(e){ return e.category === c.id; }), "amount");
      if (b === null && a) needs.push({k:"pq.budget", v:{section:c.name}});
      out.push({id:c.id, name:c.name, budget:b === null ? null : b / 100, committed:cm / 100, actual:a / 100, paid:p / 100, remaining:b === null ? null : (b - Math.max(cm, a)) / 100, pct:b ? Math.round(a / b * 1000) / 10 : null});
    });
    var orphan = inv.filter(function(i){ return !cats.some(function(c){ return c.id === i.category; }); });
    if (orphan.length) { var oa = sumOf(orphan, "amount"); out.push({id:"", name:"Not on a line yet", budget:null, committed:0, actual:oa / 100, paid:sumOf(orphan, "paidAmount") / 100, remaining:null, pct:null}); if (oa) needs.push({k:"pq.uncat", v:{n:orphan.length}}); }
    var tb = out.reduce(function(t, r){ return t + (r.budget === null ? 0 : cents(r.budget)); }, 0), ta = out.reduce(function(t, r){ return t + cents(r.actual); }, 0);
    var tu = out.reduce(function(t, r){ return t + Math.max(cents(r.committed), cents(r.actual)); }, 0);
    return {rows:out, total:{budget:tb / 100, committed:out.reduce(function(t, r){ return t + cents(r.committed); }, 0) / 100, actual:ta / 100, paid:out.reduce(function(t, r){ return t + cents(r.paid); }, 0) / 100, remaining:(tb - tu) / 100, pct:tb ? Math.round(ta / tb * 1000) / 10 : null}, needs:needs};
  }

  // ---- the Supporting Invoices page order ----
  // o: {blocks (arrange()), office, crew (crew lines to print), summary, bva, loose:[{id,name,at}], split}
  // -> [{k:"cover"|"summary"|"bva"|"divider"|"laborSupport"|"bill"|"loose", ...part}]  part 2 = the materials PDF when split
  function pagePlan(o){
    var out = [], blocks = {}; (o.blocks || []).forEach(function(b){ blocks[b.id] = b; });
    var loose = {}; LOOSE_AT.forEach(function(a){ loose[a] = []; });
    (o.loose || []).forEach(function(f){ (loose[LOOSE_AT.indexOf(f.at) >= 0 ? f.at : "end"] || loose.end).push({k:"loose", id:f.id, name:f.name || "", part:1}); });
    function bills(rows, part){ (rows || []).forEach(function(r){ out.push({k:"bill", invoiceId:r.invoiceId, block:r.block, supplier:r.supplier || "", eas:!!(r.eas || DD.isEas(r.vendor)), part:part}); }); }
    out.push({k:"cover", part:1});
    if (o.summary) out.push({k:"summary", part:1});
    if (o.bva) out.push({k:"bva", part:1});
    out.push.apply(out, loose.start);
    bills(blocks.overhead && blocks.overhead.rows, 1);
    out.push.apply(out, loose.overhead);
    var lab = (blocks.labor && blocks.labor.rows) || [], eas = lab.filter(function(r){ return r.eas || DD.isEas(r.vendor); }), other = lab.filter(function(r){ return !(r.eas || DD.isEas(r.vendor)); });
    var support = !!(o.office && o.crew);
    if (lab.length || support) out.push({k:"divider", t:"FRAMING / GC LABOR", part:1});
    if (support) out.push({k:"laborSupport", part:1});
    if (eas.length) { out.push({k:"divider", t:"LABOR - EAS FRAMING", part:1}); bills(eas, 1); }
    bills(other, 1);
    out.push.apply(out, loose.labor);
    bills(blocks.subs && blocks.subs.rows, 1);
    out.push.apply(out, loose.subs);
    var mat = (blocks.materials && blocks.materials.rows) || [], mp = o.split ? 2 : 1;
    if (mat.length) { if (o.split) out.push({k:"cover", part:2, materials:true}); out.push({k:"divider", t:"MATERIALS", part:mp}); bills(mat, mp); }
    out.push.apply(out, loose.end);
    return out;
  }
  function needsLabor(o){ return laborNeeds(o.people, o.rates || {}); }

  // ---- words (panel only; en + es). The PDFs stay in English: they go to the client. ----
  var WORDS = {
    en:{
      "b.overhead":"Overhead", "b.labor":"Labor", "b.subs":"Subcontractors", "b.materials":"Materials",
      "pk.block":"Block", "pk.drag":"Drag to reorder", "pk.up":"Move up", "pk.down":"Move down", "pk.open":"Open ↗",
      "pk.noFile":"No file", "pk.notInQb":"Not in QuickBooks", "pk.qbUnchecked":"QuickBooks not checked", "pk.earlier":"Earlier",
      "pk.supAll":"All {name} invoices", "pk.count":"{n} · {amt}", "pk.empty":"Nothing in this block.",
      "pk.title":"Draw package: the PDFs you send", "pk.intro":"Builds the draw sheet PDF and the Supporting Invoices PDF in this browser, in the order of our past draws, and keeps them on this draft. Nothing is sent.",
      "pk.matLabel":"Materials line on the sheet (one line for all materials)", "pk.docs":"Supporting documents (each optional)",
      "pk.sum":"Billed to date / cost to date summary", "pk.bva":"Budget vs Actual sheet",
      "pk.loose":"Loose supporting files (card receipts, cost trackers): PDF or picture", "pk.addLoose":"Add files", "pk.where":"Where",
      "pk.at.start":"After the cover", "pk.at.overhead":"After overhead", "pk.at.labor":"After labor", "pk.at.subs":"After subcontractors", "pk.at.end":"At the end",
      "pk.out":"Output", "pk.two":"Draw sheet PDF + Supporting Invoices PDF (as sent today)", "pk.comb":"Also one combined PDF", "pk.split":"Split materials into a second PDF",
      "pk.build":"Build PDFs", "pk.rebuild":"Build again (replaces the saved PDFs)", "pk.adding":"Adding {k} of {n}…", "pk.saving":"Saving {name}…",
      "pk.files":"Saved on this draft", "pk.built":"built {when} by {who}", "pk.pages":"{n} pages", "pk.officeOnly":"office only",
      "pk.k.sheet":"Draw sheet", "pk.k.package":"Supporting Invoices", "pk.k.combined":"Combined (sheet + supporting invoices)", "pk.k.materials":"Supporting Invoices — Materials",
      "pk.bigWarn":"{name} is {mb} MB. Gmail refuses attachments over 25 MB: tick “Split materials into a second PDF” and build again.",
      "pk.encrypted":"{name}: password-protected PDF, not added (a page in the PDF names it).", "pk.broken":"{name}: couldn't be read, not added (a page in the PDF names it).",
      "pk.capPages":"Stopped at {n} pages; the rest are listed on the last page. Split materials or leave some files off.",
      "pk.capInput":"The invoice files add up to {mb} MB (the most is 150 MB). Split materials into a second PDF or leave some files off.",
      "pk.desktop":"Big package ({n} files): building on a computer is recommended.", "pk.needs":"Fill in first",
      "pk.onlyOffice":"Only owner, admin or office can build the draw package.", "pk.officeFiles":"The supporting-invoices PDF has crew hours (LABOR SUPPORT): only owner, admin and office can open it.",
      "pk.done":"PDFs saved on the draft. Nothing was sent.", "pk.fail":"Couldn't build the PDFs: {msg}", "pk.looseBad":"{name}: only PDFs and pictures can go in the package.",
      "pk.rates":"Billing rates for this project (per hour)", "pk.ratesHint":"Last sent draw ({draw}) billed: {list}", "pk.ratesUse":"Use these",
      "pk.ratesFlag":"No rate is filled in for you. Our past sheets billed Carpentry $75, General $50 and Cleaning $50 an hour (306 N Willow: $60): enter this project's contract rates.",
      "pk.rateLow":"{trade} {rate}/h is below crew pay ($40/h) — check",
      "pk.create":"Create draw", "pk.openDraft":"Open draw draft", "pk.createOffice":"Only owner, admin or office can create a draw.",
      "pk.removedN":"Removed {n} invoice(s) from the draft. The bills are unchanged.", "pk.addedN":"Added {n} invoice(s) to the draft.",
      "pq.trade":"Trade for {name} (sets the billing rate)", "pq.rate":"Billing rate for {trade}: the labor block can't be built until it is filled",
      "pq.budget":"Budget for {section} (the summary shows Needs input)", "pq.cats":"Budget categories for this project (Budget vs Actual shows Needs input)",
      "pq.uncat":"{n} bill(s) have no budget category"
    },
    es:{
      "b.overhead":"Gastos generales", "b.labor":"Mano de obra", "b.subs":"Subcontratistas", "b.materials":"Materiales",
      "pk.block":"Bloque", "pk.drag":"Arrastre para reordenar", "pk.up":"Subir", "pk.down":"Bajar", "pk.open":"Abrir ↗",
      "pk.noFile":"Sin archivo", "pk.notInQb":"No está en QuickBooks", "pk.qbUnchecked":"QuickBooks sin revisar", "pk.earlier":"Anterior",
      "pk.supAll":"Todas las facturas de {name}", "pk.count":"{n} · {amt}", "pk.empty":"No hay nada en este bloque.",
      "pk.title":"Paquete del cobro: los PDF que envía", "pk.intro":"Hace en este navegador el PDF de la hoja del cobro y el PDF de facturas de respaldo, en el orden de nuestros cobros anteriores, y los guarda en este borrador. No se envía nada.",
      "pk.matLabel":"Línea de materiales en la hoja (una línea para todos los materiales)", "pk.docs":"Documentos de respaldo (cada uno opcional)",
      "pk.sum":"Resumen de lo cobrado / costo a la fecha", "pk.bva":"Hoja de presupuesto contra real",
      "pk.loose":"Archivos sueltos de respaldo (recibos de tarjeta, controles de costo): PDF o imagen", "pk.addLoose":"Agregar archivos", "pk.where":"Dónde",
      "pk.at.start":"Después de la portada", "pk.at.overhead":"Después de gastos generales", "pk.at.labor":"Después de mano de obra", "pk.at.subs":"Después de subcontratistas", "pk.at.end":"Al final",
      "pk.out":"Resultado", "pk.two":"PDF de la hoja + PDF de facturas de respaldo (como se envía hoy)", "pk.comb":"También un solo PDF combinado", "pk.split":"Separar los materiales en un segundo PDF",
      "pk.build":"Hacer los PDF", "pk.rebuild":"Hacerlos de nuevo (reemplaza los PDF guardados)", "pk.adding":"Agregando {k} de {n}…", "pk.saving":"Guardando {name}…",
      "pk.files":"Guardado en este borrador", "pk.built":"hecho {when} por {who}", "pk.pages":"{n} páginas", "pk.officeOnly":"solo oficina",
      "pk.k.sheet":"Hoja del cobro", "pk.k.package":"Facturas de respaldo", "pk.k.combined":"Combinado (hoja + facturas de respaldo)", "pk.k.materials":"Facturas de respaldo — Materiales",
      "pk.bigWarn":"{name} pesa {mb} MB. Gmail rechaza adjuntos de más de 25 MB: marque “Separar los materiales en un segundo PDF” y hágalo de nuevo.",
      "pk.encrypted":"{name}: PDF con contraseña, no se agregó (una página del PDF lo nombra).", "pk.broken":"{name}: no se pudo leer, no se agregó (una página del PDF lo nombra).",
      "pk.capPages":"Se detuvo en {n} páginas; el resto aparece en la última página. Separe los materiales o deje fuera algunos archivos.",
      "pk.capInput":"Los archivos de facturas suman {mb} MB (el máximo es 150 MB). Separe los materiales en un segundo PDF o deje fuera algunos archivos.",
      "pk.desktop":"Paquete grande ({n} archivos): se recomienda hacerlo en una computadora.", "pk.needs":"Complete primero",
      "pk.onlyOffice":"Solo el dueño, administración u oficina pueden hacer el paquete del cobro.", "pk.officeFiles":"El PDF de facturas de respaldo tiene horas de la cuadrilla (LABOR SUPPORT): solo el dueño, administración y oficina pueden abrirlo.",
      "pk.done":"PDF guardados en el borrador. No se envió nada.", "pk.fail":"No se pudieron hacer los PDF: {msg}", "pk.looseBad":"{name}: solo PDF e imágenes pueden ir en el paquete.",
      "pk.rates":"Tarifas de cobro de este proyecto (por hora)", "pk.ratesHint":"El último cobro enviado ({draw}) cobró: {list}", "pk.ratesUse":"Usar estas",
      "pk.ratesFlag":"No se llena ninguna tarifa por usted. Nuestras hojas anteriores cobraron Carpintería $75, General $50 y Limpieza $50 por hora (306 N Willow: $60): escriba las tarifas del contrato de este proyecto.",
      "pk.rateLow":"{trade} {rate}/h está por debajo del pago a la cuadrilla ($40/h) — revise",
      "pk.create":"Crear cobro", "pk.openDraft":"Abrir borrador del cobro", "pk.createOffice":"Solo el dueño, administración u oficina pueden crear un cobro.",
      "pk.removedN":"Se quitaron {n} factura(s) del borrador. Las facturas no cambian.", "pk.addedN":"Se agregaron {n} factura(s) al borrador.",
      "pq.trade":"Oficio de {name} (define la tarifa de cobro)", "pq.rate":"Tarifa de cobro de {trade}: la mano de obra no se puede hacer hasta llenarla",
      "pq.budget":"Presupuesto de {section} (el resumen muestra Falta información)", "pq.cats":"Categorías de presupuesto de este proyecto (presupuesto contra real muestra Falta información)",
      "pq.uncat":"{n} factura(s) sin categoría de presupuesto"
    }
  };
  function T(lang, k, v){
    var w = (WORDS[lang] && WORDS[lang][k] != null) ? WORDS[lang][k] : (WORDS.en[k] != null ? WORDS.en[k] : k);
    return v ? String(w).replace(/\{(\w+)\}/g, function(m, x){ return v[x] != null ? String(v[x]) : m; }) : w;
  }
  function say(lang, c){ return c ? T(lang, c.k, c.v) : ""; }

  return {WORDS:WORDS, T:T, say:say, BLOCKS:BLOCKS, TRADES:TRADES, CREW_PAY_FLOOR:CREW_PAY_FLOOR, LIMITS:LIMITS, LOOSE_AT:LOOSE_AT, qb:qb, supplier:supplier, blockOf:blockOf, autoBlock:autoBlock,
    arrange:arrange, warnings:warnings, materialsLabel:materialsLabel, rollMaterials:rollMaterials, tradeLines:tradeLines, tradeName:tradeName,
    rates:rates, lastRates:lastRates, lowRates:lowRates, laborNeeds:laborNeeds, needsLabor:needsLabor, billedToDate:billedToDate, budgetVsActual:budgetVsActual, pagePlan:pagePlan};
})();
`;
