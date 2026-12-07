// OAuth helpers (spec-connectors §5): PKCE, and a signed, expiring `state` = {company, user, provider, nonce, exp}.
// The callback refuses a state that is forged, expired, reused (nonce stored once by the caller), or for another user.
// The signing key comes from the server environment (Vault), never the browser. Web Crypto only (Deno + Node).
const enc = new TextEncoder();
const b64url = (b: Uint8Array) => btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const fromB64url = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));

export function randomToken(bytes = 32): string { return b64url(crypto.getRandomValues(new Uint8Array(bytes))); }

export async function pkcePair(): Promise<{ verifier: string; challenge: string; method: "S256" }> {
  const verifier = randomToken(48); // 64 chars, within RFC 7636's 43–128
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode(verifier)));
  return { verifier, challenge: b64url(digest), method: "S256" };
}

export interface StatePayload { c: string; u: string; p: string; n: string; exp: number }

async function hmac(key: string, data: string): Promise<Uint8Array> {
  if (key.length < 32) throw new Error("state key too short");
  const k = await crypto.subtle.importKey("raw", enc.encode(key), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", k, enc.encode(data)));
}
function sameBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a[i] ^ b[i];
  return d === 0;
}

export async function signState(key: string, v: { companyId: string; userId: string; provider: string }, nowMs: number, ttlSec = 600): Promise<{ state: string; nonce: string }> {
  const nonce = randomToken(16);
  const body = b64url(enc.encode(JSON.stringify({ c: v.companyId, u: v.userId, p: v.provider, n: nonce, exp: Math.floor(nowMs / 1000) + ttlSec } satisfies StatePayload)));
  return { state: `${body}.${b64url(await hmac(key, body))}`, nonce };
}

export async function verifyState(key: string, state: string, expect: { userId: string; provider: string }, nowMs: number):
  Promise<{ ok: true; payload: StatePayload } | { ok: false; why: string }> {
  if (typeof state !== "string" || state.length > 2000 || !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(state)) return { ok: false, why: "malformed" };
  const [body, sig] = state.split(".");
  let given: Uint8Array;
  try { given = fromB64url(sig); } catch { return { ok: false, why: "malformed" }; }
  if (!sameBytes(given, await hmac(key, body))) return { ok: false, why: "bad signature" };
  let p: StatePayload;
  try { p = JSON.parse(new TextDecoder().decode(fromB64url(body))); } catch { return { ok: false, why: "malformed" }; }
  if (typeof p.exp !== "number" || p.exp * 1000 < nowMs) return { ok: false, why: "expired" };
  if (p.u !== expect.userId) return { ok: false, why: "different user" };
  if (p.p !== expect.provider) return { ok: false, why: "different provider" };
  return { ok: true, payload: p };
}
