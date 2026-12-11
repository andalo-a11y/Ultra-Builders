// Budget ↔ Estimate / Takeoff link (owner decisions 2026-12-11; plan budget-link "diagnosis-and-plan", DATA-MAP §8an).
// The pure rules, in ONE place, as plain browser JavaScript (the same pattern as drawdraft-core.ts): the Hub page
// (src/hub/budgetlink.ts), the Estimate / Takeoff page (src/hub/estimator.ts), the API (src/app/api/hub/budget), the
// supplier import (scripts/supplier-import.mjs), the two-way sync (scripts/hub-twoway.mjs) and the unit tests
// (scripts/budgetlink.test.mjs) all run this text. No records, names or numbers live here: rules only.
//
// Owner decisions (2026-12-11), followed exactly:
//  1. A takeoff goes into the budget at OUR COST per line. Fee, contingency and escalation are their own budget lines
//     (so is the sales tax on materials: it is part of our cost, but not of any one trade).
//  2. An accepted proposal never changes a line's Budget; it shows as "Committed" next to it (accepted, added up).
//  3. Remaining = Budget − max(Committed, Invoiced).
//  4. Competing open bids show as a low–high range ("Pending bids"); they are NEVER added together.
//  5. A bill goes on a line automatically only when its vendor has exactly ONE accepted proposal on that project (and
//     that proposal is on a line); it is marked lineAuto (visible, changeable). Anything ambiguous → Needs Your Call
//     ("assign"). Never a guess.
//  6. Time-clock labor is not in Actual. Bills and EAS invoices are. EAS Framing is our own crew: never a vendor or sub,
//     never auto-assigned through the vendor-proposal rule. No pay rates anywhere here.
//  7. Bank-budget projects (ar54, 122-adams-way, or a budget marked as the bank's): lines stay fixed. Estimates only
//     link to existing lines; nothing adds, renames or re-prices a line.
//  8. The trade map below is the approved starting map; anything it can't place is "Not placed" for a person.
//  Suppliers (RULES §10: Builders FirstSource incl. Montrose Millwork, Timberline Ace, Viking Rentals, England Fence,
//  Bruin Waste, Fuel Express, or any supplierGroup) are never raised in Needs Your Call: an unclear supplier bill stays
//  in "Not on a line yet".
export const BL_CORE_JS = String.raw`
var BL = (function(){
  "use strict";
  // the same supplier and EAS words as src/lib/needs-rules.ts (checked by scripts/budgetlink.test.mjs)
  var SUP = /builders?\s*first\s*source|\bbfs\b|montrose\s*mill|\bace\s*hardware\b|timberline\s*ace|viking\s*rental|england\s*fence|bruin\s*waste|\bbruin\b|\bt\.?\s*s\.?\s*landfill\b|fuel\s*express/i;
  var EAS = /\beas\s*framing\b/i;
  var BANK_REFS = ["ar54", "122-adams-way"];
  function s(v){ return v === null || v === undefined ? "" : typeof v === "string" ? v : typeof v === "number" ? String(v) : ""; }
  function arr(v){ return Array.isArray(v) ? v : []; }
  function cents(v){ var n = typeof v === "number" ? v : parseFloat(String(v === null || v === undefined ? "" : v).replace(/[^0-9.\-]/g, "")); return isFinite(n) ? Math.round(n * 100) : 0; }
  function d(c){ return Math.round(c) / 100; }
  // words for matching: lower case, no accents, "&" / "and" dropped, punctuation → space
  function norm(v){ return s(v).toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/&/g, " ").replace(/[^a-z0-9]+/g, " ")
    .replace(/\band\b/g, " ").replace(/\s+/g, " ").trim(); }
  // a vendor's name for matching: also without LLC / Inc / Co / Corp / Ltd / Company / The
  function vkey(v){ return norm(v).replace(/\b(llc|inc|co|corp|corporation|ltd|company|the)\b/g, " ").replace(/\s+/g, " ").trim(); }
  function isEas(v){ return EAS.test(s(v)); }
  function isSupplier(inv){ return !!inv && typeof inv === "object" && (!!s(inv.supplierGroup).trim() || SUP.test(s(inv.vendor))); }
  function status(e){ return s(e && e.status) || "open"; }
  function active(e){ var t = status(e); return t !== "declined" && t !== "superseded"; }
  // what is still owed on a bill: the Hub's own rule (the Unpaid Bills sheet wins: apOn / apOff / apAmount)
  function owedOf(inv){
    var amt = Number(inv.amount) || 0, paid = Number(inv.paidAmount) || 0;
    if (amt > 0 && paid >= amt - 0.005) return 0;
    if (inv.apOff) return 0;
    if (inv.apOn && inv.apAmount != null) return Number(inv.apAmount) || 0;
    return Math.max(0, amt - paid);
  }
  function isBank(ref, project){
    var p = project || {};
    return BANK_REFS.indexOf(s(ref)) >= 0 || p.bankBudget === true || /\bbank\b/i.test(s(p.budgetSource));
  }

  // ---------------------------------------------------------------- the budget table
  // o: {categories, estimates, invoices, owedOf?} → {rows, orphan, total}. Each row (dollars):
  //   {id, name, code, group, note, budget, committed, pending:{n, lo, hi}, invoiced, paid, remaining, count, est:[], inv:[]}
  // orphan ("Not on a line yet"): the active proposals and the bills whose line isn't one of the project's lines.
  function rollup(o){
    var cats = arr(o.categories), est = arr(o.estimates).filter(active), inv = arr(o.invoices), owe = o.owedOf || owedOf;
    var ids = {}; cats.forEach(function(c){ if (c && c.id != null) ids[s(c.id)] = true; });
    function line(id, name, extra){
      var es = est.filter(function(e){ return id === null ? !ids[s(e.category)] : s(e.category) === id; });
      var is = inv.filter(function(i){ return id === null ? !ids[s(i.category)] : s(i.category) === id; });
      var acc = es.filter(function(e){ return status(e) === "accepted"; }), open = es.filter(function(e){ return status(e) === "open"; });
      var committed = acc.reduce(function(t, e){ return t + cents(e.amount); }, 0);
      var bids = open.map(function(e){ return cents(e.amount); }).filter(function(c){ return c > 0; });
      var invoiced = is.reduce(function(t, i){ return t + cents(i.amount); }, 0), owed = is.reduce(function(t, i){ return t + Math.round(owe(i) * 100); }, 0);
      var budget = extra ? cents(extra.budget) : 0;
      return {id:id === null ? "" : id, name:name, code:extra ? s(extra.code) : "", group:extra ? s(extra.group) : "", note:extra ? s(extra.note) : "",
        budget:d(budget), committed:d(committed),
        pending:{n:bids.length, lo:bids.length ? d(Math.min.apply(null, bids)) : 0, hi:bids.length ? d(Math.max.apply(null, bids)) : 0},
        invoiced:d(invoiced), paid:d(invoiced - owed), remaining:d(budget - Math.max(committed, invoiced)), count:is.length,
        lineAuto:is.filter(function(i){ return i.lineAuto; }).length, est:es, inv:is};
    }
    var rows = cats.filter(function(c){ return c && c.id != null; }).map(function(c){ return line(s(c.id), s(c.name), c); });
    var orphan = line(null, "", null);
    var all = rows.concat(orphan.est.length || orphan.inv.length ? [orphan] : []);
    function tot(k){ return d(all.reduce(function(t, r){ return t + cents(r[k]); }, 0)); }
    var total = {budget:tot("budget"), committed:tot("committed"), invoiced:tot("invoiced"), paid:tot("paid")};
    total.remaining = d(cents(total.budget) - all.reduce(function(t, r){ return t + Math.max(cents(r.committed), cents(r.invoiced)); }, 0));
    return {rows:rows, orphan:orphan.est.length || orphan.inv.length ? orphan : null, total:total};
  }

  // ---------------------------------------------------------------- the trade map (owner-approved 2026-12-11)
  // A rule: {kind, pattern, code, name}. kind: takeoff_category (the takeoff line's category text: equal, or its first
  // words), csi_section (the CSI code starts with the pattern, e.g. "07 3"), csi_division ("26"), markup (fee |
  // contingency | escalation | tax). code/name: the budget line (matched by line id, then code, then exact name).
  // An EMPTY code and name means "leave it for a person" (Not placed) and stops the search.
  function R(kind, pattern, code, name){ return {kind:kind, pattern:pattern, code:code, name:name}; }
  var EL = ["elec", "Electrical"], PL = ["plumb", "Plumbing"], HV = ["mech", "HVAC / Mechanical"], RF = ["roof", "Roofing"],
      ID = ["insul", "Insulation & Drywall"], SW = ["site", "Site Work & Utilities"], EX = ["extfin", "Exterior Finishes & Landscaping"],
      FR = ["frame", "Framing & Structural"], GC = ["gc", "General Conditions & GC Fee"], NONE = ["", ""];
  var DEFAULT_RULES = [
    ["Electrical", EL], ["Lighting", EL], ["Low Voltage/AV", EL], ["Low Voltage", EL], ["Exterior Heaters", EL],
    ["Plumbing", PL], ["Fire Supp", PL], ["Fire Suppression", PL],
    ["HVAC", HV], ["Radiant/Snowmelt", HV], ["Radiant", HV], ["Snowmelt", HV],
    ["Roofing", RF], ["Insulation", ID], ["Drywall", ID],
    ["Landscaping", EX],
    ["Lumber", FR], ["Sheathing", FR], ["Fasteners", FR], ["Steel/Metal Fab", FR], ["Steel", FR], ["Metal Fab", FR],
    ["Permits/Fees", NONE], ["Permits", NONE], ["Professional Services", NONE]
  ].map(function(x){ return R("takeoff_category", x[0], x[1][0], x[1][1]); }).concat([
    ["26", EL], ["27", EL], ["28", EL], ["21", PL], ["22", PL], ["23", HV], ["31", SW], ["32", SW], ["33", SW], ["01", GC]
  ].map(function(x){ return R("csi_division", x[0], x[1][0], x[1][1]); })).concat([
    R("markup", "fee", "fee", "GC Fee"), R("markup", "contingency", "cont", "Contingency"),
    R("markup", "escalation", "esc", "Escalation"), R("markup", "tax", "tax", "Sales tax on materials")
  ]);
  var MARKUPS = ["fee", "contingency", "escalation", "tax"];
  // the budget line a rule points at, among the project's lines (or "" when none matches exactly)
  function target(rule, cats){
    if (!rule || (!s(rule.code) && !s(rule.name))) return "";
    var c = arr(cats), code = s(rule.code), name = norm(rule.name), i;
    for (i = 0; i < c.length; i++) if (code && s(c[i].id) === code) return s(c[i].id);
    for (i = 0; i < c.length; i++) if (code && s(c[i].code) && s(c[i].code) === code) return s(c[i].id);
    for (i = 0; i < c.length; i++) if (name && norm(c[i].name) === name) return s(c[i].id);
    return "";
  }
  // company rules first (they win within each kind), then the defaults
  function ruleList(own){ return arr(own).filter(function(r){ return r && r.kind && s(r.pattern); }).concat(DEFAULT_RULES); }
  function catHit(cat, pattern){ var a = norm(cat), b = norm(pattern); return !!a && !!b && (a === b || a.indexOf(b + " ") === 0); }
  // one takeoff line → {rule, by: "category" | "section" | "division" | ""}
  function ruleFor(l, rules){
    var cat = s(l.category), csi = s(l.csi), i, r;
    for (i = 0; i < rules.length; i++) { r = rules[i]; if (r.kind === "takeoff_category" && catHit(cat, r.pattern)) return {rule:r, by:"category"}; }
    for (i = 0; i < rules.length; i++) { r = rules[i]; if (r.kind === "csi_section" && csi && csi.indexOf(s(r.pattern)) === 0) return {rule:r, by:"section"}; }
    for (i = 0; i < rules.length; i++) { r = rules[i]; if (r.kind === "csi_division" && csi.slice(0, 2) === s(r.pattern)) return {rule:r, by:"division"}; }
    return {rule:null, by:""};
  }
  // the line's own cost, split into its cost without escalation and the escalation built into its unit price
  // ("… ×1.12 esc" in the source, src/lib/estimator/model.ts sourceString). Cents, as the database computes them.
  function ext(l){ return l.total_cents != null && isFinite(Number(l.total_cents)) ? Math.round(Number(l.total_cents)) : Math.round((Number(l.qty) || 0) * (Number(l.rate_cents) || 0)); }
  function escPart(l){ var m = /×\s*([0-9]+(?:\.[0-9]+)?)\s*esc/.exec(s(l.source_note)), f = m ? Number(m[1]) : 1, e = ext(l);
    return f > 1 && isFinite(f) ? e - Math.round(e / f) : 0; }
  // A takeoff spread on the project's lines. tk: {id, name, tax_rate, contingency_pct, fee_pct, lines:[…]}.
  // place (optional): {line_id: line id} chosen by a person in the preview (wins over the rules); "~fee" etc. for markups.
  // → {byLine:{id: cents}, lines:{line_id: id|""}, notPlaced:[…], markups:{fee, contingency, escalation, tax}, markupTo:{…},
  //    direct, total} — total = direct + tax + contingency + fee, exactly the estimate's own total (model.ts totals()).
  function spread(tk, cats, own, place){
    var rules = ruleList(own), pl = place || {}, byLine = {}, lines = {}, notPlaced = [], direct = 0, material = 0, esc = 0;
    arr(tk.lines).filter(function(l){ return !l.removed_reason; }).forEach(function(l){
      var e = ext(l), ep = escPart(l), base = e - ep, id = s(l.line_id), to;
      direct += e; esc += ep; if (l.basis === "material") material += e;
      if (Object.prototype.hasOwnProperty.call(pl, id)) to = s(pl[id]) && arr(cats).some(function(c){ return s(c.id) === s(pl[id]); }) ? s(pl[id]) : "";
      else to = target(ruleFor(l, rules).rule, cats);
      lines[id] = to;
      if (!e) return;
      if (to) byLine[to] = (byLine[to] || 0) + base;
      else notPlaced.push({takeoff:s(tk.id), line_id:id, csi:s(l.csi), category:s(l.category), description:s(l.description).slice(0, 160), cents:base});
    });
    var tax = Math.round(material * (Number(tk.tax_rate) || 0)), hard = direct + tax;
    var mk = {fee:Math.round(hard * (Number(tk.fee_pct) || 0) / 100), contingency:Math.round(hard * (Number(tk.contingency_pct) || 0) / 100), escalation:esc, tax:tax};
    var to = {};
    MARKUPS.forEach(function(k){
      var key = "~" + k, t;
      if (Object.prototype.hasOwnProperty.call(pl, key)) t = arr(cats).some(function(c){ return s(c.id) === s(pl[key]); }) ? s(pl[key]) : "";
      else t = target(rules.filter(function(r){ return r.kind === "markup" && r.pattern === k; })[0], cats);
      to[k] = t;
      if (!mk[k]) return;
      if (t) byLine[t] = (byLine[t] || 0) + mk[k];
      else notPlaced.push({takeoff:s(tk.id), line_id:key, csi:"", category:k, description:k, cents:mk[k], markup:k});
    });
    return {byLine:byLine, lines:lines, notPlaced:notPlaced, markups:mk, markupTo:to, direct:direct, total:hard + mk.contingency + mk.fee};
  }
  // The budget line a whole takeoff points at: every priced line maps to the SAME line → that line; otherwise "".
  // Used to pre-fill a proposal's "Budget line" from the takeoff linked to it (a suggestion; the person can change it).
  function suggest(lines, cats, own){
    var rules = ruleList(own), one = null, ok = true;
    arr(lines).forEach(function(l){ if (!ok || l.removed_reason || !ext(l)) return; var t = target(ruleFor(l, rules).rule, cats); if (!t || (one !== null && t !== one)) ok = false; else one = t; });
    return ok && one ? one : "";
  }
  // The lines a markup / default rule would ADD to a project that isn't on a bank budget (fee, escalation, tax:
  // contingency is one of the standard lines already). Only the ones a picked takeoff needs.
  function newLines(markupNeed, cats){
    var out = [];
    DEFAULT_RULES.filter(function(r){ return r.kind === "markup" && markupNeed[r.pattern]; }).forEach(function(r){
      if (!target(r, cats) && !out.some(function(x){ return x.id === r.code; })) out.push({id:r.code, code:"", name:r.name, budget:0, group:""});
    });
    return out;
  }

  // ---------------------------------------------------------------- "Set up budget" preview
  // o: {ref, project, takeoffs:[{id, name, tax_rate, contingency_pct, fee_pct, lines}], proposals:[{id, …record}],
  //     links:{proposal id: line id} (chosen in the picker), place:{takeoff id: {line_id: line id}}, rules, suggestions:{takeoff id: line id}}
  // → {bank, lines:[{id, code, name, group, was, budget, takeoff, accepted, isNew, changed}], notPlaced, links:[…], total, place}
  // Nothing is saved here: Apply sends the picks (never the amounts) to budget_apply, which adds them up again in the database.
  function preview(o){
    var project = o.project || {}, bank = isBank(o.ref, project), cats = arr(project.categories).map(function(c){ return c; });
    var need = {};
    arr(o.takeoffs).forEach(function(tk){ var sp = spread(tk, cats, o.rules, (o.place || {})[s(tk.id)]); MARKUPS.forEach(function(k){ if (sp.markups[k] && !sp.markupTo[k]) need[k] = true; }); });
    var added = bank ? [] : newLines(need, cats), all = cats.concat(added);
    var fromTk = {}, notPlaced = [], place = {};
    arr(o.takeoffs).forEach(function(tk){
      var sp = spread(tk, all, o.rules, (o.place || {})[s(tk.id)]), p = {};
      Object.keys(sp.byLine).forEach(function(k){ fromTk[k] = (fromTk[k] || 0) + sp.byLine[k]; });
      Object.keys(sp.lines).forEach(function(k){ p[k] = sp.lines[k]; });
      MARKUPS.forEach(function(k){ p["~" + k] = sp.markupTo[k]; });
      place[s(tk.id)] = p; notPlaced = notPlaced.concat(sp.notPlaced);
    });
    var ids = {}; all.forEach(function(c){ ids[s(c.id)] = true; });
    var links = arr(o.proposals).map(function(p){
      var chosen = o.links && Object.prototype.hasOwnProperty.call(o.links, s(p.id)) ? s(o.links[s(p.id)]) : null;
      var sugg = ids[s(p.category)] ? s(p.category) : s((o.suggestions || {})[s(p.takeoffId)]);
      var cat = chosen !== null ? (ids[chosen] ? chosen : "") : (ids[sugg] ? sugg : "");
      return {id:s(p.id), vendor:s(p.vendor), amount:Number(p.amount) || 0, status:status(p), was:s(p.category), category:cat, suggested:chosen === null && !!cat && cat !== s(p.category)};
    });
    var acc = {}; links.forEach(function(l){ if (l.category && l.status === "accepted") acc[l.category] = (acc[l.category] || 0) + cents(l.amount); });
    var lines = all.map(function(c){
      var id = s(c.id), was = cents(c.budget), tk = fromTk[id] || 0, a = acc[id] || 0;
      var b = bank ? was : tk ? tk : a ? a : was;
      return {id:id, code:s(c.code), name:s(c.name), group:s(c.group), was:d(was), budget:d(b), takeoff:d(tk), accepted:d(a),
        isNew:added.some(function(x){ return x.id === id; }), changed:b !== was, from:bank ? "" : tk ? "takeoff" : a ? "proposals" : ""};
    });
    return {bank:bank, lines:lines, added:added, notPlaced:notPlaced, links:links, place:place,
      total:d(lines.reduce(function(t, l){ return t + cents(l.budget); }, 0)), notPlacedTotal:d(notPlaced.reduce(function(t, x){ return t + x.cents; }, 0))};
  }

  // ---------------------------------------------------------------- bills → lines (owner decision 5)
  // o: {vendor, estimates (the project's), categories} →
  //   {kind:"eas"}                              EAS Framing: our crew, never matched to a proposal
  //   {kind:"auto", category, estimateId}       exactly ONE accepted proposal from that vendor, on one of the lines
  //   {kind:"ambiguous", candidates:[…]}        several accepted proposals, or the only one has no line yet → a person
  //   {kind:"none"}                             no accepted proposal from that vendor
  function vendorLine(o){
    var v = vkey(o.vendor);
    if (isEas(o.vendor)) return {kind:"eas"};
    if (!v) return {kind:"none"};
    var ids = {}; arr(o.categories).forEach(function(c){ ids[s(c.id)] = true; });
    var acc = arr(o.estimates).filter(function(e){ return status(e) === "accepted" && !isEas(e.vendor) && vkey(e.vendor) === v; });
    if (!acc.length) return {kind:"none"};
    var cand = acc.map(function(e){ return {estimateId:s(e.id), category:ids[s(e.category)] ? s(e.category) : "", amount:Number(e.amount) || 0}; });
    if (acc.length === 1 && cand[0].category) return {kind:"auto", category:cand[0].category, estimateId:cand[0].estimateId};
    return {kind:"ambiguous", candidates:cand};
  }
  // What to do with ONE bill that has no line: {set:{category, estimateId, lineAuto:true}} | {ask:<review record>} | {}.
  // A bill already on a line (or marked "leave it" by a person: lineAuto === false with a category) is never touched.
  // Suppliers are never asked about (their unclear bills stay in "Not on a line yet").
  function forBill(o){
    var inv = o.invoice || {};
    if (s(inv.category) && arr(o.categories).some(function(c){ return s(c.id) === s(inv.category); })) return {};
    var r = vendorLine({vendor:inv.vendor, estimates:o.estimates, categories:o.categories});
    if (r.kind === "auto") return {set:{category:r.category, estimateId:s(inv.estimateId) || r.estimateId, lineAuto:true}, why:r};
    if (r.kind !== "ambiguous" || isSupplier(inv) || isEas(inv.vendor)) return {why:r};
    var names = {}; arr(o.categories).forEach(function(c){ names[s(c.id)] = s(c.name); });
    var lineNames = r.candidates.map(function(c){ return c.category ? names[c.category] : ""; }).filter(function(x, i, a){ return x && a.indexOf(x) === i; });
    var path = s(o.path);
    return {why:r, ask:{kind:"assign", rank:3, status:"open", title:s(inv.vendor) + (s(inv.invoiceNo) ? " #" + s(inv.invoiceNo) : "") + ": which budget line?",
      vendor:s(inv.vendor), ref:s(inv.invoiceNo), amount:Number(inv.amount) || 0,
      detail:r.candidates.length + " accepted proposals from this vendor" + (lineNames.length ? " (" + lineNames.join(", ") + ")" : "") + ". The bill is in \"Not on a line yet\" until a person picks its line.",
      question:"Which budget line is this bill on?", invoicePath:path, candidates:r.candidates.map(function(c){ return c.category; }).filter(Boolean),
      dismissKey:"assign|line|" + path, createdAt:s(o.now) || new Date().toISOString(), source:"budget-link"}};
  }

  return {SUP:SUP, EAS:EAS, BANK_REFS:BANK_REFS, norm:norm, vkey:vkey, cents:cents, isEas:isEas, isSupplier:isSupplier, active:active, status:status,
    owedOf:owedOf, isBank:isBank, rollup:rollup, DEFAULT_RULES:DEFAULT_RULES, MARKUPS:MARKUPS, target:target, ruleFor:function(l, own){ return ruleFor(l, ruleList(own)); },
    ext:ext, escPart:escPart, spread:spread, suggest:suggest, newLines:newLines, preview:preview, vendorLine:vendorLine, forBill:forBill};
})();
`;

/* eslint-disable @typescript-eslint/no-explicit-any */
// The same rules for server code and scripts (one copy of the text above).
export const BL: any = new Function(BL_CORE_JS + "\nreturn BL;")();
