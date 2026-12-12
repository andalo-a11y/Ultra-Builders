"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useToast } from "@/components/Toast";
import { dur, fmtTime } from "@/lib/time";
import { section } from "@/lib/i18n";
import { crewIn, crewOut } from "./actions";
import { Ic, JobPick, LunchQ, OTHER, TX, Where, cleanPlace, getLocation, placeOk, type Lang, type Proj } from "./TimeClock";
import { runAction } from "@/lib/action-call";

// Foreman screen: today's crew (from time_crew: names and what they're clocked into now; no history, pay or locations).
export type CrewRow = { user_id: string; name: string; foreman: boolean; entry_id: string | null; project_ref: string | null; project_name: string | null;
  clock_in: string | null; on_lunch: boolean; source: string | null; today_min: number };
// words: src/lib/i18n (keys "crew.…")
const C = { es: section("es", "crew."), en: section("en", "crew.") };
const ini = (n: string) => n.split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase();

// look: view only (an office manager who hasn't read the location notice yet: clocking others in records their own location)
export default function Crew({ rows, projects, lang, look }: { rows: CrewRow[]; projects: Proj[]; lang: Lang; look?: boolean }) {
  const router = useRouter();
  const toast = useToast();
  const [pending, start] = useTransition();
  const c = C[lang], t = TX[lang];
  const [sel, setSel] = useState<string[]>([]);
  const [step, setStep] = useState<"list" | "in" | "out">("list");
  const [job, setJob] = useState("");
  const [place, setPlace] = useState("");   // "Other location": typed once for the whole crew, not remembered
  const [lunchAns, setLunchAns] = useState<"30" | "45" | "60" | "none" | "skip" | null>(null);
  const chosen = rows.filter((r) => sel.includes(r.user_id));
  const toIn = chosen.filter((r) => !r.entry_id), toOut = chosen.filter((r) => r.entry_id);
  const go = (fn: () => Promise<{ ok: boolean; error?: string; data?: unknown }>, word: string) => start(async () => {
    const r = await runAction(fn, { offline: t.noSignal, updated: t.updated });
    if (!r.ok) { toast.show(r.error ?? t.error); return; }
    toast.show(`${r.data ?? 0} ${word}`); setSel([]); setStep("list"); setLunchAns(null); setPlace(""); router.refresh();
  });
  const runIn = () => start(async () => { const { loc } = await getLocation(); go(() => crewIn(job, toIn.map((r) => r.user_id), loc, job === OTHER ? cleanPlace(place) : null), c.inN); });
  const runOut = () => start(async () => { const { loc } = await getLocation(); go(() => crewOut(toOut.map((r) => r.user_id), loc, lunchAns === "skip" ? null : lunchAns), c.outN); });

  if (step === "in") return (
    <div className="h-panel tz-card">
      <div className="tz-q">{c.at}</div>
      {/* a job, or "Other location" with a typed place for the whole crew (owner 2026-12-09); same picker as clocking yourself in */}
      <JobPick t={t} projects={projects} value={job} onChange={setJob} place={place} onPlace={setPlace} label={c.at} />
      <button className="tz-btn go" disabled={pending || !job || (job === OTHER && !placeOk(place))} onClick={runIn}><Ic k="play" />{c.inAll} · {toIn.length}</button>
      <button className="tz-link" onClick={() => setStep("list")}>{t.cancel}</button>
    </div>
  );
  if (step === "out") return (
    <div className="h-panel tz-card">
      <LunchQ t={t} value={lunchAns === "skip" ? null : lunchAns} why={null} onValue={setLunchAns} onWhy={() => {}} />
      <button className={`tz-opt ${lunchAns === "skip" ? "on" : ""}`} onClick={() => setLunchAns("skip")}>{c.already}</button>
      <button className="tz-btn stop" disabled={pending || !lunchAns} onClick={runOut}><Ic k="stop" />{c.outAll} · {toOut.length}</button>
      <button className="tz-link" onClick={() => setStep("list")}>{t.cancel}</button>
    </div>
  );
  return (
    <div className="h-panel tz-card">
      <div className="tz-stoph"><div className="tz-q">{c.crew}</div>
        {!look && <button className="tz-link" onClick={() => setSel(sel.length === rows.length ? [] : rows.map((r) => r.user_id))}>{sel.length === rows.length ? c.none : c.all}</button>}</div>
      <ul className="tz-crew">
        {rows.map((r) => (
          <li key={r.user_id}>
            <label>
              {!look && <input type="checkbox" checked={sel.includes(r.user_id)} onChange={() => setSel((x) => (x.includes(r.user_id) ? x.filter((y) => y !== r.user_id) : [...x, r.user_id]))} />}
              <span className="h-av green">{ini(r.name)}</span>
              <span className="tz-cn"><b>{r.name}</b>{r.entry_id && <span className="faint"><Where e={r} tag={t["other.tag"]} /> · {dur(r.today_min)}</span>}</span>
              <span className={`h-pill ${r.on_lunch ? "p-amber" : r.entry_id ? "p-green" : "p-grey"}`}>{r.on_lunch ? c.lunch : r.entry_id ? fmtTime(r.clock_in!, lang) : c.notIn}</span>
            </label>
          </li>
        ))}
      </ul>
      {look ? <div className="tz-small">{c.look}</div> : <>
      <div className="tz-small">{sel.length} {c.sel}</div>
      <button className="tz-btn go" disabled={pending || !toIn.length} onClick={() => setStep("in")}><Ic k="play" />{c.inAll}{toIn.length ? ` · ${toIn.length}` : ""}</button>
      <button className="tz-btn stop" disabled={pending || !toOut.length} onClick={() => setStep("out")}><Ic k="stop" />{c.outAll}{toOut.length ? ` · ${toOut.length}` : ""}</button></>}
    </div>
  );
}
