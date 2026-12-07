"use client";
import { createContext, useContext, useMemo, useTransition } from "react";
import { setMyLang } from "@/app/actions";
import { translator, type Lang } from "@/lib/i18n";

// The person's language for client components. The root layout reads it on the server (lib/i18n/server.ts)
// and passes it down here; useT() gives the word list in that language.
const LangCtx = createContext<Lang>("en");
export function I18nProvider({ lang, children }: { lang: Lang; children: React.ReactNode }) {
  return <LangCtx.Provider value={lang}>{children}</LangCtx.Provider>;
}
export const useLang = () => useContext(LangCtx);
export function useT() {
  const lang = useContext(LangCtx);
  return useMemo(() => translator(lang), [lang]);
}

/** Saves the choice (profile + this device), then reloads the page so every part of it swaps language. A soft
 *  router.refresh() sometimes kept the old words (rehearsal 2026-12-07: saved, but the menu stayed Spanish), and a
 *  full reload also covers screens that aren't React (the Project Hub). Switching language is rare, so this is fine. */
export function useSwitchLang() {
  const [pending, start] = useTransition();
  const lang = useLang();
  const choose = (l: Lang, after?: () => void) => {
    if (l === lang) return;
    start(async () => { const r = await setMyLang(l); after?.(); if (r.ok) window.location.reload(); });
  };
  return { lang, choose, pending };
}

/** EN / ES switch, used in the account menu, the phone menu and the sign-in page. */
export function LangSwitch({ className = "" }: { className?: string }) {
  const { lang, choose, pending } = useSwitchLang();
  const t = useT();
  return (
    <div className={`lang-sw ${className}`} role="group" aria-label={`${t("lang.label")} / Language`} aria-busy={pending || undefined}>
      <button type="button" lang="en" aria-pressed={lang === "en"} title="English" disabled={pending} onClick={() => choose("en")}>EN</button>
      <button type="button" lang="es" aria-pressed={lang === "es"} title="Español" disabled={pending} onClick={() => choose("es")}>ES</button>
    </div>
  );
}
