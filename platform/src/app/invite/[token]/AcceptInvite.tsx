"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { acceptInvite } from "../../actions";
import { useT } from "@/components/I18n";

export default function AcceptInvite({ token }: { token: string }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const router = useRouter();
  const t = useT();
  async function go() {
    setBusy(true); setErr(null);
    const r = await acceptInvite(token);
    setBusy(false);
    if (!r.ok) return setErr(r.error);
    router.replace(r.data.portal ? "/hub" : r.data.project_id ? `/projects/${r.data.project_id}` : "/home");
    router.refresh();
  }
  return (
    <div className="stack">
      {err && <div className="notice bad">{err}</div>}
      <button className="btn primary" onClick={go} disabled={busy}>{busy ? t("invite.joining") : t("invite.accept")}</button>
      <form action="/auth/signout" method="post"><button className="btn ghost sm">{t("invite.wrong")}</button></form>
    </div>
  );
}
