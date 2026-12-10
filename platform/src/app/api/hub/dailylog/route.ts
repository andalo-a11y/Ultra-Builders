import { NextResponse, type NextRequest } from "next/server";
import { hubCtx, NO_STORE } from "@/lib/hub-api";
import { getLang } from "@/lib/i18n/server";

export const dynamic = "force-dynamic";
const REF = /^[A-Za-z0-9_.~:@+-]{1,200}$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

// Daily logs and client updates (0042; plan docs/plans/daily-logs.md; DATA-MAP §8ag; page code src/hub/dailylog.ts).
// Every rule lives in the database functions; this route only checks shapes and passes the person's own session.
// GET  ?project=<ref>&date=<day>                → daily_log_get (the log, the crew, the day's calendar and photos)
//      ?project=<ref>&from=&to=&list=1          → daily_log_list (one row per day; project "*" = every job, office only)
//      ?project=<ref>&from=&to=&export=1        → daily_log_export (office; for the PDF made in the browser)
//      ?project=<ref>&updates=1                 → client_update_list
// POST {op, project, date, ...}                 → save / submit / signoff / note / startco / usave / upublish /
//                                                 uwithdraw / udelete / udraft ("Draft it for me": the assistant function)
// {off: true} while the database doesn't have 0042 yet: the page keeps every daily-log screen hidden.
const off = (e: { code?: string }) => e.code === "PGRST202" || e.code === "42883";
function fail(e: { code?: string; message?: string }) {
  if (off(e)) return NextResponse.json({ off: true }, { headers: NO_STORE });
  const m = e.message ?? "";
  if (e.code === "PT409" || e.code === "40001") return NextResponse.json({ error: "conflict", code: "conflict" }, { status: 409, headers: NO_STORE });
  if (e.code === "42501") return NextResponse.json({ error: m || "not allowed", code: "denied" }, { status: 403, headers: NO_STORE });
  // the database's own plain messages (too long, C3 number, EAS Framing, pick a day…) go to the page as they are
  if (e.code === "22023" || e.code === "54000") return NextResponse.json({ error: m.slice(0, 300), code: "bad" }, { status: 400, headers: NO_STORE });
  return NextResponse.json({ error: "failed" }, { status: 500, headers: NO_STORE });
}
const okRef = (r: unknown): r is string => typeof r === "string" && REF.test(r) && r !== "." && r !== ".." && r !== "_other";
const okDay = (d: unknown): d is string => typeof d === "string" && DAY.test(d);
const okVer = (v: unknown) => Number.isInteger(v) && (v as number) >= 0 && (v as number) <= 1_000_000;

export async function GET(request: NextRequest) {
  const c = await hubCtx(request);
  if ("error" in c) return c.error;
  const sp = request.nextUrl.searchParams;
  const ref = sp.get("project") ?? "", from = sp.get("from"), to = sp.get("to"), date = sp.get("date");
  const all = ref === "*";
  if (!all && !okRef(ref)) return NextResponse.json({ error: "bad project" }, { status: 400, headers: NO_STORE });
  let res;
  if (sp.get("list") === "1") {
    if (!okDay(from) || !okDay(to)) return NextResponse.json({ error: "bad days" }, { status: 400, headers: NO_STORE });
    res = await c.sb.rpc("daily_log_list", { p_company: c.cid, p_ref: all ? null : ref, p_from: from, p_to: to });
  } else if (all) {
    return NextResponse.json({ error: "bad project" }, { status: 400, headers: NO_STORE });
  } else if (sp.get("export") === "1") {
    if (!okDay(from) || !okDay(to)) return NextResponse.json({ error: "bad days" }, { status: 400, headers: NO_STORE });
    res = await c.sb.rpc("daily_log_export", { p_company: c.cid, p_ref: ref, p_from: from, p_to: to });
  } else if (sp.get("updates") === "1") {
    res = await c.sb.rpc("client_update_list", { p_company: c.cid, p_ref: ref });
  } else {
    if (!okDay(date)) return NextResponse.json({ error: "bad day" }, { status: 400, headers: NO_STORE });
    res = await c.sb.rpc("daily_log_get", { p_company: c.cid, p_ref: ref, p_date: date });
  }
  // not on this job: an expected answer while the Hub checks whether to show the tab, so 200, not a console error
  if (res.error?.code === "42501") return NextResponse.json({ denied: true }, { headers: NO_STORE });
  if (res.error) return fail(res.error);
  return NextResponse.json({ data: res.data ?? null }, { headers: NO_STORE });
}

export async function POST(request: NextRequest) {
  const c = await hubCtx(request);
  if ("error" in c) return c.error;
  const b = await request.json().catch(() => null) as Record<string, unknown> | null;
  if (!b || typeof b.op !== "string" || !okRef(b.project)) return NextResponse.json({ error: "bad request" }, { status: 400, headers: NO_STORE });
  const p = { p_company: c.cid, p_ref: b.project };
  const obj = (v: unknown) => v && typeof v === "object" && !Array.isArray(v) && JSON.stringify(v).length <= 60_000;
  const logOp = ["save", "submit", "signoff", "note", "startco"].includes(b.op);
  if (logOp && !okDay(b.date)) return NextResponse.json({ error: "bad day" }, { status: 400, headers: NO_STORE });
  const d = { ...p, p_date: b.date };
  let res;
  switch (b.op) {
    case "save":
      if (!obj(b.data) || !okVer(b.version)) return NextResponse.json({ error: "bad request" }, { status: 400, headers: NO_STORE });
      res = await c.sb.rpc("daily_log_save", { ...d, p_data: b.data, p_version: b.version }); break;
    case "submit": case "signoff":
      if (!okVer(b.version)) return NextResponse.json({ error: "bad request" }, { status: 400, headers: NO_STORE });
      res = await c.sb.rpc(b.op === "submit" ? "daily_log_submit" : "daily_log_sign_off", { ...d, p_version: b.version }); break;
    case "note":
      if (typeof b.body !== "string" || b.body.length > 2000 || (b.why != null && (typeof b.why !== "string" || b.why.length > 300))) {
        return NextResponse.json({ error: "bad request" }, { status: 400, headers: NO_STORE });
      }
      res = await c.sb.rpc("daily_log_note_add", { ...d, p_body: b.body, p_why: b.why ?? null }); break;
    case "startco":
      res = await c.sb.rpc("daily_log_start_co", d); break;
    case "usave":
      if (!obj(b.data) || (b.id != null && (typeof b.id !== "string" || !UUID.test(b.id))) || !okVer(b.version ?? 0)) {
        return NextResponse.json({ error: "bad request" }, { status: 400, headers: NO_STORE });
      }
      res = await c.sb.rpc("client_update_save", { ...p, p_id: b.id ?? null, p_data: b.data, p_version: b.version ?? 0 }); break;
    case "upublish": case "uwithdraw": case "udelete":
      if (typeof b.id !== "string" || !UUID.test(b.id) || (b.op === "upublish" && !okVer(b.version))) {
        return NextResponse.json({ error: "bad request" }, { status: 400, headers: NO_STORE });
      }
      res = b.op === "upublish" ? await c.sb.rpc("client_update_publish", { p_company: c.cid, p_id: b.id, p_version: b.version })
        : b.op === "uwithdraw" ? await c.sb.rpc("client_update_withdraw", { p_company: c.cid, p_id: b.id })
        : await c.sb.rpc("client_update_delete", { p_company: c.cid, p_id: b.id });
      break;
    case "udraft": return draft(c, b);
    default: return NextResponse.json({ error: "bad request" }, { status: 400, headers: NO_STORE });
  }
  if (res.error) return fail(res.error);
  return NextResponse.json({ data: res.data ?? null }, { headers: NO_STORE });
}

// "Draft it for me": the assistant function (run as the person: their token + the anon key, never the service key)
// reads client_update_source itself and answers {title, body}. Shown as "AI draft" until the office publishes.
async function draft(c: Exclude<Awaited<ReturnType<typeof hubCtx>>, { error: unknown }>, b: Record<string, unknown>) {
  if (!okDay(b.from) || !okDay(b.to)) return NextResponse.json({ error: "bad days" }, { status: 400, headers: NO_STORE });
  const token = (await c.sb.auth.getSession()).data.session?.access_token;
  if (!token) return NextResponse.json({ error: "failed" }, { status: 401, headers: NO_STORE });
  // rehearsal: the function served from this machine (scripts/rehearsal/assistant-host.mjs); unset in production
  const fn = process.env.NEXT_PUBLIC_ASSISTANT_URL || `${process.env.NEXT_PUBLIC_SUPABASE_URL}/functions/v1/assistant`;
  try {
    const r = await fetch(fn, {
      method: "POST", signal: AbortSignal.timeout(90_000),
      headers: { apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, authorization: `Bearer ${token}`, "content-type": "application/json", origin: process.env.NEXT_PUBLIC_SITE_URL || request0() },
      body: JSON.stringify({ mode: "client_update", company_id: c.cid, project: b.project, from: b.from, to: b.to, lang: await getLang() }),
    });
    const j = await r.json().catch(() => null) as { title?: unknown; body?: unknown; error?: unknown } | null;
    if (!r.ok || !j || typeof j.title !== "string" || typeof j.body !== "string") {
      const why = j && typeof j.error === "string" && /^(budget|no_logs|not_allowed|off)$/.test(j.error) ? j.error : "failed";
      return NextResponse.json({ error: why }, { status: r.status === 403 ? 403 : 502, headers: NO_STORE });
    }
    return NextResponse.json({ data: { title: j.title.slice(0, 120), body: j.body.slice(0, 4000) } }, { headers: NO_STORE });
  } catch {
    return NextResponse.json({ error: "failed" }, { status: 502, headers: NO_STORE });
  }
}
const request0 = () => "http://localhost:3000";
