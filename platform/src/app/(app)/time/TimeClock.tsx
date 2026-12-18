"use client";
import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { shortAddress } from "@/lib/short-address";
import { useToast } from "@/components/Toast";
import { FLAG_LABEL, offlineTaps, NOTICE, NOTICE_ES, WORK, WORK_LABEL, addDays, dayOf, dur, fmtDay as fmtDayIn, fmtTime as fmtTimeIn, fromLocal, mondayOf, today, toLocal, workedMin, type TimeEntry } from "@/lib/time";
import { addStop, agree, clockIn, dispute, finish, lunch, reportOut, setWork, switchTo } from "./actions";
import { sections } from "@/lib/i18n";
import { useSwitchLang, useT } from "@/components/I18n";
import { hasKey as hasWord, type Key as WordKey } from "@/lib/i18n";
import Crew, { type CrewRow } from "./Crew";
import Select, { type Opt } from "@/components/Select";
import Reminders from "./Reminders";
import { runAction } from "@/lib/action-call";

export type Proj = { id: string; name: string; pinned: boolean; address?: string };
// "Other location" (0032, owner 2026-12-09): not a project; the person types where they are. Stored as project_ref "_other";
// project_name holds the typed place, so every list shows it. Never billed to a project.
export const OTHER = "_other";
export const cleanPlace = (s: string) => s.trim().replace(/\s+/g, " ");
export const placeOk = (s: string) => { const n = cleanPlace(s).length; return n >= 2 && n <= 120; };
type Loc = { lat: number; lng: number; acc: number } | null;
export type Lang = "en" | "es";
type Res = { ok: boolean; error?: string };

// One location reading, only when a button is tapped. Never watched or repeated.
export function getLocation(): Promise<{ loc: Loc; why?: string }> {
  return new Promise((done) => {
    if (!("geolocation" in navigator)) return done({ loc: null, why: "no_geo" });
    navigator.geolocation.getCurrentPosition(
      (p) => done({ loc: { lat: p.coords.latitude, lng: p.coords.longitude, acc: Math.round(p.coords.accuracy) } }),
      (e) => done({ loc: null, why: e.code === 1 ? "denied" : "no_fix" }),
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 },
    );
  });
}

export function Flag({ f }: { f: string | null }) {
  const tr = useT();
  if (!f) return null;
  const cls = f === "ok" ? "p-green" : f === "manual" ? "p-blue" : "p-amber";
  return <span className={`h-pill ${cls}`}>{hasWord("off.flag." + f) ? tr(("off.flag." + f) as WordKey) : FLAG_LABEL[f] ?? f}</span>;
}

/** Job name, or the typed place with an "Other location" tag. */
export function Where({ e, tag }: { e: { project_ref: string | null; project_name: string | null }; tag: string }) {
  return <>{e.project_name}{e.project_ref === OTHER && <span className="tz-tag">{tag}</span>}</>;
}

// The words live in the app's word list (src/lib/i18n/en.ts / es.ts, keys "time.…").
export const TX = sections("time.");
type T = (typeof TX)["es"];
const LUNCH: ["30" | "45" | "60" | "none", keyof T][] = [["30", "l30"], ["45", "l45"], ["60", "l60"], ["none", "lno"]];
const WHY: ["busy" | "ate_working" | "other", keyof T][] = [["busy", "busy"], ["ate_working", "ate"], ["other", "other"]];

export function Ic({ k }: { k: "play" | "stop" | "check" | "lunch" | "swap" }) {
  const d = {
    play: <path d="M7 4.5v15l12-7.5z" fill="currentColor" />,
    stop: <rect x="5.5" y="5.5" width="13" height="13" rx="2" fill="currentColor" />,
    check: <path d="M4.5 12.5l5 5 10-11" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />,
    lunch: <path d="M7 3v8M5 3v5a2 2 0 004 0V3M7 11v10M17 3c-2 1-3 3.5-3 6.5V13h3v8" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />,
    swap: <path d="M4 8h14l-3-3M20 16H6l3 3" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />,
  }[k];
  return <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true">{d}</svg>;
}

export function Chips({ lang, value, onChange }: { lang: Lang; value: string[]; onChange: (v: string[]) => void }) {
  return (
    <div className="tz-chips">
      {WORK.map((w) => <button key={w} type="button" className={`tz-chip ${value.includes(w) ? "on" : ""}`} aria-pressed={value.includes(w)}
        onClick={() => onChange(value.includes(w) ? value.filter((x) => x !== w) : [...value, w])}>{WORK_LABEL[lang][w]}</button>)}
    </div>
  );
}
export function LunchQ({ t, value, why, onValue, onWhy }: { t: T; value: string | null; why: string | null; onValue: (v: "30" | "45" | "60" | "none") => void; onWhy: (v: "busy" | "ate_working" | "other") => void }) {
  return (
    <>
      <div className="tz-q">{t.lunchQ}</div>
      <div className="tz-grid">{LUNCH.map(([v, k]) => <button key={v} type="button" className={`tz-opt ${value === v ? "on" : ""}`} aria-pressed={value === v} onClick={() => onValue(v)}>{t[k]}</button>)}</div>
      {value === "none" && <div className="tz-chips"><span className="tz-small">{t.why}</span>{WHY.map(([v, k]) => <button key={v} type="button" className={`tz-chip ${why === v ? "on" : ""}`} onClick={() => onWhy(v)}>{t[k]}</button>)}</div>}
    </>
  );
}
// Same switch as the account menu: saved to the person's profile (set_my_lang) and this device, and the whole app swaps.
export function LangPill({ lang, onLang }: { lang: Lang; onLang: (l: Lang) => void }) {
  return (
    <div className="tz-lang" role="group" aria-label="Idioma / Language">
      <button aria-pressed={lang === "es"} onClick={() => onLang("es")}>ES</button>
      <button aria-pressed={lang === "en"} onClick={() => onLang("en")}>EN</button>
    </div>
  );
}

/** The job dropdown (projects with their address, then "Other location…") and the place box when Other is picked. */
export function JobPick({ t, projects, value, onChange, place, onPlace, exclude, label }: {
  t: T; projects: Proj[]; value: string; onChange: (v: string) => void; place: string; onPlace: (v: string) => void; exclude?: string; label: string;
}) {
  const opts: Opt[] = [...projects.filter((p) => p.id !== exclude).map((p) => ({ value: p.id, label: p.name, hint: shortAddress(p.address) || undefined })),
    { value: OTHER, label: t["other.opt"], hint: t["other.hint"] }];
  const bad = value === OTHER && place.trim() !== "" && !placeOk(place);
  return (
    <>
      <Select size="lg" aria-label={label} options={opts} value={value} onChange={onChange} placeholder={t.pickPh} searchPlaceholder={t.searchJobs} />
      {value === OTHER && (
        <label className="tz-other">{t["other.q"]}
          <input className="input" autoFocus maxLength={120} value={place} onChange={(e) => onPlace(e.target.value)} aria-invalid={bad || undefined} autoComplete="off" enterKeyHint="done" />
          {bad && <span className="t-warn">{t["other.len"]}</span>}
        </label>
      )}
    </>
  );
}

type Done = { big: string; sub: string; lines?: [string, string, string][] };
type Mode = "main" | "switch" | "out" | "add";

export default function TimeClock(props: {
  agreed: boolean; entries: TimeEntry[]; projects: Proj[]; names: Record<string, string>; crew: CrewRow[] | null;
  /** The job to start with (the project open in the Project Hub, owner 2026-12-09); otherwise the last job picked on this device. */
  preferProject?: string | null;
  inAt?: string | null;   // the morning clock-in reminder's time ("8:00 AM"), null when the company turned it off
  /** codex R3-04: the auto-close sweep or the crew list couldn't be confirmed (src/lib/autoclose.ts clockUnsure). */
  unsure?: { me: boolean; crew: boolean };
  /** codex R4-06: may this person see the crew (manager role or foreman switch)? Decided by authorization, not by data:
   *  with crewAccess, crew null = the list couldn't be read (retry panel), [] = nobody to show. */
  crewAccess?: boolean;
}) {
  const { entries, projects, names, crew } = props;
  const crewAccess = props.crewAccess ?? !!crew, crewDown = crewAccess && !crew;
  const router = useRouter();
  const toast = useToast();
  const [pending, start] = useTransition();
  const sw = useSwitchLang();
  const [picked, setPicked] = useState<Lang | null>(null);   // shows the new language at once, before the page refreshes
  const lang: Lang = picked ?? sw.lang;
  const t = TX[lang];
  const fmtTime = (iso: string) => fmtTimeIn(iso, lang), fmtDay = (d: string) => fmtDayIn(d, lang);
  const [tab, setTab] = useState<"me" | "crew">("me");
  const [now, setNow] = useState(() => Date.now());
  const [agreed, setAgreed] = useState(props.agreed);
  const [project, setProject] = useState("");
  const [place, setPlace] = useState("");      // typed place for "Other location" (clock in / switch / add)
  const [mode, setMode] = useState<Mode>("main");
  const [busy, setBusy] = useState(false);
  const [noLoc, setNoLoc] = useState<null | (() => void)>(null);
  const [done, setDone] = useState<Done | null>(null);
  // forms
  const [next, setNext] = useState<string | null>(null);
  const [work, setWorkS] = useState<Record<string, string[]>>({});
  const [note, setNote] = useState("");
  const [showNote, setShowNote] = useState(false);
  const [lunchAns, setLunchAns] = useState<"30" | "45" | "60" | "none" | null>(null);
  const [why, setWhy] = useState<"busy" | "ate_working" | "other" | null>(null);
  const [warn, setWarn] = useState(false);
  const [addJob, setAddJob] = useState<string | null>(null);
  const [addFrom, setAddFrom] = useState("");
  const [addTo, setAddTo] = useState("");
  const [left, setLeft] = useState("");
  const [disp, setDisp] = useState<string | null>(null);

  const open = entries.find((e) => !e.clock_out) ?? null;
  const missed = entries.filter((e) => e.out_status === "auto_closed" && !e.approved_at).sort((a, b) => a.clock_in.localeCompare(b.clock_in))[0] ?? null;
  // the work day is the day the open shift started. A job switch closes one entry and opens the next at the same moment,
  // so walk back through entries that end where the next one starts (within 15 min): an evening shift that switched jobs
  // and is still open after midnight lists all its jobs at clock-out, not just the ones after midnight (2026-12-08).
  const shiftStart = useMemo(() => {
    if (!open) return null;
    let start = open.clock_in;
    const closed = entries.filter((e) => e.clock_out && e.out_status !== "auto_closed");
    for (let guard = 0; guard < 20; guard++) {
      const prev = closed.find((e) => Math.abs(new Date(e.clock_out as string).getTime() - new Date(start).getTime()) <= 15 * 60000 && e.clock_in < start);
      if (!prev) break;
      start = prev.clock_in;
    }
    return start;
  }, [entries, open]);
  const day = shiftStart ? dayOf(shiftStart) : today();
  const todays = useMemo(() => entries.filter((e) => (dayOf(e.clock_in) === day || (!!shiftStart && e.clock_in >= shiftStart)) && e.out_status !== "auto_closed").sort((a, b) => a.clock_in.localeCompare(b.clock_in)), [entries, day]);
  const hadLunch = todays.some((e) => e.lunch_start || e.lunch_answer);
  const dayMin = todays.reduce((s, e) => s + (e.clock_out ? new Date(e.clock_out).getTime() : now) / 60000 - new Date(e.clock_in).getTime() / 60000, 0);
  const onLunch = !!open?.lunch_start && !open.lunch_end;
  const pname = (id: string) => (id === OTHER ? cleanPlace(place) : projects.find((p) => p.id === id)?.name ?? id);
  const ready = (id: string | null) => !!id && (id !== OTHER || placeOk(place));

  useEffect(() => {
    const want = props.preferProject;
    if (want && projects.some((x) => x.id === want)) { setProject(want); return; }
    try { const p = localStorage.getItem("ub:time-project"); if (p && projects.some((x) => x.id === p)) setProject(p); } catch { /* ok */ }
  }, [projects, props.preferProject]);
  useEffect(() => { const i = setInterval(() => setNow(Date.now()), 30000); return () => clearInterval(i); }, []);

  const chooseLang = (l: Lang) => { setPicked(l); sw.choose(l); };
  // the place itself is never kept on the device; only real jobs are remembered
  const pick = (v: string) => { setProject(v); if (v !== OTHER) { try { localStorage.setItem("ub:time-project", v); } catch { /* ok */ } } };
  const reset = () => { setMode("main"); setNext(null); setPlace(""); setWorkS({}); setNote(""); setShowNote(false); setLunchAns(null); setWhy(null); setWarn(false); setAddJob(null); setAddFrom(""); setAddTo(""); setNoLoc(null); };
  // an action from an older version of the page (open since before an update) must not crash the clock
  const safeW = { offline: t.noSignal, updated: t.updated };
  const after = (r: Res, d?: Done) => { if (!r.ok) { toast.show(r.error ?? t.error); return false; } reset(); if (d) setDone(d); router.refresh(); return true; };
  // run with one location reading; if there's none, offer to continue without it
  const withLoc = (fn: (loc: Loc) => Promise<Res>, d: () => Done) => {
    setBusy(true);
    start(async () => {
      const { loc } = await getLocation();
      setBusy(false);
      const go = () => start(async () => { after(await runAction(() => fn(loc), safeW), d()); });
      if (!loc) { setNoLoc(() => go); return; }
      go();
    });
  };
  const plain = (p: Promise<Res>, d?: Done) => start(async () => { after(await runAction(() => p, safeW), d); });

  const clock = () => fmtTime(new Date().toISOString());
  const doIn = () => {
    if (!ready(project)) return;
    const where = project === OTHER ? pname(OTHER) : null;
    withLoc((loc) => clockIn(project, loc, where), () => ({ big: `${t.inOk} ${clock()}`, sub: pname(project) }));
  };
  const doSwitch = () => {
    if (!open || !next || !ready(next)) return;
    const where = next === OTHER ? pname(OTHER) : null;
    withLoc((loc) => switchTo(next, loc, work[open.id] ?? [], "", where), () => ({ big: `${t.switchJob} · ${clock()}`, sub: pname(next) }));
  };
  const needLunch = !!open && !open.lunch_start && !hadLunch && dayMin > 300;
  const doOut = () => {
    if (!open) return;
    if (needLunch && !lunchAns) { setWarn(true); return; }
    const changed = todays.filter((e) => e.clock_out && e.id !== open.id && work[e.id] && work[e.id].join() !== (e.work ?? []).join());
    const lines: [string, string, string][] = todays.map((e) => [e.project_name, dur(workedMin(e, Date.now())), (work[e.id] ?? e.work ?? []).map((w) => WORK_LABEL[lang][w] ?? w).join(", ")]);
    withLoc(async (loc) => {
      for (const e of changed) { const r = await setWork(e.id, work[e.id], e.notes ?? ""); if (!r.ok) return r; }
      return finish(loc, work[open.id] ?? open.work ?? [], note, needLunch ? lunchAns : null, lunchAns === "none" ? why : null);
    }, () => ({ big: `${t.outOk} ${clock()}`, sub: `${t.todayTot}: ${dur(todays.reduce((s, e) => s + workedMin(e, Date.now()), 0))}`, lines: todays.length > 1 ? lines : undefined }));
  };
  const doAdd = () => {
    if (!open || !addJob || !ready(addJob) || !addFrom || !addTo) return;
    plain(addStop(addJob, `${day}T${addFrom}`, `${day}T${addTo}`, work.__add ?? [], addJob === OTHER ? pname(OTHER) : null));
  };
  const doMissed = () => {
    if (!missed || !left) return;
    const d = dayOf(missed.clock_in);
    const span = (fromLocal(`${d}T${left}`).getTime() - new Date(missed.clock_in).getTime()) / 60000;   // Denver time, not the phone's
    const needs = !missed.lunch_start && span > 300;
    if (needs && !lunchAns) { setWarn(true); return; }
    plain(reportOut(missed.id, `${d}T${left}`, needs ? lunchAns : null, lunchAns === "none" ? why : null), { big: `${t.outOk} ${fmtHM(left, lang)}`, sub: t.review });
  };

  // the crew tab's content: unavailable (retry), empty (nobody), or the list
  const crewPanel = (look?: boolean) => crewDown
    ? <div className="t-warn tz-mw" role="alert" data-crew-down>{t.crewDown}{" "}<button className="btn sm" disabled={pending} onClick={() => start(() => router.refresh())}>{t.tryAgain}</button></div>
    : crew && !crew.length ? <div className="h-panel tz-card muted" data-crew-empty>{t.crewEmpty}</div>
    : crew ? <Crew rows={crew} projects={projects} lang={lang} look={look} /> : null;
  const header = (
    <div className="tz-top">
      <LangPill lang={lang} onLang={chooseLang} />
      {crewAccess && <div className="seg" role="group"><button aria-pressed={tab === "me"} onClick={() => setTab("me")}>{t.me}</button><button aria-pressed={tab === "crew"} onClick={() => setTab("crew")}>{t.crew}</button></div>}
    </div>
  );

  // the crew list is still there to look at before the notice is read (nothing is recorded by looking)
  if (!agreed && tab === "crew" && crewAccess) return <div className="tz-wrap">{header}{crewPanel(true)}</div>;
  const crewNote = tab === "me" && crewDown ? <div className="t-warn tz-mw" data-crew-down-note>{t.crewDown}</div> : null;
  if (!agreed) {
    return (
      <div className="tz-wrap">{header}{crewNote}
        <div className="h-panel tz-card">
          <div className="tz-q">{t.notice}</div>
          <p style={{ textAlign: "left", fontSize: 17 }}>{lang === "es" ? NOTICE_ES : NOTICE}</p>
          <button className="tz-btn go" disabled={pending} onClick={() => start(async () => { const r = await runAction(() => agree(lang), safeW); if (!r.ok) toast.show(r.error); else { setAgreed(true); router.refresh(); } })}><Ic k="check" />{t.understand}</button>
        </div>
      </div>
    );
  }

  let body: React.ReactNode;
  if (done) {
    body = (
      <div className="tz-done">
        <div className="tz-check"><Ic k="check" /></div>
        <div className="tz-place">{done.big}</div>
        <div className="tz-sub">{done.sub}</div>
        {done.lines && <ul className="tz-day">{done.lines.map(([n, h, w], i) => <li key={i}><b>{n}</b><span>{h}</span>{w && <em>{w}</em>}</li>)}</ul>}
        <button className="tz-btn mid grey wide" onClick={() => setDone(null)}>{t.ok}</button>
      </div>
    );
  } else if (noLoc) {
    body = (
      <>
        <div className="t-warn tz-mw"><b>{t.noLoc}</b></div>
        <div className="tz-small">{t.noLocNote}</div>
        <button className="tz-btn mid wide" disabled={pending} onClick={() => { const go = noLoc; setNoLoc(null); go(); }}>{t.noLocGo}</button>
        <button className="tz-link" onClick={() => setNoLoc(null)}>{t.tryAgain}</button>
      </>
    );
  } else if (busy) {
    body = <div className="tz-done"><div className="tz-sub">{t.locating}</div></div>;
  } else if (missed && !open) {
    const d = dayOf(missed.clock_in);
    const opts = ["15:30", "16:00", "16:30", "17:00"].filter((h) => fromLocal(`${d}T${h}`).getTime() > new Date(missed.clock_in).getTime());
    body = (
      <>
        <div className="t-warn tz-mw"><b>{t.missed}</b> · {fmtDay(d)} · <Where e={missed} tag={t["other.tag"]} /></div>
        <div className="tz-q">{t.when}</div>
        <div className="tz-grid">{opts.map((h) => <button key={h} className={`tz-opt ${left === h ? "on" : ""}`} onClick={() => setLeft(h)}>{fmtHM(h, lang)}</button>)}</div>
        <label className="tz-times"><span>{t.otherTime}</span><input className="input" type="time" min={toLocal(missed.clock_in).slice(11)} max="18:00" value={left} onChange={(e) => setLeft(e.target.value)} /></label>
        {!missed.lunch_start && <LunchQ t={t} value={lunchAns} why={why} onValue={(v) => { setLunchAns(v); setWarn(false); }} onWhy={setWhy} />}
        {warn && <div className="t-warn">{t.pick}</div>}
        <button className="tz-btn go" disabled={pending || !left} onClick={doMissed}><Ic k="check" />{t.save}</button>
      </>
    );
  } else if (!open) {
    body = (
      <>
        <div className="tz-q">{project ? t.today : t.pickJob}</div>
        <JobPick t={t} projects={projects} value={project} onChange={pick} place={place} onPlace={setPlace} label={t.pickJob} />
        <button className="tz-btn go" disabled={pending || !ready(project)} onClick={doIn}><Ic k="play" />{t.in}</button>
      </>
    );
  } else if (onLunch) {
    body = (
      <>
        <div className="tz-sub"><Ic k="lunch" /> {t.onLunch} · <Where e={open} tag={t["other.tag"]} /></div>
        <div className="tz-timer amber">{dur((now - new Date(open.lunch_start!).getTime()) / 60000)}</div>
        <div className="tz-small">{fmtTime(open.lunch_start!)} →</div>
        <button className="tz-btn go" disabled={pending} onClick={() => plain(lunch(false))}><Ic k="play" />{t.back}</button>
      </>
    );
  } else if (mode === "switch") {
    body = (
      <>
        <div className="tz-q">{t.whatAt} {open.project_name}?</div>
        <Chips lang={lang} value={work[open.id] ?? []} onChange={(v) => setWorkS((w) => ({ ...w, [open.id]: v }))} />
        <div className="tz-q">{t.goingTo}</div>
        <JobPick t={t} projects={projects} value={next ?? ""} onChange={setNext} place={place} onPlace={setPlace} exclude={open.project_ref === OTHER ? undefined : open.project_ref} label={t.goingTo} />
        <button className="tz-btn mid wide" disabled={pending || !ready(next)} onClick={doSwitch}><Ic k="swap" />{t.switchBtn}{next ? ` → ${pname(next)}` : ""}</button>
        <button className="tz-link" onClick={reset}>{t.cancel}</button>
      </>
    );
  } else if (mode === "add") {
    body = (
      <>
        <div className="tz-q">{t.addJob.replace("+ ", "")}</div>
        <JobPick t={t} projects={projects} value={addJob ?? ""} onChange={setAddJob} place={place} onPlace={setPlace} exclude={open.project_ref === OTHER ? undefined : open.project_ref} label={t.addJob.replace("+ ", "")} />
        <div className="tz-times">
          <label>{t.from}<input className="input" type="time" min={toLocal(open.clock_in).slice(11)} value={addFrom} onChange={(e) => setAddFrom(e.target.value)} /></label>
          <label>{t.to}<input className="input" type="time" value={addTo} onChange={(e) => setAddTo(e.target.value)} /></label>
        </div>
        <Chips lang={lang} value={work.__add ?? []} onChange={(v) => setWorkS((w) => ({ ...w, __add: v }))} />
        <div className="tz-small">{t.officeChecks}</div>
        <button className="tz-btn mid wide" disabled={pending || !ready(addJob) || !addFrom || !addTo || addTo <= addFrom} onClick={doAdd}>{t.add}</button>
        <button className="tz-link" onClick={() => setMode("out")}>{t.cancel}</button>
      </>
    );
  } else if (mode === "out") {
    body = (
      <>
        {open.lunch_start ? <div className="tz-note"><Ic k="lunch" /> {t.lunchTook}: {fmtTime(open.lunch_start)} – {fmtTime(open.lunch_end ?? new Date().toISOString())}</div>
          : needLunch && <LunchQ t={t} value={lunchAns} why={why} onValue={(v) => { setLunchAns(v); setWarn(false); }} onWhy={setWhy} />}
        <div className="tz-q sm">{todays.length > 1 ? t.eachJob : t.what} <span className="faint">({t.opt})</span></div>
        {todays.map((e) => (
          <div key={e.id} className="tz-stop">
            <div className="tz-stoph"><b><Where e={e} tag={t["other.tag"]} /></b><span>{fmtTime(e.clock_in)} – {e.clock_out ? fmtTime(e.clock_out) : t.now}</span></div>
            <Chips lang={lang} value={work[e.id] ?? e.work ?? []} onChange={(v) => setWorkS((w) => ({ ...w, [e.id]: v }))} />
          </div>
        ))}
        {showNote ? <textarea className="input" rows={2} maxLength={2000} value={note} onChange={(e) => setNote(e.target.value)} /> : <button className="tz-link" onClick={() => setShowNote(true)}>{t.note}</button>}
        <div className="tz-small">{t.forgot} <button className="tz-link" onClick={() => setMode("add")}>{t.addJob}</button></div>
        {warn && <div className="t-warn">{t.pick}</div>}
        <button className="tz-btn stop" disabled={pending} onClick={doOut}><Ic k="check" />{t.finish}</button>
        <button className="tz-link" onClick={reset}>{t.cancel}</button>
      </>
    );
  } else {
    body = (
      <>
        <div className="tz-sub"><span className="t-dot tz-dot" />{t.working} · <Where e={open} tag={t["other.tag"]} /></div>
        <div className="tz-timer">{dur(workedMin(open, now))}</div>
        {todays.length > 1 && <ul className="tz-day">{todays.map((e) => <li key={e.id}><b><Where e={e} tag={t["other.tag"]} /></b><span>{fmtTime(e.clock_in)} – {e.clock_out ? fmtTime(e.clock_out) : t.now}</span></li>)}</ul>}
        {open.source === "foreman" && (
          <div className="tz-small">{t.byForeman} {open.clocked_by && names[open.clocked_by] ? `(${names[open.clocked_by]}) ` : ""}· {fmtTime(open.clock_in)} · <button className="tz-link inl" onClick={() => setDisp("")}>{t.notRight}</button></div>
        )}
        {disp !== null && (
          <div className="tz-times"><input className="input" placeholder={t.disputeQ} maxLength={500} value={disp} onChange={(e) => setDisp(e.target.value)} />
            <button className="btn" disabled={pending || disp.trim().length < 3} onClick={() => { plain(dispute(open.id, disp)); setDisp(null); toast.show(t.sent); }}>{t.send}</button></div>
        )}
        <div className="tz-two">
          <button className="tz-btn mid" disabled={pending || !!open.lunch_start} onClick={() => plain(lunch(true))}><Ic k="lunch" />{t.lunchBtn}</button>
          <button className="tz-btn mid grey" onClick={() => setMode("switch")}><Ic k="swap" />{t.switchJob}</button>
        </div>
        <button className="tz-btn stop" onClick={() => setMode("out")}><Ic k="stop" />{t.out}</button>
      </>
    );
  }

  return (
    <div className="tz-wrap">
      {header}
      {crewNote}
      {(tab === "crew" ? props.unsure?.crew && !crewDown : props.unsure?.me) && (
        <div className="t-warn tz-mw" role="alert" data-unsure>
          {tab === "crew" ? t.unsureCrew : t.unsure}{" "}
          <button className="btn sm" disabled={pending} onClick={() => start(() => router.refresh())}>{t.tryAgain}</button>
        </div>
      )}
      {tab === "crew" && crewAccess ? crewPanel() : (
        <>
          <div className="h-panel tz-card">{body}</div>
          <MyWeeks entries={entries} now={now} t={t} lang={lang} />
          {agreed && <Reminders lang={lang} inAt={props.inAt ?? null} />}
        </>
      )}
    </div>
  );
}

const fmtHM = (hm: string, lang: Lang) => { const [h, m] = hm.split(":").map(Number); return `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${lang === "es" ? (h < 12 ? "a.m." : "p.m.") : h < 12 ? "AM" : "PM"}`; };

function MyWeeks({ entries, now, t, lang }: { entries: TimeEntry[]; now: number; t: T; lang: Lang }) {
  const fmtTime = (iso: string) => fmtTimeIn(iso, lang), fmtDay = (d: string) => fmtDayIn(d, lang);
  const thisWeek = mondayOf(today());
  const weeks = useMemo(() => [thisWeek, addDays(thisWeek, -7)].map((w) => {
    const list = entries.filter((e) => { const d = dayOf(e.clock_in); return d >= w && d < addDays(w, 7); }).sort((a, b) => a.clock_in.localeCompare(b.clock_in));
    return { w, list, total: list.reduce((s, e) => s + workedMin(e, now), 0) };
  }), [entries, now, thisWeek]);
  return (
    <>
      {weeks.map(({ w, list, total }) => (
        <div key={w} className="h-panel tz-weeks">
          <div className="t-head"><h2>{w === thisWeek ? t.thisWeek : t.lastWeek} <span className="faint">{fmtDay(w)} – {fmtDay(addDays(w, 6))}</span></h2><b>{dur(total)}</b></div>
          {!list.length ? <p className="muted">{t.noTime}</p> : (
            <ul className="t-list">
              {list.map((e) => (
                <li key={e.id}>
                  <div className="t-l1"><b>{fmtDay(dayOf(e.clock_in))}</b> · <Where e={e} tag={t["other.tag"]} /><span className="t-sp" />{e.out_status === "auto_closed" ? "—" : dur(workedMin(e, now))}</div>
                  <div className="faint">{fmtTime(e.clock_in)} – {e.clock_out ? fmtTime(e.clock_out) : t.now}{e.break_min ? ` · ${t.lunchTook} ${e.break_min} min` : ""}{" "}
                    {e.approved_at ? <span className="h-pill p-green">{t.approved}</span> : e.out_status === "auto_closed" ? <span className="h-pill p-amber">{t.needsCheck}</span> : e.out_status === "reported" ? <span className="h-pill p-blue">{t.waiting}</span> : null}</div>
                  {offlineTaps(e).map((o, i) => <div key={i} className="faint"><span className="h-pill p-amber">{t["offline.tag"]}</span> {o.sent ? t["offline.line"].replace("{tap}", fmtTime(o.tap)).replace("{sent}", fmtTime(o.sent)) : t["offline.lineNoSent"].replace("{tap}", fmtTime(o.tap))}</div>)}
                  {(e.work?.length > 0 || e.notes) && <div className="t-notes">{(e.work ?? []).map((k) => WORK_LABEL[lang][k] ?? k).join(", ")}{e.work?.length && e.notes ? " · " : ""}{e.notes}</div>}
                </li>
              ))}
            </ul>
          )}
        </div>
      ))}
    </>
  );
}
