// Calendar events (Google Calendar, Outlook/Graph) → one shape, and the inspection lifecycle used by Project update
// (spec-playbooks-next §4 step 4). Pure: the worker fetches; this decides. Events are written only after a person approves,
// and only to the app-created calendar (Google: calendar.app.created; Graph: an app calendar).
type Obj = Record<string, unknown>;
const s = (v: unknown) => (typeof v === "string" && v.length < 2000 ? v : null);

export interface CalEvent { id: string; title: string; start: string; end: string | null; allDay: boolean; location: string | null; status: "confirmed" | "tentative" | "cancelled"; updatedAt: string | null; source: "google" | "outlook"; appCreated: boolean }

export function normalizeGoogleEvent(e: Obj, appCalendar: boolean): CalEvent | null {
  if (!e || typeof e !== "object") return null;
  const st = e.start as Obj | undefined, en = e.end as Obj | undefined;
  const start = s(st?.dateTime) ?? s(st?.date);
  if (!s(e.id) || !start) return null;
  const status = s(e.status) === "cancelled" ? "cancelled" : s(e.status) === "tentative" ? "tentative" : "confirmed";
  return { id: s(e.id)!, title: s(e.summary) ?? "(no title)", start, end: s(en?.dateTime) ?? s(en?.date), allDay: !s(st?.dateTime),
    location: s(e.location), status, updatedAt: s(e.updated), source: "google", appCreated: appCalendar };
}

export function normalizeGraphEvent(e: Obj, appCalendar: boolean): CalEvent | null {
  if (!e || typeof e !== "object") return null;
  const st = e.start as Obj | undefined, en = e.end as Obj | undefined;
  const start = s(st?.dateTime);
  if (!s(e.id) || !start) return null;
  // Graph returns local wall time plus a timeZone name; we ask for UTC with Prefer: outlook.timezone="UTC".
  const tz = s(st?.timeZone);
  // A bare wall time in a named zone ("Eastern Standard Time") can't be placed without a zone database: refuse it
  // rather than let it be read as server-local time (all-day events have no time and are fine).
  const hasOffset = (v: string) => /[zZ]|[+-]\d\d:\d\d$/.test(v);
  const iso = (v: string | null) => (!v ? v : hasOffset(v) ? v : tz === "UTC" ? v.replace(/\.\d+$/, "") + "Z" : null);
  if (e.isAllDay !== true && iso(start) == null) return null;
  return { id: s(e.id)!, title: s(e.subject) ?? "(no title)", start: iso(start)!, end: iso(s(en?.dateTime)), allDay: e.isAllDay === true,
    location: s((e.location as Obj | undefined)?.displayName), status: e.isCancelled === true ? "cancelled" : s(e.showAs) === "tentative" ? "tentative" : "confirmed",
    updatedAt: s(e.lastModifiedDateTime), source: "outlook", appCreated: appCalendar };
}

// ---------- inspections ----------
export type InspStage = "requested" | "scheduled" | "passed" | "failed" | "partial" | "cancelled";
export interface InspectionFact { projectId: string; type: string; stage: InspStage; date: string | null; vague?: boolean; permit?: string | null; source: string; threadId?: string | null; at: string }
export interface Inspection { key: string; projectId: string; type: string; stage: InspStage; date: string | null; history: { stage: InspStage; date: string | null; source: string; at: string; threadId?: string | null }[]; editedByPerson?: boolean }

export function normType(t: string): string {
  return t.toLowerCase().replace(/\b(inspection|insp|final|rough|re-?inspection)\b/g, (m) => (/^(final|rough)$/.test(m) ? m : "")).replace(/[^a-z0-9]+/g, " ").trim();
}
const days = (a: string, b: string) => Math.abs(Date.parse(a.slice(0, 10)) - Date.parse(b.slice(0, 10))) / 86400000;

export type InspAction =
  | { kind: "create"; inspection: Inspection }
  | { kind: "update"; key: string; from: string | null; to: string | null; stage: InspStage; note: string }
  | { kind: "card"; key: string | null; text: string }
  | { kind: "none"; why: string };

/** One fact (from an email/portal notice) against the known inspections → what to propose. */
export function applyInspectionFact(known: Inspection[], f: InspectionFact): InspAction {
  const t = normType(f.type);
  const open = known.filter((k) => k.projectId === f.projectId && normType(k.type) === t);
  // same inspection: same type, and date within ±3 days, or the open one (not passed/cancelled), or same thread
  // date first, then the exact thread id (never a substring: "123" must not match "thread-1234")
  const match = open.find((k) => k.date && f.date && days(k.date, f.date) <= 3)
    ?? open.find((k) => f.threadId && k.history.some((h) => h.threadId === f.threadId))
    ?? open.find((k) => k.stage === "requested" || k.stage === "scheduled");
  if (f.vague || (!f.date && (f.stage === "scheduled"))) return { kind: "none", why: "date not specific — no event" };
  if (!match) {
    if (f.stage === "passed" || f.stage === "failed" || f.stage === "partial")
      return { kind: "card", key: null, text: `Result "${f.stage}" for a ${f.type} inspection we had no record of (${f.source}). Add it?` };
    const key = `${f.projectId}|${t}|${f.date ?? "tbd"}`;
    return { kind: "create", inspection: { key, projectId: f.projectId, type: f.type, stage: f.stage, date: f.date, history: [{ stage: f.stage, date: f.date, source: f.source, at: f.at, threadId: f.threadId ?? null }] } };
  }
  if (match.history.some((h) => h.source === f.source && h.stage === f.stage)) return { kind: "none", why: "already applied" };
  if (match.stage === "passed" && f.stage !== "passed") return { kind: "card", key: match.key, text: `${f.type} already passed on ${match.date}; new notice says ${f.stage}. Which is right?` };
  if (match.editedByPerson && f.date && match.date && f.date !== match.date)
    return { kind: "card", key: match.key, text: `You set ${f.type} for ${match.date}; ${f.source} says ${f.date}. Keep yours or use the email's?` };
  if (f.stage === "failed") return { kind: "update", key: match.key, from: match.date, to: match.date, stage: "failed",
    note: `Failed (${f.source}). Re-inspection: ${f.date && f.date !== match.date ? f.date : "no date yet — card"}` };
  if (f.date && match.date && f.date !== match.date) return { kind: "update", key: match.key, from: match.date, to: f.date, stage: f.stage, note: `Rescheduled from ${match.date} (${f.source})` };
  return { kind: "update", key: match.key, from: match.date, to: f.date ?? match.date, stage: f.stage, note: `${f.stage} (${f.source})` };
}

/** Past inspections with no result → one flag each (raised once by key). */
export function missingResults(known: Inspection[], today: string): Inspection[] {
  return known.filter((k) => k.stage === "scheduled" && k.date && k.date.slice(0, 10) < today);
}
