import { NextResponse, type NextRequest } from "next/server";
import { dbError, hubCtx, NO_STORE, safeRecord } from "@/lib/hub-api";
import { cleanSub, okSubId, subSlug, SUBS_COLL, type Sub } from "@/lib/subs-core";

export const dynamic = "force-dynamic";

// Save one card of the Subcontractors page (src/hub/subs.ts):
//   {id: null, base: null, data}      add a business (the id is made from its name)
//   {id, base: <rev>, data}           change it — refused with 409 if someone changed it since the page loaded
//   {id, base: <rev>, op: "delete"}   remove it (same check)
// The card is checked with src/lib/subs-core.ts (business contact info only, nothing C3-looking, https websites,
// EAS Framing only under "Our crew") and written with hub_write, so the database still decides who may change subs/*
// (the money people) and keeps the previous version in the history. Version check: the card's `rev` is compared with
// the stored one just before the write (hub_write has no base-version argument; the window between the read and the
// write is milliseconds).
type Body = { id?: unknown; base?: unknown; op?: unknown; data?: unknown };
const bad = (error = "Bad request.") => NextResponse.json({ error }, { status: 400, headers: NO_STORE });

export async function POST(request: NextRequest) {
  const c = await hubCtx(request);
  if ("error" in c) return c.error;
  const raw = await request.text();
  if (raw.length > 64_000) return bad("That card is too large to save.");
  let body: Body | null = null;
  try { body = JSON.parse(raw) as Body; } catch { return bad(); }
  if (!body || typeof body !== "object" || Array.isArray(body)) return bad();
  const del = body.op === "delete";
  if (body.op != null && !del) return bad();
  if (body.id != null && !okSubId(body.id)) return bad();
  if (body.id != null && !(typeof body.base === "number" && Number.isInteger(body.base) && body.base >= 0)) return bad();
  if (del && body.id == null) return bad();

  // what is stored now (staff only; the database returns nothing to anyone else)
  const { data: rows, error: readErr } = await c.sb.rpc("hub_read", { p_company: c.cid, p_parent: SUBS_COLL });
  if (readErr) { console.error("hub_read subs", readErr.code, readErr.message); return dbError(readErr); }
  const cur = new Map(((rows ?? []) as { doc_id: string; data: Partial<Sub> | null }[]).map((r) => [r.doc_id, r.data]));

  let id: string;
  if (body.id != null) {
    id = body.id as string;
    const now = cur.get(id);
    if (!now) return NextResponse.json({ error: "That card isn’t there any more. Refresh the page." }, { status: 409, headers: NO_STORE });
    if ((Number(now.rev) || 0) !== body.base) return NextResponse.json({ error: "Someone else just changed this. Refresh and try again." }, { status: 409, headers: NO_STORE });
  } else {
    const d = body.data as { name?: unknown } | null;
    const base = subSlug(typeof d?.name === "string" ? d.name : "");
    id = base; for (let n = 2; cur.has(id); n++) id = `${base}-${n}`.slice(0, 80);
  }

  if (del) {
    const { error } = await c.sb.rpc("hub_write", { p_company: c.cid, p_path: `${SUBS_COLL}/${id}`, p_op: "delete", p_data: null });
    if (error) { console.error("hub_write subs", error.code, error.message); return dbError(error); }
    return NextResponse.json({ id, deleted: true }, { headers: NO_STORE });
  }
  if (!body.data || typeof body.data !== "object" || Array.isArray(body.data) || !safeRecord(body.data)) return bad();
  const rev = body.id != null ? (body.base as number) + 1 : 1;
  const { sub, errors } = cleanSub(body.data, { name: c.ctx.name ?? "Staff", origin: "staff", now: new Date().toISOString(), rev });
  if (errors.length) return NextResponse.json({ error: `Not saved: ${errors[0]}.`, errors }, { status: 400, headers: NO_STORE });
  const { error } = await c.sb.rpc("hub_write", { p_company: c.cid, p_path: `${SUBS_COLL}/${id}`, p_op: "set", p_data: sub });
  if (error) { console.error("hub_write subs", error.code, error.message); return dbError(error); }
  return NextResponse.json({ id, data: sub }, { headers: NO_STORE });
}
