import { redirect } from "next/navigation";
import { getCtx } from "@/lib/context";
import { isManager } from "@/lib/roles";
import { supabaseServer } from "@/lib/supabase/server";
import { ENTRY_COLS, addDays, fromLocal, mondayOf, today, type TimeEntry } from "@/lib/time";
import { hubProjects, teamNames } from "../data";
import Report from "./Report";
import { getT } from "@/lib/i18n/server";
export async function generateMetadata() { return { title: (await getT())("off.rp.meta") }; }

const isDay = (s?: string) => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(Date.parse(s));

// Hours on one job over a date range, ready to print or attach for the client.
export default async function ReportPage({ searchParams }: { searchParams: Promise<{ p?: string; from?: string; to?: string; all?: string }> }) {
  const ctx = await getCtx();
  if (!ctx.active || !isManager(ctx.active.role)) redirect("/time");
  const q = await searchParams;
  const from = isDay(q.from) ? q.from! : addDays(mondayOf(today()), -7);
  const to = isDay(q.to) ? q.to! : addDays(mondayOf(today()), -1);
  const approvedOnly = q.all !== "1";
  const sb = await supabaseServer();
  const [projects, team] = await Promise.all([hubProjects(sb, ctx.active.id), teamNames(sb, ctx.active.id)]);
  const project = projects.find((p) => p.id === q.p) ?? null;
  let entries: TimeEntry[] = [];
  if (project) {
    const qb = sb.from("time_entries").select(ENTRY_COLS).eq("company_id", ctx.active.id).eq("project_ref", project.id)
      .gte("clock_in", fromLocal(from + "T00:00").toISOString()).lt("clock_in", fromLocal(addDays(to, 1) + "T00:00").toISOString())
      .not("clock_out", "is", null).order("clock_in").limit(5000);
    const { data } = approvedOnly ? await qb.not("approved_at", "is", null) : await qb;
    entries = (data ?? []) as TimeEntry[];
  }
  return <Report projects={projects.map((p) => ({ id: p.id, name: p.name }))} project={project} from={from} to={to} approvedOnly={approvedOnly}
    entries={entries} names={Object.fromEntries(team.names)} company={ctx.active.name} />;
}
