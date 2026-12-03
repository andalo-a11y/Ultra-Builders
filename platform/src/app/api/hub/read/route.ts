import { NextResponse, type NextRequest } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";
import { getCtx } from "@/lib/context";

export const dynamic = "force-dynamic";

// One collection of the Project Hub copy, filtered by the database for the signed-in person.
export async function GET(request: NextRequest) {
  const parent = request.nextUrl.searchParams.get("parent") ?? "";
  if (!/^[A-Za-z0-9_.~:@+-]{1,200}(\/[A-Za-z0-9_.~:@+-]{1,200}){0,14}$/.test(parent) || /(^|\/)\.\.?(\/|$)/.test(parent)) {
    return NextResponse.json({ error: "bad path" }, { status: 400 });
  }
  const ctx = await getCtx();
  if (!ctx.active) return NextResponse.json([], { headers: { "cache-control": "private, no-store" } });
  const sb = await supabaseServer();
  const { data, error } = await sb.rpc("hub_read", { p_company: ctx.active.id, p_parent: parent });
  if (error) return NextResponse.json({ error: "could not load" }, { status: 500 });
  const rows = ((data ?? []) as { doc_id: string; data: unknown }[]).map((r) => ({ id: r.doc_id, data: r.data }));
  return NextResponse.json(rows, { headers: { "cache-control": "private, no-store" } });
}
