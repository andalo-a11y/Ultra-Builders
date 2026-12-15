// Rehearsal: where the app opens (owner 2026-12-15: "when I do join in, it's not consistent where the landing page is.
// Sometimes it's some random page with a project pre-selected. It needs to be the overview, and then it needs to be the
// all projects overview every time I join the page"; and "the login page just takes too long to get to").
// MADE-UP accounts only. Checks:
//  1. signed out (no sign-in cookie): every page goes straight to /login (no Supabase round trip first), and fast;
//  2. staff signing in land on the Hub's overview in All Projects, even when the browser remembered a project and a
//     tab, and even when the sign-in came from an expired session on a project page (?next=/hub?project=...);
//  3. a new visit (new tab / the phone app reopened) of a plain /hub opens the All Projects overview again;
//  4. inside a visit, the Hub still opens the project picked (no reset on every page load);
//  5. a link to a project (/hub?project=...) and a real page asked for after sign-in (?next=/time) are kept;
//  6. clients and subs signing in still go to their own start page (never onboarding).
const { chromium } = require("playwright");
const H = require("./hub-helpers.cjs");
const { BASE, PROJ, sleep } = H;
const { check, done } = H.suite("landing");
const PASS = "Rehearsal-Pass-2026";

const pid = (p) => p.evaluate(() => (window.__hubAPI && window.__hubAPI.pid) || "");
const waitPid = (p, want) => p.waitForFunction((w) => window.__hubAPI && window.__hubAPI.pid === w, want, { timeout: 20000 }).then(() => true, () => false);
const stored = (p) => p.evaluate(() => { try { return localStorage.getItem("ubp-project") || ""; } catch (e) { return ""; } });
async function signIn(ctx, who, path) {
  const p = await ctx.newPage(); p.errs = [];
  p.on("pageerror", (e) => p.errs.push(e.message));
  await p.goto(BASE + (path || "/login"));
  await p.fill("input[type=email]", who + "@rehearsal.test"); await p.fill('input[autocomplete="current-password"]', PASS);
  await Promise.all([p.waitForURL(/\/(hub|home|projects|portals|time|onboarding)/, { timeout: 25000 }).catch(() => {}), p.click("form button.btn.primary")]);
  await p.waitForLoadState("domcontentloaded").catch(() => {}); await sleep(800);
  return p;
}

(async () => {
  const b = await chromium.launch();

  // ---- 1. signed out ----
  const anon = await b.newContext();
  const r = anon.request;
  for (const path of ["/", "/hub", "/projects", "/time"]) {
    const t = Date.now(); const res = await r.get(BASE + path, { maxRedirects: 0 }); const ms = Date.now() - t;
    const loc = res.headers()["location"] || "";
    check(`signed out: ${path} goes straight to sign-in`, res.status() === 307 && /\/login\?next=/.test(loc), `${res.status()} ${loc} ${ms} ms`);
  }
  const t0 = Date.now(); const lp = await anon.newPage(); await lp.goto(BASE + "/"); await lp.waitForSelector("input[type=email]");
  check("signed out: the front door shows the sign-in form", /\/login/.test(lp.url()), `${lp.url()} in ${Date.now() - t0} ms`);
  await anon.close();

  // ---- 2. staff: a remembered project and tab don't matter, sign-in opens All Projects' overview ----
  const ctx = await b.newContext({ viewport: { width: 1300, height: 900 } });
  await ctx.addInitScript((p) => { try { if (!localStorage.getItem("ub-landing-seeded")) { localStorage.setItem("ubp-project", p); localStorage.setItem("ub-landing-seeded", "1"); } } catch (e) {} }, PROJ);
  const o = await signIn(ctx, "owner");
  check("owner signs in on the Hub's overview", /\/hub(\?[^#]*)?#overview$/.test(o.url()) || /\/hub#overview/.test(o.url()), o.url());
  check("…in All Projects (Company View), not the project this browser remembered", await waitPid(o, "__company"), await pid(o));
  check("…and the address is tidy (no ?go= left to repeat on reload)", !/[?&]go=/.test(o.url()), o.url());

  // ---- 4. inside the visit, the picked project stays ----
  await o.evaluate((p) => localStorage.setItem("ubp-project", p), PROJ);
  await o.goto(BASE + "/projects"); await o.goto(BASE + "/hub#punch"); await sleep(500);
  check("inside a visit, the Hub opens the project picked (no reset on every page)", await waitPid(o, PROJ), await pid(o));
  await o.goto(BASE + "/projects"); await o.goto(BASE + "/hub"); await sleep(500);
  check("…also from a plain /hub (the menu's links, Back)", await waitPid(o, PROJ), await pid(o));

  // ---- 3. a new visit opens All Projects again ----
  const o2 = await ctx.newPage(); o2.errs = []; o2.on("pageerror", (e) => o2.errs.push(e.message));
  await o2.goto(BASE + "/hub"); await sleep(500);
  check("new visit (new tab / phone app reopened): plain /hub opens All Projects", await waitPid(o2, "__company"), await pid(o2));
  check("…on the overview", /#overview$/.test(o2.url()), o2.url());
  await o2.close();
  const o3 = await ctx.newPage();
  await o3.goto(BASE + "/"); await sleep(500);
  check("new visit through the front door (the home-screen app): All Projects overview", await waitPid(o3, "__company") && /#overview$/.test(o3.url()), `${o3.url()} ${await pid(o3)}`);
  await o3.close();

  // ---- 5. links are kept ----
  const o4 = await ctx.newPage();
  await o4.goto(BASE + "/hub?project=" + PROJ + "#punch"); await sleep(500);
  check("a link to a project in a new tab opens that project", await waitPid(o4, PROJ), await pid(o4));
  check("…on the tab the link asked for", /#punch$/.test(o4.url()), o4.url());
  await o4.close();
  await ctx.close();

  // expired session on a project page: /login?next=/hub?project=... → still All Projects (owner: "every time I join")
  const ctx2 = await b.newContext({ viewport: { width: 1300, height: 900 } });
  await ctx2.addInitScript((p) => { try { if (!localStorage.getItem("ub-landing-seeded")) { localStorage.setItem("ubp-project", p); localStorage.setItem("ub-landing-seeded", "1"); } } catch (e) {} }, PROJ);
  const e = await signIn(ctx2, "office", "/login?next=" + encodeURIComponent("/hub?project=" + PROJ));
  check("signing in again after an expired session on a project: All Projects overview", await waitPid(e, "__company") && /#overview/.test(e.url()), `${e.url()} ${await pid(e)}`);
  check("no page errors (office)", !e.errs.length, e.errs.join(" | "));
  await ctx2.close();

  // a real page asked for is kept
  const ctx3 = await b.newContext();
  const f = await signIn(ctx3, "field", "/login?next=" + encodeURIComponent("/time"));
  check("a real page asked for before sign-in (/time) is kept", /\/time/.test(f.url()), f.url());
  await ctx3.close();

  // ---- 6. clients and subs ----
  for (const who of ["sub", "client"]) {
    const c = await b.newContext();
    const g = await signIn(c, who);
    const url = g.url();
    check(`${who} signs in to their own start page (never onboarding)`, !/onboarding|\/login/.test(url), url);
    await c.close();
  }

  check("no page errors (owner)", !o.errs.length, o.errs.join(" | "));
  await b.close();
  done();
})().catch((err) => { console.log("RUN ERROR", err); process.exit(1); });
