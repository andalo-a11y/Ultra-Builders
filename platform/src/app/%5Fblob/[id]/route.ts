import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";
import { ACTIVE_COMPANY_COOKIE, getCtx } from "@/lib/context";
import { INLINE_TYPE } from "@/lib/file-types";

export const dynamic = "force-dynamic";

const NOT_FOUND = { status: 404, headers: { "cache-control": "private, no-store" } };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
type Row = { id: string; stored: boolean; name: string; content_type: string; created_by: string | null };

// A file from the Project Hub (the page links them as /_blob/<id>). The database decides who may
// open it (company staff; money files only for owner/admin/office). The browser gets a storage
// link valid for 1 hour, and may reuse this answer for 50 minutes, so a photo seen once loads from
// the browser's own memory instead of asking again. File ids never change content.
// Clients and subs (0019) open files as /_blob/<id>?p=<project>: the database answers only if a share published to them
// right now includes a record the file is attached to, and the storage read rule checks the same again.
// Office, text and CAD files (0020) are sent as downloads with their own name; they never open inside the site.
//
// Speed (owner 2026-12-09): staff files are looked up straight away for the company in the company cookie (the
// hub_files read rule lets only that company's staff, and money files only money people, see the row), without
// loading the person's whole profile first; anything else takes the full path below as before.
// ?s=t asks for the photo's small preview ("<id>.thumb.jpg", made at upload or by scripts/hub-thumbs.mjs) for lists
// and grids. It is given only to someone who may open the photo itself (same check first), only if the preview was
// stored by the same person who stored the photo or by the Hub's own sync (created_by empty: no one can make such a
// row from the website), and otherwise the photo itself is sent. Guests always get the photo itself.
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f]{32}$/.test(id)) return new NextResponse("Not found", { status: 404 });
  const sb = await supabaseServer();
  const sp = req.nextUrl.searchParams;
  const p = sp.get("p"), wantThumb = sp.get("s") === "t";
  let company: string | null = null, download: string | undefined, object = id;

  const staffLookup = async (cid: string) => {
    const q = sb.from("hub_files").select("id, stored, name, content_type, created_by").eq("company_id", cid);
    const { data } = await (wantThumb ? q.or(`id.eq.${id},name.eq."${id}.thumb.jpg"`) : q.eq("id", id));
    const rows = (data ?? []) as Row[];
    const f = rows.find((r) => r.id === id);
    if (!f?.stored) return false;
    company = cid;
    if (!INLINE_TYPE.test(String(f.content_type))) download = String(f.name || "file");
    const t = wantThumb && !download ? rows.find((r) => r.id !== id && r.stored && r.content_type === "image/jpeg" && (r.created_by === null || r.created_by === f.created_by)) : undefined;
    if (t) object = t.id;
    return true;
  };
  const cookieCo = (await cookies()).get(ACTIVE_COMPANY_COOKIE)?.value;
  let found = !!cookieCo && UUID.test(cookieCo) && await staffLookup(cookieCo);
  if (!found) {
    const ctx = await getCtx();
    if (ctx.active && ctx.active.id !== cookieCo) found = await staffLookup(ctx.active.id);
    if (!found && p && /^[0-9a-f-]{36}$/.test(p)) {
      const { data: c } = await sb.rpc("guest_hub_file", { p_project: p, p_file: id });
      if (typeof c === "string") { company = c; object = id; found = true; }
      // Plan sheet pictures and marked-up pictures (0029): for whoever may see that sheet or markup right now.
      if (!found) {
        const { data: pc } = await sb.rpc("plan_file", { p_project: p, p_file: id });
        if (typeof pc === "string") { company = pc; object = id; found = true; }
      }
      // Selection photos and spec sheets (0043): only on an option that person's portal shows them right now.
      if (!found) {
        const { data: sc } = await sb.rpc("selection_file", { p_project: p, p_file: id });
        if (typeof sc === "string") { company = sc; object = id; found = true; }
      }
    }
    // Portal guests (0024) open the Hub itself, whose pages link files as plain /_blob/<id>: try each of their projects
    // (the database answers only for a file on a record their portal shows them right now).
    if (!found && !p) {
      for (const pid of [...new Set(ctx.guestOf.filter((g) => g.portal_id).map((g) => g.project_id))].slice(0, 50)) {
        const { data: c } = await sb.rpc("guest_hub_file", { p_project: pid, p_file: id });
        if (typeof c === "string") { company = c; object = id; found = true; break; }
        const { data: sc } = await sb.rpc("selection_file", { p_project: pid, p_file: id });
        if (typeof sc === "string") { company = sc; object = id; found = true; break; }
      }
    }
  }
  if (!found || !company) return new NextResponse("This file isn't available to you, or hasn't been copied yet.", NOT_FOUND);
  const { data, error } = await sb.storage.from("hub-files").createSignedUrl(`${company}/${object}`, 3600, download ? { download } : undefined);
  if (error || !data) return new NextResponse("This file isn't available to you.", NOT_FOUND);
  return new NextResponse(null, { status: 302, headers: { location: data.signedUrl, "cache-control": "private, max-age=3000", vary: "cookie" } });
}
