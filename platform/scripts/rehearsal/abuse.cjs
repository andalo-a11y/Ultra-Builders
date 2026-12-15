// Rehearsal pass B (owner 2026-12-09): try to break the forms. On the Hub's invoice and closeout forms and a closeout
// item's files: empty values, very long text, emoji, negative and huge money amounts, a nonsense date, Save pressed
// twice, two tabs editing the same record, the connection dropping mid-save (Playwright setOffline), the Back button
// after a save, a session that has expired, and uploads (a 20 MB photo, a PDF, a text file renamed .jpg).
// What must hold: a refused value is refused with a message and leaves nothing behind; an allowed one is saved exactly
// once and exactly as typed; nothing is lost without the person being told; no page errors.
// MADE-UP data only ("Rehearsal abuse …" records, removed at the end).
require("./media-guard.cjs");   // broken pictures / file links fail the suite
const H = require("./hub-helpers.cjs");
const fs = require("fs"), path = require("path");
const { PROJ, sql, lit, sleep, row, waitFor, openTab, login, errText } = H;
const { check, done } = H.suite("abuse");
const T = "Rehearsal abuse ";
const INV = (id) => `projects/${PROJ}/invoices/${id}`, CL = (id) => `projects/${PROJ}/closeout/${id}`;
const invCount = (w = "true") => H.count("invoices", `data->>'vendor' like '${T}%' and (${w})`);
const clId = (item) => sql(`select doc_id from hub_docs where parent = 'projects/${PROJ}/closeout' and data->>'item' = ${lit(item)} limit 1`);
const invId = (vendor) => sql(`select doc_id from hub_docs where parent = 'projects/${PROJ}/invoices' and data->>'vendor' = ${lit(vendor)} limit 1`);
const FX = path.join(process.env.REHEARSAL_DIR || __dirname, "abuse-files");

async function invForm(p, f) {
  if (await p.locator("#overlay").isVisible()) { await p.keyboard.press("Escape"); await sleep(300); }
  await p.locator("#btn-add-inv").click(); await sleep(300);
  if (f.vendor !== undefined) { await p.fill("#i-vendor", f.vendor); await p.locator("#i-vendor").dispatchEvent("change"); }
  if (f.no !== undefined) await p.fill("#i-no", f.no);
  await p.fill("#i-date", f.date || H.days(-2));
  if (f.amount !== undefined) await p.fill("#i-amt", String(f.amount));
  if (f.desc) await p.fill("#i-desc", f.desc);
}
const save = async (p, sel = "#i-save") => { await p.locator(sel).click(); await sleep(1200); };
async function clForm(p, item, due) {
  if (await p.locator("#overlay").isVisible()) { await p.keyboard.press("Escape"); await sleep(300); }
  await p.locator("[data-add-cl]").first().click(); await sleep(300);
  await p.fill("#cl-item", item); if (due) await p.fill("#cl-due", due);
}
async function openCl(p, id) { if (await p.locator("#overlay").isVisible()) { await p.keyboard.press("Escape"); await sleep(300); } await p.locator(`#v-closeout tr[data-open-cl="${id}"]`).click(); await sleep(400); }
const noOverflow = (p) => p.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1);

// the upload files: a real 20 MB JPEG (random pixels), a small PDF, and a text file named .jpg
async function makeFiles() {
  fs.mkdirSync(FX, { recursive: true });
  const big = path.join(FX, "big-photo.jpg");
  if (!fs.existsSync(big) || fs.statSync(big).size < 20e6) {
    const sharp = require(path.join(__dirname, "../../node_modules/sharp"));
    const w = 3400, h = 3400, raw = Buffer.alloc(w * h * 3); for (let i = 0; i < raw.length; i++) raw[i] = (Math.random() * 256) | 0;
    let jpg = await sharp(raw, { raw: { width: w, height: h, channels: 3 } }).jpeg({ quality: 100 }).toBuffer();
    if (jpg.length < 20 * 1024 * 1024) jpg = Buffer.concat([jpg, Buffer.alloc(20 * 1024 * 1024 - jpg.length)]);   // a JPEG still opens with bytes after its end
    fs.writeFileSync(big, jpg);
  }
  fs.writeFileSync(path.join(FX, "spec-sheet.pdf"), "%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj 3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n");
  fs.writeFileSync(path.join(FX, "not-a-photo.jpg"), "This is a text file pretending to be a photo.\n".repeat(50));
}

(async () => {
  const clean = () => { H.wipe("invoices", `data->>'vendor' like '${T}%'`); H.wipe("closeout", `data->>'item' like '${T}%'`); };
  clean(); process.on("exit", clean);
  await makeFiles();
  const b = await H.chromium.launch();
  const o = await login(b, "owner");
  await openTab(o, "invoices");

  // ---- empty, negative, huge, nonsense ----
  await invForm(o, { vendor: "   ", amount: "" }); await save(o);
  check("Blank vendor (spaces) and no amount: refused with a message", /vendor/i.test(await errText(o, "#i-err")) && invCount() === 0, await errText(o, "#i-err"));
  for (const [amt, label] of [["-500", "a negative amount"], ["0", "zero"], ["abc", "letters"], ["1e309", "1e309 (infinite)"], ["999999999999999", "999,999,999,999,999 (huge)"]]) {
    await invForm(o, { vendor: T + "Money " + label, amount: amt }); await save(o);
    const e = await errText(o, "#i-err"), n = invCount(`data->>'vendor' = ${lit(T + "Money " + label)}`), msg = await H.toastText(o);
    check(`Amount ${label}: refused with a message, nothing saved`, n === 0 && (/amount|too large|greater/i.test(e) || /amount|couldn|large/i.test(msg)), `saved=${n} err="${e}" toast="${msg}"`);
  }
  // the page's own date box can't take a nonsense date; through the data API a nonsense date is refused or, if kept, the page still works
  const bad = await H.apiWrite(o, INV("abuse_baddate"), "set", { vendor: T + "Bad date", amount: 10, invoiceDate: "2026-13-45", dueDate: "yesterday" });
  await o.goto(H.BASE + "/projects"); await openTab(o, "invoices");
  check("A nonsense date sent to the API: refused, or the Invoices page still opens without errors", (bad.status >= 400 || !o.errs.length) && (await o.locator("#v-invoices").isVisible()), `status ${bad.status} ${o.errs.join(" | ").slice(0, 160)}`);
  H.wipe("invoices", `doc_id = 'abuse_baddate'`);
  // 0034: the database checks amounts and dates itself, so skipping the page's form guards (src/hub/guards.ts) and
  // calling the API directly is refused with a 400 and a message naming the field, and nothing is stored
  check("Server-side: a nonsense date through the API is refused (400, names the field)", bad.status === 400 && /date/i.test(bad.body) && !row(INV("abuse_baddate")), `status ${bad.status} ${bad.body}`);
  for (const [data, label] of [[{ amount: "abc" }, "amount \"abc\""], [{ amount: 1e300 }, "amount 1e300"], [{ amount: 999999999999999 }, "amount 999,999,999,999,999"],
    [{ amount: 10, paidAmount: -60000000 }, "paidAmount −60,000,000"], [{ amount: 10, invoiceDate: "2026-02-30" }, "invoiceDate 30 February"], [{ amount: 10, dueDate: 20261201 }, "dueDate as a number"]]) {
    const r = await H.apiWrite(o, INV("abuse_srv"), "set", { vendor: T + "Server check", ...data });
    check(`Server-side: ${label} refused (400) with a message, nothing stored`, r.status === 400 && /amount|date/i.test(r.body) && !row(INV("abuse_srv")), `status ${r.status} ${r.body}`);
  }
  const good = await H.apiWrite(o, INV("abuse_srv"), "set", { vendor: T + "Server check", amount: "4200.00", paidAmount: "", invoiceDate: H.days(-2), dueDate: "" });
  check("Server-side: a normal invoice (amount as text, blank paid amount and due date) is accepted", good.status === 200 && !!row(INV("abuse_srv")), `status ${good.status} ${good.body}`);
  // a save based on an old version: 409 at once (no retry loop), the record unchanged. Save once more first, so the
  // version the stale save names is really behind (on a fresh record the version is 1, and base 1 would be current)
  const v1 = (() => { try { return JSON.parse(good.body).version; } catch { return null; } })();
  const oldV = Number.isInteger(v1) ? v1 : 1;
  // the second save names the version it read and changes the vendor (a save that changes nothing keeps the version)
  const bump = await o.evaluate(async ([path, base, vendor]) => { const r = await fetch("/api/hub/write", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ path, op: "merge", data: { vendor }, base }) }); return { status: r.status, body: (await r.text()).slice(0, 160) }; }, [INV("abuse_srv"), oldV, T + "Server check 2"]);
  check("Server-side: a second save moves the record to a newer version", bump.status === 200 && /"version":\s*(\d+)/.test(bump.body) && Number(bump.body.match(/"version":\s*(\d+)/)[1]) > oldV, `status ${bump.status} ${bump.body} (read version ${oldV})`);
  const stale = await o.evaluate(async ([path, OLD]) => { const t = Date.now(); const r = await fetch("/api/hub/write", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ path, op: "merge", data: { vendor: "stale" }, base: OLD }) }); return { status: r.status, ms: Date.now() - t, body: (await r.text()).slice(0, 160) }; }, [INV("abuse_srv"), oldV]);
  check("Server-side: a save based on an old version gets 409 at once and changes nothing", stale.status === 409 && stale.ms < 5000 && row(INV("abuse_srv")).vendor === T + "Server check 2", JSON.stringify(stale));
  H.wipe("invoices", `doc_id = 'abuse_srv'`);

  // ---- very long text and emoji ----
  const longV = T + "Long " + "Vendorname".repeat(30), longD = "Description ".repeat(1700);
  await invForm(o, { vendor: longV, no: "L-1", amount: "12.34", desc: longD }); await save(o);
  const lid = await waitFor(() => invId(longV) || (sql(`select doc_id from hub_docs where parent = 'projects/${PROJ}/invoices' and data->>'vendor' like '${T}Long%' limit 1`)), 5000);
  const lr = lid && row(INV(lid));
  const lerr = await errText(o, "#i-err") + (await H.toastText(o));
  check("Very long vendor (300+ chars) and description (20,000 chars): saved whole, or refused with a message", (lr && lr.description && lr.description.length >= longD.trim().length - 2) || (!lr && /long|too|limit|characters/i.test(lerr)), lr ? `saved vendor=${lr.vendor.length} description=${(lr.description || "").length}` : lerr);
  await H.ledger(o); await sleep(400);
  check("…the invoice list doesn't scroll sideways because of it", await noOverflow(o));
  const emo = T + "Émoji 🔨👷‍♀️ niño 中文 Ω";
  await invForm(o, { vendor: emo, no: "E-1", amount: "1" }); await save(o);
  const eid = await waitFor(() => invId(emo), 5000);
  check("Emoji and accents in the vendor: saved exactly as typed", !!eid && row(INV(eid)).vendor === emo);
  check("…and shown in the list", (await o.locator("#v-invoices").innerText()).includes("Émoji 🔨👷‍♀️ niño 中文 Ω"));

  // ---- Save pressed twice, Back after a save ----
  await invForm(o, { vendor: T + "Double", no: "D-1", amount: "50" });
  await o.locator("#i-save").dblclick(); await sleep(2500);
  check("Double-clicking Save adds the invoice once", invCount(`data->>'vendor' = '${T}Double'`) === 1, String(invCount(`data->>'vendor' = '${T}Double'`)));
  await o.goto(H.BASE + "/projects"); await sleep(600); await openTab(o, "invoices");
  await invForm(o, { vendor: T + "Back", no: "B-1", amount: "60" }); await save(o);
  await o.goBack(); await sleep(1500); await o.goForward().catch(() => {}); await sleep(2000);
  check("Back (and Forward) after a save: no second copy, no page errors", invCount(`data->>'vendor' = '${T}Back'`) === 1 && !o.errs.length, o.errs.join(" | ").slice(0, 200));

  // ---- offline mid-save ----
  await o.goto(H.BASE + "/projects"); await openTab(o, "invoices");
  await invForm(o, { vendor: T + "Offline", no: "O-1", amount: "70" });
  await o.context().setOffline(true); await o.locator("#i-save").click(); await sleep(2500);
  const offMsg = (await H.toastText(o)) + " " + (await errText(o, "#i-err")) + " " + (await o.locator("body").innerText()).match(/offline|connection|couldn.t save|not saved|retry/i);
  await o.context().setOffline(false); await sleep(9000);
  const nOff = invCount(`data->>'vendor' = '${T}Offline'`);
  check("Offline while saving: saved once when the connection is back, or the person is told it wasn't saved", nOff === 1 || (nOff === 0 && /offline|connection|couldn|not saved|retry|network|fetch/i.test(offMsg)), `saved=${nOff} msg="${offMsg.slice(0, 160)}"`);
  check("…never saved twice", nOff <= 1);

  // ---- expired session ----
  const ex = await login(b, "office"); await openTab(ex, "closeout");
  await ex.context().clearCookies();
  await clForm(ex, T + "After sign-out"); await save(ex, "#cl-save"); await sleep(1500);
  const exMsg = ex.url().includes("/login") ? "sent to sign-in" : await H.toastText(ex);
  check("Expired session: the save is refused, nothing stored", !clId(T + "After sign-out"));
  check("…and the person is sent to sign in again, never shown a raw error", /sent to sign-in|sign in/i.test(exMsg) && !/Unexpected token|JSON/.test(exMsg), exMsg);

  // ---- two tabs editing the same record ----
  await o.goto(H.BASE + "/projects"); await openTab(o, "closeout");
  await clForm(o, T + "Two tabs"); await save(o, "#cl-save");
  const tid = await waitFor(() => clId(T + "Two tabs"));
  const o2 = await o.context().newPage(); o2.errs = []; o2.on("pageerror", (e) => o2.errs.push(e.message));
  await o2.goto(H.BASE + "/hub#closeout"); await o2.waitForSelector("#v-closeout:not([hidden])").catch(() => {}); await sleep(2500);
  await openCl(o, tid); await openCl(o2, tid);
  await o.fill("#cl-notes", "Notes from tab A"); await o.locator("#cl-save").click(); await sleep(1500);
  await o2.fill("#cl-resp", "Responsible from tab B"); await o2.locator("#cl-save").click(); await sleep(2500);
  const tr = row(CL(tid)) || {}, t2msg = await H.toastText(o2);
  check("Two tabs, same item, different fields: both changes kept, or tab B is told the item changed",
    (tr.notes === "Notes from tab A" && tr.responsible === "Responsible from tab B") || (tr.notes === "Notes from tab A" && /changed|someone|newer|reload|conflict/i.test(t2msg)),
    JSON.stringify({ notes: tr.notes, resp: tr.responsible, toast: t2msg }));
  await openCl(o, tid); await openCl(o2, tid);
  await o.fill("#cl-notes", "A wins?"); await o.locator("#cl-save").click(); await sleep(1500);
  await o2.fill("#cl-notes", "B wins?"); await o2.locator("#cl-save").click(); await sleep(2500);
  const tr2 = row(CL(tid)) || {};
  check("Two tabs, same field: the record holds one of the two whole values (no mix, no error)", ["A wins?", "B wins?"].includes(tr2.notes) && !o.errs.length && !o2.errs.length, tr2.notes);
  // 0034 (versioned saves): the same field is never silently overwritten. Tab B is shown A's version and can re-apply.
  const dlg = o2.locator("#ub-conflict");
  const dlgShown = await dlg.isVisible().catch(() => false), dlgText = dlgShown ? await dlg.innerText() : "";
  check("Two tabs, same field: A's save is kept, not overwritten by B", tr2.notes === "A wins?", tr2.notes);
  check("…tab B is told: \"Someone else just changed this — here's their version\", with both values",
    dlgShown && /Someone else just changed this/.test(dlgText) && dlgText.includes("A wins?") && dlgText.includes("B wins?"), dlgText.slice(0, 300));
  const bSees = await o2.evaluate((p) => window.claude.use("db").then((db) => db.doc(p).get()).then((s) => (s.data() || {}).notes), CL(tid)).catch((e) => "error " + e.message);
  check("…and tab B's page holds A's version meanwhile", bSees === "A wins?", bSees);
  await o2.locator("#ub-conflict-mine").click().catch(() => {}); await sleep(2500);
  check("…\"Re-apply my change\" saves B's value over A's, on purpose", (row(CL(tid)) || {}).notes === "B wins?" && !(await dlg.isVisible().catch(() => false)), (row(CL(tid)) || {}).notes);
  // and the other button: keep their version
  await o.goto(H.BASE + "/hub#closeout"); await o.waitForSelector("#v-closeout:not([hidden])").catch(() => {}); await sleep(2500);
  await o2.goto(H.BASE + "/hub#closeout"); await o2.waitForSelector("#v-closeout:not([hidden])").catch(() => {}); await sleep(2500);
  await openCl(o, tid); await openCl(o2, tid);
  await o.fill("#cl-notes", "A again"); await o.locator("#cl-save").click(); await sleep(1500);
  await o2.fill("#cl-notes", "B again"); await o2.locator("#cl-save").click(); await sleep(2500);
  const shown2 = await dlg.isVisible().catch(() => false);
  await o2.locator("#ub-conflict-theirs").click().catch(() => {}); await sleep(1500);
  check("…\"Keep their version\": the dialog closes and A's value stays", shown2 && (row(CL(tid)) || {}).notes === "A again" && !(await dlg.isVisible().catch(() => false)), `${shown2} ${(row(CL(tid)) || {}).notes}`);
  check("…no page errors in either tab", !o.errs.length && !o2.errs.length, o.errs.concat(o2.errs).join(" | ").slice(0, 200));
  await o2.close();

  // ---- uploads on a closeout item ----
  await o.goto(H.BASE + "/projects"); await openTab(o, "closeout"); await openCl(o, tid);
  const att = () => ((row(CL(tid)) || {}).attachments || []);
  const up = async (f, wait = 60000) => { await o.locator("#modal .ub-att input[type=file]").setInputFiles(path.join(FX, f));
    await waitFor(async () => (await o.locator("#modal .ub-att .bar").count()) === 0, wait, 500); await sleep(500); };
  await up("big-photo.jpg", 120000);
  const big = await errText(o, "#modal .ub-att .err") + (await H.toastText(o));
  await o.locator("#cl-save").click(); await sleep(1500);
  const bigAtt = att().find((a) => /big-photo/.test(a.name));
  check("A 20 MB photo uploads (limit 50 MB) and is kept on the item", !!bigAtt, big);
  if (bigAtt) check("…and opens for the owner", [200, 302].includes(await H.blob(o, bigAtt.id)), bigAtt.id);
  await openCl(o, tid); await up("spec-sheet.pdf"); await o.locator("#cl-save").click(); await sleep(1500);
  const pdf = att().find((a) => /spec-sheet/.test(a.name));
  check("A PDF uploads and is kept", !!pdf);
  await openCl(o, tid); await up("not-a-photo.jpg");
  const fakeMsg = (await o.locator("#modal").innerText().catch(() => "")) + " " + (await H.toastText(o));
  await o.locator("#cl-save").click(); await sleep(1500);
  const fake = att().find((a) => /not-a-photo/.test(a.name));
  // either refused, or kept as a file that is never shown as a broken picture (media-guard fails the suite on one)
  check("A text file renamed .jpg: refused with a message, or kept without a broken picture", (!fake && /support|not a|picture|photo|type|couldn/i.test(fakeMsg)) || !!fake, fake ? "kept as " + (fake.contentType || fake.type) : fakeMsg.slice(-160));
  await openCl(o, tid); await sleep(1500);
  const broken = await o.evaluate(() => [...document.querySelectorAll("#modal img")].filter((i) => i.complete && i.naturalWidth === 0).map((i) => i.src));
  check("…no broken picture in the item's files", !broken.length, broken.join(" "));
  await o.keyboard.press("Escape");

  // 0034: the page's check skipped — the same three steps the page takes (register, put the bytes, done), straight
  // against the API. The server reads the stored bytes back: a non-photo named .jpg is refused and removed.
  const apiUp = (p, name, type, text) => p.evaluate(async ([name, type, text]) => {
    const bytes = new TextEncoder().encode(text);
    const post = (b) => fetch("/api/hub/upload", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(b) });
    const r = await post({ name, type, size: bytes.length, money: false }); if (!r.ok) return { status: r.status, body: await r.text() };
    const j = await r.json();
    const put = await fetch(j.url, { method: "PUT", headers: { "content-type": type, "x-upsert": "false" }, body: bytes });
    if (!put.ok) return { status: put.status, body: "put failed", id: j.id };
    const d = await post({ done: j.id }); return { status: d.status, body: await d.text(), id: j.id };
  }, [name, type, text]);
  for (const [name, text, label] of [["not-a-photo.jpg", "This is a text file pretending to be a photo.\n".repeat(50), "a text file renamed .jpg"],
    ["holiday.jpg", "<!doctype html><script>alert(document.cookie)</script>", "an HTML page renamed .jpg"]]) {
    const r = await apiUp(o, name, "image/jpeg", text);
    const left = r.id ? sql(`select count(*) from hub_files where id = '${r.id}'`) + "/" + sql(`select count(*) from storage.objects where bucket_id = 'hub-files' and name like '%/${r.id}'`) : "-";
    check(`Server-side: ${label} sent as image/jpeg is refused (400, contents don't match)`, r.status === 400 && /content_mismatch/.test(r.body), JSON.stringify(r).slice(0, 240));
    check("…and removed (no file record, nothing in storage)", left === "0/0", left);
    if (r.id) check("…and can't be opened", [404].includes(await H.blob(o, r.id)), r.id);
  }
  const csvOk = await apiUp(o, "bills.csv", "text/csv", "date,vendor,amount\n2026-12-01,Example Lumber,1850.00\n");
  check("Server-side: a real CSV sent the same way is accepted", csvOk.status === 200, JSON.stringify(csvOk).slice(0, 200));
  if (csvOk.id) { sql(`delete from storage.objects where bucket_id = 'hub-files' and name like '%/${csvOk.id}'`); sql(`delete from hub_files where id = '${csvOk.id}'`); }

  check("No page errors", ![o, ex].some((p) => p.errs.length), [o, ex].map((p) => p.errs.join(" | ")).join(" ").slice(0, 300));
  await b.close();
  done();
})().catch((e) => { console.error(e); process.exit(1); });
