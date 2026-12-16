// Rehearsal: the Time clock panel inside the Project Hub opens with the clock in it, every time (owner 2026-12-15:
// "Time sheet tracker side bar does not appear to load, this must most open every time"). Owner, office and field on a
// computer, in All Projects (Company View, where sign-in lands) and in one project; opened, closed and opened again.
// The frame must show the clock's words (clock in / the first-time notice), not a blank card, with no page errors.
const H = require("./hub-helpers.cjs");
const { check, done } = H.suite("clock-panel");
const SH = H.SH + "clock-panel/"; require("fs").mkdirSync(SH, { recursive: true });
const WORDS = /Clock in|CLOCK IN|Before you start|Clock out|CLOCK OUT|ENTRAR|Antes de empezar/;

async function frameText(p) {
  const fr = p.frameLocator("#ub-ck iframe");
  return H.waitFor(async () => { const t = await fr.locator("body").innerText({ timeout: 1500 }).catch(() => ""); return WORDS.test(t) ? t : ""; }, 15000, 400);
}
async function openPanel(p) {
  await p.locator("#ub-clock").click(); await H.sleep(400);
  return H.waitFor(async () => (await p.locator("#ub-ck").getAttribute("data-open")) === "true", 5000);
}
async function closePanel(p) {
  await p.keyboard.press("Escape"); await H.sleep(500);
  if ((await p.locator("#ub-ck").getAttribute("data-open")) === "true") await p.locator("#ub-ck [data-ub-ck-close], #ub-ck .ub-ck-x, #ub-ck button[aria-label*='Close']").first().click().catch(() => {});
  await H.sleep(500);
}

(async () => {
  const b = await H.chromium.launch();
  for (const who of ["owner", "office", "field"]) {
    const p = await H.login(b, who, { stayInHub: true });
    const frameErrs = [];
    p.on("console", (m) => { if (m.type() === "error") frameErrs.push(m.text().slice(0, 160)); });
    await p.waitForSelector("#ub-clock", { timeout: 15000 }).catch(() => {}); await H.sleep(1200);
    if (who === "owner") {
      // loaded in the background once the Hub is idle, so the first open is instant
      const pre = await H.waitFor(async () => (await p.locator("#ub-ck iframe").getAttribute("src").catch(() => null)) || "", 8000, 300);
      check("owner: the clock loads in the background before the first tap", !!pre && (await p.locator("#ub-ck").getAttribute("data-open")) !== "true", pre);
    }
    const where = (await p.locator("#tb-name").innerText().catch(() => "")) || "";
    check(`${who}: lands in All Projects`, /All Projects/.test(where), where);
    check(`${who}: the clock panel opens (All Projects)`, await openPanel(p));
    const t1 = await frameText(p);
    await p.screenshot({ path: SH + `${who}-company.png` });
    check(`${who}: the panel shows the clock, not a blank card (All Projects)`, !!t1, (await p.frameLocator("#ub-ck iframe").locator("body").innerText().catch(() => "(no frame body)")).slice(0, 160));
    await closePanel(p);
    check(`${who}: opens again after closing, still loaded`, (await openPanel(p)) && !!(await frameText(p)));
    await closePanel(p);
    // one project open
    await p.evaluate((v) => { try { localStorage.setItem("ubp-project", v); } catch (e) {} }, H.PROJ);
    await p.goto(H.BASE + "/hub?project=" + H.PROJ + "#overview"); await p.waitForSelector("#ub-clock", { timeout: 15000 }).catch(() => {}); await H.sleep(1200);
    check(`${who}: the clock panel opens (one project)`, await openPanel(p));
    const src = await p.locator("#ub-ck iframe").getAttribute("src").catch(() => "");
    const t2 = await frameText(p);
    await p.screenshot({ path: SH + `${who}-project.png` });
    check(`${who}: the panel shows the clock, started on the project`, !!t2 && (src || "").includes("project=" + H.PROJ), src);
    if (who === "owner") {
      // a load that fails (no signal, server hiccup): a clear message with Try again, never an empty card
      await closePanel(p);
      await p.route("**/clock/embed**", (r) => r.abort());
      await p.evaluate(() => window.dispatchEvent(new CustomEvent("ub-clock:sync", { detail: {} })));   // forget the loaded frame
      await openPanel(p);
      const failed = await H.waitFor(async () => (await p.locator("#ub-ck-ld[data-failed='true']").isVisible().catch(() => false)), 25000, 400);
      await p.screenshot({ path: SH + "owner-failed.png" });
      check("owner: a failed load says so, with Try again", failed && /didn't load|no cargó/.test(await p.locator("#ub-ck-ld").innerText().catch(() => "")));
      await p.unroute("**/clock/embed**");
      await p.locator("#ub-ck-ld button").click().catch(() => {});
      const back = await frameText(p);
      check("owner: Try again brings the clock back", !!back && await p.locator("#ub-ck-ld").isHidden());
      // a slow server (2026-12-16: a cold server copy on Netlify takes 6-7 s, one load took 31 s): closing and opening
      // the card again while it's still loading must not throw the load away and start over (the live log showed the
      // first load cancelled at 2.3 s), and after 8 s the card says it's still loading instead of a bare spinner
      await closePanel(p);
      let asked = 0;
      await p.route("**/clock/embed**", async (r) => { if (r.request().resourceType() === "document") asked++; await H.sleep(10000); await r.continue().catch(() => {}); });
      await p.evaluate(() => window.dispatchEvent(new CustomEvent("ub-clock:sync", { detail: {} })));
      const t0 = Date.now();
      await openPanel(p); await H.sleep(800); await closePanel(p); await H.sleep(600); await openPanel(p);
      await H.sleep(Math.max(0, 9300 - (Date.now() - t0)));
      const slowMsg = await p.locator("#ub-ck-ld").innerText().catch(() => "");
      check("owner: a slow load says it's still loading after 8 s", /Still loading|Sigue cargando/.test(slowMsg), slowMsg.slice(0, 120));
      // audit F13: from 8 s on, Try again and the full Time page are offered (and can be tapped), not only after two slow tries
      const esc = await p.evaluate(() => { const b = document.querySelector("#ub-ck-ld button"), a = document.querySelector("#ub-ck-ld a[href='/time']");
        const hit = (e) => { if (!e) return false; const r = e.getBoundingClientRect(), t = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!t && (t === e || e.contains(t)); };
        return { b: !!b, a: !!a, tap: hit(b) && hit(a) }; });
      check("owner: a slow load offers Try again and the Time page from 8 s, and both can be tapped", esc.b && esc.a && esc.tap, JSON.stringify(esc));
      const slowBack = await H.waitFor(async () => !!(await frameText(p)), 20000, 500);
      check("owner: closing and reopening while it loads doesn't start over (one request), and the clock arrives", slowBack && asked === 1, `requests ${asked}, ${Math.round((Date.now() - t0) / 1000)} s`);
      await p.unroute("**/clock/embed**");
    }
    check(`${who}: no page errors`, !p.errs.filter((e) => !/ERR_FAILED|clock\/embed/.test(e)).length && !frameErrs.some((e) => /Minified React|hydrat|Refused|Content Security/i.test(e)), [...p.errs, ...frameErrs].join(" | ").slice(0, 300));
    await p.context().close();
  }
  await b.close();
  done();
})().catch((e) => { console.error(e); process.exit(1); });
