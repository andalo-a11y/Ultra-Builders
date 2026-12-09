// Rehearsal pass B (owner 2026-12-09): the routes no suite opened. The Hub's code files (/hub/a/<file>), message
// files (/_msg/<id>), sign-out (/auth/signout), the sign-in links' landing routes (/auth/confirm, /auth/callback) with
// broken or old links, /setup and a bad invitation link. Each must answer as designed, never with a server error, and
// signed-out people get no code or files. Read-only; MADE-UP data only.
require("./media-guard.cjs");   // broken pictures / file links fail the suite
const H = require("./hub-helpers.cjs");
const { BASE, sql, sleep } = H;
const { check, done } = H.suite("routes");

(async () => {
  const b = await H.chromium.launch();
  const o = await H.login(b, "owner");
  await o.goto(BASE + "/hub#overview"); await sleep(2500);

  // ---- the Hub's code files ----
  const srcs = await o.evaluate(() => [...document.scripts].map((s) => s.getAttribute("src") || "").filter((s) => s.startsWith("/hub/a/")));
  // speed step 1 (owner OK 2026-12-09): all of the page's code is ONE public, CDN-kept file
  check("The Hub loads its code as one file from /hub/a/", srcs.length === 1 && /^\/hub\/a\/all-[0-5x]j?e?d?s?a?\.[0-9a-f]{16}\.js$/.test(srcs[0]), srcs.join(" "));
  let okAll = true, bad = "";
  for (const s of srcs) {
    const r = await o.request.get(BASE + s);
    const h = r.headers();
    if (r.status() !== 200 || !/javascript/.test(h["content-type"] || "") || !/immutable/.test(h["cache-control"] || "") || h["x-content-type-options"] !== "nosniff") { okAll = false; bad = `${s} ${r.status()} ${h["content-type"]} ${h["cache-control"]}`; }
  }
  check("…each one opens as JavaScript, kept a year (immutable), nosniff", okAll, bad);
  const nf = await o.request.get(BASE + "/hub/a/not-a-file.js");
  check("An unknown code file is 404, not kept", nf.status() === 404 && /no-store/.test(nf.headers()["cache-control"] || ""), nf.status());
  const trav = await o.request.get(BASE + "/hub/a/..%2F..%2Fpackage.json");
  check("A path trick on /hub/a/ is 404", trav.status() === 404, trav.status());
  const anon = await b.newContext();
  if (srcs[0]) {
    // the code file is public (code only; the security scan checks every one for secrets and personal data) …
    const r = await anon.request.get(BASE + srcs[0], { maxRedirects: 0 });
    const body = r.status() === 200 ? await r.text() : "";
    const h = r.headers();
    check("Signed out: the Hub's code file is public, kept a year by browser and CDN", r.status() === 200 && /public/.test(h["cache-control"] || "") && /immutable/.test(h["cache-control"] || "") && /durable/.test(h["netlify-cdn-cache-control"] || ""), `${r.status()} ${h["cache-control"]} / ${h["netlify-cdn-cache-control"]}`);
    // … and carries no records: no company, project or person name from the database
    const names = sql(`select string_agg(x, '|') from (select name x from companies union all select coalesce(nullif(trim(full_name), ''), 'x-none') from profiles union all select coalesce(data->>'name', 'x-none') from hub_docs where parent = 'projects') s`).split("|").filter((n) => n.length >= 6 && n !== "x-none" && n !== "Ultra Builders");
    const leak = names.filter((n) => body.includes(n));
    check("…and holds no company, person or project name", body.length > 1000 && !leak.length, leak.slice(0, 3).join(", ") + ` (${names.length} names checked)`);
    // … while the page itself still needs a sign-in
    const p = await anon.request.get(BASE + "/hub", { maxRedirects: 0 });
    check("Signed out: the Hub page itself is not served (sent to sign in)", p.status() >= 300 && p.status() < 400 && /\/login/.test(p.headers().location || ""), `${p.status()} ${p.headers().location}`);
    const portal = await anon.request.get(BASE + "/hub/a/all-g.0000000000000000.js");
    check("A made-up code file name is 404", portal.status() === 404, portal.status());
  }

  // ---- message files ----
  for (const id of ["0123456789abcdef0123456789abcdef", "nothex", "../../etc/passwd"]) {
    const r = await o.request.get(BASE + "/_msg/" + encodeURIComponent(id), { maxRedirects: 0 });
    check(`/_msg/ with ${id.length === 32 ? "an unknown id" : "a malformed id"}: 404`, r.status() === 404, r.status());
  }
  const f = sql(`select coalesce((select id || '|' || conversation_id from message_files where stored and not redacted limit 1), '')`);
  if (f) {
    const [fid] = f.split("|");
    const x = await H.login(b, "outsider");
    const r = await x.request.get(BASE + "/_msg/" + fid, { maxRedirects: 0 });
    check("Another company can't open one of our message files", r.status() === 404, r.status());
    await x.context().close();
  }
  const am = await anon.request.get(BASE + "/_msg/0123456789abcdef0123456789abcdef", { maxRedirects: 0 });
  check("Signed out: /_msg/ gives nothing (sent to sign in or 404)", am.status() === 404 || (am.status() >= 300 && am.status() < 400), am.status());

  // ---- broken / old sign-in links, /setup, a bad invitation ----
  for (const u of ["/auth/confirm?token_hash=bogus&type=email", "/auth/confirm", "/auth/callback?code=bogus", "/auth/callback"]) {
    const r = await anon.request.get(BASE + u, { maxRedirects: 0 });
    check(`${u}: no server error (answers ${r.status()})`, r.status() < 500, r.status());
  }
  const pa = await anon.newPage(); const perrs = []; pa.on("pageerror", (e) => perrs.push(e.message));
  const inv = await pa.goto(BASE + "/invite/not-a-real-token"); await sleep(800);
  check("A bad invitation link shows a page, not a server error", inv.status() < 500 && (await pa.locator("body").innerText()).trim().length > 20 && !perrs.length, `${inv.status()} ${perrs.join(" | ")}`);
  const st = await o.goto(BASE + "/setup"); await sleep(600);
  check("/setup opens for a signed-in owner without an error", st.status() < 500 && !o.errs.length, st.status());

  // ---- sign-out: only by POST; afterwards nothing staff-only opens ----
  const g = await o.request.get(BASE + "/auth/signout", { maxRedirects: 0 });
  check("Sign-out is not a link (GET does nothing)", g.status() === 405 || g.status() === 404, g.status());
  const still = await o.request.get(BASE + "/api/hub/read?parent=projects", { maxRedirects: 0 });
  check("…still signed in after that GET", still.status() === 200, still.status());
  const so = await o.request.post(BASE + "/auth/signout", { maxRedirects: 0 });
  check("POST /auth/signout → 303 to sign-in and the browser cache is cleared", so.status() === 303 && /\/login/.test(so.headers().location || "") && /cache/.test(so.headers()["clear-site-data"] || ""), `${so.status()} ${so.headers()["clear-site-data"]}`);
  const after = await o.request.get(BASE + "/api/hub/read?parent=projects", { maxRedirects: 0 });
  check("…after sign-out the Hub API gives nothing", after.status() >= 300, after.status());
  await o.goto(BASE + "/home"); await sleep(800);
  check("…and Home sends them to the sign-in page", /\/login/.test(o.url()), o.url());

  check("No page errors", !o.errs.length, o.errs.join(" | ").slice(0, 300));
  await b.close();
  done();
})().catch((e) => { console.error(e); process.exit(1); });
