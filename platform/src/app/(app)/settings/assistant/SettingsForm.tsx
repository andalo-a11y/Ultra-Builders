"use client";
import { useState, useTransition } from "react";
import { saveSettings } from "../../inbox/actions";
import { useToast } from "@/components/Toast";
import { useT } from "@/components/I18n";

export default function SettingsForm(p: { cap: number; chatDays: number; instructions: string }) {
  const [cap, setCap] = useState(String(p.cap));
  const [days, setDays] = useState(String(p.chatDays));
  const [ins, setIns] = useState(p.instructions);
  const [pending, start] = useTransition();
  const { show } = useToast();
  const t = useT();
  return (
    <form className="stack" style={{ gap: 12 }} onSubmit={(e) => { e.preventDefault(); start(async () => {
      const r = await saveSettings(Number(cap), Math.round(Number(days)), ins);
      show(r.ok ? t("off.saved") : r.error);
    }); }}>
      <label>{t("off.as.cap")}<input className="input" type="number" min={0} max={10000} step={1} value={cap} onChange={(e) => setCap(e.target.value)} /></label>
      <label>{t("off.as.days")}<input className="input" type="number" min={1} max={365} value={days} onChange={(e) => setDays(e.target.value)} /></label>
      <label>{t("off.as.ins")}
        <textarea className="input" rows={8} maxLength={8000} value={ins} onChange={(e) => setIns(e.target.value)}
          placeholder={t("off.as.insPh")} /></label>
      <div><button className="btn primary" disabled={pending}>{t("off.save")}</button></div>
    </form>
  );
}
