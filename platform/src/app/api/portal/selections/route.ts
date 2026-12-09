import { NextResponse, type NextRequest } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";
import { getCtx } from "@/lib/context";

export const dynamic = "force-dynamic";
const REF = /^[A-Za-z0-9_.~:@+-]{1,200}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const IDEM = /^[A-Za-z0-9_-]{8,64}$/;
const NO_STORE = { "cache-control": "private, no-store" };
const isMissing = (e: { code?: string }) => e.code === "PGRST202" || e.code === "42883";

// Selections in a client's, sub's or architect's portal (0043, src/hub/selections.ts). Every row and field comes from
// the database (selection_portal_list / _as): the client of that project gets shared selections with its own prices;
// the installing sub and an architect (screen switched on) get approved items without prices; anyone else nothing.
//   GET ?c=<company>&project=<ref>    the signed-in guest's own portal with that company
//   GET ?as=<portal>&project=<ref>    "Open as them" (owner / admin / office, read only)
//   POST {action: "review" | "approve", selection, option, lang, idem}   the client (the database checks it is them)
// {off: true} while the database doesn't have 0043 yet.
export async function GET(request: NextRequest) {
  const sp = request.nextUrl.searchParams;
  const ref = sp.get("project") ?? "", company = sp.get("c"), as = sp.get("as");
  if (!REF.test(ref) || ref === "." || ref === ".." || (company ? !UUID.test(company) : !as || !UUID.test(as))) {
    return NextResponse.json({ error: "bad request" }, { status: 400, headers: NO_STORE });
  }
  await getCtx();   // signed in (redirects to /login otherwise)
  const sb = await supabaseServer();
  const { data, error } = company
    ? await sb.rpc("selection_portal_list", { p_company: company, p_ref: ref })
    : await sb.rpc("selection_portal_list_as", { p_portal: as!, p_ref: ref });
  if (error) {
    if (isMissing(error)) return NextResponse.json({ off: true }, { headers: NO_STORE });
    return NextResponse.json({ selections: [] }, { headers: NO_STORE });
  }
  return NextResponse.json(data && typeof data === "object" ? data : { selections: [] }, { headers: NO_STORE });
}

export async function POST(request: NextRequest) {
  const origin = request.headers.get("origin");
  const site = process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, "") ?? request.nextUrl.origin;
  if (!origin || (origin !== site && origin !== request.nextUrl.origin)) return NextResponse.json({ error: "Not allowed." }, { status: 403, headers: NO_STORE });
  const raw = await request.text();
  if (raw.length > 4000) return NextResponse.json({ error: "Bad request." }, { status: 400, headers: NO_STORE });
  let b: Record<string, unknown> | null = null;
  try { b = JSON.parse(raw) as Record<string, unknown>; } catch { /* below */ }
  if (!b || typeof b !== "object" || Array.isArray(b) || typeof b.selection !== "string" || !UUID.test(b.selection)
      || typeof b.option !== "string" || !UUID.test(b.option) || (b.action !== "review" && b.action !== "approve")) {
    return NextResponse.json({ error: "Bad request." }, { status: 400, headers: NO_STORE });
  }
  await getCtx();
  const sb = await supabaseServer();
  const lang = b.lang === "es" ? "es" : "en";
  if (b.action === "review") {
    const { data, error } = await sb.rpc("selection_review", { p_selection: b.selection, p_option: b.option, p_lang: lang });
    if (error || typeof data !== "string") return NextResponse.json({ error: error && isMissing(error) ? "Not available yet." : "That option can’t be approved." }, { status: 400, headers: NO_STORE });
    return NextResponse.json({ text: data }, { headers: NO_STORE });
  }
  if (typeof b.idem !== "string" || !IDEM.test(b.idem)) return NextResponse.json({ error: "Bad request." }, { status: 400, headers: NO_STORE });
  // no note: the database records this as the client's own approval in the portal, and refuses anyone else
  const { data, error } = await sb.rpc("selection_approve", { p_selection: b.selection, p_option: b.option, p_lang: lang, p_idem: b.idem });
  if (error) {
    if (error.code === "22023") return NextResponse.json({ error: error.message }, { status: 400, headers: NO_STORE });
    return NextResponse.json({ error: "You can’t approve this selection." }, { status: 403, headers: NO_STORE });
  }
  return NextResponse.json({ ok: true, result: data ?? null }, { headers: NO_STORE });
}
