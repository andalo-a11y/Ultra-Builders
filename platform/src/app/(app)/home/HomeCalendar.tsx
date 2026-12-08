"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { calType, type HubEvent } from "@/lib/hub-summary";
import { openInHub } from "./HubCard";
import { useT } from "@/components/I18n";
import { fmtDate, labelOf } from "@/lib/i18n";

// Month calendar like the Project Hub's home page. Each day shows coloured dots for its items;
// hovering a day (or tapping it on a phone) opens a floating box listing that day's items as
// colour-coded bullets.
const iso = (y: number, m: number, d: number) => `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
const STATUS = ["tentative", "done", "failed"];

export default function HomeCalendar({ events, today }: { events: HubEvent[]; today: string }) {
  const t = useT();
  const DOW = t("cal.dow").split(",");
  const typeLabel = (k: string) => labelOf(t.lang, "cal.t." + k, calType(k).l);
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
  const monthName = fmtDate(t.lang, new Date(Date.UTC(Y, M - 1, 1)), { month: "long", year: "numeric", timeZone: "UTC" });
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
        <h2>{t("cal.title")}</h2><span className="h-count">{monthName}</span>
        <span style={{ marginLeft: "auto", display: "flex", gap: 6 }}>
          <button type="button" className="btn hc-nav" aria-label={t("cal.prev")} onClick={() => shift(-1)}>‹</button>
          <button type="button" className="btn hc-nav" aria-label={t("cal.next")} onClick={() => shift(1)}>›</button>
          {month !== today.slice(0, 7) && <button type="button" className="btn" style={{ height: 32, fontSize: 13 }} onClick={() => setMonth(today.slice(0, 7))}>{t("cal.today")}</button>}
          <a className="btn" style={{ height: 32, fontSize: 13 }} href="/hub#calendar">{t("cal.open")}</a>
        </span>
      </div>
      <div className="hc-grid">
        {DOW.map((d, i) => <div key={i} className="hc-dow">{d}</div>)}
        {cells.map(({ d, other }) => {
          const l = byDay.get(d) ?? [];
          const label = fmtDate(t.lang, d, { weekday: "long", month: "long", day: "numeric" });
          return (
            <button type="button" key={d}
              className={`hc-day${other ? " other" : ""}${d === today ? " today" : ""}${l.some((x) => x.type === "inspection") ? " insp" : ""}${pop?.day === d ? " sel" : ""}`}
              aria-label={`${label}: ${l.length ? t.n("cal.items", l.length) : t("cal.nothing")}`}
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
        {["inspection", "deadline", "work", "meeting", "delivery", "milestone"].map((k) => <span key={k}><i style={{ background: calType(k).c }} />{typeLabel(k)}</span>)}
      </div>
      {pop && list.length > 0 && (
        <div ref={popRef} className={`hc-pop${pop.pinned ? " pinned" : ""}`} style={{ visibility: "hidden" }} role="dialog" aria-label={t("cal.dayDetails")}
          onMouseEnter={() => clearTimeout(hideT.current)} onMouseLeave={() => { if (!pop.pinned) setPop(null); }}>
          <div className="hc-pop-h">{fmtDate(t.lang, pop.day, { weekday: "long", month: "long", day: "numeric" })}</div>
          <ul>
            {list.map((x, i) => {
              const ct = calType(x.type);
              return (
                <li key={i} style={{ ["--c" as string]: ct.c }}>
                  <span className="k">{typeLabel(x.type)}</span> {x.mark ? t(x.mark === "start" ? "cal.msStart" : "cal.msEnd", { t: x.title }) : x.title}{x.time ? ` · ${t12(x.time)}` : ""} <span className="p">{x.projectName}</span>
                  {STATUS.includes(x.status) && <span className={`st ${x.status}`}>{labelOf(t.lang, "cal.s." + x.status, x.status)}</span>}
                </li>
              );
            })}
          </ul>
          {pop.pinned && <button type="button" className="btn hc-open" onClick={() => openInHub(list[0].projectId, "calendar")}>{t("cal.openIn")}</button>}
        </div>
      )}
    </section>
  );
}
