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
  const since = fromLocal(addDays(mondayOf(today()), -7) + "T00:00").toISOString();
  // Speed (2026-12-15): three trips to the database in a row instead of up to five — the sweep, then everything that
  // doesn't depend on anything else (managers' crew list included), then what needs those answers (sent times of
  // offline taps, names of whoever clocked me in, a foreman's crew list), together.
  // 2026-12-16: the sweep (closes shifts left open past the cutoff; also runs on a schedule) now runs alongside the
  // first batch instead of before it, one trip fewer; in the rare case it closed a shift, my entries are read again.
  const manager = isManager(ctx.active.role);
  const mineQ = () => sb.from("time_entries").select(ENTRY_COLS).eq("company_id", cid).eq("user_id", ctx.userId)
    .or(`clock_in.gte.${since},clock_out.is.null,out_status.eq.auto_closed`).order("clock_in", { ascending: false }).limit(200);
  const [{ data: swept }, { data: consent, error: notReady }, { data: mine, error: mineErr }, projects, { data: sites }, { data: mem }, { data: rs }, mgrCrew] = await Promise.all([
    sb.rpc("time_sweep", { p_company: cid }),
    sb.from("time_consents").select("agreed_at").eq("company_id", cid).eq("user_id", ctx.userId).maybeSingle(),
    mineQ(),
    hubProjects(sb, cid),
    sb.from("job_sites").select("project_ref").eq("company_id", cid),
    sb.from("company_members").select("foreman").eq("company_id", cid).eq("user_id", ctx.userId).maybeSingle(),
    sb.from("time_reminder_settings").select("clock_in_on, clock_in_at").eq("company_id", cid).maybeSingle(),
    manager ? sb.rpc("time_crew", { p_company: cid }) : Promise.resolve({ data: null }),
  ]);
  if (notReady) return null;
  // morning clock-in reminder (0028): on at 8:00 unless the company changed it
  const rem = (rs ?? { clock_in_on: true, clock_in_at: "08:00:00" }) as { clock_in_on: boolean; clock_in_at: string };
  const inAt = rem.clock_in_on ? fmtClock(rem.clock_in_at, lang) : null;
  const foreman = !!(mem as { foreman?: boolean } | null)?.foreman;
  // My entries decide which button the clock shows (in / out): if they can't be read, fail loudly (the page or the Hub
  // panel shows "didn't load" with Try again) rather than show an empty clock someone could act on (audit F12).
  if (mineErr) throw new Error("time entries could not be read");
  // The sweep closed a shift while the first batch was being read: my entries AND a manager's crew list are read again,
  // so neither shows the shift as still open (audit F11). Two loads can run at once (the page and the Hub panel): one
  // closes the shift (swept = 1) while the other read it as open and its own sweep returns 0. The sweep is an UPDATE,
  // so once ours has returned the other one's close is committed; a shift of mine still open after 6 h is therefore
  // read again too (rare: only long or forgotten shifts), so neither copy shows a closed shift as running.
  const longOpen = (mine ?? []).some((e) => !e.clock_out && Date.now() - Date.parse(e.clock_in) > 6 * 3600_000);
  const sweptSome = (typeof swept === "number" && swept > 0) || longOpen;
  let raw = (mine ?? []) as TimeEntry[], crewNow = mgrCrew;
  if (sweptSome) {
    const [again, crewAgain] = await Promise.all([mineQ(), manager ? sb.rpc("time_crew", { p_company: cid }) : Promise.resolve(mgrCrew)]);
    if (again.error) throw new Error("time entries could not be read");
    raw = (again.data ?? []) as TimeEntry[]; crewNow = crewAgain;
  }
  // name of whoever clocked me in (profiles of coworkers are visible to staff)
  const byIds = [...new Set(raw.map((e) => e.clocked_by).filter(Boolean))] as string[];
  const [entries, { data: who }, { data: crew }] = await Promise.all([
    withSentTimes(sb, raw),
    byIds.length ? sb.from("profiles").select("id, full_name").in("id", byIds) : Promise.resolve({ data: [] as { id: string; full_name: string | null }[] }),
    manager ? Promise.resolve(crewNow) : foreman ? sb.rpc("time_crew", { p_company: cid }) : Promise.resolve({ data: null }),
  ]);
  const names = Object.fromEntries((who ?? []).map((p) => [p.id as string, (p.full_name as string) ?? ""]));
  const pinned = new Set((sites ?? []).map((s) => s.project_ref as string));
  return {
    manager,
    agreed: !!consent, entries, names, inAt,
    crew: crew && (crew as CrewRow[]).length ? (crew as CrewRow[]) : null,
    projects: projects.map((p) => ({ id: p.id, name: p.name, address: p.address, pinned: pinned.has(p.id) })),
  };
}
