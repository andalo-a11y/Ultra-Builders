"use client";
import { WORK_LABEL, csv, dayOf, download, fmtDay, fmtTime, hrs, workedMin, type TimeEntry } from "@/lib/time";
import { useT } from "@/components/I18n";
import Select from "@/components/Select";
// the CSV stays English (payroll / client files); the page uses the person's language
const did = (e: TimeEntry, lang: "en" | "es" = "en") => [(e.work ?? []).map((k) => WORK_LABEL[lang][k] ?? k).join(", "), e.notes].filter(Boolean).join(" · ");

export default function Report({ projects, project, from, to, approvedOnly, entries, names, company }: {
  projects: { id: string; name: string }[]; project: { id: string; name: string; address: string } | null; from: string; to: string;
  approvedOnly: boolean; entries: TimeEntry[]; names: Record<string, string>; company: string;
}) {
  const t = useT();
  const who = (id: string) => names[id] ?? t("off.rv.former");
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
        <label className="t-wide">{t("off.rv.job")}<Select name="p" defaultValue={project?.id ?? ""} required aria-label={t("off.rv.job")} placeholder={t("off.rp.pickJob")} options={projects.map((p) => ({ value: p.id, label: p.name }))} /></label>
        <label>{t("off.rp.from")}<input className="input" type="date" name="from" defaultValue={from} /></label>
        <label>{t("off.rp.to")}<input className="input" type="date" name="to" defaultValue={to} /></label>
        <label className="t-check"><input type="checkbox" name="all" value="1" defaultChecked={!approvedOnly} /> {t("off.rp.includeUn")}</label>
        <div className="t-wide t-row"><button className="btn primary sm">{t("off.rp.show")}</button>
          {project && entries.length > 0 && <><button type="button" className="btn sm" onClick={() => window.print()}>{t("off.rp.print")}</button><button type="button" className="btn sm" onClick={file}>{t("off.rv.csv")}</button></>}</div>
      </form>
      {project && (
        <div className="h-panel t-print">
          <h2>{project.name} — {t("off.rp.labor")}</h2>
          <p className="muted">{company} · {fmtDay(from, t.lang)} – {fmtDay(to, t.lang)}{approvedOnly ? "" : " · " + t("off.rp.includesUn")}</p>
          {!entries.length ? <p className="muted" style={{ marginTop: 10 }}>{approvedOnly ? t("off.rp.noneApproved") : t("off.rp.none")}</p> : (
            <>
              <table className="t-rep">
                <thead><tr><th>{t("off.rp.date")}</th><th>{t("off.rv.person")}</th><th>{t("off.rp.time")}</th><th className="n">{t("off.rv.hours")}</th><th>{t("off.rv.workDone")}</th></tr></thead>
                <tbody>{entries.map((e) => (
                  <tr key={e.id}><td>{fmtDay(dayOf(e.clock_in), t.lang)}</td><td>{who(e.user_id)}</td><td>{fmtTime(e.clock_in, t.lang)}–{fmtTime(e.clock_out!, t.lang)}{e.break_min ? " (" + t("off.rv.breakMin", { n: e.break_min }) + ")" : ""}</td><td className="n">{hrs(workedMin(e))}</td><td>{did(e, t.lang)}</td></tr>
                ))}</tbody>
                <tfoot>{per.map(([n, m]) => <tr key={n}><td /><td>{n}</td><td /><td className="n">{hrs(m)}</td><td /></tr>)}
                  <tr><td /><td><b>{t("off.rp.total")}</b></td><td /><td className="n"><b>{hrs(total)}</b></td><td /></tr></tfoot>
              </table>
            </>
          )}
        </div>
      )}
    </>
  );
}
