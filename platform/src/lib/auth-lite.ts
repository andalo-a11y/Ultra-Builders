"use client";
// The sign-in page's own few calls to Supabase sign-in (speed, owner OK 2026-12-16, docs/plans/signin-speed.md).
// The full Supabase toolkit (supabase-js, ~52 KB compressed) is a third of the sign-in page and the page only needs
// these four calls, so it talks to the same sign-in service directly. The browser stays the caller on purpose:
// Supabase limits attempts per internet address, and our server calling for everyone would share one address.
// After a sign-in, keep() hands the session to /auth/session, which checks it with Supabase and saves the usual
// sign-in cookies (the same ones supabase-js would have written). Only the public key is used here.
const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;

export type AuthError = { message: string };
type Session = { access_token: string; refresh_token: string };
type Res = { error: AuthError | null; session?: Session | null };

async function call(path: string, body: Record<string, unknown>): Promise<{ ok: boolean; data: Record<string, unknown> }> {
  try {
    const r = await fetch(`${URL_}/auth/v1/${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", apikey: KEY, "x-supabase-api-version": "2024-01-01" },
      body: JSON.stringify(body),
    });
    const data = (await r.json().catch(() => ({}))) as Record<string, unknown>;
    return { ok: r.ok, data };
  } catch {
    return { ok: false, data: { msg: "Failed to fetch" } };
  }
}
const errOf = (d: Record<string, unknown>): AuthError => ({ message: String(d.msg ?? d.error_description ?? d.message ?? d.error ?? "Sign-in failed") });
const sec = (captchaToken?: string) => (captchaToken ? { gotrue_meta_security: { captcha_token: captchaToken } } : {});
const sessionOf = (d: Record<string, unknown>): Session | null =>
  typeof d.access_token === "string" && typeof d.refresh_token === "string" ? { access_token: d.access_token, refresh_token: d.refresh_token } : null;

/** Save the session as this website's sign-in cookies (checked by the server first). */
async function keep(s: Session): Promise<AuthError | null> {
  try {
    const r = await fetch("/auth/session", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(s), credentials: "same-origin" });
    return r.ok ? null : { message: "Session not saved" };
  } catch { return { message: "Failed to fetch" }; }
}
async function signedIn(ok: boolean, d: Record<string, unknown>): Promise<Res> {
  if (!ok) return { error: errOf(d) };
  const s = sessionOf(d);
  if (!s) return { error: null, session: null };
  return { error: await keep(s), session: s };
}

/** Email a 6-digit code (a new account only when shouldCreateUser). */
export async function sendEmailCode(o: { email: string; shouldCreateUser: boolean; data?: Record<string, unknown>; captchaToken?: string }): Promise<Res> {
  const { ok, data } = await call("otp", { email: o.email, create_user: o.shouldCreateUser, data: o.data ?? {}, ...sec(o.captchaToken) });
  return { error: ok ? null : errOf(data) };
}
/** Check the emailed code and sign in. */
export async function verifyEmailCode(email: string, token: string): Promise<Res> {
  const { ok, data } = await call("verify", { type: "email", email, token });
  return signedIn(ok, data);
}
export async function signInWithPassword(o: { email: string; password: string; captchaToken?: string }): Promise<Res> {
  const { ok, data } = await call("token?grant_type=password", { email: o.email, password: o.password, ...sec(o.captchaToken) });
  return signedIn(ok, data);
}
/** New account with a password; session is null when the account still needs its email confirmed. */
export async function signUp(o: { email: string; password: string; data?: Record<string, unknown>; captchaToken?: string }): Promise<Res> {
  const { ok, data } = await call("signup", { email: o.email, password: o.password, data: o.data ?? {}, ...sec(o.captchaToken) });
  return signedIn(ok, data);
}
