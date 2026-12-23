// Offline checks for the event emails (no keys, no database): node --experimental-strip-types notices.test.mjs
// Who gets what and when is decided in SQL (0057) and checked by supabase/tests/event_notices.sql.
import { subjectFor, bodyFor, icsFor, resendPayload, timeText, dayText, runNotices, idemKey, verdict } from "./index.ts";
let fails = 0; const ok = (c, m) => { if (!c) { fails++; console.log("FAIL", m); } };
const base = { id: 7, uid: "abc123", to: "office@plumb.test", name: "Pat Example", recipient: "sub", company: "Ultra Builders", title: "Plumbing rough-in",
  date: "2026-12-22", time: "09:00", endDate: "", location: "", project: "40 Mt Wilson", address: "40 Mt Wilson Rd, Telluride", link: "" };
const O = { from: "Ultra Builders <admin@mail.ultrabuildersllc.com>", replyTo: "admin@ultrabuildersllc.com", site: "https://ultra-builders-app.netlify.app" };
ok(timeText("09:00") === "9:00 am" && timeText("13:30") === "1:30 pm" && timeText("00:15") === "12:15 am" && timeText("") === "", "time text");
ok(dayText("2026-12-22") === "Tue, Dec 22, 2026" && dayText("bad") === "", "day text " + dayText("2026-12-22"));
ok(subjectFor({ ...base, kind: "added" }) === "You're on the schedule: Plumbing rough-in – Tue, Dec 22, 2026 at 9:00 am", subjectFor({ ...base, kind: "added" }));
ok(subjectFor({ ...base, kind: "day_before" }) === "Tomorrow: Plumbing rough-in at 9:00 am", "day-before subject");
ok(subjectFor({ ...base, kind: "hour_before" }) === "In 1 hour: Plumbing rough-in at 9:00 am", "hour-before subject");
ok(subjectFor({ ...base, time: "", kind: "morning" }) === "Today: Plumbing rough-in", "morning subject");
ok(/^Cancelled: /.test(subjectFor({ ...base, kind: "cancelled" })) && /no longer on/.test(subjectFor({ ...base, kind: "removed" })), "cancel / removed subjects");
const sub = bodyFor({ ...base, kind: "added" }, O.site);
ok(sub.text.includes("Hello,") && !sub.text.includes("Hi Pat") && sub.text.includes("Where: 40 Mt Wilson Rd, Telluride") && sub.text.includes("When: Tue, Dec 22, 2026, 9:00 am"), "sub body: Hello (a business name is not a first name), when, where\n" + sub.text);
ok(!/calendar:|netlify|hub#/.test(sub.text) && !sub.html.includes("href"), "sub body: no Hub link");
ok(/Reply STOP/.test(sub.text) && /reply to this email/i.test(sub.text), "footer: reply for questions, STOP to opt out");
const staff = bodyFor({ ...base, kind: "added", recipient: "staff", link: "/hub#calendar" }, O.site);
ok(staff.text.includes("Open the calendar: https://ultra-builders-app.netlify.app/hub#calendar") && staff.html.includes('href="https://ultra-builders-app.netlify.app/hub#calendar"'), "staff body: Hub link");
const evil = bodyFor({ ...base, kind: "added", title: '<img src=x onerror=alert(1)>', name: "<b>x</b>", location: 'A"B' }, O.site);
ok(!evil.html.includes("<img") && !evil.html.includes("<b>x") && evil.html.includes("&lt;img"), "html is escaped");
ok(bodyFor({ ...base, kind: "added", location: "Town Hall" }, O.site).text.includes("Where: Town Hall"), "the event's own location wins over the project address");
const ics = icsFor({ ...base, kind: "added" }, new Date("2026-12-17T20:00:00Z"));
ok(ics.includes("DTSTART;TZID=America/Denver:20261222T090000") && ics.includes("DTEND;TZID=America/Denver:20261222T100000") && ics.includes("METHOD:PUBLISH") && ics.includes("UID:abc123@ultrabuilders-hub"), "ics timed\n" + ics);
const allDay = icsFor({ ...base, time: "", endDate: "2026-12-23", kind: "changed" });
ok(allDay.includes("DTSTART;VALUE=DATE:20261222") && allDay.includes("DTEND;VALUE=DATE:20261224"), "ics all-day through the end date\n" + allDay);
ok(icsFor({ ...base, kind: "cancelled" }).includes("METHOD:CANCEL") && icsFor({ ...base, kind: "cancelled" }).includes("STATUS:CANCELLED"), "ics cancel");
ok(icsFor({ ...base, kind: "day_before" }) === null, "reminders carry no .ics");
ok(icsFor({ ...base, title: "A, B; C\\D", kind: "added" }).includes("SUMMARY:A\\, B\\; C\\\\D"), "ics text escaped");
ok(icsFor({ ...base, title: "x".repeat(200), kind: "added" }).split("\r\n").every((l) => l.length <= 75), "ics lines folded");
const pay = resendPayload({ ...base, kind: "added" }, O);
ok(pay.from === O.from && pay.reply_to === O.replyTo && pay.to.length === 1 && pay.to[0] === base.to && pay.attachments?.[0]?.filename === "event.ics", "resend payload");
ok(!resendPayload({ ...base, kind: "morning" }, O).attachments, "no attachment on a reminder");
ok(!JSON.stringify(pay).includes("undefined"), "no undefined");

// ---- R6-08: the sender against a local mock provider (no real email, no network) ----
const stamped = { ...base, kind: "added", stamp: "20261217T200000Z", seq: 1797537600 };
const i1 = icsFor(stamped, new Date("2026-12-18T01:00:00Z")), i2 = icsFor(stamped, new Date("2026-12-19T09:30:00Z"));
ok(i1 === i2 && i1.includes("DTSTAMP:20261217T200000Z") && i1.includes("SEQUENCE:1797537600"), "a retry of the same notice builds the same calendar file\n" + i1);
ok(JSON.stringify(resendPayload(stamped, O)) === JSON.stringify(resendPayload(stamped, O)), "same payload on every retry (idempotency key matches)");
ok(icsFor({ ...stamped, seq: 1797537700 }).includes("SEQUENCE:1797537700"), "a later notice has a higher SEQUENCE");
ok(icsFor({ ...base, kind: "added", stamp: "bad", seq: -1 }, new Date("2026-12-17T20:00:00Z")).includes("DTSTAMP:20261217T200000Z"), "no stamp (before 0058): the send time, as before");

// ---- whole runs against a made-up queue and a made-up Resend that follows its documented rules (no network, no real email):
// same key + same body → the first answer again, nothing sent; same key + other body → 409 invalid_idempotent_request;
// same key while the first is still running → 409 concurrent_idempotent_requests ----
const N = (id, x = {}) => ({ ...base, id, kind: "added", stamp: "20261217T200000Z", seq: 1, ...x });
const hang = () => new Promise(() => {});   // ignores the abort signal too
function world(notices, o = {}) {
  const q = notices.slice(), w = { sent: [], calls: [], acks: [], claims: 0, waits: [], seen: new Map() };
  w.deliver = async (body, key) => {   // Resend
    const had = w.seen.get(key);
    if (had) return had === body ? { status: 200 } : { status: 409, name: "invalid_idempotent_request", message: "used with a different body" };
    w.seen.set(key, body); w.sent.push(JSON.parse(body).to[0]); return { status: 200 };
  };
  w.run = (x = {}) => runNotices({ payload: (n) => resendPayload(n, O), claim: async () => { w.claims++; const n = q.shift(); return n ? [n] : []; },
    send: async (body, key, signal) => { w.calls.push({ key, to: JSON.parse(body).to[0] }); return (o.send ?? w.deliver)(body, key, signal, w); },
    done: async (r) => { w.acks.push(...r); }, sleep: async (ms) => { w.waits.push(ms); }, sendMs: 40, rpcMs: 30, budgetMs: 5000, ...x });
  w.q = q; return w;
}
const J = JSON.stringify, soon = (p) => Promise.race([p, new Promise((r) => setTimeout(() => r("HUNG"), 2000))]);
{ // plain run
  const w = world([N(1), N(2)]), out = await w.run();
  ok(out.sent === 2 && out.due === 2 && w.acks.map((a) => a.id + ":" + a.ok).join() === "1:true,2:true" && w.claims === 3 && !out.stopped, "each claimed, sent and saved in turn " + J(out));
}
{ // R7-04: only a 2xx is a sent email
  for (const [r, want] of [[{ status: 409, name: "concurrent_idempotent_requests" }, "again"], [{ status: 409, name: "invalid_idempotent_request" }, "final"], [{ status: 409 }, "later"], [{ status: 409, name: "resource_locked" }, "later"],
    [{ status: 429, name: "rate_limit_exceeded" }, "again"], [{ status: 429, name: "daily_quota_exceeded" }, "stop"], [{ status: 429, name: "monthly_quota_exceeded" }, "stop"], [{ status: 401, name: "missing_api_key" }, "stop"],
    [{ status: 403, name: "validation_error" }, "stop"], [{ status: 403, name: "restricted_api_key" }, "stop"], [{ status: 400, name: "validation_error", message: "API key is invalid" }, "stop"], [{ status: 422, name: "validation_error", message: "Invalid `from` field" }, "stop"], [{ status: 422, name: "validation_error", message: "Invalid `to` field" }, "final"], [{ status: 422, name: "validation_error" }, "final"], [{ status: 500 }, "later"], [{ status: 302 }, "later"]]) {
    const v = verdict(r), got = v.ok ? "ok" : v.again ? "again" : v.final ? "final" : v.stop ? "stop" : "later";
    ok(got === want && String(v.error).includes(String(r.status)) && (!r.name || v.error.includes(r.name)), `verdict ${J(r)} = ${want}, got ${got} ${v.error}`);
  }
  ok(verdict({ status: 200 }).ok && verdict({ status: 201 }).ok, "2xx is accepted");
}
{ // R7-04: another request with this key is still running, then done: asked again, counted once, one email
  let n = 0; const w = world([N(9)], { send: (b, k, s, w) => (++n < 3 ? { status: 409, name: "concurrent_idempotent_requests", message: "in progress" } : w.deliver(b, k)) });
  const out = await w.run(); ok(out.sent === 1 && n === 3 && w.sent.length === 1 && w.waits.join() === "1000,2000", "a running request is waited for " + J([out, w.waits]));
}
{ // R7-04: it never finishes: 3 tries, then a failure to try later, never "sent"
  const w = world([N(9)], { send: async () => ({ status: 409, name: "concurrent_idempotent_requests" }) }), out = await w.run();
  ok(out.sent === 0 && out.failed === 1 && w.calls.length === 3 && !w.acks[0].ok && !w.acks[0].final && /409 concurrent_idempotent_requests/.test(w.acks[0].error), "bounded; not counted as sent " + J(w.acks));
}
{ // R7-04: this key was used for another email: not accepted, closed with the reason, tried once
  const w = world([N(9), N(10)], { send: (b, k, s, w) => (k.includes("-9-") ? { status: 409, name: "invalid_idempotent_request", message: "same key, other body" } : w.deliver(b, k)) }), out = await w.run();
  ok(out.sent === 1 && w.acks[0].final && !w.acks[0].ok && w.calls.filter((c) => c.key.includes("-9-")).length === 1, "an incompatible key is a failure, the next email still goes " + J(w.acks));
}
{ // R7-04: the reason is useful and holds no address
  const w = world([N(1)], { send: async () => ({ status: 403, name: "validation_error", message: "You can only send testing emails to your own email address (owner.x+1@some-co.test). Verify a domain." }) }); await w.run();
  ok(/403 validation_error: You can only send testing/.test(w.acks[0].error) && !w.acks[0].error.includes("@") && w.acks[0].error.length <= 300, "Resend's reason is saved without the address: " + w.acks[0].error);
}
{ // our account's limit: the notice keeps its tries, the others are never claimed; Retry-After is capped
  const w = world([N(1), N(2), N(3)], { send: async () => ({ status: 429, name: "daily_quota_exceeded" }) }), out = await w.run();
  ok(w.acks.length === 1 && w.acks[0].requeue && out.requeued === 1 && w.q.length === 2 && /429 daily_quota/.test(out.stopped), "quota: the run stops " + J(out));
  const w2 = world([N(1)], { send: async () => ({ status: 429, name: "rate_limit_exceeded", retryAfterMs: 900000 }) }); await w2.run({ budgetMs: 90000 });
  ok(w2.waits.join() === "5000,5000" && w2.acks[0].ok === false, "a long Retry-After never holds the run " + J(w2.waits));
}
{ // R7-05: same key = same email, always
  const k = async (x) => { const n = N(7, x); return idemKey(n, J(resendPayload(n, O))); }, k0 = await k({});
  ok(k0 === await k({}) && /^event-notice-7-[0-9a-f]{32}$/.test(k0), "nothing changed: same key " + k0);
  for (const x of [{ to: "new@plumb.test" }, { title: "Moved" }, { date: "2026-12-23" }, { time: "10:00" }, { location: "Town Hall" }, { address: "1 New St" }, { project: "Renamed" }, { company: "Other" }]) ok(await k(x) !== k0, "changed " + J(x) + ": another key");
  ok(await k({ id: 8 }) !== k0 && (await k({ stamp: undefined })) === "event-notice-7", "another notice: another key; before 0058: the id alone");
}
{ // R7-05: accepted, but the result was lost. Unchanged → not sent again. Address and time changed → the new address gets the new facts
  const w = world([N(5)], { send: async (b, k, s, w) => { const first = !w.seen.has(k) && !w.lost; const r = await w.deliver(b, k); if (first) { w.lost = true; throw new Error("ECONNRESET"); } return r; } });
  await w.run(); ok(!w.acks[0].ok && /^network: ECONNRESET/.test(w.acks[0].error) && w.sent.length === 1, "first try: result unknown");
  w.q.push(N(5)); const o2 = await w.run(); ok(o2.sent === 1 && w.sent.length === 1, "the retry of the same email is confirmed, not sent twice " + J(w.sent));
  w.q.push(N(5, { to: "new@plumb.test", time: "11:00" })); const o3 = await w.run();
  ok(o3.sent === 1 && w.sent.join() === "office@plumb.test,new@plumb.test" && w.calls.filter((c) => c.to === "office@plumb.test").length === 2, "changed: a new email to the current address, nothing more to the old one " + J(w.calls));
}
{ // R7-06: saving the result hangs: the run ends in time, tried twice, and nothing else is claimed or sent
  let tries = 0; const w = world([N(1), N(2), N(3)]), out = await soon(w.run({ done: () => { tries++; return hang(); } }));
  ok(out !== "HUNG" && out.ackFailed === 1 && out.stopped === "result not saved" && tries === 2 && w.sent.length === 1 && w.q.length === 2, "a stalled save is bounded; 2 and 3 stay queued " + J([out, tries]));
  w.q.unshift(N(1)); const o2 = await w.run(); ok(o2.sent === 3 && w.sent.length === 3, "next runs: 1 is confirmed without a second email, 2 and 3 go " + J([o2, w.sent]));
}
{ // R7-06: the save worked but its answer was lost, or the first try hangs: saved on the second
  let i = 0; const w = world([N(1), N(2)]), out = await soon(w.run({ done: async (r) => { w.acks.push(...r); if (++i === 1) throw new Error("answer lost"); } }));
  ok(out.sent === 2 && out.ackFailed === 0 && w.sent.length === 2 && w.acks.map((a) => a.id).join() === "1,1,2", "saved again, not sent again " + J(out));
}
{ // R7-06: the claim hangs or fails
  const o1 = await soon(world([N(1)]).run({ claim: hang })), o2 = await world([]).run({ claim: async () => { throw new Error("500"); } });
  ok(o1 !== "HUNG" && o1.stopped === "claim failed" && o1.due === 0 && o2.stopped === "claim failed", "a stalled claim ends the run, nothing sent " + J(o1));
}
{ // R7-06: slow database and slow Resend, counted in the budget: never past it, the rest never claimed
  let t = 0; const w = world([1, 2, 3, 4, 5].map((i) => N(i))), slow = (ms, f) => async (...a) => { t += ms; return f(...a); };
  const out = await w.run({ now: () => t, sendMs: 100, rpcMs: 50, budgetMs: 700, claim: slow(45, async () => [w.q.shift()]), send: slow(95, async () => ({ status: 200 })), done: slow(45, async () => {}) });
  ok(out.stopped === "out of time" && t <= 700 && out.due === out.sent && out.sent === 3 && w.q.length === 2 && out.requeued === 0, `time budget: ${t} of 700 used ` + J(out));
}
{ // R7-06: a wait that no longer fits is not started
  let t = 0; const w = world([N(1)], { send: async () => { t += 300; return { status: 429, name: "rate_limit_exceeded" }; } }), out = await w.run({ now: () => t, sendMs: 300, rpcMs: 50, budgetMs: 1000 });
  ok(w.waits.length === 0 && out.failed === 1, "no in-run retry past the budget " + J(w.waits));
}
{ // Resend hangs on one email (and ignores the abort): that one fails, the others go
  const w = world([N(1), N(2), N(3)], { send: (b, k, s, w) => (k.includes("-2-") ? hang() : w.deliver(b, k)) }), out = await soon(w.run());
  ok(out.sent === 2 && out.failed === 1 && /^timed out/.test(w.acks[1].error) && !w.acks[1].final, "one hanging email " + J(out));
}
{ // partial success, nothing due, and the cap per run
  const w = world([N(1), N(2)], { send: (b, k, s, w) => (k.includes("-1-") ? { status: 500 } : w.deliver(b, k)) }), out = await w.run();
  ok(out.sent === 1 && w.acks[0].error === "resend 500" && w.acks[1].ok, "500 is reported, the next goes " + J(w.acks));
  const o2 = await world([]).run(); ok(o2.due === 0 && !o2.stopped, "nothing due");
  const w3 = world([1, 2, 3].map((i) => N(i))); ok((await w3.run({ max: 2 })).sent === 2 && w3.q.length === 1, "at most max per run");
}
console.log(fails ? `${fails} FAILED` : "ALL EVENT EMAIL CHECKS PASSED");
process.exit(fails ? 1 : 0);
