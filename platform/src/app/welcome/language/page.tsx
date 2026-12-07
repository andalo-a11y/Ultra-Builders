import { redirect } from "next/navigation";
import { getCtx, initials } from "@/lib/context";
import { effectiveBackground, logoUrl, type Branding } from "@/lib/branding";
import { getLang, needsLangChoice, safeNext } from "@/lib/i18n/server";
import { t, type Lang } from "@/lib/i18n";
import LanguagePicker, { type PickWords } from "./LanguagePicker";

// First visit: "Choose your language / Elige tu idioma" (owner request 2026-12-07). Everyone signed in who has never
// picked a language (profiles.lang empty: staff, clients, subs) lands here first, from the app shell or the Project Hub,
// then goes on to where they were going (?next=). Both languages are shown at once: we don't know theirs yet.
export const metadata = { title: { absolute: `${t("en", "lang.pick.meta")} · ${t("es", "lang.pick.meta")}` } };

const words = (l: Lang): PickWords => ({
  title: t(l, "lang.pick.title"), go: t(l, "lang.pick.go"), later: t(l, "lang.pick.later"), where: t(l, "lang.pick.where"),
  saving: t(l, "lang.pick.saving"), error: t(l, "lang.pick.error"), label: t(l, "lang.label"),
});

export default async function ChooseLanguage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const next = safeNext((await searchParams).next);
  const ctx = await getCtx();                       // signed out → sign-in
  if (!(await needsLangChoice())) redirect(next);   // already chosen: never shown again
  // the company's look (guests: the company that invited them), like the rest of the app
  const company = ctx.active?.name ?? ctx.guestOf[0]?.company_name ?? "";
  const branding: Branding = ctx.active?.branding ?? ctx.guestOf[0]?.company_branding ?? {};
  const wall = effectiveBackground(branding, ctx.prefs.background).replace(/[<>]/g, "");
  return (
    <>
      <style dangerouslySetInnerHTML={{ __html: `html:root[data-skin="glass"]{--wall:${wall}}` }} />
      <LanguagePicker next={next} guess={await getLang()} company={company} letters={initials(company || "UB")}
        logo={logoUrl(branding)} en={words("en")} es={words("es")} />
    </>
  );
}
