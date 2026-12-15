// The app's word list in English and Spanish (plan docs/adr/plan-spanish.md, approved 2026-12-07).
// en.ts is the master list; es.ts must have every key (TypeScript fails the build otherwise).
// Only fixed words go through here: what people type (notes, titles, names) is never translated.
// Money always stays US dollars; dates use the person's language (es-US: "7 dic 2026").
import type { Key } from "./en";
// The word lists themselves: on the server ./dicts imports en.ts and es.ts; in the browser the build swaps in
// ./dicts.client (next.config.ts), which reads the ONE list the page loaded as its own file (/i18n/<lang>.<hash>.js,
// src/app/i18n/[file]) — so the ~470 KB of both lists is no longer inside every page's code (speed, 2026-12-15).
import { DICT as LISTS } from "./dicts";

export type Lang = "en" | "es";
export type { Key };
export const LANGS: Lang[] = ["en", "es"];
export const DICT: Record<Lang, Record<Key, string>> = LISTS;
export const LANG_COOKIE = "ub_lang";
export const isLang = (v: unknown): v is Lang => v === "en" || v === "es";
export const locale = (lang: Lang) => (lang === "es" ? "es-US" : "en-US");

type Vars = Record<string, string | number>;
const fill = (s: string, vars?: Vars) => (vars ? s.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m)) : s);

export const hasKey = (k: string): k is Key => k in DICT.en || k in DICT.es;
/** A label for a stored code (e.g. "cal.t." + "inspection"), or the fallback when the code has no word yet. */
export const labelOf = (lang: Lang, key: string, fallback: string) => (hasKey(key) ? t(lang, key) : fallback);

/** One fixed text in the person's language. `{name}` placeholders are filled from vars. */
export function t(lang: Lang, key: Key, vars?: Vars): string {
  return fill(DICT[lang]?.[key] ?? DICT.en[key] ?? key, vars);
}
type Base<K> = K extends `${infer B}.one` ? B : never;
type PluralBase = Base<Key>;
/** Counted text: uses `<key>.one` when n is 1, `<key>.other` otherwise ({n} is filled in). */
export function tn(lang: Lang, key: PluralBase, n: number, vars?: Vars): string {
  return t(lang, `${key}.${n === 1 ? "one" : "other"}` as Key, { n, ...vars });
}

/** A bound translator for one language, for components that use many words. */
export function translator(lang: Lang) {
  return Object.assign((key: Key, vars?: Vars) => t(lang, key, vars), {
    n: (key: PluralBase, n: number, vars?: Vars) => tn(lang, key, n, vars),
    lang,
  });
}
export type T = ReturnType<typeof translator>;

type Strip<K, P extends string> = K extends `${P}${infer R}` ? R : never;
/** All keys that start with prefix, without it (e.g. section("es", "time.") → { in: "ENTRAR", … }). */
export function section<P extends string>(lang: Lang, prefix: P): Record<Strip<Key, P>, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(DICT[lang])) if (k.startsWith(prefix)) out[k.slice(prefix.length)] = v;
  return out as Record<Strip<Key, P>, string>;
}

/** Both languages' sections for a screen, built on first use (not when the code loads: in the browser the word list
 *  arrives as its own file, src/lib/i18n/dicts.client.ts) and kept once it has words. Use as TABLE[lang].word. */
export function sections<P extends string>(prefix: P): Record<Lang, Record<Strip<Key, P>, string>> {
  const memo: Partial<Record<Lang, Record<Strip<Key, P>, string>>> = {};
  const get = (lang: Lang) => {
    const hit = memo[lang];
    if (hit) return hit;
    const out = section(lang, prefix);
    if (Object.keys(out).length) memo[lang] = out;
    return out;
  };
  return { get en() { return get("en"); }, get es() { return get("es"); } };
}

// Dates: Intl in the person's language. A plain day ("2026-12-07") is shown as that day wherever you are.
export function fmtDate(lang: Lang, d: Date | string, opts: Intl.DateTimeFormatOptions = { month: "short", day: "numeric", year: "numeric" }) {
  const day = typeof d === "string" && d.length === 10;
  const dt = typeof d === "string" ? new Date(day ? d + "T12:00:00Z" : d) : d;
  return dt.toLocaleDateString(locale(lang), day ? { timeZone: "UTC", ...opts } : opts);
}
export function fmtTimeOf(lang: Lang, d: Date | string, opts: Intl.DateTimeFormatOptions = { hour: "numeric", minute: "2-digit" }) {
  return new Date(d).toLocaleTimeString(locale(lang), opts);
}
// Money: always US dollars, written the US way ($1,234.50) in both languages.
const USD = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
export const money = (n: number) => USD.format(+n || 0);

/** The words the Project Hub page needs (keys starting with "hub."), for the script injected into it. */
export function hubWords(lang: Lang): Record<string, string> {
  const out: Record<string, string> = {};
  // hub.* plus the one menu's words (menu.*, nav.*: src/lib/menu-def.ts), which the Hub's side menu draws too
  for (const [k, v] of Object.entries(DICT[lang])) if (k.startsWith("hub.") || k.startsWith("menu.") || k.startsWith("nav.")) out[k] = v;
  return out;
}
