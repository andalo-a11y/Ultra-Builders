// Rehearsal, part 3: time tracking. Office pins a job, two field staff clock in (one on site, one 300 km
// away), one clocks out with notes; office sees who's on the clock, fixes an entry with a reason,
// approves the week and pulls the client hours report. Field staff can't open the office pages.
const { chromium } = require("playwright");
const { execSync } = require("child_process");
const BASE = "http://localhost:3000", SH = (process.env.REHEARSAL_DIR || __dirname) + "/shots/";
const DB = "postgresql://postgres:postgres@127.0.0.1:54322/postgres";
const sql = (q) => execSync(`psql ${DB} -Atc "${q.replace(/"/g, '\\"')}"`).toString().trim();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); const res = [];
const check = (n, ok, d = "") => { res.push(ok); console.log((ok ? "PASS " : "FAIL ") + n + (d ? " — " + d : "")); };
const SITE = { latitude: 37.9375, longitude: -107.8123, accuracy: 12 }, NEAR = { latitude: 37.9380, longitude: -107.8120, accuracy: 20 }, DENVER = { latitude: 39.7392, longitude: -104.9903, accuracy: 15 };
async function login(b, who, geo, vp = { width: 1300, height: 900 }) {
  const ctx = await b.newContext(geo ? { viewport: vp, geolocation: geo, permissions: ["geolocation"] } : { viewport: vp });
  const p = await ctx.newPage(); p.errs = [];
  p.on("pageerror", (e) => p.errs.push(e.message)); p.on("dialog", (d) => d.accept(p.answer || ""));
  await p.goto(BASE + "/login"); await p.fill("input[type=email]", who + "@rehearsal.test"); await p.fill('input[autocomplete="current-password"]', "Rehearsal-Pass-2026");
  await Promise.all([p.waitForURL(/home|my-work|hub/), p.click("form button.btn.primary")]);
  return p;
}
(async () => {
  sql("delete from public.time_entries; delete from public.time_entry_changes; delete from public.time_consents; delete from public.job_sites;");
  const b = await chromium.launch();
  // office pins 103 Granite Ridge standing on site
  const owner = await login(b, "owner", SITE);
  await owner.goto(BASE + "/time/sites");
  const row = owner.locator("li", { hasText: "103 Granite Ridge" }).first();
  await row.getByRole("button", { name: "I’m here" }).click(); await sleep(2000);
  check("Office pins a job with “I’m here”", sql("select count(*) from job_sites") === "1");

  // field: notice, clock in on site
  const field = await login(b, "field", NEAR, { width: 390, height: 844 });
  await field.goto(BASE + "/time");
  await field.getByRole("button", { name: "I understand" }).click(); await sleep(1500);
  check("Field must accept the location notice first", sql("select count(*) from time_consents") === "1");
  await field.selectOption("#t-proj", "103-granite-ridge");
  await field.getByRole("button", { name: "Clock in" }).click();
  await field.getByText("On the clock").waitFor({ timeout: 15000 }).catch(() => {});
  await field.screenshot({ path: SH + "time-field-on.png" });
  check("Field clocks in on site → “On site”", sql("select in_flag from time_entries") === "ok");
  // clock out needs notes
  const outBtn = field.getByRole("button", { name: "Clock out", exact: true });
  check("Clock out is locked until they say what they did", await outBtn.isDisabled());
  sql("update time_entries set clock_in = now() - interval '8 hours'");   // pretend the day went by
  await field.fill("#t-notes", "Framed north wall, set two headers, cleaned up"); await field.selectOption("#t-break", "30");
  await outBtn.click(); await field.getByText("You’re not clocked in").waitFor({ timeout: 15000 }).catch(() => {});
  check("Field clocks out with notes", sql("select count(*) from time_entries where clock_out is not null and notes like 'Framed%'") === "1");
  await field.screenshot({ path: SH + "time-field-week.png", fullPage: true });
  await field.goto(BASE + "/time/review"); await sleep(800);
  check("Field can’t open the office review page", !/\/time\/review/.test(field.url()));

  // field2 from Denver → off site; stays on the clock
  const f2 = await login(b, "field2", DENVER, { width: 390, height: 844 });
  await f2.goto(BASE + "/time"); await f2.getByRole("button", { name: "I understand" }).click(); await sleep(1200);
  await f2.selectOption("#t-proj", "103-granite-ridge"); await f2.getByRole("button", { name: "Clock in" }).click();
  await f2.getByText("On the clock").waitFor({ timeout: 15000 }).catch(() => {});
  check("Clock-in 300 km away is flagged “Off site”", sql("select in_flag from time_entries where clock_out is null") === "off_site");
  // no location permission → can continue, flagged
  const f3 = await login(b, "office", null, { width: 390, height: 844 });
  await f3.goto(BASE + "/time"); await f3.getByRole("button", { name: "I understand" }).click(); await sleep(1200);
  await f3.selectOption("#t-proj", "150-fox-farm"); await f3.getByRole("button", { name: "Clock in" }).click();
  await f3.getByText("Continue without location").waitFor({ timeout: 20000 }).catch(() => {});
  await f3.screenshot({ path: SH + "time-noloc.png" });
  await f3.getByText("Continue without location").click(); await f3.getByText("On the clock").waitFor({ timeout: 15000 }).catch(() => {});
  check("Location blocked → can still clock in, marked “No location”", sql("select count(*) from time_entries where in_flag='no_location'") === "1");

  // office: home + review
  await owner.goto(BASE + "/home"); await sleep(1500);
  const home = await owner.locator("body").innerText();
  check("Home shows who is on the clock now", /On the clock now/.test(home) && /Off site/.test(home));
  await owner.goto(BASE + "/time/review"); await sleep(1500);
  await owner.screenshot({ path: SH + "time-review.png", fullPage: true });
  const fieldName = sql("select full_name from profiles p join auth.users u on u.id=p.id where u.email='field@rehearsal.test'");
  await owner.getByRole("button", { name: new RegExp(fieldName) }).click(); await sleep(400);
  await owner.getByRole("button", { name: "Fix" }).first().click();
  const form = owner.locator("form.t-form").first();
  await form.locator("input[type=number]").fill("45");
  await form.locator('input[placeholder^="e.g. Forgot"]').fill("Took a longer lunch, confirmed by phone");
  await form.getByRole("button", { name: "Save fix" }).click(); await sleep(2000);
  check("Office fixes an entry with a reason (kept in history)", sql("select break_min from time_entries where clock_out is not null") === "45" && sql("select reason from time_entry_changes where action='correct'").startsWith("Took a longer"));
  await owner.getByRole("button", { name: "Approve week" }).first().click(); await sleep(2000);
  check("Office approves the week", sql("select count(*) from time_entries where approved_at is not null") === "1");
  await owner.goto(BASE + "/time/review"); await sleep(1200);
  const rev = await owner.locator("body").innerText();
  check("Review shows approved + location flags", /Approved/.test(rev) && /location flag/.test(rev));
  // client report
  await owner.goto(BASE + "/time/report?p=103-granite-ridge&from=2020-01-01&to=2030-01-01"); await sleep(1500);
  const rep = await owner.locator("body").innerText();
  check("Client hours report lists the approved hours and work done", /Framed north wall/.test(rep) && /Total/.test(rep));
  await owner.screenshot({ path: SH + "time-report.png", fullPage: true });
  const errs = [owner, field, f2, f3].flatMap((p) => p.errs);
  check("No page errors", !errs.length, errs.join(" | "));
  await b.close();
  const n = res.filter(Boolean).length; console.log(`\n${n}/${res.length} time checks passed`); process.exit(n === res.length ? 0 : 1);
})();
