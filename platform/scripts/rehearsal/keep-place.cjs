// Rehearsal: long lists keep the person's place and every press registers (owner 2026-12-23; src/hub/keep.ts).
//  "if I scroll down to say like the 70th … and I mark it complete … it should be where I was"; "if I press it, it needs
//  to actually work, not, sometimes work".
//  - Needs Your Call and the punch list (board, By location; computer and phone) with 100 made-up items each: finish the
//    70th, or open it and come back, and the next one is where the finished one was.
//  - A change from someone else redraws the list: the place stays; a press held across that redraw still counts.
//  - One press on the circle finishes a punch item (saved, with Undo); so does the button at the foot of an open item.
//  - A slow connection: the list answers the press at once. Reduce Motion: nothing moves.
// Made-up data only (rv_kp*, kp_* records), removed at the end.
const H = require("./hub-helpers.cjs");
const { PROJ, sleep, waitFor, login } = H;
// the Hub reads its #section only when it loads, so start from another page
const openTab = async (p, t) => { await p.goto(H.BASE + "/projects"); await H.openTab(p, t); };
const { check, done } = H.suite("keep-place");
const N = 100, id3 = (i) => String(i).padStart(3, "0");
const RV = (i) => `projects/${PROJ}/review/rv_kp${id3(i)}`, PI = (i) => "kp_" + id3(i);
const cleanup = () => { H.wipe("review", "doc_id like 'rv_kp%'"); H.wipe("punch", "doc_id like 'kp_%'"); H.sql(`delete from hub_docs where path like 'projects/150-fox-farm/review/rv_kp%'`); };
const seedOther = () => H.sql(`insert into hub_docs(company_id, path, parent, doc_id, data, money, version) select company_id, replace(path, '${PROJ}', '150-fox-farm'), replace(parent, '${PROJ}', '150-fox-farm'), doc_id, data, money, 0 from hub_docs where path like 'projects/${PROJ}/review/rv_kp%'`);
const seedPunch = () => { for (let i = 1; i <= N; i++) H.seed("punch", PI(i), { title: `Keep place item ${id3(i)}`, status: "todo", location: i <= 50 ? "KP Attic" : "KP Basement", order: 1000 + i, createdAt: new Date().toISOString(), activity: [], comments: [] }); };
const seedNeeds = () => { for (let i = 1; i <= N; i++) H.seed("review", "rv_kp" + id3(i), { kind: "issue", rank: 2, status: "open", createdAt: new Date(Date.now() - i * 1000).toISOString(), title: `Keep place question ${id3(i)}`, question: "Made up?", vendor: `KP Vendor ${id3(i)}`, ref: "KP-" + i, amount: i, ...(i === 75 ? { needsNote: true } : {}) }); };

const top = (p, sel) => p.evaluate((s) => { const e = document.querySelector(s); return e ? Math.round(e.getBoundingClientRect().top) : null; }, sel);
const near = (a, b, by = 6) => a !== null && b !== null && Math.abs(a - b) <= by;
// put the list where a person would have scrolled it (set directly; the real wheel is in edges()), with item `sel` about 120 px below the list's top
async function scrollTo(p, sel, box) {
  await p.evaluate(([s, b]) => { const e = document.querySelector(s), c = b && document.querySelector(b); const inner = c && c.scrollHeight > c.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(c).overflowY);
    if (inner) { c.scrollIntoView({ block: "center", behavior: "instant" }); c.scrollTop += e.getBoundingClientRect().top - c.getBoundingClientRect().top - 60; } else window.scrollBy({ top: e.getBoundingClientRect().top - 260, behavior: "instant" }); }, [sel, box]);
  await sleep(350);
}
const rvSel = (i) => `#v-overview [data-rv="${RV(i)}"]`, rvBox = "#v-overview .rvs";
const pcSel = (i) => `#v-punch [data-p-open="${PI(i)}"]`, colBox = '#v-punch [data-p-col="todo"] .pcol-b';
// Playwright scrolls a control into view before pressing it; do that first, so the measuring starts where the person presses
const reach = async (p, sel) => { await p.locator(sel).first().scrollIntoViewIfNeeded({ timeout: 4000 }).catch(() => {}); await sleep(250); };
const press = async (p, sel, touch) => { const l = p.locator(sel).first(); if (touch) await l.tap({ timeout: 4000 }); else await l.click({ timeout: 4000 }); };
const stat = (i) => (H.row(`projects/${PROJ}/punch/${PI(i)}`) || {}).status;

// a real second person (Oscar in the office) saves through the app, so the change reaches open pages the normal way
let office = null;
const colleague = async (b, path, data) => { if (!office) office = await login(b, "office"); const x = await H.apiWrite(office, path, "merge", data); if (x.status !== 200) throw new Error("the colleague's save was refused: " + JSON.stringify(x).slice(0, 200)); };
async function lists(b, name, opts, touch) {
  const p = await login(b, "owner", opts);
  await p.addInitScript(() => { window.__buzz = []; try { Object.defineProperty(navigator, "vibrate", { configurable: true, value: (x) => { window.__buzz.push(x); return true; } }); } catch (e) {} });

  // ---------- Needs Your Call ----------
  await openTab(p, "overview"); await p.waitForSelector(rvSel(70), { timeout: 15000 }); await sleep(800);
  await scrollTo(p, rvSel(70), rvBox); await reach(p, `${rvSel(70)} [data-ubnd="done"]`);
  let was = await top(p, rvSel(70)), wasY = await p.evaluate(() => scrollY);
  await press(p, `${rvSel(70)} [data-ubnd="done"]`, touch);
  await p.waitForSelector(rvSel(70), { state: "detached", timeout: 6000 }).catch(() => {}); await sleep(500);
  let now = await top(p, rvSel(71));
  check(`${name}: Needs Your Call: finish the 70th, the 71st takes its place`, near(was, now), `${was} → ${now}`);
  check(`${name}: Needs Your Call: the page itself didn't move`, near(wasY, await p.evaluate(() => scrollY)));
  check(`${name}: finishing gives a short buzz where the phone supports it`, (await p.evaluate(() => window.__buzz.length)) > 0);
  // someone else's change arrives
  was = await top(p, rvSel(75)); await colleague(b, RV(3), { status: "ignored", resolution: "dismissed" });
  const came = await p.waitForSelector(rvSel(3), { state: "detached", timeout: 15000 }).then(() => true, () => false); await sleep(400);
  now = await top(p, rvSel(75));
  check(`${name}: Needs Your Call: someone else closes one above, the place stays`, came && near(was, now), `${was} → ${now}`);
  // to another section and back
  was = await top(p, rvSel(75));
  await p.evaluate(() => document.querySelector('.side-btn[data-tab="documents"]').click()); await sleep(500);
  await p.evaluate(() => document.querySelector('.side-btn[data-tab="overview"]').click()); await sleep(900);
  now = await top(p, rvSel(75));
  check(`${name}: Needs Your Call: another section and back, same place`, near(was, now), `${was} → ${now}`);
  // text being typed survives someone else's change
  const note = await p.evaluate((s) => { const n = document.querySelector(s + " .rv-note"); if (!n) return false; n.focus(); n.value = "half an answer"; n.dispatchEvent(new Event("input", { bubbles: true })); return true; }, rvSel(75));
  await p.evaluate(() => window.__hubAPI.render()); await sleep(200);
  check(`${name}: a half-typed answer and the cursor survive a redraw`, note && await p.evaluate((s) => { const n = document.querySelector(s + " .rv-note"); return n.value === "half an answer" && document.activeElement === n; }, rvSel(75)));

  // ---------- the list redraws while the finger is down ----------
  await reach(p, `${rvSel(74)} [data-ubnd="done"]`);
  const held = await p.evaluate(async (s) => { const b0 = document.querySelector(s + ' [data-ubnd="done"]'), r = b0.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }, rvSel(74));
  await p.mouse.move(held.x, held.y); await p.mouse.down(); await p.evaluate(() => window.__hubAPI.render()); await sleep(60); await p.mouse.up();
  check(`${name}: a press held while the list redraws still counts`, !!(await waitFor(() => (H.row(RV(74)) || {}).status === "done", 6000)), (H.row(RV(74)) || {}).status);

  // ---------- punch list board ----------
  await openTab(p, "punch"); await p.waitForSelector(pcSel(70), { timeout: 15000 }); await sleep(500);
  await scrollTo(p, pcSel(70), colBox); was = await top(p, pcSel(70));
  await press(p, `${pcSel(70)} .pcard-t`, touch); await p.waitForSelector("#pdrawer.open", { timeout: 5000 }).catch(() => {}); await sleep(400);
  await press(p, "#pdrawer [data-p-close]", touch); await sleep(600);
  now = await top(p, pcSel(70));
  check(`${name}: punch board: open the 70th and close it, same place`, near(was, now), `${was} → ${now}`);
  const circle = await p.locator(`${pcSel(70)} [data-p-done]`).count();
  check(`${name}: punch board: every card has a finish circle`, circle === 1);
  if (circle) {
    await press(p, `${pcSel(70)} [data-p-done]`, touch); await sleep(900);
    now = await top(p, pcSel(71));
    check(`${name}: punch board: one press finishes the 70th, the 71st takes its place`, near(was, now), `${was} → ${now}`);
    check(`${name}: punch board: saved as Done`, !!(await waitFor(() => stat(70) === "done", 6000)), stat(70));
    await press(p, "#ubnd-toast [data-ubnd-undo]", touch).catch(() => {});
    check(`${name}: punch board: Undo puts it back`, !!(await waitFor(() => stat(70) === "todo", 6000)), stat(70));
    await sleep(500);
    // from inside the open item
    await scrollTo(p, pcSel(60), colBox); was = await top(p, pcSel(60));
    await press(p, `${pcSel(60)} .pcard-t`, touch); await sleep(500); await press(p, "#pdrawer [data-p-done]", touch); await sleep(900);
    now = await top(p, pcSel(61));
    check(`${name}: open item: Mark complete saves, closes and returns to the place`, near(was, now) && !(await p.locator("#pdrawer.open").count()) && !!(await waitFor(() => stat(60) === "done", 6000)), `${was} → ${now}, ${stat(60)}`);
  }

  // ---------- By location (the page itself scrolls) ----------
  await p.evaluate(() => document.querySelector('[data-p-view="loc"]').click()); await sleep(500);
  await scrollTo(p, pcSel(80)); await reach(p, `${pcSel(80)} .pchk`); was = await top(p, pcSel(80));
  await press(p, `${pcSel(80)} .pchk`, touch); await sleep(1000);
  now = await top(p, pcSel(81));
  check(`${name}: by location: one press finishes the 80th, the 81st takes its place`, near(was, now) && !!(await waitFor(() => stat(80) === "done", 6000)), `${was} → ${now}, ${stat(80)}`);
  await scrollTo(p, pcSel(40)); await reach(p, `${pcSel(40)} .prow-t`); was = await top(p, pcSel(40));
  await press(p, `${pcSel(40)} .prow-t`, touch); await sleep(500); await press(p, "#pdrawer [data-p-close]", touch); await sleep(500);
  now = await top(p, pcSel(40));
  check(`${name}: by location: open and close, same place`, near(was, now), `${was} → ${now}`);

  // ---------- slow connection ----------
  await p.route("**/api/hub/write", async (r) => { await sleep(3000); await r.continue().catch(() => {}); });
  const t0 = Date.now(); await press(p, `${pcSel(41)} .pchk`, touch);
  await p.waitForFunction((s) => { const r = document.querySelector(s); return r && r.classList.contains("is-done"); }, pcSel(41), { timeout: 2500 }).catch(() => {});
  const took = Date.now() - t0; check(`${name}: slow connection: the list answers within a second`, took < 1000, took + " ms");
  await sleep(3500); await p.unroute("**/api/hub/write");
  await p.evaluate(() => { const b = document.querySelector('[data-p-view="board"]'); if (b) b.click(); });
  check(`${name}: no page errors`, p.errs.length === 0, p.errs.slice(0, 2).join(" | "));
  await p.screenshot({ path: H.SH + `keep-place-${touch ? "phone" : "desktop"}.png` });
  await p.context().close();
}

// what an independent review found (2026-12-23): a double press, two projects, the keyboard, Today, a gliding list, unsent text, Undo
async function edges(b) {
  const p = await login(b, "owner"), at = async (sel) => { const r = await p.locator(sel).first().boundingBox(); return [r.x + r.width / 2, r.y + r.height / 2]; };
  const openCount = (kind) => Number(H.sql(`select count(*) from hub_docs where path like 'projects/${PROJ}/${kind === "rv" ? "review/rv_kp" : "punch/kp_"}%' and data->>'status' = 'done'`));
  const doubles = async (label, sel, kind) => { for (const gap of [150, 400, 650]) { const before = openCount(kind); const [x, y] = await at(sel()); await p.mouse.click(x, y); await sleep(gap); await p.mouse.click(x, y); await sleep(1800);
    check(`Double press ${gap} ms apart finishes one: ${label}`, openCount(kind) === before + 1, `${openCount(kind) - before} finished`); } 
    const before = openCount(kind); const [x, y] = await at(sel()); await p.mouse.click(x, y); await sleep(1500); await p.mouse.click(x, y); await sleep(1800);
    check(`Two meant presses 1.5 s apart finish two: ${label}`, openCount(kind) === before + 2, `${openCount(kind) - before} finished`); };
  await openTab(p, "overview"); await p.waitForSelector(rvSel(20)); await scrollTo(p, rvSel(20), rvBox); await reach(p, `${rvSel(20)} [data-ubnd="done"]`);
  const firstOpen = (box, sel) => p.evaluate(([b, s]) => { const c = document.querySelector(b), a = c.getBoundingClientRect().top; return [...c.querySelectorAll(s)].find((n) => n.getBoundingClientRect().top > a + 40).closest("[data-rv],[data-p-open]").getAttribute(s.includes("ubnd") ? "data-rv" : "data-p-open"); }, [box, sel]);
  let id = await firstOpen(rvBox, '[data-ubnd="done"]'); let n0 = Number(id.slice(-3)); let k = 0;
  const nextRv = () => { while ((H.row(RV(n0 + k)) || {}).status !== "open") k++; return `${rvSel(n0 + k)} [data-ubnd="done"]`; };
  await doubles("Needs Your Call", nextRv, "rv");

  // one project's place is not another's
  await scrollTo(p, rvSel(60), rvBox); await p.evaluate(() => window.__ubNeedsNav.openProject("150-fox-farm")); await p.waitForSelector('#v-overview [data-rv*="150-fox-farm/review/rv_kp"]', { timeout: 15000 }); await sleep(1500);
  check("Another project's list opens at its own top", (await p.evaluate((s) => document.querySelector(s).scrollTop, rvBox)) === 0, String(await p.evaluate((s) => document.querySelector(s).scrollTop, rvBox)));

  await p.evaluate((x) => localStorage.setItem("ubp-project", x), PROJ);
  await openTab(p, "punch"); await p.waitForSelector(pcSel(30)); await sleep(500); await scrollTo(p, pcSel(30), colBox);
  let m = 30; const nextPc = () => { while (stat(m) === "done") m++; return `${pcSel(m)} [data-p-done]`; };
  await doubles("punch board", nextPc, "kp");
  // the keyboard
  let sel = nextPc(), kid = m; await p.locator(sel).focus(); await p.keyboard.press("Space");
  check("Keyboard: Space on the circle finishes the item", !!(await waitFor(() => stat(kid) === "done", 5000)), stat(kid)); await sleep(700);
  check("Keyboard: then the next circle has the focus", (await p.evaluate(() => (document.activeElement.getAttribute("data-p-done") || ""))) === PI(kid + 1));
  // text typed but not sent goes along with Mark complete
  sel = nextPc(); const cid = m; await p.locator(`${pcSel(cid)} .pcard-t`).click(); await sleep(500); await p.fill("#pdrawer [data-p-comment]", "Painted twice"); await p.fill("#pdrawer [data-p-ciadd]", "Check in daylight"); await p.locator("#pdrawer .ubk-bar [data-p-done]").click();
  await waitFor(() => stat(cid) === "done", 5000); const d = H.row(`projects/${PROJ}/punch/${PI(cid)}`) || {};
  check("Mark complete keeps the comment and step that weren't sent yet", d.status === "done" && (d.comments || []).some((c) => c.text === "Painted twice" && c.who) && (d.checklist || []).some((c) => c.t === "Check in daylight"), JSON.stringify([d.status, d.comments, d.checklist]).slice(0, 160));
  // Undo never overwrites a newer change
  await sleep(1500); sel = nextPc(); const uid = m; await colleague(b, `projects/${PROJ}/punch/${PI(99)}`, { priority: "low" }); /* signs in first: Undo is only there for 8 s */ await p.locator(sel).click(); await waitFor(() => stat(uid) === "done", 5000); await sleep(400); await colleague(b, `projects/${PROJ}/punch/${PI(uid)}`, { status: "doing" }); await p.evaluate(() => dispatchEvent(new Event("focus"))); /* the page looks for news now, instead of in up to 10 s (Undo lasts 8) */
  const came = await p.waitForSelector(`#v-punch [data-p-col="doing"] [data-p-open="${PI(uid)}"]`, { timeout: 7000 }).then(() => true, () => false); if (came) await p.locator("#ubnd-toast [data-ubnd-undo]").click({ timeout: 1500 }).catch(() => {}); await sleep(1500);
  check("Undo leaves a colleague's newer change alone", came && stat(uid) === "doing" && /was changed since/.test(await p.locator("#ubnd-toast").innerText()), `${came} ${stat(uid)}`);

  // a gliding list doesn't hold news back for long (real wheel)
  await p.evaluate(() => document.querySelector('[data-p-view="loc"]').click()); await sleep(600); await p.mouse.move(640, 500);
  await p.evaluate(() => { window.__drawn = 0; new MutationObserver(() => { window.__drawn = window.__drawn || performance.now(); }).observe(document.querySelector("#v-punch"), { childList: true }); });
  await p.evaluate(() => { window.__felt = 0; addEventListener("wheel", () => { window.__felt = 1; }, { once: true, passive: true }); }); await p.mouse.wheel(0, 120); await p.waitForFunction(() => window.__felt, null, { polling: 5 }); /* the wheel call returns before the page has felt it */ const t1 = await p.evaluate(() => { const t = performance.now(); window.__hubAPI.render(); return t; }); const early = await p.evaluate(() => window.__drawn);
  for (let i = 0; i < 55; i++) { await p.mouse.wheel(0, i % 2 ? 60 : -40); await sleep(70); }
  const waited = await p.evaluate((t) => window.__drawn ? window.__drawn - t : -1, t1); check("A redraw waits while the wheel turns, but at most about 3 seconds", early === 0 && waited > 60 && waited < 3400, `${Math.round(waited)} ms`);

  // Today pressed on All Projects goes to the top
  await p.evaluate(() => document.querySelector("#top-home").click()); await p.waitForSelector("#v-company [data-rv]", { timeout: 15000 }); await sleep(1500);
  await p.evaluate(() => window.scrollTo({ top: 900, behavior: "instant" })); await sleep(400); const y1 = await p.evaluate(() => scrollY); await p.evaluate(() => document.querySelector("#top-home").click()); await sleep(1800);
  check("Today pressed again goes to the top", y1 > 500 && (await p.evaluate(() => scrollY)) < 5, `${y1} → ${await p.evaluate(() => scrollY)}`);
  check("Edges: no page errors", p.errs.length === 0, p.errs.slice(0, 2).join(" | ")); await p.context().close();
}

(async () => {
  cleanup(); seedPunch(); seedNeeds();
  const b = await H.chromium.launch();
  const only = process.env.KEEP_ONLY || "";   // computer | phone | edges | rest
  try {
    if (!only || only === "computer") await lists(b, "Computer", {}, false);
    cleanup(); seedPunch(); seedNeeds();
    if (!only || only === "phone") await lists(b, "Phone", { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }, true);

    if (!only || only === "edges") { cleanup(); seedPunch(); seedNeeds(); seedOther(); await edges(b); }
    if (only && only !== "rest") return;
    // ---------- Reduce Motion ----------
    cleanup(); seedPunch();
    const p = await login(b, "owner", { reducedMotion: "reduce" });
    await p.addInitScript(() => { window.__moves = 0; const a = Element.prototype.animate; Element.prototype.animate = function (k) { if (JSON.stringify(k).includes("translate") || JSON.stringify(k).includes("scale")) window.__moves++; return a.apply(this, arguments); }; });
    await openTab(p, "punch"); await p.waitForSelector(pcSel(20)); await scrollTo(p, pcSel(20), colBox); const was = await top(p, pcSel(20));
    const has = await p.locator(`${pcSel(20)} [data-p-done]`).count(); if (has) await press(p, `${pcSel(20)} [data-p-done]`); await sleep(800);
    check("Reduce Motion: nothing slides, the place is kept", !!has && (await p.evaluate(() => window.__moves)) === 0 && near(was, await top(p, pcSel(21))));

    // ---------- All Projects ----------
    cleanup(); seedNeeds();
    const c = await login(b, "owner"); await c.goto(H.BASE + "/projects"); await c.evaluate(() => localStorage.setItem("ubp-project", "__company"));
    await c.goto(H.BASE + "/hub"); const q = (i) => `#v-company [data-rv="${RV(i)}"]`;
    await c.waitForSelector(q(70), { timeout: 20000 }); await sleep(1500);
    await c.evaluate(() => document.querySelector("#v-company #cb-rv").scrollIntoView({ block: "center", behavior: "instant" })); await reach(c, `${q(70)} .rv-where`);
    const y0 = (await c.locator(q(70)).boundingBox()).y;
    // the job's name on the card opens that job; Home (All Projects) comes back
    await c.locator(`${q(70)} .rv-where`).click(); const left = await waitFor(() => c.evaluate(() => document.querySelector("#v-company").hidden), 6000);
    await sleep(800); await c.evaluate(() => document.querySelector("#top-home").click()); await sleep(1500);
    check("All Projects: the card really opened the job", !!left);
    const bx = await c.locator(q(70)).boundingBox().catch(() => null);
    check("All Projects: open one from the list, come back Home, same place", !!bx && near(y0, bx.y, 8), `${Math.round(y0)} → ${bx && Math.round(bx.y)}`);
    await reach(c, `${q(70)} [data-ubnd="done"]`); const y2 = (await c.locator(q(70)).boundingBox()).y;
    await c.locator(`${q(70)} [data-ubnd="done"]`).click(); await sleep(1800); const b3 = await c.locator(q(71)).boundingBox().catch(() => null);
    check("All Projects: finish the 70th, the 71st takes its place", !!b3 && near(y2, b3.y, 8) && await c.locator(q(70)).count() === 0, `${Math.round(y2)} → ${b3 && Math.round(b3.y)}`);
    check("All Projects: no page errors", c.errs.length === 0, c.errs.slice(0, 2).join(" | "));
  } catch (e) { check("the suite ran to the end", false, e.message);
  } finally { await b.close().catch(() => {}); cleanup(); done(); }
})().catch((e) => { console.log("FAIL suite crashed — " + e.message); cleanup(); process.exit(1); });
