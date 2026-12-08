import { redirect } from "next/navigation";
import { getCtx } from "@/lib/context";
import { isAdmin } from "@/lib/roles";
import KeyMaker from "./KeyMaker";
import { getT } from "@/lib/i18n/server";
export async function generateMetadata() { return { title: (await getT())("off.pk.meta") }; }

// One-time setup for clock-out reminders (0010): makes the key pair that signs push messages.
// The keys are made in this browser and go nowhere; the owner copies them into Supabase's function secrets.
export default async function PushKeys() {
  const ctx = await getCtx();
  if (!ctx.active || !isAdmin(ctx.active.role)) redirect("/home");
  const t = await getT();
  return (
    <div className="h-panel" style={{ maxWidth: 720 }}>
      <h1>{t("off.pk.title")}</h1>
      <p>{t("off.pk.p")}</p>
      <KeyMaker />
    </div>
  );
}
