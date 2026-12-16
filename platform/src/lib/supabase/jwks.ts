// Speed (2026-12-16, owner: the time clock "takes so long to load"): the public key that signs sign-in tokens,
// baked in at build time (scripts/deploy.sh fetches /auth/v1/.well-known/jwks.json into NEXT_PUBLIC_SUPABASE_JWKS).
// Without it every freshly started server or edge copy first asks Supabase for the key (about 2 s from here) before it
// can check anyone's sign-in. Public data (a public key), not a secret. If Supabase changes its key, the token names a
// key that isn't here and auth-js fetches the new one itself, so a stale value only costs that one fetch.
type Jwks = { keys: { kid?: string; kty: string; [k: string]: unknown }[] };
function read(): Jwks | undefined {
  try {
    const v = process.env.NEXT_PUBLIC_SUPABASE_JWKS;
    const j = v ? JSON.parse(v) : null;
    return j && Array.isArray(j.keys) && j.keys.length ? (j as Jwks) : undefined;
  } catch { return undefined; }
}
const JWKS = read();
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const claimsOptions = (JWKS ? { jwks: JWKS } : undefined) as any;
