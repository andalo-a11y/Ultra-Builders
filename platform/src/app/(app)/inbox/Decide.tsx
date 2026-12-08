"use client";
import { useState, useTransition } from "react";
import { decide } from "./actions";
import { useToast } from "@/components/Toast";
import { useT } from "@/components/I18n";

export default function Decide({ id }: { id: string }) {
  const [note, setNote] = useState("");
  const [pending, start] = useTransition();
  const { show: toast } = useToast();
  const t = useT();
  const go = (approve: boolean) => start(async () => {
    const r = await decide(id, approve, note);
    if (!r.ok) toast(r.error);
    else toast(t(r.status === "applied" ? "off.in.tApplied" : r.status === "rejected" ? "off.in.tRejected" : r.status === "stale" ? "off.in.tStale" : "off.in.tFailed"));
  });
  return (
    <div className="row" style={{ gap: 8, marginTop: 8, flexWrap: "wrap" }}>
      <input className="input" style={{ flex: 1, minWidth: 180 }} placeholder={t("off.in.notePh")} value={note} maxLength={2000} onChange={(e) => setNote(e.target.value)} />
      <button className="btn primary" disabled={pending} onClick={() => go(true)}>{t("off.in.approve")}</button>
      <button className="btn" disabled={pending} onClick={() => go(false)}>{t("off.in.reject")}</button>
    </div>
  );
}
