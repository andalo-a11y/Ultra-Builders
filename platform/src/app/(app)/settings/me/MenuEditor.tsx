"use client";
// My settings → Menu: each person hides pages and changes their order (views plan, step 1).
// Display only: hidden pages still open from links and search. Home is locked so nobody loses their way back.
import { flushSync } from "react-dom";
import type { Prefs } from "@/lib/types";

type Page = { href: string; label: string; locked: boolean };

// Rows glide to their new place when moved (View Transitions; browsers without it just jump, which is fine).
function glide(update: () => void) {
  const d = document as Document & { startViewTransition?: (cb: () => void) => unknown };
  if (!d.startViewTransition || matchMedia("(prefers-reduced-motion: reduce)").matches) return update();
  d.startViewTransition(() => flushSync(update));
}

export default function MenuEditor({ pages, prefs, onChange }: { pages: Page[]; prefs: Prefs; onChange: (p: Prefs) => void }) {
  const hidden = new Set(prefs.menu?.hidden ?? []);
  const order = prefs.menu?.order ?? [];
  const rank = (h: string) => { const i = order.indexOf(h); return i < 0 ? order.length : i; };
  const list = pages.map((p, i) => ({ p, i })).sort((a, b) => rank(a.p.href) - rank(b.p.href) || a.i - b.i).map(({ p }) => p);
  const save = (menu: NonNullable<Prefs["menu"]>) => onChange({ ...prefs, menu });
  const move = (from: number, to: number) => {
    if (to < 0 || to >= list.length) return;
    const next = list.map((p) => p.href);
    const [x] = next.splice(from, 1); next.splice(to, 0, x);
    glide(() => save({ hidden: [...hidden], order: next }));
  };
  const toggle = (href: string, on: boolean) => {
    const h = new Set(hidden); if (on) h.delete(href); else h.add(href);
    save({ hidden: [...h], order });
  };
  const changed = hidden.size > 0 || order.length > 0;
  return (
    <div className="stack" style={{ gap: 6 }} id="menu">
      <div className="row" style={{ alignItems: "baseline" }}>
        <span style={{ fontWeight: 600 }}>Menu</span>
        <span className="spacer" />
        {changed && <button type="button" className="btn sm ghost" onClick={() => glide(() => save({ hidden: [], order: [] }))}>Reset</button>}
      </div>
      <p className="faint" style={{ margin: 0 }}>Turn pages off to hide them from your menu, and use the arrows to change the order.
        Hidden pages still open from search. On phones, your first four show in the bottom bar.</p>
      <ul className="menu-ed">
        {list.map((p, i) => (
          <li key={p.href} style={{ viewTransitionName: "menu-" + p.href.replace(/[^a-z0-9]/gi, "-") }} className={hidden.has(p.href) && !p.locked ? "off" : ""}>
            <label className="menu-ed-l">
              <input type="checkbox" role="switch" className="ub-switch" checked={p.locked || !hidden.has(p.href)} disabled={p.locked}
                onChange={(e) => toggle(p.href, e.target.checked)} aria-label={`Show ${p.label} in my menu`} />
              <span>{p.label}</span>
              {p.locked && <span className="faint" style={{ fontSize: 12 }}>always shown</span>}
            </label>
            <span className="spacer" />
            <button type="button" className="btn sm ghost icon" aria-label={`Move ${p.label} up`} disabled={i === 0} onClick={() => move(i, i - 1)}>↑</button>
            <button type="button" className="btn sm ghost icon" aria-label={`Move ${p.label} down`} disabled={i === list.length - 1} onClick={() => move(i, i + 1)}>↓</button>
          </li>
        ))}
      </ul>
    </div>
  );
}
