// Rehearsal: translation of typed text (migration 0033; plan docs/plans/translation.md, owner OK 2026-12-09).
// MADE-UP data only; the translator is the fake model (fake-claude.mjs answers "[EN] <text>" / "[ES] <text>"), never
// the real API. On the website project, in a 1:1 chat between office Oscar and field Fiona, on a phone (390 px):
//   - Fiona's Spanish message is shown to Oscar (English) as the translation with "Translated from Spanish";
//     "Show original" shows her own words, "Show translation" goes back;
//   - Oscar's English message is never sent to the translator (checked in the fake model's request log);
//   - Fiona's own Spanish message is not translated for her (her page shows her own words, no grey line);
//   - a message with "la tabla" shows the unsure line with both meanings;
//   - Oscar fixes a translation and saves a word to the company word list (the next translation request carries it);
//     Fiona sees no word-list option and the database / the site refuse a word from her;
//   - Fiona reading in Spanish sees Oscar's English message translated ("Traducido del inglés");
//   - a translation is made once: opening the chat again asks the model nothing new;
//   - the Project Hub punch list: Fiona's Spanish item title shows translated in Oscar's list and under the title in the
//     open item;
//   - nothing is wider than the 390 px screen (page, grey lines, the Fix dialog).
//   . <work dir>/env.sh && node scripts/rehearsal/translation.cjs      (TR_SHOTS=<dir> for the screenshots)
require("./media-guard.cjs");
const { chromium } = require("playwright");
const { execFileSync } = require("child_process");
const fs = require("fs");
const BASE = process.env.REHEARSAL_SITE || "http://localhost:3000", DIR = process.env.REHEARSAL_DIR || __dirname;
const SH = (process.env.TR_SHOTS || DIR + "/shots/translation/").replace(/\/?$/, "/");
const DB = process.env.REHEARSAL_DB || "postgresql://postgres:postgres@127.0.0.1:54322/postgres";
const API = process.env.NEXT_PUBLIC_SUPABASE_URL || "http://127.0.0.1:54321", ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY, PASS = "Rehearsal-Pass-2026";
const MODEL_LOG = DIR + "/fake-claude.jsonl";
const sql = (q) => execFileSync("psql", [DB, "-v", "ON_ERROR_STOP=1", "-Atc", q]).toString().trim();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); const res = [];
const check = (n, ok, d = "") => { res.push(!!ok); console.log((ok ? "PASS " : "FAIL ") + n + (d !== "" && d !== undefined ? " — " + String(d).slice(0, 300) : "")); return !!ok; };
const CO = "11111111-1111-1111-1111-111111111111", P = "33333333-3333-3333-3333-333333333333", HUBP = "103-granite-ridge";
const uid = (who) => sql(`select id from auth.users where email = '${who}@rehearsal.test'`);
const TAG = Date.now().toString(36);
const ES1 = `Ya quedó la pared del baño, mañana ponemos el resane y luego pintamos ${TAG}`;
const ES2 = `Falta la tabla en el cuarto de arriba, necesitamos más material ${TAG}`;
const EN1 = `Please check the bathroom wall tomorrow and send photos when it is done ${TAG}`;
const PUNCH = `Falta pintura en la puerta del baño ${TAG}`;
try { fs.mkdirSync(SH, { recursive: true }); } catch (e) {}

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
async function login(b, who) {
  const c = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  await c.addInitScript((p) => { try { if (!localStorage.getItem("ubp-project")) localStorage.setItem("ubp-project", p); } catch (e) {} }, HUBP);
  const p = await c.newPage(); p.errs = [];
  p.on("pageerror", (e) => p.errs.push(e.message));
  await p.goto(BASE + "/login"); await p.fill("input[type=email]", who + "@rehearsal.test"); await p.fill('input[autocomplete="current-password"]', PASS);
  await Promise.all([p.waitForURL(/home|my-work|hub|projects|portals/, { timeout: 25000 }).catch(() => {}), p.click("form button.btn.primary")]);
  await p.waitForLoadState("networkidle").catch(() => {}); await sleep(300);
  // sign-in opens All Projects every time (owner 2026-12-15); this suite works in one project: put it back and reopen
  if (/\/hub/.test(p.url())) { await p.evaluate((x) => { try { localStorage.setItem("ubp-project", x); } catch (e) {} }, HUBP); await p.reload(); await p.waitForLoadState("domcontentloaded").catch(() => {}); }
  return p;
}
async function openChat(p, conv) {
  await p.goto(BASE + "/messages/" + conv); await p.waitForLoadState("networkidle").catch(() => {});
  const ok = p.locator(".mg-modal button.btn.primary");
  if (await ok.isVisible().catch(() => false)) { await ok.click(); await sleep(400); }
}
const bubble = (p, id) => p.locator(`.mg-b[data-msg="${id}"]`);
const waitFor = async (f, ms = 20000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await f().catch(() => false)) return true; await sleep(400); } return false; };
const shot = (p, name) => p.screenshot({ path: SH + name + ".png" }).catch(() => {});
// translator requests in the fake model's log (only those: the assistant's requests are other lines)
const modelLines = () => { try { return fs.readFileSync(MODEL_LOG, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l))
  .filter((j) => Array.isArray(j.system) && /^You translate short notes/.test(j.system[0]?.text ?? "")); } catch (e) { return []; } };
const sent = (lines) => lines.map((j) => JSON.stringify(j.messages)).join("\n");
const fits = (p) => p.evaluate(() => {
  const w = innerWidth, wide = [];
  if (document.documentElement.scrollWidth > w + 1) wide.push("page " + document.documentElement.scrollWidth);
  document.querySelectorAll(".tx-line,.tx-unsure,.tx-fix,.ubtx-line,.ubtx-box,[data-tx]").forEach((e) => { const r = e.getBoundingClientRect(); if (r.width && (r.right > w + 1 || r.left < -1)) wide.push(e.className + " " + Math.round(r.left) + "-" + Math.round(r.right)); });
  return wide;
});

let conv = null;
function cleanup() {
  try {
    if (conv) sql(`delete from conversations where id = '${conv}'`);
    sql(`delete from text_translations where company_id = '${CO}'`);
    sql(`delete from translation_terms where company_id = '${CO}' and lower(term) = 'tabla'`);
    sql(`delete from hub_docs where company_id = '${CO}' and path like 'projects/${HUBP}/punch/%' and data->>'title' like '%${TAG}'`);
    sql(`update assistant_settings set translate_on = false where company_id = '${CO}'`);
    sql(`update profiles set lang = 'en' where id in (select id from auth.users where email in ('office@rehearsal.test','field@rehearsal.test'))`);
  } catch (e) { console.log("cleanup: " + e.message); }
}

(async () => {
  const b = await chromium.launch();
  try {
    const tOwner = await token("owner"), tOffice = await token("office"), tField = await token("field");
    const FIELD = uid("field");
    sql(`update profiles set lang = 'en' where id in (select id from auth.users where email in ('office@rehearsal.test','field@rehearsal.test'))`);
    check("Owner turns translation on for the company", (await rpc(tOwner, "translation_set", { p_company: CO, p_on: true })).ok);
    check("Field staff can't turn it on or off", !(await rpc(tField, "translation_set", { p_company: CO, p_on: false })).ok);

    // ---- the chat: Oscar (office) and Fiona (field) ----
    const st = await rpc(tOffice, "msg_start", { p_project: P, p_kind: "direct", p_people: [FIELD] });
    conv = st.json; check("Office starts a 1:1 with Fiona", st.ok && typeof conv === "string", st.body);
    const m1 = (await rpc(tField, "msg_send", { p_conversation: conv, p_body: ES1 })).json;
    const m2 = (await rpc(tField, "msg_send", { p_conversation: conv, p_body: ES2 })).json;
    const m3 = (await rpc(tOffice, "msg_send", { p_conversation: conv, p_body: EN1 })).json;
    check("Three messages sent", [m1, m2, m3].every((x) => typeof x === "string"));
    const before = modelLines().length;

    // ---- Oscar reads in English ----
    const of = await login(b, "office");
    await openChat(of, conv);
    const t1 = bubble(of, m1).locator("[data-tx]");
    check("Fiona's Spanish message is shown translated to Oscar",
      await waitFor(async () => (await t1.getAttribute("data-tx")) === "translated" && (await t1.innerText()).includes("[EN] Ya quedó")), await bubble(of, m1).innerText().catch(() => ""));
    const line1 = bubble(of, m1).locator(".tx-line");
    check("…with the grey line “Translated from Spanish · Show original · Fix translation”",
      /Translated from Spanish/.test(await line1.innerText().catch(() => "")) && /Show original/.test(await line1.innerText().catch(() => "")) && /Fix translation/.test(await line1.innerText().catch(() => "")));
    await shot(of, "translated-message");
    await line1.locator("button.tx-link").first().click(); await sleep(200);
    check("“Show original” shows Fiona's own words", (await t1.getAttribute("data-tx")) === "original" && (await t1.innerText()).trim() === ES1, await t1.innerText().catch(() => ""));
    check("…and the button says “Show translation”", /Show translation/.test(await line1.innerText()));
    await line1.locator("button.tx-link").first().click(); await sleep(200);
    check("“Show translation” goes back", (await t1.getAttribute("data-tx")) === "translated");
    const un = bubble(of, m2).locator(".tx-unsure");
    check("The unsure phrase is shown with both meanings", await waitFor(async () => /la tabla/.test(await un.innerText()) && /the board/.test(await un.innerText()) && /the drywall sheet/.test(await un.innerText())),
      await bubble(of, m2).innerText().catch(() => ""));
    await un.scrollIntoViewIfNeeded().catch(() => {});
    await shot(of, "unsure-flag");
    check("Oscar's own English message is shown as he wrote it, no grey line",
      (await bubble(of, m3).locator("[data-tx]").count()) === 0 && (await bubble(of, m3).locator(".tx-line").count()) === 0 && (await bubble(of, m3).innerText()).includes(EN1));
    const lines = modelLines().slice(before), all = sent(lines);
    check("The Spanish messages went to the translator (fake model)", all.includes("Ya quedó la pared") && all.includes("Falta la tabla"), lines.length);
    check("Oscar's English text was never sent to the translator", !all.includes("Please check the bathroom wall"));
    check("Translator requests use effort low and no tools", lines.every((j) => j.output_config?.effort === "low" && !j.tools));
    check("Page fits 390 px (messages, grey lines, unsure)", (await fits(of)).length === 0, (await fits(of)).join("; "));

    // cached: open again → nothing new asked
    const n0 = modelLines().length;
    await openChat(of, conv);
    await waitFor(async () => (await bubble(of, m1).locator("[data-tx]").getAttribute("data-tx")) === "translated");
    await sleep(800);
    check("Opening the chat again asks the translator nothing new (made once)", modelLines().length === n0, modelLines().length - n0);

    // ---- Fix translation + word list (office) ----
    await bubble(of, m2).locator(".tx-line button.tx-link").nth(1).click();
    const dlg = of.locator(".tx-fix");
    check("Fix dialog opens", await dlg.isVisible().catch(() => false));
    check("Office sees “Also save a word to the company word list”", await dlg.locator("input[type=checkbox]").isVisible().catch(() => false));
    await dlg.locator("textarea").fill(`The drywall sheet is missing in the upstairs room, we need more material ${TAG}`);
    await dlg.locator("input[type=checkbox]").check();
    await dlg.locator(".tx-fix-term input").nth(0).fill("tabla");
    await dlg.locator(".tx-fix-term input").nth(1).fill("drywall sheet");
    await sleep(250);
    await shot(of, "fix-dialog");
    const box = await dlg.boundingBox();
    check("Fix dialog fits 390 px", box && box.x >= 0 && box.x + box.width <= 391, JSON.stringify(box));
    await dlg.locator("button.btn.primary").click();
    check("Fix saved: the bubble shows the corrected text", await waitFor(async () => (await bubble(of, m2).locator("[data-tx]").innerText()).includes("The drywall sheet is missing")));
    check("The fix is stored for everyone (corrected_by Oscar)", sql(`select count(*) from text_translations where company_id = '${CO}' and path = 'msg/${m2}' and corrected_by = '${uid("office")}'`) === "1");
    check("The word “tabla” is on the company word list", sql(`select meaning from translation_terms where company_id = '${CO}' and lower(term) = 'tabla'`) === "drywall sheet");
    check("No page errors (office)", of.errs.length === 0, of.errs.join(" | "));

    // ---- Fiona: own text, Spanish reader, no word list ----
    const fi = await login(b, "field");
    await openChat(fi, conv);
    await waitFor(async () => (await bubble(fi, m3).innerText()).length > 0);
    await sleep(1500);
    check("Fiona's own Spanish message is not translated for her", (await bubble(fi, m1).locator("[data-tx]").count()) === 0 && (await bubble(fi, m1).innerText()).includes(ES1));
    check("Field staff can't add a word (database)", !(await rpc(tField, "translation_term_add", { p_company: CO, p_term: "resane", p_meaning: "patch" })).ok);
    const viaSite = await fi.evaluate(async () => (await fetch("/api/translate", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "term", term: "resane", meaning: "patch" }) })).status);
    check("Field staff can't add a word (the site answers 403)", viaSite === 403, viaSite);
    sql(`update profiles set lang = 'es' where id = '${FIELD}'`);
    const nEs = modelLines().length;
    await openChat(fi, conv);
    const t3 = bubble(fi, m3).locator("[data-tx]");
    check("Fiona reading in Spanish sees Oscar's English message translated",
      await waitFor(async () => (await t3.getAttribute("data-tx")) === "translated" && (await t3.innerText()).includes("[ES] Please check")), await bubble(fi, m3).innerText().catch(() => ""));
    check("…with “Traducido del inglés”", /Traducido del inglés/.test(await bubble(fi, m3).locator(".tx-line").innerText().catch(() => "")));
    const esReq = modelLines().slice(nEs);
    check("…asked into Spanish, with the company word list in the instructions", esReq.some((j) => /into Spanish/.test(JSON.stringify(j.messages))) && esReq.some((j) => /- tabla = drywall sheet/.test(j.system[0].text)));
    check("Fiona's own Spanish messages are not shown translated", (await bubble(fi, m1).locator("[data-tx]").count()) === 0);
    await shot(fi, "spanish-reader");
    await bubble(fi, m3).locator(".tx-line button.tx-link").nth(1).click();
    check("Field staff get the Fix dialog without the word-list option", await fi.locator(".tx-fix").isVisible().catch(() => false) && !(await fi.locator(".tx-fix input[type=checkbox]").count()));
    await fi.locator(".tx-fix button.btn").first().click(); await sleep(200);
    check("Page fits 390 px (Spanish reader)", (await fits(fi)).length === 0, (await fits(fi)).join("; "));
    check("No page errors (field)", fi.errs.length === 0, fi.errs.join(" | "));
    sql(`update profiles set lang = 'en' where id = '${FIELD}'`);

    // ---- the Project Hub punch list ----
    const fh = await login(b, "field");
    await fh.goto(BASE + "/home"); await fh.goto(BASE + "/hub#punch"); await fh.waitForFunction(() => window.claude && window.__hubAPI && window.__hubAPI.pid, null, { timeout: 15000 }).catch(() => {});
    const added = await fh.evaluate(async (a) => { try { const db = await window.claude.use("db"); await db.collection("projects/" + a.p + "/punch").add({ title: a.T, status: "todo", createdAt: new Date().toISOString(), comments: [], assignees: [], attachments: [] }); return true; } catch (e) { return e.message; } }, { p: HUBP, T: PUNCH });
    check("Fiona adds a punch item in Spanish (Hub)", added === true, added);
    const oh = await login(b, "office");
    await oh.goto(BASE + "/home"); await oh.goto(BASE + "/hub#punch"); await oh.waitForFunction(() => window.claude && window.__hubAPI && window.__hubAPI.pid, null, { timeout: 15000 }).catch(() => {});
    const row = oh.locator(`[data-p-open] .prow-t[data-ubtx="translated"], [data-p-open] .pcard-t[data-ubtx="translated"], [data-p-open] .lrow-t[data-ubtx="translated"]`).filter({ hasText: "[EN] Falta pintura" });
    check("Oscar's punch list shows Fiona's item translated, with “Translated from Spanish”",
      await waitFor(async () => (await row.count()) > 0 && /Translated from Spanish/.test(await row.first().innerText())), await oh.locator(`[data-p-open]:has-text("${TAG}")`).first().innerText().catch(() => "none"));
    await row.first().click().catch(() => {});
    const boxT = oh.locator('#pdrawer .ubtx-box[data-ubtx-for="title"]');
    check("The open item shows the translation under the title, with Fix translation",
      await waitFor(async () => /\[EN\] Falta pintura/.test(await boxT.innerText()) && /Fix translation/.test(await boxT.innerText())), await oh.locator("#pdrawer").innerText().catch(() => "").then((s) => s.slice(0, 200)));
    check("Hub page fits 390 px", (await fits(oh)).length === 0, (await fits(oh)).join("; "));
    await shot(oh, "hub-punch-drawer");
    check("No page errors (Hub)", oh.errs.length === 0 && fh.errs.length === 0, [...oh.errs, ...fh.errs].join(" | "));

    // ---- switches: per person off, then company off ----
    sql(`update user_preferences set prefs = jsonb_set(prefs, '{translate}', '"off"') where user_id = '${uid("office")}'`);
    sql(`insert into user_preferences(user_id, prefs) select '${uid("office")}', '{"translate":"off"}' where not exists (select 1 from user_preferences where user_id = '${uid("office")}')`);
    await openChat(of, conv); await sleep(1500);
    check("Oscar's own switch off: he sees the original", (await bubble(of, m1).locator("[data-tx]").count()) === 0 && (await bubble(of, m1).innerText()).includes(ES1));
    sql(`update user_preferences set prefs = prefs - 'translate' where user_id = '${uid("office")}'`);
    await rpc(tOwner, "translation_set", { p_company: CO, p_on: false });
    await sleep(300);
    await openChat(of, conv); await sleep(1500);
    check("Company switch off: nothing is translated", (await bubble(of, m1).locator("[data-tx]").count()) === 0);
  } catch (e) {
    check("suite ran without crashing", false, e.stack);
  } finally {
    await b.close();
    cleanup();
  }
  const n = res.filter(Boolean).length;
  console.log(`\nTranslation: ${n}/${res.length} passed`);
  process.exit(n === res.length ? 0 : 1);
})();
