import { NextResponse, type NextRequest } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";
import { getCtx } from "@/lib/context";

export const dynamic = "force-dynamic";
const NO_STORE = { "cache-control": "private, no-store" };
const ID = /^[A-Za-z0-9_.~:@+-]{1,200}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

// What a guest can do from the Hub (owner decisions 2026-12-07). ?c=<company>. The database checks every one:
//   {kind: "done", ref, doc}                       a sub marks its OWN punch item Done (0024 portal_punch_done)
//   {kind: "rfi", project, subject, question, reference}   ask a question (needs the RFIs screen; 0018 guest_rfi_submit)
//   {kind: "note", project, type, title, details, starts, ends}   leave a schedule note (0013 guest_note_save)
// Photos go through /api/guest/upload (0020). Nothing else: no edits, no deletes, no comments.
export async function POST(request: NextRequest) {
  const origin = request.headers.get("origin");
  const site = process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, "") ?? request.nextUrl.origin;
  if (!origin || (origin !== site && origin !== request.nextUrl.origin)) return NextResponse.json({ error: "Not allowed." }, { status: 403, headers: NO_STORE });
  const company = request.nextUrl.searchParams.get("c");
  const b = await request.json().catch(() => null) as Record<string, unknown> | null;
  const bad = () => NextResponse.json({ error: "Bad request." }, { status: 400, headers: NO_STORE });
  if (!company || !UUID.test(company) || !b) return bad();
  await getCtx();
  const sb = await supabaseServer();
  let res;
  if (b.kind === "done") {
    if (typeof b.ref !== "string" || typeof b.doc !== "string" || !ID.test(b.ref) || !ID.test(b.doc)) return bad();
    res = await sb.rpc("portal_punch_done", { p_company: company, p_ref: b.ref, p_doc: b.doc });
  } else if (b.kind === "rfi") {
    if (typeof b.project !== "string" || !UUID.test(b.project)) return bad();
    res = await sb.rpc("guest_rfi_submit", { p_project: b.project, p_subject: str(b.subject, 200), p_question: str(b.question, 4000), p_reference: str(b.reference, 200) });
  } else if (b.kind === "note") {
    const type = b.type === "visit" || b.type === "on_site" ? b.type : "note";
    const starts = typeof b.starts === "string" && DAY.test(b.starts) ? b.starts : null;
    const ends = typeof b.ends === "string" && DAY.test(b.ends) && b.ends !== starts ? b.ends : null;
    if (typeof b.project !== "string" || !UUID.test(b.project) || !str(b.title, 120) || (type !== "note" && !starts)) return bad();
    res = await sb.rpc("guest_note_save", { p_project: b.project, p_id: null, p_kind: type, p_title: str(b.title, 120), p_details: str(b.details, 1000), p_starts: starts, p_ends: ends });
  } else return bad();
  if (res.error) {
    const denied = res.error.code === "42501", plain = res.error.code === "22023";
    return NextResponse.json({ error: denied ? "That isn’t available to you." : plain ? res.error.message : "Couldn’t save that. Please try again." },
      { status: denied ? 403 : plain ? 400 : 500, headers: NO_STORE });
  }
  return NextResponse.json({ ok: true }, { headers: NO_STORE });
}
