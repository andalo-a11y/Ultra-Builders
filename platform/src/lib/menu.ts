import type { NavItem, NavIcon } from "@/components/Nav";
import type { Ctx } from "@/lib/context";
import { MENU_LOCKED } from "@/lib/nav";
import { t, type Lang } from "@/lib/i18n";
import { GROUP_LABEL, MENU, lockedKeys, menuFor, menuKey, siteMenu, type MenuFor } from "@/lib/menu-def";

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
// Guests' website menu (clients, subs and architects), in the default order before their own choices. Staff have no
// website menu any more: every page shows the one menu (src/hub/sitemenu.ts). Labels in the person's language.
export function menuItems(ctx: Ctx, lang: Lang = "en"): NavItem[] {
  return siteMenu(menuPerson(ctx)).map((e) => ({ href: e.href, label: t(lang, e.label), icon: e.icon as NavIcon }));
}

/** My Settings → Menu for staff: every entry of their menu with its key (src/lib/menu-def.ts menuKey), group heading
 *  first, in the default order. Hub tabs and Tools included; locked entries can't be hidden. */
export function staffMenuPages(p: MenuFor, lang: Lang): { href: string; label: string; locked: boolean }[] {
  const admin = p.role === "owner" || p.role === "admin", locked = lockedKeys(p.role);
  return menuFor(p).flatMap(([g, list]) => list.map((e) => ({
    href: menuKey(e),
    label: (g ? t(lang, GROUP_LABEL[g]) + " › " : "") + t(lang, (admin && e.adminLabel) || e.label),
    locked: locked.includes(menuKey(e)),
  })));
}
/** The pages search (QuickSearch) offers staff: the menu's links and Hub tabs (Tools are buttons, left out). */
export function staffSearchPages(p: MenuFor, lang: Lang): { href: string; label: string; plain?: boolean }[] {
  const admin = p.role === "owner" || p.role === "admin";
  return menuFor(p).flatMap(([, list]) => list).filter((e) => (e.href || e.tab) && MENU.includes(e))
    .map((e) => ({ href: e.id === "today" ? "/hub?go=today" : e.href && !e.tab ? e.href : `/hub#${e.tab}`, label: t(lang, (admin && e.adminLabel) || e.label),
      ...(e.href && !e.tab && !e.href.startsWith("/hub") ? {} : { plain: true }) }));
}

// Pages that can't be hidden in a guest's website menu.
export function lockedFor(role?: string | null) {
  return role === "field" ? [...MENU_LOCKED, "/time"] : MENU_LOCKED;
}
