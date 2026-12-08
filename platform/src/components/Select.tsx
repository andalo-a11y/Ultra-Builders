"use client";
import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useT } from "@/components/I18n";

// One dropdown for every website page (owner request 2026-12-09: "all drop-down menus look like the project picker").
// Modeled on the Hub's project picker (src/hub/picker.ts): a dark 95% box that grows from 96% out of its button,
// 180 ms in / 120 ms out (MOTION.md tokens --dur-pop / --dur-out / --ease-out), a search box when there are more than
// 8 choices, a bottom sheet on phones, check mark on the chosen row, no motion with Reduce Motion.
//
// Drop-in for <select>: `value` + `onChange(value)` (controlled) or `defaultValue` (uncontrolled). With `name`, a hidden
// input carries the value, so forms and server actions get exactly the same field name and value as before. `required`
// keeps the browser's "please choose" check (an invisible text input with the same value).
// Keyboard: ↓ ↑ Enter Space open; in the list ↓ ↑ Home End move, Enter picks, Escape closes, Tab leaves; letters jump to
// the next match (like a native select) when there is no search box.

export type Opt = { value: string; label: string; hint?: string; disabled?: boolean };
type Props = {
  options: Opt[];
  value?: string; defaultValue?: string; onChange?: (value: string) => void;
  name?: string; id?: string; required?: boolean; disabled?: boolean;
  placeholder?: string;                 // shown when the value matches no option (like an empty first <option>)
  className?: string; style?: React.CSSProperties; title?: string;
  "aria-label"?: string; "aria-labelledby"?: string;
  size?: "sm" | "md" | "lg";
  searchPlaceholder?: string;
};

const PHONE = "(max-width: 640px)";
const CHEV = <svg className="ubs-chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M6 9l6 6 6-6" /></svg>;
const CHECK = <svg className="ubs-ok" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>;

function Hi({ text, term }: { text: string; term: string }) {
  if (!term) return <>{text}</>;
  const i = text.toLowerCase().indexOf(term);
  if (i < 0) return <>{text}</>;
  return <>{text.slice(0, i)}<mark>{text.slice(i, i + term.length)}</mark>{text.slice(i + term.length)}</>;
}

export default function Select(p: Props) {
  const t = useT();
  const uid = useId().replace(/:/g, "");
  const [inner, setInner] = useState(p.defaultValue ?? "");
  const value = p.value !== undefined ? p.value : inner;
  const [open, setOpen] = useState(false);
  const [shown, setShown] = useState(false);      // "on" class (drives the transition)
  const [q, setQ] = useState("");
  const [act, setAct] = useState(0);
  const [pos, setPos] = useState<React.CSSProperties>({});
  const [phone, setPhone] = useState(false);
  const btn = useRef<HTMLButtonElement>(null);
  const pop = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const closing = useRef<ReturnType<typeof setTimeout> | null>(null);
  const typed = useRef({ s: "", at: 0 });
  const searchable = p.options.length > 8;
  const cur = p.options.find((o) => o.value === value);
  const term = q.trim().toLowerCase();
  const rows = useMemo(() => (term ? p.options.filter((o) => o.label.toLowerCase().includes(term) || (o.hint ?? "").toLowerCase().includes(term)) : p.options), [p.options, term]);

  const place = useCallback(() => {
    const b = btn.current; if (!b) return;
    const ph = matchMedia(PHONE).matches; setPhone(ph);
    if (ph) { setPos({}); return; }
    const r = b.getBoundingClientRect();
    const w = Math.min(Math.max(r.width, 220), 380, innerWidth - 16);
    const left = Math.max(8, Math.min(r.left, innerWidth - w - 8));
    const below = innerHeight - r.bottom - 12, above = r.top - 12;
    const up = below < 260 && above > below;
    const maxH = Math.max(160, Math.min(420, up ? above : below));
    setPos(up
      ? { left, bottom: innerHeight - r.top + 6, width: w, maxHeight: maxH, transformOrigin: `${r.left + r.width / 2 - left}px bottom` }
      : { left, top: r.bottom + 6, width: w, maxHeight: maxH, transformOrigin: `${r.left + r.width / 2 - left}px top` });
  }, []);

  const firstEnabled = (list: Opt[], from: number, dir: 1 | -1) => {
    for (let k = 0; k < list.length; k++) { const i = (from + dir * k + list.length * 2) % list.length; if (!list[i].disabled) return i; }
    return -1;
  };
  const show = () => {
    if (p.disabled || open) return;
    if (closing.current) clearTimeout(closing.current);
    setQ("");
    const i = p.options.findIndex((o) => o.value === value);
    setAct(i >= 0 ? i : Math.max(0, firstEnabled(p.options, 0, 1)));
    place(); setOpen(true);
  };
  const hide = (back: boolean) => {
    setShown(false);
    if (closing.current) clearTimeout(closing.current);
    closing.current = setTimeout(() => setOpen(false), 130);   // after the --dur-out exit
    if (back) btn.current?.focus({ preventScroll: true });
  };
  const choose = (o: Opt | undefined) => {
    if (!o || o.disabled) return;
    hide(true);
    if (o.value === value) return;
    if (p.value === undefined) setInner(o.value);
    p.onChange?.(o.value);
  };

  // open: animate in, focus the search box (computer) or the list (phone / short lists)
  useLayoutEffect(() => {
    if (!open) return;
    const r = requestAnimationFrame(() => {
      setShown(true);
      if (searchable && !matchMedia(PHONE).matches) search.current?.focus({ preventScroll: true });
      else listRef.current?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(r);
  }, [open, searchable]);
  useEffect(() => { if (open) listRef.current?.querySelector(".ubs-o.act")?.scrollIntoView?.({ block: "nearest" }); }, [act, open, rows]);
  // outside click closes; clicks and keys inside the box don't reach other menus' "click outside" / Escape handlers
  useEffect(() => {
    if (!open) return;
    const el = pop.current;
    const stop = (e: Event) => e.stopPropagation();
    el?.addEventListener("mousedown", stop); el?.addEventListener("pointerdown", stop); el?.addEventListener("keydown", stop);
    const away = (e: Event) => { const n = e.target as Node; if (!pop.current?.contains(n) && !btn.current?.contains(n)) hide(false); };
    const re = () => place();
    const scroll = (e: Event) => { if (!pop.current?.contains(e.target as Node)) place(); };
    document.addEventListener("mousedown", away, true);
    addEventListener("resize", re); addEventListener("scroll", scroll, true);
    return () => {
      el?.removeEventListener("mousedown", stop); el?.removeEventListener("pointerdown", stop); el?.removeEventListener("keydown", stop);
      document.removeEventListener("mousedown", away, true); removeEventListener("resize", re); removeEventListener("scroll", scroll, true);
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, place]);
  useEffect(() => () => { if (closing.current) clearTimeout(closing.current); }, []);

  const jump = (ch: string) => {
    const now = Date.now(), s = (now - typed.current.at < 700 ? typed.current.s : "") + ch.toLowerCase();
    typed.current = { s, at: now };
    const list = p.options, start = s.length === 1 ? act + 1 : act;
    for (let k = 0; k < list.length; k++) { const i = (start + k) % list.length; if (!list[i].disabled && list[i].label.toLowerCase().startsWith(s)) return i; }
    return -1;
  };
  const onBtnKey = (e: React.KeyboardEvent) => {
    if (["ArrowDown", "ArrowUp", "Enter", " "].includes(e.key)) { e.preventDefault(); show(); return; }
    if (!searchable && e.key.length === 1 && /\S/.test(e.key) && !e.metaKey && !e.ctrlKey && !e.altKey) {
      const i = jump(e.key); if (i >= 0 && p.options[i].value !== value) { if (p.value === undefined) setInner(p.options[i].value); p.onChange?.(p.options[i].value); setAct(i); }
    }
  };
  const onListKey = (e: React.KeyboardEvent) => {
    const n = rows.length;
    const step = (dir: 1 | -1) => setAct((a) => { for (let i = a + dir; i >= 0 && i < n; i += dir) if (!rows[i].disabled) return i; return a; });
    if (e.key === "ArrowDown") { e.preventDefault(); step(1); }
    else if (e.key === "ArrowUp") { e.preventDefault(); step(-1); }
    else if (e.key === "Home" && e.target !== search.current) { e.preventDefault(); setAct(firstEnabled(rows, 0, 1)); }
    else if (e.key === "End" && e.target !== search.current) { e.preventDefault(); setAct(firstEnabled(rows, n - 1, -1)); }
    else if (e.key === "Enter" || (e.key === " " && e.target !== search.current)) { e.preventDefault(); choose(rows[act]); }
    else if (e.key === "Escape") { e.preventDefault(); hide(true); }
    else if (e.key === "Tab") hide(false);
    else if (!searchable && e.key.length === 1 && /\S/.test(e.key) && !e.metaKey && !e.ctrlKey && !e.altKey) { const i = jump(e.key); if (i >= 0) setAct(i); }
  };

  const listId = `ubs-l-${uid}`, optId = (i: number) => `ubs-${uid}-${i}`;
  const size = p.size ?? "md";
  return (
    <>
      <button
        ref={btn} type="button" id={p.id} className={`input ubs-btn ubs-${size} ${p.className ?? ""}`} style={p.style} title={p.title}
        role="combobox" aria-haspopup="listbox" aria-expanded={open} aria-controls={open ? listId : undefined}
        aria-label={p["aria-label"]} aria-labelledby={p["aria-labelledby"]} aria-required={p.required || undefined}
        disabled={p.disabled} data-value={value}
        onClick={() => (open && shown ? hide(true) : show())} onKeyDown={onBtnKey}
      >
        <span className={`ubs-cur ${cur ? "" : "ubs-ph"}`}>{cur ? cur.label : p.placeholder ?? t("ui.sel.choose")}</span>{CHEV}
      </button>
      {p.name !== undefined && (p.required
        ? <input className="ubs-req" tabIndex={-1} aria-hidden name={p.name} value={value} required onChange={() => {}} onFocus={() => btn.current?.focus()} onInvalid={() => btn.current?.focus()} />
        : <input type="hidden" name={p.name} value={value} />)}
      {open && createPortal(
        <>
          {phone && <div className={`ubs-scrim ${shown ? "on" : ""}`} onClick={() => hide(true)} />}
          <div ref={pop} className={`ubs-pop ${shown ? "on" : ""} ${phone ? "ubs-sheet" : ""}`} style={pos} onKeyDown={onListKey}>
            {searchable && (
              <label className="ubs-search">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden><circle cx="11" cy="11" r="6.5" /><path d="M16 16l4 4" /></svg>
                <input ref={search} type="search" value={q} placeholder={p.searchPlaceholder ?? t("ui.sel.search")} aria-label={p.searchPlaceholder ?? t("ui.sel.search")} autoComplete="off"
                  role="combobox" aria-expanded="true" aria-controls={listId} aria-autocomplete="list" aria-activedescendant={rows[act] ? optId(act) : undefined}
                  onChange={(e) => { setQ(e.target.value); setAct(0); }} />
              </label>
            )}
            <div ref={listRef} className="ubs-list" id={listId} role="listbox" tabIndex={-1} aria-label={p["aria-label"]} aria-labelledby={p["aria-label"] ? undefined : p["aria-labelledby"]}
              aria-activedescendant={!searchable && rows[act] ? optId(act) : undefined}>
              {rows.map((o, i) => (
                <div key={o.value + ":" + i} id={optId(i)} role="option" aria-selected={o.value === value} aria-disabled={o.disabled || undefined}
                  className={`ubs-o ${i === act ? "act" : ""} ${o.disabled ? "dis" : ""}`}
                  onMouseMove={() => { if (!o.disabled && act !== i) setAct(i); }} onClick={() => choose(o)}>
                  <span className="ubs-t"><b><Hi text={o.label} term={term} /></b>{o.hint && <small><Hi text={o.hint} term={term} /></small>}</span>{CHECK}
                </div>
              ))}
              {!rows.length && <div className="ubs-none">{t("ui.sel.none", { q: q.trim() })}</div>}
            </div>
          </div>
        </>,
        document.body,
      )}
    </>
  );
}
