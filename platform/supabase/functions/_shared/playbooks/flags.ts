// Project update flags (spec-playbooks-next §4 step 5). Each flag is raised once per key (the card queue suppresses
// repeats); notice deadlines and money-at-risk flags sort first (root CLAUDE.md: flag notice deadlines at the top).
// Dates are compared as calendar days in the company's time zone; "today" comes from the system clock.
import { daysBetween } from "./text.ts";

export interface ProjectState {
  id: string; name: string;
  inspections: { key: string; type: string; date: string | null; stage: string }[];
  phases: { key: string; name: string; start: string | null; openConstraints: string[] }[];
  deadlines: { key: string; title: string; date: string; source: string; done: boolean }[];
  changeOrders: { key: string; title: string; status: "draft" | "sent" | "signed" | "rejected"; workStarted: boolean; noticeDue: string | null; noticeSent: boolean }[];
  closeoutDue: string | null; closedOut: boolean;
  estimates: { key: string; title: string; expires: string | null; status: "open" | "accepted" | "rejected" }[];
  paidSubsWithoutWaiver: { key: string; vendor: string; paidOn: string }[];
  draws: { key: string; label: string; submitted: string | null; funded: boolean }[];
}
export type FlagKind = "co_notice" | "work_without_co" | "inspection_no_result" | "deadline" | "draw_not_funded" | "constraint" | "closeout" | "estimate_expired" | "lien_waiver";
export interface Flag { key: string; kind: FlagKind; project: string; text: string; date: string | null; severity: 1 | 2 | 3 }

const ORDER: FlagKind[] = ["co_notice", "work_without_co", "draw_not_funded", "deadline", "inspection_no_result", "constraint", "lien_waiver", "closeout", "estimate_expired"];

export function projectFlags(p: ProjectState, today: string, opts: { trackLienWaivers: boolean; phaseLookaheadDays?: number; deadlineDays?: number; drawUnfundedDays?: number }): Flag[] {
  const out: Flag[] = [];
  const d = (a: string | null) => (a ? daysBetween(today, a) : NaN); // days from today until a (negative = past)
  const add = (kind: FlagKind, key: string, text: string, date: string | null, severity: Flag["severity"]) =>
    out.push({ key: `${kind}:${p.id}:${key}`, kind, project: p.name, text, date, severity });

  for (const c of p.changeOrders) {
    if (c.noticeDue && !c.noticeSent && c.status !== "signed" && c.status !== "rejected") {
      const left = d(c.noticeDue);
      if (Number.isFinite(left) && left <= 7)
        add("co_notice", c.key, left < 0 ? `NOTICE LATE: change-order notice for "${c.title}" was due ${c.noticeDue}.` : `Notice deadline: change-order notice for "${c.title}" is due ${c.noticeDue} (${left === 0 ? "today" : `in ${left} day${left > 1 ? "s" : ""}`}).`, c.noticeDue, 1);
    }
    if (c.workStarted && c.status !== "signed") add("work_without_co", c.key, `Work started on "${c.title}" without a signed change order.`, null, 1);
  }
  for (const dr of p.draws) {
    const age = dr.submitted ? -d(dr.submitted) : NaN;
    if (!dr.funded && Number.isFinite(age) && age > (opts.drawUnfundedDays ?? 30)) add("draw_not_funded", dr.key, `${dr.label} was submitted ${dr.submitted} (${age} days ago) and isn't funded yet.`, dr.submitted, 1);
  }
  for (const x of p.deadlines) {
    if (x.done) continue;
    const left = d(x.date);
    if (Number.isFinite(left) && left <= (opts.deadlineDays ?? 7)) add("deadline", x.key, left < 0 ? `Past due ${x.date}: ${x.title} (${x.source}).` : `${x.title} is due ${x.date} (${x.source}).`, x.date, left < 0 ? 1 : 2);
  }
  for (const i of p.inspections) if (i.stage === "scheduled" && i.date && d(i.date) < 0) add("inspection_no_result", i.key, `${i.type} inspection on ${i.date} has no result yet.`, i.date, 2);
  for (const ph of p.phases) {
    const left = d(ph.start);
    if (ph.openConstraints.length && Number.isFinite(left) && left >= 0 && left <= (opts.phaseLookaheadDays ?? 21))
      add("constraint", ph.key, `${ph.name} starts ${ph.start} with open items: ${ph.openConstraints.slice(0, 3).join("; ")}${ph.openConstraints.length > 3 ? ` (+${ph.openConstraints.length - 3})` : ""}.`, ph.start, 2);
  }
  if (opts.trackLienWaivers) for (const w of p.paidSubsWithoutWaiver) add("lien_waiver", w.key, `${w.vendor} was paid ${w.paidOn}; no lien waiver on file.`, w.paidOn, 3);
  if (p.closeoutDue && !p.closedOut && d(p.closeoutDue) < 0) add("closeout", "closeout", `Closeout was due ${p.closeoutDue}.`, p.closeoutDue, 3);
  for (const e of p.estimates) if (e.status === "open" && e.expires && d(e.expires) < 0) add("estimate_expired", e.key, `Estimate "${e.title}" expired ${e.expires} and is still open.`, e.expires, 3);
  return out.sort((a, b) => a.severity - b.severity || ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind) || (a.date ?? "").localeCompare(b.date ?? ""));
}
