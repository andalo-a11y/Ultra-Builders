"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useT } from "@/components/I18n";
import type { Key } from "@/lib/i18n";

// ⌘K / Ctrl+K (or the search button): jump to any page, any Project Hub project or tab,
// or any website project, by typing a few letters.
type Entry = { key: string; label: string; hint: string; go: () => void };
const HUB_TABS: [string, Key][] = [["overview", "qs.tabOverview"], ["calendar", "qs.tabCalendar"], ["punch", "qs.tabPunch"], ["photos", "qs.tabPhotos"], ["documents", "qs.tabDocuments"], ["invoices", "qs.tabInvoices"], ["schedule", "qs.tabSchedule"]];

function openHub(projectId?: string, tab?: string) {
  if (projectId) { try { localStorage.setItem("ubp-project", projectId); } catch { /* ignore */ } }
  window.location.href = "/hub" + (tab && tab !== "overview" ? `#${tab}` : "");
}

export default function QuickSearch({ pages, siteProjects, hasHub }: { pages: { href: string; label: string; plain?: boolean }[]; siteProjects: { id: string; name: string }[]; hasHub: boolean }) {
  const router = useRouter();
  const tr = useT();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [sel, setSel] = useState(0);
  const [hubProjects, setHubProjects] = useState<{ id: string; name: string }[] | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);

  const show = useCallback(() => { setOpen(true); setQ(""); setSel(0); }, []);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setOpen((o) => !o); setQ(""); setSel(0); }
      else if (e.key === "/" && !open && !(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || (e.target as HTMLElement)?.isContentEditable)) { e.preventDefault(); show(); }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [open, show]);
  useEffect(() => {
    if (!open) return;
    input.current?.focus();
    if (hasHub && hubProjects === null) {
      fetch("/api/hub/read?parent=projects", { credentials: "same-origin" })
        .then((r) => (r.ok ? r.json() : []))
        .then((rows: { id: string; data: { name?: string } }[]) => setHubProjects(rows.filter((r) => r.data?.name).map((r) => ({ id: r.id, name: r.data.name! })).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))))
        .catch(() => setHubProjects([]));
    }
  }, [open, hasHub, hubProjects]);

  const entries = useMemo<Entry[]>(() => {
    const out: Entry[] = [];
    for (const p of pages) out.push({ key: "p" + p.href, label: p.label, hint: tr("qs.page"), go: () => (p.plain ? (window.location.href = p.href) : router.push(p.href)) });
    out.push({ key: "me", label: tr("nav.mySettings"), hint: tr("qs.page"), go: () => router.push("/settings/me") });
    for (const h of hubProjects ?? []) {
      out.push({ key: "h" + h.id, label: h.name, hint: tr("qs.hub"), go: () => openHub(h.id) });
      for (const [t, tl] of HUB_TABS.slice(1)) out.push({ key: `h${h.id}${t}`, label: `${h.name} › ${tr(tl)}`, hint: tr("qs.hub"), go: () => openHub(h.id, t) });
    }
    for (const s of siteProjects) out.push({ key: "s" + s.id, label: s.name, hint: tr("qs.siteProject"), go: () => router.push(`/projects/${s.id}`) });
    return out;
  }, [pages, hubProjects, siteProjects, router, tr]);

  const results = useMemo(() => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    const hit = entries.filter((e) => words.every((w) => e.label.toLowerCase().includes(w)));
    // with no search text, skip the per-tab rows so the list stays short
    return (words.length ? hit : hit.filter((e) => !e.label.includes(" › "))).slice(0, 40);
  }, [q, entries]);

  useEffect(() => { list.current?.querySelector(`[data-i="${sel}"]`)?.scrollIntoView({ block: "nearest" }); }, [sel]);

  const choose = (e?: Entry) => { if (!e) return; setOpen(false); e.go(); };

  return (
    <>
      <button type="button" className="gsearch" onClick={show} aria-label={tr("qs.open")} title={`${tr("qs.title")}  ⌘K`}>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></svg>
      </button>
      {open && (
        <div className="qs-wrap" onMouseDown={(e) => { if (e.target === e.currentTarget) setOpen(false); }}>
          <div className="qs" role="dialog" aria-modal="true" aria-label={tr("qs.title")}>
            <input ref={input} className="qs-in" placeholder={tr("qs.placeholder")} value={q}
              onChange={(e) => { setQ(e.target.value); setSel(0); }}
              onKeyDown={(e) => {
                if (e.key === "Escape") setOpen(false);
                else if (e.key === "ArrowDown") { e.preventDefault(); setSel((s) => Math.min(s + 1, results.length - 1)); }
                else if (e.key === "ArrowUp") { e.preventDefault(); setSel((s) => Math.max(s - 1, 0)); }
                else if (e.key === "Enter") { e.preventDefault(); choose(results[sel]); }
              }}
              role="combobox" aria-expanded="true" aria-controls="qs-list" aria-activedescendant={results[sel] ? `qs-${sel}` : undefined} />
            <div className="qs-list" id="qs-list" role="listbox" ref={list}>
              {results.map((r, i) => (
                <button type="button" key={r.key} id={`qs-${i}`} data-i={i} role="option" aria-selected={i === sel}
                  className={`qs-row${i === sel ? " on" : ""}`} onMouseMove={() => setSel(i)} onClick={() => choose(r)}>
                  <span className="grow">{r.label}</span><span className="qs-hint">{r.hint}</span>
                </button>
              ))}
              {!results.length && <div className="qs-empty">{hasHub && hubProjects === null ? tr("qs.loading") : tr("qs.none")}</div>}
            </div>
            <div className="qs-foot"><span>{tr("qs.move")}</span><span>{tr("qs.enter")}</span><span>{tr("qs.esc")}</span></div>
          </div>
        </div>
      )}
    </>
  );
}
