import { NextResponse, type NextRequest } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";
import { getCtx } from "@/lib/context";

export const dynamic = "force-dynamic";
const REF = /^[A-Za-z0-9_.~:@+-]{1,200}$/;
const NO_STORE = { "cache-control": "private, no-store" };

// "Changes" (0041, src/hub/cofield.ts): a project's signed change orders without prices, for every staff member.
//   ?project=<ref>             → {rows: [...]}      (co_field_list: whitelisted fields only, never amount or notes)
//   ?project=<ref>&options=1   → {options: [...]}   (co_affects_options: sub portals on the project; owner/admin/office)
// {off: true} while the database doesn't have 0041 yet: the page then keeps the tab and the picker hidden.
export async function GET(request: NextRequest) {
  const sp = request.nextUrl.searchParams;
  const ref = sp.get("project") ?? "";
  if (!REF.test(ref) || ref === "." || ref === "..") return NextResponse.json({ error: "bad project" }, { status: 400, headers: NO_STORE });
  const options = sp.get("options") === "1";
  const ctx = await getCtx();
  if (!ctx.active) return NextResponse.json(options ? { options: [] } : { rows: [] }, { headers: NO_STORE });
  const sb = await supabaseServer();
  const { data, error } = await sb.rpc(options ? "co_affects_options" : "co_field_list", { p_company: ctx.active.id, p_ref: ref });
  if (error) {
    if (error.code === "PGRST202" || error.code === "42883") return NextResponse.json({ off: true }, { headers: NO_STORE });
    return NextResponse.json({ error: "not allowed" }, { status: error.code === "42501" ? 403 : 500, headers: NO_STORE });
  }
  const list = Array.isArray(data) ? data : [];
  return NextResponse.json(options ? { options: list } : { rows: list }, { headers: NO_STORE });
}
