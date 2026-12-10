// Supabase Edge Function: message-push (migration 0029, plan docs/plans/messaging-and-plan-markup.md §5,
// runbook docs/runbooks/messages.md). One file, so it can be pasted into the Supabase dashboard as is.
//
// POST (pg_cron, every minute): asks the database what to send now (public.msg_push_claim marks each notice as sent
// before returning it, so a repeat call sends nothing twice; it waits 20 seconds, skips what was read meanwhile,
// sends one push per person per chat, and leaves the text out for people who switched previews off), sends each a
// Web Push, and tells the database to forget devices the push service says are gone (404/410).
// Nothing else: no GET (the public VAPID key comes from clock-out-reminders), no message ids in the logs.
//
// Runs inside Supabase. It reads, from Supabase's own settings (never from code):
//   SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY  (provided by Supabase automatically)
//   VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY     (the same function secrets as clock-out-reminders)
//   VAPID_SUBJECT                           (optional; defaults to the website address)
//   MESSAGE_PUSH_SECRET                     (optional; when set, calls must send it in the x-push-secret header)
// Deploy with "Verify JWT" OFF: the schedule calls it without a login, and the call is harmless (idempotent).
//
// Web Push with the platform's built-in WebCrypto only (RFC 8291 aes128gcm + RFC 8292 VAPID), the same code as
// clock-out-reminders (copied, so this stays one pasteable file).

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

// One row from public.msg_push_claim. title/body were made by the database (preview off: "2 new messages").
export type DueMsg = { user_id: string; endpoint: string; p256dh: string; auth: string; conversation_id: string; project_id: string | null; title: string; body: string; lang: string };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function message(d: DueMsg) {
  const c = UUID.test(d.conversation_id) ? d.conversation_id : "";
  // the service worker opens /messages/<c> (it checks c is an id); one notification per chat (tag) replaces the last
  return { title: (d.title || (d.lang === "en" ? "New message" : "Mensaje nuevo")).slice(0, 80), body: (d.body || "").slice(0, 200), kind: "msg", c, tag: `msg-${c}` };
}

// One row from public.takeoff_push_claim (0044): an AI takeoff this person started is done (or failed). Title/body
// were made by the database (estimate name only, no amounts). The service worker opens /hub/estimate?id=<takeoff>.
export type DueTakeoff = { user_id: string; endpoint: string; p256dh: string; auth: string; takeoff_id: string | null; title: string; body: string; lang: string };
export function takeoffMessage(d: DueTakeoff) {
  const k = d.takeoff_id && UUID.test(d.takeoff_id) ? d.takeoff_id : "";
  return { title: (d.title || (d.lang === "es" ? "Cuantificación lista" : "Takeoff ready")).slice(0, 80), body: (d.body || "").slice(0, 200), kind: "takeoff", k, tag: `takeoff-${k || "x"}` };
}

export async function sendOne(d: DueMsg | DueTakeoff, pub: string, priv: string, subject: string, f: typeof fetch = fetch) {
  const msg = "conversation_id" in d ? message(d) : takeoffMessage(d);
  const body = await encrypt(enc.encode(JSON.stringify(msg)), d.p256dh, d.auth);
  const r = await f(d.endpoint, {
    method: "POST", body,
    headers: { Authorization: await vapidAuth(d.endpoint, pub, priv, subject), "Content-Encoding": "aes128gcm",
               "Content-Type": "application/octet-stream", TTL: "3600", Urgency: "high" },
  });
  return r.status;
}

declare const Deno: { env: { get(k: string): string | undefined }; serve(h: (r: Request) => Response | Promise<Response>): void } | undefined;
if (typeof Deno !== "undefined") {
  const env = (k: string) => Deno!.env.get(k) ?? "";
  Deno.serve(async (req) => {
    if (req.method !== "POST") return new Response("Method not allowed", { status: 405 });
    const secret = env("MESSAGE_PUSH_SECRET");
    if (secret && req.headers.get("x-push-secret") !== secret) return new Response("Not allowed", { status: 403 });
    const pub = env("VAPID_PUBLIC_KEY"), priv = env("VAPID_PRIVATE_KEY");
    if (!pub || !priv) return Response.json({ error: "VAPID keys not set" }, { status: 500 });
    const url = env("SUPABASE_URL"), key = env("SUPABASE_SERVICE_ROLE_KEY");
    const h: Record<string, string> = { apikey: key, "Content-Type": "application/json", ...(key.startsWith("eyJ") ? { Authorization: `Bearer ${key}` } : {}) };
    const rpc = async (fn: string, args: unknown) => {
      const r = await fetch(`${url}/rest/v1/rpc/${fn}`, { method: "POST", headers: h, body: JSON.stringify(args) });
      if (!r.ok) throw new Error(`${fn} ${r.status}`);
      return r.json();
    };
    const due: (DueMsg | DueTakeoff)[] = (await rpc("msg_push_claim", {})) as DueMsg[];
    // AI takeoffs that finished (0044); before that migration runs the function isn't there and nothing changes
    let takeoffs = 0;
    try { const t = (await rpc("takeoff_push_claim", {})) as DueTakeoff[]; takeoffs = t.length; due.push(...t); } catch { /* 0044 not applied yet */ }
    const subject = env("VAPID_SUBJECT") || "https://ultra-builders-app.netlify.app";
    const gone: string[] = []; let sent = 0, failed = 0;
    // a few at a time, so a busy minute doesn't open hundreds of connections at once
    for (let i = 0; i < due.length; i += 20) {
      await Promise.all(due.slice(i, i + 20).map(async (d) => {
        try {
          const s = await sendOne(d, pub, priv, subject);
          if (s === 404 || s === 410) gone.push(d.endpoint); else if (s >= 200 && s < 300) sent++; else failed++;
        } catch { failed++; }
      }));
    }
    if (gone.length) await rpc("push_drop", { p_endpoints: gone });
    // counts only: no endpoints, names, chats or message text in the logs
    console.log(JSON.stringify({ kind: "msg", due: due.length, takeoffs, sent, failed, gone: gone.length }));
    return Response.json({ due: due.length, sent, failed, gone: gone.length });
  });
}
