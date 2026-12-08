"use client";
import { useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { MIN_PASSWORD } from "@/app/login/LoginForm";
import { useToast } from "@/components/Toast";
import { useT } from "@/components/I18n";

export default function PasswordForm() {
  const toast = useToast();
  const t = useT();
  const [pw, setPw] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <form className="card pad stack" onSubmit={async (e) => {
      e.preventDefault();
      if (pw.length < MIN_PASSWORD) return toast.show(t("off.me.pwMin", { n: MIN_PASSWORD }));
      setBusy(true);
      const { error } = await supabaseBrowser().auth.updateUser({ password: pw });
      setBusy(false);
      if (error) return toast.show(error.message);
      setPw(""); toast.show(t("off.me.pwChanged"));
    }}>
      <h2>{t("off.me.pwTitle")}</h2>
      <div className="row wrap">
        <input className="input" type="password" autoComplete="new-password" minLength={MIN_PASSWORD} maxLength={72} style={{ maxWidth: 320 }}
          placeholder={t("off.me.pwPh", { n: MIN_PASSWORD })} value={pw} onChange={(e) => setPw(e.target.value)} />
        <button className="btn" disabled={busy}>{busy ? t("off.saving") : t("off.me.pwTitle")}</button>
      </div>
    </form>
  );
}
