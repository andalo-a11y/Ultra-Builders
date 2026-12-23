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
  // a token that is an amount, not a model: a currency or payment word stuck to digits (USD1200, 95PESOS, NET30, CK1123,
  // 1200EA), on its own or as a part between - / # (Codex R7-01)
  var MTOK = "USD|US|MXN|MXP|CAD|EUR|GBP|AUD|COP|PESOS?|DOLLARS?|DOLARES|DLLS?|DLS|EUROS?|BUCKS|CENTS?|CENTAVOS?|NET|CK|CHK|CHECK|CHEQUE|ACH|PRICE|COST|TOTAL|PRECIO|COSTO|PAID|PAGO|QTY|DEP";
  // in text that came from an invoice also every other payment word (AMT1200, SALDO1200); a person may still type such a model
  var MTOKI = MTOK + "|AMT|AMOUNT|BAL|BALANCE|SUB-?TOTAL|DUE|DEPOSIT|RATE|FEE|CHARGE|PAY|PMT|PAYMENT|TAX|CASH|CARD|CREDIT|FOR|AT|ONLY|INVOICE|QUOTE|PLUS|PLUSTAX|MSRP|OWED|OWE|WORTH|BUDGET|UNIT|SALDO|IMPORTE|MONTO|VALOR|IVA|POR|CUOTA|ABONO|ANTICIPO|DEPOSITO|EFECTIVO|TARIFA|M\\.?N|CHF|JPY|INR|CNY|BRL|QTZ";
  function moneyToken(t, inv){
    var W = inv ? MTOKI : MTOK, up = String(t).toUpperCase(), a = new RegExp("^(?:" + W + ")[0-9]+$"), b = new RegExp("^[0-9]+(?:" + W + "|EA|EACH|HR|HRS|OFF|DOWN|CASH)$");
    var ps = up.split(/[\-\/#=]+/), cur = new RegExp("^(?:" + W + ")$");
    return ps.some(function(x, i){ return a.test(x) || b.test(x) || (inv && cur.test(x) && [ps[i - 1], ps[i + 1]].some(function(y){ return /^[0-9]+$/.test(y || ""); })); });
  }
  // model numbers: one token with at least one letter and one digit, 5+ characters (T30IB100SP, MU30WSU, 65332LF-PNLHP)
  // inv: the text is an invoice's own; a number after / or # there may be a price (AB123/1200), so it is left off
  function models(text, inv){
    var out = [], seen = {};
    String(text || "").toUpperCase().replace(/[A-Z0-9][A-Z0-9#\-\/]{4,}/g, function(t){
      t = t.replace(/[\-\/#]+$/, ""); if (inv && !moneyToken(t, inv)) t = t.replace(/([\/#][0-9]+)+$/, "");
      if (t.length >= 5 && /[A-Z]/.test(t) && /[0-9]/.test(t) && !/^(INV|PO|SO|WO|CO|QUOTE|ORDER)[\-#]?[0-9]+$/.test(t) && !moneyToken(t, inv) && !seen[t]){ seen[t] = 1; out.push(t); }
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
  // currency before a number may touch it (USD1200), and after it too (95pesos). English and Spanish (Codex R7-01).
  var CSYM = "US\\$|C\\$|A\\$|MX\\$|[\\$\\u00a2-\\u00a5\\u20a0-\\u20cf\\uff04\\uffe0-\\uffe6]";
  var CWORD = "USD|CAD|EUR|GBP|MXN|MXP|AUD|COP|dollars?|d[oó]lar(?:es)?|dlls?|dls|euros?|bucks|pesos?|cents?|centavos?|quetzal(?:es)?|lempiras?|colones|libras esterlinas";
  var CUR = "(?:" + CSYM + "|\\b(?:" + CWORD + "))", CURA = "(?:" + CSYM + "|(?:" + CWORD + "|m\\.n\\.)(?![A-Za-z0-9]))";
  var NUM = "-?\\d[\\d.,' ]*\\d|-?\\d";
  var TAIL = "(?:\\s*(?:each|ea\\.?|apiece|per\\s+\\w+|cada\\s+un[oa]|c\\/u|por\\s+\\w+|\\/\\s*\\w+))?";
  var PREP = "(?:(?:\\b(?:at|for|por|en|de|a)|@)\\s+)?";
  // amounts written out: "ninety-five dollars", "noventa y cinco pesos"
  var NWORD = "one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|grand|million|and"
    + "|uno?|una|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|once|doce|trece|catorce|quince|veinte|veinti\\w+|treinta|cuarenta|cincuenta|sesenta|setenta|ochenta|noventa|cien|cientos?|ciento|\\w+cientos|quinientos|mil|mill[oó]n(?:es)?|y";
  var MONEY_RX = [
    new RegExp(PREP + CUR + "\\s*(?:" + NUM + ")(?:\\s*(?:k|m|mm)\\b)?" + TAIL, "gi"),
    new RegExp("(?:^|[^A-Za-z0-9])" + PREP + "(?:" + NUM + ")(?:\\s*(?:k|mil))?[\\s\\-]*(?:de\\s+)?" + CURA + TAIL, "gi"),
    new RegExp(PREP + "(?:\\b(?:" + NWORD + ")\\b[\\s\\-]+)+(?:de\\s+)?" + CURA + TAIL, "gi"),
    new RegExp("(?:^|[^A-Za-z0-9])-?\\d{1,3}(?:[.,' ]\\d{3})*[.,]\\d{2}(?![\\d])(?!\\s*(?:gpf|gpm|gal|in\\b|inch|\\x22|mm\\b|cm\\b|ft\\b|ton|kw|kva|v\\b|volt|w\\b|watt|btu|amp|hp\\b|cfm|psi|lbs?\\b|%))", "gi"),
    new RegExp("(?:^|[^A-Za-z0-9])-?\\d+[.,]\\d{2}(?![\\d])(?!\\s*(?:gpf|gpm|gal|in\\b|inch|\\x22|mm\\b|cm\\b|ft\\b|ton|kw|kva|v\\b|volt|w\\b|watt|btu|amp|hp\\b|cfm|psi|lbs?\\b|%))", "gi"),
    /@\s*-?\d[\d.,]*/g,
    /\b\d[\d.,]*\s*(?:\/|per)\s*(?:hr|hour|h|day|week|wk|month|mo|each|ea|unit|sf|sq\.?\s*ft|lf|ft|piece|pc|visit)\b/gi,
    /\b\d[\d.,]*\s*(?:each|ea\.?)(?=\W|$)/gi,
    /\b(?:check|chk|ck|cheque|ach|wire transfer|confirmation|conf)\s*(?:no\.?|number|#)?\s*:?\s*\d+/gi,
    /\bwire\s*(?:(?:no\.?|number|#)\s*:?\s*\d+|:?\s*\d{5,})/gi
  ];
  var MONEY_WORD = /\b(?:balance|paid|payment|pmt|amount|amt|total|sub-?total|due|deposit|retainage|retention|price[ds]?|pricing|cost[s]?|rate[s]?|fee[s]?|charge[s]?|tax(?:es)?|discount|credit|invoice total|unit price|labor rate|hourly|net\s?\d+|terms|markup|margin|msrp|owed|owing|worth|billed|budget|allowance|precios?|costos?|cuestan?|pago|pagad[oa]s?|saldo|importe|monto|cobro|cuota|anticipo|dep[oó]sito|abono|tarifa|impuestos?|iva|descuento|adeudo|presupuesto|valor)\b(?:[^·;,\n|]|,(?=\d))*/gi;
  // names: true for a company or person ("Price Plumbing", "Pat Price"): there a money word is only cut together with a number
  var NUMW_RX = new RegExp("\\b(?:" + NWORD.replace("|and|", "|").replace(/\|y$/, "").replace("|uno?|una", "").replace("one|", "") + ")\\b", "i");
  function amounts(t){
    var s = String(t == null ? "" : t).slice(0, 4000);   // a binder field holds 600 characters; the cap keeps a huge invoice text fast
    MONEY_RX.forEach(function(rx){ s = s.replace(rx, function(m){ var c = m.charAt(0); return /[A-Za-z0-9@$\-\u00a2-\u00a5\u20a0-\u20cf\uff04\uffe0-\uffe6]/.test(c) ? " " : c + " "; }); });
    return s;
  }
  // inv: invoice text, where a money word is cut even with no number near it ("paid in full")
  function scrub(t, names, inv){
    var s = amounts(t), hadMoney = s !== String(t == null ? "" : t).slice(0, 4000);
    s = s.replace(MONEY_WORD, function(m){ return (names || !inv && !hadMoney && !NUMW_RX.test(m)) && !/\d/.test(m) ? m : " "; });
    return s.replace(/\s{2,}/g, " ").replace(/\s+([;,])/g, "$1").replace(/^[\s·;,:\-]+|[\s·;,:\-@]+$/g, "").trim();
  }
  // text that came from an invoice (a row with an invoice source, also one saved before this rule): every bare number that
  // is not a size, a series or part of a model token is cut too, whatever its length ("Oven AB123 for 95"). A person can
  // type the number back on a row they add themselves.
  var UNIT = "(?:series\\b|gpf\\b|gpm\\b|gal(?:lons?)?\\b|inch(?:es)?\\b|\\x22|in\\b(?=\\.?\\s*(?:$|[,;.·)x×|]|by\\b|wide\\b|high\\b|deep\\b|tall\\b))|mm\\b|cm\\b|ft\\b(?!\\s*\\/)|ton\\b|kw\\b|volts?\\b|v\\b|watts?\\b|w\\b(?!\\s*\\/)|btu\\b|amps?\\b|hp\\b|cfm\\b|psi\\b|lbs?\\b|sf\\b|sq\\b)";
  var BARE_RX = new RegExp("(^|[^A-Za-z0-9\\-\\/#.,])(?:(?:at|for|por|a|@)\\s+)?-?\\d[\\d.,]*(?![A-Za-z0-9\\-\\/.,]|\\d|\\s*" + UNIT + ")", "gi");
  // amounts in words with no currency word: "for ninety five", "a mil doscientos". Small single words stay ("two door fridge")
  var BIGW = NWORD.replace(/^.*?\|twenty/, "twenty").replace("|and|", "|").replace("|uno?|una|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|once|doce|trece|catorce|quince", "").replace(/\|y$/, "");
  var WORDAMT_RX = new RegExp("(?:\\b(?:at|for|por|en|a|de)\\s+)?(?:\\b(?:" + NWORD + ")\\b[\\s\\-]+)*\\b(?:" + BIGW + ")\\b(?:[\\s\\-]+(?:" + NWORD + ")\\b)*", "gi");
  var LONE_RX = new RegExp("\\b(?:" + CWORD + ")(?![A-Za-z0-9])", "gi");
  function preNum(s){ return s.replace(/(^|\s)(?:at|for|por|@|=)\s*-?\d[\d.,]*k?(?=$|[\s;,)])/gi, "$1").replace(/\s{2,}/g, " ").trim(); }   // "Ferguson for 1200"
  function scrubInv(t){
    var s = amounts(t).replace(LONE_RX, " ").replace(WORDAMT_RX, " ")
      .replace(/[A-Za-z0-9][A-Za-z0-9\-\/#=]*/g, function(m){ if (!/\d/.test(m) || !/[A-Za-z]/.test(m)) return m; return moneyToken(m, true) && !/^\d{4}K$/.test(m) ? " " : m.replace(/([\/#=]\d+)+$/, ""); })   // 3000K is a light colour
      .replace(/(^|[^A-Za-z0-9.,])\d{1,3}(?:[.,]\d+)?k\b/gi, "$1 ").replace(/(\d)[.,]?-+(?=$|[\s;,)])/g, "$1").replace(/(\d)[.,]+(?=$|[\s;)])/g, "$1")
      .replace(/(^|[^A-Za-z0-9\-\/#.,])\d{4,}\s*(?:inch(?:es)?|in)\b/gi, "$1 ");
    return scrub(s.replace(BARE_RX, function(m, a){ return (a || "") + " "; }), false, true).replace(/\s+(?:at|for|por)$/i, ""); }
  // what a suggestion may show (Codex R7-01): never the invoice's own sentence, only the approved product words, brands,
  // model numbers and sizes found in it, in order, once each. Anything else (a price in any wording) has no way through.
  var WORDS = "refrigerators?|fridges?|freezers?|ranges?|rangetops?|ovens?|wall ovens?|cooktops?|stoves?|microwaves?|dishwashers?|washers?|dryers?|hoods?|wine coolers?|ice makers?|fireplaces?|grills?|warming drawers?|coffee makers?"
    + "|faucets?|toilets?|showers?|shower heads?|shower valves?|tubs?|bathtubs?|sinks?|valves?|trim kits?|trim|disposals?|bidets?|water heaters?|steam|drains?|pumps?"
    + "|windows?|doors?|sliders?|sliding|casement|double[- ]hung|awning|skylights?|garage doors?|heat pumps?|furnaces?|mini[- ]?splits?|boilers?|air handlers?|thermostats?|radiant|hvac|erv|hrv|ventilation|ducts?"
    + "|lights?|light fixtures?|fixtures?|lamps?|switch(?:es)?|dimmers?|panels?|breakers?|led|sconces?|chandeliers?|pendants?|fans?|fire alarms?|smoke detectors?|detectors?|sprinklers?|alarms?|cameras?"
    + "|cabinets?|casework|millwork|vanit(?:y|ies)|countertops?|quartz|granite|marble|slabs?|shower glass|glass|mirrors?|enclosures?|frameless|flooring|hardwood|white oak|walnut|engineered|carpet|lvp|tiles?|grout|backsplash"
    + "|roof|roofing|decking|decks?|stucco|siding|gutters?|insulation|drywall|framing|lumber|trusses|concrete|foundation|excavation|masonry|stone|plaster|paint|painting|stain|hardware|hinges?|locks?|shelving|railings?|stairs?|steel|metal"
    + "|appliances?|equipment|plumbing|electrical|mechanical|landscaping|irrigation|surveying|engineering|architecture|cleaning|delivery|installation|materials|kitchen|bath|bathroom|laundry|gas|electric|induction|dual fuel|built[- ]in|panel[- ]ready|stainless|brass|bronze|nickel|chrome|matte|black|white"
    + "|horno|estufa|refrigerador|congelador|lavavajillas|lavadora|secadora|campana|microondas|chimenea|grifo|llave|inodoro|sanitario|ducha|regadera|tina|ba[nñ]era|lavabo|fregadero|ventanas?|puertas?|calentador|caldera|l[aá]mparas?|interruptor(?:es)?|gabinetes?|encimera|azulejos?|losetas?|pisos?|alfombra|techos?|pintura|vidrio|espejos?|electrodom[eé]sticos|plomer[ií]a|carpinter[ií]a|concreto|entrega|instalaci[oó]n"
    + "|thermador|asko|bosch|miele|sub-?zero|wolf|viking|kitchenaid|whirlpool|gaggenau|fisher (?:&|and) paykel|ge|monogram|samsung|lg|dacor|bertazzoni|brizo|kohler|toto|moen|delta|grohe|hansgrohe|duravit|rohl|marvin|andersen|pella|trustile|sierra pacific|fujitsu|mitsubishi|daikin|lennox|carrier|trane|navien|viessmann|lutron|leviton|schneider|eaton|schlage|emtek|baldwin|velux|trex|series";
  var WORD_RX = new RegExp("(^|[^A-Za-z0-9\\u00c0-\\u024f])(" + WORDS + ")(?![A-Za-z0-9\\u00c0-\\u024f])", "gi");
  function approved(t){
    // words and model numbers are safe wherever they stand; a size only counts when it also survives the full money cut
    var s = amounts(t), full = scrubInv(t), hits = [], seen = {}, m, rx;
    function add(at, text, size){ hits.push({at:at, end:at + text.length, text:text, size:!!size}); }
    rx = new RegExp("(^|[^A-Za-z0-9.,\\-\\/])(\\d+(?:\\.\\d+)?\\s*" + UNIT + ")", "gi");
    while ((m = rx.exec(s))) if (full.indexOf(m[2]) >= 0) add(m.index + m[1].length, m[2], true);
    rx = /[A-Za-z0-9][A-Za-z0-9#\-\/]{4,}/g;
    while ((m = rx.exec(s))){ var tok = m[0].replace(/[\-\/#]+$/, ""); var mm = models(tok, true)[0]; if (mm && tok.toUpperCase().indexOf(mm) === 0) add(m.index, tok.slice(0, mm.length)); }
    WORD_RX.lastIndex = 0;
    while ((m = WORD_RX.exec(s))){ add(m.index + m[1].length, m[2]); WORD_RX.lastIndex = m.index + m[1].length + m[2].length; }
    hits.sort(function(a, b){ return a.at - b.at || b.end - a.end; });
    var out = "", end = -1, last = null;
    hits.forEach(function(h){ var k = h.text.toLowerCase(); if (h.at < end || (seen[k] && !h.size)) return;
      var by = last && last.size && h.size && /^\s*(?:x|×|by)\s*$/i.test(s.slice(last.end, h.at));
      if (seen[k] && !by) return;
      seen[k] = 1; end = h.end; out += (out ? (by ? " x " : " ") : "") + h.text; last = h; });
    return out;
  }
  // a last check used by tests and the PDF: does text still look like money?
  function hasMoney(t){ var s = String(t || "").slice(0, 4000); return MONEY_RX.some(function(rx){ rx.lastIndex = 0; var r = rx.test(s); rx.lastIndex = 0; return r; }) || (function(){ MONEY_WORD.lastIndex = 0; var r = MONEY_WORD.test(s); MONEY_WORD.lastIndex = 0; return r; })(); }
  function invText(inv){ return [inv.category, inv.description].filter(Boolean).map(approved).filter(Boolean).join(" · "); }
  function keyed(rows){ var k = {}; (rows || []).forEach(function(r){ if (r && r.sourceKey) k[r.sourceKey] = r; }); return k; }
  function teamNames(rows){ var k = {}; (rows || []).forEach(function(r){ if (r && r.kind === "team" && r.status !== "dismissed" && r.company) k[norm(r.company)] = 1; }); return k; }
  // products: an invoice whose words carry a model number, or whose category / words name a product trade
  function productSuggestions(invoices, rows){
    var have = keyed(rows), out = [];
    (invoices || []).forEach(function(inv){
      if (!inv || !inv.id || ownCrew(inv.vendor)) return;
      var key = "inv:" + inv.id; if (have[key]) return;
      var text = invText(inv), ms = models(text, true), g = groupOf(text + " " + (inv.vendor || "")), who = preNum(scrub(inv.vendor, true));
      if (!ms.length && g === "Other") return;
      if (!ms.length && !/appliance|fixture|equipment|window|door|fireplace|faucet|toilet|heat pump|light/i.test(text)) return;
      out.push({kind:"product", status:"suggested", sourceKey:key, group:g, item:clean(approved(inv.description) || approved(inv.category) || who, 160), location:"",
        model:ms.join(", "), description:clean(text, 400), supplier:clean(who, 160), serial:"",
        source:{kind:"invoice", id:inv.id, no:clean(inv.invoiceNo, 60), vendor:clean(who, 160), date:clean(inv.invoiceDate, 10)}});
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
      seen[n] = 1; v = preNum(scrub(v, true));
      var scopes = (invoices || []).filter(function(x){ return norm(x.vendor) === n; }).map(function(x){ return clean(approved(x.category) || approved(x.description), 80); }).filter(Boolean);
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
  // file names are printed too: an amount with a currency is cut from them, the rest stays
  function fileName(n){ var s = String(n == null ? "" : n).slice(0, 400); MONEY_RX.slice(0, 3).forEach(function(rx){ s = s.replace(rx, " "); });
    s = s.replace(/\s{2,}/g, " ").replace(/\s+(\.[A-Za-z0-9]+)$/, "$1").trim(); return /^\.[A-Za-z0-9]+$/.test(s) ? "File" + s : s; }
  // a row as saved: only the kind's fields, trimmed; unknown kinds refused
  function tidy(r){
    if (!r || KINDS.indexOf(r.kind) < 0) return null;
    var o = {kind:r.kind, status:r.status === "suggested" || r.status === "dismissed" ? r.status : "confirmed", order:Number(r.order) || 0};
    // a row made from an invoice (its source or key says so): its free text gets the stricter invoice rule, on save and again
    // on the way to the screen and PDF, so a row confirmed before this rule prints clean. Model and serial may be all digits.
    var fromInv = (r.source && r.source.kind === "invoice") || /^(?:inv|vendor):/.test(String(r.sourceKey || ""));
    FIELDS[r.kind].forEach(function(f){
      if (f === "contacts") o.contacts = (Array.isArray(r.contacts) ? r.contacts : []).slice(0, 20).map(function(c){ return {name:clean(scrub(c.name, true), 160), title:clean(scrub(c.title), 160), phone:clean(c.phone, 60), email:clean(c.email, 160)}; });
      else if (f === "inBinder") o.inBinder = !!r.inBinder;
      else if (f === "company" || f === "supplier" || f === "installer" || f === "brand") o[f] = clean(fromInv ? preNum(scrub(r[f], true)) : scrub(r[f], true));
      else if (f === "model") o[f] = clean(scrub(r[f])).split(/,\s*/).map(function(x){ return !fromInv ? x : /[\s=]/.test(x.trim()) ? scrubInv(x) : /[A-Za-z]/.test(x) ? x.replace(/([\/#]\d{3,})+$/, "") : x; }).filter(function(x){ return x && !moneyToken(x.trim(), fromInv) && !(fromInv && /^[\d.,]+(?:k|[.,\-]+)$/i.test(x.trim())); }).join(", ");
      else if (fromInv && (f === "item" || f === "description" || f === "scope" || f === "location" || f === "role" || f === "warranty")) o[f] = clean(scrubInv(r[f]));
      else o[f] = clean(scrub(r[f]));
    });
    if (r.sourceKey) o.sourceKey = clean(r.sourceKey, 200);
    if (r.source && typeof r.source === "object") o.source = {kind:clean(r.source.kind, 20), id:clean(r.source.id, 200), no:clean(r.source.no, 60), vendor:clean(r.source.vendor, 160), date:clean(r.source.date, 10)};
    if (/^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/.test(String(r.createdAt || ""))) o.createdAt = r.createdAt;
    o.files = (Array.isArray(r.files) ? r.files : []).filter(function(f){ return f && /^\/_blob\/[0-9a-f]{32}$/.test(String(f.url || "")); }).slice(0, 30)
      .map(function(f){ return {id:String(f.id || "").slice(0, 32), url:f.url, name:clean(fileName(f.name), 200), contentType:clean(f.contentType, 100), size:Number(f.size) || 0}; });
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
    productSuggestions:productSuggestions, scrub:scrub, scrubInv:scrubInv, approved:approved, hasMoney:hasMoney, teamSuggestions:teamSuggestions, parseContacts:parseContacts, contactsText:contactsText,
    tidy:tidy, model:model, gap:gap};
})();
`;
