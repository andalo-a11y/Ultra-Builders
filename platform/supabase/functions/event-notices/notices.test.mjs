// Offline checks for the event emails (no keys, no database): node --experimental-strip-types notices.test.mjs
// Who gets what and when is decided in SQL (0057) and checked by supabase/tests/event_notices.sql.
import { subjectFor, bodyFor, icsFor, resendPayload, timeText, dayText } from "./index.ts";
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
console.log(fails ? `${fails} FAILED` : "ALL EVENT EMAIL CHECKS PASSED");
process.exit(fails ? 1 : 0);
