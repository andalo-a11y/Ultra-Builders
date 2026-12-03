import { redirect } from "next/navigation";
import { getCtx, initials } from "@/lib/context";
import { isAdmin, ROLE_LABEL } from "@/lib/roles";
import { ToastProvider } from "@/components/Toast";
import { CompanySwitcher, MobileNav, SideNav, Theme, type NavItem } from "@/components/Nav";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const ctx = await getCtx();
  if (!ctx.companies.length && !ctx.guestOf.length) redirect("/onboarding");
  const role = ctx.active?.role;
  const items: NavItem[] = [
    ...(ctx.active ? [{ href: "/hub", label: "Project Hub", icon: "◧", plain: true }] : []),
    { href: "/home", label: "My Work", icon: "◎" },
    { href: "/projects", label: "Projects", icon: "▦" },
  ];
  if (ctx.active) items.push({ href: "/settings/company", label: isAdmin(role) ? "Team" : "Company", icon: "👥" });
  items.push({ href: "/settings/me", label: "Me", icon: "⚙" });

  return (
    <div className={`shell ${ctx.prefs.density === "compact" ? "compact" : ""}`}>
      <Theme theme={ctx.prefs.theme} />
      <aside className="side">
        <div className="brand"><span className="brand-mark">{initials(ctx.active?.name ?? "UB")}</span>
          <span className="grow" style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{ctx.active?.name ?? "Guest access"}</span>
        </div>
        <CompanySwitcher companies={ctx.companies} active={ctx.active?.id ?? null} />
        <SideNav items={items} />
        <div className="spacer" />
        <div style={{ marginTop: "auto" }} className="stack">
          <div className="row" style={{ padding: "0 8px" }}>
            <span className="av">{initials(ctx.name)}</span>
            <div className="grow">
              <div style={{ fontWeight: 600, fontSize: 14 }}>{ctx.name}</div>
              <div className="faint">{role ? ROLE_LABEL[role] : "Guest"}</div>
            </div>
          </div>
          <form action="/auth/signout" method="post"><button className="btn ghost sm" style={{ width: "100%" }}>Sign out</button></form>
        </div>
      </aside>
      <main className="main"><ToastProvider>{children}</ToastProvider></main>
      <MobileNav items={items} />
    </div>
  );
}
