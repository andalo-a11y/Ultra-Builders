import { NextResponse, type NextRequest } from "next/server";
import { hubCtx, NO_STORE } from "@/lib/hub-api";

export const dynamic = "force-dynamic";

// The page removed an attachment: forget the file if nothing uses it any more, then delete it.
export async function POST(request: NextRequest) {
  const c = await hubCtx(request);
  if ("error" in c) return c.error;
  const body = await request.json().catch(() => null) as { id?: unknown } | null;
  if (!body || typeof body.id !== "string" || !/^[0-9a-f]{32}$/.test(body.id)) return NextResponse.json({ error: "Bad request." }, { status: 400, headers: NO_STORE });
  const { data } = await c.sb.rpc("hub_file_forget", { p_company: c.cid, p_id: body.id });
  if (data) await c.sb.storage.from("hub-files").remove([`${c.cid}/${body.id}`]);
  return NextResponse.json({ ok: true, removed: !!data }, { headers: NO_STORE });
}
