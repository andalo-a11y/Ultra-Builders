"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useTransition } from "react";
import { switchCompany } from "@/app/actions";

// plain: a full page load (for pages that aren't part of this React app, like the Project Hub)
export type NavIcon = "home" | "hub" | "work" | "projects" | "team" | "time";
export interface NavItem { href: string; label: string; icon: NavIcon; plain?: boolean }

const ICONS: Record<NavIcon, React.ReactNode> = {
  home: <path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" />,
  hub: <><rect x="3" y="3" width="7" height="7" rx="2" /><rect x="14" y="3" width="7" height="7" rx="2" /><rect x="3" y="14" width="7" height="7" rx="2" /><rect x="14" y="14" width="7" height="7" rx="2" /></>,
  work: <><path d="M9 11l3 3 8-8" /><path d="M20 12v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h9" /></>,
  projects: <><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" /></>,
  time: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
  team: <><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20c.8-3.5 3.4-5.5 6.5-5.5s5.7 2 6.5 5.5" /><circle cx="17.5" cy="9" r="2.5" /><path d="M17 14.5c2.3.2 4 1.8 4.5 4.5" /></>,
};
const Icon = ({ name }: { name: NavIcon }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>{ICONS[name]}</svg>
);

const isOn = (path: string, href: string) => (href === "/home" ? path === href : path === href || path.startsWith(href + "/"));

function NavLinks({ items, short }: { items: NavItem[]; short?: boolean }) {
  const path = usePathname();
  return (
    <>
      {items.map((i) => {
        const label = short && i.icon === "hub" ? "Hub" : i.label;
        return i.plain
          ? <a key={i.href} href={i.href}><Icon name={i.icon} /><span>{label}</span></a>
          : <Link key={i.href} href={i.href} aria-current={isOn(path, i.href) ? "page" : undefined}><Icon name={i.icon} /><span>{label}</span></Link>;
      })}
    </>
  );
}

export function TopNav({ items }: { items: NavItem[] }) {
  return <nav className="gtabs" aria-label="Main"><NavLinks items={items} /></nav>;
}

export function MobileNav({ items }: { items: NavItem[] }) {
  return <nav className="gnav" aria-label="Main"><NavLinks items={items} short /></nav>;
}

export function CompanySwitcher({ companies, active }: { companies: { id: string; name: string }[]; active: string | null }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  if (companies.length < 2) return null;
  return (
    <select
      className="input" aria-label="Switch company" value={active ?? ""} disabled={pending}
      onChange={(e) => start(async () => { await switchCompany(e.target.value); router.push("/home"); router.refresh(); })}
    >
      {companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
    </select>
  );
}
