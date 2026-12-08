import { NextResponse, type NextRequest } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";
import { getCtx } from "@/lib/context";
import { INLINE_TYPE } from "@/lib/file-types";

export const dynamic = "force-dynamic";

// A file from the Project Hub (the page links them as /_blob/<id>). The database decides who may
// open it (company staff; money files only for owner/admin/office). The browser gets a storage
// link valid for 1 hour, and may reuse this answer for 50 minutes, so a photo seen once loads from
// the browser's own memory instead of asking again. File ids never change content.
// Clients and subs (0019) open files as /_blob/<id>?p=<project>: the database answers only if a share published to them
// right now includes a record the file is attached to, and the storage read rule checks the same again.
// Office, text and CAD files (0020) are sent as downloads with their own name; they never open inside the site.
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f]{32}$/.test(id)) return new NextResponse("Not found", { status: 404 });
  const ctx = await getCtx();
  const sb = await supabaseServer();
  const p = req.nextUrl.searchParams.get("p");
  let company: string | null = null, download: string | undefined;
  if (ctx.active) {
    const { data: f } = await sb.from("hub_files").select("id, stored, name, content_type").eq("company_id", ctx.active.id).eq("id", id).maybeSingle();
    if (f?.stored) { company = ctx.active.id; if (!INLINE_TYPE.test(String(f.content_type))) download = String(f.name || "file"); }
  }
  if (!company && p && /^[0-9a-f-]{36}$/.test(p)) {
    const { data: c } = await sb.rpc("guest_hub_file", { p_project: p, p_file: id });
    if (typeof c === "string") company = c;
    // Plan sheet pictures and marked-up pictures (0029): for whoever may see that sheet or markup right now.
    if (!company) {
      const { data: pc } = await sb.rpc("plan_file", { p_project: p, p_file: id });
      if (typeof pc === "string") company = pc;
    }
  }
  // Portal guests (0024) open the Hub itself, whose pages link files as plain /_blob/<id>: try each of their projects
  // (the database answers only for a file on a record their portal shows them right now).
  if (!company && !p) {
    for (const pid of [...new Set(ctx.guestOf.filter((g) => g.portal_id).map((g) => g.project_id))].slice(0, 50)) {
      const { data: c } = await sb.rpc("guest_hub_file", { p_project: pid, p_file: id });
      if (typeof c === "string") { company = c; break; }
    }
  }
  if (!company) return new NextResponse("This file isn't available to you, or hasn't been copied yet.", { status: 404, headers: { "cache-control": "private, no-store" } });
  const { data, error } = await sb.storage.from("hub-files").createSignedUrl(`${company}/${id}`, 3600, download ? { download } : undefined);
  if (error || !data) return new NextResponse("This file isn't available to you.", { status: 404, headers: { "cache-control": "private, no-store" } });
  return new NextResponse(null, { status: 302, headers: { location: data.signedUrl, "cache-control": "private, max-age=3000", vary: "cookie" } });
}
