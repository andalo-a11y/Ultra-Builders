// Rehearsal: structured "Needs Your Call" cards and record notes (owner 2026-12-09, "organizing our sub-notes better
// all across the website"; src/lib/notefmt.ts + src/hub/notes.ts).
//  - A review card reads top-down: the question first ("What we need from you", bold), a one-line summary, then
//    "Facts" / "Assumptions" / "Opinion" as short bullets (numbered items, sentences and ";" split), sources as chips.
//  - The two cards from the owner's screenshots (the 11/6 drawing conflicts, Bruin account 48943), written the old way
//    (one paragraph; "facts —" lowercase), and one written with the new structured fields.
//  - Hostile text stays text (an <img onerror> string, a javascript: link never becomes a link, no alert).
//  - Phones (390 px): long sections fold behind "Show more"; computers show everything.
//  - Record notes in the lists (draws, closeout, calendar) with labelled lines: one per line, labels bold.
//  - Display only: the stored records are unchanged.
//  - Each card carries the Needs Your Call buttons (2026-12-10; the buttons themselves: needs-buttons.cjs).
// Made-up data only (rv_rc*, *_rc1 records), removed at the end. SHOT_PREFIX=<name> names the screenshots.
const H = require("./hub-helpers.cjs");
const { PROJ, sleep, waitFor, openTab, login } = H;
const { check, done } = H.suite("review-cards");
const GMAIL = "https://mail.google.com/mail/?authuser=office@example.test#all/18c0rehearsal-rc";
const SHOT = (process.env.SHOT_PREFIX || "review-cards") + "-";
const today = H.days(0);

// the owner's first screenshot, as the runs wrote it (one paragraph)
const RFI = {
  kind: "issue", rank: 1, createdAt: new Date().toISOString(), status: "open", source: GMAIL,
  title: "Rehearsal: Owner's Drawing Conflicts (11/6) Still Unanswered Before Foundation",
  detail: `Facts: On 11/6/2026 Steven Hendricks emailed Ricky (cc Nicole) two discrepancies: (1) arch sheets A2.1/A2.2 show the main level at 100'-0" and lower at 89'-0" (11 ft) vs 10 ft on x-elev-hendricks.dwg. (2) garage top of slab 101'-0" on A2.1/A3.1 vs 100'-0" on S1-A/B/C. He asked Ken/Ty for a room-by-room ceiling height plan. No reply or revised drawing in Ricky's mailbox through 12/6. Tracked as RFI-1; over-ex underway, foundation next. Assumptions: replies may exist in Nicole's or the architect's mailbox. Opinion: resolve before footings/walls are formed.`,
  question: "Has the architect/BCE answered the owner's elevation conflicts? Acknowledge, or note who is following up.",
};
// the second screenshot, lowercase "facts —", a Source: line inside the text, plus hostile text
const BRUIN = {
  kind: "issue", rank: 2, createdAt: new Date().toISOString(), status: "open", amount: 321,
  title: "Rehearsal: Bruin Account 48943 (122 Adams): Second Payment Receipt 11/11, Amount Unknown",
  detail: `facts — account 48943 is the 122 Adams Way site (invoice 2797426, $321, site 489430001); $321 paid 11/10/2026. A second Bruin receipt dated 11/11/2026 (bank ****8787) is in Trash <img src=x onerror=alert(1)>; Gmail blocks opening it, amount unknown. Link javascript:alert(2) is not a link. assumptions: it may pay the next 4-week portable-toilet invoice, or be a second payment of 2797426. Opinion: check the Bruin portal for account 48943 Source: ${GMAIL}`,
  question: "Is the 11/11 payment on account 48943 a new invoice (send it to QuickBooks/app) or a double payment?",
};
// written with the new structured fields (RULES §5, 2026-12-09)
const NEW = {
  kind: "issue", rank: 3, createdAt: new Date().toISOString(), status: "open", source: "https://app.qbo.intuit.com/app/bill?txnId=12007",
  title: "Rehearsal: Stone Ridge App 7 Not on the Sheet",
  question: "Add Stone Ridge App 7 to the Unpaid Bills sheet as Billed and Not Funded?",
  summary: "One bill on 306 Draw 25 is missing from the sheet.",
  facts: ["Stone Ridge App 7: $637.50 · on 306 Draw 25 (sent 11/23)", "Sheet: not listed (checked 12/06)"],
  assumptions: ["Draw 25 is not funded yet"],
  opinion: ["Add it so the totals tie"],
  detail: "Summary: One bill on 306 Draw 25 is missing from the sheet.\nFacts: Stone Ridge App 7: $637.50 · on 306 Draw 25 (sent 11/23) · Sheet: not listed (checked 12/06)\nAssumptions: Draw 25 is not funded yet\nOpinion: Add it so the totals tie",
};
const DRAW_NOTE = `Paid: Highmark 1691 $21,026.32 ck 1621\nProof: FUNDED notice to admin@ 11/16\nFile: draw package is on the record`;
const CL_NOTE = "Date fixed 12/03: was 12/13 (typo)\nFile: none found — searched Gmail and Dropbox";
const EV_NOTE = "Proof: Result passed · 12/03 · inspector not named · report PDF attached\nFile: report.pdf";
const MINE = { review: ["rv_rc1", "rv_rc2", "rv_rc3"], draws: ["draw_rc1"], closeout: ["cl_rc1"], events: ["ev_rc1"] };
const cleanup = () => { for (const [c, ids] of Object.entries(MINE)) for (const id of ids) H.wipe(c, `doc_id = '${id}'`); };
const card = (p, id) => p.locator(`#v-overview [data-rv="projects/${PROJ}/review/${id}"]`);

(async () => {
  cleanup();
  H.seed("review", "rv_rc1", RFI); H.seed("review", "rv_rc2", BRUIN); H.seed("review", "rv_rc3", NEW);
  H.seed("draws", "draw_rc1", { number: 931, status: "submitted", requestedDate: today, requestedAmount: 1000, notes: DRAW_NOTE });
  H.seed("closeout", "cl_rc1", { type: "doc", item: "Rehearsal closeout notes", responsible: "", due: H.days(5), done: false, notes: CL_NOTE });
  H.seed("events", "ev_rc1", { type: "inspection", title: "Rehearsal Footing Inspection", date: today, time: "", status: "done", notes: EV_NOTE, source: GMAIL });

  const b = await H.chromium.launch();
  const o = await login(b, "owner");
  const dialogs = []; o.on("dialog", (d) => { dialogs.push(d.message()); d.dismiss().catch(() => {}); });
  await openTab(o, "overview");
  await waitFor(async () => (await card(o, "rv_rc1").count()) === 1, 8000);
  await sleep(600);
  await card(o, "rv_rc1").screenshot({ path: H.SH + SHOT + "desktop-card-rfi.png" }).catch(() => {});
  await card(o, "rv_rc2").screenshot({ path: H.SH + SHOT + "desktop-card-bruin.png" }).catch(() => {});
  await o.locator("#v-overview .rvbox").screenshot({ path: H.SH + SHOT + "desktop-needs-your-call.png" }).catch(() => {});

  // ---------- card 1: question first, sections, numbered items split ----------
  const c1 = card(o, "rv_rc1");
  const order = await c1.evaluate((el) => [...el.children].map((x) => x.className));
  check("Card: the question comes right after the title, before the details", /rv-top/.test(order[0]) && /rv-q/.test(order[1]) && /rv-d/.test(order[2] || ""), order.join(" | "));
  check("…labelled 'What we need from you' and bold", /What we need from you/.test(await c1.locator(".rv-q .ubn-ql").textContent().catch(() => "")) &&
    Number(await c1.locator(".rv-q").evaluate((e) => getComputedStyle(e).fontWeight)) >= 600);
  const heads = await c1.locator(".ubn-h").allTextContents();
  check("Sections Facts, Assumptions, Opinion in that order", JSON.stringify(heads.map((h) => h.trim().toLowerCase())) === JSON.stringify(["facts", "assumptions", "opinion"]), heads.join(","));
  const facts = await c1.locator(".ubn-facts > ul > li").allInnerTexts();
  check("Facts split into short bullets: intro, (1), (2), asked, no reply, tracked, over-ex", facts.length === 7 && /^\(1\) arch sheets A2\.1\/A2\.2/.test(facts[1]) && /^\(2\) garage/.test(facts[2]), JSON.stringify(facts).slice(0, 400));
  check("…no bullet cut inside 'A2.1' or the 11 ft bracket", facts.every((f) => !/^\d|^1\/A/.test(f)) && facts.some((f) => /\(11 ft\)/.test(f)));
  check("Assumptions and Opinion one bullet each", (await c1.locator(".ubn-assumptions li").count()) === 1 && (await c1.locator(".ubn-opinion li").count()) === 1);
  const src1 = c1.locator(".ubn-srcs a.ilink");
  check("Source ↗ is a chip in the sources row", (await src1.count()) === 1 && /ubn-chip/.test(await src1.getAttribute("class")) && (await src1.getAttribute("href")) === GMAIL);
  const allText = (await c1.innerText()).replace(/\s+/g, " ");
  check("Nothing dropped: every fact word is still on the card", ["89'-0\"", "x-elev-hendricks.dwg", "S1-A/B/C", "through 12/6", "RFI-1", "footings/walls"].every((w) => allText.includes(w)), allText.slice(0, 200));

  // ---------- card 2: lowercase / dash headings, Source inside the text, hostile text ----------
  const c2 = card(o, "rv_rc2");
  const h2 = (await c2.locator(".ubn-h").allTextContents()).map((h) => h.trim().toLowerCase());
  check("'facts —' / 'assumptions:' (lowercase) still become sections", JSON.stringify(h2) === JSON.stringify(["facts", "assumptions", "opinion"]), h2.join(","));
  check("'Source: <link>' inside the text → an 'Email ↗' chip, no raw link text", (await c2.locator(".ubn-srcs a.ubn-chip", { hasText: "Email ↗" }).count()) === 1 && !/https?:\/\//.test(await c2.locator(".rv-d").innerText()));
  const t2 = await c2.innerText();
  check("Amounts and dates kept exactly ($321, 11/10/2026, ****8787)", ["$321 paid 11/10/2026", "****8787", "2797426"].every((w) => t2.includes(w)), t2.slice(0, 200));
  check("Hostile text stays text: no <img>, no javascript: link, no alert", (await c2.locator("img").count()) === 0 && /<img src=x onerror=alert\(1\)>/.test(t2) &&
    (await c2.locator('a[href^="javascript"]').count()) === 0 && dialogs.length === 0);

  // ---------- card 3: structured fields ----------
  const c3 = card(o, "rv_rc3");
  check("Structured item: the one-line summary shows under the question", (await c3.locator(".ubn-sum").innerText().catch(() => "")) === NEW.summary);
  const f3 = await c3.locator(".ubn-facts > ul > li").allInnerTexts();
  check("…facts from the facts[] field, labels bold", f3.length === 2 && (await c3.locator(".ubn-facts li > b").first().innerText()) === "Stone Ridge App 7:", JSON.stringify(f3));
  check("…the summary is not repeated from the detail text", (await c3.locator(".rv-d").innerText()).split(NEW.summary).length === 2);

  // ---------- the Needs Your Call buttons (owner 2026-12-10, src/hub/needs.ts; driven in needs-buttons.cjs) ----------
  await waitFor(async () => (await c3.locator("[data-ubnd]").count()) > 0, 6000);
  for (const [n, c] of [["RFI", c1], ["Bruin", c2], ["structured", c3]]) {
    const bl = (await c.locator(".rv-act button").allInnerTexts()).map((x) => x.trim());
    check(`Buttons on the ${n} card: Done – I fixed it, Update…, Ignore, Snooze until…`, ["Done – I fixed it", "Update…", "Ignore", "Snooze until…"].every((l) => bl.includes(l)), bl.join(" | "));
  }
  check("…the buttons come after the details (question first stays)", await c1.evaluate((el) => { const a = el.querySelector(".rv-act"), q = el.querySelector(".rv-q"); return !!a && !!q && !!(q.compareDocumentPosition(a) & Node.DOCUMENT_POSITION_FOLLOWING); }));
  await c2.locator('[data-ubnd="update"]').click(); await sleep(300);
  check("Update… opens an answer box under the Bruin card (question text kept as text)", (await c2.locator(".ubnd-panel .ubnd-ans").count()) >= 1 && (await c2.locator(".ubnd-panel img").count()) === 0);
  await c2.locator('[data-ubnd="close"]').click(); await sleep(200);
  check("…Cancel closes it, nothing stored", (await c2.locator(".ubnd-panel").count()) === 0 && H.row(`projects/${PROJ}/review/rv_rc2`).status === "open");

  // ---------- desktop: everything shown ----------
  check("Computer: every bullet visible, no 'Show more'", (await c1.locator(".ubn-x:visible").count()) === (await c1.locator(".ubn-x").count()) && !(await c1.locator(".ubn-more").isVisible().catch(() => false)));

  // ---------- record notes ----------
  await H.tab(o, "draws"); await sleep(600);
  const dn = o.locator("#v-draws .ubn-note").filter({ hasText: "Highmark 1691" });
  const dl = await dn.locator("li > b").allInnerTexts();
  check("Draw notes: one line per label, labels bold (Paid:, Proof:, File:)", JSON.stringify(dl) === JSON.stringify(["Paid:", "Proof:", "File:"]), dl.join(","));
  await dn.screenshot({ path: H.SH + SHOT + "desktop-draw-note.png" }).catch(() => {});
  await H.tab(o, "closeout"); await sleep(600);
  const cn = await o.locator("#v-closeout .ubn-note").filter({ hasText: "typo" }).locator("li > b").allInnerTexts();
  check("Closeout notes: 'Date fixed 12/03:' and 'File:' bold", JSON.stringify(cn) === JSON.stringify(["Date fixed 12/03:", "File:"]), cn.join(","));
  const st = JSON.stringify([H.row(`projects/${PROJ}/review/rv_rc1`), H.row(`projects/${PROJ}/review/rv_rc2`), H.row(`projects/${PROJ}/draws/draw_rc1`)].map((r) => r && (r.detail || r.notes)));
  check("Stored text unchanged (display only)", st === JSON.stringify([RFI.detail, BRUIN.detail, DRAW_NOTE]));

  // ---------- phone ----------
  const ph = await login(b, "owner", { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  ph.on("dialog", (d) => { dialogs.push(d.message()); d.dismiss().catch(() => {}); });
  await openTab(ph, "overview");
  const p1 = card(ph, "rv_rc1");
  await waitFor(async () => (await p1.locator(".ubn-more").count()) === 1, 8000);
  await p1.scrollIntoViewIfNeeded().catch(() => {});
  await p1.screenshot({ path: H.SH + SHOT + "phone-card-rfi.png" }).catch(() => {});
  await card(ph, "rv_rc2").screenshot({ path: H.SH + SHOT + "phone-card-bruin.png" }).catch(() => {});
  await card(ph, "rv_rc3").screenshot({ path: H.SH + SHOT + "phone-card-structured.png" }).catch(() => {});
  const shown = await p1.locator(".ubn-facts > ul > li:visible").count();
  check("Phone: long Facts folded to 3 bullets with 'Show more'", shown === 3 && await p1.locator(".ubn-more").isVisible(), String(shown));
  check("Phone: the card fits 390 px (no sideways scroll)", await ph.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
  await p1.locator(".ubn-more").click(); await sleep(250);
  check("…'Show more' opens every bullet, then reads 'Show less'", (await p1.locator(".ubn-facts > ul > li:visible").count()) === 7 && /Show less/.test(await p1.locator(".ubn-more").innerText()));
  await ph.mouse.click(5, 5).catch(() => {}); await sleep(800);
  await p1.screenshot({ path: H.SH + SHOT + "phone-card-rfi-open.png" }).catch(() => {});
  check("Phone: the card's buttons wrap inside 390 px", await p1.evaluate((c) => { const r = c.getBoundingClientRect(); return [...c.querySelectorAll(".rv-act button")].length >= 4 && [...c.querySelectorAll(".rv-act button")].every((x) => x.getBoundingClientRect().right <= r.right + 1); }));
  check("Phone: the question stays first and bold", /What we need from you/.test(await p1.locator(".rv-q").textContent().catch(() => "")));

  check("No page errors", !o.errs.length && !ph.errs.length, [...o.errs, ...ph.errs].join(" | ").slice(0, 300));
  cleanup();
  await b.close();
  done();
})().catch((e) => { console.error(e); cleanup(); process.exit(1); });
