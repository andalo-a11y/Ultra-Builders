// Rehearsal: no white text straight on the wallpaper (owner 2026-12-09, with screenshots). Every heading, intro line
// and empty-state text sits inside a dark content box (95% opaque: .sbox / .h-panel / .card, globals.css). For each
// page, at a computer's width and on a phone (390 px), every visible piece of text must have a box with an opaque
// background (alpha ≥ 0.9, or a drawn gradient) somewhere behind it; the wallpaper itself (html, body, a layer
// covering the whole screen, a picture background) doesn't count. Screenshots: shots/boxes-<page>-<desktop|phone>.png.
// Read-only: it only opens pages. BOXES_ONLY=/a,/b limits the pages (for before / after shots).
require("./media-guard.cjs");
const H = require("./hub-helpers.cjs");
const { BASE, sleep, SH } = H;
const { check, done } = H.suite("boxes");
const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };

// signed-in pages (owner); /login and /onboarding are checked signed out / as a new person below
const PAGES = ["/home", "/time", "/time/review", "/time/report", "/time/sites", "/time/reminders", "/assistant", "/settings/me", "/settings/company",
  "/settings/assistant", "/settings/push-keys", "/portals", "/hub/bills", "/hub/subs", "/hub/leads", "/hub", "/hub/costbook", "/hub/estimate", "/my-work", "/projects", "/inbox"];
const ONLY = (process.env.BOXES_ONLY || "").split(",").filter(Boolean);

// every visible text without an opaque box behind it: [text, where]
const bare = (p) => p.evaluate(() => {
  const W = innerWidth, Hh = innerHeight, out = [];
  const alpha = (c) => { const m = /rgba?\(([^)]+)\)/.exec(c || ""); if (!m) return 0; const v = m[1].split(",").map((x) => x.trim()); return v.length > 3 ? +v[3] : 1; };
  const backdrop = (e) => { if (e === document.body || e === document.documentElement) return true;
    const cs = getComputedStyle(e), r = e.getBoundingClientRect();
    if (/url\(/.test(cs.backgroundImage)) return true;   // a picture background: the wallpaper (or a photo)
    return cs.position === "fixed" && r.width >= W * 0.95 && r.height >= Hh * 0.95; };
  const boxed = (e) => { for (let a = e; a && a.nodeType === 1; a = a.parentElement) {
      if (backdrop(a)) return false;
      const cs = getComputedStyle(a);
      if (alpha(cs.backgroundColor) >= 0.9 || /gradient\(/.test(cs.backgroundImage)) return true; }
    return false; };
  const shown = (e) => { for (let a = e; a && a.nodeType === 1; a = a.parentElement) { const cs = getComputedStyle(a);
      if (cs.display === "none" || cs.visibility === "hidden" || +cs.opacity === 0) return false; } return true; };
  const tw = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = tw.nextNode(); n; n = tw.nextNode()) {
    const t = n.textContent.replace(/\s+/g, " ").trim(); if (!t) continue;
    const e = n.parentElement; if (!e || e.closest("script,style,noscript,template,svg,[aria-hidden=true] .sr,.sr-only,.sr")) continue;
    const r = document.createRange(); r.selectNodeContents(n); const rect = r.getBoundingClientRect();
    if (rect.width < 1 || rect.height < 1 || !shown(e)) continue;
    const cs = getComputedStyle(e); if (cs.clipPath === "inset(50%)" || (rect.width <= 1 && rect.height <= 1)) continue;
    if (!boxed(e)) out.push(t.slice(0, 60) + "  ⟨" + e.tagName.toLowerCase() + (e.className && typeof e.className === "string" ? "." + e.className.trim().split(/\s+/).slice(0, 2).join(".") : "") + "⟩");
  }
  return out;
});

async function sweep(p, path, kind) {
  await p.goto(BASE + path).catch(() => {}); await sleep(1800);
  const where = new URL(p.url()).pathname + new URL(p.url()).search;
  const bad = await bare(p);
  await p.screenshot({ path: SH + `boxes${path.replace(/[/?=]/g, "-")}-${kind}.png`, fullPage: true }).catch(() => {});
  check(`${path} (${kind}${where !== path ? ", opened " + where : ""}): no text straight on the wallpaper`, bad.length === 0, bad.slice(0, 6).join(" | "));
}

(async () => {
  const b = await H.chromium.launch();
  try {
    const pages = ONLY.length ? PAGES.filter((x) => ONLY.includes(x)) : PAGES;
    const o = await H.login(b, "owner"), op = await H.login(b, "owner", PHONE);
    // the Assistant page's other tab ("What the assistant changed") too
    for (const path of pages) {
      await sweep(o, path, "desktop"); await sweep(op, path, "phone");
      if (path === "/assistant") {
        for (const [p, kind] of [[o, "desktop"], [op, "phone"]]) {
          const tab = p.locator(".aip-head .seg button").filter({ hasText: /changed|cambi/i });
          check(`/assistant (${kind}): the "What the assistant changed" switch is there`, (await tab.count()) > 0);
          if (await tab.count()) { await tab.first().click().catch(() => {}); await sleep(800);
            const bad = await bare(p); await p.screenshot({ path: SH + `boxes-assistant-changes-${kind}.png`, fullPage: true });
            check(`/assistant "What the assistant changed" (${kind}): no text straight on the wallpaper`, bad.length === 0, bad.slice(0, 6).join(" | ")); }
        }
      }
    }
    if (!ONLY.length || ONLY.includes("/login") || ONLY.includes("/onboarding")) {
      const anon = await (await b.newContext()).newPage(), anonP = await (await b.newContext(PHONE)).newPage();
      for (const path of ["/login"]) { await sweep(anon, path, "desktop"); await sweep(anonP, path, "phone"); }
      // onboarding: "start another company" (the same page a person with no company sees)
      await sweep(o, "/onboarding?new=1", "desktop"); await sweep(op, "/onboarding?new=1", "phone");
    }
  } finally { await b.close(); }
  done();
})().catch((e) => { console.error(e); process.exit(1); });
