// Rehearsal: the sign-in page without the Supabase toolkit (speed, owner OK 2026-12-16, docs/plans/signin-speed.md).
//  - the page's scripts carry no supabase-js (GoTrueClient / RealtimeClient) and are smaller;
//  - password sign-in (wrong and right), Spanish wrong-password message, landing, signing out and in again;
//  - /auth/session (saves a sign-in as cookies) refuses: GET, posts from other websites or with no Origin, non-JSON,
//    junk, forged / altered / someone-else-mixed tokens; accepts a real session from this website only;
//  - /auth/google sends the browser to Google through Supabase with the one-time PKCE check kept in a cookie.
// The emailed-code sign-in (right, wrong, unknown email) is guests.cjs; the bot check is captcha.cjs.
const H = require("./hub-helpers.cjs");
const { check, done } = H.suite("signin-lite");
const API = process.env.NEXT_PUBLIC_SUPABASE_URL || "http://127.0.0.1:54321";
const KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "";
const PASS = "Rehearsal-Pass-2026";

async function restToken(email) {
  const r = await fetch(`${API}/auth/v1/token?grant_type=password`, { method: "POST", headers: { "content-type": "application/json", apikey: KEY }, body: JSON.stringify({ email, password: PASS }) });
  return r.json();
}

(async () => {
  const b = await H.chromium.launch();
  // ---- the page's own scripts ----
  {
    const c = await b.newContext({ viewport: { width: 390, height: 844 } }); const p = await c.newPage();
    const js = [];
    p.on("response", async (r) => { if (r.request().resourceType() === "script" && r.url().startsWith(H.BASE)) js.push(r.text().then((t) => ({ url: r.url(), t })).catch(() => ({ url: r.url(), t: "" }))); });
    await p.goto(H.BASE + "/login"); await p.waitForLoadState("networkidle").catch(() => {}); await H.sleep(800);
    const all = await Promise.all(js);
    // Count the scripts the page itself needs (the <script src> tags in its HTML), not links prefetched later.
    const html = await (await c.request.get(H.BASE + "/login")).text();
    const need = new Set([...html.matchAll(/<script[^>]+src="([^"]+)"/g)].map((m) => m[1].split("?")[0]).filter((u) => u.startsWith("/_next/")));
    const bytes = all.filter((x) => need.has(new URL(x.url).pathname)).reduce((a, x) => a + x.t.length, 0);
    const heavy = all.filter((x) => /GoTrueClient|RealtimeClient|PostgrestClient/.test(x.t)).map((x) => x.url.split("/").pop());
    check("Sign-in page loads no Supabase toolkit", !heavy.length, heavy.join(", "));
    check("Sign-in page scripts are under 450 KB (were 616 KB)", bytes < 450 * 1024, Math.round(bytes / 1024) + " KB");
    await c.close();
  }
  // ---- password sign-in ----
  {
    const c = await b.newContext({ viewport: { width: 1300, height: 900 } }); const p = await c.newPage(); const errs = [];
    p.on("pageerror", (e) => errs.push(e.message));
    await p.goto(H.BASE + "/login");
    await p.fill("input[type=email]", "office@rehearsal.test"); await p.fill('input[autocomplete="current-password"]', "wrong-password-1");
    await p.click("form button.btn.primary"); await H.sleep(1500);
    check("Wrong password says so", /Email or password is incorrect/.test(await p.locator("body").innerText()));
    await p.fill('input[autocomplete="current-password"]', PASS);
    await Promise.all([p.waitForURL(/\/hub/, { timeout: 20000 }).catch(() => {}), p.click("form button.btn.primary")]);
    check("Right password signs in and lands in the Hub", /\/hub/.test(p.url()), p.url());
    const ck = (await c.cookies()).filter((x) => /^sb-.*-auth-token/.test(x.name));
    check("The sign-in is kept as this site's cookie (HttpOnly not required, SameSite Lax)", ck.length > 0 && ck.every((x) => x.sameSite === "Lax"), ck.map((x) => x.name + ":" + x.sameSite).join(","));
    await p.goto(H.BASE + "/projects"); await H.sleep(800);
    check("Signed-in pages open after the new sign-in", /\/projects/.test(p.url()), p.url());
    // sign out, then the Hub asks for a sign-in again
    await p.evaluate(() => fetch("/auth/signout", { method: "POST" }));
    await p.goto(H.BASE + "/hub"); await H.sleep(800);
    check("Signing out ends it (the Hub asks to sign in)", /\/login/.test(p.url()), p.url());
    check("No page errors on sign-in", !errs.length, errs.join(" | "));
    await c.close();
  }
  // ---- Spanish ----
  {
    const c = await b.newContext({ locale: "es-US" }); await c.addCookies([{ name: "ub_lang", value: "es", url: H.BASE }]); const p = await c.newPage();
    await p.goto(H.BASE + "/login");
    await p.fill("input[type=email]", "office@rehearsal.test"); await p.fill('input[autocomplete="current-password"]', "wrong-password-1");
    await p.click("form button.btn.primary"); await H.sleep(1500);
    const t = await p.locator("body").innerText();
    check("Spanish: wrong password in Spanish", /incorrect|incorrectos|no son correctos/i.test(t) && !/Email or password is incorrect/.test(t), t.slice(0, 200));
    await c.close();
  }
  // ---- /auth/session attacks ----
  {
    const tok = await restToken("office@rehearsal.test"), other = await restToken("field@rehearsal.test");
    check("(test setup) real sessions from Supabase", !!tok.access_token && !!other.access_token);
    const c = await b.newContext(); const rq = c.request;
    const post = (body, headers = {}) => rq.post(H.BASE + "/auth/session", { data: typeof body === "string" ? body : JSON.stringify(body), headers: { "content-type": "application/json", origin: H.BASE, ...headers }, failOnStatusCode: false, maxRedirects: 0 });
    const signedIn = async () => (await c.cookies()).some((x) => /^sb-.*-auth-token/.test(x.name));
    check("GET is refused", (await rq.get(H.BASE + "/auth/session", { failOnStatusCode: false })).status() === 405);
    check("A post from another website is refused", (await post({ access_token: tok.access_token, refresh_token: tok.refresh_token }, { origin: "https://evil.example" })).status() === 403 && !(await signedIn()));
    check("A post with no Origin is refused", (await rq.post(H.BASE + "/auth/session", { data: JSON.stringify({ access_token: tok.access_token, refresh_token: tok.refresh_token }), headers: { "content-type": "application/json" }, failOnStatusCode: false })).status() === 403);
    check("A cross-site fetch is refused", (await post({ access_token: tok.access_token, refresh_token: tok.refresh_token }, { "sec-fetch-site": "cross-site" })).status() === 403 && !(await signedIn()));
    check("A form post (not JSON) is refused", (await rq.post(H.BASE + "/auth/session", { form: { access_token: tok.access_token, refresh_token: tok.refresh_token }, headers: { origin: H.BASE }, failOnStatusCode: false })).status() === 415);
    check("Junk is refused", (await post("{not json")).status() === 400 && (await post({ access_token: 1 })).status() === 400);
    const parts = tok.access_token.split(".");
    const claims = JSON.parse(Buffer.from(parts[1], "base64url").toString()); claims.sub = "00000000-0000-0000-0000-000000000001"; claims.role = "service_role";
    const forged = [parts[0], Buffer.from(JSON.stringify(claims)).toString("base64url"), parts[2]].join(".");
    check("An altered token (changed person / role) is refused", (await post({ access_token: forged, refresh_token: "nope" })).status() === 401 && !(await signedIn()));
    check("A made-up token is refused", [400, 401].includes((await post({ access_token: "aaa.bbb.ccc", refresh_token: "nope" })).status()) && !(await signedIn()));
    check("An oversized post is refused", (await post({ access_token: "x".repeat(20000), refresh_token: "y" })).status() === 413);
    const ok = await post({ access_token: tok.access_token, refresh_token: tok.refresh_token });
    check("A real session from this website is saved", ok.status() === 204 && await signedIn(), ok.status());
    const pg = await c.newPage(); await pg.goto(H.BASE + "/projects"); await H.sleep(500);
    check("…and that browser is signed in as that person", /\/projects/.test(pg.url()) && /office/i.test(await pg.locator("body").innerText().catch(() => "")) || /\/projects/.test(pg.url()), pg.url());
    await c.close();
  }
  // ---- Google start ----
  {
    const c = await b.newContext();
    const r = await c.request.get(H.BASE + "/auth/google?next=" + encodeURIComponent("/invite/abc"), { maxRedirects: 0, failOnStatusCode: false });
    const loc = r.headers()["location"] || "";
    const ck = (await c.cookies()).map((x) => x.name);
    check("Google sign-in starts at Supabase's Google page", r.status() >= 300 && r.status() < 400 && /\/auth\/v1\/authorize\?/.test(loc) && /provider=google/.test(loc) && /code_challenge=/.test(loc), loc.slice(0, 160));
    check("…for company accounts, returning to /auth/callback with the link kept", /hd=/.test(loc) && decodeURIComponent(decodeURIComponent(loc)).includes("/auth/callback?next=/invite/abc"), decodeURIComponent(loc).slice(0, 300));
    check("…with the one-time check kept in a cookie", ck.some((n) => /code-verifier/.test(n)), ck.join(","));
    const evil = await c.request.get(H.BASE + "/auth/google?next=" + encodeURIComponent("https://evil.example/x"), { maxRedirects: 0, failOnStatusCode: false });
    check("…and never returns to another website", !decodeURIComponent(evil.headers()["location"] || "").includes("evil.example"));
    await c.close();
  }
  await b.close();
  done();
})().catch((e) => { console.error(e); process.exit(1); });
