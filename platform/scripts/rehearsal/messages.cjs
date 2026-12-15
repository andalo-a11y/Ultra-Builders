// Rehearsal: Messages (migration 0029; plan docs/plans/messaging-and-plan-markup.md; owner answers 2026-12-09).
// MADE-UP data only. On the website project (office Oscar, field Fiona on it, field Frank not on it, subs Sam's
// Electric and Volt Plumbing as guests, an outsider from another company):
//   - first-open notice; the office starts "Everyone on <project>"; Fiona (phone, 390 px) gets the unread badge and
//     the message; Frank (not on the project), the outsider and a signed-out visitor can't list, open or post;
//   - Sam starts a 1:1 with Fiona; Sam can't message Volt (sub-to-sub off by default) until the office switches it on
//     in Chat settings, and it is off again after;
//   - Volt sees only its own chats (Sam ↔ Fiona is neither listed nor openable by id);
//   - Sam deletes his own message: Fiona sees "deleted", never the text; the office opens the chat (oversight banner),
//     sees the copy under "Earlier versions", the opening is in the access log; the office "Remove" erases it for good;
//   - bank / tax numbers are refused (page warning and the database API), report → office's list;
//   - lock-screen preview switch: off → the push text is "1 new message", no message text;
//   - oversight page and export (ZIP) for the office; field staff are sent away from it;
//   - attachments (owner request 2026-12-08): picking a photo, a file, a pasted picture, a dropped file or a voice note
//     only adds a chip to the composer (nothing sent, nothing uploaded); text can be typed after it; a chip's x removes
//     it (that file is never uploaded); Send (and Enter) sends the text and every file as one message;
//   - New chat lists people by name across all of a person's projects, each once, with a search box.
//   - 0040 (owner OK 2026-12-09): company chats (team only, Frank on no job is listed, subs refused and walled out),
//     Hub subs list and pending staff invites for the office only, EAS Framing never listed; skipped if 0040 is not applied.
//   . <work dir>/env.sh && node scripts/rehearsal/messages.cjs        (MSG_SHOTS=<dir> for the screenshots)
require("./media-guard.cjs");
const { chromium } = require("playwright");
const { execFileSync } = require("child_process");
const BASE = process.env.REHEARSAL_SITE || "http://localhost:3000", DIR = process.env.REHEARSAL_DIR || __dirname;
const SH = (process.env.MSG_SHOTS || DIR + "/shots/").replace(/\/?$/, "/");
const DB = process.env.REHEARSAL_DB || "postgresql://postgres:postgres@127.0.0.1:54322/postgres";
const API = process.env.NEXT_PUBLIC_SUPABASE_URL || "http://127.0.0.1:54321", ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY, PASS = "Rehearsal-Pass-2026";
const sql = (q) => execFileSync("psql", [DB, "-v", "ON_ERROR_STOP=1", "-Atc", q]).toString().trim();
const lit = (s) => "'" + String(s).replace(/'/g, "''") + "'";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); const res = [];
const check = (n, ok, d = "") => { res.push(!!ok); console.log((ok ? "PASS " : "FAIL ") + n + (d !== "" && d !== undefined ? " — " + String(d).slice(0, 300) : "")); return !!ok; };
const CO = "11111111-1111-1111-1111-111111111111", P = "33333333-3333-3333-3333-333333333333";
const P2 = "33333333-3333-3333-3333-3333333333a2";   // a second job made for the New chat checks, removed at the end
const uid = (who) => sql(`select id from auth.users where email = '${who}@rehearsal.test'`);
const TAG = "(rehearsal " + Date.now().toString(36) + ")";

// ---------- the database API with a person's own login (what a script or a curious guest could call) ----------
async function token(who) {
  const r = await fetch(`${API}/auth/v1/token?grant_type=password`, { method: "POST", headers: { apikey: ANON, "content-type": "application/json" },
    body: JSON.stringify({ email: who + "@rehearsal.test", password: PASS }) });
  return (await r.json()).access_token;
}
async function rpc(tok, fn, args) {
  const r = await fetch(`${API}/rest/v1/rpc/${fn}`, { method: "POST", headers: { apikey: ANON, "content-type": "application/json", ...(tok ? { authorization: "Bearer " + tok } : {}) }, body: JSON.stringify(args) });
  const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch (e) {}
  return { ok: r.ok, status: r.status, json: j, body: t.slice(0, 300) };
}

async function login(b, who, phone = false) {
  const c = await b.newContext(phone ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }
    : { viewport: { width: 1300, height: 900 }, deviceScaleFactor: 1, acceptDownloads: true });
  const p = await c.newPage(); p.errs = [];
  p.on("pageerror", (e) => p.errs.push(e.message));
  p.on("dialog", (d) => d.type() === "prompt" ? d.accept(p.promptAnswer || "Rehearsal reason") : d.accept());
  await p.goto(BASE + "/login"); await p.fill("input[type=email]", who + "@rehearsal.test"); await p.fill('input[autocomplete="current-password"]', PASS);
  await Promise.all([p.waitForURL(/home|my-work|hub|projects|portals/, { timeout: 25000 }).catch(() => {}), p.click("form button.btn.primary")]);
  await p.waitForLoadState("networkidle").catch(() => {}); await sleep(300);
  return p;
}
const text = async (p) => (await p.locator("body").innerText().catch(() => "")).replace(/\s+/g, " ");
const shot = (p, name, full = false) => p.screenshot({ path: SH + name + ".png", fullPage: full }).catch(() => {});
async function openMessages(p, path = "/messages") {
  await p.goto(BASE + path); await p.waitForLoadState("networkidle").catch(() => {});
  const ok = p.locator(".mg-modal button.btn.primary");
  if (await ok.isVisible().catch(() => false)) { await ok.click(); await sleep(400); }
}
async function send(p, body) {
  await p.fill("textarea.mg-input", body);
  await p.click(".mg-compose .mg-ib.primary");
}
const waitText = async (p, s, ms = 20000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if ((await text(p)).includes(s)) return true; await sleep(500); } return false; };

const ids = {};
// Volt (sub2) asks the database who it may message: our staff yes, Sam's Electric no (sub-to-sub is off).
async function vPeopleCheck() {
  const r = await rpc(await token("sub2"), "msg_people", { p_project: P });
  const j = JSON.stringify(r.json || "");
  return r.ok && j.includes(uid("field")) && !j.includes(uid("sub"));
}
function cleanup() {
  try {
    sql(`delete from conversations where project_id in ('${P}', '${P2}')`);
    sql(`delete from projects where id = '${P2}'`);
    sql(`delete from conversations where company_id = '${CO}' and project_id is null and title like 'Team (rehearsal %'`);
    sql(`delete from message_access_log where project_id = '${P}'`);
    sql(`delete from message_settings where project_id = '${P}'`);
    sql(`delete from push_subscriptions where endpoint like 'https://fcm.googleapis.com/fcm/send/rehearsal-msg-%'`);
    sql(`update user_preferences set prefs = prefs - 'msgPreview' - 'msgNotice' where user_id in (select id from auth.users where email like '%@rehearsal.test')`);
  } catch (e) { console.log("cleanup:", e.message.slice(0, 200)); }
}

(async () => {
  cleanup();
  // fake microphone (voice notes) with no permission prompt
  const b = await chromium.launch({ args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"] });
  try {
    const OWNER = uid("owner"), OFFICE = uid("office"), FIONA = uid("field"), FRANK = uid("field2"), SAM = uid("sub"), VERA = uid("sub2");
    // ---------- signed out ----------
    const r0 = await fetch(BASE + "/messages", { redirect: "manual" });
    check("Signed out: /messages sends you to sign in", [302, 303, 307, 308].includes(r0.status) && /login/.test(r0.headers.get("location") || ""), r0.status);
    check("Signed out: the database lists no chats", !(await rpc(null, "msg_conversations", { p_company: CO })).ok);

    // ---------- the office starts "Everyone" (desktop) ----------
    const office = await login(b, "office");
    await openMessages(office);
    check("First-open notice was shown and is remembered", sql(`select coalesce(prefs->>'msgNotice','') <> '' from user_preferences where user_id = '${OFFICE}'`) === "t");
    await office.goto(BASE + `/messages/new?project=${P}`); await office.waitForLoadState("networkidle").catch(() => {});
    await office.click(".mg-everyone"); await office.waitForURL(/\/messages\/[0-9a-f-]{36}$/, { timeout: 15000 }).catch(() => {});
    ids.E = (office.url().match(/[0-9a-f-]{36}$/) || [""])[0];
    check("Office opens Everyone on the project", ids.E && sql(`select kind from conversations where id = '${ids.E}'`) === "everyone");
    await send(office, `Concrete pour moved to Thursday ${TAG}`);
    check("Office's message reaches the database", await waitText(office, "Concrete pour moved") && sql(`select count(*) from messages where conversation_id = '${ids.E}' and body like 'Concrete pour%'`) === "1");

    // ---------- attachments wait in the composer until Send (owner request 2026-12-08) ----------
    {
      const msgs = () => Number(sql(`select count(*) from messages where conversation_id = '${ids.E}'`));
      const files = () => Number(sql(`select count(*) from message_files where conversation_id = '${ids.E}'`));
      const chips = () => office.locator(".mg-compose .mg-chip").count();
      const before = msgs();
      await office.setInputFiles(".mg-compose input[type=file]", __dirname + "/photo.png");
      await office.waitForSelector(".mg-compose .mg-chip", { timeout: 8000 }).catch(() => {});
      await sleep(2000);
      check("Attach: picking a photo adds a chip and sends nothing (nothing uploaded either)", await chips() === 1 && msgs() === before && files() === 0, `${await chips()} chips, ${msgs() - before} new, ${files()} files`);
      check("Attach: the chip shows the picture and an x to remove it", (await office.locator(".mg-chip img").count()) === 1 && (await office.locator(".mg-chip .mg-chip-x").count()) === 1);
      check("Attach: Send shows with only a file waiting", (await office.locator(".mg-compose .mg-ib.primary").count()) === 1);
      await office.fill("textarea.mg-input", `Slab photo before the pour ${TAG}`);
      await sleep(800);
      check("Text after an attachment: typing keeps the chip and sends nothing", await chips() === 1 && msgs() === before);
      // a second pick, a pasted picture, a dropped PDF
      await office.setInputFiles(".mg-compose input[type=file]", { name: "rebar-notes.txt", mimeType: "text/plain", buffer: Buffer.from("rebar 18in o.c.") });
      await office.evaluate(async () => {
        const c = document.createElement("canvas"); c.width = 8; c.height = 8; const x = c.getContext("2d"); x.fillStyle = "#c33"; x.fillRect(0, 0, 8, 8);
        const blob = await new Promise((r) => c.toBlob(r, "image/png"));
        const dt = new DataTransfer(); dt.items.add(new File([blob], "pasted.png", { type: "image/png" }));
        document.querySelector("textarea.mg-input").dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }));
      });
      await office.evaluate(() => {
        const dt = new DataTransfer(); dt.items.add(new File(["%PDF-1.4\n%%EOF\n"], "dropped-detail.pdf", { type: "application/pdf" }));
        const el = document.querySelector(".mg-chat");
        el.dispatchEvent(new DragEvent("dragover", { dataTransfer: dt, bubbles: true, cancelable: true }));
        el.dispatchEvent(new DragEvent("drop", { dataTransfer: dt, bubbles: true, cancelable: true }));
      });
      await sleep(1500);
      check("Attach: another file, a pasted picture and a dropped PDF each add a chip, nothing sent", await chips() === 4 && msgs() === before && files() === 0, `${await chips()} chips`);
      check("Attach: the typed text is still there", (await office.inputValue("textarea.mg-input")).startsWith("Slab photo before the pour"));
      // voice note: record, stop → a chip, not a message
      await office.click(".mg-compose .mg-mic"); await sleep(1800);
      await office.click(".mg-compose .mg-mic"); await sleep(1500);
      check("Voice note: stopping the recording adds a chip, sends nothing", await chips() === 5 && msgs() === before && (await office.locator(".mg-chip", { hasText: "Voice note" }).count()) === 1, `${await chips()} chips`);
      await shot(office, "messages-attach-chips");
      // remove one chip
      await office.locator(".mg-chip", { hasText: "rebar-notes.txt" }).locator(".mg-chip-x").click(); await sleep(500);
      check("Removing a chip takes that file off, nothing sent", await chips() === 4 && (await office.locator(".mg-chip", { hasText: "rebar-notes.txt" }).count()) === 0 && msgs() === before && files() === 0);
      // Send: one message with the text and the four files
      await office.click(".mg-compose .mg-ib.primary");
      const t0 = Date.now(); while (msgs() === before && Date.now() - t0 < 30000) await sleep(500);
      await sleep(1000);
      const row = sql(`select body || '|' || cardinality(files) from messages where conversation_id = '${ids.E}' order by created_at desc limit 1`);
      check("Send sends the text and every file as ONE message", msgs() === before + 1 && row.startsWith("Slab photo before the pour") && row.endsWith("|4"), row);
      check("Sent files are stored and linked to it; the removed file was never uploaded",
        sql(`select count(*) from message_files where conversation_id = '${ids.E}' and stored and message_id is not null`) === "4"
        && files() === 4 && sql(`select count(*) from message_files where conversation_id = '${ids.E}' and name like 'rebar-notes%'`) === "0");
      check("After Send the composer is empty (no chips, no text)", await chips() === 0 && (await office.inputValue("textarea.mg-input")) === "");
      check("The sent picture shows in the chat", await office.locator(".mg-b.mine .mg-files img").first().isVisible().catch(() => false));
      // Enter sends text + file too (desktop keyboard)
      await office.setInputFiles(".mg-compose input[type=file]", __dirname + "/photo.png");
      await office.waitForSelector(".mg-compose .mg-chip", { timeout: 8000 }).catch(() => {});
      await office.fill("textarea.mg-input", `Second angle ${TAG}`);
      await sleep(600);
      check("Still nothing sent before Enter", msgs() === before + 1);
      await office.press("textarea.mg-input", "Enter");
      const t1 = Date.now(); while (msgs() === before + 1 && Date.now() - t1 < 30000) await sleep(500);
      const row2 = sql(`select body || '|' || cardinality(files) from messages where conversation_id = '${ids.E}' order by created_at desc limit 1`);
      check("Enter sends the text and the file together", row2.startsWith("Second angle") && row2.endsWith("|1"), row2);
      // a chip removed before Send leaves nothing on the server; leaving the chat with a chip leaves nothing either
      await office.setInputFiles(".mg-compose input[type=file]", __dirname + "/photo.png");
      await office.waitForSelector(".mg-compose .mg-chip", { timeout: 8000 }).catch(() => {});
      const filesNow = files();
      await office.goto(BASE + "/messages"); await office.waitForLoadState("networkidle").catch(() => {});
      check("Leaving the chat with a file waiting uploads and sends nothing", files() === filesNow && msgs() === before + 2);
    }

    // ---------- Fiona on her phone: badge, list, chat ----------
    const fiona = await login(b, "field", true);
    // one menu (owner 2026-12-11): /home opens Today in the Hub; the crew's phone bar there (src/hub/nav.ts) has Messages
    // in a bottom-bar slot with the unread number on it (data-n, the same msg_unread count the website menu used)
    await fiona.goto(BASE + "/home"); await fiona.waitForSelector("#ub-nav-messages", { timeout: 15000 }).catch(() => {}); await sleep(1500);
    const mb = await fiona.evaluate(() => { const a = document.getElementById("ub-nav-messages"); if (!a) return null; const r = a.getBoundingClientRect();
      return { href: a.getAttribute("href"), n: a.getAttribute("data-n") || "", bar: a.classList.contains("ub-main") && r.width > 0 && r.top >= innerHeight / 2 && r.bottom <= innerHeight + 1 }; });
    check("Phone bottom bar has Messages with an unread badge", !!mb && /\/hub/.test(fiona.url()) && mb.href === "/messages" && mb.bar && Number(mb.n) >= 1, JSON.stringify(mb));
    await openMessages(fiona);
    check("Fiona's list shows Everyone with its unread count", (await fiona.locator(`a.mg-row[data-conv="${ids.E}"] .mg-badge`).count()) === 1);
    await shot(fiona, "messages-phone-list");
    await fiona.click(`a.mg-row[data-conv="${ids.E}"]`); await fiona.waitForURL(/\/messages\/[0-9a-f-]{36}$/).catch(() => {});
    check("Fiona reads the office's message (chat covers the phone screen)", await waitText(fiona, "Concrete pour moved")
      && await fiona.evaluate(() => getComputedStyle(document.querySelector(".mg-main")).position === "fixed"));
    await send(fiona, `Copy, crew is ready ${TAG}`);
    check("Fiona replies", await waitText(fiona, "Copy, crew is ready"));
    await shot(fiona, "messages-phone-chat");

    // ---------- Frank (field, not on the project), the outsider ----------
    const tFrank = await token("field2"), tOut = await token("outsider"), tSam = await token("sub"), tVera = await token("sub2");
    check("Field crew not on the project: no Everyone in the list", !JSON.stringify((await rpc(tFrank, "msg_conversations", { p_company: CO })).json || "").includes(ids.E));
    check("Field crew not on the project: can't open it by id", !(await rpc(tFrank, "msg_open", { p_conversation: ids.E })).ok);
    check("Field crew not on the project: can't post", !(await rpc(tFrank, "msg_send", { p_conversation: ids.E, p_body: "hi" })).ok);
    check("Outsider: can't open or post", !(await rpc(tOut, "msg_open", { p_conversation: ids.E })).ok && !(await rpc(tOut, "msg_send", { p_conversation: ids.E, p_body: "spam" })).ok);
    check("Outsider: no people, no chats, no unread counts", !(await rpc(tOut, "msg_people", { p_project: P })).ok
      && JSON.stringify((await rpc(tOut, "msg_conversations", { p_company: CO })).json) === "[]"
      && JSON.stringify((await rpc(tOut, "msg_unread", { p_company: CO })).json) === "{}");
    const out = await login(b, "outsider");
    await openMessages(out, `/messages/${ids.E}`);
    check("Outsider: the chat page says it isn't available", await waitText(out, "isn't available to you", 10000) && !(await text(out)).includes("Concrete pour"));
    await out.context().close();
    for (const tb of ["messages", "conversations", "message_revisions", "message_access_log"]) {
      const j = await fetch(`${API}/rest/v1/${tb}?select=*`, { headers: { apikey: ANON, authorization: "Bearer " + tSam } }).then((r) => r.json()).catch(() => null);
      check(`Direct table read of ${tb} gives a guest nothing`, !Array.isArray(j) || j.length === 0, JSON.stringify(j).slice(0, 120));
    }

    // ---------- Sam (sub): 1:1 with Fiona; walls ----------
    const sam = await login(b, "sub", true);
    await openMessages(sam);
    check("Sam sees Everyone (subs are in it)", (await sam.locator(`a.mg-row[data-conv="${ids.E}"]`).count()) === 1);
    await sam.goto(BASE + `/messages/new?project=${P}`); await sam.waitForLoadState("networkidle").catch(() => {}); await sleep(800);
    const people = await text(sam);
    check("Sam's New chat lists our staff but not Volt Plumbing (sub-to-sub off)", people.includes("Fiona Field") && !people.includes("Vera Volt"));
    check("Database refuses Sam → Volt 1:1 while sub-to-sub is off", !(await rpc(tSam, "msg_start", { p_project: P, p_kind: "direct", p_people: [VERA] })).ok);
    await sam.locator(".mg-pick label", { hasText: "Fiona Field" }).locator("input").check();
    await sam.click("button.btn.primary.block"); await sam.waitForURL(/\/messages\/[0-9a-f-]{36}$/, { timeout: 15000 }).catch(() => {});
    ids.D = (sam.url().match(/[0-9a-f-]{36}$/) || [""])[0];
    check("Sam starts a 1:1 with Fiona", ids.D && sql(`select kind from conversations where id = '${ids.D}'`) === "direct");
    // bank numbers: the page warns, the database refuses
    await send(sam, "Pay me: routing 021000021 account 123456789012");
    check("Bank numbers: the page warns and sends nothing", await waitText(sam, "bank, card or tax", 8000)
      && sql(`select count(*) from messages where conversation_id = '${ids.D}'`) === "0");
    check("Bank numbers: the database refuses them too", !(await rpc(tSam, "msg_send", { p_conversation: ids.D, p_body: "routing 021000021 acct 99887766554" })).ok);
    await sam.fill("textarea.mg-input", "");
    await send(sam, `Panel goes at grid B4 ${TAG}`);
    await waitText(sam, "Panel goes at grid B4");
    await sleep(1200);
    // Sam deletes his own message (within 15 minutes)
    const mine = sam.locator(".mg-b.mine", { hasText: "Panel goes at grid B4" }).first();
    await mine.locator(".mg-dots").click();
    await sam.locator(".mg-pop button", { hasText: "Delete" }).click();
    await sleep(1500);
    ids.mDel = sql(`select id from messages where conversation_id = '${ids.D}' and deleted_at is not null limit 1`);
    check("Sam deletes his own message", !!ids.mDel && await waitText(sam, "This message was deleted"));
    await send(sam, `Panel goes at grid B5 ${TAG}`);
    await waitText(sam, "grid B5");
    // Sam turns lock-screen previews off (⋯ on the list)
    await openMessages(sam);
    await sam.click('.mg-head button[aria-expanded]');
    await sam.locator(".mg-push input[role=switch]").uncheck(); await sleep(1200);
    check("Sam switches lock-screen previews off", sql(`select prefs->>'msgPreview' from user_preferences where user_id = '${SAM}'`) === "off");

    // ---------- Fiona sees "deleted", never the text; she reports a message ----------
    await fiona.goto(BASE + `/messages/${ids.D}`); await fiona.waitForLoadState("networkidle").catch(() => {});
    await waitText(fiona, "grid B5");
    const fText = await text(fiona);
    check("Fiona sees that a message was deleted, not its text", fText.includes("This message was deleted") && !fText.includes("grid B4"));
    const fOpen = await rpc(await token("field"), "msg_open", { p_conversation: ids.D });
    check("Fiona's database answer has no deleted text and no earlier versions", fOpen.ok && !JSON.stringify(fOpen.json).includes("grid B4") && !JSON.stringify(fOpen.json).includes('"earlier":[{'));
    fiona.promptAnswer = "Wrong grid, please check " + TAG;
    const b5 = fiona.locator(".mg-b", { hasText: "grid B5" }).first();
    await b5.locator(".mg-dots").click();
    await fiona.locator(".mg-pop button", { hasText: "Report" }).click(); await sleep(1200);
    check("Fiona reports Sam's message", sql(`select count(*) from message_reports r join messages m on m.id = r.message_id where m.conversation_id = '${ids.D}'`) === "1");
    // a push for Sam: previews off → no text
    sql(`insert into push_subscriptions (user_id, endpoint, p256dh, auth, device) values ('${SAM}', 'https://fcm.googleapis.com/fcm/send/rehearsal-msg-sam', repeat('B', 87), repeat('a', 22), 'rehearsal') on conflict (endpoint) do nothing`);
    await send(fiona, `Bring the ladder ${TAG}`); await waitText(fiona, "Bring the ladder");
    await sleep(500);
    const claim = sql(`select coalesce(json_agg(json_build_object('u', user_id, 'b', body)), '[]') from private.msg_push_claim(now() + interval '1 minute')`);
    const forSam = JSON.parse(claim).filter((x) => x.u === SAM);
    check("Push for Sam (previews off) says how many, never the text", forSam.length >= 1 && forSam.every((x) => /new message/.test(x.b) && !x.b.includes("ladder") && !x.b.includes(TAG)), JSON.stringify(forSam));

    // ---------- New chat: people by name, across projects, each once (owner request 2026-12-08) ----------
    {
      // a second job with Fiona on it too, so she is on two of the office's projects
      sql(`insert into projects (id, company_id, name, status) values ('${P2}', '${CO}', 'Rehearsal second job', 'active') on conflict (id) do nothing`);
      sql(`insert into project_assignments (project_id, user_id, company_id) values ('${P2}', '${FIONA}', '${CO}') on conflict do nothing`);
      await office.goto(BASE + "/messages/new"); await office.waitForLoadState("networkidle").catch(() => {});
      await office.waitForSelector("label[data-person]", { timeout: 15000 }).catch(() => {});
      check("New chat lists people by name without choosing a project first", (await office.locator(`label[data-person="${FIONA}"]`).count()) === 1
        && (await office.locator(`label[data-person="${SAM}"]`).count()) === 1);
      check("Each person is listed once", (await office.locator(".mg-pick label", { hasText: "Fiona Field" }).count()) === 1);
      check("Nobody's email address is shown", !/@rehearsal\.test/.test(await text(office)));
      await office.fill('.mg-new input[type="search"]', "fio");
      await sleep(300);
      check("Search narrows the list by name", (await office.locator(`label[data-person="${FIONA}"]`).count()) === 1 && (await office.locator(`label[data-person="${SAM}"]`).count()) === 0);
      check("Under each name: the jobs you share", (await office.locator(`label[data-person="${FIONA}"]`).innerText()).includes("Rehearsal second job"));
      await office.locator(`label[data-person="${FIONA}"] input`).check();
      const which = office.locator("[data-which-job]");
      check("Someone on two shared jobs: it asks which job, and Start waits for the answer", (await which.count()) === 1
        && await office.locator(".mg-new button.btn.primary.block").isDisabled());
      // the job choice is src/components/Select.tsx (2026-12-09): open it and pick the job by name
      if (await which.count()) {
        await which.locator(".ubs-btn").click(); await sleep(250);
        await office.locator(".ubs-pop.on [role=option]", { hasText: sql(`select name from projects where id = '${P}'`) }).first().click(); await sleep(250);
      }
      await office.click(".mg-new button.btn.primary.block");
      await office.waitForURL(/\/messages\/[0-9a-f-]{36}$/, { timeout: 15000 }).catch(() => {});
      const nc = (office.url().match(/[0-9a-f-]{36}$/) || [""])[0];
      check("Picking a name starts the 1:1 on a job they share", !!nc && sql(`select kind || '|' || project_id from conversations where id = '${nc}'`) === `direct|${P}`
        && sql(`select count(*) from conversation_members where conversation_id = '${nc}' and user_id in ('${OFFICE}', '${FIONA}')`) === "2");
      const vPeople = await vPeopleCheck();
      check("A sub's New chat still hides the other sub (walls unchanged)", vPeople);
    }

    // ---------- Volt sees only its own chats ----------
    check("Volt can't list Sam ↔ Fiona", !JSON.stringify((await rpc(tVera, "msg_conversations", { p_company: CO })).json || "").includes(ids.D));
    check("Volt can't open Sam ↔ Fiona by id", !(await rpc(tVera, "msg_open", { p_conversation: ids.D })).ok);
    const vera = await login(b, "sub2", true);
    await openMessages(vera, `/messages/${ids.D}`);
    check("Volt's page for that chat says it isn't available", await waitText(vera, "isn't available to you", 10000) && !(await text(vera)).includes("grid B5"));
    await openMessages(vera);
    check("Volt's list has Everyone only", (await vera.locator("a.mg-row").count()) === 1 && (await vera.locator(`a.mg-row[data-conv="${ids.E}"]`).count()) === 1);

    // ---------- office: sub-to-sub switch on, then off ----------
    await office.goto(BASE + `/messages/settings/${P}`); await office.waitForLoadState("networkidle").catch(() => {}); await sleep(800);
    const g2g = office.locator('[data-setting="guestToGuest"]');
    check("Chat settings: sub-to-sub starts off", !(await g2g.isChecked()));
    await g2g.check(); await sleep(1200);
    check("Office switches sub-to-sub on", sql(`select guest_to_guest from message_settings where project_id = '${P}'`) === "t");
    check("Now Sam may message Volt", JSON.stringify((await rpc(tSam, "msg_people", { p_project: P })).json).includes(VERA));
    await g2g.uncheck(); await sleep(1200);
    check("…and it's off again (back to the default)", sql(`select guest_to_guest from message_settings where project_id = '${P}'`) === "f"
      && !JSON.stringify((await rpc(tSam, "msg_people", { p_project: P })).json).includes(VERA));
    check("Sam can't change the chat settings", !(await rpc(tSam, "msg_settings_save", { p_project: P, p_guest_to_guest: true, p_clients_in_everyone: false, p_everyone_staff_only: false })).ok);
    check("Fiona (field) can't change the chat settings", !(await rpc(await token("field"), "msg_settings_save", { p_project: P, p_guest_to_guest: true, p_clients_in_everyone: false, p_everyone_staff_only: false })).ok);

    // ---------- office oversight: opens Sam ↔ Fiona (logged), sees the deleted copy, removes a message ----------
    await openMessages(office, `/messages/${ids.D}`);
    await waitText(office, "grid B5");
    check("Office reading a 1:1 they're not in sees the oversight banner", (await office.locator(".mg-banner").count()) === 1);
    check("Office sees no box to write in someone else's 1:1", (await office.locator("textarea.mg-input").count()) === 0);
    const det = office.locator(".mg-earlier").first();
    if (await det.count()) await det.locator("summary").click();
    check("Office sees the deleted message's copy under Earlier versions", (await text(office)).includes("grid B4"));
    check("The opening is in the access log", Number(sql(`select count(*) from message_access_log where conversation_id = '${ids.D}' and action = 'open' and user_id = '${OFFICE}'`)) >= 1);
    await shot(office, "messages-desktop-oversight-chat");
    office.promptAnswer = "Rehearsal: remove test";
    const toRemove = office.locator(".mg-b", { hasText: "Bring the ladder" }).first();
    await toRemove.locator(".mg-dots").click();
    await office.locator(".mg-pop button", { hasText: "Remove" }).click(); await sleep(1800);
    check("Office's Remove erases the text for good", sql(`select count(*) from messages where conversation_id = '${ids.D}' and body like 'Bring the ladder%'`) === "0"
      && sql(`select count(*) from message_revisions r join messages m on m.id = r.message_id where m.conversation_id = '${ids.D}' and r.body like 'Bring the ladder%'`) === "0"
      && await waitText(office, "Removed by the office"));
    check("Field crew can't remove", !(await rpc(await token("field"), "msg_redact", { p_message: ids.mDel, p_reason: "x" })).ok);

    // ---------- oversight page and export ----------
    await office.goto(BASE + "/messages/oversight"); await office.waitForLoadState("networkidle").catch(() => {});
    // the project choice is src/components/Select.tsx (2026-12-09): open it and pick the project by name
    const sel = office.getByRole("combobox", { name: "Project" }).first();
    if (await sel.count()) {
      await sel.click(); await sleep(250);
      await office.locator(".ubs-pop.on [role=option]", { hasText: sql(`select name from projects where id = '${P}'`) }).first().click().catch(() => {});
    }
    await sleep(2000);
    const ot = await text(office);
    check("Oversight lists the project's chats, the report and the access log", ot.includes("Everyone on") && ot.includes("Wrong grid") && ot.includes("Opened"));
    await shot(office, "messages-desktop-oversight", true);
    const [dl] = await Promise.all([office.waitForEvent("download", { timeout: 30000 }).catch(() => null), office.locator(`li[data-conv="${ids.D}"] button`).click()]);
    check("Export downloads a ZIP and is logged", !!dl && /\.zip$/.test(dl.suggestedFilename()) && Number(sql(`select count(*) from message_access_log where project_id = '${P}' and action = 'export'`)) >= 1, dl && dl.suggestedFilename());
    const fi2 = await login(b, "field");
    await fi2.goto(BASE + "/messages/oversight"); await fi2.waitForLoadState("networkidle").catch(() => {});
    check("Field crew are sent away from Oversight", /\/messages$/.test(new URL(fi2.url()).pathname) && !(await rpc(await token("field"), "msg_oversight", { p_project: P })).ok);
    check("Subs can't read the oversight log or export", !(await rpc(tSam, "msg_oversight", { p_project: P })).ok && !(await rpc(tSam, "msg_export", { p_project: P })).ok);
    await fi2.context().close();

    // ---------- desktop list beside the chat; owner ----------
    const owner = await login(b, "owner");
    await openMessages(owner, `/messages/${ids.E}`);
    await waitText(owner, "Concrete pour");
    check("Desktop: the list sits beside the chat", await owner.evaluate(() => { const l = document.querySelector(".mg-list"), m = document.querySelector(".mg-main"); return !!l && !!m && l.getBoundingClientRect().right <= m.getBoundingClientRect().left + 1 && getComputedStyle(l).display !== "none"; }));
    await shot(owner, "messages-desktop-chat");
    check("Owner can read the oversight log too (answer #2)", (await rpc(await token("owner"), "msg_oversight", { p_project: P })).ok);
    void OWNER; void FRANK;

    // ---------- 0040 (owner OK 2026-12-09): company chats, subs preloaded, pending staff invites ----------
    if (sql(`select count(*) from pg_proc where proname = 'msg_people_company'`) === "0") {
      console.log("SKIP company chats / subs list — migration 0040 not applied to this copy");
    } else {
      const tOffice = await token("office"), tField = await token("field");
      const team = JSON.stringify((await rpc(tOffice, "msg_people_company", { p_company: CO })).json || "");
      check("Company chat: every team member is listed, even one on no job (Frank)", team.includes(FRANK) && team.includes(FIONA));
      check("Company chat: no subs in the team list", !team.includes(SAM) && !team.includes(VERA));
      check("Sam (sub) and the outsider can't list our team", !(await rpc(tSam, "msg_people_company", { p_company: CO })).ok && !(await rpc(tOut, "msg_people_company", { p_company: CO })).ok);
      check("Company chat with a sub in it is refused", !(await rpc(tOffice, "msg_start", { p_project: null, p_kind: "group", p_people: [FRANK, SAM], p_title: "Team " + TAG, p_company: CO })).ok);
      const cc = await rpc(tOffice, "msg_start", { p_project: null, p_kind: "group", p_people: [FRANK], p_title: "Team " + TAG, p_company: CO });
      check("Office starts a company chat with Frank (no job)", cc.ok && typeof cc.json === "string", cc.body);
      if (cc.ok) {
        check("Frank can post in it", (await rpc(tFrank, "msg_send", { p_conversation: cc.json, p_body: "Yard at 7 " + TAG })).ok);
        check("Sam and the outsider can't open it", !(await rpc(tSam, "msg_open", { p_conversation: cc.json })).ok && !(await rpc(tOut, "msg_open", { p_conversation: cc.json })).ok);
        check("It isn't in Sam's list", !JSON.stringify((await rpc(tSam, "msg_conversations", { p_company: CO })).json || "").includes(cc.json));
        const fi2c = await login(b, "field2"); await openMessages(fi2c);
        check("Frank's list shows it as a company chat", await waitText(fi2c, "Company chat", 10000));
        await fi2c.context().close();
      }
      const subs = await rpc(tOffice, "msg_subs", { p_company: CO });
      check("Office gets the Hub subs list", subs.ok && Array.isArray(subs.json), subs.body);
      check("EAS Framing (our payroll crew) is never in the subs list", !/\beas\b/i.test(JSON.stringify((subs.json || []).map((s) => s.name))));
      check("Field crew, subs and the outsider can't read the subs list", !(await rpc(tField, "msg_subs", { p_company: CO })).ok && !(await rpc(tSam, "msg_subs", { p_company: CO })).ok && !(await rpc(tOut, "msg_subs", { p_company: CO })).ok);
      check("Pending staff invites: office yes, field no", (await rpc(tOffice, "msg_pending_invites", { p_company: CO })).ok && !(await rpc(tField, "msg_pending_invites", { p_company: CO })).ok);
      await openMessages(office, "/messages/new"); await sleep(1200);
      const nt = await text(office);
      check("Office's New chat shows the accept hint" + ((subs.json || []).length ? " and the Subcontractors section" : ""), nt.includes("once they accept") && (!(subs.json || []).length || nt.includes("Subcontractors")));
      await openMessages(fiona, "/messages/new"); await sleep(1200);
      check("Fiona's New chat has no Subcontractors section or Invite button", !(await text(fiona)).includes("Not invited yet") && (await fiona.locator(".mg-ghost").count()) === 0);
    }

    for (const p of [office, fiona, sam, vera, owner]) check(`No page errors (${new URL(p.url()).pathname})`, p.errs.length === 0, p.errs.join(" | "));
  } catch (e) {
    check("suite ran to the end", false, e.stack);
  } finally {
    await b.close();
    cleanup();
  }
  const failed = res.filter((x) => !x).length;
  console.log(failed ? `${failed} of ${res.length} checks FAILED` : `ALL ${res.length} MESSAGES CHECKS PASSED`);
  process.exit(failed ? 1 : 0);
})();
