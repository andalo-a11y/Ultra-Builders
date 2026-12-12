// Rehearsal: the Assistant page and approvals in the chat (0028; owner 2026-12-09). With the scripted fake model
// (fake-claude.mjs "ADD …") and the real function code (assistant-host.mjs). Checks: the menu item and the old /inbox
// address; past chats on the left; a new punch item drafted by the assistant is edited, approved, shown in "What the
// assistant changed" by day and project, and undone; a reject changes nothing; STRICTLY PER PERSON: another person
// (office) can't list, read, approve or undo the owner's chats or suggestions through the database API, and the owner
// doesn't see the office's; the clock-in reminder settings page saves.
require("./media-guard.cjs");
const { chromium } = require("playwright");
const { execSync } = require("child_process");
const BASE = process.env.REHEARSAL_BASE || "http://localhost:3000", API = process.env.NEXT_PUBLIC_SUPABASE_URL, PUB = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const FN = process.env.NEXT_PUBLIC_ASSISTANT_URL || "http://127.0.0.1:54399";
const DIR = process.env.REHEARSAL_DIR || __dirname, SH = DIR + "/shots/";
const DB = process.env.REHEARSAL_DB || "postgresql://postgres:postgres@127.0.0.1:54322/postgres";
const sql = (q) => execSync(`psql ${DB} -Atc "${q.replace(/"/g, '\\"')}"`).toString().trim();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); const res = [];
const check = (n, ok, d = "") => { res.push(ok); console.log((ok ? "PASS " : "FAIL ") + n + (d ? " — " + d : "")); };
const C1 = sql("select id from companies where name = 'Ultra Builders (rehearsal)'");
const PROJ = sql(`select doc_id from hub_docs where company_id = '${C1}' and parent = 'projects' and data ? 'name' order by doc_id limit 1`);
const PNAME = sql(`select data->>'name' from hub_docs where company_id = '${C1}' and path = 'projects/${PROJ}'`);
const TAG = "Rehearsal " + Date.now().toString(36);

async function login(b, who) {
  const ctx = await b.newContext({ viewport: { width: 1400, height: 950 } });
  const p = await ctx.newPage(); p.errs = [];
  p.on("pageerror", (e) => p.errs.push(e.message)); p.on("console", (m) => m.type() === "error" && p.errs.push(m.text()));
  await p.goto(BASE + "/login"); await p.fill("input[type=email]", who + "@rehearsal.test"); await p.fill('input[autocomplete="current-password"]', "Rehearsal-Pass-2026");
  await Promise.all([p.waitForURL(/home|my-work|hub/), p.click("form button.btn.primary")]);
  if (/\/hub/.test(p.url())) await p.goto(BASE + "/projects");   // staff land in the Project Hub (2026-12-09); start on a website page (one menu, owner 2026-12-11)
  return p;
}
async function token(who) {
  const r = await fetch(`${API}/auth/v1/token?grant_type=password`, { method: "POST", headers: { apikey: PUB, "Content-Type": "application/json" },
    body: JSON.stringify({ email: who + "@rehearsal.test", password: "Rehearsal-Pass-2026" }) });
  return (await r.json()).access_token;
}
async function ask(tok, message) {
  const r = await fetch(FN, { method: "POST", headers: { Authorization: `Bearer ${tok}`, apikey: PUB, "Content-Type": "application/json", Origin: BASE },
    body: JSON.stringify({ company_id: C1, message }) });
  return { status: r.status, body: await r.text() };
}
const rest = (tok, path, init = {}) => fetch(`${API}/rest/v1/${path}`, { ...init, headers: { apikey: PUB, Authorization: `Bearer ${tok}`, "Content-Type": "application/json", ...(init.headers || {}) } });
const rpc = async (tok, fn, args) => { const r = await rest(tok, "rpc/" + fn, { method: "POST", body: JSON.stringify(args) }); return { status: r.status, body: await r.text() }; };
async function askInPanel(p, q) {
  const n = await p.locator(".ai-msg.assistant").count();
  await p.fill(".ai-compose textarea", q); await p.keyboard.press("Enter");
  await p.locator(".ai-msg.assistant").nth(n).waitFor();
  await p.waitForSelector(".ai-send:not(.stop)", { timeout: 30000 });
  return p.locator(".ai-msg.assistant").nth(n).innerText();
}
const punch = (title) => sql(`select count(*) from hub_docs where company_id='${C1}' and parent='projects/${PROJ}/punch' and data->>'title' = '${title.replace(/'/g, "''")}'`);

(async () => {
  sql(`delete from assistant_chats; delete from assistant_proposals; delete from assistant_usage; delete from assistant_settings;`);
  check("Rehearsal has a project to work on", !!PROJ && !!PNAME, PROJ);
  const b = await chromium.launch();
  const owner = await login(b, "owner");

  // ---- the page ----
  check("Menu shows Assistant, not Suggestions", (await owner.locator('a[href="/assistant"]').count()) > 0 && (await owner.locator('a[href="/inbox"]').count()) === 0);
  await owner.goto(BASE + "/inbox"); await owner.waitForURL(/\/assistant/);
  check("The old /inbox address opens the Assistant page", new URL(owner.url()).pathname === "/assistant");
  check("Page has past chats, the chat and the changes tab", (await owner.locator(".aip-side").count()) === 1 && (await owner.locator(".aip-main .ai-panel.page").count()) === 1
    && (await owner.getByRole("button", { name: "What the assistant changed" }).count()) === 1);

  // ---- draft → edit → approve, in the chat ----
  const a = await askInPanel(owner, `ADD ${PROJ} punch ${TAG} patch hallway`);
  check("Assistant drafts a new punch item as a card", a.includes("Suggested.") && (await owner.locator(".aip-main .ai-card").count()) === 1, a.slice(0, 120));
  check("Nothing created before approval", punch(`${TAG} patch hallway`) === "0");
  const card = owner.locator(".aip-main .ai-card").last();
  await card.getByRole("button", { name: "Edit", exact: true }).click();
  const title = card.locator('input[aria-label="Title"]');
  check("Edit shows the suggested values in boxes", (await title.inputValue()) === `${TAG} patch hallway`);
  await title.fill(`${TAG} patch and paint hallway`);
  await card.getByRole("button", { name: "Save and approve" }).click(); await sleep(1500);
  check("Edited value saved to the Hub (not the original)", punch(`${TAG} patch and paint hallway`) === "1" && punch(`${TAG} patch hallway`) === "0");
  check("Card shows Edited, approved and saved + Undo + Open in Hub", (await card.innerText()).toLowerCase().includes("edited, approved and saved")
    && (await card.getByRole("button", { name: "Undo" }).count()) === 1 && (await card.getByRole("button", { name: "Open in Hub" }).count()) === 1, (await card.innerText()).slice(0, 160));
  check("History names the person (approved assistant suggestion)", sql(`select actor_name || '|' || source from hub_changes where company_id='${C1}' and path like 'projects/${PROJ}/punch/%' order by seq desc limit 1`) === "Olivia Owner (approved assistant suggestion)|assistant");
  await owner.screenshot({ path: SH + "aip-1-chat.png" });

  // ---- reject ----
  await askInPanel(owner, `ADD ${PROJ} punch ${TAG} rejected item`);
  const card2 = owner.locator(".aip-main .ai-card").last();
  await card2.getByRole("button", { name: "Reject", exact: true }).click(); await sleep(1200);
  check("Reject: card says Rejected and nothing was created", (await card2.innerText()).toLowerCase().includes("rejected") && punch(`${TAG} rejected item`) === "0");

  // ---- the chat is in the list; reopening shows the cards with their status ----
  await owner.reload(); await sleep(800);
  const rows = owner.locator(".aip-side .ai-chat-row");
  check("Chat listed on the left", (await rows.count()) === 1);
  await rows.first().locator(".ai-link").click(); await sleep(1200);
  check("Reopened chat shows both cards and what happened", (await owner.locator(".aip-main .ai-card").count()) === 2
    && (await owner.locator(".aip-main .ai-card").first().innerText()).toLowerCase().includes("edited, approved and saved"));

  // ---- What the assistant changed ----
  await owner.getByRole("button", { name: "What the assistant changed" }).click(); await sleep(1200);
  const ch = await owner.locator(".aip-changes").innerText();
  check("Changes tab: grouped by day and project, with status", ch.includes(PNAME) && ch.includes(`Add punch: ${TAG} patch hallway`) && ch.includes("Done") && ch.includes("Rejected")
    && /(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)/.test(ch), ch.slice(0, 200));
  await owner.screenshot({ path: SH + "aip-2-changes.png" });
  await owner.locator(".aip-proj li", { hasText: "patch hallway" }).getByRole("button", { name: "Undo" }).click(); await sleep(1500);
  check("Undo from the changes tab removes the created item", punch(`${TAG} patch and paint hallway`) === "0"
    && (await owner.locator(".aip-proj li", { hasText: "patch hallway" }).innerText()).includes("Undone"));
  check("Undo recorded in the history", sql(`select actor_name from hub_changes where company_id='${C1}' and path like 'projects/${PROJ}/punch/%' order by seq desc limit 1`) === "Olivia Owner (undid assistant change)");

  // ---- strictly per person (API, skipping the website) ----
  const tOwner = await token("owner"), tOffice = await token("office"), tField = await token("field");
  const off = await ask(tOffice, `ADD ${PROJ} punch ${TAG} office item`);
  check("Office makes a suggestion of their own", off.status === 200 && off.body.includes("Suggested."), off.body.slice(-200));
  const ownerIds = sql(`select string_agg(id::text, ',') from assistant_proposals where created_by = (select id from auth.users where email='owner@rehearsal.test')`).split(",");
  const offId = sql(`select id from assistant_proposals where created_by = (select id from auth.users where email='office@rehearsal.test') limit 1`);
  const oChat = sql(`select id from assistant_chats where user_id = (select id from auth.users where email='owner@rehearsal.test') limit 1`);
  for (const [who, tok] of [["Office", tOffice], ["Field", tField]]) {
    const props = await (await rest(tok, `assistant_proposals?select=id&id=in.(${ownerIds.join(",")})`)).json();
    const chats = await (await rest(tok, `assistant_chats?select=id&id=eq.${oChat}`)).json();
    const msgs = await (await rest(tok, `assistant_messages?select=id&chat_id=eq.${oChat}`)).json();
    check(`${who} can't list or read the owner's suggestions, chats or messages`, props.length === 0 && chats.length === 0 && msgs.length === 0, JSON.stringify([props, chats, msgs]).slice(0, 120));
  }
  // a fresh pending suggestion of the owner's, then the office tries to approve / reject / undo it
  await owner.locator(".aip-head .seg button", { hasText: "Chat" }).click();
  await askInPanel(owner, `ADD ${PROJ} punch ${TAG} owner pending`);
  const pend = sql(`select id from assistant_proposals where summary like '%owner pending' limit 1`);
  const applied = sql(`select id from assistant_proposals where summary like '%rejected item' limit 1`);
  const d1 = await rpc(tOffice, "assistant_decide", { p_id: pend, p_approve: true });
  const d2 = await rpc(tOffice, "assistant_decide", { p_id: pend, p_approve: false });
  const d3 = await rpc(tOffice, "assistant_decide", { p_id: pend, p_approve: true, p_data: { title: "hijacked" } });
  check("Office can't approve, reject or edit the owner's suggestion", [d1, d2, d3].every((d) => d.status >= 400 && /Not allowed/.test(d.body))
    && sql(`select status from assistant_proposals where id='${pend}'`) === "pending" && punch("hijacked") === "0", d1.body.slice(0, 120));
  // the owner approves it, then the office tries to undo it
  const ok = await rpc(tOwner, "assistant_decide", { p_id: pend, p_approve: true });
  const u = await rpc(tOffice, "assistant_undo", { p_id: pend });
  check("Office can't undo the owner's change", ok.body.includes("applied") && u.status >= 400 && sql(`select status from assistant_proposals where id='${pend}'`) === "applied", u.body.slice(0, 120));
  const anon = await fetch(`${API}/rest/v1/assistant_proposals?select=id`, { headers: { apikey: PUB } });
  const anonBody = await anon.json();
  check("Signed out: refused, no suggestions", anon.status >= 400 || (Array.isArray(anonBody) && anonBody.length === 0), anon.status + " " + JSON.stringify(anonBody).slice(0, 100));
  const mine = await (await rest(tOwner, `assistant_proposals?select=id&id=eq.${offId}`)).json();
  const ownerDecides = await rpc(tOwner, "assistant_decide", { p_id: offId, p_approve: true });
  check("The owner can't see or decide the office's suggestion either", mine.length === 0 && ownerDecides.status >= 400 && sql(`select status from assistant_proposals where id='${offId}'`) === "pending");
  await owner.reload(); await sleep(400);
  await owner.getByRole("button", { name: "What the assistant changed" }).click(); await sleep(1200);
  check("Owner's changes tab doesn't list the office's suggestion", !(await owner.locator(".aip-changes").innerText()).includes("office item"));
  const field = await login(b, "field");
  // the redirect arrives in the streamed page ((app)/loading.tsx) and is applied after hydration: wait for it, not a
  // fixed 500 ms (failed on a busy machine, stress test 2026-12-09)
  await field.goto(BASE + "/assistant");
  await field.waitForURL((u) => u.pathname !== "/assistant", { timeout: 15000 }).catch(() => {});
  check("People without the assistant are sent away from the page", new URL(field.url()).pathname !== "/assistant", field.url());

  // ---- clock-in reminder settings (0028) ----
  await owner.goto(BASE + "/time"); await sleep(500);
  await owner.getByRole("link", { name: "Reminders" }).click(); await owner.waitForURL(/\/time\/reminders/);
  await owner.fill('input[type="time"]', "07:30");
  await owner.getByRole("button", { name: "Sat", exact: true }).click();
  await owner.getByRole("button", { name: "Save" }).click(); await sleep(1200);
  check("Owner saves the clock-in reminder time and work days", sql(`select clock_in_on || ' ' || clock_in_at || ' ' || work_days::text from time_reminder_settings where company_id='${C1}'`) === "true 07:30:00 {1,2,3,4,5,6}");
  const fr = await rpc(tField, "time_reminders_set", { p_company: C1, p_on: false, p_at: "09:00", p_days: [1] });
  check("Field can't change it", fr.status >= 400 && sql(`select clock_in_at from time_reminder_settings where company_id='${C1}'`) === "07:30:00");
  sql(`delete from time_reminder_settings where company_id='${C1}'`);

  check("No page errors", !owner.errs.length && !field.errs.length, [...owner.errs, ...field.errs].join(" | ").slice(0, 300));
  await b.close();
  const n = res.filter(Boolean).length;
  console.log(n === res.length ? `ALL ${n} ASSISTANT PAGE CHECKS PASSED` : `${res.length - n} of ${res.length} FAILED`);
  process.exit(n === res.length ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
