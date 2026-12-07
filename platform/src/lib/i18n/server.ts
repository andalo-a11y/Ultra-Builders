// Server only (reads cookies and the session).
import { cache } from "react";
import { cookies, headers } from "next/headers";
import { supabaseServer } from "@/lib/supabase/server";
import { LANG_COOKIE, isLang, translator, type Lang } from "./index";

// The person's language, once per request:
//  1. signed in: their saved choice (profiles.lang, set with set_my_lang from the account menu or the Time clock);
//  2. otherwise (or nothing saved yet): this device's choice (cookie ub_lang, set by the same switch, also on sign-in);
//  3. otherwise the browser's language (a phone set to Spanish gets Spanish); English by default.
export const getLang = cache(async (): Promise<Lang> => {
  try {
    const sb = await supabaseServer();
    const { data: auth } = await sb.auth.getClaims();
    const id = auth?.claims?.sub;
    if (id) {
      const { data } = await sb.from("profiles").select("lang").eq("id", id).maybeSingle();
      const saved = (data as { lang?: string } | null)?.lang;
      if (isLang(saved)) return saved;
    }
  } catch { /* not configured or signed out: fall through */ }
  const c = (await cookies()).get(LANG_COOKIE)?.value;
  if (isLang(c)) return c;
  const al = (await headers()).get("accept-language") ?? "";
  return /^\s*es\b/i.test(al) ? "es" : "en";
});

/** Translator for server components: `const t = await getT(); t("home.today")`. */
export async function getT() {
  return translator(await getLang());
}
