"use client";
import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { deleteProject } from "@/app/actions";

// "Delete project…" with a confirmation that asks for the project's exact name.
export function DeleteProjectDialog({ id, name, onClose }: { id: string; name: string; onClose: () => void }) {
  const router = useRouter();
  const [typed, setTyped] = useState("");
  const [err, setErr] = useState("");
  const [pending, start] = useTransition();
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    input.current?.focus();
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onClose]);
  const match = typed.trim() === name.trim();
  const go = () => start(async () => {
    setErr("");
    const r = await deleteProject(id, typed);
    if (!r.ok) { setErr(r.error); return; }
    onClose();
    router.push("/projects");
    router.refresh();
  });
  return (
    <div className="h-dialog-wrap" onClick={(e) => { if (e.target === e.currentTarget && !pending) onClose(); }}>
      <div className="h-dialog" role="dialog" aria-modal="true" aria-labelledby="del-h">
        <h3 id="del-h">Delete “{name}”?</h3>
        <p>This removes the project and everything in it (items, comments, photos and files) for everyone. It can’t be undone.</p>
        <label className="field">Type the project name to confirm
          <input ref={input} className="input" value={typed} onChange={(e) => setTyped(e.target.value)} placeholder={name}
            onKeyDown={(e) => { if (e.key === "Enter" && match && !pending) go(); }} />
        </label>
        {err && <div className="notice bad" style={{ marginTop: 10 }}>{err}</div>}
        <div className="acts">
          <button type="button" className="btn" onClick={onClose} disabled={pending}>Cancel</button>
          <button type="button" className="btn danger solid" onClick={go} disabled={!match || pending}>{pending ? "Deleting…" : "Delete project"}</button>
        </div>
      </div>
    </div>
  );
}

// The ⋯ button on a project card: open, or (owners/admins) delete.
export function ProjectCardMenu({ id, name, canDelete }: { id: string; name: string; canDelete: boolean }) {
  const [open, setOpen] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", away);
    return () => document.removeEventListener("mousedown", away);
  }, [open]);
  return (
    <div ref={box}>
      <button type="button" className="h-kb" aria-label={`More for ${name}`} aria-expanded={open}
        onClick={(e) => { e.preventDefault(); e.stopPropagation(); setOpen((o) => !o); }}>⋯</button>
      {open && (
        <div className="h-menu" role="menu" onClick={(e) => e.stopPropagation()}>
          <a href={`/projects/${id}`} role="menuitem">Open project</a>
          {canDelete && <><hr /><button type="button" role="menuitem" className="del" onClick={(e) => { e.preventDefault(); setOpen(false); setConfirm(true); }}>Delete project…</button></>}
        </div>
      )}
      {confirm && <DeleteProjectDialog id={id} name={name} onClose={() => setConfirm(false)} />}
    </div>
  );
}

// A plain "Delete project…" button (project page header).
export function DeleteProjectButton({ id, name }: { id: string; name: string }) {
  const [confirm, setConfirm] = useState(false);
  return (
    <>
      <button type="button" className="btn sm danger" onClick={() => setConfirm(true)}>Delete project…</button>
      {confirm && <DeleteProjectDialog id={id} name={name} onClose={() => setConfirm(false)} />}
    </>
  );
}
