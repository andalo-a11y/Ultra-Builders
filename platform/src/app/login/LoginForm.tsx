"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { supabaseBrowser } from "@/lib/supabase/client";
import Turnstile, { TURNSTILE_SITE_KEY } from "./Turnstile";

export const MIN_PASSWORD = 10;

// Email + password sign-in (owner decision 2026-12-03), or a code emailed to you (owner decision 2026-12-06:
// clients and subs sign in without a password). An account on its own sees nothing: people only see a company
// or project after accepting an invite link.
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
  const [mode, setMode] = useState<"signin" | "signup" | "code">(invited ? "code" : "signin");
  const [sent, setSent] = useState(false);   // code mode: the code has been emailed
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ bad: boolean; text: string } | null>(error ? { bad: true, text: errorText(error) } : null);
  const router = useRouter();
  const sb = supabaseBrowser();
  // bot check (only when a Turnstile key is set): each token works once, so a new widget after every attempt
  const [captcha, setCaptcha] = useState<string | null>(null);
  const [captchaRun, setCaptchaRun] = useState(0);
  const [captchaFailed, setCaptchaFailed] = useState(false);
  const needCheck = !!TURNSTILE_SITE_KEY && !captcha;
  const captchaToken = captcha ?? undefined;
  const nextCheck = () => { if (TURNSTILE_SITE_KEY) { setCaptcha(null); setCaptchaRun((n) => n + 1); } };
  const checkWidget = (
    <>
      <Turnstile key={captchaRun} onToken={(t) => { setCaptcha(t); setCaptchaFailed(false); }} onError={() => setCaptchaFailed(true)} />
      {captchaFailed && <div className="notice bad" role="alert">The security check didn’t load. Turn off ad or script blockers for this site, or try another browser. <button type="button" className="btn ghost sm" onClick={() => { setCaptchaFailed(false); nextCheck(); }}>Try again</button></div>}
    </>
  );

  function done() { router.replace(next); router.refresh(); }

  // code mode, step 1: email a 6-digit code (new accounts only when following an invite)
  async function sendCode(e?: React.FormEvent) {
    e?.preventDefault();
    setMsg(null); setBusy(true);
    const { error } = await sb.auth.signInWithOtp({
      email: email.trim(),
      options: { shouldCreateUser: invited, data: invited && name.trim() ? { full_name: name.trim().slice(0, 120) } : undefined, captchaToken },
    });
    setBusy(false); nextCheck();
    if (error) {
      if (/signups not allowed|not found|user not found/i.test(error.message)) return setMsg({ bad: true, text: "There’s no account with that email. Use the invite link you were sent, or check the spelling." });
      return setMsg({ bad: true, text: friendly(error.message) });
    }
    setSent(true); setCode("");
    setMsg({ bad: false, text: `We emailed a 6-digit code to ${email.trim()}. It can take a minute. Check spam if you don’t see it.` });
  }
  // code mode, step 2: check the code
  async function checkCode(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null); setBusy(true);
    const { error } = await sb.auth.verifyOtp({ email: email.trim(), token: code.replace(/\D/g, ""), type: "email" });
    setBusy(false);
    if (error) return setMsg({ bad: true, text: /expired|invalid/i.test(error.message) ? "That code is wrong or has expired. Check it, or send a new one." : friendly(error.message) });
    done();
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (mode === "code") return sent ? checkCode(e) : sendCode(e);
    setMsg(null);
    if (mode === "signup" && password.length < MIN_PASSWORD) {
      return setMsg({ bad: true, text: `Use at least ${MIN_PASSWORD} characters. A short phrase is easiest to remember.` });
    }
    setBusy(true);
    if (mode === "signin") {
      const { error } = await sb.auth.signInWithPassword({ email: email.trim(), password, options: { captchaToken } });
      setBusy(false); nextCheck();
      if (error) return setMsg({ bad: true, text: /invalid login/i.test(error.message) ? "Email or password is incorrect." : friendly(error.message) });
      return done();
    }
    const { data, error } = await sb.auth.signUp({
      email: email.trim(), password,
      options: { data: { full_name: name.trim().slice(0, 120) || undefined }, captchaToken },
    });
    setBusy(false); nextCheck();
    if (error) {
      if (/already registered|already exists/i.test(error.message)) { setMode("signin"); return setMsg({ bad: true, text: "You already have an account with this email. Sign in instead." }); }
      return setMsg({ bad: true, text: friendly(error.message) });
    }
    if (data.session) return done();
    setMsg({ bad: false, text: "Account created. Check your email to confirm it, then sign in." });
    setMode("signin");
  }

  const signup = mode === "signup";
  const switchTo = (m: "signin" | "signup" | "code") => { setMode(m); setMsg(null); setSent(false); };
  if (mode === "code") return (
    <form className="stack" onSubmit={submit}>
      <h1>{invited ? "Join with your email" : "Sign in with a code"}</h1>
      {invited && <div className="notice">You’ve been invited. Use <b>the same email the invite was sent to</b>. No password needed: we’ll email you a code.</div>}
      {invited && !sent && (
        <label className="field">Your name
          <input className="input" autoComplete="name" maxLength={120} value={name} onChange={(e) => setName(e.target.value)} placeholder="First and last name" />
        </label>
      )}
      <label className="field">Email
        <input className="input" type="email" autoComplete="email" required maxLength={254} value={email} readOnly={sent}
          onChange={(e) => setEmail(e.target.value)} autoFocus={!invited} />
      </label>
      {sent && (
        <label className="field">6-digit code
          <input className="input otp" inputMode="numeric" autoComplete="one-time-code" required pattern="[0-9 ]{6,8}" maxLength={8}
            value={code} onChange={(e) => setCode(e.target.value)} autoFocus aria-describedby="code-help" />
          <span id="code-help" className="faint" style={{ fontWeight: 400 }}>From the email we just sent. It works once.</span>
        </label>
      )}
      {msg && <div className={`notice ${msg.bad ? "bad" : "ok"}`} role={msg.bad ? "alert" : "status"}>{msg.text}</div>}
      {checkWidget}
      <button className="btn primary" disabled={busy || (!sent && needCheck)}>{busy ? "One moment…" : sent ? "Sign in" : needCheck ? "Checking you’re not a robot…" : "Email me a code"}</button>
      {sent && <p className="faint">Didn’t get it? <button type="button" className="btn ghost sm" disabled={busy || needCheck} onClick={() => sendCode()}>Send a new code</button>
        <button type="button" className="btn ghost sm" onClick={() => { setSent(false); setMsg(null); }}>Use a different email</button></p>}
      <p className="faint">{invited ? "Rather use a password?" : "Have a password?"} <button type="button" className="btn ghost sm" onClick={() => switchTo(invited ? "signup" : "signin")}>{invited ? "Create an account with a password" : "Sign in with password"}</button></p>
    </form>
  );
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
      {checkWidget}
      <button className="btn primary" disabled={busy || needCheck}>{busy ? "One moment…" : needCheck ? "Checking you’re not a robot…" : signup ? "Create account" : "Sign in"}</button>
      {signup
        ? <>
            <p className="faint">Already have an account? <button type="button" className="btn ghost sm" onClick={() => { setMode("signin"); setMsg(null); }}>Sign in</button></p>
            {invited && <p className="faint">No password needed: <button type="button" className="btn ghost sm" onClick={() => switchTo("code")}>Email me a code instead</button></p>}
          </>
        : <>
            <p className="faint">No password? <button type="button" className="btn ghost sm" onClick={() => switchTo("code")}>Email me a sign-in code</button></p>
            <p className="faint">New here? <button type="button" className="btn ghost sm" onClick={() => { setMode("signup"); setMsg(null); }}>Create an account</button></p>
            <p className="faint">Forgot your password? Use “Email me a sign-in code” above.</p>
          </>}
    </form>
  );
}

function friendly(m: string) {
  if (/rate limit|too many/i.test(m)) return "Too many tries. Wait a few minutes and try again.";
  if (/captcha/i.test(m)) return "The security check didn’t go through. Wait a moment and try again.";
  if (/password/i.test(m)) return m; // Supabase's password-rule messages are already plain English
  if (/fetch|network/i.test(m)) return "Can’t reach the server. Check your connection and try again.";
  return "Something went wrong. Please try again.";
}
