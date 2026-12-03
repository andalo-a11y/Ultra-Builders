"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { supabaseBrowser } from "@/lib/supabase/client";

export const MIN_PASSWORD = 10;

// Email + password sign-in (owner decision 2026-12-03). An account on its own sees nothing:
// people only see a company or project after accepting an invite link.
// Fixed messages per error code from /auth/callback (never echo text from the URL).
const ERRORS: Record<string, string> = {
  provider_setup: "Google sign-in isn’t set up correctly yet (the Client ID or Client secret in Supabase doesn’t match Google). Use email and password for now. (code: provider_setup)",
  denied: "Google sign-in was cancelled or blocked. Only @ultrabuildersllc.com accounts can use the Google button. Everyone else: use email and password. (code: denied)",
  browser: "Sign-in has to finish in the same browser it started in. Open this site in Safari or Chrome (not inside another app), then try again. (code: browser)",
  account: "Your account couldn’t be created. Tell your admin. (code: account)",
  no_email: "Google didn’t share your email address, so you couldn’t be signed in. (code: no_email)",
  signups_off: "New accounts are turned off right now. Tell your admin. (code: signups_off)",
  expired: "That sign-in took too long or the link expired. Try again. (code: expired)",
  link: "That link didn’t work. Sign in below.",
};
const errorText = (code: string) => ERRORS[code] ?? `Sign-in didn’t finish. Try again, or use email and password. (code: ${/^[a-z_]{1,20}$/.test(code) ? code : "other"})`;

export default function LoginForm({ next, error, invited }: { next: string; error?: string; invited: boolean }) {
  const [mode, setMode] = useState<"signin" | "signup">(invited ? "signup" : "signin");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ bad: boolean; text: string } | null>(error ? { bad: true, text: errorText(error) } : null);
  const router = useRouter();
  const sb = supabaseBrowser();

  function done() { router.replace(next); router.refresh(); }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null);
    if (mode === "signup" && password.length < MIN_PASSWORD) {
      return setMsg({ bad: true, text: `Use at least ${MIN_PASSWORD} characters. A short phrase is easiest to remember.` });
    }
    setBusy(true);
    if (mode === "signin") {
      const { error } = await sb.auth.signInWithPassword({ email: email.trim(), password });
      setBusy(false);
      if (error) return setMsg({ bad: true, text: /invalid login/i.test(error.message) ? "Email or password is incorrect." : friendly(error.message) });
      return done();
    }
    const { data, error } = await sb.auth.signUp({
      email: email.trim(), password,
      options: { data: { full_name: name.trim().slice(0, 120) || undefined } },
    });
    setBusy(false);
    if (error) {
      if (/already registered|already exists/i.test(error.message)) { setMode("signin"); return setMsg({ bad: true, text: "You already have an account with this email. Sign in instead." }); }
      return setMsg({ bad: true, text: friendly(error.message) });
    }
    if (data.session) return done();
    setMsg({ bad: false, text: "Account created. Check your email to confirm it, then sign in." });
    setMode("signin");
  }

  const signup = mode === "signup";
  return (
    <form className="stack" onSubmit={submit}>
      <h1>{signup ? "Create your account" : "Sign in"}</h1>
      {invited && <div className="notice">You’ve been invited. {signup ? "Create your account" : "Sign in"} with <b>the same email the invite was sent to</b>.</div>}
      {signup && (
        <label className="field">Your name
          <input className="input" autoComplete="name" maxLength={120} value={name} onChange={(e) => setName(e.target.value)} placeholder="First and last name" />
        </label>
      )}
      <label className="field">Email
        <input className="input" type="email" autoComplete="email" required maxLength={254} value={email} onChange={(e) => setEmail(e.target.value)} autoFocus={!signup} />
      </label>
      <label className="field">Password
        <div className="row">
          <input className="input" type={show ? "text" : "password"} required autoComplete={signup ? "new-password" : "current-password"}
            minLength={signup ? MIN_PASSWORD : undefined} maxLength={72} value={password} onChange={(e) => setPassword(e.target.value)} />
          <button type="button" className="btn ghost sm" onClick={() => setShow(!show)}>{show ? "Hide" : "Show"}</button>
        </div>
        {signup && <span className="faint" style={{ fontWeight: 400 }}>At least {MIN_PASSWORD} characters.</span>}
      </label>
      {msg && <div className={`notice ${msg.bad ? "bad" : "ok"}`}>{msg.text}</div>}
      <button className="btn primary" disabled={busy}>{busy ? "One moment…" : signup ? "Create account" : "Sign in"}</button>
      {signup
        ? <p className="faint">Already have an account? <button type="button" className="btn ghost sm" onClick={() => { setMode("signin"); setMsg(null); }}>Sign in</button></p>
        : <>
            <p className="faint">New here? <button type="button" className="btn ghost sm" onClick={() => { setMode("signup"); setMsg(null); }}>Create an account</button></p>
            <p className="faint">Forgot your password? Ask your company’s owner or admin to reset it.</p>
          </>}
    </form>
  );
}

function friendly(m: string) {
  if (/rate limit|too many/i.test(m)) return "Too many tries. Wait a few minutes and try again.";
  if (/password/i.test(m)) return m; // Supabase's password-rule messages are already plain English
  if (/fetch|network/i.test(m)) return "Can’t reach the server. Check your connection and try again.";
  return "Something went wrong. Please try again.";
}
