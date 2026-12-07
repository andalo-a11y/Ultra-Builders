import { NextResponse, type NextRequest } from "next/server";
import { dbError, hubCtx, NO_STORE } from "@/lib/hub-api";

export const dynamic = "force-dynamic";

// Uploads go straight from the browser to storage (files can be bigger than a server request allows):
//   POST {name, type, size, money?} → {id, url}   register the file and get a one-time upload link
//                             (money:false = not for an invoice/estimate/CO/draw, so field staff can open it)
//   POST {done: id}           → {ok}        after the browser finished uploading
export async function POST(request: NextRequest) {
  const c = await hubCtx(request);
  if ("error" in c) return c.error;
  const body = await request.json().catch(() => null) as { name?: unknown; type?: unknown; size?: unknown; money?: unknown; done?: unknown } | null;
  if (body && typeof body.done === "string") {
    if (!/^[0-9a-f]{32}$/.test(body.done)) return NextResponse.json({ error: "Bad request." }, { status: 400, headers: NO_STORE });
    const { data, error } = await c.sb.rpc("hub_file_stored", { p_company: c.cid, p_id: body.done });
    if (error || !data) return NextResponse.json({ error: "Upload not recorded." }, { status: 400, headers: NO_STORE });
    return NextResponse.json({ ok: true }, { headers: NO_STORE });
  }
  if (!body || typeof body.name !== "string" || typeof body.type !== "string" || typeof body.size !== "number") {
    return NextResponse.json({ error: "Bad request." }, { status: 400, headers: NO_STORE });
  }
  const { data: id, error } = await c.sb.rpc("hub_new_file", { p_company: c.cid, p_name: body.name.slice(0, 255), p_type: body.type, p_size: body.size, p_money: body.money !== false });
  if (error) return dbError(error);
  const { data: signed, error: e2 } = await c.sb.storage.from("hub-files").createSignedUploadUrl(`${c.cid}/${id}`);
  if (e2 || !signed) { console.error("hub upload url", e2?.message); return NextResponse.json({ error: "Couldn’t start the upload." }, { status: 500, headers: NO_STORE }); }
  return NextResponse.json({ id, url: signed.signedUrl }, { headers: NO_STORE });
}
