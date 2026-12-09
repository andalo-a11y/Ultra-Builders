// Supabase Edge Function: translate (migration 0033, plan docs/plans/translation.md, DATA-MAP §8aa).
//
// POST {company_id, lang: "en"|"es", items: [{path, field}, …up to 40]} with the person's login token →
//   {results: [{path, field, from, text, unsure:[{phrase, options}]} | {path, field, same:true} | {path, field, skip}]}
// The website calls it through its own /api/translate (same site), which forwards the person's token.
// Deploy with "Verify JWT" ON. It uses only the anon key plus the person's token: every database call runs as them,
// so it can only translate what they can already read. Never the service-role key.
// Secrets (function settings, never code): ANTHROPIC_API_KEY (the same as the assistant's).
// Optional: TRANSLATE_ORIGINS (comma-separated websites allowed to call it directly; default the live site).
import { providerFor, costUsd } from "../_shared/ai.ts";
import { parseItems, translate, type Lang } from "./translate.ts";

declare const Deno: { env: { get(k: string): string | undefined }; serve(h: (r: Request) => Response | Promise<Response>): void };
const env = (k: string) => Deno.env.get(k) ?? "";
const ORIGINS = (env("TRANSLATE_ORIGINS") || "https://ultra-builders-app.netlify.app").split(",").map((s) => s.trim());
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

Deno.serve(async (req) => {
  const origin = req.headers.get("origin") ?? "";
  const cors: Record<string, string> = ORIGINS.includes(origin)
    ? { "Access-Control-Allow-Origin": origin, "Access-Control-Allow-Headers": "authorization, apikey, content-type", "Access-Control-Allow-Methods": "POST", Vary: "Origin" }
    : {};
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405, headers: cors });
  const json = (status: number, body: unknown) => Response.json(body, { status, headers: { ...cors, "Cache-Control": "no-store" } });

  const token = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  const body = await req.json().catch(() => null) as { company_id?: unknown; lang?: unknown; items?: unknown } | null;
  const company = typeof body?.company_id === "string" && UUID.test(body.company_id) ? body.company_id : null;
  const lang = body?.lang === "en" || body?.lang === "es" ? body.lang as Lang : null;
  const items = parseItems(body?.items);
  if (!token || !company || !lang || !items) return json(400, { error: "Bad request." });

  const url = env("SUPABASE_URL"), anon = env("SUPABASE_ANON_KEY");
  const h = { apikey: anon, Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
  const db = {
    async rpc(fn: string, args: Record<string, unknown>) {
      const r = await fetch(`${url}/rest/v1/rpc/${fn}`, { method: "POST", headers: h, body: JSON.stringify(args) });
      const t = await r.text();
      if (!r.ok) throw new Error(`${fn} ${r.status}`);
      return t ? JSON.parse(t) : null;
    },
  };
  try {
    const results = await translate({ db, ai: providerFor(env), company, lang, items, costUsd,
      // counts only in the logs: never the text, names or record ids
      log: (e) => console.log(JSON.stringify(e)) });
    return json(200, { results });
  } catch (e) {
    const m = String((e as Error)?.message ?? e);
    console.log(JSON.stringify({ ok: false, error: m.replace(/[0-9a-f-]{36}/g, "…").slice(0, 120) }));
    return json(/ 40[13]$/.test(m) ? 403 : 500, { error: "Not available." });
  }
});
