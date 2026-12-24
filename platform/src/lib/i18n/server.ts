// Server only (reads cookies and the session).
import { cache } from "react";
import { cookies, headers } from "next/headers";
import { supabaseServer } from "@/lib/supabase/server";
import { LANG_COOKIE, isLang, translator, type Lang } from "./index";
import { safeNextPath } from "@/lib/safe-next.mjs";
import { claimsOptions } from "@/lib/supabase/jwks";

// The signed-in person's saved language: "en"/"es", null = signed in but never chosen, undefined = signed out or
// unknown (database not reachable): never treated as "never chosen", so a hiccup doesn't send anyone to the picker.
const savedLang = cache(async (): Promise<Lang | null | undefined> => {
  try {
    const sb = await supabaseServer();
    const { data: auth } = await sb.auth.getClaims(undefined, claimsOptions());
    const id = auth?.claims?.sub;
    if (!id) return undefined;
    const { data, error } = await sb.from("profiles").select("lang").eq("id", id).maybeSingle();
    if (error || !data) return undefined;
    const saved = (data as { lang?: string | null }).lang;
    return isLang(saved) ? saved : saved == null ? null : undefined;
  } catch { return undefined; }   // not configured or signed out
});

/** True when a signed-in person has never picked a language: they see "Choose your language" first
 *  (app/welcome/language; owner request 2026-12-07). */
export async function needsLangChoice() {
  return (await savedLang()) === null;
}

/** Where to send someone who still has to pick: the picker, then back to `next` (a path on this site). */
export const LANG_PICKER = "/welcome/language";
export const safeNext = (next: string | null | undefined) => {
  const p = safeNextPath(next);   // only a path on this site (src/lib/safe-next.mjs)
  return p.startsWith(LANG_PICKER) ? "/" : p;
};
// _rsc is Next.js's own marker on in-app page fetches (a sign-in that goes on to /hub with router.push): never part of
// the address the person asked for, so it doesn't ride along in next.
const withoutRsc = (p: string) => {
  if (!p.includes("_rsc=")) return p;
  const u = new URL(p, "http://local");
  u.searchParams.delete("_rsc");
  return u.pathname + u.search + u.hash;
};
export const langPickerUrl = (next: string | null | undefined) => `${LANG_PICKER}?next=${encodeURIComponent(withoutRsc(safeNext(next)))}`;

// The person's language, once per request:
//  1. signed in: their saved choice (profiles.lang, set with set_my_lang from the first-visit picker, the account menu,
//     My settings or the Time clock);
//  2. otherwise (or nothing saved yet): this device's choice (cookie ub_lang, set by the same switch, also on sign-in);
//  3. otherwise the browser's language (a phone set to Spanish gets Spanish); English by default.
export const getLang = cache(async (): Promise<Lang> => {
  const saved = await savedLang();
  if (saved) return saved;
  const c = (await cookies()).get(LANG_COOKIE)?.value;
  if (isLang(c)) return c;
  const al = (await headers()).get("accept-language") ?? "";
  return /^\s*es\b/i.test(al) ? "es" : "en";
});

/** Translator for server components: `const t = await getT(); t("home.today")`. */
export async function getT() {
  return translator(await getLang());
}
