"use client";
// Text someone else typed, shown in the reader's language (plan docs/plans/translation.md; 0033):
// the translation, then a grey line "Translated from Spanish · Show original · Fix translation", and any words the
// translator wasn't sure of. The original is what is stored; this is for reading only. Own text, text already in the
// reader's language, and any failure show the original unchanged.
import { createElement, useEffect, useRef, useState } from "react";
import { useLang, useT } from "@/components/I18n";
import { addTerm, fixTranslation, onTxChange, translateText, txState, type Tx } from "@/lib/translate-client";
import { useToast } from "@/components/Toast";

type Props = { path: string; field: string; text: string; mine?: boolean; as?: "p" | "div" | "span"; className?: string };

export default function Translated({ path, field, text, mine = false, as = "div", className }: Props) {
  const lang = useLang();
  const t = useT();
  const [tx, setTx] = useState<Tx>(null);
  const [orig, setOrig] = useState(false);
  const [fixing, setFixing] = useState(false);
  const [tick, setTick] = useState(0);
  useEffect(() => onTxChange(() => setTick((n) => n + 1)), []);
  useEffect(() => {
    let live = true;
    translateText(path, field, text, lang, mine).then((r) => { if (live) setTx(r); });
    return () => { live = false; };
  }, [path, field, text, lang, mine, tick]);

  const shown = tx && !orig ? tx.text : text;
  return (
    <>
      {createElement(as, { className, lang: tx && !orig ? lang : undefined, "data-tx": tx ? (orig ? "original" : "translated") : undefined }, shown)}
      {tx && (
        <span className="tx-line">
          <span>{t(tx.from === "es" ? "hub.tr.fromEs" : "hub.tr.fromEn")}</span>
          <span aria-hidden="true"> · </span>
          <button type="button" className="tx-link" onClick={() => setOrig(!orig)}>{orig ? t("hub.tr.showTr") : t("hub.tr.showOrig")}</button>
          <span aria-hidden="true"> · </span>
          <button type="button" className="tx-link" onClick={() => setFixing(true)}>{t("hub.tr.fix")}</button>
        </span>
      )}
      {tx && !orig && tx.unsure.length > 0 && (
        <span className="tx-unsure" role="note">
          {tx.unsure.map((u, i) => <span key={i}>⚠ {t("hub.tr.unsure", { phrase: u.phrase, options: u.options.map((o) => `“${o}”`).join(t("hub.tr.or")) })}</span>)}
        </span>
      )}
      {fixing && tx && <FixDialog original={text} current={tx.text} onClose={() => setFixing(false)}
        onSave={async (fixed, term) => {
          const ok = await fixTranslation(path, field, lang, fixed, text);
          if (!ok) return t("hub.tr.failed");
          if (term) { const r = await addTerm(term.term, term.meaning); if (r !== "ok") return r === "not_allowed" ? t("hub.tr.termRefused") : t("hub.tr.failed"); }
          setFixing(false);
          return term ? "saved-term" : "saved";
        }} />}
    </>
  );
}

function FixDialog({ original, current, onClose, onSave }: { original: string; current: string; onClose: () => void;
  onSave: (text: string, term: { term: string; meaning: string } | null) => Promise<string> }) {
  const t = useT();
  const toast = useToast();
  const [text, setText] = useState(current);
  const [withTerm, setWithTerm] = useState(false);
  const [term, setTerm] = useState("");
  const [meaning, setMeaning] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const box = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { box.current?.focus(); const k = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); }; addEventListener("keydown", k); return () => removeEventListener("keydown", k); }, [onClose]);
  const office = txState.office;
  const ok = text.trim().length > 0 && (!withTerm || (term.trim() && meaning.trim()));
  return (
    <div className="tx-fix-wrap" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <form className="tx-fix" role="dialog" aria-modal="true" aria-labelledby="tx-fix-h" onSubmit={async (e) => {
        e.preventDefault(); if (!ok || busy) return; setBusy(true); setErr("");
        const r = await onSave(text.trim(), withTerm ? { term: term.trim(), meaning: meaning.trim() } : null);
        setBusy(false);
        if (r === "saved" || r === "saved-term") toast.show(t(r === "saved" ? "hub.tr.saved" : "hub.tr.termSaved")); else setErr(r);
      }}>
        <h2 id="tx-fix-h">{t("hub.tr.fix")}</h2>
        <div className="tx-fix-orig"><small>{t("hub.tr.original")}</small><p>{original}</p></div>
        <label>{t("hub.tr.meaning")}
          <textarea ref={box} className="input" rows={3} maxLength={4000} value={text} onChange={(e) => setText(e.target.value)} /></label>
        <p className="faint">{t("hub.tr.fixHelp")}</p>
        {office && (
          <>
            <label className="ck"><input type="checkbox" checked={withTerm} onChange={(e) => setWithTerm(e.target.checked)} /><span>{t("hub.tr.termAdd")}</span></label>
            {withTerm && (
              <div className="tx-fix-term">
                <label>{t("hub.tr.term")}<input className="input" maxLength={80} value={term} placeholder={t("hub.tr.termPh")} onChange={(e) => setTerm(e.target.value)} /></label>
                <label>{t("hub.tr.termMeaning")}<input className="input" maxLength={200} value={meaning} placeholder={t("hub.tr.termMeaningPh")} onChange={(e) => setMeaning(e.target.value)} /></label>
                <p className="faint">{t("hub.tr.termHelp")}</p>
              </div>
            )}
          </>
        )}
        {err && <p className="tx-fix-err" role="alert">{err}</p>}
        <div className="tx-fix-btns">
          <button type="button" className="btn" onClick={onClose}>{t("hub.tr.cancel")}</button>
          <button className="btn primary" disabled={!ok || busy}>{t("hub.tr.save")}</button>
        </div>
      </form>
    </div>
  );
}
