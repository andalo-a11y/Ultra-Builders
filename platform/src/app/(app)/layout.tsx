import Link from "next/link";
import { redirect } from "next/navigation";
import { getCtx, initials } from "@/lib/context";
import { isAdmin } from "@/lib/roles";
import { ToastProvider } from "@/components/Toast";
import { CompanySwitcher, MobileNav, TopNav, type NavItem } from "@/components/Nav";
import QuickSearch from "@/components/QuickSearch";
import { supabaseServer } from "@/lib/supabase/server";

// The app shell: brand pill, pill tabs and the person's avatar across the top (like the Project Hub);
// on phones the tabs move to a floating bar at the bottom.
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
  const { data: siteProjects } = await (await supabaseServer()).from("projects").select("id, name").neq("status", "closed").order("name").limit(500);

  return (
    <div className={`gshell ${ctx.prefs.density === "compact" ? "shell compact" : ""}`}>
      <header className="gbar">
        <Link href={ctx.active ? "/home" : "/my-work"} className="gbrand" title={brand}>
          <span className="gmark">{initials(ctx.active?.name ?? "UB")}</span><span>{brand}</span>
        </Link>
        <CompanySwitcher companies={ctx.companies} active={ctx.active?.id ?? null} />
        <TopNav items={items} />
        <QuickSearch pages={items.map(({ href, label, plain }) => ({ href, label, plain }))} siteProjects={(siteProjects ?? []) as { id: string; name: string }[]} hasHub={!!ctx.active} />
        <Link href="/settings/me" className="gme" title={`${ctx.name} · My settings`} aria-label="My settings">{initials(ctx.name)}</Link>
      </header>
      <main className="gmain"><ToastProvider>{children}</ToastProvider></main>
      <MobileNav items={items} />
    </div>
  );
}
