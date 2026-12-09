"use client";
// Translation settings (0033, plan docs/plans/translation.md): the company switch and the company word list.
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { addWord, removeWord, setTranslation } from "./actions";
import { useToast } from "@/components/Toast";
import { useT } from "@/components/I18n";

type Term = { id: string; term: string; meaning: string };

export default function TranslationForm({ on, terms }: { on: boolean; terms: Term[] }) {
  const t = useT();
  const { show } = useToast();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [term, setTerm] = useState("");
  const [meaning, setMeaning] = useState("");
  const done = (ok: boolean) => { show(ok ? t("off.saved") : t("hub.tr.failed")); if (ok) router.refresh(); return ok; };
  return (
    <section className="stack" style={{ gap: 12, marginTop: 28 }} aria-labelledby="tr-set-h">
      <h2 id="tr-set-h">{t("tr.set.title")}</h2>
      <label className="row" style={{ gap: 10, alignItems: "flex-start" }}>
        <input type="checkbox" className="ub-switch" checked={on} disabled={pending} data-tr-company
          onChange={(e) => { const v = e.target.checked; start(async () => { done((await setTranslation(v)).ok); }); }} />
        <span><b>{t("tr.set.company")}</b><br /><span className="muted" style={{ fontSize: 13.5 }}>{t("tr.set.companyHelp")}</span></span>
      </label>
      <h3 style={{ margin: "8px 0 0" }}>{t("tr.set.words")}</h3>
      <p className="muted" style={{ margin: 0 }}>{t("tr.set.wordsHelp")}</p>
      {terms.length === 0 ? <p className="faint" style={{ margin: 0 }}>{t("tr.set.noWords")}</p> : (
        <ul className="tr-words">
          {terms.map((w) => (
            <li key={w.id}><span><b>{w.term}</b> = {w.meaning}</span>
              <button type="button" className="btn sm ghost" disabled={pending} onClick={() => start(async () => { done((await removeWord(w.id)).ok); })}>{t("tr.set.remove")}</button></li>
          ))}
        </ul>
      )}
      <form className="tr-add" onSubmit={(e) => { e.preventDefault(); if (!term.trim() || !meaning.trim()) return;
        start(async () => { if (done((await addWord(term, meaning)).ok)) { setTerm(""); setMeaning(""); } }); }}>
        <label>{t("hub.tr.term")}<input className="input" maxLength={80} value={term} placeholder={t("hub.tr.termPh")} onChange={(e) => setTerm(e.target.value)} /></label>
        <label>{t("hub.tr.termMeaning")}<input className="input" maxLength={200} value={meaning} placeholder={t("hub.tr.termMeaningPh")} onChange={(e) => setMeaning(e.target.value)} /></label>
        <div><button className="btn" disabled={pending || !term.trim() || !meaning.trim()}>{t("tr.set.add")}</button></div>
      </form>
    </section>
  );
}
