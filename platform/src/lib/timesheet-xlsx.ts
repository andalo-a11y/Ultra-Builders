// The weekly timesheet workbook (Time → Review → "Download timesheets (Excel)"), owner 2026-12-15: "well organized
// like an actual timesheet ... highly professional" for project managers and payroll. Layout from real timesheets
// (job × day grid per employee, a summary of every employee × day, a labor-by-job view like the DOL WH-347 grid, a daily
// in/out log, exceptions and signature lines; research notes in docs/plans/timesheet-export.md):
//   1. Summary      — every employee × Mon–Sun, Regular / Overtime / Total, jobs, approval; Hours by Job; to review;
//                     sign-off lines.
//   2. Labor by Job — for each job: who worked which day (PMs, job costing, draws). Hours only.
//   3. One sheet per employee — header block, Hours by Job and Day grid with daily totals, overtime box, the daily
//      detail (in / out / lunch / hours / work done / notes), items to review, certification and signature lines.
// Hours are decimal (0.25 = 15 min); every total is a formula with its cached value. No pay rates or wages anywhere
// (crew pay never goes to PMs or clients). Overtime follows the Colorado COMPS Order (over 40 h in the workweek, over
// 12 h in a workday or 12 consecutive hours; the greater applies) — shown for payroll to check, not a pay calculation.
// Pure (no database, no Next): the route passes the week's entries and people.
import { Book, colName, footerCode, type Sheet, type Style } from "@/lib/estimator/xlsx";
import { BRAND as B } from "@/lib/estimator/model";
import { WORK_LABEL, addDays, dayOf, fmtTime, workedMin, type TimeEntry } from "@/lib/time";

export type Person = { id: string; name: string; role?: string };
export type TimesheetInput = {
  company: string; week: string /* Monday YYYY-MM-DD */; entries: TimeEntry[]; people: Person[];
  generatedAt: string /* ISO */; generatedBy: string;
};

const OTHER = "_other";
const HRS = '0.00;-0.00;"–"';
const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const ROLE: Record<string, string> = { owner: "Owner", admin: "Admin", office: "Office / PM", field: "Field" };
const r2 = (n: number) => Math.round(n * 100) / 100;
const h = (min: number) => r2(min / 60);
const md = (day: string) => new Date(day + "T12:00:00Z").toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const mdy = (day: string) => new Date(day + "T12:00:00Z").toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
const jobName = (e: TimeEntry) => (e.project_ref === OTHER ? `Other: ${e.project_name || "not a project"}` : e.project_name || e.project_ref);
const sheetName = (name: string, used: Set<string>) => {
  const base = name.replace(/[\\/?*[\]:]/g, " ").replace(/\s+/g, " ").trim().slice(0, 28) || "Employee";
  let n = base, i = 2;
  while (used.has(n.toLowerCase()) || ["summary", "labor by job"].includes(n.toLowerCase())) n = `${base.slice(0, 26)} ${i++}`;
  used.add(n.toLowerCase());
  return n;
};

// ---- styles ----
const LINE = "D9D2C5";
const S = {
  band: { fill: B.espresso, font: { color: B.wheat, b: true, sz: 10 }, v: "center" } as Style,
  bandR: { fill: B.espresso, font: { color: B.wheat, sz: 9 }, h: "right", v: "center" } as Style,
  title: { font: { name: "Georgia", sz: 17, b: true, color: B.walnut }, v: "center" } as Style,
  sub: { font: { sz: 9, color: B.taupe }, v: "center" } as Style,
  rule: { fill: B.orange } as Style,
  section: { font: { name: "Georgia", sz: 12, b: true, color: B.walnut }, border: "bottom", borderColor: B.wheat, v: "bottom" } as Style,
  hdr: { fill: B.walnut, font: { color: B.paper, b: true, sz: 9.5 }, h: "center", v: "center", wrap: true, border: "all", borderColor: B.slate } as Style,
  hdrL: { fill: B.walnut, font: { color: B.paper, b: true, sz: 9.5 }, h: "left", v: "center", wrap: true, border: "all", borderColor: B.slate, indent: 1 } as Style,
  hdrWk: { fill: B.slate, font: { color: B.paper, b: true, sz: 9.5 }, h: "center", v: "center", wrap: true, border: "all", borderColor: B.slate } as Style,
  label: { font: { sz: 9, color: B.taupe, b: true }, v: "center" } as Style,
  value: { font: { sz: 10.5, color: B.espresso, b: true }, v: "center", border: "bottom", borderColor: LINE } as Style,
  total: { fill: B.sandstone, font: { b: true, color: B.espresso, sz: 10 }, border: "topBottom", borderColor: B.walnut, v: "center", indent: 1 } as Style,
  totalN: { fill: B.sandstone, font: { b: true, color: B.espresso, sz: 10 }, border: "topBottom", borderColor: B.walnut, numFmt: HRS, h: "right", v: "center" } as Style,
  grand: { fill: B.walnut, font: { b: true, color: B.paper, sz: 11 }, numFmt: HRS, h: "right", v: "center", border: "all", borderColor: B.espresso } as Style,
  daySub: { fill: B.bone, font: { b: true, color: B.walnut, sz: 9.5 }, border: "bottom", borderColor: LINE, v: "center", indent: 1 } as Style,
  daySubN: { fill: B.bone, font: { b: true, color: B.walnut, sz: 9.5 }, border: "bottom", borderColor: LINE, numFmt: HRS, h: "right", v: "center" } as Style,
  note: { font: { sz: 8.5, i: true, color: B.taupe }, wrap: true, v: "top" } as Style,
  sign: { border: "bottom", borderColor: B.espresso } as Style,
  signL: { font: { sz: 8.5, color: B.taupe }, v: "top" } as Style,
  okPill: { font: { sz: 9, b: true, color: B.sage }, h: "center", v: "center" } as Style,
  waitPill: { font: { sz: 9, b: true, color: B.ochre }, h: "center", v: "center" } as Style,
  flag: { font: { sz: 9, color: B.saddle }, wrap: true, v: "top" } as Style,
};
// a body cell: banded rows, weekend columns tinted, thin light rule under each row
const cell = (alt: boolean, extra: Style = {}, weekend = false): Style => ({
  fill: weekend ? (alt ? "EFEAE0" : B.bone2) : alt ? B.bone2 : B.paper, border: "bottom", borderColor: LINE, v: "center",
  ...extra, font: { sz: 9.5, color: "2B211C", ...(extra.font ?? {}) },
});
const num = (alt: boolean, weekend = false, extra: Style = {}) => cell(alt, { numFmt: HRS, h: "right", ...extra }, weekend);

// ---- the numbers ----
type Calc = {
  person: Person; list: TimeEntry[]; days: string[];
  byJob: Map<string, number[]>;           // job → minutes per weekday
  dayMin: number[]; total: number; weekOT: number; dayOT: number; ot: number; regular: number;
  approved: boolean; open: number; review: { day: string; text: string }[];
};
function calc(person: Person, list: TimeEntry[], week: string): Calc {
  const days = DAYS.map((_, i) => addDays(week, i));
  const byJob = new Map<string, number[]>();
  const dayMin = days.map(() => 0), spanByDay = days.map(() => 0);
  const review: Calc["review"] = [];
  for (const e of list) {
    const i = days.indexOf(dayOf(e.clock_in));
    if (i < 0) continue;
    if (!e.clock_out) { review.push({ day: days[i], text: `Still clocked in on ${jobName(e)} (started ${fmtTime(e.clock_in)})` }); continue; }
    if (e.out_status === "auto_closed") { review.push({ day: days[i], text: `Shift on ${jobName(e)} closed automatically — end time needed` }); continue; }
    const m = workedMin(e);
    const row = byJob.get(jobName(e)) ?? days.map(() => 0);
    row[i] += m; byJob.set(jobName(e), row);
    dayMin[i] += m; spanByDay[i] = Math.max(spanByDay[i], m);   // consecutive hours exclude the duty-free meal break
    if (e.out_status === "reported") review.push({ day: days[i], text: `End time on ${jobName(e)} reported by the worker the next day` });
    if (e.dispute) review.push({ day: days[i], text: `Worker disputes this entry: “${e.dispute}”` });
    if (e.in_flag === "off_site" || e.out_flag === "off_site") review.push({ day: days[i], text: `Clocked ${e.in_flag === "off_site" ? "in" : "out"} away from the ${jobName(e)} job site` });
    if (e.lunch_answer === "none" && m > 5 * 60) review.push({ day: days[i], text: `No lunch on a shift over 5 h${e.no_lunch_reason ? ` (${e.no_lunch_reason})` : ""}` });
  }
  const total = dayMin.reduce((a, b) => a + b, 0);
  const weekOT = Math.max(0, total - 40 * 60);
  // over 12 h in the workday, or a single stretch over 12 consecutive hours (COMPS 4.1.1 B, C)
  const dayOT = days.reduce((s, _, i) => s + Math.max(0, dayMin[i] - 12 * 60, spanByDay[i] - 12 * 60), 0);
  const ot = Math.max(weekOT, dayOT);
  for (let i = 0; i < 7; i++) if (dayMin[i] > 12 * 60) review.push({ day: days[i], text: `Over 12 hours worked (${h(dayMin[i]).toFixed(2)} h): daily overtime` });
  review.sort((a, b) => a.day.localeCompare(b.day));
  const done = list.filter((e) => e.clock_out);
  return {
    person, list, days, byJob, dayMin, total, weekOT, dayOT, ot, regular: total - ot,
    approved: done.length > 0 && done.every((e) => !!e.approved_at), open: list.filter((e) => !e.clock_out).length, review,
  };
}

// ---- shared pieces ----
function top(s: Sheet, lastCol: number, company: string, right: string, title: string, sub: string) {
  s.set(1, 1, company.toUpperCase(), S.band).fill(1, 2, lastCol, S.band).merge(1, 1, 1, Math.ceil(lastCol / 2));
  s.set(1, Math.ceil(lastCol / 2) + 1, right, S.bandR).fill(1, Math.ceil(lastCol / 2) + 2, lastCol, S.bandR).merge(1, Math.ceil(lastCol / 2) + 1, 1, lastCol);
  s.height(1, 20);
  s.set(2, 1, title, S.title).merge(2, 1, 2, lastCol); s.height(2, 30);
  s.set(3, 1, sub, S.sub).merge(3, 1, 3, lastCol); s.height(3, 15);
  s.fill(4, 1, lastCol, S.rule); s.height(4, 3);
}
function dayHeader(s: Sheet, r: number, c0: number, days: string[]) {
  days.forEach((d, i) => s.set(r, c0 + i, `${DAYS[i]}\n${md(d)}`, i >= 5 ? S.hdrWk : S.hdr));
}
function printSetup(s: Sheet, company: string, label: string, lastCol: number, titleRows: [number, number]) {
  s.print = { landscape: true, fitWidth: true, margin: 0.4, titleRows };
  void label;
  s.footer = footerCode([`${company} · Timesheets`, "Confidential – payroll"]);
  s.gridLines = false;
  void lastCol;
}

export async function buildTimesheets(inp: TimesheetInput): Promise<Uint8Array> {
  const { company, week } = inp;
  const days = DAYS.map((_, i) => addDays(week, i));
  const period = `${mdy(days[0])} – ${mdy(days[6])}`;
  const gen = new Date(inp.generatedAt).toLocaleString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit", timeZone: "America/Denver" });
  const sub = `Workweek Mon 12:00 AM – Sun 11:59 PM (Mountain Time)  ·  Hours in decimals (0.25 = 15 min)  ·  Prepared ${gen} by ${inp.generatedBy}`;
  const name = new Map(inp.people.map((p) => [p.id, p]));
  const ids = [...new Set(inp.entries.map((e) => e.user_id))];
  const calcs = ids.map((id) => calc(name.get(id) ?? { id, name: "Unknown person" }, inp.entries.filter((e) => e.user_id === id).sort((a, b) => a.clock_in.localeCompare(b.clock_in)), week))
    .sort((a, b) => a.person.name.localeCompare(b.person.name));
  const book = new Book("Calibri", 10);
  const used = new Set<string>();
  const tabOf = new Map(calcs.map((c) => [c.person.id, sheetName(c.person.name, used)]));

  // ======================= 1. Summary =======================
  const sm = book.addSheet("Summary");
  sm.tabColor = B.orange;
  // A employee · B role · C–I Mon–Sun · J regular · K overtime · L total · M jobs · N status
  const LAST = 14;
  top(sm, LAST, company, `Pay period ${period}`, "Weekly Timesheet Summary", sub);
  [30, 12, 9, 9, 9, 9, 9, 9, 9, 10.5, 10.5, 10.5, 7, 16].forEach((w, i) => sm.width(i + 1, w));
  let r = 6;
  sm.set(r, 1, "Employee", S.hdrL); sm.set(r, 2, "Role", S.hdr); dayHeader(sm, r, 3, days);
  ["Regular", "Overtime", "Total", "Jobs", "Status"].forEach((t, i) => sm.set(r, 10 + i, t, S.hdr));
  sm.height(r, 30);
  const first = r + 1;
  calcs.forEach((c, i) => {
    r++; const alt = i % 2 === 1;
    sm.formula(r, 1, `HYPERLINK("#'${tabOf.get(c.person.id)!.replace(/'/g, "''")}'!A1","${c.person.name.replace(/"/g, '""')}")`, c.person.name, cell(alt, { font: { b: true, color: B.walnut, u: true }, indent: 1 }));
    sm.set(r, 2, ROLE[c.person.role ?? ""] ?? "", cell(alt, { h: "center", font: { color: B.taupe, sz: 9 } }));
    c.dayMin.forEach((m, d) => sm.set(r, 3 + d, h(m) || null, num(alt, d >= 5)));
    sm.set(r, 11, h(c.ot) || null, num(alt, false, { font: { b: true, color: c.ot ? B.saddle : "2B211C" } }));
    sm.formula(r, 12, `SUM(C${r}:I${r})`, h(c.total), num(alt, false, { font: { b: true } }));
    sm.formula(r, 10, `L${r}-K${r}`, h(c.regular), num(alt));
    sm.set(r, 13, c.byJob.size, cell(alt, { h: "center" }));
    const st = c.open ? "Still clocked in" : c.approved ? "Approved" : c.review.length ? "To review" : "Not approved yet";
    sm.set(r, 14, st, cell(alt, c.approved && !c.open ? S.okPill : S.waitPill));
  });
  const last = r;
  r++;
  sm.set(r, 1, "Total — all employees", S.total); sm.fill(r, 2, 2, S.total);
  for (let c = 3; c <= 12; c++) sm.formula(r, c, `SUM(${colName(c)}${first}:${colName(c)}${last})`, r2(calcs.reduce((s, x) => s + (c <= 9 ? h(x.dayMin[c - 3]) : c === 10 ? h(x.regular) : c === 11 ? h(x.ot) : h(x.total)), 0)), c === 12 ? S.grand : S.totalN);
  sm.fill(r, 13, 14, S.total);
  sm.height(r, 20);
  sm.freeze = { row: 6, col: 1 };

  // Hours by Job
  r += 2;
  sm.set(r, 1, "Hours by Job", S.section); sm.fill(r, 2, LAST, S.section); sm.height(r, 22);
  r++;
  sm.set(r, 1, "Job", S.hdrL); sm.set(r, 2, "Crew", S.hdr); dayHeader(sm, r, 3, days); sm.set(r, 10, "Total", S.hdr);
  sm.height(r, 30);
  const jobs = new Map<string, { min: number[]; crew: Set<string> }>();
  for (const c of calcs) for (const [j, m] of c.byJob) { const x = jobs.get(j) ?? { min: days.map(() => 0), crew: new Set() }; m.forEach((v, i) => (x.min[i] += v)); x.crew.add(c.person.id); jobs.set(j, x); }
  const jobList = [...jobs].sort((a, b) => (a[0].startsWith("Other:") ? 1 : 0) - (b[0].startsWith("Other:") ? 1 : 0) || a[0].localeCompare(b[0]));
  const jFirst = r + 1;
  jobList.forEach(([j, x], i) => {
    r++; const alt = i % 2 === 1;
    sm.set(r, 1, j, cell(alt, { indent: 1 })); sm.set(r, 2, x.crew.size, cell(alt, { h: "center" }));
    x.min.forEach((m, d) => sm.set(r, 3 + d, h(m) || null, num(alt, d >= 5)));
    sm.formula(r, 10, `SUM(C${r}:I${r})`, h(x.min.reduce((a, b) => a + b, 0)), num(alt, false, { font: { b: true } }));
  });
  r++;
  sm.set(r, 1, "Total — all jobs", S.total); sm.fill(r, 2, 2, S.total);
  for (let c = 3; c <= 9; c++) sm.formula(r, c, `SUM(${colName(c)}${jFirst}:${colName(c)}${r - 1})`, r2(jobList.reduce((s, [, x]) => s + h(x.min[c - 3]), 0)), S.totalN);
  sm.formula(r, 10, `SUM(J${jFirst}:J${r - 1})`, r2(jobList.reduce((s, [, x]) => s + h(x.min.reduce((a, b) => a + b, 0)), 0)), S.grand);

  // To review
  const all = calcs.flatMap((c) => c.review.map((x) => ({ who: c.person.name, ...x })));
  r += 2;
  sm.set(r, 1, `To review before payroll (${all.length})`, S.section); sm.fill(r, 2, LAST, S.section); sm.height(r, 22);
  if (!all.length) { r++; sm.set(r, 1, "Nothing to review: every entry has an end time and nothing was flagged.", S.note).merge(r, 1, r, LAST); }
  else {
    r++; sm.set(r, 1, "Employee", S.hdrL); sm.set(r, 2, "Day", S.hdr); sm.set(r, 3, "What to check", S.hdrL); sm.fill(r, 4, LAST, S.hdrL); sm.merge(r, 3, r, LAST);
    all.forEach((x, i) => { r++; const alt = i % 2 === 1; sm.set(r, 1, x.who, cell(alt, { indent: 1 })); sm.set(r, 2, `${DAYS[days.indexOf(x.day)]} ${md(x.day)}`, cell(alt, { h: "center" })); sm.set(r, 3, x.text, cell(alt, { font: { color: B.saddle } })); sm.fill(r, 4, LAST, cell(alt)); sm.merge(r, 3, r, LAST); });
  }
  // notes + sign-off
  r += 2;
  sm.set(r, 1, "Overtime follows the Colorado COMPS Order: hours over 40 in the workweek, over 12 in a workday, or over 12 consecutive hours — whichever gives more overtime. Shown for payroll to check; this file has no pay rates or wages.", S.note).merge(r, 1, r + 1, LAST);
  r += 3;
  signLines(sm, r, [[1, 2, "Reviewed by (project manager)"], [3, 6, "Date"], [8, 11, "Approved for payroll"], [12, 14, "Date"]]);
  printSetup(sm, company, "Summary", LAST, [6, 6]);
  sm.print.area = `A1:${colName(LAST)}${r + 1}`;

  // ======================= 2. Labor by Job =======================
  const lj = book.addSheet("Labor by Job");
  lj.tabColor = B.walnut;
  const LL = 10;
  top(lj, LL, company, `Pay period ${period}`, "Labor by Job", `Who worked on each job, by day. Hours only, no pay rates.  ·  Prepared ${gen}`);
  [36, 9, 9, 9, 9, 9, 9, 9, 11, 14].forEach((w, i) => lj.width(i + 1, w));
  r = 6;
  for (const [j, x] of jobList) {
    lj.set(r, 1, j, { fill: B.espresso, font: { b: true, color: B.paper, sz: 10.5 }, v: "center", indent: 1 }); lj.fill(r, 2, LL, { fill: B.espresso });
    lj.set(r, LL, `${x.crew.size} ${x.crew.size === 1 ? "person" : "people"}`, { fill: B.espresso, font: { color: B.wheat, sz: 9 }, h: "right", v: "center" });
    lj.height(r, 20);
    r++; lj.set(r, 1, "Employee", S.hdrL); dayHeader(lj, r, 2, days); lj.set(r, 9, "Total", S.hdr); lj.set(r, 10, "Role", S.hdr); lj.height(r, 30);
    const f = r + 1;
    calcs.filter((c) => c.byJob.has(j)).forEach((c, i) => {
      r++; const alt = i % 2 === 1; const m = c.byJob.get(j)!;
      lj.set(r, 1, c.person.name, cell(alt, { indent: 1 }));
      m.forEach((v, d) => lj.set(r, 2 + d, h(v) || null, num(alt, d >= 5)));
      lj.formula(r, 9, `SUM(B${r}:H${r})`, h(m.reduce((a, b) => a + b, 0)), num(alt, false, { font: { b: true } }));
      lj.set(r, 10, ROLE[c.person.role ?? ""] ?? "", cell(alt, { h: "center", font: { color: B.taupe, sz: 9 } }));
    });
    r++; lj.set(r, 1, `Total — ${j}`, S.total);
    for (let c = 2; c <= 8; c++) lj.formula(r, c, `SUM(${colName(c)}${f}:${colName(c)}${r - 1})`, h(x.min[c - 2]), S.totalN);
    lj.formula(r, 9, `SUM(I${f}:I${r - 1})`, h(x.min.reduce((a, b) => a + b, 0)), S.grand); lj.fill(r, 10, 10, S.total);
    r += 2;
  }
  printSetup(lj, company, "Labor by Job", LL, [1, 4]);

  // ======================= 3. One sheet per employee =======================
  for (const c of calcs) {
    const s = book.addSheet(tabOf.get(c.person.id)!);
    // A job/date · B day · C–I Mon–Sun · J total   (the detail log reuses the same columns)
    const L = 10;
    top(s, L, company, `Pay period ${period}`, `Timesheet — ${c.person.name}`, sub);
    [30, 11, 9.5, 9.5, 9, 9, 9, 9, 11, 28].forEach((w, i) => s.width(i + 1, w));
    // header block (label / value pairs, two columns)
    const st = c.open ? "Still clocked in — not final" : c.approved ? "Approved by the office" : "Not approved yet";
    const pairs: [string, string][] = [["Employee", c.person.name], ["Role", ROLE[c.person.role ?? ""] ?? "—"], ["Week", period], ["Status", st]];
    pairs.forEach(([k, v], i) => { const rr = 6 + Math.floor(i / 2), cc = i % 2 ? 6 : 1; s.set(rr, cc, k.toUpperCase(), S.label); s.set(rr, cc + 1, v, S.value); s.fill(rr, cc + 2, cc + (i % 2 ? 4 : 3), S.value); s.merge(rr, cc + 1, rr, cc + (i % 2 ? 4 : 3)); s.height(rr, 20); });
    // Hours by job and day
    r = 9;
    s.set(r, 1, "Hours by Job and Day", S.section); s.fill(r, 2, L, S.section); s.height(r, 22);
    r++; s.set(r, 1, "Job", S.hdrL); s.set(r, 2, "", S.hdrL); s.merge(r, 1, r, 2); dayHeader(s, r, 3, days); s.set(r, 10, "Total", S.hdr); s.height(r, 30);
    // (col B is the spacer under the day log's "Day" column)
    const gf = r + 1;
    const jl = [...c.byJob].sort((a, b) => (a[0].startsWith("Other:") ? 1 : 0) - (b[0].startsWith("Other:") ? 1 : 0) || a[0].localeCompare(b[0]));
    jl.forEach(([j, m], i) => {
      r++; const alt = i % 2 === 1;
      s.set(r, 1, j, cell(alt, { indent: 1 })); s.fill(r, 2, 2, cell(alt)); s.merge(r, 1, r, 2);
      m.forEach((v, d) => s.set(r, 3 + d, h(v) || null, num(alt, d >= 5)));
      s.formula(r, 10, `SUM(C${r}:I${r})`, h(m.reduce((a, b) => a + b, 0)), num(alt, false, { font: { b: true } }));
    });
    if (!jl.length) { r++; s.set(r, 1, "No finished hours this week.", S.note).merge(r, 1, r, L); }
    r++; const tr = r;
    s.set(r, 1, "Daily total", S.total); s.fill(r, 2, 2, S.total); s.merge(r, 1, r, 2);
    for (let d = 0; d < 7; d++) s.formula(r, 3 + d, jl.length ? `SUM(${colName(3 + d)}${gf}:${colName(3 + d)}${r - 1})` : "0", h(c.dayMin[d]), S.totalN);
    s.formula(r, 10, `SUM(C${tr}:I${tr})`, h(c.total), S.grand); s.height(r, 20);
    // overtime box (right-aligned under the grid)
    r += 2;
    const box: [string, number, Style][] = [
      ["Total hours worked", h(c.total), S.totalN],
      ["Overtime — over 40 h in the week", h(c.weekOT), num(false)],
      ["Overtime — over 12 h in a day / 12 consecutive h", h(c.dayOT), num(true)],
      ["Overtime hours (the greater of the two)", h(c.ot), num(false, false, { font: { b: true, color: c.ot ? B.saddle : "2B211C" } })],
      ["Regular hours", h(c.regular), S.grand],
    ];
    box.forEach(([k, v, sty], i) => {
      const rr = r + i;
      s.set(rr, 6, k, i === 0 || i === 4 ? S.total : cell(i % 2 === 0, { indent: 1 })); s.fill(rr, 7, 9, i === 0 || i === 4 ? S.total : cell(i % 2 === 0)); s.merge(rr, 6, rr, 9);
      if (i === 4) s.formula(rr, 10, `J${r}-J${r + 3}`, v, sty); else if (i === 0) s.formula(rr, 10, `J${tr}`, v, sty); else s.set(rr, 10, v, sty);
    });
    s.set(r, 1, "Overtime follows the Colorado COMPS Order (over 40 h in the workweek, over 12 h in a workday or 12 consecutive hours; the greater applies). For payroll to check.", S.note).merge(r, 1, r + 3, 4);
    r += 6;
    // daily detail: A job · B day · C in · D out · E lunch · F hours · G–J work done and notes
    s.set(r, 1, "Daily Detail", S.section); s.fill(r, 2, L, S.section); s.height(r, 22);
    r++;
    ["Job", "Day", "Clock in", "Clock out", "Lunch", "Hours", "Work done · notes"].forEach((t, i) => s.set(r, i + 1, t, i === 0 || i === 6 ? S.hdrL : S.hdr));
    s.fill(r, 8, L, S.hdrL); s.merge(r, 7, r, L); s.height(r, 22);
    let alt = false;
    for (let d = 0; d < 7; d++) {
      const list = c.list.filter((e) => dayOf(e.clock_in) === days[d]);
      if (!list.length) continue;
      alt = !alt;
      for (const e of list) {
        r++;
        const done = !!e.clock_out && e.out_status !== "auto_closed";
        const lunch = e.lunch_answer === "none" ? "None" : e.break_min ? `${e.break_min} min` : "–";
        const bits = [(e.work ?? []).map((k) => WORK_LABEL.en[k] ?? k).join(", "), e.notes,
          e.source === "foreman" ? "clocked by foreman" : e.source === "manual" ? "added by office" : "",
          e.out_status === "reported" ? "end time reported next day" : "", e.in_flag === "manual" || e.out_flag === "manual" ? "edited by office" : "",
          e.in_flag === "offline" || e.out_flag === "offline" ? "tapped with no signal" : "",
          e.in_flag === "off_site" ? "clock-in off site" : "", e.dispute ? `disputed: ${e.dispute}` : ""].filter(Boolean);
        s.set(r, 1, jobName(e), cell(alt, { indent: 1 }));
        s.set(r, 2, `${DAYS[d]} ${md(days[d])}`, cell(alt, { h: "center" }, d >= 5));
        s.set(r, 3, fmtTime(e.clock_in), cell(alt, { h: "center" }));
        s.set(r, 4, done ? fmtTime(e.clock_out!) : "open", cell(alt, { h: "center", font: done ? {} : { color: B.saddle, b: true } }));
        s.set(r, 5, lunch, cell(alt, { h: "center" }));
        s.set(r, 6, done ? h(workedMin(e)) : null, num(alt, false, { font: { b: true } }));
        s.set(r, 7, bits.join(" · "), cell(alt, { font: { sz: 9, color: B.taupe } })); s.fill(r, 8, L, cell(alt)); s.merge(r, 7, r, L);
      }
      if (list.length > 1) {   // a day total only when the day has more than one line
        r++;
        s.set(r, 1, `${DAYS[d]} ${md(days[d])} total`, S.daySub); s.fill(r, 2, 5, S.daySub);
        s.set(r, 6, h(c.dayMin[d]), S.daySubN); s.fill(r, 7, L, S.daySub);
      }
    }
    r++;
    s.set(r, 1, "Week total", S.total); s.fill(r, 2, 5, S.total); s.formula(r, 6, `J${tr}`, h(c.total), S.grand); s.fill(r, 7, L, S.total);
    // to review
    if (c.review.length) {
      r += 2; s.set(r, 1, `To review (${c.review.length})`, S.section); s.fill(r, 2, L, S.section); s.height(r, 22);
      c.review.forEach((x) => { r++; s.set(r, 1, `${DAYS[days.indexOf(x.day)]} ${md(x.day)}`, { font: { sz: 9, b: true, color: B.saddle }, indent: 1 }); s.set(r, 2, x.text, S.flag); s.merge(r, 2, r, L); });
    }
    // certification
    r += 2;
    s.set(r, 1, "I certify that the hours above are a true and complete record of the time I worked this week.", { font: { sz: 9, i: true, color: B.espresso } }).merge(r, 1, r, L);
    r += 3;
    signLines(s, r, [[1, 2, "Employee signature"], [3, 5, "Date"], [6, 9, "Supervisor / PM approval"], [10, 10, "Date"]]);
    printSetup(s, company, c.person.name, L, [1, 4]);
    s.print.fitPage = r < 75;   // one page per employee unless the week is unusually long
    s.print.area = `A1:${colName(L)}${r + 1}`;
  }
  return book.build({ title: `${company} timesheets ${week}`, creator: company });
}

function signLines(s: Sheet, r: number, parts: [number, number, string][]) {
  for (const [c1, c2, label] of parts) {
    s.fill(r, c1, c2, S.sign); if (c2 > c1) s.merge(r, c1, r, c2);
    s.set(r + 1, c1, label, S.signL); if (c2 > c1) s.merge(r + 1, c1, r + 1, c2);
  }
  s.height(r, 26);
}
