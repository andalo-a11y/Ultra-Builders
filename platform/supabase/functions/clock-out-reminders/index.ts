// Supabase Edge Function: clock-out-reminders (migration 0010, plan docs/adr/plan-clock-out-reminders.md).
//
// POST (pg_cron, every 5 min between 5 and 7 pm Denver): asks the database which open shifts are due their one
// 5:30 pm reminder (public.push_claim_due marks them, so a repeat call sends nothing twice), sends each a Web Push,
// and tells the database to forget devices the push service says are gone (404/410).
// POST {"kind":"clock-in"} (pg_cron, every 5 min in the morning; migration 0028, docs/runbooks/clock-in-reminder.md):
// the same for the morning clock-in reminder (public.push_claim_clock_in: work days, the company's time, people who use
// the time clock and haven't clocked in yet; one per person per day).
// POST {"kind":"daily-log"} (pg_cron, every 5 min 4:30-6 pm Denver on weekdays; migration 0042,
// docs/runbooks/daily-log-weather.md): "today's daily log isn't in yet" to foremen (public.push_claim_daily_log).
// GET: returns the public VAPID key so the Time page can turn reminders on. Nothing else is exposed.
//
// Runs inside Supabase. It reads, from Supabase's own settings (never from code):
//   SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY  (provided by Supabase automatically)
//   VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY     (function secrets the owner sets once; see docs/RUNBOOK-push-reminders.md)
//   VAPID_SUBJECT                           (optional; defaults to the website address)
// Deploy with "Verify JWT" OFF: the schedule calls it without a login, and the call is harmless (idempotent).
//
// Web Push is done with the platform's built-in WebCrypto only (RFC 8291 aes128gcm + RFC 8292 VAPID), no libraries.

const enc = new TextEncoder();
export const b64u = {
  enc(b: Uint8Array): string {
    let s = ""; for (const x of b) s += String.fromCharCode(x);
    return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  },
  dec(s: string): Uint8Array {
    const t = s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4);
    return Uint8Array.from(atob(t), (c) => c.charCodeAt(0));
  },
};
const cat = (...a: Uint8Array[]) => { const o = new Uint8Array(a.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of a) { o.set(x, i); i += x.length; } return o; };
async function hmac(key: Uint8Array, data: Uint8Array): Promise<Uint8Array> {
  const k = await crypto.subtle.importKey("raw", key, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", k, data));
}

// RFC 8291: encrypt one message for one browser subscription (single record, aes128gcm).
export async function encrypt(payload: Uint8Array, p256dh: string, authSecret: string, salt = crypto.getRandomValues(new Uint8Array(16))) {
  const uaPub = b64u.dec(p256dh), auth = b64u.dec(authSecret);
  const as = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]) as CryptoKeyPair;
  const asPub = new Uint8Array(await crypto.subtle.exportKey("raw", as.publicKey));
  const uaKey = await crypto.subtle.importKey("raw", uaPub, { name: "ECDH", namedCurve: "P-256" }, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: uaKey }, as.privateKey, 256));
  const ikm = await hmac(await hmac(auth, shared), cat(enc.encode("WebPush: info\0"), uaPub, asPub, new Uint8Array([1])));
  const prk = await hmac(salt, ikm);
  const cek = (await hmac(prk, enc.encode("Content-Encoding: aes128gcm\0\x01"))).slice(0, 16);
  const nonce = (await hmac(prk, enc.encode("Content-Encoding: nonce\0\x01"))).slice(0, 12);
  const key = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["encrypt"]);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, key, cat(payload, new Uint8Array([2]))));
  const head = new Uint8Array(21); head.set(salt, 0); new DataView(head.buffer).setUint32(16, 4096); head[20] = asPub.length;
  return cat(head, asPub, ct);
}

// RFC 8292: a short-lived signed token that proves the push came from us.
export async function vapidAuth(endpoint: string, pub: string, priv: string, subject: string, now = Date.now()) {
  const p = b64u.dec(pub);
  const jwk = { kty: "EC", crv: "P-256", x: b64u.enc(p.slice(1, 33)), y: b64u.enc(p.slice(33, 65)), d: priv, ext: true };
  const key = await crypto.subtle.importKey("jwk", jwk, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const part = (o: unknown) => b64u.enc(enc.encode(JSON.stringify(o)));
  const unsigned = `${part({ typ: "JWT", alg: "ES256" })}.${part({ aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + 12 * 3600, sub: subject })}`;
  const sig = new Uint8Array(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, enc.encode(unsigned)));
  return `vapid t=${unsigned}.${b64u.enc(sig)}, k=${pub}`;
}

export type Due = { entry_id: string; endpoint: string; p256dh: string; auth: string; project_name: string; lang: string };
export function message(d: Due) {
  const job = (d.project_name || "").slice(0, 80);
  return d.lang === "en"
    ? { title: "Still clocked in", body: job ? `Still clocked in at ${job}. Tap to clock out.` : "Still clocked in. Tap to clock out.", url: "/time", tag: `clock-out-${d.entry_id}` }
    : { title: "Sigues marcado", body: job ? `Sigues marcado en ${job}. Toca para marcar SALIDA.` : "Sigues marcado. Toca para marcar SALIDA.", url: "/time", tag: `clock-out-${d.entry_id}` };
}

// Morning reminder (0028). Spanish unless the person chose English (same rule as the clock-out reminder).
export type DueIn = { endpoint: string; p256dh: string; auth: string; lang: string; day: string };
export function messageIn(d: DueIn) {
  return d.lang === "en"
    ? { title: "Time to clock in", body: "Good morning! You haven’t clocked in yet. Tap to clock in.", url: "/time", tag: `clock-in-${d.day}` }
    : { title: "Hora de marcar ENTRADA", body: "¡Buenos días! Todavía no has marcado tu ENTRADA. Toca para marcar.", url: "/time", tag: `clock-in-${d.day}` };
}

// 4:30 pm "today's daily log isn't in yet" to foremen, weekdays (0042, plan docs/plans/daily-logs.md answer 9;
// public.push_claim_daily_log: foremen who clocked in today on a job whose log isn't sent yet, one per day).
export type DueDl = { endpoint: string; p256dh: string; auth: string; lang: string; project_name: string; day: string };
export function messageDl(d: DueDl) {
  const job = (d.project_name || "").slice(0, 80);
  return d.lang === "en"
    ? { title: "Daily log", body: job ? `Today's log for ${job} isn't in yet. Tap to fill it in.` : "Today's daily log isn't in yet. Tap to fill it in.", url: "/hub#dailylog", tag: `daily-log-${d.day}` }
    : { title: "Reporte diario", body: job ? `Falta el reporte de hoy de ${job}. Toca para llenarlo.` : "Falta el reporte diario de hoy. Toca para llenarlo.", url: "/hub#dailylog", tag: `daily-log-${d.day}` };
}

export async function sendOne(d: Due | DueIn | DueDl, pub: string, priv: string, subject: string, f: typeof fetch = fetch) {
  const msg = "entry_id" in d ? message(d) : "project_name" in d ? messageDl(d) : messageIn(d);
  const body = await encrypt(enc.encode(JSON.stringify(msg)), d.p256dh, d.auth);
  const r = await f(d.endpoint, {
    method: "POST", body,
    headers: { Authorization: await vapidAuth(d.endpoint, pub, priv, subject), "Content-Encoding": "aes128gcm",
               "Content-Type": "application/octet-stream", TTL: "1800", Urgency: "high" },
  });
  return r.status;
}

declare const Deno: { env: { get(k: string): string | undefined }; serve(h: (r: Request) => Response | Promise<Response>): void } | undefined;
if (typeof Deno !== "undefined") {
  const env = (k: string) => Deno!.env.get(k) ?? "";
  const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET, POST", "Access-Control-Allow-Headers": "content-type" };
  Deno.serve(async (req) => {
    const pub = env("VAPID_PUBLIC_KEY"), priv = env("VAPID_PRIVATE_KEY");
    if (req.method === "OPTIONS") return new Response(null, { headers: cors });
    if (req.method === "GET") return Response.json({ publicKey: pub || null }, { headers: { ...cors, "Cache-Control": "max-age=300" } });
    if (req.method !== "POST") return new Response("Method not allowed", { status: 405 });
    if (!pub || !priv) return Response.json({ error: "VAPID keys not set" }, { status: 500 });
    const url = env("SUPABASE_URL"), key = env("SUPABASE_SERVICE_ROLE_KEY");
    const h: Record<string, string> = { apikey: key, "Content-Type": "application/json", ...(key.startsWith("eyJ") ? { Authorization: `Bearer ${key}` } : {}) };
    const rpc = async (fn: string, args: unknown) => {
      const r = await fetch(`${url}/rest/v1/rpc/${fn}`, { method: "POST", headers: h, body: JSON.stringify(args) });
      if (!r.ok) throw new Error(`${fn} ${r.status}`);
      return r.json();
    };
    const asked = ((await req.json().catch(() => null)) as { kind?: unknown } | null)?.kind;
    const kind = asked === "clock-in" ? "clock-in" : asked === "daily-log" ? "daily-log" : "clock-out";
    const due = (await rpc(kind === "clock-in" ? "push_claim_clock_in" : kind === "daily-log" ? "push_claim_daily_log" : "push_claim_due", {})) as (Due | DueIn | DueDl)[];
    const subject = env("VAPID_SUBJECT") || "https://ultra-builders-app.netlify.app";
    const gone: string[] = []; let sent = 0, failed = 0;
    await Promise.all(due.map(async (d) => {
      try {
        const s = await sendOne(d, pub, priv, subject);
        if (s === 404 || s === 410) gone.push(d.endpoint); else if (s >= 200 && s < 300) sent++; else failed++;
      } catch { failed++; }
    }));
    if (gone.length) await rpc("push_drop", { p_endpoints: gone });
    // counts only: no endpoints, names or jobs in the logs
    console.log(JSON.stringify({ kind, due: due.length, sent, failed, gone: gone.length }));
    return Response.json({ due: due.length, sent, failed, gone: gone.length });
  });
}
