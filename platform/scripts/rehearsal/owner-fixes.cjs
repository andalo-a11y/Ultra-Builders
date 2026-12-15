// Rehearsal, part 9: owner's review of 2026-12-06.
// Switches on My settings aren't squashed; Sign out reads on the photo; the company can be renamed from My settings
// (Save button) and the Project Hub shows each company's own name; Add a Project asks for the address / lot and the
// type of construction, and stores the type on the project.
require("./media-guard.cjs");   // broken pictures / file links fail the suite
const { chromium } = require("playwright");
const { execSync } = require("child_process");
const BASE = process.env.REHEARSAL_BASE || "http://localhost:3000", DIR = process.env.REHEARSAL_DIR || __dirname, SH = DIR + "/shots/";
const DB = (process.env.REHEARSAL_DB || "postgresql://postgres:postgres@127.0.0.1:54322/postgres");
const sql = (q) => execSync(`psql ${DB} -Atc "${q.replace(/"/g, '\\"')}"`).toString().trim();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); const res = [];
const check = (n, ok, d = "") => { res.push(ok); console.log((ok ? "PASS " : "FAIL ") + n + (d ? " — " + d : "")); };

async function login(b, who) {
  const p = await (await b.newContext({ viewport: { width: 1300, height: 900 } })).newPage(); p.errs = [];
  p.on("pageerror", (e) => p.errs.push(e.message));
  await p.goto(BASE + "/login"); await p.fill("input[type=email]", who + "@rehearsal.test"); await p.fill('input[autocomplete="current-password"]', "Rehearsal-Pass-2026");
  await Promise.all([p.waitForURL(/home|my-work|hub|projects/), p.click("form button.btn.primary")]);
  return p;
}

(async () => {
  const C = "11111111-1111-1111-1111-111111111111", orig = "Ultra Builders (rehearsal)";   // the rehearsal company (setup.sh)
  sql(`update companies set name = '${orig}' where id='${C}'`);                              // in case an earlier run stopped midway
  sql(`delete from hub_docs where company_id='${C}' and path like 'projects/9-fix-lane%'`);
  const b = await chromium.launch();
  const p = await login(b, "owner");

  // ---- My settings: switches and Sign out ----
  await p.goto(BASE + "/settings/me"); await sleep(800);
  const sw = await p.locator(".ck .ub-switch").first().boundingBox();
  check("Switches keep their full size (text not covered)", !!sw && Math.round(sw.width) === 40 && Math.round(sw.height) === 24, JSON.stringify(sw));
  const label = await p.locator(".ck", { has: p.locator(".ub-switch") }).first().evaluate((el) => {
    const s = el.querySelector(".ub-switch").getBoundingClientRect(), t = el.querySelector("span").getBoundingClientRect(); return t.left - s.right;
  });
  check("Switch label starts after the switch", label >= 4, "gap " + label);
  const so = await p.locator(".page").getByRole("button", { name: "Sign out" }).evaluate((e) => getComputedStyle(e).backgroundColor);
  check("Sign out has a dark background on the photo", /rgba\(14, 14, 16, 0\.(8|9)/.test(so), so);
  await p.screenshot({ path: SH + "fixes-1-settings.png", fullPage: true });

  // ---- My Settings from the menu (was: the circle in the side menu with My settings / Sign out) ----
  // One menu (owner 2026-12-11): the website's account circle is gone. My Settings sits in the menu's Tools › More Tools
  // (as in the Hub) and Sign out is on My Settings itself (checked above). Same behaviour in its new place: the menu
  // carries no Sign out, More Tools unfolds to show My Settings, Escape folds it away again, and My Settings opens.
  await p.goto(BASE + "/projects"); await sleep(1000);
  if (!(await p.evaluate(() => document.documentElement.classList.contains("ub-big")))) { await p.locator(".ubm-grow").click(); await sleep(400); }
  check("Menu has no Sign out; My Settings stays folded under More Tools until it is pressed",
    !(await p.locator("#ubm").getByText("Sign out", { exact: false }).count()) && (await p.locator(".gs-me, .gs-memenu").count()) === 0 && !(await p.locator("#ubm-t-me").isVisible()));
  await p.locator(".ubm-moretools").click(); await sleep(300);
  const items = (await p.locator("#ubm-mt .ubm-a:visible .ubm-l").allInnerTexts()).map((x) => x.trim());
  check("More Tools offers My Settings", items.includes("My Settings") && (await p.locator(".ubm-moretools").getAttribute("aria-expanded")) === "true", items.join("|"));
  await p.keyboard.press("Escape"); await sleep(200);
  check("Escape folds More Tools away", !(await p.locator("#ubm-t-me").isVisible()) && (await p.locator(".ubm-moretools").getAttribute("aria-expanded")) === "false");
  await p.locator(".ubm-moretools").click(); await sleep(300);
  await Promise.all([p.waitForURL(/settings\/me/), p.locator("#ubm-t-me").click()]);

  // ---- rename the company from My settings ----
  await p.getByRole("link", { name: "Rename company" }).click(); await p.waitForURL(/settings\/company/); await sleep(600);
  const box = p.getByLabel("Company name");
  const save = p.getByRole("button", { name: "Save", exact: true });
  check("Company page: Save stays off until the name changes", await save.isDisabled());
  await box.fill("Fixlane Homes"); await save.click(); await sleep(1500);
  check("Company renamed", sql(`select name from companies where id='${C}'`) === "Fixlane Homes");

  // ---- the Hub uses the company's own name ----
  const hub = await p.request.get(BASE + "/hub");
  const html = await hub.text();
  check("Hub page title and badge use the company's name", html.includes("<title>Fixlane Homes Projects") && /title="Fixlane Homes · My [Ss]ettings" aria-label="My [Ss]ettings">FH</.test(html) /* title case since 83e713d */ && !html.includes("Ultra Builders · All Projects"), hub.status());
  await p.goto(BASE + "/hub"); await sleep(2500);
  const sel = p.locator("#proj-sel");
  const companyVal = await sel.locator("option", { hasText: "All Projects" }).getAttribute("value");
  await p.evaluate((v) => { const s = document.getElementById("proj-sel"); s.value = v; s.dispatchEvent(new Event("change", { bubbles: true })); }, companyVal); await sleep(1200);
  const head = await p.locator("#tb-name").innerText();
  check("Hub company view header shows the company's name", head.includes("Fixlane Homes") && !head.includes("Ultra Builders"), head);

  check("Hub menu says Schedule (Title Case, one menu)", (await p.locator('[data-tab="schedule"]').first().innerText()).trim().startsWith("Schedule"));

  // ---- Invoices: "Pay online (n)" shows only bills with a pay link, each with its Pay Online button ----
  const PID = "103-granite-ridge", INV = `projects/${PID}/invoices/zz_payonline_test`;
  sql(`insert into hub_docs (company_id, path, parent, doc_id, data, money) values ('${C}', '${INV}', 'projects/${PID}/invoices', 'zz_payonline_test',
    '{"vendor":"Payable Test Supply","invoiceNo":"PT-1","invoiceDate":"2026-12-01","dueDate":"2026-12-31","amount":125,"paidAmount":0,"payOnline":true,"payLink":"https://pay.example.com/inv/PT-1","category":"","description":"pay online test"}'::jsonb, true)
    on conflict (company_id, path) do update set data = excluded.data`);
  await p.goto(BASE + "/hub"); await sleep(2500);
  await p.evaluate((v) => { const s = document.getElementById("proj-sel"); s.value = v; s.dispatchEvent(new Event("change", { bubbles: true })); }, PID); await sleep(1200);
  await p.locator('[data-tab="invoices"]').first().click(); await sleep(1000);
  await p.evaluate(() => { if (window.__ubInvLedger) window.__ubInvLedger(true); }); await sleep(150);   // the old toolbar is under "Full ledger" (src/hub/invoicelist.ts)
  const pb = p.locator("#f-payon");
  await p.waitForFunction(() => /\(\d+\)/.test(document.querySelector("#f-payon-n")?.textContent || ""), null, { timeout: 8000 }).catch(() => {});
  check("Invoices: Pay online button shows with a count", await pb.isVisible() && /Pay online\s*\(\d+\)/.test(await pb.innerText()), await pb.innerText().catch(() => "missing"));
  await pb.click(); await sleep(600);
  const shown = await p.locator("#v-invoices").innerText();
  check("Pay online shows only payable bills, with a Pay button to the vendor's link",
    shown.includes("Payable Test Supply") && await p.locator('#v-invoices a.paychip[href="https://pay.example.com/inv/PT-1"]').count() > 0 && (await pb.getAttribute("aria-pressed")) === "true");
  await p.screenshot({ path: SH + "fixes-3-pay-online.png" });
  await pb.click(); await sleep(400);
  check("Pressing it again shows all invoices", (await pb.getAttribute("aria-pressed")) === "false");
  sql(`delete from hub_docs where company_id='${C}' and path='${INV}'`);

  // ---- the simpler invoice form: documents left, essentials right, payment on one line, the rest under More options ----
  sql(`delete from hub_docs where company_id='${C}' and parent='projects/${PID}/invoices' and data->>'vendor' = 'Form Test Supply'`);
  await p.locator("#btn-add-inv").click(); await sleep(500);
  check("Invoice form: documents beside the essentials, labeled", await p.locator(".inv2-docs").isVisible() &&
    (await p.locator(".inv2-docs").innerText()).match(/Invoice copy[\s\S]*Proof of payment[\s\S]*Lien waiver/i) !== null);
  check("Invoice form: extra options start folded, payment details hidden", !(await p.locator("#i-more").getAttribute("open")) && await p.locator("#i-paydetail").isHidden());
  await p.fill("#i-vendor", "Form Test Supply"); await p.fill("#i-no", "FT-77"); await p.fill("#i-amt", "250");
  check("Payment line says Unpaid with the amount", /Unpaid · \$250\.00/.test(await p.locator("#i-paysum").innerText()), await p.locator("#i-paysum").innerText());
  await p.locator("#i-more summary").click(); await p.fill("#i-paylink", "https://pay.example.com/ft-77"); await sleep(200);
  check("More options shows what's set while folded", (await p.locator("#i-moresum").innerText()).includes("Pay link"));
  await p.locator("#i-payfull").click(); await sleep(200);
  check("Paid in full today fills the payment", (await p.locator("#i-paid").inputValue()) === "250" && /Paid \$250\.00/.test(await p.locator("#i-paysum").innerText()));
  await p.locator("#i-save").click(); await sleep(2000);
  const saved = sql(`select (data->>'payOnline') || '|' || (data->>'payLink') || '|' || (data->>'paidAmount') || '|' || (data->>'amount') from hub_docs where company_id='${C}' and parent='projects/${PID}/invoices' and data->>'vendor' = 'Form Test Supply'`);
  check("Saved: pay link turns on Pay online by itself; payment and amount stored", saved === "true|https://pay.example.com/ft-77|250|250", saved);
  sql(`delete from hub_docs where company_id='${C}' and parent='projects/${PID}/invoices' and data->>'vendor' = 'Form Test Supply'`);
  // ---- labels capitalized; boxes in the same row line up on a phone (owner 2026-12-06) ----
  await p.setViewportSize({ width: 390, height: 844 });
  await p.locator("#btn-add-inv").click(); await sleep(500); await p.locator("#i-payopen").click(); await sleep(300);
  const lab = (id) => p.locator(`label:has(#${id}) > span`).first().innerText();
  const labs = [await lab("i-date"), await lab("i-pdate"), await lab("i-ref"), await lab("i-source")];
  check("Field labels have every word capitalized", labs.join("|").startsWith("Invoice Date") && labs.includes("Date Paid") && labs.includes("Check # / Confirmation") && labs.includes("Paid From"), labs.join(" | "));
  const tops = await p.evaluate(() => ["#i-method", "#i-ref", "#i-paid", "#i-pdate"].map((s) => Math.round(document.querySelector(s).getBoundingClientRect().top)));
  check("Phone: boxes in the same row start at the same height (Method / Check #, Amount paid / Date paid)", tops[0] === tops[1] && tops[2] === tops[3], tops.join(","));
  await p.screenshot({ path: SH + "fixes-4-phone-form.png" });
  await p.locator("#i-cancel").click(); await sleep(300);
  await p.setViewportSize({ width: 1300, height: 900 });

  // ---- Add a Project: address / lot + type of construction ----
  await p.locator("#ubp-btn").click(); await sleep(200);   // the project picker's "+ Add a project"
  await p.locator(".ubp-add").click(); await sleep(600);
  const modal = p.locator(".modal, [role=dialog]").filter({ hasText: "Add a Project" }).first();
  const mtext = await modal.innerText();
  check("Add a Project asks for Project address / lot and Type of construction", /Project address \/ lot/i.test(mtext) && /Type of construction/i.test(mtext) && !/Project name/i.test(mtext), mtext.replace(/\n/g, " / ").slice(0, 160));
  const opts = await p.locator("#np-type option").allInnerTexts();
  check("Type list includes residential, commercial, bathroom and deck work", ["Residential remodel", "Commercial new build", "Commercial remodel / tenant finish", "Bathroom remodel", "Deck / porch"].every((x) => opts.includes(x)), opts.join(", "));
  await p.screenshot({ path: SH + "fixes-2-add-project.png" });
  await p.locator("#np-save").click(); await sleep(400);
  check("Address / lot is required", (await p.locator("#np-err").innerText()).includes("address or lot"));
  await p.fill("#np-name", "9 Fix Lane"); await p.selectOption("#np-type", "Bathroom remodel");
  await p.locator("#np-save").click(); await sleep(2500);
  const rec = sql(`select (data->>'name') || '|' || (data->>'address') || '|' || coalesce(data->>'type','') from hub_docs where company_id='${C}' and path like 'projects/9-fix-lane%' and parent='projects'`);
  check("New project saved with address and type", rec === "9 Fix Lane|9 Fix Lane|Bathroom remodel", rec);

  check("No page errors", !p.errs.length, p.errs.join(" | ").slice(0, 300));
  sql(`update companies set name = '${orig.replace(/'/g, "''")}' where id='${C}'`);
  sql(`delete from hub_docs where company_id='${C}' and path like 'projects/9-fix-lane%'`);
  await b.close();
  const n = res.filter(Boolean).length;
  console.log(n === res.length ? `ALL ${n} FIX CHECKS PASSED` : `${res.length - n} of ${res.length} FAILED`);
  process.exit(n === res.length ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
