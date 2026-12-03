import { supabaseServer } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import AcceptInvite from "./AcceptInvite";
export const metadata = { title: "Invitation" };

export default async function Invite({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const sb = await supabaseServer();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(`/invite/${token}`)}`);
  return (
    <div className="auth">
      <div className="card stack">
        <div className="brand" style={{ padding: 0 }}><span className="brand-mark">UB</span> You’re invited</div>
        <p className="muted">Signed in as <b>{user.email}</b>. The invitation must match this email address. If you used “Continue with Google”, that’s your Google account’s email.</p>
        <AcceptInvite token={token} />
      </div>
    </div>
  );
}
