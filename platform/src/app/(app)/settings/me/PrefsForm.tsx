"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import type { Prefs } from "@/lib/types";
import { savePrefs, saveProfile } from "@/app/actions";
import { useToast } from "@/components/Toast";

const HOME_SECTIONS: { key: keyof NonNullable<Prefs["home"]>; label: string }[] = [
  { key: "overdue", label: "Overdue items" },
  { key: "mine", label: "Assigned to me" },
  { key: "waiting", label: "Waiting on my answer" },
  { key: "recent", label: "Recently changed" },
];

export default function PrefsForm({ name, email, prefs }: { name: string; email: string; prefs: Prefs }) {
  const toast = useToast();
  const router = useRouter();
  const [p, setP] = useState<Prefs>({ theme: "system", density: "comfortable", defaultView: "board", ...prefs, home: { overdue: true, mine: true, waiting: true, recent: true, ...prefs.home } });
  async function update(next: Prefs) {
    setP(next);
    const r = await savePrefs(next);
    toast.show(r.ok ? "Saved" : r.error);
    router.refresh();
  }
  const Seg = <K extends "theme" | "density" | "defaultView">({ k, opts }: { k: K; opts: [NonNullable<Prefs[K]>, string][] }) => (
    <div className="seg">{opts.map(([v, l]) => <button key={v} type="button" aria-pressed={p[k] === v} onClick={() => update({ ...p, [k]: v })}>{l}</button>)}</div>
  );
  return (
    <>
      <section className="card pad stack">
        <h2>Profile</h2>
        <label className="field">Your name
          <input className="input" maxLength={120} defaultValue={name} style={{ maxWidth: 360 }}
            onBlur={async (e) => { if (e.target.value.trim() === name) return; const r = await saveProfile(e.target.value); toast.show(r.ok ? "Saved" : r.error); router.refresh(); }} />
        </label>
        <div className="faint">Signed in as {email}. You sign in with a one-time code — there’s no password to forget or leak.</div>
      </section>

      <section className="card pad stack">
        <h2>Make it yours</h2>
        <p className="muted">These only change what you see. Nobody else is affected.</p>
        <div className="row wrap"><span style={{ width: 170, fontWeight: 600 }}>Appearance</span><Seg k="theme" opts={[["system", "Match device"], ["light", "Light"], ["dark", "Dark"]]} /></div>
        <div className="row wrap"><span style={{ width: 170, fontWeight: 600 }}>Spacing</span><Seg k="density" opts={[["comfortable", "Comfortable"], ["compact", "Compact"]]} /></div>
        <div className="row wrap"><span style={{ width: 170, fontWeight: 600 }}>Projects open in</span><Seg k="defaultView" opts={[["board", "Board"], ["location", "By location"], ["list", "List"]]} /></div>
        <div className="stack" style={{ gap: 6 }}>
          <span style={{ fontWeight: 600 }}>Show on My Work</span>
          {HOME_SECTIONS.map((s) => (
            <label key={s.key} className="ck">
              <input type="checkbox" checked={p.home?.[s.key] !== false} onChange={(e) => update({ ...p, home: { ...p.home, [s.key]: e.target.checked } })} />
              <span>{s.label}</span>
            </label>
          ))}
        </div>
      </section>
    </>
  );
}
