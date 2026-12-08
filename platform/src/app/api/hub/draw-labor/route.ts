import { NextResponse, type NextRequest } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";
import { getCtx } from "@/lib/context";
import { isManager } from "@/lib/roles";
import { addDays, fromLocal, dayOf, workedMin, type TimeEntry } from "@/lib/time";
import { teamNames } from "@/app/(app)/time/data";

export const dynamic = "force-dynamic";
const NO_STORE = { "cache-control": "private, no-store" };
const PROJECT = /^[A-Za-z0-9_.~:@+-]{1,200}$/;
const isDay = (s: string | null) => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(Date.parse(s));

// Crew hours for "Prepare next draw" (src/hub/drawdraft.ts; owner 2026-12-09): the closed time-clock shifts on one Hub
// project in a date range, with the person's name and paid minutes. Owner, admin and office only (the same people
// who see everyone's hours on the Time pages; RLS on time_entries agrees). Only what the draw needs is returned:
// no locations, no notes, no lunch details. Nothing is stored here; the draft keeps only per-person totals.
//   GET ?project=<hub project id>&from=YYYY-MM-DD&to=YYYY-MM-DD   (from may be empty: since the start of the job)
export async function GET(request: NextRequest) {
  const sp = request.nextUrl.searchParams;
  const project = sp.get("project") ?? "", from = sp.get("from") ?? "", to = sp.get("to") ?? "";
  if (!PROJECT.test(project) || (from !== "" && !isDay(from)) || !isDay(to) || (from !== "" && from > to)) return NextResponse.json({ error: "bad request" }, { status: 400, headers: NO_STORE });
  const ctx = await getCtx();
  if (!ctx.active || !isManager(ctx.active.role)) return NextResponse.json({ error: "office only" }, { status: 403, headers: NO_STORE });
  const sb = await supabaseServer();
  let q = sb.from("time_entries").select("id, user_id, clock_in, clock_out, break_min, approved_at, out_status, work")
    .eq("company_id", ctx.active.id).eq("project_ref", project).not("clock_out", "is", null)
    .lt("clock_in", fromLocal(addDays(to, 1) + "T00:00").toISOString()).order("clock_in").limit(5000);
  if (from) q = q.gte("clock_in", fromLocal(from + "T00:00").toISOString());
  const [{ data, error }, team] = await Promise.all([q, teamNames(sb, ctx.active.id)]);
  if (error) return NextResponse.json({ error: "could not load" }, { status: 500, headers: NO_STORE });
  const entries = ((data ?? []) as (Pick<TimeEntry, "id" | "user_id" | "clock_in" | "clock_out" | "break_min" | "approved_at" | "out_status" | "work">)[]).map((e) => ({
    id: e.id, userId: e.user_id, name: team.names.get(e.user_id) ?? "Former member", day: dayOf(e.clock_in),
    minutes: Math.round(workedMin(e)), approved: !!e.approved_at, work: Array.isArray(e.work) ? e.work : [],
  }));
  return NextResponse.json({ from, to, entries }, { headers: NO_STORE });
}
