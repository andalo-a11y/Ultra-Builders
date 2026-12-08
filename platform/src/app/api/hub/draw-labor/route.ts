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
// "Other location" hours (0032, project_ref "_other": shop, office, store runs) are never billed to a project. For the
// office to look at, the same people's Other hours in the same period come back separately as `other` (with the typed
// place), and the draw panel lists them under "Not on a project" without pricing them.
//   GET ?project=<hub project id>&from=YYYY-MM-DD&to=YYYY-MM-DD   (from may be empty: since the start of the job)
export async function GET(request: NextRequest) {
  const sp = request.nextUrl.searchParams;
  const project = sp.get("project") ?? "", from = sp.get("from") ?? "", to = sp.get("to") ?? "";
  if (!PROJECT.test(project) || project === "_other" || (from !== "" && !isDay(from)) || !isDay(to) || (from !== "" && from > to)) return NextResponse.json({ error: "bad request" }, { status: 400, headers: NO_STORE });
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
  // the same people's "Other location" hours in the period (not billed; office review only)
  const people = [...new Set(entries.map((e) => e.userId))];
  let other: { userId: string; name: string; day: string; minutes: number; approved: boolean; place: string }[] = [];
  if (people.length) {
    let oq = sb.from("time_entries").select("user_id, project_name, clock_in, clock_out, break_min, approved_at, out_status")
      .eq("company_id", ctx.active.id).eq("project_ref", "_other").in("user_id", people.slice(0, 200)).not("clock_out", "is", null)
      .lt("clock_in", fromLocal(addDays(to, 1) + "T00:00").toISOString()).order("clock_in").limit(2000);
    if (from) oq = oq.gte("clock_in", fromLocal(from + "T00:00").toISOString());
    const { data: od } = await oq;
    other = ((od ?? []) as (Pick<TimeEntry, "user_id" | "project_name" | "clock_in" | "clock_out" | "break_min" | "approved_at" | "out_status">)[]).map((e) => ({
      userId: e.user_id, name: team.names.get(e.user_id) ?? "Former member", day: dayOf(e.clock_in), minutes: Math.round(workedMin(e)), approved: !!e.approved_at, place: e.project_name,
    }));
  }
  return NextResponse.json({ from, to, entries, other }, { headers: NO_STORE });
}
