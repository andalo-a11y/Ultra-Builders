// Shared by the website's side menu (client) and the page shell (server): the name of the setting on
// this device that remembers "big" (with words) or "small" (icons). The Project Hub uses the same one.
export const NAV_KEY = "ub-hub-menu";

// Each person's own menu (My settings → Menu): hide pages and change their order. This only changes the
// menu: hidden pages still open from links, and pages you can't access never appear. Home can't be hidden,
// so nobody can lock themselves out (My settings is always on the avatar).
export const MENU_LOCKED = ["/home"];
export function applyMenu<T extends { href: string }>(items: T[], menu?: { hidden?: unknown; order?: unknown }, locked: string[] = MENU_LOCKED): T[] {
  const hidden = new Set(Array.isArray(menu?.hidden) ? menu.hidden.filter((h): h is string => typeof h === "string") : []);
  const order = Array.isArray(menu?.order) ? menu.order.filter((h): h is string => typeof h === "string") : [];
  const rank = (h: string) => { const i = order.indexOf(h); return i < 0 ? order.length : i; };
  const out = items
    .map((it, i) => ({ it, i }))
    .filter(({ it }) => !hidden.has(it.href) || locked.includes(it.href))
    .sort((a, b) => rank(a.it.href) - rank(b.it.href) || a.i - b.i)
    .map(({ it }) => it);
  return out.length ? out : items;   // never an empty menu (e.g. a guest hiding everything)
}
