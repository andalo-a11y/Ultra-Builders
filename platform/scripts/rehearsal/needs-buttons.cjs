// Rehearsal: the Needs Your Call buttons (owner-approved 2026-12-10; src/hub/needs.ts, 0048_needs_your_call.sql).
//  - Done – I fixed it: closes the item for everyone; a second open page (office) loses the card through the changes
//    feed, without a reload. The Resolved list shows who and when; Reopen and the Undo toast put it back.
//  - Ignore stores the item's topic (dismissKey); a run raising the same topic again under a new key is not shown.
//    An urgent item (rank 0 / deadline) needs a typed reason first.
//  - Snooze until tomorrow: gone today, back on a page whose clock says tomorrow (Playwright's mocked clock).
//  - Update… on an item with a linked invoice opens the invoice form; saving the invoice closes the item ("updated").
//    Without links it gives one answer box per question; saving closes it ("answered", answers[]).
//  - "Ignore everything from …": owners/admins only (the button and the database: office is refused).
//  - Field staff without the money switch see none of it and can't write it.
//  - Phone (390 px): the buttons wrap, nothing scrolls sideways. Spanish: the buttons in Spanish.
//  - Needs Attention leaves out the suppliers (RULES §10: BFS / Montrose Millwork, Fuel Express …) and shows
//    Paperwork rows only for paid subcontractors.
// Made-up data only (rv_nb*, inv_nb* records, ops/needs-rules), removed at the end. SHOT_PREFIX=<name> names the shots.
const H = require("./hub-helpers.cjs");
const { PROJ, CO_ID, sleep, waitFor, openTab, login, sql, lit } = H;
const { check, done } = H.suite("needs-buttons");
const SHOT = (process.env.SHOT_PREFIX || "needs-buttons") + "-";
const now = () => new Date().toISOString();
const RV = (id) => `projects/${PROJ}/review/${id}`;
const base = (o) => ({ kind: "issue", rank: 2, status: "open", createdAt: now(), facts: ["Rehearsal fact (made up)"], assumptions: [], opinion: [], ...o });
const ITEMS = {
  rv_nb1: base({ title: "Rehearsal: Prospect Steel PS-1 Waiver", question: "Is the waiver for PS-1 on file?", vendor: "Rehearsal Prospect Steel", ref: "PS-1", amount: 700 }),
  rv_nb2: base({ title: "Rehearsal: Undo Test Item", question: "Undo test?", vendor: "Rehearsal Undo Co", ref: "U-2", amount: 20 }),
  rv_nb3: base({ title: "Rehearsal: Gold Electric GE-9 Not in QuickBooks", question: "Add GE-9 to QuickBooks?", vendor: "Rehearsal Gold Electric", ref: "GE-9", amount: 1234.5 }),
  rv_nb4: base({ kind: "deadline", rank: 0, title: "Rehearsal: Notice Deadline 12/20", question: "Send the notice by 12/20?", vendor: "Rehearsal Owner LLC", ref: "N-4" }),
  rv_nb5: base({ rank: 3, title: "Rehearsal: Snooze Test Item", question: "Snooze test?", vendor: "Rehearsal Snooze Co", ref: "S-5", amount: 55 }),
  rv_nb6: base({ title: "Rehearsal: Prospect Steel PS-2 Amount", question: "Fix the PS-2 amount?", vendor: "Rehearsal Prospect Steel", ref: "PS-2", amount: 300,
    links: [{ label: "PS-2", path: `projects/${PROJ}/invoices/inv_nb_sub2` }] }),
  rv_nb7: base({ title: "Rehearsal: Two Questions", question: "Which lot is it? Who approved it?", vendor: "Rehearsal Two Q", ref: "Q-7", amount: 70 }),
  rv_nb8: base({ title: "Rehearsal: Zeta Paving Z-1 Not in QuickBooks", question: "Add Z-1?", vendor: "Rehearsal Zeta Paving", ref: "Z-1", amount: 81 }),
  rv_nb8b: base({ title: "Rehearsal: Zeta Paving Z-2 Not in QuickBooks", question: "Add Z-2?", vendor: "Rehearsal Zeta Paving", ref: "Z-2", amount: 82 }),
};
const old = H.days(-70);
const INV = {
  inv_nb_bfs: { vendor: "Builders FirstSource", invoiceNo: "NB-BFS1", amount: 900, paidAmount: 0, invoiceDate: old },                              // overdue
  inv_nb_mm: { vendor: "Montrose Millwork", invoiceNo: "NB-MM1", amount: 400, paidAmount: 400, method: "Check", reference: "", invoiceDate: old },  // check flag + paperwork
  inv_nb_fuel: { vendor: "Fuel Express", invoiceNo: "NB-FE1", amount: 150, paidAmount: 0, invoiceDate: old },                                      // overdue
  inv_nb_sub: { vendor: "Rehearsal Prospect Steel", invoiceNo: "NB-PS1", amount: 700, paidAmount: 700, method: "Check", reference: "", invoiceDate: old }, // sub: flag + paperwork
  inv_nb_sub2: { vendor: "Rehearsal Prospect Steel", invoiceNo: "NB-PS2", amount: 300, paidAmount: 0, invoiceDate: H.days(-2) },                 // unpaid sub: no paperwork row
};
const MINE_RV = [...Object.keys(ITEMS), "rv_nb3b"];
const cleanup = () => {
  for (const id of MINE_RV) H.wipe("review", `doc_id = '${id}'`);
  for (const id of Object.keys(INV)) H.wipe("invoices", `doc_id = '${id}'`);
  sql(`delete from hub_docs where company_id = '${CO_ID}' and path = 'ops/needs-rules'`);
  sql(`update profiles set lang = 'en' where id = (select id from auth.users where email = 'office@rehearsal.test')`);
};
const card = (p, id) => p.locator(`#v-overview [data-rv="${RV(id)}"]`);
const st = (id) => (H.row(RV(id)) || {});
const btnIn = (p, id, sel) => card(p, id).locator(sel).first();

(async () => {
  cleanup();
  for (const [id, d] of Object.entries(ITEMS)) H.seed("review", id, d);
  for (const [id, d] of Object.entries(INV)) H.seed("invoices", id, d);

  const b = await H.chromium.launch();
  const o = await login(b, "owner"), f = await login(b, "office");
  const dialogs = []; for (const p of [o, f]) p.on("dialog", (d) => { dialogs.push(d.message()); d.dismiss().catch(() => {}); });
  await openTab(o, "overview"); await openTab(f, "overview");
  await waitFor(async () => (await card(o, "rv_nb1").locator("[data-ubnd]").count()) > 0, 10000);
  await o.locator("#v-overview .rvbox").screenshot({ path: H.SH + SHOT + "desktop-box.png" }).catch(() => {});

  // ---------- the buttons ----------
  const labels = (await card(o, "rv_nb1").locator(".rv-act button").allInnerTexts()).map((x) => x.trim());
  check("Every card: Done – I fixed it, Update…, Ignore, Snooze until…", ["Done – I fixed it", "Update…", "Ignore", "Snooze until…"].every((l) => labels.includes(l)), labels.join(" | "));
  check("Owner: 'Ignore everything from <vendor>' shows", (await btnIn(o, "rv_nb1", '[data-ubnd="rule"]').count()) === 1 && /Rehearsal Prospect Steel/.test(await btnIn(o, "rv_nb1", '[data-ubnd="rule"]').innerText()));
  await waitFor(async () => (await card(f, "rv_nb1").locator("[data-ubnd]").count()) > 0, 10000);
  check("Office: no 'Ignore everything from' button (owners/admins only)", (await card(f, "rv_nb1").locator('[data-ubnd="rule"]').count()) === 0 && (await card(f, "rv_nb1").locator('[data-ubnd="done"]').count()) === 1);

  // ---------- Done on one page → gone on the other ----------
  await btnIn(o, "rv_nb1", '[data-ubnd="done"]').click();
  const s1 = await waitFor(async () => st("rv_nb1").status === "done" && st("rv_nb1"), 6000);
  check("Done: stored as done, by whom and when, with its topic", !!s1 && s1.resolution === "done" && !!s1.resolvedAt && !!s1.resolvedBy && !!s1.resolvedByName && s1.dismissKey === "issue|rehearsal prospect steel|ps1|700.00", JSON.stringify(s1).slice(0, 300));
  check("…the card leaves this page", !!(await waitFor(async () => (await card(o, "rv_nb1").count()) === 0, 5000)));
  check("…and the office's open page, without a reload (changes feed)", !!(await waitFor(async () => (await card(f, "rv_nb1").count()) === 0, 15000)));

  // ---------- Resolved list, Reopen ----------
  const tog = o.locator('#v-overview .rvbox [data-ubnd-x="res"]');
  check("A 'Resolved (n)' toggle in the box", (await tog.count()) === 1 && /Resolved \(\d+\)/.test(await tog.innerText()), await tog.innerText().catch(() => ""));
  await tog.click(); await sleep(500);
  const rrow = o.locator(`#v-overview .ubnd-ri[data-ubnd-rpath="${RV("rv_nb1")}"]`);
  const rtext = await rrow.innerText().catch(() => "");
  check("Resolved list: the item, 'Done', who and when", (await rrow.count()) === 1 && /Prospect Steel PS-1/.test(rtext) && new RegExp(s1 ? s1.resolvedByName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") : "x").test(rtext), rtext.replace(/\s+/g, " "));
  await o.locator("#v-overview .ubnd-res").screenshot({ path: H.SH + SHOT + "desktop-resolved.png" }).catch(() => {});
  await rrow.locator('[data-ubnd-x="reopen"]').click();
  check("Reopen: back to open, and back on the page", !!(await waitFor(async () => st("rv_nb1").status === "open", 6000)) && !!(await waitFor(async () => (await card(o, "rv_nb1").count()) === 1, 6000)));
  check("…and back on the office's page", !!(await waitFor(async () => (await card(f, "rv_nb1").count()) === 1, 15000)));
  await tog.click().catch(() => {}); await sleep(300);

  // ---------- Undo ----------
  await btnIn(o, "rv_nb2", '[data-ubnd="done"]').click();
  await waitFor(async () => st("rv_nb2").status === "done", 6000);
  const undo = o.locator("#ubnd-toast.on [data-ubnd-undo]");
  check("An Undo toast shows after closing", !!(await waitFor(async () => (await undo.count()) === 1, 3000)));
  await o.locator("#ubnd-toast").screenshot({ path: H.SH + SHOT + "desktop-undo-toast.png" }).catch(() => {});
  await undo.click();
  check("Undo: the item is open again (stored and on screen)", !!(await waitFor(async () => st("rv_nb2").status === "open" && !st("rv_nb2").resolvedAt, 6000)) && !!(await waitFor(async () => (await card(o, "rv_nb2").count()) === 1, 6000)));

  // ---------- Ignore, then the same topic raised again ----------
  await btnIn(o, "rv_nb3", '[data-ubnd="ignore"]').click();
  const s3 = await waitFor(async () => st("rv_nb3").status === "ignored" && st("rv_nb3"), 6000);
  check("Ignore: stored as ignored with its topic key", !!s3 && s3.resolution === "ignored" && s3.dismissKey === "issue|rehearsal gold electric|ge9|1234.50", JSON.stringify(s3).slice(0, 200));
  H.seed("review", "rv_nb3b", base({ title: "Rehearsal: Gold Electric GE-9 Still Not in QuickBooks (new key)", question: "Add GE-9?", vendor: "Rehearsal Gold Electric", ref: "GE-9", amount: 1234.5 }));
  await openTab(o, "overview");
  await waitFor(async () => (await card(o, "rv_nb2").count()) === 1, 8000);
  check("A run raising the same topic under a new key: not shown", (await card(o, "rv_nb3b").count()) === 0 && (await card(o, "rv_nb3").count()) === 0);

  // ---------- urgent Ignore needs a reason ----------
  await btnIn(o, "rv_nb4", '[data-ubnd="ignore"]').click(); await sleep(300);
  check("Urgent item: Ignore asks for a reason first", (await card(o, "rv_nb4").locator(".ubnd-reason").count()) === 1 && st("rv_nb4").status === "open");
  await card(o, "rv_nb4").locator('[data-ubnd="ignore-go"]').click(); await sleep(800);
  check("…an empty reason saves nothing", st("rv_nb4").status === "open");
  await card(o, "rv_nb4").locator(".ubnd-reason").fill("Rehearsal: notice already sent by mail");
  await card(o, "rv_nb4").locator('[data-ubnd="ignore-go"]').click();
  check("…with a reason it closes and keeps the reason", !!(await waitFor(async () => st("rv_nb4").status === "ignored" && st("rv_nb4").ignoreReason === "Rehearsal: notice already sent by mail", 6000)));

  // ---------- Snooze, with a mocked clock ----------
  await btnIn(o, "rv_nb5", '[data-ubnd="snooze"]').click(); await sleep(300);
  await card(o, "rv_nb5").locator('[data-ubnd="snz"][data-d="1"]').click();
  const s5 = await waitFor(async () => st("rv_nb5").status === "snoozed" && st("rv_nb5"), 6000);
  check("Snooze → tomorrow: stored with snoozeUntil = tomorrow", !!s5 && s5.snoozeUntil === H.days(1), JSON.stringify(s5).slice(0, 200));
  check("…gone from today's page", !!(await waitFor(async () => (await card(o, "rv_nb5").count()) === 0, 5000)));
  const t = await login(b, "office");
  const tm = new Date(H.days(1) + "T10:00:00"); await t.clock.setFixedTime(tm);
  await openTab(t, "overview");
  check("…back on a page whose clock says tomorrow", !!(await waitFor(async () => (await card(t, "rv_nb5").count()) === 1, 10000)));
  await t.context().close();

  // ---------- Update… with a linked invoice ----------
  await btnIn(o, "rv_nb6", '[data-ubnd="update"]').click(); await sleep(300);
  await card(o, "rv_nb6").locator('[data-ubnd="link"]').first().click();
  const formOpen = await waitFor(async () => (await o.locator("#i-amt:visible").count()) === 1, 8000);
  check("Update…: opens the linked invoice's form", !!formOpen);
  if (formOpen) { await o.fill("#i-amt", "312.40"); await o.locator("#i-save").click(); }
  const s6 = await waitFor(async () => st("rv_nb6").status === "done" && st("rv_nb6"), 20000);
  check("…saving the invoice closes the item (resolution 'updated', the record named)", !!s6 && s6.resolution === "updated" && s6.resolvedRecord === `projects/${PROJ}/invoices/inv_nb_sub2` && Number((H.row(`projects/${PROJ}/invoices/inv_nb_sub2`) || {}).amount) === 312.4,
    `item ${st("rv_nb6").status} · invoice amount ${(H.row(`projects/${PROJ}/invoices/inv_nb_sub2`) || {}).amount} · toast "${await H.toastText(o)}" · form still open ${await o.locator("#i-amt:visible").count()}`);
  await o.keyboard.press("Escape").catch(() => {}); await sleep(300);

  // ---------- Update… with one answer box per question ----------
  await openTab(o, "overview");
  await waitFor(async () => (await card(o, "rv_nb7").locator("[data-ubnd]").count()) > 0, 8000);
  await btnIn(o, "rv_nb7", '[data-ubnd="update"]').click(); await sleep(300);
  const boxes = card(o, "rv_nb7").locator(".ubnd-ans");
  check("Update… without links: one answer box per question", (await boxes.count()) === 2);
  await boxes.nth(0).fill("Lot 7"); await boxes.nth(1).fill("Andalo, 12/09");
  await card(o, "rv_nb7").locator('[data-ubnd="answers"]').click();
  const s7 = await waitFor(async () => st("rv_nb7").resolution === "answered" && st("rv_nb7"), 6000);
  check("…saving closes it with answers[] (accepted, answered)", !!s7 && s7.status === "accepted" && Array.isArray(s7.answers) && s7.answers.length === 2 && s7.answers[0].a === "Lot 7" && s7.answers[1].a === "Andalo, 12/09", JSON.stringify(s7 && s7.answers));

  // ---------- Ignore everything from … (owner) ----------
  await btnIn(o, "rv_nb8", '[data-ubnd="rule"]').click(); await sleep(300);
  check("Rule box pre-filled with the vendor", (await card(o, "rv_nb8").locator(".ubnd-vendor").inputValue()) === "Rehearsal Zeta Paving");
  await card(o, "rv_nb8").locator('[data-ubnd="rule-go"]').click();
  const rules = await waitFor(async () => { const r = H.row("ops/needs-rules"); return r && Array.isArray(r.rules) && r.rules.length ? r : null; }, 6000);
  check("Rule stored in ops/needs-rules (match, by, byName, at)", !!rules && rules.rules.some((x) => x.match === "rehearsal zeta paving" && x.byName && x.at), JSON.stringify(rules).slice(0, 200));
  check("…every open item from that vendor closes", !!(await waitFor(async () => st("rv_nb8").status === "ignored" && st("rv_nb8b").status === "ignored" && st("rv_nb8b").ignoreRule === "rehearsal zeta paving", 6000)));
  const offRule = await H.refusedViaApi(f, "ops/needs-rules", "set", { rules: [], updatedAt: now() });
  check("Office can't change the rules (database refuses, 0048)", offRule.refused && offRule.unchanged, offRule.status + " " + offRule.body);

  // ---------- field staff ----------
  const fd = await login(b, "field");
  await openTab(fd, "overview");
  check("Field (no money switch): no Needs Your Call cards", (await fd.locator(`[data-rv^="projects/${PROJ}/review/rv_nb"]`).count()) === 0 && (await fd.locator("[data-ubnd]").count()) === 0);
  check("…can't read review items", H.noRows(await H.apiRead(fd, `projects/${PROJ}/review`)));
  const fw = await H.refusedViaApi(fd, RV("rv_nb2"), "merge", { status: "done", resolution: "done" });
  check("…can't close one", fw.refused && fw.unchanged, fw.status);
  await fd.context().close();

  // ---------- Needs Attention: suppliers out ----------
  await openTab(o, "overview");
  const att = o.locator('#v-overview [data-key="invoices-needs-attention"]');
  const has = async (id) => (await att.locator(`[data-open="${id}"]`).count()) > 0;
  check("Needs Attention: a paid sub with no check number shows", await has("inv_nb_sub"));
  check("…Builders FirstSource (overdue) not listed", !(await has("inv_nb_bfs")));
  check("…Montrose Millwork (BFS: paid, no check #, no waiver) not listed", !(await has("inv_nb_mm")));
  check("…Fuel Express (overdue) not listed", !(await has("inv_nb_fuel")));
  check("…an unpaid sub gets no Paperwork row", !(await has("inv_nb_sub2")));
  await att.screenshot({ path: H.SH + SHOT + "desktop-needs-attention.png" }).catch(() => {});
  await o.evaluate(() => { const s = document.querySelector("#proj-sel"); s.value = "__company"; s.dispatchEvent(new Event("change")); }); await sleep(2000);
  const catt = await o.locator("#cb-att").innerText().catch(() => "");
  check("Company View Needs Attention: no supplier rows", !/Builders FirstSource|Montrose Millwork|Fuel Express/.test(catt) && /Rehearsal Prospect Steel/.test(catt), catt.replace(/\s+/g, " ").slice(0, 200));
  check("Company View Needs Your Call: cards with buttons and the job's name", (await o.locator(`#cb-rv [data-rv="${RV("rv_nb2")}"] [data-ubnd="done"]`).count()) === 1 && (await o.locator(`#cb-rv [data-rv="${RV("rv_nb2")}"] .rv-where`).count()) === 1);

  // ---------- phone ----------
  const ph = await login(b, "owner", { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  await openTab(ph, "overview");
  await waitFor(async () => (await card(ph, "rv_nb2").locator("[data-ubnd]").count()) > 0, 10000);
  await card(ph, "rv_nb2").scrollIntoViewIfNeeded().catch(() => {});
  await card(ph, "rv_nb2").locator('[data-ubnd="snooze"]').click(); await sleep(400);
  await card(ph, "rv_nb2").screenshot({ path: H.SH + SHOT + "phone-card-snooze.png" }).catch(() => {});
  const fits = await ph.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
  const inside = await card(ph, "rv_nb2").evaluate((c) => { const r = c.getBoundingClientRect(); return [...c.querySelectorAll(".rv-act button, .ubnd-panel input")].every((x) => { const q = x.getBoundingClientRect(); return q.left >= r.left - 1 && q.right <= r.right + 1; }); });
  check("Phone 390 px: buttons and the snooze panel fit the card, no sideways scroll", fits && inside);
  check("Phone: buttons are at least 34 px tall", await card(ph, "rv_nb2").evaluate((c) => [...c.querySelectorAll(".rv-act > button")].every((x) => x.getBoundingClientRect().height >= 33)));

  // ---------- Spanish ----------
  sql(`update profiles set lang = 'es' where id = (select id from auth.users where email = 'office@rehearsal.test')`);
  const es = await login(b, "office");
  await openTab(es, "overview");
  await waitFor(async () => (await card(es, "rv_nb2").locator("[data-ubnd]").count()) > 0, 10000);
  const esl = (await card(es, "rv_nb2").locator(".rv-act button").allInnerTexts()).map((x) => x.trim());
  check("Spanish: Listo – ya lo arreglé, Actualizar…, Ignorar, Posponer hasta…", ["Listo – ya lo arreglé", "Actualizar…", "Ignorar", "Posponer hasta…"].every((l) => esl.includes(l)), esl.join(" | "));
  check("Spanish: 'Resueltos (n)'", /Resueltos \(\d+\)/.test(await es.locator('#v-overview .rvbox [data-ubnd-x="res"]').innerText().catch(() => "")));
  await card(es, "rv_nb2").screenshot({ path: H.SH + SHOT + "spanish-card.png" }).catch(() => {});

  check("No dialogs, no page errors", !dialogs.length && ![o, f, ph, es].some((p) => p.errs.length), [...dialogs, ...o.errs, ...f.errs, ...ph.errs, ...es.errs].join(" | ").slice(0, 300));
  cleanup();
  await b.close();
  done();
})().catch((e) => { console.error(e); try { cleanup(); } catch (x) {} process.exit(1); });
