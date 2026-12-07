"use client";
// A client or sub adds photos and files (0020): on a shared punch item or RFI, on Site Photos, or "to the office".
// Photos are redrawn on the device first (GPS and camera data never leave it, src/lib/upload.ts). Each file goes
// straight to storage with a one-time link from /api/guest/upload; the database checks who, where, type and size.
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { prepareAny } from "@/lib/upload";
import { ACCEPT_ALL } from "@/lib/file-types";

type Job = { name: string; p: number; err?: string };

function put(url: string, blob: Blob, type: string, onP: (p: number) => void) {
  return new Promise<void>((res, rej) => {
    const x = new XMLHttpRequest();
    x.open("PUT", url); x.setRequestHeader("content-type", type); x.setRequestHeader("x-upsert", "false");
    x.upload.onprogress = (e) => { if (e.lengthComputable) onP(e.loaded / e.total); };
    x.onload = () => (x.status >= 200 && x.status < 300 ? res() : rej(new Error("The upload failed. Please try again.")));
    x.onerror = () => rej(new Error("The upload was cut off. Check your connection and try again."));
    x.send(blob);
  });
}

export default function GuestUpload({ projectId, page, item = null, label = "Add photos or files", photosOnly = false, withNote = false, compact = false }:
  { projectId: string; page: "hub-punch" | "hub-rfis" | "hub-photos" | "office"; item?: string | null; label?: string; photosOnly?: boolean; withNote?: boolean; compact?: boolean }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [picked, setPicked] = useState<File[]>([]);
  const [note, setNote] = useState("");
  const [done, setDone] = useState("");
  const busy = jobs.some((j) => j.p < 1 && !j.err);

  async function send(files: File[]) {
    setDone("");
    const list: Job[] = files.map((f) => ({ name: f.name, p: 0 }));
    setJobs(list);
    const upd = (i: number, j: Partial<Job>) => setJobs((cur) => cur.map((x, k) => (k === i ? { ...x, ...j } : x)));
    let ok = 0;
    for (let i = 0; i < files.length; i++) {
      try {
        const prep = await prepareAny(files[i]);
        if (!prep.ok) throw new Error(prep.error);
        if (photosOnly && !prep.type.startsWith("image/")) throw new Error(`${files[i].name}: only photos can go in Site Photos.`);
        const call = async (body: object) => {
          const r = await fetch("/api/guest/upload", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ project: projectId, page, item, ...body }) });
          const j = await r.json().catch(() => ({}));
          if (!r.ok) throw new Error(j.error || "Couldn’t add that file.");
          return j;
        };
        const s = await call({ name: prep.name, type: prep.type, size: prep.blob.size });
        await put(s.url, prep.blob, prep.type, (p) => upd(i, { p: Math.min(p, 0.99) }));
        await call({ done: s.id, note: withNote ? note : undefined });
        upd(i, { p: 1 }); ok++;
      } catch (e) {
        upd(i, { err: (e as Error).message });
      }
    }
    if (ok) {
      setDone(ok === 1 ? "Sent. The office can see it now." : `${ok} files sent. The office can see them now.`);
      setPicked([]); setNote("");
      router.refresh();
    }
  }

  const accept = photosOnly ? "image/*" : ACCEPT_ALL;
  return (
    <div className={`guest-up${compact ? " compact" : ""}`}>
      <input ref={input} type="file" multiple hidden accept={accept}
        onChange={(e) => { const f = Array.from(e.target.files ?? []); e.target.value = ""; if (!f.length) return; if (withNote) setPicked(f); else send(f); }} />
      {withNote ? (
        <div className="stack" style={{ gap: 8 }}>
          <div className="row wrap" style={{ gap: 8 }}>
            <button type="button" className="btn" onClick={() => input.current?.click()} disabled={busy}>{picked.length ? "Choose different files" : label}</button>
            {picked.length > 0 && <span className="faint">{picked.length === 1 ? picked[0].name : `${picked.length} files chosen`}</span>}
          </div>
          <label className="stack" style={{ gap: 4 }}><span className="faint">What is it? (optional)</span>
            <textarea className="input" rows={2} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Invoice for December, or photos of the water damage in the basement" /></label>
          <button type="button" className="btn primary" style={{ alignSelf: "flex-start" }} disabled={!picked.length || busy} onClick={() => send(picked)}>Send to the office</button>
        </div>
      ) : (
        <button type="button" className={`btn${compact ? " sm" : ""}`} onClick={() => input.current?.click()} disabled={busy}>{busy ? "Uploading…" : label}</button>
      )}
      {jobs.length > 0 && (
        <ul className="guest-up-list" aria-live="polite">
          {jobs.map((j, i) => (
            <li key={i} className={j.err ? "err" : ""}>
              <span className="n">{j.name}</span>
              {j.err ? <span>{j.err}</span> : j.p >= 1 ? <span className="ok">Sent ✓</span> : <span className="meter" aria-label={`${Math.round(j.p * 100)}% uploaded`}><i style={{ width: `${Math.round(j.p * 100)}%` }} /></span>}
            </li>
          ))}
        </ul>
      )}
      {done && <p className="faint" role="status" style={{ margin: 0 }}>{done}</p>}
      <p className="faint" style={{ margin: 0, fontSize: 12 }}>{photosOnly ? "Photos only" : "Photos, PDFs, videos, Office or CAD files"}, up to 500 MB each. Only you and our office see what you send until we share it.</p>
    </div>
  );
}
