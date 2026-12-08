import { redirect } from "next/navigation";
import { getCtx } from "@/lib/context";
import { isManager } from "@/lib/roles";
import { supabaseServer } from "@/lib/supabase/server";
import { getT } from "@/lib/i18n/server";
import ReminderForm from "./ReminderForm";
export async function generateMetadata() { return { title: (await getT())("trs.title") }; }

// The morning clock-in reminder for the company (0028): on/off, time, work days. Owner / admin / office.
// Sending it is switched on once by the owner (docs/runbooks/clock-in-reminder.md).
export default async function RemindersPage() {
  const ctx = await getCtx();
  if (!ctx.active || !isManager(ctx.active.role)) redirect("/time");
  const sb = await supabaseServer();
  const { data } = await sb.from("time_reminder_settings").select("clock_in_on, clock_in_at, work_days").eq("company_id", ctx.active.id).maybeSingle();
  const s = (data ?? { clock_in_on: true, clock_in_at: "08:00:00", work_days: [1, 2, 3, 4, 5] }) as { clock_in_on: boolean; clock_in_at: string; work_days: number[] };
  return <ReminderForm on={s.clock_in_on} at={s.clock_in_at.slice(0, 5)} days={s.work_days} />;
}
