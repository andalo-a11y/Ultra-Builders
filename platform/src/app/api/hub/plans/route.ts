import { NextResponse, type NextRequest } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";
import { getCtx } from "@/lib/context";

export const dynamic = "force-dynamic";
const REF = /^[A-Za-z0-9_.~:@+-]{1,200}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const NO_STORE = { "cache-control": "private, no-store" };

// The Hub "Plans" tab (0044, src/hub/plans.ts): a project's plan sets and the sheets this person may see.
//   ?project=<ref>            staff: the active company
//   ?project=<ref>&c=<company> a client, sub or architect in their portal with that company
// Every set and sheet comes from plan_hub (the database checks project staff / project guest and the 0029 sheet rules);
// anyone else gets 403. {off: true} while the database doesn't have 0044 yet: the page then keeps the tab hidden.
export async function GET(request: NextRequest) {
  const sp = request.nextUrl.searchParams;
  const ref = sp.get("project") ?? "", c = sp.get("c");
  if (!REF.test(ref) || ref === "." || ref === ".." || (c !== null && !UUID.test(c))) {
    return NextResponse.json({ error: "bad request" }, { status: 400, headers: NO_STORE });
  }
  const ctx = await getCtx();   // signed in (redirects to /login otherwise)
  const company = c ?? ctx.active?.id;
  if (!company) return NextResponse.json({ error: "not allowed" }, { status: 403, headers: NO_STORE });
  const sb = await supabaseServer();
  const { data, error } = await sb.rpc("plan_hub", { p_company: company, p_ref: ref });
  if (error) {
    if (error.code === "PGRST202" || error.code === "42883") return NextResponse.json({ off: true }, { headers: NO_STORE });
    // not on this project / nothing shared: an expected answer (the tab hides itself), so 200, not a console error
    if (error.code === "42501") return NextResponse.json({ denied: true }, { headers: NO_STORE });
    return NextResponse.json({ error: "failed" }, { status: 500, headers: NO_STORE });
  }
  // Staff: a Hub project with no website side yet gets one on first open (project_for_hub, 0016/0052: owner, admin and
  // office create it; anyone else gets the database's own "ask the office to open it once" answer). Owner 2026-12-11:
  // "It needs to just automatically work. I shouldn't have to link anything."
  if (c === null && data && typeof data === "object" && (data as { project?: unknown }).project == null) {
    const made = await sb.rpc("project_for_hub", { p_company: company, p_ref: ref });
    if (!made.error && made.data) {
      const again = await sb.rpc("plan_hub", { p_company: company, p_ref: ref });
      if (!again.error) return NextResponse.json(again.data ?? {}, { headers: NO_STORE });
    } else if (made.error?.message) {
      return NextResponse.json({ ...(data as object), notice: made.error.message.slice(0, 200) }, { headers: NO_STORE });
    }
  }
  return NextResponse.json(data ?? {}, { headers: NO_STORE });
}
