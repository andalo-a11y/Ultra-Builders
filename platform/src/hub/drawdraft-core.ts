// "Prepare next draw": the rules, as plain browser JavaScript (owner request 2026-12-09, owner answers 2026-12-09).
// The same text runs in the Project Hub page (src/hub/drawdraft.ts) and in the unit tests
// (scripts/drawdraft.test.mjs), so what is tested is exactly what runs. Plain ES5-style code inside String.raw:
// no backticks and no dollar-brace in it (backslashes are written once).
//
// What it decides, for one project:
//   - the last draw that went OUT (status submitted or funded; drafts never count) and its cutoff date
//     (the date it was sent; if that is blank, the latest invoice date on it);
//   - which bills go on the next draw: every bill not on any draw, dated after the cutoff ("new"), plus
//     earlier bills that never made it onto a draw ("earlier", flagged so Nicole looks at them);
//   - EAS Framing: Ultra payroll (never a sub in A/P or audits), but their invoices ARE billed to the client on
//     draws, in the "Framing / GC Labor" section like the past 225 N Willow sheets (owner 2026-12-09);
//   - which bills are left off and why: statement vendors, our own company, owner-direct, on hold, personal,
//     already billed, retainage, a possible duplicate of a bill already on a sent draw, listed twice, or already
//     on another draft;
//   - our own crew's labor from the time clock (approved entries of THIS project, cutoff -> billing date): one line
//     per person, in the same "Framing / GC Labor" section. Per-person lines and hours are office-only (owner,
//     admin, office): they come live from /api/hub/draw-labor and are never stored on the draft, which keeps
//     only totals (laborTotal, laborHours, laborPeople, laborOpen) that field staff with the money switch may see;
//     a line is hours x the project's BILLING rate for the trade Nicole picks for that person. There is no default rate
//     (owner 2026-12-10: $25-40/h is what we PAY crew, not what we bill; real sheets billed Carpentry $75 / General $50 /
//     Cleaning $50, 306 N Willow $60): a blank rate or no trade = Needs input, never guessed;
//   - the contractor's fee %: the project's setting, else the company default 12% (owner 2026-12-09);
//   - the cumulative sheet like our past sheets: every past draw's lines listed, only this draw's lines with amounts;
//   - grouping, order and totals.
// Words for the panel are in English and Spanish (WORDS). The sheet and backup PDF stay in English (client-facing).
export const DRAW_CORE_JS = String.raw`
var DD = (function(){
  "use strict";
  // Sections of our draw sheet, in order (306 N Willow Draw 25 and 225 N Willow Draw 23 cover sheets, Nov-Dec 2026).
  var STANDARD_SECTIONS = ["Operating Expenses","Plans, Permits, Fees, Testing & Inspections","Demolition, Site Preparation, Earthwork & Utilities",
    "Foundation, Flatwork, Waterproofing & Paving","Timber & Framing","Framing / GC Labor","Roofing, Waterproofing & Snow Regulation","Stone Work/Masonry",
    "Steelwork","Insulation","Cabinetry, Vanities & Hardware","Tile","Flooring, Stairs & Woodwork","Countertops & Backsplash",
    "Exterior Doors, Windows & Hardware","Exterior Siding, Soffit & Facia","Interior Doors & Hardware","Interior Trim","Fireplaces","Glass",
    "Appliances","Mechanical HVAC","Plumbing & Heating","Electrical","Low Voltage Wiring/Automated Systems","Fire Suppression",
    "Interior Finishes, Paint, Stain & Final Clean","Equipment Rentals","Landscaping & Amenities","Materials","Change Orders"];
  var TO_PLACE = "To place (pick a section)";
  var PAST_UNPLACED = "Earlier draws (section not set)";
  // EAS Framing bills and our crew's time-clock lines share one section, named like the past 225 N Willow sheets
  // (owner 2026-12-09). A project category called "GC Labor" or "Framing / GC Labor" is that section.
  var LABOR = {id:"labor", name:"Framing / GC Labor"};
  var LABOR_RE = /^(framing\s*\/\s*)?gc\s*labor$/i;
  var OLD_LABOR_IDS = ["labor:crew", "labor:eas", "std:GC Labor"];
  var CREW_TOTAL = "Crew labor (office only)";
  // Company default fee % (owner 2026-12-09). Billing rates have NO default (owner 2026-12-10): each project sets its own
  // contract rates (project.drawSettings.laborRates); blank = Needs input.
  var DEFAULTS = {feePct:12, rates:{}};
  var TRADES = ["carpentry","framing","general","trim","cleaning"];
  var EAS = /\beas(\s+framing)?\b/i;
  // Never a bill on a draw: billed to us by monthly statement (RULES 3.6).
  var LEFT_OFF = [
    {re:/builders?\s*first\s*source|\bbfs\b/i, k:"r.statement", v:{who:"Builders FirstSource"}},
    {re:/\bace\s*hardware\b/i, k:"r.statement", v:{who:"Ace Hardware"}}
  ];

  // ---- words (panel only; en + es) ----
  var WORDS = {
    en:{
      "r.statement":"{who} is billed by monthly statement", "r.own":"Our own company's invoice (labor/PM go in as lines you enter)",
      "r.ownerDirect":"Owner-direct: the owner pays this vendor", "r.retainage":"Retainage: add it when it is released",
      "r.hold":"On hold (billing status Holding)", "r.personal":"Personal (billing status)", "r.othersub":"Paid by another sub (billing status)",
      "r.billed":"Billing status says it was already billed to the client", "r.supOld":"Supplier invoice over 60 days old with nothing owed (ignored, owner 2026-12-09)", "r.dup":"Possible duplicate of {who} already on {draw}",
      "r.twice":"Listed twice in the Hub (same vendor and number as another bill)", "r.onDraft":"Already on draft {draw}",
      "r.hand":"Added by hand. Left off because: {why}", "r.handOnly":"Added by hand",
      "n.earlier":"Dated {date}, before {draw} went out ({cutoff}), and not on any draw: check it wasn't billed another way",
      "n.noDate":"No invoice date: check which draw it belongs to", "n.noFile":"No invoice file in the Hub: the backup will be missing it",
      "n.noAmount":"No amount", "n.bid":"The number looks like a quote/bid: make sure it is an invoice",
      "n.eas":"EAS Framing: our payroll crew, billed to the client as labor (not a sub)",
      "w.noSent":"No draw has been sent for this project yet, so every bill not on a draw is included.",
      "w.hand":"{draw} is a draft someone started by hand; its bills are left off this one.",
      "q.date":"Invoice / billing date", "q.client":"Client block (name and address as on the sheet)", "q.terms":"Payment terms line",
      "q.section":"Section for {what}", "q.amount":"Amount for {what}", "q.line":"At least one line", "q.fee":"Contractor's fee %",
      "q.trade":"Trade (carpentry / framing / general / trim / cleaning) for {name}: sets the billing rate", "q.tradeN":"Crew: {n} person(s) still need a trade (office)", "q.rate":"Billing rate per hour for {trade} on this project (the contract rate; no default)",
      "q.unapproved":"{n} time entries ({h} h) in this period are not approved yet: approve them in Time review, then reload the hours (they stay off until then)",
      "q.office":"Crew hours: only owner, admin or office can load them from the time clock", "q.labor":"Crew hours not loaded yet (press Load crew hours)",
      "t.carpentry":"Carpentry", "t.framing":"Framing", "t.general":"General", "t.trim":"Trim", "t.cleaning":"Cleaning",
      "ui.btn":"Prepare next draw", "ui.prep":"Prepare {draw}", "ui.close":"Close",
      "ui.lastIs":"The last draw that went out is {draw}, sent {date}. Bills dated after it go on the next draw; earlier bills that were never on a draw are added too and marked Earlier.",
      "ui.noneYet":"No draw has gone out for this project yet: every bill not on a draw is included.",
      "ui.noNew":"No new bills since the last draw.", "ui.leftOff":"Left off ({n})", "ui.addAnyway":"Add anyway", "ui.add":"Add", "ui.remove":"Remove",
      "ui.createBanner":"This makes a draft draw for Nicole to check and links these bills to it. Nothing is sent.",
      "ui.cancel":"Cancel", "ui.create":"Create the draft", "ui.draft":"Draft — for Nicole", "ui.ready":"Ready for Nicole to send",
      "ui.basis":"Bills after {draw} (sent {date}), plus earlier bills never billed (marked Earlier).", "ui.basisNone":"No draw has gone out yet: every bill not on a draw.",
      "ui.preparedOn":"Prepared {date}", "ui.by":"by {name}",
      "ui.banner":"Nothing here is sent. Check every line, then email the draw yourself and set it to Submitted in Loan Draws.",
      "ui.needs":"Needs input", "ui.no":"Draw number", "ui.bdate":"Invoice / billing date", "ui.fee":"Contractor's fee %",
      "ui.feeHint":"Project's fee: {pct}% ({src})", "ui.feeProject":"set for this project", "ui.feeDefault":"company default",
      "ui.oneOff":"Only this draw (keep the project's {pct}%)", "ui.ret":"Retainer credit ($)", "ui.client":"Client block (as on the sheet)",
      "ui.scope":"Scope", "ui.terms":"Payment terms line", "ui.termsPh":"e.g. PAYMENT TERMS: DUE IN 14 DAYS",
      "ui.service":"Overview of service", "ui.invNo":"Invoice #", "ui.section":"Section", "ui.pick":"Pick a section…", "ui.noLines":"No lines yet.",
      "ui.earlier":"Earlier", "ui.unlinked":"No longer linked to this draft", "ui.entered":"(you entered)", "ui.past":"on {draw}",
      "ui.addLine":"Add a line you enter", "ui.addLineHint":"(project management, insurance, materials, cleaning: the amounts come from you)",
      "ui.addLinePh":"e.g. Project Management/Administration (5 weeks)", "ui.desc":"Description", "ui.amount":"Amount", "ui.addBtn":"Add line",
      "ui.hard":"Hard costs", "ui.feeLine":"Contractor's fee ({pct}%)", "ui.retLine":"Retainer credited", "ui.total":"Total",
      "ui.arrived":"Not on this draft yet ({n})", "ui.arrivedHint":"bills that came in since it was prepared, or that you removed", "ui.youRemoved":"(you removed it)",
      "ui.xlsx":"Download sheet (Excel)", "ui.pdf":"Download sheet (PDF)", "ui.backup":"Download supporting invoices (PDF)",
      "ui.unready":"Back to draft", "ui.delete":"Delete draft", "ui.deleteAgain":"Press again to delete", "ui.markReady":"Mark ready", "ui.fillFirst":"Fill in the Needs input list first",
      "ui.nowStatus":"This draw is now marked {status} in Loan Draws, so it is no longer a draft here.",
      "ui.crew":"Crew labor from the time clock", "ui.crewHint":"approved hours {from} → {to}, one line per person: hours × the rate for the trade you pick",
      "ui.loadCrew":"Load crew hours", "ui.person":"Person", "ui.hours":"Hours", "ui.trade":"Trade", "ui.rate":"Rate", "ui.pickTrade":"Pick a trade…",
      "ui.noCrew":"No approved crew hours in this period.", "ui.rates":"This project's hourly rates", "ui.cumulative":"Sheet lists every earlier draw's lines (amounts only on this draw)",
      "ui.crewOffice":"Crew labor (office only)", "ui.crewOfficeHint":"per-person hours are seen only by owner, admin and office; the total is on the sheet",
      "ui.notProject":"Not on a project", "ui.notProjectHint":"the same people's “Other location” hours in this period (shop, office, store runs). Not billed on this draw; for the office to review",
      "ui.place":"Where", "ui.day":"Day", "ui.unapproved":"not approved yet",
      "toast.removed":"Removed from the draft. The bill is unchanged.", "toast.added":"Added to the draft.", "toast.onOther":"That bill is already on {draw}.",
      "toast.enter":"Enter a description and an amount.", "toast.ready":"Marked ready. Send it yourself, then set it to Submitted in Loan Draws.",
      "toast.deleted":"Draft deleted. Its bills are unchanged and off any draw again.", "toast.made":"Draft {draw} prepared with {n} bill(s). Nothing was sent.",
      "toast.fail":"Couldn't prepare the draft: {msg}", "toast.saved":"Saved {name}", "toast.saveFail":"Couldn't save: {msg}",
      "toast.pdfFail":"Couldn't make the PDF: {msg}", "toast.missing":"{n} invoice file(s) missing; a page in the PDF names each one.",
      "toast.crew":"Crew hours loaded: {n} person(s).", "toast.crewFail":"Couldn't load crew hours: {msg}", "toast.adding":"Adding {k} of {n}…"
    },
    es:{
      "r.statement":"{who} se cobra por estado de cuenta mensual", "r.own":"Factura de nuestra propia empresa (mano de obra/PM van como líneas que usted escribe)",
      "r.ownerDirect":"Pago directo del dueño: el dueño le paga a este proveedor", "r.retainage":"Retención: agréguela cuando se libere",
      "r.hold":"En espera (estado de cobro: en espera)", "r.personal":"Personal (estado de cobro)", "r.othersub":"La pagó otro subcontratista (estado de cobro)", "r.supOld":"Factura de proveedor de más de 60 días sin saldo (se ignora, dueño 2026-12-09)",
      "r.billed":"El estado de cobro dice que ya se le cobró al cliente", "r.dup":"Posible duplicado de {who} que ya está en {draw}",
      "r.twice":"Aparece dos veces en el Hub (mismo proveedor y número que otra factura)", "r.onDraft":"Ya está en el borrador {draw}",
      "r.hand":"Agregada a mano. Se había dejado fuera porque: {why}", "r.handOnly":"Agregada a mano",
      "n.earlier":"Fechada {date}, antes de que saliera {draw} ({cutoff}), y no está en ningún cobro: revise que no se cobró de otra forma",
      "n.noDate":"Sin fecha de factura: revise a qué cobro pertenece", "n.noFile":"No hay archivo de la factura en el Hub: faltará en el respaldo",
      "n.noAmount":"Sin monto", "n.bid":"El número parece una cotización: asegúrese de que sea una factura",
      "n.eas":"EAS Framing: nuestra cuadrilla en nómina, se cobra al cliente como mano de obra (no es subcontratista)",
      "w.noSent":"Todavía no se ha enviado ningún cobro de este proyecto, así que se incluye toda factura que no esté en un cobro.",
      "w.hand":"{draw} es un borrador que alguien empezó a mano; sus facturas quedan fuera de este.",
      "q.date":"Fecha de la factura / del cobro", "q.client":"Datos del cliente (nombre y dirección como en la hoja)", "q.terms":"Línea de condiciones de pago",
      "q.section":"Sección para {what}", "q.amount":"Monto para {what}", "q.line":"Al menos una línea", "q.fee":"% de honorarios del contratista",
      "q.trade":"Oficio (carpintería / estructura / general / acabados / limpieza) de {name}: define la tarifa de cobro", "q.tradeN":"Cuadrilla: falta el oficio de {n} persona(s) (oficina)", "q.rate":"Tarifa de cobro por hora de {trade} en este proyecto (la del contrato; no hay valor por defecto)",
      "q.unapproved":"{n} registros de horas ({h} h) de este periodo no están aprobados: apruébelos en Revisión de horas y vuelva a cargar las horas (hasta entonces quedan fuera)",
      "q.office":"Horas de la cuadrilla: solo el dueño, administración u oficina pueden cargarlas del reloj", "q.labor":"Horas de la cuadrilla sin cargar (pulse Cargar horas)",
      "t.carpentry":"Carpintería", "t.framing":"Estructura", "t.general":"General", "t.trim":"Acabados", "t.cleaning":"Limpieza",
      "ui.btn":"Preparar el siguiente cobro", "ui.prep":"Preparar {draw}", "ui.close":"Cerrar",
      "ui.lastIs":"El último cobro que salió es {draw}, enviado el {date}. Las facturas con fecha posterior van en el siguiente cobro; las anteriores que nunca estuvieron en un cobro también se agregan, marcadas Anterior.",
      "ui.noneYet":"Todavía no ha salido ningún cobro de este proyecto: se incluye toda factura que no esté en un cobro.",
      "ui.noNew":"No hay facturas nuevas desde el último cobro.", "ui.leftOff":"Fuera ({n})", "ui.addAnyway":"Agregar de todos modos", "ui.add":"Agregar", "ui.remove":"Quitar",
      "ui.createBanner":"Esto crea un borrador de cobro para que Nicole lo revise y le liga estas facturas. No se envía nada.",
      "ui.cancel":"Cancelar", "ui.create":"Crear el borrador", "ui.draft":"Borrador — para Nicole", "ui.ready":"Listo para que Nicole lo envíe",
      "ui.basis":"Facturas después de {draw} (enviado el {date}), más las anteriores nunca cobradas (marcadas Anterior).", "ui.basisNone":"Todavía no ha salido ningún cobro: toda factura que no esté en un cobro.",
      "ui.preparedOn":"Preparado el {date}", "ui.by":"por {name}",
      "ui.banner":"Aquí no se envía nada. Revise cada línea, envíe usted el cobro por correo y póngalo como Enviado en Cobros del préstamo.",
      "ui.needs":"Falta información", "ui.no":"Número de cobro", "ui.bdate":"Fecha de la factura / del cobro", "ui.fee":"% de honorarios del contratista",
      "ui.feeHint":"Honorarios del proyecto: {pct}% ({src})", "ui.feeProject":"fijado para este proyecto", "ui.feeDefault":"valor de la empresa",
      "ui.oneOff":"Solo este cobro (mantener el {pct}% del proyecto)", "ui.ret":"Crédito del anticipo ($)", "ui.client":"Datos del cliente (como en la hoja)",
      "ui.scope":"Alcance", "ui.terms":"Línea de condiciones de pago", "ui.termsPh":"p. ej. PAYMENT TERMS: DUE IN 14 DAYS",
      "ui.service":"Descripción del servicio", "ui.invNo":"Factura #", "ui.section":"Sección", "ui.pick":"Elija una sección…", "ui.noLines":"Todavía no hay líneas.",
      "ui.earlier":"Anterior", "ui.unlinked":"Ya no está ligada a este borrador", "ui.entered":"(la escribió usted)", "ui.past":"en {draw}",
      "ui.addLine":"Agregar una línea que usted escribe", "ui.addLineHint":"(administración del proyecto, seguro, materiales, limpieza: los montos los pone usted)",
      "ui.addLinePh":"p. ej. Project Management/Administration (5 weeks)", "ui.desc":"Descripción", "ui.amount":"Monto", "ui.addBtn":"Agregar línea",
      "ui.hard":"Costos directos", "ui.feeLine":"Honorarios del contratista ({pct}%)", "ui.retLine":"Anticipo acreditado", "ui.total":"Total",
      "ui.arrived":"Todavía no están en este borrador ({n})", "ui.arrivedHint":"facturas que llegaron después de prepararlo, o que usted quitó", "ui.youRemoved":"(usted la quitó)",
      "ui.xlsx":"Descargar hoja (Excel)", "ui.pdf":"Descargar hoja (PDF)", "ui.backup":"Descargar facturas de respaldo (PDF)",
      "ui.unready":"Volver a borrador", "ui.delete":"Borrar borrador", "ui.deleteAgain":"Pulse otra vez para borrar", "ui.markReady":"Marcar como listo", "ui.fillFirst":"Primero complete la lista de Falta información",
      "ui.nowStatus":"Este cobro ahora está marcado {status} en Cobros del préstamo, así que ya no es un borrador aquí.",
      "ui.crew":"Mano de obra de la cuadrilla (reloj de horas)", "ui.crewHint":"horas aprobadas {from} → {to}, una línea por persona: horas × la tarifa del oficio que elija",
      "ui.loadCrew":"Cargar horas", "ui.person":"Persona", "ui.hours":"Horas", "ui.trade":"Oficio", "ui.rate":"Tarifa", "ui.pickTrade":"Elija un oficio…",
      "ui.noCrew":"No hay horas aprobadas de la cuadrilla en este periodo.", "ui.rates":"Tarifas por hora de este proyecto", "ui.cumulative":"La hoja lista las líneas de todos los cobros anteriores (montos solo en este cobro)",
      "ui.crewOffice":"Mano de obra de la cuadrilla (solo oficina)", "ui.crewOfficeHint":"las horas por persona solo las ven el dueño, administración y oficina; el total va en la hoja",
      "ui.notProject":"No es de una obra", "ui.notProjectHint":"horas en “Otro lugar” de las mismas personas en este periodo (taller, oficina, tienda). No se cobran en este cobro; para que la oficina las revise",
      "ui.place":"Dónde", "ui.day":"Día", "ui.unapproved":"aún sin aprobar",
      "toast.removed":"Se quitó del borrador. La factura no cambia.", "toast.added":"Se agregó al borrador.", "toast.onOther":"Esa factura ya está en {draw}.",
      "toast.enter":"Escriba una descripción y un monto.", "toast.ready":"Marcado como listo. Envíelo usted y luego póngalo como Enviado en Cobros del préstamo.",
      "toast.deleted":"Borrador borrado. Sus facturas no cambian y quedan fuera de todo cobro.", "toast.made":"Borrador {draw} preparado con {n} factura(s). No se envió nada.",
      "toast.fail":"No se pudo preparar el borrador: {msg}", "toast.saved":"Se guardó {name}", "toast.saveFail":"No se pudo guardar: {msg}",
      "toast.pdfFail":"No se pudo hacer el PDF: {msg}", "toast.missing":"Faltan {n} archivo(s) de factura; una página del PDF nombra cada uno.",
      "toast.crew":"Horas cargadas: {n} persona(s).", "toast.crewFail":"No se pudieron cargar las horas: {msg}", "toast.adding":"Agregando {k} de {n}…"
    }
  };
  function T(lang, k, v){
    var w = (WORDS[lang] && WORDS[lang][k] != null) ? WORDS[lang][k] : (WORDS.en[k] != null ? WORDS.en[k] : k);
    return v ? String(w).replace(/\{(\w+)\}/g, function(m, x){ return v[x] != null ? String(v[x]) : m; }) : w;
  }
  function say(lang, c){ return c ? T(lang, c.k, c.v) : ""; }

  var ALIAS = [[/chavez\s+(masonry|excavation)/i, "chavez"], [/^high\s+mesa\b/i, "high mesa"]];
  function vkey(v){
    var s = String(v == null ? "" : v);
    for (var i = 0; i < ALIAS.length; i++) if (ALIAS[i][0].test(s)) return ALIAS[i][1];
    return s.toLowerCase().replace(/[.,'’]/g, "").replace(/\b(inc|llc|co|corp|ltd|company)\b/g, "").replace(/\s+/g, " ").trim();
  }
  // Whole invoice number: "INV #0123" = "123"; numbers that only start the same are different invoices.
  function ref(r){
    return String(r == null ? "" : r).toLowerCase().trim().replace(/^(invoice|inv|bill|no|number|ref)\b[\s.:#-]*/, "").replace(/^#+/, "").replace(/[^a-z0-9]/g, "").replace(/^0+(?=\d)/, "");
  }
  function cents(v){ var n = Number(v); return isFinite(n) ? Math.round(n * 100) : 0; }
  function isEas(vendor){ return EAS.test(vendor || ""); }
  function leftOffCode(vendor){ for (var i = 0; i < LEFT_OFF.length; i++) if (LEFT_OFF[i].re.test(vendor || "")) return {k:LEFT_OFF[i].k, v:LEFT_OFF[i].v}; return null; }
  function leftOff(vendor){ return say("en", leftOffCode(vendor)); }
  function isOwn(vendor, company){
    var v = vkey(vendor), c = vkey(company || "");
    return !!v && (!!c && (v === c || v.indexOf(c) === 0)) ;
  }
  function sent(d){ return !!d && (d.status === "submitted" || d.status === "funded"); }
  function drawLabel(d){ var n = String(d && d.number != null ? d.number : "").trim(); return /^\d/.test(n) ? "Draw " + n : (n || "Draw"); }
  function numOf(d){ var m = /(\d+)/.exec(String(d.number == null ? "" : d.number)); return m ? +m[1] : 0; }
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
  // Owner 2026-12-09: "ignore anything past 60 days". A supplier invoice (supplierGroup) dated more than 60 days
  // before today (rolling) with nothing still owed never goes on a draft; the import also marks it supplierIgnored.
  // An invoice that still owes money is never ignored.
  function supOwed(i){
    var amt = Number(i.amount) || 0, paid = Number(i.paidAmount) || 0;
    if (amt > 0 && paid >= amt) return 0;
    if (i.apOff) return 0;
    if (i.apOn) return Number(i.apAmount) || 0;
    return amt - paid;
  }
  function isoDay(d){ return d.getFullYear() + "-" + ("0" + (d.getMonth() + 1)).slice(-2) + "-" + ("0" + d.getDate()).slice(-2); }
  function supOld(i, today){
    if (!String(i.supplierGroup || "").trim() || Math.abs(supOwed(i)) >= 0.005) return false;
    if (i.supplierIgnored === true) return true;
    var t = today ? new Date(String(today).slice(0, 10) + "T12:00:00") : new Date(); t.setDate(t.getDate() - 60);
    return !!i.invoiceDate && String(i.invoiceDate) < isoDay(t);
  }
  function cutoffOf(d, invoices){
    if (!d) return "";
    if (d.requestedDate) return d.requestedDate;
    var on = (invoices || []).filter(function(i){ return i.drawId === d.id; }).map(function(i){ return i.invoiceDate || ""; }).sort();
    return on.length ? on[on.length - 1] : "";
  }
  var NUMWORDS = ["Zero","One","Two","Three","Four","Five","Six","Seven","Eight","Nine","Ten","Eleven","Twelve","Thirteen","Fourteen","Fifteen","Sixteen","Seventeen","Eighteen","Nineteen","Twenty"];
  function word(n){ if (n <= 20) return NUMWORDS[n]; var t = ["","","Twenty","Thirty","Forty","Fifty"][Math.floor(n / 10)]; return t ? t + (n % 10 ? "-" + NUMWORDS[n % 10] : "") : String(n); }
  function wordNum(s){
    s = String(s).replace(/-/g, " ").trim().toLowerCase();
    var tens = {twenty:20, thirty:30, forty:40, fifty:50}, parts = s.split(/\s+/), v = 0;
    for (var i = 0; i < parts.length; i++) {
      if (tens[parts[i]]) v += tens[parts[i]];
      else { var k = NUMWORDS.map(function(w){ return w.toLowerCase(); }).indexOf(parts[i]); if (k < 0) return 0; v += k; }
    }
    return v;
  }
  // The next draw's number: one after the last one sent, written the way the series is written.
  function nextNumber(draws){
    var nums = (draws || []).map(function(d){ return String(d.number == null ? "" : d.number).trim(); });
    // Every draw whose name starts with a number counts ("3", "3 R1", "3A" → 3); a named one ("Retainer") does not.
    var plain = nums.filter(function(n){ return /^\d+/.test(n); }).map(function(n){ return parseInt(n, 10); });
    var last = lastSent(draws);
    var lastNo = last ? String(last.number == null ? "" : last.number).trim() : "";
    if (!last || /^\d+(\s*r\d+)?$/i.test(lastNo)) return (plain.length ? Math.max.apply(null, plain) : 0) + 1;
    var m = /^(.*\bdraw\s+)([a-z-]+(?:\s+[a-z-]+)?|\d+)\b/i.exec(lastNo);
    if (m) {
      var cur = /^\d+$/.test(m[2]) ? +m[2] : wordNum(m[2]);
      if (cur > 0) return m[1] + (/^\d+$/.test(m[2]) ? String(cur + 1) : word(cur + 1));
    }
    return (plain.length ? Math.max.apply(null, plain) : 0) + 1;
  }

  // ---- project settings: fee % and hourly rates (project.drawSettings), else the company defaults ----
  function num(v){ return v !== null && v !== undefined && v !== "" && isFinite(Number(v)) ? Number(v) : null; }
  function settings(project){
    var s = (project && project.drawSettings) || {}, r = s.laborRates || {}, rates = {};
    TRADES.forEach(function(t){ rates[t] = num(r[t]); });   // no default billing rate (owner 2026-12-10)
    return {feePct:num(s.feePct) !== null ? num(s.feePct) : DEFAULTS.feePct, feeFromProject:num(s.feePct) !== null, rates:rates, crewTrade:s.crewTrade || {}};
  }
  // The fee % a draft uses: its own (Nicole's one-off), else the project's, else 12%.
  function feeOf(draft, project){ var own = num(draft && draft.feePct); return own !== null ? own : settings(project).feePct; }

  // ---- sections ----
  function sections(project){
    var c = (project && project.categories) || [];
    var list = c.length ? c.map(function(x){ return {id:x.id, name:x.name}; }) : STANDARD_SECTIONS.map(function(n){ return {id:"std:" + n, name:n}; });
    var at = -1;
    list.forEach(function(s, k){ if (at < 0 && LABOR_RE.test(String(s.name).trim())) at = k; });
    if (at >= 0) list[at] = {id:list[at].id, name:LABOR.name}; else list = list.concat([LABOR]);
    // materials roll up to one sheet line under a "Materials" heading (draw package, owner 2026-12-10)
    if (!list.some(function(x){ return /^materials$/i.test(String(x.name).trim()); })) list = list.concat([{id:"std:Materials", name:"Materials"}]);
    return list;
  }
  function laborId(project){ var secs = sections(project); for (var i = 0; i < secs.length; i++) if (secs[i].name === LABOR.name) return secs[i].id; return LABOR.id; }
  function sectionOf(inv, project, learned){
    if (isEas(inv.vendor)) return laborId(project);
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
  // The files that go in the backup PDF for one bill: every file marked "invoice" (a supplier invoice can be several
  // page pictures, docs/plans/supplier-materials.md), else its first file; never a payment or waiver.
  function invoiceFiles(i){
    var a = (i.attachments || []).filter(function(a){ return a && a.url && a.kind !== "payment" && a.kind !== "waiver"; });
    var inv = a.filter(function(f){ return f.kind === "invoice"; });
    return inv.length ? inv : a.slice(0, 1);
  }
  function line(i, flag, cutoff, project, learned, lastLbl){
    var notes = [];
    if (isEas(i.vendor)) notes.push({k:"n.eas"});
    if (flag === "earlier") notes.push(i.invoiceDate ? {k:"n.earlier", v:{date:i.invoiceDate, draw:lastLbl, cutoff:cutoff}} : {k:"n.noDate"});
    if (!hasFile(i)) notes.push({k:"n.noFile"});
    if (!(cents(i.amount) > 0)) notes.push({k:"n.noAmount"});
    if (/\b(bid|proposal|quote|quotation|estimate)\b/i.test(String(i.invoiceNo || ""))) notes.push({k:"n.bid"});
    return {invoiceId:i.id, vendor:i.vendor || "", invoiceNo:i.invoiceNo || "", invoiceDate:i.invoiceDate || "", amount:cents(i.amount) / 100,
      section:sectionOf(i, project, learned), flag:flag, eas:isEas(i.vendor), notes:notes, note:notes.map(function(n){ return say("en", n); }).join(" · ")};
  }
  // The whole plan for one project. draftId = the app draft being refreshed (its own lines count as "on it", not "on another draw").
  function plan(o){
    var draws = o.draws || [], invoices = o.invoices || [], project = o.project || {}, draftId = o.draftId || "";
    var byId = {}; draws.forEach(function(d){ byId[d.id] = d; });
    var last = lastSent(draws), cutoff = cutoffOf(last, invoices), lastLbl = last ? drawLabel(last) : "the last draw";
    var learned = learn(draws.filter(function(d){ return d.prepared; }));
    var billed = invoices.filter(function(i){ return i.drawId && byId[i.drawId] && sent(byId[i.drawId]); });
    var lines = [], skipped = [], seen = [];
    function skip(i, c){ skipped.push({invoiceId:i.id, vendor:i.vendor, invoiceNo:i.invoiceNo, invoiceDate:i.invoiceDate, amount:cents(i.amount) / 100, code:c, reason:say("en", c)}); }
    var sorted = invoices.slice().sort(function(a, b){ return String(a.invoiceDate || "").localeCompare(String(b.invoiceDate || "")) || String(a.id).localeCompare(String(b.id)); });
    sorted.forEach(function(i){
      var d = i.drawId && byId[i.drawId];
      if (d && d.id !== draftId) {
        if (!sent(d)) skip(i, {k:"r.onDraft", v:{draw:drawLabel(d)}});
        return;   // on a sent draw: billed
      }
      var why = null, bs = i.billStatus || "", txt = String(i.notes || "") + " " + String(i.description || "");
      // a supplier invoice imported one by one (docs/plans/supplier-materials.md) is billed like any bill; the monthly
      // statement rule is only for the old one-line statement records
      why = String(i.supplierGroup || "").trim() ? null : leftOffCode(i.vendor);
      if (!why && supOld(i, o.today)) why = {k:"r.supOld"};
      if (!why) {
        if (isOwn(i.vendor, o.company)) why = {k:"r.own"};
        else if (/owner[- ]direct/i.test(txt)) why = {k:"r.ownerDirect"};
        else if (i.retainage) why = {k:"r.retainage"};
        else if (bs === "hold") why = {k:"r.hold"};
        else if (bs === "personal") why = {k:"r.personal"};
        else if (bs === "othersub") why = {k:"r.othersub"};
        else if (bs === "paid" || bs === "open") why = {k:"r.billed"};
      }
      if (!why) {
        var dup = billed.filter(function(b){ return vkey(b.vendor) === vkey(i.vendor) && ((ref(b.invoiceNo) && ref(b.invoiceNo) === ref(i.invoiceNo)) ||
          (cents(b.amount) === cents(i.amount) && (b.invoiceDate || "") === (i.invoiceDate || ""))); })[0];
        if (dup) why = {k:"r.dup", v:{who:(dup.vendor || "") + (dup.invoiceNo ? " #" + dup.invoiceNo : ""), draw:drawLabel(byId[dup.drawId])}};
      }
      if (!why) {
        var twice = seen.filter(function(s){ return vkey(s.vendor) === vkey(i.vendor) && ((ref(s.invoiceNo) && ref(s.invoiceNo) === ref(i.invoiceNo)) ||
          (!ref(s.invoiceNo) && !ref(i.invoiceNo) && cents(s.amount) === cents(i.amount) && (s.invoiceDate || "") === (i.invoiceDate || ""))); })[0];
        if (twice) why = {k:"r.twice"};
      }
      if (why) { skip(i, why); return; }
      seen.push(i);
      // a supplier invoice dated ON the draw day was not on that draw (owner 2026-12-09): it is new on the next one
      var onDay = !!String(i.supplierGroup || "").trim() && !!cutoff && (i.invoiceDate || "") === cutoff;
      var flag = cutoff && ((i.invoiceDate || "") > cutoff || onDay) ? "new" : (last ? "earlier" : "new");
      lines.push(line(i, flag, cutoff, project, learned, lastLbl));
    });
    var warn = [];
    if (!last) warn.push({k:"w.noSent"});
    draws.forEach(function(d){ if (!sent(d) && d.id !== draftId && !d.prepared) warn.push({k:"w.hand", v:{draw:drawLabel(d)}}); });
    return {last:last ? {id:last.id, number:last.number, label:lastLbl, sentDate:last.requestedDate || ""} : null, cutoff:cutoff, lines:lines, skipped:skipped,
      warnCodes:warn, warnings:warn.map(function(c){ return say("en", c); }), number:nextNumber(draws)};
  }

  // ---- crew labor from the time clock ----
  // entries: [{userId, name, minutes, approved}] (closed shifts of this project in the period, from /api/hub/draw-labor).
  // prev: the draft's current labor lines (Nicole's trade picks stay). One line per person, approved hours only.
  function laborLines(entries, project, prev){
    var st = settings(project), by = {}, order = [], unapproved = {n:0, minutes:0};
    var picked = {}; (prev || []).forEach(function(p){ if (p.trade) picked[p.userId] = p.trade; });
    (entries || []).forEach(function(e){
      if (!e.approved) { unapproved.n++; unapproved.minutes += Number(e.minutes) || 0; return; }
      if (!by[e.userId]) { by[e.userId] = {userId:e.userId, name:e.name || "Someone", minutes:0, entries:0}; order.push(e.userId); }
      by[e.userId].minutes += Number(e.minutes) || 0; by[e.userId].entries++;
    });
    var people = order.map(function(id){ var p = by[id]; return priced({userId:id, name:p.name, minutes:Math.round(p.minutes), entries:p.entries, trade:picked[id] || st.crewTrade[id] || ""}, st); })
      .sort(function(a, b){ return a.name.localeCompare(b.name); });
    return {people:people, unapproved:{n:unapproved.n, hours:Math.round(unapproved.minutes / 60 * 100) / 100}};
  }
  function priced(p, st){
    var hours = Math.round((Number(p.minutes) || 0) / 60 * 100) / 100;
    var rate = p.trade && TRADES.indexOf(p.trade) >= 0 ? st.rates[p.trade] : null;
    var out = {userId:p.userId, name:p.name, minutes:p.minutes, entries:p.entries, trade:p.trade || "", hours:hours, rate:rate,
      amount:rate === null || rate === undefined ? null : Math.round(hours * rate * 100) / 100};
    return out;
  }
  // What the draft may keep about the crew (field staff with the money switch can read drafts): totals only.
  function laborSummary(people){
    var total = 0, minutes = 0, open = 0;
    (people || []).forEach(function(p){ minutes += Number(p.minutes) || 0; if (p.amount === null || p.amount === undefined) open++; else total += cents(p.amount); });
    return {laborTotal:total / 100, laborHours:Math.round(minutes / 60 * 100) / 100, laborPeople:(people || []).length, laborOpen:open};
  }
  // The single line non-office staff see in place of the per-person lines.
  function crewTotalLine(draft){ var t = num(draft && draft.laborTotal); return t ? [{name:CREW_TOTAL, amount:t, total:true}] : []; }
  function reprice(labor, project){ var st = settings(project); return (labor || []).map(function(p){ return priced(p, st); }); }
  function laborLabel(p){ return p.name + " — " + p.hours.toFixed(2) + " h × $" + (p.rate === null ? "?" : Number(p.rate).toFixed(2)) + "/h" + (p.trade ? " (" + T("en", "t." + p.trade) + ")" : ""); }

  // ---- cumulative sheet: every earlier draw's lines (no amounts) ----
  function history(o){
    var draws = o.draws || [], invoices = o.invoices || [], project = o.project || {};
    var byId = {}; draws.forEach(function(d){ byId[d.id] = d; });
    var learned = learn(draws.filter(function(d){ return d.prepared; }));
    (o.current || []).forEach(function(l){ if (l.section && !learned[vkey(l.vendor)]) learned[vkey(l.vendor)] = l.section; });
    var sentDraws = draws.filter(function(d){ return sent(d) && d.id !== o.draftId; });
    var rank = {}; sentDraws.slice().sort(function(a, b){ return String(a.requestedDate || "").localeCompare(String(b.requestedDate || "")) || numOf(a) - numOf(b); }).forEach(function(d, k){ rank[d.id] = k; });
    var out = [];
    invoices.forEach(function(i){
      var d = i.drawId && byId[i.drawId];
      if (!d || !sent(d) || d.id === o.draftId) return;
      out.push({kind:"past", rank:rank[d.id], line:{vendor:i.vendor || "", invoiceDate:i.invoiceDate || "", invoiceNo:i.invoiceNo || "", section:sectionOf(i, project, learned), draw:drawLabel(d)}});
    });
    sentDraws.forEach(function(d){
      if (!d.prepared) return;
      (d.extra || []).forEach(function(x){ out.push({kind:"past", rank:rank[d.id], line:{label:x.label, section:x.section || "", draw:drawLabel(d)}}); });
      if (num(d.laborTotal)) out.push({kind:"past", rank:rank[d.id], line:{label:"Crew labor (time clock)", section:laborId(project), draw:drawLabel(d)}});
    });
    return out;
  }

  // Sheet order: sections in order; within a section earlier draws' lines first, then this draw's bills (vendor, date),
  // crew labor, then the lines Nicole entered. Unplaced earlier lines, then "To place", come before Materials.
  function group(lines, extra, project, past, labor){
    var secs = sections(project), order = {}, names = {};
    secs.forEach(function(s, k){ order[s.id] = k; names[s.id] = s.name; });
    var mat = secs.filter(function(s){ return /^materials$/i.test(s.name); })[0];
    var lab = laborId(project), buckets = {};
    function add(id, item, isPast){
      if (OLD_LABOR_IDS.indexOf(id) >= 0) id = lab;
      var key = id && order[id] != null ? id : (isPast ? "past:" : ""); (buckets[key] = buckets[key] || []).push(item);
    }
    (past || []).forEach(function(p){ add(p.line.section, p, true); });
    (lines || []).forEach(function(l){ add(l.section, {kind:"bill", line:l}); });
    (labor || []).forEach(function(p){ add(lab, {kind:"labor", line:p}); });
    (extra || []).forEach(function(x){ add(x.section, {kind:"extra", line:x}); });
    var KR = {past:0, bill:1, labor:2, extra:3};
    var keys = Object.keys(buckets).sort(function(a, b){
      function r(k){ if (k === "past:") return secs.length - 0.75; if (k === "") return secs.length - 0.5; if (mat && k === mat.id) return secs.length + 1; return order[k]; }
      return r(a) - r(b);
    });
    return keys.map(function(k){
      var items = buckets[k].sort(function(a, b){
        if (a.kind !== b.kind) return KR[a.kind] - KR[b.kind];
        if (a.kind === "past") return (a.rank || 0) - (b.rank || 0) || String(a.line.vendor || a.line.label || "").localeCompare(String(b.line.vendor || b.line.label || "")) || String(a.line.invoiceDate || "").localeCompare(String(b.line.invoiceDate || ""));
        if (a.kind === "bill") return vkey(a.line.vendor).localeCompare(vkey(b.line.vendor)) || String(a.line.invoiceDate).localeCompare(String(b.line.invoiceDate));
        if (a.kind === "labor") return String(a.line.name).localeCompare(String(b.line.name));
        return 0;
      });
      return {id:k, name:k === "past:" ? PAST_UNPLACED : k ? names[k] : TO_PLACE, materials:!!(mat && k === mat.id), labor:k === lab,
        eas:k === lab && items.some(function(it){ return it.kind === "bill" && isEas(it.line.vendor); }), crew:k === lab && items.some(function(it){ return it.kind === "labor"; }), items:items};
    });
  }
  function totals(lines, extra, feePct, retainer, labor){
    var hard = 0;
    (lines || []).forEach(function(l){ hard += cents(l.amount); });
    (extra || []).forEach(function(x){ hard += cents(x.amount); });
    (labor || []).forEach(function(p){ if (p.amount !== null && p.amount !== undefined) hard += cents(p.amount); });
    var f = num(feePct);
    var fee = f !== null ? Math.round(hard * f / 100) : null;
    var ret = cents(retainer || 0);
    return {hard:hard / 100, fee:fee === null ? null : fee / 100, retainer:ret / 100, total:fee === null ? null : (hard + fee - ret) / 100};
  }
  // What Nicole still has to fill in before the draft can be marked ready (codes; say() turns them into words).
  // labor: the live per-person lines (office only); without them the draft's counts are used (laborOpen, laborPeople).
  function needCodes(draft, project, labor){
    var n = [];
    if (feeOf(draft, project) === null) n.push({k:"q.fee"});
    if (!draft.billingDate) n.push({k:"q.date"});
    if (!String(draft.client || "").trim()) n.push({k:"q.client"});
    if (!String(draft.terms || "").trim()) n.push({k:"q.terms"});
    (draft.lines || []).forEach(function(l){ if (!l.section) n.push({k:"q.section", v:{what:l.vendor + (l.invoiceNo ? " #" + l.invoiceNo : "")}}); });
    (draft.extra || []).forEach(function(x){ if (!(cents(x.amount) !== 0)) n.push({k:"q.amount", v:{what:x.label || "a line you added"}}); });
    if (labor) labor.forEach(function(p){ if (!p.trade) n.push({k:"q.trade", v:{name:p.name}}); else if (p.rate === null || p.rate === undefined) n.push({k:"q.rate", v:{trade:p.trade}}); });
    else if (num(draft.laborOpen)) n.push({k:"q.tradeN", v:{n:num(draft.laborOpen)}});
    if (draft.laborState === "office") n.push({k:"q.office"});
    else if (draft.laborState !== "loaded") n.push({k:"q.labor"});
    if (draft.laborUnapproved && draft.laborUnapproved.n > 0) n.push({k:"q.unapproved", v:{n:draft.laborUnapproved.n, h:draft.laborUnapproved.hours}});
    if (!(draft.lines || []).length && !(draft.extra || []).length && !(labor ? labor.length : num(draft.laborPeople))) n.push({k:"q.line"});
    return n;
  }
  function needs(draft, project, lang, labor){ return needCodes(draft, project, labor).map(function(c){ return say(lang || "en", c); }); }
  function mmddyyyy(iso){ var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || ""); return m ? m[2] + m[3] + m[1] : ""; }
  function lineLabel(l){ return String(l.vendor || "").trim() + (l.invoiceDate ? " " + mmddyyyy(l.invoiceDate) : ""); }
  function safeName(s){ return String(s == null ? "" : s).replace(/[\\/:*?"<>|]+/g, "-").replace(/\s+/g, " ").trim(); }
  // "Ultra Builders_306 N Willow_Draw 26_12092026" (+ "_Supporting Invoices"), like the files Nicole sends.
  function fileBase(company, projectName, number, billingDate, suffix){
    var n = String(number == null ? "" : number).trim(), lbl = /^\d/.test(n) ? "Draw " + n : n;
    return [safeName(company), safeName(projectName), safeName(lbl)].concat(suffix ? [suffix] : []).concat([mmddyyyy(billingDate)]).filter(Boolean).join("_");
  }
  function addDays(day, n){ var d = new Date(day + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
  // The labor period: the day after the last draw went out, through the billing date.
  function laborPeriod(cutoff, billingDate){ return {from:cutoff ? addDays(cutoff, 1) : "", to:billingDate || ""}; }
  return {STANDARD_SECTIONS:STANDARD_SECTIONS, TO_PLACE:TO_PLACE, PAST_UNPLACED:PAST_UNPLACED, LABOR:LABOR, CREW_TOTAL:CREW_TOTAL, laborId:laborId,
    laborSummary:laborSummary, crewTotalLine:crewTotalLine, DEFAULTS:DEFAULTS, TRADES:TRADES, WORDS:WORDS,
    T:T, say:say, vkey:vkey, ref:ref, cents:cents, isEas:isEas, leftOff:leftOff, isOwn:isOwn, sent:sent, supOld:supOld,
    lastSent:lastSent, cutoffOf:cutoffOf, nextNumber:nextNumber, settings:settings, feeOf:feeOf, sections:sections, plan:plan, history:history,
    laborLines:laborLines, reprice:reprice, laborLabel:laborLabel, laborPeriod:laborPeriod, group:group, totals:totals, needs:needs, needCodes:needCodes,
    mmddyyyy:mmddyyyy, lineLabel:lineLabel, fileBase:fileBase, drawLabel:drawLabel, hasFile:hasFile, invoiceFiles:invoiceFiles};
})();
`;
