"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useTransition } from "react";
import { switchCompany } from "@/app/actions";

export interface NavItem { href: string; label: string; icon: string }

const isOn = (path: string, href: string) => (href === "/home" ? path === href : path === href || path.startsWith(href + "/"));

export function SideNav({ items }: { items: NavItem[] }) {
  const path = usePathname();
  return (
    <nav className="nav stack" style={{ gap: 2 }}>
      {items.map((i) => (
        <Link key={i.href} href={i.href} aria-current={isOn(path, i.href) ? "page" : undefined}>
          <span aria-hidden>{i.icon}</span>{i.label}
        </Link>
      ))}
    </nav>
  );
}

export function MobileNav({ items }: { items: NavItem[] }) {
  const path = usePathname();
  return (
    <nav className="mobile-nav">
      {items.map((i) => (
        <Link key={i.href} href={i.href} aria-current={isOn(path, i.href) ? "page" : undefined}>
          <div aria-hidden style={{ fontSize: 18 }}>{i.icon}</div>{i.label}
        </Link>
      ))}
    </nav>
  );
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

// Applies the user's theme choice (system / light / dark) to the page.
export function Theme({ theme }: { theme?: string }) {
  useEffect(() => {
    const el = document.documentElement;
    if (theme === "light" || theme === "dark") el.dataset.theme = theme;
    else delete el.dataset.theme;
  }, [theme]);
  return null;
}
