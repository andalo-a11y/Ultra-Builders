// "Prepare next draw" — the rules, as plain browser JavaScript (owner request 2026-12-09).
// The same text runs in the Project Hub page (src/hub/drawdraft.ts) and in the unit tests
// (scripts/drawdraft.test.mjs), so what is tested is exactly what runs. Plain ES5-style code inside a
// string: no backticks and no "${" in it.
//
// What it decides, for one project:
//   - the last draw that went OUT (status submitted or funded; drafts never count) and its cutoff date
//     (the date it was sent; if that is blank, the latest invoice date on it);
//   - which bills go on the next draw: every bill not on any draw, dated after the cutoff ("new"), plus
//     earlier bills that never made it onto a draw ("earlier", flagged so Nicole looks at them);
//   - which bills are left off and why: payroll crew (EAS Framing) and statement vendors, our own company,
//     owner-direct, on hold, personal, already billed, retainage, a possible duplicate of a bill already on a
//     sent draw, listed twice, or already on another draft;
//   - how to group and order them like our "Master Invoicing" sheet (sections in the project's order, or the
//     standard section list from the sheets when the project has none), and the totals.
// It never invents a number: the fee %, retainer credit, labor/PM/insurance/material lines, client block and
// payment terms are entered by Nicole; anything missing is listed as "Needs input".
export const DRAW_CORE_JS = `
var DD = (function(){
  "use strict";
  // Sections of our draw sheet, in order (306 N Willow Draw 25 and 225 N Willow Draw 23 cover sheets, Nov-Dec 2026).
  var STANDARD_SECTIONS = ["Operating Expenses","Plans, Permits, Fees, Testing & Inspections","Demolition, Site Preparation, Earthwork & Utilities",
    "Foundation, Flatwork, Waterproofing & Paving","Timber & Framing","GC Labor","Roofing, Waterproofing & Snow Regulation","Stone Work/Masonry",
    "Steelwork","Insulation","Cabinetry, Vanities & Hardware","Tile","Flooring, Stairs & Woodwork","Countertops & Backsplash",
    "Exterior Doors, Windows & Hardware","Exterior Siding, Soffit & Facia","Interior Doors & Hardware","Interior Trim","Fireplaces","Glass",
    "Appliances","Mechanical HVAC","Plumbing & Heating","Electrical","Low Voltage Wiring/Automated Systems","Fire Suppression",
    "Interior Finishes, Paint, Stain & Final Clean","Equipment Rentals","Landscaping & Amenities","Materials","Change Orders"];
  var TO_PLACE = "To place (pick a section)";
  // Never a bill on a draw (RULES 3.6): EAS Framing is our payroll crew; Builders FirstSource and Ace Hardware are billed by monthly statement.
  var LEFT_OFF = [
    {re:/\\beas(\\s+framing)?\\b/i, why:"EAS Framing is our payroll crew, not a sub bill"},
    {re:/builders?\\s*first\\s*source|\\bbfs\\b/i, why:"Builders FirstSource is billed by monthly statement"},
    {re:/\\bace\\s*hardware\\b/i, why:"Ace Hardware is billed by monthly statement"}
  ];
  var ALIAS = [[/chavez\\s+(masonry|excavation)/i, "chavez"], [/^high\\s+mesa\\b/i, "high mesa"]];
  function vkey(v){
    var s = String(v == null ? "" : v);
    for (var i = 0; i < ALIAS.length; i++) if (ALIAS[i][0].test(s)) return ALIAS[i][1];
    return s.toLowerCase().replace(/[.,'\\u2019]/g, "").replace(/\\b(inc|llc|co|corp|ltd|company)\\b/g, "").replace(/\\s+/g, " ").trim();
  }
  // Whole invoice number: "INV #0123" = "123"; numbers that only start the same are different invoices.
  function ref(r){
    return String(r == null ? "" : r).toLowerCase().trim().replace(/^(invoice|inv|bill|no|number|ref)\\b[\\s.:#-]*/, "").replace(/^#+/, "").replace(/[^a-z0-9]/g, "").replace(/^0+(?=\\d)/, "");
  }
  function cents(v){ var n = Number(v); return isFinite(n) ? Math.round(n * 100) : 0; }
  function leftOff(vendor){ for (var i = 0; i < LEFT_OFF.length; i++) if (LEFT_OFF[i].re.test(vendor || "")) return LEFT_OFF[i].why; return ""; }
  function isOwn(vendor, company){
    var v = vkey(vendor), c = vkey(company || "");
    return !!v && (!!c && (v === c || v.indexOf(c) === 0)) ;
  }
  function sent(d){ return !!d && (d.status === "submitted" || d.status === "funded"); }
  function drawLabel(d){ var n = String(d && d.number != null ? d.number : "").trim(); return /^\\d/.test(n) ? "Draw " + n : (n || "Draw"); }
  function numOf(d){ var m = /(\\d+)/.exec(String(d.number == null ? "" : d.number)); return m ? +m[1] : 0; }
  // The last draw that went out: latest date sent, then the highest number.
  function lastSent(draws){
    var best = null;
    (draws || []).forEach(function(d){
      if (!sent(d)) return;
      if (!best) { best = d; return; }
      var a = d.requestedDate || "", b = best.requestedDate || "";
      if (a > b || (a === b && numOf(d) > numOf(best))) best = d;
    });
    return best;
  }
  function cutoffOf(d, invoices){
    if (!d) return "";
    if (d.requestedDate) return d.requestedDate;
    var on = (invoices || []).filter(function(i){ return i.drawId === d.id; }).map(function(i){ return i.invoiceDate || ""; }).sort();
    return on.length ? on[on.length - 1] : "";
  }
  var WORDS = ["Zero","One","Two","Three","Four","Five","Six","Seven","Eight","Nine","Ten","Eleven","Twelve","Thirteen","Fourteen","Fifteen","Sixteen","Seventeen","Eighteen","Nineteen","Twenty"];
  function word(n){ if (n <= 20) return WORDS[n]; var t = ["","","Twenty","Thirty","Forty","Fifty"][Math.floor(n / 10)]; return t ? t + (n % 10 ? "-" + WORDS[n % 10] : "") : String(n); }
  function wordNum(s){
    s = String(s).replace(/-/g, " ").trim().toLowerCase();
    var tens = {twenty:20, thirty:30, forty:40, fifty:50}, parts = s.split(/\\s+/), v = 0;
    for (var i = 0; i < parts.length; i++) {
      if (tens[parts[i]]) v += tens[parts[i]];
      else { var k = WORDS.map(function(w){ return w.toLowerCase(); }).indexOf(parts[i]); if (k < 0) return 0; v += k; }
    }
    return v;
  }
  // The next draw's number: one after the last one sent, written the way the series is written.
  function nextNumber(draws){
    var nums = (draws || []).map(function(d){ return String(d.number == null ? "" : d.number).trim(); });
    var plain = nums.filter(function(n){ return /^\\d+(\\s*r\\d+)?$/i.test(n); }).map(function(n){ return parseInt(n, 10); });
    var last = lastSent(draws);
    var lastNo = last ? String(last.number == null ? "" : last.number).trim() : "";
    if (!last || /^\\d+(\\s*r\\d+)?$/i.test(lastNo)) return (plain.length ? Math.max.apply(null, plain) : 0) + 1;
    var m = /^(.*\\bdraw\\s+)([a-z-]+(?:\\s+[a-z-]+)?|\\d+)\\b/i.exec(lastNo);
    if (m) {
      var cur = /^\\d+$/.test(m[2]) ? +m[2] : wordNum(m[2]);
      if (cur > 0) return m[1] + (/^\\d+$/.test(m[2]) ? String(cur + 1) : word(cur + 1));
    }
    return (plain.length ? Math.max.apply(null, plain) : 0) + 1;
  }
  function sections(project){
    var c = (project && project.categories) || [];
    return c.length ? c.map(function(x){ return {id:x.id, name:x.name}; }) : STANDARD_SECTIONS.map(function(n){ return {id:"std:" + n, name:n}; });
  }
  function sectionOf(inv, project, learned){
    var secs = sections(project);
    if (inv.category) for (var i = 0; i < secs.length; i++) if (secs[i].id === inv.category) return secs[i].id;
    var k = vkey(inv.vendor);
    if (learned && learned[k]) for (var j = 0; j < secs.length; j++) if (secs[j].id === learned[k]) return secs[j].id;
    return "";
  }
  // Sections Nicole picked for each vendor on earlier app-prepared draws of this project (her choices, nothing guessed).
  function learn(draws){
    var out = {};
    (draws || []).slice().sort(function(a, b){ return String(a.updatedAt || "").localeCompare(String(b.updatedAt || "")); }).forEach(function(d){
      (d.lines || []).forEach(function(l){ if (l.section) out[vkey(l.vendor)] = l.section; });
    });
    return out;
  }
  function hasFile(i){ return (i.attachments || []).some(function(a){ return a && a.url && a.kind !== "payment" && a.kind !== "waiver"; }); }
  function line(i, flag, cutoff, project, learned, lastLbl){
    var notes = [];
    if (flag === "earlier") notes.push(i.invoiceDate ? "Dated " + i.invoiceDate + ", before " + lastLbl + " went out" + (cutoff ? " (" + cutoff + ")" : "") + ", and not on any draw: check it wasn't billed another way" : "No invoice date: check which draw it belongs to");
    if (!hasFile(i)) notes.push("No invoice file in the Hub: the backup will be missing it");
    if (!(cents(i.amount) > 0)) notes.push("No amount");
    if (/\\b(bid|proposal|quote|quotation|estimate)\\b/i.test(String(i.invoiceNo || ""))) notes.push("The number looks like a quote/bid: make sure it is an invoice");
    return {invoiceId:i.id, vendor:i.vendor || "", invoiceNo:i.invoiceNo || "", invoiceDate:i.invoiceDate || "", amount:cents(i.amount) / 100,
      section:sectionOf(i, project, learned), flag:flag, note:notes.join(" · ")};
  }
  // The whole plan for one project. draftId = the app draft being refreshed (its own lines count as "on it", not "on another draw").
  function plan(o){
    var draws = o.draws || [], invoices = o.invoices || [], project = o.project || {}, draftId = o.draftId || "";
    var byId = {}; draws.forEach(function(d){ byId[d.id] = d; });
    var last = lastSent(draws), cutoff = cutoffOf(last, invoices), lastLbl = last ? drawLabel(last) : "the last draw";
    var learned = learn(draws.filter(function(d){ return d.prepared; }));
    var billed = invoices.filter(function(i){ return i.drawId && byId[i.drawId] && sent(byId[i.drawId]); });
    var lines = [], skipped = [], seen = [];
    var sorted = invoices.slice().sort(function(a, b){ return String(a.invoiceDate || "").localeCompare(String(b.invoiceDate || "")) || String(a.id).localeCompare(String(b.id)); });
    sorted.forEach(function(i){
      var d = i.drawId && byId[i.drawId];
      if (d && d.id !== draftId) {
        if (!sent(d)) skipped.push({invoiceId:i.id, vendor:i.vendor, invoiceNo:i.invoiceNo, invoiceDate:i.invoiceDate, amount:cents(i.amount) / 100, reason:"Already on draft " + drawLabel(d)});
        return;   // on a sent draw: billed
      }
      var why = "", lo = leftOff(i.vendor), bs = i.billStatus || "", txt = String(i.notes || "") + " " + String(i.description || "");
      if (lo) why = lo;
      else if (isOwn(i.vendor, o.company)) why = "Our own company's invoice (labor/PM go in as lines you enter)";
      else if (/owner[- ]direct/i.test(txt)) why = "Owner-direct: the owner pays this vendor";
      else if (i.retainage) why = "Retainage: add it when it is released";
      else if (bs === "hold") why = "On hold (billing status Holding)";
      else if (bs === "personal") why = "Personal (billing status)";
      else if (bs === "othersub") why = "Paid by another sub (billing status)";
      else if (bs === "paid" || bs === "open") why = "Billing status says it was already billed to the client";
      if (!why) {
        var dup = billed.filter(function(b){ return vkey(b.vendor) === vkey(i.vendor) && ((ref(b.invoiceNo) && ref(b.invoiceNo) === ref(i.invoiceNo)) ||
          (cents(b.amount) === cents(i.amount) && (b.invoiceDate || "") === (i.invoiceDate || ""))); })[0];
        if (dup) why = "Possible duplicate of " + (dup.vendor || "") + (dup.invoiceNo ? " #" + dup.invoiceNo : "") + " already on " + drawLabel(byId[dup.drawId]);
      }
      if (!why) {
        var twice = seen.filter(function(s){ return vkey(s.vendor) === vkey(i.vendor) && ((ref(s.invoiceNo) && ref(s.invoiceNo) === ref(i.invoiceNo)) ||
          (!ref(s.invoiceNo) && !ref(i.invoiceNo) && cents(s.amount) === cents(i.amount) && (s.invoiceDate || "") === (i.invoiceDate || ""))); })[0];
        if (twice) why = "Listed twice in the Hub (same vendor and number as another bill)";
      }
      if (why) { skipped.push({invoiceId:i.id, vendor:i.vendor, invoiceNo:i.invoiceNo, invoiceDate:i.invoiceDate, amount:cents(i.amount) / 100, reason:why}); return; }
      seen.push(i);
      var flag = cutoff && (i.invoiceDate || "") > cutoff ? "new" : (last ? "earlier" : "new");
      lines.push(line(i, flag, cutoff, project, learned, lastLbl));
    });
    var warn = [];
    if (!last) warn.push("No draw has been sent for this project yet, so every bill not on a draw is included.");
    draws.forEach(function(d){ if (!sent(d) && d.id !== draftId && !d.prepared) warn.push(drawLabel(d) + " is a draft someone started by hand; its bills are left off this one."); });
    return {last:last ? {id:last.id, number:last.number, label:lastLbl, sentDate:last.requestedDate || ""} : null, cutoff:cutoff, lines:lines, skipped:skipped, warnings:warn, number:nextNumber(draws)};
  }
  // Sheet order: sections in order, To place last-but-materials; inside a section by vendor, then date.
  function group(lines, extra, project){
    var secs = sections(project), order = {}, names = {};
    secs.forEach(function(s, k){ order[s.id] = k; names[s.id] = s.name; });
    var mat = secs.filter(function(s){ return /^materials$/i.test(s.name); })[0];
    var buckets = {};
    function add(id, item){ var key = id && order[id] != null ? id : ""; (buckets[key] = buckets[key] || []).push(item); }
    (lines || []).forEach(function(l){ add(l.section, {kind:"bill", line:l}); });
    (extra || []).forEach(function(x){ add(x.section, {kind:"extra", line:x}); });
    var keys = Object.keys(buckets).sort(function(a, b){
      function rank(k){ if (k === "") return secs.length - 0.5; if (mat && k === mat.id) return secs.length + 1; return order[k]; }
      return rank(a) - rank(b);
    });
    return keys.map(function(k){
      var items = buckets[k].sort(function(a, b){
        if (a.kind !== b.kind) return a.kind === "bill" ? -1 : 1;
        return a.kind === "bill" ? (vkey(a.line.vendor).localeCompare(vkey(b.line.vendor)) || String(a.line.invoiceDate).localeCompare(String(b.line.invoiceDate))) : 0;
      });
      return {id:k, name:k ? names[k] : TO_PLACE, materials:!!(mat && k === mat.id), items:items};
    });
  }
  function totals(lines, extra, feePct, retainer){
    var hard = 0;
    (lines || []).forEach(function(l){ hard += cents(l.amount); });
    (extra || []).forEach(function(x){ hard += cents(x.amount); });
    var hasFee = feePct !== null && feePct !== undefined && feePct !== "" && isFinite(Number(feePct));
    var fee = hasFee ? Math.round(hard * Number(feePct) / 100) : null;
    var ret = cents(retainer || 0);
    return {hard:hard / 100, fee:fee === null ? null : fee / 100, retainer:ret / 100, total:fee === null ? null : (hard + fee - ret) / 100};
  }
  // What Nicole still has to fill in before the draft can be marked ready.
  function needs(draft){
    var n = [];
    if (draft.feePct === null || draft.feePct === undefined || draft.feePct === "" || !isFinite(Number(draft.feePct))) n.push("Contractor's fee % (from the contract)");
    if (!draft.billingDate) n.push("Invoice / billing date");
    if (!String(draft.client || "").trim()) n.push("Client block (name and address as on the sheet)");
    if (!String(draft.terms || "").trim()) n.push("Payment terms line");
    (draft.lines || []).forEach(function(l){ if (!l.section) n.push("Section for " + l.vendor + (l.invoiceNo ? " #" + l.invoiceNo : "")); });
    (draft.extra || []).forEach(function(x){ if (!(cents(x.amount) !== 0)) n.push("Amount for " + (x.label || "a line you added")); });
    if (!(draft.lines || []).length && !(draft.extra || []).length) n.push("At least one line");
    return n;
  }
  function mmddyyyy(iso){ var m = /^(\\d{4})-(\\d{2})-(\\d{2})/.exec(iso || ""); return m ? m[2] + m[3] + m[1] : ""; }
  function lineLabel(l){ return String(l.vendor || "").trim() + (l.invoiceDate ? " " + mmddyyyy(l.invoiceDate) : ""); }
  function safeName(s){ return String(s == null ? "" : s).replace(/[\\\\/:*?"<>|]+/g, "-").replace(/\\s+/g, " ").trim(); }
  // "Ultra Builders_306 N Willow_Draw 26_12092026" (+ "_Supporting Invoices"), like the files Nicole sends.
  function fileBase(company, projectName, number, billingDate, suffix){
    var n = String(number == null ? "" : number).trim(), lbl = /^\\d/.test(n) ? "Draw " + n : n;
    return [safeName(company), safeName(projectName), safeName(lbl)].concat(suffix ? [suffix] : []).concat([mmddyyyy(billingDate)]).filter(Boolean).join("_");
  }
  return {STANDARD_SECTIONS:STANDARD_SECTIONS, TO_PLACE:TO_PLACE, vkey:vkey, ref:ref, cents:cents, leftOff:leftOff, isOwn:isOwn, sent:sent,
    lastSent:lastSent, cutoffOf:cutoffOf, nextNumber:nextNumber, sections:sections, plan:plan, group:group, totals:totals, needs:needs,
    mmddyyyy:mmddyyyy, lineLabel:lineLabel, fileBase:fileBase, drawLabel:drawLabel, hasFile:hasFile};
})();
`;
