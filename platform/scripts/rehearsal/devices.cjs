// Rehearsal pass B (owner 2026-12-09, "every single function has to be touched tonight"): the device pass.
// Every main page each kind of person uses, opened on an iPhone (Playwright's "iPhone 13", 390 px), an iPad
// ("iPad (gen 7)", 810 px) and a computer (1300 px), as owner, office, field, field with the money switch, a foreman,
// a sub guest, a client guest (a portal made for the run) and someone from another company. Each page FAILs on:
//   - the page scrolling sideways (horizontal overflow), with the element that sticks out;
//   - primary buttons smaller than 44 px to tap (iPhone / iPad);
//   - words cut off inside buttons, chips, headings and table headers (ellipsis on purpose is fine);
//   - console errors and page errors from this site;
//   - broken pictures (media-guard) and same-site links that answer 400+ (the link a person sees must open);
//   - a server error page.
// Then the field worker and office in Spanish on the iPhone: no English left on their screens (the same word lists as
// spanish.cjs). Read-only apart from the client portal it makes and removes, the money / foreman switches and the
// language it puts back, and two long Plans & Documents records it adds and removes ("docs": the cards fit a phone).
// MADE-UP data only. DEV_ONLY=owner,field limits the people (DEV_ONLY=docs: only the documents check; DEV_ONLY=plansphone: only the website plans page check); DEV_SHOTS=<dir> saves screenshots.
require("./media-guard.cjs");   // broken pictures / file links fail the suite
const H = require("./hub-helpers.cjs");
const { devices } = require("playwright");
const fs = require("fs"), path = require("path");
const { BASE, sql, lit, sleep, CO_ID, WEB_PROJ } = H;
const { check, done } = H.suite("devices");
const SHOTS = process.env.DEV_SHOTS || "";
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
const DEVICES = {
  iphone: { ...devices["iPhone 13"] },
  ipad: { ...devices["iPad (gen 7)"] },
  desktop: { viewport: { width: 1300, height: 900 } },
};
for (const d of Object.values(DEVICES)) delete d.defaultBrowserType;   // chromium with the device's size, touch and agent

const MONEY_HUB = ["invoices", "draws", "changes", "estimates", "budget", "jobcost"];
const STAFF_HUB = ["overview", "punch", "schedule", "calendar", "rfis", "photos", "documents", "closeout"];
const OFFICE = ["/hub#overview", ...[...STAFF_HUB.slice(1), ...MONEY_HUB].map((t) => "/hub#" + t), "/hub/bills", "/hub/subs", "/hub/leads", "/hub/estimate", "/hub/estimate?view=proposals",
  "/hub/costbook", "/home", "/my-work", "/projects", "/time", "/time/review", "/time/report", "/time/sites", "/time/reminders", "/messages", "/messages/new",
  "/plans", "/assistant", "/portals", "/settings/me", "/settings/company", "/settings/assistant"];
const FIELD = ["/hub#overview", ...STAFF_HUB.slice(1).map((t) => "/hub#" + t), "/time", "/messages", "/my-work", "/plans", "/settings/me"];
const PEOPLE = [
  { who: "owner", pages: OFFICE },
  { who: "office", pages: OFFICE },
  { who: "field", pages: FIELD },
  { who: "field2", label: "field + money switch", pages: [...FIELD, "/hub#invoices", "/hub#draws", "/hub/bills"] },
  { who: "field2", label: "foreman", pages: ["/hub#overview", "/time", "/messages"] },
  { who: "sub", pages: ["/home", "/hub", "/messages", "/settings/me"] },
  { who: "client", pages: ["/home", "/hub", "/settings/me"] },
  { who: "outsider", pages: ["/home", "/hub", "/projects", "/settings/me"] },
];
const ONLY = (process.env.DEV_ONLY || "").split(",").filter(Boolean);

// ---- what one page is checked for (runs in the page) ----
function inspect({ touch }) {
  const vis = (el) => { if (!el || !el.getClientRects().length) return false; const cs = getComputedStyle(el); return cs.visibility !== "hidden" && cs.display !== "none" && +cs.opacity !== 0; };
  const W = document.documentElement.clientWidth, out = { overflow: "", small: [], cut: [], links: [] };
  const sw = Math.max(document.documentElement.scrollWidth, document.body ? document.body.scrollWidth : 0);
  if (sw > W + 1) {
    // the element sticking out furthest, not inside a box that scrolls or clips on its own
    let worst = null, wr = W;
    for (const el of document.body.querySelectorAll("*")) {
      if (!vis(el)) continue; const r = el.getBoundingClientRect(); if (r.right <= wr + 1 || r.width === 0) continue;
      let clipped = false; for (let a = el.parentElement; a && a !== document.body; a = a.parentElement) { const o = getComputedStyle(a).overflowX; if (o !== "visible") { clipped = true; break; } }
      if (!clipped) { worst = el; wr = r.right; }
    }
    out.overflow = `page ${sw}px wide in ${W}px` + (worst ? ` — ${worst.tagName.toLowerCase()}${worst.id ? "#" + worst.id : ""}${worst.className && typeof worst.className === "string" ? "." + worst.className.trim().split(/\s+/).slice(0, 2).join(".") : ""} right=${Math.round(wr)} "${(worst.innerText || "").replace(/\s+/g, " ").slice(0, 30)}"` : "");
  }
  if (touch) document.querySelectorAll(".btn.primary,button.primary,button[type=submit],.big-btn,.crew-big a,.crew-big button").forEach((b) => {
    if (!vis(b) || b.closest("[hidden],.modal:not(.open)")) return; const r = b.getBoundingClientRect();
    if (r.width && r.height && (r.height < 43.5 || r.width < 43.5)) out.small.push(`${(b.innerText || b.getAttribute("aria-label") || "").replace(/\s+/g, " ").trim().slice(0, 30)} ${Math.round(r.width)}×${Math.round(r.height)}`);
  });
  document.querySelectorAll("button,a.btn,.btn,.chip,.pill,th,h1,h2,h3,label,.side-btn").forEach((el) => {
    if (!vis(el) || !el.innerText || !el.innerText.trim()) return; const cs = getComputedStyle(el);
    if (cs.textOverflow === "ellipsis" || cs.overflowX === "auto" || cs.overflowX === "scroll") return;
    if (!(cs.overflowX === "hidden" || cs.overflowX === "clip")) return;
    if (el.scrollWidth > el.clientWidth + 2) out.cut.push(`${el.innerText.replace(/\s+/g, " ").trim().slice(0, 30)} (${el.scrollWidth}>${el.clientWidth})`);
  });
  const seen = new Set();
  document.querySelectorAll("a[href]").forEach((a) => {
    if (!vis(a)) return; let u; try { u = new URL(a.getAttribute("href"), location.href); } catch (e) { return; }
    if (u.origin !== location.origin || /^\/auth\//.test(u.pathname) || (u.pathname === location.pathname && u.search === location.search)) return;
    const k = u.pathname + u.search; if (!seen.has(k)) { seen.add(k); out.links.push(k); }
  });
  return out;
}

// people's sessions per device; the client portal; the switches put back at the end
const F2 = () => sql(`select id from auth.users where email = 'field2@rehearsal.test'`);
let portal = "", clientId = "", hubRefWas = null;
async function makeClient() {
  const API = process.env.NEXT_PUBLIC_SUPABASE_URL, SECRET = process.env.REHEARSAL_SECRET;
  let id = sql(`select coalesce((select id::text from auth.users where email = 'client-dev@rehearsal.test'), '')`);
  if (!id) {
    const r = await fetch(`${API}/auth/v1/admin/users`, { method: "POST", headers: { apikey: SECRET, authorization: `Bearer ${SECRET}`, "content-type": "application/json" },
      body: JSON.stringify({ email: "client-dev@rehearsal.test", password: "Rehearsal-Pass-2026", email_confirm: true, user_metadata: { full_name: "Dana Device (client)" } }) });
    id = (await r.json()).id;
  }
  sql(`insert into profiles(id, full_name, email) values ('${id}', 'Dana Device (client)', 'client-dev@rehearsal.test') on conflict (id) do nothing`);
  clientId = id;
  const owner = sql(`select id from auth.users where email = 'owner@rehearsal.test'`);
  sql(`delete from contacts where company_id = '${CO_ID}' and email = 'client-dev@rehearsal.test'`);
  const contact = sql(`insert into contacts (company_id, name, kind, email, created_by) values ('${CO_ID}', 'Dana Device', 'client', 'client-dev@rehearsal.test', '${owner}') returning id`).split("\n")[0];
  // a portal needs a project linked to the Hub (portals.cjs links the website project the same way)
  hubRefWas = sql(`select coalesce(hub_ref, '') from projects where id = '${WEB_PROJ}'`);
  if (!hubRefWas && !sql(`select 1 from projects where hub_ref = '${H.PROJ}'`)) sql(`update projects set hub_ref = '${H.PROJ}' where id = '${WEB_PROJ}'`); else hubRefWas = null;
  const tok = await H.token("owner");
  const pr = await H.rpc(tok, "portal_create", { p_contact: contact, p_projects: [WEB_PROJ] });
  portal = pr.ok ? pr.data : ""; if (!pr.ok) console.log("portal_create:", pr.status, pr.msg);
  if (portal) sql(`insert into portal_users (portal_id, user_id, company_id) values ('${portal}', '${id}', '${CO_ID}') on conflict do nothing; select private.portal_sync('${portal}')`);
  return !!portal;
}
function cleanup() {
  try {
    if (portal) sql(`delete from portals where id = '${portal}'`);
    if (hubRefWas === "") sql(`update projects set hub_ref = null where id = '${WEB_PROJ}'`);
    sql(`delete from contacts where company_id = '${CO_ID}' and email = 'client-dev@rehearsal.test'`);
    if (clientId) { sql(`delete from project_guests where user_id = '${clientId}'`); sql(`delete from profiles where id = '${clientId}'`); sql(`delete from auth.users where id = '${clientId}'`); }
  } catch (e) { console.error("cleanup:", e.message); }
}

async function open(p, url) {
  if (url.startsWith("/hub#") && p.url().includes("/hub")) await p.goto("about:blank");   // a new hash wouldn't reload
  const r = await p.goto(BASE + url, { waitUntil: "domcontentloaded" }).catch((e) => ({ status: () => 0, err: e.message }));
  if (url.startsWith("/hub")) await p.waitForFunction(() => document.readyState === "complete", null, { timeout: 15000 }).catch(() => {});
  await sleep(url.startsWith("/hub") ? 2600 : 1400);
  return r ? r.status() : 0;
}

(async () => {
  const b = await H.chromium.launch();
  const was = sql(`select money::text || '|' || coalesce(foreman::text, 'false') from company_members where user_id = '${F2()}' limit 1`).split("|");
  const langs = sql(`select coalesce(json_agg(json_build_object('id', id, 'lang', lang)), '[]') from profiles where email in ('field@rehearsal.test','office@rehearsal.test','sub@rehearsal.test')`);
  process.on("exit", () => { cleanup(); try { sql(`update company_members set money = ${was[0] === "true"}, foreman = ${was[1] === "true"} where user_id = '${F2()}'`);
    for (const x of JSON.parse(langs)) sql(`update profiles set lang = ${x.lang ? lit(x.lang) : "null"} where id = '${x.id}'`); } catch (e) {} });
  check("Setup: a client portal for the run (client guest)", await makeClient(), portal);
  if (process.env.DEV_SETUP_ONLY) { await b.close(); done(); }
  const linkSeen = new Map();   // per person: link → status (each link fetched once per person)

  for (const person of PEOPLE) {
    const label = person.label || person.who;
    if (ONLY.length && !ONLY.includes(person.who) && !ONLY.includes(label)) continue;
    // the money / foreman switches for field2
    if (person.who === "field2") sql(`update company_members set money = ${label !== "foreman"}, foreman = ${label === "foreman"} where user_id = '${F2()}'`);
    const login = person.who === "client" ? "client-dev" : person.who;
    for (const [dev, opts] of Object.entries(DEVICES)) {
      const p = await H.login(b, login, opts);
      const cons = []; p.on("console", (m) => { if (m.type() !== "error") return; const loc = (m.location() || {}).url || "";
        if (loc && !loc.startsWith(BASE)) return;                                     // other hosts (fonts) on a machine without internet
        if (/realtime\/v1\/websocket/.test(m.text())) return;                     // live updates are switched off in the rehearsal copy (setup.sh: no IPv6)
        if (/Failed to load resource/.test(m.text()) && /fonts\.g|favicon/.test(loc)) return;
        cons.push(m.text().slice(0, 140) + (loc ? " @" + loc.replace(BASE, "") : "")); });
      for (const url of person.pages) {
        p.errs.length = 0; cons.length = 0;
        const st = await open(p, url);
        const r = await p.evaluate(inspect, { touch: dev !== "desktop" }).catch((e) => ({ overflow: "", small: [], cut: [], links: [], err: e.message }));
        const body = await p.locator("body").innerText().catch(() => "");
        const problems = [];
        if (!(st > 0 && st < 500) || /Application error|Internal Server Error|This page could not be found\.?\s*$/.test(body.slice(0, 400))) problems.push(`status ${st}`);
        if (r.overflow) problems.push("sideways scroll: " + r.overflow);
        if (r.small.length) problems.push("small taps: " + r.small.slice(0, 4).join(", "));
        if (r.cut.length) problems.push("cut off: " + r.cut.slice(0, 4).join(", "));
        if (p.errs.length) problems.push("page errors: " + p.errs.slice(0, 2).join(" | "));
        if (cons.length) problems.push("console: " + cons.slice(0, 2).join(" | "));
        // links on the page answer (each once per person)
        const seen = linkSeen.get(label) || new Map(); linkSeen.set(label, seen);
        for (const l of r.links.slice(0, 30)) {
          if (seen.has(l)) continue;
          const s = (await p.request.get(BASE + l, { maxRedirects: 0 }).catch(() => ({ status: () => 0 }))).status();
          seen.set(l, s); if (s === 0 || s >= 400) problems.push(`broken link ${l} → ${s}`);
        }
        check(`${label} · ${dev} · ${url}`, !problems.length, problems.join(" ; ").slice(0, 600));
        if (SHOTS) await p.screenshot({ path: path.join(SHOTS, `${label.replace(/\W+/g, "-")}-${dev}-${url.replace(/\W+/g, "_")}.png`) }).catch(() => {});
      }
      await p.context().close();
    }
  }

  // ---- Plans & Documents on a phone (owner report 2026-12-11, iPhone: "when selecting 'all' it does not fit on the
  // screen"): documents with a long title, firm and note lines, an email link, a discipline and two files made every card
  // in the list wider than the screen (src/hub/docphone.ts). At 390 px (and 320 / 360 / 430) on All, every type filter and
  // Plans & Drawings › Sheets: the page must not scroll sideways and no card may end past the screen's right edge. ----
  if (!ONLY.length || ONLY.includes("docs")) {
    const BLOB = "d87af5355a72325d43faa55e2f021a69";   // fake-export's plan-set-a.pdf
    const att = (name, type = "application/pdf") => ({ id: BLOB, url: "/_blob/" + BLOB, name, contentType: type, size: 595, added: "2026-12-09", by: "Olivia Owner" });
    const wipeDocs = () => H.wipe("documents", `doc_id like 'rehearsal-devdoc%'`);
    process.on("exit", () => { try { wipeDocs(); } catch (e) {} });
    H.seed("documents", "rehearsal-devdoc1", { title: "Rehearsal EDITABLE Mechanical Set Only - Permit Set Final 9.15.2026 Revised For Coordination With Structural And Electrical",
      type: "plans", discipline: "Mechanical / Plumbing", from: "Par Mechanical Engineering Consultants LLC — Nick Parmenter, PE, Senior Project Engineer", rev: "Permit-Set-Final-Rev-3", status: "review", date: "2026-12-09",
      notes: "Sent: Nicole 12/09 to Nick and Par Mechanical — \"updated mechanical set with ERV relocation, please confirm duct sizes before permit resubmittal\" https://mail.google.com/mail/u/0/#inbox/FMfcgzQXJWDsKkqLmnPrStUvWxYzAbCdEfGhIjKl nick.someone-very-long@parmechanicalengineering.example.com",
      attachments: [att("EDITABLE-Mechanical-Set-Only-Permit-Set-Final-9.15.2026-with-a-very-long-file-name.pdf"), att("Mechanical-Specs-Appendix.pdf")] });
    H.seed("documents", "rehearsal-devdoc2", { title: "Rehearsal EDITABLE_Mechanical_Set_Only_Permit_Set_Final_9.15.2026_FOR_COORDINATION.pdf", type: "spec", discipline: "Electrical", status: "current", date: "2026-12-08",
      notes: "Nicole 12/09 sent the updated set to Nick and Par Mechanical for duct sizing and coordination with the electrical drawings EDITABLE_Mechanical_Set_Only_Permit_Set_Final_9.15.2026.dwg",
      attachments: [att("spec-a.pdf"), att("spec-b.bin", "application/octet-stream")] });
    const fits = () => { const W = innerWidth, sw = document.documentElement.scrollWidth;
      const over = [...document.querySelectorAll("#v-documents tr, #v-documents .panel, #v-plans .ub-pl-set, #v-plans .ub-pl-sheet")]
        .filter((e) => e.getClientRects().length && e.getBoundingClientRect().right > W + 0.5)
        .map((e) => `${e.tagName.toLowerCase()}.${String(e.className || "").split(/\s+/)[0]} right=${Math.round(e.getBoundingClientRect().right)} "${(e.innerText || "").replace(/\s+/g, " ").slice(0, 30)}"`);
      return { W, sw, ok: sw <= W + 1 && !over.length, over: over.slice(0, 3), n: document.querySelectorAll("#doc-body tr.sub").length }; };
    const chip = (p, t) => p.evaluate((t) => { const c = document.querySelector(`#doc-chips [data-doctype="${t}"]`); if (c) c.click(); return !!c; }, t).then((x) => sleep(500).then(() => x));
    for (const w of [390, 320, 360, 430]) {
      const p = await H.login(b, "owner", { ...DEVICES.iphone, viewport: { width: w, height: 844 } });
      await open(p, "/hub#documents");
      await chip(p, "");
      const all = await p.evaluate(fits);
      check(`Documents fit the phone · ${w} px · All: no sideways scroll, no card past the edge`, all.ok && all.n >= 3, `page ${all.sw}px in ${all.W}px (${all.n} cards) ${all.over.join(" | ")}`);
      if (w === 390) {
        if (SHOTS) await p.screenshot({ path: path.join(SHOTS, "documents-all-iphone.png"), fullPage: true }).catch(() => {});
        const bad = [];
        for (const t of ["plans", "co", "report", "permit", "contract", "spec", "submittal", "photo", "other"]) { if (!(await chip(p, t))) continue; const r = await p.evaluate(fits); if (!r.ok) bad.push(`${t}: ${r.sw}px ${r.over.join(" | ")}`); }
        check("Documents fit the phone · 390 px · every type filter", !bad.length, bad.join(" ; "));
        await chip(p, "plans");
        const sh = p.locator('#ub-pl-mode button[data-mode="sheets"]');
        if (await sh.count() && await sh.isVisible()) {
          await sh.click(); await sleep(1500);
          const r = await p.evaluate(fits);
          check("Documents fit the phone · 390 px · Plans & Drawings › Sheets", r.ok, `page ${r.sw}px in ${r.W}px ${r.over.join(" | ")}`);
          await p.locator('#ub-pl-mode button[data-mode="list"]').click().catch(() => {}); await sleep(500);
        }
        await chip(p, "");
      }
      await p.context().close();
    }
    // Computers with a mouse (owner 2026-12-16): the whole table fits, so no sideways scroll is needed to reach the file
    // buttons. Every row, cell and button ends inside the table box and the screen.
    const deskFits = () => { const wrap = document.querySelector("#doc-body .table-wrap"); if (!wrap) return { ok: false, why: "no table" };
      const R = Math.min(wrap.getBoundingClientRect().right, innerWidth) + 0.5;
      const over = [...document.querySelectorAll("#doc-body tr, #doc-body td, #doc-body td .btn, #doc-body td a")]
        .filter((e) => e.getClientRects().length && e.getBoundingClientRect().right > R)
        .map((e) => `${e.tagName.toLowerCase()} right=${Math.round(e.getBoundingClientRect().right)} "${(e.innerText || "").replace(/\s+/g, " ").slice(0, 24)}"`);
      return { ok: wrap.scrollWidth <= wrap.clientWidth + 1 && !over.length, why: `table ${wrap.scrollWidth}/${wrap.clientWidth}px ${over.slice(0, 3).join(" | ")}`, n: document.querySelectorAll("#doc-body tr.sub").length }; };
    for (const w of [1100, 1280, 1366, 1440, 1920]) {
      const p = await H.login(b, "owner", { viewport: { width: w, height: 900 } });
      await open(p, "/hub#documents"); await chip(p, "");
      const r = await p.evaluate(deskFits);
      check(`Documents fit a computer · ${w} px · whole table, file buttons on screen, no sideways scroll`, r.ok && r.n >= 3, r.why);
      // the Discipline chip never splits a word (owner 2026-12-17: "Architectura / l"): the longest names stay on one line
      const dz = await p.evaluate(() => { const cs = [...document.querySelectorAll("#doc-body tbody .disc")]; if (cs[0]) cs[0].textContent = "Architectural"; if (cs[1]) cs[1].textContent = "Arquitectónico";
        const bad = cs.filter((c) => { const lh = parseFloat(getComputedStyle(c).lineHeight) || parseFloat(getComputedStyle(c).fontSize) * 1.3; const r = c.getClientRects(); return r.length > 1 || c.scrollWidth > c.clientWidth + 1 || c.getBoundingClientRect().height > lh * 1.6 + 8; });
        return { n: cs.length, bad: bad.map((c) => c.textContent) }; });
      check(`Documents · ${w} px · each Discipline label on one line, never split mid-word`, dz.n >= 1 && !dz.bad.length, JSON.stringify(dz));
      if (w === 1280 && SHOTS) await p.screenshot({ path: path.join(SHOTS, "documents-all-laptop.png") }).catch(() => {});
      await p.context().close();
    }
    {   // iPad portrait (owner 2026-12-17): the whole table fits its box (columns, or labelled cards), nothing to swipe sideways
      const p = await H.login(b, "owner", DEVICES.ipad);
      await open(p, "/hub#documents"); await chip(p, "");
      const r = await p.evaluate(deskFits);
      check("Documents on an iPad · the whole table fits, no sideways scroll", r.ok && r.n >= 3, r.why);
      await p.context().close();
    }
    wipeDocs();
  }

  // ---- Every Hub table fits (owner 2026-12-16, after the Documents fix; 2026-12-17: "The RFIs table is wider than the
  // screen on smaller laptops ... fit desktop, iPad and phone"): on each Hub tab, All Projects and one project, at iPad
  // portrait (820), small laptop (1024), 1100, 1280 and 1440 px, no table is wider than its box (a mouse can't scroll
  // sideways), no row or card ends past the screen and the page itself doesn't scroll sideways. A table that can't fit
  // as columns shows labelled cards (src/hub/fittables.ts). Phones: the page checks above. An RFI with long words is
  // seeded so the RFIs table is always there. ----
  if (!ONLY.length || ONLY.includes("tables")) {
    const LONGRFI = "Rehearsal RFI: confirm the steel beam bearing at grid line C-4 against the revised structural drawings S-201.3 before framing";
    H.seed("rfis", "rehearsal-devrfi1", { number: 41, subject: LONGRFI, question: LONGRFI, status: "sent", sentTo: "Colorado Structural Engineering Consultants (Geoff Heller, PE)",
      reference: "S-201.3 Revised For Coordination", submittedByName: "Nicole Forness", needBy: "2026-12-20", costImpact: "unknown", timeImpact: "yes" });
    process.on("exit", () => { try { H.wipe("rfis", `doc_id = 'rehearsal-devrfi1'`); } catch (e) {} });
    const tabs = async (p) => p.evaluate(() => [...document.querySelectorAll("[id^='v-']")].map((e) => e.id.slice(2)).filter((x) => /^[a-z-]+$/.test(x)));
    const wide = () => { const W = innerWidth, out = [];
      for (const w of document.querySelectorAll(".table-wrap, table")) {
        if (!w.getClientRects().length) continue;
        const box = w.classList.contains("table-wrap") ? w : (w.closest(".table-wrap") ? null : w.parentElement);
        if (!box) continue;
        const r = w.getBoundingClientRect(), sw = box.scrollWidth, cw = box.clientWidth;
        if (sw > cw + 1 || r.right > W + 1) out.push(`${(w.closest("[id^='v-']") || {}).id || "?"} ${sw}/${cw}px right=${Math.round(r.right)}/${W}`);
      }
      for (const tr of document.querySelectorAll(".table-wrap tr")) { if (!tr.getClientRects().length) continue; const r = tr.getBoundingClientRect(); if (r.right > W + 1) out.push(`${(tr.closest("[id^='v-']") || {}).id || "?"} row right=${Math.round(r.right)}/${W} "${(tr.innerText || "").replace(/\s+/g, " ").slice(0, 24)}"`); }
      return { page: document.documentElement.scrollWidth, W, out: [...new Set(out)].slice(0, 4), rfis: document.querySelectorAll("#v-rfis tbody tr").length, stacked: document.querySelectorAll("table.ub-stack").length }; };
    // DEV_TABLES_WIDTHS="1440" (comma list) runs only those widths; "none" skips the width sweep (re-run of the rest)
    const WIDTHS = process.env.DEV_TABLES_WIDTHS ? (process.env.DEV_TABLES_WIDTHS === "none" ? [] : process.env.DEV_TABLES_WIDTHS.split(",").map(Number)) : [820, 1024, 1100, 1280, 1440];
    for (const scope of (process.env.DEV_TABLES_REPORT ? ["project"] : ["all", "project"])) for (const w of (process.env.DEV_TABLES_REPORT ? [1280] : WIDTHS)) {
      const p = await H.login(b, "owner", { viewport: { width: w, height: 900 }, ...(scope === "project" ? { stayInHub: true, pick: true } : {}) });
      await open(p, "/hub#overview");
      if (scope === "project") { await p.evaluate((x) => { try { localStorage.setItem("ubp-project", x); } catch (e) {} }, H.PROJ); await p.reload(); await sleep(2500); }
      for (const t of await tabs(p)) {
        await H.openTab(p, t);
        const r = await p.evaluate(wide);
        if (process.env.DEV_TABLES_REPORT) { const vis = await p.evaluate(() => [...document.querySelectorAll("[id^='v-']")].filter((e) => !e.hidden && e.getClientRects().length).map((e) => e.id).join(",")); console.log(`TAB ${scope} ${w} #${t}: visible=${vis}${r.out.length || r.page > r.W + 1 ? ` WIDE page ${r.page}/${r.W} ${r.out.join(" ; ")}` : ""}`); continue; }
        check(`Tables fit ${w < 1000 ? "an iPad" : "a computer"} · ${scope === "all" ? "All Projects" : "a project"} · #${t} · ${w} px`, !r.out.length && r.page <= r.W + 1, `page ${r.page}/${r.W} ${r.out.join(" ; ")}`);
        if (t === "rfis" && scope === "project") check(`Tables fit · the RFIs table is shown · ${w} px`, r.rfis >= 1, `${r.rfis} rows, ${r.stacked} as cards`);
      }
      await p.context().close();
    }
    // codex R5-07: the table is measured again on changes a width + text-length cache misses. A test table (6 columns
    // of 20 narrow letters, fits) is put on the page, then: the same number of WIDE letters (same length) → cards;
    // back to narrow → a table again; a style change the page's MutationObserver can't see (font size) → cards and
    // back; the box narrowed like a sidebar opening → cards, and widened again → a table; the window to 1000 px → cards.
    if (!process.env.DEV_TABLES_REPORT) {
      const p = await H.login(b, "owner", { viewport: { width: 1280, height: 900 } });
      await open(p, "/hub#overview"); await sleep(1500);
      const ok = await p.evaluate(() => { const v = [...document.querySelectorAll("[id^='v-']")].find((e) => !e.hidden && e.getClientRects().length); if (!v) return false;
        const box = document.createElement("div"); box.id = "ub-fit-test"; const w = document.createElement("div"); w.className = "table-wrap"; box.appendChild(w);
        const cells = (ch) => "<tr>" + Array.from({ length: 6 }, () => `<td>${ch.repeat(20)}</td>`).join("") + "</tr>";
        w.innerHTML = `<table class="ubc"><thead><tr>${Array.from({ length: 6 }, (_, i) => `<th>C${i}</th>`).join("")}</tr></thead><tbody>${cells("i")}</tbody></table>`;
        v.prepend(box); return true; });
      const stacked = async () => { await sleep(400); return p.evaluate(() => document.querySelector("#ub-fit-test table").classList.contains("ub-stack")); };
      const set = (js) => p.evaluate(js);
      if (!ok) check("Tables refit · test table placed", false, "no visible view");
      else {
        check("Tables refit · a narrow table stays a table", !(await stacked()), "stacked");
        await set(() => document.querySelectorAll("#ub-fit-test td").forEach((td) => { td.firstChild.nodeValue = "W".repeat(20); }));
        check("Tables refit · same-length text that no longer fits → cards", await stacked(), "not stacked");
        await set(() => document.querySelectorAll("#ub-fit-test td").forEach((td) => { td.firstChild.nodeValue = "i".repeat(20); }));
        check("Tables refit · same-length text that fits again → a table", !(await stacked()), "still stacked");
        // a stylesheet rule: the cells grow, but nothing inside the table changes (the cells set their own font size)
        await set(() => { const st = document.createElement("style"); st.id = "ub-fit-test-style"; st.textContent = "#ub-fit-test td{font-size:48px!important}"; document.head.appendChild(st); });
        check("Tables refit · a font/style change the page can't see as a mutation → cards", await stacked(), "not stacked");
        await set(() => { document.getElementById("ub-fit-test-style").remove(); });
        check("Tables refit · style back → a table", !(await stacked()), "still stacked");
        await set(() => { document.querySelector("#ub-fit-test").style.marginRight = "900px"; });
        check("Tables refit · the box narrowed (like a sidebar opening) → cards", await stacked(), "not stacked");
        await set(() => { document.querySelector("#ub-fit-test").style.marginRight = ""; });
        check("Tables refit · the box widened again → a table", !(await stacked()), "still stacked");
        // window resizes: at each width the answer must match an independent measurement (class off, overflow?, class back)
        const truth = () => p.evaluate(() => { const t = document.querySelector("#ub-fit-test table"), w = t.parentElement, had = t.classList.contains("ub-stack");
          t.classList.remove("ub-stack"); const over = w.scrollWidth > w.clientWidth + 1; if (had) t.classList.add("ub-stack"); return { had, over }; });
        for (const vw of [1440, 1100, 900, 1280]) { await p.setViewportSize({ width: vw, height: 900 }); await sleep(400); const r = await truth();
          check(`Tables refit · window ${vw} px: table or cards matches what fits`, r.had === r.over, `cards=${r.had} but too wide=${r.over}`); }
        const loops = await p.evaluate(() => new Promise((res) => { let n = 0; const t = document.querySelector("#ub-fit-test table"); const mo = new MutationObserver(() => n++); mo.observe(t, { attributes: true, attributeFilter: ["class"] }); setTimeout(() => { mo.disconnect(); res(n); }, 1500); }));
        check("Tables refit · settles (no measuring loop)", loops <= 2, `${loops} class changes in 1.5 s with nothing changing`);
      }
      await p.context().close();
    }
  }

  // ---- The website plans page on a phone (owner report 2026-12-12, iPhone, "122 Adams Way · Unit AR-56R"): the title
  // took 3 lines between a "← Back to …" pill cut off past the left edge and Messages; on Plan sets every row's Prepare
  // button was cut off past the right edge (long file names without spaces), and the panel and help text ran off too.
  // Owner addition: the title sits on the dark panel, not on the wallpaper; one menu, no separate back pill.
  // At 390 px (and 320 / 360 / 430) on /plans/<project>?from=hub and /plans/<project>, then the sheet viewer's top bar:
  // no sideways scroll, nothing past either edge, title in at most 2 lines on a dark panel, every Prepare button and
  // Messages fully on screen. 1300 px: the same, and the title stays on one line. ----
  if (!ONLY.length || ONLY.includes("plansphone")) {
    const PDF = "d87af5355a72325d43faa55e2f021a69", JPG = "03f68b0bc90d598effd24776c217f676";   // fake-export's plan-set-a.pdf, a fake photo
    const DOC = "rehearsal-devplan1", LONG = "122 Adams Way · Unit AR-56R";
    const nameWas = sql(`select name from projects where id = '${WEB_PROJ}'`), refWas = sql(`select coalesce(hub_ref, '') from projects where id = '${WEB_PROJ}'`);
    const undo = () => { try {
      sql(`delete from plan_sheets where project_id = '${WEB_PROJ}' and doc_id = '${DOC}'`); H.wipe("documents", `doc_id = '${DOC}'`);
      sql(`update projects set name = ${lit(nameWas)}${refWas ? "" : ", hub_ref = null"} where id = '${WEB_PROJ}'`);
    } catch (e) { console.error("plansphone cleanup:", e.message); } };
    process.on("exit", undo);
    sql(`update projects set name = ${lit(LONG)}, hub_ref = '${H.PROJ}' where id = '${WEB_PROJ}'`);
    H.seed("documents", DOC, { title: "Rehearsal 122AdamsWay_UnitAR-56R_ARCHITECTURAL_PERMIT_SET_FINAL_REVISED_FOR_COORDINATION", type: "plans", rev: "Permit-Set-Final-Rev-3",
      status: "current", date: "2026-12-12", attachments: [{ id: PDF, url: "/_blob/" + PDF, name: "122-Adams-Way-Unit-AR-56R-ARCHITECTURAL-PERMIT-SET-FINAL-REVISED-9.15.2026-FOR-COORDINATION.pdf", contentType: "application/pdf", size: 595 }] });
    const owner = sql(`select id from auth.users where email = 'owner@rehearsal.test'`);
    const S1 = sql(`insert into plan_sheets (company_id, project_id, doc_id, file_id, page, sheet_no, title, width, height, thumb_id, preview_id, created_by) values
      ('${CO_ID}', '${WEB_PROJ}', '${DOC}', '${PDF}', 4001, 'A-101.1-REVISED-FINAL', ${lit("FIRST_FLOOR_PLAN_AND_REFLECTED_CEILING_PLAN_UNIT_AR-56R_WITH_ERV_RELOCATION_AND_DUCT_SIZING_FOR_COORDINATION_WITH_STRUCTURAL_AND_ELECTRICAL")}, 1224, 792, '${JPG}', '${JPG}', '${owner}'),
      ('${CO_ID}', '${WEB_PROJ}', '${DOC}', '${PDF}', 4002, 'S-101', 'Foundation plan', 1224, 792, '${JPG}', '${JPG}', '${owner}') returning id`).split("\n")[0];
    // W is the screen's width as given (a phone widens its layout viewport, and innerWidth with it, when something sticks out)
    const PAGE = ".pl-page, .pl-head, .pl-head > *, .pl-prep, .pl-prep > p, .pl-sets li, .pl-sets li > *, .pl-set, .pl-thumb", VIEWER = ".pl-viewer, .pl-viewer > *, .pl-viewer .pl-bar > *";
    const fits = ([W, sel]) => {
      const sw = Math.max(document.documentElement.scrollWidth, innerWidth), bad = [];
      const vis = (e) => e.getClientRects().length && getComputedStyle(e).visibility !== "hidden";
      const name = (e) => `${e.tagName.toLowerCase()}.${String(e.className || "").split(/\s+/)[0]} "${(e.innerText || "").replace(/\s+/g, " ").slice(0, 24)}"`;
      for (const e of document.querySelectorAll(sel)) {
        if (!vis(e)) continue; const r = e.getBoundingClientRect();
        if (r.right > W + 0.5 || r.left < -0.5) bad.push(`${name(e)} ${Math.round(r.left)}..${Math.round(r.right)}`);
      }
      const h1 = document.querySelector(".pl-head h1"); let lines = 0, onPanel = false;
      if (h1) { const cs = getComputedStyle(h1); const lh = parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.2; lines = Math.round(h1.getBoundingClientRect().height / lh);
        // the nearest box behind the title with a colour of its own must be dark (not the wallpaper)
        for (let a = h1; a && a !== document.body; a = a.parentElement) { const bg = getComputedStyle(a).backgroundColor, m = bg.match(/[\d.]+/g);
          if (m && (m.length < 4 || +m[3] > 0.5)) { onPanel = (+m[0] + +m[1] + +m[2]) / 3 < 80; break; } } }
      const back = document.querySelectorAll(".pl-head [data-act=back], .pl-head .pl-back").length;
      const msg = document.querySelector('.pl-head a[href^="/messages/new"]'); const mr = msg && msg.getBoundingClientRect();
      const prep = [...document.querySelectorAll(".pl-sets li button")].filter((x) => { const r = x.getBoundingClientRect(); return r.left < 0 || r.right > W + 0.5 || r.width < 40; }).length;
      return { W, sw, bad: bad.slice(0, 4), lines, onPanel, back, msgOk: !!mr && mr.left >= 0 && mr.right <= W + 0.5, prep, rows: document.querySelectorAll(".pl-sets li").length, thumbs: document.querySelectorAll(".pl-thumb").length };
    };
    const okPage = (r, desk) => r.sw <= r.W + 1 && !r.bad.length && r.lines >= 1 && r.lines <= (desk ? 1 : 2) && r.onPanel && !r.back && r.msgOk && !r.prep && r.rows >= 1 && r.thumbs >= 2;
    const say = (r) => `page ${r.sw}px in ${r.W}px; title ${r.lines} line(s)${r.onPanel ? "" : ", not on a dark panel"}${r.back ? ", back pill shown" : ""}${r.msgOk ? "" : ", Messages off screen"}; ${r.prep} Prepare button(s) cut; ${r.rows} rows, ${r.thumbs} sheets ${r.bad.join(" | ")}`;
    const phone = (w) => ({ viewport: { width: w, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: DEVICES.iphone.userAgent });
    for (const w of [390, 320, 360, 430, 1300]) {
      const desk = w === 1300, p = await H.login(b, "owner", desk ? DEVICES.desktop : phone(w));
      const tag = desk ? "desktop" : "iphone";
      for (const q of ["?from=hub", ""]) {
        await open(p, `/plans/${WEB_PROJ}${q}`); await p.waitForSelector(".pl-sets li", { timeout: 15000 }).catch(() => {}); await sleep(600);
        const r = await p.evaluate(fits, [w, PAGE]);
        check(`Plans page fits · ${w} px · /plans/<project>${q || " (direct)"}: title on a dark panel, no back pill, Prepare and Messages on screen`, okPage(r, desk), say(r));
        if (SHOTS && q && (w === 390 || desk)) await p.screenshot({ path: path.join(SHOTS, `plans-page-${tag}.png`), fullPage: true }).catch(() => {});
      }
      if (w === 390 || w === 320 || desk) {
        await open(p, `/plans/${WEB_PROJ}?sheet=${S1}&from=hub`); await p.waitForSelector(".pl-viewer", { timeout: 15000 }).catch(() => {}); await sleep(800);
        const r = await p.evaluate(fits, [w, VIEWER]);
        const bar = await p.evaluate(() => { const b = document.querySelector(".pl-viewer > .pl-bar"); return b ? Math.round(b.getBoundingClientRect().height) : 0; });
        check(`Plans viewer fits · ${w} px: the top bar on one line, nothing past either edge`, r.sw <= r.W + 1 && !r.bad.length && bar > 0 && bar < 80, `bar ${bar}px; page ${r.sw}px in ${r.W}px ${r.bad.join(" | ")}`);
        if (SHOTS && (w === 390 || desk)) await p.screenshot({ path: path.join(SHOTS, `plans-viewer-${tag}.png`) }).catch(() => {});
      }
      await p.context().close();
    }
    undo();
  }

  // ---- Spanish on the iPhone: nothing left in English (same lists as spanish.cjs) ----
  if (!ONLY.length || ONLY.includes("es")) {
    const read = (f) => { const out = {}; const s = fs.readFileSync(path.join(__dirname, "../../src/lib/i18n", f), "utf8");
      for (const m of s.matchAll(/^\s*"([^"]+)":\s*("(?:[^"\\]|\\.)*"),?\s*$/gm)) out[m[1]] = JSON.parse(m[2]); return out; };
    const EN = read("en.ts"), ES = read("es.ts"), esAll = new Set(Object.values(ES));
    const ALLOW = new Set(["RFI", "RFIs", "CSV", "PDF", "Google", "Dropbox", "QuickBooks", "Notion", "Ultra Builders", "OK", "Total", "No", "Plan", "Final", "EN", "ES", "English", "Español"]);
    const LEFT = [];
    for (const [k, en] of Object.entries(EN)) {
      if (ES[k] === en || esAll.has(en) || ALLOW.has(en) || /<|^\W*$/.test(en) || en.replace(/\{\w+\}/g, "").replace(/[^A-Za-z]/g, "").length < 3) continue;
      LEFT.push({ k, en, rx: "^" + en.trim().split(/(\{\w+\})/).map((x) => x === "{n}" ? "\\d[\\d,]*" : /^\{\w+\}$/.test(x) ? ".+?" : x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("") + "$" });
    }
    for (const [who, pages] of [["sub", ["/home", "/hub", "/messages"]], ["field", FIELD], ["office", OFFICE.filter((u) => !/settings\/assistant|costbook|estimate|subs/.test(u))]]) {
      sql(`update profiles set lang = 'es' where email = '${who}@rehearsal.test'`);
      const p = await H.login(b, who, DEVICES.iphone);
      for (const url of pages) {
        p.errs.length = 0; await open(p, url);
        const r = await p.evaluate((LEFT) => {
          const vis = (el) => { if (!el || !el.getClientRects().length) return false; const cs = getComputedStyle(el); return cs.visibility !== "hidden" && cs.display !== "none" && +cs.opacity !== 0; };
          const texts = []; const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
          for (let n; (n = w.nextNode());) { const t = n.nodeValue.replace(/\s+/g, " ").trim(); const el = n.parentElement;
            if (t && el && !el.closest("script,style,noscript,input,textarea,select,[contenteditable]") && vis(el)) texts.push(t); }
          document.querySelectorAll("button,h1,h2,h3,th,label,.chip,.pill,.btn").forEach((el) => { if (vis(el)) { const t = el.innerText.replace(/\s+/g, " ").trim(); if (t && t.length < 120) texts.push(t); } });
          const left = new Set(); const rx = LEFT.map((x) => [x, new RegExp(x.rx)]);
          for (const t of texts) for (const [x, re] of rx) if (re.test(t)) left.add(x.en);
          return { left: [...left], lang: document.documentElement.lang };
        }, LEFT);
        check(`Spanish · ${who} · iphone · ${url}: no English left`, !r.left.length && r.lang === "es" && !p.errs.length, (r.lang !== "es" ? "lang=" + r.lang + " " : "") + r.left.slice(0, 8).join(" | ") + p.errs.join(" | "));
      }
      await p.context().close();
    }
  }
  await b.close();
  done();
})().catch((e) => { console.error(e); process.exit(1); });
