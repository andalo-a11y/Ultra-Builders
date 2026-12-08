// Rehearsal: bot check on sign-in (Cloudflare Turnstile, docs/runbooks/bot-protection.md).
// Needs a rehearsal built with REHEARSAL_CAPTCHA=1 (Cloudflare's public test keys: every check passes).
// Checks: password sign-in and "email me a code" work through the widget; a second attempt gets a fresh pass;
// the API refuses sign-in without a pass (so a bot skipping the page gets nowhere).
require("./media-guard.cjs");   // broken pictures / file links fail the suite
const { chromium } = require("playwright");
const BASE = process.env.REHEARSAL_BASE || "http://localhost:3000", API = (process.env.NEXT_PUBLIC_SUPABASE_URL || "http://127.0.0.1:54321"), ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const PASS = "Rehearsal-Pass-2026", res = [];
const check = (n, ok, d = "") => { res.push(ok); console.log((ok ? "PASS " : "FAIL ") + n + (d ? " — " + d : "")); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  if (process.env.REHEARSAL_CAPTCHA !== "1") { console.log("SKIP: rehearsal not built with REHEARSAL_CAPTCHA=1"); process.exit(0); }
  const raw = await fetch(`${API}/auth/v1/token?grant_type=password`, { method: "POST", headers: { apikey: ANON, "content-type": "application/json" },
    body: JSON.stringify({ email: "owner@rehearsal.test", password: PASS }) });
  const rawBody = await raw.text();
  check("API refuses password sign-in without a security pass", raw.status >= 400 && /captcha/i.test(rawBody), `${raw.status} ${rawBody.slice(0, 100)}`);
  const otp = await fetch(`${API}/auth/v1/otp`, { method: "POST", headers: { apikey: ANON, "content-type": "application/json" },
    body: JSON.stringify({ email: "owner@rehearsal.test", create_user: false }) });
  check("API refuses to email a code without a security pass", otp.status >= 400, "status " + otp.status);

  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 1300, height: 900 } })).newPage(); const errs = [];
  p.on("pageerror", (e) => errs.push(e.message));
  await p.goto(BASE + "/login");
  await p.fill("input[type=email]", "owner@rehearsal.test");
  // wrong password first: the form must get a NEW pass for the second try (each pass works once)
  await p.fill('input[autocomplete="current-password"]', "wrong-password-123");
  const btn = p.locator("form button.btn.primary");
  await p.waitForFunction(() => !document.querySelector("form button.btn.primary")?.hasAttribute("disabled"), null, { timeout: 30000 });
  await btn.click(); await sleep(1500);
  const wrong = await p.locator(".notice.bad").innerText().catch(() => "");
  check("Wrong password: plain message (not a security-check error)", /incorrect/i.test(wrong), wrong);
  await p.waitForFunction(() => !document.querySelector("form button.btn.primary")?.hasAttribute("disabled"), null, { timeout: 30000 });
  await p.fill('input[autocomplete="current-password"]', PASS);
  await Promise.all([p.waitForURL(/home|my-work|projects/, { timeout: 20000 }).catch(() => {}), btn.click()]);
  check("Password sign-in works with the bot check on (second try, fresh pass)", /home|my-work|projects/.test(p.url()), p.url());

  const c = await (await b.newContext()).newPage();
  c.on("pageerror", (e) => errs.push(e.message));
  await c.goto(BASE + "/login");
  await c.getByRole("button", { name: "Email me a sign-in code" }).click();
  await c.fill("input[type=email]", "owner@rehearsal.test");
  await c.waitForFunction(() => /Email me a code/.test(document.querySelector("form button.btn.primary")?.textContent ?? ""), null, { timeout: 30000 });
  await c.locator("form button.btn.primary").click(); await sleep(2000);
  const sent = await c.locator(".notice").innerText().catch(() => "");
  check("“Email me a code” works with the bot check on", /emailed a 6-digit code/.test(sent), sent);
  const code = await (async () => {
    for (let i = 0; i < 10; i++) {
      const m = await fetch(`${process.env.REHEARSAL_INBOX || "http://127.0.0.1:54324"}/api/v1/search?query=${encodeURIComponent("to:owner@rehearsal.test")}`).then((r) => r.json()).catch(() => null);
      const id = m?.messages?.[0]?.ID; if (id) { const full = await fetch(`${process.env.REHEARSAL_INBOX || "http://127.0.0.1:54324"}/api/v1/message/${id}`).then((r) => r.json()); const k = (full.Text || full.HTML || "").match(/\b(\d{6})\b/); if (k) return k[1]; }
      await sleep(1000);
    }
    return null;
  })();
  if (code) {
    await c.fill('input[autocomplete="one-time-code"]', code);
    await Promise.all([c.waitForURL(/home|my-work|projects/, { timeout: 20000 }).catch(() => {}), c.locator("form button.btn.primary").click()]);
    check("Entering the emailed code signs in (code check isn't blocked)", /home|my-work|projects/.test(c.url()), c.url());
  } else check("Entering the emailed code signs in (code check isn't blocked)", false, "no code found in the test inbox");
  check("No page errors", !errs.length, errs.join(" | ").slice(0, 300));
  await b.close();
  const n = res.filter(Boolean).length;
  console.log(n === res.length ? `ALL ${n} CAPTCHA CHECKS PASSED` : `${res.length - n} of ${res.length} FAILED`);
  process.exit(n === res.length ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
