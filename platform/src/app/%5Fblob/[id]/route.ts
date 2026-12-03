import { NextResponse, type NextRequest } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";
import { getCtx } from "@/lib/context";

export const dynamic = "force-dynamic";

// A file from the Project Hub copy (the artifact links them as /_blob/<id>). The database
// decides who may open it; the browser gets a link that works for 5 minutes.
export async function GET(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f]{32}$/.test(id)) return new NextResponse("Not found", { status: 404 });
  const ctx = await getCtx();
  if (!ctx.active) return new NextResponse("Not found", { status: 404 });
  const sb = await supabaseServer();
  const { data: f } = await sb.from("hub_files").select("id, name, stored").eq("company_id", ctx.active.id).eq("id", id).maybeSingle();
  if (!f || !f.stored) return new NextResponse("This file isn't available to you, or hasn't been copied yet.", { status: 404 });
  const { data, error } = await sb.storage.from("hub-files").createSignedUrl(`${ctx.active.id}/${id}`, 300);
  if (error || !data) return new NextResponse("This file isn't available to you.", { status: 404 });
  return new NextResponse(null, { status: 302, headers: { location: data.signedUrl, "cache-control": "private, no-store" } });
}
