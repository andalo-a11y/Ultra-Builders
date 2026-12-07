"use client";
// Clients and subs ask a question (an RFI) when RFIs are shared with them. It goes to the office as "Submitted";
// the office numbers it and sends it to the architect or engineer.
import { useState } from "react";
import { useRouter } from "next/navigation";
import { submitGuestRfi } from "@/app/actions";
import { useToast } from "@/components/Toast";

export default function AskRfi({ projectId, company }: { projectId: string; company: string }) {
  const router = useRouter(); const toast = useToast();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [f, setF] = useState({ subject: "", question: "", reference: "" });
  if (!open) return <div className="row wrap" style={{ gap: 10 }}><p className="faint grow" style={{ margin: 0 }}>Something on the drawings unclear? Ask {company} here and it’s tracked until it’s answered.</p>
    <button type="button" className="btn primary" onClick={() => setOpen(true)}>Ask a question</button></div>;
  const send = async () => {
    if (!f.subject.trim() || !f.question.trim()) return toast.show("Add a short subject and your question.");
    setBusy(true); const r = await submitGuestRfi(projectId, f.subject, f.question, f.reference); setBusy(false);
    if (!r.ok) return toast.show(r.error);
    toast.show("Sent to the office"); setF({ subject: "", question: "", reference: "" }); setOpen(false); router.refresh();
  };
  return (
    <div className="card pad stack" style={{ gap: 10 }}>
      <b>Ask a question</b>
      <label className="field"><span>Subject</span><input className="input" maxLength={200} value={f.subject} onChange={(e) => setF({ ...f, subject: e.target.value })} placeholder="e.g. Tile direction in the main bath" /></label>
      <label className="field"><span>Your question</span><textarea className="input" rows={4} maxLength={4000} value={f.question} onChange={(e) => setF({ ...f, question: e.target.value })} /></label>
      <label className="field"><span>Drawing or spec reference (optional)</span><input className="input" maxLength={200} value={f.reference} onChange={(e) => setF({ ...f, reference: e.target.value })} placeholder="e.g. A5.2" /></label>
      <div className="row" style={{ gap: 8 }}><button type="button" className="btn primary" disabled={busy} onClick={send}>{busy ? "Sending…" : "Send to the office"}</button>
        <button type="button" className="btn ghost" disabled={busy} onClick={() => setOpen(false)}>Cancel</button></div>
    </div>
  );
}
