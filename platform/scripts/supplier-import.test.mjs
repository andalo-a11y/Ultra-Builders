// Unit tests for scripts/supplier-import.mjs (docs/plans/supplier-materials.md). Made-up data only: a fake statement in
// the `pdftotext -layout` shape, a fake QuickBooks export and a fake job table.
import assert from "node:assert/strict";
import { parseStatement, buildPlan, rollups, recordOf, report, place, supplierOf, lastSentDraws, ignoreBefore, lineOf, budgetLines, hashOf, mergeRollup } from "./supplier-import.mjs";

const pad = (s, n) => s + " ".repeat(Math.max(2, n - s.length));
const txn = (d, type, desc, due, amt) => " " + pad(d, 16) + pad(type, 27) + pad(desc, 52) + pad(due || "", 23) + pad(amt, 30) + amt;
const STATEMENT = [
  "Customer Account Statement",
  "                         This is a statement of your open items as of 11/25/2026.",
  "Job                                                                         Remaining Balance",
  "",
  " REHEARSAL ONE-1: 1 Test Way                                                            1,060.00",
  " REHEARSAL TWO-2: 2 Test Way                                                              (10.00)",
  " UNKNOWN JOB-9: 9 Test Way                                                                 50.00",
  "",
  "Statement Totals:                                                                       1,100.00",
  "                                    Current      1 - 30    31 - 60    61 - 90   91 - 120   121 - 150   151 +   Total",
  "No of transactions                      2            1          1          0          0           0       0       4",
  "Value of transactions              1,050.00        60.00     (10.00)      0.00       0.00        0.00    0.00  1,100.00",
  "11/30/2026 11:03:48AM                                                                   Page 1 of 3",
  " Date            Type                       Description/Reference      Due Date     Transaction Amount     Remaining Balance",
  "Job Reference: REHEARSAL ONE-1: 1 Test Way",
  "",
  txn("10/20/26", "Invoice", "INV# 5000001, SO# 7000001", "11/10/26", "60.00"),
  txn("11/12/26", "Invoice", "INV# 5000002, SO# 7000002", "12/10/26", "1,000.00"),
  "Customer Statement Images   Customer: 1 - Test   Statement:1",
  "",
  "Total Owing for Job Reference: REHEARSAL ONE-1: 1 Test Way                                 1,060.00",
  "Job Reference: REHEARSAL TWO-2: 2 Test Way",
  txn("09/10/26", "Credit Note", "60001", "", "(10.00)"),
  "Total Owing for Job Reference: REHEARSAL TWO-2: 2 Test Way                                   (10.00)",
  "Job Reference: UNKNOWN JOB-9: 9 Test Way",
  txn("11/20/26", "Invoice", "INV# 5000003, SO# 7000003", "12/10/26", "50.00"),
].join("\n");
const JOBS = {
  suppliers: [{ name: "Builders FirstSource", match: "builders?\\s*first\\s*source" }, { name: "Ace Hardware", match: "\\bace\\b" }, { name: "Bruin Waste Management", match: "bruin|t\\s*s\\s*landfill" }],
  statementJobs: [{ match: "^REHEARSAL ONE", project: "Rehearsal House" }, { match: "^REHEARSAL TWO", other: "Two (other job)", flag: "check two" }],
  qboJobs: [{ match: "^rehearsal house$", project: "Rehearsal House" }, { match: "^personal$", other: "Personal (not a job)" }],
  noJob: "Shop / no job",
};

const S = parseStatement(STATEMENT);
assert.equal(S.asOf, "2026-11-25");
assert.equal(S.total, 1100);
assert.deepEqual(S.pageTotals.map((x) => x.amount), [1060, -10, 50]);
assert.equal(S.items.length, 4, "a picture page between statement pages does not stop the reading");
assert.deepEqual(S.items[1], { job: "REHEARSAL ONE-1: 1 Test Way", date: "2026-11-12", type: "invoice", no: "5000002", so: "7000002", due: "2026-12-10", amount: 1000, remaining: 1000 });
assert.equal(S.items[2].type, "credit"); assert.equal(S.items[2].amount, -10);
assert.equal(S.aging.current.amount, 1050); assert.equal(S.aging.d1_30.amount, 60);

assert.equal(supplierOf(JOBS, "T S Landfill"), "Bruin Waste Management");
assert.equal(place(JOBS.qboJobs, "", "Shop / no job").other, "Shop / no job");
assert.equal(place(JOBS.statementJobs, "NOPE", "Shop / no job").unplaced, true);

const qbo = [
  { billId: "1", vendor: "Ace Hardware", ref: "D1/6", date: "2026-08-01", due: "2026-08-31", total: 20, open: 20, memo: "", job: "Rehearsal House" },
  { billId: "2", vendor: "Ace Hardware", ref: "D2/6", date: "2026-08-02", due: "2026-09-01", total: 30, open: 12.5, memo: "", job: "personal" },
  { billId: "3", vendor: "T S Landfill", ref: "77", date: "2026-01-30", due: "2026-03-01", total: 160, open: 160, memo: "", job: "" },
  { billId: "4", vendor: "Builders FirstSource", ref: "x", date: "2026-11-01", due: "2026-12-01", total: 5, open: 5, memo: "", job: "" },   // statement wins
  { billId: "5", vendor: "Someone Else", ref: "y", date: "2026-11-01", due: "2026-12-01", total: 5, open: 5, memo: "", job: "" },
];
const plan = buildPlan({ jobs: JOBS, statement: S, images: [{ map: { "i-003-001": "5000002", "i-003-002": "5000002" }, dir: "/x" }], qbo, paidThrough: "2026-11-10", paidOn: "2026-12-02" });
const by = (no) => plan.items.find((x) => x.no === no);
assert.equal(by("5000001").paid, true); assert.equal(by("5000001").owed, 0);
assert.equal(by("5000002").owed, 1000); assert.deepEqual(by("5000002").files, ["/x/i-003-001.png", "/x/i-003-002.png"], "both pages of a two-page invoice");
assert.equal(by("60001").owed, 0, "old credits are left out (owner question)");
assert.equal(by("5000003").where, "Shop / no job"); assert.match(by("5000003").flags[0], /not in the owner's table/);
assert.equal(by("D2/6").owed, 12.5); assert.equal(by("D2/6").where, "Personal (not a job)");
assert.equal(by("77").supplier, "Bruin Waste Management");
assert.equal(by("x"), undefined, "Builders FirstSource comes from the statement, never QuickBooks");
assert.equal(by("y"), undefined, "vendors outside the supplier groups are not touched");
for (const c of plan.recon) assert.ok(c.ok, c.what);

const R = rollups(plan.items);
const house = R.find((r) => r.where === "Rehearsal House" && r.supplier === "Builders FirstSource");
assert.equal(house.owed, 1000); assert.equal(house.nOpen, 1); assert.equal(house.n, 2);
assert.equal(R.find((r) => r.where === "Rehearsal House" && r.supplier === "Ace Hardware").owed, 20);

const rec = recordOf(by("5000002"), { statementDate: "2026-11-30", paidOn: "2026-12-02" });
assert.equal(rec.supplierGroup, "Builders FirstSource"); assert.equal(rec.rollup, true); assert.equal(rec.apAmount, 1000); assert.equal(rec.apDue, "2026-12-10");
assert.equal(rec.id, "sup-builders-firstsource-5000002");
const paid = recordOf(by("5000001"), { paidOn: "2026-12-02" });
assert.equal(paid.paidAmount, 60); assert.equal(paid.paidDate, "2026-12-02");
const cr = recordOf(by("60001"), {});
assert.equal(cr.apOff, true); assert.equal(cr.apOn, undefined);
assert.ok(!/EAS/i.test(JSON.stringify(plan.items.map((x) => x.supplier))));

const md = report(plan, { now: "2026-12-09T00:00:00Z" });
assert.match(md, /\*\*Nothing was written\.\*\*/);
assert.match(md, /\| Builders FirstSource \| \$1,000\.00 \| 1 \|/);
assert.match(md, /## Reconciliation/);
assert.match(md, /Not placed on a Hub project/);
assert.match(md, /Old statement credits left out/);

// owner answers 2026-12-09: a supplier paid through a date (QuickBooks still open), a supplier that is "all jobs",
// invoices emailed after the statement, and the next draw = invoices dated after the project's last draw that went out
const JOBS2 = { ...JOBS, suppliers: [JOBS.suppliers[0], { name: "Ace Hardware", match: "\\bace\\b", paidThrough: "2026-08-01", paidNote: "Already paid (owner)." },
  { name: "Fuel Co", match: "fuel", other: "All jobs (fuel)" }, JOBS.suppliers[2]] };
const HUB = { projects: [{ id: "rh", name: "Rehearsal House" }],
  draws: [{ project: "rh", status: "funded", requestedDate: "2026-11-01" }, { project: "rh", status: "submitted", requestedDate: "2026-11-15" }, { project: "rh", status: "draft", requestedDate: "2026-12-01" }] };
assert.equal(lastSentDraws(HUB).date.get("rh"), "2026-11-15", "a draft is not a sent draw");
const qbo2 = [...qbo, { billId: "6", vendor: "Fuel Co", ref: "F1", date: "2026-11-20", due: "2026-12-20", total: 40, open: 40, memo: "", job: "Rehearsal House" }];
const EMAILED = [{ supplier: "Builders FirstSource", no: "5000009", date: "2026-12-03", due: "2027-01-10", job: "REHEARSAL ONE-1", total: 25.5, file: "/m/5000009.png" },
  { supplier: "Builders FirstSource", no: "5000003", date: "2026-11-20", job: "UNKNOWN JOB-9", total: 50, file: "/m/5000003.png" }];
const plan2 = buildPlan({ jobs: JOBS2, statement: S, images: [{ map: { "i-003-001": "5000002" }, dir: "/x" }], qbo: qbo2, invoices: EMAILED, files: {}, hub: HUB, paidThrough: "2026-11-10", paidOn: "2026-12-02" });
const by2 = (no) => plan2.items.find((x) => x.no === no);
for (const c of plan2.recon) assert.ok(c.ok, c.what);
assert.equal(by2("D1/6").paid, true); assert.equal(by2("D1/6").owed, 0, "paid through the owner's date");
assert.equal(by2("D2/6").paid, false, "dated after that date: still owed");
const pr = recordOf(by2("D1/6"), { paidOn: "2026-12-02" });
assert.equal(pr.paidAmount, 20); assert.equal(pr.paidDate, "", "no invented payment date"); assert.match(pr.notes, /Already paid/);
assert.equal(by2("F1").where, "All jobs (fuel)"); assert.equal(by2("F1").project, null);
assert.equal(by2("5000009").source, "email"); assert.equal(by2("5000009").owed, 25.5); assert.equal(by2("5000009").where, "Rehearsal House");
assert.deepEqual(by2("5000003").files, ["/m/5000003.png"], "an emailed copy of a statement invoice only lends its file");
assert.equal(plan2.items.filter((x) => x.no === "5000003").length, 1);
assert.equal(recordOf(by2("5000009"), { statementDate: "2026-11-30" }).supplierSource.kind, "email");
assert.equal(by2("5000009").nextDraw, true, "after the last sent draw");
assert.equal(by2("5000002").nextDraw, false, "11/12 is before the 11/15 draw");
assert.equal(by2("D1/6").nextDraw, false);
// draw-day rule (owner 2026-12-09): dated ON the last draw's day = not on that draw, goes on the next; the day before = drawn
const planDay = buildPlan({ jobs: JOBS2, statement: S, images: [], qbo: [], hub: HUB, invoices: [
  { supplier: "Builders FirstSource", no: "5000010", date: "2026-11-15", job: "REHEARSAL ONE-1", total: 10, file: "/m/10.png" },
  { supplier: "Builders FirstSource", no: "5000011", date: "2026-11-14", job: "REHEARSAL ONE-1", total: 11, file: "/m/11.png" }] });
assert.equal(planDay.items.find((x) => x.no === "5000010").nextDraw, true, "dated on the draw day: next draw");
assert.equal(planDay.items.find((x) => x.no === "5000011").nextDraw, false, "dated the day before: already drawn");
// already drawn = billing status of the draw that covered it (funded: Billed and Funded; submitted: Billed and Not Funded)
assert.equal(by2("5000002").billStatus, "open", "11/12 was covered by the submitted 11/15 draw");
assert.equal(recordOf(by2("5000002"), {}).billStatus, "open");
assert.match(recordOf(by2("5000002"), {}).notes, /Billed to the client on the draw sent 2026-11-15/);
assert.equal(by2("D1/6").billStatus, "paid", "08/01 was covered by the funded 11/01 draw");
assert.equal(by2("5000009").billStatus, undefined, "next-draw invoices get no billing status");
assert.equal(planDay.items.find((x) => x.no === "5000010").billStatus, undefined, "draw-day invoice is not billed yet");
assert.equal(planDay.items.find((x) => x.no === "5000011").billStatus, "open");
// the same invoice already in the Hub on that project is reused, not written again
const planEx = buildPlan({ jobs: JOBS2, statement: S, images: [], qbo: [], hub: HUB, existing: [{ path: "projects/rh/invoices/old-1", vendor: "Builders First Source", no: "5000002" },
  { path: "projects/other/invoices/old-2", vendor: "Builders FirstSource", no: "5000001" }, { path: "projects/rh/invoices/old-3", vendor: "Someone Else", no: "5000001" }] });
assert.equal(planEx.items.find((x) => x.no === "5000002").existingPath, "projects/rh/invoices/old-1");
assert.equal(planEx.items.find((x) => x.no === "5000001").existingPath, undefined, "another project or another vendor is not a match");
assert.match(report(planEx, {}), /Already in the Hub, not written again \(1\)/);
const mdDay = report(planDay, {});
assert.match(mdDay, /#5000010 \| 2026-11-15 \| \$10\.00 \| next draw \(dated on the draw day\)/);
assert.match(mdDay, /#5000011 \| 2026-11-14 \| \$11\.00 \| already drawn/);
assert.equal(by2("5000003").nextDraw, undefined, "not on a Hub project");
const md2 = report(plan2, { now: "2026-12-09T00:00:00Z" });
assert.match(md2, /## Next-draw invoices: 1, file found for 1, missing 0/);
const plan3 = buildPlan({ jobs: JOBS2, statement: S, images: [], qbo: [], invoices: [{ ...EMAILED[0], file: "" }], hub: HUB });
assert.match(report(plan3, {}), /no file found \(1\)[\s\S]*#5000009/);

// "ignore anything past 60 days" (owner 2026-12-09): rolling from today, only invoices with nothing owed
assert.equal(ignoreBefore("2026-12-09"), "2026-10-10");
assert.equal(ignoreBefore("2027-03-01"), "2026-12-31", "it rolls with the date");
const qOld = [{ billId: "7", vendor: "Ace Hardware", ref: "OLD1", date: "2026-07-01", due: "2026-07-31", total: 20, open: 20, memo: "", job: "Rehearsal House" },
  { billId: "8", vendor: "T S Landfill", ref: "OLD2", date: "2026-01-30", due: "2026-03-01", total: 160, open: 160, memo: "", job: "Rehearsal House" },
  { billId: "9", vendor: "Ace Hardware", ref: "NEW1", date: "2026-10-10", due: "2026-11-10", total: 5, open: 5, memo: "", job: "Rehearsal House" }];
const JOBS3 = { ...JOBS2, suppliers: JOBS2.suppliers.map((x) => x.name === "Ace Hardware" ? { ...x, paidThrough: "2026-10-31" } : x) };
const p60 = buildPlan({ jobs: JOBS3, statement: S, images: [], qbo: qOld, hub: HUB, today: "2026-12-09", paidThrough: "2026-11-10", paidOn: "2026-12-02" });
const b60 = (no) => p60.items.find((x) => x.no === no);
assert.equal(b60("OLD1").ignored, true, "paid (owner) and dated before 10/10: ignored");
assert.equal(b60("NEW1").ignored, false, "dated exactly 60 days back: kept");
assert.equal(b60("OLD2").ignored, false, "old but still owed: never ignored"); assert.equal(b60("OLD2").oldOwed, true);
assert.equal(b60("5000001").ignored, false, "statement item dated 10/20: within 60 days");
assert.equal(b60("60001").ignored, true, "old credit left out (nothing owed): ignored");
assert.equal(b60("OLD1").nextDraw, false);
const r60 = recordOf(b60("OLD1"), { today: "2026-12-09" });
assert.equal(r60.supplierIgnored, true); assert.equal(r60.supplierIgnoredOn, "2026-12-09"); assert.match(r60.supplierIgnoredReason, /60 days/);
assert.equal(recordOf(b60("OLD2"), {}).supplierIgnored, undefined);
assert.equal(R.find((r) => r.where === "Rehearsal House" && r.supplier === "Builders FirstSource").owed, 1000, "owed totals unchanged");
const md60 = report(p60, { ignoreBefore: "2026-10-10" });
assert.match(md60, /## Older than 60 days \(before 2026-10-10\): 2 ignored, 1 still owed/);
assert.match(md60, /STILL OWED \(1, \$160\.00\)[\s\S]*#OLD2/);
// budget lines (owner decision 5, 2026-12-11): one accepted proposal from the supplier on that project → its line
{
  const cats = [{ id: "frame", name: "Framing & Structural" }, { id: "intfin", name: "Interior Finishes" }];
  const est = [{ id: "b1", vendor: "Builders FirstSource", status: "accepted", category: "frame" }, { id: "v1", vendor: "Made-Up Volt", status: "open", category: "intfin" }];
  assert.deepEqual(lineOf({ supplier: "Builders FirstSource", no: "1" }, est, cats), { category: "frame", estimateId: "b1", lineAuto: true });
  assert.equal(lineOf({ supplier: "Viking Rentals" }, est, cats), null, "no accepted proposal: no line");
  assert.equal(lineOf({ supplier: "Builders FirstSource" }, est.concat([{ id: "b2", vendor: "Builders FirstSource", status: "accepted", category: "intfin" }]), cats), null,
    "two accepted proposals: left in Not on a line yet (suppliers are never asked)");
  const items = [{ supplier: "Builders FirstSource", no: "9", project: "Made-Up House", amount: 5 }, { supplier: "Fuel Express", no: "8", project: "Made-Up House", amount: 1 }, { supplier: "Bruin Waste", no: "7", amount: 1 }];
  assert.equal(budgetLines(items, { projects: [{ id: "mh", name: "Made-Up House", categories: cats }], estimates: est.map((e) => ({ ...e, project: "mh" })) }), 1);
  const rec = recordOf({ ...items[0], id: "sup-x", date: "2026-11-01", due: "", owed: 5, flags: [], source: "quickbooks", billId: "1", vendorInQbo: "BFS" });
  assert.deepEqual([rec.category, rec.estimateId, rec.lineAuto], ["frame", "b1", true]);
  assert.equal(hashOf(rec), hashOf({ ...rec, category: "intfin", lineAuto: false }), "a person moving the line is not a change to the import's own fields");
  assert.equal(items[1].line, null); assert.equal(items[2].line, undefined, "not on a Hub project: nothing");
  assert.match(report({ items: items.map((x) => ({ ...x, flags: [], owed: x.amount, type: "invoice", where: x.project || "Other", files: [] })), recon: [], issues: [] }, {}), /## Budget lines \(1 set automatically, 1 left in "Not on a line yet"\)[\s\S]*#9 · Made-Up House → Framing & Structural \(auto\)/);
}

// ---- nightly run: emailed invoices placed by the run, fuel to its one Other place, paid-by-card, and the merge ----
{
  const J = { ...JOBS, suppliers: [...JOBS.suppliers, { name: "Fuel Express", match: "fuel\\s*express", other: "All jobs (fuel)" }] };
  const p = buildPlan({ jobs: J, statement: null, images: [], qbo: [], files: {}, invoices: [
    { supplier: "Ace Hardware", no: "D9", date: "2026-12-12", due: "2027-01-10", job: "PO 225", project: "Rehearsal House", total: 12.5, file: "" },
    { supplier: "Ace Hardware", no: "D10", date: "2026-12-13", due: "2027-01-10", job: "OFFICE", other: "Shop / no job", total: 7, paid: true, paidNote: "Paid by card at the store" },
    { supplier: "Fuel Express", no: "F1", date: "2026-12-14", due: "2026-12-21", job: "", total: 40 },
    { supplier: "Builders FirstSource", no: "B1", date: "2026-12-14", due: "2027-01-10", job: "NOPE-1", total: 5 },
  ] });
  const by = (n) => p.items.find((x) => x.no === n);
  assert.equal(by("D9").project, "Rehearsal House");
  assert.equal(by("D10").other, "Shop / no job"); assert.equal(by("D10").owed, 0); assert.equal(by("D10").paid, true);
  assert.match(recordOf(by("D10"), {}).notes, /Paid by card/); assert.equal(recordOf(by("D10"), {}).apAmount, 0);
  assert.equal(by("F1").other, "All jobs (fuel)", "fuel goes to its one Other jobs place");
  assert.equal(by("B1").unplaced, true, "an unknown job is never guessed");
  const q = buildPlan({ jobs: J, statement: null, images: [], qbo: [], files: {}, skipUnplaced: true, invoices: [
    { supplier: "Builders FirstSource", no: "B1", date: "2026-12-14", job: "NOPE-1", total: 5 }, { supplier: "Builders FirstSource", no: "B2", date: "2026-12-14", job: "", total: 6 },
    { supplier: "Builders FirstSource", no: "B3", date: "2026-12-14", job: "REHEARSAL ONE-1: 1 Test Way", total: 7 }] });
  assert.deepEqual(q.items.map((x) => x.no), ["B3"], "nightly: only invoices with a known job are added");
  assert.equal(q.issues.filter((i) => /^NEEDS A JOB/.test(i)).length, 2);
  const h = buildPlan({ jobs: { ...J, suppliers: J.suppliers.map((x) => x.name === "Ace Hardware" ? { ...x, hold: "Capital One question" } : x) }, statement: null, images: [], qbo: [], files: {},
    invoices: [{ supplier: "Ace Hardware", no: "D11", date: "2026-12-17", job: "OFFICE", other: "Shop / no job", total: 3 }] });
  const pc = buildPlan({ jobs: { ...J, suppliers: J.suppliers.map((x) => x.name === "Ace Hardware" ? { ...x, paidWhenBought: "Paid by card when bought" } : x) }, statement: null, images: [], qbo: [], files: {},
    invoices: [{ supplier: "Ace Hardware", no: "D12", date: "2026-12-17", job: "PO 225", project: "Rehearsal House", total: 9 }] });
  assert.equal(pc.items[0].owed, 0); assert.equal(pc.items[0].paid, true); assert.match(recordOf(pc.items[0], {}).notes, /Paid by card when bought/);
  assert.equal(h.items.length, 0, "a supplier on hold is not written"); assert.match(h.issues[0], /^WAITING ON OWNER: Ace Hardware D11/);

  const old = { asOf: "2026-11-25", suppliers: ["Builders FirstSource"], source: { statement: "2026-11-30" }, rows: [
    { supplier: "Builders FirstSource", project: "Rehearsal House", projectId: "rh", other: false, owed: 30, n: 2, items: [{ id: "a", no: "1", date: "2026-11-01", owed: 10 }, { id: "b", no: "2", date: "2026-11-02", owed: 20 }] },
    { supplier: "Ace Hardware", project: "Shop / no job", projectId: null, other: true, owed: 5, n: 1, items: [{ id: "c", no: "3", date: "2026-11-03", owed: 5 }] } ] };
  const m = mergeRollup(old, { rows: [
    { supplier: "Builders FirstSource", project: "Rehearsal House", projectId: "rh", other: false, items: [{ id: "d", no: "4", date: "2026-12-14", owed: 7 }, { id: "b", no: "2", date: "2026-11-02", owed: 15 }], allItems: [{ id: "d" }, { id: "b" }] },
    { supplier: "Ace Hardware", project: "Shop / no job", projectId: null, other: true, items: [], allItems: [{ id: "c" }] } ] }, { email: "2026-12-16", importedAt: "T" });
  const bfs = m.rows.find((r) => r.supplier === "Builders FirstSource");
  assert.deepEqual(bfs.items.map((x) => x.id), ["d", "b", "a"], "old invoices kept, new one added, newest first");
  assert.equal(bfs.owed, 32); assert.equal(bfs.n, 3);
  assert.equal(m.rows.length, 1, "a row with nothing owed any more is dropped (c was paid)");
  assert.equal(m.asOf, "2026-11-25"); assert.deepEqual(m.source, { statement: "2026-11-30", email: "2026-12-16" }); assert.equal(m.importedAt, "T");
  assert.ok(!("allItems" in bfs));
  assert.equal(mergeRollup(null, { rows: [] }).rows.length, 0);
}
console.log("supplier import tests passed");
