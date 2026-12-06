"use client";
// Cloudflare Turnstile bot check on the sign-in page (security audit 2026-12-06, owner to-do 3).
// Off unless NEXT_PUBLIC_TURNSTILE_SITE_KEY is set at build time. Supabase checks the token on sign-up, password
// sign-in and "email me a code" once CAPTCHA protection is turned on there (docs/runbooks/bot-protection.md).
// Most people never see a puzzle: Cloudflare decides in the background. Each token works once, so the form
// remounts this (new `key`) after every attempt.
import { useEffect, useRef } from "react";

export const TURNSTILE_SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ?? "";

interface TurnstileApi {
  render: (el: HTMLElement, o: Record<string, unknown>) => string;
  remove: (id: string) => void;
}
declare global { interface Window { turnstile?: TurnstileApi } }

let loading: Promise<void> | null = null;
function load() {
  if (window.turnstile) return Promise.resolve();
  loading ??= new Promise<void>((ok, bad) => {
    const s = document.createElement("script");
    s.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
    s.async = true;
    s.onload = () => ok();
    s.onerror = () => { loading = null; bad(new Error("turnstile")); };
    document.head.appendChild(s);
  });
  return loading;
}

export default function Turnstile({ onToken, onError }: { onToken: (t: string | null) => void; onError: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  // keep the latest callbacks without re-rendering the widget
  const cb = useRef({ onToken, onError });
  cb.current = { onToken, onError };
  useEffect(() => {
    if (!TURNSTILE_SITE_KEY) return;
    let id: string | null = null, gone = false;
    load().then(() => {
      if (gone || !box.current || !window.turnstile) return;
      id = window.turnstile.render(box.current, {
        sitekey: TURNSTILE_SITE_KEY,
        action: "login",
        appearance: "interaction-only",          // only shows itself when Cloudflare wants a click
        callback: (t: string) => cb.current.onToken(t),
        "expired-callback": () => cb.current.onToken(null),
        "error-callback": () => cb.current.onError(),
      });
    }).catch(() => cb.current.onError());
    return () => { gone = true; if (id && window.turnstile) window.turnstile.remove(id); };
  }, []);
  if (!TURNSTILE_SITE_KEY) return null;
  return <div ref={box} className="turnstile" aria-label="Security check" />;
}
