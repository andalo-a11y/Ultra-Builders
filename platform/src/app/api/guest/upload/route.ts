import { NextResponse, type NextRequest } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";
import { NO_STORE } from "@/lib/hub-api";
import { checkStoredHead } from "@/lib/upload-check";

export const dynamic = "force-dynamic";

// Clients and subs add photos and files (0020; plan docs/adr/plan-photos-copy.md). The database decides everything:
// the project must be theirs, the item must be in a share published to them right now (or "office"), and the type,
// size and daily limits must hold. The file goes straight from their browser to storage, never through this server.
//   POST {project, page, item, name, type, size}   → {id, url}   register + one-time upload link
//   POST {done: id, project, page, item, note}     → {ok}        after the upload finished: tell the office
const PAGES = new Set(["hub-punch", "hub-rfis", "hub-photos", "office"]);
const bad = (m = "Bad request.", s = 400) => NextResponse.json({ error: m }, { status: s, headers: NO_STORE });

export async function POST(request: NextRequest) {
  const origin = request.headers.get("origin");
  const site = process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, "") ?? request.nextUrl.origin;
  if (!origin || (origin !== site && origin !== request.nextUrl.origin)) return bad("Not allowed.", 403);
  const b = await request.json().catch(() => null) as Record<string, unknown> | null;
  if (!b || typeof b.project !== "string" || !/^[0-9a-f-]{36}$/.test(b.project) || typeof b.page !== "string" || !PAGES.has(b.page)) return bad();
  const item = b.item == null ? null : typeof b.item === "string" && /^[A-Za-z0-9_.~:@+-]{1,200}$/.test(b.item) ? b.item : undefined;
  if (item === undefined) return bad();
  const sb = await supabaseServer();
  const msg = (e: { code?: string; message?: string }) =>
    bad(/^(You can|That|Some of|The upload|Keep the)/.test(e.message ?? "") ? e.message! : "Couldn’t add that file. Please try again.", e.code === "42501" ? 403 : 400);

  if (typeof b.done === "string") {
    if (!/^[0-9a-f]{32}$/.test(b.done)) return bad();
    // 0034: the upload's first bytes must match the type and name it was registered with (src/lib/upload-check.ts),
    // read back as this person. guest_upload_pending and the matching storage read rule come with 0034: on a database
    // without them (PGRST202, or the file can't be read) the check is skipped and guest_file_done decides as before,
    // so this code works whichever is deployed first.
    const { data: pend, error: pe } = await sb.rpc("guest_upload_pending", { p_project: b.project, p_id: b.done });
    if (pe && pe.code !== "PGRST202") return msg(pe);
    const pf = pend as { company?: string; name?: string; type?: string } | null;
    if (pf && pf.company) {
      const chk = await checkStoredHead(sb, `${pf.company}/${b.done}`, String(pf.type), String(pf.name));
      if (!chk.ok && chk.status === 400) return NextResponse.json({ error: chk.reason, code: "content_mismatch" }, { status: 400, headers: NO_STORE });
      if (!chk.ok && !chk.missing) return bad("Couldn’t check that file. Please try again.", 500);
      // missing: not uploaded (guest_file_done refuses it below)
    }
    const note = typeof b.note === "string" ? b.note.slice(0, 500) : null;
    const { error } = await sb.rpc("guest_file_done", { p_project: b.project, p_page: b.page, p_item: item, p_id: b.done, p_note: note });
    return error ? msg(error) : NextResponse.json({ ok: true }, { headers: NO_STORE });
  }
  if (typeof b.name !== "string" || typeof b.type !== "string" || typeof b.size !== "number") return bad();
  const { data, error } = await sb.rpc("guest_new_file", { p_project: b.project, p_page: b.page, p_item: item, p_name: b.name.slice(0, 255), p_type: b.type, p_size: b.size });
  if (error || !data) return msg(error ?? {});
  const r = data as { company: string; id: string };
  // created as the signed-in guest: the storage rule "hub guest upload" (0020) lets them write only this one file
  const { data: signed, error: e2 } = await sb.storage.from("hub-files").createSignedUploadUrl(`${r.company}/${r.id}`);
  if (e2 || !signed) { console.error("guest upload url", e2?.message); return bad("Couldn’t start the upload.", 500); }
  return NextResponse.json({ id: r.id, url: signed.signedUrl }, { headers: NO_STORE });
}
