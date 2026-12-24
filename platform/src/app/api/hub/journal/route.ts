import { NextResponse, type NextRequest } from "next/server";
import { hubCtx, NO_STORE } from "@/lib/hub-api";

export const dynamic = "force-dynamic";
const REF = /^[A-Za-z0-9_.~:@+-]{1,200}$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const ID = /^[0-9a-f]{32}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

// The project journal (0059; plan docs/plans/project-journal.md; DATA-MAP §8ag; page code src/hub/journal.ts).
// Every rule lives in the database functions; this route only checks shapes and passes the person's own session.
// GET  ?project=<ref>&from=<day>&to=<day>                  → journal_days
// POST {op:"share", project, days:[{day, body, photos, count, replaces}]}   → journal_share (owner / admin / office)
//      {op:"unshare", project, day, replaces, hold}                         → journal_unshare
// {off: true} while the database doesn't have 0059 yet: the page keeps the Journal hidden.
function fail(e: { code?: string; message?: string }) {
  if (e.code === "PGRST202" || e.code === "42883") return NextResponse.json({ off: true }, { headers: NO_STORE });
  const m = e.message ?? "";
  if (e.code === "PT409" || e.code === "40001" || e.code === "23505") return NextResponse.json({ error: "conflict", code: "conflict" }, { status: 409, headers: NO_STORE });
  if (e.code === "42501") return NextResponse.json({ error: m || "not allowed", code: "denied" }, { status: 403, headers: NO_STORE });
  if (e.code === "22023" || e.code === "54000") return NextResponse.json({ error: m.slice(0, 300), code: "bad" }, { status: 400, headers: NO_STORE });
  return NextResponse.json({ error: "failed" }, { status: 500, headers: NO_STORE });
}
const bad = () => NextResponse.json({ error: "bad request" }, { status: 400, headers: NO_STORE });
const okRef = (r: unknown): r is string => typeof r === "string" && REF.test(r) && r !== "." && r !== ".." && r !== "_other";
const okDay = (d: unknown): d is string => typeof d === "string" && DAY.test(d);
const okRow = (r: unknown) => r == null || (typeof r === "string" && UUID.test(r));

export async function GET(request: NextRequest) {
  const c = await hubCtx(request);
  if ("error" in c) return c.error;
  const sp = request.nextUrl.searchParams, ref = sp.get("project"), from = sp.get("from"), to = sp.get("to");
  if (!okRef(ref) || !okDay(from) || !okDay(to)) return bad();
  const { data, error } = await c.sb.rpc("journal_days", { p_company: c.cid, p_ref: ref, p_from: from, p_to: to });
  // not on this job: an expected answer, so 200, not a console error (as in /api/hub/dailylog)
  if (error?.code === "42501") return NextResponse.json({ denied: true }, { headers: NO_STORE });
  return error ? fail(error) : NextResponse.json({ data: data ?? null }, { headers: NO_STORE });
}

export async function POST(request: NextRequest) {
  const c = await hubCtx(request);
  if ("error" in c) return c.error;
  const b = await request.json().catch(() => null) as Record<string, unknown> | null;
  if (!b || !okRef(b.project)) return bad();
  let res;
  if (b.op === "share") {
    const days = b.days;
    if (!Array.isArray(days) || days.length < 1 || days.length > 7) return bad();
    const clean = [];
    for (const d of days as Record<string, unknown>[]) {
      if (!d || typeof d !== "object" || !okDay(d.day) || typeof d.body !== "string" || d.body.length > 2000 || !okRow(d.replaces)
        || !Number.isInteger(d.count) || !Array.isArray(d.photos) || d.photos.length > 12 || !d.photos.every((x) => typeof x === "string" && ID.test(x))) return bad();
      clean.push({ day: d.day, body: d.body, photos: d.photos, count: d.count, replaces: d.replaces ?? null });
    }
    res = await c.sb.rpc("journal_share", { p_company: c.cid, p_ref: b.project, p_days: clean });
  } else if (b.op === "unshare") {
    if (!okDay(b.day) || !okRow(b.replaces) || typeof b.hold !== "boolean") return bad();
    res = await c.sb.rpc("journal_unshare", { p_company: c.cid, p_ref: b.project, p_day: b.day, p_replaces: b.replaces ?? null, p_hold: b.hold });
  } else return bad();
  return res.error ? fail(res.error) : NextResponse.json({ data: res.data ?? null }, { headers: NO_STORE });
}
