"use client";
import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useToast } from "@/components/Toast";
import { FLAG_LABEL, NOTICE, addDays, dayOf, dur, fmtDay, fmtTime, mondayOf, today, workedMin, type TimeEntry } from "@/lib/time";
import { agree, clockIn, clockOut, switchJob } from "./actions";

type Proj = { id: string; name: string; pinned: boolean };
type Loc = { lat: number; lng: number; acc: number } | null;

// One location reading, only when the button is tapped. Never watched or repeated.
export function getLocation(): Promise<{ loc: Loc; why?: string }> {
  return new Promise((done) => {
    if (!("geolocation" in navigator)) return done({ loc: null, why: "This browser can’t share location." });
    navigator.geolocation.getCurrentPosition(
      (p) => done({ loc: { lat: p.coords.latitude, lng: p.coords.longitude, acc: Math.round(p.coords.accuracy) } }),
      (e) => done({ loc: null, why: e.code === 1 ? "Location is turned off for this site. Allow it in your browser settings." : "Couldn’t get a location fix." }),
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 },
    );
  });
}

export function Flag({ f }: { f: string | null }) {
  if (!f) return null;
  const cls = f === "ok" ? "p-green" : f === "manual" ? "p-blue" : "p-amber";
  return <span className={`h-pill ${cls}`}>{FLAG_LABEL[f] ?? f}</span>;
}

export default function TimeClock({ agreed: agreedAtLoad, entries, projects }: { agreed: boolean; entries: TimeEntry[]; projects: Proj[] }) {
  const router = useRouter();
  const toast = useToast();
  const [pending, start] = useTransition();
  const [busy, setBusy] = useState("");
  const [now, setNow] = useState(() => Date.now());
  const open = entries.find((e) => !e.clock_out) ?? null;
  const [project, setProject] = useState("");
  const [notes, setNotes] = useState("");
  const [brk, setBrk] = useState(0);
  const [noLoc, setNoLoc] = useState<string | null>(null);   // why location failed; offer to go on without it
  const [switching, setSwitching] = useState(false);
  const [agreed, setAgreed] = useState(agreedAtLoad);

  useEffect(() => { try { const p = localStorage.getItem("ub:time-project"); if (p && projects.some((x) => x.id === p)) setProject(p); } catch { /* ok */ } }, [projects]);
  useEffect(() => { if (!open) return; const t = setInterval(() => setNow(Date.now()), 30000); return () => clearInterval(t); }, [open]);

  const run = (label: string, fn: (loc: Loc) => Promise<{ ok: boolean; error?: string }>, allowNoLoc = false) => {
    setBusy(label);
    start(async () => {
      const { loc, why } = await getLocation();
      if (!loc && !allowNoLoc) { setNoLoc(why ?? "No location."); setBusy(""); return; }
      const r = await fn(loc);
      setBusy("");
      if (!r.ok) { toast.show(r.error ?? "Couldn’t save."); return; }
      setNoLoc(null); setNotes(""); setBrk(0); setSwitching(false);
      toast.show(label === "in" ? "Clocked in" : label === "out" ? "Clocked out" : "Switched job");
      router.refresh();
    });
  };
  const pick = (v: string) => { setProject(v); try { localStorage.setItem("ub:time-project", v); } catch { /* ok */ } };
  const notesOk = notes.trim().length >= 10;

  if (!agreed) {
    return (
      <div className="h-panel t-card">
        <h2>Before you clock in</h2>
        <p style={{ margin: "8px 0 14px" }}>{NOTICE}</p>
        <button className="btn primary" disabled={pending} onClick={() => start(async () => { const r = await agree(); if (!r.ok) toast.show(r.error); else { setAgreed(true); router.refresh(); } })}>I understand</button>
      </div>
    );
  }

  const doIn = (withoutLoc = false) => { if (!project) { toast.show("Pick the job first."); return; } run("in", (loc) => clockIn(project, loc), withoutLoc); };
  const doOut = (withoutLoc = false) => { if (!notesOk) { toast.show("Write what you did (a few words)."); return; } run(switching ? "switch" : "out", (loc) => (switching ? switchJob(loc, notes, brk, project) : clockOut(loc, notes, brk)), withoutLoc); };

  return (
    <>
      <div className="h-panel t-card">
        {!open ? (
          <>
            <h2>You’re not clocked in</h2>
            <label className="t-lbl" htmlFor="t-proj">Job</label>
            <select id="t-proj" className="input" value={project} onChange={(e) => pick(e.target.value)}>
              <option value="">Pick the job…</option>
              {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
            <button className="btn primary t-big" disabled={pending} onClick={() => doIn()}>{busy === "in" ? "Getting location…" : "Clock in"}</button>
          </>
        ) : (
          <>
            <div className="t-on"><span className="t-dot" />On the clock · <b>{open.project_name}</b></div>
            <div className="t-timer">{dur(workedMin(open, now))}</div>
            <p className="muted">Since {fmtTime(open.clock_in)} {dayOf(open.clock_in) !== today() && `(${fmtDay(dayOf(open.clock_in))})`} <Flag f={open.in_flag} /></p>
            <label className="t-lbl" htmlFor="t-notes">What did you do? <span className="faint">(required)</span></label>
            <textarea id="t-notes" className="input" rows={3} maxLength={2000} placeholder="e.g. Framed north wall, set 2 headers, cleaned up" value={notes} onChange={(e) => setNotes(e.target.value)} />
            <div className="t-row">
              <label className="t-lbl" htmlFor="t-break">Unpaid break</label>
              <select id="t-break" className="input" value={brk} onChange={(e) => setBrk(Number(e.target.value))}>
                {[0, 15, 30, 45, 60, 90].map((m) => <option key={m} value={m}>{m ? `${m} min` : "None"}</option>)}
              </select>
            </div>
            {switching && (
              <>
                <label className="t-lbl" htmlFor="t-next">Switch to</label>
                <select id="t-next" className="input" value={project} onChange={(e) => pick(e.target.value)}>
                  <option value="">Pick the next job…</option>
                  {projects.filter((p) => p.id !== open.project_ref).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
              </>
            )}
            <div className="t-row">
              <button className="btn primary t-big" disabled={pending || !notesOk || (switching && (!project || project === open.project_ref))} onClick={() => doOut()}>
                {busy ? "Getting location…" : switching ? "Clock out & switch" : "Clock out"}
              </button>
              <button className="btn" disabled={pending} onClick={() => { setSwitching((s) => !s); if (!switching) setProject(""); }}>{switching ? "Cancel switch" : "Switch job"}</button>
            </div>
          </>
        )}
        {noLoc && (
          <div className="t-warn" role="alert">
            <b>No location.</b> {noLoc}
            <div className="t-row"><button className="btn sm" onClick={() => (open ? doOut(true) : doIn(true))}>Continue without location</button><button className="btn sm ghost" onClick={() => setNoLoc(null)}>Try again</button></div>
            <span className="faint">The office will see this entry marked “No location”.</span>
          </div>
        )}
      </div>
      <MyWeeks entries={entries} now={now} />
    </>
  );
}

function MyWeeks({ entries, now }: { entries: TimeEntry[]; now: number }) {
  const thisWeek = mondayOf(today());
  const weeks = useMemo(() => [thisWeek, addDays(thisWeek, -7)].map((w) => {
    const list = entries.filter((e) => { const d = dayOf(e.clock_in); return d >= w && d < addDays(w, 7); }).sort((a, b) => a.clock_in.localeCompare(b.clock_in));
    return { w, list, total: list.reduce((s, e) => s + workedMin(e, now), 0) };
  }), [entries, now, thisWeek]);
  return (
    <>
      {weeks.map(({ w, list, total }) => (
        <div key={w} className="h-panel">
          <div className="t-head"><h2>{w === thisWeek ? "This week" : "Last week"} <span className="faint">{fmtDay(w)} – {fmtDay(addDays(w, 6))}</span></h2><b>{dur(total)}</b></div>
          {!list.length ? <p className="muted">No time yet.</p> : (
            <ul className="t-list">
              {list.map((e) => (
                <li key={e.id}>
                  <div className="t-l1"><b>{fmtDay(dayOf(e.clock_in))}</b> · {e.project_name}<span className="t-sp" />{dur(workedMin(e, now))}</div>
                  <div className="faint">{fmtTime(e.clock_in)} – {e.clock_out ? fmtTime(e.clock_out) : "now"}{e.break_min ? ` · ${e.break_min} min break` : ""} <Flag f={e.in_flag} /> {e.approved_at && <span className="h-pill p-green">Approved</span>}</div>
                  {e.notes && <div className="t-notes">{e.notes}</div>}
                </li>
              ))}
            </ul>
          )}
        </div>
      ))}
    </>
  );
}
