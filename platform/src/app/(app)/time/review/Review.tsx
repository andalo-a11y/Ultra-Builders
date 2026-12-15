"use client";
import Link from "next/link";
import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useToast } from "@/components/Toast";
import { WORK_LABEL, offlineTaps, addDays, csv, dayOf, download, dur, fmtDay, fmtTime, hrs, overtime, spanMin, toLocal, today, mondayOf, workedMin, type TimeEntry } from "@/lib/time";
import { accept, addEntry, approveWeek, correct, deleteEntry, setForeman } from "../actions";
import { Flag, OTHER, Where, cleanPlace, placeOk } from "../TimeClock";
import Select from "@/components/Select";
import { useT } from "@/components/I18n";
import Translated from "@/components/Translated";
import { hasKey, type Key, type T } from "@/lib/i18n";

export interface Change { entry_id: string; action: string; reason: string | null; actor_name: string | null; at: string; before: Record<string, unknown> | null; after: Record<string, unknown> | null }
type P = { id: string; name: string };
// history actions: words off.rv.act.<action> (an unknown action shows as stored)
const actionL = (t: T, a: string) => (hasKey("off.rv.act." + a) ? t(("off.rv.act." + a) as Key) : a);
const lunchMin = (e: TimeEntry) => (e.lunch_start && e.lunch_end ? Math.round((new Date(e.lunch_end).getTime() - new Date(e.lunch_start).getTime()) / 60000) : null);
// why an entry needs a look (empty = clean)
export function needs(e: TimeEntry, t: T): { text: string; tone: "red" | "amber" | "blue" }[] {
  if (e.approved_at || !e.clock_out) return [];
  const out: { text: string; tone: "red" | "amber" | "blue" }[] = [];
  if (e.out_status === "auto_closed") out.push({ text: t("off.rv.n.auto"), tone: "red" });
  if (e.checked_at) return out;
  if (e.out_status === "reported" && e.source === "worker") out.push({ text: t("off.rv.n.added"), tone: "amber" });
  else if (e.out_status === "reported") out.push({ text: t("off.rv.n.reported"), tone: "amber" });
  if (e.dispute) out.push({ text: t("off.rv.n.disputed", { text: e.dispute }), tone: "blue" });
  if (e.in_flag === "off_site" || e.out_flag === "off_site") out.push({ text: t("off.rv.n.offsite"), tone: "red" });
  if (e.in_flag === "no_location" || e.out_flag === "no_location") out.push({ text: t("off.rv.n.noloc"), tone: "amber" });
  // 0054: a tap made with no signal and sent later (the phone's time; location not checked)
  for (const o of offlineTaps(e)) out.push({ text: o.sent ? t("off.rv.n.offline", { tap: fmtTime(o.tap, t.lang), sent: fmtTime(o.sent, t.lang) }) : t("off.rv.n.offlineNoSent", { tap: fmtTime(o.tap, t.lang) }), tone: "amber" });
  if (e.lunch_answer === "none") out.push({ text: e.no_lunch_reason ? t("off.rv.n.noLunchWhy", { why: hasKey("off.rv.nl." + e.no_lunch_reason) ? t(("off.rv.nl." + e.no_lunch_reason) as Key) : e.no_lunch_reason }) : t("off.rv.n.noLunch"), tone: "amber" });
  const lm = lunchMin(e);
  if (lm !== null && lm < 30) out.push({ text: t("off.rv.n.short", { n: lm }), tone: "blue" });
  return out;
}
const km = (m: number | null) => (m == null ? "" : m < 1000 ? `${Math.round(m)} m` : `${(m / 1000).toFixed(1)} km`);

export default function Review({ week, entries, changes, people, projects, crew }: { week: string; entries: TimeEntry[]; changes: Change[]; people: P[]; projects: P[]; crew: (P & { foreman: boolean; role?: string })[] }) {
  const router = useRouter();
  const toast = useToast();
  const t = useT();
  const [pending, start] = useTransition();
  const [openP, setOpenP] = useState<string | null>(null);
  const [edit, setEdit] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const name = (id: string) => people.find((p) => p.id === id)?.name ?? t("off.rv.former");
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
      const look = list.filter((e) => needs(e, t).length).length;
      const auto = list.some((e) => e.out_status === "auto_closed");
      return { id, name: name(id), list, ot, flags, stuck, approved, look, auto, anyOpen: list.some((e) => !e.clock_out) };
    }).sort((a, b) => a.name.localeCompare(b.name));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entries, people, t]);

  const act = (fn: () => Promise<{ ok: boolean; error?: string }>, msg: string, after?: () => void) => start(async () => {
    const r = await fn();
    if (!r.ok) { toast.show(r.error ?? t("off.rv.cantSave")); return; }
    toast.show(msg); after?.(); router.refresh();
  });
  const ask = (q: string) => { const r = window.prompt(q); return r && r.trim().length >= 5 ? r.trim() : (r !== null && toast.show(t("off.rv.giveReason")), null); };

  const payroll = () => {
    const head = ["Employee", "Date", "Job", "Start", "End", "Break (min)", "Hours", "Location at clock-in", "Location at clock-out", "Approved", "Work done", "Notes", "Lunch", "No-lunch reason", "Entered by", "Status"];
    const body = [...entries].filter((e) => e.clock_out).sort((a, b) => name(a.user_id).localeCompare(name(b.user_id)) || a.clock_in.localeCompare(b.clock_in))
      .map((e) => [name(e.user_id), dayOf(e.clock_in), e.project_ref === OTHER ? `Other location (not a project): ${e.project_name}` : e.project_name, fmtTime(e.clock_in), fmtTime(e.clock_out!), e.break_min, hrs(workedMin(e)), e.in_flag, e.out_flag, e.approved_at ? "yes" : "no",
        (e.work ?? []).map((k) => WORK_LABEL.en[k] ?? k).join("; "), e.notes, e.lunch_answer === "tapped" ? `${lunchMin(e) ?? ""} min (tapped)` : e.lunch_answer ?? "", e.no_lunch_reason ?? "",
        e.source === "foreman" ? `foreman (${name(e.clocked_by ?? "")})` : e.source === "worker" ? "worker, after the fact" : e.source === "manual" ? "office" : "self",
        e.out_status === "auto_closed" ? "auto-closed, needs end time" : e.out_status === "reported" ? "worker-reported end" : ""]);
    download(`hours-${week}.csv`, csv([head, ...body]));
  };

  return (
    <>
      <div className="h-panel h-hello">
        <div style={{ flex: 1 }}><h1>{t("off.rv.title")}</h1><p>{t("off.rv.weekOf", { from: fmtDay(week, t.lang), to: fmtDay(addDays(week, 6), t.lang) })}</p></div>
        <div className="t-links">
          <Link className="btn sm" href={`/time/review?w=${addDays(week, -7)}`}>{t("off.rv.prev")}</Link>
          {week !== mondayOf(today()) && <Link className="btn sm" href="/time/review">{t("off.rv.thisWeek")}</Link>}
          <Link className="btn sm" href={`/time/review?w=${addDays(week, 7)}`}>{t("off.rv.next")}</Link>
          <button className="btn sm" onClick={payroll} disabled={!entries.length}>{t("off.rv.csv")}</button>
          <button className="btn sm primary" onClick={() => setAdding((a) => !a)}>{adding ? t("off.rv.close") : t("off.rv.add")}</button>
        </div>
      </div>

      {adding && <EntryForm people={people} projects={projects} week={week} pending={pending}
        onSave={(f) => act(() => addEntry(f.user, f.project, f.in, f.out!, f.brk, f.notes, f.reason, f.place), t("off.rv.tAdded"), () => setAdding(false))} />}

      <NeedsLook entries={entries} name={name} pending={pending}
        onAccept={(id) => act(() => accept(id), t("off.rv.tChecked"))}
        onFix={(e) => { setOpenP(e.user_id); setEdit(e.id); }} />
      {(() => {
        const clean = rows.filter((r) => !r.approved && !r.anyOpen && !r.look && r.list.some((e) => e.clock_out));
        return clean.length > 0 && (
          <div className="h-panel t-row" style={{ marginBottom: 16 }}>
            <span style={{ flex: 1 }}>{t.n("off.rv.clean", clean.length)}</span>
            <button className="btn sm primary" disabled={pending} onClick={() => start(async () => {
              let n = 0;
              for (const r of clean) { const x = await approveWeek(r.id, week, true); if (x.ok) n++; else toast.show(`${r.name}: ${x.error}`); }
              toast.show(t.n("off.rv.approvedN", n)); router.refresh();
            })}>{t("off.rv.approveClean", { n: clean.length })}</button>
          </div>
        );
      })()}

      <div className="h-panel">
        <p className="faint" style={{ marginBottom: 8 }}>{t("off.rv.otRules")}</p>
        {!rows.length ? <p className="muted">{t("off.rv.none")}</p> : (
          <div className="t-table" role="table">
            <div className="t-tr t-th" role="row"><span>{t("off.rv.person")}</span><span>{t("off.rv.hours")}</span><span>{t("off.rv.over40")}</span><span>{t("off.rv.look")}</span><span /></div>
            {rows.map((r) => (
              <div key={r.id}>
                <div className="t-tr" role="row">
                  <button className="t-name" onClick={() => setOpenP(openP === r.id ? null : r.id)} aria-expanded={openP === r.id}>{openP === r.id ? "▾" : "▸"} {r.name}</button>
                  <span>{hrs(r.ot.weekMin)}</span>
                  <span>{r.ot.overWeek ? <b className="t-bad">{hrs(r.ot.overWeek)}</b> : "—"}</span>
                  <span className="t-flags">
                    {r.stuck > 0 && <span className="h-pill p-red">{t("off.rv.never")}</span>}
                    {r.auto && <span className="h-pill p-red">{t("off.flag.auto")}</span>}
                    {r.look > 0 && <span className="h-pill p-amber">{t("off.rv.toCheck", { n: r.look })}</span>}
                    {r.anyOpen && !r.stuck && <span className="h-pill p-blue">{t("off.rv.onClock")}</span>}
                    {r.flags > 0 && <span className="h-pill p-amber">{t.n("off.rv.locFlags", r.flags)}</span>}
                    {r.ot.longDays.length > 0 && <span className="h-pill p-amber">{t("off.rv.longDay")}</span>}
                    {r.ot.longShifts.length > 0 && <span className="h-pill p-amber">{t("off.rv.longShift")}</span>}
                  </span>
                  <span>{r.approved
                    ? <button className="btn sm" disabled={pending} onClick={() => { const why = ask(t("off.rv.whyUnapprove", { name: r.name })); if (why) act(() => approveWeek(r.id, week, false, why), t("off.rv.tUnapproved")); }}>{t("off.rv.approvedUndo")}</button>
                    : <button className="btn sm primary" disabled={pending || r.stuck > 0 || r.auto || !r.list.some((e) => e.clock_out)} title={r.stuck || r.auto ? t("off.rv.fixFirst") : ""} onClick={() => act(() => approveWeek(r.id, week, true), t("off.rv.tApproved", { name: r.name }))}>{t("off.rv.approveWeek")}</button>}</span>
                </div>
                {openP === r.id && (
                  <ul className="t-list t-detail">
                    {r.list.map((e) => (
                      <li key={e.id}>
                        <div className="t-l1"><b>{fmtDay(dayOf(e.clock_in), t.lang)}</b> · <Where e={e} tag={t("time.other.tag")} /><span className="t-sp" />{dur(workedMin(e, now))}</div>
                        <div className="faint">
                          {fmtTime(e.clock_in, t.lang)} – {e.clock_out ? fmtTime(e.clock_out, t.lang) : t("off.rv.stillIn")}{e.break_min ? " · " + t("off.rv.breakMin", { n: e.break_min }) : ""}
                          {" "}{t("off.rv.in")} <Flag f={e.in_flag} /> {e.in_flag === "off_site" && t("off.rv.away", { d: km(e.in_dist_m) })}
                          {e.clock_out && <> {t("off.rv.out")} <Flag f={e.out_flag} /> {e.out_flag === "off_site" && t("off.rv.away", { d: km(e.out_dist_m) })}</>}
                          {offlineTaps(e).map((o, i) => <span key={i} className="faint"> · {o.sent ? t("off.rv.n.offline", { tap: fmtTime(o.tap, t.lang), sent: fmtTime(o.sent, t.lang) }) : t("off.rv.n.offlineNoSent", { tap: fmtTime(o.tap, t.lang) })}</span>)}
                          {spanMin(e, now) > 720 && <span className="h-pill p-amber">{t("off.rv.longShift")}</span>}
                          {e.approved_at && <span className="h-pill p-green">{t("off.rv.approved")}</span>}
                        </div>
                        {(e.work?.length > 0 || e.notes) ? <div className="t-notes">{(e.work ?? []).map((k) => WORK_LABEL[t.lang][k] ?? k).join(", ")}{e.work?.length && e.notes ? " · " : ""}{e.notes && <Translated path={"time/" + e.id} field="notes" text={e.notes} as="span" />}</div> : <div className="faint">{t("off.rv.noWork")}</div>}
                        <div className="faint">{e.source === "foreman" ? t("off.rv.byForeman", { name: name(e.clocked_by ?? "") }) : e.source === "worker" ? t("off.rv.byWorker") : ""}{e.lunch_answer === "tapped" ? " · " + t("off.rv.lunchTapped", { n: lunchMin(e) ?? "" }) : e.lunch_answer === "none" ? " · " + t("off.rv.noLunch") : e.lunch_answer ? " · " + t("off.rv.lunchAnswered", { n: e.lunch_answer }) : ""}</div>
                        {!e.approved_at && (
                          <div className="t-row">
                            <button className="btn sm" onClick={() => setEdit(edit === e.id ? null : e.id)}>{edit === e.id ? t("off.rv.close") : t("off.rv.fix")}</button>
                            <button className="btn sm ghost danger" disabled={pending} onClick={() => { const why = ask(t("off.rv.whyDelete")); if (why) act(() => deleteEntry(e.id, why), t("off.rv.tDeleted")); }}>{t("off.rv.delete")}</button>
                          </div>
                        )}
                        {edit === e.id && <EntryForm entry={e} people={people} projects={projects} week={week} pending={pending}
                          onSave={(f) => act(() => correct(e.id, f.project, f.in, f.out, f.brk, f.notes, f.reason, f.place), t("off.saved"), () => setEdit(null))} />}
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
      <Foremen crew={crew} pending={pending} onSet={(id, on) => act(() => setForeman(id, on), on ? t("off.rv.foremanOn") : t("off.rv.foremanOff"))} />
    </>
  );
}

function NeedsLook({ entries, name, pending, onAccept, onFix }: { entries: TimeEntry[]; name: (id: string) => string; pending: boolean; onAccept: (id: string) => void; onFix: (e: TimeEntry) => void }) {
  const t = useT();
  const list = entries.map((e) => ({ e, why: needs(e, t) })).filter((x) => x.why.length);
  if (!list.length) return null;
  return (
    <div className="h-panel" style={{ marginBottom: 16 }}>
      <div className="t-head"><h2>{t("off.rv.look")} <span className="faint">{list.length}</span></h2></div>
      <ul className="t-list">
        {list.map(({ e, why }) => (
          <li key={e.id} className="tz-need">
            <div className="h-rt"><b>{name(e.user_id)} · {fmtDay(dayOf(e.clock_in), t.lang)} · <Where e={e} tag={t("time.other.tag")} /></b>
              <span>{fmtTime(e.clock_in, t.lang)} – {e.clock_out ? fmtTime(e.clock_out, t.lang) : ""} · {why.map((w) => w.text).join(" · ")}</span></div>
            <span className={`h-pill p-${why[0].tone}`}>{why[0].tone === "red" ? t("off.rv.fix") : t("off.rv.check")}</span>
            {e.out_status !== "auto_closed" && <button className="btn sm" disabled={pending} onClick={() => onAccept(e.id)}>{t("off.rv.accept")}</button>}
            <button className="btn sm ghost" onClick={() => onFix(e)}>{t("off.rv.edit")}</button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Foremen({ crew, pending, onSet }: { crew: (P & { foreman: boolean; role?: string })[]; pending: boolean; onSet: (id: string, on: boolean) => void }) {
  const t = useT();
  if (!crew.length) return null;
  return (
    <details className="h-panel" style={{ marginTop: 16 }}>
      <summary><b>{t("off.rv.foremen")}</b> <span className="faint">({crew.filter((c) => c.foreman).length}) · {t("off.rv.foremenP")}</span></summary>
      <ul className="t-list">{crew.map((c) => (
        <li key={c.id} className="t-l1"><span style={{ flex: 1 }}>{c.name}{c.role && c.role !== "field" && <span className="faint"> · {t(`off.role.${c.role as "owner" | "admin" | "office"}`)}</span>}</span>
          <label className="t-check"><input type="checkbox" checked={c.foreman} disabled={pending} onChange={(ev) => onSet(c.id, ev.target.checked)} /> {t("off.rv.foreman")}</label></li>
      ))}</ul>
    </details>
  );
}

function History({ list }: { list: Change[] }) {
  const t = useT();
  const edits = list.filter((c) => c.action !== "clock_in" && c.action !== "clock_out");
  if (!edits.length) return null;
  return (
    <details className="t-hist"><summary className="faint">{t("off.rv.history", { n: edits.length })}</summary>
      <ul>{edits.map((c, i) => <li key={i} className="faint">{new Date(c.at).toLocaleString(t.lang === "es" ? "es-US" : "en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: "America/Denver" })} · {t("off.rv.actBy", { what: actionL(t, c.action), who: c.actor_name ?? t("off.rv.someone") })}{c.reason ? ` — “${c.reason}”` : ""}</li>)}</ul>
    </details>
  );
}

type Form = { user: string; project: string; place: string; in: string; out: string | null; brk: number; notes: string; reason: string };
function EntryForm({ entry, people, projects, week, pending, onSave }: { entry?: TimeEntry; people: P[]; projects: P[]; week: string; pending: boolean; onSave: (f: Form) => void }) {
  const [f, setF] = useState<Form>(() => entry
    ? { user: entry.user_id, project: entry.project_ref, place: entry.project_ref === OTHER ? entry.project_name : "", in: toLocal(entry.clock_in), out: entry.clock_out ? toLocal(entry.clock_out) : "", brk: entry.break_min, notes: entry.notes, reason: "" }
    : { user: "", project: "", place: "", in: week + "T07:00", out: week + "T15:30", brk: 30, notes: "", reason: "" });
  const t = useT();
  const set = (k: keyof Form, v: string | number) => setF((x) => ({ ...x, [k]: v }));
  const ok = (entry || f.user) && f.project && (f.project !== OTHER || placeOk(f.place)) && f.in && (entry ? true : f.out) && f.reason.trim().length >= 5 && (entry || f.notes.trim().length >= 10);
  return (
    <form className="t-form" onSubmit={(e) => { e.preventDefault(); if (ok) onSave({ ...f, out: f.out || null, place: f.project === OTHER ? cleanPlace(f.place) : "" }); }}>
      {!entry && <label>{t("off.rv.person")}<Select aria-label={t("off.rv.person")} value={f.user} onChange={(v) => set("user", v)} required placeholder={t("off.rv.pick")} options={people.map((p) => ({ value: p.id, label: p.name }))} /></label>}
      <label>{t("off.rv.job")}<Select aria-label={t("off.rv.job")} value={f.project} onChange={(v) => set("project", v)} required placeholder={t("off.rv.pick")}
        options={[...projects.map((p) => ({ value: p.id, label: p.name })), { value: OTHER, label: t("time.other.opt"), hint: t("time.other.hint") }]} /></label>
      {f.project === OTHER && <label>{t("off.rv.place")}<input className="input" maxLength={120} value={f.place} onChange={(e) => set("place", e.target.value)} placeholder={t("time.other.q")} required /></label>}
      <label>{t("off.rv.start")}<input className="input" type="datetime-local" value={f.in} onChange={(e) => set("in", e.target.value)} required /></label>
      <label>{t("off.rv.end")}<input className="input" type="datetime-local" value={f.out ?? ""} onChange={(e) => set("out", e.target.value)} required={!entry} /></label>
      <label>{t("off.rv.break")}<input className="input" type="number" min={0} max={600} value={f.brk} onChange={(e) => set("brk", Number(e.target.value) || 0)} /></label>
      <label className="t-wide">{t("off.rv.workDone")}<textarea className="input" rows={2} maxLength={2000} value={f.notes} onChange={(e) => set("notes", e.target.value)} /></label>
      <label className="t-wide">{t("off.rv.reason")} <span className="faint">{t("off.rv.reasonReq")}</span><input className="input" maxLength={500} value={f.reason} onChange={(e) => set("reason", e.target.value)} placeholder={t("off.rv.reasonPh")} /></label>
      <div className="t-wide"><button className="btn primary sm" disabled={!ok || pending}>{entry ? t("off.rv.saveFix") : t("off.rv.add")}</button></div>
    </form>
  );
}
