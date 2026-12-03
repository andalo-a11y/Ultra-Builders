import Link from "next/link";
import { redirect } from "next/navigation";
import { getCtx } from "@/lib/context";
import { isManager } from "@/lib/roles";
import { supabaseServer } from "@/lib/supabase/server";
import { ENTRY_COLS, addDays, fromLocal, mondayOf, today, type TimeEntry } from "@/lib/time";
import { hubProjects } from "./data";
import TimeClock from "./TimeClock";
export const metadata = { title: "Time" };

// Time: clock in at a job (location taken once), say what you did when you clock out, see your weeks.
export default async function TimePage() {
  const ctx = await getCtx();
  if (!ctx.active) redirect("/my-work");
  const sb = await supabaseServer();
  const since = fromLocal(addDays(mondayOf(today()), -7) + "T00:00").toISOString();
  const [{ data: consent, error: notReady }, { data: mine }, projects, { data: sites }] = await Promise.all([
    sb.from("time_consents").select("agreed_at").eq("company_id", ctx.active.id).eq("user_id", ctx.userId).maybeSingle(),
    sb.from("time_entries").select(ENTRY_COLS).eq("company_id", ctx.active.id).eq("user_id", ctx.userId)
      .or(`clock_in.gte.${since},clock_out.is.null`).order("clock_in", { ascending: false }).limit(200),
    hubProjects(sb, ctx.active.id),
    sb.from("job_sites").select("project_ref").eq("company_id", ctx.active.id),
  ]);
  if (notReady) {
    return <div className="h-panel h-hello"><div><h1>Time</h1><p>Time tracking is being set up. Check back soon.</p></div></div>;
  }
  const entries = (mine ?? []) as TimeEntry[];
  const manager = isManager(ctx.active.role);
  const pinned = new Set((sites ?? []).map((s) => s.project_ref as string));
  return (
    <>
      <div className="h-panel h-hello">
        <div style={{ flex: 1 }}><h1>Time</h1><p>{ctx.name}</p></div>
        {manager && (
          <div className="t-links">
            <Link className="btn sm" href="/time/review">Review &amp; approve</Link>
            <Link className="btn sm" href="/time/report">Client hours</Link>
            <Link className="btn sm" href="/time/sites">Job pins</Link>
          </div>
        )}
      </div>
      <TimeClock agreed={!!consent} entries={entries} projects={projects.map((p) => ({ id: p.id, name: p.name, pinned: pinned.has(p.id) }))} />
    </>
  );
}
