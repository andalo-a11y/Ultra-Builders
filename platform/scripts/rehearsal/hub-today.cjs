// Rehearsal: owner requests 2026-12-09. Staff land in the Project Hub (site root, sign-in), the "Today" boxes on its
// overview (my clock, My Work — the old Home and My Work pages, whose addresses now open it), clock in from inside the Hub (same clock as the Time page, started on
// the open project; staff only, never clients or subs), "From clients & subs" in the menu's Project group, Settings /
// Team sections in dark boxes, content boxes 95% dark. A quieter top bar (src/hub/topbar.ts): only the project picker,
// the clock and Ask; the rest under "Tools" in the side menu / the phone's More sheet, Needs Your Call's number with it.
// Made-up data only; cleans up its own time entries and review items.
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
  const cleanRv = () => H.wipe("review", `doc_id like 'rv_today%'`);
  clean(); cleanRv(); process.on("exit", () => { try { clean(); cleanRv(); } catch (e) {} });
  // two open questions, so Needs Your Call has a number to carry into the menu
  H.seed("review", "rv_today1", { kind: "new_invoice", title: "Rehearsal: new invoice (top bar test)", amount: 100, status: "open", rank: 1, createdAt: new Date().toISOString() });
  H.seed("review", "rv_today2", { kind: "assign", title: "Rehearsal: which project (top bar test)?", status: "open", rank: 0, createdAt: new Date().toISOString() });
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
    check("Overview shows Today: my clock, My Work, who is on the clock (owner)", (await o.locator("#ub-today").isVisible()) && /My clock/i.test(today) && /My Work/i.test(today) && /On the clock now/.test(today), today.slice(0, 200));
    // one menu (owner 2026-12-11): My Work (the old /my-work page) is a box in Today, same sections and rules
    const work = await o.evaluate(() => { const w = document.getElementById("ub-mywork"); return w ? { secs: [...w.querySelectorAll("[data-work]")].map((e) => e.dataset.work), custom: !!w.querySelector('a[href="/settings/me#home"]'), empty: !w.querySelector(".ubt-cols") && w.innerText.length > 20 } : null; });
    check("…My Work box (its sections, or the empty note) and the Customize link", !!work && work.custom && (work.secs.length > 0 || work.empty), JSON.stringify(work));
    // one menu (plan docs/plans/navigation.md step 2): no Old Home page link, no Home pill, no Back to Website
    check("…and no Old Home page link, Home pill or Back to Website (one menu)", (await o.locator('#ub-today a[href="/home"], #ub-home').count()) === 0 &&
      !(await o.locator("nav.side").innerText()).includes("Back to Website"));
    await o.screenshot({ path: SH + "today-owner-desktop.png" });
    // signing in / the site root open All Projects (owner 2026-12-15, landing.cjs); the checks below are on a project
    check("…in All Projects (Company View)", await o.evaluate(() => localStorage.getItem("ubp-project") === "__company"));
    await o.evaluate((p) => localStorage.setItem("ubp-project", p), PROJ); await o.reload(); await sleep(2000);

    // ---- a quieter top bar: project picker, clock, Ask; the rest under Tools in the side menu ----
    const barItems = (p) => p.evaluate(() => [...document.querySelectorAll("header.topbar button, header.topbar a, header.topbar label")]
      .filter((e) => !e.closest(".ub-moved") && e.getClientRects().length && getComputedStyle(e).visibility !== "hidden" && getComputedStyle(e).display !== "none")
      .map((e) => e.id || e.className).sort().join(" "));
    const ob = await barItems(o);
    check("Top bar (desktop): only the project picker, the clock and Ask", ob === "ub-ask ub-clock ubp-btn", ob);
    const tools = await o.evaluate(() => [...document.querySelectorAll(".ub-nav .ub-tool")].filter((b) => !b.hidden).map((b) => b.id));
    // owner 2026-12-08: Tools = Search Invoices, Assistant, Needs Your Call, Update Log, More Tools (in that order); the rest
    // in the More Tools pop-up; Project Settings is a button at the top of the project
    check("Side menu: Tools in the owner's order, the rest under More Tools",
      JSON.stringify(tools.filter((x) => x !== "ub-t-tools")) === JSON.stringify(["ub-t-search", "ub-t-assistant", "ub-t-bell", "ub-t-log", "ub-t-moretools"]) && (await o.locator(".ub-tools-h").isVisible()), tools.join(" "));
    await o.locator("#ub-t-moretools").click(); await sleep(400);
    const popItems = await o.evaluate(() => [...document.querySelectorAll("#ub-tpop .ub-tool")].filter((b) => !b.hidden && b.getClientRects().length).map((b) => b.id));
    check("More Tools opens a pop-up with All Projects, the lookahead and My Settings", ["ub-t-home", "ub-t-dates", "ub-t-me"].every((x) => popItems.includes(x)), popItems.join(" "));
    await o.keyboard.press("Escape"); await sleep(250);
    check("…Escape closes it", await o.locator("#ub-tpop").isHidden());
    check("Project Settings button at the top of the project", await o.locator("#ub-projset").isVisible());
    const bellN = await H.waitFor(async () => { const a = (await o.locator("#top-bell-n").textContent().catch(() => "")).trim(), h = await o.locator("#top-bell-n").isHidden().catch(() => true);
      const m = (await o.locator("#ub-t-bell .ub-tn").textContent()).trim(); return !h && a && a === m ? m : ""; }, 8000);
    check("Needs Your Call's number shows on its menu entry", Number(bellN) >= 2, String(bellN));
    await o.locator("#ub-t-bell").click(); await sleep(700);
    const opened = await o.evaluate(() => [...document.querySelectorAll("#overlay:not([hidden]), .modal, [role=dialog], #v-overview")].some((e) => e.getClientRects().length && /which project \(top bar test\)|new invoice \(top bar test\)/i.test(e.innerText)));
    check("…and opens Needs Your Call", opened);
    await o.keyboard.press("Escape"); await sleep(300);
    await o.evaluate(() => scrollTo(0, 0)); await sleep(200);
    await o.screenshot({ path: SH + "topbar-desktop.png" });
    // icon-only menu: one Tools button (with Needs Your Call's number) that opens the menu with words
    await o.locator(".ub-shrink").click(); await sleep(500);
    const mini = await o.evaluate(() => { const t = document.getElementById("ub-t-tools"), r = t.getBoundingClientRect(), n = document.querySelector("nav.side").getBoundingClientRect();
      return { shown: !!t.getClientRects().length, inView: r.top >= 0 && r.bottom <= innerHeight, num: t.querySelector(".ub-tn").textContent, others: [...document.querySelectorAll(".ub-tool:not(.ub-tools-mini)")].filter((b) => b.getClientRects().length).length, fits: n.top >= 0 && n.bottom <= innerHeight + 1 }; });
    check("Icon-only menu: one Tools button with the number, on screen; the tools themselves tucked away", mini.shown && mini.inView && Number(mini.num) >= 2 && mini.others === 0, JSON.stringify(mini));
    await o.screenshot({ path: SH + "topbar-desktop-small-menu.png" });
    await o.locator("#ub-t-tools").click(); await sleep(500);
    check("…pressing it opens the menu with words", await o.evaluate(() => document.body.classList.contains("ub-big")) && (await o.locator("#ub-t-bell").isVisible()));
    await H.tab(o, "invoices"); await sleep(400);
    check("Today boxes only on the overview (hidden on other tabs)", !(await o.locator("#ub-today").isVisible()));
    await H.tab(o, "overview");
    // one menu (owner 2026-12-11): the old Home and My Work pages open Today in the Hub
    for (const old of ["/home", "/my-work"]) {
      await o.goto(BASE + old); await o.waitForSelector("#ub-mywork", { timeout: 15000 }).catch(() => {}); await sleep(800);
      check(`The old ${old} address opens Today in the Hub`, new URL(o.url()).pathname === "/hub" && (await o.locator("#ub-today").isVisible()) && (await o.locator("#ub-nav-today").getAttribute("aria-current")) === "page", o.url());
    }
    await o.evaluate((p) => localStorage.setItem("ubp-project", p), PROJ);   // Today is Company View; back to the project

    // ---- side menu: From clients & subs with the project items ----
    await H.openTab(o, "overview");
    const order = await o.evaluate(() => [...document.querySelector("nav.side").children].map((e) => e.classList.contains("ub-grp") ? "#" + e.textContent : e.dataset && e.dataset.tab || ""));
    const gi = order.indexOf("guests"), g0 = order.findIndex((x) => x.startsWith("#")), g1 = order.findIndex((x, i) => i > g0 && x.startsWith("#"));
    // owner addition 2026-12-09: the Clients group, right after Project, holds From Clients & Subs (owner / admin / office)
    const gc = order.indexOf("#Clients"), gn = order.findIndex((x, i) => i > gc && x.startsWith("#"));
    check("\"From clients & subs\" sits in the menu's Clients group, right after Project", order[g0] === "#Project" && g1 === gc && gi > gc && gi < gn, order.join(" "));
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
    const pb = await barItems(op);
    check("Top bar (phone 390 px): only the project picker, the clock and Ask, all on screen", pb === "ub-ask ub-clock ubp-btn" &&
      (await op.evaluate(() => [...document.querySelectorAll("header.topbar :is(#ubp-btn,#ub-clock,#ub-ask)")].every((e) => { const r = e.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth; }))), pb);
    const pw = (await op.locator("#ubp-btn").boundingBox() || { width: 0 }).width;
    check("…the project picker has room for the project's name", pw >= 150, String(pw));
    const bottom = await op.evaluate(() => [...document.querySelectorAll("nav.side.ub-nav > *")].filter((e) => e.getClientRects().length && getComputedStyle(e).display !== "none").length);
    check("Phone bottom bar: at most 5 items", bottom <= 5, String(bottom));
    check("Phone: Needs Your Call's number shows on More", Number((await op.locator(".ub-more .ub-more-n").textContent()).trim()) >= 2 && (await op.locator(".ub-more .ub-more-n").isVisible()));
    await op.locator(".ub-more").tap(); await sleep(600);
    check("Phone: More lists the tools (with the number on Needs Your Call)", (await op.locator("#ub-t-bell").isVisible()) && (await op.locator("#ub-t-moretools").isVisible()) &&
      Number((await op.locator("#ub-t-bell .ub-tn").textContent()).trim()) >= 2);
    await op.screenshot({ path: SH + "topbar-phone-more.png" });
    await op.locator("#ub-t-moretools").tap(); await sleep(500);
    check("Phone: More Tools pop-up shows My Settings", await op.locator("#ub-t-me").isVisible());
    await op.mouse.click(5, 5); await sleep(300);
    if (await op.locator("nav.side.ub-open").count()) { await op.locator(".ub-shrink").tap().catch(() => {}); await sleep(400); }
    await op.locator("#ub-projset").tap(); await sleep(800);
    check("Phone: Project Settings opens from the button at the top of the project", await op.evaluate(() => !!document.querySelector("#s-lender") && document.querySelector("#s-lender").getClientRects().length > 0));
    await op.keyboard.press("Escape").catch(() => {}); await sleep(300);

    // ---- the clock inside the Hub (field worker on a phone) ----
    const f = await H.login(b, "field2", { stayInHub: true, pick: true, viewport: PHONE, isMobile: true, hasTouch: true, geolocation: SITE, permissions: ["geolocation"] });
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
