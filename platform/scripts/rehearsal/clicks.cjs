// Rehearsal, part 2: click-by-click, the way people use the Hub, incl. a slow phone connection (see README.md).
require("./media-guard.cjs");   // broken pictures / file links fail the suite
const { chromium } = require("playwright");
const BASE = process.env.REHEARSAL_BASE || "http://localhost:3000", SH = (process.env.REHEARSAL_DIR || __dirname) + "/shots/";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); const res = [];
const check = (n, ok, d = "") => { res.push(ok); console.log((ok ? "PASS " : "FAIL ") + n + (d ? " — " + d : "")); };
async function login(b, who, vp = { width: 1400, height: 950 }) {
  const p = await (await b.newContext({ viewport: vp })).newPage(); p.errs = [];
  p.on("pageerror", (e) => p.errs.push(e.message)); p.on("dialog", (d) => d.accept());
  await p.goto(BASE + "/login"); await p.fill("input[type=email]", who + "@rehearsal.test"); await p.fill('input[autocomplete="current-password"]', "Rehearsal-Pass-2026");
  await Promise.all([p.waitForURL(/home|my-work|hub/), p.click("form button.btn.primary")]);
  // staff land in the Project Hub now (owner 2026-12-09); start from Projects (a website page) so each "/hub#tab" below is a fresh load
  await p.goto(BASE + "/projects"); await sleep(300);
  await p.evaluate(() => localStorage.setItem("ubp-project", "103-granite-ridge")); return p;
}
(async () => {
  const b = await chromium.launch();
  const field = await login(b, "field"), office = await login(b, "office");
  await field.goto(BASE + "/hub#punch"); await office.goto(BASE + "/hub#punch"); await sleep(3000);
  const T = "Caulk window trim, master bath " + Date.now().toString().slice(-5);
  // new item
  await field.getByText("+ New Item").click(); await sleep(600);
  await field.locator("textarea.pd-title").fill(T); await field.locator("textarea.pd-title").press("Tab");
  await field.getByRole("button", { name: "In Progress", exact: true }).click();
  await field.locator("textarea.pd-desc").fill("Gap at the left jamb. Use white silicone."); await field.locator("textarea.pd-desc").press("Tab");
  await field.getByRole("button", { name: "High", exact: true }).click();
  await field.locator('input[placeholder^="Add a comment"]').fill("Started on this, need more caulk."); await field.getByRole("button", { name: "Send" }).click();
  await sleep(1500);
  // photo, through the panel's own file picker
  const fileInputs = field.locator('input[type=file]'); const nIn = await fileInputs.count();
  let photoOk = false;
  if (nIn) { await fileInputs.first().setInputFiles(require("path").join(__dirname, "photo.png")).catch(() => {}); await sleep(4000); photoOk = true; }
  await field.screenshot({ path: SH + "ui-field-item.png" });
  check("Field: New Item → title, In Progress, High, notes, comment", !field.errs.length, field.errs.join(" | "));
  // office sees it, in the right column
  let t = Date.now(), seen = false; while (Date.now() - t < 25000) { if (await office.getByText(T).count()) { seen = true; break; } await sleep(500); }
  check("Office sees the new item appear by itself", seen, ((Date.now() - t) / 1000).toFixed(1) + "s");
  await sleep(11000);
  const col = await office.evaluate((T) => { const el = [...document.querySelectorAll("*")].find((e) => e.childElementCount === 0 && e.textContent.trim() === T); let c = el; while (c && !/In Progress|To Do|Done/.test((c.querySelector && c.firstElementChild && c.firstElementChild.textContent) || "")) c = c.parentElement; return c ? c.firstElementChild.textContent.trim().slice(0, 20) : "?"; }, T);
  check("…in the In Progress column", /In Progress/.test(col), col);
  await office.getByText(T).first().click(); await sleep(800);
  const panel = (await office.locator("body").innerText()) + " " + (await office.locator("#pdrawer textarea.pd-desc").inputValue().catch(() => ""));
  check("Office opens it: sees notes and the field comment", /white silicone/.test(panel) && /need more caulk/.test(panel));
  // the photo shows through /_blob or, since 2026-12-17, the storage link the page asks for in one batch (/api/hub/links)
  await office.waitForFunction(() => [...document.querySelectorAll('img[src*="/_blob/"], img[src*="/storage/v1/object/sign/hub-files/"]')].some((i) => i.complete && i.naturalWidth > 0), null, { timeout: 10000 }).catch(() => {});
  const shown = await office.evaluate(() => [...document.querySelectorAll('img[src*="/_blob/"], img[src*="/storage/v1/object/sign/hub-files/"]')].filter((i) => i.complete && i.naturalWidth > 0).length);
  check("Field photo attached (via the panel's file picker)", photoOk && shown > 0, nIn + " file pickers, " + shown + " shown");
  await office.screenshot({ path: SH + "ui-office-opens-item.png" });
  // office marks it done; field sees that
  await office.getByRole("button", { name: "Done", exact: true }).last().click(); await sleep(1000);
  t = Date.now(); let moved = false;
  while (Date.now() - t < 25000) { const s = await field.evaluate(async (T) => { const db = await window.claude.use("db"); const q = await db.collection("projects/103-granite-ridge/punch").get(); const d = q.docs.find((x) => x.data().title === T); return d && d.data().status; }, T); if (s === "done") { moved = true; break; } await sleep(1000); }
  check("Office marks it Done → field's screen updates", moved, ((Date.now() - t) / 1000).toFixed(1) + "s");
  const fTabs = await field.locator('.tab[data-tab="invoices"]:visible, #top-inv:visible').count(), oTabs = await office.locator('.tab[data-tab="invoices"]:visible').count();
  check("Money screens hidden for field, shown for office", fTabs === 0 && oTabs > 0, `field ${fTabs}, office ${oTabs}`);
  // slow job-site connection: every save takes 2 s; the worker keeps tapping and typing meanwhile
  const slow = await login(b, "field2", { width: 390, height: 844 });
  await slow.route("**/api/hub/write", async (r) => { await sleep(2000); await r.continue(); });
  await slow.goto(BASE + "/hub#punch"); await sleep(3000);
  const T2 = "Slow signal test " + Date.now().toString().slice(-5);
  await slow.getByText("+ New Item").click(); await sleep(300);
  await slow.locator("textarea.pd-title").fill(T2); await slow.locator("textarea.pd-title").press("Enter");
  await slow.getByRole("button", { name: "High", exact: true }).click();
  await slow.locator('input[placeholder^="Add a comment"]').fill("Typed right after tapping High"); await slow.getByRole("button", { name: "Send" }).click();
  await slow.getByRole("button", { name: "In Progress", exact: true }).click();
  await slow.locator("textarea.pd-desc").fill("Notes typed while saves were still going out"); await slow.locator("textarea.pd-desc").press("Tab");
  await sleep(1000);
  let got = null; const tS = Date.now();
  while (Date.now() - tS < 30000 && !(got && got.description)) { got = await office.evaluate(async (T) => { const db = await window.claude.use("db"); const q = await db.collection("projects/103-granite-ridge/punch").get(); const d = q.docs.find((x) => x.data().title === T); return d ? d.data() : null; }, T2); if (!(got && got.description)) await sleep(1000); }
  check("Slow connection: title, priority, comment, status and notes all saved", got && got.priority === "high" && got.status === "doing" && (got.comments || []).length === 1 && /still going out/.test(got.description || ""), got ? `pri ${got.priority}, status ${got.status}, comments ${(got.comments || []).length}, notes ${!!got.description}` : "not found");
  await slow.screenshot({ path: SH + "ui-slow-phone.png" });
  // field on a phone, invoices tab
  var ph = await login(b, "field", { width: 390, height: 844 });
  await ph.goto(BASE + "/hub#invoices"); await sleep(3000); await ph.screenshot({ path: SH + "ui-field-phone-invoices.png" });
  check("Field typing /hub#invoices lands on Overview instead", !/invoices/.test(await ph.evaluate(() => location.hash)), await ph.evaluate(() => location.hash));
  await ph.goto(BASE + "/hub#punch"); await sleep(3000); await ph.screenshot({ path: SH + "ui-field-phone-punch.png" });
  const ovf = await ph.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  check("Hub punch list on a phone: no sideways scroll", ovf <= 1, ovf + "px");
  check("No page crashes anywhere", ![field, office, ph, slow].some((p) => p.errs.length), [field, office, ph, slow].flatMap((p) => p.errs).slice(0, 3).join(" | "));
  console.log(`\n${res.filter(Boolean).length}/${res.length} passed`); await b.close(); process.exit(res.every(Boolean) ? 0 : 1);
})().catch((e) => { console.error("RUN ERROR", e.message); process.exit(1); });
