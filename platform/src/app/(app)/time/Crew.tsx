"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useToast } from "@/components/Toast";
import { dur, fmtTime } from "@/lib/time";
import { crewIn, crewOut } from "./actions";
import { Ic, LunchQ, TX, getLocation, type Lang } from "./TimeClock";

// Foreman screen: today's crew (from time_crew: names and what they're clocked into now; no history, pay or locations).
export type CrewRow = { user_id: string; name: string; foreman: boolean; entry_id: string | null; project_ref: string | null; project_name: string | null;
  clock_in: string | null; on_lunch: boolean; source: string | null; today_min: number };
const C = {
  es: { crew: "Mi cuadrilla", all: "Todos", none: "Ninguno", inAll: "ENTRAR", outAll: "SALIR", notIn: "No ha entrado", lunch: "Almuerzo", at: "¿En qué obra?", already: "Ya lo marcaron", sel: "seleccionado(s)", done: "Listo", inN: "entraron", outN: "salieron" },
  en: { crew: "My crew", all: "All", none: "None", inAll: "CLOCK IN", outAll: "CLOCK OUT", notIn: "Not in yet", lunch: "Lunch", at: "Which job?", already: "Already recorded", sel: "selected", done: "Done", inN: "clocked in", outN: "clocked out" },
};
const ini = (n: string) => n.split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase();

export default function Crew({ rows, projects, lang }: { rows: CrewRow[]; projects: { id: string; name: string }[]; lang: Lang }) {
  const router = useRouter();
  const toast = useToast();
  const [pending, start] = useTransition();
  const c = C[lang], t = TX[lang];
  const [sel, setSel] = useState<string[]>([]);
  const [step, setStep] = useState<"list" | "in" | "out">("list");
  const [job, setJob] = useState("");
  const [lunchAns, setLunchAns] = useState<"30" | "45" | "60" | "none" | "skip" | null>(null);
  const chosen = rows.filter((r) => sel.includes(r.user_id));
  const toIn = chosen.filter((r) => !r.entry_id), toOut = chosen.filter((r) => r.entry_id);
  const go = (fn: () => Promise<{ ok: boolean; error?: string; data?: unknown }>, word: string) => start(async () => {
    const r = await fn();
    if (!r.ok) { toast.show(r.error ?? "Error"); return; }
    toast.show(`${r.data ?? 0} ${word}`); setSel([]); setStep("list"); setLunchAns(null); router.refresh();
  });
  const runIn = () => start(async () => { const { loc } = await getLocation(); go(() => crewIn(job, toIn.map((r) => r.user_id), loc), c.inN); });
  const runOut = () => start(async () => { const { loc } = await getLocation(); go(() => crewOut(toOut.map((r) => r.user_id), loc, lunchAns === "skip" ? null : lunchAns), c.outN); });

  if (step === "in") return (
    <div className="h-panel tz-card">
      <div className="tz-q">{c.at}</div>
      <div className="tz-jobs">{projects.map((p) => <button key={p.id} className={`tz-job ${p.id === job ? "on" : ""}`} onClick={() => setJob(p.id)}><b>{p.name}</b></button>)}</div>
      <button className="tz-btn go" disabled={pending || !job} onClick={runIn}><Ic k="play" />{c.inAll} · {toIn.length}</button>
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
        <button className="tz-link" onClick={() => setSel(sel.length === rows.length ? [] : rows.map((r) => r.user_id))}>{sel.length === rows.length ? c.none : c.all}</button></div>
      <ul className="tz-crew">
        {rows.map((r) => (
          <li key={r.user_id}>
            <label>
              <input type="checkbox" checked={sel.includes(r.user_id)} onChange={() => setSel((x) => (x.includes(r.user_id) ? x.filter((y) => y !== r.user_id) : [...x, r.user_id]))} />
              <span className="h-av green">{ini(r.name)}</span>
              <span className="tz-cn"><b>{r.name}</b>{r.entry_id && <span className="faint">{r.project_name} · {dur(r.today_min)}</span>}</span>
              <span className={`h-pill ${r.on_lunch ? "p-amber" : r.entry_id ? "p-green" : "p-grey"}`}>{r.on_lunch ? c.lunch : r.entry_id ? fmtTime(r.clock_in!) : c.notIn}</span>
            </label>
          </li>
        ))}
      </ul>
      <div className="tz-small">{sel.length} {c.sel}</div>
      <button className="tz-btn go" disabled={pending || !toIn.length} onClick={() => setStep("in")}><Ic k="play" />{c.inAll}{toIn.length ? ` · ${toIn.length}` : ""}</button>
      <button className="tz-btn stop" disabled={pending || !toOut.length} onClick={() => setStep("out")}><Ic k="stop" />{c.outAll}{toOut.length ? ` · ${toOut.length}` : ""}</button>
    </div>
  );
}
