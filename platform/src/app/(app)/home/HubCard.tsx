"use client";
import { useEffect, useRef, useState } from "react";
import { useT } from "@/components/I18n";

// Opens the Project Hub on a given project (the Hub remembers its last project in this browser).
export function openInHub(projectId: string, tab?: string) {
  try { localStorage.setItem("ubp-project", projectId); } catch { /* private mode: Hub opens its default project */ }
  window.location.href = "/hub" + (tab ? `#${tab}` : "");
}

export function HubLink({ projectId, tab, className, children }: { projectId?: string; tab?: string; className?: string; children: React.ReactNode }) {
  return (
    <a href={"/hub" + (tab ? `#${tab}` : "")} className={className}
      onClick={(e) => { if (projectId) { e.preventDefault(); openInHub(projectId, tab); } }}>{children}</a>
  );
}

export function HubCard({ id, name, town, cover, dropbox, open }: { id: string; name: string; town: string; cover: string | null; dropbox: string | null; open: number }) {
  const [menu, setMenu] = useState(false);
  const t = useT();
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!menu) return;
    const away = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setMenu(false); };
    document.addEventListener("mousedown", away);
    return () => document.removeEventListener("mousedown", away);
  }, [menu]);
  return (
    <div ref={box} style={{ position: "relative" }}>
      <a href="/hub" className="h-card" onClick={(e) => { e.preventDefault(); openInHub(id); }}>
        <div className="h-ph" style={cover ? { backgroundImage: `url(${cover})` } : undefined}>{cover ? null : t("home.noPhoto")}</div>
        <div className="h-bd">
          <b title={name}>{name}</b>
          <div className="h-town">{town}</div>
          {open ? <span className="h-pill p-amber">{t("home.punchOpen", { n: open })}</span> : <span className="h-pill p-green">{t("home.noOpenPunch")}</span>}
        </div>
      </a>
      <button type="button" className="h-kb" aria-label={t("home.moreFor", { name })} aria-expanded={menu} onClick={() => setMenu((m) => !m)}>⋯</button>
      {menu && (
        <div className="h-menu" role="menu">
          <button type="button" role="menuitem" onClick={() => openInHub(id)}>{t("home.m.open")}</button>
          <button type="button" role="menuitem" onClick={() => openInHub(id, "punch")}>{t("home.m.punch")}</button>
          <button type="button" role="menuitem" onClick={() => openInHub(id, "photos")}>{t("home.m.photos")}</button>
          <a role="menuitem" href={`/projects/hub/${encodeURIComponent(id)}`}>{t("home.m.items")}</a>
          {dropbox && <a role="menuitem" href={dropbox} target="_blank" rel="noopener noreferrer">{t("home.m.dropbox")}</a>}
        </div>
      )}
    </div>
  );
}
