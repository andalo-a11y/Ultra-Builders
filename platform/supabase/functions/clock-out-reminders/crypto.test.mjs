// Checks the sender's Web Push crypto against two independent libraries. Run from a scratch folder:
//   npm i http_ece@1.2.0 web-push@3.6.7 && node --experimental-strip-types <path>/crypto.test.mjs
// (the libraries are only for this check; the function itself uses none.)
import crypto from "node:crypto";
import ece from "http_ece";
import webpush from "web-push";
import { encrypt, vapidAuth, sendOne, b64u } from "./index.ts";
let fails = 0; const ok = (c, m) => { if (!c) { fails++; console.log("FAIL", m); } else console.log("ok", m); };
// a browser's subscription keys (independent: node's ECDH)
const ua = crypto.createECDH("prime256v1"); ua.generateKeys();
const auth = crypto.randomBytes(16);
const p256dh = ua.getPublicKey().toString("base64url"), authS = auth.toString("base64url");
const msg = JSON.stringify({ title: "Still clocked in", body: "Still clocked in at 225 N Willow. Tap to clock out." });
const body = await encrypt(new TextEncoder().encode(msg), p256dh, authS);
const out = ece.decrypt(Buffer.from(body), { version: "aes128gcm", privateKey: ua, authSecret: auth });
ok(out.toString() === msg, "independent library decrypts our push (RFC 8291)");
// VAPID: keys from web-push (independent), token verified with node crypto
const { publicKey, privateKey } = webpush.generateVAPIDKeys();
const ep = "https://fcm.googleapis.com/fcm/send/abc";
const h = await vapidAuth(ep, publicKey, privateKey, "https://ultra-builders-app.netlify.app");
const [, t, k] = h.match(/^vapid t=([^,]+), k=(.+)$/);
ok(k === publicKey, "k= is the public key");
const [hd, pl, sig] = t.split(".");
const claims = JSON.parse(Buffer.from(pl, "base64url"));
ok(claims.aud === "https://fcm.googleapis.com" && claims.exp > Date.now() / 1000 && claims.exp < Date.now() / 1000 + 86400, "aud/exp claims right");
const pubKey = crypto.createPublicKey({ key: { kty: "EC", crv: "P-256", x: b64u.enc(b64u.dec(publicKey).slice(1, 33)), y: b64u.enc(b64u.dec(publicKey).slice(33)) }, format: "jwk" });
ok(crypto.verify("sha256", Buffer.from(hd + "." + pl), { key: pubKey, dsaEncoding: "ieee-p1363" }, Buffer.from(sig, "base64url")), "VAPID signature verifies (RFC 8292)");
// web-push's own header for comparison of format
const ref = webpush.getVapidHeaders("https://fcm.googleapis.com", "https://ultra-builders-app.netlify.app", publicKey, privateKey, "aes128gcm");
ok(ref.Authorization.startsWith("vapid t=") && ref.Authorization.includes(", k="), "same header format as web-push");
// sendOne with a fake push service
let seen;
const st = await sendOne({ entry_id: "e1", endpoint: ep, p256dh, auth: authS, project_name: "150 Fox Farm", lang: "es" }, publicKey, privateKey, "https://x.test",
  async (u, o) => { seen = { u, o }; return { status: 201 }; });
const dec = JSON.parse(ece.decrypt(Buffer.from(seen.o.body), { version: "aes128gcm", privateKey: ua, authSecret: auth }).toString());
ok(st === 201 && seen.o.headers["Content-Encoding"] === "aes128gcm" && seen.o.headers.TTL === "1800", "sendOne headers");
ok(dec.body === "Sigues marcado en 150 Fox Farm. Toca para marcar SALIDA." && dec.url === "/time", "Spanish message decrypted: " + dec.body);
process.exit(fails ? 1 : 0);
