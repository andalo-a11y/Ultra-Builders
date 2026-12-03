import { NextResponse, type NextRequest } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";
import { getCtx } from "@/lib/context";

export const dynamic = "force-dynamic";

// A file from the Project Hub (the page links them as /_blob/<id>). The database decides who may
// open it (company staff; money files only for owner/admin/office). The browser gets a storage
// link valid for 1 hour, and may reuse this answer for 50 minutes, so a photo seen once loads from
// the browser's own memory instead of asking again. File ids never change content.
export async function GET(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f]{32}$/.test(id)) return new NextResponse("Not found", { status: 404 });
  const ctx = await getCtx();
  if (!ctx.active) return new NextResponse("Not found", { status: 404 });
  const sb = await supabaseServer();
  const { data: f } = await sb.from("hub_files").select("id, stored").eq("company_id", ctx.active.id).eq("id", id).maybeSingle();
  if (!f || !f.stored) return new NextResponse("This file isn't available to you, or hasn't been copied yet.", { status: 404, headers: { "cache-control": "private, no-store" } });
  const { data, error } = await sb.storage.from("hub-files").createSignedUrl(`${ctx.active.id}/${id}`, 3600);
  if (error || !data) return new NextResponse("This file isn't available to you.", { status: 404, headers: { "cache-control": "private, no-store" } });
  return new NextResponse(null, { status: 302, headers: { location: data.signedUrl, "cache-control": "private, max-age=3000", vary: "cookie" } });
}
