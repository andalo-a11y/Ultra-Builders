// Where to send someone after sign-in (?next=): only a path on this site, otherwise the fallback ("/").
// One rule for /login, /auth/callback, /auth/confirm and the language picker (open-redirect fix, 2026-12-10:
// "/login?next=/\evil.com" sent people to evil.com because browsers read "/\" like "//").
// Plain JavaScript so the node unit test (safe-next.test.mjs) can load it as is.
//
// Allowed: starts with exactly one "/", no backslash, no whitespace or control characters, no encoded "/", "\" or
// control character that would turn it into one of those once decoded (checked after decoding up to 3 times), and
// new URL(next, origin) stays on the same origin.

const BASE = "https://same-site.invalid";
// ASCII control characters, DEL, C1 controls, the Unicode line/paragraph separators and (unless space = false) a raw space
const hasBadChar = (s, space = true) => [...s].some((ch) => { const c = ch.codePointAt(0); return c < 0x20 || (space && c === 0x20) || (c >= 0x7f && c <= 0x9f) || c === 0x2028 || c === 0x2029; });

function shapeOk(p, space = true) {
  return p.startsWith("/") && !p.startsWith("//") && !p.includes("\\") && !hasBadChar(p, space);
}

/**
 * @param {unknown} next  the raw ?next= value
 * @param {string} [fallback]  where to go when next is not a safe same-site path
 * @param {string} [origin]  this site's origin (any fixed origin works: only "is it the same one" is asked)
 * @returns {string}
 */
export function safeNextPath(next, fallback = "/", origin = BASE) {
  if (typeof next !== "string" || next.length === 0 || next.length > 2048) return fallback;
  if (!shapeOk(next)) return fallback;
  // encoded tricks: /%2f%2fevil.com, /%5Cevil.com, /%09/evil.com, double-encoded %252f…
  let d = next;
  for (let i = 0; i < 3 && /%[0-9a-f]{2}/i.test(d); i++) {
    try { d = decodeURIComponent(d); } catch { return fallback; }
    if (!shapeOk(d, false)) return fallback;   // an encoded space (%20) is fine
  }
  let base, u;
  try { base = new URL(origin); u = new URL(next, base); } catch { return fallback; }
  if (u.origin !== base.origin) return fallback;
  return next;
}

/**
 * Where a sign-in lands (owner 2026-12-15: "it needs to be the overview, and then the All Projects overview every
 * time I join"). The front door, the old Home and a bare Project Hub address (what an expired session sends back as
 * ?next=, without the tab) all go to the front door, which opens the Hub's overview in All Projects for staff; any other page asked for (an invite, a
 * link from an email to a plan or a share) is kept. Takes a path that already passed safeNextPath.
 * @param {string} next
 * @returns {string}
 */
export function landingPath(next) {
  const path = String(next || "/").split(/[?#]/)[0];
  // "/" decides by who it is (src/app/page.tsx): staff → the Hub's overview in All Projects, clients and subs → their
  // own start page (a guest sent to /hub would end up on onboarding)
  return path === "/" || path === "/home" || path === "/my-work" || path === "/hub" ? "/" : next;
}
