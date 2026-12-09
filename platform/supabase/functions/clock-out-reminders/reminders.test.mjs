// Offline checks for the reminder messages (no keys, no database): node --experimental-strip-types reminders.test.mjs
// Who gets the morning reminder is decided in SQL (private.push_claim_in) and checked by supabase/tests/clock_in.sql.
import { message, messageDl, messageIn } from "./index.ts";
let fails = 0; const ok = (c, m) => { if (!c) { fails++; console.log("FAIL", m); } };
const sub = { endpoint: "https://x", p256dh: "k", auth: "a" };
const es = messageIn({ ...sub, lang: "es", day: "2026-12-09" }), en = messageIn({ ...sub, lang: "en", day: "2026-12-09" });
ok(es.title === "Hora de marcar ENTRADA" && es.body.includes("ENTRADA"), "Spanish clock-in message");
ok(en.title === "Time to clock in" && en.body.includes("clock in"), "English clock-in message");
ok(messageIn({ ...sub, lang: "", day: "d" }).title === es.title && messageIn({ ...sub, lang: "fr", day: "d" }).title === es.title, "Spanish is the default");
ok(es.url === "/time" && en.url === "/time", "opens the Time page");
ok(en.tag === "clock-in-2026-12-09" && en.tag !== message({ ...sub, entry_id: "e1", project_name: "", lang: "en" }).tag, "tag is per day and differs from clock-out");
ok(!JSON.stringify(en).includes("undefined"), "no undefined in the message");
// 4:30 pm daily-log reminder (0042)
const dle = messageDl({ ...sub, lang: "en", project_name: "103 Granite Ridge", day: "2026-12-14" }), dls = messageDl({ ...sub, lang: "", project_name: "", day: "2026-12-14" });
ok(dle.title === "Daily log" && dle.body.includes("103 Granite Ridge") && dle.url === "/hub#dailylog", "English daily-log reminder");
ok(dls.title === "Reporte diario" && !dls.body.includes("undefined"), "Spanish default daily-log reminder");
ok(dle.tag === "daily-log-2026-12-14" && dle.tag !== en.tag, "daily-log tag is per day and its own");
console.log(fails ? `${fails} FAILED` : "ALL REMINDER MESSAGE CHECKS PASSED");
process.exit(fails ? 1 : 0);
