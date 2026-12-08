"use client";
import { useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { useT } from "@/components/I18n";
import { Rich } from "@/lib/i18n/rich";

type Provider = "google";

// Buttons show only for providers turned on in NEXT_PUBLIC_AUTH_PROVIDERS (e.g. "google"),
// so nobody sees a button before that provider is set up in Supabase.
export const enabledProviders = (): Provider[] =>
  (process.env.NEXT_PUBLIC_AUTH_PROVIDERS ?? "").split(",").map((s) => s.trim().toLowerCase())
    .filter((s): s is Provider => s === "google");

// The Google app is "Internal" in Google Workspace: only accounts on this domain can use it.
// Everyone else (subs, clients) uses email + password below.
const STAFF_DOMAIN = process.env.NEXT_PUBLIC_GOOGLE_WORKSPACE_DOMAIN || "ultrabuildersllc.com";
// Owner request 2026-12-08: let any Google account (Gmail too) sign in. Turned on with NEXT_PUBLIC_GOOGLE_FOR_EVERYONE=1
// only after the Google app is switched to "External" in Google Cloud (otherwise Google refuses non-company accounts).
// Safe: signing in gives no access by itself; company accounts still join automatically only through the verified
// Workspace domain check (0005), everyone else only through an invitation.
const FOR_EVERYONE = process.env.NEXT_PUBLIC_GOOGLE_FOR_EVERYONE === "1";

export default function SocialButtons({ next }: { next: string }) {
  const providers = enabledProviders();
  const [err, setErr] = useState<string | null>(null);
  const t = useT();
  if (!providers.includes("google")) return null;
  async function go() {
    setErr(null);
    const site = process.env.NEXT_PUBLIC_SITE_URL || window.location.origin;
    const { error } = await supabaseBrowser().auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: `${site}/auth/callback?next=${encodeURIComponent(next)}`,
        // hd = show only company accounts in Google's account picker
        queryParams: FOR_EVERYONE ? { prompt: "select_account" } : { hd: STAFF_DOMAIN, prompt: "select_account" },
      },
    });
    if (error) setErr(t("login.googleDown"));
  }
  return (
    <div className="stack" style={{ gap: 12 }}>
      <section className="signin-group staff" aria-labelledby="staff-h">
        <h2 id="staff-h" className="signin-h">{FOR_EVERYONE ? t("login.anyH") : t("login.staffH", { company: "Ultra Builders" })}</h2>
        <p className="signin-sub">{FOR_EVERYONE ? t("login.anySub") : <Rich text={t("login.staffSub", { domain: STAFF_DOMAIN })} />}</p>
        <button type="button" className="btn primary block" onClick={go}>
          <GoogleMark /> {FOR_EVERYONE ? t("login.googleAny") : t("login.google")}
        </button>
        {err && <div className="notice bad">{err}</div>}
      </section>
      <div className="row faint" style={{ gap: 8 }}><hr className="grow" style={{ border: 0, borderTop: "1px solid var(--line)" }} />{t("login.or")}<hr className="grow" style={{ border: 0, borderTop: "1px solid var(--line)" }} /></div>
      <div>
        <h2 className="signin-h">{FOR_EVERYONE ? t("login.othersAnyH") : t("login.othersH")}</h2>
        <p className="signin-sub">{FOR_EVERYONE ? t("login.othersAnySub") : t("login.othersSub")}</p>
      </div>
    </div>
  );
}

function GoogleMark() {
  return (
    <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true" style={{ background: "#fff", borderRadius: 4, padding: 1 }}>
      <path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.6 5.4 2.6 13.3l7.9 6.1C12.4 13.7 17.7 9.5 24 9.5z"/>
      <path fill="#4285F4" d="M46.1 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.4c-.5 2.9-2.2 5.3-4.6 6.9l7.4 5.7c4.3-4 6.9-9.9 6.9-17.1z"/>
      <path fill="#FBBC05" d="M10.5 28.6c-.5-1.4-.8-3-.8-4.6s.3-3.2.8-4.6l-7.9-6.1C.9 16.6 0 20.2 0 24s.9 7.4 2.6 10.7l7.9-6.1z"/>
      <path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.4-5.7c-2.1 1.4-4.8 2.3-8.5 2.3-6.3 0-11.6-4.2-13.5-10l-7.9 6.1C6.6 42.6 14.6 48 24 48z"/>
    </svg>
  );
}
