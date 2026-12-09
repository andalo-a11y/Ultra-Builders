import { NextResponse, type NextRequest } from "next/server";
import { hubCtx, NO_STORE } from "@/lib/hub-api";
import { getLang } from "@/lib/i18n/server";
import { isManager } from "@/lib/roles";

export const dynamic = "force-dynamic";

// Translation of typed text (0033, plan docs/plans/translation.md, DATA-MAP §8aa), for the website pages and the
// Project Hub page (same site, the person's own session cookie).
//   {items: [{path, field}]}                 → the `translate` Edge Function, run AS THE PERSON (their login token +
//                                              the anon key; never the service-role key). Target = the person's language.
//   {action: "fix", path, field, text}       → "Fix translation" (anyone who can read the original)
//   {action: "term", term, meaning}          → add to the company word list (owner/admin/office; the database refuses others)
// Only record paths and field names come in: the text is always re-read from the database. Any failure answers
// "nothing translated" so the page keeps showing the original.
const PATH = /^(msg|time|gnote)\/[0-9a-f-]{36}$|^hub\/projects\/[A-Za-z0-9_.~:@+-]{1,200}\/(punch|rfis|guestphotos)\/[A-Za-z0-9_.~:@+-]{1,200}$/;
const FIELD = /^[a-z]{1,20}$/;
const str = (v: unknown, max: number) => (typeof v === "string" && v.trim() && v.length <= max ? v.trim() : null);

export async function POST(request: NextRequest) {
  const c = await hubCtx(request);
  if ("error" in c) return c.error;
  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  if (!body) return NextResponse.json({ error: "Bad request." }, { status: 400, headers: NO_STORE });
  const lang = await getLang();
  const office = isManager(c.ctx.active!.role);

  if (body.action === "fix" || body.action === "term") {
    let res;
    if (body.action === "fix") {
      const path = str(body.path, 300), field = str(body.field, 20), text = str(body.text, 4000);
      if (!path || !PATH.test(path) || !field || !FIELD.test(field) || !text) return NextResponse.json({ error: "Bad request." }, { status: 400, headers: NO_STORE });
      res = await c.sb.rpc("translation_fix", { p_company: c.cid, p_path: path, p_field: field, p_lang: lang, p_text: text });
    } else {
      const term = str(body.term, 80), meaning = str(body.meaning, 200);
      if (!term || !meaning || /[\r\n]/.test(term + meaning)) return NextResponse.json({ error: "Bad request." }, { status: 400, headers: NO_STORE });
      res = await c.sb.rpc("translation_term_add", { p_company: c.cid, p_term: term, p_meaning: meaning });
    }
    if (res.error) return NextResponse.json({ error: res.error.code === "42501" ? "not_allowed" : "failed" }, { status: res.error.code === "42501" ? 403 : 500, headers: NO_STORE });
    return NextResponse.json({ ok: true }, { headers: NO_STORE });
  }

  const items = Array.isArray(body.items) ? body.items : null;
  if (!items || !items.length || items.length > 40 || !items.every((i) => i && typeof i === "object"
      && typeof (i as { path?: unknown }).path === "string" && PATH.test((i as { path: string }).path)
      && typeof (i as { field?: unknown }).field === "string" && FIELD.test((i as { field: string }).field))) {
    return NextResponse.json({ error: "Bad request." }, { status: 400, headers: NO_STORE });
  }
  const token = (await c.sb.auth.getSession()).data.session?.access_token;
  if (!token) return NextResponse.json({ results: [], office }, { headers: NO_STORE });
  // rehearsal: the function served from this machine (scripts/rehearsal/assistant-host.mjs); unset in production
  const fn = process.env.TRANSLATE_FUNCTION_URL || `${process.env.NEXT_PUBLIC_SUPABASE_URL}/functions/v1/translate`;
  try {
    const r = await fetch(fn, {
      method: "POST", signal: AbortSignal.timeout(60_000),
      headers: { apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify({ company_id: c.cid, lang, items: items.map((i) => ({ path: (i as { path: string }).path, field: (i as { field: string }).field })) }),
    });
    const j = r.ok ? await r.json() as { results?: unknown } : null;
    return NextResponse.json({ results: Array.isArray(j?.results) ? j!.results : [], office, lang }, { headers: NO_STORE });
  } catch {
    return NextResponse.json({ results: [], office, lang }, { headers: NO_STORE });
  }
}
