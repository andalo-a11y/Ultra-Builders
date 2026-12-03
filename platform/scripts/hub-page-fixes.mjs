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
];
export function applyPageFixes(html) {
  for (const f of PAGE_FIXES) {
    const n = html.split(f.find).length - 1;
    if (n !== 1) throw new Error(`page fix "${f.name}": expected the text once, found it ${n} times`);
    html = html.replace(f.find, () => f.replace);
  }
  return html;
}
