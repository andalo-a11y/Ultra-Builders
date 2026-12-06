import type { NavItem } from "@/components/Nav";
import type { Ctx } from "@/lib/context";
import { isAdmin } from "@/lib/roles";
import { MENU_LOCKED } from "@/lib/nav";

// Every page this person may have in their menu, in the default order (before their own choices).
// Off unless NEXT_PUBLIC_ASSISTANT_ROLES lists roles (set at build time; see docs/runbooks/assistant.md).
export function assistantOn(role?: string | null) {
  const roles = (process.env.NEXT_PUBLIC_ASSISTANT_ROLES ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  return !!role && roles.includes(role);
}
export function menuItems(ctx: Ctx): NavItem[] {
  const role = ctx.active?.role;
  if (!ctx.active) return [
    { href: "/my-work", label: "My Work", icon: "work" },
    { href: "/projects", label: "Projects", icon: "projects" },
  ];
  return [
    // same order the side menu shows by default (Main, Projects, Company), so the editor matches the menu
    { href: "/home", label: "Home", icon: "home" },
    { href: "/time", label: "Time", icon: "time" },
    { href: "/my-work", label: "My Work", icon: "work" },
    { href: "/hub", label: "Project Hub", icon: "hub", plain: true },
    { href: "/projects", label: "Projects", icon: "projects" },
    { href: "/settings/company", label: isAdmin(role) ? "Team" : "Company", icon: "team" },
    ...(assistantOn(role) && isAdmin(role) ? [{ href: "/inbox", label: "Suggestions", icon: "inbox" as const }] : []),
  ];
}

// Pages that can't be hidden: Home for everyone; Time for field crew (owner decision 2026-12-06).
export function lockedFor(role?: string | null) {
  return role === "field" ? [...MENU_LOCKED, "/time"] : MENU_LOCKED;
}
