"use client";
import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useToast } from "@/components/Toast";
import { useLang, useT } from "@/components/I18n";
import { saveReminders } from "../actions";

// 0 = Sunday … 6 = Saturday; shown Monday first
const ORDER = [1, 2, 3, 4, 5, 6, 0];

export default function ReminderForm({ on: on0, at: at0, days: days0 }: { on: boolean; at: string; days: number[] }) {
  const t = useT();
  const lang = useLang();
  const router = useRouter();
  const toast = useToast();
  const [pending, start] = useTransition();
  const [on, setOn] = useState(on0);
  const [at, setAt] = useState(at0);
  const [days, setDays] = useState<number[]>(days0);
  const dayName = (d: number) => new Date(Date.UTC(2026, 10, 1 + d)).toLocaleDateString(lang === "es" ? "es-US" : "en-US", { timeZone: "UTC", weekday: "short" }); // 2026-11-01 is a Sunday
  const toggle = (d: number) => setDays((x) => (x.includes(d) ? x.filter((y) => y !== d) : [...x, d]));
  const save = () => start(async () => {
    const r = await saveReminders(on, at, days);
    if (!r.ok) { toast.show(r.error); return; }
    toast.show(t("trs.saved")); router.refresh();
  });
  return (
    <div className="h-panel" style={{ maxWidth: 640 }}>
      <div className="row" style={{ alignItems: "baseline" }}><h1>{t("trs.title")}</h1><span className="spacer" /><Link className="btn sm" href="/time">{t("trs.back")}</Link></div>
      <p className="muted">{t("trs.intro")}</p>
      <label className="row" style={{ gap: 10, alignItems: "center", margin: "14px 0" }}>
        <input type="checkbox" className="ub-switch" checked={on} onChange={(e) => setOn(e.target.checked)} />
        <span>{t("trs.on")}</span>
      </label>
      <fieldset disabled={!on} style={{ border: 0, padding: 0, margin: 0, opacity: on ? 1 : 0.55 }}>
        <label style={{ display: "block", marginBottom: 12 }}>
          <div style={{ fontWeight: 600, marginBottom: 4 }}>{t("trs.time")}</div>
          <input className="input" type="time" min="04:00" max="12:00" step={300} value={at} onChange={(e) => setAt(e.target.value)} style={{ maxWidth: 160 }} />
          <div className="muted" style={{ fontSize: 13, marginTop: 4 }}>{t("trs.timeHint")}</div>
        </label>
        <div style={{ fontWeight: 600, marginBottom: 6 }}>{t("trs.days")}</div>
        <div className="row" style={{ gap: 6, flexWrap: "wrap" }} role="group" aria-label={t("trs.days")}>
          {ORDER.map((d) => (
            <button key={d} type="button" className={`chip-choice${days.includes(d) ? " on" : ""}`} aria-pressed={days.includes(d)} onClick={() => toggle(d)}>{dayName(d)}</button>
          ))}
        </div>
      </fieldset>
      <p className="muted" style={{ fontSize: 13, marginTop: 14 }}>{t("trs.who")}</p>
      <button className="btn primary" disabled={pending} onClick={save}>{t("trs.save")}</button>
    </div>
  );
}
