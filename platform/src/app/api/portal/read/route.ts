import { NextResponse, type NextRequest } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";
import { getCtx } from "@/lib/context";

export const dynamic = "force-dynamic";
const PARENT = /^[A-Za-z0-9_.~:@+-]{1,200}(\/[A-Za-z0-9_.~:@+-]{1,200}){0,14}$/;
const okParent = (p: string) => PARENT.test(p) && !/(^|\/)\.\.?(\/|$)/.test(p);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const NO_STORE = { "cache-control": "private, no-store" };

// Portals (0024): what a client, sub or architect sees in the Project Hub. Same shape as /api/hub/read, but every row
// and every field comes from the database's portal functions (only their switched-on screens, items and details).
//   ?c=<company>&parents=a|b   the signed-in guest's own portal with that company
//   ?as=<portal>&parents=a|b   "Open as them" (owner / admin / office, read only)
export async function GET(request: NextRequest) {
  const sp = request.nextUrl.searchParams;
  const list = (sp.get("parents") ?? "").split("|");
  const company = sp.get("c"), as = sp.get("as");
  if (!list.length || list.length > 40 || !list.every(okParent) || (company ? !UUID.test(company) : !as || !UUID.test(as))) {
    return NextResponse.json({ error: "bad path" }, { status: 400, headers: NO_STORE });
  }
  await getCtx();   // signed in (redirects to /login otherwise)
  const sb = await supabaseServer();
  const results = await Promise.all([...new Set(list)].map(async (p) => {
    const { data, error } = company
      ? await sb.rpc("portal_hub_read", { p_company: company, p_parent: p })
      : await sb.rpc("portal_hub_read_as", { p_portal: as!, p_parent: p });
    if (error) throw error;
    return [p, ((data ?? []) as { doc_id: string; data: unknown }[]).map((r) => ({ id: r.doc_id, data: r.data }))] as const;
  })).catch(() => null);
  if (!results) return NextResponse.json({ error: "could not load" }, { status: 403, headers: NO_STORE });
  return NextResponse.json(Object.fromEntries(results), { headers: NO_STORE });
}
