import { redirect } from "next/navigation";
import { getCtx } from "@/lib/context";
import { isAdmin } from "@/lib/roles";
import { assistantOn } from "@/lib/menu";
import { supabaseServer } from "@/lib/supabase/server";
import SettingsForm from "./SettingsForm";
import TranslationForm from "./TranslationForm";
import { getT } from "@/lib/i18n/server";
import { Rich } from "@/lib/i18n/rich";
export async function generateMetadata() { return { title: (await getT())("off.as.title") }; }

// Owner/admin: monthly spending cap, how long chats are kept, and standing instructions for the assistant.
export default async function AssistantSettings() {
  const ctx = await getCtx();
  if (!ctx.active || !isAdmin(ctx.active.role) || !assistantOn(ctx.active.role)) redirect("/home");
  const sb = await supabaseServer();
  const t = await getT();
  const [{ data: b }, { data: s }, { data: tc }] = await Promise.all([
    sb.rpc("assistant_budget", { p_company: ctx.active.id }),
    sb.from("assistant_settings").select("monthly_cap_usd, chat_days, instructions").eq("company_id", ctx.active.id).maybeSingle(),
    sb.rpc("translation_config", { p_company: ctx.active.id }),
  ]);
  const budget = (b as { spent_usd: number; cap_usd: number; model: string }[] | null)?.[0];
  const tr = (tc ?? {}) as { on?: boolean; terms?: { id: string; term: string; meaning: string }[] };
  return (
    <div className="h-panel" style={{ maxWidth: 760 }}>
      <h1>{t("off.as.title")}</h1>
      <p className="muted"><Rich text={t("off.as.spent", { spent: "$" + Number(budget?.spent_usd ?? 0).toFixed(2), cap: "$" + Number(budget?.cap_usd ?? 50).toFixed(0) })} /></p>
      <SettingsForm cap={Number(s?.monthly_cap_usd ?? 50)} chatDays={Number(s?.chat_days ?? 90)} instructions={String(s?.instructions ?? "")} />
      <TranslationForm on={!!tr.on} terms={Array.isArray(tr.terms) ? tr.terms : []} />
    </div>
  );
}
