"use client";
import { useState } from "react";
import { setMyLang } from "@/app/actions";
import { BrandMark } from "@/components/Nav";
import type { Lang } from "@/lib/i18n";

export type PickWords = { title: string; go: string; later: string; where: string; saving: string; error: string; label: string };
const NAMES: Record<Lang, string> = { en: "English", es: "Español" };

/** The two big buttons. Saves with the same setter as the EN | ES switch (profile + this device), then goes on. */
export default function LanguagePicker({ next, guess, company, letters, logo, en, es }:
  { next: string; guess: Lang; company: string; letters: string; logo: string | null; en: PickWords; es: PickWords }) {
  const words = { en, es };
  const [busy, setBusy] = useState<Lang | null>(null);
  const [failed, setFailed] = useState(false);
  const [shown, setShown] = useState<Lang>(guess);   // which side the picture of the switch shows

  const pick = async (l: Lang) => {
    if (busy) return;
    setBusy(l); setShown(l); setFailed(false);
    const r = await setMyLang(l).catch(() => ({ ok: false as const }));
    if (!r.ok) { setBusy(null); setFailed(true); return; }
    // back to where they were going; the Hub's #tab came along on the redirect, so pass it on
    window.location.replace(next + (next.includes("#") ? "" : window.location.hash));
  };

  return (
    <main className="lp">
      <section className="lp-card" aria-labelledby="lp-h" aria-busy={!!busy || undefined}>
        {company && <div className="lp-brand"><BrandMark letters={letters} logo={logo} /><span>{company}</span></div>}
        <h1 id="lp-h" className="lp-h">
          <span lang="en">{en.title}</span>
          <span lang="es" className="lp-h2">{es.title}</span>
        </h1>
        <div className="lp-opts">
          {(["en", "es"] as const).map((l) => (
            <button key={l} type="button" lang={l} className="lp-opt" data-lang={l} disabled={!!busy} aria-busy={busy === l || undefined} onClick={() => pick(l)}>
              <span className="lp-code" aria-hidden>{l.toUpperCase()}</span>
              <span className="lp-txt"><b>{NAMES[l]}</b><small>{busy === l ? words[l].saving : words[l].go}</small></span>
              {busy === l
                ? <span className="lp-spin" aria-hidden />
                : <svg className="lp-go" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M9 6l6 6-6 6" /></svg>}
            </button>
          ))}
        </div>
        {failed && <p className="lp-err" role="alert"><span lang="en">{en.error}</span> <span lang="es">{es.error}</span></p>}
        <div className="lp-hint">
          {/* a picture of the real switch (same look and classes, can't be pressed): "look for this" */}
          <div className="lp-pill" aria-hidden inert>
            <span className="lp-pill-label">{en.label} · {es.label}</span>
            <div className="lang-sw">
              <button type="button" tabIndex={-1} aria-pressed={shown === "en"}>EN</button>
              <button type="button" tabIndex={-1} aria-pressed={shown === "es"}>ES</button>
            </div>
          </div>
          <div className="lp-hint-txt">
            <p lang="en">{en.later} <span>{en.where}</span></p>
            <p lang="es">{es.later} <span>{es.where}</span></p>
          </div>
        </div>
      </section>
    </main>
  );
}
