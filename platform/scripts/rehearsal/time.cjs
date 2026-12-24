// Rehearsal, part 3: time tracking (v2 screens, migration 0008). Office pins a job; a worker (phone set to Spanish)
// accepts the notice, clocks in, takes a real lunch, switches jobs, says what was done at each job and clocks out;
// a second worker clocks in 300 km away; the office makes him foreman and he clocks the first worker in from the crew
// screen; she disputes it; his own shift from two days ago is closed automatically and he answers "what time did you
// leave?"; the office checks the list, approves a week and pulls the client hours report.
require("./media-guard.cjs");   // broken pictures / file links fail the suite
const { chromium } = require("playwright");
const { execSync } = require("child_process");
const BASE = process.env.REHEARSAL_BASE || "http://localhost:3000", SH = (process.env.REHEARSAL_DIR || __dirname) + "/shots/";
const DB = (process.env.REHEARSAL_DB || "postgresql://postgres:postgres@127.0.0.1:54322/postgres");
const sql = (q) => execSync(`psql ${DB} -Atc "${q.replace(/"/g, '\\"')}"`).toString().trim();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); const res = [];
const check = (n, ok, d = "") => { res.push(ok); console.log((ok ? "PASS " : "FAIL ") + n + (d ? " — " + d : "")); };
const SITE = { latitude: 37.9375, longitude: -107.8123, accuracy: 12 }, NEAR = { latitude: 37.9380, longitude: -107.8120, accuracy: 20 }, DENVER = { latitude: 39.7392, longitude: -104.9903, accuracy: 15 };
// Backdate a shift without crossing 6:00 pm Denver (after 6 pm the forgotten-clock-out rule would close it — by design).
const ago = (iv) => `greatest(now() - interval '${iv}', case when now() >= private.cutoff_of(now()) then private.cutoff_of(now()) + interval '1 minute' else '-infinity'::timestamptz end)`;
const PHONE = { width: 390, height: 844 };
async function login(b, who, geo, vp = { width: 1300, height: 900 }, locale = "en-US") {
  const ctx = await b.newContext({ viewport: vp, locale, ...(geo ? { geolocation: geo, permissions: ["geolocation"] } : {}) });
  const p = await ctx.newPage(); p.errs = [];
  p.on("pageerror", (e) => { p.errs.push(new URL(p.url()).pathname + ": " + e.message.slice(0, 60)); console.log(`page error (${who}): ${p.url()} ${e.message.slice(0, 200)}`); }); p.on("dialog", (d) => d.accept(p.answer || ""));
  await p.goto(BASE + "/login"); await p.fill("input[type=email]", who + "@rehearsal.test"); await p.fill('input[autocomplete="current-password"]', "Rehearsal-Pass-2026");
  await Promise.all([p.waitForURL(/home|my-work|hub/), p.click("form button.btn.primary")]);
  return p;
}
const uid = (who) => sql(`select id from auth.users where email='${who}@rehearsal.test'`);
const btn = (p, name) => p.getByRole("button", { name, exact: true });
const tap = async (p, name, wait = 1500) => { await btn(p, name).first().click(); await sleep(wait); };
// job dropdown (src/components/Select.tsx, 2026-12-09): open the first visible one in the clock card, pick a row
const pickJob = async (p, name) => {
  await p.locator(".tz-card .ubs-btn:visible").first().click(); await sleep(350);
  await p.locator(".ubs-pop.on .ubs-o", { hasText: name }).first().click(); await sleep(300);
};
(async () => {
  sql("delete from public.time_entries; delete from public.time_entry_changes; delete from public.time_consents; delete from public.job_sites; update public.company_members set foreman = false; update public.profiles set lang = 'en';");
  // worker 1 picked Spanish (first-visit picker); the others English
  sql("update public.profiles set lang = 'es' where id = (select id from auth.users where email = 'field@rehearsal.test')");
  // put field back in English however this suite ends, so the suites after it see English labels (2026-12-08)
  process.on("exit", () => { try { sql("update public.profiles set lang = 'en' where id = (select id from auth.users where email = 'field@rehearsal.test')"); } catch {} });
  const F = uid("field"), F2 = uid("field2");
  const b = await chromium.launch();
  const owner = await login(b, "owner", SITE);
  await owner.goto(BASE + "/time/sites");
  await owner.locator("li", { hasText: "103 Granite Ridge" }).first().getByRole("button", { name: "I’m here" }).click(); await sleep(2000);
  check("Office pins a job with “I’m here”", sql("select count(*) from job_sites") === "1");
  // Project facts (0047): a website project whose address is still the old long paragraph shows only the street
  const addr0 = sql("select coalesce(address, '') from projects where hub_ref = '103-granite-ridge' limit 1");
  sql("update projects set address = '1 Example Rd, Telluride, CO 81435 · Owner: Pat Example (pat.example@example.com) · T&M 20% fee · Permit EX-26-001' where hub_ref = '103-granite-ridge'");
  process.on("exit", () => { try { sql(`update projects set address = '${addr0.replace(/'/g, "''")}' where hub_ref = '103-granite-ridge'`); } catch {} });
  await owner.reload(); await sleep(1200);
  const siteLine = await owner.locator("li", { hasText: "103 Granite Ridge" }).first().locator(".faint").first().innerText();
  check("Job sites: an old long project address shows the street only", siteLine.startsWith("1 Example Rd, Telluride, CO 81435") && !/Pat Example|@/.test(siteLine), siteLine);

  // ---- worker 1, phone in Spanish ----
  const field = await login(b, "field", NEAR, PHONE, "es-MX");
  await field.goto(BASE + "/time"); await sleep(800);
  check("Spanish phone opens in Spanish", (await field.locator("body").innerText()).includes("Antes de empezar"));
  if (await field.locator(".tz-card .ubs-btn:visible").count()) {
    await field.locator(".tz-card .ubs-btn:visible").first().click(); await sleep(350);
    const jobRow = await field.locator(".ubs-pop.on .ubs-o", { hasText: "103 Granite Ridge" }).first().innerText().catch(() => "");
    check("Clock-in job list: the street under the job name, not the old paragraph", jobRow.includes("1 Example Rd") && !/Pat Example|@/.test(jobRow), jobRow.replace(/\n/g, " / "));
    await field.keyboard.press("Escape"); await sleep(300);
  }
  await field.screenshot({ path: SH + "t2-notice-es.png" });
  await tap(field, "ENTENDIDO");
  check("Notice accepted in Spanish (stored)", sql(`select notice like 'Ultra Builders guarda%' from time_consents where user_id='${F}'`) === "t");
  await pickJob(field, "103 Granite Ridge");
  await field.screenshot({ path: SH + "t2-home-es.png" });
  await tap(field, "ENTRAR", 3000);
  check("Clock in on site → “On site”, confirmation shown", sql(`select in_flag from time_entries where user_id='${F}'`) === "ok" && (await field.locator("body").innerText()).includes("Entraste"));
  await tap(field, "Listo", 500);
  await tap(field, "ALMUERZO");
  check("Lunch tap starts lunch", sql(`select lunch_start is not null from time_entries where user_id='${F}'`) === "t");
  await field.screenshot({ path: SH + "t2-lunch.png" });
  sql(`update time_entries set clock_in = ${ago('6 hours')}, lunch_start = now() - interval '35 minutes' where user_id='${F}'`);
  await field.reload(); await sleep(800);
  await tap(field, "VOLVER AL TRABAJO");
  check("Back from a 35-min lunch → 35 min deducted", sql(`select break_min from time_entries where user_id='${F}'`) === "35");
  await tap(field, "Cambiar de obra", 500);
  await tap(field, "Tablaroca", 200); await tap(field, "Limpieza", 200);
  await pickJob(field, "150 Fox Farm");
  await field.screenshot({ path: SH + "t2-switch.png", fullPage: true });
  await field.getByRole("button", { name: /CAMBIAR/ }).click(); await sleep(3000);
  check("Switch job → two entries, work saved on the first", sql(`select count(*) from time_entries where user_id='${F}'`) === "2" &&
    sql(`select array_to_string(work, ',') from time_entries where user_id='${F}' and clock_out is not null`) === "drywall,cleanup");
  await tap(field, "Listo", 500);
  sql(`update time_entries set clock_out = greatest(${ago('2 hours')}, clock_in + interval '1 minute') where user_id='${F}' and clock_out is not null; update time_entries set clock_in = (select max(clock_out) from time_entries where user_id='${F}') where user_id='${F}' and clock_out is null`);
  await field.reload(); await sleep(800);
  await field.screenshot({ path: SH + "t2-on-2jobs.png" });
  await tap(field, "SALIR", 600);
  check("Clock-out lists each job of the day", (await field.locator(".tz-stop").count()) === 2);
  await field.locator(".tz-stop").nth(1).getByRole("button", { name: "Pintura" }).click();
  await field.screenshot({ path: SH + "t2-out.png", fullPage: true });
  await tap(field, "TERMINAR", 3500);
  check("Clock out (lunch already tapped, no question) → work saved per job",
    sql(`select count(*) from time_entries where user_id='${F}' and clock_out is null`) === "0" &&
    sql(`select array_to_string(work, ',') from time_entries where user_id='${F}' and project_ref='150-fox-farm'`) === "paint");
  await field.screenshot({ path: SH + "t2-done.png", fullPage: true });
  await tap(field, "Listo", 500);

  // ---- worker 2, English, 300 km away ----
  const f2 = await login(b, "field2", DENVER, PHONE);
  await f2.goto(BASE + "/time"); await tap(f2, "I UNDERSTAND");
  await pickJob(f2, "103 Granite Ridge"); await tap(f2, "CLOCK IN", 3000);
  check("Clock-in 300 km away is flagged “Off site”", sql(`select in_flag from time_entries where user_id='${F2}'`) === "off_site");

  // ---- office makes worker 2 foreman ----
  await owner.goto(BASE + "/time/review"); await sleep(1500);
  await owner.locator("details", { hasText: "Foremen" }).locator("summary").click();
  const fname2 = sql(`select full_name from profiles where id='${F2}'`);
  await owner.locator("details li", { hasText: fname2 }).locator("input[type=checkbox]").click(); await sleep(2500);
  check("Office turns on Foreman for a worker", sql(`select foreman from company_members where user_id='${F2}'`) === "t");
  // 0056 (owner 2026-12-15): everyone invited is on the foreman list, office/PM included (with their role shown)
  const OFF = uid("office"), offName = sql(`select coalesce(nullif(full_name, ''), split_part(email, '@', 1)) from profiles where id='${OFF}'`);
  const offRow = owner.locator("details li", { hasText: offName });
  check("Foreman list includes the office / PM (can be ticked)", await offRow.count() > 0 && await offRow.locator("input[type=checkbox]").count() > 0 &&
    /Office \/ PM/.test(await offRow.first().innerText().catch(() => "")), (await owner.locator("details", { hasText: "Foremen" }).innerText().catch(() => "")).slice(0, 300));

  // ---- foreman clocks worker 1 in from the crew screen ----
  await f2.reload(); await sleep(1000);
  await tap(f2, "Crew", 600);
  await f2.screenshot({ path: SH + "t2-crew.png", fullPage: true });
  check("Foreman's crew list includes the office / PM (so they can be clocked in)", await f2.locator(".tz-crew li", { hasText: offName }).count() > 0,
    (await f2.locator(".tz-crew").innerText().catch(() => "")).slice(0, 300));
  const fname = sql(`select full_name from profiles where id='${F}'`);
  await f2.locator(".tz-crew li", { hasText: fname }).locator("input").check();
  await f2.getByRole("button", { name: /^CLOCK IN · 1/ }).click(); await sleep(400);
  await pickJob(f2, "103 Granite Ridge");
  await f2.getByRole("button", { name: /^CLOCK IN · 1/ }).click(); await sleep(3000);
  check("Foreman clocks a worker in (foreman’s location recorded)", sql(`select source || ',' || (clocked_by = '${F2}') || ',' || (in_lat::numeric(6,2)) from time_entries where user_id='${F}' and clock_out is null`) === "foreman,true,39.74");

  // ---- worker 1 sees it and disputes ----
  await field.reload(); await sleep(1000);
  const ftxt = await field.locator("body").innerText();
  check("Worker sees “Tu capataz te marcó”", ftxt.includes("Tu capataz te marcó"));
  await field.getByRole("button", { name: "¿No es correcto?" }).click();
  await field.fill('input[placeholder="¿Qué no está bien?"]', "Llegué a las 8:15"); await tap(field, "Enviar");
  check("Worker disputes the foreman’s time", sql(`select dispute from time_entries where user_id='${F}' and clock_out is null`) === "Llegué a las 8:15");

  // ---- forgotten clock-out two days ago (worker 2's own shift) ----
  sql(`update time_entries set clock_in = (((now() at time zone 'America/Denver')::date - 2) + time '08:30') at time zone 'America/Denver' where user_id='${F2}' and clock_out is null`);
  await f2.reload(); await sleep(1200);
  check("Shift left open is closed automatically at 6 pm", sql(`select out_status || ',' || to_char(clock_out at time zone 'America/Denver', 'HH24:MI') from time_entries where user_id='${F2}'`) === "auto_closed,18:00");
  await tap(f2, "Me", 500);
  const t2 = await f2.locator("body").innerText();
  check("Next morning: “You didn’t clock out … What time did you leave?”", t2.includes("You didn’t clock out") && t2.includes("What time did you leave?"));
  await f2.screenshot({ path: SH + "t2-missed.png", fullPage: true });
  await tap(f2, "4:00 PM", 200); await tap(f2, "SAVE", 1500);
  const warned = (await f2.locator("body").innerText()).includes("Answer the lunch question");
  await tap(f2, "Yes, 30 min", 200); await tap(f2, "SAVE", 2500);
  check("Must answer lunch, then the reported time is saved for the office",
    warned && sql(`select out_status || ',' || break_min || ',' || to_char(clock_out at time zone 'America/Denver', 'HH24:MI') from time_entries where user_id='${F2}'`) === "reported,30,16:00");

  // ---- foreman clocks worker 1 out ----
  sql(`update time_entries set clock_in = ${ago('1 hour')} where user_id='${F}' and clock_out is null`);
  await tap(f2, "Crew", 600);
  await f2.locator(".tz-crew li", { hasText: fname }).locator("input").check();
  await f2.getByRole("button", { name: /^CLOCK OUT · 1/ }).click(); await sleep(400);
  await tap(f2, "Already recorded", 200);
  await f2.getByRole("button", { name: /^CLOCK OUT · 1/ }).click(); await sleep(3000);
  check("Foreman clocks the worker out", sql(`select count(*) from time_entries where user_id='${F}' and clock_out is null`) === "0");

  // ---- "Other location" (0032, owner 2026-12-09): not a project, the worker types where they are ----
  await field.reload(); await sleep(1000);
  await pickJob(field, "Otro lugar");
  const placeBox = field.locator(".tz-other input");
  const entrar = btn(field, "ENTRAR").first();
  check("Other location opens a “Where are you?” box", (await placeBox.count()) === 1 && /¿Dónde estás\?/.test(await field.locator(".tz-other").innerText()));
  await placeBox.fill("H"); await sleep(150);
  check("One letter is not enough (button off, hint shown)", await entrar.isDisabled() && (await field.locator(".tz-other .t-warn").count()) === 1);
  await placeBox.fill("  Home Depot   Montrose "); await sleep(150);
  await field.screenshot({ path: SH + "t2-other-es.png", fullPage: true });
  await tap(field, "ENTRAR", 3000);
  check("Clock in at Other → place stored, no job pin (never “off site”)",
    sql(`select project_ref || '|' || other_place || '|' || project_name || '|' || in_flag from time_entries where user_id='${F}' and clock_out is null`) === "_other|Home Depot Montrose|Home Depot Montrose|no_pin");
  await tap(field, "Listo", 500);
  const onTxt = await field.locator(".tz-card").first().innerText();
  check("Clock shows the place with an “Other location” tag", onTxt.includes("Home Depot Montrose") && onTxt.includes("Otro lugar"));
  await field.screenshot({ path: SH + "t2-other-on-es.png", fullPage: true });
  // office sees it on the Time page's Crew list (who is on the clock now; the old Home page is now Hub Today, one menu 2026-12-12)
  await owner.goto(BASE + "/time"); await sleep(1500);
  await owner.waitForSelector(".tz-top .seg button", { timeout: 15000 }).catch(() => {});
  await owner.locator(".tz-top .seg button").nth(1).click().catch(() => {}); await sleep(1200);
  const home = await owner.locator("body").innerText();
  check("Office Crew list shows the place (Other location)", home.includes("Home Depot Montrose") && /Other location|Otro lugar/.test(home), (await owner.locator("main").innerText().catch(() => "")).slice(0, 600));
  await owner.screenshot({ path: SH + "t2-office-crew.png", fullPage: true });
  check("…view only until the office reads the location notice (no clock-in buttons, a line saying why)", /first tap Me and read the location notice/.test(home) && (await owner.locator(".tz-crew input[type=checkbox]").count()) === 0);
  // a place is never billed on a draw: the draw-labor feed lists it separately, office only
  sql(`update time_entries set clock_in = ${ago('40 minutes')} where user_id='${F}' and clock_out is null`);
  await field.reload(); await sleep(800);
  await tap(field, "SALIR", 600); await tap(field, "TERMINAR", 3500); await tap(field, "Listo", 500);
  check("Clock out of Other", sql(`select count(*) from time_entries where user_id='${F}' and clock_out is null`) === "0");
  const today = sql("select to_char(now() at time zone 'America/Denver', 'YYYY-MM-DD')");
  const dl = await owner.context().request.get(BASE + `/api/hub/draw-labor?project=150-fox-farm&from=&to=${today}`);
  const dj = dl.ok() ? await dl.json() : {};
  check("Draw labor: Other hours not billed, listed as “Not on a project”",
    Array.isArray(dj.entries) && dj.entries.length > 0 && Array.isArray(dj.other) && dj.other.some((o) => o.place === "Home Depot Montrose"),
    JSON.stringify({ n: dj.entries && dj.entries.length, other: dj.other }).slice(0, 200));
  const fdl = await field.context().request.get(BASE + `/api/hub/draw-labor?project=150-fox-farm&from=&to=${today}`);
  check("Draw labor stays office-only (field 403)", fdl.status() === 403);
  const odl = await owner.context().request.get(BASE + `/api/hub/draw-labor?project=_other&from=&to=${today}`);
  check("“_other” is never a draw project (400)", odl.status() === 400);

  // a foreman may clock the crew in at "Other location" too (owner 2026-12-09): one typed place for everyone picked
  await f2.reload(); await sleep(1000);
  await tap(f2, "Crew", 600);
  await f2.locator(".tz-crew li", { hasText: fname }).locator("input").check();
  await f2.getByRole("button", { name: /^CLOCK IN · 1/ }).click(); await sleep(400);
  await pickJob(f2, "Other location");
  const crewGo = f2.getByRole("button", { name: /^CLOCK IN · 1/ });
  const crewOff = await crewGo.isDisabled();
  await f2.locator(".tz-other input").fill("  Shop   yard "); await sleep(150);
  await f2.screenshot({ path: SH + "t2-crew-other.png", fullPage: true });
  await crewGo.click(); await sleep(3000);
  check("Foreman clocks a worker in at Other (place typed, no pin, logged as foreman)", crewOff &&
    sql(`select project_ref || '|' || other_place || '|' || in_flag || '|' || source || '|' || (clocked_by = '${F2}') from time_entries where user_id='${F}' and clock_out is null`) === "_other|Shop yard|no_pin|foreman|true");
  await tap(f2, "Crew", 600);
  await f2.locator(".tz-crew li", { hasText: fname }).locator("input").check();
  await f2.getByRole("button", { name: /^CLOCK OUT · 1/ }).click(); await sleep(400);
  await tap(f2, "Already recorded", 200);
  await f2.getByRole("button", { name: /^CLOCK OUT · 1/ }).click(); await sleep(3000);
  check("Foreman clocks the worker out of Other", sql(`select count(*) from time_entries where user_id='${F}' and clock_out is null`) === "0");

  // ---- office ----
  // the review page shows one week (Mon–Sun). Early in the morning the backdated shifts land on the evening before, and
  // the missed shift two days ago is in last week on a Monday or Tuesday: open each entry's own week, as the office would
  const wk = (who, dir) => sql(`select to_char(${dir}(clock_in) at time zone 'America/Denver', 'YYYY-MM-DD') from time_entries where user_id='${who}'`);
  const fWeek = wk(F, "min"), f2Week = wk(F2, "max");
  await owner.goto(BASE + "/time/review?w=" + f2Week); await sleep(1500);
  let rev = await owner.locator("body").innerText();
  await owner.goto(BASE + "/time/review?w=" + fWeek); await sleep(1500);
  rev += "\n" + await owner.locator("body").innerText();
  check("Needs a look lists the dispute, worker-reported time and off-site punch",
    rev.includes("Needs a look") && rev.includes("Disputed") && rev.includes("Worker said when they left") && rev.includes("away from the job pin"));
  await owner.screenshot({ path: SH + "t2-review.png", fullPage: true });
  // the Other entry has no flag, so it is not under "Needs a look": open the worker's row in that entry's week
  const oWeek = sql(`select to_char(min(clock_in) at time zone 'America/Denver', 'YYYY-MM-DD') from time_entries where user_id='${F}' and project_ref='_other'`);
  await owner.goto(BASE + "/time/review?w=" + oWeek); await sleep(1500);
  await owner.locator("button.t-name", { hasText: fname }).first().click(); await sleep(400);
  const revO = await owner.locator("body").innerText();
  check("Review lists the Other place with its tag", revO.includes("Home Depot Montrose") && revO.includes("Other location"));
  await owner.goto(BASE + "/time/review?w=" + fWeek); await sleep(1500);
  const before = Number(sql("select count(*) from time_entries where checked_at is not null"));
  await owner.locator(".tz-need", { hasText: "Disputed" }).getByRole("button", { name: "Accept" }).click(); await sleep(2000);
  check("Office accepts a checked entry (logged with name)", Number(sql("select count(*) from time_entries where checked_at is not null")) === before + 1 &&
    sql("select count(*) from time_entry_changes where action='accept' and actor_name is not null") === "1");
  await owner.getByRole("button", { name: new RegExp(fname) }).first().click(); await sleep(300);
  await owner.locator(".t-tr", { hasText: fname }).getByRole("button", { name: "Approve week" }).click(); await sleep(2500);
  check("Office approves a week", sql(`select count(*) from time_entries where user_id='${F}' and approved_at is null`) === "0");
  // the weekly timesheet workbook (owner 2026-12-15, replaces the CSV): Summary + one sheet per person, hours only
  {
    const [dl] = await Promise.all([owner.waitForEvent("download", { timeout: 20000 }).catch(() => null), owner.getByRole("button", { name: /Download timesheets/ }).click()]);
    const file = dl && await dl.path().catch(() => null);
    let sheets = [], text = "", ok = false;
    if (file) {
      const zip = await require("jszip").loadAsync(require("fs").readFileSync(file));
      const wb = await zip.file("xl/workbook.xml").async("string");
      sheets = [...wb.matchAll(/<sheet name="([^"]+)"/g)].map((m) => m[1]);
      for (const f of Object.keys(zip.files).filter((n) => /^xl\/(worksheets\/sheet\d+|sharedStrings)\.xml$/.test(n))) text += await zip.file(f).async("string");
      ok = true;
    }
    check("Review downloads the Excel timesheet (Summary + a sheet per person)", ok && /\.xlsx$/.test(dl.suggestedFilename()) && sheets[0] === "Summary" && sheets.includes(fname.slice(0, 28)), sheets.join(", "));
    check("The timesheet has the week's hours and no pay rates", /Weekly Timesheet Summary/.test(text) && /Daily Detail/.test(text) && !/\$|\brates?\b|\bwages?\b/i.test(text.replace(/No pay rates in this file/g, "")), text.length);
  }
  await owner.goto(BASE + "/time/report?p=150-fox-farm&from=2020-01-01&to=2030-01-01"); await sleep(1500);
  check("Client hours report shows work done", /Paint/.test(await owner.locator("body").innerText()));
  // (app)/loading.tsx streams the page, so the server's redirect arrives in the stream and is applied in the browser
  // after hydration: wait for it instead of a fixed 800 ms (failed on a busy machine, stress test 2026-12-09). The
  // page body never renders the review for field staff either way (redirect runs before any data is read).
  await field.goto(BASE + "/time/review");
  await field.waitForURL((u) => !/\/time\/review/.test(u.pathname), { timeout: 15000 }).catch(() => {});
  check("Field can’t open the office review page", !/\/time\/review/.test(field.url()) && !/Approve week|Aprobar semana/.test(await field.locator("body").innerText()), field.url());
  // ---- codex R3-04: the auto-close sweep FAILS (this local copy only: its permission taken away for a moment) while a
  // 4 pm shift is open past 6 pm. The clock must not show the shift as confirmed: a warning with Try again (Spanish
  // phone); once the sweep works again, Try again shows it closed.
  sql(`delete from time_entries where user_id='${F}' and clock_out is null`);
  sql(`insert into time_entries (company_id, user_id, project_ref, project_name, clock_in, source) select company_id, user_id, project_ref, project_name, (((now() at time zone 'America/Denver')::date - 1) + time '16:00') at time zone 'America/Denver', 'clock' from time_entries where user_id='${F}' and project_ref <> '_other' order by clock_in desc limit 1`);
  sql(`revoke execute on function public.time_sweep(uuid) from authenticated`);
  {
    const p1 = await field.context().newPage();
    try {
      await p1.setViewportSize(PHONE);
      await p1.goto(BASE + "/time"); await sleep(1200);
      const w = await p1.locator("[data-unsure]").innerText().catch(() => "");
      check("Sweep failing: the clock warns the shift status is unconfirmed (Spanish phone), with Try again", /No pudimos confirmar/.test(w) && /Intentar otra vez/.test(w), w.slice(0, 160));
      check("…and nothing was closed behind its back", sql(`select count(*) from time_entries where user_id='${F}' and clock_out is null`) === "1");
    } finally { sql(`grant execute on function public.time_sweep(uuid) to authenticated`); }
    await p1.locator("[data-unsure] button").click().catch(() => {}); await sleep(2500);
    const t1 = await p1.locator("body").innerText();
    check("Sweep working again: Try again shows the shift closed and the warning gone", t1.includes("No marcaste SALIDA") && !(await p1.locator("[data-unsure]").count()), t1.slice(0, 200));
    await p1.close();
  }
  sql(`delete from time_entries where user_id='${F}' and out_status='auto_closed' and clock_in > now() - interval '2 days'`);
  // ---- codex R2-08: a SHORT shift (4 pm) left open past the 6 pm cutoff, and the Time page + the Hub clock panel
  // loading at the same moment: whichever sweep closes it, BOTH show the shift closed ("No marcaste SALIDA"), never as
  // still running. (Before 2026-12-17 the read after the sweep returned the first read again: Next.js memoizes an
  // identical GET within one render.) Spanish phone and English desktop.
  sql(`delete from time_entries where user_id='${F}' and clock_out is null`);
  sql(`insert into time_entries (company_id, user_id, project_ref, project_name, clock_in, source) select company_id, user_id, project_ref, project_name, (((now() at time zone 'America/Denver')::date - 1) + time '16:00') at time zone 'America/Denver', 'clock' from time_entries where user_id='${F}' and project_ref <> '_other' order by clock_in desc limit 1`);
  {
    const ctx = field.context(), p1 = await ctx.newPage(), p2 = await ctx.newPage();
    await p1.setViewportSize(PHONE);
    await Promise.all([p1.goto(BASE + "/time"), p2.goto(BASE + "/clock/embed")]); await sleep(1500);
    const [t1, t2] = await Promise.all([p1.locator("body").innerText(), p2.locator("body").innerText()]);
    check("Short shift past 6 pm, two loads at once: the Time page shows it closed (phone, Spanish)", t1.includes("No marcaste SALIDA"), t1.slice(0, 200));
    check("…and the Hub clock panel loaded at the same moment shows it closed too", t2.includes("No marcaste SALIDA"), t2.slice(0, 200));
    check("…closed once, at 6 pm", sql(`select count(*) || ',' || min(to_char(clock_out at time zone 'America/Denver', 'HH24:MI')) from time_entries where user_id='${F}' and out_status='auto_closed' and clock_in > now() - interval '2 days'`) === "1,18:00");
    await p1.close(); await p2.close();
  }
  // leave no auto-closed test shift behind: later suites (clock-panel) expect the plain clock, not the fix-it form
  sql(`delete from time_entries where user_id='${F}' and out_status='auto_closed' and clock_in > now() - interval '2 days'`);
  // ---- codex R4-06: the crew list FAILS to load (local copy only: time_crew's permission taken away for a moment).
  // Who sees the crew is decided by role / foreman switch, not by the list loading: the Crew tab stays, says the list
  // didn't load with Try again (manager: English desktop; foreman: Spanish phone), and the "me" tab says so too.
  sql(`update profiles set lang = 'es' where id = '${F2}'`);
  sql(`revoke execute on function public.time_crew(uuid) from authenticated`);
  {
    const pm = await owner.context().newPage(), pf = await f2.context().newPage();
    try {
      await pm.setViewportSize({ width: 1280, height: 800 }); await pf.setViewportSize(PHONE);
      await Promise.all([pm.goto(BASE + "/time"), pf.goto(BASE + "/time")]); await sleep(1500);
      check("Crew list failing: the manager still has the Crew tab (desktop)", await btn(pm, "Crew").count() > 0);
      const noteM = await pm.locator("[data-crew-down-note]").innerText().catch(() => "");
      check("…and the Me tab says the crew list didn't load", /crew list didn’t load/.test(noteM), noteM);
      await tap(pm, "Crew", 600);
      const wM = await pm.locator("[data-crew-down]").innerText().catch(() => "");
      check("…the Crew tab shows 'didn't load' with Try again, not an empty crew (English)", /didn’t load/.test(wM) && /Try again/.test(wM) && !(await pm.locator("[data-crew-empty]").count()), wM);
      check("Crew list failing: the foreman still has the Crew tab (Spanish phone)", await btn(pf, "Cuadrilla").count() > 0);
      await tap(pf, "Cuadrilla", 600);
      const wF = await pf.locator("[data-crew-down]").innerText().catch(() => "");
      check("…and sees 'no cargó' with Intentar otra vez (Spanish)", /no cargó/.test(wF) && /Intentar otra vez/.test(wF), wF);
      await pm.screenshot({ path: SH + "t-crew-down-desktop.png" }); await pf.screenshot({ path: SH + "t-crew-down-phone.png" });
    } finally { sql(`grant execute on function public.time_crew(uuid) to authenticated`); sql(`update profiles set lang = 'en' where id = '${F2}'`); }
    await pm.locator("[data-crew-down] button").click().catch(() => {}); await sleep(2500);
    check("Crew list working again: Try again shows the crew (manager)", await pm.locator(".tz-crew li").count() > 0 && !(await pm.locator("[data-crew-down]").count()));
    const fieldTabs = await field.context().newPage(); await fieldTabs.goto(BASE + "/time"); await sleep(1000);
    check("A worker who is not a foreman never gets a Crew tab or crew warning", !(await btn(fieldTabs, "Cuadrilla").count()) && !(await fieldTabs.locator("[data-crew-down],[data-crew-down-note]").count()));
    await pm.close(); await pf.close(); await fieldTabs.close();
  }
  const errs = [owner, field, f2].flatMap((p) => p.errs);
  check("No page errors", !errs.length, errs.join(" | "));
  await b.close();
  const n = res.filter(Boolean).length; console.log(`\n${n}/${res.length} time checks passed`); process.exit(n === res.length ? 0 : 1);
})();
