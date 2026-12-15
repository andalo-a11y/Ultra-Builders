// Rehearsal: the field crew's Hub (owner 2026-12-09: "when they enter on the iPhone or a computer or an iPad, they need
// to be able to see the clock in time button and the message board very easily … schedule, the punch list stuff,
// messaging, the time clock for sure, and then after that, site photos"). src/hub/crew.ts, src/hub/nav.ts.
// As a field user (Fiona) and a foreman (Frank, foreman switch on for the run), at 390, 820 and 1300 px:
//  - big Clock and Messages buttons on landing, on screen without scrolling or opening a menu;
//  - side menu (iPad / computer) starts Schedule, Punch List, Messages, Time Clock, Site Photos;
//  - phone bar Schedule · Punch List · Clock · Messages · More, Site Photos first inside More; words fit;
//  - tapping Clock clocks in and out through the real clock (the /clock/embed panel, same database function);
//  - Messages opens; Spanish words fit (side menu and phone bar);
//  - owner and office: no crew buttons, menu and phone bar as before.
// Made-up data only; cleans up its own time entries, consents and the foreman switch / language it changes.
require("./media-guard.cjs");   // broken pictures / file links fail the suite
const H = require("./hub-helpers.cjs");
const { BASE, PROJ, sql, sleep, SH } = H;
const { check, done } = H.suite("field-home");
const SITE = { latitude: 37.9375, longitude: -107.8123, accuracy: 12 };
const SIZES = [["phone", { width: 390, height: 844 }, { isMobile: true, hasTouch: true }], ["ipad", { width: 820, height: 1180 }, { hasTouch: true }], ["desktop", { width: 1300, height: 900 }, {}]];
const SHOTS = process.env.FIELD_HOME_SHOTS || SH;
const uid = (who) => sql(`select id from auth.users where email='${who}@rehearsal.test'`);
const CREW_SIDE = ["ub-nav-today", "schedule", "punch", "ub-nav-messages", "ub-nav-clock", "photos"];   // one menu: Today first (step 2)
const CREW_BAR = ["schedule", "punch", "ub-nav-clock", "ub-nav-messages", "more"];

// the visible items of the phone bar, left to right, and whether each item's words fit inside it
const phoneBar = (p) => p.evaluate(() => [...document.querySelectorAll("nav.side.ub-nav > *")]
  .filter((e) => e.getClientRects().length && getComputedStyle(e).display !== "none")
  .map((e) => { const r = e.getBoundingClientRect(), w = e.querySelector(".ub-short") || e.querySelector(".ub-more > span, span:not(.ub-more-n)");
    const lr = w && w.getClientRects().length ? w.getBoundingClientRect() : null;
    return { id: e.classList.contains("ub-more") ? "more" : e.dataset.tab || e.id, x: r.left, in: r.left >= 0 && r.right <= innerWidth + 0.5,
      fits: !lr || (lr.left >= r.left - 0.5 && lr.right <= r.right + 0.5 && w.scrollWidth <= w.clientWidth + 1), text: w ? w.textContent : "" }; })
  .sort((a, b) => a.x - b.x));
// the side menu's tab / link entries in page order
const sideOrder = (p) => p.evaluate(() => [...document.querySelectorAll("nav.side.ub-nav > .side-btn")].map((e) => e.dataset.tab || e.id));
// both big buttons on screen without scrolling
const onLanding = (p) => p.evaluate(() => ["ub-crew-clock", "ub-crew-msg"].map((id) => { const e = document.getElementById(id); if (!e || !e.getClientRects().length) return { id, ok: false };
  const r = e.getBoundingClientRect(), hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
  return { id, ok: r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth && !!hit && e.contains(hit), h: Math.round(r.height), top: Math.round(r.top) }; }));
// words that overflow their box in the crew's part of the side menu (computer with words) or the big buttons
const overflow = (p) => p.evaluate(() => [...document.querySelectorAll(":is(#ub-nav-messages,#ub-nav-clock,.side-btn[data-tab=schedule],.side-btn[data-tab=punch],.side-btn[data-tab=photos]) .side-lbl, #ub-crew b")]
  .filter((e) => e.getClientRects().length && getComputedStyle(e).position === "static" && e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent));

async function landing(b, who, size, label) {
  const [name, viewport, extra] = size;
  const p = await H.login(b, who, { stayInHub: true, pick: true, viewport, ...extra, geolocation: SITE, permissions: ["geolocation"] });
  await p.waitForURL((u) => u.pathname === "/hub", { timeout: 20000 }).catch(() => {});
  await p.waitForSelector("#ub-crew-msg", { timeout: 15000 }).catch(() => {}); await sleep(1500);
  const l = await onLanding(p);
  check(`${label} ${name}: lands in the Hub with Clock and Messages on screen (no scrolling, no menu)`, new URL(p.url()).pathname === "/hub" && l.every((x) => x.ok), JSON.stringify(l));
  check(`${label} ${name}: the buttons are big (≥ 60 px tall)`, l.every((x) => x.h >= 60), JSON.stringify(l));
  check(`${label} ${name}: Clock is first in the page, above Today`, await p.evaluate(() => { const m = document.querySelector("main"), c = document.getElementById("ub-crew"), t = document.getElementById("ub-today");
    return !!c && [...m.children].filter((e) => e.getClientRects().length)[0] === c && (!t || (c.compareDocumentPosition(t) & Node.DOCUMENT_POSITION_FOLLOWING)); }));
  if (name === "phone") {
    const bar = await phoneBar(p);
    check(`${label} phone: bar is Schedule · Punch List · Clock · Messages · More`, JSON.stringify(bar.map((x) => x.id)) === JSON.stringify(CREW_BAR), bar.map((x) => x.id).join(" "));
    check(`${label} phone: every bar item on screen and its words fit`, bar.every((x) => x.in && x.fits), JSON.stringify(bar.filter((x) => !x.in || !x.fits)));
    await p.locator(".ub-more").tap(); await sleep(600);
    const first = await p.evaluate(() => [...document.querySelectorAll("nav.side.ub-nav.ub-open > .side-btn, nav.side.ub-nav.ub-open > .ub-tool")]
      .filter((e) => e.getClientRects().length).sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top).map((e) => e.dataset.tab || e.id));
    check(`${label} phone: Site Photos first inside More`, first[0] === "photos", first.slice(0, 4).join(" "));
    const all = await sideOrder(p);
    check(`${label} phone: More still lists every section they had (overview, calendar, documents, RFIs, closeout)`, ["overview", "calendar", "documents", "rfis", "closeout"].every((t) => all.includes(t)), all.join(" "));
    await p.locator(".ub-shrink").tap(); await sleep(400);
  } else {
    const side = await sideOrder(p);
    check(`${label} ${name}: side menu starts Today, then Schedule, Punch List, Messages, Time Clock, Site Photos`, JSON.stringify(side.slice(0, 6)) === JSON.stringify(CREW_SIDE), side.join(" "));
    check(`${label} ${name}: nothing hidden (overview, calendar, documents, RFIs, closeout still there)`, ["overview", "calendar", "documents", "rfis", "closeout"].every((t) => side.includes(t)));
    if (name === "ipad") {
      check(`${label} ipad: the Clock and Messages entries are in the icon menu too, on screen`, await p.evaluate(() => ["ub-nav-messages", "ub-nav-clock"].every((id) => { const e = document.getElementById(id); if (!e) return false; const r = e.getBoundingClientRect(); return r.width > 0 && r.top >= 0 && r.bottom <= innerHeight; })));
    } else {
      const of = await overflow(p);
      check(`${label} desktop: menu words and button words fit`, of.length === 0, of.join(" | "));
    }
  }
  await p.screenshot({ path: `${SHOTS}field-home-${who}-${name}.png` });
  return p;
}

(async () => {
  const F = uid("field"), F2 = uid("field2");
  const fmWas = sql(`select coalesce(foreman::text, 'false') from company_members where user_id = '${F2}' limit 1`) || "false";
  const langWas = sql(`select coalesce(lang, '') from profiles where id = '${F}'`);
  const clean = () => sql(`delete from time_entries where user_id in ('${F}', '${F2}'); delete from time_consents where user_id in ('${F}', '${F2}')`);
  const restore = () => { clean(); sql(`update company_members set foreman = ${fmWas === "true"} where user_id = '${F2}'`); sql(`update profiles set lang = ${langWas ? `'${langWas}'` : "null"} where id = '${F}'`); };
  clean(); sql(`update company_members set foreman = true where user_id = '${F2}'`); sql(`update profiles set lang = 'en' where id = '${F}'`);
  process.on("exit", () => { try { restore(); } catch (e) {} });
  check("Setup: Frank is a foreman for this run", sql(`select foreman from company_members where user_id = '${F2}' limit 1`) === "t");
  const b = await H.chromium.launch();
  const errs = [];
  try {
    for (const [who, label] of [["field", "Field user"], ["field2", "Foreman"]]) {
      for (const size of SIZES) {
        const p = await landing(b, who, size, label);
        errs.push(...p.errs);
        if (size[0] === "phone" && who === "field") {
          // ---- clock in from the big button (the real clock panel) ----
          await p.locator("#ub-crew-clock").tap(); await sleep(2500);
          const src = await p.locator("#ub-ck iframe").getAttribute("src").catch(() => "");
          check("Field phone: tapping Clock In opens the existing clock (same panel, open project)", (await p.locator("#ub-ck").getAttribute("data-open")) === "true" && src === "/clock/embed?project=" + PROJ, src);
          const fr = p.frameLocator("#ub-ck iframe");
          await fr.getByRole("button", { name: "I UNDERSTAND" }).click({ timeout: 15000 }).catch(() => {}); await sleep(2500);
          await fr.getByRole("button", { name: "CLOCK IN" }).first().click({ timeout: 15000 }).catch(() => {}); await sleep(3500);
          const e = sql(`select coalesce(string_agg(project_ref || '|' || (clock_out is null)::text, ','), '') from time_entries where user_id = '${F}'`);
          check("…clocks in through the real flow (an open entry on that project)", e === `${PROJ}|true`, e);
          await p.keyboard.press("Escape"); await sleep(400);
          await p.locator("#ub-ck-scrim").click({ force: true }).catch(() => {}); await sleep(700);
          const on = await H.waitFor(async () => (await p.locator("#ub-crew-clock").getAttribute("data-on")) === "true", 8000);
          const txt = (await p.locator("#ub-crew-clock").innerText()).replace(/\s+/g, " ");
          check("…the big button now says Clock Out with the job and the time so far", on && /Clock Out/.test(txt) && /Granite Ridge/i.test(txt) && /\d+h \d\dm/.test(txt), txt);
          check("…the phone bar's Clock shows the green dot", (await p.locator("#ub-nav-clock").getAttribute("data-on")) === "true");
          await p.screenshot({ path: `${SHOTS}field-home-field-phone-clocked-in.png` });
          // ---- clock out through the same panel ----
          sql(`update time_entries set clock_in = now() - interval '2 hours' where user_id = '${F}' and clock_out is null`);
          await p.locator("#ub-crew-clock").tap(); await sleep(1500);
          await fr.locator("body").evaluate(() => location.reload()).catch(() => {}); await sleep(2500);
          await fr.getByRole("button", { name: "CLOCK OUT" }).first().click({ timeout: 15000 }).catch(() => {}); await sleep(800);
          await fr.getByRole("button", { name: "No", exact: true }).first().click({ timeout: 3000 }).catch(() => {}); await sleep(300);
          await fr.getByRole("button", { name: "Too busy" }).first().click({ timeout: 2000 }).catch(() => {}); await sleep(300);
          await fr.getByRole("button", { name: "FINISH" }).first().click({ timeout: 15000 }).catch(() => {}); await sleep(3500);
          const open = sql(`select count(*) from time_entries where user_id = '${F}' and clock_out is null`);
          check("…and clocks out through the same flow", open === "0", open);
          await p.keyboard.press("Escape"); await sleep(400);
          await p.locator("#ub-ck-scrim").click({ force: true }).catch(() => {}); await sleep(700);
          check("…the big button is back to Clock In", await H.waitFor(async () => (await p.locator("#ub-crew-clock").getAttribute("data-on")) === "false", 8000));
          // ---- an out-of-date clock panel (owner report 2026-12-11: open across a deploy, the tap called an action the new
          // deploy no longer has, the server said 404 "Failed to find Server Action" and the panel crashed) ----
          // start from no entries, so the panel shows CLOCK IN at any time of day (after 6 PM Denver the shift above is auto-closed and the panel asks "You didn't clock out")
          sql(`delete from time_entries where user_id = '${F}'`);
          await p.locator("#ub-crew-clock").tap(); await sleep(1500);
          await fr.locator("body").evaluate(() => location.reload()).catch(() => {}); await sleep(2500);
          let stale = 0;
          await p.route("**/clock/embed**", (r) => { if (r.request().method() === "POST" && !stale++) return r.fulfill({ status: 404, contentType: "text/plain", body: "Server action not found." }); return r.continue(); });
          await fr.getByRole("button", { name: "CLOCK IN" }).first().click({ timeout: 15000 }).catch(() => {}); await sleep(900);
          const body = (await fr.locator("body").innerText({ timeout: 5000 }).catch(() => "")).replace(/\s+/g, " ");
          check("Out-of-date clock panel: the tap doesn't crash the clock; it says the app was updated and nothing was saved", stale === 1 && !/Application error/i.test(body) && /just updated/i.test(body), body.slice(0, 200));
          check("…nothing was saved by that tap", sql(`select count(*) from time_entries where user_id = '${F}' and clock_out is null`) === "0");
          await sleep(3000); await p.unroute("**/clock/embed**");
          const back = (await fr.getByRole("button", { name: "CLOCK IN" }).count().catch(() => 0)) > 0;
          check("…the panel reloads itself and the clock is usable again", back);
          await p.keyboard.press("Escape"); await sleep(400);
          await p.locator("#ub-ck-scrim").click({ force: true }).catch(() => {}); await sleep(700);
          // ---- Messages ----
          await p.locator("#ub-crew-msg").tap();
          await p.waitForURL((u) => u.pathname === "/messages", { timeout: 15000 }).catch(() => {});
          check("Field phone: Messages button opens Messages", new URL(p.url()).pathname === "/messages", p.url());
          await p.goBack().catch(() => {}); await sleep(1200);
          await p.locator("#ub-nav-messages").tap().catch(() => {});
          await p.waitForURL((u) => u.pathname === "/messages", { timeout: 15000 }).catch(() => {});
          check("Field phone: Messages in the phone bar opens Messages", new URL(p.url()).pathname === "/messages", p.url());
        }
        if (size[0] === "desktop" && who === "field2") {
          await p.locator("#ub-nav-clock").click(); await sleep(1500);
          check("Foreman desktop: Time Clock in the side menu opens the clock panel", (await p.locator("#ub-ck").getAttribute("data-open")) === "true");
          await p.keyboard.press("Escape"); await sleep(400);
          await p.locator("#ub-crew-msg").click();
          await p.waitForURL((u) => u.pathname === "/messages", { timeout: 15000 }).catch(() => {});
          check("Foreman desktop: Messages opens", new URL(p.url()).pathname === "/messages");
        }
        await p.context().close();
      }
    }

    // ---- office and owner: unchanged ----
    for (const who of ["owner", "office"]) {
      const d = await H.login(b, who, { stayInHub: true, pick: true });
      await d.waitForSelector("nav.side.ub-nav", { timeout: 15000 }).catch(() => {}); await sleep(1500);
      const side = await sideOrder(d);
      // one menu (step 2): Today and Messages on top, then the Project group
      check(`${who} desktop: no crew buttons, menu starts Today, Messages, Overview, Calendar`, (await d.locator("#ub-crew").count()) === 0 && (await d.locator("#ub-nav-clock").count()) === 0 &&
        !(await d.evaluate(() => document.body.classList.contains("ub-crew"))) && side.slice(0, 4).join() === "ub-nav-today,ub-nav-messages,overview,calendar", side.slice(0, 4).join(" "));
      errs.push(...d.errs); await d.context().close();
      const ph = await H.login(b, who, { stayInHub: true, pick: true, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
      await ph.waitForSelector("nav.side.ub-nav", { timeout: 15000 }).catch(() => {}); await sleep(1500);
      const bar = (await phoneBar(ph)).map((x) => x.id);
      check(`${who} phone: bar unchanged (Overview · Calendar · Site Photos · Punch List · More)`, JSON.stringify(bar) === JSON.stringify(["overview", "calendar", "photos", "punch", "more"]), bar.join(" "));
      errs.push(...ph.errs); await ph.context().close();
    }

    // ---- Spanish: the words fit ----
    sql(`update profiles set lang = 'es' where id = '${F}'`);
    for (const size of [SIZES[0], SIZES[2]]) {
      const [name, viewport, extra] = size;
      const p = await H.login(b, "field", { stayInHub: true, pick: true, viewport, ...extra });
      await p.waitForSelector("#ub-crew-msg", { timeout: 15000 }).catch(() => {}); await sleep(1500);
      const txt = (await p.locator("#ub-crew").innerText()).replace(/\s+/g, " ");
      check(`Spanish ${name}: the big buttons are in Spanish`, /Marcar entrada/.test(txt) && /Mensajes/.test(txt), txt);
      if (name === "phone") {
        const bar = await phoneBar(p);
        check("Spanish phone: Cronograma · Pendientes · Reloj · Mensajes · Más, every word fits", bar.map((x) => x.text).join("|") === "Cronograma|Pendientes|Reloj|Mensajes|Más" && bar.every((x) => x.in && x.fits), JSON.stringify(bar));
      } else {
        const of = await overflow(p);
        const lbl = await p.evaluate(() => ["ub-nav-messages", "ub-nav-clock"].map((id) => document.querySelector("#" + id + " .side-lbl").textContent));
        check("Spanish desktop: Mensajes and Reloj de horas in the side menu, every word fits", lbl.join("|") === "Mensajes|Reloj de horas" && of.length === 0, lbl.join("|") + " " + of.join(" | "));
      }
      await p.screenshot({ path: `${SHOTS}field-home-field-es-${name}.png` });
      errs.push(...p.errs); await p.context().close();
    }
    check("No page errors", errs.length === 0, errs.join(" | ").slice(0, 300));
  } finally {
    await b.close();
    restore();
  }
  done();
})().catch((e) => { console.error(e); process.exit(1); });
