// Offline checks for the event emails (no keys, no database): node --experimental-strip-types notices.test.mjs
// Who gets what and when is decided in SQL (0057) and checked by supabase/tests/event_notices.sql.
import { subjectFor, bodyFor, icsFor, resendPayload, timeText, dayText, sendBatch } from "./index.ts";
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
const N = (id) => ({ ...base, id, kind: "added" });
const run = async (due, send, opts = {}) => { const acks = []; let fail = opts.ackFail || 0;
  const out = await sendBatch(due, { send, done: async (r) => { if (fail-- > 0) throw new Error("ack lost"); acks.push(...r); }, perRequestMs: opts.per ?? 50, budgetMs: opts.budget ?? 10_000, now: opts.now });
  return { out, acks }; };
{ // provider timeout: that one fails (retried later), the rest still go; each result reported at once
  const calls = [];
  const { out, acks } = await run([N(1), N(2), N(3)], (n, signal) => { calls.push(n.id);
    return n.id === 2 ? new Promise((res, rej) => signal.addEventListener("abort", () => rej(new Error("aborted")))) : Promise.resolve({ status: 200 }); });
  ok(out.sent === 2 && out.failed === 1 && calls.join() === "1,2,3", "a provider that hangs on one email: that one times out, the others are sent " + JSON.stringify(out));
  ok(acks.length === 3 && acks.find((a) => a.id === 2 && !a.ok && /timed out/.test(a.error)), "the timeout is reported as a failure to retry " + JSON.stringify(acks));
}
{ // partial success: 500 then 200s; each reported separately, in order
  const order = []; const acks = [];
  await sendBatch([N(1), N(2)], { send: async (n) => ({ status: n.id === 1 ? 500 : 200 }), done: async (r) => { order.push(r.map((x) => x.id).join()); acks.push(...r); }, perRequestMs: 50 });
  ok(order.join("|") === "1|2" && acks[0].error === "resend 500" && acks[1].ok, "results are saved one by one, not at the end " + JSON.stringify(order));
}
{ // out of time: the rest are handed back untried, without using up an attempt
  let t = 0; const { out, acks } = await run([N(1), N(2), N(3), N(4)], async () => { t += 40; return { status: 200 }; }, { per: 30, budget: 100, now: () => t });
  ok(out.sent === 2 && out.requeued === 2 && acks.filter((a) => a.requeue).map((a) => a.id).join() === "3,4", "time budget: untried rows go back to the queue " + JSON.stringify(out));
}
{ // an earlier try was accepted but its result was lost: Resend answers 409 for the same key; counted as sent, not re-sent
  const { out, acks } = await run([N(9)], async () => ({ status: 409 }));
  ok(out.sent === 1 && acks[0].ok, "409 (already accepted under this key) counts as sent");
}
{ // the report itself fails: the send isn't repeated in this run, and the count says so (the database retries after 15 min with the same key)
  let n = 0; const { out } = await run([N(1), N(2)], async () => { n++; return { status: 200 }; }, { ackFail: 1 });
  ok(n === 2 && out.ackFailed === 1 && out.sent === 2, "a lost report is counted, nothing is sent twice in the run " + JSON.stringify(out));
}
{ // a network error (not a timeout)
  const { acks } = await run([N(1)], async () => { throw new Error("ECONNRESET"); });
  ok(!acks[0].ok && /^network: ECONNRESET/.test(acks[0].error), "network error reported");
}
{ // nothing due: nothing sent, nothing reported
  const { out, acks } = await run([], async () => { throw new Error("should not send"); });
  ok(out.due === 0 && acks.length === 0, "empty batch");
}
console.log(fails ? `${fails} FAILED` : "ALL EVENT EMAIL CHECKS PASSED");
process.exit(fails ? 1 : 0);
