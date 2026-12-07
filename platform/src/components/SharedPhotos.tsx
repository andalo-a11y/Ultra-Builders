"use client";
// Photos in a shared Hub section (0019): a grid of thumbnails and a simple viewer. Files open through /_blob/<id>?p=<project>,
// where the database decides whether this person may see them.
import { useEffect, useState } from "react";

export type SharedFile = { id: string; name?: string; type?: string };
export const blobUrl = (id: string, projectId: string) => `/_blob/${id}?p=${encodeURIComponent(projectId)}`;
// CAD drawings are image/vnd.dwg / image/vnd.dxf: files to download, not pictures
const isImage = (f: SharedFile) => !f.type || /^image\/(jpeg|png|webp|gif)$/.test(f.type);

export default function SharedPhotos({ files, projectId, label }: { files: SharedFile[]; projectId: string; label: string }) {
  const imgs = files.filter(isImage), docs = files.filter((f) => !isImage(f));
  const [open, setOpen] = useState<number | null>(null);
  useEffect(() => {
    if (open === null) return;
    const k = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(null);
      if (e.key === "ArrowRight") setOpen((i) => (i === null ? i : (i + 1) % imgs.length));
      if (e.key === "ArrowLeft") setOpen((i) => (i === null ? i : (i - 1 + imgs.length) % imgs.length));
    };
    addEventListener("keydown", k); return () => removeEventListener("keydown", k);
  }, [open, imgs.length]);
  return (
    <>
      {imgs.length > 0 && <div className="shared-photos">{imgs.map((f, i) => (
        <button key={f.id} type="button" className="shared-photo" onClick={() => setOpen(i)} aria-label={`Open photo ${i + 1} of ${imgs.length}`}>
          <img src={blobUrl(f.id, projectId)} alt={f.name || label} loading="lazy" decoding="async" />
        </button>))}</div>}
      {docs.length > 0 && <div className="row wrap" style={{ gap: 8 }}>{docs.map((f) => (
        <a key={f.id} className="btn sm" href={blobUrl(f.id, projectId)} target="_blank" rel="noopener">{f.name || "Open file"} ↗</a>))}</div>}
      {open !== null && imgs[open] && (
        <div className="shared-lb" role="dialog" aria-modal="true" aria-label={label} onClick={() => setOpen(null)}>
          <img src={blobUrl(imgs[open].id, projectId)} alt={imgs[open].name || label} onClick={(e) => e.stopPropagation()} />
          <div className="row" style={{ gap: 8 }} onClick={(e) => e.stopPropagation()}>
            {imgs.length > 1 && <button type="button" className="btn sm" onClick={() => setOpen((open - 1 + imgs.length) % imgs.length)} aria-label="Previous photo">‹</button>}
            <span className="faint">{open + 1} of {imgs.length}</span>
            {imgs.length > 1 && <button type="button" className="btn sm" onClick={() => setOpen((open + 1) % imgs.length)} aria-label="Next photo">›</button>}
            <a className="btn sm" href={blobUrl(imgs[open].id, projectId)} target="_blank" rel="noopener">Full size ↗</a>
            <button type="button" className="btn sm" onClick={() => setOpen(null)}>Close</button>
          </div>
        </div>)}
    </>
  );
}
