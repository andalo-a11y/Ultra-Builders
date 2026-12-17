import type { SupabaseClient } from "@supabase/supabase-js";
import { isManager } from "@/lib/roles";
import type { CompanyRole } from "@/lib/types";
import { ENTRY_COLS, withSentTimes, addDays, fromLocal, mondayOf, today, type TimeEntry } from "@/lib/time";
import { fmtClock, hubProjects } from "./data";
import type { CrewRow } from "./Crew";
import { autoCloseDue, clockUnsure } from "@/lib/autoclose";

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
  // fresh: Next.js hands back the SAME answer for an identical GET made twice while one page renders (request
  // memoization), so the read after the sweep was silently the first read again. Its own abort signal opts it out
  // (Next.js docs: fetch with a signal is not memoized). Found 2026-12-17 via the "next morning" rehearsal check.
  const mineQ = (fresh = false) => {
    const q = sb.from("time_entries").select(ENTRY_COLS).eq("company_id", cid).eq("user_id", ctx.userId)
      .or(`clock_in.gte.${since},clock_out.is.null,out_status.eq.auto_closed`).order("clock_in", { ascending: false }).limit(200);
    return fresh ? q.abortSignal(new AbortController().signal) : q;
  };
  const [sweep0, { data: consent, error: notReady }, { data: mine, error: mineErr }, projects, { data: sites }, mem0, { data: rs }, mgrCrew] = await Promise.all([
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
  // who may see the crew comes from authorization (codex R4-06): the role (managers) or the foreman switch on the
  // membership, never from whether a crew list happened to load. The membership read failing is tried once more, then
  // fails loudly like my entries do, so a foreman is never silently shown a clock without the crew.
  let mem = mem0 as { data: unknown; error: unknown };
  if (mem.error) mem = await sb.from("company_members").select("foreman").eq("company_id", cid).eq("user_id", ctx.userId).maybeSingle();
  if (mem.error) throw new Error("membership could not be read");
  const foreman = !!(mem.data as { foreman?: boolean } | null)?.foreman;
  const crewAccess = manager || foreman;
  // My entries decide which button the clock shows (in / out): if they can't be read, fail loudly (the page or the Hub
  // panel shows "didn't load" with Try again) rather than show an empty clock someone could act on (audit F12).
  if (mineErr) throw new Error("time entries could not be read");
  // The sweep runs alongside the first batch of reads (for speed). If it closed a shift, or if any shift in what was read
  // has reached the database's auto-close time (6 pm Denver, or 12 h; autoCloseAt mirrors the SQL), my entries and a
  // manager's crew list are read again. Two loads at once (the page and the Hub panel, codex R2-08): one sweep closes
  // the shift, the other read it as open and its own sweep returns 0; that sweep waits on the first one's row lock, so
  // once it has returned the close is committed and the second read sees it. Most loads (no shift due) read only once.
  // The sweep failing (codex R3-04) is not ignored: it is tried once more; if it still fails, shifts it should have
  // closed are shown as unconfirmed (clockUnsure) with Try again, in English and Spanish, never as plain "clocked in".
  let sweep = sweep0 as { data: unknown; error: unknown };
  if (sweep.error) sweep = await sb.rpc("time_sweep", { p_company: cid });
  const swept = sweep.error ? null : sweep.data;
  const crew0 = (mgrCrew && Array.isArray(mgrCrew.data) ? mgrCrew.data : []) as { entry_id?: string | null; clock_in?: string | null }[];
  const swept1 = typeof swept === "number" && swept > 0;
  const mineDue = swept1 || (mine ?? []).some((e) => !e.clock_out && autoCloseDue(e.clock_in));
  const crewDue = manager && (swept1 || mineDue || crew0.some((r) => r.entry_id && r.clock_in && autoCloseDue(r.clock_in)));
  let raw = (mine ?? []) as TimeEntry[], crewNow = mgrCrew;
  if (mineDue || crewDue) {
    const [again, crewAgain] = await Promise.all([mineDue ? mineQ(true) : Promise.resolve(null), crewDue ? sb.rpc("time_crew", { p_company: cid }) : Promise.resolve(mgrCrew)]);
    if (again && again.error) throw new Error("time entries could not be read");
    if (again) raw = (again.data ?? []) as TimeEntry[];
    crewNow = crewAgain;
  }
  // name of whoever clocked me in (profiles of coworkers are visible to staff)
  const byIds = [...new Set(raw.map((e) => e.clocked_by).filter(Boolean))] as string[];
  const [entries, { data: who }, crewRes] = await Promise.all([
    withSentTimes(sb, raw),
    byIds.length ? sb.from("profiles").select("id, full_name").in("id", byIds) : Promise.resolve({ data: [] as { id: string; full_name: string | null }[] }),
    manager ? Promise.resolve(crewNow) : foreman ? sb.rpc("time_crew", { p_company: cid }) : Promise.resolve({ data: null, error: null }),
  ]);
  // a crew list that could not be read again after the sweep: the first read is shown, marked unconfirmed
  // crewRes failing: a manager falls back to the first read (if that one worked), marked unconfirmed; with no good read
  // at all the crew is UNAVAILABLE (null: a retry panel), which is not the same as an EMPTY crew ([]: nobody to show)
  const okList = (r: { data?: unknown; error?: unknown } | null | undefined) => !!r && !r.error && Array.isArray(r.data);
  const crewFailed = crewAccess && !okList(crewRes as { data?: unknown; error?: unknown });
  const crew = !crewAccess ? null : !crewFailed ? (crewRes.data as unknown[]) : manager && okList(mgrCrew as { data?: unknown; error?: unknown }) ? (mgrCrew.data as unknown[]) : null;
  const crewRows = Array.isArray(crew) ? (crew as { entry_id?: string | null; clock_in?: string | null }[]) : [];
  const unsure = clockUnsure({
    sweepFailed: !!sweep.error,
    mineOpen: raw.filter((e) => !e.clock_out).map((e) => e.clock_in),
    crewOpen: crewRows.filter((r) => r.entry_id && r.clock_in).map((r) => r.clock_in as string),
    crewReadFailed: crewFailed,
  });
  const names = Object.fromEntries((who ?? []).map((p) => [p.id as string, (p.full_name as string) ?? ""]));
  const pinned = new Set((sites ?? []).map((s) => s.project_ref as string));
  return {
    manager, crewAccess,
    agreed: !!consent, entries, names, inAt, unsure,
    crew: crewAccess ? (crew as CrewRow[] | null) : null,   // crewAccess: null = couldn't be read (retry), [] = nobody
    projects: projects.map((p) => ({ id: p.id, name: p.name, address: p.address, pinned: pinned.has(p.id) })),
  };
}
