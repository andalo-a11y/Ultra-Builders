"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { calType, type HubEvent } from "@/lib/hub-summary";
import { openInHub } from "./HubCard";

// Month calendar like the Project Hub's home page. Each day shows coloured dots for its items;
// hovering a day (or tapping it on a phone) opens a floating box listing that day's items as
// colour-coded bullets.
const DOW = ["S", "M", "T", "W", "T", "F", "S"];
const iso = (y: number, m: number, d: number) => `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
const STATUS: Record<string, string> = { tentative: "Tentative", done: "Done", failed: "Failed" };

export default function HomeCalendar({ events, today }: { events: HubEvent[]; today: string }) {
  const [month, setMonth] = useState(today.slice(0, 7));
  const [pop, setPop] = useState<{ day: string; x: number; y: number; left: number; pinned: boolean } | null>(null);
  const popRef = useRef<HTMLDivElement>(null);
  const hideT = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const byDay = useMemo(() => {
    const m = new Map<string, HubEvent[]>();
    for (const e of events) { const l = m.get(e.date); if (l) l.push(e); else m.set(e.date, [e]); }
    return m;
  }, [events]);

  const [Y, M] = month.split("-").map(Number);
  const firstDow = new Date(Date.UTC(Y, M - 1, 1)).getUTCDay();
  const daysIn = new Date(Date.UTC(Y, M, 0)).getUTCDate();
  const cells: { d: string; other: boolean }[] = [];
  const start = new Date(Date.UTC(Y, M - 1, 1 - firstDow));
  const n = Math.ceil((firstDow + daysIn) / 7) * 7;
  for (let i = 0; i < n; i++) {
    const dt = new Date(start); dt.setUTCDate(start.getUTCDate() + i);
    const d = iso(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
    cells.push({ d, other: d.slice(0, 7) !== month });
  }
  const monthName = new Date(Date.UTC(Y, M - 1, 1)).toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
  const shift = (k: number) => { const dt = new Date(Date.UTC(Y, M - 1 + k, 1)); setMonth(iso(dt.getUTCFullYear(), dt.getUTCMonth() + 1, 1).slice(0, 7)); setPop(null); };

  const place = (el: HTMLElement, day: string, pinned: boolean) => {
    clearTimeout(hideT.current);
    if (!byDay.get(day)?.length) { if (!pinned) setPop(null); return; }
    const r = el.getBoundingClientRect();
    setPop({ day, x: r.right + 10, y: r.top, left: r.left, pinned });
  };
  // keep the box on screen once it has a size
  useEffect(() => {
    const el = popRef.current; if (!el || !pop) return;
    const w = el.offsetWidth, h = el.offsetHeight;
    let x = pop.x, y = pop.y;
    if (x + w > innerWidth - 12) x = pop.left - w - 10;
    if (x < 12) x = Math.max(12, Math.min(innerWidth - w - 12, pop.left));
    if (y + h > innerHeight - 12) y = Math.max(12, innerHeight - h - 12);
    el.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
    el.style.visibility = "visible";
  }, [pop]);
  useEffect(() => {
    if (!pop) return;
    const close = () => setPop(null);
    const away = (e: MouseEvent) => { if (pop.pinned && !popRef.current?.contains(e.target as Node) && !(e.target as HTMLElement).closest?.(".hc-day")) close(); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") close(); };
    addEventListener("scroll", close, { passive: true }); addEventListener("mousedown", away); addEventListener("keydown", esc);
    return () => { removeEventListener("scroll", close); removeEventListener("mousedown", away); removeEventListener("keydown", esc); };
  }, [pop]);

  const list = pop ? byDay.get(pop.day) ?? [] : [];
  const t12 = (t: string) => { const m = t.match(/^(\d{1,2}):(\d{2})/); if (!m) return t; const h = +m[1]; return `${h % 12 || 12}:${m[2]} ${h < 12 ? "AM" : "PM"}`; };

  return (
    <section className="h-panel">
      <div className="h-head">
        <h2>Calendar</h2><span className="h-count">{monthName}</span>
        <span style={{ marginLeft: "auto", display: "flex", gap: 6 }}>
          <button type="button" className="btn hc-nav" aria-label="Previous month" onClick={() => shift(-1)}>‹</button>
          <button type="button" className="btn hc-nav" aria-label="Next month" onClick={() => shift(1)}>›</button>
          {month !== today.slice(0, 7) && <button type="button" className="btn" style={{ height: 32, fontSize: 13 }} onClick={() => setMonth(today.slice(0, 7))}>Today</button>}
          <a className="btn" style={{ height: 32, fontSize: 13 }} href="/hub#calendar">Open ›</a>
        </span>
      </div>
      <div className="hc-grid">
        {DOW.map((d, i) => <div key={i} className="hc-dow">{d}</div>)}
        {cells.map(({ d, other }) => {
          const l = byDay.get(d) ?? [];
          const label = new Date(d + "T12:00:00Z").toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" });
          return (
            <button type="button" key={d}
              className={`hc-day${other ? " other" : ""}${d === today ? " today" : ""}${l.some((x) => x.type === "inspection") ? " insp" : ""}${pop?.day === d ? " sel" : ""}`}
              aria-label={`${label}: ${l.length ? l.length + " item" + (l.length === 1 ? "" : "s") : "nothing scheduled"}`}
              onMouseEnter={(e) => { if (!pop?.pinned) place(e.currentTarget, d, false); }}
              onMouseLeave={() => { if (!pop?.pinned) { clearTimeout(hideT.current); hideT.current = setTimeout(() => setPop(null), 120); } }}
              onFocus={(e) => place(e.currentTarget, d, false)}
              onClick={(e) => { if (pop?.pinned && pop.day === d) setPop(null); else place(e.currentTarget, d, true); }}>
              <span className="hc-num">{Number(d.slice(8))}</span>
              <span className="hc-dots">{l.slice(0, 5).map((x, i) => <i key={i} style={{ background: calType(x.type).c }} />)}</span>
            </button>
          );
        })}
      </div>
      <div className="hc-legend">
        {["inspection", "deadline", "work", "meeting", "delivery", "milestone"].map((t) => <span key={t}><i style={{ background: calType(t).c }} />{calType(t).l}</span>)}
      </div>
      {pop && list.length > 0 && (
        <div ref={popRef} className={`hc-pop${pop.pinned ? " pinned" : ""}`} style={{ visibility: "hidden" }} role="dialog" aria-label="Day details"
          onMouseEnter={() => clearTimeout(hideT.current)} onMouseLeave={() => { if (!pop.pinned) setPop(null); }}>
          <div className="hc-pop-h">{new Date(pop.day + "T12:00:00Z").toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" })}</div>
          <ul>
            {list.map((x, i) => {
              const t = calType(x.type);
              return (
                <li key={i} style={{ ["--c" as string]: t.c }}>
                  <span className="k">{t.l}</span> {x.title}{x.time ? ` · ${t12(x.time)}` : ""} <span className="p">{x.projectName}</span>
                  {STATUS[x.status] && <span className={`st ${x.status}`}>{STATUS[x.status]}</span>}
                </li>
              );
            })}
          </ul>
          {pop.pinned && <button type="button" className="btn hc-open" onClick={() => openInHub(list[0].projectId, "calendar")}>Open in Calendar ›</button>}
        </div>
      )}
    </section>
  );
}
