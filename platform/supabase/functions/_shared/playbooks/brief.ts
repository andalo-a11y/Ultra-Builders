// Morning brief (spec-playbooks-next §6). Pure composer: what's today/tomorrow/this week, bills due, cards waiting,
// broken connections. Says nothing on a quiet day. Push text < 200 characters, leading with what needs a person.
import { fmtCents } from "./money.ts";

export interface BriefInput {
  today: string;                                   // YYYY-MM-DD, company time zone
  events: { date: string; time?: string | null; title: string; project: string; kind: "inspection" | "meeting" | "delivery" | "other" }[];
  deadlines: { date: string; title: string; project: string; source: string }[];
  bills: { dueDate: string; vendor: string; amountCents: number; payOnline: boolean }[];
  cards: { title: string; createdAt: string }[];
  broken: { tool: string; since: string; effect: string }[];
}
export interface Brief { quiet: boolean; push: string; sections: { title: string; lines: string[] }[] }

const addDays = (d: string, n: number) => new Date(Date.parse(d + "T00:00:00Z") + n * 86400000).toISOString().slice(0, 10);
const age = (from: string, to: string) => Math.max(0, Math.round((Date.parse(to) - Date.parse(from.slice(0, 10))) / 86400000));

export function composeBrief(x: BriefInput): Brief {
  const tomorrow = addDays(x.today, 1), weekEnd = addDays(x.today, 7);
  const today = x.events.filter((e) => e.date === x.today), tmr = x.events.filter((e) => e.date === tomorrow);
  const dl = x.deadlines.filter((d) => d.date >= x.today && d.date <= weekEnd).sort((a, b) => a.date.localeCompare(b.date));
  const overdueDl = x.deadlines.filter((d) => d.date < x.today && d.date >= addDays(x.today, -30)); // older ones live on the project, not in every brief
  const bills = x.bills.filter((b) => b.dueDate <= weekEnd).sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  const late = bills.filter((b) => b.dueDate < x.today);
  const online = bills.filter((b) => b.payOnline).reduce((a, b) => a + b.amountCents, 0);
  const ev = (e: BriefInput["events"][number]) => `${e.time ? e.time + " " : ""}${e.title} — ${e.project}`;
  const sections: Brief["sections"] = [];
  if (x.broken.length) sections.push({ title: "Needs reconnecting", lines: x.broken.map((b) => `${b.tool} disconnected ${b.since}. ${b.effect}`) });
  if (x.cards.length) sections.push({ title: "Waiting on you", lines: x.cards.map((c) => `${c.title} (${age(c.createdAt, x.today)}d)`) });
  if (overdueDl.length) sections.push({ title: "Past due", lines: overdueDl.map((d) => `${d.title} — ${d.project} (was ${d.date}; ${d.source})`) });
  if (today.length) sections.push({ title: "Today", lines: today.map(ev) });
  if (tmr.length) sections.push({ title: "Tomorrow", lines: tmr.map(ev) });
  if (dl.length) sections.push({ title: "Deadlines this week", lines: dl.map((d) => `${d.date} ${d.title} — ${d.project} (${d.source})`) });
  if (bills.length) sections.push({ title: "Bills due this week", lines: [
    ...bills.map((b) => `${b.dueDate < x.today ? "LATE " : ""}${b.dueDate} ${b.vendor} ${fmtCents(b.amountCents)}${b.payOnline ? " · pay online" : ""}`),
    ...(online ? [`Payable online: ${fmtCents(online)}`] : []) ] });
  const quiet = sections.length === 0;
  const parts: string[] = [];
  if (x.broken.length) parts.push(`${x.broken[0].tool} needs reconnecting`);
  if (x.cards.length) parts.push(`${x.cards.length} waiting on you`);
  const insp = [...today, ...tmr].filter((e) => e.kind === "inspection");
  if (insp.length) parts.push(`${insp.length} inspection${insp.length > 1 ? "s" : ""} today/tomorrow`);
  const meetings = today.filter((e) => e.kind !== "inspection");
  if (meetings.length) parts.push(`${meetings.length} on the calendar today`);
  if (overdueDl.length + dl.length) parts.push(`${overdueDl.length + dl.length} deadline${overdueDl.length + dl.length > 1 ? "s" : ""}`);
  if (late.length) parts.push(`${late.length} bill${late.length > 1 ? "s" : ""} late`);
  else if (bills.length) parts.push(`${bills.length} bill${bills.length > 1 ? "s" : ""} due`);
  let push = parts.join(" · ");
  if (push.length > 199) push = push.slice(0, 196) + "…";
  return { quiet, push, sections };
}
