import { NextResponse, type NextRequest } from "next/server";
import { dbError, hubCtx, NO_STORE, okPath, safeRecord } from "@/lib/hub-api";

export const dynamic = "force-dynamic";

// Save one Hub record: {path, op: "set" | "merge" | "delete", data?}. The database checks
// who may change what and keeps the previous version.
export async function POST(request: NextRequest) {
  const c = await hubCtx(request);
  if ("error" in c) return c.error;
  const body = await request.json().catch(() => null) as { path?: unknown; op?: unknown; data?: unknown } | null;
  if (!body || !okPath(body.path) || !["set", "merge", "delete"].includes(String(body.op))) {
    return NextResponse.json({ error: "Bad request." }, { status: 400, headers: NO_STORE });
  }
  if (body.op !== "delete" && (!body.data || typeof body.data !== "object" || Array.isArray(body.data) || !safeRecord(body.data))) {
    return NextResponse.json({ error: "Bad request." }, { status: 400, headers: NO_STORE });
  }
  const { data, error } = await c.sb.rpc("hub_write", { p_company: c.cid, p_path: body.path, p_op: body.op, p_data: body.op === "delete" ? null : body.data });
  if (error) { console.error("hub_write", error.code, error.message); return dbError(error); }
  return NextResponse.json({ version: data }, { headers: NO_STORE });
}
