import { NextResponse, type NextRequest } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";
import { getCtx } from "@/lib/context";

export const NO_STORE = { "cache-control": "private, no-store" };
export const HUB_PATH = /^[A-Za-z0-9_.~:@+-]{1,200}(\/[A-Za-z0-9_.~:@+-]{1,200}){1,14}$/;
export const okPath = (p: unknown): p is string =>
  typeof p === "string" && HUB_PATH.test(p) && !/(^|\/)\.\.?(\/|$)/.test(p) && p.split("/").length % 2 === 0;

// Record contents may not carry the keys "__proto__", "constructor" or "prototype" at any depth: pages merge records
// into objects, and those keys would change how every object behaves (security audit 2026-12-06, check 16).
const BAD_KEYS = new Set(["__proto__", "constructor", "prototype"]);
export function safeRecord(v: unknown, depth = 0): boolean {
  if (depth > 20) return false;
  if (Array.isArray(v)) return v.every((x) => safeRecord(x, depth + 1));
  if (v && typeof v === "object") {
    for (const k of Object.keys(v)) if (BAD_KEYS.has(k) || !safeRecord((v as Record<string, unknown>)[k], depth + 1)) return false;
  }
  return true;
}

// Signed-in staff member's Supabase client + active company, for the Hub API routes.
// POSTs must come from this site (blocks cross-site form posts).
export async function hubCtx(request: NextRequest) {
  if (request.method !== "GET") {
    const origin = request.headers.get("origin");
    const site = process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, "") ?? request.nextUrl.origin;
    if (!origin || (origin !== site && origin !== request.nextUrl.origin)) {
      return { error: NextResponse.json({ error: "Not allowed." }, { status: 403, headers: NO_STORE }) };
    }
  }
  const ctx = await getCtx();
  if (!ctx.active) return { error: NextResponse.json({ error: "No company selected." }, { status: 403, headers: NO_STORE }) };
  return { sb: await supabaseServer(), cid: ctx.active.id, ctx };
}

// Database errors → a status and a plain message for the page's toast.
export function dbError(e: { code?: string; message?: string }) {
  const m = e.message ?? "";
  if (e.code === "42501") return NextResponse.json({ error: m.startsWith("The Project Hub") || m.startsWith("You don") ? m : "You don’t have permission to change that." }, { status: 403, headers: NO_STORE });
  // a stale version: PT409 since 0026/0034 (40001 kept for a database without them; the API retried that one forever)
  if (e.code === "40001" || e.code === "PT409") return NextResponse.json({ error: "Someone else just changed this. Refresh and try again.", code: "conflict" }, { status: 409, headers: NO_STORE });
  // 0034: an amount or date the Hub can't store ("That amount isn't a number or is too large (amount)…")
  if (e.code === "22023" && /^That (amount|date|address|project fact|draw package) /.test(m)) return NextResponse.json({ error: m, code: "bad_value" }, { status: 400, headers: NO_STORE });
  if (/unsupported_type|too_large/.test(m)) return NextResponse.json({ error: m.match(/unsupported_type|too_large/)![0], code: m.match(/unsupported_type|too_large/)![0] }, { status: 400, headers: NO_STORE });
  if (/hub_docs_size/.test(m)) return NextResponse.json({ error: "That record is too large to save." }, { status: 400, headers: NO_STORE });
  return NextResponse.json({ error: "Couldn’t save that. Please try again." }, { status: 500, headers: NO_STORE });
}
