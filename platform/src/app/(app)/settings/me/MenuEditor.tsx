"use client";
// My settings → Menu: each person hides pages and changes their order (views plan, step 1).
// Display only: hidden pages still open from links and search. Home is locked so nobody loses their way back.
import SortableList from "@/components/SortableList";
import type { Prefs } from "@/lib/types";

type Page = { href: string; label: string; locked: boolean };

export default function MenuEditor({ pages, prefs, onChange }: { pages: Page[]; prefs: Prefs; onChange: (p: Prefs) => void }) {
  const hidden = new Set(prefs.menu?.hidden ?? []);
  const order = prefs.menu?.order ?? [];
  const rank = (h: string) => { const i = order.indexOf(h); return i < 0 ? order.length : i; };
  const list = pages.map((p, i) => ({ p, i })).sort((a, b) => rank(a.p.href) - rank(b.p.href) || a.i - b.i).map(({ p }) => p);
  const save = (menu: NonNullable<Prefs["menu"]>) => onChange({ ...prefs, menu });
  // drag the ⋮⋮ handle (or ↑/↓, or keyboard): one save per drop
  const reorder = (next: string[]) => save({ hidden: [...hidden], order: next });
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
        {changed && <button type="button" className="btn sm ghost" onClick={() => save({ hidden: [], order: [] })}>Reset</button>}
      </div>
      <p className="faint" style={{ margin: 0 }}>Turn pages off to hide them from your menu, and drag the ⋮⋮ handle (or use the arrows) to change the order.
        Hidden pages still open from search. On phones, your first four show in the bottom bar.</p>
      <SortableList className="menu-ed" items={list} idOf={(p) => p.href} labelOf={(p) => p.label} onReorder={reorder}
        rowClassName={(p) => (hidden.has(p.href) && !p.locked ? "off" : undefined)}
        row={(p, t) => (<>
          {t.handle}
          <label className="menu-ed-l">
            <input type="checkbox" role="switch" className="ub-switch" checked={p.locked || !hidden.has(p.href)} disabled={p.locked}
              onChange={(e) => toggle(p.href, e.target.checked)} aria-label={`Show ${p.label} in my menu`} />
            <span>{p.label}</span>
            {p.locked && <span className="faint" style={{ fontSize: 12 }}>always shown</span>}
          </label>
          <span className="spacer" />
          {t.up}{t.down}
        </>)} />
    </div>
  );
}
