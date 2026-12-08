// Rehearsal: owner requests 2026-12-09. Staff land in the Project Hub (site root, sign-in), the "Today" boxes on its
// overview (my clock, my to-dos, old Home page), clock in from inside the Hub (same clock as the Time page, started on
// the open project; staff only, never clients or subs), "From clients & subs" in the menu's Project group, Settings /
// Team sections in dark boxes, content boxes 95% dark. Made-up data only; cleans up its own time entries.
require("./media-guard.cjs");   // broken pictures / file links fail the suite
const H = require("./hub-helpers.cjs");
const { BASE, PROJ, sql, sleep, SH } = H;
const { check, done } = H.suite("hub-today");
const PHONE = { width: 390, height: 844 };
const SITE = { latitude: 37.9375, longitude: -107.8123, accuracy: 12 };
const uid = (who) => sql(`select id from auth.users where email='${who}@rehearsal.test'`);
const alpha = (c) => { const m = /rgba?\(([^)]+)\)/.exec(c || ""); if (!m) return 1; const p = m[1].split(",").map((x) => x.trim()); return p.length > 3 ? +p[3] : 1; };

(async () => {
  const F2 = uid("field2");
  const clean = () => sql(`delete from time_entries where user_id = '${F2}'; delete from time_consents where user_id = '${F2}'`);
  clean(); process.on("exit", () => { try { clean(); } catch (e) {} });
  const b = await H.chromium.launch();
  try {
    // ---- landing ----
    const o = await H.login(b, "owner", { stayInHub: true });
    await o.waitForURL((u) => u.pathname !== "/" && !/\/login/.test(u.pathname), { timeout: 20000 }).catch(() => {});
    check("Owner signs in → lands in the Project Hub", new URL(o.url()).pathname === "/hub", o.url());
    await o.goto(BASE + "/"); await sleep(800);
    check("Opening the site root → Project Hub", new URL(o.url()).pathname === "/hub", o.url());
    await o.waitForSelector("#ub-today", { timeout: 15000 }).catch(() => {}); await sleep(1500);
    const today = await o.locator("#ub-today").innerText().catch(() => "");
    check("Overview shows Today: my clock, my to-dos, who is on the clock (owner)", (await o.locator("#ub-today").isVisible()) && /My clock/i.test(today) && /My to-dos/i.test(today) && /On the clock now/.test(today), today.slice(0, 200));
    check("…and a link to the old Home page", (await o.locator('#ub-today a[href="/home"]').count()) === 1);
    await o.screenshot({ path: SH + "today-owner-desktop.png" });
    await H.tab(o, "invoices"); await sleep(400);
    check("Today boxes only on the overview (hidden on other tabs)", !(await o.locator("#ub-today").isVisible()));
    await H.tab(o, "overview");
    await o.goto(BASE + "/home"); await sleep(800);
    check("The old Home page still opens at /home", new URL(o.url()).pathname === "/home" && (await o.locator(".h-kpi").count()) === 4);
    check("Home is 95% dark boxes", alpha(await o.locator(".h-panel").first().evaluate((e) => getComputedStyle(e).backgroundColor)) >= 0.95);

    // ---- side menu: From clients & subs with the project items ----
    await H.openTab(o, "overview");
    const order = await o.evaluate(() => [...document.querySelector("nav.side").children].map((e) => e.classList.contains("ub-grp") ? "#" + e.textContent : e.dataset && e.dataset.tab || ""));
    const gi = order.indexOf("guests"), g0 = order.findIndex((x) => x.startsWith("#")), g1 = order.findIndex((x, i) => i > g0 && x.startsWith("#"));
    check("\"From clients & subs\" sits in the menu's Project group, not on top", gi > g0 && gi < g1 && order[g0] === "#Project", order.join(" "));
    const panelA = alpha(await o.locator("#v-overview .panel").first().evaluate((e) => getComputedStyle(e).backgroundColor).catch(() => ""));
    check("Hub content boxes are 95% dark", panelA >= 0.95, String(panelA));

    // ---- Settings and Team: every section title inside a dark box ----
    for (const path of ["/settings/me", "/settings/company"]) {
      await o.goto(BASE + path); await sleep(800);
      const r = await o.evaluate(() => [...document.querySelectorAll(".section-title")].map((t) => { const box = t.closest(".sbox"); return box ? getComputedStyle(box).backgroundColor : "none"; }));
      check(`${path}: every section title is inside a dark box`, r.length > 0 && r.every((c) => c !== "none" && alpha(c) >= 0.95), r.join(" | "));
      await o.screenshot({ path: SH + `boxes${path.replace(/\//g, "-")}-desktop.png`, fullPage: true });
    }
    const op = await H.login(b, "owner", { viewport: PHONE, isMobile: true, hasTouch: true });
    for (const path of ["/settings/me", "/settings/company"]) {
      await op.goto(BASE + path); await sleep(800);
      await op.screenshot({ path: SH + `boxes${path.replace(/\//g, "-")}-phone.png`, fullPage: true });
    }
    await op.goto(BASE + "/hub"); await op.waitForSelector("#ub-today", { timeout: 15000 }).catch(() => {}); await sleep(1500);
    await op.screenshot({ path: SH + "today-owner-phone.png" });

    // ---- the clock inside the Hub (field worker on a phone) ----
    const f = await H.login(b, "field2", { stayInHub: true, viewport: PHONE, isMobile: true, hasTouch: true, geolocation: SITE, permissions: ["geolocation"] });
    await f.waitForURL((u) => u.pathname !== "/" && !/\/login/.test(u.pathname), { timeout: 20000 }).catch(() => {});
    check("Field worker (phone) signs in → Project Hub", new URL(f.url()).pathname === "/hub", f.url());
    await f.waitForSelector("#ub-clock", { timeout: 15000 }).catch(() => {}); await sleep(1500);
    const cb = await f.locator("#ub-clock").boundingBox();
    check("Clock button in the phone's top bar, on screen", !!cb && cb.y >= 0 && cb.y < 120 && cb.x + cb.width <= PHONE.width, JSON.stringify(cb));
    check("…shows not clocked in", (await f.locator("#ub-clock").getAttribute("data-on")) === "false");
    await f.screenshot({ path: SH + "today-field-phone.png" });
    await f.locator("#ub-clock").tap(); await sleep(2500);
    const src = await f.locator("#ub-ck iframe").getAttribute("src");
    check("Tapping it opens the clock, started on the open project", (await f.locator("#ub-ck").getAttribute("data-open")) === "true" && src === "/clock/embed?project=" + PROJ, src);
    const fr = f.frameLocator("#ub-ck iframe");
    await fr.getByRole("button", { name: "I UNDERSTAND" }).click({ timeout: 15000 }).catch(() => {}); await sleep(2500);
    await f.screenshot({ path: SH + "clock-panel-phone.png" });
    await fr.getByRole("button", { name: "CLOCK IN" }).first().click({ timeout: 15000 }).catch(() => {}); await sleep(3500);
    const e = sql(`select coalesce(string_agg(project_ref || '|' || (clock_out is null)::text, ','), '') from time_entries where user_id = '${F2}'`);
    check("Clock in from the Hub → an open entry on that project (same database function as the Time page)", e === `${PROJ}|true`, e);
    check("…the top bar shows on the clock", await H.waitFor(async () => (await f.locator("#ub-clock").getAttribute("data-on")) === "true", 8000));
    await f.screenshot({ path: SH + "clock-done-phone.png" });
    await f.keyboard.press("Escape"); await sleep(600);
    await f.locator("#ub-ck-scrim").click({ force: true }).catch(() => {}); await sleep(600);
    check("…and so does Today on the overview", await f.locator('#ub-today [data-ub-clock-state="on"]').isVisible());
    await f.screenshot({ path: SH + "today-field-phone-on.png", fullPage: false });

    // desktop: the clock panel
    await o.goto(BASE + "/hub"); await o.waitForSelector("#ub-clock", { timeout: 15000 }).catch(() => {}); await sleep(1500);
    await o.locator("#ub-clock").click(); await sleep(2500);
    await o.screenshot({ path: SH + "clock-panel-desktop.png" });
    check("Desktop: clock opens as a side card", (await o.locator("#ub-ck").getAttribute("data-open")) === "true");

    // ---- never for clients and subs; the frame only inside this website ----
    const s = await H.login(b, "sub");
    await s.goto(BASE + "/hub"); await sleep(2000);
    check("Sub's Hub (portal): no clock and no Today boxes", (await s.locator("#ub-clock").count()) === 0 && (await s.locator("#ub-today").count()) === 0);
    const r = await s.request.get(BASE + "/clock/embed");
    check("Sub opening /clock/embed → not found", r.status() === 404, String(r.status()));
    const r2 = await o.request.get(BASE + "/clock/embed");
    const csp = r2.headers()["content-security-policy"] || "";
    check("/clock/embed may be framed only by this website", r2.status() === 200 && r2.headers()["x-frame-options"] === "SAMEORIGIN" && /frame-ancestors 'self'/.test(csp));
    const r3 = await o.request.get(BASE + "/time");
    check("/time still refuses every frame", r3.headers()["x-frame-options"] === "DENY");
    const anon = await fetch(BASE + "/clock/embed", { redirect: "manual" });
    check("/clock/embed signed out → sign in", anon.status === 307 && /\/login/.test(anon.headers.get("location") || ""), String(anon.status));
    check("No page errors", !o.errs.length && !f.errs.length, [...o.errs, ...f.errs].join(" | ").slice(0, 300));
  } finally {
    await b.close();
  }
  done();
})().catch((e) => { console.error(e); process.exit(1); });
