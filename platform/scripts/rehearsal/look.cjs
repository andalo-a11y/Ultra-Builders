// Rehearsal: company logo and backgrounds (migration 0015, lib/branding.ts, components/LookSettings.tsx).
// Owner OK 2026-12-07 (docs/adr/plan-hub-main.md §5–6). Checks: owner uploads a logo (side menu + Hub show it),
// picks and uploads backgrounds (website + Hub follow), a person's own pick only changes their screen, field staff
// can't change anything (screen and storage), another company can't read our files, and a new company is asked to
// choose (Skip works).
require("./media-guard.cjs");   // broken pictures / file links fail the suite
const { chromium } = require("playwright");
const { execFileSync } = require("child_process");
const { createClient } = require("@supabase/supabase-js");
const BASE = process.env.REHEARSAL_BASE || "http://localhost:3000", DIR = process.env.REHEARSAL_DIR || __dirname, SH = DIR + "/shots/";
const DB = (process.env.REHEARSAL_DB || "postgresql://postgres:postgres@127.0.0.1:54322/postgres");
const sql = (q) => execFileSync("psql", [DB, "-Atc", q]).toString().trim();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); const res = [];
const check = (n, ok, d = "") => { res.push(ok); console.log((ok ? "PASS " : "FAIL ") + n + (d ? " — " + d : "")); };
const PASS = "Rehearsal-Pass-2026";
async function login(b, who, opts = {}) {
  const p = await (await b.newContext({ viewport: { width: 1300, height: 900 }, ...opts })).newPage(); p.errs = [];
  p.on("pageerror", (e) => p.errs.push(e.message));
  await p.goto(BASE + "/login"); await p.fill("input[type=email]", who + "@rehearsal.test"); await p.fill('input[autocomplete="current-password"]', PASS);
  await Promise.all([p.waitForURL(/home|my-work|hub|projects/), p.click("form button.btn.primary")]);
  return p;
}
const wall = (p) => p.evaluate(() => getComputedStyle(document.body, "::before").backgroundImage);
const hubWall = (p) => p.evaluate(() => getComputedStyle(document.querySelector(".glass-bg")).backgroundImage);
// a picture made in the page: a wide logo (blue with a white bar) as PNG
async function makePng(p, w, h) {
  const b64 = await p.evaluate(([w, h]) => { const c = document.createElement("canvas"); c.width = w; c.height = h; const g = c.getContext("2d");
    g.fillStyle = "#2a6fdb"; g.fillRect(0, 0, w, h); g.fillStyle = "#fff"; g.fillRect(w * .1, h * .4, w * .8, h * .2); return c.toDataURL("image/png").split(",")[1]; }, [w, h]);
  return Buffer.from(b64, "base64");
}

(async () => {
  const C = sql(`select id from companies where name = 'Ultra Builders (rehearsal)'`), Y = sql(`select id from companies where name = 'Other Builders Co'`);
  sql(`update companies set branding = '{"bg": "photo:classic", "chosen": true}' where id = '${C}'`);
  sql(`update user_preferences set prefs = prefs - 'background'`);
  // this suite reads the English labels (Slate, Dusk, Upload logo…): an earlier suite (time.cjs) leaves field in Spanish
  sql(`update profiles set lang = 'en' where id in (select id from auth.users where email in ('owner@rehearsal.test','field@rehearsal.test','outsider@rehearsal.test'))`);
  sql(`delete from storage.objects where bucket_id = 'branding'`);
  const b = await chromium.launch();
  const p = await login(b, "owner");
  await p.goto(BASE + "/settings/company#look"); await sleep(1200);
  check("Team page has a Look section with Logo and Background", await p.locator("#look").isVisible() && await p.getByRole("button", { name: "Upload logo" }).isVisible() && await p.locator("#look .look-tile").count() >= 5);
  check("Existing company keeps today's photo (Mountain house is selected)", await p.locator('#look .look-tile[aria-checked="true"]').innerText().then((t) => /Mountain house/.test(t)));

  // ---- logo ----
  const png = await makePng(p, 600, 200);
  await p.locator('#look input[type=file]').first().setInputFiles({ name: "logo.png", mimeType: "image/png", buffer: png });
  await p.waitForSelector(".look-logo-mark.has-logo img", { timeout: 15000 }).catch(() => {});
  await sleep(1500);
  const logoPath = sql(`select branding->>'logo' from companies where id = '${C}'`);
  check("Logo upload: saved in the company's folder as a re-saved square picture", new RegExp(`^${C}/logo-[a-z0-9]+\\.(webp|png)$`).test(logoPath), logoPath);
  const dims = await p.evaluate(() => { const i = document.querySelector(".look-logo-mark img"); return i ? [i.naturalWidth, i.naturalHeight] : null; });
  check("Logo upload: shown in settings, square 512 px", !!dims && dims[0] === 512 && dims[1] === 512, JSON.stringify(dims));
  await p.reload(); await sleep(1200);
  // one menu (owner 2026-12-11): the side menu is the Hub's; as in the Hub, My Settings (Tools › More Tools) shows the logo
  await p.reload(); await sleep(1200);
  const side = await p.evaluate(() => { const i = document.querySelector("#ubm-t-me img"); return i ? i.naturalWidth : 0; });
  check("Side menu: My Settings shows the logo instead of the icon", side > 0, String(side));
  await p.screenshot({ path: SH + "look-1-settings.png", fullPage: false });

  // ---- background: a gradient ----
  await p.locator("#look .look-tile", { hasText: "Dusk" }).click(); await sleep(1500);
  check("Picking Dusk saves it", sql(`select branding->>'bg' from companies where id = '${C}'`) === "grad-dusk");
  await p.reload(); await sleep(1000);
  check("Website background is now Dusk", /radial-gradient/.test(await wall(p)) && !/glass-wallpaper/.test(await wall(p)), (await wall(p)).slice(0, 80));
  await p.goto(BASE + "/hub"); await sleep(2500);
  check("Hub background follows (Dusk)", /radial-gradient/.test(await hubWall(p)), (await hubWall(p)).slice(0, 80));
  const hubLogo = await p.evaluate(() => { const i = document.querySelector("#ub-t-me img"); return i ? i.naturalWidth : 0; });
  check("Hub: My settings in the side menu shows the logo", hubLogo > 0);
  await p.screenshot({ path: SH + "look-2-hub.png" });

  // ---- background: upload your own ----
  await p.goto(BASE + "/settings/company#look"); await sleep(1200);
  const photo = await makePng(p, 1600, 900);
  await p.locator('#look input[type=file]').nth(1).setInputFiles({ name: "site.png", mimeType: "image/png", buffer: photo });
  await sleep(3500);
  const bgFile = sql(`select coalesce(branding->>'bgFile','') || ' ' || coalesce(branding->>'bg','') from companies where id = '${C}'`);
  check("Upload your own: saved as the company background (JPEG)", new RegExp(`^${C}/bg-[a-z0-9]+\\.jpg upload$`).test(bgFile), bgFile);
  await p.reload(); await sleep(1200);
  check("Website shows the uploaded picture", /\/api\/branding\//.test(await wall(p)));
  const st = await p.evaluate(async (u) => (await fetch(u)).status, "/api/branding/" + bgFile.split(" ")[0]);
  check("The picture loads for the owner", st === 200, String(st));
  check("No page errors (owner)", !p.errs.length, p.errs.join(" | ").slice(0, 300));

  // ---- field staff: sees it, can't change it ----
  const f = await login(b, "field");
  await f.goto(BASE + "/settings/company#look"); await sleep(1200);
  check("Field: no upload buttons, tiles locked", !(await f.getByRole("button", { name: /Upload logo|Change logo|Upload your own/ }).count()) && await f.locator("#look .look-tile").first().isDisabled());
  check("Field: sees the company logo and background", (await f.evaluate(async (u) => (await fetch(u)).status, "/api/branding/" + logoPath)) === 200 && /\/api\/branding\//.test(await wall(f)));
  // straight to storage with field's own login: refused
  const sbf = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
  await sbf.auth.signInWithPassword({ email: "field@rehearsal.test", password: PASS });
  const up = await sbf.storage.from("branding").upload(`${C}/logo-fieldattack1.png`, png, { contentType: "image/png" });
  check("Field: uploading a logo straight to storage is refused", !!up.error, up.error ? up.error.message : "uploaded!");
  const del = await sbf.storage.from("branding").remove([logoPath]);
  check("Field: deleting the logo is refused", sql(`select count(*) from storage.objects where bucket_id='branding' and name='${logoPath}'`) === "1", JSON.stringify(del.data));
  const upd = await sbf.from("companies").update({ branding: { bg: "plain" } }).eq("id", C).select();
  check("Field: changing the background in the database is refused", sql(`select branding->>'bg' from companies where id = '${C}'`) === "upload", JSON.stringify(upd.error || upd.data));

  // ---- the person's own background ----
  await f.goto(BASE + "/settings/me#background"); await sleep(1200);
  await f.locator("#background .look-tile", { hasText: "Slate" }).click(); await sleep(1500);
  await f.reload(); await sleep(1000);
  check("My settings: field picks Slate for themselves", /linear-gradient/.test(await wall(f)), (await wall(f)).slice(0, 60));
  await p.reload(); await sleep(1000);
  check("…the owner still sees the company's picture", /\/api\/branding\//.test(await wall(p)));
  await f.goto(BASE + "/hub"); await sleep(2500);
  check("…and field's Hub uses Slate too", /linear-gradient/.test(await hubWall(f)));
  await f.goto(BASE + "/settings/me#background"); await sleep(1000);
  await f.locator("#background .look-tile").first().click(); await sleep(1500); await f.reload(); await sleep(1000);
  check("My settings: back to the company's choice", /\/api\/branding\//.test(await wall(f)));
  check("No page errors (field)", !f.errs.length, f.errs.join(" | ").slice(0, 300));

  // ---- another company ----
  const o = await login(b, "outsider");
  const os = await o.evaluate(async (u) => (await fetch(u)).status, "/api/branding/" + logoPath);
  check("Another company can't load our logo", os === 404, String(os));
  const sbo = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
  await sbo.auth.signInWithPassword({ email: "outsider@rehearsal.test", password: PASS });
  const ol = await sbo.storage.from("branding").list(C);
  check("Another company can't list our folder", !(ol.data || []).length, JSON.stringify(ol.data || ol.error));
  const ou = await sbo.storage.from("branding").upload(`${C}/bg-outsideratk1.jpg`, photo, { contentType: "image/jpeg" });
  check("Another company can't upload into our folder", !!ou.error);
  const ox = await sbo.storage.from("branding").upload(`${Y}/logo-svgattack12.svg`, Buffer.from("<svg onload=alert(1)>"), { contentType: "image/svg+xml" });
  check("SVG files are refused even in your own folder", !!ox.error);

  // ---- a new company is asked to choose ----
  sql(`update companies set branding = '{}' where id = '${Y}'`);
  // the question moved from the old Home page to Team & Settings (one menu, owner 2026-12-11); /home now opens the Hub
  await o.goto(BASE + "/settings/company"); await sleep(1500);
  const asked = await o.getByText("Choose your background").count();
  check("New company: Team & Settings asks to choose a background", asked > 0);
  check("New company: starts plain", !/url\(/.test(await wall(o)), (await wall(o)).slice(0, 60));
  await o.screenshot({ path: SH + "look-3-new-company.png" });
  await o.getByRole("button", { name: "Skip" }).click(); await sleep(1500); await o.reload(); await sleep(1000);
  check("Skip: the prompt goes away and stays away", !(await o.getByText("Choose your background").count()) && sql(`select branding->>'chosen' from companies where id = '${Y}'`) === "true");

  // ---- phone ----
  const ph = await login(b, "owner", { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  await ph.goto(BASE + "/settings/company#look"); await sleep(1200);
  const over = await ph.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  await ph.locator("#look").scrollIntoViewIfNeeded(); await ph.screenshot({ path: SH + "look-4-phone.png" });
  check("Phone: Look section fits (no sideways scroll)", over <= 1, over + "px");
  check("Phone: top bar shows the logo", (await ph.evaluate(() => { const i = document.querySelector(".gbar .gmark img"); return i ? i.naturalWidth : 0; })) > 0);

  // put the rehearsal company back as it was
  sql(`update companies set branding = '{"bg": "photo:classic", "chosen": true}' where id in ('${C}', '${Y}')`);
  sql(`delete from storage.objects where bucket_id = 'branding'`);
  await b.close();
  const n = res.filter(Boolean).length;
  console.log(n === res.length ? `ALL ${n} LOOK CHECKS PASSED` : `${res.length - n} of ${res.length} FAILED`);
  process.exit(n === res.length ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
