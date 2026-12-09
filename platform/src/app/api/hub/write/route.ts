import { NextResponse, type NextRequest } from "next/server";
import { dbError, hubCtx, NO_STORE, okPath, safeRecord } from "@/lib/hub-api";

export const dynamic = "force-dynamic";

// Save one Hub record: {path, op: "set" | "merge" | "delete", data?, base?}. The database checks
// who may change what and keeps the previous version.
// base (0034, optional): the version of the record the page read (-1 = "must not exist yet"). If someone else saved
// since, the save is refused with 409 {code: "conflict"} and the page shows their version (src/hub/shim.ts). Without
// base the save is unversioned, as before (scripts, older pages). On a database without 0034 (hub_write_checked
// missing, PGRST202) the save falls back to the unversioned one, so this route works whichever is deployed first.
export async function POST(request: NextRequest) {
  const c = await hubCtx(request);
  if ("error" in c) return c.error;
  const body = await request.json().catch(() => null) as { path?: unknown; op?: unknown; data?: unknown; base?: unknown } | null;
  if (!body || !okPath(body.path) || !["set", "merge", "delete"].includes(String(body.op))) {
    return NextResponse.json({ error: "Bad request." }, { status: 400, headers: NO_STORE });
  }
  if (body.op !== "delete" && (!body.data || typeof body.data !== "object" || Array.isArray(body.data) || !safeRecord(body.data))) {
    return NextResponse.json({ error: "Bad request." }, { status: 400, headers: NO_STORE });
  }
  if (body.base !== undefined && body.base !== null && !(Number.isSafeInteger(body.base) && (body.base as number) >= -1)) {
    return NextResponse.json({ error: "Bad request." }, { status: 400, headers: NO_STORE });
  }
  const args = { p_company: c.cid, p_path: body.path, p_op: body.op, p_data: body.op === "delete" ? null : body.data };
  let res = typeof body.base === "number"
    ? await c.sb.rpc("hub_write_checked", { ...args, p_base: body.base })
    : await c.sb.rpc("hub_write", args);
  if (res.error?.code === "PGRST202" && typeof body.base === "number") res = await c.sb.rpc("hub_write", args);   // database before 0034
  const { data, error } = res;
  if (error) { console.error("hub_write", error.code, error.message); return dbError(error); }
  return NextResponse.json({ version: data }, { headers: NO_STORE });
}
