"use client";
import { useState, useTransition } from "react";
import { saveSettings } from "../../inbox/actions";
import { useToast } from "@/components/Toast";

export default function SettingsForm(p: { cap: number; chatDays: number; instructions: string }) {
  const [cap, setCap] = useState(String(p.cap));
  const [days, setDays] = useState(String(p.chatDays));
  const [ins, setIns] = useState(p.instructions);
  const [pending, start] = useTransition();
  const { show } = useToast();
  return (
    <form className="stack" style={{ gap: 12 }} onSubmit={(e) => { e.preventDefault(); start(async () => {
      const r = await saveSettings(Number(cap), Math.round(Number(days)), ins);
      show(r.ok ? "Saved." : r.error);
    }); }}>
      <label>Monthly spending cap (USD)<input className="input" type="number" min={0} max={10000} step={1} value={cap} onChange={(e) => setCap(e.target.value)} /></label>
      <label>Erase chats after (days without use)<input className="input" type="number" min={1} max={365} value={days} onChange={(e) => setDays(e.target.value)} /></label>
      <label>Standing instructions (the assistant follows these in every chat)
        <textarea className="input" rows={8} maxLength={8000} value={ins} onChange={(e) => setIns(e.target.value)}
          placeholder="e.g. EAS Framing is on our payroll: it is our crew, never a sub or a bill." /></label>
      <div><button className="btn primary" disabled={pending}>Save</button></div>
    </form>
  );
}
