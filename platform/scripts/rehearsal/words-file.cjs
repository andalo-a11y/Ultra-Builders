// Rehearsal: the word lists come as their own file (speed, 2026-12-15). Each page loads ONE list, its language's
// (/i18n/<lang>.<hash>.js, kept a year), and none of the page code contains the lists any more. Checks: the sign-in page in
// English and in Spanish shows its words (no raw keys), loads only its own list, the file is served as public code kept a
// year, a made-up name is refused, and a signed-in office page (Time review: Foremen) still shows its words.
const { chromium } = require("playwright");
const BASE = process.env.REHEARSAL_BASE || "http://localhost:3000";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); const res = [];
const check = (n, ok, d = "") => { res.push(ok); console.log((ok ? "PASS " : "FAIL ") + n + (d ? " — " + d : "")); };
const RAW_KEY = /\b(login|lang|off|nav|menu|time)\.[a-z][A-Za-z]+(\.[a-z][A-Za-z]+)?\b/;

async function visit(b, locale, path) {
  const c = await b.newContext({ locale, extraHTTPHeaders: { "accept-language": locale } });
  const p = await c.newPage(); const errs = [], scripts = [];
  p.on("pageerror", (e) => errs.push(e.message.slice(0, 120)));
  p.on("response", async (r) => { if (r.request().resourceType() === "script") { try { scripts.push({ url: r.url(), body: (await r.body()).toString() }); } catch { /* gone */ } } });
  await p.goto(BASE + path, { waitUntil: "networkidle" });
  return { c, p, errs, scripts };
}

(async () => {
  const b = await chromium.launch();
  for (const [locale, lang, word] of [["en-US", "en", /Sign in|Email/], ["es-US", "es", /Iniciar sesión|Entrar|Correo/]]) {
    const { c, p, errs, scripts } = await visit(b, locale, "/login");
    const text = await p.locator("body").innerText();
    const lists = scripts.filter((s) => /\/i18n\/(en|es)\.[0-9a-f]{16}\.js$/.test(s.url));
    check(`Sign-in page in ${lang}: shows its words, no raw keys`, word.test(text) && !RAW_KEY.test(text), text.replace(/\s+/g, " ").slice(0, 160));
    check(`Sign-in page in ${lang}: loads only the ${lang} word list`, lists.length === 1 && lists[0].url.includes(`/i18n/${lang}.`), lists.map((s) => s.url).join(", "));
    const inCode = scripts.filter((s) => s.url.includes("/_next/static/") && s.body.includes('"off.rv.foremen"'));
    check(`Sign-in page in ${lang}: no page code carries the word lists`, inCode.length === 0, inCode.map((s) => s.url).join(", "));
    check(`Sign-in page in ${lang}: no page errors`, errs.length === 0, errs.join(" | "));
    if (lang === "en" && lists[0]) {
      const r = await p.request.get(lists[0].url, { maxRedirects: 0 });
      const h = r.headers();
      check("Word list file: served as code, kept a year", r.status() === 200 && /javascript/.test(h["content-type"] || "") && /immutable/.test(h["cache-control"] || "") && (await r.text()).includes("__UB_DICT"),
        `${r.status()} ${h["content-type"]} ${h["cache-control"]}`);
      const bad = await p.request.get(BASE + "/i18n/en.0000000000000000.js", { maxRedirects: 0 });
      const bad2 = await p.request.get(BASE + "/i18n/..%2Fpasswd", { maxRedirects: 0 });
      check("Word list file: a made-up name is refused (404, not a sign-in redirect)", bad.status() === 404 && bad2.status() === 404, `${bad.status()} ${bad2.status()}`);
    }
    await c.close();
  }
  // signed in: an office page with many words
  const c = await b.newContext(); const p = await c.newPage(); const errs = [];
  p.on("pageerror", (e) => errs.push(e.message.slice(0, 120)));
  await p.goto(BASE + "/login"); await p.fill("input[type=email]", "office@rehearsal.test"); await p.fill('input[autocomplete="current-password"]', "Rehearsal-Pass-2026");
  await Promise.all([p.waitForURL(/home|my-work|hub/, { timeout: 30000 }), p.click("form button.btn.primary")]);
  await p.waitForLoadState("load"); await sleep(400);
  await p.goto(BASE + "/time/review", { waitUntil: "networkidle" }); await sleep(500);
  const t = await p.locator("main").innerText().catch(() => "");
  check("Signed-in office page (Time review) shows its words, no raw keys", /Foremen|Capataces/.test(t) && !RAW_KEY.test(t), t.replace(/\s+/g, " ").slice(0, 200));
  check("Signed-in office page: no page errors", errs.length === 0, errs.join(" | "));
  await b.close();
  const ok = res.filter(Boolean).length;
  console.log(`words-file: ${ok}/${res.length} passed`);
  process.exit(ok === res.length ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
