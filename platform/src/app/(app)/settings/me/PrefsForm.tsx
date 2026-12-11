"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import type { Prefs } from "@/lib/types";
import { savePrefs, saveProfile } from "@/app/actions";
import { useToast } from "@/components/Toast";
import MenuEditor from "./MenuEditor";
import { useT } from "@/components/I18n";

const HOME_SECTIONS = ["overdue", "mine", "waiting", "recent"] as const;

export default function PrefsForm({ name, email, prefs, menu }: { name: string; email: string; prefs: Prefs; menu: { href: string; label: string; locked: boolean }[] }) {
  const toast = useToast();
  const router = useRouter();
  const t = useT();
  const [p, setP] = useState<Prefs>({ theme: "system", density: "comfortable", defaultView: "board", ...prefs, home: { overdue: true, mine: true, waiting: true, recent: true, ...prefs.home } });
  async function update(next: Prefs) {
    setP(next);
    const r = await savePrefs(next);
    toast.show(r.ok ? t("off.saved") : r.error);
    router.refresh();
  }
  const Seg = <K extends "theme" | "density" | "defaultView">({ k, opts }: { k: K; opts: [NonNullable<Prefs[K]>, string][] }) => (
    <div className="seg">{opts.map(([v, l]) => <button key={v} type="button" aria-pressed={p[k] === v} onClick={() => update({ ...p, [k]: v })}>{l}</button>)}</div>
  );
  return (
    <>
      <section className="card pad stack">
        <h2>{t("off.me.profile")}</h2>
        <label className="field">{t("off.me.yourName")}
          <input className="input" maxLength={120} defaultValue={name} style={{ maxWidth: 360 }}
            onBlur={async (e) => { if (e.target.value.trim() === name) return; const r = await saveProfile(e.target.value); toast.show(r.ok ? t("off.saved") : r.error); router.refresh(); }} />
        </label>
        <div className="faint">{t("off.me.signedIn", { email })}</div>
      </section>

      <section className="card pad stack">
        <h2>{t("off.me.yours")}</h2>
        <p className="muted">{t("off.me.yoursP")}</p>
        <div className="row wrap"><span style={{ width: 170, fontWeight: 600 }}>{t("off.me.spacing")}</span><Seg k="density" opts={[["comfortable", t("off.me.comfortable")], ["compact", t("off.me.compact")]]} /></div>
        <div className="row wrap"><span style={{ width: 170, fontWeight: 600 }}>{t("off.me.openIn")}</span><Seg k="defaultView" opts={[["board", t("off.me.board")], ["location", t("off.me.byLoc")], ["list", t("off.me.list")]]} /></div>
        <MenuEditor pages={menu} prefs={p} onChange={update} />
        <div className="stack" style={{ gap: 6 }} id="home">
          <span style={{ fontWeight: 600 }}>{t("off.me.showOn")}</span>
          {HOME_SECTIONS.map((s) => (
            <label key={s} className="ck">
              <input type="checkbox" role="switch" className="ub-switch" checked={p.home?.[s] !== false} onChange={(e) => update({ ...p, home: { ...p.home, [s]: e.target.checked } })} />
              <span>{t(`off.me.home.${s}`)}</span>
            </label>
          ))}
        </div>
        <label className="ck">
          <input type="checkbox" role="switch" className="ub-switch" data-tr-me checked={p.translate !== "off"} onChange={(e) => update({ ...p, translate: e.target.checked ? "on" : "off" })} />
          <span><b>{t("tr.me")}</b><br /><span className="muted" style={{ fontSize: 13.5 }}>{t("tr.me.help")}</span></span>
        </label>
      </section>
    </>
  );
}
