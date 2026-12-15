import { redirect } from "next/navigation";
import { getCtx } from "@/lib/context";
import { isManager } from "@/lib/roles";
import { supabaseServer } from "@/lib/supabase/server";
import { ENTRY_COLS, withSentTimes, addDays, fromLocal, mondayOf, today, type TimeEntry } from "@/lib/time";
import { hubProjects, teamNames } from "../data";
import Review, { type Change } from "./Review";
import { getT } from "@/lib/i18n/server";
export async function generateMetadata() { return { title: (await getT())("off.rv.title") }; }

// Office view of one week: hours per person, flags, fixes with a reason, approve the week.
export default async function ReviewPage({ searchParams }: { searchParams: Promise<{ w?: string }> }) {
  const ctx = await getCtx();
  if (!ctx.active || !isManager(ctx.active.role)) redirect("/time");
  const { w } = await searchParams;
  const week = mondayOf(w && /^\d{4}-\d{2}-\d{2}$/.test(w) && !isNaN(Date.parse(w)) ? w : today());
  const from = fromLocal(week + "T00:00").toISOString(), to = fromLocal(addDays(week, 7) + "T00:00").toISOString();
  const sb = await supabaseServer();
  await sb.rpc("time_sweep", { p_company: ctx.active.id });
  const [{ data: rows }, { data: stillOn }, team, projects, { data: fm }] = await Promise.all([
    sb.from("time_entries").select(ENTRY_COLS).eq("company_id", ctx.active.id).gte("clock_in", from).lt("clock_in", to).order("clock_in").limit(5000),
    sb.from("time_entries").select(ENTRY_COLS).eq("company_id", ctx.active.id).is("clock_out", null).lt("clock_in", from).limit(500),
    teamNames(sb, ctx.active.id),
    hubProjects(sb, ctx.active.id),
    sb.from("company_members").select("user_id, foreman").eq("company_id", ctx.active.id),
  ]);
  const isForeman = new Set((fm ?? []).filter((m) => m.foreman).map((m) => m.user_id as string));
  // sent times of offline taps and the change history, together (speed, 2026-12-15)
  const raw = [...((stillOn ?? []) as TimeEntry[]), ...((rows ?? []) as TimeEntry[])];
  const ids = raw.map((e) => e.id);
  const [entries, { data: ch }] = await Promise.all([
    withSentTimes(sb, raw),
    ids.length
      ? sb.from("time_entry_changes").select("entry_id, action, reason, actor_name, at, before, after").in("entry_id", ids.slice(0, 1000)).order("at")
      : Promise.resolve({ data: [] }),
  ]);
  return (
    <Review week={week} entries={entries} company={ctx.active.name} me={ctx.name} changes={(ch ?? []) as Change[]}
      // everyone on the team can be ticked as foreman (owner 2026-12-15; migration 0056 puts office and owner on the crew)
      people={team.members.map((m) => ({ id: m.id, name: m.name }))}
      crew={team.members.map((m) => ({ id: m.id, name: m.name, role: m.role, foreman: isForeman.has(m.id) }))}
      projects={projects.map((p) => ({ id: p.id, name: p.name }))} />
  );
}
