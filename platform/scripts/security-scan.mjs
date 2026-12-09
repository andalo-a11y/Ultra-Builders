// Standing repo/bundle security scan (security audit 2026-12-07, the owner's "14 attacks" checklist, checks 3, 11, 13).
// Runs every night (scripts/rehearsal/nightly.sh) and before anything goes live. Never prints a secret's value:
// only the file, the commit and the kind of secret.
//   node scripts/security-scan.mjs [--next <built .next dir>]
// Checks
//   13  git history (every branch): no secret-like file was ever committed (.env, keys, credentials…), names only
//   3   git history + working tree: no secret-looking value (service-role/secret keys, sk_ keys, private keys, tokens,
//       JWTs other than the public anon key) was ever committed
//   3   the built browser code (.next/static): none of the above, and not the actual service-role key of this machine's
//       rehearsal copy (REHEARSAL_SECRET / SUPABASE_SERVICE_ROLE_KEY when set)
//   13  .env files are ignored by git
//   11  every raw-HTML sink (dangerouslySetInnerHTML, innerHTML/outerHTML assignments, insertAdjacentHTML, document.write,
//       srcdoc) is on docs/security/html-sinks-allowlist.json with a reason it escapes its input; a new one fails
// Exit 0 only if every check passed.
import { execFileSync, spawn } from "node:child_process";
import { createInterface } from "node:readline";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");   // platform/
process.chdir(ROOT);
const results = [];
const check = (name, ok, detail = "") => { results.push(!!ok); console.log(`${ok ? "PASS" : "FAIL"} ${name}${detail ? " — " + detail : ""}`); return ok; };
const git = (...a) => execFileSync("git", a, { cwd: ROOT, maxBuffer: 1 << 30 }).toString();

// ---------------------------------------------------------------- secret patterns (names only in the report)
const PATTERNS = [
  ["private key", /-----BEGIN (?:RSA |EC |DSA |OPENSSH |PGP |ENCRYPTED )?PRIVATE KEY(?: BLOCK)?-----/],
  ["Stripe secret key", /\b(?:sk|rk)_(?:live|test)_[0-9A-Za-z]{10,}/],
  ["Anthropic API key", /\bsk-ant-[A-Za-z0-9_-]{20,}/],
  ["OpenAI API key", /\bsk-(?:proj-)?[A-Za-z0-9_-]{40,}/],
  ["Supabase secret key", /\bsb_secret_[A-Za-z0-9_-]{10,}/],
  ["AWS access key", /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/],
  ["GitHub token", /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{30,}|\bgithub_pat_[A-Za-z0-9_]{40,}/],
  ["Slack token", /\bxox[abposr]-[A-Za-z0-9-]{10,}/],
  ["Google API key", /\bAIza[0-9A-Za-z_-]{35}\b/],
  ["Dropbox token", /\bsl\.[A-Za-z0-9_-]{100,}/],
  ["secret assignment", /\b(?:SUPABASE_SERVICE_ROLE_KEY|SERVICE_ROLE_KEY|SECRET_KEY|ANTHROPIC_API_KEY|OPENAI_API_KEY|STRIPE_SECRET_KEY|CLIENT_SECRET|PRIVATE_KEY|DATABASE_URL|DB_PASSWORD|SUPABASE_DB_PASSWORD|WEBHOOK_SECRET|HUB_SYNC_TOKEN|VAPID_PRIVATE_KEY)\s*[:=]\s*["']?(?!-|\$|\{|process\.env|Deno\.env|env\(|<|your|example|xxx|\.\.\.|…|change-?me|placeholder|rehearsal|fake|test|dummy|\s|["'],?$)[^\s"'`]{16,}/i],
  ["database URL with password", /\bpostgres(?:ql)?:\/\/[^:\s/]+:(?!postgres@|password@|\$|\[|<|PASSWORD)[^@\s]{6,}@(?!127\.0\.0\.1|localhost)/],
];
const JWT = /\beyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{10,}/g;
// public by design: Cloudflare Turnstile's documented test keys (local captcha rehearsal only)
const PUBLIC_TEST_VALUES = ["1x0000000000000000000000000000000AA", "1x00000000000000000000AA"];

function jwtKind(tok) {
  try {
    const p = JSON.parse(Buffer.from(tok.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"), "base64").toString());
    if (p.role === "anon") return null;                       // the publishable anon key: meant to be public
    if (p.iss === "supabase-demo") return null;               // Supabase's published local-development demo keys
    return `JWT (role ${p.role ?? "?"})`;
  } catch { return null; }                                    // not a real token (e.g. a regex or an example)
}
function findSecrets(line) {
  const hits = [];
  if (PUBLIC_TEST_VALUES.some((v) => line.includes(v))) line = PUBLIC_TEST_VALUES.reduce((l, v) => l.split(v).join(""), line);
  for (const [name, re] of PATTERNS) if (re.test(line)) hits.push(name);
  for (const m of line.matchAll(JWT)) { const k = jwtKind(m[0]); if (k) hits.push(k); }
  return hits;
}
// files that describe patterns rather than contain secrets
const SELF = new Set(["platform/scripts/security-scan.mjs", "scripts/security-scan.mjs"]);

// ---------------------------------------------------------------- 13: secret-like file names ever committed
const SECRET_NAME = /(^|\/)(\.env(\.(?!example$|sample$|template$)[^/]+)?|[^/]*\.(pem|key|p12|pfx|jks|keystore|ppk|kdbx)|id_(rsa|dsa|ecdsa|ed25519)(\.pub)?|\.netrc|\.pgpass|\.npmrc|[^/]*(credentials|service[-_]?account|secrets?)[^/]*\.(json|ya?ml|txt|env|ini|toml))$/i;
{
  const names = [...new Set(git("log", "--all", "--full-history", "--name-only", "--format=").split("\n").filter(Boolean))];
  const bad = names.filter((n) => SECRET_NAME.test(n));
  check("13 no .env / key / credentials file in git history (all branches)", bad.length === 0,
    bad.length ? `ever committed: ${bad.join(", ")} — rotate every key that was in them (names only shown)` : `${names.length} file names checked`);
  const ignored = (f) => { try { execFileSync("git", ["check-ignore", "-q", f], { cwd: ROOT }); return true; } catch { return false; } };
  check("13 .env and .env.local are ignored by git", ignored(".env") && ignored(".env.local"));
}

// ---------------------------------------------------------------- 3: secret values in git history (added lines)
async function scanHistory() {
  const found = new Map();   // "kind in file (commit)" → count
  let commit = "", file = "", lines = 0;
  const p = spawn("git", ["log", "--all", "-p", "--no-color", "--unified=0", "--format=COMMIT %h", "--no-ext-diff", "--diff-filter=AM"], { cwd: ROOT });
  const rl = createInterface({ input: p.stdout, crlfDelay: Infinity });
  for await (const line of rl) {
    if (line.startsWith("COMMIT ")) { commit = line.slice(7); continue; }
    if (line.startsWith("+++ ")) { file = line.slice(6); continue; }
    if (!line.startsWith("+") || SELF.has(file) || line.length > 20000 && !/PRIVATE KEY|sk_|sk-ant|sb_secret|eyJ/.test(line)) continue;
    lines++;
    for (const k of findSecrets(line)) { const key = `${k} in ${file} (${commit})`; found.set(key, (found.get(key) ?? 0) + 1); }
  }
  await new Promise((r) => p.on("close", r));
  check("3/13 no secret-looking value in any committed change (all branches)", found.size === 0,
    found.size ? [...found.keys()].slice(0, 40).join("; ") : `${lines} added lines checked`);
}

// ---------------------------------------------------------------- 3: working tree (also not-yet-committed files)
function scanTree() {
  const files = git("ls-files", "-co", "--exclude-standard").split("\n").filter((f) => f && !SELF.has(f) && !f.startsWith("node_modules/"));
  const found = [];
  for (const f of files) {
    let t; try { const st = fs.statSync(f); if (!st.isFile() || st.size > 8 << 20) continue; t = fs.readFileSync(f, "utf8"); } catch { continue; }
    if (t.includes("\u0000")) continue;   // binary
    t.split("\n").forEach((line, i) => findSecrets(line).forEach((k) => found.push(`${k} in ${f}:${i + 1}`)));
  }
  check("3 no secret-looking value in the working tree (src, functions, scripts, docs…)", found.length === 0, found.length ? found.slice(0, 40).join("; ") : `${files.length} files checked`);
}

// ---------------------------------------------------------------- 3: built browser code
function scanBundle() {
  const arg = process.argv.indexOf("--next");
  const dirs = [arg > 0 ? process.argv[arg + 1] : null, process.env.REHEARSAL_DIR ? path.join(process.env.REHEARSAL_DIR, "app/.next") : null, ".next"].filter(Boolean);
  const dir = dirs.find((d) => fs.existsSync(path.join(d, "static")));
  if (!dir) {
    if (arg > 0 || process.env.REHEARSAL_DIR) return check("3 built browser code scanned", false, `no build found in ${dirs.join(", ")}`);
    return console.log("SKIP 3 built browser code — no .next build here (the nightly run scans the rehearsal build)");
  }
  const exact = [process.env.REHEARSAL_SECRET, process.env.SUPABASE_SERVICE_ROLE_KEY, process.env.SUPABASE_SECRET_KEY].filter((v) => v && v.length >= 20);
  const found = []; let n = 0;
  const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    const f = path.join(d, e.name);
    if (e.isDirectory()) walk(f);
    else if (/\.(js|mjs|cjs|json|html|map|txt)$/.test(e.name)) {
      const t = fs.readFileSync(f, "utf8"); n++;
      for (const line of t.split("\n")) for (const k of findSecrets(line)) found.push(`${k} in ${path.relative(dir, f)}`);
      if (exact.some((v) => t.includes(v))) found.push(`THE SERVICE-ROLE KEY of this copy in ${path.relative(dir, f)}`);
    } } };
  walk(path.join(dir, "static"));
  check(`3 built browser code has no secret (${n} files in ${path.relative(ROOT, dir) || dir}/static${exact.length ? ", incl. this copy's real service key" : ""})`, found.length === 0, [...new Set(found)].slice(0, 20).join("; "));
}

// ---------------------------------------------------------------- 3: the Hub's public code files
// Since speed step 1 (owner OK 2026-12-09) /hub/a/<file> is public and kept by the CDN: every file a page can ask for
// must be code only. Built here from the source (scripts/hub-code.cjs): no secret, no e-mail address or phone number.
async function scanHubCode() {
  const { createRequire } = await import("node:module");
  let r;
  try { r = createRequire(import.meta.url)("./hub-code.cjs").hubCode(); }
  catch (e) { return check("3 the Hub's public code files have no secret and no personal data", false, `could not build them: ${e.message}`); }
  const found = [];
  for (const f of r.files) {
    for (const line of f.body.split("\n")) for (const k of findSecrets(line)) found.push(`${k} in ${f.file}`);
    if (/[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+\.[A-Za-z0-9.-]*[a-z]{2,}\b/.test(f.body.replace(/@(?:media|keyframes|supports|font-face|import|charset)\b/g, ""))) found.push(`an e-mail address in ${f.file}`);
    if (/\(?\b[2-9]\d{2}\)?[-. ]\d{3}[-. ]\d{4}\b/.test(f.body)) found.push(`a phone number in ${f.file}`);
  }
  check(`3 the Hub's public code files have no secret and no personal data (${r.files.length} files)`, !found.length && !r.problems.length, [...new Set([...found, ...r.problems])].slice(0, 20).join("; "));
}

// ---------------------------------------------------------------- 11: raw-HTML sinks against the allowlist
function sinks() {
  const ALLOW = "docs/security/html-sinks-allowlist.json";
  const allow = JSON.parse(fs.readFileSync(ALLOW, "utf8")).sinks;
  const files = git("ls-files", "-co", "--exclude-standard", "src", "supabase/functions", "public").split("\n")
    .filter((f) => /\.(ts|tsx|js|jsx|mjs|cjs|html)$/.test(f) && !f.includes("node_modules/") && !/\.test\./.test(f));
  const RE = [
    ["dangerouslySetInnerHTML", /<([A-Za-z][\w.]*)\b[^<>]*?dangerouslySetInnerHTML/g],
    ["innerHTML", /([A-Za-z_$][\w$]*(?:\([^()\n]{0,60}\))?(?:\.[A-Za-z_$][\w$]*(?:\([^()\n]{0,60}\))?)*)\s*\.\s*innerHTML\s*\+?=(?!=)/g],
    ["outerHTML", /([A-Za-z_$][\w$]*(?:\([^()\n]{0,60}\))?(?:\.[A-Za-z_$][\w$]*(?:\([^()\n]{0,60}\))?)*)\s*\.\s*outerHTML\s*\+?=(?!=)/g],
    ["insertAdjacentHTML", /([A-Za-z_$][\w$]*(?:\([^()\n]{0,60}\))?(?:\.[A-Za-z_$][\w$]*(?:\([^()\n]{0,60}\))?)*)\s*\.\s*insertAdjacentHTML\s*\(/g],
    ["document.write", /()document\s*\.\s*write(?:ln)?\s*\(/g],
    ["srcdoc", /()\bsrcdoc\s*[=:]/g],
    ["createContextualFragment", /()createContextualFragment\s*\(/g],
  ];
  const found = new Map();
  for (const f of files) {
    let t = fs.readFileSync(f, "utf8");
    // the Hub page is one generated JSON string: read the page itself
    const m = /export const HUB_PAGE = ("(?:[^"\\]|\\.)*");/.exec(t);
    if (m) t = JSON.parse(m[1]);
    for (const [sink, re] of RE) for (const x of t.matchAll(re)) {
      const target = (x[1] || "").replace(/\s+/g, "");
      const key = `${f}|${sink}|${target}`;
      found.set(key, (found.get(key) ?? 0) + 1);
    }
  }
  const allowed = new Map(allow.map((a) => [`${a.file}|${a.sink}|${a.target}`, a]));
  const unlisted = [], more = [], stale = [], noWhy = [];
  for (const [k, n] of found) {
    const a = allowed.get(k);
    if (!a) unlisted.push(`${k.replace(/\|/g, " ")} ×${n}`);
    else if (n > a.count) more.push(`${k.replace(/\|/g, " ")}: ${n} found, ${a.count} allowed`);
    else if (n < a.count) stale.push(`${k.replace(/\|/g, " ")}: ${n} found, ${a.count} allowed (lower the count)`);
  }
  for (const [k, a] of allowed) {
    if (!found.has(k)) stale.push(`${k.replace(/\|/g, " ")}: no longer in the code (remove it)`);
    if (!a.why || a.why.length < 20) noWhy.push(k);
  }
  const total = [...found.values()].reduce((a, b) => a + b, 0);
  check(`11 every raw-HTML sink is reviewed (${total} sinks in ${files.length} files)`, !unlisted.length && !more.length,
    [...unlisted.map((u) => "NEW " + u), ...more.map((u) => "MORE " + u)].join("; ") + (unlisted.length || more.length ? ` — review it escapes every value (esc()), then add it to ${ALLOW}` : ""));
  check("11 the sink allowlist is exact and every entry says why it is safe", !stale.length && !noWhy.length, [...stale, ...noWhy.map((k) => "no reason: " + k)].join("; "));
}

sinks();
scanTree();
scanBundle();
await scanHubCode();
await scanHistory();
const ok = results.filter(Boolean).length;
console.log(`\nsecurity-scan: ${ok}/${results.length} checks passed`);
process.exit(ok === results.length ? 0 : 1);
