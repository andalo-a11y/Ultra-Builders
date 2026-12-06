import Link from "next/link";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getCtx, initials } from "@/lib/context";
import { isAdmin } from "@/lib/roles";
import { ToastProvider } from "@/components/Toast";
import { CompanySwitcher, MobileNav, SideNav, TopNav, type NavItem } from "@/components/Nav";
import { NAV_KEY } from "@/lib/nav";
import QuickSearch from "@/components/QuickSearch";
import { supabaseServer } from "@/lib/supabase/server";
import Assistant from "@/components/Assistant";

// The app shell. Computers and iPads: a labeled side menu like the Project Hub's (big or icons-only,
// remembered per device), with search and company switch across the top. Phones: brand and avatar on
// top, the pages in a floating bar at the bottom.
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const ctx = await getCtx();
  if (!ctx.companies.length && !ctx.guestOf.length) redirect("/onboarding");
  const role = ctx.active?.role;
  const items: NavItem[] = ctx.active
    ? [
        { href: "/home", label: "Home", icon: "home" },
        { href: "/hub", label: "Project Hub", icon: "hub", plain: true },
        { href: "/time", label: "Time", icon: "time" },
        { href: "/my-work", label: "My Work", icon: "work" },
        { href: "/projects", label: "Projects", icon: "projects" },
        { href: "/settings/company", label: isAdmin(role) ? "Team" : "Company", icon: "team" },
      ]
    : [
        { href: "/my-work", label: "My Work", icon: "work" },
        { href: "/projects", label: "Projects", icon: "projects" },
      ];
  const brand = ctx.active?.name ?? "Guest access";
  const sb = await supabaseServer();
  const { data: siteProjects } = await sb.from("projects").select("id, name").neq("status", "closed").order("name").limit(500);
  // The assistant is in testing: only the roles listed in NEXT_PUBLIC_ASSISTANT_ROLES see it (default owner and admin).
  const aiRoles = (process.env.NEXT_PUBLIC_ASSISTANT_ROLES ?? "owner,admin").split(",").map((s) => s.trim());
  const showAi = !!role && aiRoles.includes(role);
  const { data: prof } = showAi ? await sb.from("profiles").select("lang").eq("id", ctx.userId).maybeSingle() : { data: null };
  if (showAi && isAdmin(role)) items.push({ href: "/inbox", label: "Suggestions", icon: "inbox" });

  const nonce = (await headers()).get("x-nonce") ?? "";
  // Set big/small before the page paints so the menu doesn't jump (same choice as the Hub's).
  const navBoot = `(function(){var s=null;try{s=localStorage.getItem(${JSON.stringify(NAV_KEY)})}catch(e){}var w=innerWidth;document.documentElement.classList.toggle("ub-big",w>760&&w<1000?false:s?s==="big":w>=1000);})();`;
  const homeHref = ctx.active ? "/home" : "/my-work";
  return (
    <div className={`gshell ${ctx.prefs.density === "compact" ? "shell compact" : ""}`}>
      <script nonce={nonce} dangerouslySetInnerHTML={{ __html: navBoot }} />
      <SideNav items={items} brand={brand} brandMark={initials(ctx.active?.name ?? "UB")} homeHref={homeHref} me={initials(ctx.name)} meName={ctx.name} />
      <header className="gbar">
        <Link href={homeHref} className="gbrand" title={brand}>
          <span className="gmark">{initials(ctx.active?.name ?? "UB")}</span><span>{brand}</span>
        </Link>
        <CompanySwitcher companies={ctx.companies} active={ctx.active?.id ?? null} />
        <TopNav items={items} />
        <QuickSearch pages={items.map(({ href, label, plain }) => ({ href, label, plain }))} siteProjects={(siteProjects ?? []) as { id: string; name: string }[]} hasHub={!!ctx.active} />
        <Link href="/settings/me" className="gme" title={`${ctx.name} · My settings`} aria-label="My settings">{initials(ctx.name)}</Link>
      </header>
      <main className="gmain"><ToastProvider>{children}</ToastProvider></main>
      <MobileNav items={items} />
      {showAi && ctx.active && <Assistant companyId={ctx.active.id} lang={(prof as { lang?: string } | null)?.lang === "es" ? "es" : "en"} canApprove={isAdmin(role)} />}
    </div>
  );
}
