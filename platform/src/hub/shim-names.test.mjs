// node --no-warnings --experimental-strip-types src/hub/shim-names.test.mjs
// The Hub shim is one big function: a second top-level `var x` or `function x` silently replaces the first (2026-12-17:
// a new `var asked = {}` replaced `function asked(parent)` and broke the live feed and the photos). Every top-level
// name must be declared once.
import { readFileSync } from "node:fs";
const src = readFileSync(new URL("./shim.ts", import.meta.url), "utf8");
const body = src.slice(src.indexOf("return `(function(){"));
const names = new Map();
for (const line of body.split("\n")) {
  const m = /^  (?:var|let|const|function)\s+(.*)/.exec(line);
  if (!m) continue;
  const rest = m[1];
  const decl = /^function\s/.test(line.trim()) ? [/^([A-Za-z_$][\w$]*)/.exec(rest)?.[1]]
    : rest.replace(/\([^()]*\)|\{[^{}]*\}|\[[^[\]]*\]|'[^']*'|"[^"]*"/g, "").split(";")[0].split(",").map((x) => /^\s*([A-Za-z_$][\w$]*)/.exec(x)?.[1]);
  for (const n of decl.filter(Boolean)) names.set(n, (names.get(n) || 0) + 1);
}
const dup = [...names].filter(([, c]) => c > 1).map(([n]) => n);
console.log(dup.length ? `FAIL duplicate top-level names in the Hub shim: ${dup.join(", ")}` : `${names.size} top-level names, all unique`);
process.exit(dup.length ? 1 : 0);
