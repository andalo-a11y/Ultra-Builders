import type { NavItem, NavIcon } from "@/components/Nav";
import type { Ctx } from "@/lib/context";
import { MENU_LOCKED } from "@/lib/nav";
import { t, type Lang } from "@/lib/i18n";
import { siteMenu, type MenuFor } from "@/lib/menu-def";

// Off unless NEXT_PUBLIC_ASSISTANT_ROLES lists roles (set at build time; see docs/runbooks/assistant.md).
export function assistantOn(role?: string | null) {
  const roles = (process.env.NEXT_PUBLIC_ASSISTANT_ROLES ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  return !!role && roles.includes(role);
}
/** Who this person is, for the one menu definition (src/lib/menu-def.ts). `money`: field staff's "Can handle money"
 *  switch, when the caller has read it (menu only; the database decides). */
export function menuPerson(ctx: Ctx, money = false): MenuFor {
  const role = ctx.active?.role ?? null;
  return { staff: !!ctx.active, role, money: role !== "field" || money, assistant: assistantOn(role) };
}
// Every page this person may have in their menu, in the default order (before their own choices), built from the one
// menu definition (src/lib/menu-def.ts). Labels in the person's language (lang); English where no language is passed
// (e.g. the menu editor).
export function menuItems(ctx: Ctx, lang: Lang = "en"): NavItem[] {
  return siteMenu(menuPerson(ctx)).map((e) => ({ href: e.href, label: t(lang, e.label), icon: e.icon as NavIcon, ...(e.plain ? { plain: true } : {}) }));
}

// Pages that can't be hidden: Home for everyone; Time for field crew (owner decision 2026-12-06).
export function lockedFor(role?: string | null) {
  return role === "field" ? [...MENU_LOCKED, "/time"] : MENU_LOCKED;
}
