// The Project Hub's public code files (src/hub/bundle.ts, served by src/app/hub/a/[file]) built here in plain Node, so
// the security scan can read every one of them without a running site (speed step 1, owner OK 2026-12-09: the files are
// public, so they must hold code only). Transpile-only load of the site's TypeScript ("@/" → src/).
//   node scripts/hub-code.cjs            → one line per file (name, size) + the checks below; exit 1 on a problem
//   require("./hub-code.cjs").hubCode()  → { files: [{file, body}], problems: [...] }
// Checks: every file parses as a plain script, and every part inside it is a self-contained call (the bundle wraps
// each part in try/catch, which would change the scope of a top-level let/const/function).
const path = require("path"), fs = require("fs"), Module = require("module");
const ROOT = path.resolve(__dirname, "..");

function load(file = "src/hub/bundle.ts") {
  const ts = require(path.join(ROOT, "node_modules/typescript"));
  const orig = Module._resolveFilename;
  Module._resolveFilename = function (req, parent, ...rest) {
    if (req.startsWith("@/")) req = path.join(ROOT, "src", req.slice(2));
    if ((req.startsWith(".") || req.startsWith("/")) && parent && parent.filename && parent.filename.startsWith(path.join(ROOT, "src"))) {
      const base = path.resolve(path.dirname(parent.filename), req);
      for (const c of [base, base + ".ts", base + ".tsx", path.join(base, "index.ts")]) if (fs.existsSync(c) && fs.statSync(c).isFile()) return c;
    }
    return orig.call(this, req, parent, ...rest);
  };
  const prev = require.extensions[".ts"];
  require.extensions[".ts"] = function (m, filename) {
    const out = ts.transpileModule(fs.readFileSync(filename, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } });
    m._compile(out.outputText, filename);
  };
  try { return require(path.join(ROOT, file)); }
  finally { Module._resolveFilename = orig; require.extensions[".ts"] = prev; }
}

function hubCode() {
  const acorn = require(path.join(ROOT, "node_modules/next/dist/compiled/acorn"));
  const B = load();
  const problems = [];
  const files = B.allBundles().map((a) => ({ file: a.url.split("/").pop(), body: a.body }));
  // each part on its own (the files the bundles are made of)
  for (const [k, a] of Object.entries(B.JS)) parts(k, a.body);
  for (const k of ["PAGE_BASE", "PAGE_JOBCOST", "PAGE_ESTIMATOR", "PAGE_DD_BASE", "PAGE_DD_JOBCOST", "PAGE_DD_ESTIMATOR", "PAGE_GUEST"]) if (B[k] && B[k].main) parts(k, B[k].main.body);
  // every page variant is built: one tab's text fix moving text another tab looks for drops that tab (and its variant)
  // without an error (integration 2026-12-10: Daily Log's tab list hid Job Cost / Estimate from every office page)
  for (const k of ["PAGE_BASE", "PAGE_JOBCOST", "PAGE_ESTIMATOR", "PAGE_DD_BASE", "PAGE_DD_JOBCOST", "PAGE_DD_ESTIMATOR", "PAGE_GUEST"]) {
    if (!B[k]) problems.push(`${k} is not built: a page fix no longer finds its text (src/hub/bundle.ts)`);
    else if (!B[k].main) problems.push(`${k} could not be split into page + code (src/hub/speed.ts)`);
    else if ((B[k].main.body.match(/__ubHold\(/g) || []).length !== 4) problems.push(`${k} is missing the keep-my-place hooks: a page fix no longer finds its text (src/hub/keep.ts)`);
  }
  for (const f of files) { try { acorn.parse(f.body, { ecmaVersion: "latest", sourceType: "script" }); } catch (e) { problems.push(`${f.file} does not parse: ${e.message}`); } }
  return { files: [...new Map(files.map((f) => [f.file, f])).values()], problems };

  function parts(name, body) {
    let ast;
    try { ast = acorn.parse(body, { ecmaVersion: "latest", sourceType: "script" }); } catch (e) { problems.push(`${name} does not parse: ${e.message}`); return; }
    for (const n of ast.body) {
      const ok = n.type === "EmptyStatement" || n.type === "IfStatement" && !hasDecl(n) || n.type === "ExpressionStatement" && !n.directive && (n.expression.type === "CallExpression" || n.expression.type === "UnaryExpression" || n.expression.type === "AssignmentExpression")
        || n.type === "VariableDeclaration" && n.kind === "var";
      if (!ok) problems.push(`${name}: top-level ${n.type}${n.directive ? ' "' + n.directive + '"' : ""}${n.kind ? " " + n.kind : ""} would change meaning inside the bundle`);
    }
  }
  function hasDecl(n) { return /^(?:Function|Class)Declaration$/.test(n.consequent?.type) || n.consequent?.type === "VariableDeclaration" && n.consequent.kind !== "var"; }
}
module.exports = { hubCode, load };   // load("src/hub/shim.ts"): any site TypeScript file, for unit tests

if (require.main === module) {
  const { files, problems } = hubCode();
  for (const f of files) console.log(f.file.padEnd(36), String(f.body.length).padStart(8));
  for (const p of problems) console.log("PROBLEM", p);
  console.log(`${files.length} files, ${problems.length} problems`);
  process.exit(problems.length ? 1 : 0);
}
