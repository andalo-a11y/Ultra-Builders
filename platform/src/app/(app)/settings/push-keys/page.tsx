import { redirect } from "next/navigation";
import { getCtx } from "@/lib/context";
import { isAdmin } from "@/lib/roles";
import KeyMaker from "./KeyMaker";
export const metadata = { title: "Reminder keys" };

// One-time setup for clock-out reminders (0010): makes the key pair that signs push messages.
// The keys are made in this browser and go nowhere; the owner copies them into Supabase's function secrets.
export default async function PushKeys() {
  const ctx = await getCtx();
  if (!ctx.active || !isAdmin(ctx.active.role)) redirect("/home");
  return (
    <div className="h-panel" style={{ maxWidth: 720 }}>
      <h1>Clock-out reminder keys</h1>
      <p>One-time setup. These keys are made right here in your browser and are not sent or saved anywhere.
        Copy each into Supabase → Edge Functions → Secrets, then close this page.</p>
      <KeyMaker />
    </div>
  );
}
