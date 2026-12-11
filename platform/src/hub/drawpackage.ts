// Draw package builder in the Project Hub (owner-approved design 2026-12-10; rules in src/hub/drawpackage-core.ts,
// plan docs/plans/draw-package.md). This text runs INSIDE the "Prepare next draw" script (src/hub/drawdraft.ts) and
// shares its variables (data, proj, saveDraft, sheet, pdfLib, crew, office, …). Plain ES5 inside String.raw.
//
// What Nicole gets:
//   - Loan Draws tab → "Create draw" (owner/admin/office; hidden on All Projects); the Invoices tab's "Prepare next draw"
//     opens the same panel;
//   - a checklist of everything since the last SENT draw in four blocks (Overhead, Labor, Subcontractors, Materials),
//     materials grouped by supplier with tick-all, count and total; per row vendor, #, date, amount, file, warnings; any
//     row can be moved to another block or dragged within its block;
//   - per-project billing rates (no default; Needs input until filled; a hint from the last sent draw; a soft warning
//     under $40/h);
//   - "Build PDFs": the draw sheet PDF and the Supporting Invoices PDF (optionally one combined PDF, optionally the
//     materials split into a second PDF), with optional summary sheets and loose files, made here with pdf-lib, then
//     uploaded as money files (the ones carrying LABOR SUPPORT office-only, 0050) and attached to the DRAFT draw as
//     packages [{kind, fileId, url, name, builtAt, builtBy, pages, bytes, items}]. A rebuild replaces them (the old files
//     are forgotten). The draw stays a draft: never Submitted or Funded, never sent.
export const PKG_UI_JS = String.raw`
// ======================= draw package builder =======================
function PW(k, v){ return DP.T(LANG, k, v); }
var pick = {}, pickAdd = {}, pkBusy = false, pkProg = "", pkWarn = [], pkDrag = null;
function mb(n){ return (Math.round((Number(n) || 0) / 1048576 * 10) / 10).toFixed(1); }
function firstFileUrl(inv){ var f = inv ? DD.invoiceFiles(inv)[0] : null; return f && /^\/_blob\/[0-9a-f]{32}$/.test(String(f.url || "")) ? f.url : ""; }
function warnChips(r){
  return DP.warnings(r).map(function(w){
    var k = w === "noFile" ? "pk.noFile" : w === "notInQb" ? "pk.notInQb" : w === "qbUnchecked" ? "pk.qbUnchecked" : "pk.earlier";
    var cls = w === "noFile" || w === "notInQb" ? "overdue" : w === "earlier" ? "partial" : "";
    return '<span class="pill ' + cls + ' pk-chip">' + esc(PW(k)) + '</span>';
  }).join(" ");
}
function blockOptions(sel){ return DP.BLOCKS.map(function(b){ return '<option value="' + b + '"' + (b === sel ? " selected" : "") + '>' + esc(PW("b." + b)) + '</option>'; }).join(""); }
// One row of the checklist. mode "preview": tick = goes on the new draft; "draft": tick = on this draft (untick removes).
function pkRow(r, mode, dis){
  var inv = invById(r.invoiceId), url = firstFileUrl(inv), on = mode === "preview" ? pick[r.invoiceId] !== false : true;
  var box = mode === "preview" ? '<input type="checkbox" data-pk-pick="' + esc(r.invoiceId) + '"' + (on ? " checked" : "") + ' aria-label="' + esc(r.vendor) + '">'
    : '<input type="checkbox" data-dd-rm="' + esc(r.invoiceId) + '" checked' + dis + ' aria-label="' + esc(r.vendor) + '">';
  var tools = mode === "draft" ? '<td><select class="input dd-sel" data-dd-sec="' + esc(r.invoiceId) + '" aria-label="' + esc(W("ui.section")) + '"' + dis + '>' + secOptions(r.section) + '</select>' +
      '<select class="input pk-bsel" data-pk-block="' + esc(r.invoiceId) + '" aria-label="' + esc(PW("pk.block")) + '"' + dis + '>' + blockOptions(r.block) + '</select></td>' +
      '<td class="pk-move">' + (dis ? '' : '<span class="pk-handle" title="' + esc(PW("pk.drag")) + '" aria-hidden="true">⋮⋮</span><button class="btn btn-sm btn-ghost" type="button" data-pk-up="' + esc(r.invoiceId) + '" aria-label="' + esc(PW("pk.up")) + '">↑</button><button class="btn btn-sm btn-ghost" type="button" data-pk-down="' + esc(r.invoiceId) + '" aria-label="' + esc(PW("pk.down")) + '">↓</button>') + '</td>' : '';
  return '<tr class="pk-r' + (r.gone ? " dd-gone" : "") + '" data-pk-id="' + esc(r.invoiceId) + '" data-pk-b="' + esc(r.block) + '" data-pk-s="' + esc(r.supplier || "") + '">' +
    '<td class="pk-tick">' + box + '</td><td><span class="dd-ind">' + esc(r.vendor) + '</span>' + (r.gone ? ' <span class="pill overdue">' + esc(W("ui.unlinked")) + '</span>' : '') +
    '<div class="pk-warn">' + warnChips(r) + '</div>' + noteHtml(r) + '</td><td class="faint">' + esc(r.invoiceNo ? "#" + r.invoiceNo : "") + '</td><td class="faint">' + esc(fdate(r.invoiceDate)) + '</td>' +
    '<td class="r">' + money(r.amount) + '</td><td>' + (url ? '<a class="pk-open" href="' + esc(url) + '" target="_blank" rel="noopener">' + esc(PW("pk.open")) + '</a>' : '') + '</td>' + tools + '</tr>';
}
// The four blocks. rows: lines (draft lines or the preview's lines); mode as above.
function blocksHtml(rows, mode, dis){
  var order = mode === "draft" && cur$() ? (cur$().pkgOrder || {}) : {};
  var bl = DP.arrange(rows, invById, proj(), order), cols = mode === "draft" ? 8 : 6;
  return bl.map(function(b){
    var picked = mode === "preview" ? b.rows.filter(function(r){ return pick[r.invoiceId] !== false; }) : b.rows;
    var sum = picked.reduce(function(t, r){ return t + DD.cents(r.amount); }, 0) / 100;
    var head = '<tr class="dd-sec pk-bh"><td colspan="' + cols + '">' + esc(PW("b." + b.id)) + ' <span class="faint">' + esc(PW("pk.count", {n:picked.length, amt:money(sum)})) + '</span></td></tr>';
    if (!b.rows.length) return head + '<tr><td colspan="' + cols + '" class="faint">' + esc(PW("pk.empty")) + '</td></tr>';
    if (b.id !== "materials") return head + '<tbody class="pk-sort" data-pk-block-body="' + b.id + '">' + b.rows.map(function(r){ return pkRow(r, mode, dis); }).join("") + '</tbody>';
    return head + b.suppliers.map(function(s){
      var all = mode === "preview" ? s.rows.every(function(r){ return pick[r.invoiceId] !== false; }) : true;
      var sp = mode === "preview" ? s.rows.filter(function(r){ return pick[r.invoiceId] !== false; }) : s.rows;
      var st = sp.reduce(function(t, r){ return t + DD.cents(r.amount); }, 0) / 100;
      return '<tbody class="pk-sort" data-pk-block-body="materials" data-pk-sup-body="' + esc(s.name) + '"><tr class="pk-sup"><td class="pk-tick"><input type="checkbox" data-pk-sup="' + esc(s.name) + '"' + (all ? " checked" : "") + dis + ' aria-label="' + esc(PW("pk.supAll", {name:s.name})) + '"></td><td colspan="' + (cols - 1) + '"><b>' + esc(s.name) + '</b> <span class="faint">' + esc(PW("pk.count", {n:sp.length, amt:money(st)})) + '</span></td></tr>' +
        s.rows.map(function(r){ return pkRow(r, mode, dis); }).join("") + '</tbody>';
    }).join("");
  }).join("");
}
function pkTable(inner, mode){
  return '<div class="table-wrap"><table class="dd-t pk-t"><thead><tr><th></th><th>' + esc(W("ui.service")) + '</th><th>' + esc(W("ui.invNo")) + '</th><th>' + esc(W("ui.day")) + '</th><th class="r">' + esc(W("ui.amount")) + '</th><th></th>' +
    (mode === "draft" ? '<th>' + esc(W("ui.section")) + ' / ' + esc(PW("pk.block")) + '</th><th></th>' : '') + '</tr></thead>' + inner + '</table></div>';
}
// Drag to reorder within a block (SortableJS from the page when it is there; the ↑ ↓ buttons always work).
function pkSortable(){
  var o = document.getElementById("dd-overlay"); if (!o || !window.Sortable) return;
  var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  Array.prototype.forEach.call(o.querySelectorAll("tbody.pk-sort"), function(tb){
    if (tb._pk) return;
    tb._pk = window.Sortable.create(tb, {handle:".pk-handle", draggable:"tr.pk-r", animation:reduce ? 0 : 220, easing:"cubic-bezier(0.77, 0, 0.175, 1)", onEnd:function(){
      var b = tb.dataset.pkBlockBody, ids = Array.prototype.map.call(o.querySelectorAll('tbody[data-pk-block-body="' + b + '"] tr.pk-r'), function(tr){ return tr.dataset.pkId; });
      pkSaveOrder(b, ids);
    }});
  });
}
function pkSaveOrder(b, ids){ var d = cur$(); if (!d) return; var o = Object.assign({}, d.pkgOrder || {}); o[b] = ids.slice(0, 500); saveDraft(d.id, {pkgOrder:o}); }
function pkRowEl(id){ return document.querySelector('#dd-overlay tr.pk-r[data-pk-id="' + (window.CSS && CSS.escape ? CSS.escape(id) : id) + '"]'); }
function pkMove(id, dir){
  var tr = pkRowEl(id); if (!tr) return;
  var b = tr.dataset.pkB, ids = Array.prototype.map.call(document.querySelectorAll('#dd-overlay tbody[data-pk-block-body="' + b + '"] tr.pk-r'), function(x){ return x.dataset.pkId; });
  var k = ids.indexOf(id), j = k + dir;
  if (k < 0 || j < 0 || j >= ids.length) return;
  var other = pkRowEl(ids[j]);
  if (b === "materials" && (!other || other.dataset.pkS !== tr.dataset.pkS)) return;   // materials stay with their supplier
  var t = ids[k]; ids[k] = ids[j]; ids[j] = t; pkSaveOrder(b, ids);
}

// ---- preview (before the draft exists): tick what goes on it ----
function previewBlocks(){
  var p = preview, rows = p.lines.slice();
  p.skipped.forEach(function(s){ if (pickAdd[s.invoiceId]) { var inv = invById(s.invoiceId); if (inv) rows.push(handLine(inv, s)); } });
  return rows;
}
function handLine(inv, sk){
  var hand = sk ? {k:"r.hand", v:{why:sk.reason}} : {k:"r.handOnly"};
  return {invoiceId:inv.id, vendor:inv.vendor || "", invoiceNo:inv.invoiceNo || "", invoiceDate:inv.invoiceDate || "", amount:DD.cents(inv.amount) / 100,
    section:DD.isEas(inv.vendor) ? DD.laborId(proj()) : (inv.category || ""), flag:"added", eas:DD.isEas(inv.vendor), notes:[hand], note:DD.say("en", hand)};
}
function previewHtml(){
  var rows = previewBlocks();
  return rows.length ? pkTable(blocksHtml(rows, "preview", ""), "preview") : '<p class="muted">' + esc(W("ui.noNew")) + '</p>';
}
function pickedLines(){ return previewBlocks().filter(function(l){ return pick[l.invoiceId] !== false; }); }

// ---- the rates editor (office) ----
function ratesHtml(dis){
  var r = DP.rates(proj()), last = DP.lastRates(data.draws), low = DP.lowRates(r);
  return '<div class="pk-rates"><b>' + esc(PW("pk.rates")) + '</b><div class="dd-rates">' + DD.TRADES.map(function(tr){
      return '<label>' + esc(W("t." + tr)) + ' $<input class="input num" id="dd-rate-' + tr + '" inputmode="decimal" placeholder="—" value="' + esc(r[tr] === null ? "" : r[tr]) + '"' + dis + '></label>';
    }).join("") + '</div>' +
    (last ? '<div class="faint">' + esc(PW("pk.ratesHint", {draw:last.draw, list:Object.keys(last.rates).map(function(t){ return W("t." + t) + " $" + last.rates[t]; }).join(", ")})) +
      (dis ? '' : ' <button class="btn btn-sm" type="button" data-pk-userates>' + esc(PW("pk.ratesUse")) + '</button>') + '</div>' : '') +
    '<div class="faint">' + esc(PW("pk.ratesFlag")) + '</div>' +
    low.map(function(t){ return '<div class="dd-needs">' + esc(PW("pk.rateLow", {trade:W("t." + t), rate:"$" + r[t]})) + '</div>'; }).join("") + '</div>';
}
function pkUseRates(){
  var last = DP.lastRates(data.draws); if (!last || !office) return;
  var rates = Object.assign({}, ((proj().drawSettings || {}).laborRates) || {}, last.rates);
  saveSettings({laborRates:rates}).then(function(){ var d2 = cur$(); if (d2 && crew[d2.id]) return crewSummary(d2.id, crewPeople(d2, Object.assign({}, proj(), {drawSettings:Object.assign({}, proj().drawSettings || {}, {laborRates:rates})}))); });
}

// ---- the package section of the draft panel ----
function pkNeeds(d){
  var n = [];
  if (office && crew[d.id]) n = n.concat(DP.laborNeeds(crewPeople(d), DP.rates(proj())));
  else if (office && d.laborState !== "loaded") n.push({k:"q.labor"});
  return n;
}
function pkHtml(d){
  var files = d.packages || [], opt = d.pkg || {};
  var list = files.length ? '<div class="pk-files"><b>' + esc(PW("pk.files")) + '</b><ul>' + files.map(function(f){
      var name = PW("pk.k." + f.kind), canOpen = office || (f.kind !== "package" && f.kind !== "combined");
      return '<li>' + (canOpen && /^\/_blob\/[0-9a-f]{32}$/.test(String(f.url || "")) ? '<a href="' + esc(f.url) + '" target="_blank" rel="noopener">' + esc(f.name || name) + '</a>' : esc(f.name || name)) +
        ' <span class="faint">' + esc(name) + ' · ' + esc(PW("pk.pages", {n:f.pages || 0})) + ' · ' + esc(mb(f.bytes)) + ' MB' + (f.kind === "package" || f.kind === "combined" ? ' · ' + esc(PW("pk.officeOnly")) : '') +
        ' · ' + esc(PW("pk.built", {when:fdate(String(f.builtAt || "").slice(0, 10)), who:f.builtBy || ""})) + '</span></li>';
    }).join("") + '</ul></div>' : '';
  if (!office) return '<div class="pk-box"><h3>' + esc(PW("pk.title")) + '</h3>' + list + '<p class="faint">' + esc(PW("pk.onlyOffice")) + ' ' + esc(PW("pk.officeFiles")) + '</p></div>';
  // building stays open once the draft is marked ready (that is when the final PDFs are made)
  var dis = pkBusy ? " disabled" : "", need = pkNeeds(d), loose = d.pkgLoose || [];
  var big = (d.lines || []).length + loose.length;
  return '<div class="pk-box" id="pk-box"><h3>' + esc(PW("pk.title")) + '</h3><p class="faint">' + esc(PW("pk.intro")) + '</p>' +
    '<label class="field"><span>' + esc(PW("pk.matLabel")) + '</span><input class="input" id="pk-matlbl" value="' + esc(DP.materialsLabel(d)) + '"' + dis + '></label>' +
    '<fieldset class="pk-fs"><legend>' + esc(PW("pk.docs")) + '</legend>' +
      '<label class="dd-check"><input type="checkbox" id="pk-sum"' + (opt.summary ? " checked" : "") + dis + '> ' + esc(PW("pk.sum")) + '</label>' +
      '<label class="dd-check"><input type="checkbox" id="pk-bva"' + (opt.bva ? " checked" : "") + dis + '> ' + esc(PW("pk.bva")) + '</label>' +
      '<div class="pk-loose"><span>' + esc(PW("pk.loose")) + '</span>' + (dis ? '' : ' <label class="btn btn-sm">' + esc(PW("pk.addLoose")) + '<input type="file" id="pk-loose-in" multiple hidden accept="application/pdf,image/jpeg,image/png,image/webp,image/gif,image/heic"></label>') +
        (loose.length ? '<ul>' + loose.map(function(f, k){ return '<li><a href="' + esc(/^\/_blob\/[0-9a-f]{32}$/.test(String(f.url || "")) ? f.url : "") + '" target="_blank" rel="noopener">' + esc(f.name || "file") + '</a> <select class="input pk-at" data-pk-at="' + k + '" aria-label="' + esc(PW("pk.where")) + '"' + dis + '>' +
          DP.LOOSE_AT.map(function(a){ return '<option value="' + a + '"' + ((f.at || "end") === a ? " selected" : "") + '>' + esc(PW("pk.at." + a)) + '</option>'; }).join("") + '</select>' +
          (dis ? '' : ' <button class="btn btn-sm btn-ghost" type="button" data-pk-unloose="' + k + '" aria-label="' + esc(W("ui.remove")) + '">×</button>') + '</li>'; }).join("") + '</ul>' : '') + '</div>' +
    '</fieldset>' +
    '<fieldset class="pk-fs"><legend>' + esc(PW("pk.out")) + '</legend><div class="faint">' + esc(PW("pk.two")) + '</div>' +
      '<label class="dd-check"><input type="checkbox" id="pk-comb"' + (opt.combined ? " checked" : "") + dis + '> ' + esc(PW("pk.comb")) + '</label>' +
      '<label class="dd-check"><input type="checkbox" id="pk-split"' + (opt.split ? " checked" : "") + dis + '> ' + esc(PW("pk.split")) + '</label></fieldset>' +
    (big > 60 ? '<div class="dd-warn">' + esc(PW("pk.desktop", {n:big})) + '</div>' : '') +
    (need.length ? '<div class="dd-need"><b>' + esc(PW("pk.needs")) + '</b><ul>' + need.map(function(c){ return '<li>' + esc(c.k.indexOf("pq.") === 0 ? DP.say(LANG, c) : DD.say(LANG, c)) + '</li>'; }).join("") + '</ul></div>' : '') +
    (pkWarn.length ? '<div class="dd-warn" id="pk-warn">' + pkWarn.map(function(w){ return esc(w); }).join("<br>") + '</div>' : '') +
    '<div class="dd-foot"><button class="btn btn-primary" type="button" data-pk-build' + (dis || need.length ? " disabled" : "") + '>' + esc(files.length ? PW("pk.rebuild") : PW("pk.build")) + '</button>' +
      '<span class="faint" id="pk-prog" role="status">' + esc(pkProg) + '</span></div>' + list + '</div>';
}

// ---- clicks and changes in the panel (called from onClick / onChange) ----
function pkClick(t, d){
  var ds = t.dataset;
  if (ds.pkUp) { pkMove(ds.pkUp, -1); return true; }
  if (ds.pkDown) { pkMove(ds.pkDown, 1); return true; }
  if (ds.pkUserates !== undefined) { pkUseRates(); return true; }
  if (ds.pkBuild !== undefined) { pkBuild(d); return true; }
  if (ds.pkUnloose !== undefined) { var k = +ds.pkUnloose, l = (d.pkgLoose || []).slice(), gone = l.splice(k, 1)[0];
    saveDraft(d.id, {pkgLoose:l}).then(function(){ if (gone && gone.id) pkForget([gone.id]); }).catch(function(err){ toast(W("toast.saveFail", {msg:errMsg(err)})); }); return true; }
  return false;
}
function pkChange(t, d){
  var ds = t.dataset;
  if (ds.pkPick) { if (t.checked) delete pick[ds.pkPick]; else pick[ds.pkPick] = false; paint(); return true; }
  if (ds.pkSup !== undefined && preview) {
    var name = ds.pkSup; DP.arrange(previewBlocks(), invById, proj(), {}).forEach(function(b){ (b.suppliers || []).forEach(function(s){ if (s.name === name) s.rows.forEach(function(r){ if (t.checked) delete pick[r.invoiceId]; else pick[r.invoiceId] = false; }); }); });
    paint(); return true;
  }
  if (!d) return false;
  if (ds.pkSup !== undefined) {
    // tick-all off on the draft: every invoice of that supplier comes off (the bills are unchanged)
    if (t.checked) return true;
    var sup = ds.pkSup, ids = DP.arrange(liveLines(d).filter(function(l){ return !l.gone; }), invById, proj(), {}).filter(function(b){ return b.id === "materials"; })[0].rows.filter(function(r){ return r.supplier === sup; }).map(function(r){ return r.invoiceId; });
    setLines(function(ls, rm){ return [ls.filter(function(l){ return ids.indexOf(l.invoiceId) < 0; }), rm.concat(ids.filter(function(x){ return rm.indexOf(x) < 0; }))]; })
      .then(function(){ return ids.reduce(function(q, id){ return q.then(function(){ var i = invById(id); return i && i.drawId === d.id ? link(id, "") : null; }); }, Promise.resolve()); })
      .then(function(){ toast(PW("pk.removedN", {n:ids.length})); });
    return true;
  }
  if (ds.ddRm && t.type === "checkbox") {
    if (t.checked) return true;
    var id = ds.ddRm;
    setLines(function(ls, rm){ return [ls.filter(function(l){ return l.invoiceId !== id; }), rm.indexOf(id) < 0 ? rm.concat([id]) : rm]; })
      .then(function(){ var i = invById(id); return i && i.drawId === d.id ? link(id, "") : null; }).then(function(){ toast(W("toast.removed")); });
    return true;
  }
  if (ds.pkBlock) { var bid = ds.pkBlock, bv = t.value; setLines(function(ls, rm){ return [ls.map(function(l){ return l.invoiceId === bid ? Object.assign({}, l, {block:bv}) : l; }), rm]; }); return true; }
  if (ds.pkAt !== undefined) { var lo = (d.pkgLoose || []).map(function(f, k){ return k === +ds.pkAt ? Object.assign({}, f, {at:t.value}) : f; }); saveDraft(d.id, {pkgLoose:lo}); return true; }
  if (t.id === "pk-matlbl") { saveDraft(d.id, {materialsLabel:t.value.trim().slice(0, 120)}); return true; }
  if (t.id === "pk-sum" || t.id === "pk-bva" || t.id === "pk-comb" || t.id === "pk-split") {
    var key = {"pk-sum":"summary", "pk-bva":"bva", "pk-comb":"combined", "pk-split":"split"}[t.id], o = Object.assign({}, d.pkg || {}); o[key] = t.checked; saveDraft(d.id, {pkg:o}); return true;
  }
  if (t.id === "pk-loose-in") { var fl = Array.prototype.slice.call(t.files || []); t.value = ""; pkAddLoose(d, fl); return true; }
  return false;
}
function pkAddLoose(d, files){
  var ok = files.filter(function(f){ var good = /^(application\/pdf|image\/(jpeg|png|webp|gif|heic|heif))$/.test(f.type || "") || /\.(pdf|jpe?g|png|webp|gif|heic)$/i.test(f.name || ""); if (!good) toast(PW("pk.looseBad", {name:f.name})); return good; });
  if (!ok.length) return;
  window.claude.use("assets").then(function(assets){
    return ok.reduce(function(q, f){ return q.then(function(acc){ pkProg = PW("pk.saving", {name:f.name}); paint();
      return assets.upload(f, {money:true}).then(function(r){ acc.push({id:r.id, url:"/_blob/" + r.id, name:r.name || f.name, contentType:r.contentType, size:r.sizeBytes, at:"end"}); return acc; }, function(err){ toast(errMsg(err)); return acc; }); }); }, Promise.resolve([]));
  }).then(function(add){ pkProg = ""; var d2 = cur$() || d; if (add && add.length) return saveDraft(d2.id, {pkgLoose:(d2.pkgLoose || []).concat(add).slice(0, 40)}); })
    .catch(function(err){ toast(W("toast.saveFail", {msg:errMsg(err)})); }).then(function(){ pkProg = ""; paint(); });
}

// ---- building the PDFs ----
var LETTER = [612, 792];
// The sheet's look: title, company, a hairline under the header, small grey footer.
function sheetHead(page, L, font, bold, title, sub){
  page.drawText(latin(company), {x:40, y:750, size:14, font:bold});
  page.drawText(latin(title), {x:40, y:730, size:12, font:bold});
  if (sub) page.drawText(latin(sub).slice(0, 110), {x:40, y:716, size:9, font:font, color:L.rgb(0.35, 0.35, 0.35)});
  page.drawLine({start:{x:40, y:708}, end:{x:572, y:708}, thickness:0.5, color:L.rgb(0.4, 0.4, 0.4)});
}
function right(p, L, t, x2, yy, fnt, size){ t = latin(t); p.drawText(t, {x:x2 - fnt.widthOfTextAtSize(t, size), y:yy, size:size, font:fnt, color:L.rgb(0, 0, 0)}); }
// A table of rows on as many pages as needed. cols: [{t, x, r (right edge, right-aligned)}]; rows: [[cells], bold?]
function tablePages(doc, L, font, bold, title, sub, cols, rows, foot){
  var page = null, y = 0;
  function head(){ page = doc.addPage(LETTER); sheetHead(page, L, font, bold, title, sub); y = 692;
    cols.forEach(function(c){ if (c.r) right(page, L, c.t, c.r, y, bold, 8); else page.drawText(latin(c.t), {x:c.x, y:y, size:8, font:bold}); }); y -= 14; }
  head();
  rows.forEach(function(r){
    if (y < 70) head();
    var f = r.bold ? bold : font;
    r.cells.forEach(function(v, k){ var c = cols[k]; if (v == null || v === "") return; if (c.r) right(page, L, String(v), c.r, y, f, 8.5); else page.drawText(latin(v).slice(0, c.w || 60), {x:c.x, y:y, size:8.5, font:f}); });
    y -= 12;
  });
  (foot || []).forEach(function(t){ if (y < 60) head(); y -= 4; page.drawText(latin(t).slice(0, 120), {x:40, y:y, size:8, font:font, color:L.rgb(0.35, 0.35, 0.35)}); y -= 11; });
}
function m2(v){ return v === null || v === undefined ? "Needs input" : USD.format(v); }
function pct(v){ return v === null || v === undefined ? "Needs input" : v.toFixed(1) + "%"; }
function summaryPages(doc, L, font, bold, d, s){
  var b = DP.billedToDate({draws:data.draws, invoices:data.invoices, project:proj(), draftId:d.id, current:{lines:s.sumLines, extra:d.extra || [], crewTotal:s.crewTotal}});
  var rows = b.rows.map(function(r){ return {cells:[r.name, m2(r.budget), USD.format(r.prev), USD.format(r.now), USD.format(r.toDate), pct(r.pct)]}; });
  rows.push({bold:true, cells:["Total", USD.format(b.total.budget), USD.format(b.total.prev), USD.format(b.total.now), USD.format(b.total.toDate), pct(b.total.pct)]});
  tablePages(doc, L, font, bold, "BILLED TO DATE / COST TO DATE - " + s.label.toUpperCase(), s.projectName + " - hard costs by section, before the contractor's fee",
    [{t:"Section", x:40, w:40}, {t:"Budget", r:300}, {t:"Billed previous", r:375}, {t:"This draw", r:445}, {t:"Billed to date", r:515}, {t:"% of budget", r:572}], rows,
    ["Billed previous = bills linked to the " + b.sentDraws + " earlier draw(s) sent from the app, plus the lines of earlier app drafts. Draws sent before the app have no linked bills and are not counted.",
     "Requested on earlier sent draws (with fee, as recorded): " + USD.format(b.requestedSent) + ".",
     "Budget = the project's budget categories. \"Needs input\" = no budget recorded for that section.", "Source: Ultra Builders Project Hub, " + fdate(today()) + "."]);
}
function bvaPages(doc, L, font, bold, d, s){
  var b = DP.budgetVsActual({project:proj(), invoices:data.invoices, estimates:(typeof estimates !== "undefined" && Array.isArray(estimates)) ? estimates : []});  // the open project's proposals (the Hub page's own list): committed
  var rows = b.rows.map(function(r){ return {cells:[r.name, m2(r.budget), USD.format(r.actual), USD.format(r.paid), r.remaining === null ? "Needs input" : USD.format(r.remaining), pct(r.pct)]}; });
  if (!rows.length) rows.push({cells:["Needs input: no budget categories on this project", "", "", "", "", ""]});
  rows.push({bold:true, cells:["Total", USD.format(b.total.budget), USD.format(b.total.actual), USD.format(b.total.paid), USD.format(b.total.remaining), pct(b.total.pct)]});
  tablePages(doc, L, font, bold, "BUDGET VS ACTUAL", s.projectName + " - as of " + fdate(today()),
    [{t:"Category", x:40, w:40}, {t:"Budget", r:300}, {t:"Invoiced (actual)", r:380}, {t:"Paid", r:445}, {t:"Remaining", r:515}, {t:"% used", r:572}], rows,
    ["Invoiced = every bill recorded on this project in that category; Paid = what has been paid on them. \"Needs input\" = no budget recorded.", "Source: Ultra Builders Project Hub, " + fdate(today()) + "."]);
}
function placeholder(doc, L, font, bold, title, lines){ textPage(doc, L, font, bold, [{t:title, bold:true}].concat(lines.map(function(t){ return {t:t}; }))); }
// A picture as a page: redrawn through a canvas as JPEG at about 150 dpi for a letter page (8.5 x 11 in).
function imagePage(doc, buf, type){
  return createImageBitmap(new Blob([buf], {type:type || "image/jpeg"})).then(function(bmp){
    var s = Math.min(1, 1275 / bmp.width, 1650 / bmp.height), c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(bmp.width * s)); c.height = Math.max(1, Math.round(bmp.height * s));
    var x = c.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height); x.drawImage(bmp, 0, 0, c.width, c.height); bmp.close && bmp.close();
    return new Promise(function(res, rej){ c.toBlob(function(b){ b ? res(b) : rej(new Error("the picture couldn't be converted")); }, "image/jpeg", 0.82); });
  }).then(function(b){ return b.arrayBuffer(); }).then(function(jb){ return doc.embedJpg(jb); }).then(function(img){
    var p = doc.addPage(LETTER), sc = Math.min(552 / img.width, 732 / img.height), w = img.width * sc, h = img.height * sc;
    p.drawImage(img, {x:(612 - w) / 2, y:(792 - h) / 2, width:w, height:h});
  });
}
function sniff(b){
  var h = new Uint8Array(b.slice(0, 12));
  if (h[0] === 0x25 && h[1] === 0x50 && h[2] === 0x44 && h[3] === 0x46) return "pdf";
  if (h[0] === 0x89 && h[1] === 0x50 && h[2] === 0x4E && h[3] === 0x47) return "image/png";
  if (h[0] === 0xFF && h[1] === 0xD8) return "image/jpeg";
  if (h[0] === 0x47 && h[1] === 0x49 && h[2] === 0x46) return "image/gif";
  if (h[0] === 0x52 && h[1] === 0x49 && h[2] === 0x46 && h[3] === 0x46 && h[8] === 0x57 && h[9] === 0x45 && h[10] === 0x42 && h[11] === 0x50) return "image/webp";
  if (h[4] === 0x66 && h[5] === 0x74 && h[6] === 0x79 && h[7] === 0x70) return "image/heic";
  return "";
}
// Adds one file (an invoice page set or a loose file) to doc; never throws: a bad file becomes a labeled page.
function addFile(st, url, label, name){
  var doc = st.doc, L = st.L;
  if (doc.getPageCount() >= DP.LIMITS.maxPages) { st.over.push(label); return Promise.resolve(); }
  return fetch(url, {credentials:"same-origin"}).then(function(r){ if (!r.ok) throw new Error("the file store answered " + r.status); return r.arrayBuffer(); }).then(function(b){
    st.inBytes += b.byteLength;
    if (st.inBytes > DP.LIMITS.maxInputBytes) { st.over.push(label); st.tooBig = true; return; }
    var kind = sniff(b);
    if (kind === "pdf") return L.PDFDocument.load(b, {ignoreEncryption:true, updateMetadata:false}).then(function(src){
      if (src.isEncrypted) { st.warn.push(PW("pk.encrypted", {name:label})); placeholder(doc, L, st.font, st.bold, "Password-protected PDF, not added:", [label, String(name || ""), "Open it, print it to PDF without a password, attach that to the bill, then build again."]); return; }
      return doc.copyPages(src, src.getPageIndices()).then(function(ps){ ps.forEach(function(p){ if (doc.getPageCount() < DP.LIMITS.maxPages) doc.addPage(p); }); });
    });
    if (/^image\//.test(kind)) return imagePage(doc, b, kind);
    throw new Error("this file type can't go in a PDF");
  }).catch(function(err){ st.warn.push(PW("pk.broken", {name:label})); st.missing.push(label);
    placeholder(doc, st.L, st.font, st.bold, "Couldn't add this file:", [label, String(name || ""), (err && err.message) || ""]); });
}
function coverPage(st, d, s, extra){
  textPage(st.doc, st.L, st.font, st.bold, [{t:"PROJECT: " + String(s.projectName).toUpperCase(), bold:true, size:20}, {t:"DRAW # " + String(d.number).toUpperCase(), bold:true, size:20},
    {t:"BILLING DATE: " + fdate(d.billingDate || today()), bold:true, size:20}, {t:"RE: SUPPORTING INVOICES" + (extra ? " - " + extra : ""), bold:true, size:20}]);
}
// The Supporting Invoices PDF(s), in the owner's order (DP.pagePlan). Returns {parts:[{doc, items}], warn, missing, over}.
function buildPackage(L, d, opts, progress){
  var s = sheet(d), lines = s.allLines, bl = DP.arrange(lines, invById, proj(), d.pkgOrder || {});
  var people = office ? crewPeople(d) : [];
  var plan = DP.pagePlan({blocks:bl, office:office, crew:people.some(function(p){ return p.amount !== null && p.amount !== undefined; }), summary:!!opts.summary, bva:!!opts.bva, loose:d.pkgLoose || [], split:!!opts.split});
  var parts = {}, warn = [], missing = [], over = [];
  function part(n){
    if (parts[n]) return Promise.resolve(parts[n]);
    return L.PDFDocument.create().then(function(doc){ return Promise.all([doc.embedFont(L.StandardFonts.Helvetica), doc.embedFont(L.StandardFonts.HelveticaBold)]).then(function(f){
      parts[n] = {doc:doc, L:L, font:f[0], bold:f[1], items:[], warn:warn, missing:missing, over:over, inBytes:0}; return parts[n]; }); });
  }
  var k = 0, n = plan.filter(function(e){ return e.k === "bill" || e.k === "loose"; }).length, done = 0;
  function next(){
    if (k >= plan.length) return Promise.resolve();
    var e = plan[k++];
    return part(e.part || 1).then(function(st){
      if (e.k === "cover") { coverPage(st, d, s, e.materials ? "MATERIALS" : ""); return; }
      if (e.k === "summary") { summaryPages(st.doc, L, st.font, st.bold, d, s); return; }
      if (e.k === "bva") { bvaPages(st.doc, L, st.font, st.bold, d, s); return; }
      if (e.k === "divider") { textPage(st.doc, L, st.font, st.bold, [{t:e.t, bold:true, size:28}]); return; }
      if (e.k === "laborSupport") { laborSupport(st.doc, L, st.font, st.bold, d, s); return; }
      done++; progress(PW("pk.adding", {k:done, n:n}));
      if (e.k === "loose") { var lf = (d.pkgLoose || []).filter(function(f){ return f.id === e.id; })[0]; if (!lf) return;
        return addFile(st, "/_blob/" + lf.id, lf.name || "Supporting file", lf.name); }
      var i = invById(e.invoiceId), l = lines.filter(function(x){ return x.invoiceId === e.invoiceId; })[0] || {};
      var label = DD.lineLabel(l) + (l.invoiceNo ? " #" + l.invoiceNo : "") + " " + USD.format(l.amount || 0), files = i ? DD.invoiceFiles(i) : [];
      st.items.push(e.invoiceId);
      if (!files.length) { missing.push(label); placeholder(st.doc, L, st.font, st.bold, "No invoice file in the Hub for:", [label, "Attach it to the bill, then build again."]); return; }
      return files.reduce(function(q, f){ return q.then(function(){ return addFile(st, f.url, label, f.name); }); }, Promise.resolve());
    }).then(next);
  }
  return next().then(function(){
    return Promise.all(Object.keys(parts).map(function(nk){ var st = parts[nk];
      if (st.over.length && nk === "1" || (st.over.length && !parts[1])) placeholder(st.doc, L, st.font, st.bold, "Not added (over " + DP.LIMITS.maxPages + " pages or 150 MB of files):", st.over.slice(0, 40));
      return st; }));
  }).then(function(){
    if (over.length) warn.push(parts[1] && parts[1].tooBig ? PW("pk.capInput", {mb:mb(DP.LIMITS.maxInputBytes)}) : PW("pk.capPages", {n:DP.LIMITS.maxPages}));
    return {parts:Object.keys(parts).sort().map(function(nk){ return parts[nk]; }), warn:warn, missing:missing, over:over};
  });
}
// Forget files the draft no longer names. The page saves first and sends the write a moment later, and the database
// forgets a file only once no record names it: a file still named is tried again a few times, then left (never forced).
function pkForget(ids, tries){
  tries = tries === undefined ? 6 : tries;
  if (!ids.length) return;
  Promise.all(ids.map(function(id){
    return fetch("/api/hub/forget", {method:"POST", credentials:"same-origin", headers:{"content-type":"application/json"}, body:JSON.stringify({id:id})})
      .then(function(r){ return r.ok ? r.json() : {removed:false}; }).then(function(j){ return j && j.removed ? null : id; }, function(){ return id; });
  })).then(function(left){ left = left.filter(Boolean); if (left.length && tries > 1) setTimeout(function(){ pkForget(left, tries - 1); }, 1500); });
}
// "Build PDFs": both PDFs (plus the combined one / the materials part when chosen), uploaded and attached to the draft.
function pkBuild(d){
  if (pkBusy || !office || d.status !== "draft") return;
  pkBusy = true; pkWarn = []; pkProg = PW("pk.adding", {k:0, n:"…"}); paint();
  var opts = d.pkg || {}, old = (d.packages || []).map(function(f){ return f.fileId; }), at = new Date().toISOString(), made = [];
  function prog(t){ pkProg = t; var e = document.getElementById("pk-prog"); if (e) e.textContent = t; }
  var ready = !crew[d.id] && d.laborState === "loaded" ? fetchCrew(d).catch(function(){ return null; }) : Promise.resolve();
  var assets = null;
  ready.then(function(){ return Promise.all([pdfLib(), window.claude.use("assets")]); }).then(function(r){
    var L = r[0]; assets = r[1];
    return coverDoc(L, d).then(function(sheetDoc){
      return buildPackage(L, d, opts, prog).then(function(pk){
        pkWarn = pk.warn.slice();
        var outs = [{kind:"sheet", doc:sheetDoc, name:fileName(d, "", "pdf"), items:(d.lines || []).map(function(l){ return l.invoiceId; })}];
        pk.parts.forEach(function(p, k){ outs.push({kind:k === 0 ? "package" : "materials", doc:p.doc, name:fileName(d, k === 0 ? "Supporting Invoices" : "Supporting Invoices - Materials", "pdf"), items:p.items}); });
        var chain = Promise.resolve();
        if (opts.combined) chain = L.PDFDocument.create().then(function(all){
          return outs.reduce(function(q, o){ return q.then(function(){ return all.copyPages(o.doc, o.doc.getPageIndices()).then(function(ps){ ps.forEach(function(p){ all.addPage(p); }); }); }); }, Promise.resolve())
            .then(function(){ outs.push({kind:"combined", doc:all, name:fileName(d, "Draw and Supporting Invoices", "pdf"), items:outs.reduce(function(a, o){ return a.concat(o.items); }, [])}); });
        });
        return chain.then(function(){
          return outs.reduce(function(q, o){ return q.then(function(){
            prog(PW("pk.saving", {name:o.name}));
            return o.doc.save().then(function(bytes){
              if (bytes.length > DP.LIMITS.warnBytes) pkWarn.push(PW("pk.bigWarn", {name:o.name, mb:mb(bytes.length)}));
              var file = new File([bytes], o.name, {type:"application/pdf"});
              // the PDFs with LABOR SUPPORT (supporting invoices, combined) are office-only (0050)
              return assets.upload(file, {money:true, office:o.kind === "package" || o.kind === "combined"}).then(function(up){
                made.push({kind:o.kind, fileId:up.id, url:"/_blob/" + up.id, name:o.name, builtAt:at, builtBy:me, pages:o.doc.getPageCount(), bytes:bytes.length, items:o.items.slice(0, 500)});
              });
            });
          }); }, Promise.resolve());
        });
      });
    });
  }).then(function(){
    var d2 = cur$() || d;
    var rates = {}, r = DP.rates(proj()); Object.keys(r).forEach(function(t){ if (r[t] !== null) rates[t] = r[t]; });
    return saveDraft(d2.id, {packages:made, laborRatesUsed:rates, pkgBuiltAt:at});
  }).then(function(){
    // the old PDFs are forgotten (their files removed) once the draft points at the new ones
    pkForget(old.filter(function(id){ return id && !made.some(function(m){ return m.fileId === id; }); }));
  }).then(function(){ toast(PW("pk.done")); }, function(err){
    // files uploaded before the failure are not on the draft: forget them
    pkForget(made.map(function(m){ return m.fileId; }));
    toast(PW("pk.fail", {msg:errMsg(err)}));
  }).then(function(){ pkBusy = false; pkProg = ""; paint(); });
}

// ---- Loan Draws tab: "Create draw" (owner/admin/office; never on All Projects) ----
var pkDrawsOn = false;
function pkDrawsPut(){
  var bar = document.querySelector("#v-draws .toolbar"), b = document.getElementById("btn-create-draw");
  if (!pkDrawsOn) { if (b) b.remove(); return; }
  if (!bar) return;
  if (!b) { b = document.createElement("button"); b.className = "btn"; b.type = "button"; b.id = "btn-create-draw"; var add = document.getElementById("btn-add-draw"); bar.insertBefore(b, add && add.parentNode === bar ? add : null); }
  var t = appDraft() ? PW("pk.openDraft") : PW("pk.create"); if (b.textContent !== t) b.textContent = t;
}
function pkDrawsButton(pid, view){
  pkDrawsOn = !!(view === "draws" && pid && pid.indexOf("__") !== 0 && office);
  pkDrawsPut(); setTimeout(pkDrawsPut, 0);
  // the page redraws the Loan Draws view after this hook runs: put the button back when it does
  var v = document.getElementById("v-draws");
  if (v && !v._pkObs && window.MutationObserver) { v._pkObs = new MutationObserver(function(){ if (pkDrawsOn && !document.getElementById("btn-create-draw")) pkDrawsPut(); }); v._pkObs.observe(v, {childList:true}); }
}
document.addEventListener("click", function(e){ var b = e.target.closest && e.target.closest("#btn-create-draw"); if (!b || !office) return; e.preventDefault(); start(); });
`;
