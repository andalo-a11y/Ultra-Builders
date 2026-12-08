// hub-notes.mjs apply end to end (owner 2026-12-08: notes are short labeled lines, never invented facts).
// Rehearsal copy, made-up records. A good rewrite is written; a record a person changed meanwhile is skipped; invented
// numbers / dates / links and dropped money amounts are rejected; only the one field changes; the old text is in hub_changes.
//   . <work dir>/env.sh && node scripts/rehearsal/notes-e2e.mjs
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { C1, PROJ, HERE, sql, lit, doc, data, script, suite, webWrite, writeSql, rollbacksPerSec, restartApi } from "./files-lib.mjs";

const { check, done } = suite("hub-notes e2e");
const W = join(process.env.REHEARSAL_DIR, "notes-e2e"); rmSync(W, { recursive: true, force: true }); mkdirSync(W, { recursive: true });
const P = `projects/${PROJ}`, SRC = "https://mail.google.com/mail/u/0/#all/e2en-made-up";
const OLD = `CALLED 12/3/2026 ABOUT THE BACKORDERED WINDOWS, SUPPLIER SAID 2 WEEKS MAYBE 3 AND THE $1,850 DEPOSIT IS ALREADY PAID, ALSO THEY WANT THE SIGNED ORDER FORM AGAIN BECAUSE THE FIRST ONE WAS FOR THE WRONG ELEVATION ${SRC} SEE THREAD, FIONA WILL CHECK THE ROUGH OPENINGS ON 12/5/2026 BEFORE ANYONE ORDERS TRIM`;
const GOOD = `Windows: backordered; supplier says 2–3 weeks (call 12/3/2026)\nDeposit: $1,850 paid\nTo do: re-send the signed order form (first one was the wrong elevation)\nCheck: Fiona checks rough openings 12/5/2026 before trim is ordered\nSource: ${SRC}`;
const rec = (n) => `${P}/punch/e2en_${n}`;
const base = (n, extra = {}) => ({ title: `Window order ${n} (made up)`, status: "todo", location: "Mudroom", priority: "high", assignees: ["Fiona Field"], notes: OLD, ...extra });
sql(`delete from public.hub_docs where company_id='${C1}' and path like '%/e2en_%'`);
for (const n of [1, 2, 3, 4, 5, 6, 7]) webWrite("owner@rehearsal.test", rec(n), "set", base(n));
const SEQ0 = sql(`select coalesce(max(seq), 0) from public.hub_changes`);
const before = Object.fromEntries([1, 2, 3, 4, 5, 6, 7].map((n) => [n, doc(rec(n))]));
const input = [1, 2, 3, 4, 5, 6, 7].map((n) => ({ path: rec(n), version: before[n].version, field: "notes", context: { title: before[n].data.title }, text: OLD }));
const rewrites = [
  { path: rec(1), text: GOOD },                                                         // good → written
  { path: rec(2), text: GOOD },                                                         // a person edits before apply → skipped
  { path: rec(3), text: GOOD.replace("$1,850", "$1,580") },                              // invented number (and the real amount dropped)
  { path: rec(4), text: GOOD.replace("12/5/2026", "12/6/2026") },                        // invented date
  { path: rec(5), text: GOOD + "\nAlso: https://evil.example/phish" },                   // invented link
  { path: rec(6), text: GOOD.replace("Deposit: $1,850 paid\n", "") },                    // drops the money amount
  { path: rec(7), text: GOOD },                                                         // a person edits between read and write
];
writeFileSync(join(W, "input.json"), JSON.stringify(input)); writeFileSync(join(W, "rewrites.json"), JSON.stringify(rewrites));
const report = (mode) => JSON.parse(readFileSync(join(W, `rewrites.${mode}-report.json`), "utf8"));
const why = (rep, n) => (rep.find((x) => x.path === rec(n)) || {}).why || "";

// 1. check mode: same verdicts, nothing written
let r = script("hub-notes.mjs", ["check", join(W, "input.json"), join(W, "rewrites.json")]);
check("check: 3 pass, 4 fail the guards", /check: 3 pass, 4 failed checks/.test(r.out), r.out.trim().split("\n").pop());
check("check: nothing written", [1, 2, 3, 4, 5, 6, 7].every((n) => doc(rec(n)).version === before[n].version));

// 2. apply, with a person editing #2 before it starts and #7 between the script's read and its write
webWrite("office@rehearsal.test", rec(2), "merge", { notes: "Office: supplier called back, windows ship Friday (made up)" });
const t = Date.now();
r = script("hub-notes.mjs", ["apply", join(W, "input.json"), join(W, "rewrites.json")], {
  node: ["--import", join(HERE, "race-hook.mjs")], timeout: 75000,
  env: { RACE_PATH: rec(7), RACE_SQL: writeSql("field@rehearsal.test", rec(7), "merge", { notes: "Field: rough openings measured, all fine (made up)" }) } });
const loop = rollbacksPerSec(); if (loop >= 20) restartApi();
const rep = report("apply");
check("apply: finished promptly (under 20 s)", (Date.now() - t) / 1000 < 20, `${Math.round((Date.now() - t) / 1000)} s`);
check("apply: no retry loop left on the database", loop < 20, `${loop} failed transactions/s`);
check("apply: 1 written, 4 failed checks, 2 skipped", /apply: 1 written, 4 failed checks, 2 skipped/.test(r.out), r.out.trim().split("\n").pop());

// the good one
const d1 = data(rec(1));
check("good rewrite is written exactly", d1.notes === GOOD.trim(), d1.notes);
const strip = (d) => { const x = { ...d }; delete x.notes; return JSON.stringify(x); };
check("only the notes field changed", strip(d1) === strip(before[1].data));
const ch = sql(`select json_build_object('before', before->>'notes', 'after', after->>'notes', 'source', source) from public.hub_changes where company_id='${C1}' and path=${lit(rec(1))} and seq > ${SEQ0}`);
const c1 = ch ? JSON.parse(ch) : {};
check("the old text is in hub_changes (before), the new one after", c1.before === OLD && c1.after === GOOD.trim() && c1.source === "sync", c1);

// changed meanwhile → skipped, the person's text stays
check("record a person changed before the run: skipped", /changed since it was read/.test(why(rep, 2)) && data(rec(2)).notes === "Office: supplier called back, windows ship Friday (made up)", why(rep, 2));
check("record a person changed mid-run: not overwritten", data(rec(7)).notes === "Field: rough openings measured, all fine (made up)", data(rec(7)).notes);
check("…and listed as skipped", why(rep, 7) !== "", why(rep, 7));

// guards
check("invented number rejected", /numbers not in the old text: 1580/.test(why(rep, 3)) && data(rec(3)).notes === OLD, why(rep, 3));
check("invented date rejected", /dates not in the old text: 12\/6/.test(why(rep, 4)) && data(rec(4)).notes === OLD, why(rep, 4));
check("invented link rejected", /links not in the old text/.test(why(rep, 5)) && data(rec(5)).notes === OLD, why(rep, 5));
check("dropped money amount rejected", /dropped money amounts: 1850/.test(why(rep, 6)) && data(rec(6)).notes === OLD, why(rep, 6));
check("rejected records not written at all", [3, 4, 5, 6].every((n) => doc(rec(n)).version === before[n].version));

// 3. rerun: the written one no longer matches what was read → skipped, nothing written twice
const v1 = doc(rec(1)).version;
r = script("hub-notes.mjs", ["apply", join(W, "input.json"), join(W, "rewrites.json")]);
check("rerun writes nothing again", doc(rec(1)).version === v1 && /apply: 0 written/.test(r.out), r.out.trim().split("\n").pop());

sql(`delete from public.hub_docs where company_id='${C1}' and path like '%/e2en_%'`);
done();
