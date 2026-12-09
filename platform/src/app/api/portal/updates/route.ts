import { NextResponse, type NextRequest } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";
import { getCtx } from "@/lib/context";

export const dynamic = "force-dynamic";
const REF = /^[A-Za-z0-9_.~:@+-]{1,200}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const NO_STORE = { "cache-control": "private, no-store" };

// "Updates" in a client's or architect's portal (0042, src/hub/dailylog.ts): the PUBLISHED client updates of that
// project, only when the office switched the Updates screen on for their portal (never subs). Every row and field comes
// from the database (client_updates_portal / client_updates_portal_as); anyone else gets [].
//   ?c=<company>&project=<ref>    the signed-in person's own portal with that company
//   ?as=<portal>&project=<ref>    "Open as them" (owner / admin / office, read only)
// {off: true} while the database doesn't have 0042 yet.
export async function GET(request: NextRequest) {
  const sp = request.nextUrl.searchParams;
  const ref = sp.get("project") ?? "", company = sp.get("c"), as = sp.get("as");
  if (!REF.test(ref) || ref === "." || ref === ".." || (company ? !UUID.test(company) : !as || !UUID.test(as))) {
    return NextResponse.json({ error: "bad request" }, { status: 400, headers: NO_STORE });
  }
  await getCtx();   // signed in (redirects to /login otherwise)
  const sb = await supabaseServer();
  const { data, error } = company
    ? await sb.rpc("client_updates_portal", { p_company: company, p_ref: ref })
    : await sb.rpc("client_updates_portal_as", { p_portal: as!, p_ref: ref });
  if (error) {
    if (error.code === "PGRST202" || error.code === "42883") return NextResponse.json({ off: true }, { headers: NO_STORE });
    return NextResponse.json({ error: "not allowed" }, { status: 403, headers: NO_STORE });
  }
  return NextResponse.json({ rows: Array.isArray(data) ? data : [] }, { headers: NO_STORE });
}
