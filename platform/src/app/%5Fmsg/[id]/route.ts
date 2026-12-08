import { NextResponse, type NextRequest } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

// A message attachment (0029), linked as /_msg/<id>. The database decides (msg_file: a member of that chat, or the
// office, and never a removed file); the storage read rule checks the same again. The browser gets a 1-hour link.
// The bucket only holds photos, PDFs, audio, video, Office and plain text/CSV (never HTML or SVG), so nothing it
// serves can run as a page on any origin.
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const nope = () => new NextResponse("Not found", { status: 404, headers: { "cache-control": "private, no-store" } });
  if (!/^[0-9a-f]{32}$/.test(id)) return nope();
  const sb = await supabaseServer();
  const { data: path, error } = await sb.rpc("msg_file", { p_file: id });
  if (error || typeof path !== "string") return nope();
  const { data, error: e2 } = await sb.storage.from("message-files").createSignedUrl(path, 3600);
  if (e2 || !data) return nope();
  return new NextResponse(null, { status: 302, headers: { location: data.signedUrl, "cache-control": "private, max-age=3000", vary: "cookie" } });
}
