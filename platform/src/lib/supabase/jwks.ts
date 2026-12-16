// Speed (2026-12-16, owner: the time clock "takes so long to load"): the public key that signs sign-in tokens,
// baked in at build time (scripts/deploy.sh fetches /auth/v1/.well-known/jwks.json into NEXT_PUBLIC_SUPABASE_JWKS).
// Without it every freshly started server or edge copy first asks Supabase for the key (about 2 s from here) before it
// can check anyone's sign-in. Public data (a public key), not a secret. If Supabase changes its key, the token names a
// key that isn't here and auth-js fetches the new one itself, so a stale value only costs that one fetch.
// Revocation (Codex audit F10, 2026-12-16): auth-js trusts a supplied key with no expiry, so a key Supabase REVOKED
// would keep working on the site until the next deploy. The baked-in copy is therefore used only for MAX_AGE after the
// build (deploy.sh stamps NEXT_PUBLIC_SUPABASE_JWKS_AT); after that auth-js fetches and caches the key itself
// (its own 10-minute cache). A build without the stamp never uses the baked-in key.
type Jwks = { keys: { kid?: string; kty: string; [k: string]: unknown }[] };
function read(): Jwks | undefined {
  try {
    const v = process.env.NEXT_PUBLIC_SUPABASE_JWKS;
    const j = v ? JSON.parse(v) : null;
    return j && Array.isArray(j.keys) && j.keys.length ? (j as Jwks) : undefined;
  } catch { return undefined; }
}
const JWKS = read();
export const MAX_AGE_MS = 24 * 3600_000;
const AT = Number(process.env.NEXT_PUBLIC_SUPABASE_JWKS_AT) || 0;
export function freshJwks(now = Date.now(), at = AT, jwks = JWKS): Jwks | undefined {
  return jwks && at > 0 && now >= at - 300_000 && now - at < MAX_AGE_MS ? jwks : undefined;
}
// Call per request (not once per server copy): a long-lived copy must stop trusting the baked-in key after MAX_AGE.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function claimsOptions(): any {
  const j = freshJwks();
  return j ? { jwks: j } : undefined;
}
