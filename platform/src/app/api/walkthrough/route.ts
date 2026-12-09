import { NextResponse, type NextRequest } from "next/server";
import { dbError, hubCtx, NO_STORE, safeRecord } from "@/lib/hub-api";
import { getLang } from "@/lib/i18n/server";

export const dynamic = "force-dynamic";

// 3D walkthroughs (0035, owner decisions 2026-12-09, DATA-MAP §8ac). Everything runs as the signed-in person; the database
// decides who may do what (build, review, share, archive: owner/admin/office; read: staff as row-level security allows).
//   GET  ?project=<ref>                       → {list:[{id,title,status}]}  a project's walkthroughs (not archived), for its pill
//   POST {action:"status", id, value:"draft"|"reviewed"}
//   POST {action:"share", id, value:boolean}   Reviewed only (the database refuses drafts)
//   POST {action:"archive", id, value:boolean} archive / restore
//   POST {action:"delete", id}                 drafts only
//   POST {action:"save", id?, project, title, doc?, file?, spec_doc?, spec_file?, sheets, model, meta, warnings} → {id}
//   POST {action:"ai", id, ...one sheet}       → the `walkthrough` Edge Function as the person (their token + the anon key);
//                                                it checks the $10 per-build cap before and logs the real tokens after.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const PROJ = /^[A-Za-z0-9_.~:@+-]{1,200}$/;
const FILE = /^[0-9a-f]{32}$/;
const bad = () => NextResponse.json({ error: "Bad request." }, { status: 400, headers: NO_STORE });
const optRef = (v: unknown) => (v == null || v === "" ? null : typeof v === "string" && PROJ.test(v) ? v : undefined);
const optFile = (v: unknown) => (v == null || v === "" ? null : typeof v === "string" && FILE.test(v) ? v : undefined);
const strList = (v: unknown, n: number, len: number) => (Array.isArray(v) && v.length <= n && v.every((s) => typeof s === "string" && s.length <= len) ? v as string[] : null);

function err(e: { code?: string; message?: string }) {
  // our own messages from 0035 ("That plan set isn't on this project's documents", "Only Reviewed …")
  if (e.code === "22023" || e.code === "P0001") return NextResponse.json({ error: (e.message ?? "").slice(0, 200) || "Not valid." }, { status: 400, headers: NO_STORE });
  return dbError(e);
}

export async function GET(request: NextRequest) {
  const c = await hubCtx(request);
  if ("error" in c) return c.error;
  const project = request.nextUrl.searchParams.get("project");
  if (!project || !PROJ.test(project)) return bad();
  const { data, error } = await c.sb.from("walkthrough_models").select("id, title, status").eq("company_id", c.cid).eq("project_ref", project)
    .is("archived_at", null).order("updated_at", { ascending: false }).limit(20);
  return NextResponse.json({ list: error ? [] : data ?? [] }, { headers: NO_STORE });
}

export async function POST(request: NextRequest) {
  const c = await hubCtx(request);
  if ("error" in c) return c.error;
  const b = await request.json().catch(() => null) as Record<string, unknown> | null;
  if (!b || typeof b.action !== "string") return bad();
  const id = typeof b.id === "string" && UUID.test(b.id) ? b.id : null;
  const rpc = async (fn: string, args: Record<string, unknown>) => {
    const { data, error } = await c.sb.rpc(fn, args);
    return error ? err(error) : NextResponse.json({ ok: true, data }, { headers: NO_STORE });
  };
  switch (b.action) {
    case "status":
      if (!id || (b.value !== "draft" && b.value !== "reviewed")) return bad();
      return rpc("walkthrough_set_status", { p_id: id, p_status: b.value });
    case "share":
      if (!id || typeof b.value !== "boolean") return bad();
      return rpc("walkthrough_share", { p_id: id, p_on: b.value });
    case "archive":
      if (!id || typeof b.value !== "boolean") return bad();
      return rpc("walkthrough_archive", { p_id: id, p_on: b.value });
    case "delete":
      if (!id) return bad();
      return rpc("walkthrough_delete", { p_id: id });
    case "save": {
      const project = optRef(b.project), doc = optRef(b.doc), file = optFile(b.file), specDoc = optRef(b.spec_doc), specFile = optFile(b.spec_file);
      const title = typeof b.title === "string" ? b.title.trim().slice(0, 160) : "";
      const sheets = strList(b.sheets ?? [], 60, 40), warnings = strList(b.warnings ?? [], 100, 300);
      if ((b.id != null && !id) || !project || !title || doc === undefined || file === undefined || specDoc === undefined || specFile === undefined || !sheets || !warnings) return bad();
      if (!b.model || typeof b.model !== "object" || Array.isArray(b.model) || !safeRecord(b.model) || (b.meta != null && (typeof b.meta !== "object" || !safeRecord(b.meta)))) return bad();
      const { data, error } = await c.sb.rpc("walkthrough_save", { p_company: c.cid, p_id: id, p_project_ref: project, p_title: title, p_doc: doc, p_file: file,
        p_spec_doc: specDoc, p_spec_file: specFile, p_sheets: sheets, p_model: b.model, p_meta: b.meta ?? {}, p_warnings: warnings });
      return error ? err(error) : NextResponse.json({ id: data }, { headers: NO_STORE });
    }
    case "ai": {
      if (!id) return bad();
      const token = (await c.sb.auth.getSession()).data.session?.access_token;
      if (!token) return NextResponse.json({ error: "Not signed in." }, { status: 401, headers: NO_STORE });
      const { action: _a, ...rest } = b;
      void _a;
      const body = JSON.stringify({ ...rest, company_id: c.cid, lang: await getLang() });
      if (body.length > 6_000_000) return NextResponse.json({ error: "too_large" }, { status: 413, headers: NO_STORE });
      // rehearsal: the function served from this machine (scripts/rehearsal/assistant-host.mjs); unset in production
      const fn = process.env.WALKTHROUGH_FUNCTION_URL || `${process.env.NEXT_PUBLIC_SUPABASE_URL}/functions/v1/walkthrough`;
      try {
        const r = await fetch(fn, { method: "POST", signal: AbortSignal.timeout(170_000), body,
          headers: { apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, authorization: `Bearer ${token}`, "content-type": "application/json" } });
        const j = await r.json().catch(() => null);
        return NextResponse.json(j ?? { error: "Not available." }, { status: r.ok ? 200 : r.status === 403 ? 403 : 502, headers: NO_STORE });
      } catch {
        return NextResponse.json({ error: "Not available." }, { status: 502, headers: NO_STORE });
      }
    }
  }
  return bad();
}
