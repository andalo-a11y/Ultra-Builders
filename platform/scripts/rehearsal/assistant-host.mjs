// Rehearsal only: runs the real `assistant` Edge Function code (supabase/functions/assistant/index.ts) under Node,
// because the rehearsal copy of Supabase has no Edge runtime. A tiny stand-in for Deno.serve/Deno.env, and `npm:`
// imports are loaded from $AI_DEPS (installed by nightly.sh). Pair it with fake-claude.mjs.
//   AI_DEPS=<dir with node_modules> node --experimental-strip-types scripts/rehearsal/assistant-host.mjs [port] [function]
// [function]: "assistant" (default), "translate", "walkthrough" or "event-notices" (supabase/functions/<name>/index.ts, the same way).
import http from "node:http";
import { register } from "node:module";
import { pathToFileURL } from "node:url";
import { Readable } from "node:stream";
const PORT = Number(process.argv[2] || 54399);
const FN = ["translate", "walkthrough", "event-notices"].includes(process.argv[3]) ? process.argv[3] : "assistant";
const deps = pathToFileURL((process.env.AI_DEPS || process.env.REHEARSAL_DIR + "/ai-deps") + "/").href;

// npm:@scope/name@1.2.3/sub → resolve "@scope/name/sub" from the deps folder
register("data:text/javascript," + encodeURIComponent(`
export async function resolve(spec, ctx, next) {
  if (spec.startsWith("npm:")) {
    const m = spec.slice(4).match(/^(@[^/]+\\/[^@/]+|[^@/]+)(?:@[^/]+)?(\\/.*)?$/);
    return next(m[1] + (m[2] ?? ""), { ...ctx, parentURL: ${JSON.stringify(deps)} + "x.js" });
  }
  return next(spec, ctx);
}`));

globalThis.Deno = {
  env: { get: (k) => process.env[k] },
  serve(handler) {
    http.createServer(async (req, res) => {
      const chunks = []; for await (const c of req) chunks.push(c);
      const r = new Request(`http://127.0.0.1:${PORT}${req.url}`, { method: req.method, headers: req.headers,
        body: ["GET", "HEAD", "OPTIONS"].includes(req.method) ? undefined : Buffer.concat(chunks) });
      const out = await handler(r);
      res.writeHead(out.status, Object.fromEntries(out.headers));
      if (out.body) Readable.fromWeb(out.body).pipe(res); else res.end();
    }).listen(PORT, "127.0.0.1", () => console.log(FN + " function on " + PORT));
  },
};
await import(new URL(`../../supabase/functions/${FN}/index.ts`, import.meta.url).href);
