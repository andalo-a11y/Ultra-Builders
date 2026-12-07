"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { linkHubProject, unlinkHubProject } from "@/app/actions";
import { useToast } from "@/components/Toast";

type Hub = { id: string; name: string; address: string; taken: boolean };

export default function MatchRow({ id, name, sub, linked, guess, hub }: { id: string; name: string; sub: string; linked: string | null; guess: string | null; hub: Hub[] }) {
  const router = useRouter(); const toast = useToast();
  const [pick, setPick] = useState(guess ?? "");
  const [busy, setBusy] = useState(false);
  const run = async (f: () => Promise<{ ok: boolean; error?: string }>, done: string) => {
    setBusy(true); const r = await f(); setBusy(false);
    if (!r.ok) return toast.show(r.error ?? "Couldn’t save that.");
    toast.show(done); router.refresh();
  };
  return (
    <div className="card pad row wrap" style={{ gap: 12, alignItems: "center" }}>
      <div style={{ flex: "1 1 220px", minWidth: 0 }}>
        <b>{name}</b>
        <div className="faint">{linked ? <>Matched to <b>{linked}</b></> : sub || "No client or address"}</div>
      </div>
      {linked
        ? <button type="button" className="btn sm ghost" disabled={busy} onClick={() => run(() => unlinkHubProject(id), "Match undone")}>Undo match</button>
        : <>
            <label className="sr-only" htmlFor={`m-${id}`}>Hub project for {name}</label>
            <select id={`m-${id}`} className="input" style={{ flex: "1 1 220px", maxWidth: 340 }} value={pick} disabled={busy} onChange={(e) => setPick(e.target.value)}>
              <option value="">Choose a Hub project…</option>
              {hub.map((h) => <option key={h.id} value={h.id} disabled={h.taken}>{h.name}{h.taken ? " (already matched)" : ""}</option>)}
            </select>
            {guess && pick === guess && <span className="chip">Our guess</span>}
            <button type="button" className="btn sm primary" disabled={busy || !pick} onClick={() => run(() => linkHubProject(id, pick), "Matched")}>Match</button>
          </>}
    </div>
  );
}
