// Supabase Edge Function: event-notices (migration 0057, plan docs/plans/event-invites.md, owner OK 2026-12-17).
//
// POST (pg_cron, every 5 minutes): claims the due notices one at a time (public.event_notices_claim marks each "sending", so
// a repeat call sends nothing twice), emails it through Resend, and reports back (public.event_notices_done; a failure is
// tried again in 10 minutes, at most 3 times; one that can't succeed is closed with Resend's reason). Kinds: added, changed, removed, cancelled (with an "Add to calendar" /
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

// ---- one run (Codex R6-08, R7-04, R7-05, R7-06) ----
// One notice at a time: claim it, send it, save the result, then claim the next. So who may get it, opt-outs, a cancelled
// event and a newer notice are checked by the database moments before each send, and a run cut short leaves the rest
// queued and untouched. Every call (claim, send, save) has its own time limit, and a new notice is only started when its
// worst case still fits in the run's budget.
//
// The idempotency key is the notice's id plus a fingerprint of the exact email. A retry of the same email has the same key,
// so Resend answers with the first result and sends nothing again (it keeps keys 24 hours). If the event, address or
// project changed in between, the email is a different one with a different key: the current facts go to the current
// address, and an old email is never repeated. No copy of the email or address is kept to do this.
export type Reply = { status: number; name?: string; message?: string; retryAfterMs?: number };
export type Result = { id: number; ok: boolean; error?: string; requeue?: boolean; final?: boolean };
export type RunDeps = {
  claim: (signal: AbortSignal) => Promise<Notice[]>;   // at most one due notice; an empty list = nothing due
  payload: (n: Notice) => unknown;
  send: (body: string, key: string, signal: AbortSignal) => Promise<Reply>;
  done: (r: Result[], signal: AbortSignal) => Promise<unknown>;
  now?: () => number; sleep?: (ms: number) => Promise<void>; sendMs?: number; rpcMs?: number; budgetMs?: number; max?: number;
};

export async function idemKey(n: Notice, body: string): Promise<string> {
  // before 0058 is run the claim gives no stamp, so the calendar file (and the fingerprint) differs per try: use the id alone
  if (!n.stamp) return `event-notice-${n.id}`;
  const h = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(body)));
  return `event-notice-${n.id}-${Array.from(h.slice(0, 16), (b) => b.toString(16).padStart(2, "0")).join("")}`;
}
/** Runs f with a time limit that holds even when f ignores the abort signal. */
export async function within<T>(ms: number, f: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const ac = new AbortController(); let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([f(ac.signal), new Promise<never>((_, no) => { timer = setTimeout(() => { no(new Error(`timed out after ${ms} ms`)); ac.abort(); }, ms); })]);
  } finally { clearTimeout(timer); }
}
/** Resend's error text can quote an address; none is stored (DATA-MAP: the queue holds no email addresses). */
const noAddress = (s: unknown) => clean(s, 400).replace(/[^\s<>()"',;]+@[^\s<>()"',;]+/g, "(address)").slice(0, 200);

/** What Resend's answer means (https://resend.com/docs/api-reference/errors, read 2026-12-23). Only a 2xx is a sent email.
 *  again: worth another try in this run; final: trying again can't help; requeue + stop: our account or key, not this
 *  notice, so it keeps its tries and the run ends. */
export function verdict(r: Reply): { ok?: true; again?: boolean; final?: boolean; stop?: boolean; error?: string } {
  if (r.status >= 200 && r.status < 300) return { ok: true };
  const name = clean(r.name, 60), msg = noAddress(r.message), error = `resend ${r.status}${name ? " " + name : ""}${msg ? ": " + msg : ""}`;
  if (r.status === 409 && name === "concurrent_idempotent_requests") return { again: true, error };   // the first request is still running: outcome not known yet
  if (r.status === 409 && name === "invalid_idempotent_request") return { final: true, error };       // key used for another email: this one was NOT accepted
  if (r.status === 429 && /quota/.test(name)) return { stop: true, error };
  if (r.status === 429) return { again: true, error };
  // our key, sending domain or "from" address: no notice can go until that is fixed
  if (r.status === 401 || r.status === 403 || /api[ _]?key|domain[^.]*not verified|\bfrom\b[^.]*(?:field|address)/i.test(`${name} ${msg}`)) return { stop: true, error };
  if (r.status === 400 || r.status === 422) return { final: true, error };
  return { error };   // other 409, 5xx: tried again later, at most 3 times
}

export async function runNotices(d: RunDeps) {
  const now = d.now ?? (() => Date.now()), sleep = d.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const sendMs = d.sendMs ?? 10_000, rpcMs = d.rpcMs ?? 5_000, budget = d.budgetMs ?? 90_000, max = d.max ?? 50, t0 = now();
  const fits = (ms: number) => now() - t0 + ms <= budget;
  const out = { due: 0, sent: 0, failed: 0, requeued: 0, ackFailed: 0, stopped: "" };
  while (out.due < max) {
    if (!fits(rpcMs + sendMs + 2 * rpcMs)) { out.stopped = "out of time"; break; }   // the rest stay queued, never claimed
    let n: Notice | undefined;
    // a claim whose answer is lost may have marked one notice "sending": the database hands it out again after 15 minutes
    try { n = (await within(rpcMs, d.claim))[0]; } catch { out.stopped = "claim failed"; break; }
    if (!n) break;
    out.due++;
    let res: Result, stop = false;
    try {
      const body = JSON.stringify(d.payload(n)), key = await idemKey(n, body);
      for (let i = 1; ; i++) {
        const r = await within(sendMs, (signal) => d.send(body, key, signal)), v = verdict(r), wait = Math.min(Math.max(r.retryAfterMs ?? 0, 1000 * i), 5000);
        if (v.again && i < 3 && fits(wait + sendMs + 2 * rpcMs)) { await sleep(wait); continue; }
        stop = !!v.stop;
        res = v.ok ? { id: n.id, ok: true } : { id: n.id, ok: false, error: v.error, ...(v.final ? { final: true } : {}), ...(v.stop ? { requeue: true } : {}) };
        break;
      }
    } catch (e) {   // no answer: it may or may not have been accepted; the retry has the same key while nothing changed
      const m = noAddress((e as Error)?.message ?? e);
      res = { id: n.id, ok: false, error: (/^timed out/.test(m) ? "" : "network: ") + m };
    }
    if (res.ok) out.sent++; else if (res.requeue) out.requeued++; else out.failed++;
    // save the result, twice if needed (saving again changes nothing: only a "sending" row is updated). Still lost: stop,
    // so nothing more is sent that can't be recorded; the row is handed out again after 15 minutes, with the same key.
    let saved = false;
    for (let i = 0; i < 2 && !saved; i++) try { await within(rpcMs, (signal) => d.done([res], signal)); saved = true; } catch { /* tried again */ }
    if (!saved) { out.ackFailed++; out.stopped = "result not saved"; break; }
    if (stop) { out.stopped = clean(res.error, 60).split(":")[0]; break; }
  }
  return out;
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
    const rpc = async (fn: string, args: unknown, signal: AbortSignal) => {
      const r = await fetch(`${url}/rest/v1/rpc/${fn}`, { method: "POST", headers: h, body: JSON.stringify(args), signal });
      if (!r.ok) throw new Error(`${fn} ${r.status}`);
      return r.json();
    };
    const o = { from: env("EVENT_EMAIL_FROM") || "Ultra Builders <admin@mail.ultrabuildersllc.com>", replyTo: env("EVENT_EMAIL_REPLY_TO") || "admin@ultrabuildersllc.com",
      site: env("SITE_URL") || "https://ultra-builders-app.netlify.app" };
    const api = env("RESEND_API_URL") || "https://api.resend.com/emails";
    const out = await runNotices({
      claim: async (signal) => (await rpc("event_notices_claim", { p_limit: 1 }, signal)) as Notice[],
      payload: (n) => resendPayload(n, o),
      send: async (body, idem, signal) => {
        const r = await fetch(api, { method: "POST", signal, headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json", "Idempotency-Key": idem }, body });
        if (r.ok) { await r.body?.cancel(); return { status: r.status }; }
        const e = await r.json().catch(() => ({})) as { name?: string; message?: string }, after = Number(r.headers.get("retry-after"));
        return { status: r.status, name: e?.name, message: e?.message, ...(after > 0 ? { retryAfterMs: after * 1000 } : {}) };
      },
      done: (r, signal) => rpc("event_notices_done", { p_results: r }, signal),
    });
    console.log(JSON.stringify(out));
    return Response.json(out);
  });
}
