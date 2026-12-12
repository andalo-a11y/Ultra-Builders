// Rehearsal, part 4: the assistant (0011) end to end, with the scripted fake model (fake-claude.mjs) and the real
// function code (assistant-host.mjs). Checks: who sees it; answers stream into the panel; it reads only what the
// person may see; bank numbers never reach the model; suggestions wait for approval and are applied with history;
// other companies are refused; the monthly cap stops it; chats are private and can be reopened and deleted.
require("./media-guard.cjs");   // broken pictures / file links fail the suite
const { chromium } = require("playwright");
const { execSync } = require("child_process");
const fs = require("fs");
const BASE = process.env.REHEARSAL_BASE || "http://localhost:3000", API = process.env.NEXT_PUBLIC_SUPABASE_URL, PUB = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const FN = process.env.NEXT_PUBLIC_ASSISTANT_URL || "http://127.0.0.1:54399";
const DIR = process.env.REHEARSAL_DIR || __dirname, SH = DIR + "/shots/", LOG = DIR + "/fake-claude.jsonl";
const DB = process.env.REHEARSAL_DB || "postgresql://postgres:postgres@127.0.0.1:54322/postgres";
const sql = (q) => execSync(`psql ${DB} -Atc "${q.replace(/"/g, '\\"')}"`).toString().trim();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); const res = [];
const check = (n, ok, d = "") => { res.push(ok); console.log((ok ? "PASS " : "FAIL ") + n + (d ? " — " + d : "")); };
const C1 = sql("select id from companies where name = 'Ultra Builders (rehearsal)'");
const INV = sql(`select path from hub_docs where company_id = '${C1}' and path like 'projects/%/invoices/%' and data->>'vendor' = 'Example Lumber' limit 1`);

async function login(b, who, vp = { width: 1300, height: 900 }) {
  const ctx = await b.newContext({ viewport: vp });
  const p = await ctx.newPage(); p.errs = [];
  p.on("pageerror", (e) => p.errs.push(e.message)); p.on("console", (m) => m.type() === "error" && p.errs.push(m.text()));
  await p.goto(BASE + "/login"); await p.fill("input[type=email]", who + "@rehearsal.test"); await p.fill('input[autocomplete="current-password"]', "Rehearsal-Pass-2026");
  await Promise.all([p.waitForURL(/home|my-work|hub/), p.click("form button.btn.primary")]);
  // staff land in the Project Hub since 2026-12-09; start from Home so a following "/hub#<tab>" is a fresh load
  if (/\/hub/.test(p.url())) { await p.goto(BASE + "/projects"); await sleep(300); }
  return p;
}
async function token(who) {
  const r = await fetch(`${API}/auth/v1/token?grant_type=password`, { method: "POST", headers: { apikey: PUB, "Content-Type": "application/json" },
    body: JSON.stringify({ email: who + "@rehearsal.test", password: "Rehearsal-Pass-2026" }) });
  return (await r.json()).access_token;
}
// call the function directly (as a script would, skipping the website) and collect the streamed answer
async function ask(tok, message, company = C1) {
  const r = await fetch(FN, { method: "POST", headers: { Authorization: `Bearer ${tok}`, apikey: PUB, "Content-Type": "application/json", Origin: BASE },
    body: JSON.stringify({ company_id: company, message }) });
  const body = await r.text();
  const text = body.split("\n\n").filter((l) => l.startsWith("data: ")).map((l) => JSON.parse(l.slice(6))).filter((e) => e.type === "text").map((e) => e.delta).join("");
  return { status: r.status, text, body };
}
// p: the panel (one menu, owner 2026-12-11: the top bar's ✦ Ask opens the assistant in its frame on every page)
async function askInPanel(p, q) {
  const n = await p.locator(".ai-msg.assistant").count();
  await p.locator(".ai-compose textarea").fill(q); await p.locator(".ai-compose textarea").press("Enter");
  await p.locator(".ai-msg.assistant").nth(n).waitFor({ timeout: 15000 });
  await p.locator(".ai-send:not(.stop)").waitFor({ timeout: 30000 });   // Send is back = the answer finished
  return p.locator(".ai-msg.assistant").nth(n).innerText();
}
const panelOf = (p) => p.frameLocator("#ub-ai iframe");

(async () => {
  sql(`delete from assistant_chats; delete from assistant_proposals; delete from assistant_usage; delete from assistant_settings;`);
  // a record with bank details in its notes (made up) to prove they never reach the model
  sql(`update hub_docs set data = (data - 'billStatus') || '{"notes":"Remit by wire. Routing 102000021, Account # 99887766554."}'::jsonb where company_id = '${C1}' and path = '${INV}'`);
  try { fs.unlinkSync(LOG); } catch {}
  const b = await chromium.launch();

  // ---- who sees it ----
  const field = await login(b, "field");
  check("Field staff don't see the assistant while it is in testing", (await field.locator(".gask, .ai-fab, #ub-ask, #ub-ai").count()) === 0);
  const owner = await login(b, "owner");
  check("Owner sees the assistant button in the top bar (no floating button)", (await owner.locator("header.topbar #ub-ask").count()) === 1 && (await owner.locator(".ai-fab, .gask").count()) === 0);
  check("Owner has the Assistant page in the menu (no Suggestions inbox)", (await owner.locator('a[href="/assistant"]').count()) > 0 && (await owner.locator('a[href="/inbox"]').count()) === 0);

  // ---- chat in the panel ----
  await owner.click("#ub-ask");
  const P = panelOf(owner); await P.locator(".ai-compose textarea").waitFor({ timeout: 15000 });
  const hello = await askInPanel(P, "hello");
  check("Answer streams into the panel", hello.includes("Hello from the rehearsal model."), hello.slice(0, 80));
  const read = await askInPanel(P, "READ " + INV);
  check("Assistant reads a Hub record the owner may see", read.includes("Example Lumber"), read.slice(0, 120));
  check("Bank numbers are masked in what it read", !read.includes("102000021") && !read.includes("99887766554") && read.includes("0021"));
  const sent = fs.readFileSync(LOG, "utf8");
  check("Bank numbers never reached the model", !sent.includes("102000021") && !sent.includes("99887766554"));
  check("Company instructions and person reach the model (system prompt)", sent.includes("Olivia") || sent.includes("owner"));
  await owner.screenshot({ path: SH + "ai-1-panel.png" });

  // ---- suggestion → card in the chat → approve right there (0028) ----
  const before = sql(`select version from hub_docs where company_id='${C1}' and path='${INV}'`);
  const sug = await askInPanel(P, `SUGGEST ${INV} billStatus=open`);
  const card = P.locator(".ai-card").last();
  await card.locator(".ai-card-b button").first().waitFor({ timeout: 10000 });
  check("Suggestion shown in the chat as a card with Approve / Edit / Reject", sug.includes("Suggested.") && (await card.getByRole("button", { name: "Approve", exact: true }).count()) === 1
    && (await card.getByRole("button", { name: "Edit", exact: true }).count()) === 1 && (await card.getByRole("button", { name: "Reject", exact: true }).count()) === 1, sug.slice(0, 160));
  check("Card says nothing changed yet and shows the field", (await card.innerText()).toLowerCase().includes("nothing has changed yet") && (await card.innerText()).includes("Bill status"));
  check("Nothing changed in the Hub yet", sql(`select version from hub_docs where company_id='${C1}' and path='${INV}'`) === before && sql(`select coalesce(data->>'billStatus','') from hub_docs where company_id='${C1}' and path='${INV}'`) !== "open");
  check("Suggestion stored as pending (money)", sql(`select status || ',' || money from assistant_proposals`) === "pending,true");
  await owner.screenshot({ path: SH + "ai-2-card.png" });
  await card.getByRole("button", { name: "Approve", exact: true }).click(); await sleep(2000);
  check("Card shows the result in the chat", (await card.innerText()).toLowerCase().includes("approved and saved") && (await card.getByRole("button", { name: "Undo" }).count()) === 1, (await card.innerText()).slice(0, 120));
  check("Approved → applied to the Hub", sql(`select data->>'billStatus' from hub_docs where company_id='${C1}' and path='${INV}'`) === "open" && sql(`select status from assistant_proposals`) === "applied");
  check("History names who approved, source assistant", sql(`select actor_name || '|' || source from hub_changes where company_id='${C1}' and path='${INV}' order by seq desc limit 1`).includes("(approved assistant suggestion)|assistant"));
  check("Notes were kept (merge, not overwrite)", sql(`select data->>'notes' from hub_docs where company_id='${C1}' and path='${INV}'`).includes("Remit by wire"));

  // a suggestion made on an old version becomes stale instead of overwriting newer work
  await askInPanel(P, `SUGGEST ${INV} billStatus=paid`);
  sql(`select private.hub_apply('${C1}', '${INV}', 'merge', '{"amount":"${4300 + Date.now() % 1000}.00"}'::jsonb, null, null, 'Office edit', 'web')`);
  const card2 = P.locator(".ai-card").last();
  await card2.getByRole("button", { name: "Approve", exact: true }).click(); await sleep(2000);
  check("Stale card explains why nothing was saved", (await card2.innerText()).toLowerCase().includes("record changed"));
  check("Record changed since the suggestion → marked stale, not applied", sql(`select status from assistant_proposals order by created_at desc limit 1`) === "stale" && sql(`select data->>'billStatus' from hub_docs where company_id='${C1}' and path='${INV}'`) === "open");

  // ---- what others can do ----
  const tField = await token("field"), tOffice = await token("office"), tOut = await token("outsider"), tOwner = await token("owner");
  const fr = await ask(tField, "READ " + INV);
  check("Field (no money switch) can't read the bill through the assistant", fr.status === 200 && !fr.text.includes("Example Lumber"), fr.text.slice(0, 120));
  const fs2 = await ask(tField, `SUGGEST ${INV} billStatus=paid`);
  check("Field can't suggest a money change", !fs2.text.includes("Suggested.") && sql(`select count(*) from assistant_proposals where status='pending'`) === "0", fs2.text.slice(0, 120));
  const out = await ask(tOut, "hello");
  check("Another company's owner is refused", out.status === 403, String(out.status));
  const bad = await ask("not-a-token", "hello");
  check("No login → refused", bad.status === 401 || bad.status === 400, String(bad.status));
  const r = await fetch(`${API}/rest/v1/assistant_chats?select=id`, { headers: { apikey: PUB, Authorization: `Bearer ${tOffice}` } });
  check("Office can't see the owner's chats", (await r.json()).length === 0);
  const mine = await fetch(`${API}/rest/v1/assistant_chats?select=id`, { headers: { apikey: PUB, Authorization: `Bearer ${tOwner}` } });
  check("Owner sees their own chats", (await mine.json()).length >= 1);
  check("Usage recorded", Number(sql(`select count(*) from assistant_usage`)) >= 4);

  // ---- reopen and delete a chat ----
  await owner.goto(BASE + "/projects"); await owner.click("#ub-ask"); await P.locator(".ai-compose textarea").waitFor({ timeout: 15000 }); await sleep(800);
  const past = P.locator(".ai-chat-row .ai-link");
  check("Past chats listed", (await past.count()) >= 1);
  await past.last().click(); await sleep(800);
  check("Reopened chat shows its messages", (await P.locator(".ai-msg").count()) >= 2);
  await P.locator(".ai-card").first().waitFor({ timeout: 5000 }).catch(() => {});
  check("Reopened chat shows its cards with what happened", (await P.locator(".ai-card").count()) >= 2 && (await P.locator(".ai-card").first().innerText()).toLowerCase().includes("approved and saved"));
  const nChats = Number(sql(`select count(*) from assistant_chats`));
  await P.getByRole("button", { name: "New chat" }).click(); await sleep(300);
  await P.locator(".ai-chat-row .ai-x").first().click(); await sleep(800);
  check("Chat deleted", Number(sql(`select count(*) from assistant_chats`)) === nChats - 1);

  // ---- monthly cap ----
  sql(`insert into assistant_settings (company_id, monthly_cap_usd) values ('${C1}', 0) on conflict (company_id) do update set monthly_cap_usd = 0`);
  const capped = await ask(tOwner, "hello");
  check("Monthly cap reached → refused with a message", capped.status === 429 && capped.body.includes("budget"), String(capped.status));
  sql(`update assistant_settings set monthly_cap_usd = 50 where company_id = '${C1}'`);

  // ---- settings page ----
  await owner.goto(BASE + "/settings/assistant"); await sleep(500);
  await owner.fill("textarea", "EAS Framing is our crew."); await owner.getByRole("button", { name: "Save" }).click(); await sleep(1200);
  check("Owner saves standing instructions", sql(`select instructions from assistant_settings where company_id='${C1}'`) === "EAS Framing is our crew.");
  fs.unlinkSync(LOG);
  await ask(tOwner, "hello");
  check("Instructions reach the model", fs.readFileSync(LOG, "utf8").includes("EAS Framing is our crew."));

  check("No page errors", !owner.errs.length && !field.errs.length, [...owner.errs, ...field.errs].join(" | ").slice(0, 300));
  await b.close();
  const n = res.filter(Boolean).length;
  console.log(n === res.length ? `ALL ${n} ASSISTANT CHECKS PASSED` : `${res.length - n} of ${res.length} FAILED`);
  process.exit(n === res.length ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
