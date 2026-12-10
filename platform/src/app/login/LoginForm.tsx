"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabaseBrowser } from "@/lib/supabase/client";
import Turnstile, { TURNSTILE_SITE_KEY } from "./Turnstile";
import { useT } from "@/components/I18n";
import { Rich } from "@/lib/i18n/rich";
import type { Key, T } from "@/lib/i18n";

export const MIN_PASSWORD = 10;

// The browser's copy of the Hub lists (IndexedDB "ub-hub") and the names of the lists it asks for first
// (localStorage "ubh-pre:…"), the pictures' storage links (localStorage "ubh-lnk:…", speed step 1) and unsent daily logs
// (localStorage "ubh-dl:…", 0042: kept only until sent or signed out), removed whenever the sign-in
// page shows: after signing out or when the session ended.
function forgetHubCopy() {
  try { indexedDB.deleteDatabase("ub-hub"); } catch { /* no IndexedDB (private mode): nothing kept */ }
  try { for (const k of Object.keys(localStorage)) if (k.startsWith("ubh-pre:") || k.startsWith("ubh-lnk:") || k.startsWith("ubh-dl:")) localStorage.removeItem(k); } catch { /* no storage */ }
}

// Email + password sign-in (owner decision 2026-12-03), or a code emailed to you (owner decision 2026-12-06:
// clients and subs sign in without a password). An account on its own sees nothing: people only see a company
// or project after accepting an invite link.
// Fixed messages per error code from /auth/callback (never echo text from the URL); words in src/lib/i18n.
const ERRORS = ["provider_setup", "denied", "browser", "account", "no_email", "signups_off", "expired", "link"];
const errorText = (t: T, code: string) => ERRORS.includes(code) ? t(`login.err.${code}` as Key)
  : t("login.err.other", { code: /^[a-z_]{1,20}$/.test(code) ? code : "other" });

export default function LoginForm({ next, error, invited }: { next: string; error?: string; invited: boolean }) {
  const [mode, setMode] = useState<"signin" | "signup" | "code">(invited ? "code" : "signin");
  const [sent, setSent] = useState(false);   // code mode: the code has been emailed
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const t = useT();
  const friendly = (m: string) => friendlyMsg(t, m);
  // Signed out (or the session ended): the Project Hub's copy of records in this browser goes (src/hub/shim.ts).
  useEffect(() => { forgetHubCopy(); }, []);
  const [msg, setMsg] = useState<{ bad: boolean; text: string } | null>(error ? { bad: true, text: errorText(t, error) } : null);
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
      {captchaFailed && <div className="notice bad" role="alert">{t("login.captchaFailed")} <button type="button" className="btn ghost sm" onClick={() => { setCaptchaFailed(false); nextCheck(); }}>{t("login.tryAgain")}</button></div>}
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
      if (/signups not allowed|not found|user not found/i.test(error.message)) return setMsg({ bad: true, text: t("login.noAccount") });
      return setMsg({ bad: true, text: friendly(error.message) });
    }
    setSent(true); setCode("");
    setMsg({ bad: false, text: t("login.codeSent", { email: email.trim() }) });
  }
  // code mode, step 2: check the code
  async function checkCode(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null); setBusy(true);
    const { error } = await sb.auth.verifyOtp({ email: email.trim(), token: code.replace(/\D/g, ""), type: "email" });
    setBusy(false);
    if (error) return setMsg({ bad: true, text: /expired|invalid/i.test(error.message) ? t("login.badCode") : friendly(error.message) });
    done();
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (mode === "code") return sent ? checkCode(e) : sendCode(e);
    setMsg(null);
    if (mode === "signup" && password.length < MIN_PASSWORD) {
      return setMsg({ bad: true, text: t("login.short", { n: MIN_PASSWORD }) });
    }
    setBusy(true);
    if (mode === "signin") {
      const { error } = await sb.auth.signInWithPassword({ email: email.trim(), password, options: { captchaToken } });
      setBusy(false); nextCheck();
      if (error) return setMsg({ bad: true, text: /invalid login/i.test(error.message) ? t("login.wrongPw") : friendly(error.message) });
      return done();
    }
    const { data, error } = await sb.auth.signUp({
      email: email.trim(), password,
      options: { data: { full_name: name.trim().slice(0, 120) || undefined }, captchaToken },
    });
    setBusy(false); nextCheck();
    if (error) {
      if (/already registered|already exists/i.test(error.message)) { setMode("signin"); return setMsg({ bad: true, text: t("login.exists") }); }
      return setMsg({ bad: true, text: friendly(error.message) });
    }
    if (data.session) return done();
    setMsg({ bad: false, text: t("login.created") });
    setMode("signin");
  }

  const signup = mode === "signup";
  const switchTo = (m: "signin" | "signup" | "code") => { setMode(m); setMsg(null); setSent(false); };
  if (mode === "code") return (
    <form className="stack" onSubmit={submit}>
      <h1>{invited ? t("login.joinTitle") : t("login.codeTitle")}</h1>
      {invited && <div className="notice"><Rich text={t("login.invitedCode")} /></div>}
      {invited && !sent && (
        <label className="field">{t("login.yourName")}
          <input className="input" autoComplete="name" maxLength={120} value={name} onChange={(e) => setName(e.target.value)} placeholder={t("login.namePh")} />
        </label>
      )}
      <label className="field">{t("login.email")}
        <input className="input" type="email" autoComplete="email" required maxLength={254} value={email} readOnly={sent}
          onChange={(e) => setEmail(e.target.value)} autoFocus={!invited} />
      </label>
      {sent && (
        <label className="field">{t("login.code")}
          <input className="input otp" inputMode="numeric" autoComplete="one-time-code" required pattern="[0-9 ]{6,8}" maxLength={8}
            value={code} onChange={(e) => setCode(e.target.value)} autoFocus aria-describedby="code-help" />
          <span id="code-help" className="faint" style={{ fontWeight: 400 }}>{t("login.codeHelp")}</span>
        </label>
      )}
      {msg && <div className={`notice ${msg.bad ? "bad" : "ok"}`} role={msg.bad ? "alert" : "status"}>{msg.text}</div>}
      {checkWidget}
      <button className="btn primary" disabled={busy || (!sent && needCheck)}>{busy ? t("login.wait") : sent ? t("login.signIn") : needCheck ? t("login.robot") : t("login.emailCode")}</button>
      {sent && <p className="faint">{t("login.noCode")} <button type="button" className="btn ghost sm" disabled={busy || needCheck} onClick={() => sendCode()}>{t("login.newCode")}</button>
        <button type="button" className="btn ghost sm" onClick={() => { setSent(false); setMsg(null); }}>{t("login.otherEmail")}</button></p>}
      <p className="faint">{invited ? t("login.ratherPw") : t("login.havePw")} <button type="button" className="btn ghost sm" onClick={() => switchTo(invited ? "signup" : "signin")}>{invited ? t("login.createWithPw") : t("login.signInPw")}</button></p>
    </form>
  );
  return (
    <form className="stack" onSubmit={submit}>
      <h1>{signup ? t("login.createTitle") : t("login.title")}</h1>
      {invited && <div className="notice"><Rich text={t("login.invitedPw", { action: signup ? t("login.createTitle") : t("login.title") })} /></div>}
      {signup && (
        <label className="field">{t("login.yourName")}
          <input className="input" autoComplete="name" maxLength={120} value={name} onChange={(e) => setName(e.target.value)} placeholder={t("login.namePh")} />
        </label>
      )}
      <label className="field">{t("login.email")}
        <input className="input" type="email" autoComplete="email" required maxLength={254} value={email} onChange={(e) => setEmail(e.target.value)} autoFocus={!signup} />
      </label>
      <label className="field">{t("login.password")}
        <div className="row">
          <input className="input" type={show ? "text" : "password"} required autoComplete={signup ? "new-password" : "current-password"}
            minLength={signup ? MIN_PASSWORD : undefined} maxLength={72} value={password} onChange={(e) => setPassword(e.target.value)} />
          <button type="button" className="btn ghost sm" onClick={() => setShow(!show)}>{show ? t("login.hide") : t("login.show")}</button>
        </div>
        {signup && <span className="faint" style={{ fontWeight: 400 }}>{t("login.minChars", { n: MIN_PASSWORD })}</span>}
      </label>
      {msg && <div className={`notice ${msg.bad ? "bad" : "ok"}`}>{msg.text}</div>}
      {checkWidget}
      <button className="btn primary" disabled={busy || needCheck}>{busy ? t("login.wait") : needCheck ? t("login.robot") : signup ? t("login.createAccount") : t("login.signIn")}</button>
      {signup
        ? <>
            <p className="faint">{t("login.haveAccount")} <button type="button" className="btn ghost sm" onClick={() => { setMode("signin"); setMsg(null); }}>{t("login.signIn")}</button></p>
            {invited && <p className="faint">{t("login.noPwNeeded")} <button type="button" className="btn ghost sm" onClick={() => switchTo("code")}>{t("login.codeInstead")}</button></p>}
          </>
        : <>
            <p className="faint">{t("login.noPw")} <button type="button" className="btn ghost sm" onClick={() => switchTo("code")}>{t("login.emailSignInCode")}</button></p>
            <p className="faint">{t("login.newHere")} <button type="button" className="btn ghost sm" onClick={() => { setMode("signup"); setMsg(null); }}>{t("login.createAnAccount")}</button></p>
            <p className="faint">{t("login.forgot")}</p>
          </>}
    </form>
  );
}

function friendlyMsg(t: T, m: string) {
  if (/rate limit|too many/i.test(m)) return t("login.f.rate");
  if (/captcha/i.test(m)) return t("login.f.captcha");
  if (/password/i.test(m)) return m; // Supabase's password-rule messages are already plain English
  if (/fetch|network/i.test(m)) return t("login.f.network");
  return t("login.f.other");
}
