import type { NavItem } from "@/components/Nav";
import type { Ctx } from "@/lib/context";
import { isAdmin } from "@/lib/roles";

// Every page this person may have in their menu, in the default order (before their own choices).
export function assistantOn(role?: string | null) {
  const roles = (process.env.NEXT_PUBLIC_ASSISTANT_ROLES ?? "owner,admin").split(",").map((s) => s.trim());
  return !!role && roles.includes(role);
}
export function menuItems(ctx: Ctx): NavItem[] {
  const role = ctx.active?.role;
  if (!ctx.active) return [
    { href: "/my-work", label: "My Work", icon: "work" },
    { href: "/projects", label: "Projects", icon: "projects" },
  ];
  return [
    { href: "/home", label: "Home", icon: "home" },
    { href: "/hub", label: "Project Hub", icon: "hub", plain: true },
    { href: "/time", label: "Time", icon: "time" },
    { href: "/my-work", label: "My Work", icon: "work" },
    { href: "/projects", label: "Projects", icon: "projects" },
    { href: "/settings/company", label: isAdmin(role) ? "Team" : "Company", icon: "team" },
    ...(assistantOn(role) && isAdmin(role) ? [{ href: "/inbox", label: "Suggestions", icon: "inbox" as const }] : []),
  ];
}
