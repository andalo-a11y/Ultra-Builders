import { supabaseServer } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import AcceptInvite from "./AcceptInvite";
import { getT } from "@/lib/i18n/server";
import { Rich } from "@/lib/i18n/rich";
export async function generateMetadata() { return { title: (await getT())("invite.meta") }; }

export default async function Invite({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const sb = await supabaseServer();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(`/invite/${token}`)}`);
  const t = await getT();
  return (
    <div className="auth">
      <div className="card stack">
        <div className="brand" style={{ padding: 0 }}><span className="brand-mark">UB</span> {t("invite.title")}</div>
        <p className="muted"><Rich text={t("invite.signedAs", { email: user.email ?? "" })} /></p>
        <AcceptInvite token={token} />
      </div>
    </div>
  );
}
