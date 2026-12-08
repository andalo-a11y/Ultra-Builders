"use server";
import { revalidatePath } from "next/cache";
import { supabaseServer } from "@/lib/supabase/server";
import { getCtx } from "@/lib/context";
import { NOTICE, NOTICE_ES, addDays, fromLocal } from "@/lib/time";

// Every call runs as the signed-in person; the database functions decide what is allowed
// (own clock only; corrections, approval and job pins only for owner/admin/office).
type R<T = null> = { ok: true; data: T } | { ok: false; error: string };
function friendly(m: string) {
  if (/Not allowed|permission denied|row-level/i.test(m)) return "You don’t have permission to do that.";
  if (/violates|syntax|column|relation|function/i.test(m)) return "Something went wrong saving that. Please try again.";
  return m;
}
async function call<T = null>(fn: string, args: Record<string, unknown>, paths = ["/time"]): Promise<R<T>> {
  const sb = await supabaseServer();
  const { data, error } = await sb.rpc(fn, args);
  if (error) return { ok: false, error: friendly(error.message) };
  for (const p of paths) revalidatePath(p);
  return { ok: true, data: data as T };
}
async function company() { const c = await getCtx(); if (!c.active) throw new Error("No company"); return c.active.id; }
type Loc = { lat: number; lng: number; acc: number } | null;
// "Other location" (0032): the typed place goes only with project "_other". It is sent only then, so clocking into a
// project keeps calling the functions exactly as before (and still works on a database without 0032).
const P = (project: string, place?: string | null) => (project === "_other" ? { p_place: place ?? "" } : {});

export async function agree(lang: "en" | "es" = "en") { return call("time_agree", { p_company: await company(), p_notice: lang === "es" ? NOTICE_ES : NOTICE }); }
export async function clockIn(project: string, loc: Loc, place?: string | null) {
  return call<string>("time_clock_in", { p_company: await company(), p_project: project, p_lat: loc?.lat ?? null, p_lng: loc?.lng ?? null, p_acc: loc?.acc ?? null, ...P(project, place) }, ["/time", "/home"]);
}
export async function clockOut(loc: Loc, notes: string, breakMin: number) {
  return call<string>("time_clock_out", { p_company: await company(), p_lat: loc?.lat ?? null, p_lng: loc?.lng ?? null, p_acc: loc?.acc ?? null, p_notes: notes, p_break_min: breakMin }, ["/time", "/home"]);
}
// switch jobs = clock out of this one (with its note) and straight into the next
export async function switchJob(loc: Loc, notes: string, breakMin: number, project: string) {
  const out = await clockOut(loc, notes, breakMin);
  if (!out.ok) return out;
  return clockIn(project, loc);
}

// ---- v2 (0008): lunch, switch, clock-out with work buttons, missed clock-out, forgotten job, foreman ----
const L = (loc: Loc) => ({ p_lat: loc?.lat ?? null, p_lng: loc?.lng ?? null, p_acc: loc?.acc ?? null });
type Lunch = "30" | "45" | "60" | "none" | null;
export async function setLang(lang: "en" | "es") { return call("set_my_lang", { p_lang: lang }, []); }
export async function lunch(on: boolean) { return call("time_lunch", { p_company: await company(), p_on: on }); }
export async function switchTo(project: string, loc: Loc, work: string[], notes: string, place?: string | null) {
  return call<string>("time_switch", { p_company: await company(), p_project: project, ...L(loc), p_work: work, p_notes: notes, ...P(project, place) }, ["/time", "/home"]);
}
export async function finish(loc: Loc, work: string[], notes: string, lunchAns: Lunch, why: string | null) {
  return call<string>("time_out", { p_company: await company(), ...L(loc), p_work: work, p_notes: notes, p_lunch: lunchAns, p_no_lunch_reason: why }, ["/time", "/home"]);
}
export async function setWork(entry: string, work: string[], notes: string) { return call("time_set_work", { p_entry: entry, p_work: work, p_notes: notes }); }
export async function reportOut(entry: string, outLocal: string, lunchAns: Lunch, why: string | null) {
  return call("time_report_out", { p_entry: entry, p_out: fromLocal(outLocal).toISOString(), p_lunch: lunchAns, p_no_lunch_reason: why });
}
export async function addStop(project: string, fromLoc: string, toLoc: string, work: string[], place?: string | null) {
  return call<string>("time_add_stop", { p_company: await company(), p_project: project, p_from: fromLocal(fromLoc).toISOString(), p_to: fromLocal(toLoc).toISOString(), p_work: work, ...P(project, place) });
}
export async function dispute(entry: string, text: string) { return call("time_dispute", { p_entry: entry, p_text: text }); }
export async function crewIn(project: string, users: string[], loc: Loc, place?: string | null) {
  return call<number>("time_crew_in", { p_company: await company(), p_project: project, p_users: users, ...L(loc), ...P(project, place) });
}
export async function crewOut(users: string[], loc: Loc, lunchAns: Lunch) {
  return call<number>("time_crew_out", { p_company: await company(), p_users: users, ...L(loc), p_lunch: lunchAns });
}
export async function setForeman(user: string, on: boolean) { return call("time_set_foreman", { p_company: await company(), p_user: user, p_on: on }, ["/time/review"]); }
export async function accept(entry: string) { return call("time_accept", { p_entry: entry }, ["/time/review"]); }

// ---- office ----
const at = (local: string | null) => (local ? fromLocal(local).toISOString() : null);
export async function correct(entry: string, project: string, inLocal: string, outLocal: string | null, breakMin: number, notes: string, reason: string, place?: string | null) {
  return call("time_correct", { p_entry: entry, p_project: project, p_in: at(inLocal), p_out: at(outLocal), p_break_min: breakMin, p_notes: notes, p_reason: reason, ...P(project, place) }, ["/time", "/time/review"]);
}
export async function addEntry(user: string, project: string, inLocal: string, outLocal: string, breakMin: number, notes: string, reason: string, place?: string | null) {
  return call<string>("time_add", { p_company: await company(), p_user: user, p_project: project, p_in: at(inLocal), p_out: at(outLocal), p_break_min: breakMin, p_notes: notes, p_reason: reason, ...P(project, place) }, ["/time/review"]);
}
export async function deleteEntry(entry: string, reason: string) { return call("time_delete", { p_entry: entry, p_reason: reason }, ["/time/review"]); }
export async function approveWeek(user: string, weekStart: string, on: boolean, reason?: string) {
  const from = fromLocal(weekStart + "T00:00"), end = fromLocal(addDays(weekStart, 7) + "T00:00");   // Monday to Monday, Denver time
  return call<number>("time_approve", { p_company: await company(), p_user: user, p_from: from.toISOString(), p_to: end.toISOString(), p_on: on, p_reason: reason ?? null }, ["/time/review"]);
}
export async function setSite(project: string, lat: number, lng: number, radius: number, source: "here" | "manual") {
  return call("time_set_site", { p_company: await company(), p_project: project, p_lat: lat, p_lng: lng, p_radius: radius, p_source: source }, ["/time/sites"]);
}

// ---- 0010: clock-out reminders (opt-in, this device) ----
export async function pushOn(sub: { endpoint: string; p256dh: string; auth: string }, device: string) {
  return call("push_subscribe", { p_endpoint: sub.endpoint, p_p256dh: sub.p256dh, p_auth: sub.auth, p_device: device.slice(0, 60) }, []);
}
export async function pushOff(endpoint: string) { return call("push_unsubscribe", { p_endpoint: endpoint }, []); }

// ---- 0028: morning clock-in reminder (company setting; owner / admin / office) ----
export async function saveReminders(on: boolean, at: string, days: number[]) {
  if (!/^\d{2}:\d{2}$/.test(at)) return { ok: false as const, error: "Pick a time." };
  return call("time_reminders_set", { p_company: await company(), p_on: on, p_at: at, p_days: days }, ["/time", "/time/reminders"]);
}
