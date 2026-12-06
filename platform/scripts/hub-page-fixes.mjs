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
];
export function applyPageFixes(html) {
  for (const f of PAGE_FIXES) {
    const n = html.split(f.find).length - 1;
    if (n !== 1) throw new Error(`page fix "${f.name}": expected the text once, found it ${n} times`);
    html = html.replace(f.find, () => f.replace);
  }
  return html;
}
