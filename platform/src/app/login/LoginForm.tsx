"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { supabaseBrowser } from "@/lib/supabase/client";

export default function LoginForm({ next, error }: { next: string; error?: string }) {
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [step, setStep] = useState<"email" | "code">("email");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(error ? "That sign-in link didn’t work. Enter your email to get a new one." : null);
  const router = useRouter();
  const sb = supabaseBrowser();

  async function send(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setMsg(null);
    const site = process.env.NEXT_PUBLIC_SITE_URL || window.location.origin;
    const { error } = await sb.auth.signInWithOtp({
      email: email.trim(),
      options: { emailRedirectTo: `${site}/auth/callback?next=${encodeURIComponent(next)}` },
    });
    setBusy(false);
    if (error) setMsg(error.message);
    else setStep("code");
  }
  async function verify(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setMsg(null);
    const { error } = await sb.auth.verifyOtp({ email: email.trim(), token: code.trim(), type: "email" });
    setBusy(false);
    if (error) setMsg("That code didn’t match. Check the newest email and try again.");
    else { router.replace(next); router.refresh(); }
  }

  if (step === "code") {
    return (
      <form className="stack" onSubmit={verify}>
        <h1>Check your email</h1>
        <p className="muted">We sent a sign-in link and a 6-digit code to <b>{email}</b>. Tap the link, or type the code here.</p>
        <label className="field">6-digit code
          <input className="input" inputMode="numeric" autoComplete="one-time-code" maxLength={10} value={code} onChange={(e) => setCode(e.target.value)} autoFocus />
        </label>
        {msg && <div className="notice bad">{msg}</div>}
        <button className="btn primary" disabled={busy || code.trim().length < 6}>{busy ? "Checking…" : "Sign in"}</button>
        <button type="button" className="btn ghost" onClick={() => setStep("email")}>Use a different email</button>
      </form>
    );
  }
  return (
    <form className="stack" onSubmit={send}>
      <h1>Sign in</h1>
      <p className="muted">No password needed. Enter your email and we’ll send you a link.</p>
      <label className="field">Email
        <input className="input" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoFocus />
      </label>
      {msg && <div className="notice bad">{msg}</div>}
      <button className="btn primary" disabled={busy}>{busy ? "Sending…" : "Email me a sign-in link"}</button>
      <p className="faint">New here? The same button creates your account.</p>
    </form>
  );
}
