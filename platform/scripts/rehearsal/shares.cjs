// Rehearsal, part 8: views shared with clients and subs (0014 view_shares, DATA-MAP §8l).
// Guests read items only through guest_items(): only the fields shared with them, never our crew's names.
// Office publishes a view; the client sees only it; the sub never sees it; unpublishing restores the default.
require("./media-guard.cjs");   // broken pictures / file links fail the suite
const { chromium } = require("playwright");
const { execSync } = require("child_process");
const BASE = process.env.REHEARSAL_BASE || "http://localhost:3000", DIR = process.env.REHEARSAL_DIR || __dirname, SH = DIR + "/shots/";
const DB = (process.env.REHEARSAL_DB || "postgresql://postgres:postgres@127.0.0.1:54322/postgres"), API = (process.env.NEXT_PUBLIC_SUPABASE_URL || "http://127.0.0.1:54321");
const ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY, SECRET = process.env.REHEARSAL_SECRET;
const sql = (q) => execSync(`psql ${DB} -Atc "${q.replace(/"/g, '\\"')}"`).toString().trim();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); const res = [];
const check = (n, ok, d = "") => { res.push(ok); console.log((ok ? "PASS " : "FAIL ") + n + (d ? " — " + d : "")); };
const PASS = "Rehearsal-Pass-2026";

async function newPage(b, opts = {}) {
  const ctx = await b.newContext({ viewport: { width: 1300, height: 900 }, ...opts });
  const p = require("./steady.cjs")(await ctx.newPage()); p.errs = [];
  p.on("pageerror", (e) => p.errs.push(e.message));
  return p;
}
async function login(b, who, opts) {
  const p = await newPage(b, opts);
  await p.goto(BASE + "/login"); await p.fill("input[type=email]", who + "@rehearsal.test"); await p.fill('input[autocomplete="current-password"]', PASS);
  await Promise.all([p.waitForURL(/home|my-work|hub|projects/), p.click("form button.btn.primary")]);
  return p;
}
// the person's own API session (what anyone could do from their browser's developer tools)
async function token(who) {
  const r = await fetch(`${API}/auth/v1/token?grant_type=password`, { method: "POST", headers: { apikey: ANON, "content-type": "application/json" },
    body: JSON.stringify({ email: who + "@rehearsal.test", password: PASS }) });
  return (await r.json()).access_token;
}
const rest = async (tok, path, body) => {
  const r = await fetch(`${API}/rest/v1/${path}`, { method: body ? "POST" : "GET", headers: { apikey: ANON, authorization: `Bearer ${tok}`, "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, json: await r.json().catch(() => null) };
};

(async () => {
  const P = "33333333-3333-3333-3333-333333333333" /* setup.sh's website project, by id: matching it to a Hub project renames it */, C = sql(`select company_id from projects where id = '${P}'`);
  const owner = sql(`select id from auth.users where email='owner@rehearsal.test'`), fieldId = sql(`select id from auth.users where email='field@rehearsal.test'`);
  let client = sql(`select coalesce((select id::text from auth.users where email='client@rehearsal.test'), '')`);
  if (!client) {
    const r = await fetch(`${API}/auth/v1/admin/users`, { method: "POST", headers: { apikey: SECRET, authorization: `Bearer ${SECRET}`, "content-type": "application/json" },
      body: JSON.stringify({ email: "client@rehearsal.test", password: PASS, email_confirm: true, user_metadata: { full_name: "Carla Client" } }) });
    client = (await r.json()).id;
    sql(`insert into profiles(id, full_name, email) values ('${client}', 'Carla Client', 'client@rehearsal.test') on conflict (id) do update set full_name = excluded.full_name`);
  }
  sql(`insert into project_guests(project_id, user_id, company_id, role, invited_by) values ('${P}', '${client}', '${C}', 'client', '${owner}') on conflict do nothing`);
  sql(`delete from view_shares where project_id = '${P}'; delete from items where project_id = '${P}' and title like 'Share-%'`);
  sql(`insert into items (project_id, title, location, description, visibility, assigned_org, assignee_ids, position) values
    ('${P}', 'Share-Kitchen tile', 'Kitchen', 'SECRET-DESC grout color', 'client', null, '{${fieldId}}', 9001),
    ('${P}', 'Share-Bath fan', 'Bath', 'Fan notes', 'everyone', 'Sam''s Electric', '{${fieldId}}', 9002),
    ('${P}', 'Share-Internal margin', 'Office', 'internal only', 'internal', null, '{}', 9003)`);
  const coName = sql(`select name from companies where id = '${C}'`);
  const b = await chromium.launch();
  const URL = `${BASE}/projects/${P}`;

  // ===== default: nothing published =====
  const cl = await login(b, "client");
  await cl.goto(URL); await sleep(900);
  await cl.getByRole("button", { name: "List" }).click().catch(() => {}); await sleep(300);
  let t = await cl.locator(".page").innerText();
  check("Client sees the items shared with clients", t.includes("Share-Kitchen tile") && t.includes("Share-Bath fan"));
  check("Client never sees Internal items", !t.includes("Share-Internal margin"));
  await cl.getByText("Share-Kitchen tile").first().click(); await sleep(800);
  const drawer = await cl.locator(".drawer").innerText();
  const notesVal = await cl.locator(".drawer textarea.input").first().inputValue().catch(() => "");
  // read-only notes are shown as text (NoteText), not in a box
  check("Client drawer: notes shown by default (owner decision)", notesVal.includes("SECRET-DESC") || drawer.includes("SECRET-DESC"), notesVal);
  check("Client drawer: our crew shows as the company, never names", drawer.includes("Handled by") && drawer.includes(coName) && !drawer.includes("Fiona"), drawer.slice(0, 200));
  check("Client drawer: no priority or sub company", !drawer.includes("Priority") && !drawer.includes("Subcontractor"));
  await cl.screenshot({ path: SH + "shares-1-client-default.png" });

  const ct = await token("client");
  const direct = await rest(ct, `items?select=*&project_id=eq.${P}`);
  check("Client's own session can't read the items table", direct.status === 200 && Array.isArray(direct.json) && direct.json.length === 0, JSON.stringify(direct.json).slice(0, 120));
  const gi = await rest(ct, "rpc/guest_items", { p_project: P, p_page: "items" });
  const keys = new Set((gi.json?.items ?? []).flatMap((x) => Object.keys(x)));
  check("guest_items never returns crew, ball in court, creator, source or position",
    gi.status === 200 && !["assignee_ids", "ball_in_court", "created_by", "source_url", "position", "assigned_org", "visibility"].some((k) => keys.has(k)), [...keys].join(","));
  const vsRead = await rest(ct, `view_shares?select=*`);
  check("Client can't read published view settings directly", Array.isArray(vsRead.json) && vsRead.json.length === 0);

  const sub = await login(b, "sub");
  await sub.goto(URL); await sleep(900);
  t = await sub.locator(".page").innerText();
  check("Sub sees only its own company's shared item", t.includes("Share-Bath fan") && !t.includes("Share-Kitchen tile") && !t.includes("Share-Internal margin"));
  await sub.getByText("Share-Bath fan").first().click(); await sleep(800);
  check("Sub drawer: no notes by default (clients only)", !(await sub.locator(".drawer .sec-h").allInnerTexts()).some((x) => /^notes$/i.test(x.trim())));

  // ===== office publishes "Kitchen only" for clients, without notes =====
  const office = await login(b, "office");
  await office.goto(`${URL}/client-view`); await sleep(900);
  await office.getByRole("button", { name: "＋ Share a view" }).click(); await sleep(300);
  const form = office.locator("form[aria-label='Share a view']");
  await form.getByLabel("Name").fill("Kitchen only");
  await form.getByRole("checkbox", { name: "Notes (description)" }).uncheck();
  await form.getByRole("button", { name: "＋ Add a condition" }).click();
  await form.getByLabel("Value").fill("Kitchen");
  await form.getByRole("button", { name: "Publish" }).click(); await sleep(1800);
  const row = sql(`select audience || '|' || array_to_string(fields, ',') || '|' || filters::text from view_shares where project_id='${P}' and name='Kitchen only'`);
  check("Office publishes a clients view", row.startsWith("clients|") && !row.includes("description") && row.includes("Kitchen"), row);
  const prev = await office.locator(".page").innerText();
  check("Preview shows exactly the client's rows", prev.includes("Share-Kitchen tile") && !prev.includes("Share-Bath fan") && prev.includes("This is exactly what"), prev.slice(0, 1500).replace(/\n/g, " / "));
  await office.screenshot({ path: SH + "shares-2-office.png", fullPage: true });

  await cl.goto(URL); await sleep(900);
  t = await cl.locator(".page").innerText();
  check("Client now sees the published view only", t.includes("Kitchen only") && t.includes("Share-Kitchen tile") && !t.includes("Share-Bath fan"));
  await cl.getByText("Share-Kitchen tile").first().click(); await sleep(800);
  check("Published view hides the notes", !(await cl.locator(".drawer .sec-h").allInnerTexts()).some((x) => /^notes$/i.test(x.trim())));
  const viaApi = await rest(ct, "rpc/guest_items", { p_project: P, p_page: "items", p_share: null });
  check("Client can't get the hidden notes from the API either", !JSON.stringify(viaApi.json).includes("SECRET-DESC"));
  const fake = await rest(ct, "rpc/guest_items", { p_project: P, p_page: "items", p_share: "00000000-0000-0000-0000-000000000000" });
  check("Client can't open a view that isn't theirs", fake.status >= 400, "status " + fake.status);
  await cl.screenshot({ path: SH + "shares-3-client-view.png" });

  await sub.goto(URL); await sleep(900);
  t = await sub.locator(".page").innerText();
  check("Sub doesn't get the clients view", !t.includes("Kitchen only") && t.includes("Share-Bath fan"));

  const field = await login(b, "field");
  await field.goto(URL); await sleep(900);
  t = await field.locator(".page").innerText();
  check("Field crew (staff) still sees everything on the project", t.includes("Share-Internal margin") && t.includes("Share-Kitchen tile"));
  const fr = await field.goto(`${URL}/client-view`); await sleep(500);
  const ft = await field.locator("body").innerText();
  check("Field crew can't open the publishing page", fr.status() === 404 || (!ft.includes("Published views") && !ft.includes("Share a view")), "status " + fr.status());

  // ===== unpublish =====
  await office.goto(`${URL}/client-view`); await sleep(800);
  office.once("dialog", (d) => d.accept());
  await office.locator(".gn-item", { hasText: "Kitchen only" }).getByRole("button", { name: "Unpublish" }).click(); await sleep(1500);
  check("Office unpublishes", sql(`select count(*) from view_shares where project_id='${P}'`) === "0");
  await cl.goto(URL); await sleep(900);
  t = await cl.locator(".page").innerText();
  check("Client is back on the default right away", t.includes("Share-Bath fan") && !t.includes("Kitchen only"));

  // ===== projects list and phone =====
  await cl.goto(`${BASE}/projects`); await sleep(800);
  check("Client's project list still loads", (await cl.locator(".page").innerText()).includes(sql(`select name from projects where id = '${P}'`)));
  const phone = await login(b, "client", { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await phone.goto(URL); await sleep(900);
  const wide = await phone.evaluate(() => document.documentElement.scrollWidth);
  check("Phone: client project page fits the screen", wide <= 392, "scrollWidth " + wide);

  const all = [cl, sub, office, field, phone];
  check("No page errors", !all.some((x) => x.errs.length), all.flatMap((x) => x.errs).join(" | ").slice(0, 300));
  sql(`delete from view_shares where project_id = '${P}'; delete from items where project_id = '${P}' and title like 'Share-%'`);
  await b.close();
  const n = res.filter(Boolean).length;
  console.log(n === res.length ? `ALL ${n} SHARE CHECKS PASSED` : `${res.length - n} of ${res.length} FAILED`);
  process.exit(n === res.length ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
