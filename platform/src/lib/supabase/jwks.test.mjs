// node --no-warnings src/lib/supabase/jwks.test.mjs — Codex audit F10: the baked-in sign-in key expires 24 h after the build
import { freshJwks, MAX_AGE_MS } from "./jwks.ts";
let fail = 0, n = 0;
const ok = (c, why) => { n++; if (!c) { fail++; console.log("FAIL", why); } };
const K = { keys: [{ kid: "a", kty: "EC" }] }, at = 1_800_000_000_000;
ok(freshJwks(at + 1000, at, K) === K, "fresh build uses the baked-in key");
ok(freshJwks(at + MAX_AGE_MS - 1, at, K) === K, "just under 24 h still used");
ok(freshJwks(at + MAX_AGE_MS, at, K) === undefined, "24 h after the build: auth-js fetches the key");
ok(freshJwks(at + 1000, 0, K) === undefined, "no build stamp: never trusted");
ok(freshJwks(at - 3_600_000, at, K) === undefined, "clock far before the stamp: not trusted");
ok(freshJwks(at + 1000, at, undefined) === undefined, "no key baked in");
console.log(`${n - fail}/${n} jwks freshness checks passed`); process.exit(fail ? 1 : 0);
