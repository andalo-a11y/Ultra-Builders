// Applies the named fixes of scripts/hub-page-fixes.mjs to the page already in src/hub/page.ts (which has every older
// fix in it), for when the Projects artifact's own page isn't at hand. A later full copy (scripts/hub-page.mjs) applies
// every fix to the artifact's page, these included, so the result is the same.
// Usage: node scripts/hub-page-apply-new.mjs <fix name> [<fix name> …]
import { readFileSync, writeFileSync } from "node:fs";
import { PAGE_FIXES } from "./hub-page-fixes.mjs";
const names = process.argv.slice(2);
if (!names.length) { console.error("usage: node scripts/hub-page-apply-new.mjs <fix name> …"); process.exit(1); }
const src = readFileSync("src/hub/page.ts", "utf8");
const at = src.indexOf("export const HUB_PAGE = ");
let html = JSON.parse(src.slice(at + "export const HUB_PAGE = ".length, src.lastIndexOf(";")));
for (const n of names) {
  const f = PAGE_FIXES.find((x) => x.name === n);
  if (!f) { console.error(`no fix named ${n}`); process.exit(1); }
  if (f.apply) html = f.apply(html);
  else { const k = html.split(f.find).length - 1; if (k !== 1) { console.error(`fix ${n}: expected the text once, found ${k}`); process.exit(1); } html = html.replace(f.find, () => f.replace); }
}
writeFileSync("src/hub/page.ts", src.slice(0, at) + "export const HUB_PAGE = " + JSON.stringify(html) + ";\n");
console.log(`applied ${names.join(", ")} to src/hub/page.ts`);
