// Design clean-up part 1 (owner OK 2026-12-09, reports/Layout and design audit.md items 4, 8, 9 and the slow-load layout).
// Page fixes in the same form as hub-page-fixes.mjs (each names the exact text it replaces, once); listed there last.
// Generated strings are JSON-quoted so the page's own ${…} stay as they are.
export const CLEANUP_FIXES = [
  // Overview > Budget vs. Actual showed "undefined" for bills with no budget line: the Uncategorized row had no shown name.
  { name: "cleanup-budget-uncategorized-name",
    find: "rows.push({id:\"\", name:LB(\"hub.m.uncat\"), code:\"\"",
    replace: "rows.push({id:\"\", name:LB(\"hub.m.uncat\"), shown:LB(\"hub.m.uncat\"), code:\"\"" },
  // Overview > Budget box with no budget: "No budget set" instead of "of $0" and an empty meter.
  { name: "cleanup-overview-budget-none",
    find: "<span class=\"faint\">${LB(\"hub.m.ov.ofAmt\", {amt:money0(budget)})}</span></div><div class=\"meter ${usedPct > 100 ? \"over\" : \"\"}\"><span style=\"width:${Math.min(usedPct,100)}%\"></span></div>",
    replace: "<span class=\"faint\">${budget ? LB(\"hub.m.ov.ofAmt\", {amt:money0(budget)}) : LB(\"hub.m.ov.noBudgetSet\")}</span></div>${budget ? `<div class=\"meter ${usedPct > 100 ? \"over\" : \"\"}\"><span style=\"width:${Math.min(usedPct,100)}%\"></span></div>` : \"\"}" },
  // Overview > Budget box: a line with bills but no budget said "$4,200 of no budget · 100% · Over"; now "$4,200 invoiced, no budget line" with a No budget pill.
  { name: "cleanup-overview-budget-line-none",
    find: "return lrow(r.shown, (r.code ? r.code + \" \" : \"\") + r.shown, LB(\"hub.m.aOfB\", {a:money0(r.invoiced), b:(r.budget ? money0(r.budget) : LB(\"hub.m.noBudgetLc\"))}), Math.round(pct) + \"%\", over ? pillH(\"overdue\",LB(\"hub.m.over\")) : \"\", \"\"); }",
    replace: "return r.budget ? lrow(r.shown, (r.code ? r.code + \" \" : \"\") + r.shown, LB(\"hub.m.aOfB\", {a:money0(r.invoiced), b:money0(r.budget)}), Math.round(pct) + \"%\", over ? pillH(\"overdue\",LB(\"hub.m.over\")) : \"\", \"\") : lrow(r.shown, (r.code ? r.code + \" \" : \"\") + r.shown, LB(\"hub.m.ov.invNoLine\", {amt:money0(r.invoiced)}), \"\", pillH(\"partial\",LB(\"hub.m.bud.noBudget\")), \"\"); }" },
  // Closeout rows showed only "?" when a record had no item text (an older copy stored it as title). clName() shows item, else title, else "Unnamed item".
  { name: "cleanup-closeout-name-helper",
    find: "const lrow = (name, title, sub, right, pill, open) =>",
    replace: "const clName = c => String(c.item || c.title || \"\").trim() || LB(\"hub.m.cl.noName\");\nconst lrow = (name, title, sub, right, pill, open) =>" },
  // Closeout table uses clName().
  { name: "cleanup-closeout-name-table",
    find: "<td><div class=\"vendor\">${esc(c.item)}</div>",
    replace: "<td><div class=\"vendor\">${esc(clName(c))}</div>" },
  // Overview Closeout box uses clName().
  { name: "cleanup-closeout-name-box",
    find: "return lrow(c.responsible || c.item, c.item, (c.responsible ?",
    replace: "return lrow(c.responsible || clName(c), clName(c), (c.responsible ?" },
  // Overview Needs Attention uses clName() for late closeout items.
  { name: "cleanup-closeout-name-attention",
    find: "html:lrow(c.responsible || c.item, c.item, LB(\"hub.m.wasDue\"",
    replace: "html:lrow(c.responsible || clName(c), clName(c), LB(\"hub.m.wasDue\"" },
  // Budget tab: is any budget entered?
  { name: "cleanup-budget-empty-flag",
    find: "  const rows = catRows();\n  const tb = sum(rows, r => r.budget)",
    replace: "  const rows = catRows(), noBud = !rows.some(r => r.budget > 0);\n  const tb = sum(rows, r => r.budget)" },
  // Budget tab with no budget: no division groups of empty lines.
  { name: "cleanup-budget-empty-nogroups",
    find: "  if (grouped){\n    const groups = [];",
    replace: "  if (grouped && !noBud){\n    const groups = [];" },
  // Budget tab with no budget: only the lines that have bills or quotes, not ~30 rows of dashes.
  { name: "cleanup-budget-empty-rows",
    find: "} else body = rows.map(line).join(\"\");",
    replace: "} else body = rows.filter(r => !noBud || r.invoiced || r.quoted).map(line).join(\"\");" },
  // Budget tab with no budget: one sentence and a Set up budget button (money people only see this tab).
  { name: "cleanup-budget-empty-box",
    find: "    <div class=\"table-wrap\"><table style=\"min-width:900px\">",
    replace: "    ${noBud ? `<div class=\"empty panel\"><h3>${LB(\"hub.m.bud.emptyH\")}</h3><p>${LB(\"hub.m.bud.emptyP\")}</p><button class=\"btn btn-primary\" type=\"button\" id=\"bud-setup\">${LB(\"hub.m.bud.setUp\")}</button></div>` : \"\"}${noBud && !body ? \"\" : `<div class=\"table-wrap\"><table style=\"min-width:900px\">" },
  // Closes the conditional table and wires Set up budget.
  { name: "cleanup-budget-empty-close",
    find: "    </table></div>`;\n  $(\"#btn-edit-bud\").onclick = openBudget;",
    replace: "    </table></div>`}`;\n  $(\"#btn-edit-bud\").onclick = openBudget;\n  { const b = document.getElementById(\"bud-setup\"); if (b) b.onclick = openBudget; }" },
  // Slow connections: Lender / Loan cells start hidden; tbCells() shows them once they have a value.
  { name: "cleanup-money-cells-hidden-1",
    find: "<div class=\"tb-cell\"><span class=\"label\">Lender</span>",
    replace: "<div class=\"tb-cell\" hidden><span class=\"label\">Lender</span>" },
  // Same for Loan no.
  { name: "cleanup-money-cells-hidden-2",
    find: "<div class=\"tb-cell\"><span class=\"label\">Loan no.</span>",
    replace: "<div class=\"tb-cell\" hidden><span class=\"label\">Loan no.</span>" },
  // Same for Loan amount.
  { name: "cleanup-money-cells-hidden-3",
    find: "<div class=\"tb-cell\"><span class=\"label\">Loan amount</span>",
    replace: "<div class=\"tb-cell\" hidden><span class=\"label\">Loan amount</span>" },
  // The project has arrived: the title skeleton gives way.
  { name: "cleanup-live-project",
    find: "projUnsubs.push(PD().onSnapshot(s => { project = s.exists",
    replace: "projUnsubs.push(PD().onSnapshot(s => { document.documentElement.classList.add(\"ub-live\"); project = s.exists" },
  // Company view: no project to wait for.
  { name: "cleanup-live-company",
    find: "function openCompany(){",
    replace: "function openCompany(){\n  document.documentElement.classList.add(\"ub-live\");" },
  // Phone cards and the loading skeleton (CSS).
  { name: "cleanup-style",
    find: ".glegend i.gbase{height:4px}",
    replace: ".glegend i.gbase{height:4px}\n/* ===== Design clean-up 2026-12-09 (scripts/hub-page-cleanup.mjs) ===== */\n/* Phones: every table row is a card (name first, then money and status, then \"label: value\" lines). The cells are\n   labelled from their column heading by ubCards() below; computers keep the table. Nothing is added or removed: a cell a\n   person can't see today isn't on the page, so it isn't on the card either. */\n@media (max-width:760px){\n  body .table-wrap:has(> table.ubc){overflow:visible;padding:8px}\n  body table.ubc{display:block;min-width:0!important;width:100%;border-spacing:0}\n  body table.ubc thead{display:none}\n  body table.ubc tbody,body table.ubc tfoot{display:grid;gap:8px}\n  body table.ubc tfoot{margin-top:8px}\n  body table.ubc tr{position:relative;display:flex;flex-direction:column;gap:2px;padding:12px 14px;border:1px solid rgba(255,255,255,.1);border-radius:16px;background:rgba(255,255,255,.055)}\n  body table.ubc tbody tr:hover td{background:transparent!important}\n  body table.ubc td{display:block;width:auto!important;min-width:0;padding:3px 0!important;background:transparent!important;border:0!important;border-radius:0!important;text-align:right;white-space:normal!important;font-size:13.5px}\n  body table.ubc td:not(.ubc-key){display:flex;flex-wrap:wrap;justify-content:flex-end;align-items:baseline;gap:4px 8px}\n  body table.ubc td[data-ubc-l]:not([data-ubc-l=\"\"])::before{content:attr(data-ubc-l);margin-right:auto;padding-right:12px;max-width:48%;text-align:left;font:500 12.5px/1.4 var(--g-font,inherit);letter-spacing:0;color:rgba(255,255,255,.66)}\n  body table.ubc td.ubc-key{order:-2;text-align:left;padding:0 36px 6px 0!important;font-size:14.5px}\n  body table.ubc td.ubc-key::before{content:none!important}\n  body table.ubc td.ubc-key .desc{max-width:none!important}\n  body table.ubc td.ubc-hi{order:-1}\n  body table.ubc td.ubc-hi.amt{font-size:15px;font-weight:600}\n  body table.ubc td.ubc-empty{display:none}\n  body table.ubc td[colspan]{text-align:left;justify-content:flex-start}\n  body table.ubc td.has-kebab{position:static;padding-right:0!important}\n  body table.ubc .kebab{top:12px;transform:none}\n  body table.ubc tr.grp{padding:10px 4px 0;border:0;background:transparent}\n  body table.ubc tr.grp td{text-align:left;font-size:13px}\n  body table.ubc tfoot tr{background:transparent;border-color:rgba(255,255,255,.16)}\n  body table.ubc .meter{min-width:80px}\n}\n/* Overview calendar box: ‹ › Open › wrap under the title when the phone is too narrow (Spanish \"Abrir ›\" ran off the screen). */\n:is(#v-overview,#v-company) .box.cb-cal .panel-head{flex-wrap:wrap;row-gap:8px}\n/* While the page loads on a slow connection: a calm skeleton in the final layout, no placeholder words, no money labels.\n   html.ub-ready = the page's code has run (menus built); html.ub-live = the project (or company view) has arrived. */\nhtml:not(.ub-ready) nav.side,html:not(.ub-ready) header.topbar,html:not(.ub-ready) #ub-home{visibility:hidden}\nhtml:not(.ub-ready) #ub-today,html:not(.ub-ready) #ub-crew{display:none!important}\nhtml:not(.ub-ready) main::after{content:\"\";display:block;height:240px;border-radius:24px;background:rgba(22,21,23,.95);border:1px solid rgba(255,255,255,.08)}\nhtml:not(.ub-live) #tb-name,html:not(.ub-live) #tb-addr,html:not(.ub-live) #tb-asof{color:transparent!important;background:rgba(255,255,255,.08);border-radius:8px;user-select:none}\nhtml:not(.ub-live) #tb-name{max-width:min(340px,70%)}html:not(.ub-live) #tb-addr{display:inline-block;width:min(220px,50%)}\nhtml:not(.ub-live) #tb-addr *,html:not(.ub-live) #tb-name *{visibility:hidden}\n" },
  // Phone cards and the loading skeleton (script).
  { name: "cleanup-script",
    find: "\nfunction catRows(){",
    replace: "\n/* Phones: label every table cell with its column heading (data-ubc-l) and mark the name cell and the money/status cells,\n   so the CSS above can show rows as cards (design clean-up 2026-12-09). Runs after any change to the page (tables are\n   redrawn often); only rows whose headings changed are touched again. */\nfunction ubCards(){\n  document.querySelectorAll(\".table-wrap > table\").forEach(t => {\n    const hs = [...t.querySelectorAll(\"thead tr:last-child > th\")].map(th => (th.textContent || \"\").replace(/\\s+/g, \" \").trim());\n    if (!hs.length) return;\n    const sig = hs.join(\"|\");\n    t.classList.add(\"ubc\");\n    t.querySelectorAll(\":scope > tbody > tr, :scope > tfoot > tr\").forEach(tr => {\n      const cells = [...tr.children];\n      const mark = sig + \"#\" + cells.length + \"#\" + (tr.textContent || \"\").length;\n      if (tr.dataset.ubc === mark) return;\n      tr.dataset.ubc = mark;\n      let i = 0, key = cells.find(td => td.querySelector(\".vendor, .cell-av\"));\n      if (!key && cells.length > 1) key = tr.closest(\"tfoot\") || tr.classList.contains(\"grp\") || !/\\b(mono|num)\\b/.test(cells[0].className) ? cells[0] : cells[1];\n      cells.forEach(td => {\n        const span = Math.max(1, +td.colSpan || 1);\n        td.setAttribute(\"data-ubc-l\", span > 1 || td === key ? \"\" : (hs[i] || \"\"));\n        td.classList.toggle(\"ubc-key\", td === key);\n        td.classList.toggle(\"ubc-hi\", td !== key && (td.classList.contains(\"amt\") || !!td.querySelector(\".pill\")) && !tr.closest(\"tfoot\"));\n        const txt = (td.textContent || \"\").replace(/[\\s—⋮-]+/g, \"\");   /* \"—\" and the row's ⋮ menu don't count */\n        td.classList.toggle(\"ubc-empty\", !txt && !td.querySelector(\"button, a, input, select, img, svg, .meter\"));\n        i += span;\n      });\n    });\n  });\n}\n{ let q = 0; const run = () => { q = 0; try { ubCards(); } catch(e){} };\n  new MutationObserver(() => { if (!q) q = requestAnimationFrame(run); }).observe(document.body, {childList:true, subtree:true, characterData:true});\n  run(); }\n/* Slow connections: the menus and boxes show once every script on the page has run (html.ub-ready); the title skeleton\n   stays until the project arrives (html.ub-live), or 8 s at most so a view without a project never keeps it. */\n{ const ready = () => { document.documentElement.classList.add(\"ub-ready\"); setTimeout(() => document.documentElement.classList.add(\"ub-live\"), 8000); };\n  if (document.readyState === \"loading\") document.addEventListener(\"DOMContentLoaded\", ready, {once:true}); else setTimeout(ready, 0); }\n\nfunction catRows(){" },
  // Punch-item link picker: the Rev / set field already says "Rev 0" or "Permit set"; "Rev" is added only to a bare number (twice on the page).
  { name: "cleanup-rev-rev", apply: (html) => {
    const x = "${d.rev ? \" · Rev \" + d.rev : \"\"}", y = "${d.rev ? \" · \" + (/^\\d/.test(d.rev) ? \"Rev \" + d.rev : d.rev) : \"\"}";
    const n = html.split(x).length - 1; if (n !== 2) throw new Error(`page fix "cleanup-rev-rev": expected the text twice, found ${n}`);
    return html.split(x).join(y); } },
];
