import { notFound, redirect } from "next/navigation";
import { getCtx } from "@/lib/context";
import { isManager } from "@/lib/roles";
import { STAFF_REDIRECTS } from "@/lib/menu-def";

// Daily logs, every job (0042) moved into the Hub (one menu, owner 2026-12-11): the Daily Log tab's "All Jobs" view
// (src/hub/dailylog.ts). Same who-sees-it rules: owner / admin / office (the database's daily_log_list decides the rows).
export default async function DailyLogs() {
  const ctx = await getCtx();
  if (!ctx.active || !isManager(ctx.active.role)) notFound();
  redirect(STAFF_REDIRECTS["/daily-logs"]);
}
