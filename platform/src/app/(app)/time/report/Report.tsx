"use client";
import { WORK_LABEL, csv, dayOf, download, fmtDay, fmtTime, hrs, workedMin, type TimeEntry } from "@/lib/time";
const did = (e: TimeEntry) => [(e.work ?? []).map((k) => WORK_LABEL.en[k] ?? k).join(", "), e.notes].filter(Boolean).join(" · ");

export default function Report({ projects, project, from, to, approvedOnly, entries, names, company }: {
  projects: { id: string; name: string }[]; project: { id: string; name: string; address: string } | null; from: string; to: string;
  approvedOnly: boolean; entries: TimeEntry[]; names: Record<string, string>; company: string;
}) {
  const who = (id: string) => names[id] ?? "Former member";
  const total = entries.reduce((s, e) => s + workedMin(e), 0);
  const per = Object.entries(entries.reduce<Record<string, number>>((m, e) => ({ ...m, [who(e.user_id)]: (m[who(e.user_id)] ?? 0) + workedMin(e) }), {})).sort();
  const file = () => download(`${project?.name.replace(/[^\w.-]+/g, "-") ?? "job"}-hours-${from}-to-${to}.csv`, csv([
    ["Date", "Person", "Start", "End", "Break (min)", "Hours", "Work done"],
    ...entries.map((e) => [dayOf(e.clock_in), who(e.user_id), fmtTime(e.clock_in), fmtTime(e.clock_out!), e.break_min, hrs(workedMin(e)), did(e)]),
    [], ["Total", "", "", "", "", hrs(total), ""],
  ]));
  return (
    <>
      <form className="h-panel t-form no-print" method="get">
        <label className="t-wide">Job<select className="input" name="p" defaultValue={project?.id ?? ""} required><option value="">Pick the job…</option>{projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
        <label>From<input className="input" type="date" name="from" defaultValue={from} /></label>
        <label>To<input className="input" type="date" name="to" defaultValue={to} /></label>
        <label className="t-check"><input type="checkbox" name="all" value="1" defaultChecked={!approvedOnly} /> Include hours not yet approved</label>
        <div className="t-wide t-row"><button className="btn primary sm">Show hours</button>
          {project && entries.length > 0 && <><button type="button" className="btn sm" onClick={() => window.print()}>Print / PDF</button><button type="button" className="btn sm" onClick={file}>Download CSV</button></>}</div>
      </form>
      {project && (
        <div className="h-panel t-print">
          <h2>{project.name} — labor hours</h2>
          <p className="muted">{company} · {fmtDay(from)} – {fmtDay(to)}{approvedOnly ? "" : " · includes hours not yet approved"}</p>
          {!entries.length ? <p className="muted" style={{ marginTop: 10 }}>No {approvedOnly ? "approved " : ""}hours on this job in these dates.</p> : (
            <>
              <table className="t-rep">
                <thead><tr><th>Date</th><th>Person</th><th>Time</th><th className="n">Hours</th><th>Work done</th></tr></thead>
                <tbody>{entries.map((e) => (
                  <tr key={e.id}><td>{fmtDay(dayOf(e.clock_in))}</td><td>{who(e.user_id)}</td><td>{fmtTime(e.clock_in)}–{fmtTime(e.clock_out!)}{e.break_min ? ` (${e.break_min}m break)` : ""}</td><td className="n">{hrs(workedMin(e))}</td><td>{did(e)}</td></tr>
                ))}</tbody>
                <tfoot>{per.map(([n, m]) => <tr key={n}><td /><td>{n}</td><td /><td className="n">{hrs(m)}</td><td /></tr>)}
                  <tr><td /><td><b>Total</b></td><td /><td className="n"><b>{hrs(total)}</b></td><td /></tr></tfoot>
              </table>
            </>
          )}
        </div>
      )}
    </>
  );
}
