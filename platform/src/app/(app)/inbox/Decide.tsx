"use client";
import { useState, useTransition } from "react";
import { decide } from "./actions";
import { useToast } from "@/components/Toast";

export default function Decide({ id }: { id: string }) {
  const [note, setNote] = useState("");
  const [pending, start] = useTransition();
  const { show: toast } = useToast();
  const go = (approve: boolean) => start(async () => {
    const r = await decide(id, approve, note);
    if (!r.ok) toast(r.error);
    else toast(r.status === "applied" ? "Applied." : r.status === "rejected" ? "Rejected." : r.status === "stale" ? "The record changed since; marked stale." : "Couldn’t apply; marked failed.");
  });
  return (
    <div className="row" style={{ gap: 8, marginTop: 8, flexWrap: "wrap" }}>
      <input className="input" style={{ flex: 1, minWidth: 180 }} placeholder="Note (optional)" value={note} maxLength={2000} onChange={(e) => setNote(e.target.value)} />
      <button className="btn primary" disabled={pending} onClick={() => go(true)}>Approve</button>
      <button className="btn" disabled={pending} onClick={() => go(false)}>Reject</button>
    </div>
  );
}
