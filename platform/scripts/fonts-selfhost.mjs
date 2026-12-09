// Self-hosted fonts (speed step 1, owner OK 2026-12-09). The site and the Hub used to load their fonts from Google
// (fonts.googleapis.com + fonts.gstatic.com: two more connections before any text could be drawn). This one-off script
// downloads the same fonts (Latin and Latin-extended only: English and Spanish), names every file by its content, and
// writes public/fonts/app.<hash>.css (Archivo, IBM Plex Sans / Mono: the app) and public/fonts/hub.<hash>.css (Poppins:
// the Hub and its pages) plus src/lib/fonts.ts with their addresses. Fonts are under the SIL Open Font License
// (public/fonts/OFL.md). Re-run only to change fonts; old files can then be deleted.
//   node scripts/fonts-selfhost.mjs
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const OUT = path.join(ROOT, "public/fonts");
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36";   // woff2
const SETS = {
  app: "https://fonts.googleapis.com/css2?family=Archivo:wdth,wght@87,500;87,600;87,700&family=IBM+Plex+Mono:wght@400;500&family=IBM+Plex+Sans:wght@400;500;600&display=swap",
  hub: "https://fonts.googleapis.com/css2?family=Poppins:wght@400;500;600;700&display=swap",
};
const KEEP = new Set(["latin", "latin-ext"]);
const hash = (b) => createHash("sha256").update(b).digest("hex").slice(0, 10);

fs.mkdirSync(OUT, { recursive: true });
const files = new Map();   // google url → our file name
const out = {};
for (const [name, url] of Object.entries(SETS)) {
  const css = await (await fetch(url, { headers: { "user-agent": UA } })).text();
  const blocks = [...css.matchAll(/\/\* ([a-z-]+) \*\/\s*(@font-face\s*\{[^}]*\})/g)].filter((m) => KEEP.has(m[1]));
  if (!blocks.length) throw new Error(`no font faces for ${name}`);
  const faces = [];
  for (const [, subset, face] of blocks) {
    const src = /url\((https:\/\/fonts\.gstatic\.com\/[^)]+\.woff2)\)/.exec(face)?.[1];
    if (!src) throw new Error(`no woff2 in ${name}`);
    if (!files.has(src)) {
      const buf = Buffer.from(await (await fetch(src, { headers: { "user-agent": UA } })).arrayBuffer());
      const fam = /font-family: '([^']+)'/.exec(face)[1].toLowerCase().replace(/\s+/g, "-");
      const file = `${fam}-${subset}.${hash(buf)}.woff2`;
      fs.writeFileSync(path.join(OUT, file), buf);
      files.set(src, file);
    }
    faces.push(`/* ${subset} */\n` + face.replace(src, `/fonts/${files.get(src)}`));
  }
  const body = `/* ${name === "app" ? "Archivo, IBM Plex Sans, IBM Plex Mono" : "Poppins"} (SIL Open Font License, public/fonts/OFL.md); scripts/fonts-selfhost.mjs */\n${faces.join("\n")}\n`;
  const file = `${name}.${hash(body)}.css`;
  fs.writeFileSync(path.join(OUT, file), body);
  out[name] = `/fonts/${file}`;
}
fs.writeFileSync(path.join(ROOT, "src/lib/fonts.ts"),
  `// Written by scripts/fonts-selfhost.mjs: the self-hosted font style sheets (public/fonts, kept a year by browsers).\n` +
  `export const APP_FONTS_CSS = ${JSON.stringify(out.app)};\nexport const HUB_FONTS_CSS = ${JSON.stringify(out.hub)};\n` +
  `export const HUB_FONTS_LINK = \`<link rel="stylesheet" href="\${HUB_FONTS_CSS}">\`;\n`);
console.log(out, files.size, "font files");
