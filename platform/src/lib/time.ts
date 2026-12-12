// Shared helpers for time tracking (server and browser). All days and weeks are in the company's
// time zone (America/Denver). Weeks run Monday–Sunday.
import type { SupabaseClient } from "@supabase/supabase-js";
import { TZ } from "./hub-summary";

export interface TimeEntry {
  id: string; user_id: string; project_ref: string; project_name: string;
  clock_in: string; clock_out: string | null; break_min: number; notes: string;
  in_flag: string; out_flag: string | null; in_dist_m: number | null; out_dist_m: number | null;
  in_lat: number | null; in_lng: number | null; out_lat: number | null; out_lng: number | null;
  source: string; approved_at: string | null;
  work: string[]; lunch_start: string | null; lunch_end: string | null; lunch_answer: string | null; no_lunch_reason: string | null;
  out_status: "auto_closed" | "reported" | null; clocked_by: string | null; dispute: string | null; checked_at: string | null;
  // 0054: when a tap made with no signal reached the server (in_flag / out_flag "offline"); read by withSentTimes
  in_sent_at?: string | null; out_sent_at?: string | null;
}
export const ENTRY_COLS = "id, user_id, project_ref, project_name, clock_in, clock_out, break_min, notes, in_flag, out_flag, in_dist_m, out_dist_m, in_lat, in_lng, out_lat, out_lng, source, approved_at, work, lunch_start, lunch_end, lunch_answer, no_lunch_reason, out_status, clocked_by, dispute, checked_at";

// Clock taps made offline (0054): the time they reached the server, read only for entries marked "offline", so the
// pages keep working on a database without 0054 (no entry can carry the mark there, and no new column is asked for).
export async function withSentTimes<E extends TimeEntry>(sb: SupabaseClient, entries: E[]): Promise<E[]> {
  const ids = entries.filter((e) => e.in_flag === "offline" || e.out_flag === "offline").map((e) => e.id);
  if (!ids.length) return entries;
  const { data } = await sb.from("time_entries").select("id, in_sent_at, out_sent_at").in("id", ids.slice(0, 500));
  const by = new Map(((data ?? []) as { id: string; in_sent_at: string | null; out_sent_at: string | null }[]).map((r) => [r.id, r]));
  return entries.map((e) => (by.has(e.id) ? { ...e, in_sent_at: by.get(e.id)!.in_sent_at, out_sent_at: by.get(e.id)!.out_sent_at } : e));
}
// "Recorded offline: tapped 7:02 AM, sent 9:15 AM" parts of an entry (in and/or out), for the office and the person
export function offlineTaps(e: Pick<TimeEntry, "in_flag" | "out_flag" | "clock_in" | "clock_out" | "in_sent_at" | "out_sent_at">) {
  const out: { tap: string; sent: string | null }[] = [];
  if (e.in_flag === "offline") out.push({ tap: e.clock_in, sent: e.in_sent_at ?? null });
  if (e.out_flag === "offline" && e.clock_out) out.push({ tap: e.clock_out, sent: e.out_sent_at ?? null });
  return out;
}

// work buttons (keys are what the database accepts)
export const WORK = ["framing", "concrete", "drywall", "paint", "plumbing", "electrical", "carpentry", "demo", "material", "cleanup", "other"] as const;
export const WORK_LABEL: Record<"en" | "es", Record<string, string>> = {
  en: { framing: "Framing", concrete: "Concrete", drywall: "Drywall", paint: "Paint", plumbing: "Plumbing", electrical: "Electrical", carpentry: "Carpentry", demo: "Demo", material: "Material run", cleanup: "Cleanup", other: "Other" },
  es: { framing: "Marco", concrete: "Concreto", drywall: "Tablaroca", paint: "Pintura", plumbing: "Plomería", electrical: "Eléctrico", carpentry: "Carpintería", demo: "Demolición", material: "Material", cleanup: "Limpieza", other: "Otro" },
};
export const NOTICE_ES =
  "Ultra Builders guarda tu ubicación solo en el momento en que tocas ENTRAR, SALIR o Cambiar de obra, para confirmar que estás en la obra. " +
  "No te seguimos en ningún otro momento. Tu ubicación se guarda 1 año y tus horas 3 años. " +
  "Tus horas y ubicaciones las ves tú y la oficina (dueño, administración, oficina). Si tu capataz te marca, se guarda la ubicación del teléfono del capataz.";

export const NOTICE =
  "Ultra Builders records your location only at the moment you tap Clock in, Clock out or Switch job, to confirm you were at the job site. " +
  "It is not tracked at any other time. Your location is kept for 1 year; your hours are kept for 3 years. " +
  "Your hours and locations are seen only by you and the office (owner, admin, office staff). If your foreman clocks you in or out, the foreman's phone location is recorded.";

const parts = (d: Date) => Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: TZ, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" }).formatToParts(d).map((p) => [p.type, p.value]));
// minutes the zone is ahead of UTC at that moment (Denver: -420 or -360)
function offsetMin(d: Date) { const p = parts(d); return (Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second) - Math.floor(d.getTime() / 1000) * 1000) / 60000; }
// "2026-12-03T07:30" in Denver → Date
export function fromLocal(s: string) {
  const [d, t = "00:00"] = s.split("T"); const [y, m, dd] = d.split("-").map(Number); const [hh, mi] = t.split(":").map(Number);
  const guess = Date.UTC(y, m - 1, dd, hh, mi);
  let r = new Date(guess - offsetMin(new Date(guess)) * 60000);
  r = new Date(guess - offsetMin(r) * 60000);
  return r;
}
// Date → "2026-12-03T07:30" in Denver (for <input type="datetime-local">)
export function toLocal(iso: string) { const p = parts(new Date(iso)); return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`; }
export const dayOf = (iso: string) => toLocal(iso).slice(0, 10);
export function addDays(day: string, n: number) { const d = new Date(day + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
export function mondayOf(day: string) { const d = new Date(day + "T12:00:00Z"); return addDays(day, -((d.getUTCDay() + 6) % 7)); }
export const today = () => dayOf(new Date().toISOString());

// lang: the person's language for the words (Spanish dates read "lun, 7 de dic"); English when not given
const loc = (lang?: "en" | "es") => (lang === "es" ? "es-US" : "en-US");
export const fmtTime = (iso: string, lang?: "en" | "es") => new Date(iso).toLocaleTimeString(loc(lang), { hour: "numeric", minute: "2-digit", timeZone: TZ });
export const fmtDay = (day: string, lang?: "en" | "es") => new Date(day + "T12:00:00Z").toLocaleDateString(loc(lang), { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
export const hrs = (min: number) => (min / 60).toFixed(2);
export function dur(min: number) { const h = Math.floor(min / 60), m = Math.round(min % 60); return h ? `${h}h ${String(m).padStart(2, "0")}m` : `${m}m`; }

// paid minutes of an entry (open entries count up to now)
// A shift the system closed at the cutoff counts 0 until someone says when the person really left.
export function workedMin(e: Pick<TimeEntry, "clock_in" | "clock_out" | "break_min"> & { out_status?: string | null }, now = Date.now()) {
  if (e.out_status === "auto_closed") return 0;
  const end = e.clock_out ? new Date(e.clock_out).getTime() : now;
  return Math.max(0, (end - new Date(e.clock_in).getTime()) / 60000 - (e.break_min || 0));
}
export function spanMin(e: Pick<TimeEntry, "clock_in" | "clock_out">, now = Date.now()) {
  return Math.max(0, ((e.clock_out ? new Date(e.clock_out).getTime() : now) - new Date(e.clock_in).getTime()) / 60000);
}

export const FLAG_LABEL: Record<string, string> = {
  ok: "On site", off_site: "Off site", no_location: "No location", no_pin: "No job pin", manual: "Edited by office", auto: "Auto-closed", offline: "Recorded offline",
};

// Colorado overtime triggers (COMPS Order): over 40 h in the workweek, over 12 h in a workday,
// or over 12 consecutive hours. These are flags for review, not pay calculations.
export function overtime(entries: TimeEntry[]) {
  const byDay = new Map<string, number>();
  let week = 0;
  const long: string[] = [];
  for (const e of entries) {
    const m = workedMin(e);
    week += m;
    byDay.set(dayOf(e.clock_in), (byDay.get(dayOf(e.clock_in)) ?? 0) + m);
    if (spanMin(e) > 12 * 60) long.push(e.id);
  }
  const days = [...byDay].filter(([, m]) => m > 12 * 60).map(([d]) => d);
  return { weekMin: week, overWeek: Math.max(0, week - 40 * 60), longDays: days, longShifts: long };
}

export function csv(rows: (string | number | null | undefined)[][]) {
  return rows.map((r) => r.map((v) => {
    let s = v == null ? "" : String(v);
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;   // keep spreadsheets from running it as a formula
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  }).join(",")).join("\r\n");
}
export function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a"); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
