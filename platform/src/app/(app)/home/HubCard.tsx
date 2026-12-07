"use client";
import { useEffect, useRef, useState } from "react";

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
        <div className="h-ph" style={cover ? { backgroundImage: `url(${cover})` } : undefined}>{cover ? null : "No photo yet"}</div>
        <div className="h-bd">
          <b title={name}>{name}</b>
          <div className="h-town">{town}</div>
          {open ? <span className="h-pill p-amber">{open} punch open</span> : <span className="h-pill p-green">No open punch</span>}
        </div>
      </a>
      <button type="button" className="h-kb" aria-label={`More for ${name}`} aria-expanded={menu} onClick={() => setMenu((m) => !m)}>⋯</button>
      {menu && (
        <div className="h-menu" role="menu">
          <button type="button" role="menuitem" onClick={() => openInHub(id)}>Open in Project Hub</button>
          <button type="button" role="menuitem" onClick={() => openInHub(id, "punch")}>Punch list</button>
          <button type="button" role="menuitem" onClick={() => openInHub(id, "photos")}>Photos</button>
          <a role="menuitem" href={`/projects/hub/${encodeURIComponent(id)}`}>Items &amp; client sharing</a>
          {dropbox && <a role="menuitem" href={dropbox} target="_blank" rel="noopener noreferrer">Photos in Dropbox ↗</a>}
        </div>
      )}
    </div>
  );
}
