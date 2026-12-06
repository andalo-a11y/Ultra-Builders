import { redirect } from "next/navigation";
import { getCtx } from "@/lib/context";
import { isAdmin } from "@/lib/roles";
import { assistantOn } from "@/lib/menu";
import { supabaseServer } from "@/lib/supabase/server";
import SettingsForm from "./SettingsForm";
export const metadata = { title: "Assistant settings" };

// Owner/admin: monthly spending cap, how long chats are kept, and standing instructions for the assistant.
export default async function AssistantSettings() {
  const ctx = await getCtx();
  if (!ctx.active || !isAdmin(ctx.active.role) || !assistantOn(ctx.active.role)) redirect("/home");
  const sb = await supabaseServer();
  const [{ data: b }, { data: s }] = await Promise.all([
    sb.rpc("assistant_budget", { p_company: ctx.active.id }),
    sb.from("assistant_settings").select("monthly_cap_usd, chat_days, instructions").eq("company_id", ctx.active.id).maybeSingle(),
  ]);
  const budget = (b as { spent_usd: number; cap_usd: number; model: string }[] | null)?.[0];
  return (
    <div className="h-panel" style={{ maxWidth: 760 }}>
      <h1>Assistant settings</h1>
      <p className="muted">Spent this month: <strong>${Number(budget?.spent_usd ?? 0).toFixed(2)}</strong> of ${Number(budget?.cap_usd ?? 50).toFixed(0)}.
        When the cap is reached the assistant stops until next month or until you raise it.</p>
      <SettingsForm cap={Number(s?.monthly_cap_usd ?? 50)} chatDays={Number(s?.chat_days ?? 90)} instructions={String(s?.instructions ?? "")} />
    </div>
  );
}
