"use client";
import { useEffect, useState } from "react";

// Look-only preview of the redesigned time clock. Sample data; no saves.
type Lang = "es" | "en";
type Who = "worker" | "foreman" | "office";
type Scr = "home" | "inok" | "on" | "sw" | "lunch" | "out" | "outok" | "missed";
type Stop = { job: number; from: string; to: string | null; chips: number[] };

const T = {
  es: {
    today: "Hoy trabajas en", change: "Cambiar de obra", in: "ENTRAR", out: "SALIR", inOk: "Entraste", outOk: "Saliste",
    working: "Trabajando", byForeman: "Tu capataz te marcó a las 8:30", notRight: "¿No es correcto?",
    lunchBtn: "ALMUERZO", onLunch: "En almuerzo", back: "VOLVER AL TRABAJO", lunchTook: "Almuerzo",
    lunchQ: "¿Tomaste almuerzo?", l30: "Sí, 30 min", l45: "Sí, 45 min", l60: "Sí, 1 hora", lno: "No",
    why: "¿Por qué?", busy: "Mucho trabajo", ate: "Comí trabajando", other: "Otro", pick: "Elige una respuesta",
    what: "¿Qué hiciste?", opt: "opcional", finish: "TERMINAR", todayTot: "Hoy", week: "Semana",
    missed: "Ayer no marcaste SALIDA.", when: "¿A qué hora te fuiste?", otherTime: "Otra hora", review: "La oficina lo va a revisar.",
    switchJob: "Cambiar de obra", ok: "Listo",
    chips: ["Marco", "Concreto", "Tablaroca", "Pintura", "Plomería", "Eléctrico", "Carpintería", "Demolición", "Material", "Limpieza", "Otro"],
    crew: "Mi cuadrilla", allIn: "ENTRAR A TODOS", allOut: "SALIR A TODOS", inAt: "Entró", notIn: "No ha entrado", selected: "seleccionado(s)",
    crewLunch: "¿Todos tomaron almuerzo?", sameAll: "Igual para todos",
    whatAt: "¿Qué hiciste en", goingTo: "¿A dónde vas?", switchBtn: "CAMBIAR", eachJob: "¿Qué hiciste en cada obra?", addJob: "+ Agregar otra obra",
    forgot: "¿Fuiste a otra obra y no cambiaste?", hrsFrom: "Desde", hrsTo: "Hasta", officeChecks: "La oficina confirma las horas", now: "ahora", cancel: "Cancelar",
  },
  en: {
    today: "Today you’re at", change: "Change job", in: "CLOCK IN", out: "CLOCK OUT", inOk: "Clocked in", outOk: "Clocked out",
    working: "Working", byForeman: "Your foreman clocked you in at 8:30", notRight: "Not right?",
    lunchBtn: "LUNCH", onLunch: "On lunch", back: "BACK TO WORK", lunchTook: "Lunch",
    lunchQ: "Did you take lunch?", l30: "Yes, 30 min", l45: "Yes, 45 min", l60: "Yes, 1 hour", lno: "No",
    why: "Why?", busy: "Too busy", ate: "Ate while working", other: "Other", pick: "Pick an answer",
    what: "What did you do?", opt: "optional", finish: "FINISH", todayTot: "Today", week: "Week",
    missed: "You didn’t clock out yesterday.", when: "What time did you leave?", otherTime: "Other time", review: "The office will review it.",
    switchJob: "Switch job", ok: "OK",
    chips: ["Framing", "Concrete", "Drywall", "Paint", "Plumbing", "Electrical", "Carpentry", "Demo", "Material run", "Cleanup", "Other"],
    crew: "My crew", allIn: "CLOCK IN ALL", allOut: "CLOCK OUT ALL", inAt: "In", notIn: "Not in yet", selected: "selected",
    crewLunch: "Did everyone take lunch?", sameAll: "Same for everyone",
    whatAt: "What did you do at", goingTo: "Where are you going?", switchBtn: "SWITCH", eachJob: "What did you do at each job?", addJob: "+ Add another job",
    forgot: "Went to another job and didn’t switch?", hrsFrom: "From", hrsTo: "To", officeChecks: "The office confirms the hours", now: "now", cancel: "Cancel",
  },
};
// Sample names only (not real staff).
const CREW = [["Luis M.", "8:30"], ["Carlos R.", "8:30"], ["José A.", "8:31"], ["Pedro G.", ""], ["Mario S.", "8:30"], ["Daniel V.", "8:34"]];
const JOBS = [["225 N Willow", "0.1 mi"], ["306 N Willow", "0.2 mi"], ["545 W Columbia", "1.4 mi"], ["Fox Farm", "6 mi"]];
const NEEDS = [
  { who: "Pedro G.", what: "Auto-closed at 6:00 pm", detail: "Says he left 4:00 pm (next-morning answer)", tone: "amber" },
  { who: "José A.", what: "No lunch on an 8 h shift", detail: "Reason: Too busy · paid", tone: "amber" },
  { who: "Mario S.", what: "Lunch 18 min", detail: "Under 30 min: counted as paid", tone: "blue" },
  { who: "Luis M.", what: "Clocked in 2.1 km from the job", detail: "Fox Farm · pin radius 300 m", tone: "red" },
  { who: "Daniel V.", what: "Added a job after the fact", detail: "Fox Farm 1:00–3:00 pm · not switched on the phone", tone: "amber" },
  { who: "Carlos R.", what: "Disputed foreman time", detail: "“I got there 8:15”", tone: "blue" },
];

export default function Preview() {
  const [lang, setLang] = useState<Lang>("es");
  const [who, setWho] = useState<Who>("worker");
  const [s, setS] = useState<Scr>("home");
  const [job, setJob] = useState(0);
  const [picking, setPicking] = useState(false);
  const [lunch, setLunch] = useState<string | null>(null);
  const [tookLunch, setTookLunch] = useState(false);
  const [why, setWhy] = useState<string | null>(null);
  const [stops, setStops] = useState<Stop[]>([]);
  const [next, setNext] = useState<number | null>(null);
  const [adding, setAdding] = useState(false);
  const [warn, setWarn] = useState(false);
  const [left, setLeft] = useState<string | null>(null);
  const [sel, setSel] = useState<number[]>([3]);
  const [crewIn, setCrewIn] = useState(false);
  useEffect(() => { try { const l = localStorage.getItem("ub:lang"); if (l === "es" || l === "en") setLang(l); } catch { /* ok */ } }, []);
  const t = T[lang];
  const setL = (l: Lang) => { setLang(l); try { localStorage.setItem("ub:lang", l); } catch { /* ok */ } };
  const go = (x: Scr) => { setS(x); setWarn(false); setAdding(false); if (x === "out") { setLunch(tookLunch ? "took" : null); setWhy(null); } if (x === "sw") setNext(null); if (x === "missed") setLeft(null); if (x === "home") { setTookLunch(false); setStops([]); } };
  // step buttons jump straight to a screen with a sample two-job day
  const jump = (x: Scr) => { if (["on", "sw", "lunch", "out", "outok"].includes(x)) setStops([{ job: 0, from: "8:32", to: "11:10", chips: [2] }, { job: 1, from: "11:10", to: null, chips: [] }]); go(x); };
  const cur = stops[stops.length - 1];
  const curJob = cur ? cur.job : job;
  const toggle = (i: number, c: number) => setStops((xs) => xs.map((x, k) => (k === i ? { ...x, chips: x.chips.includes(c) ? x.chips.filter((y) => y !== c) : [...x.chips, c] } : x)));
  const doSwitch = () => { if (next === null) return; setStops((xs) => [...xs.slice(0, -1), { ...xs[xs.length - 1], to: "11:10" }, { job: next, from: "11:10", to: null, chips: [] }]); go("on"); };
  const steps: [Scr, string][] = [["home", "1"], ["inok", "2"], ["on", "3"], ["sw", "4"], ["lunch", "5"], ["out", "6"], ["outok", "7"], ["missed", "8"]];

  return (
    <>
      <div className="h-panel h-hello tz-head">
        <div style={{ flex: 1 }}><h1>New time clock</h1><p>Preview only · sample people, nothing saved</p></div>
        <div className="seg" role="group" aria-label="View as">
          {(["worker", "foreman", "office"] as Who[]).map((w) => <button key={w} aria-pressed={who === w} onClick={() => setWho(w)}>{w === "worker" ? "Worker" : w === "foreman" ? "Foreman" : "Office"}</button>)}
        </div>
      </div>

      {who !== "office" && (
        <div className="tz-wrap">
          <div className="tz-top">
            <div className="tz-lang" role="group" aria-label="Idioma / Language">
              <button aria-pressed={lang === "es"} onClick={() => setL("es")}>ES</button>
              <button aria-pressed={lang === "en"} onClick={() => setL("en")}>EN</button>
            </div>
            {who === "worker" && <div className="tz-steps" aria-label="Screens">{steps.map(([k, n]) => <button key={k} aria-current={s === k} onClick={() => jump(k)}>{n}</button>)}</div>}
          </div>

          {who === "worker" && (
            <div className="h-panel tz-card">
              {s === "home" && (picking ? (
                <>
                  <div className="tz-q">{t.change}</div>
                  <div className="tz-jobs">{JOBS.map(([n, d], i) => <button key={n} className={`tz-job ${i === job ? "on" : ""}`} onClick={() => { setJob(i); setPicking(false); }}><b>{n}</b><span>{d}</span></button>)}</div>
                </>
              ) : (
                <>
                  <div className="tz-sub">{t.today}</div>
                  <div className="tz-place">{JOBS[job][0]}</div>
                  <button className="tz-link" onClick={() => setPicking(true)}>{t.change}</button>
                  <button className="tz-btn go" onClick={() => { setStops([{ job, from: "8:32", to: null, chips: [] }]); go("inok"); }}><Ic k="play" />{t.in}</button>
                </>
              ))}
              {s === "inok" && <Done big={`${t.inOk} 8:32 AM`} sub={JOBS[curJob][0]} ok={t.ok} onOk={() => go("on")} />}
              {s === "on" && (
                <>
                  <div className="tz-sub"><span className="t-dot tz-dot" />{t.working} · {JOBS[curJob][0]}</div>
                  <div className="tz-timer">3h 12m</div>
                  {stops.length > 1 && <Day stops={stops} t={t} />}
                  <div className="tz-small">{t.byForeman} · <button className="tz-link inl">{t.notRight}</button></div>
                  <div className="tz-two">
                    <button className="tz-btn mid" onClick={() => { setTookLunch(true); go("lunch"); }}><Ic k="lunch" />{t.lunchBtn}</button>
                    <button className="tz-btn mid grey" onClick={() => go("sw")}><Ic k="swap" />{t.switchJob}</button>
                  </div>
                  <button className="tz-btn stop" onClick={() => go("out")}><Ic k="stop" />{t.out}</button>
                </>
              )}
              {s === "sw" && cur && (
                <>
                  <div className="tz-q">{t.whatAt} {JOBS[cur.job][0]}?</div>
                  <div className="tz-chips">{t.chips.map((c, i) => <button key={c} className={`tz-chip ${cur.chips.includes(i) ? "on" : ""}`} onClick={() => toggle(stops.length - 1, i)}>{c}</button>)}</div>
                  <div className="tz-q">{t.goingTo}</div>
                  <div className="tz-jobs">{JOBS.map(([n, d], i) => i === cur.job ? null : <button key={n} className={`tz-job ${i === next ? "on" : ""}`} onClick={() => setNext(i)}><b>{n}</b><span>{d}</span></button>)}</div>
                  <button className="tz-btn mid wide" disabled={next === null} onClick={doSwitch}><Ic k="swap" />{t.switchBtn}{next !== null ? ` → ${JOBS[next][0]}` : ""}</button>
                  <button className="tz-link" onClick={() => go("on")}>{t.cancel}</button>
                </>
              )}
              {s === "lunch" && (
                <>
                  <div className="tz-sub"><Ic k="lunch" /> {t.onLunch}</div>
                  <div className="tz-timer amber">0h 24m</div>
                  <div className="tz-small">12:05 PM →</div>
                  <button className="tz-btn go" onClick={() => go("on")}><Ic k="play" />{t.back}</button>
                </>
              )}
              {s === "out" && (
                <>
                  {tookLunch ? (
                    <div className="tz-note"><Ic k="lunch" /> {t.lunchTook}: 12:05 – 12:38 PM · <b>33 min</b></div>
                  ) : (
                    <>
                      <div className="tz-q">{t.lunchQ}</div>
                      <div className="tz-grid">
                        {[["30", t.l30], ["45", t.l45], ["60", t.l60], ["0", t.lno]].map(([v, l]) => <button key={v} className={`tz-opt ${lunch === v ? "on" : ""}`} onClick={() => { setLunch(v); setWarn(false); }}>{l}</button>)}
                      </div>
                      {lunch === "0" && (
                        <div className="tz-chips"><span className="tz-small">{t.why}</span>{[t.busy, t.ate, t.other].map((w) => <button key={w} className={`tz-chip ${why === w ? "on" : ""}`} onClick={() => setWhy(w)}>{w}</button>)}</div>
                      )}
                    </>
                  )}
                  <div className="tz-q sm">{stops.length > 1 ? t.eachJob : t.what} <span className="faint">({t.opt})</span></div>
                  {stops.map((st, k) => (
                    <div key={k} className="tz-stop">
                      <div className="tz-stoph"><b>{JOBS[st.job][0]}</b><span>{st.from === "?" ? t.officeChecks : `${st.from} – ${st.to ?? "4:02"}`}</span></div>
                      {st.from === "?" && (
                        <div className="tz-times"><label>{t.hrsFrom}<select className="input" defaultValue="1:00 PM">{["12:00 PM", "12:30 PM", "1:00 PM", "1:30 PM", "2:00 PM"].map((h) => <option key={h}>{h}</option>)}</select></label><label>{t.hrsTo}<select className="input" defaultValue="3:00 PM">{["2:00 PM", "2:30 PM", "3:00 PM", "3:30 PM", "4:00 PM"].map((h) => <option key={h}>{h}</option>)}</select></label></div>
                      )}
                      <div className="tz-chips">{t.chips.map((c, i) => <button key={c} className={`tz-chip ${st.chips.includes(i) ? "on" : ""}`} onClick={() => toggle(k, i)}>{c}</button>)}</div>
                    </div>
                  ))}
                  {adding ? (
                    <div className="tz-jobs">{JOBS.map(([n, d], i) => <button key={n} className="tz-job" onClick={() => { setStops((xs) => [...xs, { job: i, from: "?", to: null, chips: [] }]); setAdding(false); }}><b>{n}</b><span>{d}</span></button>)}</div>
                  ) : (
                    <div className="tz-small">{t.forgot} <button className="tz-link" onClick={() => setAdding(true)}>{t.addJob}</button></div>
                  )}
                  {warn && <div className="t-warn">{t.pick}</div>}
                  <button className="tz-btn stop" onClick={() => (lunch === null ? setWarn(true) : go("outok"))}><Ic k="check" />{t.finish}</button>
                </>
              )}
              {s === "outok" && <Done big={`${t.outOk} 4:02 PM`} sub={`${t.todayTot}: 7h 02m · ${t.week}: 28h 10m`} ok={t.ok} onOk={() => go("home")}>
                {stops.length > 1 && <Day stops={stops} t={t} hours />}
              </Done>}
              {s === "missed" && (
                <>
                  <div className="t-warn tz-mw"><b>{t.missed}</b></div>
                  <div className="tz-q">{t.when}</div>
                  <div className="tz-grid">{["3:30 PM", "4:00 PM", "4:30 PM", "5:00 PM"].map((h) => <button key={h} className={`tz-opt ${left === h ? "on" : ""}`} onClick={() => setLeft(h)}>{h}</button>)}</div>
                  <button className="tz-btn mid grey wide">{t.otherTime}</button>
                  {left && <div className="tz-note">{left} · {t.review}</div>}
                </>
              )}
            </div>
          )}

          {who === "foreman" && (
            <div className="h-panel tz-card">
              <div className="tz-q">{t.crew} · {JOBS[0][0]}</div>
              <ul className="tz-crew">
                {CREW.map(([n, at], i) => {
                  const isIn = !!at || (crewIn && sel.includes(i));
                  return (
                    <li key={n}>
                      <label>
                        <input type="checkbox" checked={sel.includes(i)} onChange={() => setSel((x) => (x.includes(i) ? x.filter((y) => y !== i) : [...x, i]))} />
                        <span className="h-av green">{n.split(" ").map((w) => w[0]).join("")}</span>
                        <b>{n}</b>
                        <span className={`h-pill ${isIn ? "p-green" : "p-grey"}`}>{isIn ? `${t.inAt} ${at || "8:40"}` : t.notIn}</span>
                      </label>
                    </li>
                  );
                })}
              </ul>
              <div className="tz-small">{sel.length} {t.selected}</div>
              <button className="tz-btn go" onClick={() => setCrewIn(true)}><Ic k="play" />{t.allIn}</button>
              <button className="tz-btn stop" onClick={() => setCrewIn(false)}><Ic k="stop" />{t.allOut}</button>
              <div className="tz-small">{t.crewLunch} → {t.l30} · {t.sameAll}</div>
            </div>
          )}
        </div>
      )}

      {who === "office" && (
        <div className="h-panel">
          <div className="t-head"><h2>Needs a look <span className="faint">this week</span></h2><button className="btn sm primary">Approve 11 clean timesheets</button></div>
          <ul className="t-list">
            {NEEDS.map((n) => (
              <li key={n.who + n.what} className="tz-need">
                <span className="h-av green">{n.who.split(" ").map((w) => w[0]).join("")}</span>
                <div className="h-rt"><b>{n.who} · {n.what}</b><span>{n.detail}</span></div>
                <span className={`h-pill p-${n.tone}`}>{n.tone === "red" ? "Off site" : n.tone === "amber" ? "Check" : "Info"}</span>
                <button className="btn sm">Accept</button><button className="btn sm ghost">Edit</button>
              </li>
            ))}
          </ul>
          <p className="faint" style={{ marginTop: 10 }}>Settings: cutoff 6:00 pm · max shift 12 h · reminders 4:15 and 5:00 pm. Payroll CSV gets one row per job visited (hours and work done at each), plus lunch, source (self / foreman / auto-closed / office) and worker-reported columns.</p>
        </div>
      )}
    </>
  );
}

// sample split of a 7h 02m day across the jobs visited
const SPLIT = ["2h 38m", "4h 24m", "1h 00m", "0h 30m"];
function Day({ stops, t, hours }: { stops: Stop[]; t: (typeof T)["es"]; hours?: boolean }) {
  return (
    <ul className="tz-day">
      {stops.map((st, k) => (
        <li key={k}><b>{JOBS[st.job][0]}</b><span>{hours ? SPLIT[k] : `${st.from} – ${st.to ?? t.now}`}</span>{hours && st.chips.length > 0 && <em>{st.chips.map((c) => t.chips[c]).join(", ")}</em>}</li>
      ))}
    </ul>
  );
}

function Done({ big, sub, ok, onOk, children }: { big: string; sub: string; ok: string; onOk: () => void; children?: React.ReactNode }) {
  return (
    <div className="tz-done">
      <div className="tz-check"><Ic k="check" /></div>
      <div className="tz-place">{big}</div>
      <div className="tz-sub">{sub}</div>
      {children}
      <button className="tz-btn mid grey wide" onClick={onOk}>{ok}</button>
    </div>
  );
}

function Ic({ k }: { k: "play" | "stop" | "check" | "lunch" | "swap" }) {
  const d = {
    play: <path d="M7 4.5v15l12-7.5z" fill="currentColor" />,
    stop: <rect x="5.5" y="5.5" width="13" height="13" rx="2" fill="currentColor" />,
    check: <path d="M4.5 12.5l5 5 10-11" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />,
    lunch: <path d="M7 3v8M5 3v5a2 2 0 004 0V3M7 11v10M17 3c-2 1-3 3.5-3 6.5V13h3v8" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />,
    swap: <path d="M4 8h14l-3-3M20 16H6l3 3" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />,
  }[k];
  return <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true">{d}</svg>;
}
