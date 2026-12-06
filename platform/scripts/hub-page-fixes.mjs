// Small fixes applied to the artifact's page when it is copied into the website (scripts/hub-page.mjs).
// Each one names the exact text it replaces; if the artifact changes that text, the copy stops with
// an error instead of silently skipping the fix. Fixes should also be made in the artifact itself.
export const PAGE_FIXES = [
  {
    // Punch drawer: all text boxes shared one 0.7 s save timer, so typing in a second box within
    // 0.7 s of the first cancelled the first box's save (found in the 2026-12-03 rehearsal: a title
    // typed just before the notes was lost). Now switching boxes saves the first one right away.
    name: "punch-drawer-save-timer",
    find: 'clearTimeout(pSaveT); pSaveT = setTimeout(() => pSet(id, {[k]:v}, `Changed the ${P_FLD[k]}`), k === "due" || k === "endDate" ? 0 : 700);',
    replace: 'if (pSaveT && pSaveT.k !== k) { clearTimeout(pSaveT.t); pSaveT.run(); } else if (pSaveT) clearTimeout(pSaveT.t); { const run = () => { if (pSaveT && pSaveT.run === run) pSaveT = null; pSet(id, {[k]:v}, `Changed the ${P_FLD[k]}`); }; pSaveT = {k, run, t:setTimeout(run, k === "due" || k === "endDate" ? 0 : 700)}; }',
  },
  {
    // Punch status labels: a punch item with a status the page doesn't know (anything but todo/doing/done,
    // e.g. "open" from another source or an older record) crashed the whole Hub page ("reading 'l'").
    // Found by the nightly test copy 2026-12-06. Unknown statuses now show as "To Do".
    name: "punch-unknown-status",
    find: 'const P_ST = {todo:{l:"To Do", c:"#a0a6ad"}, doing:{l:"In Progress", c:"#6aa8ff"}, done:{l:"Done", c:"#5ee69a"}};',
    replace: 'const P_ST = new Proxy({todo:{l:"To Do", c:"#a0a6ad"}, doing:{l:"In Progress", c:"#6aa8ff"}, done:{l:"Done", c:"#5ee69a"}}, {get:(o, k) => (k in o ? o[k] : typeof k === "string" ? o.todo : undefined)});',
  },
  {
    // New record and file ids came from Math.random(), which is predictable (security audit 2026-12-06, check 13).
    // Ids don't grant access on their own (the database checks every read and write), but they now come from
    // the browser's cryptographic random source like every other id in the app.
    name: "crypto-ids",
    find: 'const uid = p => p + "_" + Date.now().toString(36) + Math.random().toString(36).slice(2,7);',
    replace: 'const uid = p => p + "_" + Date.now().toString(36) + Array.from(crypto.getRandomValues(new Uint8Array(6)), b => b.toString(16).padStart(2, "0")).join("");',
  },
  {
    // Add a Project (owner request 2026-12-06): the first box is the project's address / lot (it is the project's
    // name, as the projects are named today), the second is the type of construction, picked from a list.
    // Stored on the project record as `type` (DATA-MAP §8m).
    name: "add-project-address-and-type",
    find: `      <label class="field span3"><span>Project name <span class="req">*</span></span><input class="input" id="np-name" placeholder="e.g. 306 N Willow"></label>
      <label class="field span3"><span>Address / lot</span><input class="input" id="np-addr"></label>`,
    replace: `      <label class="field span3"><span>Project address / lot <span class="req">*</span></span><input class="input" id="np-name" placeholder="e.g. 306 N Willow, or Lot AR-54"></label>
      <label class="field span3"><span>Type of construction</span><select class="input" id="np-type"><option value="">Choose…</option>\${PROJECT_TYPES.map(t => \`<option>\${esc(t)}</option>\`).join("")}</select></label>`,
  },
  {
    name: "add-project-save-type",
    find: `    if (!name){ const e = $("#np-err"); e.textContent = "Give the project a name."; e.hidden = false; return; }`,
    replace: `    if (!name){ const e = $("#np-err"); e.textContent = "Enter the project's address or lot."; e.hidden = false; return; }`,
  },
  {
    name: "add-project-save-fields",
    find: `{name, address:$("#np-addr").value.trim(), lender:""`,
    replace: `{name, address:name, type:$("#np-type").value, lender:""`,
  },
  {
    name: "project-types-list",
    find: `function openAddProject(){`,
    replace: `const PROJECT_TYPES = ["Residential new build","Residential remodel","Kitchen remodel","Bathroom remodel","Addition","Basement finish","Deck / porch","Exterior (roof, siding, windows)","Interior finish / paint","Commercial new build","Commercial remodel / tenant finish","Repair / warranty","Other"];
function openAddProject(){`,
  },
  {
    // Project Settings: the type can be changed later (an older project without one shows "Choose…").
    name: "project-settings-type",
    find: `      <label class="field span2"><span>Property address</span><input class="input" id="s-addr" value="\${esc(project.address)}"></label>`,
    replace: `      <label class="field span2"><span>Property address</span><input class="input" id="s-addr" value="\${esc(project.address)}"></label>
      <label class="field span3"><span>Type of construction</span><select class="input" id="s-type"><option value="">Choose…</option>\${[...new Set([...PROJECT_TYPES, ...(project.type ? [project.type] : [])])].map(t => \`<option\${t === project.type ? " selected" : ""}>\${esc(t)}</option>\`).join("")}</select></label>`,
  },
  {
    name: "project-settings-save-type",
    find: `address:$("#s-addr").value.trim(), lender:$("#s-lender").value.trim(),`,
    replace: `address:$("#s-addr").value.trim(), type:$("#s-type").value, lender:$("#s-lender").value.trim(),`,
  },
  {
    // "Schedule" is called "Phases / Schedule" everywhere in the Hub (owner request 2026-12-06).
    name: "phases-schedule-tab",
    find: `aria-label="Schedule" type="button">`,
    replace: `aria-label="Phases / Schedule" type="button">`,
  },
  {
    name: "phases-schedule-label",
    find: `<span class="side-lbl">Schedule<span class="side-n" id="c-ph">`,
    replace: `<span class="side-lbl">Phases / Schedule<span class="side-n" id="c-ph">`,
  },
  {
    name: "phases-schedule-title",
    find: `closeout:"Closeout", schedule:"Schedule",`,
    replace: `closeout:"Closeout", schedule:"Phases / Schedule",`,
  },
  {
    name: "phases-schedule-heading",
    find: `<div class="toolbar"><div class="grow"><h2>Schedule</h2>`,
    replace: `<div class="toolbar"><div class="grow"><h2>Phases / Schedule</h2>`,
  },
  {
    // Invoices: a visible "Pay online (n)" button next to the filters that shows only the bills with a pay link
    // (owner request 2026-12-06). Same as the existing "Pay Online Available" status filter; each bill keeps its
    // "Pay Online ↗" button that opens the vendor's pay page.
    name: "pay-online-button",
    find: `</select>
        <select class="input" id="f-bill"`,
    replace: `</select>
        <button class="btn" id="f-payon" type="button" aria-pressed="false" hidden>Pay online <span id="f-payon-n"></span></button>
        <select class="input" id="f-bill"`,
  },
  {
    name: "pay-online-button-wire",
    find: `["#f-q","#f-status","#f-cat","#f-draw","#f-bill"].forEach(s => $(s).addEventListener("input", renderInvoices));`,
    replace: `["#f-q","#f-status","#f-cat","#f-draw","#f-bill"].forEach(s => $(s).addEventListener("input", renderInvoices));
$("#f-payon").onclick = () => { const s = $("#f-status"); s.value = s.value === "payonline" ? "" : "payonline"; renderInvoices(); };`,
  },
  {
    name: "pay-online-button-count",
    find: `function filteredInvoices(){
  const q = `,
    replace: `function filteredInvoices(){
  { const b = $("#f-payon"), on = $("#f-status").value === "payonline", n = invoices.filter(payable).length;
    if (b) { b.hidden = !n && !on; $("#f-payon-n").textContent = n ? "(" + n + ")" : ""; b.setAttribute("aria-pressed", on ? "true" : "false"); } }
  const q = `,
  },
];
export function applyPageFixes(html) {
  for (const f of PAGE_FIXES) {
    const n = html.split(f.find).length - 1;
    if (n !== 1) throw new Error(`page fix "${f.name}": expected the text once, found it ${n} times`);
    html = html.replace(f.find, () => f.replace);
  }
  return html;
}
