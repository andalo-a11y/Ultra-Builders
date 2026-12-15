// Speed measurement of Home → Project Hub on the rehearsal copy (owner 2026-12-09: "way too slow loading in or
// switching over to the project hub"). Run against a copy built from scale-seed.py (live-size made-up data), ideally
// with slow-proxy.mjs between the site and the database. Prints one line per step and writes perf-<label>.json.
//   . <work>/env.sh && node scripts/rehearsal/perf.cjs <label> [runs]
// Network: 40 ms round trip, 20 Mbit/s down, 5 up (a good phone / office connection); CPU slowed 2x.
// "Useful" = the open project's name in the top bar and its invoice total on the Overview (its records have arrived).
const { chromium } = require("playwright");
const fs = require("fs");

const BASE = process.env.REHEARSAL_BASE || "http://localhost:3000", DIR = process.env.REHEARSAL_DIR || __dirname;
const LABEL = process.argv[2] || "run", RUNS = Number(process.argv[3] || 3);
const P1 = { id: "200-aspen", name: "200 Aspen" }, P2 = { id: "207-spruce", name: "207 Spruce" };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const med = (a) => { const s = a.slice().sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };

async function throttle(page) {
  const c = await page.context().newCDPSession(page);
  await c.send("Network.enable");
  await c.send("Network.emulateNetworkConditions", { offline: false, latency: 40, downloadThroughput: 20e6 / 8, uploadThroughput: 5e6 / 8 });
  await c.send("Emulation.setCPUThrottlingRate", { rate: 2 });
  // bytes on the wire per request (encodedDataLength) and the waterfall
  const reqs = new Map(); let log = [];
  c.on("Network.requestWillBeSent", (e) => reqs.set(e.requestId, { url: e.request.url, t0: e.timestamp, type: e.type }));
  c.on("Network.responseReceived", (e) => { const r = reqs.get(e.requestId); if (r) { r.status = e.response.status; r.cached = e.response.fromDiskCache || e.response.fromServiceWorker || e.response.fromPrefetchCache; } });
  c.on("Network.requestServedFromCache", (e) => { const r = reqs.get(e.requestId); if (r) r.cached = true; });
  c.on("Network.loadingFinished", (e) => { const r = reqs.get(e.requestId); if (r) { r.t1 = e.timestamp; r.bytes = e.encodedDataLength; log.push(r); } });
  c.on("Network.loadingFailed", (e) => { const r = reqs.get(e.requestId); if (r) { r.t1 = e.timestamp; r.bytes = 0; r.failed = true; log.push(r); } });
  return { take: () => { const l = log; log = []; return l; } };
}
const short = (u) => { try { const x = new URL(u); return (x.port === new URL(BASE).port ? "" : x.host) + x.pathname.replace(/[0-9a-f]{32}/, "<id>").slice(0, 60) + (x.search ? x.search.slice(0, 50) : ""); } catch (e) { return u.slice(0, 80); } };
function summary(list) {
  const net = list.filter((r) => !r.cached && !/^data:|^blob:/.test(r.url));
  const kind = (r) => /\/_blob\/|\/storage\/v1\//.test(r.url) ? "files" : /\/api\//.test(r.url) ? "api" : /\.(js|css|woff2?)(\?|$)/.test(r.url) ? "code" : r.type === "Document" ? "page" : "other";
  const by = {};
  for (const r of net) { const k = kind(r); by[k] = by[k] || { n: 0, kb: 0 }; by[k].n++; by[k].kb += (r.bytes || 0) / 1024; }
  return { requests: net.length, kb: Math.round(net.reduce((a, r) => a + (r.bytes || 0), 0) / 1024), by: Object.fromEntries(Object.entries(by).map(([k, v]) => [k, `${v.n} req / ${Math.round(v.kb)} KB`])) };
}
function waterfall(list) {
  const t0 = Math.min(...list.map((r) => r.t0));
  return list.filter((r) => !/^data:|^blob:/.test(r.url)).sort((a, b) => a.t0 - b.t0).slice(0, 40)
    .map((r) => `${String(Math.round((r.t0 - t0) * 1000)).padStart(5)}→${String(Math.round((r.t1 - t0) * 1000)).padStart(5)} ms ${String(Math.round((r.bytes || 0) / 1024)).padStart(5)} KB ${r.cached ? "(cache) " : ""}${r.status || ""} ${short(r.url)}`);
}
const useful = (name) => ({ name });
async function waitUseful(page, name, from) {
  await page.waitForFunction((n) => {
    const tb = (document.querySelector("#tb-name") || {}).textContent || "";
    const sub = ((document.querySelector("#v-overview .kpis .kpi .sub") || {}).textContent || "").trim();
    return tb.includes(n) && /^[1-9]/.test(sub);
  }, name, { timeout: 60000, polling: 16 });
  return Date.now() - from;
}
async function waitPhotos(page, from) {
  await page.waitForFunction(() => {
    const v = document.querySelector("#v-photos"); if (!v || v.hidden) return false;
    const imgs = [...v.querySelectorAll("img")].filter((i) => { const r = i.getBoundingClientRect(); return r.bottom > 0 && r.top < innerHeight && r.width > 0; });
    return imgs.length > 0 && imgs.every((i) => i.complete && i.naturalWidth > 0);
  }, null, { timeout: 60000, polling: 50 }).catch(async (e) => {
    console.log("photos never finished:", await page.evaluate(() => { const v = document.querySelector("#v-photos"); return JSON.stringify({ hidden: v && v.hidden, hash: location.hash, imgs: v ? [...v.querySelectorAll("img")].slice(0, 8).map((i) => [i.src.slice(-50), i.complete, i.naturalWidth, Math.round(i.getBoundingClientRect().top)]) : null }); }));
    throw e;
  });
  return Date.now() - from;
}
// the project picker (src/hub/picker.ts) drives the Hub's own hidden <select id="proj-sel">, as here
const pick = (page, id) => page.evaluate((v) => { const s = document.querySelector("#proj-sel"); s.value = v; s.dispatchEvent(new Event("change", { bubbles: true })); }, id);
async function idle(page, ms = 1500) { await page.waitForLoadState("networkidle", { timeout: 20000 }).catch(() => {}); await sleep(ms); }

(async () => {
  const b = await chromium.launch();
  const out = { label: LABEL, runs: [], when: new Date().toISOString() };
  for (let run = 0; run < RUNS; run++) {
    const ctx = await b.newContext({ viewport: { width: 1300, height: 900 } });
    await ctx.addInitScript((p) => { try { if (!localStorage.getItem("ubp-project")) localStorage.setItem("ubp-project", p); } catch (e) {} }, P1.id);
    const page = await ctx.newPage();
    page.on("pageerror", (e) => console.log("page error:", e.message));
    await page.goto(BASE + "/login"); await page.fill("input[type=email]", "owner@rehearsal.test"); await page.fill('input[autocomplete="current-password"]', "Rehearsal-Pass-2026");
    await Promise.all([page.waitForURL(/home|hub/, { timeout: 30000 }), page.click("form button.btn.primary")]);
    // sign-in opens All Projects every time (owner 2026-12-15); this suite works in one project: put it back and reopen
    if (/\/hub/.test(page.url())) { await page.evaluate((x) => { try { localStorage.setItem("ubp-project", x); } catch (e) {} }, P1.id); await page.reload(); await page.waitForLoadState("domcontentloaded").catch(() => {}); }
    await idle(page, 500);
    const net = await throttle(page);
    const r = {};
    // 1. Home, then Home → Hub (first visit of the Hub in this browser: nothing of it cached)
    let t = Date.now(); net.take();
    await page.goto(BASE + "/home"); await page.waitForLoadState("load"); r.home_load_ms = Date.now() - t; await idle(page);
    r.home_net = summary(net.take());
    t = Date.now();
    await page.click('a.btn.primary[href="/hub"]');
    r.home_to_hub_ms = await waitUseful(page, P1.name, t);
    await idle(page); const coldList = net.take(); r.home_to_hub_net = summary(coldList); if (run === 0) out.waterfall_home_to_hub = waterfall(coldList);
    // 2. reload the Hub (warm: the browser has been here)
    t = Date.now(); await page.reload(); r.warm_reload_ms = await waitUseful(page, P1.name, t); await idle(page); r.warm_reload_net = summary(net.take());
    // 3. switch project
    t = Date.now(); await pick(page, P2.id); r.switch_ms = await waitUseful(page, P2.name, t); await idle(page); r.switch_net = summary(net.take());
    // 4. switch back (seen before in this visit)
    t = Date.now(); await pick(page, P1.id); r.switch_back_ms = await waitUseful(page, P1.name, t); await idle(page); net.take();
    // 5. Photos tab
    t = Date.now(); await page.evaluate(() => { const b = document.querySelector('.side-btn[data-tab="photos"], .tab[data-tab="photos"]'); b.click(); }); r.photos_ms = await waitPhotos(page, t); await idle(page, 2500); const ph = net.take(); r.photos_net = summary(ph); if (run === 0) out.waterfall_photos = waterfall(ph);
    // 6. Home → Hub again (second visit)
    await page.goto(BASE + "/home"); await page.waitForLoadState("load"); await idle(page); net.take();
    t = Date.now(); await page.click('a.btn.primary[href="/hub"]'); r.home_to_hub_again_ms = await waitUseful(page, P1.name, t); await idle(page); r.home_to_hub_again_net = summary(net.take());
    console.log(`run ${run + 1}: ` + Object.entries(r).filter(([k]) => k.endsWith("_ms")).map(([k, v]) => `${k} ${v}`).join(", "));
    out.runs.push(r); await ctx.close();
  }
  const keys = Object.keys(out.runs[0]).filter((k) => k.endsWith("_ms"));
  out.median = Object.fromEntries(keys.map((k) => [k, med(out.runs.map((r) => r[k]))]));
  out.net = Object.fromEntries(Object.keys(out.runs[0]).filter((k) => k.endsWith("_net")).map((k) => [k, out.runs[out.runs.length - 1][k]]));
  console.log("\nMEDIAN (ms):", JSON.stringify(out.median, null, 1));
  console.log("NETWORK (last run):", JSON.stringify(out.net, null, 1));
  console.log("\nWATERFALL Home → Hub (run 1):\n" + out.waterfall_home_to_hub.join("\n"));
  console.log("\nWATERFALL Photos (run 1):\n" + (out.waterfall_photos || []).slice(0, 25).join("\n"));
  fs.writeFileSync(`${DIR}/perf-${LABEL}.json`, JSON.stringify(out, null, 1));
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
