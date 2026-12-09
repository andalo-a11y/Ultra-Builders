// Supabase Edge Function: walkthrough (migration 0035; plan docs/plans/walkthrough.md; DATA-MAP §8ac).
//
// POST {company_id, id, kind:"sheet", page, of, image, texts, walls, levels} or {company_id, id, kind:"spec", spec}
// with the person's login token → {ok:true, answer, spend} | {ok:false, stop:"cap"|"budget"|"off"|"failed", spend}
// The website calls it through its own /api/walkthrough (same site), which forwards the person's token.
// Deploy with "Verify JWT" ON. It uses only the anon key plus the person's token: every database call runs as them
// (walkthrough_ai_check / walkthrough_ai_spend: owner, admin or office of the company only). Never the service-role key.
// Secrets (function settings, never code): ANTHROPIC_API_KEY (the same as the assistant's).
import { providerFor, costUsd } from "../_shared/ai.ts";
import { parseReq, step } from "./walkthrough.ts";

declare const Deno: { env: { get(k: string): string | undefined }; serve(h: (r: Request) => Response | Promise<Response>): void };
const env = (k: string) => Deno.env.get(k) ?? "";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

Deno.serve(async (req) => {
  // no browser calls it directly (the site's server does), so no CORS headers
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405 });
  const json = (status: number, body: unknown) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
  const token = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  const body = await req.json().catch(() => null) as Record<string, unknown> | null;
  const company = typeof body?.company_id === "string" && UUID.test(body.company_id) ? body.company_id : null;
  const r = parseReq(body);
  if (!token || !company || !r) return json(400, { error: "Bad request." });

  const url = env("SUPABASE_URL"), anon = env("SUPABASE_ANON_KEY");
  const h = { apikey: anon, Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
  const db = {
    async rpc(fn: string, args: Record<string, unknown>) {
      const res = await fetch(`${url}/rest/v1/rpc/${fn}`, { method: "POST", headers: h, body: JSON.stringify(args) });
      const t = await res.text();
      if (!res.ok) throw new Error(`${fn} ${res.status}`);
      return t ? JSON.parse(t) : null;
    },
  };
  try {
    return json(200, await step({ db, ai: providerFor(env), req: r, costUsd, log: (e) => console.log(JSON.stringify(e)) }));
  } catch (e) {
    const m = String((e as Error)?.message ?? e);
    console.log(JSON.stringify({ ok: false, error: m.replace(/[0-9a-f-]{36}/g, "…").slice(0, 120) }));
    return json(/ 40[13]$/.test(m) ? 403 : 500, { ok: false, stop: "failed" });
  }
});
