"use client";
import Link from "next/link";
import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useToast } from "@/components/Toast";
import { addDays, csv, dayOf, download, dur, fmtDay, fmtTime, hrs, overtime, spanMin, toLocal, today, mondayOf, workedMin, type TimeEntry } from "@/lib/time";
import { addEntry, approveWeek, correct, deleteEntry } from "../actions";
import { Flag } from "../TimeClock";

export interface Change { entry_id: string; action: string; reason: string | null; actor_name: string | null; at: string; before: Record<string, unknown> | null; after: Record<string, unknown> | null }
type P = { id: string; name: string };
const ACTION: Record<string, string> = { clock_in: "Clocked in", clock_out: "Clocked out", correct: "Corrected", add: "Added by office", delete: "Deleted", approve: "Approved", unapprove: "Un-approved" };
const km = (m: number | null) => (m == null ? "" : m < 1000 ? `${Math.round(m)} m` : `${(m / 1000).toFixed(1)} km`);

export default function Review({ week, entries, changes, people, projects }: { week: string; entries: TimeEntry[]; changes: Change[]; people: P[]; projects: P[] }) {
  const router = useRouter();
  const toast = useToast();
  const [pending, start] = useTransition();
  const [openP, setOpenP] = useState<string | null>(null);
  const [edit, setEdit] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const name = (id: string) => people.find((p) => p.id === id)?.name ?? "Former member";
  const now = Date.now();

  const rows = useMemo(() => {
    const ids = [...new Set([...entries.map((e) => e.user_id)])];
    return ids.map((id) => {
      const list = entries.filter((e) => e.user_id === id);
      const done = list.filter((e) => e.clock_out);
      const ot = overtime(list);
      const flags = list.filter((e) => e.in_flag !== "ok" || (e.out_flag && e.out_flag !== "ok")).length;
      const stuck = list.filter((e) => !e.clock_out && now - new Date(e.clock_in).getTime() > 14 * 3600e3).length;
      const approved = done.length > 0 && done.every((e) => e.approved_at);
      return { id, name: name(id), list, ot, flags, stuck, approved, anyOpen: list.some((e) => !e.clock_out) };
    }).sort((a, b) => a.name.localeCompare(b.name));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entries, people]);

  const act = (fn: () => Promise<{ ok: boolean; error?: string }>, msg: string, after?: () => void) => start(async () => {
    const r = await fn();
    if (!r.ok) { toast.show(r.error ?? "Couldn’t save."); return; }
    toast.show(msg); after?.(); router.refresh();
  });
  const ask = (q: string) => { const r = window.prompt(q); return r && r.trim().length >= 5 ? r.trim() : (r !== null && toast.show("Give a reason (at least 5 characters)."), null); };

  const payroll = () => {
    const head = ["Employee", "Date", "Job", "Start", "End", "Break (min)", "Hours", "Location at clock-in", "Location at clock-out", "Approved", "Work done"];
    const body = [...entries].filter((e) => e.clock_out).sort((a, b) => name(a.user_id).localeCompare(name(b.user_id)) || a.clock_in.localeCompare(b.clock_in))
      .map((e) => [name(e.user_id), dayOf(e.clock_in), e.project_name, fmtTime(e.clock_in), fmtTime(e.clock_out!), e.break_min, hrs(workedMin(e)), e.in_flag, e.out_flag, e.approved_at ? "yes" : "no", e.notes]);
    download(`hours-${week}.csv`, csv([head, ...body]));
  };

  return (
    <>
      <div className="h-panel h-hello">
        <div style={{ flex: 1 }}><h1>Review time</h1><p>Week of {fmtDay(week)} – {fmtDay(addDays(week, 6))}</p></div>
        <div className="t-links">
          <Link className="btn sm" href={`/time/review?w=${addDays(week, -7)}`}>‹ Prev</Link>
          {week !== mondayOf(today()) && <Link className="btn sm" href="/time/review">This week</Link>}
          <Link className="btn sm" href={`/time/review?w=${addDays(week, 7)}`}>Next ›</Link>
          <button className="btn sm" onClick={payroll} disabled={!entries.length}>Download CSV</button>
          <button className="btn sm primary" onClick={() => setAdding((a) => !a)}>{adding ? "Close" : "Add time"}</button>
        </div>
      </div>

      {adding && <EntryForm people={people} projects={projects} week={week} pending={pending}
        onSave={(f) => act(() => addEntry(f.user, f.project, f.in, f.out!, f.brk, f.notes, f.reason), "Time added", () => setAdding(false))} />}

      <div className="h-panel">
        <p className="faint" style={{ marginBottom: 8 }}>Overtime flags follow Colorado’s rules: over 40 hours in the week, over 12 hours in a day, or a shift over 12 hours straight. Flags are for review; they don’t change pay.</p>
        {!rows.length ? <p className="muted">No time this week.</p> : (
          <div className="t-table" role="table">
            <div className="t-tr t-th" role="row"><span>Person</span><span>Hours</span><span>Over 40</span><span>Needs a look</span><span /></div>
            {rows.map((r) => (
              <div key={r.id}>
                <div className="t-tr" role="row">
                  <button className="t-name" onClick={() => setOpenP(openP === r.id ? null : r.id)} aria-expanded={openP === r.id}>{openP === r.id ? "▾" : "▸"} {r.name}</button>
                  <span>{hrs(r.ot.weekMin)}</span>
                  <span>{r.ot.overWeek ? <b className="t-bad">{hrs(r.ot.overWeek)}</b> : "—"}</span>
                  <span className="t-flags">
                    {r.stuck > 0 && <span className="h-pill p-red">Never clocked out</span>}
                    {r.anyOpen && !r.stuck && <span className="h-pill p-blue">On the clock</span>}
                    {r.flags > 0 && <span className="h-pill p-amber">{r.flags} location flag{r.flags > 1 ? "s" : ""}</span>}
                    {r.ot.longDays.length > 0 && <span className="h-pill p-amber">12h+ day</span>}
                    {r.ot.longShifts.length > 0 && <span className="h-pill p-amber">12h+ shift</span>}
                  </span>
                  <span>{r.approved
                    ? <button className="btn sm" disabled={pending} onClick={() => { const why = ask(`Why un-approve ${r.name}’s week?`); if (why) act(() => approveWeek(r.id, week, false, why), "Un-approved"); }}>✓ Approved · undo</button>
                    : <button className="btn sm primary" disabled={pending || r.stuck > 0 || !r.list.some((e) => e.clock_out)} title={r.stuck ? "Fix the missing clock-out first" : ""} onClick={() => act(() => approveWeek(r.id, week, true), `Approved ${r.name}’s week`)}>Approve week</button>}</span>
                </div>
                {openP === r.id && (
                  <ul className="t-list t-detail">
                    {r.list.map((e) => (
                      <li key={e.id}>
                        <div className="t-l1"><b>{fmtDay(dayOf(e.clock_in))}</b> · {e.project_name}<span className="t-sp" />{dur(workedMin(e, now))}</div>
                        <div className="faint">
                          {fmtTime(e.clock_in)} – {e.clock_out ? fmtTime(e.clock_out) : "still clocked in"}{e.break_min ? ` · ${e.break_min} min break` : ""}
                          {" "}In: <Flag f={e.in_flag} /> {e.in_flag === "off_site" && km(e.in_dist_m) + " away"}
                          {e.clock_out && <> Out: <Flag f={e.out_flag} /> {e.out_flag === "off_site" && km(e.out_dist_m) + " away"}</>}
                          {spanMin(e, now) > 720 && <span className="h-pill p-amber">12h+ shift</span>}
                          {e.approved_at && <span className="h-pill p-green">Approved</span>}
                        </div>
                        {e.notes ? <div className="t-notes">{e.notes}</div> : <div className="faint">No notes</div>}
                        {!e.approved_at && (
                          <div className="t-row">
                            <button className="btn sm" onClick={() => setEdit(edit === e.id ? null : e.id)}>{edit === e.id ? "Close" : "Fix"}</button>
                            <button className="btn sm ghost danger" disabled={pending} onClick={() => { const why = ask("Why delete this entry? (kept in history)"); if (why) act(() => deleteEntry(e.id, why), "Entry deleted"); }}>Delete</button>
                          </div>
                        )}
                        {edit === e.id && <EntryForm entry={e} people={people} projects={projects} week={week} pending={pending}
                          onSave={(f) => act(() => correct(e.id, f.project, f.in, f.out, f.brk, f.notes, f.reason), "Saved", () => setEdit(null))} />}
                        <History list={changes.filter((c) => c.entry_id === e.id)} />
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </>
  );
}

function History({ list }: { list: Change[] }) {
  const edits = list.filter((c) => c.action !== "clock_in" && c.action !== "clock_out");
  if (!edits.length) return null;
  return (
    <details className="t-hist"><summary className="faint">History ({edits.length})</summary>
      <ul>{edits.map((c, i) => <li key={i} className="faint">{new Date(c.at).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: "America/Denver" })} · {ACTION[c.action] ?? c.action} by {c.actor_name ?? "someone"}{c.reason ? ` — “${c.reason}”` : ""}</li>)}</ul>
    </details>
  );
}

type Form = { user: string; project: string; in: string; out: string | null; brk: number; notes: string; reason: string };
function EntryForm({ entry, people, projects, week, pending, onSave }: { entry?: TimeEntry; people: P[]; projects: P[]; week: string; pending: boolean; onSave: (f: Form) => void }) {
  const [f, setF] = useState<Form>(() => entry
    ? { user: entry.user_id, project: entry.project_ref, in: toLocal(entry.clock_in), out: entry.clock_out ? toLocal(entry.clock_out) : "", brk: entry.break_min, notes: entry.notes, reason: "" }
    : { user: "", project: "", in: week + "T07:00", out: week + "T15:30", brk: 30, notes: "", reason: "" });
  const set = (k: keyof Form, v: string | number) => setF((x) => ({ ...x, [k]: v }));
  const ok = (entry || f.user) && f.project && f.in && (entry ? true : f.out) && f.reason.trim().length >= 5 && (entry || f.notes.trim().length >= 10);
  return (
    <form className="t-form" onSubmit={(e) => { e.preventDefault(); if (ok) onSave({ ...f, out: f.out || null }); }}>
      {!entry && <label>Person<select className="input" value={f.user} onChange={(e) => set("user", e.target.value)} required><option value="">Pick…</option>{people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>}
      <label>Job<select className="input" value={f.project} onChange={(e) => set("project", e.target.value)} required><option value="">Pick…</option>{projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
      <label>Start<input className="input" type="datetime-local" value={f.in} onChange={(e) => set("in", e.target.value)} required /></label>
      <label>End<input className="input" type="datetime-local" value={f.out ?? ""} onChange={(e) => set("out", e.target.value)} required={!entry} /></label>
      <label>Break (min)<input className="input" type="number" min={0} max={600} value={f.brk} onChange={(e) => set("brk", Number(e.target.value) || 0)} /></label>
      <label className="t-wide">Work done<textarea className="input" rows={2} maxLength={2000} value={f.notes} onChange={(e) => set("notes", e.target.value)} /></label>
      <label className="t-wide">Reason for the change <span className="faint">(required, kept in history)</span><input className="input" maxLength={500} value={f.reason} onChange={(e) => set("reason", e.target.value)} placeholder="e.g. Forgot to clock out; confirmed with Pat by phone" /></label>
      <div className="t-wide"><button className="btn primary sm" disabled={!ok || pending}>{entry ? "Save fix" : "Add time"}</button></div>
    </form>
  );
}
