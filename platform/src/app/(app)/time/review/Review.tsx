"use client";
import Link from "next/link";
import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useToast } from "@/components/Toast";
import { WORK_LABEL, addDays, csv, dayOf, download, dur, fmtDay, fmtTime, hrs, overtime, spanMin, toLocal, today, mondayOf, workedMin, type TimeEntry } from "@/lib/time";
import { accept, addEntry, approveWeek, correct, deleteEntry, setForeman } from "../actions";
import { Flag } from "../TimeClock";

export interface Change { entry_id: string; action: string; reason: string | null; actor_name: string | null; at: string; before: Record<string, unknown> | null; after: Record<string, unknown> | null }
type P = { id: string; name: string };
const ACTION: Record<string, string> = { clock_in: "Clocked in", clock_out: "Clocked out", correct: "Corrected", add: "Added", delete: "Deleted", approve: "Approved", unapprove: "Un-approved",
  lunch: "Lunch", switch: "Switched job", auto_close: "Closed automatically at the cutoff", report: "Worker said when they left", work: "Work updated", split: "Split for a job added by the worker",
  dispute: "Disputed by the worker", accept: "Checked", foreman_in: "Clocked in by foreman", foreman_out: "Clocked out by foreman" };
const lunchMin = (e: TimeEntry) => (e.lunch_start && e.lunch_end ? Math.round((new Date(e.lunch_end).getTime() - new Date(e.lunch_start).getTime()) / 60000) : null);
// why an entry needs a look (empty = clean)
export function needs(e: TimeEntry): { text: string; tone: "red" | "amber" | "blue" }[] {
  if (e.approved_at || !e.clock_out) return [];
  const out: { text: string; tone: "red" | "amber" | "blue" }[] = [];
  if (e.out_status === "auto_closed") out.push({ text: "Never clocked out: closed automatically, needs the real end time", tone: "red" });
  if (e.checked_at) return out;
  if (e.out_status === "reported" && e.source === "worker") out.push({ text: "Job added by the worker after the fact", tone: "amber" });
  else if (e.out_status === "reported") out.push({ text: "Worker said when they left (after a missed clock-out)", tone: "amber" });
  if (e.dispute) out.push({ text: `Disputed: “${e.dispute}”`, tone: "blue" });
  if (e.in_flag === "off_site" || e.out_flag === "off_site") out.push({ text: "Clocked in or out away from the job pin", tone: "red" });
  if (e.in_flag === "no_location" || e.out_flag === "no_location") out.push({ text: "No location at a tap", tone: "amber" });
  if (e.lunch_answer === "none") out.push({ text: `No lunch${e.no_lunch_reason ? ` (${{ busy: "too busy", ate_working: "ate while working", other: "other" }[e.no_lunch_reason]})` : ""}: paid`, tone: "amber" });
  const lm = lunchMin(e);
  if (lm !== null && lm < 30) out.push({ text: `Lunch ${lm} min: under 30, counted as paid`, tone: "blue" });
  return out;
}
const km = (m: number | null) => (m == null ? "" : m < 1000 ? `${Math.round(m)} m` : `${(m / 1000).toFixed(1)} km`);

export default function Review({ week, entries, changes, people, projects, crew }: { week: string; entries: TimeEntry[]; changes: Change[]; people: P[]; projects: P[]; crew: (P & { foreman: boolean })[] }) {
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
      const look = list.filter((e) => needs(e).length).length;
      const auto = list.some((e) => e.out_status === "auto_closed");
      return { id, name: name(id), list, ot, flags, stuck, approved, look, auto, anyOpen: list.some((e) => !e.clock_out) };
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
    const head = ["Employee", "Date", "Job", "Start", "End", "Break (min)", "Hours", "Location at clock-in", "Location at clock-out", "Approved", "Work done", "Notes", "Lunch", "No-lunch reason", "Entered by", "Status"];
    const body = [...entries].filter((e) => e.clock_out).sort((a, b) => name(a.user_id).localeCompare(name(b.user_id)) || a.clock_in.localeCompare(b.clock_in))
      .map((e) => [name(e.user_id), dayOf(e.clock_in), e.project_name, fmtTime(e.clock_in), fmtTime(e.clock_out!), e.break_min, hrs(workedMin(e)), e.in_flag, e.out_flag, e.approved_at ? "yes" : "no",
        (e.work ?? []).map((k) => WORK_LABEL.en[k] ?? k).join("; "), e.notes, e.lunch_answer === "tapped" ? `${lunchMin(e) ?? ""} min (tapped)` : e.lunch_answer ?? "", e.no_lunch_reason ?? "",
        e.source === "foreman" ? `foreman (${name(e.clocked_by ?? "")})` : e.source === "worker" ? "worker, after the fact" : e.source === "manual" ? "office" : "self",
        e.out_status === "auto_closed" ? "auto-closed, needs end time" : e.out_status === "reported" ? "worker-reported end" : ""]);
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

      <NeedsLook entries={entries} name={name} pending={pending}
        onAccept={(id) => act(() => accept(id), "Checked")}
        onFix={(e) => { setOpenP(e.user_id); setEdit(e.id); }} />
      {(() => {
        const clean = rows.filter((r) => !r.approved && !r.anyOpen && !r.look && r.list.some((e) => e.clock_out));
        return clean.length > 0 && (
          <div className="h-panel t-row" style={{ marginBottom: 16 }}>
            <span style={{ flex: 1 }}>{clean.length} timesheet{clean.length > 1 ? "s" : ""} with nothing to check</span>
            <button className="btn sm primary" disabled={pending} onClick={() => start(async () => {
              let n = 0;
              for (const r of clean) { const x = await approveWeek(r.id, week, true); if (x.ok) n++; else toast.show(`${r.name}: ${x.error}`); }
              toast.show(`Approved ${n} week${n === 1 ? "" : "s"}`); router.refresh();
            })}>Approve {clean.length} clean</button>
          </div>
        );
      })()}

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
                    {r.auto && <span className="h-pill p-red">Auto-closed</span>}
                    {r.look > 0 && <span className="h-pill p-amber">{r.look} to check</span>}
                    {r.anyOpen && !r.stuck && <span className="h-pill p-blue">On the clock</span>}
                    {r.flags > 0 && <span className="h-pill p-amber">{r.flags} location flag{r.flags > 1 ? "s" : ""}</span>}
                    {r.ot.longDays.length > 0 && <span className="h-pill p-amber">12h+ day</span>}
                    {r.ot.longShifts.length > 0 && <span className="h-pill p-amber">12h+ shift</span>}
                  </span>
                  <span>{r.approved
                    ? <button className="btn sm" disabled={pending} onClick={() => { const why = ask(`Why un-approve ${r.name}’s week?`); if (why) act(() => approveWeek(r.id, week, false, why), "Un-approved"); }}>✓ Approved · undo</button>
                    : <button className="btn sm primary" disabled={pending || r.stuck > 0 || r.auto || !r.list.some((e) => e.clock_out)} title={r.stuck || r.auto ? "Fix the missing clock-out first" : ""} onClick={() => act(() => approveWeek(r.id, week, true), `Approved ${r.name}’s week`)}>Approve week</button>}</span>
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
                        {(e.work?.length > 0 || e.notes) ? <div className="t-notes">{(e.work ?? []).map((k) => WORK_LABEL.en[k] ?? k).join(", ")}{e.work?.length && e.notes ? " · " : ""}{e.notes}</div> : <div className="faint">No work noted</div>}
                        <div className="faint">{e.source === "foreman" ? `Clocked by foreman ${name(e.clocked_by ?? "")}` : e.source === "worker" ? "Added by the worker" : ""}{e.lunch_answer === "tapped" ? ` · lunch ${lunchMin(e)} min (tapped)` : e.lunch_answer === "none" ? " · no lunch" : e.lunch_answer ? ` · lunch ${e.lunch_answer} min (answered)` : ""}</div>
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
      <Foremen crew={crew} pending={pending} onSet={(id, on) => act(() => setForeman(id, on), on ? "Foreman on" : "Foreman off")} />
    </>
  );
}

function NeedsLook({ entries, name, pending, onAccept, onFix }: { entries: TimeEntry[]; name: (id: string) => string; pending: boolean; onAccept: (id: string) => void; onFix: (e: TimeEntry) => void }) {
  const list = entries.map((e) => ({ e, why: needs(e) })).filter((x) => x.why.length);
  if (!list.length) return null;
  return (
    <div className="h-panel" style={{ marginBottom: 16 }}>
      <div className="t-head"><h2>Needs a look <span className="faint">{list.length}</span></h2></div>
      <ul className="t-list">
        {list.map(({ e, why }) => (
          <li key={e.id} className="tz-need">
            <div className="h-rt"><b>{name(e.user_id)} · {fmtDay(dayOf(e.clock_in))} · {e.project_name}</b>
              <span>{fmtTime(e.clock_in)} – {e.clock_out ? fmtTime(e.clock_out) : ""} · {why.map((w) => w.text).join(" · ")}</span></div>
            <span className={`h-pill p-${why[0].tone}`}>{why[0].tone === "red" ? "Fix" : "Check"}</span>
            {e.out_status !== "auto_closed" && <button className="btn sm" disabled={pending} onClick={() => onAccept(e.id)}>Accept</button>}
            <button className="btn sm ghost" onClick={() => onFix(e)}>Edit</button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Foremen({ crew, pending, onSet }: { crew: (P & { foreman: boolean })[]; pending: boolean; onSet: (id: string, on: boolean) => void }) {
  if (!crew.length) return null;
  return (
    <details className="h-panel" style={{ marginTop: 16 }}>
      <summary><b>Foremen</b> <span className="faint">({crew.filter((c) => c.foreman).length}) · a foreman can clock field workers in and out from their phone</span></summary>
      <ul className="t-list">{crew.map((c) => (
        <li key={c.id} className="t-l1"><span style={{ flex: 1 }}>{c.name}</span>
          <label className="t-check"><input type="checkbox" checked={c.foreman} disabled={pending} onChange={(ev) => onSet(c.id, ev.target.checked)} /> Foreman</label></li>
      ))}</ul>
    </details>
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
