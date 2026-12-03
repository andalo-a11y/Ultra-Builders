"use client";
import { useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { MIN_PASSWORD } from "@/app/login/LoginForm";
import { useToast } from "@/components/Toast";

export default function PasswordForm() {
  const toast = useToast();
  const [pw, setPw] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <form className="card pad stack" onSubmit={async (e) => {
      e.preventDefault();
      if (pw.length < MIN_PASSWORD) return toast.show(`Use at least ${MIN_PASSWORD} characters.`);
      setBusy(true);
      const { error } = await supabaseBrowser().auth.updateUser({ password: pw });
      setBusy(false);
      if (error) return toast.show(error.message);
      setPw(""); toast.show("Password changed");
    }}>
      <h2>Change password</h2>
      <div className="row wrap">
        <input className="input" type="password" autoComplete="new-password" minLength={MIN_PASSWORD} maxLength={72} style={{ maxWidth: 320 }}
          placeholder={`New password (${MIN_PASSWORD}+ characters)`} value={pw} onChange={(e) => setPw(e.target.value)} />
        <button className="btn" disabled={busy}>{busy ? "Saving…" : "Change password"}</button>
      </div>
    </form>
  );
}
