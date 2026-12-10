// Rehearsal: readable notes and photos on the Project Hub (owner requests 2026-12-08; src/hub/notes.ts).
//  - A long "Needs Your Call" detail shows as a short list: bold labels, link chips (Email ↗ with the office-only tip,
//    QuickBooks ↗), Facts / Opinion as section headings (since 12/09, see review-cards.cjs); record text never adds HTML
//    (an <img onerror> string stays text).
//  - An invoice's Notes box gets a "Sources" row with one chip per link (de-duplicated) and the attachments' source links.
//  - Every record type opens with its files listed and an "Open ↗" link: invoices, estimates, documents, draws and change
//    orders (draws / change orders are money: field staff don't get them at all).
//  - A site photo whose file is missing is tried again, then becomes a "Photo not available yet" tile with
//    "Open in Dropbox ↗"; no broken image is left.
// Made-up data only (rv_rn*, *_rn* records), removed at the end.
const H = require("./hub-helpers.cjs");
const { PROJ, sleep, waitFor, openTab, login } = H;
const { check, done } = H.suite("readable-notes");
const hex = () => [...Array(32)].map(() => "0123456789abcdef"[Math.floor(Math.random() * 16)]).join("");
const today = H.days(0);
const GMAIL = "https://mail.google.com/mail/?authuser=office@example.test#all/18c0rehearsal";
const QBO = "https://app.qbo.intuit.com/app/bill?txnId=12007";
const DBX = "https://www.dropbox.com/scl/fi/rehearsal/photo.jpg?dl=0", DBX_DAY = "https://www.dropbox.com/sh/rehearsal-day";
const DETAIL = `Facts (225 N Willow Draw Twenty Three, dated 12/04/2026, $274,930.94; package from Nicole 12/03 Rehearsal: ${GMAIL}): • Math: the 24 priced lines add to $274,930.94 • Missing: Baja's Drywall INV089, $495.00 (${QBO}) <img src=x onerror=alert(1)> • Job to confirm: which building the drywall was for • Opinion: looks ready once the bill is attached`;
const FILE_INV = hex(), FILE_EST = hex(), FILE_DOC = hex(), FILE_DRAW = hex(), FILE_CO = hex(), MISSING = hex();
// the missing photo is broken on purpose (it must turn into the "Photo not available yet" tile): only that one file is
// exempt from the broken-file guard; every other picture and /_blob link in this suite is still checked
require("./media-guard.cjs").allow("/_blob/" + MISSING);
const att = (id, name, extra = {}) => ({ id, name, url: "/_blob/" + id, contentType: "application/pdf", size: 1234, source: "https://mail.google.com/mail/?authuser=office@example.test#all/" + name.replace(/\W/g, ""), ...extra });
// switch tabs inside the page (a second goto to /hub#tab only changes the hash and doesn't reload)
const go = async (p, t) => { await H.tab(p, t); await p.waitForSelector(`#v-${t}:not([hidden])`, { timeout: 8000 }).catch(() => {}); await sleep(600); };
const MINE = { review: "rv_rn1", invoices: "inv_rn1", estimates: "est_rn1", documents: "doc_rn1", draws: "draw_rn1", changeOrders: "co_rn1", photos: "ph_rn1" };
const cleanup = () => { for (const [c, id] of Object.entries(MINE)) H.wipe(c, `doc_id = '${id}'`); };

(async () => {
  cleanup();
  H.seed("review", "rv_rn1", { kind: "draw", title: "Rehearsal: Draw 23 package", amount: 274930.94, detail: DETAIL, source: GMAIL, status: "open", rank: 1, createdAt: new Date().toISOString() });
  H.seed("invoices", "inv_rn1", { vendor: "Rehearsal Notes Supply", invoiceNo: "RN-1", amount: 495, invoiceDate: today, dueDate: H.days(30), category: "",
    notes: `See ${QBO} and the email ${GMAIL}. Again: ${QBO}.`, attachments: [att(FILE_INV, "Invoice RN-1.pdf", { kind: "invoice" }), { id: hex(), name: "bad.pdf", url: "javascript:alert(1)", kind: "invoice", source: "javascript:alert(2)" }], createdAt: new Date().toISOString() });
  H.seed("estimates", "est_rn1", { vendor: "Rehearsal Notes Estimate", type: "Proposal", number: "E-RN", amount: 900, date: today, status: "open", attachments: [att(FILE_EST, "Proposal RN.pdf", { kind: "estimate" })] });
  H.seed("documents", "doc_rn1", { title: "Rehearsal notes drawing", type: "plans", discipline: "", rev: "1", status: "current", date: today, attachments: [att(FILE_DOC, "Sheet A1.pdf", { kind: "file" })] });
  H.seed("draws", "draw_rn1", { number: 923, status: "submitted", requestedDate: today, requestedAmount: 1000, notes: "Package: " + GMAIL, attachments: [att(FILE_DRAW, "Draw 923 package.pdf")] });
  H.seed("changeOrders", "co_rn1", { number: "923", description: "Rehearsal notes CO", status: "identified", identified: today, amount: 10, notes: "", attachments: [att(FILE_CO, "CO 923 backup.pdf")] });
  H.seed("photos", "ph_rn1", { date: "2026-12-07", building: "Rehearsal block", count: 2, folderUrl: DBX_DAY, thumbs: [{ f: "/_blob/" + MISSING, name: "missing.jpg", url: DBX }] });

  const b = await H.chromium.launch();
  const o = await login(b, "owner");
  const dialogs = []; o.on("dialog", (d) => { dialogs.push(d.message()); d.dismiss().catch(() => {}); });

  // ---------- Needs Your Call ----------
  await openTab(o, "overview");
  const rv = o.locator(`#v-overview [data-rv="projects/${PROJ}/review/rv_rn1"]`);
  await waitFor(async () => (await rv.locator(".ubn-lines").count()) === 1, 8000);
  // since 2026-12-09 (review-cards.cjs): "Facts" / "Opinion" are section headings; the bracket after "Facts" and each
  // " • " bullet are lines of the Facts section
  const lines = await rv.locator(".ubn-facts > .ubn-lines > li").allInnerTexts();
  check("Detail shows as a list, one line per bullet (Facts: bracket split at ';' + 3 bullets; Opinion: 1)", lines.length === 5 && (await rv.locator(".ubn-opinion li").count()) === 1, JSON.stringify(lines).slice(0, 300));
  const bold = await rv.locator(".ubn-lines > li > b").allInnerTexts();
  const heads = (await rv.locator(".ubn-h").allTextContents()).map((h) => h.trim());
  check("…with the labels in bold (Math:, Missing:, Job to confirm:) and the Facts / Opinion headings", ["Math:", "Missing:", "Job to confirm:"].every((x) => bold.includes(x)) && heads.join() === "Facts,Opinion", bold.join(" | ") + " / " + heads.join());
  const email = rv.locator(".ubn-lines a.ubn-chip", { hasText: "Email ↗" });
  check("Gmail link → an 'Email ↗' chip with the office-only tip", (await email.count()) === 1 && /Ricky's mailbox — office only/.test(await email.getAttribute("title")) && (await email.getAttribute("href")) === GMAIL);
  const qb = rv.locator(".ubn-lines a.ubn-chip", { hasText: "QuickBooks ↗" });
  check("QuickBooks link → a 'QuickBooks ↗' chip that opens the bill", (await qb.count()) === 1 && (await qb.getAttribute("href")) === QBO && (await qb.getAttribute("target")) === "_blank");
  const raw = await rv.locator(".rv-d").innerText();
  check("No raw link text left in the detail", !/https?:\/\//.test(raw), raw.slice(0, 200));
  check("The <img onerror> text stays text: no element added, no alert", (await rv.locator(".rv-d img").count()) === 0 && /<img src=x onerror=alert\(1\)>/.test(raw) && dialogs.length === 0);
  // computers show every line; phones fold long sections behind "Show more" (checked in review-cards.cjs at 390 px)
  check("Computer: every line shows, no 'Show more'", (await rv.locator(".ubn-sec > .ubn-lines > li:visible").count()) === 6 && !(await rv.locator("button.ubn-more").isVisible().catch(() => false)));
  check("The Source link is still there", (await rv.locator("a.ilink", { hasText: "Source" }).count()) === 1);
  check("Stored detail unchanged (display only)", (H.row(`projects/${PROJ}/review/rv_rn1`) || {}).detail === DETAIL);

  // ---------- Sources under Notes + files on every record type ----------
  await go(o, "invoices");
  await H.ledger(o); await o.locator(`#inv-body tr[data-open="inv_rn1"]`).click(); await sleep(600);
  await o.locator("#i-more > summary").click().catch(() => {}); await sleep(200);
  const src = o.locator("#modal .ubn-src");
  const chips = await src.locator("a.ubn-chip").evaluateAll((as) => as.map((a) => [a.textContent, a.getAttribute("href")]));
  check("Invoice notes: a 'Sources' row right under the Notes box", (await o.locator("#i-notes + .ubn-src").count()) === 1 && /Sources/.test(await src.innerText()));
  check("…one chip per link, de-duplicated (QuickBooks once, Email once) + the attachment's source", chips.length === 3 && chips.filter((c) => c[0] === "QuickBooks ↗").length === 1 && chips.filter((c) => c[0] === "Email ↗").length === 2, JSON.stringify(chips));
  check("…no chip for a javascript: source", !chips.some((c) => /^javascript:/i.test(c[1] || "")));
  await o.fill("#i-notes", "Only https://drive.google.com/file/d/rehearsal/view now"); await sleep(200);
  check("…updates while typing (Drive ↗)", (await src.locator("a.ubn-chip", { hasText: "Drive ↗" }).count()) === 1 && (await src.locator("a.ubn-chip", { hasText: "QuickBooks ↗" }).count()) === 0);
  const invOpen = await o.locator("#modal a.ubn-open").evaluateAll((as) => as.map((a) => a.getAttribute("href")));
  check("Invoice: its file opens with 'Open ↗' (/_blob/…), the javascript: one is defused to #", invOpen.includes("/_blob/" + FILE_INV) && invOpen.includes("#") && !invOpen.some((h) => /^javascript:/i.test(h)), JSON.stringify(invOpen));
  await o.keyboard.press("Escape"); await sleep(300);
  check("Cancel didn't change the invoice's notes", /Again:/.test((H.row(`projects/${PROJ}/invoices/inv_rn1`) || {}).notes || ""));

  const opened = async (tabName, sel, file) => {
    await go(o, tabName); await o.locator(sel).first().click(); await sleep(700);
    const ok = (await o.locator(`#modal a.ubn-open[href="/_blob/${file}"]`).count()) === 1;
    await o.keyboard.press("Escape"); await sleep(300); return ok;
  };
  check("Estimate: its file shows with 'Open ↗'", await opened("estimates", `tr[data-open-est="est_rn1"]`, FILE_EST));
  check("Document: its file shows with 'Open ↗'", await opened("documents", `tr[data-open-doc="doc_rn1"]`, FILE_DOC));
  check("Change order: its file shows with 'Open ↗'", await opened("changes", `#v-changes tr[data-open-co="co_rn1"]`, FILE_CO));
  await go(o, "draws"); await o.locator(`[data-edit-draw="draw_rn1"]`).click(); await sleep(700);
  check("Draw: its file shows with 'Open ↗'", (await o.locator(`#modal a.ubn-open[href="/_blob/${FILE_DRAW}"]`).count()) === 1);
  const dchips = await o.locator("#d-notes + .ubn-src a.ubn-chip").allInnerTexts();
  check("Draw notes: Sources shows the email once (notes + attachment source are different emails → 2)", dchips.filter((t) => t === "Email ↗").length === 2, dchips.join(","));
  await o.keyboard.press("Escape"); await sleep(300);

  // ---------- missing photo ----------
  await go(o, "photos");
  const day = o.locator(`.phday[data-key="ph-ph_rn1"]`);
  const tile = await waitFor(async () => (await day.locator(".ubn-miss").count()) === 1, 9000, 300);
  check("Missing photo: retried, then a 'Photo not available yet' tile", !!tile && /Photo not available yet/.test(await day.locator(".ubn-miss").innerText().catch(() => "")));
  check("…with 'Open in Dropbox ↗' to the photo's own Dropbox link", (await day.locator(".ubn-miss a.ubn-chip").getAttribute("href").catch(() => "")) === DBX);
  check("…the tile has the thumbnail's size (4:3 grid cell)", await day.locator(".ubn-miss").evaluate((t) => { const r = t.getBoundingClientRect(); return r.width > 60 && Math.abs(r.width / r.height - 4 / 3) < 0.15; }).catch(() => false));
  const broken = await o.evaluate(() => [...document.querySelectorAll("#v-photos img")].filter((i) => i.complete && i.naturalWidth === 0).length);
  check("No broken image left in Site Photos", broken === 0, String(broken));

  // ---------- field: money records stay office-only ----------
  const f = await login(b, "field");
  check("Field: reads no draws or change orders (their files stay office-only)", H.noRows(await H.apiRead(f, `projects/${PROJ}/draws`)) && H.noRows(await H.apiRead(f, `projects/${PROJ}/changeOrders`)));

  check("No page errors", !o.errs.length && !f.errs.length, [...o.errs, ...f.errs].join(" | ").slice(0, 300));
  await o.screenshot({ path: H.SH + "readable-notes.png" }).catch(() => {});
  // Project facts (0047): the card reads as a short list on a phone; Older notes keep the old text as plain text (an
  // <img onerror> string in it stays text) and wrap instead of running off the screen
  const FOX = "projects/150-fox-farm", fox0 = H.row(FOX);
  const HOSTILE = '<img src=x onerror="window.__rnFacts=1"> ' + "made-up old paragraph ".repeat(40);
  H.sql(`update hub_docs set data = data || ${H.lit(JSON.stringify({ notesArchive: { text: HOSTILE, from: "address", savedAt: today, moved: ["Moved: <b>bold?</b> made up"] } }))}::jsonb where company_id = '${H.CO_ID}' and path = '${FOX}'`);
  try {
    const ph = await login(b, "owner", { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    await ph.evaluate(() => localStorage.setItem("ubp-project", "150-fox-farm")); await ph.reload(); await sleep(2500);
    await openTab(ph, "overview");
    await ph.locator("#ub-facts > summary").click(); await sleep(300);
    await ph.locator("#ub-facts .ub-folder summary").click(); await sleep(300);
    const st = await ph.evaluate(() => { const c = document.getElementById("ub-facts"), pre = c && c.querySelector(".ub-folder pre");
      return { rows: c ? c.querySelectorAll(".ub-fr").length : 0, labels: c ? [...c.querySelectorAll("dt")].map((x) => x.textContent) : [], wide: document.documentElement.scrollWidth - innerWidth,
        pre: pre ? pre.scrollWidth - pre.clientWidth : -1, img: !!(c && c.querySelector(".ub-folder img")), b: !!(c && c.querySelector(".ub-folder li b")), fired: !!window.__rnFacts }; });
    check("Project facts on a phone: labelled rows (Owner / contact, Contract, Permits …)", st.rows >= 4 && st.labels.some((x) => /Owner/.test(x)) && st.labels.some((x) => /Permits/.test(x)), JSON.stringify(st.labels));
    check("Older notes wrap on a phone (no sideways scrolling)", st.wide <= 1 && st.pre <= 1, JSON.stringify(st));
    check("Older notes: record text never adds HTML (img / bold stay text)", !st.img && !st.b && !st.fired, JSON.stringify(st));
    await ph.close();
  } finally { H.sql(`update hub_docs set data = ${H.lit(JSON.stringify(fox0))}::jsonb where company_id = '${H.CO_ID}' and path = '${FOX}'`); }

  cleanup();
  await b.close();
  done();
})().catch((e) => { console.error(e); cleanup(); process.exit(1); });
