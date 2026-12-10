import { NextResponse, type NextRequest } from "next/server";
import { dbError, hubCtx, NO_STORE } from "@/lib/hub-api";

export const dynamic = "force-dynamic";
const REF = /^[A-Za-z0-9_.~:@+-]{1,200}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const FILE = /^[0-9a-f]{32}$/;
const okRef = (v: unknown): v is string => typeof v === "string" && REF.test(v) && v !== "." && v !== "..";
const JOB_COLS = "id, project_ref, name, plan_doc, plan_file, spec_doc, spec_file, status, started_by_name, created_at, claimed_at, finished_at, progress, error, takeoff_id, summary";

// AI takeoff jobs (0044; estimator Phase 4, option A; runbook docs/runbooks/takeoff-worker.md).
//   GET  ?project=<ref>   → {jobs, sets, canStart}   the project's jobs (money people: row-level security) and its plan /
//                                                    spec PDFs (plan_hub, project staff only)
//   GET                   → {jobs}                   the company's 30 latest jobs
//   POST {action:"start", project, doc, file, specDoc?, specFile?, name} → {id}   owner / admin / office (takeoff_job_start;
//                                                    the database checks the PDFs and the spend guard)
//   POST {action:"cancel", id} → {ok}                a job that is still waiting
//   POST {action:"project", project} → {id}           the "Upload plans" drop zone (owner 2026-12-10): opens the website
//                                                    side of a Hub project (project_for_hub, 0016; owner/admin/office create
//                                                    it on first use, status active), which takeoff_job_start needs
// The job itself runs in a scheduled Claude session with the company's sync key; nothing here calls an AI service.
// {off: true} while the database doesn't have 0044 yet.
const off = (e: { code?: string }) => e.code === "PGRST202" || e.code === "42883" || e.code === "42P01" || e.code === "PGRST205";

export async function GET(request: NextRequest) {
  const c = await hubCtx(request);
  if ("error" in c) return c.error;
  const ref = request.nextUrl.searchParams.get("project");
  if (ref !== null && !okRef(ref)) return NextResponse.json({ error: "bad project" }, { status: 400, headers: NO_STORE });
  let q = c.sb.from("takeoff_jobs").select(JOB_COLS).eq("company_id", c.cid).order("created_at", { ascending: false }).limit(30);
  if (ref) q = q.eq("project_ref", ref);
  const { data: jobs, error } = await q;
  if (error) return off(error) ? NextResponse.json({ off: true }, { headers: NO_STORE }) : dbError(error);
  if (!ref) return NextResponse.json({ jobs: jobs ?? [] }, { headers: NO_STORE });
  const { data: hub, error: e2 } = await c.sb.rpc("plan_hub", { p_company: c.cid, p_ref: ref });
  const h = (e2 ? null : hub) as { project?: string | null; canTakeoff?: boolean; sets?: { doc: string; title: string; type?: string; rev?: string; current?: boolean; pdfs?: { id: string; name: string }[] }[] } | null;
  const sets = (h?.sets ?? []).filter((s) => Array.isArray(s.pdfs) && s.pdfs.length)
    .map((s) => ({ doc: s.doc, title: s.title, type: s.type ?? "", rev: s.rev ?? "", current: s.current !== false, pdfs: s.pdfs }));
  return NextResponse.json({ jobs: jobs ?? [], sets, project: h?.project ?? null, canStart: !!h?.canTakeoff && !!h?.project }, { headers: NO_STORE });
}

export async function POST(request: NextRequest) {
  const c = await hubCtx(request);
  if ("error" in c) return c.error;
  const b = await request.json().catch(() => null) as Record<string, unknown> | null;
  if (!b || typeof b !== "object") return NextResponse.json({ error: "Bad request." }, { status: 400, headers: NO_STORE });
  if (b.action === "cancel") {
    if (typeof b.id !== "string" || !UUID.test(b.id)) return NextResponse.json({ error: "Bad request." }, { status: 400, headers: NO_STORE });
    const { error } = await c.sb.rpc("takeoff_job_cancel", { p_job: b.id });
    if (error) return error.code === "22023" ? NextResponse.json({ error: error.message, code: "state" }, { status: 400, headers: NO_STORE }) : dbError(error);
    return NextResponse.json({ ok: true }, { headers: NO_STORE });
  }
  if (b.action === "project") {
    if (!okRef(b.project)) return NextResponse.json({ error: "Bad request." }, { status: 400, headers: NO_STORE });
    const { data, error } = await c.sb.rpc("project_for_hub", { p_company: c.cid, p_ref: b.project });
    if (error) {
      // the database's own plain reasons (not set up yet and not allowed to, not on the project, no such Hub project)
      if (/hasn.t been set up|not on this project|Unknown project/.test(error.message ?? "")) {
        return NextResponse.json({ error: error.message, code: "project" }, { status: 400, headers: NO_STORE });
      }
      return dbError(error);
    }
    return NextResponse.json({ id: data }, { headers: NO_STORE });
  }
  if (b.action !== "start") return NextResponse.json({ error: "Bad request." }, { status: 400, headers: NO_STORE });
  const spec = b.specDoc != null || b.specFile != null;
  if (!okRef(b.project) || !okRef(b.doc) || typeof b.file !== "string" || !FILE.test(b.file) || typeof b.name !== "string"
      || (spec && (!okRef(b.specDoc) || typeof b.specFile !== "string" || !FILE.test(b.specFile)))) {
    return NextResponse.json({ error: "Bad request." }, { status: 400, headers: NO_STORE });
  }
  const { data, error } = await c.sb.rpc("takeoff_job_start", { p_company: c.cid, p_ref: b.project, p_doc: b.doc, p_file: b.file,
    p_spec_doc: spec ? b.specDoc : null, p_spec_file: spec ? b.specFile : null, p_name: b.name.slice(0, 160) });
  if (error) {
    if (off(error)) return NextResponse.json({ off: true }, { status: 400, headers: NO_STORE });
    // the database's own plain reasons: a bad plan set or name (22023), one already running (23505), the spend guard (54000)
    const code = error.code === "23505" ? "busy" : error.code === "54000" ? "limit" : error.code === "22023" ? "bad" : null;
    if (code) return NextResponse.json({ error: error.message, code }, { status: 400, headers: NO_STORE });
    return dbError(error);
  }
  return NextResponse.json({ id: data }, { headers: NO_STORE });
}
