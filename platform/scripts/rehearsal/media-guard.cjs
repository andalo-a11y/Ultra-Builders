// Broken files fail the run (owner 2026-12-08: photos broke on the live site and nobody's test noticed).
// require("./media-guard.cjs") at the top of a Playwright suite (before it launches a browser). From then on, on every
// page the suite opens, in every browser context:
//   - a picture that fails to load (img error, or loaded with naturalWidth === 0) is a FAIL;
//   - a /_blob/<id> request (and the storage link it redirects to) that answers 400+ or fails is a FAIL.
// Pictures from other hosts are not checked (the rehearsal machine has no promise of internet access); same-site and
// file-storage pictures are. Requests made with page.request / context.request (suites checking that a file is
// REFUSED to someone) are not browser traffic and are never counted.
// A suite that opens a refused file in the page on purpose calls guard.expect(pageOrContext, /pattern/) first; a suite
// that breaks one exact file on purpose for every person it signs in calls guard.allow(url) before launching a browser.
// Each problem prints "FAIL broken file: …" when it happens; at exit the suite's exit code becomes 1.
const pw = require("playwright");

const problems = [], seen = new Set(), allowed = [];
const FILE_URL = /\/_blob\/[^/?#]*|\/storage\/v1\/object\/(?:sign|public|authenticated)\/hub-files\//;
function report(where, what, url, ctx) {
  const pats = (ctx && ctx.__mgExpect) || [];
  if (pats.some((r) => r.test(url))) return;
  let path = ""; try { path = new URL(url, "http://x").pathname; } catch (e) {}
  if (allowed.includes(path)) return;
  const k = what + " " + url.replace(/[?#].*$/, "");
  if (seen.has(k)) return;
  seen.add(k); problems.push(k);
  if (!module.exports.silent) console.log(`FAIL broken file: ${what} — ${url.replace(/token=[^&]+/, "token=…").slice(0, 200)}${where ? " (on " + where + ")" : ""}`);
}

const pageUrl = (p) => { try { return new URL(p.url()).pathname + new URL(p.url()).hash; } catch (e) { return ""; } };
async function scanPage(page) {
  const bad = await page.evaluate(() => {
    const api = (window.__mgApi || "");
    return [...document.images].filter((i) => {
      const s = i.currentSrc || i.src || "";
      if (!s || /^data:image\/svg|\.svg(\?|$)/i.test(s) || !i.complete) return false;
      let u; try { u = new URL(s, location.href); } catch (e) { return false; }
      if (u.origin !== location.origin && !(api && s.startsWith(api))) return false;
      return i.naturalWidth === 0;
    }).map((i) => i.currentSrc || i.src);
  }).catch(() => []);
  for (const s of bad) report(pageUrl(page), "picture did not load (naturalWidth 0)", s, page.context());
}

function hookPage(page) {
  if (page.__mg) return; page.__mg = true;
  page.on("load", () => { setTimeout(() => scanPage(page), 800); });
}

async function hookContext(ctx) {
  if (!ctx || ctx.__mg) return ctx;
  ctx.__mg = true; ctx.__mgExpect = ctx.__mgExpect || [];
  const api = process.env.NEXT_PUBLIC_SUPABASE_URL || "";
  await ctx.exposeBinding("__mgBroken", (src, url) => report(pageUrl(src.page), "picture failed to load", String(url), ctx)).catch(() => {});
  await ctx.addInitScript((apiUrl) => {
    window.__mgApi = apiUrl;
    document.addEventListener("error", (e) => {
      const t = e.target;
      if (!t || t.tagName !== "IMG") return;
      const s = t.currentSrc || t.src || "";
      let u; try { u = new URL(s, location.href); } catch (er) { return; }
      if (!s || (u.origin !== location.origin && !(apiUrl && s.startsWith(apiUrl)))) return;
      try { window.__mgBroken(s); } catch (er) {}
    }, true);
  }, api).catch(() => {});
  ctx.on("response", (r) => {
    const u = r.url();
    if (r.status() >= 400 && r.request().method() === "GET" && FILE_URL.test(u)) {
      const f = r.frame && (() => { try { return r.frame(); } catch (e) { return null; } })();
      report(f ? pageUrl(f.page()) : "", `file request answered ${r.status()}`, u, ctx);
    }
  });
  ctx.on("requestfailed", (req) => {
    const err = (req.failure() && req.failure().errorText) || "";
    if (FILE_URL.test(req.url()) && !/ABORTED|cancel/i.test(err)) report("", `file request failed (${err})`, req.url(), ctx);
  });
  ctx.on("page", hookPage);
  for (const p of ctx.pages()) hookPage(p);
  return ctx;
}

function hookBrowser(b) {
  if (!b || b.__mg) return b; b.__mg = true;
  const nc = b.newContext.bind(b), np = b.newPage.bind(b);
  b.newContext = async (...a) => hookContext(await nc(...a));
  b.newPage = async (...a) => { const p = await np(...a); await hookContext(p.context()); hookPage(p); return p; };
  return b;
}
// REHEARSAL_NO_MEDIA_GUARD=1: off (only to tell a guard problem from a suite problem while debugging)
for (const t of process.env.REHEARSAL_NO_MEDIA_GUARD === "1" ? [] : ["chromium", "firefox", "webkit"]) {
  const bt = pw[t]; if (!bt || bt.__mg) continue; bt.__mg = true;
  const l = bt.launch.bind(bt), lp = bt.launchPersistentContext.bind(bt);
  bt.launch = async (...a) => hookBrowser(await l(...a));
  bt.launchPersistentContext = async (...a) => hookContext(await lp(...a));
}

process.on("exit", () => {
  if (!problems.length) return;
  console.log(`\nmedia guard: ${problems.length} broken file(s) — FAILED`);
  process.exitCode = 1;
});

// guard.expect(page or context, /pattern/): a refusal this suite causes on purpose in the page itself
module.exports = {
  problems,
  silent: false,   // a suite checking the guard itself sets this while it breaks a picture on purpose
  // guard.allow("/_blob/<id>"): this one file is broken on purpose in this suite (exact path; query/hash ignored).
  // Every other file stays checked. Only for a suite's own made-up broken file, never to hide a real failure.
  allow(path) { if (!/^\/_blob\/[^/?#]+$/.test(path)) throw new Error("media-guard.allow takes one exact /_blob/<id> path"); allowed.push(path); },
  expect(target, re) { const c = target && target.context ? target.context() : target; c.__mgExpect = (c.__mgExpect || []).concat([re]); },
  scanPage,
};
