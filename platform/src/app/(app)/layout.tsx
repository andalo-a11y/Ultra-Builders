import Link from "next/link";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getCtx, initials } from "@/lib/context";
import { ToastProvider } from "@/components/Toast";
import { CompanySwitcher, MobileNav, SideNav, TopNav, type NavItem } from "@/components/Nav";
import { NAV_KEY, applyMenu } from "@/lib/nav";
import { assistantOn, lockedFor, menuItems } from "@/lib/menu";
import QuickSearch from "@/components/QuickSearch";
import { supabaseServer } from "@/lib/supabase/server";
import AssistantBar from "@/components/Assistant";
import { BrandMark } from "@/components/Nav";
import { effectiveBackground, logoUrl, type Branding } from "@/lib/branding";
import { getLang, langPickerUrl, needsLangChoice } from "@/lib/i18n/server";
import { t } from "@/lib/i18n";

// The app shell. Computers and iPads: a labeled side menu like the Project Hub's (big or icons-only,
// remembered per device), with search and company switch across the top. Phones: brand and avatar on
// top, the pages in a floating bar at the bottom.
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const ctx = await getCtx();
  // Never picked a language (staff, clients and subs alike): "Choose your language" comes first, then back here.
  if (await needsLangChoice()) redirect(langPickerUrl((await headers()).get("x-path")));
  if (!ctx.companies.length && !ctx.guestOf.length) redirect("/onboarding");
  const role = ctx.active?.role;
  const lang = await getLang();
  const items: NavItem[] = applyMenu(menuItems(ctx, lang), ctx.prefs.menu, lockedFor(role));
  const brand = ctx.active?.name ?? t(lang, "nav.guestAccess");
  const sb = await supabaseServer();
  const { data: siteProjects } = await sb.from("projects").select("id, name").neq("status", "closed").order("name").limit(500);
  // The assistant is in testing: only the roles listed in NEXT_PUBLIC_ASSISTANT_ROLES see it (default owner and admin).
  const showAi = assistantOn(role);

  const nonce = (await headers()).get("x-nonce") ?? "";
  // Set big/small before the page paints so the menu doesn't jump (same choice as the Hub's).
  const navBoot = `(function(){var s=null;try{s=localStorage.getItem(${JSON.stringify(NAV_KEY)})}catch(e){}var w=innerWidth;document.documentElement.classList.toggle("ub-big",w>760&&w<1000?false:s?s==="big":w>=1000);})();`;
  const homeHref = ctx.active ? "/home" : "/my-work";
  // background and logo: the active company's (guests: the company that invited them); the person's own pick wins
  const branding: Branding = ctx.active?.branding ?? ctx.guestOf[0]?.company_branding ?? {};
  const wall = effectiveBackground(branding, ctx.prefs.background).replace(/[<>]/g, "");
  const logo = logoUrl(branding);
  // Messages badge (0029): the companies whose chats this person reads (their active company, and as a guest)
  const msgCompanies = [...new Set([ctx.active?.id, ...ctx.guestOf.map((g) => g.company_id)].filter((x): x is string => !!x))];
  return (
    <div className={`gshell ${ctx.prefs.density === "compact" ? "shell compact" : ""}`}>
      <script nonce={nonce} dangerouslySetInnerHTML={{ __html: navBoot }} />
      <style dangerouslySetInnerHTML={{ __html: `html:root[data-skin="glass"]{--wall:${wall}}` }} />
      <SideNav items={items} brand={brand} brandMark={initials(ctx.active?.name ?? "UB")} brandLogo={logo} homeHref={homeHref} me={initials(ctx.name)} meName={ctx.name} ordered={!!ctx.prefs.menu?.order?.length} msgCompanies={msgCompanies} />
      <header className="gbar">
        <Link prefetch={false} href={homeHref} className="gbrand" title={brand}>
          <BrandMark letters={initials(ctx.active?.name ?? "UB")} logo={logo} /><span>{brand}</span>
        </Link>
        <CompanySwitcher companies={ctx.companies} active={ctx.active?.id ?? null} />
        <TopNav items={items} msgCompanies={msgCompanies} />
        <QuickSearch pages={menuItems(ctx, lang).map(({ href, label, plain }) => ({ href, label, plain }))} siteProjects={(siteProjects ?? []) as { id: string; name: string }[]} hasHub={!!ctx.active} />
        {showAi && ctx.active && <AssistantBar companyId={ctx.active.id} />}
        <Link prefetch={false} href="/settings/me" className="gme" title={`${ctx.name} · ${t(lang, "nav.mySettings")}`} aria-label={t(lang, "nav.mySettings")}>{initials(ctx.name)}</Link>
      </header>
      <main className="gmain"><ToastProvider>{children}</ToastProvider></main>
      <MobileNav items={items} msgCompanies={msgCompanies} />
    </div>
  );
}
