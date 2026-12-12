import type { SupabaseClient } from "@supabase/supabase-js";
import { isManager } from "@/lib/roles";
import type { CompanyRole } from "@/lib/types";
import { ENTRY_COLS, withSentTimes, addDays, fromLocal, mondayOf, today, type TimeEntry } from "@/lib/time";
import { fmtClock, hubProjects } from "./data";
import type { CrewRow } from "./Crew";

// Everything the clock (TimeClock) needs, for the Time page and for the clock inside the Project Hub (/clock/embed).
// null: time tracking isn't set up in this database yet.
export async function loadClock(sb: SupabaseClient, ctx: { userId: string; active: { id: string; role: CompanyRole } }, lang: string) {
  const cid = ctx.active.id;
  await sb.rpc("time_sweep", { p_company: cid });   // closes shifts left open past the cutoff (also runs on a schedule)
  const since = fromLocal(addDays(mondayOf(today()), -7) + "T00:00").toISOString();
  const [{ data: consent, error: notReady }, { data: mine }, projects, { data: sites }, { data: mem }, { data: rs }] = await Promise.all([
    sb.from("time_consents").select("agreed_at").eq("company_id", cid).eq("user_id", ctx.userId).maybeSingle(),
    sb.from("time_entries").select(ENTRY_COLS).eq("company_id", cid).eq("user_id", ctx.userId)
      .or(`clock_in.gte.${since},clock_out.is.null,out_status.eq.auto_closed`).order("clock_in", { ascending: false }).limit(200),
    hubProjects(sb, cid),
    sb.from("job_sites").select("project_ref").eq("company_id", cid),
    sb.from("company_members").select("foreman").eq("company_id", cid).eq("user_id", ctx.userId).maybeSingle(),
    sb.from("time_reminder_settings").select("clock_in_on, clock_in_at").eq("company_id", cid).maybeSingle(),
  ]);
  if (notReady) return null;
  // morning clock-in reminder (0028): on at 8:00 unless the company changed it
  const rem = (rs ?? { clock_in_on: true, clock_in_at: "08:00:00" }) as { clock_in_on: boolean; clock_in_at: string };
  const inAt = rem.clock_in_on ? fmtClock(rem.clock_in_at, lang) : null;
  const entries = await withSentTimes(sb, (mine ?? []) as TimeEntry[]);
  const manager = isManager(ctx.active.role);
  const foreman = !!(mem as { foreman?: boolean } | null)?.foreman;
  const { data: crew } = foreman || manager ? await sb.rpc("time_crew", { p_company: cid }) : { data: null };
  // name of whoever clocked me in (profiles of coworkers are visible to staff)
  const byIds = [...new Set(entries.map((e) => e.clocked_by).filter(Boolean))] as string[];
  const { data: who } = byIds.length ? await sb.from("profiles").select("id, full_name").in("id", byIds) : { data: [] };
  const names = Object.fromEntries((who ?? []).map((p) => [p.id as string, (p.full_name as string) ?? ""]));
  const pinned = new Set((sites ?? []).map((s) => s.project_ref as string));
  return {
    manager,
    agreed: !!consent, entries, names, inAt,
    crew: crew && (crew as CrewRow[]).length ? (crew as CrewRow[]) : null,
    projects: projects.map((p) => ({ id: p.id, name: p.name, address: p.address, pinned: pinned.has(p.id) })),
  };
}
