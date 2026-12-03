import { NextResponse, type NextRequest } from "next/server";
import { hubCtx, NO_STORE } from "@/lib/hub-api";

export const dynamic = "force-dynamic";

// Live updates: ?after=-1 → {head}; ?after=N → {head, changes:[{seq, path, parent, id, op, data}]}
export async function GET(request: NextRequest) {
  const c = await hubCtx(request);
  if ("error" in c) return c.error;
  const after = Number(request.nextUrl.searchParams.get("after"));
  if (!Number.isSafeInteger(after) || after < -1) return NextResponse.json({ error: "Bad request." }, { status: 400, headers: NO_STORE });
  if (after === -1) {
    const [{ data: head }, { data: live }] = await Promise.all([c.sb.rpc("hub_head", { p_company: c.cid }), c.sb.rpc("hub_is_live", { p_company: c.cid })]);
    return NextResponse.json({ head: head ?? 0, live: !!live }, { headers: NO_STORE });
  }
  const { data, error } = await c.sb.rpc("hub_changes_since", { p_company: c.cid, p_after: after });
  if (error) return NextResponse.json({ error: "could not load" }, { status: 500, headers: NO_STORE });
  const rows = (data ?? []) as { seq: number; path: string; parent: string; doc_id: string; op: string; data: unknown }[];
  const changes = rows.map((r) => ({ seq: r.seq, path: r.path, parent: r.parent, id: r.doc_id, op: r.op, data: r.data }));
  return NextResponse.json({ head: changes.length ? changes[changes.length - 1].seq : after, more: rows.length >= 1000, changes }, { headers: NO_STORE });
}
