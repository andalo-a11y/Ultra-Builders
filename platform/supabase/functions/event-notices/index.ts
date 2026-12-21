// Supabase Edge Function: event-notices (migration 0057, plan docs/plans/event-invites.md, owner OK 2026-12-17).
//
// POST (pg_cron, every 5 minutes): claims the due notices (public.event_notices_claim marks them "sending", so a repeat
// call sends nothing twice), emails each one through Resend, and reports back (public.event_notices_done; a failure is
// tried again in 10 minutes, at most 3 times). Kinds: added, changed, removed, cancelled (with an "Add to calendar" /
// calendar-update .ics), and the reminders day_before (5 pm), morning (7 am) and hour_before.
// What an email holds: the event's title, day and time, place (the event's location or the project address), the
// project name, who it is from, and for our staff a link to the Hub calendar. Never the event's notes, money, or the
// other people on the event (owner 2026-12-17: subs only need to know there is an event).
//
// Reads from Supabase's own settings (never from code):
//   SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY  (provided by Supabase)
//   RESEND_API_KEY                          (function secret the owner sets; sending access only)
//   EVENT_EMAIL_FROM      optional, default "Ultra Builders <admin@mail.ultrabuildersllc.com>" (owner 2026-12-17: from admin@; mail.ultrabuildersllc.com is the domain verified in Resend, replies go to admin@ultrabuildersllc.com)
//   EVENT_EMAIL_REPLY_TO  optional, default admin@ultrabuildersllc.com
//   SITE_URL              optional, default https://ultra-builders-app.netlify.app (the staff link)
//   RESEND_API_URL        optional, rehearsal only: a fake mail server on the local test stack
// Deploy with "Verify JWT" OFF: the schedule calls it without a login; the call only sends what is due (idempotent).
// Logs hold counts only: no addresses, names or event titles.

export type Notice = {
  id: number; kind: string; to: string; name: string; recipient: "staff" | "sub"; company: string; uid?: string;
  title: string; date: string | null; time: string; endDate: string; location: string; project: string; address: string; link: string;
  stamp?: string; seq?: number;   // 0058: the notice's own time, the same on every retry (R6-08)
};

const clean = (s: unknown, n = 200) => String(s ?? "").replace(/[\u0000-\u001f\u007f-\u009f]/g, " ").replace(/\s+/g, " ").trim().slice(0, n);
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
const okDate = (d: unknown): d is string => typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d);
const okTime = (t: unknown): t is string => typeof t === "string" && /^\d{2}:\d{2}$/.test(t);

export function dayText(d: string | null): string {
  if (!okDate(d)) return "";
  return new Date(d + "T12:00:00Z").toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
}
export function timeText(t: string): string {
  if (!okTime(t)) return "";
  const [h, m] = t.split(":").map(Number);
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${h < 12 ? "am" : "pm"}`;
}

export function subjectFor(n: Notice): string {
  const t = clean(n.title, 120) || "Event", day = dayText(n.date), at = timeText(n.time);
  const when = day + (at ? " at " + at : "");
  switch (n.kind) {
    case "added": return `You're on the schedule: ${t} – ${when}`;
    case "changed": return `Updated: ${t} is now ${when}`;
    case "cancelled": return `Cancelled: ${t} on ${day}`;
    case "removed": return `You're no longer on: ${t} on ${day}`;
    case "day_before": return `Tomorrow: ${t}${at ? " at " + at : ""}`;
    case "morning": return `Today: ${t}`;
    case "hour_before": return `In 1 hour: ${t} at ${at}`;
    default: return t;
  }
}

const LEAD: Record<string, string> = {
  added: "has added you to this event:", changed: "has changed the time of this event:", cancelled: "has cancelled this event:",
  removed: "has taken you off this event (you're no longer needed):", day_before: "reminder: this event is tomorrow.",
  morning: "reminder: this event is today.", hour_before: "reminder: this event starts in 1 hour.",
};

export function bodyFor(n: Notice, site: string): { text: string; html: string } {
  const company = clean(n.company, 120) || "Ultra Builders", t = clean(n.title, 200) || "Event";
  const day = dayText(n.date), at = timeText(n.time), end = okDate(n.endDate) && n.endDate !== n.date ? dayText(n.endDate) : "";
  const where = clean(n.location, 200) || clean(n.address, 200);
  const rows: [string, string][] = [["Event", t], ["When", day + (at ? ", " + at : "") + (end ? " to " + end : "")]];
  if (where) rows.push(["Where", where]);
  if (clean(n.project)) rows.push(["Job", clean(n.project)]);
  const hello = n.recipient === "staff" && clean(n.name, 80) ? `Hi ${clean(n.name, 80).split(" ")[0]},` : "Hello,";
  const lead = `${company} ${LEAD[n.kind] ?? "event update:"}`;
  const link = n.recipient === "staff" && n.link ? site.replace(/\/$/, "") + (n.link.startsWith("/") ? n.link : "/hub#calendar") : "";
  const foot = `You got this because ${company} added you to a job event. Questions? Just reply to this email. Reply STOP and we'll take you off event emails.`;
  const text = [hello, "", lead, "", ...rows.map(([k, v]) => `${k}: ${v}`), ...(link ? ["", "Open the calendar: " + link] : []), "", foot].join("\n");
  const html = `<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;color:#1a1a1a;line-height:1.5">` +
    `<p>${esc(hello)}</p><p>${esc(lead)}</p><table style="border-collapse:collapse">` +
    rows.map(([k, v]) => `<tr><td style="padding:2px 14px 2px 0;color:#666">${esc(k)}</td><td style="padding:2px 0"><b>${esc(v)}</b></td></tr>`).join("") +
    `</table>` + (link ? `<p><a href="${esc(link)}">Open the calendar</a></p>` : "") +
    `<p style="color:#777;font-size:12.5px;margin-top:24px">${esc(foot)}</p></div>`;
  return { text, html };
}

// iCalendar (RFC 5545): an invite for added / changed, a cancel for cancelled / removed; reminders carry none
const icsEsc = (s: string) => s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
function fold(line: string): string {
  const out: string[] = []; let s = line;
  while (s.length > 74) { out.push(s.slice(0, 74)); s = " " + s.slice(74); }
  out.push(s); return out.join("\r\n");
}
const ymd = (d: string) => d.replace(/-/g, "");
const nextDay = (d: string) => new Date(Date.parse(d + "T12:00:00Z") + 864e5).toISOString().slice(0, 10);
export function icsFor(n: Notice, now = new Date()): string | null {
  if (!["added", "changed", "cancelled", "removed"].includes(n.kind) || !okDate(n.date)) return null;
  const cancel = n.kind === "cancelled" || n.kind === "removed";
  // R6-08: DTSTAMP and SEQUENCE come from the notice (made by the database when the change happened), so a retry of the
  // same notice is byte-for-byte the same email and a later change always has a higher SEQUENCE. Before 0058 is run the
  // claim has no stamp, and the send time is used as before.
  const stamp = /^\d{8}T\d{6}Z$/.test(String(n.stamp || "")) ? String(n.stamp) : now.toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z");
  const seq = Number.isSafeInteger(n.seq) && (n.seq as number) >= 0 ? (n.seq as number) : Math.floor(now.getTime() / 1000);
  const where = clean(n.location, 200) || clean(n.address, 200);
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Ultra Builders//Project Hub//EN", `METHOD:${cancel ? "CANCEL" : "PUBLISH"}`, "BEGIN:VEVENT",
    `UID:${clean(n.uid, 80) || "notice-" + n.id}@ultrabuilders-hub`, `DTSTAMP:${stamp}`, `SEQUENCE:${seq}`];
  if (okTime(n.time)) {
    const [h, m] = n.time.split(":").map(Number), eh = Math.min(h + 1, 23);
    lines.push(`DTSTART;TZID=America/Denver:${ymd(n.date)}T${n.time.replace(":", "")}00`,
      `DTEND;TZID=America/Denver:${ymd(n.date)}T${String(eh).padStart(2, "0")}${String(eh === h ? 59 : m).padStart(2, "0")}00`);
  } else {
    const last = okDate(n.endDate) && n.endDate > n.date ? n.endDate : n.date;
    lines.push(`DTSTART;VALUE=DATE:${ymd(n.date)}`, `DTEND;VALUE=DATE:${ymd(nextDay(last))}`);
  }
  lines.push(`SUMMARY:${icsEsc(clean(n.title, 200) || "Event")}`);
  if (where) lines.push(`LOCATION:${icsEsc(where)}`);
  if (cancel) lines.push("STATUS:CANCELLED");
  lines.push("END:VEVENT", "END:VCALENDAR");
  return lines.map(fold).join("\r\n") + "\r\n";
}

const b64 = (s: string) => { const b = new TextEncoder().encode(s); let x = ""; for (const c of b) x += String.fromCharCode(c); return btoa(x); };
export function resendPayload(n: Notice, o: { from: string; replyTo: string; site: string }) {
  const { text, html } = bodyFor(n, o.site), ics = icsFor(n);
  return {
    from: o.from, to: [n.to], reply_to: o.replyTo, subject: subjectFor(n), text, html,
    ...(ics ? { attachments: [{ filename: n.kind === "cancelled" || n.kind === "removed" ? "cancelled.ics" : "event.ics", content: b64(ics), content_type: "text/calendar" }] } : {}),
  };
}

// ---- sending a claimed batch (R6-08) ----
// One email at a time (Resend allows a few a second). Each request has its own time limit; no new email is started once
// the run's time budget is used up, and those rows are handed back untried (requeue). Every result is reported as soon as
// it is known, so a run cut short loses nothing it already sent. A 409 from Resend means a request with this notice's
// idempotency key was already accepted (an earlier try whose result was lost): counted as sent, never sent twice.
export type SendDeps = { send: (n: Notice, signal: AbortSignal) => Promise<{ status: number }>; done: (r: Result[]) => Promise<unknown>;
  now?: () => number; perRequestMs?: number; budgetMs?: number };
export type Result = { id: number; ok: boolean; error?: string; requeue?: boolean };
export async function sendBatch(due: Notice[], d: SendDeps) {
  const now = d.now ?? (() => Date.now()), t0 = now(), per = d.perRequestMs ?? 10_000, budget = d.budgetMs ?? 90_000;
  const all: Result[] = []; let ackFailed = 0;
  const report = async (r: Result[]) => { all.push(...r); try { await d.done(r); } catch { ackFailed += r.length; } };   // a lost report: the row is retried after 15 min with the same key
  for (let i = 0; i < due.length; i++) {
    const n = due[i];
    if (now() - t0 + per > budget) { await report(due.slice(i).map((x) => ({ id: x.id, ok: false, requeue: true, error: "not tried: out of time" }))); break; }
    const ac = new AbortController(), timer = setTimeout(() => ac.abort(), per);
    let res: Result;
    try {
      const r = await d.send(n, ac.signal);
      res = r.status >= 200 && r.status < 300 ? { id: n.id, ok: true } : r.status === 409 ? { id: n.id, ok: true, error: "already accepted (409)" } : { id: n.id, ok: false, error: `resend ${r.status}` };
    } catch (e) { res = { id: n.id, ok: false, error: (ac.signal.aborted ? "timed out: " : "network: ") + String((e as Error)?.message ?? e).slice(0, 120) }; }
    finally { clearTimeout(timer); }
    await report([res]);
  }
  const sent = all.filter((x) => x.ok).length, requeued = all.filter((x) => x.requeue).length;
  return { due: due.length, sent, failed: all.length - sent - requeued, requeued, ackFailed };
}

declare const Deno: { env: { get(k: string): string | undefined }; serve(h: (r: Request) => Response | Promise<Response>): void } | undefined;
if (typeof Deno !== "undefined") {
  const env = (k: string) => Deno!.env.get(k) ?? "";
  Deno.serve(async (req) => {
    if (req.method !== "POST") return new Response("Method not allowed", { status: 405 });
    const apiKey = env("RESEND_API_KEY");
    if (!apiKey) return Response.json({ error: "RESEND_API_KEY not set" }, { status: 503 });   // nothing claimed: no notice is lost
    const url = env("SUPABASE_URL"), key = env("SUPABASE_SERVICE_ROLE_KEY");
    const h: Record<string, string> = { apikey: key, "Content-Type": "application/json", ...(key.startsWith("eyJ") ? { Authorization: `Bearer ${key}` } : {}) };
    const rpc = async (fn: string, args: unknown) => {
      const r = await fetch(`${url}/rest/v1/rpc/${fn}`, { method: "POST", headers: h, body: JSON.stringify(args) });
      if (!r.ok) throw new Error(`${fn} ${r.status}`);
      return r.json();
    };
    const o = { from: env("EVENT_EMAIL_FROM") || "Ultra Builders <admin@mail.ultrabuildersllc.com>", replyTo: env("EVENT_EMAIL_REPLY_TO") || "admin@ultrabuildersllc.com",
      site: env("SITE_URL") || "https://ultra-builders-app.netlify.app" };
    const api = env("RESEND_API_URL") || "https://api.resend.com/emails";
    const due = (await rpc("event_notices_claim", { p_limit: 50 })) as Notice[];
    const out = await sendBatch(due, {
      send: (n, signal) => fetch(api, { method: "POST", signal, headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json", "Idempotency-Key": `event-notice-${n.id}` },
        body: JSON.stringify(resendPayload(n, o)) }),
      done: (r) => rpc("event_notices_done", { p_results: r }),
    });
    console.log(JSON.stringify(out));
    return Response.json(out);
  });
}
