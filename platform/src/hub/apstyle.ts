// The Unpaid Bills sheet's look, shared by the in-app Unpaid Bills page (/hub/bills, src/hub/bills.ts) and the Hub's
// invoice lists built the same way (src/hub/invoicelist.ts: All Projects → Invoices and a project's Invoices tab), so
// the two always look the same (owner 2026-12-09: "as close as possible to the Unpaid Bills report").
// The rules are the sheet's own (tools/template.html + its glass theme). scope() puts a prefix in front of every
// selector: "" on the Unpaid Bills page (its own document, so the output is the page's stylesheet unchanged) and
// ".ub-ap " inside the Hub, where the same class names (.chip, .tabs, .empty, table …) mean other things.
// Plain CSS text only (no record values ever go in here).
const scope = (css: string, p: string) => p
  ? css.replace(/(^|\})(\s*)([^{}@]+)\{/g, (_m, a: string, ws: string, sel: string) => `${a}${ws}${sel.split(",").map((x) => p + x.trim()).join(",")}{`)
  : css;

// the sheet's layout: title, stats, controls, group bars, the table, status colours, TOTAL line, footer
const BASE = `h1{font-size:24px;font-weight:700;letter-spacing:-.01em;margin:0 0 6px;text-wrap:balance}
.sub{color:var(--muted);font-size:14px;margin:0 0 18px}
.stats{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px 24px;margin-bottom:10px}
.stat .k{color:var(--muted);font-size:12px}
.stat .v{font-size:20px;font-weight:700;font-variant-numeric:tabular-nums;margin-top:4px}
.stat.over .v{color:var(--red)}
.blurb{color:var(--muted);font-size:11px;max-width:180px;margin:0 0 18px}
.controls{display:flex;flex-wrap:wrap;gap:10px;align-items:center;margin:0 0 18px}
.tabs{display:flex;border:1px solid var(--rule);border-radius:8px;overflow:hidden}
.tabs a{padding:7px 14px;color:var(--muted);text-decoration:none;font-weight:600;font-size:13px}
.tabs a[aria-current="page"]{background:var(--fg);color:var(--bg)}
.tabs a:focus-visible,.search:focus-visible,a:focus-visible{outline:2px solid var(--link);outline-offset:2px}
.search{flex:1 1 220px;min-width:0;padding:7px 10px;border:1px solid var(--rule);border-radius:8px;background:var(--bg);color:var(--fg);font:inherit}
.group{margin:0 0 18px;break-inside:auto}
.ghead{display:flex;align-items:center;gap:10px;background:var(--band);padding:8px 8px;break-after:avoid}
.ghead h2{font-size:14px;font-weight:700;margin:0}
.ghead .gt{margin-left:auto;font-size:15px;font-weight:700;font-variant-numeric:tabular-nums}
.tag{font-size:10px;font-weight:700;letter-spacing:.06em;padding:2px 7px;border-radius:3px;white-space:nowrap}
.tag.new{background:var(--new-bg);color:var(--new-fg)}
.tag.draw{border:1.5px solid var(--green);color:var(--green)}
.gnote{font-size:11px;color:var(--muted);padding:6px 8px 2px;max-width:none}
.gnote b{color:var(--green)}
.tw{overflow-x:auto}
table{width:100%;border-collapse:collapse;min-width:640px}
th{font-size:10.5px;font-weight:500;color:var(--faint);text-align:left;padding:9px 6px 7px;border-bottom:1px solid var(--rule)}
td{padding:7px 6px;border-bottom:1px solid var(--rule);vertical-align:top;font-variant-numeric:tabular-nums}
tr{break-inside:avoid}
th.num,td.num{text-align:right}
td.first{width:27%}
td.first .nm{font-weight:500}
td.d{white-space:nowrap;width:8.5%}
td.ref{width:12%}
td.ref a{color:var(--link);font-weight:600;text-decoration:underline;text-underline-offset:2px}
td.age{width:8%;white-space:nowrap}
td.age.past{color:var(--red)}
td.amt{width:10%;white-space:nowrap}
td.st{padding-left:14px;white-space:nowrap}
.note{color:var(--muted);font-size:11.5px;margin-top:3px;max-width:260px}
.chip{display:inline-block;margin-top:4px;font-size:10px;font-weight:600;padding:1px 6px;border-radius:9px;background:var(--chip-bg);color:var(--chip-fg);border:1px solid var(--chip-bd);text-decoration:none;white-space:nowrap}
.rnew{font-size:9px;font-weight:700;color:var(--new-fg);background:var(--new-bg);padding:0 4px;border-radius:3px;margin-left:5px;vertical-align:1px}
.bs-paid{color:var(--green);font-weight:700}
.bs-open{color:var(--blue)}
.bs-draw{color:var(--red);font-weight:700}
.bs-unbilled{color:var(--amber)}
.bs-personal{color:var(--muted);font-weight:700}
.bs-hold{color:var(--purple);font-weight:700}
.bs-othersub{color:var(--muted);font-weight:700;font-style:italic}
.bs-done{color:var(--faint)}
.total{display:flex;align-items:baseline;border-top:2px solid var(--fg);margin-top:26px;padding-top:12px}
.total h2{font-size:16px;margin:0}
.total .gt{margin-left:auto;font-size:20px;font-weight:700;font-variant-numeric:tabular-nums}
.method{columns:2 210px;column-gap:24px;color:var(--muted);font-size:11px;line-height:1.6;border-top:1px solid var(--rule);margin-top:14px;padding-top:12px;max-width:560px}
.method b{color:var(--fg);font-weight:600}
.empty{color:var(--muted);padding:20px 0}`;
const PHONE = `.stats{grid-template-columns:repeat(2,minmax(0,1fr))}.blurb{max-width:none}`;
export const apRules = (p: string) => `${scope(BASE, p)}\n@media (max-width:640px){${scope(PHONE, p)}}`;

// the glass theme's colours (dark), set on :root on the Unpaid Bills page and on the list's own box in the Hub
export const AP_GLASS_VARS = `--bg:rgba(255,255,255,.06); --fg:var(--g-text); --muted:var(--g-text-2); --faint:var(--g-text-3); --rule:var(--g-stroke); --band:rgba(255,255,255,.08);
  --link:var(--g-accent); --red:var(--g-red); --green:var(--g-green); --blue:var(--g-accent); --amber:var(--g-amber); --purple:var(--g-violet);
  --chip-bg:rgba(255,201,92,.16); --chip-fg:var(--g-amber); --chip-bd:rgba(255,201,92,.4); --new-bg:rgba(255,125,125,.18); --new-fg:var(--g-red);
  --font:var(--g-font);`;
// printing: the sheet's light colours
export const AP_PRINT_VARS = `--bg:#fff;--fg:#14171c;--muted:#6b7079;--faint:#9aa0a8;--rule:#e3e5e8;--band:#f0f1f3;--link:#1747c4;--red:#c0392b;--green:#17803d;--blue:#1d4fb8;--amber:#b86a00;--purple:#6b3fb5;--chip-bg:#fff4dc;--chip-fg:#8a5200;--chip-bd:#f0c873;--new-bg:#fde8e6;--new-fg:#b0281a`;
// the glass theme's pill buttons, rounded bars and search box ("body " on the Unpaid Bills page)
const GLASS = `.search,.ap-sel{border-color:rgba(255,255,255,.16);border-radius:999px}
.ghead{border-radius:14px}
.total{border-top-color:rgba(255,255,255,.5)}
.tabs{border:0;gap:6px;overflow:visible}
.tabs a,.ap-btn{background:rgba(14,14,16,.95);color:#fff;border:1px solid rgba(255,255,255,.22);border-radius:999px}
.tabs a:hover,.ap-btn:hover{background:rgba(14,14,16,.94);border-color:rgba(255,255,255,.38)}
.tabs a[aria-current="page"]{background:#f2f2f4;color:#141416;border-color:#f2f2f4}`;
export const apGlassRules = (p: string) => scope(GLASS, p);

// added in the app: the project dropdown and the Print button
const APP = `.ap-sel{padding:7px 12px;border:1px solid var(--rule);background:var(--bg);color:var(--fg);font:inherit;max-width:100%}
.ap-sel option{background:#2a2829;color:#fff}
.ap-btn{font:inherit;font-weight:600;font-size:13px;padding:7px 14px;cursor:pointer}
.ap-btn:focus-visible,.ap-sel:focus-visible{outline:2px solid var(--link);outline-offset:2px}`;
export const apAppRules = (p: string) => scope(APP, p);
