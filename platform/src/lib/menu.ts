import type { NavItem } from "@/components/Nav";
import type { Ctx } from "@/lib/context";
import { isAdmin, isManager } from "@/lib/roles";
import { MENU_LOCKED } from "@/lib/nav";
import { t, type Lang } from "@/lib/i18n";

// Every page this person may have in their menu, in the default order (before their own choices).
// Off unless NEXT_PUBLIC_ASSISTANT_ROLES lists roles (set at build time; see docs/runbooks/assistant.md).
export function assistantOn(role?: string | null) {
  const roles = (process.env.NEXT_PUBLIC_ASSISTANT_ROLES ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  return !!role && roles.includes(role);
}
// Labels in the person's language (lang); English where no language is passed (e.g. the menu editor).
export function menuItems(ctx: Ctx, lang: Lang = "en"): NavItem[] {
  const role = ctx.active?.role;
  if (!ctx.active) return [
    { href: "/my-work", label: t(lang, "nav.myWork"), icon: "work" },
    // Messages and plans (0029): a guest's own chats, and the sheets shared with them
    { href: "/messages", label: t(lang, "nav.messages"), icon: "chat" },
    { href: "/projects", label: t(lang, "nav.projects"), icon: "projects" },
    { href: "/plans", label: t(lang, "nav.plans"), icon: "plans" },
  ];
  return [
    // same order the side menu shows by default (Main, Projects, Company), so the editor matches the menu
    { href: "/home", label: t(lang, "nav.home"), icon: "home" },
    // Messages (0029) second, so it is in the phone's bottom bar for everyone
    { href: "/messages", label: t(lang, "nav.messages"), icon: "chat" },
    { href: "/time", label: t(lang, "nav.time"), icon: "time" },
    { href: "/my-work", label: t(lang, "nav.myWork"), icon: "work" },
    // Assistant page (0028): past chats, the chat, and what the assistant changed. Each person sees only their own.
    ...(assistantOn(role) ? [{ href: "/assistant", label: t(lang, "nav.assistant"), icon: "spark" as const }] : []),
    { href: "/hub", label: t(lang, "nav.hub"), icon: "hub", plain: true },
    { href: "/projects", label: t(lang, "nav.projects"), icon: "projects" },
    { href: "/plans", label: t(lang, "nav.plans"), icon: "plans" },
    // Portals (0024): what each client, sub and architect sees in the Hub. Owner / admin / office only.
    ...(isManager(role) ? [{ href: "/portals", label: t(lang, "nav.portals"), icon: "portals" as const }] : []),
    // Daily logs, every job (0042): owner / admin / office (each project's own log is a Hub tab for the crew)
    ...(isManager(role) ? [{ href: "/daily-logs", label: t(lang, "nav.dailyLogs"), icon: "plans" as const }] : []),
    { href: "/settings/company", label: isAdmin(role) ? t(lang, "nav.team") : t(lang, "nav.company"), icon: "team" },
  ];
}

// Pages that can't be hidden: Home for everyone; Time for field crew (owner decision 2026-12-06).
export function lockedFor(role?: string | null) {
  return role === "field" ? [...MENU_LOCKED, "/time"] : MENU_LOCKED;
}
