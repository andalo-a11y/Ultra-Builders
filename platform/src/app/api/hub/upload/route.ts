import { NextResponse, type NextRequest } from "next/server";
import { dbError, hubCtx, NO_STORE } from "@/lib/hub-api";
import { checkStoredHead } from "@/lib/upload-check";

export const dynamic = "force-dynamic";

// Uploads go straight from the browser to storage (files can be bigger than a server request allows):
//   POST {name, type, size, money?} → {id, url}   register the file and get a one-time upload link
//                             (money:false = not for an invoice/estimate/CO/draw, so field staff can open it;
//                             office:true = office-only (0050): a draw package carrying LABOR SUPPORT, readable only by
//                             owner/admin/office; refused (403) for anyone else)
//   POST {done: id}           → {ok}        after the browser finished uploading. Before the file counts, its first
//                             bytes are read back (as this person) and must match the type and name it was registered
//                             with (src/lib/upload-check.ts, 0034): e.g. a text or HTML file renamed .jpg is refused
//                             (400, code "content_mismatch") and removed, even when the page's own check was skipped.
export async function POST(request: NextRequest) {
  const c = await hubCtx(request);
  if ("error" in c) return c.error;
  const body = await request.json().catch(() => null) as { name?: unknown; type?: unknown; size?: unknown; money?: unknown; office?: unknown; done?: unknown } | null;
  if (body && typeof body.done === "string") {
    if (!/^[0-9a-f]{32}$/.test(body.done)) return NextResponse.json({ error: "Bad request." }, { status: 400, headers: NO_STORE });
    // the hub_files read rule shows staff their company's rows (money ones only to money people, who alone make them)
    const { data: f } = await c.sb.from("hub_files").select("name, content_type, stored").eq("company_id", c.cid).eq("id", body.done).maybeSingle();
    if (!f) return NextResponse.json({ error: "Upload not recorded." }, { status: 400, headers: NO_STORE });
    const chk = f.stored ? { ok: true as const } : await checkStoredHead(c.sb, `${c.cid}/${body.done}`, String(f.content_type), String(f.name));
    if (!chk.ok) {
      if (chk.status === 400) {   // wrong contents: forget the registration, then remove the stored object (0004 rules)
        await c.sb.rpc("hub_file_forget", { p_company: c.cid, p_id: body.done });
        await c.sb.storage.from("hub-files").remove([`${c.cid}/${body.done}`]);
        return NextResponse.json({ error: chk.reason, code: "content_mismatch" }, { status: 400, headers: NO_STORE });
      }
      if (chk.missing) return NextResponse.json({ error: "The upload didn’t arrive. Please try again." }, { status: 400, headers: NO_STORE });
      return NextResponse.json({ error: "Couldn’t check that file. Please try again." }, { status: 500, headers: NO_STORE });
    }
    const { data, error } = await c.sb.rpc("hub_file_stored", { p_company: c.cid, p_id: body.done });
    if (error || !data) return NextResponse.json({ error: "Upload not recorded." }, { status: 400, headers: NO_STORE });
    return NextResponse.json({ ok: true }, { headers: NO_STORE });
  }
  if (!body || typeof body.name !== "string" || typeof body.type !== "string" || typeof body.size !== "number") {
    return NextResponse.json({ error: "Bad request." }, { status: 400, headers: NO_STORE });
  }
  const { data: id, error } = await c.sb.rpc("hub_new_file", { p_company: c.cid, p_name: body.name.slice(0, 255), p_type: body.type, p_size: body.size, p_money: body.money !== false });
  if (error) return dbError(error);
  if (body.office === true) {
    // marked before anything is stored, so the file is never readable to field staff even for a moment
    const { data: ok, error: e1 } = await c.sb.rpc("hub_file_office_only", { p_company: c.cid, p_id: id });
    if (e1 || !ok) {
      await c.sb.rpc("hub_file_forget", { p_company: c.cid, p_id: id });
      return e1 ? dbError(e1) : NextResponse.json({ error: "Only owner, admin or office can store that file." }, { status: 403, headers: NO_STORE });
    }
  }
  const { data: signed, error: e2 } = await c.sb.storage.from("hub-files").createSignedUploadUrl(`${c.cid}/${id}`);
  if (e2 || !signed) { console.error("hub upload url", e2?.message); return NextResponse.json({ error: "Couldn’t start the upload." }, { status: 500, headers: NO_STORE }); }
  return NextResponse.json({ id, url: signed.signedUrl }, { headers: NO_STORE });
}
