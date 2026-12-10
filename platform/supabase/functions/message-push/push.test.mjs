// Offline checks for message-push (no keys, no database): node --experimental-strip-types push.test.mjs
// Who gets a push, when, and whether the text is shown is decided in SQL (private.msg_push_claim) and checked by
// supabase/tests/messaging.sql. Here: the payload the service worker gets, and that it decrypts.
import { message, takeoffMessage, encrypt, b64u } from "./index.ts";
let fails = 0; const ok = (c, m) => { if (!c) { fails++; console.log("FAIL", m); } };
const row = { user_id: "u", endpoint: "https://push.example/x", p256dh: "k", auth: "a", conversation_id: "29000000-0000-0000-0000-0000000000c1",
  project_id: "p", title: "Kitchen", body: "Sam: are you on site?", lang: "en" };
const m = message(row);
ok(m.kind === "msg" && m.c === row.conversation_id && m.tag === `msg-${row.conversation_id}`, "payload carries the chat id and one tag per chat");
ok(m.title === "Kitchen" && m.body === "Sam: are you on site?", "title and body come from the database as they are");
ok(!("url" in m), "no URL in the payload: the service worker builds the path itself");
const bad = message({ ...row, conversation_id: "../../evil" });
ok(bad.c === "" && bad.tag === "msg-", "a chat id that isn't an id is dropped");
ok(message({ ...row, title: "", lang: "es" }).title === "Mensaje nuevo" && message({ ...row, title: "" }).title === "New message", "fallback title per language");
ok(message({ ...row, body: "x".repeat(500) }).body.length === 200, "body capped at 200");
// AI takeoff done (0044): the estimate id only, no URL; an id that isn't an id is dropped
const tk = takeoffMessage({ user_id: "u", endpoint: "https://push.example/x", p256dh: "k", auth: "a", takeoff_id: "44000000-0000-0000-0000-0000000000e1", title: "Takeoff ready", body: "Job One AI takeoff", lang: "en" });
ok(tk.kind === "takeoff" && tk.k === "44000000-0000-0000-0000-0000000000e1" && !("url" in tk), "takeoff payload carries the estimate id only");
ok(takeoffMessage({ ...tk, takeoff_id: "../x", title: "", lang: "es" }).k === "" && takeoffMessage({ takeoff_id: null, title: "", lang: "es" }).title === "Cuantificación lista", "takeoff: bad id dropped, Spanish fallback");

// round trip: encrypt for a browser key pair, decrypt the way a browser would (RFC 8291)
const ua = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
const uaPub = new Uint8Array(await crypto.subtle.exportKey("raw", ua.publicKey)), auth = crypto.getRandomValues(new Uint8Array(16));
const blob = await encrypt(new TextEncoder().encode(JSON.stringify(m)), b64u.enc(uaPub), b64u.enc(auth));
const salt = blob.slice(0, 16), idlen = blob[20], asPub = blob.slice(21, 21 + idlen), ct = blob.slice(21 + idlen);
const hm = async (k, d) => new Uint8Array(await crypto.subtle.sign("HMAC", await crypto.subtle.importKey("raw", k, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]), d));
const cat = (...a) => { const o = new Uint8Array(a.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of a) { o.set(x, i); i += x.length; } return o; };
const te = new TextEncoder();
const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: await crypto.subtle.importKey("raw", asPub, { name: "ECDH", namedCurve: "P-256" }, false, []) }, ua.privateKey, 256));
const ikm = await hm(await hm(auth, shared), cat(te.encode("WebPush: info\0"), uaPub, asPub, new Uint8Array([1])));
const prk = await hm(salt, ikm);
const cek = (await hm(prk, te.encode("Content-Encoding: aes128gcm\0\x01"))).slice(0, 16), nonce = (await hm(prk, te.encode("Content-Encoding: nonce\0\x01"))).slice(0, 12);
const pt = new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: nonce }, await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["decrypt"]), ct));
ok(JSON.parse(new TextDecoder().decode(pt.slice(0, -1))).c === row.conversation_id, "the browser can decrypt the push");

console.log(fails ? `${fails} FAILED` : "ALL MESSAGE PUSH CHECKS PASSED");
process.exit(fails ? 1 : 0);
