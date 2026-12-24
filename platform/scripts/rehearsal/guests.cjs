// Rehearsal, part 7: clients and subs (owner decisions 2026-12-06).
// Sign-in by emailed code (read from the local test inbox, nothing leaves this machine), and schedule notes
// (0013 guest_notes): guests add their own, other guests never see them, our staff see and mark them.
require("./media-guard.cjs");   // broken pictures / file links fail the suite
const { chromium } = require("playwright");
const { execSync } = require("child_process");
const BASE = process.env.REHEARSAL_BASE || "http://localhost:3000", DIR = process.env.REHEARSAL_DIR || __dirname, SH = DIR + "/shots/";
const DB = (process.env.REHEARSAL_DB || "postgresql://postgres:postgres@127.0.0.1:54322/postgres"), API = (process.env.NEXT_PUBLIC_SUPABASE_URL || "http://127.0.0.1:54321"), MAIL = (process.env.REHEARSAL_INBOX || "http://127.0.0.1:54324");
const sql = (q) => execSync(`psql ${DB} -Atc "${q.replace(/"/g, '\\"')}"`).toString().trim();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); const res = [];
const check = (n, ok, d = "") => { res.push(ok); console.log((ok ? "PASS " : "FAIL ") + n + (d ? " — " + d : "")); };
const PASS = "Rehearsal-Pass-2026";

// ---- the local test inbox (Mailpit in current Supabase CLI; older ones use Inbucket) ----
async function lastCode(email, after) {
  for (let i = 0; i < 30; i++) {
    try {
      const r = await fetch(`${MAIL}/api/v1/search?query=${encodeURIComponent("to:" + email)}`);
      if (r.ok) {
        const j = await r.json();
        const m = (j.messages || []).find((x) => new Date(x.Created).getTime() >= after);
        if (m) {
          const full = await (await fetch(`${MAIL}/api/v1/message/${m.ID}`)).json();
          const code = (full.Text || full.HTML || "").match(/\b(\d{6})\b/);
          if (code) return { code: code[1], subject: full.Subject, html: full.HTML || "", text: full.Text || "" };
        }
      } else {
        const box = email.split("@")[0];
        const list = await (await fetch(`${MAIL}/api/v1/mailbox/${box}`)).json();
        const m = list.filter((x) => new Date(x.date).getTime() >= after).pop();
        if (m) {
          const full = await (await fetch(`${MAIL}/api/v1/mailbox/${box}/${m.id}`)).json();
          const code = (full.body?.text || full.body?.html || "").match(/\b(\d{6})\b/);
          if (code) return { code: code[1], subject: full.subject, html: full.body?.html || "", text: full.body?.text || "" };
        }
      }
    } catch {}
    await sleep(500);
  }
  return null;
}

async function newPage(b, opts = {}) {
  const ctx = await b.newContext({ viewport: { width: 1300, height: 900 }, ...opts });
  const p = await ctx.newPage(); p.errs = [];
  p.on("pageerror", (e) => p.errs.push(e.message));
  return p;
}
async function loginPassword(b, who) {
  const p = await newPage(b);
  await p.goto(BASE + "/login"); await p.fill("input[type=email]", who + "@rehearsal.test"); await p.fill('input[autocomplete="current-password"]', PASS);
  await Promise.all([p.waitForURL(/home|my-work|hub|projects/), p.click("form button.btn.primary")]);
  return p;
}
async function loginCode(b, who, opts) {
  const p = await newPage(b, opts);
  await p.goto(BASE + "/login");
  await p.getByRole("button", { name: "Email me a sign-in code" }).click();
  await p.fill("input[type=email]", who + "@rehearsal.test");
  const t = Date.now() - 1000;
  await p.getByRole("button", { name: "Email me a code" }).click();
  const mail = await lastCode(`${who}@rehearsal.test`, t);
  if (!mail) throw new Error("no sign-in code email for " + who);
  await p.getByLabel("6-digit code").fill(mail.code);
  await Promise.all([p.waitForURL(/home|my-work|hub|projects/), p.getByRole("button", { name: "Sign in", exact: true }).click()]);
  p.mail = mail;
  return p;
}

(async () => {
  const P = "33333333-3333-3333-3333-333333333333" /* setup.sh's website project, by id: matching it to a Hub project renames it */, C = sql(`select company_id from projects where id = '${P}'`);
  const NOTES = `${BASE}/projects/${P}/notes`;
  // a client on the project (the standard rehearsal has a sub but no client)
  const secret = process.env.REHEARSAL_SECRET;
  let client = sql(`select coalesce((select id::text from auth.users where email='client@rehearsal.test'), '')`);
  if (!client) {
    const r = await fetch(`${API}/auth/v1/admin/users`, { method: "POST", headers: { apikey: secret, authorization: `Bearer ${secret}`, "content-type": "application/json" },
      body: JSON.stringify({ email: "client@rehearsal.test", password: PASS, email_confirm: true, user_metadata: { full_name: "Carla Client" } }) });
    client = (await r.json()).id;
    sql(`insert into profiles(id, full_name, email) values ('${client}', 'Carla Client', 'client@rehearsal.test') on conflict (id) do update set full_name = excluded.full_name`);
  }
  const owner = sql(`select id from auth.users where email='owner@rehearsal.test'`);
  sql(`insert into project_guests(project_id, user_id, company_id, role, invited_by) values ('${P}', '${client}', '${C}', 'client', '${owner}') on conflict do nothing`);
  sql(`delete from guest_notes where project_id = '${P}'`);
  const b = await chromium.launch();

  // ===== sign in by emailed code =====
  const unknown = await newPage(b);
  await unknown.goto(BASE + "/login");
  await unknown.getByRole("button", { name: "Email me a sign-in code" }).click();
  await unknown.fill("input[type=email]", "nobody-here@rehearsal.test");
  await unknown.getByRole("button", { name: "Email me a code" }).click(); await sleep(1500);
  check("Code for an unknown email: no account is made", (await unknown.locator(".notice.bad").innerText().catch(() => "")).includes("no account")
    && sql(`select count(*) from auth.users where email='nobody-here@rehearsal.test'`) === "0");

  const wrong = await newPage(b);
  await wrong.goto(BASE + "/login");
  await wrong.getByRole("button", { name: "Email me a sign-in code" }).click();
  await wrong.fill("input[type=email]", "sub@rehearsal.test");
  const t0 = Date.now() - 1000;
  await wrong.getByRole("button", { name: "Email me a code" }).click();
  const real = await lastCode("sub@rehearsal.test", t0);
  await wrong.getByLabel("6-digit code").fill(real && real.code === "000000" ? "111111" : "000000");
  await wrong.getByRole("button", { name: "Sign in", exact: true }).click(); await sleep(1500);
  check("Wrong code is refused", wrong.url().includes("/login") && (await wrong.locator(".notice.bad").innerText()).includes("wrong or has expired"));
  check("Code email: just the code, no link", !!real && real.subject === "Your sign-in code" && !/href=/i.test(real.html), real ? real.subject : "no email");

  const sub = await loginCode(b, "sub");
  check("Sub signs in with an emailed code", !sub.url().includes("/login"), sub.url());
  const cl = await loginCode(b, "client");
  check("Client signs in with an emailed code", !cl.url().includes("/login"), cl.url());
  // codex R4: the batch photo-link endpoint is staff-only: a guest (client portal) or a sub gets no storage links
  {
    const fid = sql(`select id from hub_files where company_id = '${C}' order by synced_at desc limit 1`) || "0".repeat(32);
    for (const [who, pg] of [["client", cl], ["sub", sub]]) {
      const r = await pg.request.post(BASE + "/api/hub/links", { data: { ids: [fid] }, headers: { origin: new URL(BASE).origin }, maxRedirects: 0 });
      const body = await r.text();
      check(`Photo links (/api/hub/links): a ${who} guest gets no storage link`, r.status() >= 300 && !/storage\/v1\/object\/sign/.test(body), `${r.status()} ${body.slice(0, 80)}`);
    }
  }
  // a code works once
  const reuse = await (await fetch(`${API}/auth/v1/verify`, { method: "POST", headers: { apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY, "content-type": "application/json" },
    body: JSON.stringify({ type: "email", email: "client@rehearsal.test", token: cl.mail.code }) })).status;
  check("A used code can't be used again", reuse >= 400, "status " + reuse);

  // ===== client adds a visit; sub adds an on-site day =====
  await cl.goto(`${BASE}/projects/${P}`); await sleep(600);
  await cl.getByRole("link", { name: "Dates & notes for us" }).click(); await cl.waitForURL(/\/notes$/); await sleep(500);
  await cl.getByRole("button", { name: "I’ll be in town" }).click();
  await cl.getByLabel("Title").fill("In town for the walkthrough");
  await cl.getByLabel("Date", { exact: true }).fill("2026-12-18"); await cl.getByLabel("Until (optional)").fill("2026-12-20");
  await cl.getByLabel("Anything else we should know? (optional)").fill("Staying at the house <b>Fri</b>");
  await cl.getByRole("button", { name: /^Send to / }).click();
  await cl.locator(".page").getByText("In town for the walkthrough").first().waitFor({ timeout: 15000 }).catch(() => {});
  for (let i = 0; i < 20 && (await cl.locator(".page").innerText()).includes("Sending…"); i++) await sleep(500);
  const clText = await cl.locator(".page").innerText();
  check("Client's note is sent and listed", clText.includes("In town for the walkthrough") && clText.includes("Sent") && sql(`select count(*) from guest_notes where project_id='${P}' and kind='visit'`) === "1");
  check("Note text shows as typed (no HTML)", clText.includes("<b>Fri</b>"));
  await cl.screenshot({ path: SH + "guests-1-client-notes.png" });

  await sub.goto(NOTES); await sleep(700);
  await sub.getByRole("button", { name: "We’ll be on site" }).click();
  await sub.getByLabel("Title").fill("Rough-in electrical");
  await sub.getByLabel("Date", { exact: true }).fill("2026-12-15");
  await sub.getByRole("button", { name: /^Send to / }).click();
  // wait for the result, not a fixed time (a busy machine left it at "Sending…", 2026-12-08)
  await sub.locator(".page").getByText("Rough-in electrical").first().waitFor({ timeout: 15000 }).catch(() => {});
  for (let i = 0; i < 20 && (await sub.locator(".page").innerText()).includes("Sending…"); i++) await sleep(500);
  const subText = await sub.locator(".page").innerText();
  check("Sub's note is sent", subText.includes("Rough-in electrical"), subText.slice(0, 600));
  check("Sub never sees the client's travel dates", !subText.includes("In town for the walkthrough"));

  // ===== staff =====
  const office = await loginPassword(b, "office");
  // one menu (owner 2026-12-11): /home opens Today in the Hub; the "From clients and subs" box is one of its Today boxes
  // (src/hub/today.ts). textContent: the box heading is upper-cased by CSS.
  await office.goto(`${BASE}/home`); await office.waitForSelector("#ub-today", { timeout: 15000 }).catch(() => {}); await sleep(800);
  const home = await office.locator("#ub-today").textContent().catch(() => "");
  check("Office Home (Hub Today) shows new notes from clients and subs", /\/hub/.test(office.url()) && home.includes("From clients and subs") && home.includes("In town for the walkthrough") && home.includes("Rough-in electrical"), home.slice(0, 300));
  await office.goto(NOTES); await sleep(700);
  const offText = await office.locator(".page").innerText();
  check("Office sees both notes with who sent them", offText.includes("Carla Client · Client") && offText.includes("Sam's Electric"), offText.slice(0, 300));
  const clientRow = office.locator(".gn-item", { hasText: "In town for the walkthrough" });
  await clientRow.getByRole("button", { name: "Added to schedule" }).click();
  for (let i = 0; i < 30 && sql(`select status from guest_notes where project_id='${P}' and kind='visit'`) !== "scheduled"; i++) await sleep(500);
  await office.locator(".gn-list").first().getByText("In town for the walkthrough").waitFor({ state: "detached", timeout: 10000 }).catch(() => {});
  check("Office marks it added to the schedule", sql(`select status from guest_notes where project_id='${P}' and kind='visit'`) === "scheduled"
    && !(await office.locator(".gn-list").first().innerText()).includes("In town for the walkthrough"));
  await office.screenshot({ path: SH + "guests-2-office-notes.png" });

  await cl.reload(); await sleep(700);
  const clRow = cl.locator(".gn-item", { hasText: "In town for the walkthrough" });
  check("Client sees it's on the schedule and can't change it any more", (await clRow.innerText()).includes("On our schedule") && !(await clRow.getByRole("button", { name: "Change" }).count()));

  const field = await loginPassword(b, "field");     // assigned to the project
  await field.goto(NOTES); await sleep(700);
  check("Assigned field crew sees the notes", (await field.locator(".page").innerText()).includes("Rough-in electrical"));
  const field2 = await loginPassword(b, "field2");   // not assigned
  const r2 = await field2.goto(NOTES); await sleep(500);
  check("Unassigned field crew can't open the notes", r2.status() === 404 || !(await field2.locator("body").innerText()).includes("Rough-in electrical"), "status " + r2.status());
  const outsider = await loginPassword(b, "outsider");
  const r3 = await outsider.goto(NOTES); await sleep(500);
  check("Another company can't open the notes", r3.status() === 404 || !(await outsider.locator("body").innerText()).includes("Rough-in"), "status " + r3.status());

  // ===== the sub changes its note: it goes back to "new" for staff =====
  await office.goto(NOTES); await sleep(500);
  await office.locator(".gn-item", { hasText: "Rough-in electrical" }).getByRole("button", { name: "Mark seen" }).click(); await sleep(1000);
  await sub.reload(); await sleep(600);
  await sub.locator(".gn-item", { hasText: "Rough-in electrical" }).getByRole("button", { name: "Change" }).click(); await sleep(300);
  await sub.locator("form[aria-label='Change note']").getByLabel("Title").fill("Rough-in electrical (moved)");
  await sub.getByRole("button", { name: "Save changes" }).click(); await sleep(1300);
  check("Changed note goes back to new for staff", sql(`select status from guest_notes where project_id='${P}' and title='Rough-in electrical (moved)'`) === "new");

  // ===== phone =====
  const phone = await loginCode(b, "client", { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await phone.goto(NOTES); await sleep(700);
  const wide = await phone.evaluate(() => document.documentElement.scrollWidth);
  check("Phone: notes page fits the screen", wide <= 392, "scrollWidth " + wide);
  await phone.screenshot({ path: SH + "guests-3-phone.png" });

  const all = [unknown, wrong, sub, cl, office, field, field2, outsider, phone];
  check("No page errors", !all.some((x) => x.errs.length), all.flatMap((x) => x.errs).join(" | ").slice(0, 300));
  sql(`delete from guest_notes where project_id = '${P}'`);
  await b.close();
  const n = res.filter(Boolean).length;
  console.log(n === res.length ? `ALL ${n} GUEST CHECKS PASSED` : `${res.length - n} of ${res.length} FAILED`);
  process.exit(n === res.length ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
