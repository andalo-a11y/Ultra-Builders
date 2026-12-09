import { NextResponse, type NextRequest } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";
import { getCtx } from "@/lib/context";

export const dynamic = "force-dynamic";
const PARENT = /^[A-Za-z0-9_.~:@+-]{1,200}(\/[A-Za-z0-9_.~:@+-]{1,200}){0,14}$/;
const okParent = (p: string) => PARENT.test(p) && !/(^|\/)\.\.?(\/|$)/.test(p);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const NO_STORE = { "cache-control": "private, no-store" };

// Collections of the Project Hub, filtered by the database for the signed-in person.
//   ?parent=a          → [{id, data, v?}, …]   (v: the record's version, 0034)
//   ?parents=a|b|c     → {a: [{id, data}, …], b: […], …}   (up to 40 at once: the Hub page asks for
//                        everything a project screen needs in one request instead of ~15)
//   &c=<company>       the company the Hub page was built for (src/hub/shim.ts). The records are read for it straight
//                      away: hub_read itself returns nothing to anyone who isn't that company's staff, and money only
//                      to money people, so looking the person up first (one more database round trip) adds nothing.
export async function GET(request: NextRequest) {
  const sp = request.nextUrl.searchParams;
  const many = sp.get("parents");
  const list = many !== null ? many.split("|") : [sp.get("parent") ?? ""];
  if (!list.length || list.length > 40 || !list.every(okParent)) return NextResponse.json({ error: "bad path" }, { status: 400 });
  const given = sp.get("c");
  let cid: string;
  if (given && UUID.test(given)) cid = given;
  else {
    const ctx = await getCtx();
    if (!ctx.active) return NextResponse.json(many !== null ? Object.fromEntries(list.map((p) => [p, []])) : [], { headers: NO_STORE });
    cid = ctx.active.id;
  }
  const sb = await supabaseServer();
  const results = await Promise.all([...new Set(list)].map(async (p) => {
    const { data, error } = await sb.rpc("hub_read", { p_company: cid, p_parent: p });
    if (error) throw error;
    // v: the record's version (0034; absent on a database without it), which the page sends back with its next save
    return [p, ((data ?? []) as { doc_id: string; data: unknown; version?: number | null }[])
      .map((r) => typeof r.version === "number" ? { id: r.doc_id, data: r.data, v: r.version } : { id: r.doc_id, data: r.data })] as const;
  })).catch(() => null);
  if (!results) return NextResponse.json({ error: "could not load" }, { status: 500 });
  const out = Object.fromEntries(results);
  return NextResponse.json(many !== null ? out : out[list[0]], { headers: NO_STORE });
}
