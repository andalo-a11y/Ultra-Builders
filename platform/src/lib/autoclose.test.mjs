// node --no-warnings --experimental-strip-types src/lib/autoclose.test.mjs — the auto-close time the clock page uses to
// decide whether to read again after the sweep (codex R2-08); must match private.time_sweep (6 pm Denver, or 12 h)
import { autoCloseAt, autoCloseDue, clockUnsure } from "./autoclose.ts";
let fail = 0, n = 0;
const ok = (c, why) => { n++; if (!c) { fail++; console.log("FAIL", why); } };
const iso = (s) => new Date(s).toISOString();
// winter (MST, UTC-7): 4 pm start → closes 6 pm the same day (a 2 h shift: the case the 6 h shortcut missed)
ok(autoCloseAt(iso("2026-12-16T23:00:00Z")) === Date.parse("2026-12-17T01:00:00Z"), "4 pm MST start closes 6 pm MST");
ok(autoCloseDue(iso("2026-12-16T23:00:00Z"), Date.parse("2026-12-17T01:00:30Z")), "due just after 6 pm");
ok(!autoCloseDue(iso("2026-12-16T23:00:00Z"), Date.parse("2026-12-17T00:50:00Z")), "not due at 5:50 pm");
ok(autoCloseDue(iso("2026-12-16T23:00:00Z"), Date.parse("2026-12-17T00:59:00Z")), "within the 2-minute margin");
// 7 pm start → 12 h later (7 am next day)
ok(autoCloseAt(iso("2026-12-17T02:00:00Z")) === Date.parse("2026-12-17T14:00:00Z"), "evening start closes after 12 h");
// 5 am start → 5 pm (12 h cap before the 6 pm cutoff)
ok(autoCloseAt(iso("2026-12-16T12:00:00Z")) === Date.parse("2026-12-17T00:00:00Z"), "5 am start capped at 12 h (5 pm)");
// summer (MDT, UTC-6): 8 am start → 6 pm MDT = 00:00Z
ok(autoCloseAt(iso("2026-07-01T14:00:00Z")) === Date.parse("2026-07-02T00:00:00Z"), "summer 6 pm MDT");
// two days old: long past due
ok(autoCloseDue(iso("2026-12-14T15:30:00Z"), Date.parse("2026-12-16T18:00:00Z")), "forgotten shift is due");
// codex R3-04: a failed sweep makes a DUE open shift unconfirmed; not-due shifts and closed ones stay confirmed
const NOW = Date.parse("2026-12-17T02:00:00Z");   // 7 pm MST on 12/16
const due = iso("2026-12-16T23:00:00Z"), notDue = iso("2026-12-17T01:30:00Z");   // 4 pm start (due 6 pm) / 6:30 pm start (due 6:30 am)
const u = (o) => clockUnsure({ sweepFailed: false, mineOpen: [], crewOpen: [], crewReadFailed: false, now: NOW, ...o });
ok(JSON.stringify(u({ sweepFailed: true, mineOpen: [due] })) === '{"me":true,"crew":false}', "failed sweep + my short shift past 6 pm → mine unconfirmed");
ok(!u({ sweepFailed: true, mineOpen: [notDue] }).me, "failed sweep, my shift not due yet → confirmed");
ok(!u({ sweepFailed: false, mineOpen: [due] }).me, "sweep ran → confirmed (the re-read decides)");
ok(u({ sweepFailed: true, crewOpen: [due] }).crew && !u({ sweepFailed: true, crewOpen: [due] }).me, "failed sweep + a crew shift due → crew unconfirmed only");
ok(u({ crewReadFailed: true }).crew, "crew list could not be read/refreshed → crew unconfirmed");
ok(u({ sweepFailed: true, mineOpen: [iso("2026-12-14T15:30:00Z")] }).me, "failed sweep + forgotten shift from days ago → unconfirmed");
ok(u({ sweepFailed: true, mineOpen: [iso("2025-12-31T23:00:00Z")], now: Date.parse("2026-01-01T15:00:00Z") }).me, "cross-year: New Year's Eve shift still open next morning → unconfirmed");
console.log(`${n - fail}/${n} auto-close checks passed`); process.exit(fail ? 1 : 0);
