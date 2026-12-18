// Budget vs. Actual ↔ Estimate / Takeoff on the Hub page (owner decisions 2026-12-11; DATA-MAP §8an).
// Added like the other Hub features (src/hub/facts.ts): each fix names the exact text it expects once; if any text moved,
// the Hub loads exactly as before (all fixes or none). The rules live in src/hub/budgetlink-core.ts (one copy).
//  - Budget vs. Actual: Line | Budget | Committed (accepted proposals, added up) | Pending bids (open bids as a low–high
//    range, never added up) | Invoiced | Paid | Remaining (= Budget − max(Committed, Invoiced)) | %.
//    Every row opens a list of its proposals and bills. "Uncategorized" is now "Not on a line yet": it always opens, and
//    each proposal / bill in it has a line picker and an Assign button (bills are pre-filled only when the vendor has
//    exactly one accepted proposal on a line: owner decision 5; never a guess). Bills put on a line automatically show
//    an "auto" tag.
//  - Edit budget and the Hub's proposal form keep every field they don't show (they used to rebuild the record from a
//    fixed list and dropped the rest). Edit budget also has "This is the bank's budget" (lines stay fixed: decision 7).
//  - "Set up budget" opens the picker (takeoffs and proposals of this project, a preview of every line, Apply), which
//    calls /api/hub/budget → budget_apply (0053): amounts are added up again in the database, never taken from here.
//  - The invoice form: a vendor with exactly ONE accepted proposal on a line fills the line ("auto"); several → a hint
//    and, if saved without a line, a Needs Your Call "assign" item (never for suppliers, never for EAS Framing).
//  - "Budget line" type-ahead (owner 2026-12-11; src/hub/linepick-core.ts): Set up budget's rows, Assign and the Hub's
//    proposal form type to filter; "+ Add" puts a new line on this project (/api/hub/budget/lines, $0) and the
//    company list (ops/budget-line-names) suggests it on every project ("from your list"; × to remove, managers only).
//    Bank-budget projects get a note instead of "+ Add" (the server refuses too).
// Words: hub.bl.* (src/lib/i18n/en.ts / es.ts). Security: every value written into HTML goes through esc(); money only
// reaches the browsers that already get these records (money people: hub_is_money). Motion (docs/design/MOTION.md):
// rows only change colour on hover with a mouse, with the motion tokens; the lists open in the page's own dialog.
import { BL_CORE_JS } from "@/hub/budgetlink-core";
import { LP_CORE_JS, LP_STYLE, LP_UI_JS } from "@/hub/linepick-core";

const STYLE = `<style>
#v-budget tr[data-blline]{cursor:pointer;transition:background-color var(--dur-press,120ms) var(--ease-out,cubic-bezier(0.23,1,0.32,1))}
@media (hover:hover) and (pointer:fine){#v-budget tr[data-blline]:hover{background:var(--surface-2)}}
#v-budget tr[data-blline]:focus-visible{outline:2px solid var(--accent);outline-offset:-2px}
#v-budget tr.ub-bl-orphan td:first-child span.ub-bl-n{font-weight:600}
#v-budget .ub-bl-pend{white-space:nowrap}
#v-budget td .tag{white-space:normal;overflow-wrap:anywhere;max-width:100%;display:inline}
#v-budget .ub-bl-src{font-size:13px;margin-top:4px}
.ub-bl-auto{display:inline-block;font-size:11px;border-radius:4px;padding:0 5px;margin-left:6px;background:var(--accent-soft);color:var(--accent);font-weight:600;vertical-align:1px}
.ub-bl-sum{display:flex;flex-wrap:wrap;gap:6px 22px;margin:0 0 4px}
.ub-bl-sum>div{display:flex;flex-direction:column;gap:2px}
.ub-bl-list{display:flex;flex-direction:column;gap:6px}
.ub-bl-item{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:6px 12px;align-items:center;padding:8px 10px;border:1px solid var(--line);border-radius:8px}
.ub-bl-item .ub-bl-who{min-width:0;overflow-wrap:anywhere}
.ub-bl-item .ub-bl-act{display:flex;gap:6px;align-items:center;flex-wrap:wrap;justify-content:flex-end}
.ub-bl-item select.input{max-width:240px}
.ub-bl-item .ub-bl-act .ublp{width:240px;max-width:100%}
@media (max-width:640px){.ub-bl-item{grid-template-columns:1fr}.ub-bl-item .ub-bl-act{justify-content:flex-start}.ub-bl-item select.input{max-width:none;flex:1}.ub-bl-item .ub-bl-act .ublp{width:auto;flex:1 1 100%}}
.ub-bl-pick{display:flex;flex-direction:column;gap:6px}
.ub-bl-pick label.ub-bl-ck{display:grid;grid-template-columns:auto minmax(0,1fr) auto;gap:10px;align-items:center;padding:8px 10px;border:1px solid var(--line);border-radius:8px;cursor:pointer}
.ub-bl-pick label.ub-bl-ck input{width:18px;height:18px}
.ub-bl-prev{width:100%;min-width:0;border-collapse:collapse;font-size:13px}
.ub-bl-prev th,.ub-bl-prev td{padding:6px 8px;border-bottom:1px solid var(--line);text-align:left}
.ub-bl-prev td.r,.ub-bl-prev th.r{text-align:right}
.ub-bl-prev tr.ub-bl-chg td{font-weight:600}
.ub-bl-np{font-size:13px}
.ub-bl-np li{margin:2px 0}
</style>`;

// The browser part, placed inside the page's main script (so it can use the page's own helpers: LB, esc, money0, D…).
const SCRIPT = `
/* ---------- Budget ↔ estimates (src/hub/budgetlink.ts, 0053) ---------- */
const ubBL = (function(){ ${BL_CORE_JS}
return BL; })();
const ubW = (k, en, v) => { const key = "hub.bl." + k; let t = window.UBL ? window.UBL(key, v) : key; if (t === key || t == null) { t = en; if (v) t = String(t).replace(/\\{(\\w+)\\}/g, (m, x) => x in v ? String(v[x]) : m); } return String(t); };
// the "Budget line" type-ahead (one copy for the Hub and Estimate / Takeoff: src/hub/linepick-core.ts)
const ubLPx = (function(){ ${LP_CORE_JS}
${LP_UI_JS}
return {LP:LP, UI:UBLinePick}; })();
const ubLPW = () => { const w = {}; ["label", "type", "add", "fromList", "forget", "forgotten", "bank", "none", "count", "adding", "added", "cant"].forEach(k => { const key = "hub.lp." + k, t = window.UBL ? window.UBL(key) : key; if (t != null && t !== key) w[k] = String(t); }); return w; };
let ubLineNames = [], ubNamesOn = false;
// the company list (ops/budget-line-names, a money record): read through the page's own data copy, kept live
function ubNamesWatch(){
  if (ubNamesOn || !db) return; ubNamesOn = true;
  try { db.doc("ops/budget-line-names").onSnapshot(s => { ubLineNames = ubLPx.LP.namesOf(s && s.exists ? s.data() : null); document.querySelectorAll(".ublp select").forEach(x => { if (x.__ublp) x.__ublp.refresh(); }); }, () => {}); } catch(e){ ubNamesOn = false; }
}
const ubLPErr = err => { const k = err && err.code ? "hub.lp.err." + err.code : "", t = k && window.UBL ? window.UBL(k) : k; return t && t !== k ? String(t) : ((err && err.message) || ubLPW().cant || LB("hub.m.tryAgain")); };
async function ubAddLine(ref, name){
  let j;
  try { j = await ubLPx.UI.addLine(ref, name); } catch(err){ throw new Error(ubLPErr(err)); }
  if (ref === pid && project && Array.isArray(project.categories) && !project.categories.some(c => c.id === j.id)) project.categories = project.categories.concat([{id:j.id, name:j.name, code:"", group:"", note:"", budget:0}]);
  ubLineNames = ubLPx.LP.addName(ubLineNames, j.name).names;
  try { window.dispatchEvent(new Event("focus")); } catch(e){}   // the Hub's live feed picks the new line up now (src/hub/shim.ts polls on focus)
  return {id:j.id, name:j.name, label:j.name, version:j.version, existed:!!j.existed};
}
async function ubForgetName(name){
  try { await ubLPx.UI.forgetName(name); } catch(err){ throw new Error(ubLPErr(err)); }
  ubLineNames = ubLPx.LP.removeName(ubLineNames, name).names;
}
// One "Budget line" box on a <select> of the Hub (its value and change event stay the form's own).
// o: {cats() (the project's lines; default this project's), bank(), ref (default this project), onAdded(line)}
function ubLineBox(sel, o){
  if (!sel) return null;
  ubNamesWatch(); o = o || {};
  return ubLPx.UI.enhance(sel, {words:ubLPW(), lines:o.cats || (() => (project && project.categories) || []), names:() => ubLineNames,
    bank:o.bank || (() => ubBL.isBank(pid, project)), canAdd:() => !!db, canForget:() => window.__ubCanStatus === true,
    add:name => (guardWrite() ? ubAddLine(o.ref || pid, name) : Promise.reject(new Error(LB("hub.m.noSaving")))), forget:ubForgetName,
    onAdded:o.onAdded, say:t => { try { toast(t); } catch(e){} }});
}
const ubDate = iso => String(fdate(iso) || "").replace(/<[^>]*>/g, "");
const ubRoll = () => ubBL.rollup({categories:project.categories, estimates, invoices, owedOf});
// the old row shape (the Overview's budget box and the CSV use it): "quoted" is now the committed amount
function ubCatRows(){
  const R = ubRoll(), out = R.rows.map(r => ({...r, shown:catShown({id:r.id, name:r.name}), quoted:r.committed}));
  if (R.orphan) out.push({...R.orphan, name:ubW("notOnLine", "Not on a line yet"), shown:ubW("notOnLine", "Not on a line yet"), quoted:R.orphan.committed, orphan:true});
  return out;
}
const ubPend = p => !p || !p.n ? "" : p.n === 1 ? ubW("bid1", "1 bid · {amt}", {amt:money0(p.lo)}) : ubW("bids", "{n} bids · {lo}–{hi}", {n:p.n, lo:money0(p.lo), hi:money0(p.hi)});
function ubRenderBudget(){
  const rows = ubCatRows(), noBud = !rows.some(r => r.budget > 0);
  const tb = sum(rows, r => r.budget), tc = sum(rows, r => r.committed), ti = sum(rows, r => r.invoiced), tp = sum(rows, r => r.paid);
  const trem = tb - sum(rows, r => Math.max(r.committed, r.invoiced));
  const grouped = rows.some(r => r.group);
  const dash = '<span class="faint">—</span>';
  const meter = (pct, over, show) => '<div style="display:flex;align-items:center;gap:8px"><div class="meter ' + (over ? "over" : "") + '" style="flex:1;margin:0"><span style="width:' + Math.min(pct, 100) + '%"></span></div><span class="num faint" style="width:40px;text-align:right;font-size:12px">' + (show ? Math.round(pct) + "%" : "") + '</span></div>';
  const line = r => {
    const used = Math.max(r.committed, r.invoiced), rem = r.budget - used, pct = r.budget ? r.invoiced / r.budget * 100 : (r.invoiced ? 100 : 0), over = r.budget ? rem < 0 : used > 0;
    const cOver = r.committed > 0 && r.committed > r.budget;
    const what = r.orphan ? [r.est.length ? ubW("nProp", "{n} proposal(s)", {n:r.est.length}) : "", r.inv.length ? ubW("nBill", "{n} bill(s)", {n:r.inv.length}) : ""].filter(Boolean).join(" · ")
      : (r.count ? LB("hub.m.bud.nInv", {n:r.count}) : "") + (r.lineAuto ? ' <span class="ub-bl-auto" title="' + esc(ubW("autoTip", "Put on this line automatically (one accepted proposal from that vendor). Open the bill to change it.")) + '">' + esc(ubW("auto", "auto")) + '</span>' : "");
    return '<tr class="' + (grouped && !r.orphan ? "sub" : "") + (r.orphan ? " ub-bl-orphan" : "") + '" data-blline="' + esc(r.id) + '" tabindex="0" title="' + esc(ubW("open", "Show what is on this line")) + '"><td>' + (r.code ? '<span class="code">' + esc(r.code) + '</span>' : "") + '<span class="ub-bl-n" style="font-weight:500">' + esc(r.shown) + '</span>' + (what ? ' <span class="faint">· ' + what + '</span>' : "") + (r.note ? '<span class="tag ' + (/owner/i.test(r.note) ? "owner" : "") + '">' + esc(r.note) + '</span>' : "") + '</td>'
      + '<td class="r amt">' + (r.budget ? money0(r.budget) : dash) + '</td>'
      + '<td class="r amt" style="' + (cOver ? "color:var(--bad)" : "") + '"' + (cOver ? ' title="' + esc(ubW("committedOver", "Committed is over this line's budget by {amt}", {amt:money0(r.committed - r.budget)})) + '"' : "") + '>' + (r.committed ? money0(r.committed) : dash) + '</td>'
      + '<td class="r amt muted ub-bl-pend">' + (ubPend(r.pending) || dash) + '</td>'
      + '<td class="r amt">' + (r.invoiced ? money0(r.invoiced) : dash) + '</td><td class="r amt muted">' + (r.paid ? money0(r.paid) : dash) + '</td>'
      + '<td class="r amt" style="' + (over ? "color:var(--bad)" : "") + '">' + (r.budget ? (rem < 0 ? LB("hub.m.overAmt", {amt:money0(-rem)}) : money0(rem)) : (used ? LB("hub.m.bud.noBudget") : "—")) + '</td>'
      + '<td>' + meter(pct, over, !!r.budget) + '</td></tr>';
  };
  let body;
  const lines = rows.filter(r => !r.orphan), orphan = rows.find(r => r.orphan);
  if (grouped && !noBud){
    const groups = [];
    lines.forEach(r => { const g = r.group || "Other"; let x = groups.find(y => y.name === g); if (!x) groups.push(x = {name:g, rows:[]}); x.rows.push(r); });
    body = groups.map(g => {
      const gb = sum(g.rows, r => r.budget), gc = sum(g.rows, r => r.committed), gi = sum(g.rows, r => r.invoiced), gp = sum(g.rows, r => r.paid), gu = sum(g.rows, r => Math.max(r.committed, r.invoiced)), gn = (project.groupNotes || {})[g.name];
      return '<tr class="grp"><td>' + esc(g.name) + (gn ? '<span class="tag">' + esc(gn) + '</span>' : "") + '</td><td class="r amt">' + money0(gb) + '</td><td class="r amt">' + (gc ? money0(gc) : "") + '</td><td></td><td class="r amt">' + (gi ? money0(gi) : "") + '</td><td class="r amt">' + (gp ? money0(gp) : "") + '</td><td class="r amt" style="' + (gu > gb ? "color:var(--bad)" : "") + '">' + (gu > gb ? LB("hub.m.overAmt", {amt:money0(gu - gb)}) : money0(gb - gu)) + '</td><td>' + meter(gb ? gi / gb * 100 : 0, gu > gb, !!gb) + '</td></tr>' + g.rows.map(line).join("");
    }).join("") + (orphan ? line(orphan) : "");
  } else body = rows.filter(r => r.orphan || !noBud || r.invoiced || r.committed || (r.pending && r.pending.n)).map(line).join("");
  const src = project.budgetSource, bd = project.budgetDoc, bf = project.budgetFrom && typeof project.budgetFrom === "object" ? project.budgetFrom : null;
  const bfNames = bf ? (Array.isArray(bf.takeoffs) ? bf.takeoffs : []).map(t => t && t.name).filter(Boolean).join(", ") : "";
  const bank = ubBL.isBank(pid, project);
  $("#v-budget").innerHTML = '<div class="toolbar"><div class="grow"><h2>' + LB("hub.m.bud.title") + '</h2><span class="muted">' + esc(ubW("intro", "Committed = accepted proposals. Pending bids = open bids, lowest to highest (never added up). Remaining = budget minus the larger of committed and invoiced. Tap a line to see what is on it.")) + '</span>'
    + (src ? '<div class="ub-bl-src"><b style="font-weight:600">' + LB("hub.m.bud.source") + '</b> ' + esc(src) + (bd ? ' · <button class="btn btn-sm" type="button" data-save="/_blob/' + encodeURIComponent(bd.id) + '" data-name="' + esc(bd.name || "Bank budget.pdf") + '">' + LB("hub.m.bud.dlPdf") + '</button>' : "") + '</div>' : "")
    + (bf ? '<div class="ub-bl-src">' + esc(ubW("from", "Budget from: {what}, set {date} by {who} (our cost).", {what:bfNames || ubW("fromProposals", "accepted proposals"), date:ubDate(String(bf.at || "").slice(0, 10)), who:bf.by || "—"})) + '</div>' : "")
    + (bank ? '<div class="ub-bl-src faint">' + esc(ubW("bankNote", "Bank budget: the lines stay fixed. Estimates and proposals only link to them.")) + '</div>' : "")
    + '</div><button class="btn" type="button" id="btn-export-bud">' + LB("hub.m.exportCsv") + '</button><button class="btn" type="button" id="ub-bl-setup">' + esc(ubW("setUp", "Set up from estimates")) + '</button><button class="btn btn-primary" type="button" id="btn-edit-bud">' + LB("hub.m.bud.edit") + '</button></div>'
    + (noBud ? '<div class="empty panel"><h3>' + LB("hub.m.bud.emptyH") + '</h3><p>' + esc(ubW("emptyP", "Pick the takeoffs and proposals this budget comes from, or type the lines you sent the bank. Bills and quotes are then tracked against each line.")) + '</p><button class="btn btn-primary" type="button" id="bud-setup">' + LB("hub.m.bud.setUp") + '</button> <button class="btn" type="button" id="ub-bl-type">' + esc(ubW("typeIt", "Type the lines")) + '</button></div>' : "")
    + (noBud && !body ? "" : '<div class="table-wrap"><table style="min-width:980px"><thead><tr><th>' + LB("hub.m.bud.line") + '</th><th class="r">' + LB("hub.m.bud.budget") + '</th><th class="r" title="' + esc(ubW("committedTip", "Accepted proposals on this line, added up")) + '">' + esc(ubW("committed", "Committed")) + '</th><th class="r" title="' + esc(ubW("pendingTip", "Open bids on this line: lowest to highest. Competing bids are never added together.")) + '">' + esc(ubW("pending", "Pending bids")) + '</th><th class="r">' + LB("hub.m.invoiced") + '</th><th class="r">' + LB("hub.m.st.paid") + '</th><th class="r" title="' + esc(ubW("remainingTip", "Budget minus the larger of committed and invoiced")) + '">' + LB("hub.m.bud.remaining") + '</th><th style="width:14%">' + LB("hub.m.bud.pctInv") + '</th></tr></thead>'
      + '<tbody>' + body + '</tbody><tfoot><tr><td>' + esc(ubW("total", "Total")) + '</td><td class="r amt">' + money0(tb) + '</td><td class="r amt">' + money0(tc) + '</td><td></td><td class="r amt">' + money0(ti) + '</td><td class="r amt">' + money0(tp) + '</td><td class="r amt" style="' + (trem < 0 ? "color:var(--bad)" : "") + '">' + money0(trem) + '</td><td class="num">' + (tb ? LB("hub.m.bud.pctOf", {n:(ti / tb * 100).toFixed(1)}) : "") + '</td></tr></tfoot></table></div>');
  $("#btn-edit-bud").onclick = openBudget;
  const pick = () => (window.__ubBudgetPicker ? window.__ubBudgetPicker() : openBudget());
  $("#ub-bl-setup").onclick = pick;
  { const b = document.getElementById("bud-setup"); if (b) b.onclick = pick; }
  { const b = document.getElementById("ub-bl-type"); if (b) b.onclick = openBudget; }
  $("#btn-export-bud").onclick = exportBudget;
}
document.addEventListener("click", e => { const tr = e.target.closest && e.target.closest("#v-budget tr[data-blline]"); if (!tr || e.target.closest("button,a,select,input")) return; ubOpenLine(tr.dataset.blline); });
document.addEventListener("keydown", e => { if (e.key !== "Enter" && e.key !== " ") return; const tr = e.target.closest && e.target.closest("#v-budget tr[data-blline]"); if (!tr || e.target !== tr) return; e.preventDefault(); ubOpenLine(tr.dataset.blline); });
// One line's proposals and bills ("" = Not on a line yet: each with a line picker and Assign)
function ubOpenLine(id){
  const r = ubCatRows().find(x => x.id === id && (id !== "" || x.orphan));
  if (!r) return;
  const orphan = !!r.orphan, money = (v, cls) => '<b class="num ' + (cls || "") + '">' + money0(v) + '</b>';
  const estRow = e => {
    const st = (e.status || "open");
    return '<div class="ub-bl-item" data-bl-est="' + esc(e.id) + '"><div class="ub-bl-who"><b style="font-weight:600">' + esc(e.vendor || "—") + '</b> <span class="pill ' + esc(({accepted:"paid", open:"unpaid"})[st] || "draft") + '">' + esc(LB("hub.m.es." + st)) + '</span><div class="faint">' + esc([e.type, e.number ? "#" + e.number : "", ubDate(e.date), e.description].filter(Boolean).join(" · ")) + '</div></div>'
      + '<div class="ub-bl-act">' + money(e.amount) + (orphan ? '<select class="input" data-bl-to aria-label="' + esc(ubW("pickLine", "Budget line")) + '"><option value="">' + esc(ubW("choose", "Choose a line…")) + '</option>' + catOptions("") + '</select><button class="btn btn-sm btn-primary" type="button" data-bl-assign="est">' + esc(ubW("assign", "Assign")) + '</button>' : "")
      + '<button class="btn btn-sm" type="button" data-bl-open-est="' + esc(e.id) + '">' + esc(ubW("openIt", "Open")) + '</button></div></div>';
  };
  const invRow = i => {
    const sug = orphan ? ubBL.forBill({invoice:i, estimates, categories:project.categories}) : null, pre = sug && sug.set ? sug.set.category : "";
    return '<div class="ub-bl-item" data-bl-inv="' + esc(i.id) + '"><div class="ub-bl-who"><b style="font-weight:600">' + esc(i.vendor || "—") + '</b>' + (i.invoiceNo ? ' <span class="mono faint">#' + esc(i.invoiceNo) + '</span>' : "") + (i.lineAuto ? '<span class="ub-bl-auto" title="' + esc(ubW("autoTip", "Put on this line automatically (one accepted proposal from that vendor). Open the bill to change it.")) + '">' + esc(ubW("auto", "auto")) + '</span>' : "") + '<div class="faint">' + esc([ubDate(i.invoiceDate), i.description].filter(Boolean).join(" · ")) + '</div>'
      + (sug && sug.why && sug.why.kind === "ambiguous" ? '<div class="faint">' + esc(ubW("several", "This vendor has {n} accepted proposals: pick the line.", {n:sug.why.candidates.length})) + '</div>' : "") + (pre ? '<div class="faint">' + esc(ubW("sugg", "Suggested from the vendor's accepted proposal")) + '</div>' : "") + '</div>'
      + '<div class="ub-bl-act">' + money(i.amount) + (orphan ? '<select class="input" data-bl-to aria-label="' + esc(ubW("pickLine", "Budget line")) + '"><option value="">' + esc(ubW("choose", "Choose a line…")) + '</option>' + catOptions(pre) + '</select><button class="btn btn-sm btn-primary" type="button" data-bl-assign="inv">' + esc(ubW("assign", "Assign")) + '</button>' : "")
      + '<button class="btn btn-sm" type="button" data-bl-open-inv="' + esc(i.id) + '">' + esc(ubW("openIt", "Open")) + '</button></div></div>';
  };
  openModal('<div id="ub-bl-wrap" style="display:contents"><div class="m-head"><h2>' + esc(r.shown) + '</h2><button class="btn btn-ghost" type="button" id="m-x" aria-label="' + LB("hub.close") + '">✕</button></div><div class="m-body">'
    + (orphan ? '<p class="muted" style="margin:0">' + esc(ubW("orphanP", "Proposals and bills that are not on a budget line yet. Pick a line and press Assign.")) + '</p>' : '<div class="ub-bl-sum"><div><span class="label">' + LB("hub.m.bud.budget") + '</span>' + money(r.budget) + '</div><div><span class="label">' + esc(ubW("committed", "Committed")) + '</span>' + money(r.committed) + '</div><div><span class="label">' + esc(ubW("pending", "Pending bids")) + '</span><b class="num">' + esc(ubPend(r.pending) || "—") + '</b></div><div><span class="label">' + LB("hub.m.invoiced") + '</span>' + money(r.invoiced) + '</div><div><span class="label">' + LB("hub.m.bud.remaining") + '</span>' + money(r.remaining, r.remaining < 0 ? "bad" : "") + '</div></div>')
    + '<div class="fsection"><span class="label">' + esc(ubW("props", "Proposals")) + '</span><div class="ub-bl-list">' + (r.est.length ? r.est.map(estRow).join("") : '<span class="muted">' + esc(ubW("noProps", "No proposals on this line.")) + '</span>') + '</div></div>'
    + '<div class="fsection"><span class="label">' + esc(ubW("bills", "Bills")) + '</span><div class="ub-bl-list">' + (r.inv.length ? r.inv.map(invRow).join("") : '<span class="muted">' + esc(ubW("noBills", "No bills on this line.")) + '</span>') + '</div></div>'
    + '</div><div class="m-foot"><div class="right">' + (!orphan && r.count ? '<button class="btn" type="button" id="ub-bl-showinv">' + LB("hub.m.bud.showInv") + '</button>' : "") + '<button class="btn" type="button" id="ub-bl-close">' + LB("hub.close") + '</button></div></div></div>');
  $("#m-x").onclick = cancelModal; $("#ub-bl-close").onclick = cancelModal;
  { const sels = Array.prototype.slice.call(document.querySelectorAll("#ub-bl-wrap select[data-bl-to]"));   // the type-ahead on each Assign row
    sels.forEach(s => ubLineBox(s, {onAdded:line => sels.forEach(x => { if (x.__ublp) x.__ublp.addOption(line.id, line.label || line.name); })})); }
  { const b = document.getElementById("ub-bl-showinv"); if (b) b.onclick = () => { closeModal(); setView("invoices"); $("#f-q").value = ""; $("#f-status").value = ""; $("#f-draw").value = ""; $("#f-cat").value = id; renderInvoices(); }; }
  $("#ub-bl-wrap").addEventListener("click", async e => {  // on this dialog's own content (#modal itself stays in the page)
    const oe = e.target.closest("[data-bl-open-est]"), oi = e.target.closest("[data-bl-open-inv]"), as = e.target.closest("[data-bl-assign]");
    if (oe){ const x = estimates.find(y => y.id === oe.dataset.blOpenEst); closeModal(); if (x) openEstimate(x); return; }
    if (oi){ const x = invoices.find(y => y.id === oi.dataset.blOpenInv); closeModal(); if (x) openInvoice(x); return; }
    if (!as || !guardWrite()) return;
    const item = as.closest(".ub-bl-item"), to = item.querySelector("[data-bl-to]").value;
    if (!to){ toast(ubW("pickFirst", "Pick a line first")); return; }
    as.disabled = true;
    try {
      if (as.dataset.blAssign === "est") await D("estimates/" + item.dataset.blEst).update({category:to, updatedAt:new Date().toISOString()});
      else await D("invoices/" + item.dataset.blInv).update({category:to, lineAuto:false, updatedAt:new Date().toISOString()});
      item.remove(); toast(ubW("assigned", "Assigned to {line}", {line:catName(to)}));
    } catch(err){ as.disabled = false; toast(LB("hub.m.cantSave", {why:(err && err.message) || LB("hub.m.tryAgain")})); }
  });
}
function ubExportBudget(){
  const rows = ubCatRows(), f = v => (+v || 0).toFixed(2);
  save(fileBase() + "_budget-vs-actual_" + localISO() + ".csv", csv([[project.name + " — Budget vs. actual"], ["Exported", localISO()], [], ["Division","Code","Line Item","Budget Note","Budget","Committed (accepted proposals)","Pending bids","Lowest open bid","Highest open bid","Invoiced","Paid","Remaining","% Invoiced"],
    ...rows.map(r => [r.group, r.code, r.name, r.note, f(r.budget), f(r.committed), r.pending.n, r.pending.n ? f(r.pending.lo) : "", r.pending.n ? f(r.pending.hi) : "", f(r.invoiced), f(r.paid), f(r.remaining), r.budget ? (r.invoiced / r.budget * 100).toFixed(1) + "%" : ""]),
    ["", "", "Total", "", f(sum(rows, r => r.budget)), f(sum(rows, r => r.committed)), "", "", "", f(sum(rows, r => r.invoiced)), f(sum(rows, r => r.paid)), f(sum(rows, r => r.budget) - sum(rows, r => Math.max(r.committed, r.invoiced))), ""]]));
}
// The invoice form (owner decision 5): a vendor with exactly ONE accepted proposal on a line fills an empty line ("auto")
window.__ubBillLine = (inv) => ubBL.forBill({invoice:inv, estimates, categories:project.categories, path:"projects/" + pid + "/invoices/" + (inv && inv.id || "")});
function ubInvLine(d){
  const v = $("#i-vendor"), c = $("#i-cat"), h = document.getElementById("ub-bl-ihint");
  if (!v || !c || !h) return;
  const res = ubBL.vendorLine({vendor:v.value, estimates, categories:project.categories});
  h.textContent = ""; h.dataset.auto = "";
  if (res.kind === "auto" && (!c.value || c.dataset.blAuto === "1")){ c.value = res.category; c.dataset.blAuto = "1"; h.dataset.auto = "1";
    h.textContent = ubW("autoSet", "Line set automatically from {vendor}'s accepted proposal. Change it if it's wrong.", {vendor:v.value.trim()});
    const est = $("#i-est"); if (est && !est.value) est.value = res.estimateId; }
  else if (res.kind === "ambiguous" && !c.value) h.textContent = ubW("several", "This vendor has {n} accepted proposals: pick the line.", {n:res.candidates.length});
  else if (res.kind === "auto" && c.value === res.category && d && d.lineAuto) h.dataset.auto = "1";
}
// "Set up budget" (0053): pick the takeoffs and proposals this budget comes from, see every line before and after, Apply.
// The preview is only a picture: Apply sends the picks and budget_apply adds everything up again in the database.
window.__ubBudgetPicker = async function(){
  if (!guardWrite()) return;
  const ref = pid;
  let data;
  try {
    const r = await fetch("/api/hub/budget?project=" + encodeURIComponent(ref), {credentials:"same-origin", cache:"no-store"});
    data = await r.json().catch(() => null);
    if (!r.ok || !data) { toast((data && data.error) || ubW("pk.cant", "Couldn't load the takeoffs and proposals.")); return; }
  } catch(e){ toast(ubW("pk.cant", "Couldn't load the takeoffs and proposals.")); return; }
  if (pid !== ref) return;
  const st = {tk:{}, pr:{}, links:{}, place:{}};
  (data.proposals || []).forEach(p => { if (p.category || p.status === "accepted") st.pr[p.id] = true; });
  const tkSugg = {}; (data.takeoffs || []).forEach(t => { tkSugg[t.id] = ubBL.suggest(t.lines, data.project.categories || [], data.rules); });
  const lineOpts = (cats, sel) => '<option value="">' + esc(ubW("notOnLine", "Not on a line yet")) + '</option>' + cats.map(c => '<option value="' + esc(c.id) + '"' + (c.id === sel ? " selected" : "") + '>' + esc((c.code ? c.code + " " : "") + (c.name || c.id)) + '</option>').join("");
  const tkTotal = t => (t.lines || []).filter(l => !l.removed_reason).reduce((s, l) => s + (Number(l.total_cents) || 0), 0) / 100;
  let ubPickEnh = () => {};
  const calc = () => ubBL.preview({ref, project:data.project, takeoffs:(data.takeoffs || []).filter(t => st.tk[t.id]), rules:data.rules,
    proposals:(data.proposals || []).filter(p => st.pr[p.id]), links:st.links, place:st.place, suggestions:tkSugg});
  const paint = () => {
    const pv = calc(), all = (data.project.categories || []).concat(pv.added);
    const box = document.getElementById("ub-bl-pv"); if (!box) return;
    const rows = pv.lines.filter(l => l.changed || l.isNew || l.takeoff || l.accepted);
    box.innerHTML = (pv.bank ? '<p class="faint" style="margin:0">' + esc(ubW("bankNote", "Bank budget: the lines stay fixed. Estimates and proposals only link to them.")) + '</p>' : "")
      + (rows.length ? '<div class="table-wrap"><table class="ub-bl-prev"><thead><tr><th>' + LB("hub.m.bud.line") + '</th><th class="r">' + esc(ubW("pk.now", "Now")) + '</th><th class="r">' + esc(ubW("pk.new", "After")) + '</th><th>' + esc(ubW("pk.from", "From")) + '</th></tr></thead><tbody>'
        + rows.map(l => '<tr class="' + (l.changed ? "ub-bl-chg" : "") + '"><td>' + esc(l.name) + (l.isNew ? ' <span class="ub-bl-auto">' + esc(ubW("pk.isNew", "new line")) + '</span>' : "") + '</td><td class="r num">' + money0(l.was) + '</td><td class="r num">' + money0(l.budget) + '</td><td class="faint">' + esc(l.from === "takeoff" ? ubW("pk.fromTk", "takeoff (our cost)") : l.from === "proposals" ? ubW("fromProposals", "accepted proposals") : pv.bank ? ubW("pk.fixed", "bank line (unchanged)") : "") + '</td></tr>').join("")
        + '</tbody><tfoot><tr><td>' + esc(ubW("total", "Total")) + '</td><td></td><td class="r num">' + money0(pv.total) + '</td><td></td></tr></tfoot></table></div>'
        : '<p class="muted" style="margin:0">' + esc(ubW("pk.nothing", "Pick a takeoff or a proposal to see the lines.")) + '</p>')
      + (pv.notPlaced.length ? '<div class="ub-bl-np"><span class="label">' + esc(ubW("pk.notPlaced", "Not placed: {amt} (pick a line, or leave it for later)", {amt:money0(pv.notPlacedTotal)})) + '</span><div class="ub-bl-list">'
        + pv.notPlaced.map(x => '<div class="ub-bl-item"><div class="ub-bl-who">' + esc(x.markup ? ubW("pk.mk." + x.markup, x.markup) : ((x.csi ? x.csi + " · " : "") + (x.category || "") + (x.description ? " · " + x.description : ""))) + ' <b class="num">' + money0(x.cents / 100) + '</b></div><div class="ub-bl-act"><select class="input" data-bl-place="' + esc(x.takeoff) + '|' + esc(x.line_id) + '" aria-label="' + esc(ubW("pickLine", "Budget line")) + '">' + lineOpts(all, "") + '</select></div></div>').join("") + '</div></div>' : "");
    const ap = document.getElementById("ub-bl-apply"); if (ap) ap.disabled = !Object.keys(st.tk).some(k => st.tk[k]) && !Object.keys(st.pr).some(k => st.pr[k]);
    ubPickEnh();
  };
  const cats = data.project.categories || [];
  const tkRows = (data.takeoffs || []).map(t => '<label class="ub-bl-ck"><input type="checkbox" data-bl-tk="' + esc(t.id) + '"><span><b style="font-weight:600">' + esc(t.name) + '</b><span class="faint"> · ' + esc(ubW("pk.st." + t.status, String(t.status || "").replace(/_/g, " "))) + '</span></span><span class="num">' + money0(tkTotal(t)) + '</span></label>').join("");
  const prRows = (data.proposals || []).map(p => {
    const pre = cats.some(c => c.id === p.category) ? p.category : (tkSugg[p.takeoffId] || "");
    return '<div class="ub-bl-item"><label style="display:flex;gap:10px;align-items:center;min-width:0"><input type="checkbox" data-bl-pr="' + esc(p.id) + '"' + (st.pr[p.id] ? " checked" : "") + ' style="width:18px;height:18px"><span class="ub-bl-who"><b style="font-weight:600">' + esc(p.vendor || "—") + '</b> <span class="faint">' + esc(LB("hub.m.es." + (p.status || "open"))) + (p.type ? " · " + esc(p.type) : "") + '</span> <b class="num">' + money0(p.amount) + '</b></span></label>'
      + '<div class="ub-bl-act"><select class="input" data-bl-link="' + esc(p.id) + '" aria-label="' + esc(ubW("pickLine", "Budget line")) + '">' + lineOpts(cats, pre) + '</select></div></div>';
  }).join("");
  openModal('<div id="ub-bl-wrap" style="display:contents"><div class="m-head"><h2>' + esc(ubW("pk.title", "Set up budget from estimates")) + '</h2><button class="btn btn-ghost" type="button" id="m-x" aria-label="' + LB("hub.close") + '">✕</button></div><div class="m-body">'
    + '<p class="muted" style="margin:0">' + esc(ubW("pk.intro", "Budget = our cost. A takeoff spreads onto the lines by trade; fee, contingency, escalation and sales tax get their own lines. Accepted proposals set a line no takeoff covers. Open bids never change the budget.")) + '</p>'
    + '<div class="fsection"><span class="label">' + esc(ubW("pk.takeoffs", "Takeoffs")) + '</span><div class="ub-bl-pick">' + (tkRows || '<span class="muted">' + esc(ubW("pk.noTk", "No takeoffs on this project yet.")) + '</span>') + '</div></div>'
    + '<div class="fsection"><span class="label">' + esc(ubW("props", "Proposals")) + '</span><div class="ub-bl-pick">' + (prRows || '<span class="muted">' + esc(ubW("pk.noProps", "No proposals on this project yet.")) + '</span>') + '</div></div>'
    + '<div class="fsection"><span class="label">' + esc(ubW("pk.preview", "Preview")) + '</span><div id="ub-bl-pv" class="ub-bl-pick"></div></div>'
    + '</div><div class="m-foot"><div class="right"><button class="btn" type="button" id="ub-bl-cancel">' + LB("hub.cancel") + '</button><button class="btn btn-primary" type="button" id="ub-bl-apply">' + esc(ubW("pk.apply", "Apply")) + '</button></div></div></div>');
  (data.proposals || []).forEach(p => { if (st.pr[p.id]) { const s = document.querySelector('[data-bl-link="' + CSS.escape(p.id) + '"]'); if (s) st.links[p.id] = s.value; } });
  $("#m-x").onclick = cancelModal; $("#ub-bl-cancel").onclick = cancelModal;
  const wrap = $("#ub-bl-wrap");
  // the type-ahead on every line pick in the picker; a line added here joins this picker's lists (and its version, when
  // the add was the only change since the picker opened: anything else still answers "someone just changed this")
  const pickOpts = {ref, cats:() => data.project.categories || [], bank:() => ubBL.isBank(ref, data.project), onAdded:line => {
    if (!Array.isArray(data.project.categories)) data.project.categories = [];
    if (!line.existed && !data.project.categories.some(c => c.id === line.id)) data.project.categories.push({id:line.id, name:line.name, code:"", group:"", note:"", budget:0});
    if (!line.existed && Number(line.version) === Number(data.version) + 1) data.version = Number(line.version);
    wrap.querySelectorAll("select[data-bl-link], select[data-bl-place]").forEach(x => { if (x.__ublp) x.__ublp.addOption(line.id, line.label || line.name); });
  }};
  ubPickEnh = () => wrap.querySelectorAll("select[data-bl-link], select[data-bl-place]").forEach(x => ubLineBox(x, pickOpts));
  wrap.addEventListener("change", e => {
    const t = e.target;
    if (t.dataset.blTk) st.tk[t.dataset.blTk] = t.checked;
    else if (t.dataset.blPr) { st.pr[t.dataset.blPr] = t.checked; const s = wrap.querySelector('[data-bl-link="' + CSS.escape(t.dataset.blPr) + '"]'); if (t.checked && s) st.links[t.dataset.blPr] = s.value; else delete st.links[t.dataset.blPr]; }
    else if (t.dataset.blLink) { const c = wrap.querySelector('[data-bl-pr="' + CSS.escape(t.dataset.blLink) + '"]'); if (c && !c.checked) { c.checked = true; st.pr[t.dataset.blLink] = true; } st.links[t.dataset.blLink] = t.value; }
    else if (t.dataset.blPlace) { const i = t.dataset.blPlace.indexOf("|"), tk = t.dataset.blPlace.slice(0, i), ln = t.dataset.blPlace.slice(i + 1); (st.place[tk] = st.place[tk] || {})[ln] = t.value; }
    paint();
  });
  $("#ub-bl-apply").onclick = async () => {
    const pv = calc(), b = $("#ub-bl-apply");
    const tks = (data.takeoffs || []).filter(t => st.tk[t.id]).map(t => t.id);
    const links = {}; pv.links.forEach(l => { links[l.id] = l.category; });
    const usedNew = {}; Object.keys(pv.place).forEach(k => Object.keys(pv.place[k]).forEach(x => { usedNew[pv.place[k][x]] = true; }));
    const body = {project:ref, version:data.version, takeoffs:tks, place:pv.place, links,
      new_lines:pv.added.filter(x => usedNew[x.id]).map(x => ({id:x.id, name:x.name, code:x.code || "", group:x.group || ""}))};
    b.disabled = true;
    try {
      const r = await fetch("/api/hub/budget", {method:"POST", credentials:"same-origin", headers:{"content-type":"application/json"}, body:JSON.stringify(body)});
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { b.disabled = false; toast(j.code === "conflict" ? ubW("pk.conflict", "Someone just changed this budget. Close and open Set up budget again.") : (j.error || LB("hub.m.tryAgain"))); return; }
      closeModal(); try { window.dispatchEvent(new Event("focus")); } catch(e){}  // the Hub's live feed picks the new budget up now (src/hub/shim.ts polls on focus)
      toast(ubW("pk.done", "Budget set up: {n} lines.", {n:(j.lines || []).length}));
    } catch(e){ b.disabled = false; toast(LB("hub.m.tryAgain")); }
  };
  paint();
};
`;

type Fix = { name: string; find: string; replace: string };
export const BUDGETLINK_FIXES: Fix[] = [
  // the shared rules and the new budget screen, inside the page's script (before the draws view)
  { name: "bl-script", find: "/* ---------- draws view ---------- */", replace: SCRIPT + "\n/* ---------- draws view ---------- */" },
  { name: "bl-catrows", find: "function catRows(){\n", replace: "function catRows(){ return ubCatRows(); }\nfunction ubCatRowsBefore(){\n" },
  { name: "bl-render", find: "function renderBudget(){\n", replace: "function renderBudget(){ return ubRenderBudget(); }\nfunction ubRenderBudgetBefore(){\n" },
  { name: "bl-export", find: "function exportBudget(){\n", replace: "function exportBudget(){ return ubExportBudget(); }\nfunction ubExportBudgetBefore(){\n" },
  // Edit budget keeps every field of a line it doesn't show (it used to keep only id, code, name, budget, group, note),
  // and can mark the budget as the bank's (lines stay fixed for estimates: owner decision 7)
  {
    name: "bl-budget-keep",
    find: "cats = cats.filter(c => c.name.trim()).map(c => ({id:c.id, code:(c.code || \"\").trim(), name:c.name.trim(), budget:num(c.budget), group:c.group || \"\", note:c.note || \"\"}));\n    try { await PD().set({...project, categories:cats, updatedAt:new Date().toISOString()});",
    replace: "cats = cats.filter(c => c.name.trim()).map(c => ({...c, id:c.id, code:(c.code || \"\").trim(), name:c.name.trim(), budget:num(c.budget), group:c.group || \"\", note:c.note || \"\"}));\n    const ubBank = document.getElementById(\"ub-bl-bank\");\n    try { await PD().set({...project, categories:cats, ...(ubBank && !ubBank.disabled ? {bankBudget:ubBank.checked} : {}), updatedAt:new Date().toISOString()});",
  },
  {
    name: "bl-budget-bank",
    find: "<span class=\"muted\">${LB(\"hub.m.bud.match\")}</span>",
    replace: "<span class=\"muted\">${LB(\"hub.m.bud.match\")}</span>\n      <label style=\"display:flex;gap:8px;align-items:center;font-size:13px\"><input type=\"checkbox\" id=\"ub-bl-bank\" ${ubBL.isBank(pid, project) ? \"checked\" : \"\"} ${ubBL.BANK_REFS.includes(pid) || (ubBL.isBank(pid, project) && project.bankBudget !== true) ? \"disabled\" : \"\"}> ${esc(ubW(\"bankBox\", \"This is the bank's budget: estimates only link to these lines, never change them\"))}</label>",
  },
  // the Hub's proposal form: "Budget line" (not "category"), and Save keeps every field it doesn't show
  {
    name: "bl-est-keep",
    find: "attachments:d.attachments, createdAt:d.createdAt || new Date().toISOString(), updatedAt:new Date().toISOString(), ...(d.takeoffId ? {takeoffId:String(d.takeoffId)} : {})};",
    replace: "attachments:d.attachments, createdAt:d.createdAt || new Date().toISOString(), updatedAt:new Date().toISOString(), ...(d.takeoffId ? {takeoffId:String(d.takeoffId)} : {})};\n    Object.keys(d).forEach(k => { if (k !== \"id\" && !(k in out)) out[k] = d[k]; });",
  },
  // the invoice form: the vendor's single accepted proposal fills an empty line (marked lineAuto, changeable)
  {
    name: "bl-inv-hint",
    find: "<select class=\"input\" id=\"i-cat\"><option value=\"\">${LB(\"hub.m.uncat\")}</option>${catOptions(d.category)}</select></label>",
    replace: "<select class=\"input\" id=\"i-cat\"><option value=\"\">${LB(\"hub.m.uncat\")}</option>${catOptions(d.category)}</select><span class=\"hint\" id=\"ub-bl-ihint\" aria-live=\"polite\"></span></label>",
  },
  {
    name: "bl-inv-wire",
    find: "  $(\"#i-amt\").addEventListener(\"input\", estHint); estHint();",
    replace: "  $(\"#i-amt\").addEventListener(\"input\", estHint); estHint();\n  try { $(\"#i-vendor\").addEventListener(\"change\", () => ubInvLine(d)); $(\"#i-vendor\").addEventListener(\"blur\", () => ubInvLine(d)); $(\"#i-cat\").addEventListener(\"change\", () => { $(\"#i-cat\").dataset.blAuto = \"\"; const h = document.getElementById(\"ub-bl-ihint\"); if (h){ h.textContent = \"\"; h.dataset.auto = \"\"; } }); if (d.lineAuto) $(\"#i-cat\").dataset.blAuto = \"1\"; ubInvLine(d); } catch(e){}",
  },
  {
    name: "bl-inv-save",
    find: "    out.dueDate = out.retainage ? \"\" : out.dueOverride ? $(\"#i-due\").value : net30(out.invoiceDate);",
    replace: "    out.dueDate = out.retainage ? \"\" : out.dueOverride ? $(\"#i-due\").value : net30(out.invoiceDate);\n    out.lineAuto = !!out.category && $(\"#i-cat\").dataset.blAuto === \"1\";",
  },
  // saved without a line while the vendor has several accepted proposals → one Needs Your Call "assign" item (never
  // for suppliers or EAS Framing; never twice for the same bill: its dismissKey)
  {
    name: "bl-inv-ask",
    find: "      await D(\"invoices/\" + d.id).set(out);\n      removed.forEach(id => delAsset(id));",
    replace: "      await D(\"invoices/\" + d.id).set(out);\n      removed.forEach(id => delAsset(id));\n      try { if (!out.category) { const a = ubBL.forBill({invoice:{...out, id:d.id}, estimates, categories:project.categories, path:\"projects/\" + pid + \"/invoices/\" + d.id});\n        if (a.ask && !reviewItems.some(r => r.dismissKey === a.ask.dismissKey)) await D(\"review/bl_\" + d.id).set(a.ask); } } catch(e){}",
  },
    // the Hub's proposal form: "Budget line" is the type-ahead (type to filter, "+ Add" a new line, the company list)
  {
    name: "bl-est-typeahead",
    find: "  slotWidget($(\"#e-slots\"), d, [[\"estimate\",LB(\"hub.m.est.slotEst\")],[\"contract\",LB(\"hub.m.est.slotContract\")]], uploaded, removed);",
    replace: "  slotWidget($(\"#e-slots\"), d, [[\"estimate\",LB(\"hub.m.est.slotEst\")],[\"contract\",LB(\"hub.m.est.slotContract\")]], uploaded, removed);\n  try { ubLineBox($(\"#e-cat\")); } catch(e){}",
  },
  { name: "bl-style", find: '<section id="v-budget" class="stack" hidden></section>', replace: '<section id="v-budget" class="stack" hidden></section>' + STYLE + LP_STYLE },
];

function apply(html: string, fixes: Fix[]): string {
  let out = html;
  for (const f of fixes) {
    if (out.split(f.find).length - 1 !== 1) return html;
    out = out.replace(f.find, () => f.replace);
  }
  return out;
}
/** The Hub page with the budget ↔ estimates link; unchanged if any text it hooks into moved (all fixes or none). */
export const withBudgetLink = (html: string): string => apply(html, BUDGETLINK_FIXES);
/** For tests: which fixes don't find their text exactly once. */
export const budgetLinkMisses = (html: string) => BUDGETLINK_FIXES.filter((f) => html.split(f.find).length - 1 !== 1).map((f) => f.name);
