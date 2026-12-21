// Closeout binder: the rules, as plain browser JavaScript (owner OK 2026-12-17: "yes build it, suggest products from
// invoices, attach warranty PDFs"; plan docs/plans/closeout-binder.md; format 03-closeout/closeout-binder-format.md).
// Runs in the Project Hub page (src/hub/closeout.ts) and in the unit tests (scripts/closeout.test.mjs), so what is
// tested is what runs. Plain ES5 inside String.raw: no backticks, no dollar-brace.
//
// Records: projects/<id>/binder/<id>, one per row, kind = team | finish | product | warranty, status = confirmed |
// suggested | dismissed. Suggestions are worked out here from the project's invoice records (vendor, number,
// category, description, notes; a person confirms or dismisses each). A dismissed suggestion is stored (status
// "dismissed", its sourceKey) so it does not come back. Nothing is guessed: an empty field prints "To be confirmed".
export const BINDER_CORE_JS = String.raw`
var CB = (function(){
  "use strict";
  var KINDS = ["team", "finish", "product", "warranty"];
  var TEAM_GROUPS = ["Owner & owner's reps", "Ultra Builders team", "Design & engineering", "Authorities & inspectors", "HOA & resort",
    "Fire & life safety", "Mechanical, electrical & plumbing", "Finishes & specialties", "Suppliers", "Other"];
  var PRODUCT_GROUPS = ["Windows & doors", "Cabinets & millwork", "Countertops", "Shower glass", "Appliances", "HVAC", "Electrical",
    "Fire alarm / life safety", "Plumbing fixtures", "Flooring", "Tile", "Roofing / decking", "Other"];
  var FIELDS = {
    team: ["group", "company", "role", "address", "scope", "contacts", "warranty"],
    finish: ["room", "surface", "item", "brand", "color", "sheen", "installer"],
    product: ["group", "item", "location", "model", "description", "supplier", "serial"],
    warranty: ["item", "inBinder", "notes"]
  };
  var MAX = 600;
  // EAS Framing is our own payroll crew (CLAUDE.md): never suggested as a sub or supplier
  function ownCrew(v){ return /(^| )e ?a ?s ?framing( |$)/.test(norm(v)); }
  function clean(s, n){ return String(s == null ? "" : s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f]/g, "").trim().slice(0, n || MAX); }
  function norm(s){ return String(s || "").toLowerCase().replace(/\b(llc|l\.l\.c|inc|ltd|co|corp|company)\b\.?/g, "").replace(/[^a-z0-9]+/g, " ").trim(); }
  // model numbers: one token with at least one letter and one digit, 5+ characters (T30IB100SP, MU30WSU, 65332LF-PNLHP)
  function models(text){
    var out = [], seen = {};
    String(text || "").toUpperCase().replace(/[A-Z0-9][A-Z0-9#\-\/]{4,}/g, function(t){
      t = t.replace(/[\-\/#]+$/, "");
      if (t.length >= 5 && /[A-Z]/.test(t) && /[0-9]/.test(t) && !/^(INV|PO|SO|WO|CO|QUOTE|ORDER)[\-#]?[0-9]+$/.test(t) && !seen[t]){ seen[t] = 1; out.push(t); }
      return t;
    });
    return out.slice(0, 8);
  }
  var GROUP_RULES = [
    ["Appliances", /refrigerat|fridge|range\b|oven|cooktop|microwave|dishwasher|washer|dryer|hood|fireplace|thermador|asko|bosch|miele|sub-?zero|wolf/i],
    ["Plumbing fixtures", /faucet|toilet|shower|tub\b|bathtub|sink|valve|trim|disposal|brizo|kohler|toto|moen|delta\b|steam/i],
    ["Windows & doors", /window|door|slider|sliding|casement|marvin|andersen|pella|trustile/i],
    ["HVAC", /heat pump|furnace|mini.?split|boiler|hvac|air handler|fujitsu|mitsubishi|daikin|erv|hrv/i],
    ["Electrical", /light|fixture|lamp|switch|panel|breaker|led\b|sconce|chandelier/i],
    ["Fire alarm / life safety", /fire alarm|smoke|sprinkler|detector/i],
    ["Cabinets & millwork", /cabinet|casework|millwork|vanity/i],
    ["Countertops", /countertop|quartz|granite|slab/i],
    ["Shower glass", /shower glass|glass enclosure|frameless/i],
    ["Flooring", /flooring|hardwood|white oak|engineered|carpet|lvp/i],
    ["Tile", /\btile\b/i],
    ["Roofing / decking", /roof|deck|decking|stucco/i]
  ];
  function groupOf(text){ for (var i = 0; i < GROUP_RULES.length; i++) if (GROUP_RULES[i][1].test(text)) return GROUP_RULES[i][0]; return "Other"; }
  // no money in binder text (field staff and the client read the binder, not invoices; Codex R6-01). Cut, in any currency
  // or number style: symbols and codes with an amount ($, US$, USD, EUR, €, £, CAD...), amounts with cents (1200.00,
  // 1.234,56), rates and unit prices ("45/hr", "@ 65", "12 each", "per sq ft"), check numbers, and everything after a money
  // word up to the next separator (price, cost, rate, total, paid, balance, terms...). Model numbers (letters and digits
  // in one token, e.g. AB123, T30IB100SP) are kept. When in doubt the text is cut, never kept.
  var CUR = "(?:US\\$|C\\$|A\\$|\\$|€|£|¥|\\b(?:USD|CAD|EUR|GBP|MXN|AUD|dollars?|dlls?|euros?|bucks)\\b)";
  var NUM = "-?\\d[\\d.,' ]*\\d|-?\\d";
  var TAIL = "(?:\\s*(?:each|ea\\.?|apiece|per\\s+\\w+|\\/\\s*\\w+))?";
  var MONEY_RX = [
    new RegExp("(?:\\b(?:at|for|@)\\s+)?" + CUR + "\\s*(?:" + NUM + ")(?:\\s*(?:k|m|mm)\\b)?" + TAIL, "gi"),
    new RegExp("(?:\\b(?:at|for|@)\\s+)?(?:" + NUM + ")\\s*" + CUR + TAIL, "gi"),
    new RegExp("(?:^|[^A-Za-z0-9])-?\\d{1,3}(?:[.,' ]\\d{3})*[.,]\\d{2}(?![\\d])(?!\\s*(?:gpf|gpm|gal|in\\b|inch|\\x22|mm\\b|cm\\b|ft\\b|ton|kw|kva|v\\b|volt|w\\b|watt|btu|amp|hp\\b|cfm|psi|lbs?\\b|%))", "gi"),
    new RegExp("(?:^|[^A-Za-z0-9])-?\\d+[.,]\\d{2}(?![\\d])(?!\\s*(?:gpf|gpm|gal|in\\b|inch|\\x22|mm\\b|cm\\b|ft\\b|ton|kw|kva|v\\b|volt|w\\b|watt|btu|amp|hp\\b|cfm|psi|lbs?\\b|%))", "gi"),
    /@\s*-?\d[\d.,]*/g,
    /\b\d[\d.,]*\s*(?:\/|per)\s*(?:hr|hour|h|day|week|wk|month|mo|each|ea|unit|sf|sq\.?\s*ft|lf|ft|piece|pc|visit)\b/gi,
    /\b\d[\d.,]*\s*(?:each|ea\.?)(?=\W|$)/gi,
    /\b(?:check|chk|ck|cheque|ach|wire|confirmation|conf)\s*(?:no\.?|number|#)?\s*:?\s*\d+/gi
  ];
  var MONEY_WORD = /\b(?:balance|paid|payment|pmt|amount|amt|total|sub-?total|due|deposit|retainage|retention|price[ds]?|pricing|cost[s]?|rate[s]?|fee[s]?|charge[s]?|tax(?:es)?|discount|credit|invoice total|unit price|labor rate|hourly|net\s?\d+|terms|markup|margin|precio|costo|pago|saldo|importe)\b(?:[^·;,\n|]|,(?=\d))*/gi;
  function scrub(t){
    var s = String(t == null ? "" : t);
    MONEY_RX.forEach(function(rx){ s = s.replace(rx, function(m){ var c = m.charAt(0); return /[A-Za-z0-9@$€£¥\-]/.test(c) ? " " : c + " "; }); });
    s = s.replace(MONEY_WORD, " ");
    return s.replace(/\s{2,}/g, " ").replace(/\s+([·;,])/g, "$1").replace(/^[\s·;,:\-]+|[\s·;,:\-@]+$/g, "").trim();
  }
  // invoice text is the riskiest source, so suggestions also drop bare numbers of 3+ digits standing on their own
  // ("Faucet 63043LF 1250": probably a price). Kept: numbers inside a model token, and numbers followed by a unit or
  // "series" (Andersen 400 Series). A person can type the number back on the row if it was not money.
  function scrubInv(t){ return scrub(scrub(t).replace(/(^|[^A-Za-z0-9\-\/#.,])\d{1,3}(?:,\d{3})+(?![A-Za-z0-9])|(^|[^A-Za-z0-9\-\/#.,])\d{3,}(?![A-Za-z0-9\-\/]|\s*(?:series|gpf|gpm|gal|in\b|inch|mm\b|cm\b|ft\b|ton|kw|v\b|w\b|btu|amp|hp\b|cfm|psi|lbs?\b|sf\b|sq))/gi,
    function(m, a, b){ return (a || b || "") + " "; })); }
  // a last check used by tests and the PDF: does text still look like money?
  function hasMoney(t){ var s = String(t || ""); return MONEY_RX.some(function(rx){ rx.lastIndex = 0; var r = rx.test(s); rx.lastIndex = 0; return r; }) || (function(){ MONEY_WORD.lastIndex = 0; var r = MONEY_WORD.test(s); MONEY_WORD.lastIndex = 0; return r; })(); }
  function invText(inv){ return [inv.category, inv.description].filter(Boolean).map(scrubInv).filter(Boolean).join(" · "); }
  function keyed(rows){ var k = {}; (rows || []).forEach(function(r){ if (r && r.sourceKey) k[r.sourceKey] = r; }); return k; }
  function teamNames(rows){ var k = {}; (rows || []).forEach(function(r){ if (r && r.kind === "team" && r.status !== "dismissed" && r.company) k[norm(r.company)] = 1; }); return k; }
  // products: an invoice whose words carry a model number, or whose category / words name a product trade
  function productSuggestions(invoices, rows){
    var have = keyed(rows), out = [];
    (invoices || []).forEach(function(inv){
      if (!inv || !inv.id || ownCrew(inv.vendor)) return;
      var key = "inv:" + inv.id; if (have[key]) return;
      var text = invText(inv), ms = models(text), g = groupOf(text + " " + (inv.vendor || ""));
      if (!ms.length && g === "Other") return;
      if (!ms.length && !/appliance|fixture|equipment|window|door|fireplace|faucet|toilet|heat pump|light/i.test(text)) return;
      out.push({kind:"product", status:"suggested", sourceKey:key, group:g, item:clean(scrubInv(inv.description) || scrubInv(inv.category) || inv.vendor, 160), location:"",
        model:ms.join(", "), description:clean(text, 400), supplier:clean(inv.vendor, 160), serial:"",
        source:{kind:"invoice", id:inv.id, no:clean(inv.invoiceNo, 60), vendor:clean(inv.vendor, 160), date:clean(inv.invoiceDate, 10)}});
    });
    return out;
  }
  // team: every company we were billed by, once, unless it is already on the team (any spelling of the name)
  function teamSuggestions(invoices, rows){
    var have = keyed(rows), names = teamNames(rows), out = [], seen = {};
    (invoices || []).forEach(function(inv){
      var v = clean(inv && inv.vendor, 160), n = norm(v);
      if (!n || seen[n] || names[n] || ownCrew(v)) return;
      var key = "vendor:" + n; if (have[key]) return;
      seen[n] = 1;
      var scopes = (invoices || []).filter(function(x){ return norm(x.vendor) === n; }).map(function(x){ return clean(scrubInv(x.category) || scrubInv(x.description), 80); }).filter(Boolean);
      var uniq = []; scopes.forEach(function(s){ if (uniq.indexOf(s) < 0) uniq.push(s); });
      out.push({kind:"team", status:"suggested", sourceKey:key, group:inv.supplierGroup ? "Suppliers" : "Other", company:v, role:"", address:"",
        scope:uniq.slice(0, 3).join("; "), contacts:[], warranty:"", source:{kind:"invoice", vendor:v}});
    });
    return out;
  }
  // contacts typed one per line: "Name | title | phone | email" (parts may be left out)
  function parseContacts(text){
    return String(text || "").split(/\n+/).map(function(l){ return l.split("|").map(function(p){ return clean(p, 160); }); })
      .filter(function(p){ return p.join(""); }).slice(0, 20).map(function(p){ return {name:p[0] || "", title:p[1] || "", phone:p[2] || "", email:p[3] || ""}; });
  }
  function contactsText(list){ return (list || []).map(function(c){ return [c.name, c.title, c.phone, c.email].join(" | ").replace(/( \| )+$/, ""); }).join("\n"); }
  // a row as saved: only the kind's fields, trimmed; unknown kinds refused
  function tidy(r){
    if (!r || KINDS.indexOf(r.kind) < 0) return null;
    var o = {kind:r.kind, status:r.status === "suggested" || r.status === "dismissed" ? r.status : "confirmed", order:Number(r.order) || 0};
    FIELDS[r.kind].forEach(function(f){
      if (f === "contacts") o.contacts = (Array.isArray(r.contacts) ? r.contacts : []).slice(0, 20).map(function(c){ return {name:clean(scrub(c.name), 160), title:clean(scrub(c.title), 160), phone:clean(c.phone, 60), email:clean(c.email, 160)}; });
      else if (f === "inBinder") o.inBinder = !!r.inBinder;
      else o[f] = clean(scrub(r[f]));
    });
    if (r.sourceKey) o.sourceKey = clean(r.sourceKey, 200);
    if (r.source && typeof r.source === "object") o.source = {kind:clean(r.source.kind, 20), id:clean(r.source.id, 200), no:clean(r.source.no, 60), vendor:clean(r.source.vendor, 160), date:clean(r.source.date, 10)};
    if (/^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/.test(String(r.createdAt || ""))) o.createdAt = r.createdAt;
    o.files = (Array.isArray(r.files) ? r.files : []).filter(function(f){ return f && /^\/_blob\/[0-9a-f]{32}$/.test(String(f.url || "")); }).slice(0, 30)
      .map(function(f){ return {id:String(f.id || "").slice(0, 32), url:f.url, name:clean(f.name, 200), contentType:clean(f.contentType, 100), size:Number(f.size) || 0}; });
    return o;
  }
  function byOrder(list, groups, field){
    return list.slice().sort(function(a, b){
      var ga = groups ? groups.indexOf(a[field]) : 0, gb = groups ? groups.indexOf(b[field]) : 0;
      if (ga < 0) ga = 99; if (gb < 0) gb = 99;
      return ga - gb || (Number(a.order) || 0) - (Number(b.order) || 0) || String(a.createdAt || "").localeCompare(String(b.createdAt || ""));
    });
  }
  // what is printed: confirmed rows only, grouped in binder order; rooms in the order they were first added
  function model(rows){
    // rows are tidied (money cut) again on the way to the screen and PDF, so rows saved before the money rule print clean
    var live = (rows || []).filter(function(r){ return r && r.status !== "suggested" && r.status !== "dismissed"; }).map(function(r){
      var t = tidy(r); if (!t) return null; t.id = r.id; if (r.updatedAt) t.updatedAt = r.updatedAt; return t; }).filter(Boolean);
    function groups(kind, order, field){
      var list = byOrder(live.filter(function(r){ return r.kind === kind; }), order, field), out = [], at = {};
      list.forEach(function(r){ var g = r[field] || "Other"; if (!(g in at)){ at[g] = out.length; out.push({name:g, rows:[]}); } out[at[g]].rows.push(r); });
      return out;
    }
    var files = [];
    byOrder(live.filter(function(r){ return r.kind === "warranty" || r.kind === "product"; }), null).forEach(function(r){
      (r.files || []).forEach(function(f){ if (f && /^\/_blob\/[0-9a-f]{32}$/.test(String(f.url || ""))) files.push({row:r, file:f}); }); });
    // warranty rows' files first (the checklist order), then files kept on product rows
    files.sort(function(a, b){ return (a.row.kind === "warranty" ? 0 : 1) - (b.row.kind === "warranty" ? 0 : 1); });
    return {team:groups("team", TEAM_GROUPS, "group"), finishes:groups("finish", null, "room"), products:groups("product", PRODUCT_GROUPS, "group"),
      warranties:byOrder(live.filter(function(r){ return r.kind === "warranty"; }), null), files:files};
  }
  function gap(s){ s = String(s == null ? "" : s).trim(); return s || "To be confirmed"; }
  return {KINDS:KINDS, TEAM_GROUPS:TEAM_GROUPS, PRODUCT_GROUPS:PRODUCT_GROUPS, FIELDS:FIELDS, models:models, groupOf:groupOf, norm:norm,
    productSuggestions:productSuggestions, scrub:scrub, scrubInv:scrubInv, hasMoney:hasMoney, teamSuggestions:teamSuggestions, parseContacts:parseContacts, contactsText:contactsText,
    tidy:tidy, model:model, gap:gap};
})();
`;
