// Project status on the Hub (owner OK 2026-12-11: "Yes every project is going to need a status."; migration 0052,
// DATA-MAP §8am). Values: Bidding, Active, On hold, Closed; a project without one reads as Active.
//  - Project header: a small status chip next to the name. Owner / admin / office (window.__ubCanStatus, set by
//    src/app/hub/route.ts) tap it for a menu of the four; everyone else on the staff sees it read-only. A Closed project
//    shows a "Closed" banner under the header, with Reopen for those same roles.
//  - Project Settings: a Status box (owner / admin / office only).
//  - Lists: the project picker (src/hub/picker.ts), Company View's Projects box and All Projects (src/hub/allprojects.ts)
//    show Active, On hold and Bidding (the last two labeled) and hide Closed, with "Show closed (n)" to bring them back
//    (this browser tab only). A closed project opened directly (a link, the remembered last project, the picker with
//    closed shown) still opens normally; it leaves the picker once another project is opened.
//  - Cross-job lists keep a closed project's OPEN items: Needs Your Call (every item there is open), Needs Attention
//    (overdue bills: money still owed; change-order flags; overdue closeout items), draws waiting for funding, unpaid
//    invoices in All Projects › Invoices and open inspections. An expired estimate on a closed project is no longer
//    flagged. Nothing about a closed project's records, files, money or history changes.
//  - Guests (Portals) never get this: the guest page isn't built with withStatus, and the database never sends them the
//    field (0052).
// Added like the other Hub features: each hook names the exact text it expects once; if the page changed, the Hub loads
// without project status (withStatus returns the page unchanged) rather than break.
// Security (14-attacks check 11): the chip, menu, banner and Settings box are built with createElement / textContent;
// the few HTML-template additions (option attribute, list tags) only carry one of four fixed words.
// Motion (docs/design/MOTION.md): the status menu grows from 96% out of the chip with --dur-pop / --ease-out and leaves
// with --dur-out; colour changes only on hover with a mouse; nothing moves with Reduce Motion.

export const STATUS_STYLE = `<style>
.ub-ps-head{display:flex;align-items:center;gap:10px;max-width:100%;min-width:0}
.ub-ps-head h1{min-width:0}
.ub-ps-chip{flex:none;display:inline-flex;align-items:center;gap:6px;height:24px;padding:0 10px;border-radius:999px;border:1px solid rgba(255,255,255,.18);
  background:rgba(255,255,255,.08);color:rgba(255,255,255,.9);font:600 12px "IBM Plex Sans",system-ui,sans-serif;white-space:nowrap;
  transition:background-color var(--dur-press,120ms) var(--ease-out,cubic-bezier(.23,1,.32,1)),transform var(--dur-press,120ms) var(--ease-out,cubic-bezier(.23,1,.32,1))}
.ub-ps-chip::before{content:"";width:7px;height:7px;border-radius:50%;background:var(--ps,#5ee69a)}
button.ub-ps-chip{cursor:pointer}
button.ub-ps-chip:active{transform:scale(.97)}
button.ub-ps-chip:focus-visible{outline:2px solid rgba(255,255,255,.6);outline-offset:2px}
@media (hover:hover) and (pointer:fine){button.ub-ps-chip:hover{background:rgba(255,255,255,.16)}}
.ub-ps-active{--ps:#5ee69a}.ub-ps-bidding{--ps:#6aa8ff}.ub-ps-on_hold{--ps:#ffc95c}.ub-ps-closed{--ps:#a9a6ad}
html:not(.ub-live) #ub-ps-chip{visibility:hidden}
.ub-ps-menu{position:fixed;z-index:210;min-width:240px;padding:6px;border-radius:14px;background:rgba(22,22,25,.96);color:#f3f2f0;
  border:1px solid rgba(255,255,255,.14);box-shadow:0 24px 60px rgba(0,0,0,.45);font:14px "IBM Plex Sans",system-ui,sans-serif;
  transform-origin:top left;opacity:0;transform:scale(.96);pointer-events:none;
  transition:opacity var(--dur-out,120ms) var(--ease-out,cubic-bezier(.23,1,.32,1)),transform var(--dur-out,120ms) var(--ease-out,cubic-bezier(.23,1,.32,1))}
.ub-ps-menu.on{opacity:1;transform:none;pointer-events:auto;transition-duration:var(--dur-pop,180ms)}
.ub-ps-menu[hidden]{display:none}
.ub-ps-opt{display:flex;align-items:flex-start;gap:10px;width:100%;min-height:44px;padding:8px 10px;border:0;border-radius:10px;background:transparent;color:inherit;font:inherit;text-align:left;cursor:pointer}
.ub-ps-opt::before{content:"";flex:none;width:9px;height:9px;margin-top:6px;border-radius:50%;background:var(--ps,#5ee69a)}
.ub-ps-opt span{display:flex;flex-direction:column;gap:2px}
.ub-ps-opt small{font-size:12px;color:rgba(255,255,255,.6)}
.ub-ps-opt[aria-checked="true"]{background:rgba(255,255,255,.1)}
.ub-ps-opt:focus-visible{outline:2px solid rgba(255,255,255,.6);outline-offset:-2px}
@media (hover:hover) and (pointer:fine){.ub-ps-opt:hover{background:rgba(255,255,255,.07)}}
.ub-ps-banner{display:flex;align-items:center;justify-content:space-between;gap:10px 16px;flex-wrap:wrap;margin:10px 0 0;padding:10px 16px;border-radius:16px;
  background:rgba(22,21,23,.95);border:1px solid rgba(169,166,173,.45);color:#fff;font:14px/1.4 "IBM Plex Sans",system-ui,sans-serif}
.ub-ps-banner[hidden]{display:none}
.ub-ps-banner b{font-weight:700}
.ub-ps-tag{display:inline-block;margin-left:6px;padding:0 7px;border-radius:999px;font-size:11px;font-weight:600;line-height:18px;vertical-align:1px;
  background:rgba(255,255,255,.1);color:rgba(255,255,255,.85);border:1px solid var(--ps,rgba(255,255,255,.2))}
.ub-ps-toggle{border:0;background:transparent;color:#9cc3ff;font:600 12.5px "IBM Plex Sans",system-ui,sans-serif;cursor:pointer;padding:6px 4px;border-radius:8px}
.ub-ps-toggle:focus-visible{outline:2px solid rgba(255,255,255,.6)}
@media (prefers-reduced-motion:reduce){.ub-ps-menu,.ub-ps-menu.on,.ub-ps-chip{transition:none}.ub-ps-menu{transform:none}}
@media print{.ub-ps-menu,button.ub-ps-chip,.ub-ps-banner button{display:none}}
</style>`;

// Inside the page's own script, next to the project list (it uses projects, pid, project, db, LB, toast, guardWrite).
const PAGE_JS = `
/* ---------- project status (src/hub/status.ts, 0052) ---------- */
const PST = ["bidding","active","on_hold","closed"];
const pst = p => p && PST.includes(p.status) ? p.status : "active";
let pstClosedOn = (() => { try { return sessionStorage.getItem("ub-show-closed") === "1"; } catch(e){ return false; } })();
const pstVis = p => pstClosedOn || pst(p) !== "closed";
const pstShown = () => projects.filter(p => pstVis(p) || p.id === pid);
const pstFirst = () => { const l = projects.filter(pstVis).sort((a,b) => projName(a).localeCompare(projName(b))); return l[0] ? l[0].id : (projects[0] ? projects[0].id : ""); };
const pstWord = s => LB("hub.ps." + s);
const pstTag = p => { const s = pst(p); return s === "active" ? "" : '<span class="ub-ps-tag ub-ps-' + s + '">' + esc(pstWord(s)) + '</span>'; };
const pstCan = () => window.__ubCanStatus === true;
window.__ubPS = {
  of: pst, vis: pstVis, word: pstWord,
  get showClosed(){ return pstClosedOn; },
  closedN: () => projects.filter(p => pst(p) === "closed").length,
  get can(){ return pstCan(); },
  setShowClosed(v){
    pstClosedOn = !!v; try { sessionStorage.setItem("ub-show-closed", pstClosedOn ? "1" : "0"); } catch(e){}
    fillProjects(); if (pid === COMPANY) renderCompany();
    try { document.dispatchEvent(new CustomEvent("ub-ps-change")); } catch(e){}
  },
  set(id, s){
    if (!pstCan() || !PST.includes(s) || !id || id === COMPANY) return Promise.resolve(false);
    if (!guardWrite()) return Promise.resolve(false);
    return Promise.resolve(db.doc("projects/" + id).update({status:s, updatedAt:new Date().toISOString()})).then(() => true);
  }
};
function pstHeader(){
  const h = document.getElementById("tb-name"); if (!h) return;
  let row = h.parentNode.classList.contains("ub-ps-head") ? h.parentNode : null;
  if (!row){ row = document.createElement("div"); row.className = "ub-ps-head"; h.parentNode.insertBefore(row, h); row.appendChild(h); }
  let chip = document.getElementById("ub-ps-chip");
  if (!pid || pid === COMPANY){ if (chip) chip.hidden = true; pstBanner(""); return; }
  const s = pst(project), can = pstCan();
  if (!chip || chip.tagName !== (can ? "BUTTON" : "SPAN")){
    if (chip) chip.remove();
    chip = document.createElement(can ? "button" : "span"); chip.id = "ub-ps-chip";
    if (can){ chip.type = "button"; chip.setAttribute("aria-haspopup", "menu"); chip.setAttribute("aria-expanded", "false"); chip.addEventListener("click", pstMenu); }
    row.appendChild(chip);
  }
  chip.hidden = false; chip.className = "ub-ps-chip ub-ps-" + s; chip.setAttribute("data-st", s); chip.textContent = pstWord(s);
  chip.setAttribute(can ? "aria-label" : "title", can ? LB("hub.ps.changeAria", {s:pstWord(s)}) : LB("hub.ps.readOnly"));
  pstBanner(s === "closed" ? pid : "");
}
function pstBanner(id){
  let b = document.getElementById("ub-ps-banner");
  if (!id){ if (b){ b.hidden = true; b.removeAttribute("data-pid"); } return; }
  if (!b){ b = document.createElement("div"); b.id = "ub-ps-banner"; b.className = "ub-ps-banner"; b.setAttribute("role", "status");
    const t = document.querySelector("header.titleblock"); if (!t) return; t.parentNode.insertBefore(b, t.nextSibling); }
  b.hidden = false;
  if (b.getAttribute("data-pid") === id) return;
  b.setAttribute("data-pid", id); b.textContent = "";
  const sp = document.createElement("span"), strong = document.createElement("b");
  strong.textContent = pstWord("closed"); sp.appendChild(strong); sp.appendChild(document.createTextNode(" · " + LB("hub.ps.closedBanner"))); b.appendChild(sp);
  if (pstCan()){ const r = document.createElement("button"); r.type = "button"; r.className = "btn btn-sm"; r.id = "ub-ps-reopen"; r.textContent = LB("hub.ps.reopen");
    r.addEventListener("click", () => { r.disabled = true; window.__ubPS.set(id, "active").then(ok => { if (ok) toast(LB("hub.ps.reopened")); }, () => {}).then(() => { r.disabled = false; }); });
    b.appendChild(r); }
}
let pstMenuEl = null, pstMenuT = 0;
function pstClose(back){
  const m = pstMenuEl, chip = document.getElementById("ub-ps-chip"); if (!m || m.hidden) return;
  m.classList.remove("on"); if (chip) chip.setAttribute("aria-expanded", "false");
  pstMenuT = setTimeout(() => { m.hidden = true; }, 130);
  if (back && chip) chip.focus({preventScroll:true});
}
function pstMenu(e){
  const chip = e.currentTarget;
  if (pstMenuEl && !pstMenuEl.hidden && pstMenuEl.classList.contains("on")){ pstClose(true); return; }
  clearTimeout(pstMenuT);
  if (!pstMenuEl){
    pstMenuEl = document.createElement("div"); pstMenuEl.id = "ub-ps-menu"; pstMenuEl.className = "ub-ps-menu"; pstMenuEl.setAttribute("role", "menu"); pstMenuEl.hidden = true;
    pstMenuEl.setAttribute("aria-label", LB("hub.ps.menuAria"));
    document.body.appendChild(pstMenuEl);
    pstMenuEl.addEventListener("keydown", ev => {
      const a = Array.prototype.slice.call(pstMenuEl.querySelectorAll(".ub-ps-opt")), i = a.indexOf(document.activeElement);
      if (ev.key === "ArrowDown"){ ev.preventDefault(); a[(i + 1) % a.length].focus(); }
      else if (ev.key === "ArrowUp"){ ev.preventDefault(); a[(i - 1 + a.length) % a.length].focus(); }
      else if (ev.key === "Escape"){ ev.preventDefault(); pstClose(true); }
      else if (ev.key === "Tab"){ pstClose(false); }
    });
    document.addEventListener("pointerdown", ev => { const c = document.getElementById("ub-ps-chip"); if (pstMenuEl && !pstMenuEl.hidden && !pstMenuEl.contains(ev.target) && !(c && c.contains(ev.target))) pstClose(false); }, true);
  }
  const m = pstMenuEl, cur = pst(project), id = pid;
  m.textContent = "";
  PST.forEach(s => {
    const o = document.createElement("button"); o.type = "button"; o.className = "ub-ps-opt ub-ps-" + s; o.setAttribute("role", "menuitemradio"); o.setAttribute("aria-checked", String(s === cur)); o.setAttribute("data-st", s);
    const t = document.createElement("span"), b = document.createElement("b"), sm = document.createElement("small");
    b.textContent = pstWord(s); sm.textContent = LB("hub.ps.hint." + s); t.appendChild(b); t.appendChild(sm); o.appendChild(t);
    o.addEventListener("click", () => { pstClose(true); if (s === cur) return; window.__ubPS.set(id, s).then(ok => { if (ok) toast(LB("hub.ps.saved", {s:pstWord(s)})); }, () => {}); });
    m.appendChild(o);
  });
  const r = chip.getBoundingClientRect(), w = Math.min(280, innerWidth - 16);
  m.style.left = Math.max(8, Math.min(r.left, innerWidth - w - 8)) + "px"; m.style.top = (r.bottom + 6) + "px";
  m.hidden = false; chip.setAttribute("aria-expanded", "true");
  requestAnimationFrame(() => { m.classList.add("on"); const c = m.querySelector('[aria-checked="true"]') || m.querySelector(".ub-ps-opt"); if (c) c.focus({preventScroll:true}); });
}
function pstSettings(){
  if (!pstCan()) return;
  const nm = document.getElementById("s-name"); if (!nm || document.getElementById("s-status")) return;
  const l = document.createElement("label"); l.className = "field"; const sp = document.createElement("span"); sp.textContent = LB("hub.ps.label"); l.appendChild(sp);
  const sel = document.createElement("select"); sel.className = "input"; sel.id = "s-status";
  PST.forEach(s => { const o = document.createElement("option"); o.value = s; o.textContent = pstWord(s); sel.appendChild(o); });
  sel.value = pst(project); l.appendChild(sel);
  const h = document.createElement("span"); h.className = "faint"; h.style.fontSize = "12px"; h.textContent = LB("hub.ps.settingsHint"); l.appendChild(h);
  const f = nm.closest(".field"); f.parentNode.insertBefore(l, f.nextSibling);
}
function pstSave(){ const sel = document.getElementById("s-status"); if (!sel || !pstCan() || !PST.includes(sel.value) || sel.value === pst(project)) return {}; return {status:sel.value}; }
function pstCompany(){
  const head = document.querySelector("#cb-proj .panel-head"); if (!head) return;
  const n = window.__ubPS.closedN(); if (!n && !pstClosedOn) return;
  const b = document.createElement("button"); b.type = "button"; b.className = "ub-ps-toggle"; b.id = "ub-ps-co-toggle"; b.style.marginLeft = "auto";
  b.setAttribute("aria-pressed", String(pstClosedOn)); b.textContent = pstClosedOn ? LB("hub.ps.hideClosed") : LB("hub.ps.showClosed", {n:n});
  b.addEventListener("click", () => window.__ubPS.setShowClosed(!pstClosedOn));
  head.appendChild(b);
}
`;

type Fix = { name: string; find: string; replace: string };
const SAVE_TAIL = 'loanNumber:$("#s-loanno").value.trim(), loanAmount:num($("#s-loan").value), updatedAt:new Date().toISOString()}';
const SETTINGS_INIT = '$("#m-x").onclick = cancelModal; $("#s-cancel").onclick = cancelModal;';
export const STATUS_FIXES: Fix[] = [
  { name: "ps-script", find: 'const projName = p => (p && (p.name || p.id)) || "Project";', replace: 'const projName = p => (p && (p.name || p.id)) || "Project";\n' + PAGE_JS },
  // picker: closed projects only when shown (or open right now); each option carries its status for the labels
  { name: "ps-fill", find: "const list = projects.slice().sort((a,b) => projName(a).localeCompare(projName(b)));", replace: "const list = pstShown().sort((a,b) => projName(a).localeCompare(projName(b)));" },
  { name: "ps-option", find: '<option value="${esc(p.id)}">${esc(projName(p))}</option>', replace: '<option value="${esc(p.id)}" data-st="${pst(p)}">${esc(projName(p))}</option>' },
  // the first visit opens the first project that isn't closed (a remembered closed project still opens)
  { name: "ps-boot", find: "(projects[0] ? projects[0].id : COMPANY)", replace: "(pstFirst() || COMPANY)" },
  // header chip + Closed banner
  { name: "ps-header", find: '$("#tb-name").textContent = project.name || "Project";', replace: '$("#tb-name").textContent = project.name || "Project";\n  try { pstHeader(); } catch(e){}' },
  { name: "ps-company-header", find: '$("#tb-name").textContent = "Ultra Builders · " + LB("hub.m.co.all");', replace: '$("#tb-name").textContent = "Ultra Builders · " + LB("hub.m.co.all");\n  try { pstHeader(); } catch(e){}' },
  // Company View: the count, the Projects box (hidden closed, labels, toggle); expired estimates of closed jobs aren't flagged
  { name: "ps-co-count", find: '$("#tb-addr").textContent = LBn("hub.m.co.active", projects.length);', replace: '$("#tb-addr").textContent = LBn("hub.m.co.active", projects.filter(p => pst(p) !== "closed").length);' },
  { name: "ps-co-jobs", find: 'LB("hub.m.co.jobs"), P.length,', replace: 'LB("hub.m.co.jobs"), P.filter(pstVis).length,' },
  { name: "ps-co-projn", find: 'LB("hub.m.co.projects"), P.length,', replace: 'LB("hub.m.co.projects"), P.filter(pstVis).length,' },
  { name: "ps-co-rows", find: '${rows.map(r => `<div class="lrow" data-pick="${esc(r.p.id)}"', replace: '${rows.filter(r => pstVis(r.p)).map(r => `<div class="lrow" data-pick="${esc(r.p.id)}"' },
  { name: "ps-co-tag", find: '<div class="lrow-t">${esc(projName(r.p))}</div>', replace: '<div class="lrow-t">${esc(projName(r.p))}${pstTag(r.p)}</div>' },
  { name: "ps-co-est", find: 'est.forEach(e => { if (estState(e) === "expired")', replace: 'est.forEach(e => { if (pst(p) !== "closed" && estState(e) === "expired")' },
  { name: "ps-co-toggle", find: 'applyOrder($("#v-company .boxes"), COMPANY);', replace: 'applyOrder($("#v-company .boxes"), COMPANY);\n  try { pstCompany(); } catch(e){}' },
  // Settings: the Status box (owner / admin / office) and its save
  { name: "ps-settings", find: SETTINGS_INIT, replace: SETTINGS_INIT + "\n  try { pstSettings(); } catch(e){}" },
  { name: "ps-save", find: SAVE_TAIL, replace: SAVE_TAIL.replace("updatedAt:", "...pstSave(), updatedAt:") },
];

// All fixes or none: if any text moved, the Hub loads exactly as before (no project status).
export function withStatus(html: string): string {
  let out = html;
  for (const f of STATUS_FIXES) {
    if (out.split(f.find).length - 1 !== 1) return html;
    out = out.replace(f.find, () => f.replace);
  }
  return out;
}
