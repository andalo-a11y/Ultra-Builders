import Link from "next/link";
import { redirect } from "next/navigation";
import { getCtx } from "@/lib/context";
import { isManager } from "@/lib/roles";
import { supabaseServer } from "@/lib/supabase/server";
import { ENTRY_COLS, addDays, fromLocal, mondayOf, today, type TimeEntry } from "@/lib/time";
import { hubProjects } from "./data";
import TimeClock from "./TimeClock";
import type { CrewRow } from "./Crew";
export const metadata = { title: "Time" };

// Time: big-button clock in English or Spanish; lunch, switching jobs, what was done at each job;
// next-morning fix for a forgotten clock-out; a crew screen for foremen. Location only at taps.
export default async function TimePage() {
  const ctx = await getCtx();
  if (!ctx.active) redirect("/my-work");
  const cid = ctx.active.id;
  const sb = await supabaseServer();
  await sb.rpc("time_sweep", { p_company: cid });   // closes shifts left open past the cutoff (also runs on a schedule)
  const since = fromLocal(addDays(mondayOf(today()), -7) + "T00:00").toISOString();
  const [{ data: consent, error: notReady }, { data: mine }, projects, { data: sites }, { data: prof }, { data: mem }] = await Promise.all([
    sb.from("time_consents").select("agreed_at").eq("company_id", cid).eq("user_id", ctx.userId).maybeSingle(),
    sb.from("time_entries").select(ENTRY_COLS).eq("company_id", cid).eq("user_id", ctx.userId)
      .or(`clock_in.gte.${since},clock_out.is.null,out_status.eq.auto_closed`).order("clock_in", { ascending: false }).limit(200),
    hubProjects(sb, cid),
    sb.from("job_sites").select("project_ref").eq("company_id", cid),
    sb.from("profiles").select("lang").eq("id", ctx.userId).maybeSingle(),
    sb.from("company_members").select("foreman").eq("company_id", cid).eq("user_id", ctx.userId).maybeSingle(),
  ]);
  if (notReady) {
    return <div className="h-panel h-hello"><div><h1>Time</h1><p>Time tracking is being set up. Check back soon.</p></div></div>;
  }
  const entries = (mine ?? []) as TimeEntry[];
  const manager = isManager(ctx.active.role);
  const foreman = !!(mem as { foreman?: boolean } | null)?.foreman;
  const { data: crew } = foreman || manager ? await sb.rpc("time_crew", { p_company: cid }) : { data: null };
  // name of whoever clocked me in (profiles of coworkers are visible to staff)
  const byIds = [...new Set(entries.map((e) => e.clocked_by).filter(Boolean))] as string[];
  const { data: who } = byIds.length ? await sb.from("profiles").select("id, full_name").in("id", byIds) : { data: [] };
  const names = Object.fromEntries((who ?? []).map((p) => [p.id as string, (p.full_name as string) ?? ""]));
  const pinned = new Set((sites ?? []).map((s) => s.project_ref as string));
  const lang = (prof as { lang?: string } | null)?.lang;
  return (
    <>
      <div className="h-panel h-hello tz-head">
        <div style={{ flex: 1 }}><h1>Time</h1><p>{ctx.name}</p></div>
        {manager && (
          <div className="t-links">
            <Link className="btn sm" href="/time/review">Review &amp; approve</Link>
            <Link className="btn sm" href="/time/report">Client hours</Link>
            <Link className="btn sm" href="/time/sites">Job pins</Link>
          </div>
        )}
      </div>
      <TimeClock agreed={!!consent} entries={entries} names={names} lang={lang === "en" || lang === "es" ? lang : null}
        crew={crew && (crew as CrewRow[]).length ? (crew as CrewRow[]) : null}
        projects={projects.map((p) => ({ id: p.id, name: p.name, pinned: pinned.has(p.id) }))} />
    </>
  );
}
