"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore, useTransition, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { switchCompany } from "@/app/actions";
import { NAV_KEY } from "@/lib/nav";
import { supabaseBrowser } from "@/lib/supabase/client";
import { LangSwitch, useT } from "@/components/I18n";
import type { Key } from "@/lib/i18n";
import Select from "@/components/Select";

// plain: a full page load (for pages that aren't part of this React app, like the Project Hub)
export type NavIcon = "home" | "hub" | "work" | "projects" | "portals" | "team" | "time" | "inbox" | "spark" | "chat" | "plans";
export interface NavItem { href: string; label: string; icon: NavIcon; plain?: boolean }

const ICONS: Record<NavIcon, React.ReactNode> = {
  home: <path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" />,
  hub: <><rect x="3" y="3" width="7" height="7" rx="2" /><rect x="14" y="3" width="7" height="7" rx="2" /><rect x="3" y="14" width="7" height="7" rx="2" /><rect x="14" y="14" width="7" height="7" rx="2" /></>,
  inbox: <><path d="M22 12h-6l-2 3h-4l-2-3H2" /><path d="M5.45 5.11L2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z" /></>,
  spark: <><path d="M11 3.5c.6 4.2 2.8 6.4 7 7-4.2.6-6.4 2.8-7 7-.6-4.2-2.8-6.4-7-7 4.2-.6 6.4-2.8 7-7z" /><path d="M18.5 15.5c.25 1.5.95 2.2 2.5 2.5-1.55.3-2.25 1-2.5 2.5-.25-1.5-.95-2.2-2.5-2.5 1.55-.3 2.25-1 2.5-2.5z" /></>,
  work: <><path d="M9 11l3 3 8-8" /><path d="M20 12v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h9" /></>,
  projects: <><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" /></>,
  portals: <><rect x="7" y="3" width="14" height="14" rx="3" /><path d="M3 7v10a4 4 0 0 0 4 4h10" /><circle cx="14" cy="8.5" r="2" /><path d="M10.5 14a3.5 3.5 0 0 1 7 0" /></>,
  time: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
  chat: <path d="M21 11.5a8.4 8.4 0 0 1-12.3 7.5L3 21l2-5.4A8.4 8.4 0 1 1 21 11.5z" />,
  plans: <><path d="M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3z" /><path d="M9 3v15M15 6v15" /></>,
  team: <><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20c.8-3.5 3.4-5.5 6.5-5.5s5.7 2 6.5 5.5" /><circle cx="17.5" cy="9" r="2.5" /><path d="M17 14.5c2.3.2 4 1.8 4.5 4.5" /></>,
};
const Icon = ({ name }: { name: NavIcon }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>{ICONS[name]}</svg>
);

// Unread messages (0029) for the Messages badge: one shared poll (every 30 s while the page is visible, and when a
// live ping arrives) for every menu on the page. msg_unread counts only chats this person is in and hasn't muted.
let unread = 0, started = false, companies: string[] = [];
const subs = new Set<() => void>();
async function pollUnread() {
  if (typeof document !== "undefined" && document.hidden) return;
  const sb = supabaseBrowser();
  let n = 0;
  for (const c of companies) {
    const { data } = await sb.rpc("msg_unread", { p_company: c });
    if (data && typeof data === "object") for (const v of Object.values(data as Record<string, number>)) n += Number(v) || 0;
  }
  if (n !== unread) { unread = n; subs.forEach((f) => f()); }
}
function useUnread(list: string[]): number {
  const key = list.join(",");
  useEffect(() => {
    if (!key || started) return;
    started = true; companies = key.split(",").slice(0, 20);
    pollUnread();
    const i = setInterval(pollUnread, 30000);
    const now = () => { pollUnread(); };
    addEventListener("ub-msg-ping", now); addEventListener("ub-msg-read", now); document.addEventListener("visibilitychange", now);
    return () => { started = false; clearInterval(i); removeEventListener("ub-msg-ping", now); removeEventListener("ub-msg-read", now); document.removeEventListener("visibilitychange", now); };
  }, [key]);
  return useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => unread, () => 0);
}
const Badge = ({ n }: { n: number }) => (n > 0 ? <span className="gbadge" aria-hidden>{n > 99 ? "99+" : n}</span> : null);

const isOn = (path: string, href: string) => (href === "/home" ? path === href : path === href || path.startsWith(href + "/"));

function NavLinks({ items, short, unread = 0 }: { items: NavItem[]; short?: boolean; unread?: number }) {
  const path = usePathname();
  const t = useT();
  return (
    <>
      {items.map((i) => {
        const label = short && i.icon === "hub" ? t("nav.hubShort") : i.label;
        return i.plain
          ? <a key={i.href} href={i.href}><Icon name={i.icon} /><span>{label}</span></a>
          : <Link prefetch={false} key={i.href} href={i.href} aria-current={isOn(path, i.href) ? "page" : undefined} aria-label={i.icon === "chat" && unread ? `${label}, ${t("msg.unreadN", { n: unread })}` : undefined}><Icon name={i.icon} /><span>{label}</span>{i.icon === "chat" && <Badge n={unread} />}</Link>;
      })}
    </>
  );
}

export function TopNav({ items, msgCompanies = [] }: { items: NavItem[]; msgCompanies?: string[] }) {
  const t = useT();
  const unread = useUnread(msgCompanies);
  return <nav className="gtabs" aria-label={t("nav.main")}><NavLinks items={items} unread={unread} /></nav>;
}

// Phone bottom bar (owner 2026-12-06: "fix the phone bottom bar"): at most 4 sections with words, plus
// "More", which opens every page as a list (same idea as the Project Hub's phone bar).
const MORE_ICON = <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden><circle cx="6" cy="12" r="1.4" /><circle cx="12" cy="12" r="1.4" /><circle cx="18" cy="12" r="1.4" /></svg>;
export function MobileNav({ items, msgCompanies = [] }: { items: NavItem[]; msgCompanies?: string[] }) {
  const path = usePathname();
  const t = useT();
  const unread = useUnread(msgCompanies);
  const [open, setOpen] = useState(false);
  useEffect(() => { setOpen(false); }, [path]);
  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    addEventListener("keydown", esc); return () => removeEventListener("keydown", esc);
  }, [open]);
  // the phone bar shows the person's first four pages (their own order); the rest go under More
  const main = items.length > 5 ? items.slice(0, 4) : items;
  const rest = items.filter((i) => !main.includes(i));
  const moreOn = rest.some((i) => isOn(path, i.href)) || path.startsWith("/settings/me");
  const link = (i: NavItem, label: string) => i.plain
    ? <a key={i.href} href={i.href}><Icon name={i.icon} /><span>{label}</span></a>
    : <Link prefetch={false} key={i.href} href={i.href} aria-current={isOn(path, i.href) ? "page" : undefined} aria-label={i.icon === "chat" && unread ? `${label}, ${t("msg.unreadN", { n: unread })}` : undefined}><Icon name={i.icon} /><span>{label}</span>{i.icon === "chat" && <Badge n={unread} />}</Link>;
  const restUnread = rest.some((i) => i.icon === "chat") ? unread : 0;
  return (
    <>
      <nav className="gnav" aria-label={t("nav.main")}>
        {main.map((i) => link(i, i.icon === "hub" ? t("nav.hubShort") : i.label))}
        {rest.length > 0 && (
          <button type="button" className={`gnav-more${moreOn ? " on" : ""}`} aria-expanded={open} aria-haspopup="dialog" onClick={() => setOpen(true)}>{MORE_ICON}<span>{t("nav.more")}</span><Badge n={restUnread} /></button>
        )}
      </nav>
      {open && (
        <>
          <div className="gsheet-scrim" onClick={() => setOpen(false)} />
          <div className="gsheet" role="dialog" aria-modal="true" aria-label={t("nav.allPages")}>
            <div className="gsheet-top"><b>{t("nav.allPages")}</b>
              <button type="button" className="gsheet-x" aria-label={t("nav.close")} onClick={() => setOpen(false)}>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden><path d="M6 6l12 12M18 6 6 18" /></svg>
              </button>
            </div>
            {GROUPS.map(([name, icons]) => {
              const list = items.filter((i) => icons.includes(i.icon));
              return list.length ? <div key={name} className="gsheet-grp"><div className="gsheet-h">{t(name)}</div>{list.map((i) => link(i, i.label))}</div> : null;
            })}
            <div className="gsheet-grp"><Link prefetch={false} href="/settings/me" aria-current={path.startsWith("/settings/me") ? "page" : undefined}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden><circle cx="12" cy="8" r="4" /><path d="M4 21c1-4 4-6 8-6s7 2 8 6" /></svg><span>{t("nav.mySettings")}</span></Link>
              <div className="gsheet-lang"><span>{t("lang.label")}</span><LangSwitch /></div></div>
          </div>
        </>
      )}
    </>
  );
}

export function CompanySwitcher({ companies, active }: { companies: { id: string; name: string }[]; active: string | null }) {
  const router = useRouter();
  const t = useT();
  const [pending, start] = useTransition();
  if (companies.length < 2) return null;
  return (
    <Select
      aria-label={t("nav.switchCompany")} value={active ?? ""} disabled={pending}
      onChange={(v) => start(async () => { await switchCompany(v); router.push("/home"); router.refresh(); })}
      options={companies.map((c) => ({ value: c.id, label: c.name }))}
    />
  );
}

// Labeled side menu for computers and iPads (owner request 2026-12-05), matching the Project Hub's.
// Groups the pages, shrinks to icons with the arrow button, and shares the "big/small" choice with the
// Hub (same key on this device). iPad upright: starts as icons; opening it slides over the page.
// Phones (760 px or less) keep the bottom bar (MobileNav).
const GROUPS: [Key, NavIcon[]][] = [["nav.grpMain", ["home", "chat", "work", "time", "spark"]], ["nav.grpProjects", ["hub", "projects", "plans", "portals"]], ["nav.grpCompany", ["inbox", "team"]]];
const pad = () => window.innerWidth > 760 && window.innerWidth < 1000;
const ARROW = (d: string) => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={d} /></svg>;

export function SideNav({ items, brand, brandMark, brandLogo = null, homeHref, me, meName, ordered = false, msgCompanies = [] }: { items: NavItem[]; brand: string; brandMark: string; brandLogo?: string | null; homeHref: string; me: string; meName: string; ordered?: boolean; msgCompanies?: string[] }) {
  const path = usePathname();
  const t = useT();
  const unread = useUnread(msgCompanies);
  const [, force] = useState(0);
  const setBig = (v: boolean, save: boolean) => {
    document.documentElement.classList.toggle("ub-big", v);
    if (save) { try { localStorage.setItem(NAV_KEY, v ? "big" : "small"); } catch {} }
    force((n) => n + 1);
  };
  // close the slide-over menu on iPad after moving to another page
  useEffect(() => { if (pad()) setBig(false, false); }, [path]);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape" && pad()) setBig(false, false); };
    addEventListener("keydown", esc); return () => removeEventListener("keydown", esc);
  }, []);
  // the person set their own order (My settings → Menu): one list in exactly that order, no group headings
  const groups = ordered ? [["", items] as const]
    : GROUPS.map(([name, icons]) => [t(name), items.filter((i) => icons.includes(i.icon))] as const).filter(([, list]) => list.length);
  return (
    <>
      <aside className="gside" aria-label={t("nav.mainMenu")}>
        <div className="gs-top">
          <a href={homeHref} className="gs-brand" title={brand}><BrandMark letters={brandMark} logo={brandLogo} /><b>{brand}</b></a>
          <button type="button" className="gs-tog gs-shrink" aria-label={t("nav.shrink")} title={t("nav.shrink")} onClick={() => setBig(false, !pad())}>{ARROW("M15 18l-6-6 6-6")}</button>
        </div>
        <button type="button" className="gs-tog gs-grow" aria-label={t("nav.grow")} title={t("nav.grow")} onClick={() => setBig(true, !pad())}>{ARROW("M9 18l6-6-6-6")}</button>
        <nav className="gs-list" aria-label={t("nav.main")}>
          {groups.map(([name, list]) => (
            <div key={name} className="gs-grp">
              {name && <div className="gs-h">{name}</div>}
              {list.map((i) => {
                const inner = <><Icon name={i.icon} /><span className="gs-l">{i.label}</span>{i.icon === "chat" && <Badge n={unread} />}</>;
                return i.plain
                  ? <a key={i.href} href={i.href} className="gs-a" data-tip={i.label}>{inner}</a>
                  : <Link prefetch={false} key={i.href} href={i.href} className="gs-a" data-tip={i.label} aria-current={isOn(path, i.href) ? "page" : undefined}>{inner}</Link>;
              })}
            </div>
          ))}
        </nav>
        <MeMenu me={me} meName={meName} current={path.startsWith("/settings/me")} />
      </aside>
      <div className="gs-scrim" onClick={() => setBig(false, false)} />
    </>
  );
}

// The person's circle at the bottom of the side menu opens a small menu: My settings, Sign out
// (owner 2026-12-06: sign out shouldn't be a big button you can hit by accident). The menu is drawn on the page
// itself (portal), not inside the side menu: the side menu scrolls, which cut off anything sticking out of it, so
// the menu was invisible (owner 2026-12-07). Full menu: it opens just above your name. Icons only: to the right.
function MeMenu({ me, meName, current }: { me: string; meName: string; current: boolean }) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<CSSProperties>({});
  const btn = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const path = usePathname();
  const t = useT();
  useEffect(() => setOpen(false), [path]);
  const toggle = () => {
    if (open) return setOpen(false);
    const r = btn.current!.getBoundingClientRect(), big = document.documentElement.classList.contains("ub-big");
    setPos(big
      ? { position: "fixed", left: r.left, width: r.width, bottom: innerHeight - r.top + 8, transformOrigin: "bottom center" }
      : { position: "fixed", left: r.right + 12, bottom: innerHeight - r.bottom, transformOrigin: "bottom left" });
    setOpen(true);
  };
  useEffect(() => {
    if (!open) return;
    menu.current?.querySelector<HTMLElement>(".gs-mi")?.focus();
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") { setOpen(false); btn.current?.focus(); } };
    const away = (e: MouseEvent) => { const t = e.target as Element; if (!t.closest?.(".gs-mewrap, .gs-memenu")) setOpen(false); };
    const shut = () => setOpen(false);
    addEventListener("keydown", esc); addEventListener("mousedown", away); addEventListener("resize", shut);
    return () => { removeEventListener("keydown", esc); removeEventListener("mousedown", away); removeEventListener("resize", shut); };
  }, [open]);
  return (
    <div className="gs-mewrap">
      <button ref={btn} type="button" className="gs-me" data-tip={meName} aria-haspopup="menu" aria-expanded={open} aria-current={current ? "page" : undefined} onClick={toggle}>
        <span className="gs-av">{me}</span><span className="gs-l"><b>{meName}</b><small>{t("nav.settingsSignOut")}</small></span>
      </button>
      {open && createPortal(
        <div ref={menu} className="gs-memenu" role="menu" aria-label={t("nav.yourAccount")} style={pos}>
          <Link prefetch={false} role="menuitem" href="/settings/me" className="gs-mi" onClick={() => setOpen(false)}>{t("nav.mySettings")}</Link>
          <div className="gs-lang"><span>{t("lang.label")}</span><LangSwitch /></div>
          <form action="/auth/signout" method="post"><button role="menuitem" className="gs-mi">{t("nav.signOut")}</button></form>
        </div>, document.body)}
    </div>
  );
}

// The company's logo (Company settings → Logo), or its letters when there is none.
export function BrandMark({ letters, logo }: { letters: string; logo: string | null }) {
  return logo
    ? <span className="gmark has-logo"><img src={logo} alt="" width={32} height={32} /></span>
    : <span className="gmark">{letters}</span>;
}
