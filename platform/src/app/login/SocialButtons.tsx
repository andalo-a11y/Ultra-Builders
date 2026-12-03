"use client";
import { useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";

type Provider = "google";
const LABEL: Record<Provider, string> = { google: "Continue with Google" };

// Buttons show only for providers turned on in NEXT_PUBLIC_AUTH_PROVIDERS (e.g. "google"),
// so nobody sees a button before that provider is set up in Supabase.
export const enabledProviders = (): Provider[] =>
  (process.env.NEXT_PUBLIC_AUTH_PROVIDERS ?? "").split(",").map((s) => s.trim().toLowerCase())
    .filter((s): s is Provider => s === "google");

export default function SocialButtons({ next }: { next: string }) {
  const providers = enabledProviders();
  const [err, setErr] = useState<string | null>(null);
  if (!providers.length) return null;
  async function go(provider: Provider) {
    setErr(null);
    const site = process.env.NEXT_PUBLIC_SITE_URL || window.location.origin;
    const { error } = await supabaseBrowser().auth.signInWithOAuth({
      provider,
      options: { redirectTo: `${site}/auth/callback?next=${encodeURIComponent(next)}` },
    });
    if (error) setErr("That sign-in option isn’t available right now. Use email and password.");
  }
  return (
    <div className="stack" style={{ gap: 8 }}>
      {providers.map((p) => (
        <button key={p} type="button" className="btn" onClick={() => go(p)}>{LABEL[p]}</button>
      ))}
      {err && <div className="notice bad">{err}</div>}
      <div className="row faint" style={{ gap: 8 }}><hr className="grow" style={{ border: 0, borderTop: "1px solid var(--line)" }} />or<hr className="grow" style={{ border: 0, borderTop: "1px solid var(--line)" }} /></div>
    </div>
  );
}
