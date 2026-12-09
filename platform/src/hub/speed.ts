import { createHash } from "node:crypto";
import { APP_FONTS_CSS, HUB_FONTS_CSS } from "@/lib/fonts";

// Speed changes to the Hub page (owner 2026-12-09: "way too slow loading in or switching over to the project hub …
// reconsider the ways we're caching data, storing files, and the photos"). Measured on the rehearsal copy with
// live-size made-up data (scripts/rehearsal/perf.cjs); before/after in docs/runbooks/hub-speed.md.
//
// 1. Pictures in lists and grids (Photos tab, Overview, punch cards and drawer, link picker) ask for the photo's small
//    preview (window.ubT → /_blob/<id>?s=t, see src/app/_blob); the photo viewer still opens the full photo.
// 2. The company's name is read from window.UB_CO_NAME in the page's code (set per request), so the page's code is the
//    same for every company and can be sent once as a file the browser keeps (src/app/hub/a/[file]).
// Each hook names the exact text it changes; if the artifact's page changes that text the hook is skipped (the page
// still works, only without that speed-up), like src/hub/notes.ts.
const HOOKS: { find: string; replace: string }[] = [
  { find: 'decoding="async" src="${esc(t.f)}"', replace: 'decoding="async" src="${esc(ubT(t.f))}"' },              // Photos grid, Overview
  { find: '<img loading="lazy" src="${esc(th)}" alt="">', replace: '<img loading="lazy" decoding="async" src="${esc(ubT(th))}" alt="">' },   // punch card
  { find: '<img src="${esc(r.img)}" alt="">', replace: '<img loading="lazy" decoding="async" src="${esc(ubT(r.img))}" alt="">' },             // link picker rows
  { find: '<img loading="lazy" src="${esc(a.url)}" alt="${esc(a.name || "")}">', replace: '<img loading="lazy" decoding="async" src="${esc(ubT(a.url))}" alt="${esc(a.name || "")}">' },   // punch drawer files
  { find: '<img loading="lazy" src="${esc(p.f)}" alt="">', replace: '<img loading="lazy" decoding="async" src="${esc(ubT(p.f))}" alt="">' },   // punch drawer site photos
  { find: '<img src="${esc(t.f)}" alt="${esc(t.name || "Jobsite photo")}">', replace: '<img decoding="async" src="${esc(t.f)}" alt="${esc(t.name || "Jobsite photo")}">' },   // viewer: full photo
  { find: '"Ultra Builders · " + LB("hub.m.co.all")', replace: '(window.UB_CO_NAME || "Ultra Builders") + " · " + LB("hub.m.co.all")' },
  { find: '"Ultra Builders · All Projects"', replace: '(window.UB_CO_NAME || "Ultra Builders") + " · All Projects"' },
  // 4. Fonts from this site, not Google (speed step 1, owner OK 2026-12-09; scripts/fonts-selfhost.mjs): no extra
  //    connections to fonts.googleapis.com / fonts.gstatic.com before text can be drawn.
  { find: '<link rel="preconnect" href="https://fonts.googleapis.com">\n<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>\n<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Archivo:wdth,wght@87,500;87,600;87,700&family=IBM+Plex+Mono:wght@400;500&family=IBM+Plex+Sans:wght@400;500;600&display=swap">',
    replace: `<link rel="stylesheet" href="${APP_FONTS_CSS}">` },
  { find: '<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Poppins:wght@400;500;600;700&display=swap">',
    replace: `<link rel="stylesheet" href="${HUB_FONTS_CSS}">` },
];
// window.ubT for pages that run without the shim's (never in practice; keeps the hooked code from throwing)
const UBT_FALLBACK = "if(!window.ubT)window.ubT=function(u){return u};";
// 3. Dates: the page formats every date with toLocaleDateString(locale, options), which builds a new formatter each
//    time (measured: the largest single cost of drawing a project, ~150 ms on a slowed CPU). Same text, one formatter
//    per locale + options. Only calls that name a date part (toLocaleDateString) or any part (toLocaleString) are
//    sped up, where the two give the same text by definition; anything else, and invalid dates, go the original way.
const DATE_FMT = `(function(){var D=Date.prototype,od=D.toLocaleDateString,os=D.toLocaleString,F={};
function f(o,l,x){if(isNaN(o))return null;var k=String(l)+"|"+JSON.stringify(x);try{return(F[k]||(F[k]=new Intl.DateTimeFormat(l,x))).format(o)}catch(e){return null}}
function has(x,a){if(!x||typeof x!=="object")return false;for(var i=0;i<a.length;i++)if(x[a[i]]!==undefined)return true;return false}
var DP=["weekday","year","month","day"],AP=DP.concat(["hour","minute","second","dayPeriod","fractionalSecondDigits","dateStyle","timeStyle"]);
D.toLocaleDateString=function(l,x){var r=(typeof l==="string"&&has(x,DP)&&!x.timeStyle&&!x.dateStyle)?f(this,l,x):null;return r===null?od.apply(this,arguments):r};
D.toLocaleString=function(l,x){var r=(typeof l==="string"&&has(x,AP))?f(this,l,x):null;return r===null?os.apply(this,arguments):r};})();`;

export function withSpeed(html: string) {
  for (const h of HOOKS) if (html.split(h.find).length === 2) html = html.replace(h.find, () => h.replace);
  return html;
}

// ---- the page's code as files the browser keeps ----
// The Hub page arrives as one ~560 KB answer on every visit, most of it the same code each time. The code now goes in
// files named by their content (/hub/a/<name>.<hash>.js): the browser keeps them for a year ("immutable"; a new
// version has a new name), private to this browser (never a shared cache), so a visit downloads only the page itself
// (~120 KB) and the person's data. No records or personal data are ever in these files.
export interface HubAsset { name: string; body: string; url: string }
const ASSETS = new Map<string, HubAsset>();
// The only file names /hub/a/[file] serves (checked there before the lookup).
export const ASSET_FILE = /^[a-z0-9-]{1,20}\.[0-9a-f]{16}\.js$/;
export function asset(name: string, body: string): HubAsset {
  if (!ASSET_FILE.test(`${name}.0000000000000000.js`)) throw new Error(`hub asset name not servable: ${name}`);
  const hash = createHash("sha256").update(body).digest("hex").slice(0, 16);
  const file = `${name}.${hash}.js`;
  const a = { name, body, url: `/hub/a/${file}` };
  ASSETS.set(file, a);
  return a;
}
export const assetFile = (file: string) => ASSETS.get(file);

export const MAIN_MARK = "<!--ub-main-->";
// The page with its one plain <script> taken out (MAIN_MARK where it was) + that script as an asset.
export function splitMain(html: string, name: string): { shell: string; main: HubAsset } | null {
  const a = html.indexOf("<script>"), b = html.indexOf("</script>", a);
  if (a < 0 || b < 0 || html.indexOf("<script>", a + 1) >= 0) return null;
  return { shell: html.slice(0, a) + MAIN_MARK + html.slice(b + "</script>".length), main: asset(name, UBT_FALLBACK + DATE_FMT + html.slice(a + "<script>".length, b)) };
}
