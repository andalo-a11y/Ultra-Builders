"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { acceptInvite } from "../../actions";
import { useT } from "@/components/I18n";

export default function AcceptInvite({ token }: { token: string }) {
  const [busy, setBusy] = useState(true);   // starts joining right away (below)
  const [err, setErr] = useState<string | null>(null);
  const router = useRouter();
  const t = useT();
  async function go() {
    setBusy(true); setErr(null);
    const r = await acceptInvite(token);
    setBusy(false);
    if (!r.ok) {
      // the database answers in English; show the person's language (Spanish-speaking crew, 2026-12-08)
      const e = r.error;
      return setErr(/already used/i.test(e) ? t("invite.eUsed") : /expired/i.test(e) ? t("invite.eExpired")
        : /different email/i.test(e) ? t("invite.eEmail") : /not valid/i.test(e) ? t("invite.eInvalid") : e);
    }
    router.replace(r.data.portal ? "/hub" : r.data.project_id ? `/projects/${r.data.project_id}` : "/home");
    router.refresh();
  }
  // Owner 2026-12-08: once they've signed in (password or emailed code) from their link, just take them in — no
  // separate "Accept" press. Runs once; the button stays only as a retry if something went wrong.
  const ran = useRef(false);
  useEffect(() => { if (!ran.current) { ran.current = true; void go(); } }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="stack">
      {err && <div className="notice bad">{err}</div>}
      {err && <a className="btn" href="/home">{t("invite.goIn")}</a>}
      <button className="btn primary" onClick={go} disabled={busy}>{busy ? t("invite.joining") : t("invite.accept")}</button>
      <form action="/auth/signout" method="post"><button className="btn ghost sm">{t("invite.wrong")}</button></form>
    </div>
  );
}
